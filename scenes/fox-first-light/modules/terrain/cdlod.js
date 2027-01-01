export const GRID = 32;
export const LEAF = 0.5;
export const LEVELS = 12;
export const NODE_FLOATS = 16;
export const MIN_LOD = -2;
export const MORPH_A = 0.45,
  MORPH_E = 0.97;
const SLOPE = 0.12;
const FAR_X = 1e4;

export function finestLevel(minSpacing) {
  let l = 4;
  while (l > MIN_LOD && (LEAF / GRID) * Math.pow(2, l) > minSpacing * 1.3) l--;
  return l;
}

function chamfer(D, n, m) {
  const a = 1,
    b = Math.SQRT2;
  for (let j = 0; j < m; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      let v = D[k];
      if (i > 0) v = Math.min(v, D[k - 1] + a);
      if (j > 0) {
        v = Math.min(v, D[k - n] + a);
        if (i > 0) v = Math.min(v, D[k - n - 1] + b);
        if (i < n - 1) v = Math.min(v, D[k - n + 1] + b);
      }
      D[k] = v;
    }
  for (let j = m - 1; j >= 0; j--)
    for (let i = n - 1; i >= 0; i--) {
      const k = j * n + i;
      let v = D[k];
      if (i < n - 1) v = Math.min(v, D[k + 1] + a);
      if (j < m - 1) {
        v = Math.min(v, D[k + n] + a);
        if (i < n - 1) v = Math.min(v, D[k + n + 1] + b);
        if (i > 0) v = Math.min(v, D[k + n - 1] + b);
      }
      D[k] = v;
    }
}

export function buildLodField(deform) {
  if (!deform.ready || !deform.stamps.length || !deform.geoPyr) return null;
  const gc = deform.geoCell,
    gw = deform.gw,
    G = deform.geoPyr[0];
  const cell = Math.max(0.1, (Math.max(deform.nx, deform.nz) * deform.texel) / 256),
    M = 2;
  const x0 = deform.x0 - M,
    z0 = deform.z0 - M;
  const n = Math.ceil((deform.nx * deform.texel + 2 * M) / cell) + 1,
    m = Math.ceil((deform.nz * deform.texel + 2 * M) / cell) + 1;
  const P = new Float32Array(n * m).fill(FAR_X / cell),
    C = new Float32Array(n * m).fill(FAR_X / cell);
  const craters = deform.bakes.map((b) => deform.stamps[b.i].fine).filter(Boolean);
  const r = Math.ceil(cell / gc);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < n; i++) {
      const x = x0 + i * cell,
        z = z0 + j * cell,
        k = j * n + i;
      const ci = Math.floor((x - deform.x0) / gc),
        cj = Math.floor((z - deform.z0) / gc);
      let hit = false;
      for (let v = Math.max(0, cj - r); v <= Math.min(gw - 1, cj + r) && !hit; v++)
        for (let u = Math.max(0, ci - r); u <= Math.min(gw - 1, ci + r); u++)
          if (G[v * gw + u] < 1e8) {
            hit = true;
            break;
          }
      if (hit) P[k] = 0;
      for (const q of craters)
        C[k] = Math.min(C[k], Math.hypot(Math.max(q[0] - x, 0, x - q[2]), Math.max(q[1] - z, 0, z - q[3])));
    }
  chamfer(P, n, m);
  const data = new Float32Array(n * m * 2);
  for (let k = 0; k < n * m; k++) {
    P[k] = Math.min(FAR_X, P[k] * cell);
    data[k * 2] = P[k];
    data[k * 2 + 1] = C[k];
  }
  const pyr = [{ n, m, P, C }];
  while (pyr[pyr.length - 1].n > 1 || pyr[pyr.length - 1].m > 1) {
    const o = pyr[pyr.length - 1],
      pn = (o.n + 1) >> 1,
      pm = (o.m + 1) >> 1;
    const p = new Float32Array(pn * pm).fill(FAR_X),
      c = new Float32Array(pn * pm).fill(FAR_X);
    for (let j = 0; j < o.m; j++)
      for (let i = 0; i < o.n; i++) {
        const k = (j >> 1) * pn + (i >> 1),
          s = j * o.n + i;
        if (o.P[s] < p[k]) p[k] = o.P[s];
        if (o.C[s] < c[k]) c[k] = o.C[s];
      }
    pyr.push({ n: pn, m: pm, P: p, C: c });
  }
  return { x0, z0, x1: x0 + (n - 1) * cell, z1: z0 + (m - 1) * cell, cell, n, m, data, pyr };
}

export class CDLOD {
  constructor(hf, opts = {}) {
    this.hf = hf;
    this.range0 = opts.range0 || 1.6;
    this.maxNodes = 4096;
    this.field = null;
  }
  view(scale, print = 0, crater = 0, finest = 0, bias = 0.3) {
    return {
      base: -Math.log2(this.range0 * 0.97 * scale) + 2 - MORPH_E,
      print,
      crater,
      finest,
      bias: 6 + bias,
      on: !!(this.field && print > 0),
    };
  }
  setFrustum(m) {
    const p = this.planes || (this.planes = new Float32Array(24));
    const row = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
    const r0 = row(0),
      r1 = row(1),
      r2 = row(2),
      r3 = row(3);
    const pl = [
      r3.map((v, i) => v + r0[i]),
      r3.map((v, i) => v - r0[i]),
      r3.map((v, i) => v + r1[i]),
      r3.map((v, i) => v - r1[i]),
      r3.map((v, i) => v - r2[i]),
      r2.slice(),
    ];
    for (let i = 0; i < 6; i++) {
      const l = Math.hypot(pl[i][0], pl[i][1], pl[i][2]) || 1;
      for (let k = 0; k < 4; k++) p[i * 4 + k] = pl[i][k] / l;
    }
    this.useFrustum = true;
  }
  boxVisible(x0, y0, z0, x1, y1, z1) {
    if (!this.useFrustum) return true;
    const p = this.planes;
    for (let i = 0; i < 6; i++) {
      const a = p[i * 4],
        b = p[i * 4 + 1],
        c = p[i * 4 + 2],
        d = p[i * 4 + 3];
      const x = a > 0 ? x1 : x0,
        y = b > 0 ? y1 : y0,
        z = c > 0 ? z1 : z0;
      if (a * x + b * y + c * z + d < 0) return false;
    }
    return true;
  }
  select(cam, V, out) {
    this.cam = cam;
    this.V = V;
    this.out = out;
    this.count = 0;
    const root = this.root || LEAF * Math.pow(2, LEVELS - 1),
      top = Math.round(Math.log2(root / LEAF));
    for (let j = -1; j < 1; j++) for (let i = -1; i < 1; i++) this.node(i * root, j * root, root, top);
    return this.count;
  }
  distToBox(x0, z0, s, y0, y1) {
    const c = this.cam;
    const dx = Math.max(x0 - c[0], 0, c[0] - x0 - s),
      dz = Math.max(z0 - c[2], 0, c[2] - z0 - s);
    const dy = Math.max(y0 - c[1], 0, c[1] - y1);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  minTarget(x0, z0, s, d) {
    const F = this.field,
      V = this.V;
    const ox = Math.max(F.x0 - x0 - s, 0, x0 - F.x1),
      oz = Math.max(F.z0 - z0 - s, 0, z0 - F.z1);
    let lvl = 0;
    while (lvl < F.pyr.length - 1 && F.cell * (2 << lvl) * 2 <= s) lvl++;
    const Q = F.pyr[lvl];
    const cl = (v, hi) => Math.max(0, Math.min(hi - 1, v));
    const i0 = cl(Math.floor((x0 - F.x0) / F.cell) >> lvl, Q.n),
      i1 = cl((Math.floor((x0 + s - F.x0) / F.cell) + 1) >> lvl, Q.n);
    const j0 = cl(Math.floor((z0 - F.z0) / F.cell) >> lvl, Q.m),
      j1 = cl((Math.floor((z0 + s - F.z0) / F.cell) + 1) >> lvl, Q.m);
    let p = FAR_X,
      c = FAR_X;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * Q.n + i;
        if (Q.P[k] < p) p = Q.P[k];
        if (Q.C[k] < c) c = Q.C[k];
      }
    const o = Math.hypot(ox, oz);
    return Math.min(d * V.print + SLOPE * (p + o), d * V.crater + SLOPE * (c + o));
  }
  node(x0, z0, s, lod) {
    const [y0, y1] = this.hf.range(x0, z0, x0 + s, z0 + s);
    if (!this.boxVisible(x0, y0 - 0.95, z0, x0 + s, y1 + 0.35, z0 + s)) return;
    const V = this.V;
    if (lod > (V.on ? Math.min(0, V.finest) : 0)) {
      const d = Math.max(this.distToBox(x0, z0, s, y0 - 0.1, y1 + 0.1), 0.05);
      let u = Math.max(0, Math.log2(d) + V.base);
      if (V.on && u >= lod && lod > V.finest)
        u = Math.min(u, Math.max(V.finest, Math.log2(Math.max(this.minTarget(x0, z0, s, d), 1e-5)) + V.bias));
      if (u < lod) {
        const h = s / 2;
        for (let q = 0; q < 4; q++) this.node(x0 + (q & 1) * h, z0 + (q >> 1) * h, h, lod - 1);
        return;
      }
    }
    if (this.count >= this.maxNodes) return;
    const out = this.out,
      o = this.count++ * NODE_FLOATS,
      F = this.field;
    out[o] = x0;
    out[o + 1] = z0;
    out[o + 2] = s;
    out[o + 3] = lod;
    out[o + 4] = V.base;
    out[o + 5] = V.print;
    out[o + 6] = V.crater;
    out[o + 7] = V.finest;
    out[o + 8] = V.bias;
    out[o + 9] = SLOPE;
    out[o + 10] = V.on ? 1 : 0;
    out[o + 11] = 0;
    out[o + 12] = F ? F.x0 : 0;
    out[o + 13] = F ? F.z0 : 0;
    out[o + 14] = F ? 1 / F.cell : 0;
    out[o + 15] = F ? F.cell : 0;
  }
}
