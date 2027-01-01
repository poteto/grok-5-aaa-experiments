//
//
import * as VAST from '../../world/geo/vast.js';
import { clamp, sat, mix, ss, rng, hash2 as hash } from './util.js';

const { cos, sin, sqrt, max, min, abs, floor, atan2, PI } = Math;
const fin = Number.isFinite,
  hyp = (x, y, z = 0) => sqrt(x * x + y * y + z * z);
const nrm = (x, y, z) => {
  const l = hyp(x, y, z) || 1;
  return [x / l, y / l, z / l];
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dir = (an, up) => nrm(cos(an), up, sin(an));
const addv = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const turnY = (p, c, s) => [p[0] * c - p[2] * s, p[1], p[0] * s + p[2] * c];
const dice = (R) => ({
  R,
  rr: (a, c) => a + (c - a) * R(),
  j: (s) => (R() * 2 - 1) * s,
  sg: () => (R() < 0.5 ? 1 : -1),
});
const mean = (P, I) => {
  const c = [0, 0, 0];
  for (const i of I) for (let e = 0; e < 3; e++) c[e] += P[i][e] / I.length;
  return c;
};
const fan = (T, I) => {
  for (let q = 1; q < I.length - 1; q++) T.push(I[0], I[q], I[q + 1]);
};

function box(x, y0, y1, z) {
  const V = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? x : -x, i & 2 ? y1 : y0, i & 4 ? z : -z]);
  const F = [
    [
      [4, 5, 7, 6],
      [0, 0, 1],
    ],
    [
      [1, 0, 2, 3],
      [0, 0, -1],
    ],
    [
      [5, 1, 3, 7],
      [1, 0, 0],
    ],
    [
      [0, 4, 6, 2],
      [-1, 0, 0],
    ],
    [
      [6, 7, 3, 2],
      [0, 1, 0],
    ],
    [
      [0, 1, 5, 4],
      [0, -1, 0],
    ],
  ];
  return { V, F: F.map(([i, n]) => ({ i, n, k: n[1] < 0 ? 1 : 0 })) };
}
function cut(S, n, d, k = 0) {
  const V = S.V,
    E = 2e-3,
    D = V.map((p) => dot(p, n) - d);
  let out = false,
    inn = false;
  for (const f of S.F)
    for (const i of f.i) {
      if (D[i] > E) out = true;
      else if (D[i] < -E) inn = true;
    }
  if (!out) return S;
  if (!inn) return null;
  const mid = new Map(),
    cap = new Set(),
    F = [];
  const at = (a, b) => {
    const key = min(a, b) * 4096 + max(a, b);
    let m = mid.get(key);
    if (m === undefined) {
      m = V.push(addv(V[a], addv(V[b], V[a], -1), D[a] / (D[a] - D[b]))) - 1;
      D.push(0);
      mid.set(key, m);
    }
    return m;
  };
  for (const f of S.F) {
    const I = f.i,
      o = [];
    for (let q = 0; q < I.length; q++) {
      const a = I[q],
        b = I[(q + 1) % I.length],
        da = D[a],
        db = D[b];
      if (da <= E) {
        o.push(a);
        if (da > -E) cap.add(a);
      }
      if ((da < -E && db > E) || (da > E && db < -E)) {
        const m = at(a, b);
        o.push(m);
        cap.add(m);
      }
    }
    if (o.length >= 3) F.push({ i: o, n: f.n, k: f.k });
  }
  if (cap.size >= 3) {
    const C = [...cap],
      c = mean(V, C),
      u = nrm(...crs(n, abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
      w = crs(n, u);
    const an = new Map(
      C.map((i) => {
        const r = addv(V[i], c, -1);
        return [i, atan2(dot(r, w), dot(r, u))];
      }),
    );
    F.push({ i: C.sort((a, b) => an.get(a) - an.get(b)), n, k });
  }
  return F.length >= 4 ? { V, F } : null;
}
const reach = (S, n) => {
  let m = -1e9;
  for (const f of S.F)
    for (const i of f.i) {
      const p = S.V[i];
      m = max(m, n[0] * p[0] + n[1] * max(p[1], 0) + n[2] * p[2]);
    }
  return m;
};
const chip = (S, n, depth) => cut(S, n, reach(S, n) - depth) || S;

function worn({ V, F }, b, seg, R, dome, H, tone, fresh) {
  const P = [],
    N = [],
    A = [],
    T = [];
  const vert = (p, n, t, w) => {
    N.push(n);
    A.push([t, w, 1]);
    return P.push(addv(p, n, b * (0.85 + 0.45 * ss(0, 0.7 * H, p[1])))) - 1;
  };
  const id = F.map((f) => {
    f.tone = f.k === 2 ? fresh : tone * (0.88 + 0.24 * R());
    return f.i.map((i) => vert(V[i], f.n, f.tone, 0));
  });
  const edge = new Map(),
    mids = new Map(),
    mk = (v, a, c) => v * 65536 + min(a, c) * 256 + max(a, c);
  F.forEach((f, fi) => {
    const m = f.i.length;
    for (let q = 0; q < m; q++) edge.set(f.i[q] * 4096 + f.i[(q + 1) % m], fi * 256 + q);
  });
  const midV = (v, fa, fb) => {
    const key = mk(v, fa, fb);
    let m = mids.get(key);
    if (m === undefined)
      mids.set(key, (m = vert(V[v], nrm(...addv(F[fa].n, F[fb].n)), 0.5 * (F[fa].tone + F[fb].tone), 1)));
    return m;
  };
  const quad = (a, b, c, d) => T.push(a, b, c, a, c, d);
  F.forEach((f, fi) => {
    if (f.k === 1) return;
    const I = id[fi],
      m = I.length,
      n = f.n;
    if (dome > 0 && m >= 4 && n[1] > -0.2) {
      const c = mean(P, I),
        sk = n[1] <= 0.3 ? 0.5 : 1,
        ci = P.length;
      let r = 0;
      for (const i of I) r += hyp(...addv(P[i], c, -1)) / m;
      if (sk < 1) c[1] = max(c[1], 0.25 * H);
      P.push(addv(c, n, dome * r * sk));
      N.push(n);
      A.push([f.tone, 0, 1]);
      for (let q = 0; q < m; q++) {
        const i = I[q];
        N[i] = nrm(...addv(n, nrm(...addv(P[i], c, -1)), dome * 2 * sk));
        T.push(ci, i, I[(q + 1) % m]);
      }
    } else fan(T, I);
    for (let q = 0; q < m; q++) {
      const a = f.i[q],
        c = f.i[(q + 1) % m],
        tw = edge.get(c * 4096 + a);
      if (tw === undefined || tw >> 8 < fi) continue;
      const gi = tw >> 8,
        gq = tw & 255,
        g = F[gi];
      if (g.k === 1) continue;
      const f0 = I[q],
        f1 = I[(q + 1) % m],
        g1 = id[gi][gq],
        g0 = id[gi][(gq + 1) % g.i.length];
      if (seg > 1 && dot(n, g.n) < 0.8) {
        const m0 = midV(a, fi, gi),
          m1 = midV(c, fi, gi);
        quad(f1, f0, m0, m1);
        quad(m1, m0, g0, g1);
      } else quad(f1, f0, g0, g1);
    }
  });
  const seen = new Set();
  F.forEach((f, fi) =>
    f.i.forEach((v, q) => {
      if (seen.has(v)) return;
      seen.add(v);
      const ring = [];
      let n = [0, 0, 0],
        cf = fi,
        cq = q,
        t = 0,
        cnt = 0;
      for (let s = 0; s < 16; s++) {
        const G = F[cf];
        if (G.k === 1) return;
        ring.push(id[cf][cq]);
        n = addv(n, G.n);
        t += G.tone;
        cnt++;
        const tw = edge.get(v * 4096 + G.i[(cq + G.i.length - 1) % G.i.length]);
        if (tw === undefined) return;
        const mm = mids.get(mk(v, cf, tw >> 8));
        if (mm !== undefined) ring.push(mm);
        cf = tw >> 8;
        cq = tw & 255;
        if (cf === fi) break;
      }
      if (ring.length > 3 && seg > 1) {
        const ci = vert(V[v], nrm(...n), t / cnt, 1);
        for (let s = 0; s < ring.length; s++) T.push(ci, ring[s], ring[(s + 1) % ring.length]);
      } else fan(T, ring);
    }),
  );
  return { P, N, A, T };
}

//
const HABIT = [
  [1.07, 0.14, -0.8, 0.21, 2.3, 0.08, 0.31, 4.5, 0.35, 0.26],
  [1.18, 0.14, -0.8, 0.21, 2.3, 0.08, 0.31],
  [1.12, 0.14, -0.6, 0.4, 3.14, 0.5, 0.17, 1.55, 0.37, 0.23],
  [1.15, 0.14, -0.22, 0.38, 3.14, 0.22, 0.25, 1.57, 0.45, 0.25],
  [1.07, 0.22, -0.8, 0.21, 2.3, 0.08, 0.31, 4.5, 0.35, 0.26],
  [1.17, 0.14, -0.55, 0.77, 3.14, 0.55, 0.15, 1.55, 0.42, 0.2],
  [1.06, 0.1, -0.7, 0.25, 2.2, 0.25, 0.37, -1.5, 0.5, 0.25],
];

function solid({ R, rr, j, sg: sgn }, ex, ez, H, kind, b) {
  let S = box(ex * 1.4, -1.2, H * 1.8 + 0.3, ez * 1.4);
  const K = HABIT[kind],
    lean = K[1],
    ext = (an) => 1 / hyp(cos(an) / ex, sin(an) / ez);
  const a1 = PI / 2 + j(0.4),
    steep = R() * 6.283,
    sg = sgn();
  const sd = (a, k = 1) => {
    const e = ext(a) * k,
      n = dir(a, lean * (1.1 - 0.8 * cos(a - steep)) * rr(0.7, 1.3));
    S = cut(S, n, (n[0] * cos(a) + n[2] * sin(a)) * e - b) || S;
  };
  if (R() < 0.6) {
    const tp = rr(0.1, 0.28) * sgn(),
      a0 = j(0.15);
    sd(a0);
    sd(a0 + PI + j(0.3));
    sd(a1 - tp);
    sd(a1 + PI + tp + j(0.12));
    S = chip(S, dir((R() < 0.5 ? 0 : PI) + 0.8 * sgn() + j(0.25), rr(0.1, 0.3)), rr(0.18, 0.28));
  } else for (let c = 0, a0 = R() * 6.283; c < 5; c++) sd(a0 + (c + j(0.25)) * 1.2566, rr(0.93, 1.06));
  for (let c = 0; c < 3; c++) {
    let far = 1.12,
      fa = null;
    for (const f of S.F)
      for (const i of f.i) {
        const p = S.V[i],
          k = hyp(p[0] / ex, p[2] / ez);
        if (p[1] > -0.01 && k > far) {
          far = k;
          fa = atan2(p[2], p[0]);
        }
      }
    if (fa === null) break;
    sd(fa + j(0.2), 1.02);
  }
  for (let c = 0, n = 1 + ((R() * 2.5) | 0); c < n; c++) S = chip(S, dir(R() * 6.283, rr(0.05, 0.3)), rr(0.1, 0.2));
  const planes = [],
    ta = kind === 5 ? (R() < 0.5 ? 0 : PI) + j(0.5) : R() * 6.283;
  const face = (an, o, fall, full) => {
    const e = ext(an),
      x = cos(an) * o * e,
      z = sin(an) * o * e,
      n = dir(an, max(0.3, e * (1 - o)) / max(H * fall * rr(0.8, 1.2), 0.03));
    let y = H;
    if (!full) for (const [m, d] of planes) y = min(y, (d - m[0] * x - m[2] * z) / m[1]);
    planes.push([n, n[0] * x + n[1] * y + n[2] * z]);
  };
  face(ta, K[2], K[3]);
  const wob = j(K[2] < -0.75 ? 1 : 0.45);
  for (let i = 4; i < K.length; i += 3)
    face(ta + sg * (K[i] + wob + j(0.3)), K[i + 1] + j(0.1), K[i + 2], kind === 3 && i === 4);
  for (const [n, d] of planes) S = cut(S, n, d - b) || S;
  for (let c = 0, n = kind === 4 ? 3 : 1 + ((R() * (kind >= 5 ? 1.6 : 2.5)) | 0); c < n; c++)
    S = chip(S, dir(ta + c * 2.4 + j(0.8), rr(0.6, 1.2)), rr(0.1, 0.2) * min(1, 0.5 + H));
  return { S, tn: planes[0][0], a1, ta };
}

function block(seed, H, kind, wear, parts, fine, heavy = false) {
  const Q = dice(rng(seed)),
    { R, rr, j } = Q;
  if (parts === 4) {
    const a0 = R() * 6.283,
      at = (a, o, s, h, k) => [cos(a0 + a) * o, sin(a0 + a) * o, s, H * h, k],
      sg = Q.sg();
    const C = heavy
      ? [
          at(PI, 0.42, 0.66, 1, kind),
          at(0.75 * sg, 0.55, 0.56, rr(0.5, 0.62), 2),
          at(-0.85 * sg, 0.6, 0.48, rr(0.32, 0.42), 0),
        ]
      : [at(PI, 0.28, 0.78, 1, kind), at(0, 0.54, 0.6, rr(0.45, 0.62), [1, 2, 0, 3][(R() * 4) | 0])];
    const M = fit(
      C.map(([cx, cz, s, h, k], i) => {
        const m = block(seed + i * 977 + 31, clamp(h / s, 0.45, 1), k, wear / s, 1, 1);
        const yaw = a0 + PI / 2 + j(0.6),
          c = cos(yaw),
          sn = sin(yaw),
          tone = [1, rr(0.8, 0.9), rr(1.1, 1.2)][i];
        m.P = m.P.map((p, v) => {
          const q = turnY(p, c * s, sn * s),
            x = cx + q[0],
            z = cz + q[2],
            y = p[1] * (p[1] >= 0 ? h : 1.2);
          m.A[v][0] *= tone;
          m.A[v][3] = h;
          C.forEach((o, n) => {
            if (n !== i)
              m.A[v][2] = min(
                m.A[v][2],
                mix(0.6, 1, max(ss(-0.15, 0.35, hyp(x - o[0], z - o[1]) - o[2]), ss(o[3] - 0.2, o[3] + 0.05, y))),
              );
          });
          m.N[v] = turnY(m.N[v], c, sn);
          return [x, y, z];
        });
        return m;
      }),
    );
    M.ca = a0;
    return M;
  }
  const b = wear * min(1, 0.5 + H),
    el = HABIT[kind][0] + j(0.06);
  const { S, tn, a1, ta } = solid(Q, el, 1 / el, H, kind, b);
  const dome = fine ? (kind === 4 ? 0.07 : rr(0.03, 0.05)) : 0,
    fresh = rr(1.05, 1.18);
  const mesh = (s, tone = 1) => {
    const m = worn({ V: s.V, F: s.F.map((f) => ({ ...f })) }, b, fine ? 2 : 1, R, dome, H, tone, fresh);
    let pt = 0.1;
    for (const p of m.P) pt = max(pt, p[1]);
    for (const a of m.A) a[3] = pt;
    return m;
  };
  const place = (m, n, d, lid, sx = 0, sz = 0, rot = 0) => {
    let cx = 0,
      cz = 0;
    for (const p of m.P) {
      cx += p[0] / m.P.length;
      cz += p[2] / m.P.length;
    }
    const c = cos(rot),
      sn = sin(rot);
    m.P = m.P.map((p, i) => {
      m.A[i][2] = mix(0.6, 1, max(ss(0.02, 0.45, dot(p, n) - d), ss(lid - 0.2, lid + 0.05, p[1])));
      const q = turnY([p[0] - cx, p[1], p[2] - cz], c, sn);
      m.N[i] = turnY(m.N[i], c, sn);
      return [cx + q[0] + sx, p[1], cz + q[2] + sz];
    });
    return m;
  };
  let pieces = null;
  if (parts === 2) {
    let an = [0, a1][(R() * 2) | 0] + j(0.5);
    if (cos(an) * tn[0] + sin(an) * tn[2] < 0) an += PI;
    const pair = R() < (heavy ? 0.7 : 0.4),
      n = dir(an, pair ? j(0.2) : rr(0, 0.3)),
      back = addv([0, 0, 0], n, -1);
    const e1 = reach(S, n),
      e0 = -reach(S, back),
      d = mix(e0, e1, heavy ? rr(0.52, 0.62) : rr(0.55, 0.67));
    const A = cut(S, n, d + (pair ? -b : b), 2);
    let B = cut(S, back, -d + (pair ? -b : 1.5 * b), 2);
    if (e1 - e0 >= 1.1 && A && B && A !== S && B !== S) {
      const drop = heavy ? rr(0.45, 0.55) : rr(0.27, 0.48),
        t2 = nrm(tn[0] * 0.3 + n[0] * rr(0.1, 0.5) + j(0.5), 1, tn[2] * 0.3 + n[2] * rr(0.1, 0.5) + j(0.5));
      const topA = reach(A, [0, 1, 0]),
        topB = reach(B, [0, 1, 0]),
        lid = max(0.3 * topA, min(topA * (1 - drop), topB - 0.12 * H)),
        sg = Q.sg();
      B = chip(B, t2, max(0.03, topB - lid));
      B = chip(B, dir(an + j(1.2), rr(0.7, 1.2)), rr(0.1, 0.2));
      B = chip(B, dir(an + j(1.5), rr(1.2, 2)), rr(0.08, 0.16));
      B = chip(B, dir(an + PI + sg * rr(0.7, 1), rr(0.05, 0.3)), rr(0.15, 0.28));
      const gap = pair ? rr(0.08, 0.14) : rr(0, 0.04),
        sl = j(pair ? 0.25 : 0.08);
      pieces = [
        place(
          mesh(B, 1 + sg * rr(0.1, 0.18)),
          n,
          d,
          pair ? lid + 0.3 * H : 9,
          n[0] * gap - n[2] * sl,
          n[2] * gap + n[0] * sl,
          sg * (pair ? rr(0.08, 0.2) : rr(0, 0.08)),
        ),
        place(
          mesh(chip(A, dir(an + sg * rr(0.7, 1.1), rr(0.2, 0.5)), rr(0.1, 0.18))),
          back,
          -d,
          pair ? lid + 0.15 * H : lid,
        ),
      ];
    }
  }
  const M = fit(pieces || [mesh(S)]);
  M.ca = ta;
  return M;
}

function fit(pieces) {
  const M = { P: [], N: [], A: [], T: [] };
  for (const m of pieces) {
    const o = M.P.length;
    M.P.push(...m.P);
    M.N.push(...m.N);
    M.A.push(...m.A);
    for (const t of m.T) M.T.push(t + o);
  }
  let top = 0.05,
    bot = -0.05,
    x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  for (const p of M.P) {
    top = max(top, p[1]);
    bot = min(bot, p[1]);
  }
  for (let t = 0; t < M.T.length; t++) {
    const a = M.P[M.T[t]],
      b = M.P[M.T[t % 3 === 2 ? t - 2 : t + 1]];
    if (a[1] > 0 !== b[1] > 0) {
      const u = a[1] / (a[1] - b[1]),
        x = mix(a[0], b[0], u),
        z = mix(a[2], b[2], u);
      x0 = min(x0, x);
      x1 = max(x1, x);
      z0 = min(z0, z);
      z1 = max(z1, z);
    }
  }
  if (x0 > x1) {
    x0 = z0 = -1;
    x1 = z1 = 1;
  }
  const cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2,
    hx = (x1 - x0) / 2,
    hz = (z1 - z0) / 2,
    asp = max(hx / hz, hz / hx),
    sq = asp > 1.45 ? (asp / 1.45) ** 0.25 : 1;
  const kx = hx > hz ? 1 / sq : sq,
    rad = max(0.2, sqrt(hx * hz) * 0.93);
  M.an = M.P.map((p) => {
    p[0] = ((p[0] - cx) * kx) / rad;
    p[2] = (p[2] - cz) / kx / rad;
    p[1] = p[1] >= 0 ? p[1] / top : -p[1] / bot;
    return atan2(p[2], p[0]);
  });
  for (const a of M.A) a[3] = min(1, a[3] / top);
  M.ky = top / rad;
  return M;
}

const dist = (a, b) => hyp(a.x - b.x, a.z - b.z);
const P = (q, a, s = 0) => [q.x + q.fz * a + q.fx * s, q.z - q.fx * a + q.fz * s];
const across = (q, x, z) => (x - q.x) * q.fz - (z - q.z) * q.fx;
const speedOf = (w) => (w.flow ? hyp(w.flow[0], w.flow[1]) : 0);

function riverOf(ctx, opts) {
  const T = ctx.terrain,
    L = ctx.layout || {},
    W = opts.water || ctx.water || {};
  const X = opts.crossing || L.CROSSING || VAST.CROSSING || {};
  const ground = (x, z) => {
    const h = T.heightAt(x, z),
      s = T.surfaceAt?.(x, z);
    return s > h && s - h < 6 ? s : h;
  };
  const tAt = (x, z) => {
    const w = T.waterAt?.(x, z);
    return w && w.depth > 0 ? w : null;
  };
  let live = !!W.at,
    span = null;
  const at = (x, z) => (live && !(span && (z < span[0] || z > span[1])) ? W.at(x, z) : tAt(x, z));
  let given = opts.blocks || X.blocks || [];
  if (typeof given === 'function') given = given();
  given = given.filter((b) => b && fin(b[0] + b[1] + b[2]) && b[2] > 0.05);
  const rap = X.rapids || [-200, 150];
  let z0 = min(rap[0], rap[1]) - 15,
    z1 = max(rap[0], rap[1]) + 10;
  for (const b of given) {
    z0 = min(z0, b[1] - 10);
    z1 = max(z1, b[1] + 10);
  }
  const st = [],
    put = (o, x, y, z, fx, fz) => {
      const l = hyp(fx, fz) || 1;
      o.push({ x, y, z, fx: fx / l, fz: fz / l });
    };
  if (live && W.along)
    for (let s = -900; s <= 900; s += 2) {
      const { pos: p, dir: d } = W.along(s);
      if (p[2] >= z0 && p[2] <= z1 && !(st.length && hyp(p[0] - st.at(-1).x, p[2] - st.at(-1).z) < 0.2))
        put(st, p[0], p[1], p[2], d[0], d[1]);
    }
  const path = T.riverPath || L.RIVER || [];
  const along = (za, zb) => {
    const o = [];
    for (let i = 0; i + 1 < path.length; i++) {
      const a = path[i],
        b = path[i + 1],
        l = hyp(b[0] - a[0], b[2] - a[2]);
      for (let t = 0; t < l; t += 2) {
        const u = t / l,
          z = mix(a[2], b[2], u);
        if (z >= za && z <= zb && !(o.length && abs(z - o.at(-1).z) < 1.5))
          put(o, mix(a[0], b[0], u), mix(a[1], b[1], u), z, b[0] - a[0], b[2] - a[2]);
      }
    }
    return o;
  };
  if (st.length < 4) {
    st.length = 0;
    st.push(...along(z0, z1));
    if (live && !st.some((q) => at(q.x, q.z))) live = false;
  } else if (st.at(-1).z > st[0].z) {
    span = [st[0].z - 1, st.at(-1).z + 1];
    st.unshift(...along(z0, span[0] - 1));
    st.push(...along(span[1] + 1, z1));
  }
  const get = (i) => st[clamp(Math.round(i), 0, st.length - 1)];
  st.forEach((q, i) => {
    let lo = 1e9,
      hi = -1e9,
      ys = 0,
      n = 0;
    for (let a = -45; a <= 45; a += 1.5) {
      const w = at(...P(q, a));
      if (!w || w.depth <= 0.03 || abs(w.y - q.y) > 6) continue;
      lo = min(lo, a);
      hi = a;
      ys += w.y;
      n++;
    }
    q.i = i;
    q.s = i * 2;
    q.ok = n > 1;
    q.lo = q.ok ? lo : -8;
    q.hi = q.ok ? hi : 8;
    if (n) q.y = ys / n;
    q.c = 0.5 * (q.hi + q.lo);
    q.hw = max(1, 0.5 * (q.hi - q.lo));
  });
  for (const q of st) {
    const a = get(q.i - 3),
      b = get(q.i + 3);
    q.grade = (a.y - b.y) / max(1, b.s - a.s);
  }
  const best = (f, i0 = 0, i1 = st.length - 1, k = 1) => {
    let b = 1e18,
      r = st[0];
    for (let i = max(0, i0); i <= min(st.length - 1, i1); i += k) {
      const d = f(st[i]);
      if (d < b) {
        b = d;
        r = st[i];
      }
    }
    return r;
  };
  const near = (x, z) => {
    const f = (q) => (q.x - x) ** 2 + (q.z - z) ** 2,
      i = best(f, 0, st.length, 4).i;
    return best(f, i - 4, i + 4);
  };
  return { X, given, L, st, at, ground, near, byZ: (z) => best((q) => abs(q.z - z)), get };
}

function around(Rv, x, z, r, q, st) {
  const ring = [],
    ys = [],
    rad = r * 1.05 + 0.6;
  let wh = 0,
    sp = 0,
    fx = 0,
    fz = 0;
  for (let k = 0; k < 8; k += st) {
    const cx = cos((k * PI) / 4),
      cz = sin((k * PI) / 4),
      w = Rv.at(x + cx * rad, z + cz * rad) || Rv.at(x + cx * (rad + 1.5), z + cz * (rad + 1.5));
    if (w && abs(w.y - q.y) < 8) {
      ring[k] = w.y;
      ys.push(w.y);
      wh += w.white || 0;
      if (w.flow) {
        fx += w.flow[0];
        fz += w.flow[1];
        sp += speedOf(w);
      }
    }
  }
  const n = ys.length;
  ys.sort((a, b) => a - b);
  const y = n ? 0.5 * (ys[n >> 1] + ys[(n - 1) >> 1]) : (Rv.at(x, z)?.y ?? q.y),
    fl = hyp(fx, fz);
  for (let k = 0; k < 8; k += st) ring[k] = ring[k] === undefined ? y : clamp(ring[k], y - 2.5, y + 2);
  if (st > 1) for (let k = 1; k < 8; k += 2) ring[k] = 0.5 * (ring[k - 1] + ring[(k + 1) & 7]);
  return {
    y,
    hiY: n ? ys[floor(n * 0.8)] : y,
    loY: n ? ys[floor(n * 0.2)] : y,
    ring,
    wet: n > 0,
    white: wh / (n || 1),
    speed: sp / (n || 1),
    fx: fl > 0.3 ? fx / fl : q.fx,
    fz: fl > 0.3 ? fz / fl : q.fz,
  };
}

function ledgesOf(Rv) {
  const L = (Rv.X.ledges || []).map((l) => ({ q: Rv.byZ(l[0]), len: l[1] || 10, lane: clamp(l[3] || 0, -1, 1) })),
    R = rng(404);
  if (!L.length)
    for (let i = 6; i < Rv.st.length - 8; i += 12 + ((R() * 14) | 0))
      L.push({ q: Rv.st[i], len: 8 + 14 * R(), lane: (R() - 0.5) * 1.2 });
  return L;
}
function ownLayout(Rv, ledges) {
  const R = rng(2027),
    out = [];
  for (const { q, len, lane } of ledges)
    if (q.ok)
      for (let m = 0; m < 5; m++) {
        const r = (m ? 1 + 1.6 * R() * R() : 1.8 + 1.6 * R()) * clamp(q.hw / 12, 0.6, 1.3),
          f = clamp(lane + (lane > 0 ? -1 : 1) * (m === 1 ? -0.5 : 0.5 + 0.4 * (R() - 0.5)), -1, 1);
        const [x, z] = P(Rv.get(q.i + (m > 1 ? len * 0.3 + m * 2 * R() : m)), q.c + f * q.hw);
        if (!out.some((o) => hyp(o[0] - x, o[1] - z) < o[2] + r)) out.push([x, z, r, r * (0.4 + 0.4 * R())]);
      }
  return out;
}

const girthOf = (o) => (o.main ? 1.04 * (1 + 0.07 * min(0, o.rank)) : 1);
const MINR = 0.45;
const PLANS = [
  [1, 0.35, 0, 0.8, 0.5, 1, 1],
  [3, 0.56, 0.16, 1.1, 0.6, 0.8, 0.7],
  [3, 0.5, 0.12, 0.25, 0.5, 0.5, 1.6],
  [5, 0.5, 0.07, 0.9, 1, 0.4, 0.5],
  [4, 0.5, 0.08, 1.6, 0.6, 0.9, 1.5],
  [2, 0.47, 0.15, 0.8, 0.7, 1, 1.2],
  [3, 0.55, 0.15, 0.5, 1.3, 0.9, 1.2],
];

function layout(ctx, Rv, K) {
  const { R, rr, j, sg: sgn } = dice(rng(K.seed * 7919 + 13)),
    rocks = [],
    grid = new Map();
  const key = (x, z) => floor(x / 12) * 8192 + floor(z / 12);
  const add = (o) => {
    rocks.push(o);
    const k = key(o.x, o.z);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(o);
    return o;
  };
  const free = (x, z, r, gap) => {
    const k = key(x, z);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const o of grid.get(k + a * 8192 + b) || []) if (hyp(o.x - x, o.z - z) < (o.r + r) * gap) return false;
    return true;
  };
  const ledges = ledgesOf(Rv),
    authored = Rv.given.length > 0;
  const feet = (ctx.works?.footings || []).filter((f) => f && fin(f.s0 + f.l0)),
    sp = Rv.X.span;
  const clear = (x, z, r) => {
    if (!Rv.L.trackProject) return true;
    const [s, l] = Rv.L.trackProject(x, z),
      e = r + 1;
    if (abs(l) > 30) return true;
    if (!feet.length) return !(sp && abs(l) < 12 + r && (s < sp[0] + 2 || s > sp[1] - 2));
    return !feet.some((f) => s > f.s0 - e && s < f.s1 + e && l > f.l0 - e && l < f.l1 + e);
  };
  const G = Rv.ground,
    slope = (x, z, e) => hyp(G(x + e, z) - G(x - e, z), G(x, z + e) - G(x, z - e)) / (2 * e);
  for (const [x, z, r, h] of authored ? Rv.given : ownLayout(Rv, ledges))
    add({
      x,
      z,
      r: min(r, 12),
      h: fin(h) ? h : r * 0.5,
      q: Rv.near(x, z),
      main: true,
      seed: floor(hash(Math.round(x * 10), Math.round(z * 10), 5) * 1e9),
      tone: R(),
    });
  const mains = rocks.slice(),
    up = mains.filter((m) => m.h > 0).sort((a, b) => a.r - b.r);
  const pct = (f) => up[min(up.length - 1, floor(f * up.length))]?.r || 2;
  const mid = pct(0.5),
    push = K.contrast * clamp(1.8 - (0.3 * pct(0.9)) / pct(0.1), 0.4, 1);
  for (const m of mains) Object.assign(m, { rank: 0, sink: 0, fill: 1 });
  let gi = 0;
  for (const m of up.reverse()) {
    let top = m.r,
      low = m.r;
    m.crowd = 0;
    for (const o of up) {
      if (o === m || abs(o.z - m.z) >= 16) continue;
      const d = dist(o, m);
      if (d >= 16) continue;
      top = max(top, o.r);
      low = min(low, o.r);
      if (d < 10) m.crowd++;
      if (o.chief && !m.chief && dist(o.chief, m) < 18) m.chief = o.chief;
    }
    m.chief ||= m;
    const lead = top > low ? ((m.r - low) / (top - low)) * 2 - 1 : 0;
    m.big = m.r >= top && m.r > 0.8 * mid;
    m.rank = clamp(0.8 * lead + 0.3 * (hash(m.seed, 3, 17) * 2 - 1) + (m.big ? 0.3 : -0.1), -1, 1) * push;
  }
  for (const m of up.filter((m) => m.chief === m).sort((a, b) => a.q.s - b.q.s)) m.grp = gi++;
  for (const m of up) {
    const g = m.chief.grp;
    m.fill = [1.5, 0.6, 1.6, 0.7, 1.4, 0.5, 1.2][g % 7];
    m.sink = (1 - [1, 0.5, 0.85, 0.3, 1, 0.65][g % 6]) * 0.55 * push;
  }
  const chute = (x, z) =>
    ledges.some(({ q, len, lane }) => {
      const ds = (x - q.x) * q.fx + (z - q.z) * q.fz;
      return ds >= -4 && ds <= len + 6 && abs((across(q, x, z) - q.c) / q.hw - lane) < 0.22;
    });
  const busy = (q) => max(0, ...ledges.map((l) => ss(-12, 0, q.s - l.q.s) * (1 - ss(l.len, l.len + 18, q.s - l.q.s))));
  let dealt = 0;
  const stone = (x, z, r, h, tone, gap, mode) => {
    if (r < MINR || !free(x, z, r, gap)) return null;
    const q = Rv.near(x, z),
      w = Rv.at(x, z),
      low = mode === 1 || mode === 4;
    if (w) {
      if (w.depth > (mode > 2 ? 1.6 : 6) || (r > 1.3 && chute(x, z))) return null;
      h = low ? h + 0.12 * (w.white || 0) : max(h, min(0.25 + 0.3 * (w.white || 0), 0.8 * r + 0.15));
    } else {
      const g = G(x, z) - q.y;
      if (g > (mode < 2 ? 0.4 : 2.5 + r) || g < -1.5 || slope(x, z, max(0.6, r)) > 0.9) return null;
    }
    return clear(x, z, r)
      ? add({
          x,
          z,
          r,
          h,
          q,
          seed: floor(R() * 1e9),
          tone: sat(0.15 * tone + 0.85 * [0.95, 0.1, 0.6, 1, 0, 0.4, 0.8][dealt++ % 7] + j(0.08)),
          low,
        })
      : null;
  };
  const heap = (x, z, r0, n, tone, q, bank) => {
    const f = { x, z, fx: q.fx, fz: q.fz },
      a0 = rr(0, 6.28);
    let got = 0;
    for (let c = 0; c < n * 3 + 2 && got < n && (got || c < 3); c++) {
      const k = got / n,
        r = got ? max(0.6, r0 * mix(0.85, 0.4, k) * rr(0.65, 1.2)) : r0,
        d = got ? (r0 + r) * 0.9 + 1.8 * r0 * k * R() + min(1.5, 0.08 * c) : 0.8 * c,
        an = a0 + c * 2.4 + j(0.6);
      const [px, pz] = P(f, sin(an) * d, cos(an) * d * 1.2),
        w = Rv.at(px, pz),
        low = got > 0 && R() < 0.55;
      if (!bank && (!w || w.depth > 2.5 + 2 * r)) continue;
      if (stone(px, pz, r, r * (low ? rr(0.3, 0.48) : rr(0.45, 0.7)), tone, 0.92, (bank ? 3 : 0) + (low ? 1 : 0)))
        got++;
    }
    return got;
  };
  up.sort((a, b) => a.q.s - b.q.s);
  gi = 0;
  for (const m of up) {
    if (m.h < 0.3 || m.r < 1.2 || K.sat <= 0) continue;
    const D = dice(rng(m.seed + 77)),
      lead = m.big || m.r > 1.15 * mid,
      body = m.r * girthOf(m),
      f = { ...m.q, x: m.x, z: m.z };
    const kind = lead
      ? [1, 3, 2, 6, 4, 3, 0, 2, 1, 3][gi++ % 10]
      : D.R() < 0.5 * m.fill - 0.15 * max(0, m.crowd - 2)
        ? 5
        : -1;
    if (kind < 0) continue;
    const toBank = across(m.q, m.x, m.z) > m.q.c ? 1 : -1;
    const [n, sh, fall, b0, spread, g0, dg] = PLANS[kind],
      side = kind === 4 ? toBank : D.sg(),
      bias = b0 + D.j(0.3);
    const cnt = Math.round(
      n * min(K.sat, 1.5) * clamp(1.4 - 0.2 * m.crowd, 0.5, 1) * clamp(m.fill, 0.7, 1.3) * (m.q.hw < 11 ? 0.7 : 1),
    );
    for (let i = 0; i < cnt; i++) {
      const r = clamp(clamp(m.r, 2, 3.4) * max(0.22, sh - fall * i + D.j(0.06)), 0.65, 1.9),
        an0 = side * (bias + D.j(spread)),
        gap = g0 + dg * i * D.rr(0.6, 1.3);
      for (let t = 0; t < 8; t++) {
        const an = an0 + D.j(0.25 * t),
          d = body + r * 0.8 + 0.5 * gap + 0.25 * t;
        if (
          stone(
            ...P(f, sin(an) * d, cos(an) * d),
            r,
            min(r * D.rr(0.45, 0.8), max(0.4, m.h * 0.7)),
            m.tone,
            0.95,
            kind === 4 ? 2 : 0,
          )
        )
          break;
      }
    }
    if (m.big && K.bank > 0 && m.q.hw > 11 && m.fill > 1 && m.q.hw - abs(across(m.q, m.x, m.z) - m.q.c) < 9)
      heap(
        ...P(m.q, (toBank < 0 ? m.q.lo : m.q.hi) - toBank * 0.5, D.rr(-3, 6)),
        D.rr(1.2, 1.6),
        Math.round(D.rr(4, 6) * min(K.bank, 1.5)),
        m.tone,
        m.q,
        true,
      );
    if (m.big && m.fill * K.strew > 1 && m.q.hw > 11)
      for (let t = 0; t < 6; t++) {
        const an = (t % 2 ? -toBank : toBank) * D.rr(0.2, 1.4),
          d = body + D.rr(3, 5);
        if (
          heap(
            ...P(f, sin(an) * d, cos(an) * d),
            D.rr(1.3, 1.7),
            Math.round(D.rr(2.5, 4) * m.fill * K.strew),
            m.tone,
            m.q,
            false,
          )
        )
          break;
      }
  }
  for (const sg of [-1, 1])
    for (let i = 3 + ((R() * 8) | 0); i < Rv.st.length - 6 && K.bank > 0;) {
      const q = Rv.st[i],
        edge = (p) => (sg < 0 ? p.lo : p.hi);
      if (!q.ok || q.hw < 12.5 || G(...P(q, edge(q) + sg * 3)) - q.y > 2) {
        i += 3;
        continue;
      }
      const piles = R() < 0.25 ? 2 : 1,
        tone = R();
      for (let c = 0; c < piles; c++) {
        const p = Rv.get(i + c * rr(3, 5));
        if (p.ok)
          heap(
            ...P(p, edge(p) + sg * rr(-0.5, 1.5)),
            c ? rr(0.9, 1.2) : rr(1.2, 1.8),
            Math.round(rr(4, 8) * (c ? 0.6 : 1) * min(K.bank, 1.5)),
            tone,
            p,
            true,
          );
      }
      i += Math.round((24 + 30 * R() * (1.3 - 0.6 * busy(q))) / K.bank);
    }
  return { rocks, authored, mains: mains.length };
}

//
const BIG = [
  [2, 4, 1],
  [6, 2, 1.05],
  [5, 1, 1.05],
  [0, 2, 1],
  [3, 4, 1.05],
  [1, 2, 0.8],
  [2, 1, 1.1],
  [4, 4, 0.95],
  [5, 2, 1],
  [3, 1, 1.1],
  [0, 4, 1],
  [6, 4, 1.05],
];
function build(Rv, rocks, K) {
  const chunks = [],
    lib = new Map(),
    list = [];
  let turn = 0,
    nth = 0,
    nv = 0,
    ni = 0,
    lo0 = 0,
    ch = null;
  const rs = rocks
      .filter((o) => o.main && o.h > 0)
      .map((o) => o.r)
      .sort((a, b) => a - b),
    big = max(2.8, rs[floor(rs.length * 0.75)] || 0);
  const shape = (o, ratio, R) => {
    if (o.main && o.r >= 2) {
      let [kind, parts, hk] = BIG[turn++ % 12];
      const heavy = o.r >= big;
      if (heavy) {
        parts = turn % 3 ? 4 : 2;
        if (kind === 5) kind = 2;
      }
      return [
        block(
          o.seed + 5,
          clamp(ratio * hk, 0.45, 0.95),
          kind,
          (kind === 6 ? 0.055 : 0.065) + 0.03 * R(),
          parts,
          1,
          heavy,
        ),
        heavy ? min(hk, 1) * 0.95 : hk,
      ];
    }
    const cls = o.r >= 1.1 || (o.main && o.r >= 1) ? 2 : o.r >= 0.8 ? 1 : 0,
      hb = ratio < 0.6 ? 0 : 1,
      v = (R() * 8) | 0,
      key = cls * 20 + hb * 10 + v;
    if (!lib.has(key))
      lib.set(
        key,
        block(
          key * 131 + 7,
          hb ? 0.75 : 0.5,
          [2, 0, 5, 6, 1, 3, 4, 2][v],
          [0.12, 0.1, 0.09][cls],
          cls === 2 && !v ? 2 : 1,
          cls === 2,
        ),
      );
    return [lib.get(key), 1];
  };
  rocks.sort((a, b) => a.q.s - b.q.s);
  for (const o of rocks) {
    const st = !o.main && o.r < 1.2 ? 2 : 1,
      w = around(Rv, o.x, o.z, o.r, o.q, st),
      g = Rv.ground(o.x, o.z),
      gs = [];
    for (let k = 0; k < 8; k += st) gs[k] = Rv.ground(o.x + cos((k * PI) / 4) * o.r, o.z + sin((k * PI) / 4) * o.r);
    if (st > 1) for (let k = 1; k < 8; k += 2) gs[k] = 0.5 * (gs[k - 1] + gs[(k + 1) & 7]);
    const dry = g > w.y - 0.05;
    let top = w.y + o.h;
    if (o.h > 0) {
      top = mix(w.y, min(w.hiY, w.y + 1.2), 0.6) + o.h + 0.25 * sat(w.white * 1.5);
      if (o.main)
        top = min(top + o.h * (0.15 + 1.15 * ((o.rank > 0 ? 0.1 : 0.45) * o.rank - o.sink)), w.y + 0.5 + 0.75 * o.r);
    }
    if (dry) top = !o.main ? g + o.h : top < g + 0.3 * o.r ? g + clamp(o.h, 0.3 * o.r, 0.6 * o.r) : top;
    Object.assign(o, { w, g, gs, dry, top, ref: dry ? g : w.y });
  }
  for (const o of rocks) {
    const w = o.w;
    if (o.h < -0.5 && !o.dry) continue;
    const { R, rr, j, sg } = dice(rng(o.seed + 1)),
      rad = o.r * girthOf(o),
      fall = o.dry ? 0 : clamp(w.y - w.loY, 0, 0.2 * o.r);
    const [M, hk] = shape(o, (o.top - o.ref + fall) / rad, R);
    if (!o.dry && o.h > 0) o.top = o.ref + (o.top - o.ref) * hk;
    const H0 = o.top - o.ref,
      lift = max(fall, (o.low ? 0.45 : 0.28) * o.r - H0, 0),
      ref = o.ref - lift,
      H = H0 + lift;
    const D = clamp(ref - min(o.g, ...o.gs) + 0.4 + 0.15 * o.r, 0.5, 8);
    const yaw = atan2(w.fz, w.fx) - M.ca + (R() < 0.75 ? sg() * rr(0.5, 1.8) : j(3.14));
    const tone =
      K.alb *
      (!o.main
        ? mix(0.6, 1.6, o.tone)
        : mix(0.78, 1.3, o.r >= 2 ? [0.85, 0.35, 0.65, 0.15, 1, 0.5, 0.75, 0.25][turn % 8] : 0.4 * o.tone + 0.6 * R()));
    const grow = o.main && o.r > 2.6 && (o.dry || H0 > 1) ? [0.75, 0, 0.5, 0, 0.65, 0][nth++ % 6] * K.moss : 0;
    if (!ch || o.q.s - ch.s0 > 40) chunks.push((ch = { s0: o.q.s, s: ni, n: 0, b: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9] }));
    const b = ch.b,
      e = rad * 1.8;
    b[0] = min(b[0], o.x - e);
    b[1] = min(b[1], ref - D);
    b[2] = min(b[2], o.z - e);
    b[3] = max(b[3], o.x + e);
    b[4] = max(b[4], o.top);
    b[5] = max(b[5], o.z + e);
    list.push({
      o,
      M,
      rad,
      ref,
      H,
      D,
      yaw,
      tone,
      grow,
      seed: R(),
      ga: R() * 6.283,
      wk: K.wet * (o.low ? rr(0.3, 0.7) : o.main ? rr(0.85, 1.15) : rr(0.6, 0.95)),
    });
    nv += M.P.length;
    ni += M.T.length;
    ch.n += M.T.length;
  }
  const VB = new Float32Array(nv * 16),
    I = new Uint32Array(ni);
  nv = ni = 0;
  for (const { o, M, rad, ref, H, D, yaw, tone, grow, seed, ga, wk } of list) {
    const w = o.w,
      cy = cos(yaw),
      sy = sin(yaw),
      ky = clamp(H / (rad * M.ky), 0.5, 2),
      base = nv;
    const gx = cos(ga) * 0.3 * rad,
      gz = sin(ga) * 0.3 * rad,
      gr = rad * (0.45 + 0.4 * grow);
    //
    const listed = o.main && o.h > 0 && o.r >= 0.8 && !o.dry && w.speed > 0 ? o.r : -o.r;
    const flowK = sat(0.2 + w.speed / 8 + w.white * 0.6 + max(0, o.q.grade) * 3),
      foam = w.wet ? sat(w.white * 1.3 + 0.2 * flowK) : 0;
    while (rocks[lo0].q.s < o.q.s - 16) lo0++;
    const nb = [];
    for (let k = lo0; k < rocks.length && rocks[k].q.s < o.q.s + 16; k++) {
      const p = rocks[k];
      if (p !== o && abs(p.x - o.x) < p.r + o.r + 2 && dist(p, o) < p.r + o.r + 2) nb.push(p);
    }
    for (let i = 0; i < M.P.length; i++) {
      const p = M.P[i],
        n = M.N[i],
        a = M.A[i];
      const lx = (p[0] * cy - p[2] * sy) * rad,
        lz = (p[0] * sy + p[2] * cy) * rad,
        x = o.x + lx,
        z = o.z + lz,
        y = ref + p[1] * (p[1] >= 0 ? H : D);
      const an = (M.an[i] + yaw) * 1.27324 + 16,
        kf = floor(an),
        k0 = kf & 7,
        k1 = (k0 + 1) & 7,
        kt = an - kf;
      const wl = mix(w.ring[k0], w.ring[k1], kt),
        g = mix(o.g, mix(o.gs[k0], o.gs[k1], kt), sat(hyp(lx, lz) / o.r));
      let nx = n[0] * cy - n[2] * sy,
        nz = n[0] * sy + n[2] * cy,
        ny = n[1] / ky;
      const nl = 1 / (hyp(nx, ny, nz) || 1);
      nx *= nl;
      ny *= nl;
      nz *= nl;
      let occ =
        a[2] *
        mix(0.78, 1, ss(-0.1, 0.3 + 0.5 * H, y - (o.dry ? max(ref, g) : ref))) *
        mix(0.75, 1, ss(-0.1, 0.6, y - g));
      if (y > ref - 0.5)
        for (const q of nb) {
          if (y > q.top + 0.3) continue;
          const dx = q.x - x,
            dz = q.z - z,
            d = hyp(dx, dz) || 1,
            e = d - q.r * 0.9;
          if (e < 2)
            occ *=
              1 -
              0.45 * (1 - ss(-0.3, 2, e)) * sat(0.4 + (nx * dx + nz * dz) / d) * (1 - ss(q.top - 0.5, q.top + 0.3, y));
        }
      const expo = max(ref + a[3] * H - wl, 0.2),
        up = sat(0.3 - (nx * w.fx + nz * w.fz));
      const k = nv++ * 16;
      VB[k] = x;
      VB[k + 1] = y;
      VB[k + 2] = z;
      VB[k + 3] = y - wl;
      VB[k + 4] = nx;
      VB[k + 5] = ny;
      VB[k + 6] = nz;
      VB[k + 7] = tone * a[0];
      VB[k + 8] = occ;
      VB[k + 9] = a[1];
      VB[k + 10] = !w.wet
        ? 0.25 * K.wet
        : o.low
          ? expo * wk
          : min(
              expo * (0.45 + 0.22 * up * flowK + 0.08 * flowK) * wk,
              (0.9 + 0.9 * flowK * (0.5 + up) + 0.1 * o.r) * K.wet,
            );
      VB[k + 11] = grow > 0 ? 1 - hyp(lx - gx, lz - gz) / gr : -4;
      VB[k + 12] = seed;
      VB[k + 13] = yaw;
      VB[k + 14] = listed;
      VB[k + 15] = foam;
    }
    for (let i = 0; i < M.T.length; i++) I[ni++] = base + M.T[i];
  }
  return { V: VB, I, chunks, drawn: list.length, tris: ni / 3 };
}

const CODE = /*wgsl*/ `
struct RRO { @builtin(position) pos: vec4f, @location(0) w: vec4f, @location(1) n: vec4f, @location(2) c: vec4f, @location(3) @interpolate(flat) d: vec4f, @location(4) amb: vec4f };
fn rrN(p: vec3f) -> vec4f { return (noise3(p) - vec4f(0.514, 0.507, 0.496, 0.481)) * vec4f(3.47, 3.8, 3.6, 2.85); }
@vertex fn vs(@location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f, @location(3) d: vec4f) -> RRO {
  let up = vec3f(0.0, 1.0, 0.0); let lp = a.xyz + up * (1.5 + max(-a.w, 0.0));
  let l = select(groundCache(lp).rgb * 1.05, vec3f(0.0), frame.tm.w > 1.5);
  var tv = terrainVisN(lp + up * 0.6, up);
  if (tv > 0.001) { tv *= dynShadow1(lp) * sunAtt(lp); }
  return RRO(frame.viewProj * vec4f(a.xyz, 1.0), a, b, c, d, vec4f(mix(vec3f(lum(l)), l, 0.6), tv));
}
fn rrJ(u: f32, w: f32, on: f32, facing: f32) -> vec2f {
  let c = floor(u); let f = u - c - 0.25 - 0.5 * fract(sin(c * 91.7) * 4375.85);
  return vec2f((1.0 - smoothstep(0.0, w, abs(f))) * smoothstep(-0.4, 0.5, on) * (1.0 - smoothstep(0.6, 0.85, abs(facing))), c + step(0.0, f));
}
@fragment fn fs(i: RRO) -> GOut {
  let p = i.w.xyz; let h = i.w.w; let toC = frame.camPos.xyz - p; let dist = length(toC); let V = toC / dist;
  let m = frame.viewProj; let px = dist * 2.0 / (length(vec3f(m[0].y, m[1].y, m[2].y)) * frame.res.y);
  let r = abs(i.d.z);
  let big = smoothstep(0.7, 1.8, r) * (1.0 - smoothstep(0.5, 1.1, px));
  let k2 = 1.0 - smoothstep(0.1, 0.3, px); let k3 = 1.0 - smoothstep(0.02, 0.07, px);
  let gn = normalize(i.n.xyz);
  let ax = vec3f(cos(i.d.y), 0.0, sin(i.d.y)); let az = vec3f(-ax.z, 0.0, ax.x);
  let q = vec3f(dot(p, ax), p.y, dot(p, az)) + i.d.x * 37.0;
  let n1 = rrN(q / (6.0 + 2.5 * r)); let n2 = rrN(q / 4.5 + 0.3) * (1.0 - smoothstep(0.35, 0.9, px));
  var n3 = vec4f(0.0); if (k2 > 0.0) { n3 = rrN(q.zxy / 1.9 + 0.6) * k2; }
  var n4 = vec4f(0.0); if (k3 > 0.0) { n4 = rrN(q.yzx / 0.45 + 0.1) * k3; }
  let sp = 1.2 + 0.5 * r; let jw = (0.03 + 0.7 * px) / sp; let wob = n1.xy * 0.07 + n2.xy * 0.02;
  let J1 = rrJ((q.x + 0.25 * q.y + 0.2 * q.z) / sp + wob.x, jw, n1.y + 0.2, dot(gn, ax));
  let J2 = rrJ((q.z - 0.3 * q.y + 0.35 * q.x) / (sp * 1.25) + J1.y * 0.37 + wob.y, jw * 0.8, n1.x - 0.2, dot(gn, az));
  let J3 = rrJ((q.y + 0.25 * q.x - 0.15 * q.z) / (sp * 0.8) + J1.y * 0.61 + J2.y * 0.29 + wob.x, jw, -n1.y - 0.3, abs(gn.y) + 0.07);
  let crack = max(max(J1.x, J2.x), J3.x) * big;
  let cv = (hash33(vec3f(J1.y, J2.y, J3.y) + 300.0) - 0.5) * big;
  let bump = (ax * cv.x + az * cv.y + vec3f(0.0, cv.z, 0.0)) * 0.4 + n1.zxy * 0.07 + n2.zyx * 0.12 + n3.xyz * 0.15 + n4.xyz * 0.18;
  let N = normalize(gn + bump - gn * dot(bump, gn));
  let warm = fract(i.d.x * 91.7);
  var alb = vec3f(1.0, 0.99, 0.975) * i.n.w * mix(vec3f(0.93, 1.0, 1.08), vec3f(1.12, 1.0, 0.86), warm * warm);
  let run = rrN(q / vec3f(6.0, 20.0, 6.0)).x * (1.0 - abs(gn.y));
  let speck = clamp((n4.y + n4.z + 0.6 * (n3.z + n3.y)) * 0.8, -1.5, 1.5);
  let stain = smoothstep(0.2, 1.1, n1.x + 0.5 * n2.y);
  alb *= max(1.08 - 0.22 * stain + 0.1 * n2.x + 0.07 * n2.z + 0.12 * n3.y + 0.1 * n4.x + 0.12 * speck + 0.24 * cv.z - 0.12 * run, 0.55) * (1.0 + 0.1 * i.c.y) * (1.0 - 0.4 * crack);
  let reach = i.c.z * (1.0 + 0.25 * n1.y) + 0.08 * n2.y + 0.03 * n3.x;
  let ew = 0.05 + 0.1 * reach + 0.5 * px;
  let wet = 1.0 - smoothstep(reach - ew, reach + ew, h);
  if (i.c.w > -1.5) {
    let g1 = rrN(q / 7.0 + 0.47);
    let drift = 1.4 * i.c.w + g1.x + 0.4 * n2.y + 0.2 * n3.x + 0.4 * crack + 1.5 * (gn.y - 0.85);
    let moss = smoothstep(0.23 - px, 0.47 + px, drift) * smoothstep(reach + 0.1, reach + 0.5, h) * smoothstep(0.4, 0.7, gn.y);
    alb = mix(alb, mix(vec3f(0.08, 0.095, 0.05), vec3f(0.12, 0.125, 0.07), saturate(0.5 + 0.5 * g1.z + 0.3 * n2.x)), moss * 0.8);
  }
  alb *= mix(1.0, 0.38, wet);
  if (i.d.z > 0.0) { alb *= 1.0 + 0.15 * (1.0 - wet) * (1.0 - smoothstep(220.0, 300.0, dist)) * (1.0 - smoothstep(1.2, 2.6, h)); }
  let L = frame.sunDir.xyz;
  var sh = i.amb.w * smoothstep(-0.1, 0.15, dot(gn, L));
  if (sh > 0.001) { sh *= objShadow1(p + gn * 0.3); }
  let key = normalize(vec3f(-0.7, 0.62, 0.35));
  let form = mix(0.33, 1.85, smoothstep(-0.25, 0.9, 0.65 * dot(N, key) + 0.4 * N.y));
  let ao = i.c.x * (1.0 - 0.3 * crack);
  let sky = i.amb.rgb * (2.0 - smoothstep(250.0, 600.0, length(p.xz))) + frame.sunE.rgb * 0.022 * smoothstep(20.0, -130.0, p.z) * (1.0 - saturate(i.amb.w * 1.5));
  let bounce = i.amb.rgb * 0.2 * i.d.w * (1.0 - smoothstep(0.0, 1.2, h)) * (1.0 - saturate(N.y));
  let nl = max(dot(N, L) * 0.85 + 0.15 * max(dot(gn, L) + 0.1, 0.0), 0.0);
  var col = alb * (frame.sunE.rgb * nl * sh * 0.62 + sky * form * ao + bounce);
  if (frame.tm.w < 0.5 && wet > 0.01) {
    let Ns = normalize(gn + N); let Rf = reflect(-V, Ns);
    let film = wet * smoothstep(-0.3, 0.05, h) * (1.0 - 0.5 * crack);
    let fe = min(envBRDF(vec3f(0.035), 0.3, max(dot(Ns, V), 0.2)).g, 0.18);
    col += sky * fe * (0.1 + 0.3 * saturate(Rf.y) + 3.0 * pow(saturate(dot(Rf, key)), 4.0)) * film * ao;
    if (sh > 0.01) { col += ggxSpec(Ns, V, L, 0.4, vec3f(0.03)) * frame.sunE.rgb * sh * film * 0.5; }
  }
  return makeOut(col, p, p);
}`;

export const RIVER_ROCKS = { seed: 1, sat: 0.7, bank: 0, strew: 0, alb: 0.21, wet: 1, contrast: 1, moss: 1 };

//
export function riverRocks(ctx, opts = {}) {
  try {
    const prm = (k, d) => (ctx.param ? +ctx.param(k, d) : d);
    if (!ctx.terrain || ctx.baking || !ctx.addDrawable || !prm('riverRocks', 1)) return null;
    const t0 = performance.now(),
      K = { ...RIVER_ROCKS, ...opts };
    K.alb *= prm('riverRocksTone', 1) || 1;
    const Rv = riverOf(ctx, K);
    if (Rv.st.length < 4) return null;
    const Lo = layout(ctx, Rv, K),
      M = build(Rv, Lo.rocks, K);
    if (!M.I.length) return null;
    const buf = (d, usage) => {
      const b = ctx.device.createBuffer({ size: d.byteLength, usage, mappedAtCreation: true });
      new d.constructor(b.getMappedRange()).set(d);
      b.unmap();
      opts.own?.(b);
      return b;
    };
    const vb = buf(M.V, 32),
      ib = buf(M.I, 16);
    const vis = (pl, b) =>
      !pl ||
      pl.every((p) => p[0] * b[p[0] > 0 ? 3 : 0] + p[1] * b[p[1] > 0 ? 4 : 1] + p[2] * b[p[2] > 0 ? 5 : 2] + p[3] >= 0);
    const drawable = ctx.addDrawable({
      label: 'river-rocks',
      code: CODE,
      order: 1.5,
      cullMode: 'back',
      vertexBuffers: [
        {
          arrayStride: 64,
          attributes: [0, 1, 2, 3].map((i) => ({ shaderLocation: i, offset: i * 16, format: 'float32x4' })),
        },
      ],
      draw(p, view) {
        p.setVertexBuffer(0, vb);
        p.setIndexBuffer(ib, 'uint32');
        for (const c of M.chunks) if (vis(view.planes, c.b)) p.drawIndexed(c.n, 1, c.s);
      },
    });
    const stats = {
      ms: Math.round(performance.now() - t0),
      authored: Lo.authored,
      main: Lo.mains,
      rocks: M.drawn,
      tris: M.tris,
    };
    if (ctx.dev !== false) console.log('river rocks', JSON.stringify(stats));
    return (ctx.riverRocks = {
      drawable,
      stats,
      rocks: Lo.rocks.map((o) => ({ x: o.x, z: o.z, r: o.r, top: o.top, y: o.w.y, main: !!o.main })),
      dispose() {
        drawable.hidden = true;
        vb.destroy();
        ib.destroy();
      },
    });
  } catch (e) {
    console.warn('river rocks failed', e);
    return null;
  }
}
