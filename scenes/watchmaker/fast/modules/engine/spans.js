const RUN = 768 * 3,
  GROUP = 8,
  LEAST = 12000 * 3,
  GAP = 3,
  GROW = 1.03;
const M = new Float64Array(16),
  PL = new Float64Array(40);
const plain = (d, k) => {
  const q = d && Object.getOwnPropertyDescriptor(d, k);
  return q && q.value;
};

function grow(B, o, x0, y0, z0, x1, y1, z1) {
  if (x0 < B[o]) B[o] = x0;
  if (y0 < B[o + 1]) B[o + 1] = y0;
  if (z0 < B[o + 2]) B[o + 2] = z0;
  if (x1 > B[o + 3]) B[o + 3] = x1;
  if (y1 > B[o + 4]) B[o + 4] = y1;
  if (z1 > B[o + 5]) B[o + 5] = z1;
}
function build(mesh) {
  const P = plain(mesh.data, 'positions'),
    I = plain(mesh.data, 'indices');
  if (!P || !I || I.length !== mesh.indexCount || P.length !== mesh.vertexCount * 3 || mesh.indexCount % 3) return null;
  const n = Math.ceil(I.length / RUN),
    g = Math.ceil(n / GROUP),
    all = (n + g) * 6,
    B = new Float64Array(all + 6);
  for (let o = n * 6; o <= all; o += 6) B.set([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], o);
  for (let k = 0; k < n; k++) {
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity;
    for (let i = k * RUN, e = Math.min(I.length, i + RUN); i < e; i++) {
      const v = I[i] * 3,
        x = P[v],
        y = P[v + 1],
        z = P[v + 2];
      if (!(x - x === 0 && y - y === 0 && z - z === 0)) return null;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    const o = k * 6;
    B[o] = x0;
    B[o + 1] = y0;
    B[o + 2] = z0;
    B[o + 3] = x1;
    B[o + 4] = y1;
    B[o + 5] = z1;
    grow(B, (n + Math.floor(k / GROUP)) * 6, x0, y0, z0, x1, y1, z1);
    grow(B, all, x0, y0, z0, x1, y1, z1);
  }
  let far = 0;
  for (let a = 0; a < 3; a++) far = Math.max(far, Math.abs(B[all + a]), Math.abs(B[all + a + 3]));
  if (!(far < 1e7)) return null;
  for (let o = 0; o <= all; o += 6)
    for (let a = 0; a < 3; a++) {
      const lo = B[o + a],
        hi = B[o + a + 3];
      B[o + a] = (lo + hi) / 2;
      B[o + a + 3] = (hi - lo) / 2;
    }
  return {
    B,
    n,
    g,
    all,
    far,
    count: I.length,
    ib: mesh.indexBuffer,
    at: -1,
    W: new Float64Array(16),
    spans: new Int32Array(n * 2 + 2),
    used: -1,
  };
}

export function spansOf(mesh) {
  if (mesh._spans === undefined) {
    const ok =
      mesh.indexCount >= LEAST &&
      Object.hasOwn(mesh, 'id') &&
      !mesh.base &&
      !mesh.vlod &&
      !mesh.dynamic &&
      !mesh.morph &&
      !mesh.deform &&
      !mesh.hasSkin &&
      !mesh.version;
    Object.defineProperty(mesh, '_spans', { value: ok ? build(mesh) : null, configurable: true, writable: true });
  }
  return mesh._spans;
}

function side(B, o) {
  const x = B[o],
    y = B[o + 1],
    z = B[o + 2],
    ex = B[o + 3],
    ey = B[o + 4],
    ez = B[o + 5];
  let s = 2;
  for (let q = 0; q < 40; q += 8) {
    const d = PL[q] * x + PL[q + 1] * y + PL[q + 2] * z + PL[q + 3],
      r = PL[q + 4] * ex + PL[q + 5] * ey + PL[q + 6] * ez;
    if (d < -r) return 0;
    if (d < r) s = 1;
  }
  return s;
}

export function visible(S, V, W, at) {
  const K = S.W;
  if (S.at === at) {
    let i = 0;
    while (i < 16 && K[i] === W[i]) i++;
    if (i === 16) return S;
  }
  for (let i = 0; i < 16; i++) K[i] = W[i];
  S.at = at;
  S.used = -1;
  if (W[3] !== 0 || W[7] !== 0 || W[11] !== 0 || W[15] !== 1) return S;
  for (let c = 0; c < 16; c += 4)
    for (let r = 0; r < 4; r++)
      M[c + r] = V[r] * W[c] + V[4 + r] * W[c + 1] + V[8 + r] * W[c + 2] + V[12 + r] * W[c + 3];
  const far = Math.abs(W[12]) + Math.abs(W[13]) + Math.abs(W[14]) + Math.abs(V[12]) + Math.abs(V[13]) + Math.abs(V[14]);
  for (let p = 0; p < 5; p++) {
    const q = p * 8,
      ax = p >> 1,
      sg = p & 1 ? -1 : 1,
      k = p < 4 ? GROW : 1;
    for (let r = 0; r < 4; r++) PL[q + r] = k * M[r * 4 + 3] + sg * M[r * 4 + ax];
    PL[q + 4] = Math.abs(PL[q]);
    PL[q + 5] = Math.abs(PL[q + 1]);
    PL[q + 6] = Math.abs(PL[q + 2]);
    const reach = (PL[q + 4] + PL[q + 5] + PL[q + 6]) * S.far + Math.abs(PL[q + 3]);
    if (!(reach < 1e12)) return S;
    PL[q + 3] += 1e-3 * reach + 1e-4 * far * (Math.abs(V[0]) + Math.abs(V[5]) + Math.abs(V[10]) + 1) + 1e-3;
  }
  const B = S.B,
    n = S.n,
    out = S.spans,
    whole = side(B, S.all);
  if (whole === 2) return S;
  let used = 0,
    from = -1,
    to = -1;
  if (whole === 1)
    for (let j = 0; j < S.g; j++) {
      const s = side(B, (n + j) * 6);
      if (!s) continue;
      const k0 = j * GROUP,
        k1 = Math.min(n, k0 + GROUP);
      for (let k = k0; k < k1; k++) {
        if (s === 1 && !side(B, k * 6)) continue;
        if (from >= 0 && k - to > GAP) {
          out[used++] = from * RUN;
          out[used++] = (to + 1 - from) * RUN;
          from = -1;
        }
        if (from < 0) from = k;
        if (s === 2) {
          to = k1 - 1;
          break;
        }
        to = k;
      }
    }
  if (from >= 0) {
    out[used++] = from * RUN;
    out[used++] = Math.min(S.count, (to + 1) * RUN) - from * RUN;
  } else {
    out[0] = 0;
    out[1] = 3;
    used = 2;
  }
  if (used === 2 && out[1] === S.count) return S;
  S.used = used;
  return S;
}
