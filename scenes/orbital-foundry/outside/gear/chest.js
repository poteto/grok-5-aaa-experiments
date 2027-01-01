//
import { touches } from './wear.js';
import { add, sub, mul, madd, norm, mix, clamp, smooth, X, Y, Z, D2R, TAU } from './kit.js';
import { hook } from './tools.js';
import { controlModule } from './dense-chest.js';

export const DCM = { w: 0.31, h: 0.22, d: 0.13 };
export const MWS = { w: 0.42, h: 0.15, d: 0.2, reach: 0.17 };

/*                                                                                      */
export function dcm(k, o = {}) {
  k.zone('dcm', (parseInt(o.number, 10) || 0) % 16);
  controlModule(k, DCM);
}

/*                                                                                                         */
function folded(k, o = {}) {
  const w = 0.36,
    zb = 0.022,
    yb = -0.03,
    wrap = o.wrap ?? 0.06,
    Z_ = (x) => zb - wrap * (x / (w / 2)) ** 2;
  for (const s of [-1, 1]) {
    const zm = Z_(s * 0.12);
    k.box('aluS', [s * 0.12, 0.005, zm - 0.02], [0.04, 0.04, 0.04], 0.004);
    k.bar('aluS', [s * 0.12, 0.005, zm - 0.005], [s * 0.11, yb, zm], 0.02, 0.014, Z);
    const ze = Z_(w / 2);
    //
    k.post('anod', [(s * w) / 2, yb - 0.02, ze], Y, 0.014, 0.04, 14);
    k.bar('aluS', [(s * w) / 2, yb - 0.028, ze], [s * (w / 2 - 0.07), yb - 0.028, Z_(w / 2 - 0.07)], 0.016, 0.014, Y);
    k.point(s > 0 ? 'armL' : 'armR', [(s * w) / 2, yb, ze + 0.01], Z, Y);
  }
  const arc = (dz) =>
    Array.from({ length: 11 }, (_, i) => {
      const x = mix(-w / 2, w / 2, i / 10);
      return [x, yb, Z_(x) + dz];
    });
  k.m('alu');
  k.b.sweep(arc(0), k.rr(0.018, 0.028, 0.005, 1), { up: Y, crease: 0.6 });
  k.m('anod');
  k.b.sweep(arc(0.0095).slice(1, 10), k.rr(0.003, 0.008, 0.001, 1), { up: Y, crease: 0.6 });
  k.bar('alu', [0, 0.02, zb], [0, yb - 0.05, zb], 0.03, 0.02, Z);
  k.box('gun', [0, 0.005, zb + 0.012], [0.04, 0.034, 0.01], 0.004);
  [-0.15, -0.07, 0.07, 0.15].forEach((x, i) => {
    const zb = Z_(x);
    if (Math.abs(x) < 0.1) {
      k.box('aluS', [x, yb, zb + 0.002], [0.036, 0.04, 0.024], 0.005);
      k.post('knurl', [x, yb, zb + 0.014], Z, 0.01, 0.005, 12);
      k.loop('steel', [x, yb - 0.02, zb], X, [0, -1, 0], 0.024, 0.022, 0.003);
    } else k.box('aluS', [x, yb, zb + 0.002], [0.03, 0.034, 0.022], 0.004);
    k.point('bay' + (i + 1), [x, yb - 0.04, zb], [0, -1, 0], Z);
  });
  k.loop('steel', [0, yb - 0.05, zb], X, [0, -1, 0], 0.036, 0.03, 0.004);
  k.point('tether', [0, yb - 0.078, zb], [0, -1, 0], Z);
  k.point('mount', [0, 0, 0], [0, 0, -1], Y);
}

/*                                                                                              */
export function workstation(k, o = {}) {
  if (o.folded) return folded(k, o);
  const w = MWS.w - 0.04,
    zb = o.reach || MWS.reach,
    yb = -0.03;
  //
  k.box('aluS', [0, 0.0, -0.004], [0.08, 0.07, 0.032], 0.004);
  for (const s of [-1, 1]) {
    k.box('aluS', [s * 0.12, 0.01, 0.0], [0.04, 0.04, 0.06], 0.004);
    k.bar('aluS', [s * 0.12, 0.01, 0.03], [s * 0.1, yb, zb], 0.018, 0.014, Y);
  }
  //
  k.bar('aluS', [0, 0.0, 0.012], [0, 0.0, zb], 0.028, 0.02, X);
  k.bar('alu', [0, 0.03, zb], [0, yb - 0.04, zb], 0.032, 0.022, Z);
  k.box('alu', [0, yb, zb], [w, 0.032, 0.024], 0.005);
  k.box('anod', [0, yb, zb + 0.0125], [w - 0.06, 0.008, 0.003], 0);
  //
  k.at([0, yb - 0.045, zb], () => {
    k.post('anod', [-0.035, 0, 0], X, 0.022, 0.07, 20);
    k.post('knurl', [0.035, 0, 0], X, 0.017, 0.012, 16);
    k.post('steel', [0, 0, 0.018], Z, 0.012, 0.022, 12);
    k.loop('steel', [0, -0.018, 0.005], X, [0, -1, 0], 0.036, 0.03, 0.004);
    k.point('tether', [0, -0.046, 0.005], [0, -1, 0], Z);
  });
  //
  k.box('gun', [0, 0.022, zb + 0.016], [0.044, 0.036, 0.016], 0.005);
  k.box('rubber', [0, 0.022, zb + 0.026], [0.03, 0.02, 0.008], 0.003);
  //
  const bays = [-0.15, -0.08, 0.08, 0.15];
  bays.forEach((x, i) => {
    k.box('aluS', [x, yb, zb + 0.003], [0.04, 0.044, 0.034], 0.005);
    k.post('knurl', [x, yb, zb + 0.02], Z, 0.011, 0.01, 14);
    k.loop('steel', [x, yb - 0.022, zb + 0.006], X, [0, -1, 0.1], 0.026, 0.024, 0.0032);
    k.point('bay' + (i + 1), [x, yb - 0.044, zb + 0.01], [0, -1, 0], Z);
  });
  //
  for (const s of [-1, 1]) {
    const e = [(s * w) / 2, yb, zb];
    k.post('anod', add(e, [0, -0.022, 0]), Y, 0.016, 0.044, 16);
    const tip = add(e, [s * 0.02, -0.005, 0.03]);
    k.bar('aluS', e, tip, 0.02, 0.016, Y);
    k.post('knurl', add(tip, [0, -0.016, 0]), Y, 0.014, 0.032, 14);
    k.point(s > 0 ? 'armL' : 'armR', tip, norm([s, 0, 1]), Y);
  }
  if (o.loaded !== false) {
    //
    k.at([0.08, yb - 0.078, zb + 0.012], () => {
      k.on(
        [0, 0, -0.013],
        Z,
        () => {
          k.cyl('shellG', 0.032, 0, 0.026, 24);
          k.cyl('aluS', 0.022, 0.026, 0.03, 20);
          k.cyl('anod', 0.009, 0.03, 0.034, 12);
        },
        Y,
      );
      k.rod('steel', [0, 0.028, 0], [0, 0.04, -0.002], 0.004, 6);
    });
    //
    k.at([-0.115, yb + 0.03, zb + 0.005], () => {
      k.box('aluS', [0, -0.008, 0], [0.08, 0.014, 0.04], 0.004);
      for (let i = 0; i < 2; i++)
        k.at([-0.019 + i * 0.038, 0, 0], () => {
          k.cyl('steel', 0.011, 0, 0.036 + i * 0.01, 12);
          k.cyl('knurl', 0.0135, 0.018, 0.03, 12);
          k.cyl('void', 0.0065, 0.036 + i * 0.01, 0.037 + i * 0.01, 6, 0);
        });
    });
    //
    k.at([-0.15, yb - 0.044, zb + 0.01], () =>
      k.rot(Z, 180, () => k.rot(Y, 15, () => k.at([0, -0.008, 0], () => hook(k, { small: true, bare: true })))),
    );
  }
  k.point('mount', [0, 0, 0], [0, 0, -1], Y);
}

//
touches(
  'dcm',
  [
    { at: [0.122, -0.03, 0.13], r0: 0.028, r: 0.035 }, //
    { at: [-0.01, -0.085, 0.11], half: [0.085, 0.022, 0.03], r: 0.04 }, //
    { at: [0, 0.115, 0.05], half: [0.095, 0.01, 0.035], r: 0.035 }, //
    { from: [-0.085, 0.1, 0.08], to: [-0.145, 0.0, 0.08], r: 0.045 }, //
    { from: [-0.15, -0.1, 0.12], to: [0.15, -0.1, 0.12], r: 0.04, k: 0.6 }, //
    { from: [0.155, -0.1, 0.11], to: [0.155, 0.02, 0.11], r: 0.03, k: 0.4, both: true },
  ],
  { dir: 0.3 },
);
