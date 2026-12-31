const LB_PER_KG = 2.20462;
export const emptyForwarder = (unit, currency)=>({
        unit,
        currency,
        convert: true,
        columns: [
            '요금'
        ],
        use: 0,
        divisor: '',
        noWeightFee: '',
        rows: []
    });
export const FORWARDERS = {
    us: [
        '미국 아마존',
        ()=>emptyForwarder('lb', 'USD')
    ],
    jp: [
        '일본 아마존',
        ()=>emptyForwarder('kg', 'JPY')
    ],
    cn: [
        '중국 (타오바오)',
        ()=>emptyForwarder('kg', 'CNY')
    ]
};
export function weightOf(p, divisor, unit = 'kg') {
    if (p.weight > 0) return unit === 'lb' ? p.weight * LB_PER_KG : p.weight;
    const s = p.size, d = Number(divisor);
    return s?.length === 3 && s.every((n)=>n > 0) && d > 0 ? s[0] * s[1] * s[2] / d : null;
}
export function forwarderFee(t, p, rate) {
    const w = weightOf(p, t.divisor, t.unit);
    if (w === null) return t.noWeightFee === '' || t.noWeightFee === undefined ? null : Number(t.noWeightFee);
    const row = [
        ...t.rows
    ].filter((r)=>Number(r[0]) > 0).sort((a, b)=>a[0] - b[0]).find((r)=>w <= Number(r[0])), cell = String(row?.[t.use + 1] ?? '').trim(), fee = Number(cell);
    if (!cell || !(fee >= 0)) return null;
    return Math.round(t.convert && t.currency !== 'KRW' ? fee * rate : fee);
}
