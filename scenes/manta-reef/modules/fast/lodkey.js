import { sum } from './store.js';
export function colKey(c) {
  let h = sum(c.v, 0x811c9dc5, 61);
  h = sum(c.i, h, 37);
  if (c.plan) h = sum(c.plan, h);
  return (h ^ c.nv ^ (c.i.length << 8)) >>> 0;
}
export const recKey = (c) => sum(c.look, sum(c.rec));

export function cfgKey(o, views) {
  const s = JSON.stringify(o);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  for (const v of views)
    for (const x of [v.x, v.y, v.z, v.fx, v.fy, v.fz]) h = Math.imul(h ^ Math.round(x * 100), 0x01000193);
  return h >>> 0;
}
