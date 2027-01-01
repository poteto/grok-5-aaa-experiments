import { fieldOf, masses, bake, rng, blur } from './mass.js';
import { WALLS } from './layout.js';

//
export function buildWall(S, c, Wl, FR, sun, o = {}) {
  const Z = { ...WALLS[c.name], ...o.walls?.[c.name] };
  if (!WALLS[c.name] || Z.off) return null;
  const t0 = performance.now();
  const F = o.keep || fieldOf(S, c, Wl, o.px || 0.25),
    Fr = o.wall?.Fr || FR.frameOf(Wl, 0.25),
    { w, h, px } = F,
    low = !!Wl.found;
  const world = (x, y, d) => {
    const i = Math.min(Fr.n - 1, Math.max(0, Math.round(x / 0.25)));
    return [Fr.X[i] + Fr.NX[i] * d, Wl.y0 + y, Fr.Z[i] + Fr.NZ[i] * d];
  };
  //
  const cw = Math.ceil(w / 4) + 1,
    ch = Math.ceil(h / 4) + 1,
    R1 = new Float32Array(cw * ch),
    V1 = new Float32Array(cw * ch);
  //
  const heap = (x, z) => {
    let y = -1e9;
    for (const q of S.crag || [])
      for (let f = 0; f < (q.nf || 0); f++) {
        const [x0, z0, e] = q.fo[f],
          i = Math.round((x - x0) / e),
          j = Math.round((z - z0) / e);
        if (i < 0 || j < 0 || i >= q.fs || j >= q.fs) continue;
        const n = q.fs * q.fs,
          k = f * n * 2 + j * q.fs + i;
        if (q.fans[k + n] && q.fans[k] > y) y = q.fans[k];
      }
    return y;
  };
  if (low) {
    //
    const W = o.wall,
      nr = Math.ceil(Wl.h) + 1,
      G = o.ground;
    for (let i = 0; i < cw; i++) {
      const ci = Math.min(c.n - 1, i),
        lo = c.span[ci * 2],
        hi = c.span[ci * 2 + 1],
        hang = c.under?.[ci] ?? 0,
        top = hang > 0.5 && c.top ? Math.min(hi, c.top[ci]) : hi;
      let fl = Wl.y0 + lo;
      if (G) {
        const k = Math.min(h - 1, Math.round((lo + 6) * 4)) * w + Math.min(w - 1, i * 4);
        let g = 1e9;
        for (const e of [3, 6, 10]) {
          const p = world(i, 0, F.D[k] + e);
          g = Math.min(g, G.floor(p[0], p[2]));
        }
        fl = Math.max(fl, g);
      }
      const fi = Math.min(Fr.n - 1, i * 4);
      for (let j = 0; j < ch; j++) {
        const k = Math.min(h - 1, j * 4) * w + Math.min(w - 1, i * 4),
          p = world(i, j, F.D[k]),
          q = Math.min(nr - 1, j) * c.n + ci;
        let r =
          Math.max(0, Math.min(1, (p[1] - fl - 1.5) / 3.5)) *
          (hang > 0.5 ? Math.max(0, Math.min(1, (top - j - 0.5) / 3)) : 1) *
          (1 - Math.max(0, Math.min(1, (W.wet[q] - (Z.wet ?? 0.45)) / 0.3)));
        if (r > 0 && G) r *= G.clear(p[0], p[1], p[2]);
        R1[j * cw + i] = r;
        V1[j * cw + i] = r > 0 && o.seen2 ? o.seen2(p[0], p[1], p[2], Fr.NX[fi], Fr.NZ[fi]) : r > 0 ? 1 : 0;
      }
    }
  } else
    for (let j = 0; j < ch; j++)
      for (let i = 0; i < cw; i++) {
        const k = Math.min(h - 1, j * 4) * w + Math.min(w - 1, i * 4),
          p = world(i, j, F.D[k]),
          p2 = world(i, j, F.D[k] + 2);
        const under = Math.max(0, Math.min(1, (p[1] - Math.max(heap(p[0], p[2]), heap(p2[0], p2[2])) - 0.5) / 3));
        const c_ = (o.clear ? o.clear(...p) : 1) * under;
        R1[j * cw + i] = c_;
        V1[j * cw + i] = o.room ? o.room(...p) * under : c_;
      }
  const g = blur(F.grow, w, h, 4),
    box = Z.box?.[0];
  F.room = new Float32Array(w * h);
  F.move = new Float32Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        q = (j >> 2) * cw + (i >> 2),
        x = i * px,
        y = j * px;
      let r = F.on[k] * R1[q];
      if (box) r *= Math.min(1, Math.max(0, Math.min(x - box[0], box[2] - x, y - box[1], box[3] - y) / 4));
      const pl = 1 - Math.min(1, g[k] * 2);
      //
      F.room[k] = r * (0.6 + 0.4 * pl);
      F.move[k] = r * pl * (low ? 1 : V1[q]);
    }
  const R = rng(o.seed ?? Z.seed ?? 7 + c.n);
  const key = (x) => {
    const i = Math.min(Fr.n - 1, Math.round(x / 0.25)),
      L = FR.keyOf(sun, Fr.NX[i], Fr.NZ[i]);
    return [L[0], L[1], Math.max(L[2], 0.3)];
  };
  F.sites = masses(F, R, Z, key);
  bake(F, key, { amp: o.amp, ...Z, ...o.bake });
  F.Q = blur(F.C, w, h, 2, 1);
  F.key = key;
  F.Fr = Fr;
  F.low = low;
  F.ms = performance.now() - t0;
  return F;
}
