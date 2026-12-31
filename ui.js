const PROPS = [
    'value',
    'checked',
    'selected',
    'indeterminate'
];
const add = (el, kids)=>kids.flat(Infinity).forEach((k)=>{
        if (k !== null && k !== undefined && typeof k !== 'boolean') el.append(k instanceof Node ? k : String(k));
    });
export function h(sel, props, ...kids) {
    if (props === null || typeof props !== 'object' || props instanceof Node || Array.isArray(props)) {
        kids.unshift(props);
        props = {};
    }
    const [tag, ...cls] = sel.split('.'), el = document.createElement(tag || 'div');
    el.className = [
        ...cls,
        props.class
    ].filter(Boolean).join(' ');
    for (const [k, v] of Object.entries(props)){
        if (v === undefined || v === null || v === false || k === 'class' || PROPS.includes(k)) continue;
        if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : v);
    }
    add(el, kids);
    PROPS.forEach((k)=>{
        if (props[k] !== undefined && props[k] !== null) el[k] = props[k];
    });
    return el;
}
export const fill = (el, ...kids)=>{
    el.replaceChildren();
    add(el, kids);
    return el;
};
const PATHS = {
    dash: 'M3 3h7v7H3zM14 3h7v4h-7zM14 11h7v10h-7zM3 14h7v7H3z',
    down: 'M12 3v12m0 0-5-5m5 5 5-5M4 17v3h16v-3',
    up: 'M12 16V4m0 0L7 9m5-5 5 5M4 17v3h16v-3',
    box: 'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10',
    truck: 'M2 6h12v10H2zM14 10h4l4 3v3h-8zM6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
    tag: 'M3 3h9l9 9-9 9-9-9zM8 8h.01',
    filter: 'M3 4h18l-7 9v6l-4 2v-8z',
    chart: 'M5 20V10M12 20V4M19 20v-7',
    bag: 'M5 8h14l-1 13H6zM9 8a3 3 0 0 1 6 0',
    mail: 'M3 5h18v14H3zM3 6l9 7 9-7',
    bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
    pc: 'M3 4h18v12H3zM8 20h8M12 16v4',
    coin: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8v8M9 10.5h6M9 13.5h6',
    user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
    chev: 'M9 6l6 6-6 6',
    chevd: 'M6 9l6 6 6-6',
    side: 'M3 4h18v16H3zM9 4v16',
    menu: 'M4 6h16M4 12h16M4 18h16',
    plus: 'M12 5v14M5 12h14',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',
    sync: 'M20 11a8 8 0 0 0-14-5L3 9m0-5v5h5M4 13a8 8 0 0 0 14 5l3-3m0 5v-5h-5',
    edit: 'M4 20h4L20 8l-4-4L4 16z',
    check: 'M4 12l5 5L20 6',
    copy: 'M8 8h12v12H8zM4 16V4h12',
    gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3',
    star: 'M12 3l2.7 6 6.3.7-4.700 4.300 1.400 6.500L12 17.200 6.300 20.500l1.400-6.500L3 9.700 9.300 9z',
    lock: 'M6 11h12v10H6zM8 11V8a4 4 0 0 1 8 0v3',
    folder: 'M3 6h6l2 3h10v11H3z',
    shield: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z'
};
const SVG = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs, ...kids) {
    const s = document.createElementNS(SVG, tag);
    Object.entries(attrs).forEach(([k, v])=>s.setAttribute(k, v));
    add(s, kids);
    return s;
}
export const icon = (name, size = 17)=>svg('svg', {
        viewBox: '0 0 24 24',
        width: size,
        height: size,
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': 1.8,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true'
    }, svg('path', {
        d: PATHS[name] ?? PATHS.box
    }));
let busy = 0;
const bar = h('div.busy');
export async function api(method, path, body) {
    if (!busy++) document.body.append(bar);
    try {
        const raw = body instanceof Blob;
        const res = await fetch(path, {
            method,
            headers: body && !raw ? {
                'content-type': 'application/json'
            } : {},
            body: raw ? body : body ? JSON.stringify(body) : undefined
        }).catch(()=>{
            throw new Error('앱 서버에 연결할 수 없습니다. 실행 창이 켜져 있는지 확인하세요');
        });
        if (res.ok && /spreadsheet|image/.test(res.headers.get('content-type') ?? '')) return res.blob();
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? '오류가 났습니다');
        return json;
    } finally{
        if (!--busy) bar.remove();
    }
}
export const get = (p)=>api('GET', p), post = (p, b = {})=>api('POST', p, b), patch = (p, b)=>api('PATCH', p, b), put = (p, b)=>api('PUT', p, b), del = (p)=>api('DELETE', p);
export const qs = (o)=>'?' + new URLSearchParams(Object.entries(o).filter(([, v])=>v !== undefined && v !== null && v !== '' && v !== false));
export function toast(text, bad = false) {
    const box = document.getElementById('toasts'), t = h('div.toast', {
        class: bad ? 'bad' : ''
    }, text);
    ([
        ...document.querySelectorAll('dialog[open]')
    ].at(-1) ?? document.body).append(box);
    box.append(t);
    setTimeout(()=>t.remove(), bad ? 7000 : 3500);
}
export function btn(label, onclick, cls = '', { ic, ...props } = {}) {
    const b = h('button.btn', {
        type: 'button',
        class: cls,
        ...props,
        onclick: async (e)=>{
            b.disabled = true;
            try {
                await onclick(e);
            } catch (err) {
                toast(err.message, true);
            } finally{
                b.disabled = false;
            }
        }
    }, ic && icon(ic, 15), label);
    return b;
}
export function modal({ title, body, actions = [], width = 560, onclose }) {
    const d = h('dialog', {
        style: `--w:${width}px`,
        'aria-label': title
    });
    const close = ()=>{
        if (!d.isConnected) return;
        document.body.append(document.getElementById('toasts'));
        d.close();
        d.remove();
        onclose?.();
    };
    const foot = actions.map((a)=>btn(a.label, async ()=>{
            if (await a.run?.() !== false) close();
        }, a.cls ?? '', {
            disabled: a.disabled
        }));
    add(d, [
        h('header', h('h2', title), h('button.x', {
            type: 'button',
            'aria-label': '닫기',
            onclick: close
        }, '×')),
        h('div.body', body),
        foot.length ? h('footer', foot) : null
    ]);
    d.addEventListener('cancel', (e)=>{
        e.preventDefault();
        close();
    });
    document.body.append(d);
    d.showModal();
    return {
        el: d,
        close,
        body: d.querySelector('.body'),
        foot
    };
}
export const ask = (text, { title = '확인', ok = '확인', cls = 'primary' } = {})=>new Promise((done)=>{
        let yes = false;
        modal({
            title,
            width: 460,
            body: h('p', {
                style: 'white-space:pre-line'
            }, text),
            actions: [
                {
                    label: '취소'
                },
                {
                    label: ok,
                    cls,
                    run: ()=>{
                        yes = true;
                    }
                }
            ],
            onclose: ()=>done(yes)
        });
    });
export const won = (n)=>n === null || n === undefined ? '—' : (n < 0 ? '−' : '') + '₩' + Math.abs(Math.round(n)).toLocaleString();
export const num = (n)=>n === null || n === undefined ? '—' : Number(n).toLocaleString();
export const day = (v)=>v ? new Date(v).toLocaleDateString('sv-SE') : '-';
export const time = (v)=>v ? new Date(v).toLocaleString('sv-SE').slice(0, 16) : '-';
export const ago = (n)=>day(Date.now() - n * 864e5);
export const select = (options, value, onchange, props = {})=>h('select', {
        ...props,
        onchange: (e)=>onchange?.(e.target.value)
    }, options.map(([v, l])=>h('option', {
            value: v,
            selected: String(v) === String(value ?? '')
        }, l)));
export const check = (label, checked, onchange, props = {})=>h('label.row', {
        style: 'gap:6px;flex-wrap:nowrap'
    }, h('input', {
        type: 'checkbox',
        checked: Boolean(checked),
        ...props,
        onchange: (e)=>onchange?.(e.target.checked)
    }), h('span', label));
export const field = (label, input, help)=>h('label.field', h('span', label), input, help && h('small', help));
export function seg(options, value, onpick) {
    const el = h('div.seg', {
        role: 'group'
    });
    const draw = (v)=>fill(el, options.map(([k, l])=>h('button', {
                type: 'button',
                class: k === v ? 'on' : '',
                'aria-pressed': String(k === v),
                onclick: ()=>{
                    draw(k);
                    onpick(k);
                }
            }, l)));
    draw(value);
    return el;
}
export const tabs = (list, now, onpick)=>h('div.tabs', {
        role: 'tablist'
    }, list.map(([k, l, n])=>h('button', {
            type: 'button',
            role: 'tab',
            'aria-selected': String(k === now),
            class: k === now ? 'on' : '',
            onclick: ()=>onpick(k)
        }, l, n !== undefined && h('b', n))));
export const radios = (name, options, value, onpick)=>h('div.col', options.map(([v, title, help])=>h('label.choice', h('input', {
            type: 'radio',
            name,
            value: v,
            checked: v === value,
            onchange: ()=>onpick(v)
        }), h('span', h('b', title), help && h('small', help)))));
export const empty = (ic, title, text, ...more)=>h('div.empty', h('div.ic', icon(ic, 26)), h('h3', title), h('p', text), more);
export const head = (title, sub, ...right)=>h('div.page-head', h('div', h('h1', title), sub && h('p', sub)), right);
export const loading = ()=>h('div.empty', '불러오는 중…');
export const table = (cols, rows, cls = '')=>h('div.tw', {
        class: cls
    }, h('table', h('thead', h('tr', cols.map((c)=>c instanceof Node && c.tagName === 'TH' ? c : h('th', c)))), h('tbody', rows)));
export const MK = {
    coupang: [
        '쿠',
        '#b91c1c',
        '쿠팡'
    ],
    smartstore: [
        'N',
        '#15803d',
        '스마트스토어'
    ],
    auction: [
        'A',
        '#dc2626',
        '옥션'
    ],
    gmarket: [
        'G',
        '#0f766e',
        '지마켓'
    ],
    st11: [
        '11',
        '#e11d48',
        '11번가'
    ],
    cafe24: [
        '24',
        '#334155',
        '카페24'
    ],
    kakao: [
        'K',
        '#a16207',
        '카카오'
    ],
    toss: [
        'T',
        '#2563eb',
        '토스'
    ],
    esm: [
        'E',
        '#0369a1',
        'ESM (지마켓·옥션)'
    ]
};
export const SRC = {
    taobao: [
        '타',
        '#c2410c',
        '타오바오'
    ],
    amazon: [
        'a',
        '#111827',
        '아마존'
    ],
    ali: [
        '알',
        '#dc2626',
        '알리익스프레스'
    ]
};
export const mk = (id, map = MK)=>h('i.mk', {
        style: `background:${map[id]?.[1] ?? '#64748b'}`,
        title: map[id]?.[2] ?? id
    }, map[id]?.[0] ?? '?');
export const mkName = (id)=>MK[id]?.[2] ?? id;
export async function saveExcel(name, rows) {
    const a = h('a', {
        href: URL.createObjectURL(await post('/api/xlsx', {
            name,
            rows
        })),
        download: `${name}.xlsx`
    });
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href), 5000);
}
export const pickFile = (accept, multiple = false)=>new Promise((done)=>{
        const i = h('input', {
            type: 'file',
            accept,
            multiple,
            onchange: ()=>done(multiple ? [
                    ...i.files
                ] : i.files[0]),
            oncancel: ()=>done(null)
        });
        i.click();
    });
export async function readExcel() {
    const f = await pickFile('.xlsx');
    return f ? (await post('/api/xlsx/read', f)).rows : null;
}
export function picker(ids, onchange) {
    const set = new Set(), boxes = new Map();
    let last = null, drag = null;
    const flip = (id, on)=>on ? set.add(id) : set.delete(id);
    function mark() {
        boxes.forEach((b, id)=>{
            b.checked = set.has(id);
            b.closest('tr')?.classList.toggle('sel', set.has(id));
        });
        all.checked = ids.length > 0 && ids.every((i)=>set.has(i));
        all.indeterminate = set.size > 0 && !all.checked;
        onchange?.(set);
    }
    const all = h('input', {
        type: 'checkbox',
        'aria-label': '전체 선택',
        onchange: ()=>{
            ids.forEach((i)=>flip(i, all.checked));
            mark();
        }
    });
    function box(id) {
        const b = h('input', {
            type: 'checkbox',
            'aria-label': '선택',
            onclick: (e)=>{
                const [x, y] = [
                    ids.indexOf(last),
                    ids.indexOf(id)
                ].sort((m, n)=>m - n);
                if (e.shiftKey && x >= 0) ids.slice(x, y + 1).forEach((i)=>flip(i, b.checked));
                else flip(id, b.checked);
                last = id;
                mark();
            }
        });
        boxes.set(id, b);
        return b;
    }
    function row(tr, id) {
        tr.addEventListener('mousedown', (e)=>{
            if (e.button || e.target.closest('input,select,textarea,button,a,.edit')) return;
            drag = !set.has(id);
            flip(id, drag);
            last = id;
            mark();
            addEventListener('mouseup', ()=>{
                drag = null;
            }, {
                once: true
            });
        });
        tr.addEventListener('mouseenter', ()=>{
            if (drag !== null) {
                flip(id, drag);
                mark();
            }
        });
        return tr;
    }
    return {
        set,
        all,
        box,
        row,
        mark,
        list: ()=>[
                ...set
            ],
        pick (list) {
            set.clear();
            list.forEach((i)=>set.add(i));
            mark();
        }
    };
}
const TOUCH = matchMedia('(hover:none)');
export function inline(text, value, save, title = TOUCH.matches ? '눌러 고치기' : '두 번 눌러 고치기') {
    const shown = h('span.edit', {
        title,
        tabindex: 0,
        ondblclick: open,
        onclick: ()=>{
            if (TOUCH.matches) open();
        },
        onkeydown: (e)=>{
            if ([
                'Enter',
                'F2'
            ].includes(e.key)) {
                e.preventDefault();
                open();
            }
        }
    }, text);
    function open() {
        let done = false;
        const back = ()=>{
            done = true;
            input.replaceWith(shown);
        };
        const input = h('input', {
            value: value ?? '',
            'aria-label': title,
            onkeydown: (e)=>{
                if (e.key === 'Enter') {
                    e.preventDefault();
                    input.blur();
                }
                if (e.key === 'Escape') back();
            },
            onblur: async ()=>{
                if (done) return;
                if (input.value === String(value ?? '')) return back();
                done = true;
                try {
                    await save(input.value);
                } catch (e) {
                    toast(e.message, true);
                    input.replaceWith(shown);
                }
            }
        });
        shown.replaceWith(input);
        input.focus();
        input.select();
    }
    return shown;
}
