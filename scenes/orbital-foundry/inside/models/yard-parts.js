//
//
//
import {
  Geo,
  VS,
  T,
  M,
  RX,
  RY,
  RZ,
  S,
  basis,
  cbox,
  rbox,
  box,
  rod,
  tube,
  cyl,
  lathe,
  beam,
  extrude,
  profRect,
  profI,
  profC,
  profL,
  profT,
  sphere,
  torus,
  poly,
  quadN,
  filletPath,
  sagPath,
  bezier,
  add,
  sub,
  mul,
  madd,
  norm,
  cross,
  len,
  dist,
  lerp3,
  frameX,
  frameY,
  frameZ,
  TAU,
  X,
  Y,
  Z,
  patch,
} from './yard-geo.js';
import { boxTruss, triTruss, planarTruss, member } from './yard-truss.js';

const PI = Math.PI;

//
//
export function latheAlong(g, o, dir, prof, segs, opts) {
  g.with(frameY(dir, o, Math.abs(dir[0]) < 0.9 ? X : Z), () => lathe(g, prof, segs, opts));
}
export function cylAlong(g, a, b, r, segs, o = {}) {
  const d = sub(b, a),
    l = len(d);
  g.with(frameY(d, a, Math.abs(d[0] / l) < 0.9 ? X : Z), () => cyl(g, r, 0, l, segs, o));
}
//
export function pipe(g, pts, r, sides = 8, bend = r * 3, segs = 4) {
  tube(g, filletPath(pts, bend, segs), r, sides, { caps: false });
}
//
export function flange(g, p, dir, r, segs = 12) {
  latheAlong(
    g,
    p,
    dir,
    [
      [r * 0.98, -r * 0.35],
      [r * 1.55, -r * 0.35],
      [r * 1.6, -r * 0.25],
      [r * 1.6, r * 0.25],
      [r * 1.55, r * 0.35],
      [r * 0.98, r * 0.35],
    ],
    segs,
    { crease: 0.5 },
  );
}

//
//
//
export function hazardStripes(gh, w, h, o = {}) {
  const pitch = o.pitch || 0.5;
  const t = o.t || 0.015;
  const k = 0.12 / pitch;
  const n0 = gh.nv;
  box(gh, w, h, t, [0, 0, t / 2], 32);
  for (let i = n0; i < gh.nv; i++) {
    gh.v[i * VS + 6] *= k;
    gh.v[i * VS + 7] *= k;
  }
}

//
//
export function guardRail(g, gt, L, lod, o = {}) {
  const h = o.h || 1.07,
    r = o.r || 0.024;
  const n = Math.max(1, Math.round(L / (o.post || 1.6)));
  const sides = lod === 0 ? 6 : 4;
  if (lod >= 2) {
    box(g, L, 0.05, 0.05, [L / 2, h, 0]);
    return;
  }
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * L;
    rod(g, [x, 0, 0], [x, h, 0], r * 1.1, sides);
    if (lod === 0) box(g, 0.12, 0.015, 0.12, [x, 0.0075, 0]);
  }
  rod(g, [0, h, 0], [L, h, 0], r, sides);
  rod(g, [0, h * 0.52, 0], [L, h * 0.52, 0], r * 0.85, sides);
  if (gt && lod === 0) box(gt, L, 0.1, 0.012, [L / 2, 0.05, 0.03]);
}

//
export function handrail(g, L, lod, o = {}) {
  const st = o.standoff || 0.1,
    r = 0.018;
  if (lod >= 1) {
    box(g, L, 0.035, 0.035, [0, st, 0]);
    return;
  }
  const path = filletPath(
    [
      [-L / 2, 0, 0],
      [-L / 2, st, 0],
      [L / 2, st, 0],
      [L / 2, 0, 0],
    ],
    0.04,
    3,
  );
  tube(g, path, r, 6, { caps: false });
  for (const s of [-1, 1]) g.with(T((s * L) / 2, 0, 0), () => cyl(g, 0.035, 0, 0.015, 8));
}

//
export function deckSegment(gd, gf, L, w, lod, o = {}) {
  const th = o.th || 0.06;
  //
  gd.uvOff = [L / 2, w / 2]; //
  box(gd, L, th, w, [L / 2, -th / 2, 0]);
  gd.uvOff = [0, 0];
  if (lod >= 2) return;
  //
  for (const s of [-1, 1]) {
    extrude(
      gf,
      profC(0.08, 0.2, 0.012).map((p) => [p[0] * s, p[1]]),
      [0, -0.1, s * (w / 2 + 0.04)],
      [L, -0.1, s * (w / 2 + 0.04)],
      { up: Y, caps: true },
    );
  }
  //
  const nj = Math.max(1, Math.round(L / 1.5));
  for (let i = 0; i <= nj; i++) {
    const x = Math.min(L - 0.05, Math.max(0.05, (i / nj) * L));
    box(gf, 0.06, 0.14, w, [x, -th - 0.07, 0]);
  }
}

//
//
export function floodHead(gh, gl, s, lod, o = {}) {
  const w = 0.9 * s,
    h = 0.6 * s,
    d = 0.45 * s;
  if (lod >= 2) {
    box(gh, w, h, d, [0, 0, 0]);
    box(gl, w * 0.8, h * 0.7, 0.02, [0, 0, d / 2 + 0.01], 32);
    return;
  }
  cbox(gh, w, h, d, 0.04 * s, [0, 0, 0]);
  //
  box(gh, w * 1.02, 0.03 * s, 0.25 * s, [0, h / 2 + 0.0, d / 2 + 0.1 * s]);
  //
  box(gl, w * 0.82, h * 0.68, 0.03, [0, -0.02 * s, d / 2 + 0.005], 32);
  //
  if (lod === 0)
    for (let i = 0; i < 5; i++) box(gh, 0.02 * s, h * 0.8, 0.12 * s, [(-0.4 + i * 0.2) * w, 0, -d / 2 - 0.06 * s]);
  //
  for (const sx of [-1, 1]) box(gh, 0.04 * s, h * 0.7, 0.08 * s, [sx * (w / 2 + 0.04 * s), -h * 0.15, 0]);
  box(gh, w + 0.12 * s, 0.05 * s, 0.08 * s, [0, -h * 0.5 - 0.02, 0]);
}

//
export function beacon(gh, gl, s, lod) {
  cyl(gh, 0.12 * s, 0, 0.1 * s, lod ? 6 : 10, { ch: 0.01 * s });
  if (lod >= 2) {
    box(gl, 0.16 * s, 0.16 * s, 0.16 * s, [0, 0.18 * s, 0]);
    return;
  }
  sphere(gl, 0.1 * s, lod ? 6 : 10, lod ? 4 : 6, [0, 0.17 * s, 0], 1.1);
}

//
//
export function rcsQuad(gb, gn, s, lod) {
  const b = 0.5 * s;
  if (lod >= 2) {
    box(gb, b * 1.6, b * 0.8, b * 1.6, [0, b * 0.4, 0]);
    return;
  }
  cbox(gb, b * 1.2, b * 0.7, b * 1.2, 0.05 * s, [0, b * 0.35, 0]);
  cbox(gb, b * 0.7, b * 0.25, b * 0.7, 0.03 * s, [0, b * 0.82, 0]);
  const segs = lod ? 6 : 10;
  for (let k = 0; k < 4; k++) {
    const a = (k * PI) / 2;
    const d = [Math.cos(a), 0, Math.sin(a)];
    const o = [d[0] * b * 0.6, b * 0.38, d[2] * b * 0.6];
    const prof = [
      [0.05 * s, 0],
      [0.06 * s, 0.05 * s],
      [0.07 * s, 0.1 * s],
      [0.13 * s, 0.32 * s],
      [0.12 * s, 0.32 * s],
      [0.06 * s, 0.12 * s],
    ];
    latheAlong(gn, o, d, prof, segs, { crease: 0.7 });
  }
  //
  latheAlong(
    gn,
    [0, b * 0.94, 0],
    Y,
    [
      [0.05 * s, 0],
      [0.06 * s, 0.06 * s],
      [0.12 * s, 0.28 * s],
      [0.11 * s, 0.28 * s],
      [0.05 * s, 0.1 * s],
    ],
    segs,
    { crease: 0.7 },
  );
}

//
export function dishAntenna(gd, gf, R, lod, o = {}) {
  //
  const depth = R * (o.depth || 0.28);
  const segs = lod === 0 ? 32 : lod === 1 ? 16 : 10;
  const rings = lod === 0 ? 8 : lod === 1 ? 4 : 2;
  const prof = [],
    back = [];
  for (let i = 0; i <= rings; i++) {
    const r = (R * i) / rings;
    prof.push([r, depth * (r / R) ** 2]);
  }
  //
  const front = prof.slice().reverse();
  lathe(gd, front, segs, { crease: 1.2 });
  for (let i = 0; i <= rings; i++) {
    const r = (R * i) / rings;
    back.push([r, depth * (r / R) ** 2 - 0.04 * R - 0.02]);
  }
  lathe(gd, back, segs, { crease: 1.2 });
  //
  lathe(
    gd,
    [
      [R, depth - 0.04 * R - 0.02],
      [R + 0.02 * R, depth - 0.02 * R],
      [R, depth],
    ],
    segs,
    { crease: 0.5 },
  );
  if (lod >= 2) return;
  //
  const f = (R * R) / (4 * depth);
  for (let k = 0; k < 3; k++) {
    const a = (k * TAU) / 3;
    rod(gf, [Math.cos(a) * R * 0.8, depth * 0.64, Math.sin(a) * R * 0.8], [0, f, 0], R * 0.012, 5);
  }
  cyl(gf, R * 0.06, f - R * 0.08, f + R * 0.05, 10, { ch: R * 0.01 });
  //
  if (lod === 0)
    for (let k = 0; k < 8; k++) {
      const a = (k * TAU) / 8;
      const pts = [];
      for (let i = 1; i <= 6; i++) {
        const r = (R * i) / 6;
        pts.push([Math.cos(a) * r, depth * (r / R) ** 2 - 0.05 * R - 0.03, Math.sin(a) * r]);
      }
      tube(gf, pts, R * 0.012, 4);
    }
  cyl(gf, R * 0.15, -R * 0.25, -0.02, 12, { ch: 0.02 });
}

export function whipAntenna(g, h, lod) {
  cyl(g, 0.08, 0, 0.3, lod ? 5 : 8, { ch: 0.01 });
  rod(g, [0, 0.3, 0], [0, h, 0], 0.015, lod ? 3 : 5);
  if (!lod) sphere(g, 0.03, 6, 4, [0, h, 0]);
}

export function yagiAntenna(g, L, lod) {
  rod(g, [0, 0, 0], [L, 0, 0], 0.025, lod ? 4 : 6);
  const n = lod ? 4 : 9;
  for (let i = 0; i < n; i++) {
    const x = L * (0.1 + (0.85 * i) / (n - 1));
    const w = 0.9 - (0.5 * i) / (n - 1);
    rod(g, [x, -w / 2, 0], [x, w / 2, 0], 0.012, 4);
  }
}

//
//
export function tankProfile(r, L, domeK = 0.5, n = 8) {
  const prof = [];
  for (let i = 0; i <= n; i++) {
    const a = -PI / 2 + ((PI / 2) * i) / n;
    prof.push([Math.max(0, Math.cos(a) * r), -L / 2 + Math.sin(a) * r * domeK]);
  }
  for (let i = 0; i <= n; i++) {
    const a = ((PI / 2) * i) / n;
    prof.push([Math.max(0, Math.cos(a) * r), L / 2 + Math.sin(a) * r * domeK]);
  }
  prof[0][0] = 0;
  prof[prof.length - 1][0] = 0;
  return prof;
}
export function tank(g, r, L, lod, o = {}) {
  const segs = lod === 0 ? o.segs || 32 : lod === 1 ? 16 : 10;
  const n = lod === 0 ? 8 : lod === 1 ? 4 : 3;
  lathe(g, tankProfile(r, L, o.domeK ?? 0.5, n), segs, { crease: 1.2 });
}
//
export function sphereTank(g, gb, r, lod) {
  const segs = lod === 0 ? 32 : lod === 1 ? 16 : 10;
  sphere(g, r, segs, segs / 2);
  if (gb && lod < 2)
    lathe(
      gb,
      [
        [r * 0.995, -r * 0.06],
        [r * 1.025, -r * 0.05],
        [r * 1.025, r * 0.05],
        [r * 0.995, r * 0.06],
      ],
      segs,
      { crease: 0.5 },
    );
}

//
export function junctionBox(g, gd, w, h, d, lod, o = {}) {
  //
  if (lod >= 2) {
    box(g, w, d, h, [0, d / 2, 0], 8);
    return;
  }
  cbox(g, w, d, h, Math.min(w, h, d) * 0.08, [0, d / 2, 0]);
  if (lod === 0) {
    //
    box(gd || g, w * 0.9, 0.02, h * 0.9, [0, d + 0.01, 0], 8);
    for (const s of [-1, 1]) box(gd || g, 0.06, 0.05, 0.1, [s * w * 0.3, d + 0.02, h * 0.46]);
    const gg = gd || g;
    gg.with(M(T(w / 2 - 0.01, d / 2, 0), RZ(-PI / 2)), () => cyl(gg, Math.min(w, h) * 0.12, 0, 0.18, 8));
  }
}

export function equipmentRack(g, gd, w, h, d, lod, rnd) {
  //
  cbox(g, w, d, h, 0.03, [0, d / 2, 0]);
  if (lod >= 1) return;
  const n = 2 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const zz = -h / 2 + ((i + 0.5) * h) / n;
    box(gd, w * 0.8, 0.03, (h / n) * 0.7, [0, d + 0.015, zz], 8);
    if (rnd() < 0.5)
      for (let k = 0; k < 4; k++) box(gd, w * 0.6, 0.02, 0.02, [0, d + 0.04, zz - (h / n) * 0.25 + k * 0.05]);
  }
}

//
export function ventGrille(g, gd, w, h, lod) {
  cbox(g, w, 0.08, h, 0.015, [0, 0.04, 0]);
  if (lod >= 1) return;
  const n = Math.max(2, Math.floor(h / 0.08));
  for (let i = 0; i < n; i++) {
    const z = -h / 2 + ((i + 0.5) * h) / n;
    g.with(M(T(0, 0.09, z), RX(0.6)), () => box(gd, w * 0.86, 0.012, (h / n) * 0.9));
  }
}

//
export function hatch(g, gd, r, lod) {
  const segs = lod === 0 ? 24 : lod === 1 ? 12 : 8;
  lathe(
    g,
    [
      [r * 1.25, 0],
      [r * 1.25, 0.06],
      [r * 1.15, 0.1],
      [r * 1.05, 0.1],
      [r * 1.05, 0.14],
      [r * 0.9, 0.16],
      [0, 0.17],
    ],
    segs,
    { crease: 0.5 },
  );
  if (lod >= 1) return;
  //
  for (let k = 0; k < 6; k++) {
    const a = (k * TAU) / 6;
    g.with(M(RY(-a), T(r * 1.12, 0.1, 0)), () => cbox(gd, 0.08, 0.06, 0.16, 0.01, [0, 0.03, 0]));
  }
  //
  tube(
    gd,
    filletPath(
      [
        [-r * 0.3, 0.16, 0],
        [-r * 0.3, 0.24, 0],
        [r * 0.3, 0.24, 0],
        [r * 0.3, 0.16, 0],
      ],
      0.03,
      2,
    ),
    0.015,
    5,
  );
}

//
export function dockingPort(g, gd, gp, r, lod) {
  const segs = lod === 0 ? 40 : lod === 1 ? 20 : 12;
  lathe(
    g,
    [
      [r * 1.3, 0],
      [r * 1.3, r * 0.25],
      [r * 1.15, r * 0.45],
      [r * 1.12, r * 0.9],
      [r * 1.18, r * 0.95],
      [r * 1.18, r * 1.05],
      [r * 0.95, r * 1.08],
      [r * 0.85, r * 1.0],
      [r * 0.8, r * 0.6],
      [0, r * 0.6],
    ],
    segs,
    { crease: 0.5 },
  );
  if (lod >= 2) return;
  //
  lathe(
    gd,
    [
      [r * 0.98, r * 1.08],
      [r * 1.08, r * 1.1],
      [r * 1.08, r * 1.22],
      [r * 0.98, r * 1.22],
      [r * 0.98, r * 1.08],
    ],
    segs,
    { crease: 0.5 },
  );
  for (let k = 0; k < 3; k++) {
    const a = (k * TAU) / 3;
    g.with(RY(-a), () => {
      //
      const pts = [
        [r * 1.0, r * 1.2, -r * 0.32],
        [r * 1.0, r * 1.2, r * 0.32],
        [r * 0.78, r * 1.75, r * 0.12],
        [r * 0.78, r * 1.75, -r * 0.12],
      ];
      const t = r * 0.04;
      const off = (p) => [p[0] + t, p[1], p[2]];
      quadN(gp, pts[0], pts[1], pts[2], pts[3], [1, 0.3, 0]);
      quadN(gp, off(pts[0]), off(pts[1]), off(pts[2]), off(pts[3]), [1, 0.3, 0]);
      for (let i = 0; i < 4; i++) {
        const a2 = pts[i],
          b2 = pts[(i + 1) % 4];
        quadN(gp, a2, b2, off(b2), off(a2), sub(lerp3(a2, b2, 0.5), [r * 0.9, r * 1.45, 0]));
      }
    });
  }
  //
  if (lod === 0)
    for (let k = 0; k < 3; k++) {
      const a = ((k + 0.5) * TAU) / 3;
      g.with(M(RY(-a), T(r * 1.2, r * 0.98, 0)), () => {
        cbox(gd, r * 0.16, r * 0.34, r * 0.36, r * 0.03, [0, 0, 0]);
        cbox(gd, r * 0.24, r * 0.08, r * 0.22, r * 0.02, [-r * 0.1, r * 0.27, 0]);
        cbox(gd, r * 0.08, r * 0.16, r * 0.22, r * 0.02, [0, r * 0.2, 0]);
      });
    }
}

//
export function grapple(g, gd, s, lod) {
  cyl(g, 0.3 * s, 0, 0.05 * s, lod ? 8 : 16, { ch: 0.01 * s });
  if (lod >= 2) return;
  rod(gd, [0, 0.05 * s, 0], [0, 0.4 * s, 0], 0.025 * s, 6);
  sphere(gd, 0.05 * s, 8, 4, [0, 0.42 * s, 0]);
  if (lod === 0)
    for (let k = 0; k < 3; k++) {
      const a = (k * TAU) / 3;
      g.with(RY(-a), () => cbox(gd, 0.12 * s, 0.08 * s, 0.06 * s, 0.01, [0.18 * s, 0.08 * s, 0]));
    }
}

//
export function cableTray(gt, gc, L, w, lod, o = {}) {
  const h = o.h || 0.15;
  if (lod >= 2) {
    box(gt, L, h, w, [L / 2, h / 2, 0]);
    return;
  }
  //
  for (const s of [-1, 1]) box(gt, L, h, 0.02, [L / 2, h / 2, (s * w) / 2]);
  if (lod === 0) {
    const n = Math.floor(L / 0.3);
    for (let i = 0; i <= n; i++) box(gt, 0.03, 0.02, w, [(i * L) / n, 0.01, 0]);
  } else box(gt, L, 0.02, w, [L / 2, 0.01, 0]);
  //
  const nc = o.n || 4;
  for (let k = 0; k < nc; k++) {
    const z = -w / 2 + ((k + 0.5) * w) / nc;
    const r = (w / nc) * (0.32 + (0.12 * ((k * 7) % 3)) / 2);
    if (lod === 0) rod(gc[k % gc.length], [0, r + 0.02, z], [L, r + 0.02, z], r, 6);
    else if (k % 2 === 0) box(gc[k % gc.length], L, r * 2, r * 3.6, [L / 2, r + 0.02, z + r]);
  }
}

//
export function pipeRun(gp, gs, L, pipes, lod, o = {}) {
  //
  for (const p of pipes) rod(gp[p.m || 0], [0, p.y, p.z], [L, p.y, p.z], p.r, lod === 0 ? 10 : lod === 1 ? 6 : 4);
  if (lod >= 2) return;
  const n = Math.max(1, Math.round(L / (o.support || 3)));
  let zmin = Infinity,
    zmax = -Infinity,
    ymax = 0;
  for (const p of pipes) {
    zmin = Math.min(zmin, p.z - p.r);
    zmax = Math.max(zmax, p.z + p.r);
    ymax = Math.max(ymax, p.y + p.r);
  }
  for (let i = 0; i <= n; i++) {
    const x = Math.min(L - 0.1, Math.max(0.1, (i * L) / n));
    box(gs, 0.08, 0.08, zmax - zmin + 0.2, [x, -0.04, (zmin + zmax) / 2]);
    for (const p of pipes) box(gs, 0.06, p.y, 0.04, [x, p.y / 2 - 0.0, p.z]);
    if (lod === 0)
      for (const p of pipes)
        gp[p.m || 0].with(M(T(x, p.y, p.z), RZ(-PI / 2)), () =>
          lathe(
            gp[p.m || 0],
            [
              [p.r * 1.02, -0.05],
              [p.r * 1.18, -0.05],
              [p.r * 1.18, 0.05],
              [p.r * 1.02, 0.05],
            ],
            10,
            { crease: 0.5 },
          ),
        );
  }
}

//
export function ladder(g, h, lod, w = 0.45) {
  for (const s of [-1, 1]) box(g, 0.05, h, 0.015, [(s * w) / 2, h / 2, 0]);
  if (lod >= 2) return;
  const n = Math.floor(h / 0.3);
  for (let i = 1; i < n; i++) rod(g, [-w / 2, i * 0.3, 0], [w / 2, i * 0.3, 0], 0.014, lod ? 3 : 5);
}

//
export function labelPlate(g, w, h, lod) {
  box(g, w, 0.01, h, [0, 0.005, 0], 8);
}
