import {
  TAU,
  rng,
  clamp,
  mix,
  sstep,
  add,
  sub,
  mul,
  mad,
  dot,
  len,
  dist,
  norm,
  lerp3,
  comb,
  frame,
  jit,
  vn3,
} from './util.js';
import { TUFT, NTUFT, BRUSH, NBRUSH, SPRAY, NSPRAY, DEAD, NDEAD, BLOB, NBLOB } from './kit.js';

export const GROW = {
  split: 0.85,
  splitL: 0.72,
  splitW: 1.35,
  top: 0.3,
  keepRim: 0.2,
  rimL: 0.85,
  rimW: 1.0,
  up: 0.15,
  jit: 0.18,
  heart: 0.45,
  heartW: 1.0,
  heartBack: 0.25,
  tcount: 2,
  tuftW: 0.6,
  tuftL: 1.3,
  tjit: 0.55,
  gap: 0.3,
  gapS: 2.5,
  twigs: 0.4,
  cell: 0.9,
  far: 1.6,
  edge: 0.5,
  edgeL: 0.95,
  edgeW: 1.25,
  edgeN: 0.8,
  edgeKeep: 0.9,
  edgeAo: 0.95,
  burnt: {
    edge: 1.0,
    edgeN: 1.2,
    edgeKeep: 1,
    edgeL: 0.97,
    edgeW: 1.3,
    heart: 0.36,
    gap: 0.35,
    top: 0,
    splitW: 1.2,
    tuftW: 0.55,
  },
};

export function xform(t, M) {
  const w = t.h * t.wid,
    sc = 1 / Math.max(M.top, 0.9),
    sx = w * sc,
    sy = t.h * sc;
  return {
    sx,
    sy,
    p: (a) => [a[0] * sx, a[1] * sy, a[2] * sx],
    inv: (a) => [a[0] / sx, a[1] / sy, a[2] / sx],
    d: (a) => norm([a[0] * sx, a[1] * sy, a[2] * sx]),
  };
}

function anchors(T, X) {
  const A = [];
  for (const l of T.limbs) {
    if (l.dead || l.rootlet || l.splinterShard || l.stub) continue;
    const n = l.pts.length - 1;
    for (let i = 0; i < n; i++) {
      const a = X.p(l.pts[i]),
        b = X.p(l.pts[i + 1]),
        s = Math.max(1, Math.ceil(dist(a, b) / 0.15));
      for (let k = 0; k < s; k++) {
        const u = k / s;
        A.push({ p: lerp3(a, b, u), r: mix(l.rad[i], l.rad[i + 1], u) * X.sy, l });
      }
    }
    A.push({ p: X.p(l.pts[n]), r: l.rad[n] * X.sy, l });
  }
  return A;
}

export function primitives(M, X, kept) {
  const P = (v) => [M.P[v * 3] * X.sx, M.P[v * 3 + 1] * X.sy, M.P[v * 3 + 2] * X.sx],
    N = (v) => [M.N[v * 3], M.N[v * 3 + 1], M.N[v * 3 + 2]];
  const ao = (v) => M.A[v * 4],
    I = M.I,
    out = [];
  const wedge = (i, kind) => {
    const t = I[i],
      a = I[i + 1],
      b = I[i + 2],
      A = P(a),
      B = P(b),
      C = P(t),
      m = lerp3(A, B, 0.5),
      d = sub(C, m),
      L = len(d);
    out.push({
      kind,
      v: t,
      p: m,
      d: mul(d, 1 / (L || 1)),
      L,
      W: dist(A, B) / 2,
      n: N(a),
      ao0: ao(a),
      ao1: ao(t),
      tone: M.A[t * 4 + 2],
      brown: M.X[t * 4 + 1],
      seed: M.X[t * 4 + 2],
      sun: M.X[t * 4 + 3],
    });
  };
  let i = M.woodTris * 3;
  for (; i < M.shared;) {
    const a = I[i],
      b = I[i + 1],
      c = I[i + 2];
    if (M.A[a * 4 + 1] !== 1) {
      i += 3;
      continue;
    }
    if (M.X[a * 4 + 3] < -0.5) {
      const A = [a, b, c],
        B = [I[i + 3], I[i + 4], I[i + 5]],
        C = [I[i + 6], I[i + 7], I[i + 8]];
      const t = A.find((v) => B.includes(v) && C.includes(v));
      if (
        t !== undefined &&
        A.filter((v) => B.includes(v)).length === 2 &&
        A.filter((v) => C.includes(v)).length === 2 &&
        t > Math.max(...A.filter((v) => v !== t))
      ) {
        const keep = (kept(i) ? 1 : 0) + (kept(i + 3) ? 1 : 0) + (kept(i + 6) ? 1 : 0);
        if (keep) {
          const bs = [...new Set([...A, ...B, ...C])].filter((v) => v !== t),
            Q = bs.map(P),
            m = mul(add(add(Q[0], Q[1]), Q[2]), 1 / 3),
            d = sub(P(t), m),
            L = len(d);
          out.push({
            kind: 1,
            v: t,
            p: m,
            d: mul(d, 1 / (L || 1)),
            L,
            W: (dist(Q[0], m) + dist(Q[1], m) + dist(Q[2], m)) / 3,
            keep: keep / 3,
            n: N(bs[0]),
            ao0: (ao(bs[0]) + ao(bs[1]) + ao(bs[2])) / 3,
            ao1: ao(t),
            tone: M.A[t * 4 + 2],
            brown: M.X[t * 4 + 1],
            seed: M.X[t * 4 + 2],
            sun: -1 - M.X[t * 4 + 3],
          });
        }
        i += 9;
        continue;
      }
      if (kept(i)) {
        const Q = A.map(P),
          m = mul(add(add(Q[0], Q[1]), Q[2]), 1 / 3),
          far = Q.reduce((x, y) => (dist(y, m) > dist(x, m) ? y : x)),
          L = dist(far, m) * 1.6;
        const d = norm(sub(far, m));
        out.push({
          kind: 3,
          v: a,
          p: mad(m, d, -L / 2),
          d,
          L,
          W: L * 0.4,
          keep: 1,
          n: N(a),
          ao0: ao(a),
          ao1: ao(a),
          tone: M.A[a * 4 + 2],
          brown: M.X[a * 4 + 1],
          seed: M.X[a * 4 + 2],
          sun: -1 - M.X[a * 4 + 3],
        });
      }
      i += 3;
      continue;
    }
    if (b === a + 1 && c === a + 2) {
      if (kept(i)) wedge(i, 4);
      i += 3;
      continue;
    }
    i += 3;
  }
  for (i = M.shared; i + 5 < M.far; i += 6) wedge(i, 0);
  return out;
}

export function growFoliage(rec, t, M, o = {}, kept = () => true) {
  const G = { ...GROW, ...o, ...(t.burnt ? { ...GROW.burnt, ...o.burnt } : null) },
    T = rec.T,
    X = xform(t, M),
    r = rng(T.seed * 7 + 3);
  const list = [],
    twigs = [],
    groups = [],
    tw = [];
  if (!T.pads.length) return { tufts: list, twigs, groups, far: [] };
  const pick = (a, n) => a + Math.min(n - 1, Math.floor(r() * n));
  const prims = primitives(M, X, kept);
  let top = 0;
  for (const q of prims) top = Math.max(top, q.p[1] + q.d[1] * q.L);
  let expo = () => 0;
  if (G.edge > 0) {
    const cs = 0.35,
      grid = new Map(),
      kk = (x, y, z) => (x + 64) * 16384 + (y + 64) * 128 + z + 64;
    for (const q of prims) {
      const c = mad(q.p, q.d, q.L * 0.5),
        k = kk(Math.floor(c[0] / cs), Math.floor(c[1] / cs), Math.floor(c[2] / cs));
      grid.set(k, (grid.get(k) || 0) + 1);
    }
    const at = (c) => {
      let s = 0;
      const x = c[0] / cs - 0.5,
        y = c[1] / cs - 0.5,
        z = c[2] / cs - 0.5,
        i = Math.floor(x),
        j = Math.floor(y),
        k = Math.floor(z);
      for (let a = 0; a < 8; a++) {
        const u = a & 1,
          v = (a >> 1) & 1,
          w = a >> 2;
        s +=
          (grid.get(kk(i + u, j + v, k + w)) || 0) *
          (u ? x - i : 1 - x + i) *
          (v ? y - j : 1 - y + j) *
          (w ? z - k : 1 - z + k);
      }
      return s;
    };
    const vals = prims
      .filter((q) => q.kind === 0)
      .map((q) => at(mad(q.p, q.d, q.L + 0.25)))
      .sort((a, b) => a - b);
    const th = vals[Math.floor(vals.length * G.edgeN * 0.5)] || 1;
    expo = (q) => sstep(th * 1.6, th * 0.4, at(mad(q.p, q.d, q.L + 0.25)));
  }
  for (const q of prims) {
    const base = {
      n: norm(q.n),
      ao0: q.ao0,
      ao1: q.ao1,
      tone: q.tone,
      brown: q.brown,
      seed: q.seed,
      sun0: q.sun,
      v: q.v,
      roll: r() * TAU,
      rank: r(),
    };
    if (G.gap > 0 && q.kind < 4) {
      const c = mad(q.p, q.d, q.L * 0.4);
      if (vn3(c[0] * G.gapS + T.seed, c[1] * G.gapS * 1.4, c[2] * G.gapS, 5) < G.gap) continue;
    }
    if (q.kind === 0) {
      const ex = G.edge > 0 ? expo(q) : 0;
      if (ex > 0 && r() < G.edge * ex) {
        list.push({
          ...base,
          ao1: q.ao1 * G.edgeAo,
          kind: 0,
          p: q.p,
          d: q.d,
          L: q.L * G.edgeL * r.r(0.85, 1.1),
          W: q.W * G.edgeW,
          tpl: pick(SPRAY, NSPRAY),
        });
        if (r() < G.edgeKeep) continue;
      }
      if (r() < G.keepRim) {
        list.push({
          ...base,
          kind: 0,
          p: mad(q.p, q.d, q.L * 0.1),
          d: q.d,
          L: q.L * G.rimL,
          W: q.W * G.rimW,
          tpl: pick(BRUSH, NBRUSH),
        });
        continue;
      }
      const n = Math.floor(G.split * (1 + G.top * sstep(t.h * 0.6, t.h, q.p[1])) + r());
      for (let k = 0; k < n; k++) {
        const u = n === 1 ? r.r(0.1, 0.4) : ((k + r()) / n) * 0.6,
          p = mad(q.p, q.d, q.L * u);
        const d = norm(add(add(q.d, [0, G.up, 0]), jit(r, G.jit)));
        list.push({
          ...base,
          ao0: mix(q.ao0, q.ao1, u * 0.6),
          kind: 0,
          p,
          d,
          L: q.L * G.splitL * r.r(0.8, 1.2),
          W: q.W * G.splitW * r.r(0.8, 1.2),
          tpl: pick(TUFT, NTUFT),
          roll: r() * TAU,
          rank: r(),
        });
      }
    } else if (q.kind === 1 || q.kind === 3) {
      if (r() < G.heart * (q.keep < 1 ? 0.35 + 0.65 * q.keep : 1)) {
        const back = q.kind === 1 ? G.heartBack * q.L : 0;
        list.push({
          ...base,
          kind: 1,
          p: mad(q.p, q.d, -back),
          d: q.d,
          L: q.L + back,
          W: q.W * G.heartW * (0.6 + 0.4 * q.keep),
          tpl: pick(BRUSH, NBRUSH),
        });
      }
    } else if (q.kind === 4 && r() < 0.34)
      list.push({ ...base, kind: 2, p: q.p, d: q.d, L: q.L, W: q.L * 0.5, tpl: pick(DEAD, NDEAD) });
  }
  for (const s of rec.tufts) {
    const p = X.p(s.p),
      d = X.d(s.ax),
      L = s.L * X.sy,
      dead = s.brown > 0.6;
    const base = {
      kind: 2,
      n: norm(s.n),
      ao0: Math.min(1, s.ao * 0.65),
      ao1: Math.min(1, s.ao * 1.25),
      tone: s.rnd,
      brown: s.brown,
      seed: r(),
      sun0: s.sun,
      v: -1,
    };
    const dd = dead ? norm(add(d, [0, -0.5, 0])) : d;
    if (G.tcount > 1 && !dead) {
      const [fu, fw] = frame(dd),
        fa = r() * TAU,
        sc = (1 / Math.sqrt(G.tcount)) * 1.15;
      for (let k = 0; k < G.tcount; k++) {
        const an = fa + (k / G.tcount) * TAU,
          sd = comb(fu, Math.cos(an), fw, Math.sin(an));
        const d2 = k ? norm(add(comb(dd, 1, sd, G.tjit), [0, 0.15, 0])) : dd,
          p2 = k ? mad(mad(p, dd, -L * 0.1), sd, L * 0.3) : mad(p, dd, L * 0.25);
        list.push({
          ...base,
          p: p2,
          d: d2,
          L: L * G.tuftL * sc,
          W: L * G.tuftW * sc * 1.1,
          tpl: pick(TUFT, NTUFT),
          roll: r() * TAU,
          rank: r(),
        });
      }
    } else
      list.push({
        ...base,
        p,
        d: dd,
        L: L * G.tuftL,
        W: L * G.tuftW,
        tpl: dead ? pick(DEAD, NDEAD) : pick(TUFT, NTUFT),
        roll: r() * TAU,
        rank: r(),
      });
    if (r() < G.twigs) tw.push({ p, d });
  }
  for (const q of list) {
    const y = q.p[1] + q.d[1] * q.L * 1.1;
    if (y > top && q.d[1] > 0.1) q.L = Math.max(q.L * 0.4, (top - q.p[1]) / (q.d[1] * 1.1));
  }
  if (G.twigs) {
    const A = anchors(T, X),
      grid = new Map(),
      key = (x, y, z) => (x + 64) * 16384 + (y + 64) * 128 + (z + 64),
      cs = 0.5;
    for (const a of A) {
      const k = key(Math.floor(a.p[0] / cs), Math.floor(a.p[1] / cs), Math.floor(a.p[2] / cs));
      (grid.get(k) || grid.set(k, []).get(k)).push(a);
    }
    for (const { p, d } of tw) {
      const cx = Math.floor(p[0] / cs),
        cy = Math.floor(p[1] / cs),
        cz = Math.floor(p[2] / cs);
      let an = null,
        bd = 0.7;
      for (let x = -1; x <= 1; x++)
        for (let y = -1; y <= 1; y++)
          for (let z = -1; z <= 1; z++)
            for (const a of grid.get(key(cx + x, cy + y, cz + z)) || []) {
              if (a.l.lvl === 0) continue;
              const v = sub(p, a.p),
                l = len(v),
                c = l * (1.4 - (0.6 * dot(v, d)) / (l || 1));
              if (c < bd) {
                bd = c;
                an = a;
              }
            }
      if (!an) continue;
      const L = dist(an.p, p);
      if (L < 0.1) continue;
      twigs.push({
        pts: [an.p, add(lerp3(an.p, mad(p, d, -L * 0.35), 0.6), [0, -0.02, 0]), mad(p, d, 0.05)],
        r0: clamp(an.r * 0.6, 0.009, 0.016),
        r1: 0.006,
      });
    }
  }
  const cells = new Map(),
    mid = (q) => mad(q.p, q.d, q.L * 0.5),
    ck = (c, z) => (Math.floor(c[0] / z) + 50) * 10000 + (Math.floor(c[1] / z) + 50) * 100 + Math.floor(c[2] / z) + 50;
  for (const q of list) {
    const k = ck(mid(q), G.cell);
    (cells.get(k) || cells.set(k, []).get(k)).push(q);
  }
  const tufts = [],
    farCells = new Map();
  for (const L of cells.values()) {
    L.sort((a, b) => a.rank - b.rank);
    let c = [0, 0, 0];
    for (const q of L) c = mad(c, mid(q), 1 / L.length);
    let R = 0;
    for (const q of L) R = Math.max(R, dist(c, q.p) + q.L);
    const gi = groups.length;
    groups.push({ c, r: R, t0: tufts.length, n: L.length });
    const ph = r();
    L.forEach((q, j) => {
      q.g = gi;
      q.rank = (j + ph) / L.length;
      tufts.push(q);
    });
    const k = ck(c, G.far);
    (farCells.get(k) || farCells.set(k, []).get(k)).push(...L);
  }
  const far = [];
  for (const L of farCells.values()) {
    if (L.length < 4) continue;
    let c = [0, 0, 0],
      area = 0;
    for (const q of L) {
      const w = q.L * q.W;
      c = mad(c, mid(q), w);
      area += w;
    }
    c = mul(c, 1 / area);
    let vx = 0,
      vy = 0;
    for (const q of L) {
      const m = mid(q),
        w = q.L * q.W;
      vx += (w * ((m[0] - c[0]) ** 2 + (m[2] - c[2]) ** 2)) / 2;
      vy += w * (m[1] - c[1]) ** 2;
    }
    const rx = Math.sqrt(vx / area) * 1.9 + 0.15,
      ry = Math.sqrt(vy / area) * 1.9 + 0.15;
    far.push({
      c,
      rx,
      ry,
      list: L,
      fill: clamp(Math.sqrt(area / (Math.PI * rx * ry) / 1.5), 0.5, 1.1),
      tpl: pick(BLOB, NBLOB),
      roll: r() * TAU,
    });
  }
  return { tufts, twigs, groups, far };
}

export function growDead(rec, t, M) {
  const T = rec.T,
    X = xform(t, M),
    r = rng(T.seed * 11 + 5),
    out = [],
    snag = T.kind === 'snag';
  for (const l of T.limbs) {
    if (l.root || l.rootlet || l.stub || l.splinterShard || l.cap !== 'point') continue;
    if (!(snag || l.dead) || l.lvl < 2) continue;
    const P = l.pts.map(X.p),
      n = P.length - 1;
    let L = 0;
    for (let i = 0; i < n; i++) L += dist(P[i], P[i + 1]);
    const cnt = Math.floor(L * (snag ? 5 : 4) + r());
    for (let k = 0; k < cnt; k++) {
      const u = r.r(0.3, 0.95) * n,
        i = Math.min(n - 1, Math.floor(u)),
        p = lerp3(P[i], P[i + 1], u - i),
        tg = norm(sub(P[i + 1], P[i]));
      const [a, b] = frame(tg),
        th = r() * TAU,
        side = comb(a, Math.cos(th), b, Math.sin(th));
      const d = norm(comb(tg, 0.8, side, 0.8, [0, 1, 0], r.s(0.3))),
        len_ = r.r(0.1, 0.3) * (1.2 - 0.5 * (u / n));
      const m = add(mad(p, d, len_ * 0.5), jit(r, len_ * 0.12)),
        e = add(mad(m, d, len_ * 0.5), jit(r, len_ * 0.15));
      out.push({ pts: [p, m, e], r0: 0.011, r1: 0.005, src: l });
      if (r() < 0.5) {
        const d2 = norm(add(d, jit(r, 0.9)));
        out.push({ pts: [m, mad(m, d2, len_ * 0.5)], r0: 0.008, r1: 0.005, src: l });
      }
    }
  }
  return out;
}
