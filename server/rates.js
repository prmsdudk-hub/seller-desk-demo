import { AppError } from './db.js';
const DAYS = 370;
const round = (n)=>Math.round(n * 1e4) / 1e4;
export function crossRates(usd) {
    if (![
        'KRW',
        'CNY',
        'JPY',
        'EUR'
    ].every((k)=>usd?.[k] > 0)) throw new AppError('환율 자료가 비어 있습니다');
    return {
        USD: round(usd.KRW),
        CNY: round(usd.KRW / usd.CNY),
        JPY: round(usd.KRW / usd.JPY),
        EUR: round(usd.KRW / usd.EUR)
    };
}
export async function loadRates(db, f = fetch, now = new Date()) {
    const cached = db.get('setting', 'rates');
    if (cached && now - Date.parse(cached.updatedAt) < 36e5 * 3) return cached;
    try {
        const res = await f(`https://api.frankfurter.dev/v1/${new Date(now - DAYS * 864e5).toISOString().slice(0, 10)}..?base=USD&symbols=KRW,CNY,JPY,EUR`, {
            signal: AbortSignal.timeout(15000)
        });
        if (!res.ok) throw new AppError(`환율을 받지 못했습니다(${res.status})`, 502);
        const history = Object.entries((await res.json()).rates).map(([date, r])=>({
                date,
                ...crossRates(r)
            })).sort((a, b)=>b.date.localeCompare(a.date));
        return db.put('setting', {
            id: 'rates',
            history
        });
    } catch (e) {
        if (cached) return {
            ...cached,
            stale: true
        };
        throw e instanceof AppError ? e : new AppError('환율을 받지 못했습니다. 인터넷 연결을 확인하세요', 502);
    }
}
