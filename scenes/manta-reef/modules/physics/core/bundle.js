import { Cache } from './cache.js';
import { SparseCache } from './sparse.js';
const MAGIC = 0x33594850;
const loadCache = (ab) => (new DataView(ab).getUint32(0, true) === 0x32594850 ? SparseCache.load(ab) : Cache.load(ab));
export function packParts(p) {
  const names = Object.keys(p).filter((k) => p[k]);
  if (names.length === 1) return p.cache;
  const hj = new TextEncoder().encode(JSON.stringify(names.map((k) => [k, p[k].byteLength]))),
    hp = (hj.length + 7) & ~7;
  const total = names.reduce((a, k) => a + ((p[k].byteLength + 7) & ~7), 8 + hp),
    b = new Uint8Array(total),
    dv = new DataView(b.buffer);
  dv.setUint32(0, MAGIC, true);
  dv.setUint32(4, hj.length, true);
  b.set(hj, 8);
  let o = 8 + hp;
  for (const k of names) {
    b.set(new Uint8Array(p[k]), o);
    o += (p[k].byteLength + 7) & ~7;
  }
  return b.buffer;
}
export function unpackParts(x) {
  if (x instanceof Cache || x instanceof SparseCache) return { cache: x };
  const ab = x instanceof ArrayBuffer ? x : x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength),
    dv = new DataView(ab);
  if (dv.getUint32(0, true) !== MAGIC) return { cache: loadCache(ab) };
  const hl = dv.getUint32(4, true),
    list = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 8, hl))),
    r = {};
  let o = 8 + ((hl + 7) & ~7);
  for (const [k, n] of list) {
    r[k] = ab.slice(o, o + n);
    o += (n + 7) & ~7;
  }
  r.cache = loadCache(r.cache);
  return r;
}

const SQ = [0.001, 0.001, 0.001, 1 / 1024, 1 / 1024, 1 / 1024, 1 / 1024, 1 / 1024, 1 / 1024, 0.02, 1 / 255, 0.005];
export function packSwim(D, n) {
  const F = Math.ceil(D.length / 12 / n / 3),
    out = new ArrayBuffer(4 * (2 + 24 * n) + 2 * F * n * 12 + ((F * n * 12) % 2) * 2);
  const hd = new Float32Array(out, 0, 2 + 24 * n),
    q = new Int16Array(out, hd.byteLength, F * n * 12);
  hd[0] = n;
  hd[1] = F;
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 12; k++) {
      let lo = Infinity,
        hi = -Infinity;
      for (let f = 0; f < F; f++) {
        const v = D[(3 * f * n + i) * 12 + k];
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
      const sc = Math.max(SQ[k], (hi - lo) / 65000),
        c = i * 12 + k;
      hd[2 + 2 * c] = lo;
      hd[3 + 2 * c] = sc;
      let p = 0;
      for (let f = 0; f < F; f++) {
        const v = ((Math.round((D[(3 * f * n + i) * 12 + k] - hd[2 + 2 * c]) / hd[3 + 2 * c]) - 32500) << 16) >> 16;
        q[c * F + f] = v - p;
        p = v;
      }
    }
  return out;
}
export function unpackSwim(ab) {
  const h0 = new Float32Array(ab, 0, 2),
    n = h0[0],
    F = h0[1],
    hd = new Float32Array(ab, 8, 24 * n),
    q = new Int16Array(ab, 8 + 96 * n, F * n * 12),
    D = new Float32Array(F * n * 12);
  for (let c = 0; c < 12 * n; c++) {
    let p = 0;
    for (let f = 0; f < F; f++) {
      p = ((p + q[c * F + f]) << 16) >> 16;
      D[f * 12 * n + c] = hd[2 * c] + hd[2 * c + 1] * (p + 32500);
    }
  }
  return { n, frames: F, data: D, packed: ab };
}
