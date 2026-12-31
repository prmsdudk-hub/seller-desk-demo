import { createHash } from 'node:crypto';
import { localDay } from './products.js';
const AGAIN_MS = 60_000, MAX_SEEN = 20_000;
export const VISIT_MARKETS = [
    'coupang',
    'smartstore',
    'gmarket',
    'auction',
    'st11',
    'cafe24'
];
export const PIXEL = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
export const pixelTag = (base, id, market)=>`<img src="${base}/${id}/${market}.gif" width="1" height="1" alt="">`;
export const visitMarket = (name, referer)=>name === 'esm' ? /auction\./i.test(referer ?? '') ? 'auction' : 'gmarket' : VISIT_MARKETS.includes(name) ? name : null;
export function addVisit(db, productId, market, n = 1, day = localDay(Date.now())) {
    const plus = (kind, id)=>{
        const old = db.get(kind, id)?.markets ?? {};
        db.put(kind, {
            id,
            markets: {
                ...old,
                [market]: (old[market] ?? 0) + n
            }
        });
    };
    db.tx(()=>{
        plus('visitDay', day);
        plus('visitProduct', productId);
    });
}
export function makeCounter(now = Date.now) {
    const seen = new Map();
    return (db, productId, market, who)=>{
        if (!market || !db.get('product', productId)) return false;
        const k = createHash('sha256').update(`${productId}|${market}|${who}`).digest('base64url'), t = now(), last = seen.get(k);
        if (last !== undefined && t - last < AGAIN_MS) return false;
        if (seen.size >= MAX_SEEN) {
            for (const [x, at] of seen)if (t - at >= AGAIN_MS || seen.size >= MAX_SEEN) seen.delete(x);
        }
        seen.set(k, t);
        addVisit(db, productId, market);
        return true;
    };
}
