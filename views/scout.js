import { h, fill, btn, get, post, del, toast, modal, ask, select, field, head, tabs, empty, picker, won, num, time, table } from '../ui.js';
const STATE = {
    running: [
        '● 찾는 중',
        'b'
    ],
    done: [
        '완료',
        'g'
    ],
    stopped: [
        '정지',
        'y'
    ]
}, WORD = {
    wait: [
        '대기',
        ''
    ],
    ok: [
        '완료',
        'g'
    ],
    fail: [
        '실패',
        'r'
    ]
};
const out = (label, href)=>h('a.btn', {
        href,
        target: '_blank',
        rel: 'noopener noreferrer'
    }, label);
export async function scout(page) {
    let tab = 'groups', q = '', opened = null, list = [];
    const box = h('div');
    const load = async ()=>{
        list = await get('/api/scout');
        draw();
    };
    const search = h('input', {
        placeholder: '수집그룹명·키워드 검색 (Enter)',
        'aria-label': '스카우트 검색',
        onchange: (e)=>{
            q = e.target.value.trim();
            draw();
        }
    });
    function draw() {
        if (opened) {
            const d = list.find((x)=>x.id === opened);
            if (d) return fill(box, detail(d, ()=>{
                opened = null;
                draw();
            }, load));
            opened = null;
        }
        const hit = list.filter((d)=>!q || d.name.includes(q) || d.keywords.some((k)=>k.word.includes(q)));
        fill(box, tabs([
            [
                'groups',
                '수집그룹'
            ],
            [
                'history',
                '키워드 이력'
            ]
        ], tab, (t)=>{
            tab = t;
            draw();
        }), !hit.length ? empty('bag', '키워드 수집그룹 없음', '[수집그룹 만들기]에서 키워드를 넣으면 네이버 쇼핑의 해외직구 상품을 모아 옵니다.') : tab === 'groups' ? table([
            '수집그룹명',
            '키워드',
            '쪽수',
            '찾은 상품',
            '원본 적음',
            '상태',
            '만든 날',
            '관리'
        ], hit.map(groupRow)) : table([
            '키워드',
            '수집그룹',
            '찾은 상품',
            '상태',
            '사유',
            '날짜'
        ], hit.flatMap((d)=>d.keywords.filter((k)=>!q || k.word.includes(q) || d.name.includes(q)).map((k)=>h('tr', h('td.l', k.word), h('td.l', d.name), h('td', num(k.count)), h('td', h('span.badge', {
                    class: WORD[k.status][1]
                }, WORD[k.status][0])), h('td.l', k.reason ?? ''), h('td', time(d.createdAt)))))));
    }
    function groupRow(d) {
        const act = (what)=>async ()=>{
                await post(`/api/scout/${d.id}/${what}`);
                await load();
            };
        return h('tr', h('td.l', h('b', d.name)), h('td', `${d.keywords.filter((k)=>k.status !== 'wait').length} / ${d.keywords.length}`), h('td', d.pages), h('td', num(d.items.length)), h('td', num(d.items.filter((i)=>i.sourceUrl).length)), h('td', h('span.badge', {
            class: STATE[d.status][1]
        }, STATE[d.status][0])), h('td', time(d.createdAt)), h('td', h('div.row', {
            style: 'justify-content:center'
        }, btn('열기', ()=>{
            opened = d.id;
            draw();
        }, 'primary'), d.status === 'running' ? btn('정지', act('stop'), 'red') : d.keywords.some((k)=>k.status !== 'ok') && btn('이어서', act('run')), btn('삭제', async ()=>{
            if (await ask(`'${d.name}' 을(를) 지울까요?`, {
                ok: '삭제',
                cls: 'red-f'
            })) {
                await del(`/api/scout/${d.id}`);
                await load();
            }
        }, 'red'))));
    }
    function create() {
        const f = {
            name: '',
            keywords: '',
            pages: 1
        };
        modal({
            title: '스카우트 수집그룹 만들기',
            body: [
                field('수집그룹 이름', h('input', {
                    oninput: (e)=>{
                        f.name = e.target.value;
                    }
                })),
                field('키워드 (줄바꿈이나 쉼표로 나눔 · 최대 50개)', h('textarea', {
                    oninput: (e)=>{
                        f.keywords = e.target.value;
                    }
                })),
                field('키워드마다 볼 쪽수', select([
                    [
                        1,
                        '1쪽 (100개)'
                    ],
                    [
                        2,
                        '2쪽 (200개)'
                    ],
                    [
                        3,
                        '3쪽 (300개)'
                    ]
                ], 1, (v)=>{
                    f.pages = +v;
                }))
            ],
            actions: [
                {
                    label: '취소'
                },
                {
                    label: '만들고 시작',
                    cls: 'primary',
                    run: async ()=>{
                        await post('/api/scout', f);
                        toast('찾기 시작했습니다');
                        await load();
                    }
                }
            ]
        });
    }
    page.append(head(h('span', '스카우트 (대량 소싱) ', h('span.badge.b', 'NEW')), '키워드마다 네이버 쇼핑에서 해외직구로 팔리는 상품을 찾고, 원본 주소를 적어 수집그룹으로 넘깁니다. 한 그룹에 키워드 50개 · 1~3쪽', search, btn('수집그룹 만들기', create, 'primary', {
        ic: 'plus'
    })), h('div.note', {
        style: 'margin-bottom:12px'
    }, '네이버 공식 자료에는 리뷰 수와 구매 수가 없어서, 팔린 상품만 골라 주지는 못합니다. 원본 상품은 [사진으로 찾기]로 직접 확인해 주소를 붙여 넣어야 합니다.'), box);
    await load();
    const timer = setInterval(()=>{
        if (list.some((d)=>d.status === 'running') && !document.querySelector('dialog[open]') && !(document.activeElement?.tagName === 'INPUT')) load().catch(()=>{});
    }, 3000);
    return ()=>clearInterval(timer);
}
function detail(d, back, load) {
    const n = h('span.muted'), p = picker(d.items.map((i)=>i.id), (s)=>{
        n.textContent = `${s.size}개 선택 · 전체 ${num(d.items.length)}개`;
    }), chosen = ()=>{
        if (!p.set.size) throw new Error('상품을 먼저 선택하세요');
        return p.list();
    };
    const row = (i)=>p.row(h('tr', h('td', p.box(i.id)), h('td', h('img.thumb', {
            src: i.image,
            alt: '',
            loading: 'lazy',
            referrerpolicy: 'no-referrer'
        })), h('td.l.wide', h('a', {
            href: i.link,
            target: '_blank',
            rel: 'noopener noreferrer'
        }, i.name), h('div', h('small', `${i.shop} · ${i.category}`))), h('td', i.keyword), h('td.r', won(i.price)), h('td', h('div.row', {
            style: 'flex-wrap:nowrap'
        }, out('사진으로 찾기', `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(i.image)}`), out('알리에서 찾기', `https://ko.aliexpress.com/w/wholesale-${encodeURIComponent(i.keyword.replace(/\s+/g, '-'))}.html`))), h('td.wide', h('input', {
            value: i.sourceUrl,
            placeholder: '타오바오·알리·아마존 상품 주소',
            'aria-label': '원본 주소',
            onchange: (e)=>post(`/api/scout/${d.id}/source`, {
                    itemId: i.id,
                    url: e.target.value
                }).then(()=>{
                    i.sourceUrl = e.target.value;
                    toast('✓ 저장했습니다');
                }, (x)=>{
                    e.target.value = i.sourceUrl;
                    toast(x.message, true);
                })
        }))), i.id);
    const el = h('div', h('div.row', {
        style: 'margin-bottom:12px'
    }, btn('‹ 목록', back), h('h2', d.name), h('span.badge', {
        class: STATE[d.status][1]
    }, STATE[d.status][0]), n, h('span.right.row', btn('원본 적은 것 모두 선택', ()=>p.pick(d.items.filter((i)=>i.sourceUrl).map((i)=>i.id))), btn('선택 빼기', async ()=>{
        await post(`/api/scout/${d.id}/drop`, {
            ids: chosen()
        });
        await load();
    }, 'red'), btn('수집그룹으로 보내기', async ()=>{
        const { groups } = await post(`/api/scout/${d.id}/groups`, {
            ids: chosen()
        });
        if (await ask(`수집그룹 ${groups.length}개를 만들었습니다.\n${groups.map((g)=>`· ${g.name} (${g.count}개)`).join('\n')}\n\n상품수집 화면으로 갈까요?`, {
            ok: '이동'
        })) location.hash = `collect/${groups[0].source}`;
    }, 'primary'))), d.items.length ? table([
        h('th', p.all),
        '사진',
        '네이버 상품',
        '키워드',
        '판매가',
        '원본 찾기',
        '원본 주소'
    ], d.items.map(row)) : h('div.empty', d.status === 'running' ? '찾는 중입니다…' : '찾은 상품이 없습니다'));
    p.mark();
    return el;
}
