import { compact, varyingExtra } from '../perf/compact-pack.js';

const MAX = 65536;
const BUDGET = 24 << 20;
const LEVELS = 6;
const used = new WeakMap();

export const bigTabOn = (r) => !!(r.opts?.tune?.spd_bigtab ?? 1) && !!(r.opts?.tune?.defer ?? 1);

function fitsNarrow(g) {
  const T = g.uv;
  if (T) for (let i = 0; i < T.length; i++) if (Math.abs(T[i]) >= 4) return false;
  const m = varyingExtra(g.extra, g.index);
  return !(m & (m - 1));
}

export function bigTab(r, o, translucent) {
  const m = o.material,
    g = o.geometry;
  if (!bigTabOn(r) || !translucent || m.vertexWgsl || m.depthWrite || m.defer === false || m.alphaTest != null)
    return null;
  const spent = used.get(r) || 0;
  if (spent >= BUDGET || !fitsNarrow(g)) return null;
  const C = compact(g, { maxTable: MAX });
  if (!C) return null;
  const cost = C.tail.byteLength * LEVELS;
  if (spent + cost > BUDGET) return null;
  used.set(r, spent + cost);
  return C;
}
