import { PI, add, sub, mul, madd, cross, dist, norm, lerp3, X, Y, Z, T, RX, RY, M, frameY, xp } from './geo.js';
import * as K from './structure-kit.js';
import { brace as fit } from './structure-fix.js';
const inward = (p) => norm([-p[0], 0, -p[2]]);
const atR = (p, r) => {
  const d = norm([p[0], 0, p[2]]);
  return [d[0] * r, p[1], d[2] * r];
};
const back = (p) => madd(p, inward(p), -0.13);
const sleeve = (g, p, q, s) => {
  const e = norm(sub(q, p));
  g.at(frameY(e, madd(p, e, 0.05)), () => {
    g.box('anod', s + 0.012, 0.06, s + 0.012, 0, 0.03, 0, 0.004);
    g.at(T(0, 0.03, s / 2 + 0.006), () => K.screw(g, 0, 0, 0, 0.006));
  });
};
const brace = (g, p) => {
  if (!K.near(g, p, 6.5)) return;
  const q = back(p),
    sd = norm(cross(Y, inward(p)));
  K.clampBlock(g, q, Y, inward(p), 0.05, 0.06);
  for (const s of [-1, 1]) fit(g, q, madd(atR(q, 4.32), sd, s * 0.15), Y, 0.03);
};
export function route(g, L, W, { from, edge, side, BM, c }) {
  if (dist(from, edge) > 0.3) {
    const u = inward(lerp3(from, edge, 0.5)),
      a = madd(from, u, -0.13),
      b = madd(edge, u, -0.13),
      e = xp(BM, [side * (c[0] + 0.05), -0.2, c[2] - 0.25]);
    fit(g, a, b, cross(sub(b, a), u), 0.045);
    sleeve(g, e, b, 0.045);
    sleeve(g, b, e, 0.045);
    g.at(M(BM, T(side * (c[0] + 0.04), -0.2, c[2] - 0.25), RY((side * PI) / 2)), () => {
      K.pad(g, 'anod', 0, 0, 0, 0.14, 0.14, 0.02, 0.015);
      K.bolts4(g, 0.1, 0.1, 0.019, 0.008);
    });
  }
  const [l0, l1] = W.leg,
    n = Math.max(2, Math.round(dist(l0, l1) / 1.1));
  for (let i = 0; i <= n; i++) brace(g, lerp3(l0, l1, i / n));
  for (let i = 1; i < W.arc.length; i++) {
    const q = back(W.arc[i]);
    if (!K.near(g, q, 6.5)) continue;
    sleeve(g, q, atR(q, 4.0), 0.04);
    K.foot(g, atR(q, 3.93), inward(q), 0.11, 'anod', Y);
  }
  const d0 = W.arc[W.arc.length - 1],
    [k1, k2] = W.deck,
    f = back(k1);
  brace(g, lerp3(d0, k1, 0.5));
  g.at(M(T(f[0], 0.03, f[2]), RX(-PI / 2)), () => K.bolts4(g, 0.13, 0.13, 0, 0.009));
  const a = [k1[0], 0.035, k1[2]],
    b = [k2[0], 0.035, k2[2]],
    L2 = dist(a, b);
  g.at(K.on(lerp3(a, b, 0.5), Y, sub(b, a)), () => {
    for (const s of [-1, 1]) K.row(g, -L2 / 2 + 0.1, s * 0.036, L2 / 2 - 0.1, s * 0.036, 0, 0.4, 0.007, K.stud);
  });
  const px = W.rx + 0.04;
  g.at(M(T(px, 0.02, k2[2]), RX(-PI / 2)), () => {
    K.pad(g, 'steelD', 0, 0, -0.01, 0.16, 0.16, 0.02, 0.015);
    K.bolts4(g, 0.12, 0.12, 0.01, 0.009);
  });
  g.box('anod', 0.08, 0.06, 0.1, px, 1.17, k2[2], 0.006);
}
