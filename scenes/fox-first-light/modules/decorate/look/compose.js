const F = new Float32Array(1),
  U = new Uint32Array(F.buffer);
function h16(v) {
  F[0] = v;
  const x = U[0],
    s = (x >>> 16) & 0x8000,
    e = ((x >>> 23) & 255) - 112;
  if (e <= 0) return s;
  if (e >= 31) return s | 0x7bff;
  return s | ((e << 10) + (((x & 0x7fffff) + 0x1000) >> 13));
}
let H2 = null,
  SQ = null;
function tables() {
  if (H2) return;
  H2 = new Float32Array(65536);
  for (let h = 0; h < 65536; h++) {
    const e = (h >> 10) & 31,
      f = h & 1023;
    H2[h] = (h >> 15 ? -1 : 1) * (e ? (1 + f / 1024) * 2 ** (e - 15) : (f / 1024) * 2 ** -14);
  }
  SQ = new Float32Array(256);
  for (let i = 0; i < 256; i++) SQ[i] = (i / 255) ** 2;
}
const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const c3 = (r, g, b, a) =>
  (q8(Math.sqrt(Math.max(r, 0))) |
    (q8(Math.sqrt(Math.max(g, 0))) << 8) |
    (q8(Math.sqrt(Math.max(b, 0))) << 16) |
    (a << 24)) >>>
  0;

export function prepare(layers, mesh, head, pts, K, n, nc) {
  const vm = new Int32Array(n).fill(-1),
    sm = new Int32Array(nc).fill(-1);
  for (const L of layers) {
    for (let i = 0; i < L.vi.length; i++) vm[L.vi[i]] = 0;
    for (let i = 0; i < L.si.length; i++) sm[L.si[i]] = 0;
  }
  let nv = 0,
    ns = 0;
  for (let v = 0; v < n; v++) if (!vm[v]) vm[v] = nv++;
  for (let s = 0; s < nc; s++) if (!sm[s]) sm[s] = ns++;
  const V = new Uint32Array(nv),
    S = new Uint32Array(ns);
  const mu = new Uint32Array(mesh),
    hu = new Uint32Array(head),
    W = K * 4;
  const m0 = new Uint32Array(nv * 24),
    h0 = new Uint32Array(ns * 12),
    p0 = new Uint32Array(ns * W);
  for (let v = 0; v < n; v++) {
    const i = vm[v];
    if (i < 0) continue;
    V[i] = v;
    for (let q = 0; q < 24; q++) m0[i * 24 + q] = mu[v * 24 + q];
  }
  for (let s = 0; s < nc; s++) {
    const i = sm[s];
    if (i < 0) continue;
    S[i] = s;
    for (let q = 0; q < 12; q++) h0[i * 12 + q] = hu[s * 12 + q];
    for (let q = 0; q < W; q++) p0[i * W + q] = pts[s * W + q];
  }
  for (const L of layers) {
    L.vj = L.vi.map((v) => vm[v]);
    L.sj = L.si.map((s) => sm[s]);
  }
  return { layers, V, S, m0, h0, p0, K };
}

export function compose(Z, w) {
  tables();
  const { layers, V, S, K } = Z,
    S3 = 3 * K;
  const mu = Z.m0.slice(),
    mf = new Float32Array(mu.buffer),
    hu = Z.h0.slice(),
    hf = new Float32Array(hu.buffer),
    pu = Z.p0.slice();
  const act = layers.map((L) => [L, w[L.name] || 0]).filter((a) => a[1]);
  if (!act.length) return { mu, hu, pu };
  const mg = new Float32Array(3 * V.length).fill(1),
    mOn = new Uint8Array(V.length);
  for (const [L, k] of act)
    for (let i = 0; i < L.vj.length; i++) {
      const j = L.vj[i],
        o = 24 * j;
      for (let c = 0; c < 3; c++) {
        mf[o + c] += k * L.D[3 * i + c];
        if (L.dN) {
          mf[o + 4 + c] += k * L.dN[3 * i + c];
          mOn[j] |= 1;
        }
        if (L.dB) mf[o + 8 + c] += k * L.dB[3 * i + c];
        if (L.mG) {
          mg[3 * j + c] *= Math.max(0, 1 + k * (L.mG[3 * i + c] - 1));
          mOn[j] |= 2;
        }
      }
    }
  for (let j = 0; j < V.length; j++) {
    const o = 24 * j;
    if (mOn[j] & 1) {
      const l = Math.hypot(mf[o + 4], mf[o + 5], mf[o + 6]) || 1;
      mf[o + 4] /= l;
      mf[o + 5] /= l;
      mf[o + 6] /= l;
    }
    if (mOn[j] & 2) {
      const c = mu[o + 13];
      mu[o + 13] = c3(
        SQ[c & 255] * mg[3 * j],
        SQ[(c >> 8) & 255] * mg[3 * j + 1],
        SQ[(c >> 16) & 255] * mg[3 * j + 2],
        c >>> 24,
      );
    }
  }
  const ns = S.length,
    d = new Float32Array(ns * S3),
    dn = new Float32Array(ns * 3),
    on = new Uint8Array(ns);
  for (const [L, k] of act) {
    const n = L.sj.length;
    if (L.sD)
      for (let i = 0; i < n; i++) {
        const x = L.sD[3 * i] * k,
          y = L.sD[3 * i + 1] * k,
          z = L.sD[3 * i + 2] * k;
        if (x === 0 && y === 0 && z === 0) continue;
        const j = L.sj[i],
          c = 4 * (L.sE[i] - 0.5);
        on[j] |= 1;
        for (let q = 1; q < K; q++) {
          const t = q / (K - 1),
            f = t + c * t * (1 - t),
            o = j * S3 + 3 * q;
          d[o] += x * f;
          d[o + 1] += y * f;
          d[o + 2] += z * f;
        }
      }
    if (L.sN)
      for (let i = 0; i < n; i++) {
        const x = L.sN[3 * i],
          y = L.sN[3 * i + 1],
          z = L.sN[3 * i + 2];
        if (x === 0 && y === 0 && z === 0) continue;
        const j = L.sj[i];
        dn[3 * j] += k * x;
        dn[3 * j + 1] += k * y;
        dn[3 * j + 2] += k * z;
        on[j] |= 4;
      }
    if (L.sW)
      for (let i = 0; i < n; i++) if (L.sW[i] !== 1) hf[12 * L.sj[i] + 8] *= Math.max(0.1, 1 + k * (L.sW[i] - 1));
  }
  for (let j = 0; j < ns; j++) {
    const f = on[j];
    if (!f) continue;
    if (f & 1)
      for (let i = 1; i < K; i++) {
        const p = 4 * (j * K + i),
          q = j * S3 + 3 * i,
          A = pu[p],
          B = pu[p + 1];
        pu[p] = (h16(H2[A & 65535] + d[q]) | (h16(H2[A >>> 16] + d[q + 1]) << 16)) >>> 0;
        pu[p + 1] = ((B & 0xffff0000) | h16(H2[B & 65535] + d[q + 2])) >>> 0;
      }
    if (f & 4) {
      const c = hu[12 * j + 10];
      let x = (c & 255) / 127.5 - 1 + dn[3 * j],
        y = ((c >> 8) & 255) / 127.5 - 1 + dn[3 * j + 1],
        z = ((c >> 16) & 255) / 127.5 - 1 + dn[3 * j + 2];
      const l = Math.sqrt(x * x + y * y + z * z) || 1;
      x /= l;
      y /= l;
      z /= l;
      hu[12 * j + 10] =
        (q8(x * 0.5 + 0.5) | (q8(y * 0.5 + 0.5) << 8) | (q8(z * 0.5 + 0.5) << 16) | (c & 0xff000000)) >>> 0;
    }
  }
  return { mu, hu, pu };
}

export function scatter(Z, R, mesh, head, pts) {
  const mu = new Uint32Array(mesh.buffer || mesh, mesh.byteOffset || 0),
    hu = new Uint32Array(head.buffer || head, head.byteOffset || 0),
    W = Z.K * 4;
  for (let i = 0; i < Z.V.length; i++) {
    const o = 24 * Z.V[i];
    for (let q = 0; q < 24; q++) mu[o + q] = R.mu[24 * i + q];
  }
  for (let i = 0; i < Z.S.length; i++) {
    const s = Z.S[i];
    hu[12 * s + 8] = R.hu[12 * i + 8];
    hu[12 * s + 10] = R.hu[12 * i + 10];
    for (let q = 0; q < W; q++) pts[W * s + q] = R.pu[W * i + q];
  }
}
