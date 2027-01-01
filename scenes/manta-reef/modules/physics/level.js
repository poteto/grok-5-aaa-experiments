import { SLICE as T, viewAt, project, wrapT } from './route.js';
import { bodiesAt } from './manta-body.js';

export const EASE = { rise: 2.0, slope: 0.3, clear: 1.1 };
export const LEAN = { maxPitch: 0.26, maxPitchEscape: 0.4 };

export const riseNear = (path, t0) => path(t0 + 5)[1] - path(t0)[1];

function curve(W, S = 10) {
  const n = W.length,
    P = [W[0].map((v, e) => 2 * v - W[1][e]), ...W, W[n - 1].map((v, e) => 2 * v - W[n - 2][e])],
    out = [],
    acc = [0];
  for (let i = 1; i <= n - 1; i++)
    for (let j = i === 1 ? 0 : 1; j <= S; j++) {
      const u = j / S,
        a = P[i - 1],
        b = P[i],
        c = P[i + 1],
        d = P[i + 2];
      out.push(
        [0, 2].map(
          (e) =>
            0.5 *
            (2 * b[e] +
              (c[e] - a[e]) * u +
              (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * u * u +
              (3 * b[e] - a[e] - 3 * c[e] + d[e]) * u * u * u),
        ),
      );
      const k = out.length - 1;
      if (k) acc.push(acc[k - 1] + Math.hypot(out[k][0] - out[k - 1][0], out[k][1] - out[k - 1][1]));
    }
  const len = acc[acc.length - 1];
  return {
    len,
    at(l) {
      l = Math.max(0, Math.min(len, l));
      let lo = 0,
        hi = acc.length - 1;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (acc[m] <= l) lo = m;
        else hi = m;
      }
      const w = (l - acc[lo]) / (acc[hi] - acc[lo] || 1);
      return [out[lo][0] + (out[hi][0] - out[lo][0]) * w, 0, out[lo][1] + (out[hi][1] - out[lo][1]) * w];
    },
  };
}

export function easeGuide(G, S, g) {
  if (!g.circ || riseNear(g.path, S.t) < EASE.rise) return null;
  const D0 = -1,
    L0 = g.pace(D0),
    arc = (d) => {
      const e = wrapT(d - D0) + D0;
      return e < T / 2 ? g.pace(e) - L0 : g.circ.len + g.pace(e - T) - L0;
    };
  const c = g.circ.at(0),
    p0 = g.circ.at(L0),
    lc = -L0,
    a0 = Math.atan2(c[2] - p0[2], c[0] - p0[0]);
  const memo = new Map(),
    roof = (x, z) => {
      const k = Math.round(x * 3) * 8192 + Math.round(z * 3);
      let y = memo.get(k);
      if (y !== undefined) return y;
      y = G.top(x, z);
      for (let e = 0; e < 6; e++) y = Math.max(y, G.top(x + Math.cos(e * 1.047) * 1.1, z + Math.sin(e * 1.047) * 1.1));
      memo.set(k, y);
      return y;
    };
  const C0 = 3,
    C1 = T - 3,
    R = 8,
    acc = [0];
  for (let i = 0; i < (C1 - C0) * R; i++) {
    const d = C0 + i / R,
      v = (arc(d + 1 / R) - arc(d)) * R,
      edge = Math.min(1, (d - C0) / 1.5, (C1 - d) / 1.5);
    acc.push(acc[i] + edge * Math.max(0.1, 2.3 - v));
  }
  const made = (d) => {
    const x = Math.min(acc.length - 1.0001, Math.max(0, (d - C0) * R)),
      i = Math.floor(x);
    return d >= C1 ? 1 : (acc[i] + (acc[i + 1] - acc[i]) * (x - i)) / acc[acc.length - 1];
  };
  let best = null;
  for (const back of [12, 15, 19]) {
    const le = arc(back),
      end = g.circ.at(L0 + le),
      pre = g.circ.at(L0 + le - 2.5);
    for (const sg of [1, -1])
      for (const turn of [0.5, 0.8, 1.1, 1.4])
        for (const run of [4, 6.5, 9, 12])
          for (const fore of [1.3, 2.3]) {
            const go = (o, a, r) => [o[0] + Math.cos(a) * r, 0, o[2] + Math.sin(a) * r],
              a = a0 + sg * turn;
            const f = go(c, a0 + sg * 0.15, fore),
              h = go(f, a0 + sg * turn * 0.55, 2),
              e = go(h, a, run);
            if (e[0] < -13 || e[0] > 13 || e[2] < -25 || e[2] > 14) continue;
            const C = curve([
                p0,
                c,
                f,
                h,
                go(h, a, run / 2),
                e,
                [(e[0] + pre[0]) / 2, 0, (e[2] + pre[2]) / 2],
                pre,
                end,
              ]),
              extra = C.len - le;
            if (extra > 10) continue;
            const N = Math.max(8, Math.round(C.len / 0.5)),
              dl = C.len / N,
              Y = [];
            for (let i = 0; i <= N; i++) {
              const q = C.at(i * dl);
              Y.push(Math.max(c[1] - 0.1, roof(q[0], q[2]) + EASE.clear));
            }
            Y[N] = end[1];
            for (let i = N - 1; i >= 0; i--) Y[i] = Math.max(Y[i], Y[i + 1] - EASE.slope * dl);
            for (let i = 1; i < N; i++) Y[i] = Math.max(Y[i], Y[i - 1] - EASE.slope * dl);
            for (let i = 0; i <= N; i++) Y[i] = Math.min(Y[i], Math.max(c[1] + 0.1, c[1] + 0.45 * (i * dl - lc)));
            const Z = Y.map((_, i) => {
              let s = 0,
                w = 0;
              for (let j = -5; j <= 5; j++)
                if (i + j >= 0 && i + j <= N) {
                  s += Y[i + j];
                  w++;
                }
              const r = Math.min(1, (i * dl) / (lc + 1)),
                r2 = Math.min(1, (C.len - i * dl) / 4);
              const y0 = g.circ.at(Math.min(0, L0 + i * dl))[1],
                v = y0 + (s / w - y0) * r * r;
              return end[1] + (v - end[1]) * r2;
            });
            const at = (l) => {
              const q = C.at(l),
                x = Math.max(0, Math.min(N - 1e-6, l / dl)),
                i = Math.floor(x);
              q[1] = Z[i] + (Z[i + 1] - Z[i]) * (x - i);
              return q;
            };
            let cost = 1.5 * Math.max(0, extra) + 14 * (at(lc + g.pace(5))[1] - at(lc)[1]);
            if (best && cost > best.cost) continue;
            let prev = null,
              pv = null;
            for (let d = 0; d < back + 2; d += 0.75) {
              const l = arc(d) + extra * made(d),
                q = l < C.len ? at(l) : g.circ.at(L0 + l - extra),
                s = S.t + d,
                pr = project(s, q),
                eye = viewAt(s).p;
              if (l < C.len - 3) cost += 20 * Math.max(0, G.top(q[0], q[2]) + 0.8 - q[1]);
              if (d <= 4.5) {
                if (!(pr[2] > 1 && Math.abs(pr[0]) < 0.9 && Math.abs(pr[1]) < 0.85)) cost += 3;
              } else if (d > 7 && pr[2] > 0.5 && pr[2] < 14 && Math.abs(pr[0]) < 1.05 && Math.abs(pr[1]) < 1.1) {
                cost += 2;
                for (const b of [].concat(bodiesAt(s)))
                  if (Math.hypot(b.pos[0] - q[0], b.pos[1] - q[1], b.pos[2] - q[2]) < 4) cost += 5;
              }
              if (Math.hypot(q[0] - eye[0], q[1] - eye[1], q[2] - eye[2]) < 6.5) cost += 6;
              if (prev) {
                const v = [q[0] - prev[0], q[2] - prev[2]],
                  w = Math.hypot(...v) || 1;
                cost += 30 * Math.max(0, Math.abs(q[1] - prev[1]) / w - 0.35);
                if (pv) cost += 25 * Math.max(0, 0.88 - (v[0] * pv[0] + v[1] * pv[1]) / w);
                pv = [v[0] / w, v[1] / w];
              }
              prev = q;
            }
            if (!best || cost < best.cost) best = { cost, at, C, extra };
          }
  }
  if (!best) return null;
  const { at, C, extra } = best,
    M = Math.round(T * 12),
    tab = [];
  for (let i = 0; i <= M; i++) {
    const d = D0 + i / 12,
      l = (i === M ? g.circ.len : arc(d)) + extra * made(d);
    tab.push(l < C.len ? at(l) : g.circ.at(L0 + l - extra));
  }
  return {
    ...g,
    path: (s) => {
      const u = (wrapT(s - S.t - D0) / T) * M,
        i = Math.min(M - 1, Math.floor(u)),
        p = tab[i],
        q = tab[i + 1],
        w = u - i;
      return [p[0] + (q[0] - p[0]) * w, p[1] + (q[1] - p[1]) * w, p[2] + (q[2] - p[2]) * w];
    },
  };
}
