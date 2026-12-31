import { createHmac } from 'node:crypto';
import { AppError } from './db.js';
const MAX_SHOP_CALLS = 30, TREND_GROUPS = 5, SEASON_TIMES = 1.5;
export const volume = (v)=>typeof v === 'number' ? v : /</.test(String(v)) ? 5 : Number(String(v).replace(/,/g, '')) || 0;
export const adSignature = (secret, ts, method, uri)=>createHmac('sha256', secret).update(`${ts}.${method}.${uri}`).digest('base64');
export function mergeKeyword(ad, shop) {
    const pc = volume(ad.monthlyPcQcCnt), mobile = volume(ad.monthlyMobileQcCnt), v = pc + mobile, prices = (shop?.items ?? []).map((i)=>Number(i.lprice)).filter((n)=>n > 0);
    return {
        keyword: ad.relKeyword,
        volume: v,
        pc,
        mobile,
        adLevel: ad.compIdx ?? '',
        products: shop?.total ?? null,
        competition: shop && v ? Math.round(shop.total / v * 100) / 100 : null,
        avgPrice: prices.length ? Math.round(prices.reduce((a, b)=>a + b) / prices.length) : null,
        brand: shop ? shop.items.some((i)=>i.brand && ad.relKeyword.toLowerCase().includes(i.brand.replace(/\s/g, '').toLowerCase())) : null,
        category: shop?.items?.[0] ? [
            1,
            2,
            3,
            4
        ].map((n)=>shop.items[0]['category' + n]).filter(Boolean).join(' > ') : ''
    };
}
async function getJson(f, url, headers, what, body) {
    const res = await f(url, {
        headers,
        ...body ? {
            method: 'POST',
            body: JSON.stringify(body)
        } : {},
        signal: AbortSignal.timeout(15000)
    });
    if (res.status === 401 || res.status === 403) throw new AppError(`${what} 키가 맞지 않습니다`, 502);
    if (!res.ok) throw new AppError(`${what} 오류(${res.status})`, 502);
    return res.json();
}
export async function analyze(keyword, keys, f = fetch) {
    const words = String(keyword ?? '').split(',').map((s)=>s.replace(/\s+/g, '')).filter(Boolean).slice(0, 5);
    if (!words.length) throw new AppError('키워드를 넣으세요');
    if (!keys.adKey || !keys.adSecret || !keys.adCustomer) throw new AppError('네이버 검색광고 키가 없습니다. [내 정보 → 연결 키]에서 넣으세요');
    const ts = String(Date.now()), uri = '/keywordstool';
    const ad = await getJson(f, `https://api.searchad.naver.com${uri}?hintKeywords=${encodeURIComponent(words.join(','))}&showDetail=1`, {
        'X-Timestamp': ts,
        'X-API-KEY': keys.adKey,
        'X-Customer': keys.adCustomer,
        'X-Signature': adSignature(keys.adSecret, ts, 'GET', uri)
    }, '네이버 검색광고');
    const list = (ad.keywordList ?? []).slice(0, 1000), out = [];
    for (const [i, k] of list.entries()){
        const shop = i < MAX_SHOP_CALLS && keys.shopId && keys.shopSecret ? await getJson(f, `https://openapi.naver.com/v1/search/shop.json?display=20&query=${encodeURIComponent(k.relKeyword)}`, {
            'X-Naver-Client-Id': keys.shopId,
            'X-Naver-Client-Secret': keys.shopSecret
        }, '네이버 쇼핑 검색') : null;
        out.push(mergeKeyword(k, shop));
    }
    return keys.shopId && keys.shopSecret ? [
        ...await addTrends(out.slice(0, MAX_SHOP_CALLS), keys, f),
        ...out.slice(MAX_SHOP_CALLS)
    ] : out;
}
export function seasonOf(months) {
    const avg = months.reduce((n, m)=>n + m.ratio, 0) / (months.length || 1);
    return [
        ...new Set(months.filter((m)=>avg && m.ratio > avg * SEASON_TIMES).map((m)=>Number(m.period.slice(5, 7))))
    ].sort((a, b)=>a - b);
}
export async function addTrends(rows, keys, f = fetch, now = new Date()) {
    const end = new Date(now.getFullYear(), now.getMonth(), 0), start = new Date(end.getFullYear() - 1, end.getMonth() + 1, 1), iso = (d)=>d.toLocaleDateString('sv-SE'), out = [];
    for(let i = 0; i < rows.length; i += TREND_GROUPS){
        const part = rows.slice(i, i + TREND_GROUPS);
        const res = await getJson(f, 'https://openapi.naver.com/v1/datalab/search', {
            'content-type': 'application/json',
            'X-Naver-Client-Id': keys.shopId,
            'X-Naver-Client-Secret': keys.shopSecret
        }, '네이버 데이터랩', {
            startDate: iso(start),
            endDate: iso(end),
            timeUnit: 'month',
            keywordGroups: part.map((r)=>({
                    groupName: r.keyword,
                    keywords: [
                        r.keyword
                    ]
                }))
        }).catch(()=>null);
        out.push(...part.map((r, k)=>{
            const months = res?.results?.[k]?.data ?? [], last = months.at(-1)?.ratio, top = Math.max(0, ...months.map((m)=>m.ratio));
            return {
                ...r,
                season: months.length ? seasonOf(months) : null,
                maxVolume: last ? Math.round(r.volume * top / last) : null
            };
        }));
    }
    return out;
}
