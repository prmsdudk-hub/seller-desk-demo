import { h, fill, btn, modal, toast, get, post, api, select, field, won, num, icon, pickFile, ask, svg, mkName, table, mk } from './ui.js';
import { MARKETS, calcMargin, targetPrice, MAX_DISCOUNT } from '/core/price.js';
const OK_TAGS = new Set('P DIV SPAN BR B STRONG I EM U S STRIKE H1 H2 H3 H4 H5 H6 UL OL LI A IMG TABLE THEAD TBODY TR TD TH BLOCKQUOTE HR CENTER FONT FIGURE FIGCAPTION SUP SUB'.split(' '));
const OK_ATTRS = new Set([
    'href',
    'src',
    'alt',
    'style',
    'width',
    'height',
    'align',
    'colspan',
    'rowspan',
    'color',
    'size',
    'target'
]);
const VIDEO = /^https:\/\/(www\.youtube\.com\/embed|player\.vimeo\.com\/video)\/[\w-]+$/;
export function safeHtml(html) {
    const doc = new DOMParser().parseFromString(html ?? '', 'text/html');
    for (const el of [
        ...doc.body.querySelectorAll('*')
    ]){
        if (el.tagName === 'IFRAME' && VIDEO.test(el.src)) {
            const f = doc.createElement('iframe');
            Object.entries({
                src: el.src,
                width: 640,
                height: 360,
                allowfullscreen: ''
            }).forEach(([k, v])=>f.setAttribute(k, v));
            el.replaceWith(f);
            continue;
        }
        if ([
            'SCRIPT',
            'STYLE',
            'IFRAME',
            'OBJECT',
            'EMBED',
            'TEMPLATE',
            'NOSCRIPT',
            'SVG',
            'MATH'
        ].includes(el.tagName.toUpperCase())) {
            el.remove();
            continue;
        }
        for (const a of [
            ...el.attributes
        ])if (!OK_ATTRS.has(a.name) || [
            'href',
            'src'
        ].includes(a.name) && !/^(https?:|\/images\/|\/\/)/i.test(a.value.trim()) || a.name === 'style' && /url\s*\(|expression|\\|position\s*:\s*(fixed|absolute|sticky)/i.test(a.value)) el.removeAttribute(a.name);
        if (!OK_TAGS.has(el.tagName)) el.replaceWith(...el.childNodes);
    }
    return doc.body.innerHTML;
}
const BLOCKS = {
    '주요 특징 (목록)': '<h3>주요 특징</h3><ul><li>특징 1</li><li>특징 2</li><li>특징 3</li></ul>',
    '상품 정보 (항목)': '<h3>상품 정보</h3><p><b>크기</b> : </p><p><b>재질</b> : </p><p><b>구성</b> : </p>',
    '이용/보관 방법': '<h3>이용 · 보관 방법</h3><ol><li>사용 전 확인하세요.</li><li>습기를 피해 보관하세요.</li></ol>',
    '상품 안내 (인용)': '<blockquote>모니터에 따라 색이 조금 다르게 보일 수 있습니다.</blockquote>'
};
export function editor(html, onchange) {
    const area = h('div.ed', {
        contenteditable: 'true',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': '상세 편집기'
    }), count = h('span.muted');
    const changed = ()=>{
        count.textContent = `현재 ${num(area.innerHTML.length)}자`;
        onchange?.(area.innerHTML);
    };
    const set = (v)=>{
        area.innerHTML = safeHtml(v);
        changed();
    };
    const run = (cmd, value)=>{
        area.focus();
        document.execCommand(cmd, false, value);
        changed();
    };
    const insert = (v)=>run('insertHTML', safeHtml(v));
    const tool = (label, title, fn)=>h('button', {
            type: 'button',
            title,
            'aria-label': title,
            onmousedown: (e)=>e.preventDefault(),
            onclick: ()=>Promise.resolve(fn()).catch((e)=>toast(e.message, true))
        }, label);
    const images = async (files)=>{
        for (const f of files)insert(`<img src="${(await api('POST', '/api/images', f)).url}">`);
    };
    const askThen = (title, label, placeholder, make)=>new Promise((done)=>{
            const i = h('input', {
                type: 'url',
                placeholder
            }), sel = getSelection().rangeCount && area.contains(getSelection().anchorNode) ? getSelection().getRangeAt(0).cloneRange() : null;
            let job = null;
            modal({
                title,
                body: field(label, i),
                actions: [
                    {
                        label: '취소'
                    },
                    {
                        label: '넣기',
                        cls: 'primary',
                        run: ()=>{
                            job = make(i.value);
                        }
                    }
                ],
                onclose: ()=>{
                    if (job) {
                        area.focus();
                        if (sel) {
                            getSelection().removeAllRanges();
                            getSelection().addRange(sel);
                        }
                        job();
                    }
                    done();
                }
            });
        });
    const link = ()=>askThen('링크 넣기', '주소', 'https://', (v)=>{
            if (!/^https?:\/\//.test(v)) throw new Error('https:// 로 시작하는 주소를 넣으세요');
            return ()=>run('createLink', v);
        });
    const video = ()=>askThen('동영상 넣기', '유튜브·비메오 주소', 'https://www.youtube.com/watch?v=…', (v)=>{
            const yt = v.match(/(?:youtu\.be\/|[?&]v=|embed\/|shorts\/)([\w-]{11})/)?.[1], vm = v.match(/vimeo\.com\/(?:video\/)?(\d+)/)?.[1];
            if (!yt && !vm) throw new Error('유튜브나 비메오 주소가 아닙니다');
            return ()=>insert(`<iframe src="${yt ? `https://www.youtube.com/embed/${yt}` : `https://player.vimeo.com/video/${vm}`}"></iframe><p><br></p>`);
        });
    area.addEventListener('input', changed);
    area.addEventListener('paste', (e)=>{
        const files = [
            ...e.clipboardData.files
        ].filter((f)=>f.type.startsWith('image/')), v = e.clipboardData.getData('text/html');
        if (files.length) {
            e.preventDefault();
            images(files).catch((err)=>toast(err.message, true));
        } else if (v) {
            e.preventDefault();
            insert(v);
        }
    });
    area.addEventListener('drop', (e)=>{
        const files = [
            ...e.dataTransfer.files
        ].filter((f)=>f.type.startsWith('image/'));
        if (files.length) {
            e.preventDefault();
            images(files).catch((err)=>toast(err.message, true));
        }
    });
    area.addEventListener('click', (e)=>{
        if (e.target.tagName === 'IMG') imageSize(e.target, changed);
    });
    const bar = h('div.ed-bar', tool('↶', '되돌리기', ()=>run('undo')), tool('↷', '다시', ()=>run('redo')), tool(h('b', '가'), '굵게', ()=>run('bold')), tool(h('i', '가'), '기울임', ()=>run('italic')), tool(h('u', '가'), '밑줄', ()=>run('underline')), tool(h('s', '가'), '취소선', ()=>run('strikeThrough')), tool('H', '제목', ()=>run('formatBlock', 'h3')), tool('1.', '번호 매기기', ()=>run('insertOrderedList')), tool('•', '글머리 기호', ()=>run('insertUnorderedList')), tool('⇤', '왼쪽 정렬', ()=>run('justifyLeft')), tool('≡', '가운데 정렬', ()=>run('justifyCenter')), tool('❝', '인용구', ()=>run('formatBlock', 'blockquote')), tool(icon('link', 15), '링크 넣기', link), tool('🖼', '이미지 넣기', async ()=>{
        const f = await pickFile('image/png,image/jpeg,image/webp', true);
        if (f) await images(f);
    }), tool('▶', '동영상 넣기', video), tool('Tx', '서식 모두 지우기', ()=>run('removeFormat')), select([
        [
            '',
            '＋ 빠른 블록'
        ],
        ...Object.keys(BLOCKS).map((k)=>[
                k,
                k
            ])
    ], '', (v)=>{
        if (v) insert(BLOCKS[v]);
    }, {
        'aria-label': '빠른 블록'
    }), tool('🧹 빈 줄 정리', '빈 줄 정리', ()=>set(area.innerHTML.replace(/(<(p|div)>(\s|&nbsp;|<br\s*\/?>)*<\/\2>\s*)+/gi, ''))));
    set(html);
    return {
        el: h('div', bar, area, count),
        get html () {
            return safeHtml(area.innerHTML);
        },
        set
    };
}
function imageSize(img, changed) {
    const w = h('input', {
        type: 'number',
        min: 10,
        max: 100,
        value: parseInt(img.style.width) || 100
    });
    const m = modal({
        title: '이미지 조절',
        width: 380,
        body: [
            field('너비 (%)', w),
            h('div.row', btn('왼쪽', ()=>{
                img.style.display = 'block';
                img.style.margin = '0';
            }), btn('가운데', ()=>{
                img.style.display = 'block';
                img.style.margin = '0 auto';
            }), btn('🪄 배경제거(누끼)', async ()=>{
                img.src = await cutout(img.getAttribute('src'));
                changed();
            }), btn('지우기', ()=>{
                img.remove();
                changed();
                m.close();
            }, 'red'))
        ],
        actions: [
            {
                label: '적용',
                cls: 'primary',
                run: ()=>{
                    img.style.width = `${Math.min(100, Math.max(10, +w.value || 100))}%`;
                    changed();
                }
            }
        ]
    });
}
const loadImage = (src)=>new Promise((ok, no)=>{
        const i = new Image();
        i.onload = ()=>ok(i);
        i.onerror = ()=>no(new Error('사진을 열지 못했습니다'));
        i.src = src.startsWith('/images/') ? src : `/api/image?u=${encodeURIComponent(src)}`;
    });
export const upload = (canvas)=>new Promise((ok, no)=>canvas.toBlob((b)=>b ? api('POST', '/api/images', b).then((r)=>ok(r.url), no) : no(new Error('사진을 만들지 못했습니다')), 'image/png'));
const canvasOf = (img)=>{
    const c = h('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    return c;
};
export function eraseBackground(data, w, hgt, tolerance = 32) {
    const px = new Uint8ClampedArray(data), seen = new Uint8Array(w * hgt), stack = [], corners = [
        0,
        w - 1,
        (hgt - 1) * w,
        hgt * w - 1
    ].map((i)=>[
            px[i * 4],
            px[i * 4 + 1],
            px[i * 4 + 2]
        ]);
    const near = (i)=>corners.some((c)=>Math.abs(px[i * 4] - c[0]) + Math.abs(px[i * 4 + 1] - c[1]) + Math.abs(px[i * 4 + 2] - c[2]) <= tolerance * 3);
    const visit = (i)=>{
        if (!seen[i] && near(i)) {
            seen[i] = 1;
            stack.push(i);
        }
    };
    for(let x = 0; x < w; x++){
        visit(x);
        visit((hgt - 1) * w + x);
    }
    for(let y = 0; y < hgt; y++){
        visit(y * w);
        visit(y * w + w - 1);
    }
    while(stack.length){
        const i = stack.pop(), x = i % w;
        if (x) visit(i - 1);
        if (x < w - 1) visit(i + 1);
        if (i >= w) visit(i - w);
        if (i < w * (hgt - 1)) visit(i + w);
    }
    let removed = 0;
    seen.forEach((s, i)=>{
        if (s) {
            px.set([
                255,
                255,
                255,
                255
            ], i * 4);
            removed++;
        }
    });
    return {
        px,
        ratio: removed / (w * hgt)
    };
}
export async function cutout(src) {
    const c = canvasOf(await loadImage(src)), g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height), r = eraseBackground(d.data, c.width, c.height);
    if (r.ratio < 0.02 || r.ratio > 0.97) throw new Error('배경이 단색이 아니라 지우지 못했습니다');
    g.putImageData(new ImageData(r.px, c.width, c.height), 0, 0);
    return upload(c);
}
export async function crop(src) {
    const img = await loadImage(src), c = canvasOf(img), scale = Math.min(1, 520 / c.width), view = h('canvas', {
        style: 'cursor:crosshair;touch-action:none'
    }), g = view.getContext('2d');
    view.width = c.width * scale;
    view.height = c.height * scale;
    let a = null, box = {
        x: 0,
        y: 0,
        w: view.width,
        h: view.height
    };
    const draw = ()=>{
        g.drawImage(c, 0, 0, view.width, view.height);
        g.fillStyle = '#0f172a88';
        g.fillRect(0, 0, view.width, view.height);
        g.drawImage(c, box.x / scale, box.y / scale, box.w / scale, box.h / scale, box.x, box.y, box.w, box.h);
    };
    view.onpointerdown = (e)=>{
        a = [
            e.offsetX,
            e.offsetY
        ];
        view.setPointerCapture(e.pointerId);
    };
    view.onpointermove = (e)=>{
        if (!a) return;
        const x = Math.min(view.width, Math.max(0, e.offsetX)), y = Math.min(view.height, Math.max(0, e.offsetY));
        box = {
            x: Math.min(a[0], x),
            y: Math.min(a[1], y),
            w: Math.max(1, Math.abs(x - a[0])),
            h: Math.max(1, Math.abs(y - a[1]))
        };
        draw();
    };
    view.onpointerup = ()=>{
        a = null;
    };
    draw();
    return new Promise((done)=>{
        let out = null;
        modal({
            title: '자르기',
            width: 600,
            body: [
                h('p.muted', '남길 곳을 끌어서 고르세요'),
                view
            ],
            actions: [
                {
                    label: '취소'
                },
                {
                    label: '자르기',
                    cls: 'primary',
                    run: async ()=>{
                        const o = h('canvas');
                        o.width = Math.round(box.w / scale);
                        o.height = Math.round(box.h / scale);
                        o.getContext('2d').drawImage(c, box.x / scale, box.y / scale, o.width, o.height, 0, 0, o.width, o.height);
                        out = await upload(o);
                    }
                }
            ],
            onclose: ()=>done(out)
        });
    });
}
const CALC_MARKETS = [
    'coupang',
    'smartstore',
    'gmarket',
    'auction',
    'st11',
    'kakao',
    'toss',
    'cafe24'
];
export async function marginCalculator() {
    const s = {
        currency: 'CNY',
        rate: 0,
        buy: '',
        ship: '',
        local: '',
        etc: '',
        sale: '',
        discount: '',
        target: 30,
        market: 'coupang'
    }, out = h('div.col');
    const rates = await get('/api/rates').catch(()=>null), rateOf = (c)=>c === 'KRW' ? 1 : rates?.history[0]?.[c] ?? ({
            CNY: 210,
            USD: 1500,
            JPY: 9
        })[c];
    s.rate = rateOf(s.currency);
    const input = (k, label, unit)=>field(label, h('input', {
            type: 'number',
            min: 0,
            value: s[k],
            oninput: (e)=>{
                s[k] = e.target.value;
                draw();
            }
        }), unit), rateBox = h('input', {
        type: 'number',
        step: 'any',
        value: s.rate,
        oninput: (e)=>{
            s.rate = e.target.value;
            draw();
        }
    });
    const saleBox = input('sale', '판매가 (고객 결제가)');
    function draw() {
        const discount = Math.min(MAX_DISCOUNT, Number(s.discount) || 0), blank = !(Number(s.sale) > 0), at = (market)=>calcMargin({
                ...s,
                discount,
                market
            }), r = at(s.market), goal = targetPrice({
            totalCost: r.totalCost,
            marginPct: Number(s.target) || 0,
            discount,
            market: s.market
        }), listFee = MARKETS[s.market].feeOn === 'list';
        const line = (l, v, c = '')=>h('div.row', h('span', l), h('b.right', {
                style: c
            }, v));
        fill(out, h('div.row', CALC_MARKETS.map((m)=>btn(MARKETS[m].name, ()=>{
                s.market = m;
                draw();
            }, m === s.market ? 'on' : ''))), h('div.card.col', discount > 0 && h('small', `정가 ${num(r.listPrice)}원 → ${discount}% 할인 → ${num(s.sale || 0)}원${listFee ? ' · 이 마켓은 수수료를 정가 기준으로 뗍니다' : ''}`), line('판매가', blank ? '—' : won(Number(s.sale))), line('총원가', won(-r.totalCost)), line(`마켓 수수료 ${MARKETS[s.market].fee}% · ${listFee ? '정가' : '판매가'} 기준`, blank ? '—' : won(-r.fee)), line('순이익', blank ? '—' : won(r.profit), blank ? '' : `color:${r.profit < 0 ? '#dc2626' : '#15803d'}`), line('마진율', blank ? '—' : `${r.marginPct.toFixed(1)}%`)), h('div.row', h('b', '목표 마진율로 판매가 구하기'), h('input', {
            type: 'number',
            value: s.target,
            style: 'width:80px',
            'aria-label': '목표 마진율',
            onchange: (e)=>{
                s.target = e.target.value;
                draw();
            }
        }), '% 남기려면', h('b', goal ? won(goal) : !(r.totalCost > 0) ? '—' : '달성 불가 — 수수료와 목표 마진율을 더하면 100%에 가깝습니다'), goal && btn('이 가격으로 넣기', ()=>{
            s.sale = goal;
            saleBox.querySelector('input').value = goal;
            draw();
        })), table([
            '마켓',
            '수수료',
            '순이익',
            '마진율'
        ], CALC_MARKETS.map((m)=>{
            const x = at(m);
            return h('tr', h('td.l', MARKETS[m].name), (blank ? [
                '—',
                '—',
                '—'
            ] : [
                num(x.fee),
                num(x.profit),
                `${x.marginPct.toFixed(1)}%`
            ]).map((v)=>h('td.r', v)));
        })), h('small', '마켓 기본 요율 기준입니다. 마진율 = 순이익 ÷ 판매가'));
    }
    modal({
        title: '마진 계산기',
        width: 760,
        body: [
            h('div.grid2', field('통화', select([
                [
                    'CNY',
                    '위안 (CNY)'
                ],
                [
                    'USD',
                    '달러 (USD)'
                ],
                [
                    'JPY',
                    '엔 (JPY)'
                ],
                [
                    'KRW',
                    '원 (KRW)'
                ]
            ], s.currency, (v)=>{
                s.currency = v;
                s.rate = rateOf(v);
                rateBox.value = s.rate;
                draw();
            })), field('환율 (1 = 원)', rateBox, rates ? `${rates.history[0].date} 고시` : '환율을 못 받아 기본값입니다'), input('buy', '매입가'), input('ship', '해외배송비', '원'), input('local', '국내배송비', '원'), input('etc', '기타 비용', '원'), saleBox, input('discount', '즉시할인 %')),
            out
        ]
    });
    draw();
}
export async function categoryInput(value, onchange) {
    const id = 'cat' + Math.random().toString(36).slice(2), list = await get('/api/lists/category');
    return h('span.grow', h('input', {
        value: value ?? '',
        list: id,
        style: 'width:100%',
        placeholder: '예: 패션잡화 > 장갑',
        'aria-label': '카테고리',
        onchange: (e)=>onchange(e.target.value)
    }), h('datalist', {
        id
    }, list.map((c)=>h('option', {
            value: c.path
        }))));
}
const COLORS = [
    '#2563eb',
    '#ea580c',
    '#0f766e',
    '#b45309',
    '#db2777',
    '#475569'
];
const wide = (axis, series)=>{
    const w = axis.map((d, i)=>({
            d,
            i
        })).reduce((m, { d, i })=>{
        const t = new Date(d);
        t.setDate(t.getDate() - (t.getDay() + 6) % 7);
        const k = t.toLocaleDateString('sv-SE');
        (m[k] ??= []).push(i);
        return m;
    }, {});
    return {
        axis: Object.keys(w),
        series: Object.fromEntries(Object.entries(series).map(([k, v])=>[
                k,
                Object.values(w).map((is)=>is.reduce((n, i)=>n + v[i], 0))
            ]))
    };
};
export function lineChart({ title, sub, axis: days, series: raw, names, weekly }) {
    const { axis, series } = weekly ? wide(days, raw) : {
        axis: days,
        series: raw
    }, all = Object.values(series).flat(), max = Math.max(4, ...all), step = Math.ceil(max / 4), top = step * 4, W = innerWidth > 700 ? 1000 : 420, H = 230, X = (i)=>44 + (axis.length > 1 ? i * (W - 60) / (axis.length - 1) : 0), Y = (v)=>200 - v / top * 180, total = (l)=>l.reduce((a, b)=>a + b, 0), body = h('div');
    const chart = ()=>svg('svg', {
            viewBox: `0 0 ${W} ${H}`,
            class: 'chart',
            role: 'img',
            'aria-label': `${title} 그래프`
        }, [
            0,
            1,
            2,
            3,
            4
        ].flatMap((n)=>[
                svg('line', {
                    x1: 44,
                    x2: W - 16,
                    y1: Y(n * step),
                    y2: Y(n * step),
                    stroke: '#e2e8f0'
                }),
                svg('text', {
                    x: 36,
                    y: Y(n * step) + 4,
                    'text-anchor': 'end'
                }, n * step)
            ]), axis.flatMap((d, i)=>i % Math.ceil(axis.length / (W / 70)) ? [] : [
                svg('text', {
                    x: X(i),
                    y: 222,
                    'text-anchor': 'middle'
                }, `${+d.slice(5, 7)}/${+d.slice(8)}`)
            ]), Object.values(series).map((l, k)=>svg('polyline', {
                points: l.map((v, i)=>`${X(i)},${Y(v)}`).join(' '),
                fill: 'none',
                stroke: COLORS[k],
                'stroke-width': 2.2
            })), Object.entries(series).flatMap(([n, l], k)=>l.map((v, i)=>v ? svg('circle', {
                    cx: X(i),
                    cy: Y(v),
                    r: 3.5,
                    fill: COLORS[k]
                }, svg('title', {}, `${axis[i]} ${names[n]} ${v}`)) : null)), !total(all) && svg('text', {
            x: W / 2,
            y: 110,
            'text-anchor': 'middle'
        }, '이 기간 기록이 없습니다'));
    const grid = ()=>table([
            '날짜',
            ...Object.keys(series).map((k)=>names[k])
        ], [
            ...axis.keys()
        ].reverse().map((i)=>h('tr', h('td', axis[i]), Object.values(series).map((l)=>h('td', num(l[i]))))));
    let asTable = false;
    const b = btn('표', ()=>{
        asTable = !asTable;
        b.lastChild.textContent = asTable ? '그래프' : '표';
        fill(body, asTable ? grid() : chart());
    });
    fill(body, chart());
    return h('section.card', h('div.row', h('div.grow', h('h3', title), h('p.muted', sub)), h('div', {
        style: 'text-align:right'
    }, h('small', '합계'), h('div', h('b', {
        style: 'font-size:20px'
    }, num(total(all))))), b), h('div.legend', Object.entries(series).map(([k, l], i)=>h('span', h('i', {
            style: `background:${COLORS[i]}`
        }), names[k], ' ', h('b', num(total(l)))))), body);
}
export const resultModal = (title, results, label = (r)=>r.orderNo ?? r.account ?? r.name ?? r.email)=>modal({
        title,
        width: 640,
        body: [
            h('p', `성공 ${results.filter((r)=>r.ok).length} · 실패 ${results.filter((r)=>!r.ok).length}`),
            table([
                '대상',
                '결과',
                '내용'
            ], results.map((r)=>h('tr', h('td.l', label(r) ?? ''), h('td', h('span.badge', {
                    class: r.ok ? 'g' : 'r'
                }, r.ok ? '성공' : '실패')), h('td.l', r.reason ?? (r.added !== undefined ? `새로 ${r.added} · 바뀜 ${r.changed ?? 0}` : '')))))
        ],
        actions: [
            {
                label: '닫기'
            }
        ]
    });
const JOB = {
    upload: '올리기',
    sync: '동기화',
    remove: '내리기',
    replace: '삭제 후 재등록'
}, STATE = {
    queued: [
        '기다림',
        ''
    ],
    running: [
        '진행 중',
        'b'
    ],
    waiting: [
        '내일 이어서',
        'y'
    ],
    done: [
        '끝',
        'g'
    ],
    stopped: [
        '멈춤',
        'r'
    ]
}, ITEM = {
    wait: '기다림',
    sending: '보내는 중',
    ok: '성공',
    fail: '실패',
    unknown: '확인 필요'
};
export function jobStatus() {
    const box = h('div.col');
    const items = (j)=>modal({
            title: `${j.accountLabel} ${JOB[j.type]}`,
            width: 860,
            body: table([
                '상품',
                '결과',
                '사유',
                ''
            ], j.items.map((i)=>{
                const row = h('tr', h('td.l', i.name), h('td', ITEM[i.status]), h('td.l', i.reason ?? ''), h('td', i.status === 'unknown' ? settle(j, i, ()=>row) : ''));
                return row;
            }))
        });
    function settle(j, i, rowOf) {
        const no = h('input', {
            placeholder: j.market === 'esm' ? 'ESM 마스터 상품번호' : '마켓 상품 번호',
            'aria-label': '마켓 상품 번호',
            style: 'width:130px'
        });
        const send = async (marketProductId)=>{
            const saved = await post(`/api/jobs/${j.id}/settle`, {
                productId: i.productId,
                marketProductId
            }), now = saved.items.find((x)=>x.productId === i.productId);
            fill(rowOf(), h('td.l', i.name), h('td', ITEM[now.status]), h('td.l', now.reason ?? ''), h('td'));
            await draw();
        };
        return h('div.row', {
            style: 'flex-wrap:nowrap'
        }, no, btn('올라가 있음', async ()=>{
            if (!no.value.trim()) throw new Error('판매자센터에 보이는 상품 번호를 넣으세요');
            await send(no.value);
        }), btn('마켓에 없음', async ()=>{
            if (await ask('판매자센터에서 이 상품이 없는 것을 확인했나요? 올라가 있는데 누르면 두 번 등록될 수 있습니다.', {
                ok: '없는 것을 확인함'
            })) await send('');
        }));
    }
    async function draw() {
        const jobs = await get('/api/jobs'), n = (j, s)=>j.items.filter((i)=>i.status === s).length;
        fill(box, jobs.length ? table([
            '마켓',
            '계정',
            '일',
            '상태',
            '성공',
            '실패',
            '남음',
            '시작',
            '사유',
            ''
        ], jobs.map((j)=>h('tr', h('td', mk(j.market)), h('td', j.accountLabel), h('td', JOB[j.type]), h('td', h('span.badge', {
                class: STATE[j.status][1]
            }, STATE[j.status][0])), h('td', n(j, 'ok')), h('td', n(j, 'fail'), n(j, 'unknown') ? h('span.badge.y', `확인 필요 ${n(j, 'unknown')}`) : ''), h('td', n(j, 'wait') + n(j, 'sending')), h('td', new Date(j.createdAt).toLocaleString('sv-SE').slice(5, 16)), h('td.l', j.reason ?? ''), h('td', h('div.row', btn('자세히', ()=>items(j)), [
                'queued',
                'running',
                'waiting'
            ].includes(j.status) && btn('정지', async ()=>{
                await post(`/api/jobs/${j.id}/stop`);
                await draw();
            }, 'red'), j.status === 'stopped' && btn('이어서', async ()=>{
                await post(`/api/jobs/${j.id}/resume`);
                await draw();
            })))))) : h('p.muted', '아직 올린 기록이 없습니다'));
    }
    draw().catch((e)=>toast(e.message, true));
    const timer = setInterval(()=>draw().catch(()=>{}), 3000);
    modal({
        title: '업로드 현황',
        width: 1100,
        body: box,
        onclose: ()=>clearInterval(timer)
    });
}
export const needAccount = async (markets)=>{
    const accounts = (await get('/api/accounts')).filter((a)=>a.active !== false && (!markets || markets.includes(a.market)));
    if (accounts.length) return accounts;
    if (await ask('마켓 계정이 등록되어 있지 않습니다. [마켓 계정 설정]으로 이동할까요?', {
        ok: '이동'
    })) location.hash = 'market/accounts';
    return null;
};
export { mkName };
