import { h, fill, btn, get, post, modal, ask, num, time, table } from '../ui.js';
const RUN = {
    running: [
        '진행 중',
        'b'
    ],
    done: [
        '끝',
        'g'
    ],
    stopped: [
        '정지',
        'y'
    ]
}, ROW = {
    ok: [
        '성공',
        'g'
    ],
    fail: [
        '실패',
        'r'
    ]
};
const REFRESH_MS = 3000;
const ASK = (n)=>`선택한 ${n}개를 원본 페이지에서 다시 읽어 원가·배송비·옵션·재고(품절)를 맞춥니다.\n상품명·사진·상세·카테고리와 직접 적은 판매가는 그대로 둡니다. 직접 적은 원가와 재고는 원본 값으로 돌아갑니다.\n크롬 확장이 연결돼 있어야 돌아가고, 마켓에는 [마켓 동기화]를 눌러야 반영됩니다.`;
export async function resync(ctx) {
    const ids = ctx.chosen();
    if (!ctx.policies.length) {
        location.hash = 'sales/shipPolicy';
        throw new Error('배송 정책을 먼저 만드세요. 배송 정책 화면으로 옮겼습니다');
    }
    if (!await ask(ASK(ids.length), {
        ok: '다시 받기'
    })) return;
    await post('/api/resync', {
        ids
    });
    await resyncStatus();
}
function detail(run) {
    const rows = run.rows.map((x)=>{
        const [label, color] = ROW[x.status] ?? [
            '기다림',
            ''
        ];
        return h('tr', h('td', x.code), h('td.l', x.name), h('td', h('span.badge', {
            class: color
        }, label)), h('td.l', x.reason ?? ''));
    });
    modal({
        title: `수집동기화 ${time(run.createdAt)}`,
        width: 760,
        body: table([
            '상품코드',
            '상품',
            '결과',
            '내용'
        ], rows)
    });
}
export async function resyncStatus() {
    const box = h('div.col'), count = (run, status)=>run.rows.filter((x)=>(x.status ?? '') === status).length;
    const line = (run)=>h('tr', h('td', time(run.createdAt)), h('td', h('span.badge', {
            class: RUN[run.status][1]
        }, RUN[run.status][0])), h('td', num(run.rows.length)), h('td', count(run, 'ok')), h('td', count(run, 'fail')), h('td', count(run, '')), h('td', h('div.row', {
            style: 'justify-content:center'
        }, btn('자세히', ()=>detail(run)), run.status === 'running' && btn('정지', async ()=>{
            await post(`/api/resync/${run.id}/stop`);
            await draw();
        }, 'red'))));
    async function draw() {
        const list = await get('/api/resync');
        fill(box, list.length ? table([
            '시작',
            '상태',
            '전체',
            '성공',
            '실패',
            '남음',
            ''
        ], list.map(line)) : h('p.muted', '아직 기록이 없습니다. 상품을 체크하고 [상품수집동기화]를 눌러 보세요.'));
    }
    await draw();
    const timer = setInterval(()=>draw().catch(()=>{}), REFRESH_MS);
    modal({
        title: '수집동기화 현황',
        width: 820,
        body: [
            h('p.muted', '원본 페이지에서 다시 받아 원가·배송비·재고를 맞춘 기록입니다. 최근 30건, 30일 보관.'),
            box
        ],
        onclose: ()=>clearInterval(timer)
    });
}
