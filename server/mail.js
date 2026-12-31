import { connect } from 'node:tls';
import { AppError } from './db.js';
export const HOSTS = {
    naver: 'imap.naver.com',
    gmail: 'imap.gmail.com'
};
const KEEP_DAYS = 90, FIRST_DAYS = 14, MAX_NEW = 200;
const SENDERS = {
    coupang: [
        'coupang.com'
    ],
    smartstore: [
        '.naver.com',
        'navercorp.com'
    ],
    gmarket: [
        'gmarket.co.kr',
        'esmplus.com',
        'ebay.co.kr',
        'auction.co.kr'
    ],
    st11: [
        '11st.co.kr',
        '11stcorp.com'
    ],
    cafe24: [
        'cafe24.com',
        'cafe24corp.com'
    ]
};
const KINDS = [
    [
        '반품·교환·취소',
        /반품|교환|취소|환불/
    ],
    [
        '문의',
        /문의|질문|Q&A|답변/i
    ],
    [
        '지재권·판매중지',
        /지식재산|지재권|상표|판매\s*중지|판매금지|소명|위반/
    ],
    [
        '정산',
        /정산|입금|세금계산서/
    ],
    [
        '주문·배송',
        /주문|발송|배송|결제/
    ]
];
const text = (buf, charset)=>{
    try {
        return new TextDecoder(charset || 'utf-8').decode(buf);
    } catch  {
        return new TextDecoder().decode(buf);
    }
};
const quoted = (s)=>Buffer.from(s.replace(/=\r?\n/g, '').replace(/=([0-9a-f]{2})/gi, (_, h)=>String.fromCharCode(parseInt(h, 16))), 'latin1');
export const decodeWords = (s)=>String(s ?? '').replace(/(=\?[^?]+\?[bq]\?[^?]*\?=)\s+(?==\?)/gi, '$1').replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi, (_, cs, enc, v)=>text(/b/i.test(enc) ? Buffer.from(v, 'base64') : quoted(v.replace(/_/g, ' ')), cs));
function headBody(raw) {
    const i = raw.search(/\r?\n\r?\n/), head = i < 0 ? raw : raw.slice(0, i), h = {};
    for (const l of head.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)){
        const k = l.indexOf(':');
        if (k > 0) h[l.slice(0, k).toLowerCase()] ??= l.slice(k + 1).trim();
    }
    return {
        h,
        body: i < 0 ? '' : raw.slice(i).replace(/^\r?\n\r?\n/, '')
    };
}
function parts(raw, depth = 0) {
    const { h, body } = headBody(raw), type = h['content-type'] ?? 'text/plain', b = type.match(/boundary="?([^";]+)"?/i)?.[1];
    if (/^multipart\//i.test(type) && b && depth < 6) return body.split(`--${b}`).slice(1, -1).flatMap((p)=>parts(p.replace(/^\r?\n/, ''), depth + 1));
    const enc = (h['content-transfer-encoding'] ?? '').toLowerCase(), buf = enc === 'base64' ? Buffer.from(body, 'base64') : enc === 'quoted-printable' ? quoted(body) : Buffer.from(body, 'latin1');
    return [
        {
            type: type.split(';')[0].toLowerCase().trim(),
            text: /^text\//i.test(type) ? text(buf, type.match(/charset="?([^";\s]+)/i)?.[1]) : ''
        }
    ];
}
export function parseMail(buf) {
    const raw = buf.toString('latin1'), { h } = headBody(raw), all = parts(raw), plain = all.find((p)=>p.type === 'text/plain' && p.text.trim()), html = all.find((p)=>p.type === 'text/html');
    const from = decodeWords(h.from), addr = from.match(/<([^>]+)>/)?.[1] ?? from.trim(), date = new Date(h.date ?? NaN);
    return {
        messageId: h['message-id'] ?? '',
        from: addr.toLowerCase(),
        fromName: from.replace(/<[^>]*>/, '').replace(/"/g, '').trim(),
        subject: decodeWords(h.subject),
        date: isNaN(date) ? null : date.toISOString(),
        text: (plain?.text ?? (html?.text ?? '').replace(/<(style|script)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>|<\/(p|div|tr|li)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim().slice(0, 20000)
    };
}
export function classify(m) {
    const host = m.from.split('@')[1] ?? '', market = Object.entries(SENDERS).find(([, l])=>l.some((d)=>host === d || host.endsWith(d.startsWith('.') ? d : '.' + d)))?.[0] ?? null;
    return {
        market,
        kind: KINDS.find(([, re])=>re.test(m.subject + ' ' + m.text.slice(0, 500)))?.[0] ?? '기타'
    };
}
export const withinDays = (iso, days, now = Date.now())=>now - Date.parse(iso) <= days * 864e5;
class Imap {
    constructor(host){
        this.host = host;
        this.buf = Buffer.alloc(0);
        this.n = 0;
    }
    open() {
        return new Promise((ok, no)=>{
            this.s = connect({
                host: this.host,
                port: 993,
                servername: this.host
            });
            this.s.setTimeout(30000, ()=>this.s.destroy(new Error('시간 초과')));
            this.s.on('data', (d)=>{
                this.buf = Buffer.concat([
                    this.buf,
                    d
                ]);
                this.check?.();
            });
            this.s.on('error', (e)=>{
                this.fail?.(e);
                no(e);
            });
            this.s.on('close', ()=>this.fail?.(new Error('연결이 끊겼습니다')));
            this.fail = no;
            this.check = ()=>{
                if (this.buf.includes('\r\n')) {
                    this.buf = Buffer.alloc(0);
                    ok();
                }
            };
        });
    }
    cmd(line) {
        const tag = 'A' + ++this.n;
        return new Promise((ok, no)=>{
            this.fail = no;
            this.check = ()=>{
                const t = this.buf.toString('latin1'), m = t.match(new RegExp(`(?:^|\\r\\n)${tag} (OK|NO|BAD)([^\\r\\n]*)\\r\\n`));
                if (!m) return;
                const out = this.buf.subarray(0, m.index);
                this.buf = Buffer.alloc(0);
                this.check = null;
                m[1] === 'OK' ? ok(out) : no(new AppError(`메일 서버가 거절했습니다(${m[1]})`, 502));
            };
            this.s.write(`${tag} ${line}\r\n`);
        });
    }
    close() {
        this.s?.destroy();
    }
}
const quote = (s)=>{
    if (/[\r\n\0]/.test(s)) throw new AppError('쓸 수 없는 글자가 있습니다');
    return `"${s.replace(/[\\"]/g, '\\$&')}"`;
};
const imapDate = (d)=>`${d.getDate()}-${[
        'Jan',
        'Feb',
        'Mar',
        'Apr',
        'May',
        'Jun',
        'Jul',
        'Aug',
        'Sep',
        'Oct',
        'Nov',
        'Dec'
    ][d.getMonth()]}-${d.getFullYear()}`;
async function login({ provider, email, password }) {
    const c = new Imap(HOSTS[provider]);
    try {
        await c.open();
        await c.cmd(`LOGIN ${quote(email)} ${quote(password)}`);
        return c;
    } catch (e) {
        c.close();
        throw e instanceof AppError ? new AppError('메일 로그인이 안 됐습니다. 앱 비밀번호와 IMAP 사용 설정을 확인하세요', 502) : new AppError(`메일 서버에 연결하지 못했습니다: ${e.message}`, 502);
    }
}
const validity = (buf)=>buf.toString('latin1').match(/UIDVALIDITY (\d+)/i)?.[1] ?? '';
export async function testMail(acc) {
    const c = await login(acc);
    c.close();
    return {
        ok: true
    };
}
export async function syncMail(db, acc, now = Date.now()) {
    const c = await login(acc);
    try {
        const uv = validity(await c.cmd('EXAMINE INBOX')), seen = uv === (acc.uidValidity ?? uv) ? acc.lastUid ?? 0 : 0;
        const found = (await c.cmd(`UID SEARCH SINCE ${imapDate(new Date(now - FIRST_DAYS * 864e5))}`)).toString('latin1').match(/\* SEARCH([\d ]*)/)?.[1].trim().split(' ').filter(Boolean).map(Number) ?? [];
        let added = 0, last = seen;
        for (const uid of found.filter((u)=>u > seen).slice(0, MAX_NEW)){
            const r = await c.cmd(`UID FETCH ${uid} (BODY.PEEK[]<0.300000>)`), size = r.toString('latin1').match(/\{(\d+)\}\r\n/);
            last = uid;
            if (!size) continue;
            const m = parseMail(r.subarray(size.index + size[0].length, size.index + size[0].length + +size[1])), kind = classify(m);
            if (kind.market && m.date) {
                db.put('mail', {
                    id: `${acc.id}|${uv}|${uid}`,
                    accountId: acc.id,
                    uid,
                    uidValidity: uv,
                    done: false,
                    ...m,
                    ...kind
                });
                added++;
            }
        }
        db.patch('mailAccount', acc.id, {
            lastUid: last,
            uidValidity: uv,
            checkedAt: db.now(),
            error: ''
        });
        db.list('mail').filter((m)=>!withinDays(m.date, KEEP_DAYS, now)).forEach((m)=>db.remove('mail', m.id));
        return {
            added
        };
    } finally{
        c.close();
    }
}
export async function deleteMail(acc, mails) {
    const c = await login(acc), uids = mails.map((m)=>Number(m.uid)).join(',');
    try {
        const uv = validity(await c.cmd('SELECT INBOX'));
        if (mails.some((m)=>m.uidValidity !== uv)) throw new AppError('메일함의 번호가 바뀌어 다른 메일을 지울 수 있습니다. 메일을 다시 가져온 뒤 지워 주세요');
        await c.cmd(`UID STORE ${uids} +FLAGS (\\Deleted)`);
        await c.cmd(`UID EXPUNGE ${uids}`);
    } finally{
        c.close();
    }
}
