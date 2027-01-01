//
import { hm, K, MOVE, moving, legacy, reskin, defaultMap, HM } from '../core/mat.js';
import {
  Geo,
  xfT,
  xfRX,
  xfRY,
  xfRZ,
  xfMul,
  xfBasis,
  xfAlongY,
  xfAlongX,
  xfPoint,
  xfS,
  add,
  sub,
  mul,
  madd,
  norm,
  cross,
  dot,
  len,
  lerp,
  lerp3,
  clamp,
  sagPath,
  roundPath,
  triangulate,
} from '../../model/geo.js';
import {
  rng,
  shade,
  mixc,
  PI,
  TAU,
  sideFrame,
  endFrame,
  bothSides,
  bothEnds,
  q,
  qh,
  polyW,
  bx,
  wbox,
  moulding,
  extrudeX,
  extrudeY,
  stripX,
  capX,
  subtractRects,
  reveal,
  frameRing,
  rivet as rivet0,
  rivetRow as rivetRow0,
  rod,
  bar,
  grab,
  ladderW,
  stirrup,
  brakeWheel,
  ring as ring0,
  chain as chain0,
  sideDecal,
  endDecal,
  cylDecal,
  nut as nut0,
  MAT,
} from '../../model/cars/kit.js';
import {
  woodUnderframe,
  steelUnderframe,
  airBrake,
  trainLine,
  endGear,
  brakeStaff,
  bodyBolster,
} from '../../model/cars/underframe.js';
import { runningGear, truckTop } from '../../model/cars/trucks.js';
import { decalUV } from '../../model/decals.js';
import { CB } from '../../model/carKit.js';

export {
  hm,
  K,
  MOVE,
  moving,
  legacy,
  reskin,
  xfT,
  xfRX,
  xfRY,
  xfRZ,
  xfMul,
  xfBasis,
  xfAlongY,
  xfAlongX,
  xfPoint,
  xfS,
  add,
  sub,
  mul,
  madd,
  norm,
  cross,
  dot,
  len,
  lerp,
  lerp3,
  clamp,
  sagPath,
  roundPath,
  rng,
  shade,
  mixc,
  PI,
  TAU,
  sideFrame,
  endFrame,
  bothSides,
  bothEnds,
  q,
  qh,
  polyW,
  bx,
  wbox,
  moulding,
  extrudeX,
  extrudeY,
  stripX,
  capX,
  subtractRects,
  reveal,
  frameRing,
  rod,
  bar,
  grab,
  ladderW,
  stirrup,
  brakeWheel,
  sideDecal,
  endDecal,
  cylDecal,
  brakeStaff,
  endGear,
  airBrake,
  trainLine,
  runningGear,
  bodyBolster,
  truckTop,
  woodUnderframe,
  steelUnderframe,
  CB,
};

export const IRON = [0.2, 0.18, 0.17],
  RUSTY = [0.27, 0.19, 0.15],
  BLACK = [0.13, 0.12, 0.115];
export const GREYWOOD = [0.5, 0.45, 0.39],
  OLDWOOD = [0.4, 0.35, 0.3],
  FRESH = [0.7, 0.55, 0.38];
export const BRASS = [0.8, 0.62, 0.34],
  STEEL = [0.55, 0.55, 0.53];

export const hash = (x, y, s = 0) => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export const vn = (x, y, s = 0) => {
  const i = Math.floor(x),
    j = Math.floor(y),
    f = x - i,
    g = y - j,
    u = f * f * (3 - 2 * f),
    v = g * g * (3 - 2 * g);
  return lerp(lerp(hash(i, j, s), hash(i + 1, j, s), u), lerp(hash(i, j + 1, s), hash(i + 1, j + 1, s), u), v);
};
export const fbm = (x, y, s = 0) =>
  vn(x, y, s) * 0.55 + vn(x * 2.1 + 5, y * 2.1, s + 1) * 0.3 + vn(x * 4.3, y * 4.3 + 3, s + 2) * 0.15;
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

let sn = 7;
/*                                              */
export const resetSeed = (s) => {
  sn = s;
};
export function S(g, kind, col, wear = 0.5, ao = 1) {
  sn = (sn * 73 + 41) & 255;
  const m = g.mat,
    c = g.col;
  m[0] = HM;
  m[1] = kind;
  m[3] = sn & 255;
  m[2] = Math.max(1, Math.min(255, Math.round(wear * 255)));
  c[0] = sat(col[0]) * 255;
  c[1] = sat(col[1]) * 255;
  c[2] = sat(col[2]) * 255;
  c[3] = sat(ao) * 255;
  g.tintAt = g.nv;
  g.a2 = A20;
  g.wear = 0;
  return g;
}
export const iron = (g, c = IRON, w = 0.5) => S(g, K.IRON, c, w);

/*                                                             */
export function keep(g, fn) {
  const c = g.culling;
  g.culling = true;
  fn();
  g.culling = c;
}

/*                                                                */
export function old(g, fn, o = {}) {
  legacy(g);
  const v0 = g.nv;
  const r = g.lite && !g.lod ? liteWith(g, { bev: 0.011, xbev: 0.011 }, fn) : fn();
  reskin(g, v0, (mid, sub, c, p, b) => {
    if (o.map) {
      const m = o.map(mid, sub, c, p, b);
      if (m !== undefined) return m;
    }
    if (mid === 7) return [K.PWOOD, o.frame || c, o.wear ?? 0.6];
    if (mid === 13) return [K.WOOD, [c[0] * 0.6, c[1] * 0.54, c[2] * 0.47], 0.6];
    if (mid === 10) return sub >= 2 ? [K.WOOD, GREYWOOD] : [K.ROOF, [0.3, 0.27, 0.25]];
    return null;
  });
  g.mat = [HM, 3, 0, 0];
  g.a2 = [0, 0];
  g.wear = 0;
  g.ao(1);
  return r;
}

/*                                                                           */
export function recolor(g, v0, fn, v1 = g.nv) {
  for (let i = v0; i < v1; i++) {
    const r = fn(
      [g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]],
      [g.N[i * 3], g.N[i * 3 + 1], g.N[i * 3 + 2]],
      [g.C[i * 4] / 255, g.C[i * 4 + 1] / 255, g.C[i * 4 + 2] / 255, g.C[i * 4 + 3] / 255],
      i,
    );
    if (!r) continue;
    for (let k = 0; k < r.length; k++) g.C[i * 4 + k] = clamp(r[k], 0, 1) * 255;
  }
}
export const setc = (g, c, ao) => {
  const q = g.col;
  q[0] = sat(c[0]) * 255;
  q[1] = sat(c[1]) * 255;
  q[2] = sat(c[2]) * 255;
  if (ao !== undefined) q[3] = sat(ao) * 255;
};

export const setc4 = (g, r, gg, b, a) => {
  const q = g.col;
  q[0] = sat(r) * 255;
  q[1] = sat(gg) * 255;
  q[2] = sat(b) * 255;
  q[3] = sat(a) * 255;
};

/*                                                */
export function chassis(g, sp, x0, x1, o) {
  const cx = (x0 + x1) / 2,
    fy = o.fy,
    hw = o.hw,
    d = o.depth ?? 0.25,
    kind = o.truck || 'archbar';
  g.setBone(CB.body);
  return old(
    g,
    () => {
      const uf = woodUnderframe(g, x0, x1, {
        hw: hw - 0.01,
        top: fy - 0.03,
        depth: d,
        truck: [-sp.truckF, -sp.truckR],
        kind,
        wheelR: sp.wheelR,
        sills: [0.17, 0.6, 1.0, hw - 0.07],
        needles: o.needles || [cx + 1.6, cx - 1.6],
        queen: o.queen ?? 0.3,
        truss: o.truss ?? [0.6, 1.2],
        seed: o.seed || 3,
        color: [0.2, 0.12, 0.09],
      });
      airBrake(g, o.brakeX ?? cx - 0.3, fy - d - 0.03, { z: o.brakeZ ?? 0.38, span: o.span ?? 3.2, hw });
      trainLine(g, o.ex0 ?? x0, o.ex1 ?? x1, fy - d - 0.08, -0.32);
      endGear(g, sp, o.ex0 ?? x0, o.ex1 ?? x1, { hw, leverY: fy - 0.12 });
      return uf;
    },
    { frame: o.frame || [0.24, 0.17, 0.13] },
  );
}
export function gear(g, sp, kind = 'archbar') {
  legacy(g);
  if (g.lite)
    liteWith(g, g.lod ? { tol: 0.008 } : { bev: 0.011, xbev: 0.011, tol: 0.004, k: 0.9 }, () =>
      runningGear(g, sp, kind, { wheel: {} }),
    );
  else runningGear(g, sp, kind, { wheel: {} });
  g.setBone(CB.body);
}

//
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const GP = Geo.prototype,
  NO = {},
  A20 = [0, 0],
  FACES = ['-x', '+x', '-y', '+y', '-z', '+z'];
const PRIMS = ['box', 'lathe', 'tube', 'extrude', 'sweep', 'cyl', 'rod', 'pipe', 'beam'];
const KEPT_MATS = new Set([MAT.LAMP, MAT.GLOW, MAT.GLASS]);

/*                                             */
function fastV(p, n, u = 0, w = 0, wear = this.wear) {
  if (this.nv >= this.cap) this.grow();
  const i = this.nv++,
    m = this.xf,
    q = this.nxf,
    i3 = i * 3,
    i2 = i * 2,
    i4 = i * 4;
  const P = this.P,
    N = this.N,
    x = p[0],
    y = p[1],
    z = p[2],
    a = n[0],
    b = n[1],
    c = n[2];
  P[i3] = m[0] * x + m[3] * y + m[6] * z + m[9];
  P[i3 + 1] = m[1] * x + m[4] * y + m[7] * z + m[10];
  P[i3 + 2] = m[2] * x + m[5] * y + m[8] * z + m[11];
  const nx = q[0] * a + q[3] * b + q[6] * c,
    ny = q[1] * a + q[4] * b + q[7] * c,
    nz = q[2] * a + q[5] * b + q[8] * c;
  const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
  N[i3] = nx * l;
  N[i3 + 1] = ny * l;
  N[i3 + 2] = nz * l;
  this.UV[i2] = u;
  this.UV[i2 + 1] = w;
  const C = this.C,
    M = this.M,
    col = this.col,
    mat = this.mat;
  C[i4] = col[0];
  C[i4 + 1] = col[1];
  C[i4 + 2] = col[2];
  C[i4 + 3] = col[3];
  M[i4] = mat[0];
  M[i4 + 1] = mat[1];
  M[i4 + 2] = mat[2];
  M[i4 + 3] = mat[3];
  this.B[i2] = this.bone;
  this.B[i2 + 1] = this.aux;
  this.E[i] = wear;
  this.A2[i2] = this.a2[0];
  this.A2[i2 + 1] = this.a2[1];
  return i;
}
const TP = [0, 0, 0],
  TN = [0, 0, 0];
/*                      */
export function V(g, x, y, z, nx, ny, nz, u, w, wear) {
  TP[0] = x;
  TP[1] = y;
  TP[2] = z;
  TN[0] = nx;
  TN[1] = ny;
  TN[2] = nz;
  return g.v(TP, TN, u, w, wear);
}

/*                                                                  */
function plainBox(g, c, s, o) {
  const skip = o.skip || '',
    grain = o.grain ?? (s[0] >= s[1] && s[0] >= s[2] ? 0 : s[1] >= s[2] ? 1 : 2),
    off = o.uvOff || 0,
    fw = o.flatWear ?? 0,
    p = TP,
    n = TN;
  for (let ax = 0; ax < 3; ax++) {
    const ua = (ax + 1) % 3,
      va = (ax + 2) % 3,
      a0 = ax === 0 ? 1 : 0,
      a1 = ax === 2 ? 1 : 2,
      U = grain === a0 || grain === a1 ? grain : a0,
      W = a0 === U ? a1 : a0;
    for (let f = 0; f < 2; f++) {
      if (skip && skip.includes(FACES[ax * 2 + f])) continue;
      const sg = f ? 1 : -1,
        b = g.nv,
        hu = s[ua] / 2,
        hv = s[va] / 2;
      n[0] = n[1] = n[2] = 0;
      n[ax] = sg;
      p[ax] = c[ax] + sg * (s[ax] / 2);
      for (let k = 0; k < 4; k++) {
        p[ua] = c[ua] + (-hu + 2 * hu * (k & 1));
        p[va] = c[va] + (-hv + 2 * hv * (k >> 1));
        g.v(p, n, p[U] + off, p[W], fw);
      }
      g.quad(b, b + 1, b + 3, b + 2);
    }
  }
  return g;
}

/*                                                            */
function sides(T, r, n0, lo) {
  if (n0 <= lo) return n0;
  const e = Math.min(T.err, r * 0.5),
    n = Math.ceil(PI / Math.acos(1 - e / Math.max(r, 1e-4)));
  return Math.max(lo, Math.min(n0, Math.round(Math.min(n0 * T.k, Math.max(n, lo)))));
}
const worldScale = (g) => {
  const m = g.xf;
  return Math.sqrt(m[0] * m[0] + m[1] * m[1] + m[2] * m[2]);
};

/*                                                                                 */
function thinProfile(prof, tol) {
  if (prof.length < 4 || tol <= 0) return prof;
  const P = prof.slice();
  for (;;) {
    let best = tol,
      bi = -1;
    for (let i = 1; i < P.length - 1; i++) {
      const a = P[i - 1],
        b = P[i],
        c = P[i + 1];
      if (b[0] <= 1e-6) continue;
      const dx = c[0] - a[0],
        dy = c[1] - a[1],
        L2 = dx * dx + dy * dy;
      let d;
      if (L2 < 1e-12) d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      else {
        const t = sat(((b[0] - a[0]) * dx + (b[1] - a[1]) * dy) / L2);
        d = Math.hypot(a[0] + dx * t - b[0], a[1] + dy * t - b[1]);
      }
      if (d < best) {
        best = d;
        bi = i;
      }
    }
    if (bi < 0 || P.length <= 3) return P;
    P.splice(bi, 1);
  }
}
function thinPath(path, tol, closed) {
  const n = path.length;
  if (n < 5 || tol <= 0) return path;
  const keepI = new Uint8Array(n);
  keepI[0] = keepI[n - 1] = 1;
  const rec = (i, j) => {
    if (j - i < 2) return;
    const a = path[i],
      b = path[j],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2],
      L2 = dx * dx + dy * dy + dz * dz || 1e-12;
    let m = -1,
      mi = -1;
    for (let k = i + 1; k < j; k++) {
      const p = path[k],
        t = sat(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy + (p[2] - a[2]) * dz) / L2);
      const d = Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1], a[2] + dz * t - p[2]);
      if (d > m) {
        m = d;
        mi = k;
      }
    }
    if (m > tol) {
      keepI[mi] = 1;
      rec(i, mi);
      rec(mi, j);
    }
  };
  if (closed) {
    const h = n >> 1;
    keepI[h] = 1;
    rec(0, h);
    rec(h, n - 1);
  } else rec(0, n - 1);
  const out = path.filter((_, i) => keepI[i]);
  return closed && out.length < 6 ? path : out;
}

/*                                                  */
function cullAfter(g, v0, i0) {
  if (g.nv === v0 || KEPT_MATS.has(g.M[v0 * 4])) return;
  const P = g.P;
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9;
  for (let i = v0 * 3, e = g.nv * 3; i < e; i += 3) {
    const x = P[i],
      y = P[i + 1],
      z = P[i + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  let a = x1 - x0,
    b = y1 - y0,
    c = z1 - z0,
    t;
  if (a > b) {
    t = a;
    a = b;
    b = t;
  }
  if (b > c) {
    t = b;
    b = c;
    c = t;
  }
  if (a > b) {
    t = a;
    a = b;
    b = t;
  }
  if (c < 0.1 || (b < (g.bone ? 0.012 : 0.02) && c < 4)) {
    g.nv = v0;
    g.idx.n = i0;
  }
}

/* 
                                                                                                                  
                                                                                                                 
                                                                                                                 
                                                                                                                   
                                                                  
 */
export function lighter(build, cfg = [{}, {}]) {
  return (g, lod, dc, sp) => {
    if (lod > 1) return build(g, lod, dc, sp);
    const T = {
      bev: lod ? 1 : 0.011,
      xbev: lod ? 1 : 0.011,
      k: lod ? 0.8 : 0.85,
      err: lod ? 0.006 : 0.0018,
      tol: lod ? 0.014 : 0.004,
      lo: lod ? 5 : 6,
      bend: lod ? 1 : 2,
      thin: lod ? 0.036 : 0.016,
      cbev: lod ? 1 : 0.008,
      ...cfg[lod],
    };
    const saved = {};
    for (const k of [...PRIMS, 'v', 'seg']) if (Object.prototype.hasOwnProperty.call(g, k)) saved[k] = g[k];
    const culling = !!saved.box,
      baseK = lod ? g.cullK || 0.55 : 1;
    const orig = (n, min = 4) => Math.max(Math.min(min, n), Math.round(n * baseK));
    while (g.cap < (lod ? 24000 : 70000)) g.grow();
    g.lite = T;
    g.v = fastV;
    let fixed = 0;
    const fixedSeg = () => fixed,
      segAs = (n) => {
        fixed = n;
        g.seg = fixedSeg;
      };
    const unseg = () => {
      g.seg = orig;
    };
    g.seg = orig;
    const L = {
      box(c, s, b = 0.01, o = NO) {
        const X = g.lite;
        if (b < X.bev || (lod && b < 0.012)) b = 0;
        if ((b <= 0 || Math.min(s[0], s[1], s[2]) / 2 < 0.004) && !o.sub) return plainBox(g, c, s, o);
        return GP.box.call(g, c, s, b, o);
      },
      beam(a, b, w, h, bev = 0.006, o = NO) {
        return GP.beam.call(g, a, b, w, h, bev, o);
      },
      extrude(p, z0, z1, b = 0, o = NO) {
        const X = g.lite;
        return GP.extrude.call(g, p, z0, z1, b < X.xbev ? 0 : b, o);
      },
      sweep(path, sec, o) {
        return GP.sweep.call(g, path, sec, o);
      },
      lathe(prof, segs = 24, o = NO) {
        const X = g.lite,
          n0 = orig(segs, o.minSeg || 6);
        let r = 0;
        for (const p of prof) if (p[0] > r) r = p[0];
        const sc = worldScale(g) * Math.max(o.sx ?? 1, o.sz ?? 1),
          R = r * sc;
        const n = o.n || sides(X, R, n0, R < 0.07 ? Math.min(X.lo, lod ? 4 : 6) : X.lo);
        const P = o.keepProf || X.tol <= 0 ? prof : thinProfile(prof, Math.min(X.tol, R * 0.12) / sc);
        segAs(n);
        GP.lathe.call(g, P, n, o);
        unseg();
        return g;
      },
      cyl(r, y0, y1, segs = 20, o = NO) {
        const X = g.lite,
          b = o.b ?? Math.min(0.01, r * 0.15);
        return GP.cyl.call(g, r, y0, y1, segs, b < X.cbev && b > 0 ? { ...o, b: 0 } : o);
      },
      rod(a, b, r, segs = 10, o = NO) {
        if (o.r1 !== undefined) return GP.rod.call(g, a, b, r, segs, o);
        const X = g.lite,
          n0 = orig(segs, o.minSeg || 6),
          R = r * worldScale(g);
        const caps = o.caps !== false;
        const lo = R <= X.thin ? 3 : lod ? (R < 0.06 ? 4 : 5) : 5;
        const n = o.n || (R <= X.thin && !caps ? 3 : sides(X, R, n0, lo));
        //
        const grow = n < n0 && n <= 4 ? (n === 3 ? 1.1 : 1.05) : 1;
        return GP.rod.call(g, a, b, r * grow, segs, {
          ...o,
          n,
          keepProf: true,
          caps: caps && !(lod && R < 0.02 && o.caps === undefined) ? true : false,
        });
      },
      tube(path, r, segs = 8, o = NO) {
        if (o.exact) return GP.tube.call(g, path, r, segs, o);
        const X = g.lite,
          n0 = orig(segs, o.minSeg || 4),
          sc = worldScale(g),
          fn = typeof r === 'function',
          R = (fn ? r(0.5, 0) : r) * sc;
        const n = o.n || (R <= X.thin ? Math.min(n0, 3) : Math.min(n0, Math.max(lod ? 4 : 5, sides(X, R, n0, 3))));
        const grow = n < n0 && n === 3 && !fn ? 1.1 : 1;
        const P = o.keepPath ? path : thinPath(path, (o.ptol ?? X.tol * 0.6) / sc, o.closed);
        segAs(n);
        GP.tube.call(g, P, fn ? r : r * grow, n, R <= X.thin * 1.5 && o.caps === undefined ? { ...o, caps: false } : o);
        unseg();
        return g;
      },
      pipe(pts, r, br = 0.08, segs = 8, o = NO) {
        const X = g.lite,
          bend = br >= 0.15 ? X.bend + 1 : X.bend;
        return L.tube(roundPath(pts, br, bend), r, segs, { ...o, keepPath: true });
      },
    };
    //
    const borderline = (k, a) => {
      if (k === 'rod' || k === 'cyl') {
        const r = (k === 'rod' ? a[2] : a[0]) * worldScale(g),
          len_ = k === 'rod' ? len(sub(a[1], a[0])) * worldScale(g) : Math.abs(a[2] - a[1]) * worldScale(g);
        const d = 2 * r,
          e2 = Math.min(d, Math.max(len_, 0)),
          e3 = Math.max(d, len_);
        return (e2 > 0.016 && e2 < 0.03) || (e3 > 0.09 && e3 < 0.13);
      }
      if (k === 'lathe') {
        let r = 0,
          y0 = 1e9,
          y1 = -1e9;
        for (const p of a[0]) {
          r = Math.max(r, p[0]);
          y0 = Math.min(y0, p[1]);
          y1 = Math.max(y1, p[1]);
        }
        const sc = worldScale(g),
          d = 2 * r * sc,
          h = (y1 - y0) * sc,
          e2 = Math.max(d, Math.min(d, h)),
          e3 = Math.max(d, h);
        return (e2 > 0.016 && e2 < 0.03) || (e3 > 0.09 && e3 < 0.13);
      }
      if (k === 'tube' || k === 'pipe') {
        const sc = worldScale(g),
          r = (typeof a[1] === 'function' ? 0.02 : a[1]) * sc,
          lo = [1e9, 1e9, 1e9],
          hi = [-1e9, -1e9, -1e9];
        for (const p of a[0])
          for (let c = 0; c < 3; c++) {
            lo[c] = Math.min(lo[c], p[c]);
            hi[c] = Math.max(hi[c], p[c]);
          }
        const e = [0, 1, 2].map((c) => (hi[c] - lo[c]) * sc + 2 * r).sort((p, q) => p - q);
        return (e[1] > 0.014 && e[1] < 0.034) || (e[2] > 0.085 && e[2] < 0.14);
      }
      return false;
    };
    for (const k of PRIMS) {
      const f = L[k];
      g[k] = culling
        ? function (...a) {
            if (g.culling) return f.apply(g, a);
            const v0 = g.nv,
              i0 = g.idx.n;
            if (borderline(k, a)) return saved[k].apply(g, a);
            g.culling = true;
            f.apply(g, a);
            g.culling = false;
            cullAfter(g, v0, i0);
            return g;
          }
        : f;
    }
    try {
      return build(g, lod, dc, sp);
    } finally {
      for (const k of [...PRIMS, 'v', 'seg']) {
        if (saved[k]) g[k] = saved[k];
        else delete g[k];
      }
      g.lite = null;
    }
  };
}
/*                                         */
export function liteWith(g, o, fn) {
  const T = g.lite;
  if (!T) return fn();
  g.lite = { ...T, ...o };
  try {
    return fn();
  } finally {
    g.lite = T;
  }
}

/*                                                                                                                       */
export function thinRun(S, n, m, tol, gap = 1e9) {
  const out = [0];
  let i = 0;
  while (i < n) {
    let j = i + 1;
    while (j < n && j - i < gap) {
      const e = j + 1;
      let ok = true;
      for (let k = i + 1; k < e && ok; k++) {
        const t = (k - i) / (e - i);
        for (let c = 0; c < m; c++) {
          const a = S[i * m + c],
            b = S[e * m + c];
          if (Math.abs(a + (b - a) * t - S[k * m + c]) > tol) {
            ok = false;
            break;
          }
        }
      }
      if (!ok) break;
      j = e;
    }
    out.push(j);
    i = j;
  }
  return out;
}

//
/*                         */
export function rivet(g, p, n, r = 0.012) {
  if (!g.lite) return rivet0(g, p, n, r);
  const m = xfAlongY(n, p),
    h = r * 0.65,
    b = g.nv,
    R = r * 1.12;
  for (let i = 0; i < 4; i++) {
    const c = i === 0 ? 1 : i === 2 ? -1 : 0,
      s = i === 1 ? 1 : i === 3 ? -1 : 0;
    const dx = m[0] * c + m[6] * s,
      dy = m[1] * c + m[7] * s,
      dz = m[2] * c + m[8] * s;
    V(
      g,
      p[0] + dx * R,
      p[1] + dy * R,
      p[2] + dz * R,
      dx * 0.8 + m[3] * 0.6,
      dy * 0.8 + m[4] * 0.6,
      dz * 0.8 + m[5] * 0.6,
      0,
      0,
      0.7,
    );
  }
  const t = V(g, p[0] + m[3] * h, p[1] + m[4] * h, p[2] + m[5] * h, m[3], m[4], m[5], 0, 0, 0.9);
  for (let i = 0; i < 4; i++) g.tri(b + i, b + ((i + 1) & 3), t);
}
export function rivetRow(g, a, b, n, pitch = 0.08, r = 0.011) {
  if (!g.lite) return rivetRow0(g, a, b, n, pitch, r);
  const k = Math.max(1, Math.round(len(sub(b, a)) / pitch));
  for (let i = 0; i <= k; i++) rivet(g, lerp3(a, b, i / k), n, r);
}
/*                                                    */
export function nut(g, p, n, r = 0.016, square = true) {
  if (!g.lite) return nut0(g, p, n, r, square);
  const m = xfAlongY(n, p),
    k = square ? 4 : 6,
    h = r * 0.9,
    rot = square ? PI / 4 : 0;
  const at = (a, rr, y) => {
    const c = Math.cos(a) * rr,
      s = Math.sin(a) * rr;
    return [
      p[0] + m[0] * c + m[3] * y + m[6] * s,
      p[1] + m[1] * c + m[4] * y + m[7] * s,
      p[2] + m[2] * c + m[5] * y + m[8] * s,
    ];
  };
  if (square && r < 0.022) {
    //
    const b = g.nv;
    for (let i = 0; i < 4; i++) {
      const a = rot + (i / 4) * TAU,
        c = Math.cos(a),
        s = Math.sin(a),
        nn = [m[0] * c + m[6] * s + m[3] * 0.7, m[1] * c + m[7] * s + m[4] * 0.7, m[2] * c + m[8] * s + m[5] * 0.7];
      g.v(at(a, r * 1.45, 0.002), nn, i * 0.02, 0, 0.6);
      g.v(at(a, r * 0.95, h), nn, i * 0.02, 0.02, 0.8);
    }
    for (let i = 0; i < 4; i++) {
      const i0 = b + i * 2,
        i1 = b + ((i + 1) & 3) * 2;
      g.quad(i0, i1, i1 + 1, i0 + 1);
    }
    g.quad(b + 1, b + 3, b + 5, b + 7);
    return;
  }
  return nut0(g, p, n, r, square);
}
export function ring(g, R, r, segs = 16, tsegs = 5) {
  if (!g.lite) return ring0(g, R, r, segs, tsegs);
  const n = Math.min(segs, g.lod ? Math.max(8, Math.round(segs * 0.7)) : Math.max(10, Math.round(segs * 0.75))),
    pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    pts.push([Math.cos(a) * R, 0, Math.sin(a) * R]);
  }
  g.tube(pts, r, tsegs, { closed: true, keepPath: true, n: g.lod ? 3 : Math.min(tsegs, 4) });
}
/*                                                  */
export function chain(g, path, link = 0.07, r = 0.008) {
  if (!g.lite || g.lod > 0) return chain0(g, path, link, r);
  const L = [];
  let acc = 0;
  for (let i = 1; i < path.length; i++) {
    acc += len(sub(path[i], path[i - 1]));
    L.push(acc);
  }
  const total = acc,
    n = Math.max(1, Math.floor(total / (link * 0.8)));
  const at = (s) => {
    let i = 0;
    while (i < L.length - 1 && L[i] < s) i++;
    const s0 = i ? L[i - 1] : 0;
    return lerp3(path[i], path[i + 1], (s - s0) / Math.max(1e-6, L[i] - s0));
  };
  for (let i = 0; i < n; i++) {
    const s = ((i + 0.5) * total) / n,
      p = at(s),
      t = norm(sub(at(Math.min(total, s + 0.01)), at(Math.max(0, s - 0.01))));
    let side = norm(cross(t, Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    if (i % 2) side = cross(t, side);
    const pts = [];
    for (const [ca, sa] of [
      [1, 0.75],
      [-1, 0.75],
      [-1, -0.75],
      [1, -0.75],
    ])
      pts.push(add(p, add(mul(t, ca * link * 0.55), mul(side, sa * link * 0.36))));
    g.tube(pts, r * 1.1, 3, { closed: true, minSeg: 3, exact: true });
  }
}

//
/*                                                               */
export function wdecal(g, dc, u, v, w, h, key, col, off = 0.006, o = {}) {
  if (!dc) return;
  const r = decalUV(dc.atlas, key);
  if (!h) h = w / r.aspect;
  const D = dc.g,
    m = g.xf;
  D.m(0, o.gold ? 1 : 0);
  D.col[0] = col[0] * 255;
  D.col[1] = col[1] * 255;
  D.col[2] = col[2] * 255;
  const n = norm([m[6], m[7], m[8]]);
  const nu = o.nu || 1,
    nv = o.nv || 1,
    base = D.nv;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const s = i / nu,
        t = j / nv,
        uu = u + (s - 0.5) * w,
        vv = v + (t - 0.5) * h;
      D.v(xfPoint(m, [uu, vv, off + (o.warp ? o.warp(uu, vv) : 0)]), n, lerp(r.u0, r.u1, s), lerp(r.v1, r.v0, t));
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const k = base + j * (nu + 1) + i;
      D.quad(k, k + 1, k + nu + 2, k + nu + 1);
    }
  D.m(0, 0);
}
/*                                                                                        */
export function pdecal(dc, key, col, nu, nv, f) {
  if (!dc) return;
  const r = decalUV(dc.atlas, key),
    D = dc.g,
    base = D.nv;
  D.m(0, 0);
  D.col[0] = col[0] * 255;
  D.col[1] = col[1] * 255;
  D.col[2] = col[2] * 255;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const s = i / nu,
        t = j / nv,
        [p, n] = f(s, t);
      D.v(p, n, lerp(r.u0, r.u1, s), lerp(r.v1, r.v0, t));
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const k = base + j * (nu + 1) + i;
      D.quad(k, k + 1, k + nu + 2, k + nu + 1);
    }
}

//
/*                                                                                         */
export function wpanel(g, u0, v0, u1, v1, w, o = {}) {
  const nu = o.nu || 1,
    nv = o.nv || 1,
    base = g.nv,
    vert = o.dir !== 'h';
  const c0 = [g.col[0] / 255, g.col[1] / 255, g.col[2] / 255, g.col[3] / 255];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const u = lerp(u0, u1, i / nu);
      let v = lerp(v0, v1, j / nv);
      if (o.top) v = Math.min(v, Math.max(v0, o.top(u)));
      if (o.col) {
        const c = o.col(u, v, c0);
        setc(g, c, c[3] ?? c0[3]);
      }
      const ww = w + (o.warp ? o.warp(u, v) : 0);
      const k = o.uvk || 1;
      g.v([u, v, ww], [0, 0, o.back ? -1 : 1], (vert ? v : u) * k, (vert ? u : v) * k);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const k = base + j * (nu + 1) + i;
      g.quad(k, k + 1, k + nu + 2, k + nu + 1);
    }
  setc(g, c0, c0[3]);
}

/* 
                                                                                                                         
                                                                                      
 */
export function boards(g, u0, v0, u1, v1, holes, o) {
  const vert = o.dir !== 'h',
    bw = o.bw || (vert ? 0.09 : 0.15),
    w = o.w || 0,
    R = rng(o.seed || 3);
  const wear = o.wear ?? 0.5,
    vary = o.vary ?? 0.1,
    tint = o.tint || ((u, v, c) => c);
  const kind = o.kind ?? K.PWOOD,
    flat = kind === K.PWOOD ? K.BOARDS : kind;
  const uvk = 0.1 / bw;
  const A0 = vert ? u0 : v0,
    A1 = vert ? u1 : v1,
    L0 = vert ? v0 : u0,
    L1 = vert ? v1 : u1;
  const P = (a, l, ww) => (vert ? [a, l, ww] : [l, a, ww]);
  const C = (a, l, c) => {
    const r = vert ? tint(a, l, c) : tint(l, a, c);
    setc(g, r, r[3] ?? 1);
  };
  const rects = subtractRects([u0, v0, u1, v1], holes);
  const segs = o.segs ?? [5, 3, 1][g.lod];
  if (g.lod === 2 || (g.lod === 1 && o.cheap)) {
    S(g, flat, o.col, wear);
    for (const r of rects) {
      const far = o.far || 0;
      wpanel(g, r[0], r[1], r[2], r[3], w, {
        dir: vert ? 'v' : 'h',
        uvk,
        nv: far ? Math.max(1, Math.round((r[3] - r[1]) / far)) : g.lod === 1 ? 2 : 1,
        nu: far ? Math.max(1, Math.round((r[2] - r[0]) / far)) : o.top ? 6 : 1,
        top: o.top,
        col: (u, v) => tint(u, v, o.col),
      });
    }
    return;
  }
  if (g.lod === 1) {
    //
    for (const r of rects) {
      const a0 = vert ? r[0] : r[1],
        a1 = vert ? r[2] : r[3],
        l0 = vert ? r[1] : r[0],
        l1 = vert ? r[3] : r[2];
      let a = a0;
      while (a < a1 - 1e-4) {
        let b = Math.min(
          a1,
          (Math.floor(a / bw + 1e-3) + (o.fine ? 1 + Math.floor(R() * 3) : 2 + Math.floor(R() * 5))) * bw,
        );
        if (a1 - b < bw * 1.5) b = a1;
        let c = shade(o.col, 1 + (R() - 0.5) * vary * 1.4),
          wr = clamp(wear + (R() - 0.5) * 0.3, 0.05, 1);
        if (o.patch && R() < o.patch * 1.5) c = mixc(c, o.patchCol || [0.5, 0.46, 0.4], 0.5);
        if (o.pick) [c, wr] = o.pick((a + b) / 2, c, wr, R);
        S(g, flat, c, wr);
        const base = g.nv,
          n = Math.max(1, Math.round((segs * (l1 - l0)) / (L1 - L0)));
        if (g.lite && n > 1 && !o.top) {
          const F = new Float32Array((n + 1) * 8);
          for (let j = 0; j <= n; j++) {
            const l = lerp(l0, l1, j / n);
            for (let e = 0; e < 2; e++) {
              const aa = e ? b : a,
                r = vert ? tint(aa, l, c) : tint(l, aa, c),
                q = j * 8 + e * 4;
              F[q] = r[0];
              F[q + 1] = r[1];
              F[q + 2] = r[2];
              F[q + 3] = r[3] ?? 1;
            }
          }
          const J = thinRun(F, n, 8, o.tol ?? 0.035, o.gap ?? 4);
          for (const j of J) {
            const l = lerp(l0, l1, j / n);
            for (let e = 0; e < 2; e++) {
              const aa = e ? b : a,
                q = j * 8 + e * 4;
              setc4(g, F[q], F[q + 1], F[q + 2], F[q + 3]);
              if (vert) V(g, aa, l, w, 0, 0, 1, l * uvk, aa * uvk);
              else V(g, l, aa, w, 0, 0, 1, l * uvk, aa * uvk);
            }
          }
          for (let j = 0; j < J.length - 1; j++) {
            const k = base + j * 2;
            g.quad(k, k + 1, k + 3, k + 2);
          }
          a = b;
          continue;
        }
        for (let j = 0; j <= n; j++)
          for (const aa of [a, b]) {
            let l = lerp(l0, l1, j / n);
            if (o.top && vert) l = Math.min(l, Math.max(l0, o.top(aa)));
            C(aa, l, c);
            g.v(P(aa, l, w), [0, 0, 1], l * uvk, aa * uvk);
          }
        for (let j = 0; j < n; j++) {
          const k = base + j * 2;
          g.quad(k, k + 1, k + 3, k + 2);
        }
        a = b;
      }
    }
    return;
  }
  //
  S(g, K.WOOD, shade(o.col, 0.4), 0.8, 0.5);
  for (const r of rects) wpanel(g, r[0], r[1], r[2], r[3], w - 0.012, { nu: o.top ? 10 : 1, top: o.top });
  const n = Math.max(1, Math.round((A1 - A0) / bw)),
    st = (A1 - A0) / n,
    ch = Math.min(0.006, st * 0.1);
  for (let i = 0; i < n; i++) {
    const a0 = A0 + i * st,
      a1 = a0 + st;
    let c = shade(o.col, 1 + (R() - 0.5) * 2 * vary),
      wr = clamp(wear + (R() - 0.5) * 0.4, 0.05, 1),
      kd = kind;
    c = [c[0] * (0.98 + R() * 0.04), c[1], c[2] * (0.96 + R() * 0.08)];
    if (o.patch && R() < o.patch) {
      c = shade(o.patchCol || mixc(o.col, [0.5, 0.46, 0.4], 0.4), 0.92 + R() * 0.16);
      wr = o.patchWear ?? 0.25;
    }
    if (o.pick) [c, wr] = o.pick((a0 + a1) / 2, c, wr, R);
    S(g, kd, c, wr);
    const ww = w + (R() - 0.5) * 0.003,
      uo = R() * 7,
      tilt = (R() - 0.5) * 0.08;
    //
    const pieces = [];
    let spans = [[L0, L1, a0, a1]];
    for (const h of holes) {
      const ha0 = vert ? h[0] : h[1],
        ha1 = vert ? h[2] : h[3],
        hl0 = vert ? h[1] : h[0],
        hl1 = vert ? h[3] : h[2];
      if (ha1 <= a0 + 1e-4 || ha0 >= a1 - 1e-4) continue;
      spans = spans.flatMap(([s0, s1, b0, b1]) => {
        if (hl1 <= s0 || hl0 >= s1 || ha1 <= b0 || ha0 >= b1) return [[s0, s1, b0, b1]];
        const out = [];
        if (hl0 > s0) out.push([s0, hl0, b0, b1]);
        if (hl1 < s1) out.push([hl1, s1, b0, b1]);
        const m0 = Math.max(s0, hl0),
          m1 = Math.min(s1, hl1);
        if (ha0 > b0 + 0.004) out.push([m0, m1, b0, ha0]);
        if (ha1 < b1 - 0.004) out.push([m0, m1, ha1, b1]);
        return out;
      });
    }
    for (const [s0, s1, b0, b1] of spans) {
      if (s1 - s0 < 0.01) continue;
      const ns = Math.max(1, Math.round((segs * (s1 - s0)) / (L1 - L0)));
      const prof = [
        [b0, ww - ch, -0.6, 0.55],
        [b0 + ch, ww, tilt, 1],
        [b1 - ch, ww, tilt, 1],
        [b1, ww - ch, 0.6, 0.55],
      ];
      if (g.lite && !o.top) {
        //
        const F = new Float32Array((ns + 1) * 8);
        for (let j = 0; j <= ns; j++) {
          const l = lerp(s0, s1, j / ns);
          for (let e = 0; e < 2; e++) {
            const aa = prof[1 + e][0],
              r = vert ? tint(aa, l, c) : tint(l, aa, c),
              q = j * 8 + e * 4;
            F[q] = r[0];
            F[q + 1] = r[1];
            F[q + 2] = r[2];
            F[q + 3] = r[3] ?? 1;
          }
        }
        const J = ns > 1 ? thinRun(F, ns, 8, o.tol ?? 0.03, o.gap ?? 5) : [0, 1];
        const put = (aa, l, d, na, wear) =>
          vert ? V(g, aa, l, d, na, 0, 1, l + uo, aa, wear) : V(g, l, aa, d, 0, na, 1, l + uo, aa, wear);
        let base = g.nv;
        for (const j of J) {
          const l = lerp(s0, s1, j / ns);
          for (let e = 0; e < 2; e++) {
            const q = j * 8 + e * 4;
            setc4(g, F[q], F[q + 1], F[q + 2], F[q + 3]);
            put(prof[1 + e][0], l, ww, tilt, 0);
          }
        }
        for (let j = 0; j < J.length - 1; j++) {
          const kk = base + j * 2;
          g.quad(kk, kk + 1, kk + 3, kk + 2);
        }
        const G = J.length > 2 ? thinRun(F, ns, 8, (o.tol ?? 0.03) * 3, 8) : J;
        for (let e = 0; e < 2; e++) {
          const po = prof[e ? 3 : 0],
            pi = prof[e ? 2 : 1];
          base = g.nv;
          for (const j of G) {
            const l = lerp(s0, s1, j / ns),
              q = j * 8 + e * 4;
            setc4(g, F[q] * 0.7, F[q + 1] * 0.7, F[q + 2] * 0.7, F[q + 3] * 0.55);
            put(po[0], l, po[1], po[2], 0.6);
            setc4(g, F[q], F[q + 1], F[q + 2], F[q + 3]);
            put(pi[0], l, ww, tilt, 0.6);
          }
          for (let j = 0; j < G.length - 1; j++) {
            const kk = base + j * 2;
            g.quad(kk, kk + 1, kk + 3, kk + 2);
          }
        }
        continue;
      }
      for (let k = 0; k < 3; k++) {
        const base = g.nv;
        for (let j = 0; j <= ns; j++)
          for (let e = 0; e < 2; e++) {
            const p = prof[k + e];
            let l = lerp(s0, s1, j / ns);
            if (o.top && vert) l = Math.min(l, Math.max(s0, o.top(p[0])));
            const cc = vert ? tint(p[0], l, c) : tint(l, p[0], c);
            const ao = (cc[3] ?? 1) * (k === 1 ? 1 : p[3]);
            setc(g, k === 1 || p[3] === 1 ? cc : shade(cc, 0.7), ao);
            const na = k === 1 ? tilt : p[2];
            g.v(P(p[0], l, p[1]), vert ? [na, 0, 1] : [0, na, 1], l + uo, p[0], k === 1 ? 0 : 0.6);
          }
        for (let j = 0; j < ns; j++) {
          const kk = base + j * 2;
          g.quad(kk, kk + 1, kk + 3, kk + 2);
        }
      }
    }
  }
}

/*                                         */
export function trim(g, u0, v0, u1, v1, w0, w1, bev = 0.006) {
  if (g.lod === 2) {
    wpanel(g, u0, v0, u1, v1, w1, { dir: u1 - u0 > v1 - v0 ? 'h' : 'v' });
    return;
  }
  if (g.lod === 1 && g.lite) {
    //
    const along = u1 - u0 >= v1 - v0,
      deep = w1 - w0 > 0.036;
    g.boxMM([u0, v0, w0], [u1, v1, w1], 0, { grain: 0, skip: deep ? '-z' : along ? '-z-x+x' : '-z-y+y' });
    return;
  }
  moulding(g, u0, v0, u1, v1, w0, w1, bev);
}
/*                                                                                      */
export function plate(g, u0, v0, u1, v1, w0, w1, bev = 0.006, opts) {
  if (g.lod === 1 && g.lite) {
    g.boxMM([u0, v0, w0], [u1, v1, w1], 0, { ...opts, skip: u1 - u0 >= v1 - v0 ? '-z-x+x' : '-z-y+y' });
    return;
  }
  wbox(g, u0, v0, u1, v1, w0, w1, bev, opts);
}
/*                                          */
export function wext(g, poly, z0, z1, b = 0) {
  g.extrude(poly, z0, z1, b, g.lite ? { capBottom: false } : undefined);
}
/*                                                                             */
export function card(g, u, v, w, prof) {
  const b = g.nv;
  for (const [r, y] of prof) {
    V(g, u - r, v + y, w, 0, 0, 1, u - r, v + y);
    V(g, u + r, v + y, w, 0, 0, 1, u + r, v + y);
  }
  for (let i = 0; i < prof.length - 1; i++) {
    const k = b + i * 2;
    g.quad(k, k + 1, k + 3, k + 2);
  }
}

/*                                          */
export function disc(g, u, v, r, w, n = 32, r0 = 0, a0 = 0, a1 = TAU) {
  const base = g.nv;
  if (g.lite && r0 === 0 && a0 === 0 && a1 === TAU) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU,
        c = Math.cos(a) * r,
        s = Math.sin(a) * r;
      V(g, u + c, v + s, w, 0, 0, 1, v + s, u + c);
    }
    for (let i = 1; i < n - 1; i++) g.tri(base, base + i, base + i + 1);
    return;
  }
  for (let i = 0; i <= n; i++) {
    const a = lerp(a0, a1, i / n),
      c = Math.cos(a),
      s = Math.sin(a);
    g.v([u + c * r0, v + s * r0, w], [0, 0, 1], v + s * r0, u + c * r0);
    g.v([u + c * r, v + s * r, w], [0, 0, 1], v + s * r, u + c * r);
  }
  for (let i = 0; i < n; i++) {
    const k = base + i * 2;
    g.quad(k, k + 1, k + 3, k + 2);
  }
}

//
/*                                       */
export function roofShape(hw, eave, rise, ov = 0.08, arch = 0.4, n = 8) {
  const W = hw + ov;
  const y = (z) => {
    const t = clamp(1 - Math.abs(z) / W, 0, 1);
    return eave + rise * ((1 - arch) * t + arch * Math.sin((t * PI) / 2));
  };
  const sec = [];
  for (let i = 0; i <= 2 * n; i++) {
    const z = lerp(W, -W, i / (2 * n));
    sec.push([z, y(z)]);
  }
  return { y, sec, W, eave, ridge: eave + rise };
}
/*                                                                                           */
export function roof(g, x0, x1, R, o) {
  const th = o.th ?? 0.06,
    L = x0 - x1;
  const holes = g.lod < 2 ? o.holes || [] : [];
  //
  const pitch = o.pitch ?? 0.75;
  const np = Math.max(1, Math.round(L / pitch));
  let xs = [];
  const nx = g.lod === 0 ? np * 2 : g.lod === 1 ? np : 1;
  for (let i = 0; i <= nx; i++) xs.push(lerp(x1, x0, i / nx));
  let zs = R.sec.map((p) => p[0]);
  for (const h of holes) {
    xs.push(h[0], h[1]);
    zs.push(h[2], h[3]);
  }
  const uniq = (a) => a.sort((p, q) => p - q).filter((v, i, A) => i === 0 || v - A[i - 1] > 1e-3);
  xs = uniq(xs);
  zs = uniq(zs);
  const Rn = rng(o.seed || 5),
    tones = Array.from({ length: np + 1 }, () => 0.9 + Rn() * 0.2);
  const inHole = (x, z) => holes.some((h) => x > h[0] && x < h[1] && z > h[2] && z < h[3]);
  S(g, o.kind ?? K.ROOF, o.col, o.wear ?? 0.6);
  const k = 0.75 / (L / np);
  for (let i = 0; i < xs.length - 1; i++) {
    const xm = (xs[i] + xs[i + 1]) / 2,
      pi = Math.min(np - 1, Math.floor(((xm - x1) / L) * np));
    const base = g.nv;
    for (let j = 0; j < zs.length; j++)
      for (let e = 0; e < 2; e++) {
        const x = xs[i + e],
          z = zs[j],
          y = R.y(z),
          dy = (R.y(z + 0.02) - R.y(z - 0.02)) / 0.04;
        let c = shade(o.col, (g.lod < 2 ? tones[pi] : 1) * (0.88 + 0.24 * fbm(x * 0.8, z * 1.5, 3)));
        if (o.tint) c = o.tint(x, z, c);
        setc(g, c, c[3] ?? 1);
        g.v([x, y, z], [0, 1, -dy], (x - x1) * k, z);
      }
    for (let j = 0; j < zs.length - 1; j++) {
      if (inHole(xm, (zs[j] + zs[j + 1]) / 2)) continue;
      const b = base + j * 2;
      g.quad(b, b + 1, b + 3, b + 2);
    }
  }
  if (g.lod < 2 && o.seams !== false) {
    S(g, K.PAINT, shade(o.col, 0.85), 0.6);
    for (let i = 1; i < np; i++) {
      const x = x1 + (i * L) / np;
      for (let j = 0; j < zs.length - 1; j++) {
        const za = zs[j],
          zb = zs[j + 1];
        if (inHole(x, (za + zb) / 2)) continue;
        const ya = R.y(za),
          yb = R.y(zb),
          h = 0.018,
          w = 0.02;
        qh(g, [x - w, ya, za], [x - w, yb, zb], [x, yb + h, zb], [x, ya + h, za], [-1, 1, 0]);
        qh(g, [x + w, ya, za], [x + w, yb, zb], [x, yb + h, zb], [x, ya + h, za], [1, 1, 0]);
      }
    }
  }
  //
  S(g, K.PWOOD, shade(o.fascia || o.col, 0.7), 0.5, 0.6);
  const under = R.sec.map((p) => [p[0], p[1] - th]);
  if (holes.length) {
    for (const s of [1, -1]) {
      const a = s * R.W,
        b = s * (R.W - 0.15);
      qh(g, [x1, R.y(a) - th, a], [x0, R.y(a) - th, a], [x0, R.y(b) - th, b], [x1, R.y(b) - th, b], [0, -1, 0]);
    }
  } else stripX(g, under, x1, x0, { flip: true, crease: 30 });
  S(g, K.PWOOD, o.fascia || o.col, 0.6);
  for (const s of [-1, 1]) {
    const ze = s * R.W;
    bx(g, x1, R.eave - th - (o.drop ?? 0.04), ze - 0.015, x0, R.eave + 0.01, ze + 0.015, 0.006, { grain: 0 });
  }
  for (const [x, d] of [
    [x0, 1],
    [x1, -1],
  ]) {
    for (let j = 0; j < R.sec.length - 1; j++) {
      const a = R.sec[j],
        b = R.sec[j + 1];
      qh(
        g,
        [x, a[1], a[0]],
        [x, b[1], b[0]],
        [x, b[1] - th - 0.02, b[0]],
        [x, a[1] - th - 0.02, a[0]],
        [d, 0, 0],
        (p) => [p[2], p[1]],
      );
    }
  }
}
/*                                 */
export function gableFill(g, hw, R, col, kind = K.BOARDS) {
  S(g, kind, col, 0.55);
  const n = g.lod === 2 ? 4 : 12,
    base = g.nv;
  for (let i = 0; i <= n; i++) {
    const u = lerp(-hw, hw, i / n),
      t = Math.max(R.eave - 0.02, R.y(u) - 0.02);
    g.v([u, R.eave - 0.03, 0], [0, 0, 1], R.eave, u);
    g.v([u, t, 0], [0, 0, 1], t, u);
  }
  for (let i = 0; i < n; i++) {
    const k = base + i * 2;
    g.quad(k, k + 1, k + 3, k + 2);
  }
}
/*                     */
export function walk(g, xa, xb, y, z, w = 0.6, n = 3, o = {}) {
  const R = rng(o.seed || 2),
    pw = w / n,
    col = o.col || GREYWOOD,
    th = o.th ?? 0.04;
  if (g.lod === 2) {
    S(g, K.WOOD, col, 0.6);
    bx(g, xa, y, z - w / 2, xb, y + th, z + w / 2, 0, { grain: 0 });
    return;
  }
  for (let i = 0; i < n; i++) {
    const z0 = z - w / 2 + i * pw + 0.01,
      z1 = z0 + pw - 0.02;
    let x = xa;
    while (x < xb - 0.01) {
      let L = g.lod === 0 ? 2.2 + R() * 3 : 99;
      if (xb - x - L < 1) L = xb - x;
      const c = R() < (o.fresh ?? 0.06) ? mixc(col, FRESH, 0.6) : shade(col, 0.82 + R() * 0.3);
      S(g, K.WOOD, c, 0.5 + R() * 0.4);
      bx(
        g,
        x + 0.005,
        y,
        z0,
        x + L - 0.005,
        y + th + (R() - 0.5) * 0.006,
        z1,
        0.006,
        g.lod === 1 && g.lite && o.drop ? { grain: 0, skip: '-y' } : { grain: 0 },
      );
      x += L;
    }
  }
  if (o.drop) {
    S(g, K.WOOD, shade(col, 0.7), 0.6, 0.7);
    const ns = Math.max(1, Math.round((xb - xa) / (o.pitch || 1.2)));
    for (let i = 0; i <= ns; i++) {
      const x = lerp(xa + 0.2, xb - 0.2, i / ns);
      bx(
        g,
        x - 0.04,
        y - o.drop,
        z - w / 2,
        x + 0.04,
        y,
        z + w / 2,
        0.004,
        g.lod === 1 && g.lite ? { skip: '-y+y' } : undefined,
      );
    }
  }
}

//
/*                                           */
export function ladder(g, u, v0, v1, w = 0.46, pitch = 0.4, d = 0.08, back = 0) {
  if (g.lod === 2) {
    for (const s of [-1, 1]) wpanel(g, u + (s * w) / 2 - 0.03, v0, u + (s * w) / 2 + 0.03, v1, d);
    return;
  }
  for (const s of [-1, 1]) {
    bx(
      g,
      u + (s * w) / 2 - 0.025,
      v0,
      d - 0.012,
      u + (s * w) / 2 + 0.025,
      v1,
      d + 0.004,
      0.003,
      g.lod === 1 && g.lite ? { grain: 1, skip: '-z-y' } : { grain: 1 },
    );
    for (const v of [v0 + 0.06, (v0 + v1) / 2, v1 - 0.06])
      if (g.lod === 0 || v !== (v0 + v1) / 2)
        bx(g, u + (s * w) / 2 - 0.018, v - 0.018, -back, u + (s * w) / 2 + 0.018, v + 0.018, d - 0.01, 0);
  }
  const n = Math.max(1, Math.round((v1 - v0 - 0.2) / pitch));
  for (let i = 0; i <= n; i++) {
    const v = lerp(v0 + 0.1, v1 - 0.1, i / n);
    rod(g, [u - w / 2, v, d + 0.01], [u + w / 2, v, d + 0.01], g.lod ? 0.015 : 0.012, 5);
  }
}
export function grabI(g, u0, v0, u1, v1, d = 0.07, r = 0.012, back = 0) {
  if (g.lod === 2) return;
  if (g.lod === 1) {
    g.tube(
      [
        [u0, v0, -back],
        [u0, v0, d],
        [u1, v1, d],
        [u1, v1, -back],
      ],
      r * 1.3,
      4,
      { caps: false, minSeg: 3, keepPath: true },
    );
    return;
  }
  g.pipe(
    [
      [u0, v0, -back],
      [u0, v0, d],
      [u1, v1, d],
      [u1, v1, -back],
    ],
    r,
    0.025,
    6,
  );
  for (const [u, v] of [
    [u0, v0],
    [u1, v1],
  ])
    wbox(g, u - 0.03, v - 0.03, u + 0.03, v + 0.03, -back, 0.01 - back, 0);
}
export function step(g, u, vTop, depth = 0.45, w = 0.42, out = 0.04) {
  if (g.lod === 2) return;
  const t = g.lod ? 0.012 : 0.008;
  const lt = g.lod === 1 && g.lite;
  for (const s of [-1, 1])
    bx(
      g,
      u + (s * w) / 2 - t,
      vTop - depth,
      out - 0.03,
      u + (s * w) / 2 + t,
      vTop,
      out + 0.03,
      0,
      lt ? { skip: '+y-y' } : undefined,
    );
  bx(
    g,
    u - w / 2 - t,
    vTop - depth - t,
    out - 0.035,
    u + w / 2 + t,
    vTop - depth + t,
    out + 0.035,
    0,
    lt ? { skip: '-x+x' } : undefined,
  );
}
/*                         */
export function brake(g, x, y0, y1, z, r = 0.21) {
  iron(g);
  keep(g, () => {
    rod(g, [x, y0, z], [x, y1, z], g.lod === 2 ? 0.03 : 0.02, 6, !(g.lod === 1 && g.lite));
    g.at(x, y1, z, () => {
      if (g.lod === 2) g.cyl(r, -0.015, 0.015, 8, { b: 0 });
      else {
        ring(g, r, g.lod ? 0.018 : 0.014, g.lod ? 12 : 20, 5);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU;
          rod(g, [0, -0.03, 0], [Math.cos(a) * r, 0, Math.sin(a) * r], 0.011, 4);
        }
        g.cyl(0.04, -0.05, 0.02, 8);
      }
    });
  });
  if (g.lod === 0) g.at(x, y0 + 0.1, z, () => g.cyl(0.045, 0, 0.15, 8, { b: 0 }));
}
/*                                    */
export function wheelW(g, u, v, w, r = 0.12) {
  g.with(xfMul(xfT(u, v, w), xfRX(PI / 2)), () => {
    if (g.lod === 2) {
      g.cyl(r, -0.01, 0.01, 8, { b: 0 });
      return;
    }
    ring(g, r, Math.max(0.012, r * 0.1), g.lod ? 10 : 16, 4);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.4;
      rod(g, [0, 0, 0], [Math.cos(a) * r, 0, Math.sin(a) * r], 0.011, 4);
    }
    g.cyl(r * 0.22, -0.03, 0.03, 8, { b: 0 });
  });
}
/*                         */
export const cylX = (g, x0, x1, y, z, r, s = 12, o) => g.rod([x0, y, z], [x1, y, z], r, s, o);
export const cylZ = (g, z0, z1, x, y, r, s = 12, o) => g.rod([x, y, z0], [x, y, z1], r, s, o);
export const cylY = (g, y0, y1, x, z, r, s = 12, o) => g.rod([x, y0, z], [x, y1, z], r, s, o);
export function latheAt(g, p, prof, s = 16, o) {
  g.push(xfT(p[0], p[1], p[2]));
  g.lathe(prof, s, o);
  g.pop();
}
export function latheAlong(g, p, dir, prof, s = 16, o) {
  g.push(xfAlongY(dir, p));
  g.lathe(prof, s, o);
  g.pop();
}

/*                                                        */
export function links(g, path, link = 0.08, r = 0.01) {
  if (g.lod === 2) return;
  if (g.lod === 1) {
    keep(g, () => g.tube(path, Math.max(0.014, r * 1.6), 4, { caps: false, minSeg: 3, ptol: 0.02 }));
    return;
  }
  chain(g, path, link, r);
}

/*                                                                                  */
const ICO = (() => {
  const t = (1 + Math.sqrt(5)) / 2;
  const V = [
    [-1, t, 0],
    [1, t, 0],
    [-1, -t, 0],
    [1, -t, 0],
    [0, -1, t],
    [0, 1, t],
    [0, -1, -t],
    [0, 1, -t],
    [t, 0, -1],
    [t, 0, 1],
    [-t, 0, -1],
    [-t, 0, 1],
  ].map(norm);
  const F = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];
  return { V, F };
})();
const ICO2 = (() => {
  const V = ICO.V.slice(),
    F = [],
    mid = {};
  const m = (a, b) => {
    const k = a < b ? a + '_' + b : b + '_' + a;
    if (mid[k] === undefined) {
      mid[k] = V.length;
      V.push(norm(add(V[a], V[b])));
    }
    return mid[k];
  };
  for (const [a, b, c] of ICO.F) {
    const ab = m(a, b),
      bc = m(b, c),
      ca = m(c, a);
    F.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
  }
  return { V, F };
})();
const OCT = {
  V: [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ],
  F: [
    [0, 2, 4],
    [4, 2, 1],
    [1, 2, 5],
    [5, 2, 0],
    [4, 3, 0],
    [1, 3, 4],
    [5, 3, 1],
    [0, 3, 5],
  ],
};
/*                                                                                            */
const LIBS = new Map();
export function rockLib(seed, count, level) {
  const key = seed + '/' + count + '/' + level;
  let out = LIBS.get(key);
  if (out) return out;
  const R = rng(seed);
  out = [];
  for (let i = 0; i < count; i++) out.push(fracture(R, level));
  LIBS.set(key, out);
  return out;
}
/*                                                                                                                                     */
function coarse(T, k) {
  const key = 'c' + k;
  if (T[key]) return T[key];
  const vol = (F) => {
    let v = 0;
    for (const f of F) for (let i = 1; i < f.length - 1; i++) v += Math.abs(dot(f[0], cross(f[i], f[i + 1])));
    return v;
  };
  const cuts = T.cuts
    .slice()
    .sort((p, q) => p[2] - q[2])
    .slice(0, k);
  let F = T.box;
  for (const [n, d] of cuts) F = clipPoly(F, n, d);
  const s = Math.cbrt(vol(T.map((t) => t.f)) / vol(F));
  const out = facets(F.map((f) => f.map((p) => mul(p, s))));
  for (const o of out)
    o.src = T.map((t, i) => [dot(t.n, o.n), i])
      .sort((p, q) => q[0] - p[0])
      .slice(0, 4)
      .map((p) => p[1]);
  return (T[key] = out);
}
//
function fracture(R, level) {
  const sx = 0.8 + R() * 0.4,
    sy = 0.6 + R() * 0.35,
    sz = 0.7 + R() * 0.35;
  const c = (x, y, z) => [x * sx, y * sy, z * sz];
  let F = [
    [c(1, -1, -1), c(1, 1, -1), c(1, 1, 1), c(1, -1, 1)],
    [c(-1, -1, -1), c(-1, -1, 1), c(-1, 1, 1), c(-1, 1, -1)],
    [c(-1, 1, -1), c(-1, 1, 1), c(1, 1, 1), c(1, 1, -1)],
    [c(-1, -1, -1), c(1, -1, -1), c(1, -1, 1), c(-1, -1, 1)],
    [c(-1, -1, 1), c(1, -1, 1), c(1, 1, 1), c(-1, 1, 1)],
    [c(-1, -1, -1), c(-1, 1, -1), c(1, 1, -1), c(1, -1, -1)],
  ];
  const cuts = [11, 6, 3][level];
  //
  const kx = (R() - 0.5) * 0.7,
    kz = (R() - 0.5) * 0.6;
  F = F.map((f) => f.map((p) => [p[0] + p[1] * kx, p[1] + p[2] * kz * 0.5, p[2] + p[0] * kz * 0.4]));
  const box = F,
    rec = [];
  for (let i = 0; i < cuts; i++) {
    let n;
    if (i < 8 && level < 2) {
      const k = level === 0 ? i : Math.floor(R() * 8);
      n = norm([(k & 1 ? 1 : -1) * (0.5 + R()), (k & 2 ? 1 : -1) * (0.5 + R()), (k & 4 ? 1 : -1) * (0.5 + R())]);
    } else n = norm([R() - 0.5, R() - 0.3, R() - 0.5]);
    let mx = -1e9;
    for (const f of F) for (const p of f) mx = Math.max(mx, dot(p, n));
    const q = 0.62 + R() * 0.25;
    rec.push([n, mx * q, q]);
    F = clipPoly(F, n, mx * q);
  }
  const T = facets(F);
  T.box = box;
  T.cuts = rec;
  return T;
}
function facets(F) {
  return F.map((f) => {
    let n = [0, 0, 0];
    for (let i = 0; i < f.length; i++) {
      const a = f[i],
        b = f[(i + 1) % f.length];
      n[0] += (a[1] - b[1]) * (a[2] + b[2]);
      n[1] += (a[2] - b[2]) * (a[0] + b[0]);
      n[2] += (a[0] - b[0]) * (a[1] + b[1]);
    }
    n = norm(n);
    if (dot(n, f[0]) < 0) n = mul(n, -1);
    return { f, n };
  });
}
function clipPoly(F, n, d) {
  const out = [],
    cap = [];
  for (const f of F) {
    const o = [];
    for (let i = 0; i < f.length; i++) {
      const a = f[i],
        b = f[(i + 1) % f.length],
        da = dot(a, n) - d,
        db = dot(b, n) - d;
      if (da <= 0) o.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
        const p = lerp3(a, b, da / (da - db));
        o.push(p);
        cap.push(p);
      }
    }
    if (o.length >= 3) out.push(o);
  }
  if (cap.length >= 3) {
    const c = mul(cap.reduce(add, [0, 0, 0]), 1 / cap.length),
      t = norm(sub(cap[0], c)),
      b = cross(n, t);
    const U = [];
    for (const p of cap) if (!U.some((q) => len(sub(p, q)) < 1e-5)) U.push(p);
    U.sort(
      (p, q) => Math.atan2(dot(sub(p, c), b), dot(sub(p, c), t)) - Math.atan2(dot(sub(q, c), b), dot(sub(q, c), t)),
    );
    if (U.length >= 3) out.push(U);
  }
  return out;
}
/*                                                                                         */
export function rock(g, T, c, m, col, R, o = {}) {
  if (o.k) return rockLite(g, T, c, m, col, R, o);
  const X = (p) => [
    c[0] + m[0] * p[0] + m[3] * p[1] + m[6] * p[2],
    c[1] + m[1] * p[0] + m[4] * p[1] + m[7] * p[2],
    c[2] + m[2] * p[0] + m[5] * p[1] + m[8] * p[2],
  ];
  const sc = o.r || 0.1,
    uo = R() * 10,
    cut = o.cut ?? -0.45;
  for (const { f, n } of T) {
    const nn = norm([
      m[0] * n[0] + m[3] * n[1] + m[6] * n[2],
      m[1] * n[0] + m[4] * n[1] + m[7] * n[2],
      m[2] * n[0] + m[5] * n[1] + m[8] * n[2],
    ]);
    if (nn[1] < cut) continue;
    let fc = shade(col, 0.86 + R() * 0.28);
    if (o.col2 && R() < (o.mix ?? 0.25)) fc = mixc(fc, o.col2, 0.4 + R() * 0.5);
    const base = g.nv,
      ax = Math.abs(nn[1]) > 0.6 ? 2 : 1;
    for (const p of f) {
      const w = X(p),
        h = clamp(((w[1] - c[1]) / sc) * 0.6 + 0.55, 0, 1);
      setc(g, shade(fc, 0.55 + 0.5 * h), (o.ao ?? 1) * (0.3 + 0.7 * h));
      g.v(w, nn, w[0] + uo + (ax === 1 ? w[2] : 0), w[ax]);
    }
    for (let i = 1; i < f.length - 1; i++) g.tri(base, base + i, base + i + 1);
  }
}
const FC = new Float32Array(64 * 4);
/*                                                                                                                                                  */
function rockLite(g, T, c, m, col, R, o) {
  const sc = o.r || 0.1,
    uo = R() * 10,
    cut = o.cut ?? -0.45,
    ao = o.ao ?? 1,
    c2 = o.col2,
    mx = o.mix ?? 0.25;
  for (let i = 0; i < T.length; i++) {
    const n = T[i].n,
      x = m[0] * n[0] + m[3] * n[1] + m[6] * n[2],
      y = m[1] * n[0] + m[4] * n[1] + m[7] * n[2],
      z = m[2] * n[0] + m[5] * n[1] + m[8] * n[2];
    const q = i * 4;
    if (y / (Math.sqrt(x * x + y * y + z * z) || 1) < cut) {
      FC[q + 3] = 0;
      continue;
    }
    const k = 0.86 + R() * 0.28;
    let r = col[0] * k,
      gg = col[1] * k,
      b = col[2] * k;
    if (c2 && R() < mx) {
      const t = 0.4 + R() * 0.5;
      r += (c2[0] - r) * t;
      gg += (c2[1] - gg) * t;
      b += (c2[2] - b) * t;
    }
    FC[q] = r;
    FC[q + 1] = gg;
    FC[q + 2] = b;
    FC[q + 3] = 1;
  }
  const H = o.k > 50 ? T : coarse(T, o.k),
    cut2 = o.cut2 ?? cut,
    floor = o.floor ?? -1e9;
  for (let i = 0; i < H.length; i++) {
    const F = H[i],
      n = F.n,
      f = F.f;
    let x = m[0] * n[0] + m[3] * n[1] + m[6] * n[2],
      y = m[1] * n[0] + m[4] * n[1] + m[7] * n[2],
      z = m[2] * n[0] + m[5] * n[1] + m[8] * n[2];
    const l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    x *= l;
    y *= l;
    z *= l;
    if (y < cut2) continue;
    if (floor > -1e8) {
      let top = -1e9;
      for (let j = 0; j < f.length; j++) {
        const p = f[j],
          wy = c[1] + m[1] * p[0] + m[4] * p[1] + m[7] * p[2];
        if (wy > top) top = wy;
      }
      if (top < floor) continue;
    }
    let q = i * 4;
    if (F.src) {
      q = -1;
      for (const s of F.src)
        if (FC[s * 4 + 3]) {
          q = s * 4;
          break;
        }
    }
    const r = q < 0 ? col[0] : FC[q],
      gg = q < 0 ? col[1] : FC[q + 1],
      b = q < 0 ? col[2] : FC[q + 2];
    const base = g.nv,
      up = Math.abs(y) > 0.6;
    for (let j = 0; j < f.length; j++) {
      const p = f[j],
        wx = c[0] + m[0] * p[0] + m[3] * p[1] + m[6] * p[2],
        wy = c[1] + m[1] * p[0] + m[4] * p[1] + m[7] * p[2],
        wz = c[2] + m[2] * p[0] + m[5] * p[1] + m[8] * p[2];
      const h = sat(((wy - c[1]) / sc) * 0.6 + 0.55),
        k = 0.55 + 0.5 * h;
      setc4(g, r * k, gg * k, b * k, ao * (0.3 + 0.7 * h));
      V(g, wx, wy, wz, x, y, z, wx + uo + (up ? 0 : wz), up ? wz : wy);
    }
    for (let j = 1; j < f.length - 1; j++) g.tri(base, base + j, base + j + 1);
  }
}
export function rockM(R, r, tilt = 0.8) {
  return xfMul(xfMul(xfRY(R() * TAU), xfRX((R() - 0.5) * 2 * tilt)), xfMul(xfRZ((R() - 0.5) * 2 * tilt), xfS(r)));
}

//
/*                                              */
export function lantern(g, p, o = {}) {
  const s = o.s || 1,
    body = o.col || [0.3, 0.1, 0.07],
    glow = o.glow || [1, 0.62, 0.25];
  const build = () =>
    g.with(xfMul(xfT(p[0], p[1] - (o.drop || 0), p[2]), xfS(s)), () => {
      iron(g);
      if (o.drop) rod(g, [0, 0, 0], [0, o.drop / s, 0], 0.008, 4);
      if (g.lod === 1 && g.lite) {
        g.tube(
          [
            [-0.09, -0.16, 0],
            [-0.08, -0.06, 0],
            [0, 0, 0],
            [0.08, -0.06, 0],
            [0.09, -0.16, 0],
          ],
          0.007,
          4,
          { caps: false, keepPath: true },
        );
        S(g, K.PAINT, body, 0.5);
        g.lathe(
          [
            [0.0, -0.42],
            [0.105, -0.41, 1],
            [0.1, -0.365],
            [0.06, -0.33],
          ],
          12,
          { keepProf: true, n: 6 },
        );
        g.lathe(
          [
            [0.06, -0.17],
            [0.085, -0.15],
            [0.045, -0.1],
            [0, -0.06],
          ],
          12,
          { keepProf: true, n: 6 },
        );
        for (const k of [-1, 1])
          g.tube(
            [
              [k * 0.09, -0.36, 0],
              [k * 0.11, -0.25, 0],
              [k * 0.06, -0.13, 0],
            ],
            0.012,
            5,
            { caps: false, keepPath: true },
          );
        S(g, K.GLOW, glow);
        g.lathe(
          [
            [0.05, -0.335],
            [0.08, -0.265],
            [0.055, -0.165],
          ],
          12,
          { crease: 80, keepProf: true, n: 6 },
        );
        return;
      }
      if (g.lod < 2)
        g.tube(
          [
            [-0.09, -0.16, 0],
            [-0.08, -0.06, 0],
            [0, 0, 0],
            [0.08, -0.06, 0],
            [0.09, -0.16, 0],
          ],
          0.007,
          4,
          { caps: false },
        );
      S(g, K.PAINT, body, 0.5);
      g.lathe(
        [
          [0.0, -0.42],
          [0.1, -0.42, 1],
          [0.105, -0.37],
          [0.07, -0.33, 1],
          [0, -0.33],
        ],
        12,
      );
      g.lathe(
        [
          [0, -0.17],
          [0.07, -0.17, 1],
          [0.085, -0.15],
          [0.05, -0.11],
          [0.04, -0.07, 1],
          [0, -0.06],
        ],
        12,
      );
      if (g.lod < 2)
        for (const k of [-1, 1])
          g.tube(
            [
              [k * 0.09, -0.36, 0],
              [k * 0.11, -0.25, 0],
              [k * 0.06, -0.13, 0],
            ],
            0.012,
            5,
            { caps: false },
          );
      S(g, K.GLOW, glow);
      g.lathe(
        [
          [0.05, -0.335],
          [0.075, -0.29],
          [0.078, -0.24],
          [0.055, -0.165],
        ],
        12,
        { crease: 80 },
      );
      if (g.lod === 0) {
        iron(g);
        g.at(0, -0.25, 0, () => ring(g, 0.085, 0.005, 10, 3));
        g.at(0, -0.2, 0, () => ring(g, 0.075, 0.005, 10, 3));
      }
    });
  const L = (o.drop || 0) + 0.42 * s;
  if (o.still) build();
  else moving(g, MOVE.SWING, (q) => ((p[1] - q[1]) / L) * (o.amp ?? 0.6), build, o.phase ?? 0.3);
}
export function barrel(g, p, r = 0.3, h = 0.9, col = [0.45, 0.33, 0.22], o = {}) {
  g.at(p[0], p[1], p[2], () => {
    const rr = (t) => r * (0.84 + 0.16 * Math.sin(t * PI));
    S(g, o.kind ?? K.WOOD, col, 0.6);
    const n = g.lod === 2 ? 2 : g.lite ? (g.lod ? 3 : 4) : 6,
      prof = [];
    for (let i = 0; i <= n; i++) prof.push([rr(i / n), (h * i) / n]);
    g.lathe(prof, 18, { swapUV: true, crease: 60, keepProf: true });
    S(g, o.topKind ?? K.WOOD, o.top || shade(col, 0.8), 0.6, 0.8);
    g.lathe(
      g.lod === 1 && g.lite
        ? [
            [rr(1), h - 0.01],
            [0, h - 0.03],
          ]
        : [
            [rr(1), h, 1],
            [rr(1) - 0.025, h, 1],
            [rr(1) - 0.025, h - 0.03, 1],
            [0, h - 0.03],
          ],
      18,
    );
    if (g.lod < 2) {
      iron(g, RUSTY);
      for (const t of [0.1, 0.28, 0.72, 0.9])
        g.lathe(
          [
            [rr(t - 0.025) + 0.006, h * (t - 0.025)],
            [rr(t + 0.025) + 0.006, h * (t + 0.025)],
          ],
          18,
        );
    }
  });
}
/*                                  */
export function crate(g, c, s, col = FRESH, yaw = 0, seed = 1) {
  const R = rng(seed);
  g.with(xfMul(xfT(...c), xfRY(yaw)), () => {
    const [w, h, d] = [s[0] / 2, s[1], s[2] / 2];
    S(g, g.lod ? K.SLATS : K.WOOD, shade(col, g.lod ? 1 : 0.6), 0.5);
    if (g.lod) {
      bx(g, -w, 0, -d, w, h, d, 0, { grain: 0 });
      return;
    }
    bx(g, -w + 0.015, 0.01, -d + 0.015, w - 0.015, h - 0.015, d - 0.015, 0);
    const n = Math.max(2, Math.round(h / 0.13));
    for (let i = 0; i < n; i++) {
      const a = (i * h) / n + 0.006,
        b = ((i + 1) * h) / n - 0.006;
      S(g, K.WOOD, shade(col, 0.85 + R() * 0.25), 0.4);
      for (const k of [-1, 1]) {
        bx(g, -w, a, k * d - 0.012, w, b, k * d + 0.012, 0.004, { grain: 0, skip: k > 0 ? '-z' : '+z' });
        bx(g, k * w - 0.012, a, -d, k * w + 0.012, b, d, 0.004, { grain: 2, skip: k > 0 ? '-x' : '+x' });
      }
    }
    const m = Math.max(2, Math.round((2 * d) / 0.14));
    for (let i = 0; i < m; i++) {
      S(g, K.WOOD, shade(col, 0.85 + R() * 0.25), 0.4);
      bx(g, -w, h - 0.02, -d + (i * 2 * d) / m + 0.005, w, h, -d + ((i + 1) * 2 * d) / m - 0.005, 0.004, {
        grain: 0,
        skip: '-y',
      });
    }
    S(g, K.WOOD, shade(col, 0.8), 0.5);
    for (const a of [-1, 1])
      for (const b of [-1, 1])
        bx(
          g,
          a * (w - 0.04) - 0.03,
          0,
          b * (d + 0.015) - 0.012,
          a * (w - 0.04) + 0.03,
          h,
          b * (d + 0.015) + 0.012,
          0.004,
          { grain: 1 },
        );
  });
}
/*                                                                             */
export function sheet(g, nu, nv, f, nrm, o = {}) {
  if (g.lite) {
    const base = g.nv;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu,
          v = j / nv,
          p = f(u, v);
        if (o.col) {
          const c = o.col(u, v);
          setc(g, c, c[3] ?? 1);
        }
        g.v(p, nrm, u * (o.su || 1), v * (o.sv || 1));
      }
    const t0 = g.idx.n;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i;
        g.quad(a, a + 1, a + nu + 2, a + nu + 1);
      }
    const t1 = g.idx.n,
      I = g.idx;
    I.need(t1 - t0);
    for (let t = t0; t < t1; t += 3) {
      I.a[I.n++] = I.a[t];
      I.a[I.n++] = I.a[t + 2];
      I.a[I.n++] = I.a[t + 1];
    }
    return;
  }
  for (const side of [1, -1]) {
    const base = g.nv;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu,
          v = j / nv,
          p = f(u, v);
        if (o.col) {
          const c = o.col(u, v);
          setc(g, c, c[3] ?? 1);
        }
        g.v(p, nrm, u * (o.su || 1), v * (o.sv || 1));
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i,
          b = a + 1,
          c = a + nu + 2,
          d = a + nu + 1;
        const t0 = g.idx.n;
        g.quad(a, b, c, d);
        if (side < 0)
          for (let t = t0; t < g.idx.n; t += 3) {
            const I = g.idx.a,
              x = I[t + 1];
            I[t + 1] = I[t + 2];
            I[t + 2] = x;
          }
      }
  }
}
