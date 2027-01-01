export function strays(gpu, C) {
  const d = gpu && gpu.data;
  if (!d || !gpu.buffers || !gpu.buffers.positions) return null;
  const read = (k) => {
    const o = Object.getOwnPropertyDescriptor(d, k),
      b = gpu.buffers[k];
    if (!o || !o.get || !b || !b.buf || b.type !== 'f') return d[k];
    const a = new Float32Array(gpu.vertexCount * b.size),
      g = gpu.gl;
    g.bindBuffer(g.COPY_READ_BUFFER, b.buf);
    g.getBufferSubData(g.COPY_READ_BUFFER, 0, a);
    g.bindBuffer(g.COPY_READ_BUFFER, null);
    return a;
  };
  const K = read('colors'),
    U = read('uvs');
  if (!K || !U) return null;
  const P = read('positions'),
    n = P.length / 3;
  let a = -1,
    b = -1;
  const list = [];
  for (let i = 0; i + 2 < n; i++) {
    if (Math.abs(K[i * 4 + 3] - 3) > 0.1) continue;
    const x = (U[i * 2] - 0.5) * C.w,
      z = (U[i * 2 + 1] - 0.5) * C.d;
    if (C.edge(Math.atan2(z, x)) - Math.hypot(x, z) > 8) {
      if (a < 0) a = i;
      b = i;
      list.push(i);
    }
    i += 2;
  }
  if (a < 0) return null;
  const src = P.slice(a * 3, (b + 3) * 3),
    dst = src.slice(),
    gl = gpu.gl,
    buf = gpu.buffers.positions.buf;
  let at = 0;
  return {
    n: list.length / 7,
    set(k) {
      k = Math.round(Math.min(1, Math.max(0, k)) * 48) / 48;
      if (k === at) return;
      at = k;
      const thin = Math.min(1, k * 1.3) * 0.8,
        sink = k * k * 0.9;
      for (const i of list) {
        const o = (i - a) * 3,
          cx = (src[o] + src[o + 6]) / 2,
          cy = (src[o + 1] + src[o + 7]) / 2,
          cz = (src[o + 2] + src[o + 8]) / 2;
        for (let j = o; j < o + 9; j += 3) {
          dst[j] = src[j] + (cx - src[j]) * thin;
          dst[j + 1] = src[j + 1] + (cy - src[j + 1]) * thin - sink;
          dst[j + 2] = src[j + 2] + (cz - src[j + 2]) * thin;
        }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, a * 12, dst);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
    },
  };
}
