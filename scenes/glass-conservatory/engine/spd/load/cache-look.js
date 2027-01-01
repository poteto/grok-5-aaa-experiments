import { drawSky as draw } from '../../../world/focus/light/grade/sky.js';
import { Hash, Writer, Reader, load, cacheOn, recorder, through, count } from './cache.js';

const FILE = 'look',
  ON = cacheOn('look');
let store = null;
const job =
  ON && typeof document !== 'undefined'
    ? load(FILE).then((m) => {
        store = m;
      })
    : null;
export const lookReady = () => job || Promise.resolve();

function encode({ desc, layout, size, A }) {
  const n = A.length / 4,
    head = new TextEncoder().encode(JSON.stringify([desc, layout, size])),
    w = new Writer(n * 6 + head.length + 16);
  w.v(head.length);
  w.raw(head);
  w.v(n);
  w.v(A[3]);
  const B = new Uint8Array(n * 6);
  for (let i = 0; i < n; i++) if (A[i * 4 + 3] !== A[3]) return null;
  for (let c = 0; c < 3; c++) {
    let p = 0;
    const o = c * n * 2;
    for (let i = 0; i < n; i++) {
      const v = A[i * 4 + c],
        d = (v - p) & 0xffff;
      p = v;
      B[o + i] = d >> 8;
      B[o + n + i] = d & 255;
    }
  }
  w.raw(B);
  return w.done();
}
function decode(b) {
  const r = new Reader(b),
    [desc, layout, size] = JSON.parse(new TextDecoder().decode(r.raw(Uint8Array, r.v()))),
    n = r.v(),
    one = r.v();
  const B = r.raw(Uint8Array, n * 6),
    A = new Uint16Array(n * 4);
  for (let c = 0; c < 3; c++) {
    let p = 0;
    const o = c * n * 2;
    for (let i = 0; i < n; i++) {
      p = (p + ((B[o + i] << 8) | B[o + n + i])) & 0xffff;
      A[i * 4 + c] = p;
    }
  }
  for (let i = 0; i < n; i++) A[i * 4 + 3] = one;
  r.end();
  return { desc, layout, size, A };
}

const only = (o) =>
  new Proxy(o, {
    get: (t, k) => {
      if (Object.hasOwn(t, k)) return t[k];
      throw new Error('reads ' + String(k));
    },
    has: (t, k) => {
      if (Object.hasOwn(t, k)) return true;
      throw new Error('reads ' + String(k));
    },
    set: () => false,
  });

function capture(r, o) {
  let desc = null,
    got = null,
    calls = 0;
  const T = {};
  const queue = only({
    writeTexture: (dst, A, layout, size) => {
      calls++;
      if (dst.texture === T && Object.keys(dst).length === 1) got = { A, layout, size };
    },
  });
  const device = only({
    createTexture: (d) => {
      calls++;
      desc = d;
      return T;
    },
    queue,
  });
  const out = draw(only({ env: only({ sunDir: r.env.sunDir }), device }), o);
  if (out !== T || calls !== 2 || !got || !(got.A instanceof Uint16Array) || got.A.length % 4 || !got.A.length)
    throw new Error('unexpected calls');
  return { desc, layout: got.layout, size: got.size, A: got.A };
}

function upload(r, { desc, layout, size, A }) {
  const t = r.device.createTexture(desc);
  r.device.queue.writeTexture({ texture: t }, A, layout, size);
  return t;
}

export function drawSky(r, o = {}) {
  if (!ON) return draw(r, o);
  if (!store && !recorder) {
    count('look', false);
    return draw(r, o);
  }
  let key;
  try {
    key = new Hash('look1').any(Array.from(r.env.sunDir)).any(o).done();
  } catch (e) {
    count('look', false);
    return draw(r, o);
  }
  if (recorder) {
    try {
      through('look', FILE, null, key, decode, () => capture(r, o), encode);
    } catch (e) {
      console.warn('spd record look: ' + e.message);
    }
    return draw(r, o);
  }
  const v = through('look', FILE, store, key, decode, () => null, encode);
  return v ? upload(r, v) : draw(r, o);
}
