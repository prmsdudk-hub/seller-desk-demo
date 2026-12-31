import { AppError } from './db.js';
import { viewer, shipFee, SOURCES } from './products.js';
import { applyOptionLimit } from '../core/options.js';
import { ESM_SITES } from '../core/price.js';
import { limitLength } from '../core/words.js';
import { pixelTag } from './visits.js';
const SMART_NAME_MAX = 49, MIN_NAME = 10;
const ORIGIN = {
    taobao: '중국',
    ali: '중국',
    amazon: ''
};
export const newRegTpl = (name, isDefault = false)=>({
        name,
        isDefault,
        limitPolicy: 'dropHigh',
        nameFirstOption: false,
        nameShrink: false,
        oneThumb: false,
        originBottom: false,
        multiBuy: {
            on: false,
            qty: 2,
            off: 0
        },
        optionLetters: false,
        optionTable: true,
        tableCols: 2
    });
const pickDefault = (list)=>list.find((x)=>x.isDefault) ?? list[0] ?? null;
const esc = (s)=>String(s).replace(/[&<>"]/g, (c)=>({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;'
        })[c]);
const letter = (i)=>(i < 26 ? '' : String.fromCharCode(64 + Math.floor(i / 26))) + String.fromCharCode(65 + i % 26);
const policyOf = (db, p)=>{
    const l = db.list('shipPolicy');
    return l.find((x)=>x.id === p.shipPolicyId) ?? pickDefault(l);
};
export const categoryFor = (db, p, market)=>p.marketCategory?.[market] || db.list('category').find((c)=>c.path === p.category)?.markets?.[market] || '';
const LOCAL = /^\/images\//, LOCAL_SRC = /\bsrc=["']?\/images\//i;
function localPhotos(db, p) {
    const live = p.options.filter((o)=>!o.excluded), page = pickDefault(db.list('pageTpl'));
    return [
        ...p.images,
        ...live.map((o)=>o.image)
    ].some((u)=>LOCAL.test(u)) || [
        p.detailHtml,
        page?.topOn !== false && page?.top,
        page?.bottomOn !== false && page?.bottom
    ].some((h)=>LOCAL_SRC.test(h || ''));
}
const HOSTS_PHOTOS = [
    'smartstore',
    'cafe24'
];
const photoBase = (db)=>db.get('setting', 'photos')?.base;
const onWeb = (base, listing)=>JSON.parse(JSON.stringify(listing).replace(/(?<=["'=])\/images\/(?=[\w-]+\.(png|jpg|webp))/g, `${base}/`));
export const sentPhotos = (db, listing)=>{
    const base = photoBase(db);
    return base ? [
        ...new Set(JSON.stringify(listing).split(`${base}/`).slice(1).map((x)=>`/images/${x.match(/^[\w-]+\.\w+/)?.[0]}`))
    ] : [];
};
const needsUrls = (db, p, market)=>!HOSTS_PHOTOS.includes(market) && !photoBase(db) && !db.get('setting', 'demo') && localPhotos(db, p);
const URL_NEEDED = '사진의 인터넷 주소(내 PC에서 고친 사진은 스마트스토어와 카페24에만 올라갑니다)';
const has = (v)=>v !== undefined && v !== null && v !== '';
const siteKeys = (sites)=>sites ?? Object.keys(ESM_SITES);
function hasCategory(db, p, market, sites) {
    if (market === 'cafe24') return true;
    const sold = (s)=>p.options.some((o)=>!o.excluded && !(o.marketsOff ?? []).includes(ESM_SITES[s]));
    return market === 'esm' ? siteKeys(sites).filter(sold).every((s)=>categoryFor(db, p, ESM_SITES[s])) : Boolean(categoryFor(db, p, market));
}
export function missing(db, p, market, sites) {
    const seller = db.get('setting', 'seller') ?? {};
    return [
        [
            p.name,
            '상품명'
        ],
        [
            p.images.length,
            '대표 이미지'
        ],
        [
            p.detailHtml.trim() || p.images.length,
            '상세페이지'
        ],
        [
            policyOf(db, p),
            '배송 정책'
        ],
        [
            hasCategory(db, p, market, sites),
            '카테고리 번호'
        ],
        [
            p.options.some((o)=>!o.excluded),
            '등록할 옵션'
        ],
        [
            seller.asPhone,
            'AS 전화번호'
        ],
        [
            !p.forwarderMissing || has(p.shipOverride) || has(policyOf(db, p)?.fee),
            '배대지 요금(이 무게의 요금이 요금표에 없습니다. 요금표를 채우고 [지금 적용]을 누르거나 배송비를 직접 넣으세요)'
        ],
        [
            !needsUrls(db, p, market),
            URL_NEEDED
        ]
    ].filter(([ok])=>!ok).map(([, label])=>label);
}
function optionTable(options, cols) {
    const cells = options.filter((o)=>o.image).map((o)=>`<td style="width:${Math.floor(100 / cols)}%;padding:8px;text-align:center;vertical-align:top"><img src="${esc(o.image)}" style="max-width:100%"><div>${esc(o.name)}</div></td>`);
    if (!cells.length) return '';
    const rows = Array.from({
        length: Math.ceil(cells.length / cols)
    }, (_, i)=>`<tr>${cells.slice(i * cols, (i + 1) * cols).join('')}</tr>`).join('');
    return `<h3 style="text-align:center">옵션 안내</h3><table style="width:100%;border-collapse:collapse">${rows}</table>`;
}
function detail(db, p, options, t, market) {
    const page = pickDefault(db.list('pageTpl')), origin = ORIGIN[p.source] || '-', visit = db.get('setting', 'visit');
    return [
        page?.topOn !== false && page?.top,
        t.optionTable && optionTable(options, t.tableCols),
        p.detailHtml,
        page?.bottomOn !== false && page?.bottom,
        t.originBottom && `<p style="text-align:center">원산지 : ${origin}</p>`,
        visit?.base && pixelTag(visit.base, p.id, market)
    ].filter(Boolean).join('\n');
}
function smartName(p, options, t) {
    const first = options[0]?.name ?? '';
    if (!t.nameFirstOption || !first || first === '단일상품') return p.name;
    if (!t.nameShrink) return `${p.name} ${first}`;
    const room = SMART_NAME_MAX - first.length - 1;
    if (room < MIN_NAME) throw new AppError('옵션명이 너무 길어 상품명이 10자도 남지 않습니다. 옵션명을 줄여 주세요');
    return `${limitLength(p.name, room)} ${first}`;
}
const ESM_LIMIT = 'gmarket';
function esmGroups(options, sites, policy) {
    return sites.reduce((groups, site)=>groups.flatMap((g)=>{
            const on = new Map(g.map((o)=>[
                    o.id,
                    o
                ])), r = applyOptionLimit(g.map((o)=>({
                    ...o,
                    salePrice: o.sites[site].salePrice
                })), ESM_LIMIT, policy);
            return (policy === 'split' ? r.groups : [
                r.keep
            ]).map((x)=>x.map((o)=>on.get(o.id)));
        }), [
        options
    ]);
}
function esmOptions(p, prices, sites) {
    const isOff = (o, s)=>(o.marketsOff ?? []).includes(ESM_SITES[s]);
    return p.options.filter((o)=>!o.excluded && sites.some((s)=>!isOff(o, s))).map((o)=>{
        const bySite = Object.fromEntries(sites.map((s)=>[
                s,
                {
                    ...prices[o.id][ESM_SITES[s]],
                    on: !isOff(o, s)
                }
            ])), main = bySite[sites.find((s)=>bySite[s].on)];
        return {
            ...o,
            ...main,
            id: o.id,
            name: o.name,
            stock: o.stockOverride ?? o.stock,
            sites: bySite
        };
    });
}
function esmSites(db, p, group, sites) {
    const base = Object.fromEntries(sites.map((s)=>{
        const on = group.filter((o)=>o.sites[s].on), pool = on.length ? on : group;
        return [
            s,
            pool.map((o)=>o.sites[s]).reduce((m, x)=>x.salePrice < m.salePrice ? x : m)
        ];
    }));
    return {
        base,
        sites: Object.fromEntries(sites.map((s)=>[
                s,
                {
                    categoryId: categoryFor(db, p, ESM_SITES[s]),
                    listPrice: base[s].listPrice,
                    salePrice: base[s].salePrice
                }
            ]))
    };
}
function groupsOf(p, prices, market, policy, sites) {
    if (market === 'esm') return esmGroups(esmOptions(p, prices, sites), sites, policy);
    const priced = p.options.filter((o)=>!o.excluded && !(o.marketsOff ?? []).includes(market)).map((o)=>({
            ...o,
            ...prices[o.id][market],
            id: o.id,
            name: o.name,
            stock: o.stockOverride ?? o.stock
        })), limited = applyOptionLimit(priced, market, policy);
    return policy === 'split' ? limited.groups : [
        limited.keep
    ];
}
export function buildListings(db, p, market, addressId, sites) {
    if (p.options.every((o)=>o.excluded)) throw new AppError('팔 옵션이 없습니다. 옵션을 켜거나 마켓에서 내려 주세요');
    if (needsUrls(db, p, market)) throw new AppError(`빠진 항목: ${URL_NEEDED}`);
    const v = viewer(db)(p, true), t = {
        ...newRegTpl(''),
        ...pickDefault(db.list('regTpl'))
    }, policy = policyOf(db, p);
    if (!v.optionPrices) throw new AppError('배송 정책이 없어 판매가를 계산할 수 없습니다');
    const groups = groupsOf(p, v.optionPrices, market, t.limitPolicy, siteKeys(sites));
    if (!groups.some((g)=>g.length)) throw new AppError('등록할 수 있는 옵션이 없습니다');
    const bad = groups.flat().flatMap((o)=>o.sites ? Object.values(o.sites).filter((x)=>x.on).map((x)=>({
                ...o,
                ...x,
                name: o.name
            })) : [
            o
        ]).find((o)=>!(o.saleOverride > 0) && (!(o.salePrice > 0) || o.profit < 0));
    if (bad) throw new AppError(bad.salePrice > 0 ? `[${bad.name}] 판매가 ${bad.salePrice.toLocaleString()}원이면 ${(-bad.profit).toLocaleString()}원 손해입니다. 할인율이나 마진을 고치거나 판매가를 직접 넣어 주세요` : `[${bad.name}] 판매가가 0원 이하입니다. 원가를 확인해 주세요`);
    const seller = db.get('setting', 'seller') ?? {}, address = addressId && db.get('address', addressId) || pickDefault(db.list('address').filter((a)=>!a.market || a.market === market));
    const base = !HOSTS_PHOTOS.includes(market) && photoBase(db);
    return groups.map((group, gi)=>{
        const made = listingOf(db, {
            p,
            group,
            gi,
            t,
            policy,
            seller,
            address,
            market
        }), l = base ? onWeb(base, made) : made;
        return market === 'esm' ? withSites(db, p, group, l, siteKeys(sites)) : l;
    });
}
function withSites(db, p, group, listing, keys) {
    const { base, sites } = esmSites(db, p, group, keys);
    return {
        ...listing,
        categoryId: '',
        sites,
        options: listing.options.map((o, i)=>({
                ...o,
                sites: Object.fromEntries(keys.map((s)=>{
                    const x = group[i].sites[s];
                    return [
                        s,
                        {
                            on: x.on,
                            extra: x.on ? x.salePrice - base[s].salePrice : 0
                        }
                    ];
                }))
            }))
    };
}
function listingOf(db, { p, group, gi, t, policy, seller, address, market }) {
    const base = group.reduce((m, o)=>o.salePrice < m.salePrice ? o : m), paid = policy.type === 'paid', fee = paid ? shipFee(policy, p) : 0;
    const options = group.map((o, i)=>({
            id: o.id,
            name: t.optionLetters ? `${letter(i)}. ${o.name}` : o.name,
            attrs: o.attrs ?? {},
            listPrice: o.listPrice,
            salePrice: o.salePrice,
            extra: o.salePrice - base.salePrice,
            stock: o.stock,
            image: market === 'coupang' && t.oneThumb ? p.images[0] : o.image || p.images[0]
        }));
    const name = market === 'smartstore' ? smartName(p, group, t) : p.name, multi = [
        'smartstore',
        'esm'
    ].includes(market) && t.multiBuy?.on ? t.multiBuy : null;
    return {
        name,
        tags: market === 'coupang' ? p.tagsCoupang : p.tagsSmart,
        categoryId: categoryFor(db, p, market),
        images: p.images,
        detailHtml: detail(db, p, group, t, market),
        listPrice: base.listPrice,
        salePrice: base.salePrice,
        discountWon: base.discountWon,
        stock: options.reduce((n, o)=>n + o.stock, 0),
        shipping: {
            type: fee > 0 ? 'paid' : 'free',
            fee,
            freeOver: Number(policy.type === 'paid' ? policy.freeOver : 0) || 0,
            returnFee: Number(policy.returnFee) || 0,
            exchangeFee: Number(policy.exchangeFee) || 0,
            jejuFee: Number(policy.jeju) || 0,
            islandFee: Number(policy.island) || 0,
            courier: policy.courier,
            guide: policy.guide,
            coupangMaxReturn: policy.coupangMaxReturn,
            goodsflow: policy.goodsflow
        },
        options,
        notice: p.notice,
        origin: ORIGIN[p.source] || '',
        originInDetail: t.originBottom,
        multiBuy: multi,
        seller,
        address: address ?? {},
        sellerCode: gi ? `${p.code}-${gi + 1}` : p.code,
        sourceName: SOURCES[p.source]
    };
}
