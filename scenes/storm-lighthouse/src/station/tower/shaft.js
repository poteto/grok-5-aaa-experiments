import { Geo, IDENT, clamp } from './kit.js';

const HOLD_JOINTS = true;
const u8 = (x) => (x <= 0 ? 0 : x >= 255 ? 255 : (x + 0.5) | 0);
const s8 = (x) => Math.round(x * 127);

export class ShaftStones {
  constructor() {
    this.geo = new Geo(200000);
    this.cache = new Map();
  }
  add(proto, M, seed, wear, o = {}) {
    const invV0 = this.geo.nv,
      invI0 = this.geo.ni;
    const src = proto.geo,
      g = this.geo,
      base = g.nv;
    if (g.nv + src.nv > g.cap) g._alloc(Math.max(g.cap * 2, g.nv + src.nv));
    g.u.set(src.u.subarray(0, src.nv * 8), base * 8);
    let [lo, hi] = this.cache.get(src) || [];
    if (!lo) this.cache.set(src, ([lo, hi] = src.bounds()));
    const c0 = [M[5] * M[10] - M[6] * M[9], M[6] * M[8] - M[4] * M[10], M[4] * M[9] - M[5] * M[8]];
    const c1 = [M[9] * M[2] - M[10] * M[1], M[10] * M[0] - M[8] * M[2], M[8] * M[1] - M[9] * M[0]];
    const c2 = [M[1] * M[6] - M[2] * M[5], M[2] * M[4] - M[0] * M[6], M[0] * M[5] - M[1] * M[4]];
    const sb = u8((0.502 + (clamp(seed, 0.2, 0.8) - 0.5) / 0.618) * 255);
    const k = o.k ?? [1, 1, 1],
      comp = 1 + (seed - clamp(seed, 0.2, 0.8)) * 0.28,
      kr = k[0] * comp,
      kg = k[1] * comp,
      kb = k[2] * comp;
    const jx = o.jx ?? 1,
      jy = o.jy ?? 1,
      joints = HOLD_JOINTS && o.box;
    for (let i = 0; i < src.nv; i++) {
      const s = i * 8,
        t = (base + i) * 8,
        q = s * 4 + 12,
        w = t * 4 + 12,
        x = src.f[s],
        y = src.f[s + 1],
        z = src.f[s + 2];
      g.f[t] = M[0] * x + M[1] * y + M[2] * z + M[3];
      g.f[t + 1] = M[4] * x + M[5] * y + M[6] * z + M[7];
      g.f[t + 2] = M[8] * x + M[9] * y + M[10] * z + M[11];
      const nx = src.s[q],
        ny = src.s[q + 1],
        nz = src.s[q + 2];
      const A = c0[0] * nx + c0[1] * ny + c0[2] * nz,
        B = c1[0] * nx + c1[1] * ny + c1[2] * nz,
        C = c2[0] * nx + c2[1] * ny + c2[2] * nz,
        l = 1 / (Math.hypot(A, B, C) || 1);
      g.s[w] = s8(A * l);
      g.s[w + 1] = s8(B * l);
      g.s[w + 2] = s8(C * l);
      g.b[w + 13] = sb;
      g.b[w + 14] = u8(src.b[q + 14] * 0.8 + (wear - 0.2) * 127);
      g.b[w + 16] = u8(src.b[q + 16] * kr);
      g.b[w + 17] = u8(src.b[q + 17] * kg);
      g.b[w + 18] = u8(src.b[q + 18] * kb);
      if (joints) {
        g.f[t + 4] = (((x - lo[0]) / (hi[0] - lo[0])) * 2 - 1) * jx;
        g.f[t + 5] = (((y - lo[1]) / (hi[1] - lo[1])) * 2 - 1) * jy;
        g.s[w + 3] = -62;
        g.b[w + 12] |= 32;
      }
    }
    g.nv += src.nv;
    if (g.ni + src.ni > g.idx.length) {
      const n = new Uint32Array(Math.max(g.idx.length * 2, g.ni + src.ni));
      n.set(g.idx);
      g.idx = n;
    }
    for (let i = 0; i < src.ni; i++) g.idx[g.ni + i] = src.idx[i] + base;
    g.ni += src.ni;
    globalThis.INVLOD?.flat('tower', g, proto, M, seed, wear, o, invV0, invI0);
  }
  flush(W) {
    W.addInstanced(this.geo, [{ m: IDENT, seed: 0.5 }], { name: 'tw-shaftstone' });
  }
}
