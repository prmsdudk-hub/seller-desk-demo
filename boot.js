import { Buffer, files, stores, hooks } from './node.js';
import { openDb, AppError } from './server/db.js';
import { MARKET_NAMES, KEY_FIELDS } from './server/accounts.js';
import { createJobs } from './server/jobs.js';
import { openTenant } from './server/tenant.js';
import { makeMembers, memberRoutes, gate, isOpen } from './server/members.js';
import { importItems } from './server/products.js';
import { queue } from './server/groups.js';
import { addVisit } from './server/visits.js';
import { collect, collectInquiries, editOrder } from './server/orders.js';
import { route } from './server/http.js';
import * as demo from './server/demo.js';
import { MARKET_FIELDS } from './markets.js';
import { fakeFetch, fakeItem, fakeMail, numberOf, MARK } from './fake.js';
const DAY = 864e5, TICK = 1500, SEEN_EVERY = 6e4, STATE = 1, CNY = 210;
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
const SAMPLES = [
    '방한 터치 장갑',
    '접이식 캠핑 의자',
    '보온 텀블러',
    '고양이 숨숨집',
    '책상 스탠드 조명',
    '차량용 거치대',
    '여행용 파우치',
    '실리콘 조리도구'
].map((name, i)=>[
        name,
        `/images/sample-${i}.png`
    ]);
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
let disk = null, who = null, timer = 0;
const asked = (r)=>new Promise((ok, no)=>{
        r.onsuccess = ()=>ok(r.result);
        r.onerror = ()=>no(r.error);
    });
async function openDisk() {
    try {
        const r = indexedDB.open('seller-desk-demo', 1);
        r.onupgradeneeded = ()=>r.result.createObjectStore('state');
        disk = await asked(r);
        const s = await asked(disk.transaction('state').objectStore('state').get('all'));
        if (s?.version !== STATE) return;
        s.stores.forEach((kinds, path)=>stores.set(path, kinds));
        s.files.forEach((data, path)=>files.set(path, Buffer.from(data)));
        who = s.who;
    } catch (e) {
        console.warn('이 브라우저에는 저장할 수 없습니다', e);
        disk = null;
    }
}
async function save() {
    clearTimeout(timer);
    timer = 0;
    if (!disk) return;
    try {
        await asked(disk.transaction('state', 'readwrite').objectStore('state').put({
            version: STATE,
            stores,
            files,
            who
        }, 'all'));
    } catch (e) {
        console.warn('저장하지 못했습니다', e);
    }
}
const wipe = ()=>disk ? asked(disk.transaction('state', 'readwrite').objectStore('state').clear()) : null;
await openDisk();
hooks.write = ()=>{
    timer ||= setTimeout(save, 400);
};
addEventListener('visibilitychange', ()=>{
    if (document.hidden && timer) save();
});
const main = openDb('site.db'), members = makeMembers(main), adapters = demo.adapters(MARKET_FIELDS), tenants = new Map(), plain = {
    seal: (v)=>v,
    open: (v)=>v
};
const siteRoutes = memberRoutes(main, members, {
    demo: true,
    sourcing: true
}), dirOf = (id)=>`members/${id}`;
function seedSite() {
    const add = (loginId, name, note, more)=>members.signup({
            loginId,
            name,
            note
        }, more), later = (n)=>new Date(Date.now() + n * DAY).toISOString();
    who = add('admin', '연습 관리자', '', {
        admin: true,
        status: 'active'
    }).id;
    add('sample-hana', '예시회원 하나', '구매대행을 하고 있습니다', {
        status: 'active',
        plan: 'all',
        until: later(21),
        wantPlan: 'allImage'
    });
    add('sample-duri', '예시회원 두리', '', {
        status: 'active',
        plan: 'basicImage',
        until: later(-2)
    });
    add('sample-sena', '예시회원 세나', '', {
        status: 'stopped',
        until: later(5)
    });
    add('sample-nari', '예시회원 나리', '스마트스토어 하나 있습니다');
    add('sample-dasom', '예시회원 다솜', '지인 소개로 왔습니다');
    const notice = (body)=>siteRoutes.find(([m, re])=>m === 'POST' && re.test('/api/admin/notices'))[2]({
            body
        });
    notice({
        title: '새 기능: 마켓별 유입수',
        body: '대시보드와 상품 관리에서 마켓별로 본 사람 수를 볼 수 있습니다.\n상품 관리의 [유입수] 필터로 잘 안 보이는 상품만 고를 수도 있습니다.',
        level: 'normal'
    });
    notice({
        title: '연습용 사이트를 쓰는 법',
        body: '1. 왼쪽 [회원 관리]에서 가입 신청을 승인하거나 거절해 보세요.\n2. 맨 위 노란 줄에서 다른 회원의 화면으로 바꿔 볼 수 있습니다.\n3. 상품을 올리거나 주문을 처리해도 진짜 마켓에는 아무 일도 생기지 않습니다.',
        level: 'important'
    });
}
if (!main.count('member')) seedSite();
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
const LOCAL = /\/images\/[\w-]+\.(png|jpg|webp)/g;
function dressProducts(db, dir) {
    PICTURES.forEach((p, i)=>files.set(dir + SAMPLES[i][1], draw(p)));
    const [first] = db.list('category');
    db.list('product').forEach((p)=>{
        const i = Math.max(0, PICTURES.findIndex(([word])=>p.nameOriginal.includes(word)));
        db.put('product', {
            ...JSON.parse(JSON.stringify(p).replace(LOCAL, SAMPLES[i][1])),
            category: first.path
        });
    });
}
function dressOrders(db, products) {
    db.list('order').forEach((o, i)=>{
        const p = products.find((x)=>x.nameOriginal === o.productName);
        if (p) db.patch('order', o.id, {
            sellerCode: p.code
        });
        if (i % 3 === 0) editOrder(db, o.id, {
            piSource: '타오바오',
            piOrderNo: `DEMO${5000 + i}`,
            piPriceActual: 32 + i % 5 * 4,
            piCurrency: 'CNY',
            piExchangeRate: CNY,
            piShippingCost: 2500
        });
    });
}
function dressVisits(db, products) {
    db.put('setting', {
        id: 'visit',
        base: ''
    });
    for (const p of products.slice(0, 9))for (const m of [
        'coupang',
        'smartstore'
    ])for(let d = 0; d < 30; d += 3)addVisit(db, p.id, m, 1 + numberOf(p.code + m + d) % 14, new Date(Date.now() - d * DAY).toLocaleDateString('sv-SE'));
}
const demoKeys = ()=>Object.fromEntries(KEY_FIELDS.map(({ key: name })=>[
            name,
            name === 'smsFrom' ? '000-0000' : 'demo'
        ]));
async function fill(m, { db, vault, runner }) {
    const env = {
        adapters,
        creds: vault.creds,
        save: vault.save,
        fetch: fakeFetch
    };
    if (db.get('setting', 'filled')) return;
    db.list('account').forEach((a)=>db.patch('account', a.id, {
            label: `연습 ${MARKET_NAMES[a.market]}`,
            status: 'ok',
            checkedAt: db.now()
        }));
    db.put('setting', {
        id: 'profile',
        name: m.name
    });
    vault.saveKeys(demoKeys());
    dressProducts(db, dirOf(m.id));
    await collect(db, {}, env);
    await collectInquiries(db, {}, env);
    const products = db.list('product'), box = vault.saveMail({
        provider: 'naver',
        email: 'demo@example.com',
        label: '연습 메일',
        password: 'demo'
    });
    dressOrders(db, products);
    dressVisits(db, products);
    [
        0,
        1,
        2,
        3
    ].forEach((i)=>db.put('mail', fakeMail(box.id, i)));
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
    db.put('setting', {
        id: 'filled'
    });
}
function tenantOf(m) {
    if (!tenants.has(m.id)) {
        const t = openTenant({
            dir: dirOf(m.id),
            box: plain,
            adapters,
            version: '연습용',
            fetch: fakeFetch,
            seed: (db, vault, images)=>demo.seed(db, vault, adapters, images)
        });
        tenants.set(m.id, fill(m, t).then(()=>t));
    }
    return tenants.get(m.id);
}
const dataUrls = new Map(), own = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
const shown = (path)=>{
    const file = who && files.get(dirOf(who) + path);
    if (!dataUrls.has(path) && file) dataUrls.set(path, `data:image/${path.split('.').at(-1).replace('jpg', 'jpeg')};base64,${file.toString('base64')}`);
    return dataUrls.get(path) ?? path;
};
const toShown = (s)=>String(s).replace(LOCAL, shown).replace(/^\/icon\.svg$/, './icon.svg'), toPath = (s)=>[
        ...dataUrls
    ].reduce((t, [path, url])=>t.replaceAll(url, path), s);
const setAttribute = Element.prototype.setAttribute;
Element.prototype.setAttribute = function(k, v) {
    setAttribute.call(this, k, k === 'src' ? toShown(v) : v);
};
Object.defineProperty(HTMLImageElement.prototype, 'src', {
    ...own,
    set (v) {
        own.set.call(this, toShown(v));
    }
});
const fixPictures = (el)=>[
        'src',
        'srcdoc'
    ].forEach((k)=>{
        const v = el.getAttribute(k);
        if (v?.includes('/images/') && toShown(v) !== v) setAttribute.call(el, k, toShown(v));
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
const nowMember = ()=>who ? members.find(who) : null, OK = {
    ok: true
};
function sourcing(db, ids) {
    return {
        results: ids.map((id)=>db.get('order', id)).filter(Boolean).map((o)=>{
            if (!o.piOrderNo) return {
                orderNo: o.marketOrderId,
                ok: false,
                reason: '구매처와 오더넘버를 먼저 적어 주세요'
            };
            const no = `LP${String(numberOf(o.id)).padStart(12, '0')}`;
            editOrder(db, o.id, {
                piSourcingTracking: no
            });
            return {
                orderNo: o.marketOrderId,
                ok: true,
                reason: `${MARK}: ${no}`
            };
        })
    };
}
function syncMail(db) {
    return {
        results: db.list('mailAccount').map((a)=>{
            db.put('mail', {
                ...fakeMail(a.id, db.count('mail')),
                date: db.now()
            });
            db.patch('mailAccount', a.id, {
                checkedAt: db.now(),
                error: ''
            });
            return {
                email: a.email,
                ok: true,
                added: 1
            };
        })
    };
}
const OUTSIDE = [
    route('POST', '/api/auth/signup', ({ body })=>{
        who = members.signup(body).id;
        return OK;
    }),
    route('POST', '/api/auth/logout', ()=>{
        who = null;
        return OK;
    }),
    route('POST', '/api/demo/switch', ({ body })=>{
        who = body.id ? members.get(body.id).id : null;
        return OK;
    })
];
const insideOf = ({ db, vault })=>[
        route('POST', '/api/orders/sourcing', ({ body })=>sourcing(db, body.ids)),
        route('POST', '/api/mail/sync', ()=>syncMail(db)),
        route('POST', '/api/mail/remove', ({ body })=>({
                removed: body.ids.filter((id)=>db.remove('mail', id)).length
            })),
        route('POST', '/api/mail/accounts', ({ body })=>{
            const n = db.count('mailAccount') + 1;
            vault.saveMail({
                provider: body.provider,
                email: `demo${n}@example.com`,
                label: `연습 메일 ${n}`,
                password: 'demo'
            });
            return OK;
        }),
        route('PUT', '/api/keys', ()=>vault.showKeys())
    ];
const anyCode = ()=>`demo-${crypto.getRandomValues(new Uint32Array(1))[0]}`;
const dropKeys = (b)=>({
        ...b,
        values: b.id ? {} : Object.fromEntries((MARKET_FIELDS[b.market]?.fields ?? []).map(({ key: name })=>[
                name,
                anyCode()
            ]))
    });
const TELL = [
    [
        /^POST \/api\/accounts$/,
        '적은 키는 저장하지 않고 가짜 키로 연결했습니다'
    ],
    [
        /^PUT \/api\/keys$/,
        '연결 키는 저장하지 않습니다. 가짜 키가 이미 들어 있습니다'
    ],
    [
        /^POST \/api\/mail\/accounts$/,
        '적은 메일과 비밀번호는 저장하지 않고 가짜 메일함을 연결했습니다'
    ],
    [
        /^POST \/api\/products\/[^/]+\/ai\/(?!undo)/,
        'AI가 아니라 미리 지어낸 답입니다'
    ],
    [
        /^POST \/api\/jobs$/,
        '진짜 마켓에는 보내지 않습니다'
    ],
    [
        /^POST \/api\/orders\/act$/,
        '진짜 마켓에는 보내지 않습니다'
    ],
    [
        /^POST \/api\/orders\/message$/,
        '문자는 보내지 않았습니다'
    ],
    [
        /^POST \/api\/(keywords|scout)$/,
        '지어낸 숫자입니다'
    ],
    [
        /^POST \/api\/inquiries\/answer$/,
        '고객에게 보내지 않았습니다'
    ],
    [
        /^POST \/api\/orders\/customs$/,
        '관세청에 물어보지 않았습니다'
    ]
];
const reply = (body, status = 200)=>new Response(JSON.stringify(body), {
        status,
        headers: {
            'content-type': 'application/json'
        }
    });
let tell = ()=>{}, changed = ()=>{};
async function handle(method, url, raw) {
    const path = url.pathname, name = `${method} ${path}`, me = nowMember(), forDemo = path.startsWith('/api/demo/');
    const given = raw instanceof Blob ? Buffer.from(await raw.arrayBuffer()) : raw ? JSON.parse(toPath(raw)) : {}, body = name === 'POST /api/accounts' ? dropKeys(given) : given;
    if (!forDemo) gate(me, method, path, body);
    const t = me && isOpen(me) ? await tenantOf(me) : null;
    for (const [m, re, fn] of [
        ...OUTSIDE,
        ...siteRoutes,
        ...t ? [
            ...insideOf(t),
            ...t.routes
        ] : []
    ]){
        const hit = m === method && path.match(re);
        if (!hit) continue;
        const r = await fn({
            params: hit.slice(1).map(decodeURIComponent),
            query: Object.fromEntries(url.searchParams),
            body,
            me
        });
        if (forDemo || path.startsWith('/api/auth/')) await save();
        if (path.startsWith('/api/admin/')) changed();
        const say = TELL.find(([x])=>x.test(name))?.[1];
        if (say) tell(`${MARK} · ${say}`);
        return r?.file ? new Response(r.file, {
            headers: {
                'content-type': r.type
            }
        }) : reply(r ?? OK);
    }
    throw new AppError('없는 주소입니다', 404);
}
window.fetch = async (path, { method = 'GET', body } = {})=>{
    try {
        return await handle(method, new URL(path, 'http://x'), body);
    } catch (e) {
        if (!e.status) console.error(e);
        return reply({
            error: e.status ? e.message : '연습용에서는 되지 않는 기능입니다'
        }, e.status ?? 500);
    }
};
let seenAt = 0, working = false;
function extension(db) {
    if (Date.now() - seenAt > SEEN_EVERY) {
        seenAt = Date.now();
        db.put('setting', {
            id: 'extension',
            seenAt: db.now()
        });
    }
    const [row] = queue(db);
    if (!row) return;
    const again = db.get('resync', row.groupId), line = (again ?? db.get('group', row.groupId)).rows.find((r)=>r.id === row.rowId), p = again && db.get('product', line.productId);
    const item = p ? {
        ...p,
        shipping: 0,
        options: p.options.filter((o)=>!String(o.id).startsWith('my-')).map((o)=>({
                ...o,
                price: Math.round(o.price * 105) / 100,
                stock: 80
            }))
    } : fakeItem(row.source, line.sourceId, row.url, SAMPLES);
    importItems(db, {
        groupId: row.groupId,
        source: row.source,
        items: [
            {
                ...item,
                rowId: row.rowId
            }
        ]
    });
    const [first] = db.list('category');
    if (first) db.list('product').filter((x)=>!x.category).forEach((x)=>db.patch('product', x.id, {
            category: first.path
        }));
}
setInterval(async ()=>{
    const me = nowMember();
    if (working || !me || !isOpen(me)) return;
    working = true;
    try {
        const t = await tenantOf(me);
        extension(t.db);
        await t.beats.jobs();
        await t.beats.translate();
    } catch (e) {
        console.error(e);
    } finally{
        working = false;
    }
}, TICK);
const { toast, h, fill: put, btn, ask, post } = await import('./ui.js'), closed = ()=>toast('연습용이라 바깥 페이지는 열지 않습니다');
tell = toast;
window.open = ()=>{
    closed();
    return null;
};
addEventListener('click', (e)=>{
    const href = e.target.closest?.('a')?.getAttribute('href') ?? '';
    if (href.startsWith('/?code=')) {
        const q = new URLSearchParams(href.slice(2));
        e.preventDefault();
        post('/api/connect/finish', {
            state: q.get('state'),
            code: q.get('code')
        }).then(()=>toast(`✓ ${MARK} · 카페24를 연결했습니다. 창을 닫으세요`), (x)=>toast(x.message, true));
    } else if (/^https?:/.test(href)) {
        e.preventDefault();
        closed();
    }
}, true);
const banner = h('div.show');
const see = async (id)=>{
    await post('/api/demo/switch', {
        id
    });
    location.hash = '';
    location.reload();
};
async function reset() {
    if (!await ask('연습하면서 바꾼 것을 모두 지우고 처음 상태로 되돌릴까요?', {
        ok: '되돌리기',
        cls: 'red-f'
    })) return;
    hooks.write = ()=>{};
    clearTimeout(timer);
    await wipe();
    location.hash = '';
    location.reload();
}
changed = ()=>{
    const name = (m)=>m.admin ? '관리자' : `${m.name} (${m.status === 'active' && !m.open ? '기간 끝남' : m.statusName})`;
    put(banner, h('span', `연습용 · 모두 지어낸 자료이고 바깥으로 아무것도 보내지 않습니다.${disk ? '' : ' 이 브라우저에는 저장할 수 없어 새로고침하면 처음으로 돌아갑니다.'}`), h('label.row', '보는 화면', h('select', {
        'aria-label': '보는 화면 바꾸기',
        onchange: (e)=>see(e.target.value).catch((x)=>toast(x.message, true))
    }, members.list().reverse().map((m)=>h('option', {
            value: m.id,
            selected: m.id === who
        }, name(m))), h('option', {
        value: '',
        selected: !who
    }, '처음 온 사람 (가입 화면)'))), btn('처음으로 되돌리기', reset));
};
document.getElementById('app').replaceChildren();
await import('./app.js');
changed();
document.querySelector('main').before(banner);
