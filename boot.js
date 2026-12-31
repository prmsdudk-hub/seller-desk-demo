import { Buffer, files } from './node.js';
import { openDb, AppError } from './server/db.js';
import { makeVault, MARKET_NAMES } from './server/accounts.js';
import { makeRunner, createJobs } from './server/jobs.js';
import { makeRoutes, ensureToken } from './server/api.js';
import { STARTER, saveMany } from './server/lists.js';
import { collect, collectInquiries, editOrder } from './server/orders.js';
import * as demo from './server/demo.js';
import { MARKET_FIELDS } from './markets.js';
const DAY = 864e5, TICK = 1500, IMAGES = '/images', RATE = {
    USD: 1500,
    CNY: 210,
    JPY: 9,
    EUR: 1700
};
const PICTURES = [
    [
        '장갑',
        '🧤',
        '#dbeafe'
    ],
    [
        '의자',
        '🪑',
        '#dcfce7'
    ],
    [
        '텀블러',
        '🥤',
        '#fef3c7'
    ],
    [
        '고양이',
        '🐱',
        '#fce7f3'
    ],
    [
        '조명',
        '💡',
        '#ede9fe'
    ],
    [
        '거치대',
        '📱',
        '#e0f2fe'
    ],
    [
        '파우치',
        '👜',
        '#ffedd5'
    ],
    [
        '조리도구',
        '🍳',
        '#fee2e2'
    ]
];
const BLOCKED = [
    [
        /^POST \/api\/accounts$/,
        '구경용에서는 마켓 계정과 키를 저장하지 않습니다'
    ],
    [
        /^PUT \/api\/keys$/,
        '구경용에서는 연결 키를 저장하지 않습니다'
    ],
    [
        /^POST \/api\/mail\/accounts$/,
        '구경용에서는 메일을 연결하지 않습니다'
    ],
    [
        /^POST \/api\/accounts\/[^/]+\/(dis)?connect$/,
        '구경용에서는 카페24 연결을 바꾸지 않습니다'
    ],
    [
        /^POST \/api\/xlsx/,
        '구경용에서는 엑셀 파일을 만들거나 읽지 않습니다'
    ]
];
globalThis.Buffer = Buffer;
globalThis.setImmediate ??= (fn)=>setTimeout(fn, 0);
Map.groupBy ??= (list, keyOf)=>{
    const m = new Map();
    for (const x of list){
        const k = keyOf(x);
        m.set(k, [
            ...m.get(k) ?? [],
            x
        ]);
    }
    return m;
};
try {
    localStorage.getItem('zoom');
} catch  {
    const kept = new Map();
    Object.defineProperty(window, 'localStorage', {
        value: {
            getItem: (k)=>kept.get(k) ?? null,
            setItem: (k, v)=>{
                kept.set(k, String(v));
            },
            removeItem: (k)=>{
                kept.delete(k);
            }
        }
    });
}
const dataUrls = new Map(), PATH = /\/images\/[\w-]+\.(png|jpg|webp)/g;
const shown = (path)=>{
    if (!dataUrls.has(path) && files.has(path)) dataUrls.set(path, `data:image/${path.split('.').at(-1).replace('jpg', 'jpeg')};base64,${files.get(path).toString('base64')}`);
    return dataUrls.get(path) ?? path;
};
const toShown = (s)=>String(s).replace(PATH, shown).replace(/^\/icon\.svg$/, './icon.svg'), toPath = (s)=>[
        ...dataUrls
    ].reduce((t, [path, url])=>t.replaceAll(url, path), s);
const setAttribute = Element.prototype.setAttribute;
Element.prototype.setAttribute = function(k, v) {
    setAttribute.call(this, k, k === 'src' ? toShown(v) : v);
};
const fixPictures = (el)=>[
        'src',
        'srcdoc'
    ].forEach((k)=>{
        const v = el.getAttribute(k);
        if (v?.includes(IMAGES + '/') && toShown(v) !== v) setAttribute.call(el, k, toShown(v));
    });
new MutationObserver((list)=>list.flatMap((m)=>m.type === 'attributes' ? [
            m.target
        ] : [
            ...m.addedNodes
        ]).filter((n)=>n.nodeType === 1).forEach((n)=>[
            n,
            ...n.querySelectorAll('img,iframe')
        ].forEach(fixPictures))).observe(document, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: [
        'src',
        'srcdoc'
    ]
});
function draw([, emoji, back]) {
    const c = Object.assign(document.createElement('canvas'), {
        width: 360,
        height: 360
    }), x = c.getContext('2d');
    x.fillStyle = back;
    x.fillRect(0, 0, 360, 360);
    x.font = '190px sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = '#334155';
    x.fillText(emoji, 180, 194);
    return Buffer.from(c.toDataURL('image/png').split(',')[1], 'base64');
}
const noFetch = async ()=>{
    throw new AppError('구경용이라 바깥에 연결하지 않습니다', 502);
};
const db = openDb(), vault = makeVault(db, {
    seal: (v)=>v,
    open: (v)=>v
}), token = ensureToken(db), adapters = demo.adapters(MARKET_FIELDS);
const env = {
    adapters,
    creds: vault.creds,
    save: vault.save,
    fetch: noFetch
}, runner = makeRunner(db, env);
function dressProducts() {
    const paths = PICTURES.map((p, i)=>{
        const path = `${IMAGES}/sample-${i}.png`;
        files.set(path, draw(p));
        return path;
    }), [first] = db.list('category');
    db.list('product').forEach((p)=>{
        const i = Math.max(0, PICTURES.findIndex(([word])=>p.nameOriginal.includes(word)));
        db.put('product', {
            ...JSON.parse(JSON.stringify(p).replace(PATH, paths[i])),
            category: first.path
        });
    });
}
function dressOrders(products) {
    db.list('order').forEach((o, i)=>{
        const p = products.find((x)=>x.nameOriginal === o.productName);
        if (p) db.patch('order', o.id, {
            sellerCode: p.code
        });
        if (i % 3 === 0) editOrder(db, o.id, {
            piPriceActual: 32 + i % 5 * 4,
            piCurrency: 'CNY',
            piExchangeRate: RATE.CNY,
            piShippingCost: 2500
        });
    });
}
async function fill() {
    Object.entries(STARTER).forEach(([k, items])=>saveMany(db, k, items));
    demo.seed(db, vault, adapters, IMAGES);
    db.list('account').forEach((a)=>db.patch('account', a.id, {
            label: `연습 ${MARKET_NAMES[a.market]}`,
            status: 'ok',
            checkedAt: db.now()
        }));
    dressProducts();
    await collect(db, {}, env);
    await collectInquiries(db, {}, env);
    const products = db.list('product'), wave = (i)=>1 + Math.sin(i / 4) / 80;
    dressOrders(products);
    db.put('setting', {
        id: 'rates',
        history: Array.from({
            length: 30
        }, (_, i)=>({
                date: new Date(Date.now() - i * DAY).toISOString().slice(0, 10),
                ...Object.fromEntries(Object.entries(RATE).map(([k, v])=>[
                        k,
                        Math.round(v * wave(i) * 100) / 100
                    ]))
            }))
    });
    createJobs(db, {
        type: 'upload',
        ids: products.slice(0, 9).map((p)=>p.id),
        accounts: db.list('account').filter((a)=>[
                'coupang',
                'smartstore'
            ].includes(a.market)).map((a)=>({
                id: a.id
            }))
    });
    await runner.tick();
}
const routes = makeRoutes({
    db,
    vault,
    adapters,
    runner,
    token,
    imageDir: IMAGES,
    version: '구경용',
    fetch: noFetch
});
const reply = (body, status = 200)=>new Response(JSON.stringify(body), {
        status,
        headers: {
            'content-type': 'application/json'
        }
    });
async function handle(method, url, body) {
    const why = BLOCKED.find(([re])=>re.test(`${method} ${url.pathname}`))?.[1];
    if (why) throw new AppError(why);
    for (const [m, re, fn] of routes){
        const hit = m === method && url.pathname.match(re);
        if (!hit) continue;
        const r = await fn({
            params: hit.slice(1).map(decodeURIComponent),
            query: Object.fromEntries(url.searchParams),
            body: body instanceof Blob ? Buffer.from(await body.arrayBuffer()) : body ? JSON.parse(toPath(body)) : {}
        });
        return r?.file ? new Response(r.file, {
            headers: {
                'content-type': r.type
            }
        }) : reply(r ?? {
            ok: true
        });
    }
    throw new AppError('없는 주소입니다', 404);
}
window.fetch = async (path, { method = 'GET', body } = {})=>{
    try {
        return await handle(method, new URL(path, 'http://x'), body);
    } catch (e) {
        if (!e.status) console.error(e);
        return reply({
            error: e.status ? e.message : '구경용에서는 되지 않는 기능입니다'
        }, e.status ?? 500);
    }
};
await fill();
setInterval(()=>runner.tick().catch((e)=>console.error(e)), TICK);
const { toast } = await import('./ui.js'), closed = ()=>toast('구경용이라 바깥 페이지는 열지 않습니다');
window.open = ()=>{
    closed();
    return null;
};
addEventListener('click', (e)=>{
    if (/^https?:/.test(e.target.closest?.('a')?.getAttribute('href') ?? '')) {
        e.preventDefault();
        closed();
    }
}, true);
document.getElementById('app').replaceChildren();
await import('./app.js');
document.querySelector('main').before(Object.assign(document.createElement('div'), {
    className: 'show',
    textContent: '구경용 · 모두 지어낸 연습 자료입니다. 진짜 마켓에는 아무것도 보내지 않고, 새로고침하면 처음으로 돌아갑니다.'
}));
