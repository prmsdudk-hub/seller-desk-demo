import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { timingSafeEqual } from 'node:crypto';
import { join, normalize, extname, sep } from 'node:path';
import { AppError } from './db.js';
const TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp'
};
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: http: data: blob:; frame-src 'self' https://www.youtube.com https://player.vimeo.com; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";
export const HEADERS = {
    'content-security-policy': CSP,
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'cache-control': 'no-store'
};
export const JSON_TYPE = 'application/json; charset=utf-8', MAX_BODY = 40e6;
export const route = (method, path, fn)=>[
        method,
        new RegExp('^' + path.replace(/:\w+/g, '([^/]+)') + '$'),
        fn
    ];
export const sameText = (a, b)=>{
    const x = Buffer.from(String(a ?? '')), y = Buffer.from(String(b));
    return x.length === y.length && timingSafeEqual(x, y);
};
export async function readBody(req, max = MAX_BODY) {
    const parts = [];
    let size = 0;
    for await (const c of req){
        if ((size += c.length) > max) throw new AppError('보낸 자료가 너무 큽니다', 413);
        parts.push(c);
    }
    const buf = Buffer.concat(parts);
    if (!/json/.test(req.headers['content-type'] ?? '')) return buf;
    try {
        return buf.length ? JSON.parse(buf) : {};
    } catch  {
        throw new AppError('자료 모양이 올바르지 않습니다');
    }
}
export async function sendFile(roots, path, res) {
    const hit = Object.keys(roots).filter((r)=>path.startsWith(r)).sort((a, b)=>b.length - a.length)[0];
    const full = join(roots[hit], normalize(decodeURIComponent(path.slice(hit.length)) || 'index.html')), type = TYPES[extname(full)];
    if (!full.startsWith(roots[hit] + sep) || !type) throw new AppError('없는 파일입니다', 404);
    const data = await readFile(full).catch(()=>{
        throw new AppError('없는 파일입니다', 404);
    });
    res.writeHead(200, {
        ...HEADERS,
        'content-type': type
    }).end(data);
}
export function sendResult(r, res) {
    if (!Buffer.isBuffer(r?.file)) return res.writeHead(200, {
        ...HEADERS,
        'content-type': JSON_TYPE
    }).end(JSON.stringify(r ?? {
        ok: true
    }));
    const name = r.name ? {
        'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(r.name)}`
    } : {};
    return res.writeHead(200, {
        ...HEADERS,
        'content-type': r.type,
        ...name
    }).end(r.file);
}
export function makeServer({ routes, port, token, roots, log = console.error }) {
    const hosts = new Set([
        `127.0.0.1:${port}`,
        `localhost:${port}`
    ]), origins = new Set([
        ...hosts
    ].map((h)=>'http://' + h));
    function guard(req, path) {
        if (!hosts.has(req.headers.host)) throw new AppError('허용되지 않은 주소입니다', 403);
        if (path.startsWith('/api/collect/')) {
            if (!sameText(req.headers['x-seller-token'], token())) throw new AppError('토큰이 맞지 않습니다', 401);
            return;
        }
        const { origin } = req.headers, fromOther = origin ? !origins.has(origin) : req.method !== 'GET';
        if (fromOther || path.startsWith('/api/') && [
            'cross-site',
            'same-site'
        ].includes(req.headers['sec-fetch-site'])) throw new AppError('다른 사이트에서 온 요청은 받지 않습니다', 403);
    }
    async function handle(req, res) {
        const url = new URL(req.url, 'http://x'), path = url.pathname;
        guard(req, path);
        if (!path.startsWith('/api/')) return sendFile(roots, path, res);
        for (const [method, re, fn] of routes){
            const m = req.method === method && path.match(re);
            if (m) return sendResult(await fn({
                params: m.slice(1).map(decodeURIComponent),
                query: Object.fromEntries(url.searchParams),
                body: method === 'GET' ? null : await readBody(req)
            }), res);
        }
        throw new AppError('없는 주소입니다', 404);
    }
    return createServer((req, res)=>handle(req, res).catch((e)=>{
            if (!e.status) log('서버 오류', req.method, req.url.split('?')[0], e.stack);
            if (!res.headersSent) res.writeHead(e.status ?? 500, {
                ...HEADERS,
                'content-type': JSON_TYPE
            });
            res.end(JSON.stringify({
                error: e.status ? e.message : '앱 안에서 오류가 났습니다. 실행 창의 글을 확인하세요'
            }));
        }));
}
