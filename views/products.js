import { isSite } from '../session.js';
import { h, fill, btn, icon, get, post, patch, put, qs, toast, modal, ask, select, field, check, seg, head, empty, picker, inline, won, num, day, time, mk, SRC, MK, mkName, saveExcel, table, radios, loading } from '../ui.js';
import { marginCalculator, jobStatus, categoryInput, cutout, needAccount } from '../parts.js';
import { resync, resyncStatus } from './product_resync.js';
import { aiReview, imageTranslate, aiImage, each } from './product_ai.js';
const MARKETS = [
    'coupang',
    'smartstore',
    'auction',
    'gmarket',
    'st11',
    'cafe24'
];
const SYMBOL = {
    CNY: '元',
    USD: '$',
    JPY: '¥',
    KRW: '₩'
};
const DEFAULTS = {
    q: '',
    by: 'name',
    category: '',
    groups: '',
    dateBy: 'collected',
    from: '',
    to: '',
    priceBy: '',
    min: '',
    max: '',
    registered: '',
    market: '',
    reviewed: '',
    ai: '',
    locked: '',
    translated: '',
    aiImage: '',
    busy: '',
    source: '',
    reg: '',
    visitBy: '',
    visits: '',
    catBy: 'own',
    priceMarket: 'coupang',
    page: 1,
    size: 100
};
const state = {
    q: {
        ...DEFAULTS
    },
    detail: true,
    filter: innerWidth > 700,
    zoom: localStorage.getItem('zoom') !== 'off',
    review: 0
};
const DUTY_FREE_USD = 150, DEFAULT_USD_RATE = 1500;
export async function products(page) {
    const listBox = h('div'), bar = h('div.card.row'), filterBox = h('div'), info = h('span.muted'), draft = {
        ...state.q
    };
    const [groups, margins, policies, categories, accounts] = await Promise.all([
        get('/api/groups'),
        get('/api/lists/marginTpl'),
        get('/api/lists/shipPolicy'),
        get('/api/lists/category'),
        get('/api/accounts')
    ]);
    let pick = null, data = null;
    const chosen = ()=>{
        const l = pick?.list() ?? [];
        if (!l.length) throw new Error('상품을 먼저 선택하세요');
        return l;
    };
    const search = async (reset = true)=>{
        pick?.pick([]);
        Object.assign(state.q, draft, reset ? {
            page: 1
        } : {});
        await load();
    };
    async function load() {
        data = await get('/api/products' + qs(state.q));
        const keep = pick?.list() ?? [];
        pick = picker(data.rows.map((p)=>p.id), (set)=>{
            info.textContent = `체크한 ${set.size}개에 적용 · 줄을 끌면 한꺼번에 체크 · 칸 위에서 Ctrl+C 로 복사`;
        });
        drawBar();
        drawList();
        pick.pick(keep);
    }
    const refresh = async (text)=>{
        if (text) toast(text);
        await load();
    };
    const run = async (action, params, ids = chosen())=>{
        const r = await post('/api/products/bulk', {
            action,
            ids,
            params
        });
        await refresh(`✓ ${r.changed ?? 0}건 변경`);
        return r;
    };
    const ctx = {
        chosen,
        run,
        refresh,
        groups,
        margins,
        policies,
        categories,
        accounts,
        get rows () {
            return data.rows;
        }
    };
    function drawBar() {
        const pages = Math.max(1, Math.ceil(data.total / data.size)), to = (p)=>async ()=>{
                state.q.page = draft.page = p;
                await load();
            }, n = h('input', {
            type: 'number',
            min: 1,
            placeholder: '개수',
            style: 'width:76px',
            'aria-label': '고를 개수'
        });
        const pickAll = async (count)=>{
            const r = await get('/api/products' + qs({
                ...state.q,
                withIds: 1,
                size: 1
            }));
            pick.pick(count ? r.ids.slice(0, count) : r.ids);
        };
        fill(bar, btn(`검색결과 전체 선택 (${num(data.total)}개)`, ()=>pickAll()), h('span.muted', '또는'), n, btn('선택', ()=>pickAll(Math.max(1, +n.value || 0))), btn('선택 해제', ()=>pick.pick([])), h('i.sep'), btn(`🔍 검수 모드 ${state.review ? 'ON' : 'OFF'}`, ()=>{
            state.review = state.review ? 0 : 5;
            drawBar();
            drawList();
        }, state.review ? 'on' : ''), state.review > 0 && [
            h('span.lab', '이미지 수'),
            select([
                3,
                5,
                8,
                12
            ].map((c)=>[
                    c,
                    `${c}장`
                ]), state.review, (v)=>{
                state.review = +v;
                drawList();
            }, {
                'aria-label': '이미지 수'
            }),
            btn('한 개씩 보기', ()=>reviewMode(ctx))
        ], btn(`🔎 확대보기 ${state.zoom ? 'ON' : 'OFF'}`, ()=>{
            state.zoom = !state.zoom;
            localStorage.setItem('zoom', state.zoom ? 'on' : 'off');
            drawBar();
        }, state.zoom ? 'on' : ''), h('span.right.row', btn('‹', to(data.page - 1), '', {
            disabled: data.page <= 1,
            'aria-label': '이전 쪽'
        }), h('b', `${data.page} / ${pages}`), btn('다음', to(data.page + 1), '', {
            disabled: data.page >= pages
        }), btn('끝', to(pages), '', {
            disabled: data.page >= pages
        }), h('span.muted', `총 ${num(data.total)}개`), h('span.lab', '페이지 상품수'), h('input', {
            type: 'number',
            min: 1,
            max: 1000,
            list: 'page-sizes',
            value: state.q.size,
            style: 'width:84px',
            'aria-label': '페이지 상품수',
            onchange: (e)=>{
                state.q.size = draft.size = Math.min(1000, Math.max(1, +e.target.value || DEFAULTS.size));
                state.q.page = 1;
                load().catch((x)=>toast(x.message, true));
            }
        }), h('datalist', {
            id: 'page-sizes'
        }, [
            20,
            50,
            100,
            200,
            500,
            1000
        ].map((value)=>h('option', {
                value
            }))), h('span.muted', '개씩 보기')));
    }
    function drawList() {
        if (!data.rows.length) return fill(listBox, empty('box', '상품이 없습니다', '상품수집에서 상품을 담거나 필터를 초기화해 보세요.'));
        const cols = [
            '수집마켓',
            '썸네일',
            '상품명',
            '잠금',
            '검수여부',
            'AI이미지편집',
            '수집그룹',
            '원가',
            '배송비',
            ...state.detail ? [
                '마켓',
                ...isSite() ? [
                    '유입수'
                ] : [],
                '판매가',
                '할인',
                '수수료',
                '마진율',
                '마진금액',
                '등록계정',
                '마켓상품ID'
            ] : [
                '판매가'
            ],
            '카테고리',
            '네이버 카테고리',
            '재고',
            '마진 템플릿',
            '배송 정책',
            '수집일',
            '수정일',
            '등록일',
            '상태',
            '상품코드',
            '관부가세',
            '메모'
        ];
        const photos = (p)=>h('tr', h('td.l', {
                colspan: cols.length + 1
            }, h('div.imgs', p.images.slice(0, state.review).map((src)=>h('img', {
                    src,
                    alt: '',
                    loading: 'lazy',
                    referrerpolicy: 'no-referrer',
                    style: 'height:230px;border-radius:8px'
                })))));
        fill(listBox, table([
            h('th', h('div.row', {
                style: 'flex-wrap:nowrap'
            }, 'No', pick.all)),
            ...cols
        ], data.rows.flatMap((p, i)=>[
                pick.row(productRow(p, i, ctx, pick, data), p.id),
                ...state.review ? [
                    photos(p)
                ] : []
            ])));
    }
    filterBox.append(filterCard(draft, search, ctx, ()=>{
        Object.assign(draft, DEFAULTS);
        Object.assign(state.q, DEFAULTS);
        return products(fill(page));
    }, info));
    page.append(head('상품 관리', '셀러 상품 등록·수정·삭제 + 마켓 업로드를 한 화면에서 관리합니다.', btn('🧮 마진 계산기', marginCalculator), btn('업로드 현황 보기', jobStatus, '', {
        ic: 'chart'
    }), btn('수집동기화 현황', resyncStatus, '', {
        ic: 'sync'
    }), btn('엑셀리스트 다운로드', ()=>exportList(state.q, pick?.list() ?? []), '', {
        ic: 'down',
        title: '체크한 상품만, 체크가 없으면 검색 결과를 내려받습니다'
    }), btn('휴지통', ()=>trash(refresh), '', {
        ic: 'trash'
    })), filterBox, bar, listBox);
    await load();
    const shortcuts = (e)=>{
        if (!listBox.isConnected) return removeEventListener('keydown', shortcuts);
        if (document.querySelector('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
        const cell = listBox.querySelector('td:hover'), to = data.page + (({
            PageUp: -1,
            PageDown: 1
        })[e.key] ?? 0);
        if (e.ctrlKey && e.key.toLowerCase() === 'c' && cell && !String(getSelection())) navigator.clipboard.writeText(cell.innerText.trim()).then(()=>toast('✓ 칸을 복사했습니다'), (x)=>toast(x.message, true));
        if (to !== data.page && to >= 1 && to <= Math.ceil(data.total / data.size)) {
            e.preventDefault();
            state.q.page = draft.page = to;
            load().catch((x)=>toast(x.message, true));
        }
    };
    addEventListener('keydown', shortcuts);
}
const lines = (list, f)=>h('div.lines', list.map((m)=>h('span', f(m))));
function productRow(p, i, ctx, pick, data) {
    const save = async (c)=>{
        await patch(`/api/products/${p.id}`, c);
        await ctx.refresh('✓ 저장했습니다');
    }, saveOptions = async (f)=>{
        const full = await get(`/api/products/${p.id}`);
        await save({
            options: full.options.map(f)
        });
    };
    const entries = (m)=>p.markets[m === 'gmarket' || m === 'auction' ? 'esm' : m] ?? p.markets[m] ?? [], price = (m)=>p.prices?.[m], money = (v)=>{
        const s = String(v).replace(/[,\s₩]/g, '');
        if (s && !(Number(s) >= 0)) throw new Error('0 이상의 숫자를 넣으세요');
        return s && Number(s);
    }, up = Object.values(p.markets).some((l)=>l.length);
    const shot = h('img.thumb', {
        src: p.images[0] ?? '/icon.svg',
        alt: '',
        loading: 'lazy',
        referrerpolicy: 'no-referrer',
        onmouseenter: (e)=>zoomIn(e, p.images[0]),
        onmouseleave: zoomOut
    });
    const allOptions = async (label, key, text)=>{
        const v = money(text);
        if (p.options.length > 1 && !await ask(`옵션 ${p.options.length}개의 ${label}를 모두 ${v === '' ? '자동 계산으로 되돌립니다' : `${won(v)}으로 맞춥니다`}. 옵션마다 값이 다르면 손해가 날 수 있습니다. 진행할까요?`, {
            ok: '모두 바꾸기'
        })) return ctx.refresh();
        await saveOptions((o)=>({
                ...o,
                [key]: v
            }));
    };
    const sale = (m)=>price(m) ? inline(won(price(m).salePrice), price(m).salePrice, (v)=>allOptions('판매가', 'saleOverride', v), '모든 옵션의 판매가를 바꿉니다. 비우면 자동 계산') : '—';
    const market = state.detail ? [
        h('td', lines(MARKETS, (m)=>mk(m))),
        isSite() && h('td.r', lines(MARKETS, (m)=>p.visits ? num(p.visits[m] ?? 0) : '—')),
        h('td.r', lines(MARKETS, sale)),
        h('td.r', lines(MARKETS, (m)=>price(m) ? price(m).discountWon ? won(price(m).discountWon) : '0%' : '—')),
        h('td.r', lines(MARKETS, (m)=>({
                coupang: '10.6%',
                smartstore: '5.6%',
                cafe24: '3.5%'
            })[m] ?? '정가 10.0%')),
        h('td.r', lines(MARKETS, (m)=>price(m) ? `${price(m).marginPct}%` : '—')),
        h('td.r', lines(MARKETS, (m)=>won(price(m)?.profit))),
        h('td', lines(MARKETS, (m)=>entries(m).length ? `${entries(m).length}곳` : '—')),
        h('td', lines(MARKETS, (m)=>entries(m).map((e)=>e.marketProductId).join(', ') || '—'))
    ] : [
        h('td.r', sale('coupang'))
    ];
    return h('tr', h('td', h('div.row', {
        style: 'flex-wrap:nowrap'
    }, h('b', (data.page - 1) * data.size + i + 1), pick.box(p.id))), h('td', h('a', {
        href: p.url,
        target: '_blank',
        rel: 'noopener noreferrer',
        title: '원본 페이지 열기'
    }, mk(p.source, SRC))), h('td', shot), h('td.l.wide', h('div.row', {
        style: 'flex-wrap:nowrap'
    }, h('div.grow', inline(p.name, p.name, (v)=>save({
            name: v
        })), h('div', h('small', `SKU: ${p.code}`))), h('a.btn', {
        href: `#product/${p.id}`,
        'aria-label': '상품정보 수정'
    }, icon('edit', 14)))), h('td', btn(p.locked ? '🔒' : '🔓', ()=>save({
            locked: !p.locked
        }), 'link', {
        title: p.locked ? '잠김 — 눌러서 풀기' : '안 잠김 — 눌러서 잠그기'
    })), h('td', btn(p.reviewed ? '검수완료' : '미검수', ()=>save({
            reviewed: !p.reviewed
        }), p.reviewed ? 'green' : '')), h('td', p.aiImage && h('span.badge.b', 'AI생성'), p.translated && h('span.badge.b', '이미지번역'), p.aiFailed > 0 && h('span.badge.y', `실패 ${p.aiFailed}`), !p.aiImage && !p.translated && '–', p.aiReview?.flags?.map((f)=>h('div', h('span.badge.r', {
            title: p.aiReview.reason
        }, {
            ip: '지재권 의심',
            adult: '성인',
            danger: '위험'
        }[f])))), h('td', p.groupName || '–'), h('td.r', inline(won(p.cost), p.cost, (v)=>allOptions('원가', 'costOverride', v), '모든 옵션의 원가를 바꿉니다. 비우면 원래대로'), h('div', h('small', `${SYMBOL[p.currency]}${p.price}`))), h('td.r', inline(won(p.ship), p.shipOverride ?? '', (v)=>save({
            shipOverride: money(v)
        }), '비우면 정책 배송비를 따릅니다')), market, h('td.l', {
        style: 'min-width:150px'
    }, p.category || '–'), h('td', p.marketCategory?.smartstore || ctx.categories.find((c)=>c.path === p.category)?.markets?.smartstore || '–'), h('td', num(p.stock)), h('td', select([
        [
            '',
            ctx.margins.find((t)=>t.isDefault)?.name ? `${ctx.margins.find((t)=>t.isDefault).name} (기본)` : '기본값'
        ],
        ...ctx.margins.filter((t)=>!t.isDefault).map((t)=>[
                t.id,
                t.name
            ])
    ], p.marginTplId, (v)=>save({
            marginTplId: v
        }).catch((e)=>toast(e.message, true)), {
        'aria-label': '마진 템플릿'
    })), h('td', ctx.policies.length ? select([
        [
            '',
            `${ctx.policies.find((t)=>t.isDefault)?.name} (기본)`
        ],
        ...ctx.policies.filter((t)=>!t.isDefault).map((t)=>[
                t.id,
                t.name
            ])
    ], p.shipPolicyId, (v)=>save({
            shipPolicyId: v
        }).catch((e)=>toast(e.message, true)), {
        'aria-label': '배송 정책'
    }) : h('a.badge.r', {
        href: '#sales/shipPolicy'
    }, '설정 필요')), h('td', time(p.collectedAt)), h('td', time(p.updatedAt)), h('td', time(p.uploadedAt)), h('td', h('span.badge', {
        class: up ? 'g' : ''
    }, up ? '등록됨' : '미등록')), h('td', btn(p.code, ()=>navigator.clipboard.writeText(p.code).then(()=>toast('✓ 상품코드를 복사했습니다')), 'link', {
        title: '눌러서 복사'
    })), h('td', duty(p, ctx)), h('td.l', {
        style: 'min-width:110px'
    }, inline(p.memo || '＋ 메모', p.memo, (v)=>save({
            memo: v
        }))));
}
function duty(p, ctx) {
    const tpl = ctx.margins.find((t)=>t.id === p.marginTplId) ?? ctx.margins.find((t)=>t.isDefault), usd = p.cost / (Number(tpl?.usd) || DEFAULT_USD_RATE);
    return usd > DUTY_FREE_USD ? h('span.badge.r', {
        title: '150달러를 넘어 관세·부가세가 붙을 수 있습니다'
    }, `과세 $${usd.toFixed(0)}`) : '—';
}
const zoomBox = h('img.zoom', {
    alt: '',
    referrerpolicy: 'no-referrer'
});
const zoomIn = (e, src)=>{
    if (!state.zoom || !src) return;
    const r = e.target.getBoundingClientRect();
    zoomBox.src = src;
    zoomBox.style.left = `${r.right + 12}px`;
    zoomBox.style.top = `${Math.max(64, Math.min(innerHeight - 380, r.top - 120))}px`;
    document.body.append(zoomBox);
};
const zoomOut = ()=>zoomBox.remove();
function filterCard(d, search, ctx, reset, info) {
    const T = (label, fn, cls = '', ic)=>btn(label, fn, cls, {
            ic
        }), set = (k)=>(v)=>{
            d[k] = v;
        }, three = (k, yes, no)=>seg([
            [
                '',
                '전체'
            ],
            [
                'yes',
                yes
            ],
            ...no ? [
                [
                    'no',
                    no
                ]
            ] : []
        ], d[k], set(k)), more = h('div.col'), sep = ()=>h('i.sep');
    const single = ()=>{
        const l = ctx.chosen();
        if (l.length > 1) throw new Error('하나만 선택하세요');
        location.hash = `product/${l[0]}`;
    };
    const marketPick = h('span', d.registered && marketSelect(d)), listOf = (k)=>d[k].split(',').filter(Boolean);
    const many = (label, options, k)=>{
        const text = ()=>{
            const n = listOf(k).length;
            return n ? `${label} ${n}개 ▾` : `${label} 전체 (${options.length}) ▾`;
        }, b = btn(text(), ()=>{
            const on = new Set(listOf(k));
            modal({
                title: `${label} 고르기`,
                body: options.length ? options.map(([v, l])=>check(l, on.has(v), (c)=>{
                        if (c) on.add(v);
                        else on.delete(v);
                    })) : h('p.muted', '고를 것이 없습니다'),
                actions: [
                    {
                        label: '모두 풀기',
                        run: ()=>{
                            d[k] = '';
                            b.textContent = text();
                        }
                    },
                    {
                        label: '적용',
                        cls: 'primary',
                        run: async ()=>{
                            d[k] = [
                                ...on
                            ].join(',');
                            b.textContent = text();
                            await search();
                        }
                    }
                ]
            });
        });
        return b;
    };
    const regText = ()=>{
        const n = listOf('reg').length;
        return `계정별 등록/미등록${n ? ` ${n}` : ''}`;
    }, byAccount = btn(regText(), ()=>{
        const v = new Map(listOf('reg').map((x)=>x.split(':')));
        modal({
            title: '계정별 등록/미등록',
            body: [
                h('p', '계정마다 골라 섞을 수 있습니다. 예: 쿠팡 = 등록, 스마트스토어 = 미등록 → 쿠팡에만 있는 상품'),
                ctx.accounts.length ? ctx.accounts.map((a)=>h('div.row', h('span.grow.row', mk(a.market), a.label), seg([
                        [
                            '',
                            '상관없음'
                        ],
                        [
                            'yes',
                            '등록'
                        ],
                        [
                            'no',
                            '미등록'
                        ]
                    ], v.get(a.id) ?? '', (x)=>{
                        if (x) v.set(a.id, x);
                        else v.delete(a.id);
                    }))) : h('p.muted', '연결된 계정이 없습니다')
            ],
            actions: [
                {
                    label: '취소'
                },
                {
                    label: '적용',
                    cls: 'primary',
                    run: async ()=>{
                        d.reg = [
                            ...v
                        ].map((x)=>x.join(':')).join(',');
                        byAccount.textContent = regText();
                        await search();
                    }
                }
            ]
        });
    });
    fill(more, h('div.hr'), h('div.row', h('span.lab', '검색어'), h('input.grow', {
        value: d.q,
        placeholder: '검색어 입력 (Enter · 쉼표로 여러 개)',
        'aria-label': '검색어',
        oninput: (e)=>{
            d.q = e.target.value;
        },
        onkeydown: (e)=>{
            if (e.key === 'Enter') {
                d.q = e.target.value;
                search().catch((x)=>toast(x.message, true));
            }
        }
    }), sep(), h('span.lab', '카테고리'), select([
        [
            'own',
            '내 카테고리'
        ],
        [
            'naver',
            '네이버 번호'
        ]
    ], d.catBy, set('catBy'), {
        'aria-label': '카테고리 기준'
    }), h('input', {
        value: d.category,
        placeholder: '예: 장갑',
        'aria-label': '카테고리 검색',
        oninput: (e)=>{
            d.category = e.target.value;
        }
    }), many('수집그룹', ctx.groups.map((g)=>[
            g.id,
            g.name
        ]), 'groups'), h('span.lab', '기간'), select([
        [
            'collected',
            '수집일'
        ],
        [
            'edited',
            '수정일'
        ],
        [
            'uploaded',
            '등록일'
        ]
    ], d.dateBy, set('dateBy'), {
        'aria-label': '기간 기준'
    }), h('input', {
        type: 'date',
        value: d.from,
        'aria-label': '시작 날짜',
        onchange: (e)=>{
            d.from = e.target.value;
        }
    }), '~', h('input', {
        type: 'date',
        value: d.to,
        'aria-label': '끝 날짜',
        onchange: (e)=>{
            d.to = e.target.value;
        }
    })), h('div.row', h('span.lab', '가격'), select([
        [
            '',
            '선택 안 함'
        ],
        [
            'cost',
            '원가'
        ],
        [
            'sale',
            '판매가'
        ],
        [
            'profit',
            '마진금액'
        ]
    ], d.priceBy, set('priceBy'), {
        'aria-label': '가격 기준'
    }), select(MARKETS.map((m)=>[
            m,
            mkName(m)
        ]), d.priceMarket, set('priceMarket'), {
        'aria-label': '가격을 볼 마켓'
    }), h('input', {
        type: 'number',
        value: d.min,
        placeholder: '최소',
        style: 'width:100px',
        oninput: (e)=>{
            d.min = e.target.value;
        }
    }), '~', h('input', {
        type: 'number',
        value: d.max,
        placeholder: '최대',
        style: 'width:100px',
        oninput: (e)=>{
            d.max = e.target.value;
        }
    }), sep(), h('span.lab', '검색 기준'), seg([
        [
            'name',
            '상품명'
        ],
        [
            'marketId',
            '마켓상품ID'
        ],
        [
            'code',
            '상품코드'
        ],
        [
            'sourceId',
            '원본ID'
        ],
        [
            'memo',
            '메모'
        ]
    ], d.by, set('by')), sep(), h('span.lab', '등록 상태'), seg([
        [
            '',
            '전체'
        ],
        [
            'yes',
            '등록'
        ],
        [
            'no',
            '미등록'
        ]
    ], d.registered, (v)=>{
        d.registered = v;
        if (!v) d.market = '';
        fill(marketPick, v && marketSelect(d));
    }), marketPick, byAccount), h('div.row', h('span.lab', '검수여부'), three('reviewed', '검수완료', '미검수'), sep(), h('span.lab', 'AI 검수'), many('AI 검수', [
        [
            'none',
            '검수 안 함'
        ],
        [
            'ip',
            '지재권 의심'
        ],
        [
            'adult',
            '성인용품'
        ],
        [
            'danger',
            '위험상품'
        ]
    ], 'ai'), sep(), h('span.lab', '잠금여부'), three('locked', '잠김', '안잠김'), sep(), h('span.lab', '등록 진행중'), seg([
        [
            '',
            '전체'
        ],
        [
            'no',
            '제외'
        ]
    ], d.busy, set('busy')), sep(), h('span.lab', '이미지번역'), three('translated', '이미지번역만'), sep(), h('span.lab', 'AI이미지'), seg([
        [
            '',
            '전체'
        ],
        [
            'yes',
            'AI생성'
        ],
        [
            'partial',
            '일부·실패'
        ],
        [
            'no',
            '미생성'
        ]
    ], d.aiImage, set('aiImage')), sep(), h('span.lab', '수집마켓'), seg([
        [
            '',
            '전체'
        ],
        [
            'amazon',
            '아마존'
        ],
        [
            'taobao',
            '타오바오'
        ],
        [
            'ali',
            '알리'
        ]
    ], d.source, set('source')), isSite() && [
        sep(),
        h('span.lab', '📈 유입수'),
        h('input', {
            type: 'number',
            min: 0,
            value: d.visits,
            placeholder: '본 횟수',
            style: 'max-width:110px',
            'aria-label': '유입수',
            oninput: (e)=>{
                d.visits = e.target.value;
            }
        }),
        seg([
            [
                '',
                '전체'
            ],
            [
                'under',
                '미만'
            ],
            [
                'over',
                '이상'
            ]
        ], d.visitBy, set('visitBy'))
    ]), h('div.hr'), h('div.row', h('span.lab', '기능 적용'), T('금지키워드 상품조회', ()=>banSearch(ctx), 'primary', 'search'), T('제거키워드 적용', ()=>wordScope(ctx, 'applyRemove'), '', 'trash'), T('변환단어 적용', ()=>wordScope(ctx, 'applyConvert'), '', 'sync'), T('금지키워드 상품삭제', ()=>banDelete(ctx), '', 'shield'), T('상품명 길이 변경', ()=>nameLength(ctx), '', 'edit'), T('중복단어 제거', ()=>ctx.run('dedupeWords'), '', 'copy'), T('상품명 키워드 추가', ()=>addWord(ctx), '', 'plus'), T('단어 변환', ()=>replaceWord(ctx), '', 'edit'), T('특수문자 제거', ()=>ctx.run('stripSpecial'), '', 'star'), T('상품명 섞기', ()=>shuffleNames(ctx), '', 'sync'), T('배송비 설정', ()=>simple(ctx, '배송비 일괄 설정', '기본 배송비 (원)', 'number', (v)=>[
                'shipping',
                {
                    fee: v
                }
            ], '유료배송이면 따로 청구, 무료(합산)이면 판매가에 더해집니다. 비우면 정책을 따릅니다.'), '', 'coin'), T('대표이미지 누끼', ()=>cutoutAll(ctx), '', 'star'), T('AI 상품명·옵션 번역', ()=>translateNames(ctx)), T('이미지 번역', ()=>imageTranslate(ctx)), T('✨ AI 이미지 생성', ()=>aiImage(ctx)), T('중복상품 제거', ()=>dupRemove(ctx), 'red', 'copy')), h('div.row', h('span.lab', '일괄 변경'), T('마진 템플릿 변경', ()=>choose(ctx, '마진 템플릿', 'margin', ctx.margins), '', 'tag'), T('배송 정책 변경', ()=>choose(ctx, '배송 정책', 'policy', ctx.policies), '', 'truck'), T('카테고리 변경', ()=>category(ctx), '', 'tag'), T('메모 변경', ()=>simple(ctx, '메모 일괄 변경', '메모', 'area', (v)=>[
                'memo',
                {
                    memo: v
                }
            ], '이전 메모를 덮어씁니다. 빈 값이면 메모를 지웁니다.'), '', 'edit'), T('원본URL 변경', ()=>simple(ctx, '원본URL 변경', '새 주소', 'url', (v)=>[
                'url',
                {
                    url: v
                }
            ], '여러 건을 같은 주소로 덮어씁니다. 빈 값이면 수집 당시 주소로 되돌립니다.'), '', 'link'), T('원본상품명 변환', ()=>ctx.run('originalName'), '', 'sync'), T('그룹 이동', ()=>moveGroup(ctx), '', 'folder'), info));
    more.hidden = !state.filter;
    return h('div.card.col', h('div.row', T('상품정보 수정', single, 'primary', 'edit'), sep(), T('마켓 업로드', ()=>uploadModal(ctx), '', 'up'), T('마켓 동기화 (가격/재고)', ()=>syncModal(ctx), '', 'sync'), T('상품수집동기화', ()=>resync(ctx), '', 'sync'), T('초저가 옵션 제외', ()=>cheap(ctx), '', 'filter'), T('상품 삭제', ()=>removeModal(ctx), 'red', 'trash'), sep(), T('검수 완료', ()=>ctx.run('review'), 'green', 'check'), T('검수 해제', ()=>ctx.run('unreview')), T('🤖 AI 자동검수', ()=>aiReview(ctx), 'purple'), T('잠금', ()=>ctx.run('lock'), 'brown', 'lock'), T('잠금 해제', ()=>ctx.run('unlock'), 'brown-o', 'lock'), h('span.right.row', T('검색', ()=>search(), 'orange', 'search'), T('필터 초기화', reset, '', 'sync'), check('필터 펼치기', state.filter, (v)=>{
        state.filter = v;
        more.hidden = !v;
    }, {
        class: 'switch'
    }), T(`상세보기 ${state.detail ? 'ON' : 'OFF'}`, async (e)=>{
        state.detail = !state.detail;
        e.currentTarget?.classList.toggle('on', state.detail);
        await ctx.refresh();
    }, state.detail ? 'on' : ''))), more);
}
const marketSelect = (d)=>select([
        [
            '',
            '모든 마켓'
        ],
        ...Object.keys(MK).filter((m)=>[
                'coupang',
                'smartstore',
                'st11',
                'esm',
                'cafe24'
            ].includes(m)).map((m)=>[
                m,
                mkName(m)
            ])
    ], d.market, (v)=>{
        d.market = v;
    }, {
        'aria-label': '등록 마켓'
    });
const apply = (title, body, n, run, label = `${n}개 적용`)=>modal({
        title,
        body,
        actions: [
            {
                label: '취소'
            },
            {
                label,
                cls: 'primary',
                run
            }
        ]
    });
function simple(ctx, title, label, type, make, help) {
    const ids = ctx.chosen(), i = type === 'area' ? h('textarea') : h('input', {
        type,
        min: type === 'number' ? 0 : null
    });
    apply(title, [
        h('p', `선택한 ${ids.length}건에 적용합니다.`),
        field(label, i, help)
    ], ids.length, ()=>ctx.run(...make(i.value), ids));
}
function nameLength(ctx) {
    const ids = ctx.chosen(), i = h('input', {
        type: 'number',
        min: 1,
        max: 100,
        value: 50
    });
    apply('상품명 길이 변경', [
        h('p', `선택한 ${ids.length}건의 상품명을 최대 글자수로 줄입니다. 띄어쓰기(단어) 기준으로 잘라 단어가 중간에 끊기지 않습니다.`),
        field('상품명 최대 글자수', i)
    ], ids.length, ()=>ctx.run('limitLength', {
            max: +i.value
        }, ids));
}
function addWord(ctx) {
    const ids = ctx.chosen(), i = h('input');
    let where = 'front';
    apply('상품명 키워드 추가', [
        field('추가할 키워드', i),
        radios('where', [
            [
                'front',
                '앞에 (키워드 + 상품명)'
            ],
            [
                'back',
                '뒤에 (상품명 + 키워드)'
            ]
        ], where, (v)=>{
            where = v;
        })
    ], ids.length, ()=>ctx.run('addKeyword', {
            keyword: i.value,
            where
        }, ids));
}
function replaceWord(ctx) {
    const ids = ctx.chosen(), from = h('input'), to = h('input'), toField = field('바꿀 단어', to);
    let mode = 'change', whole = true;
    apply('단어 변환', [
        h('p', `체크한 ${ids.length}개 상품의 상품명에서만 바꿉니다.`),
        radios('mode', [
            [
                'change',
                '단어 변경 (다른 단어로 바꾸기)'
            ],
            [
                'erase',
                '단어 삭제 (지우기)'
            ]
        ], mode, (v)=>{
            mode = v;
            toField.hidden = v === 'erase';
        }),
        field('찾을 단어', from),
        toField,
        check('띄어쓰기로 나뉜 단어 전체가 같을 때만 (권장)', true, (v)=>{
            whole = v;
        }),
        h('small', '풀면 단어 속 글자도 바뀝니다. 영문 대소문자는 구분하지 않습니다.')
    ], ids.length, ()=>{
        if (mode === 'change' && !to.value.trim()) throw new Error('바꿀 단어를 넣으세요');
        return ctx.run('replaceWord', {
            from: from.value,
            to: mode === 'erase' ? '' : to.value,
            whole
        }, ids);
    });
}
async function shuffleNames(ctx) {
    const { shuffle } = await import('/core/words.js'), ids = ctx.chosen(), names = ctx.rows.filter((p)=>ids.includes(p.id)).slice(0, 3).map((p)=>p.name), out = h('div.col');
    let fixed = 0;
    const draw = ()=>fill(out, names.map((n)=>h('div', h('div', n), h('b', `→ ${shuffle(n, fixed)}`))));
    draw();
    apply('상품명 섞기', [
        h('p', '앞에서 정한 개수의 단어는 그대로 두고, 그 뒤 단어만 순서를 섞습니다.'),
        field('앞에서 고정할 단어 수', select([
            [
                0,
                '전체 섞기'
            ],
            ...[
                1,
                2,
                3,
                4,
                5
            ].map((n)=>[
                    n,
                    `${n}개`
                ])
        ], 0, (v)=>{
            fixed = +v;
            draw();
        })),
        h('div.row', h('b', '미리보기(예시)'), btn('↻ 다시 섞어 보기', draw)),
        out,
        h('small', '실제 적용할 때는 다시 무작위로 섞입니다.')
    ], ids.length, ()=>ctx.run('shuffle', {
            fixed
        }, ids), `${ids.length}개 섞기`);
}
function choose(ctx, title, action, list) {
    const ids = ctx.chosen();
    if (!list.length) throw new Error(`등록된 ${title}이 없습니다. 판매정보 설정에서 먼저 만드세요`);
    let id = list[0].id;
    apply(`${title} 일괄 변경`, [
        h('p', `선택한 ${ids.length}건에 적용할 ${title}을 고르세요.`),
        radios('tpl', list.map((t)=>[
                t.id,
                t.name + (t.isDefault ? ' (기본)' : '')
            ]), id, (v)=>{
            id = v;
        })
    ], ids.length, ()=>ctx.run(action, {
            id
        }, ids));
}
async function category(ctx) {
    const ids = ctx.chosen();
    let v = '';
    apply('카테고리 일괄 변경', [
        h('p', `선택한 ${ids.length}건의 카테고리를 바꿉니다. 마켓별 번호는 [판매정보 설정 → 카테고리]에 저장한 것이 자동으로 붙습니다.`),
        await categoryInput('', (x)=>{
            v = x;
        })
    ], ids.length, ()=>ctx.run('category', {
            category: v
        }, ids));
}
function moveGroup(ctx) {
    const ids = ctx.chosen(), name = h('input', {
        placeholder: '새 그룹 이름'
    });
    let id = 'new';
    apply('수집그룹 이동', [
        radios('grp', [
            [
                'new',
                '새 그룹 만들어 이동'
            ],
            ...ctx.groups.map((g)=>[
                    g.id,
                    g.name
                ])
        ], id, (v)=>{
            id = v;
            name.hidden = v !== 'new';
        }),
        name
    ], ids.length, async ()=>{
        const to = id === 'new' ? (await post('/api/groups', {
            name: name.value,
            source: ctx.rows.find((p)=>ids.includes(p.id))?.source ?? 'taobao',
            rows: []
        })).id : id;
        await ctx.run('group', {
            id: to
        }, ids);
    }, `${ids.length}개 이동`);
}
function wordScope(ctx, action) {
    const ids = ctx.chosen(), on = {
        name: true,
        detail: false,
        option: false
    }, remove = action === 'applyRemove', set = (k)=>(v)=>{
            on[k] = v;
        };
    apply(`${remove ? '제거키워드' : '변환단어'} 적용 범위`, [
        h('p', `선택한 ${ids.length}건에서 [단어관리]에 등록한 단어를 아래 범위에서 ${remove ? '지웁니다' : '바꿉니다'}.`),
        check('상품명', true, set('name')),
        check('상세페이지 (글자만 · 이미지/태그 보존)', false, set('detail')),
        check('옵션명', false, set('option')),
        h('small', '옵션명은 단어 전체가 같을 때만 처리합니다. 이름이 비거나 겹치면 그 옵션은 등록에서 빠집니다.')
    ], ids.length, ()=>ctx.run(action, on, ids));
}
async function banSearch(ctx) {
    const { found } = await post('/api/products/bulk', {
        action: 'banSearch',
        ids: ctx.chosen()
    });
    if (!found.length) return toast('금지키워드가 든 상품이 없습니다');
    const p = picker(found.map((f)=>f.id)), rows = found.map((f)=>p.row(h('tr', h('td', p.box(f.id)), h('td', h('img.thumb.s', {
            src: f.image,
            alt: '',
            referrerpolicy: 'no-referrer'
        })), h('td.l', f.name, f.locked && ' 🔒'), h('td', f.nameWords.map((w)=>h('span.badge.r', w))), h('td', f.optionWords.map((w)=>h('span.badge.y', w)))), f.id));
    modal({
        title: `금지키워드 상품 ${found.length}개`,
        width: 860,
        body: table([
            h('th', p.all),
            '사진',
            '상품명',
            '상품명에 걸린 단어',
            '옵션에 걸린 단어'
        ], rows),
        actions: [
            {
                label: '유지 (검수 완료)',
                run: ()=>ctx.run('review', {}, need(p))
            },
            {
                label: '선택 삭제',
                cls: 'red-f',
                run: async ()=>{
                    const ids = need(p);
                    if (!await ask(`${ids.length}개를 휴지통으로 옮길까요? 마켓에 올린 상품은 마켓에서도 내립니다.`, {
                        ok: '삭제',
                        cls: 'red-f'
                    })) return false;
                    const r = await ctx.run('delete', {
                        scope: 'both'
                    }, ids);
                    await afterMarket(r, r.needMarket, {
                        thenTrash: true
                    });
                }
            }
        ]
    });
}
const need = (p)=>{
    if (!p.set.size) throw new Error('상품을 먼저 선택하세요');
    return p.list();
};
async function afterMarket(r, ids, extra) {
    if (!ids?.length) return;
    const accounts = await needAccount();
    if (accounts) {
        const j = await post('/api/jobs', {
            type: 'remove',
            ids,
            accounts: accounts.map((a)=>({
                    id: a.id
                })),
            ...extra
        });
        toast(`마켓에서 내리는 중입니다 (${j.items}건)`);
    }
}
async function banDelete(ctx) {
    const ids = ctx.chosen();
    if (!await ask(`선택한 ${ids.length}개 중 금지키워드가 든 상품을 삭제합니다(마켓에 올린 것도 함께 내림).\n옵션명에만 걸린 상품은 그 옵션만 뺍니다. 진행할까요?`, {
        ok: '삭제',
        cls: 'red-f'
    })) return;
    const r = await ctx.run('banDelete', {}, ids);
    if (r.optionCut) toast(`옵션만 뺀 상품 ${r.optionCut}건`);
    await afterMarket(r, r.needMarket, {
        thenTrash: true
    });
}
async function dupRemove(ctx) {
    const ids = ctx.chosen(), { found } = await post('/api/products/bulk', {
        action: 'dupPreview',
        ids
    });
    if (!found.length) return toast('중복 상품이 없습니다');
    if (await ask(`중복 상품 ${found.length}개를 휴지통으로 옮깁니다. 잠긴 상품과 마켓에 올린 상품은 남기고, 나머지는 가장 먼저 담은 1개만 남깁니다.\n\n${found.slice(0, 8).map((f)=>'· ' + f.name).join('\n')}${found.length > 8 ? '\n…' : ''}`, {
        ok: '제거',
        cls: 'red-f'
    })) await ctx.run('dupRemove', {}, ids);
}
async function cheap(ctx) {
    const ids = ctx.chosen(), { found } = await post('/api/products/bulk', {
        action: 'cheapPreview',
        ids
    }), keep = {}, skip = new Set();
    if (!found.length) return toast('초저가 옵션이 있는 상품이 없습니다');
    modal({
        title: '초저가 옵션 제외 — 미리보기',
        width: 760,
        body: [
            h('p', `제외 예정 ${found.length}개 상품 · 옵션 ${found.reduce((n, f)=>n + f.options.length, 0)}개`),
            h('small', '가장 싼 옵션 묶음이 다음 가격의 1/3 이하이거나, 팔지 않는 옵션 문구가 있을 때 뺍니다. 옵션 2개 이하는 건드리지 않습니다.'),
            found.map((f)=>h('details.card', {
                    open: true
                }, h('summary', check(`${f.name} — 옵션 ${f.total} → ${f.total - f.options.length}개`, true, (v)=>{
                    if (v) skip.delete(f.id);
                    else skip.add(f.id);
                })), f.options.map((o)=>h('div.row', `${o.name} (${o.price})`, check('남기기', false, (v)=>{
                        keep[f.id] = (keep[f.id] ?? []).filter((x)=>x !== o.id).concat(v ? [
                            o.id
                        ] : []);
                    })))))
        ],
        actions: [
            {
                label: '닫기'
            },
            {
                label: '적용',
                cls: 'primary',
                run: ()=>{
                    const go = found.map((f)=>f.id).filter((id)=>!skip.has(id));
                    if (!go.length) throw new Error('적용할 상품이 없습니다');
                    return ctx.run('cheapApply', {
                        keep
                    }, go);
                }
            }
        ]
    });
}
function removeModal(ctx) {
    const ids = ctx.chosen(), locked = ctx.rows.filter((p)=>ids.includes(p.id) && p.locked).length;
    let scope = 'collected', ban = false;
    modal({
        title: '상품 삭제',
        body: [
            h('p', `선택한 ${ids.length}건을 어떻게 삭제할지 고르세요.`),
            locked > 0 && h('div.note.warn', `잠긴 상품 ${locked}개는 삭제되지 않습니다.`),
            radios('scope', [
                [
                    'market',
                    '마켓 상품만 삭제',
                    '마켓에서 내립니다. 상품관리 목록에는 남아 다시 올릴 수 있습니다.'
                ],
                [
                    'collected',
                    '수집상품만 삭제',
                    '목록에서 사라집니다. 마켓에 올린 상품은 그대로 둡니다.'
                ],
                [
                    'both',
                    '마켓 + 수집 모두 삭제',
                    '마켓에서 내리고 목록에서도 지웁니다.'
                ]
            ], scope, (v)=>{
                scope = v;
            }),
            h('div.note', '🗑 지운 상품은 휴지통에 7일간 보관됩니다.'),
            check('이 상품들을 수집금지상품으로 등록 (다시 수집되지 않게)', false, (v)=>{
                ban = v;
            })
        ],
        actions: [
            {
                label: '취소'
            },
            {
                label: '삭제',
                cls: 'red-f',
                disabled: locked === ids.length,
                run: async ()=>{
                    if (scope === 'market') return afterMarket(null, ids, {});
                    const r = await ctx.run('delete', {
                        scope: scope === 'both' ? 'both' : 'collected',
                        ban
                    }, ids);
                    await afterMarket(r, r.needMarket, {
                        thenTrash: true,
                        ban
                    });
                }
            }
        ]
    });
}
async function uploadModal(ctx) {
    const ids = ctx.chosen(), accounts = await needAccount(), on = new Map();
    if (!accounts) return;
    let mode = 'all', hidden = false;
    const list = h('div.col');
    const counts = ()=>{
        const l = accounts.filter((a)=>on.has(a.id));
        return l;
    };
    function draw() {
        fill(list, accounts.map((a)=>h('div.row.card', {
                style: 'margin:0;padding:10px'
            }, check(h('span.row', mk(a.market), a.label, a.status !== 'ok' && h('span.badge.y', '연결 확인 전')), on.has(a.id), (v)=>{
                if (v) on.set(a.id, undefined);
                else on.delete(a.id);
                draw();
            }), mode === 'split' && on.has(a.id) && h('label.right.row', '수량', h('input', {
                type: 'number',
                min: 0,
                value: on.get(a.id) ?? '',
                placeholder: '똑같이',
                style: 'width:90px',
                oninput: (e)=>{
                    on.set(a.id, e.target.value === '' ? undefined : Math.max(0, +e.target.value));
                }
            })))));
    }
    const share = (keep)=>{
        const l = counts(), fixed = keep ? l.filter((a)=>on.get(a.id) !== undefined) : [], open = l.filter((a)=>!fixed.includes(a)), left = Math.max(0, ids.length - fixed.reduce((n, a)=>n + on.get(a.id), 0));
        open.forEach((a, i)=>on.set(a.id, Math.floor(left / open.length) + (i < left % open.length ? 1 : 0)));
        draw();
    };
    const tools = h('div.row', {
        hidden: true
    }, btn('똑같이 나누기', ()=>share(false)), btn('빈 칸에 남은 수량 나누기', ()=>share(true)), h('small', `모두 ${ids.length}개 · 한 상품은 한 계정에만 올라갑니다(마켓이 달라도)`));
    draw();
    modal({
        title: '마켓 업로드',
        width: 640,
        body: [
            h('p', `선택한 ${ids.length}개를 올릴 계정을 고르세요.`),
            list,
            tools,
            radios('mode', [
                [
                    'all',
                    '고른 계정 모두에 올리기'
                ],
                [
                    'split',
                    '분배 전송',
                    '고른 계정에 겹치지 않게 나눠 올립니다. 계정마다 수량을 고칠 수 있고, 남는 상품은 올리지 않습니다.'
                ]
            ], mode, (v)=>{
                mode = v;
                tools.hidden = v !== 'split';
                draw();
            }),
            check('손님에게 안 보이게 올리기 (전시 중지 · 스마트스토어만)', false, (v)=>{
                hidden = v;
            }),
            h('div.note', '이미 올렸거나 올리는 중인 상품은 자동으로 빠집니다. 하루 한도를 넘으면 다음 날 이어서 올리고, 같은 이유로 3번 막히면 그 계정만 멈춥니다.')
        ],
        actions: [
            {
                label: '취소'
            },
            {
                label: '올리기',
                cls: 'primary',
                run: async ()=>{
                    const picked = counts();
                    if (!picked.length) throw new Error('마켓 계정을 고르세요');
                    if (mode === 'split' && picked.length < 2) throw new Error('분배 전송은 계정을 2개 이상 골라야 합니다');
                    const r = await post('/api/jobs', {
                        type: 'upload',
                        ids,
                        mode,
                        hidden,
                        accounts: picked.map((a)=>({
                                id: a.id,
                                count: mode === 'split' ? on.get(a.id) : undefined
                            }))
                    });
                    toast(`${r.items}건 올리기를 시작했습니다${r.unsure ? ` · 확인이 필요한 ${r.unsure}개는 뺐습니다(업로드 현황 → 자세히)` : ''}`);
                    jobStatus();
                }
            }
        ]
    });
}
async function syncModal(ctx) {
    const ids = ctx.chosen(), accounts = await needAccount();
    if (!accounts) return;
    let type = 'sync';
    const on = new Set(accounts.map((a)=>a.id));
    modal({
        title: '마켓 동기화',
        width: 620,
        body: [
            radios('sync', [
                [
                    'sync',
                    '가격·재고·상세 동기화',
                    '올린 상품을 고칩니다. 상품번호·리뷰는 그대로입니다(권장).'
                ],
                [
                    'replace',
                    '삭제 후 재등록',
                    '마켓에서 지우고 새 상품으로 다시 올립니다.'
                ]
            ], type, (v)=>{
                type = v;
            }),
            h('div.col', accounts.map((a)=>check(h('span.row', mk(a.market), a.label), true, (v)=>{
                    if (v) on.add(a.id);
                    else on.delete(a.id);
                }))),
            h('small', `선택한 ${ids.length}건 가운데 이미 올린 마켓에만 반영합니다. 잠긴 상품은 빠집니다.`)
        ],
        actions: [
            {
                label: '취소'
            },
            {
                label: '동기화',
                cls: 'primary',
                run: async ()=>{
                    if (type === 'replace' && !await ask('마켓에서 지우고 다시 올립니다. 리뷰와 상품번호가 사라집니다. 진행할까요?', {
                        ok: '재등록',
                        cls: 'red-f'
                    })) return false;
                    const r = await post('/api/jobs', {
                        type,
                        ids,
                        accounts: [
                            ...on
                        ].map((id)=>({
                                id
                            }))
                    });
                    toast(`${r.items}건을 시작했습니다`);
                    jobStatus();
                }
            }
        ]
    });
}
async function translateNames(ctx) {
    const ids = ctx.chosen();
    if (await ask(`선택한 ${ids.length}개의 상품명과 옵션명을 원본에서 한국어로 다시 옮깁니다.\n내 OpenAI 키의 사용료가 듭니다.`, {
        ok: '시작'
    })) await each(ctx, 'AI 상품명·옵션 번역', ids, (id)=>post(`/api/products/${id}/ai/translate`));
}
async function cutoutAll(ctx) {
    const ids = ctx.chosen();
    if (await ask(`선택한 ${ids.length}개 상품의 대표이미지 배경을 하얗게 지웁니다. 단색 배경에서 잘 됩니다.`, {
        ok: '시작'
    })) await each(ctx, '대표이미지 누끼', ids, async (id)=>{
        const p = await get(`/api/products/${id}`);
        if (!p.images[0]) throw new Error('사진이 없습니다');
        await patch(`/api/products/${id}`, {
            images: [
                await cutout(p.images[0]),
                ...p.images.slice(1)
            ]
        });
    });
}
function reviewMode(ctx) {
    const list = ctx.rows;
    if (!list.length) throw new Error('볼 상품이 없습니다');
    let i = 0;
    const box = h('div.col');
    const act = async (action, params)=>{
        const p = list[i];
        await post('/api/products/bulk', {
            action,
            ids: [
                p.id
            ],
            params
        });
        step(1);
    }, step = (n)=>{
        if (i + n >= list.length) return toast('마지막 상품입니다');
        i = Math.max(0, i + n);
        draw();
    };
    const draw = ()=>{
        const p = list[i];
        fill(box, h('div.row', h('b', `${i + 1} / ${list.length}`), h('span', p.name), h('a', {
            href: p.url,
            target: '_blank',
            rel: 'noopener noreferrer'
        }, '원본 열기')), h('div.imgs', p.images.slice(0, 5).map((s)=>h('img', {
                src: s,
                alt: '',
                referrerpolicy: 'no-referrer',
                style: 'height:220px;border-radius:8px'
            }))), h('p', `원가 ${won(p.cost)} · 쿠팡 판매가 ${won(p.prices?.coupang.salePrice)} · 옵션 ${p.options.filter((o)=>!o.excluded).length}개 · ${p.category || '카테고리 없음'}`), h('div.row', btn('← 이전', ()=>step(-1)), btn('검수 완료 (A)', ()=>act('review'), 'green'), btn('건너뛰기 →', ()=>step(1)), btn('삭제 (D)', ()=>act('delete', {
                scope: 'collected'
            }), 'red', {
            disabled: p.locked
        })));
    };
    const keys = (e)=>{
        const f = {
            ArrowLeft: ()=>step(-1),
            ArrowRight: ()=>step(1),
            a: ()=>act('review'),
            d: ()=>!list[i].locked && act('delete', {
                    scope: 'collected'
                })
        }[e.key];
        if (f) {
            e.preventDefault();
            Promise.resolve(f()).catch((x)=>toast(x.message, true));
        }
    };
    addEventListener('keydown', keys);
    draw();
    modal({
        title: '검수 모드',
        width: 1000,
        body: box,
        onclose: ()=>{
            removeEventListener('keydown', keys);
            ctx.refresh().catch((e)=>toast(e.message, true));
        }
    });
}
async function trash(refresh) {
    const box = h('div.col', loading());
    let q = '', batch = '';
    async function draw() {
        const all = await get('/api/trash'), batches = [
            ...new Set(all.map((t)=>t.deletedAt.slice(0, 16)))
        ], rows = all.filter((t)=>(!batch || t.deletedAt.startsWith(batch)) && (!q || [
                t.name,
                t.code,
                t.sourceId,
                ...Object.values(t.markets ?? {}).flat().map((e)=>String(e.marketProductId ?? ''))
            ].some((x)=>x.toLowerCase().includes(q.toLowerCase())))), p = picker(rows.map((r)=>r.id));
        const back = async (ids)=>{
            if (!ids.length) throw new Error('되돌릴 상품을 고르세요');
            const r = await post('/api/trash/restore', {
                ids
            });
            toast(`✓ ${r.changed}개를 되돌렸습니다`);
            await draw();
            await refresh();
        }, purge = async (ids)=>{
            if (ids !== 'all' && !ids.length) throw new Error('지울 상품을 고르세요');
            if (await ask('완전히 지웁니다. 되돌릴 수 없습니다. 진행할까요?', {
                ok: '영구 삭제',
                cls: 'red-f'
            })) {
                await post('/api/trash/purge', {
                    ids
                });
                await draw();
            }
        };
        fill(box, h('p.muted', '지운 상품은 7일 동안 보관되고, 그 뒤 자동으로 완전히 지워집니다. 되돌리면 가격·편집 내용이 그대로 돌아옵니다. 마켓에서 내린 상품은 다시 올려야 합니다.'), h('div.row', h('input.grow', {
            value: q,
            placeholder: '상품명 · 상품코드 · 원본ID (Enter)',
            'aria-label': '휴지통 검색',
            onchange: (e)=>{
                q = e.target.value;
                draw().catch((x)=>toast(x.message, true));
            }
        }), select([
            [
                '',
                '삭제 시각: 전체'
            ],
            ...batches.map((b)=>[
                    b,
                    time(b + ':00Z')
                ])
        ], batch, (v)=>{
            batch = v;
            draw().catch((x)=>toast(x.message, true));
        }, {
            'aria-label': '삭제 시각'
        }), btn('↩ 선택 복원', ()=>back(p.list())), btn('↩ 전체 복원', ()=>back(rows.map((r)=>r.id)), '', {
            disabled: !rows.length
        }), btn('선택 영구 삭제', ()=>purge(p.list()), 'red'), btn('휴지통 비우기', ()=>purge('all'), 'red', {
            disabled: !all.length
        })), rows.length ? table([
            h('th', p.all),
            '이미지',
            '상품명',
            '상품코드',
            '소싱처',
            '삭제일시',
            '자동 삭제'
        ], rows.map((t)=>p.row(h('tr', h('td', p.box(t.id)), h('td', h('img.thumb.s', {
                src: t.images[0],
                alt: '',
                referrerpolicy: 'no-referrer'
            })), h('td.l', t.name), h('td', t.code), h('td', SRC[t.source]?.[2]), h('td', time(t.deletedAt)), h('td', `D-${Math.max(0, Math.ceil(7 - (Date.now() - Date.parse(t.deletedAt)) / 864e5))}`)), t.id))) : h('div.empty', '휴지통이 비어 있습니다'));
    }
    modal({
        title: '🗑 휴지통',
        width: 1000,
        body: box
    });
    await draw();
}
async function exportList(q, ids) {
    const all = [], picked = new Set(ids);
    let total = 0;
    do {
        const r = await get('/api/products' + qs({
            ...q,
            page: all.length / 1000 + 1,
            size: 1000
        }));
        all.push(...r.rows);
        total = r.rows.length === 1000 ? r.total : all.length;
    }while (all.length < total)
    const rows = picked.size ? all.filter((p)=>picked.has(p.id)) : all;
    if (!rows.length) throw new Error('내보낼 상품이 없습니다');
    await saveExcel(`상품목록_${day(Date.now())}`, [
        [
            '상품코드',
            '수집마켓',
            '원본ID',
            '원본주소',
            '상품명',
            '원문상품명',
            '카테고리',
            '수집그룹',
            '원가',
            '배송비',
            ...MARKETS.map((m)=>`${mkName(m)} 판매가`),
            '재고',
            '옵션수',
            '검수',
            '잠금',
            '상태',
            '메모',
            '수집일'
        ],
        ...rows.map((p)=>[
                p.code,
                SRC[p.source]?.[2],
                p.sourceId,
                p.url,
                p.name,
                p.nameOriginal,
                p.category,
                p.groupName,
                p.cost,
                p.ship,
                ...MARKETS.map((m)=>p.prices?.[m].salePrice ?? ''),
                p.stock,
                p.options.filter((o)=>!o.excluded).length,
                p.reviewed ? '완료' : '',
                p.locked ? '잠김' : '',
                Object.values(p.markets).some((l)=>l.length) ? '등록됨' : '미등록',
                p.memo,
                time(p.collectedAt)
            ])
    ]);
}
