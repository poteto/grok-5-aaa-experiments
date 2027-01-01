export const EW = 8;
export const E_NEEDLE = 0,
  E_WOOD = 1,
  E_FROND = 2,
  E_SNOW = 3,
  E_CONE = 4;

const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);
export function half(v) {
  f32[0] = v;
  const x = u32[0],
    s = (x >>> 16) & 0x8000,
    e = ((x >>> 23) & 255) - 112,
    m = x & 0x7fffff;
  if (e <= 0) return e < -10 ? s : s | ((m | 0x800000) >>> (14 - e));
  if (e >= 31) return s | 0x7bff;
  return s | ((e << 10) + ((m + 0x1000) >>> 13));
}
const b8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

export class Elems {
  constructor() {
    this.list = [];
  }
  add(a, b, ra, rb, kind, tone = 1, ao = 1, rank = 0, seed = 0) {
    this.list.push([a[0], a[1], a[2], b[0], b[1], b[2], ra, rb, kind, tone, ao, rank, seed]);
  }
  get n() {
    return this.list.length;
  }
  area(skip = E_SNOW) {
    let s = 0;
    for (const e of this.list)
      if (e[8] !== skip) s += Math.hypot(e[3] - e[0], e[4] - e[1], e[5] - e[2]) * (e[6] + e[7]);
    return s;
  }
}
export function pack(list, out, at = 0) {
  const U = out.u,
    F = out.f;
  for (let i = 0; i < list.length; i++) {
    const e = list[i],
      o = (at + i) * EW;
    F[o] = e[0];
    F[o + 1] = e[1];
    F[o + 2] = e[2];
    F[o + 3] = e[3];
    F[o + 4] = e[4];
    F[o + 5] = e[5];
    U[o + 6] = (half(e[6]) | (half(e[7]) << 16)) >>> 0;
    U[o + 7] = ((e[8] & 15) | (b8(e[9] / 2) << 4) | (b8(e[10]) << 12) | (b8(e[11]) << 20) | ((e[12] & 15) << 28)) >>> 0;
  }
  return out;
}
export function store(n) {
  const f = new Float32Array(Math.max(1, n) * EW);
  return { f, u: new Uint32Array(f.buffer) };
}
