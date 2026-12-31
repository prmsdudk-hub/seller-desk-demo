import { h, fill, btn, get, post, del, toast, modal, ask, select, field, check, head, empty, num, time, mk, mkName, table, saveExcel, readExcel } from '../ui.js';
import { jobStatus, resultModal } from '../parts.js';
const STATE = {
    ok: [
        '연결됨',
        'g'
    ],
    error: [
        '오류',
        'r'
    ],
    untested: [
        '확인 전',
        'y'
    ]
};
const CENTER = {
    coupang: 'https://wing.coupang.com/',
    smartstore: 'https://sell.smartstore.naver.com/',
    st11: 'https://soffice.11st.co.kr/',
    esm: 'https://www.esmplus.com/',
    cafe24: 'https://eclogin.cafe24.com/Shop/'
};
const badge = (a)=>h('span.badge', {
        class: STATE[a.status][1],
        title: a.error || ''
    }, STATE[a.status][0]);
export async function market(page, tab = 'accounts') {
    await (tab === 'status' ? status : accounts)(page);
}
async function accounts(page) {
    const [markets, businesses, addresses] = await Promise.all([
        get('/api/markets'),
        get('/api/lists/business'),
        get('/api/lists/address')
    ]);
    let now = markets[0].id, list = [], people = businesses;
    const box = h('div');
    const load = async ()=>{
        [list, people] = await Promise.all([
            get('/api/accounts'),
            get('/api/lists/business')
        ]);
        draw();
    };
    const quick = async (a, c)=>{
        await post('/api/accounts', {
            id: a.id,
            market: a.market,
            label: a.label,
            businessId: a.businessId,
            addressId: a.addressId,
            active: a.active,
            values: {},
            ...c
        });
        await load();
    };
    const test = async (a)=>{
        try {
            const r = await post(`/api/accounts/${a.id}/test`);
            toast(`✓ ${a.label} 연결 성공 ${r.detail}`);
        } finally{
            await load();
        }
    };
    function draw() {
        const m = markets.find((x)=>x.id === now), mine = list.filter((a)=>a.market === now), secret = m.fields.filter((f)=>!f.secret && !f.value), add = ()=>accountModal(m, null, people, addresses, load);
        const row = (a, i)=>h('tr', h('td', i + 1), h('td.l', h('b', a.label)), h('td', select([
                [
                    '',
                    '선택 안 함'
                ],
                ...people.map((b)=>[
                        b.id,
                        b.name
                    ])
            ], a.businessId, (v)=>quick(a, {
                    businessId: v
                }).catch((e)=>toast(e.message, true)), {
                'aria-label': '사업자'
            })), h('td', select([
                [
                    '',
                    '기본 출고지'
                ],
                ...addresses.filter((x)=>!x.market || x.market === now).map((x)=>[
                        x.id,
                        x.name
                    ])
            ], a.addressId, (v)=>quick(a, {
                    addressId: v
                }).catch((e)=>toast(e.message, true)), {
                'aria-label': '출고지'
            })), secret.map((f)=>h('td', a.values[f.key] || '—')), h('td', badge(a)), h('td', h('input', {
                type: 'checkbox',
                checked: a.active !== false,
                'aria-label': '사용',
                onchange: (e)=>quick(a, {
                        active: e.target.checked
                    }).catch((x)=>toast(x.message, true))
            })), h('td', time(a.checkedAt)), h('td', h('div.row', {
                style: 'flex-wrap:nowrap'
            }, m.can.includes('connect') && linkButtons(a, load), CENTER[a.market] && h('a.btn', {
                href: CENTER[a.market],
                target: '_blank',
                rel: 'noopener noreferrer',
                title: '셀러센터를 새 탭으로 엽니다(로그인은 직접)'
            }, '바로가기'), btn('연결 테스트', ()=>test(a)), btn('수정', ()=>accountModal(m, a, people, addresses, load)), btn('삭제', async ()=>{
                if (await ask(`'${a.label}' 계정을 지울까요? 마켓에 올린 상품은 그대로 남습니다.`, {
                    ok: '삭제',
                    cls: 'red-f'
                })) {
                    const r = await del(`/api/accounts/${a.id}`);
                    if (r.note) toast(r.note, true);
                    await load();
                }
            }, 'red'))));
        fill(box, h('div.card.row', {
            role: 'tablist'
        }, markets.map((x)=>h('button.pickm', {
                type: 'button',
                role: 'tab',
                'aria-selected': String(x.id === now),
                class: x.id === now ? 'on' : '',
                onclick: ()=>{
                    now = x.id;
                    draw();
                }
            }, mk(x.id), h('span', h('b', x.name), h('small', x.ready ? `계정 ${list.filter((a)=>a.market === x.id).length}개` : '연결 준비 중'))))), h('div.card.row', {
            style: 'background:linear-gradient(120deg,#fff,#eff6ff)'
        }, mk(now), h('div.grow', h('h2', m.name, ' ', h('span.badge.b', `활성 ${mine.filter((a)=>a.active !== false).length}`)), h('p.muted', `${m.name}에 연결된 판매자 계정과 출고지를 관리합니다.`)), btn('계정 추가', add, 'primary big', {
            ic: 'plus',
            disabled: !m.ready
        })), !m.ready ? empty('link', `${m.name}은(는) 아직 연결할 수 없습니다`, '이 앱에 이 마켓의 연결 파일이 없습니다. 상품은 엑셀로 내보내 판매자센터에서 올릴 수 있습니다.') : mine.length ? table([
            '#',
            '마켓 표시명',
            '사업자',
            '출고지',
            ...secret.map((f)=>f.label),
            '상태',
            '사용',
            '마지막 확인',
            '관리'
        ], mine.map(row)) : empty('user', `${m.name}에 연결된 계정이 없습니다`, '계정을 추가하면 이 마켓으로 상품을 올리고 주문을 모을 수 있습니다.', btn('계정 추가', add, 'primary', {
            ic: 'plus'
        })), h('div.note', {
            style: 'margin-top:16px'
        }, '한 마켓에 스토어를 여러 개 등록하면 상품을 나눠 올릴 수 있습니다. 비밀값은 이 PC에서만 풀리게 잠가서 저장하고, 화면에는 다시 보여 주지 않습니다.'));
    }
    page.append(head('마켓 설정', '마켓별 계정 · API 인증 · 출고지/반품지', btn('사업자', ()=>businessModal(load), '', {
        ic: 'user'
    }), btn('엑셀로 계정 등록', ()=>excelAccounts(markets, load), '', {
        ic: 'up'
    })), box);
    await load();
}
function accountModal(m, old, people, addresses, done) {
    const values = old ? {} : Object.fromEntries(m.fields.filter((f)=>f.value).map((f)=>[
            f.key,
            f.value
        ])), doc = {
        label: old?.label ?? '',
        businessId: old?.businessId ?? '',
        addressId: old?.addressId ?? ''
    };
    const box = (f)=>{
        const i = h('input.grow', {
            type: f.secret ? 'password' : 'text',
            autocomplete: f.secret ? 'new-password' : 'off',
            name: `mk-${f.key}`,
            placeholder: f.secret && old?.values[f.key] ? '저장됨 — 바꿀 때만 넣으세요' : '',
            value: f.secret ? '' : old?.values[f.key] ?? values[f.key] ?? '',
            oninput: (e)=>{
                values[f.key] = e.target.value;
            }
        });
        return field(f.label + (f.required ? ' *' : ''), h('span.row', {
            style: 'flex-wrap:nowrap'
        }, i, f.secret && btn('보기', ()=>{
            i.type = i.type === 'password' ? 'text' : 'password';
        })), f.help);
    };
    const save = async ()=>{
        const a = await post('/api/accounts', {
            id: old?.id,
            market: m.id,
            active: old?.active,
            ...doc,
            values
        });
        await done();
        return a;
    };
    modal({
        title: `${m.name} 계정 ${old ? '수정' : '추가'}`,
        body: [
            field('마켓 표시명 (관리용) *', h('input', {
                value: doc.label,
                autocomplete: 'off',
                placeholder: '예: 메인스토어',
                oninput: (e)=>{
                    doc.label = e.target.value;
                }
            })),
            h('div.grid2', m.fields.map(box)),
            h('div.grid2', field('사업자', select([
                [
                    '',
                    '선택 안 함'
                ],
                ...people.map((b)=>[
                        b.id,
                        b.name
                    ])
            ], doc.businessId, (v)=>{
                doc.businessId = v;
            })), field('출고지', select([
                [
                    '',
                    '기본 출고지'
                ],
                ...addresses.filter((x)=>!x.market || x.market === m.id).map((x)=>[
                        x.id,
                        x.name
                    ])
            ], doc.addressId, (v)=>{
                doc.addressId = v;
            }), '[판매정보 설정 → 출고지 관리]에서 만듭니다'))
        ],
        actions: [
            {
                label: '취소'
            },
            {
                label: '저장하고 연결 테스트',
                run: async ()=>{
                    const a = await save();
                    try {
                        const r = await post(`/api/accounts/${a.id}/test`);
                        toast(`✓ 연결 성공 ${r.detail}`);
                    } catch (e) {
                        toast(`저장은 됐지만 연결이 안 됩니다: ${e.message}`, true);
                    }
                    await done();
                }
            },
            {
                label: '저장',
                cls: 'primary',
                run: async ()=>{
                    await save();
                    toast('✓ 저장했습니다');
                }
            }
        ]
    });
}
const linkButtons = (a, done)=>a.values.refreshToken ? [
        btn('분류 고르기', ()=>choicesModal(a, done)),
        btn('연결 해제', ()=>unlink(a, done), 'red')
    ] : btn('카페24 연결', ()=>connectModal(a, done), 'primary');
async function unlink(a, done) {
    if (!await ask('연결 정보를 이 PC에서 바로 지웁니다. 다시 쓰려면 카페24에서 다시 동의해야 합니다.', {
        ok: '연결 해제',
        cls: 'red-f'
    })) return;
    try {
        await post(`/api/accounts/${a.id}/disconnect`);
        toast('✓ 연결을 끊었습니다');
    } finally{
        await done();
    }
}
async function connectModal(a, done) {
    const { url } = await post(`/api/accounts/${a.id}/connect`), back = h('input.grow', {
        placeholder: 'http://localhost:4610/?code=…&state=…',
        autocomplete: 'off',
        'aria-label': '돌아온 주소'
    });
    const finish = async ()=>{
        const text = back.value.trim(), q = URL.canParse(text) ? new URL(text).searchParams : new URLSearchParams();
        if (!q.get('state')) throw new Error('돌아온 주소를 그대로 붙여 넣으세요');
        await post('/api/connect/finish', {
            state: q.get('state'),
            code: q.get('code'),
            error: q.get('error')
        });
        toast('✓ 카페24를 연결했습니다');
    };
    modal({
        title: '카페24 연결',
        width: 640,
        body: [
            h('p', '1. 아래 단추를 눌러 카페24에 로그인하고 권한에 동의하세요.'),
            h('div', h('a.btn.primary', {
                href: url,
                target: '_blank',
                rel: 'noopener noreferrer'
            }, '카페24 동의 화면 열기')),
            h('p', '2. 새 창에 "연결했습니다"가 나오면 끝입니다. 이 창은 닫으세요.'),
            field('앱으로 돌아오지 못했다면 새 창의 주소를 그대로 붙여 넣으세요(1분 안에)', back)
        ],
        actions: [
            {
                label: '닫기'
            },
            {
                label: '붙여 넣은 주소로 마치기',
                cls: 'primary',
                run: finish
            }
        ],
        onclose: ()=>done().catch((e)=>toast(e.message, true))
    });
}
async function choicesModal(a, done) {
    const { shops, categories } = await get(`/api/accounts/${a.id}/choices`), values = {
        shopNo: a.values.shopNo || shops[0]?.id || '',
        categoryNo: a.values.categoryNo || ''
    }, was = {
        ...values
    };
    const category = select([
        [
            '',
            '분류 없이 올리기'
        ],
        ...categories.map((c)=>[
                c.id,
                c.name
            ])
    ], values.categoryNo, (v)=>{
        values.categoryNo = v;
    });
    const pickShop = (v)=>{
        const same = v === was.shopNo;
        Object.assign(values, {
            shopNo: v,
            categoryNo: same ? was.categoryNo : ''
        });
        category.value = values.categoryNo;
        category.disabled = !same;
    };
    modal({
        title: '상품 분류 고르기',
        body: [
            shops.length > 1 && field('쇼핑몰', select(shops.map((s)=>[
                    s.id,
                    s.name
                ]), values.shopNo, pickShop), '바꾸면 저장한 뒤 그 쇼핑몰의 분류를 다시 고릅니다. 상품을 올리거나 주문을 모은 뒤에는 바꿀 수 없습니다'),
            field('상품 분류', category, '이 계정으로 올리는 상품이 들어갈 분류입니다. 상품마다 다르게 하려면 상품의 카테고리에 카페24 번호를 적으세요')
        ],
        actions: [
            {
                label: '취소'
            },
            {
                label: '저장',
                cls: 'primary',
                run: async ()=>{
                    await post('/api/accounts', {
                        id: a.id,
                        market: a.market,
                        label: a.label,
                        businessId: a.businessId,
                        addressId: a.addressId,
                        active: a.active,
                        values
                    });
                    toast('✓ 저장했습니다');
                    await done();
                    if (values.shopNo !== was.shopNo) await choicesModal({
                        ...a,
                        values: {
                            ...a.values,
                            ...values
                        }
                    }, done);
                }
            }
        ]
    });
}
async function businessModal(done) {
    let list = await get('/api/lists/business');
    const box = h('div.col');
    let from = null;
    list = [
        ...list
    ].sort((a, b)=>(a.order ?? 0) - (b.order ?? 0));
    const save = async (items)=>{
        if (items.length) await post('/api/lists/business', {
            items
        });
        list = (await get('/api/lists/business')).sort((a, b)=>(a.order ?? 0) - (b.order ?? 0));
        draw();
    };
    const drop = (to)=>{
        const l = [
            ...list
        ], [x] = l.splice(from, 1);
        l.splice(to, 0, x);
        return save(l.map((b, order)=>({
                ...b,
                order
            })));
    };
    const draw = ()=>fill(box, list.length ? list.map((b, i)=>h('div.row', {
                draggable: 'true',
                ondragstart: ()=>{
                    from = i;
                },
                ondragover: (e)=>e.preventDefault(),
                ondrop: ()=>drop(i).catch((e)=>toast(e.message, true))
            }, '⠿', h('input.grow', {
                value: b.name,
                'aria-label': '사업자 이름',
                onchange: (e)=>save([
                        {
                            ...b,
                            name: e.target.value
                        }
                    ]).catch((x)=>toast(x.message, true))
            }), btn('삭제', async ()=>{
                await post('/api/lists/business/remove', {
                    ids: [
                        b.id
                    ]
                });
                await save([]);
            }, 'red'))) : h('p.muted', '등록된 사업자가 없습니다. 아래 [사업자 추가]를 눌러 시작하세요.'));
    draw();
    modal({
        title: '사업자 관리',
        body: [
            h('p.muted', '사업자를 추가하고 이름을 정하세요. ⠿ 를 끌어 순서를 바꿉니다. 바꾸면 바로 저장되고, 계정마다 고를 수 있습니다.'),
            box,
            h('div', btn('사업자 추가', ()=>save([
                    {
                        name: `사업자 ${list.length + 1}`,
                        order: list.length
                    }
                ]), '', {
                ic: 'plus'
            }))
        ],
        actions: [
            {
                label: '완료',
                cls: 'primary'
            }
        ],
        onclose: ()=>done().catch((e)=>toast(e.message, true))
    });
}
function excelAccounts(markets, done) {
    let m = markets.find((x)=>x.ready);
    const cols = ()=>[
            '마켓 표시명',
            ...m.fields.map((f)=>f.label)
        ];
    modal({
        title: '엑셀로 계정 등록',
        body: [
            field('마켓', select(markets.filter((x)=>x.ready).map((x)=>[
                    x.id,
                    x.name
                ]), m.id, (v)=>{
                m = markets.find((x)=>x.id === v);
            })),
            h('div.note.warn', '엑셀에 비밀값이 그대로 적힙니다. 등록이 끝나면 그 파일은 지우세요.'),
            h('div.row', btn('엑셀 양식', ()=>saveExcel(`${m.name}_계정양식`, [
                    cols()
                ]), '', {
                ic: 'down'
            }), btn('엑셀 올리기', async ()=>{
                const r = await readExcel();
                if (!r) return;
                const at = cols().map((c)=>r[0].indexOf(c)), out = [];
                if (at[0] < 0) throw new Error(`${m.name} 양식이 아닙니다`);
                for (const row of r.slice(1).filter((x)=>x[at[0]])){
                    const label = String(row[at[0]]);
                    try {
                        await post('/api/accounts', {
                            market: m.id,
                            label,
                            values: Object.fromEntries(m.fields.map((f, i)=>[
                                    f.key,
                                    String(row[at[i + 1]] ?? '')
                                ]))
                        });
                        out.push({
                            account: label,
                            ok: true
                        });
                    } catch (e) {
                        out.push({
                            account: label,
                            ok: false,
                            reason: e.message
                        });
                    }
                }
                await done();
                resultModal('계정 등록 결과', out);
            }, 'primary', {
                ic: 'up'
            }))
        ]
    });
}
async function status(page) {
    const box = h('div');
    async function load() {
        const list = await get('/api/market-status');
        fill(box, list.length ? table([
            '마켓',
            '계정',
            '상태',
            '올린 상품',
            '기다리는 상품',
            '마지막 등록',
            '마지막 확인',
            '오류',
            ''
        ], list.map((a)=>h('tr', h('td', h('span.row', mk(a.market), mkName(a.market))), h('td.l', a.label), h('td', badge(a)), h('td', num(a.uploaded)), h('td', num(a.waiting)), h('td', time(a.lastUpload)), h('td', time(a.checkedAt)), h('td.l', a.error || '—'), h('td', btn('연결 테스트', async ()=>{
                try {
                    await post(`/api/accounts/${a.id}/test`);
                    toast('✓ 연결 성공');
                } finally{
                    await load();
                }
            }))))) : empty('link', '연결된 마켓이 없습니다', '[마켓 계정 설정]에서 계정을 먼저 추가하세요.', h('a.btn', {
            href: '#market/accounts'
        }, '마켓 계정 설정')));
    }
    page.append(head('마켓 연동 현황', '계정마다 연결 상태와 이 앱에서 올린 상품 수를 봅니다. 다른 곳에서 올린 상품은 세지 않습니다.', btn('업로드 현황 보기', jobStatus, '', {
        ic: 'chart'
    }), btn('새로고침', load, '', {
        ic: 'sync'
    })), box);
    await load();
}
