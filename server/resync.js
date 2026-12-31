import { randomUUID } from 'node:crypto';
import { AppError, notFound } from './db.js';
import { byDefault, viewer } from './products.js';
import { costKrw, DEFAULT_MARGIN_TEMPLATE } from '../core/price.js';
const KEEP_DAYS = 30, GONE = '원본에서 사라짐';
export function startResync(db, ids) {
    const busy = new Set(db.list('resync').filter((r)=>r.status === 'running').flatMap((r)=>r.rows.filter((x)=>!x.status).map((x)=>x.productId)));
    const products = (ids ?? []).map((id)=>db.get('product', id)).filter((p)=>p && !busy.has(p.id));
    if (!products.length) throw new AppError('다시 받을 상품이 없습니다(이미 받는 중이거나 고르지 않았습니다)');
    db.list('resync').filter((r)=>r.status !== 'running' && Date.now() - Date.parse(r.createdAt) > KEEP_DAYS * 864e5).forEach((r)=>db.remove('resync', r.id));
    return db.put('resync', {
        status: 'running',
        rows: products.map((p)=>({
                id: randomUUID(),
                productId: p.id,
                name: p.name,
                code: p.code,
                source: p.source,
                sourceId: p.sourceId,
                url: p.url
            }))
    });
}
export function stopResync(db, id) {
    if (!db.get('resync', id)) throw notFound('수집동기화', id);
    return db.patch('resync', id, {
        status: 'stopped'
    });
}
export function mergeOptions(mine, fresh, fix = (o)=>o) {
    const now = new Map(fresh.map((o)=>[
            o.id,
            o
        ])), old = new Set(mine.map((o)=>o.id));
    const kept = mine.map((o)=>{
        if (String(o.id).startsWith('my-')) return fix(o);
        const f = now.get(o.id);
        if (!f) return {
            ...fix(o),
            stock: 0,
            stockOverride: null,
            ...o.excluded ? {} : {
                excluded: true,
                why: GONE
            }
        };
        const back = o.why === GONE ? {
            excluded: false,
            why: ''
        } : {};
        return {
            ...o,
            ...back,
            price: f.price,
            stock: f.stock,
            costOverride: null,
            stockOverride: null
        };
    });
    return [
        ...kept,
        ...fresh.filter((o)=>!old.has(o.id)).map((o)=>({
                ...o,
                excluded: true,
                why: '새 옵션'
            }))
    ];
}
export function applyFresh(db, run, item, rowId) {
    const row = run.rows.find((r)=>r.id === rowId) ?? run.rows.find((r)=>r.sourceId === item.sourceId), p = row && db.get('product', row.productId);
    if (!p) throw new AppError('상품이 지워졌습니다');
    if (p.sourceId !== item.sourceId) throw new AppError('다른 상품 페이지가 열려 고치지 않았습니다');
    const tpl = byDefault(db.list('marginTpl'), p.marginTplId) ?? DEFAULT_MARGIN_TEMPLATE, fix = item.currency === p.currency ? undefined : (o)=>({
            ...o,
            costOverride: o.costOverride ?? costKrw(o.price, p.currency, tpl)
        });
    const options = mergeOptions(p.options, item.options, fix), gone = options.filter((o)=>o.why === GONE).length, soldOut = options.filter((o)=>!o.excluded && !o.stock).length, added = options.length - p.options.length;
    const text = `원본에서 다시 받음 · 새 옵션 ${added}${added ? '(꺼 둠)' : ''} · 사라진 옵션 ${gone} · 품절 ${soldOut}`;
    const saved = db.patch('product', p.id, {
        options,
        currency: item.currency,
        shipping: item.shipping + (p.forwarder ?? 0)
    }), prices = viewer(db)(saved, true).optionPrices;
    const loss = options.filter((o)=>!o.excluded && o.saleOverride > 0 && Object.values(prices?.[o.id] ?? {}).some((m)=>m.profit < 0)).length, full = loss ? `${text} · 손해 ${loss}` : text;
    if (loss) db.put('notification', {
        kind: 'system',
        title: '원가가 올라 손해인 상품',
        text: `${p.name}: 직접 넣은 판매가로는 옵션 ${loss}개가 손해입니다`,
        read: false
    });
    db.patch('product', p.id, {
        history: [
            ...p.history,
            {
                at: db.now(),
                type: 'edit',
                text: full
            }
        ].slice(-100)
    });
    return {
        status: 'ok',
        reason: full,
        productId: p.id
    };
}
