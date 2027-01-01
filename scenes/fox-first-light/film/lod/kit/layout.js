import { densify, interpolateSkin } from './densify.js';
import { creaseNormals } from './lod.js';

const T = {
  float32: [Float32Array, 0],
  float16: [Uint16Array, 0],
  unorm8: [Uint8Array, 255],
  snorm8: [Int8Array, 127],
  unorm16: [Uint16Array, 65535],
  snorm16: [Int16Array, 32767],
  uint8: [Uint8Array, 1],
  sint8: [Int8Array, 1],
  uint16: [Uint16Array, 1],
  sint16: [Int16Array, 1],
  uint32: [Uint32Array, 1],
  sint32: [Int32Array, 1],
};
const hf = new Float32Array(1),
  hu = new Uint32Array(hf.buffer);
function fromHalf(h) {
  const e = (h >> 10) & 31,
    m = h & 1023,
    s = h & 32768 ? -1 : 1;
  return s * (e === 0 ? m * 2 ** -24 : e === 31 ? (m ? NaN : Infinity) : (1 + m / 1024) * 2 ** (e - 15));
}
function toHalf(v) {
  hf[0] = v;
  const x = hu[0],
    s = (x >>> 16) & 32768,
    e = ((x >>> 23) & 255) - 112,
    m = x & 0x7fffff;
  if (e <= 0) return e < -10 ? s : s | Math.round((m | 0x800000) / 2 ** (14 - e));
  if (e >= 31) return s | 0x7c00;
  return s | Math.min(0x7bff, (e << 10) + Math.round(m / 8192));
}

function bytesOf(buf) {
  return buf instanceof ArrayBuffer
    ? new Uint8Array(buf)
    : Array.isArray(buf)
      ? new Uint8Array(Float32Array.from(buf).buffer)
      : new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}
function aligned(buf) {
  const b = bytesOf(buf);
  return b.byteOffset % 4 || b.byteLength % 4 ? b.slice() : b;
}

function fields(layout) {
  return layout.attributes.map((a, i) => {
    const m = /^([a-z]+(?:8|16|32))(?:x(\d))?$/.exec(a.format);
    if (!m || !T[m[1]]) throw new Error('unsupported vertex format ' + a.format);
    const [C, scale] = T[m[1]],
      int = scale === 1;
    return {
      C,
      scale,
      half: m[1] === 'float16',
      n: +(m[2] || 1),
      at: a.offset / C.BYTES_PER_ELEMENT,
      step: layout.arrayStride / C.BYTES_PER_ELEMENT,
      role: a.role || (i === 0 ? 'position' : i === 1 && !int ? 'normal' : int ? 'keep' : 'blend'),
      keep: new Set(a.keep || []),
    };
  });
}
function codec(f, ab) {
  const A = new f.C(ab.buffer, ab.byteOffset, ab.byteLength / f.C.BYTES_PER_ELEMENT),
    s = f.scale,
    signed = s === 127 || s === 32767;
  return {
    get: (i, k) => {
      const v = A[i * f.step + f.at + k];
      return f.half ? fromHalf(v) : s > 1 ? Math.max(-1, v / s) : v;
    },
    set: (i, k, v) => {
      A[i * f.step + f.at + k] = f.half
        ? toHalf(v)
        : s > 1
          ? Math.round(Math.max(signed ? -1 : 0, Math.min(1, v)) * s)
          : s === 1
            ? Math.round(v)
            : v;
    },
  };
}
function read(f, ab, nv, n = f.n, C = Float32Array) {
  const c = codec(f, ab),
    out = new C(nv * n);
  for (let i = 0; i < nv; i++) for (let k = 0; k < n; k++) out[i * n + k] = c.get(i, k);
  return out;
}

export function meshFromBuffer(buffer, indices, layout, count) {
  const ab = aligned(buffer),
    f = fields(layout).find((f) => f.role === 'position'),
    nv = count ?? Math.floor(ab.byteLength / layout.arrayStride);
  if (f.C === Float32Array)
    return {
      positions: new Float32Array(ab.buffer, ab.byteOffset, nv * f.step),
      stride: f.step,
      offset: f.at,
      indices,
    };
  return { positions: read(f, ab, nv, 3), indices };
}

export function densifyBuffer(buffer, indices, layout, o = {}) {
  const ab = aligned(buffer),
    S = layout.arrayStride,
    nv0 = o.vertexCount ?? Math.floor(ab.byteLength / S),
    F = fields(layout);
  const fp = F.find((f) => f.role === 'position'),
    fn = F.find((f) => f.role === 'normal');
  const mesh = { positions: read(fp, ab, nv0, 3), indices, weldTolerance: o.weldTolerance };
  if (fn) mesh.normals = read(fn, ab, nv0, 3);
  const d = densify(mesh, o),
    nv = d.positions.length / 3,
    par = d.parents;
  const out = new ArrayBuffer(nv * S),
    ob = new Uint8Array(out);
  ob.set(ab.subarray(0, nv0 * S));
  const W = new Uint32Array(out),
    w = S / 4;
  for (let i = nv0; i < nv; i++) {
    const a = par[i * 2] * w;
    for (let k = 0; k < w; k++) W[i * w + k] = W[a + k];
  }
  const fj = F.find((f) => f.role === 'joints'),
    fw = F.find((f) => f.role === 'weights');
  for (const f of F) {
    const c = codec(f, ob);
    if (f === fp || f === fn) {
      const src = f === fp ? d.positions : d.normals;
      for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) c.set(i, k, src[i * 3 + k]);
      continue;
    }
    if (f.role === 'keep') continue;
    if (fj && fw && (f === fj || f === fw)) {
      if (f === fj) {
        const r = interpolateSkin(d, read(fj, ab, nv0, fj.n, Uint32Array), read(fw, ab, nv0), fj.n),
          cw = codec(fw, ob);
        for (let i = nv0; i < nv; i++)
          for (let k = 0; k < f.n; k++) {
            c.set(i, k, r.joints[i * f.n + k]);
            cw.set(i, k, r.weights[i * f.n + k]);
          }
      }
      continue;
    }
    const dir = f.role === 'direction' || f.role === 'normal';
    for (let k = 0; k < f.n; k++) {
      if (f.keep.has(k) || (dir && k === 3)) continue;
      for (let i = nv0; i < nv; i++) c.set(i, k, (c.get(par[i * 2], k) + c.get(par[i * 2 + 1], k)) / 2);
    }
    if (dir)
      for (let i = nv0; i < nv; i++) {
        const x = c.get(i, 0),
          y = c.get(i, 1),
          z = c.get(i, 2),
          l = Math.sqrt(x * x + y * y + z * z);
        if (l > 1e-6) {
          c.set(i, 0, x / l);
          c.set(i, 1, y / l);
          c.set(i, 2, z / l);
        }
      }
  }
  return { buffer: out, indices: d.indices, vertexCount: nv, dense: d };
}

export function creaseBuffer(buffer, indices, layout, o = {}) {
  const ab = aligned(buffer),
    S = layout.arrayStride,
    nv0 = o.vertexCount ?? Math.floor(ab.byteLength / S),
    F = fields(layout);
  const fp = F.find((f) => f.role === 'position'),
    fn = F.find((f) => f.role === 'normal');
  const mesh = { positions: read(fp, ab, nv0, 3), indices, weldTolerance: o.weldTolerance };
  if (fn) mesh.normals = read(fn, ab, nv0, 3);
  const r = creaseNormals(mesh, o),
    nv = r.source.length,
    out = new ArrayBuffer(nv * S),
    ob = new Uint8Array(out);
  for (let i = 0; i < nv; i++) ob.set(ab.subarray(r.source[i] * S, r.source[i] * S + S), i * S);
  const cp = codec(fp, ob),
    cn = fn && codec(fn, ob);
  for (let i = 0; i < nv; i++)
    for (let k = 0; k < 3; k++) {
      cp.set(i, k, r.positions[i * 3 + k]);
      if (cn) cn.set(i, k, r.normals[i * 3 + k]);
    }
  return { buffer: out, indices: r.indices, vertexCount: nv, source: r.source };
}
