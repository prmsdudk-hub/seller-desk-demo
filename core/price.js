export const ESM_SITES = {
    gmkt: 'gmarket',
    iac: 'auction'
};
export const MARKETS = {
    coupang: {
        name: '쿠팡',
        fee: 10.6,
        feeOn: 'sale'
    },
    smartstore: {
        name: '스마트스토어',
        fee: 5.6,
        feeOn: 'sale'
    },
    auction: {
        name: '옥션',
        fee: 10,
        feeOn: 'list'
    },
    gmarket: {
        name: '지마켓',
        fee: 10,
        feeOn: 'list'
    },
    st11: {
        name: '11번가',
        fee: 10,
        feeOn: 'list'
    },
    cafe24: {
        name: '카페24',
        fee: 3.5,
        feeOn: 'sale'
    },
    kakao: {
        name: '카카오',
        fee: 5.5,
        feeOn: 'sale'
    },
    toss: {
        name: '토스',
        fee: 8,
        feeOn: 'sale'
    }
};
export const DEFAULT_MARGIN_TEMPLATE = {
    type: 'rate',
    marginRate: 25,
    marginWon: 0,
    discountType: 'rate',
    discount: 0,
    extraMargin: 0,
    minProfit: 3000,
    rounding: 'ceil100',
    cny: 210,
    usd: 1500,
    jpy: 9,
    markets: {}
};
const MIN_SHARE = 0.05;
const grossUp = (won, share)=>won / Math.max(share, MIN_SHARE);
export const MAX_DISCOUNT = 95;
const EPS = 1e-6;
const up = (v, unit)=>Math.ceil(v / unit - EPS) * unit;
const ROUNDERS = {
    ceil100: (v)=>up(v, 100),
    ceil500: (v)=>up(v, 500),
    end900: (v)=>up(v, 1000) - 100,
    none: (v)=>v
};
const num = (v, name)=>{
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) throw new Error(`${name} 값이 올바르지 않습니다: ${v}`);
    return n;
};
export const pick = (own, base)=>own === undefined || own === null || own === '' ? base : own;
const effectiveFee = (m, discountRate)=>m.feeOn === 'list' ? m.fee / 100 / (1 - discountRate) : m.fee / 100;
function settingsFor(template, market) {
    const own = template.markets?.[market] ?? {};
    return {
        rate: (num(pick(own.marginRate, template.marginRate), '마진율') + Number(own.weight || 0)) / 100,
        discount: num(pick(own.discount, template.discount), '할인'),
        extra: num(pick(own.extraMargin, template.extraMargin), '추가마진')
    };
}
const wholeRate = (discount)=>Math.floor(Math.min(num(discount || 0, '할인'), MAX_DISCOUNT)) / 100;
export const shownList = (sale, discount)=>Math.round(sale / (1 - wholeRate(discount)));
export function priceFor({ cost, template, market, shipIncluded = 0 }) {
    const c = num(cost, '원가');
    const m = MARKETS[market];
    if (!m) throw new Error(`모르는 마켓: ${market}`);
    const s = settingsFor(template, market);
    const byRate = template.discountType === 'rate';
    const d = byRate ? Math.min(s.discount, MAX_DISCOUNT) / 100 : 0;
    const off = byRate ? 0 : s.discount;
    const f = effectiveFee(m, d);
    const base = c + (m.feeOn === 'list' ? m.fee / 100 * off : 0);
    const flat = template.type === 'won';
    let raw = grossUp(base + (flat ? num(template.marginWon, '마진 금액') : 0), 1 - f - (flat ? 0 : s.rate)) + grossUp(s.extra, 1 - f);
    const floor = grossUp(base + num(template.minProfit, '최소 마진') + s.extra, (1 - f) * (1 - d)) * (1 - d);
    const guarded = template.minProfit > 0 && raw < floor;
    if (guarded) raw = floor;
    const round = ROUNDERS[template.rounding] ?? ROUNDERS.ceil100;
    let sale, list;
    if (byRate) {
        const rough = round(raw / (1 - d));
        sale = round(rough - Math.round(rough * d));
        list = shownList(sale, s.discount);
    } else {
        sale = round(round(raw + off) - off);
        list = sale + off;
    }
    const fee = Math.round((m.feeOn === 'list' ? list : sale) * m.fee / 100);
    const profit = sale - fee - c;
    return {
        listPrice: Math.round(list) + shipIncluded,
        salePrice: sale + shipIncluded,
        fee,
        profit,
        guarded,
        discountWon: Math.round(list - sale),
        marginPct: sale ? Math.round(profit / sale * 1000) / 10 : 0
    };
}
export function calcMargin({ buy, rate, ship, local, etc, sale, discount = 0, market }) {
    const m = MARKETS[market];
    const totalCost = Math.round(num(buy || 0, '매입가') * num(rate, '환율')) + num(ship || 0, '해외배송') + num(local || 0, '국내배송') + num(etc || 0, '기타');
    const s = num(sale || 0, '판매가');
    const listPrice = shownList(s, discount);
    const fee = Math.round((m.feeOn === 'list' ? listPrice : s) * m.fee / 100);
    const profit = s - fee - totalCost;
    return {
        totalCost,
        listPrice,
        fee,
        profit,
        marginPct: s ? Number((profit / s * 100).toFixed(1)) : 0
    };
}
const MIN_TARGET_SHARE = 0.02;
export function targetPrice({ totalCost, marginPct, discount = 0, market }) {
    const share = 1 - effectiveFee(MARKETS[market], wholeRate(discount)) - marginPct / 100;
    return share >= MIN_TARGET_SHARE ? Math.ceil(totalCost / share / 10) * 10 : null;
}
export const costKrw = (amount, currency, template)=>Math.round(num(amount, '원가') * (({
        CNY: template.cny,
        USD: template.usd,
        JPY: template.jpy,
        KRW: 1
    })[currency] ?? (()=>{
        throw new Error(`모르는 통화: ${currency}`);
    })()));
