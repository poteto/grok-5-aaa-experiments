import { xfT, xfRX, xfRY, xfRZ, xfMul, lerp, norm, cross, sub } from '../geo.js';
import { CB } from '../carKit.js';
import {
  M,
  bx,
  wbox,
  rod,
  nut,
  rng,
  shade,
  PI,
  TAU,
  grab,
  stirrup,
  bothSides,
  endFrame,
  sideDecal,
  qh,
} from './kit.js';
import { makeSpec, woodUnderframe, airBrake, trainLine, endGear, brakeStaff } from './underframe.js';
import { runningGear } from './trucks.js';
export const ORE = 30;
export const GONDOLA = {
  x0: -0.36,
  x1: -12.64,
  hw: 1.36,
  fy: 1.27,
  top: 2.62,
  planks: 6,
  bays: 9,
  color: [0.4, 0.17, 0.12],
};
const spec = makeSpec({ length: 13, truckCentres: 9.36, truckWB: 1.68, wheelR: 0.42 });
const hash = (x, y, s) => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const vn = (x, y, s) => {
  const i = Math.floor(x),
    j = Math.floor(y),
    f = x - i,
    g = y - j,
    u = f * f * (3 - 2 * f),
    v = g * g * (3 - 2 * g);
  return lerp(lerp(hash(i, j, s), hash(i + 1, j, s), u), lerp(hash(i, j + 1, s), hash(i + 1, j + 1, s), u), v);
};
function plank(g, u0, u1, v0, v1, stakes, bulge, R) {
  const T = 0.055,
    gap = 0.006,
    c = 0.008;
  const a = v0 + gap,
    b = v1 - gap;
  const out = (u) => {
    let k = 0;
    while (k < stakes.length - 2 && u > stakes[k + 1]) k++;
    const t = Math.min(1, Math.max(0, (u - stakes[k]) / (stakes[k + 1] - stakes[k])));
    return bulge * Math.sin(PI * t) * (0.6 + 0.8 * hash(k, 3, 7));
  };
  const n = g.lod === 0 ? (stakes.length - 1) * 5 : (stakes.length - 1) * 2;
  const tilt = (R() - 0.5) * 0.012,
    uo = R() * 9;
  const rows =
    g.lod === 0
      ? [
          [a, -c, -0.6],
          [a + c, 0, 0],
          [b - c, 0, 0],
          [b, -c, 0.6],
        ]
      : [
          [v0, 0, 0],
          [v1, 0, 0],
        ];
  for (let r = 0; r < rows.length - 1; r++) {
    const base = g.nv;
    for (let i = 0; i <= n; i++) {
      const u = lerp(u0, u1, i / n),
        w = out(u),
        dw = (out(u + 0.05) - out(u - 0.05)) / 0.1;
      for (const q of [rows[r], rows[r + 1]]) {
        const f = (q[0] - a) / (b - a) - 0.5;
        g.v([u, q[0], w + q[1] + f * tilt], norm([-dw, q[2] - tilt * 4, 1]), u + uo, q[0], q[2] ? 0.7 : 0);
      }
    }
    for (let i = 0; i < n; i++) {
      const k = base + i * 2;
      g.quad(k, k + 2, k + 3, k + 1);
    }
  }
  return T;
}
function wall(g, half, bays, R, col, inside) {
  const { fy, top, planks } = GONDOLA,
    y0 = fy - 0.06,
    ph = (top - y0) / planks;
  const stakes = Array.from({ length: bays + 1 }, (_, i) => lerp(-half + 0.07, half - 0.07, i / bays));
  M.wood(g, shade(col, 0.4), 2, 5);
  qh(g, [-half, y0, -0.02], [half, y0, -0.02], [half, top - 0.01, -0.02], [-half, top - 0.01, -0.02], [0, 0, 1]);
  for (let p = 0; p < planks; p++) {
    let k = 0;
    while (k < bays) {
      let e = Math.min(bays, k + 2 + Math.floor(R() * 4));
      if (bays - e < 2) e = bays;
      const u0 = k ? stakes[k] : -half,
        u1 = e < bays ? stakes[e] : half;
      M.wood(g, shade(col, 0.88 + R() * 0.22), 2, 1 + Math.floor(R() * 250));
      const st = stakes.slice(k, e + 1);
      plank(g, u0, u1, y0 + p * ph, y0 + (p + 1) * ph, st, 0.012 + 0.022 * (1 - p / planks) * R() + 0.006, R);
      k = e;
    }
  }
  M.bare(g, [0.62, 0.58, 0.54], 1, 77);
  qh(g, [-half, fy, -0.06], [half, fy, -0.06], [half, top, -0.06], [-half, top, -0.06], [0, 0, -1]);
  M.wood(g, shade(col, 0.85), 2, 201);
  bx(g, -half - inside, top - 0.005, -0.075, half + inside, top + 0.045, 0.02, 0.012, { grain: 0 });
  stakes.forEach((u, i) => {
    M.wood(g, shade(col, 0.85 + R() * 0.25), 2, 1 + Math.floor(R() * 250));
    const lean = (R() - 0.5) * 0.02;
    g.beam([u, fy - 0.34, 0.05], [u + lean, top + 0.03, 0.058], 0.13, 0.1, 0.014, { up: [0, 0, 1] });
    M.iron(g, 1, [0.85, 0.8, 0.75]);
    if (g.lod < 2) bx(g, u - 0.085, fy - 0.3, -0.01, u + 0.085, fy - 0.1, 0.112, 0.006, { skip: '-z' });
    if (g.lod === 0) {
      for (let p = 0; p < planks; p++)
        nut(g, [u + (lean * (p + 1)) / (planks + 1), y0 + (p + 0.5) * ph, 0.105], [0, 0, 1], 0.017);
      if (i % 2 && i < bays) {
        rod(g, [u + 0.1, fy - 0.36, 0.03], [u + 0.1, top + 0.07, 0.03], 0.011, 5);
        bx(g, u + 0.07, top + 0.045, -0.02, u + 0.13, top + 0.06, 0.06, 0);
      }
    }
  });
  return stakes;
}
function heap(x0, x1, hw, base, R) {
  const drops = [];
  for (let i = 0; i < 5; i++)
    drops.push([
      lerp(x1 + 1.6, x0 - 1.6, (i + R() * 0.8 - 0.4) / 4),
      (R() - 0.5) * 0.9,
      [0.7, 1.05, 0.6, 0.9, 0.8][i] + R() * 0.15,
      0.45 + R() * 0.15,
    ]);
  return (x, z) => {
    let h = 0.3;
    for (const [cx, cz, H, s] of drops) {
      const d = Math.hypot((x - cx) * 0.7, z - cz);
      const c = H - s * Math.sqrt(d * d + 0.08) + 0.14;
      const k = 0.18,
        m = Math.max(k - Math.abs(h - c), 0) / k;
      h = Math.max(h, c) + m * m * k * 0.25;
    }
    const edge = Math.min(x - x1, x0 - x, hw - Math.abs(z));
    return base + h * (0.55 + 0.45 * Math.min(1, edge / 0.5)) + (vn(x * 2.1, z * 2.1, 4) - 0.5) * 0.08;
  };
}
function lump(g, c, r, R, fine) {
  const n = fine ? 6 : 5,
    ring = [];
  const sq = [1 + R() * 0.5, 0.55 + R() * 0.3, 0.8 + R() * 0.3],
    yaw = R() * TAU,
    cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    tx = (R() - 0.5) * 0.4,
    tz = (R() - 0.5) * 0.4;
  const P = (x, y, z) => {
    x *= sq[0] * r;
    y *= sq[1] * r;
    z *= sq[2] * r;
    y += x * tx + z * tz;
    return [c[0] + x * cy - z * sy, c[1] + y, c[2] + x * sy + z * cy];
  };
  const top = [];
  for (let i = 0; i < n; i++) {
    const a = ((i + R() * 0.5) / n) * TAU,
      k = 0.75 + R() * 0.4;
    ring.push(P(Math.cos(a) * k, -0.3 + R() * 0.4, Math.sin(a) * k));
    top.push(P(Math.cos(a + 0.3) * k * 0.72, 0.6 + R() * 0.25, Math.sin(a + 0.3) * k * 0.72));
  }
  const apex = P((R() - 0.5) * 0.5, 0.95, (R() - 0.5) * 0.5);
  const tri = (a, b, d) => {
    let nn = norm(cross(sub(b, a), sub(d, a)));
    const m = [
      (a[0] + b[0] + d[0]) / 3 - c[0],
      (a[1] + b[1] + d[1]) / 3 - c[1] + r * 0.3,
      (a[2] + b[2] + d[2]) / 3 - c[2],
    ];
    if (nn[0] * m[0] + nn[1] * m[1] + nn[2] * m[2] < 0) nn = nn.map((v) => -v);
    const i0 = g.v(a, nn, a[0], a[2]);
    g.v(b, nn, b[0], b[2]);
    g.v(d, nn, d[0], d[2]);
    g.tri(i0, i0 + 1, i0 + 2);
  };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tri(ring[i], ring[j], top[j]);
    tri(ring[i], top[j], top[i]);
    tri(top[i], top[j], apex);
  }
}
export function buildGondola(g, lod, decals, V = {}) {
  const { x0, x1, hw, fy, top, bays, color } = GONDOLA,
    S = spec,
    cxm = (x0 + x1) / 2,
    half = (x0 - x1) / 2;
  const R = rng(V.seed || 31);
  g.setBone(CB.body);
  woodUnderframe(g, x0, x1, {
    hw: hw - 0.01,
    top: fy - 0.05,
    depth: 0.28,
    truck: [-S.truckF, -S.truckR],
    kind: 'archbar',
    wheelR: S.wheelR,
    sills: [0.17, 0.6, 1.0, hw - 0.07],
    needles: [cxm + 1.6, cxm - 1.6],
    queen: 0.3,
    truss: [0.6, 1.2],
    seed: 31,
    color: [0.24, 0.13, 0.1],
  });
  airBrake(g, cxm - 0.3, fy - 0.33, { z: 0.38, span: 3.2, hw });
  trainLine(g, x0, x1, fy - 0.38, -0.32);
  let st;
  bothSides(g, cxm, hw, (side) => {
    st = wall(g, half, bays, R, color, 0.02);
    M.iron(g, 1, [0.85, 0.8, 0.75]);
    const u = st[bays - 1] + 0.45;
    for (let i = 0; i < 3; i++) grab(g, u - 0.22, fy + 0.25 + i * 0.42, u + 0.22, fy + 0.25 + i * 0.42, 0.1);
    stirrup(g, u, fy - 0.33, 0.45, 0.42, 0.06);
    stirrup(g, -u, fy - 0.33, 0.45, 0.42, 0.06);
  });
  for (const [x, dir] of [
    [x0, 1],
    [x1, -1],
  ]) {
    g.push(endFrame(dir, x));
    wall(g, hw, 3, R, color, 0);
    M.iron(g, 1, [0.85, 0.8, 0.75]);
    for (let i = 0; i < 3; i++) grab(g, -1.1, fy + 0.25 + i * 0.42, -0.7, fy + 0.25 + i * 0.42, 0.1);
    g.pop();
  }
  if (lod < 2) {
    M.iron(g, 1, [0.8, 0.75, 0.7]);
    for (const x of [x0, x1])
      for (const s of [-1, 1])
        for (const y of [fy + 0.3, top - 0.3])
          bx(g, x - 0.12, y - 0.05, s * hw - 0.12, x + 0.12, y + 0.05, s * hw + 0.12, 0.005);
  }
  const a = x0 - 0.06,
    b = x1 + 0.06,
    w = hw - 0.06,
    H = heap(a, b, w, top - 0.3, R);
  const nx = [96, 48, 16][lod],
    nz = [22, 12, 4][lod];
  g.m(ORE, 0, 3).tint(0.8, 0.8, 0.8).ao(0.75);
  g.grid(
    nx,
    nz,
    (u, v) => {
      const x = lerp(b, a, u),
        z = lerp(-w, w, v);
      return [x, H(x, z) + (lod < 2 ? (vn(x * 9, z * 9, 9) - 0.5) * 0.07 : 0), z];
    },
    { flip: true, uv: (u, v, p) => [p[0], p[2]] },
  );
  g.ao(1);
  const Q = rng(404),
    N = [1800, 500, 60][lod];
  for (let i = 0; i < N; i++) {
    const x = lerp(b + 0.08, a - 0.08, Q()),
      z = lerp(-w + 0.08, w - 0.08, Q());
    const h = H(x, z),
      low = 1 - Math.min(1, Math.max(0, (h - top + 0.3) / 0.6));
    const r = (0.035 + 0.11 * Q() ** 2.2) * (0.8 + 0.6 * low) * [1, 1.5, 2.6][lod];
    const k = 0.6 + Q() * 0.4,
      warm = Q();
    g.m(ORE, 1, Math.floor(Q() * 255))
      .tint(k, k * (0.98 - 0.08 * warm), k * (0.97 - 0.15 * warm))
      .ao(0.8 + Q() * 0.2);
    lump(g, [x, h - r * 0.15, z], r, Q, lod === 0);
  }
  g.ao(1);
  brakeStaff(g, x1 - 0.2, fy - 0.45, top + 0.45, 0.9, { ratchetY: fy + 0.05, guides: [fy + 0.6] });
  endGear(g, S, x0, x1, { hw, leverY: fy - 0.15 });
  for (const s of [1, -1]) {
    const u = (st[1] + st[2]) / 2,
      u2 = (st[6] + st[7]) / 2;
    sideDecal(decals, s, cxm + s * u, fy + 0.72, 0.95, 0.2, hw + 0.035, 'boxNum', [0.66, 0.64, 0.58]);
    sideDecal(decals, s, cxm + s * u2, fy + 0.5, 0.6, 0.3, hw + 0.035, 'boxData', [0.62, 0.6, 0.55]);
  }
  runningGear(g, S, 'archbar', { wheel: {} });
}
