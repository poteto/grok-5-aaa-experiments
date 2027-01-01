//
import { MAT } from './mats.js';
import {
  xfT,
  xfRX,
  xfRY,
  xfRZ,
  xfS,
  xfMul,
  xfBasis,
  circlePts,
  roundRect,
  add,
  sub,
  mul,
  norm,
  lerp3,
  madd,
  cross,
} from './geo.js';

export const TAU = Math.PI * 2;
export const HALF_GAUGE_BACK = 0.68; //
export const RAIL_C = 0.7493; //

//
export function latheZ(g, prof, segs, opts = {}) {
  g.push(xfRX(Math.PI / 2)); //
  g.lathe(prof, segs, opts);
  g.pop();
}
//
export function latheX(g, prof, segs, opts = {}) {
  g.push(xfRZ(-Math.PI / 2)); //
  g.lathe(prof, segs, opts);
  g.pop();
}

/* 
                                                                                                            
                                                                                             
 */
function tyreProfile(R, flangeless) {
  const zi = -0.07,
    zo = 0.07;
  const fl = flangeless ? 0.004 : 0.028;
  //
  const tr = (z) => R - (z - 0.0) * 0.05;
  return { zi, zo, fl, tr };
}

/*                                                     */
export function tyre(g, R, opts = {}) {
  const segs = opts.segs || 64;
  const { zi, zo, fl, tr } = tyreProfile(R, opts.flangeless);
  const ri = R - 0.075; //
  const thick = opts.thick || 0.075;
  const rIn = R - thick;
  //
  g.m(MAT.TIRE, 1);
  const back = [
    [rIn, zi, 1],
    [R + fl - 0.008, zi, 0],
    [R + fl, zi + 0.008, 0],
  ];
  latheZ(g, back, segs, { rRef: R });
  g.m(MAT.TIRE, 2);
  const flProf = opts.flangeless
    ? [
        [R + fl, zi + 0.008],
        [tr(zi + 0.03), zi + 0.03],
      ]
    : [
        [R + fl, zi + 0.008],
        [R + fl - 0.002, zi + 0.016],
        [R + fl - 0.01, zi + 0.024],
        [R + 0.008, zi + 0.031],
        [tr(zi + 0.042) + 0.001, zi + 0.04],
        [tr(zi + 0.046), zi + 0.046],
      ];
  latheZ(g, flProf, segs, { rRef: R, crease: 60 });
  //
  g.m(MAT.TIRE, 0);
  const t0 = opts.flangeless ? zi + 0.03 : zi + 0.046;
  const treadSegs = g.lod === 0 ? 3 : 1;
  const tp = [];
  for (let i = 0; i <= treadSegs; i++) {
    const z = t0 + ((zo - 0.008 - t0) * i) / treadSegs;
    tp.push([tr(z), z]);
  }
  //
  latheZUV(g, tp, segs, R);
  g.m(MAT.TIRE, 1);
  latheZ(
    g,
    [
      [tr(zo - 0.008), zo - 0.008],
      [tr(zo) - 0.008, zo, 1],
      [rIn + 0.004, zo, 1],
      [rIn, zo - 0.004],
    ],
    segs,
    { rRef: R },
  );
  //
  latheZ(
    g,
    [
      [rIn, zo - 0.004],
      [rIn, zi],
    ],
    segs,
    { rRef: R },
  );
  return rIn;
}

function latheZUV(g, prof, segs, R) {
  segs = g.seg(segs, 8);
  const n = prof.length;
  const base = g.nv;
  for (let s = 0; s <= segs; s++) {
    const a = (s / segs) * TAU,
      ca = Math.cos(a),
      sa = Math.sin(a);
    for (let k = 0; k < n; k++) {
      const [r, z] = prof[k];
      g.v([ca * r, sa * r, z], [ca, sa, 0.05], a * R, k / (n - 1));
    }
  }
  for (let s = 0; s < segs; s++)
    for (let k = 0; k < n - 1; k++) {
      const i = base + s * n + k;
      g.quad(i, i + n, i + n + 1, i + 1);
    }
}

/*                                                                                                        */
export function drivingWheel(g, R, o = {}) {
  const cr = o.crank ?? 0.38;
  const nSp = o.spokes ?? 14;
  const segs = o.segs ?? 72;
  const rIn = tyre(g, R, { segs, flangeless: o.flangeless, thick: o.tyreT });
  const paint = o.paint || [0.09, 0.09, 0.09];
  g.tint(paint);
  g.m(MAT.PAINT, 3, o.seed || 0);
  //
  const rimIn = rIn - (o.rimD ?? 0.055);
  const w = 0.06; //
  latheZ(
    g,
    [
      [rIn, w, 1],
      [rimIn + 0.01, w, 0],
      [rimIn, w - 0.012, 0],
      [rimIn, -w + 0.012, 0],
      [rimIn + 0.01, -w, 0],
      [rIn, -w, 1],
    ].reverse(),
    segs,
    { rRef: R, crease: 50 },
  );
  //
  const hubR = o.hubR ?? 0.2;
  const hubW = o.hubW ?? 0.09;
  latheZ(
    g,
    [
      [0.0, hubW + 0.02],
      [0.07, hubW + 0.02, 1],
      [0.09, hubW, 0],
      [hubR - 0.02, hubW, 0],
      [hubR, hubW - 0.02, 0],
      [hubR, -hubW + 0.01, 0],
      [hubR - 0.02, -hubW, 1],
      [0.1, -hubW],
    ].reverse(),
    32,
    { rRef: hubR },
  );
  //
  g.m(MAT.STEEL, 1);
  latheZ(
    g,
    [
      [0.075, hubW + 0.02, 1],
      [0.07, hubW + 0.028],
      [0, hubW + 0.03],
    ]
      .reverse()
      .reverse(),
    20,
    {},
  );
  g.m(MAT.PAINT, 3, o.seed || 0);
  //
  const cwSpan = o.cwSpan ?? 1.3;
  const cwDepth = o.cwDepth ?? 0.26;
  const cwOff = o.cwOff ?? 0.0;
  const cwA0 = Math.PI + cwOff - cwSpan / 2,
    cwA1 = Math.PI + cwOff + cwSpan / 2;
  //
  const spk = g.lod === 2 ? 0 : nSp;
  for (let i = 0; i < spk; i++) {
    const a = ((i + 0.5) / nSp) * TAU;
    //
    let da = ((((a - (Math.PI + cwOff)) % TAU) + TAU * 1.5) % TAU) - Math.PI;
    const inCW = Math.abs(da) < cwSpan / 2 - 0.05;
    const r0 = hubR - 0.02,
      r1 = inCW ? rimIn - cwDepth + 0.03 : rimIn + 0.01;
    if (r1 - r0 < 0.03) continue;
    spoke(g, a, r0, r1, o.spokeW ?? 0.05, w * 0.8, o.cast);
  }
  if (g.lod === 2) {
    //
    latheZ(
      g,
      [
        [rimIn, 0.0],
        [hubR, 0.0],
      ],
      16,
      {},
    );
    g.push(xfS(1, 1, -1));
    latheZ(
      g,
      [
        [rimIn, 0.0],
        [hubR, 0.0],
      ],
      16,
      {},
    );
    g.pop();
  }
  //
  counterweight(g, rimIn + 0.005, cwDepth, cwA0, cwA1, o.cast ? 0.068 : w * 0.95);
  if (o.cast && g.lod === 0) {
    //
    g.m(MAT.IRON, 0);
    for (let i = 1; i < 4; i++) {
      const a = cwA0 + ((cwA1 - cwA0) * i) / 4;
      g.rivet([Math.cos(a) * (rimIn - 0.06), Math.sin(a) * (rimIn - 0.06), 0.068], [0, 0, 1], 0.017);
    }
    g.m(MAT.PAINT, 3, o.seed || 0);
  }
  //
  const bossR = o.bossR ?? 0.12;
  const boss = hull2(
    [
      [0, 0, hubR * 0.95],
      [cr, 0, bossR],
    ],
    g.lod === 0 ? 20 : 10,
  );
  g.extrude(boss, -hubW + 0.01, hubW + 0.015, 0.012);
  //
  if (o.cast) crankPin(g, cr, hubW + 0.015, o.pinLen - hubW - 0.015, o.pinR, o.mainPin, true);
  else crankPin(g, cr, hubW + 0.015, o.pinLen ?? 0.2, o.pinR ?? 0.055, o.mainPin);
}

function spoke(g, a, r0, r1, sw, sd, cast) {
  const ca = Math.cos(a),
    sa = Math.sin(a);
  const n = g.lod === 0 ? 6 : 1;
  const sec = g.lod === 0 ? 8 : 4;
  const path = [];
  for (let i = 0; i <= n; i++) {
    const r = r0 + ((r1 - r0) * i) / n;
    path.push([ca * r, sa * r, 0]);
  }
  //
  const ring = [];
  for (let k = 0; k < sec; k++) {
    const t = (k / sec) * TAU + Math.PI / sec;
    ring.push([Math.cos(t), Math.sin(t)]);
  }
  const base = g.nv;
  const tx = -sa,
    ty = ca; //
  for (let i = 0; i <= n; i++) {
    const u = cast && n > 1 ? 0.5 - 0.5 * Math.cos((Math.PI * i) / n) : i / n;
    path[i] = [ca * (r0 + (r1 - r0) * u), sa * (r0 + (r1 - r0) * u), 0];
    let flare = g.lod === 0 ? Math.pow(1 - u, 6) * 0.9 + Math.pow(u, 8) * 0.7 : 0;
    //
    if (cast && g.lod === 0) {
      const s = r1 - r0;
      flare = 0.75 * Math.max(0, 1 - (u * s) / 0.11) ** 2 + 0.85 * Math.max(0, 1 - ((1 - u) * s) / 0.1) ** 2;
    }
    const wt = sw * (1.0 - 0.25 * u) * (1 + flare) * 0.5 * 1.15;
    const dt = sd * (1.0 - 0.15 * u) * (1 + flare * (cast ? 0.15 : 0.35));
    for (let k = 0; k <= sec; k++) {
      const [c, s] = ring[k % sec];
      //
      const px = path[i][0] + tx * c * wt,
        py = path[i][1] + ty * c * wt,
        pz = s * dt;
      const nx = (tx * c) / wt,
        ny = (ty * c) / wt,
        nz = s / dt;
      g.v([px, py, pz], [nx, ny, nz], u * (r1 - r0), (k / sec) * 0.2);
    }
  }
  const W = sec + 1;
  for (let i = 0; i < n; i++)
    for (let k = 0; k < sec; k++) {
      const q = base + i * W + k;
      g.quad(q, q + 1, q + W + 1, q + W);
    }
}

function counterweight(g, rOut, depth, a0, a1, hw) {
  const n = g.lod === 0 ? 14 : 6;
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push([Math.cos(a) * rOut, Math.sin(a) * rOut]);
  }
  //
  for (let i = n; i >= 0; i--) {
    const u = i / n;
    const a = a0 + (a1 - a0) * u;
    const d = depth * (0.55 + 0.45 * Math.sin(u * Math.PI));
    const r = rOut - d;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  g.extrude(pts, -hw, hw, 0.01, { crease: 40 });
}

/*                                           */
export function hull2(circles, n = 16) {
  const pts = [];
  for (const [x, y, r] of circles)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
    }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [],
    up = [];
  for (const p of pts) {
    while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop();
    lo.push(p);
  }
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop();
    up.push(p);
  }
  lo.pop();
  up.pop();
  return lo.concat(up);
}

function crankPin(g, cr, z0, L, r, main, heavy) {
  if (heavy) {
    g.m(MAT.STEEL, 1);
    g.push(xfT(cr, 0, 0));
    if (main)
      latheZ(
        g,
        [
          [r, z0 - 0.01, 1],
          [r, z0 + L, 1],
          [0, z0 + L],
        ],
        20,
      );
    else {
      //
      const c = r * 1.75,
        z = z0 + L;
      latheZ(
        g,
        [
          [r, z0 - 0.01, 1],
          [r, z, 1],
          [c, z, 1],
          [c, z + 0.016, 1],
          [c * 0.86, z + 0.026],
          [r * 0.7, z + 0.028],
        ],
        28,
      );
      latheZ(
        g,
        [
          [r * 0.72, z + 0.02, 1],
          [r * 0.72, z + 0.048, 1, 1],
          [r * 0.56, z + 0.055, 1],
          [0, z + 0.055],
        ],
        6,
        { crease: 20, minSeg: 6 },
      );
      g.m(MAT.IRON, 0);
      latheZ(
        g,
        [
          [r * 0.32, z + 0.05, 1],
          [r * 0.3, z + 0.062, 1],
          [0, z + 0.064],
        ],
        10,
      );
    }
    g.pop();
    return;
  }
  g.m(MAT.STEEL, 1);
  g.push(xfT(cr, 0, 0));
  //
  const prof = [
    [r * 1.35, z0, 1],
    [r * 1.35, z0 + 0.015, 1],
    [r, z0 + 0.02, 1],
    [r, z0 + L, 1],
    [r * 1.15, z0 + L + 0.005, 1],
    [r * 1.15, z0 + L + 0.02, 1],
  ];
  latheZ(g, prof, 20, {});
  g.m(MAT.IRON, 0);
  latheZ(
    g,
    [
      [r * 0.7, z0 + L + 0.02, 1],
      [r * 0.7, z0 + L + 0.05, 1, 1],
      [r * 0.55, z0 + L + 0.058, 1],
      [0, z0 + L + 0.058],
    ],
    6,
    { crease: 20, minSeg: 6 },
  );
  g.pop();
}

/*                                                                                       */
export function carWheel(g, R, o = {}) {
  const segs = o.segs ?? 40;
  const rIn = tyre(g, R, { segs, thick: 0.06 });
  g.m(MAT.IRON, o.rusty ? 1 : 0);
  g.tint(o.tint || [1, 1, 1]);
  if (o.spoked && g.lod < 2) {
    const w = 0.05;
    latheZ(
      g,
      [
        [rIn, w, 1],
        [rIn - 0.04, w, 0],
        [rIn - 0.05, w - 0.01],
        [rIn - 0.05, -w + 0.01],
        [rIn - 0.04, -w, 0],
        [rIn, -w, 1],
      ].reverse(),
      segs,
      { rRef: R },
    );
    latheZ(
      g,
      [
        [0.16, 0.08, 1],
        [0.17, 0.07],
        [0.17, -0.07],
        [0.16, -0.08, 1],
      ].reverse(),
      20,
      {},
    );
    latheZ(
      g,
      [
        [0, 0.085],
        [0.16, 0.08],
      ].reverse(),
      20,
      {},
    );
    const ns = o.spokes || 10;
    for (let i = 0; i < ns; i++) spoke(g, ((i + 0.5) / ns) * TAU, 0.15, rIn - 0.04, o.spokeW ?? 0.05, 0.035);
    g.m(MAT.IRON, 0);
    latheZ(
      g,
      [
        [0.08, 0.08],
        [0.075, 0.095],
        [0, 0.1],
      ]
        .reverse()
        .reverse(),
      16,
      {},
    );
    return;
  }
  //
  const hubR = 0.13;
  const prof = [];
  const n = g.lod === 0 ? 6 : 2;
  //
  const outer = [
    [rIn, 0.045, 1],
    [rIn - 0.02, 0.04],
  ];
  for (let i = 1; i <= n; i++) {
    const u = i / n;
    const r = rIn - 0.02 - (rIn - 0.02 - hubR - 0.02) * u;
    const z = 0.04 - Math.sin(u * Math.PI) * 0.035 - u * 0.01;
    outer.push([r, z]);
  }
  outer.push([hubR, 0.03], [hubR - 0.005, 0.075, 1], [0.06, 0.08], [0, 0.085]);
  latheZ(g, outer, segs, { rRef: R, crease: 50 });
  const inner = [
    [rIn, -0.045, 1],
    [rIn - 0.02, -0.04],
  ];
  for (let i = 1; i <= n; i++) {
    const u = i / n;
    const r = rIn - 0.02 - (rIn - 0.02 - hubR - 0.02) * u;
    const z = -0.04 - Math.sin(u * Math.PI) * 0.035 - u * 0.01 + 0.03 * u;
    inner.push([r, z]);
  }
  inner.push([hubR, -0.06], [hubR, -0.09, 1], [0.07, -0.09]);
  latheZ(g, inner.slice().reverse(), segs, { rRef: R, crease: 50 });
}

/*                                     */
export function axle(g, zHalf, r = 0.075, y = 0) {
  g.m(MAT.IRON, 0);
  latheZ(
    g,
    [
      [r, -zHalf],
      [r, zHalf],
    ],
    12,
    {},
  );
}

/*                                                                                               */
export function leafSpring(g, L, n, o = {}) {
  const t = o.t ?? 0.013,
    w = o.w ?? 0.1,
    camber = o.camber ?? 0.06;
  const leaves = g.lod === 0 ? n : g.lod === 1 ? Math.min(n, 4) : 1;
  const tt = (t * n) / leaves;
  const sg = o.flip ? -1 : 1;
  g.m(MAT.IRON, o.mat ?? 0);
  for (let i = 0; i < leaves; i++) {
    const len = i === 0 ? L : L * (1 - (i / leaves) * 0.8);
    const segs = g.lod === 0 ? 8 : 3;
    const path = [];
    for (let k = 0; k <= segs; k++) {
      const x = -len / 2 + (len * k) / segs;
      path.push([x, sg * (camber * (1 - ((2 * x) / L) ** 2) - i * tt), 0]);
    }
    const sec = [
      [-w / 2, -tt / 2 + 0.0008],
      [w / 2, -tt / 2 + 0.0008],
      [w / 2, tt / 2 - 0.0008],
      [-w / 2, tt / 2 - 0.0008],
    ];
    g.sweep(path, sec, { closedSec: true, up: [0, 1, 0], crease: 30 });
  }
  const bh = leaves * tt + 0.02;
  g.box([0, sg * (camber - (leaves - 1) * tt * 0.5), 0], [0.1, bh, w + 0.025], 0.006);
}

/*                                    */
export function coilSpring(g, r, y0, y1, turns = 5, wire = 0.015) {
  if (g.lod > 0) {
    g.m(MAT.IRON, 0);
    g.cyl(r, y0, y1, 8, { caps: true });
    return;
  }
  g.m(MAT.IRON, 0);
  const n = Math.ceil(turns * 10);
  const path = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const a = u * turns * TAU;
    path.push([Math.cos(a) * r, y0 + wire + (y1 - y0 - 2 * wire) * u, Math.sin(a) * r]);
  }
  g.tube(path, wire, 5, { caps: true });
}

/*                                     */
export function bolt(g, p, n, r = 0.015) {
  g.rivet(p, n, r, { hex: true, h: 0.9 });
}

/*                                                                                                        */
export function coupler(g, len = 0.75, o = {}) {
  g.m(MAT.IRON, 1);
  g.tint(o.tint || [0.9, 0.85, 0.8]);
  const hz = 0.0;
  //
  g.box([len * 0.5 - 0.08, 0, 0], [len - 0.16, 0.13, 0.13], 0.01);
  //
  const hx = len - 0.17;
  g.push(xfT(hx, 0, 0));
  //
  const head = [
    [-0.05, -0.09],
    [0.05, -0.16],
    [0.17, -0.17],
    [0.2, -0.12],
    [0.16, -0.08],
    [0.12, -0.02],
    [0.12, 0.06],
    [0.2, 0.1],
    [0.22, 0.15],
    [0.17, 0.17],
    [0.05, 0.16],
    [-0.05, 0.09],
  ];
  g.push(xfRX(Math.PI / 2)); //
  g.extrude(
    head.map((p) => [p[0], p[1]]),
    -0.14,
    0.14,
    0.015,
  );
  g.pop();
  //
  g.m(MAT.IRON, 0);
  g.push(xfRX(Math.PI / 2));
  const kn = [
    [0.1, 0.0],
    [0.2, -0.02],
    [0.27, 0.03],
    [0.26, 0.1],
    [0.2, 0.12],
    [0.13, 0.08],
  ];
  g.extrude(kn, -0.12, 0.12, 0.012);
  g.pop();
  //
  g.m(MAT.STEEL, 1);
  g.push(xfT(0.15, 0, 0.07));
  g.cyl(0.022, -0.16, 0.17, 8);
  g.pop();
  //
  g.push(xfT(0.05, 0.14, -0.02));
  g.cyl(0.015, 0, 0.06, 6);
  g.pop();
  g.pop();
  g.tint([1, 1, 1]);
}

/*                                                                                         */
export function airHose(g, p, dirX, len = 0.55, o = {}) {
  g.m(MAT.RUBBER, 0);
  const pts = [];
  const n = 8;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    pts.push([
      p[0] + dirX * (0.12 * Math.sin(u * 1.8) + u * 0.12),
      p[1] - len * u + 0.08 * u * u,
      p[2] + (o.dz ?? -0.1) * u * u,
    ]);
  }
  //
  const hb = g.extras?.find((e) => e.name === 'hose'),
    near = hb && Math.abs(hb.pivot[0] - p[0]) < 0.3;
  g.loose(
    near ? 'hose' : '',
    () => {
      g.tube(pts, 0.022, 7);
      //
      g.m(MAT.IRON, 1);
      const e = pts[n];
      g.push(xfT(e[0], e[1], e[2]));
      g.box([0, -0.02, 0], [0.06, 0.07, 0.05], 0.01);
      g.pop();
    },
    (r) => Math.max(0, (p[1] - r[1]) / len) ** 1.3,
  );
  //
  g.m(MAT.IRON, 0);
  g.push(xfT(p[0], p[1], p[2]));
  g.box([0, 0.02, 0], [0.07, 0.06, 0.06], 0.01);
  g.pop();
  g.m(MAT.PAINT, 0);
  g.tint(0.6, 0.08, 0.05);
  g.push(xfT(p[0], p[1] + 0.06, p[2]));
  g.box([0.04, 0, 0], [0.1, 0.015, 0.02], 0.003);
  g.pop();
  g.tint([1, 1, 1]);
}

/*                                                              */
export function grabIrons(g, a, b, n, d = 0.06, r = 0.01) {
  const p1 = madd(a, n, d),
    p2 = madd(b, n, d);
  g.pipe([a, p1, p2, b], r, 0.025, 6);
}

/*                                                                                  */
export function ladder(g, x, y0, y1, z, w = 0.45, rungs = 5, o = {}) {
  g.m(MAT.IRON, o.mat ?? 1);
  const sx = w / 2;
  for (const s of [-1, 1]) g.box([x + s * sx, (y0 + y1) / 2, z], [0.05, y1 - y0, 0.012], 0.003);
  for (let i = 0; i < rungs; i++) {
    const y = y0 + 0.15 + ((y1 - y0 - 0.3) * i) / Math.max(1, rungs - 1);
    g.rod([x - sx, y, z + 0.03], [x + sx, y, z + 0.03], 0.011, 6);
    if (g.lod === 0) for (const s of [-1, 1]) g.rod([x + s * sx, y, z], [x + s * sx, y, z + 0.03], 0.01, 4);
  }
}

//
/* 
                                                                                                          
                                                                                                   
                                     
 */
export function truckFrame(g, wb, R, kind = 'cast', o = {}) {
  const zs = 1.0; //
  const ay = R; //
  g.sides((side) => {
    g.push(xfT(0, 0, zs));
    if (kind === 'archbar') archbarSide(g, wb, ay);
    else if (kind === 'coach') coachSide(g, wb, ay, o);
    else castSide(g, wb, ay);
    //
    for (const sx of [-1, 1]) {
      const x = (sx * wb) / 2;
      g.m(MAT.IRON, 0);
      g.tint(0.9, 0.85, 0.8);
      g.box([x, ay, 0.0], [0.26, 0.3, 0.2], 0.02);
      g.box([x, ay + 0.02, 0.11], [0.2, 0.22, 0.04], 0.015); //
      g.m(MAT.IRON, 1);
      g.box([x, ay + 0.155, 0.0], [0.3, 0.03, 0.22], 0.005);
      if (g.lod === 0) {
        bolt(g, [x, ay + 0.05, 0.135], [0, 0, 1], 0.018);
      }
      g.tint([1, 1, 1]);
    }
    g.pop();
  });
  //
  g.m(MAT.IRON, kind === 'coach' ? 0 : 1);
  g.tint(0.8, 0.75, 0.7);
  const by = kind === 'coach' ? ay + 0.28 : ay + 0.2;
  g.box([0, by, 0], [0.32, 0.2, 2.1], 0.02);
  g.cyl(0.18, by + 0.1, by + 0.14, 16);
  //
  if (kind !== 'coach') {
    g.box([0, ay - 0.17, 0], [0.3, 0.03, 1.9], 0.005);
    for (const sz of [-1, 1])
      for (const dx of [-0.08, 0.08])
        for (const dz of [-0.07, 0.07]) {
          if (g.lod > 0 && dz > 0) continue;
          g.push(xfT(dx, 0, sz * zs + dz));
          coilSpring(g, 0.055, ay - 0.155, by - 0.1, 4, 0.014);
          g.pop();
        }
  }
  //
  g.m(MAT.IRON, 1);
  for (const sx of [-1, 1]) {
    const x = sx * (wb / 2 - R - 0.06) * (kind === 'coach' ? 1 : 1);
    const bx = sx > 0 ? wb / 2 - R - 0.07 : -wb / 2 + R + 0.07;
    g.box([bx, ay - 0.05, 0], [0.06, 0.1, 1.75], 0.01);
    for (const sz of [-1, 1]) {
      g.push(xfT(bx + sx * 0.02, ay - 0.02, sz * RAIL_C));
      g.box([0, 0, 0], [0.07, 0.32, 0.08], 0.015);
      g.pop();
      g.rod([bx, ay, sz * 0.6], [bx * 0.6, ay + 0.25, sz * 0.6], 0.012, 5);
    }
  }
  g.tint([1, 1, 1]);
}

function archbarSide(g, wb, ay) {
  g.m(MAT.IRON, 1);
  g.tint(0.85, 0.8, 0.75);
  const h = wb / 2;
  const t = 0.035,
    w = 0.12;
  //
  const top = [
    [-h - 0.17, ay + 0.17],
    [-h + 0.17, ay + 0.17],
    [-0.3, ay + 0.36],
    [0.3, ay + 0.36],
    [h - 0.17, ay + 0.17],
    [h + 0.17, ay + 0.17],
  ];
  const bot = [
    [-h - 0.17, ay - 0.17],
    [-h + 0.17, ay - 0.17],
    [-0.3, ay - 0.2],
    [0.3, ay - 0.2],
    [h - 0.17, ay - 0.17],
    [h + 0.17, ay - 0.17],
  ];
  const tie = [
    [-h - 0.17, ay - 0.2],
    [h + 0.17, ay - 0.2],
  ];
  for (const path of [top, bot])
    g.sweep(
      path.map((p) => [p[0], p[1], 0]),
      [
        [-w / 2, -t / 2],
        [w / 2, -t / 2],
        [w / 2, t / 2],
        [-w / 2, t / 2],
      ],
      { closedSec: true, up: [0, 1, 0] },
    );
  g.sweep(
    tie.map((p) => [p[0], p[1] - 0.0, 0]),
    [
      [-w / 2, -t / 2],
      [w / 2, -t / 2],
      [w / 2, t / 2],
      [-w / 2, t / 2],
    ],
    { closedSec: true },
  );
  //
  for (const sx of [-1, 1]) {
    g.box([sx * 0.24, ay + 0.08, 0], [0.07, 0.56, 0.1], 0.01);
    g.m(MAT.IRON, 0);
    g.rod([sx * 0.24, ay - 0.24, 0], [sx * 0.24, ay + 0.42, 0], 0.016, 6);
    if (g.lod === 0) {
      bolt(g, [sx * 0.24, ay + 0.38, 0], [0, 1, 0], 0.03);
      bolt(g, [sx * 0.24, ay - 0.22, 0], [0, -1, 0], 0.03);
    }
    for (const dx of [-0.1, 0.1]) bolt(g, [sx * (h + dx * 0.9), ay + 0.19, 0], [0, 1, 0], 0.022);
    g.m(MAT.IRON, 1);
  }
  g.tint([1, 1, 1]);
}

function castSide(g, wb, ay) {
  g.m(MAT.IRON, 1);
  g.tint(0.75, 0.7, 0.66);
  const h = wb / 2;
  //
  const top = [
    [-h - 0.16, ay + 0.15],
    [h + 0.16, ay + 0.15],
    [h + 0.16, ay + 0.24],
    [h - 0.2, ay + 0.26],
    [0.32, ay + 0.36],
    [-0.32, ay + 0.36],
    [-h + 0.2, ay + 0.26],
    [-h - 0.16, ay + 0.24],
  ];
  g.extrude(top, -0.06, 0.06, 0.015);
  //
  for (const sx of [-1, 1]) {
    const diag = [
      [sx * (h - 0.12), ay + 0.16],
      [sx * (h - 0.25), ay + 0.16],
      [sx * 0.22, ay - 0.2],
      [sx * 0.32, ay - 0.24],
      [sx * (h - 0.1), ay - 0.05],
    ];
    g.extrude(sx > 0 ? diag : diag.slice().reverse(), -0.05, 0.05, 0.012);
    g.box([sx * 0.27, ay + 0.06, 0], [0.08, 0.5, 0.11], 0.015);
    //
    g.box([sx * (h + 0.15), ay + 0.02, 0], [0.04, 0.3, 0.12], 0.01);
    g.box([sx * (h - 0.15), ay + 0.02, 0], [0.04, 0.3, 0.12], 0.01);
  }
  g.box([0, ay - 0.22, 0], [0.66, 0.08, 0.13], 0.015);
  g.tint([1, 1, 1]);
}

function coachSide(g, wb, ay, o) {
  //
  g.m(MAT.PAINT, 1);
  g.tint(o.paint || [0.1, 0.1, 0.1]);
  const h = wb / 2;
  const fr = [
    [-h - 0.35, ay + 0.12],
    [h + 0.35, ay + 0.12],
    [h + 0.35, ay + 0.36],
    [-h - 0.35, ay + 0.36],
  ];
  g.extrude(fr, -0.025, 0.025, 0.01);
  //
  g.box([0, ay + 0.37, 0], [wb + 0.75, 0.025, 0.14], 0.005);
  for (const sx of [-1, 1]) {
    //
    for (const dx of [-0.17, 0.17]) g.box([sx * h + dx, ay + 0.0, 0], [0.06, 0.42, 0.1], 0.01);
    g.box([sx * h, ay - 0.2, 0], [0.42, 0.04, 0.08], 0.005);
  }
  //
  g.m(MAT.IRON, 0);
  const eq = [
    [-h, ay - 0.08],
    [-h + 0.3, ay - 0.2],
    [h - 0.3, ay - 0.2],
    [h, ay - 0.08],
  ];
  g.sweep(
    eq.map((p) => [p[0], p[1], -0.07]),
    [
      [-0.03, -0.05],
      [0.03, -0.05],
      [0.03, 0.05],
      [-0.03, 0.05],
    ],
    { closedSec: true },
  );
  for (const sx of [-1, 1]) {
    g.push(xfT(sx * (h - 0.42), 0, -0.07));
    coilSpring(g, 0.07, ay - 0.15, ay + 0.12, 5, 0.016);
    g.pop();
  }
  //
  g.push(xfT(0, ay + 0.05, 0.0));
  leafSpring(g, 0.9, 6, { camber: 0.07, w: 0.12, t: 0.012 });
  g.pop();
  g.tint([1, 1, 1]);
}
