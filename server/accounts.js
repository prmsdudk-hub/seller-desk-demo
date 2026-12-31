import { AppError, notFound } from './db.js';
export const MARKET_NAMES = {
    coupang: '쿠팡',
    smartstore: '스마트스토어',
    esm: 'ESM (지마켓·옥션)',
    st11: '11번가',
    cafe24: '카페24',
    kakao: '카카오쇼핑'
};
const AI = 'AI (번역·상품명·검수·사진)', AD = '네이버 검색광고 (키워드 검색량)', SHOP = '네이버 쇼핑 검색 (상품수·가격)', SMS = '솔라피 (문자 보내기)', CUSTOMS = '관세청 유니패스 (통관부호 조회)';
const field = (name, label, group, secret = false)=>({
        key: name,
        label,
        group,
        secret
    });
export const KEY_FIELDS = [
    field('openai', 'OpenAI API 키', AI, true),
    field('aiTextModel', '글 모델 이름', AI),
    field('aiImageModel', '사진 모델 이름', AI),
    field('adCustomer', '검색광고 고객 ID', AD),
    field('adKey', '검색광고 액세스 라이선스', AD, true),
    field('adSecret', '검색광고 비밀키', AD, true),
    field('shopId', 'Client ID', SHOP),
    field('shopSecret', 'Client Secret', SHOP, true),
    field('solapiKey', 'API Key', SMS, true),
    field('solapiSecret', 'API Secret', SMS, true),
    field('smsFrom', '보내는 번호', SMS),
    field('unipass', '유니패스 인증키', CUSTOMS, true)
];
const MAX_MAIL = 10;
function usedBy(db, a) {
    const { id } = a, listed = [
        ...db.list('product'),
        ...db.list('trash')
    ].filter((p)=>p.markets?.[a.market]?.some((e)=>e.accountId === id)).length, orders = db.list('order').filter((o)=>o.accountId === id).length, jobs = db.list('job').filter((j)=>j.accountId === id), unknown = jobs.flatMap((j)=>j.items ?? []).filter((i)=>i.status === 'unknown').length;
    return {
        busy: jobs.some((j)=>[
                'queued',
                'running',
                'waiting'
            ].includes(j.status)),
        what: [
            listed && `올린 상품 ${listed}개`,
            orders && `모은 주문 ${orders}건`,
            unknown && `[확인 필요] 상품 ${unknown}개`
        ].filter(Boolean).join(', ')
    };
}
export function removeAccount(db, id) {
    const a = db.get('account', id);
    if (!a) throw notFound('마켓 계정', id);
    const { what, busy } = usedBy(db, a);
    if (what) throw new AppError(`이 계정에 기록이 있어(${what}) 지울 수 없습니다. 안 쓰려면 [사용]을 끄세요(지웠다 다시 넣으면 같은 상품이 두 번 등록됩니다)`);
    if (busy) throw new AppError('이 계정으로 하는 중인 작업이 있어 지울 수 없습니다. 업로드 현황에서 먼저 멈추세요');
    return db.remove('account', id);
}
function keepSeller(db, api, old, was, next) {
    const idsOf = api.fixedIds ?? api.sellers ?? (()=>[]), now = idsOf(next).map((x)=>x.toLowerCase());
    if (idsOf(was).every((x)=>now.includes(x.toLowerCase()))) return;
    const { what, busy } = usedBy(db, old);
    if (what || busy) throw new AppError(`이 계정에 기록이 있어(${what || '하는 중인 작업'}) 판매자 ID 나 쇼핑몰을 바꾸거나 뺄 수 없습니다. 다른 판매자 ID 는 [계정 추가]로 넣으세요`);
}
const MAX_ACCOUNTS = 50;
export function makeVault(db, box) {
    function sealFields(fields, old = {}, input = {}) {
        const out = {};
        for (const { key: name, secret } of fields){
            const v = input[name];
            if (v === undefined || secret && v === '') out[name] = old[name];
            else if (v !== '') out[name] = box.seal(String(v).trim());
        }
        return Object.fromEntries(Object.entries(out).filter(([, v])=>v));
    }
    const openAll = (sealed)=>Object.fromEntries(Object.entries(sealed ?? {}).map(([k, v])=>[
                k,
                box.open(v)
            ]));
    const show = (fields, sealed = {})=>Object.fromEntries(fields.map(({ key: name, secret })=>[
                name,
                !sealed[name] ? '' : secret ? '저장됨' : box.open(sealed[name])
            ]));
    const savedKeys = ()=>db.get('setting', 'keys')?.sealed;
    function saveAccount(input, adapters) {
        const api = adapters[input.market], old = input.id ? db.get('account', input.id) : null;
        if (input.id && !old) throw notFound('마켓 계정', input.id);
        if (!api) throw new AppError('이 마켓은 아직 연결할 수 없습니다');
        if (!old && db.count('account') >= MAX_ACCOUNTS) throw new AppError(`마켓 계정은 ${MAX_ACCOUNTS}개까지 넣을 수 있습니다`);
        if (old && old.market !== input.market) throw new AppError('마켓은 바꿀 수 없습니다. 새로 추가하세요');
        if (!String(input.label ?? '').trim()) throw new AppError('마켓 표시명을 넣으세요');
        const was = openAll(old?.sealed), sealed = sealFields(api.fields, old?.sealed, input.values), now = openAll(sealed), lack = api.fields.filter(({ key: name, required })=>required && !sealed[name]);
        if (lack.length) throw new AppError(`필수 칸이 비어 있습니다: ${lack.map((f)=>f.label).join(', ')}`);
        if (old) keepSeller(db, api, old, was, now);
        if (was.refreshToken && (was.mallId !== now.mallId || was.clientId !== now.clientId)) throw new AppError('쇼핑몰 ID 나 Client ID 를 바꾸려면 먼저 [연결 해제]를 누르세요');
        const idsOf = (c)=>(api.sellers?.(c) ?? []).map((x)=>x.toLowerCase()), mine = idsOf(now);
        if (api.sellers && !mine.length) throw new AppError('판매자 ID 를 하나 이상 넣으세요');
        const twin = db.list('account').find((a)=>a.id !== old?.id && a.market === input.market && idsOf(openAll(a.sealed)).some((x)=>mine.includes(x)));
        if (twin) throw new AppError(`이미 추가한 계정입니다: ${twin.label}. 두 번 넣으면 같은 상품이 두 번 등록됩니다`);
        return db.put('account', {
            ...old,
            id: old?.id,
            market: input.market,
            label: input.label.trim(),
            businessId: input.businessId || null,
            addressId: input.addressId || null,
            active: input.active !== false,
            sealed,
            ...api.sites && {
                sites: api.sites(now)
            },
            status: old?.status ?? 'untested'
        });
    }
    function saveMail(input) {
        if (![
            'naver',
            'gmail'
        ].includes(input.provider)) throw new AppError('네이버나 지메일만 됩니다');
        if (!/^[^\s@"]+@[^\s@"]+$/.test(input.email ?? '')) throw new AppError('메일 주소를 확인하세요');
        const old = db.list('mailAccount').find((m)=>m.email === input.email);
        if (!old && db.count('mailAccount') >= MAX_MAIL) throw new AppError(`메일은 ${MAX_MAIL}개까지 연결할 수 있습니다`);
        if (!input.password && !old) throw new AppError('앱 비밀번호를 넣으세요');
        return db.put('mailAccount', {
            ...old,
            provider: input.provider,
            email: input.email,
            label: input.label ?? '',
            sealed: input.password ? box.seal(input.password.replace(/\s/g, '')) : old.sealed
        });
    }
    return {
        keys: ()=>openAll(savedKeys()),
        showKeys: ()=>({
                fields: KEY_FIELDS,
                values: show(KEY_FIELDS, savedKeys())
            }),
        saveKeys (input) {
            db.put('setting', {
                id: 'keys',
                sealed: sealFields(KEY_FIELDS, savedKeys(), input)
            });
        },
        creds: (acc)=>openAll(acc.sealed),
        save: (acc)=>(change)=>{
                const sealed = {
                    ...db.get('account', acc.id)?.sealed,
                    ...Object.fromEntries(Object.entries(change).map(([k, v])=>[
                            k,
                            v ? box.seal(String(v)) : undefined
                        ]))
                };
                db.patch('account', acc.id, {
                    sealed: Object.fromEntries(Object.entries(sealed).filter(([, v])=>v))
                });
            },
        showAccount (acc, adapters) {
            const { sealed, ...rest } = acc;
            return {
                ...rest,
                values: show(adapters[acc.market]?.fields ?? [], sealed)
            };
        },
        saveAccount,
        saveMail,
        openMail: (m)=>({
                ...m,
                password: box.open(m.sealed)
            })
    };
}
