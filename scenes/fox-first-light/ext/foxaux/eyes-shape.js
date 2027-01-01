import { clamp, ss, mix, gs, noise } from './v3.js';

export function arch(s, pk, e0, e1) {
  s = clamp(s);
  const t = Math.pow(s, Math.log(0.5) / Math.log(pk));
  const e = mix(e0, e1, ss(0.25, 0.75, t));
  return Math.pow(Math.max(0, Math.sin(Math.PI * t)), e);
}

export const NP = 48;

export function makeOutline(o) {
  const hw = o.L / 2,
    T = new Float64Array(NP + 1),
    B = new Float64Array(NP + 1),
    M = new Float64Array(NP + 1);
  let raw = [];
  for (let i = 0; i <= NP; i++) {
    const s = i / NP;
    const sn = Math.pow(s, 1 + 1.5 * o.notch);
    const up = arch(sn, o.peakU, o.fullU, o.taperU);
    const dn = arch(sn, o.peakL, o.fullL, o.taperL);
    raw.push([up, dn]);
  }
  let mu = 0,
    md = 0;
  for (const [a, b] of raw) {
    mu = Math.max(mu, a);
    md = Math.max(md, b);
  }
  let mh = 0;
  for (const [a, b] of raw) mh = Math.max(mh, (o.share * a) / mu + ((1 - o.share) * b) / md);
  for (let i = 0; i <= NP; i++) {
    const s = i / NP;
    M[i] = -o.sag * o.H * Math.sin(Math.PI * s) * (1 - s);
    T[i] = M[i] + (o.H * o.share * raw[i][0]) / mu / mh;
    B[i] = M[i] - (o.H * (1 - o.share) * raw[i][1]) / md / mh;
  }
  const at = (A, u) => {
    const f = clamp((u + 1) / 2) * NP,
      i = Math.min(NP - 1, f | 0);
    return A[i] + (A[i + 1] - A[i]) * (f - i);
  };
  const top = (u) => at(T, u),
    bot = (u) => at(B, u),
    mid = (u) => at(M, u);
  const xOf = (u) => o.xc + u * hw,
    uOf = (x) => (x - o.xc) / hw;
  const poly = [];
  for (let i = NP; i >= 0; i--) poly.push([xOf((2 * i) / NP - 1), T[i], (2 * i) / NP - 1, 1]);
  for (let i = 1; i < NP; i++) poly.push([xOf((2 * i) / NP - 1), B[i], (2 * i) / NP - 1, 0]);
  const n = poly.length;
  const SG = new Float64Array(4 * n),
    IL = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = poly[i],
      q = poly[(i + 1) % n];
    SG.set([p[0], p[1], q[0] - p[0], q[1] - p[1]], 4 * i);
    IL[i] = 1 / (SG[4 * i + 2] ** 2 + SG[4 * i + 3] ** 2 + 1e-18);
  }
  function near(x, y, out = {}) {
    let best = 1e9,
      bi = 0,
      bt = 0;
    for (let i = 0; i < n; i++) {
      const px = SG[4 * i],
        py = SG[4 * i + 1],
        ex = SG[4 * i + 2],
        ey = SG[4 * i + 3];
      let t = ((x - px) * ex + (y - py) * ey) * IL[i];
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = x - px - ex * t,
        dy = y - py - ey * t,
        d = dx * dx + dy * dy;
      if (d < best) {
        best = d;
        bi = i;
        bt = t;
      }
    }
    const p = poly[bi],
      q = poly[(bi + 1) % n];
    const cx = p[0] + (q[0] - p[0]) * bt,
      cy = p[1] + (q[1] - p[1]) * bt,
      u = uOf(x);
    const inside = Math.abs(u) < 1 && y < top(u) && y > bot(u);
    const d = Math.sqrt(best);
    out.d = inside ? -d : d;
    out.cx = cx;
    out.cy = cy;
    out.u = u;
    out.cu = mix(p[2], q[2], bt);
    const uc = clamp(u, -1, 1),
      m = (top(uc) + bot(uc)) / 2;
    out.up = Math.abs(u) < 1 ? (y >= m ? 1 : 0) : ss(-0.12 * o.L, 0.12 * o.L, y - m);
    if (d > 1e-9) {
      out.nx = ((x - cx) / d) * (inside ? -1 : 1);
      out.ny = ((y - cy) / d) * (inside ? -1 : 1);
    } else {
      out.nx = 0;
      out.ny = y >= m ? 1 : -1;
    }
    return out;
  }
  let tMax = 0,
    bMax = 0;
  for (let i = 0; i <= NP; i++) {
    tMax = Math.max(tMax, T[i]);
    bMax = Math.max(bMax, -B[i]);
  }
  return { ...o, hw, T, B, M, top, bot, mid, xOf, uOf, poly, near, tMax, bMax };
}

export function rimWidth(O, u, up) {
  const k = O.liner * O.L,
    nz = noise(u * 2.6 + 3.1, up * 5.7 + O.seed, 1.3) + 0.6 * noise(u * 7.1, up * 3 + O.seed, 7.7);
  const inner = ss(-0.3, -1, u),
    outer = ss(0.4, 1, u);
  const wu = O.rimU * (1 + 0.3 * inner + 0.15 * outer) * (1 - 0.3 * gs(u, -0.1, 0.3));
  const wl = O.rimL * (1 + 1.0 * inner + 0.2 * outer) * (1 - 0.4 * gs(u, 0.15, 0.35));
  return Math.max(0.00025, k * mix(wl, wu, up) * clamp(1 + 0.4 * nz, 0.55, 1.5));
}

function strokeOf(P) {
  const L = [];
  let acc = 0;
  for (let i = 0; i < P.length - 1; i++) {
    const l = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
    L.push(l);
    acc += l;
  }
  const out = [0, 0, 0, 0];
  return (x, y) => stroke(P, L, acc, x, y, out);
}
function stroke(P, L, acc, x, y, out) {
  let best = 1e9,
    bt = 0,
    bs = 0,
    bi = 0,
    run = 0;
  for (let i = 0; i < P.length - 1; i++) {
    const [ax, ay] = P[i],
      ex = P[i + 1][0] - ax,
      ey = P[i + 1][1] - ay,
      l2 = L[i] * L[i] + 1e-18;
    const t = clamp(((x - ax) * ex + (y - ay) * ey) / l2),
      dx = x - ax - ex * t,
      dy = y - ay - ey * t,
      d = dx * dx + dy * dy;
    if (d < best) {
      best = d;
      bi = i;
      bt = (run + t * L[i]) / acc;
      bs = ex * dy - ey * dx >= 0 ? 1 : -1;
    }
    run += L[i];
  }
  const l = L[bi] || 1;
  out[0] = bt;
  out[1] = bs * Math.sqrt(best);
  out[2] = (P[bi + 1][0] - P[bi][0]) / l;
  out[3] = (P[bi + 1][1] - P[bi][1]) / l;
  return out;
}

export function makeMarks(O, wing, tear) {
  const L = O.L,
    tmp = {};
  const curveOf = (x0, y0, dir, len, bend) => {
    const P = [];
    let x = x0,
      y = y0,
      a = dir;
    for (let i = 0; i <= 8; i++) {
      P.push([x, y]);
      x += (Math.cos(a) * len) / 8;
      y += (Math.sin(a) * len) / 8;
      a += bend / 8;
    }
    return P;
  };
  const a0 = Math.atan2(-O.top(0.5), O.xOf(1) - O.xOf(0.5)),
    wd = mix(a0, wing.dir, 0.65);
  const W = curveOf(O.xOf(0.8), O.top(0.8) * 0.7, wd, wing.len * L + 0.1 * L, wing.bend + (wing.dir - wd));
  const D = curveOf(O.xOf(-0.9), O.bot(-0.9), tear.dir, tear.len * L + 0.05 * L, tear.bend);
  const sW = strokeOf(W),
    sD = strokeOf(D);
  const reach = Math.max(wing.len, tear.len) * L + 0.4 * L;
  const box = (P) => [
    Math.min(...P.map((p) => p[0])) - 0.25 * L,
    Math.max(...P.map((p) => p[0])) + 0.25 * L,
    Math.min(...P.map((p) => p[1])) - 0.25 * L,
    Math.max(...P.map((p) => p[1])) + 0.25 * L,
  ];
  const bw = box(W),
    bd = box(D),
    inb = (b, x, y) => x > b[0] && x < b[1] && y > b[2] && y < b[3];
  function marks(x, y, jit = 0) {
    const n = O.near(x, y, tmp);
    const d = n.d,
      w = rimWidth(O, n.cu, n.up);
    const nz = noise((x / L) * 6 + jit, (y / L) * 11, O.seed) * 0.6 + 0.5 * jit;
    let rim = d > 0.35 * L ? 0 : 1 - ss(w * 0.8, w * clamp(1.6 + 0.9 * nz, 1.05, 2.6) + 0.0005, d);
    rim *= mix(0.8, 1, n.up);
    let wg = 0,
      tr = 0,
      wx = 0,
      wy = 0,
      wn = 0;
    if (wing.len > 0 && inb(bw, x, y)) {
      const [t, s, dx, dy] = sW(x, y);
      const hw = L * mix(0.075, 0.04, t) * (wing.w ?? 1) * O.liner * clamp(1 + 0.25 * nz, 0.7, 1.3);
      wg = (1 - ss(hw * 0.5, hw * 1.5, Math.abs(s))) * (1 - ss(0.5, 1, t)) * wing.k;
      wn = (1 - ss(hw, hw * 2.6, Math.abs(s))) * (1 - ss(0.6, 1, t));
      wx = dx;
      wy = dy;
    }
    if (tear.len > 0 && inb(bd, x, y)) {
      const [t, s] = sD(x, y);
      const hw = L * mix(0.1, 0.12, t) * (tear.w ?? 1) * O.liner * clamp(1 + 0.35 * nz, 0.6, 1.4);
      tr = (1 - ss(hw * 0.25, hw * 1.5, Math.abs(s))) * (1 - ss(0.1, 1, t)) * tear.k;
    }
    return { rim, wing: wg, tear: tr, k: clamp(Math.max(rim, wg, tr)), n, wx, wy, wn };
  }
  return { marks, W, D, reach };
}
