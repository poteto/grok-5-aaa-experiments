import { H, D2R, TAU, P } from './spec.js';
import { Kit, T, M, RY, lerp } from './kit.js';
const bellProf = (re, rt, y0, y1, n) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return [rt + (re - rt) * Math.pow(1 - t, 0.6), lerp(y0, y1, t)];
  });
/*                                                                                 */
function raptor(k, vac) {
  const re = vac ? 1.15 : 0.65,
    rt = 0.16,
    top = vac ? 4.4 : 2.9,
    th = vac ? 3.15 : 1.65;
  const pr = bellProf(re, rt, 0, th, k.hi ? 16 : 6);
  k.lathe(vac ? 'bellV' : 'bell', pr, 48);
  k.lathe(
    'bellIn',
    pr.map(([r, y]) => [r - 0.015, y]),
    48,
    { inward: true },
  );
  k.cyl('void', rt, th - 0.05, th, 12);
  k.torus('gun', re - 0.005, 0.018, 0.01, 48, 6);
  const u = th;
  k.lathe(
    'hot',
    [
      [rt, u],
      [rt + 0.02, u + 0.08],
      [0.25, u + 0.25],
      [0.27, u + 0.45],
      [0.27, u + 0.55],
    ],
    28,
  );
  k.lathe(
    'raptor',
    [
      [0.27, u + 0.55],
      [0.33, u + 0.6],
      [0.36, u + 0.72],
      [0.36, u + 0.95],
      [0.3, u + 1.08],
      [0.2, u + 1.15],
      [0.16, top],
    ],
    28,
  );
  if (!k.hi) return;
  const [rm, ym] = pr[Math.round((vac ? 0.85 : 0.7) * (pr.length - 1))];
  k.torus('raptor', rm + 0.02, 0.045, ym, 40, 8);
  k.hose(
    'raptor',
    [
      [0.3, u + 0.8, 0],
      [0.42, u + 0.6, 0],
      [0.4, u + 0.25, 0],
      [rm + 0.06, ym + 0.15, 0],
      [rm + 0.02, ym, 0],
    ],
    0.06,
    10,
  );
  k.at(T(-0.3, 0, 0.12), () =>
    k.lathe(
      'raptor',
      [
        [0, u + 0.5],
        [0.12, u + 0.55],
        [0.15, u + 0.7],
        [0.15, u + 1.0],
        [0.1, u + 1.12],
        [0, u + 1.14],
      ],
      16,
    ),
  );
  if (vac)
    for (const t of [0.3, 0.55]) {
      const [r, y] = pr[Math.round(t * (pr.length - 1))];
      k.torus('gun', r + 0.005, 0.02, y, 48, 6);
    }
  else
    for (const s of [0, 1]) {
      const c = s ? [0, 1] : [-0.7, -0.7];
      k.rod('gun', [c[0] * 0.3, u + 0.4, c[1] * 0.3], [c[0] * 0.55, top + 0.5, c[1] * 0.55], 0.045, 8);
    }
}
export function buildEngines(lod) {
  const k = new Kit('ss-engines', lod);
  const yb = H.base + 0.12,
    y0 = H.base + H.skirt,
    Ri = H.inner + 0.05;
  const domeY = (r) => y0 + 1.4 - 1.4 * Math.sqrt(Math.max(0, 1 - (r / Ri) ** 2));
  const prof = Array.from({ length: 13 }, (_, i) => {
    const r = (Ri * i) / 12;
    return [r, domeY(r)];
  });
  k.lathe('dome', prof, 64);
  if (k.hi) {
    for (let y = H.base + 0.7; y < y0 + 1.2; y += 0.9) k.ring('inner', Ri - 0.1, Ri, y, y + 0.05, 96);
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * TAU;
      k.beam('inner', P(a, Ri - 0.03, H.base + 0.1), P(a, Ri - 0.03, y0 + 1.3), 0.04, 0.06, P(a, 1, 0));
    }
  }
  k.lathe(
    'gun',
    [
      [0, yb + 3.5],
      [1.5, yb + 3.5],
      [1.7, yb + 3.7],
      [1.7, domeY(1.7) + 0.1],
    ],
    40,
  );
  for (let i = 0; i < 3; i++) {
    const a = (i * 120 + 60) * D2R,
      b = i * 120 * D2R;
    const pv = P(a, 3.05, yb),
      ps = P(b, 1.0, yb + 0.2);
    k.at(M(T(...pv), RY(a)), () => raptor(k, true));
    k.at(M(T(...ps), RY(b)), () => raptor(k, false));
    k.rod('gun', [ps[0], ps[1] + 2.85, ps[2]], [ps[0], yb + 3.55, ps[2]], 0.16, 14);
    k.at(T(pv[0], 0, pv[2]), () => {
      const y = pv[1] + 4.3;
      k.lathe(
        'gun',
        [
          [0, y],
          [0.45, y],
          [0.7, y + 0.25],
          [0.8, y + 1.2],
        ],
        28,
      );
    });
  }
  return k.build();
}
