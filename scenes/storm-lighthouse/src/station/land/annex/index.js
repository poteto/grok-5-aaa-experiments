import { G, MAT, clamp, mix, rng, fbm, T, cbox, hexa, rod, lathe, sweep, poly } from './kit.js';
import { S, split, wall, place, courses } from './stone.js';
import { ShaftStones } from './flat.js';
import * as K from './range.js';
import { LAYOUT as L } from '../../../teams/geometry/share.js';

const [TX, TZ] = L.tower.c;
const pol = (a, r) => [TX + Math.cos(a) * r, TZ + Math.sin(a) * r];

const RY = 16.6;
const RANGE = { x: 37.0, z: -17.0, l: 14, d: 7, h: 4.8 };
const COURT = [
  [28.2, -13.8],
  [41.5, -13.8],
  [41.5, -7.6],
  [38.8, -5.6],
  [30.4, -5.6],
  [27.2, -5.6],
  [27.0, -9.5],
];
const STAIR = { a: [24.0, 4.9], b: [28.8, -5.6], y0: 11.8, y1: RY, hw: 1.2 };

const SEAT = [
  [2.43, 14.8],
  [2.7, 17.2],
  [3.2, 17.6],
  [3.75, 16.8],
  [4.3, 15.2],
  [4.6, 10.6],
].map(([a, r]) => pol(a, r));
const SEATY = 17.9;
const SEATP = [pol(2.43, 9), ...SEAT];

function pd(x, z, P) {
  let best = 1e9,
    c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, zi] = P[i],
      [xj, zj] = P[j],
      dx = xi - xj,
      dz = zi - zj;
    if (zi > z !== zj > z && x < (dx * (z - zi)) / dz + xi) c = !c;
    const t = clamp(((x - xj) * dx + (z - zj) * dz) / (dx * dx + dz * dz)),
      d = Math.hypot(x - xj - dx * t, z - zj - dz * t);
    if (d < best) best = d;
  }
  return c ? -best : best;
}
const RP = [
  [24, RANGE.z - 2],
  [RANGE.x - 7, RANGE.z - 2],
  [RANGE.x - 7, RANGE.z - 4],
  [RANGE.x + 7.5, RANGE.z - 4],
  [RANGE.x + 7.5, RANGE.z + 4],
  [RANGE.x - 7, RANGE.z + 4],
  [RANGE.x - 7, RANGE.z + 2],
  [24, RANGE.z + 2],
];
const SL = Math.hypot(STAIR.b[0] - STAIR.a[0], STAIR.b[1] - STAIR.a[1]),
  SU = [(STAIR.b[0] - STAIR.a[0]) / SL, (STAIR.b[1] - STAIR.a[1]) / SL];

function near(P, reach) {
  const n = P.length,
    E = new Float64Array(n * 7);
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = P[i][0],
      zi = P[i][1],
      xj = P[j][0],
      zj = P[j][1],
      dx = xi - xj,
      dz = zi - zj;
    E.set([xi, zi, xj, zj, dx, dz, dx * dx + dz * dz], i * 7);
    x0 = Math.min(x0, xi);
    x1 = Math.max(x1, xi);
    z0 = Math.min(z0, zi);
    z1 = Math.max(z1, zi);
  }
  const m = reach + 0.01,
    far = m * m;
  return (x, z) => {
    if (x < x0 - m || x > x1 + m || z < z0 - m || z > z1 + m) return 1e9;
    let best = 1e9,
      c = false,
      cut = far;
    for (let e = 0; e < E.length; e += 7) {
      const xi = E[e],
        zi = E[e + 1],
        xj = E[e + 2],
        zj = E[e + 3],
        dx = E[e + 4],
        dz = E[e + 5];
      if (zi > z !== zj > z && x < (dx * (z - zi)) / dz + xi) c = !c;
      const t = clamp(((x - xj) * dx + (z - zj) * dz) / E[e + 6]),
        a = x - xj - dx * t,
        b = z - zj - dz * t,
        q = a * a + b * b;
      if (q > cut) continue;
      const d = Math.hypot(a, b);
      if (d < best) {
        best = d;
        cut = Math.min(cut, q * 1.000001 + 1e-12);
      }
    }
    return c ? -best : best;
  };
}
const nearR = near(RP, 2.5),
  nearC = near(COURT, 5),
  nearS = near(SEATP, 7);

export function annexCeil(x, y, z) {
  if (y < 6 || x < -14 || x > 52 || z < -40 || z > 12) return y;
  let c = 99;
  const lim = (d, lv, drop, reach) => {
    if (d < reach) c = Math.min(c, d < 0.5 ? lv - 0.5 : lv - drop + (d - 0.5) * (d < reach * 0.5 ? 0.35 : 1.2));
  };
  lim(nearR(x, z), RY, 0.6, 2.5);
  lim(nearC(x, z), RY, 1.8, 5);
  lim(nearS(x, z), SEATY, 3.0, 7);
  const dx = x - STAIR.a[0],
    dz = z - STAIR.a[1],
    s = dx * SU[0] + dz * SU[1],
    t = Math.abs(dx * SU[1] - dz * SU[0]);
  if (s > -0.5 && s < SL + 0.5) lim(t - STAIR.hw - 0.5, mix(STAIR.y0, STAIR.y1, clamp(s / SL)), 1.2, 3);
  return y > c ? c + (y - c) * 0.12 : y;
}

function prism(g, Q, y0, y1, ch = 0.03) {
  const Y = (v, i) => (typeof v === 'number' ? v : v[i]),
    o = [0, 1, 3, 2],
    P = [];
  for (let k = 0; k < 8; k++) {
    const i = o[(k & 1) + ((k >> 2) & 1) * 2];
    P.push([Q[i][0], Y(k & 2 ? y1 : y0, i), Q[i][1]]);
  }
  hexa(g, P, ch, 4);
}
const l2 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)];

function retaining(B, R, a, b, top, o = {}) {
  const hf = K.fams(B),
    dx = b[0] - a[0],
    dz = b[1] - a[1],
    len = Math.hypot(dx, dz),
    nx = -dz / len,
    nz = dx / len,
    bat = o.bat ?? 0.12;
  let lo = top - 2.5;
  for (let i = 0; i <= 8; i++)
    for (const d of [1, 2.5])
      lo = Math.min(lo, B.ground(a[0] + (dx * i) / 8 + nx * d, a[1] + (dz * i) / 8 + nz * d) - 1.2);
  lo = Math.max(lo, top - 11);
  const M = K.face(a[0], top, a[1], nx, nz);
  K.batterWall(B, R, o.fam ?? hf.rock, M, len, lo - top, -0.3, (y) => Math.max(0, -y) * bat, {
    ch: 0.75,
    avg: 1.8,
    gl: o.gl ?? 0.6,
    gr: o.gr ?? 0.6,
    dmg: (x, y) => clamp((fbm(a[0] * 0.3 + x * 0.25, y * 0.3, a[1], 2) - 0.5) * 2.5, 0, 0.6),
  });
  K.band(
    B,
    R,
    M,
    len,
    -0.28,
    [
      [-0.6, -0.08],
      [0.1, -0.08],
      [0.18, 0],
      [0.18, 0.2],
      [0.1, 0.28],
      [-0.6, 0.28],
    ],
    0.1,
    1.9,
  );
  return { M, len };
}
function parapet(B, R, a, b, y, h = 0.9, th = 0.7) {
  const hf = K.fams(B),
    dx = b[0] - a[0],
    dz = b[1] - a[1],
    len = Math.hypot(dx, dz),
    nx = -dz / len,
    nz = dx / len;
  const A = K.face(a[0], y, a[1], nx, nz),
    C = K.face(b[0] - nx * th, y, b[1] - nz * th, -nx, -nz),
    cs = courses(R, h - 0.28, 0.4, 0.1);
  wall(B, hf.ash, R, A, len, h, [], { cs, dmg: () => 0.12, avg: 1.5 });
  wall(B, hf.ash, R, C, len, h, [], { cs, dmg: () => 0.05, avg: 1.5 });
  B.g.at(A, (g) => {
    g.set(MAT.GRANITE, { ao: 0.85 });
    cbox(g, 0.03, -0.2, -th + 0.08, len - 0.03, h - 0.2, -0.08, 0);
    g.set(MAT.GRANITE, { seed: R() });
    cbox(g, 0, -0.1, -th, 0.1, h - 0.25, 0, 0);
    cbox(g, len - 0.1, -0.1, -th, len, h - 0.25, 0, 0);
  });
  let x = 0;
  for (const w of split(R, len, 1.5, 0.25)) {
    place(B.bins, hf.cope, R, A, x + w / 2, h - 0.28, w, 0.3, R() * 0.5, {
      z: 0.08,
      sz: th + 0.16,
      jit: 0.008,
      tilt: 0,
    });
    x += w;
  }
}
function flags(B, R, x0, z0, x1, z1, y, P) {
  const g = B.g;
  g.set(MAT.GRANITE, { seed: 0.4, ao: 0.8, cavity: 0.3 });
  poly(
    g,
    P.map((p) => [p[0], y - 0.08, p[1]]),
    [0, 1, 0],
  );
  for (let z = z0; z < z1; z += 1.05)
    for (let x = x0, w; x < x1; x += w) {
      w = 1.1 + R() * 0.9;
      const cx = x + w / 2,
        cz = z + 0.52;
      if (pd(cx, cz, P) > 0.0 && pd(cx, cz, P) > 0.2) continue;
      if (
        [
          [x, z],
          [x + w, z],
          [x, z + 1],
          [x + w, z + 1],
        ].some((q) => pd(q[0], q[1], P) > -0.05)
      )
        continue;
      const t = 1.0 + R() * 0.22;
      g.set(MAT.DRESSED, { seed: R(), wear: 0.5, tint: [t, t, t] });
      cbox(g, x + 0.015, y - 0.2, z + 0.015, x + w - 0.015, y + R() * 0.01, z + 1.035, 0.02, 4);
    }
}
function rail(B, pts, h = 1.0) {
  const i0 = B.iron.ni;
  rail__inv(B, pts, h);
  globalThis.INVLOD?.note('invLanternFit', {
    key: 'rail',
    geo: B.iron,
    i0,
    i1: B.iron.ni,
    args: [pts.map((p) => [...p]), h],
  });
}
function rail__inv(B, pts, h = 1.0) {
  const g = B.iron;
  g.set(MAT.IRON, { wear: 0.6, tint: [1.15, 1.08, 1.0] });
  for (const k of [0.55, 1])
    sweep(
      g,
      pts.map((p) => [p[0], p[1] + h * k, p[2]]),
      0.045,
      { seg: 6 },
    );
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i],
      b = pts[i + 1],
      n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 2.2));
    for (let k = i ? 1 : 0; k <= n; k++) {
      const p = [0, 1, 2].map((j) => mix(a[j], b[j], k / n));
      rod(g, [p[0], p[1] - 0.3, p[2]], [p[0], p[1] + h, p[2]], 0.06, 0.05, 6, true);
    }
  }
}

export function buildAnnex(W, { lod = 0.4, ground }) {
  S.lod = clamp(lod * 0.5, 0.2, 1);
  const t0 = W.tris,
    m0 = W.meshes.length,
    R = rng(1871),
    st = new ShaftStones();
  const bins = {
    blocks: 0,
    add(p, M, seed, wear) {
      st.add(p, M, seed, wear, { box: !/cope/.test(p.flags.name) });
    },
  };
  const B = { W, bins, g: new G(150000), iron: new G(20000), ground };
  const hf = K.fams(B),
    g = B.g;
  const { x, z, l, d, h } = RANGE,
    M = T(x, RY, z);
  const SD = K.body(
    B,
    R,
    M,
    l,
    d,
    h,
    {
      s: [
        K.DOOR(3.0, { lit: true, y: 0.3, H: 4.0, h: 3.1, W: 2.7, w: 1.6 }),
        K.WIN(7.2, 'lit', { y: 1.7, H: 2.6, h: 1.8, W: 2.1, w: 1.1, power: 0.8 }),
        K.WIN(11.0, 'lit', { y: 1.7, H: 2.6, h: 1.8, W: 2.1, w: 1.1, power: 0.7 }),
      ],
      n: [K.SLIT(4.6, 'shutter'), K.SLIT(10.4, 'lit')],
      e: [K.WIN(3.5, 'lit', { y: 1.7, H: 2.6, h: 1.8, W: 2.1, w: 1.1 })],
      w: [],
    },
    { tal: 1.3, s: { foot: false }, w: { quoins: false } },
  );
  K.roof(B, R, M, SD, l, d, h, K.pitch(d, 2.3), { fam: hf.slate, row: 0.7, inset: 0.6, lip: 0.35, over: 0.1 });
  K.buttress(B, R, SD.n[0], 2.0, 4.0, 1.3);
  K.buttress(B, R, SD.n[0], 7.5, 4.0, 1.3);
  K.buttress(B, R, SD.n[0], 12.6, 4.0, 1.2);
  K.stack(B, R, T(x + 6.0, RY, z), 1.5, 2.2, h + 3.9, { cowl: true, batter: 0.04 });
  K.passage(B, R, [x - l / 2 + 0.4, RY, z + 0.4], [24.5, 18.2, -15.6], 3.6, { bays: 2, lit: -1, h: 3.3 });
  const C = COURT.slice().reverse();
  flags(B, R, 26.8, -13.6, 42, -5, RY, COURT);
  for (let i = 0; i < C.length - 1; i++) retaining(B, R, C[i], C[i + 1], RY);
  for (let i = 0; i < C.length - 1; i++) if (i !== 1) parapet(B, R, C[i], C[i + 1], RY, 1.0);
  for (const p of [C[1], C[2], C[4]]) {
    const q = l2(p, [34, -10], 0.06);
    g.set(MAT.GRANITE, { seed: R() });
    const Q = [
      [-0.5, -0.5],
      [0.5, -0.5],
      [0.5, 0.5],
      [-0.5, 0.5],
    ].map(([u, v]) => [q[0] + u, q[1] + v]);
    cbox(g, q[0] - 0.48, RY - 0.3, q[1] - 0.48, q[0] + 0.48, RY + 1.3, q[1] + 0.48, 0.05);
    K.setStone(g, R);
    cbox(g, Q[0][0] - 0.08, RY + 1.3, Q[0][1] - 0.08, Q[2][0] + 0.08, RY + 1.55, Q[2][1] + 0.08, 0.05);
  }
  {
    const { a, y0, y1, hw } = STAIR,
      N = [-SU[1], SU[0]],
      at = (s, t) => [a[0] + SU[0] * s + N[0] * t, a[1] + SU[1] * s + N[1] * t];
    const n = Math.round((y1 - y0) / 0.28),
      r = (y1 - y0) / n,
      go = (SL + 0.6) / n;
    for (let k = 0; k < n; k++) {
      const s0 = -0.4 + k * go,
        s1 = s0 + go + 0.03,
        y = y0 + (k + 1) * r;
      const c = (R() - 0.5) * hw;
      for (const [u, v] of [
        [-hw, c],
        [c, hw],
      ]) {
        const t = 1.15 + R() * 0.15;
        g.set(MAT.DRESSED, { seed: R(), wear: 0.8, tint: [t, t, t] });
        prism(g, [at(s0, u), at(s0, v), at(s1, v), at(s1, u)], y - 0.07, y, 0.02);
        g.set(MAT.GRANITE, { seed: R(), wear: 0.3, cavity: 0.2, ao: 0.7, tint: [0.7, 0.7, 0.7] });
        prism(g, [at(s0 + 0.05, u), at(s0 + 0.05, v), at(s1, v), at(s1, u)], y - r - 0.4, y - 0.06, 0);
      }
    }
    for (let k = 0; k < n; k += 2) {
      const s0 = -0.4 + k * go,
        s1 = -0.4 + Math.min(n, k + 2) * go,
        y = y0 + Math.min(n, k + 2) * r;
      for (const sg of [-1, 1]) {
        K.setStone(g, R, MAT.GRANITE, 0.4);
        prism(
          g,
          [at(s0, sg * hw), at(s0, sg * (hw + 0.5)), at(s1, sg * (hw + 0.5)), at(s1, sg * hw)],
          y - 1.3,
          y + 0.25,
          0.04,
        );
      }
    }
    g.set(MAT.GRANITE, { ao: 0.9, seed: 0.3 });
    for (let k = 0; k < 6; k++) {
      const s0 = (k / 6) * SL,
        s1 = ((k + 1) / 6) * SL,
        y = mix(y0, y1, k / 6) - 0.1;
      prism(g, [at(s0, -hw - 0.35), at(s0, hw + 0.35), at(s1, hw + 0.35), at(s1, -hw - 0.35)], y - 9, y, 0);
    }
    for (const sg of [-1, 1])
      for (let k = 0; k < 4; k++) {
        const s0 = (k / 4) * SL,
          s1 = ((k + 1) / 4) * SL,
          top = mix(y0, y1, k / 4) - 0.5,
          e = sg * (hw + 0.48);
        const p = at(sg > 0 ? s0 : s1, e),
          q = at(sg > 0 ? s1 : s0, e),
          ox = N[0] * sg,
          oz = N[1] * sg;
        const mid = at((s0 + s1) / 2, e + sg * 1.5),
          lo = clamp(ground(...mid) - 1.2, top - 8, top - 2);
        K.batterWall(B, R, hf.rock, K.face(p[0], top, p[1], ox, oz), SL / 4, lo - top, 0, (y) => -y * 0.08, {
          ch: 0.7,
          avg: 1.5,
          gl: 0,
          gr: 0,
          dmg: () => 0.2,
        });
      }
    const rp = [-0.3, SL].map((s) => {
      const q = at(s, hw + 0.25);
      return [q[0], mix(y0, y1, clamp(s / SL)) + 0.35, q[1]];
    });
    rail(B, rp, 0.9);
  }
  {
    const P = [
      [24, -14],
      [28.4, -14],
      [27.3, -9],
      [25.5, -9.5],
    ];
    flags(B, R, 24, -14, 29, -9, RY - 0.02, P);
    retaining(B, R, [25, -9.6], [27.1, -9.45], RY - 0.02);
  }
  flags(B, R, -3, -31, 16, -4, SEATY, SEATP);
  for (let i = 0; i < SEAT.length - 1; i++) {
    const p = SEAT[i + 1],
      q = SEAT[i];
    retaining(B, R, p, q, SEATY, { bat: 0.14, fam: hf.rock });
    if (i < SEAT.length - 2) parapet(B, R, p, q, SEATY, 0.75, 0.75);
  }
  {
    const at = (X, Z) => {
      const y = ground(X, Z);
      return [X, y > 5.5 && y < 8 ? y : 6.5, Z];
    };
    const gi = B.iron,
      [cx, cy, cz] = at(-1.5, 15.5);
    g.set(MAT.GRANITE, { seed: 0.6 });
    lathe(
      g,
      [
        [1.1, cy - 0.5],
        [1.1, cy + 0.12],
        [1.0, cy + 0.2],
        [0, cy + 0.2],
      ],
      16,
      { x: cx, z: cz },
    );
    gi.set(MAT.IRON, { wear: 0.6, tint: [1.15, 1.05, 1] });
    globalThis.INVLOD?.note('invLanternMark', { key: 'capstan', geo: gi, i: gi.ni, at: [cx, cy, cz] });
    lathe(
      gi,
      [
        [0.7, cy + 0.2],
        [0.7, cy + 0.35],
        [0.5, cy + 0.45],
        [0.42, cy + 0.9],
        [0.5, cy + 1.3],
        [0.65, cy + 1.35],
        [0.65, cy + 1.6],
        [0.3, cy + 1.7],
        [0, cy + 1.72],
      ],
      14,
      { x: cx, z: cz },
    );
    for (const p of [
      [9.5, 19.8],
      [2.5, 19.8],
    ]) {
      const [bx, by, bz] = at(...p);
      lathe(
        gi,
        [
          [0.3, by - 0.2],
          [0.3, by + 0.08],
          [0.2, by + 0.16],
          [0.19, by + 0.55],
          [0.28, by + 0.62],
          [0.28, by + 0.72],
          [0, by + 0.78],
        ],
        10,
        { x: bx, z: bz },
      );
    }
    if (L.mole)
      for (const s of [12, 27, 39]) {
        const [mx, mz] = L.mole.spine[0],
          [dx, dz] = L.mole.dir,
          [sx, sz] = L.mole.sea,
          o = -(L.mole.halfWidth - 1.0);
        const X = mx + dx * s + sx * o,
          Z = mz + dz * s + sz * o,
          y = ground(X, Z);
        if (y < 5.5 || y > 8) continue;
        lathe(
          gi,
          [
            [0.3, y - 0.2],
            [0.3, y + 0.08],
            [0.2, y + 0.16],
            [0.19, y + 0.55],
            [0.28, y + 0.62],
            [0.28, y + 0.72],
            [0, y + 0.78],
          ],
          10,
          { x: X, z: Z },
        );
      }
  }
  st.flush(W);
  W.add(g, { name: 'annex-shell' });
  W.add(B.iron, { name: 'annex-iron', noHeight: true });
  W.info.annex = { tris: W.tris - t0, draws: W.meshes.length - m0, blocks: bins.blocks };
}
