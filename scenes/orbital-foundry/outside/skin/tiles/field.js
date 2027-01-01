//
//
import { cellHash, r4, pcg } from '../tiles.js';

export const REC = 16; //
//
//
//
const SECTIONS = [4, 4, 3, 3, 4, 3];
export const ODD = 0.07,
  LEAN = [0.38, 0.6];

const q8 = (v) => Math.max(0, Math.min(255, Math.round(127.5 + 127.5 * v)));
export const s8 = (b) => (b - 127.5) / 127.5;
const gauss = (a, b) => (a + b - 1) * 1.4; //
const h4 = (i, j, s) => r4(cellHash(i, j, s));

export function sectionOf(pr, x) {
  let r = (x - pr.weld0) / pr.ring,
    k = 0;
  for (const n of SECTIONS) {
    if (r < n) return k;
    r -= n;
    k++;
  }
  return k + Math.floor(r / 2);
}

/*                                                                                                                   */
export function identity(i, j, seed) {
  const h = cellHash(i, j, seed),
    r = r4(h),
    r2 = r4(pcg(h ^ 0x51ed27)),
    r3 = r4(pcg(h ^ 0x2545f491));
  //
  const odd = r3[0] < ODD;
  const mag = odd ? 0.85 + 0.15 * r3[2] : LEAN[0] + (LEAN[1] - LEAN[0]) * r3[2],
    ang = r3[3] * 6.2831853;
  const fr = (v) => v - Math.floor(v),
    g = r2.map((v) => (v - 0.5) * 1.4);
  const sheen = odd
    ? (r3[1] < 0.4 ? -1 : 1) * (0.8 + 0.2 * r2[2])
    : 0.42 * (fr(r3[0] * 7.31 + r2[1] * 3.17) + fr(r3[3] * 5.13 + r2[2] * 1.71) - 1);
  return {
    h,
    r,
    r2,
    r3,
    odd,
    tu: Math.cos(ang) * mag,
    tv: Math.sin(ang) * mag,
    tone: 0.6 * (g[0] + g[1]),
    rough: 0.75 * (g[2] + g[3]),
    sheen,
  };
}

//
//
const h2 = (i, j, s) => (cellHash(i, j, s) >>> 8) / 16777216;
export function vnoise(x, y, s) {
  const i = Math.floor(x),
    j = Math.floor(y),
    fx = x - i,
    fy = y - j,
    ux = fx * fx * (3 - 2 * fx),
    uy = fy * fy * (3 - 2 * fy);
  const a = h2(i, j, s),
    b = h2(i + 1, j, s),
    c = h2(i, j + 1, s),
    d = h2(i + 1, j + 1, s);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}
const ss = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const PATCH = [0.52, 0.7];
export const FIELD = { a: [3.0, 1.3], b: [1.1, 0.7], bias: [3.0, 1.8], felt: [0.9, 0.7], run: 0.075 };
/*                                             */
export const fieldOrigin = (seed) => [51.5 + ((seed >>> 0) % 97) * 3.1, 45.9 + ((seed >>> 0) % 89) * 1.7];
/* 
                                                                      
                                                                                                                          
                                                    
                                                             
 */
export function fieldAt(u, v, seed = 101) {
  const [ox, oy] = fieldOrigin(seed),
    x = u + ox,
    y = v + oy;
  const n = 0.68 * vnoise(x / FIELD.a[0], y / FIELD.a[1], 611) + 0.32 * vnoise(x / FIELD.b[0], y / FIELD.b[1], 612);
  return {
    patch: ss(PATCH[0], PATCH[1], n),
    bias: (vnoise(x / FIELD.bias[0], y / FIELD.bias[1], 613) - 0.5) * 2,
    felt: vnoise(x / FIELD.felt[0], y / FIELD.felt[1], 614),
  };
}
/*                                                     */
export const spreadOf = (patch, S = {}) => (S.quiet ?? 0.3) + ((S.lively ?? 1.35) - (S.quiet ?? 0.3)) * patch;

//
//
export function lotAt(i, v, seed) {
  const sec = Math.floor((i + 4) / 30),
    course = Math.floor((i + 2 * (sec & 1)) / 7);
  const C = r4(cellHash(course, 17, seed + 9)),
    run = 2.2 + 1.4 * C[0];
  const lotI = Math.floor((v + 30) / run + C[1] * 3);
  const L = r4(cellHash(course, lotI, seed + 1)).map((q) => q * 2 - 1),
    Sx = r4(cellHash(sec, 11, seed + 4241))[0] * 2 - 1;
  return {
    tone: L[1],
    rough: L[2],
    felt: L[3],
    broad: Math.max(-1, Math.min(1, 0.55 * Sx + 0.6 * L[0])),
    id: (sec * 16 + (lotI & 15)) & 255,
  };
}

/* 
                                                                                                         
                                                                                                                  
 */
export const JOINT = { lo: 0.45, hi: 1.6, gone: 0.16, area: 0.25 };
export function jointAt(er, area, vary = 1) {
  const e = er[2];
  let a = JOINT.lo + (JOINT.hi - JOINT.lo) * e;
  if (er[3] < JOINT.gone) a *= 0.3 + 0.2 * e;
  a *= 1 + JOINT.area * (ss(0.25, 0.75, area) * 2 - 1);
  return Math.max(0.1, 1 + (a * 1.085 - 1) * vary);
}

//
//
function clusters(pr) {
  const L = [];
  for (let k = 0; k < 8; k++) {
    const h = h4(k, 3, 771);
    L.push([pr.x0 + 0.3 + h[0] * 1.4, (h[1] - 0.5) * 13, 0.45 + h[2] * 0.4, k < 2 ? 0 : k < 5 ? 0.6 : 1.4]);
  }
  return L;
}

export function makeField(pr, P = 0.25) {
  const C = clusters(pr);
  /*                                                                                          */
  return function rec(out, o, b, i, j, x, y) {
    const I = identity(i, j, 101 + b * 7919),
      r5 = r4(pcg(I.h ^ 0x7f4a7c15));
    const sd = 101 + b * 7919,
      Lt = lotAt(i, y, sd),
      Fd = fieldAt((i * P * Math.sqrt(3)) / 2, y, sd);
    out[o] = q8(Lt.tone);
    out[o + 1] = q8(Lt.rough);
    out[o + 2] = q8(Lt.felt);
    out[o + 3] = q8(Lt.broad);
    out[o + 4] = q8(I.tu);
    out[o + 5] = q8(I.tv);
    out[o + 6] = q8(gauss(r5[0], r5[1]) * 0.8);
    out[o + 7] = q8(0.4 * gauss(r5[2], r5[3]) + (Fd.felt - 0.5) * 1.6);
    const r6 = r4(pcg(I.h ^ 0x1b873593));
    let rank = 255;
    for (const [cx, cy, cr, need] of C) {
      const d = Math.hypot(x - cx, y - cy) / cr;
      if (d < 1 && r6[0] < 0.4 * (1 - d * d)) rank = Math.min(rank, Math.round(need * 100 + r6[1] * 30));
    }
    out[o + 8] = Math.min(255, rank);
    out[o + 9] = (Math.floor(r6[2] * 6) % 6) | (Math.floor(r6[3] * 31) << 3);
    out[o + 10] = I.h & 255;
    out[o + 11] = (I.h >>> 8) & 255;
    out[o + 12] = q8(gauss(r5[2], r6[3]));
    out[o + 13] = q8(gauss(r5[1], r6[2]));
    out[o + 14] = Lt.id;
    out[o + 15] = q8(Fd.patch * 2 - 1);
  };
}

/*                                               */
export function layoutOf(plan) {
  let off = 0;
  return plan.B.map((bd) => {
    const jh = (bd.N >> 1) + 2; //
    const L = { idx: bd.idx, cols: bd.cols + 1, jh, w: 2 * jh + 1, off, N: bd.N };
    off += L.cols * L.w * REC;
    return L;
  });
}
export function bakeField(pr, plan) {
  const P = plan.P,
    du = (P * Math.sqrt(3)) / 2,
    L = layoutOf(plan),
    rec = makeField(pr, P);
  const last = L[L.length - 1],
    head = 16 + L.length * 16;
  const buf = new ArrayBuffer(head + last.off + last.cols * last.w * REC),
    u = new Uint32Array(buf, 0, head / 4),
    d = new Uint8Array(buf, head);
  u[0] = 0x334c4954;
  u[1] = L.length;
  u[2] = REC;
  u[3] = Math.round(P * 1e4);
  L.forEach((l, k) => {
    u.set([l.cols, l.jh, l.off, l.N], 4 + k * 4);
    const bd = plan.B[k];
    for (let i = 0; i < l.cols; i++) {
      const x = plan.M.xOf(bd.sOf(i * du));
      for (let j = -l.jh; j <= l.jh; j++)
        rec(d, l.off + (i * l.w + j + l.jh) * REC, k, i, j, x, (j + 0.5 * (i & 1)) * P);
    }
  });
  return new Uint8Array(buf);
}
/*                                                 */
export function reader(pr, plan, bytes) {
  const rec = makeField(pr, plan.P),
    tmp = new Uint8Array(REC);
  let L = null,
    d = null;
  if (bytes && bytes.byteLength > 16) {
    const u = new Uint32Array(bytes.buffer, bytes.byteOffset, 4);
    const want = layoutOf(plan);
    if (u[0] === 0x334c4954 && u[1] === want.length && u[2] === REC && u[3] === Math.round(plan.P * 1e4)) {
      const t = new Uint32Array(bytes.buffer, bytes.byteOffset + 16, want.length * 4);
      if (want.every((l, k) => t[k * 4] === l.cols && t[k * 4 + 1] === l.jh && t[k * 4 + 3] === l.N)) {
        L = want;
        d = new Uint8Array(bytes.buffer, bytes.byteOffset + 16 + want.length * 16);
      }
    }
  }
  const get = (b, i, j, x, y) => {
    const l = L && L[b];
    if (l && i < l.cols && Math.abs(j) <= l.jh) {
      const o = l.off + (i * l.w + j + l.jh) * REC;
      return d.subarray(o, o + REC);
    }
    rec(tmp, 0, b, i, j, x, y);
    return tmp.slice();
  };
  get.baked = !!L;
  return get;
}
