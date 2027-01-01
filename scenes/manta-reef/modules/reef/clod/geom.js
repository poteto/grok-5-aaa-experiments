export const INF = 3.4e38;

export function hash01(i) {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function readMesh(mesh) {
  const P = mesh.positions,
    st = mesh.stride || 3,
    off = mesh.offset || 0;
  const nv = mesh.nv ?? Math.floor(P.length / st);
  const I = mesh.indices || Uint32Array.from({ length: nv }, (_, i) => i);
  const X = new Float32Array(nv * 3);
  for (let i = 0, p = off; i < nv; i++, p += st) {
    X[i * 3] = P[p];
    X[i * 3 + 1] = P[p + 1];
    X[i * 3 + 2] = P[p + 2];
  }
  let N = null;
  if (mesh.normals) {
    const ns = mesh.normalStride || 3,
      no = mesh.normalOffset || 0,
      M = mesh.normals;
    N = new Float32Array(nv * 3);
    for (let i = 0, p = no; i < nv; i++, p += ns) {
      N[i * 3] = M[p];
      N[i * 3 + 1] = M[p + 1];
      N[i * 3 + 2] = M[p + 2];
    }
  }
  const na = mesh.attrs ? mesh.attrCount || Math.floor(mesh.attrs.length / Math.max(nv, 1)) : 0;
  const aw = new Float32Array(na);
  for (let k = 0; k < na; k++) aw[k] = mesh.attrWeights ? (mesh.attrWeights[k] ?? 1) : 1;
  let sep = mesh.separate || null;
  if (typeof sep === 'function') {
    const f = sep;
    sep = new Int32Array(nv);
    for (let i = 0; i < nv; i++) sep[i] = f(i);
  }
  const nk = mesh.coords ? mesh.coordCount || Math.floor(mesh.coords.length / Math.max(nv, 1)) : 0;
  return {
    X,
    N,
    A: na ? mesh.attrs : null,
    na,
    aw,
    K: nk ? mesh.coords : null,
    nk,
    I,
    nv,
    nt: (I.length / 3) | 0,
    sep,
  };
}

export function weld(X, I, nv, sep = null, tol = -1) {
  if (tol < 0) {
    let big = 0;
    for (let e = 0; e < I.length; e += 97) {
      const p = I[e] * 3;
      big = Math.max(big, Math.abs(X[p]), Math.abs(X[p + 1]), Math.abs(X[p + 2]));
    }
    tol = Math.max(big * 4e-7, 1e-9);
  }
  let cap = 1024;
  while (cap < Math.min(nv, I.length) * 2) cap *= 2;
  const tab = new Int32Array(cap).fill(-1),
    mask = cap - 1,
    id = new Int32Array(nv).fill(-1),
    src = new Int32Array(Math.min(nv, I.length));
  const inv = 1 / (tol * 4);
  let n = 0;
  for (let e = 0; e < I.length; e++) {
    const v = I[e];
    if (id[v] >= 0) continue;
    const x = X[v * 3],
      y = X[v * 3 + 1],
      z = X[v * 3 + 2],
      s = sep ? sep[v] | 0 : 0;
    const a = Math.round(x * inv) | 0,
      b = Math.round(y * inv) | 0,
      c = Math.round(z * inv) | 0;
    let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791) ^ Math.imul(s, 2654435761);
    h = (Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 3) & mask;
    for (;;) {
      const q = tab[h];
      if (q < 0) {
        tab[h] = n;
        src[n] = v;
        id[v] = n++;
        break;
      }
      const w = src[q];
      if (
        (!sep || (sep[w] | 0) === s) &&
        Math.abs(X[w * 3] - x) <= tol * 4 &&
        Math.abs(X[w * 3 + 1] - y) <= tol * 4 &&
        Math.abs(X[w * 3 + 2] - z) <= tol * 4
      ) {
        id[v] = q;
        break;
      }
      h = (h + 1) & mask;
    }
  }
  return { id, src: src.subarray(0, n), count: n };
}

const PT = { n: 0 };
function partScratch(n) {
  if (n > PT.n) {
    PT.n = n = Math.max(n, PT.n * 2, 1024);
    PT.A = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
    PT.tmp = new Uint32Array(n);
  }
  return PT;
}
function partSelect(order, A, lo, hi, k) {
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1,
      a = A[order[lo]],
      b = A[order[mid]],
      c = A[order[hi - 1]];
    const pv = Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
    let i = lo,
      j = hi - 1;
    while (i <= j) {
      while (A[order[i]] < pv) i++;
      while (A[order[j]] > pv) j--;
      if (i <= j) {
        const t = order[i];
        order[i] = order[j];
        order[j] = t;
        i++;
        j--;
      }
    }
    if (k <= j) hi = j + 1;
    else if (k >= i) lo = i;
    else return;
  }
}

function rankSort(order, R, tmp, lo, hi) {
  if (hi - lo <= 16) {
    for (let i = lo + 1; i < hi; i++) {
      const v = order[i],
        r = R[v];
      let j = i - 1;
      while (j >= lo && R[order[j]] > r) {
        order[j + 1] = order[j];
        j--;
      }
      order[j + 1] = v;
    }
    return;
  }
  const mid = (lo + hi) >> 1;
  rankSort(order, R, tmp, lo, mid);
  rankSort(order, R, tmp, mid, hi);
  if (R[order[mid - 1]] <= R[order[mid]]) return;
  for (let i = lo; i < mid; i++) tmp[i] = order[i];
  let i = lo,
    j = mid,
    k = lo;
  while (i < mid && j < hi) {
    if (R[order[j]] < R[tmp[i]]) order[k++] = order[j++];
    else order[k++] = tmp[i++];
  }
  while (i < mid) order[k++] = tmp[i++];
}

function keySort(order, A, tmp, lo, hi) {
  if (hi - lo <= 12) {
    for (let i = lo + 1; i < hi; i++) {
      const v = order[i],
        r = A[v];
      let j = i - 1;
      while (j >= lo) {
        const u = order[j],
          s = A[u];
        if (s > r || (s === r && u > v)) {
          order[j + 1] = u;
          j--;
        } else break;
      }
      order[j + 1] = v;
    }
    return;
  }
  const mid = (lo + hi) >> 1;
  keySort(order, A, tmp, lo, mid);
  keySort(order, A, tmp, mid, hi);
  for (let i = lo; i < mid; i++) tmp[i] = order[i];
  let i = lo,
    j = mid,
    k = lo;
  while (i < mid && j < hi) {
    const u = tmp[i],
      v = order[j],
      s = A[u],
      r = A[v];
    if (r < s || (r === s && v < u)) {
      order[k++] = v;
      j++;
    } else {
      order[k++] = u;
      i++;
    }
  }
  while (i < mid) order[k++] = tmp[i++];
}
export function partition(C, n, max, W = null, tilt = 0) {
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = i;
  const cuts = [0];
  if (!n) return { order, cuts };
  {
    let tot = n;
    if (W) {
      tot = 0;
      for (let i = 0; i < n; i++) tot += W[i];
    }
    if (tot <= max || n <= 1) {
      cuts.push(n);
      return { order, cuts };
    }
  }
  const pt = partScratch(n),
    AX = pt.A[0],
    AY = pt.A[1],
    AZ = pt.A[2];
  if (tilt) {
    const ca = Math.cos(tilt),
      sa = Math.sin(tilt),
      cb = Math.cos(tilt * 0.7),
      sb = Math.sin(tilt * 0.7);
    for (let i = 0, q = 0; i < n; i++, q += 3) {
      const x = C[q] * ca - C[q + 2] * sa,
        z = C[q] * sa + C[q + 2] * ca,
        y = C[q + 1];
      AX[i] = x;
      AY[i] = y * cb - z * sb;
      AZ[i] = y * sb + z * cb;
    }
  } else
    for (let i = 0, q = 0; i < n; i++, q += 3) {
      AX[i] = C[q];
      AY[i] = C[q + 1];
      AZ[i] = C[q + 2];
    }
  let ranks = null,
    plain = false;
  if (W) {
    for (let i = 0; i < n; i++)
      if (AX[i] !== AX[i] || AY[i] !== AY[i] || AZ[i] !== AZ[i]) {
        plain = true;
        break;
      }
    if (!plain) ranks = [null, null, null];
  }
  const rec = (lo, hi) => {
    const cnt = hi - lo;
    let tot = cnt;
    if (W) {
      tot = 0;
      for (let i = lo; i < hi; i++) tot += W[order[i]];
    }
    if (tot <= max || cnt <= 1) {
      cuts.push(hi);
      return;
    }
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity;
    for (let i = lo; i < hi; i++) {
      const p = order[i],
        x = AX[p],
        y = AY[p],
        z = AZ[p];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    const dx = x1 - x0,
      dy = y1 - y0,
      dz = z1 - z0,
      ax = dx >= dy && dx >= dz ? 0 : dy >= dz ? 1 : 2,
      A = pt.A[ax];
    const parts = Math.ceil(tot / max),
      share = Math.ceil(parts / 2) / parts;
    let left = Math.round(cnt * share);
    if (W) {
      if (plain) {
        const sub = Array.from(order.subarray(lo, hi)).sort((p, q) => A[p] - A[q] || p - q);
        order.set(sub, lo);
      } else if (n > 64) {
        let R = ranks[ax];
        if (!R) {
          R = ranks[ax] = new Int32Array(n);
          const t = new Uint32Array(n);
          for (let i = 0; i < n; i++) t[i] = i;
          keySort(t, A, pt.tmp, 0, n);
          for (let i = 0; i < n; i++) R[t[i]] = i;
        }
        rankSort(order, R, pt.tmp, lo, hi);
      } else keySort(order, A, pt.tmp, lo, hi);
      let s = 0;
      left = 0;
      const want = tot * share;
      while (left < cnt - 1 && (left === 0 || s + W[order[lo + left]] * 0.5 < want)) s += W[order[lo + left++]];
    } else partSelect(order, A, lo, hi, lo + left);
    left = Math.max(1, Math.min(cnt - 1, left));
    rec(lo, lo + left);
    rec(lo + left, hi);
  };
  rec(0, n);
  return { order, cuts };
}

export function sphereOf(X, I, from = 0, to = I.length) {
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (let i = from; i < to; i++) {
    const p = I[i] * 3,
      x = X[p],
      y = X[p + 1],
      z = X[p + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  if (from >= to) return [0, 0, 0, 0];
  const cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2,
    cz = (z0 + z1) / 2;
  let r = 0;
  for (let i = from; i < to; i++) {
    const p = I[i] * 3,
      dx = X[p] - cx,
      dy = X[p + 1] - cy,
      dz = X[p + 2] - cz,
      d = dx * dx + dy * dy + dz * dz;
    if (d > r) r = d;
  }
  return [cx, cy, cz, Math.sqrt(r)];
}

export function enclose(list) {
  if (list.length === 1) return list[0].slice(0, 4);
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (const s of list) {
    x0 = Math.min(x0, s[0] - s[3]);
    y0 = Math.min(y0, s[1] - s[3]);
    z0 = Math.min(z0, s[2] - s[3]);
    x1 = Math.max(x1, s[0] + s[3]);
    y1 = Math.max(y1, s[1] + s[3]);
    z1 = Math.max(z1, s[2] + s[3]);
  }
  const cx = Math.fround((x0 + x1) / 2),
    cy = Math.fround((y0 + y1) / 2),
    cz = Math.fround((z0 + z1) / 2);
  let r = 0;
  for (const s of list) r = Math.max(r, Math.hypot(s[0] - cx, s[1] - cy, s[2] - cz) + s[3]);
  r = r * 1.0001 + (Math.abs(cx) + Math.abs(cy) + Math.abs(cz)) * 1e-6 + 1e-12;
  return [cx, cy, cz, Math.fround(r)];
}

export const BARY = new Float64Array(2);
export function closest(X, a, b, c, px, py, pz) {
  const ax = X[a],
    ay = X[a + 1],
    az = X[a + 2];
  const abx = X[b] - ax,
    aby = X[b + 1] - ay,
    abz = X[b + 2] - az,
    acx = X[c] - ax,
    acy = X[c + 1] - ay,
    acz = X[c + 2] - az;
  const apx = px - ax,
    apy = py - ay,
    apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz,
    d2 = acx * apx + acy * apy + acz * apz;
  let u = 0,
    v = 0;
  if (d1 > 0 || d2 > 0) {
    const bpx = apx - abx,
      bpy = apy - aby,
      bpz = apz - abz,
      d3 = abx * bpx + aby * bpy + abz * bpz,
      d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) u = 1;
    else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) u = d1 / (d1 - d3);
      else {
        const cpx = apx - acx,
          cpy = apy - acy,
          cpz = apz - acz,
          d5 = abx * cpx + aby * cpy + abz * cpz,
          d6 = acx * cpx + acy * cpy + acz * cpz;
        if (d6 >= 0 && d5 <= d6) v = 1;
        else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) v = d2 / (d2 - d6);
          else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
              v = (d4 - d3) / (d4 - d3 + (d5 - d6));
              u = 1 - v;
            } else {
              const den = 1 / (va + vb + vc);
              if (den === den && den !== Infinity) {
                u = vb * den;
                v = vc * den;
              }
            }
          }
        }
      }
    }
  }
  BARY[0] = u;
  BARY[1] = v;
  const qx = apx - abx * u - acx * v,
    qy = apy - aby * u - acy * v,
    qz = apz - abz * u - acz * v;
  return qx * qx + qy * qy + qz * qz;
}

export function surfaceTree(X, I) {
  const n = (I.length / 3) | 0,
    C = new Float64Array(n * 3);
  for (let t = 0; t < n; t++) {
    const a = I[t * 3] * 3,
      b = I[t * 3 + 1] * 3,
      c = I[t * 3 + 2] * 3;
    for (let k = 0; k < 3; k++) C[t * 3 + k] = (X[a + k] + X[b + k] + X[c + k]) / 3;
  }
  const { order, cuts } = partition(C, n, 6);
  const nl = cuts.length - 1,
    cap = Math.max(1, nl * 2);
  const B = new Float64Array(cap * 6),
    N = new Int32Array(cap * 4);
  let nn = 0;
  const rec = (l0, l1) => {
    const id = nn++,
      o = id * 6;
    if (l1 - l0 <= 1) {
      const lo = cuts[l0] || 0,
        hi = cuts[l0 + 1] || 0;
      B[o] = B[o + 1] = B[o + 2] = Infinity;
      B[o + 3] = B[o + 4] = B[o + 5] = -Infinity;
      for (let i = lo; i < hi; i++)
        for (let k = 0; k < 3; k++) {
          const p = I[order[i] * 3 + k] * 3;
          for (let c = 0; c < 3; c++) {
            const v = X[p + c];
            if (v < B[o + c]) B[o + c] = v;
            if (v > B[o + 3 + c]) B[o + 3 + c] = v;
          }
        }
      N[id * 4] = lo;
      N[id * 4 + 1] = hi;
      N[id * 4 + 2] = -1;
      return id;
    }
    const m = (l0 + l1) >> 1,
      a = rec(l0, m),
      b = rec(m, l1);
    for (let c = 0; c < 3; c++) {
      B[o + c] = Math.min(B[a * 6 + c], B[b * 6 + c]);
      B[o + 3 + c] = Math.max(B[a * 6 + 3 + c], B[b * 6 + 3 + c]);
    }
    N[id * 4 + 2] = a;
    N[id * 4 + 3] = b;
    return id;
  };
  rec(0, Math.max(nl, 1));
  const stack = new Int32Array(128);
  const bd = (id, x, y, z) => {
    const o = id * 6;
    let dx = B[o] - x;
    if (dx < 0) {
      dx = x - B[o + 3];
      if (dx < 0) dx = 0;
    }
    let dy = B[o + 1] - y;
    if (dy < 0) {
      dy = y - B[o + 4];
      if (dy < 0) dy = 0;
    }
    let dz = B[o + 2] - z;
    if (dz < 0) {
      dz = z - B[o + 5];
      if (dz < 0) dz = 0;
    }
    return dx * dx + dy * dy + dz * dz;
  };
  const T = {
    tri: -1,
    u: 0,
    v: 0,
    query(x, y, z, lim = Infinity) {
      let best = lim * lim;
      T.tri = -1;
      if (!n) return lim;
      let sp = 0;
      stack[sp++] = 0;
      while (sp) {
        const id = stack[--sp];
        if (bd(id, x, y, z) >= best) continue;
        const a = N[id * 4 + 2];
        if (a < 0) {
          for (let i = N[id * 4]; i < N[id * 4 + 1]; i++) {
            const t = order[i] * 3,
              d = closest(X, I[t] * 3, I[t + 1] * 3, I[t + 2] * 3, x, y, z);
            if (d < best) {
              best = d;
              T.tri = order[i];
              T.u = BARY[0];
              T.v = BARY[1];
            }
          }
          continue;
        }
        const b = N[id * 4 + 3],
          da = bd(a, x, y, z),
          db = bd(b, x, y, z);
        if (da < db) {
          if (db < best) stack[sp++] = b;
          if (da < best) stack[sp++] = a;
        } else {
          if (da < best) stack[sp++] = a;
          if (db < best) stack[sp++] = b;
        }
      }
      return Math.sqrt(best);
    },
  };
  return T;
}

export function triArea(X, a, b, c) {
  a *= 3;
  b *= 3;
  c *= 3;
  const ux = X[b] - X[a],
    uy = X[b + 1] - X[a + 1],
    uz = X[b + 2] - X[a + 2],
    vx = X[c] - X[a],
    vy = X[c + 1] - X[a + 1],
    vz = X[c + 2] - X[a + 2];
  const nx = uy * vz - uz * vy,
    ny = uz * vx - ux * vz,
    nz = ux * vy - uy * vx;
  return 0.5 * Math.sqrt(nx * nx + ny * ny + nz * nz);
}

let PS = new Float64Array(1024);
export function percentile(arr, n, p) {
  if (!n) return 0;
  const k = Math.min(n - 1, Math.floor(n * p));
  if (n > PS.length) PS = new Float64Array(n * 2);
  const s = PS;
  let odd = !(k >= 0) || n > arr.length;
  for (let i = 0; i < n; i++) {
    const v = arr[i];
    if (v !== v || (v === 0 && 1 / v < 0)) {
      odd = true;
      break;
    }
    s[i] = v;
  }
  if (odd) return Float64Array.from(arr.subarray ? arr.subarray(0, n) : arr.slice(0, n)).sort()[k];
  return select(s, n, k);
}

export function percentileIn(arr, n, p) {
  if (!n) return 0;
  const k = Math.min(n - 1, Math.floor(n * p));
  if (!(k >= 0)) return percentile(arr, n, p);
  for (let i = 0; i < n; i++) {
    const v = arr[i];
    if (v !== v) return percentile(arr, n, p);
  }
  return select(arr, n, k);
}
function select(s, n, k) {
  let lo = 0,
    hi = n - 1;
  while (hi - lo > 8) {
    const a = s[lo],
      b = s[(lo + hi) >> 1],
      c = s[hi],
      pv = a < b ? (b < c ? b : a < c ? c : a) : a < c ? a : b < c ? c : b;
    let i = lo,
      j = hi;
    while (i <= j) {
      while (s[i] < pv) i++;
      while (s[j] > pv) j--;
      if (i <= j) {
        const t = s[i];
        s[i] = s[j];
        s[j] = t;
        i++;
        j--;
      }
    }
    if (k <= j) hi = j;
    else if (k >= i) lo = i;
    else return s[k];
  }
  for (let i = lo + 1; i <= hi; i++) {
    const v = s[i];
    let j = i - 1;
    while (j >= lo && s[j] > v) {
      s[j + 1] = s[j];
      j--;
    }
    s[j + 1] = v;
  }
  return s[k];
}
