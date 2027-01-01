import { lodWater } from './water.js';
export const water = lodWater;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
function rng(seed) {
  let s = Math.imul(seed, 2654435761) >>> 0 || 1;
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.r = (a, b) => a + (b - a) * f();
  f.s = () => f() * 2 - 1;
  f.sg = () => (f() < 0.5 ? -1 : 1);
  return f;
}

const line = (pts) => (x) => {
  let i = 0;
  while (i < pts.length - 2 && x > pts[i + 1][0]) i++;
  const a = pts[i],
    b = pts[i + 1];
  return a[1] + (b[1] - a[1]) * cl((x - a[0]) / (b[0] - a[0]));
};
const kinked = (R, half, n, amp) =>
  line(
    Array.from({ length: n + 1 }, (_, i) => [
      -half * 1.2 + (2.4 * half * (i + (i && i < n ? R.s() * 0.3 : 0))) / n,
      R.s() * amp,
    ]),
  );

function splits(R, half, n) {
  const w = Array.from({ length: n }, () => R.r(0.6, 1.5)),
    tot = w.reduce((a, b) => a + b);
  const out = [-half];
  let x = -half;
  for (const q of w) {
    x += (q / tot) * 2 * half;
    out.push(x);
  }
  return out;
}

export const CAMS = [
  [92, 36, -209],
  [-105, 24, 129],
  [-78, 26, 150],
];
export const TEX = 0.2;
const HAND = [1, -1, -1];

export const SITES = [
  {
    name: 'step on the left end of the high cliff',
    kind: 'step',
    cam: 0,
    o: [80, 20.5, -27],
    a: 12,
    b: 9,
    d: 1.1,
    z: 14,
    out: -1,
    seed: 3,
    brk: -1.0,
    ease: 1,
  },
  {
    name: 'long ledge under the left crest',
    kind: 'ledge',
    cam: 0,
    o: [73.5, 15, -38],
    a: 7.5,
    b: 6.5,
    d: 1.9,
    z: 7,
    tilt: -0.1,
    seed: 5,
    end: 1,
  },
  {
    name: 'deep cleft beside the pale buttress',
    kind: 'cleft',
    cam: 0,
    o: [60, 13, -42],
    a: 6.5,
    b: 8.5,
    d: 2.0,
    z: 8,
    w: 2.0,
    lean: 0.1,
    seed: 7,
  },
  {
    name: 'ledge across the forward nose',
    kind: 'ledge',
    cam: 0,
    o: [54, 11, -51],
    a: 6.5,
    b: 5.5,
    d: 1.7,
    z: 6,
    tilt: 0.12,
    seed: 11,
    end: 1,
    bold: 1,
  },
  {
    name: 'lower ledge under the left crest',
    kind: 'ledge',
    cam: 0,
    o: [70, 9, -42],
    a: 7,
    b: 4.5,
    d: 1.6,
    z: 6,
    tilt: 0.08,
    seed: 13,
    end: -1,
    bold: 1,
  },
  {
    name: 'step on the lower right shoulder',
    kind: 'step',
    cam: 2,
    o: [76, 12.5, 9],
    a: 13,
    b: 8,
    d: 2.1,
    z: 12,
    out: 1,
    seed: 21,
    brk: -0.5,
    push: 0.85,
  },
  {
    name: 'long ledge across the cove wall',
    kind: 'ledge',
    cam: 2,
    o: [62.5, 12.5, 3],
    a: 9,
    b: 6.5,
    d: 2.0,
    z: 8,
    tilt: 0.1,
    seed: 23,
    end: -1,
  },
  {
    name: 'step on the upper right shoulder',
    kind: 'step',
    cam: 2,
    o: [71, 23, -6],
    a: 10,
    b: 7,
    d: 1.6,
    z: 10,
    out: 1,
    seed: 25,
    brk: -0.5,
    hold: 0.65,
  },
  {
    name: 'cleft in the upper cove wall',
    kind: 'cleft',
    cam: 2,
    o: [57, 15, -3],
    a: 5.5,
    b: 7.5,
    d: 2.0,
    z: 8,
    w: 1.9,
    lean: -0.1,
    seed: 27,
    bold: 1,
  },
];

function ledge(S, R, A, B, d, hand) {
  const ln = kinked(R, A, 3, 0.7),
    fine = kinked(R, A, 14, 0.15),
    rag = kinked(R, A, 7, 1),
    tilt = S.tilt || 0,
    end = S.end || 1;
  const nseg = 3,
    sp = splits(R, A, nseg),
    T0 = 1.2 + d * 0.4;
  const offs = [-0.7, 0.9, -0.2],
    tilts = [0.1, -0.09, 0.12],
    depth = [0.85, 1.0, 0.95],
    sg0 = R.sg();
  const segs = Array.from({ length: nseg }, (_, i) => ({
    dy: offs[i] * sg0 * R.r(0.8, 1.2),
    sl: tilts[i] * sg0,
    up: depth[i] * R.r(0.85, 1.0),
    dn: depth[i],
    ru: R.r(0.55, 0.9) * B,
    rd: R.r(0.55, 0.85) * B,
    tx: hand * R.r(0.12, 0.2) * (i === 1 ? 0.6 : -1),
    T: T0 * R.r(0.9, 1.3),
    lean: R.sg() * R.r(0.1, 0.28),
    lit: R.r(0.85, 1.15),
    chip: R.sg(),
    cs: R.r(0.6, 1.1),
    rk: R.r(2.0, 3.2),
  }));
  const prof = (x, y, i, r) => {
    const G = segs[i],
      xm = x - (sp[i] + sp[i + 1]) / 2,
      hw = (sp[i + 1] - sp[i]) / 2;
    const chip = Math.max(0, xm * G.chip - (hw - G.cs * 1.4)) * 0.8;
    const run = cl((A * 0.95 + x * end) / (A * 0.8));
    const dy = y - ln(x) - fine(x) - tilt * x - G.dy - G.sl * xm + chip + B * 0.15;
    const ru = G.ru * (0.5 + 0.5 * run) * (1 + 0.25 * rag(x)),
      rd = G.rd * (0.7 + 0.3 * run) * (1 - 0.15 * rag(x + 1.3));
    const fu = cl(1 - Math.max(0, dy - G.T) / ru),
      fd = cl(1 - Math.max(0, -dy) / rd);
    const T = G.T * (0.75 + 0.25 * run);
    const hu = -G.up * Math.min(1, fu * 1.9) * (0.6 + 0.4 * run) + G.tx * 0.5 * xm * fu,
      hd = G.dn * 0.9 * Math.min(1, fd * 1.8) + G.tx * xm * fd;
    r.h = d * mix(hd, hu, cl(dy / T));
    r.t = cl((dy + 0.1) / 0.25) * cl((T + 0.1 - dy) / 0.35) * (1 - 0.3 * cl(dy / T)) * G.lit;
    const back =
      ss(T * 0.85, T + 0.2, dy) *
      (1 - ss(T + 0.4, T + G.rk * (0.5 + 0.5 * run) * (1 + 0.3 * rag(x)), dy)) *
      cl(run * 1.6);
    const under = ss(rd * 0.5, rd * 0.75, -dy) * (1 - ss(rd * 0.85, rd * 1.25, -dy));
    r.k = Math.max(back * 0.85, under * 0.6 * run);
  };
  const q = { h: 0, t: 0, k: 0 },
    cj = 1 + ((R() * 2) | 0);
  return (x, y, r) => {
    const xs = x * end,
      e = Math.min(cl((A * 0.97 - xs + y * 0.3) / 1.3), cl((A * 0.97 + xs + rag(y * 1.5) * 0.8) / (A * 0.45)));
    if (e <= 0) return;
    let i = 0;
    while (i < nseg - 1 && x > sp[i + 1] + segs[i].lean * y) i++;
    prof(x, y, i, r);
    for (let j = 1; j < nseg; j++) {
      const c = x - (sp[j] + segs[j - 1].lean * y);
      if (Math.abs(c) < 0.3) {
        const t = cl(c / 0.6 + 0.5);
        prof(x, y, j - 1, r);
        prof(x, y, j, q);
        r.h = mix(r.h, q.h, t);
        r.t = mix(r.t, q.t, t);
        r.k = mix(r.k, q.k, t);
      }
      const run = cl(1 - Math.abs(y - ln(x) - tilt * x - 1) / (B * 0.85)),
        g = cl((1 - Math.abs(c) / ((j === cj ? 0.8 : 0.45) * (0.2 + 0.8 * run))) * 1.7) * cl(run * 2);
      if (g > 0) {
        r.h = mix(r.h, Math.min(r.h, -d * 0.9), g * (j === cj ? 1 : 0.6));
        r.k = Math.max(r.k, g);
        r.t *= 1 - g;
      }
    }
    r.h *= e;
    r.t *= cl(e * 1.5);
    r.k *= cl(e * 1.5);
  };
}

function cleft(S, R, A, B, d, hand) {
  const wid = kinked(R, B, 6, 0.25),
    w = S.w || 1.8,
    lean = S.lean || 0,
    cap = kinked(R, A, 3, 0.4);
  const sg = -hand,
    brk = -B * R.r(0.2, 0.35),
    ky = B * 0.12;
  const path = line([
    [-B * 1.2, -0.6],
    [-B * 0.5, -0.5],
    [ky - 1.5, -0.6],
    [ky - 0.2, 0.6],
    [B * 1.2, 0.9],
  ]);
  return (x, y, r) => {
    const q = y / B;
    const tp = q > 0.1 ? cl((0.95 - q) / 0.85) : cl((q + 0.95) / 1.05),
      env = Math.pow(tp, 0.65);
    const dx = (x - path(y) * sg - lean * y) * sg,
      hw = (w / 2) * 1.1 * (0.15 + 0.85 * env) * (1 + wid(y)) * (dx > 0 ? 1.15 : 0.85);
    const g = cl((1 - Math.abs(dx) / hw) * 1.5) * cl(tp * 3);
    const top = B * 0.35 + cap(x) - dx * 0.35,
      T = 1.6,
      side = cl((A * 0.97 - x * sg) / (A * 0.5)),
      bot = cl((y + B * 0.95) / (B * 0.45));
    const pr = cl((top - y) / T) * (dx > 0 ? 1 : 0);
    const lean2 = 0.3 + 0.7 * cl(dx / (A * 0.55));
    const low = cl((brk + dx * 0.25 - y) / 0.8);
    const proud = d * lean2 * (0.85 + 0.15 * low) * side * bot * pr;
    const oside = cl((A * 0.97 + x * sg) / (A * 0.6)) * cl(tp * 2) * (dx < 0 ? 1 : 0);
    const back = -d * 0.45 * oside * cl(1 + dx / (A * 0.8));
    r.h = mix(proud + back, -d * (0.4 + 0.6 * env), g);
    r.t =
      Math.max(
        0.3 * side * bot * pr * (1 - cl(dx / (A * 0.6))),
        side * ss(-0.15, 0.25, top - y) * (1 - ss(T * 0.6, T + 0.2, top - y)),
        0.6 * side * bot * ss(-0.1, 0.2, brk + dx * 0.25 - y) * (1 - ss(0.5, 1.0, brk + dx * 0.25 - y)),
      ) * cl((dx - hw * 0.6) / 0.4);
    r.k = Math.max(cl(g * 1.3), 0.2 * oside * cl(1 - (-dx - hw) / 1.5));
  };
}

function step(S, R, A, B, d, hand, sil) {
  const two = S.two && S.boldOn,
    out = S.out,
    y0 = (S.brk || 0) + (two ? 2 : 0),
    s0 = sil(y0),
    ln = kinked(R, A, 6, 0.35),
    jag = kinked(R, B, 6, 0.25);
  const lo = B * 0.85,
    hi = B * 0.95;
  const tgt = (y) => {
    const s = sil(y),
      dy = y - y0;
    if (dy < 0) {
      const cham = cl(1 - -dy / (d * 0.5)) * d * 0.3;
      const want = Math.max(s + d * (S.push || 0.75), s0 + d * 0.95 + 0.12 * -dy) - cham + jag(y) * d * 0.5;
      const v = cl(want - s, 0, d) * (1 - ss(lo * (S.hold || 0.5), lo, -dy));
      if (!two) return v;
      const e2 = -dy - 4.5;
      if (e2 < 0) return mix(v, -d * 0.9, cl((e2 + 2.6) / 0.8));
      return mix(-d * 0.9, d * (1 - ss(2.5, 5, e2)), cl(e2 / 0.8));
    }
    const want = Math.min(s - d * (S.push || 0.6), s0 - d * 0.8 - 0.18 * dy) + jag(y) * d * 0.5;
    return cl(want - s, -d, 0) * (1 - ss(hi * 0.7, hi * 1.3, dy));
  };
  return (x, y, r) => {
    const xo = x * out,
      inward = sil(y) - xo,
      dy = y - y0 - ln(x) - Math.max(0, inward) * 0.14;
    const ease = S.ease ? 1.8 : 1;
    const reach = 1 - ss(0.5, (7 + d * 1.5) * (S.ease ? 1.3 : 1), inward);
    const T = (0.5 + d * 0.3 + Math.max(0, inward) * 0.5) * ease;
    const a = tgt(Math.min(y, y0 - 0.01)),
      b = tgt(Math.max(y, y0 + 0.01));
    r.h = mix(a, b, cl(dy / T + 0.5)) * reach;
    const near = 1 - ss(3, 8, inward);
    r.t = ss(-0.7, -0.1, dy) * (1 - ss(0.7, 1.4, dy)) * near * (S.ease ? 0.5 : 1);
    const e2 = -dy - 4.5;
    if (two) r.t = Math.max(r.t, ss(0, 0.5, e2) * (1 - ss(1.1, 1.8, e2)) * near);
    r.k =
      Math.max(
        two ? 0.8 * ss(-2.4, -1.8, e2) * (1 - ss(-0.2, 0.3, e2)) * near : 0,
        ss(1.0, 1.6, dy) * (1 - ss(2.0, 4.5, dy)) * 0.8,
        0.5 * ss(lo * 0.5, lo * 0.7, -dy) * (1 - ss(lo * 0.8, lo, -dy)),
      ) * near;
  };
}

function top(S, R, A, B, d, hand, crest) {
  const f = S.flip || 1,
    c1 = A * 0.12,
    c0 = crest(-f * A * 0.35),
    fine = kinked(R, A, 10, 0.2);
  const tgt = (x) => {
    const xs = x * f,
      c = crest(x);
    const blk = cl((xs + A * 0.8) / 1.3) * cl((c1 - 1.2 - xs) / 1.0);
    const up = cl(Math.max(c0 + d * 0.95 + 0.15 * (xs + A * 0.35), c + d * 0.5) - c, 0, d) * blk;
    const nt = cl(1 - (Math.abs(xs - c1) - 0.3) / 1.4);
    const two = cl((xs - c1 - 1.3) / 0.8) * cl((A * 0.75 - xs) / 1.0);
    return up - d * 0.85 * nt + d * 0.35 * two + fine(x) * blk;
  };
  return (x, y, r) => {
    const xs = x * f,
      c = crest(x),
      below = c - y,
      p = tgt(x);
    const fall = 1 - ss(1.0, 5.5, below);
    r.h = p * fall;
    r.k = 0.75 * cl(1.2 - Math.abs(xs - c1) / 1.1) * (1 - ss(1.5, 4.5, below));
    r.t = cl((p / d) * 2.0) * (1 - ss(1.2, 2.8, below));
  };
}
const CARVE = { ledge, cleft, step, top };

function survey(M, o, u, n, a, b, zr, kind, out) {
  const { P, nw } = M,
    len = kind === 'step' ? b : a,
    N = 48,
    E = new Float32Array(N).fill(-1e9);
  let nx = 0,
    nz = 0;
  for (let w = 0; w < nw; w++) {
    const rx = P[w * 3] - o[0],
      ry = P[w * 3 + 1] - o[1],
      rz = P[w * 3 + 2] - o[2];
    const px = rx * u[0] + rz * u[2],
      pz = rx * n[0] + rz * n[2];
    if (Math.abs(px) >= a || Math.abs(ry) >= b || Math.abs(pz) >= zr * 0.8) continue;
    if (kind === 'step' || kind === 'top') {
      const s = kind === 'step' ? ry : px,
        v = kind === 'step' ? px * out : ry,
        i = cl((((s + len) / (2 * len)) * N) | 0, 0, N - 1);
      if (v > E[i]) E[i] = v;
    } else if (Math.abs(pz) < zr * 0.6) {
      const f = M.N[w * 3] * n[0] + M.N[w * 3 + 2] * n[2];
      if (f > 0.2) {
        nx += M.N[w * 3];
        nz += M.N[w * 3 + 2];
      }
    }
  }
  if (kind !== 'step' && kind !== 'top') return { wall: Math.hypot(nx, nz) > 1 ? nrm([nx, 0, nz]) : n };
  let first = E.findIndex((v) => v > -1e8);
  if (first < 0) return { at: () => 0 };
  for (let i = 0; i < N; i++) if (E[i] < -1e8) E[i] = i < first ? E[first] : E[i - 1];
  for (let it = 0; it < 3; it++) {
    const c = E.slice();
    for (let i = 1; i < N - 1; i++) E[i] = (c[i - 1] + 2 * c[i] + c[i + 1]) / 4;
  }
  return {
    at: (s) => {
      const f = cl(((s + len) / (2 * len)) * N - 0.5, 0, N - 1.001),
        i = f | 0;
      return mix(E[i], E[i + 1], f - i);
    },
  };
}

export function layout(M, { bold = false, sites = SITES, gain = 1 } = {}) {
  const D = (bold ? 1.5 : 1) * gain,
    Z = bold ? 1.18 : 1,
    lim = bold ? 3.2 : 2.2,
    out = [];
  for (const S of sites) {
    if (S.bold && !bold) continue;
    const cam = CAMS[S.cam],
      toC = nrm(sub(cam, S.o));
    const n = nrm([toC[0], 0, toC[2]]),
      u = nrm(cross([0, 1, 0], n)),
      v = [0, 1, 0];
    const edgeK = S.kind === 'step' || S.kind === 'top';
    const a = S.a * (edgeK ? 1 : Z),
      b = S.b * (edgeK ? 1 : Z),
      d = S.d * (edgeK && bold ? (S.ease ? 1.2 : 1.4) * gain : D),
      R = rng(S.seed),
      hand = HAND[S.cam];
    const sv = survey(M, S.o, u, n, a, b, S.z, S.kind, S.out);
    const f = CARVE[S.kind]({ ...S, boldOn: bold, w: (S.w || 1.8) * (bold ? 1.25 : 1) }, R, a, b, d, hand, sv.at);
    const W = Math.ceil((2 * a) / TEX) + 1,
      H = Math.ceil((2 * b) / TEX) + 1,
      N = W * H;
    const h = new Float32Array(N),
      t = new Float32Array(N),
      k = new Float32Array(N),
      gx = new Float32Array(N),
      gy = new Float32Array(N);
    const r = { h: 0, t: 0, k: 0 };
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const x = i * TEX - a,
          y = j * TEX - b,
          q = j * W + i;
        r.h = r.t = r.k = 0;
        f(x, y, r);
        const edge =
          S.kind === 'top'
            ? cl((a - Math.abs(x)) / 0.8) * cl((y + b) / 1.5)
            : S.kind === 'step'
              ? cl((y + b) / 0.8) * cl((x * S.out + a) / 1.5)
              : cl(Math.min(a - Math.abs(x), b - Math.abs(y)) / 0.8);
        h[q] = cl(r.h * edge, -lim, lim);
        t[q] = cl(r.t * edge);
        k[q] = cl(r.k * edge);
      }
    const at = (i, j) => h[cl(j, 0, H - 1) * W + cl(i, 0, W - 1)];
    if (!edgeK) {
      const lx = hand * 0.8,
        ly = 0.6,
        rise = 0.55;
      for (let j = 0; j < H; j++)
        for (let i = 0; i < W; i++) {
          const q = j * W + i;
          let occ = 0;
          for (let s = 0.3; s < 4; s *= 1.45) {
            const hs = at(Math.round(i + (lx * s) / TEX), Math.round(j + (ly * s) / TEX));
            occ = Math.max(occ, cl((hs - h[q] - s * rise) / (0.15 + s * 0.12)));
          }
          k[q] = Math.max(k[q], occ * (S.kind === 'cleft' ? 0.4 : 0.65));
        }
      for (let j = 0; j < H; j++)
        for (let i = 0; i < W; i++) {
          const q = j * W + i;
          gx[q] = (at(i + 1, j) - at(i - 1, j)) / (2 * TEX);
          gy[q] = (at(i, j + 1) - at(i, j - 1)) / (2 * TEX);
        }
    } else if (S.kind === 'step') {
      for (let j = 0; j < H; j++)
        for (let i = 0; i < W; i++) {
          const q = j * W + i;
          gy[q] = -1.2 * t[q];
        }
    } else for (let q = 0; q < N; q++) gy[q] = -1.6 * t[q];
    const dir = S.kind === 'step' ? u.map((c) => c * S.out) : S.kind === 'top' ? [0, 1, 0] : nrm(add(n, sv.wall, 0.6));
    const fp = (Math.hypot(...sub(cam, S.o)) * 0.64) / 1080;
    out.push({
      kind: S.kind,
      o: S.o,
      u,
      v,
      n,
      dir,
      hw: a,
      hh: b,
      zr: S.z,
      W,
      H,
      d,
      h,
      t,
      k,
      gx,
      gy,
      edge: edgeK ? (S.ease ? 0.6 : 1) : 0,
      cam: S.cam,
      fp,
      w: (S.w || 0) * (bold ? 1.25 : 1),
      name: S.name,
      ext: extent(h, W, H, d),
    });
  }
  return out;
}

function extent(h, W, H, d) {
  let i0 = W,
    i1 = 0,
    j0 = H,
    j1 = 0,
    lo = 0,
    hi = 0;
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const v = h[j * W + i];
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
      if (Math.abs(v) > d * 0.25) {
        i0 = Math.min(i0, i);
        i1 = Math.max(i1, i);
        j0 = Math.min(j0, j);
        j1 = Math.max(j1, j);
      }
    }
  return [(i1 - i0) * TEX, (j1 - j0) * TEX, hi, -lo];
}
export function bil(a, w, h, x, y) {
  x = cl(x, 0, w - 1.001);
  y = cl(y, 0, h - 1.001);
  const i = x | 0,
    j = y | 0,
    fx = x - i,
    fy = y - j,
    k = j * w + i;
  return mix(mix(a[k], a[k + 1], fx), mix(a[k + w], a[k + w + 1], fx), fy);
}

export function loc(s, x, y, z, turf, o) {
  const rx = x - s.o[0],
    ry = y - s.o[1],
    rz = z - s.o[2];
  const px = rx * s.u[0] + rz * s.u[2],
    pz = rx * s.n[0] + rz * s.n[2];
  if (Math.abs(px) >= s.hw || Math.abs(ry) >= s.hh || Math.abs(pz) >= s.zr) return 0;
  o[0] = (px + s.hw) / TEX;
  o[1] = (ry + s.hh) / TEX;
  return (
    (1 - ss(s.zr * 0.65, s.zr, Math.abs(pz))) *
    (s.edge ? mix(1 - ss(0.3, 0.8, turf), 1, s.edge) : 1 - ss(0.3, 0.8, turf))
  );
}

export function field(M, sites, lim) {
  const { P, A, nw, T, off, adj } = M,
    dir = new Float32Array(nw * 3),
    H = new Float32Array(nw),
    busy = new Uint8Array(nw),
    o = [0, 0];
  const ns = sites.length,
    hs = new Float32Array(ns),
    list = [],
    store = [];
  for (let w = 0; w < nw; w++) {
    const x = P[w * 3],
      y = P[w * 3 + 1],
      z = P[w * 3 + 2];
    if (y < 1.5) continue;
    let vx = 0,
      vy = 0,
      vz = 0,
      bx = 0,
      by = 0,
      bz = 0,
      any = false,
      ref = null;
    for (let i = 0; i < ns; i++) {
      const s = sites[i];
      hs[i] = 0;
      const g = loc(s, x, y, z, A[w * 6 + 3], o);
      if (g <= 0) continue;
      const h = g * bil(s.h, s.W, s.H, o[0], o[1]);
      hs[i] = h;
      const m = g * Math.max(bil(s.t, s.W, s.H, o[0], o[1]), bil(s.k, s.W, s.H, o[0], o[1]));
      if (Math.abs(h) > 0.005 || m > 0.01) any = true;
      vx += s.dir[0] * h;
      vy += s.dir[1] * h;
      vz += s.dir[2] * h;
      ref ||= s.dir;
      const sg = dot(ref, s.dir) < 0 ? -1 : 1;
      const ex = Math.abs(o[0] * TEX - s.hw) / s.hw,
        ey = Math.abs(o[1] * TEX - s.hh) / s.hh,
        wt = (g * (1 - Math.max(ex, ey)) + 1e-3) * sg;
      bx += s.dir[0] * wt;
      by += s.dir[1] * wt;
      bz += s.dir[2] * wt;
    }
    if (!ref) continue;
    let bl = Math.hypot(bx, by, bz) || 1;
    bx /= bl;
    by /= bl;
    bz /= bl;
    if (vx * bx + vy * by + vz * bz < 0) {
      vx = -vx;
      vy = -vy;
      vz = -vz;
    }
    vx += bx * 0.15;
    vy += by * 0.15;
    vz += bz * 0.15;
    bl = Math.hypot(vx, vy, vz) || 1;
    dir[w * 3] = vx / bl;
    dir[w * 3 + 1] = vy / bl;
    dir[w * 3 + 2] = vz / bl;
    list.push(w);
    if (any) {
      busy[w] = 1;
      store.push(w, ...hs);
    }
  }
  for (let it = 0; it < 4; it++) {
    const nx = new Float32Array(list.length * 3);
    list.forEach((w, i) => {
      let x = dir[w * 3],
        y = dir[w * 3 + 1],
        z = dir[w * 3 + 2];
      const x0 = x,
        y0 = y,
        z0 = z;
      for (let e = off[w]; e < off[w + 1]; e++) {
        const j = adj[e],
          p = T[j - (j % 3) + ((j + 1) % 3)] * 3;
        const sg = dir[p] * x0 + dir[p + 1] * y0 + dir[p + 2] * z0 < 0 ? -1 : 1;
        x += dir[p] * sg;
        y += dir[p + 1] * sg;
        z += dir[p + 2] * sg;
      }
      const l = Math.hypot(x, y, z) || 1;
      nx[i * 3] = x / l;
      nx[i * 3 + 1] = y / l;
      nx[i * 3 + 2] = z / l;
    });
    list.forEach((w, i) => {
      dir[w * 3] = nx[i * 3];
      dir[w * 3 + 1] = nx[i * 3 + 1];
      dir[w * 3 + 2] = nx[i * 3 + 2];
    });
  }
  let sum = 0,
    cnt = 0,
    peak = 0,
    abs = 0;
  for (let q = 0; q < store.length; q += ns + 1) {
    const w = store[q],
      D = [dir[w * 3], dir[w * 3 + 1], dir[w * 3 + 2]];
    let h = 0;
    for (let i = 0; i < ns; i++) h += store[q + 1 + i] * dot(sites[i].dir, D);
    const am = mix(lim, 0.12, water(P[w * 3], P[w * 3 + 1], P[w * 3 + 2]));
    h = cl(h, -am, am);
    H[w] = h;
    sum += h;
    abs += Math.abs(h);
    cnt++;
    peak = Math.max(peak, Math.abs(h));
  }
  return { dir, H, busy, mean: sum / Math.max(1, cnt), abs: abs / Math.max(1, cnt), peak, cnt };
}

let BOX = null;
export function inside(x, y, z, bold) {
  BOX ||= SITES.filter((S) => bold || !S.bold).map((S) => {
    const c = sub(CAMS[S.cam], S.o),
      n = nrm([c[0], 0, c[2]]);
    return { o: S.o, n, u: cross([0, 1, 0], n), a: S.a * 1.2 + 1, b: S.b * 1.2 + 1, z: S.z + 1 };
  });
  for (const s of BOX) {
    const rx = x - s.o[0],
      ry = y - s.o[1],
      rz = z - s.o[2];
    if (Math.abs(ry) < s.b && Math.abs(rx * s.u[0] + rz * s.u[2]) < s.a && Math.abs(rx * s.n[0] + rz * s.n[2]) < s.z)
      return true;
  }
  return false;
}
export function release() {
  BOX = null;
}
