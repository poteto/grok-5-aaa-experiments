export function smoothNormals(P, I) {
  const N = new Float32Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    for (const i of [a, b, c]) {
      N[i] += x;
      N[i + 1] += y;
      N[i + 2] += z;
    }
  }
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]);
    if (l > 0) {
      N[i] /= l;
      N[i + 1] /= l;
      N[i + 2] /= l;
    } else N[i + 1] = 1;
  }
  return N;
}

export function sphere(P, I) {
  const lo = [1e30, 1e30, 1e30],
    hi = [-1e30, -1e30, -1e30];
  for (let k = 0; k < I.length; k++) {
    const i = I[k] * 3;
    for (let a = 0; a < 3; a++) {
      const v = P[i + a];
      if (v < lo[a]) lo[a] = v;
      if (v > hi[a]) hi[a] = v;
    }
  }
  const c = lo.map((v, a) => (v + hi[a]) / 2);
  let r = 0;
  for (let k = 0; k < I.length; k++) {
    const i = I[k] * 3;
    r = Math.max(r, (P[i] - c[0]) ** 2 + (P[i + 1] - c[1]) ** 2 + (P[i + 2] - c[2]) ** 2);
  }
  return { c, r: Math.sqrt(r), lo, hi };
}

function closest(px, py, pz, P, a, b, c, w) {
  const ax = P[a],
    ay = P[a + 1],
    az = P[a + 2];
  const ux = P[b] - ax,
    uy = P[b + 1] - ay,
    uz = P[b + 2] - az,
    vx = P[c] - ax,
    vy = P[c + 1] - ay,
    vz = P[c + 2] - az,
    qx = px - ax,
    qy = py - ay,
    qz = pz - az;
  const d1 = ux * qx + uy * qy + uz * qz,
    d2 = vx * qx + vy * qy + vz * qz;
  let s = 0,
    t = 0;
  if (!(d1 <= 0 && d2 <= 0)) {
    const bx = qx - ux,
      by = qy - uy,
      bz = qz - uz,
      d3 = ux * bx + uy * by + uz * bz,
      d4 = vx * bx + vy * by + vz * bz,
      vc = d1 * d4 - d3 * d2;
    if (d3 >= 0 && d4 <= d3) s = 1;
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) s = d1 / (d1 - d3);
    else {
      const cx = qx - vx,
        cy = qy - vy,
        cz = qz - vz,
        d5 = ux * cx + uy * cy + uz * cz,
        d6 = vx * cx + vy * cy + vz * cz,
        vb = d5 * d2 - d1 * d6;
      if (d6 >= 0 && d5 <= d6) t = 1;
      else if (vb <= 0 && d2 >= 0 && d6 <= 0) t = d2 / (d2 - d6);
      else {
        const va = d3 * d6 - d5 * d4;
        if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
          t = (d4 - d3) / (d4 - d3 + d5 - d6);
          s = 1 - t;
        } else {
          const den = 1 / (va + vb + vc || 1);
          s = vb * den;
          t = vc * den;
        }
      }
    }
  }
  w[0] = 1 - s - t;
  w[1] = s;
  w[2] = t;
  const rx = qx - ux * s - vx * t,
    ry = qy - uy * s - vy * t,
    rz = qz - uz * s - vz * t;
  return rx * rx + ry * ry + rz * rz;
}

export function fitMorph(fine, coarse) {
  const P = coarse.positions,
    N = coarse.normals,
    I = coarse.indices,
    nt = (I.length / 3) | 0,
    bb = sphere(P, I);
  const lo0 = bb.lo[0],
    lo1 = bb.lo[1],
    lo2 = bb.lo[2];
  const ext = Math.max(bb.hi[0] - lo0, bb.hi[1] - lo1, bb.hi[2] - lo2, 1e-6);
  const G = Math.max(1, Math.min(48, Math.round(Math.sqrt(nt / 4)))),
    cs = ext / G,
    G1 = G - 1,
    GG = G * G,
    G3 = GG * G;
  const start = new Int32Array(G3 + 1);
  const triBox = new Int32Array(nt * 6);
  let totalEntries = 0;
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3] * 3,
      b = I[t * 3 + 1] * 3,
      c = I[t * 3 + 2] * 3;
    let x0 = P[a],
      x1 = x0,
      v = P[b];
    if (v < x0) x0 = v;
    if (v > x1) x1 = v;
    v = P[c];
    if (v < x0) x0 = v;
    if (v > x1) x1 = v;
    let y0 = P[a + 1],
      y1 = y0;
    v = P[b + 1];
    if (v < y0) y0 = v;
    if (v > y1) y1 = v;
    v = P[c + 1];
    if (v < y0) y0 = v;
    if (v > y1) y1 = v;
    let z0 = P[a + 2],
      z1 = z0;
    v = P[b + 2];
    if (v < z0) z0 = v;
    if (v > z1) z1 = v;
    v = P[c + 2];
    if (v < z0) z0 = v;
    if (v > z1) z1 = v;
    let i0 = Math.floor((x0 - lo0) / cs);
    if (i0 < 0) i0 = 0;
    else if (i0 > G1) i0 = G1;
    let i1 = Math.floor((x1 - lo0) / cs);
    if (i1 < 0) i1 = 0;
    else if (i1 > G1) i1 = G1;
    let j0 = Math.floor((y0 - lo1) / cs);
    if (j0 < 0) j0 = 0;
    else if (j0 > G1) j0 = G1;
    let j1 = Math.floor((y1 - lo1) / cs);
    if (j1 < 0) j1 = 0;
    else if (j1 > G1) j1 = G1;
    let k0 = Math.floor((z0 - lo2) / cs);
    if (k0 < 0) k0 = 0;
    else if (k0 > G1) k0 = G1;
    let k1 = Math.floor((z1 - lo2) / cs);
    if (k1 < 0) k1 = 0;
    else if (k1 > G1) k1 = G1;
    const tb = t * 6;
    triBox[tb] = i0;
    triBox[tb + 1] = i1;
    triBox[tb + 2] = j0;
    triBox[tb + 3] = j1;
    triBox[tb + 4] = k0;
    triBox[tb + 5] = k1;
    for (let k = k0; k <= k1; k++) {
      const kg = k * GG;
      for (let j = j0; j <= j1; j++) {
        const jg = kg + j * G;
        for (let i = i0; i <= i1; i++) {
          start[jg + i + 1]++;
          totalEntries++;
        }
      }
    }
  }
  for (let i = 0; i < G3; i++) start[i + 1] += start[i];
  const flat = new Int32Array(totalEntries),
    fill = start.slice(0, G3);
  for (let t = 0; t < nt; t++) {
    const tb = t * 6,
      i0 = triBox[tb],
      i1 = triBox[tb + 1],
      j0 = triBox[tb + 2],
      j1 = triBox[tb + 3],
      k0 = triBox[tb + 4],
      k1 = triBox[tb + 5];
    for (let k = k0; k <= k1; k++) {
      const kg = k * GG;
      for (let j = j0; j <= j1; j++) {
        const jg = kg + j * G;
        for (let i = i0; i <= i1; i++) flat[fill[jg + i]++] = t;
      }
    }
  }
  const Q = fine.positions,
    M = fine.normals,
    nv = (Q.length / 3) | 0,
    mp = new Float32Array(nv * 3),
    mn = new Float32Array(nv * 3),
    err = new Float32Array(nv);
  const w = new Float64Array(3),
    seen = new Int32Array(nt).fill(-1);
  for (let v = 0; v < nv; v++) {
    const o = v * 3,
      px = Q[o],
      py = Q[o + 1],
      pz = Q[o + 2],
      mx = M[o],
      my = M[o + 1],
      mz = M[o + 2];
    let ci = Math.floor((px - lo0) / cs);
    if (ci < 0) ci = 0;
    else if (ci > G1) ci = G1;
    let cj = Math.floor((py - lo1) / cs);
    if (cj < 0) cj = 0;
    else if (cj > G1) cj = G1;
    let ck = Math.floor((pz - lo2) / cs);
    if (ck < 0) ck = 0;
    else if (ck > G1) ck = G1;
    let best = 1e30,
      bd = 0,
      bt = -1,
      bw0 = 0,
      bw1 = 0,
      bw2 = 0;
    for (let R = 0; R <= G; R++) {
      const k0 = ck - R < 0 ? 0 : ck - R,
        k1 = ck + R > G1 ? G1 : ck + R;
      const j0 = cj - R < 0 ? 0 : cj - R,
        j1 = cj + R > G1 ? G1 : cj + R;
      const i0 = ci - R < 0 ? 0 : ci - R,
        i1 = ci + R > G1 ? G1 : ci + R;
      for (let k = k0; k <= k1; k++) {
        const kg = k * GG,
          kEdge = k === ck - R || k === ck + R;
        for (let j = j0; j <= j1; j++) {
          const jg = kg + j * G,
            jkEdge = kEdge || j === cj - R || j === cj + R;
          if (jkEdge) {
            for (let i = i0; i <= i1; i++) {
              const b0 = start[jg + i],
                b1 = start[jg + i + 1];
              for (let bi = b0; bi < b1; bi++) {
                const t = flat[bi];
                if (seen[t] === v) continue;
                seen[t] = v;
                const a = I[t * 3] * 3,
                  b = I[t * 3 + 1] * 3,
                  c = I[t * 3 + 2] * 3,
                  d = closest(px, py, pz, P, a, b, c, w);
                const w0 = w[0],
                  w1 = w[1],
                  w2 = w[2];
                const dot =
                  mx * (N[a] * w0 + N[b] * w1 + N[c] * w2) +
                  my * (N[a + 1] * w0 + N[b + 1] * w1 + N[c + 1] * w2) +
                  mz * (N[a + 2] * w0 + N[b + 2] * w1 + N[c + 2] * w2);
                const merit = d * (2 - dot) + (1 - dot) * ext * ext * 1e-6;
                if (merit < best) {
                  best = merit;
                  bd = d;
                  bt = t;
                  bw0 = w0;
                  bw1 = w1;
                  bw2 = w2;
                }
              }
            }
          } else {
            const ia = ci - R,
              ib = ci + R;
            if (ia >= 0) {
              const b0 = start[jg + ia],
                b1 = start[jg + ia + 1];
              for (let bi = b0; bi < b1; bi++) {
                const t = flat[bi];
                if (seen[t] === v) continue;
                seen[t] = v;
                const a = I[t * 3] * 3,
                  b = I[t * 3 + 1] * 3,
                  c = I[t * 3 + 2] * 3,
                  d = closest(px, py, pz, P, a, b, c, w);
                const w0 = w[0],
                  w1 = w[1],
                  w2 = w[2];
                const dot =
                  mx * (N[a] * w0 + N[b] * w1 + N[c] * w2) +
                  my * (N[a + 1] * w0 + N[b + 1] * w1 + N[c + 1] * w2) +
                  mz * (N[a + 2] * w0 + N[b + 2] * w1 + N[c + 2] * w2);
                const merit = d * (2 - dot) + (1 - dot) * ext * ext * 1e-6;
                if (merit < best) {
                  best = merit;
                  bd = d;
                  bt = t;
                  bw0 = w0;
                  bw1 = w1;
                  bw2 = w2;
                }
              }
            }
            if (ib <= G1 && ib !== ia) {
              const b0 = start[jg + ib],
                b1 = start[jg + ib + 1];
              for (let bi = b0; bi < b1; bi++) {
                const t = flat[bi];
                if (seen[t] === v) continue;
                seen[t] = v;
                const a = I[t * 3] * 3,
                  b = I[t * 3 + 1] * 3,
                  c = I[t * 3 + 2] * 3,
                  d = closest(px, py, pz, P, a, b, c, w);
                const w0 = w[0],
                  w1 = w[1],
                  w2 = w[2];
                const dot =
                  mx * (N[a] * w0 + N[b] * w1 + N[c] * w2) +
                  my * (N[a + 1] * w0 + N[b + 1] * w1 + N[c + 1] * w2) +
                  mz * (N[a + 2] * w0 + N[b + 2] * w1 + N[c + 2] * w2);
                const merit = d * (2 - dot) + (1 - dot) * ext * ext * 1e-6;
                if (merit < best) {
                  best = merit;
                  bd = d;
                  bt = t;
                  bw0 = w0;
                  bw1 = w1;
                  bw2 = w2;
                }
              }
            }
          }
        }
      }
      if (bt >= 0 && R >= 1 && bd * 2 <= (R * cs) ** 2) break;
    }
    if (bt < 0) {
      mp[o] = px;
      mp[o + 1] = py;
      mp[o + 2] = pz;
      mn[o] = mx;
      mn[o + 1] = my;
      mn[o + 2] = mz;
      continue;
    }
    const a = I[bt * 3] * 3,
      b = I[bt * 3 + 1] * 3,
      c = I[bt * 3 + 2] * 3;
    mp[o] = P[a] * bw0 + P[b] * bw1 + P[c] * bw2;
    mp[o + 1] = P[a + 1] * bw0 + P[b + 1] * bw1 + P[c + 1] * bw2;
    mp[o + 2] = P[a + 2] * bw0 + P[b + 2] * bw1 + P[c + 2] * bw2;
    mn[o] = N[a] * bw0 + N[b] * bw1 + N[c] * bw2;
    mn[o + 1] = N[a + 1] * bw0 + N[b + 1] * bw1 + N[c + 1] * bw2;
    mn[o + 2] = N[a + 2] * bw0 + N[b + 2] * bw1 + N[c + 2] * bw2;
    const l = Math.hypot(mn[o], mn[o + 1], mn[o + 2]) || 1;
    mn[o] /= l;
    mn[o + 1] /= l;
    mn[o + 2] /= l;
    err[v] = Math.sqrt(bd);
  }
  err.sort();
  return { morphP: mp, morphN: mn, error: err[Math.floor(nv * 0.95)] || 0, maxError: err[nv - 1] || 0 };
}

const F32 = new Float32Array(1),
  U32 = new Uint32Array(F32.buffer);
export function half(x) {
  F32[0] = x;
  const b = U32[0],
    s = (b >>> 16) & 0x8000;
  let e = ((b >>> 23) & 255) - 112,
    m = b & 0x7fffff;
  if (e <= 0) {
    if (e < -10) return s;
    m |= 0x800000;
    return s | ((m >> (14 - e)) + ((m >> (13 - e)) & 1));
  }
  if (e >= 31) return s | 0x7bff;
  return Math.min(s | 0x7bff, s | (((e << 10) | (m >> 13)) + ((m >> 12) & 1)));
}
export const half2 = (a, b) => (half(a) | (half(b) << 16)) >>> 0;

export function octPack(x, y, z) {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z);
  if (!(l > 0)) {
    x = 0;
    y = 1;
    z = 0;
  } else {
    x /= l;
    z /= l;
  }
  let u = x,
    v = z;
  if (y < 0) {
    u = (1 - Math.abs(z)) * (x >= 0 ? 1 : -1);
    v = (1 - Math.abs(x)) * (z >= 0 ? 1 : -1);
  }
  const q = (a) => Math.round(Math.max(-1, Math.min(1, a)) * 32767) & 0xffff;
  return (q(u) | (q(v) << 16)) >>> 0;
}

export function orient(m) {
  const P = m.positions,
    N = m.normals,
    I = m.indices;
  let agree = 0;
  for (let t = 0; t < I.length; t += 3 * Math.max(1, Math.floor(I.length / 6000))) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const d = (uy * vz - uz * vy) * N[a] + (uz * vx - ux * vz) * N[a + 1] + (ux * vy - uy * vx) * N[a + 2];
    agree += d > 0 ? 1 : d < 0 ? -1 : 0;
  }
  if (agree >= 0) return I;
  const J = I.slice();
  for (let t = 0; t < J.length; t += 3) {
    J[t + 1] = I[t + 2];
    J[t + 2] = I[t + 1];
  }
  return J;
}
