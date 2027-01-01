//
//
export function decodeMesh(M) {
  const n = M.n,
    pos = new Float32Array(n * 3),
    nrm = new Float32Array(n * 3),
    col = new Uint8Array(n * 4),
    lit = new Uint8Array(n * 4),
    aux = new Uint8Array(n * 4),
    uv = new Float32Array(n * 2);
  const Q = M.q,
    A = M.a;
  for (let e = 0; e < 3; e++) {
    let v = 0;
    const o = M.o[e],
      s = M.s;
    for (let i = 0; i < n; i++) {
      v = (v + Q[e * n + i]) & 0xffff;
      pos[i * 3 + e] = o + v * s;
    }
  }
  const idx = new Uint32Array(M.i.length);
  let top = 0;
  for (let k = 0; k < idx.length; k++) {
    const d = M.i[k];
    idx[k] = top - d;
    if (d === 0) top++;
  }
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3,
      b = idx[t + 1] * 3,
      c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a],
      uy = pos[b + 1] - pos[a + 1],
      uz = pos[b + 2] - pos[a + 2],
      vx = pos[c] - pos[a],
      vy = pos[c + 1] - pos[a + 1],
      vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    nrm[a] += x;
    nrm[a + 1] += y;
    nrm[a + 2] += z;
    nrm[b] += x;
    nrm[b + 1] += y;
    nrm[b + 2] += z;
    nrm[c] += x;
    nrm[c + 1] += y;
    nrm[c + 2] += z;
  }
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1;
    nrm[i * 3] /= l;
    nrm[i * 3 + 1] /= l;
    nrm[i * 3 + 2] /= l;
    fill(A, n, i, col, lit, aux, uv, M.ds || 1, M.kind || 0);
  }
  return { name: M.name, pos, nrm, idx, col, lit, aux, uv };
}
//
export function fill(A, n, i, col, lit, aux, uv, ds, kind) {
  const o = i * 4;
  col[o] = A[i];
  col[o + 1] = A[n + i];
  col[o + 2] = A[2 * n + i];
  col[o + 3] = 222;
  lit[o] = A[3 * n + i];
  lit[o + 1] = A[4 * n + i];
  lit[o + 2] = A[5 * n + i];
  lit[o + 3] = 0;
  aux[o] = A[6 * n + i];
  aux[o + 1] = A[7 * n + i];
  aux[o + 3] = A[8 * n + i];
  uv[i * 2] = ds;
  uv[i * 2 + 1] = kind;
}

//
export const IS = 12;
const enc = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (Math.sqrt(v) * 255 + 0.5) | 0),
  u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
export function expand(K, I, base) {
  const n = I.length / IS;
  let nv = 0,
    ni = 0;
  for (let i = 0; i < n; i++) {
    const P = K[I[i * IS + 11]];
    nv += P.pos.length / 3;
    ni += P.idx.length;
  }
  const pos = new Float32Array(nv * 3),
    nrm = new Float32Array(nv * 3),
    col = new Uint8Array(nv * 4),
    lit = new Uint8Array(nv * 4),
    aux = new Uint8Array(nv * 4),
    uv = new Float32Array(nv * 2),
    idx = new Uint32Array(ni);
  let v = 0,
    t = 0;
  for (let i = 0; i < n; i++) {
    const o = i * IS,
      x = I[o],
      y = I[o + 1],
      z = I[o + 2],
      s = I[o + 3],
      qx = I[o + 4],
      qy = I[o + 5],
      qz = I[o + 6],
      qw = I[o + 7],
      tone = I[o + 8],
      sun = I[o + 9],
      sky = I[o + 10],
      P = K[I[o + 11]];
    const m0 = 1 - 2 * (qy * qy + qz * qz),
      m1 = 2 * (qx * qy + qw * qz),
      m2 = 2 * (qx * qz - qw * qy),
      m3 = 2 * (qx * qy - qw * qz),
      m4 = 1 - 2 * (qx * qx + qz * qz),
      m5 = 2 * (qy * qz + qw * qx),
      m6 = 2 * (qx * qz + qw * qy),
      m7 = 2 * (qy * qz - qw * qx),
      m8 = 1 - 2 * (qx * qx + qy * qy);
    const h = ((i * 2654435761) >>> 0) / 4294967296,
      warm = (h - 0.5) * 0.07,
      ds = Math.min(2.5, Math.max(0.35, s * 1.2)),
      m = P.pos.length / 3;
    for (let k = 0; k < m; k++) {
      const q = (v + k) * 3,
        e = (v + k) * 4;
      let a = P.pos[k * 3],
        b = P.pos[k * 3 + 1],
        c = P.pos[k * 3 + 2];
      const wy = m1 * a + m4 * b + m7 * c;
      pos[q] = x + (m0 * a + m3 * b + m6 * c) * s;
      pos[q + 1] = y + wy * s;
      pos[q + 2] = z + (m2 * a + m5 * b + m8 * c) * s;
      a = P.nrm[k * 3];
      b = P.nrm[k * 3 + 1];
      c = P.nrm[k * 3 + 2];
      nrm[q] = m0 * a + m3 * b + m6 * c;
      nrm[q + 1] = m1 * a + m4 * b + m7 * c;
      nrm[q + 2] = m2 * a + m5 * b + m8 * c;
      const sh = P.sh[k * 3] / 255,
        ao = P.sh[k * 3 + 1] / 255,
        fr = P.sh[k * 3 + 2],
        up = Math.min(1, Math.max(0, 0.45 + wy * 1.6)),
        g = tone * (0.9 + 0.2 * sh) * (0.6 + 0.45 * up);
      col[e] = enc(base[0] * g * (1 + warm));
      col[e + 1] = enc(base[1] * g);
      col[e + 2] = enc(base[2] * g * (1 - warm));
      col[e + 3] = 222;
      const oc = ao * (0.45 + 0.55 * up);
      lit[e] = u8(sky * (0.5 + 0.5 * oc));
      lit[e + 1] = u8(oc);
      lit[e + 2] = u8(sun);
      lit[e + 3] = 0;
      aux[e] = fr * 0.6;
      aux[e + 1] = 90;
      aux[e + 3] = 0;
      uv[(v + k) * 2] = ds;
      uv[(v + k) * 2 + 1] = 1 + h;
    }
    for (let k = 0; k < P.idx.length; k++) idx[t++] = P.idx[k] + v;
    v += m;
  }
  return { name: 'ledge-talus', pos, nrm, col, lit, aux, uv, idx };
}

//
export function decodePatch(M) {
  const n = M.n,
    pos = new Float32Array(n * 3),
    uv = new Float32Array(n * 2),
    aux = new Uint8Array(n * 4),
    nrm = new Float32Array(n * 3);
  for (let e = 0; e < 3; e++) {
    let v = 0;
    for (let i = 0; i < n; i++) {
      v = (v + M.q[e * n + i]) & 0xffff;
      pos[i * 3 + e] = M.o[e] + v * M.s;
    }
  }
  for (let i = 0; i < n; i++) {
    uv[i * 2] = M.uv[i] / 65535;
    uv[i * 2 + 1] = M.uv[n + i] / 65535;
    aux[i * 4] = M.x[i];
    aux[i * 4 + 1] = M.x[n + i];
    aux[i * 4 + 2] = M.xg;
    aux[i * 4 + 3] = M.x[2 * n + i];
  }
  const idx = new Uint32Array(M.i.length);
  let top = 0;
  for (let k = 0; k < idx.length; k++) {
    if (M.raw) {
      idx[k] = M.i[k];
      continue;
    }
    const d = M.i[k];
    idx[k] = top - d;
    if (d === 0) top++;
  }
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3,
      b = idx[t + 1] * 3,
      c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a],
      uy = pos[b + 1] - pos[a + 1],
      uz = pos[b + 2] - pos[a + 2],
      vx = pos[c] - pos[a],
      vy = pos[c + 1] - pos[a + 1],
      vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    nrm[a] += x;
    nrm[a + 1] += y;
    nrm[a + 2] += z;
    nrm[b] += x;
    nrm[b + 1] += y;
    nrm[b + 2] += z;
    nrm[c] += x;
    nrm[c + 1] += y;
    nrm[c + 2] += z;
  }
  for (let i = 0; i < n * 3; i += 3) {
    const l = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) || 1;
    nrm[i] /= l;
    nrm[i + 1] /= l;
    nrm[i + 2] /= l;
  }
  return { name: M.name, pos, nrm, idx, uv, aux };
}
