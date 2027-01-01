//
//
import { clamp, mix, ss, fbm2, noise3, rng } from './util.js';

//
function distance(src, pass, nx, nz, cs, init) {
  const D = init ? init.slice() : new Float32Array(nx * nz).fill(1e9),
    dg = cs * 1.4142;
  if (src) for (let k = 0; k < D.length; k++) if (src[k]) D[k] = 0;
  for (let it = 0; it < 2; it++) {
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        if (!pass[k]) continue;
        let d = D[k];
        if (i > 0) d = Math.min(d, D[k - 1] + cs);
        if (j > 0) {
          d = Math.min(d, D[k - nx] + cs);
          if (i > 0) d = Math.min(d, D[k - nx - 1] + dg);
          if (i < nx - 1) d = Math.min(d, D[k - nx + 1] + dg);
        }
        D[k] = d;
      }
    for (let j = nz - 1; j >= 0; j--)
      for (let i = nx - 1; i >= 0; i--) {
        const k = j * nx + i;
        if (!pass[k]) continue;
        let d = D[k];
        if (i < nx - 1) d = Math.min(d, D[k + 1] + cs);
        if (j < nz - 1) {
          d = Math.min(d, D[k + nx] + cs);
          if (i < nx - 1) d = Math.min(d, D[k + nx + 1] + dg);
          if (i > 0) d = Math.min(d, D[k + nx - 1] + dg);
        }
        D[k] = d;
      }
  }
  return D;
}
function blur(A, M, nx, nz, R) {
  const pass = (src, W, n, m, st, sw) => {
    const S = new Float64Array(n * m),
      C = new Float32Array(n * m);
    for (let j = 0; j < m; j++) {
      let s = 0,
        c = 0;
      const at = (i) => j * sw + i * st;
      for (let i = 0; i < Math.min(R, n); i++) {
        s += src[at(i)];
        c += W[at(i)];
      }
      for (let i = 0; i < n; i++) {
        if (i + R < n) {
          s += src[at(i + R)];
          c += W[at(i + R)];
        }
        if (i - R - 1 >= 0) {
          s -= src[at(i - R - 1)];
          c -= W[at(i - R - 1)];
        }
        S[at(i)] = s;
        C[at(i)] = c;
      }
    }
    return [S, C];
  };
  const A0 = new Float64Array(A.length);
  for (let k = 0; k < A.length; k++) if (M[k]) A0[k] = A[k];
  const [s1, c1] = pass(A0, M, nx, nz, 1, nx),
    [s2, c2] = pass(s1, c1, nz, nx, nx, 1),
    O = new Float32Array(A.length);
  for (let k = 0; k < A.length; k++) O[k] = c2[k] > 0 ? s2[k] / c2[k] : 0;
  return O;
}

//
export function shelf(HF, o) {
  const cs = 0.2,
    pad = 3,
    x0 = HF.x0 - pad,
    z0 = HF.z0 - pad,
    nx = Math.ceil((HF.nx * HF.cs + 2 * pad) / cs),
    nz = Math.ceil((HF.nz * HF.cs + 2 * pad) / cs),
    N = nx * nz;
  const X = (i) => x0 + (i + 0.5) * cs,
    Z = (j) => z0 + (j + 0.5) * cs;
  const H = new Float32Array(N).fill(-1e9),
    rock = new Uint8Array(N),
    land = new Float32Array(N).fill(-1e9);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        x = X(i),
        z = Z(j),
        h = HF.raw(x, z);
      if (o.land) land[k] = o.land(x, z);
      if (h > -1e8) {
        H[k] = h;
        rock[k] = 1;
      }
    }
  //
  let top = -1e9;
  for (let k = 0; k < N; k++) if (rock[k] && H[k] > top) top = H[k];
  const low = o.low ?? top - 6;
  //
  const slope = new Float32Array(N).fill(9);
  for (let j = 2; j < nz - 2; j++)
    for (let i = 2; i < nx - 2; i++) {
      const k = j * nx + i;
      if (!rock[k]) continue;
      const h = H[k];
      //
      const g = (a, b) => {
        const A = rock[a] ? Math.abs(H[a] - h) : 0,
          B = rock[b] ? Math.abs(H[b] - h) : 0;
        return (Math.min(A, B) / (2 * cs)) * 0.7 + (Math.min(Math.max(A, B), 0.6) / (2 * cs)) * 0.3;
      };
      slope[k] = Math.hypot(g(k + 2, k - 2), g(k + 2 * nx, k - 2 * nx));
    }
  //
  const src = new Uint8Array(N);
  let nsrc = 0;
  const kept = new Uint8Array(N);
  if (o.grass)
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        if (rock[k] && o.grass(X(i), Z(j)) > 0.5) {
          kept[k] = 1;
          nsrc++;
        }
      }
  //
  const outside = new Uint8Array(N);
  if (o.land) {
    //
    const Q = [];
    const D = new Uint8Array(N);
    for (let j = 1; j < nz - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        if (rock[k] || land[k] < low) continue;
        for (const d of [1, -1, nx, -nx]) {
          const q = k + d;
          if (rock[q] && Math.abs(H[q] - land[k]) < 1.2 && H[q] > low) {
            outside[k] = 1;
            D[k] = 1;
            Q.push(k);
            break;
          }
        }
      }
    for (let h = 0; h < Q.length; h++) {
      const k = Q[h];
      if (D[k] > 12) continue;
      for (const d of [1, -1, nx, -nx]) {
        const q = k + d;
        if (q < nx || q >= N - nx || rock[q] || outside[q] || Math.abs(land[q] - land[k]) > 0.15) continue;
        outside[q] = 1;
        D[q] = D[k] + 1;
        Q.push(q);
      }
    }
    for (const k of Q) H[k] = land[k];
  }
  const all = new Uint8Array(N);
  for (let k = 0; k < N; k++) all[k] = rock[k] || outside[k] ? 1 : 0;
  if (nsrc > 50) {
    //
    const bare = new Uint8Array(N);
    for (let k = 0; k < N; k++) bare[k] = rock[k] && !kept[k] ? 1 : 0;
    const pass = new Uint8Array(N).fill(1),
      db = distance(bare, pass, nx, nz, cs);
    for (let k = 0; k < N; k++) if ((kept[k] || outside[k]) && db[k] > 1.3) src[k] = 1;
  } else for (let k = 0; k < N; k++) if (outside[k]) src[k] = 1;
  //
  const on = new Uint8Array(N),
    Q = new Int32Array(N);
  let qh = 0,
    qt = 0;
  for (let k = 0; k < N; k++)
    if (src[k]) {
      on[k] = 1;
      Q[qt++] = k;
    }
  if (!qt) {
    //
    for (let k = 0; k < N; k++)
      if (rock[k] && H[k] > top - 1.5 && slope[k] < 0.4) {
        on[k] = 1;
        Q[qt++] = k;
      }
  }
  while (qh < qt) {
    const k = Q[qh++],
      i = k % nx;
    for (const d of [1, -1, nx, -nx]) {
      const q = k + d;
      if (q < 0 || q >= N || on[q] || !all[q] || Math.abs((q % nx) - i) > 1) continue;
      if (Math.abs(H[q] - H[k]) > 0.2) continue;
      if (rock[q] && !kept[q] && (slope[q] > 0.9 || H[q] < low)) continue;
      on[q] = 1;
      Q[qt++] = q;
    }
  }
  //
  const step = new Float32Array(N),
    ref = new Float32Array(N);
  for (let i = 0; i < qt; i++) ref[Q[i]] = H[Q[i]];
  const jump = [];
  for (qh = 0; qh < qt; qh++) {
    const k = Q[qh],
      i = k % nx;
    for (const d of [1, -1, nx, -nx]) {
      const q = k + d;
      if (q < 0 || q >= N || on[q] || !rock[q] || Math.abs((q % nx) - i) > 1) continue;
      const drop = H[k] - H[q],
        lim = 2.8;
      if (drop > 0.45 || slope[q] > 1.3) {
        //
        for (let m = 2; m <= 5; m++) {
          const b = k + d * m;
          if (b < 0 || b >= N || !rock[b] || (Math.abs(d) === 1 && Math.abs((b % nx) - i) !== m)) break;
          if (ref[k] - H[b] > lim) break;
          if (!on[b] && slope[b] < 0.6 && H[b] < H[k] - 0.3) {
            on[b] = 1;
            ref[b] = ref[k];
            step[b] = ref[b] - H[b];
            Q[qt++] = b;
            jump.push([k, b]);
            break;
          }
        }
        continue;
      }
      if (drop < -0.25 || ref[k] - H[q] > lim) continue;
      on[q] = 1;
      ref[q] = Math.max(ref[k], H[q]);
      step[q] = Math.max(0.01, ref[q] - H[q]);
      Q[qt++] = q;
    }
  }
  //
  const lip = new Uint8Array(N),
    edge = new Uint8Array(N);
  for (let j = 3; j < nz - 3; j++)
    for (let i = 3; i < nx - 3; i++) {
      const k = j * nx + i;
      if (on[k]) continue;
      let nb = -1;
      for (const d of [1, -1, nx, -nx])
        if (on[k + d] && rock[k + d]) {
          nb = k + d;
          break;
        }
      if (nb < 0) continue;
      //
      let low = H[nb];
      for (let a = 0; a < 8; a++) {
        const q = (j + Math.round(Math.sin(a * 0.785) * 8)) * nx + i + Math.round(Math.cos(a * 0.785) * 8);
        if (q >= 0 && q < N) low = Math.min(low, rock[q] ? H[q] : outside[q] ? H[q] : o.land ? land[q] : -1e9);
      }
      if (low < H[nb] - 1.2) {
        edge[k] = 1;
        lip[nb] = 1;
      }
    }
  const pass = new Uint8Array(N);
  for (let k = 0; k < N; k++) pass[k] = on[k] || edge[k] ? 1 : 0;
  const dl = distance(edge, pass, nx, nz, cs);
  if (nsrc > 50) {
    //
    const ord = [];
    for (let k = 0; k < N; k++) if (on[k]) ord.push(k);
    ord.sort((a, b) => dl[a] - dl[b]);
    const back = new Uint8Array(N);
    for (const k of ord) {
      if (kept[k]) {
        back[k] = 1;
        continue;
      }
      let hit = 0,
        tot = 0;
      for (const d of [1, -1, nx, -nx, nx + 1, nx - 1, -nx + 1, -nx - 1]) {
        const q = k + d;
        if (on[q] && dl[q] < dl[k]) {
          tot++;
          if (back[q]) hit++;
        }
      }
      if (tot && hit * 2 >= tot) {
        back[k] = 1;
        if (!o.land || H[k] - land[k] < 1.0) src[k] = 2;
      }
    }
    for (let k = 0; k < N; k++) if (outside[k]) src[k] = src[k] || 2;
  }
  let dm = distance(src, pass, nx, nz, cs);
  if (jump.length) {
    //
    const s2 = dm.slice();
    for (let it = 0; it < 2; it++) {
      for (const [a, b] of jump) s2[b] = Math.min(s2[b], s2[a] + 0.8);
      dm = distance(null, pass, nx, nz, cs, s2);
      s2.set(dm);
    }
  }
  for (let k = 0; k < N; k++) {
    if (dm[k] > 1e8) dm[k] = 12;
    if (dl[k] > 1e8) dl[k] = 12;
  }
  //
  const avg = blur(H, on, nx, nz, 8),
    hollow = new Float32Array(N);
  for (let k = 0; k < N; k++) if (on[k]) hollow[k] = clamp((avg[k] - H[k]) * 2.5, -1, 1);
  const idx = (x, z) => {
    const i = Math.floor((x - x0) / cs),
      j = Math.floor((z - z0) / cs);
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i;
  };
  const samp = (A, x, z, d = 0) => {
    const fx = (x - x0) / cs - 0.5,
      fz = (z - z0) / cs - 0.5,
      i = Math.floor(fx),
      j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= nx - 1 || j >= nz - 1) return d;
    const k = j * nx + i,
      u = fx - i,
      v = fz - j;
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + nx] * (1 - u) + A[k + nx + 1] * u) * v;
  };
  const gradOf = (A, k) => {
    const g = (a, b) => (pass[a] ? A[a] : A[k]) - (pass[b] ? A[b] : A[k]);
    let gx = g(k + 2, k - 2),
      gz = g(k + 2 * nx, k - 2 * nx);
    const l = Math.hypot(gx, gz) || 1;
    return [gx / l, gz / l];
  };
  //
  const r = rng(o.seed ?? 5),
    lips = [];
  for (let k = 0; k < N; k++)
    if (lip[k]) {
      const x = X(k % nx),
        z = Z((k / nx) | 0);
      if (o.allow && !o.allow(x, z)) continue;
      const sn = o.seen ? o.seen(x, H[k] + 0.3, z) : 1;
      if (!sn) continue;
      //
      let ox = 0,
        oz = 0;
      const i = k % nx,
        j = (k / nx) | 0;
      for (let a = 0; a < 12; a++) {
        const dx = Math.cos(a * 0.5236),
          dz = Math.sin(a * 0.5236),
          q = idx(x + dx * 1.2, z + dz * 1.2);
        if (q < 0) continue;
        const h = rock[q] || outside[q] ? H[q] : o.land ? land[q] : H[k] - 5;
        const w = clamp(H[k] - h, -1, 4);
        ox += dx * w;
        oz += dz * w;
      }
      const l = Math.hypot(ox, oz);
      if (l < 1) continue;
      ox /= l;
      oz /= l;
      //
      let s = 0,
        n = 0;
      for (const u of [-2, -1.2, 1.2, 2]) {
        const q = idx(x - oz * u - ox * 0.5, z + ox * u - oz * 0.5);
        if (q >= 0 && on[q]) {
          s += H[q];
          n++;
        }
      }
      lips.push({ k, x, y: H[k], z, out: [ox, oz], dip: n ? clamp(s / n - H[k], -1, 1) : 0, seen: sn, dm: dm[k] });
    }
  const trace = (L) => {
    const path = [];
    let k = L.k;
    for (let s = 0; s < 200 && dm[k] > 0.01; s++) {
      path.push([X(k % nx), Z((k / nx) | 0)]);
      let best = -1,
        bc = 1e9;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const q = k + dj * nx + di;
          if (q === k || !on[q] || dm[q] >= dm[k]) continue;
          const c = dm[q] - hollow[q] * 0.12;
          if (c < bc) {
            bc = c;
            best = q;
          }
        }
      if (best < 0)
        for (let m = 2; m <= 6 && best < 0; m++)
          for (const d of [1, -1, nx, -nx]) {
            const q = k + d * m;
            if (on[q] && dm[q] < dm[k] && (best < 0 || dm[q] < dm[best])) best = q;
          }
      if (best < 0) break;
      k = best;
    }
    path.push([X(k % nx), Z((k / nx) | 0)]);
    //
    for (let it = 0; it < 6; it++)
      for (let i = 1; i < path.length - 1; i++)
        for (let c = 0; c < 2; c++) path[i][c] = (path[i - 1][c] + path[i][c] * 2 + path[i + 1][c]) / 4;
    return path.reverse();
  };
  const tongues = [];
  const addT = (L, w, reachF) => {
    const path = trace(L);
    let len = 0;
    for (let i = 1; i < path.length; i++) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    tongues.push({ lip: L, path, len, w, reach: reachF });
  };
  for (const t of o.tongues || []) {
    let best = null,
      bd = (t.r || 3) ** 2;
    for (const L of lips) {
      const d = (L.x - t.at[0]) ** 2 + (L.z - t.at[1]) ** 2;
      if (d < bd) {
        bd = d;
        best = L;
      }
    }
    if (best) addT(best, t.w, t.reach ?? 1);
  }
  const want = o.count ?? 7;
  const ranked = lips
    .filter((L) => L.dm > 1)
    .map((L) => [0.6 + L.dip * 1.5 + noise3(L.x * 0.25, 3, L.z * 0.25) + r() * 0.4 + L.seen * 0.15, L])
    .sort((a, b) => b[0] - a[0]);
  for (const [, L] of ranked) {
    if (tongues.length >= want) break;
    if (tongues.some((t) => Math.hypot(t.lip.x - L.x, t.lip.z - L.z) < 4.5)) continue;
    const i = tongues.length;
    addT(L, r.range(0.8, 1.6), i % 2 === 0 ? 1.1 : r.range(0.5, 0.85));
  }
  //
  const cov = new Float32Array(N),
    tng = new Float32Array(N);
  for (const t of tongues) {
    let acc = 0;
    const P = t.path,
      end = t.len * t.reach;
    for (let s = 0; s < P.length; s++) {
      if (s) acc += Math.hypot(P[s][0] - P[s - 1][0], P[s][1] - P[s - 1][1]);
      if (acc > end + 0.8) break;
      const f = clamp(acc / Math.max(end, 0.5)),
        w = t.w * mix(1.5, t.reach >= 1 ? 0.7 : 0.3, f),
        str = t.reach >= 1 ? mix(1.25, 1.05, f) : mix(1.15, 0.35, f) * (1 - ss(end - 0.5, end + 0.8, acc));
      const R = Math.ceil((w * 1.6) / cs),
        ci = Math.floor((P[s][0] - x0) / cs),
        cj = Math.floor((P[s][1] - z0) / cs);
      if (s % 2 && s < P.length - 1) continue;
      for (let j = Math.max(0, cj - R); j <= Math.min(nz - 1, cj + R); j++)
        for (let i = Math.max(0, ci - R); i <= Math.min(nx - 1, ci + R); i++) {
          const d = (Math.hypot(i - ci, j - cj) * cs) / w,
            v = str * (1 - ss(0.2, 1.6, d)),
            k = j * nx + i;
          if (v > tng[k]) tng[k] = v;
        }
    }
  }
  const base = 1.6;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (!pass[k]) continue;
      const x = X(i),
        z = Z(j),
        n1 = fbm2(x * 0.35, z * 0.35, 1) - 0.5,
        n2 = fbm2(x * 1.3, z * 1.3, 7) - 0.5;
      const reachB = base * (0.5 + 1.3 * noise3(x * 0.18, 11.5, z * 0.18));
      let c = 1.1 - dm[k] / reachB;
      c = Math.max(c, tng[k]);
      if (o.turf && rock[k]) c = Math.max(c, o.turf(x, z, dl[k]) - step[k] * 0.25);
      c += n1 * 0.6 + n2 * 0.45 + hollow[k] * 0.3 - ss(0.5, 1.2, slope[k] > 8 ? 0 : slope[k]) * 0.35 - step[k] * 0.12;
      if (src[k]) c = 1.2;
      else if (o.turf && kept[k]) c = Math.max(c, 1.1);
      if (o.allow && !o.allow(x, z)) c = 0;
      cov[k] = clamp(c, -0.5, 1.3);
    }
  //
  for (let k = nx; k < N - nx; k++)
    if (!pass[k]) {
      let m = 0;
      for (const d of [1, -1, nx, -nx]) if (pass[k + d]) m = Math.max(m, cov[k + d]);
      if (m) cov[k] = m;
    }
  return {
    step,
    cs,
    x0,
    z0,
    nx,
    nz,
    H,
    on,
    rock,
    src,
    lip,
    dm,
    dl,
    hollow,
    cov,
    slope,
    lips,
    tongues,
    idx,
    X,
    Z,
    gradOf,
    at: (x, z) => samp(cov, x, z, 0),
    isOn: (x, z) => {
      const k = idx(x, z);
      return k >= 0 && on[k] === 1;
    },
  };
}
