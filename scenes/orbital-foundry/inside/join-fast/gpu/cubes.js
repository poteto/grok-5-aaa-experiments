// Lossless storage of Earth's environment cubes: 128 px, six mips, six faces, plus a 16 px irradiance cube.
// Half floats without the constant alpha, split into byte planes of differences.
export const LEVELS = [
  [128, 0],
  [64, 1],
  [32, 2],
  [16, 3],
  [8, 4],
  [4, 5],
  [16, -1],
];
export const TEXELS = LEVELS.reduce((a, [n]) => a + n * n * 6, 0);

export async function readCube(device, tex, irr) {
  const out = new Uint16Array(TEXELS * 4);
  let o = 0;
  for (const [n, m] of LEVELS) {
    const row = Math.ceil((n * 8) / 256) * 256,
      b = device.createBuffer({ size: row * n * 6, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }),
      e = device.createCommandEncoder();
    e.copyTextureToBuffer(
      { texture: m < 0 ? irr : tex, mipLevel: Math.max(m, 0) },
      { buffer: b, bytesPerRow: row, rowsPerImage: n },
      [n, n, 6],
    );
    device.queue.submit([e.finish()]);
    await b.mapAsync(1);
    const src = new Uint16Array(b.getMappedRange());
    for (let y = 0; y < n * 6; y++) {
      out.set(src.subarray((y * row) / 2, (y * row) / 2 + n * 4), o);
      o += n * 4;
    }
    b.destroy();
  }
  return out;
}
export function writeCube(device, h, tex, irr) {
  let o = 0;
  for (const [n, m] of LEVELS) {
    const len = n * n * 24;
    device.queue.writeTexture(
      { texture: m < 0 ? irr : tex, mipLevel: Math.max(m, 0) },
      h.subarray(o, o + len),
      { bytesPerRow: n * 8, rowsPerImage: n },
      [n, n, 6],
    );
    o += len;
  }
}
export function decode(bytes) {
  const n = bytes.length / 6,
    h = new Uint16Array(n * 4);
  for (let c = 0; c < 3; c++)
    for (let i = 0, prev = 0; i < n; i++) {
      const z = (bytes[c * n + i] << 8) | bytes[(3 + c) * n + i],
        d = z & 1 ? ~(z >> 1) : z >> 1;
      prev = (prev + d) & 0xffff;
      h[i * 4 + c] = prev;
    }
  for (let i = 0; i < n; i++) h[i * 4 + 3] = 0x3c00;
  return h;
}
