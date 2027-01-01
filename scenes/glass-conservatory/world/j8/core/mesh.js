export const CH = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 };

export function strides(g) {
  const n = g.position.length / 3,
    o = {};
  for (const c in g) {
    const A = g[c];
    if (c === 'index' || !ArrayBuffer.isView(A) || !n) continue;
    const s = CH[c] || A.length / n;
    if (Number.isInteger(s) && s > 0 && A.length === n * s) o[c] = s;
  }
  return o;
}

export function pick(g, T) {
  const I = g.index,
    nv = g.position.length / 3,
    to = new Int32Array(nv).fill(-1),
    J = new Uint32Array(T.length * 3),
    from = [];
  let w = 0;
  for (let q = 0; q < T.length; q++)
    for (let k = 0; k < 3; k++) {
      const v = I[T[q] + k];
      let m = to[v];
      if (m < 0) {
        m = to[v] = from.length;
        from.push(v);
      }
      J[w++] = m;
    }
  const o = { index: J },
    S = strides(g),
    n = from.length;
  for (const c in S) {
    const s = S[c],
      A = g[c],
      B = (o[c] = new A.constructor(n * s));
    for (let i = 0; i < n; i++) {
      const v = from[i] * s,
        d = i * s;
      for (let k = 0; k < s; k++) B[d + k] = A[v + k];
    }
  }
  return { geometry: o, map: Uint32Array.from(from) };
}

export function join(list) {
  if (list.length === 1) return list[0];
  let nv = 0,
    ni = 0;
  for (const g of list) {
    nv += g.position.length / 3;
    ni += g.index.length;
  }
  const o = { index: new Uint32Array(ni) };
  for (const c in CH) if (list.some((g) => g[c])) o[c] = new Float32Array(nv * CH[c]);
  let v = 0,
    i = 0;
  for (const g of list) {
    for (const c in CH) if (o[c] && g[c]) o[c].set(g[c], v * CH[c]);
    for (let k = 0; k < g.index.length; k++) o.index[i + k] = g.index[k] + v;
    v += g.position.length / 3;
    i += g.index.length;
  }
  return o;
}

export function xform(g, M, o = 0) {
  const P = g.position,
    N = g.normal,
    Q = new Float32Array(P.length),
    R = N && new Float32Array(N.length);
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i],
      y = P[i + 1],
      z = P[i + 2];
    Q[i] = M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 3];
    Q[i + 1] = M[o + 4] * x + M[o + 5] * y + M[o + 6] * z + M[o + 7];
    Q[i + 2] = M[o + 8] * x + M[o + 9] * y + M[o + 10] * z + M[o + 11];
    if (N) {
      const a = N[i],
        b = N[i + 1],
        c = N[i + 2],
        u = M[o] * a + M[o + 1] * b + M[o + 2] * c,
        v = M[o + 4] * a + M[o + 5] * b + M[o + 6] * c,
        w = M[o + 8] * a + M[o + 9] * b + M[o + 10] * c,
        l = Math.hypot(u, v, w) || 1;
      R[i] = u / l;
      R[i + 1] = v / l;
      R[i + 2] = w / l;
    }
  }
  return { ...g, position: Q, ...(R ? { normal: R } : {}) };
}

export function boxOf(P, I, t0 = 0, t1 = I ? I.length : P.length / 3, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]) {
  for (let t = t0; t < t1; t++) {
    const o = (I ? I[t] : t) * 3;
    for (let k = 0; k < 3; k++) {
      const q = P[o + k];
      if (q < b[k]) b[k] = q;
      if (q > b[k + 3]) b[k + 3] = q;
    }
  }
  return b;
}

export function nearest(P, n = P.length / 3) {
  if (!n) return () => -1;
  const b = boxOf(P, null, 0, n),
    ext = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2], 1e-3);
  const cell = Math.max(ext / 48, (ext / Math.cbrt(n)) * 1.2, 1e-3),
    inv = 1 / cell;
  const dim = [0, 1, 2].map((k) => Math.floor((b[k + 3] - b[k]) * inv) + 1),
    [nx, ny, nz] = dim,
    nc = nx * ny * nz;
  const at = (v, k) => {
    const i = Math.floor((v - b[k]) * inv);
    return i < 0 ? 0 : i >= dim[k] ? dim[k] - 1 : i;
  };
  const start = new Int32Array(nc + 1),
    id = new Int32Array(n),
    cid = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const c = (cid[i] = (at(P[i * 3], 0) * ny + at(P[i * 3 + 1], 1)) * nz + at(P[i * 3 + 2], 2));
    start[c + 1]++;
  }
  for (let c = 0; c < nc; c++) start[c + 1] += start[c];
  const fill = start.slice(0, nc);
  for (let i = 0; i < n; i++) id[fill[cid[i]]++] = i;
  const R = Math.max(nx, ny, nz);
  return (x, y, z) => {
    const cx = at(x, 0),
      cy = at(y, 1),
      cz = at(z, 2);
    const ox = Math.max(b[0] - x, x - b[3], 0),
      oy = Math.max(b[1] - y, y - b[4], 0),
      oz = Math.max(b[2] - z, z - b[5], 0),
      out = Math.hypot(ox, oy, oz);
    let best = -1,
      bd = Infinity;
    for (let r = 0; r <= R; r++) {
      const x0 = Math.max(0, cx - r),
        x1 = Math.min(nx - 1, cx + r),
        y0 = Math.max(0, cy - r),
        y1 = Math.min(ny - 1, cy + r),
        z0 = Math.max(0, cz - r),
        z1 = Math.min(nz - 1, cz + r);
      for (let i = x0; i <= x1; i++) {
        const ei = i === cx - r || i === cx + r;
        for (let j = y0; j <= y1; j++) {
          const ej = ei || j === cy - r || j === cy + r,
            row = (i * ny + j) * nz;
          for (let k = z0; k <= z1; k++) {
            if (!ej && k !== cz - r && k !== cz + r) {
              if (cz + r > k) k = cz + r - 1;
              continue;
            }
            for (let q = start[row + k], e = start[row + k + 1]; q < e; q++) {
              const v = id[q] * 3,
                dx = P[v] - x,
                dy = P[v + 1] - y,
                dz = P[v + 2] - z,
                d = dx * dx + dy * dy + dz * dz;
              if (d < bd) {
                bd = d;
                best = v / 3;
              }
            }
          }
        }
      }
      const reach = r * cell + out;
      if (best >= 0 && bd <= reach * reach) break;
      if (x0 === 0 && y0 === 0 && z0 === 0 && x1 === nx - 1 && y1 === ny - 1 && z1 === nz - 1) break;
    }
    return best;
  };
}

export function moves(W) {
  if (!W) return false;
  for (let i = 0; i < W.length; i += 4) if (W[i] > 0 || W[i + 2] > 0 || W[i + 1] >= 2) return true;
  return false;
}
