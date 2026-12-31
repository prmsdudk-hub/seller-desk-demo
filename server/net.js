const INSIDE = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|0\.|\[)|\.(local|internal|lan|home|localhost)\.?$|^[^.]+\.?$/i;
export const isInside = (hostname)=>INSIDE.test(hostname);
export function webUrl(v) {
    try {
        const u = new URL(String(v));
        return /^https?:$/.test(u.protocol) && !isInside(u.hostname) ? u.href : null;
    } catch  {
        return null;
    }
}
export async function readSome(res, max) {
    const reader = res.body?.getReader(), parts = [];
    let size = 0;
    if (!reader) return Buffer.alloc(0);
    for(;;){
        const { done, value } = await reader.read();
        if (done) return Buffer.concat(parts);
        if ((size += value.length) > max) {
            await reader.cancel().catch(()=>{});
            throw new Error('받은 자료가 너무 큽니다');
        }
        parts.push(value);
    }
}
