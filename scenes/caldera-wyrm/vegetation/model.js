import * as G from './grow.js';

export const STRIDE = 16;

const LOOKS = {
  fir: { leaf: 0, wood: 4, col: [0.029, 0.042, 0.028], bark: [0.06, 0.052, 0.048], dens: 1.0, flex: 1.0 },
  pine: { leaf: 1, wood: 7, col: [0.03, 0.04, 0.027], bark: [0.075, 0.056, 0.046], dens: 1.0, flex: 0.9 },
  young: { leaf: 0, wood: 4, col: [0.03, 0.042, 0.03], bark: [0.06, 0.052, 0.048], dens: 1.0, flex: 1.3 },
  krummholz: { leaf: 0, wood: 4, col: [0.028, 0.039, 0.03], bark: [0.07, 0.062, 0.056], dens: 1.0, flex: 0.7 },
  snag: { leaf: 1, wood: 5, col: [0.09, 0.05, 0.025], bark: [0.028, 0.026, 0.025], dens: 1.0, flex: 0.25 },
  shrub: { leaf: 2, wood: 4, col: [0.05, 0.054, 0.042], bark: [0.06, 0.05, 0.045], dens: 0.8, flex: 1.6 },
};
export function lookOf(S, i) {
  const n = (S.name || '').toLowerCase(),
    L = { ...(LOOKS[S.kind] || LOOKS.fir) };
  if (/pine|jeffrey|ponderosa|lodgepole/.test(n) && S.kind !== 'snag') {
    L.leaf = 1;
    L.wood = 7;
    L.col = [0.034, 0.042, 0.024];
    L.bark = [0.075, 0.056, 0.046];
  }
  if (/red-fir|red fir/.test(n)) L.col = [0.026, 0.038, 0.032];
  if (/hemlock|spruce/.test(n)) L.col = [0.028, 0.046, 0.034];
  if (S.kind === 'snag') {
    if (/bleach|grey|gray|ash|silver|ghost/.test(n)) {
      L.wood = 6;
      L.bark = [0.13, 0.125, 0.12];
    } else if (/snap|broken|stump/.test(n)) {
      L.wood = 5;
      L.bark = [0.05, 0.043, 0.038];
    }
  }
  if (S.kind === 'shrub') {
    if (/grass|sedge|bunch|tussock|rush/.test(n)) {
      L.leaf = 3;
      L.col = [0.07, 0.063, 0.042];
      L.flex = 2.0;
      L.dens = 0.6;
    } else if (/sapling|seedling|fir/.test(n)) {
      L.leaf = 0;
      L.col = [0.03, 0.042, 0.03];
    } else if (/broom|gorse/.test(n)) L.col = [0.05, 0.054, 0.042];
  }
  if (S.color) L.col = S.color;
  if (S.bark) L.bark = S.bark;
  return L;
}

function stature(S, P) {
  const h = S.height || P.height || 10;
  if (S.kind === 'shrub' || S.kind === 'krummholz') return Math.max(h, S.kind === 'krummholz' ? 1.8 : 1.0) * 1.15;
  return h <= 8 ? h : 8 + (h - 8) * 0.4;
}
const hsh = (i) => {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

export const turn = (k) =>
  [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ][k];

export function buildModels(sun, variants = 2, maxLeaf = 3200) {
  const out = [],
    chunks = [];
  let total = 0;
  G.SPECIES.forEach((S, si) => {
    const L = lookOf(S, si),
      nv = typeof variants === 'function' ? variants(S, si) : variants;
    for (let v = 0; v < nv; v++) {
      const P = G.grow(si, 11 + v * 7 + si);
      const m = prepare(P, S, L, sun, maxLeaf, si * 31 + v);
      m.species = si;
      m.kind = S.kind;
      m.name = S.name;
      m.look = L;
      m.height = stature(S, P);
      m.first = total;
      total += m.count;
      chunks.push(m.data);
      delete m.data;
      out.push(m);
    }
  });
  const data = new Float32Array(total * STRIDE);
  let o = 0;
  for (const c of chunks) {
    data.set(c, o);
    o += c.length;
  }
  return { models: out, data, total };
}

function prepare(P, S, L, sun, maxLeaf, seed) {
  const W = P.wood || [],
    F = P.leaf || [];
  let nw = W.length >> 3,
    nl = F.length >> 3;
  let top = 1e-3;
  for (let i = 0; i < nw; i++) top = Math.max(top, W[i * 8 + 1], W[i * 8 + 5]);
  const atBase = G.LEAF_AT_BASE !== false && P.leafCenter !== true;
  for (let i = 0; i < nl; i++) top = Math.max(top, F[i * 8 + 1] + F[i * 8 + 5] * F[i * 8 + 3] * (atBase ? 1 : 0.5));
  const k = 1 / top;
  const keep = Math.min(1, maxLeaf / Math.max(1, nl)),
    grow = 1 / Math.sqrt(keep);
  const prims = [];
  let rmin = 0;
  const maxWood = nl > 200 ? 450 : 1400;
  if (nw > maxWood) {
    const rs = new Float32Array(nw);
    for (let i = 0; i < nw; i++) rs[i] = W[i * 8 + 3];
    rs.sort();
    rmin = rs[nw - maxWood];
  }
  for (let i = 0; i < nw; i++) {
    const o = i * 8,
      ra = W[o + 3] * k,
      rb = W[o + 7] * k;
    if (W[o + 3] < rmin) continue;
    prims.push({
      a: [W[o] * k, W[o + 1] * k, W[o + 2] * k],
      b: [W[o + 4] * k, W[o + 5] * k, W[o + 6] * k],
      ra,
      rb,
      leaf: 0,
      imp: (ra + rb) * 40 + 0.02 * hsh(i + seed),
    });
  }
  for (let i = 0; i < nl; i++) {
    const o = i * 8;
    if (keep < 1 && hsh(i * 3 + seed) > keep) continue;
    let dx = F[o + 4],
      dy = F[o + 5],
      dz = F[o + 6];
    const dl = Math.hypot(dx, dy, dz) || 1;
    dx /= dl;
    dy /= dl;
    dz /= dl;
    const len = F[o + 3] * k * grow,
      w = F[o + 7] * k * grow,
      c = [F[o] * k, F[o + 1] * k, F[o + 2] * k];
    const s0 = atBase ? -(len - len / grow) * 0.5 : -len / 2;
    const a = [c[0] + dx * s0, c[1] + dy * s0, c[2] + dz * s0],
      b = [a[0] + dx * len, a[1] + dy * len, a[2] + dz * len];
    prims.push({ a, b, ra: w, rb: w, leaf: 1, imp: hsh(i * 7 + seed * 13) * 0.9 });
  }
  let R = 0.02,
    y0 = 0;
  for (const p of prims) {
    p.m = [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2, (p.a[2] + p.b[2]) / 2];
    p.len = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]);
    R = Math.max(R, Math.hypot(p.a[0], p.a[2]) + p.ra, Math.hypot(p.b[0], p.b[2]) + p.rb);
    y0 = Math.min(y0, p.a[1], p.b[1]);
  }
  y0 = Math.max(y0, -0.1);
  const cell = Math.max(1 / 40, (2 * R) / 36),
    nx = Math.ceil((2 * R) / cell) + 2,
    ny = Math.ceil((1.05 - y0) / cell) + 2;
  const D = new Float32Array(nx * ny * nx),
    half = (nx * cell) / 2;
  const idx = (x, y, z) => {
    const i = Math.floor((x + half) / cell),
      j = Math.floor((y - y0) / cell) + 1,
      l = Math.floor((z + half) / cell);
    return i < 0 || j < 0 || l < 0 || i >= nx || j >= ny || l >= nx ? -1 : (j * nx + l) * nx + i;
  };
  const ca = cell * cell;
  let area = 0;
  for (const p of prims) {
    const ar = p.len * (p.ra + p.rb) * (p.leaf ? 0.7 * L.dens : 1.0);
    if (p.leaf) area += ar;
    const n = Math.max(1, Math.ceil(p.len / cell));
    for (let s = 0; s < n; s++) {
      const t = (s + 0.5) / n,
        q = idx(p.a[0] + (p.b[0] - p.a[0]) * t, p.a[1] + (p.b[1] - p.a[1]) * t, p.a[2] + (p.b[2] - p.a[2]) * t);
      if (q >= 0) D[q] += ar / ca;
    }
  }
  const E = new Float32Array(D.length);
  for (let j = 0; j < ny; j++)
    for (let l = 0; l < nx; l++)
      for (let i = 0; i < nx; i++) {
        const q = (j * nx + l) * nx + i;
        let s = D[q] * 2,
          w = 2;
        if (i > 0) {
          s += D[q - 1];
          w++;
        }
        if (i < nx - 1) {
          s += D[q + 1];
          w++;
        }
        if (l > 0) {
          s += D[q - nx];
          w++;
        }
        if (l < nx - 1) {
          s += D[q + nx];
          w++;
        }
        if (j > 0) {
          s += D[q - nx * nx];
          w++;
        }
        if (j < ny - 1) {
          s += D[q + nx * nx];
          w++;
        }
        E[q] = s / w;
      }
  {
    let occ = 0,
      sum = 0;
    for (let i = 0; i < E.length; i++)
      if (E[i] > 0.02) {
        occ++;
        sum += E[i];
      }
    const thick = Math.max(2, Math.cbrt(occ) * 0.8),
      mean = sum / Math.max(1, occ),
      kk = nl > 200 ? Math.min(1.5, (3.4 * L.dens) / Math.max(1e-3, mean * thick)) : 1;
    for (let i = 0; i < E.length; i++) E[i] *= kk;
  }
  const march = (p, d, start, maxN) => {
    let s = 0;
    for (let n = 0; n < maxN; n++) {
      const t = (start + n) * cell,
        q = idx(p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t);
      if (q < 0) break;
      s += E[q];
    }
    return s;
  };
  const sunL = [0, 1, 2, 3].map((q) => {
    const [c, s] = turn(q);
    return [c * sun[0] + s * sun[2], sun[1], -s * sun[0] + c * sun[2]];
  });
  const sky = [[0, 1, 0]];
  for (let i = 0; i < 6; i++) {
    const a = i * 1.0472 + 0.3,
      e = i % 2 ? 0.25 : 0.75;
    sky.push([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]);
  }
  const wood = prims.filter((p) => !p.leaf).sort((a, b) => b.imp - a.imp),
    leaf = prims.filter((p) => p.leaf).sort((a, b) => b.imp - a.imp);
  const order = [];
  {
    let i = 0,
      j = 0;
    const fw = wood.length / Math.max(1, prims.length);
    while (i < wood.length || j < leaf.length) {
      if (j >= leaf.length || (i < wood.length && (i < 24 || i / (order.length + 1) < fw))) order.push(wood[i++]);
      else order.push(leaf[j++]);
    }
  }
  const data = new Float32Array(order.length * STRIDE);
  const ext = 2.0;
  order.forEach((p, n) => {
    const o = n * STRIDE,
      m = p.m;
    let d = [p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]];
    const dl = Math.hypot(...d) || 1;
    d = d.map((x) => x / dl);
    const rl = Math.hypot(m[0], m[2]) || 1e-4;
    let out = [m[0] / rl, 0.35 + 0.5 * m[1], m[2] / rl];
    const at = (x, y, z) => {
        const q = idx(x, y, z);
        return q < 0 ? 0 : E[q];
      },
      e2 = cell * 1.5;
    const gr = [
      at(m[0] - e2, m[1], m[2]) - at(m[0] + e2, m[1], m[2]),
      at(m[0], m[1] - e2, m[2]) - at(m[0], m[1] + e2, m[2]),
      at(m[0], m[1], m[2] - e2) - at(m[0], m[1], m[2] + e2),
    ];
    const gl = Math.hypot(...gr);
    if (gl > 1e-4) out = out.map((x, i) => x * 0.6 + (gr[i] / gl) * 0.9);
    const ol = Math.hypot(...out) || 1;
    out = out.map((x) => x / ol);
    data.set([p.a[0], p.a[1], p.a[2], p.ra, p.b[0], p.b[1], p.b[2], p.rb], o);
    for (let q = 0; q < 4; q++) {
      const s = sunL[q],
        T = Math.exp(-ext * march(m, s, 0.7, 60));
      let r;
      if (p.leaf) {
        const nd = out[0] * s[0] + out[1] * s[1] + out[2] * s[2];
        r = 0.25 + 0.85 * Math.min(1, Math.max(0, nd * 0.8 + 0.4));
      } else {
        const ax = Math.abs(d[0] * s[0] + d[1] * s[1] + d[2] * s[2]);
        r = 0.55 * Math.sqrt(Math.max(0, 1 - ax * ax)) + 0.1;
      }
      data[o + 8 + q] = T * r;
    }
    let ao = 0;
    for (const s of sky) ao += Math.exp(-0.9 * march(m, s, 1.0, 40));
    ao /= sky.length;
    ao *= (0.55 + 0.45 * Math.min(1, Math.max(0, m[1] * 2.5))) * (p.leaf ? 0.75 + 0.45 * out[1] : 1);
    const sec = Math.floor(((Math.atan2(m[2], m[0]) + Math.PI) / (Math.PI * 2)) * 5) + Math.floor(m[1] * 9) * 5;
    data[o + 12] = ao;
    data[o + 13] = p.leaf ? L.leaf : L.wood;
    data[o + 14] = hsh(sec + seed * 101);
    data[o + 15] = 0.6 * hsh(sec * 3 + seed) + 0.4 * hsh(n + 77);
  });
  return { data, count: order.length, nLeaf: leaf.length, radius: R, y0, area };
}
