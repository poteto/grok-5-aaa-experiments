import { ss, clamp, mix, g3, dist } from './v3.js';

const AX = [
  [0.12, 0.33],
  [0.162, 0.3316],
  [0.195, 0.345],
  [0.227, 0.362],
  [0.258, 0.38],
  [0.33, 0.375],
  [0.43, 0.345],
];
function radius(x, y, z) {
  let best = 1e9;
  for (let i = 0; i < AX.length - 1; i++) {
    const [ax, ay] = AX[i],
      bx = AX[i + 1][0] - ax,
      by = AX[i + 1][1] - ay,
      t = clamp(((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by));
    const d = Math.hypot(x - ax - bx * t, y - ay - by * t, z);
    if (d < best) best = d;
  }
  return best;
}

function relaxer(adj, V, c) {
  const N = V.length,
    off = new Int32Array(N + 1),
    at = new Int32Array(adj.off.length).fill(-1);
  for (let i = 0; i < N; i++) at[V[i]] = i;
  for (let i = 0; i < N; i++) off[i + 1] = off[i] + adj.off[V[i] + 1] - adj.off[V[i]];
  const nb = new Int32Array(off[N]),
    out = [];
  for (let i = 0; i < N; i++)
    for (let e = adj.off[V[i]], q = off[i]; e < adj.off[V[i] + 1]; e++, q++) {
      let j = at[adj.A[e]];
      if (j < 0) {
        j = at[adj.A[e]] = N + out.length;
        out.push(adj.A[e]);
      }
      nb[q] = j;
    }
  const all = V.concat(out);
  let S = new Float32Array(c * all.length),
    T = new Float32Array(c * all.length);
  return (A, iters, lam, w) => {
    for (let i = 0; i < all.length; i++) for (let q = 0; q < c; q++) S[c * i + q] = T[c * i + q] = A[c * all[i] + q];
    for (let it = 0; it < iters; it++) {
      for (let i = 0; i < N; i++) {
        const a = off[i],
          b = off[i + 1];
        if (a === b) continue;
        const l = w ? lam * w[V[i]] : lam,
          k = b - a;
        if (c === 3) {
          let x = 0,
            y = 0,
            z = 0;
          for (let e = a; e < b; e++) {
            const q = 3 * nb[e];
            x += S[q];
            y += S[q + 1];
            z += S[q + 2];
          }
          const o = 3 * i;
          T[o] = S[o] + (x / k - S[o]) * l;
          T[o + 1] = S[o + 1] + (y / k - S[o + 1]) * l;
          T[o + 2] = S[o + 2] + (z / k - S[o + 2]) * l;
        } else
          for (let q = 0; q < c; q++) {
            let s = 0;
            for (let e = a; e < b; e++) s += S[c * nb[e] + q];
            T[c * i + q] = S[c * i + q] + (s / k - S[c * i + q]) * l;
          }
      }
      const t = S;
      S = T;
      T = t;
    }
    return S;
  };
}
function relax(A, c, adj, V, iters, lam, w) {
  const S = relaxer(adj, V, c)(A, iters, lam, w),
    O = A.slice();
  for (let i = 0; i < V.length; i++) for (let q = 0; q < c; q++) O[c * V[i] + q] = S[c * i + q];
  return O;
}

export function formGain(ctx) {
  const { m, n, n0, part, base, headW, spec } = ctx,
    { O, D, W, sunk } = ctx.rig,
    P = sunk ? m.pos.map((x, i) => x - (sunk[i] || 0)) : m.pos,
    B = base.pos,
    adj = ctx.getAdj();
  const V = [];
  for (let v = 0; v < n; v++) if (!part[v] && P[3 * v] > 0.1 && P[3 * v + 1] > 0.15) V.push(v);
  const anchors = [];
  for (const j of ctx.fx.rig.joints)
    if (j.kind === 'eye') anchors.push([j.at, 0.016, 0.035]);
    else if (j.kind === 'ear') anchors.push([j.root || j.at, 0.015, 0.04]);
  const gain = new Float32Array(n).fill(1),
    touch = new Float32Array(n);
  for (const v of V) {
    const s = v < n0 ? v : ctx.keep.from[v],
      d = v < n0 ? Math.hypot(D[3 * v], D[3 * v + 1], D[3 * v + 2]) : 0.01;
    const w = clamp(Math.max(W[v] || 0, ss(0.001, 0.01, d) * 0.5));
    touch[v] = Math.max(w, ss(0.0005, 0.006, d));
    if (touch[v] <= 0) continue;
    const r0 = radius(B[3 * s], B[3 * s + 1], B[3 * s + 2]),
      r1 = radius(P[3 * v], P[3 * v + 1], P[3 * v + 2]);
    let g = clamp(r1 / Math.max(r0, 0.01), 0.5, 1.25);
    g *= 1 - O.damp * w * ss(0.35, 0.95, headW[v]);
    const p = g3(P, v);
    for (const [c, a, b] of anchors) g *= mix(1, ss(a, b, dist(p, c)), w);
    gain[v] = mix(1, g, clamp(O.forms));
  }
  const T = relax(touch, 1, adj, V, 20, 0.6);
  for (const v of V) T[v] = Math.max(T[v], touch[v] * 0.8);
  const G = relax(gain, 1, adj, V, 24, 0.6);
  return { V, gain: G, touch: T };
}

export function coverForms(ctx, F) {
  const { n, n0, part } = ctx;
  if (!F?.shapes) return;
  const from = ctx.keep.from;
  for (const s of F.shapes)
    if (s.delta && s.delta.length < 3 * n) {
      const d = new Float32Array(3 * n);
      d.set(s.delta);
      s.delta = d;
    }
  if (n > n0)
    for (const s of F.shapes) {
      if (s.extra || !s.delta) continue;
      for (let v = n0; v < n; v++) {
        if (part[v] && part[v] !== 7) continue;
        const u = from[v];
        if (part[u]) continue;
        for (let k = 0; k < 3; k++) s.delta[3 * v + k] = s.delta[3 * u + k];
      }
    }
}
export function addForms(ctx, F) {
  const { n } = ctx,
    extra = ctx.shapes || [];
  if (!F?.shapes) return;
  for (const s of extra) {
    if (!s?.delta) continue;
    let d = s.delta instanceof Float32Array ? s.delta : Float32Array.from(s.delta);
    if (d.length < 3 * n) {
      const e = new Float32Array(3 * n);
      e.set(d);
      d = e;
    }
    let w = Float32Array.from(typeof s.weights === 'number' ? [s.weights] : s.weights || [0, 0]);
    if (w.length < 2) w = Float32Array.of(w[0] || 0, w[0] || 0);
    F.shapes.push({
      name: s.name || 'foxaux' + F.shapes.length,
      delta: d,
      weights: w,
      t0: s.t0 ?? F.t0 ?? -0.5,
      hz: s.hz ?? F.hz ?? 30,
      extra: true,
    });
  }
}
export function adaptForms(ctx, F) {
  const G = ctx.rig,
    { n } = ctx;
  if (!F?.shapes) return;
  if (G.changed && G.O.forms > 0) {
    const { V, gain, touch } = formGain(ctx),
      adj = ctx.getAdj();
    const any = new Uint8Array(n);
    for (const s of F.shapes) {
      const d = s.delta;
      if (s.extra || !d) continue;
      for (const v of V) if (!any[v] && (d[3 * v] || d[3 * v + 1] || d[3 * v + 2])) any[v] = 1;
    }
    for (let r = 0; r < 2; r++) {
      const add = [];
      for (const v of V)
        if (!any[v])
          for (let e = adj.off[v]; e < adj.off[v + 1]; e++)
            if (any[adj.A[e]]) {
              add.push(v);
              break;
            }
      for (const v of add) any[v] = 1;
    }
    const act = V.filter((v) => any[v] && (touch[v] > 0.01 || gain[v] < 0.995 || gain[v] > 1.005));
    let before = 0,
      after = 0,
      shapes = 0;
    const per = G.O.formGain || {},
      RX = relaxer(adj, act, 3);
    for (const s of F.shapes) {
      if (s.extra || !s.delta) continue;
      const d = s.delta;
      let hit = false;
      for (const v of act)
        if (d[3 * v] || d[3 * v + 1] || d[3 * v + 2]) {
          hit = true;
          break;
        }
      if (!hit) continue;
      shapes++;
      const k = per[s.name] ?? 1;
      const S = G.O.formSmooth > 0 ? RX(d, G.O.formSmooth | 0, 0.5, touch) : null;
      for (let j = 0; j < act.length; j++) {
        const v = act[j],
          i = 3 * v,
          g = gain[v] * mix(1, k, touch[v]),
          X = S || d,
          e = S ? 3 * j : i;
        const a = Math.hypot(d[i], d[i + 1], d[i + 2]);
        if (a > before) before = a;
        d[i] = X[e] * g;
        d[i + 1] = X[e + 1] * g;
        d[i + 2] = X[e + 2] * g;
        const b = Math.hypot(d[i], d[i + 1], d[i + 2]);
        if (b > after) after = b;
      }
    }
    G.info.forms = { shapes, verts: act.length, max: [+(before * 1000).toFixed(1), +(after * 1000).toFixed(1)] };
  }
  if (G.sunk && (G.O.sinkForms ?? 1) > 0) sinkForms(ctx, F);
}

function sinkForms(ctx, F) {
  const { m, n, part, spec } = ctx,
    G = ctx.rig,
    S = G.sunk,
    B = spec.bones,
    k = G.O.sinkForms ?? 1;
  const gain = new Float32Array(n).fill(1);
  let any = 0;
  for (let v = 0; v < n && 3 * v < S.length; v++) {
    const i = 3 * v,
      d = Math.hypot(S[i], S[i + 1], S[i + 2]);
    if (part[v] || d < 5e-4) continue;
    const b = B[ctx.dom[v]];
    if (!b) continue;
    const x = m.pos[i] - b.head[0],
      y = m.pos[i + 1] - b.head[1],
      z = m.pos[i + 2] - b.head[2],
      ax = b.tail[0] - b.head[0],
      ay = b.tail[1] - b.head[1],
      az = b.tail[2] - b.head[2];
    const t = clamp((x * ax + y * ay + z * az) / Math.max(1e-9, ax * ax + ay * ay + az * az));
    const r1 = Math.hypot(x - ax * t, y - ay * t, z - az * t),
      r0 = Math.hypot(x - S[i] - ax * t, y - S[i + 1] - ay * t, z - S[i + 2] - az * t);
    gain[v] = mix(1, clamp(r1 / Math.max(r0, 0.01), 0.7, 1.15), clamp(k));
    any++;
  }
  if (!any) return;
  const g = ctx.smooth(gain, 1, 6, 0.6);
  for (const s of F.shapes) {
    const d = s.delta;
    if (s.extra || !d) continue;
    for (let v = 0; v < n; v++) {
      const q = g[v];
      if (q > 0.998 && q < 1.002) continue;
      d[3 * v] *= q;
      d[3 * v + 1] *= q;
      d[3 * v + 2] *= q;
    }
  }
  G.info.sinkForms = any;
}
