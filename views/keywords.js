import { h, fill, btn, get, post, toast, seg, num, won, table, picker, empty, saveExcel, icon, modal } from '../ui.js';
const LEVEL = {
    높음: 'r',
    중간: 'y',
    낮음: 'g'
}, MONTHS = Array.from({
    length: 12
}, (_, i)=>i + 1);
const SORTS = {
    volume: '월 검색량',
    products: '상품수',
    competition: '경쟁률',
    avgPrice: '평균가',
    maxVolume: '1년 최대 검색량'
};
const last = {
    word: '',
    rows: []
};
const median = (l)=>{
    const s = l.filter((x)=>x !== null).sort((a, b)=>a - b);
    return s.length ? s[Math.floor(s.length / 2)] : null;
};
const yesNo = (want, v)=>!want || v !== null && v !== undefined && want === 'yes' === Boolean(v);
export async function keywords(page) {
    const f = {
        brand: '',
        season: '',
        month: 0,
        has: '',
        minV: '',
        maxV: '',
        minC: '',
        maxC: '',
        minP: '',
        maxP: ''
    }, sort = {
        by: 'volume',
        down: true
    }, box = h('div');
    let saved = await get('/api/lists/savedKeyword'), pick = null;
    const input = h('input', {
        value: last.word,
        placeholder: '검색할 키워드를 입력해주세요 (쉼표로 5개까지)',
        'aria-label': '키워드',
        onkeydown: (e)=>{
            if (e.key === 'Enter') go.click();
        }
    });
    const go = btn('검색', async ()=>{
        const { rows } = await post('/api/keywords', {
            keyword: input.value
        });
        Object.assign(last, {
            word: input.value,
            rows
        });
        draw();
    }, 'primary big', {
        ic: 'search'
    });
    const within = (v, min, max)=>(min === '' || v !== null && v >= +min) && (max === '' || v !== null && v <= +max);
    const visible = ()=>last.rows.filter((r)=>yesNo(f.brand, r.brand) && yesNo(f.season, r.season ? r.season.length > 0 : r.season) && (!f.month || r.season?.includes(f.month)) && (!f.has || r.keyword.includes(f.has.replace(/\s/g, ''))) && within(r.volume, f.minV, f.maxV) && within(r.competition, f.minC, f.maxC) && within(r.avgPrice, f.minP, f.maxP)).sort((a, b)=>((a[sort.by] ?? -1) - (b[sort.by] ?? -1)) * (sort.down ? -1 : 1));
    const line = (r)=>[
            r.keyword,
            r.volume,
            r.pc,
            r.mobile,
            r.maxVolume,
            r.products,
            r.competition,
            r.avgPrice,
            r.adLevel,
            r.season?.map((m)=>`${m}월`).join(' ') ?? '',
            r.category
        ], COLS = [
        '키워드',
        '월 검색량',
        'PC',
        '모바일',
        '1년 최대 검색량(어림)',
        '상품수',
        '경쟁률',
        '평균가',
        '광고 경쟁',
        '계절성 월',
        '카테고리'
    ];
    const keep = async (list)=>{
        const r = await post('/api/lists/savedKeyword', {
            items: list
        });
        toast(`✓ ${r.added}개를 저장했습니다`);
        saved = await get('/api/lists/savedKeyword');
        draw();
    };
    const range = (label, a, b)=>h('div.row', h('span.lab', label), h('input', {
            type: 'number',
            value: f[a],
            placeholder: '최소',
            style: 'width:100px',
            'aria-label': `${label} 최소`,
            onchange: (e)=>{
                f[a] = e.target.value;
                draw();
            }
        }), '~', h('input', {
            type: 'number',
            value: f[b],
            placeholder: '최대',
            style: 'width:100px',
            'aria-label': `${label} 최대`,
            onchange: (e)=>{
                f[b] = e.target.value;
                draw();
            }
        }));
    const three = (label, k)=>h('div.row', h('span.lab', label), seg([
            [
                '',
                '전체'
            ],
            [
                'yes',
                '있음'
            ],
            [
                'no',
                '없음'
            ]
        ], f[k], (v)=>{
            f[k] = v;
            draw();
        }));
    function draw() {
        const rows = visible(), all = last.rows, card = (t, v, c)=>h('div.stat', {
                style: `--c:${c}`
            }, h('span', t), h('strong', v)), sortHead = (k, label)=>h('th', h('button.btn.link', {
                type: 'button',
                onclick: ()=>{
                    sort.down = sort.by === k ? !sort.down : true;
                    sort.by = k;
                    draw();
                }
            }, label, sort.by === k ? sort.down ? ' ▼' : ' ▲' : ''));
        pick = picker(rows.map((r)=>r.keyword));
        const have = new Set(saved.map((s)=>s.keyword)), chosen = ()=>{
            const l = rows.filter((r)=>pick.set.has(r.keyword));
            if (!l.length) throw new Error('키워드를 먼저 선택하세요');
            return l;
        };
        fill(box, h('div.row', {
            style: 'margin-bottom:14px'
        }, h('span.muted', all.length ? `네이버 최근 1개월 검색량 · ${num(all.length)}개` : ''), h('span.right.row', btn(`저장한 키워드 ${saved.length}`, savedModal, '', {
            ic: 'star'
        }), btn('선택 저장', ()=>keep(chosen()), '', {
            ic: 'plus'
        }), btn('검색 결과 엑셀 다운로드', ()=>{
            if (!rows.length) throw new Error('내려받을 결과가 없습니다');
            return saveExcel(`키워드_${last.word}`, [
                COLS,
                ...rows.map(line)
            ]);
        }, 'primary', {
            ic: 'down'
        }))), all.length > 0 && [
            h('div.cards', card('총 키워드 수', `${num(all.length)}개`, '#f3e8ff'), card('브랜드 키워드', `${num(all.filter((r)=>r.brand).length)}개`, '#dcfce7'), card('경쟁률 (중앙값)', median(all.map((r)=>r.competition)) ?? '—', '#cffafe'), card('계절성 있는 키워드', `${num(all.filter((r)=>r.season?.length).length)}개`, '#e0f2fe')),
            h('div.card.col', h('h3', '상세 필터'), h('div.row.gap', three('브랜드', 'brand'), three('계절성', 'season'), range('경쟁률', 'minC', 'maxC')), h('div.row.gap', range('월 검색량', 'minV', 'maxV'), range('평균가', 'minP', 'maxP'), h('div.row', h('span.lab', '키워드 포함'), h('input', {
                value: f.has,
                'aria-label': '키워드 포함',
                onchange: (e)=>{
                    f.has = e.target.value.trim();
                    draw();
                }
            }))), h('div.row', h('span.lab', '계절성 월'), MONTHS.map((m)=>btn(`${m}`, ()=>{
                    f.month = f.month === m ? 0 : m;
                    draw();
                }, f.month === m ? 'on' : '', {
                    'aria-label': `${m}월`
                }))), h('small', '상품수·평균가·브랜드·계절성은 검색량이 많은 앞쪽 30개만 조회합니다. 경쟁률 = 상품수 ÷ 월 검색량.')),
            table([
                h('th', pick.all),
                '키워드',
                sortHead('volume', SORTS.volume),
                'PC / 모바일',
                sortHead('maxVolume', SORTS.maxVolume),
                sortHead('products', SORTS.products),
                sortHead('competition', SORTS.competition),
                sortHead('avgPrice', SORTS.avgPrice),
                '광고 경쟁',
                '계절성',
                '카테고리',
                '저장'
            ], rows.map((r)=>pick.row(h('tr', h('td', pick.box(r.keyword)), h('td.l', h('a', {
                    href: `https://search.shopping.naver.com/search/all?query=${encodeURIComponent(r.keyword)}`,
                    target: '_blank',
                    rel: 'noopener noreferrer'
                }, r.keyword), r.brand && h('span.badge.y', '브랜드')), h('td', h('b', num(r.volume))), h('td', `${num(r.pc)} / ${num(r.mobile)}`), h('td', num(r.maxVolume)), h('td', num(r.products)), h('td', r.competition ?? '—'), h('td.r', won(r.avgPrice)), h('td', r.adLevel ? h('span.badge', {
                    class: LEVEL[r.adLevel] ?? ''
                }, r.adLevel) : '—'), h('td', r.season?.length ? r.season.map((m)=>`${m}월`).join(' ') : '—'), h('td.l', r.category || '—'), h('td', btn(have.has(r.keyword) ? '★' : '☆', ()=>have.has(r.keyword) ? null : keep([
                        r
                    ]), 'link', {
                    'aria-label': `${r.keyword} 저장`
                }))), r.keyword)))
        ], !all.length && empty('chart', '키워드를 검색해 보세요', '네이버 검색광고와 네이버 쇼핑의 공식 자료로 검색량·상품수·평균가를 보여 줍니다. 내 키가 필요합니다.', h('a.btn', {
            href: '#profile'
        }, '연결 키 넣기')));
    }
    function savedModal() {
        const p = picker(saved.map((s)=>s.id));
        modal({
            title: `저장한 키워드 ${saved.length}개`,
            width: 760,
            body: saved.length ? table([
                h('th', p.all),
                ...COLS.filter((_, i)=>[
                        0,
                        1,
                        5,
                        6,
                        7,
                        10
                    ].includes(i))
            ], saved.map((s)=>{
                const l = line(s);
                return p.row(h('tr', h('td', p.box(s.id)), h('td.l', l[0]), h('td', num(l[1])), h('td', num(l[5])), h('td', l[6] ?? '—'), h('td', won(l[7])), h('td.l', l[10])), s.id);
            })) : h('p.muted', '저장한 키워드가 없습니다'),
            actions: [
                {
                    label: '닫기'
                },
                {
                    label: '엑셀 다운로드',
                    disabled: !saved.length,
                    run: async ()=>{
                        await saveExcel('저장한_키워드', [
                            COLS,
                            ...saved.map(line)
                        ]);
                        return false;
                    }
                },
                {
                    label: '선택 삭제',
                    cls: 'red',
                    disabled: !saved.length,
                    run: async ()=>{
                        if (!p.set.size) throw new Error('키워드를 고르세요');
                        await post('/api/lists/savedKeyword/remove', {
                            ids: p.list()
                        });
                        saved = await get('/api/lists/savedKeyword');
                        draw();
                    }
                }
            ]
        });
    }
    page.append(h('div.hero', h('h1', '키워드 분석'), h('p', '키워드의 검색량과 시장 지표로 팔 만한 키워드를 찾습니다.'), h('div.bar', icon('search', 20), input, go)), box);
    draw();
}
