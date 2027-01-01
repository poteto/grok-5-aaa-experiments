const LOOSE = new Float32Array(32).fill(1);
LOOSE[0] = 1.7;
LOOSE[9] = 1.5;
LOOSE[3] = 1.5;
LOOSE[16] = 1.5;
LOOSE[4] = 0.8;
LOOSE[5] = 0.8;
LOOSE[6] = 0.8;
LOOSE[8] = 0.8;

export function decodeStation(bytes, nv, idx) {
  const F = new Float32Array(bytes.buffer, bytes.byteOffset, nv * 8),
    S = new Int8Array(bytes.buffer, bytes.byteOffset, nv * 32),
    B = bytes;
  const na = 6,
    pos = new Float32Array(nv * 3),
    nrm = new Float32Array(nv * 3),
    attr = new Float32Array(nv * na),
    cls = new Int32Array(nv),
    shade = new Float32Array(nv);
  let mixed = 0,
    seen = 0;
  if (idx)
    for (let t = 0, st = Math.max(1, (idx.length / 3 / 4000) | 0) * 3; t < idx.length; t += st) {
      const a = B[idx[t] * 32 + 25];
      seen++;
      if (a !== B[idx[t + 1] * 32 + 25] || a !== B[idx[t + 2] * 32 + 25]) mixed++;
    }
  const ids = mixed <= seen * 0.01;
  for (let v = 0; v < nv; v++) {
    const f = v * 8,
      o = v * 3,
      q = v * 32,
      a = v * na;
    pos[o] = F[f];
    pos[o + 1] = F[f + 1];
    pos[o + 2] = F[f + 2];
    const x = S[q + 12],
      y = S[q + 13],
      z = S[q + 14],
      l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    nrm[o] = x * l;
    nrm[o + 1] = y * l;
    nrm[o + 2] = z * l;
    const raw = B[q + 24],
      m = raw & 31,
      sw = S[q + 15];
    attr[a] = B[q + 26] / 255;
    attr[a + 1] = B[q + 27] / 255;
    attr[a + 2] = B[q + 31] / 255;
    attr[a + 3] = (B[q + 28] + B[q + 29] + B[q + 30] * 0.5) / 400;
    attr[a + 4] = sw > 0 ? sw / 127 : ids ? 0 : B[q + 25] / 255;
    attr[a + 5] = m === 7 || m === 14 ? (F[f + 4] + F[f + 5] * 0.7) * 0.1 : 0;
    cls[v] = (raw & 63) | (ids ? B[q + 25] << 8 : 0);
    shade[v] = LOOSE[m];
  }
  return { nv, pos, nrm, attr, na, cls, shade };
}
const pick = (stride) => (bytes, nv) => {
  const F = new Float32Array(bytes.buffer, bytes.byteOffset, nv * stride),
    P = new Float32Array(nv * 3);
  for (let v = 0; v < nv; v++) {
    P[v * 3] = F[v * stride];
    P[v * 3 + 1] = F[v * stride + 1];
    P[v * 3 + 2] = F[v * stride + 2];
  }
  return P;
};
decodeStation.stride = 32;
decodeStation.positions = pick(8);

export function decodePlain(bytes, nv) {
  const F = new Float32Array(bytes.buffer, bytes.byteOffset, nv * 11),
    na = 4;
  const pos = new Float32Array(nv * 3),
    nrm = new Float32Array(nv * 3),
    attr = new Float32Array(nv * na),
    cls = new Int32Array(nv);
  for (let v = 0; v < nv; v++) {
    const f = v * 11;
    for (let k = 0; k < 3; k++) {
      pos[v * 3 + k] = F[f + k];
      nrm[v * 3 + k] = F[f + 3 + k];
    }
    for (let k = 0; k < na; k++) attr[v * na + k] = F[f + 6 + k];
    cls[v] = F[f + 10] | 0;
  }
  return { nv, pos, nrm, attr, na, cls };
}
decodePlain.stride = 44;
decodePlain.positions = pick(11);
export const DECODERS = { station: decodeStation, plain: decodePlain };
