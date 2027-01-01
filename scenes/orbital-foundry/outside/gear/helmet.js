import { touches } from './wear.js';
import { OPEN } from './form.js';
import * as DH from './dense-helmet.js';
import * as XF from './x13helmet-fit.js';
import { K, F } from './surf.js';
import {
  add,
  sub,
  mul,
  madd,
  norm,
  cross,
  dot,
  mix,
  clamp,
  smooth,
  X,
  Y,
  Z,
  D2R,
  TAU,
  creases,
  noise,
  spline,
  folds,
  MATS,
} from './kit.js';
export const HELMET = {
  neckR: 0.14,
  c: [0, 0.145, 0.01],
  r: [0.142, 0.155, 0.152],
  w: 0.32,
  h: 0.33,
  d: 0.34,
  span: 0.44,
};
export function helmet(k, o = {}) {
  const { c, r, neckR } = HELMET;
  const lit = o.lamps !== false;
  XF.finishes(k);
  k.def('satin', { ...MATS.satin, c: [0.3, 0.31, 0.33], m: 0.8 });
  const laid = k.zone('helmet', (parseInt(o.number, 10) || 0) % 16);
  const shadeC = o.shade ?? 0,
    shadeS = o.sideShade ?? 0.0;
  const dirAE = (a, e) => {
    a *= D2R;
    e *= D2R;
    return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
  };
  const onB = (d, s = 0) => [c[0] + d[0] * (r[0] + s), c[1] + d[1] * (r[1] + s), c[2] + d[2] * (r[2] + s)];
  const nB = (d) => norm([d[0] / r[0], d[1] / r[1], d[2] / r[2]]);
  const P = (a, e, s = 0) => onB(dirAE(a, e), s);
  const dirV = (phi, lam) => {
    phi *= D2R;
    lam *= D2R;
    return [Math.sin(lam), Math.cos(lam) * Math.sin(phi), Math.cos(lam) * Math.cos(phi)];
  };
  const V = (phi, lam, s = 0) => onB(dirV(phi, lam), s);
  const cw = k.b.W(c);
  k.def('visor', F(K.VISOR, [0.85, 0.68, 0.54], 0.08, 1, { x: [...cw, 1] }));
  {
    const nu = k.dense ? 64 : k.n(64, 20),
      nv = k.dense ? 36 : k.n(36, 10),
      e0 = -58;
    k.patch(
      'visor',
      (u, v) => {
        const a = u * 360 - 180,
          e = mix(e0, 89.5, v),
          d = dirAE(a, e);
        let p = onB(d);
        const w = smooth(-22, e0, e),
          q = dirAE(a, 0),
          rr = Math.hypot(p[0], p[2]);
        if (w > 0) {
          const R2 = mix(rr, Math.max(rr, neckR - 0.002), w);
          p = [q[0] * R2, mix(p[1], 0.012, w * w), q[2] * R2];
        }
        return { p, n: nB(e < -22 ? dirAE(a, -22 + (e + 22) * 0.6) : d) };
      },
      nu,
      nv,
      (u, v) => [u * 0.9, v * 0.4],
    );
    k.on([c[0], c[1] + r[1] - 0.004, c[2]], Y, () => k.cyl('visor', 0.006, 0, 0.004, 8, 0));
    k.plain(() => k.cyl('black', neckR, -0.004, 0.012, 40, 0));
  }
  const seed = (parseInt(o.number, 10) || 0) % 16;
  if (k.dense) DH.denseNeck(k, neckR);
  else {
    k.lathe(
      'shellG',
      [
        [neckR - 0.006, 0],
        [neckR + 0.012, 0],
        [neckR + 0.014, 0.004],
        [neckR + 0.014, 0.016],
        [neckR + 0.008, 0.022],
        [neckR - 0.01, 0.03],
      ],
      64,
      { crease: 0.5 },
    );
    k.ring('anod', neckR, neckR + 0.0155, 0.006, 0.009, 64, 0);
  }
  if (k.fine)
    for (let i = 2; i < 10; i++) {
      const a = (i * 30 + 8) * D2R,
        d = [Math.sin(a), 0, Math.cos(a)];
      if (k.dense && !k.seen(d)) continue;
      for (const s of [-0.006, 0.006])
        k.screw(add(madd([0, 0.0125, 0], d, neckR + 0.014), [d[2] * s, 0, -d[0] * s]), d, 0.0022, 'gun');
    }
  for (const a of [-60, 60, 180])
    k.rot(Y, a, () => k.box('redP', [0, 0.012, neckR + 0.0145], [0.018, 0.005, 0.002], 0));
  const lamE = 68,
    browPhi = 46;
  const at = (phi, lam, s, fn) => {
    const d = dirV(phi, lam);
    k.face(onB(d, s), nB(d), fn, dirV(phi + 90, 0));
  };
  const band = (m, l0, l1, f0, f1, s, t, nu, nv) => {
    if (k.dense && t)
      return DH.denseBand(
        k,
        m,
        (u, v, lift) => {
          const lam = mix(l0, l1, u);
          return V(mix(f0(lam), f1(lam), v), lam, (typeof s === 'function' ? s(lam, v) : s) + lift);
        },
        Math.abs(l1 - l0) * 0.0028,
        Math.abs(f1((l0 + l1) / 2) - f0((l0 + l1) / 2)) * 0.0028,
        t,
        c,
      );
    const G = k.grid(
      (u, v) => {
        const lam = mix(l0, l1, u);
        return V(mix(f0(lam), f1(lam), v), lam, typeof s === 'function' ? s(lam, v) : s);
      },
      k.n(nu, 4),
      k.n(nv, 1),
    );
    if (t) k.shellG(m, G, t, { away: c });
    else k.skin(m, G, { away: c });
    return G;
  };
  const browE = (lam) => browPhi - 8 * (lam / lamE) ** 2;
  for (const s of [-1, 1]) {
    if (s > 0) at(-5, lamE + 4, 0.016, () => k.point('visorTab', [0.008, 0, 0.04], Z, Y));
    const d = dirAE(s * OPEN.pivot[0], OPEN.pivot[1]);
    k.on(
      onB(d, 0.012),
      d,
      () => {
        DH.pivot(k);
        XF.pivotFit(k, s);
      },
      Z,
    );
  }
  at(browE(38) + 4, 38, 0.024, () => k.point('camera', [0, 0, 0.012], Z, Y));
  {
    const G = k.grid(
      (u, v) => {
        const a = mix(-180, 180, u),
          q = dirAE(a, 0),
          R2 = mix(neckR + 0.003, neckR - 0.003, v);
        return [q[0] * R2, mix(0.02, 0.034, v), q[2] * R2];
      },
      k.dense ? 72 : k.n(48, 16),
      1,
      true,
    );
    k.skin('shellG', G, { wrapI: true, away: c });
  }
  const shade = (l0, l1, drop, s, tab) => {
    const top = (l) => OPEN.top + 4 + 6 * (l / 60) ** 2,
      bot = (l) => top(l) - 6 - drop * 55;
    const G = band('shade', l0, l1, bot, (l) => top(l) + 10, s, 0.003, Math.abs(l1 - l0) / 3, 6);
    k.tube('shellG', G[0], 0.0022, 6, { smooth: false });
    if (tab) {
      const l = (l0 + l1) / 2;
      at(bot(l) + 2.5, l, s, () =>
        k.dense ? DH.denseShadeTab(k) : k.box('shellG', [0, 0, 0.004], [0.032, 0.009, 0.01], 0.003),
      );
    }
  };
  if (shadeC > 0) shade(-31, 31, shadeC, 0.004, true);
  if (shadeS > 0) {
    shade(-lamE + 3, -33, shadeS, 0.003, true);
    shade(33, lamE - 3, shadeS, 0.003, true);
  }
  {
    const surf = (d, lift = 0) => {
      const sh = Math.abs(d[0]) * Math.max(d[1], 0);
      const s = 0.0125 + 0.022 * sh * sh * 2.2 - 0.004 * smooth(0.75, 1, d[1]) + lift;
      let p = [c[0] + d[0] * (r[0] + s), c[1] + d[1] * (r[1] + s), c[2] + d[2] * (r[2] + s)];
      const w = smooth(0.0, -0.8, d[1]);
      if (w > 0) {
        let h = [p[0], 0, p[2]];
        const rr = Math.hypot(h[0], h[2]) || 1e-3;
        h = [h[0] / rr, 0, h[2] / rr];
        const R2 = mix(rr, Math.max(rr, neckR + 0.008 + lift), w * w);
        p = [h[0] * R2, Math.max(mix(p[1], 0.022, w * w), 0.022), h[2] * R2];
      }
      return p;
    };
    k.def('crown', { ...MATS.hood, mode: laid ? 3 : 1, x: [0.7, 0.3] });
    const H = { c, r, surf, onB };
    DH.hood(k, 'crown', H);
    DH.binding(k, H);
  }
  {
    const d = dirAE(-118, -32);
    k.on(onB(d, 0.004), d, () => {
      if (k.dense && k.seen(Y)) return DH.denseValve(k);
      k.plain(() => {
        k.cyl('shellG', 0.02, 0, 0.025, 16);
        k.cyl('knurl', 0.014, 0.025, 0.038, 16);
        k.cyl('redM', 0.008, 0.038, 0.042, 10);
      });
    });
  }
  for (const s of [-1, 1]) {
    const base = [s * 0.178, c[1] + 0.088, c[2] + 0.02];
    k.at(base, () =>
      k.rot(Y, -s * 6, () =>
        k.rot(X, 8, () => {
          k.box('shellG', [-s * 0.045, -0.012, -0.015], [0.05, 0.06, 0.04], 0.008);
          k.post('anod', [-s * 0.022, -0.045, 0], [s, 0, 0], 0.008, 0.012, 10);
          const w = 0.026,
            O = k.poly(
              [
                [-w, -0.056],
                [w, -0.056],
                [w, 0.04],
                [w * 0.6, 0.058],
                [-w * 0.6, 0.058],
                [-w, 0.04],
              ],
              0.012,
              4,
            );
          const fine = k.dense && k.seen([s * 0.5, 0, 0.85]);
          const body = () => {
            if (fine) DH.denseHousing(k, O, lit);
            else {
              k.ext('aluS', O, -0.03, 0.028, 0.004);
              k.ext(
                'satin',
                k.rr(0.046, 0.078, 0.006).map(([x, y]) => [x, y - 0.012]),
                0.027,
                0.032,
                0.001,
              );
              for (const y of [0.006, -0.03]) k.disc('gun', [0, y, 0.0324], Z, 0.0158, 20, 0);
              for (const y of [0.006, -0.03]) {
                k.on([0, y, 0.032], Z, () => k.ring('steel', 0.0125, 0.0155, 0, 0.003, 20, 0.0005), Y);
                k.disc(lit ? 'lamp' : 'lampOff', [0, y, 0.0335], Z, 0.0128, 20, 0.002);
              }
              k.screws([0, -0.012, 0.032], Z, X, Y, 0.019, 0.035, 0.0018);
              k.box('black', [0, 0.041, 0.0285], [0.018, 0.015, 0.004], 0.001);
            }
          };
          if (fine) body();
          else k.plain(body);
          k.disc(s < 0 ? 'lens' : 'mirror', [0, 0.041, 0.031], Z, 0.006, 12, 0.001);
          if (s < 0) k.point('tv', [0, 0.041, 0.032], Z, Y);
          k.point(s > 0 ? 'lampL' : 'lampR', [0, -0.012, 0.036], Z, Y);
          k.lights.push({
            name: s > 0 ? 'lampL' : 'lampR',
            position: k.b.W([0, -0.012, 0.06]),
            direction: k.b.D([0, -0.1, 1]),
          });
          if (fine || !k.dense) DH.lampCover(k, s, seed);
          else k.plain(() => DH.lampCover(k, s, seed));
          if (fine) DH.denseWebTab(k, s);
          else if (k.mid) k.box('webT', [s * 0.0315, -0.02, -0.026], [0.004, 0.02, 0.016], 0.001);
          XF.lampFit(k, s);
        }),
      ),
    );
  }
  XF.helmetRingFit(k, neckR);
  k.point('neck', [0, 0, 0], [0, -1, 0], Z, { r: neckR });
  k.point('center', c, Z, Y, { r: r[1] });
  k.point('eye', [0, c[1], c[2] + 0.08], Z, Y);
  k.point('top', [0, c[1] + r[1] + 0.034, c[2]], Y, Z);
}

touches(
  'helmet',
  [
    { at: [0.15, 0.13, 0.07], r: 0.07 },
    { at: [0.15, 0.145, 0.01], r: 0.06, k: 0.6, both: true },
    { at: [0.178, 0.175, 0.035], r: 0.05, both: true },
    { from: [0.207, 0.2, 0.0], to: [0.207, 0.27, 0.06], r: 0.035, k: 0.6, both: true },
    { at: [-0.13, 0.065, -0.015], r: 0.05, k: 0.8 },
    { from: [-0.1, 0.012, 0.12], to: [0.1, 0.012, 0.12], r: 0.05, k: 0.6 },
    { from: [-0.08, 0.27, 0.12], to: [0.08, 0.27, 0.12], r: 0.04, k: 0.4 },
    { at: [0, 0.32, -0.02], r: 0.12, k: 0.3 },
  ],
  { dir: 1.2 },
);
