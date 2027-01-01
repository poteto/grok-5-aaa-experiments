//
//
//
//
//
//
import { clamp, lerp, sstep, gauss, rng, sub, add, norm, dot, mix } from './math.js';
import { ALL, FINGERS } from './rig.js';
import { circOf, capLen, capBack, knuckleZ, palmPad } from './pads.js';
import { modelFrames, midY, palmD, bodyUV, PANEL } from './field.js';
import { ripple, RIPPLE } from './ripples.js';
import { cuffForm, patA, thOf, vOfZ } from './cuff.js';

//
function h2(i, j, s) {
  let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
export function vn(x, y, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(y),
    fx = x - i,
    fy = y - j,
    u = fx * fx * (3 - 2 * fx),
    v = fy * fy * (3 - 2 * fy);
  const a = h2(i, j, s),
    b = h2(i + 1, j, s),
    c = h2(i, j + 1, s),
    d = h2(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
//
/* 
                                                                                                             
                                                                                      
 */
export class Creases {
  constructor(wrap = 0, cell = 0.008) {
    this.L = [];
    this.wrap = wrap;
    this.cell = cell;
    this.B = null;
  }
  add(x, y, a, l, d, w, bow = 0, roll = 0.5, side = 1, tag = 0) {
    const c = { x, y, ca: Math.cos(a), sa: Math.sin(a), l, d, w, bow, roll, side, tag, ph: this.L.length * 1.7 };
    c.ry = Math.abs(c.sa) * l + Math.abs(c.ca) * (w * 5 + Math.abs(bow)) + w * 2;
    c.rx = Math.abs(c.ca) * l + Math.abs(c.sa) * (w * 5 + Math.abs(bow)) + w * 2;
    this.L.push(c);
    this.B = null;
    return this;
  }
  index() {
    let lo = 1e9,
      hi = -1e9;
    for (const c of this.L) {
      lo = Math.min(lo, c.y - c.ry);
      hi = Math.max(hi, c.y + c.ry);
    }
    if (!this.L.length) lo = hi = 0;
    this.lo = lo;
    const n = Math.max(1, Math.ceil((hi - lo) / this.cell) + 1);
    this.B = Array.from({ length: n }, () => []);
    for (const c of this.L)
      for (let k = Math.floor((c.y - c.ry - lo) / this.cell); k <= Math.floor((c.y + c.ry - lo) / this.cell); k++)
        this.B[k]?.push(c);
  }
  /*                                                                                                    */
  at(x, y, minW = 0) {
    if (!this.B) this.index();
    const B = this.B[Math.floor((y - this.lo) / this.cell)];
    if (!B) return 0;
    let down = 0,
      up = 0;
    for (let i = 0; i < B.length; i++) {
      const c = B[i];
      let dx = x - c.x;
      const dy = y - c.y;
      if (this.wrap) dx -= this.wrap * Math.round(dx / this.wrap);
      if (dx > c.rx || dx < -c.rx || dy > c.ry || dy < -c.ry) continue;
      const u = (dx * c.ca + dy * c.sa) / c.l;
      if (u <= -1 || u >= 1) continue;
      const e0 = 1 - u * u,
        e = e0 * (2 - e0);
      let w = c.w * (0.6 + 0.4 * e0),
        k = c.d * e;
      if (w < minW) {
        k *= Math.pow(w / minW, 0.3);
        w = minW;
      }
      const v = ((-dx * c.sa + dy * c.ca - c.bow * e0) / w) * c.side;
      if (v > 6 || v < -5) continue;
      //
      const q = v > 0 ? v * 1.1 : v * 0.9,
        val = k * Math.exp(-q * q);
      down = Math.min(down, -val) - 0.2 * val;
      if (c.roll) {
        const p = (v - 2.0) / 1.8,
          p2 = (v + 2.3) / 2.0;
        up += k * c.roll * (Math.exp(-p * p) + 0.4 * Math.exp(-p2 * p2));
      }
    }
    return down + up;
  }
}

//
const seam = (d, a, depth, w, seed = 0) => {
  const ad = Math.abs(d);
  if (ad > w * 7) return 0;
  const g = Math.exp(-(d * d) / (w * w)),
    r = gauss(ad - w * 2.6, w * 1.6);
  const pk = (vn(a / 0.011, seed * 0.37, 11) - 0.5) * gauss(ad - w * 3.5, w * 2);
  return depth * (0.25 * r - g + 0.3 * pk);
};

//
/*                                                                                                 */
export const SEAM_Q = PANEL;
/* 
                                                                                                                   
                                                                             
 */
export const panelSeam = (d, w) => {
  if (d > 0.02 || d < -0.03) return 0;
  //
  const groove = -0.0006 * gauss(d - 0.001, Math.max(0.003, w * 1.8));
  const step = 0.0007 * sstep(0.004, -0.01, d) - 0.0003 * gauss(d - 0.005, 0.005);
  return groove + step;
};
function digitCreases(k, seed) {
  const d = ALL[k],
    r = rng(seed * 31 + k * 7 + 3),
    C = circOf(k),
    hc = C / 2,
    inn = new Creases();
  //
  for (let q = k ? 0 : 1; q < 3; q++) {
    const c = d.J[q] + (q === 0 ? 0.016 : 0.003),
      n = q === 2 ? 2 : 3;
    inn.add((r() - 0.5) * 0.004, c, (r() - 0.5) * 0.15, hc * 0.5, 0.002, 0.0019, 0.002 + r() * 0.002, 0.5);
    for (let i = 1; i < n; i++)
      inn.add(
        (r() - 0.5) * 0.014,
        c + (i === 1 ? 1 : -1) * (0.005 + r() * 0.004),
        (r() - 0.5) * 0.5,
        hc * (0.25 + 0.25 * r()),
        0.0012,
        0.0016,
        (r() - 0.5) * 0.004,
        0.45,
      );
  }
  return { inn };
}

//
const PITCH = 0.0303;
/* 
                                                                                                                
                                                                       
 */
export function quilt(x, z, o = {}) {
  const fan = lerp(0.72, 1, clamp((z - 0.02) / 0.08)),
    cx = x / fan;
  const kz = knuckleZ(x);
  //
  const wob = 0.0012 * Math.sin(z * 95 + cx * 40);
  const g = (cx + wob + 2 * PITCH) / PITCH,
    col = Math.floor(g),
    fx = g - col;
  //
  const off = 0.0022 * Math.sin(col * 2.4 + 0.7);
  const c1 = kz - 0.022 + off,
    c2 = kz - 0.047 - off * 0.7 + 0.002 * Math.sin(x * 60);
  let z0, z1, row;
  if (z > c1) {
    z0 = c1;
    z1 = kz + 0.03;
    row = 2;
  } else if (z > c2) {
    z0 = c2;
    z1 = c1;
    row = 1;
  } else {
    z0 = 0.03;
    z1 = c2;
    row = 0;
  }
  const ex = Math.min(fx, 1 - fx) * PITCH * fan;
  //
  o.dx = Math.abs(cx) < 1.5 * PITCH ? ex : 1;
  o.dz = row === 2 ? z - c1 : row === 1 ? Math.min(z - c2, c1 - z) : c2 - z;
  o.col = col;
  o.row = row;
  o.fx = fx;
  o.fz = (z - z0) / (z1 - z0);
  o.cx = cx;
  o.kz = kz;
  return o;
}
//
const DG = (() => {
  const ax = 0.026,
    az = 0.03,
    bx = 0.066,
    bz = 0.068,
    ex = bx - ax,
    ez = bz - az,
    l = Math.hypot(ex, ez);
  return [ax, az, ez / l, -ex / l];
})();
const diag = (x, z) => (x - DG[0]) * DG[2] + (z - DG[1]) * DG[3];
const f5 = (v) => (+v).toFixed(5);
export const quiltWgsl = () => /* wgsl */ `
//                                                                                                         
fn glv_quilt(p: vec2f) -> vec4f {
  let x = p.x; let z = p.y;
  let fan = mix(0.72, 1.0, clamp((z - 0.02) / 0.08, 0.0, 1.0)); let cx = x / fan;
  let kz = 0.103 - 6.0 * (x - 0.012) * (x - 0.012);
  let g = (cx + 0.0012 * sin(z * 95.0 + cx * 40.0) + ${f5(2 * PITCH)}) / ${f5(PITCH)};
  let col = floor(g); let fx = g - col;
  let off = 0.0022 * sin(col * 2.4 + 0.7);
  let c1 = kz - 0.022 + off; let c2 = kz - 0.047 - off * 0.7 + 0.002 * sin(x * 60.0);
  let dx = select(1.0, min(fx, 1.0 - fx) * ${f5(PITCH)} * fan, abs(cx) < ${f5(1.5 * PITCH)});
  let row = select(select(0.0, 1.0, z > c2), 2.0, z > c1);
  let dg = dot(p - vec2f(${f5(DG[0])}, ${f5(DG[1])}), vec2f(${f5(DG[2])}, ${f5(DG[3])}));
  return vec4f(dx, min(abs(z - c1), abs(z - c2)), dg, col * 3.0 + row);
}
`;

function backCreases(seed) {
  const r = rng(seed * 17 + 101),
    C = new Creases();
  //
  for (let col = 0; col < 4; col++)
    for (let row = 0; row < 3; row++) {
      const cx = (col - 1.5) * PITCH,
        kz = knuckleZ(cx),
        z = row === 0 ? 0.043 : row === 1 ? kz - 0.034 : kz - 0.008;
      const n = r() < 0.25 ? 0 : r() < 0.6 ? 1 : 2;
      for (let i = 0; i < n; i++) {
        const zz = z + (r() - 0.5) * 0.012,
          x = cx * lerp(0.72, 1, clamp((zz - 0.02) / 0.08)) + (r() - 0.5) * 0.008;
        C.add(
          x,
          zz,
          (r() - 0.5) * 0.9,
          0.006 + r() * 0.007,
          0.0006 + r() * 0.0007,
          0.0022 + r() * 0.0008,
          (r() - 0.5) * 0.004,
          0.5,
          r() < 0.5 ? 1 : -1,
        );
      }
    }
  //
  for (let i = 0; i < 5; i++)
    C.add(
      0.04 + r() * 0.025,
      0.04 + r() * 0.035,
      0.7 + r() * 0.7,
      0.008 + r() * 0.01,
      0.0006 + r() * 0.0005,
      0.003 + r() * 0.001,
      (r() - 0.5) * 0.005,
      0.6,
    );
  //
  for (let i = 0; i < 4; i++)
    C.add(
      -0.058 - r() * 0.012,
      0.035 + i * 0.012 + r() * 0.006,
      (r() - 0.5) * 0.8,
      0.007 + r() * 0.006,
      0.001 + r() * 0.0008,
      0.002,
      0.002,
      0.5,
    );
  return C;
}
function palmCreases(seed) {
  const r = rng(seed * 13 + 202),
    C = new Creases();
  for (let i = 0; i < 7; i++) {
    const a = 2.2 + i * 0.22 + r() * 0.15,
      R = 0.062 + (r() - 0.5) * 0.012,
      x = 0.085 + Math.cos(a) * R,
      z = 0.04 + Math.sin(a) * R;
    C.add(x, z, a + (r() - 0.5) * 0.9, 0.008 + r() * 0.008, 0.0007 + r() * 0.0006, 0.0024, (r() - 0.5) * 0.004, 0.5);
  }
  for (let i = 0; i < 3; i++)
    C.add(-0.04 + r() * 0.05, 0.045 + r() * 0.03, (r() - 0.5) * 0.6, 0.014 + r() * 0.01, 0.0006, 0.0035, 0.003, 0.5);
  return C;
}

/* 
                                                                                       
                                                                                                                    
                                                                                                              
 */
export function handRelief({ seed = 1, edge = 0.0017, gain = 1, full = 1 } = {}) {
  const frames = modelFrames();
  const D = ALL.map((_, k) => digitCreases(k, seed));
  const back = backCreases(seed),
    palm = palmCreases(seed);
  //
  const minW = edge * 0.8,
    sw = Math.max(0.0016, edge * 0.85),
    ripK = sstep(0.0032, 0.002, edge),
    soft = Math.max(1.6, edge / 0.0011);
  const cuts = [0, 1, 2].map((i) => {
    const a = frames[i + 1],
      b = frames[i + 2],
      o = mix(a.o, b.o, 0.5),
      dir = norm(add(a.R[2], b.R[2]));
    return { o, dir, n: norm([dir[2], 0, -dir[0]]) };
  });
  const loc = (k, x, y, z, o) => {
    const F = frames[k],
      px = x - F.o[0],
      py = y - F.o[1],
      pz = z - F.o[2],
      R = F.R;
    for (let i = 0; i < 3; i++) o[i] = px * R[i][0] + py * R[i][1] + pz * R[i][2];
    return o;
  };
  const L = [0, 0, 0],
    Q = {};
  const circ = ALL.map((_, k) => circOf(k));
  const digit = (k, l, o) => {
    const d = ALL[k],
      C = circ[k],
      hc = C / 2,
      s = l[2],
      ang = Math.atan2(l[0], l[1]);
    const x = (ang / 6.2831853) * C,
      q = Math.abs(x) / hc;
    let px = x - hc;
    px -= C * Math.round(px / C);
    let sx = k === 0 ? px + 0.24 * hc : px;
    sx -= C * Math.round(sx / C);
    const cl = capLen(k),
      cb = capBack(k),
      e = Math.min(1, (1 - q) * 1.15);
    const cap = s - (d.len - cl) - (cl - cb) * e * e,
      strip = Math.min(0.48 * hc - Math.abs(sx), s - (k === 0 ? 0.012 : 0));
    const sd = Math.max(cap, strip),
      rub = sstep(-0.0012, 0.0012, sd);
    let h = 0;
    let dyn = 0,
      drv = 0,
      cav = 0;
    let j = k ? 0 : 1;
    for (let m = j + 1; m < 3; m++) if (Math.abs(s - d.J[m]) < Math.abs(s - d.J[j])) j = m;
    drv = k * 3 + j;
    if (rub < 1) {
      const sdq = (q - SEAM_Q) * hc,
        run = sstep(k ? 0.018 : 0.02, k ? 0.034 : 0.036, s) * (1 - rub);
      //
      //
      const mask =
        sstep(-0.003, -0.011, sdq) *
        (1 - sstep(-0.006, 0, cap)) *
        (1 - rub) *
        sstep(k ? 0.0 : 0.03, k ? 0.02 : 0.045, s);
      const near = Math.max(gauss(s - d.J[1], 0.016), gauss(s - d.J[2], 0.012));
      const cr =
        ripK > 0 && mask > 0
          ? clamp(ripple(k, x, s, hc * SEAM_Q, soft), -1.3, 1) * RIPPLE.depth * 0.7 * (0.85 + 0.3 * near) * mask * ripK
          : 0;
      //
      h += cr;
      dyn -= cr * 0.25 * near;
      h += (panelSeam(sdq, sw) - 0.0003) * run * (k ? 1 : 0.5);
      //
      h += 0.0004 * (vn(x / 0.014, s / 0.018, 40 + k) - 0.5) * mask;
    }
    if (rub > 0) {
      //
      let r = 0.0006 * sstep(-0.001, 0.005, sd);
      const cr = D[k].inn.at(px, s, minW) * sstep(0.0, 0.006, sd) * (k ? sstep(0.008, 0.02, s) : 1);
      r += cr * 0.45;
      dyn += cr * 0.3 * rub;
      h += r * rub;
    }
    o.h = h;
    o.dyn = dyn;
    o.drv = drv;
    o.cav = cav;
    o.rub = rub;
    return o;
  };
  const body = (x, y, z0, ny, o) => {
    const my = midY(x, z0),
      top = sstep(-0.006, 0.008, y - my);
    const [bx, z] = bodyUV(x, y, z0);
    let h = 0,
      cav = 0,
      rub = 0,
      dyn = 0,
      drv = 0;
    const on = sstep(0.022, 0.034, z);
    if (top > 0 && on > 0) {
      quilt(bx, z, Q);
      const dg = diag(bx, z),
        inQ = sstep(-0.006, 0.01, -dg) * (1 - sstep(0.054, 0.072, Math.abs(Q.cx)));
      //
      const deep = lerp(0.75, 1, sstep(Q.kz - 0.036, Q.kz - 0.012, z));
      const px = 1 - Math.exp(-Q.dx / (0.009 * (1.4 - 0.5 * deep))),
        pz = 1 - Math.exp(-Q.dz / 0.008),
        pg = 1 - Math.exp(-Math.max(0, -dg) / 0.008);
      const puff =
        lerp(1, px, 0.75 * deep) * lerp(1, pz, 0.35) * lerp(1, pg, 0.35) * (0.9 + 0.2 * h2(Q.col, Q.row, 3 + seed));
      let t = (0.0028 * puff - 0.0018) * inQ;
      const g =
        Math.min(
          seam(Q.dx, z, 0.0019 * deep, sw * 1.3, Math.round(Q.cx / PITCH + 2)),
          seam(Q.dz, bx, 0.0007, sw * 1.3, z > Q.kz - 0.034 ? 7 : 8),
        ) *
          inQ +
        seam(dg, bx + z, 0.0004, sw * 1.8, 21) * sstep(0.02, 0.035, bx) * (1 - sstep(0.06, 0.075, bx));
      const cr = 0.5 * back.at(bx, z, minW);
      t += g + cr + 0.0006 * (vn(bx / 0.022, z / 0.022, 77) - 0.5);
      //
      t += full * 0.0012 * (1 - sstep(Q.kz - 0.02, Q.kz + 0.005, z));
      h += t * top * on;
      cav += clamp(-cr / 0.0015) * 0.6 * top * on;
    }
    if (top < 1 && on > 0) {
      const pd = palmPad(bx, z),
        m = sstep(-0.0012, 0.0012, pd);
      const c2 = Math.hypot(bx - 0.085, z - 0.04) - 0.062;
      const c1 = z - (0.086 - 0.12 * bx + 2 * bx * bx),
        c1m = sstep(0, 0.01, c2);
      const main =
        -(gauss(c2, 0.003) * 0.0018 + 0.0012 * c1m * gauss(c1, 0.0026)) + 0.0006 * gauss(Math.abs(c2) - 0.006, 0.003);
      const cr = main + palm.at(bx, z, minW);
      const t = (0.0005 * sstep(0, 0.004, pd) + cr) * m;
      const w = (1 - top) * on;
      h += t * w;
      rub = m * (1 - top);
    }
    o.h = h;
    o.dyn = dyn;
    o.drv = drv;
    o.cav = cav;
    o.rub = rub;
    return o;
  };
  const A = {},
    B = {},
    T = {};
  return (x, y, z, o = {}) => {
    //
    let u = 0;
    for (let i = 0; i < 3; i++) {
      const c = cuts[i],
        dx = x - c.o[0],
        dz = z - c.o[2],
        al = dx * c.dir[0] + dz * c.dir[2];
      u += sstep(0.004, -0.004, al > 0 ? dx * c.n[0] + dz * c.n[2] : dx);
    }
    const k = 1 + clamp(Math.round(u), 0, 3);
    loc(k, x, y, z, L);
    const wf = z < 0.06 ? 0 : sstep(-0.012, 0.022, L[2]);
    //
    loc(0, x, y, z, T);
    const tr = Math.hypot(T[0], T[1]);
    const wt =
      T[2] > 0.0 && tr < 0.04
        ? sstep(0.012, 0.034, T[2]) * sstep(0.036, 0.026, tr) * sstep(-0.016, 0.008, palmD(x, y, z) + 0.004)
        : 0;
    let h = 0,
      dyn = 0,
      cav = 0,
      rub = 0,
      drv = 0;
    const wb = (1 - wf) * (1 - wt);
    if (wb > 0) {
      body(x, y, z, 0, B);
      h += B.h * wb;
      cav += B.cav * wb;
      rub += B.rub * wb;
    }
    if (wf > 0 && wt < 1) {
      digit(k, L, A);
      const w = wf * (1 - wt);
      h += A.h * w;
      dyn += A.dyn * w;
      cav += A.cav * w;
      rub += A.rub * w;
      drv = A.drv;
    }
    if (wt > 0) {
      digit(0, T, A);
      h += A.h * wt;
      dyn += A.dyn * wt;
      cav += A.cav * wt;
      rub += A.rub * wt;
      if (wt > 0.5) drv = A.drv;
    }
    o.h = h * gain;
    o.dyn = dyn * gain;
    o.drv = drv;
    o.cav = cav;
    o.rub = rub;
    return o;
  };
}

//
/*                                                                            */
export const CUFF_SEAM = 0.64;
/* 
                                                                                                                         
                                                                   
 */
export function gauntletShape({ len = 0.084, radius = 0.065, ring = false, seed = 1, edge = 0.002, gain = 1 }) {
  const r = rng(seed * 101 + 7),
    form = cuffForm({ len, radius, ring }),
    { wrist, over, L, C } = form;
  const big = new Creases(C, 0.012),
    small = new Creases(C, 0.01);
  //
  const from = 0.03,
    span = L - from;
  //
  const n = Math.round((9 * span) / 0.105);
  for (let i = 0; i < n; i++) {
    const x = (i * 0.618 + r() * 0.15) * C,
      y = from + span * (0.15 + 0.65 * ((i * 0.382 + r() * 0.25) % 1));
    const a = (r() < 0.6 ? 1 : -1) * (0.1 + r() * 0.4),
      l = 0.05 + r() * 0.05;
    big.add(
      x,
      y,
      a,
      l,
      (0.003 + r() * 0.0018) * gain,
      0.0075 + r() * 0.003,
      (r() - 0.5) * 0.018,
      0.6,
      r() < 0.7 ? 1 : -1,
    );
  }
  //
  for (let i = 0; i < 9; i++) {
    const x = ((i + r() * 0.7) / 9) * C,
      h0 = vOfZ(over(thOf((x / C - 0.25) * 6.2831853)));
    big.add(
      x,
      h0 + 0.022 + r() * 0.015,
      1.57 + (r() - 0.5) * 0.7,
      0.025 + r() * 0.02,
      (0.0022 + r() * 0.0014) * gain,
      0.009 + r() * 0.004,
      (r() - 0.5) * 0.008,
      0.7,
      r() < 0.5 ? 1 : -1,
    );
  }
  //
  for (let g = 0; g < 7; g++) {
    const gx = r() * C,
      gy = from + span * (0.2 + 0.6 * r()),
      ga = (r() - 0.5) * 1.1,
      m = 2 + ((r() * 2.5) | 0);
    for (let i = 0; i < m; i++)
      small.add(
        gx + (r() - 0.5) * 0.035,
        gy + (i - m / 2) * (0.012 + r() * 0.006),
        ga + (r() - 0.5) * 0.5,
        0.016 + r() * 0.02,
        (0.0012 + r() * 0.001) * gain,
        0.0055 + r() * 0.0015,
        (r() - 0.5) * 0.008,
        0.6,
        r() < 0.5 ? 1 : -1,
      );
  }
  const minW = edge * 1.2,
    sw = Math.max(0.0025, edge * 0.9);
  const o = { r: 0, z: 0, cav: 0, fold: 0, s: 0, d: 0 };
  const f = (th, t) => {
    const z = form.zOf(th, t),
      s = vOfZ(z),
      d = s - vOfZ(over(th)),
      x = (patA(th) / 6.2831853 + 0.25) * C,
      base = form.rOf(th, t),
      close = sstep(0.75, 0.97, t);
    const env = (0.3 + 0.7 * sstep(0.0, 0.2, t)) * (1 - close);
    const b = big.at(x, s, minW) * env,
      sm = small.at(x, s, minW) * env;
    //
    let gs = x - 0.45 * C;
    gs -= C * Math.round(gs / C);
    let gs2 = x + 0.05 * C;
    gs2 -= C * Math.round(gs2 / C);
    const sm2 =
      Math.min(seam(gs, s, 0.0012, sw, 1), seam(gs2, s, 0.0012, sw, 2), seam(s - L * CUFF_SEAM, x, 0.001, sw, 3)) *
      (1 - close);
    //
    const hem = 0.001 * (1 - sstep(0.009, 0.013, d)) + seam(d - 0.012, x, 0.0009, sw, 4);
    const fold = 0.007 * Math.tanh((b + sm) / 0.007);
    let rr = base + fold + sm2 + hem;
    //
    const floor = wrist(th, z) + 0.003;
    if (rr < floor + 0.004) rr = lerp(floor + 0.004 * Math.exp((rr - floor - 0.004) / 0.004), rr, sstep(0.7, 0.95, t));
    o.r = rr;
    o.z = z + 0.15 * 0.006 * Math.tanh(b / 0.006);
    o.cav = clamp(-fold / 0.005);
    o.fold = fold;
    o.s = s;
    o.d = d;
    return o;
  };
  f.C = C;
  f.L = L;
  f.over = over;
  f.uAt = form.uAt;
  f.run = len + 0.024;
  return f;
}

/*                                                                           */
export function shirr(u, t, seed = 1) {
  const row = t * 4,
    ri = Math.min(3, Math.floor(row)),
    ch = row - ri;
  const puff = Math.pow(Math.sin(Math.PI * ch), 0.7);
  const g = u / 0.008 + vn(u / 0.016, ri * 3.1, seed) * 1.6 + ri * 0.37,
    gi = Math.floor(g),
    gt = (g - gi) * 2 - 1;
  const k = 0.5 + h2(gi, ri, seed);
  return { h: puff * (0.001 + 0.0009 * (1 - gt * gt) * k), cav: clamp(1 - puff * 1.3 + 0.2 * gt * gt) };
}
