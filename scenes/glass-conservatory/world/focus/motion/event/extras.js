import { sub, len, norm, cross } from '../../../gen/plants-flora.js';

export function catchLeaves(B, list, at, bone) {
  const o = B.of('leaf'),
    v0 = o.n;
  return () => {
    const P = o.position,
      K = o.bind,
      E = o.extra,
      bases = list.map((l) => at(l[0])),
      bones = list.map(() => bone());
    let cur = -1,
      v = v0,
      blade = false;
    while (v < o.n) {
      const key = E[4 * v + 2],
        mode = Math.floor(E[4 * v] + 0.005);
      let e = v + 1;
      while (e < o.n && E[4 * e + 2] === key && Math.floor(E[4 * e] + 0.005) === mode) e++;
      const p = [P[3 * v], P[3 * v + 1], P[3 * v + 2]];
      let best = -1,
        d = 0.02;
      bases.forEach((b, i) => {
        const q = len(sub(p, b));
        if (q < d) {
          d = q;
          best = i;
        }
      });
      if (mode === 3 && blade) {
        if (cur === list.length - 1 || best <= cur) break;
      }
      if (best >= 0 && mode === 3) {
        cur = best;
        blade = false;
      }
      if (mode !== 3) blade = true;
      if (cur >= 0)
        for (let i = v; i < e; i++) {
          K[3 * i] = K[3 * i + 1] = bones[cur];
          K[3 * i + 2] = 1;
        }
      v = e;
    }
    return bones;
  };
}

export const SQUASH = { per: 0.05, max: 0.09, hz: 8, zeta: 0.45, rise: 0.02, hold: 0.015 };
export function squash(rec, tm, vLand, fps, com, hull, o = SQUASH) {
  if (tm.land == null) return () => null;
  const A = Math.min(o.max, o.per * vLand),
    w = 6.2832 * o.hz,
    wd = w * Math.sqrt(1 - o.zeta ** 2);
  return (f) => {
    const t = f / fps - tm.land;
    if (t < 0 || t > 0.6) return null;
    const u = t - o.rise - o.hold,
      s =
        t < o.rise
          ? A * Math.sin((0.5 * Math.PI * t) / o.rise)
          : u < 0
            ? A
            : A * Math.exp(-o.zeta * w * u) * Math.cos(wd * u);
    if (Math.abs(s) < 0.002) return null;
    const M = rec[f].M,
      sy = 1 - s,
      sx = 1 / Math.sqrt(sy);
    const cx = M[0] * com[0] + M[1] * com[1] + M[2] * com[2] + M[3],
      cz = M[8] * com[0] + M[9] * com[1] + M[10] * com[2] + M[11];
    let y0 = 9;
    for (const p of hull) y0 = Math.min(y0, M[4] * p[0] + M[5] * p[1] + M[6] * p[2] + M[7]);
    return (Q) => [
      Q[0] * sx,
      Q[1] * sx,
      Q[2] * sx,
      cx + (Q[3] - cx) * sx,
      Q[4] * sy,
      Q[5] * sy,
      Q[6] * sy,
      y0 + (Q[7] - y0) * sy,
      Q[8] * sx,
      Q[9] * sx,
      Q[10] * sx,
      cz + (Q[11] - cz) * sx,
    ];
  };
}

export const FLICK = { amp: 0.25, low: 0.6, rise: 0.05, fall: 0.14, reach: 0.05, speed: 1.4, hz: 3.2 };
export function flick(fronds, rec, struck, fps, floor = () => 0, o = FLICK) {
  const ap = (M, p) => [
    M[0] * p[0] + M[1] * p[1] + M[2] * p[2] + M[3],
    M[4] * p[0] + M[5] * p[1] + M[6] * p[2] + M[7],
    M[8] * p[0] + M[9] * p[1] + M[10] * p[2] + M[11],
  ];
  const turn = (M, ax, a, c) => {
    const s = Math.sin(a),
      k = Math.cos(a),
      t = 1 - k,
      [x, y, z] = ax;
    const R = [
        t * x * x + k,
        t * x * y - s * z,
        t * x * z + s * y,
        t * x * y + s * z,
        t * y * y + k,
        t * y * z - s * x,
        t * x * z - s * y,
        t * y * z + s * x,
        t * z * z + k,
      ],
      O = new Array(12);
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) O[4 * i + j] = R[3 * i] * M[j] + R[3 * i + 1] * M[4 + j] + R[3 * i + 2] * M[8 + j];
      O[4 * i + 3] = c[i] + R[3 * i] * (M[3] - c[0]) + R[3 * i + 1] * (M[7] - c[1]) + R[3 * i + 2] * (M[11] - c[2]);
    }
    return O;
  };
  let count = 0;
  fronds.forEach((F, fi) => {
    const hits = F.G.map((g) => {
      let t = Infinity;
      for (const id of g.ids) if (struck.has(id)) t = Math.min(t, struck.get(id));
      return t;
    });
    F.G.forEach((g, gi) => {
      let best = 0,
        t0 = 0;
      F.G.forEach((h, hi) => {
        if (hits[hi] === Infinity) return;
        const d = Math.abs(h.u - g.u) * F.L,
          same = h.side === g.side,
          R = same ? o.reach : o.reach * 0.6;
        if (d > R) return;
        const w = (1 - d / R) ** 1.3 * (same ? 1 : 0.55);
        if (w > best) {
          best = w;
          t0 = hits[hi] + d / o.speed;
        }
      });
      if (best < 0.05) return;
      count++;
      const j1 = (g.u * 97.31 + fi * 0.37) % 1,
        j2 = (g.u * 53.17 + gi * 0.61) % 1,
        A = o.amp * (fi ? o.low : 1) * best * (0.7 + 0.6 * j1),
        fall = o.fall * (0.75 + 0.6 * j2),
        w = 6.2832 * o.hz * (0.8 + 0.4 * j1);
      const curve = (t) =>
        t <= 0
          ? 0
          : t < o.rise
            ? Math.sin((0.5 * Math.PI * t) / o.rise)
            : Math.exp(-(t - o.rise) / fall) *
              (0.75 * Math.cos(0.5 * w * (t - o.rise) * 0.6) + 0.25 * Math.cos(w * (t - o.rise)));
      for (let f = Math.floor(t0 * fps); f < rec.length && f / fps < t0 + 1.6; f++) {
        const Q = rec[f].F[fi],
          t = f / fps - t0;
        const ids = g.ids.map((i) => i - F.first),
          M0 = Q[ids[0]],
          b = ap(M0, g.pts[0]),
          e = ap(Q[ids[g.n - 1]], g.pts[g.n]);
        let ax = cross(sub(e, b), [0, -1, 0]);
        if (len(ax) < 0.01) continue;
        ax = norm(ax);
        const L = len(sub(e, b)),
          room =
            Math.asin(Math.max(-1, Math.min(1, (e[1] - b[1]) / L))) +
            Math.asin(Math.max(-1, Math.min(1, (b[1] - floor(e[0], e[2]) - 0.04) / L))),
          Af = Math.min(A, Math.max(0, room));
        const out = [];
        for (let k = 0; k < g.n; k++) {
          let M = Q[ids[k]];
          for (const [a, c] of out) M = turn(M, ax, a, c);
          const a = Af * (k ? 0.45 / (g.n - 1) : 0.55) * curve(t - 0.018 * k),
            c = ap(M, g.pts[k]);
          out.push([a, c]);
          Q[ids[k]] = turn(M, ax, a, c);
        }
      }
    });
  });
  return count;
}

export const twigFlare = (t) => {
  const x = Math.min(1, Math.max(0, 1 - t / 0.1));
  return 1 + 0.7 * x * x * (3 - 2 * x);
};
