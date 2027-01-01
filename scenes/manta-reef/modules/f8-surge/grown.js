import { Mesh, MAT, Rng, clamp, ss, lerp3, norm, noise, sub, mad, len, perp, cross, TAU } from './geo.js';
import { MESHES } from './meshes.js';

let LIB = null,
  loading = null;
export function load() {
  return (
    loading ||
    (loading = (async () => {
      const res = await fetch(new URL('../../assets/f8-surge/meshes.bin', import.meta.url));
      if (!res.ok) throw new Error('garden meshes: ' + res.status);
      let buf = await res.arrayBuffer();
      const b = new Uint8Array(buf, 0, 2);
      if (b[0] === 0x1f && b[1] === 0x8b)
        buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      setLib(buf);
    })())
  );
}
export function setLib(buf) {
  LIB = {};
  for (const m of MESHES) {
    const lods = m.lods.map(({ n, t, o }) => ({
      n,
      t,
      P: new Float32Array(buf, o, n * 3),
      N: new Int8Array(buf, o + n * 12, n * 4),
      A: new Uint8Array(buf, o + n * 16, n * 4),
      B: new Int8Array(buf, o + n * 20, n * 4),
      E: new Uint8Array(buf, o + n * 24, n * 4),
      I: new Uint32Array(buf, o + n * 28, t * 3),
    }));
    for (const L of lods) findTufts(L);
    (LIB[m.sp] ||= []).push({ ...m, lods });
  }
}
const sc = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

function findTufts(L) {
  const par = Int32Array.from({ length: L.n }, (_, i) => i),
    f = (x) => {
      while (par[x] !== x) {
        par[x] = par[par[x]];
        x = par[x];
      }
      return x;
    };
  for (let t = 0; t < L.t * 3; t += 3) {
    par[f(L.I[t])] = f(L.I[t + 1]);
    par[f(L.I[t + 1])] = f(L.I[t + 2]);
  }
  const cnt = new Int32Array(L.n);
  for (let i = 0; i < L.n; i++) cnt[f(i)]++;
  L.tuft = new Uint8Array(L.n);
  L.tufts = [];
  const P = (i) => [L.P[i * 3], L.P[i * 3 + 1], L.P[i * 3 + 2]];
  for (let i = 0; i + 11 < L.n; i++) {
    if (cnt[f(i)] !== 12 || L.tuft[i]) continue;
    let c = [0, 0, 0];
    for (let k = 1; k <= 5; k++) c = mad(c, P(i + k), 0.2);
    const ax = norm(sub(P(i + 6), P(i))),
      r = len(sub(P(i + 1), c)) / 0.7;
    if (!(r > 0.002 && r < 0.2)) continue;
    for (let k = 0; k < 12; k++) L.tuft[i + k] = 1;
    L.tufts.push({ i, c, ax, r });
    i += 11;
  }
}
const KIND = { tree: { sp: ['nephthea'], by: 'h', flex: 0.7, ao: 0.5, sun: 0.6 } };
export const has = (k) => !!LIB && !!KIND[k];

function limbInfo(L) {
  if (L.info) return L.info;
  const C = Array.from({ length: 5 }, () => [0, 0, 0, 0, 0]);
  for (const T of L.tufts) {
    const k = clamp(L.E[(T.i + 6) * 4 + 2] - 10, 0, 4);
    C[k][0] += T.c[0];
    C[k][1] += T.c[1];
    C[k][2] += T.c[2];
    C[k][3]++;
  }
  const M = C.map((c) => (c[3] ? [c[0] / c[3], c[1] / c[3], c[2] / c[3]] : null));
  for (const T of L.tufts) {
    const k = clamp(L.E[(T.i + 6) * 4 + 2] - 10, 0, 4);
    C[k][4] += len(sub(T.c, M[k])) / C[k][3];
  }
  const R = C.map((c) => Math.max(0.03, c[4] * 1.4));
  const raw = (k, x, y, z) => {
    const c = M[k],
      r = R[k],
      up = clamp((y - c[1]) / r, -1, 1),
      out = clamp(Math.hypot(x - c[0], y - c[1], z - c[2]) / r, 0, 1.3);
    return 1 + 0.16 * up + 0.22 * (out - 0.72);
  };
  let mean = 0;
  for (const T of L.tufts)
    mean += raw(clamp(L.E[(T.i + 6) * 4 + 2] - 10, 0, 4), T.c[0], T.c[1], T.c[2]) / L.tufts.length;
  const own = (k, x, y, z) => {
    const c = M[k];
    return norm([x - c[0], (y - c[1]) * 0.8, z - c[2]]);
  };
  const sh = [0, 0, 0];
  for (const T of L.tufts) {
    const a = (T.i + 6) * 4,
      o = own(clamp(L.E[a + 2] - 10, 0, 4), T.c[0], T.c[1], T.c[2]);
    for (let e = 0; e < 3; e++) sh[e] += (L.B[a + e] / 127 - o[e]) / L.tufts.length;
  }
  return (L.info = { C: M, R, raw, mean: mean || 1, own, sh });
}

export function grown(kind, R, size, lod, pal, pick, wide = 1, seat = 0) {
  const K = KIND[kind],
    list = K.sp.flatMap((q) => LIB[q] || []);
  let best = null,
    bs = 1e9;
  for (let i = 0; i < 3; i++) R.n();
  for (const m of list) {
    const s = Math.abs(Math.log(size / m[K.by])) + R.n() * 0.35;
    if (s < bs) {
      bs = s;
      best = m;
    }
  }
  if (pick !== undefined) best = list[pick % list.length];
  const L = best.lods[lod > 0.6 ? 0 : 1],
    REF = best.lods[1];
  const s = clamp(size / best[K.by], 0.6, 2.8),
    wd = R.r(0.88, 1.08) * wide,
    sx = s * wd * R.r(0.9, 1.12),
    sy = s * R.r(0.98, 1.08),
    sz = s * wd * R.r(0.7, 1.05);
  const flip = R.n() < 0.5 ? -1 : 1,
    warp = R.r(-0.4, 0.4),
    seed = R.r(0, 60);
  const limbOf = (a) => clamp(L.E[a + 2] - 10, 0, 4),
    fork = best.sp === 'nephthea' ? 0.25 : 0.375;
  const M = new Mesh(L.n + 40000);
  M.G = new Float32Array(M.cap * 3);
  M.ph = 0.5;
  const H = best.h,
    [c0, c1, c2 = c1] = pal;
  const info = limbInfo(L);
  const TR = 0.5 - 0.3 * seat,
    yOf = (hy) => (hy < fork ? hy * TR : fork * TR + ((hy - fork) * (1 - fork * TR)) / (1 - fork));
  const macro = (a, x, y, z) => {
    const g = [(L.B[a] / 127) * flip, L.B[a + 1] / 127, L.B[a + 2] / 127],
      c = info.C[limbOf(a)];
    if (!c) return g;
    const w = 0.4 * ss(fork, fork + 0.25, y / H),
      o = info.own(limbOf(a), x, y, z),
      q = info.sh;
    return norm([
      g[0] * (1 - w) + (o[0] + q[0]) * flip * w,
      g[1] * (1 - w) + (o[1] + q[1]) * w,
      g[2] * (1 - w) + (o[2] + q[2]) * w,
    ]);
  };
  const bough = (a, x, y, z) => {
    const k = limbOf(a),
      c = info.C[k];
    if (!c) return 1;
    return 1 + ss(fork, fork + 0.2, y / H) * (info.raw(k, x, y, z) / info.mean - 1);
  };
  const slim = clamp(0.2 + 0.2 * (s - 1), 0.2, 0.45);
  for (let i = 0; i < L.n; i++) {
    const a = i * 4;
    const ins = L.tuft[i]
      ? 0
      : (L.E[a] / 255) * (lod > 0.6 ? 0.062 : 0.078) * slim * (1 - 0.6 * ss(0.2, 0.9, L.A[a + 2] / 255));
    const x = L.P[i * 3] - (L.N[a] / 127) * ins,
      y = L.P[i * 3 + 1] - (L.N[a + 1] / 127) * ins * 0.5,
      z = L.P[i * 3 + 2] - (L.N[a + 2] / 127) * ins;
    const ao = L.A[a] / 255,
      cav = L.A[a + 1] / 255,
      tip = L.A[a + 2] / 255,
      dead = L.A[a + 3] / 255,
      tone = (L.E[a + 1] - 128) / 128;
    const hy = clamp(y / H, 0, 1);
    let c,
      k = 1 + tone * 0.35;
    const nz = noise(x * 6 + seed, y * 6, z * 6);
    const pol = ss(0.2, 0.9, tip),
      pc = lerp3(c1, c2, ss(0.35, 0.65, nz + tone * 0.8));
    c = lerp3(c0, pc, 0.5 + 0.25 * seat + (0.4 - 0.2 * seat) * pol);
    k *= 0.8 + 0.1 * seat + (0.2 - 0.1 * seat) * ss(0.1, 0.5, hy);
    k *= 0.8 + 0.25 * cav;
    M.set(MAT.FLESH, 0.55 + 0.15 * seat + (0.4 - 0.15 * seat) * pol, 0.35, 0.2 + 0.5 * pol);
    M.ph = 0.5 + 0.3 * ss(0.4, 1, hy);
    M.ao =
      (0.45 + 0.12 * seat + (0.58 - 0.1 * seat) * Math.pow(ao, 0.85)) * (lod > 0.6 ? 1.035 : 1) * bough(a, x, y, z);
    M.sway = yOf(hy);
    M.node = limbOf(a);
    if (dead > 0) c = lerp3(c, [0.2, 0.17, 0.12], dead * 0.25);
    const sp0 = seat ? 1 + 0.3 * seat * (1 - ss(0.2, 0.7, hy)) * ss(0.05, 0.25, hy) : 1;
    let X = x * sx * flip * sp0,
      Y = (y < 0 ? y * 2 : yOf(y / H) * H) * sy,
      Z = z * sz * sp0;
    X += warp * 0.3 * Y * hy;
    const v = M.v(X, Y, Z, (L.N[a] / 127) * flip, L.N[a + 1] / 127, L.N[a + 2] / 127, c, k);
    M.G.set(macro(a, x, y, z), v * 3);
  }
  for (let t = 0; t < L.t * 3; t += 3) {
    if (L.tuft && L.tuft[L.I[t]]) continue;
    flip > 0 ? M.tri(L.I[t], L.I[t + 1], L.I[t + 2]) : M.tri(L.I[t], L.I[t + 2], L.I[t + 1]);
  }
  const sprays = (L) => {
    const extra = [],
      low = [],
      r0 = L.tufts.reduce((q, T) => q + T.r, 0) / Math.max(1, L.tufts.length),
      cell = r0 * 3,
      seenC = new Set();
    const key = (x, y, z) =>
      (Math.floor(x / cell) + 200) * 160000 + (Math.floor(y / cell) + 200) * 400 + Math.floor(z / cell) + 200;
    for (const T of L.tufts) seenC.add(key(T.c[0], T.c[1], T.c[2]));
    for (let i = 6; i < L.n && extra.length < L.tufts.length * 0.3; i += 3) {
      if (L.tuft[i]) continue;
      const x = L.P[i * 3],
        y = L.P[i * 3 + 1],
        z = L.P[i * 3 + 2];
      if (y / H < 0.3 || y / H > 0.75) continue;
      const k = key(x, y, z);
      if (seenC.has(k)) continue;
      seenC.add(k);
      const a = i * 4,
        ax = norm([L.N[a] / 127 + x * 2, L.N[a + 1] / 127 + 0.9, L.N[a + 2] / 127 + z * 2]);
      extra.push({ i: i - 6, c: mad([x, y, z], ax, r0 * (0.5 + 0.4 * seat)), ax, r: r0 * (0.85 + 0.2 * seat) });
    }
    if (seat)
      for (let i = 7; i < L.n && low.length < L.tufts.length * 0.2 * seat; i += 2) {
        if (L.tuft[i]) continue;
        const x = L.P[i * 3],
          y = L.P[i * 3 + 1],
          z = L.P[i * 3 + 2];
        if (y / H < 0.12 || y / H > 0.6) continue;
        const k = key(x + cell * 0.5, y + cell * 0.5, z) + 0.5;
        if (seenC.has(k)) continue;
        seenC.add(k);
        const a = i * 4,
          ax = norm([L.N[a] / 127 + x * 3, L.N[a + 1] / 127 + 0.7, L.N[a + 2] / 127 + z * 3]);
        low.push({ i: i - 6, c: mad([x, y, z], ax, r0 * 1.1), ax, r: r0 * 1.1 });
      }
    return { extra, low };
  };
  if (L.tufts) {
    const hi = lod > 0.6,
      per = hi ? 4 : 3,
      keep = hi ? 0.7 : 0.9;
    M.set(MAT.POLYP, 1, 0.9, 1);
    const tvOf = (T) => noise(T.c[0] * 9 + seed * 1.7, T.c[1] * 9, T.c[2] * 9 + 5);
    let tm = 0,
      tq = 0;
    for (const T of L.tufts) {
      const v = tvOf(T);
      tm += v;
      tq += v * v;
    }
    tm /= Math.max(1, L.tufts.length);
    const tsd = Math.sqrt(Math.max(1e-4, tq / Math.max(1, L.tufts.length) - tm * tm));
    const trOf = (T) => {
      const z = (tvOf(T) - tm) / tsd;
      return clamp(0.75 * Math.pow(2, 0.22 * z + (z > 1.5 ? 0.12 : 0)), 0.55, 1);
    };
    const { extra, low } = sprays(L),
      R0 = Object.assign(Object.create(Rng.prototype), { s: R.s }),
      R1 = new Rng(seed * 97 + 3);
    {
      const ref = L === REF ? extra : sprays(REF).extra;
      for (let i = 0; i < REF.tufts.length + ref.length; i++) if (!(R.n() > 0.9)) for (let j = 0; j < 17; j++) R.n();
    }
    const nA = L.tufts.length + extra.length;
    let ti = -1;
    for (const T of L.tufts.concat(extra, low)) {
      const R = ++ti < nA ? R0 : R1;
      if (R.n() > keep) continue;
      const a = (T.i + 6) * 4,
        hy = clamp(T.c[1] / H, 0, 1),
        tone = (L.E[a + 1] - 128) / 128;
      const nz = noise(T.c[0] * 6 + seed, T.c[1] * 6, T.c[2] * 6);
      const sp0 = seat ? 1 + 0.3 * seat * (1 - ss(0.2, 0.7, hy)) * ss(0.05, 0.25, hy) : 1;
      const Y = yOf(T.c[1] / H) * H * sy,
        c = [T.c[0] * sx * flip * sp0 + warp * 0.3 * Y * hy, Y, T.c[2] * sz * sp0],
        ax = norm([T.ax[0] * flip, T.ax[1], T.ax[2]]),
        r = T.r * s * (hi ? 1.62 : 1.5);
      const ao = (0.5 + 0.55 * Math.pow(L.A[a] / 255, 0.75)) * (hi ? 1.035 : 1) * bough(a, T.c[0], T.c[1], T.c[2]);
      M.trans = trOf(T);
      const pc = sc(lerp3(c1, c2, ss(0.35, 0.65, nz + tone * 0.8)), R.r(0.88, 1.12));
      const g = macro(a, T.c[0], T.c[1], T.c[2]);
      const v0 = M.nv;
      M.sway = yOf(hy);
      M.node = limbOf(a);
      M.ph = 0.5 + 0.5 * ss(0.3, 1, hy) * (0.5 + 0.5 * (L.A[a] / 255));
      const base = mad(c, ax, -r * 0.6),
        U = perp(ax),
        W = cross(ax, U),
        a0 = R.r(0, TAU);
      const dark = sc(lerp3(pc, c0, 0.3), 0.7),
        lite = sc(pc, 1.12);
      M.ao = ao * 0.85;
      M.bud(base, ax, r * 1.4, r * 0.75, dark, sc(pc, 0.95), 4);
      M.ao = ao;
      for (let k = 0; k < (ti < nA ? per : 2); k++) {
        const an = a0 + (k / per) * TAU + R.g() * 0.3,
          sp = R.r(0.5, 1.3);
        const d = norm(mad(mad(ax, U, Math.cos(an) * sp), W, Math.sin(an) * sp));
        const l = r * R.r(1.0, 1.5),
          q = mad(base, d, l);
        M.bud(mad(q, d, -l * 0.75), d, l * 0.8, r * (hi ? 0.45 : 0.5), dark, lite, 3);
      }
      for (let v = v0; v < M.nv; v++) {
        M.G[v * 3] = g[0];
        M.G[v * 3 + 1] = g[1];
        M.G[v * 3 + 2] = g[2];
        const n = norm([
          M.N[v * 3] * 0.5 + g[0] * 0.5 + ax[0] * 0.3,
          M.N[v * 3 + 1] * 0.5 + g[1] * 0.5 + ax[1] * 0.3,
          M.N[v * 3 + 2] * 0.5 + g[2] * 0.5 + ax[2] * 0.3,
        ]);
        M.N[v * 3] = n[0];
        M.N[v * 3 + 1] = n[1];
        M.N[v * 3 + 2] = n[2];
      }
    }
  }
  const h = H * sy,
    C = limbInfo(REF).C,
    nodes = [0, 1, 2, 3, 4].map((k) => ({
      p: [0, h * 0.7, 0],
      root: [0, 0, 0],
      ax: [0, 1, 0],
      kind: 'tree',
      len: h,
      limb: k,
      fork: fork * TR,
      lc: C[k] ? [C[k][0] * sx * flip, C[k][1] * sy, C[k][2] * sz] : [0, h * 0.7, 0],
    }));
  const box = [
    [1e9, 1e9, 1e9],
    [-1e9, -1e9, -1e9],
  ];
  for (const T of REF.tufts) {
    const hy = clamp(T.c[1] / H, 0, 1),
      Y = yOf(T.c[1] / H) * H * sy,
      q = [T.c[0] * sx * flip + warp * 0.3 * Y * hy, Y, T.c[2] * sz],
      r = T.r * s * 2;
    for (let e = 0; e < 3; e++) {
      box[0][e] = Math.min(box[0][e], q[e] - r);
      box[1][e] = Math.max(box[1][e], q[e] + r);
    }
  }
  box[0][1] = 0;
  return { M, h, nodes, box, bake: { dens: 0.6, ao: K.ao, sun: K.sun, flex: K.flex } };
}
