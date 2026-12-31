import { localDay, LIST_MARKETS } from './products.js';
import { view } from './orders.js';
import { ESM_SITES } from '../core/price.js';
const DAY = 864e5, MAX_DAYS = 366;
function days(from, to) {
    const out = [];
    for(let t = Date.parse(from + 'T12:00:00'); localDay(t) <= to && out.length < MAX_DAYS; t += DAY)out.push(localDay(t));
    return out;
}
const count = (keys, rows)=>{
    const m = new Map(keys.map((k)=>[
            k,
            0
        ]));
    rows.forEach(([k, n])=>m.has(k) && m.set(k, m.get(k) + n));
    return [
        ...m.values()
    ];
};
function visitChart(db, axis) {
    const days = new Map(db.list('visitDay').map((d)=>[
            d.id,
            d.markets
        ]));
    return Object.fromEntries(LIST_MARKETS.map((m)=>[
            m,
            axis.map((d)=>days.get(d)?.[m] ?? 0)
        ]));
}
export function dashboard(db, q = {}) {
    const today = localDay(Date.now()), to = q.to || today, from = q.from || localDay(Date.now() - 29 * DAY), axis = days(from, to), inRange = (d)=>d >= from && d <= to;
    const orders = db.list('order').map((o)=>view(o)), dated = orders.filter((o)=>inRange(localDay(o.paidAt))), alive = dated.filter((o)=>o.status !== 'cancel' && o.status !== 'return'), gone = dated.filter((o)=>o.status === 'cancel' || o.status === 'return');
    const sum = (l, k)=>l.reduce((n, o)=>n + (Number(o[k]) || 0), 0), bought = alive.filter((o)=>o.piMargin !== null), products = db.list('product'), log = db.list('collectLog').filter((l)=>l.status === 'ok');
    const sitesOf = new Map(db.list('account').map((a)=>[
            a.id,
            a.sites
        ])), selling = (e, m)=>(sitesOf.get(e.accountId) ?? Object.keys(ESM_SITES)).some((s)=>ESM_SITES[s] === m && !e.paused?.includes(s));
    const uploads = (m)=>products.flatMap((p)=>[
                ...p.markets[m] ?? [],
                ...(p.markets.esm ?? []).filter((e)=>selling(e, m))
            ].map((e)=>[
                    localDay(e.uploadedAt),
                    1
                ]));
    return {
        from,
        to,
        axis,
        at: new Date().toISOString(),
        cards: {
            newOrders: orders.filter((o)=>o.status === 'new').length,
            toShip: orders.filter((o)=>o.status === 'ready').length,
            sales: sum(dated, 'total'),
            netSales: sum(alive, 'total'),
            cancelled: sum(gone, 'total'),
            margin: bought.length ? sum(bought, 'piMargin') : null,
            bought: bought.length,
            orders: alive.length,
            products: products.length
        },
        charts: {
            visit: db.get('setting', 'visit') ? visitChart(db, axis) : null,
            collect: Object.fromEntries([
                'taobao',
                'amazon',
                'ali'
            ].map((s)=>[
                    s,
                    count(axis, log.filter((l)=>l.source === s).map((l)=>[
                            localDay(l.createdAt),
                            1
                        ]))
                ])),
            upload: Object.fromEntries(LIST_MARKETS.map((m)=>[
                    m,
                    count(axis, uploads(m))
                ])),
            orders: Object.fromEntries(LIST_MARKETS.map((m)=>[
                    m,
                    count(axis, orders.filter((o)=>(o.site ?? o.market) === m).map((o)=>[
                            localDay(o.paidAt),
                            1
                        ]))
                ]))
        }
    };
}
