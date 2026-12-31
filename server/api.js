import { mkdirSync, writeFileSync, readdirSync, statSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { route } from './http.js';
import { AppError, notFound } from './db.js';
import { readSome } from './net.js';
import * as P from './products.js';
import * as G from './groups.js';
import * as L from './lists.js';
import * as O from './orders.js';
import * as AI from './ai.js';
import * as S from './scout.js';
import { startResync, stopResync } from './resync.js';
import { workImages, undoImages, reviewProduct } from './aiwork.js';
import { createJobs, settleItem } from './jobs.js';
import { missing } from './listing.js';
import { makeConnect } from './connect.js';
import { dashboard } from './dashboard.js';
import { MARKET_NAMES, removeAccount } from './accounts.js';
import { loadRates } from './rates.js';
import { analyze } from './keywords.js';
import { sendSms, checkCustoms } from './messages.js';
import { syncMail, testMail, deleteMail } from './mail.js';
import { writeXlsx, readXlsx } from './xlsx.js';
import { FORWARDERS } from '../core/forwarder.js';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const SETTINGS = [
    'seller',
    'profile',
    'orderView',
    'forwarder',
    'notice',
    'productView'
];
const IMAGE_MAX = 15e6, MAIL_TRIES = 8, MAIL_WINDOW = 15 * 60_000;
const must = (db, kind, id, label)=>db.get(kind, id) ?? (()=>{
        throw notFound(label, id);
    })();
const many = (v)=>v ? String(v).split(',').filter(Boolean) : [];
export const newToken = (db)=>db.put('setting', {
        id: 'token',
        value: randomBytes(24).toString('base64url')
    });
export function ensureToken(db) {
    if (!db.get('setting', 'token')) newToken(db);
    return ()=>db.get('setting', 'token').value;
}
export function makeRoutes(env) {
    return [
        ...productRoutes(env),
        ...collectRoutes(env),
        ...listRoutes(env),
        ...marketRoutes(env),
        ...orderRoutes(env),
        ...toolRoutes(env),
        ...scoutRoutes(env),
        ...mailRoutes(env)
    ];
}
function productRoutes({ db, vault, imageDir, imageLimit, fetch: f }) {
    const get = (id)=>must(db, 'product', id, '상품');
    return [
        route('GET', '/api/products', ({ query: q })=>P.search(db, {
                ...q,
                groups: many(q.groups)
            })),
        route('GET', '/api/products/:id', ({ params: [id] })=>{
            const p = get(id);
            return {
                ...P.viewer(db)(p, true),
                missing: Object.fromEntries([
                    'coupang',
                    'smartstore',
                    'st11',
                    'esm',
                    'cafe24'
                ].map((m)=>[
                        m,
                        missing(db, p, m)
                    ]))
            };
        }),
        route('PATCH', '/api/products/:id', ({ params: [id], body })=>{
            P.editProduct(db, id, body);
            return P.viewer(db)(get(id), true);
        }),
        route('POST', '/api/products/:id/copy', ({ params: [id] })=>P.copyProduct(db, id)),
        route('POST', '/api/products/:id/original', ({ params: [id] })=>{
            const p = get(id);
            P.editProduct(db, id, p.original, 'restore', '처음 담은 사진·상세로 되돌렸습니다');
            return P.viewer(db)(get(id), true);
        }),
        route('POST', '/api/products/bulk', ({ body })=>P.bulk(db, body)),
        route('POST', '/api/products/open-code', ({ body })=>openByCode(db, body.codes)),
        route('POST', '/api/products/:id/ai/:what', ({ params: [id, what], body })=>productAi({
                db,
                vault,
                imageDir,
                imageLimit,
                f
            }, get(id), what, body)),
        route('GET', '/api/trash', ()=>db.list('trash').map(({ detailHtml, original, history, ...t })=>t).reverse()),
        route('POST', '/api/trash/restore', ({ body })=>({
                changed: P.restore(db, body.ids).length
            })),
        route('POST', '/api/trash/purge', ({ body })=>({
                changed: body.ids === 'all' ? db.clear('trash') : db.tx(()=>body.ids.filter((id)=>db.remove('trash', id)).length)
            })),
        route('GET', '/api/image', ({ query })=>fetchImage(query.u, f)),
        route('POST', '/api/images', ({ body })=>({
                url: saveImage(imageDir, body, imageLimit)
            }))
    ];
}
function openByCode(db, codes) {
    const want = new Set(String(codes ?? '').split(/[\s,]+/).filter(Boolean).map((c)=>c.toLowerCase()));
    if (!want.size) throw new AppError('상품코드를 넣으세요');
    const found = db.list('product').filter((p)=>want.has(p.code.toLowerCase()));
    found.filter((p)=>!p.locked).forEach((p)=>P.editProduct(db, p.id, {
            locked: true
        }, 'lock', '상품코드 검색으로 자동 잠금'));
    return {
        found: found.map((p)=>({
                code: p.code,
                name: p.name,
                url: p.customUrl || p.url
            })),
        missing: [
            ...want
        ].filter((c)=>!found.some((p)=>p.code.toLowerCase() === c))
    };
}
async function fetchImage(u, f = fetch) {
    const url = /^\/images\/[\w-]+\.(png|jpg|webp)$/.test(u) ? u : P.webUrl(u);
    if (!url) throw new AppError('사진 주소가 올바르지 않습니다');
    const res = await f(url, {
        redirect: 'error',
        signal: AbortSignal.timeout(20000)
    }).catch(()=>{
        throw new AppError('사진을 받지 못했습니다', 502);
    });
    const type = (res.headers.get('content-type') ?? '').split(';')[0];
    if (!res.ok || !/^image\/(png|jpeg|webp|gif)$/.test(type) || Number(res.headers.get('content-length')) > IMAGE_MAX) throw new AppError('사진 파일이 아닙니다', 502);
    return {
        file: await readSome(res, IMAGE_MAX).catch(()=>{
            throw new AppError('사진이 너무 크거나 받다가 끊겼습니다', 502);
        }),
        type
    };
}
const MAGIC = [
    [
        'png',
        [
            0x89,
            0x50,
            0x4e,
            0x47
        ]
    ],
    [
        'jpg',
        [
            0xff,
            0xd8,
            0xff
        ]
    ],
    [
        'webp',
        [
            0x52,
            0x49,
            0x46,
            0x46
        ]
    ]
];
const used = new Map();
const sizeOf = (dir)=>{
    if (!used.has(dir)) used.set(dir, readdirSync(dir).reduce((n, name)=>n + statSync(join(dir, name)).size, 0));
    return used.get(dir);
};
export function dropUnusedImages(db, dir, now = Date.now()) {
    if (!existsSync(dir)) return 0;
    const inUse = new Set();
    for (const k of db.kinds())for (const d of db.list(k))for (const u of JSON.stringify(d).match(/\/images\/[\w-]+\.\w+/g) ?? [])inUse.add(u.slice(8));
    const old = readdirSync(dir).filter((name)=>!inUse.has(name) && statSync(join(dir, name)).mtimeMs < now - 864e5);
    old.forEach((name)=>rmSync(join(dir, name)));
    used.delete(dir);
    return old.length;
}
export function saveImage(dir, buf, limit = Infinity) {
    const ext = Buffer.isBuffer(buf) && MAGIC.find(([, m])=>m.every((b, i)=>buf[i] === b))?.[0];
    if (!ext) throw new AppError('PNG·JPG·WEBP 사진만 넣을 수 있습니다');
    if (buf.length > IMAGE_MAX) throw new AppError('사진이 너무 큽니다(15MB까지)');
    mkdirSync(dir, {
        recursive: true
    });
    if (limit < Infinity) {
        const total = sizeOf(dir) + buf.length;
        if (total > limit) throw new AppError('사진 저장 공간을 다 썼습니다', 413);
        used.set(dir, total);
    }
    const name = `${randomUUID()}.${ext}`;
    writeFileSync(join(dir, name), buf);
    return `/images/${name}`;
}
const TRANSLATE = '사진 속 외국어 설명 문구를 자연스러운 한국어로 바꿔라. 상품의 모양·색·배치와 상품에 인쇄된 글자는 그대로 둔다.';
const needPrompt = (v)=>{
    if (!String(v ?? '').trim()) throw new AppError('부탁할 말을 적으세요');
    return String(v);
};
export const imageEditor = ({ vault, imageDir, imageLimit, f = fetch })=>async (src, prompt = TRANSLATE)=>{
        const { file, type } = await fetchImage(src, f);
        return saveImage(imageDir, await AI.editImage(vault.keys(), file, type, prompt, f), imageLimit);
    };
async function productAi({ db, vault, imageDir, imageLimit, f }, p, what, body) {
    const keys = vault.keys();
    if (what === 'translate') {
        P.editProduct(db, p.id, await AI.translate(keys, p, f), 'ai', 'AI 번역');
        return {
            ok: true
        };
    }
    if (what === 'names') return {
        names: await AI.suggestNames(keys, p, f)
    };
    if (what === 'review') return reviewProduct(db, p.id, body, (x)=>AI.review(keys, x, f));
    if (what === 'undo') {
        undoImages(db, p.id);
        return {
            ok: true
        };
    }
    const edit = imageEditor({
        vault,
        imageDir,
        f
    });
    if (what === 'images') return workImages(db, p.id, body, (src)=>edit(src, body.translate ? TRANSLATE : needPrompt(body.prompt)), body.detailText ? (html)=>AI.translateHtml(keys, html, f) : null);
    if (what !== 'image') throw new AppError('모르는 AI 기능입니다', 404);
    const src = body.image ?? p.images[0];
    if (!src) throw new AppError('사진이 없습니다');
    const url = await edit(src, body.translate ? TRANSLATE : needPrompt(body.prompt));
    if (body.apply) {
        P.editProduct(db, p.id, {
            images: [
                url,
                ...p.images.filter((x)=>x !== src)
            ]
        }, 'ai', 'AI 사진');
        db.patch('product', p.id, {
            aiImage: true
        });
    }
    return {
        url
    };
}
function collectRoutes({ db, version }) {
    return [
        route('GET', '/api/groups', ({ query })=>db.list('group').filter((g)=>!query.source || g.source === query.source).map(G.summary).reverse()),
        route('POST', '/api/groups', ({ body })=>G.summary(G.saveGroup(db, body))),
        route('POST', '/api/groups/:id/run', ({ params: [id] })=>G.summary(G.runGroup(db, id))),
        route('POST', '/api/groups/:id/stop', ({ params: [id] })=>G.summary(G.stopGroup(db, id))),
        route('POST', '/api/groups/:id/copy', ({ params: [id] })=>G.summary(G.copyGroup(db, id))),
        route('DELETE', '/api/groups/:id', ({ params: [id] })=>G.deleteGroup(db, id)),
        route('GET', '/api/resync', ()=>db.list('resync').reverse().slice(0, 30)),
        route('POST', '/api/resync', ({ body })=>{
            const r = startResync(db, body.ids);
            return {
                id: r.id,
                count: r.rows.length
            };
        }),
        route('POST', '/api/resync/:id/stop', ({ params: [id] })=>stopResync(db, id)),
        route('GET', '/api/collect-log', ({ query: q })=>db.list('collectLog').filter((l)=>(!q.source || l.source === q.source) && (!q.status || l.status === q.status) && (!q.from || P.localDay(l.createdAt) >= q.from) && (!q.to || P.localDay(l.createdAt) <= q.to)).reverse().slice(0, 2000)),
        route('GET', '/api/collect/ping', ()=>{
            db.put('setting', {
                id: 'extension',
                seenAt: db.now()
            });
            return {
                ok: true,
                version,
                groups: db.list('group').map((g)=>({
                        id: g.id,
                        name: g.name,
                        source: g.source,
                        count: g.rows.length,
                        max: 50
                    })),
                collectedIds: db.list('product').map((p)=>p.sourceId),
                queue: G.queue(db)
            };
        }),
        route('POST', '/api/collect/import', ({ body })=>({
                results: P.importItems(db, body)
            })),
        route('POST', '/api/collect/row-fail', ({ body })=>{
            P.failRow(db, body);
            return {
                ok: true
            };
        })
    ];
}
function listRoutes({ db, token }) {
    return [
        route('GET', '/api/lists/:kind', ({ params: [k] })=>L.listOf(db, k)),
        route('POST', '/api/lists/:kind', ({ params: [k], body })=>L.saveMany(db, k, body.items)),
        route('POST', '/api/lists/:kind/remove', ({ params: [k], body })=>L.removeMany(db, k, body.ids)),
        route('POST', '/api/lists/:kind/starter', ({ params: [k] })=>{
            if (!L.STARTER[k]) throw new AppError('기본 목록이 없습니다', 404);
            const have = new Set(db.list(k).map((w)=>w.word));
            const items = L.STARTER[k].filter((w)=>!have.has(w.word));
            return items.length ? {
                added: L.saveMany(db, k, items).added
            } : {
                added: 0
            };
        }),
        route('GET', '/api/settings/:id', ({ params: [id] })=>{
            if (!SETTINGS.includes(id)) throw new AppError('없는 설정입니다', 404);
            return db.get('setting', id) ?? (id === 'forwarder' ? Object.fromEntries(Object.entries(FORWARDERS).map(([k, [, make]])=>[
                    k,
                    make()
                ])) : {});
        }),
        route('PUT', '/api/settings/:id', ({ params: [id], body })=>{
            if (!SETTINGS.includes(id)) throw new AppError('없는 설정입니다', 404);
            return db.put('setting', {
                ...body,
                id
            });
        }),
        route('POST', '/api/forwarder/apply', ()=>({
                changed: P.applyForwarder(db)
            })),
        route('GET', '/api/connection', ()=>({
                token: token(),
                extensionSeenAt: db.get('setting', 'extension')?.seenAt ?? null
            })),
        route('POST', '/api/connection/new-token', ()=>{
            db.put('setting', {
                id: 'token',
                value: randomBytes(24).toString('base64url')
            });
            return {
                token: token()
            };
        }),
        route('GET', '/api/notifications', ()=>db.list('notification').reverse().slice(0, 500)),
        route('POST', '/api/notifications/read', ({ body })=>{
            db.list('notification').filter((n)=>!n.read && (body.ids === 'all' || body.ids.includes(n.id))).forEach((n)=>db.patch('notification', n.id, {
                    read: true
                }));
            return {
                ok: true
            };
        }),
        route('POST', '/api/notifications/remove', ({ body })=>({
                removed: body.ids === 'all' ? db.clear('notification') : body.ids.filter((id)=>db.remove('notification', id)).length
            }))
    ];
}
function marketRoutes({ db, vault, adapters, runner, fetch: f }) {
    const acc = (id)=>must(db, 'account', id, '마켓 계정'), show = (a)=>vault.showAccount(a, adapters), ctxOf = (a)=>({
            creds: vault.creds(a),
            save: vault.save(a),
            fetch: f,
            now: ()=>new Date(),
            log: console.error
        }), link = makeConnect(db, {
        adapters,
        vault,
        ctxOf
    });
    const kick = (jobs)=>{
        setImmediate(()=>runner.tick().catch((e)=>console.error('작업 오류', e.stack)));
        return {
            jobs: jobs.length,
            items: jobs.reduce((n, j)=>n + j.items.length, 0),
            unsure: jobs.unsure ?? 0
        };
    };
    return [
        route('GET', '/api/markets', ()=>Object.entries(MARKET_NAMES).map(([id, name])=>({
                    id,
                    name,
                    ready: Boolean(adapters[id]),
                    fields: (adapters[id]?.fields ?? []).filter((x)=>!x.hidden),
                    can: Object.keys(adapters[id] ?? {}).filter((k)=>typeof adapters[id][k] === 'function')
                }))),
        route('GET', '/api/accounts', ()=>db.list('account').map(show)),
        route('POST', '/api/accounts', ({ body })=>show(vault.saveAccount(body, adapters))),
        route('DELETE', '/api/accounts/:id', async ({ params: [id] })=>{
            const a = acc(id), ctx = {
                ...ctxOf(a),
                save: ()=>{}
            };
            removeAccount(db, id);
            if (!ctx.creds.refreshToken) return {
                ok: true
            };
            try {
                await adapters[a.market].disconnect(ctx);
                return {
                    ok: true
                };
            } catch (e) {
                return {
                    ok: true,
                    note: `계정은 지웠지만 카페24 쪽 연결은 끊지 못했습니다. 카페24 관리자의 앱 관리에서 끊어 주세요: ${e.message}`
                };
            }
        }),
        route('POST', '/api/accounts/:id/test', async ({ params: [id] })=>{
            const a = acc(id);
            try {
                const r = await adapters[a.market].test(ctxOf(a));
                db.patch('account', id, {
                    status: 'ok',
                    checkedAt: db.now(),
                    error: ''
                });
                return {
                    ok: true,
                    detail: r?.detail ?? ''
                };
            } catch (e) {
                db.patch('account', id, {
                    status: 'error',
                    checkedAt: db.now(),
                    error: e.message
                });
                throw new AppError(e.message, 502);
            }
        }),
        route('POST', '/api/connect/finish', ({ body })=>link.finish(body)),
        route('POST', '/api/accounts/:id/connect', ({ params: [id] })=>link.start(id)),
        route('POST', '/api/accounts/:id/disconnect', ({ params: [id] })=>link.stop(id)),
        route('GET', '/api/accounts/:id/choices', ({ params: [id] })=>link.choices(id)),
        route('GET', '/api/market-status', ()=>{
            const all = db.list('product');
            return db.list('account').map((a)=>{
                const mine = all.flatMap((p)=>(p.markets[a.market] ?? []).filter((e)=>e.accountId === a.id));
                return {
                    ...show(a),
                    uploaded: mine.length,
                    lastUpload: mine.map((e)=>e.uploadedAt).sort().at(-1) ?? null,
                    waiting: db.list('job').filter((j)=>j.accountId === a.id && [
                            'queued',
                            'running',
                            'waiting'
                        ].includes(j.status)).reduce((n, j)=>n + j.items.filter((i)=>i.status === 'wait').length, 0)
                };
            });
        }),
        route('POST', '/api/jobs', ({ body })=>kick(createJobs(db, body))),
        route('GET', '/api/jobs', ()=>db.list('job').reverse().slice(0, 200)),
        route('POST', '/api/jobs/:id/stop', ({ params: [id] })=>runner.stop(id)),
        route('POST', '/api/jobs/:id/settle', ({ params: [id], body })=>settleItem(db, id, body)),
        route('POST', '/api/jobs/:id/resume', ({ params: [id] })=>kick([
                runner.resume(id)
            ]))
    ];
}
function orderRoutes({ db, vault, adapters, fetch: f }) {
    const env = {
        adapters,
        creds: vault.creds,
        save: vault.save,
        fetch: f
    }, pick = (ids)=>ids.map((id)=>db.get('order', id)).filter(Boolean);
    return [
        route('GET', '/api/orders', ({ query })=>O.search(db, query)),
        route('POST', '/api/orders/collect', async ({ body })=>{
            const r = await O.collect(db, body, env);
            db.put('setting', {
                id: 'orderCollected',
                at: db.now()
            });
            return {
                results: r
            };
        }),
        route('PATCH', '/api/orders/:id', ({ params: [id], body })=>O.view(O.editOrder(db, id, body))),
        route('POST', '/api/orders/bulk-edit', ({ body })=>{
            db.tx(()=>body.ids.forEach((id)=>O.editOrder(db, id, body.changes)));
            return {
                changed: body.ids.length
            };
        }),
        route('POST', '/api/orders/act', async ({ body })=>({
                results: await O.act(db, body, env)
            })),
        route('POST', '/api/orders/message-preview', ({ body })=>({
                messages: O.messages(pick(body.ids), body, sentSet(db, body))
            })),
        route('POST', '/api/orders/message', ({ body })=>O.alone(db, async ()=>{
                if (!String(body.text ?? '').trim()) throw new AppError('보낼 글을 적으세요');
                const list = O.messages(pick(body.ids), body, sentSet(db, body));
                if (!list.length) throw new AppError('보낼 사람이 없습니다(이미 보냈거나 번호가 없습니다)');
                const save = (l)=>db.tx(()=>l.forEach((m)=>db.put('sentMessage', {
                                ...m,
                                template: templateOf(body)
                            })));
                const failed = await sendSms(vault.keys(), list, f).catch((e)=>{
                    if (e.unsure) save(list);
                    throw e;
                }), ok = list.filter((_, i)=>!failed.has(i));
                save(ok);
                return {
                    sent: ok.length,
                    failed: failed.size
                };
            })),
        route('POST', '/api/orders/customs', async ({ body })=>{
            const out = [];
            for (const o of pick(body.ids)){
                const code = o.customsOnce || o.customsCode;
                const r = code ? await checkCustoms(vault.keys(), {
                    code,
                    name: o.recipient?.name,
                    phone: o.recipient?.phone
                }, f) : {
                    ok: false,
                    reason: '통관부호가 없습니다'
                };
                db.patch('order', o.id, {
                    customsMatch: r.ok ? '일치' : `불일치: ${r.reason}`
                });
                out.push({
                    id: o.id,
                    ...r
                });
            }
            return {
                results: out
            };
        }),
        route('GET', '/api/inquiries', ({ query: q })=>db.list('inquiry').filter((i)=>(!q.market || i.market === q.market) && (!q.from || P.localDay(i.askedAt) >= q.from) && (!q.to || P.localDay(i.askedAt) <= q.to)).sort((a, b)=>String(b.askedAt).localeCompare(String(a.askedAt)))),
        route('POST', '/api/inquiries/collect', async ({ body })=>({
                results: await O.collectInquiries(db, body, env)
            })),
        route('POST', '/api/inquiries/answer', ({ body })=>O.answerInquiry(db, body.id, body.text, env))
    ];
}
const templateOf = (body)=>String(body.name ?? '').trim() || `글: ${body.text ?? ''}`;
const sentSet = (db, body)=>new Set(body.again ? [] : db.list('sentMessage').filter((m)=>m.template === templateOf(body)).map((m)=>`${m.orderId}|${m.to}`));
function toolRoutes({ db, vault, fetch: f }) {
    return [
        route('GET', '/api/dashboard', ({ query })=>dashboard(db, query)),
        route('GET', '/api/rates', ()=>loadRates(db, f)),
        route('GET', '/api/keys', ()=>vault.showKeys()),
        route('PUT', '/api/keys', ({ body })=>{
            vault.saveKeys(body);
            return vault.showKeys();
        }),
        route('POST', '/api/keys/test-ai', async ()=>({
                models: await AI.testKey(vault.keys(), f)
            })),
        route('POST', '/api/keywords', async ({ body })=>({
                rows: await analyze(body.keyword, vault.keys(), f)
            })),
        route('POST', '/api/xlsx', ({ body })=>{
            if (!Array.isArray(body.rows)) throw new AppError('엑셀로 만들 자료가 없습니다');
            return {
                file: writeXlsx(body.rows, body.sheet),
                type: XLSX,
                name: `${String(body.name ?? '자료').replace(/[\\/:*?"<>|]/g, '_')}.xlsx`
            };
        }),
        route('POST', '/api/xlsx/read', ({ body })=>{
            try {
                return {
                    rows: readXlsx(body)
                };
            } catch (e) {
                throw new AppError(e.message);
            }
        })
    ];
}
function scoutRoutes({ db, vault, fetch: f }) {
    const kick = (id)=>{
        S.runScout(db, id, vault.keys(), f).catch((e)=>console.error('스카우트 오류', e.stack));
        return {
            ok: true,
            id
        };
    };
    return [
        route('GET', '/api/scout', ()=>db.list('scout').reverse()),
        route('POST', '/api/scout', ({ body })=>kick(S.saveScout(db, body, vault.keys()).id)),
        route('POST', '/api/scout/:id/run', ({ params: [id] })=>{
            must(db, 'scout', id, '스카우트 그룹');
            db.patch('scout', id, {
                status: 'running'
            });
            return kick(id);
        }),
        route('POST', '/api/scout/:id/stop', ({ params: [id] })=>{
            must(db, 'scout', id, '스카우트 그룹');
            return db.patch('scout', id, {
                status: 'stopped'
            });
        }),
        route('POST', '/api/scout/:id/source', ({ params: [id], body })=>{
            S.setSource(db, id, body.itemId, String(body.url ?? '').trim());
            return {
                ok: true
            };
        }),
        route('POST', '/api/scout/:id/drop', ({ params: [id], body })=>{
            S.dropItems(db, id, body.ids);
            return {
                ok: true
            };
        }),
        route('POST', '/api/scout/:id/groups', ({ params: [id], body })=>S.toGroups(db, id, body.ids)),
        route('DELETE', '/api/scout/:id', ({ params: [id] })=>{
            must(db, 'scout', id, '스카우트 그룹');
            db.remove('scout', id);
            return {
                ok: true
            };
        })
    ];
}
function mailRoutes({ db, vault }) {
    let tries = [];
    const slow = ()=>{
        const now = Date.now();
        tries = [
            ...tries.filter((t)=>t > now - MAIL_WINDOW),
            now
        ];
        if (tries.length > MAIL_TRIES) throw new AppError('메일 연결을 여러 번 시도했습니다. 15분 뒤 다시 해 주세요', 429);
    };
    const acc = (id)=>must(db, 'mailAccount', id, '메일'), show = ({ sealed, ...m })=>m;
    const sync = async (m)=>{
        try {
            return {
                email: m.email,
                ok: true,
                ...await syncMail(db, vault.openMail(m))
            };
        } catch (e) {
            db.patch('mailAccount', m.id, {
                error: e.message,
                checkedAt: db.now()
            });
            return {
                email: m.email,
                ok: false,
                reason: e.message
            };
        }
    };
    return [
        route('GET', '/api/mail/accounts', ()=>db.list('mailAccount').map(show)),
        route('POST', '/api/mail/accounts', async ({ body })=>{
            slow();
            const before = db.list('mailAccount').find((x)=>x.email === body.email), m = vault.saveMail(body);
            try {
                await testMail(vault.openMail(m));
            } catch (e) {
                if (before) db.put('mailAccount', before);
                else db.remove('mailAccount', m.id);
                throw e;
            }
            return show(m);
        }),
        route('DELETE', '/api/mail/accounts/:id', ({ params: [id] })=>{
            acc(id);
            db.list('mail').filter((m)=>m.accountId === id).forEach((m)=>db.remove('mail', m.id));
            db.remove('mailAccount', id);
            return {
                ok: true
            };
        }),
        route('GET', '/api/mail', ()=>db.list('mail').sort((a, b)=>b.date.localeCompare(a.date))),
        route('POST', '/api/mail/sync', async ()=>({
                results: await Promise.all(db.list('mailAccount').map(sync))
            })),
        route('POST', '/api/mail/done', ({ body })=>{
            body.ids.forEach((id)=>db.patch('mail', id, {
                    done: body.done !== false
                }));
            return {
                ok: true
            };
        }),
        route('POST', '/api/mail/read', ({ body })=>{
            body.ids.forEach((id)=>db.patch('mail', id, {
                    read: true
                }));
            return {
                ok: true
            };
        }),
        route('POST', '/api/mail/remove', async ({ body })=>{
            const list = body.ids.map((id)=>db.get('mail', id)).filter(Boolean);
            for (const [id, mails] of Map.groupBy(list, (m)=>m.accountId)){
                await deleteMail(vault.openMail(acc(id)), mails);
                mails.forEach((m)=>db.remove('mail', m.id));
            }
            return {
                removed: list.length
            };
        })
    ];
}
