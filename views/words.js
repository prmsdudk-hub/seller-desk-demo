import { h, fill, btn, get, post, toast, ask, select, check, head, tabs, picker, num, table, saveExcel, readExcel } from '../ui.js';
const TABS = [
    [
        'banWord',
        '금지키워드'
    ],
    [
        'removeWord',
        '제거키워드'
    ],
    [
        'convertWord',
        '변환단어'
    ],
    [
        'banItem',
        '수집금지상품'
    ],
    [
        'banCategory',
        '금지카테고리'
    ]
];
const SOURCES = [
    [
        'taobao',
        '타오바오'
    ],
    [
        'ali',
        '알리'
    ],
    [
        'amazon',
        '아마존'
    ]
], MODES = [
    [
        'word',
        '띄어쓰기 기준'
    ],
    [
        'contains',
        '띄어쓰기 무시'
    ]
];
const HELP = {
    banWord: [
        '해당 단어가 든 상품은 수집에서 자동으로 빠집니다.',
        '띄어쓰기 무시: "사과"가 들어간 모든 단어를 막습니다(예: 사과잼, 풋사과).',
        '띄어쓰기 기준: 띄어쓰기로 나뉜 "사과"만 막습니다.',
        '옵션명 체크: 옵션 이름에 있으면 그 옵션만 빼고 담습니다(전부 걸리면 담지 않음).'
    ],
    removeWord: [
        '상품명에 이 단어가 있으면 그 단어만 지웁니다.',
        '띄어쓰기 기준: "나이키 운동화" → "운동화" (붙은 "나이키운동화"는 그대로).',
        '띄어쓰기 무시: "가벼운나이키" → "가벼운".',
        '옵션명 체크: 옵션명은 단어가 통째로 같을 때만 지웁니다.'
    ],
    convertWord: [
        '수집키워드가 있으면 변환키워드로 바꿉니다. 예) 마우스 → 키보드.',
        '변환키워드를 비우면 그 단어가 지워집니다.',
        '옵션명 체크: 옵션명은 단어가 통째로 같을 때만 바꿉니다.'
    ],
    banItem: [
        '등록한 상품ID는 그 소싱처에서 앞으로 담지 않습니다.',
        '상품 주소의 id(타오바오)·상품번호(알리)·ASIN(아마존)을 쉼표로 여러 개 넣을 수 있습니다.'
    ],
    banCategory: [
        '수집그룹에서 이 카테고리로 정한 상품은 담지 않습니다.',
        '하위 포함을 켜면 그 아래 카테고리까지 막습니다.'
    ]
};
const SHEETS = {
    banWord: [
        '금지키워드',
        '띄어쓰기',
        '타오바오',
        '알리',
        '아마존',
        '옵션명'
    ],
    removeWord: [
        '제거키워드',
        '띄어쓰기',
        '타오바오',
        '알리',
        '아마존',
        '옵션명'
    ],
    convertWord: [
        '수집키워드',
        '변환키워드',
        '띄어쓰기',
        '타오바오',
        '알리',
        '아마존',
        '옵션명'
    ],
    banItem: [
        '소싱처',
        '상품ID',
        '메모'
    ],
    banCategory: [
        '카테고리',
        '하위포함',
        '타오바오',
        '알리',
        '아마존',
        '메모'
    ]
};
const yes = (v)=>!/^(n|no|x|0|끔|아니오|false)$/i.test(String(v ?? '').trim()), YN = (b)=>b ? 'Y' : 'N', src = (d)=>SOURCES.map(([k])=>YN((d.sources ?? []).includes(k))), srcOf = (r)=>SOURCES.filter((_, i)=>yes(r[i])).map(([k])=>k), modeName = (m)=>m === 'word' ? '기준' : '무시';
const toRow = {
    banWord: (d)=>[
            d.word,
            modeName(d.mode),
            ...src(d),
            YN(d.option)
        ],
    removeWord: (d)=>[
            d.word,
            modeName(d.mode),
            ...src(d),
            YN(d.option)
        ],
    convertWord: (d)=>[
            d.word,
            d.to,
            modeName(d.mode),
            ...src(d),
            YN(d.option)
        ],
    banItem: (d)=>[
            SOURCES.find(([k])=>k === d.source)?.[1],
            d.itemId,
            d.memo
        ],
    banCategory: (d)=>[
            d.path,
            YN(d.sub),
            ...src(d),
            d.memo
        ]
};
const word = (r, i)=>({
        mode: /무시/.test(r[i] ?? '') ? 'contains' : 'word',
        sources: srcOf(r.slice(i + 1, i + 4)),
        option: Boolean(r[i + 4]) && yes(r[i + 4])
    });
const fromRow = {
    banWord: (r)=>({
            word: r[0],
            ...word(r, 1)
        }),
    removeWord: (r)=>({
            word: r[0],
            ...word(r, 1)
        }),
    convertWord: (r)=>({
            word: r[0],
            to: r[1],
            ...word(r, 2)
        }),
    banItem: (r)=>({
            source: SOURCES.find(([, l])=>String(r[0]).startsWith(l))?.[0],
            itemId: String(r[1] ?? ''),
            memo: r[2] ?? ''
        }),
    banCategory: (r)=>({
            path: r[0],
            sub: yes(r[1]),
            sources: srcOf(r.slice(2, 5)),
            memo: r[5] ?? ''
        })
};
export async function words(page, first) {
    let kind = TABS.some(([k])=>k === first) ? first : 'banWord', q = '', size = 100, at = 1, list = [];
    const box = h('div');
    const isWord = ()=>[
            'banWord',
            'removeWord',
            'convertWord'
        ].includes(kind), load = async ()=>{
        list = (await get(`/api/lists/${kind}`)).reverse();
        draw();
    }, save = async (items, text)=>{
        const r = await post(`/api/lists/${kind}`, {
            items
        });
        toast(text ?? `✓ 새로 ${r.added}개 · 고침 ${items.length - r.added}개`);
        await load();
    }, quiet = async (item)=>{
        try {
            await post(`/api/lists/${kind}`, {
                items: [
                    item
                ]
            });
        } catch (e) {
            toast(e.message, true);
            await load();
        }
    };
    const label = (d)=>kind === 'banItem' ? `${d.itemId} ${d.memo}` : kind === 'banCategory' ? `${d.path} ${d.memo}` : `${d.word} ${d.to ?? ''}`;
    function adder() {
        const f = {
            mode: kind === 'banWord' ? 'contains' : 'word',
            sources: SOURCES.map(([k])=>k),
            option: false,
            source: 'taobao',
            sub: true
        }, a = h('input.grow', {
            placeholder: {
                banItem: '상품ID — 쉼표(,)로 여러 개',
                banCategory: '카테고리 경로 (예: 패션의류 > 여성의류) — 쉼표로 여러 개',
                convertWord: '수집키워드 (예: 마우스)'
            }[kind] ?? '단어 입력 — 쉼표(,)로 여러 개',
            'aria-label': '추가할 것'
        }), b = h('input', {
            placeholder: kind === 'convertWord' ? '변환키워드 (예: 키보드)' : '메모(선택)',
            'aria-label': kind === 'convertWord' ? '변환키워드' : '메모'
        });
        const sources = SOURCES.map(([k, l])=>check(l, true, (v)=>{
                f.sources = f.sources.filter((x)=>x !== k).concat(v ? [
                    k
                ] : []);
            }));
        const submit = async ()=>{
            const parts = kind === 'convertWord' ? [
                a.value.trim()
            ].filter(Boolean) : a.value.split(/[,\n]/).map((s)=>s.trim()).filter(Boolean);
            if (!parts.length) throw new Error('추가할 것을 넣으세요');
            await save(parts.map((x)=>kind === 'banItem' ? {
                    source: f.source,
                    itemId: x,
                    memo: b.value
                } : kind === 'banCategory' ? {
                    path: x,
                    sub: f.sub,
                    sources: f.sources,
                    memo: b.value
                } : {
                    word: x,
                    to: kind === 'convertWord' ? b.value : undefined,
                    mode: f.mode,
                    sources: f.sources,
                    option: f.option
                }));
        };
        a.addEventListener('keydown', (e)=>{
            if (e.key === 'Enter') submit().catch((x)=>toast(x.message, true));
        });
        return h('div.row', kind === 'banItem' && select(SOURCES, 'taobao', (v)=>{
            f.source = v;
        }, {
            'aria-label': '소싱처'
        }), a, ![
            'banWord',
            'removeWord'
        ].includes(kind) && b, isWord() && select(MODES, f.mode, (v)=>{
            f.mode = v;
        }, {
            'aria-label': '띄어쓰기'
        }), kind !== 'banItem' && [
            h('span.muted', '적용 소싱처'),
            sources
        ], isWord() && check('옵션명', false, (v)=>{
            f.option = v;
        }), kind === 'banCategory' && check('하위 포함', true, (v)=>{
            f.sub = v;
        }), btn('추가', submit, 'primary', {
            ic: 'plus'
        }));
    }
    function draw() {
        const rows = list.filter((d)=>!q || label(d).toLowerCase().includes(q.toLowerCase())), pages = Math.max(1, Math.ceil(rows.length / size));
        at = Math.min(at, pages);
        const shown = rows.slice((at - 1) * size, at * size), n = h('span.muted'), p = picker(shown.map((d)=>d.id), (s)=>{
            n.textContent = `${s.size}개 선택 · 전체 ${num(list.length)}개`;
        }), chosen = ()=>{
            if (!p.set.size) throw new Error('먼저 고르세요');
            return list.filter((d)=>p.set.has(d.id));
        }, bulk = async (c)=>save(chosen().map((d)=>({
                    ...d,
                    ...c
                })), '✓ 바꿨습니다');
        let bulkSources = SOURCES.map(([k])=>k);
        const src3 = (d)=>SOURCES.map(([k])=>h('td', h('input', {
                    type: 'checkbox',
                    checked: d.sources.includes(k),
                    'aria-label': `${k} 적용`,
                    onchange: (e)=>{
                        d.sources = d.sources.filter((x)=>x !== k).concat(e.target.checked ? [
                            k
                        ] : []);
                        quiet(d);
                    }
                }))), text = (d, k)=>h('td.l', h('input', {
                value: d[k] ?? '',
                'aria-label': k,
                onchange: (e)=>{
                    quiet({
                        ...d,
                        [k]: e.target.value
                    });
                    d[k] = e.target.value;
                }
            }));
        const row = (d)=>p.row(h('tr', h('td', p.box(d.id)), kind === 'banItem' ? [
                h('td', SOURCES.find(([k])=>k === d.source)?.[1]),
                h('td.l', d.itemId),
                text(d, 'memo')
            ] : kind === 'banCategory' ? [
                h('td.l', d.path),
                h('td', h('input', {
                    type: 'checkbox',
                    checked: d.sub !== false,
                    'aria-label': '하위 포함',
                    onchange: (e)=>{
                        d.sub = e.target.checked;
                        quiet(d);
                    }
                })),
                src3(d),
                text(d, 'memo')
            ] : [
                h('td.l', d.word),
                kind === 'convertWord' && text(d, 'to'),
                h('td', select(MODES, d.mode, (v)=>{
                    d.mode = v;
                    quiet(d);
                }, {
                    'aria-label': '띄어쓰기'
                })),
                src3(d),
                h('td', h('input', {
                    type: 'checkbox',
                    checked: Boolean(d.option),
                    'aria-label': '옵션명',
                    onchange: (e)=>{
                        d.option = e.target.checked;
                        quiet(d);
                    }
                }))
            ]), d.id);
        const cols = {
            banItem: [
                '소싱처',
                '상품ID',
                '메모'
            ],
            banCategory: [
                '카테고리',
                '하위포함',
                '타오바오',
                '알리',
                '아마존',
                '메모'
            ],
            convertWord: [
                '수집키워드',
                '변환키워드',
                '띄어쓰기',
                '타오바오',
                '알리',
                '아마존',
                '옵션명'
            ]
        }[kind] ?? [
            TABS.find(([k])=>k === kind)[1],
            '띄어쓰기',
            '타오바오',
            '알리',
            '아마존',
            '옵션명'
        ], title = TABS.find(([k])=>k === kind)[1];
        fill(box, tabs(TABS, kind, (k)=>{
            kind = k;
            q = '';
            at = 1;
            load().catch((e)=>toast(e.message, true));
        }), h('div.card.col', h('div.row', {
            style: 'justify-content:flex-end'
        }, [
            'banWord',
            'removeWord'
        ].includes(kind) && btn('기본 단어 다시 넣기', async ()=>{
            const r = await post(`/api/lists/${kind}/starter`);
            toast(`✓ ${r.added}개를 넣었습니다`);
            await load();
        }, '', {
            ic: 'plus'
        }), btn('엑셀 양식', ()=>saveExcel(`${title}_양식`, [
                SHEETS[kind]
            ]), '', {
            ic: 'down'
        }), btn('엑셀 업로드', async ()=>{
            const r = await readExcel();
            if (!r) return;
            const items = r.slice(1).filter((x)=>x.some((v)=>v !== '')).map(fromRow[kind]);
            if (!items.length) throw new Error('엑셀에 내용이 없습니다');
            await save(items);
        }, '', {
            ic: 'up'
        }), btn('엑셀 내보내기', ()=>saveExcel(title, [
                SHEETS[kind],
                ...list.map(toRow[kind])
            ]), '', {
            ic: 'down'
        })), h('ul.muted', {
            style: 'margin:0;padding-left:18px'
        }, HELP[kind].map((t)=>h('li', t))), adder(), h('div.row', h('input', {
            value: q,
            placeholder: '검색… (Enter)',
            'aria-label': '검색',
            onchange: (e)=>{
                q = e.target.value;
                at = 1;
                draw();
            }
        }), n, h('span.right.row', isWord() && select([
            [
                '',
                '띄어쓰기 일괄변경…'
            ],
            ...MODES
        ], '', (v)=>{
            if (v) bulk({
                mode: v
            }).catch((e)=>{
                toast(e.message, true);
                draw();
            });
        }, {
            'aria-label': '띄어쓰기 일괄변경'
        }), kind !== 'banItem' && [
            SOURCES.map(([k, l])=>check(l, true, (v)=>{
                    bulkSources = bulkSources.filter((x)=>x !== k).concat(v ? [
                        k
                    ] : []);
                })),
            btn('소싱처 적용', ()=>bulk({
                    sources: bulkSources
                }))
        ], isWord() && [
            h('span.muted', '옵션명'),
            btn('켜기', ()=>bulk({
                    option: true
                })),
            btn('끄기', ()=>bulk({
                    option: false
                }))
        ], btn('선택 삭제', async ()=>{
            const ids = chosen().map((d)=>d.id);
            await post(`/api/lists/${kind}/remove`, {
                ids
            });
            toast(`✓ ${ids.length}개를 지웠습니다`);
            await load();
        }), btn('전체 삭제', async ()=>{
            if (await ask(`${title} ${num(list.length)}개를 모두 지울까요? 되돌릴 수 없습니다.`, {
                ok: '전체 삭제',
                cls: 'red-f'
            })) {
                await post(`/api/lists/${kind}/remove`, {
                    ids: 'all'
                });
                await load();
            }
        }, 'red', {
            disabled: !list.length
        }), select([
            100,
            200,
            500
        ].map((x)=>[
                x,
                x
            ]), size, (v)=>{
            size = +v;
            at = 1;
            draw();
        }, {
            'aria-label': '쪽마다'
        }))), shown.length ? table([
            h('th', p.all),
            ...cols
        ], shown.map(row)) : h('div.empty', '등록된 것이 없습니다'), pages > 1 && h('div.row', {
            style: 'justify-content:center'
        }, btn('‹', ()=>{
            at--;
            draw();
        }, '', {
            disabled: at <= 1
        }), `${at} / ${pages}`, btn('›', ()=>{
            at++;
            draw();
        }, '', {
            disabled: at >= pages
        }))));
        p.mark();
    }
    page.append(head('단어관리', '수집할 때 적용되는 금지키워드·제거키워드·변환단어와 수집금지 상품·카테고리를 관리합니다.'), box);
    await load();
}
