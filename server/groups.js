import { randomUUID } from 'node:crypto';
import { AppError, notFound } from './db.js';
import { newGroup, webUrl, SOURCES } from './products.js';
const MAX_ROWS = 50;
const HOSTS = {
    taobao: /(^|\.)(taobao|tmall)\.com$/,
    ali: /(^|\.)aliexpress\.(com|us)$/,
    amazon: /(^|\.)amazon\.(com|co\.jp)$/
};
export function sourceIdOf(source, v) {
    const s = String(v ?? '').trim(), u = webUrl(s);
    if (source === 'taobao') return u ? new URL(u).searchParams.get('id') : /^\d{6,}$/.test(s) ? s : null;
    if (source === 'ali') return u ? u.match(/item\/(?:[^/]*\/)?(\d{6,})/)?.[1] ?? null : /^\d{6,}$/.test(s) ? s : null;
    return (u ? u.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?=[/?]|$)/i)?.[1] : s.match(/^[A-Z0-9]{10}$/i)?.[0])?.toUpperCase() ?? null;
}
const pageOf = {
    taobao: (id)=>`https://item.taobao.com/item.htm?id=${id}`,
    ali: (id)=>`https://ko.aliexpress.com/item/${id}.html`,
    amazon: (id, g)=>`https://www.amazon.${g.country === 'JP' ? 'co.jp' : 'com'}/dp/${id}`
};
function cleanRow(g, r, i, was) {
    const id = sourceIdOf(g.source, r.url);
    if (!id) throw new AppError(`${i + 1}번째 줄의 주소나 상품번호를 알아볼 수 없습니다`);
    const u = webUrl(r.url);
    if (u && !HOSTS[g.source].test(new URL(u).hostname)) throw new AppError(`${i + 1}번째 줄은 ${SOURCES[g.source]} 주소가 아닙니다`);
    const moved = was && was.sourceId !== id;
    return {
        id: r.id || randomUUID(),
        sourceId: id,
        url: u ?? pageOf[g.source](id, g),
        image: webUrl(r.image) ?? '',
        name: String(r.name ?? ''),
        category: String(r.category ?? ''),
        shipping: r.shipping === '' || r.shipping === undefined || r.shipping === null ? null : Number(r.shipping),
        marginTplId: r.marginTplId || null,
        optionLimit: Math.max(0, Number(r.optionLimit) || 0),
        memo: String(r.memo ?? ''),
        status: moved ? undefined : r.status,
        reason: moved ? '' : r.reason
    };
}
export function saveGroup(db, g) {
    const old = g.id ? db.get('group', g.id) : null, next = newGroup({
        ...old,
        ...g,
        name: String(g.name ?? '').trim()
    });
    if (!next.name) throw new AppError('수집작업 이름을 입력하세요.');
    if (!SOURCES[next.source]) throw new AppError('모르는 소싱처입니다');
    if (old?.status === 'running') throw new AppError('수집 중에는 고칠 수 없습니다. 먼저 정지하세요');
    const rows = (g.rows ?? []).filter((r)=>String(r.url ?? '').trim()).map((r, i)=>cleanRow(next, r, i, old?.rows.find((x)=>x.id === r.id))), seen = new Set(), unique = rows.filter((r)=>!seen.has(r.sourceId) && seen.add(r.sourceId));
    if (unique.length > MAX_ROWS) throw new AppError(`한 그룹에는 ${MAX_ROWS}개까지 넣을 수 있습니다`);
    return db.put('group', {
        ...next,
        rows: unique
    });
}
const must = (db, id)=>{
    const g = db.get('group', id);
    if (!g) throw notFound('수집그룹', id);
    return g;
};
export function runGroup(db, id) {
    const g = must(db, id), again = g.rows.map((r)=>[
            'ok',
            'dup'
        ].includes(r.status) ? r : {
            ...r,
            status: undefined,
            reason: ''
        });
    if (!again.some((r)=>!r.status)) throw new AppError('수집할 상품이 없습니다(모두 끝났습니다)');
    return db.patch('group', id, {
        status: 'running',
        startedAt: db.now(),
        rows: again
    });
}
export const stopGroup = (db, id)=>{
    must(db, id);
    return db.patch('group', id, {
        status: 'stopped'
    });
};
export const copyGroup = (db, id)=>{
    const { id: _, createdAt, startedAt, doneAt, ...g } = must(db, id);
    return db.put('group', {
        ...g,
        name: `${g.name} 복사`,
        status: 'ready',
        rows: g.rows.map(({ status, reason, ...r })=>({
                ...r,
                id: randomUUID()
            }))
    });
};
export function deleteGroup(db, id) {
    if (must(db, id).status === 'running') throw new AppError('수집 중에는 지울 수 없습니다. 먼저 정지하세요');
    db.remove('group', id);
    return {
        ok: true
    };
}
export const summary = (g)=>({
        ...g,
        count: g.rows.length,
        done: g.rows.filter((r)=>[
                'ok',
                'dup'
            ].includes(r.status)).length,
        failed: g.rows.filter((r)=>[
                'fail',
                'blocked'
            ].includes(r.status)).length,
        left: g.rows.filter((r)=>!r.status).length,
        max: MAX_ROWS
    });
export const queue = (db)=>[
        ...db.list('group'),
        ...db.list('resync')
    ].filter((g)=>g.status === 'running').flatMap((g)=>g.rows.filter((r)=>!r.status).map((r)=>({
                groupId: g.id,
                rowId: r.id,
                source: r.source ?? g.source,
                url: r.url
            })));
