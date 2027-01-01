//
//
import { UP, RECT, mix } from './vessel-kit.js';

export function buildWorks(K, B) {
  const { lod } = K,
    { L, lb, wall, xs, r1, yTop, yBot, DEEP } = B;
  if (lod > 1) return;
  const fin = lod === 0,
    G = {};
  const put = (g, f) => (G[g] ||= []).push(f);
  const box = (g, x0, x1, y0, y1, z0, z1) => put(g, () => lb(x0, x1, y0, y1, z0, z1));
  const pipe = (g, p, q, r) => put(g, () => K.rod(L(...p), L(...q), r, r > 0.3 ? K.C12 : K.C8));
  const run = (g, P, r) =>
    put(g, () =>
      K.sweep(
        P.map((p) => L(...p)),
        r,
        r,
        [0.31, 0.52, 0.79],
        r > 0.25 ? K.C8 : K.C6,
      ),
    );
  const beam = (g, p, q, w, h, up = UP, S = K.I) => put(g, () => K.beam(L(...p), L(...q), w, h, up, S));
  const torus = (g, c, r, axis = 'z') =>
    put(g, () =>
      K.latheAt(
        L(...c),
        axis === 'z' ? [0, 0, 1] : axis === 'x' ? [1, 0, 0] : [0, 1, 0],
        [
          [r, -0.05],
          [r + 0.14, -0.06],
          [r + 0.14, 0.06],
          [r, 0.05],
        ],
        { n: 14 },
      ),
    );
  const lo = Math.max(yBot + 0.3, -12.5),
    hi = Math.min(yTop - 0.3, 16);
  //
  const plates = (xa, xb, z, seed) => {
    let y = yBot + 0.1,
      row = 0;
    for (const h of [2.6, 3.0, 2.4, 3.2, 3.0, 1.8, 3.0, 3.4, 2.6, 3.0, 3.0, 3.2, 3, 3, 3, 3]) {
      const y1 = Math.min(y + h, yTop);
      if (y1 - y < 0.4) break;
      let x = xa,
        j = seed + row;
      while (x < xb - 0.05) {
        let e = x + (x === xa ? 2.5 + ((row * 2.3) % 5) : [7.5, 10.2, 6.4, 11.5, 8.6][j % 5]);
        if (xb - e < 3) e = xb;
        box(
          (j * 7 + row) % 5 === 0 ? 'plateB' : 'plate',
          x + 0.02,
          e - 0.02,
          y + 0.02,
          y1 - 0.02,
          z - 0.1,
          z + 0.06 + ((j + row) % 3) * 0.015,
        );
        x = e;
        j++;
      }
      y = y1;
      row++;
    }
  };
  plates(xs, r1, wall, 1);
  if (fin) plates(xs - 22, xs, wall, 3);
  const studs = (xa, xb) => {
    for (let x = xa + 0.8, i = 0; x < xb - 0.3; x += [2.4, 2.4, 4.8, 3.2, 3.6][i++ % 5] * (fin ? 1 : 1.6)) {
      if (i % 9 === 6) {
        box('stud', x - 0.1, x + 0.1, yBot, 1.5, wall, wall + 0.3);
        continue;
      }
      box('stud', x - 0.06, x + 0.06, yBot, yTop, wall, wall + 0.28);
      if (fin) box('stud', x - 0.13, x + 0.13, yBot, yTop, wall + 0.28, wall + 0.32);
    }
    for (const y of [-9.2, -1.2, 7.0, 13.5])
      if (y > yBot && y < yTop) beam('stud', [xa, y, wall + 0.6], [xb, y, wall + 0.6], 0.22, 0.32);
  };
  studs(xs, r1);
  //
  const gallery = (xa, xb, y, d, rail = true) => {
    box('grate', xa, xb, y - 0.08, y, wall, wall + d);
    beam('frame', [xa, y - 0.25, wall + d], [xb, y - 0.25, wall + d], 0.14, 0.25);
    if (fin)
      for (let x = xa + 0.6; x < xb; x += 2.4) {
        beam('frame', [x, y - 0.25, wall], [x, y - 0.25, wall + d], 0.08, 0.18);
        if (((x * 10) | 0) % 2 === 0 || x < xa + 1)
          put('frame', () =>
            K.gusset(L(x, y - 0.4, wall + 0.2), L(x, y - 1.6, wall + 0.2), L(x, y - 0.4, wall + d * 0.5), 0.08),
          );
      }
    if (rail) {
      put('rail', () => {
        K.rod(L(xa, y + 1.05, wall + d - 0.05), L(xb, y + 1.05, wall + d - 0.05), 0.04, K.C6);
        const n = Math.max(1, Math.round((xb - xa) / 1.8));
        for (let i = 0; i <= n; i++) K.box(L(mix(xa, xb, i / n), y + 0.52, wall + d - 0.05), 0.03, 0.53, 0.03);
      });
    }
  };
  const D = DEEP - wall;
  gallery(xs + 0.2, -9.3, -6.0, D + 4.6);
  gallery(xs + 0.2, 8, 0, D + 3.6);
  gallery(xs + 0.2, -3, 6.0, D + 2.6);
  gallery(4, 30, -3, D + 3.2, false);
  gallery(17, Math.min(r1, 47), 3.4 + 0.5, D + 2.8);
  gallery(-2, 40, 9.0 > hi ? hi : 9.2, D + 2.2 > 6 ? 6 : D + 2.2, false);
  //
  const room = (xa, xb, y, d, door, g = 'room') => {
    box(g, xa, xb, y, y + 2.7, wall, wall + d);
    const dx = mix(xa, xb, door);
    box('dark', dx - 0.5, dx + 0.5, y + 0.15, y + 2.2, wall + d - 0.05, wall + d + 0.03);
    box('frame', dx - 0.65, dx - 0.5, y, y + 2.35, wall + d, wall + d + 0.14);
    box('frame', dx + 0.5, dx + 0.65, y, y + 2.35, wall + d, wall + d + 0.14);
    box('frame', dx - 0.5, dx + 0.5, y + 2.2, y + 2.35, wall + d, wall + d + 0.14);
    if (fin) {
      box('leaf', dx - 0.42, dx + 0.42, y + 0.22, y + 2.12, wall + d, wall + d + 0.06);
      box('dark', dx - 0.12, dx + 0.12, y + 1.5, y + 1.85, wall + d + 0.05, wall + d + 0.08);
      box('rail', dx + 0.25, dx + 0.32, y + 1.0, y + 1.4, wall + d + 0.05, wall + d + 0.14);
      for (let x = xa + 1.2; x < xb - 0.5; x += 1.5 + ((x | 0) & 1) * 0.6)
        if (Math.abs(x - dx) > 1) box('stud', x, x + 0.1, y, y + 2.7, wall + d, wall + d + 0.06);
      box('lampw', dx - 0.3, dx + 0.3, y + 2.45, y + 2.55, wall + d, wall + d + 0.12);
    }
  };
  room(xs + 5.6, -9.6, -6, D + 2.2, 0.7);
  room(xs + 0.6, xs + 4.8, 0, D + 1.6, 0.35);
  room(-8.5, -3.2, 6, Math.max(2, D + 0.6), 0.25);
  room(9, 17, -3, D + 1.5, 0.6);
  room(22, 27.5, -3, D + 1.0, 0.4);
  room(31, 39, 3.9, Math.max(2, D + 0.8), 0.2);
  //
  const rx = xs + 6.4;
  const risers = [
    [0, 0.32, 1.6],
    [0.85, 0.22, 1.5],
    [1.5, 0.22, 1.5],
    [2.1, 0.14, 1.3],
  ];
  for (const [o, r, z] of risers) {
    pipe('pipe', [rx + o, lo - 0.5, wall + z], [rx + o, hi + 1, wall + z], r);
    if (fin) for (const y of [-8.4, -3.9, 2.1, 7.6, 11.8]) torus('flange', [rx + o, y + o * 0.2, wall + z], r, 'y');
  }
  for (const y of [-7.2, -2.4, 4.4, 10]) box('frame', rx - 0.6, rx + 2.6, y, y + 0.18, wall, wall + 1.4);
  //
  for (const [y, r, z] of [
    [-1.9, 0.28, 1.8],
    [-2.6, 0.18, 1.6],
    [4.6, 0.25, 1.7],
    [5.2, 0.14, 1.5],
  ]) {
    const zm = wall + z;
    run(
      'pipe',
      [
        [rx + 0.85, y, zm],
        [r1 - 0.5, y, zm],
      ],
      r,
    );
    if (fin) for (let x = rx + 7; x < r1 - 2; x += 11.5) torus('flange', [x + z * 0.8, y, zm], r, 'x');
  }
  for (const x of [-6.3, 8.7, 23.7, 38.7])
    if (x < r1 - 3) {
      run(
        'pipe',
        [
          [x, -1.9, wall + 1.8],
          [x, -1.9, -12.6],
          [x, -2.6, -12.6],
          [x, -5.2, -12.6],
        ],
        0.2,
      );
      if (fin) {
        torus('flange', [x, -1.9, -16], 0.2);
        torus('flange', [x, -3.8, -12.6], 0.2);
        box('equip', x - 0.35, x + 0.35, -2.25, -1.55, -15.2, -14.5);
      }
    }
  // cable trays in one bundle
  for (const [y, w] of [
    [1.0, 1.0],
    [1.5, 0.7],
    [7.9, 1.1],
  ]) {
    box('dark', xs + 0.3, r1 - 0.5, y, y + 0.12, wall + 2.6, wall + 2.6 + w);
    if (fin) for (let x = xs + 2; x < r1; x += 4) box('frame', x, x + 0.1, y - 0.1, y, wall, wall + 2.7 + w);
  }
  //
  const bottles = (x, y, z, n) => {
    for (let i = 0; i < n; i++)
      put(i === 2 ? 'equip' : 'bottle', () =>
        K.latheAt(
          L(x + i * 0.75, y, wall + z),
          UP,
          [
            [0.3, 0],
            [0.32, 0.1],
            [0.32, 1.9],
            [0.24, 2.12],
            [0.08, 2.2],
            [0.08, 2.4],
            [0, 2.4],
          ],
          { n: 14, crease: 1 },
        ),
      );
    box('frame', x - 0.4, x + n * 0.75 - 0.3, y + 1.4, y + 1.5, wall + z + 0.3, wall + z + 0.36);
    if (fin) pipe('pipe', [x, y + 2.45, wall + z], [x + (n - 1) * 0.75 + 1, y + 2.45, wall + z], 0.06);
  };
  bottles(rx + 3.2, 0, 2.4, 5);
  bottles(xs + 2.2, 6, 2.2, 3);
  bottles(18.5, -3, 2.4, 6);
  bottles(41, 3.9, 2.2, 4);
  const skid = (x, y, z, w) => {
    box('frame', x, x + w, y, y + 0.2, wall + z, wall + z + 1.3);
    pipe('equip', [x + 0.3, y + 0.75, wall + z + 0.65], [x + w * 0.55, y + 0.75, wall + z + 0.65], 0.45);
    box('equip', x + w * 0.55, x + w * 0.62, y + 0.2, y + 1.0, wall + z + 0.35, wall + z + 0.95);
    pipe('flange', [x + w * 0.62, y + 0.7, wall + z + 0.65], [x + w * 0.8, y + 0.7, wall + z + 0.65], 0.5);
    run(
      'pipe',
      [
        [x + w * 0.72, y + 1.1, wall + z + 0.65],
        [x + w * 0.72, y + 2.0, wall + z + 0.65],
        [x + w * 0.9, y + 2.3, wall + z + 0.65],
        [x + w + 0.5, y + 2.3, wall + z * 0.5],
      ],
      0.13,
    );
  };
  skid(xs + 1.4, -6, 3.8, 3.2);
  skid(-6.5, 0, 3.6, 3.4);
  skid(4.8, -3, 3.4 > D + 1.9 ? D + 1.8 : 3.4, 3.2);
  //
  for (let i = 0; i < 5; i++) {
    const x = xs + 1.0 + i * 0.85;
    box('cab', x, x + 0.8, -13.4, -10.8 + (i > 3 ? -0.4 : 0), wall + 4, wall + 4.6);
    if (fin) box('dark', x + 0.6, x + 0.65, -12.0, -11.7, wall + 4.6, wall + 4.63);
  }
  //
  const ax = xs - 0.8;
  gallery(ax - 13, ax, -3, 7.2);
  gallery(ax - 24, ax, -9, 7.6, false);
  gallery(ax - 10, ax, 0, 7.0);
  gallery(ax - 20, ax - 6, 3, 6.6);
  room(ax - 9.5, ax - 4.5, 0.0, 5.4, 0.55);
  skid(ax - 16, 3, 5.0, 3.4);
  skid(ax - 13, -9, 5.8, 3.6);
  room(ax - 8.5, ax - 1, -9, 6.2, 0.3);
  //
  run(
    'pipe',
    [
      [ax - 26, 5.5, wall + 4.4],
      [ax - 1.5, 5.5, wall + 4.4],
      [ax - 1.0, 5.5, wall + 1.2],
    ],
    0.25,
  );
  for (const [o, r] of [
    [0, 0.25],
    [0.7, 0.15],
    [1.2, 0.2],
  ]) {
    pipe('pipe', [ax - 21 + o, -12.8, wall + 3], [ax - 21 + o, 14, wall + 3], r);
    if (fin) for (const y of [-7.5, -1, 4.6, 10.3]) torus('flange', [ax - 21 + o, y, wall + 3], r, 'y');
  }
  for (const [o, r] of [
    [-0.5, 0.15],
    [-0.9, 0.12],
  ])
    run(
      'pipe',
      [
        [ax - 25, 5.5 + o, wall + 4.5],
        [ax - 18.5, 5.5 + o, wall + 4.5],
        [ax - 18 + o, 5 + o, wall + 4.5],
        [ax - 18 + o, -12.8, wall + 4.5],
      ],
      r,
    );
  bottles(ax - 11.8, -3, 5.5, 4);
  bottles(ax - 11.4, -3, 4.7, 3);
  skid(ax - 7.5, -3, 5.4, 3);
  room(ax - 4, ax - 0.2, -3, 5.6, 0.5, 'cab');
  const M = {
    plate: ['paint-grey', 'works-plating', { tint: [0.36, 0.32, 0.3], age: 0.4 }],
    plateB: ['paint-grey', 'works-plating-b', { tint: [0.42, 0.38, 0.35], age: 0.45 }],
    stud: ['paint-grey', 'works-stiffeners', { tint: [0.4, 0.36, 0.33], age: 0.35 }],
    frame: ['paint-grey', 'works-frames', { tint: [0.55, 0.49, 0.44], age: 0.35 }],
    grate: ['carbon', 'works-grating', { tint: [1.3, 1.25, 1.2] }],
    rail: ['anodised', 'works-rails', { tint: [0.55, 0.5, 0.42], contact: 0.6, age: 0.4 }],
    room: ['paint-grey', 'works-rooms', { tint: [0.52, 0.48, 0.45], age: 0.35 }],
    cab: ['paint-grey', 'works-cabinets', { tint: [0.62, 0.58, 0.52], age: 0.3 }],
    leaf: ['paint-grey', 'works-doors', { tint: [0.6, 0.55, 0.5], age: 0.4, contact: 0.4 }],
    dark: ['carbon', 'works-trays', { tint: [0.9, 0.9, 0.9] }],
    pipe: ['steel', 'works-pipes', { tint: [0.62, 0.56, 0.5], age: 0.4 }],
    flange: ['steel', 'works-flanges', { tint: [0.8, 0.74, 0.68], age: 0.4 }],
    equip: ['paint-grey', 'works-pumps', { tint: [0.7, 0.62, 0.52], age: 0.4 }],
    bottle: ['paint-grey', 'works-bottles', { tint: [0.78, 0.72, 0.66], age: 0.35 }],
    lampw: ['paint-white', 'works-door-lamps', { role: 'lamp', emit: [2.4, 1.8, 1.2] }],
  };
  for (const [g, fs] of Object.entries(G)) K.use(M[g][0], M[g][1], () => fs.forEach((f) => f()), M[g][2]);
}
