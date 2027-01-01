import { later, take } from '../../../../../fast/cpu/early.js';

export const tagAt = (age, tag) => Math.min(1, Math.max(0, age)) + 128 + 2 * tag;

export const windW = (cls, along) => (cls + 0.04 + 0.92 * Math.min(1, Math.max(0, along))) / 16;

import { unbin } from '../../../../../fast/assets/bin.js';

const url = (p) => new URL(`../../../../../assets/focus/foliage/${p}`, import.meta.url);
export async function bytes(p) {
  const u = url(p);
  if (u.protocol === 'file:') {
    const fs = globalThis.process.getBuiltinModule('fs');
    const b = fs.readFileSync(u);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  }
  const r = await fetch(u);
  if (!r.ok) throw new Error('missing ' + p);
  return r.arrayBuffer();
}
const T = {
  f32: Float32Array,
  u32: Uint32Array,
  i32: Int32Array,
  u16: Uint16Array,
  i16: Int16Array,
  u8: Uint8Array,
  i8: Int8Array,
};

export const open = (p) => take('vine:' + p, () => open0(p));
export const openAhead = (p) => later('vine:' + p, () => open0(p));
async function open0(p) {
  const z = await bytes(p),
    b = await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const u = unbin(b),
    hl = new Uint32Array(u, 0, 1)[0],
    H = JSON.parse(new TextDecoder().decode(new Uint8Array(u, 4, hl))),
    base = 4 + hl,
    S = {};
  for (const [k, [t, off, n]] of Object.entries(H.sec)) S[k] = new T[t](u, base + off, n);
  return { H, S };
}

export const added = (name, geometry, more = {}) => ({
  name: 'at-' + name,
  mat: 'leaf',
  geometry,
  doubleSided: true,
  gen: 'extra',
  atNew: 1,
  ...more,
});
