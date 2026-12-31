import { h, fill, btn, get, post, del, toast, modal, ask, select, field, seg, head, empty, picker, time, mk, mkName, table } from '../ui.js';
import { resultModal } from '../parts.js';
const MARKETS = [
    'smartstore',
    'coupang',
    'st11',
    'gmarket',
    'cafe24'
], HOSTS = {
    naver: '네이버 메일',
    gmail: '구글 지메일'
};
const HELP = {
    naver: '네이버 메일 → 환경설정 → POP3/IMAP 설정에서 IMAP을 켜고, 네이버 ID 보안설정에서 [애플리케이션 비밀번호]를 만들어 넣으세요.',
    gmail: '구글 계정 → 보안 → 2단계 인증을 켠 뒤 [앱 비밀번호]를 만들어 넣으세요.'
};
const VIEW = {
    todo: (m)=>!m.done,
    unread: (m)=>!m.read,
    done: (m)=>m.done,
    all: ()=>true
};
export async function mail(page) {
    const f = {
        market: '',
        view: 'todo',
        q: ''
    }, accBox = h('div'), box = h('div.card');
    let accounts = [], mails = [];
    const load = async ()=>{
        [accounts, mails] = await Promise.all([
            get('/api/mail/accounts'),
            get('/api/mail')
        ]);
        drawAccounts();
        draw();
    };
    const sync = async ()=>{
        if (!accounts.length) throw new Error('먼저 메일을 연결해 주세요');
        const { results } = await post('/api/mail/sync');
        await load();
        const bad = results.filter((r)=>!r.ok);
        if (bad.length) resultModal('메일 가져오기', results);
        else toast(`✓ 새 메일 ${results.reduce((n, r)=>n + r.added, 0)}통`);
    };
    const connect = ()=>{
        const v = {
            provider: 'naver',
            email: '',
            password: '',
            label: ''
        }, help = h('div.note', HELP.naver);
        modal({
            title: '메일 연결',
            body: [
                field('메일 종류', select(Object.entries(HOSTS), 'naver', (x)=>{
                    v.provider = x;
                    help.textContent = HELP[x];
                })),
                help,
                field('메일 주소', h('input', {
                    type: 'email',
                    autocomplete: 'off',
                    oninput: (e)=>{
                        v.email = e.target.value.trim();
                    }
                })),
                field('앱 비밀번호', h('input', {
                    type: 'password',
                    autocomplete: 'new-password',
                    oninput: (e)=>{
                        v.password = e.target.value;
                    }
                }), '평소 쓰는 로그인 비밀번호가 아니라 메일 앱 전용 비밀번호입니다. 이 PC에서만 풀리게 잠가 저장합니다.'),
                field('이름표 (선택)', h('input', {
                    oninput: (e)=>{
                        v.label = e.target.value;
                    }
                }))
            ],
            actions: [
                {
                    label: '취소'
                },
                {
                    label: '연결',
                    cls: 'primary',
                    run: async ()=>{
                        await post('/api/mail/accounts', v);
                        toast('✓ 연결했습니다');
                        await load();
                        sync().catch((e)=>toast(e.message, true));
                    }
                }
            ]
        });
    };
    const drawAccounts = ()=>fill(accBox, accounts.length ? h('div.card.col', accounts.map((a)=>h('div.row', h('b', a.label || a.email), h('span.muted', `${HOSTS[a.provider]} · 마지막 확인 ${time(a.checkedAt)}`), a.error && h('span.badge.r', {
                title: a.error
            }, a.error), h('span.right', btn('연결 끊기', async ()=>{
                if (await ask(`${a.email} 연결을 끊을까요? 이 앱에 모은 메일도 지워집니다. 메일함은 그대로입니다.`, {
                    ok: '연결 끊기',
                    cls: 'red-f'
                })) {
                    await del(`/api/mail/accounts/${a.id}`);
                    await load();
                }
            }, 'red'))))) : h('div.card', empty('mail', '연결한 메일이 없습니다', '네이버 메일이나 지메일을 앱 비밀번호로 연결하면 마켓이 보낸 메일만 여기에 모입니다.', btn('메일 연결', connect, 'primary', {
            ic: 'plus'
        }))));
    function draw() {
        const of = (m)=>mails.filter((x)=>(!m || x.market === m) && !x.done).length, rows = mails.filter((m)=>(!f.market || m.market === f.market) && VIEW[f.view](m) && (!f.q || `${m.subject} ${m.from} ${m.fromName}`.toLowerCase().includes(f.q.toLowerCase()))), p = picker(rows.map((m)=>m.id)), chosen = ()=>{
            if (!p.set.size) throw new Error('메일을 먼저 선택하세요');
            return p.list();
        };
        const done = (v)=>async ()=>{
                await post('/api/mail/done', {
                    ids: chosen(),
                    done: v
                });
                await load();
            };
        const row = (m)=>p.row(h('tr', {
                style: m.read ? '' : 'font-weight:700'
            }, h('td', p.box(m.id)), h('td', mk(m.market)), h('td', h('span.badge', m.kind)), h('td.l.wide', btn(m.subject || '(제목 없음)', ()=>read(m), 'link')), h('td.l', m.fromName || m.from, m.fromName && h('div', h('small', m.from))), h('td', time(m.date)), h('td', h('span.badge', {
                class: m.done ? 'g' : 'y'
            }, m.done ? '처리완료' : '처리 전'))), m.id);
        fill(box, h('div.row', {
            style: 'margin-bottom:12px'
        }, [
            '',
            ...MARKETS
        ].map((m)=>btn(h('span.row', m ? [
                mk(m),
                mkName(m)
            ] : '전체', h('b', of(m))), ()=>{
                f.market = m;
                draw();
            }, f.market === m ? 'on' : ''))), h('div.row', {
            style: 'margin-bottom:12px'
        }, seg([
            [
                'todo',
                '처리 전'
            ],
            [
                'unread',
                '안 읽음'
            ],
            [
                'done',
                '처리완료'
            ],
            [
                'all',
                '전체'
            ]
        ], f.view, (v)=>{
            f.view = v;
            draw();
        }), btn('처리완료로', done(true), 'green'), btn('처리 전으로', done(false)), btn('메일함에서 삭제', async ()=>{
            const ids = chosen();
            if (await ask(`고른 메일 ${ids.length}통을 실제 메일함에서도 지웁니다. 진행할까요?`, {
                ok: '삭제',
                cls: 'red-f'
            })) {
                await post('/api/mail/remove', {
                    ids
                });
                await load();
            }
        }, 'red'), h('span.right.row', h('input', {
            value: f.q,
            placeholder: '제목·보낸 사람 검색 (Enter)',
            'aria-label': '메일 검색',
            onchange: (e)=>{
                f.q = e.target.value;
                draw();
            }
        }), btn('새로고침', sync, '', {
            ic: 'sync'
        }))), rows.length ? table([
            h('th', p.all),
            '마켓',
            '종류',
            '제목',
            '보낸 사람',
            '받은 때',
            '상태'
        ], rows.map(row)) : empty('mail', '마켓 메일이 없습니다', accounts.length ? '1분마다 새 메일을 확인합니다.' : '먼저 메일을 연결해 주세요.'));
    }
    function read(m) {
        if (!m.read) {
            m.read = true;
            post('/api/mail/read', {
                ids: [
                    m.id
                ]
            }).then(draw, (e)=>toast(e.message, true));
        }
        modal({
            title: m.subject || '(제목 없음)',
            width: 760,
            body: [
                h('small', `${m.fromName} <${m.from}> · ${time(m.date)}`),
                h('div.card', {
                    style: 'white-space:pre-line;overflow-wrap:anywhere'
                }, m.text || '(글이 없습니다)')
            ],
            actions: [
                {
                    label: '닫기'
                },
                {
                    label: m.done ? '처리 전으로' : '처리완료',
                    cls: 'primary',
                    run: async ()=>{
                        await post('/api/mail/done', {
                            ids: [
                                m.id
                            ],
                            done: !m.done
                        });
                        await load();
                    }
                }
            ]
        });
    }
    page.append(head('스토어 메일', '내 메일함에서 마켓(스마트스토어·쿠팡·11번가·지마켓/옥션·카페24)이 보낸 메일만 모아 봅니다. 최근 90일치를 보관합니다.', btn('메일 연결', connect, 'primary', {
        ic: 'plus'
    })), accBox, box);
    await load();
}
