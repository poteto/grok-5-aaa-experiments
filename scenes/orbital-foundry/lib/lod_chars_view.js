//
import { weld } from './lod_cluster.js';

const BACK = -0.35; //
const PAD = 0.08; //

/* 
                                                                                                           
                                                                                             
                                                                                                                 
 */
export function coverage(C, base, S, pose, twoSided = false) {
  const n = base.n,
    P = base.positions,
    N = base.normals,
    I = base.indices,
    K = C.K;
  const px = new Float32Array(n).fill(Infinity);
  const W = weld({ positions: P, indices: I, weldTolerance: 1e-5 });
  //
  const G = new Float32Array(W.count * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) G[W.id[i] * 3 + k] += N[i * 3 + k];
  for (let g = 0; g < W.count * 3; g += 3) {
    const l = Math.hypot(G[g], G[g + 1], G[g + 2]);
    if (l > 1e-6) {
      G[g] /= l;
      G[g + 1] /= l;
      G[g + 2] /= l;
    }
  }
  const two = twoSided || !!C.doubleSided || sheet(P, I);
  const nb = C.bones.length,
    M = new Float64Array(nb * 12),
    used = new Uint8Array(nb);
  for (let i = 0; i < n; i++)
    for (let q = 0; q < K; q++) if (C.W[base.map[i] * K + q] > 0) used[C.J[base.map[i] * K + q]] = 1;
  const best = new Float32Array(W.count).fill(Infinity);
  let reach = 0; //
  for (const { v, st } of S) {
    const m = st.m,
      sc = Math.hypot(m[0], m[1], m[2]) || 1,
      Q = st.S ? null : pose(st);
    if (st.S)
      for (let b = 0; b < nb; b++)
        if (used[b]) {
          const s = b * 16,
            o = b * 12,
            T = st.S;
          for (let c = 0; c < 4; c++)
            for (let r = 0; r < 3; r++)
              M[o + c * 3 + r] =
                m[r] * T[s + c * 4] +
                m[4 + r] * T[s + c * 4 + 1] +
                m[8 + r] * T[s + c * 4 + 2] +
                (c === 3 ? m[12 + r] : 0);
        }
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity;
    const e = v.pos,
      f = v.fwd,
      R = v.right,
      U = v.up,
      ty = v.tanY * 1.15,
      tx = (ty * 16) / 9,
      k = v.tanY / 540 / sc;
    for (let g = 0; g < W.count; g++) {
      const i = W.src[g],
        a = i * 3;
      let x = 0,
        y = 0,
        z = 0,
        nx = 0,
        ny = 0,
        nz = 0;
      const gx = G[g * 3],
        gy = G[g * 3 + 1],
        gz = G[g * 3 + 2];
      if (st.S) {
        const px0 = P[a],
          py0 = P[a + 1],
          pz0 = P[a + 2],
          j0 = base.map[i] * K;
        for (let q = 0; q < K; q++) {
          const w = C.W[j0 + q];
          if (!(w > 0)) continue;
          const o = C.J[j0 + q] * 12;
          nx += w * (M[o] * gx + M[o + 3] * gy + M[o + 6] * gz);
          ny += w * (M[o + 1] * gx + M[o + 4] * gy + M[o + 7] * gz);
          nz += w * (M[o + 2] * gx + M[o + 5] * gy + M[o + 8] * gz);
          x += w * (M[o] * px0 + M[o + 3] * py0 + M[o + 6] * pz0 + M[o + 9]);
          y += w * (M[o + 1] * px0 + M[o + 4] * py0 + M[o + 7] * pz0 + M[o + 10]);
          z += w * (M[o + 2] * px0 + M[o + 5] * py0 + M[o + 8] * pz0 + M[o + 11]);
        }
      } else {
        const Z = Q || P,
          a0 = Z[a],
          b0 = Z[a + 1],
          c0 = Z[a + 2];
        x = m[0] * a0 + m[4] * b0 + m[8] * c0 + m[12];
        y = m[1] * a0 + m[5] * b0 + m[9] * c0 + m[13];
        z = m[2] * a0 + m[6] * b0 + m[10] * c0 + m[14];
        nx = m[0] * gx + m[4] * gy + m[8] * gz;
        ny = m[1] * gx + m[5] * gy + m[9] * gz;
        nz = m[2] * gx + m[6] * gy + m[10] * gz;
      }
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
      const dx = x - e[0],
        dy = y - e[1],
        dz = z - e[2],
        fz = dx * f[0] + dy * f[1] + dz * f[2];
      if (fz < -PAD) continue;
      const lim = fz > 0 ? fz : 0;
      if (
        Math.abs(dx * R[0] + dy * R[1] + dz * R[2]) > lim * tx + PAD ||
        Math.abs(dx * U[0] + dy * U[1] + dz * U[2]) > lim * ty + PAD
      )
        continue;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
      if (!two && Q == null) {
        const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (l > 1e-6 && -(nx * dx + ny * dy + nz * dz) / (l * d) < BACK) continue;
      }
      const p = Math.max(d, 0.05) * k;
      if (p < best[g]) best[g] = p;
    }
    if (W.count) {
      const cx = (x0 + x1) / 2 - e[0],
        cy = (y0 + y1) / 2 - e[1],
        cz = (z0 + z1) / 2 - e[2],
        r = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + PAD,
        fz = cx * f[0] + cy * f[1] + cz * f[2];
      if (
        fz > -r &&
        Math.abs(cx * R[0] + cy * R[1] + cz * R[2]) <= Math.max(fz, 0) * tx + r * 1.5 &&
        Math.abs(cx * U[0] + cy * U[1] + cz * U[2]) <= Math.max(fz, 0) * ty + r * 1.5
      ) {
        const g = st.S ? r * 0.25 : 0.02; //
        const d = Math.hypot(
          Math.max(x0 - g - e[0], 0, e[0] - x1 - g),
          Math.max(y0 - g - e[1], 0, e[1] - y1 - g),
          Math.max(z0 - g - e[2], 0, e[2] - z1 - g),
        );
        reach = Math.max(reach, (540 / v.tanY / Math.max(d, 0.02)) * sc);
      }
    }
  }
  //
  const out = best.slice();
  for (let t = 0; t < I.length; t += 3) {
    const a = W.id[I[t]],
      b = W.id[I[t + 1]],
      c = W.id[I[t + 2]],
      s = Math.min(best[a], best[b], best[c]);
    if (s < Infinity) {
      if (!(best[a] < Infinity) && s < out[a]) out[a] = s;
      if (!(best[b] < Infinity) && s < out[b]) out[b] = s;
      if (!(best[c] < Infinity) && s < out[c]) out[c] = s;
    }
  }
  let min = Infinity,
    seen = 0;
  for (let i = 0; i < n; i++) {
    const p = (px[i] = out[W.id[i]]);
    if (p < Infinity) {
      seen++;
      if (p < min) min = p;
    }
  }
  return { px, min, share: n ? seen / n : 0, reach, id: W.id, count: W.count, two };
}

//
function sheet(P, I) {
  let sx = 0,
    sy = 0,
    sz = 0,
    tot = 0;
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
    sx += x;
    sy += y;
    sz += z;
    tot += Math.sqrt(x * x + y * y + z * z);
  }
  return tot > 0 && Math.sqrt(sx * sx + sy * sy + sz * sz) > tot * 0.8;
}

/*                                                                              */
export function fadeOf(cov, I) {
  const { id, count, px } = cov;
  let w = new Float32Array(count);
  for (let i = 0; i < px.length; i++) w[id[i]] = px[i] < Infinity ? 1 : 0;
  const open = w.slice();
  for (let pass = 0; pass < 3; pass++) {
    const s = new Float32Array(count),
      c = new Float32Array(count);
    for (let t = 0; t < I.length; t += 3) {
      const a = id[I[t]],
        b = id[I[t + 1]],
        d = id[I[t + 2]];
      s[a] += w[b] + w[d];
      s[b] += w[a] + w[d];
      s[d] += w[a] + w[b];
      c[a] += 2;
      c[b] += 2;
      c[d] += 2;
    }
    const o = new Float32Array(count);
    for (let g = 0; g < count; g++) o[g] = open[g] ? Math.min(w[g], c[g] ? (s[g] / c[g]) * 1.25 : w[g]) : 0;
    w = o;
  }
  return Float32Array.from(px, (_, i) => w[id[i]]);
}

/*                                                                                                 */
export function fieldOf(base, vals, none = Infinity) {
  const P = base.positions,
    n = base.n,
    b = base.box,
    ext = [0, 1, 2].map((k) => b.max[k] - b.min[k]);
  const cell = Math.max(base.edge() * 0.75, Math.max(...ext) / 64, 1e-4),
    R = 2;
  const dim = ext.map((e) => Math.floor(e / cell) + 1 + 2 * R),
    [nx, ny, nz] = dim,
    nc = nx * ny * nz,
    lo = b.min.map((v) => v - R * cell),
    inv = 1 / cell;
  const G = new Float32Array(nc).fill(none),
    D = new Float32Array(nc).fill(Infinity);
  for (let i = 0; i < n; i++) {
    const x = (P[i * 3] - lo[0]) * inv,
      y = (P[i * 3 + 1] - lo[1]) * inv,
      z = (P[i * 3 + 2] - lo[2]) * inv,
      a = x | 0,
      c = y | 0,
      d = z | 0,
      v = vals[i];
    for (let k = d - R; k <= d + R; k++)
      for (let j = c - R; j <= c + R; j++) {
        const ez = k + 0.5 - z,
          ey = j + 0.5 - y,
          h = (k * ny + j) * nx;
        for (let q = a - R; q <= a + R; q++) {
          const ex = q + 0.5 - x,
            e = ex * ex + ey * ey + ez * ez;
          if (e < D[h + q]) {
            D[h + q] = e;
            G[h + q] = v;
          }
        }
      }
  }
  return (x, y, z) => {
    const a = Math.floor((x - lo[0]) * inv),
      c = Math.floor((y - lo[1]) * inv),
      d = Math.floor((z - lo[2]) * inv);
    return a < 0 || c < 0 || d < 0 || a >= nx || c >= ny || d >= nz ? none : G[(d * ny + c) * nx + a];
  };
}
