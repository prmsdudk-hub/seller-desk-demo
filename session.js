import { get } from './ui.js';
export let me = {
    mode: 'local'
};
export const loadMe = async ()=>{
    me = await get('/api/me');
    return me;
};
export const isSite = ()=>me.mode === 'site';
export const usable = ()=>!isSite() || Boolean(me.member?.open);
