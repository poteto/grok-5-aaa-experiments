import { buildSpars } from './mesh.js';
import { broadenHands } from './secondary.js';
import { BI } from './rig.js';

export function buildHandSpars(body) {
  let own = 0;
  for (let i = 0; i < body.nhide; i++) {
    const b = body.bones[i * 4];
    if ((b === BI.clawL || b === BI.clawR) && body.weights[i * 4] > 0.8) own++;
  }
  const F = buildSpars(['arm']);
  if (own > 800) return F;
  const Hm = buildSpars(['fingers']);
  broadenHands(Hm);
  const map = new Int32Array(Hm.count).fill(-1),
    keep = [];
  for (let i = 0; i < Hm.count; i++)
    if (Hm.bones[i * 4] === BI.clawL || Hm.bones[i * 4] === BI.clawR) {
      map[i] = keep.length;
      keep.push(i);
    }
  const n = F.count + keep.length,
    M = { count: n };
  for (const [k, w] of [
    ['pos', 3],
    ['nrm', 3],
    ['flow', 3],
    ['bones', 4],
    ['weights', 4],
    ['attr0', 4],
    ['attr1', 4],
    ['attr2', 4],
    ['soft', 2],
  ]) {
    const a = new F[k].constructor(n * w);
    a.set(F[k]);
    keep.forEach((i, j) => a.set(Hm[k].subarray(i * w, i * w + w), (F.count + j) * w));
    M[k] = a;
  }
  const idx = Array.from(F.index);
  for (let t = 0; t < Hm.index.length; t += 3) {
    const a = map[Hm.index[t]],
      b = map[Hm.index[t + 1]],
      c = map[Hm.index[t + 2]];
    if (a >= 0 && b >= 0 && c >= 0) idx.push(a + F.count, b + F.count, c + F.count);
  }
  M.index = Uint32Array.from(idx);
  M.textures = [];
  M.claws = (i) => M.attr1[i * 4] > 0.9;
  return M;
}
