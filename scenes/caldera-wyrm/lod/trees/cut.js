import * as SH from '../../neartrees/shaders.js';
import * as D from '../../treedetail/shade.js';
import { loadAsset } from '../../engine/util.js';

const MAGIC = 0x3143544c;

export function fingerprint(E, cfg, X, td) {
  const { I, G } = td.inner,
    U = new Uint32Array(G.buffer, G.byteOffset, G.length);
  let a = 0x811c9dc5,
    b = 0x9e3779b9;
  const mixIn = (v) => {
    a = Math.imul(a ^ v, 0x01000193);
    b = Math.imul((b + v) | 0, 0x85ebca6b) ^ (b >>> 13);
  };
  for (let i = 0; i < I.length; i++) mixIn(I[i]);
  for (let i = 0; i < U.length; i += 24) {
    mixIn(U[i]);
    mixIn(U[i + 1]);
    mixIn(U[i + 2]);
    mixIn(U[i + 3]);
    mixIn(U[i + 8]);
    mixIn(U[i + 9]);
    mixIn(U[i + 15]);
  }
  const s = JSON.stringify([X.trees.map((t) => [t.x, t.y, t.z, t.h, t.slot, t.tint]), D.bake(SH, cfg, I.length / 3)]);
  for (let i = 0; i < s.length; i++) mixIn(s.charCodeAt(i));
  return [a >>> 0, b >>> 0];
}

export async function liveCut(E, cfg, td) {
  const { I, bind } = td.inner,
    g = E.g,
    n = I.length / 3;
  const p = await E.compute('lod-trees/cut', E.wgsl() + D.bake(SH, cfg, n)),
    b = g.sbo(I.byteLength, I);
  g.dispatch(p, { ...bind, nt_ix: b }, Math.ceil(n / 64));
  const r = new Uint32Array((await g.read(b, I.byteLength)).buffer);
  b.destroy();
  return r;
}

export function unpackCut(buf, fp, I) {
  const n = I.length / 3;
  if (buf.byteLength !== 16 + Math.ceil(n / 8)) return null;
  const h = new Uint32Array(buf, 0, 4),
    m = new Uint8Array(buf, 16);
  if (h[0] !== MAGIC || h[1] !== fp[0] || h[2] !== fp[1] || h[3] !== n) return null;
  const cut = I.slice();
  for (let t = 0; t < n; t++) if (!(m[t >> 3] & (1 << (t & 7)))) cut[t * 3 + 1] = cut[t * 3 + 2] = cut[t * 3];
  return cut;
}

export const fetchCut = () => loadAsset(new URL('./cut.bin.gz', import.meta.url)).catch(() => null);

export async function cutMask(E, cfg, X, td, file, live = false) {
  if (td.inner.cut) return { cut: td.inner.cut, stored: false };
  const buf = live ? null : await (file || fetchCut());
  let cut = null;
  if (buf)
    try {
      cut = unpackCut(buf, fingerprint(E, cfg, X, td), td.inner.I);
    } catch {
      cut = null;
    }
  const stored = !!cut;
  if (!cut) cut = await liveCut(E, cfg, td);
  td.inner.cut = cut;
  return { cut, stored };
}
