import { LOD, LOD2, lighten } from '../reef/cover-lod.js';
export function run(list) {
  const tr = [];
  const result = list.map(({ v, i, w1, w2, skip }) => {
    const r = { v, i },
      c = w1 ? lighten(r, LOD) : null;
    let c2 = w2 ? lighten(r, LOD2, skip ? new Set(skip) : null) : null;
    if (c2 && !(c2.i.length < (c ? c.i.length : i.length) * 0.9)) c2 = null;
    tr.push(v);
    for (const y of [c, c2]) if (y) tr.push(y.v, y.i.buffer);
    return { v, c, c2 };
  });
  return { __transfer: true, result, transfer: tr };
}
