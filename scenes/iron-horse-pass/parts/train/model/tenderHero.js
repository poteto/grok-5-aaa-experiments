import { MAT } from './mats.js';
import { xfT, xfRX, xfRY, xfRZ, xfMul, lerp, norm, cross, sub, dot } from './geo.js';
import { K, TANK as T } from '../hero/locoMap.js';
import { set, paint, iron, steel, brass, head, nut, rng, run } from './locoKit.js';
import { knock } from './tenderWear.js';
const X = (s) => -s;
const plate = (g, k = K.tank) => set(g, MAT.PLATE, 0, k, 0.1);
export function swell(s, y, sd) {
  let i = 0;
  while (i < T.seams.length - 2 && s > T.seams[i + 1]) i++;
  const u = Math.min(1, Math.max(0, (s - T.seams[i]) / (T.seams[i + 1] - T.seams[i])));
  const lo = y < T.lap,
    v = lo ? (y - T.y0) / (T.lap - T.y0) : (y - T.lap) / (T.y1 - T.lap);
  return (
    (i === 2 && !lo ? 0 : 0.012) *
    Math.sin(Math.PI * u) *
    Math.sin(Math.PI * Math.min(1, Math.max(0, v))) *
    (0.6 + 0.4 * Math.sin(i * 2.3 + sd + (lo ? 1 : 0)))
  );
}
export function tankSides(g) {
  const w = T.w;
  for (const sd of [1, -1]) {
    for (let i = 0; i < T.seams.length - 1; i++) {
      const a = i ? T.seams[i] : T.s0 + 0.12,
        b = i === T.seams.length - 2 ? T.s1 - 0.12 : T.seams[i + 1];
      for (const [y0, y1, lift] of [
        [T.y0 + 0.02, T.lap + 0.03, 0.004],
        [T.lap - 0.03, T.y1 - 0.02, 0.016],
      ]) {
        plate(g);
        g.mat[3] = i * 2 + (lift > 0.01 ? 1 : 0);
        const o = lift + (i % 2) * 0.008;
        const nu = g.lod ? 2 : 8,
          nv = g.lod ? 2 : 5;
        g.grid(
          nu,
          nv,
          (u, v) => {
            const s = lerp(a, b, u),
              y = lerp(y0, y1, v);
            return [X(s), y, sd * (w + o + (g.lod ? 0 : swell(s, y, sd)))];
          },
          { flip: sd > 0 },
        );
      }
    }
    g.mat[3] = 0;
    plate(g, K.seam);
    for (const s of T.seams) g.boxMM([X(s) - 0.07, T.y0 + 0.02, sd * w], [X(s) + 0.07, T.y1, sd * (w + 0.04)], 0.008);
    g.boxMM([X(T.s1 - 0.1), T.lap - 0.05, sd * w], [X(T.s0 + 0.1), T.lap + 0.05, sd * (w + 0.034)], 0.008);
    g.boxMM([X(T.s1 - 0.1), T.y0, sd * w], [X(T.s0 + 0.1), T.y0 + 0.12, sd * (w + 0.05)], 0.01);
    g.boxMM([X(T.s1 - 0.1), T.y1 - 0.1, sd * w], [X(T.s0 + 0.1), T.y1 + 0.01, sd * (w + 0.045)], 0.01);
    if (!g.lod) {
      plate(g, K.stay);
      const H = (s, y, o) => head(g, [X(s), y, sd * (w + o)], [0, 0, sd], 0.02, 0.7, 5);
      for (const s of T.seams)
        for (let y = T.y0 + 0.18; y < T.y1 - 0.12; y += 0.1) {
          H(s - 0.035, y, 0.04);
          H(s + 0.035, y + 0.05, 0.04);
        }
      for (let s = T.s0 + 0.2; s < T.s1 - 0.15; s += 0.11) {
        H(s, T.y0 + 0.06, 0.05);
        H(s, T.y1 - 0.045, 0.045);
        H(s, T.lap, 0.034);
      }
      for (let i = 0; i < T.seams.length - 1; i++) {
        const s = (T.seams[i] + T.seams[i + 1]) / 2;
        for (let y = T.y0 + 0.2; y < (i === 2 ? T.lap : T.y1 - 0.14); y += 0.12)
          H(s, y, (y < T.lap ? 0.004 : 0.016) + (i % 2) * 0.008 + swell(s, y, sd));
      }
    }
  }
  const xr = X(T.s1);
  plate(g);
  g.boxMM([xr - 0.012, T.y0 + 0.02, -w + 0.12], [xr, T.y1 - 0.02, w - 0.12], 0.004);
  plate(g, K.seam);
  for (const z of [-0.55, 0.55]) g.boxMM([xr - 0.04, T.y0 + 0.02, z - 0.07], [xr, T.y1, z + 0.07], 0.008);
  for (const [y, h] of [
    [T.y0 + 0.06, 0.06],
    [T.lap, 0.05],
    [T.y1 - 0.05, 0.05],
  ])
    g.boxMM([xr - 0.04, y - h, -w + 0.1], [xr, y + h, w - 0.1], 0.008);
  if (!g.lod) {
    plate(g, K.stay);
    for (const z of [-0.55, 0, 0.55])
      for (let y = T.y0 + 0.18; y < T.y1 - 0.12; y += 0.1)
        head(g, [xr - (z ? 0.04 : 0.012), y, z], [-1, 0, 0], 0.02, 0.7, 5);
    for (let z = -1.35; z < 1.36; z += 0.11)
      for (const y of [T.y0 + 0.06, T.lap, T.y1 - 0.05]) head(g, [xr - 0.04, y, z], [-1, 0, 0], 0.02, 0.7, 5);
  }
  g.mat[2] = 0;
}
export function coping(g) {
  const w = T.w,
    y = T.y1,
    top = (s) => (s < T.coalEnd ? 0.42 : s < T.coalEnd + 0.7 ? lerp(0.42, 0.26, (s - T.coalEnd) / 0.7) : 0.26);
  for (const sd of [1, -1]) {
    const n = g.lod === 2 ? 10 : 48;
    const at = (u, v, o = 0) => {
      const s = lerp(T.s0 + 0.06, T.s1 - 0.04, u),
        h = top(s),
        k = knock(s, sd) * v * v * 0.6;
      return [X(s), y + h * v - k * 0.5, sd * (w + 0.02 + (0.13 * v * v * h) / 0.42 - k + o)];
    };
    plate(g, K.deck);
    g.grid(n, 4, (u, v) => at(u, v), { flip: sd > 0 });
    g.grid(n, 2, (u, v) => at(u, v, -0.015), { flip: sd < 0 });
    plate(g, K.seam);
    const bead = [];
    for (let i = 0; i <= n; i++) bead.push(at(i / n, 1, -0.006));
    g.tube(bead, 0.035, 8);
    if (g.lod < 2)
      for (const s of T.seams) {
        const u = (s - T.s0 - 0.06) / (T.s1 - T.s0 - 0.1);
        g.beam(at(u, 0, 0.01), at(u, 1, 0.01), 0.1, 0.02, 0.005, { up: [0, 0, sd] });
      }
    const r = rng(sd > 0 ? 5 : 9);
    for (let k = 0; k < 2; k++) {
      const a = T.s0 + 0.9 + k * 0.5 + r() * 0.3,
        b = T.coalEnd - 0.15,
        yy = y + 0.3 + k * 0.2;
      set(g, MAT.PLATE, 0, K.board, 0.3);
      g.mat[3] = k + (sd > 0 ? 2 : 0);
      g.with(xfMul(xfT(X(b), yy, sd * (w + 0.06)), xfRZ((r() - 0.5) * 0.012)), () =>
        g.boxMM([0, 0, -0.03], [b - a, 0.185, 0.03], 0.012, { grain: 0 }),
      );
    }
    g.mat[3] = 0;
    iron(g, K.clamp);
    for (let s = T.s0 + 1.3; s < T.coalEnd - 0.1; s += 1.05) {
      g.boxMM([X(s) - 0.04, y + 0.1, sd * (w + 0.09)], [X(s) + 0.04, y + 0.66, sd * (w + 0.115)], 0.006);
      for (const o of [0.39, 0.59]) nut(g, [X(s), y + o, sd * (w + 0.115)], [0, 0, sd], 0.02, { washer: false });
    }
  }
  plate(g, K.deck);
  const xr = X(T.s1);
  for (const [o, s] of [
    [0, -1],
    [0.015, 1],
  ])
    g.face(
      [xr + o, y, -w],
      [xr + o, y, w],
      [xr - 0.08 + o, y + 0.26, w + 0.1],
      [xr - 0.08 + o, y + 0.26, -w - 0.1],
      [s, 0.2 * -s, 0],
    );
  plate(g, K.seam);
  g.rod([xr - 0.08, y + 0.26, -w - 0.1], [xr - 0.08, y + 0.26, w + 0.1], 0.035, 8);
  plate(g, K.deck);
  const xb = X(T.coalEnd);
  for (const s of [-1, 1])
    g.face(
      [xb + s * 0.01, y, -w],
      [xb + s * 0.01, y, w],
      [xb + 0.2 + s * 0.01, y + 0.42, w + 0.1],
      [xb + 0.2 + s * 0.01, y + 0.42, -w - 0.1],
      [s, 0.3, 0],
    );
  set(g, MAT.PLATE, 0, K.board, 0.3);
  for (let k = 0; k < 2; k++)
    g.boxMM([xb + 0.17, y + 0.3 + k * 0.2, -w], [xb + 0.23, y + 0.485 + k * 0.2, w], 0.01, { grain: 2 });
  g.mat[2] = 0;
}
export function coalLump(g, p, s, r) {
  const sx = s * (0.8 + r() * 0.6),
    sy = s * (0.5 + r() * 0.4),
    sz = s * (0.7 + r() * 0.5);
  const a = r() * 6.28,
    ca = Math.cos(a),
    sa = Math.sin(a),
    tx = (r() - 0.5) * 1.1,
    tz = (r() - 0.5) * 1.1;
  const W = (x, y, z) => {
    const y2 = y + x * tx * 0.6 + z * tz * 0.6,
      x2 = x - y * tx * 0.6,
      z2 = z - y * tz * 0.6;
    return [p[0] + x2 * ca - z2 * sa, p[1] + y2, p[2] + x2 * sa + z2 * ca];
  };
  const C = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  const lo = C.map(([i, j]) => W(i * sx * (0.8 + r() * 0.3), -sy * 0.6, j * sz * (0.8 + r() * 0.3)));
  const cut = (r() * 4) | 0;
  const mid = C.map(([i, j]) => W(i * sx * (0.85 + r() * 0.25), sy * (0.1 + r() * 0.4), j * sz * (0.85 + r() * 0.25)));
  const hi = C.map(([i, j], k) => {
    const q = k === cut ? 0.15 : 0.5 + r() * 0.4;
    return W(i * sx * q, sy * (0.8 + r() * 0.4), j * sz * q);
  });
  const seed = (r() * 255) | 0;
  const F = (A, B, Cc, D) => {
    let n = norm(cross(sub(B, A), sub(Cc, A)));
    if (dot(n, sub(A, p)) + dot(n, sub(Cc, p)) < 0) n = n.map((v) => -v);
    g.mat[3] = (seed + ((r() * 90) | 0)) & 255;
    const i = g.v(A, n),
      j = g.v(B, n),
      k = g.v(Cc, n);
    g.tri(i, j, k);
    if (D) g.tri(i, k, g.v(D, n));
  };
  for (let k = 0; k < 4; k++) {
    const j = (k + 1) % 4;
    F(lo[k], lo[j], mid[j], mid[k]);
    F(mid[k], mid[j], hi[j], hi[k]);
  }
  F(hi[0], hi[1], hi[2], hi[3]);
}
export function heapH(u, v) {
  const len = 5.1,
    w = 1.45;
  let h = 0.5;
  for (const [cu, cv, ch] of [
    [0.3, 0.56, 1.15],
    [0.62, 0.46, 1.02],
  ]) {
    const d = Math.hypot((u - cu) * len * 0.8, (v - cv) * 2 * w);
    h = Math.max(h, ch - Math.max(0, d - 0.25) * 0.5);
  }
  h *= 1 - 0.8 * Math.max(0, (u - 0.72) / 0.28) ** 1.3;
  const e = Math.min(1, Math.min(u, 1 - u) * 10, (1 - Math.abs(v * 2 - 1)) * 8);
  return T.y1 + 0.05 + h * (0.6 + 0.4 * Math.max(0, e));
}
export function coal(g) {
  const xa = X(T.coalEnd) + 0.15,
    xb = X(T.s0) - 0.15,
    w = 1.46,
    r = rng(17);
  set(g, MAT.COAL, 0, K.coal);
  const nu = g.lod === 0 ? 40 : g.lod === 1 ? 20 : 8,
    nv = g.lod === 0 ? 22 : g.lod === 1 ? 10 : 4;
  g.grid(
    nu,
    nv,
    (u, v) => [
      lerp(xa, xb, u),
      heapH(u, v) - (g.lod < 2 ? 0.06 : 0) + (g.lod ? Math.sin(u * 40) * Math.sin(v * 30) * 0.03 : 0),
      (v * 2 - 1) * w,
    ],
    { flip: true, uv: (u, v) => [u * 5, v * 3] },
  );
  if (g.lod === 2) {
    g.mat[2] = 0;
    return;
  }
  g.mat[2] = 1;
  const n = g.lod ? 260 : 1500;
  for (let i = 0; i < n; i++) {
    const u = 0.02 + r() * 0.96,
      v = 0.03 + r() * 0.94;
    const s = Math.min(0.16, (g.lod ? 0.09 : 0.05) * Math.exp((r() + r() + r() - 1.5) * 0.9));
    coalLump(g, [lerp(xa, xb, u), heapH(u, v) - 0.03, (v * 2 - 1) * w], s, r);
  }
  for (let i = 0; i < (g.lod ? 30 : 160); i++) {
    const s = 0.03 + r() * r() * 0.07,
      d = r() * r() * 1.3;
    coalLump(
      g,
      [X(T.coalEnd) - 0.08 - d, T.y1 + 0.03 + s * 0.3 + Math.max(0, 0.12 - d * 0.3), (r() * 2 - 1) * 1.4],
      s,
      r,
    );
  }
  g.mat[2] = 0;
  g.mat[3] = 0;
}
export function deck(g) {
  const y = T.y1 + 0.02,
    hx = X(T.hatch);
  plate(g, K.deck);
  g.boxMM([X(T.s1), y - 0.04, -T.w], [X(T.coalEnd), y, T.w], 0.01);
  plate(g, K.seam);
  g.boxMM([hx - 0.45, y, -0.8], [hx + 0.45, y + 0.16, 0.8], 0.04);
  set(g, MAT.SOOT, 0, 0);
  g.boxMM([hx - 0.38, y + 0.15, -0.72], [hx + 0.38, y + 0.165, 0.72], 0);
  g.with(xfMul(xfT(hx - 0.45, y + 0.17, 0), xfRZ(0.22)), () => {
    plate(g, K.cover);
    g.boxMM([0, 0, -0.83], [0.93, 0.04, 0.83], 0.015);
    iron(g, K.clamp);
    for (const z of [-0.5, 0.5]) g.boxMM([-0.02, 0.03, z - 0.04], [0.7, 0.06, z + 0.04], 0.008);
    g.pipe(
      [
        [0.8, 0.04, -0.15],
        [0.8, 0.12, -0.15],
        [0.8, 0.12, 0.15],
        [0.8, 0.04, 0.15],
      ],
      0.015,
      0.03,
      6,
    );
  });
  for (const [s, z, l] of [
    [6.75, 1.05, 0.8],
    [8.45, -1.0, 0.6],
  ]) {
    paint(g, K.cast);
    g.box([X(s), y + 0.17, z], [l, 0.34, 0.55], 0.02);
    paint(g, K.cover);
    g.box([X(s), y + 0.36, z], [l + 0.05, 0.05, 0.6], 0.012);
    iron(g, K.clamp);
    g.box([X(s), y + 0.28, z - Math.sign(z) * 0.29], [0.06, 0.12, 0.03], 0.005);
  }
  if (g.lod < 2) {
    iron(g, 0, 1);
    for (let k = 0; k < 3; k++)
      g.rod([X(6.0), y + 0.3 + k * 0.03, 1.42 - k * 0.05], [X(8.8), y + 0.2, 1.42 - k * 0.05], 0.018, 6);
    for (const [s, z, h] of [
      [6.9, -1.15, 0.36],
      [7.2, -1.2, 0.3],
      [7.0, -0.85, 0.28],
    ])
      g.at(X(s), y, z, () => {
        set(g, MAT.GALV, 0, 0, 0.6);
        g.lathe(
          [
            [0.13, 0],
            [0.13, h, 1],
            [0.05, h + 0.1],
            [0.03, h + 0.16, 1],
            [0, h + 0.16],
          ],
          12,
        );
      });
  }
  paint(g, K.cast);
  g.box([X(8.7), y + 0.45, 0.6], [0.3, 0.34, 0.32], 0.03);
  g.box([X(8.7), y + 0.15, 0.6], [0.1, 0.3, 0.1], 0.01);
  set(g, MAT.LAMP, 0, 0);
  g.with(xfMul(xfT(X(8.7) - 0.15, y + 0.45, 0.6), xfRZ(Math.PI / 2)), () => g.cyl(0.12, 0, 0.015, 16));
  const ladder = (h, wd, n) => {
    iron(g, K.clamp);
    for (const e of [-1, 1])
      g.pipe(
        [
          [e * wd, 0, 0],
          [e * wd, 0.05, 0.1],
          [e * wd, h, 0.12],
          [e * wd, h + 0.45, 0.24],
          [e * wd, h + 0.6, 0.1],
          [e * wd, h + 0.4, -0.05],
        ],
        0.022,
        0.1,
        8,
      );
    steel(g, 1, K.machined);
    for (let i = 0; i < n; i++) {
      const yy = 0.2 + (i * (h - 0.3)) / (n - 1);
      g.rod([-wd, yy, 0.11], [wd, yy, 0.11], 0.018, 6);
    }
  };
  g.with(xfMul(xfT(X(T.s1) - 0.02, T.y0, 1.0), xfRY(-Math.PI / 2)), () => ladder(T.y1 - T.y0, 0.22, 5));
  for (const sd of [1, -1])
    g.with(xfMul(xfT(X(1.15), T.y0, sd * (T.w + 0.03)), xfRY(sd > 0 ? 0 : Math.PI)), () =>
      ladder(T.y1 - T.y0, 0.22, 5),
    );
  steel(g, 1, 16);
  g.pipe(
    [
      [X(T.s1) + 0.1, y, -1.3],
      [X(T.s1) + 0.1, y + 0.85, -1.3],
      [X(T.s1) + 0.1, y + 0.85, 0.3],
      [X(T.s1) + 0.1, y, 0.3],
    ],
    0.022,
    0.1,
    8,
  );
  iron(g, 0);
  run(
    g,
    [
      [X(T.s1) + 0.2, y + 0.1, -1.35],
      [X(T.s1) - 0.1, y - 0.1, -1.2],
      [X(T.s1) - 0.1, 1.1, -1.2],
    ],
    0.035,
  );
  g.mat[2] = 0;
}
