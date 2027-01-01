import {
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  clamp,
  mix,
  perp,
  anyPerp,
  pieces,
  tagOf,
  ageOf,
  P3,
  P4,
} from '../lib.js';

const modeOf = (E, v) => Math.floor(E[v * 4] + 0.005);
export const lookOf = (y) => {
  const t = tagOf(y);
  return t >= 1000 && t < 1500 ? (t - 1000) >> 5 : -1;
};

function verts(g, q) {
  const n = q.v1 - q.v0,
    seen = new Uint8Array(n),
    out = [];
  for (const t of q.tris)
    for (let k = 0; k < 3; k++) {
      const v = g.index[t + k];
      if (!seen[v - q.v0]) {
        seen[v - q.v0] = 1;
        out.push(v);
      }
    }
  return out;
}

function centreLine(g, q) {
  const P = g.position,
    U = g.uv,
    I = g.index,
    V = verts(g, q),
    n = V.length,
    id = new Map(V.map((v, i) => [v, i]));
  let lo = 9,
    hi = -9;
  for (const v of V) {
    lo = Math.min(lo, U[v * 2 + 1]);
    hi = Math.max(hi, U[v * 2 + 1]);
  }
  const adj = V.map(() => new Set());
  for (const t of q.tris)
    for (let k = 0; k < 3; k++) {
      const a = id.get(I[t + k]),
        b = id.get(I[t + ((k + 1) % 3)]);
      adj[a].add(b);
      adj[b].add(a);
    }
  const X = V.map((v) => P3(P, v)),
    dist = (a, b) => len(sub(X[a], X[b]));
  let rings;
  if (hi - lo > 0.02) {
    const M = new Map();
    V.forEach((v, i) => {
      const k = Math.round(U[v * 2 + 1] * 4000);
      let r = M.get(k);
      if (!r) M.set(k, (r = []));
      r.push(i);
    });
    rings = [...M.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]);
  } else {
    const par = V.map((_, i) => i),
      f = (i) => {
        while (par[i] !== i) i = par[i] = par[par[i]];
        return i;
      };
    const us = [...new Set(V.map((v) => Math.round(U[v * 2] * 100)))].sort((a, b) => a - b),
      rank = (i) => us.indexOf(Math.round(U[V[i] * 2] * 100));
    const E = [];
    for (let a = 0; a < n; a++)
      for (const b of adj[a]) if (a < b && Math.abs(rank(a) - rank(b)) === 1) E.push([dist(a, b), a, b]);
    E.sort((a, b) => a[0] - b[0]);
    const used = new Set();
    for (const [, a, b] of E) {
      const ka = a * 8 + rank(b),
        kb = b * 8 + rank(a);
      if (used.has(ka) || used.has(kb)) continue;
      used.add(ka);
      used.add(kb);
      par[f(a)] = f(b);
    }
    const M = new Map();
    for (let i = 0; i < n; i++) {
      const r = f(i);
      let L = M.get(r);
      if (!L) M.set(r, (L = []));
      L.push(i);
    }
    const G = [...M.values()],
      gi = new Map();
    G.forEach((r, k) => r.forEach((i) => gi.set(i, k)));
    const nb = G.map((r, k) => {
      const s = new Set();
      for (const i of r) for (const j of adj[i]) if (gi.get(j) !== k) s.add(gi.get(j));
      return [...s];
    });
    let s = nb.findIndex((l) => l.length === 1);
    if (s < 0) s = 0;
    const seen = new Set([s]),
      order = [s];
    for (let k = 0; k < order.length; k++)
      for (const j of nb[order[k]])
        if (!seen.has(j)) {
          seen.add(j);
          order.push(j);
        }
    rings = order.map((k) => G[k]);
  }
  let out = rings.map((r) => {
    let c = [0, 0, 0];
    for (const i of r) c = add(c, X[i]);
    c = scale(c, 1 / r.length);
    let rad = 0;
    for (const i of r) rad = Math.max(rad, len(sub(X[i], c)));
    return { p: c, r: rad, v: V[r[0]], n: r.length };
  });
  out = out.filter((o, i) => i === 0 || len(sub(o.p, out[i - 1].p)) > 1e-4);
  if (out.length > 1 && hi - lo <= 0.02) {
    const a = out[0],
      b = out[out.length - 1],
      wa = g.wind[a.v * 4],
      wb = g.wind[b.v * 4];
    if (a.r < b.r * 0.95 || (Math.abs(a.r - b.r) < b.r * 0.05 && (wa > wb || (wa === wb && a.p[1] > b.p[1]))))
      out.reverse();
  }
  return out;
}

export function spline(P, n) {
  const m = P.length - 1,
    dense = [];
  const at = (i) => (i < 0 ? sub(scale(P[0], 2), P[1]) : i > m ? sub(scale(P[m], 2), P[m - 1]) : P[i]);
  const sub_ = Math.max(2, Math.ceil((n * 2) / m));
  for (let i = 0; i < m; i++) {
    const a = at(i - 1),
      b = at(i),
      c = at(i + 1),
      d = at(i + 2);
    for (let j = 0; j < sub_; j++) {
      const t = j / sub_,
        t2 = t * t,
        t3 = t2 * t;
      dense.push(
        [0, 1, 2].map(
          (k) =>
            0.5 *
            (2 * b[k] +
              (c[k] - a[k]) * t +
              (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 +
              (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3),
        ),
      );
    }
  }
  dense.push(P[m]);
  return resample(dense, n);
}
export function resample(P, n) {
  const S = [0];
  for (let i = 1; i < P.length; i++) S.push(S[i - 1] + len(sub(P[i], P[i - 1])));
  const L = S[S.length - 1],
    o = [];
  let j = 1;
  for (let i = 0; i <= n; i++) {
    const s = (L * i) / n;
    while (j < P.length - 1 && S[j] < s) j++;
    o.push(mix3(P[j - 1], P[j], clamp((s - S[j - 1]) / (S[j] - S[j - 1] || 1))));
  }
  return { o, L };
}
export function nearestOn(o, p) {
  let best = 1e9,
    bu = 0;
  const n = o.length - 1;
  for (let i = 0; i < n; i++) {
    const a = o[i],
      d = sub(o[i + 1], a),
      w = sub(p, a),
      t = clamp(dot(w, d) / (dot(d, d) || 1)),
      q = madd(a, d, t),
      e = sub(p, q),
      m = dot(e, e);
    if (m < best) {
      best = m;
      bu = (i + t) / n;
    }
  }
  return { u: bu, d: Math.sqrt(best) };
}
export const along = (o, u) => {
  const n = o.length - 1,
    x = clamp(u) * n,
    i = Math.min(n - 1, x | 0);
  return mix3(o[i], o[i + 1], x - i);
};

export function readPlant(g, skip) {
  const E = g.extra,
    U = g.uv,
    pcs = pieces(g),
    groups = [],
    rest = [];
  let cur = null;
  for (const q of pcs) {
    const v = g.index[q.tris[0]];
    q.v = v;
    q.mode = modeOf(E, v);
    if (q.mode === 3 && E[v * 4 + 3] < 0.39 && q.tris.length >= 8) {
      cur = { st: q, L: [] };
      groups.push(cur);
      continue;
    }
    if (cur) cur.L.push(q);
    else rest.push(...q.tris);
  }
  const fronds = [];
  let count = 0;
  for (const G of groups) {
    const all = () => {
      rest.push(...G.st.tris);
      for (const q of G.L) rest.push(...q.tris);
    };
    const sv = G.st.v;
    if (G.L.length < 12 || Math.abs(E[sv * 4 + 1] - 0.1) < 0.01 || G.L.some((q) => q.mode !== 1)) {
      all();
      continue;
    }
    if (skip && skip(count)) {
      all();
      fronds.push(null);
      count++;
      continue;
    }
    const F = readFrond(g, G, count);
    if (F) {
      fronds.push(F);
      count++;
    } else all();
  }
  return { fronds, rest };
}

function readFrond(g, G, index) {
  const P = g.position,
    N = g.normal,
    U = g.uv,
    E = g.extra,
    C = g.color,
    I = g.index;
  const R = centreLine(g, G.st);
  if (R.length < 3) return null;
  const { o: spine, L } = spline(
    R.map((r) => r.p),
    32,
  );
  if (L < 0.05) return null;
  const look = lookOf(E[G.st.v * 4 + 1]),
    tagged = look >= 4;
  const pins = [];
  let cur = null;
  const apex = [];
  if (tagged) {
    for (const q of G.L) {
      const cell = (lookOf(E[q.v * 4 + 1]) & 2) === 0;
      q.cell = cell;
      if (!cell) {
        let lo = 9;
        for (const t of q.tris) for (let k = 0; k < 3; k++) lo = Math.min(lo, U[I[t + k] * 2 + 1]);
        if (lo < 0.2) {
          cur = { costa: q, L: [], tip: null };
          pins.push(cur);
        } else if (cur && !cur.tip && lo > 0.5) cur.tip = q;
        else apex.push(q);
      } else if (cur) cur.L.push(q);
      else apex.push(q);
    }
  } else {
    let key = -1;
    for (const q of G.L) {
      const z = E[q.v * 4 + 2];
      let costa = true;
      for (const t of q.tris)
        for (let k = 0; k < 3; k++) {
          const u = U[I[t + k] * 2];
          if (u < 0.6 || u > 0.68) costa = false;
        }
      if (costa || z !== key || !cur) {
        cur = { costa: costa ? q : null, L: [], tip: null };
        pins.push(cur);
        key = z;
        if (costa) continue;
      }
      if (q.tris.length === 2 && !cur.tip) cur.tip = q;
      else cur.L.push(q);
    }
  }
  if (pins.length < 6) return null;
  const pinnae = [],
    F = {
      index,
      spine,
      L,
      r0: R[0].r,
      r1: R[R.length - 1].r,
      rings: R,
      tagged,
      look,
      stemEx: P4(E, G.st.v),
      pinnae,
      tris: G.st.tris.slice(),
      area: 0,
      col: [0, 0, 0],
      gain: 0,
      n: [0, 0, 0],
      tr: 0,
      age: 0,
    };
  for (const q of G.L) for (const t of q.tris) F.tris.push(t);
  for (const pn of pins) {
    const p = readPinna(g, pn, F);
    if (p) pinnae.push(p);
    else for (const q of [pn.costa, pn.tip, ...pn.L]) if (q) apex.push(q);
  }
  if (pinnae.length < 6) return null;
  for (const p of pinnae) {
    F.area += p.area;
    for (let k = 0; k < 3; k++) {
      F.col[k] += p.col[k] * p.area;
      F.n[k] += p.n[k] * p.area;
    }
    F.gain += p.gain * p.area;
    F.tr += p.ex[3] * p.area;
    F.age += ageOf(p.ex[1]) * p.area;
  }
  const s = 1 / F.area;
  F.col = scale(F.col, s);
  F.n = norm(F.n);
  F.gain *= s;
  F.tr *= s;
  F.age *= s;
  if (tagged) F.age = ((tagOf(F.stemEx[1]) - 1000) & 15) / 15;
  pinnae.sort((a, b) => a.u - b.u);
  F.u0 = pinnae[0].u;
  F.u1 = pinnae[pinnae.length - 1].u;
  F.lmax = Math.max(...pinnae.map((p) => p.len));
  const acc = spine.map(() => [0, 0, 0]);
  for (const p of pinnae) {
    const i = Math.round(p.u * 32);
    for (let j = -4; j <= 4; j++) {
      const k = i + j;
      if (k >= 0 && k <= 32) acc[k] = madd(acc[k], p.n, (5 - Math.abs(j)) * p.area);
    }
  }
  F.T = [];
  F.N = [];
  F.S = [];
  let last = F.n;
  for (let i = 0; i <= 32; i++) {
    const t = norm(sub(spine[Math.min(32, i + 1)], spine[Math.max(0, i - 1)]));
    let n = len(acc[i]) > 1e-9 ? norm(acc[i]) : last;
    n = norm(mix3(n, F.n, 0.35));
    last = n;
    let sd = cross(n, t);
    sd = len(sd) < 1e-3 ? anyPerp(t) : norm(sd);
    F.T.push(t);
    F.S.push(sd);
    F.N.push(cross(t, sd));
  }
  for (let it = 0; it < 3; it++) {
    const S2 = F.S.map((sd, i) => norm(add(add(F.S[Math.max(0, i - 1)], F.S[Math.min(32, i + 1)]), scale(sd, 2))));
    for (let i = 0; i <= 32; i++) {
      F.S[i] = perp(S2[i], F.T[i]);
      F.N[i] = cross(F.T[i], F.S[i]);
    }
  }
  for (const p of pinnae) {
    const i = Math.round(p.u * 32);
    p.side = dot(sub(p.tip, p.base), F.S[i]) > 0 ? 1 : -1;
  }
  for (const sd of [-1, 1]) {
    const A = pinnae.filter((p) => p.side === sd);
    A.forEach((p, i) => {
      const a = A[Math.max(0, i - 1)],
        b = A[Math.min(A.length - 1, i + 1)];
      p.gap = A.length > 1 ? ((b.u - a.u) * L) / (i > 0 && i < A.length - 1 ? 2 : 1) : p.hw * 2;
      p.k = i;
    });
  }
  F.apex = apex;
  F.st = G.st;
  F.center = along(spine, (F.u0 + 1) / 2);
  F.src = (u) => R[Math.round(clamp(u) * (R.length - 1))].v;
  return F;
}

function readPinna(g, pn, F) {
  const P = g.position,
    N = g.normal,
    U = g.uv,
    E = g.extra,
    C = g.color,
    I = g.index,
    W = g.wind;
  const body = pn.L;
  if (!body.length) return null;
  const all = [pn.costa, ...body, pn.tip].filter(Boolean);
  let area = 0,
    gain = 0;
  const col = [0, 0, 0],
    nm = [0, 0, 0],
    T = [];
  for (const q of all)
    for (const t of q.tris) {
      T.push(t);
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        vz = P[c + 2] - P[a + 2];
      const w = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      area += w;
      for (let k = 0; k < 3; k++) {
        const v = I[t + k];
        for (let j = 0; j < 3; j++) {
          col[j] += (C[v * 4 + j] * w) / 3;
          nm[j] += N[v * 3 + j] * w;
        }
        gain += (g.gain[v] * w) / 3;
      }
    }
  if (area < 1e-7) return null;
  const n0 = norm(nm);
  let C0 = [];
  const bv = body.flatMap((q) => verts(g, q));
  const cv = pn.costa ? verts(g, pn.costa) : [];
  const tv = pn.tip ? verts(g, pn.tip) : [];
  const byV = (V, f) => {
    const M = new Map();
    for (const v of V) {
      const k = Math.round(U[v * 2 + 1] * 2000);
      let e = M.get(k);
      if (!e) M.set(k, (e = [0, 0, 0, 0]));
      e[0] += P[v * 3];
      e[1] += P[v * 3 + 1];
      e[2] += P[v * 3 + 2];
      e[3]++;
    }
    return [...M.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([k, e]) => [f(k / 2000), [e[0] / e[3], e[1] / e[3], e[2] / e[3]]]);
  };
  let tipP = null,
    tipS = 1;
  if (F.tagged) {
    C0 = byV(cv, (v) => (v - 0.14) / 0.5);
    if (tv.length) {
      const t = tv.reduce((a, b) => (U[b * 2 + 1] > U[a * 2 + 1] ? b : a));
      tipP = P3(P, t);
      tipS = 1.04;
    }
  } else {
    if (cv.length) C0 = byV(cv, (v) => (v - 0.3) / 0.4);
    const mid = bv.filter((v) => Math.abs(U[v * 2] - 0.5) < 0.004);
    if (mid.length >= 3) {
      const m = byV(mid, (v) => ((v - 0.15) / 0.5) * 0.95);
      if (m.length > C0.length) C0 = m;
    }
    if (tv.length) {
      const t = tv.reduce((a, b) => (U[b * 2 + 1] > U[a * 2 + 1] ? b : a));
      tipP = P3(P, t);
      tipS = 1.04;
    }
  }
  if (C0.length < 2) return null;
  if (tipP && tipS > C0[C0.length - 1][0]) C0.push([tipS, tipP]);
  const sEnd = C0[C0.length - 1][0];
  const cAt = (s) => {
    s = s * sEnd;
    let i = 1;
    while (i < C0.length - 1 && C0[i][0] < s) i++;
    const a = C0[i - 1],
      b = C0[i];
    return mix3(a[1], b[1], clamp((s - a[0]) / (b[0] - a[0] || 1)));
  };
  const raw = Array.from({ length: 9 }, (_, i) => cAt(i / 8));
  const hit = nearestOn(F.spine, raw[0]);
  if (hit.d < 0.03) {
    const d = sub(along(F.spine, hit.u), raw[0]);
    for (let i = 0; i < 4; i++) raw[i] = madd(raw[i], d, 1 - i / 4);
  }
  const { o: line, L: plen } = spline(raw, 8);
  if (plen < 0.004) return null;
  const K = 6,
    wid = new Float32Array(K + 1),
    drop = new Float32Array(K + 1),
    cnt = new Float32Array(K + 1),
    ax = [0, 0, 0];
  const D = norm(sub(line[8], line[0])),
    A0 = norm(cross(n0, D));
  const cs = new Float32Array((K + 1) * 5);
  let usign = 0;
  const smp = [];
  for (const v of bv) {
    const p = P3(P, v);
    let s;
    if (F.tagged) s = ((Math.floor(U[v * 2] / 2) / 31) * 1.0) / sEnd;
    else s = clamp(dot(sub(p, line[0]), D) / len(sub(line[8], line[0])));
    const k = clamp(Math.round(s * K), 0, K);
    cs[k * 5] += C[v * 4];
    cs[k * 5 + 1] += C[v * 4 + 1];
    cs[k * 5 + 2] += C[v * 4 + 2];
    cs[k * 5 + 3] += g.gain[v];
    cs[k * 5 + 4]++;
    const q = along(line, s),
      e = sub(p, q),
      x = dot(e, A0);
    smp.push([s, x, dot(e, n0), v]);
  }
  const reach = [[], []];
  for (const [s, x, h, v] of smp) {
    const i = clamp(Math.round(s * 8), 0, 8),
      t = norm(sub(line[Math.min(8, i + 1)], line[Math.max(0, i - 1)]));
    const p = P3(P, v),
      e = sub(p, along(line, s)),
      a = perp(A0, t),
      nn = cross(t, a),
      xx = dot(e, a),
      hh = dot(e, nn);
    reach[xx > 0 ? 1 : 0].push([s, Math.abs(xx), hh]);
    const side = F.tagged ? (Math.floor(U[v * 2]) & 1 ? 1 : -1) : U[v * 2] - 0.5;
    usign += side * xx;
  }
  const prof = reach.map((R) => {
    const w = new Float32Array(K + 1),
      hh = new Float32Array(K + 1);
    for (const [s, x, h] of R) {
      const k = clamp(Math.floor(s * K + 0.5), 0, K);
      if (x > w[k]) {
        w[k] = x;
        hh[k] = h;
      }
    }
    return { w, h: hh };
  });
  const hwL = Math.max(...prof[0].w),
    hwR = Math.max(...prof[1].w);
  let hw = (hwL + hwR) / 2;
  if (hwL < hwR * 0.3 || hwR < hwL * 0.3) hw = Math.max(hwL, hwR);
  if (hw < 0.0005) return null;
  const side = prof.map((pr) => {
    let a = 0,
      m = 0;
    for (let k = 0; k < K; k++)
      if (pr.w[k] > hw * 0.5) {
        a += -pr.h[k] / pr.w[k];
        m++;
      }
    return m ? clamp(a / m, -0.6, 0.9) : 0.2;
  });
  const hang = clamp((side[0] + side[1]) / 2, -0.3, 0.8),
    roll0 = clamp((side[1] - side[0]) / 2, -0.6, 0.6);
  const prof0 = Array.from({ length: K + 1 }, (_, k) => Math.max(prof[0].w[k], prof[1].w[k]) / hw);
  const ramp = [];
  let lastc = null;
  for (let k = 0; k <= K; k++) {
    const c = cs[k * 5 + 4];
    if (c) lastc = [cs[k * 5] / c, cs[k * 5 + 1] / c, cs[k * 5 + 2] / c, cs[k * 5 + 3] / c];
    ramp.push(lastc);
  }
  for (let k = K; k >= 0; k--) if (!ramp[k]) ramp[k] = ramp[k + 1];
  const mc = scale(col, 1 / area);
  const avg = [0, 0, 0, 0];
  for (const r of ramp) for (let j = 0; j < 4; j++) avg[j] += r[j] / (K + 1);
  for (let k = 0; k <= K; k++)
    ramp[k] = [
      (ramp[k][0] * mc[0]) / avg[0],
      (ramp[k][1] * mc[1]) / avg[1],
      (ramp[k][2] * mc[2]) / avg[2],
      ramp[k][3] - avg[3] + gain / area,
    ];
  smp.sort((a, b) => a[0] - b[0]);
  const src = [0, 0.25, 0.5, 0.75, 1].map((s) => smp[Math.min(smp.length - 1, Math.floor(s * smp.length))][3]);
  const ev = bv[bv.length >> 1];
  let sep = 0;
  if (body.length > 3) sep = body.length / 2;
  return {
    line,
    len: plen,
    base: line[0],
    tip: line[8],
    u: hit.u,
    n: n0,
    A: A0,
    hw,
    hwL,
    hwR,
    hang,
    roll0,
    prof: prof0,
    area,
    col: mc,
    gain: gain / area,
    ramp,
    src,
    pn,
    ex: P4(E, ev),
    exP: P4(E, (pn.costa || body[0]).v),
    usign: usign >= 0 ? 1 : -1,
    sep,
    T,
    tris: T.length,
  };
}
