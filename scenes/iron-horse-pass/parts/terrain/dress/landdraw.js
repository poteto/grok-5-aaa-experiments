//
//
//
import { param, dressed } from './cover.js';
import { vRiverX, vRiverY, vRiverHalf, inRiver } from '../vast.js';

export const DRAW = {
  px: 1.2, //
  shore: 3, //
};

const CH = 64,
  W = CH + 1;

//
function errors(g, i0, j0, c, buf, shore) {
  const n = g.n,
    H = g.heights;
  for (let j = 0; j <= CH; j++) {
    const r = Math.min(j0 + j, n - 1) * n;
    for (let i = 0; i <= CH; i++) buf[j * W + i] = H[r + Math.min(i0 + i, n - 1)];
  }
  //
  let wet = null;
  if (shore > 1)
    for (let j = 0; j <= CH; j++) {
      const z = -g.half + (j0 + j + 0.5) * c;
      if (!inRiver(z)) continue;
      const x0 = -g.half + (i0 + 0.5) * c,
        rx = vRiverX(z),
        reach = vRiverHalf(z) * 2 + 20;
      if (rx + reach < x0 || rx - reach > x0 + CH * c) continue;
      (wet ||= new Float32Array(W).fill(1e9))[j] = vRiverY(z);
    }
  const out = [0, 0, 0, 0];
  for (let q = 1, l = 2; q < 4; q++, l *= 2) {
    let ss = 0,
      mx = 0,
      cnt = 0;
    const st = l > 2 ? 1 + (l >> 3) : 1;
    for (let J = 0; J < CH; J += l)
      for (let I = 0; I < CH; I += l) {
        const k = J * W + I,
          a = buf[k],
          b = buf[k + l],
          d = buf[k + l * W],
          e = buf[k + l * W + l];
        //
        const sl = Math.hypot(b - a + e - d, d - a + e - b) / (2 * l * c),
          f = 1 / Math.sqrt(Math.sqrt(1 + sl * sl));
        for (let v = 0; v < l; v += st)
          for (let u = 0; u < l; u += st) {
            if (!u && !v) continue;
            const s = u / l,
              t = v / l,
              h = u >= v ? a + (b - a) * s + (e - b) * t : a + (d - a) * t + (e - d) * s;
            const y = buf[k + v * W + u];
            let err = Math.abs(h - y) * f;
            if (wet && Math.abs(y - wet[J + v]) < 1.5) err *= shore;
            ss += err * err;
            cnt++;
            if (err > mx) mx = err;
          }
      }
    out[q] = Math.max(out[q - 1], Math.min(mx, Math.max(2.2 * Math.sqrt(ss / cnt), 0.35 * mx)));
  }
  return out;
}

//
export function landDraw(ctx, land, chunks, detailPx) {
  const grids = land.grids;
  if (ctx.baking || ctx.quality === 'ref' || !dressed(ctx) || !param(ctx, 'dressdraw', 1)) return null;
  const K = { ...DRAW };
  for (const k in K) K[k] = param(ctx, 'dd_' + k, K[k]);
  if (!(K.px > 0)) return null;
  const t0 = performance.now(),
    buf = new Float32Array(W * W);
  for (const ch of chunks) {
    if (ch.lv.length < 4) continue;
    const g = grids.find((g) => (2 * g.half) / g.n === ch.c);
    if (!g) continue;
    ch.err = errors(
      g,
      Math.round((ch.x0 + g.half) / ch.c - 0.5),
      Math.round((ch.z0 + g.half) / ch.c - 0.5),
      ch.c,
      buf,
      K.shore,
    );
  }
  const D = {
    K,
    stats: { ms: Math.round(performance.now() - t0) },
    //
    level(ch, q, ex, ey, ez, sc) {
      const e = ch.err;
      if (!e || q >= 3 || !(K.px > 0)) return q;
      const dx = Math.max(ch.x0 - ex, 0, ex - ch.x1),
        dy = Math.max(ch.lo - ey, 0, ey - ch.hi),
        dz = Math.max(ch.z0 - ez, 0, ez - ch.z1);
      const tol = (K.px * Math.max(1, Math.hypot(dx, dy, dz))) / (sc * detailPx);
      while (q < 3 && e[q + 1] <= tol) q++;
      return q;
    },
  };
  if (ctx.terrain) ctx.terrain.landDraw = D;
  return D;
}
