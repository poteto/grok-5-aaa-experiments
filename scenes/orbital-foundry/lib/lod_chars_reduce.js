//
//
import { weld } from './lod_cluster.js';

/* 
                                                                                                                        
                                                                                                  
                                                                                                
                                                                                              
 */
export function reduceChain(P, I, o = {}) {
  const W = weld({ positions: P, indices: I }),
    id = W.id,
    nw = W.count;
  const shapes = [P, ...(o.poses || [])].map((S) => {
    const X = new Float64Array(nw * 3);
    for (let i = 0; i < nw; i++) for (let k = 0; k < 3; k++) X[i * 3 + k] = S[W.src[i] * 3 + k];
    return X;
  });
  const NS = shapes.length,
    X = shapes[0];
  const T = new Int32Array(I.length),
    A = new Uint32Array(I.length);
  let nt = 0;
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = id[I[t]],
      b = id[I[t + 1]],
      c = id[I[t + 2]];
    if (a === b || b === c || a === c) continue;
    T[nt * 3] = a;
    T[nt * 3 + 1] = b;
    T[nt * 3 + 2] = c;
    A[nt * 3] = I[t];
    A[nt * 3 + 1] = I[t + 1];
    A[nt * 3 + 2] = I[t + 2];
    nt++;
  }
  const n0 = nt;
  if (n0 < 16) return null;
  const fixed = new Uint8Array(nw),
    copy = new Int32Array(nw).fill(-1);
  for (let i = 0; i < nt * 3; i++) {
    const g = T[i];
    if (copy[g] < 0) copy[g] = A[i];
    else if (copy[g] !== A[i]) fixed[g] = 1;
  }
  const start = new Int32Array(nw + 1),
    adj = new Int32Array(nt * 3),
    fill = new Int32Array(nw);
  const link = () => {
    start.fill(0);
    for (let i = 0; i < nt * 3; i++) start[T[i] + 1]++;
    for (let i = 0; i < nw; i++) {
      start[i + 1] += start[i];
      fill[i] = start[i];
    }
    for (let i = 0; i < nt * 3; i++) adj[fill[T[i]]++] = i;
  };
  link();
  const shares = (a, b) => {
    let c = 0;
    for (let e = start[a]; e < start[a + 1]; e++) {
      const u = adj[e] - (adj[e] % 3);
      if (T[u] === b || T[u + 1] === b || T[u + 2] === b) c++;
    }
    return c;
  };
  for (let t = 0; t < nt * 3; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = T[t + k],
        b = T[t + ((k + 1) % 3)];
      if (shares(a, b) !== 2) fixed[a] = fixed[b] = 1;
    }
  const QS = 11 * NS,
    Q = new Float64Array(nw * QS);
  for (const Y of shapes) {
    const ox = Y[T[0] * 3],
      oy = Y[T[0] * 3 + 1],
      oz = Y[T[0] * 3 + 2];
    for (let i = 0; i < nw * 3; i += 3) {
      Y[i] -= ox;
      Y[i + 1] -= oy;
      Y[i + 2] -= oz;
    }
  }
  let elen = 0;
  for (let s = 0; s < NS; s++) {
    const Y = shapes[s];
    for (let t = 0; t < nt * 3; t += 3) {
      const a = T[t] * 3,
        b = T[t + 1] * 3,
        c = T[t + 2] * 3;
      const ux = Y[b] - Y[a],
        uy = Y[b + 1] - Y[a + 1],
        uz = Y[b + 2] - Y[a + 2],
        vx = Y[c] - Y[a],
        vy = Y[c + 1] - Y[a + 1],
        vz = Y[c + 2] - Y[a + 2];
      if (!s) elen += ux * ux + uy * uy + uz * uz;
      let nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (!(l > 0)) continue;
      nx /= l;
      ny /= l;
      nz /= l;
      const d = -(nx * Y[a] + ny * Y[a + 1] + nz * Y[a + 2]),
        w = l * 1e4;
      for (let k = 0; k < 3; k++) {
        const q = T[t + k] * QS + s * 11;
        Q[q] += nx * nx * w;
        Q[q + 1] += nx * ny * w;
        Q[q + 2] += nx * nz * w;
        Q[q + 3] += nx * d * w;
        Q[q + 4] += ny * ny * w;
        Q[q + 5] += ny * nz * w;
        Q[q + 6] += ny * d * w;
        Q[q + 7] += nz * nz * w;
        Q[q + 8] += nz * d * w;
        Q[q + 9] += d * d * w;
        Q[q + 10] += w;
      }
    }
  }
  elen /= n0;
  const cost = (a, b) => {
    let worst = 0;
    for (let s = 0; s < NS; s++) {
      const Y = shapes[s],
        p = a * QS + s * 11,
        q = b * QS + s * 11,
        x = Y[b * 3],
        y = Y[b * 3 + 1],
        z = Y[b * 3 + 2];
      const e =
        ((Q[p] + Q[q]) * x * x +
          2 * (Q[p + 1] + Q[q + 1]) * x * y +
          2 * (Q[p + 2] + Q[q + 2]) * x * z +
          2 * (Q[p + 3] + Q[q + 3]) * x +
          (Q[p + 4] + Q[q + 4]) * y * y +
          2 * (Q[p + 5] + Q[q + 5]) * y * z +
          2 * (Q[p + 6] + Q[q + 6]) * y +
          (Q[p + 7] + Q[q + 7]) * z * z +
          2 * (Q[p + 8] + Q[q + 8]) * z +
          Q[p + 9] +
          Q[q + 9]) /
        Math.max(1e-300, Q[p + 10] + Q[q + 10]);
      if (e > worst) worst = e;
    }
    return worst;
  };
  const ea = new Int32Array(nt * 3),
    eb = new Int32Array(nt * 3),
    ec = new Float64Array(nt * 3),
    ek = new Float64Array(nt * 3),
    order = new Int32Array(nt * 3),
    bk = new Int32Array(nt * 3);
  const into = new Int32Array(nw).fill(-1),
    busy = new Uint8Array(nw),
    mark = new Int32Array(nw);
  let tick = 0;
  const sep = o.separate,
    NB = 1024,
    hist = new Int32Array(NB + 1),
    F = new Float64Array(1),
    U = new Uint32Array(F.buffer);
  //
  const V = attributes(P, A, T, nt, nw, o);
  const lost = V ? new Float32Array(nw) : null;
  let slip = 0,
    worstA = 0,
    limA = Infinity;
  const hist2 = V ? new Int32Array(64) : null;
  let nA = 0;
  //
  const attr = (a, b) => {
    const bx = X[b * 3],
      by = X[b * 3 + 1],
      bz = X[b * 3 + 2],
      px = X[a * 3] - bx,
      py = X[a * 3 + 1] - by,
      pz = X[a * 3 + 2] - bz,
      D = V.d,
      M = V.src;
    let best = -Infinity,
      bu = -1,
      bv = -1,
      w1 = 0,
      w2 = 0;
    for (let e = start[a]; e < start[a + 1]; e++) {
      const c = adj[e],
        u0 = c - (c % 3),
        k = c - u0,
        k1 = u0 + ((k + 1) % 3),
        k2 = u0 + ((k + 2) % 3),
        u = T[k1],
        v = T[k2];
      if (u === b || v === b) continue;
      if (V.uv) {
        const p = A[k1] * 2,
          q = A[k2] * 2,
          s0 = A[c] * 2,
          s1 = copy[b] * 2;
        const o0 = (M[p] - M[s0]) * (M[q + 1] - M[s0 + 1]) - (M[q] - M[s0]) * (M[p + 1] - M[s0 + 1]),
          o1 = (M[p] - M[s1]) * (M[q + 1] - M[s1 + 1]) - (M[q] - M[s1]) * (M[p + 1] - M[s1 + 1]);
        if ((o0 > 0 ? o1 : -o1) < -V.eps) return -1;
      }
      const ux = X[u * 3] - bx,
        uy = X[u * 3 + 1] - by,
        uz = X[u * 3 + 2] - bz,
        vx = X[v * 3] - bx,
        vy = X[v * 3 + 1] - by,
        vz = X[v * 3 + 2] - bz;
      const d00 = ux * ux + uy * uy + uz * uz,
        d01 = ux * vx + uy * vy + uz * vz,
        d11 = vx * vx + vy * vy + vz * vz,
        d20 = px * ux + py * uy + pz * uz,
        d21 = px * vx + py * vy + pz * vz;
      const den = d00 * d11 - d01 * d01;
      if (!(den > 0)) continue;
      const s = (d11 * d20 - d01 * d21) / den,
        t = (d00 * d21 - d01 * d20) / den,
        m = Math.min(s, t, 1 - s - t);
      if (m > best) {
        best = m;
        bu = u;
        bv = v;
        w1 = s;
        w2 = t;
      }
    }
    if (bu < 0) return 0;
    if (w1 < 0) w1 = 0;
    if (w2 < 0) w2 = 0;
    const sm = w1 + w2;
    if (sm > 1) {
      w1 /= sm;
      w2 /= sm;
    }
    const w0 = 1 - w1 - w2;
    const i0 = a * 3,
      i1 = b * 3,
      i2 = bu * 3,
      i3 = bv * 3;
    const x = D[i0] - (D[i1] * w0 + D[i2] * w1 + D[i3] * w2),
      y = D[i0 + 1] - (D[i1 + 1] * w0 + D[i2 + 1] * w1 + D[i3 + 1] * w2),
      z = D[i0 + 2] - (D[i1 + 2] * w0 + D[i2 + 2] * w1 + D[i3 + 2] * w2);
    return x * x + y * y + z * z;
  };
  //
  const ring = V ? new Float32Array(nw) : null;
  const rings = () => {
    const D = V.d;
    for (let a = 0; a < nw; a++) {
      const s = start[a],
        e = start[a + 1];
      if (s === e || fixed[a]) continue;
      let x = 0;
      if (V.ao) {
        for (let f = s; f < e; f++) {
          const c = adj[f],
            u0 = c - (c % 3);
          x += D[T[u0 + ((c - u0 + 1) % 3)] * 3];
        }
        x = D[a * 3] - x / (e - s);
      }
      ring[a] = x * x + lost[a];
    }
  };
  const ok = (a, b) => {
    if (sep && sep[copy[a]] !== sep[copy[b]]) return false;
    tick++;
    const tk = tick;
    for (let e = start[b]; e < start[b + 1]; e++) {
      const u = adj[e] - (adj[e] % 3);
      mark[T[u]] = mark[T[u + 1]] = mark[T[u + 2]] = tk;
    }
    tick++;
    let common = 0,
      shared = 0;
    for (let e = start[a]; e < start[a + 1]; e++) {
      const c = adj[e],
        u0 = c - (c % 3),
        k = c - u0,
        u = T[u0 + ((k + 1) % 3)],
        v = T[u0 + ((k + 2) % 3)];
      if (u !== b && mark[u] === tk) {
        mark[u] = tick;
        common++;
      }
      if (v !== b && mark[v] === tk) {
        mark[v] = tick;
        common++;
      }
      if (u === b || v === b) {
        shared++;
        continue;
      }
      for (let s = 0; s < NS; s++) {
        const Y = shapes[s],
          B = b * 3,
          C = a * 3,
          U = u * 3,
          V = v * 3;
        const ux = Y[U] - Y[B],
          uy = Y[U + 1] - Y[B + 1],
          uz = Y[U + 2] - Y[B + 2],
          vx = Y[V] - Y[B],
          vy = Y[V + 1] - Y[B + 1],
          vz = Y[V + 2] - Y[B + 2];
        const nx = uy * vz - uz * vy,
          ny = uz * vx - ux * vz,
          nz = ux * vy - uy * vx;
        const px = Y[U] - Y[C],
          py = Y[U + 1] - Y[C + 1],
          pz = Y[U + 2] - Y[C + 2],
          qx = Y[V] - Y[C],
          qy = Y[V + 1] - Y[C + 1],
          qz = Y[V + 2] - Y[C + 2];
        const mx = py * qz - pz * qy,
          my = pz * qx - px * qz,
          mz = px * qy - py * qx,
          dd = nx * mx + ny * my + nz * mz;
        if (dd <= 0 || dd * dd < 0.2 * (nx * nx + ny * ny + nz * nz) * (mx * mx + my * my + mz * mz)) return false;
      }
    }
    if (shared !== 2 || common > 2) return false;
    if (V) {
      slip = attr(a, b);
      if (slip < 0) return false;
      if (lost[a] > slip) slip = lost[a];
      if (slip > limA) return false;
    }
    return true;
  };
  let worst = 0;
  const pass = (target) => {
    let ne = 0,
      kmax = 0;
    if (V) rings();
    for (let t = 0; t < nt * 3; t += 3)
      for (let k = 0; k < 3; k++) {
        let a = T[t + k],
          b = T[t + ((k + 1) % 3)];
        if (a > b) continue;
        const fa = fixed[a],
          fb = fixed[b];
        if (fa && fb) continue;
        let c;
        let g = 0;
        if (fa) {
          const w = a;
          a = b;
          b = w;
          c = cost(a, b);
          if (V) g = ring[a];
        } else if (fb) {
          c = cost(a, b);
          if (V) g = ring[a];
        } else if (V) {
          c = cost(a, b);
          g = ring[a];
          const c2 = cost(b, a),
            g2 = ring[b];
          if (c2 + g2 < c + g) {
            c = c2;
            g = g2;
            const w = a;
            a = b;
            b = w;
          }
        } else {
          c = cost(a, b);
          const c2 = cost(b, a);
          if (c2 < c) {
            c = c2;
            const w = a;
            a = b;
            b = w;
          }
        }
        const dx = X[a * 3] - X[b * 3],
          dy = X[a * 3 + 1] - X[b * 3 + 1],
          dz = X[a * 3 + 2] - X[b * 3 + 2];
        ea[ne] = a;
        eb[ne] = b;
        ec[ne] = c;
        const key = c + g + (dx * dx + dy * dy + dz * dz) * 0.0005;
        ek[ne++] = key;
        if (key > kmax) kmax = key;
      }
    if (!ne) return 0;
    //
    const lo = elen * 1e-6;
    F[0] = lo;
    const e0 = U[1] >> 14;
    F[0] = Math.max(kmax, lo * 2);
    const e1 = (U[1] >> 14) + 1,
      sh = Math.max(1, (e1 - e0) / NB);
    hist.fill(0);
    for (let i = 0; i < ne; i++) {
      F[0] = ek[i];
      let q = (((U[1] >> 14) - e0) / sh) | 0;
      q = q < 0 ? 0 : q >= NB ? NB - 1 : q;
      bk[i] = q;
      hist[q + 1]++;
    }
    for (let i = 0; i < NB; i++) hist[i + 1] += hist[i];
    for (let i = 0; i < ne; i++) order[hist[bk[i]]++] = i;
    const want = nt - target,
      lim = Math.min(want, Math.max(64, nt * (o.quick ? 0.5 : 0.2))),
      cap = Math.max(ek[order[Math.min(ne - 1, Math.floor(lim * 0.75))]] * 1.5, worst * 1.5);
    let gone = 0;
    if (V) limA = Math.max(cap * 16, worstA * 4, elen * 0.25);
    for (let i = 0; i < ne && gone < lim; i++) {
      const e = order[i],
        a = ea[e],
        b = eb[e];
      if (ek[e] > cap && gone > 8) break;
      if (busy[a] || busy[b] || !ok(a, b)) continue;
      into[a] = b;
      gone += 2;
      if (ec[e] > worst) worst = ec[e];
      if (V) {
        if (slip > lost[b]) lost[b] = slip;
        if (slip > worstA) worstA = slip;
        const q = slip > 0 ? Math.max(0, Math.min(63, Math.floor((Math.log2(slip / elen) + 24) * 2))) : 0;
        hist2[q]++;
        nA++;
      }
      for (let k = 0; k < QS; k++) Q[b * QS + k] += Q[a * QS + k];
      for (let f = start[a]; f < start[a + 1]; f++) {
        const u = adj[f] - (adj[f] % 3);
        busy[T[u]] = busy[T[u + 1]] = busy[T[u + 2]] = 1;
      }
      busy[b] = 1;
    }
    if (!gone) return 0;
    let m = 0;
    for (let t = 0; t < nt * 3; t += 3) {
      let a = T[t],
        b = T[t + 1],
        c = T[t + 2],
        x = A[t],
        y = A[t + 1],
        z = A[t + 2];
      if (into[a] >= 0) {
        a = into[a];
        x = copy[a];
      }
      if (into[b] >= 0) {
        b = into[b];
        y = copy[b];
      }
      if (into[c] >= 0) {
        c = into[c];
        z = copy[c];
      }
      if (a === b || b === c || a === c) continue;
      T[m] = a;
      T[m + 1] = b;
      T[m + 2] = c;
      A[m] = x;
      A[m + 1] = y;
      A[m + 2] = z;
      m += 3;
    }
    const removed = nt - m / 3;
    nt = m / 3;
    into.fill(-1);
    busy.fill(0);
    link();
    return removed;
  };
  const levels = [{ indices: I, error: 0 }];
  let prev = n0;
  for (const r of o.ratios || [0.5, 0.25, 0.12, 0.06]) {
    const target = Math.max(8, Math.floor(n0 * r));
    for (let i = 0; i < 60 && nt > target; i++) if (pass(target) < 2) break;
    if (nt > prev * 0.85) break;
    let err = Math.sqrt(worst) * (o.errorScale ?? 1.5);
    if (V && nA) {
      //
      let c = 0,
        q = 63;
      for (; q > 0; q--) {
        c += hist2[q];
        if (c > nA * 0.05) break;
      }
      const ea2 = q ? Math.sqrt(elen * 2 ** ((q + 0.5) / 2 - 24)) : 0;
      if (ea2 > err) err = ea2;
    }
    if (o.stop != null && err >= o.stop) {
      levels.stopped = true;
      break;
    }
    levels.push({ indices: A.slice(0, nt * 3), error: err });
    prev = nt;
  }
  return levels;
}

/*                                                                                                 */
function attributes(P, A, T, nt, nw, o) {
  const ao = o.ao,
    uv = o.uvs;
  if (!ao && !uv) return null;
  const d = new Float32Array(nw * 3);
  let any = false,
    hasUv = false,
    eps = 0;
  if (ao) {
    let lo = Infinity,
      hi = -Infinity;
    for (let i = 0; i < nt * 3; i++) {
      const v = ao[A[i]];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    const k = o.aoScale ?? 0.005;
    if (hi - lo > 0.02 && k > 0) {
      any = true;
      for (let i = 0; i < nt * 3; i++) d[T[i] * 3] = ao[A[i]] * k;
    }
  }
  const us = o.uvScale ?? 0.5;
  if (uv && us > 0) {
    let a3 = 0,
      a2 = 0;
    const st = Math.max(1, Math.floor(nt / 4000)) * 3;
    for (let t = 0; t < nt * 3; t += st) {
      const a = A[t],
        b = A[t + 1],
        c = A[t + 2];
      const ux = P[b * 3] - P[a * 3],
        uy = P[b * 3 + 1] - P[a * 3 + 1],
        uz = P[b * 3 + 2] - P[a * 3 + 2],
        vx = P[c * 3] - P[a * 3],
        vy = P[c * 3 + 1] - P[a * 3 + 1],
        vz = P[c * 3 + 2] - P[a * 3 + 2];
      a3 += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      a2 += Math.abs(
        (uv[b * 2] - uv[a * 2]) * (uv[c * 2 + 1] - uv[a * 2 + 1]) -
          (uv[c * 2] - uv[a * 2]) * (uv[b * 2 + 1] - uv[a * 2 + 1]),
      );
    }
    if (a2 > 1e-12 && a3 > 0) {
      const k = Math.sqrt(a3 / a2) * us;
      hasUv = true;
      eps = (a2 / Math.ceil((nt * 3) / st)) * 0.02;
      for (let i = 0; i < nt * 3; i++) {
        d[T[i] * 3 + 1] = uv[A[i] * 2] * k;
        d[T[i] * 3 + 2] = uv[A[i] * 2 + 1] * k;
      }
    }
  }
  return any || hasUv ? { d, ao: any, uv: hasUv, src: uv, eps } : null;
}
