import { deflateSync, crc32 } from 'node:zlib';
import { randomUUID } from 'node:crypto';
import { saveImage } from './api.js';
import { importItems } from './products.js';
import { saveMany } from './lists.js';
import { MarketError } from './markets/error.js';
const SIZE = 240, HOUR = 36e5, NAMES = [
    '겨울 방한 장갑 터치 기모',
    '캠핑 접이식 의자 경량',
    '스테인리스 텀블러 대용량',
    '고양이 숨숨집 원목',
    '무선 데스크 스탠드 조명',
    '차량용 휴대폰 거치대',
    '방수 여행용 파우치 세트',
    '주방 실리콘 조리도구 정품'
];
const COLORS = [
    [
        220,
        60,
        60
    ],
    [
        40,
        110,
        220
    ],
    [
        30,
        150,
        90
    ],
    [
        230,
        150,
        30
    ],
    [
        130,
        70,
        200
    ]
], OPTION_NAMES = [
    '빨강',
    '파랑',
    '초록',
    '노랑',
    '보라'
];
const chunk = (type, data)=>{
    const body = Buffer.concat([
        Buffer.from(type),
        data
    ]), len = Buffer.alloc(4), crc = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([
        len,
        body,
        crc
    ]);
};
function picture([r, g, b]) {
    const raw = Buffer.alloc((SIZE * 3 + 1) * SIZE), head = Buffer.alloc(13), lo = SIZE / 4, hi = SIZE * 3 / 4;
    for(let y = 0; y < SIZE; y++)for(let x = 0; x < SIZE; x++)raw.set(x > lo && x < hi && y > lo && y < hi ? [
        r,
        g,
        b
    ] : [
        235,
        235,
        235
    ], y * (SIZE * 3 + 1) + 1 + x * 3);
    head.writeUInt32BE(SIZE, 0);
    head.writeUInt32BE(SIZE, 4);
    head.set([
        8,
        2,
        0,
        0,
        0
    ], 8);
    return Buffer.concat([
        Buffer.from([
            0x89,
            0x50,
            0x4e,
            0x47,
            0x0d,
            0x0a,
            0x1a,
            0x0a
        ]),
        chunk('IHDR', head),
        chunk('IDAT', deflateSync(raw)),
        chunk('IEND', Buffer.alloc(0))
    ]);
}
const order = (market, i, status, extra = {})=>({
        marketOrderId: `${market.slice(0, 2).toUpperCase()}-DEMO-${1000 + i}`,
        marketItemId: `${market}-${2000 + i}`,
        status,
        paidAt: new Date(Date.now() - i * 9 * HOUR).toISOString(),
        dueAt: new Date(Date.now() + 48 * HOUR).toISOString(),
        productName: NAMES[i % NAMES.length],
        optionName: OPTION_NAMES[i % 5],
        qty: i % 4 === 0 ? 2 : 1,
        total: 15900 + i * 2300,
        shippingFee: i % 2 ? 3000 : 0,
        commission: 1700 + i * 100,
        sellerCode: '',
        marketProductId: `DEMO${i}`,
        buyer: {
            name: `예시구매자${i}`,
            phone: `010-0000-${1000 + i}`
        },
        recipient: {
            name: `예시수취인${i}`,
            phone: `010-0000-${2000 + i}`,
            zip: '00000',
            address: '예시도 예시시 예시로 1'
        },
        customsCode: `P0000000000${10 + i}`,
        memo: '문 앞에 두세요',
        ...extra
    });
const STATUSES = [
    'new',
    'new',
    'new',
    'ready',
    'ready',
    'shipping',
    'delivered',
    'confirmed'
];
const withSite = (id, list)=>id === 'esm' ? list.map((o, i)=>({
            ...o,
            site: i % 2 ? 'auction' : 'gmarket'
        })) : list;
export function adapters(real) {
    const fake = (id)=>({
            id,
            fields: real[id].fields,
            sellers: real[id].sellers,
            fixedIds: real[id].fixedIds,
            sites: real[id].sites,
            ...real[id].consentUrl && {
                consentUrl: (_, state)=>`/?code=demo&state=${state}`,
                connect: async (ctx)=>ctx.save({
                        refreshToken: 'demo'
                    }),
                disconnect: async (ctx)=>ctx.save({
                        refreshToken: ''
                    }),
                choices: async ()=>({
                        shops: [
                            {
                                id: '1',
                                name: '연습 쇼핑몰'
                            }
                        ],
                        categories: [
                            {
                                id: '10',
                                name: '패션 > 장갑'
                            },
                            {
                                id: '11',
                                name: '캠핑 > 의자'
                            }
                        ]
                    })
            },
            test: async ()=>({
                    ok: true,
                    detail: '(연습용 가짜 연결)'
                }),
            upload: async (_, l)=>{
                if (l.name.includes('실패')) throw new MarketError('연습용 실패입니다');
                return {
                    marketProductId: `DEMO-${randomUUID().slice(0, 8)}`
                };
            },
            update: async ()=>({}),
            remove: async ()=>({}),
            confirm: async ()=>({}),
            ship: async ()=>({}),
            updateTracking: async ()=>({}),
            cancel: async ()=>({}),
            sellerReturn: async ()=>({}),
            requestConfirm: async ()=>({}),
            claim: async ()=>({}),
            answer: async ()=>({}),
            orders: async ()=>withSite(id, [
                    ...STATUSES.map((s, i)=>order(id, i, s, [
                            'shipping',
                            'delivered',
                            'confirmed'
                        ].includes(s) ? {
                            courier: 'CJ대한통운',
                            tracking: `60000000${i}`
                        } : {})),
                    order(id, 9, 'cancel', {
                        claimStatus: 'request',
                        claimReason: '단순 변심'
                    }),
                    order(id, 10, 'return', {
                        claimStatus: 'request',
                        claimReason: '색상 불만'
                    }),
                    order(id, 11, 'exchange', {
                        claimStatus: 'request',
                        claimReason: '사이즈 교환'
                    })
                ]),
            inquiries: async ()=>[
                    {
                        id: '1',
                        kind: 'qna',
                        customer: '예시고객',
                        productName: NAMES[0],
                        title: '재입고 문의',
                        body: '빨강은 언제 들어오나요?',
                        askedAt: new Date().toISOString(),
                        answered: false
                    },
                    {
                        id: '2',
                        kind: 'inquiry',
                        customer: '예시고객2',
                        productName: NAMES[1],
                        title: '배송 문의',
                        body: '언제 도착하나요?',
                        askedAt: new Date().toISOString(),
                        answered: false
                    }
                ]
        });
    return Object.fromEntries(Object.keys(real).map((id)=>[
            id,
            fake(id)
        ]));
}
export function seed(db, vault, adapters, imageDir) {
    Object.entries(adapters).filter(([market])=>!db.list('account').some((a)=>a.market === market)).forEach(([market, a])=>vault.saveAccount({
            market,
            label: `연습 ${market}`,
            values: Object.fromEntries(a.fields.map((f)=>[
                    f.key,
                    'demo'
                ]))
        }, adapters));
    if (db.get('setting', 'demo')) return;
    const images = COLORS.map((c)=>saveImage(imageDir, picture(c)));
    saveMany(db, 'marginTpl', [
        {
            name: '기본 마진',
            isDefault: true
        },
        {
            name: '높은 마진',
            marginRate: 35
        }
    ]);
    saveMany(db, 'shipPolicy', [
        {
            name: '유료 3000',
            type: 'paid',
            fee: 3000,
            courier: 'CJ대한통운',
            returnFee: 5000,
            exchangeFee: 10000,
            isDefault: true
        },
        {
            name: '무료(합산)',
            type: 'freeIncluded',
            fee: 4000
        }
    ]);
    saveMany(db, 'category', [
        {
            path: '패션잡화 > 장갑',
            markets: {
                coupang: '1001',
                smartstore: '50000001',
                st11: '1001',
                gmarket: '1001',
                auction: '1001'
            }
        },
        {
            path: '스포츠/레저 > 캠핑 > 의자',
            markets: {
                coupang: '1002'
            }
        }
    ]);
    db.put('setting', {
        id: 'seller',
        asPhone: '010-0000-0000'
    });
    db.put('setting', {
        id: 'profile',
        name: '연습'
    });
    const items = (source)=>NAMES.map((name, i)=>({
                sourceId: source === 'amazon' ? `B0DEMO000${i}` : `90000000${i}${source.length}`,
                url: source === 'amazon' ? `https://www.amazon.com/dp/B0DEMO000${i}` : source === 'ali' ? `https://ko.aliexpress.com/item/90000000${i}3.html` : `https://item.taobao.com/item.htm?id=90000000${i}6`,
                nameOriginal: name,
                name: `${name}${source === 'taobao' ? '' : ` ${source}`}`,
                currency: source === 'amazon' ? 'USD' : 'CNY',
                price: 10 + i * 4,
                images: [
                    images[i % 5],
                    images[(i + 1) % 5]
                ],
                detailHtml: `<p>${name} 설명입니다.</p><img src="${images[i % 5]}">`,
                options: OPTION_NAMES.slice(0, 1 + i % 5).map((n, k)=>({
                        id: `o${k}`,
                        name: n,
                        nameOriginal: n,
                        price: i === 3 && k === 0 ? 2 : 10 + i * 4 + k,
                        stock: 100,
                        image: images[k]
                    }))
            }));
    [
        'taobao',
        'ali',
        'amazon'
    ].forEach((source)=>importItems(db, {
            source,
            items: items(source)
        }));
    db.put('setting', {
        id: 'demo',
        at: db.now()
    });
}
