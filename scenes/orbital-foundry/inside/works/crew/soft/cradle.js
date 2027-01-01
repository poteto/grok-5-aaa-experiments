import * as __fm from '../../../join-fast/motion/setup.js';

import { qrot } from '../skel.js';
import { TAU, clamp, mix, smooth, Mesh, softMesh, noise, gauss, sexp } from './core.js';
import { ALL } from './mats.js';
import { SPEC } from './spec.js';
import { ON } from './payload-surf.js';
import { cover } from './payload-detail.js';
const D = SPEC.deployer,
  hy = SPEC.size[1] / 2;
const Q = D.quat,
  QI = [-Q[0], -Q[1], -Q[2], Q[3]];
export const CRADLE = {
  stroke: 0.14,
  give: 0.22,
  under: 0.085,
  base: -0.08,
  springY0: -0.19,
  springY1: -0.045,
  springR: 0.032,
  wire: 0.007,
};

const deg = Math.PI / 180;
export const PADS = [
  { a: 90 * deg, r: 0.35, hr: 0.115, ht: 0.2, lean: 0.1, seed: 1 },
  { a: -12 * deg, r: 0.37, hr: 0.105, ht: 0.17, lean: 0.09, seed: 2 },
  { a: 192 * deg, r: 0.37, hr: 0.105, ht: 0.17, lean: 0.09, seed: 3 },
  { a: 270 * deg, r: 0.35, hr: 0.115, ht: 0.2, lean: 0.1, seed: 4 },
];
export const SPRINGS = [0, 1, 2, 3, 4, 5].map((i) => {
  const a = ((i + 0.5) / 6) * TAU;
  return [Math.cos(a) * 0.18, Math.sin(a) * 0.18];
});
/*                                                                                                  */
export function gapOf(st) {
  const s = st?.sat;
  if (!s?.pos) return (+st?.clamp || 0) > 0.5 ? 0 : Infinity;
  const up = qrot(s.quat || [0, 0, 0, 1], [0, 1, 0]);
  const dz = (+st.slide || 0) * (D.travel || 0);
  const p = qrot(QI, [
    s.pos[0] - up[0] * hy - D.seat[0],
    s.pos[1] - up[1] * hy - D.seat[1],
    s.pos[2] - up[2] * hy - D.seat[2] - dz,
  ]);
  if (p[1] < -0.3) return Infinity;
  return (
    Math.max(0, p[1]) + 0.6 * smooth(0.12, 0.4, Math.hypot(p[0], p[2])) + 0.6 * smooth(0.03, 0.15, 1 - qrot(QI, up)[1])
  );
}
export const liftOf = (st) => Math.min(CRADLE.stroke, gapOf(st));

function outside(x, z) {
  const ax = Math.abs(x) - 0.3,
    az = Math.abs(z) - 0.265;
  return Math.hypot(Math.max(ax, 0), Math.max(az, 0)) + Math.min(Math.max(ax, az), 0);
}

function wobble(o) {
  if (typeof o.perform !== 'function') return null;
  const HZ = 60,
    dur = o.duration || 5,
    F = Math.ceil(dur * HZ) + 1,
    tr = new Float32Array(F);
  const load = (t) => {
    try {
      const r = o.perform(Math.min(t, dur)) || {};
      return clamp(1 - gapOf({ ...(r.deployer || {}), sat: r.sat }) / CRADLE.give);
    } catch {
      return 0;
    }
  };
  let x = load(0),
    v = 0,
    any = false;
  const w = TAU * 3,
    z = 0.25,
    h = 1 / HZ / 4;
  for (let f = 0; f < F; f++) {
    const g = load(f / HZ);
    for (let k = 0; k < 4; k++) {
      v += (w * w * (g - x) - 2 * z * w * v) * h;
      x += v * h;
    }
    tr[f] = clamp(x - g, -0.4, 0.4);
    if (Math.abs(tr[f]) > 1e-3) any = true;
  }
  return any
    ? (t) => {
        const u = clamp(t * HZ, 0, F - 1),
          i = Math.min(F - 2, Math.floor(u));
        return mix(tr[i], tr[i + 1], u - i);
      }
    : null;
}
const H = CRADLE.under + CRADLE.give - CRADLE.base,
  SIDE = 0.66,
  HS = 0.76;
const BANDS = [0.2];
function build(hi) {
  const M = new Mesh({ a: 4, b: 4, c: 2 }),
    seams = [];
  const fine = hi && ON,
    C = CRADLE,
    na = hi ? 32 : 12,
    nv = hi ? 22 : 8;
  const hOf = (v) =>
    v <= SIDE ? (v / SIDE) * HS : HS + (1 - HS) * Math.sin((((v - SIDE) / (1 - SIDE)) * Math.PI) / 2) ** 0.85;
  PADS.forEach((P, pi) => {
    const ex = Math.cos(P.a),
      ez = Math.sin(P.a),
      cv = fine
        ? cover({
            hr: P.hr,
            ht: P.ht,
            H,
            hOf,
            sexp,
            rOf: (v) =>
              v <= SIDE
                ? 0.82 + 0.18 * Math.sin((Math.min(1, (v / SIDE) * 2.4) * Math.PI) / 2)
                : Math.cos((((v - SIDE) / (1 - SIDE)) * Math.PI) / 2) ** 0.85,
          })
        : null;
    const id = M.grid(
      nv,
      na,
      (i, j) => {
        const v = i / nv,
          a = (j / na) * TAU,
          h = hOf(v);
        const ca = sexp(Math.cos(a), 3.6),
          sa = sexp(Math.sin(a), 4);
        let rad;
        if (v <= SIDE) {
          const s = v / SIDE;
          rad = 0.82 + 0.18 * Math.sin((Math.min(1, s * 2.4) * Math.PI) / 2);
        } else rad = Math.cos((((v - SIDE) / (1 - SIDE)) * Math.PI) / 2) ** 0.85;
        let seam = 0;
        for (const b of BANDS) seam = Math.max(seam, gauss(h - b, 0.07));
        const t0 = sa * rad * P.ht,
          ch =
            gauss(Math.abs(t0) - 0.065, 0.022) *
            smooth(0.2, 0.7, Math.abs(ca) + smooth(SIDE - 0.1, SIDE + 0.1, v)) *
            smooth(0.15, 0.3, h);
        const wob = (noise(ca * 1.5 + P.seed * 5, v * 2.5, sa * 1.5) - 0.5) * 0.014;
        const lr = ca * rad * P.hr * (1 - 0.08 * seam - (fine ? 0.13 : 0.1) * ch) + wob * ca,
          lt = sa * rad * P.ht * (1 - 0.04 * seam) + wob * sa;
        const hd = h - (fine ? 0.045 : 0.035) * ch * smooth(0.7, 1, h);
        const lean = -P.lean * h * h,
          R = P.r + lr + lean;
        const ao = (1 - 0.4 * Math.max(seam, ch)) * mix(0.6, 1, smooth(0, 0.25, v));
        const m = cv ? cv(v, a) : [t0, v * H * 1.3, 0];
        return [
          ex * R - ez * lt,
          C.base + hd * H,
          ez * R + ex * lt,
          m[0] + P.seed * 2,
          m[1],
          ao,
          {
            a: [pi, hd, lr, lt],
            b: [ca, sa, Math.max(seam, ch * 0.8), v],
            c: [lean, noise(ca * 3 + pi * 7, sa * 3, 1)],
          },
          m[2],
        ];
      },
      (i) => (Math.abs(hOf((i + 0.5) / nv) - BANDS[0]) < 0.05 ? 'cradleStrap' : 'cradlePad'),
      { flip: true },
    );
    for (let i = 0; i <= nv; i++) seams.push([id(i, na), id(i, 0)]);
    for (let j = 1; j < na; j++) seams.push([id(nv, j), id(nv, 0)]);
  });
  if (hi)
    for (const [cx, cz] of SPRINGS) {
      const turns = 6,
        n = turns * 9,
        R = C.springR,
        r = C.wire,
        L0 = C.springY1 + C.stroke - C.springY0;
      M.grid(
        n,
        5,
        (i, j) => {
          const t = i / n,
            a = t * turns * TAU,
            b = (j / 5) * TAU;
          const ex = Math.cos(a),
            ez = Math.sin(a),
            oy = Math.sin(b) * r;
          return [
            cx + ex * (R + Math.cos(b) * r),
            C.springY0 + r + t * (L0 - 2 * r) + oy,
            cz + ez * (R + Math.cos(b) * r),
            t,
            b * r,
            1,
            { a: [-1, t, 0, 0], b: [0, oy, 0, 0] },
          ];
        },
        'cradleSpring',
      );
    }
  const mesh = M.build();
  mesh.weld = Int32Array.from({ length: mesh.n }, (_, i) => i);
  for (const [v, w] of seams) mesh.weld[v] = w;
  return mesh;
}
export function cradle(o = {}, matrix) {
  const hi = !o.lod,
    mesh = build(hi),
    { a, b, c } = mesh.at,
    R = mesh.P,
    C = CRADLE;
  let __w;
  const wob = hi
    ? __fm.lazy()
      ? (t) => {
          if (__w === undefined) __w = wobble(o);
          return __w ? __w(t) : 0;
        }
      : wobble(o)
    : null;
  const dirs = PADS.map((P) => [Math.cos(P.a), Math.sin(P.a)]);
  const read = (st) => {
    const g = gapOf(st),
      load = clamp(1 - g / C.give);
    return [
      load,
      wob && st.t != null ? wob(st.t) : 0,
      smooth(0, 1, clamp(+st.clamp || 0)) * load,
      Math.min(C.stroke, g),
    ];
  };
  return softMesh({
    name: 'dep-cradle',
    mesh,
    mats: ALL,
    space: 'local',
    matrix: () => matrix,
    pad: 0.15,
    weld: mesh.weld,
    key: (st) =>
      read(st)
        .slice(0, 3)
        .map((v) => v.toFixed(3))
        .join(),
    evaluate: (st, P) => {
      const [load, w, cinch, lift] = read(st);
      const L1 = C.springY1 + lift - C.springY0,
        drop = C.give * load,
        swell = load + w * 1.8 + cinch * 0.2;
      for (let v = 0; v < mesh.n; v++) {
        const k = v * 4,
          pi = a[k],
          h = a[k + 1];
        if (pi < 0) {
          P[v * 3] = R[v * 3];
          P[v * 3 + 2] = R[v * 3 + 2];
          P[v * 3 + 1] = C.springY0 + C.wire + h * (L1 - 2 * C.wire) + b[k + 1];
          continue;
        }
        const PD = PADS[pi],
          [ex, ez] = dirs[pi],
          lr = a[k + 2],
          lt = a[k + 3],
          ca = b[k],
          sa = b[k + 1],
          seam = b[k + 2],
          vv = b[k + 3];
        const lean = c[v * 2],
          nz = c[v * 2 + 1];
        const belly = Math.sin(Math.PI * clamp(h * 0.92 + 0.04)) ** 0.7 * smooth(0, 0.15, h);
        const roll = belly * (1 - 0.7 * seam);
        const fold = load * 0.007 * Math.sin(vv * 40 + nz * 7) * roll;
        const gr = 1 + (ca > 0 ? 0.7 : 0.2) * swell * roll,
          gt = 1 + 0.35 * swell * roll;
        const rr = lr * gr + ca * fold,
          tt = lt * gt + sa * fold;
        const Rr = PD.r + rr + lean * (1 - 0.75 * load) + 0.02 * swell * belly;
        const x = ex * Rr - ez * tt,
          z = ez * Rr + ex * tt;
        const out = outside(x, z),
          free = smooth(-0.01, 0.16, out);
        let y = C.base + h * (H - drop * (1 - (0.25 - 0.12 * cinch) * free)) + w * 0.06 * free * h;
        if (load > 0) {
          const lim = C.under + C.give - drop + Math.max(0, out) * 1.2;
          if (y > lim) y = lim + (y - lim) * 0.1 * free;
        }
        P[v * 3] = x;
        P[v * 3 + 1] = y;
        P[v * 3 + 2] = z;
      }
    },
  });
}
