import { AppError } from './db.js';
import { buildListings, missing, sentPhotos } from './listing.js';
import { moveToTrash } from './products.js';
const SAME_REASON_STOP = 3, OPEN = [
    'queued',
    'running',
    'waiting'
];
const inFlight = (j)=>j.items.filter((i)=>i.status === 'sending' || i.status === 'wait' && OPEN.includes(j.status));
const entriesOf = (p, acc)=>(p.markets[acc.market] ?? []).filter((r)=>r.accountId === acc.id);
export function split(ids, accounts) {
    const plan = Object.fromEntries(accounts.map((a)=>[
            a.id,
            []
        ])), left = [
        ...ids
    ];
    let open = accounts;
    while(left.length && (open = open.filter((a)=>a.count === undefined || plan[a.id].length < a.count)).length)for (const a of open)if (left.length) plan[a.id].push(left.shift());
    return {
        plan,
        rest: left
    };
}
const unsureOf = (db, ok)=>new Set(db.list('job').filter((j)=>ok(j)).flatMap((j)=>j.items.filter((i)=>i.status === 'unknown').map((i)=>i.productId)));
export function createJobs(db, { type, ids, accounts, mode = 'all', thenTrash = false, ban = false, hidden = false }) {
    const accs = (accounts ?? []).map((a)=>({
            ...a,
            doc: db.get('account', a.id)
        }));
    if (!accs.length) throw new AppError('마켓 계정을 고르세요');
    if (accs.some((a)=>!a.doc)) throw new AppError('없는 마켓 계정입니다');
    if (hidden && (type !== 'upload' || accs.some((a)=>a.doc.market !== 'smartstore'))) throw new AppError('전시 중지로 올리기는 스마트스토어에만 됩니다');
    const products = [
        ...new Set(ids)
    ].map((id)=>db.get('product', id)).filter(Boolean), busy = new Set(db.list('job').flatMap((j)=>inFlight(j).map((i)=>j.accountId + i.productId)));
    const uploads = [
        'upload',
        'replace'
    ].includes(type), unsure = new Map(accs.map((a)=>[
            a.id,
            uploads ? unsureOf(db, (j)=>j.accountId === a.id || mode === 'split' && accs.some((x)=>x.doc.market === j.market)) : new Set()
        ]));
    const fits = (p, acc)=>!busy.has(acc.id + p.id) && !unsure.get(acc.id).has(p.id) && (type === 'upload' ? !entriesOf(p, acc).length : !p.locked && entriesOf(p, acc).length > 0);
    let plan, splitMarkets;
    if (type === 'upload' && mode === 'split') {
        const markets = new Set(accs.map((a)=>a.doc.market)), taken = new Set(db.list('job').filter((j)=>markets.has(j.market)).flatMap((j)=>inFlight(j).map((i)=>i.productId)));
        splitMarkets = [
            ...markets
        ];
        plan = split(products.filter((p)=>!taken.has(p.id) && !unsure.get(accs[0].id).has(p.id) && ![
                ...markets
            ].some((m)=>p.markets[m]?.length)).map((p)=>p.id), accs).plan;
    } else plan = Object.fromEntries(accs.map((a)=>[
            a.id,
            products.filter((p)=>fits(p, a.doc)).map((p)=>p.id)
        ]));
    const jobs = accs.filter((a)=>plan[a.id].length).map((a)=>({
            type,
            accountId: a.id,
            market: a.doc.market,
            accountLabel: a.doc.label,
            status: 'queued',
            thenTrash,
            ban,
            hidden: Boolean(hidden),
            splitMarkets,
            items: plan[a.id].map((productId)=>({
                    productId,
                    name: db.get('product', productId).name,
                    status: 'wait'
                }))
        }));
    const waiting = products.filter((p)=>[
            ...unsure.values()
        ].some((s)=>s.has(p.id))).length;
    if (!jobs.length && waiting) throw new AppError(`마켓에 올라갔는지 확인이 필요한 상품입니다(${waiting}개). 업로드 현황 → [자세히]에서 확인 결과를 눌러 주세요`);
    if (!jobs.length) throw new AppError(type === 'upload' ? '올릴 상품이 없습니다(이미 등록됐거나 등록 중입니다)' : '대상 상품이 없습니다(등록되지 않았거나 잠긴 상품입니다)');
    return Object.assign(db.tx(()=>jobs.map((j)=>db.put('job', j))), {
        unsure: waiting
    });
}
export function settleItem(db, jobId, { productId, marketProductId }) {
    const j = db.get('job', jobId), acc = j && db.get('account', j.accountId), item = j?.items.find((i)=>i.productId === productId && i.status === 'unknown'), no = String(marketProductId ?? '').trim();
    if (!item || !acc) throw new AppError('확인이 필요한 상품이 아닙니다', 404);
    if (no && !/^\d+$/.test(no)) throw new AppError('마켓 상품 번호는 숫자입니다');
    return db.tx(()=>{
        let left = [];
        if (no) {
            const p = db.get('product', productId);
            if (!p) throw new AppError('지워진 상품입니다');
            const done = doneCodes(p, acc), [l, ...rest] = buildListings(db, p, acc.market, acc.addressId, acc.sites).filter((x)=>!done.has(x.sellerCode));
            if (l) saveEntry(db, p.id, acc, entryOf(db, acc, {
                ...l,
                hidden: j.hidden
            }, {
                marketProductId: no
            }));
            left = rest;
        }
        const change = no && !left.length ? {
            status: 'ok',
            reason: ''
        } : {
            status: 'fail',
            reason: no ? '나머지 분리 상품은 [이어서]로 올려 주세요' : '마켓에 없는 것을 확인했습니다. 다시 올릴 수 있습니다'
        };
        return db.patch('job', jobId, {
            items: j.items.map((i)=>i === item ? {
                    ...i,
                    ...change
                } : i)
        });
    });
}
class Unsure extends AppError {
}
function clash(db, p, acc, job) {
    const split = job.splitMarkets ?? [], others = db.list('job').filter((j)=>j.id !== job.id && (j.accountId === acc.id || split.includes(j.market))).flatMap((j)=>j.items.filter((i)=>i.productId === p.id));
    if (split.some((m)=>(p.markets[m] ?? []).some((e)=>e.accountId !== acc.id))) return '분배 전송인데 다른 계정에 이미 올라간 상품입니다';
    if (others.some((i)=>i.status === 'sending')) return '다른 작업이 같은 상품을 보내는 중입니다. 끝난 뒤 다시 해 주세요';
    return others.some((i)=>i.status === 'unknown') ? '다른 작업에서 올라갔는지 확인이 필요한 상품입니다. 업로드 현황 → [자세히]에서 확인 결과를 눌러 주세요' : '';
}
const prepare = (db, p, acc)=>{
    const lack = missing(db, p, acc.market, acc.sites);
    if (lack.length) throw new AppError(`빠진 항목: ${lack.join(', ')}`);
    return buildListings(db, p, acc.market, acc.addressId, acc.sites);
};
const doneCodes = (p, acc)=>new Set(entriesOf(p, acc).map((e, i)=>e.sellerCode ?? (i ? `${p.code}-${i + 1}` : p.code)));
const entryOf = (db, acc, l, r)=>({
        accountId: acc.id,
        marketProductId: String(r.marketProductId),
        url: r.url ?? '',
        uploadedAt: db.now(),
        salePrice: l.salePrice,
        sellerCode: l.sellerCode,
        optionIds: l.options.map((o)=>o.id),
        photos: sentPhotos(db, l),
        ...l.hidden && {
            hidden: true
        },
        ...r.entry
    });
const tell = (db, p, acc, r)=>{
    if (r?.note) db.put('notification', {
        kind: 'system',
        title: `${acc.label} · ${p.name}`,
        text: r.note,
        read: false
    });
};
const setIds = (db, p, acc, e, change)=>setEntries(db, p.id, acc.market, (l)=>l.map((x)=>x.accountId === acc.id && x.marketProductId === e.marketProductId ? {
                ...x,
                ...change
            } : x));
const noting = (db, p, acc, e)=>(err)=>{
        if (err.entry) setIds(db, p, acc, e, err.entry);
        throw err;
    };
const nextMidnight = (now)=>{
    const d = new Date(now);
    d.setHours(24, 0, 0, 0);
    return d.toISOString();
};
const ACTS = {
    async upload (ctx, api, db, p, acc, { hidden = false } = {}) {
        const done = doneCodes(p, acc);
        for (const l of prepare(db, p, acc).filter((x)=>!done.has(x.sellerCode))){
            const r = await api.upload(ctx, {
                ...l,
                hidden
            }).catch((e)=>{
                throw e.retryable ? new Unsure(`${e.message} — 마켓에서 올라갔는지 확인한 뒤 업로드 현황 → [자세히]에서 결과를 눌러 주세요`) : e;
            });
            saveEntry(db, p.id, acc, entryOf(db, acc, {
                ...l,
                hidden
            }, r));
            tell(db, p, acc, r);
        }
    },
    async sync (ctx, api, db, p, acc) {
        const listings = buildListings(db, p, acc.market, acc.addressId, acc.sites), entries = entriesOf(p, acc);
        if (listings.length !== entries.length) throw new AppError('분리 등록 개수가 달라졌습니다. [삭제 후 재등록]을 써 주세요');
        for (const [i, e] of entries.entries()){
            const now = listings[i].options.map((o)=>o.id), photos = sentPhotos(db, listings[i]);
            setIds(db, p, acc, e, {
                photos: [
                    ...new Set([
                        ...e.photos ?? [],
                        ...photos
                    ])
                ]
            });
            if (e.optionIds) setIds(db, p, acc, e, {
                optionIds: e.optionIds.filter((id)=>now.includes(id))
            });
            const r = await api.update(ctx, listings[i], e.marketProductId, e.optionIds, e).catch(noting(db, p, acc, e));
            tell(db, p, acc, r);
            setIds(db, p, acc, e, {
                salePrice: listings[i].salePrice,
                optionIds: now,
                photos,
                ...r?.entry
            });
        }
    },
    async remove (ctx, api, db, p, acc, job) {
        for (const e of entriesOf(p, acc)){
            await api.remove(ctx, e.marketProductId, e).catch(noting(db, p, acc, e));
            dropEntry(db, p.id, acc, e.marketProductId);
        }
        const left = db.get('product', p.id);
        if (job.thenTrash && left && !Object.values(left.markets).some((l)=>l.length)) moveToTrash(db, [
            left
        ], job.ban);
    },
    async replace (ctx, api, db, p, acc) {
        prepare(db, p, acc);
        const hidden = entriesOf(p, acc).some((e)=>e.hidden);
        await ACTS.remove(ctx, api, db, p, acc, {});
        const now = db.get('product', p.id);
        if (!now) throw new AppError('지워진 상품입니다');
        await ACTS.upload(ctx, api, db, now, acc, {
            hidden
        });
    }
};
const log = (db, p, text)=>[
        ...p.history,
        {
            at: db.now(),
            type: 'market',
            text
        }
    ].slice(-100);
function setEntries(db, id, market, change, extra = ()=>({})) {
    const kind = [
        'product',
        'trash'
    ].find((k)=>db.get(k, id)), p = kind && db.get(kind, id);
    if (p) db.patch(kind, id, {
        ...extra(p),
        markets: {
            ...p.markets,
            [market]: change(p.markets[market] ?? [])
        }
    });
    return kind;
}
function saveEntry(db, id, acc, entry) {
    const at = setEntries(db, id, acc.market, (l)=>[
            ...l,
            entry
        ], (p)=>({
            uploadedAt: entry.uploadedAt,
            history: log(db, p, `${acc.label} 에 등록 (${entry.marketProductId})`)
        }));
    if (at !== 'product') throw new AppError(`올리는 동안 상품이 ${at ? '휴지통으로 옮겨졌습니다. 복원한 뒤 마켓에서 내려 주세요' : '앱에서 지워졌습니다. 마켓에서 직접 내려 주세요'} (마켓 번호 ${entry.marketProductId})`);
}
const dropEntry = (db, id, acc, mid)=>setEntries(db, id, acc.market, (l)=>l.filter((e)=>!(e.accountId === acc.id && e.marketProductId === mid)), (p)=>({
            history: log(db, p, `${acc.label} 에서 내림 (${mid})`)
        }));
const NEEDS = {
    upload: 'upload',
    sync: 'update',
    remove: 'remove',
    replace: 'upload'
};
export function makeRunner(db, { adapters, creds, save, now = ()=>new Date(), log: write = console.error, fetch: f = fetch }) {
    const active = new Set();
    const setItem = (id, i, change)=>{
        const j = db.get('job', id);
        return db.patch('job', id, {
            items: j.items.map((x, k)=>k === i ? {
                    ...x,
                    ...change
                } : x)
        });
    };
    const finish = (id, status, reason = '')=>{
        const j = db.patch('job', id, {
            status,
            reason,
            doneAt: db.now()
        });
        db.put('notification', {
            kind: 'system',
            title: `${j.accountLabel} ${{
                upload: '올리기',
                sync: '동기화',
                remove: '내리기',
                replace: '재등록'
            }[j.type]} ${status === 'done' ? '끝' : '멈춤'}`,
            text: reason || `성공 ${j.items.filter((i)=>i.status === 'ok').length} · 실패 ${j.items.filter((i)=>i.status === 'fail').length}${j.items.some((i)=>i.status === 'unknown') ? ` · 확인 필요 ${j.items.filter((i)=>i.status === 'unknown').length}` : ''}`,
            read: false
        });
    };
    async function runJob(id) {
        const job = db.patch('job', id, {
            status: 'running',
            resumeAt: null
        }), acc = db.get('account', job.accountId), api = adapters[job.market];
        let last = '', same = 0;
        if (!acc || !api?.[NEEDS[job.type]]) return finish(id, 'stopped', acc ? '이 마켓은 아직 이 기능을 지원하지 않습니다' : '마켓 계정이 지워졌습니다');
        let ctx;
        try {
            ctx = {
                creds: creds(acc),
                save: save?.(acc),
                fetch: f,
                now,
                log: write
            };
        } catch (e) {
            return finish(id, 'stopped', e.message);
        }
        for(let i = 0; i < job.items.length; i++){
            const cur = db.get('job', id);
            if (!cur || cur.status !== 'running') return;
            if (cur.items[i].status !== 'wait') continue;
            const p = db.get('product', cur.items[i].productId);
            if (!p || p.locked && job.type !== 'upload') {
                setItem(id, i, {
                    status: 'fail',
                    reason: p ? '잠긴 상품입니다' : '지워진 상품입니다'
                });
                continue;
            }
            const stuck = [
                'upload',
                'replace'
            ].includes(job.type) && clash(db, p, acc, job);
            if (stuck) {
                setItem(id, i, {
                    status: 'fail',
                    reason: stuck
                });
                continue;
            }
            setItem(id, i, {
                status: 'sending'
            });
            try {
                await ACTS[job.type](ctx, api, db, p, acc, job);
                setItem(id, i, {
                    status: 'ok',
                    reason: ''
                });
                same = 0;
            } catch (e) {
                if (e.limit) {
                    setItem(id, i, {
                        status: 'wait'
                    });
                    if (db.get('job', id).status !== 'running') return;
                    return void db.patch('job', id, {
                        status: 'waiting',
                        reason: e.message,
                        resumeAt: nextMidnight(now())
                    });
                }
                if (!e.status && !('retryable' in e)) write('작업 오류', job.type, e.stack);
                const reason = e.message || '알 수 없는 오류';
                setItem(id, i, {
                    status: e instanceof Unsure ? 'unknown' : 'fail',
                    reason,
                    at: db.now()
                });
                same = reason === last ? same + 1 : 1;
                last = reason;
                if (same >= SAME_REASON_STOP && job.items.length > SAME_REASON_STOP) return finish(id, 'stopped', `같은 이유로 ${SAME_REASON_STOP}번 이어서 막혀 이 계정만 멈췄습니다: ${reason}`);
            }
        }
        if (db.get('job', id)?.status === 'running') finish(id, 'done');
    }
    return {
        async tick () {
            const ready = db.list('job').filter((j)=>j.status === 'queued' || j.status === 'waiting' && j.resumeAt && j.resumeAt <= now().toISOString());
            await Promise.all(ready.filter((j)=>!active.has(j.accountId) && active.add(j.accountId)).map((j)=>runJob(j.id).finally(()=>active.delete(j.accountId))));
        },
        recover () {
            for (const j of db.list('job').filter((x)=>x.status === 'running' || x.items.some((i)=>i.status === 'sending')))db.patch('job', j.id, {
                status: j.status === 'running' ? 'queued' : j.status,
                items: j.items.map((i)=>i.status === 'sending' ? {
                        ...i,
                        status: 'unknown',
                        at: db.now(),
                        reason: '올리는 중에 앱이 꺼졌습니다. 마켓에서 올라갔는지 확인하세요'
                    } : i)
            });
        },
        stop (id) {
            const j = db.get('job', id);
            if (!j) throw new AppError('없는 작업입니다', 404);
            return db.patch('job', id, {
                status: 'stopped',
                reason: '사용자가 멈췄습니다'
            });
        },
        resume (id) {
            const j = db.get('job', id);
            if (!j) throw new AppError('없는 작업입니다', 404);
            return db.patch('job', id, {
                status: 'queued',
                reason: '',
                items: j.items.map((i)=>i.status === 'fail' ? {
                        ...i,
                        status: 'wait',
                        reason: ''
                    } : i)
            });
        }
    };
}
