import * as LODK from './kit/lod.js';
import * as DEN from './kit/densify.js';
import * as LAY from './kit/layout.js';
export * from './kit/lod.js';
export * from './kit/densify.js';
export * from './kit/layout.js';
import { buildHierarchy as attrBuild } from './attrs.js';
export const kit = { ...LODK, ...DEN, ...LAY, buildHierarchy: attrBuild };

export const BUDGET = {
  trunk: { source: 1.2e6, drawn: 700000, ms: 1.2, load: 0.8, mb: 15 },
  dead: { source: 1.6e6, drawn: 700000, ms: 1.2, load: 0.8, mb: 20 },
  bole: { source: 2.4e6, drawn: 450000, ms: 0.7, load: 0.8, mb: 20 },
  crown: { source: 0, drawn: 400000, ms: 1.6, load: 0.4, mb: 5 },
  cover: { source: 0.8e6, drawn: 400000, ms: 1.0, load: 0.5, mb: 10 },
  rock: { source: 1.5e6, drawn: 400000, ms: 0.5, load: 0.6, mb: 20 },
  grid: { source: 0, drawn: 300000, ms: 0.4, load: 0.3, mb: 5 },
};

export function footprint(views, { margin = 0.5, off = 4 } = {}) {
  return (x, y, z) => {
    let best = Infinity;
    for (const v of views) {
      const a = x - v.eye[0],
        b = y - v.eye[1],
        c = z - v.eye[2];
      const d = Math.max(0.3, Math.sqrt(a * a + b * b + c * c)),
        m = (d * v.ty) / 540;
      if (m >= best) continue;
      const f = a * v.fwd[0] + b * v.fwd[1] + c * v.fwd[2];
      const inside =
        f > -margin &&
        Math.abs(a * v.right[0] + b * v.right[1] + c * v.right[2]) < f * v.tx + margin &&
        Math.abs(a * v.up[0] + b * v.up[1] + c * v.up[2]) < f * v.ty + margin;
      const q = inside ? m : m * off;
      if (q < best) best = q;
    }
    return best;
  };
}
export function viewOf(eye, target, fovYDeg, aspect = 16 / 9, id = '') {
  const nz = (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const fwd = nz([target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]]),
    right = nz(cr(fwd, [0, 1, 0])),
    up = cr(right, fwd),
    ty = Math.tan((fovYDeg * Math.PI) / 360);
  return { eye: [...eye], fwd, right, up, ty, tx: ty * aspect, id };
}

export function sunBake(P, N, I, sun, { texel = 0.004, reach = 0.25, bias, maxSize = 2048 } = {}) {
  const nv = P.length / 3,
    out = new Float32Array(nv).fill(1);
  const l = Math.hypot(...sun) || 1,
    L = sun.map((v) => v / l);
  let A = [L[2], 0, -L[0]];
  const al = Math.hypot(...A) || 1;
  A = A.map((v) => v / al);
  const B = [L[1] * A[2] - L[2] * A[1], L[2] * A[0] - L[0] * A[2], L[0] * A[1] - L[1] * A[0]];
  const S = new Float32Array(nv * 3);
  let x0 = 1e9,
    y0 = 1e9,
    x1 = -1e9,
    y1 = -1e9;
  for (let i = 0; i < nv; i++) {
    const x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2];
    S[i * 3] = x * A[0] + y * A[1] + z * A[2];
    S[i * 3 + 1] = x * B[0] + y * B[1] + z * B[2];
    S[i * 3 + 2] = x * L[0] + y * L[1] + z * L[2];
  }
  for (let t = 0; t < I.length; t++) {
    const i = I[t] * 3;
    if (S[i] < x0) x0 = S[i];
    if (S[i] > x1) x1 = S[i];
    if (S[i + 1] < y0) y0 = S[i + 1];
    if (S[i + 1] > y1) y1 = S[i + 1];
  }
  if (x1 < x0) return out;
  const ts = Math.max(texel, Math.max(x1 - x0, y1 - y0) / maxSize),
    W = Math.ceil((x1 - x0) / ts) + 3,
    H = Math.ceil((y1 - y0) / ts) + 3;
  const Z = new Float32Array(W * H).fill(-1e9);
  for (let i = 0; i < nv; i++) {
    S[i * 3] = (S[i * 3] - x0) / ts + 1;
    S[i * 3 + 1] = (S[i * 3 + 1] - y0) / ts + 1;
  }
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ax = S[a],
      ay = S[a + 1],
      az = S[a + 2],
      bx = S[b],
      by = S[b + 1],
      bz = S[b + 2],
      cx = S[c],
      cy = S[c + 1],
      cz = S[c + 2];
    for (const q of [a, b, c]) {
      const o = (S[q + 1] | 0) * W + (S[q] | 0);
      if (S[q + 2] > Z[o]) Z[o] = S[q + 2];
    }
    const i0 = Math.ceil(Math.min(ax, bx, cx) - 0.5),
      i1 = Math.floor(Math.max(ax, bx, cx) - 0.5),
      j0 = Math.ceil(Math.min(ay, by, cy) - 0.5),
      j1 = Math.floor(Math.max(ay, by, cy) - 0.5);
    if (i1 < i0 || j1 < j0) continue;
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(det) < 1e-9) continue;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const px = i + 0.5 - ax,
          py = j + 0.5 - ay,
          u = (px * (cy - ay) - (cx - ax) * py) / det,
          v = ((bx - ax) * py - px * (by - ay)) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const z = az + (bz - az) * u + (cz - az) * v,
          o = j * W + i;
        if (z > Z[o]) Z[o] = z;
      }
  }
  const bs = bias ?? ts * 2.5;
  for (let i = 0; i < nv; i++) {
    const nx = N[i * 3],
      ny = N[i * 3 + 1],
      nz = N[i * 3 + 2];
    const sx = S[i * 3] + (nx * A[0] + ny * A[1] + nz * A[2]) * 1.0,
      sy = S[i * 3 + 1] + (nx * B[0] + ny * B[1] + nz * B[2]) * 1.0,
      sz = S[i * 3 + 2] + (nx * L[0] + ny * L[1] + nz * L[2]) * ts;
    let lit = 0;
    for (let k = 0; k < 4; k++) {
      const ii = Math.min(W - 1, Math.max(0, (sx + (k & 1 ? 0.6 : -0.6)) | 0)),
        jj = Math.min(H - 1, Math.max(0, (sy + (k & 2 ? 0.6 : -0.6)) | 0));
      const d = Z[jj * W + ii] - sz - bs;
      lit += d <= 0 ? 1 : Math.min(1, Math.max(0, (d - reach) / reach));
    }
    out[i] = lit / 4;
  }
  return out;
}

const TYPES = {
  f32: Float32Array,
  u32: Uint32Array,
  i32: Int32Array,
  u16: Uint16Array,
  i16: Int16Array,
  u8: Uint8Array,
  i8: Int8Array,
  f64: Float64Array,
};
const nameOf = (a) => Object.keys(TYPES).find((k) => a instanceof TYPES[k]);

export async function encode(arrays, meta = {}) {
  const list = [],
    parts = [];
  let at = 0;
  for (const [k, a0] of Object.entries(arrays)) {
    const a = a0 instanceof ArrayBuffer ? new Uint8Array(a0) : a0,
      t = nameOf(a);
    if (!t) throw new Error('encode: ' + k);
    const w = a.BYTES_PER_ELEMENT,
      src = new Uint8Array(a.buffer, a.byteOffset, a.byteLength),
      n = a.length,
      dst = new Uint8Array(src.length);
    for (let b = 0; b < w; b++) for (let i = 0; i < n; i++) dst[b * n + i] = src[i * w + b];
    list.push([k, a0 instanceof ArrayBuffer ? 'ab' : t, at, n]);
    parts.push(dst);
    at += Math.ceil(dst.length / 8) * 8;
  }
  const head = new TextEncoder().encode(JSON.stringify({ list, meta })),
    hl = Math.ceil((head.length + 8) / 8) * 8;
  const out = new Uint8Array(hl + at);
  new Uint32Array(out.buffer, 0, 2).set([0x31424f4c, head.length]);
  out.set(head, 8);
  list.forEach((e, i) => out.set(parts[i], hl + e[2]));
  return new Uint8Array(
    await new Response(new Blob([out]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer(),
  );
}
export async function decode(bytes) {
  const buf = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const [magic, n] = new Uint32Array(buf, 0, 2);
  if (magic !== 0x31424f4c) throw new Error('not a lod blob');
  const { list, meta } = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))),
    hl = Math.ceil((n + 8) / 8) * 8,
    arrays = {};
  for (const [k, t, at, len] of list) {
    const C = TYPES[t === 'ab' ? 'u8' : t],
      a = new C(len),
      w = C.BYTES_PER_ELEMENT,
      dst = new Uint8Array(a.buffer),
      src = new Uint8Array(buf, hl + at, len * w);
    for (let b = 0; b < w; b++) for (let i = 0; i < len; i++) dst[i * w + b] = src[b * len + i];
    arrays[k] = t === 'ab' ? a.buffer : a;
  }
  return { arrays, meta };
}

export async function loadBlob(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('missing ' + url);
  return decode(await r.arrayBuffer());
}

export { seenFoot, extraViews, withExtra } from './paths.js';

export function thin(items, keep, o = {}) {
  const n = typeof items === 'number' ? items : items.length,
    f = Math.min(1, Math.max(0, keep)),
    seed = (o.seed || 0) * 7919;
  const rank = new Float64Array(n),
    order = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    let x = Math.imul(i + 1 + seed, 0x9e3779b1);
    x ^= x >>> 15;
    x = Math.imul(x, 0x85ebca6b);
    x ^= x >>> 13;
    x = Math.imul(x, 0xc2b2ae35);
    x ^= x >>> 16;
    const u = ((x >>> 0) + 0.5) / 4294967296,
      w = o.weight ? Math.max(1e-6, o.weight(typeof items === 'number' ? i : items[i], i)) : 1;
    rank[i] = -Math.log(u) / w;
    order[i] = i;
  }
  order.sort((a, b) => rank[a] - rank[b] || a - b);
  const count = n && f > 0 ? Math.max(1, Math.round(n * f)) : 0,
    kept = order.slice(0, count).sort(),
    mask = new Uint8Array(n);
  for (const i of kept) mask[i] = 1;
  const g = count ? n / count : 1;
  return { keep: kept, order, count, mask, scale: Math.min(o.max || 4, o.area ? Math.sqrt(g) : g) };
}

export { buildHierarchy } from './attrs.js';
