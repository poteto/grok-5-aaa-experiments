import {
  rng,
  clamp,
  sat,
  lerp,
  sstep,
  Fibers,
  MeshB,
  RW,
  MW,
  M_GRASS,
  M_WOOD,
  M_SNOW,
  M_SEED,
  M_NEEDLE,
  M_FLUFF,
  M_LEAF,
  TAU,
} from './util.js';
import * as G from './grow.js';
import * as D from './detail.js';
import * as B from './thicket.js';
import { sward, SWARD_PAL, SWARD_DARK } from './sward.js';

const warm = (pal, k = 1.12) => pal.map((c) => [c[0] * k, c[1] * k, c[2] * k]);

export function catalogue() {
  const C = [];
  const addG = (group, n, fn, o = {}) => {
    for (let i = 0; i < n; i++) C.push({ group, i, fn, ...o });
  };
  addG(
    'feather',
    6,
    (R, i) =>
      G.grass(R, 'feather', {
        h: [0.5, 0.62, 0.75, 0.45, 0.68, 0.55][i],
        pi: i,
        dens: [1, 1.1, 0.9, 0.8, 1.2, 0.7][i],
      }),
    { wind: 1 },
  );
  addG('needlegrass', 4, (R, i) => G.grass(R, 'needlegrass', { h: [0.4, 0.5, 0.6, 0.45][i], pi: i }), { wind: 1 });
  addG('wormwood', 3, (R, i) => G.wormwood(R, { h: [0.5, 0.7, 0.4][i] }));
  addG('pea', 4, (R, i) => {
    const h = [2.0, 2.6, 3.2, 1.5][i],
      M = new MeshB();
    return G.shrub(R, 'pea', h, {
      budget: 500 + h * 400,
      pods: 0.05,
      fine: 1.0,
      dens: 1.4,
      snow: [0.5, 0.2, 0.6, 0.4][i],
    });
  });
  addG('spirea', 5, (R, i) =>
    G.shrub(R, 'spirea', [0.8, 1.1, 1.3, 0.6, 0.95][i], {
      budget: 1100 + (i % 3) * 250,
      corymb: 0.08,
      fine: 1.3,
      dens: 1.6,
      snow: [0.6, 0.3, 0.5, 0.7, 0.15][i],
    }),
  );
  addG('rose', 4, (R, i) =>
    G.shrub(R, 'rose', [0.9, 1.2, 1.4, 0.7][i], {
      budget: 800,
      hips: 0.08,
      fine: 1.0,
      hang: 1,
      dens: 1.5,
      snow: [0.5, 0.2, 0.6, 0.5][i],
    }),
  );
  addG(
    'reedgrass',
    4,
    (R, i) =>
      G.grass(R, 'reedgrass', { h: [0.7, 0.85, 1.0, 0.6, 0.9, 0.75][i], pi: i, dens: [1, 1.2, 1, 0.7, 0.8, 1.3][i] }),
    { wind: 1 },
  );
  addG('hairgrass', 3, (R, i) => G.grass(R, 'hairgrass', { h: [0.5, 0.65, 0.55, 0.75][i], pi: i }), { wind: 1 });
  addG('sedge', 4, (R, i) => G.grass(R, 'sedge', { h: [0.4, 0.5, 0.6, 0.45, 0.35][i], pi: i }), { wind: 1 });
  addG('cotton', 2, (R, i) => G.grass(R, 'cotton', { h: [0.35, 0.45, 0.4][i], pi: i }), { wind: 1 });
  addG('low', 5, (R, i) => G.grass(R, 'low', { h: [0.3, 0.4, 0.5, 0.35, 0.45][i], pi: i }), { wind: 1 });
  addG('lodged', 4, (R, i) => G.grass(R, 'lodged', { h: [0.35, 0.45, 0.5, 0.4][i], pi: i }), { wind: 1, flat: 1 });
  addG('wisp', 5, (R, i) => G.grass(R, 'wisp', { h: [0.25, 0.4, 0.55, 0.3, 0.7][i], pi: i }), { wind: 1 });
  addG('reeds', 2, (R, i) => G.reeds(R, { h: [1.5, 1.9, 1.3][i], n: [14, 18, 9][i] }), { wind: 1 });
  addG('umbel', 5, (R, i) => G.umbellifer(R, { h: [1.0, 1.3, 1.7, 0.8, 1.15][i], n: [1, 2, 1, 2, 3][i] }), {
    ask: 1.0,
  });
  addG('fireweed', 4, (R, i) => G.fireweed(R, { h: [1.0, 1.25, 0.85, 1.1][i], n: [5, 7, 4, 3][i] }));
  addG('meadowsweet', 3, (R, i) => G.meadowsweet(R, { h: [0.7, 0.95, 0.6][i] }));
  addG('willow', 4, (R, i) => {
    const h = [1.2, 1.7, 2.3, 1.5, 2.0, 0.9][i];
    return G.shrub(R, i % 3 === 1 ? 'redosier' : 'osier', h, { budget: 500 + h * 450, snow: 0.4 });
  });
  addG('nana', 3, (R, i) =>
    G.shrub(R, 'nana', [0.45, 0.6, 0.75, 0.5, 0.35][i], { budget: 450 + i * 60, seg: 0.07, fine: 1.3, catkin: 0.05 }),
  );
  addG('hazel', 2, (R, i) => {
    const h = [1.4, 2.0, 1.0][i];
    return G.shrub(R, ['hazel', 'thorn', 'hazel'][i], h, { budget: 500 + h * 400, catkin: i === 1 ? 0 : 0.06 });
  });
  addG('rasp', 3, (R, i) => G.shrub(R, 'rasp', [0.8, 1.1, 0.7][i], { budget: 300, depth: 2, fine: 0.4, leaf: 0.1 }));
  addG('sprig', 5, (R, i) =>
    G.shrub(R, ['birch', 'spirea', 'nana', 'rose', 'pea'][i], [0.4, 0.5, 0.3, 0.45, 0.35][i], {
      stems: [1, 3, 3, 2, 3][i],
      budget: 90,
      seg: 0.06,
      depth: 2,
      fine: 0.8,
    }),
  );
  addG('sapling', 6, (R, i) =>
    G.sapling(R, [1.4, 2.0, 2.6, 3.3, 2.2, 1.1][i], {
      stems: [1, 1, 2, 1, 3, 1][i],
      bow: i === 1 ? 0.25 : 0,
      leaf: i === 2 ? 0.03 : 0,
    }),
  );
  addG('juniper', 3, (R, i) => G.juniper(R, [1.1, 1.5, 0.6][i], { sprawl: [0, 0.15, 1][i], snow: 0.8 }), { dense: 1 });
  addG(
    'tussock',
    6,
    (R, i) =>
      G.tussock(R, {
        pi: i,
        grass: [1, 0.8, 1.2, 0.5, 1, 0.7][i],
        kind: ['sedge', 'feather', 'sedge', 'needlegrass', 'sedge', 'feather'][i],
      }),
    { wind: 1, flat: 1 },
  );
  addG(
    'hummock',
    4,
    (R, i) =>
      G.tussock(R, {
        r: [0.3, 0.45, 0.25, 0.6][i],
        h: [0.07, 0.1, 0.06, 0.11][i],
        grass: [0.15, 0, 0.25, 0.1][i],
        kind: 'low',
        gh: 0.25,
        bare: 0,
      }),
    { flat: 1 },
  );
  addG('branch', 6, (R, i) => G.branch(R, { L: [1.2, 1.8, 2.5, 1.5, 3.0, 0.9][i], birch: i % 3 === 0 }), { flat: 1 });
  addG(
    'twigs',
    6,
    (R, i, s) => G.twigs(R, s, { scale: 2, min: 0.4 + i * 0.15, max: 0.6 + i * 0.2, hmax: 0.1 + i * 0.04 }),
    { flat: 1 },
  );
  addG('litter', 4, (R, i) => G.litter(R, { r: [0.5, 0.8, 1.0, 0.6][i], n: [40, 70, 90, 30][i] }), {
    flat: 1,
    wind: 1,
    small: 1,
  });
  addG(
    'sward',
    6,
    (R, i) =>
      sward(R, {
        size: [1.3, 1.2, 1.1, 0.9, 1.4, 0.8][i],
        h: [0.28, 0.26, 0.22, 0.18, 0.34, 0.14][i],
        segs: [2600, 2200, 1800, 1000, 2800, 600][i],
        habit: [0, 2, 1, 2, 0, 1][i],
        wood: [4, 3, 2, 1, 4, 0][i],
        pal: warm(SWARD_PAL, 1.3),
      }),
    { flat: 1, keepAo: 1 },
  );
  addG(
    'trail',
    3,
    (R, i) =>
      sward(R, {
        stand: [
          [
            [0.05, 0.1, 1, 0.13, 0.34],
            [0.22, 1.1, 0.6, 0.12, 0.3],
            [0.12, 2.3, 0.4, 0.14, 0.32],
            [-0.18, -0.3, 0.2, 0.08, 0.14],
          ],
          [
            [0.1, 0.3, 1, 0.12, 0.2],
            [0.0, 1.5, 0.5, 0.1, 0.22],
          ],
          [
            [0, 0, 1, 0.16, 0.45],
            [-0.25, 1.2, 0.7, 0.14, 0.4],
            [0.1, 2.6, 0.4, 0.16, 0.36],
          ],
        ][i],
        segs: [2400, 500, 2800][i],
        pal: warm(SWARD_DARK, 1.4),
      }),
    { flat: 1, keepAo: 1 },
  );
  const stand = (group, n, parts, rad, cnt) =>
    addG(group, n, (R, i) => ({ parts, rad, cnt }), { wind: 1, flat: 1, stand: 1 });
  stand(
    'meadow',
    4,
    [
      ['feather', 'needlegrass'],
      ['feather', 'low'],
      ['needlegrass', 'feather'],
      ['lodged', 'feather'],
    ],
    1.3,
    9,
  );
  stand(
    'sedgebed',
    2,
    [
      ['sedge', 'lodged'],
      ['sedge', 'hairgrass'],
    ],
    1.3,
    8,
  );
  stand(
    'thicket',
    3,
    [
      ['spirea', 'rose', 'feather'],
      ['spirea', 'spirea', 'wormwood'],
      ['rose', 'pea', 'needlegrass'],
    ],
    1.6,
    5,
  );
  stand(
    'carr',
    2,
    [
      ['willow', 'sedge'],
      ['willow', 'nana', 'sedge'],
    ],
    1.8,
    5,
  );
  addG(
    'weed',
    5,
    (R, i) =>
      G.weed(R, {
        h: [0.32, 0.4, 0.28, 0.5, 0.36][i],
        n: [2, 3, 2, 3, 2][i],
        rk: 1.2,
        fine: 1,
        fan: 2.5,
        lean: 0.05,
        bow: i === 4 ? 0.8 : 0,
      }),
    { ask: 1.2 },
  );
  addG(
    'corner',
    4,
    (R, i) =>
      i === 1 || i === 3
        ? D.stipa(R, {
            h: [0.4, 0.42, 0.3, 0.55][i],
            stems: 26,
            feet: 2,
            rk: 1.5,
            forbs: 1,
            frost: 0,
            flat: 0.06,
            lean: 0.16,
            pi: i,
          })
        : D.tuft(R, {
            h: [0.4, 0.5, 0.32, 0.65][i],
            blades: 20,
            culms: 6,
            spread: 0.07,
            knots: 2,
            heads: [['comb', 'narrow'], ['awn'], ['comb', 'spike'], ['awn']][i],
            lean: 0.1,
            share: 0.75,
            rk: 1.25,
            frost: 0.05,
            snow: 0,
            bow: 0.2,
            wear: 0.45,
            forbs: 1,
            pi: i,
          }),
    { ask: 3, soft: 1, fine: 1 },
  );
  addG(
    'stalk',
    6,
    (R, i) =>
      D.tuft(R, {
        h: [0.14, 0.2, 0.26, 0.17, 0.11, 0.32][i],
        blades: [9, 10, 12, 8, 8, 12][i],
        culms: [2, 3, 3, 2, 1, 4][i],
        spread: 0.05,
        knots: 2,
        heads: [['comb'], ['awn', 'narrow'], ['comb', 'spike'], ['narrow', 'pods'], ['pods'], ['awn', 'comb']][i],
        wear: 0.55,
        bow: 0.3,
        splay: 0.1,
        flat: 0.05,
        frost: 0.15,
        snow: 0.05,
        rk: 1.25,
        forbs: i % 3 === 1 ? 1 : 0,
        pi: i,
      }),
    { ask: 2, fine: 1, wind: 1 },
  );
  addG('bent', 4, (R, i) => G.grass(R, 'bent', { h: [0.5, 0.65, 0.8, 0.4][i], pi: i }), { wind: 1, ask: 0.6 });
  addG('sunk', 4, (R, i) => G.grass(R, 'sunk', { h: [0.16, 0.22, 0.28, 0.2][i], pi: i, dens: [1, 0.8, 1.2, 0.6][i] }), {
    wind: 1,
    ask: 0.6,
  });
  addG(
    'sparse',
    8,
    (R, i) =>
      G.sparse(R, {
        h: [0.3, 0.4, 0.5, 0.6, 0.7, 0.85, 0.45, 0.25][i],
        n: [11, 13, 12, 14, 12, 11, 10, 10][i],
        spread: [0.08, 0.1, 0.1, 0.12, 0.11, 0.12, 0.08, 0.1][i],
      }),
    { wind: 1, ask: 1.5, thin: 1 },
  );
  addG(
    'lone',
    5,
    (R, i) => G.sparse(R, { h: [0.35, 0.55, 0.75, 1.0, 0.45][i], n: [3, 3, 2, 3, 3][i], spread: 0.05, culms: 0.8 }),
    { wind: 1, ask: 3, thin: 1 },
  );
  addG(
    'tuft',
    8,
    (R, i) =>
      i === 1 || i === 4 || i === 6
        ? D.stipa(R, {
            h: [0.3, 0.36, 0.5, 0.6, 0.62, 0.45, 0.5, 0.35][i],
            stems: 30,
            feet: 2,
            spread: 0.05,
            rk: 1.3,
            forbs: i === 4 ? 2 : 1,
            frost: 0.2,
            pi: i,
          })
        : D.tuft(R, {
            forbs: i === 5 ? 1 : 0,
            share: 0.7,
            h: [0.3, 0.4, 0.5, 0.6, 0.7, 0.45, 0.55, 0.35][i],
            blades: [26, 28, 30, 32, 30, 24, 28, 24][i],
            culms: [4, 5, 5, 6, 5, 4, 5, 4][i],
            spread: [0.08, 0.1, 0.11, 0.12, 0.12, 0.1, 0.13, 0.09][i],
            heads: [
              ['comb', 'narrow'],
              ['awn'],
              ['plume', 'narrow'],
              ['comb', 'open'],
              ['awn'],
              ['spike', 'umbel'],
              ['awn'],
              ['comb', 'pods'],
            ][i],
            wear: [0.5, 0.5, 0.5, 0.4, 0.5, 0.7, 0.6, 0.6][i],
            frost: [0.3, 0.5, 0.2, 0.4, 0.3, 0.5, 0.2, 0.4][i],
            pi: i,
          }),
    { wind: 1, ask: 1.2, fine: 1, thin: 1 },
  );
  addG(
    'fray',
    5,
    (R, i) =>
      i % 2 === 0
        ? D.stipa(R, {
            h: [0.25, 0.35, 0.5, 0.65, 0.4][i],
            stems: 11,
            rk: 1.35,
            heads: 0.35,
            forbs: i === 2 ? 1 : 0,
            pi: i + 2,
          })
        : D.tuft(R, {
            h: [0.25, 0.35, 0.5, 0.65, 0.4][i],
            blades: [14, 16, 14, 13, 18][i],
            culms: [2, 2, 3, 3, 2][i],
            spread: 0.07,
            knots: 1,
            heads: [['spike'], ['comb', 'pods'], ['awn'], ['plume', 'comb'], ['awn']][i],
            wear: 0.65,
            bow: 0.35,
            frost: 0.3,
            pi: i + 2,
          }),
    { wind: 1, ask: 2, fine: 1, thin: 1 },
  );
  addG(
    'mat',
    6,
    (R, i) =>
      D.tuft(R, {
        h: [0.08, 0.11, 0.14, 0.1, 0.18, 0.12][i],
        blades: [10, 12, 12, 9, 14, 11][i],
        culms: [1, 2, 2, 1, 3, 2][i],
        spread: [0.05, 0.06, 0.07, 0.05, 0.08, 0.06][i],
        knots: 2,
        heads: [['comb'], ['narrow', 'pods'], ['comb', 'narrow'], ['pods'], ['awn', 'narrow'], ['spike']][i],
        wear: 0.6,
        bow: 0.5,
        splay: 0.25,
        flat: 0.1,
        frost: 0.15,
        snow: 0.04,
        rk: 1.2,
        pi: i + 1,
      }),
    { wind: 1, ask: 2, fine: 1 },
  );
  addG(
    'single',
    5,
    (R, i) =>
      D.tuft(R, {
        h: [0.2, 0.26, 0.32, 0.38, 0.23][i],
        blades: 3,
        culms: 1,
        spread: 0.02,
        knots: 0,
        heads: [['comb'], ['spike'], ['comb'], ['narrow'], ['comb']][i],
        wear: 0.5,
        frost: 0.1,
        snow: 0,
        rk: 1.3,
        upright: 1,
        pi: i,
      }),
    { wind: 1, ask: 4, fine: 1 },
  );
  addG('brush', 3, (R, i) => D.spireaLow(R, { h: [0.24, 0.3, 0.4][i], canes: [4, 5, 6][i], rk: 1.1 }), {
    wind: 1,
    ask: 2,
    fine: 1,
    thin: 1,
  });
  addG(
    'forb',
    3,
    (R, i) => {
      const F = new Fibers(300),
        h = [0.22, 0.32, 0.45][i];
      D.forb(F, R, [0, -0.03, 0], h, { rk: 1.4 });
      if (i) D.forb(F, R, [0.06, -0.03, 0.03], h * 0.7, { rk: 1.4 });
      return F;
    },
    { ask: 3, fine: 1, thin: 1 },
  );
  for (const kind of D.FORMS)
    addG(
      'form',
      4,
      (R, i) =>
        D.form(R, {
          kind,
          h: [0.12, 0.18, 0.26, 0.38][i],
          pair: i > 1 || (i === 1 && (kind === 'comb' || kind === 'pods')),
          blades: (kind === 'feather' ? 9 : 6) + (i > 1 ? 2 : 0),
          pi: i + kind.length,
        }),
      { wind: 1, ask: 4, fine: 1, form: kind },
    );
  addG(
    'form',
    4,
    (R, i) =>
      D.form(R, { kind: i === 3 ? 'pods' : 'comb', h: [0.16, 0.22, 0.3, 0.22][i], slim: 1, blades: 1, rk: 0.9, pi: i }),
    { wind: 1, ask: 4, fine: 1, form: 'slim' },
  );
  addG('tangle', 3, (R, i) => D.tangle(R, { h: [0.45, 0.6, 0.8][i], canes: [6, 7, 8][i], pi: i }), {
    ask: 1.5,
    fine: 1,
    thin: 1,
  });
  addG('under', B.KINDS.length, (R, i) => B.grow(R, i), { ask: 1, under: 1, keepAo: 1 });
  addG('underGrass', B.SWARD.length, (R, i) => B.sward(R, i), { ask: 1, under: 3, keepAo: 1 });
  addG('underFar', B.FAR.length, (R, i) => B.far(R, i), { ask: 1, under: 2, flat: 1, keepAo: 1 });
  return C;
}

const c8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
export const un8 = (x, y, z, w) => (c8(x) | (c8(y) << 8) | (c8(z) << 16) | (c8(w) << 24)) >>> 0;
const s8 = (v) => Math.round(clamp(v, -1, 1) * 127) & 255;
const sn8 = (x, y, z, w) => (s8(x) | (s8(y) << 8) | (s8(z) << 16) | (s8(w) << 24)) >>> 0;

export const SW = 16;
export const SWAY_MAX = 0.12,
  TAU_MAX = 4;

function alongOf(d, n, salt) {
  const A = new Uint32Array(n);
  let acc = 0,
    sd = 0,
    id = -1;
  for (let i = 0; i < n; i++) {
    const q = i * RW;
    if (d[q + 14] !== id) {
      id = d[q + 14];
      acc = 0;
      sd = (Math.imul((id * 31 + salt * 7919) | 0, 0x9e3779b1) >>> 16) & 0xffff;
    } else if (
      Math.abs(d[q] - d[q - RW + 4]) + Math.abs(d[q + 1] - d[q - RW + 5]) + Math.abs(d[q + 2] - d[q - RW + 6]) >
      1e-4
    )
      sd = (sd * 40503 + 977) & 0xffff;
    A[i] = ((Math.round(acc * 1000) & 0xffff) | (sd << 16)) >>> 0;
    acc += Math.hypot(d[q + 4] - d[q], d[q + 5] - d[q + 1], d[q + 6] - d[q + 2]);
  }
  return A;
}
function segArea(d, o) {
  const l = Math.hypot(d[o + 4] - d[o], d[o + 5] - d[o + 1], d[o + 6] - d[o + 2]),
    w = d[o + 3] + d[o + 7];
  return (w * l + 0.785 * w * w * (l < w * 2 ? 1 : 0.3)) * Math.min(1, d[o + 15]) + 1e-10;
}

function bake(d, n, A, lo, hi, sunEl, dense) {
  const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 0.1),
    vs = ext / (n > 6000 ? 24 : 14);
  const nx = Math.ceil((hi[0] - lo[0]) / vs) + 3,
    ny = Math.ceil((hi[1] - lo[1]) / vs) + 3,
    nz = Math.ceil((hi[2] - lo[2]) / vs) + 3;
  const V = new Float32Array(nx * ny * nz),
    ox = lo[0] - vs,
    oy = lo[1] - vs,
    oz = lo[2] - vs;
  const idx = (x, y, z) => {
    const i = ((x - ox) / vs) | 0,
      j = ((y - oy) / vs) | 0,
      k = ((z - oz) / vs) | 0;
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : (j * nz + k) * nx + i;
  };
  for (let s = 0; s < n; s++) {
    const o = s * RW,
      l = Math.hypot(d[o + 4] - d[o], d[o + 5] - d[o + 1], d[o + 6] - d[o + 2]),
      m = Math.min(8, 1 + ((l / vs) | 0));
    const w = (A[s] * (d[o + 12] === M_WOOD || d[o + 12] === M_NEEDLE ? 1 : 0.7)) / (vs * vs) / m;
    for (let q = 0; q < m; q++) {
      const t = (q + 0.5) / m,
        k = idx(
          d[o] + (d[o + 4] - d[o]) * t,
          d[o + 1] + (d[o + 5] - d[o + 1]) * t,
          d[o + 2] + (d[o + 6] - d[o + 2]) * t,
        );
      if (k >= 0) V[k] += w;
    }
  }
  const march = (i, j, k, dx, dy, dz) => {
    let s = V[(j * nz + k) * nx + i] * 0.35,
      x = i + 0.5,
      y = j + 0.5,
      z = k + 0.5;
    for (let q = 0; q < 24; q++) {
      x += dx;
      y += dy;
      z += dz;
      const a = Math.floor(x),
        b = Math.floor(y),
        c = Math.floor(z);
      if (a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nz) break;
      s += V[(b * nz + c) * nx + a];
    }
    return s;
  };
  const ce = Math.cos(sunEl),
    se = Math.sin(sunEl),
    dirs = [];
  for (let a = 0; a < 8; a++) dirs.push([Math.cos((a * TAU) / 8) * ce, se, Math.sin((a * TAU) / 8) * ce]);
  const sky = [
    [0, 1, 0],
    [0.7, 0.7, 0],
    [-0.7, 0.7, 0],
    [0, 0.7, 0.7],
    [0, 0.7, -0.7],
  ];
  const cache = new Map(),
    T = new Float32Array(n * 8),
    vis = new Float32Array(n);
  const kk = dense ? 0.8 : 1.6;
  for (let s = 0; s < n; s++) {
    const o = s * RW,
      x = (d[o] + d[o + 4]) / 2,
      y = (d[o + 1] + d[o + 5]) / 2,
      z = (d[o + 2] + d[o + 6]) / 2;
    const key = idx(x, y, z);
    let c = cache.get(key);
    if (!c) {
      c = new Float32Array(9);
      const i = key % nx,
        k = ((key / nx) | 0) % nz,
        j = (key / (nx * nz)) | 0;
      for (let a = 0; a < 8; a++) c[a] = march(i, j, k, ...dirs[a]) * kk;
      let v = 0;
      for (const q of sky) v += Math.exp(-march(i, j, k, ...q) * kk * 0.8);
      c[8] = v / 5;
      cache.set(key, c);
    }
    for (let a = 0; a < 8; a++) T[s * 8 + a] = c[a];
    vis[s] = c[8];
  }
  return { T, vis };
}

const SKIP = {
  altai: ['cotton', 'reeds', 'hazel', 'rasp', 'fireweed'],
  boreal: ['pea', 'spirea', 'rose', 'wormwood', 'brush'],
};

const THIN = {
  tussock: [1, 3, 5],
  hummock: [2, 3],
  branch: [1, 3, 5],
  twigs: [1, 3, 5],
  litter: [1, 2, 3],
  sparse: [1, 3, 5, 7],
  juniper: [1],
  willow: [1, 2, 3],
  pea: [1],
  sward: [1, 4],
  sapling: [3, 4],
  nana: [1, 2],
  rose: [2],
  wisp: [3, 4],
  sunk: [3],
  hairgrass: [1],
  lodged: [1],
  sedge: [2, 3],
  spirea: [4],
  corner: [1, 2, 3],
  single: [1, 2, 3, 4],
  weed: [2, 4],
  lone: [2, 4],
};
export function buildLibrary(o = {}) {
  const g = librarySteps(o);
  for (;;) {
    const s = g.next();
    if (s.done) return s.value;
  }
}

export function* librarySteps(o = {}) {
  const skip = SKIP[o.flora] || [];
  const seed = o.seed || 1,
    sunEl = o.sunEl ?? 0.14,
    cat =
      o.cat ||
      catalogue()
        .filter((c) => !skip.includes(c.group) || c.group === 'fireweed')
        .map((c, ci) => ((c.ci = ci), c))
        .filter((c) => !skip.includes(c.group) && !THIN[c.group]?.includes(c.i));
  let cap = 240000,
    f = new Float32Array(cap * SW),
    u = new Uint32Array(f.buffer),
    ns = 0;
  const ensure = (k) => {
    if ((ns + k) * SW <= f.length) return;
    cap = Math.max(cap * 2, ns + k);
    const g = new Float32Array(cap * SW);
    g.set(f);
    f = g;
    u = new Uint32Array(f.buffer);
  };
  const mv = [],
    mi = [];
  let mvc = 0;
  const arch = [],
    groups = {},
    raw = {};
  for (let ci0 = 0; ci0 < cat.length; ci0++) {
    const C = cat[ci0];
    const ci = C.ci ?? ci0,
      s = seed * 1000 + ci * 37 + 11,
      R = rng(s);
    let out = C.fn(R, C.i, s);
    if (C.stand) {
      const F = new Fibers(8000),
        parts = out.parts[C.i];
      for (let k = 0; k < out.cnt; k++) {
        const g = raw[parts[k === 0 ? 0 : R() < 0.6 ? 0 : (R() * parts.length) | 0]] || raw.willow;
        if (!g) continue;
        const a = R() * TAU,
          d = k ? out.rad * Math.sqrt(R()) : 0,
          src = R.pick(g);
        F.append(
          src,
          Math.cos(a) * d * 1.3,
          0,
          Math.sin(a) * d,
          R.g() * 0.5,
          R.range(0.8, 1.15) * (1 - (0.25 * d) / out.rad),
          R.range(0.85, 1.1),
        );
      }
      out = F;
    }
    const F = out instanceof Fibers ? out : out.F,
      M = out instanceof Fibers ? null : out.M;
    if (!C.stand) (raw[C.group] ||= []).push(F);
    const d = F.d,
      n = F.n;
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 3; k++) {
        const a = d[i * RW + k],
          b = d[i * RW + 4 + k];
        lo[k] = Math.min(lo[k], a, b);
        hi[k] = Math.max(hi[k], a, b);
      }
    const flo = lo.slice(),
      fhi = hi.slice();
    if (M)
      for (let i = 0; i < M.n; i++)
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k], M.v[i * MW + k]);
          hi[k] = Math.max(hi[k], M.v[i * MW + k]);
        }
    const A = {
      id: arch.length,
      group: C.group,
      wind: !!C.wind,
      flat: !!C.flat,
      small: !!C.small,
      dense: !!C.dense,
      stand: !!C.stand,
      soft: !!C.soft,
      fine: !!C.fine,
      form: C.form,
      under: C.under || 0,
      sp: C.under === 1 ? B.KINDS[C.i][0] : '',
      thin: !!C.thin || ['weed', 'stalk'].includes(C.group),
      lo,
      hi,
      h: Math.max(0.02, hi[1]),
      r: Math.max(Math.hypot(Math.max(-lo[0], hi[0]), Math.max(-lo[2], hi[2])) * 0.8, 0.05),
      levels: [],
      area: 0,
    };
    A.cy = (Math.max(lo[1], 0) + hi[1]) / 2;
    A.rad = Math.hypot(Math.max(-lo[0], hi[0]), (hi[1] - lo[1]) / 2, Math.max(-lo[2], hi[2])) + 0.05;
    if (M && M.i.length) {
      A.mesh = { first: mi.length, count: M.i.length };
      for (let i = 0; i < M.v.length; i++) mv.push(M.v[i]);
      for (const q of M.i) mi.push(q + mvc);
      mvc += M.n;
    }
    if (n) {
      const area = new Float32Array(n);
      let tot = 0;
      const mean = [0, 0, 0];
      const ctr = [0, 0, 0];
      for (let i = 0; i < n; i++) {
        const q = i * RW;
        area[i] = segArea(d, q);
        tot += area[i];
        for (let k = 0; k < 3; k++) {
          mean[k] += d[q + 8 + k] * area[i];
          ctr[k] += (d[q + k] + d[q + 4 + k]) * 0.5 * area[i];
        }
      }
      for (let k = 0; k < 3; k++) {
        mean[k] /= tot;
        ctr[k] /= tot;
      }
      A.area = tot;
      A.mean = mean;
      {
        const hs = [],
          rs = [];
        for (let i = 0; i < n; i += 3) {
          const q = i * RW;
          hs.push(d[q + 5]);
          rs.push(Math.hypot(d[q + 4], d[q + 6]));
        }
        hs.sort((a, b) => a - b);
        rs.sort((a, b) => a - b);
        A.top = hs[(hs.length * 0.95) | 0];
        A.foot = rs[(rs.length * 0.85) | 0];
      }
      const { T, vis } = bake(d, n, area, flo, fhi, sunEl, C.dense);
      const H = Math.max(0.1, fhi[1]),
        ext = [0, 1, 2].map((k) => Math.max(0.05, (fhi[k] - flo[k]) / 2));
      const ao = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const y = (d[i * RW + 1] + d[i * RW + 5]) / 2;
        ao[i] = C.small
          ? 1
          : C.keepAo
            ? d[i * RW + 11]
            : C.fine
              ? clamp((0.7 + 0.3 * vis[i]) * (0.82 + 0.18 * sstep(0, Math.min(0.4, H * 0.6), y)), 0.6, 1)
              : clamp((0.45 + 0.55 * vis[i]) * (0.72 + 0.28 * sstep(0, Math.min(0.5, H * 0.7), y)), 0.3, 1);
      }
      let mao = 0;
      for (let i = 0; i < n; i++) mao += ao[i] * area[i];
      mao /= tot;
      const mp = un8(Math.sqrt(mean[0]), Math.sqrt(mean[1]), Math.sqrt(mean[2]), mao);
      const write = (q, src, i, rank, extra) => {
        ensure(1);
        const w = ns++ * SW;
        for (let k = 0; k < 8; k++) f[w + k] = src[q + k];
        u[w + 8] = un8(Math.sqrt(src[q + 8]), Math.sqrt(src[q + 9]), Math.sqrt(src[q + 10]), extra ? extra.ao : ao[i]);
        u[w + 9] = un8(src[q + 12] / 8, src[q + 13] / SWAY_MAX, src[q + 16] / SWAY_MAX, src[q + 15]);
        const t = extra ? extra.T : T.subarray(i * 8, i * 8 + 8);
        u[w + 10] = un8(t[0] / TAU_MAX, t[1] / TAU_MAX, t[2] / TAU_MAX, t[3] / TAU_MAX);
        u[w + 11] = un8(t[4] / TAU_MAX, t[5] / TAU_MAX, t[6] / TAU_MAX, t[7] / TAU_MAX);
        let ex = ((src[q] + src[q + 4]) / 2 - ctr[0]) / ext[0],
          ey = ((src[q + 1] + src[q + 5]) / 2 - ctr[1]) / ext[1] + 0.35,
          ez = ((src[q + 2] + src[q + 6]) / 2 - ctr[2]) / ext[2];
        const el = Math.hypot(ex, ey, ez) || 1;
        u[w + 12] = sn8(
          ex / el,
          ey / el,
          ez / el,
          C.fine ? 0.5 + 0.5 * sat((src[q + 1] + src[q + 5]) / 2 / Math.max(0.05, A.top)) : 0,
        );
        u[w + 13] = mp;
        f[w + 14] = rank;
        if (extra) f[w + 15] = extra.tau;
        else u[w + 15] = along[i];
      };
      const along = alongOf(d, n, ci);
      const strands = [];
      let cur = null;
      for (let i = 0; i < n; i++) {
        const id = d[i * RW + 14];
        if (!cur || cur.id !== id || cur.n > 400) strands.push((cur = { id, i0: i, n: 0, a: 0, p: d[i * RW + 17] }));
        cur.n++;
        cur.a += area[i];
      }
      for (const S of strands) S.k = Math.log(R() + 1e-9) / (Math.pow((S.a / S.n) * 1e4 + 0.05, 0.5) * S.p);
      strands.sort((a, b) => b.k - a.k);
      const emitLevel = (step, keep = 1) => {
        const first = ns,
          cum = [0];
        let acc = 0;
        for (const S of strands) {
          if (keep < 1 && acc > tot * keep) break;
          for (let i = S.i0; i < S.i0 + S.n;) {
            let j = i + 1,
              a = area[i];
            if (step > 1)
              while (
                j < S.i0 + S.n &&
                j - i < step &&
                (step > 4 || d[j * RW + 12] === d[i * RW + 12]) &&
                Math.abs(d[j * RW] - d[j * RW - RW + 4]) +
                  Math.abs(d[j * RW + 1] - d[j * RW - RW + 5]) +
                  Math.abs(d[j * RW + 2] - d[j * RW - RW + 6]) <
                  1e-5
              ) {
                a += area[j];
                j++;
              }
            const rank = ns - first;
            if (j === i + 1) write(i * RW, d, i, rank);
            else {
              const tmp = d.slice(i * RW, i * RW + RW),
                e = (j - 1) * RW;
              for (let k = 4; k < 8; k++) tmp[k] = d[e + k];
              tmp[16] = d[e + 16];
              const m = (i + j) >> 1;
              for (let k = 8; k < 11; k++) tmp[k] = d[m * RW + k];
              const a2 = segArea(tmp, 0),
                g = clamp(a / a2, 0.8, 1.5);
              tmp[3] *= g;
              tmp[7] *= g;
              write(0, tmp, m, rank);
            }
            acc += a;
            cum.push(acc);
            i = j;
          }
        }
        let len = 0,
          rad = 0;
        const cnt = ns - first;
        for (let i = first; i < ns; i++) {
          const w = i * SW;
          len += Math.hypot(f[w + 4] - f[w], f[w + 5] - f[w + 1], f[w + 6] - f[w + 2]);
          rad += f[w + 3] + f[w + 7];
        }
        return {
          first,
          n: cnt,
          cum: Float32Array.from(cum),
          A: keep < 1 ? tot : acc,
          part: keep < 1,
          len: len / Math.max(1, cnt),
          wid: rad / Math.max(1, cnt),
        };
      };
      if (C.stand) {
        const l = emitLevel(8, 0.3);
        A.levels.push(l, l);
      } else {
        A.levels.push(emitLevel(1));
        A.levels.push(emitLevel(2));
      }
      const K = C.stand
        ? 48
        : C.under
          ? clamp(Math.round(n / 14), 8, 36)
          : clamp(Math.round(n / 18), 4, C.dense ? 48 : 32);
      const strokes = [];
      for (const S of strands) {
        let i = S.i0;
        const end = S.i0 + S.n;
        while (i < end) {
          let j = i + 1,
            a = area[i];
          while (
            j < end &&
            Math.abs(d[j * RW] - d[j * RW - RW + 4]) +
              Math.abs(d[j * RW + 1] - d[j * RW - RW + 5]) +
              Math.abs(d[j * RW + 2] - d[j * RW - RW + 6]) <
              1e-5
          ) {
            a += area[j];
            j++;
          }
          const q = i * RW,
            e = (j - 1) * RW,
            len = Math.hypot(d[e + 4] - d[q], d[e + 5] - d[q + 1], d[e + 6] - d[q + 2]);
          if (d[q + 12] !== M_SNOW && len > 0.03)
            strokes.push({ i, j, a, len, S, k: Math.log(R() + 1e-9) / (Math.sqrt(a) * (0.2 + len / H)) });
          i = j;
        }
      }
      strokes.sort((p, q) => q.k - p.k);
      const pick = strokes.slice(0, K);
      const first = ns,
        cum = [0];
      let acc = 0;
      let mats = new Float32Array(8);
      for (let i = 0; i < n; i++) mats[d[i * RW + 12]] += area[i];
      let dom = 0;
      for (let k = 1; k < 8; k++) if (mats[k] > mats[dom]) dom = k;
      if (dom === M_SNOW) dom = M_NEEDLE;
      const share = tot / Math.max(1, pick.length);
      for (const st of pick) {
        const q = st.i * RW,
          e = (st.j - 1) * RW,
          m = (st.i + st.j) >> 1;
        const rec = d.slice(m * RW, m * RW + RW);
        for (let k = 0; k < 4; k++) {
          rec[k] = d[q + k];
          rec[4 + k] = d[e + 4 + k];
        }
        rec[13] = d[q + 13];
        rec[16] = d[e + 16];
        for (let k = 0; k < 3; k++) rec[8 + k] = lerp(rec[8 + k], mean[k], 0.5);
        if (rec[12] !== dom && mats[rec[12]] < tot * 0.3) rec[12] = dom;
        const len = Math.max(0.04, st.len),
          r = clamp((share / len / 2) * 1.1, 0.004, Math.max(0.02, len * 0.1));
        rec[3] = r * 1.15;
        rec[7] = r * 0.6;
        const tau = clamp((share * 1.25) / (1.75 * r * len), 0.05, 3);
        write(0, rec, m, cum.length - 1, { ao: lerp(ao[m], mao, 0.5), T: T.subarray(m * 8, m * 8 + 8), tau });
        acc += share;
        cum.push(acc);
      }
      if (!pick.length) {
        const rec = d.slice(0, RW);
        rec[3] = rec[7] = 0.02;
        write(0, rec, 0, 0, { ao: mao, T: T.subarray(0, 8), tau: 1 });
        acc = 1;
        cum.push(1);
      }
      {
        let len = 0,
          rad = 0;
        const cnt = ns - first;
        for (let i = first; i < ns; i++) {
          const w = i * SW;
          len += Math.hypot(f[w + 4] - f[w], f[w + 5] - f[w + 1], f[w + 6] - f[w + 2]);
          rad += f[w + 3] + f[w + 7];
        }
        A.levels.push({
          first,
          n: cnt,
          cum: Float32Array.from(cum),
          A: acc,
          agg: true,
          len: len / cnt,
          wid: rad / cnt,
        });
      }
    }
    A.top ??= A.h;
    A.foot ??= A.r * 0.6;
    if (C.form) {
      A.top = hi[1];
      let r1 = 0.02,
        r2 = 0.02;
      for (let i = 0; i < n; i++) {
        const q = i * RW;
        if (d[q + 5] > hi[1] * 0.5) {
          r1 = Math.max(r1, d[q + 4]);
          r2 = Math.max(r2, -d[q + 4]);
        }
      }
      A.reach = r1;
      A.back = r2;
    }
    if (C.thin) A.foot = Math.min(A.foot, C.group === 'lone' ? 0.12 : C.group === 'fray' ? 0.18 : 0.28);
    if (C.keepAo && !C.under) A.foot = Math.min(A.foot, 0.5);
    A.ask = Math.max(A.area, C.stand || C.small ? 0 : A.top * Math.min(A.foot, 0.6) * (C.ask ?? 0.25));
    (groups[C.group] ||= []).push(A);
    arch.push(A);
    yield ci0;
  }
  return { arch, groups, segs: f.slice(0, ns * SW), nseg: ns, mv: Float32Array.from(mv), mi: Uint32Array.from(mi) };
}

export function addPatches(lib, patches, seed = 1) {
  let total = 0;
  for (const p of patches) total += p.F.n;
  const f = new Float32Array((lib.nseg + total) * SW),
    u = new Uint32Array(f.buffer);
  f.set(lib.segs);
  let ns = lib.nseg;
  const R = rng(seed * 71 + 3),
    out = [];
  for (const p of patches) {
    const d = p.F.d,
      n = p.F.n;
    if (!n) continue;
    const along = alongOf(d, n, lib.arch.length);
    const area = new Float32Array(n),
      strands = [];
    let cur = null,
      tot = 0;
    const mean = [0, 0, 0];
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < n; i++) {
      const q = i * RW;
      d[q] -= p.x;
      d[q + 1] -= p.y;
      d[q + 2] -= p.z;
      d[q + 4] -= p.x;
      d[q + 5] -= p.y;
      d[q + 6] -= p.z;
      area[i] = segArea(d, q);
      tot += area[i];
      for (let k = 0; k < 3; k++) {
        mean[k] += d[q + 8 + k] * area[i];
        lo[k] = Math.min(lo[k], d[q + k], d[q + 4 + k]);
        hi[k] = Math.max(hi[k], d[q + k], d[q + 4 + k]);
      }
      if (!cur || cur.id !== d[q + 14]) strands.push((cur = { id: d[q + 14], i0: i, n: 0, a: 0, p: d[q + 17] }));
      cur.n++;
      cur.a += area[i];
    }
    for (let k = 0; k < 3; k++) mean[k] /= tot;
    for (const S of strands) S.k = Math.log(R() + 1e-9) / (Math.sqrt(S.a * 1e4 + 0.05) * S.p);
    strands.sort((a, b) => b.k - a.k);
    const mp = un8(Math.sqrt(mean[0]), Math.sqrt(mean[1]), Math.sqrt(mean[2]), 1),
      nrmU = sn8(0, 1, 0, 0.25);
    const first = ns,
      cum = new Float32Array(n + 1);
    let acc = 0,
      len = 0,
      rad = 0;
    for (const S of strands)
      for (let i = S.i0; i < S.i0 + S.n; i++) {
        const q = i * RW,
          w = ns * SW;
        for (let k = 0; k < 8; k++) f[w + k] = d[q + k];
        u[w + 8] = un8(Math.sqrt(d[q + 8]), Math.sqrt(d[q + 9]), Math.sqrt(d[q + 10]), 1);
        u[w + 9] = un8(d[q + 12] / 8, 0, 0, d[q + 15]);
        u[w + 12] = nrmU;
        u[w + 13] = mp;
        f[w + 14] = ns - first;
        u[w + 15] = along[i];
        acc += area[i];
        cum[ns - first + 1] = acc;
        ns++;
        len += Math.hypot(d[q + 4] - d[q], d[q + 5] - d[q + 1], d[q + 6] - d[q + 2]);
        rad += d[q + 3] + d[q + 7];
      }
    const L = { first, n, cum, A: acc, part: false, len: len / n, wid: rad / n };
    const r = Math.max(0.1, Math.hypot(Math.max(-lo[0], hi[0]), Math.max(-lo[2], hi[2])));
    const A = {
      id: lib.arch.length,
      group: 'debris',
      flat: true,
      small: true,
      debris: true,
      lo,
      hi,
      h: Math.max(0.02, hi[1]),
      top: 0.02,
      foot: r * 0.6,
      r,
      cy: (lo[1] + hi[1]) / 2,
      rad: Math.hypot(r, (hi[1] - lo[1]) / 2) + 0.05,
      levels: [L, L, L],
      area: tot,
      mean,
      ask: tot * 6,
    };
    lib.arch.push(A);
    (lib.groups.debris ||= []).push(A);
    out.push([A, p]);
  }
  lib.segs = f;
  lib.nseg = ns;
  return out;
}
