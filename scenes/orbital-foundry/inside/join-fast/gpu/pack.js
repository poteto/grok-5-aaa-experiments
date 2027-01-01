import '../../join-share/files.js';
// Small container for recorded data: gzip of [u32 header length][JSON header][binary parts].
export const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const unhex = (s) => Uint8Array.from(s.match(/../g), (x) => parseInt(x, 16));
export const sha = async (d) =>
  hex(await crypto.subtle.digest('SHA-256', typeof d === 'string' ? new TextEncoder().encode(d) : d));
const TYPES = { u8: Uint8Array, u16: Uint16Array, u32: Uint32Array, f32: Float32Array };
export async function open(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('missing ' + url);
  const b = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n = new Uint32Array(b, 0, 1)[0],
    H = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n)));
  const out = { ...H.meta };
  for (const [k, t, o, len] of H.parts) out[k] = new TYPES[t](b, o, len);
  return out;
}
export const pcg = (v) => {
  const s = (Math.imul(v, 747796405) + 2891336453) >>> 0;
  const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
};
export function tableOf(keys, cap) {
  const table = new Uint32Array(cap * 2);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    let h = pcg(key) & (cap - 1);
    while (table[h * 2]) h = (h + 1) & (cap - 1);
    table[h * 2] = key;
    table[h * 2 + 1] = i;
  }
  return table;
}
