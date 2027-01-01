const T = {
  f32: Float32Array,
  u32: Uint32Array,
  u16: Uint16Array,
  u8: Uint8Array,
  i16: Int16Array,
  i8: Int8Array,
  i32: Int32Array,
};
export function decode(u8) {
  const buf = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength),
    J = new DataView(buf).getUint32(4, true);
  return JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, J)), (k, v) =>
    v && v.$t ? new T[v.$t](buf, 8 + J + v.o, v.n) : v,
  );
}
export async function bytes(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('missing ' + url);
  const b = new Uint8Array(await r.arrayBuffer());
  if (b[0] !== 0x1f || b[1] !== 0x8b) return b;
  return new Uint8Array(
    await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
  );
}
export const load = async (url) => decode(await bytes(url));

export const image = async (url) =>
  createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
