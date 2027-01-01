//
const T = { Float32Array, Uint8Array, Uint16Array, Int8Array, Int16Array, Uint32Array, Int32Array };
export function pack(obj) {
  const blobs = [];
  let off = 0;
  const walk = (v) => {
    if (ArrayBuffer.isView(v)) {
      const o = { $t: v.constructor.name === 'Buffer' ? 'Uint8Array' : v.constructor.name, o: off, n: v.length };
      blobs.push([off, new Uint8Array(v.buffer, v.byteOffset, v.byteLength)]);
      off += (v.byteLength + 15) & ~15;
      return o;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      const o = {};
      for (const k in v) if (v[k] !== undefined && typeof v[k] !== 'function') o[k] = walk(v[k]);
      return o;
    }
    return v;
  };
  const j = new TextEncoder().encode(JSON.stringify(walk(obj))),
    start = (8 + j.length + 15) & ~15;
  const out = new Uint8Array(start + off),
    dv = new DataView(out.buffer);
  dv.setUint32(0, 0x4b435241, true);
  dv.setUint32(4, j.length, true);
  out.set(j, 8);
  for (const [o, b] of blobs) out.set(b, start + o);
  return out;
}
export function unpack(buf) {
  if (ArrayBuffer.isView(buf)) buf = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x4b435241) throw new Error('ascent rock: bad file');
  const jl = dv.getUint32(4, true),
    start = (8 + jl + 15) & ~15;
  const walk = (v) =>
    Array.isArray(v)
      ? v.map(walk)
      : v && typeof v === 'object'
        ? v.$t
          ? new T[v.$t](buf, start + v.o, v.n)
          : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]))
        : v;
  return walk(JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, jl))));
}

const BS = 8;
//
export function usedMask(mw, mh, LV) {
  const nbx = (mw - 1) / BS,
    nby = (mh - 1) / BS,
    U = new Uint8Array(mw * mh);
  for (let by = 0; by < nby; by++)
    for (let bx = 0; bx < nbx; bx++) {
      const s = LV[by * nbx + bx];
      if (!s) continue;
      for (let r = 0; r <= BS; r += s) for (let c = 0; c <= BS; c += s) U[(by * BS + r) * mw + bx * BS + c] = 1;
    }
  return U;
}
//
export function decodeDepth(B, mw, mh, U, q) {
  const D = new Int32Array(mw * mh),
    O = new Float32Array(mw * mh),
    m = B.length >> 1;
  let e = 0;
  const lastRow = new Int32Array(mw),
    seen = new Uint8Array(mw);
  for (let r = 0; r < mh; r++) {
    let left = 0,
      hasL = false;
    for (let c = 0; c < mw; c++) {
      const k = r * mw + c;
      if (!U[k]) continue;
      const z = B[e] | (B[m + e] << 8);
      e++;
      const p = hasL && seen[c] ? (left + lastRow[c]) >> 1 : hasL ? left : seen[c] ? lastRow[c] : 0;
      const v = p + ((z >>> 1) ^ -(z & 1));
      D[k] = v;
      left = v;
      hasL = true;
      lastRow[c] = v;
      seen[c] = 1;
      O[k] = v * q;
    }
  }
  return O;
}
export function encodeDepth(A, mw, mh, U, q) {
  let cnt = 0;
  for (let k = 0; k < U.length; k++) cnt += U[k];
  const B = new Uint8Array(cnt * 2),
    lastRow = new Int32Array(mw),
    seen = new Uint8Array(mw);
  let e = 0;
  for (let r = 0; r < mh; r++) {
    let left = 0,
      hasL = false;
    for (let c = 0; c < mw; c++) {
      const k = r * mw + c;
      if (!U[k]) continue;
      const v = Math.round(A[k] / q),
        p = hasL && seen[c] ? (left + lastRow[c]) >> 1 : hasL ? left : seen[c] ? lastRow[c] : 0,
        d = v - p,
        z = d >= 0 ? d * 2 : -d * 2 - 1;
      if (z > 65535) throw new Error('depth step too large');
      B[e] = z & 255;
      B[cnt + e] = z >> 8;
      e++;
      left = v;
      hasL = true;
      lastRow[c] = v;
      seen[c] = 1;
    }
  }
  return B;
}

//
//
export function chartAt(C, c, r, o) {
  const s = C.s,
    fc = Math.min(c / s, C.lw - 1.0001),
    fr = Math.min(r / s, C.lh - 1.0001),
    i = fc | 0,
    j = fr | 0,
    a = fc - i,
    b = fr - j,
    k = j * C.lw + i,
    k2 = k + C.lw;
  const w0 = (1 - a) * (1 - b),
    w1 = a * (1 - b),
    w2 = (1 - a) * b,
    w3 = a * b,
    L = C.L;
  for (let e = 0; e < 5; e++)
    o[e] = L[k * 5 + e] * w0 + L[k * 5 + 5 + e] * w1 + L[k2 * 5 + e] * w2 + L[k2 * 5 + 5 + e] * w3;
  return o;
}
export function chartPos(C, c, r, d, off, P, k, o) {
  chartAt(C, c, r, o);
  const F = C.F,
    nf = F.length >> 2,
    f = Math.min(Math.max(o[0] / C.fs, 0), nf - 1.0001),
    i = f | 0,
    t = f - i,
    q = i * 4;
  const x = F[q] + (F[q + 4] - F[q]) * t,
    z = F[q + 1] + (F[q + 5] - F[q + 1]) * t,
    nx = F[q + 2] + (F[q + 6] - F[q + 2]) * t,
    nz = F[q + 3] + (F[q + 7] - F[q + 3]) * t;
  const v = o[1],
    h = -v * C.sn + d * C.ct;
  P[k] = x + nx * h + o[2] * off;
  P[k + 1] = v * C.ct + d * C.sn + o[3] * off;
  P[k + 2] = z + nz * h + o[4] * off;
}
//
export function packChart(C) {
  const { L, ...rest } = C,
    n = L.length / 5,
    U = new Int16Array(n * 2),
    N = new Int8Array(n * 3),
    q = 0.01;
  for (let k = 0; k < n; k++) {
    const p = k % C.lw ? k - 1 : k >= C.lw ? k - C.lw : -1;
    for (let e = 0; e < 2; e++)
      U[e * n + k] = Math.round(L[k * 5 + e] / q) - (p < 0 ? 0 : Math.round(L[p * 5 + e] / q));
    for (let e = 0; e < 3; e++) N[k * 3 + e] = Math.round(L[k * 5 + 2 + e] * 127);
  }
  return { ...rest, U, N, lq: q };
}
export function unpackChart(C) {
  if (C.L) return C;
  const n = C.lw * C.lh,
    L = new Float32Array(n * 5),
    I = new Int32Array(n * 2);
  for (let k = 0; k < n; k++) {
    const p = k % C.lw ? k - 1 : k >= C.lw ? k - C.lw : -1;
    for (let e = 0; e < 2; e++) {
      const v = C.U[e * n + k] + (p < 0 ? 0 : I[p * 2 + e]);
      I[k * 2 + e] = v;
      L[k * 5 + e] = v * C.lq;
    }
    for (let e = 0; e < 3; e++) L[k * 5 + 2 + e] = C.N[k * 3 + e] / 127;
  }
  return { ...C, L };
}
export function sheetMesh(M) {
  const { mw, mh, st, cell, v0, ct, sn, FC, MV, LV, OFF, aw, ah } = M,
    U = usedMask(mw, mh, LV);
  const D = M.MD ? Float32Array.from(M.MD) : decodeDepth(M.Q, mw, mh, M.thin ? usedMask(mw, mh, M.thin) : U, M.q);
  const nbx = (mw - 1) / BS,
    nby = (mh - 1) / BS,
    NF = mh - 1;
  const P = new Float32Array(mw * mh * 3),
    UV = new Float32Array(mw * mh * 2);
  const C = M.chart && unpackChart(M.chart),
    co = new Float64Array(5);
  let O = null;
  if (C) {
    O = M.MO;
    if (!O && C.O) {
      const U2 = M.thin ? usedMask(mw, mh, M.thin) : U;
      O = new Float32Array(mw * mh);
      let e = 0;
      for (let k = 0; k < O.length; k++) if (U2[k]) O[k] = C.O[e++] * C.oq;
    }
  }
  const place = C
    ? (c, r) => {
        const k = r * mw + c;
        chartPos(C, c, r, D[k], O ? O[k] : 0, P, k * 3, co);
        UV[k * 2] = (c * st + 0.5) / aw;
        UV[k * 2 + 1] = (r * st + 0.5) / ah;
      }
    : (c, r) => {
        const k = r * mw + c,
          fj = MV[c * 2] + ((MV[c * 2 + 1] - MV[c * 2]) * r) / NF,
          v = fj * cell + v0,
          d = D[k],
          h = -v * sn + d * ct;
        P[k * 3] = FC[c * 4] + FC[c * 4 + 2] * h;
        P[k * 3 + 1] = (M.y0 || 0) + v * ct + d * sn;
        P[k * 3 + 2] = FC[c * 4 + 1] + FC[c * 4 + 3] * h;
        UV[k * 2] = (c * st + 0.5) / aw;
        UV[k * 2 + 1] = (fj - OFF[c] + 0.5) / ah;
      };
  for (let r = 0; r < mh; r++) for (let c = 0; c < mw; c++) if (U[r * mw + c]) place(c, r);
  //
  const snap = (q, a, b, f) => {
    for (let e = 0; e < 3; e++) P[q * 3 + e] = P[a * 3 + e] + (P[b * 3 + e] - P[a * 3 + e]) * f;
    for (let e = 0; e < 2; e++) UV[q * 2 + e] = UV[a * 2 + e] + (UV[b * 2 + e] - UV[a * 2 + e]) * f;
  };
  const fix = (q0, dir, s) => {
    for (let o = 0; o < BS; o += s)
      for (let e = 1; e < s; e++)
        if (U[q0 + (o + e) * dir]) snap(q0 + (o + e) * dir, q0 + o * dir, q0 + (o + s) * dir, e / s);
  };
  for (let by = 0; by < nby; by++)
    for (let bx = 0; bx < nbx; bx++) {
      const k = by * nbx + bx,
        s = LV[k];
      if (!s) continue;
      if (bx < nbx - 1 && LV[k + 1] && LV[k + 1] !== s) fix(by * BS * mw + (bx + 1) * BS, mw, Math.max(s, LV[k + 1]));
      if (by < nby - 1 && LV[k + nbx] && LV[k + nbx] !== s)
        fix((by + 1) * BS * mw + bx * BS, 1, Math.max(s, LV[k + nbx]));
    }
  const map = new Int32Array(mw * mh).fill(-1);
  let nv = 0,
    nt = 0;
  for (let k = 0; k < U.length; k++) if (U[k]) map[k] = nv++;
  for (const s of LV) if (s) nt += (BS / s) ** 2 * 6;
  const pos = new Float32Array(nv * 3),
    uv = new Float32Array(nv * 2),
    idx = new Uint32Array(nt);
  let t = 0;
  for (let k = 0; k < U.length; k++) {
    const m = map[k];
    if (m < 0) continue;
    pos[m * 3] = P[k * 3];
    pos[m * 3 + 1] = P[k * 3 + 1];
    pos[m * 3 + 2] = P[k * 3 + 2];
    uv[m * 2] = UV[k * 2];
    uv[m * 2 + 1] = UV[k * 2 + 1];
  }
  for (let by = 0; by < nby; by++)
    for (let bx = 0; bx < nbx; bx++) {
      const s = LV[by * nbx + bx];
      if (!s) continue;
      for (let r = 0; r < BS; r += s)
        for (let c = 0; c < BS; c += s) {
          const a = (by * BS + r) * mw + bx * BS + c,
            b = a + s,
            cc = a + s * mw,
            d = cc + s;
          if (Math.abs(D[a] - D[d]) > Math.abs(D[b] - D[cc])) {
            idx[t++] = map[a];
            idx[t++] = map[b];
            idx[t++] = map[cc];
            idx[t++] = map[b];
            idx[t++] = map[d];
            idx[t++] = map[cc];
          } else {
            idx[t++] = map[a];
            idx[t++] = map[b];
            idx[t++] = map[d];
            idx[t++] = map[a];
            idx[t++] = map[d];
            idx[t++] = map[cc];
          }
        }
    }
  const out = { name: 'ascent-' + M.name, pos, uv, idx, nrm: meshNormals(pos, idx) };
  if (M.X && !M.thin) {
    //
    const X = M.X,
      aux = new Uint8Array(nv * 4),
      g = M.xg || 0,
      e1 = X.length > nv ? nv : -1,
      e2 = e1 < 0 ? nv : 2 * nv;
    for (let i = 0; i < nv; i++) {
      aux[i * 4] = X[i];
      aux[i * 4 + 1] = e1 < 0 ? 0 : X[e1 + i];
      aux[i * 4 + 2] = g;
      aux[i * 4 + 3] = X[e2 + i];
    }
    out.aux = aux;
  }
  return out;
}
export function meshNormals(pos, idx) {
  const N = new Float32Array(pos.length);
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
    N[a] += x;
    N[a + 1] += y;
    N[a + 2] += z;
    N[b] += x;
    N[b + 1] += y;
    N[b + 2] += z;
    N[c] += x;
    N[c + 1] += y;
    N[c + 2] += z;
  }
  for (let k = 0; k < N.length; k += 3) {
    const l = Math.sqrt(N[k] * N[k] + N[k + 1] * N[k + 1] + N[k + 2] * N[k + 2]);
    if (l > 1e-12) {
      const s = 1 / l;
      N[k] *= s;
      N[k + 1] *= s;
      N[k + 2] *= s;
    } else N[k + 1] = 1;
  }
  return N;
}
