import { STEPS } from './steps.js';
import { legSampler } from './legs.js';

export const SHAPE = {
  seed: 7,
  back: 4.0,
  W: 0.045,
  front: 0.062,
  heel: 1.45,
  tail: 0.17,
  depth: 0.09,
  dMin: 0.082,
  dMax: 0.11,
  floor: 0.3,
  tailW: 0.9,
  ramp: 2.3,
  vary: 1.0,
  toes: 1.0,
  pads: 0.009,
  slump: 0.8,
  rough: 1.0,
  grit: 0.8,
  merge: 0.13,
  ridge: 0.6,
  drag: 0.03,
  dragW: 0.02,
  dragV: 0.35,
  breaks: 0.4,
  jit: 0.03,
  link: 0.85,
  aim: 0.5,
  room: 0.85,
  rim: 0.018,
  rimW: 0.03,
  rimMax: 0.015,
  churn: 0.003,
  crumbs: 1.6,
  shared: 0.5,
  press: 0.1,
  lead: 0.0,
  hold: 0.0,
  close: 1,
  open: 0.15,
  shaft: 0.05,
  collar: 0.008,
  seat: 0.0,
  sole0: 0.11,
  follow: 0.3,
  exitW: 1.0,
  exitR: 0.5,
  exit1: 16.0,
  keep0: 0.42,
  keep1: 0.62,
  host0: 0.6,
  host1: 0.72,
  hz: 12,
  eye: [-0.5, 9],
};

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
function rng(seed) {
  let a = Math.imul(seed, 2654435761) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(x, y, s = 0) {
  let h = Math.imul(x | 0, 0x8da6b343) ^ Math.imul(y | 0, 0xd8163841) ^ Math.imul(s | 0, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 8) / 16777216;
}
function vn(x, y, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = hash(i, j, s),
    b = hash(i + 1, j, s),
    c = hash(i, j + 1, s),
    d = hash(i + 1, j + 1, s);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

const vs = (x, y, s) => clamp((vn(x, y, s) - 0.5) * 1.5 + 0.5, 0, 1);

const H16 = (w) => ((w << 16) >> 16) / 20000,
  uc = (w) => ((w >>> 16) & 255) / 255,
  ul = (w) => (w >>> 24) / 255;
const pack = (h, c, l) =>
  ((Math.round(clamp(h, -1.5, 1.5) * 20000) & 0xffff) |
    (Math.round(clamp(c, 0, 1) * 255) << 16) |
    (Math.round(clamp(l, 0, 1) * 255) << 24)) >>>
  0;

export function plan(K, route, M, table = STEPS) {
  const live = table
    .filter((s) => s[1] < M.t1)
    .map((s) => ({ g: s[0], t0: s[1], t1: s[2], x: s[3], z: s[4], a: s[5] }));
  const fl = live.filter((s) => s.g === 1 && s.t0 < M.push),
    A = fl[1],
    B = fl[5] || fl[fl.length - 1];
  if (!A || !B || B === A) return live;
  const len = Math.hypot(B.x - A.x, B.z - A.z),
    ux = (B.x - A.x) / len,
    uz = (B.z - A.z) / len,
    cyc = B.t0 - A.t0;
  if (len < 0.5) return live;
  let bx = -ux,
    bz = -uz;
  const s0 = live[0];
  if (route && route.length > 2) {
    const r0 = route[0],
      rx = r0[0] ?? r0.x,
      rz = r0[1] ?? r0.z,
      d = Math.hypot(rx - s0.x, rz - s0.z);
    if (d > 1 && ((rx - s0.x) * bx + (rz - s0.z) * bz) / d > 0.8) {
      bx = (rx - s0.x) / d;
      bz = (rz - s0.z) / d;
    }
  }
  const rot = Math.atan2(-bz, -bx) - Math.atan2(uz, ux),
    c = Math.cos(rot),
    sn = Math.sin(rot);
  const fx = -bx,
    fz = -bz;
  const off = Math.hypot(A.x - s0.x, A.z - s0.z);
  const pre = [],
    reps = Math.min(12, Math.ceil((K.back + off) / len));
  for (let r = reps; r >= 1; r--)
    for (const s of live) {
      if (s.t0 < A.t0 - 1e-3 || s.t0 >= B.t0 - 1e-3) continue;
      const ex = s.x - A.x,
        ez = s.z - A.z,
        sh = r * len;
      let x = A.x + ex * c - ez * sn - fx * sh,
        z = A.z + ex * sn + ez * c - fz * sh;
      const behind = -((x - s0.x) * fx + (z - s0.z) * fz);
      if (behind < 0.2 || behind > K.back) continue;
      const w = (0.2 * Math.sin(behind * 0.7 + 0.4) + 0.1 * Math.sin(behind * 1.9)) * ss(0, 2.5, behind);
      x += -fz * w;
      z += fx * w;
      const dt = -r * cyc - 5;
      pre.push({
        g: s.g,
        t0: s.t0 + dt,
        t1: s.t1 + dt,
        x,
        z,
        a: s.a + rot,
        pre: true,
        fade: 1 - ss(K.back - 1.5, K.back, behind) * 0.7,
      });
    }
  return pre.concat(live);
}

function noiseTile(seed) {
  const N = 256,
    A = new Float32Array(N * N);
  const per = (x, y, p, s) => {
    const i = Math.floor(x),
      j = Math.floor(y);
    let u = x - i,
      v = y - j;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    const w = (q) => ((q % p) + p) % p,
      a = hash(w(i), w(j), s),
      b = hash(w(i + 1), w(j), s),
      c = hash(w(i), w(j + 1), s),
      d = hash(w(i + 1), w(j + 1), s);
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  };
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const u = i / N,
        v = j / N;
      A[j * N + i] = clamp(
        (per(u * 8, v * 8, 8, seed) * 0.65 + per(u * 16, v * 16, 16, seed + 1) * 0.35 - 0.5) * 3.4,
        -1,
        1,
      );
    }
  return (x, z, S) => {
    const u = (x / S) * N + 65536,
      v = (z / S) * N + 65536,
      i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j,
      i0 = i & 255,
      i1 = (i + 1) & 255,
      j0 = (j & 255) * N,
      j1 = ((j + 1) & 255) * N;
    return (A[j0 + i0] * (1 - a) + A[j0 + i1] * a) * (1 - b) + (A[j1 + i0] * (1 - a) + A[j1 + i1] * a) * b;
  };
}

function centreline(L, ds) {
  if (L.length < 3) return null;
  const P = [];
  for (const s of L) {
    const q = P[P.length - 1];
    if (q) {
      const dx = s.x - q.x,
        dz = s.z - q.z,
        al = dx * Math.cos(s.a) + dz * Math.sin(s.a);
      if (al < 0.06) {
        if (Math.hypot(dx, dz) < 0.6) {
          q.n++;
          q.mx += s.x;
          q.mz += s.z;
          continue;
        }
      }
    }
    P.push({ x: s.x, z: s.z, mx: s.x, mz: s.z, n: 1, t: s.t0, a: s.a });
  }
  {
    const q = P[P.length - 1];
    let best = null,
      ba = 0.08;
    for (const s of L) {
      const al = (s.x - q.mx / q.n) * Math.cos(q.a) + (s.z - q.mz / q.n) * Math.sin(q.a);
      if (al > ba && al < 0.6 && s.t0 >= q.t - 1) {
        ba = al;
        best = s;
      }
    }
    if (best) P.push({ x: best.x, z: best.z, mx: best.x, mz: best.z, n: 1, t: Math.max(best.t0, q.t), a: q.a });
  }
  let Q = P.map((p) => [p.mx / p.n, p.mz / p.n, p.t]);
  if (Q.length < 3) return null;
  for (let it = 0; it < 3; it++)
    Q = Q.map((p, i) => {
      if (i === 0 || i === Q.length - 1) return p;
      const a = Q[i - 1],
        b = Q[i + 1];
      return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4, p[2]];
    });
  for (let it = 0; it < 2; it++) {
    const O = [Q[0]];
    for (let i = 0; i < Q.length - 1; i++) {
      const a = Q[i],
        b = Q[i + 1];
      O.push(
        a.map((v, j) => mix(v, b[j], 0.25)),
        a.map((v, j) => mix(v, b[j], 0.75)),
      );
    }
    O.push(Q[Q.length - 1]);
    Q = O;
  }
  const out = [];
  let acc = 0,
    next = 0;
  for (let i = 0; i < Q.length - 1; i++) {
    const a = Q[i],
      b = Q[i + 1],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-6) continue;
    while (next <= acc + l) {
      const u = (next - acc) / l;
      out.push({ x: mix(a[0], b[0], u), z: mix(a[1], b[1], u), t: mix(a[2], b[2], u), s: next });
      next += ds;
    }
    acc += l;
  }
  for (let i = 0; i < out.length; i++) {
    const a = out[Math.max(0, i - 3)],
      b = out[Math.min(out.length - 1, i + 3)],
      l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    out[i].ux = (b.x - a.x) / l;
    out[i].uz = (b.z - a.z) / l;
  }
  return out;
}

function blurBox(A, nx, i0, j0, i1, j1, r) {
  if (r < 1 || i1 <= i0) return;
  r = Math.round(r);
  const w = i1 - i0 + 1,
    h = j1 - j0 + 1,
    T = new Float32Array(w * h),
    inv = 1 / (2 * r + 1);
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < h; j++) {
      const o = (j0 + j) * nx + i0;
      let s = 0;
      for (let i = -r; i <= r; i++) s += A[o + clamp(i, 0, w - 1)];
      for (let i = 0; i < w; i++) {
        T[j * w + i] = s * inv;
        s += A[o + Math.min(w - 1, i + r + 1)] - A[o + Math.max(0, i - r)];
      }
    }
    for (let i = 0; i < w; i++) {
      let s = 0;
      for (let j = -r; j <= r; j++) s += T[clamp(j, 0, h - 1) * w + i];
      for (let j = 0; j < h; j++) {
        A[(j0 + j) * nx + i0 + i] = s * inv;
        s += T[Math.min(h - 1, j + r + 1) * w + i] - T[Math.max(0, j - r) * w + i];
      }
    }
  }
}

function wall(r, e = 0.22) {
  if (r <= 0) return 1;
  if (r >= 1) return 0;
  const g = 1 / (1 - e);
  if (r < e) return 1 - (g * r * r) / (2 * e);
  if (r > 1 - e) {
    const q = 1 - r;
    return (g * q * q) / (2 * e);
  }
  return 1 - g * (r - e / 2);
}
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function buildTrench(B, { makeCache, route, M, over = {}, legs = null, table = STEPS, shared = false }) {
  const K = { ...SHAPE, ...over },
    T0 = performance.now(),
    R = rng(K.seed),
    N1 = noiseTile(K.seed * 13 + 1),
    N2 = noiseTile(K.seed * 13 + 5);
  const rr_ = (a, b) => a + (b - a) * R(),
    gs = () => (R() + R() + R() - 1.5) * 1.4;
  const steps = plan(K, route, M, table);
  const cs = B.cell,
    TS = cs * 32;
  let l = 0,
    r = 0,
    t = 0,
    b = 0;
  const m = 0.35;
  for (const s of steps.slice().sort((p, q) => Math.abs(p.t0 - 8) - Math.abs(q.t0 - 8))) {
    const L2 = Math.max(l, Math.ceil((B.x0 - (s.x - m)) / TS)),
      R2 = Math.max(r, Math.ceil((s.x + m - B.x0) / TS) - B.tnx),
      T2 = Math.max(t, Math.ceil((B.z0 - (s.z - m)) / TS)),
      D2 = Math.max(b, Math.ceil((s.z + m - B.z0) / TS) - B.tnz);
    if (
      (B.tnx + L2 + R2) * (B.tnz + T2 + D2) > Math.max(3600, B.tnx * B.tnz) ||
      Math.max(B.tnx + L2 + R2, B.tnz + T2 + D2) > Math.max(110, B.tnx, B.tnz)
    ) {
      s.drop = true;
      continue;
    }
    l = L2;
    r = R2;
    t = T2;
    b = D2;
  }
  const tnx = B.tnx + l + r,
    tnz = B.tnz + t + b,
    nx = tnx * 32,
    nz = tnz * 32,
    x0 = B.x0 - l * TS,
    z0 = B.z0 - t * TS,
    NC = nx * nz,
    NT = tnx * tnz;
  const cx = (i) => x0 + (i + 0.5) * cs,
    cz = (j) => z0 + (j + 0.5) * cs;
  const each = (xa, za, xb, zb, f) => {
    const i0 = Math.max(1, Math.floor((xa - x0) / cs)),
      i1 = Math.min(nx - 2, Math.ceil((xb - x0) / cs)),
      j0 = Math.max(1, Math.floor((za - z0) / cs)),
      j1 = Math.min(nz - 2, Math.ceil((zb - z0) / cs));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(cx(i), cz(j), j * nx + i);
  };
  const at2 = (x, z) => {
    const i = Math.floor((x - x0) / cs),
      j = Math.floor((z - z0) / cs);
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i;
  };
  const samp = legs ? legSampler(legs) : null;
  const Z = B.zone?.r > 0 ? B.zone : { x: M.impact[0], z: M.impact[1], r: 0.7 };
  const zs = Z.r / 0.7,
    keep0 = K.keep0 * zs,
    keep1 = K.keep1 * zs,
    host0 = K.host0 * zs,
    host1 = K.host1 * zs;
  const keep = (x, z) => 1 - ss(keep0, keep1, Math.hypot(x - Z.x, z - Z.z));
  const hostK = (x, z) => 1 - ss(host0, host1, Math.hypot(x - Z.x, z - Z.z));
  const ops = [];
  const SIM = globalThis.__pwsim?.bake ? globalThis.__pwsim : null;
  let owner = null,
    owner2 = null;
  const gone = (p) => !!SIM && !!p && !p.ghost && SIM.inSpan(p.m[0].t0);
  const stamp = (t, dur, o = {}) => {
    const s = { t, dur: Math.max(dur, 0.03), k: [], d: [], u: [], c: [], l: [], h: null, ...o };
    if (gone(owner) || gone(owner2)) s.gone = true;
    ops.push(s);
    return s;
  };
  const put = (s, k, d, u, c, lo) => {
    s.k.push(k);
    s.d.push(d);
    s.u.push(u);
    s.c.push(c);
    s.l.push(lo);
  };
  const FD = new Float32Array(NC);
  const prints = [],
    furrows = [],
    runs = [];
  let nCr = 0;
  const inS = steps.filter((s) => !s.drop && s.t0 <= M.push + 0.02);
  const outS = steps.filter((s) => !s.drop && s.t0 >= M.clear - 1.2 && s.t1 > M.clear + 0.5);
  const go = outS.find((s) => s.t1 - s.t0 < 0.5 && s.t0 > M.clear),
    tg = go ? go.t0 : M.clear;
  const exitS = outS.filter((s) => s.t0 >= tg - 0.05 && s.t0 < K.exit1 + 0.3);
  for (const [L, out] of [
    [inS, false],
    [outS, true],
  ]) {
    let LL = L;
    if (out) {
      const stood = L.filter((s) => s.t0 < tg - 0.05);
      LL = L.filter((s) => s.t0 >= tg - 0.05);
      if (stood.length && LL.length) {
        const mx = stood.reduce((a, s) => a + s.x, 0) / stood.length,
          mz = stood.reduce((a, s) => a + s.z, 0) / stood.length;
        LL = [{ g: 2, t0: tg - 0.3, t1: tg - 0.1, x: mx, z: mz, a: LL[0].a, ghost: true }, ...LL];
      }
    }
    const C = centreline(LL, 0.04) || [];
    const proj = (x, z) => {
      let bi = -1,
        bd = 1e9;
      for (let i = 0; i < C.length; i++) {
        const d = (C[i].x - x) ** 2 + (C[i].z - z) ** 2;
        if (d < bd) {
          bd = d;
          bi = i;
        }
      }
      return bi;
    };
    const pits = [],
      last = [null, null, null, null];
    for (const s of LL) {
      if (s.ghost) {
        pits.push({ x: s.x, z: s.z, t: s.t0, ghost: true, a: s.a, F: 0.05, T: 0.05, W: 0.05, m: [s] });
        continue;
      }
      s.prev = last[s.g];
      last[s.g] = s;
      s.live = !!samp && !s.pre && s.t0 >= 0 && s.t0 < samp.end - 0.2;
      if (s.live) {
        let d = 0;
        for (const u of [0.25, 0.5, 0.75])
          d = Math.max(d, samp(s.g, Math.min(samp.end, s.t0 + Math.min(0.8, s.t1 - s.t0) * u))[4]);
        s.sole = d;
        const q = samp(s.g, Math.min(samp.end, s.t0 + Math.min(0.4, (s.t1 - s.t0) / 2)), []);
        s.cx = mix(s.x, q[0], 0.8);
        s.cz = mix(s.z, q[1], 0.8);
      }
      let h = null,
        bd = 1e9;
      for (const p of pits) {
        if (p.ghost) continue;
        const g = Math.hypot(p.x0 - s.x, p.z0 - s.z),
          dur = s.t1 - s.t0;
        const pair =
          s.g >= 2 && p.m[0].g < 2 && p.m.length === 1 && s.t0 - p.t < 1.2 && dur < 0.6 && p.m[0].t1 - p.m[0].t0 < 0.6;
        const lim = pair ? K.merge : 0.09;
        if (g < lim && g < bd) {
          bd = g;
          h = p;
        }
      }
      if (h) {
        h.m.push(s);
        continue;
      }
      pits.push({ x0: s.x, z0: s.z, x: s.x, z: s.z, t: s.t0, m: [s], out });
    }
    let lastKind = -1,
      bag = [],
      jbag = [];
    for (const p of pits) {
      if (p.ghost) continue;
      const s = p.m[0];
      const mx = p.m.reduce((a, q) => a + q.x, 0) / p.m.length,
        mz = p.m.reduce((a, q) => a + q.z, 0) / p.m.length;
      p.x = mix(s.x, mx, 0.8);
      p.z = mix(s.z, mz, 0.8);
      p.off = Math.max(...p.m.filter((q) => q.t0 < s.t1 + 0.6).map((q) => q.t1));
      p.stand = s.pre ? 0 : ss(0.4, 0.7, Math.max(...p.m.map((q) => q.t1 - q.t0)));
      let a = s.a,
        sweep = null,
        entry = 0.2;
      if (s.live && s.t0 > 0.3) {
        const tA = Math.max(s.prev ? s.prev.t1 : s.t0 - 0.4, s.t0 - 0.8, 0);
        sweep = [];
        for (let tt = tA; tt <= s.t0 + 1e-6; tt += 1 / 60) {
          const q = samp(s.g, tt, []);
          sweep.push([q[2], q[3], tt, q[4]]);
        }
        let far = null;
        for (let i = sweep.length - 1; i >= 0; i--) {
          const q = sweep[i],
            d = Math.hypot(q[0] - s.x, q[1] - s.z);
          far = q;
          if (d > 0.2) break;
        }
        if (far) {
          entry = Math.hypot(far[0] - s.x, far[1] - s.z);
          if (entry > 0.06) a = s.a + clamp(wrapA(Math.atan2(s.z - far[1], s.x - far[0]) - s.a), -0.35, 0.35) * 0.8;
        }
        entry = Math.hypot(sweep[0][0] - s.x, sweep[0][1] - s.z);
      } else if (s.prev) entry = Math.hypot(s.prev.x - s.x, s.prev.z - s.z);
      else entry = 0.8;
      p.sweep = sweep;
      p.entry = entry;
      p.a = a + gs() * 0.12 * K.vary;
      p.ca = Math.cos(p.a);
      p.sa = Math.sin(p.a);
      p.i = proj(p.x, p.z);
      p.ex = out ? 1 - ss(K.exit1 - 0.2, K.exit1 + 0.4, p.t) : 0;
      if (!out && exitS.length) {
        let dm = 9;
        for (const o of exitS) dm = Math.min(dm, Math.hypot(o.x - p.x, o.z - p.z));
        p.ex = 1 - ss(0.2, 0.5, dm);
      }
      const ex = K.eye[0] - p.x,
        ez = K.eye[1] - p.z,
        el = Math.hypot(ex, ez) || 1;
      p.face = (-ex * p.sa + ez * p.ca) / el;
      p.away = Math.abs(p.face) > 0.15 ? -Math.sign(p.face) : R() < 0.5 ? 1 : -1;
      p.soft = clamp(R() * 0.9 + 0.5 * N1(p.x, p.z, 9) + 0.05, 0, 1);
      const v = (q) => 1 + (R() * 2 - 1) * q * K.vary;
      const stride = ss(0.12, 0.6, entry);
      if (!bag.length) bag = [0, 0, 1, 1, 2];
      let ki = Math.floor(R() * bag.length);
      if (bag[ki] === lastKind) {
        const o = bag.findIndex((q) => q !== lastKind);
        if (o >= 0) ki = o;
      }
      p.kind = lastKind = bag.splice(ki, 1)[0];
      const kv = (a, b, c) => mix(1, [a, b, c][p.kind], Math.min(1.3, K.vary));
      p.W = K.W * v(0.13) * kv(0.9, 1.12, 0.97) * mix(1, K.exitW, out ? p.ex : 0);
      p.F = K.front * v(0.18) * kv(0.9, 1.15, 1.0);
      p.T = K.tail * v(0.25) * kv(0.85, 1.2, 1.05) * mix(0.5, 1, stride);
      p.kd = kv(1.04, 1.0, 0.92);
      if (p.stand < 0.3 && K.jit > 0) {
        if (!jbag.length) {
          const q = R(),
            m = rr_(0.6, 1.15);
          jbag = (q < 0.4 ? [1, -1] : q < 0.65 ? [1, 0.2, -1] : q < 0.85 ? [0.8, -1, 0.1] : [-0.3, 0.6]).map(
            (c) => c * m,
          );
        }
        const cc = jbag.shift();
        const ja = (cc + gs() * 0.25) * K.jit * mix(0.4, 1, ss(0.5, 0.75, entry)),
          jb = gs() * K.jit * 0.25;
        p.x += p.ca * ja - p.sa * jb;
        p.z += p.sa * ja + p.ca * jb;
      }
      let span = 0;
      for (const q of p.m) span = Math.max(span, Math.abs((q.x - p.x) * p.ca + (q.z - p.z) * p.sa));
      p.F += Math.min(0.01, span * 0.3);
      p.T += Math.min(0.02, span * 0.5);
      let d = K.depth * v(0.07) * p.kd;
      const sole = s.live ? Math.max(...p.m.map((q) => q.sole ?? 0.2)) : K.sole0;
      const more = clamp(sole - 0.11, 0, 0.05) * K.follow;
      d += more;
      if (s.live) d = Math.min(d, sole + K.seat);
      p.d = clamp(d, K.dMin * Math.min(1, p.kd), K.dMax + more) * (s.fade ?? 1);
      p.cap = K.dMax + more + 0.004;
    }
    for (const p of pits) {
      if (p.ghost) continue;
      p.nb = [];
      let prev = null,
        best = 1e9;
      for (const o of pits) {
        if (o === p) continue;
        const ex = p.x - o.x,
          ez = p.z - o.z,
          g = Math.hypot(ex, ez);
        if (g > K.link) continue;
        if (!o.ghost && g < 0.4) p.nb.push(o);
        const al = ex * p.ca + ez * p.sa,
          ac = Math.abs(-ex * p.sa + ez * p.ca);
        if (al > 0.08 && ac < 0.22 && o.t < p.t + 0.5 && (o.ghost ? o.t < p.t : true)) {
          const sc = al + ac * 2.5 + (o.t > p.t ? 0.15 : 0);
          if (sc < best) {
            best = sc;
            prev = o;
          }
        }
        if (al > 0.05 && ac < 0.14 && !o.ghost) {
          p.T = Math.min(p.T, Math.max(0.09, al * K.room - o.F));
          p.gap = Math.min(p.gap ?? 9, al);
          o.ahead = Math.min(o.ahead ?? 9, al);
        }
      }
      p.prev = prev;
      if (prev && !prev.ghost && K.aim > 0) {
        const to = Math.atan2(p.z - prev.z, p.x - prev.x);
        p.a += clamp(wrapA(to - p.a), -0.5, 0.5) * K.aim;
        p.ca = Math.cos(p.a);
        p.sa = Math.sin(p.a);
      }
      if (!p.m[0].pre && K.hold < 1) {
        let off = p.stand > 0.5 ? Math.max(...p.m.map((q) => q.t1)) : p.off,
          wait = p.stand > 0.5;
        for (let it = 0; it < 3; it++)
          for (const q of LL)
            if (
              !q.ghost &&
              !q.pre &&
              q.t1 - q.t0 > 0.6 &&
              q.t0 < off + 0.8 &&
              q.t1 > off - 1e-3 &&
              Math.min(...p.m.map((o) => Math.hypot(q.x - o.x, q.z - o.z))) < (wait ? 0.2 : 0.11) &&
              !p.m.includes(q)
            ) {
              off = Math.max(off, q.t1);
              wait = true;
            }
        if (wait) {
          p.held = true;
          p.off = off;
        } else if (K.close > 0 && p.t > 0) p.shut = true;
      }
      const crowd = p.nb.filter((o) => o.t < p.t && Math.hypot(o.x - p.x, o.z - p.z) < 0.16).length;
      if (crowd) {
        p.W *= 0.85;
        p.F *= 0.8;
        p.T *= 0.8;
        p.d *= 0.7;
      }
    }
    for (const p of pits) {
      if (p.ghost) continue;
      owner = p;
      const ph = [R() * 6.28, R() * 6.28, R() * 6.28],
        ox = R() * 20,
        oz = R() * 20;
      const toeK = K.toes * rr_(0.6, 1.2) * mix(1.2, 0.7, p.soft);
      const toes = [-1.3, -0.45, 0.45, 1.3].map((a) => [a + gs() * 0.08, rr_(0.6, 1.3)]);
      const wedges = [];
      const nw = 1 + (R() < 0.6 ? 1 : 0);
      for (let i = 0; i < nw; i++) wedges.push([R() * 6.28, rr_(0.35, 0.65), rr_(0.6, 1.2) * K.slump]);
      const lop = gs() * 0.06 * K.vary,
        bend = gs() * 0.008 * K.vary;
      const NA = 72,
        TO = new Float32Array(NA + 1),
        TF = new Float32Array(NA + 1);
      for (let q = 0; q <= NA; q++) {
        const th = (q / NA) * 6.28318 - Math.PI;
        let o =
          K.vary *
            (0.07 * Math.sin(2 * th + ph[0]) + 0.06 * Math.sin(3 * th + ph[1]) + 0.035 * Math.sin(5 * th + ph[2])) +
          lop * Math.sin(th);
        if (Math.abs(th) < 2.1) {
          for (const [ta, tk] of toes) o += 0.12 * toeK * tk * Math.exp(-(((th - ta) / 0.28) ** 2));
          o -= 0.05 * toeK * (1 - ss(1.5, 2.1, Math.abs(th)));
        }
        let f = 0;
        for (const [wa, ww, wm] of wedges) {
          const mm = Math.exp(-((wrapA(th - wa) / ww) ** 2)) * wm;
          o += 0.18 * mm;
          f = Math.max(f, mm);
        }
        TO[q] = o;
        TF[q] = Math.min(1, f);
      }
      const PADS = [
        [0.022, 0.009, 0.011],
        [0.022, -0.009, 0.011],
        [0.004, 0.016, 0.01],
        [0.004, -0.016, 0.01],
        [-0.016, 0, 0.014],
      ];
      const padK = K.pads * rr_(0.6, 1.2) * mix(1.2, 0.7, p.soft);
      const tOn = p.m[0].pre ? -5 : p.t - K.lead;
      const held = !!p.held;
      const shut = !!p.shut && !(K.hold > 0);
      const S = shut
        ? stamp(p.off - 0.03, K.open)
        : stamp(tOn, K.press, held || p.shut ? { h: [], t2: p.off, d2: held ? 0.2 : K.open } : {});
      const E = Math.max(p.T, p.F) * 1.3 + 0.03,
        fl = K.floor * mix(1.15, 0.8, p.soft) * (p.kind === 0 ? 1.1 : 0.95),
        soft = mix(0.0, 0.25, p.soft);
      p.F = Math.min(p.F, Math.max(p.W * 0.8, (p.ahead ?? 9) * 0.24));
      const HB = Math.min(
          p.W * K.heel * rr_(0.8, 1.35) * (p.kind === 1 ? 1.15 : 1),
          Math.max(p.W * 0.7, (p.gap ?? 9) * 0.24),
        ),
        tEndD = p.prev ? K.drag * 1.05 : 0.012,
        tW = p.W * K.tailW * rr_(0.8, 1.2),
        tK = K.ramp * rr_(0.8, 1.25) * (p.kind === 1 ? 0.8 : p.kind === 0 ? 1.25 : 1);
      p.S = S;
      p.HB = HB;
      p.bend = bend;
      const lumps = [];
      for (let i = 0, n = 2 + Math.floor(R() * 3) + (p.kind === 2 ? 2 : 0); i < n; i++) {
        const th = R() * 6.28,
          q = rr_(0.15, 0.7);
        lumps.push([
          Math.cos(th) * q * (Math.cos(th) < 0 ? HB : p.F),
          Math.sin(th) * q * p.W,
          rr_(0.008, 0.014),
          rr_(0.006, 0.014) * K.grit * (p.kind === 2 ? 1.4 : 1),
        ]);
      }
      const prof = (r, sf) => {
        const u = clamp((r - fl) / (1 - fl), 0, 1);
        return mix(wall(u, 0.14), (1 - u) * (1 - u) * (1 + 0.6 * u), sf);
      };
      each(p.x - E, p.z - E, p.x + E, p.z + E, (x, z, k) => {
        const dx = x - p.x,
          dz = z - p.z,
          A = dx * p.ca + dz * p.sa;
        let Bv = -dx * p.sa + dz * p.ca;
        const back = A < 0 ? -A / p.T : 0;
        if (back > 1.1 || A > p.F * 1.5) return;
        Bv -= bend * back * back * 2;
        if (Math.abs(Bv) > p.W * 1.5) return;
        const n1 = N1(x + ox, z + oz, 0.5),
          n2 = N2(x + oz, z + ox, 0.22);
        const u = A / (A < 0 ? HB : p.F),
          v = Bv / p.W,
          r0 = Math.sqrt(u * u + v * v);
        let d = 0,
          rr = 2,
          fill = 0,
          inW = 0,
          pk = 0;
        if (r0 < 1.5) {
          const th = Math.atan2(v, u),
            fa = ((th + Math.PI) / 6.28318) * NA,
            ia = Math.min(NA - 1, fa | 0),
            fr = fa - ia;
          const o = TO[ia] + (TO[ia + 1] - TO[ia]) * fr;
          fill = TF[ia] + (TF[ia + 1] - TF[ia]) * fr;
          rr = Math.max(0, r0 / (1 + o) + K.rough * (0.1 * n1 * Math.min(1, r0 * 1.4) + 0.07 * n2 * ss(0.6, 1.0, r0)));
          if (rr < 1) {
            d = p.d * prof(rr, Math.min(0.8, soft + 0.55 * fill)) * (1 - 0.22 * fill * ss(0.1, 0.45, rr));
            inW = Math.sin(Math.PI * clamp((rr - fl) / (1 - fl), 0, 1));
          }
        }
        if (A < 0 && back < 1) {
          const s = clamp(back, 0, 1),
            fall = Math.pow(1 - ss(0.1, 1, s), tK);
          const dc = mix(tEndD * (1 - 0.35 * s) * (1 - ss(0.8, 1, s) * 0.5), p.d * 0.75, fall);
          const w = mix(K.dragW * 0.9, tW, Math.pow(1 - s, 1.7)) * (1 + 0.15 * K.rough * n1);
          const r = Math.abs(Bv) / w;
          if (r < 1) {
            const dt = dc * (1 - r * r) * (1 - 0.4 * r);
            pk = ss(0.35, 0.85, fall);
            if (dt > d) inW = Math.max(inW * 0.5, Math.sin(Math.PI * r) * (1 - 0.5 * s));
            d = Math.max(d, dt);
          }
        }
        if (d <= 0) return;
        const deep = clamp(d / p.d, 0, 1);
        d +=
          K.rough *
          (0.008 * N2(z + ox, x - oz, 0.6) + 0.007 * n2 * ss(0.5, 0.9, deep) + 0.004 * N1(x - oz, z + ox, 0.25)) *
          ss(0.002, 0.02, d) *
          (0.4 + 0.6 * deep);
        let lump = 0;
        if (rr < 1 && K.grit > 0) {
          const g1 = N2(x * 1.3 + oz, z * 1.3 - ox, 0.2),
            g2 = N1(z - ox, x + oz, 0.3);
          d += K.grit * (0.005 * g1 + 0.006 * g2) * (0.5 + 0.5 * inW) * ss(0.0, 0.015, d);
          for (const [la, lb, lr, lh] of lumps) {
            const q = ((A - la) ** 2 + (Bv - lb) ** 2) / (lr * lr);
            if (q < 1) lump = Math.max(lump, lh * (1 - q) * (1 - q * 0.5));
          }
          d -= lump * ss(0.01, 0.04, d);
        }
        if (padK > 0 && rr < 0.6) {
          let mm = 0;
          for (const [pa, pb, pr2] of PADS) {
            const q = ((A - pa) ** 2 + (Bv - pb) ** 2) / (pr2 * pr2);
            if (q < 5) mm = Math.max(mm, Math.exp(-q));
          }
          d += padK * (mm - 0.6) * (1 - ss(0.35, 0.6, rr));
        }
        if (K.ridge > 0) {
          const dist = Math.hypot(dx, dz);
          if (dist > 0.03)
            for (const o2 of p.nb) {
              const span = Math.hypot(o2.x - p.x, o2.z - p.z);
              if (span > 0.3) continue;
              const mid = 1 - Math.abs(Math.hypot(x - o2.x, z - o2.z) - dist) / (span * 0.5);
              if (mid > 0) d *= 1 - K.ridge * mid * mid * (3 - 2 * mid) * ss(0.03, 0.06, dist);
            }
        }
        if (d < 0.0006) return;
        d = Math.min(d, p.cap);
        const comp = (0.6 + 0.25 * ss(0.5, 0.85, deep)) * Math.max(1 - ss(0.95, 1.1, rr), pk * 0.8);
        const loose = clamp(
          0.45 * inW +
            0.5 * fill * (1 - Math.min(rr, 1) * 0.5) +
            0.4 * ss(0.6, 0.85, rr) * (1 - ss(0.92, 1, rr)) * ss(-0.4, 0.4, n2 + 0.3 * n1) +
            lump * 60,
          0,
          1,
        );
        put(S, k, d, 0, comp, loose);
        if (S.h) S.h.push(K.hold);
        if (d > FD[k]) FD[k] = d;
      });
      if (held || p.shut)
        for (const q of p.m) {
          if (q.pre) continue;
          const hx = q.cx ?? q.x,
            hz = q.cz ?? q.z,
            H = stamp(q.t0 - K.lead, K.press, { end: p.off }),
            ch = K.collar * rr_(0.8, 1.2),
            co = R() * 9;
          each(hx - 0.11, hz - 0.11, hx + 0.11, hz + 0.11, (x, z, k) => {
            const g0 = Math.hypot(x - hx, z - hz);
            if (g0 > 0.1) return;
            const g = g0 + 0.012 * N1(x + co, z, 0.4);
            const d = K.shaft * (1 - ss(0.006, 0.02, g0));
            const u =
              ch *
              ss(0.008, 0.03, g) *
              (1 - ss(0.035, 0.095, g)) *
              (1 - ss(0.08, 0.1, g0)) *
              clamp(0.85 + 0.5 * N2(x, z + co, 0.3), 0.3, 1.3);
            if (d > 0.001 || u > 0.0008) put(H, k, d, u, 0, 0.6 * ss(0.001, 0.006, u + d));
          });
        }
      prints.push(p);
    }
    const TD = new Float32Array(NC),
      TI = new Int32Array(NC).fill(-1),
      SEG = new Uint8Array(NC);
    let nB = 0,
      nD = 0;
    pits.forEach((p, pi) => {
      const o = p.prev;
      owner = p;
      owner2 = o;
      if (p.ghost || !o || !(K.drag > 0)) return;
      const ax = o.x,
        az = o.z;
      const bx = p.x - p.ca * p.T * 0.75 - p.sa * p.bend * 1.1,
        bz = p.z - p.sa * p.T * 0.75 + p.ca * p.bend * 1.1;
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.06) return;
      const ux = (bx - ax) / len,
        uz = (bz - az) / len;
      let bend = gs() * 0.008;
      if (p.sweep && p.sweep.length > 3) {
        let bq = null,
          bd = 1e9;
        for (const q of p.sweep) {
          const s = ((q[0] - ax) * ux + (q[1] - az) * uz) / len;
          if (Math.abs(s - 0.5) < bd) {
            bd = Math.abs(s - 0.5);
            bq = q;
          }
        }
        if (bq && bd < 0.2) {
          const ac = -(bq[0] - ax) * uz + (bq[1] - az) * ux;
          if (Math.abs(ac) < 0.15) bend = clamp(ac * 0.2, -0.012, 0.012) + bend * 0.5;
        }
      }
      const dk = K.drag * rr_(0.75, 1.2) * mix(1, 0.6, p.stand) * (p.m[0].fade ?? 1),
        wk = K.dragW * rr_(0.8, 1.2),
        ph = R() * 9,
        u0b = clamp((o.F + 0.03) / len, 0.2, 0.75),
        dip = mix(u0b, 0.85, rr_(0.25, 0.75));
      const brk = R() + (nB < nD * K.breaks ? -0.25 : 0.25) < K.breaks ? 1 : K.dragV * rr_(0.4, 1.2),
        bw = clamp(rr_(0.035, 0.06) / len, 0.12, 0.3);
      nD++;
      if (brk === 1) nB++;
      const n = Math.max(4, Math.ceil(len / 0.012)),
        P = [];
      for (let i = 0; i <= n; i++) {
        const u = i / n,
          w = bend * Math.sin(Math.PI * u) + 0.003 * Math.sin(u * 7 + ph) * Math.sin(Math.PI * u);
        P.push([ax + ux * len * u - uz * w, az + uz * len * u + ux * w, u]);
      }
      const tEnd = p.m[0].pre ? -5 : p.t - K.lead,
        dur = clamp(len / 3.5, 0.06, 0.25);
      const segs = Math.max(1, Math.ceil(n / 6)),
        SS = [];
      const late = p.held || o.held;
      for (let q = 0; q < segs; q++)
        SS.push(
          stamp(
            p.m[0].pre ? -5 : late ? Math.max(p.held ? p.off : 0, o.held ? o.off : 0) : tEnd - dur * (1 - q / segs),
            late ? 0.2 : 0.06,
          ),
        );
      const cells = [];
      for (let i = 0; i < n; i++) {
        const [px, pz, u0] = P[i],
          [qx, qz, u1] = P[i + 1],
          sx = qx - px,
          sz = qz - pz,
          sl2 = sx * sx + sz * sz || 1e-9,
          E = wk * 1.6 + 0.01;
        each(Math.min(px, qx) - E, Math.min(pz, qz) - E, Math.max(px, qx) + E, Math.max(pz, qz) + E, (x, z, k) => {
          const f = clamp(((x - px) * sx + (z - pz) * sz) / sl2, 0, 1),
            ex = x - px - sx * f,
            ez = z - pz - sz * f,
            u = u0 + (u1 - u0) * f;
          const env =
            Math.max(0, 1 - brk * 1.15 * Math.exp(-(((u - dip) / bw) ** 2))) * (1 + 0.15 * Math.sin(u * len * 25 + ph));
          if (env < 0.05) return;
          const w = wk * (0.55 + 0.5 * env + 0.2 * ss(0.6, 1, u)) * (1 + 0.2 * N1(x + ph, z, 0.6));
          const r = Math.hypot(ex, ez) / w;
          if (r >= 1) return;
          const ac = (-ex * sz + ez * sx) / Math.sqrt(sl2) / w;
          const groove = 0.92 + 0.08 * Math.cos(ac * 6 + ph + u * 3);
          const d =
            dk *
            env *
            mix(0.6, 1, ss(u0b - 0.1, u0b + 0.25, u)) *
            groove *
            (1 - r * r) *
            (1 - 0.3 * r * r) *
            (1 + 0.12 * N2(x, z + ph, 0.3));
          if (TI[k] !== pi) {
            TI[k] = pi;
            TD[k] = 0;
            cells.push(k);
          }
          if (d > TD[k]) {
            TD[k] = d;
            SEG[k] = Math.min(segs - 1, Math.floor((i / n) * segs));
          }
        });
      }
      for (const k of cells) {
        const d = TD[k];
        if (d < 0.0008) continue;
        put(SS[SEG[k]], k, d, 0, 0, 0.5 * ss(0.001, 0.008, d));
        if (d > FD[k]) FD[k] = d;
      }
      p.link = P;
      if (!p.m[0].pre) furrows.push({ a: [ax, az], b: [bx, bz], t: tEnd - dur, w: wk, d: dk, out });
    });
    owner2 = null;
    const RC = rng(K.seed * 31 + (out ? 7 : 3));
    for (const p of pits) {
      if (p.ghost) continue;
      owner = p;
      const tOff = p.m[0].pre ? -5 : Math.max(p.t + K.press, p.off);
      const S = stamp(tOff, 0.15);
      const rk = K.rim * rr_(0.6, 1.3) * (R() < 0.2 ? 0.4 : 1) * mix(1, K.exitR, p.ex) * (p.m[0].fade ?? 1);
      const side = R() < 0.8 ? p.away : -p.away;
      const arcs = [[side * rr_(0.5, 1.5), rr_(0.5, 0.9), 1]];
      if (R() < 0.6) arcs.push([-side * rr_(0.3, 2.2), rr_(0.3, 0.6), rr_(0.3, 0.7)]);
      const ox = R() * 20,
        oz = R() * 20,
        E = p.T + 0.1;
      each(p.x - E, p.z - E, p.x + E, p.z + E, (x, z, k) => {
        const dx = x - p.x,
          dz = z - p.z,
          A = dx * p.ca + dz * p.sa,
          Bv = -dx * p.sa + dz * p.ca;
        const Wy = p.W,
          Lx = A < 0 ? p.HB * 1.3 : p.F;
        const r0 = Math.hypot(A / Lx, Bv / Wy),
          dist = Math.hypot(A, Bv) || 1e-5;
        const e = (r0 - 1) * Math.min(dist / Math.max(r0, 1e-3), p.W * 1.3);
        if (e < -0.01 || e > 0.08) return;
        const th = Math.atan2(Bv, A);
        let mm = 0;
        for (const [ca, cw, cm] of arcs) mm = Math.max(mm, cm * Math.exp(-((wrapA(th - ca) / cw) ** 2)));
        const n1 = N1(x + ox, z + oz, 0.35),
          n2 = N2(x - oz, z + ox, 0.2);
        const q = (e - 0.016 - 0.006 * n1) / K.rimW,
          prof = Math.exp(-q * q * 2.2);
        let h = rk * mm * prof * clamp(0.7 + 0.8 * n1 + 0.6 * n2, 0, 1.5);
        const ch =
          K.churn *
          (0.8 * n2 + 0.5 * n1 + 0.3) *
          (1 - ss(0.005, 0.05, e)) *
          ss(-0.01, 0.01, e) *
          (0.4 + 0.6 * mm + 0.3) *
          mix(1, 0.6, p.ex);
        h = Math.max(0, h + Math.max(0, ch));
        h = K.rimMax * (1 - Math.exp((-h / K.rimMax) * 1.2));
        h *= 1 - ss(0.002, 0.015, FD[k]);
        const dn = ch < 0 && FD[k] < 0.002 ? -ch * 0.6 : 0;
        if (h > 0.0007 || dn > 0.0007) put(S, k, dn, h, 0, 0.6 * ss(0.001, 0.008, h + dn));
      });
      const nc = Math.floor(
        K.crumbs * (shared ? K.shared : 1) * (RC() < 0.5 ? 0.3 : 1.7) * (0.5 + RC()) * mix(1, 0.6, p.ex) + RC(),
      );
      for (let i = 0; i < nc; i++) {
        const sg = RC() < 0.8 ? side : -side,
          th = sg * (0.2 + 1.6 * RC()),
          far = 0.015 + 0.06 * RC() ** 2;
        const A = Math.cos(th) * (p.F + far),
          Bv = Math.sin(th) * (p.W + far);
        const x = p.x + p.ca * A - p.sa * Bv,
          z = p.z + p.sa * A + p.ca * Bv,
          k0 = at2(x, z);
        const rad = 0.01 + 0.01 * RC() ** 2.5,
          hh = Math.min(0.009, rad * (0.3 + 0.15 * RC())),
          an = RC() * 3.14,
          asp = 1.1 + 0.4 * RC();
        if (k0 < 0 || FD[k0] > 0.003) continue;
        if (p.t > 0 && p.t < 17.5) nCr++;
        const c2 = Math.cos(an),
          s2 = Math.sin(an),
          e2 = rad * asp * 1.3;
        each(x - e2, z - e2, x + e2, z + e2, (px, pz, k) => {
          const u = ((px - x) * c2 + (pz - z) * s2) / (rad * asp),
            v = (-(px - x) * s2 + (pz - z) * c2) / rad;
          const q = Math.hypot(u, v) + 0.2 * N2(px, pz, 0.15);
          if (q >= 1) return;
          const f = 1 - Math.max(q, 0) ** 2;
          const yy = hh * (f * f * 0.6 + f * 0.4) * (1 - ss(0.002, 0.012, FD[k]));
          if (yy > 0.0006) put(S, k, 0, yy, 0, 0.7);
        });
      }
    }
    runs.push({ C, out, pits });
  }
  const byTile = new Map();
  ops.sort((a, b) => a.t - b.t);
  for (const s of ops) {
    if (!s.k.length || s.gone) continue;
    const loc = new Map();
    for (let q = 0; q < s.k.length; q++) {
      const k = s.k[q],
        i = k % nx,
        j = (k / nx) | 0,
        ti = (j >> 5) * tnx + (i >> 5);
      let e = loc.get(ti);
      if (!e) loc.set(ti, (e = []));
      e.push(q, (j & 31) * 32 + (i & 31));
    }
    for (const [ti, e] of loc) {
      let L = byTile.get(ti);
      if (!L) byTile.set(ti, (L = []));
      L.push([s, e]);
    }
  }
  const snaps = [new Uint32Array(1024)],
    keys = new Array(NT);
  const D = new Float32Array(1024),
    U = new Float32Array(1024),
    CP = new Float32Array(1024),
    LO = new Float32Array(1024);
  for (const [ti, L] of byTile) {
    const spans = [];
    for (const [s] of L) {
      if (s.t > -1) spans.push([s.t, s.t + s.dur]);
      if (s.h) spans.push([s.t2, s.t2 + s.d2]);
      if (s.end) spans.push([s.end, s.end + 0.15]);
    }
    const snapAt = (tt) => {
      D.fill(0);
      U.fill(0);
      CP.fill(0);
      LO.fill(0);
      let any = false;
      for (const [s, e] of L) {
        if (tt <= s.t) continue;
        let g = ss(s.t, s.t + s.dur, tt);
        if (s.end) {
          g *= 1 - ss(s.end, s.end + 0.15, tt);
          if (g <= 0) continue;
        }
        const g2 = s.h ? ss(s.t2, s.t2 + s.d2, tt) : 1;
        any = true;
        for (let n = 0; n < e.length; n += 2) {
          const q = e[n],
            o = e[n + 1],
            gg = s.h ? g * mix(s.h[q], 1, g2) : g;
          const d = s.d[q] * gg,
            u = s.u[q] * gg;
          if (d > D[o]) D[o] = d;
          if (u > U[o]) U[o] = u;
          const c = s.c[q] * gg,
            lo = s.l[q] * gg;
          if (c > CP[o]) CP[o] = c;
          if (lo > LO[o]) LO[o] = lo;
        }
      }
      if (!any) return 0;
      const out = new Uint32Array(1024);
      for (let o = 0; o < 1024; o++) {
        const d = D[o],
          u = U[o];
        if (d === 0 && u === 0) continue;
        out[o] = pack(u * (1 - ss(0.003, 0.02, d)) - d, CP[o], LO[o]);
      }
      snaps.push(out);
      return snaps.length - 1;
    };
    const K2 = (keys[ti] = []);
    let last = snapAt(-2),
      lt = -2;
    K2.push(-2, last);
    spans.sort((a, b) => a[0] - b[0]);
    const M2 = [];
    for (const sp of spans) {
      const q = M2[M2.length - 1];
      if (q && sp[0] <= q[1] + 0.1) q[1] = Math.max(q[1], sp[1]);
      else M2.push(sp.slice());
    }
    for (const [a, e] of M2) {
      const f0 = Math.max(-12, Math.floor(a * K.hz)),
        f1 = Math.ceil(Math.min(e, M.t1 + 1) * K.hz);
      if (f0 / K.hz > lt + 1e-6) {
        K2.push(f0 / K.hz, last);
        lt = f0 / K.hz;
      }
      for (let f = f0 + 1; f <= f1; f++) {
        const tt = f / K.hz;
        if (tt <= lt + 1e-6) continue;
        last = snapAt(tt);
        K2.push(tt, last);
        lt = tt;
      }
    }
  }
  const ix = Z.x,
    iz = Z.z;
  const hw = new Float32Array(1024);
  const out = [new Uint32Array(1024)],
    tileOff = new Uint32Array(NT + 1),
    KT = [],
    KI = [],
    fin = new Float32Array(NC);
  const mapB = new Map(),
    mapP = new Map([[0, 0]]);
  const copy = (arr, mp, i, get) => {
    let q = mp.get(i);
    if (q === undefined) {
      q = out.length;
      out.push(get(i));
      mp.set(i, q);
    }
    return q;
  };
  const gB = (i) => B.data.subarray(i * 1024, i * 1024 + 1024),
    gP = (i) => snaps[i];
  const seekP = (K2, tt) => {
    const n = K2.length / 2;
    if (tt <= K2[0]) return [K2[1], K2[1], 0];
    if (tt >= K2[(n - 1) * 2]) return [K2[(n - 1) * 2 + 1], K2[(n - 1) * 2 + 1], 0];
    let q = 0;
    while (K2[(q + 1) * 2] <= tt) q++;
    return [K2[q * 2 + 1], K2[q * 2 + 3], (tt - K2[q * 2]) / (K2[q * 2 + 2] - K2[q * 2])];
  };
  if (SIM) SIM.merge({ snaps, keys, x0, z0, cs, tnx, tnz, pack, H16, uc, ul, seek: (K2, tt) => seekP(K2, tt) });
  const zw = new Float32Array(1024);
  for (let ti = 0; ti < NT; ti++) {
    tileOff[ti] = KT.length;
    const tx = ti % tnx,
      tz = (ti / tnx) | 0,
      i0 = tx * 32,
      j0 = tz * 32,
      bi = tx - l,
      bj = tz - t;
    const bt = bi >= 0 && bj >= 0 && bi < B.tnx && bj < B.tnz ? bj * B.tnx + bi : -1;
    const b0 = bt >= 0 ? B.tileOff[bt] : 0,
      b1 = bt >= 0 ? B.tileOff[bt + 1] : 0,
      K2 = keys[ti];
    let zmin = 0,
      zmax = 0;
    if (Math.hypot(x0 + (i0 + 16) * cs - ix, z0 + (j0 + 16) * cs - iz) < host1 + cs * 24) {
      zmin = 1;
      for (let o = 0; o < 1024; o++) {
        const x = cx(i0 + (o & 31)),
          zz = cz(j0 + (o >> 5)),
          z = (zw[o] = keep(x, zz));
        hw[o] = hostK(x, zz);
        if (z < zmin) zmin = z;
        if (hw[o] > zmax) zmax = hw[o];
      }
    }
    const start = KT.length;
    if (zmax === 0 || (b0 === b1 && !K2)) {
      if (K2 && zmax === 0)
        for (let q = 0; q < K2.length; q += 2) {
          KT.push(K2[q]);
          KI.push(copy(null, mapP, K2[q + 1], gP));
        }
    } else if (
      zmin === 1 ||
      (!K2 && Math.hypot(x0 + (i0 + 16) * cs - ix, z0 + (j0 + 16) * cs - iz) < host0 - cs * 24)
    ) {
      for (let q = b0; q < b1; q++) {
        KT.push(B.keyT[q]);
        KI.push(copy(null, mapB, B.keyI[q], gB));
      }
    } else {
      const T = [];
      for (let q = b0; q < b1; q++) T.push(B.keyT[q]);
      if (K2) for (let q = 0; q < K2.length; q += 2) T.push(K2[q]);
      T.sort((p, q) => p - q);
      let lt = -1e9;
      for (let qi = 0; qi < T.length; qi++) {
        const tt = T[qi];
        if (tt - lt < 0.02 && qi < T.length - 1) continue;
        lt = tt;
        const sb = b1 > b0 ? B.seek(bt, tt) : null,
          sp = K2 ? seekP(K2, tt) : null,
          s = new Uint32Array(1024);
        for (let o = 0; o < 1024; o++) {
          const z = zw[o],
            hk = hw[o];
          let h = 0,
            c = 0,
            lo = 0,
            h2 = 0,
            c2 = 0,
            l2 = 0;
          if (sb && hk > 0) {
            const u = B.data[sb[0] * 1024 + o],
              w = B.data[sb[1] * 1024 + o],
              f = sb[2];
            h = mix(H16(u), H16(w), f);
            c = mix(uc(u), uc(w), f);
            lo = mix(ul(u), ul(w), f);
          }
          if (sp && z < 1) {
            const u = snaps[sp[0]][o],
              w = snaps[sp[1]][o],
              f = sp[2];
            h2 = mix(H16(u), H16(w), f);
            c2 = mix(uc(u), uc(w), f);
            l2 = mix(ul(u), ul(w), f);
          }
          if (z >= 1 && hk >= 1) {
            s[o] = sb ? (sb[2] < 0.5 ? B.data[sb[0] * 1024 + o] : B.data[sb[1] * 1024 + o]) : 0;
            continue;
          }
          const mk = 1 - z,
            mine = h2 * mk,
            host = h * hk;
          if (mine < 0) s[o] = pack(Math.min(host, mine), Math.max(c2 * mk, c * hk), Math.max(l2 * mk, lo * hk));
          else
            s[o] = pack(host < 0 ? host : Math.max(host, mine), Math.max(c * hk, c2 * mk), Math.max(lo * hk, l2 * mk));
        }
        KT.push(tt);
        KI.push(out.length);
        out.push(s);
      }
    }
    if (KT.length > start) {
      const s = out[KI[KI.length - 1]];
      for (let o = 0; o < 1024; o++) fin[(j0 + (o >> 5)) * nx + i0 + (o & 31)] = H16(s[o]);
    }
  }
  tileOff[NT] = KT.length;
  const data = new Uint32Array(out.length * 1024);
  out.forEach((s, i) => data.set(s, i * 1024));
  const res = {
    ...B,
    x0,
    z0,
    cell: cs,
    nx,
    nz,
    tnx,
    tnz,
    tileOff,
    keyT: Float32Array.from(KT.length ? KT : [0]),
    keyI: Uint32Array.from(KI.length ? KI : [0]),
    data,
    final: fin,
    stats: {
      ...(B.stats || {}),
      pwtrench: {
        prints: prints.length,
        crumbs: nCr,
        snaps: out.length,
        mb: +(data.byteLength / 1048576).toFixed(1),
        grid: [tnx, tnz],
        ms: Math.round(performance.now() - T0),
      },
    },
  };
  delete res.chained;
  res.pwTrail = {
    furrow: K.drag,
    furrowW: K.dragW,
    depth: K.depth,
    core: [ix, iz, keep0, keep1],
    furrows: SIM ? furrows.filter((f) => !SIM.inSpan(f.t + 0.1)) : furrows,
    prints: (SIM
      ? SIM.prints(
          prints.filter((p) => !gone(p)),
          table,
        )
      : prints
    ).map((p) => ({ x: p.x, z: p.z, a: p.a, t: p.t, l: p.F, tail: p.T, w: p.W, d: p.d, out: p.out })),
  };
  return makeCache(res);
}
