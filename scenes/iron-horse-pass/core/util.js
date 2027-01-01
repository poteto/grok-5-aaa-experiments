export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

//
export function perspectiveRevInf(fovY, aspect, near, jx = 0, jy = 0) {
  const f = 1 / Math.tan(fovY / 2);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[8] = -jx;
  m[9] = -jy;
  m[11] = -1;
  m[14] = near;
  return m;
}
export function ortho(l, r, b, t, n, f) {
  //
  const m = new Float32Array(16);
  m[0] = 2 / (r - l);
  m[5] = 2 / (t - b);
  m[10] = -1 / (f - n);
  m[12] = -(r + l) / (r - l);
  m[13] = -(t + b) / (t - b);
  m[14] = -n / (f - n);
  m[15] = 1;
  return m;
}
export function lookAt(e, target, up = [0, 1, 0]) {
  const z = norm(sub(e, target));
  let x = cross(up, z);
  if (len(x) < 1e-5) x = cross([0, 0, 1], z);
  x = norm(x);
  const y = cross(z, x);
  return new Float32Array([
    x[0],
    y[0],
    z[0],
    0,
    x[1],
    y[1],
    z[1],
    0,
    x[2],
    y[2],
    z[2],
    0,
    -dot(x, e),
    -dot(y, e),
    -dot(z, e),
    1,
  ]);
}
export function mmul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
export function basis(e, target) {
  const f = norm(sub(target, e));
  let r = cross(f, [0, 1, 0]);
  if (len(r) < 1e-5) r = [1, 0, 0];
  r = norm(r);
  return { f, r, u: cross(r, f) };
}

//
const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);
export function toHalf(v) {
  f32[0] = v;
  const x = u32[0];
  let bits = (x >> 16) & 0x8000;
  const m = (x >> 12) & 0x07ff,
    e = (x >> 23) & 0xff;
  if (e < 103) return bits;
  if (e > 142) return bits | 0x7bff;
  if (e < 113) {
    const mm = (x & 0x007fffff) | 0x00800000;
    return bits | ((mm >> (114 - e)) >> 13);
  }
  return bits | ((e - 112) << 10) | (m >> 1);
}
const HALF = new Float32Array(65536);
for (let i = 0; i < 65536; i++) {
  const s = i & 0x8000 ? -1 : 1,
    e = (i >> 10) & 31,
    m = i & 1023;
  HALF[i] = s * (e === 0 ? (m / 1024) * 2 ** -14 : e === 31 ? 0 : (1 + m / 1024) * 2 ** (e - 15));
}
export const fromHalf = (h) => HALF[h];
export function halfArray(a) {
  const o = new Uint16Array(a.length);
  if (!(a instanceof Float32Array)) {
    for (let i = 0; i < a.length; i++) o[i] = toHalf(a[i]);
    return o;
  }
  const u = new Int32Array(a.buffer, a.byteOffset, a.length);
  for (let i = 0, n = a.length; i < n; i++) {
    const x = u[i],
      bits = (x >> 16) & 0x8000,
      e = (x >> 23) & 0xff;
    o[i] =
      e < 103
        ? bits
        : e > 142
          ? bits | 0x7bff
          : e < 113
            ? bits | ((((x & 0x007fffff) | 0x00800000) >> (114 - e)) >> 13)
            : bits | ((e - 112) << 10) | ((x >> 13) & 0x3ff);
  }
  return o;
}

//
export function encRGBE(src, stride = 3, off = 0, count = src.length / stride) {
  const o = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
    const r = Math.max(0, src[i * stride + off]),
      g = Math.max(0, src[i * stride + off + 1]),
      b = Math.max(0, src[i * stride + off + 2]);
    const m = Math.max(r, g, b);
    if (m < 1e-10) continue;
    const e = Math.ceil(Math.log2(m) + 1e-9);
    const s = 256 / 2 ** e;
    o[i * 4] = Math.min(255, r * s);
    o[i * 4 + 1] = Math.min(255, g * s);
    o[i * 4 + 2] = Math.min(255, b * s);
    o[i * 4 + 3] = clamp(e + 128, 1, 255);
  }
  return o;
}
export function decRGBE(b, dst, stride = 3, off = 0) {
  const n = b.length / 4;
  dst = dst || new Float32Array(n * stride);
  for (let i = 0; i < n; i++) {
    const e = b[i * 4 + 3];
    if (!e) continue;
    const s = 2 ** (e - 136);
    dst[i * stride + off] = (b[i * 4] + 0.5) * s;
    dst[i * stride + off + 1] = (b[i * 4 + 1] + 0.5) * s;
    dst[i * stride + off + 2] = (b[i * 4 + 2] + 0.5) * s;
  }
  return dst;
}

export async function gunzip(buf) {
  const u = new Uint8Array(buf);
  if (u[0] !== 0x1f || u[1] !== 0x8b) return buf;
  return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

//
const TYPES = {
  f32: Float32Array,
  u8: Uint8Array,
  u16: Uint16Array,
  i8: Int8Array,
  i16: Int16Array,
  u32: Uint32Array,
  i32: Int32Array,
};
export function pack(entries) {
  const head = {};
  const blobs = [];
  let off = 0;
  for (const [k, v] of Object.entries(entries)) {
    if (ArrayBuffer.isView(v)) {
      const t = Object.keys(TYPES).find((t) => v instanceof TYPES[t]);
      head[k] = [t, off, v.length];
      const b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
      blobs.push([off, b]);
      off += (b.length + 15) & ~15;
    } else head[k] = { v };
  }
  const j = new TextEncoder().encode(JSON.stringify(head));
  const start = (8 + j.length + 15) & ~15;
  const out = new Uint8Array(start + off);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x4b41424c, true);
  dv.setUint32(4, j.length, true);
  out.set(j, 8);
  for (const [o, b] of blobs) out.set(b, start + o);
  return out;
}
export function unpack(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x4b41424c) throw new Error('bad container');
  const jl = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, jl)));
  const start = (8 + jl + 15) & ~15;
  const o = {};
  for (const [k, v] of Object.entries(head)) o[k] = Array.isArray(v) ? new TYPES[v[0]](buf, start + v[1], v[2]) : v.v;
  return o;
}

//
export function sampleGrid(g, a, x, z) {
  const n = g.n,
    c = n / (2 * g.half);
  const fx = clamp((x + g.half) * c - 0.5, 0, n - 1.001),
    fz = clamp((z + g.half) * c - 0.5, 0, n - 1.001);
  const i = fx | 0,
    j = fz | 0,
    u = fx - i,
    v = fz - j,
    k = j * n + i;
  return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + n] * (1 - u) + a[k + n + 1] * u) * v;
}
export const gridInner = (g) => g.half - g.half / g.n; //
export function heightFrom(grids, x, z) {
  const m = Math.max(Math.abs(x), Math.abs(z));
  for (const g of grids) if (m < gridInner(g)) return sampleGrid(g, g.heights, x, z);
  const g = grids[grids.length - 1];
  return sampleGrid(g, g.heights, x, z);
}
