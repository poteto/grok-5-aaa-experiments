function grids(I, i0, ni) {
  const out = [];
  let t = i0;
  const end = i0 + ni;
  while (t < end) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2],
      nj = c - a - 1,
      flip = b === a + 1 ? 1 : -1;
    if (nj < 2) return null;
    let hi = a,
      s = t;
    while (t < end) {
      const m = Math.min(I[t], I[t + 1], I[t + 2]);
      if (m > hi && t > s) break;
      if (m < a) return null;
      hi = Math.max(hi, I[t], I[t + 1], I[t + 2]);
      t += 6;
    }
    const nv = hi - a + 1;
    if (nv % nj) return null;
    out.push({ v0: a, ni: nv / nj, nj, flip });
  }
  return out;
}

function axis(V, g, rows, ch, byParam) {
  const n = rows ? g.ni : g.nj,
    A = new Float64Array(n);
  for (let k = 0; k < n; k++) A[k] = byParam ? V[(g.v0 + (rows ? k * g.nj : k)) * 20 + ch] : k / (n - 1);
  return A;
}
function seek(A, x) {
  const n = A.length;
  let k = 0;
  while (k < n - 2 && A[k + 1] < x) k++;
  const d = A[k + 1] - A[k];
  return [k, d > 1e-9 ? Math.min(1, Math.max(0, (x - A[k]) / d)) : 0];
}
const rising = (A) => {
  for (let k = 1; k < A.length; k++) if (!(A[k] > A[k - 1] - 1e-6)) return false;
  return A[A.length - 1] - A[0] > 1e-4;
};

function snap(A1, A0) {
  const M = Array.from(A1),
    n = A1.length,
    used = new Uint8Array(n);
  if (n < A0.length) return M;
  for (let k = 0; k < A0.length; k++) {
    let b = -1,
      bd = 1e9;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(A1[i] - A0[k]);
      if (!used[i] && d < bd) {
        bd = d;
        b = i;
      }
    }
    if (b >= 0) {
      used[b] = 1;
      M[b] = A0[k];
    }
  }
  for (let i = 1; i < n; i++) if (M[i] < M[i - 1]) return A1;
  return M;
}

export function origins(F, C, put) {
  const G1 = grids(F.idx, F.i0, F.ni),
    G0 = grids(C.idx, C.i0, C.ni);
  if (!G1 || !G0 || G1.length !== G0.length) return false;
  const V1 = F.v,
    V0 = C.v;
  for (let q = 0; q < G1.length; q++) {
    const g1 = G1[q],
      g0 = G0[q];
    if (V1[g1.v0 * 20 + 19] !== V0[g0.v0 * 20 + 19] || g0.nj > 127) return false;
    let r1 = axis(V1, g1, true, 16, true),
      r0 = axis(V0, g0, true, 16, true),
      c1 = axis(V1, g1, false, 17, true),
      c0 = axis(V0, g0, false, 17, true);
    if (!(rising(c1) && rising(c0))) {
      c1 = axis(V1, g1, false, 16, true);
      c0 = axis(V0, g0, false, 16, true);
      if (!(rising(c1) && rising(c0))) {
        c1 = axis(V1, g1, false, 0, false);
        c0 = axis(V0, g0, false, 0, false);
      }
    }
    if (!(rising(r1) && rising(r0))) {
      r1 = axis(V1, g1, true, 0, false);
      r0 = axis(V0, g0, true, 0, false);
      if (g1.ni === 4 && g0.ni === 3) r1 = [0, 0.5, 0.75, 1];
      if (g1.ni === 6 && g0.ni === 4) r1 = [0, 0.4 / 3, 0.47 / 3, 1 / 3, 2 / 3, 1];
    }
    r1 = snap(r1, r0);
    c1 = snap(c1, c0);
    const cols = Array.from(c1, (x) => seek(c0, x));
    for (let i = 0; i < g1.ni; i++) {
      const [ri, s] = seek(r0, r1[i]);
      for (let j = 0; j < g1.nj; j++) {
        const [cj, t] = cols[j];
        put(g1.v0 + i * g1.nj + j, g0.v0 + ri * g0.nj + cj, g0.nj, g0.flip, s, t);
      }
    }
  }
  return true;
}

export const SLOTS = [7, 11, 12, 13, 14, 18];
const bitsF = new Float32Array(1),
  bitsU = new Uint32Array(bitsF.buffer);
const word = (x) => {
  bitsU[0] = ((x & 0x7fffff) | ((64 + ((x >>> 23) & 63)) << 23) | ((x >>> 29) << 31)) >>> 0;
  return bitsF[0];
};
const qn = (x, n) => Math.round(Math.min(1, Math.max(0, x)) * n),
  sn = (x, n) => qn(x * 0.5 + 0.5, n);
const v3 = (x, y, z) => sn(x / 0.032, 1023) + 1024 * sn(y / 0.032, 1023) + 1048576 * sn(z / 0.032, 1023);

export function store(RUNS, EX, v0, v1, id, from, V, C0, base) {
  const n = v1 - v0,
    O = [new Float64Array(n * 2), new Float64Array(n * 2)],
    D = new Float64Array(n * 3);
  let lost = 0;
  for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) D[k * 3 + c] = EX[(v0 + k) * 8 + 4 + c];
  from.forEach((run, l) => {
    const A = O[l];
    if (
      !run((v, a, nj, flip, s, t) => {
        const k = v - v0,
          ch = qn(EX[v * 8 + 3], 63);
        A[k * 2] = a + base + 524288 * nj + 67108864 * (flip > 0 ? 1 : 0) + 134217728;
        A[k * 2 + 1] = qn(s, 4095) + 4096 * qn(t, 4095) + 16777216 * ch;
        if (l === 0)
          for (let c = 0; c < 3; c++) {
            const f = (q) => C0[q * 20 + c];
            D[k * 3 + c] =
              V[v * 20 + c] -
              ((f(a) * (1 - t) + f(a + 1) * t) * (1 - s) + (f(a + nj) * (1 - t) + f(a + nj + 1) * t) * s);
          }
      })
    ) {
      lost++;
      A.fill(0);
    }
  });
  const [A, B] = O;
  let last = null;
  for (let k = 0; k < n; k++) {
    const e = (v0 + k) * 8,
      o = k * 2,
      w = (v0 + k) * 20;
    const key = [V[w + 12], V[w + 13], V[w + 14], V[w + 18], V[w + 11], V[w + 7] - V[w + 3]];
    if (!last || key.some((x, j) => x !== last[j])) {
      last = key;
      RUNS.push(key[0], key[1], key[2], key[3], id, key[4], key[5], 0);
    }
    const r = RUNS.length / 8 - 1,
      ch = 16777216 * qn(EX[e + 3], 63);
    const W = [
      A[o],
      A[o] ? A[o + 1] : ch,
      B[o],
      B[o] ? B[o + 1] : ch,
      qn(EX[e], 63) + 64 * qn(EX[e + 1], 63) + 4096 * sn(EX[e + 2], 63) + 262144 * r,
      v3(D[k * 3], D[k * 3 + 1], D[k * 3 + 2]),
    ];
    for (let j = 0; j < 6; j++) V[w + SLOTS[j]] = word(W[j]);
  }
  return lost;
}
