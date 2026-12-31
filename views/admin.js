import { h, fill, btn, get, post, del, toast, modal, ask, field, select, tabs, head, table, empty, day, time } from '../ui.js';
import { me } from '../session.js';
import { LEVELS } from './notices.js';
const COLOR = {
    pending: 'y',
    active: 'g',
    rejected: '',
    stopped: 'r'
};
const FILTERS = [
    [
        'all',
        '전체',
        ()=>true
    ],
    [
        'pending',
        '승인 대기',
        (m)=>m.status === 'pending'
    ],
    [
        'want',
        '요금제 신청',
        (m)=>m.wantPlan
    ],
    [
        'active',
        '이용 중',
        (m)=>m.open
    ],
    [
        'ended',
        '기간 끝남',
        (m)=>m.status === 'active' && !m.open
    ],
    [
        'stopped',
        '정지·거절',
        (m)=>[
                'stopped',
                'rejected'
            ].includes(m.status)
    ]
];
const planName = (id)=>me.plans.find((p)=>p.id === id)?.name ?? '-';
export async function admin(page) {
    let list = [], filter = 'all';
    const members = h('div'), notices = h('div');
    const load = async ()=>{
        list = await get('/api/admin/members');
        draw();
        dispatchEvent(new Event('members'));
    };
    const act = async (m, body, text)=>{
        await post(`/api/admin/members/${m.id}`, body);
        toast(`✓ ${text}`);
        await load();
    };
    const sure = (m, action, text, label)=>async ()=>{
            if (await ask(text, {
                ok: label,
                cls: 'red-f'
            })) await act(m, {
                action
            }, `${m.name} 회원을 ${label}했습니다`);
        };
    function period(m, action) {
        let plan = m.wantPlan ?? m.plan;
        const days = h('input', {
            type: 'number',
            min: 1,
            max: 3650,
            value: action === 'approve' ? 3 : 30
        }), title = action === 'approve' ? '가입 승인' : '기간 늘리기';
        modal({
            title: `${title} · ${m.name}`,
            body: [
                field('요금제', select(me.plans.map((p)=>[
                        p.id,
                        `${p.name} (${p.price.toLocaleString()}원/월)`
                    ]), plan, (v)=>{
                    plan = v;
                })),
                field('쓸 수 있는 날 수', days, action === 'approve' ? '처음 가입하면 3일 무료 체험입니다' : '남은 기간에 더합니다')
            ],
            actions: [
                {
                    label: '취소'
                },
                {
                    label: title,
                    cls: 'primary',
                    run: ()=>act(m, {
                            action,
                            plan,
                            days: Number(days.value)
                        }, `${title}을 마쳤습니다`)
                }
            ]
        });
    }
    const code = (m)=>async ()=>{
            const r = await post(`/api/admin/members/${m.id}/code`);
            modal({
                title: '비밀번호를 정하는 코드',
                body: [
                    h('p', `${m.name} 회원에게 이 코드를 알려 주세요. 하루 동안 한 번만 쓸 수 있습니다.`),
                    h('input', {
                        value: r.code,
                        readonly: true,
                        onfocus: (e)=>e.target.select()
                    })
                ],
                actions: [
                    {
                        label: '닫기'
                    }
                ]
            });
        };
    const buttons = (m)=>m.admin ? h('span.muted', '관리자') : h('div.row', {
            style: 'flex-wrap:nowrap'
        }, [
            'pending',
            'rejected'
        ].includes(m.status) && btn('승인', ()=>period(m, 'approve'), 'primary'), m.status === 'pending' && btn('거절', sure(m, 'reject', `${m.name} 회원의 가입 신청을 거절할까요?`, '거절'), 'red'), m.status === 'active' && btn('기간 늘리기', ()=>period(m, 'extend')), m.status === 'active' && btn('정지', sure(m, 'stop', `${m.name} 회원을 정지할까요? 바로 쓸 수 없게 됩니다. 자료는 지워지지 않습니다.`, '정지'), 'red'), m.status === 'stopped' && btn('정지 풀기', ()=>act(m, {
                action: 'resume'
            }, '정지를 풀었습니다')), m.status === 'rejected' && btn('신청 지우기', async ()=>{
            if (await ask('거절한 신청을 지울까요? 같은 아이디로 다시 신청할 수 있게 됩니다.', {
                ok: '지우기',
                cls: 'red-f'
            })) {
                await del(`/api/admin/members/${m.id}`);
                await load();
            }
        }), !me.demo && m.status !== 'rejected' && btn('비밀번호 코드', code(m)));
    function draw() {
        const rows = list.filter(FILTERS.find(([k])=>k === filter)[2]);
        fill(members, tabs(FILTERS.map(([k, l, f])=>[
                k,
                l,
                list.filter(f).length
            ]), filter, (k)=>{
            filter = k;
            draw();
        }), rows.length ? table([
            '이름',
            '상태',
            '처리',
            '아이디',
            '요금제',
            '이용 끝나는 날',
            '신청한 요금제',
            '남긴 말',
            '가입 신청'
        ], rows.map((m)=>h('tr', h('td', h('b', m.name)), h('td', h('span.badge', {
                class: COLOR[m.status]
            }, m.status === 'active' && !m.open ? '기간 끝남' : m.statusName)), h('td', buttons(m)), h('td', m.loginId), h('td', m.admin ? '-' : m.planName), h('td', m.until ? day(m.until) : '-'), h('td', m.wantPlan ? h('span.badge.b', planName(m.wantPlan)) : '-'), h('td', m.note || '-'), h('td', time(m.createdAt)))), 'plain') : empty('user', '해당하는 회원이 없습니다', ''));
    }
    async function loadNotices() {
        const all = await get('/api/notices');
        fill(notices, h('div.row', h('h2', '공지'), btn('공지 쓰기', ()=>write({}), 'primary right')), all.length ? h('div.col', all.map((n)=>h('div.card.row', {
                style: 'margin:0'
            }, h('span.badge', {
                class: LEVELS[n.level][1]
            }, LEVELS[n.level][0]), h('div.grow', h('b', n.title), h('div.muted', time(n.createdAt))), btn('고치기', ()=>write(n)), btn('지우기', async ()=>{
                if (await ask('이 공지를 지울까요?', {
                    ok: '지우기',
                    cls: 'red-f'
                })) {
                    await del(`/api/admin/notices/${n.id}`);
                    await loadNotices();
                }
            }, 'red')))) : h('p.muted', '아직 쓴 공지가 없습니다.'));
    }
    function write(n) {
        const v = {
            id: n.id,
            level: n.level ?? 'normal'
        }, title = h('input', {
            value: n.title ?? '',
            maxlength: 100
        }), body = h('textarea', {
            value: n.body ?? '',
            style: 'min-height:200px'
        });
        modal({
            title: n.id ? '공지 고치기' : '공지 쓰기',
            width: 680,
            body: [
                field('중요도', select(Object.entries(LEVELS).map(([k, [l]])=>[
                        k,
                        l
                    ]), v.level, (x)=>{
                    v.level = x;
                })),
                field('제목', title),
                field('내용', body, '줄을 바꾼 대로 보입니다')
            ],
            actions: [
                {
                    label: '취소'
                },
                {
                    label: '저장',
                    cls: 'primary',
                    run: async ()=>{
                        await post('/api/admin/notices', {
                            ...v,
                            title: title.value,
                            body: body.value
                        });
                        toast('✓ 공지를 저장했습니다');
                        await loadNotices();
                    }
                }
            ]
        });
    }
    page.append(head('회원 관리', '가입 신청을 승인하거나 거절하고, 이용 기간과 요금제를 정합니다.', btn('새로고침', load, '', {
        ic: 'sync'
    })), members, h('hr'), notices);
    await Promise.all([
        load(),
        loadNotices()
    ]);
}
