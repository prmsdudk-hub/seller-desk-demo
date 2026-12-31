const NOT_FOR_SALE = /勿拍|请勿|補差|补差|差价|구매\s*금지|구매하지\s*마|차액\s*결제/;
export const OPTION_LIMITS = {
    coupang: null,
    cafe24: null,
    smartstore: [
        -0.5,
        1
    ],
    auction: [
        -0.5,
        0.5
    ],
    gmarket: [
        -0.5,
        0.5
    ],
    st11: [
        -1,
        1
    ]
};
export function findCheapOptions(options) {
    if (options.length <= 2 || options.some((o)=>!(o.cost > 0))) return [];
    const flagged = options.filter((o)=>NOT_FOR_SALE.test(o.name));
    const rest = options.filter((o)=>!flagged.includes(o));
    const prices = [
        ...new Set(rest.map((o)=>o.cost))
    ].sort((a, b)=>a - b);
    const cheap = prices.length > 1 && prices[0] * 3 <= prices[1] ? rest.filter((o)=>o.cost === prices[0]) : [];
    const out = options.filter((o)=>flagged.includes(o) || cheap.includes(o));
    return out.length < options.length ? out : [];
}
const inLimit = (price, base, [lo, hi])=>price >= base * (1 + lo) && price <= base * (1 + hi);
export function applyOptionLimit(options, market, policy) {
    const limit = OPTION_LIMITS[market];
    const star = options.find((o)=>o.star);
    const pool = star && market !== 'coupang' ? options.filter((o)=>o.salePrice >= star.salePrice) : options;
    const sorted = [
        ...pool
    ].sort((a, b)=>a.salePrice - b.salePrice);
    const base = (policy === 'dropLow' ? sorted.at(-1) : sorted[0])?.salePrice ?? 0;
    const keep = !limit ? pool : pool.filter((o)=>policy === 'dropLow' ? inLimit(base, o.salePrice, limit) : inLimit(o.salePrice, base, limit));
    const dropped = options.filter((o)=>!keep.includes(o));
    const groups = [];
    if (policy === 'split') {
        for(let left = sorted; left.length;){
            const g = limit ? left.filter((o)=>o === left[0] || inLimit(o.salePrice, left[0].salePrice, limit)) : left;
            groups.push(g);
            left = left.filter((o)=>!g.includes(o));
        }
    }
    return {
        base,
        keep,
        dropped,
        groups
    };
}
