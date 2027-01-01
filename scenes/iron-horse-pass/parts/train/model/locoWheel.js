import { MAT } from './mats.js';
import { xfT } from './geo.js';
import { tyre, latheZ } from './parts.js';
import { LOCO } from './locoSpec.js';
import { castSlab, loft, fillet, head } from './locoKit.js';
import { K } from '../hero/locoMap.js';
const TAU = Math.PI * 2;
export const TAG = {
  spoke: 1,
  rim: 2,
  hub: 3,
  weight: 4,
  frame: 10,
  spring: 11,
  shoe: 12,
  hanger: 13,
  grab: 14,
  step: 15,
  rail: 16,
  band: 17,
  box: 18,
  board: 19,
  guide: 20,
  pilot: 21,
  slide: 22,
  patch: 23,
  mended: 24,
  kit: 25,
};
export const tag = (g, t, fn) => {
  const o = g.mat[2];
  g.mat[2] = t;
  fn();
  g.mat[2] = o;
};
export const WHEEL = { tyre: 0.09, rim: 0.062, spokes: 14, face: 0.066, back: -0.08, hubW: 0.08, spokeF: 0.012 };
export const driverSpec = (idx, side) => {
  const main = idx === 2;
  return {
    main,
    hub: main ? 0.205 : 0.185,
    boss: main ? 0.145 : 0.122,
    span: main ? 2.1 : 1.85,
    depth: main ? 0.27 : 0.22,
    off: side > 0 ? -0.16 : 0.16,
    pin: main ? 0.095 : 0.075,
  };
};
function spoke(g, a, r0, r1, w0, w1, zf0, zf1, zb, fil) {
  const ca = Math.cos(a),
    sa = Math.sin(a),
    len = r1 - r0;
  const us =
    g.lod === 0
      ? [0, 0.03, 0.08, 0.15, 0.25, 0.5, 0.75, 0.85, 0.92, 0.97, 1]
      : g.lod === 1
        ? [0, 0.12, 0.88, 1]
        : [0, 1];
  const m = g.lod === 0 ? 10 : g.lod === 1 ? 6 : 4;
  const f = (d) => {
    const k = Math.max(0, 1 - d / fil);
    return fil * (1 - Math.sqrt(Math.max(0, 1 - k * k)));
  };
  const secs = us.map((u) => {
    const r = r0 + len * u,
      fl = g.lod < 2 ? f(Math.max(0, r - r0 - 0.015)) + f(Math.max(0, r1 - r - 0.015)) : 0;
    const hw = (w0 + (w1 - w0) * u) / 2 + fl * 0.85,
      zf = zf0 + (zf1 - zf0) * u + fl * 0.45,
      zc = (zf + zb) / 2,
      hd = (zf - zb) / 2;
    const S = [];
    for (let k = 0; k < m; k++) {
      const t = ((k + 0.5) / m) * TAU,
        c = Math.cos(t),
        s = Math.sin(t);
      const e = 0.62,
        tt = Math.sign(c) * Math.abs(c) ** e * hw * (s < 0 ? 0.9 : 1),
        zz = zc + Math.sign(s) * Math.abs(s) ** e * hd;
      S.push([ca * r - sa * tt, sa * r + ca * tt, zz]);
    }
    return S;
  });
  loft(g, secs, { hard: () => g.lod === 2 });
}
function rim(g, rOut, rIn, zf, zb, segs) {
  g.mat[2] = TAG.rim;
  const c = Math.min(0.03, (rOut - rIn) * 0.55);
  latheZ(
    g,
    g.lod === 2
      ? [
          [rOut, zb],
          [rIn, zb, 1],
          [rIn, zf, 1],
          [rOut, zf],
        ]
      : [
          [rOut, zb],
          [rIn + c * 0.5, zb, 1],
          [rIn, zb + c * 0.5],
          [rIn, zf - c * 1.3],
          [rIn + c * 0.15, zf - c * 0.65],
          [rIn + c * 0.5, zf - c * 0.2],
          [rIn + c, zf],
          [rOut - 0.006, zf, 1],
          [rOut, zf - 0.01],
        ],
    segs,
    { rRef: rOut, crease: 60 },
  );
}
export const weightIn = (D, rIn, u) => {
  const half = D.span / 2,
    chord = (rIn - D.depth) / Math.cos(u * half);
  const bow = rIn - D.depth * (1 - 0.25 * u * u);
  return Math.min(rIn + 0.005, chord * 0.55 + bow * 0.45);
};
export function castDriver(g, idx, side, pinLen) {
  const R = LOCO.R,
    cr = LOCO.crank,
    W = WHEEL,
    D = driverSpec(idx, side),
    segs = 72;
  const rOut = tyre(g, R, { segs, thick: W.tyre }),
    rIn = rOut - W.rim;
  g.m(MAT.PAINT, 3, idx * 7 + (side > 0 ? 1 : 2)).tint(0.1, 0.1, 0.1);
  rim(g, rOut, rIn, W.face, W.back, segs);
  const ac = Math.PI + D.off,
    half = D.span / 2,
    rw = rIn + 0.03;
  const n = g.lod === 0 ? 16 : 6,
    pts = [];
  for (let i = 0; i <= n; i++) {
    const a = ac - half + (2 * half * i) / n;
    pts.push([Math.cos(a) * rw, Math.sin(a) * rw, 0]);
  }
  for (let i = n; i >= 0; i--) {
    const u = (i / n) * 2 - 1,
      a = ac + u * half * 0.97,
      r = Math.min(rIn - 0.01, weightIn(D, rIn, u));
    pts.push([Math.cos(a) * r, Math.sin(a) * r, i === 0 || i === n ? 0.05 : 0]);
  }
  g.mat[2] = TAG.weight;
  const zW = W.face + 0.026;
  castSlab(g, fillet(pts, 0, 3), W.back - 0.004, zW, 0.022, { crease: 45 });
  if (g.lod === 0) {
    for (const u of [-0.5, 0, 0.5]) {
      const a = ac + u * half,
        r = (rIn + weightIn(D, rIn, u)) / 2;
      g.push(xfT(Math.cos(a) * r, Math.sin(a) * r, 0));
      latheZ(
        g,
        [
          [0.04, zW - 0.002, 1],
          [0.036, zW + 0.006],
          [0.02, zW + 0.008, 1],
          [0, zW + 0.004],
        ],
        14,
      );
      g.pop();
    }
    for (let i = 0; i < 7; i++) {
      const u = -0.8 + (1.6 * i) / 6,
        a = ac + u * half,
        r = rIn - 0.005;
      head(g, [Math.cos(a) * r, Math.sin(a) * r, zW], [0, 0, 1], 0.014, 0.5);
    }
  }
  g.mat[2] = TAG.spoke;
  for (let i = 0; i < W.spokes; i++) {
    const a = ((i + 0.5) / W.spokes) * TAU;
    const u = Math.atan2(Math.sin(a - ac), Math.cos(a - ac)) / half;
    let r1 = rIn + 0.018;
    if (Math.abs(u) < 1) r1 = Math.min(r1, weightIn(D, rIn, u) + 0.03);
    if (r1 - D.hub < 0.06) continue;
    spoke(
      g,
      a,
      D.hub - 0.02,
      r1,
      0.115,
      0.076,
      W.spokeF + 0.018,
      W.spokeF - 0.012,
      W.back + 0.004,
      Math.min(0.07, (r1 - D.hub) * 0.4),
    );
  }
  g.mat[2] = TAG.hub;
  const hw = W.hubW,
    outline = [],
    M = g.lod === 0 ? 44 : 18;
  const sdf = (x, y) => {
    const a = Math.hypot(x, y) - D.hub,
      b = Math.hypot(x - cr, y) - D.boss,
      kk = 0.16,
      h = Math.max(kk - Math.abs(a - b), 0) / kk;
    return Math.min(a, b) - (h * h * kk) / 4;
  };
  for (let i = 0; i < M; i++) {
    const th = (i / M) * TAU,
      cx = cr * 0.45,
      dx = Math.cos(th),
      dy = Math.sin(th);
    let lo = 0,
      hi = 0.6;
    for (let j = 0; j < 18; j++) {
      const mid = (lo + hi) / 2;
      if (sdf(cx + dx * mid, dy * mid) < 0) lo = mid;
      else hi = mid;
    }
    outline.push([cx + dx * lo, dy * lo]);
  }
  castSlab(g, outline, -hw, hw + 0.008, 0.026, { crease: 50 });
  if (g.lod < 2) {
    g.push(xfT(cr, 0, 0));
    latheZ(
      g,
      [
        [D.boss * 0.82, hw + 0.006, 1],
        [D.boss * 0.78, hw + 0.018, 1],
        [D.pin, hw + 0.018],
      ],
      24,
    );
    g.pop();
    g.m(MAT.STEEL, 1).tint(1, 1, 1);
    g.mat[2] = K.machined;
    latheZ(
      g,
      [
        [0.118, hw + 0.006, 1],
        [0.112, hw + 0.016, 1],
        [0.03, hw + 0.016, 1],
        [0.022, hw + 0.009, 1],
        [0, hw + 0.009],
      ],
      24,
    );
  }
  g.mat[2] = 0;
  const z0 = hw + 0.015,
    z = pinLen,
    r = D.pin;
  g.m(MAT.STEEL, 1).tint(1, 1, 1);
  g.push(xfT(cr, 0, 0));
  if (D.main)
    latheZ(
      g,
      [
        [r, z0 - 0.01, 1],
        [r, z, 1],
        [0, z],
      ],
      20,
    );
  else {
    const c = r * 1.5;
    latheZ(
      g,
      [
        [r, z0 - 0.01, 1],
        [r, z, 1],
        [c, z, 1],
        [c, z + 0.014, 1, 1],
        [c * 0.92, z + 0.024, 1, 1],
        [r * 0.7, z + 0.026],
      ],
      28,
    );
    latheZ(
      g,
      [
        [r * 0.8, z + 0.02, 1],
        [r * 0.8, z + 0.048, 1, 1],
        [r * 0.62, z + 0.056, 1, 1],
        [0, z + 0.056],
      ],
      6,
      { crease: 20, minSeg: 6 },
    );
  }
  g.pop();
}
export function castCarrier(g, R, ns) {
  const segs = 48,
    rOut = tyre(g, R, { segs, thick: 0.07 }),
    rIn = rOut - 0.04,
    hub = R * 0.3;
  g.m(MAT.PAINT, 3, 40).tint(0.1, 0.1, 0.1);
  rim(g, rOut, rIn, 0.056, -0.055, segs);
  g.mat[2] = TAG.spoke;
  for (let i = 0; i < ns; i++)
    spoke(g, ((i + 0.5) / ns) * TAU, hub - 0.015, rIn + 0.014, R * 0.17, R * 0.12, 0.03, 0.02, -0.05, 0.04);
  g.mat[2] = TAG.hub;
  latheZ(
    g,
    [
      [0, -0.08],
      [hub, -0.08, 1],
      [hub, 0.06],
      [hub - 0.018, 0.078],
      [hub * 0.55, 0.078, 1],
      [hub * 0.5, 0.092, 1],
      [0, 0.092],
    ],
    20,
  );
  g.mat[2] = 0;
}
