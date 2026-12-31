import { AppError } from './server/db.js';
export const MARK = '연습용 결과';
const DAY = 864e5, json = (v)=>new Response(JSON.stringify(v), {
        headers: {
            'content-type': 'application/json'
        }
    });
export const numberOf = (s)=>[
        ...String(s)
    ].reduce((n, c)=>n * 31 + c.charCodeAt(0) >>> 0, 7);
const between = (s, a, b)=>a + numberOf(s) % (b - a + 1);
function aiText(body) {
    const [{ content: task }, { content }] = JSON.parse(body).messages, d = JSON.parse(content.match(/<자료>\n([\s\S]*)\n<\/자료>/)[1]);
    if (task.includes('"options":')) return {
        name: `${d.name} (${MARK})`.slice(0, 100),
        options: d.options.map((o)=>`${o} (연습용)`)
    };
    if (task.includes('"names":')) return {
        names: [
            '실속',
            '인기',
            '가벼운',
            '튼튼한',
            '선물용'
        ].map((w)=>`${w} ${d.name.replace(/ \(.*\)$/, '')} (${MARK})`)
    };
    if (task.includes('"flags":')) return {
        flags: /정품|브랜드/.test(d.name) ? [
            'ip'
        ] : [],
        reason: `${MARK}: 상품명에 든 낱말만 보고 지어낸 판정입니다`,
        option: 0,
        weightKg: between(d.name, 3, 20) / 10
    };
    return {
        texts: d.texts.map((t)=>`${t} (${MARK})`)
    };
}
async function aiImage(form) {
    const img = await createImageBitmap(form.get('image')), c = Object.assign(document.createElement('canvas'), {
        width: img.width,
        height: img.height
    }), x = c.getContext('2d'), h = Math.max(24, img.height / 9);
    x.drawImage(img, 0, 0);
    x.fillStyle = '#7c3aedcc';
    x.fillRect(0, img.height - h, img.width, h);
    x.fillStyle = '#fff';
    x.font = `bold ${h * 0.55}px sans-serif`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(MARK, img.width / 2, img.height - h / 2);
    return {
        data: [
            {
                b64_json: c.toDataURL('image/png').split(',')[1]
            }
        ]
    };
}
const TAILS = [
    '',
    '추천',
    '세트',
    '대용량',
    '휴대용',
    '미니',
    '겨울',
    '선물',
    '가성비',
    '캠핑용',
    '사무실',
    '차량용'
];
const keywords = (hint)=>({
        keywordList: hint.split(',').flatMap((w)=>TAILS.map((t)=>{
                const relKeyword = w + t;
                return {
                    relKeyword,
                    monthlyPcQcCnt: between(relKeyword + 'p', 20, 4000),
                    monthlyMobileQcCnt: between(relKeyword + 'm', 200, 30000),
                    compIdx: [
                        '높음',
                        '중간',
                        '낮음'
                    ][numberOf(relKeyword) % 3]
                };
            }))
    });
function shop(q) {
    const word = q.get('query'), first = Number(q.get('start') ?? 1) === 1;
    const items = first ? Array.from({
        length: 14
    }, (_, i)=>({
            productId: `${numberOf(word)}${i}`,
            title: `${word} ${TAILS[i % TAILS.length]} (${MARK} ${i + 1})`,
            link: 'https://example.com/',
            image: '',
            lprice: String(between(word + i, 50, 600) * 100),
            mallName: `연습상점${i % 5 + 1}`,
            brand: '',
            category1: '생활/건강',
            category2: '연습용',
            category3: word
        })) : [];
    return {
        total: between(word + 't', 500, 90000),
        items: q.get('exclude') ? items.slice(0, 4) : items
    };
}
function trend(body) {
    const { startDate, keywordGroups } = JSON.parse(body), from = new Date(startDate + 'T12:00:00');
    const month = (peak)=>(_, i)=>{
            const d = new Date(from.getFullYear(), from.getMonth() + i, 1, 12), far = Math.min((d.getMonth() - peak + 12) % 12, (peak - d.getMonth() + 12) % 12);
            return {
                period: d.toLocaleDateString('sv-SE'),
                ratio: Math.max(15, 100 - far * 22)
            };
        };
    return {
        results: keywordGroups.map((g)=>({
                data: Array.from({
                    length: 12
                }, month(numberOf(g.groupName) % 12))
            }))
    };
}
const rates = ()=>({
        rates: Object.fromEntries(Array.from({
            length: 40
        }, (_, i)=>{
            const w = 1 + Math.sin(i / 4) / 80;
            return [
                new Date(Date.now() - i * DAY).toISOString().slice(0, 10),
                {
                    KRW: 1500 * w,
                    CNY: 7.14,
                    JPY: 166 / w,
                    EUR: 0.88
                }
            ];
        }))
    });
const ANSWERS = [
    [
        'https://api.openai.com/v1/chat/completions',
        (_, { body })=>({
                choices: [
                    {
                        message: {
                            content: JSON.stringify(aiText(body))
                        }
                    }
                ]
            })
    ],
    [
        'https://api.openai.com/v1/images/edits',
        (_, { body })=>aiImage(body)
    ],
    [
        'https://api.openai.com/v1/models',
        ()=>({
                data: [
                    {
                        id: MARK
                    }
                ]
            })
    ],
    [
        'https://api.searchad.naver.com/keywordstool',
        (u)=>keywords(u.searchParams.get('hintKeywords'))
    ],
    [
        'https://openapi.naver.com/v1/search/shop.json',
        (u)=>shop(u.searchParams)
    ],
    [
        'https://openapi.naver.com/v1/datalab/search',
        (_, { body })=>trend(body)
    ],
    [
        'https://api.solapi.com/messages/v4/send-many/detail',
        ()=>({
                failedMessageList: []
            })
    ],
    [
        'https://api.frankfurter.dev/v1/',
        rates
    ]
];
export async function fakeFetch(address, init = {}) {
    const url = new URL(address), at = url.origin + url.pathname;
    if (at.startsWith('https://unipass.customs.go.kr')) return new Response('<r><tCnt>1</tCnt></r>');
    const hit = ANSWERS.find(([start])=>at.startsWith(start));
    if (!hit) throw new AppError('연습용이라 바깥에 연결하지 않습니다', 502);
    return json(await hit[1](url, init));
}
export function fakeItem(source, sourceId, url, samples) {
    const n = numberOf(sourceId), [word, image] = samples[n % samples.length], price = between(sourceId, 12, 70), name = `${word} (연습용 ${String(sourceId).slice(-4)})`;
    return {
        sourceId,
        url,
        name,
        nameOriginal: name,
        currency: source === 'amazon' ? 'USD' : 'CNY',
        price,
        shipping: 0,
        images: [
            image,
            samples[(n + 1) % samples.length][1]
        ],
        detailHtml: `<p>${word}. 연습용으로 지어낸 상품입니다.</p><img src="${image}">`,
        options: [
            '기본',
            '큰 것',
            '2개 세트'
        ].slice(0, 1 + n % 3).map((o, i)=>({
                id: `o${i}`,
                name: o,
                nameOriginal: o,
                price: price + i * 8,
                stock: 50,
                image
            }))
    };
}
const MAILS = [
    [
        'smartstore',
        '네이버 스마트스토어',
        '문의',
        '새 상품 문의가 등록되었습니다'
    ],
    [
        'coupang',
        '쿠팡',
        '반품·교환·취소',
        '반품 신청이 접수되었습니다'
    ],
    [
        'st11',
        '11번가',
        '정산',
        '이번 주 정산 내역 안내'
    ],
    [
        'gmarket',
        '지마켓',
        '지재권·판매중지',
        '상품 소명 요청 안내'
    ],
    [
        'cafe24',
        '카페24',
        '주문·배송',
        '새 주문이 들어왔습니다'
    ]
];
export function fakeMail(accountId, i) {
    const [market, fromName, kind, subject] = MAILS[i % MAILS.length];
    return {
        accountId,
        uid: i,
        uidValidity: '1',
        market,
        kind,
        done: false,
        from: `${market}@example.com`,
        fromName,
        subject: `[${MARK}] ${subject}`,
        date: new Date(Date.now() - i * 5 * 36e5).toISOString(),
        text: `연습용으로 지어낸 메일입니다.\n${subject}.\n진짜 메일함에는 연결하지 않았습니다.`
    };
}
