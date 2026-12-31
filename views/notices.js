import { h, fill, btn, get, post, modal, check, head, empty, day } from '../ui.js';
export const LEVELS = {
    normal: [
        '일반',
        ''
    ],
    important: [
        '중요',
        'y'
    ],
    urgent: [
        '긴급',
        'r'
    ]
};
const HIDE = 'notice-hidden-day', today = ()=>day(Date.now());
function reader(list) {
    const box = h('div.notices');
    let at = Math.max(0, list.findIndex((n)=>!n.read));
    const read = async (ids)=>{
        await post('/api/notices/read', {
            ids
        });
        list = list.map((n)=>ids === 'all' || ids.includes(n.id) ? {
                ...n,
                read: true
            } : n);
        draw();
    };
    const badge = (n)=>h('span.badge', {
            class: LEVELS[n.level][1]
        }, LEVELS[n.level][0]), go = (i)=>()=>{
            at = Math.min(list.length - 1, Math.max(0, i));
            draw();
        };
    function draw() {
        const n = list[at], left = list.filter((x)=>!x.read).length;
        fill(box, h('div.col', btn(`모두 읽음 (안 읽은 공지 ${left}건)`, ()=>read('all'), '', {
            disabled: !left
        }), list.map((x, i)=>h('button.notice', {
                type: 'button',
                class: i === at ? 'on' : '',
                onclick: go(i)
            }, badge(x), h('b', x.title), h('small', `${day(x.createdAt)} · ${x.read ? '읽음' : '안 읽음'}`)))), h('article.col', h('h3', n.title), h('small', day(n.createdAt)), h('div', {
            style: 'white-space:pre-wrap;line-height:1.7'
        }, n.body), h('div.row', !n.read && btn('확인', ()=>read([
                n.id
            ]), 'primary'), h('span.right.row', btn('이전', go(at - 1)), `${at + 1} / ${list.length}`, btn('다음', go(at + 1))))));
    }
    draw();
    return box;
}
export async function notices(page) {
    const list = await get('/api/notices');
    page.append(head('공지사항', '관리자가 알리는 소식입니다.'), list.length ? h('div.card', reader(list)) : empty('bell', '아직 공지가 없습니다', ''));
}
export async function openNotices() {
    if (localStorage.getItem(HIDE) === today()) return;
    const list = await get('/api/notices');
    if (list.some((n)=>!n.read)) modal({
        title: '공지사항',
        width: 860,
        body: [
            reader(list),
            check('오늘 하루 보지 않음', false, (on)=>{
                if (on) localStorage.setItem(HIDE, today());
                else localStorage.removeItem(HIDE);
            })
        ],
        actions: [
            {
                label: '닫기'
            }
        ]
    });
}
