import { add, scale, len, mix3, noise3 } from '../../../gen/plants-flora.js';
import { ss } from '../../../physics/acts/brush-rig.js';
import { wood } from '../../../physics/acts/drop-geo.js';

const marks = (B) => Object.fromEntries(Object.entries(B.m).map(([m, g]) => [m, g.n]));

function bender(P, keys) {
  const n = P.length - 1;
  let D = P.map((_, i) => {
    const u = i / n;
    let k = 0;
    while (k < keys.length - 2 && keys[k + 1][0] < u) k++;
    const [u0, a] = keys[k],
      [u1, b] = keys[k + 1];
    return mix3(a, b, ss(u0, u1, u));
  });
  const fixed = D.map((d) => len(d) === 0);
  for (let it = 0; it < 8; it++)
    D = D.map((d, i) => (i && i < n && !fixed[i] ? scale(add(add(D[i - 1], D[i + 1]), scale(d, 2)), 0.25) : d));
  return { P, D };
}
function nearest(F, x, y, z) {
  let b = 0,
    d = 1e9;
  const P = F.P;
  for (let i = 0; i < P.length; i++) {
    const q = P[i],
      e = (x - q[0]) ** 2 + (y - q[1]) ** 2 + (z - q[2]) ** 2;
    if (e < d) {
      d = e;
      b = i;
    }
  }
  return [b, Math.sqrt(d)];
}

const share = (P, q) => {
  const [i, d] = nearest({ P }, ...q);
  return [i / (P.length - 1), d];
};
const resampled = (P, n) =>
  P.length === n + 1
    ? P
    : Array.from({ length: n + 1 }, (_, i) => {
        const f = (i / n) * (P.length - 1),
          j = Math.min(P.length - 2, f | 0);
        return mix3(P[j], P[j + 1], f - j);
      });

export function woodLook(on) {
  if (!on) return { wood, pin() {}, bend() {} };
  let limb = null,
    twig = null,
    m0 = {},
    m1 = {},
    bones = null;
  const pins = new Map(),
    cands = [];
  const draw = (B, P, rad, o = {}) => {
    if ((o.mat || 'bark') !== 'bark') return wood(B, P, rad, o);
    const n = P.length - 1,
      Z = [0, 0, 0];
    const b = B.bind,
      fixed = Array.isArray(b) && b[0] === 0;
    if (!twig && typeof b === 'function' && n >= 16) {
      twig = bender(resampled(P, 64), [
        [0, Z],
        [0.3, [0, -0.007, 0.004]],
        [0.55, [0, 0.003, -0.003]],
        [0.75, Z],
        [1, [0, 0.008, -0.004]],
      ]);
      m1 = marks(B);
      bones = new Set();
      for (const q of P) {
        const k = b(q);
        if (k[0]) bones.add(k[0]);
        if (k[1]) bones.add(k[1]);
      }
      let best = null;
      for (const c of cands) {
        const [u, dist] = share(c.P, P[0]);
        if (dist < 0.03 && (!best || dist <= best.dist)) best = { ...c, u, dist };
      }
      if (best) {
        const Q = resampled(best.P, 110),
          s = Math.sign(Q[110][0] - Q[0][0]) || 1,
          k = (x, y, z) => [s * x, y, z],
          u = Math.abs(best.u - 0.55) < 0.02 ? 0.55 : best.u,
          a = (x) => (x * u) / 0.55,
          e = (x) => u + ((x - 0.55) * (1 - u)) / 0.45;
        limb = bender(Q, [
          [0, Z],
          [a(0.15), Z],
          [a(0.3), k(0, -0.018, 0.01)],
          [a(0.44), k(0, 0.006, -0.004)],
          [u, Z],
          [e(0.75), k(0, -0.016, 0.01)],
          [1, k(-0.01, 0.03, -0.01)],
        ]);
        m0 = best.m;
      }
    } else if (!twig && fixed && n >= 30) cands.push({ P, m: marks(B) });
    else if (n === 1 && Array.isArray(b) && !fixed && !bones?.has(b[0])) pins.set(b[0], P[0]);
    else if (n === 2 && cands.length && len([P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]]) < 0.15) {
      if (twig && Array.isArray(b) && bones.has(b[0])) return;
      if (fixed && !twig) {
        P = P.map((p) => mix3(P[0], p, 0.65));
        const r0 = rad;
        rad = (t, a) => r0(t * 0.6, a) * 1.15;
      }
    }
    const g = B.of('bark'),
      v0 = g.n;
    wood(B, P, rad, { ...o, grain: (o.grain || 1) * 1.8, moss: (o.moss || 0) * 0.6 });
    for (let v = v0; v < g.n; v++) {
      const x = g.position[v * 3],
        y = g.position[v * 3 + 1],
        z = g.position[v * 3 + 2];
      const a = noise3(x * 9, y * 9, z * 9, 21),
        b = noise3(x * 30, y * 45, z * 30, 22),
        k = 0.62 * (0.7 + 0.6 * a) * (0.85 + 0.3 * b),
        w = ss(0.4, 0.7, a);
      g.color[v * 4] *= k * (1.0 + 0.06 * w);
      g.color[v * 4 + 1] *= k * 0.95;
      g.color[v * 4 + 2] *= k * (0.95 - 0.1 * w);
    }
  };
  const pin = (B, q) => {
    if (Array.isArray(B.bind)) pins.set(B.bind[0], q);
  };
  const bend = (B) => {
    if (!limb || !twig) return;
    const onTwig = (b) => bones.has(b),
      groups = new Map();
    for (const [m, g] of Object.entries(B.m)) {
      const P = g.position,
        from = m0[m] || 0,
        tf = m1[m] || 0;
      for (let v = from; v < g.n; v++) {
        const x = P[v * 3],
          y = P[v * 3 + 1],
          z = P[v * 3 + 2],
          b = g.bind[v * 3];
        let d;
        if (v >= tf && (onTwig(b) || onTwig(g.bind[v * 3 + 1]))) d = twig.D[nearest(twig, x, y, z)[0]];
        else if (b !== 0) {
          d = groups.get(b);
          if (!d) {
            const [X, Y, Z] = pins.get(b) || [x, y, z],
              tw = v >= tf ? nearest(twig, X, Y, Z) : [0, 9],
              [i, dist] = nearest(limb, X, Y, Z);
            d = tw[1] < 0.012 && tw[1] < dist ? twig.D[tw[0]] : scale(limb.D[i], 1 - ss(0.05, 0.2, dist));
            groups.set(b, d);
          }
        } else {
          const [i, dist] = nearest(limb, x, y, z);
          d = scale(limb.D[i], 1 - ss(0.1, 0.3, dist));
        }
        P[v * 3] += d[0];
        P[v * 3 + 1] += d[1];
        P[v * 3 + 2] += d[2];
      }
    }
  };
  return { wood: draw, pin, bend };
}
