import { writer } from './codec.js';

const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);
export function half(v) {
  f32[0] = v;
  const x = u32[0],
    s = (x >>> 16) & 0x8000;
  let e = ((x >>> 23) & 0xff) - 112,
    m = x & 0x7fffff;
  if (e <= 0) {
    if (e < -10) return s;
    m = (m | 0x800000) >> (1 - e);
    return s | ((m + 0x1000) >> 13);
  }
  if (e >= 31) return s | 0x7bff;
  return s + ((e << 10) + ((m + 0x1000) >> 13));
}
const q10 = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 511) & 1023;

export function pack(mesh) {
  const n = mesh.positions.length / 3,
    W = mesh.tangents;
  let wide = false;
  if (W)
    for (let i = 0; i < W.length; i++) {
      const a = Math.abs(W[i]);
      if (a > 60000) {
        wide = true;
        break;
      }
    }
  const stride = W ? (wide ? 56 : 48) : 40;
  const buf = new ArrayBuffer(n * stride),
    F = new Float32Array(buf),
    U = new Uint32Array(buf),
    H = new Uint16Array(buf),
    fs = stride / 4,
    hs = stride / 2;
  const { positions: P, normals: N, uvs: T, uvs2: V, colors: C } = mesh;
  for (let i = 0; i < n; i++) {
    const o = i * fs,
      h = i * hs;
    F[o] = P[i * 3];
    F[o + 1] = P[i * 3 + 1];
    F[o + 2] = P[i * 3 + 2];
    U[o + 3] = q10(N[i * 3]) | (q10(N[i * 3 + 1]) << 10) | (q10(N[i * 3 + 2]) << 20);
    F[o + 4] = T[i * 2];
    F[o + 5] = T[i * 2 + 1];
    F[o + 6] = V[i * 2];
    F[o + 7] = V[i * 2 + 1];
    for (let e = 0; e < 4; e++) H[h + 16 + e] = half(C[i * 4 + e]);
    if (W)
      for (let e = 0; e < 4; e++) {
        if (wide) F[o + 10 + e] = W[i * 4 + e];
        else H[h + 20 + e] = half(W[i * 4 + e]);
      }
  }
  return { data: new Uint8Array(buf), stride, n, wide, tangents: !!W };
}

export function gpuMesh(r, GpuMesh, pk, name, bounds, capacity = pk.n) {
  const gl = r.gl;
  const g = new GpuMesh(
    gl,
    {
      positions: new Float32Array(9),
      normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]),
      indices: new Uint32Array(3),
      bounds,
    },
    { name, uint32: true, tangents: false },
  );
  for (const b of Object.values(g.buffers)) gl.deleteBuffer(b.buf);
  gl.deleteVertexArray(g.vao);
  const buf = gl.createBuffer(),
    vao = gl.createVertexArray(),
    S = pk.stride;
  r.state.bindVAO(null);
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  if (capacity === pk.n && pk.data) gl.bufferData(gl.ARRAY_BUFFER, pk.data, gl.STATIC_DRAW);
  else gl.bufferData(gl.ARRAY_BUFFER, capacity * S, gl.DYNAMIC_DRAW);
  const at = (loc, size, type, norm, off) => {
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, type, norm, S, off);
  };
  at(0, 3, gl.FLOAT, false, 0);
  at(1, 4, gl.INT_2_10_10_10_REV, true, 12);
  at(3, 2, gl.FLOAT, false, 16);
  at(4, 2, gl.FLOAT, false, 24);
  at(5, 4, gl.HALF_FLOAT, false, 32);
  if (pk.tangents) at(2, 4, pk.wide ? gl.FLOAT : gl.HALF_FLOAT, false, 40);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.indexBuffer);
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  g.vao = vao;
  g.vertexCount = capacity;
  g.vlod = true;
  g.data = { indices: new Uint32Array(0) };
  g.buffers = { positions: { buf, loc: 0, size: 3, type: 'p' } };
  g.attributes = new Set(['positions', 'normals', 'uvs', 'uvs2', 'colors', ...(pk.tangents ? ['tangents'] : [])]);
  g.packed = buf;
  g.bytes = capacity * S;
  r.state.reset();
  return g;
}

export function pages(N) {
  const pk = pack(N.mesh),
    ws = pk.stride / 4,
    src = new Uint32Array(pk.data.buffer),
    L = N.levels,
    st = N.stride,
    T = N.tab,
    I = N.dense;
  const map = new Int32Array(pk.n),
    stamp = new Int32Array(pk.n).fill(-1);
  let most = 3;
  for (let i = 0; i < N.count; i++) for (let l = 0; l < L; l++) most = Math.max(most, T[i * st + 5 + l * 3]);
  const dst = new Uint32Array(most * ws),
    idx = new Uint32Array(most),
    tab = new Uint32Array(N.count * L * 4),
    w = writer();
  let nv = 0;
  for (let i = 0; i < N.count; i++)
    for (let l = 0; l < L; l++) {
      const p = i * L + l,
        f = T[i * st + 4 + l * 3],
        n = T[i * st + 5 + l * 3];
      let k = 0;
      for (let t = 0; t < n; t++) {
        const v = I[f + t];
        if (stamp[v] !== p) {
          stamp[v] = p;
          map[v] = k;
          for (let e = 0, a = v * ws, b = k * ws; e < ws; e++) dst[b + e] = src[a + e];
          k++;
        }
        idx[t] = map[v];
      }
      tab[p * 4] = w.verts(dst, 0, k, ws);
      tab[p * 4 + 1] = k;
      tab[p * 4 + 2] = w.index(idx, 0, n);
      tab[p * 4 + 3] = n;
      nv += k;
    }
  const data = w.finish();
  for (const a of [src, dst, idx, map, stamp]) if (a.buffer.transfer) a.buffer.transfer(0);
  return { data, stride: pk.stride, n: nv, wide: pk.wide, tangents: pk.tangents, tab };
}
