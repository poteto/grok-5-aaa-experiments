//
//
//
//
//
//
//
//
//
//

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const PRESETS = {
  //
  bag: { keep: 1, spread: 0.3, drape: 0.6, reach: 0.7, wide: 0.9, cap: 0.3, folds: 0.25, maxDepth: 0.6 },
  //
  pad: { keep: 0.7, spread: 0.2, drape: 0.6, reach: 0.5, wide: 0.7, cap: 0.4, folds: 0, maxDepth: 0.5 },
  //
  flesh: { keep: 0.9, spread: 0.1, drape: 0.25, reach: 0.4, wide: 0.7, cap: 0.8, folds: 0, maxDepth: 0.4, give: 0.25 },
};

export const STRIDE = 20; //
export const MAX_CONTACTS = 8;

export function meshVolume(P, I) {
  let v = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    v +=
      P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) +
      P[a + 1] * (P[b + 2] * P[c] - P[b] * P[c + 2]) +
      P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]);
  }
  return v / 6;
}
export function meshNormals(P, I, N = new Float32Array(P.length)) {
  N.fill(0);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3,
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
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
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]);
    if (l > 1e-20) {
      N[i] /= l;
      N[i + 1] /= l;
      N[i + 2] /= l;
    } else N[i + 1] = 1;
  }
  return N;
}

//
//
//
//
//
//

//
const O = new Float64Array(8);
function field(R, k, px, py, pz, nx, ny, nz, o) {
  const ax = R[k],
    ay = R[k + 1],
    az = R[k + 2],
    r = R[k + 3];
  const ex = R[k + 4] - ax,
    ey = R[k + 5] - ay,
    ez = R[k + 6] - az,
    D = R[k + 7];
  const mx = R[k + 8],
    my = R[k + 9],
    mz = R[k + 10],
    rc = R[k + 11];
  const W = R[k + 14],
    dr = R[k + 15],
    BW = R[k + 16],
    SR = R[k + 17],
    fo = R[k + 18],
    lim = R[k + 19];
  let ox = ax - px,
    oy = ay - py,
    oz = az - pz;
  const ee = ex * ex + ey * ey + ez * ez;
  if (ee > 1e-12) {
    const t = clamp(-(ox * ex + oy * ey + oz * ez) / ee);
    ox += ex * t;
    oy += ey * t;
    oz += ez * t;
  }
  const al = ox * mx + oy * my + oz * mz;
  const lx = -(ox - al * mx),
    ly = -(oy - al * my),
    lz = -(oz - al * mz),
    l = Math.sqrt(lx * lx + ly * ly + lz * lz);
  const face = nx * mx + ny * my + nz * mz;
  //
  const below = Math.max(0, al - (r - D)),
    g = ss(-lim, -lim * 0.5, al);
  let d = 0;
  if (g > 0) {
    const hard = l < r ? Math.max(0, Math.sqrt(r * r - l * l) - al) : 0;
    //
    const u = clamp((l - rc * 0.5) / (rc * 0.5 + W)),
      s = 1 - u * u * (3 - 2 * u);
    const soft = D * dr * s * (0.4 + 0.6 * s) * (1 - ss(0, 1.5 * D + W, below));
    //
    const kk = 0.25 * D + 1e-5,
      h = Math.max(kk - Math.abs(hard - soft), 0) / kk;
    d = Math.min(Math.max(hard, soft) + h * h * kk * 0.25 * Math.min(1, Math.min(hard, soft) / kk), lim) * g;
  }
  //
  const x0 = (l - rc - W * 0.7) / BW,
    x = x0 > 0 && x0 < 1 ? x0 * (1.6 - 0.6 * x0) : -1; //
  let bk = x > 0 ? 16 * x * x * (1 - x) * (1 - x) : 0;
  if (bk > 0) {
    bk *= ss(-1, 0.5, face) * (1 - ss(0.5 * D, D + BW, Math.abs(al - (r - D))));
    if (fo > 0 && l > 1e-6) {
      //
      let tx = -mz,
        tz = mx,
        tl = Math.sqrt(tx * tx + tz * tz);
      if (tl < 0.1) {
        tx = 1;
        tz = 0;
        tl = 1;
      }
      tx /= tl;
      tz /= tl;
      const bx = my * tz,
        by = mz * tx - mx * tz,
        bz = -my * tx;
      const c = (lx * tx + lz * tz) / l,
        s2 = (lx * bx + ly * by + lz * bz) / l;
      const c2 = c * c - s2 * s2,
        s3 = 2 * c * s2,
        c4 = c2 * c2 - s3 * s3,
        s4 = 2 * c2 * s3; //
      const c5 = c4 * c - s4 * s2;
      bk *= 1 + fo * c5 * (0.4 + 0.6 * x);
    }
  }
  //
  const dist = Math.sqrt(ox * ox + oy * oy + oz * oz);
  const near = 1 - ss(rc, rc + SR, Math.max(0, dist - r * 0.5));
  const sk =
    (0.25 + 0.75 * near) *
    (1 - 0.85 * ss(0.1, 0.9, face)) *
    (1 - 0.7 * ss(0.3, 0.95, -face)) *
    (0.3 + 0.7 * ss(rc, rc + W, l));
  o[0] = d;
  o[1] = bk;
  o[2] = sk;
  return o;
}

function norm1(c) {
  const a = c.a || c.at || c.c || c.center || c.p,
    b = c.b || c.to || a;
  return { a, b, r: c.r ?? c.radius ?? 0.05, n: c.n || c.dir, w: c.w ?? c.strength ?? 1, max: c.max ?? c.depth };
}

//
function pushDirs(P, I, N, tol, C) {
  const nv = P.length / 3,
    id = new Int32Array(nv),
    map = new Map(),
    inv = 1 / tol;
  for (let v = 0; v < nv; v++) {
    const k =
      (Math.round((P[3 * v] - C[0]) * inv) + 65536) * 17179869184 +
      (Math.round((P[3 * v + 1] - C[1]) * inv) + 65536) * 131072 +
      Math.round((P[3 * v + 2] - C[2]) * inv) +
      65536;
    const j = map.get(k);
    if (j === undefined) {
      map.set(k, v);
      id[v] = v;
    } else id[v] = j;
  }
  const A = new Float32Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3,
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    for (let e = 0; e < 3; e++) {
      const g = id[I[t + e]] * 3;
      A[g] += x;
      A[g + 1] += y;
      A[g + 2] += z;
    }
  }
  const out = new Float32Array(P.length);
  for (let v = 0; v < nv; v++) {
    const g = id[v] * 3,
      l = Math.hypot(A[g], A[g + 1], A[g + 2]);
    if (l > 1e-20) {
      out[3 * v] = A[g] / l;
      out[3 * v + 1] = A[g + 1] / l;
      out[3 * v + 2] = A[g + 2] / l;
    } else {
      out[3 * v] = N[3 * v];
      out[3 * v + 1] = N[3 * v + 1];
      out[3 * v + 2] = N[3 * v + 2];
    }
  }
  return out;
}

/*                                                                    */
export const tuneOf = (o) =>
  typeof o === 'string'
    ? { ...(PRESETS[o] || PRESETS.bag) }
    : { ...(PRESETS[o?.preset] || PRESETS.bag), ...(o && typeof o === 'object' ? o : {}) };

/* 
                                                                                                                       
                                                                                                      
                                                                                                            
                                                                                        
 */
export function softBody(mesh, o = {}) {
  const T = { give: 1, samples: 800, ...tuneOf(o) };
  const P = mesh.positions,
    I = mesh.indices,
    nv = P.length / 3,
    N = mesh.normals || meshNormals(P, I);
  const lo = [1e30, 1e30, 1e30],
    hi = [-1e30, -1e30, -1e30],
    used = new Uint8Array(nv);
  for (let t = 0; t < I.length; t++) {
    const v = I[t];
    if (used[v]) continue;
    used[v] = 1;
    for (let k = 0; k < 3; k++) {
      const x = P[3 * v + k];
      if (x < lo[k]) lo[k] = x;
      if (x > hi[k]) hi[k] = x;
    }
  }
  if (!I.length) {
    lo.fill(0);
    hi.fill(0);
  }
  const size = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]],
    center = lo.map((v, k) => (v + hi[k]) / 2);
  const radius = Math.max(1e-3, Math.hypot(...size) / 2);
  //
  const thick = T.thick ?? Math.max(1e-3, Math.min(...size), 0.15 * radius);
  const DIR = pushDirs(P, I, N, radius * 1e-4, center);
  if (mesh.normals) {
    //
    let agree = 0;
    for (let i = 0; i < P.length; i++) agree += DIR[i] * N[i];
    if (agree < 0) for (let i = 0; i < P.length; i++) DIR[i] = -DIR[i];
  }
  let mask = mesh.softness ? Float32Array.from(mesh.softness) : null;
  if (T.anchor) {
    mask ||= new Float32Array(nv).fill(1);
    const an = T.anchor.n,
      h = T.anchor.h ?? thick * 0.3;
    let m0 = 1e30;
    for (let v = 0; v < nv; v++)
      if (used[v]) m0 = Math.min(m0, P[3 * v] * an[0] + P[3 * v + 1] * an[1] + P[3 * v + 2] * an[2]);
    for (let v = 0; v < nv; v++)
      mask[v] *= ss(0, h, P[3 * v] * an[0] + P[3 * v + 1] * an[1] + P[3 * v + 2] * an[2] - m0);
  }
  //
  let area = 0;
  const nt = I.length / 3,
    TA = new Float32Array(nt);
  for (let t = 0; t < nt; t++) {
    const a = I[3 * t] * 3,
      b = I[3 * t + 1] * 3,
      c = I[3 * t + 2] * 3,
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    area += TA[t] = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
  const cell = Math.sqrt(area / T.samples) || 1,
    cells = new Map();
  for (let t = 0; t < nt; t++) {
    if (!(TA[t] > 0)) continue;
    const i0 = I[3 * t],
      i1 = I[3 * t + 1],
      i2 = I[3 * t + 2],
      a = i0 * 3,
      b = i1 * 3,
      c = i2 * 3;
    const x = (P[a] + P[b] + P[c]) / 3,
      y = (P[a + 1] + P[b + 1] + P[c + 1]) / 3,
      z = (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
    const nx = DIR[a] + DIR[b] + DIR[c],
      ny = DIR[a + 1] + DIR[b + 1] + DIR[c + 1],
      nz = DIR[a + 2] + DIR[b + 2] + DIR[c + 2];
    const ax = Math.abs(nx),
      ay = Math.abs(ny),
      az = Math.abs(nz),
      f = ax > ay && ax > az ? (nx > 0 ? 0 : 1) : ay > az ? (ny > 0 ? 2 : 3) : nz > 0 ? 4 : 5;
    const key =
      ((Math.floor((x - lo[0]) / cell) * 1024 + Math.floor((y - lo[1]) / cell)) * 1024 +
        Math.floor((z - lo[2]) / cell)) *
        8 +
      f;
    let s = cells.get(key);
    if (!s) cells.set(key, (s = [0, 0, 0, 0, 0, 0, 0, 0]));
    const w = TA[t],
      l = Math.hypot(nx, ny, nz) || 1;
    s[0] += x * w;
    s[1] += y * w;
    s[2] += z * w;
    s[3] += (nx / l) * w;
    s[4] += (ny / l) * w;
    s[5] += (nz / l) * w;
    s[6] += w;
    s[7] += (mask ? (mask[i0] + mask[i1] + mask[i2]) / 3 : 1) * w;
  }
  const ns = cells.size,
    S = new Float32Array(ns * 8);
  let si = 0;
  for (const s of cells.values()) {
    const w = s[6],
      l = Math.hypot(s[3], s[4], s[5]) || 1;
    S.set([s[0] / w, s[1] / w, s[2] / w, s[3] / l, s[4] / l, s[5] / l, w, s[7] / w], si);
    si += 8;
  }
  const V0 = Math.abs(meshVolume(P, I));
  const lim = T.maxDepth * thick;
  /*                                                                                                                                                      */
  function solve(colliders) {
    const R = new Float32Array(MAX_CONTACTS * STRIDE),
      list = [];
    for (const c0 of colliders || []) {
      if (!c0) continue;
      const c = norm1(c0);
      if (!(c.r > 0) || !(c.w > 0)) continue;
      const ex = c.b[0] - c.a[0],
        ey = c.b[1] - c.a[1],
        ez = c.b[2] - c.a[2],
        ee = ex * ex + ey * ey + ez * ez;
      //
      let mx = 0,
        my = 0,
        mz = 0,
        best = 1e30,
        bi = -1;
      const reachR = c.r + Math.max(cell * 1.5, c.r * 0.5);
      const bx0 = Math.min(c.a[0], c.b[0]) - reachR,
        bx1 = Math.max(c.a[0], c.b[0]) + reachR,
        by0 = Math.min(c.a[1], c.b[1]) - reachR,
        by1 = Math.max(c.a[1], c.b[1]) + reachR,
        bz0 = Math.min(c.a[2], c.b[2]) - reachR,
        bz1 = Math.max(c.a[2], c.b[2]) + reachR;
      if (bx1 < lo[0] || bx0 > hi[0] || by1 < lo[1] || by0 > hi[1] || bz1 < lo[2] || bz0 > hi[2]) continue;
      for (let i = 0; i < ns * 8; i += 8) {
        if (S[i] < bx0 || S[i] > bx1 || S[i + 1] < by0 || S[i + 1] > by1 || S[i + 2] < bz0 || S[i + 2] > bz1) continue;
        let ox = c.a[0] - S[i],
          oy = c.a[1] - S[i + 1],
          oz = c.a[2] - S[i + 2];
        if (ee > 1e-12) {
          const t = clamp(-(ox * ex + oy * ey + oz * ez) / ee);
          ox += ex * t;
          oy += ey * t;
          oz += ez * t;
        }
        const d = Math.sqrt(ox * ox + oy * oy + oz * oz);
        if (d < best) {
          best = d;
          bi = i;
        }
        if (d < reachR) {
          const w = S[i + 6] * (reachR - d) ** 2;
          mx += S[i + 3] * w;
          my += S[i + 4] * w;
          mz += S[i + 5] * w;
        }
      }
      if (bi < 0 || best > reachR) continue;
      if (c.n) [mx, my, mz] = c.n;
      else {
        let l = Math.hypot(mx, my, mz);
        //
        const cx = (c.a[0] + c.b[0]) / 2 - center[0],
          cy = (c.a[1] + c.b[1]) / 2 - center[1],
          cz = (c.a[2] + c.b[2]) / 2 - center[2];
        const qx = cx / (size[0] * 0.5 + 1e-6) ** 2,
          qy = cy / (size[1] * 0.5 + 1e-6) ** 2,
          qz = cz / (size[2] * 0.5 + 1e-6) ** 2,
          ql = Math.hypot(qx, qy, qz) || 1;
        if (l < 1e-12) {
          mx = S[bi + 3];
          my = S[bi + 4];
          mz = S[bi + 5];
          l = 1;
        }
        mx = mx / l + (0.2 * qx) / ql;
        my = my / l + (0.2 * qy) / ql;
        mz = mz / l + (0.2 * qz) / ql;
        //
        if (ee > 1e-10) {
          const el = Math.sqrt(ee),
            ux = ex / el,
            uy = ey / el,
            uz = ez / el,
            q = (mx * ux + my * uy + mz * uz) * ss(0.5, 2, el / c.r) * 0.9;
          mx -= ux * q;
          my -= uy * q;
          mz -= uz * q;
        }
      }
      const ml = Math.hypot(mx, my, mz) || 1;
      mx /= ml;
      my /= ml;
      mz /= ml;
      //
      let D = 0;
      for (let i = 0; i < ns * 8; i += 8) {
        const face = S[i + 3] * mx + S[i + 4] * my + S[i + 5] * mz;
        if (face < 0.2 || S[i + 7] <= 0) continue;
        let ox = c.a[0] - S[i],
          oy = c.a[1] - S[i + 1],
          oz = c.a[2] - S[i + 2];
        if (ee > 1e-12) {
          const t = clamp(-(ox * ex + oy * ey + oz * ez) / ee);
          ox += ex * t;
          oy += ey * t;
          oz += ez * t;
        }
        const al = ox * mx + oy * my + oz * mz;
        if (al > c.r || al < -lim) continue;
        const l2 = Math.max(0, ox * ox + oy * oy + oz * oz - al * al);
        if (l2 >= c.r * c.r) continue;
        D = Math.max(D, Math.min(lim, Math.sqrt(c.r * c.r - l2) - al) * ss(-lim, -lim * 0.5, al));
      }
      if (c.r < 2 * cell) {
        //
        let ox = c.a[0] - S[bi],
          oy = c.a[1] - S[bi + 1],
          oz = c.a[2] - S[bi + 2];
        if (ee > 1e-12) {
          const t = clamp(-(ox * ex + oy * ey + oz * ez) / ee);
          ox += ex * t;
          oy += ey * t;
          oz += ez * t;
        }
        const al = ox * mx + oy * my + oz * mz;
        if (S[bi + 7] > 0 && al > -lim) D = Math.max(D, Math.min(lim, c.r - al) * (1 - ss(cell, 2 * cell, c.r)));
      }
      //
      const take = Math.min(D * T.give * clamp(c.w), c.max ?? 1e9);
      if (take > 1e-5) list.push({ c, m: [mx, my, mz], D, take, len: Math.sqrt(ee) });
    }
    list.sort((p, q) => q.take * q.c.r - p.take * p.c.r);
    const n = Math.min(list.length, MAX_CONTACTS);
    for (let j = 0; j < n; j++) {
      const { c, m, D: D0, take: D } = list[j],
        k = j * STRIDE,
        back = D0 - D;
      const rc = Math.sqrt(Math.max(0, 2 * c.r * Math.min(D, c.r) - Math.min(D, c.r) ** 2));
      const base = Math.max(0.6 * rc + 0.8 * D, 0.3 * c.r, cell);
      const W = Math.min(T.reach * base + 0.5 * D, radius * 0.6),
        BW = Math.min(T.wide * base * 1.2 + 0.3 * D, radius);
      R.set(
        [
          c.a[0] + m[0] * back,
          c.a[1] + m[1] * back,
          c.a[2] + m[2] * back,
          c.r,
          c.b[0] + m[0] * back,
          c.b[1] + m[1] * back,
          c.b[2] + m[2] * back,
          D,
          m[0],
          m[1],
          m[2],
          rc,
          0,
          0,
          W,
          T.drape * (1 - 0.4 * ss(1, 5, list[j].len / c.r)),
          BW,
          radius * 1.2,
          T.folds * (1 - ss(0.5, 2, list[j].len / c.r)),
          lim,
        ],
        k,
      );
    }
    //
    const lost = new Float64Array(n),
      kb = new Float64Array(n),
      ks = new Float64Array(n);
    for (let i = 0; i < ns; i++) {
      const s = i * 8,
        w = S[s + 6] * S[s + 7];
      let dm = 0,
        jm = -1;
      for (let j = 0; j < n; j++) {
        field(R, j * STRIDE, S[s], S[s + 1], S[s + 2], S[s + 3], S[s + 4], S[s + 5], O);
        if (O[0] > dm) {
          dm = O[0];
          jm = j;
        }
        acc[3 * j] = O[0] / R[j * STRIDE + 7];
        acc[3 * j + 1] = O[1];
        acc[3 * j + 2] = O[2];
      }
      for (let j = 0; j < n; j++) {
        const fr = n > 1 ? room(n, j) : 1;
        kb[j] += w * fr * acc[3 * j + 1];
        ks[j] += w * fr * acc[3 * j + 2];
      }
      if (jm >= 0) {
        const k = jm * STRIDE;
        lost[jm] += w * dm * (S[s + 3] * R[k + 8] + S[s + 4] * R[k + 9] + S[s + 5] * R[k + 10]);
      }
    }
    let total = 0,
      back = 0;
    for (let j = 0; j < n; j++) {
      const k = j * STRIDE,
        want = Math.max(0, lost[j]) * T.keep,
        D = R[k + 7];
      let ab = kb[j] > 1e-12 ? (want * (1 - T.spread)) / kb[j] : 0;
      ab = Math.min(ab, T.cap * D);
      const rest = want - ab * kb[j],
        as = ks[j] > 1e-12 ? Math.min(rest / ks[j], thick * 0.5) : 0;
      R[k + 12] = ab;
      R[k + 13] = as;
      total += lost[j];
      back += ab * kb[j] + as * ks[j];
    }
    return { data: R.subarray(0, n * STRIDE), count: n, lost: total, returned: back, depth: n ? R[7] : 0 };
  }
  /* 
                                                                                                       
                                                               
   */
  function solveAt(t, collidersAt, { recover = 0.2, hold = 0.5, steps = 3 } = {}) {
    const out = (collidersAt(t) || []).filter(Boolean).map(norm1);
    const mid = (c, k) => (c.a[k] + c.b[k]) / 2;
    for (let s = 1; s <= steps; s++) {
      const age = (recover * 2 * s) / steps,
        w = hold * Math.exp(-age / recover);
      for (const c0 of collidersAt(t - age) || []) {
        if (!c0) continue;
        const c = norm1(c0);
        //
        let gap = 1e30;
        for (const q of out)
          gap = Math.min(
            gap,
            Math.hypot(mid(c, 0) - mid(q, 0), mid(c, 1) - mid(q, 1), mid(c, 2) - mid(q, 2)) / (c.r || 1),
          );
        const k = c.w * w * ss(0.3, 1.2, gap);
        if (k > 0.02) out.push({ ...c, w: k });
      }
    }
    return solve(out);
  }
  const G = [0, 0, 0],
    acc = new Float64Array(MAX_CONTACTS * 3);
  //
  function room(n, j) {
    let o = 0;
    for (let i = 0; i < n; i++) if (i !== j && acc[3 * i] > o) o = acc[3 * i];
    return 1 - ss(0.05, 0.6, o);
  }
  //
  function disp(R, n, px, py, pz, nx, ny, nz, out) {
    let dm = 0,
      up = 0,
      mx = 0,
      my = 0,
      mz = 0;
    for (let j = 0, k = 0; j < n; j++, k += STRIDE) {
      field(R, k, px, py, pz, nx, ny, nz, O);
      const d = O[0],
        u = R[k + 12] * O[1] + R[k + 13] * O[2];
      if (d > 0) {
        if (d > dm) dm = d;
        const w = d * d;
        mx += R[k + 8] * w;
        my += R[k + 9] * w;
        mz += R[k + 10] * w;
      }
      if (n === 1) up = u;
      else {
        acc[3 * j] = d / R[k + 7];
        acc[3 * j + 1] = u;
      }
    }
    if (n > 1) for (let j = 0; j < n; j++) up += dm > 0 ? acc[3 * j + 1] * room(n, j) : acc[3 * j + 1];
    const l = Math.sqrt(mx * mx + my * my + mz * mz),
      g = l > 1e-20 ? dm / l : 0;
    out[0] = nx * up - mx * g;
    out[1] = ny * up - my * g;
    out[2] = nz * up - mz * g;
    return dm;
  }
  const G1 = [0, 0, 0],
    G2 = [0, 0, 0];
  /*                                                                                             */
  function apply(f, out = new Float32Array(P.length), outN = null, src = P, srcN = N) {
    const R = f.data,
      n = f.count;
    if (!n) {
      if (out !== src) out.set(src);
      if (outN && outN !== srcN) outN.set(srcN);
      return out;
    }
    const e = Math.max(1e-4, cell * 0.25),
      DD = srcN === N ? DIR : srcN;
    for (let v = 0, i = 0; v < nv; v++, i += 3) {
      const px = src[i],
        py = src[i + 1],
        pz = src[i + 2],
        nx = DD[i],
        ny = DD[i + 1],
        nz = DD[i + 2],
        m = !used[v] ? 0 : mask ? mask[v] : 1;
      if (m <= 0) {
        out[i] = px;
        out[i + 1] = py;
        out[i + 2] = pz;
        if (outN) {
          outN[i] = srcN[i];
          outN[i + 1] = srcN[i + 1];
          outN[i + 2] = srcN[i + 2];
        }
        continue;
      }
      disp(R, n, px, py, pz, nx, ny, nz, G);
      out[i] = px + G[0] * m;
      out[i + 1] = py + G[1] * m;
      out[i + 2] = pz + G[2] * m;
      if (outN) {
        //
        let tx, ty, tz;
        if (Math.abs(nx) < 0.9) {
          tx = 0;
          ty = nz;
          tz = -ny;
        } else {
          tx = -nz;
          ty = 0;
          tz = nx;
        }
        const tl = Math.hypot(tx, ty, tz) || 1;
        tx /= tl;
        ty /= tl;
        tz /= tl;
        const bx = ny * tz - nz * ty,
          by = nz * tx - nx * tz,
          bz = nx * ty - ny * tx;
        disp(R, n, px + tx * e, py + ty * e, pz + tz * e, nx, ny, nz, G1);
        disp(R, n, px + bx * e, py + by * e, pz + bz * e, nx, ny, nz, G2);
        const ux = tx * e + (G1[0] - G[0]) * m,
          uy = ty * e + (G1[1] - G[1]) * m,
          uz = tz * e + (G1[2] - G[2]) * m;
        const vx = bx * e + (G2[0] - G[0]) * m,
          vy = by * e + (G2[1] - G[1]) * m,
          vz = bz * e + (G2[2] - G[2]) * m;
        const qx = uy * vz - uz * vy,
          qy = uz * vx - ux * vz,
          qz = ux * vy - uy * vx,
          ql = Math.hypot(qx, qy, qz) || 1;
        //
        const rx = qx / ql + srcN[i] - nx,
          ry = qy / ql + srcN[i + 1] - ny,
          rz = qz / ql + srcN[i + 2] - nz,
          rl = Math.hypot(rx, ry, rz) || 1;
        outN[i] = rx / rl;
        outN[i + 1] = ry / rl;
        outN[i + 2] = rz / rl;
      }
    }
    return out;
  }
  return {
    solve,
    solveAt,
    apply,
    volume: V0,
    area,
    center,
    size,
    thick,
    softness: mask,
    dirs: DIR,
    used,
    samples: ns,
    tune: T,
    eps: Math.max(1e-4, cell * 0.25),
  };
}

/* 
                                                                                                    
                                                                                                                         
 */
export function pressDeformer(mesh, collidersAt, o = {}) {
  const body = softBody(mesh, o),
    rec = body.tune.recover;
  let last = null,
    lastF = null;
  const fn = (t, out) => {
    if (t !== last) {
      lastF = rec ? body.solveAt(t, collidersAt, { recover: rec }) : body.solve(collidersAt(t));
      last = t;
    }
    body.apply(lastF, out);
    return out;
  };
  fn.body = body;
  return fn;
}

/* 
                                                                                                          
                                                                                                    
                                                                                               
 */
export function pressWGSL(fetch = 'sp_rec[i]', prefix = 'sp_', normals = true) {
  return (
    `
struct sp_Out { p: vec3f, n: vec3f };
fn sp_get(i: u32) -> vec4f { return ${fetch}; }
fn sp_ss(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
//                                                          
fn sp_field(j: u32, p: vec3f, n: vec3f) -> vec2f {
  let A = sp_get(j); let B = sp_get(j + 1u); let M = sp_get(j + 2u); let K = sp_get(j + 3u); let Q = sp_get(j + 4u);
  let r = A.w; let D = B.w; let m = M.xyz; let rc = M.w;
  let W = K.z; let dr = K.w; let BW = Q.x; let SR = Q.y; let fo = Q.z; let lim = Q.w;
  let e = B.xyz - A.xyz; let ee = dot(e, e);
  var o = A.xyz - p;
  if (ee > 1e-12) { o += e * clamp(-dot(o, e) / ee, 0.0, 1.0); }
  let al = dot(o, m); let lv = -(o - al * m); let l = length(lv); let face = dot(n, m);
  let below = max(0.0, al - (r - D)); let g = sp_ss(-lim, -lim * 0.5, al);
  var d = 0.0;
  if (g > 0.0) {
    var hard = 0.0;
    if (l < r) { hard = max(0.0, sqrt(r * r - l * l) - al); }
    let u = clamp((l - rc * 0.5) / (rc * 0.5 + W), 0.0, 1.0); let s = 1.0 - u * u * (3.0 - 2.0 * u);
    let soft = D * dr * s * (0.4 + 0.6 * s) * (1.0 - sp_ss(0.0, 1.5 * D + W, below));
    let kk = 0.25 * D + 1e-5; let h = max(kk - abs(hard - soft), 0.0) / kk;
    d = min(max(hard, soft) + h * h * kk * 0.25 * min(1.0, min(hard, soft) / kk), lim) * g;
  }
  let x0 = (l - rc - W * 0.7) / BW;
  var bk = 0.0;
  if (x0 > 0.0 && x0 < 1.0) {
    let x = x0 * (1.6 - 0.6 * x0);
    bk = 16.0 * x * x * (1.0 - x) * (1.0 - x) * sp_ss(-1.0, 0.5, face) * (1.0 - sp_ss(0.5 * D, D + BW, abs(al - (r - D))));
    if (fo > 0.0 && l > 1e-6) {
      var t = vec3f(-m.z, 0.0, m.x);
      if (length(t) < 0.1) { t = vec3f(1.0, 0.0, 0.0); }
      t = normalize(t);
      let b = cross(m, t);
      let c = dot(lv, t) / l; let s2 = dot(lv, b) / l;
      let c2 = c * c - s2 * s2; let s3 = 2.0 * c * s2; let c4 = c2 * c2 - s3 * s3; let s4 = 2.0 * c2 * s3;
      bk *= 1.0 + fo * (c4 * c - s4 * s2) * (0.4 + 0.6 * x);
    }
  }
  let near = 1.0 - sp_ss(rc, rc + SR, max(0.0, length(o) - r * 0.5));
  let sk = (0.25 + 0.75 * near) * (1.0 - 0.85 * sp_ss(0.1, 0.9, face)) * (1.0 - 0.7 * sp_ss(0.3, 0.95, -face)) * (0.3 + 0.7 * sp_ss(rc, rc + W, l));
  return vec2f(d, K.x * bk + K.y * sk);
}
fn sp_disp(p: vec3f, n: vec3f, first: u32, count: u32) -> vec3f {
  var dm = 0.0; var up = 0.0; var m = vec3f(0.0);
  var d1 = 0.0; var d2 = 0.0; var k1 = 99u; var u1 = 0.0;
  for (var k = 0u; k < count; k++) {
    let j = first + k * 5u;
    let f = sp_field(j, p, n);
    up += f.y;
    if (f.x > 0.0) {
      dm = max(dm, f.x); m += sp_get(j + 2u).xyz * (f.x * f.x);
      let q = f.x / sp_get(j + 1u).w;
      if (q > d1) { d2 = d1; d1 = q; k1 = k; u1 = f.y; } else if (q > d2) { d2 = q; }
    }
  }
  //                                                
  if (count > 1u && k1 < 99u) { up = (up - u1) * (1.0 - sp_ss(0.05, 0.6, d1)) + u1 * (1.0 - sp_ss(0.05, 0.6, d2)); }
  let l = length(m);
  if (l > 1e-20) { return n * up - m * (dm / l); }
  return n * up;
}
` +
    (normals
      ? `
fn sp_press(p: vec3f, n: vec3f, first: u32, count: u32, soft: f32, eps: f32) -> sp_Out {
  var o: sp_Out; o.p = p; o.n = n;
  if (count == 0u || soft <= 0.0) { return o; }
  let g = sp_disp(p, n, first, count);
  o.p = p + g * soft;
  var t = vec3f(0.0, n.z, -n.y);
  if (abs(n.x) >= 0.9) { t = vec3f(-n.z, 0.0, n.x); }
  t = normalize(t) * eps;
  let b = cross(n, t);
  let u = t + (sp_disp(p + t, n, first, count) - g) * soft;
  let v = b + (sp_disp(p + b, n, first, count) - g) * soft;
  o.n = normalize(cross(u, v));
  return o;
}
`
      : '')
  ).replaceAll('sp_', prefix);
}
