import { DEPTH_AXIS } from '../kitchen/layout.js';
import { Geo } from '../kitchen/geo.js';
import { fsurfGeo as fsurf0 } from '../kitchen/fsurf-geo.js';
let SEEN = null;
const fsurfGeo = (G, F, b, base, o) => {
  const v0 = G.nv,
    i0 = G.ni,
    r = fsurf0(G, F, b, base, o);
  if (SEEN && G.nv > v0) SEEN.push({ b, o, v0, v1: G.nv, i0, i1: G.ni, x: G.v[v0 * 20], y: G.v[v0 * 20 + 1] });
  return r;
};
export function layout(K, opt, k) {
  SEEN = [];
  const M = buildGeo(K, opt, k),
    P = SEEN;
  SEEN = null;
  for (const q of P) {
    q.ox = M.v[q.v0 * 20] - q.x;
    q.oy = M.v[q.v0 * 20 + 1] - q.y;
  }
  return { M, P };
}
import { rng } from '../../core/mesh.js';

export const GEO = {
  rad: 0.0015,
  vary: 0.18,
  count: 3.0,
  tail: 0.6,
  sub: 2,
  cling: 2.1,
  wander: 0.012,
  wanderF: 11,
  lead: 0.3,
  wave: 0.0015,
  waveL: 0.06,
  fan: 0.5,
  trim: 0.35,
  veg: 1.15,
  vegLod: 1,
  extra: 28,
  mix: [0.0, 0.5, 0.0, 0.25, 0.17, 0.08, 0.0],
  swap: 0.4,
  slices: 0.35,
  charK: 1,
  tailWave: 2.2,
  front: 1.0,
};

const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
function n1(R) {
  const T = Array.from({ length: 64 }, () => R() * 2 - 1);
  return (x) => {
    const i = Math.floor(x),
      f = x - i,
      g = f * f * (3 - 2 * f);
    return T[i & 63] + (T[(i + 1) & 63] - T[i & 63]) * g;
  };
}

const hs = (x, y, z) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function vn(x, y, z) {
  x += 500;
  y += 500;
  z += 500;
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let a = x - i,
    b = y - j,
    c = z - k;
  a = a * a * (3 - 2 * a);
  b = b * b * (3 - 2 * b);
  c = c * c * (3 - 2 * c);
  const l = (p, q, t) => p + (q - p) * t,
    s = (o) => l(l(hs(i, j, k + o), hs(i + 1, j, k + o), a), l(hs(i, j + 1, k + o), hs(i + 1, j + 1, k + o), a), b);
  return l(s(0), s(1), c);
}

function fields(F) {
  const N = F.N,
    C = N * 3,
    P = F.P;
  const f0 = Math.min(F.F - 1, 12) * C,
    f1 = (F.F - 1) * C;
  let lo = 1e9,
    hi = -1e9;
  for (let i = 0; i < N; i += 7) {
    const y = P[f0 + i * 3 + 1];
    if (y < lo) lo = y;
    if (y > hi) hi = y;
  }
  const sauce = new Float32Array(N),
    brown = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const x = P[f0 + i * 3],
      y = P[f0 + i * 3 + 1],
      z = P[f0 + i * 3 + 2],
      X = P[f1 + i * 3],
      Y = P[f1 + i * 3 + 1],
      Z = P[f1 + i * 3 + 2];
    const s = 0.55 * vn(x * 17 + 3, y * 22, z * 17) + 0.45 * vn(X * 21 + 40, Y * 26, Z * 21);
    sauce[i] = clamp((s - 0.5) * 2.8 + 0.5);
    const low = 1 - clamp((y - lo) / Math.max(0.02, (hi - lo) * 0.7));
    const b = 0.5 * vn(x * 26 + 80, y * 30, z * 26) + 0.3 * vn(X * 30 + 120, Y * 34, Z * 30) + 0.2 * low;
    brown[i] = clamp((b - 0.5) * 3 + 0.5);
  }
  return { sauce, brown };
}

function clump(G, F, b, base, o, FL) {
  const R = rng(101 + Math.floor(b.seed * 1e6) + b.i0 * 17);
  const m = b.n,
    len = b.len,
    f0 = base + b.i0,
    S = o.sub,
    all = (m - 1) * S;
  const short = len < 0.08,
    tail = F.tails && F.tails.has(b.i0);
  const n = short ? 1 : Math.max(1, Math.floor(o.count + (tail ? o.tail : 0) + R()));
  const g = () => (R() + R() + R() - 1.5) * 1.4;
  const rad0 = o.rad * (1 + clamp(g(), -1.5, 1.5) * o.vary);
  const cSauce = (R() - 0.5) * 0.5,
    cBrown = (R() - 0.5) * 0.4;
  const a0 = R() * TAU;
  const sx = n1(R),
    sy = n1(R),
    ph0 = R() * 30;
  for (let w = 0; w < n; w++) {
    const wx = n1(R),
      wy = n1(R),
      wz = n1(R),
      wr = n1(R),
      ph = R() * 30;
    const rad = rad0 * (w ? R.r(0.9, 1.08) : 1);
    let j0 = 0,
      j1 = all;
    if (w) {
      j0 = Math.floor(all * R.r(0, o.trim));
      j1 = all - Math.floor(all * R.r(0, o.trim));
      if (j1 - j0 < 6 * S) {
        j0 = 0;
        j1 = all;
      }
    }
    const span = j1 - j0;
    const ang = a0 + (w / Math.max(1, n - 1)) * TAU + R.r(-0.6, 0.6),
      turn = R.r(-2.5, 2.5);
    const amp = o.wander * (w ? R.r(0.6, 1.4) : o.lead) * (short ? 0.3 : 1),
      wf = o.wanderF * R.r(0.75, 1.3);
    const cling = w ? rad * o.cling * R.r(0.9, 1.3) : 0;
    const wl = o.waveL * R.r(0.8, 1.35) * (tail ? 1.4 : 1),
      wa = o.wave * R.r(0.4, 1.5) * (short ? 0.4 : 1) * (tail ? o.tailWave : 1),
      wp = R() * TAU,
      wrot = R() * TAU,
      cw = Math.cos(wrot),
      sw = Math.sin(wrot);
    const seed = R(),
      own = (R() - 0.5) * 0.45,
      ownB = (R() - 0.5) * 0.35;
    const torn0 = R() < 0.6,
      torn1 = R() < 0.6;
    const off = (d, e) => {
      const e2 = Math.abs(e * 2 - 1);
      const away = ss(-0.1, 0.7, wz(d * wf * 0.8 + ph));
      const A = amp * (w ? 0.15 + 0.85 * away : 1) * (1 + o.fan * e2 ** 3 * (w ? 1 : 0));
      const an = ang + turn * (d / len);
      let x = Math.cos(an) * cling + wx(d * wf + ph) * A * 1.3 + sx(d * 9 + ph0) * o.wander * 0.25;
      let y = Math.sin(an) * cling + wy(d * wf + ph + 7) * A * 1.3 + sy(d * 9 + ph0) * o.wander * 0.25;
      const q = (d / wl) * TAU + wp + 1.5 * wr(d * 12 + 3),
        k = wa * (0.65 + 0.5 * wr(d * 15 + 11));
      const u = Math.sin(q) * k,
        v = Math.cos(q * 0.5 + 1) * k * 0.5;
      x += u * cw - v * sw;
      y += u * sw + v * cw;
      return [x, y];
    };
    const rows = [[j0, torn0 ? 0.6 : 0.3, -rad * 0.7]];
    for (let j = j0; j <= j1; j++) rows.push([j, 1, 0]);
    rows.push([j1, torn1 ? 0.6 : 0.3, rad * 0.7]);
    const v0 = G.nv,
      h = 0.003;
    for (const [j, rs, ext] of rows) {
      const jj = j / S,
        i = Math.min(m - 2, Math.floor(jj)),
        s = jj - i,
        d = (j / all) * len,
        e = (j - j0) / span,
        e2 = Math.abs(e * 2 - 1);
      const [x, y] = off(d, e),
        [xa, ya] = off(d - h, e),
        [xb, yb] = off(d + h, e);
      const endk = (e < 0.5 ? torn0 : torn1) ? 1 - 0.1 * e2 ** 14 : 1 - 0.3 * e2 ** 12;
      const r = rad * (1 + 0.08 * wr(d * 20 + 30)) * endk * rs;
      const at = (A) => A[b.i0 + i] * (1 - s) + A[b.i0 + i + 1] * s;
      const ch = (F.char[b.i0 + i] * (1 - s) + F.char[b.i0 + i + 1] * s) / 255;
      const sauce = clamp(at(FL.sauce) * 0.75 + 0.125 + cSauce + own);
      const brown = clamp((at(FL.brown) * 0.7 + ch * 0.3 + cBrown + ownB) * o.charK);
      const dist = Math.hypot(x, y),
        occ = n > 1 ? 1 - ss(rad * 1.5, rad * 6, dist) * (w ? 1 : 0.4) : 0;
      const col = [brown, occ, 0];
      for (const sd of [-1, 1])
        G.vert(
          x,
          y,
          ext,
          f0 + i,
          sd,
          r,
          (xb - xa) / (2 * h),
          f0 + i + 1,
          d + ext,
          (yb - ya) / (2 * h),
          s,
          0,
          col,
          ch,
          e,
          sd,
          seed,
          sauce,
        );
    }
    for (let j = 0; j < rows.length - 1; j++) {
      const a = v0 + j * 2;
      G.quad(a, a + 1, a + 3, a + 2);
    }
  }
  return n;
}

function hosts(F, count, R, o, K) {
  const N = F.N,
    C = N * 3,
    P = F.P;
  const pk = 0;
  const rest = [Math.min(F.F - 1, 12), F.F - 1];
  const cell = 0.02,
    key = (x, z) => (Math.floor(x / cell) + 2000) * 5000 + Math.floor(z / cell) + 2000;
  const tops = rest.map((f) => {
    const M = new Map();
    for (let i = 0; i < N; i++) {
      const q = f * C + i * 3,
        k = key(P[q], P[q + 2]);
      M.set(k, Math.max(M.get(k) ?? -1e9, P[q + 1]));
    }
    return M;
  });
  const c3 = 0.04,
    k3 = (x, y, z) =>
      ((Math.floor(x / c3) + 1000) * 3000 + Math.floor(y / c3) + 1000) * 3000 + Math.floor(z / c3) + 1000;
  const D = new Map();
  for (let i = 0; i < N; i++) {
    const q = pk * C + i * 3,
      k = k3(P[q], P[q + 1], P[q + 2]);
    D.set(k, (D.get(k) || 0) + 1);
  }
  const [ox, oz] = DEPTH_AXIS;
  const pc = F.centre(pk / F.fps),
    dep = (q) => (P[q] - pc[0]) * ox + (P[q + 2] - pc[2]) * oz,
    k2 = (q) =>
      (Math.floor(((P[q] - pc[0]) * -oz + (P[q + 2] - pc[2]) * ox) / 0.03) + 500) * 1000 +
      Math.floor((P[q + 1] - pc[1]) / 0.03) +
      500;
  const cols = new Map();
  for (let i = 0; i < N; i++) {
    const q = pk * C + i * 3,
      k = k2(q);
    let a = cols.get(k);
    if (!a) cols.set(k, (a = []));
    a.push(dep(q));
  }
  const face = new Map();
  for (const [k, a] of cols) {
    a.sort((x, y) => x - y);
    face.set(k, a[Math.floor(a.length * 0.85)]);
  }
  const cand = [];
  for (const b of F.bodies) {
    if (b.kind !== 0 || b.n < 14 || (F.tails && F.tails.has(b.i0))) continue;
    for (let i = 3; i < b.n - 9; i += 7) {
      const n = b.i0 + i + 2;
      let sc = R() * 0.8;
      rest.forEach((f, r) => {
        const q = f * C + n * 3;
        const dep = tops[r].get(key(P[q], P[q + 2])) - P[q + 1];
        sc += (1 - clamp(dep / 0.03)) * 0.6;
      });
      const q = pk * C + n * 3,
        dn = D.get(k3(P[q], P[q + 1], P[q + 2])) || 0;
      if (dn < 25) continue;
      sc += clamp(dn / 120) * 0.5;
      sc += (1 - clamp(Math.abs(face.get(k2(q)) - 0.01 - dep(q)) / 0.06)) * o.front;
      cand.push({ b, i, sc, p: [P[q], P[q + 1], P[q + 2]] });
    }
  }
  cand.sort((a, b) => b.sc - a.sc);
  const out = [],
    used = new Map();
  for (const c of cand) {
    if (out.length >= count) break;
    if ((used.get(c.b) || 0) >= 2) continue;
    if (out.some((o) => Math.hypot(o.p[0] - c.p[0], o.p[1] - c.p[1], o.p[2] - c.p[2]) < 0.035)) continue;
    used.set(c.b, (used.get(c.b) || 0) + 1);
    out.push(c);
  }
  return out;
}

export function buildGeo(K, opt = {}, k = 1) {
  const o = { ...GEO, ...opt },
    F = K.food,
    O = K.O,
    base = K.f0;
  const G = new Geo(1 << 17),
    FL = fields(F);
  let strands = 0;
  const vo = (scale) => ({
    thick: O.thick,
    veg: O.veg,
    col: O.col,
    lod: o.vegLod,
    geo: { ...(O.geo || {}), fsurf: { ...(O.geo?.fsurf || {}), scale, slices: o.slices } },
  });
  const V0 = vo(o.veg);
  const pick = (R) => {
    const t = o.mix.reduce((a, b) => a + b, 0);
    let x = R() * t;
    for (let i = 0; i < 7; i++) {
      x -= o.mix[i];
      if (x <= 0) return i + 1;
    }
    return 2;
  };
  const R = rng(4242);
  for (const b of F.bodies) {
    if (b.kind === 0 && b.rails === 1 && b.n >= 2) {
      strands += clump(G, F, b, base, o, FL);
      continue;
    }
    if (b.kind === 6 && R() < o.swap) {
      const kind = [2, 2, 5, 2][R.i(4)];
      fsurfGeo(G, F, { ...b, kind, rad: 0.0036, wid: kind === 5 ? 0.01 : b.wid }, base, V0);
      continue;
    }
    if (b.kind === 7) R();
    fsurfGeo(G, F, b, base, V0);
  }
  let extra = 0;
  if (o.extra > 0)
    for (const h of hosts(F, Math.round(o.extra * Math.min(1, k)), R, o, K)) {
      const kind = pick(R),
        seg = h.b.len / (h.b.n - 1);
      const L = {
        1: 0.055,
        2: R.r(0.05, 0.065),
        3: 0.045,
        4: R.r(0.055, 0.07),
        5: R.r(0.055, 0.07),
        6: 0.05,
        7: 0.045,
      }[kind];
      const n = Math.min(h.b.n - h.i, Math.max(4, Math.round(L / seg) + 1));
      const bb = {
        i0: h.b.i0 + h.i,
        n,
        kind,
        rails: 1,
        seed: R(),
        len: (n - 1) * seg,
        wid: 0.0036,
        rad: kind === 1 ? 0.0024 : kind === 6 ? 0.0031 : 0.0037,
      };
      const v0 = G.nv;
      fsurfGeo(G, F, bb, base, vo(o.veg * ({ 2: 0.95, 3: 0.75, 4: 1.1, 5: 0.9 }[kind] || 1)));
      extra++;
      const a = R() * TAU,
        d = o.rad * 3.5,
        ox = Math.cos(a) * d,
        oy = Math.sin(a) * d;
      for (let v = v0; v < G.nv; v++) {
        const q = v * 20;
        G.v[q] += ox;
        G.v[q + 1] += oy;
      }
    }
  return { ...G.data(), strands, extra };
}
