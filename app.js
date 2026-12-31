import { h, fill, icon, get, post, toast, loading, mk, SRC, modal, ask, day } from './ui.js';
import { me, loadMe, isSite, usable } from './session.js';
import { openNotices } from './views/notices.js';
const MENU = [
    [
        'dashboard',
        '대시보드',
        'dash'
    ],
    [
        'collect',
        '상품수집',
        'down',
        [
            [
                'collect/taobao',
                '타오바오'
            ],
            [
                'collect/amazon',
                '아마존'
            ],
            [
                'collect/ali',
                '알리익스프레스'
            ]
        ]
    ],
    [
        'products',
        '상품 관리',
        'box'
    ],
    [
        'orders',
        '주문/CS 관리',
        'truck'
    ],
    null,
    [
        'market',
        '마켓 설정',
        'link',
        [
            [
                'market/accounts',
                '마켓 계정 설정'
            ],
            [
                'market/status',
                '마켓 연동 현황'
            ]
        ]
    ],
    [
        'sales',
        '판매정보 설정',
        'tag'
    ],
    [
        'words',
        '단어관리',
        'filter'
    ],
    null,
    [
        'keywords',
        '키워드 분석',
        'chart'
    ],
    [
        'scout',
        '스카우트 (대량 소싱)',
        'bag'
    ],
    [
        'mail',
        '스토어 메일',
        'mail'
    ],
    null,
    [
        'notifications',
        '알림 센터',
        'bell'
    ],
    [
        'pc',
        '내 PC 연결',
        'pc'
    ],
    [
        'plan',
        '요금제·사용량',
        'coin'
    ],
    [
        'profile',
        '내 정보',
        'user'
    ]
];
const NOTICES = [
    'notices',
    '공지사항',
    'bell'
], ADMIN = [
    'admin',
    '회원 관리',
    'user'
];
const VIEWS = {
    admin: './views/admin.js',
    auth: './views/auth.js',
    notices: './views/notices.js',
    dashboard: './views/dashboard.js',
    collect: './views/collect.js',
    products: './views/products.js',
    product: './views/product.js',
    orders: './views/orders.js',
    market: './views/market.js',
    sales: './views/sales.js',
    words: './views/words.js',
    keywords: './views/keywords.js',
    scout: './views/scout.js',
    mail: './views/mail.js',
    notifications: './views/etc.js',
    pc: './views/etc.js',
    plan: './views/etc.js',
    profile: './views/etc.js',
    guide: './views/etc.js'
};
const EXTENSION_FRESH = 3 * 60e3;
const main = h('main'), nav = h('nav', {
    'aria-label': '주 메뉴'
}), extension = h('a.pill', {
    href: '#pc'
}), bell = h('a.bell', {
    href: '#notifications',
    'aria-label': '알림'
}, icon('bell', 20)), avatar = h('a.avatar', {
    href: '#profile',
    'aria-label': '내 정보'
});
const open = new Set([
    'collect',
    'market'
]);
const burger = h('button.burger', {
    type: 'button',
    'aria-label': '메뉴',
    'aria-expanded': 'false',
    onclick: ()=>showMenu(!document.body.classList.contains('menu'))
}, icon('menu', 22)), veil = h('div.veil', {
    onclick: ()=>showMenu(false)
});
function showMenu(on) {
    document.body.classList.toggle('menu', on);
    burger.setAttribute('aria-expanded', String(on));
}
let leave = null, turn = 0;
export const go = (path)=>{
    if (location.hash === '#' + path) render();
    else location.hash = path;
};
const routeOf = ()=>location.hash.slice(1) || 'dashboard';
function link(path, label, ic) {
    const on = routeOf() === path || routeOf().startsWith(path + '/') || path === 'products' && routeOf().startsWith('product/');
    return h('a', {
        href: '#' + path,
        class: on ? 'on' : '',
        title: label,
        'aria-current': on ? 'page' : null,
        onclick: ()=>{
            showMenu(false);
            if (routeOf() === path) render();
        }
    }, ic, h('span', label));
}
function drawMenu() {
    const top = nav.scrollTop;
    const menu = usable() ? [
        ...MENU,
        ...isSite() ? [
            NOTICES
        ] : [],
        ...me.member?.admin ? [
            null,
            ADMIN
        ] : []
    ] : MENU.filter((m)=>m?.[0] === 'plan');
    fill(nav, h('div.head', h('span', '셀러 어드민'), h('button', {
        type: 'button',
        'aria-label': '메뉴 접기',
        onclick: ()=>document.body.classList.toggle('mini')
    }, icon('side', 20))), menu.map((m)=>{
        if (!m) return h('hr');
        const [id, label, ic, sub] = m;
        if (!sub) return link(id, label, icon(ic));
        const isOpen = open.has(id);
        return [
            h('button.grp', {
                type: 'button',
                class: isOpen ? 'open' : '',
                'aria-expanded': String(isOpen),
                onclick: ()=>{
                    if (isOpen) open.delete(id);
                    else open.add(id);
                    drawMenu();
                }
            }, icon(ic), h('span', label), icon(isOpen ? 'chevd' : 'chev', 14)),
            isOpen && h('div.sub', sub.map(([p, l])=>link(p, l, id === 'collect' ? mk(p.split('/')[1], SRC) : null)))
        ];
    }));
    nav.scrollTop = top;
}
function codeSearch() {
    const input = h('input', {
        placeholder: '상품코드 (여러 개 가능)',
        'aria-label': '상품코드'
    });
    return h('div.foot', planBox, h('form', {
        onsubmit: async (e)=>{
            e.preventDefault();
            try {
                const r = await post('/api/products/open-code', {
                    codes: input.value
                });
                if (r.found.length === 1) window.open(r.found[0].url, '_blank', 'noopener');
                else if (r.found.length) modal({
                    title: '원본 페이지 열기',
                    body: r.found.map((p)=>h('a', {
                            href: p.url,
                            target: '_blank',
                            rel: 'noopener noreferrer'
                        }, `${p.code} · ${p.name}`))
                });
                toast([
                    r.found.length && `${r.found.length}개를 찾아 잠갔습니다`,
                    r.missing.length && `없는 코드: ${r.missing.join(', ')}`
                ].filter(Boolean).join('\n'), !r.found.length);
            } catch (err) {
                toast(err.message, true);
            }
        }
    }, input, h('button.btn.navy', '검색')), h('p', '코드로 원본 페이지 열기 + 자동 잠금 · 여러 개는 쉼표/띄어쓰기'));
}
const planBox = h('div');
function drawPlan() {
    const m = me.member;
    document.body.classList.toggle('closed', !usable());
    fill(planBox, m?.status === 'active' && h('a.usage', {
        href: m.admin ? '#admin' : '#plan'
    }, h('b', '이용 현황'), h('span.badge.b', m.admin ? '관리자' : m.planName), h('small', m.admin ? `승인·신청 대기 ${me.waiting}건` : m.open ? `${day(m.until)}까지` : '기간이 끝났습니다')));
}
async function drawTop() {
    if (!usable()) return;
    if (isSite()) {
        await loadMe().catch(()=>{});
        drawPlan();
    }
    try {
        const [c, n, p] = await Promise.all([
            get('/api/connection'),
            get('/api/notifications'),
            get('/api/settings/profile')
        ]);
        const on = c.extensionSeenAt && Date.now() - Date.parse(c.extensionSeenAt) < EXTENSION_FRESH, unread = n.filter((x)=>!x.read).length;
        fill(extension, h('i.dot', {
            class: on ? 'on' : ''
        }), on ? '확장 연결됨' : '확장 미연결');
        fill(bell, icon('bell', 20), unread > 0 && h('b', unread > 99 ? '99+' : unread));
        fill(avatar, (p.name || '셀').slice(0, 1));
    } catch  {
        fill(extension, h('i.dot.bad'), '서버 꺼짐');
    }
}
async function render() {
    const mine = ++turn, [id, ...rest] = routeOf().split('/');
    leave?.();
    leave = null;
    drawMenu();
    fill(main, loading());
    try {
        const open = usable() ? id : me.member?.status === 'active' ? 'plan' : 'auth', view = await import(VIEWS[open] ?? VIEWS.dashboard), page = h('div'), show = view[open] ?? view.default;
        if (!show) throw new Error('없는 화면입니다. 왼쪽 메뉴에서 골라 주세요.');
        const done = await show(page, ...rest);
        if (mine !== turn) return done?.();
        leave = typeof done === 'function' ? done : null;
        fill(main, page);
        document.title = `${(page.querySelector('[data-title]') ?? page.querySelector('h1'))?.textContent ?? '셀러데스크'} · 셀러데스크`;
    } catch (e) {
        if (mine === turn) fill(main, h('div.empty', h('h3', '화면을 열지 못했습니다'), h('p', e.message)));
        console.error(e);
    }
}
addEventListener('members', drawTop);
await loadMe();
drawPlan();
document.getElementById('app').append(h('header.top', burger, h('a.logo', {
    href: '#dashboard'
}, '셀러데스크'), extension, h('a.pill', {
    href: '#guide'
}, '사용 안내'), bell, avatar), h('div.side', nav, codeSearch()), veil, main);
async function finishConnect() {
    const q = new URLSearchParams(location.search);
    if (!q.get('state')) return;
    history.replaceState(null, '', `${location.pathname}#market/accounts`);
    try {
        const r = await post('/api/connect/finish', {
            state: q.get('state'),
            code: q.get('code'),
            error: q.get('error')
        });
        toast(`✓ ${r.label} 카페24를 연결했습니다. 이 창에서 이어서 쓰거나 닫아도 됩니다`);
    } catch (e) {
        toast(e.message, true);
    }
}
await finishConnect();
let here = location.hash, asking = false;
addEventListener('hashchange', async ()=>{
    if (asking) return;
    if (leave?.dirty?.()) {
        const to = location.hash;
        asking = true;
        history.replaceState(null, '', here || '#');
        const go = await ask('저장하지 않은 내용이 있습니다. 저장하지 않고 나갈까요?', {
            ok: '나가기',
            cls: 'red-f'
        });
        asking = false;
        if (!go) return;
        history.replaceState(null, '', to);
    }
    here = location.hash;
    scrollTo(0, 0);
    render();
});
render();
drawTop();
setInterval(drawTop, 30000);
if (isSite() && usable()) openNotices().catch((e)=>console.error(e));
