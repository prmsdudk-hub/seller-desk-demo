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
    writeUInt32LE(n, at = 0) {
        new DataView(this.buffer, this.byteOffset).setUint32(at, n, true);
        return at + 4;
    }
    writeUInt16LE(n, at = 0) {
        new DataView(this.buffer, this.byteOffset).setUint16(at, n, true);
        return at + 2;
    }
    readUInt32LE(at = 0) {
        return new DataView(this.buffer, this.byteOffset, this.length).getUint32(at, true);
    }
    readUInt16LE(at = 0) {
        return new DataView(this.buffer, this.byteOffset, this.length).getUint16(at, true);
    }
    copy(to, at = 0, from = 0, end = this.length) {
        to.set(this.subarray(from, end), at);
        return end - from;
    }
    lastIndexOf(v, ...rest) {
        if (typeof v === 'number') return super.lastIndexOf(v, ...rest);
        for(let i = this.length - v.length; i >= 0; i--)if (v.every((b, k)=>this[i + k] === b)) return i;
        return -1;
    }
    toString(enc, from, end) {
        if (from !== undefined) return this.subarray(from, end).toString(enc);
        if (enc === 'hex') return [
            ...this
        ].map((b)=>b.toString(16).padStart(2, '0')).join('');
        if (!/^base64/.test(enc ?? '')) return new TextDecoder().decode(this);
        let s = '';
        for (const b of this)s += String.fromCharCode(b);
        return enc === 'base64url' ? btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : btoa(s);
    }
}
globalThis.Buffer ??= Buffer;
const no = (name)=>()=>{
        throw new Error(`연습용에는 없는 기능입니다: ${name}`);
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
export const createHmac = ()=>({
        update () {
            return this;
        },
        digest: ()=>'demo'
    });
export const readdirSync = no('폴더 읽기'), statSync = no('파일 크기'), rmSync = no('파일 지우기'), createHash = no('섞기'), timingSafeEqual = no('토큰 확인'), connect = no('메일 연결'), createServer = no('서버');
export const files = new Map(), existsSync = (path)=>files.has(path);
export const join = (...p)=>p.join('/').replace(/\/+/g, '/');
export const hooks = {
    write: ()=>{}
};
export const mkdirSync = ()=>{}, writeFileSync = (path, data)=>{
    files.set(path, data);
    hooks.write();
};
export const readFile = async (path)=>files.get(path) ?? (()=>{
        throw new Error('없는 파일입니다');
    })();
export const normalize = no('경로'), extname = no('경로'), sep = '/';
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
export function deflateRawSync(raw) {
    const parts = raw.length ? [] : [
        Buffer.from([
            1,
            0,
            0,
            255,
            255
        ])
    ];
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
    return Buffer.concat(parts);
}
export function deflateSync(raw) {
    let a = 1, b = 0;
    for (const x of raw){
        a = (a + x) % MODULUS;
        b = (b + a) % MODULUS;
    }
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(b * 65536 + a);
    return Buffer.concat([
        Buffer.from([
            0x78,
            1
        ]),
        deflateRawSync(raw),
        tail
    ]);
}
const LEN = [
    3,
    4,
    5,
    6,
    7,
    8,
    9,
    10,
    11,
    13,
    15,
    17,
    19,
    23,
    27,
    31,
    35,
    43,
    51,
    59,
    67,
    83,
    99,
    115,
    131,
    163,
    195,
    227,
    258
], LEN_BITS = [
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    1,
    1,
    1,
    1,
    2,
    2,
    2,
    2,
    3,
    3,
    3,
    3,
    4,
    4,
    4,
    4,
    5,
    5,
    5,
    5,
    0
];
const DIST = [
    1,
    2,
    3,
    4,
    5,
    7,
    9,
    13,
    17,
    25,
    33,
    49,
    65,
    97,
    129,
    193,
    257,
    385,
    513,
    769,
    1025,
    1537,
    2049,
    3073,
    4097,
    6145,
    8193,
    12289,
    16385,
    24577
], DIST_BITS = DIST.map((_, i)=>Math.max(0, (i >> 1) - 1)), ORDER = [
    16,
    17,
    18,
    0,
    8,
    7,
    9,
    6,
    10,
    5,
    11,
    4,
    12,
    3,
    13,
    2,
    14,
    1,
    15
];
function tree(lengths) {
    const count = Array(16).fill(0), start = [
        0,
        0
    ], symbols = [];
    lengths.forEach((n)=>{
        if (n) count[n]++;
    });
    for(let i = 1; i < 15; i++)start[i + 1] = start[i] + count[i];
    lengths.forEach((n, s)=>{
        if (n) symbols[start[n]++] = s;
    });
    return {
        count,
        symbols
    };
}
const FIXED = [
    tree(Array.from({
        length: 288
    }, (_, i)=>i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)),
    tree(Array(30).fill(5))
];
export function inflateRawSync(buf, { maxOutputLength = Infinity } = {}) {
    let out = new Uint8Array(Math.max(1024, buf.length * 4)), n = 0, at = 0, bit = 0, last = 0;
    const broken = ()=>new Error('압축 파일이 깨졌습니다');
    const bits = (c)=>{
        let v = 0;
        for(let i = 0; i < c; i++){
            if (at >= buf.length) throw broken();
            v |= (buf[at] >> bit & 1) << i;
            if (++bit === 8) {
                bit = 0;
                at++;
            }
        }
        return v;
    };
    const symbol = (t)=>{
        let code = 0, first = 0, index = 0;
        for(let i = 1; i < 16; i++){
            code |= bits(1);
            const c = t.count[i];
            if (code - c < first) return t.symbols[index + code - first];
            index += c;
            first = first + c << 1;
            code <<= 1;
        }
        throw broken();
    };
    const put = (b)=>{
        if (n >= maxOutputLength) throw new Error('파일이 너무 큽니다');
        if (n === out.length) {
            const big = new Uint8Array(n * 2);
            big.set(out);
            out = big;
        }
        out[n++] = b;
    };
    function trees() {
        const lits = bits(5) + 257, dists = bits(5) + 1, codes = bits(4) + 4, small = Array(19).fill(0), all = [];
        for(let i = 0; i < codes; i++)small[ORDER[i]] = bits(3);
        for(const t = tree(small); all.length < lits + dists;){
            const s = symbol(t);
            if (s < 16) all.push(s);
            else {
                const v = s === 16 ? all.at(-1) : 0, times = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7);
                for(let k = 0; k < times; k++)all.push(v);
            }
        }
        return [
            tree(all.slice(0, lits)),
            tree(all.slice(lits))
        ];
    }
    while(!last){
        last = bits(1);
        const type = bits(2);
        if (type === 3) throw broken();
        if (type === 0) {
            if (bit) {
                bit = 0;
                at++;
            }
            const size = buf[at] | buf[at + 1] << 8;
            at += 4;
            if (at + size > buf.length) throw broken();
            for(let i = 0; i < size; i++)put(buf[at++]);
            continue;
        }
        const [lit, dist] = type === 1 ? FIXED : trees();
        for(let s = symbol(lit); s !== 256; s = symbol(lit)){
            if (s < 256) {
                put(s);
                continue;
            }
            const size = LEN[s - 257] + bits(LEN_BITS[s - 257]), d = symbol(dist), back = DIST[d] + bits(DIST_BITS[d]);
            if (!(back <= n)) throw broken();
            for(let i = 0; i < size; i++)put(out[n - back]);
        }
    }
    return Buffer.from(out.slice(0, n).buffer);
}
export const stores = new Map();
export class DatabaseSync {
    #kinds;
    #saved = null;
    #path;
    constructor(path){
        this.#path = path;
        this.#kinds = stores.get(path) ?? new Map();
        stores.set(path, this.#kinds);
    }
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
        if (/^ROLLBACK/.test(sql)) {
            this.#kinds = this.#saved;
            stores.set(this.#path, this.#kinds);
        }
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
            'SELECT DISTINCT kind': {
                all: ()=>[
                        ...this.#kinds
                    ].filter(([, rows])=>rows.size).map(([kind])=>({
                            kind
                        }))
            },
            'SELECT COUNT(*)': {
                get: (kind)=>({
                        n: of(kind).size
                    })
            }
        }).filter(([start])=>sql.startsWith(start)).sort(([x], [y])=>y.length - x.length)[0];
        if (!found) throw new Error(`모르는 문장입니다: ${sql}`);
        const { run } = found[1];
        return run ? {
            run: (...a)=>{
                const r = run(...a);
                hooks.write();
                return r;
            }
        } : found[1];
    }
}
