//
//
//
//
import { clamp, sat, ss, mix, blur, norm, noise } from './ledge/kit.js';
import { LAND } from '../../world/geo/chasm-land.js';
import { decodeSheet, decode, layout, pack, layers, PLINTHS, plinthFrame } from './chasm-land-map.js';
import { grainTile } from './chasm-land-grain.js';
import { unwrap, NW } from './chasm-land-wrap.js';
import { buildCrags, hideBehind, joinCrags } from './flint-gorge-crag.js';
import { clearCut, cutTop, cutLight } from './flint-gorge-cut.js';
import { trimCrags } from './scarp4/scarp-alt-ground.js';
import { graftCrags } from './scarp4/scarp-alt-rock.js';
import { seated } from './scarp4/mix-drop-seat.js';
import { trimJoin, trimJoinCrags } from './scarp4/mix-join-ground.js';

const hyp = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z);

//
function skin(site, H, mask, g, Lof) {
  const { nx, nz, cell } = site,
    st = Math.max(1, Math.round(g / cell)),
    gx = Math.floor((nx - 1) / st),
    gz = Math.floor((nz - 1) / st);
  let P = new Float64Array(3 << 19),
    I = new Int32Array(3 << 20),
    np = 0,
    ni = 0;
  const id = new Int32Array((gx + 1) * (gz + 1)).fill(-1);
  const push = (x, y, z) => {
    if (3 * np + 3 > P.length) {
      const Q = new Float64Array(P.length * 2);
      Q.set(P);
      P = Q;
    }
    const o = 3 * np;
    P[o] = x;
    P[o + 1] = y;
    P[o + 2] = z;
    return np++;
  };
  const vert = (i, j) => {
    const c = j * (gx + 1) + i;
    if (id[c] < 0) id[c] = push(site.X(i * st), H[j * st * nx + i * st], site.Z(j * st));
    return id[c];
  };
  for (let j = 0; j < gz; j++)
    for (let i = 0; i < gx; i++) {
      const k = j * st * nx + i * st;
      if (Math.max(mask[k], mask[k + st], mask[k + st * nx], mask[k + st * nx + st]) < 0.4) continue;
      const a = vert(i, j),
        b = vert(i + 1, j),
        c = vert(i, j + 1),
        d = vert(i + 1, j + 1);
      if (Math.abs(P[a * 3 + 1] - P[d * 3 + 1]) < Math.abs(P[b * 3 + 1] - P[c * 3 + 1])) {
        I[ni++] = a;
        I[ni++] = d;
        I[ni++] = b;
        I[ni++] = a;
        I[ni++] = c;
        I[ni++] = d;
      } else {
        I[ni++] = a;
        I[ni++] = c;
        I[ni++] = b;
        I[ni++] = b;
        I[ni++] = c;
        I[ni++] = d;
      }
    }
  let lim = new Float32Array(1 << 19),
    O = new Int32Array(3 << 20);
  //
  let head = new Int32Array(1 << 19),
    mk = new Int32Array(1 << 18),
    mn = new Int32Array(1 << 18),
    mv = new Int32Array(1 << 18),
    nm = 0;
  const Hold = site.Hold;
  let seen = 0;
  for (let round = 0; round < 8; round++) {
    const nv = np;
    let no = 0;
    nm = 0;
    if (lim.length < nv) {
      const l2 = new Float32Array(nv * 2);
      l2.set(lim);
      lim = l2;
      head = new Int32Array(nv * 2);
    }
    if (O.length < ni * 4) O = new Int32Array(ni * 4);
    if (mk.length < ni / 2) {
      mk = new Int32Array(ni);
      mn = new Int32Array(ni);
      mv = new Int32Array(ni);
    }
    for (let v = seen; v < nv; v++) lim[v] = Lof(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
    seen = nv;
    head.fill(-1, 0, nv);
    const L = lim,
      HD = head,
      MK = mk,
      MN = mn,
      MV = mv;
    const sp = (a, b) => {
      const A = a * 3,
        B = b * 3,
        ax = P[A],
        ay = P[A + 1],
        az = P[A + 2],
        bx = P[B],
        by = P[B + 1],
        bz = P[B + 2];
      const dx = ax - bx,
        dy = ay - by,
        dz = az - bz,
        l = L[a] < L[b] ? L[a] : L[b];
      if (dx * dx + dy * dy + dz * dz < l * l * 1.9) return -1;
      const lo = a < b ? a : b,
        hi = a < b ? b : a;
      for (let e = HD[lo]; e >= 0; e = MN[e]) if (MK[e] === hi) return MV[e];
      const x = (ax + bx) / 2,
        z = (az + bz) / 2,
        ym = (ay + by) / 2;
      const s = Math.min(1, Math.max(0, (Math.abs(dy) / (Math.sqrt(dx * dx + dz * dz) + 1e-3) - 1.5) / 2));
      const m = push(x, mix(site.at(H, x, z), ym, s * (1 - Hold[site.k(x, z)])), z);
      MK[nm] = hi;
      MV[nm] = m;
      MN[nm] = HD[lo];
      HD[lo] = nm++;
      return m;
    };
    for (let t = 0; t < ni; t += 3) {
      let a = I[t],
        b = I[t + 1],
        c = I[t + 2],
        ab = sp(a, b),
        bc = sp(b, c),
        ca = sp(c, a);
      const n = (ab >= 0) + (bc >= 0) + (ca >= 0);
      if (n === 0) {
        O[no++] = a;
        O[no++] = b;
        O[no++] = c;
        continue;
      }
      if (n === 3) {
        O[no++] = a;
        O[no++] = ab;
        O[no++] = ca;
        O[no++] = ab;
        O[no++] = b;
        O[no++] = bc;
        O[no++] = ca;
        O[no++] = bc;
        O[no++] = c;
        O[no++] = ab;
        O[no++] = bc;
        O[no++] = ca;
        continue;
      }
      while (n === 1 ? ab < 0 : ab < 0 || bc < 0) {
        const t0 = a;
        a = b;
        b = c;
        c = t0;
        const m0 = ab;
        ab = bc;
        bc = ca;
        ca = m0;
      }
      if (n === 1) {
        O[no++] = a;
        O[no++] = ab;
        O[no++] = c;
        O[no++] = ab;
        O[no++] = b;
        O[no++] = c;
      } else {
        O[no++] = ab;
        O[no++] = b;
        O[no++] = bc;
        O[no++] = a;
        O[no++] = ab;
        O[no++] = bc;
        O[no++] = a;
        O[no++] = bc;
        O[no++] = c;
      }
    }
    const t = I;
    I = O;
    O = t;
    ni = no;
    if (!nm) break;
  }
  return { P: new Float32Array(P.subarray(0, 3 * np)), I: I.slice(0, ni), np, nt: ni / 3 };
}
function topo(S) {
  const { I, np } = S,
    n = I.length,
    cnt = new Int32Array(np + 1);
  for (let i = 0; i < n; i++) cnt[I[i] + 1]++;
  for (let i = 0; i < np; i++) cnt[i + 1] += cnt[i];
  const adj = new Int32Array(n),
    nb = new Int32Array(n),
    fill = cnt.slice(0, np);
  for (let i = 0; i < n; i += 3) {
    const a = I[i],
      b = I[i + 1],
      c = I[i + 2];
    let e = fill[a]++;
    adj[e] = i;
    nb[e] = b;
    e = fill[b]++;
    adj[e] = i + 1;
    nb[e] = c;
    e = fill[c]++;
    adj[e] = i + 2;
    nb[e] = a;
  }
  const rim = new Uint8Array(np);
  for (let a = 0; a < np; a++)
    for (let f = cnt[a], f1 = cnt[a + 1]; f < f1; f++) {
      const b = nb[f];
      if (rim[a] && rim[b]) continue;
      let tw = false;
      for (let e = cnt[b], e1 = cnt[b + 1]; e < e1; e++)
        if (nb[e] === a) {
          tw = true;
          break;
        }
      if (!tw) rim[a] = rim[b] = 1;
    }
  Object.assign(S, { cnt, adj, rim, nb });
}
function faceN(P, I, unit) {
  const FN = new Float32Array(I.length);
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
    let x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    if (unit) {
      const l = hyp(x, y, z) || 1;
      x /= l;
      y /= l;
      z /= l;
    }
    FN[t] = x;
    FN[t + 1] = y;
    FN[t + 2] = z;
  }
  return FN;
}
const unit = (A) => {
  for (let o = 0; o < A.length; o += 3) {
    const l = hyp(A[o], A[o + 1], A[o + 2]) || 1;
    A[o] /= l;
    A[o + 1] /= l;
    A[o + 2] /= l;
  }
  return A;
};
function vertN(S) {
  const FN = faceN(S.P, S.I, false),
    D = new Float32Array(S.np * 3);
  for (let i = 0; i < S.I.length; i++) {
    const v = S.I[i] * 3,
      t = i - (i % 3);
    D[v] += FN[t];
    D[v + 1] += FN[t + 1];
    D[v + 2] += FN[t + 2];
  }
  return unit(D);
}
function smooth(S, A, it, lam = 1, w = 3, lock) {
  const { np, cnt, nb } = S;
  let B = new Float32Array(A.length),
    C = A;
  for (let r = 0; r < it; r++) {
    if (w === 3)
      for (let v = 0; v < np; v++) {
        const e0 = cnt[v],
          e1 = cnt[v + 1],
          o = v * 3;
        if (e0 === e1 || (lock && lock[v])) {
          B[o] = C[o];
          B[o + 1] = C[o + 1];
          B[o + 2] = C[o + 2];
          continue;
        }
        let x = 0,
          y = 0,
          z = 0;
        for (let e = e0; e < e1; e++) {
          const q = nb[e] * 3;
          x += C[q];
          y += C[q + 1];
          z += C[q + 2];
        }
        const k = 1 / (e1 - e0);
        B[o] = C[o] + (x * k - C[o]) * lam;
        B[o + 1] = C[o + 1] + (y * k - C[o + 1]) * lam;
        B[o + 2] = C[o + 2] + (z * k - C[o + 2]) * lam;
      }
    else if (w === 1)
      for (let v = 0; v < np; v++) {
        const e0 = cnt[v],
          e1 = cnt[v + 1];
        if (e0 === e1 || (lock && lock[v])) {
          B[v] = C[v];
          continue;
        }
        let s = 0;
        for (let e = e0; e < e1; e++) s += C[nb[e]];
        B[v] = C[v] + (s / (e1 - e0) - C[v]) * lam;
      }
    else
      for (let v = 0; v < np; v++) {
        const e0 = cnt[v],
          e1 = cnt[v + 1],
          o = v * w;
        if (e0 === e1 || (lock && lock[v])) {
          for (let c = 0; c < w; c++) B[o + c] = C[o + c];
          continue;
        }
        for (let c = 0; c < w; c++) {
          let s = 0;
          for (let e = e0; e < e1; e++) s += C[nb[e] * w + c];
          B[o + c] = C[o + c] + (s / (e1 - e0) - C[o + c]) * lam;
        }
      }
    const t = C;
    C = B;
    B = t;
  }
  if (C !== A) A.set(C);
  return A;
}
//
function openness(site, H) {
  const { nx, nz, cell, x0, z0 } = site;
  const st = Math.max(1, Math.round(2 / cell)),
    cx = Math.ceil(nx / st),
    cz = Math.ceil(nz / st),
    cc = cell * st;
  const C = new Float32Array(cx * cz),
    K = new Float32Array(cx * cz);
  for (let j = 0; j < cz; j++)
    for (let i = 0; i < cx; i++) C[j * cx + i] = H[Math.min(nz - 1, j * st) * nx + Math.min(nx - 1, i * st)];
  const steps = [1, 2, 3, 5, 8, 12, 18, 26],
    DI = [],
    DJ = [],
    DS = [];
  for (let d = 0; d < 8; d++)
    for (const s of steps) {
      DI.push(Math.round(Math.cos(d * 0.7854 + 0.3) * s));
      DJ.push(Math.round(Math.sin(d * 0.7854 + 0.3) * s));
      DS.push(1 / (s * cc));
    }
  for (let j = 0; j < cz; j++)
    for (let i = 0; i < cx; i++) {
      const h = C[j * cx + i] + 0.5;
      let v = 0;
      for (let d = 0, q = 0; d < 8; d++) {
        let m = 0;
        for (let s = 0; s < 8; s++, q++) {
          const ii = i + DI[q],
            jj = j + DJ[q];
          if (ii < 0 || jj < 0 || ii >= cx || jj >= cz) {
            q += 8 - s;
            break;
          }
          const t = (C[jj * cx + ii] - h) * DS[q];
          if (t > m) m = t;
        }
        v += 1 - m / Math.sqrt(1 + m * m);
      }
      K[j * cx + i] = v / 8;
    }
  //
  const b2 = Math.max(2, Math.round(6 / cell)),
    f = 2,
    hw = Math.ceil(nx / f),
    hh = Math.ceil(nz / f),
    Hc = new Float32Array(hw * hh);
  for (let j = 0; j < hh; j++) for (let i = 0; i < hw; i++) Hc[j * hw + i] = H[j * f * nx + i * f];
  const B1 = blur(H, nx, nz, Math.max(1, Math.round(1.5 / cell)), 1),
    B2 = blur(Hc, hw, hh, Math.round(b2 / f), 2);
  const at = (A, w, h, s, x, z) => {
    let fx = (x - x0) * s,
      fz = (z - z0) * s;
    fx = fx < 0 ? 0 : fx > w - 1.001 ? w - 1.001 : fx;
    fz = fz < 0 ? 0 : fz > h - 1.001 ? h - 1.001 : fz;
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * w + i;
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + w] * (1 - u) + A[k + w + 1] * u) * v;
  };
  const s1 = 1 / cell,
    s2 = 1 / (cell * f),
    s3 = 1 / cc;
  return {
    sky: (x, z) => at(K, cx, cz, s3, x, z),
    ao: (x, y, z, a, c) =>
      sat(
        1 -
          0.35 * Math.max(0, at(B1, nx, nz, s1, x + a * 1.2, z + c * 1.2) - y - 0.3) -
          0.06 * Math.max(0, at(B2, hw, hh, s2, x + a * 3, z + c * 3) - y),
      ),
  };
}
//
//
function around(P, np, size, it, use) {
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9;
  for (let o = 0; o < np * 3; o += 3) {
    const x = P[o],
      y = P[o + 1],
      z = P[o + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const inv = 1 / size;
  x0 -= 2 * size;
  y0 -= 2 * size;
  z0 -= 2 * size;
  const nx = (((x1 - x0) * inv) | 0) + 4,
    ny = (((y1 - y0) * inv) | 0) + 4,
    nz = (((z1 - z0) * inv) | 0) + 4,
    nxy = nx * ny,
    M = nxy * nz;
  let G = new Float32Array(M * 4),
    H = new Float32Array(M * 4);
  for (let o = 0; o < np * 3; o += 3) {
    const x = P[o] - x0,
      y = P[o + 1] - y0,
      z = P[o + 2] - z0,
      q = 4 * (((x * inv + 0.5) | 0) + ((y * inv + 0.5) | 0) * nx + ((z * inv + 0.5) | 0) * nxy);
    G[q] += x;
    G[q + 1] += y;
    G[q + 2] += z;
    G[q + 3] += 1;
  }
  const sx = 4,
    sy = 4 * nx,
    sz = 4 * nxy;
  for (let r = 0; r < it; r++)
    for (const st of [sx, sy, sz]) {
      for (let o = sz; o < (M - nxy) * 4; o++) H[o] = 0.6 * G[o] + 0.2 * (G[o - st] + G[o + st]);
      const t = G;
      G = H;
      H = t;
    }
  const out = new Float32Array(P);
  for (let v = 0; v < np; v++) {
    if (use[v]) continue;
    const o = v * 3,
      fx = (P[o] - x0) * inv,
      fy = (P[o + 1] - y0) * inv,
      fz = (P[o + 2] - z0) * inv,
      i = fx | 0,
      j = fy | 0,
      k = fz | 0,
      a = fx - i,
      b = fy - j,
      c = fz - k;
    const q = 4 * (i + j * nx + k * nxy);
    const w0 = (1 - a) * (1 - b) * (1 - c),
      w1 = a * (1 - b) * (1 - c),
      w2 = (1 - a) * b * (1 - c),
      w3 = a * b * (1 - c),
      w4 = (1 - a) * (1 - b) * c,
      w5 = a * (1 - b) * c,
      w6 = (1 - a) * b * c,
      w7 = a * b * c;
    const q1 = q + sy,
      q2 = q + sz,
      q3 = q2 + sy;
    const s =
      G[q + 3] * w0 +
      G[q + 7] * w1 +
      G[q1 + 3] * w2 +
      G[q1 + 7] * w3 +
      G[q2 + 3] * w4 +
      G[q2 + 7] * w5 +
      G[q3 + 3] * w6 +
      G[q3 + 7] * w7;
    if (s < 1e-4) continue;
    const is = 1 / s;
    out[o] =
      (G[q] * w0 +
        G[q + 4] * w1 +
        G[q1] * w2 +
        G[q1 + 4] * w3 +
        G[q2] * w4 +
        G[q2 + 4] * w5 +
        G[q3] * w6 +
        G[q3 + 4] * w7) *
        is +
      x0;
    out[o + 1] =
      (G[q + 1] * w0 +
        G[q + 5] * w1 +
        G[q1 + 1] * w2 +
        G[q1 + 5] * w3 +
        G[q2 + 1] * w4 +
        G[q2 + 5] * w5 +
        G[q3 + 1] * w6 +
        G[q3 + 5] * w7) *
        is +
      y0;
    out[o + 2] =
      (G[q + 2] * w0 +
        G[q + 6] * w1 +
        G[q1 + 2] * w2 +
        G[q1 + 6] * w3 +
        G[q2 + 2] * w4 +
        G[q2 + 6] * w5 +
        G[q3 + 2] * w6 +
        G[q3 + 6] * w7) *
        is +
      z0;
  }
  return out;
}
//
function ravineOut(x, z) {
  const R = LAND.ravine;
  let best = 1e9;
  for (let i = 0; i < R.length - 1; i++) {
    const a = R[i],
      b = R[i + 1],
      ex = b[0] - a[0],
      ez = b[2] - a[2],
      u = clamp(((x - a[0]) * ex + (z - a[2]) * ez) / (ex * ex + ez * ez), 0, 1);
    const d = hyp(x - a[0] - ex * u, z - a[2] - ez * u) - mix(a[3], b[3], u);
    if (d < best) best = d;
  }
  return best;
}
function rasterTop(site, P, I, top) {
  const { nx, nz, x0, z0, cell } = site,
    inv = 1 / cell;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ax = (P[a] - x0) * inv,
      az_ = (P[a + 2] - z0) * inv,
      bx = (P[b] - x0) * inv,
      bz = (P[b + 2] - z0) * inv,
      cx = (P[c] - x0) * inv,
      cz = (P[c + 2] - z0) * inv;
    const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 1e-3)),
      i1 = Math.min(nx - 1, Math.floor(Math.max(ax, bx, cx) + 1e-3)),
      j0 = Math.max(0, Math.ceil(Math.min(az_, bz, cz) - 1e-3)),
      j1 = Math.min(nz - 1, Math.floor(Math.max(az_, bz, cz) + 1e-3));
    if (i0 > i1 || j0 > j1) continue;
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az_ - cz);
    if (Math.abs(det) < 1e-9) continue;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const w0 = ((bz - cz) * (i - cx) + (cx - bx) * (j - cz)) / det,
          w1 = ((cz - az_) * (i - cx) + (ax - cx) * (j - cz)) / det,
          w2 = 1 - w0 - w1;
        if (w0 < -2e-3 || w1 < -2e-3 || w2 < -2e-3) continue;
        const y = w0 * P[a + 1] + w1 * P[b + 1] + w2 * P[c + 1],
          k = j * nx + i;
        if (y > top[k]) top[k] = y;
      }
  }
}

function viewPx(x, y, z) {
  let b = 0;
  for (const c of LAND.views) {
    const d = norm([c.q[0] - c.p[0], c.q[1] - c.p[1], c.q[2] - c.p[2]]),
      v = [x - c.p[0], y - c.p[1], z - c.p[2]],
      f = v[0] * d[0] + v[1] * d[1] + v[2] * d[2];
    if (f < 2) continue;
    const l = hyp(...v);
    if (f / l < 0.6) continue;
    b = Math.max(b, 540 / (f * Math.tan((c.f * Math.PI) / 360)));
  }
  return b;
}

//
const SEAT = [0, 150, 260, 330, 420, 540];
//
//
const ANCHORS = [
  [-24, 18, -66, 54],
  [0, 12, -77, 250],
  [64, 17, -70, 574],
  [52, 10, -75, 500],
];
const V0 = 120;
//
const COVER = { x0: -35.5, x1: -28.5, xm: -32, y0: -62.5, y1: -54.5, z: 20.9 };

//
function baseField(F, N, nx, nz, site) {
  const sm = blur(F.H, nx, nz, 4, 2),
    base = new Float32Array(N),
    HS = blur(site.Hold, nx, nz, 3, 2);
  for (let k = 0; k < N; k++)
    base[k] = mix(sm[k], F.H[k], Math.max(ss(0.3, 0.8, HS[k]), site.Hold[k] > 0.9 ? 1 : 0, 1 - ss(0.3, 0.8, F.gIn[k])));
  return { base, HS };
}

function lockField(HS, P, S, np, rim, site) {
  {
    const lk = new Uint8Array(np);
    for (let v = 0; v < np; v++) {
      const k = site.k(P[v * 3], P[v * 3 + 2]);
      lk[v] = rim[v] || site.Hold[k] > 0.5 || HS[k] > 0.6 ? 1 : 0;
    }
    smooth(S, P, 10, 0.6, 3, lk);
  }
}

function leanDirs(D, N0, P, np, site) {
  for (let v = 0; v < np; v++) {
    const o = v * 3,
      x = P[o],
      z = P[o + 2],
      e = 5;
    const gx = (site.at(site.H12, x + e, z) - site.at(site.H12, x - e, z)) / (2 * e),
      gz = (site.at(site.H12, x, z + e) - site.at(site.H12, x, z - e)) / (2 * e);
    const l = hyp(gx, 0.6, gz);
    D[o] = mix(N0[o], -gx / l, 0.5);
    D[o + 1] = mix(N0[o + 1], 0.6 / l, 0.5);
    D[o + 2] = mix(N0[o + 2], -gz / l, 0.5);
  }
}

function rimDist(I, P, adj, cnt, np, rim) {
  const rd = new Float32Array(np).fill(99);
  for (let v = 0; v < np; v++) if (rim[v]) rd[v] = 0;
  {
    //
    //
    const n = I.length,
      RUN = 192,
      nr = Math.ceil(n / RUN),
      live = new Uint8Array(nr);
    //
    const wake = (v) => {
      for (let e = cnt[v], e1 = cnt[v + 1]; e < e1; e++) live[(adj[e] / RUN) | 0] = 1;
    };
    for (let v = 0; v < np; v++) if (rim[v]) wake(v);
    const step = (a, b) => {
      const ra = rd[a],
        rb = rd[b];
      if (ra > 8 && rb > 8) return;
      const dx = P[a * 3] - P[b * 3],
        dy = P[a * 3 + 1] - P[b * 3 + 1],
        dz = P[a * 3 + 2] - P[b * 3 + 2],
        l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (ra + l < rb) {
        rd[b] = ra + l;
        if (rb > 8 && rd[b] <= 8) wake(b);
      } else if (rb + l < ra) {
        rd[a] = rb + l;
        if (ra > 8 && rd[a] <= 8) wake(a);
      }
    };
    for (let r = 0; r < 8; r++) {
      if (r & 1)
        for (let q = nr - 1; q >= 0; q--) {
          if (!live[q]) continue;
          for (let i = Math.min(n, (q + 1) * RUN) - 3; i >= q * RUN; i -= 3) {
            const a = I[i],
              b = I[i + 1],
              c = I[i + 2];
            step(c, a);
            step(b, c);
            step(a, b);
          }
        }
      else
        for (let q = 0; q < nr; q++) {
          if (!live[q]) continue;
          for (let i = q * RUN, e = Math.min(n, i + RUN); i < e; i += 3) {
            const a = I[i],
              b = I[i + 1],
              c = I[i + 2];
            step(a, b);
            step(b, c);
            step(c, a);
          }
        }
    }
  }
  return { rd };
}

function broadDisp(D, F, Lm, Lof, O, P, R, np, rd, rim, site) {
  const K = new Int32Array(np),
    T = new Float32Array(np),
    TB = new Float32Array(np),
    HD = new Float32Array(np),
    LOD = new Float64Array(np);
  const falls = [LAND.fall, LAND.lower],
    [sp0, sp1] = site.cross.span;
  const gain = O.gain || 1;
  for (let v = 0; v < np; v++) {
    const o = v * 3,
      x = P[o],
      y = P[o + 1],
      z = P[o + 2],
      k = (K[v] = site.k(x, z));
    const E = site.E[k],
      above = y - site.WY[k],
      dy = D[o + 1];
    const wall = 1 - ss(0.6, 0.88, dy);
    const edge = rim[v] ? 0 : ss(0.3, 4, rd[v] + (E < 6 ? 2.5 : 0));
    const hd = (HD[v] = site.Hold[k]);
    const sc = F.scree[k];
    let A = (site.at(F.amp, x, z) / 4.5) * gain;
    A = mix(A, 0.08, ss(0.2, 0.8, hd)) * edge * (1 - 0.8 * ss(0.3, 0.8, sc));
    for (let fi = 0; fi < 2; fi++) {
      const f = falls[fi],
        q = Math.max(f.z0 - 8 - z, z - f.z1 - 4, 0);
      A *= mix(ss(1, 8, Math.max(E, 0) + q), 1, 0.2);
    }
    A *= mix(0.15, 1, wall);
    const c = Lm.cell(x, z),
      d = Lm.id[c],
      d2 = Lm.id2[c],
      mw = Lm.mixw[c];
    const lod = (LOD[v] = Lof(x, y, z)),
      lv = lod < 1.2 ? 2 : 3;
    const u = Lm.U(d, x, z),
      w = Lm.V(d, x, y, z);
    let r = R.B.at(u, w, lv),
      rb = R.B.at(u, w, 4);
    if (mw > 0) {
      const u2 = Lm.U(d2, x, z),
        w2 = Lm.V(d2, x, y, z);
      r = mix(r, R.B.at(u2, w2, lv), mw);
      rb = mix(rb, R.B.at(u2, w2, 4), mw);
    }
    let t = r * A;
    //
    const inS =
      ss(sp0 - 2, sp0 + 2, site.S[k]) * (1 - ss(sp1 - 2, sp1 + 2, site.S[k])) * (1 - ss(14, 24, Math.abs(site.Lat[k])));
    const limO = 5 * A * mix(0.25, 1, ss(2, 14, E)) * (1 - 0.8 * inS),
      limI = mix(6 * A, Math.min(6 * A, 2.2), inS) * ss(-3, 3, above + 20 * ss(10, 25, E));
    t = clamp(t - 1.0 * inS * A, -limI, limO);
    let tb = clamp(rb * A - 1.0 * inS * A, -limI, limO);
    if (Math.abs(site.Lat[k]) < 30) {
      const c = Math.max(0.3, site.Rail[k] - 3 - y);
      t = Math.min(t, c);
      tb = Math.min(tb, c);
    }
    T[v] = t;
    TB[v] = tb;
  }
  for (let v = 0; v < np; v++) {
    const o = v * 3,
      t = T[v];
    P[o] += D[o] * t;
    P[o + 1] += D[o + 1] * t - 0.7 * (1 - ss(0, 2.5, rd[v]));
    P[o + 2] += D[o + 2] * t;
  }
  return { K, T, TB, HD, LOD, falls, sp0, sp1 };
}

function freeField(D, K, P0, S, falls, np, nx, nz, rd, rim, site, sp0, sp1) {
  const FREE = new Float32Array(np),
    WALL = new Float32Array(np);
  //
  const rc = 4,
    rw = Math.ceil((nx * site.cell) / rc) + 2,
    rh = Math.ceil((nz * site.cell) / rc) + 2,
    RO = new Float32Array(rw * rh);
  for (let j = 0; j < rh; j++)
    for (let i = 0; i < rw; i++) RO[j * rw + i] = ravineOut(site.x0 + i * rc, site.z0 + j * rc);
  for (let v = 0; v < np; v++) {
    const o = v * 3,
      x = P0[o],
      y = P0[o + 1],
      z = P0[o + 2],
      k = K[v];
    const sv = site.S[k],
      lv = site.Lat[k],
      al = Math.abs(lv),
      E = site.E[k],
      dy = D[o + 1];
    const wall = (WALL[v] = 1 - ss(0.55, 0.85, dy));
    if (rim[v] || E <= 0) continue;
    //
    const under = site.profAt(sv) - y,
      hh = site.halfAt(sv);
    const inS = ss(sp0 - 1, sp0 + 1.5, sv) * (1 - ss(sp1 - 1.5, sp1 + 1, sv));
    const held =
      (1 - ss(hh - 1, hh + 1.5, al)) *
      (1 - inS) *
      ss(site.cross.s0 - 6, site.cross.s0 - 2, sv) *
      (1 - ss(site.cross.s1, site.cross.s1 + 4, sv));
    const bear = held * Math.max(1 - wall, 1 - ss(1.5, 5, under));
    let f = (1 - bear) * ss(0.5, 4, rd[v]);
    if (f <= 0) continue;
    const fx = clamp((x - site.x0) / rc, 0, rw - 1.01),
      fz = clamp((z - site.z0) / rc, 0, rh - 1.01),
      ri = fx | 0,
      rj = fz | 0,
      rk = rj * rw + ri;
    f *= ss(4, 16, mix(mix(RO[rk], RO[rk + 1], fx - ri), mix(RO[rk + rw], RO[rk + rw + 1], fx - ri), fz - rj));
    f *= 1 - ss(site.cross.s1 - 16, site.cross.s1 - 4, sv);
    for (let fi = 0; fi < 2; fi++) {
      const fl = falls[fi],
        q = Math.max(fl.z0 - 10 - z, z - fl.z1 - 6, 0);
      f *= ss(2, 10, Math.max(E, 0) + q);
    }
    f *= ss(0, 4, E) * ss(0, 4, y - site.WY[k] + 20 * ss(10, 25, E));
    FREE[v] = f;
  }
  smooth(S, FREE, 1, 1, 1);
  for (let v = 0; v < np; v++) if (rim[v]) FREE[v] = 0;
  return { FREE, WALL };
}

function towerZone(FREE, K, P, WALL, np, site, sp0, sp1) {
  const ZN = new Float32Array(np),
    DEP = new Float32Array(np),
    ROOM = new Float32Array(np),
    ZL = new Uint8Array(np).fill(1);
  for (let v = 0; v < np; v++) {
    const k = K[v],
      sv = site.S[k],
      lv = site.Lat[k],
      y = P[v * 3 + 1];
    if (lv < -10 || lv > 46 || sv < -48 || sv > 106) continue;
    const zw = ss(-46, -34, sv) * (1 - ss(4, 8, sv)) * ss(0, 10, site.Edge[k]),
      ze = ss(46, 50, sv) * (1 - ss(90, 104, sv));
    const z = Math.max(zw, ze) * ss(-10, 2, lv) * (1 - ss(34, 44, lv));
    if (z <= 0) continue;
    //
    const lip = site.profAt(sv < 26 ? Math.min(sv, -3) : Math.max(sv, 57));
    DEP[v] = lip - y;
    ZN[v] = z * ss(0.5, 5, DEP[v]) * FREE[v] * mix(0.4, 1, WALL[v]);
    const inS = ss(sp0 - 4, sp0 + 1, sv) * (1 - ss(sp1 - 1, sp1 + 4, sv)) * (1 - ss(14, 26, Math.abs(lv)));
    ROOM[v] = mix(0.45, 1, ss(-1, 7, site.E[k] + 0.25 * Math.max(0, y - site.WY[k] - 6))) * (1 - 0.5 * inS);
    if (ZN[v] > 0.01) ZL[v] = 0;
  }
  return { ZN, DEP, ROOM, ZL };
}

//
//
function slack(F, K, WALL, ZN, np, site) {
  const IN = new Float32Array(np),
    ED = new Float32Array(np);
  for (let v = 0; v < np; v++) {
    const k = K[v],
      e = (ED[v] = ss(2, 12, site.Edge[k])),
      bare = e * WALL[v] * (1 - ss(0.1, 0.5, F.trees[k] + F.turf[k]));
    IN[v] = 0.15 + 0.7 * bare + 0.7 * ZN[v] * bare;
  }
  return { IN, ED };
}

function easeFlutes(D, DEP, ED, FREE, IN, K, P, ROOM, S, T, TB, WALL, ZN, np, site) {
  const Qs = new Float32Array(P),
    lk = new Uint8Array(np),
    W8 = new Float32Array(np);
  for (let v = 0; v < np; v++) {
    const o = v * 3,
      w = (W8[v] = FREE[v] * mix(0.35, 1, WALL[v]));
    lk[v] = w < 0.05 ? 1 : 0;
    if (lk[v]) continue;
    const dt = clamp((TB[v] - T[v]) * 1.0, -3, 3);
    Qs[o] += D[o] * dt;
    Qs[o + 1] += D[o + 1] * dt;
    Qs[o + 2] += D[o + 2] * dt;
  }
  //
  const Qb = around(Qs, np, 3.5, 1, lk);
  for (let v = 0; v < np; v++) {
    if (lk[v]) continue;
    const o = v * 3,
      b = 0.5 + 0.4 * ZN[v];
    Qs[o] += (Qb[o] - Qs[o]) * b;
    Qs[o + 1] += (Qb[o + 1] - Qs[o + 1]) * b;
    Qs[o + 2] += (Qb[o + 2] - Qs[o + 2]) * b;
  }
  smooth(S, Qs, 2, 0.8, 3, lk);
  const NZ = noise(4711),
    OUT = new Float32Array(np);
  for (let v = 0; v < np; v++) {
    if (lk[v]) continue;
    const o = v * 3,
      w = W8[v],
      z = ZN[v],
      dx = D[o],
      dy = D[o + 1],
      dz = D[o + 2];
    const ex = (Qs[o] - P[o]) * w,
      ey = (Qs[o + 1] - P[o + 1]) * w,
      ez = (Qs[o + 2] - P[o + 2]) * w,
      s = ex * dx + ey * dy + ez * dz;
    //
    const li = IN[v],
      lo = 1.3 + 0.5 * ED[v] + 1.2 * z,
      lim = s < 0 ? -li * Math.tanh(-s / li) : lo * Math.tanh(s / lo);
    const tx = ex - dx * s,
      ty = ey - dy * s,
      tz = ez - dz * s,
      tl = hyp(tx, ty, tz),
      tk = tl > 1e-4 ? (0.4 * Math.tanh(tl / 0.4)) / tl : 0;
    P[o] += dx * lim + tx * tk;
    P[o + 1] += dy * lim + ty * tk;
    P[o + 2] += dz * lim + tz * tk;
    if (z > 0) {
      //
      const k = K[v],
        sv = site.S[k],
        lv = site.Lat[k],
        west = sv < 26;
      const x = P[o],
        y = P[o + 1],
        zz = P[o + 2];
      const n1 = NZ.n3(x / 16, y / 22, zz / 16),
        n2 = NZ.n3(x / 7 + 40, y / 11, zz / 7);
      const mid = west ? -9.5 : 62,
        along = Math.abs(lv) > 13 ? (sv - mid) / 11 : lv / 15;
      const belly = Math.max(0, 1 - along * along);
      const dep = DEP[v] + 4 * n1;
      const flare = 0.5 * ss(2, 12, dep) + 2.4 * ss(10, 34, dep);
      OUT[v] =
        0.6 *
        z *
        ROOM[v] *
        Math.max(0, flare * (0.75 + 0.6 * n1) + 0.8 * belly * ss(6, 18, dep) + 0.8 * n2 * ss(4, 12, dep)) *
        ss(6, 16, west ? -18.6 - sv : sv - 71.1);
    }
  }
  smooth(S, OUT, 2, 0.8, 1);
  for (let v = 0; v < np; v++) {
    if (lk[v] || OUT[v] <= 0) continue;
    const o = v * 3,
      dx = D[o],
      dz = D[o + 2],
      hk = Math.min(1.3, 1 / Math.max(hyp(dx, dz), 0.5)) * OUT[v];
    P[o] += dx * hk;
    P[o + 2] += dz * hk;
    P[o + 1] += 0.25 * D[o + 1] * OUT[v];
  }
}

//
//
//
function shoulders(D, K, P, np, rd, site, O) {
  const NZ = noise(5233),
    gain = O.shoulder ?? 1;
  const NT = 72,
    ND = 30,
    D0 = -6,
    DS = 2;
  for (const [s0, s1, hb, g, , dir, spF, spR, bank] of PLINTHS) {
    const { sc, ha, c, ux, uz, vx, vz } = plinthFrame(site, s0, s1, dir);
    const R0 = 9,
      ca = ha - R0,
      cb = hb - R0;
    //
    const per = 4 * (ca + cb) + 2 * Math.PI * R0;
    const tOf = (a, b, ra, rb) => {
      //
      const an = Math.atan2(rb, ra); //
      let t;
      const qa = (Math.PI / 2) * R0;
      if (ra > 0 && rb === 0) t = b;
      else if (ra > 0 && rb > 0) t = cb + an * R0;
      else if (ra === 0 && rb > 0) t = cb + qa + (ca - a);
      else if (ra < 0 && rb > 0) t = cb + qa + 2 * ca + (an - Math.PI / 2) * R0;
      else if (ra < 0 && rb === 0) t = cb + 2 * qa + 2 * ca + (cb - b);
      else if (ra < 0) t = 3 * cb + 2 * qa + 2 * ca + (an + Math.PI) * R0;
      else if (ra === 0) t = 3 * cb + 3 * qa + 2 * ca + (a + ca);
      else t = 3 * cb + 3 * qa + 4 * ca + (an + Math.PI / 2) * R0;
      return t / per;
    };
    const idx = [],
      TA = [],
      TD = [],
      RA = [],
      RB = [],
      WT = [];
    const acc = new Float32Array(NT * ND),
      cnt = new Float32Array(NT * ND);
    const reach = 40;
    for (let v = 0; v < np; v++) {
      const o = v * 3,
        x = P[o] - c[0],
        z = P[o + 2] - c[2];
      if (x > reach || x < -reach || z > reach || z < -reach) continue;
      const a = x * ux + z * uz,
        b = x * vx + z * vz;
      const ra = a - clamp(a, -ca, ca),
        rb = b - clamp(b, -cb, cb),
        rr = hyp(ra, rb);
      if (rr < 3) continue;
      const d = rr - R0;
      if (d > 26) continue;
      const na = ra / rr,
        nb = rb / rr,
        y = P[o + 1],
        dep = g - y;
      if (dep < D0 - 4) continue;
      //
      const face = ss(-0.9, -0.2, nb) * (1 - ss(0.1, 0.8, -na) * (1 - ss(0.3, 0.8, nb)));
      const w = face * (1 - ss(ha - 2, ha + 9, -a)) * ss(-12, -2, b + 8 * (1 - ss(0.3, 0.7, na)));
      if (w <= 0.001) continue;
      const t = tOf(a, b, ra, rb);
      idx.push(v);
      TA.push(t);
      TD.push(d);
      RA.push(na);
      RB.push(nb);
      WT.push(w);
      const ph = t * per;
      const n1 = NZ.n2(ph / 11 + sc, 3.1),
        n2 = NZ.n2(ph / 4.5 + sc, 17.3);
      //
      const L =
        bank * clamp(0.7 + 1.1 * n1 + 0.35 * n2, 0.2, 1.25) * gain +
        0.3 * sat(2 * Math.min(Math.abs(na), Math.abs(nb)));
      const lift = L * ss(-6, -3, d) * (1 - ss(1.5, 8, d)) * (1 - ss(0, 18, dep)) * ss(D0 - 4, D0 + 2, dep) * w;
      P[o + 1] = y + lift;
      const dep2 = dep - lift;
      if (D[o + 1] < 0.6 && d < 12) {
        const ti = ((Math.floor(t * NT) % NT) + NT) % NT,
          di = clamp(Math.floor((dep2 - D0) / DS), 0, ND - 1);
        acc[ti * ND + di] += d;
        cnt[ti * ND + di] += 1;
      }
    }
    //
    let M = new Float32Array(NT * ND),
      C = new Float32Array(NT * ND);
    for (let i = 0; i < NT * ND; i++)
      if (cnt[i] > 0) {
        M[i] = acc[i] / cnt[i];
        C[i] = 1;
      }
    const spreadT = (A, Wt, it) => {
      let A2 = new Float32Array(A.length),
        W2 = new Float32Array(A.length);
      for (let r = 0; r < it; r++) {
        for (let i = 0; i < NT; i++)
          for (let j = 0; j < ND; j++) {
            const k = i * ND + j,
              kl = ((i + NT - 1) % NT) * ND + j,
              kr = ((i + 1) % NT) * ND + j,
              ku = j > 0 ? k - 1 : k,
              kd = j < ND - 1 ? k + 1 : k;
            A2[k] = 0.4 * A[k] + 0.15 * (A[kl] + A[kr] + A[ku] + A[kd]);
            W2[k] = 0.4 * Wt[k] + 0.15 * (Wt[kl] + Wt[kr] + Wt[ku] + Wt[kd]);
          }
        [A, A2] = [A2, A];
        [Wt, W2] = [W2, Wt];
      }
      return [A, Wt];
    };
    const [Ms, Cs] = spreadT(M, C, 8);
    //
    const info = [];
    for (let i = 0; i < NT; i++) {
      let t = ((i + 0.5) / NT) * per;
      const qa = (Math.PI / 2) * R0;
      let a, b, na, nb;
      const seg = (l) => {
        if (t < l) return true;
        t -= l;
        return false;
      };
      if (seg(cb, 1)) {
        a = ca;
        b = t;
        na = 1;
        nb = 0;
      } else if (seg(qa, 2)) {
        a = ca;
        b = cb;
        na = Math.cos(t / R0);
        nb = Math.sin(t / R0);
      } else if (seg(2 * ca, 3)) {
        a = ca - t;
        b = cb;
        na = 0;
        nb = 1;
      } else if (seg(qa, 4)) {
        a = -ca;
        b = cb;
        na = -Math.sin(t / R0);
        nb = Math.cos(t / R0);
      } else if (seg(2 * cb, 5)) {
        a = -ca;
        b = cb - t;
        na = -1;
        nb = 0;
      } else if (seg(qa, 6)) {
        a = -ca;
        b = -cb;
        na = -Math.cos(t / R0);
        nb = -Math.sin(t / R0);
      } else if (seg(2 * ca, 7)) {
        a = -ca + t;
        b = -cb;
        na = 0;
        nb = -1;
      } else if (seg(qa, 8)) {
        a = ca;
        b = -cb;
        na = Math.sin(t / R0);
        nb = -Math.cos(t / R0);
      } else {
        a = ca;
        b = -cb + t;
        na = 1;
        nb = 0;
      }
      const pa = a + na * R0,
        pb = b + nb * R0,
        wx = c[0] + pa * ux + pb * vx,
        wz = c[2] + pa * uz + pb * vz;
      const E = site.at(site.E, wx, wz);
      //
      const wx2 = wx + 4 * (na * ux + nb * vx),
        wz2 = wz + 4 * (na * uz + nb * vz),
        E2 = site.at(site.E, wx2, wz2);
      const room = E2 < E - 0.5 ? (E * 4) / (E - E2) : 60;
      info.push({ pa, pb, na, nb, room: Math.min(room, 60), ph: ((i + 0.5) / NT) * per });
    }
    const PUSH = new Float32Array(NT * ND),
      ONE = new Float32Array(NT * ND).fill(1);
    for (let i = 0; i < NT; i++) {
      const I = info[i],
        riv = sat(I.na * 1.5),
        sp = mix(spF, spR, riv) * gain;
      //
      const along = riv > 0.5 ? (I.pb - 3) / (hb + 2) : (I.pa + 1) / (ha + 3);
      const corner = sat(2 * Math.min(Math.abs(I.na), Math.abs(I.nb)));
      const full = mix(1.15, 0.75, corner) * (0.9 + 0.25 * Math.max(0, 1 - along * along));
      const n1 = NZ.n2(I.ph / 13 + sc, 40.5);
      const most = Math.max(mix(3, 1.5, riv), Math.min(sp + 1, I.room * 0.6 + 0.5));
      //
      let m0 = 0,
        w0 = 0;
      for (let j = 4; j < 10; j++) {
        m0 += Ms[i * ND + j];
        w0 += Cs[i * ND + j];
      }
      m0 = w0 > 0.05 ? m0 / w0 : 0;
      const lead = clamp(0.8 + 1.8 * corner - m0, -0.5, mix(4.0, 2.5, riv));
      const reachD = Math.min(sp * full * (1 + 0.3 * n1), most);
      for (let j = 0; j < ND; j++) {
        const k = i * ND + j,
          dep = D0 + (j + 0.5) * DS,
          q = Math.max(0, dep + 2.5);
        const n3 = NZ.n2(I.ph / 10 + sc + 100, dep / 16);
        //
        let s =
          (lead + mix(1.2, 0.3, riv)) * (1 - Math.exp(-q / 5)) +
          reachD * Math.pow(sat((q - 4) / 38), mix(1.0, 1.1, riv)) +
          1.0 * n3 * ss(6, 16, q);
        //
        if (Cs[k] > 0.05) {
          const m = Ms[k] / Cs[k],
            line = m0 + 0.12 * Math.max(0, dep - 6);
          s += clamp((line - m) * 0.6, -2.0, mix(1.5, 0.5, riv)) * ss(4, 10, q);
        }
        PUSH[k] = clamp(s, -1, most + Math.max(0, lead));
      }
    }
    const [PS] = spreadT(PUSH, ONE, 5);
    for (let n = 0; n < idx.length; n++) {
      const v = idx[n],
        o = v * 3,
        d = TD[n],
        dep = g - P[o + 1];
      const ft = TA[n] * NT - 0.5,
        fd = clamp((dep - D0) / DS - 0.5, 0, ND - 1.001);
      const i0 = Math.floor(ft),
        j0 = fd | 0,
        fa = ft - i0,
        fb = fd - j0,
        ia = (i0 + NT) % NT,
        ib = (ia + 1) % NT;
      const at = (A) =>
        mix(mix(A[ia * ND + j0], A[ib * ND + j0], fa), mix(A[ia * ND + j0 + 1], A[ib * ND + j0 + 1], fa), fb);
      const cs = at(Cs),
        m = cs > 0.02 ? at(Ms) / cs : 0;
      let s = at(PS) * WT[n];
      //
      s *= ss(-6, -3.5, d) * (1 - ss(Math.max(m, 2) + 1, Math.max(m, 2) + 17, d)) * ss(D0 - 4, D0 + 1, dep);
      s *= ss(0, 3, rd[v] + (P[o + 1] < site.WY[K[v]] - 1 ? 3 : 0));
      const na = RA[n],
        nb = RB[n];
      //
      let sa = na * s;
      const sb = nb * s;
      if (sa > 0) {
        const cap = mix(2.6, 0.15, ss(2, 14, dep));
        sa = cap * Math.tanh(sa / cap);
      }
      P[o] += sa * ux + sb * vx;
      P[o + 2] += sa * uz + sb * vz;
    }
  }
}

function coverTongue(P, np, rim) {
  const COV = new Float32Array(np);
  for (let v = 0; v < np; v++) {
    const o = v * 3,
      x = P[o],
      y = P[o + 1],
      z = P[o + 2];
    if (x < COVER.x0 - 8 || x > COVER.x1 + 8 || y < COVER.y0 - 10 || y > COVER.y1 + 12 || z < COVER.z - 12 || rim[v])
      continue;
    const out = hyp(Math.max(COVER.x0 - x, x - COVER.x1, 0), Math.max(COVER.y0 - y, (y - COVER.y1) * 0.8, 0));
    const w = 1 - ss(0.5, 8, out);
    if (w <= 0) continue;
    //
    const front =
      COVER.z +
      1.2 -
      0.12 * (y - COVER.y0) * (y > COVER.y1 ? 1 : 0.3) -
      0.03 * (x - COVER.xm) * (x - COVER.xm) -
      0.5 * Math.max(0, out - 0.5);
    const dz = clamp(front - z, 0, 4.5) * w * ss(COVER.z - 12, COVER.z - 7, z);
    P[o + 2] += dz;
    COV[v] = w;
  }
  return { COV };
}

function cageDirs(D, U, np) {
  const NS = U.NS,
    D2 = new Float32Array(np * 3);
  for (let i = 0; i < np * 3; i++) D2[i] = NS[i] + 0.6 * D[i];
  unit(D2);
  return { D2 };
}

function anchor(K, P, U, site) {
  const done = new Set(),
    AN = ANCHORS,
    best = AN.map(() => 1e9),
    bi = AN.map(() => -1);
  for (let i = 0; i < U.n; i++) {
    const v = U.vert[i],
      k = K[v],
      sv = site.S[k];
    if (sv < -40 || sv > 80 || U.gf[U.patch[i]] >= NW) continue;
    const lv = site.Lat[k],
      y = P[v * 3 + 1];
    for (let q = 0; q < AN.length; q++) {
      const a = AN[q],
        d = Math.abs(sv - a[0]) + Math.abs(y - a[2]) + Math.abs(lv - a[1]);
      if (d < best[q]) {
        best[q] = d;
        bi[q] = i;
      }
    }
  }
  AN.forEach((a, q) => {
    const i = bi[q];
    if (i >= 0 && best[q] < 12 && !done.has(U.patch[i])) {
      done.add(U.patch[i]);
      U.shift(U.patch[i], a[3] - U.uv[2 * i], P[U.vert[i] * 3 + 1] + V0 - U.uv[2 * i + 1]);
    }
  });
}

function crags(COV, D2, F, FREE, IN, K, LOD, O, P, R, ROOM, S, U, WALL, ZL, ZN, np, rim, site, sp0, sp1) {
  const RL = new Float32Array(np),
    RW = new Float32Array(np),
    TR = new Float32Array(np),
    crag = O.crag ?? 0.8,
    zg = 1.0;
  for (let i = 0; i < U.n; i++) {
    const v = U.vert[i];
    if (U.gf[U.patch[i]] >= NW || FREE[v] * WALL[v] < 0.01) continue;
    const u = U.uv[2 * i],
      w = U.uv[2 * i + 1];
    const r = R.at(u, w, LOD[v] < 1.2 ? 3 : 4);
    RL[v] += r;
    RW[v]++;
    //
    if (!ZL[v])
      TR[v] +=
        Math.max(R.att(R.moss, u, w), R.att(R.dmg, u, w), R.att(R.dmg, u, w - 0.7)) *
        sat(0.5 + (R.at(u, w - 2, 4) - R.at(u, w + 2, 4)) * 0.6);
  }
  const AM = new Float32Array(np),
    OUT = new Float32Array(np);
  for (let v = 0; v < np; v++) {
    if (FREE[v] * WALL[v] <= 0) {
      ZN[v] = 0;
      TR[v] = 0;
      continue;
    }
    const o = v * 3,
      k = K[v],
      sv = site.S[k],
      al = Math.abs(site.Lat[k]);
    const inS = ss(sp0 - 4, sp0 + 1, sv) * (1 - ss(sp1 - 1, sp1 + 4, sv)) * (1 - ss(14, 26, al));
    const a = FREE[v] * WALL[v] * (1 - 0.6 * ss(0.3, 0.8, F.scree[k]));
    const r = RW[v] ? RL[v] / RW[v] : 0,
      li = IN[v] * 0.8;
    let t = (r * crag + 0.4) * a;
    if (t < 0) t *= 1 - COV[v];
    if (t > 0) t *= 1 - 0.6 * inS;
    else t *= 1 - 0.4 * inS;
    //
    if (t < 0) t *= mix(0.25, 1, ss(3, 10, site.profAt(sv) - P[o + 1]) + ss(20, 30, al));
    if (al < 30) t = Math.min(t, Math.max(0.3, site.Rail[k] - 3 - P[o + 1]));
    RL[v] = t < 0 ? -li * Math.tanh(-t / li) : 2.2 * Math.tanh(t / 2.2);
    AM[v] = a;
    if (!ZL[v] && RW[v]) {
      const rv =
        ss(sp0 - 7, sp0, sv) *
        (1 - ss(sp1, sp1 + 7, sv)) *
        (1 - ss(18, 28, al)) *
        ss(4, 14, (sv < 26 ? -56.3 : -58.8) - P[o + 1]);
      const z = ZN[v],
        s = (r * zg + 0.2 - 0.8 * rv) * ROOM[v],
        zo = 2.6 - 1.9 * rv;
      OUT[v] = z * (s < 0 ? -li * Math.tanh(-s / li) * (1 - COV[v]) : zo * Math.tanh(s / zo));
      TR[v] = sat((TR[v] / RW[v] - 0.25) / 0.5) * z;
    } else {
      ZN[v] = 0;
      TR[v] = 0;
    }
  }
  smooth(S, RL, 1, 0.5, 1);
  smooth(S, AM, 1, 1, 1);
  smooth(S, OUT, 1, 0.35, 1, ZL);
  for (let v = 0; v < np; v++) {
    if (rim[v]) continue;
    const o = v * 3,
      t = RL[v] * (1 - ZN[v]),
      s = OUT[v];
    P[o] += D2[o] * t;
    P[o + 1] += D2[o + 1] * t;
    P[o + 2] += D2[o + 2] * t;
    if (s === 0) continue;
    const hk = Math.min(1.25, 1 / Math.max(hyp(D2[o], D2[o + 2]), 0.5)) * s;
    P[o] += D2[o] * hk;
    P[o + 2] += D2[o + 2] * hk;
    P[o + 1] += 0.3 * D2[o + 1] * s;
  }
  return { AM, TR };
}

function lightField(COV, F, N, P, ZL, np, site, top0) {
  const top = top0,
    seat = new Float32Array(N);
  for (let k = 0; k < N; k++) seat[k] = site.Hold[k] > 0.5 ? F.H[k] : top[k];
  //
  const LH = new Float32Array(N);
  for (let k = 0; k < N; k++) LH[k] = top0[k] > -1e8 ? top0[k] : F.H[k];
  for (let v = 0; v < np; v++) {
    if (ZL[v] && COV[v] <= 0) continue;
    const k = site.k(P[v * 3], P[v * 3 + 2]);
    if (P[v * 3 + 1] > LH[k]) LH[k] = P[v * 3 + 1];
  }
  return { top, seat, LH };
}

function emit(VN, AM, D, D2, F, HD, I, K, Lt, P, TR, U, np, nx, nz, rim, site, sx0, sz0) {
  const buf = new ArrayBuffer(U.n * 32),
    MF = new Float32Array(buf),
    MS = new Int8Array(buf),
    MU = new Uint8Array(buf);
  const b8 = (x) => (x <= 0 ? 0 : x >= 1 ? 255 : x * 255 + 0.5);
  const out = new Uint32Array(I.length),
    rep = new Int32Array(np),
    UN = U.node,
    UT = U.T,
    UV = U.uv,
    UG = U.gf,
    UP = U.patch,
    UVT = U.vert;
  for (let e = 0; e < I.length; e++) out[e] = UN[e];
  const nv = U.n;
  for (let id = 0; id < nv; id++) {
    const v = UVT[id],
      w = id * 32,
      ch = UG[UP[id]];
    const x = P[v * 3],
      y = P[v * 3 + 1],
      z = P[v * 3 + 2],
      k = K[v],
      dx = D2[v * 3],
      dy = D2[v * 3 + 1],
      dz = D2[v * 3 + 2],
      hd = HD[v];
    const fr = F.fresh[k] * 0.5,
      wet = sat(F.wet[k]),
      d1 = D[v * 3 + 1];
    const tf =
      d1 > 0.6
        ? ss(0.6, 0.85, d1) *
          ss(0.0, 0.5, F.col[k] + 0.6 * (1 - site.rock0[k]) - 0.8 * hd - fr - wet + 0.5 * (1 - ss(0.4, 0.9, F.gIn[k])))
        : 0;
    rep[v] = id;
    MF[id * 8] = x;
    MF[id * 8 + 1] = y;
    MF[id * 8 + 2] = z;
    MS[w + 12] = VN[v * 3] * 127;
    MS[w + 13] = VN[v * 3 + 1] * 127;
    MS[w + 14] = VN[v * 3 + 2] * 127;
    MS[w + 15] = wet * 127;
    MS[w + 16] = dx * 127;
    MS[w + 17] = dy * 127;
    MS[w + 18] = dz * 127;
    MS[w + 19] = (ch + 1) * 10;
    MU[w + 20] = 255 * (0.45 + 0.55 * Lt.ao(x, y, z, dx, dz));
    MU[w + 21] = 255 * sat(Lt.sky(x + dx * 2.5, z + dz * 2.5) * 1.25);
    MU[w + 23] = b8(AM[v]);
    MU[w + 26] = b8(tf);
    //
    MU[w + 22] = 128 + 127 * UT[id * 3];
    MU[w + 25] = 128 + 127 * UT[id * 3 + 1];
    if (ch >= NW) {
      MU[w + 27] = b8(F.scree[k] * ss(0.55, 0.8, d1));
      MU[w + 24] = b8(fr);
    }
    //
    else {
      MU[w + 27] = 128 + 127 * UT[id * 3 + 2];
      MU[w + 24] = b8(TR[v]);
    }
    pack(MU, w + 28, UV[id * 2], UV[id * 2 + 1]);
  }
  //
  const to = new Int32Array(np),
    g = 0.5,
    gw = Math.ceil(nx * site.cell * g) + 16,
    gh = Math.ceil(nz * site.cell * g) + 16,
    gd = 128,
    cube = new Int32Array(gw * gh * gd);
  for (let v = 0; v < np; v++) {
    if (rim[v]) {
      to[v] = v;
      continue;
    }
    let i = Math.floor((P[v * 3] - sx0) * g) + 8,
      j = Math.floor((P[v * 3 + 2] - sz0) * g) + 8,
      c = Math.floor(P[v * 3 + 1] * g) + 80;
    i = i < 0 ? 0 : i >= gw ? gw - 1 : i;
    j = j < 0 ? 0 : j >= gh ? gh - 1 : j;
    c = c < 0 ? 0 : c >= gd ? gd - 1 : c;
    const kk = (j * gw + i) * gd + c;
    if (!cube[kk]) cube[kk] = v + 1;
    to[v] = cube[kk] - 1;
  }
  const ib2 = new Uint32Array(I.length);
  let n2 = 0;
  for (let i = 0; i < I.length; i += 3) {
    const a = to[I[i]],
      b = to[I[i + 1]],
      c = to[I[i + 2]];
    if (a !== b && b !== c && a !== c) {
      ib2[n2++] = rep[a];
      ib2[n2++] = rep[b];
      ib2[n2++] = rep[c];
    }
  }
  return { buf, out, ib2, n2 };
}

export function buildLandMesh(site, F, env) {
  if (site.E0) {
    const E1 = site.E;
    site.E = site.E0;
    try {
      return buildLand(site, F, env);
    } finally {
      site.E = E1;
    }
  }
  return buildLand(site, F, env);
}
function buildLand(site, F, env) {
  const { nx, nz, N } = site,
    O = env.opt || {},
    t0 = performance.now();
  const R = decode(O.land);
  const { base, HS } = baseField(F, N, nx, nz, site);
  const fine = O.fine || 0.65,
    coarse = O.coarse || 2.6;
  const dc = 8,
    dw = Math.ceil((nx * site.cell) / dc) + 1,
    dh = Math.ceil((nz * site.cell) / dc) + 1,
    det = new Float32Array(dw * dh);
  for (let j = 0; j < dh; j++)
    for (let i = 0; i < dw; i++) {
      const x = site.x0 + i * dc,
        z = site.z0 + j * dc,
        k = site.k(x, z);
      const px = Math.max(viewPx(x, base[k], z), viewPx(x, F.HI[k], z), env.px ? 0.7 * env.px(x, base[k], z, 12) : 0);
      det[j * dw + i] = clamp(8 / Math.max(px, 1), fine, coarse);
    }
  const LK = new Float64Array(N);
  for (let k = 0; k < N; k++) LK[k] = 1 + 1.0 * (1 - ss(4, 12, F.HI[k] - F.LO[k]));
  const sx0 = site.x0,
    sz0 = site.z0,
    scell = site.cell;
  const Lof = (x, y, z) => {
    let a = Math.round((x - sx0) / dc),
      b = Math.round((z - sz0) / dc);
    a = a < 0 ? 0 : a > dw - 1 ? dw - 1 : a;
    b = b < 0 ? 0 : b > dh - 1 ? dh - 1 : b;
    let i = Math.round((x - sx0) / scell),
      j = Math.round((z - sz0) / scell);
    i = i < 0 ? 0 : i > nx - 1 ? nx - 1 : i;
    j = j < 0 ? 0 : j > nz - 1 ? nz - 1 : j;
    return det[b * dw + a] * LK[j * nx + i];
  };
  const S = skin(site, base, F.gIn, 3, Lof);
  if (!S.nt) return { vb: new ArrayBuffer(0), ib: new Uint32Array(0) };
  topo(S);
  const { P, I, np, cnt, adj, rim } = S;
  lockField(HS, P, S, np, rim, site);
  const t1 = performance.now();
  const N0 = vertN(S),
    D = Float32Array.from(N0);
  leanDirs(D, N0, P, np, site);
  smooth(S, D, 8);
  unit(D);
  const { rd } = rimDist(I, P, adj, cnt, np, rim);
  const y0 = (LAND.seat ?? LAND.lower.y1) - 12;
  const Lm = layout(site, F.H, F.gIn, R.B, y0);
  const P0 = new Float32Array(P);
  const { K, T, TB, HD, LOD, falls, sp0, sp1 } = broadDisp(D, F, Lm, Lof, O, P, R, np, rd, rim, site);
  const t2 = performance.now();
  //
  const top0 = new Float32Array(N).fill(-1e9);
  rasterTop(site, P, I, top0);
  //
  const { FREE, WALL } = freeField(D, K, P0, S, falls, np, nx, nz, rd, rim, site, sp0, sp1);
  //
  const { ZN, DEP, ROOM, ZL } = towerZone(FREE, K, P, WALL, np, site, sp0, sp1);
  //
  const { IN, ED } = slack(F, K, WALL, ZN, np, site);
  easeFlutes(D, DEP, ED, FREE, IN, K, P, ROOM, S, T, TB, WALL, ZN, np, site);
  shoulders(D, K, P, np, rd, site, O);
  //
  //
  const { COV } = coverTongue(P, np, rim);
  //
  const U = unwrap(S, R, { seat: SEAT, v0: y0 - 10, front: 0.22, spread: 7, least: 500 });
  const { D2 } = cageDirs(D, U, np);
  anchor(K, P, U, site);
  const t3 = performance.now();
  //
  const { AM, TR } = crags(COV, D2, F, FREE, IN, K, LOD, O, P, R, ROOM, S, U, WALL, ZL, ZN, np, rim, site, sp0, sp1);
  const t4 = performance.now();
  //
  const { top, seat, LH } = lightField(COV, F, N, P, ZL, np, site, top0);
  const SH = O.sheet && O.crags !== 0 ? decodeSheet(O.sheet) : null,
    FL = SH?.floor;
  trimJoin(FL);
  if (FL) cutLight(FL, site, LH);
  const Lt = openness(site, LH);
  //
  const VN = unit(smooth(S, vertN(S), 1, 0.5));
  const CR = SH || R;
  const hero =
    O.crags === 0
      ? null
      : seated(
          graftCrags,
          buildCrags({ ...CR, crag: trimJoinCrags(trimCrags(CR.crag, site)) }, site, F, Lt),
          CR,
          site,
          F,
          Lt,
        );
  const gone = hero ? hideBehind(hero.covers, P, np) : null;
  let cut = 0;
  if (FL && hero) {
    clearCut(FL, P, np, gone, site);
    const H3 = new Float32Array(hero.O.n * 3);
    for (let v = 0; v < hero.O.n; v++) {
      H3[v * 3] = hero.O.F[v * 8];
      H3[v * 3 + 1] = hero.O.F[v * 8 + 1];
      H3[v * 3 + 2] = hero.O.F[v * 8 + 2];
    }
    cut = cutTop(FL, site, F, top, seat, (W) => rasterTop(site, H3, hero.O.I, W));
  }
  const { buf, out, ib2, n2 } = emit(VN, AM, D, D2, F, HD, I, K, Lt, P, TR, U, np, nx, nz, rim, site, sx0, sz0);
  const J = hero
    ? joinCrags(hero.O, buf, out, ib2.subarray(0, n2), gone, U.vert)
    : { vb: buf, ib: out, ib2: ib2.slice(0, n2) };
  return {
    vb: J.vb,
    ib: J.ib,
    tex: {
      ...layers(R),
      G: grainTile(),
      sheet: SH ? { ...layers(SH), floor: FL, ledges: SH.ledges, grow: SH.grow } : null,
    },
    ib2: J.ib2,
    top,
    seat,
    stats: {
      cut,
      hero: hero ? hero.O.I.length / 3 : 0,
      skin: (t1 - t0) | 0,
      shape: (t2 - t1) | 0,
      wrap: (t3 - t2) | 0,
      crag: (t4 - t3) | 0,
      emit: (performance.now() - t4) | 0,
      patches: U.ng,
      chasm: 3,
    },
  };
}
