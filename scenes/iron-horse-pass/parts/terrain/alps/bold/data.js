//
//
export const DATA = 'alps-bold-land.bin';
export const MASKS = ['snow', 'talus', 'flow', 'forest', 'ice', 'zone', 'wear'];
const MAGIC = 0x48524e35,
  Q = 4,
  HD = 64,
  GH = 32;

//
//
//
function plane(v, L, nx, ny, S, B, q, keep, wide, b, o, enc) {
  const cx = nx / S + 1,
    bx = nx / B,
    sh = 31 - Math.clz32(S),
    bs = 31 - Math.clz32(B),
    R = new Int32Array(cx),
    half = (S * S) >> 1;
  let n = L.length;
  for (const x of keep) n += x * B * B;
  let c = o;
  const code = (A, w, j, i0, i1) => {
    if (!wide) {
      if (enc) b.set(A.subarray(j * w + i0, j * w + i1), c);
      else A.set(b.subarray(c, c + i1 - i0), j * w + i0);
      c += i1 - i0;
      return;
    }
    for (let i = i0; i < i1; i++, c++) {
      const k = j * w + i,
        pr = i && j ? A[k - 1] + A[k - w] - A[k - w - 1] : i ? A[k - 1] : j ? A[k - w] : 0;
      if (enc) {
        const d = A[k] - pr,
          z = d < 0 ? -2 * d - 1 : 2 * d;
        b[c] = z;
        b[n + c] = z >> 8;
      } else {
        const z = b[c] | (b[n + c] << 8);
        A[k] = pr + (z & 1 ? -((z + 1) >> 1) : z >> 1);
      }
    }
  };
  for (let j = 0; j <= ny >> sh; j++) code(L, cx, j, 0, cx);
  for (let j = 0; j < ny; j++) {
    const t = j & (S - 1),
      r = (j >> sh) * cx;
    for (let a = 0; a < cx; a++) R[a] = (L[r + a] * (S - t) + L[r + cx + a] * t) * q;
    for (let x = 0; x < bx; x++) {
      const i0 = x << bs;
      if (keep[(j >> bs) * bx + x]) code(v, nx, j, i0, i0 + B);
      else
        for (let i = i0; i < i0 + B; i++) {
          const s = i & (S - 1),
            a = i >> sh;
          v[j * nx + i] = (R[a] * (S - s) + R[a + 1] * s + half) >> (sh + sh);
        }
    }
  }
  return o + (wide ? 2 * n : n);
}

//
function planes(g, [B, S, q, MS, mq], keep, b, o, enc) {
  for (let m = -1; m < 7; m++) {
    const d = m < 0 || g.full & (1 << m) ? 1 : 2,
      nx = g.nx / d,
      ny = g.ny / d,
      s = (m < 0 ? S : MS) / d,
      qq = m < 0 ? q : mq;
    const T = m < 0 ? Int32Array : Uint8Array,
      L = new T((nx / s + 1) * (ny / s + 1));
    let v;
    if (enc) {
      const A = m < 0 ? g.h : g.M[MASKS[m]],
        C = g.lat(m, nx, ny, s);
      v = m < 0 ? Int32Array.from(A, (x) => Math.round(x * Q)) : A.slice();
      for (let k = 0; k < L.length; k++)
        L[k] = m < 0 ? Math.round((C[k] * Q) / qq) : Math.min((255 / qq) | 0, Math.round(C[k] / qq));
    } else v = new T(nx * ny);
    o = plane(v, L, nx, ny, s, B / d, qq, keep, m < 0, b, o, enc);
    if (enc) continue;
    if (m < 0) {
      g.h = new Float32Array(v.length);
      for (let k = 0; k < v.length; k++) g.h[k] = v[k] / Q;
    } else g.M[MASKS[m]] = v;
  }
  return o;
}

//
export function pack(grids, extra) {
  let cap = HD;
  for (const g of grids) cap += GH + g.nx * g.ny * 12;
  const out = new Uint8Array(cap),
    dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true);
  dv.setUint32(4, grids.length, true);
  extra.forEach((v, i) => dv.setFloat32(8 + i * 4, v, true));
  let o = HD;
  for (const g of grids) {
    dv.setUint32(o, g.nx, true);
    dv.setUint32(o + 4, g.ny, true);
    [g.u0, g.v0, g.c].forEach((v, i) => dv.setFloat32(o + 8 + i * 4, v, true));
    dv.setUint32(o + 20, g.full || 0, true);
    out.set(g.P, o + 24);
    o += GH;
    out.set(g.keep, o);
    o = planes(g, g.P, g.keep, out, o + g.keep.length, true);
  }
  return out.subarray(0, o);
}

export function unpack(buf) {
  if (!buf || buf.byteLength < HD) return null;
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== MAGIC) return null;
  const extra = Array.from({ length: 12 }, (_, i) => dv.getFloat32(8 + i * 4, true)),
    grids = [],
    b = new Uint8Array(buf);
  let o = HD;
  for (let q = 0; q < dv.getUint32(4, true); q++) {
    const nx = dv.getUint32(o, true),
      ny = dv.getUint32(o + 4, true);
    const [u0, v0, c] = [0, 1, 2].map((i) => dv.getFloat32(o + 8 + i * 4, true)),
      full = dv.getUint32(o + 20, true),
      P = b.subarray(o + 24, o + 29);
    o += GH;
    const g = { nx, ny, u0, v0, c, full, M: {} },
      keep = b.subarray(o, o + (nx * ny) / (P[0] * P[0]));
    o = planes(g, P, keep, b, o + keep.length, false);
    grids.push(g);
  }
  return { extra, grids };
}

//
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export function ownD(u, v) {
  const r = Math.hypot(u, v),
    b = (Math.atan2(u, v) * 180) / Math.PI,
    k = r / 57.29578;
  const out = ss(10000, 12000, Math.max(Math.abs(u), Math.abs(v)));
  const rIn = 4300 + (3600 - 4300) * ss(5, 25, Math.abs(b + 12));
  return Math.min((b + 38) * k + out * 5000, (62 - b) * k, (r - rIn) * 1.2);
}
export function ownW(u, v) {
  return ss(30, 600, ownD(u, v));
}
