import { h, fill, btn, get, post, put, toast, ask, field, head, tabs, empty, num, day, time, icon, SRC } from '../ui.js';
import { me, isSite, loadMe } from '../session.js';
import { logout } from './auth.js';
const FRESH = 180e3;
export async function notifications(page) {
    let tab = 'all', list = [];
    const box = h('div'), KINDS = [
        [
            'all',
            '전체'
        ],
        [
            'order',
            '주문'
        ],
        [
            'inquiry',
            '문의'
        ],
        [
            'system',
            '시스템'
        ]
    ];
    const load = async ()=>{
        list = await get('/api/notifications');
        draw();
    }, of = (k)=>list.filter((n)=>k === 'all' || n.kind === k);
    const draw = ()=>{
        const rows = of(tab);
        fill(box, tabs(KINDS.map(([k, l])=>[
                k,
                l,
                of(k).filter((n)=>!n.read).length
            ]), tab, (t)=>{
            tab = t;
            draw();
        }), rows.length ? h('div.col', rows.map((n)=>h('div.card.row', {
                style: `margin:0;${n.read ? 'opacity:.65' : ''}`
            }, h('span.badge', {
                class: n.kind === 'order' ? 'b' : n.kind === 'inquiry' ? 'y' : ''
            }, KINDS.find(([k])=>k === n.kind)?.[1] ?? '시스템'), h('div.grow', h('b', n.title), h('div.muted', n.text)), h('small', time(n.createdAt)), !n.read && btn('읽음', async ()=>{
                await post('/api/notifications/read', {
                    ids: [
                        n.id
                    ]
                });
                await load();
            }), btn('×', async ()=>{
                await post('/api/notifications/remove', {
                    ids: [
                        n.id
                    ]
                });
                await load();
            }, 'link', {
                'aria-label': '알림 지우기'
            })))) : empty('bell', '알림이 없습니다', '새 주문·문의와 마켓 작업 결과가 여기에 모입니다.'));
    };
    page.append(head('알림 센터', '', btn('모두 읽음', async ()=>{
        await post('/api/notifications/read', {
            ids: 'all'
        });
        await load();
    }), btn('모두 지우기', async ()=>{
        if (await ask('알림을 모두 지울까요?', {
            ok: '지우기',
            cls: 'red-f'
        })) {
            await post('/api/notifications/remove', {
                ids: 'all'
            });
            await load();
        }
    }), btn('새로고침', load, '', {
        ic: 'sync'
    })), box);
    await load();
}
export async function pc(page) {
    const box = h('div');
    async function load() {
        const [c, k] = await Promise.all([
            get('/api/connection'),
            get('/api/keys')
        ]), on = c.extensionSeenAt && Date.now() - Date.parse(c.extensionSeenAt) < FRESH, code = `${location.origin}#${c.token}`, shown = h('input.grow', {
            type: 'password',
            readonly: true,
            value: code,
            autocomplete: 'off',
            'aria-label': '연결 토큰'
        });
        const block = (color, ic, title, state, ...rest)=>h('div.card.row', {
                style: `align-items:flex-start;border-color:${color}55;background:linear-gradient(120deg,#fff,${color}14)`
            }, h('span', {
                style: `background:${color};color:#fff;border-radius:12px;width:56px;height:56px;display:grid;place-items:center;flex:none`
            }, icon(ic, 28)), h('div.grow.col', h('h3', title, ' ', state), rest));
        fill(box, block('#2563eb', 'down', '상품 담기 크롬 확장', h('span.badge', {
            class: on ? 'g' : 'r'
        }, on ? '연결됨' : '연결 안 됨'), h('p', '타오바오·아마존·알리익스프레스 상품을 내 크롬으로 읽어 상품 관리에 담습니다. 따로 설치하는 PC 프로그램은 없습니다.'), h('ol', {
            style: 'margin:0;padding-left:20px'
        }, h('li', '크롬 주소창에 ', h('code', 'chrome://extensions'), ' 를 넣고 엽니다.'), h('li', '오른쪽 위 [개발자 모드]를 켭니다.'), isSite() ? h('li', me.demo ? '확장 파일을 받아' : h('a', {
            href: '/api/extension',
            download: ''
        }, '확장 파일 받기'), ' 압축을 풀고, [압축해제된 확장 프로그램을 로드합니다]에서 그 폴더를 고릅니다.') : h('li', '[압축해제된 확장 프로그램을 로드합니다]를 누르고 이 앱 폴더 안의 ', h('b', 'extension'), ' 폴더를 고릅니다.'), h('li', '확장 아이콘을 누르고 아래 연결 토큰을 붙여 넣습니다.')), h('div.row', h('span.lab', '연결 토큰'), shown, btn('보기', ()=>{
            shown.type = shown.type === 'password' ? 'text' : 'password';
        }), btn('복사', async ()=>{
            await navigator.clipboard.writeText(code);
            toast('✓ 복사했습니다');
        }, 'primary', {
            ic: 'copy'
        }), btn('새로 만들기', async ()=>{
            if (await ask('토큰을 새로 만들면 지금 연결된 확장은 끊깁니다. 진행할까요?', {
                ok: '새로 만들기'
            })) {
                await post('/api/connection/new-token');
                await load();
            }
        })), h('small', `마지막 연결 ${time(c.extensionSeenAt)}`)), block('#7c3aed', 'star', 'AI 기능 (번역 · 상품명 · 검수 · 사진)', h('span.badge', {
            class: k.values.openai ? 'g' : ''
        }, k.values.openai ? '키 저장됨' : '미설정'), h('p', '내 OpenAI API 키로 돌아갑니다. 사용한 만큼 OpenAI에서 요금이 나옵니다. ChatGPT 구독과는 다른 요금입니다.'), h('div.row', h('a.btn', {
            href: '#profile'
        }, '키 넣기'), k.values.openai && btn('연결 확인', async ()=>{
            const r = await post('/api/keys/test-ai');
            toast(`✓ 연결됐습니다 (모델 ${r.models.length ?? r.models}개)`);
        }))));
    }
    page.append(head('내 PC 연결', '상품을 담는 크롬 확장과 AI 연결을 관리합니다.', btn('새로고침', load, '', {
        ic: 'sync'
    })), box);
    await load();
}
async function subscribe(page) {
    const m = me.member, names = Object.fromEntries(Object.entries(SRC).map(([k, v])=>[
            k,
            v[2]
        ]));
    const pick = (p)=>async ()=>{
            if (!await ask(`${p.name} 요금제를 신청할까요?\n여기서는 돈이 나가지 않습니다. 관리자가 확인한 뒤 이용 기간을 늘려 줍니다.`, {
                ok: '신청'
            })) return;
            await post('/api/plan', {
                plan: p.id
            });
            await loadMe();
            toast('✓ 신청했습니다. 관리자가 확인하면 기간이 늘어납니다');
            fill(page);
            await subscribe(page);
        };
    const lines = (p)=>[
            `${p.sources.map((s)=>names[s]).join('·')} 수집`,
            p.images ? '수집할 때 이미지 자동 번역 (하루 100개 상품)' : '이미지 자동 번역 없음',
            '마켓 등록·주문·문의 관리',
            'AI 상품명·옵션명·검수',
            '키워드 분석·스카우트'
        ];
    page.append(head('요금제·구독', '처음 가입하면 3일 무료 체험을 한 번 쓸 수 있습니다. 이 화면에서는 결제하지 않습니다.'), h('div.card.row', h('div.grow', h('h3', m.admin ? '관리자 계정' : `현재 구독 · ${m.planName}`), h('p.muted', m.admin ? '기간 제한 없이 모든 기능을 씁니다' : m.open ? `${day(m.until)}까지 쓸 수 있습니다` : '이용 기간이 끝났습니다. 아래에서 요금제를 신청해 주세요')), m.wantPlan && h('span.badge.y', `${me.plans.find((p)=>p.id === m.wantPlan)?.name} 신청함 · 확인 기다리는 중`)), h('div.plans', me.plans.map((p)=>h('div.card.col', {
            class: p.best ? 'best' : ''
        }, h('h2', p.name), h('strong', `${num(p.price)}원`, h('small', ' / 월')), m.admin ? null : btn(m.wantPlan === p.id ? '신청함' : '이 요금제 신청', pick(p), p.best ? 'primary' : '', {
            disabled: m.wantPlan === p.id
        }), h('ul', lines(p).map((l)=>h('li', l)))))));
}
export async function plan(page) {
    if (isSite()) return subscribe(page);
    const [d, groups, accounts, mails] = await Promise.all([
        get('/api/dashboard'),
        get('/api/groups'),
        get('/api/accounts'),
        get('/api/mail/accounts')
    ]);
    const card = (t, v, c)=>h('div.stat', {
            style: `--c:${c}`
        }, h('span', t), h('strong', v), h('em', '한도 없음'));
    page.append(head('요금제·사용량', '이 앱은 내 PC에서 도는 내 프로그램이라 요금제와 예치금이 없습니다.'), h('div.cards', card('저장된 상품', `${num(d.cards.products)}개`, '#dbeafe'), card('수집그룹', `${num(groups.length)}개`, '#dcfce7'), card('마켓 계정', `${num(accounts.length)}개`, '#fef3c7'), card('연결한 메일', `${num(mails.length)} / 10개`, '#fee2e2')), h('div.card.col', h('h3', '따로 돈이 들 수 있는 것'), h('ul', {
        style: 'margin:0;padding-left:20px'
    }, h('li', 'AI 번역·상품명·검수·사진: OpenAI API 사용료'), h('li', '메시지 발송: 솔라피 문자 요금'), h('li', '네이버 검색광고·네이버 쇼핑 검색·환율·통관부호 조회: 무료 (하루 호출 한도 있음)'))));
}
export async function profile(page) {
    const [mine, k] = await Promise.all([
        get('/api/settings/profile'),
        get('/api/keys')
    ]), values = {}, groups = Map.groupBy(k.fields, (f)=>f.group), name = h('input', {
        value: mine.name ?? '',
        maxlength: 30
    });
    const box = (f)=>field(f.label, h('input', {
            type: f.secret ? 'password' : 'text',
            autocomplete: f.secret ? 'new-password' : 'off',
            name: `sd-${f.key}`,
            value: f.secret ? '' : k.values[f.key],
            placeholder: f.secret && k.values[f.key] ? '저장됨 — 바꿀 때만 넣으세요' : '',
            oninput: (e)=>{
                values[f.key] = e.target.value;
            }
        }));
    page.append(head('내 정보', isSite() ? `아이디 ${me.member.loginId} · 자료는 회원마다 따로 잠가서 저장합니다.` : '이름과 연결 키는 이 PC에만 저장됩니다.', isSite() && !me.demo && btn('로그아웃', logout)), h('div.card.col', field('이름 (화면 인사말)', name), h('div', btn('저장', async ()=>{
        await put('/api/settings/profile', {
            name: name.value.trim()
        });
        toast('✓ 저장했습니다');
    }, 'primary'))), h('div.card.col', h('h2', '연결 키'), h('p.muted', '필요한 기능의 키만 넣으면 됩니다. 비밀값은 잠가서 저장하고 다시 보여 주지 않습니다.'), [
        ...groups
    ].map(([g, fields])=>h('fieldset', {
            style: 'border:1px solid var(--line);border-radius:10px;padding:14px'
        }, h('legend', h('b', g)), h('div.grid2', fields.map(box)))), h('div', btn('연결 키 저장', async ()=>{
        await put('/api/keys', values);
        toast('✓ 저장했습니다');
        fill(page);
        await profile(page);
    }, 'primary'))));
}
const STEPS = [
    [
        '1. 판매정보 설정',
        '배송 정책과 마진 템플릿을 먼저 만드세요. 배송 정책이 없으면 판매가가 계산되지 않습니다.',
        'sales'
    ],
    [
        '2. 크롬 확장 연결',
        '내 PC 연결 화면의 순서대로 확장을 설치하고 토큰을 넣으세요.',
        'pc'
    ],
    [
        '3. 상품 담기',
        '상품수집에서 수집그룹을 만들고 주소를 넣은 뒤 [수집 실행]을 누르세요. 한 그룹에 50개까지 됩니다.',
        'collect/taobao'
    ],
    [
        '4. 다듬기',
        '상품 관리에서 이름·옵션·가격을 고치고 [검수 완료]로 표시하세요. 잠근 상품은 지워지거나 동기화되지 않습니다.',
        'products'
    ],
    [
        '5. 마켓 연결',
        '마켓 계정 설정에 API 키를 넣고 [연결 테스트]를 하세요. 카테고리 번호는 판매정보 설정 → 카테고리에 한 번만 적으면 됩니다.',
        'market/accounts'
    ],
    [
        '6. 올리기',
        '상품 관리에서 상품을 고르고 [마켓 업로드]를 누르세요. 처음에는 1개만 올려 판매자센터에서 확인하는 것이 안전합니다.',
        'products'
    ],
    [
        '7. 주문 처리',
        '주문/CS 관리에서 [주문수집] → [발주확인] → 송장 넣기 → [발송처리] 순서입니다.',
        'orders'
    ]
];
export function guide(page) {
    page.append(head('사용 안내', '처음이면 위에서 아래로 따라 하세요.'), h('div.col', STEPS.map(([t, text, href])=>h('div.card.row', {
            style: 'margin:0'
        }, h('div.grow', h('h3', t), h('p.muted', text)), h('a.btn', {
            href: '#' + href
        }, '열기')))));
}
