import { rng, clamp, sat } from './noise.js';

export const VS = 16;
export const TAU = 6.283185307;
export const Z3 = [0, 0, 0];
export const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const dir = (az, t) => [Math.sin(t) * Math.cos(az), Math.cos(t), Math.sin(t) * Math.sin(az)];
export const bez = (a, b, c, t) => {
  const u = 1 - t;
  return [0, 1, 2].map((i) => u * u * a[i] + 2 * u * t * b[i] + t * t * c[i]);
};

export const GRASS = 0,
  LEAF = 1,
  LEAF2 = 2,
  STEM = 3,
  HEAD = 4,
  BLOOM = 5,
  CORE = 6,
  BLOOM2 = 7;

const EL = new Map();
export function elastica(t0, soft) {
  const a = Math.round(clamp(t0, 0, 1.6) * 10),
    b = Math.round(clamp(soft, 0, 4) * 4),
    key = a * 32 + b;
  let th = EL.get(key);
  if (th) return th;
  const n = 8,
    B = 4.5 * (b / 4) ** 1.6,
    x = new Float32Array(9),
    nt = new Float32Array(9);
  th = new Float32Array(9).fill(a / 10);
  for (let it = 0; it < 24; it++) {
    for (let i = 0; i < n; i++) x[i + 1] = x[i] + Math.sin((th[i] + th[i + 1]) / 2);
    nt[0] = a / 10;
    for (let i = 0; i < n; i++) {
      let m = 0;
      for (let j = i; j < n; j++) m += ((x[j] + x[j + 1]) / 2 - x[i]) * (1 - (0.6 * j) / n);
      nt[i + 1] = Math.min(2.9, nt[i] + (B * m) / 512 / (1.15 - (0.8 * i) / n));
    }
    for (let i = 1; i <= n; i++) th[i] += (nt[i] - th[i]) * 0.3;
  }
  EL.set(key, th);
  return th;
}
const thAt = (th, t) => {
  const f = sat(t) * 8,
    i = Math.min(7, f | 0);
  return th[i] + (th[i + 1] - th[i]) * (f - i);
};

export function spine(p, az, t0, soft, len, { curl = 0, kink = 0, kinkAt = 0.45, floor = 0.01, lift = 0 } = {}) {
  const th = elastica(t0, soft),
    pts = [p];
  let x = p[0],
    y = p[1],
    z = p[2],
    a = az;
  const ds = len / 8;
  for (let k = 0; k < 8; k++) {
    const t = (k + 0.5) / 8;
    let ang = thAt(th, t) + lift * t;
    if (kink && t > kinkAt) ang += kink;
    ang = clamp(ang, -0.5, 2.9);
    const sn = Math.sin(ang) * ds;
    x += sn * Math.cos(a);
    y += Math.cos(ang) * ds;
    z += sn * Math.sin(a);
    a += curl / 8;
    if (y < floor && k > 0) y = floor;
    pts.push([x, y, z]);
  }
  return pts;
}

export function arc(p, az, t0, bend, len, { curl = 0, kink = 0, kinkAt = 0.45, floor = 0.01 } = {}) {
  const pts = [p];
  let x = p[0],
    y = p[1],
    z = p[2],
    a = az;
  const ds = len / 8;
  for (let k = 0; k < 8; k++) {
    const t = (k + 0.5) / 8;
    let ang = t0 + bend * Math.pow(t, 1.4);
    if (kink && t > kinkAt) ang += kink;
    ang = clamp(ang, -0.5, 2.6);
    const sn = Math.sin(ang) * ds;
    x += sn * Math.cos(a);
    y += Math.cos(ang) * ds;
    z += sn * Math.sin(a);
    a += curl / 8;
    if (y < floor && k > 0) y = floor;
    pts.push([x, y, z]);
  }
  return pts;
}
export function at(P, t) {
  const f = sat(t) * (P.length - 1),
    i = Math.min(P.length - 2, f | 0);
  return lerp(P[i], P[i + 1], f - i);
}
export function tan(P, t) {
  return nrm(sub(at(P, Math.min(1, t + 0.08)), at(P, Math.max(0, t - 0.08))));
}

export class Plant {
  constructor(seed) {
    this.R = rng(seed);
    this.seed = seed;
    this.els = [];
    this.rank = -1;
    this.root = null;
    this.ctr = [0, -0.15, 0];
    this.top = 0.4;
    this.body = 0.6;
    this.group = 0;
  }
  begin(root, rank = -1, pri = 1) {
    this.rank = rank >= 0 ? rank : this.R();
    this.root = root;
    this.pri = pri;
    this.group++;
    return this;
  }
  end() {
    this.rank = -1;
    this.root = null;
    this.pri = 1;
  }
  push(e) {
    e.rank = e.rank ?? (this.rank >= 0 ? this.rank : this.R());
    e.root = e.root || this.root || [e.p[0], e.p[2]];
    e.ctr = e.ctr || this.ctr;
    e.top = e.top || this.top;
    e.body = e.body ?? this.body;
    e.rnd = e.rnd ?? this.R();
    e.part = e.part ?? GRASS;
    e.pri = e.pri ?? this.pri ?? 1;
    this.els.push(e);
    return e;
  }
  strip(P, w, o = {}) {
    return this.push({ k: 0, P, p: P[0], w, ...o });
  }
  blade(p, az, t0, soft, len, w, o = {}) {
    return this.strip(spine(p, az, t0, soft, len, o), w, { tw: az + 1.57 + (this.R() - 0.5) * 2.2, ...o });
  }
  arch(p, az, t0, bend, len, w, o = {}) {
    return this.strip(arc(p, az, t0, bend, len, o), w, { tw: az + 1.57 + (this.R() - 0.5) * 2.2, ...o });
  }
  curve(a, b, c, w, o = {}) {
    const P = [];
    for (let i = 0; i <= 8; i++) P.push(bez(a, b, c, i / 8));
    return this.strip(P, w, o);
  }
  leaf(p, d, len, w, o = {}) {
    return this.push({ k: 1, p, d: nrm(d), len, w, ...o });
  }
  floret(p, n, r, o = {}) {
    return this.push({ k: 2, p, n: nrm(n), r, ...o });
  }
  dome(p, rx, h, rz, o = {}) {
    return this.push({ k: 3, p, rx, h, rz, ...o });
  }
  mat(p, rx, rz, h, o = {}) {
    return this.push({ k: 4, p, rx, rz, h, rank: 0, ...o });
  }
  lock(p, w, h, cell, o = {}) {
    return this.push({ k: 6, p, w, h, cell, ...o });
  }
  tuft(p, d, len, w, o = {}) {
    return this.push({ k: 5, p, d: nrm(d), len, w, ...o });
  }
}

class Out {
  constructor() {
    this.v = [];
    this.i = [];
    this.n = 0;
    this.e = null;
    this.tag = [];
    this.t0 = 0;
    this.t1 = 0;
  }
  vert(p, o, n, flex, ao, along, part = this.e.part, rnd = this.e.rnd) {
    const e = this.e;
    this.v.push(
      p[0],
      p[1],
      p[2],
      flex,
      o[0],
      o[1],
      o[2],
      ao,
      n[0],
      n[1],
      n[2],
      part + 0.99 * sat(rnd),
      e.root[0],
      e.root[1],
      e.rank,
      along,
    );
    this.tag.push(this.t0, this.t1);
    return this.n++;
  }
  tri(a, b, c) {
    this.i.push(a, b, c);
  }
  quad(a, b, c, d) {
    this.i.push(a, b, c, a, c, d);
  }
}

function bodyN(e, p, fn, k = e.body) {
  const b = nrm([p[0] - e.ctr[0], (p[1] - e.ctr[1]) * 0.9 + 0.05, p[2] - e.ctr[2]]);
  return nrm(lerp(fn, b, k));
}
function aoOf(e, p, t) {
  if (e.ao !== undefined) return typeof e.ao === 'function' ? e.ao(t, p) : e.ao;
  return clamp(0.12 + 0.88 * Math.pow(sat(p[1] / e.top), 0.9) * (0.7 + 0.3 * t), 0, 1);
}
function flexOf(e, t) {
  if (e.flex !== undefined) return typeof e.flex === 'function' ? e.flex(t) : e.flex;
  return (e.f0 ?? 0.03) + (e.fx ?? 0.8) * t;
}

export function stratify(plant) {
  const free = plant.els.filter((e) => !e.fixed && e.k !== 4);
  const pri = new Map();
  for (const e of free) pri.set(e.rank, e.rank * (e.pri ?? 1));
  const keys = [...pri.keys()].sort((a, b) => pri.get(a) - pri.get(b)),
    map = new Map(keys.map((k, i) => [k, (i + 0.5) / keys.length]));
  for (const e of free) e.rank = map.get(e.rank);
}

export function emit(plant, L) {
  const m = new Out(),
    R = rng(plant.seed + 991);
  const els = plant.els.filter(
    (e) => e.rank < L.keep && (e.maxL === undefined || L.l <= e.maxL) && (e.minL === undefined || L.l >= e.minL),
  );
  els.sort((a, b) => a.rank - b.rank);
  for (const e of els) {
    m.e = e;
    m.t0 = e.k === 3 || e.k === 4 ? 1 : 0;
    m.t1 = e.k === 0 ? 0 : 1;
    if (e.k === 6) {
      m.t0 = 2;
      m.t1 = 0;
      emitLock(m, e, L);
      continue;
    }
    const Q = rng(((e.rnd * 1e6) | 0) + 17);
    if (e.k === 0) emitStrip(m, e, L);
    else if (e.k === 1) emitLeaf(m, e, L);
    else if (e.k === 2) emitFloret(m, e, L, Q);
    else if (e.k === 3) emitDome(m, e, L, Q);
    else if (e.k === 4) emitMat(m, e, L, Q);
    else if (e.k === 5) emitTuft(m, e, L, Q);
  }
  return m;
}

function emitLock(m, e, L) {
  const i = m.n,
    f = e.fx ?? 0.8,
    H = e.h;
  for (const [x, y] of [
    [-1, 0],
    [1, 0],
    [1, 1],
    [-1, 1],
  ])
    m.vert(e.p, [x * e.w, y * H, e.cell], [H, e.tone ?? 0, 0], y ? f : 0, y, y);
  m.quad(i, i + 1, i + 2, i + 3);
}

function emitStrip(m, e, L) {
  let sg = e.sg ? e.sg[L.l] : L.segs;
  if (sg === 0) return;
  const P = e.P,
    tw = e.tw ?? e.rnd * TAU,
    twist = e.twist ?? (e.rnd - 0.5) * 2.0,
    tip = e.tip || 0,
    taper = e.taper ?? 0.6;
  const w = e.w * (e.wk ? e.wk[L.l] : 1);
  let prev = -1;
  const flat = e.flat;
  for (let k = 0; k <= sg; k++) {
    const t = sg >= 3 ? Math.pow(k / sg, 0.9) : k / sg;
    const p = at(P, t),
      d = tan(P, t);
    let s;
    if (flat) s = nrm(cross(d, [0, 1, 0.001]));
    else {
      const a = tw + twist * t;
      s = [Math.cos(a), 0.25, Math.sin(a)];
      s = nrm(sub(s, mul(d, dot(s, d))));
    }
    let fn = nrm(cross(s, d));
    if (fn[1] < 0) fn = mul(fn, -1);
    const n = e.n || bodyN(e, p, fn),
      A = aoOf(e, p, t),
      f = flexOf(e, t),
      al = e.al ? e.al[0] + (e.al[1] - e.al[0]) * t : t;
    const part = e.part2 !== undefined && t >= (e.split ?? 0.6) ? e.part2 : e.part;
    if (k === sg && !tip) {
      const q = m.vert(p, Z3, n, f, A, al, part);
      m.tri(prev, prev + 1, q);
      break;
    }
    let prof = tip + (1 - tip) * (1 - taper * t);
    if (sg === 1 && !tip) prof = 1.5;
    if (e.prof) prof = e.prof(t);
    const hw = w * prof;
    const q = m.vert(p, mul(s, -hw), n, f, A, al, part);
    m.vert(p, mul(s, hw), n, f, A, al, part);
    if (k) m.quad(prev, prev + 1, q + 1, q);
    prev = q;
  }
}

function emitLeaf(m, e, L) {
  const d = e.d,
    len = e.len * (e.wk ? e.wk[L.l] : 1),
    w = e.w * (e.wk ? e.wk[L.l] : 1);
  const up = e.up || [0.05, 1, 0.03];
  let s = nrm(cross(d, up));
  let fn = nrm(cross(s, d));
  if (e.roll) {
    const c = Math.cos(e.roll),
      sn = Math.sin(e.roll);
    const s2 = add(mul(s, c), fn, sn);
    fn = add(mul(fn, c), s, -sn);
    s = s2;
  }
  if (fn[1] < 0) {
    fn = mul(fn, -1);
    s = mul(s, -1);
  }
  const c = add(e.p, d, len * 0.5),
    n = e.n || bodyN(e, c, fn),
    A = aoOf(e, c, 0.8),
    f = flexOf(e, 0.6);
  const arch = e.arch ?? 0.2,
    fold = e.fold ?? 0.35,
    shape = e.shape || 0;
  const det = Math.min(e.det ?? 1, L.det);
  const off = (t, q) => {
    const bend = arch * len * (0.25 - (t - 0.5) ** 2) * 1.2 - arch * len * t * t * 0.7;
    return add(add(mul(d, (t - 0.5) * len), s, q * w), fn, Math.abs(q) * w * fold + bend);
  };
  const N = (q) => nrm(add(n, s, q * 0.4));
  const i = m.n,
    al = e.al ? e.al[1] : 0.8;
  if (det >= 2) {
    const rows = [
      [
        [0, 0],
        [0.22, 0.8],
        [0.5, 1],
        [0.78, 0.62],
        [1, 0],
      ],
      [
        [0, 0],
        [0.3, 0.9],
        [0.55, 1],
        [0.8, 0.55],
        [1, 0],
      ],
      [
        [0, 0],
        [0.3, 0.7],
        [0.65, 1],
        [0.9, 0.75],
        [1, 0],
      ],
      [
        [-0.12, 0],
        [0.08, 0.95],
        [0.4, 1],
        [0.72, 0.6],
        [1, 0],
      ],
    ][shape];
    m.vert(c, off(shape === 3 ? 0.05 : 0, 0), N(0), f, A * 0.75, al * 0.6);
    for (let r = 1; r < 4; r++)
      for (const q of [-1, 0, 1])
        m.vert(
          c,
          off(rows[r][0], q * rows[r][1]),
          N(q),
          f,
          A * (0.8 + 0.2 * rows[r][0]),
          al * (0.6 + 0.4 * rows[r][0]),
        );
    m.vert(c, off(1, 0), N(0), f, A, al);
    m.i.push(i, i + 1, i + 2, i, i + 2, i + 3);
    for (let r = 0; r < 2; r++)
      for (let j = 0; j < 2; j++) {
        const a = i + 1 + r * 3 + j;
        m.i.push(a, a + 3, a + 4, a, a + 4, a + 1);
      }
    m.i.push(i + 7, i + 10, i + 8, i + 8, i + 10, i + 9);
  } else if (det === 1) {
    const pts =
      shape >= 2
        ? [
            [0, 0],
            [0.25, 0.95],
            [0.7, 0.9],
            [1.02, 0],
            [0.7, -0.9],
            [0.25, -0.95],
          ]
        : [
            [0, 0],
            [0.3, 1],
            [0.72, 0.75],
            [1.03, 0],
            [0.72, -0.75],
            [0.3, -1],
          ];
    for (const [t, q] of pts) m.vert(c, off(t, q), N(q), f, A * (0.8 + 0.2 * t), al);
    for (let j = 1; j < 5; j++) m.tri(i, i + j, i + j + 1);
  } else if (det === 0) {
    for (const [t, q] of [
      [-0.05, 0],
      [0.45, 1.15],
      [1.08, 0],
      [0.45, -1.15],
    ])
      m.vert(c, off(t, q), N(q), f, A, al);
    m.quad(i, i + 1, i + 2, i + 3);
  } else {
    for (const [t, q] of [
      [-0.1, -1.1],
      [0.1, 1.3],
      [1.2, 0],
    ])
      m.vert(c, off(t, q), n, f, A, al);
    m.tri(i, i + 1, i + 2);
  }
}

function frame(n) {
  const a = Math.abs(n[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
  const s = nrm(cross(n, a));
  return [s, cross(n, s)];
}

function emitFloret(m, e, L, Q) {
  const [s, u] = frame(e.n),
    r = e.r * (e.wk ? e.wk[L.l] : 1),
    A = aoOf(e, e.p, 1),
    f = flexOf(e, 1),
    cup = e.cup ?? 0.3;
  const det = Math.min(e.det ?? 1, L.det),
    ph = Q() * TAU,
    i = m.n;
  const N = e.sn || nrm(add(e.n, [0, 0.5, 0]));
  const pt = (a, rr, h) => add(add(mul(s, Math.cos(a) * rr), u, Math.sin(a) * rr), e.n, h);
  if (det >= 2 && e.petals) {
    const np = e.petals;
    for (let k = 0; k < np; k++) {
      const a = ph + (k / np) * TAU,
        da = (TAU / np) * 0.42,
        j = m.n;
      m.vert(e.p, mul(e.n, -r * 0.1), N, f, A * 0.6, 0.2, e.eye ?? e.part);
      m.vert(e.p, pt(a - da, r * 0.7, r * cup * 0.6), nrm(add(N, pt(a, 0.4, 0))), f, A, 0.8);
      m.vert(e.p, pt(a, r, r * cup), nrm(add(N, pt(a, 0.4, 0))), f, A, 1);
      m.vert(e.p, pt(a + da, r * 0.7, r * cup * 0.6), nrm(add(N, pt(a, 0.4, 0))), f, A, 0.8);
      m.quad(j, j + 1, j + 2, j + 3);
    }
    if (e.eye !== undefined) {
      const j = m.n;
      for (let k = 0; k < 4; k++) m.vert(e.p, pt(ph + k * 1.5708, r * 0.35, r * 0.12), N, f, A * 0.9, 0.5, e.eye);
      m.quad(j, j + 1, j + 2, j + 3);
    }
    return;
  }
  const np = det >= 1 ? 5 : det === 0 ? 4 : 3,
    rr = det < 0 ? r * 1.35 : det === 0 ? r * 1.15 : r;
  if (det >= 1) {
    m.vert(e.p, mul(e.n, r * (e.dome ?? 0.25)), N, f, A, 1, e.eye ?? e.part);
    for (let k = 0; k < np; k++) {
      const a = ph + (k / np) * TAU;
      m.vert(e.p, pt(a, rr * (0.85 + 0.3 * Q()), r * cup * 0.3), nrm(add(N, pt(a, 0.5, 0))), f, A * 0.85, 0.7);
    }
    for (let k = 0; k < np; k++) m.tri(i, i + 1 + k, i + 1 + ((k + 1) % np));
  } else {
    for (let k = 0; k < np; k++) m.vert(e.p, pt(ph + (k / np) * TAU, rr, 0), N, f, A, 1);
    if (np === 4) m.quad(i, i + 1, i + 2, i + 3);
    else m.tri(i, i + 1, i + 2);
  }
}

function emitDome(m, e, L, Q) {
  const S = (e.S || [9, 7, 5])[L.l],
    K = (e.K || [3, 2, 1])[L.l],
    ph = Q() * 6,
    jit = e.jit ?? 0.15,
    ao = e.ao ?? 0.6;
  const q = Array.from({ length: 12 }, () => 1 - jit + 2 * jit * Q());
  let prev = -1;
  const f = e.flex ?? 0;
  for (let k = 0; k <= K; k++) {
    const el = (e.el0 ?? -0.25) + (k / (K + 0.6)) * (1.45 - (e.el0 ?? -0.25)),
      base = m.n;
    for (let j = 0; j < S; j++) {
      const a = (j / S) * TAU + ph + k * 0.3,
        ce = Math.cos(el),
        se = Math.sin(el),
        r = q[(j + k * 5) % 12];
      const n = [Math.cos(a) * ce, se, Math.sin(a) * ce];
      m.vert(
        add(e.p, [n[0] * e.rx * r, n[1] * e.h * r, n[2] * e.rz * r]),
        Z3,
        nrm([n[0], n[1] + 0.3, n[2]]),
        f * sat(se),
        clamp(ao * (0.4 + 0.7 * sat(se)) * (0.8 + 0.4 * Q()), 0, 1),
        sat(se),
        e.part,
        sat(e.rnd + (Q() - 0.5) * 0.4),
      );
    }
    if (k)
      for (let j = 0; j < S; j++) {
        const j1 = (j + 1) % S;
        m.quad(prev + j, base + j, base + j1, prev + j1);
      }
    prev = base;
  }
  const top = m.vert(add(e.p, [0, e.h, 0]), Z3, [0, 1, 0], f, ao, 1);
  for (let j = 0; j < S; j++) m.tri(prev + j, top, prev + ((j + 1) % S));
}

function emitMat(m, e, L, Q) {
  const S = [14, 10, 7][L.l],
    rings = L.l === 2 ? [0.6, 1] : [0.4, 0.75, 1],
    ph = [Q() * 6, Q() * 6, Q() * 6],
    ao = e.ao ?? 0.6,
    lumps = e.lumps ?? 0.4;
  const edge = (a) =>
    clamp(
      0.85 + 0.2 * Math.sin(2 * a + ph[0]) + 0.16 * Math.sin(3 * a + ph[1]) + 0.12 * Math.sin(5 * a + ph[2]),
      0.45,
      1.3,
    );
  const c0 = m.vert(add(e.p, [0, e.h, 0]), Z3, [0, 1, 0], 0, ao, 1);
  let prev = -1;
  rings.forEach((fr, k) => {
    const base = m.n,
      last = k === rings.length - 1;
    for (let j = 0; j < S; j++) {
      const a = ((j + 0.5 * (k % 2)) / S) * TAU,
        ed = edge(a) * fr * (last ? 0.85 + 0.3 * Q() : 1),
        l = Q();
      const y = last ? -0.03 : e.h * (1 - fr * fr * 0.6) * (1 - lumps + 2 * lumps * l);
      m.vert(
        add(e.p, [Math.cos(a) * ed * e.rx, y, Math.sin(a) * ed * e.rz]),
        Z3,
        nrm([Math.cos(a) * (0.2 + fr) + (Q() - 0.5) * 0.5, 1, Math.sin(a) * (0.2 + fr) + (Q() - 0.5) * 0.5]),
        0,
        clamp(ao * (last ? 0.45 : 0.7 + 0.4 * l), 0, 1),
        1 - fr,
        e.part,
        sat(e.rnd + (Q() - 0.5) * 0.6),
      );
    }
    for (let j = 0; j < S; j++) {
      const j1 = (j + 1) % S;
      if (!k) m.tri(c0, base + j, base + j1);
      else m.quad(prev + j, base + j, base + j1, prev + j1);
    }
    prev = base;
  });
}

function emitTuft(m, e, L, Q) {
  const d = e.d,
    k = e.wk ? e.wk[L.l] : 1,
    len = e.len * k,
    w = e.w * k;
  const [s0, u0] = frame(d),
    ph = Q() * 3,
    s = add(mul(s0, Math.cos(ph)), u0, Math.sin(ph)),
    u = cross(d, s);
  const c = add(e.p, d, len * 0.5),
    n = e.n || bodyN(e, c, nrm(add(d, [0, 0.6, 0]))),
    A = aoOf(e, c, 0.8),
    f = flexOf(e, 0.7);
  const det = Math.min(e.det ?? 1, L.det);
  const sides = det >= 1 ? [s, u] : [s];
  for (const sd of sides) {
    const i = m.n,
      o = (t, q) => add(mul(d, (t - 0.5) * len), sd, q * w);
    if (det >= 1) {
      const teeth = det >= 2 ? 3 : 2;
      m.vert(c, o(0, 0), n, f * 0.8, A * 0.6, 0);
      for (let j = 0; j < teeth; j++) {
        const t = 0.25 + (0.55 * j) / teeth,
          ww = 1 - (0.5 * j) / teeth;
        m.vert(c, o(t + 0.12, ww), nrm(add(n, sd, 0.4)), f, A * (0.8 + 0.2 * t), t);
        m.vert(c, o(t + 0.2, -ww), nrm(add(n, sd, -0.4)), f, A * (0.8 + 0.2 * t), t);
      }
      m.vert(c, o(1.05, 0), n, f, Math.min(1, A * 1.1), 1);
      m.tri(i, i + 1, i + 2);
      for (let j = 0; j < teeth - 1; j++) {
        const a = i + 1 + j * 2;
        m.quad(a, a + 2, a + 3, a + 1);
      }
      m.tri(i + teeth * 2 - 1, i + teeth * 2 + 1, i + teeth * 2);
    } else {
      m.vert(c, o(-0.1, -1.1), n, f, A * 0.7, 0.2);
      m.vert(c, o(0.0, 1.1), n, f, A * 0.7, 0.2);
      m.vert(c, o(1.15, 0), n, f, A, 1);
      m.tri(i, i + 1, i + 2);
    }
  }
}

export function bakeAO(m, strength = 1, G = 14, others = [], sun = null, sunK = 1) {
  const V = m.v,
    n = m.n;
  if (!n) return;
  let lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n; i++)
    for (let a = 0; a < 3; a++) {
      const x = V[i * VS + a];
      if (x < lo[a]) lo[a] = x;
      if (x > hi[a]) hi[a] = x;
    }
  const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 0.05),
    cs = ext / G;
  const D = new Float32Array(G * G * G);
  const cell = (x, y, z) => {
    const a = clamp(((x - lo[0]) / cs) | 0, 0, G - 1),
      b = clamp(((y - lo[1]) / cs) | 0, 0, G - 1),
      c = clamp(((z - lo[2]) / cs) | 0, 0, G - 1);
    return (b * G + c) * G + a;
  };
  const P = (i) => {
    const o = i * VS;
    return [V[o] + V[o + 4], V[o + 1] + V[o + 5], V[o + 2] + V[o + 6]];
  };
  for (let t = 0; t < m.i.length; t += 3) {
    const a = P(m.i[t]),
      b = P(m.i[t + 1]),
      c = P(m.i[t + 2]),
      cr = cross(sub(b, a), sub(c, a)),
      area = 0.5 * Math.hypot(cr[0], cr[1], cr[2]);
    D[cell((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3)] += area / (cs * cs);
  }
  const dirs = [
    [0, 1, 0],
    [0.7, 0.7, 0],
    [-0.7, 0.7, 0],
    [0, 0.7, 0.7],
    [0, 0.7, -0.7],
    [0.95, 0.3, 0],
    [-0.95, 0.3, 0],
    [0, 0.3, 0.95],
    [0, 0.3, -0.95],
  ];
  const AO = new Float32Array(G * G * G);
  for (let b = 0; b < G; b++)
    for (let c = 0; c < G; c++)
      for (let a = 0; a < G; a++) {
        let vis = 0;
        for (const d of dirs) {
          let od = 0;
          for (let s = 1; s < G; s++) {
            const x = Math.round(a + d[0] * s),
              y = Math.round(b + d[1] * s),
              z = Math.round(c + d[2] * s);
            if (x < 0 || z < 0 || x >= G || y >= G || z >= G) break;
            od += D[(y * G + z) * G + x];
          }
          vis += Math.exp(-od * 0.5 * strength);
        }
        AO[(b * G + c) * G + a] = vis / dirs.length;
      }
  for (const mm of [m, ...others])
    for (let i = 0; i < mm.n; i++) {
      const W = mm.v,
        o = i * VS,
        ao = AO[cell(W[o], W[o + 1], W[o + 2])];
      W[o + 7] = sat(W[o + 7] * (0.6 + 0.4 * ao) * 1.08);
    }
  if (sun) {
    const cells = [m, ...others].map((mm) => {
      const W = mm.v,
        c = new Uint16Array(mm.n);
      mm.sv = new Uint8Array(mm.n * SUNBINS);
      for (let i = 0; i < mm.n; i++) {
        const o = i * VS;
        c[i] = cell(W[o] + W[o + 4], W[o + 1] + W[o + 5], W[o + 2] + W[o + 6]);
      }
      return c;
    });
    m.relight = (sun) => {
      const hl = Math.hypot(sun[0], sun[2]) || 1,
        up = Math.min(sun[1] / hl, 2.5),
        SV = new Uint8Array(G * G * G * SUNBINS);
      for (let b = 0; b < SUNBINS; b++) {
        const a = (b / SUNBINS) * TAU,
          l = Math.hypot(1, up),
          d = [Math.cos(a) / l, up / l, Math.sin(a) / l];
        const st = [];
        for (let s = 1; s < 2 * G; s++) st.push([Math.round(d[0] * s), Math.round(d[1] * s), Math.round(d[2] * s)]);
        for (let y = 0; y < G; y++)
          for (let z = 0; z < G; z++)
            for (let x = 0; x < G; x++) {
              const c = (y * G + z) * G + x;
              let od = 0.3 * D[c];
              for (let s = 0; s < st.length; s++) {
                const i = x + st[s][0],
                  j = y + st[s][1],
                  k = z + st[s][2];
                if (i < 0 || k < 0 || i >= G || j >= G || k >= G) break;
                od += D[(j * G + k) * G + i];
              }
              SV[c * SUNBINS + b] = 255 * Math.exp(-od * 0.5 * sunK);
            }
      }
      [m, ...others].forEach((mm, q) => {
        const c = cells[q];
        for (let i = 0; i < mm.n; i++)
          for (let b = 0; b < SUNBINS; b++) mm.sv[i * SUNBINS + b] = SV[c[i] * SUNBINS + b];
      });
    };
    m.relight(sun);
  }
}
export const SUNBINS = 8;
