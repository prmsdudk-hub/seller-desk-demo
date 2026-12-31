import { h, fill, btn, icon, get, qs, seg, won, num, day, ago, MK, SRC, toast } from '../ui.js';
import { lineChart } from '../parts.js';
const EVERY = 5 * 60e3;
const month = (y, m)=>day(new Date(y, m, 1, 12));
function ranges() {
    const t = new Date(), y = t.getFullYear(), m = t.getMonth(), today = day(t);
    return [
        [
            '오늘',
            today,
            today
        ],
        [
            '어제',
            ago(1),
            ago(1)
        ],
        [
            '최근 7일',
            ago(6),
            today
        ],
        [
            '최근 30일',
            ago(29),
            today
        ],
        [
            '최근 90일',
            ago(89),
            today
        ],
        [
            '이번 달',
            month(y, m),
            today
        ],
        [
            '지난 달',
            month(y, m - 1),
            day(new Date(y, m, 0, 12))
        ]
    ];
}
const state = {
    label: '최근 30일',
    from: '',
    to: '',
    weekly: false
};
export async function dashboard(page) {
    const profile = await get('/api/settings/profile'), period = h('div.row', {
        style: 'margin:14px 0'
    }), body = h('div');
    if (state.label) [, state.from, state.to] = ranges().find(([l])=>l === state.label);
    const custom = (k)=>h('input', {
            type: 'date',
            value: state[k],
            'aria-label': k === 'from' ? '시작 날짜' : '끝 날짜',
            onchange: (e)=>{
                state.label = '';
                state[k] = e.target.value;
                refresh();
            }
        });
    const drawPeriod = ()=>fill(period, h('span.lab', '기간'), ranges().map(([l, from, to])=>btn(l, async ()=>{
                Object.assign(state, {
                    label: l,
                    from,
                    to
                });
                drawPeriod();
                await load();
            }, `round ${state.label === l ? 'on' : ''}`)), custom('from'), '~', custom('to'));
    const refresh = ()=>{
        drawPeriod();
        load().catch((e)=>toast(e.message, true));
    };
    async function load() {
        if (state.from > state.to) throw new Error('시작 날짜가 끝 날짜보다 늦습니다');
        draw(await get('/api/dashboard' + qs({
            from: state.from,
            to: state.to
        })));
    }
    function draw(d) {
        const c = d.cards, label = state.label || '고른 기간', names = Object.fromEntries(Object.entries(MK).map(([k, v])=>[
                k,
                v[2]
            ])), sources = Object.fromEntries(Object.entries(SRC).map(([k, v])=>[
                k,
                v[2]
            ]));
        const card = (ic, title, value, sub, color)=>h('div.stat', {
                style: `--c:${color}`
            }, h('span', icon(ic, 15), title), h('strong', value), sub && h('em', sub));
        const wait = (ic, title, sub, href)=>h('a.queue', {
                href
            }, icon(ic), h('span.grow', h('b', title), h('small', sub)), icon('chev', 15));
        const chart = (title, sub, series, n)=>lineChart({
                title,
                sub,
                axis: d.axis,
                series,
                names: n,
                weekly: state.weekly
            });
        fill(body, h('div.cards', card('truck', '신규주문 (전체)', `${num(c.newOrders)}건`, '', '#dcfce7'), card('box', '발송 대기', `${num(c.toShip)}건`, '', '#fef3c7'), card('chart', `매출 · ${label}`, won(c.sales), `실매출 ${won(c.netSales)} · 취소 ${won(c.cancelled)}`, '#dbeafe'), card('coin', `실마진 · ${label}`, c.margin === null ? '입력 없음' : won(c.margin), `구매가 입력 ${c.bought}건 / 주문 ${c.orders}건`, '#ccfbf1'), card('tag', '등록 상품', `${num(c.products)}개`, '내 PC에 저장된 상품', '#fee2e2')), h('div.card.col', h('div.row', h('h2', '처리 대기 큐'), h('a.right', {
            href: '#orders/new'
        }, '전체 보기 →')), h('div.row', wait('bell', `신규주문 ${num(c.newOrders)}건`, '발주확인 필요', '#orders/new'), wait('truck', `발송 대기 ${num(c.toShip)}건`, '송장 등록 필요', '#orders/ready'), wait('box', `등록 상품 ${num(c.products)}개`, '내 셀러 카탈로그', '#products'))), h('div.row', {
            style: 'margin-bottom:12px'
        }, h('h2', '현황 그래프'), seg([
            [
                false,
                '일별'
            ],
            [
                true,
                '주별'
            ]
        ], state.weekly, (v)=>{
            state.weekly = v;
            draw(d);
        }), h('span.muted.right', `${new Date(d.at).toLocaleTimeString('ko-KR', {
            hour: '2-digit',
            minute: '2-digit'
        })} 기준 · 5분마다 갱신`)), d.charts.visit ? chart('마켓별 유입수', '고객이 상품 상세페이지를 본 수 · 여기서 올린 상품 기준 · 같은 사람이 1분 안에 다시 본 것은 1번', d.charts.visit, names) : h('section.card', h('h3', '마켓별 유입수'), h('p.muted', '상품 페이지를 본 사람 수는 인터넷에 떠 있는 서버가 있어야 셀 수 있습니다. 이 앱은 내 PC에서만 돌아서 세지 못합니다. 각 마켓 판매자센터의 통계를 보세요.')), chart('마켓별 주문수', '결제일 기준 · 이 앱에 모은 주문', d.charts.orders, names), chart('마켓별 등록수', '이 앱에서 마켓에 올린 상품 (지금 등록된 것)', d.charts.upload, names), chart('소싱처별 수집수', '이 앱에 새로 담은 상품', d.charts.collect, sources));
    }
    const today = new Date().toLocaleDateString('ko-KR', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        weekday: 'short'
    });
    page.append(h('div.page-head', h('div', h('p.muted', '셀러 어드민'), h('h1', profile.name ? `안녕하세요, ${profile.name}님` : '안녕하세요'), h('p', `오늘은 ${today}`)), btn('새로고침', load, 'big', {
        ic: 'sync'
    })), period, body);
    drawPeriod();
    await load();
    const timer = setInterval(()=>load().catch(()=>{}), EVERY);
    return ()=>clearInterval(timer);
}
