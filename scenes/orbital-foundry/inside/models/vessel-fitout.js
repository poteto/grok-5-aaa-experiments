//
import { mix, madd, norm, AX, RECT } from './vessel-kit.js';

export function buildFitout(K, H) {
  const { b, lod, X } = K,
    { surf, nrm, tng, A, E, NB, ry, rz, iBay1, slab, open, inset } = H;
  const F = (x, c, d = 0) => ({ p: surf(x, A(c), d), n: nrm(A(c)), t: tng(A(c)) });
  const reveals = [];
  const gallery = (c, xa, xb, rows = 2) => {
    const cw = ((A(c + 0.5) - A(c - 0.5)) / (Math.PI * 2)) * H.per;
    {
      let x = -(xb - xa) / 2 + 1;
      for (let g = Math.round(c); ; g++) {
        const m = [8, 5, 11, 6][g % 4],
          w = m * 1.3;
        if (x + w > (xb - xa) / 2) break;
        const xm = (xa + xb) / 2 + x + w / 2;
        for (let r = 0; r < rows; r++) {
          const cc = c + ((r - (rows - 1) / 2) * 3) / cw,
            f = F(xm, cc);
          reveals.push([cc - 0.5 / cw, cc + 0.5 / cw, xm - w / 2 - 0.3, xm + w / 2 + 0.3]);
          K.windows(madd(f.p, f.n, 0.13), AX, f.t, f.n, m, 1, 1.3, 3, 0.35);
        }
        x += w + [3, 7, 2.5][g % 3];
      }
    }
  };
  for (const c of [1.5, 13.8, 17.3, 4.4]) gallery(c, E[iBay1] + 4, E[NB] - 3);
  for (const c of [10.5, 13.4]) gallery(c, E[2], E[iBay1] - 4); //
  gallery(6.4, mix(E[1], E[iBay1], 0.6), E[iBay1] - 4, 2);
  gallery(0.9, mix(E[open[1][1]], E[iBay1], 0.45), E[iBay1] - 2, 1);
  gallery(2.5, E[0] + 2, E[1] - 2, 1);
  K.use('paint-grey', 'gallery-reveals', () => reveals.forEach((q) => slab(...q, lod ? 0.25 : 0.12, -0.2, 1)), {
    tint: [0.45, 0.45, 0.47],
    keep: true,
  });
  //
  const dx0 = E[iBay1] + 3,
    dx1 = E[NB] + 2,
    hw = rz * 0.3,
    yb = ry - 4;
  const SEC = [
    [1, 0],
    [0.9, 0.6],
    [0.6, 1],
    [-0.6, 1],
    [-0.9, 0.6],
    [-1, 0],
  ];
  const tier = (xa, xb, y, w, h) =>
    b.loft(
      [
        [xa, 0.7, 0.4],
        [xa + 5, 1, 1],
        [xb - 7, 1, 1],
        [xb, 0.75, 0.45],
      ].map(([x, a, c]) => SEC.map(([u, v]) => [x, y + v * h * c, u * w * a])),
      { crease: 0.3 },
    );
  K.use('paint-white', 'dorsal-deck', () => {
    tier(dx0, dx1, yb, hw, X(10));
    tier(dx0 + 9, dx1 - 8, yb + X(9), hw * 0.55, X(6));
  });
  if (lod < 2) {
    const Bt = K.batch(),
      top = yb + X(15);
    for (let i = 0; i < 7; i++)
      for (const s of [-1, 1]) {
        const xa = mix(dx0 + 14.5, dx1 - 15, i / 7),
          xb = mix(dx0 + 14.5, dx1 - 15, (i + 1) / 7);
        if (xb - xa < 0.6) continue;
        Bt.put((i + (s > 0)) % 3 === 0 ? 1 : 0, () =>
          K.box([(xa + xb) / 2, top, s * hw * 0.16], (xb - xa) / 2 - 0.15, 0.14, hw * 0.15),
        );
      }
    Bt.put(2, () => K.box([mix(dx0, dx1, 0.4), top + 0.7, hw * 0.12], 1.5, 0.7, 1.1));
    Bt.flush([
      ['paint-white', 'dorsal-covers', { tint: [0.9, 0.9, 0.9] }],
      ['mli-cloth', 'dorsal-covers-b', { tint: [0.8, 0.8, 0.8] }],
      ['mli-gold', 'dorsal-unit', { tint: [0.8, 0.76, 0.72] }],
    ]);
  }
  b.colBox([(dx0 + dx1) / 2, yb + X(6), 0], [dx1 - dx0 - 8, X(10), hw * 1.6]);
  if (lod < 2)
    K.use('paint-grey', 'dorsal-ribs', () => {
      for (const x of [dx0 + 11, dx1 - 13])
        K.sweep(
          SEC.map(([u, v]) => [x, yb + v * X(10), u * hw]),
          0.3,
          0.15,
          (p) => [0, p[1] - yb + 6, p[2]],
          RECT,
        );
    });
  if (lod < 2)
    for (const s of [-1, 1])
      for (let x = dx0 + 9.5; x < dx1 - 10; x += 5) {
        const n = norm([0, 0.4 * hw, s * 0.4 * X(10)]),
          p = [x, yb + X(8), s * hw * 0.75];
        K.windows(p, AX, [0, n[2] * s, -n[1] * s], n, 4, 2, 1.05, 2.6, 0.3);
      }
  //
  if (lod < 2)
    for (const [c, i] of [
      [8.4, 5],
      [8.4, 6],
      [9.5, 6],
      [9.5, 10],
    ]) {
      const f = F((E[i] + E[i + 1]) / 2 + (c > 9 ? 3 : -2), c),
        hl = (E[i + 1] - E[i]) * (0.18 + 0.05 * (i % 3));
      K.use('paint-grey', 'service-cover', () => K.obox(madd(f.p, f.n, 0.2), AX, f.n, hl, 0.4, 1.5));
      if (!lod)
        K.use('anodised', 'service-louvers', () => {
          for (let s = -hl + 0.8; s < hl - 0.5; s += 1.0)
            K.obox(madd(madd(f.p, f.n, 0.65), AX, s), AX, f.n, 0.18, 0.1, 1.2);
        });
    }
  for (const c of [2.5, 14.2]) {
    const i = iBay1 + 1,
      f = F((E[i] + E[i + 1]) / 2, c);
    K.use('paint-grey', 'airlock-doubler', () => slab(c - 0.3, c + 0.3, f.p[0] - 4, f.p[0] + 4, 0.6, -0.1, 3));
    K.use(
      'anodised',
      'airlock-frame',
      () =>
        K.latheAt(
          madd(f.p, f.n, 0.5),
          f.n,
          [
            [2.6, -0.5],
            [2.6, 0.5],
            [2.2, 0.8],
            [0, 0.8],
          ],
          { n: 24 },
        ),
      { contact: 0.6 },
    );
    if (!lod) {
      b.on(madd(f.p, f.n, 1.3), f.n, () => b.hatch(), f.t);
      K.use(
        'anodised-gold',
        'eva-rails',
        () => {
          for (const s of [-1, 1]) {
            const o = madd(f.p, f.t, s * 3.1),
              r0 = (x, d) => madd(madd(o, AX, x), f.n, d);
            K.rod(r0(-3, 0.35), r0(3, 0.35), 0.05, K.C6);
            for (const e of [-3, 0, 3]) K.rod(r0(e, 0), r0(e, 0.35), 0.05, K.C6);
          }
        },
        { contact: 1 },
      );
    }
  }
  //
  if (lod < 2) {
    for (const [c, i] of [
      [16.4, iBay1 - 1],
      [14.3, 4],
      [14.3, 5],
    ]) {
      if (i >= NB) continue;
      const f = F((E[i] + E[i + 1]) / 2, c);
      K.use('anodised', 'access-seam', () => slab(c - 0.16, c + 0.16, f.p[0] - 2.3, f.p[0] + 2.3, 0.34, -0.1, 2));
      K.use(
        'paint-grey',
        'access-panel',
        () => {
          for (const o of [-1.05, 1.05]) K.obox(madd(madd(f.p, f.n, 0.42), AX, o), AX, f.n, 0.95, 0.12, 1.5, K.CH);
        },
        { contact: 0.4 },
      );
    }
    for (const [c, i] of [
      [16.5, open[16][1] + 1],
      [5.75, 2],
    ]) {
      const f = F((E[i] + E[i + 1]) / 2, c);
      K.use('paint-grey', 'hatch-doubler', () => K.obox(madd(f.p, f.n, 0.2), AX, f.n, 2.2, 0.35, 1.6, K.CH));
      b.on(madd(f.p, f.n, 0.55), f.n, () => b.hatch(1.4, 2.4), AX);
    }
  }
  //
  if (lod < 2)
    K.use('paint-grey', 'vent-groups', () => {
      for (const [c, f, m] of [
        [0.45, 0.83, 6],
        [5.5, 0.72, 5],
        [1.7, 0.9, 4],
        [15.4, 0.55, 7],
        [6.3, 0.3, 5],
        [12.6, 0.6, 6],
      ]) {
        const xa = mix(E[1], E[NB], f),
          i = E.findIndex((e, j) => e <= xa && E[j + 1] > xa);
        if (i < 0 || !H.skin(i, Math.floor(c))) continue;
        for (let q = 0; q < m; q++) slab(c - 0.03, c + 0.03, xa + q * 1.5, xa + q * 1.5 + 0.9, 0.1, -0.2, 1);
      }
    });
  //
  {
    const P = (x, y, z) => [x, -ry - y, z];
    const w = rz * 0.3,
      h = ry * 0.18;
    const st = [
      [E[0], 0.6, 0.2],
      [E[1] + 4, 1, 1],
      [E[iBay1], 1, 1],
      [E[NB], 0.6, 0.1],
    ];
    b.mat('paint-white', { name: 'keel-fairing', age: 0.25 });
    b.loft(
      st.map(([x, a, c]) =>
        [
          [-1, -0.5],
          [1, -0.5],
          [1, 0.6 * c],
          [0.7, c],
          [-0.7, c],
          [-1, 0.6 * c],
        ].map(([z, y]) => P(x, y * h, z * w * a)),
      ),
      { crease: 0.3 },
    );
    if (lod < 2)
      K.use('paint-grey', 'keel-hatches', () => {
        for (const [i, l, s] of [
          [3, 2, 1],
          [7, 1, -1],
          [8, 2, 1],
          [10, 1, -1],
        ]) {
          if (i + l > iBay1) continue;
          K.box(P((E[i] + E[i + l]) / 2, h + 0.05, s * w * 0.34), (E[i + l] - E[i]) / 2 - 1.5, 0.2, w * 0.26, true);
        }
      });
    b.colBox(P((E[1] + E[iBay1]) / 2, h * 0.4, 0), [E[iBay1] - E[1], h, w * 1.8]);
  }
  //
  if (lod < 2) {
    const dp = -(inset + 3.5),
      rack = [
        [6.4, 0.4],
        [6.52, 0.3],
        [13.6, 0.4],
      ];
    K.use('steel', 'bay-piping', () => {
      for (const [c, r] of rack) K.rod(surf(E[1], A(c), dp), surf(E[iBay1], A(c), dp), r, K.C8);
    });
    K.use('anodised', 'pipe-hangers', () => {
      for (let i = 2; i < iBay1; i++)
        for (const c of [6.46, 13.6]) K.beam(surf(E[i], A(c), dp - 0.9), surf(E[i], A(c), -2.5), 0.15, 0.3, AX, RECT);
    });
  }
}

//
export function buildBayFitout(K, B) {
  const { lod } = K,
    { L, lb, xAft, r0, r1, RE, hy, hz, DEEP, yTop, stations, iRow, ceil, recess = 0 } = B;
  const deck = -13.2,
    st = (i) => stations[Math.min(i, stations.length - 1)];
  if (lod < 2) {
    //
    const p0 = st(Math.max(0, iRow - 4)) + 2;
    K.use(
      'paint-grey',
      'accumulator-bank',
      () => {
        for (let i = 0; i < 5; i++) {
          const z = -11.5 - i * 1.15;
          K.rod(L(p0, deck + 0.9, z), L(p0 + 7, deck + 0.9, z), 0.5, K.C8);
        }
      },
      { tint: [0.7, 0.68, 0.66] },
    );
    K.use('steel', 'service-trays', () => {
      for (const f of [1.5, 5.5]) lb(p0 + f, p0 + f + 0.3, deck, deck + 1.6, -16.8, -10.8);
      lb(p0 + 7, r0, deck + 0.2, deck + 0.6, -13.6, -12.4);
      lb(-8, r1, -11.8, -11.5, -10.5, -9.3);
      lb(xAft, p0, deck + 0.1, deck + 0.4, -12, -11.2);
      for (const x of [12, 41]) if (x < RE) lb(x - 1, x + 1, -12.8, -11.2, -6, -2.5);
    });
  }
  //
  const gy = hy + 1.6;
  K.use(
    'steel',
    'gallery-runway',
    () => {
      K.beam(L(-5, 8.2, -5), L(r1, 8.2, -5), 0.3, 0.45, [0, 1, 0], K.I);
      for (let x = -4; x < RE; x += lod > 1 ? 15 : 7.5)
        K.beam(L(x, 9.0, -10.2), L(x, 9.0, hz - 0.5), 0.18, 0.3, [0, 1, 0], K.T);
    },
    { keep: true },
  );
  const depthZ = Math.min(hz - 6, ceil(gy + 5) - 4);
  const top = Math.min(gy + 3.2, yTop - 1);
  if (top - gy > 1.5 && depthZ > DEEP + 4) {
    K.use(
      'carbon',
      'gallery-floor',
      () => {
        lb(10, Math.min(r1, 38), gy, gy + 0.2, DEEP - recess - 0.3, depthZ);
      },
      { tint: [1.4, 1.4, 1.4] },
    );
    K.use(
      'paint-grey',
      'gallery-plant',
      () => {
        for (let j = 0; j < 4; j++)
          K.rod(L(13 + j * 2.2, gy, DEEP + 2.2), L(13 + j * 2.2, top, DEEP + 2.2), 0.85, K.C8);
        for (const [x, w, h] of [
          [24, 2.2, 1],
          [29, 1.4, 0.7],
          [33.5, 1.5, 0.85],
        ])
          K.box(L(x, gy + ((top - gy) * h) / 2, DEEP + 1.8), w, ((top - gy) * h) / 2, 1.3);
      },
      { tint: [0.75, 0.75, 0.75] },
    );
  }
  if (lod < 2) {
    K.use('steel', 'gallery-lines', () => {
      for (const [dz, r] of [
        [-1.8, 0.3],
        [-2.6, 0.22],
      ])
        K.rod(L(-5, hy + 0.5, hz + dz), L(r1, hy + 0.5, hz + dz), r, K.C6);
    });
    K.use('paint-grey', 'row-hoist', () => lb(-2, 1, 7.3, 7.8, -6.2, -3.8), { tint: [0.8, 0.8, 0.8] });
  }
}

//
//
export function buildBayInterior(K, B) {
  const { lod } = K,
    { L, lb, wall, front, yTop, yBot, st } = B;
  const D = front - wall - 3,
    n = st.length - 1,
    Z = (f) => wall + f * D,
    top = Math.min(yTop - 0.5, 22);
  const box = (x0, x1, y0, y1, f0, f1) => lb(x0, x1, y0, y1, Z(f0), Z(f1));
  const LEN = st[n] - st[0];
  //
  const decks = [
    [-9, 0.55, 1, 0.75],
    [-6, 0.3, 0.62, 0.55],
    [-6, 0.7, 1, 0.8],
    [-3, 0.62, 0.82, 0.6],
    [0, 0.45, 0.8, 0.5],
    [0, 0.84, 1, 0.7],
    [3, 0.66, 1, 0.62],
    [6, 0.72, 0.95, 0.45],
    [9, 0.5, 1, 0.5],
    [12, 0.8, 1, 0.4],
  ].map(([y, a, c, f]) => [y, st[0] + a * LEN, st[n] - (1 - c) * LEN, f]);
  const T1 = { tint: [0.5, 0.45, 0.42], age: 0.2 },
    T2 = { tint: [0.4, 0.37, 0.35], age: 0.2 };
  K.use(
    'paint-grey',
    'outfit-decks',
    () => {
      decks.forEach(([y, a, c, f], i) => {
        if (lod === 2 && i % 2) return;
        box(a, c, y - 0.18, y, 0, f);
        if (!lod) box(a, c, y - 0.5, y - 0.18, f - 0.03, f);
      });
    },
    T1,
  );
  K.use(
    'paint-grey',
    'outfit-rooms',
    () => {
      decks.forEach(([y, a, c, f], i) => {
        const w = c - a,
          u = [0.1, 0.45, 0.2, 0.55, 0.05, 0.3][i % 6],
          len = Math.min(w * 0.4, 5 + ((i * 3) % 7));
        if (i % 3 === 1 || i === 5 || lod === 2) return;
        box(a + u * w, a + u * w + len, y, y + 2.82, 0, f * 0.62);
        if (!lod)
          for (const q of [0.08 + (i % 4) * 0.1, 0.5, 0.93]) {
            const x = a + q * w;
            box(x, x + 0.16, y, y + 2.82, f - 0.06, f - 0.035);
          }
      });
      //
      box(st[n] - 3.2, st[n] - 0.4, 6, top - 3, 0, 0.3);
    },
    T2,
  );
  //
  const a1 = st[Math.min(1, n - 1)],
    a2 = st[Math.min(2, n - 1)];
  K.use(
    'paint-grey',
    'outfit-stores',
    () => {
      for (let i = 0; i < (lod ? 4 : 6); i++)
        K.rod(
          L(a2 + 2.5 + i * 1.5, -9, Z(0.3 + (i % 2) * 0.12)),
          L(a2 + 2.5 + i * 1.5, -2 - (i % 3) * 0.4, Z(0.3 + (i % 2) * 0.12)),
          0.65,
          K.C8,
        );
      K.rod(L(a1 + 3, 4, Z(0.32)), L(a1 + 21, 4, Z(0.32)), 2.2, K.C12);
    },
    T1,
  );
  if (lod < 2)
    K.use(
      'steel',
      'outfit-services',
      () => {
        for (const [y, r] of [
          [-11.4, 0.4],
          [-10.6, 0.25],
          [15, 0.35],
          [15.8, 0.25],
        ])
          K.rod(L(st[0], y, Z(0.12)), L(st[n], y, Z(0.12)), r, K.C6);
        for (const x of [a1 + 6, a1 + 18]) box(x - 0.25, x + 0.25, 1.5, 6.5, 0, 0.32);
        for (const y of [-8, -4]) box(a2 + 1.5, a2 + 11, y, y + 0.3, 0, 0.5);
        //
        for (let x = st[0] + 3, i = 0; x < st[n] - 22; x += [4.5, 6, 3.6][i++ % 3])
          if (!lod) box(x, x + 0.2, yBot, top, 0, 0.05);
        for (const y of [-9, 3, 18]) box(st[0], st[n], y - 0.15, y + 0.15, 0, 0.04);
      },
      { tint: [0.65, 0.6, 0.56] },
    );
}
