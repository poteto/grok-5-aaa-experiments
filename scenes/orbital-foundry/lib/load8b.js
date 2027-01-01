//
//
//

const G = globalThis;
const st = (G.__load8b = { on: true, active: ['pack'], packed: 0, fallback: 0 });
let scratch = null;

export function startLoad8b(config) {
  const c = G.__cfg || {},
    v = { ...(config?.perfConfig || {}), ...(c.config?.perfConfig || {}), ...(c.perfConfig || {}) }.load8b;
  st.on = !(v === false || v === 'off' || v === 0);
  st.active = st.on ? ['pack'] : [];
  st.packed = st.fallback = 0;
  scratch = null;
  return (G.__load8b = st);
}
export const onlyLoad8b = (k, v) => {
  const one = (o) => !!o && typeof o === 'object' && Object.keys(o).length === 1 && 'load8b' in o;
  return k === 'perfConfig'
    ? one(v)
    : k === 'config'
      ? !!v && typeof v === 'object' && Object.keys(v).length === 1 && one(v.perfConfig)
      : false;
};
const no = () => {
  st.fallback++;
  return false;
};
const odd = (a, b, c, d, e, f) => !(a && b && c && d && e && f); //

/*                                                                                       */
export function work(len) {
  if (!st.on) return null;
  if (!scratch || scratch.length < len) scratch = new Float32Array(len);
  return scratch.length === len ? scratch : scratch.subarray(0, len);
}
export function done() {
  scratch = null;
}

/*                      */
export function box(P, n, B, off) {
  if (!st.on || !(P instanceof Float32Array) || off + n * 3 > P.length) return null;
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (let i = off, e = off + n * 3; i < e; i += 3) {
    const x = P[i],
      y = P[i + 1],
      z = P[i + 2];
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  if (odd(x0, y0, z0, x1, y1, z1)) return null;
  B[0] = x0;
  B[1] = y0;
  B[2] = z0;
  B[3] = x1;
  B[4] = y1;
  B[5] = z1;
  return B;
}

/*                                                    */
export function weld(R0, n, data, probes, pt, reps) {
  if (!st.on || !(R0 instanceof Float32Array) || R0.length < n * 3) return false;
  for (let i = 0; i < n * 3; i++) if (R0[i] !== R0[i]) return no();
  const K = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) K[i] = R0[i] + 0; //
  const U = new Uint32Array(K.buffer);
  let size = 16;
  while (size < n * 2) size <<= 1;
  const mask = size - 1,
    head = new Int32Array(size).fill(-1),
    next = new Int32Array(n).fill(-1),
    tail = new Int32Array(n);
  const [p0, p1, p2] = probes;
  const same = (f, i, j) => {
    const a = (f * n + i) * 3,
      b = (f * n + j) * 3;
    return data[a] === data[b] && data[a + 1] === data[b + 1] && data[a + 2] === data[b + 2];
  };
  for (let i = 0; i < n; i++) {
    const o = i * 3,
      x = U[o],
      y = U[o + 1],
      z = U[o + 2];
    let h = Math.imul(x ^ Math.imul(y, 0x9e3779b1) ^ Math.imul(z, 0x85ebca6b), 0xc2b2ae35);
    h = (h ^ (h >>> 15)) & mask;
    let first = -1;
    for (;;) {
      const c = head[h];
      if (c < 0) break;
      const q = reps[c] * 3;
      if (U[q] === x && U[q + 1] === y && U[q + 2] === z) {
        first = c;
        break;
      }
      h = (h + 1) & mask;
    }
    let hit = -1;
    for (let c = first; c >= 0; c = next[c]) {
      const j = reps[c];
      if (same(p0, i, j) && same(p1, i, j) && same(p2, i, j)) {
        hit = c;
        break;
      }
    }
    if (hit < 0) {
      hit = reps.length;
      reps.push(i);
      if (first < 0) head[h] = tail[hit] = hit;
      else {
        next[tail[first]] = hit;
        tail[first] = hit;
      }
    }
    pt[i] = hit;
  }
  return true;
}

/*                                                                                                                         */
export function range(data, R0, rp, n, frames, lo, hi) {
  if (!st.on || frames < 1 || !rp.length) return false;
  const N = n * 3,
    L = data.slice(0, N),
    H = data.slice(0, N);
  let f = 1;
  for (; f + 3 < frames; f += 4) {
    const o = f * N,
      o1 = o + N,
      o2 = o1 + N,
      o3 = o2 + N;
    for (let i = 0; i < N; i++) {
      const a = data[o + i],
        b = data[o1 + i],
        c = data[o2 + i],
        d = data[o3 + i];
      L[i] = Math.min(L[i], Math.min(Math.min(a, b), Math.min(c, d)));
      H[i] = Math.max(H[i], Math.max(Math.max(a, b), Math.max(c, d)));
    }
  }
  for (; f < frames; f++) {
    const o = f * N;
    for (let i = 0; i < N; i++) {
      const a = data[o + i];
      L[i] = Math.min(L[i], a);
      H[i] = Math.max(H[i], a);
    }
  }
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (let c = 0; c < rp.length; c++) {
    const i = rp[c],
      rx = R0[i],
      ry = R0[i + 1],
      rz = R0[i + 2];
    x0 = Math.min(x0, L[i] - rx);
    x1 = Math.max(x1, H[i] - rx);
    y0 = Math.min(y0, L[i + 1] - ry);
    y1 = Math.max(y1, H[i + 1] - ry);
    z0 = Math.min(z0, L[i + 2] - rz);
    z1 = Math.max(z1, H[i + 2] - rz);
  }
  if (odd(x0, y0, z0, x1, y1, z1)) return no();
  lo[0] = x0;
  lo[1] = y0;
  lo[2] = z0;
  hi[0] = x1;
  hi[1] = y1;
  hi[2] = z1;
  st.packed++;
  return true;
}
