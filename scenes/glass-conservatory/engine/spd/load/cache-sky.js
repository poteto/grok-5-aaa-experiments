import { Hash, Writer, Reader, load, cacheOn, recorder, through, count } from './cache.js';
import { isSky, decodeSky } from '../../../fast/assets/sky.js';

const FILE = 'sky',
  ON = cacheOn('sky');
let store = null;

const job =
  ON && typeof document !== 'undefined'
    ? load(FILE).then((m) => {
        store = m;
      })
    : null;
export const skyReady = () => job || Promise.resolve();

export function encode({ half, data, W, H, E }) {
  const w = new Writer(half.length * 2 + data.length * 4);
  w.v(half.length / 4);
  w.v(W);
  w.v(H);
  for (let k = 0; k < 3; k++) w.f64(E[k]);
  const n = half.length / 4,
    B = new Uint8Array(n * 6);
  for (let i = 0; i < n; i++) if (half[i * 4 + 3] !== 0x3c00) return null;
  for (let c = 0; c < 3; c++) {
    let p = 0;
    const o = c * n * 2;
    for (let i = 0; i < n; i++) {
      const v = half[i * 4 + c],
        d = (v - p) & 0xffff;
      p = v;
      B[o + i] = d >> 8;
      B[o + n + i] = d & 255;
    }
  }
  w.raw(B);
  const m = W * H,
    U = new Uint32Array(data.buffer, data.byteOffset, data.length),
    Q = new Uint8Array(m * 12);
  for (let i = 0; i < m; i++) if (data[i * 4 + 3] !== 1) return null;
  for (let c = 0; c < 3; c++) {
    let p = 0;
    const o = c * m * 4;
    for (let i = 0; i < m; i++) {
      const v = U[i * 4 + c],
        d = (v - p) >>> 0;
      p = v;
      Q[o + i] = d >>> 24;
      Q[o + m + i] = (d >>> 16) & 255;
      Q[o + 2 * m + i] = (d >>> 8) & 255;
      Q[o + 3 * m + i] = d & 255;
    }
  }
  w.raw(Q);
  return w.done();
}

export function decode(bytes) {
  if (isSky(bytes)) return decodeSky(bytes);
  const r = new Reader(bytes),
    n = r.v(),
    W = r.v(),
    H = r.v(),
    E = [r.f64(), r.f64(), r.f64()];
  const B = r.raw(Uint8Array, n * 6),
    half = new Uint16Array(n * 4);
  for (let c = 0; c < 3; c++) {
    let p = 0;
    const o = c * n * 2;
    for (let i = 0; i < n; i++) {
      p = (p + ((B[o + i] << 8) | B[o + n + i])) & 0xffff;
      half[i * 4 + c] = p;
    }
  }
  for (let i = 0; i < n; i++) half[i * 4 + 3] = 0x3c00;
  const m = W * H,
    Q = r.raw(Uint8Array, m * 12),
    data = new Float32Array(m * 4),
    U = new Uint32Array(data.buffer);
  for (let c = 0; c < 3; c++) {
    let p = 0;
    const o = c * m * 4;
    for (let i = 0; i < m; i++) {
      p = (p + ((Q[o + i] << 24) | (Q[o + m + i] << 16) | (Q[o + 2 * m + i] << 8) | Q[o + 3 * m + i])) >>> 0;
      U[i * 4 + c] = p;
    }
  }
  for (let i = 0; i < m; i++) data[i * 4 + 3] = 1;
  r.end();
  return { half, data, W, H, E };
}

export function cachedSky(sun, o, compute) {
  if (!ON) return compute();
  if (!store && !recorder) {
    count('sky', false);
    return compute();
  }
  let key;
  try {
    key = new Hash('sky1').any(Array.from(sun)).any(o).done();
  } catch (e) {
    count('sky', false);
    return compute();
  }
  return through('sky', FILE, store, key, decode, compute, encode);
}
