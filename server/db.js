import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
export function openDb(path, now = ()=>new Date().toISOString(), box = null) {
    const db = new DatabaseSync(path);
    db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
    CREATE TABLE IF NOT EXISTS docs(kind TEXT NOT NULL, id TEXT NOT NULL, seq INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(kind,id));
    CREATE INDEX IF NOT EXISTS docs_seq ON docs(kind, seq);`);
    const q = {
        all: db.prepare('SELECT data FROM docs WHERE kind=? ORDER BY seq'),
        get: db.prepare('SELECT data FROM docs WHERE kind=? AND id=?'),
        put: db.prepare('INSERT INTO docs(kind,id,seq,data) VALUES(?,?,(SELECT COALESCE(MAX(seq),0)+1 FROM docs WHERE kind=?),?) ON CONFLICT(kind,id) DO UPDATE SET data=excluded.data'),
        seq: db.prepare('UPDATE docs SET seq=? WHERE kind=? AND id=?'),
        del: db.prepare('DELETE FROM docs WHERE kind=? AND id=?'),
        clear: db.prepare('DELETE FROM docs WHERE kind=?'),
        count: db.prepare('SELECT COUNT(*) n FROM docs WHERE kind=?')
    };
    const read = (row)=>row ? JSON.parse(box ? box.open(row.data) : row.data) : null;
    const store = {
        now,
        list: (kind)=>q.all.all(kind).map(read),
        get: (kind, id)=>read(q.get.get(kind, String(id))),
        count: (kind)=>q.count.get(kind).n,
        put (kind, doc) {
            const saved = {
                ...doc,
                id: String(doc.id ?? randomUUID()),
                createdAt: doc.createdAt ?? now(),
                updatedAt: now()
            };
            const text = JSON.stringify(saved);
            q.put.run(kind, saved.id, kind, box ? box.seal(text) : text);
            return saved;
        },
        patch (kind, id, changes) {
            const old = store.get(kind, id);
            if (!old) throw notFound(kind, id);
            return store.put(kind, {
                ...old,
                ...changes,
                id: old.id,
                createdAt: old.createdAt
            });
        },
        remove: (kind, id)=>q.del.run(kind, String(id)).changes > 0,
        clear: (kind)=>q.clear.run(kind).changes,
        order (kind, ids) {
            ids.forEach((id, i)=>q.seq.run(i + 1, kind, String(id)));
        },
        tx (fn) {
            if (db.isTransaction) return fn();
            db.exec('BEGIN IMMEDIATE');
            try {
                const r = fn();
                db.exec('COMMIT');
                return r;
            } catch (e) {
                db.exec('ROLLBACK');
                throw e;
            }
        },
        single: (kind, fallback)=>({
                ...fallback,
                ...store.get(kind, 'main') ?? {}
            }),
        kinds: ()=>db.prepare('SELECT DISTINCT kind FROM docs').all().map((r)=>r.kind),
        size () {
            const n = (name)=>Object.values(db.prepare(`PRAGMA ${name}`).get())[0];
            return (n('page_count') - n('freelist_count')) * n('page_size');
        },
        close: ()=>db.close()
    };
    return store;
}
export class AppError extends Error {
    constructor(message, status = 400){
        super(message);
        this.status = status;
    }
}
export const notFound = (kind, id)=>new AppError(`찾을 수 없습니다: ${kind} ${id}`, 404);
