const utf8 = new TextEncoder(), MODULUS = 65521, BLOCK = 65535;
export class Buffer extends Uint8Array {
    static from(v, enc) {
        if (typeof v !== 'string') return super.from(v instanceof ArrayBuffer ? new Uint8Array(v) : v);
        return super.from(/^base64/.test(enc ?? '') ? Uint8Array.from(atob(v.replace(/-/g, '+').replace(/_/g, '/')), (c)=>c.charCodeAt(0)) : utf8.encode(v));
    }
    static alloc(n) {
        return new Buffer(n);
    }
    static isBuffer(v) {
        return v instanceof Buffer;
    }
    static concat(list) {
        const out = new Buffer(list.reduce((n, b)=>n + b.length, 0));
        list.reduce((at, b)=>{
            out.set(b, at);
            return at + b.length;
        }, 0);
        return out;
    }
    writeUInt32BE(n, at = 0) {
        new DataView(this.buffer, this.byteOffset).setUint32(at, n);
        return at + 4;
    }
    toString(enc) {
        if (enc === 'hex') return [
            ...this
        ].map((b)=>b.toString(16).padStart(2, '0')).join('');
        if (!/^base64/.test(enc ?? '')) return new TextDecoder().decode(this);
        let s = '';
        for (const b of this)s += String.fromCharCode(b);
        return enc === 'base64url' ? btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : btoa(s);
    }
}
const no = (name)=>()=>{
        throw new Error(`구경용에는 없는 기능입니다: ${name}`);
    };
export const randomBytes = (n)=>crypto.getRandomValues(Buffer.alloc(n));
export const randomUUID = ()=>{
    const b = randomBytes(16);
    b[6] = b[6] & 15 | 64;
    b[8] = b[8] & 63 | 128;
    return b.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
};
export const randomInt = (a, b)=>{
    const [lo, hi] = b === undefined ? [
        0,
        a
    ] : [
        a,
        b
    ];
    return lo + Math.floor(Math.random() * (hi - lo));
};
export const createHmac = no('서명'), timingSafeEqual = no('토큰 확인'), connect = no('메일 연결'), createServer = no('서버'), inflateRawSync = no('압축 풀기'), deflateRawSync = no('압축');
export const files = new Map();
export const join = (...p)=>p.join('/').replace(/\/+/g, '/');
export const mkdirSync = ()=>{}, writeFileSync = (path, data)=>{
    files.set(path, data);
};
export const readFile = no('파일 읽기'), normalize = no('경로'), extname = no('경로'), sep = '/';
const TABLE = Array.from({
    length: 256
}, (_, n)=>{
    for(let k = 0; k < 8; k++)n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1;
    return n >>> 0;
});
export const crc32 = (data)=>{
    let c = ~0;
    for (const b of data)c = TABLE[(c ^ b) & 255] ^ c >>> 8;
    return ~c >>> 0;
};
export function deflateSync(raw) {
    const parts = [
        Buffer.from([
            0x78,
            1
        ])
    ];
    let a = 1, b = 0;
    for(let i = 0; i < raw.length; i += BLOCK){
        const p = raw.subarray(i, i + BLOCK), n = p.length;
        parts.push(Buffer.from([
            +(i + BLOCK >= raw.length),
            n & 255,
            n >> 8,
            ~n & 255,
            ~n >> 8 & 255
        ]), p);
    }
    for (const x of raw){
        a = (a + x) % MODULUS;
        b = (b + a) % MODULUS;
    }
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(b * 65536 + a);
    return Buffer.concat([
        ...parts,
        tail
    ]);
}
export class DatabaseSync {
    #kinds = new Map();
    #saved = null;
    get isTransaction() {
        return this.#saved !== null;
    }
    close() {}
    exec(sql) {
        if (/^BEGIN/.test(sql)) this.#saved = new Map([
            ...this.#kinds
        ].map(([k, rows])=>[
                k,
                new Map(rows)
            ]));
        if (/^ROLLBACK/.test(sql)) this.#kinds = this.#saved;
        if (/^(COMMIT|ROLLBACK)/.test(sql)) this.#saved = null;
    }
    prepare(sql) {
        const of = (kind)=>this.#kinds.get(kind) ?? this.#kinds.set(kind, new Map()).get(kind);
        const found = Object.entries({
            'SELECT data FROM docs WHERE kind=? ORDER BY seq': {
                all: (kind)=>[
                        ...of(kind).values()
                    ].sort((x, y)=>x.seq - y.seq)
            },
            'SELECT data FROM docs WHERE kind=? AND id=?': {
                get: (kind, id)=>of(kind).get(id)
            },
            'INSERT INTO docs': {
                run: (kind, id, _, data)=>{
                    const rows = of(kind);
                    rows.set(id, {
                        seq: rows.get(id)?.seq ?? Math.max(0, ...[
                            ...rows.values()
                        ].map((r)=>r.seq)) + 1,
                        data
                    });
                }
            },
            'UPDATE docs SET seq': {
                run: (seq, kind, id)=>{
                    const row = of(kind).get(id);
                    if (row) of(kind).set(id, {
                        ...row,
                        seq
                    });
                }
            },
            'DELETE FROM docs WHERE kind=? AND id=?': {
                run: (kind, id)=>({
                        changes: +of(kind).delete(id)
                    })
            },
            'DELETE FROM docs WHERE kind=?': {
                run: (kind)=>{
                    const changes = of(kind).size;
                    of(kind).clear();
                    return {
                        changes
                    };
                }
            },
            'SELECT COUNT(*)': {
                get: (kind)=>({
                        n: of(kind).size
                    })
            }
        }).filter(([start])=>sql.startsWith(start)).sort(([x], [y])=>y.length - x.length)[0];
        if (!found) throw new Error(`모르는 문장입니다: ${sql}`);
        return found[1];
    }
}
