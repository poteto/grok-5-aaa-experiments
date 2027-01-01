import { clamp } from './util.js';

const LEGS = ['FR', 'FL', 'HR', 'HL'];
const legOf = (n) => {
  const s = /L$/.test(n) ? 1 : /R$/.test(n) ? 0 : -1;
  if (s < 0) return -1;
  if (/^(ftoe|metacarpus)/i.test(n)) return s;
  if (/^(htoe|metatarsus)/i.test(n)) return 2 + s;
  return -1;
};

export function readFeet(ctx, tA, tB, tFree = tA) {
  const W = ctx.W || {},
    F = W.fox || ctx.fox,
    H = F?.hero;
  const B = H?.body?.rest?.skinIndex && H.body.boneMatrices ? H.body : F;
  const R = B?.rest,
    top = W.terrain?.height || ctx.height;
  if (!R?.data || !R.skinIndex || !B.boneMatrices || !top) return null;
  const names = (B.bones || []).map((b) => (typeof b === 'string' ? b : b?.name || ''));
  const st = R.stride || 20,
    D = R.data,
    SI = R.skinIndex,
    SW = R.skinWeight;
  const per = [[], [], [], []],
    shin = [[], [], [], []];
  for (let v = 0; v < R.vertexCount; v++) {
    let b = SI[v * 4],
      w = SW ? SW[v * 4] : 1;
    if (SW)
      for (let k = 1; k < 4; k++)
        if (SW[v * 4 + k] > w) {
          w = SW[v * 4 + k];
          b = SI[v * 4 + k];
        }
    const nm = names[b] || '',
      g = legOf(nm);
    if (g >= 0) per[g].push([v, b, /toe/i.test(nm) ? 1 : 0]);
    if (/^(radius|tibia|metacarpus|metatarsus)[LR]$/i.test(nm))
      shin[(/^(tibia|metat)/i.test(nm) ? 2 : 0) + (/L$/.test(nm) ? 1 : 0)].push([v, b]);
  }
  if (per.some((L) => L.filter((q) => q[2]).length < 6)) return null;
  const S = per.map((L) => {
    const k = Math.max(1, Math.floor(L.length / 70));
    return L.filter((_, i) => i % k === 0);
  });
  const SH = shin.map((L) => {
    const k = Math.max(1, Math.floor(L.length / 160));
    return L.filter((_, i) => i % k === 0);
  });
  const HZ = 30,
    N = Math.max(2, Math.ceil((tB - tA) * HZ) + 1),
    T = new Float32Array(N * 16);
  for (let f = 0; f < N; f++) {
    const M = B.boneMatrices(tA + f / HZ);
    for (let g = 0; g < 4; g++) {
      let x = 0,
        z = 0,
        c = 0,
        lo = 1e9;
      for (const [v, b, toe] of S[g]) {
        const o = v * st,
          m = b * 16,
          px = D[o],
          py = D[o + 1],
          pz = D[o + 2];
        const Y = M[m + 1] * px + M[m + 5] * py + M[m + 9] * pz + M[m + 13];
        if (Y < lo) lo = Y;
        if (toe) {
          x += M[m] * px + M[m + 4] * py + M[m + 8] * pz + M[m + 12];
          z += M[m + 2] * px + M[m + 6] * py + M[m + 10] * pz + M[m + 14];
          c++;
        }
      }
      if (!c) return null;
      x /= c;
      z /= c;
      const o = f * 16 + g * 4;
      T[o] = x;
      T[o + 1] = lo;
      T[o + 2] = z;
      T[o + 3] = top(x, z) - lo;
    }
  }
  const fi = (t) => clamp(Math.round((t - tA) * HZ), 0, N - 1);
  const track = (g, t) => {
    const o = fi(t) * 16 + g * 4;
    return [T[o], T[o + 1], T[o + 2], T[o + 3]];
  };
  const speed = (g, f) => {
    const a = Math.max(0, f - 1) * 16 + g * 4,
      b = Math.min(N - 1, f + 1) * 16 + g * 4;
    return (Math.hypot(T[b] - T[a], T[b + 2] - T[a + 2]) * HZ) / 2;
  };
  const ev = (F.contactEvents || ctx.fox?.contactEvents || []).filter(
    (e) => e && e.kind === 'paw' && LEGS.includes(e.leg) && isFinite(e.t0),
  );
  let steps = [];
  for (const e of ev) {
    const t1 = e.t1 ?? e.t0 + 0.2;
    if (t1 < tA + 0.05 || e.t0 > tB - 0.05) continue;
    const g = LEGS.indexOf(e.leg),
      a = Math.max(e.t0, tA),
      b = Math.min(t1, tB),
      p = track(g, (a + b) / 2);
    if (Math.hypot(p[0] - e.x, p[2] - e.z) > 0.12) continue;
    steps.push({
      g,
      leg: e.leg,
      t0: e.t0,
      t1,
      x: p[0],
      z: p[2],
      dir: e.dir ? [e.dir[0], e.dir[e.dir.length - 1]] : null,
    });
  }
  for (let g = 0; g < 4; g++) {
    let a = -1;
    for (let f = 0; f < N; f++) {
      const on = f < N - 1 && speed(g, f) < 0.25 && T[f * 16 + g * 4 + 3] > -0.02;
      if (on && a < 0) a = f;
      if (!on && a >= 0) {
        const t0 = tA + a / HZ,
          t1 = tA + f / HZ;
        if (f - a >= 3 && t0 >= tFree && !steps.some((s) => s.g === g && s.t0 < t1 + 0.05 && s.t1 > t0 - 0.05)) {
          const p = track(g, (t0 + t1) / 2);
          steps.push({ g, leg: LEGS[g], t0, t1, x: p[0], z: p[2], dir: null, found: true });
        }
        a = -1;
      }
    }
  }
  steps.sort((p, q) => p.t0 - q.t0);
  for (const s of steps) {
    const a = fi(Math.max(s.t0, tA) + 0.02),
      b = Math.max(a, fi(Math.min(s.t1, tB) - 0.02));
    let lo = 1e9,
      hi = -1e9,
      x = 0,
      z = 0;
    for (let f = a; f <= b; f++) {
      const o = f * 16 + s.g * 4;
      lo = Math.min(lo, T[o + 3]);
      hi = Math.max(hi, T[o + 3]);
      x += T[o];
      z += T[o + 2];
    }
    const n = b - a + 1;
    s.x = x / n;
    s.z = z / n;
    s.d = lo;
    s.dMax = hi;
    {
      const M = B.boneMatrices(clamp((Math.max(s.t0, tA) + Math.min(s.t1, tB)) / 2, tA, tB)),
        lvl = top(s.x, s.z) - Math.min(0.04, Math.max(0, s.d - 0.03));
      let x = 0,
        z = 0,
        w = 0;
      for (const [v, b] of S[s.g]) {
        const o = v * st,
          m = b * 16,
          px = D[o],
          py = D[o + 1],
          pz = D[o + 2];
        const d = Math.abs(M[m + 1] * px + M[m + 5] * py + M[m + 9] * pz + M[m + 13] - lvl);
        if (d > 0.03) continue;
        const k = 1 - d / 0.03;
        x += (M[m] * px + M[m + 4] * py + M[m + 8] * pz + M[m + 12]) * k;
        z += (M[m + 2] * px + M[m + 6] * py + M[m + 10] * pz + M[m + 14]) * k;
        w += k;
      }
      s.lx = s.x;
      s.lz = s.z;
      if (w > 0.5) {
        x /= w;
        z /= w;
        const e = Math.hypot(x - s.x, z - s.z),
          k = e > 0.06 ? 0.06 / e : 1;
        s.lx = s.x + (x - s.x) * k;
        s.lz = s.z + (z - s.z) * k;
      }
    }
    {
      const M = B.boneMatrices(clamp((Math.max(s.t0, tA, tFree) + Math.min(s.t1, tB)) / 2, tA, tB)),
        lvl = top(s.x, s.z),
        P = [];
      let x = 0,
        z = 0,
        w = 0;
      for (const [v, b] of SH[s.g]) {
        const o = v * st,
          m = b * 16,
          px = D[o],
          py = D[o + 1],
          pz = D[o + 2];
        const d = Math.abs(M[m + 1] * px + M[m + 5] * py + M[m + 9] * pz + M[m + 13] - lvl);
        if (d > 0.025) continue;
        const k = 1 - d / 0.025;
        const X = M[m] * px + M[m + 4] * py + M[m + 8] * pz + M[m + 12],
          Z = M[m + 2] * px + M[m + 6] * py + M[m + 10] * pz + M[m + 14];
        x += X * k;
        z += Z * k;
        w += k;
        P.push([X, Z]);
      }
      s.cx = s.lx;
      s.cz = s.lz;
      s.cr = 0.022;
      if (w > 1) {
        x /= w;
        z /= w;
        const e = Math.hypot(x - s.x, z - s.z),
          k = e > 0.08 ? 0.08 / e : 1;
        s.cx = s.x + (x - s.x) * k;
        s.cz = s.z + (z - s.z) * k;
        s.cr = clamp(Math.sqrt(P.reduce((a, q) => a + (q[0] - x) ** 2 + (q[1] - z) ** 2, 0) / P.length), 0.015, 0.035);
      }
    }
    if (!s.dir) {
      const p = track(s.g, s.t0 - 0.1),
        q = track(s.g, s.t1 + 0.1),
        l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1;
      s.dir = [(q[0] - p[0]) / l, (q[2] - p[2]) / l];
    }
  }
  return { steps: steps.filter((s) => !(s.found && s.d > 0.2) && s.d < 0.25), track, tA, tB, HZ, N, T };
}

export function measure(cache, feet, from, to) {
  const rows = [];
  for (const s of feet.steps) {
    const a = Math.max(s.t0, from) + 0.03,
      b = Math.min(s.t1, to, feet.tB) - 0.03;
    if (b < a - 0.03) continue;
    let worst = -1e9,
      at = a;
    for (let t = a; t <= Math.max(a, b) + 1e-6; t += 0.05) {
      const p = feet.track(s.g, t);
      let h = 0;
      for (const [u, v] of [
        [0, 0],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ])
        h += cache.offset(p[0] + u * 0.012, p[2] + v * 0.012, t) / 5;
      const gap = -h - p[3];
      if (gap > worst) {
        worst = gap;
        at = t;
      }
    }
    rows.push({
      leg: s.leg,
      t: +at.toFixed(2),
      x: +s.x.toFixed(2),
      z: +s.z.toFixed(2),
      sole: +s.d.toFixed(3),
      gap: +worst.toFixed(3),
    });
  }
  const g = rows.map((r) => r.gap).sort((a, b) => a - b);
  return {
    n: rows.length,
    floating: g.filter((v) => v > 0.005).length,
    worst: g.length ? g[g.length - 1] : 0,
    median: g.length ? g[g.length >> 1] : 0,
    rows,
  };
}
