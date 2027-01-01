import { aimX } from './kit.js';
import { basketFern } from './basket.js';
const H90 = Math.PI / 2;

function block(g, crop, R, x0, z0, nx, nz, { skip = -1, y = 0, k = 1, form = 'collar', gap = 0.025, tally = 0 } = {}) {
  const st = R * 2 + gap;
  let i = 0;
  for (let a = 0; a < nx; a++)
    for (let b = 0; b < nz; b++, i++) {
      if (i === skip) continue;
      g.pot(crop, R, x0 + a * st + (b % 2) * R * 0.4 + g.r.range(-0.01, 0.01), z0 + b * st * 0.92, {
        y,
        key: `b${R}${form}${i % 3}`,
        fine: R > 0.11 ? 1 : 0,
        form,
        k: k * g.r.range(0.92, 1.1),
        tally: i === tally ? 0.2 : 0,
      });
    }
}

export const GROUPS = {
  potting(g) {
    g.put('halfPot', [], -0.3, 0.3, { yaw: 2.6, s: 1.15 });
    g.put('stack', [0.15, 3, { form: 'roll' }], -0.75, 0.14);
    g.put('stack', [0.12, 5], -0.5, 0.02, { key: 'st12' });
    g.put('tipped', [0.12], -0.7, 0.62, { yaw: 2.2 });
    g.put('crocks', [0.15, 14], -0.05, 0.08);
    block(g, 'young', 0.1, -0.05, 0.62, 3, 2, { skip: 5, k: 1.4, tally: 1 });
    g.put('stack', [0.13, 4, { form: 'long' }], 0.2, 0.25);
    g.put('clayPot', [0.1, { fill: 0.8 }], -0.32, 0.98, { key: 'p10e' });
    g.put('spill', [0.5, 0.32, 0.03, 40], -0.2, 0.6, { yaw: 0, foot: false });
    g.put('trowel', [{}], 0.1, 1.15, { yaw: 0.7, lie: true, foot: false });
  },
  stores(g) {
    g.put('bin', [{ W: 0.78, D: 0.56, H: 0.55 }], 0, 0.34, { yaw: 0 });
    g.lean('spade', [0.95], [0.12, 0.3, 0.3], [0.3, 1.2, 0.12], 0.4);
    g.put('riddle', [12, 0.22, 0.09], -0.18, 0.42, { y: 0.36, rx: 0.35, yaw: 0.3 });
  },
  sacks(g) {
    g.put('lyingSack', [{ L: 0.72, W: 0.45, H: 0.2 }], -0.05, -0.22, { yaw: 0.05 });
    g.put('lyingSack', [{ L: 0.68, W: 0.43, H: 0.19, col: [0.135, 0.102, 0.068], sag: 0.03 }], -0.03, -0.22, {
      y: 0.17,
      yaw: 0.28,
    });
    g.put('standSack', [{ W: 0.4, D: 0.3, H: 0.7, open: false, col: [0.14, 0.108, 0.074] }], 0.56, -0.12, {
      yaw: -0.4,
    });
    g.put('standSack', [{ W: 0.42, D: 0.31, H: 0.56 }], 0.18, 0.3, { yaw: -0.1 });
    g.put('spill', [0.25, 0.16, 0.03, 30], 0.15, 0.64, { yaw: 0.3, foot: false });
  },
  watering(g) {
    g.put('longCan', [{ paint: [0.06, 0.085, 0.07], s: 1.15, reach: 0.45 }], 0.05, 0.25, { yaw: aimX(0.5, 0.85) });
    g.put(
      'hoseCoil',
      [
        {
          R: 0.22,
          turns: 5,
          tail: [
            [0.35, 0.3],
            [0.7, 0.25],
            [0.95, 0.4],
          ],
        },
      ],
      -0.4,
      0.62,
      { yaw: 0, foot: false },
    );
    g.put('syringe', [], -0.2, -0.16, { y: 0.7, yaw: 0.05, foot: false });
    g.put('barrel', [{ R: 0.2, H: 0.3, fill: 'water', handles: false }], 0.55, 0.3);
  },
  raising(g) {
    g.put('trestle', [{ W: 1.0, D: 0.5, H: 0.3 }], 0, 0.28, { yaw: 0.03 });
    g.tray(-0.3, 0.28, { y: 0.3, yaw: H90 + 0.06, sk: 1.6, step: 0.06 });
    g.tray(0.02, 0.29, { y: 0.3, yaw: H90 - 0.05, sk: 1.3, step: 0.055 });
    g.tray(0.33, 0.28, { y: 0.3, yaw: H90 + 0.08, sk: 1.0 });
    for (let i = 0; i < 3; i++)
      g.tray(-0.1 + i * 0.01, 0.3, { y: i * 0.05, yaw: 0.1 * i - 0.1, empty: true, aged: true, foot: false });
    block(g, 'youngM', 0.09, -0.45, 0.75, 4, 1, { k: 1.3, tally: 3 });
  },
  stock(g) {
    g.put('crate', [{ W: 0.62, D: 0.4, H: 0.28, lid: true }], 0, 0.22, { yaw: 0.05 });
    g.pot('fernB', 0.13, -0.15, 0.22, { y: 0.3, k: 1.0, key: 'f13a' });
    g.pot('fernB', 0.13, 0.16, 0.24, { y: 0.3, k: 0.95, key: 'f13b' });
    block(g, 'fern', 0.11, -0.4, 0.62, 4, 2, { skip: 5, k: 1.05, tally: 1 });
  },
  tying(g) {
    g.put('crate', [{ W: 0.5, D: 0.36, H: 0.3, lid: true }], 0, 0.22, { yaw: 0.08 });
    g.pot('calathea', 0.13, -0.06, 0.22, { y: 0.33, k: 1.0 });
    g.put('twine', [0.2], 0.16, 0.3, { y: 0.33, yaw: 1 });
    g.lean('canes', [{ n: 16, L: 1.2, R: 0.05 }], [0.6, 0.08, 0.58], [-0.6, 0.08, 0.64]);
    g.put('pail', [{}], 0.1, 0.92, { yaw: 1.2, s: 1.15 });
  },
  dispatch(g) {
    g.put('hamper', [{ A: 0.4, B: 0.28, H: 0.4 }], 0, 0, { yaw: 0 });
    [
      [-0.2, 0, 'fern'],
      [0.0, -0.07, 'fernB'],
      [0.2, 0.03, 'fernC'],
    ].forEach(([x, z, c], i) => g.pot(c, 0.11, x, z, { y: 0.2, key: 'p11' + (i % 2), fine: 0, k: 1.05 }));
    g.put('crate', [{ W: 0.56, D: 0.4, H: 0.32, lid: true }], -0.78, -0.1, { yaw: 0.3 });
    g.pot('nest', 0.16, -0.78, -0.1, { y: 0.35, form: 'roll', k: 1.1 });
    g.pot('kentiaS', 0.17, 0.7, -0.1, { form: 'long', k: 0.95 });
    g.pot('calathea', 0.12, 0.45, 0.42, { k: 0.95 });
    g.pot('maiden', 0.11, -0.35, 0.48, { k: 1.0 });
  },
  round(g) {
    g.vessel('barrel', { R: 0.2, H: 0.34 }, 0, -0.18, 'fernE', {
      k: 0.62,
      n: 1,
      under: ['fernD'],
      trail: 6,
      tl: 0.24,
      cushion: false,
    });
    g.pot('fernC', 0.12, 0.02, 0.2, { form: 'roll', k: 0.7, damp: 1 });
    g.pot('fernD', 0.11, 0.3, 0.02, { form: 'pan', k: 0.95, damp: 1 });
    const t = g.put('trug', [{ A: 0.23, B: 0.14, H: 0.13 }], 0.08, 0.56, { yaw: 0.25 });
    g.G.cuttings(t.f, 0.16, 0.08, 0.09, 10, 0.26);
    g.litter(0.08, 0.56, 0.1, 5, ['shrub', 'heart'], { fixed: 0.11, tilt: 0.4 });
    g.put('secateurs', [{ open: 0.15 }], 0.08, 0.58, { y: 0.15, yaw: 2, rx: 0.3, foot: false });
    g.litter(0.3, 0.4, 0.4, 6, ['shrub', 'heart'], { k: 0.8 });
  },
  tub(g, o) {
    const s = o.side || 1;
    g.vessel('barrel', { R: o.R || 0.32, H: o.H || 0.52, paint: o.paint || null }, 0, 0, o.crop || 'kentia', {
      k: o.k || 1,
      yaw: 0.6,
      trail: 7,
      tl: 0.4,
      ivy: true,
      uk: 1.1,
    });
    g.pot(o.second || 'fern', 0.15, s * 0.5, 0.14, { form: 'bell', k: 1.3, damp: 1 });
    g.pot('fernD', 0.11, s * 0.25, 0.42, { form: 'pan', k: 1.25, damp: 1 });
    g.litter(0, 0.35, 0.7, 8, ['palm', 'shrub', 'broad']);
  },
  case(g, o) {
    g.vessel(
      'caisse',
      { S: o.S || 0.58, H: o.H || 0.56, paint: o.paint || [0.15, 0.18, 0.15] },
      0,
      0,
      o.crop || 'kentia',
      { k: o.k || 1, yaw: 0, trail: 8, tl: 0.4, ivy: true, uk: 1.1 },
    );
  },
  urn(g, o) {
    const v = g.vessel('urn', { s: o.s || 1, ped: o.ped ?? 0.35, lime: 0.2 }, 0, 0, o.crop || 'airS', {
      k: o.k || 1.25,
      yaw: 0,
      under: ['fern', 'fernD', 'fern'],
      n: 3,
      uk: 1.1,
      trail: 10,
      tl: 0.55,
    });
    g.G.plant(o.crown || 'fan', v.top, o.ck || 0.75);
  },
  hang(g, o) {
    const R = o.R || 0.24,
      H = 0.19,
      v = g.put('hanger', [{ R, H, hang: o.hang }], 0, 0, { foot: false }),
      t = v.top,
      k = o.v || 0;
    basketFern(g.G.leaf, t, R, H, { kind: k, seed: o.seed || 3 + k, k: o.k || 1 });
    g.G.cushion(t, R * 0.9, 60, g.G.P.small, 0.08);
    g.G.skirt([t[0], t[1] - 0.05, t[2]], R, H, 60, g.G.P.trail);
  },
};
