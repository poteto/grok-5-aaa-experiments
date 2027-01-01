import { BHZ, CH } from './draw/school-sculpt.js';
import { viewOf, toPx, clamp } from './world.js';

export function centre(g) {
  const M = new Float32Array(g.K * 3);
  for (let i = 0; i < g.n; i++)
    for (let q = 0; q < g.K; q++) {
      const e = (i * g.K + q) * CH;
      for (let c = 0; c < 3; c++) M[q * 3 + c] += g.D[e + c] / g.n;
    }
  return (t, out = [0, 0, 0]) => {
    const x = clamp(t * BHZ, 0, g.K - 1.0001),
      k = x | 0,
      u = x - k;
    for (let e = 0; e < 3; e++) out[e] = M[k * 3 + e] + (M[k * 3 + 3 + e] - M[k * 3 + e]) * u;
    return out;
  };
}

function tips(Q, sh, ax, n) {
  if (!Q || !Q.nodes?.length || !Q.bend?.length || !Q.W) return null;
  const N = Q.nodes.length,
    W = Q.W,
    NF = Math.floor(Q.bend.length / (N * W)),
    o = new Float32Array(n),
    seen = new Set();
  let c = 0;
  for (let i = 0; i < N; i++) {
    const r = Q.nodes[i].root;
    if (!r) continue;
    const key = r.join();
    if (seen.has(key)) continue;
    seen.add(key);
    if (Q.sites?.length && !Q.sites.some((s) => s.root && Math.hypot(s.root[0] - r[0], s.root[2] - r[2]) < 0.6))
      continue;
    c++;
    for (let k = 0; k < n; k++) {
      const e = (Math.min(NF - 1, k * 2) * N + i) * W + W - 8;
      o[k] += Q.bend[e] * ax[0] + Q.bend[e + 2] * ax[1];
    }
  }
  return c ? o : null;
}
function corr(a, b) {
  const n = a.length;
  let ma = 0,
    mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i] / n;
    mb += b[i] / n;
  }
  let ab = 0,
    aa = 0,
    bb = 0;
  for (let i = 0; i < n; i++) {
    ab += (a[i] - ma) * (b[i] - mb);
    aa += (a[i] - ma) ** 2;
    bb += (b[i] - mb) ** 2;
  }
  return ab / Math.sqrt(aa * bb || 1);
}

export function figures(B, q) {
  const s = q.G.shot,
    sh = B.SHOTS[s],
    F = B.fieldOf(s),
    ax = F.axis,
    v = B.world.held(s);
  q.at = centre(q.on);
  q.rest = centre(q.g);
  const n = Math.round(sh.len * 10),
    rel = new Float32Array(n),
    X = [];
  let dep = 0,
    lo = 1e9,
    hi = -1e9;
  for (let k = 0; k < n; k++) {
    const t = sh.t0 + k / 10,
      c = q.at(t),
      r = q.rest(t),
      p = toPx(viewOf(B.camera(t)), c);
    rel[k] = (c[0] - r[0]) * ax[0] + (c[2] - r[2]) * ax[1];
    X.push(p[0]);
    dep += p[2] / n;
    lo = Math.min(lo, p[0]);
    hi = Math.max(hi, p[0]);
  }
  const all = [];
  for (let i = 0; i < q.g.n; i += 2) {
    let a0 = 1e9,
      a1 = -1e9,
      p0 = 1e9,
      p1 = -1e9;
    for (let t = sh.t0; t <= sh.t1 + 1e-6; t += 0.25) {
      const p = q.rel(i, t),
        a = p[0] * ax[0] + p[2] * ax[1],
        x = toPx(v, p)[0];
      a0 = Math.min(a0, a);
      a1 = Math.max(a1, a);
      p0 = Math.min(p0, x);
      p1 = Math.max(p1, x);
    }
    all.push([a1 - a0, p1 - p0]);
  }
  all.sort((a, b) => a[0] - b[0]);
  const md = all[all.length >> 1];
  let main = null;
  for (const p of F.pushes)
    if (p.peak > sh.t0 && p.peak < sh.t1 && (!main || Math.abs(p.speed) > Math.abs(main.speed))) main = p;
  let leg = 0;
  if (main) {
    let k0 = clamp(Math.round((main.peak - sh.t0) * 10), 0, n - 1),
      k1 = k0;
    while (k0 > 0 && (rel[k0] - rel[k0 - 1]) * main.sign > -0.002) k0--;
    while (k1 < n - 1 && (rel[k1 + 1] - rel[k1]) * main.sign > -0.002) k1++;
    leg = X[k1] - X[k0];
  }
  let back = 0,
    tot = 0;
  const g = q.on;
  for (let i = 0; i < g.n; i += 3)
    for (let j = Math.max(2, Math.ceil(sh.t0 * BHZ)); j < Math.min(g.K - 2, sh.t1 * BHZ); j += 2) {
      const e = (i * g.K + j) * CH,
        vx = (g.D[e + 16] - g.D[e - 16]) * 2,
        vz = (g.D[e + 18] - g.D[e - 14]) * 2;
      tot++;
      if (vx * Math.sin(g.D[e + 3]) + vz * Math.cos(g.D[e + 3]) < -0.25) back++;
    }
  const T = tips(B.shots?.[s], sh, ax, n),
    f2 = (x) => +x.toFixed(2);
  return {
    id: q.G.id,
    shot: s,
    n: q.g.n,
    travel: f2(md[0]),
    px: Math.round(md[1]),
    pxMove: Math.round(hi - lo),
    leg: Math.round(leg),
    d: +dep.toFixed(1),
    agree: T ? f2(corr(rel, T)) : null,
    tailFirst: f2(back / Math.max(1, tot)),
    rate: Math.round(q.rate * 57.3),
    offCourse: Math.round(q.crab * 57.3),
    at: q.home.map(f2),
  };
}
