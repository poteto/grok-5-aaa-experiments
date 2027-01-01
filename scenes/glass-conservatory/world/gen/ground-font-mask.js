import { X } from './kit.js';
import { PI, TAU, mix, ss, turn, curve, lump } from './ground-font-geo.js';
import { strap, spiral, scallop } from './ground-font-carve.js';
import { APSE, apseZ } from './ground-font-body.js';
const WALL = APSE.zc - APSE.rz;
export const MOUTH = [0, 1.75, 0.5];
const FRONT = 0.415;
function foot(a) {
  const c = Math.cos(a),
    s = Math.sin(a),
    down = Math.max(0, -c);
  return [s * 0.14 * (1 - 0.4 * down * down), c > 0 ? c * 0.07 : c * 0.38];
}
export function mask(g) {
  const y = MOUTH[1];
  g.mark('spout');
  g.kind = 3;
  g.stone();
  g.at(X.translate(0, y + 0.01, WALL + 0.03), () =>
    scallop(g, 0.145, { ribs: 11, per: 4, nv: 8, bulge: 0.045, span: 3.0, back: -0.07, sy: 1.15 }),
  );
  for (const s of [1, -1]) {
    const C = [0.155, -0.03],
      r0 = 0.026,
      curl = spiral(C, r0, r0 * 0.35, 0, 1.3, 20);
    const path = curve([[0.07, -0.19], [0.13, -0.13], [0.177, -0.075], ...curl.filter((_, i) => i % 2 == 0)], 30);
    g.at(X.chain(X.translate(0, y, 0), X.scale(s, 1, 1)), () =>
      strap(
        g,
        path,
        (t) => mix(0.013, 0.004, t),
        () => 0.03,
        { lo: true, z: (p) => apseZ(p[0]) + 0.014, cap0: true },
      ),
    );
    lump(g, [s * C[0], y + C[1], apseZ(C[0]) + 0.035], [0.011, 0.011, 0.02], 8, 5);
  }
  g.at(X.translate(0, y - 0.34, apseZ(0) + 0.005), () =>
    turn(
      g,
      [
        [0, -0.08],
        [0.012, -0.072],
        [0.017, -0.06],
        [0.01, -0.045],
        [0.012, -0.038],
        [0.026, -0.022],
        [0.034, 0],
        [0.03, 0.04],
        [0, 0.04],
      ],
      14,
      { a0: -1.9, a1: 1.9, raw: true },
    ),
  );
  const L = FRONT - WALL,
    R = 0.064,
    NU = 84,
    PER = 7,
    T = [
      -1, 0, 0.03, 0.06, 0.09, 0.13, 0.18, 0.24, 0.31, 0.39, 0.47, 0.55, 0.63, 0.71, 0.78, 0.84, 0.89, 0.93, 0.96, 1, 2,
      3, 4,
    ];
  g.surf(
    NU,
    T.length - 1,
    (i, j, q) => {
      const a = ((i % NU) / NU) * TAU,
        c = Math.cos(a),
        s = Math.sin(a),
        [fx, fy] = foot(a),
        t = T[j],
        down = Math.max(0, -c);
      let x, v, z;
      if (t <= 1) {
        const u = Math.max(0, t),
          k = 1 - Math.pow(1 - u, 1.6);
        const kk = mix(k, k * 0.75 + 0.25 * ss(0.1, 0.8, u) - 0.24 * Math.sin(u * PI) * ss(0.25, 0.75, u), down * down);
        const h = u * u * (1.8 - 0.8 * u) * (L - 0.035),
          fl = Math.sqrt(Math.sin(((i % PER) / PER) * PI)),
          e = ss(0.1, 0.28, u) * ss(0.92, 0.75, u);
        const mould = 0.01 * Math.exp(-(((u - 0.05) / 0.025) ** 2)) + 0.004;
        x = mix(fx, s * R, kk);
        v = mix(fy, c * R, kk);
        z = mix(apseZ(x), WALL, ss(0, 0.5, u));
        const d = 0.015 * (1 - fl) * e * (0.6 + 0.5 * down),
          n = Math.hypot(x, v) || 1;
        x -= (x / n) * d * u;
        v -= (v / n) * d * u;
        z += t < 0 ? -0.03 : h + mould - d * (1 - u * 0.6);
        q[5] = t < 0 ? 0.5 : 0.5 * (1 - fl) * e + (j === 5 ? 0.25 : 0);
      } else {
        const [r, h] = [
          [R + 0.007, L - 0.022],
          [R + 0.005, L - 0.009],
          [R - 0.006, L],
        ][t - 2];
        x = s * r;
        v = c * r;
        z = WALL + h;
      }
      q[0] = x;
      q[1] = y + v;
      q[2] = z;
    },
    {
      out: (i) => {
        const a = (i / NU) * TAU;
        return [Math.sin(a), Math.cos(a), 0.5];
      },
    },
  );
  g.kind = 0;
}
export function nozzle(g) {
  g.piece = 0.4;
  const E = MOUTH[2] - FRONT;
  g.at(X.chain(X.translate(MOUTH[0], MOUTH[1], FRONT), X.rotX(PI / 2)), () => {
    const P = [
      [0.05, -0.008],
      [0.056, 0.002],
      [0.055, 0.008],
      [0.049, 0.016],
      [0.04, 0.024],
      [0.03, 0.03],
      [0.026, 0.034],
      [0.028, 0.038],
      [0.028, 0.043],
      [0.022, 0.047],
      [0.021, 0.054],
      [0.024, 0.06],
      [0.022, 0.065],
      [0.019, E - 0.015],
      [0.023, E - 0.006],
      [0.023, E],
      [0.015, E],
      [0.014, E - 0.005],
      [0.014, E - 0.06],
      [0, E - 0.06],
    ];
    turn(g, P, 48, {
      raw: true,
      mod: (a, i, j, r, q) => {
        if (j >= 17) q[5] = 1;
        if (j === 8 || j === 14 || j === 11) q[6] = 0.8;
        if (j >= 1 && j <= 5) {
          const k = Math.sqrt(0.5 + 0.5 * Math.cos(a * 12));
          r[0] *= 0.93 + 0.09 * k;
          r[1] += 0.007 * k;
          q[6] = 0.7 * k;
        }
      },
    });
  });
}
