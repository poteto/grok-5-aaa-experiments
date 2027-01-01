//
import { weld } from './lod_cluster.js';

export const list = (x) => (x == null || x === false ? [] : Array.isArray(x) ? x : [x]);
export const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x) && !ArrayBuffer.isView(x);
export const f32 = (a) =>
  !a
    ? null
    : a instanceof Float32Array
      ? a
      : a.length && typeof a[0] === 'object'
        ? Float32Array.from(Array.from(a).flat(2))
        : Float32Array.from(a);
export const u32 = (a) =>
  !a
    ? null
    : a instanceof Uint32Array
      ? a
      : a.length && typeof a[0] === 'object'
        ? Uint32Array.from(Array.from(a).flat(2))
        : Uint32Array.from(a);

export function pick(a, s, map, T) {
  if (!a) return null;
  const o = new (T || (ArrayBuffer.isView(a) ? a.constructor : Float32Array))(map.length * s);
  for (let i = 0; i < map.length; i++) {
    const v = map[i] * s;
    for (let k = 0; k < s; k++) o[i * s + k] = a[v + k];
  }
  return o;
}

/** Compact copy of triangles `idx`. Keeps the original vertex order, so indices line up with a piece's own. */
export function compact(idx, n, ordered = true) {
  const remap = new Int32Array(n).fill(-1);
  let m = 0;
  if (ordered) {
    for (let i = 0; i < idx.length; i++) remap[idx[i]] = 0;
    for (let i = 0; i < n; i++) if (remap[i] === 0) remap[i] = m++;
  } else for (let i = 0; i < idx.length; i++) if (remap[idx[i]] < 0) remap[idx[i]] = m++;
  const map = new Uint32Array(m);
  for (let i = 0; i < n; i++) if (remap[i] >= 0) map[remap[i]] = i;
  const I = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) I[i] = remap[idx[i]];
  return { map, indices: I, n: m };
}

export function box(P) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const v = P[i + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  if (lo[0] > hi[0]) return { min: [0, 0, 0], max: [0, 0, 0], sphere: [0, 0, 0, 0] };
  return {
    min: lo,
    max: hi,
    sphere: [
      (lo[0] + hi[0]) / 2,
      (lo[1] + hi[1]) / 2,
      (lo[2] + hi[2]) / 2,
      Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2,
    ],
  };
}

export function meanEdge(P, I) {
  const st = Math.max(1, Math.floor(I.length / 3 / 2000)) * 3;
  let s = 0,
    c = 0;
  for (let t = 0; t < I.length; t += st) {
    const a = I[t] * 3,
      b = I[t + 1] * 3;
    s += Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]);
    c++;
  }
  return c ? s / c : 0.01;
}

/*                                                                   */
export function groups(P, N, n, tol, cosT = 0.64) {
  const group = new Int32Array(n),
    next = new Int32Array(n).fill(-1),
    reps = new Int32Array(n),
    inv = 1 / tol;
  let nG = 0,
    cap = 1024;
  while (cap < n * 2) cap *= 2;
  const head = new Int32Array(cap).fill(-1),
    mask = cap - 1;
  for (let i = 0; i < n; i++) {
    const x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2];
    const key =
      Math.imul(Math.round(x * inv), 73856093) ^
      Math.imul(Math.round(y * inv), 19349663) ^
      Math.imul(Math.round(z * inv), 83492791);
    let g = -1;
    const slot = (Math.imul(key ^ (key >>> 15), 0x2c1b3c6d) >>> 7) & mask,
      h = head[slot];
    for (let r = h; r >= 0; r = next[r]) {
      const j = reps[r];
      if (Math.abs(P[j * 3] - x) > tol || Math.abs(P[j * 3 + 1] - y) > tol || Math.abs(P[j * 3 + 2] - z) > tol)
        continue;
      if (N && N[j * 3] * N[i * 3] + N[j * 3 + 1] * N[i * 3 + 1] + N[j * 3 + 2] * N[i * 3 + 2] < cosT) continue;
      g = r;
      break;
    }
    if (g < 0) {
      g = nG++;
      reps[g] = i;
      next[g] = h;
      head[slot] = g;
    }
    group[i] = g;
  }
  return { group, nG };
}

/*                                                               */
export function groupNormals(P, I, group, nG) {
  const acc = new Float32Array(nG * 3);
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      wx = P[c] - P[a],
      wy = P[c + 1] - P[a + 1],
      wz = P[c + 2] - P[a + 2];
    let nx = uy * wz - uz * wy,
      ny = uz * wx - ux * wz,
      nz = ux * wy - uy * wx;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (l <= 1e-14) continue;
    nx /= l;
    ny /= l;
    nz /= l;
    for (let k = 0; k < 3; k++) {
      const v = I[t + k],
        o = v * 3,
        p = I[t + ((k + 1) % 3)] * 3,
        q = I[t + ((k + 2) % 3)] * 3;
      const ax = P[p] - P[o],
        ay = P[p + 1] - P[o + 1],
        az = P[p + 2] - P[o + 2],
        bx = P[q] - P[o],
        by = P[q + 1] - P[o + 1],
        bz = P[q + 2] - P[o + 2];
      const d =
        (ax * bx + ay * by + az * bz) / (Math.sqrt((ax * ax + ay * ay + az * az) * (bx * bx + by * by + bz * bz)) || 1);
      const w = Math.acos(d < -1 ? -1 : d > 1 ? 1 : d),
        g = group[v] * 3;
      acc[g] += nx * w;
      acc[g + 1] += ny * w;
      acc[g + 2] += nz * w;
    }
  }
  for (let i = 0; i < acc.length; i += 3) {
    const l = Math.sqrt(acc[i] * acc[i] + acc[i + 1] * acc[i + 1] + acc[i + 2] * acc[i + 2]);
    if (l > 1e-12) {
      acc[i] /= l;
      acc[i + 1] /= l;
      acc[i + 2] /= l;
    }
  }
  return acc;
}

export function tangents(P, N, UV, I, n) {
  const T = new Float32Array(n * 3),
    B = new Float32Array(n * 3),
    out = new Float32Array(n * 4);
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    const s1 = UV[b * 2] - UV[a * 2],
      t1 = UV[b * 2 + 1] - UV[a * 2 + 1],
      s2 = UV[c * 2] - UV[a * 2],
      t2 = UV[c * 2 + 1] - UV[a * 2 + 1];
    const det = s1 * t2 - s2 * t1;
    if (Math.abs(det) < 1e-14) continue;
    const r = 1 / det;
    for (let k = 0; k < 3; k++) {
      const e1 = P[b * 3 + k] - P[a * 3 + k],
        e2 = P[c * 3 + k] - P[a * 3 + k],
        tv = (e1 * t2 - e2 * t1) * r,
        bv = (e2 * s1 - e1 * s2) * r;
      T[a * 3 + k] += tv;
      T[b * 3 + k] += tv;
      T[c * 3 + k] += tv;
      B[a * 3 + k] += bv;
      B[b * 3 + k] += bv;
      B[c * 3 + k] += bv;
    }
  }
  for (let i = 0; i < n; i++) {
    const o = i * 3,
      nx = N[o],
      ny = N[o + 1],
      nz = N[o + 2];
    let x = T[o],
      y = T[o + 1],
      z = T[o + 2];
    const d = x * nx + y * ny + z * nz;
    x -= nx * d;
    y -= ny * d;
    z -= nz * d;
    const l = Math.sqrt(x * x + y * y + z * z);
    if (l < 1e-12) {
      out[i * 4 + 3] = 1;
      continue;
    }
    x /= l;
    y /= l;
    z /= l;
    const cx = ny * z - nz * y,
      cy = nz * x - nx * z,
      cz = nx * y - ny * x;
    out[i * 4] = x;
    out[i * 4 + 1] = y;
    out[i * 4 + 2] = z;
    out[i * 4 + 3] = cx * B[o] + cy * B[o + 1] + cz * B[o + 2] < 0 ? -1 : 1;
  }
  return out;
}

/*                                                                                                             */
export function border(P, I) {
  const n = P.length / 3,
    W = weld({ positions: P, indices: I, weldTolerance: 2e-5 }),
    id = W.id,
    edges = [];
  const g = openVerts(I, id, W.count, (a, b) => edges.push(a, b)),
    on = new Uint8Array(n);
  for (let i = 0; i < n; i++) on[i] = g[id[i]];
  return { on, edges: Uint32Array.from(edges) };
}

/*                                                                           */
export function carrySkin(tri, bary, n, J, W, K) {
  const jo = new Uint16Array(n * K),
    wo = new Float32Array(n * K),
    ids = new Int32Array(K * 3),
    ws = new Float64Array(K * 3);
  for (let i = 0; i < n; i++) {
    let m = 0;
    {
      //
      const a = tri[i * 3] * K,
        b = tri[i * 3 + 1] * K,
        c = tri[i * 3 + 2] * K,
        j = J[a];
      if (
        K > 1 &&
        J[b] === j &&
        J[c] === j &&
        W[a] > 0.9999 &&
        W[b] > 0.9999 &&
        W[c] > 0.9999 &&
        bary[i * 3] + bary[i * 3 + 1] + bary[i * 3 + 2] > 0
      ) {
        jo[i * K] = j;
        wo[i * K] = 1;
        continue;
      }
    }
    for (let c = 0; c < 3; c++) {
      const bw = bary[i * 3 + c];
      if (!(bw > 0)) continue;
      const s = tri[i * 3 + c] * K;
      for (let q = 0; q < K; q++) {
        const w = W[s + q] * bw;
        if (!(w > 0)) continue;
        const j = J[s + q];
        let f = 0;
        while (f < m && ids[f] !== j) f++;
        if (f === m) {
          ids[m] = j;
          ws[m++] = w;
        } else ws[f] += w;
      }
    }
    let tot = 0;
    for (let q = 0; q < K && q < m; q++) {
      let b = q;
      for (let f = q + 1; f < m; f++) if (ws[f] > ws[b]) b = f;
      const ti = ids[q],
        tw = ws[q];
      ids[q] = ids[b];
      ws[q] = ws[b];
      ids[b] = ti;
      ws[b] = tw;
      jo[i * K + q] = ids[q];
      wo[i * K + q] = ws[q];
      tot += ws[q];
    }
    if (tot > 0) {
      for (let q = 0; q < K; q++) wo[i * K + q] /= tot;
    } else {
      jo[i * K] = J[tri[i * 3] * K];
      wo[i * K] = 1;
    }
  }
  return { J: jo, W: wo };
}

export function carry(tri, bary, n, A, s = 1, nearest = false) {
  const o = new Float32Array(n * s);
  for (let i = 0; i < n; i++) {
    const a = tri[i * 3] * s,
      b = tri[i * 3 + 1] * s,
      c = tri[i * 3 + 2] * s,
      x = bary[i * 3],
      y = bary[i * 3 + 1],
      z = bary[i * 3 + 2];
    if (nearest) {
      const q = x >= y && x >= z ? a : y >= z ? b : c;
      for (let k = 0; k < s; k++) o[i * s + k] = A[q + k];
    } else for (let k = 0; k < s; k++) o[i * s + k] = A[a + k] * x + A[b + k] * y + A[c + k] * z;
  }
  return o;
}

/*                                                                                                        */
export function parentBind(par, n0, n) {
  const tri = new Uint32Array(n * 3),
    bary = new Float32Array(n * 3),
    ids = new Int32Array(6),
    ws = new Float64Array(6);
  for (let i = 0; i < n; i++) {
    if (i < n0) {
      tri[i * 3] = tri[i * 3 + 1] = tri[i * 3 + 2] = i;
      bary[i * 3] = 1;
      continue;
    }
    let m = 0;
    for (let s = 0; s < 2; s++) {
      const p = par[i * 2 + s] * 3;
      for (let k = 0; k < 3; k++) {
        const w = bary[p + k] * 0.5;
        if (!(w > 0)) continue;
        const v = tri[p + k];
        let f = 0;
        while (f < m && ids[f] !== v) f++;
        if (f === m) {
          ids[m] = v;
          ws[m++] = w;
        } else ws[f] += w;
      }
    }
    let tot = 0;
    for (let q = 0; q < 3 && q < m; q++) {
      let b = q;
      for (let f = q + 1; f < m; f++) if (ws[f] > ws[b]) b = f;
      const ti = ids[q],
        tw = ws[q];
      ids[q] = ids[b];
      ws[q] = ws[b];
      ids[b] = ti;
      ws[b] = tw;
      tri[i * 3 + q] = ids[q];
      bary[i * 3 + q] = ws[q];
      tot += ws[q];
    }
    for (let q = m; q < 3; q++) tri[i * 3 + q] = tri[i * 3];
    for (let q = 0; q < 3; q++) bary[i * 3 + q] /= tot || 1;
  }
  return { tri, bary };
}

export function shapeList(s) {
  if (!s) return [];
  if (isObj(s)) return Object.entries(s).map(([k, v]) => (isObj(v) ? { name: k, ...v } : { name: k, positions: v }));
  return list(s).map((q, i) => (q.name == null ? { ...q, name: String(i) } : q));
}
export function denseDelta(s, n, d = s.positions || s.deltas || s.delta || s.del) {
  if (!d) return null;
  const idx = s.indices || s.idx;
  if (idx) {
    const o = new Float32Array(n * 3);
    for (let j = 0; j < idx.length; j++) {
      const v = idx[j];
      if (v < n) for (let q = 0; q < 3; q++) o[v * 3 + q] = d[j * 3 + q];
    }
    return o;
  }
  return d.length === n * 3 ? f32(d) : null;
}
function closest(px, py, pz, P, a, b, c, o) {
  const ax = P[a],
    ay = P[a + 1],
    az = P[a + 2],
    abx = P[b] - ax,
    aby = P[b + 1] - ay,
    abz = P[b + 2] - az,
    acx = P[c] - ax,
    acy = P[c + 1] - ay,
    acz = P[c + 2] - az;
  const apx = px - ax,
    apy = py - ay,
    apz = pz - az;
  let v = 0,
    w = 0;
  const d1 = abx * apx + aby * apy + abz * apz,
    d2 = acx * apx + acy * apy + acz * apz;
  if (!(d1 <= 0 && d2 <= 0)) {
    const bpx = apx - abx,
      bpy = apy - aby,
      bpz = apz - abz,
      d3 = abx * bpx + aby * bpy + abz * bpz,
      d4 = acx * bpx + acy * bpy + acz * bpz;
    const vc = d1 * d4 - d3 * d2;
    if (d3 >= 0 && d4 <= d3) v = 1;
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) v = d1 / (d1 - d3);
    else {
      const cpx = apx - acx,
        cpy = apy - acy,
        cpz = apz - acz,
        d5 = abx * cpx + aby * cpy + abz * cpz,
        d6 = acx * cpx + acy * cpy + acz * cpz;
      const vb = d5 * d2 - d1 * d6;
      if (d6 >= 0 && d5 <= d6) w = 1;
      else if (vb <= 0 && d2 >= 0 && d6 <= 0) w = d2 / (d2 - d6);
      else {
        const va = d3 * d6 - d5 * d4;
        if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
          w = (d4 - d3) / (d4 - d3 + (d5 - d6));
          v = 1 - w;
        } else {
          const den = 1 / (va + vb + vc || 1);
          v = vb * den;
          w = vc * den;
        }
      }
    }
  }
  o[0] = 1 - v - w;
  o[1] = v;
  o[2] = w;
  const x = apx - abx * v - acx * w,
    y = apy - aby * v - acy * w,
    z = apz - abz * v - acz * w;
  return x * x + y * y + z * z;
}
/*                                                                                                                       */
export function locator(P, I) {
  const T0 = Math.floor(I.length / 3);
  const C = new Float32Array(T0 * 3),
    ord = new Int32Array(T0),
    TB = new Float32Array(T0 * 6);
  let T = 0;
  for (let t = 0; t < T0; t++) {
    const a = I[t * 3] * 3,
      b = I[t * 3 + 1] * 3,
      c = I[t * 3 + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    //
    if (!(nx * nx + ny * ny + nz * nz > 1e-10 * (ux * ux + uy * uy + uz * uz) * (vx * vx + vy * vy + vz * vz)))
      continue;
    ord[T++] = t;
    for (let k = 0; k < 3; k++) {
      const x = P[a + k],
        y = P[b + k],
        z = P[c + k];
      TB[t * 6 + k] = Math.min(x, y, z);
      TB[t * 6 + 3 + k] = Math.max(x, y, z);
      C[t * 3 + k] = (x + y + z) / 3;
    }
  }
  if (!T)
    return (x, y, z, out = { tri: -1, b: [1, 0, 0], d: Infinity }) => {
      out.tri = -1;
      out.d = Infinity;
      out.b[0] = 1;
      out.b[1] = out.b[2] = 0;
      for (let t = 0; t < T0; t++) {
        const a = I[t * 3] * 3,
          d = Math.hypot(P[a] - x, P[a + 1] - y, P[a + 2] - z);
        if (d < out.d) {
          out.d = d;
          out.tri = t;
        }
      }
      return out;
    };
  const cap = Math.max(2, T * 2),
    NB = new Float32Array(cap * 6),
    L = new Int32Array(cap),
    R = new Int32Array(cap); //
  let nn = 0;
  const build = (s, e) => {
    const n = nn++,
      o = n * 6;
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity,
      a0 = Infinity,
      b0 = Infinity,
      c0 = Infinity,
      a1 = -Infinity,
      b1 = -Infinity,
      c1 = -Infinity;
    for (let i = s; i < e; i++) {
      const t = ord[i],
        q = t * 6;
      if (TB[q] < x0) x0 = TB[q];
      if (TB[q + 1] < y0) y0 = TB[q + 1];
      if (TB[q + 2] < z0) z0 = TB[q + 2];
      if (TB[q + 3] > x1) x1 = TB[q + 3];
      if (TB[q + 4] > y1) y1 = TB[q + 4];
      if (TB[q + 5] > z1) z1 = TB[q + 5];
      const x = C[t * 3],
        y = C[t * 3 + 1],
        z = C[t * 3 + 2];
      if (x < a0) a0 = x;
      if (x > a1) a1 = x;
      if (y < b0) b0 = y;
      if (y > b1) b1 = y;
      if (z < c0) c0 = z;
      if (z > c1) c1 = z;
    }
    NB[o] = x0;
    NB[o + 1] = y0;
    NB[o + 2] = z0;
    NB[o + 3] = x1;
    NB[o + 4] = y1;
    NB[o + 5] = z1;
    if (e - s <= 6) {
      L[n] = s;
      R[n] = s - e;
      return n;
    }
    const ex = a1 - a0,
      ey = b1 - b0,
      ez = c1 - c0,
      k = ex >= ey && ex >= ez ? 0 : ey >= ez ? 1 : 2,
      mid = k === 0 ? (a0 + a1) / 2 : k === 1 ? (b0 + b1) / 2 : (c0 + c1) / 2;
    let i = s,
      j = e - 1;
    while (i <= j) {
      if (C[ord[i] * 3 + k] < mid) i++;
      else {
        const w = ord[i];
        ord[i] = ord[j];
        ord[j--] = w;
      }
    }
    if (i - s < (e - s) / 8 || e - i < (e - s) / 8) i = (s + e) >> 1;
    L[n] = build(s, i);
    R[n] = build(i, e);
    return n;
  };
  build(0, T);
  //
  const Q = new Float32Array(T * 9),
    QB = new Float32Array(T * 6);
  for (let i = 0; i < T; i++) {
    const t = ord[i];
    for (let c = 0; c < 3; c++) {
      const v = I[t * 3 + c] * 3,
        o = i * 9 + c * 3;
      Q[o] = P[v];
      Q[o + 1] = P[v + 1];
      Q[o + 2] = P[v + 2];
    }
    for (let k = 0; k < 6; k++) QB[i * 6 + k] = TB[t * 6 + k];
  }
  const stack = new Int32Array(256),
    sd = new Float64Array(256),
    bb = new Float64Array(3);
  let last = -1;
  return (x, y, z, out = { tri: -1, b: [1, 0, 0], d: Infinity }) => {
    let best = Infinity,
      bt = -1,
      w0 = 1,
      w1 = 0,
      w2 = 0;
    //
    if (last >= 0) {
      const a = last * 9;
      best = closest(x, y, z, Q, a, a + 3, a + 6, bb);
      if (best < Infinity) {
        bt = last;
        w0 = bb[0];
        w1 = bb[1];
        w2 = bb[2];
      } else best = Infinity;
    }
    let sp = 1;
    stack[0] = 0;
    sd[0] = 0;
    while (sp) {
      sp--;
      if (sd[sp] > best) continue;
      let n = stack[sp];
      for (;;) {
        const r = R[n];
        if (r <= 0) {
          for (let i = L[n], e = i - r; i < e; i++) {
            const q = i * 6;
            const dx = x < QB[q] ? QB[q] - x : x > QB[q + 3] ? x - QB[q + 3] : 0,
              dy = y < QB[q + 1] ? QB[q + 1] - y : y > QB[q + 4] ? y - QB[q + 4] : 0,
              dz = z < QB[q + 2] ? QB[q + 2] - z : z > QB[q + 5] ? z - QB[q + 5] : 0;
            if (dx * dx + dy * dy + dz * dz > best) continue;
            const a = i * 9,
              d = closest(x, y, z, Q, a, a + 3, a + 6, bb);
            if (d < best || (d === best && (bt < 0 || ord[i] < ord[bt]))) {
              best = d;
              bt = i;
              w0 = bb[0];
              w1 = bb[1];
              w2 = bb[2];
            }
          }
          break;
        }
        const l = L[n];
        let o = l * 6;
        let dx = x < NB[o] ? NB[o] - x : x > NB[o + 3] ? x - NB[o + 3] : 0,
          dy = y < NB[o + 1] ? NB[o + 1] - y : y > NB[o + 4] ? y - NB[o + 4] : 0,
          dz = z < NB[o + 2] ? NB[o + 2] - z : z > NB[o + 5] ? z - NB[o + 5] : 0;
        const dl = dx * dx + dy * dy + dz * dz;
        o = r * 6;
        dx = x < NB[o] ? NB[o] - x : x > NB[o + 3] ? x - NB[o + 3] : 0;
        dy = y < NB[o + 1] ? NB[o + 1] - y : y > NB[o + 4] ? y - NB[o + 4] : 0;
        dz = z < NB[o + 2] ? NB[o + 2] - z : z > NB[o + 5] ? z - NB[o + 5] : 0;
        const dr = dx * dx + dy * dy + dz * dz;
        if (dl < dr) {
          if (dl > best) break;
          if (dr <= best) {
            stack[sp] = r;
            sd[sp++] = dr;
          }
          n = l;
        } else {
          if (dr > best) break;
          if (dl <= best) {
            stack[sp] = l;
            sd[sp++] = dl;
          }
          n = r;
        }
      }
    }
    if (bt < 0) {
      out.tri = -1;
      out.d = Infinity;
      out.b[0] = 1;
      out.b[1] = out.b[2] = 0;
      return out;
    }
    last = bt;
    out.tri = ord[bt];
    const ob = out.b;
    ob[0] = w0;
    ob[1] = w1;
    ob[2] = w2;
    out.d = Math.sqrt(best);
    return out;
  };
}

/*                                                                                       */
export function oneWay(A, find, samples = 600, both = true) {
  const T = A.indices.length / 3,
    st = Math.max(1, Math.floor(T / samples)),
    P = A.positions,
    I = A.indices,
    o = { tri: -1, b: [0, 0, 0], d: 0 };
  const ds = new Float64Array(Math.ceil(T / st) * 2);
  let n = 0;
  for (let t = 0; t < T; t += st) {
    const a = I[t * 3] * 3,
      b = I[t * 3 + 1] * 3,
      c = I[t * 3 + 2] * 3;
    ds[n++] = find(
      (P[a] + P[b] + P[c]) / 3,
      (P[a + 1] + P[b + 1] + P[c + 1]) / 3,
      (P[a + 2] + P[b + 2] + P[c + 2]) / 3,
      o,
    ).d;
    if (both) ds[n++] = find(P[a], P[a + 1], P[a + 2], o).d;
  }
  if (!n) return 0;
  const s = ds.subarray(0, n).sort();
  return s[Math.min(n - 1, Math.floor(n * 0.95))];
}
/*                                        */
export function measureError(a, b, samples = 600, fa, fb) {
  if (!a.indices.length || !b.indices.length) return Infinity;
  return Math.max(
    oneWay(a, fb || locator(b.positions, b.indices), samples),
    oneWay(b, fa || locator(a.positions, a.indices), samples),
  );
}

/*                                                            */
export function openVerts(I, id, nw, each) {
  const start = new Int32Array(nw + 1),
    to = new Int32Array(I.length),
    from = new Int32Array(I.length);
  for (let t = 0; t + 2 < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = id[I[t + k]],
        b = id[I[t + ((k + 1) % 3)]];
      if (a !== b) start[(a < b ? a : b) + 1]++;
    }
  for (let i = 0; i < nw; i++) start[i + 1] += start[i];
  const fill = start.slice(0, nw);
  for (let t = 0; t + 2 < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = id[I[t + k]],
        b = id[I[t + ((k + 1) % 3)]];
      if (a === b) continue;
      const o = fill[a < b ? a : b]++;
      to[o] = a < b ? b : a;
      from[o] = t + k;
    }
  const on = new Uint8Array(nw);
  for (let a = 0; a < nw; a++)
    for (let e = start[a]; e < start[a + 1]; e++) {
      let one = true;
      for (let f = start[a]; f < start[a + 1]; f++)
        if (f !== e && to[f] === to[e]) {
          one = false;
          break;
        }
      if (one) {
        on[a] = on[to[e]] = 1;
        if (each) {
          const c = from[e],
            t = c - (c % 3);
          each(I[c], I[t + ((c - t + 1) % 3)]);
        }
      }
    }
  return on;
}

/*                                                                                                             */
export function uvIslands(P, UV, I) {
  const n = P.length / 3,
    up = new Int32Array(n);
  for (let i = 0; i < n; i++) up[i] = i;
  const root = (i) => {
    while (up[i] !== i) {
      up[i] = up[up[i]];
      i = up[i];
    }
    return i;
  };
  const join = (a, b) => {
    a = root(a);
    b = root(b);
    if (a !== b) up[b] = a;
  };
  let a3 = 0,
    a2 = 0;
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    join(a, b);
    join(a, c);
    a3 += area3(P, a, b, c);
    a2 += Math.abs(area2(UV, a, b, c));
  }
  const W = weld({ positions: P, indices: I, weldTolerance: 1e-5 }),
    head = new Int32Array(W.count).fill(-1),
    next = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const g = W.id[i];
    for (let j = head[g]; j >= 0; j = next[j])
      if (Math.abs(UV[i * 2] - UV[j * 2]) + Math.abs(UV[i * 2 + 1] - UV[j * 2 + 1]) < 1e-5) {
        join(i, j);
        break;
      }
    next[i] = head[g];
    head[g] = i;
  }
  const id = new Int32Array(n),
    num = new Map();
  for (let i = 0; i < I.length; i++) {
    const r = root(I[i]);
    let k = num.get(r);
    if (k === undefined) num.set(r, (k = num.size));
    id[I[i]] = k;
  }
  const count = num.size,
    finders = [];
  const find = (k) =>
    (finders[k] ||= (() => {
      const L = [];
      for (let t = 0; t < I.length; t += 3) if (id[I[t]] === k) L.push(I[t], I[t + 1], I[t + 2]);
      const J = Uint32Array.from(L);
      return { I: J, f: locator(P, J) };
    })());
  const scale = a2 > 1e-12 && a3 > 0 ? Math.sqrt(a3 / a2) : 0;
  //
  let odd = 0,
    seen = 0;
  const st = Math.max(1, Math.floor(I.length / 3 / 2000)) * 3;
  if (scale)
    for (let t = 0; t + 2 < I.length; t += st) {
      const a = I[t],
        b = I[t + 1];
      seen++;
      if (
        Math.hypot(UV[a * 2] - UV[b * 2], UV[a * 2 + 1] - UV[b * 2 + 1]) * scale >
        Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]) * 4 + 0.01
      )
        odd++;
    }
  return { id, count, find, scale, even: odd <= seen * 0.02 };
}
export function area3(P, a, b, c) {
  a *= 3;
  b *= 3;
  c *= 3;
  const ux = P[b] - P[a],
    uy = P[b + 1] - P[a + 1],
    uz = P[b + 2] - P[a + 2],
    vx = P[c] - P[a],
    vy = P[c + 1] - P[a + 1],
    vz = P[c + 2] - P[a + 2];
  return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
}
export function area2(U, a, b, c) {
  a *= 2;
  b *= 2;
  c *= 2;
  return (U[b] - U[a]) * (U[c + 1] - U[a + 1]) - (U[c] - U[a]) * (U[b + 1] - U[a + 1]);
}

/* 
                                                                                                       
                                                                                                                   
                                                                        
                                                                                                                                        
 */
export function carryUv(b, m, B) {
  const S = (b.islands ||= uvIslands(b.positions, b.uvs, b.indices));
  if (!S.scale) return null;
  const n = m.n,
    uv = carry(B.tri, B.bary, n, b.uvs, 2),
    I = m.indices,
    P = m.positions,
    k = S.scale;
  //
  const isl = (i) => {
    let q = 0;
    for (let c = 1; c < 3; c++) if (B.bary[i * 3 + c] > B.bary[i * 3 + q]) q = c;
    return S.id[B.tri[i * 3 + q]];
  };
  const jump = (i, j) => {
    const d = Math.hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1], P[i * 3 + 2] - P[j * 3 + 2]),
      e = Math.hypot(uv[i * 2] - uv[j * 2], uv[i * 2 + 1] - uv[j * 2 + 1]) * k;
    return S.even && e > d * 4 + 0.01;
  };
  const bad = [];
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      c = I[t + 1],
      d = I[t + 2],
      s = isl(a);
    if (isl(c) !== s || isl(d) !== s || jump(a, c) || jump(c, d) || jump(d, a)) bad.push(t);
  }
  if (!bad.length) return null;
  const find = b.find ? b.find() : locator(b.positions, b.indices),
    o = { tri: -1, b: [1, 0, 0], d: 0 };
  const J = Uint32Array.from(I),
    from = [],
    xu = [],
    xt = [],
    xb = [],
    made = new Map();
  const R = carry(B.tri, B.bary, n, b.positions, 3);
  for (const t of bad) {
    const v = [I[t], I[t + 1], I[t + 2]],
      s = v.map(isl);
    let cx = 0,
      cy = 0,
      cz = 0;
    for (const i of v) {
      cx += R[i * 3] / 3;
      cy += R[i * 3 + 1] / 3;
      cz += R[i * 3 + 2] / 3;
    }
    //
    let home = s[0] === s[1] || s[0] === s[2] ? s[0] : s[1] === s[2] ? s[1] : -1;
    find(cx, cy, cz, o);
    let T = b.indices,
      t0 = o.tri * 3;
    if (home < 0) home = S.id[T[t0]];
    else if (S.id[T[t0]] !== home) {
      const F = S.find(home);
      F.f(cx, cy, cz, o);
      T = F.I;
      t0 = o.tri * 3;
    }
    const A0 = T[t0],
      A1 = T[t0 + 1],
      A2 = T[t0 + 2],
      w = [o.b[0], o.b[1], o.b[2]];
    const cu = b.uvs[A0 * 2] * w[0] + b.uvs[A1 * 2] * w[1] + b.uvs[A2 * 2] * w[2],
      cv = b.uvs[A0 * 2 + 1] * w[0] + b.uvs[A1 * 2 + 1] * w[1] + b.uvs[A2 * 2 + 1] * w[2];
    //
    const Q = b.positions,
      e1 = [0, 1, 2].map((c) => Q[A1 * 3 + c] - Q[A0 * 3 + c]),
      e2 = [0, 1, 2].map((c) => Q[A2 * 3 + c] - Q[A0 * 3 + c]);
    const dt = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2],
      d00 = dt(e1, e1),
      d01 = dt(e1, e2),
      d11 = dt(e2, e2),
      den = d00 * d11 - d01 * d01;
    for (let c = 0; c < 3; c++) {
      const i = v[c],
        far = Math.hypot(R[i * 3] - cx, R[i * 3 + 1] - cy, R[i * 3 + 2] - cz) * 4 + 0.01;
      const fits = (u, w2) => !S.even || Math.hypot(u - cu, w2 - cv) * k <= far;
      if (s[c] === home && fits(uv[i * 2], uv[i * 2 + 1])) continue;
      const key = i * 65536 + home;
      let j = made.get(key);
      if (j !== undefined && fits(xu[(j - n) * 2], xu[(j - n) * 2 + 1])) {
        J[t + c] = j;
        continue;
      }
      const F = S.find(home);
      F.f(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], o);
      let q = [F.I[o.tri * 3], F.I[o.tri * 3 + 1], F.I[o.tri * 3 + 2]],
        bw = [o.b[0], o.b[1], o.b[2]];
      let u = 0,
        w2 = 0;
      for (let z = 0; z < 3; z++) {
        u += b.uvs[q[z] * 2] * bw[z];
        w2 += b.uvs[q[z] * 2 + 1] * bw[z];
      }
      if (!fits(u, w2)) {
        //
        if (den > 1e-24) {
          const p = [0, 1, 2].map((z) => P[i * 3 + z] - Q[A0 * 3 + z]),
            d20 = dt(p, e1),
            d21 = dt(p, e2);
          let y = (d11 * d20 - d01 * d21) / den,
            z = (d00 * d21 - d01 * d20) / den;
          y = Math.max(0, Math.min(1, y));
          z = Math.max(0, Math.min(1 - y, z));
          u = b.uvs[A0 * 2] + (b.uvs[A1 * 2] - b.uvs[A0 * 2]) * y + (b.uvs[A2 * 2] - b.uvs[A0 * 2]) * z;
          w2 =
            b.uvs[A0 * 2 + 1] +
            (b.uvs[A1 * 2 + 1] - b.uvs[A0 * 2 + 1]) * y +
            (b.uvs[A2 * 2 + 1] - b.uvs[A0 * 2 + 1]) * z;
          q = [A0, A1, A2];
          bw = w;
        }
      }
      j = n + from.length;
      from.push(i);
      xu.push(u, w2);
      xt.push(...q);
      xb.push(...bw);
      made.set(key, j);
      J[t + c] = j;
    }
  }
  if (!from.length) return null;
  const cat = (a, x, T) => {
    const r = new T(a.length + x.length);
    r.set(a);
    r.set(x, a.length);
    return r;
  };
  const map = new Uint32Array(n + from.length);
  for (let i = 0; i < n; i++) map[i] = i;
  map.set(from, n);
  return {
    uvs: cat(uv, xu, Float32Array),
    tri: cat(B.tri, xt, Uint32Array),
    bary: cat(B.bary, xb, Float32Array),
    indices: J,
    from: map,
  };
}

function layoutTest(M, tri, bary, UV, base) {
  const S = (base.islands ||= uvIslands(base.positions, base.uvs, base.indices));
  if (!S.scale) return null;
  const tol = Math.max(0.01, base.edge()) / S.scale;
  return (i) => {
    const a = tri[i * 3] * 2,
      b = tri[i * 3 + 1] * 2,
      c = tri[i * 3 + 2] * 2,
      x = bary[i * 3],
      y = bary[i * 3 + 1],
      z = bary[i * 3 + 2];
    return (
      Math.abs(UV[a] * x + UV[b] * y + UV[c] * z - M[i * 2]) +
        Math.abs(UV[a + 1] * x + UV[b + 1] * y + UV[c + 1] * z - M[i * 2 + 1]) <
      tol
    );
  };
}
/*                                                               */
export function sameLayout(M, tri, bary, UV, base) {
  const near = layoutTest(M, tri, bary, UV, base);
  if (!near) return false;
  const n = M.length / 2;
  let hit = 0;
  for (let i = 0; i < n; i++) if (near(i)) hit++;
  return hit >= n * 0.8;
}
/* 
                                                                                                                        
                                                                                                                                       
 */
export function carryTangents(m, tri, bary, TG, UV, base) {
  const n = m.n,
    T = TG;
  let near = null;
  if (UV) {
    near = layoutTest(m.uvs, tri, bary, UV, base);
    if (!near) return null;
    const st = Math.max(1, Math.floor(n / 300));
    let hit = 0,
      all = 0;
    for (let i = 0; i < n; i += st) {
      all++;
      if (near(i)) hit++;
    }
    if (hit < all * 0.8) return null;
  }
  const out = new Float32Array(n * 4);
  let own = null;
  for (let i = 0; i < n; i++) {
    const a = tri[i * 3] * 4,
      b = tri[i * 3 + 1] * 4,
      c = tri[i * 3 + 2] * 4,
      x = bary[i * 3],
      y = bary[i * 3 + 1],
      z = bary[i * 3 + 2],
      q = x >= y && x >= z ? a : y >= z ? b : c;
    let tx = T[a] * x + T[b] * y + T[c] * z,
      ty = T[a + 1] * x + T[b + 1] * y + T[c + 1] * z,
      tz = T[a + 2] * x + T[b + 2] * y + T[c + 2] * z;
    let l = Math.sqrt(tx * tx + ty * ty + tz * tz);
    if (l < 0.5) {
      tx = T[q];
      ty = T[q + 1];
      tz = T[q + 2];
      l = Math.sqrt(tx * tx + ty * ty + tz * tz);
    }
    if (near && (l < 0.5 || !near(i))) {
      own ||= tangents(m.positions, m.normals, m.uvs, m.indices, n);
      for (let k = 0; k < 4; k++) out[i * 4 + k] = own[i * 4 + k];
      continue;
    }
    if (l > 1e-6) {
      out[i * 4] = tx / l;
      out[i * 4 + 1] = ty / l;
      out[i * 4 + 2] = tz / l;
    }
    out[i * 4 + 3] = T[q + 3] < 0 ? -1 : 1;
  }
  return out;
}
