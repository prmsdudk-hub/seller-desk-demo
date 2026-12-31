import { AppError } from './db.js';
import { webUrl } from './net.js';
const MAX_HTML = 2_000_000, MAX_ROUNDS = 20, MAX_MISSES = 50, MISS_WORK = 5e6;
const OK_TAGS = new Set('p div span br b strong i em u s strike h1 h2 h3 h4 h5 h6 ul ol li a img table thead tbody tr td th blockquote hr center font figure figcaption sup sub'.split(' '));
const OK_ATTRS = new Set('href src alt style width height align colspan rowspan color size target'.split(' '));
const OK_LINK = /^(https?:\/\/|\/\/|\/images\/)/i, BAD_STYLE = /url\s*\(|expression|\\|position\s*:\s*(fixed|absolute|sticky)|&(?!quot;)/i, HIDDEN_CHAR = /&(?!amp;)\w+;|&#/;
const ATTR = /([^\s"'<>/=]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+))?/g;
const attrsOf = (text)=>[
        ...text.matchAll(ATTR)
    ].map(([, k, v = ''])=>[
            k.toLowerCase(),
            v.replace(/^["']|["']$/g, '').trim()
        ]).filter(([k, v])=>OK_ATTRS.has(k) && !([
            'href',
            'src'
        ].includes(k) && (!OK_LINK.test(v) || HIDDEN_CHAR.test(v))) && !(k === 'src' && /^(https?:)?\/\//i.test(v) && !webUrl(v.replace(/^\/\//, 'https://').replace(/&amp;/g, '&'))) && !(k === 'style' && BAD_STYLE.test(v))).map(([k, v])=>` ${k}="${v.replace(/"/g, '&quot;').replace(/</g, '&lt;')}"`).join('');
function dropGone(html) {
    const open = /<(script|style|iframe|object|embed|template|noscript|svg|math)\b/gi, none = new Set();
    let out = '', at = 0;
    for(let m; m = open.exec(html);){
        const tag = m[1].toLowerCase(), close = new RegExp(`</${tag}\\s*>`, 'gi');
        if (none.has(tag)) continue;
        close.lastIndex = open.lastIndex;
        if (!close.exec(html)) {
            none.add(tag);
            continue;
        }
        out += html.slice(at, m.index);
        at = open.lastIndex = close.lastIndex;
    }
    return out + html.slice(at);
}
function tagEnd(s, from) {
    const stop = /[>"']/g;
    stop.lastIndex = from;
    for(let m; m = stop.exec(s);){
        if (m[0] === '>') return m.index;
        const end = s.indexOf(m[0], m.index + 1);
        if (end < 0) return -1;
        stop.lastIndex = end + 1;
    }
    return -1;
}
function strip(html) {
    const s = dropGone(html), name = /<(\/?)([a-z][\w-]*)/iy;
    const allowed = Math.min(MAX_MISSES, Math.max(3, MISS_WORK / s.length));
    let out = '', at = 0, misses = 0, comments = true;
    for(let i; (i = s.indexOf('<', at)) >= 0;){
        out += s.slice(at, i);
        if (comments && s.startsWith('<!--', i)) {
            const end = s.indexOf('-->', i + 4);
            if (end >= 0) {
                at = end + 3;
                continue;
            }
            comments = false;
        }
        name.lastIndex = i;
        const m = misses < allowed ? name.exec(s) : null, end = m ? tagEnd(s, name.lastIndex) : -1;
        if (end < 0) {
            if (m) misses++;
            out += '&lt;';
            at = i + 1;
            continue;
        }
        const tag = m[2].toLowerCase();
        if (OK_TAGS.has(tag)) out += m[1] ? `</${tag}>` : `<${tag}${attrsOf(s.slice(i + m[0].length, end))}>`;
        at = end + 1;
    }
    return out + s.slice(at);
}
const VIDEO = /<iframe\b([^<>]{0,2000})>\s{0,200}<\/iframe>/gi, VIDEO_SRC = /\bsrc\s*=\s*"https:\/\/(www\.youtube\.com\/embed|player\.vimeo\.com\/video)\/([\w-]+)[^"]*"/i;
export function cleanHtml(input) {
    const text = String(input ?? '');
    if (text.length > MAX_HTML) throw new AppError('상세페이지 글이 너무 깁니다');
    let html = text.replace(/[⟦⟧]/g, '').replace(/https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?(?=\/images\/)/gi, '').replace(VIDEO, (all, attrs)=>{
        const v = attrs.match(VIDEO_SRC);
        return v ? `⟦${v[1]}/${v[2]}⟧` : all;
    }), before, rounds = 0;
    do {
        before = html;
        html = strip(html);
    }while (html !== before && ++rounds < MAX_ROUNDS)
    if (html !== before) html = html.replaceAll('<', '&lt;');
    return html.replace(/⟦(www\.youtube\.com\/embed|player\.vimeo\.com\/video)\/([\w-]+)⟧/g, '<iframe src="https://$1/$2" width="640" height="360" allowfullscreen></iframe>');
}
