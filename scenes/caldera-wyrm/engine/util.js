export const f = (x) => (Number.isInteger(x) ? x.toFixed(1) : (+x).toFixed(4));
export const v2 = (a) => `vec2f(${f(a[0])}, ${f(a[1])})`;
export const v3 = (a) => `vec3f(${f(a[0])}, ${f(a[1])}, ${f(a[2])})`;
import { isDiet, undiet } from './diet.js';
const held = new Map();
export async function fetchAsset(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`missing asset ${url} (${r.status})`);
  const b = await r.arrayBuffer();
  return isDiet(b) && /crag|world-main|world-core/.test(String(url)) ? undiet(b, url) : b;
}
export const holdAsset = (url, b) => {
  held.set(String(url), b);
};
export const releaseAsset = (url) => {
  held.delete(String(url));
};
export async function loadAsset(url) {
  let b = held.get(String(url));
  if (b) held.delete(String(url));
  else b = await fetchAsset(url);
  const h = new Uint8Array(b, 0, Math.min(2, b.byteLength));
  if (isDiet(b)) return undiet(b, url);
  if (h[0] === 0x1f && h[1] === 0x8b)
    return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return b;
}
export const FULLSCREEN = `@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }\n`;

export function freeArrays(...list) {
  for (const a of list) {
    const b = a?.buffer;
    if (b?.transfer && b.byteLength && a.byteLength === b.byteLength)
      try {
        b.transfer(0);
      } catch {}
  }
}
