import { AppError } from './db.js';
import { newMarginTpl, newShipPolicy } from './products.js';
import { newRegTpl } from './listing.js';
import { DEFAULT_MARGIN_TEMPLATE, MARKETS, MAX_DISCOUNT } from '../core/price.js';
const ALL = [
    'taobao',
    'ali',
    'amazon'
];
const word = (d)=>({
        word: '',
        mode: 'word',
        sources: ALL,
        option: false,
        ...d
    });
const numbers = (d, keys)=>{
    for (const k of keys)if (d[k] !== '' && !(Number(d[k]) >= 0)) throw new AppError(`0 이상의 숫자를 넣으세요: ${k}`);
    return {
        ...d,
        ...Object.fromEntries(keys.filter((k)=>d[k] !== '').map((k)=>[
                k,
                Number(d[k])
            ]))
    };
};
const named = (d)=>{
    if (!String(d.name ?? '').trim()) throw new AppError('이름을 넣으세요');
    return d;
};
function margin(d) {
    const t = numbers(named({
        ...DEFAULT_MARGIN_TEMPLATE,
        ...d
    }), [
        'marginRate',
        'marginWon',
        'discount',
        'extraMargin',
        'minProfit',
        'cny',
        'usd',
        'jpy'
    ]);
    if ([
        t.cny,
        t.usd,
        t.jpy
    ].some((v)=>!(Number(v) > 0))) throw new AppError('환율은 0보다 커야 합니다');
    const blank = (v)=>v === undefined || v === null || v === '';
    for (const [m, own] of Object.entries(t.markets ?? {}))if ([
        'marginRate',
        'discount',
        'extraMargin'
    ].some((k)=>!blank(own[k]) && !(Number(own[k]) >= 0)) || !blank(own.weight) && !Number.isFinite(Number(own.weight))) throw new AppError(`${MARKETS[m]?.name ?? m} 칸에는 0 이상의 숫자를 넣으세요`);
    if (t.type !== 'won') {
        for (const [m, own] of Object.entries(t.markets ?? {}))if (Number(blank(own.marginRate) ? t.marginRate : own.marginRate) + Number(own.weight || 0) < 0) throw new AppError(`${MARKETS[m]?.name ?? m}: 마진율과 보정을 더한 값이 0보다 작아 원가 아래로 팔릴 수 있습니다`);
    }
    if (t.discountType === 'rate' && [
        t,
        ...Object.values(t.markets ?? {})
    ].some((x)=>Number(x.discount) > MAX_DISCOUNT)) throw new AppError(`할인율은 ${MAX_DISCOUNT}%까지 넣을 수 있습니다`);
    return t;
}
export const KINDS = {
    banWord: (d)=>needWord(word({
            mode: 'contains',
            ...d
        })),
    removeWord: (d)=>needWord(word(d)),
    convertWord: (d)=>needWord(word({
            to: '',
            ...d
        })),
    banItem: (d)=>{
        if (!ALL.includes(d.source) || !String(d.itemId ?? '').trim()) throw new AppError('소싱처와 상품ID를 넣으세요');
        return {
            memo: '',
            ...d,
            itemId: String(d.itemId).trim()
        };
    },
    banCategory: (d)=>{
        if (!String(d.path ?? '').trim()) throw new AppError('카테고리를 넣으세요');
        return {
            sub: true,
            sources: ALL,
            memo: '',
            ...d,
            path: String(d.path).split('>').map((s)=>s.trim()).filter(Boolean).join(' > ')
        };
    },
    category: (d)=>({
            markets: {},
            ...d,
            path: String(d.path ?? '').split('>').map((s)=>s.trim()).filter(Boolean).join(' > ') || (()=>{
                throw new AppError('카테고리를 넣으세요');
            })()
        }),
    marginTpl: margin,
    shipPolicy: (d)=>numbers(named({
            ...newShipPolicy(''),
            ...d
        }), [
            'fee',
            'freeOver',
            'jeju',
            'island',
            'returnFee',
            'exchangeFee'
        ]),
    regTpl: (d)=>named({
            ...newRegTpl(''),
            ...d
        }),
    pageTpl: (d)=>named({
            top: '',
            bottom: '',
            topOn: true,
            bottomOn: true,
            ...d
        }),
    address: named,
    business: named,
    messageTpl: named,
    exportTpl: named,
    prompt: named,
    savedKeyword: (d)=>d
};
const WORD_MAX = 100;
const needWord = (d)=>{
    const w = String(d.word ?? '').trim();
    if (!w) throw new AppError('단어를 넣으세요');
    if (w.length > WORD_MAX || String(d.to ?? '').length > WORD_MAX) throw new AppError(`단어는 ${WORD_MAX}자까지 넣을 수 있습니다`);
    if (![
        'word',
        'contains'
    ].includes(d.mode)) throw new AppError('띄어쓰기 방식이 올바르지 않습니다');
    return {
        ...d,
        word: w
    };
};
const DEFAULTED = [
    'marginTpl',
    'shipPolicy',
    'regTpl',
    'pageTpl',
    'address'
];
const KEY = {
    banWord: (d)=>d.word.toLowerCase(),
    removeWord: (d)=>d.word.toLowerCase(),
    convertWord: (d)=>d.word.toLowerCase(),
    banItem: (d)=>d.source + d.itemId,
    banCategory: (d)=>d.path,
    category: (d)=>d.path,
    savedKeyword: (d)=>d.keyword
};
const kindOf = (k)=>{
    if (!Object.hasOwn(KINDS, k)) throw new AppError('모르는 목록입니다', 404);
    return KINDS[k];
};
export function saveMany(db, kind, docs) {
    const clean = kindOf(kind);
    if (!Array.isArray(docs) || !docs.length) throw new AppError('넣을 것이 없습니다');
    return db.tx(()=>{
        const keyOf = KEY[kind], have = new Map(keyOf ? db.list(kind).map((d)=>[
                keyOf(d),
                d
            ]) : []), saved = [];
        let added = 0;
        for (const raw of docs){
            const old = raw.id ? db.get(kind, raw.id) : null, d = clean({
                ...old,
                ...raw
            }), twin = keyOf && have.get(keyOf(d));
            if (twin && twin.id !== d.id && old) throw new AppError('이미 있는 항목입니다');
            const first = DEFAULTED.includes(kind) && !db.count(kind), r = db.put(kind, {
                ...twin ?? {},
                ...d,
                id: old?.id ?? twin?.id,
                ...first ? {
                    isDefault: true
                } : {}
            });
            if (r.isDefault) db.list(kind).filter((x)=>x.isDefault && x.id !== r.id).forEach((x)=>db.patch(kind, x.id, {
                    isDefault: false
                }));
            if (!old && !twin) added++;
            if (keyOf) have.set(keyOf(r), r);
            saved.push(r);
        }
        return {
            added,
            saved: saved.length > 200 ? saved.length : saved
        };
    });
}
const USED_BY = {
    marginTpl: 'marginTplId',
    shipPolicy: 'shipPolicyId'
};
export function removeMany(db, kind, ids) {
    kindOf(kind);
    const field = USED_BY[kind], gone = field && new Set(ids === 'all' ? db.list(kind).map((x)=>x.id) : ids), base = field && db.list(kind).find((x)=>x.isDefault);
    const users = field ? db.list('product').filter((p)=>gone.has(p[field] || base?.id)).length : 0;
    if (users) throw new AppError(`이 항목을 쓰는 상품이 ${users}개 있어 지울 수 없습니다. 지우면 판매가가 바뀝니다. 상품에서 다른 것으로 바꾼 뒤 지워 주세요`);
    return db.tx(()=>{
        const n = ids === 'all' ? db.clear(kind) : ids.filter((id)=>db.remove(kind, id)).length;
        if (DEFAULTED.includes(kind)) {
            const left = db.list(kind);
            if (left.length && !left.some((x)=>x.isDefault)) db.patch(kind, left[0].id, {
                isDefault: true
            });
        }
        return {
            removed: n
        };
    });
}
export const listOf = (db, kind)=>{
    kindOf(kind);
    return db.list(kind);
};
const B = (words, over)=>words.map((w)=>({
            word: w,
            ...over
        }));
export const STARTER = {
    banWord: B([
        '성인용품',
        '전자담배',
        '레이저포인터',
        '몰래카메라',
        '도청기',
        '전기충격기',
        '가스총',
        '모의총포',
        '석궁',
        '의약품',
        '콘택트렌즈',
        '도수안경',
        '위조',
        '레플리카',
        '짝퉁',
        '미러급',
        '성인 용품',
        '전자 담배',
        '레이저 포인터',
        '몰래 카메라',
        '전기 충격기',
        '모의 총포',
        '콘택트 렌즈',
        '도수 안경'
    ], {
        mode: 'contains'
    }),
    removeWord: B([
        '정품',
        '신상',
        '무료배송',
        '특가',
        '당일발송',
        '도매',
        '핫딜',
        '인기',
        '최저가',
        '1+1'
    ], {
        mode: 'word'
    })
};
