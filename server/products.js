import { randomInt } from 'node:crypto';
import { AppError, notFound } from './db.js';
import { isInside } from './net.js';
import { MARKETS, DEFAULT_MARGIN_TEMPLATE, priceFor, costKrw, pick, shownList } from '../core/price.js';
import * as W from '../core/words.js';
import { findCheapOptions } from '../core/options.js';
import { forwarderFee } from '../core/forwarder.js';
import { applyFresh } from './resync.js';
export const SOURCES = {
    taobao: '타오바오',
    amazon: '아마존',
    ali: '알리익스프레스'
};
export const LIST_MARKETS = [
    'coupang',
    'smartstore',
    'auction',
    'gmarket',
    'st11',
    'cafe24'
];
const TRASH_DAYS = 7, DAY = 864e5, NAME_MAX = 100;
const CURRENCIES = [
    'CNY',
    'USD',
    'JPY',
    'KRW'
];
const CODE_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';
export const newCode = ()=>'SD' + Array.from({
        length: 10
    }, ()=>CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
export const newMarginTpl = (name, isDefault = false)=>({
        ...DEFAULT_MARGIN_TEMPLATE,
        name,
        isDefault
    });
export const newShipPolicy = (name, isDefault = false)=>({
        name,
        isDefault,
        type: 'paid',
        fee: '',
        freeOver: '',
        jeju: 0,
        island: 0,
        courier: '',
        returnFee: '',
        exchangeFee: '',
        coupangMaxReturn: false,
        guide: '',
        goodsflow: ''
    });
export const newGroup = (g)=>({
        name: '',
        source: 'taobao',
        memo: '',
        useBan: true,
        useRemove: true,
        useConvert: true,
        excludeCheap: false,
        translateImages: false,
        status: 'ready',
        rows: [],
        ...g
    });
const VIDEO = /<iframe\b[^>]*?\bsrc\s*=\s*"https:\/\/(www\.youtube\.com\/embed|player\.vimeo\.com\/video)\/([\w-]+)[^"]*"[^>]*>\s*<\/iframe>/gi;
const OK_TAGS = new Set('p div span br b strong i em u s strike h1 h2 h3 h4 h5 h6 ul ol li a img table thead tbody tr td th blockquote hr center font figure figcaption sup sub'.split(' '));
const OK_ATTRS = new Set('href src alt style width height align colspan rowspan color size target'.split(' '));
const OK_LINK = /^(https?:\/\/|\/\/|\/images\/)/i, BAD_STYLE = /url\s*\(|expression|position\s*:\s*fixed|&(?!quot;)/i;
const GONE_TAGS = /<(script|style|iframe|object|embed|template|noscript|svg|math)\b[\s\S]*?<\/\1\s*>/gi;
const TAG = /<!--[\s\S]*?-->|<(\/?)([a-z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|</gi, ATTR = /([^\s"'<>/=]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+))?/g;
const attrsOf = (text)=>[
        ...text.matchAll(ATTR)
    ].map(([, k, v = ''])=>[
            k.toLowerCase(),
            v.replace(/^["']|["']$/g, '').trim()
        ]).filter(([k, v])=>OK_ATTRS.has(k) && !([
            'href',
            'src'
        ].includes(k) && !OK_LINK.test(v)) && !(k === 'src' && /^(https?:)?\/\//i.test(v) && !webUrl(v.replace(/^\/\//, 'https://').replace(/&amp;/g, '&'))) && !(k === 'style' && BAD_STYLE.test(v))).map(([k, v])=>` ${k}="${v.replace(/"/g, '&quot;').replace(/</g, '&lt;')}"`).join('');
const strip = (html)=>html.replace(GONE_TAGS, '').replace(TAG, (m, end, tag, attrs)=>!tag ? m === '<' ? '&lt;' : '' : !OK_TAGS.has(tag.toLowerCase()) ? '' : end ? `</${tag.toLowerCase()}>` : `<${tag.toLowerCase()}${attrsOf(attrs)}>`);
export function cleanHtml(input) {
    let html = String(input ?? '').replace(/[⟦⟧]/g, '').replace(/https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?(?=\/images\/)/gi, '').replace(VIDEO, '⟦$1/$2⟧'), before;
    do {
        before = html;
        html = strip(html);
    }while (html !== before)
    return html.replace(/⟦(www\.youtube\.com\/embed|player\.vimeo\.com\/video)\/([\w-]+)⟧/g, '<iframe src="https://$1/$2" width="640" height="360" allowfullscreen></iframe>');
}
export function webUrl(v) {
    try {
        const u = new URL(String(v));
        return /^https?:$/.test(u.protocol) && !isInside(u.hostname) ? u.href : null;
    } catch  {
        return null;
    }
}
const localImage = (v)=>/^\/images\/[\w-]+\.(png|jpg|webp)$/.test(String(v));
export const cleanImages = (list)=>[
        ...new Set((Array.isArray(list) ? list : []).filter((v)=>localImage(v) || webUrl(v)))
    ].slice(0, 100);
const amount = (v)=>typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
function checkItem(it) {
    if (!it || typeof it !== 'object') throw new AppError('상품 정보가 비어 있습니다');
    const name = W.tidy(it.name || it.nameOriginal), url = webUrl(it.url), price = amount(it.price);
    if (!it.sourceId) throw new AppError('상품 번호를 읽지 못했습니다');
    if (!name) throw new AppError('상품 이름을 읽지 못했습니다');
    if (!url) throw new AppError('상품 주소가 올바르지 않습니다');
    if (!CURRENCIES.includes(it.currency)) throw new AppError(`모르는 통화입니다: ${it.currency}`);
    const options = (Array.isArray(it.options) ? it.options : []).slice(0, 500).map((o, i)=>{
        if (amount(o.price) === null || !W.tidy(o.name)) throw new AppError(`옵션 ${i + 1}번의 이름이나 가격을 읽지 못했습니다`);
        return {
            id: String(o.id ?? i),
            name: W.tidy(o.name),
            nameOriginal: W.tidy(o.nameOriginal ?? o.name),
            price: o.price,
            stock: amount(o.stock) ?? 999,
            image: webUrl(o.image) ?? ''
        };
    });
    if (!options.length && price === null) throw new AppError('가격을 읽지 못했습니다');
    return {
        sourceId: String(it.sourceId),
        url,
        name,
        nameOriginal: W.tidy(it.nameOriginal || name),
        currency: it.currency,
        images: cleanImages(it.images),
        detailHtml: cleanHtml(it.detailHtml).slice(0, 2e6),
        shipping: amount(it.shipping) ?? 0,
        weight: amount(it.weight),
        options: options.length ? options : [
            {
                id: '0',
                name: '단일상품',
                nameOriginal: '',
                price,
                stock: 999,
                image: ''
            }
        ]
    };
}
export const byDefault = (list, id)=>list.find((x)=>x.id === id) ?? list.find((x)=>x.isDefault) ?? list[0] ?? null;
const inBannedCategory = (db, path, source)=>path && db.list('banCategory').find((c)=>(!c.sources || c.sources.includes(source)) && (path === c.path || c.sub !== false && path.startsWith(c.path + ' >')));
export const minOption = (options)=>options.filter((o)=>!o.excluded).reduce((m, o)=>!m || o.price < m.price ? o : m, null);
export function importItems(db, { groupId, source, items }) {
    if (!SOURCES[source]) throw new AppError('모르는 소싱처입니다');
    if (!Array.isArray(items) || !items.length) throw new AppError('담을 상품이 없습니다');
    const run = groupId ? db.get('resync', groupId) : null;
    if (run) return db.tx(()=>items.map((raw)=>refresh(db, run, raw)));
    const group = groupId ? db.get('group', groupId) : null;
    if (groupId && !group) throw notFound('수집그룹', groupId);
    const have = new Map(db.list('product').map((p)=>[
            p.source + p.sourceId,
            p.id
        ])), binned = new Set(db.list('trash').filter(registered).map((p)=>p.source + p.sourceId));
    const rules = {
        ban: group?.useBan === false ? [] : db.list('banWord'),
        remove: group?.useRemove === false ? [] : db.list('removeWord'),
        convert: group?.useConvert === false ? [] : db.list('convertWord')
    };
    const banned = new Set(db.list('banItem').map((b)=>b.source + b.itemId));
    return db.tx(()=>items.map((raw)=>{
            const r = importOne(db, raw, {
                group,
                source,
                have,
                binned,
                rules,
                banned
            });
            db.put('collectLog', {
                groupId: group?.id ?? null,
                groupName: group?.name ?? '',
                source,
                sourceId: String(raw?.sourceId ?? ''),
                name: String(raw?.name ?? raw?.nameOriginal ?? ''),
                ...r
            });
            if (group) markRow(db, group.id, raw, r);
            return {
                sourceId: String(raw?.sourceId ?? ''),
                ...r
            };
        }));
}
function refresh(db, run, raw) {
    let r;
    try {
        r = applyFresh(db, run, checkItem(raw), raw.rowId);
    } catch (e) {
        if (!(e instanceof AppError)) throw e;
        r = {
            status: 'fail',
            reason: e.message
        };
    }
    markRow(db, run.id, raw, r);
    return {
        sourceId: String(raw?.sourceId ?? ''),
        ...r
    };
}
function importOne(db, raw, { group, source, have, binned, rules, banned }) {
    try {
        const it = checkItem(raw), key = source + it.sourceId;
        if (have.has(key)) return {
            status: 'dup',
            reason: '이미 담은 상품입니다',
            productId: have.get(key)
        };
        if (binned.has(key)) return {
            status: 'dup',
            reason: '마켓에 올라가 있는 채로 휴지통에 있는 상품입니다. 휴지통에서 복원해 주세요'
        };
        if (banned.has(key)) return {
            status: 'blocked',
            reason: '수집금지상품입니다'
        };
        const row = group?.rows.find(rowMatch(group.rows, raw)) ?? {};
        const cat = inBannedCategory(db, row.category, source);
        if (cat) return {
            status: 'blocked',
            reason: `금지카테고리: ${cat.path}`
        };
        const ruled = W.applyCollectRules(it, rules, source);
        if (ruled.blocked) return {
            status: 'blocked',
            reason: `금지키워드: ${ruled.blocked}`
        };
        let options = ruled.product.options;
        if (group?.excludeCheap) {
            const cheap = new Set(findCheapOptions(options.map((o)=>({
                    ...o,
                    cost: o.price
                }))).map((o)=>o.id));
            options = options.map((o)=>cheap.has(o.id) ? {
                    ...o,
                    excluded: true,
                    why: '초저가'
                } : o);
        }
        let live = 0;
        if (row.optionLimit > 0) options = options.filter((o)=>o.excluded || live++ < row.optionLimit);
        const tplId = row.marginTplId || null, tpl = byDefault(db.list('marginTpl'), tplId) ?? DEFAULT_MARGIN_TEMPLATE;
        const cost = costKrw(minOption(options).price, it.currency, tpl);
        if (group?.minKrw && cost < group.minKrw || group?.maxKrw && cost > group.maxKrw) return {
            status: 'blocked',
            reason: `가격 범위 밖입니다(원가 ${cost.toLocaleString()}원)`
        };
        const fee = group?.includeForwarder ? forwarderCost(db, {
            ...it,
            source
        }, tpl) : 0, extra = fee ?? 0;
        const p = db.put('product', {
            ...ruled.product,
            shipping: it.shipping + extra,
            forwarder: extra,
            forwarderMissing: fee === null && it.weight > 0,
            options,
            code: newCode(),
            source,
            groupId: group?.id ?? null,
            category: row.category || '',
            shipOverride: amount(row.shipping),
            marginTplId: tplId,
            shipPolicyId: null,
            memo: row.memo || group?.memo || '',
            locked: false,
            reviewed: false,
            tagsSmart: [],
            tagsCoupang: [],
            notice: {},
            markets: {},
            original: {
                images: it.images,
                detailHtml: it.detailHtml
            },
            collectedAt: stamp(db),
            history: [
                {
                    at: stamp(db),
                    type: 'create',
                    text: '상품을 담았습니다'
                }
            ]
        });
        if (group?.translateImages) db.put('translate', {
            id: p.id
        });
        have.set(key, p.id);
        return {
            status: 'ok',
            productId: p.id
        };
    } catch (e) {
        if (!(e instanceof AppError)) throw e;
        return {
            status: 'fail',
            reason: e.message
        };
    }
}
const stamp = (db)=>db.now();
function forwarderCost(db, p, tpl) {
    const table = p.source === 'amazon' ? /co\.jp/.test(p.url) ? 'jp' : 'us' : 'cn', t = db.get('setting', 'forwarder')?.[table];
    return t ? forwarderFee(t, p, {
        USD: tpl.usd,
        JPY: tpl.jpy,
        CNY: tpl.cny
    }[t.currency] ?? 1) : null;
}
export function applyForwarder(db) {
    const tpls = db.list('marginTpl');
    return db.tx(()=>db.list('product').filter((p)=>!(p.weight > 0) || p.forwarderMissing).reduce((n, p)=>{
            const fee = forwarderCost(db, p, byDefault(tpls, p.marginTplId) ?? DEFAULT_MARGIN_TEMPLATE);
            if (fee === null || fee === p.forwarder && !p.forwarderMissing) return n;
            db.patch('product', p.id, {
                shipping: p.shipping - (p.forwarder ?? 0) + fee,
                forwarder: fee,
                forwarderMissing: false
            });
            return n + 1;
        }, 0));
}
function rowMatch(rows, raw) {
    const byId = raw?.rowId && rows.some((row)=>row.id === raw.rowId);
    return (row)=>byId ? row.id === raw.rowId : raw?.url && row.url === raw.url || row.sourceId && row.sourceId === String(raw?.sourceId);
}
export function markRow(db, groupId, raw, r) {
    const kind = db.get('group', groupId) ? 'group' : 'resync', g = db.get(kind, groupId);
    if (!g) return;
    const hit = rowMatch(g.rows, raw);
    const rows = g.rows.some(hit) ? g.rows.map((row)=>hit(row) ? {
            ...row,
            status: r.status,
            reason: r.reason ?? ''
        } : row) : [
        ...g.rows,
        {
            id: String(raw?.sourceId),
            sourceId: String(raw?.sourceId),
            url: String(raw?.url ?? ''),
            status: r.status,
            reason: r.reason ?? ''
        }
    ];
    const left = rows.some((x)=>x.url && !x.status);
    db.patch(kind, g.id, {
        rows,
        ...g.status === 'running' && !left ? {
            status: 'done',
            doneAt: stamp(db)
        } : {}
    });
}
export function shipFee(policy, p) {
    return Number([
        p.shipOverride,
        policy?.fee,
        p.shipping,
        0
    ].find((v)=>v !== undefined && v !== null && v !== ''));
}
export function shipIncluded(policy, p, optionPrice, currency) {
    if (policy.type === 'freeIncluded') return shipFee(policy, p);
    if (policy.type === 'amazon49') return currency === 'USD' && optionPrice >= Number(policy.freeOver || 49) ? 0 : shipFee(policy, p);
    return 0;
}
const whole = (r)=>{
    const listPrice = Math.round(r.listPrice), salePrice = Math.round(r.salePrice);
    return {
        ...r,
        listPrice,
        salePrice,
        discountWon: listPrice - salePrice,
        profit: Math.round(r.profit)
    };
};
function priceOption(o, p, tpl, policy, market) {
    const cost = o.costOverride ?? costKrw(o.price, p.currency, tpl), ship = shipIncluded(policy, p, o.price, p.currency), r = priceFor({
        cost,
        template: tpl,
        market,
        shipIncluded: ship
    });
    const shipCut = Math.round(ship * MARKETS[market].fee / 100);
    if (!(o.saleOverride > 0)) return {
        ...whole({
            ...r,
            cost
        }),
        shipCut
    };
    const own = o.saleOverride - ship, off = Number(pick(tpl.markets?.[market]?.discount, tpl.discount)), listPrice = tpl.discountType === 'rate' ? shownList(own, off) + ship : o.saleOverride + off;
    const fee = Math.max(0, Math.round((MARKETS[market].feeOn === 'list' ? listPrice - ship : own) * MARKETS[market].fee / 100)), profit = own - fee - cost;
    return {
        listPrice,
        salePrice: o.saleOverride,
        discountWon: listPrice - o.saleOverride,
        fee,
        profit,
        guarded: false,
        cost,
        marginPct: own > 0 ? Math.round(profit / own * 1000) / 10 : -100,
        shipCut
    };
}
const visitsOf = (db)=>db.get('setting', 'visit') ? new Map(db.list('visitProduct').map((v)=>[
            v.id,
            v.markets
        ])) : null;
export function viewer(db) {
    const tpls = db.list('marginTpl'), policies = db.list('shipPolicy'), groups = new Map(db.list('group').map((g)=>[
            g.id,
            g.name
        ])), visits = visitsOf(db);
    return (p, withOptions = false)=>{
        const tpl = byDefault(tpls, p.marginTplId) ?? DEFAULT_MARGIN_TEMPLATE, policy = byDefault(policies, p.shipPolicyId), live = p.options.filter((o)=>!o.excluded);
        const costs = live.map((o)=>o.costOverride ?? costKrw(o.price, p.currency, tpl)), low = minOption(p.options);
        const priced = policy && live.length ? Object.fromEntries(LIST_MARKETS.map((m)=>[
                m,
                live.map((o)=>priceOption(o, p, tpl, policy, m))
            ])) : null;
        const cheapest = (list)=>list.reduce((a, b)=>b.salePrice < a.salePrice ? b : a);
        const view = {
            ...p,
            cost: costs.length ? Math.min(...costs) : 0,
            price: low?.price ?? 0,
            ship: shipFee(policy, p),
            groupName: groups.get(p.groupId) ?? '',
            visits: visits && (visits.get(p.id) ?? {}),
            policyName: policy?.name ?? '',
            marginName: tpl.name ?? '',
            stock: live.length ? Math.min(...live.map((o)=>o.stockOverride ?? o.stock)) : 0,
            prices: priced && Object.fromEntries(Object.entries(priced).map(([m, l])=>[
                    m,
                    cheapest(l)
                ])),
            url: p.customUrl || p.url
        };
        if (withOptions) view.optionPrices = priced && Object.fromEntries(live.map((o, i)=>[
                o.id,
                Object.fromEntries(LIST_MARKETS.map((m)=>[
                        m,
                        priced[m][i]
                    ]))
            ]));
        else {
            view.detailImages = (p.detailHtml.match(/<img\b/gi) ?? []).length;
            delete view.detailHtml;
            delete view.aiBackup;
            delete view.original;
            delete view.history;
        }
        return view;
    };
}
const SEARCH_BY = {
    name: (p)=>p.name,
    marketId: (p)=>Object.values(p.markets).flat().map((r)=>r.marketProductId).join(' '),
    code: (p)=>p.code,
    sourceId: (p)=>p.sourceId,
    memo: (p)=>p.memo
};
const yes = (want, is)=>!want || want === 'all' || want === 'yes' === Boolean(is);
const registered = (p)=>Object.values(p.markets).some((l)=>l.length);
export function search(db, q = {}) {
    const terms = String(q.q ?? '').split(',').map((s)=>s.trim().toLowerCase()).filter(Boolean), by = SEARCH_BY[q.by] ?? SEARCH_BY.name, view = viewer(db);
    const dateOf = (p)=>String(p[({
            edited: 'updatedAt',
            uploaded: 'uploadedAt'
        })[q.dateBy] ?? 'collectedAt'] ?? '');
    const busy = new Set(q.busy === 'no' ? db.list('job').filter((j)=>[
            'queued',
            'running',
            'waiting'
        ].includes(j.status)).flatMap((j)=>j.items.filter((i)=>[
                'wait',
                'sending'
            ].includes(i.status)).map((i)=>i.productId)) : []);
    const reg = String(q.reg ?? '').split(',').filter(Boolean).map((x)=>x.split(':')), ai = String(q.ai ?? '').split(',').filter(Boolean), numbers = new Map(q.catBy === 'naver' ? db.list('category').map((c)=>[
            c.path,
            c.markets?.smartstore
        ]) : []);
    const inAccount = (p, id)=>Object.values(p.markets).flat().some((e)=>e.accountId === id), categoryOf = (p)=>q.catBy === 'naver' ? String(p.marketCategory?.smartstore || numbers.get(p.category) || '') : p.category;
    let rows = db.list('product').filter((p)=>(!terms.length || terms.some((t)=>by(p).toLowerCase().includes(t))) && (!q.source || p.source === q.source) && (!q.groups?.length || q.groups.includes(p.groupId)) && yes(q.reviewed, p.reviewed) && yes(q.locked, p.locked) && (q.aiImage === 'partial' ? p.aiFailed > 0 : yes(q.aiImage, p.aiImage)) && !(q.busy === 'no' && busy.has(p.id)) && yes(q.translated, p.translated) && (!q.category || categoryOf(p).includes(q.category)) && (!ai.length || ai.some((x)=>x === 'none' ? !p.aiReview : p.aiReview?.flags?.includes(x))) && reg.every(([id, want])=>inAccount(p, id) === (want === 'yes')) && (!q.from || localDay(dateOf(p)) >= q.from) && (!q.to || dateOf(p) && localDay(dateOf(p)) <= q.to) && (!q.registered || (q.market ? Boolean(p.markets[q.market]?.length) : registered(p)) === (q.registered === 'yes')));
    if (q.visitBy) {
        const seen = visitsOf(db), want = Number(q.visits) || 0, total = (p)=>q.market && q.market !== 'esm' ? seen?.get(p.id)?.[q.market] ?? 0 : Object.values(seen?.get(p.id) ?? {}).reduce((a, b)=>a + b, 0);
        rows = rows.filter((p)=>(q.market ? p.markets[q.market]?.length : registered(p)) && (q.visitBy === 'under' ? total(p) < want : total(p) >= want));
    }
    if (q.priceBy) rows = rows.filter((p)=>{
        const v = view(p), n = q.priceBy === 'cost' ? v.cost : v.prices?.[q.priceMarket || 'coupang']?.[q.priceBy === 'profit' ? 'profit' : 'salePrice'] ?? 0;
        return (!q.min || n >= +q.min) && (!q.max || n <= +q.max);
    });
    rows.reverse();
    const size = Math.min(1000, Math.max(1, Number(q.size) || 100)), page = Math.max(1, Number(q.page) || 1);
    return {
        total: rows.length,
        page,
        size,
        ids: q.withIds ? rows.map((p)=>p.id) : undefined,
        rows: rows.slice((page - 1) * size, page * size).map((p)=>view(p))
    };
}
export const localDay = (iso)=>iso ? new Date(iso).toLocaleDateString('sv-SE') : '';
const EDITABLE = {
    name: (v)=>{
        const n = W.tidy(v);
        if (!n) throw new AppError('상품명을 입력하세요');
        if (n.length > NAME_MAX) throw new AppError(`상품명은 ${NAME_MAX}자까지입니다`);
        return n;
    },
    images: cleanImages,
    detailHtml: cleanHtml,
    category: W.tidy,
    memo: (v)=>String(v ?? '').slice(0, 1000),
    shipOverride: (v)=>optionalMoney(v, '배송비'),
    marginTplId: (v)=>v || null,
    shipPolicyId: (v)=>v || null,
    groupId: (v)=>v || null,
    tagsSmart: (v)=>tags(v, 10),
    tagsCoupang: (v)=>tags(v, 20),
    notice: (v)=>Object.fromEntries(Object.entries(v ?? {}).map(([k, x])=>[
                k,
                String(x)
            ])),
    locked: Boolean,
    reviewed: Boolean,
    marketCategory: (v)=>({
            ...v
        }),
    customUrl: (v)=>{
        if (!v) return '';
        const u = webUrl(v);
        if (!u) throw new AppError('주소가 올바르지 않습니다');
        return u;
    },
    options: (v)=>{
        if (!Array.isArray(v) || !v.length) throw new AppError('옵션이 하나 이상 있어야 합니다');
        return v.map(cleanOption);
    }
};
const optionalMoney = (v, label)=>{
    if (v === '' || v === null || v === undefined) return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) throw new AppError(`${label}는 0 이상의 숫자여야 합니다`);
    return Math.round(n);
};
const tags = (v, max)=>[
        ...new Set((v ?? []).map(W.tidy).filter(Boolean))
    ].slice(0, max);
const cleanOption = (o)=>{
    const name = W.tidy(o.name);
    if (!name) throw new AppError('옵션명이 비어 있습니다');
    if (amount(o.price) === null) throw new AppError('옵션 원가가 올바르지 않습니다');
    return {
        ...o,
        name,
        costOverride: optionalMoney(o.costOverride, '원가'),
        saleOverride: optionalMoney(o.saleOverride, '판매가'),
        stockOverride: optionalMoney(o.stockOverride, '재고')
    };
};
export function editProduct(db, id, changes, type = 'edit', text) {
    const p = db.get('product', id);
    if (!p) throw notFound('상품', id);
    const next = {};
    for (const [k, v] of Object.entries(changes)){
        if (!EDITABLE[k]) throw new AppError(`바꿀 수 없는 칸입니다: ${k}`);
        next[k] = EDITABLE[k](v);
    }
    const line = {
        at: stamp(db),
        type,
        text: text ?? `고침: ${Object.keys(next).join(', ')}`
    };
    return db.patch('product', id, {
        ...next,
        history: [
            ...p.history,
            line
        ].slice(-100)
    });
}
export function copyProduct(db, id) {
    const p = db.get('product', id);
    if (!p) throw notFound('상품', id);
    const { id: _, createdAt, ...rest } = p;
    return db.put('product', {
        ...rest,
        code: newCode(),
        name: p.name,
        locked: false,
        markets: {},
        collectedAt: stamp(db),
        history: [
            {
                at: stamp(db),
                type: 'copy',
                text: `${p.code} 를 복사했습니다`
            }
        ]
    });
}
const textOnly = (html, fn)=>html.replace(/(^|>)([^<]+)/g, (_, a, t)=>a + (t.trim() ? fn(t) : t));
const NAME_ACTIONS = {
    dedupeWords: (n)=>W.dedupeWords(n),
    stripSpecial: (n)=>W.stripSpecial(n),
    limitLength: (n, x)=>W.limitLength(n, need(x.max, '최대 글자수')),
    addKeyword: (n, x)=>W.addKeyword(n, needText(x.keyword, '추가할 키워드'), x.where).slice(0, NAME_MAX),
    replaceWord: (n, x)=>W.replaceWord(n, needText(x.from, '찾을 단어'), x.to ?? '', x.whole !== false),
    shuffle: (n, x)=>W.shuffle(n, Math.max(0, Number(x.fixed) || 0))
};
const need = (v, label)=>{
    const n = Number(v);
    if (!(n >= 1)) throw new AppError(`${label}를 1 이상으로 넣으세요`);
    return n;
};
const needText = (v, label)=>{
    const t = W.tidy(v);
    if (!t) throw new AppError(`${label}를 넣으세요`);
    return t;
};
const FIELD_ACTIONS = {
    lock: ()=>({
            locked: true
        }),
    unlock: ()=>({
            locked: false
        }),
    review: ()=>({
            reviewed: true
        }),
    unreview: ()=>({
            reviewed: false
        }),
    memo: (x)=>({
            memo: x.memo ?? ''
        }),
    shipping: (x)=>({
            shipOverride: x.fee
        }),
    margin: (x)=>({
            marginTplId: x.id
        }),
    policy: (x)=>({
            shipPolicyId: x.id
        }),
    category: (x)=>({
            category: needText(x.category, '카테고리')
        }),
    url: (x)=>({
            customUrl: x.url ?? ''
        }),
    group: (x)=>({
            groupId: x.id
        })
};
function applyWords(db, p, x, kind) {
    const rules = db.list(kind), one = kind === 'removeWord' ? W.removeWord : W.convertWord, all = (t, list)=>list.reduce((s, r)=>one(s, r), t), whole = rules.map((r)=>({
            ...r,
            mode: 'word'
        })), out = {};
    if (x.name) {
        const n = all(p.name, rules);
        if (n && n !== p.name) out.name = n;
    }
    if (x.detail) {
        const d = textOnly(p.detailHtml, (t)=>all(t, rules));
        if (d !== p.detailHtml) out.detailHtml = d;
    }
    if (x.option) {
        const seen = new Set(), options = p.options.map((o)=>{
            const name = all(o.name, whole), bad = !name || seen.has(name);
            seen.add(name);
            return bad ? {
                ...o,
                excluded: true,
                why: '이름이 비거나 겹침'
            } : {
                ...o,
                name
            };
        });
        if (options.some((o)=>!o.excluded) && JSON.stringify(options) !== JSON.stringify(p.options)) out.options = options;
    }
    return out;
}
function banHits(p, all) {
    const rules = all.filter((r)=>!r.sources || r.sources.includes(p.source));
    const nameWords = rules.filter((r)=>W.matchWord(p.name, r)).map((r)=>r.word), opt = rules.filter((r)=>r.option), options = p.options.filter((o)=>!o.excluded && opt.some((r)=>W.matchWord(o.name, r)));
    return {
        nameWords,
        options,
        optionWords: opt.filter((r)=>options.some((o)=>W.matchWord(o.name, r))).map((r)=>r.word)
    };
}
export function moveToTrash(db, products, ban) {
    const at = stamp(db), banned = new Set(ban ? db.list('banItem').map((b)=>b.source + b.itemId) : []);
    for (const p of products){
        db.put('trash', {
            ...p,
            deletedAt: at
        });
        db.remove('product', p.id);
        if (ban && !banned.has(p.source + p.sourceId) && banned.add(p.source + p.sourceId)) db.put('banItem', {
            source: p.source,
            itemId: p.sourceId,
            memo: p.name
        });
    }
    return products.length;
}
function duplicates(products) {
    const keep = [], drop = [];
    const sorted = [
        ...products
    ].sort((a, b)=>(b.locked || registered(b)) - (a.locked || registered(a)) || a.collectedAt.localeCompare(b.collectedAt));
    for (const p of sorted)(!(p.locked || registered(p)) && keep.some((k)=>k.name === p.name || k.source === p.source && k.sourceId === p.sourceId) ? drop : keep).push(p);
    return drop;
}
const cheapOf = (p)=>findCheapOptions(p.options.filter((o)=>!o.excluded).map((o)=>({
            ...o,
            cost: o.price
        })));
export function bulk(db, { action, ids, params = {} }) {
    if (!Array.isArray(ids) || !ids.length) throw new AppError('상품을 먼저 선택하세요');
    const products = ids.map((id)=>db.get('product', id)).filter(Boolean);
    const each = (fn, text)=>db.tx(()=>{
            let changed = 0;
            for (const p of products){
                const raw = fn(p), c = raw?.name ? {
                    ...raw,
                    name: W.limitLength(raw.name, NAME_MAX) || raw.name.slice(0, NAME_MAX)
                } : raw;
                if (c && Object.keys(c).length) {
                    editProduct(db, p.id, c, action, text?.(p, c));
                    changed++;
                }
            }
            return {
                changed
            };
        });
    if (NAME_ACTIONS[action]) return each((p)=>{
        const n = NAME_ACTIONS[action](p.name, params);
        return n && n !== p.name ? {
            name: n
        } : null;
    }, (p, c)=>`상품명: ${p.name} → ${c.name}`);
    if (FIELD_ACTIONS[action]) return each(()=>FIELD_ACTIONS[action](params));
    if (action === 'applyRemove') return each((p)=>applyWords(db, p, params, 'removeWord'));
    if (action === 'applyConvert') return each((p)=>applyWords(db, p, params, 'convertWord'));
    if (action === 'originalName') {
        if (!products.some((p)=>p.source === 'ali')) throw new AppError('알리익스프레스 상품을 선택하세요');
        return each((p)=>p.source === 'ali' && p.nameOriginal && p.nameOriginal !== p.name ? {
                name: p.nameOriginal.slice(0, NAME_MAX)
            } : null);
    }
    const ban = db.list('banWord');
    if (action === 'banSearch') return {
        found: products.map((p)=>({
                id: p.id,
                code: p.code,
                name: p.name,
                image: p.images[0],
                locked: p.locked,
                ...banHits(p, ban)
            })).filter((f)=>f.nameWords.length || f.options.length)
    };
    if (action === 'cheapPreview') return {
        found: products.map((p)=>({
                id: p.id,
                code: p.code,
                name: p.name,
                image: p.images[0],
                total: p.options.filter((o)=>!o.excluded).length,
                options: cheapOf(p)
            })).filter((f)=>f.options.length)
    };
    if (action === 'cheapApply') return each((p)=>{
        const keep = new Set(params.keep?.[p.id] ?? []), out = new Set(cheapOf(p).map((o)=>o.id).filter((id)=>!keep.has(id)));
        return out.size ? {
            options: p.options.map((o)=>out.has(o.id) ? {
                    ...o,
                    excluded: true,
                    why: '초저가'
                } : o)
        } : null;
    });
    if (action === 'dupPreview') return {
        found: duplicates(products).map((p)=>({
                id: p.id,
                code: p.code,
                name: p.name
            }))
    };
    if (action === 'dupRemove') return db.tx(()=>({
            changed: moveToTrash(db, duplicates(products))
        }));
    if (action === 'delete' || action === 'banDelete') return db.tx(()=>removeProducts(db, products, action, params, ban, each));
    throw new AppError(`모르는 기능입니다: ${action}`);
}
function removeProducts(db, products, action, params, ban, each) {
    if (action === 'delete') {
        const free = products.filter((p)=>!p.locked && (params.scope === 'collected' || !registered(p)));
        return {
            changed: moveToTrash(db, free, params.ban),
            locked: products.filter((p)=>p.locked).length,
            needMarket: products.filter((p)=>!p.locked && params.scope !== 'collected' && registered(p)).map((p)=>p.id)
        };
    }
    const hits = new Map(products.map((p)=>[
            p.id,
            banHits(p, ban)
        ])), all = (p)=>hits.get(p.id).nameWords.length || hits.get(p.id).options.length && hits.get(p.id).options.length === p.options.filter((o)=>!o.excluded).length;
    const gone = products.filter((p)=>all(p) && !p.locked), free = gone.filter((p)=>!registered(p));
    const cut = each((p)=>{
        const out = new Set(hits.get(p.id).options.map((o)=>o.id));
        return !all(p) && out.size ? {
            options: p.options.map((o)=>out.has(o.id) ? {
                    ...o,
                    excluded: true,
                    why: '금지키워드'
                } : o)
        } : null;
    }).changed;
    return {
        changed: moveToTrash(db, free),
        optionCut: cut,
        needMarket: gone.filter(registered).map((p)=>p.id)
    };
}
export function restore(db, ids) {
    return db.tx(()=>ids.map((id)=>db.get('trash', id)).filter(Boolean).map(({ deletedAt, ...p })=>{
            db.put('product', p);
            db.remove('trash', p.id);
            return p.id;
        }));
}
export function purgeTrash(db, nowMs = Date.now()) {
    const old = db.list('trash').filter((t)=>nowMs - Date.parse(t.deletedAt) >= TRASH_DAYS * DAY && !registered(t));
    old.forEach((t)=>db.remove('trash', t.id));
    return old.length;
}
