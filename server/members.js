import { AppError, notFound } from './db.js';
import { route } from './http.js';
const DAY = 864e5, TRIAL_DAYS = 3, MAX_DAYS = 3650, MAX_PENDING = 200, MAX_NOTICE = 20000;
const ALL = [
    'taobao',
    'amazon',
    'ali'
];
export const PLANS = [
    {
        id: 'allImage',
        name: '올인원 + 이미지 번역',
        price: 249000,
        sources: ALL,
        images: true,
        best: true
    },
    {
        id: 'all',
        name: '올인원',
        price: 199000,
        sources: ALL,
        images: false
    },
    {
        id: 'basicImage',
        name: '베이직 + 이미지 번역',
        price: 149000,
        sources: [
            'taobao'
        ],
        images: true
    }
];
const STATUS = {
    pending: '승인 대기',
    active: '이용 중',
    rejected: '거절',
    stopped: '정지'
};
const planOf = (id)=>PLANS.find((p)=>p.id === id) ?? (()=>{
        throw new AppError('없는 요금제입니다');
    })();
export const isOpen = (m, now = Date.now())=>m?.status === 'active' && (Boolean(m.admin) || Date.parse(m.until) > now);
export function gate(me, method, path, body, now = Date.now()) {
    if (path === '/api/me' || path.startsWith('/api/auth/')) return;
    if (!me) throw new AppError('로그인하세요', 401);
    if (me.status !== 'active') throw new AppError(me.status === 'pending' ? '관리자 승인을 기다리는 중입니다' : '이용할 수 없는 계정입니다', 403);
    if (path.startsWith('/api/admin/')) {
        if (!me.admin) throw new AppError('관리자만 쓸 수 있습니다', 403);
        return;
    }
    if (path === '/api/plan' || path.startsWith('/api/notices')) return;
    if (!isOpen(me, now)) throw new AppError('이용 기간이 끝났습니다. [요금제·구독]에서 신청해 주세요', 403);
    const plan = planOf(me.plan), makes = method === 'POST' && [
        '/api/groups',
        '/api/collect/import'
    ].includes(path);
    if (makes && !plan.sources.includes(body?.source)) throw new AppError(`${plan.name} 요금제에서는 이 소싱처를 쓸 수 없습니다`, 403);
    if (makes && body?.translateImages && !plan.images) throw new AppError(`${plan.name} 요금제에는 이미지 번역 수집이 없습니다`, 403);
}
export function makeMembers(db, now = Date.now) {
    const get = (id)=>db.get('member', id) ?? (()=>{
            throw notFound('회원', id);
        })();
    const show = ({ pass, reset, ...m })=>({
            ...m,
            open: isOpen(m, now()),
            statusName: STATUS[m.status],
            planName: planOf(m.plan).name
        });
    const later = (from, days)=>{
        const n = Number(days);
        if (!Number.isInteger(n) || n < 1 || n > MAX_DAYS) throw new AppError('기간은 1일부터 넣으세요');
        return new Date(from + n * DAY).toISOString();
    };
    const byLogin = (loginId)=>db.list('member').find((m)=>m.loginId === String(loginId ?? '').trim().toLowerCase());
    function check({ loginId, name }) {
        const id = String(loginId ?? '').trim().toLowerCase(), who = String(name ?? '').trim();
        if (!/^[a-z0-9][a-z0-9_-]{3,19}$/.test(id)) throw new AppError('아이디는 영어 소문자와 숫자로 4~20자입니다');
        if (!who || who.length > 30) throw new AppError('이름을 30자 안으로 넣으세요');
        if (byLogin(id)) throw new AppError('이미 쓰는 아이디입니다');
        if (db.list('member').filter((m)=>m.status === 'pending').length >= MAX_PENDING) throw new AppError('지금은 가입 신청이 많아 받을 수 없습니다', 429);
        return {
            loginId: id,
            name: who
        };
    }
    function signup(input, more = {}) {
        return db.put('member', {
            ...check(input),
            note: String(input.note ?? '').slice(0, 200),
            admin: false,
            status: 'pending',
            plan: PLANS[0].id,
            until: null,
            wantPlan: null,
            ...more
        });
    }
    const ACTS = {
        approve: [
            [
                'pending',
                'rejected'
            ],
            (m, x)=>({
                    status: 'active',
                    plan: planOf(x.plan ?? m.plan).id,
                    until: later(now(), x.days ?? TRIAL_DAYS),
                    approvedAt: db.now()
                })
        ],
        reject: [
            [
                'pending'
            ],
            ()=>({
                    status: 'rejected'
                })
        ],
        stop: [
            [
                'active'
            ],
            ()=>({
                    status: 'stopped'
                })
        ],
        resume: [
            [
                'stopped'
            ],
            ()=>({
                    status: 'active'
                })
        ],
        extend: [
            [
                'active'
            ],
            (m, x)=>({
                    plan: planOf(x.plan ?? m.plan).id,
                    until: later(Math.max(now(), Date.parse(m.until) || 0), x.days),
                    wantPlan: null
                })
        ]
    };
    function decide(id, { action, ...x }) {
        const m = get(id), act = Object.hasOwn(ACTS, action) ? ACTS[action] : null;
        if (!act) throw new AppError('모르는 처리입니다');
        if (m.admin) throw new AppError('관리자 계정은 여기서 바꿀 수 없습니다');
        if (!act[0].includes(m.status)) throw new AppError(`지금은 할 수 없는 처리입니다(${STATUS[m.status]})`);
        return db.patch('member', id, act[1](m, x));
    }
    function remove(id) {
        if (get(id).status !== 'rejected') throw new AppError('거절한 신청만 지울 수 있습니다');
        db.remove('member', id);
    }
    return {
        get,
        find: (id)=>db.get('member', id),
        byLogin,
        show,
        check,
        signup,
        decide,
        remove,
        list: ()=>db.list('member').map(show).reverse(),
        want: (id, plan)=>db.patch('member', id, {
                wantPlan: planOf(plan).id
            })
    };
}
const LEVELS = [
    'normal',
    'important',
    'urgent'
];
function makeNotices(db) {
    const readBy = (id)=>new Set(db.get('noticeRead', id)?.ids ?? []);
    return {
        list: (me)=>{
            const read = readBy(me.id);
            return db.list('notice').reverse().map((n)=>({
                    ...n,
                    read: read.has(n.id)
                }));
        },
        read (me, ids) {
            const all = db.list('notice').map((n)=>n.id);
            db.put('noticeRead', {
                id: me.id,
                ids: ids === 'all' ? all : all.filter((id)=>readBy(me.id).has(id) || ids?.includes(id))
            });
        },
        save ({ id, title, body, level }) {
            const t = String(title ?? '').trim(), b = String(body ?? '').trim();
            if (!t || t.length > 100 || !b || b.length > MAX_NOTICE) throw new AppError('제목(100자까지)과 내용을 넣으세요');
            return db.put('notice', {
                ...id && (db.get('notice', id) ?? (()=>{
                    throw notFound('공지', id);
                })()),
                title: t,
                body: b,
                level: LEVELS.includes(level) ? level : LEVELS[0]
            });
        },
        remove: (id)=>db.remove('notice', id)
    };
}
export function memberRoutes(db, members, extra = {}) {
    const notices = makeNotices(db), ok = {
        ok: true
    };
    return [
        route('GET', '/api/me', ({ me })=>({
                mode: 'site',
                member: me ? members.show(me) : null,
                plans: PLANS,
                waiting: me?.admin ? members.list().filter((m)=>m.status === 'pending' || m.wantPlan).length : 0,
                ...extra
            })),
        route('POST', '/api/plan', ({ me, body })=>members.show(members.want(me.id, body.plan))),
        route('GET', '/api/notices', ({ me })=>notices.list(me)),
        route('POST', '/api/notices/read', ({ me, body })=>{
            notices.read(me, body.ids);
            return ok;
        }),
        route('POST', '/api/admin/notices', ({ body })=>notices.save(body)),
        route('DELETE', '/api/admin/notices/:id', ({ params: [id] })=>{
            notices.remove(id);
            return ok;
        }),
        route('GET', '/api/admin/members', ()=>members.list()),
        route('POST', '/api/admin/members/:id', ({ params: [id], body })=>members.show(members.decide(id, body))),
        route('DELETE', '/api/admin/members/:id', ({ params: [id] })=>{
            members.remove(id);
            return ok;
        })
    ];
}
