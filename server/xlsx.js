import { deflateRawSync, inflateRawSync, crc32 } from 'node:zlib';
const MAX_BYTES = 60e6;
const x = (s)=>String(s).replace(/[&<>"]/g, (c)=>({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;'
        })[c]).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
const un = (s)=>s.replace(/&(lt|gt|quot|apos|amp|#x?[0-9a-f]+);/gi, (_, e)=>({
            lt: '<',
            gt: '>',
            quot: '"',
            apos: "'",
            amp: '&'
        })[e] ?? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)));
const colName = (i)=>{
    let s = '';
    for(i++; i; i = Math.floor((i - 1) / 26))s = String.fromCharCode(65 + (i - 1) % 26) + s;
    return s;
};
const colIndex = (r)=>[
        ...r.replace(/\d/g, '')
    ].reduce((n, c)=>n * 26 + c.charCodeAt(0) - 64, 0) - 1;
export function zip(files) {
    const parts = [], dir = [];
    let at = 0;
    for (const [name, text] of files){
        const n = Buffer.from(name), raw = Buffer.from(text), body = deflateRawSync(raw), h = Buffer.alloc(30), d = Buffer.alloc(46);
        h.writeUInt32LE(0x04034b50, 0);
        h.writeUInt16LE(20, 4);
        h.writeUInt16LE(0x800, 6);
        h.writeUInt16LE(8, 8);
        h.writeUInt16LE(0x21, 12);
        h.writeUInt32LE(crc32(raw), 14);
        h.writeUInt32LE(body.length, 18);
        h.writeUInt32LE(raw.length, 22);
        h.writeUInt16LE(n.length, 26);
        d.writeUInt32LE(0x02014b50, 0);
        d.writeUInt16LE(20, 4);
        h.copy(d, 6, 4, 30);
        d.writeUInt32LE(at, 42);
        parts.push(h, n, body);
        dir.push(d, n);
        at += 30 + n.length + body.length;
    }
    const cd = Buffer.concat(dir), end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(files.length, 8);
    end.writeUInt16LE(files.length, 10);
    end.writeUInt32LE(cd.length, 12);
    end.writeUInt32LE(at, 16);
    return Buffer.concat([
        ...parts,
        cd,
        end
    ]);
}
export function writeXlsx(rows, sheet = '시트1') {
    const cell = (v, r, c)=>{
        const ref = colName(c) + (r + 1);
        if (v === null || v === undefined || v === '') return '';
        return typeof v === 'number' && Number.isFinite(v) ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`;
    };
    const data = rows.map((row, r)=>`<row r="${r + 1}">${row.map((v, c)=>cell(v, r, c)).join('')}</row>`).join('');
    const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', ns = 'http://schemas.openxmlformats.org', rel = `${ns}/officeDocument/2006/relationships`, ct = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
    return zip([
        [
            '[Content_Types].xml',
            `${head}<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${ct}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${ct}.worksheet+xml"/></Types>`
        ],
        [
            '_rels/.rels',
            `${head}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`
        ],
        [
            'xl/workbook.xml',
            `${head}<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets><sheet name="${x(sheet)}" sheetId="1" r:id="rId1"/></sheets></workbook>`
        ],
        [
            'xl/_rels/workbook.xml.rels',
            `${head}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`
        ],
        [
            'xl/worksheets/sheet1.xml',
            `${head}<worksheet xmlns="${ns}/spreadsheetml/2006/main"><sheetData>${data}</sheetData></worksheet>`
        ]
    ]);
}
function unzip(buf) {
    const end = buf.lastIndexOf(Buffer.from([
        0x50,
        0x4b,
        5,
        6
    ]));
    if (end < 0) throw new Error('엑셀(.xlsx) 파일이 아닙니다');
    const out = {};
    let p = buf.readUInt32LE(end + 16), total = 0;
    for(let i = buf.readUInt16LE(end + 10); i > 0; i--){
        const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), at = buf.readUInt32LE(p + 42);
        const name = buf.toString('utf8', p + 46, p + 46 + nl);
        if (/^xl\/(worksheets\/sheet1|sharedStrings)\.xml$/.test(name)) {
            const from = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), body = buf.subarray(from, from + size);
            const text = method ? inflateRawSync(body, {
                maxOutputLength: MAX_BYTES
            }) : body;
            if ((total += text.length) > MAX_BYTES) throw new Error('엑셀 파일이 너무 큽니다');
            out[name] = text.toString('utf8');
        }
        p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
    }
    return out;
}
function* parts(xml, tag) {
    const open = `<${tag}`, close = `</${tag}>`;
    for(let i = 0; (i = xml.indexOf(open, i)) >= 0;){
        const from = i + open.length;
        if (!/[\s>/]/.test(xml[from] ?? '')) {
            i = from;
            continue;
        }
        const end = xml.indexOf('>', from);
        if (end < 0) return;
        if (xml[end - 1] === '/') {
            yield [
                xml.slice(from, end - 1),
                undefined
            ];
            i = end + 1;
            continue;
        }
        const shut = xml.indexOf(close, end + 1);
        if (shut < 0) return;
        yield [
            xml.slice(from, end),
            xml.slice(end + 1, shut)
        ];
        i = shut + close.length;
    }
}
const texts = (s)=>[
        ...parts(s, 't')
    ].map(([, t])=>un(t ?? '')).join('');
export function readXlsx(buf) {
    const f = unzip(buf), sheet = f['xl/worksheets/sheet1.xml'];
    if (!sheet) throw new Error('엑셀에서 첫 시트를 찾지 못했습니다');
    return rowsOf(sheet, [
        ...parts(f['xl/sharedStrings.xml'] ?? '', 'si')
    ].map(([, si])=>texts(si ?? '')));
}
const LAST_COL = 16383, MAX_CELLS = 1_000_000, MAX_TEXT = 20_000_000;
export function rowsOf(sheet, shared) {
    const rows = [];
    let cells = 0, text = 0;
    for (const [, body] of parts(sheet, 'row')){
        const row = [];
        for (const [attrs, inner] of parts(body ?? '', 'c')){
            const ref = attrs.match(/r="([A-Z]{1,9})\d+"/), type = attrs.match(/t="(\w+)"/)?.[1], v = [
                ...parts(inner ?? '', 'v')
            ][0]?.[1];
            const val = type === 's' ? shared[+v] : type === 'inlineStr' ? texts(inner ?? '') : v === undefined ? '' : type === 'str' ? un(v) : Number.isFinite(+v) ? +v : un(v);
            const at = ref ? colIndex(ref[1]) : row.length;
            if (at > LAST_COL) throw new Error('엑셀 칸 번호가 올바르지 않습니다');
            if ((text += String(val ?? '').length) > MAX_TEXT) throw new Error('엑셀 글자가 너무 많습니다. 나눠서 올려 주세요');
            row[at] = val;
        }
        if ((cells += row.length + 1) > MAX_CELLS) throw new Error('엑셀 칸이 너무 많습니다. 나눠서 올려 주세요');
        rows.push(Array.from(row, (v)=>v ?? ''));
    }
    return rows;
}
