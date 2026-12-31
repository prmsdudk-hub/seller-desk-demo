import { h, fill, btn, get, post, del, qs, toast, modal, ask, select, field, check, seg, head, empty, tabs, num, time, ago, day, mk, SRC, table, saveExcel, readExcel } from '../ui.js';
import { categoryInput } from '../parts.js';
const MAX = 50;
const STATE = {
    ready: [
        '대기',
        ''
    ],
    running: [
        '● 수집중',
        'b'
    ],
    stopped: [
        '정지',
        'y'
    ],
    done: [
        '완료',
        'g'
    ]
}, RESULT = {
    ok: [
        '성공',
        'g'
    ],
    dup: [
        '이미 보유',
        'y'
    ],
    blocked: [
        '수집 불가',
        'r'
    ],
    fail: [
        '실패',
        'r'
    ]
};
const EXAMPLE = {
    taobao: '타오바오·티몰 상품 주소 또는 상품번호',
    amazon: '아마존 상품 주소 또는 ASIN',
    ali: '알리익스프레스 상품 주소 또는 상품번호'
};
const SHEET = [
    '수집URL',
    '상품명',
    '카테고리',
    '배송비',
    '옵션수',
    '메모'
];
export async function collect(page, source = 'taobao') {
    let tab = 'groups';
    const body = h('div'), name = SRC[source]?.[2] ?? SRC.taobao[2];
    const draw = async ()=>{
        fill(body, tabs([
            [
                'groups',
                '수집그룹'
            ],
            [
                'log',
                '수집현황'
            ]
        ], tab, (t)=>{
            tab = t;
            draw().catch((e)=>toast(e.message, true));
        }));
        body.append(await (tab === 'groups' ? groups(source, draw) : log(source)));
    };
    page.append(head(h('span.row', mk(source, SRC), h('span', {
        'data-title': ''
    }, `${name} 상품수집`)), '상품 주소를 묶어 한 번에 담습니다. 상품 페이지는 크롬 확장이 내 브라우저에서 읽습니다.', btn('엑셀로 만들기', async ()=>{
        await fromExcel(source);
        await draw();
    }, '', {
        ic: 'up'
    }), btn('엑셀 양식', ()=>saveExcel(`${name}_수집양식`, [
            SHEET
        ]), '', {
        ic: 'down'
    }), btn('수집그룹 만들기', ()=>groupModal(source, null, draw), 'primary', {
        ic: 'plus'
    })), body);
    await draw();
    const timer = setInterval(()=>{
        if (tab === 'groups' && !document.querySelector('dialog[open]')) draw().catch(()=>{});
    }, 5000);
    return ()=>clearInterval(timer);
}
async function groups(source, draw) {
    const [list, connection] = await Promise.all([
        get('/api/groups' + qs({
            source
        })),
        get('/api/connection')
    ]), online = connection.extensionSeenAt && Date.now() - Date.parse(connection.extensionSeenAt) < 180e3;
    if (!list.length) return empty('down', '수집그룹이 없습니다', '[수집그룹 만들기]에서 상품 주소를 넣고 시작하세요.');
    const act = (id, what)=>async ()=>{
            await post(`/api/groups/${id}/${what}`);
            await draw();
        };
    const start = (g)=>async ()=>{
            if (!await ask(`'${g.name}' 의 ${g.count - g.done}개를 수집할까요?${online ? '' : '\n\n확장이 아직 연결되지 않았습니다. [내 PC 연결]에서 연결하면 자동으로 시작합니다.'}`, {
                ok: '수집 실행'
            })) return;
            await act(g.id, 'run')();
        };
    return h('div', !online && h('div.note.warn', {
        style: 'margin-bottom:12px'
    }, '크롬 확장이 연결되지 않았습니다. ', h('a', {
        href: '#pc'
    }, '내 PC 연결'), '에서 확장을 설치하고 토큰을 넣어야 수집이 돌아갑니다.'), table([
        '수집그룹명',
        '요청갯수',
        '수집완료',
        '실패',
        '미수집',
        '상태',
        '수집일',
        '완료일',
        '메모',
        '관리'
    ], list.map((g)=>{
        const run = g.status === 'running';
        return h('tr', h('td.l', h('b', g.name)), h('td', g.count), h('td', g.done), h('td', g.failed ? h('span.badge.r', g.failed) : 0), h('td', g.left), h('td', h('span.badge', {
            class: STATE[g.status][1]
        }, STATE[g.status][0])), h('td', time(g.startedAt)), h('td', time(g.doneAt)), h('td.l', g.memo), h('td', h('div.row', {
            style: 'justify-content:center;flex-wrap:nowrap'
        }, run ? btn('정지', act(g.id, 'stop'), 'red') : btn('수집 실행', start(g), 'primary', {
            disabled: g.count === 0 || g.done === g.count
        }), btn('열기', ()=>groupModal(source, g, draw)), btn('복사', act(g.id, 'copy')), btn('삭제', async ()=>{
            if (await ask(`'${g.name}' 그룹을 지울까요? 이미 담은 상품은 남습니다.`, {
                ok: '삭제',
                cls: 'red-f'
            })) {
                await del(`/api/groups/${g.id}`);
                await draw();
            }
        }, 'red', {
            disabled: run
        }))));
    })));
}
async function log(source) {
    const f = {
        status: '',
        from: ago(7),
        to: day(Date.now())
    }, box = h('div'), date = (k, label)=>h('input', {
            type: 'date',
            value: f[k],
            'aria-label': label,
            onchange: (e)=>{
                f[k] = e.target.value;
                load().catch((x)=>toast(x.message, true));
            }
        });
    async function load() {
        const all = await get('/api/collect-log' + qs({
            source,
            from: f.from,
            to: f.to
        })), rows = all.filter((l)=>!f.status || l.status === f.status), n = (s)=>all.filter((l)=>l.status === s).length;
        fill(box, h('div.cards', Object.entries(RESULT).map(([k, [label]], i)=>h('div.stat', {
                style: `--c:${[
                    '#dcfce7',
                    '#fef3c7',
                    '#fee2e2',
                    '#ffe4e6'
                ][i]}`
            }, h('span', label), h('strong', `${num(n(k))}건`)))), h('div.row', {
            style: 'margin-bottom:10px'
        }, seg([
            [
                '',
                '전체'
            ],
            ...Object.entries(RESULT).map(([k, [l]])=>[
                    k,
                    l
                ])
        ], f.status, (v)=>{
            f.status = v;
            load().catch((x)=>toast(x.message, true));
        }), date('from', '시작'), '~', date('to', '끝'), btn('엑셀 내려받기', ()=>saveExcel('수집현황', [
                [
                    '수집시각',
                    '그룹',
                    '상품번호',
                    '상품명',
                    '상태',
                    '사유'
                ],
                ...rows.map((l)=>[
                        time(l.createdAt),
                        l.groupName,
                        l.sourceId,
                        l.name,
                        RESULT[l.status][0],
                        l.reason ?? ''
                    ])
            ]))), rows.length ? table([
            '수집시각',
            '그룹',
            '상품',
            '상태',
            '사유'
        ], rows.slice(0, 500).map((l)=>h('tr', h('td', time(l.createdAt)), h('td', l.groupName || '-'), h('td.l', l.name, h('div', h('small', l.sourceId))), h('td', h('span.badge', {
                class: RESULT[l.status][1]
            }, RESULT[l.status][0])), h('td.l', l.reason ?? '')))) : h('div.empty', '이 기간 기록이 없습니다'));
    }
    await load();
    return box;
}
async function groupModal(source, old, done) {
    const margins = await get('/api/lists/marginTpl'), locked = old?.status === 'running', g = {
        source,
        name: '',
        memo: '',
        useBan: true,
        useRemove: true,
        useConvert: true,
        excludeCheap: false,
        includeForwarder: false,
        translateImages: false,
        minKrw: '',
        maxKrw: '',
        country: 'US',
        ...old
    }, blank = ()=>({
            url: '',
            name: '',
            category: '',
            shipping: '',
            marginTplId: '',
            optionLimit: '',
            memo: ''
        });
    let rows = [
        ...(old?.rows ?? []).map((r)=>({
                ...r,
                optionLimit: r.optionLimit || '',
                shipping: r.shipping ?? ''
            })),
        blank()
    ];
    const box = h('div.tw'), all = {
        shipping: '',
        marginTplId: ''
    };
    const cell = (r, k, props = {})=>h('input', {
            value: r[k] ?? '',
            oninput: (e)=>{
                r[k] = e.target.value;
                if (k === 'url') grow(r);
            },
            ...props
        });
    function grow(r) {
        const many = r.url.split(/[\s,]+/).filter(Boolean);
        if (many.length > 1) {
            r.url = many[0];
            rows.splice(rows.indexOf(r) + 1, 0, ...many.slice(1).map((url)=>({
                    ...blank(),
                    url
                })));
        }
        if (many.length > 1 || rows.at(-1).url && rows.length < MAX) {
            if (rows.at(-1).url) rows.push(blank());
            const at = rows.indexOf(r);
            draw().then(()=>box.querySelectorAll('tbody tr')[at]?.querySelector('input')?.focus());
        }
    }
    async function draw() {
        const line = async (r, i)=>h('tr', h('td', i + 1), h('td.wide', cell(r, 'url', {
                placeholder: EXAMPLE[source],
                'aria-label': '수집 주소'
            })), h('td', {
                style: 'min-width:170px'
            }, await categoryInput(r.category, (v)=>{
                r.category = v;
            })), h('td', cell(r, 'shipping', {
                type: 'number',
                min: 0,
                placeholder: '0 = 무료',
                'aria-label': '배송비'
            })), h('td', select([
                [
                    '',
                    '기본 템플릿'
                ],
                ...margins.map((m)=>[
                        m.id,
                        m.name
                    ])
            ], r.marginTplId, (v)=>{
                r.marginTplId = v;
            }, {
                'aria-label': '마진템플릿'
            })), h('td', cell(r, 'optionLimit', {
                type: 'number',
                min: 0,
                placeholder: '무제한',
                'aria-label': '옵션수'
            })), h('td', cell(r, 'memo', {
                'aria-label': '메모'
            })), h('td', {
                title: r.reason || ''
            }, r.status ? h('span.badge', {
                class: RESULT[r.status][1]
            }, RESULT[r.status][0]) : h('span.badge', '대기'), r.reason && h('div', h('small', r.reason))), h('td', btn('×', ()=>{
                rows = rows.filter((x)=>x !== r);
                if (!rows.length) rows = [
                    blank()
                ];
                return draw();
            }, 'link', {
                'aria-label': '줄 지우기'
            })));
        fill(box, table([
            '',
            '수집 URL',
            '카테고리',
            '배송비',
            '마진템플릿',
            '옵션수',
            '메모',
            '상태',
            ''
        ], await Promise.all(rows.map(line))).firstChild);
    }
    await draw();
    const flag = (k, label, help)=>h('label.choice', h('input', {
            type: 'checkbox',
            checked: g[k],
            onchange: (e)=>{
                g[k] = e.target.checked;
            }
        }), h('span', h('b', label), help && h('small', help))), input = (k, props)=>h('input', {
            value: g[k] ?? '',
            oninput: (e)=>{
                g[k] = e.target.value;
            },
            ...props
        });
    modal({
        title: old ? '수집그룹 열기' : '수집그룹 만들기',
        width: 1120,
        body: [
            locked && h('div.note.warn', '수집 중에는 고칠 수 없습니다. 먼저 정지하세요.'),
            h('div.grid2', field('수집작업 이름 (수집그룹명)', input('name', {
                maxlength: 60
            })), field('그룹 메모', input('memo')), source === 'amazon' && field('나라 (ASIN만 적었을 때)', select([
                [
                    'US',
                    '미국 (amazon.com)'
                ],
                [
                    'JP',
                    '일본 (amazon.co.jp)'
                ]
            ], g.country, (v)=>{
                g.country = v;
            }))),
            h('div.note', `한 그룹에 ${MAX}개까지 넣을 수 있습니다. 주소 여러 개를 한 번에 붙여 넣으면 줄이 자동으로 나뉩니다.`),
            h('div.grid2', flag('useBan', '금지키워드', '든 상품은 담지 않습니다'), flag('useRemove', '제거키워드', '이름에서 그 단어만 뺍니다'), flag('useConvert', '변환단어', '정한 단어로 바꿉니다')),
            h('div.grid2', flag('excludeCheap', '초저가 옵션 제외', '가장 싼 옵션이 다음 가격의 1/3 이하이거나 팔지 않는 옵션 문구가 있으면 뺍니다'), flag('includeForwarder', '배대지 금액 포함', '[판매정보 설정 → 배대지 금액]의 무게별 요금을 배송비에 더합니다'), flag('translateImages', '이미지 번역 수집', '담은 뒤 대표·추가·상세 사진의 외국어를 한국어로 바꿉니다. 하루 100개까지, 내 OpenAI 키의 사용료가 듭니다')),
            h('div.row', h('span.lab', '가격 필터 (원가·원화)'), input('minKrw', {
                type: 'number',
                min: 0,
                placeholder: '최소'
            }), '~', input('maxKrw', {
                type: 'number',
                min: 0,
                placeholder: '최대'
            })),
            h('div.row.note', h('span.lab', '일괄 적용'), h('input', {
                type: 'number',
                min: 0,
                placeholder: '배송비',
                'aria-label': '일괄 배송비',
                oninput: (e)=>{
                    all.shipping = e.target.value;
                }
            }), select([
                [
                    '',
                    '마진템플릿 선택'
                ],
                ...margins.map((m)=>[
                        m.id,
                        m.name
                    ])
            ], '', (v)=>{
                all.marginTplId = v;
            }), btn('전체 행에 적용', ()=>{
                rows.filter((r)=>r.url).forEach((r)=>{
                    if (all.shipping !== '') r.shipping = all.shipping;
                    if (all.marginTplId) r.marginTplId = all.marginTplId;
                });
                return draw();
            }), h('small', '넣은 값만 모든 행에 채웁니다 (빈 행 제외)')),
            box
        ],
        actions: [
            {
                label: '취소'
            },
            {
                label: '저장',
                cls: 'primary',
                disabled: locked,
                run: async ()=>{
                    const r = await post('/api/groups', {
                        ...g,
                        rows,
                        minKrw: +g.minKrw || 0,
                        maxKrw: +g.maxKrw || 0
                    });
                    toast(`✓ 저장했습니다 (${r.count}개)`);
                    await done();
                }
            }
        ]
    });
}
async function fromExcel(source) {
    const rows = await readExcel();
    if (!rows) return;
    const [headRow, ...data] = rows, at = SHEET.map((k)=>headRow.indexOf(k));
    if (at[0] < 0) throw new Error('첫 줄에 "수집URL" 칸이 없습니다. 엑셀 양식을 받아 쓰세요');
    const list = data.map((r)=>({
            url: String(r[at[0]] ?? '').trim(),
            name: r[at[1]] ?? '',
            category: r[at[2]] ?? '',
            shipping: r[at[3]] ?? '',
            optionLimit: r[at[4]] ?? '',
            memo: r[at[5]] ?? ''
        })).filter((r)=>r.url);
    if (!list.length) throw new Error('엑셀에 주소가 없습니다');
    for(let i = 0; i < list.length; i += MAX)await post('/api/groups', {
        source,
        name: `엑셀 ${day(Date.now())}${list.length > MAX ? ` (${i / MAX + 1})` : ''}`,
        rows: list.slice(i, i + MAX)
    });
    toast(`✓ ${list.length}개로 ${Math.ceil(list.length / MAX)}개 그룹을 만들었습니다`);
}
