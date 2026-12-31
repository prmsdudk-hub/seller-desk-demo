import { h, fill, btn, get, post, patch, api, toast, modal, ask, select, field, check, head, tabs, picker, won, num, time, mk, mkName, table, pickFile, radios } from '../ui.js';
import { editor, safeHtml, categoryInput, crop, cutout, needAccount, jobStatus } from '../parts.js';
const TABS = [
    [
        'basic',
        '기본정보'
    ],
    [
        'price',
        '가격정보'
    ],
    [
        'images',
        '이미지'
    ],
    [
        'detail',
        '상세페이지'
    ],
    [
        'category',
        '카테고리 매칭'
    ],
    [
        'notice',
        '상품고시정보'
    ],
    [
        'history',
        '변경 이력'
    ]
];
const PRICE_MARKETS = [
    'coupang',
    'smartstore',
    'st11',
    'auction',
    'gmarket',
    'cafe24'
], NUMBERED = [
    'coupang',
    'smartstore',
    'st11',
    'auction',
    'gmarket',
    'cafe24'
];
const NOTICE = [
    '품명 및 모델명',
    '인증/허가 사항',
    '제조국(원산지)',
    '제조자(수입자)',
    'A/S 책임자와 전화번호'
];
const SEE_DETAIL = '상세페이지 참고';
const EVENT = {
    create: '담음',
    copy: '복사',
    edit: '고침',
    market: '마켓',
    ai: 'AI',
    restore: '되돌림',
    lock: '잠금'
};
export async function product(page, id) {
    let p = await get(`/api/products/${id}`), tab = 'basic', draft = {}, basis = 'coupang';
    const now = ()=>({
            ...p,
            ...draft
        }), set = (k, v)=>{
        draft = {
            ...draft,
            [k]: v
        };
        top();
    };
    const dropDetail = ()=>{
        const { detailHtml: _, ...rest } = draft;
        draft = rest;
        top();
    };
    const saveNow = async (changes)=>{
        p = {
            ...await patch(`/api/products/${id}`, changes),
            missing: p.missing
        };
    };
    const save = async ()=>{
        if (Object.keys(draft).length) {
            await patch(`/api/products/${id}`, draft);
            draft = {};
        }
        p = await get(`/api/products/${id}`);
        toast('✓ 저장했습니다');
        draw();
    };
    const header = h('div'), body = h('div');
    const warn = (e)=>{
        if (!header.isConnected) removeEventListener('beforeunload', warn);
        else if (Object.keys(draft).length) e.preventDefault();
    };
    addEventListener('beforeunload', warn);
    function top() {
        const lack = p.missing?.coupang ?? [], changed = Object.keys(draft).length > 0;
        fill(header, h('p.muted', h('a', {
            href: '#products'
        }, '상품 관리'), ' › ', p.name), head(h('span.row', btn('‹ 뒤로', ()=>{
            location.hash = 'products';
        }), h('span', {
            'data-title': ''
        }, p.name), h('span.badge', Object.values(p.markets).some((l)=>l.length) ? '등록됨' : '미등록'), p.locked && h('span.badge.y', '🔒 잠김')), `${p.code} · 원본 ${p.sourceId}`, btn('✨ AI 스튜디오', studio), check('검수완료', now().reviewed, async (v)=>{
            await saveNow({
                reviewed: v
            });
            toast('✓ 저장했습니다');
        }), btn('상품 복사', async ()=>{
            const c = await post(`/api/products/${id}/copy`);
            toast('✓ 복사했습니다');
            location.hash = `product/${c.id}`;
        }, '', {
            ic: 'copy'
        }), btn('저장', save, changed ? 'on' : ''), btn('저장 후 마켓 업로드', async ()=>{
            await save();
            await uploadOne(id);
        }, 'primary', {
            ic: 'up'
        })), h('div.note', {
            class: lack.length ? 'warn' : 'ok'
        }, lack.length ? `쿠팡에 올리려면 필요한 것: ${lack.join(', ')}` : '✓ 쿠팡 업로드 준비 완료 — 필수 항목이 모두 있습니다', changed && ' · 저장하지 않은 내용이 있습니다'));
    }
    const DRAW = {
        basic,
        price,
        images,
        detail,
        category,
        notice,
        history
    };
    function draw() {
        top();
        fill(body, tabs(TABS, tab, (t)=>{
            tab = t;
            draw();
        }));
        Promise.resolve(DRAW[tab]()).then((el)=>body.append(...[
                el
            ].flat())).catch((e)=>toast(e.message, true));
    }
    async function basic() {
        const bytes = (s)=>[
                ...s
            ].reduce((n, c)=>n + (c.charCodeAt(0) > 127 ? 2 : 1), 0), count = h('small'), name = h('input', {
            value: now().name,
            maxlength: 100,
            oninput: ()=>{
                set('name', name.value);
                len();
            }
        }), len = ()=>{
            count.textContent = `${name.value.length}/100자 · ${bytes(name.value)} byte`;
        };
        len();
        return h('div.card.col', field('상품명 *', name), h('div.row', count, btn('✨ AI 상품명 생성', async ()=>{
            const { names } = await post(`/api/products/${id}/ai/names`);
            modal({
                title: 'AI 상품명',
                body: names.map((n)=>btn(n, ()=>{
                        name.value = n;
                        set('name', n);
                        len();
                        toast('넣었습니다');
                    }))
            });
        }), h('span.muted', `원래 이름: ${p.nameOriginal}`)), h('div.field', h('span', '통합 카테고리 *'), await categoryInput(now().category, (v)=>set('category', v))), tagBox('스마트스토어 태그', 'tagsSmart', 10), tagBox('쿠팡 태그', 'tagsCoupang', 20), h('div.row', btn('🪄 상품명으로 추천', ()=>{
            const t = suggestTags(now().name);
            set('tagsSmart', [
                ...new Set([
                    ...now().tagsSmart,
                    ...t
                ])
            ].slice(0, 10));
            set('tagsCoupang', [
                ...new Set([
                    ...now().tagsCoupang,
                    ...t
                ])
            ].slice(0, 20));
            draw();
        }), h('small', '상품명의 단어와 붙여 쓴 짝을 태그로 넣습니다')), field('메모', h('textarea', {
            value: now().memo,
            oninput: (e)=>set('memo', e.target.value)
        })));
    }
    function tagBox(label, k, max) {
        const list = now()[k], i = h('input', {
            placeholder: '태그 입력 후 Enter (쉼표로 여러 개)',
            'aria-label': label,
            onkeydown: (e)=>{
                if (e.key === 'Enter') {
                    e.preventDefault();
                    addTags();
                }
            }
        }), addTags = ()=>{
            const next = [
                ...new Set([
                    ...list,
                    ...i.value.split(',').map((s)=>s.trim()).filter(Boolean)
                ])
            ];
            if (next.length > max) toast(`${max}개까지 넣을 수 있습니다`, true);
            set(k, next.slice(0, max));
            draw();
        };
        return h('div.field', h('span', `${label} (${list.length}/${max})`), h('div.row', list.map((t)=>h('span.tag', t, h('button', {
                type: 'button',
                'aria-label': `${t} 지우기`,
                onclick: ()=>{
                    set(k, list.filter((x)=>x !== t));
                    draw();
                }
            }, '×')))), h('div.row', i, btn('추가', addTags), btn('전체 삭제', ()=>{
            set(k, []);
            draw();
        })));
    }
    function price() {
        let options = now().options.map((o)=>({
                ...o
            }));
        const box = h('div'), used = [
            ...new Set(options.flatMap((o)=>Object.keys(o.attrs ?? {})))
        ], pick = picker(options.map((o)=>o.id), (set)=>{
            n.textContent = `선택 ${set.size}건`;
        }), n = h('b', '선택 0건');
        const change = (oid, c)=>{
            options = options.map((o)=>o.id === oid ? {
                    ...o,
                    ...c
                } : o);
            set('options', options);
        }, chosen = ()=>{
            if (!pick.set.size) throw new Error('옵션을 먼저 선택하세요');
            return new Set(pick.list());
        }, commit = async ()=>{
            await saveNow({
                options
            });
            const { options: _, ...rest } = draft;
            draft = rest;
            toast('✓ 옵션을 저장했습니다');
            draw();
        };
        const priceAt = (o)=>p.optionPrices?.[o.id]?.[basis], base = p.prices?.[basis]?.salePrice, money = (v)=>v === '' ? null : Math.max(0, +v);
        const bulk = (title, k, from)=>{
            const ids = chosen(), v = h('input', {
                type: 'number',
                min: k === 'stockOverride' ? 0 : null
            });
            let how = 'set';
            modal({
                title,
                body: [
                    radios('how', [
                        [
                            'set',
                            '이 값으로'
                        ],
                        [
                            'add',
                            '더하기 (빼려면 −)'
                        ],
                        [
                            'rate',
                            '비율로 올리기 (%)'
                        ]
                    ], how, (x)=>{
                        how = x;
                    }),
                    field('값', v, '비우고 [이 값으로]를 고르면 자동 계산으로 돌아갑니다')
                ],
                actions: [
                    {
                        label: '취소'
                    },
                    {
                        label: '적용',
                        cls: 'primary',
                        run: async ()=>{
                            options = options.map((o)=>{
                                if (!ids.has(o.id)) return o;
                                const cur = o[k] ?? from(o) ?? 0;
                                return {
                                    ...o,
                                    [k]: how === 'set' ? money(v.value) : Math.max(0, Math.round(how === 'add' ? cur + +v.value : cur * (1 + v.value / 100)))
                                };
                            });
                            await commit();
                        }
                    }
                ]
            });
        };
        const words = (erase)=>{
            const ids = chosen(), a = h('input'), b = h('input');
            modal({
                title: erase ? '옵션명 단어 삭제' : '옵션명 바꾸기',
                body: [
                    field('찾을 단어', a),
                    !erase && field('바꿀 단어', b)
                ],
                actions: [
                    {
                        label: '취소'
                    },
                    {
                        label: '적용',
                        cls: 'primary',
                        run: async ()=>{
                            if (!a.value) throw new Error('찾을 단어를 넣으세요');
                            options = options.map((o)=>ids.has(o.id) ? {
                                    ...o,
                                    name: o.name.replaceAll(a.value, erase ? '' : b.value).replace(/\s+/g, ' ').trim() || o.name
                                } : o);
                            await commit();
                        }
                    }
                ]
            });
        };
        const small = (value, oninput, props = {})=>h('input', {
                value: value ?? '',
                oninput: (e)=>oninput(e.target.value),
                ...props
            });
        const row = (o)=>{
            const x = priceAt(o), cost = o.costOverride ?? x?.cost;
            return pick.row(h('tr', h('td', pick.box(o.id)), h('td', o.image && h('img.thumb.s', {
                src: o.image,
                alt: '',
                referrerpolicy: 'no-referrer'
            })), h('td', {
                style: 'min-width:200px'
            }, small(o.name, (v)=>change(o.id, {
                    name: v
                }), {
                'aria-label': '옵션명'
            })), used.map((k)=>h('td', small(o.attrs?.[k], (v)=>change(o.id, {
                        attrs: {
                            ...o.attrs,
                            [k]: v
                        }
                    }), {
                    'aria-label': k
                }))), h('td', small(o.costOverride, (v)=>change(o.id, {
                    costOverride: money(v)
                }), {
                type: 'number',
                placeholder: cost ?? '',
                'aria-label': '원가'
            })), h('td.r', won(x?.listPrice)), h('td', small(o.saleOverride, (v)=>change(o.id, {
                    saleOverride: money(v)
                }), {
                type: 'number',
                placeholder: x?.salePrice ?? '설정 필요',
                'aria-label': '판매가'
            })), h('td.r', x ? x.salePrice === base ? '기준' : `+${num(x.salePrice - base)}원` : '—'), h('td', btn(o.star ? '★' : '☆', async ()=>{
                options = options.map((y)=>({
                        ...y,
                        star: y.id === o.id && !o.star
                    }));
                await commit();
            }, 'link', {
                title: '기준 옵션 (쿠팡 말고는 이보다 싼 옵션을 올리지 않습니다)'
            })), h('td', small(o.stockOverride, (v)=>change(o.id, {
                    stockOverride: money(v)
                }), {
                type: 'number',
                min: 0,
                placeholder: o.stock,
                'aria-label': '재고'
            })), h('td', h('span.badge', {
                class: o.excluded ? 'r' : 'g'
            }, o.excluded ? `뺌${o.why ? ` · ${o.why}` : ''}` : '판매중')), h('td', h('div.row', {
                style: 'flex-wrap:nowrap'
            }, btn(!o.marketsOff?.length ? '전 마켓' : `${PRICE_MARKETS.length - o.marketsOff.length}곳`, ()=>marketsOf(o), '', {
                disabled: o.excluded,
                title: '이 옵션을 올릴 마켓 고르기'
            }), btn(o.excluded ? '다시 넣기' : '빼기', async ()=>{
                options = options.map((y)=>y.id === o.id ? {
                        ...y,
                        excluded: !o.excluded,
                        why: ''
                    } : y);
                await commit();
            })))), o.id);
        };
        const marketsOf = (o)=>{
            const off = new Set(o.marketsOff ?? []);
            modal({
                title: `올릴 마켓 · ${o.name}`,
                body: PRICE_MARKETS.map((m)=>check(h('span.row', mk(m), mkName(m)), !off.has(m), (v)=>{
                        if (v) off.delete(m);
                        else off.add(m);
                    })),
                actions: [
                    {
                        label: '취소'
                    },
                    {
                        label: '적용',
                        cls: 'primary',
                        run: async ()=>{
                            if (off.size === PRICE_MARKETS.length) throw new Error('모두 끄려면 [빼기]를 쓰세요');
                            options = options.map((y)=>y.id === o.id ? {
                                    ...y,
                                    marketsOff: [
                                        ...off
                                    ]
                                } : y);
                            await commit();
                        }
                    }
                ]
            });
        };
        const attr = ()=>{
            const i = h('input', {
                placeholder: '예: 색상'
            });
            modal({
                title: '필수옵션 칸 추가',
                body: field('칸 이름', i, '쿠팡의 색상·사이즈 같은 속성입니다'),
                actions: [
                    {
                        label: '취소'
                    },
                    {
                        label: '추가',
                        cls: 'primary',
                        run: ()=>{
                            if (!i.value.trim()) throw new Error('이름을 넣으세요');
                            options = options.map((o)=>({
                                    ...o,
                                    attrs: {
                                        ...o.attrs,
                                        [i.value.trim()]: o.attrs?.[i.value.trim()] ?? (i.value.trim() === '색상' ? o.name : '')
                                    }
                                }));
                            set('options', options);
                            draw();
                        }
                    }
                ]
            });
        };
        const main = p.prices?.[basis];
        fill(box, h('div.card.col', field('기본 배송비 (원)', h('input', {
            type: 'number',
            min: 0,
            value: now().shipOverride ?? '',
            style: 'max-width:220px',
            placeholder: num(p.ship),
            oninput: (e)=>set('shipOverride', e.target.value)
        }), '비워 두면 배송 정책(없으면 수집한 배송비)을 따릅니다.'), h('div.row', h('span.lab', '기준 마켓'), select(PRICE_MARKETS.map((m)=>[
                m,
                `${mkName(m)} 기준`
            ]), basis, (v)=>{
            basis = v;
            draw();
        }), h('b', {
            style: 'font-size:20px'
        }, main ? won(main.salePrice) : '배송 정책을 먼저 만드세요'), main && h('span.muted', `마진금액 ${won(main.profit)} (${main.marginPct}%) · 정가 ${won(main.listPrice)} · 수수료 ${won(main.fee)} · 옵션 최저가로 자동 설정`)), main?.shipCut > 0 && h('div.note.warn', `판매가에 합친 배송비에서도 마켓이 수수료 약 ${won(main.shipCut)}을 뗍니다. 위 마진금액에는 들어 있지 않으니, 실제로는 약 ${won(main.profit - main.shipCut)}이 남습니다.`)), h('div.card', h('div.row', {
            style: 'margin-bottom:10px'
        }, h('h3', '옵션 매트릭스'), n, btn('원가 수정', ()=>bulk('원가 일괄 수정', 'costOverride', (o)=>priceAt(o)?.cost)), btn('판매가 수정', ()=>bulk('판매가 일괄 수정', 'saleOverride', (o)=>priceAt(o)?.salePrice)), btn('재고 수정', ()=>bulk('재고 일괄 수정', 'stockOverride', (o)=>o.stock)), btn('단어 삭제', ()=>words(true)), btn('옵션명 바꾸기', ()=>words(false)), btn('선택 삭제', async ()=>{
            const ids = chosen();
            if (ids.size === options.length) throw new Error('옵션을 모두 지울 수는 없습니다');
            if (await ask(`옵션 ${ids.size}개를 지울까요?`, {
                ok: '삭제',
                cls: 'red-f'
            })) {
                options = options.filter((o)=>!ids.has(o.id));
                await commit();
            }
        }, 'red'), btn('＋ 필수옵션 칸', attr), btn('＋ 옵션 추가', async ()=>{
            const last = options.at(-1);
            options = [
                ...options,
                {
                    ...last,
                    id: `my-${Date.now()}`,
                    name: `새 옵션 ${options.length + 1}`,
                    nameOriginal: '',
                    star: false
                }
            ];
            await commit();
        }), h('span.right', btn('옵션 저장', commit, 'primary'))), table([
            h('th', pick.all),
            '이미지',
            '옵션명',
            ...used.map((k)=>`* ${k}`),
            '원가',
            '정가',
            '판매가 ✎',
            '추가금',
            '기준',
            '재고 ✎',
            '상태',
            '마켓 등록'
        ], options.map(row)), h('small', '빈 칸은 자동 계산·원본 재고를 따릅니다. 값을 적으면 그 값을 그대로 씁니다.')));
        return box;
    }
    function images() {
        const list = p.images, keep = async (l)=>{
            await saveNow({
                images: l
            });
            toast('✓ 저장했습니다');
            draw();
        }, addFiles = async ()=>{
            const f = await pickFile('image/png,image/jpeg,image/webp', true);
            if (f?.length) {
                const urls = [];
                for (const x of f)urls.push((await api('POST', '/api/images', x)).url);
                await keep([
                    ...list,
                    ...urls
                ]);
            }
        };
        let from = null;
        const swap = (i, url)=>url && keep(list.map((x, k)=>k === i ? url : x));
        const edit = (i)=>{
            const m = modal({
                title: '이미지 편집',
                width: 640,
                body: [
                    h('img', {
                        src: list[i],
                        alt: '',
                        referrerpolicy: 'no-referrer',
                        style: 'max-height:360px;object-fit:contain'
                    }),
                    h('div.row', btn('🪄 배경제거(누끼)', async ()=>{
                        await swap(i, await cutout(list[i]));
                        m.close();
                    }), btn('✂️ 자르기', async ()=>{
                        const u = await crop(list[i]);
                        if (u) {
                            await swap(i, u);
                            m.close();
                        }
                    }), btn('🇰🇷 한국어로 번역 (AI)', async ()=>{
                        await swap(i, (await post(`/api/products/${id}/ai/image`, {
                            image: list[i],
                            translate: true
                        })).url);
                        m.close();
                    }), btn('파일로 교체', async ()=>{
                        const f = await pickFile('image/png,image/jpeg,image/webp');
                        if (f) {
                            await swap(i, (await api('POST', '/api/images', f)).url);
                            m.close();
                        }
                    }))
                ]
            });
        };
        const boxOf = (src, i)=>h('div.imgbox', {
                draggable: 'true',
                ondragstart: ()=>{
                    from = i;
                },
                ondragover: (e)=>e.preventDefault(),
                ondrop: (e)=>{
                    e.preventDefault();
                    if (from === null || from === i) return;
                    const l = [
                        ...list
                    ], [x] = l.splice(from, 1);
                    l.splice(i, 0, x);
                    keep(l).catch((x2)=>toast(x2.message, true));
                }
            }, h('img', {
                src,
                alt: i ? `추가 ${i}` : '대표',
                referrerpolicy: 'no-referrer',
                loading: 'lazy',
                onclick: ()=>edit(i)
            }), h('button.x', {
                type: 'button',
                'aria-label': '사진 지우기',
                onclick: ()=>keep(list.filter((_, k)=>k !== i)).catch((e)=>toast(e.message, true))
            }, '×'), h('div.bar', i ? h('button', {
                type: 'button',
                onclick: ()=>keep([
                        src,
                        ...list.filter((_, k)=>k !== i)
                    ]).catch((e)=>toast(e.message, true))
            }, '대표로') : h('button', {
                type: 'button',
                disabled: true
            }, '대표 이미지'), h('button', {
                type: 'button',
                onclick: ()=>edit(i)
            }, '편집')));
        return h('div.card.col', h('div.row', h('h3', `대표 · 추가 이미지 (${list.length}장)`), btn('이미지 추가', addFiles, 'primary', {
            ic: 'plus'
        }), btn('↺ 처음 수집 원본으로 복구', restore), p.aiBackup && btn('↺ AI 작업 되돌리기', async ()=>{
            await post(`/api/products/${id}/ai/undo`);
            p = await get(`/api/products/${id}`);
            dropDetail();
            toast('✓ 되돌렸습니다');
            draw();
        })), h('p.muted', '끌어서 순서를 바꾸고, 맨 앞이 대표입니다. 누르면 편집합니다. 바꾸면 바로 저장됩니다.'), h('div.imgs', list.map(boxOf)), list.some((s)=>s.startsWith('/images/')) && h('div.note.warn', '내 PC에서 고친 사진이 있습니다. 스마트스토어는 바로 올릴 수 있지만, 인터넷 주소만 받는 마켓(쿠팡·11번가)에는 올라가지 않을 수 있습니다.'));
    }
    const restore = async ()=>{
        if (await ask('사진과 상세페이지를 처음 담았을 때로 되돌립니다. 고친 내용은 사라집니다.', {
            ok: '되돌리기'
        })) {
            p = {
                ...await post(`/api/products/${id}/original`),
                missing: p.missing
            };
            const { detailHtml: _, images: __, ...rest } = draft;
            draft = rest;
            draw();
        }
    };
    function detail() {
        let typing = false;
        const ed = editor(now().detailHtml, (v)=>{
            if (!typing) return;
            const first = !('detailHtml' in draft);
            draft = {
                ...draft,
                detailHtml: safeHtml(v)
            };
            if (first) top();
        });
        typing = true;
        return h('div.card.col', h('div.row', h('h3', '상세 페이지'), h('span.right.row', btn('미리보기', ()=>modal({
                title: '미리보기 (860px)',
                width: 920,
                body: h('iframe.preview', {
                    sandbox: '',
                    title: '상세 미리보기',
                    srcdoc: `<base target="_blank"><meta name="referrer" content="no-referrer"><style>img{max-width:100%}body{font-family:sans-serif;width:860px;margin:auto}</style>${ed.html}`
                })
            })), btn('↺ 처음 원본으로', restore), btn('상세페이지 저장', async ()=>{
            await saveNow({
                detailHtml: ed.html
            });
            const { detailHtml: __, ...r } = draft;
            draft = r;
            toast('✓ 저장했습니다');
            top();
        }, 'primary'))), ed.el);
    }
    async function category() {
        const saved = (await get('/api/lists/category')).find((c)=>c.path === now().category), own = now().marketCategory ?? {};
        return h('div.card.col', h('div.field', h('span', '통합 카테고리 *'), await categoryInput(now().category, (v)=>{
            set('category', v);
            draw();
        })), h('p.muted', '같은 카테고리에 저장한 마켓 번호가 자동으로 붙습니다. 이 상품만 다르게 하려면 오른쪽에 적으세요.'), table([
            '마켓',
            '자동으로 붙는 번호',
            '이 상품만 쓰는 번호',
            '상태'
        ], NUMBERED.map((m)=>h('tr', h('td.l', mk(m), ' ', mkName(m)), h('td', saved?.markets?.[m] || '—'), h('td', h('input', {
                value: own[m] ?? '',
                placeholder: '카테고리 번호',
                'aria-label': `${mkName(m)} 번호`,
                oninput: (e)=>set('marketCategory', {
                        ...now().marketCategory,
                        [m]: e.target.value.trim()
                    })
            })), h('td', h('span.badge', {
                class: own[m] || saved?.markets?.[m] ? 'g' : 'y'
            }, own[m] || saved?.markets?.[m] ? '매칭됨' : '번호 없음'))))), btn('이 번호들을 이 카테고리의 기본으로 저장', async ()=>{
            const c = now().category;
            if (!c) throw new Error('카테고리를 먼저 넣으세요');
            await post('/api/lists/category', {
                items: [
                    {
                        path: c,
                        markets: {
                            ...saved?.markets,
                            ...Object.fromEntries(Object.entries(now().marketCategory ?? {}).filter(([, v])=>v))
                        }
                    }
                ]
            });
            toast('✓ 같은 카테고리 상품에 모두 적용됩니다');
            draw();
        }));
    }
    function notice() {
        const v = {
            ...now().notice
        }, all = [
            ...new Set([
                ...NOTICE,
                ...Object.keys(v)
            ])
        ], name = h('input', {
            placeholder: '항목 이름'
        });
        return h('div.card.col', h('div.row', h('h3', '상품 정보 제공 고시'), h('span.right.row', btn('빈 항목 일괄 채우기', ()=>{
            set('notice', Object.fromEntries(all.map((k)=>[
                    k,
                    v[k] || SEE_DETAIL
                ])));
            draw();
        }), btn('정보고시 저장', save, 'primary'))), h('div.grid2', all.map((k)=>field(k, h('input', {
                value: v[k] ?? '',
                placeholder: SEE_DETAIL,
                oninput: (e)=>{
                    v[k] = e.target.value;
                    set('notice', {
                        ...v
                    });
                }
            })))), h('div.row', name, btn('항목 추가', ()=>{
            if (name.value.trim()) {
                set('notice', {
                    ...v,
                    [name.value.trim()]: SEE_DETAIL
                });
                draw();
            }
        })));
    }
    function history() {
        return h('div.card', table([
            '때',
            '종류',
            '내용'
        ], [
            ...p.history
        ].reverse().map((x)=>h('tr', h('td', time(x.at)), h('td', h('span.badge', EVENT[x.type] ?? '일괄')), h('td.l', x.text)))));
    }
    async function studio() {
        let src = p.images[0];
        const made = [], prompts = await get('/api/lists/prompt'), left = h('div.imgs'), right = h('div.imgs'), text = h('textarea', {
            placeholder: '예: 흰 배경에 상품만 또렷하게, 글자는 모두 지우기'
        }), pool = [
            ...new Set([
                ...p.images,
                ...p.options.map((o)=>o.image).filter(Boolean),
                ...[
                    ...p.detailHtml.matchAll(/<img[^>]+src="([^"]+)"/g)
                ].map((m)=>m[1])
            ])
        ];
        const drawL = ()=>fill(left, pool.map((s)=>h('div.imgbox', {
                    class: s === src ? 'on' : ''
                }, h('img', {
                    src: s,
                    alt: '',
                    referrerpolicy: 'no-referrer',
                    loading: 'lazy',
                    onclick: ()=>{
                        src = s;
                        drawL();
                    }
                })))), put = async (c)=>{
            await saveNow(c);
            toast('✓ 넣었습니다');
            top();
        };
        const drawR = ()=>fill(right, made.length ? made.map((u)=>h('div.imgbox', h('img', {
                    src: u,
                    alt: ''
                }), h('div.bar', h('button', {
                    type: 'button',
                    onclick: ()=>put({
                            images: [
                                u,
                                ...p.images
                            ]
                        })
                }, '대표'), h('button', {
                    type: 'button',
                    onclick: ()=>put({
                            images: [
                                ...p.images,
                                u
                            ]
                        })
                }, '추가'), h('button', {
                    type: 'button',
                    onclick: ()=>put({
                            detailHtml: `<p style="text-align:center"><img src="${u}"></p>${now().detailHtml}`
                        }).then(dropDetail)
                }, '본문')))) : h('p.muted', '만든 사진이 여기에 나옵니다'));
        drawL();
        drawR();
        modal({
            title: '✨ AI 상세페이지 스튜디오',
            width: 1000,
            body: [
                h('h3', '1. 바탕 사진 고르기'),
                left,
                h('h3', '2. 부탁할 말'),
                h('div.row', select([
                    [
                        '',
                        '저장한 프롬프트'
                    ],
                    ...prompts.map((x)=>[
                            x.text,
                            x.name
                        ])
                ], '', (v)=>{
                    if (v) text.value = v;
                }), btn('+ 프롬프트 저장', async ()=>{
                    if (!text.value.trim()) throw new Error('먼저 글을 적으세요');
                    await post('/api/lists/prompt', {
                        items: [
                            {
                                name: text.value.slice(0, 20),
                                text: text.value
                            }
                        ]
                    });
                    toast('✓ 저장했습니다');
                }), btn('↺ 처음 수집 원본으로 복구', restore)),
                text,
                btn('생성', async ()=>{
                    made.unshift((await post(`/api/products/${id}/ai/image`, {
                        image: src,
                        prompt: text.value
                    })).url);
                    drawR();
                }, 'primary'),
                h('h3', '3. 결과 넣기'),
                right
            ],
            onclose: draw
        });
    }
    page.append(header, body);
    draw();
    return Object.assign(()=>removeEventListener('beforeunload', warn), {
        dirty: ()=>Object.keys(draft).length > 0
    });
}
export function suggestTags(name) {
    const w = name.split(/\s+/).map((s)=>s.replace(/[^\p{L}\p{N}]/gu, '')).filter((s)=>s.length > 1);
    return [
        ...new Set([
            ...w,
            ...w.slice(0, -1).map((x, i)=>x + w[i + 1]).filter((s)=>s.length <= 10)
        ])
    ];
}
async function uploadOne(id) {
    const accounts = await needAccount();
    if (!accounts) return;
    const on = new Set();
    modal({
        title: '마켓 업로드',
        body: accounts.map((a)=>check(h('span.row', mk(a.market), a.label), false, (v)=>{
                if (v) on.add(a.id);
                else on.delete(a.id);
            })),
        actions: [
            {
                label: '취소'
            },
            {
                label: '올리기',
                cls: 'primary',
                run: async ()=>{
                    if (!on.size) throw new Error('계정을 고르세요');
                    await post('/api/jobs', {
                        type: 'upload',
                        ids: [
                            id
                        ],
                        accounts: [
                            ...on
                        ].map((x)=>({
                                id: x
                            }))
                    });
                    jobStatus();
                }
            }
        ]
    });
}
