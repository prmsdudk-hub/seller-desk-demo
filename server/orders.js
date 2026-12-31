import { AppError, notFound } from './db.js';
import { localDay } from './products.js';
import { MARKETS } from '../core/price.js';
export const TABS = {
    new: [
        'new'
    ],
    ready: [
        'ready'
    ],
    shipping: [
        'shipping'
    ],
    delivered: [
        'delivered'
    ],
    confirmed: [
        'confirmed'
    ],
    claim: [
        'cancel',
        'return',
        'exchange'
    ]
};
const SCOPE = {
    new: 'new',
    ready: 'new',
    shipping: 'shipping',
    delivered: 'shipping',
    confirmed: 'done',
    claim: 'claim',
    all: 'all'
};
const EDITABLE = [
    'workStatus',
    'csMemo',
    'piSource',
    'piDate',
    'piOrderNo',
    'piPriceActual',
    'piCurrency',
    'piExchangeRate',
    'piShippingCost',
    'piOtherCost',
    'piSourcingTracking',
    'courier',
    'tracking',
    'customsCode',
    'customsOnce',
    'customsAuth'
];
const OURS = [
    'courier',
    'tracking',
    'customsCode',
    'customsOnce',
    'customsAuth'
];
const CLAIM_KEYS = [
    'status',
    'claimStatus',
    'claimReason',
    'ref',
    'part'
], STATE_KEYS = [
    'status',
    'claimStatus',
    'claimReason',
    'qty',
    'total',
    'part'
];
const NUMBERS = [
    'piPriceActual',
    'piExchangeRate',
    'piShippingCost',
    'piOtherCost'
];
const digits = (s)=>String(s ?? '').replace(/\D/g, '');
const same = (a, b)=>JSON.stringify(a) === JSON.stringify(b);
const isClaim = (o)=>TABS.claim.includes(o.status);
export function upsert(db, acc, list, since = Date.now()) {
    const old = new Map(db.list('order').map((o)=>[
            o.accountId + '|' + o.marketItemId,
            o
        ])), count = {
        added: 0,
        changed: 0
    };
    db.tx(()=>list.forEach((o)=>{
            const prev = old.get(acc.id + '|' + o.marketItemId), { raw, partial, ...all } = o;
            const all_ = partial && prev ? Object.fromEntries(CLAIM_KEYS.map((k)=>[
                    k,
                    all[k]
                ])) : all, late = prev?.actedAt >= since, fresh = late ? Object.fromEntries(Object.entries(all_).filter(([k])=>!STATE_KEYS.includes(k))) : all_, mine = (prev?.edited ?? []).filter((k)=>prev[k] && fresh[k] !== prev[k]);
            const next = {
                ...prev,
                ...Object.fromEntries(Object.entries(fresh).filter(([k, v])=>v !== undefined && !(EDITABLE.includes(k) && !v) && !mine.includes(k))),
                ...prev?.edited ? {
                    edited: mine
                } : {},
                accountId: acc.id,
                market: acc.market,
                ...prev?.unsure && !late ? {
                    unsure: null
                } : {},
                ...prev?.claimStatus && fresh.status && !isClaim(fresh) ? {
                    claimStatus: null
                } : {}
            };
            if (!prev) {
                db.put('order', next);
                count.added++;
            } else if (!same(prev, next)) {
                db.put('order', next);
                count.changed++;
            }
        }));
    return count;
}
export function view(o, extra = {}) {
    const has = o.piPriceActual !== undefined && o.piPriceActual !== null && o.piPriceActual !== '', rate = o.piCurrency === 'KRW' ? 1 : Number(o.piExchangeRate) || null;
    const guess = (o.settlement ?? o.commission ?? null) === null, commission = guess ? Math.round((o.total ?? 0) * (MARKETS[o.site ?? o.market]?.fee ?? 0) / 100) : o.commission;
    const piPriceKrw = has && rate ? Math.round(Number(o.piPriceActual) * rate) : null, settle = o.settlement ?? (o.total ?? 0) - (commission ?? 0);
    return {
        ...o,
        ...extra,
        settle,
        guess,
        commission,
        commissionPct: commission && o.total ? Math.round(commission / o.total * 1000) / 10 : null,
        piPriceKrw,
        piMargin: piPriceKrw !== null ? settle - piPriceKrw - (Number(o.piShippingCost) || 0) - (Number(o.piOtherCost) || 0) : null
    };
}
const textOf = (o)=>[
        o.marketOrderId,
        o.marketItemId,
        o.productName,
        o.optionName,
        o.sellerCode,
        o.marketProductId,
        o.buyer?.name,
        o.buyer?.phone,
        digits(o.buyer?.phone),
        o.recipient?.name,
        o.recipient?.phone,
        digits(o.recipient?.phone),
        o.recipient?.address,
        o.workStatus,
        o.customsCode,
        ...o.csMemo ?? [],
        o.piSource,
        o.piOrderNo,
        o.courier,
        o.tracking,
        o.accountLabel
    ].join('\n').toLowerCase();
export function search(db, q = {}) {
    const accs = new Map(db.list('account').map((a)=>[
            a.id,
            a
        ])), images = new Map(db.list('product').map((p)=>[
            p.code,
            p
        ])), all = db.list('order').map((o)=>({
            ...o,
            accountLabel: accs.get(o.accountId)?.label ?? '(지워진 계정)'
        }));
    const day = (o)=>localDay(o.paidAt), inDate = (o)=>(!q.from || day(o) >= q.from) && (!q.to || day(o) <= q.to), terms = String(q.q ?? '').split(/[\n,]/).map((s)=>s.trim().toLowerCase()).filter(Boolean);
    const lines = all.reduce((m, o)=>m.set(o.marketOrderId, (m.get(o.marketOrderId) ?? 0) + 1), new Map()), dated = all.filter(inDate);
    const rows = dated.filter((o)=>(!q.tab || q.tab === 'all' || TABS[q.tab]?.includes(o.status)) && (!q.claimStep || q.claimStep === 'done' === (o.claimStatus === 'done')) && (!terms.length || terms.some((t)=>textOf(o).includes(t)))).sort((a, b)=>String(b.paidAt).localeCompare(String(a.paidAt))).map((o)=>{
        const p = images.get(o.sellerCode?.slice(0, 12));
        return view(o, {
            multi: lines.get(o.marketOrderId) > 1 || o.qty > 1,
            productUrl: p ? p.customUrl || p.url : '',
            image: p?.options.find((x)=>x.name === o.optionName)?.image || p?.images[0] || ''
        });
    });
    return {
        rows,
        total: rows.length,
        counts: {
            ...Object.fromEntries(Object.entries(TABS).map(([k, s])=>[
                    k,
                    dated.filter((o)=>s.includes(o.status)).length
                ])),
            all: dated.length
        }
    };
}
export function editOrder(db, id, changes) {
    const o = db.get('order', id);
    if (!o) throw notFound('주문', id);
    const next = {};
    for (const [k, v] of Object.entries(changes)){
        if (!EDITABLE.includes(k)) throw new AppError(`바꿀 수 없는 칸입니다: ${k}`);
        if (NUMBERS.includes(k) && v !== '' && v !== null && !(Number(v) >= 0)) throw new AppError('0 이상의 숫자를 넣으세요');
        next[k] = NUMBERS.includes(k) && v !== '' && v !== null ? Number(v) : v;
    }
    const edited = [
        ...new Set([
            ...o.edited ?? [],
            ...OURS.filter((k)=>k in next && next[k] !== o[k])
        ])
    ];
    return db.patch('order', id, {
        ...next,
        ...edited.length ? {
            edited
        } : {}
    });
}
export async function collect(db, q, env) {
    const accs = db.list('account').filter((a)=>a.active !== false && (!q.market || a.market === q.market));
    if (!accs.length) throw new AppError('연결된 마켓 계정이 없습니다. [마켓 계정 설정]에서 먼저 등록하세요');
    return Promise.all(accs.map(async (a)=>{
        try {
            const api = env.adapters[a.market];
            if (!api?.orders) throw new AppError('이 마켓은 아직 주문 수집을 지원하지 않습니다');
            const since = Date.now(), scope = SCOPE[q.tab] ?? 'all', list = await api.orders(ctxOf(a, env), {
                from: q.from,
                to: q.to,
                scope
            }), n = upsert(db, a, list, since);
            if (scope === 'claim') await fixClaims(db, a, list, q, api, env);
            if (n.added) db.put('notification', {
                kind: 'order',
                title: `${a.label} 새 주문 ${n.added}건`,
                text: '주문/CS 관리에서 확인하세요',
                read: false
            });
            return {
                account: a.label,
                ok: true,
                ...n
            };
        } catch (e) {
            return {
                account: a.label,
                ok: false,
                reason: e.message
            };
        }
    }));
}
async function fixClaims(db, a, list, q, api, env) {
    const seen = new Set(list.map((o)=>o.marketItemId)), stale = db.list('order').filter((o)=>o.accountId === a.id && isClaim(o) && o.claimStatus !== 'done' && !seen.has(o.marketItemId));
    if (!stale.length) return;
    const ids = new Set(stale.map((o)=>o.marketItemId)), from = [
        q.from,
        ...stale.map((o)=>localDay(o.paidAt))
    ].filter(Boolean).sort()[0];
    const since = Date.now();
    upsert(db, a, (await api.orders(ctxOf(a, env), {
        from,
        scope: 'all'
    })).filter((o)=>ids.has(o.marketItemId)), since);
}
const ctxOf = (a, env)=>({
        creds: env.creds(a),
        save: env.save?.(a),
        fetch: env.fetch ?? fetch,
        now: env.now ?? (()=>new Date()),
        log: env.log ?? console.error
    });
const busy = new Set();
export async function alone(key, fn) {
    if (busy.has(key)) throw new AppError('같은 일을 하는 중입니다. 끝난 뒤 다시 확인해 주세요', 409);
    busy.add(key);
    try {
        return await fn();
    } finally{
        busy.delete(key);
    }
}
const CLAIMS = {
    approveCancel: 'cancel',
    rejectCancel: 'cancel',
    approveReturn: 'return',
    rejectReturn: 'return',
    holdReturn: 'return',
    releaseReturn: 'return',
    toExchange: 'return',
    collectExchange: 'exchange',
    reshipExchange: 'exchange',
    rejectExchange: 'exchange',
    holdExchange: 'exchange',
    releaseExchange: 'exchange'
};
const REJECTED = {
    rejectCancel: 'shipping',
    rejectReturn: 'delivered',
    rejectExchange: 'delivered'
};
const afterClaim = (action)=>REJECTED[action] ? {
        status: REJECTED[action],
        claimStatus: null
    } : /^approve/.test(action) ? {
        claimStatus: 'done'
    } : {};
const ACTIONS = {
    confirm: {
        from: [
            'new'
        ],
        call: (api, c, o)=>api.confirm(c, o),
        after: {
            status: 'ready'
        }
    },
    ship: {
        from: [
            'new',
            'ready'
        ],
        check: (o)=>!o.courier || !o.tracking ? '택배사와 송장번호를 먼저 넣으세요' : '',
        call: (api, c, o)=>api.ship(c, o, {
                courier: o.courier,
                tracking: o.tracking
            }),
        after: {
            status: 'shipping'
        }
    },
    updateTracking: {
        from: [
            'shipping',
            'delivered'
        ],
        check: (o)=>!o.courier || !o.tracking ? '택배사와 송장번호를 먼저 넣으세요' : '',
        call: (api, c, o)=>api.updateTracking(c, o, {
                courier: o.courier,
                tracking: o.tracking
            }),
        after: {}
    },
    cancel: {
        from: [
            'new',
            'ready'
        ],
        call: (api, c, o, x)=>api.cancel(c, o, {
                reason: x.reason ?? '품절'
            }),
        after: {
            status: 'cancel',
            claimStatus: 'done'
        }
    },
    sellerReturn: {
        from: [
            'shipping',
            'delivered'
        ],
        call: (api, c, o, x)=>api.sellerReturn(c, o, {
                reason: x.reason ?? ''
            }),
        after: {
            status: 'return',
            claimStatus: 'request'
        }
    },
    requestConfirm: {
        from: [
            'shipping',
            'delivered'
        ],
        call: (api, c, o)=>api.requestConfirm(c, o),
        after: {}
    }
};
export async function act(db, { action, ids, params = {} }, env) {
    const claim = CLAIMS[action], a = ACTIONS[action] ?? (claim && {
        from: [
            claim
        ],
        call: (api, c, o, x)=>api.claim(c, o, action, x),
        after: afterClaim(action)
    }), method = claim ? 'claim' : action;
    if (!a) throw new AppError('모르는 처리입니다');
    if (!ids?.length) throw new AppError('주문을 먼저 선택하세요');
    const out = [];
    for (const id of ids){
        const o = db.get('order', id), acc = o && db.get('account', o.accountId), fail = (reason)=>out.push({
                id,
                orderNo: o?.marketOrderId,
                ok: false,
                reason
            });
        if (!o) {
            fail('없는 주문입니다');
            continue;
        }
        if (!a.from.includes(o.status)) {
            fail('지금 상태에서는 할 수 없는 처리입니다');
            continue;
        }
        if (claim && o.claimStatus === 'done') {
            fail('이미 처리가 끝난 요청입니다');
            continue;
        }
        if (o.unsure) {
            fail(`앞서 보낸 처리가 마켓에 반영됐는지 알 수 없어 멈춰 두었습니다. [주문 수집]으로 지금 상태를 다시 받은 뒤 해 주세요 (${o.unsure})`);
            continue;
        }
        if (a.check?.(o)) {
            fail(a.check(o));
            continue;
        }
        if (!acc) {
            fail('마켓 계정이 지워졌습니다');
            continue;
        }
        if (!env.adapters[o.market]?.[method]) {
            fail('이 마켓은 이 처리를 지원하지 않습니다');
            continue;
        }
        try {
            const r = await alone(id, ()=>a.call(env.adapters[o.market], ctxOf(acc, env), o, params));
            db.patch('order', id, {
                ...a.after,
                ...action === 'approveCancel' && o.part ? {
                    ...o.part,
                    claimStatus: null,
                    claimReason: '',
                    part: null
                } : {},
                ...r?.change,
                actedAt: Date.now()
            });
            out.push({
                id,
                orderNo: o.marketOrderId,
                ok: true,
                ...r?.note && {
                    reason: r.note
                }
            });
        } catch (e) {
            if (e.retryable) db.patch('order', id, {
                unsure: e.message,
                actedAt: Date.now()
            });
            fail(e.message);
        }
    }
    return out;
}
const MAX_MESSAGE = 2000;
const VARS = {
    수취인: (o)=>o.recipient?.name,
    구매자: (o)=>o.buyer?.name,
    상품명: (o)=>o.productName,
    옵션: (o)=>o.optionName,
    주문번호: (o)=>o.marketOrderId,
    택배사: (o)=>o.courier,
    송장번호: (o)=>o.tracking
};
export function messages(orders, { text, to }, sent) {
    if (String(text ?? '').length > MAX_MESSAGE) throw new AppError(`문자는 ${MAX_MESSAGE}자까지입니다`);
    const out = [];
    for (const o of orders){
        const nums = [
            ...new Set([
                to !== 'buyer' && digits(o.recipient?.phone),
                to !== 'recipient' && digits(o.buyer?.phone)
            ].filter(Boolean))
        ];
        for (const n of nums)if (!sent.has(`${o.id}|${n}`)) out.push({
            orderId: o.id,
            to: n,
            text: text.replace(/#\{([^{}]{1,20})\}/g, (m, k)=>VARS[k] ? VARS[k](o) ?? '' : m)
        });
    }
    return out;
}
export async function collectInquiries(db, q, env) {
    const accs = db.list('account').filter((a)=>a.active !== false && env.adapters[a.market]?.inquiries && (!q.market || a.market === q.market));
    return Promise.all(accs.map(async (a)=>{
        try {
            const list = await env.adapters[a.market].inquiries(ctxOf(a, env), q), fresh = list.filter((i)=>!i.answered && !db.get('inquiry', `${a.id}|${i.kind}|${i.id}`)).length;
            if (fresh) db.put('notification', {
                kind: 'inquiry',
                title: `${a.label} 새 문의 ${fresh}건`,
                text: '고객문의 미답변 탭에서 답변하세요',
                read: false
            });
            db.tx(()=>list.forEach((i)=>db.put('inquiry', {
                        ...db.get('inquiry', `${a.id}|${i.kind}|${i.id}`),
                        ...i,
                        unsure: null,
                        marketId: i.id,
                        id: `${a.id}|${i.kind}|${i.id}`,
                        accountId: a.id,
                        market: a.market
                    })));
            return {
                account: a.label,
                ok: true,
                added: list.length
            };
        } catch (e) {
            return {
                account: a.label,
                ok: false,
                reason: e.message
            };
        }
    }));
}
export async function answerInquiry(db, id, text, env) {
    const i = db.get('inquiry', id), acc = i && db.get('account', i.accountId);
    if (!i) throw notFound('문의', id);
    if (!String(text ?? '').trim()) throw new AppError('답변을 적으세요');
    if (!acc || !env.adapters[i.market]?.answer) throw new AppError('이 마켓은 답변 보내기를 지원하지 않습니다');
    if (i.unsure) throw new AppError('앞서 보낸 답변이 마켓에 등록됐는지 알 수 없습니다. [문의 수집]으로 다시 받은 뒤 답변해 주세요');
    await alone(id, ()=>env.adapters[i.market].answer(ctxOf(acc, env), {
            ...i,
            id: i.marketId
        }, text)).catch((e)=>{
        if (e.retryable) db.patch('inquiry', id, {
            unsure: true
        });
        throw e;
    });
    return db.patch('inquiry', id, {
        answered: true,
        answer: text,
        answeredAt: db.now()
    });
}
