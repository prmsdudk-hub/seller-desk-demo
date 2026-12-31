const esc = (s)=>s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const tidy = (s)=>String(s ?? '').replace(/\s+/g, ' ').trim();
const words = (s)=>tidy(s).split(' ').filter(Boolean);
const wordRe = (w)=>new RegExp(`(?<=^|\\s)${words(w).map(esc).join('\\s+')}(?=\\s|$)`, 'gi');
const partRe = (w)=>new RegExp(words(w).map(esc).join('\\s+'), 'gi');
const reFor = (r)=>r.mode === 'word' ? wordRe(r.word) : partRe(r.word);
export const addKeyword = (name, kw, where)=>{
    const n = tidy(name), k = tidy(kw), front = where === 'front';
    return !k || n === k || (front ? n.startsWith(`${k} `) : n.endsWith(` ${k}`)) ? n : front ? tidy(`${k} ${n}`) : tidy(`${n} ${k}`);
};
export const dedupeWords = (name)=>[
        ...new Set(words(name))
    ].join(' ');
export const stripSpecial = (name)=>tidy(String(name).replace(/[^0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ.\s]/gu, ' '));
export const replaceWord = (name, from, to, whole)=>tidy(String(name).replace(whole ? wordRe(from) : new RegExp(esc(from), 'gi'), ()=>to));
export function limitLength(name, max) {
    const list = words(name);
    let out = '';
    for (const w of list){
        const next = out ? `${out} ${w}` : w;
        if ([
            ...next
        ].length > max) break;
        out = next;
    }
    return out || [
        ...list[0] ?? ''
    ].slice(0, max).join('');
}
export function shuffle(name, fixed = 0, rand = Math.random) {
    const list = words(name), tail = list.slice(fixed);
    for(let i = tail.length - 1; i > 0; i--){
        const j = Math.floor(rand() * (i + 1));
        [tail[i], tail[j]] = [
            tail[j],
            tail[i]
        ];
    }
    return [
        ...list.slice(0, fixed),
        ...tail
    ].join(' ');
}
export const matchWord = (text, rule)=>reFor(rule).test(tidy(text));
export const removeWord = (text, rule)=>tidy(tidy(text).replace(reFor(rule), ' '));
export const convertWord = (text, rule)=>tidy(tidy(text).replace(reFor(rule), ()=>rule.to ?? ''));
const active = (rules, source)=>(rules ?? []).filter((r)=>!r.sources || r.sources.includes(source));
const wholeOnly = (r)=>({
        ...r,
        mode: 'word'
    });
function cleanOptions(options, remove, convert) {
    const seen = new Set(), names = new Set();
    return options.map((o)=>({
            ...o,
            name: convert.reduce((n, r)=>convertWord(n, wholeOnly(r)), remove.reduce((n, r)=>removeWord(n, wholeOnly(r)), o.name))
        })).filter((o)=>o.name && !seen.has(`${o.name}\n${o.price}`) && seen.add(`${o.name}\n${o.price}`)).map((o)=>{
        let name = o.name;
        for(let i = 2; names.has(name); i++)name = `${o.name} (${i})`;
        names.add(name);
        return {
            ...o,
            name
        };
    });
}
export function applyCollectRules(product, rules, source) {
    const ban = active(rules.ban, source), remove = active(rules.remove, source), convert = active(rules.convert, source);
    const hit = ban.find((r)=>matchWord(product.name, r));
    if (hit) return {
        blocked: hit.word,
        product
    };
    const optBan = ban.filter((r)=>r.option);
    const kept = product.options.filter((o)=>!optBan.some((r)=>matchWord(o.name, r)));
    if (product.options.length && !kept.length) return {
        blocked: optBan.find((r)=>matchWord(product.options[0].name, r)).word,
        product
    };
    const name = convert.reduce(convertWord, remove.reduce(removeWord, product.name));
    if (!name) return {
        blocked: '(이름이 모두 지워짐)',
        product
    };
    return {
        blocked: null,
        product: {
            ...product,
            name,
            options: cleanOptions(kept, remove.filter((r)=>r.option), convert.filter((r)=>r.option))
        }
    };
}
