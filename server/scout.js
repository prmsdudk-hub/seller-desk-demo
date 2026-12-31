import { AppError, notFound } from './db.js';
import { webUrl } from './products.js';
import { saveGroup, sourceIdOf } from './groups.js';
const MAX_WORDS = 50, MAX_PAGES = 3, PER_PAGE = 100, GROUP_MAX = 50, URL = 'https://openapi.naver.com/v1/search/shop.json';
const running = new Set();
const plain = (s)=>String(s ?? '').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
async function fetchPage(keyword, page, exclude, keys, f) {
    const q = new URLSearchParams({
        query: keyword,
        display: PER_PAGE,
        start: (page - 1) * PER_PAGE + 1,
        sort: 'sim',
        ...exclude ? {
            exclude
        } : {}
    });
    const res = await f(`${URL}?${q}`, {
        headers: {
            'X-Naver-Client-Id': keys.shopId,
            'X-Naver-Client-Secret': keys.shopSecret
        },
        signal: AbortSignal.timeout(15000)
    });
    if (res.status === 401 || res.status === 403) throw new AppError('네이버 쇼핑 검색 키가 맞지 않습니다', 502);
    if (!res.ok) throw new AppError(`네이버 쇼핑 검색 오류(${res.status})`, 502);
    return (await res.json()).items ?? [];
}
export async function findOverseas(keyword, pages, keys, f = fetch) {
    const all = [], domestic = new Set();
    for(let p = 1; p <= pages; p++){
        const list = await fetchPage(keyword, p, '', keys, f);
        all.push(...list);
        (await fetchPage(keyword, p, 'cbshop', keys, f)).forEach((i)=>domestic.add(i.productId));
        if (list.length < PER_PAGE) break;
    }
    const seen = new Set();
    return all.filter((i)=>!domestic.has(i.productId) && !seen.has(i.productId) && seen.add(i.productId)).map((i)=>({
            id: String(i.productId),
            keyword,
            name: plain(i.title),
            price: Number(i.lprice) || null,
            shop: plain(i.mallName),
            link: webUrl(i.link) ?? '',
            image: webUrl(i.image) ?? '',
            category: [
                1,
                2,
                3,
                4
            ].map((n)=>i['category' + n]).filter(Boolean).join(' > '),
            sourceUrl: ''
        }));
}
export function saveScout(db, input, keys) {
    const name = String(input.name ?? '').trim(), keywords = [
        ...new Set(String(input.keywords ?? '').split(/[\n,]/).map((s)=>s.trim()).filter(Boolean))
    ], pages = Math.min(MAX_PAGES, Math.max(1, Number(input.pages) || 1));
    if (!name) throw new AppError('수집그룹 이름을 넣으세요');
    if (!keywords.length) throw new AppError('키워드를 넣으세요');
    if (keywords.length > MAX_WORDS) throw new AppError(`키워드는 ${MAX_WORDS}개까지 넣을 수 있습니다`);
    if (!keys.shopId || !keys.shopSecret) throw new AppError('네이버 쇼핑 검색 키가 없습니다. [내 정보 → 연결 키]에서 넣으세요');
    return db.put('scout', {
        name,
        pages,
        status: 'running',
        keywords: keywords.map((word)=>({
                word,
                status: 'wait',
                count: 0
            })),
        items: []
    });
}
export async function runScout(db, id, keys, f = fetch) {
    if (running.has(id)) return;
    running.add(id);
    try {
        for (const { word } of db.get('scout', id).keywords.filter((k)=>k.status !== 'ok')){
            const doc = db.get('scout', id);
            if (doc?.status !== 'running') return;
            const r = await findOverseas(word, doc.pages, keys, f).then((items)=>({
                    items
                }), (e)=>({
                    items: [],
                    error: e.message
                })), now = db.get('scout', id);
            if (!now) return;
            const have = new Set(now.items.map((i)=>i.id));
            db.patch('scout', id, {
                items: [
                    ...now.items,
                    ...r.items.filter((i)=>!have.has(i.id))
                ],
                keywords: now.keywords.map((k)=>k.word === word ? {
                        word,
                        status: r.error ? 'fail' : 'ok',
                        count: r.items.length,
                        reason: r.error ?? ''
                    } : k)
            });
        }
        if (db.get('scout', id)?.status === 'running') db.patch('scout', id, {
            status: 'done'
        });
    } finally{
        running.delete(id);
    }
}
const must = (db, id)=>{
    const d = db.get('scout', id);
    if (!d) throw notFound('스카우트 그룹', id);
    return d;
};
const sourceOf = (u)=>[
        'taobao',
        'ali',
        'amazon'
    ].find((s)=>webUrl(u) && sourceIdOf(s, u));
export function setSource(db, id, itemId, url) {
    const d = must(db, id);
    if (url && !sourceOf(url)) throw new AppError('타오바오·알리·아마존 상품 주소가 아닙니다');
    return db.patch('scout', id, {
        items: d.items.map((i)=>i.id === itemId ? {
                ...i,
                sourceUrl: url
            } : i)
    });
}
export const dropItems = (db, id, ids)=>db.patch('scout', id, {
        items: must(db, id).items.filter((i)=>!ids.includes(i.id))
    });
export function toGroups(db, id, ids) {
    const d = must(db, id), picked = d.items.filter((i)=>ids.includes(i.id) && i.sourceUrl), made = [];
    if (!picked.length) throw new AppError('원본 주소를 적은 상품을 고르세요');
    for (const [source, list] of Map.groupBy(picked, (i)=>sourceOf(i.sourceUrl)))for(let n = 0; n < list.length; n += GROUP_MAX)made.push(saveGroup(db, {
        source,
        name: `스카우트 ${d.name}${n ? ` (${n / GROUP_MAX + 1})` : ''}`,
        useBan: true,
        useRemove: true,
        useConvert: true,
        rows: list.slice(n, n + GROUP_MAX).map((i)=>({
                url: i.sourceUrl,
                name: i.name,
                category: i.category,
                memo: `스카우트: ${i.keyword}`
            }))
    }));
    return {
        groups: made.map((g)=>({
                id: g.id,
                name: g.name,
                source: g.source,
                count: g.rows.length
            }))
    };
}
