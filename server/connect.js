import { randomBytes } from 'node:crypto';
import { AppError, notFound } from './db.js';
const VALID_MS = 10 * 60_000;
export function makeConnect(db, { adapters, vault, ctxOf, now = Date.now }) {
    const waiting = new Map();
    function open(id) {
        const a = db.get('account', id);
        if (!a) throw notFound('마켓 계정', id);
        if (!adapters[a.market]?.consentUrl) throw new AppError('연결 단추가 필요 없는 마켓입니다');
        return {
            a,
            api: adapters[a.market]
        };
    }
    return {
        start (id) {
            const { a, api } = open(id), state = randomBytes(24).toString('hex');
            waiting.set(state, {
                id,
                until: now() + VALID_MS
            });
            return {
                url: api.consentUrl(vault.creds(a), state)
            };
        },
        async finish ({ state, code, error }) {
            const w = waiting.get(String(state ?? ''));
            waiting.delete(String(state ?? ''));
            if (!w || w.until < now()) throw new AppError('이 앱에서 시작한 연결이 아니거나 10분이 지났습니다. [카페24 연결]을 다시 눌러 주세요');
            if (error || !code) throw new AppError('카페24 에서 동의하지 않아 연결하지 않았습니다');
            const { a, api } = open(w.id);
            await api.connect(ctxOf(a), String(code));
            return {
                id: a.id,
                label: a.label
            };
        },
        async stop (id) {
            const { a, api } = open(id);
            try {
                await api.disconnect(ctxOf(a));
            } finally{
                db.patch('account', id, {
                    status: 'untested',
                    error: ''
                });
            }
            return {
                ok: true
            };
        },
        choices (id) {
            const { a, api } = open(id);
            return api.choices(ctxOf(a));
        }
    };
}
