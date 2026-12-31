import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { openDb } from './db.js';
import { makeVault } from './accounts.js';
import { makeRunner } from './jobs.js';
import { makeRoutes, ensureToken, newToken, imageEditor, dropUnusedImages } from './api.js';
import { translateNext } from './aiwork.js';
import { purgeTrash } from './products.js';
import { syncMail } from './mail.js';
import { STARTER, saveMany } from './lists.js';
export function openTenant({ dir, box, sealAll = false, adapters, version, wrapToken = (t)=>t, seed, imageLimit, fetch: go = fetch }) {
    mkdirSync(dir, {
        recursive: true
    });
    const db = openDb(join(dir, 'seller.db'), undefined, sealAll ? box : undefined), vault = makeVault(db, box), raw = ensureToken(db), token = ()=>wrapToken(raw()), imageDir = join(dir, 'images');
    if (!db.get('setting', 'started')) {
        Object.entries(STARTER).forEach(([k, items])=>saveMany(db, k, items));
        db.put('setting', {
            id: 'started'
        });
    }
    seed?.(db, vault, imageDir);
    const marketFetch = async (url, init)=>{
        const local = String(url).match(/^\/images\/([\w-]+)\.(png|jpg|webp)$/);
        return local ? new Response(await readFile(join(imageDir, `${local[1]}.${local[2]}`)), {
            headers: {
                'content-type': `image/${local[2] === 'jpg' ? 'jpeg' : local[2]}`
            }
        }) : go(url, {
            redirect: 'error',
            ...init
        });
    };
    const runner = makeRunner(db, {
        adapters,
        creds: vault.creds,
        save: vault.save,
        fetch: marketFetch
    }), translateOne = imageEditor({
        vault,
        imageDir,
        imageLimit,
        f: marketFetch
    });
    runner.recover();
    let translating = false;
    return {
        db,
        vault,
        runner,
        token,
        newToken: ()=>newToken(db),
        imageDir,
        routes: makeRoutes({
            db,
            vault,
            adapters,
            runner,
            token,
            imageDir,
            imageLimit,
            version,
            fetch: marketFetch
        }),
        beats: {
            jobs: ()=>runner.tick(),
            translate: async ()=>{
                if (translating) return;
                translating = true;
                try {
                    await translateNext(db, translateOne);
                } finally{
                    translating = false;
                }
            },
            mail: async ()=>{
                for (const m of db.list('mailAccount'))await syncMail(db, vault.openMail(m)).catch((e)=>db.patch('mailAccount', m.id, {
                        error: e.message,
                        checkedAt: db.now()
                    }));
            },
            trash: ()=>purgeTrash(db),
            images: ()=>{
                if (imageLimit) dropUnusedImages(db, imageDir);
            }
        }
    };
}
const TICK = 5000, EVERY = {
    jobs: TICK,
    translate: TICK,
    mail: 60_000,
    trash: 36e5,
    images: 864e5
};
export function keepBeating(list) {
    const timers = Object.entries(EVERY).map(([what, ms])=>setInterval(()=>{
            try {
                list().forEach((t)=>Promise.resolve().then(t.beats[what]).catch((e)=>console.error('뒤에서 하던 일 오류', e.stack)));
            } catch (e) {
                console.error('자리를 열지 못했습니다', e.stack);
            }
        }, ms));
    return ()=>timers.forEach(clearInterval);
}
