//
//
import { moveAt } from '../../core/eng/open-spread-cull.js';
import { clamp, vn, rng } from './snoise.js';
import * as AS from '../../world/geo/ascent.js';

export function slopeTrees(ctx, G, near, most = 75) {
  const T = ctx.terrain,
    L = ctx.layout,
    A = ctx.works?.ascent,
    out = [];
  if (!A?.arches?.length || !L.trackProject) return out;
  const R = rng(2207),
    top = Math.max(...A.arches.map((a) => a.spring + a.r));
  const at = (x, z) => {
    const y = G(x, z),
      o = moveAt(x, y, z);
    return [x + o[0], y + o[1], z + o[2], y];
  };
  const taken = near
    .filter((t) => t.x > -170 && t.x < -100 && t.z > -40 && t.z < 40 && t.height > 6)
    .map((t) => at(t.x, t.z));
  let cx = 0,
    cz = 0,
    run = 0,
    gold = false,
    g = 0;
  for (let n = 0; n < 6000 && out.length < most; n++) {
    let x, z;
    const fresh = run <= 0;
    if (!fresh) {
      const a = R() * 6.283,
        d = 1 + 2.5 * R();
      x = cx + Math.cos(a) * d;
      z = cz + Math.sin(a) * d * 2;
      run--;
    } else {
      x = -142 + 30 * R();
      z = -16 + 46 * R();
    }
    const [X, Y, Z, y] = at(x, z);
    const e = ((X + 160) / 44) ** 2 + ((Z - 6) / 24) ** 2;
    if (e > 1 + 0.35 * vn(X / 20, Z / 20, 951) || vn(X / 16, Z / 16, 952) < -0.35) continue;
    const [s, lat] = L.trackProject(X, Z);
    if (lat > -7 || s < A.s0 || s > A.s1 + 10) continue;
    if (T.waterAt?.(x, z)) continue;
    AS.ascentAt(x, z, y);
    const a = AS.info;
    if (a.wet > 0.3 || a.bed > 0.3 || a.yard > 0.3) continue;
    const p = at(x + 1, z),
      q = at(x - 1, z),
      u = at(x, z + 1.5),
      v = at(x, z - 1.5);
    const sl = Math.hypot(
      (p[1] - q[1]) / Math.max(0.3, Math.hypot(p[0] - q[0], p[2] - q[2])),
      (u[1] - v[1]) / Math.max(0.3, Math.hypot(u[0] - v[0], u[2] - v[2])),
    );
    if (sl > 1.3 || p[0] < q[0]) continue;
    //
    const h = Math.min(5 + 8 * R() * R() + 3 * (1 - Math.min(1, e)), top - 5 - Y, 4 + (-lat - 7) * 0.8);
    if (h < 4) continue;
    const gap = 2.4 + 0.15 * h;
    if (taken.some((o) => (o[0] - X) ** 2 + (o[2] - Z) ** 2 < gap * gap)) continue;
    if (fresh) {
      cx = x;
      cz = z;
      run = 3 + ((R() * 6) | 0);
      gold = g++ % 6 === 3;
    }
    taken.push([X, Y, Z]);
    out.push({ x, y: y - 0.5 - 0.6 * clamp(sl, 0, 1), z, h, l: gold && R() < 0.7, ref: null, u: R(), bare: 3 });
  }
  return out;
}
