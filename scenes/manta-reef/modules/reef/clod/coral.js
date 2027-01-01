const ab = (v) =>
  v instanceof ArrayBuffer
    ? v
    : v.byteOffset === 0 && v.byteLength === v.buffer.byteLength
      ? v.buffer
      : v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength);
const u8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : (v + 0.5) | 0);
const s8 = (v) => (v < -127 ? -127 : v > 127 ? 127 : Math.round(v));

const W0 = [0.8, 1.0, 0.8, 0.5, 0.6, 0.6, 0.6, 0.5, 0.6, 0.6, 0.6],
  W1 = [0.8, 0.9, 0.4, 0.5];

export function coralMesh(src, o = {}) {
  const buf = ab(src.v),
    F = new Float32Array(buf),
    S = new Int8Array(buf),
    U = new Uint8Array(buf),
    Q = new Uint16Array(buf),
    W = new Uint32Array(buf);
  const nv = buf.byteLength >> 5,
    X = src.x && src.x.length === nv * 4 ? src.x : null,
    na = X ? 15 : 11;
  const normals = new Float32Array(nv * 3),
    attrs = new Float32Array(nv * na),
    sep = new Int32Array(nv),
    mask = new Uint8Array(nv);
  for (let v = 0; v < nv; v++) {
    const b = v * 32,
      q = Q[v * 16 + 9],
      a = v * na,
      ao = U[b + 20] / 255,
      limb = S[b + 15] > 0;
    normals[v * 3] = S[b + 12] / 127;
    normals[v * 3 + 1] = S[b + 13] / 127;
    normals[v * 3 + 2] = S[b + 14] / 127;
    const lit = q & 63;
    attrs[a] = lit ? lit / 63 : ao;
    attrs[a + 1] = lit ? ((q >> 6) & 63) / 63 : ao;
    attrs[a + 2] = ao;
    attrs[a + 3] = U[b + 21] / 255;
    attrs[a + 4] = U[b + 31] / 255;
    attrs[a + 5] = U[b + 23] / 255;
    attrs[a + 6] = U[b + 22] / 255;
    attrs[a + 7] = (limb ? S[b + 15] : S[b + 27]) / 127;
    attrs[a + 8] = S[b + 24] / 127;
    attrs[a + 9] = S[b + 25] / 127;
    attrs[a + 10] = S[b + 26] / 127;
    if (X) {
      attrs[a + 11] = X[v * 4] / 128;
      attrs[a + 12] = X[v * 4 + 1] / 128;
      attrs[a + 13] = X[v * 4 + 2] / 255;
      attrs[a + 14] = X[v * 4 + 3] / 255;
    }
    sep[v] = (W[v * 8 + 7] & 0xffffff) | ((q >> 13) << 24) | (limb ? 1 << 27 : 0);
    mask[v] = limb ? 1 : 0;
  }
  const weights = o.weights || (X ? [...W0, ...W1] : W0);
  const solid = src.kind === 'solid' || src.kind === 'crust';
  return {
    positions: F,
    stride: 8,
    indices: src.i instanceof Uint32Array ? src.i : Uint32Array.from(src.i),
    normals,
    attrs,
    attrCount: na,
    attrWeights: weights,
    separate: sep,
    coords: src.anchor && src.anchor.length === nv * 3 && o.coords !== false ? src.anchor : null,
    coordCount: 3,
    aggregate: o.aggregate === false || solid ? false : { mask, tubesOnly: o.tubesOnly ?? true, ...(o.agg || {}) },
  };
}

export function coralOut(src, H) {
  const buf = ab(src.v),
    S = new Int8Array(buf),
    Q = new Uint16Array(buf),
    W = new Uint32Array(buf);
  const E = H.extra,
    n = E.count,
    na = E.attrCount,
    out = new ArrayBuffer(n * 32);
  const OF = new Float32Array(out),
    OS = new Int8Array(out),
    OU = new Uint8Array(out),
    OQ = new Uint16Array(out),
    OW = new Uint32Array(out);
  const X = na === 15 ? src.x : null,
    ox = X ? new Uint8Array(n * 4) : null;
  const an = src.anchor && src.anchor.length === H.nv * 3 ? src.anchor : null,
    oa = an ? new Float32Array(n * 3) : null;
  const A = E.attrs;
  for (let i = 0; i < n; i++) {
    const f = E.from[i],
      b = i * 32,
      a = i * na,
      limb = S[f * 32 + 15] > 0;
    for (let k = 0; k < 8; k++) OW[i * 8 + k] = W[f * 8 + k];
    OF[i * 8] = E.positions[i * 3];
    OF[i * 8 + 1] = E.positions[i * 3 + 1];
    OF[i * 8 + 2] = E.positions[i * 3 + 2];
    if (E.normals) {
      OS[b + 12] = s8(E.normals[i * 3] * 127);
      OS[b + 13] = s8(E.normals[i * 3 + 1] * 127);
      OS[b + 14] = s8(E.normals[i * 3 + 2] * 127);
    }
    const q = Q[f * 16 + 9];
    if (q & 63)
      OQ[i * 16 + 9] =
        (q & 0xf000) |
        (Math.min(63, Math.max(0, Math.round(A[a + 1] * 63))) << 6) |
        Math.min(63, Math.max(1, Math.round(A[a] * 63)));
    OU[b + 20] = u8(A[a + 2] * 255);
    OU[b + 21] = u8(A[a + 3] * 255);
    OU[b + 31] = u8(A[a + 4] * 255);
    OU[b + 23] = u8(A[a + 5] * 255);
    OU[b + 22] = u8(A[a + 6] * 255);
    const l = Math.hypot(A[a + 8], A[a + 9], A[a + 10]),
      l0 = Math.hypot(S[f * 32 + 24], S[f * 32 + 25], S[f * 32 + 26]);
    if (l > 1e-3 && l0 > 0) {
      const k = l0 / l;
      OS[b + 24] = s8(A[a + 8] * k);
      OS[b + 25] = s8(A[a + 9] * k);
      OS[b + 26] = s8(A[a + 10] * k);
    }
    if (limb) {
      OS[b + 15] = Math.max(1, s8(A[a + 7] * 127));
      if (S[f * 32 + 27] > 0 && E.scale[i] !== 1) OS[b + 27] = Math.max(1, s8(S[f * 32 + 27] * E.scale[i]));
    } else OS[b + 27] = s8(A[a + 7] * 127);
    if (ox) {
      ox[i * 4] = u8(A[a + 11] * 128);
      ox[i * 4 + 1] = u8(A[a + 12] * 128);
      ox[i * 4 + 2] = u8(A[a + 13] * 255);
      ox[i * 4 + 3] = u8(A[a + 14] * 255);
    }
    if (oa) {
      oa[i * 3] = an[f * 3];
      oa[i * 3 + 1] = an[f * 3 + 1];
      oa[i * 3 + 2] = an[f * 3 + 2];
    }
  }
  H.v = out;
  if (ox) H.x = ox;
  if (oa) H.anchor = oa;
  return H;
}
