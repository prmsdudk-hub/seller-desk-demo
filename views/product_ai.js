import { h, btn, get, post, toast, modal, select, field, check, seg } from '../ui.js';
const COST = '내 OpenAI 키의 사용료가 듭니다.';
const DEFAULT_PROMPT = '상품은 그대로 두고 배경을 깨끗한 흰색으로 바꿔라. 사진 위에 얹힌 외국어 문구는 자연스러운 한국어로 바꾸고, 상품의 모양·색·개수는 바꾸지 마라.';
export async function each(ctx, title, ids, fn, after) {
    let stop = false, done = 0;
    const fails = [], line = h('p', {
        role: 'status'
    }), bar = h('progress', {
        max: ids.length,
        value: 0,
        style: 'width:100%'
    }), log = h('div.col'), names = new Map(ctx.rows.map((p)=>[
            p.id,
            p.name
        ]));
    const m = modal({
        title,
        body: [
            line,
            bar,
            log
        ],
        actions: [
            {
                label: '닫기 · 멈추기'
            }
        ],
        onclose: ()=>{
            stop = true;
        }
    });
    for (const id of ids){
        if (stop) break;
        line.textContent = `${done + 1} / ${ids.length} · ${names.get(id) ?? ''}`;
        try {
            const r = await fn(id);
            if (r?.failed) log.append(h('small', `${names.get(id) ?? id}: ${r.done}장 성공, ${r.failed}장 실패 (${r.reason})`));
        } catch (e) {
            fails.push(id);
            log.append(h('small', `${names.get(id) ?? id}: ${e.message}`));
            if (/키가 없|키가 맞지/.test(e.message)) {
                done++;
                break;
            }
        }
        bar.value = ++done;
    }
    line.textContent = `끝 — 성공 ${done - fails.length} · 실패 ${fails.length}`;
    await ctx.refresh();
    if (after && done > fails.length) log.append(after);
    else if (!fails.length && !log.childElementCount) {
        m.close();
        toast(`✓ ${done}건 끝`);
    }
}
const undoButton = (ctx, ids)=>h('div.row', btn('되돌리기', async ()=>{
        let n = 0;
        for (const id of ids)await post(`/api/products/${id}/ai/undo`).then(()=>n++, ()=>{});
        toast(`✓ ${n}개를 되돌렸습니다`);
        await ctx.refresh();
    }), h('small', '방금 바꾼 사진과 상세 글을 바꾸기 전으로 돌립니다'));
const targetBoxes = (on, help = {})=>h('div.row.gap', [
        [
            'main',
            '대표'
        ],
        [
            'extra',
            '추가'
        ],
        [
            'option',
            '옵션'
        ],
        [
            'detail',
            '상세'
        ]
    ].map(([k, l])=>check(l + (help[k] ?? ''), on[k], (v)=>{
            on[k] = v;
        })));
const picked = (on)=>{
    const t = Object.keys(on).filter((k)=>on[k]);
    if (!t.length) throw new Error('이미지를 하나 이상 고르세요');
    return t;
};
const imageCount = (ctx, ids, k)=>ctx.rows.filter((p)=>ids.includes(p.id)).reduce((n, p)=>n + ({
            main: Math.min(1, p.images.length),
            extra: Math.max(0, p.images.length - 1),
            option: new Set(p.options.map((o)=>o.image).filter(Boolean)).size,
            detail: p.detailImages
        })[k], 0);
const counts = (ctx, ids)=>Object.fromEntries([
        'main',
        'extra',
        'option',
        'detail'
    ].map((k)=>[
            k,
            ` ${imageCount(ctx, ids, k)}장`
        ]));
export function imageTranslate(ctx) {
    const ids = ctx.chosen(), on = {
        main: true,
        extra: true,
        option: false,
        detail: true
    };
    modal({
        title: '이미지 번역',
        body: [
            h('p', `선택한 상품 ${ids.length}개의 사진 속 외국어 문구를 한국어로 바꿉니다.`),
            h('b', '번역할 이미지'),
            targetBoxes(on, counts(ctx, ids)),
            h('div.note.warn', `사진 1장마다 요금이 듭니다. ${COST} 글자가 많은 사진은 틀릴 수 있으니 끝난 뒤 꼭 확인하세요.`)
        ],
        actions: [
            {
                label: '취소'
            },
            {
                label: '번역 시작',
                cls: 'primary',
                run: ()=>{
                    const targets = picked(on);
                    each(ctx, '이미지 번역', ids, (id)=>post(`/api/products/${id}/ai/images`, {
                            targets,
                            translate: true
                        }), undoButton(ctx, ids));
                }
            }
        ]
    });
}
export async function aiImage(ctx) {
    const ids = ctx.chosen(), saved = await get('/api/lists/prompt'), on = {
        main: true,
        extra: true,
        option: false,
        detail: false
    };
    let detailText = false;
    const text = h('textarea', {
        value: DEFAULT_PROMPT,
        'aria-label': '프롬프트'
    });
    modal({
        title: '✨ AI 이미지 생성',
        body: [
            h('p', `선택한 상품 ${ids.length}개 · 순서대로 만들고 상품마다 바로 저장합니다.`),
            h('b', '만들 이미지'),
            targetBoxes(on, counts(ctx, ids)),
            check('상세 글 번역 — 상세페이지의 외국어 글을 한국어로 (표·사진 그대로)', false, (v)=>{
                detailText = v;
            }),
            h('div.row', h('b', '프롬프트'), btn('기본 프롬프트', ()=>{
                text.value = DEFAULT_PROMPT;
            }), saved.length > 0 && select([
                [
                    '',
                    '저장한 프롬프트'
                ],
                ...saved.map((s)=>[
                        s.text,
                        s.name
                    ])
            ], '', (v)=>{
                if (v) text.value = v;
            }, {
                'aria-label': '저장한 프롬프트'
            })),
            text,
            h('div.note.warn', `사진 1장마다 요금이 듭니다. ${COST} 끝난 뒤 [되돌리기]로 원래대로 돌릴 수 있습니다.`)
        ],
        actions: [
            {
                label: '취소'
            },
            {
                label: `생성 시작 (${ids.length}개)`,
                cls: 'primary',
                run: ()=>{
                    const targets = Object.values(on).some(Boolean) || !detailText ? picked(on) : [];
                    if (targets.length && !text.value.trim()) throw new Error('부탁할 말을 적으세요');
                    const prompt = text.value;
                    each(ctx, 'AI 이미지 생성', ids, (id)=>post(`/api/products/${id}/ai/images`, {
                            targets,
                            prompt,
                            detailText
                        }), undoButton(ctx, ids));
                }
            }
        ]
    });
}
export function aiReview(ctx) {
    const ids = ctx.chosen(), act = {
        ip: 'mark',
        adult: 'mark',
        danger: 'mark'
    }, label = {
        ip: '지재권 의심',
        adult: '성인용품',
        danger: '위험상품 (의료·총기·몰카 등)'
    }, x = {
        markReviewed: true,
        bestOption: false,
        shipping: {
            on: false,
            min: 0,
            overwrite: false
        }
    };
    let skip = 0;
    const run = ()=>{
        const recent = new Set(ctx.rows.filter((p)=>skip && p.aiReview && Date.now() - Date.parse(p.aiReview.at) < skip * 864e5).map((p)=>p.id)), left = ids.filter((i)=>!recent.has(i));
        if (!left.length) throw new Error('모두 최근에 검수한 상품입니다');
        each(ctx, 'AI 자동검수', left, async (id)=>{
            const r = await post(`/api/products/${id}/ai/review`, x);
            if (r.flags.some((f)=>act[f] === 'delete')) await post('/api/products/bulk', {
                action: 'delete',
                ids: [
                    id
                ],
                params: {
                    scope: 'collected'
                }
            });
        });
    };
    modal({
        title: '🤖 AI 자동검수',
        body: [
            h('p', `대상: 선택 ${ids.length}개 · 마켓에는 보내지 않습니다(상품 관리만)`),
            check('배송비 자동책정 — 무게를 짐작해 [배대지 금액] 요금표에서 고릅니다', false, (v)=>{
                x.shipping.on = v;
            }),
            h('div.row', {
                style: 'padding-left:24px'
            }, '최소', h('input', {
                type: 'number',
                min: 0,
                value: 0,
                style: 'width:110px',
                'aria-label': '최소 배송비',
                oninput: (e)=>{
                    x.shipping.min = +e.target.value || 0;
                }
            }), '원 · 이미 있으면', seg([
                [
                    true,
                    '바꾸기'
                ],
                [
                    false,
                    '그대로'
                ]
            ], false, (v)=>{
                x.shipping.overwrite = v;
            })),
            Object.keys(act).map((k)=>h('div.row', h('b.grow', label[k]), seg([
                    [
                        'mark',
                        '표시만'
                    ],
                    [
                        'delete',
                        '삭제'
                    ]
                ], act[k], (v)=>{
                    act[k] = v;
                }))),
            check('대표옵션 맞추기 — 상품명과 가장 맞는 옵션을 기준(★)으로 (대표가가 바뀔 수 있음)', false, (v)=>{
                x.bestOption = v;
            }),
            check('문제가 없으면 검수완료 표시', true, (v)=>{
                x.markReviewed = v;
            }),
            field('최근 검수한 상품 건너뛰기', select([
                [
                    0,
                    '전부 다시'
                ],
                [
                    7,
                    '7일'
                ],
                [
                    30,
                    '30일'
                ],
                [
                    90,
                    '90일'
                ]
            ], 0, (v)=>{
                skip = +v;
            })),
            h('small', `글로만 판단합니다. 상표 등록 여부(키프리스)는 확인하지 않으니 표시된 상품은 직접 찾아보세요. [삭제]를 고르면 잠기지 않은 상품만 휴지통으로 갑니다. ${COST}`)
        ],
        actions: [
            {
                label: '취소'
            },
            {
                label: `검수 시작 (${ids.length}개)`,
                cls: 'purple',
                run
            }
        ]
    });
}
