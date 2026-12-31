import { h, fill, btn, get, post, put, toast, ask, select, field, check, seg, head, tabs, empty, won, num, mk, mkName, table, radios, saveExcel, readExcel, pickFile, qs } from '../ui.js';
import { editor, safeHtml } from '../parts.js';
import { MARKETS, DEFAULT_MARGIN_TEMPLATE, priceFor } from '/core/price.js';
import { FORWARDERS } from '/core/forwarder.js';
import { COURIERS } from '../couriers.js';
const TABS = [
    [
        'marginTpl',
        '마진 템플릿'
    ],
    [
        'regTpl',
        '마켓 등록 템플릿'
    ],
    [
        'seller',
        '판매자 정보'
    ],
    [
        'pageTpl',
        '상세 상하단 페이지'
    ],
    [
        'shipPolicy',
        '배송 정책'
    ],
    [
        'forwarder',
        '배대지 금액'
    ],
    [
        'address',
        '출고지 관리'
    ],
    [
        'category',
        '카테고리'
    ]
];
const PREVIEW = [
    'coupang',
    'smartstore',
    'auction',
    'gmarket',
    'st11',
    'cafe24'
];
const NUMBERED = [
    'coupang',
    'smartstore',
    'st11',
    'auction',
    'gmarket',
    'cafe24'
];
export async function sales(page, first) {
    let tab = TABS.some(([k])=>k === first) ? first : 'marginTpl';
    const box = h('div');
    const draw = async ()=>{
        fill(box, tabs(TABS, tab, (k)=>{
            tab = k;
            draw().catch((e)=>toast(e.message, true));
        }));
        box.append(await VIEW[tab]());
    };
    page.append(head('판매정보 설정', '마진·배송·반품·출고지 등 판매 정책을 한곳에서 관리합니다.'), box);
    await draw();
}
const VIEW = {
    marginTpl: ()=>sideList('marginTpl', '마진 템플릿', {
            ...DEFAULT_MARGIN_TEMPLATE
        }, marginForm),
    regTpl: ()=>sideList('regTpl', '마켓 등록 템플릿', {}, regForm),
    shipPolicy: ()=>sideList('shipPolicy', '배송 정책', {}, shipForm, '배송 정책이 있어야 판매가를 계산합니다. 여러 개 만들어 상품마다 다르게 쓸 수 있습니다.'),
    address: ()=>sideList('address', '출고지', {
            market: ''
        }, addressForm),
    pageTpl: ()=>sideList('pageTpl', '상하단 템플릿', {}, pageForm, '기본 템플릿이 모든 상품 상세페이지의 위와 아래에 자동으로 붙습니다.'),
    seller,
    forwarder,
    category
};
async function sideList(kind, title, base, form, note) {
    let list = await get(`/api/lists/${kind}`), now = (list.find((x)=>x.isDefault) ?? list[0])?.id;
    const box = h('div');
    const add = async ()=>{
        const r = await post(`/api/lists/${kind}`, {
            items: [
                {
                    ...base,
                    name: `새 ${title} ${list.length + 1}`
                }
            ]
        });
        now = r.saved[0].id;
        list = await get(`/api/lists/${kind}`);
        draw();
    };
    function draw() {
        if (!list.length) return fill(box, note && h('div.note', note), empty('tag', `${title} — 아직 없습니다`, "아래 '추가' 버튼으로 첫 항목을 만들어 보세요.", btn('추가', add, 'primary', {
            ic: 'plus'
        })));
        const doc = {
            ...list.find((x)=>x.id === now)
        }, state = h('span.muted', '고치면 자동 저장됩니다');
        let timer = null;
        const save = async ()=>{
            clearTimeout(timer);
            timer = null;
            try {
                const [r] = (await post(`/api/lists/${kind}`, {
                    items: [
                        doc
                    ]
                })).saved;
                list = list.map((x)=>x.id === r.id ? r : x);
                state.textContent = '✓ 저장됨';
                left();
            } catch (e) {
                state.textContent = `저장 안 됨: ${e.message}`;
                throw e;
            }
        };
        const set = (k, v)=>{
            doc[k] = v;
            state.textContent = '저장하는 중…';
            clearTimeout(timer);
            timer = setTimeout(()=>save().catch(()=>{}), 700);
        }, name = h('input', {
            value: doc.name ?? '',
            'aria-label': '이름',
            style: 'font-weight:700',
            oninput: (e)=>set('name', e.target.value)
        }), side = h('div');
        const leaveSave = ()=>{
            if (timer) save().catch((e)=>toast(e.message, true));
        };
        function left() {
            fill(side, h('div.row', h('h3', title), h('span.right', btn('추가', ()=>{
                leaveSave();
                return add();
            }, '', {
                ic: 'plus'
            }))), list.map((x)=>h('button.item', {
                    type: 'button',
                    class: x.id === now ? 'on' : '',
                    onclick: ()=>{
                        leaveSave();
                        now = x.id;
                        draw();
                    }
                }, x.name || '(이름 없음)', x.isDefault && h('span.badge.b', '기본'))));
        }
        left();
        fill(box, note && h('div.note', {
            style: 'margin-bottom:12px'
        }, note), h('div.setside', h('div.card.col', side), h('div.card.col', h('div.row', name, state, h('span.right.row', btn('저장', async ()=>{
            await save();
            toast('✓ 저장했습니다');
        }, 'primary'), btn('기본 사용', async ()=>{
            doc.isDefault = true;
            await save();
            list = await get(`/api/lists/${kind}`);
            draw();
        }, '', {
            disabled: doc.isDefault
        }), btn('제거', async ()=>{
            if (await ask(`'${doc.name}' 을(를) 지울까요?`, {
                ok: '제거',
                cls: 'red-f'
            })) {
                clearTimeout(timer);
                await post(`/api/lists/${kind}/remove`, {
                    ids: [
                        doc.id
                    ]
                });
                list = await get(`/api/lists/${kind}`);
                now = (list.find((x)=>x.isDefault) ?? list[0])?.id;
                draw();
            }
        }, 'red'))), form(doc, set))));
    }
    draw();
    return box;
}
const numBox = (doc, set, k, unit, props = {})=>h('span.row', {
        style: 'flex-wrap:nowrap'
    }, h('input.grow', {
        type: 'number',
        min: 0,
        step: 'any',
        value: doc[k] ?? '',
        oninput: (e)=>set(k, e.target.value),
        ...props
    }), unit);
const textBox = (doc, set, k, props = {})=>h('input', {
        value: doc[k] ?? '',
        oninput: (e)=>set(k, e.target.value),
        ...props
    });
function marginForm(doc, set0) {
    let cost = 15800;
    const out = h('div'), own = h('div'), kind = h('div.grid2'), set = (k, v)=>{
        set0(k, v);
        draw();
    };
    const setOwn = (m, k, v)=>{
        const markets = {
            ...doc.markets,
            [m]: {
                ...doc.markets?.[m],
                [k]: v === '' ? undefined : +v
            }
        };
        set('markets', markets);
    };
    function draw() {
        try {
            fill(out, table([
                '마켓',
                '원가 대비',
                '정가',
                '할인',
                '판매가',
                '수수료',
                '마진금액'
            ], PREVIEW.map((m)=>{
                const r = priceFor({
                    cost: +cost || 0,
                    template: doc,
                    market: m
                });
                return h('tr', h('td.l', mk(m), ' ', MARKETS[m].name, r.guarded && h('span.badge.y', {
                    title: '최소 마진 가드로 올린 값'
                }, '⬆')), h('td', `${cost > 0 ? ((r.salePrice / cost - 1) * 100).toFixed(1) : 0}%`), h('td.r', won(r.listPrice)), h('td.r', r.discountWon ? won(r.discountWon) : '—'), h('td.r', h('b', won(r.salePrice))), h('td.r', `${won(-r.fee)} (${MARKETS[m].fee.toFixed(1)}%)`), h('td.r', {
                    style: r.profit < 0 ? 'color:#dc2626' : ''
                }, `${won(r.profit)} (${r.marginPct}%)`));
            })));
        } catch (e) {
            fill(out, h('div.note.warn', e.message));
        }
    }
    const drawKind = ()=>fill(kind, doc.type === 'won' ? field('마진 금액', numBox(doc, set, 'marginWon', '원'), '수수료를 뗀 뒤 이 금액이 남습니다.') : field('기본 마진율', numBox(doc, set, 'marginRate', '%'), '수수료를 뗀 뒤 판매가의 이 비율이 남습니다.'), field('기본 할인', h('span.row', {
            style: 'flex-wrap:nowrap'
        }, select([
            [
                'rate',
                '할인률 (%)'
            ],
            [
                'won',
                '할인가 (원)'
            ]
        ], doc.discountType, (v)=>set('discountType', v)), numBox(doc, set, 'discount', '')), '보여 주는 정가를 올려서 할인을 표시합니다.'), field('기본 추가마진', numBox(doc, set, 'extraMargin', '원'), '마진 위에 더해서 보장합니다.'), field('최소 마진 가드', numBox(doc, set, 'minProfit', '원'), '할인 뒤 남는 돈이 이보다 적으면 판매가를 올립니다.'), field('가격 끝자리', select([
            [
                'ceil100',
                '100원 단위 올림'
            ],
            [
                'end900',
                '900원 끝자리'
            ],
            [
                'ceil500',
                '500원 단위'
            ],
            [
                'none',
                '반올림 없음'
            ]
        ], doc.rounding, (v)=>set('rounding', v))));
    fill(own, table([
        '마켓',
        '마진율 %',
        '할인',
        '추가마진 (원)',
        '가중치 (±%p)'
    ], PREVIEW.map((m)=>h('tr', h('td.l', MARKETS[m].name), [
            'marginRate',
            'discount',
            'extraMargin',
            'weight'
        ].map((k)=>h('td', h('input', {
                type: 'number',
                step: 'any',
                value: doc.markets?.[m]?.[k] ?? '',
                placeholder: '기본',
                'aria-label': `${MARKETS[m].name} ${k}`,
                oninput: (e)=>setOwn(m, k, e.target.value)
            })))))));
    drawKind();
    draw();
    return h('div.col', field('유형', select([
        [
            'rate',
            '정률'
        ],
        [
            'won',
            '정액'
        ]
    ], doc.type, (v)=>{
        set('type', v);
        drawKind();
    }, {
        style: 'max-width:200px'
    })), h('div.grid2', field('환율 (위안 → 원)', numBox(doc, set, 'cny', '원'), '타오바오 상품의 원가를 계산합니다.'), field('환율 (달러 → 원)', numBox(doc, set, 'usd', '원'), '알리·미국 아마존'), field('환율 (엔 → 원)', numBox(doc, set, 'jpy', '원'), '일본 아마존')), kind, h('details', h('summary', '마켓별 개별설정 (비우면 기본 설정)'), own), h('div.hr'), h('div.row', h('h3', '미리보기 · 원가 기준 실시간 계산'), h('span.lab', '원가'), h('input', {
        type: 'number',
        value: cost,
        'aria-label': '미리보기 원가',
        oninput: (e)=>{
            cost = +e.target.value;
            draw();
        }
    }), '원'), out);
}
function regForm(doc, set) {
    const multi = doc.multiBuy ?? {}, setMulti = (k, v)=>set('multiBuy', {
            ...doc.multiBuy,
            [k]: v
        }), on = (k, label, help)=>h('label.choice', h('input', {
            type: 'checkbox',
            checked: Boolean(doc[k]),
            onchange: (e)=>set(k, e.target.checked)
        }), h('span', h('b', label), h('small', help)));
    return h('div.col', h('h3', '마켓별 옵션가 차액 한도'), h('div.row', [
        [
            '쿠팡',
            '무제한'
        ],
        [
            '스마트스토어',
            '−50%~+100%'
        ],
        [
            '옥션',
            '±50%'
        ],
        [
            '지마켓',
            '±50%'
        ],
        [
            '11번가',
            '±100%'
        ],
        [
            '카페24',
            '무제한'
        ]
    ].map(([a, b])=>h('span.badge', `${a} ${b}`))), h('h3', '옵션 한도 초과 시 처리 방법'), radios('limit', [
        [
            'dropHigh',
            '최저가 기준 · 고가 옵션 제외 (추천)',
            '가장 싼 옵션을 기준으로 올리고, 한도를 넘는 비싼 옵션은 뺍니다.'
        ],
        [
            'split',
            '최저가 기준 · 고가 옵션 별도 상품',
            '한도를 넘는 옵션을 따로 상품으로 나눠 올립니다.'
        ],
        [
            'dropLow',
            '최고가 기준 · 저가 옵션 제외',
            '가장 비싼 옵션을 기준으로 올리고, 한도 아래의 싼 옵션은 뺍니다.'
        ]
    ], doc.limitPolicy, (v)=>set('limitPolicy', v)), h('h3', '추가 설정'), on('nameFirstOption', '상품명 1번 옵션 자동 추가 (스마트스토어)', "상품명 끝에 '1번 옵션명'을 붙입니다."), on('nameShrink', '옵션명 붙일 자리만큼 상품명 줄이기 (스마트스토어)', '위 설정과 함께 쓰면 상품명+옵션명이 49자 안에 들어갑니다. 10자도 안 남으면 올리지 않고 이유를 남깁니다.'), on('oneThumb', '옵션 썸네일을 대표이미지로 통일 (쿠팡)', '모든 옵션이 상품 대표이미지로 보입니다.'), on('originBottom', '원산지를 상세페이지 맨 아래에 표기', '위 칸에는 상세설명 참조, 실제 원산지는 맨 아래에 적습니다.'), h('div.choice', h('input', {
        type: 'checkbox',
        checked: Boolean(multi.on),
        'aria-label': '복수구매 할인',
        onchange: (e)=>setMulti('on', e.target.checked)
    }), h('span', h('b', '복수구매 할인 (스마트스토어·옥션·지마켓)'), h('span.row', h('input', {
        type: 'number',
        min: 2,
        value: multi.qty ?? 2,
        style: 'width:80px',
        'aria-label': '수량',
        oninput: (e)=>setMulti('qty', +e.target.value)
    }), '개 이상 사면 1개당', h('input', {
        type: 'number',
        min: 0,
        value: multi.off ?? 0,
        style: 'width:110px',
        'aria-label': '할인 금액',
        oninput: (e)=>setMulti('off', +e.target.value)
    }), '원 할인'))), on('optionLetters', '옵션명 앞에 순번(A·B·C) 붙이기', '올릴 때만 붙고 저장된 옵션명은 그대로입니다.'), on('optionTable', '상세페이지 위에 옵션표 넣기', '옵션명과 옵션 사진을 표로 보여 줍니다.'), h('div.row', h('span.lab', '옵션표 열 수'), seg([
        [
            2,
            '2열'
        ],
        [
            3,
            '3열'
        ]
    ], doc.tableCols ?? 2, (v)=>set('tableCols', v))));
}
function shipForm(doc, set) {
    return h('div.col', h('p.muted', '예) 판매가 10,000원 · 배송비 3,000원이면: 유료 → 10,000원 + 배송비 3,000원 / 무료(합산) → 13,000원 무료배송 / 무료(미포함) → 10,000원 무료배송'), radios('ship', [
        [
            'paid',
            '유료배송 (배송비 별도)',
            '판매가·마진에 영향이 없습니다.'
        ],
        [
            'freeIncluded',
            '무료배송 (판매가에 배송비 합산)',
            '배송비를 판매가에 얹어 거둡니다.'
        ],
        [
            'freeExcluded',
            '무료배송 (배송비 포함안함)',
            '배송비를 내가 냅니다. 판매가가 가장 낮습니다.'
        ],
        [
            'amazon49',
            '아마존 49$ 이상 상품',
            '옵션 원가가 기준액 이상이면 배송비를 빼고, 미만이면 그 옵션에만 더합니다. 미국 아마존용.'
        ]
    ], doc.type, (v)=>set('type', v)), h('div.grid2', field('기본 배송비', numBox(doc, set, 'fee', '원'), '비우면 상품별 배송비(없으면 0원)를 따릅니다.'), field('무료배송 기준', numBox(doc, set, 'freeOver', '원 이상'), '아마존 49$ 정책에서는 달러 금액입니다.'), field('제주 추가배송비', numBox(doc, set, 'jeju', '원')), field('도서산간 추가배송비', numBox(doc, set, 'island', '원')), field('기본 택배사', select([
        [
            '',
            '선택'
        ],
        ...COURIERS.map((c)=>[
                c,
                c
            ])
    ], doc.courier, (v)=>set('courier', v)))), h('h3', '반품·교환 정책'), h('div.grid2', field('반품 배송비', numBox(doc, set, 'returnFee', '원')), field('교환 배송비', numBox(doc, set, 'exchangeFee', '원')), field('쿠팡 반품택배 계약코드', textBox(doc, set, 'goodsflow'))), check('쿠팡 최고반품비 적용 (쿠팡은 허용하는 최고 반품비로 등록)', doc.coupangMaxReturn, (v)=>set('coupangMaxReturn', v)), field('반품·교환 안내문', h('textarea', {
        value: doc.guide ?? '',
        oninput: (e)=>set('guide', e.target.value)
    })));
}
const addressForm = (doc, set)=>h('div.grid2', field('마켓', select([
        [
            '',
            '모든 마켓'
        ],
        ...[
            'coupang',
            'smartstore',
            'st11',
            'esm'
        ].map((m)=>[
                m,
                mkName(m)
            ])
    ], doc.market, (v)=>set('market', v))), field('출고지 번호', textBox(doc, set, 'outboundId'), '마켓 판매자센터에 등록한 출고지 코드'), field('반품지 번호', textBox(doc, set, 'returnId'), '마켓 판매자센터에 등록한 반품지 코드'), field('우편번호', textBox(doc, set, 'zip')), field('주소', textBox(doc, set, 'address')), field('전화번호', textBox(doc, set, 'phone')));
function pageForm(doc, set) {
    const frame = h('iframe.preview', {
        sandbox: '',
        title: '상세페이지 미리보기'
    });
    let sample = '<p style="text-align:center;padding:60px;color:#64748b">⋯ 여기에 상품 콘텐츠 ⋯</p>';
    const draw = ()=>{
        frame.srcdoc = `<meta name="referrer" content="no-referrer"><base target="_blank"><style>img{max-width:100%}body{font-family:sans-serif;width:860px;margin:auto}</style>${doc.topOn !== false ? doc.top ?? '' : ''}${sample}${doc.bottomOn !== false ? doc.bottom ?? '' : ''}`;
    };
    const part = (k, title, sub)=>{
        let ready = false;
        const ed = editor(doc[k], (v)=>{
            if (ready) {
                set(k, safeHtml(v));
                draw();
            }
        });
        ready = true;
        return h('div.col', h('div.row', h('h3', title), h('span.muted', sub), check('활성', doc[k + 'On'] !== false, (v)=>{
            set(k + 'On', v);
            draw();
        })), ed.el);
    }, code = h('input', {
        placeholder: '상품코드'
    });
    draw();
    return h('div.col', part('top', '상단 영역', '상품 상세 위'), part('bottom', '하단 영역', '상품 상세 마지막'), h('div.row', h('h3', '상품 상세페이지 미리보기'), h('span.muted', '기준 폭 860px'), code, btn('이 상품으로 보기', async ()=>{
        const { rows } = await get('/api/products' + qs({
            q: code.value,
            by: 'code',
            size: 1
        }));
        if (!rows.length) throw new Error('그 코드의 상품이 없습니다');
        sample = safeHtml((await get(`/api/products/${rows[0].id}`)).detailHtml);
        draw();
    })), frame);
}
async function seller() {
    const doc = await get('/api/settings/seller'), set = (k, v)=>{
        doc[k] = v;
    };
    return h('div.card.col', field('AS 전화번호 *', textBox(doc, set, 'asPhone')), h('div.grid2', field('브랜드 (스마트스토어)', textBox(doc, set, 'brand', {
        placeholder: "비우면 '없음'으로 등록"
    })), field('제조사 (스마트스토어)', textBox(doc, set, 'maker', {
        placeholder: "비우면 '상세페이지 참조'로 등록"
    }))), field('해외구매대행 인보이스 주소 (쿠팡)', textBox(doc, set, 'invoiceUrl', {
        placeholder: 'http 로 시작하는 파일 주소, 150자까지'
    }), '쿠팡이 이 서류를 요구하는 카테고리에만 함께 보냅니다'), field('AS 안내문', h('textarea', {
        value: doc.asGuide ?? '',
        placeholder: '업무시간, 환불·교환 안내',
        oninput: (e)=>set('asGuide', e.target.value)
    })), h('div', btn('저장', async ()=>{
        await put('/api/settings/seller', doc);
        toast('✓ 저장했습니다');
    }, 'primary')));
}
async function forwarder() {
    const all = await get('/api/settings/forwarder');
    let k = 'us';
    const box = h('div'), save = async ()=>{
        await put('/api/settings/forwarder', all);
        toast('✓ 저장했습니다');
    };
    function draw() {
        const t = all[k], unit = t.unit === 'lb' ? 'Lbs' : 'kg', addCol = h('input', {
            placeholder: '열 이름',
            style: 'width:110px',
            'aria-label': '열 이름'
        });
        fill(box, h('div.row', {
            style: 'margin-bottom:12px'
        }, Object.entries(FORWARDERS).map(([id, [label]])=>btn(`${label} · ${all[id].rows.length}행`, ()=>{
                k = id;
                draw();
            }, id === k ? 'on' : ''))), h('div.card.col', h('div.grid2', field('무게 단위', select([
            [
                'lb',
                '파운드 Lbs'
            ],
            [
                'kg',
                '킬로그램 kg'
            ]
        ], t.unit, (v)=>{
            t.unit = v;
            draw();
        })), field('요금 통화', select([
            [
                'USD',
                '달러 $'
            ],
            [
                'JPY',
                '엔 ¥'
            ],
            [
                'CNY',
                '위안 元'
            ],
            [
                'KRW',
                '원 ₩'
            ]
        ], t.currency, (v)=>{
            t.currency = v;
        })), field('환율 적용', select([
            [
                '1',
                '적용 (원화로 바꿈)'
            ],
            [
                '',
                '미적용'
            ]
        ], t.convert ? '1' : '', (v)=>{
            t.convert = Boolean(v);
        }), '마진 템플릿의 환율을 씁니다'), field('내 등급(열)', select(t.columns.map((c, i)=>[
                i,
                c
            ]), t.use, (v)=>{
            t.use = +v;
        })), field('부피무게 나눗수', h('input', {
            type: 'number',
            value: t.divisor,
            placeholder: '예: 6000',
            oninput: (e)=>{
                t.divisor = e.target.value;
            }
        }), '비우면 쓰지 않습니다'), field('무게·치수 모두 없을 때 배송비', h('input', {
            type: 'number',
            min: 0,
            value: t.noWeightFee,
            oninput: (e)=>{
                t.noWeightFee = e.target.value;
            }
        }), '원')), h('div.row', btn('엑셀 양식', ()=>saveExcel('배대지_요금표_양식', [
                [
                    '무게',
                    ...t.columns
                ],
                [
                    1,
                    ...t.columns.map(()=>'')
                ]
            ])), btn('엑셀 업로드', async ()=>{
            const r = await readExcel();
            if (!r) return;
            const [top, ...rows] = r;
            if (!/무게/.test(top[0] ?? '') || top.length < 2) throw new Error('첫 칸이 "무게"인 표가 아닙니다');
            t.columns = top.slice(1).map(String);
            t.rows = rows.filter((x)=>+x[0] > 0).map((x)=>t.columns.reduce((r, _, i)=>[
                        ...r,
                        x[i + 1] === '' || x[i + 1] === undefined || x[i + 1] === null ? '' : Number(x[i + 1])
                    ], [
                    Number(x[0])
                ]));
            t.use = 0;
            draw();
            toast(`${t.rows.length}행을 읽었습니다. [저장]을 누르세요`);
        }), btn('엑셀 내보내기', ()=>saveExcel(`배대지_${FORWARDERS[k][0]}`, [
                [
                    '무게',
                    ...t.columns
                ],
                ...t.rows
            ])), addCol, btn('+열', ()=>{
            if (!addCol.value.trim()) throw new Error('열 이름을 넣으세요');
            t.columns.push(addCol.value.trim());
            draw();
        }), btn('무게 없는 기존 상품에 지금 적용', async ()=>{
            await save();
            const r = await post('/api/forwarder/apply');
            toast(`✓ ${r.changed}개 상품의 배송비를 다시 정했습니다`);
        })), table([
            `무게 (${unit}) 이하`,
            ...t.columns,
            ''
        ], t.rows.map((r, i)=>h('tr', [
                0,
                ...t.columns.map((_, c)=>c + 1)
            ].map((c)=>h('td', h('input', {
                    type: 'number',
                    min: 0,
                    step: 'any',
                    value: r[c] ?? '',
                    'aria-label': c ? t.columns[c - 1] : '무게',
                    oninput: (e)=>{
                        r[c] = e.target.value === '' ? '' : +e.target.value;
                    }
                }))), h('td', btn('×', ()=>{
                t.rows.splice(i, 1);
                draw();
            }, 'link', {
                'aria-label': '줄 지우기'
            }))))), h('div.row', btn('행 추가', ()=>{
            t.rows.push([
                (+t.rows.at(-1)?.[0] || 0) + 1
            ]);
            draw();
        }, '', {
            ic: 'plus'
        }), btn('저장', save, 'primary')), h('small', '수집그룹에서 [배대지 금액 포함]을 켜면 상품 무게가 들어가는 첫 줄의 요금이 배송비에 더해집니다.')));
    }
    draw();
    return box;
}
async function category() {
    let list = await get('/api/lists/category');
    const box = h('div'), SHEET = [
        '카테고리',
        ...NUMBERED.map(mkName)
    ], path = h('input.grow', {
        placeholder: '예: 패션잡화 > 장갑',
        'aria-label': '카테고리'
    }), load = async ()=>{
        list = await get('/api/lists/category');
        draw();
    }, save = async (items)=>{
        const r = await post('/api/lists/category', {
            items
        });
        toast(`✓ 새로 ${r.added}개`);
        await load();
    };
    function draw() {
        fill(box, h('div.card.col', h('p.muted', '카테고리마다 마켓의 카테고리 번호를 한 번만 적어 두면, 같은 카테고리의 상품을 올릴 때 자동으로 붙습니다.'), h('div.row', path, btn('추가', ()=>save([
                {
                    path: path.value
                }
            ]), 'primary', {
            ic: 'plus'
        }), btn('엑셀 양식', ()=>saveExcel('카테고리_양식', [
                SHEET
            ])), btn('엑셀 업로드', async ()=>{
            const r = await readExcel();
            if (r) await save(r.slice(1).filter((x)=>x[0]).map((x)=>({
                    path: x[0],
                    markets: Object.fromEntries(NUMBERED.map((m, i)=>[
                            m,
                            String(x[i + 1] ?? '')
                        ]).filter(([, v])=>v))
                })));
        }), btn('엑셀 내보내기', ()=>saveExcel('카테고리', [
                SHEET,
                ...list.map((c)=>[
                        c.path,
                        ...NUMBERED.map((m)=>c.markets[m] ?? '')
                    ])
            ]))), list.length ? table([
            ...SHEET,
            ''
        ], list.map((c)=>h('tr', h('td.l', c.path), NUMBERED.map((m)=>h('td', h('input', {
                    value: c.markets[m] ?? '',
                    'aria-label': `${c.path} ${mkName(m)}`,
                    onchange: (e)=>{
                        c.markets = {
                            ...c.markets,
                            [m]: e.target.value.trim()
                        };
                        post('/api/lists/category', {
                            items: [
                                c
                            ]
                        }).then(()=>toast('✓ 저장했습니다'), (x)=>toast(x.message, true));
                    }
                }))), h('td', btn('×', async ()=>{
                await post('/api/lists/category/remove', {
                    ids: [
                        c.id
                    ]
                });
                await load();
            }, 'link', {
                'aria-label': '지우기'
            }))))) : h('div.empty', '등록된 카테고리가 없습니다')));
    }
    draw();
    return box;
}
