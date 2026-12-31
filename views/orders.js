import { h, fill, btn, get, post, patch, put, qs, toast, modal, ask, select, field, check, seg, head, tabs, empty, picker, inline, won, num, time, day, ago, mk, MK, mkName, table, radios, saveExcel, readExcel } from '../ui.js';
import { marginCalculator, resultModal } from '../parts.js';
import { COURIERS } from '../couriers.js';
import { me } from '../session.js';
const TABS = [
    [
        'new',
        '신규주문'
    ],
    [
        'ready',
        '배송준비'
    ],
    [
        'shipping',
        '배송중'
    ],
    [
        'delivered',
        '배송완료'
    ],
    [
        'confirmed',
        '구매확정'
    ],
    [
        'claim',
        '취소/반품/교환'
    ],
    [
        'all',
        '전체'
    ]
];
const COLLECT = {
    new: '신규·발송대기',
    ready: '신규·발송대기',
    shipping: '배송중·배송완료',
    delivered: '배송중·배송완료',
    confirmed: '배송완료·구매확정',
    claim: '취소·반품·교환',
    all: '전체'
};
const STATUS = {
    new: '신규주문',
    ready: '배송준비',
    shipping: '배송중',
    delivered: '배송완료',
    confirmed: '구매확정',
    cancel: '취소',
    return: '반품',
    exchange: '교환'
};
const WORK = [
    '미진행',
    '주문',
    '대기중',
    '진행중',
    '완료됨',
    '지연됨',
    '클레임'
], SOURCES = [
    '타오바오',
    '아마존',
    '알리익스프레스',
    '1688'
], CURRENCY = [
    'CNY',
    'USD',
    'JPY',
    'KRW'
];
const COLORS = [
    [
        '#fef3c7',
        '주황(기본)'
    ],
    [
        '#fef9c3',
        '노랑'
    ],
    [
        '#dcfce7',
        '초록'
    ],
    [
        '#e0f2fe',
        '하늘'
    ],
    [
        '#ede9fe',
        '보라'
    ],
    [
        '#fce7f3',
        '분홍'
    ]
];
const CLAIM = [
    [
        'approveCancel',
        '취소 승인',
        'cancel'
    ],
    [
        'rejectCancel',
        '취소 거부',
        'cancel'
    ],
    [
        'approveReturn',
        '반품 승인',
        'return'
    ],
    [
        'rejectReturn',
        '반품 거부',
        'return'
    ],
    [
        'holdReturn',
        '반품 보류',
        'return'
    ],
    [
        'releaseReturn',
        '보류 해제',
        'return'
    ],
    [
        'toExchange',
        '교환으로 변경',
        'return'
    ],
    [
        'collectExchange',
        '교환 수거완료',
        'exchange'
    ],
    [
        'reshipExchange',
        '교환 재배송',
        'exchange'
    ],
    [
        'rejectExchange',
        '교환 거부',
        'exchange'
    ],
    [
        'holdExchange',
        '교환 보류',
        'exchange'
    ],
    [
        'releaseExchange',
        '교환 보류 해제',
        'exchange'
    ]
];
const state = {
    from: ago(7),
    to: day(Date.now()),
    q: '',
    step: '',
    editTracking: false
};
const edit = (k, show = (v)=>v || '—', kind)=>(o, c)=>inline(show(o[k]), o[k] ?? '', (v)=>c.save(o, {
                [k]: kind === 'num' && v !== '' ? Number(v) : v
            })), pickBox = (k, list)=>(o, c)=>select([
            [
                '',
                '선택'
            ],
            ...list.map((x)=>[
                    x,
                    x
                ])
        ], o[k], (v)=>c.save(o, {
                [k]: v
            }).catch((e)=>toast(e.message, true)), {
            'aria-label': k
        });
const guessed = (o, v)=>o.guess ? h('span', {
        title: '마켓이 수수료를 알려 주지 않아 기본 수수료율로 어림한 값입니다'
    }, `약 ${won(v)}`) : won(v);
const T = (f)=>(o, c)=>f(o, c) || '—', col = (id, label, show, value = show)=>({
        id,
        label,
        show,
        value
    });
const editable = (k, ok)=>(o, c)=>ok(o, c) ? edit(k)(o, c) : o[k] || '—', canShip = (o, c)=>[
        'new',
        'ready'
    ].includes(o.status) || c.editTracking;
const COLS = [
    col('cs', 'CS상태', (o)=>o.claimStatus ? h('span.badge', {
            class: o.claimStatus === 'done' ? '' : 'r'
        }, `${STATUS[o.status]} ${o.claimStatus === 'done' ? '완료' : '요청'}`) : '—', (o)=>o.claimStatus ?? ''),
    col('workStatus', '진행상태', pickBox('workStatus', WORK), (o)=>o.workStatus),
    col('csMemo', 'CS메모', (o, c)=>btn((o.csMemo ?? []).filter(Boolean).join(' / ') || '＋', ()=>memoModal(o, c), 'link'), (o)=>(o.csMemo ?? []).join(' / ')),
    col('deliveryMemo', '배송메모', T((o)=>o.memo)),
    col('paidAt', '결제완료일', (o)=>time(o.paidAt)),
    col('orderStatus', '주문상태', (o)=>h('span.badge.b', STATUS[o.status]), (o)=>STATUS[o.status]),
    col('orderNo', '주문번호', (o)=>o.marketOrderId),
    col('code', '주문관리코드', (o)=>o.id.slice(0, 8)),
    col('productNo', '상품번호', T((o)=>o.marketProductId)),
    col('productUrl', '상품URL', (o)=>o.productUrl ? h('a', {
            href: o.productUrl,
            target: '_blank',
            rel: 'noopener noreferrer'
        }, '원본 열기') : '—', (o)=>o.productUrl),
    col('market', '마켓', (o)=>mk(o.site ?? o.market), (o)=>mkName(o.site ?? o.market)),
    col('marketLabel', '마켓표시명', (o)=>o.accountLabel),
    col('marketName', '마켓명', (o)=>mkName(o.site ?? o.market)),
    col('recipient', '수취인', T((o)=>o.recipient?.name)),
    col('buyer', '구매자', T((o)=>o.buyer?.name)),
    col('recipientPhone', '수취인 전화번호', T((o)=>o.recipient?.phone)),
    col('buyerPhone', '구매자 전화번호', T((o)=>o.buyer?.phone)),
    col('product', '상품명', (o)=>h('span', {
            style: 'white-space:normal;display:block;min-width:220px;text-align:left'
        }, o.productName), (o)=>o.productName),
    col('option', '옵션', T((o)=>o.optionName)),
    col('qty', '수량', (o)=>h('b', o.qty), (o)=>o.qty),
    col('total', '결제금액', (o)=>won(o.total), (o)=>o.total),
    col('settlement', '정산예정금액', (o)=>guessed(o, o.settle), (o)=>o.settle),
    col('extraShip', '추가배송비', (o)=>won(o.shippingFee), (o)=>o.shippingFee),
    col('commission', '마켓수수료', (o)=>guessed(o, o.commission), (o)=>o.commission),
    col('commissionPct', '수수료율', (o)=>o.commissionPct === null ? '—' : `${o.commissionPct}%`, (o)=>o.commissionPct),
    col('discountSeller', '판매자할인', (o)=>won(o.discountSeller), (o)=>o.discountSeller),
    col('discountMarket', '마켓할인', (o)=>won(o.discountMarket), (o)=>o.discountMarket),
    col('courier', '택배사', (o, c)=>canShip(o, c) ? pickBox('courier', COURIERS)(o, c) : o.courier || '—', (o)=>o.courier),
    col('tracking', '송장번호', editable('tracking', canShip), (o)=>o.tracking),
    col('sendDueDate', '발송기한', (o)=>time(o.dueAt)),
    col('sellerProductCode', '상품코드', T((o)=>o.sellerCode)),
    col('productImage', '옵션이미지', (o)=>o.image ? h('img.thumb.s', {
            src: o.image,
            alt: '',
            referrerpolicy: 'no-referrer',
            loading: 'lazy'
        }) : '—', (o)=>o.image),
    col('address', '주소', (o)=>h('span', {
            style: 'white-space:normal;display:block;min-width:200px;text-align:left'
        }, o.recipient?.address ?? '—'), (o)=>o.recipient?.address),
    col('postalCode', '우편번호', T((o)=>o.recipient?.zip)),
    col('customsMatch', '통관조회', (o)=>o.customsMatch ? h('span.badge', {
            class: o.customsMatch === '일치' ? 'g' : 'r'
        }, o.customsMatch) : '—', (o)=>o.customsMatch),
    col('trackingStatus', '국내택배조회', (o)=>o.tracking ? h('a', {
            href: `https://search.naver.com/search.naver?query=${encodeURIComponent(`${o.courier ?? ''} ${o.tracking}`)}`,
            target: '_blank',
            rel: 'noopener noreferrer'
        }, '조회') : '—', ()=>''),
    col('productOrderId', '마켓주문상품번호', (o)=>o.marketItemId),
    col('piSource', '구매처', (o, c)=>pickBox('piSource', c.sources)(o, c), (o)=>o.piSource),
    col('piDate', '구매일자', edit('piDate'), (o)=>o.piDate),
    col('piOrderNo', '오더넘버', edit('piOrderNo'), (o)=>o.piOrderNo),
    col('piPriceActual', '구매가격(실제)', edit('piPriceActual', (v)=>v === undefined || v === '' || v === null ? '—' : num(v), 'num'), (o)=>o.piPriceActual),
    col('piCurrency', '통화', pickBox('piCurrency', CURRENCY), (o)=>o.piCurrency),
    col('piExchangeRate', '환율', edit('piExchangeRate', undefined, 'num'), (o)=>o.piExchangeRate),
    col('piPriceKrw', '구매가격(원화)', (o)=>won(o.piPriceKrw), (o)=>o.piPriceKrw),
    col('piShippingCost', '운송비(₩)', edit('piShippingCost', undefined, 'num'), (o)=>o.piShippingCost),
    col('piOtherCost', '기타금액(₩)', edit('piOtherCost', undefined, 'num'), (o)=>o.piOtherCost),
    col('piMargin', '마진', (o)=>h('b', {
            style: o.piMargin < 0 ? 'color:#dc2626' : ''
        }, won(o.piMargin)), (o)=>o.piMargin),
    col('piSourcingTracking', '소싱송장', edit('piSourcingTracking'), (o)=>o.piSourcingTracking),
    col('customsCode', '개인통관부호(P)', edit('customsCode'), (o)=>o.customsCode),
    col('customsOnce', '일회용 통관부호(O)', edit('customsOnce'), (o)=>o.customsOnce),
    col('customsAuth', '통관 인증번호(6자리)', edit('customsAuth'), (o)=>o.customsAuth),
    col('itemId', '마켓아이디', T((o)=>o.accountId.slice(0, 8)))
];
const BY = new Map(COLS.map((c)=>[
        c.id,
        c
    ]));
export async function orders(page, first = 'new') {
    let tab = first;
    const top = h('div'), body = h('div');
    let setting = await get('/api/settings/orderView'), leave = null;
    setting = {
        memoSlots: [
            '메모'
        ],
        sources: SOURCES,
        multi: {
            on: true,
            color: COLORS[0][0]
        },
        columns: {},
        ...setting
    };
    const env = {
        get setting () {
            return setting;
        },
        async saveSetting (c) {
            setting = {
                ...setting,
                ...c
            };
            await put('/api/settings/orderView', setting);
        },
        counts: (n)=>{
            drawTop(n);
        },
        reload: ()=>open(tab)
    };
    function drawTop(counts = {}) {
        fill(top, tabs([
            ...TABS.map(([k, l])=>[
                    k,
                    l,
                    counts[k] ?? 0
                ]),
            [
                'qna',
                '고객문의 미답변',
                counts.qna ?? 0
            ],
            [
                'setting',
                '사용자 설정'
            ]
        ], tab, (k)=>{
            history.replaceState(null, '', `#orders/${k}`);
            open(k).catch((e)=>toast(e.message, true));
        }));
    }
    async function open(k) {
        tab = k;
        leave?.();
        leave = null;
        fill(body);
        await (({
            qna: inquiries,
            setting: userSetting
        })[k] ?? orderList)(body, k, env);
    }
    page.append(head('주문/CS 관리', '여러 마켓의 주문을 한곳에서 처리합니다. 발주확인 · 송장등록 · 일괄 처리.', btn('🧮 마진 계산기', marginCalculator), btn('환율', ratesModal, '', {
        ic: 'coin'
    })), top, body);
    drawTop();
    await open(tab);
}
async function orderList(box, tab, env) {
    const list = h('div'), info = h('b', '0건 선택 / 0건'), claims = h('div.row'), range = h('div.row');
    let rows = [], pick = picker([]), bulk = {
        courier: '',
        tracking: '',
        work: '',
        source: ''
    };
    const chosen = ()=>{
        const l = rows.filter((o)=>pick.set.has(o.id));
        if (!l.length) throw new Error('주문을 먼저 선택하세요');
        return l;
    }, ids = ()=>chosen().map((o)=>o.id), columns = ()=>{
        const c = env.setting.columns[tab] ?? {};
        const order = [
            ...(c.order ?? []).filter((k)=>BY.has(k)),
            ...COLS.map((x)=>x.id).filter((k)=>!(c.order ?? []).includes(k))
        ];
        return order.filter((k)=>!(c.hidden ?? []).includes(k)).map((k)=>BY.get(k));
    };
    const ctx = {
        get sources () {
            return env.setting.sources;
        },
        get editTracking () {
            return state.editTracking;
        },
        slots: env.setting.memoSlots,
        async save (o, c) {
            await patch(`/api/orders/${o.id}`, c);
            await load();
        }
    };
    async function load() {
        const [r, inq] = await Promise.all([
            get('/api/orders' + qs({
                tab,
                from: state.from,
                to: state.to,
                q: state.q,
                claimStep: tab === 'claim' ? state.step : ''
            })),
            get('/api/inquiries')
        ]);
        rows = r.rows;
        env.counts({
            ...r.counts,
            qna: inq.filter((i)=>!i.answered).length
        });
        const keep = pick.list();
        pick = picker(rows.map((o)=>o.id), (s)=>{
            info.textContent = `${s.size}건 선택 / ${num(rows.length)}건`;
        });
        const cols = columns();
        fill(list, rows.length ? table([
            h('th', pick.all),
            'No',
            ...cols.map((c)=>c.label)
        ], rows.map((o, i)=>pick.row(h('tr', {
                class: o.multi && env.setting.multi.on ? 'multi' : '',
                style: `--multi:${env.setting.multi.color}`
            }, h('td', pick.box(o.id)), h('td', i + 1), cols.map((c)=>h('td', c.show(o, ctx)))), o.id)), 'plain') : empty('down', '이 조건의 주문이 없습니다', '주문은 [주문수집]을 눌러야 마켓에서 가져옵니다.', btn('주문수집', collect, 'primary', {
            ic: 'down'
        })));
        pick.pick(keep.filter((k)=>rows.some((o)=>o.id === k)));
    }
    async function collect() {
        const { results } = await post('/api/orders/collect', {
            tab,
            from: state.from,
            to: state.to
        });
        await load();
        resultModal('주문수집 결과', results);
    }
    const act = (action, title, params, text)=>async ()=>{
            const l = ids();
            if (!await ask(`선택한 ${l.length}건을 마켓에 '${title}' 처리합니다.${text ? '\n' + text : ''}\n마켓에 바로 반영됩니다. 진행할까요?`, {
                ok: title
            })) return;
            const { results } = await post('/api/orders/act', {
                action,
                ids: l,
                params
            });
            pick.pick([]);
            await load();
            resultModal(`${title} 결과`, results);
        };
    const withReason = (action, title)=>async ()=>{
            const l = ids(), r = h('input', {
                value: action === 'cancel' ? '품절' : '',
                placeholder: '마켓에 보낼 사유',
                maxlength: 100
            });
            modal({
                title,
                body: [
                    h('div.note.warn', `선택한 ${l.length}건에 대해 마켓에 바로 반영됩니다. 되돌릴 수 없습니다.`),
                    field('사유', r)
                ],
                actions: [
                    {
                        label: '취소'
                    },
                    {
                        label: title,
                        cls: 'red-f',
                        run: async ()=>{
                            if (!r.value.trim()) throw new Error('사유를 넣으세요');
                            const { results } = await post('/api/orders/act', {
                                action,
                                ids: l,
                                params: {
                                    reason: r.value.trim()
                                }
                            });
                            pick.pick([]);
                            await load();
                            resultModal(`${title} 결과`, results);
                        }
                    }
                ]
            });
        };
    const mass = async (changes, text)=>{
        await post('/api/orders/bulk-edit', {
            ids: ids(),
            changes
        });
        toast(text ?? '✓ 바꿨습니다');
        await load();
    }, date = (k, label)=>h('input', {
            type: 'date',
            value: state[k],
            'aria-label': label,
            onchange: (e)=>{
                state[k] = e.target.value;
                load().catch((x)=>toast(x.message, true));
            }
        });
    const drawRange = ()=>fill(range, h('span.lab', '조회기간'), [
            [
                7,
                '1주일'
            ],
            [
                14,
                '2주일'
            ],
            [
                30,
                '1개월'
            ],
            [
                90,
                '3개월'
            ]
        ].map(([n, l])=>btn(l, async ()=>{
                state.from = ago(n);
                state.to = day(Date.now());
                drawRange();
                await load();
            }, state.from === ago(n) && state.to === day(Date.now()) ? 'on' : '')), date('from', '시작'), '~', date('to', '끝'), btn(`주문수집 (${COLLECT[tab]})`, collect, '', {
            ic: 'sync',
            title: '이 탭 범위의 주문만 마켓에서 가져옵니다'
        }));
    drawRange();
    const withInvoice = (action, title)=>async ()=>{
            const l = ids(), c = select([
                [
                    '',
                    '택배사 선택'
                ],
                ...COURIERS.map((x)=>[
                        x,
                        x
                    ])
            ], '', ()=>{}, {
                'aria-label': '택배사'
            }), t = h('input', {
                placeholder: '송장번호',
                maxlength: 40
            });
            if (l.length > 1) throw new Error('송장번호가 필요한 처리라 한 건씩 해 주세요');
            modal({
                title,
                body: [
                    h('div.note.warn', action === 'rejectCancel' ? '이미 발송한 주문으로 처리해 취소를 거부합니다. 되돌릴 수 없습니다.' : '교환 상품을 다시 보낸 것으로 마켓에 바로 반영됩니다. 되돌릴 수 없습니다.'),
                    field('택배사', c),
                    field('송장번호', t)
                ],
                actions: [
                    {
                        label: '취소'
                    },
                    {
                        label: title,
                        cls: 'red-f',
                        run: async ()=>{
                            if (!c.value || !t.value.trim()) throw new Error('택배사와 송장번호를 넣으세요');
                            const { results } = await post('/api/orders/act', {
                                action,
                                ids: l,
                                params: {
                                    courier: c.value,
                                    tracking: t.value.trim()
                                }
                            });
                            pick.pick([]);
                            await load();
                            resultModal(`${title} 결과`, results);
                        }
                    }
                ]
            });
        };
    const early = [
        'new',
        'ready',
        'all'
    ].includes(tab), late = [
        'shipping',
        'delivered'
    ].includes(tab);
    if (tab === 'claim') fill(claims, h('span.lab', '단계'), seg([
        [
            '',
            '전체'
        ],
        [
            'open',
            '진행중'
        ],
        [
            'done',
            '완료'
        ]
    ], state.step, (v)=>{
        state.step = v;
        load().catch((e)=>toast(e.message, true));
    }), CLAIM.map(([a, l])=>btn(l, [
            'rejectCancel',
            'reshipExchange'
        ].includes(a) ? withInvoice(a, l) : /reject|hold/.test(a) ? withReason(a, l) : act(a, l))));
    const q = h('textarea', {
        value: state.q,
        rows: 1,
        style: 'min-height:36px',
        placeholder: '검색어 입력 — 주문번호·상품명·수취인·연락처·주소·메모·송장 등 · 줄바꿈/쉼표로 여러 개',
        'aria-label': '주문 검색',
        onkeydown: (e)=>{
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                find().catch((x)=>toast(x.message, true));
            }
        }
    }), find = async ()=>{
        state.q = q.value;
        await load();
    };
    const toggle = btn(`송장 수정하기 ${state.editTracking ? 'ON' : 'OFF'}`, async ()=>{
        state.editTracking = !state.editTracking;
        toggle.textContent = `송장 수정하기 ${state.editTracking ? 'ON' : 'OFF'}`;
        toggle.classList.toggle('on', state.editTracking);
        await load();
    }, state.editTracking ? 'on' : '');
    const collectSourcing = async ()=>{
        const { results } = await post('/api/orders/sourcing', {
            ids: ids()
        });
        await load();
        resultModal('소싱처 송장수집 결과', results);
    };
    const fromSourcing = async ()=>{
        const l = chosen().filter((o)=>o.piSourcingTracking);
        if (!l.length) throw new Error('소싱송장을 적은 주문이 없습니다');
        for (const o of l)await patch(`/api/orders/${o.id}`, {
            tracking: o.piSourcingTracking,
            ...bulk.courier ? {
                courier: bulk.courier
            } : {}
        });
        toast(`✓ ${l.length}건에 소싱송장을 넣었습니다`);
        await load();
    };
    const fromFile = async ()=>{
        const r = await readExcel();
        if (!r) return;
        const [hd, ...data] = r, at = (re)=>hd.findIndex((x)=>re.test(String(x))), k = at(/주문.*번호/), t = at(/송장|운송장/), c = at(/택배/);
        if (k < 0 || t < 0) throw new Error('엑셀 첫 줄에 "주문번호"와 "송장번호" 칸이 있어야 합니다');
        let n = 0;
        for (const x of data)for (const o of rows.filter((y)=>[
                y.marketOrderId,
                y.marketItemId
            ].includes(String(x[k])) && x[t])){
            await patch(`/api/orders/${o.id}`, {
                tracking: String(x[t]).replace(/[\s-]/g, ''),
                ...c >= 0 && x[c] ? {
                    courier: String(x[c])
                } : {}
            });
            n++;
        }
        toast(`✓ ${n}건에 송장을 넣었습니다`, !n);
        await load();
    };
    fill(box, h('div.card.col', range, h('div.row', [
        'new',
        'all'
    ].includes(tab) && btn('발주확인', act('confirm', '발주확인'), 'primary', {
        ic: 'check'
    }), early && btn('발송처리', act('ship', '발송처리', {}, '택배사와 송장번호가 있는 주문만 처리됩니다.'), '', {
        ic: 'truck'
    }), early && btn('판매자 직접취소', withReason('cancel', '판매자 직접취소'), 'red'), late && btn('판매자반품', withReason('sellerReturn', '판매자반품'), 'red'), late && btn('구매확정 요청', act('requestConfirm', '구매확정 요청')), (tab === 'ready' || tab === 'shipping') && btn('배대지 신청서', ()=>forwarderSheet(chosen())), btn('메시지 발송', ()=>messageModal(ids())), h('span.right.row', info, btn('컬럼설정', ()=>columnModal(tab, env, load), '', {
        ic: 'gear'
    }), btn('주문설정', ()=>settingModal(env, load), '', {
        ic: 'gear'
    }), btn('엑셀 내보내기', ()=>exportModal(rows, pick, columns()), '', {
        ic: 'down'
    }))), claims, h('div.row', h('div.grow', q), btn('검색', find, '', {
        ic: 'search'
    })), h('div.row', {
        style: 'background:#fffbeb;border-radius:8px;padding:8px'
    }, h('span.lab', '일괄 적용'), select([
        [
            '',
            '택배사 변경 안 함'
        ],
        ...COURIERS.map((c)=>[
                c,
                c
            ])
    ], '', (v)=>{
        bulk.courier = v;
    }, {
        'aria-label': '일괄 택배사'
    }), h('input', {
        placeholder: '운송장번호(비우면 그대로)',
        'aria-label': '일괄 운송장번호',
        oninput: (e)=>{
            bulk.tracking = e.target.value.replace(/[\s-]/g, '');
        }
    }), btn('송장칸에 넣기', ()=>{
        const c = {
            ...bulk.courier ? {
                courier: bulk.courier
            } : {},
            ...bulk.tracking ? {
                tracking: bulk.tracking
            } : {}
        };
        if (!Object.keys(c).length) throw new Error('택배사나 송장번호를 넣으세요');
        return mass(c);
    }), me.sourcing && btn('소싱처 송장수집', collectSourcing), btn('소싱송장 적용', fromSourcing), btn('배대지 송장 불러오기 (엑셀)', fromFile), toggle, late && btn('고친 송장 마켓에 보내기', act('updateTracking', '송장 수정')), h('i.sep'), h('span.lab', '진행상태'), select([
        [
            '',
            '선택'
        ],
        ...WORK.map((w)=>[
                w,
                w
            ])
    ], '', (v)=>{
        bulk.work = v;
    }, {
        'aria-label': '일괄 진행상태'
    }), btn('변경', ()=>{
        if (!bulk.work) throw new Error('진행상태를 고르세요');
        return mass({
            workStatus: bulk.work
        });
    }), h('span.lab', '구매처'), select([
        [
            '',
            '선택'
        ],
        ...env.setting.sources.map((w)=>[
                w,
                w
            ])
    ], '', (v)=>{
        bulk.source = v;
    }, {
        'aria-label': '일괄 구매처'
    }), btn('변경', ()=>{
        if (!bulk.source) throw new Error('구매처를 고르세요');
        return mass({
            piSource: bulk.source
        });
    }), btn('통관부호 일괄조회', async ()=>{
        const { results } = await post('/api/orders/customs', {
            ids: ids()
        });
        await load();
        toast(`일치 ${results.filter((r)=>r.ok).length} · 불일치 ${results.filter((r)=>!r.ok).length}`);
    }, 'navy', {
        ic: 'shield'
    }))), list);
    await load();
}
function memoModal(o, c) {
    const v = c.slots.map((_, i)=>o.csMemo?.[i] ?? '');
    modal({
        title: `CS메모 · ${o.marketOrderId}`,
        body: c.slots.map((l, i)=>field(l, h('textarea', {
                value: v[i],
                style: 'min-height:56px',
                oninput: (e)=>{
                    v[i] = e.target.value;
                }
            }))),
        actions: [
            {
                label: '취소'
            },
            {
                label: '저장',
                cls: 'primary',
                run: ()=>c.save(o, {
                        csMemo: v
                    })
            }
        ]
    });
}
function columnModal(tab, env, done) {
    const saved = env.setting.columns[tab] ?? {}, order = [
        ...(saved.order ?? []).filter((k)=>BY.has(k)),
        ...COLS.map((c)=>c.id).filter((k)=>!(saved.order ?? []).includes(k))
    ], hidden = new Set(saved.hidden ?? []), box = h('div.col');
    let from = null;
    const save = async ()=>{
        await env.saveSetting({
            columns: {
                ...env.setting.columns,
                [tab]: {
                    order,
                    hidden: [
                        ...hidden
                    ]
                }
            }
        });
        draw();
        await done();
    }, move = (i, j)=>{
        if (j < 0 || j >= order.length) return;
        const [x] = order.splice(i, 1);
        order.splice(j, 0, x);
        return save();
    };
    function draw() {
        fill(box, h('b', `표시 ${order.length - hidden.size} / ${order.length}`), order.map((k, i)=>h('div.row', {
                draggable: 'true',
                style: 'border:1px solid var(--line);border-radius:8px;padding:4px 10px',
                ondragstart: ()=>{
                    from = i;
                },
                ondragover: (e)=>e.preventDefault(),
                ondrop: ()=>Promise.resolve(move(from, i)).catch((e)=>toast(e.message, true))
            }, '⠿', check(BY.get(k).label, !hidden.has(k), (v)=>{
                if (v) hidden.delete(k);
                else hidden.add(k);
                save().catch((e)=>toast(e.message, true));
            }), h('span.right.row', btn('▲', ()=>move(i, i - 1), '', {
                'aria-label': '위로'
            }), btn('▼', ()=>move(i, i + 1), '', {
                'aria-label': '아래로'
            })))));
    }
    draw();
    modal({
        title: '컬럼 설정',
        body: [
            h('p.muted', '체크로 표시/숨김, 끌거나 ▲▼로 순서를 바꿉니다. 바꾸면 바로 저장됩니다.'),
            h('div.row', btn('모두 켜기', ()=>{
                hidden.clear();
                return save();
            }), btn('모두 끄기', ()=>{
                order.slice(1).forEach((k)=>hidden.add(k));
                return save();
            }), btn('기본값', ()=>{
                hidden.clear();
                order.splice(0, order.length, ...COLS.map((c)=>c.id));
                return save();
            })),
            box
        ]
    });
}
function settingForm(s) {
    const slots = h('div.grid2'), draw = ()=>fill(slots, s.memoSlots.map((l, i)=>field(`${i + 1}번 라벨`, h('input', {
                value: l,
                oninput: (e)=>{
                    s.memoSlots[i] = e.target.value;
                }
            }))));
    draw();
    return [
        field('CS 메모 칸 개수', select([
            1,
            2,
            3,
            4,
            5
        ].map((n)=>[
                n,
                `${n}개`
            ]), s.memoSlots.length, (v)=>{
            s.memoSlots = Array.from({
                length: +v
            }, (_, i)=>s.memoSlots[i] ?? `메모 ${i + 1}`);
            draw();
        })),
        slots,
        h('div.field', h('span', '구매처 선택지'), h('div.row', SOURCES.map((x)=>check(x, s.sources.includes(x), (v)=>{
                s.sources = SOURCES.filter((y)=>y === x ? v : s.sources.includes(y));
            })))),
        h('div.field', h('span', '여러 개 주문 강조'), check('한 주문번호에 상품이 2개 이상이거나 수량이 2개 이상이면 그 줄을 색으로 표시', s.multi.on, (v)=>{
            s.multi.on = v;
        }), h('div.row', select(COLORS, s.multi.color, (v)=>{
            s.multi.color = v;
            colorBox.value = v;
        }), colorBoxOf(s)))
    ];
}
let colorBox = null;
const colorBoxOf = (s)=>{
    colorBox = h('input', {
        type: 'color',
        value: s.multi.color,
        'aria-label': '직접 고르기',
        oninput: (e)=>{
            s.multi.color = e.target.value;
        }
    });
    return colorBox;
};
function settingModal(env, done) {
    const s = structuredClone(env.setting);
    modal({
        title: '주문관리 설정',
        body: settingForm(s),
        actions: [
            {
                label: '닫기'
            },
            {
                label: '저장',
                cls: 'primary',
                run: async ()=>{
                    await env.saveSetting({
                        memoSlots: s.memoSlots,
                        sources: s.sources,
                        multi: s.multi
                    });
                    await env.reload();
                }
            }
        ]
    });
}
async function exportModal(rows, pick, cols) {
    const saved = await get('/api/lists/exportTpl');
    let scope = pick.set.size ? 'pick' : 'all', tpl = '';
    const out = async ()=>{
        const list = scope === 'pick' ? rows.filter((o)=>pick.set.has(o.id)) : rows;
        if (!list.length) throw new Error('내보낼 주문이 없습니다');
        const use = tpl ? saved.find((t)=>t.id === tpl).columns.map((k)=>BY.get(k)).filter(Boolean) : cols;
        await saveExcel(`주문_${day(Date.now())}`, [
            use.map((c)=>c.label),
            ...list.map((o)=>use.map((c)=>{
                    const v = c.value(o, {});
                    return v instanceof Node ? v.textContent : v ?? '';
                }))
        ]);
    };
    modal({
        title: '엑셀 내보내기',
        body: [
            radios('scope', [
                [
                    'all',
                    `현재 조회 조건 전체 (${rows.length}건)`
                ],
                [
                    'pick',
                    `선택한 ${pick.set.size}건만`
                ]
            ], scope, (v)=>{
                scope = v;
            }),
            field('컬럼 구성', select([
                [
                    '',
                    `현재 화면 컬럼 그대로 (${cols.length}개)`
                ],
                ...saved.map((t)=>[
                        t.id,
                        `${t.name} (${t.columns.length}개)`
                    ])
            ], '', (v)=>{
                tpl = v;
            })),
            btn('내보내기 템플릿 만들기', ()=>{
                const on = new Set(), name = h('input', {
                    placeholder: '템플릿 이름'
                });
                modal({
                    title: '내보내기 템플릿',
                    width: 640,
                    body: [
                        field('이름', name),
                        h('p.muted', '넣을 항목을 순서대로 체크하세요'),
                        h('div.grid2', COLS.map((c)=>check(c.label, false, (v)=>{
                                if (v) on.add(c.id);
                                else on.delete(c.id);
                            })))
                    ],
                    actions: [
                        {
                            label: '취소'
                        },
                        {
                            label: '저장',
                            cls: 'primary',
                            run: async ()=>{
                                if (!on.size) throw new Error('항목을 고르세요');
                                await post('/api/lists/exportTpl', {
                                    items: [
                                        {
                                            name: name.value,
                                            columns: [
                                                ...on
                                            ]
                                        }
                                    ]
                                });
                                toast('✓ 저장했습니다. 창을 다시 열면 고를 수 있습니다');
                            }
                        }
                    ]
                });
            }),
            h('small', '고객 이름·전화번호·주소가 들어 있는 파일입니다. 다 쓰면 지우세요.')
        ],
        actions: [
            {
                label: '닫기'
            },
            {
                label: '엑셀 내보내기',
                cls: 'primary',
                run: out
            }
        ]
    });
}
const forwarderSheet = (list)=>saveExcel(`배대지신청서_${day(Date.now())}`, [
        [
            '주문번호',
            '수취인',
            '전화번호',
            '우편번호',
            '주소',
            '통관부호',
            '상품명',
            '옵션',
            '수량',
            '소싱처',
            '오더넘버',
            '해외송장',
            '배송메모'
        ],
        ...list.map((o)=>[
                o.marketOrderId,
                o.recipient?.name,
                o.recipient?.phone,
                o.recipient?.zip,
                o.recipient?.address,
                o.customsOnce || o.customsCode || '',
                o.productName,
                o.optionName,
                o.qty,
                o.piSource ?? '',
                o.piOrderNo ?? '',
                o.piSourcingTracking ?? '',
                o.memo ?? ''
            ])
    ]);
async function messageModal(ids) {
    const tpls = await get('/api/lists/messageTpl'), text = h('textarea', {
        placeholder: '#{수취인}님, 주문하신 #{상품명} 이(가) 발송되었습니다. #{택배사} #{송장번호}'
    }), name = h('input', {
        placeholder: '템플릿 이름'
    }), out = h('div.col');
    let to = 'recipient', again = false;
    const body = ()=>({
            ids,
            text: text.value,
            to,
            again,
            name: name.value
        });
    modal({
        title: '메시지 발송',
        width: 640,
        body: [
            tpls.length > 0 && select([
                [
                    '',
                    '저장한 템플릿 고르기'
                ],
                ...tpls.map((t)=>[
                        t.id,
                        t.name
                    ])
            ], '', (v)=>{
                const t = tpls.find((x)=>x.id === v);
                if (t) {
                    text.value = t.text;
                    name.value = t.name;
                }
            }),
            field('글', text, '쓸 수 있는 것: #{수취인} #{구매자} #{상품명} #{옵션} #{주문번호} #{택배사} #{송장번호}'),
            h('div.row', name, btn('템플릿으로 저장', async ()=>{
                await post('/api/lists/messageTpl', {
                    items: [
                        {
                            name: name.value,
                            text: text.value
                        }
                    ]
                });
                toast('✓ 저장했습니다');
            })),
            h('div.row', h('span.lab', '받는 사람'), seg([
                [
                    'recipient',
                    '수취인'
                ],
                [
                    'buyer',
                    '구매자'
                ],
                [
                    'both',
                    '둘 다 (번호가 다를 때)'
                ]
            ], to, (v)=>{
                to = v;
            })),
            check('이미 보낸 고객에게도 다시 보내기', false, (v)=>{
                again = v;
            }),
            btn('미리보기', async ()=>{
                const { messages } = await post('/api/orders/message-preview', body());
                fill(out, h('b', `${messages.length}통`), messages.slice(0, 5).map((m)=>h('div.card', {
                        style: 'margin:0'
                    }, h('small', m.to), h('div', m.text))));
            }),
            out
        ],
        actions: [
            {
                label: '취소'
            },
            {
                label: '보내기',
                cls: 'primary',
                run: async ()=>{
                    const { messages } = await post('/api/orders/message-preview', body());
                    if (!messages.length) throw new Error('보낼 사람이 없습니다(이미 보냈거나 번호가 없습니다)');
                    if (!await ask(`문자 ${messages.length}통을 실제로 보냅니다. 요금이 듭니다. 보낼까요?`, {
                        ok: '보내기'
                    })) return false;
                    const r = await post('/api/orders/message', body());
                    toast(`✓ ${r.sent}통 보냄${r.failed ? ` · 실패 ${r.failed}` : ''}`);
                }
            }
        ]
    });
}
async function ratesModal() {
    const r = await get('/api/rates'), L = r.history, names = {
        USD: '미국 달러',
        CNY: '중국 위안',
        JPY: '일본 엔',
        EUR: '유로'
    };
    let k = 'CNY';
    const box = h('div');
    const draw = ()=>{
        const cut = L.slice(0, 250), d = (i, x)=>cut[i][x] - (cut[i + 1]?.[x] ?? cut[i][x]);
        fill(box, h('div.cards', Object.entries(names).map(([c, n])=>h('button.stat', {
                type: 'button',
                style: `text-align:left;${c === k ? 'outline:2px solid var(--blue)' : ''}`,
                onclick: ()=>{
                    k = c;
                    draw();
                }
            }, h('span', `${n} (${c})`), h('strong', num(cut[0][c])), h('em', {
                style: `color:${d(0, c) >= 0 ? '#dc2626' : '#2563eb'}`
            }, `${d(0, c) >= 0 ? '▲' : '▼'} ${Math.abs(d(0, c)).toFixed(2)}`)))), table([
            '날짜',
            '환율 (원)',
            '전날보다'
        ], cut.map((x, i)=>h('tr', h('td', x.date), h('td', num(x[k])), h('td', d(i, k).toFixed(2))))));
    };
    draw();
    modal({
        title: '환율',
        width: 820,
        body: [
            h('p.muted', `${L[0].date} 유럽중앙은행 고시 · 평일 하루 한 번${r.stale ? ' · 새 값을 받지 못해 저장된 값입니다' : ''}`),
            box
        ]
    });
}
async function inquiries(box, _, env) {
    const f = {
        market: '',
        from: ago(30),
        to: day(Date.now()),
        done: 'no',
        kind: ''
    }, KIND = {
        urgent: '🚨 긴급알리미',
        inquiry: '💬 고객/판매자문의',
        qna: '📝 상품Q&A'
    }, list = h('div');
    async function load() {
        const all = await get('/api/inquiries' + qs({
            market: f.market,
            from: f.from,
            to: f.to
        })), rows = all.filter((i)=>(!f.kind || i.kind === f.kind) && (!f.done || f.done === 'yes' === Boolean(i.answered)));
        fill(list, h('div.row', {
            style: 'margin-bottom:10px'
        }, Object.entries(KIND).map(([k, l])=>btn(`${l} ${all.filter((i)=>i.kind === k).length}건 · 미답변 ${all.filter((i)=>i.kind === k && !i.answered).length}`, async ()=>{
                f.kind = f.kind === k ? '' : k;
                await load();
            }, f.kind === k ? 'on' : '')), seg([
            [
                '',
                '전체'
            ],
            [
                'no',
                '답변 미처리'
            ],
            [
                'yes',
                '답변 완료'
            ]
        ], f.done, (v)=>{
            f.done = v;
            load().catch((e)=>toast(e.message, true));
        })), rows.length ? table([
            '상태',
            '마켓',
            '유형',
            '고객명',
            '주문번호',
            '상품명',
            '문의 제목',
            '접수일',
            '관리'
        ], rows.map((i)=>h('tr', h('td', h('span.badge', {
                class: i.answered ? 'g' : 'r'
            }, i.answered ? '답변 완료' : '미답변')), h('td', mk(i.market)), h('td', KIND[i.kind]), h('td', i.customer ?? '—'), h('td', i.orderNo ?? '—'), h('td.l', i.productName ?? ''), h('td.l', i.title || (i.body ?? '').slice(0, 40)), h('td', time(i.askedAt)), h('td', btn(i.answered ? '보기' : '답변', ()=>answer(i), i.answered ? '' : 'primary'))))) : h('div.empty', '문의가 없습니다'));
    }
    function answer(i) {
        const t = h('textarea', {
            value: i.answer ?? '',
            style: 'min-height:140px'
        });
        modal({
            title: i.title || '고객 문의',
            width: 640,
            body: [
                h('small', `${mkName(i.market)} · ${i.customer ?? ''} · ${time(i.askedAt)}`),
                h('div.card', {
                    style: 'white-space:pre-line'
                }, i.body),
                field('답변', t)
            ],
            actions: [
                {
                    label: '닫기'
                },
                {
                    label: '답변 보내기',
                    cls: 'primary',
                    disabled: i.answered,
                    run: async ()=>{
                        if (!await ask('고객에게 답변을 보냅니다. 보낼까요?', {
                            ok: '보내기'
                        })) return false;
                        await post('/api/inquiries/answer', {
                            id: i.id,
                            text: t.value
                        });
                        toast('✓ 답변을 보냈습니다');
                        await load();
                    }
                }
            ]
        });
    }
    const date = (k, l)=>h('input', {
            type: 'date',
            value: f[k],
            'aria-label': l,
            onchange: (e)=>{
                f[k] = e.target.value;
            }
        });
    fill(box, h('div.card.row', h('span.lab', '마켓'), select([
        [
            '',
            '전체'
        ],
        ...[
            'coupang',
            'smartstore',
            'st11',
            'esm'
        ].map((m)=>[
                m,
                MK[m][2]
            ])
    ], '', (v)=>{
        f.market = v;
    }), date('from', '시작'), '~', date('to', '끝'), btn('조회', load), btn('마켓에서 문의 가져오기', async ()=>{
        const { results } = await post('/api/inquiries/collect', f);
        await load();
        if (!results.length) throw new Error('문의를 가져올 수 있는 마켓 계정이 없습니다');
        resultModal('문의 가져오기', results);
    }, 'primary', {
        ic: 'sync'
    })), list);
    await load();
}
async function userSetting(box, _, env) {
    let sub = 'env';
    const body = h('div'), draw = async ()=>{
        fill(body);
        if (sub === 'env') {
            const s = structuredClone(env.setting);
            fill(body, h('div.card.col', settingForm(s), h('div', btn('저장', async ()=>{
                await env.saveSetting({
                    memoSlots: s.memoSlots,
                    sources: s.sources,
                    multi: s.multi
                });
                toast('✓ 저장했습니다');
            }, 'primary'))));
        } else if (sub === 'forwarder') fill(body, h('div.card.col', h('h3', '배대지설정'), h('p', '배대지 신청서는 [배송준비] 탭에서 주문을 고르고 [배대지 신청서]를 누르면 엑셀로 나옵니다. 무게별 요금은 판매정보 설정에서 정합니다.'), h('div', h('a.btn', {
            href: '#sales/forwarder'
        }, '배대지 금액 설정 열기'))));
        else fill(body, await vat());
    };
    fill(box, h('div', {
        style: 'margin-bottom:12px'
    }, seg([
        [
            'env',
            '환경설정'
        ],
        [
            'forwarder',
            '배대지설정'
        ],
        [
            'vat',
            '부가세 신고'
        ]
    ], sub, (v)=>{
        sub = v;
        draw().catch((e)=>toast(e.message, true));
    })), body);
    await draw();
}
async function vat() {
    const y = new Date().getFullYear(), periods = [
        y,
        y - 1
    ].flatMap((v)=>[
            [
                `${v}-07-01`,
                `${v}-12-31`,
                `${v}년 2기 (7~12월)`
            ],
            [
                `${v}-01-01`,
                `${v}-06-30`,
                `${v}년 1기 (1~6월)`
            ]
        ]), out = h('div');
    let at = 0;
    const load = async ()=>{
        const [from, to, label] = periods[at], { rows } = await get('/api/orders' + qs({
            tab: 'all',
            from,
            to
        })), alive = rows.filter((o)=>![
                'cancel',
                'return'
            ].includes(o.status)), months = {};
        for (const o of alive){
            const m = day(o.paidAt).slice(0, 7), k = `${m}|${o.market}`;
            const x = months[k] ??= {
                month: m,
                market: o.market,
                n: 0,
                sales: 0,
                fee: 0,
                buy: 0
            };
            x.n++;
            x.sales += o.total ?? 0;
            x.fee += o.commission ?? 0;
            x.buy += o.piPriceKrw ?? 0;
        }
        const list = Object.values(months).sort((a, b)=>a.month.localeCompare(b.month) || a.market.localeCompare(b.market)), cols = [
            '월',
            '마켓',
            '주문 수',
            '매출',
            '마켓수수료',
            '매입(구매가)'
        ], line = (x)=>[
                x.month,
                mkName(x.market),
                x.n,
                x.sales,
                x.fee,
                x.buy
            ];
        fill(out, h('div.row', {
            style: 'margin:10px 0'
        }, h('b', `매출 합계 ${won(list.reduce((n, x)=>n + x.sales, 0))}`), btn('엑셀 내려받기', ()=>saveExcel(`부가세자료_${label}`, [
                cols,
                ...list.map(line)
            ]), '', {
            disabled: !list.length
        })), list.length ? table(cols, list.map((x)=>h('tr', line(x).map((v)=>h('td', typeof v === 'number' ? num(v) : v))))) : h('div.empty', '이 기간 주문이 없습니다'));
    };
    await load();
    return h('div.card', h('h3', '부가세 신고 자료'), h('p.muted', '이 앱에 모은 주문을 월·마켓별로 더한 참고 자료입니다. 신고 금액은 마켓이 주는 매출 자료와 꼭 맞춰 보세요.'), select(periods.map((p, i)=>[
            i,
            p[2]
        ]), 0, (v)=>{
        at = +v;
        load().catch((e)=>toast(e.message, true));
    }), out);
}
