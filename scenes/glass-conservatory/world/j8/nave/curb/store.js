import { isStones, readStones } from '../../../../fast/assets/stones.js';
import { later, canWork } from '../../../../fast/cpu/job.js';

export const CHANNELS = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 };

export function stepOf(c, k) {
  if (c === 'position') return 0.00005;
  if (c === 'normal') return 1 / 120;
  if (c === 'uv') return 0.0002;
  if (c === 'color') return k < 3 ? 1 / 2000 : 1 / 255;
  if (c === 'wind') return k === 1 ? 1 / 100 : 1 / 127;
  return k === 3 ? 1 / 100 : 1 / 200;
}
export const ESC = -32768;

function unpackCompact(buf) {
  const { meta, blocks } = readStones(buf);
  return {
    ...meta,
    blocks: blocks.map(({ m, ch, lists }) => {
      const n = m.n,
        g = {};
      for (const c in m.o) {
        const w = CHANNELS[c],
          A = (g[c] = new Float32Array(n * w));
        for (let k = 0; k < w; k++) {
          const o = m.o[c][k],
            st = stepOf(c, k),
            Q = ch[c][k];
          if (!Q) for (let i = k; i < A.length; i += w) A[i] = o;
          else for (let i = 0, j = k; i < n; i++, j += w) A[j] = o + Q[i] * st;
        }
      }
      const levels = m.l.map(([len, error], i) => ({ index: lists[i], error, tris: len / 3 }));
      g.index = levels[0].index;
      return { id: m.id, geometry: g, levels };
    }),
  };
}

export function unpack(buf) {
  if (isStones(buf)) return unpackCompact(buf);
  const u8 = new Uint8Array(buf),
    dv = new DataView(buf),
    hl = dv.getUint32(0, true);
  const H = JSON.parse(new TextDecoder().decode(u8.subarray(4, 4 + hl)));
  let at = 4 + hl;
  const mesh = (m) => {
    const n = m.n,
      g = {};
    for (const c in m.o) {
      const w = CHANNELS[c],
        A = (g[c] = new Float32Array(n * w));
      for (let k = 0; k < w; k++) {
        const o = m.o[c][k],
          st = stepOf(c, k);
        if (m.k[c][k]) {
          for (let i = k; i < A.length; i += w) A[i] = o;
          continue;
        }
        const lo = at,
          hi = at + n;
        let q = 0;
        at += 2 * n;
        for (let i = 0, j = k; i < n; i++, j += w) {
          q += ((u8[lo + i] | (u8[hi + i] << 8)) << 16) >> 16;
          A[j] = o + q * st;
        }
      }
    }
    return g;
  };
  const list = (len) => {
    const I = new Uint32Array(len),
      lo = at,
      hi = at + len;
    at += 2 * len;
    let p = 0;
    for (let i = 0; i < len; i++) {
      let d = ((u8[lo + i] | (u8[hi + i] << 8)) << 16) >> 16;
      if (d === ESC) {
        d = dv.getInt32(at, true);
        at += 4;
      }
      I[i] = p += d;
    }
    return I;
  };
  const levels = (L) => L.map(([len, error]) => ({ index: list(len), error, tris: len / 3 }));
  const blocks = H.blocks.map((m) => {
    const g = mesh(m),
      l = levels(m.l);
    g.index = l[0].index;
    return { id: m.id, geometry: g, levels: l };
  });
  return { ...H.meta, blocks };
}

export async function loadStored(url) {
  let b;
  if (url.protocol === 'file:') b = globalThis.process.getBuiltinModule('fs').readFileSync(url);
  else {
    const r = await fetch(url);
    if (!r.ok) return null;
    b = await r.arrayBuffer();
  }
  const buf = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
  if (isStones(buf) && canWork()) {
    const D = await later('../assets/stones-worker.js', buf, () => unpack(buf), 100);
    if (D) return D;
  }
  return unpack(buf);
}
