import { createHmac, randomBytes } from 'node:crypto';
import { AppError } from './db.js';
export function solapiAuth(id, secret, date = new Date().toISOString(), salt = randomBytes(16).toString('hex')) {
    const signature = createHmac('sha256', secret).update(date + salt).digest('hex');
    return `HMAC-SHA256 apiKey=${id}, date=${date}, salt=${salt}, signature=${signature}`;
}
const unsure = (why)=>Object.assign(new AppError(`문자를 보냈는지 확인하지 못했습니다(${why}). 솔라피의 발송 내역을 보고, 안 갔으면 [다시 보내기]를 켜고 보내세요`, 502), {
        unsure: true
    });
export async function sendSms(keys, list, f = fetch) {
    if (!keys.solapiKey || !keys.solapiSecret || !keys.smsFrom) throw new AppError('문자 연결 키가 없습니다. [내 정보 → 연결 키]에서 넣으세요');
    const from = keys.smsFrom.replace(/\D/g, '');
    const res = await f('https://api.solapi.com/messages/v4/send-many/detail', {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            authorization: solapiAuth(keys.solapiKey, keys.solapiSecret)
        },
        body: JSON.stringify({
            messages: list.map((m, i)=>({
                    to: m.to,
                    from,
                    text: m.text,
                    customFields: {
                        n: String(i)
                    }
                })),
            allowDuplicates: true
        }),
        signal: AbortSignal.timeout(30000)
    }).catch((e)=>{
        throw unsure(e.message);
    });
    const r = await res.json().catch(()=>null);
    if (res.status >= 500 || res.ok && !r) throw unsure(res.status);
    if (!res.ok) throw new AppError(`문자를 보내지 못했습니다: ${r?.errorMessage ?? res.status}`, 502);
    return new Set((r.failedMessageList ?? []).flatMap((f)=>f.customFields?.n !== undefined ? [
            Number(f.customFields.n)
        ] : list.flatMap((m, i)=>m.to === f.to ? [
                i
            ] : [])));
}
export async function checkCustoms(keys, { code, name, phone }, f = fetch) {
    if (!keys.unipass) throw new AppError('유니패스 인증키가 없습니다. [내 정보 → 연결 키]에서 넣으세요');
    const q = new URLSearchParams({
        crkyCn: keys.unipass,
        persEcm: code,
        pltxNm: name,
        cralTelno: String(phone).replace(/\D/g, '')
    });
    const res = await f(`https://unipass.customs.go.kr:38010/ext/rest/persEcmQry/retrievePersEcm?${q}`, {
        signal: AbortSignal.timeout(15000)
    });
    const xml = await res.text();
    if (!res.ok || !/<tCnt>/.test(xml)) throw new AppError('통관부호 조회 응답을 읽지 못했습니다', 502);
    const why = [
        ...xml.matchAll(/<errMsgCn>([^<]*)<\/errMsgCn>/g)
    ].map((m)=>m[1]).join(' ');
    return {
        ok: /<tCnt>\s*1\s*<\/tCnt>/.test(xml) && !why,
        reason: why
    };
}
