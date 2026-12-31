import { AppError, notFound } from './db.js';
import { editProduct, localDay } from './products.js';
import { DEFAULT_MARGIN_TEMPLATE } from '../core/price.js';
import { forwarderFee } from '../core/forwarder.js';
const IMG = /(<img\b[^>]*?\bsrc=["'])([^"']+)(["'])/gi;
const must = (db, id)=>db.get('product', id) ?? (()=>{
        throw notFound('상품', id);
    })();
export const detailImages = (html)=>[
        ...new Set([
            ...html.matchAll(IMG)
        ].map((m)=>m[2]))
    ];
const TARGETS = {
    main: (p)=>p.images.slice(0, 1),
    extra: (p)=>p.images.slice(1),
    option: (p)=>p.options.map((o)=>o.image).filter(Boolean),
    detail: (p)=>detailImages(p.detailHtml)
};
export async function workImages(db, id, { targets = [], translate = false }, edit, text) {
    const p = must(db, id), urls = [
        ...new Set(targets.flatMap((t)=>TARGETS[t]?.(p) ?? []))
    ], made = new Map();
    let failed = 0, reason = '';
    for (const u of urls){
        try {
            made.set(u, await edit(u));
        } catch (e) {
            failed++;
            reason = e.message;
            if (!made.size) break;
        }
    }
    const html = text ? await text(p.detailHtml).catch((e)=>{
        failed++;
        reason = e.message;
        return null;
    }) : null;
    if (!made.size && html === null) throw new AppError(reason || '바꿀 사진이 없습니다', 502);
    const swap = (u)=>made.get(u) ?? u, now = must(db, id), on = (t)=>targets.includes(t);
    const images = now.images.map((u, i)=>on(i ? 'extra' : 'main') ? swap(u) : u), options = now.options.map((o)=>on('option') && o.image ? {
            ...o,
            image: swap(o.image)
        } : o);
    const detailHtml = (html ?? now.detailHtml).replace(IMG, (_, a, u, b)=>a + (on('detail') ? swap(u) : u) + b);
    const backup = {
        made: [
            ...made
        ].map(([from, to])=>[
                to,
                from
            ]),
        detailHtml: now.detailHtml,
        translated: Boolean(now.translated),
        aiImage: Boolean(now.aiImage)
    };
    const saved = editProduct(db, id, {
        images,
        options,
        detailHtml
    }, 'ai', `${translate ? '이미지 번역' : 'AI 이미지'} ${made.size}장${failed ? ` · 실패 ${failed}` : ''}${html === null ? '' : ' · 상세 글 번역'}`);
    db.patch('product', id, {
        aiBackup: {
            ...backup,
            detailAfter: saved.detailHtml
        },
        aiFailed: failed,
        ...translate ? {
            translated: true
        } : {
            aiImage: true
        }
    });
    return {
        done: made.size,
        failed,
        reason
    };
}
export const AUTO_LIMIT = 100;
export async function translateNext(db, edit, limit = AUTO_LIMIT) {
    const today = localDay(db.now()), used = db.get('setting', 'autoTranslate'), count = used?.day === today ? used.count : 0, wait = count < limit && db.list('translate')[0], p = wait && db.get('product', wait.id);
    if (!wait) return null;
    const off = ()=>db.remove('translate', wait.id), tell = (title, text)=>db.put('notification', {
            kind: 'ai',
            title,
            text,
            read: false
        });
    if (!p) {
        off();
        return {
            done: 0,
            reason: '지워진 상품'
        };
    }
    try {
        const r = await workImages(db, p.id, {
            targets: [
                'main',
                'extra',
                'detail'
            ],
            translate: true
        }, edit);
        off();
        db.put('setting', {
            id: 'autoTranslate',
            day: today,
            count: count + 1
        });
        return r;
    } catch (e) {
        if (/키가 (없|맞지)/.test(e.message)) {
            db.clear('translate');
            tell('이미지 자동 번역을 멈췄습니다', e.message);
        } else {
            off();
            tell(`이미지 번역 실패: ${p.name}`, e.message);
        }
        return {
            done: 0,
            reason: e.message
        };
    }
}
export function undoImages(db, id) {
    const p = must(db, id), b = p.aiBackup;
    if (!b) throw new AppError('되돌릴 AI 작업이 없습니다');
    const from = new Map(b.made), back = (u)=>from.get(u) ?? u, detailHtml = p.detailHtml === b.detailAfter ? b.detailHtml : p.detailHtml.replace(IMG, (_, a, u, z)=>a + back(u) + z);
    editProduct(db, id, {
        images: p.images.map(back),
        detailHtml,
        options: p.options.map((o)=>({
                ...o,
                image: back(o.image)
            }))
    }, 'restore', 'AI 작업을 되돌렸습니다');
    return db.patch('product', id, {
        aiBackup: null,
        aiFailed: 0,
        translated: b.translated,
        aiImage: b.aiImage
    });
}
export async function reviewProduct(db, id, x, ai) {
    const r = await ai(must(db, id)), p = must(db, id), changes = {}, pick = x.bestOption ? p.options[r.option] : null;
    if (pick && !pick.excluded && !pick.star) changes.options = p.options.map((o)=>({
            ...o,
            star: o.id === pick.id
        }));
    const has = p.shipOverride !== null && p.shipOverride !== undefined;
    if (x.shipping?.on && r.weightKg > 0 && (!has || x.shipping.overwrite)) {
        const tpl = db.list('marginTpl').find((t)=>t.id === p.marginTplId) ?? db.list('marginTpl').find((t)=>t.isDefault) ?? DEFAULT_MARGIN_TEMPLATE, name = p.source === 'amazon' ? /co\.jp/.test(p.url) ? 'jp' : 'us' : 'cn', t = db.get('setting', 'forwarder')?.[name];
        const fee = t && forwarderFee(t, {
            ...p,
            weight: r.weightKg
        }, {
            USD: tpl.usd,
            JPY: tpl.jpy,
            CNY: tpl.cny
        }[t.currency] ?? 1);
        if (fee > 0) changes.shipOverride = Math.max(fee, Number(x.shipping.min) || 0);
    }
    if (Object.keys(changes).length) editProduct(db, id, changes, 'ai', `AI 자동검수: ${[
        changes.options && `대표옵션 ${pick.name}`,
        changes.shipOverride && `배송비 ${changes.shipOverride.toLocaleString()}원 (무게 약 ${r.weightKg}kg)`
    ].filter(Boolean).join(' · ')}`);
    db.patch('product', id, {
        aiReview: {
            flags: r.flags,
            reason: r.reason,
            at: db.now()
        },
        ...x.markReviewed && !r.flags.length ? {
            reviewed: true
        } : {}
    });
    return {
        ...r,
        shipOverride: changes.shipOverride
    };
}
