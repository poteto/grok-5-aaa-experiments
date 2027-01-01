//
export async function readContainer(buf) {
  const h = new Uint8Array(buf, 0, 2);
  if (h[0] === 0x1f && h[1] === 0x8b)
    buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const u = new Uint32Array(buf, 0, 1)[0],
    t = new Uint32Array(buf, 4, u * 2);
  return (i, T) => new T(buf, t[i * 2], t[i * 2 + 1] / T.BYTES_PER_ELEMENT);
}
