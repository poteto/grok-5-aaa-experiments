//
import { clamp, sat, mix, sstep as ss, hash, ihash, rand, noise, bil, blur } from '../range/rutil.js';
export { clamp, sat, mix, ss, hash, ihash, rand, noise, bil, blur };

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

//
export const JOINTS = [
  { name: 'A', n: norm([0.83, 0.25, -0.5]), share: 0.45 },
  { name: 'B', n: norm([0.7, 0.43, 0.57]), share: 0.25 },
  { name: 'C', n: norm([-0.47, 0.87, 0.14]), share: 0.2 },
  { name: 'D', n: norm([0.31, 0.65, -0.69]), share: 0.1 },
];
//
export const PAL = {
  fresh: [0.22, 0.22, 0.22],
  mid: [0.135, 0.134, 0.132],
  old: [0.098, 0.1, 0.103],
  vein: [0.36, 0.355, 0.345],
  iron: [0.86, 0.73, 0.6],
  stain: 0.5,
  lichen: [0.16, 0.165, 0.155],
  lichenG: [0.16, 0.17, 0.128],
  scree: [0.15, 0.145, 0.138],
  screeFresh: [0.2, 0.196, 0.19],
  screeOld: [0.11, 0.107, 0.102],
  soil: [0.075, 0.064, 0.052],
  turfDry: [0.1, 0.094, 0.058],
  turfDamp: [0.056, 0.068, 0.032],
};
export const v3 = (c) => `vec3f(${c.map((v) => (+v).toFixed(4)).join(',')})`;
export const f4 = (v) => (+v).toFixed(4);

//
//
//
export const VW = 8;
export class Mesh {
  constructor(cap = 65536) {
    this.nv = 0;
    this.ni = 0;
    this.alloc(cap);
    this.idx = new Uint32Array(cap * 6);
  }
  alloc(cap) {
    const b = new ArrayBuffer(cap * 32);
    if (this.buf) new Uint8Array(b).set(new Uint8Array(this.buf, 0, this.nv * 32));
    this.cap = cap;
    this.buf = b;
    this.F = new Float32Array(b);
    this.S = new Int8Array(b);
    this.U = new Uint8Array(b);
  }
  //
  v(x, y, z, nx, ny, nz) {
    if (this.nv === this.cap) this.alloc(this.cap * 2);
    const i = this.nv++,
      o = i * 32,
      S = this.S,
      U = this.U,
      F = this.F;
    F[i * 8] = x;
    F[i * 8 + 1] = y;
    F[i * 8 + 2] = z;
    S[o + 12] = nx * 127;
    S[o + 13] = ny * 127;
    S[o + 14] = nz * 127;
    S[o + 15] = 0;
    S[o + 16] = nx * 127;
    S[o + 17] = ny * 127;
    S[o + 18] = nz * 127;
    S[o + 19] = 0;
    U[o + 20] = 255;
    U[o + 21] = 200;
    U[o + 22] = 255;
    U[o + 23] = 100;
    U[o + 24] = 0;
    U[o + 25] = 80;
    U[o + 26] = 0;
    U[o + 27] = 0;
    U[o + 28] = 0;
    U[o + 29] = 128;
    U[o + 30] = 128;
    U[o + 31] = 0;
    return i;
  }
  set(i, ch, val) {
    this.U[i * 32 + ch] = val <= 0 ? 0 : val >= 1 ? 255 : val * 255 + 0.5;
  }
  broad(i, x, y, z) {
    const o = i * 32 + 16;
    this.S[o] = x * 127;
    this.S[o + 1] = y * 127;
    this.S[o + 2] = z * 127;
  }
  edge(i, e) {
    this.S[i * 32 + 15] = clamp(e, -1, 1) * 127;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.idx.length) {
      const n = new Uint32Array(this.idx.length * 2);
      n.set(this.idx);
      this.idx = n;
    }
    this.idx[this.ni++] = a;
    this.idx[this.ni++] = b;
    this.idx[this.ni++] = c;
  }
  done() {
    return { vb: this.buf.slice(0, this.nv * 32), ib: this.idx.slice(0, this.ni) };
  }
}
//
export const CH = {
  ao: 20,
  sky: 21,
  sun: 22,
  bounce: 23,
  fresh: 24,
  dmg: 25,
  turf: 26,
  scree: 27,
  flow: 28,
  id: 29,
  tone: 30,
  wet: 31,
};
