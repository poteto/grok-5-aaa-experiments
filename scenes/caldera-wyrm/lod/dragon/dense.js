export class Dense {
  constructor(cap = 1 << 16) {
    this.n = 0;
    this.cap = 0;
    this.grow(cap);
  }
  grow(cap) {
    const re = (T, w, a) => {
      const b = new T(cap * w);
      if (a) b.set(a);
      return b;
    };
    this.par = re(Uint32Array, 3, this.par);
    this.w = re(Float32Array, 3, this.w);
    this.pos = re(Float32Array, 3, this.pos);
    this.nrm = re(Float32Array, 3, this.nrm);
    this.h = re(Float32Array, 2, this.h);
    this.s = re(Float32Array, 1, this.s);
    this.sl = re(Float32Array, 3, this.sl);
    this.cv = re(Float32Array, 2, this.cv);
    this.hz = re(Uint32Array, 2, this.hz);
    this.weld = re(Int32Array, 1, this.weld);
    this.tn = re(Float32Array, 2, this.tn);
    this.ga = re(Float32Array, 1, this.ga);
    this.cap = cap;
  }
  add() {
    if (this.n === this.cap) this.grow(this.cap * 2);
    return this.n++;
  }
}

const LAT = {};
export function lattice(N) {
  if (LAT[N]) return LAT[N];
  const id = [],
    pts = [];
  for (let j = 0; j <= N; j++) {
    id.push([]);
    for (let i = 0; i <= N - j; i++) {
      id[j].push(pts.length);
      pts.push([i, j]);
    }
  }
  const tris = (st) => {
    const o = [];
    for (let j = 0; j < N; j += st)
      for (let i = 0; i < N - j; i += st) {
        o.push(id[j][i], id[j][i + st], id[j + st][i]);
        if (i + j + 2 * st <= N) o.push(id[j][i + st], id[j + st][i + st], id[j + st][i]);
      }
    return o;
  };
  const up = pts.map(([i, j]) =>
    i & 1 && j & 1
      ? [id[j - 1][i + 1], id[j + 1][i - 1]]
      : i & 1
        ? [id[j][i - 1], id[j][i + 1]]
        : j & 1
          ? [id[j - 1][i], id[j + 1][i]]
          : null,
  );
  return (LAT[N] = { N, pts, id, t0: tris(1), t1: N > 1 ? tris(2) : [], t2: tris(N), up });
}

export function subdivide(D, src, tris, N, smooth = 0) {
  const { P, N: Nn, I, weld, lock } = src,
    L = lattice(N),
    first = D.n,
    nv = weld.length;
  const vmap = new Map(),
    emap = new Map(),
    wmap = new Map(),
    wemap = new Map();
  const idx0 = new Uint32Array(tris.length * L.t0.length),
    idx1 = new Uint32Array(tris.length * L.t1.length);
  const loc = new Int32Array(L.pts.length),
    lats = new Int32Array(tris.length * L.pts.length);
  const make = (a, b, c, wa, wb, wc) => {
    const v = D.add();
    D.par[v * 3] = a;
    D.par[v * 3 + 1] = b;
    D.par[v * 3 + 2] = c;
    D.w[v * 3] = wa;
    D.w[v * 3 + 1] = wb;
    D.w[v * 3 + 2] = wc;
    let nx = 0,
      ny = 0,
      nz = 0;
    for (let k = 0; k < 3; k++) D.pos[v * 3 + k] = P[a * 3 + k] * wa + P[b * 3 + k] * wb + P[c * 3 + k] * wc;
    nx = Nn[a * 3] * wa + Nn[b * 3] * wb + Nn[c * 3] * wc;
    ny = Nn[a * 3 + 1] * wa + Nn[b * 3 + 1] * wb + Nn[c * 3 + 1] * wc;
    nz = Nn[a * 3 + 2] * wa + Nn[b * 3 + 2] * wb + Nn[c * 3 + 2] * wc;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    D.nrm[v * 3] = nx;
    D.nrm[v * 3 + 1] = ny;
    D.nrm[v * 3 + 2] = nz;
    if (smooth > 0) {
      let s = 0;
      const q = [a, b, c],
        w = [wa, wb, wc];
      for (let e = 0; e < 3; e++) {
        if (!w[e]) continue;
        const o = q[e] * 3,
          d =
            (D.pos[v * 3] - P[o]) * Nn[o] +
            (D.pos[v * 3 + 1] - P[o + 1]) * Nn[o + 1] +
            (D.pos[v * 3 + 2] - P[o + 2]) * Nn[o + 2];
        s -= w[e] * d * (Nn[o] * nx + Nn[o + 1] * ny + Nn[o + 2] * nz);
      }
      D.s[v] = s * smooth * (1 - (lock[weld[a]] * wa + lock[weld[b]] * wb + lock[weld[c]] * wc));
    }
    return v;
  };
  for (let t = 0; t < tris.length; t++) {
    const T = [I[tris[t] * 3], I[tris[t] * 3 + 1], I[tris[t] * 3 + 2]];
    for (let q = 0; q < L.pts.length; q++) {
      const [i, j] = L.pts[q],
        W = [N - i - j, i, j];
      let v;
      const corner = W.indexOf(N);
      if (corner >= 0) {
        const a = T[corner];
        v = vmap.get(a);
        if (v === undefined) {
          v = make(a, a, a, 1, 0, 0);
          vmap.set(a, v);
          const g = wmap.get(weld[a]);
          if (g === undefined) {
            wmap.set(weld[a], v);
            D.weld[v] = v;
          } else D.weld[v] = g;
        }
      } else if (W[0] === 0 || W[1] === 0 || W[2] === 0) {
        const z = W.indexOf(0);
        let e0 = (z + 1) % 3,
          e1 = (z + 2) % 3;
        if (weld[T[e0]] > weld[T[e1]] || (weld[T[e0]] === weld[T[e1]] && T[e0] > T[e1])) {
          const x = e0;
          e0 = e1;
          e1 = x;
        }
        const a = T[e0],
          b = T[e1],
          s = W[e1],
          key = (a * nv + b) * 8 + s;
        v = emap.get(key);
        if (v === undefined) {
          v = make(a, b, b, (N - s) / N, s / N, 0);
          emap.set(key, v);
          const wk = (weld[a] * nv + weld[b]) * 8 + s,
            g = wemap.get(wk);
          if (g === undefined) {
            wemap.set(wk, v);
            D.weld[v] = v;
          } else {
            D.weld[v] = g;
            D.s[v] = D.s[g];
          }
        }
      } else {
        v = make(T[0], T[1], T[2], W[0] / N, W[1] / N, W[2] / N);
        D.weld[v] = v;
      }
      loc[q] = v;
      lats[t * L.pts.length + q] = v;
    }
    for (let q = 0; q < L.t0.length; q++) idx0[t * L.t0.length + q] = loc[L.t0[q]];
    for (let q = 0; q < L.t1.length; q++) idx1[t * L.t1.length + q] = loc[L.t1[q]];
  }
  return { first, count: D.n - first, idx0, idx1, lats, L, ntri: tris.length };
}

export function slots(S) {
  if (S.L.N === 4) return S.lats;
  const L4 = lattice(4),
    out = new Int32Array(S.ntri * 15).fill(-1);
  for (let t = 0; t < S.ntri; t++)
    for (let q = 0; q < 6; q++) {
      const [i, j] = S.L.pts[q];
      out[t * 15 + L4.id[j * 2][i * 2]] = S.lats[t * 6 + q];
    }
  return out;
}

export function nest(D, S, twoLevels) {
  const { L, lats, ntri, first, count } = S,
    np = L.pts.length,
    H = D.h,
    W = D.weld;
  for (let v = first; v < first + count; v++) {
    H[v * 2] = H[W[v] * 2];
    D.s[v] = D.s[W[v]];
  }
  const E = [],
    seen = new Set(),
    fine = new Uint8Array(count);
  if (twoLevels)
    for (let t = 0; t < ntri; t++)
      for (let q = 0; q < np; q++) {
        const u = L.up[q];
        if (!u) continue;
        const o = t * np,
          v = W[lats[o + q]];
        fine[v - first] = 1;
        if (seen.has(v)) continue;
        seen.add(v);
        E.push(v, W[lats[o + u[0]]], W[lats[o + u[1]]]);
      }
  const ne = E.length / 3,
    X = new Float32Array(count),
    num = new Float32Array(count),
    den = new Float32Array(count);
  for (let i = 0; i < count; i++) X[i] = H[(first + i) * 2];
  const F = new Float32Array(count);
  for (let i = 0; i < count; i++) F[i] = H[(first + i) * 2];
  if (twoLevels) {
    for (let e = 0; e < ne; e++) {
      den[E[e * 3 + 1] - first] += 0.25;
      den[E[e * 3 + 2] - first] += 0.25;
    }
    const free = new Uint8Array(count);
    for (let i = 0; i < count; i++) free[i] = !fine[i] && Math.abs(F[i]) > 1e-4 ? 1 : 0;
    for (let it = 0; it < 12; it++) {
      for (let i = 0; i < count; i++) num[i] = F[i] - X[i];
      for (let e = 0; e < ne; e++) {
        const v = E[e * 3] - first,
          a = E[e * 3 + 1] - first,
          b = E[e * 3 + 2] - first,
          r = 0.5 * (F[v] - 0.5 * (X[a] + X[b]));
        num[a] += r;
        num[b] += r;
      }
      for (let i = 0; i < count; i++)
        if (free[i]) X[i] = Math.max(F[i] - 0.015, Math.min(F[i] + 0.015, X[i] + num[i] / (1 + den[i])));
    }
    for (let e = 0; e < ne; e++) {
      const v = E[e * 3],
        a = E[e * 3 + 1],
        b = E[e * 3 + 2];
      X[v - first] = 0.5 * (X[a - first] + X[b - first]);
      const s1 = 0.5 * (D.s[a] + D.s[b]);
      F[v - first] += D.s[v] - s1;
      D.s[v] = s1;
    }
  }
  for (let v = first; v < first + count; v++) {
    const i = W[v] - first;
    H[v * 2] = F[i];
    H[v * 2 + 1] = X[i];
    D.s[v] = D.s[W[v]];
  }
  const miss = new Float32Array(count);
  for (let t = 0; t < ntri; t++) {
    const o = t * np,
      A = lats[o + L.id[0][0]],
      B = lats[o + L.id[0][L.N]],
      C = lats[o + L.id[L.N][0]];
    for (let q = 0; q < np; q++) {
      const [i, j] = L.pts[q],
        v = lats[o + q];
      miss[W[v] - first] = Math.abs(
        F[W[v] - first] + D.s[v] - (D.s[A] * (L.N - i - j) + D.s[B] * i + D.s[C] * j) / L.N,
      );
    }
  }
  const e1 = [],
    e2 = [];
  for (let i = 0; i < count; i++) {
    if (W[first + i] !== first + i) continue;
    const a = miss[i];
    if (a > 0.002) {
      e2.push(a);
      if (twoLevels) e1.push(Math.abs(F[i] - X[i]));
    }
  }
  const q = (A, p) => {
    if (!A.length) return 0;
    const s = Float32Array.from(A).sort();
    return s[Math.min(s.length - 1, (s.length * p) | 0)];
  };
  const rms = (A) => Math.sqrt(A.reduce((s, x) => s + x * x, 0) / Math.max(1, A.length));
  return {
    e1: q(e1, 0.9),
    e1b: q(e1, 0.97),
    e2: q(e2, 0.9),
    e2b: q(e2, 0.97),
    e1max: q(e1, 0.995),
    e2max: q(e2, 0.995),
    rms: rms(e2),
    rms1: rms(e1),
  };
}

export function derive(D, S, o = {}) {
  const { first, count, idx0 } = S,
    P = D.pos,
    N = D.nrm,
    H = D.h,
    Wd = D.weld;
  const acc = new Float32Array(count * 3),
    nb = new Float32Array(count * 2);
  for (let t = 0; t < idx0.length; t += 3) {
    const a = Wd[idx0[t]],
      b = Wd[idx0[t + 1]],
      c = Wd[idx0[t + 2]];
    const ux = P[b * 3] - P[a * 3],
      uy = P[b * 3 + 1] - P[a * 3 + 1],
      uz = P[b * 3 + 2] - P[a * 3 + 2],
      vx = P[c * 3] - P[a * 3],
      vy = P[c * 3 + 1] - P[a * 3 + 1],
      vz = P[c * 3 + 2] - P[a * 3 + 2];
    const fx = uy * vz - uz * vy,
      fy = uz * vx - ux * vz,
      fz = ux * vy - uy * vx,
      A2 = fx * fx + fy * fy + fz * fz;
    if (A2 < 1e-16) continue;
    const hb = H[b * 2] - H[a * 2],
      hc = H[c * 2] - H[a * 2];
    const px = vy * fz - vz * fy,
      py = vz * fx - vx * fz,
      pz = vx * fy - vy * fx,
      qx = fy * uz - fz * uy,
      qy = fz * ux - fx * uz,
      qz = fx * uy - fy * ux;
    const A = Math.sqrt(A2),
      gx = ((hb * px + hc * qx) / A2) * A,
      gy = ((hb * py + hc * qy) / A2) * A,
      gz = ((hb * pz + hc * qz) / A2) * A;
    for (const v of [a, b, c]) {
      const i = (v - first) * 3;
      acc[i] += gx;
      acc[i + 1] += gy;
      acc[i + 2] += gz;
      nb[(v - first) * 2] += A;
    }
  }
  for (let v = first; v < first + count; v++) {
    const i = Wd[v] - first,
      w = nb[i * 2] || 1;
    let gx = acc[i * 3] / w,
      gy = acc[i * 3 + 1] / w,
      gz = acc[i * 3 + 2] / w;
    const nx = N[v * 3],
      ny = N[v * 3 + 1],
      nz = N[v * 3 + 2],
      d = gx * nx + gy * ny + gz * nz;
    gx -= d * nx;
    gy -= d * ny;
    gz -= d * nz;
    const l = Math.hypot(gx, gy, gz),
      k = l > 1.4 ? 1.4 / l : 1;
    D.sl[v * 3] = -gx * k;
    D.sl[v * 3 + 1] = -gy * k;
    D.sl[v * 3 + 2] = -gz * k;
  }
  const C = o.cell || 0.03,
    invC = 1 / C,
    R = o.reach || 0.12,
    best0 = C * C * 1.5;
  let cap = 1;
  while (cap < count * 2) cap <<= 1;
  const mask = cap - 1;
  const head = new Int32Array(cap).fill(-1),
    next = new Int32Array(count);
  for (let v = first; v < first + count; v++) {
    if (Wd[v] !== v) continue;
    const v3 = v * 3;
    const k =
      (Math.imul(Math.floor(P[v3] * invC), 73856093) ^
        Math.imul(Math.floor(P[v3 + 1] * invC), 19349663) ^
        Math.imul(Math.floor(P[v3 + 2] * invC), 83492791)) &
      mask;
    next[v - first] = head[k];
    head[k] = v - first;
  }
  const steps = o.steps || [0.35, 0.65, 1.0],
    nSteps = steps.length,
    invSteps = 1 / nSteps;
  const rSteps = steps.map((s) => s * R),
    invRSteps = rSteps.map((r) => 1 / r);
  const invCS = 1 / (8 * (o.cavScale || 0.03));
  const COS8 = new Float64Array(8),
    SIN8 = new Float64Array(8);
  for (let d = 0; d < 8; d++) {
    COS8[d] = Math.cos(d * 0.785398);
    SIN8[d] = Math.sin(d * 0.785398);
  }
  const cv = D.cv,
    hz = D.hz;
  for (let v = first; v < first + count; v++) {
    if (Wd[v] !== v) continue;
    const v3 = v * 3,
      x = P[v3],
      y = P[v3 + 1],
      z = P[v3 + 2],
      nx = N[v3],
      ny = N[v3 + 1],
      nz = N[v3 + 2],
      h0 = H[v * 2];
    let tx, ty, tz;
    if (Math.abs(ny) < 0.9) {
      tx = -nz;
      ty = 0;
      tz = nx;
    } else {
      tx = 0;
      ty = nz;
      tz = -ny;
    }
    const l = Math.sqrt(tx * tx + ty * ty + tz * tz);
    tx /= l;
    ty /= l;
    tz /= l;
    const bx = ny * tz - nz * ty,
      by = nz * tx - nx * tz,
      bz = nx * ty - ny * tx;
    let occ = 0,
      w0 = 0,
      w1 = 0;
    for (let d = 0; d < 8; d++) {
      const ca = COS8[d],
        sa = SIN8[d],
        dx = tx * ca + bx * sa,
        dy = ty * ca + by * sa,
        dz = tz * ca + bz * sa;
      let m = 0,
        sum = 0;
      for (let s = 0; s < nSteps; s++) {
        const r = rSteps[s],
          qx = x + dx * r,
          qy = y + dy * r,
          qz = z + dz * r;
        const fx = qx * invC,
          fy = qy * invC,
          fz = qz * invC;
        const cx = Math.floor(fx),
          cy = Math.floor(fy),
          cz = Math.floor(fz);
        let best = best0,
          hv = h0,
          hit = 0;
        let k = (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ Math.imul(cz, 83492791)) & mask;
        for (let i = head[k]; i >= 0; i = next[i]) {
          const pv = (i + first) * 3,
            ex = P[pv] - qx,
            ey = P[pv + 1] - qy,
            ez = P[pv + 2] - qz,
            dd = ex * ex + ey * ey + ez * ez;
          if (dd < best && N[pv] * nx + N[pv + 1] * ny + N[pv + 2] * nz > 0.3) {
            best = dd;
            hv = H[(i + first) * 2];
            hit = 1;
          }
        }
        if (!hit || hv === h0) {
          const cx2 = fx - cx < 0.5 ? cx - 1 : cx + 1;
          const cy2 = fy - cy < 0.5 ? cy - 1 : cy + 1;
          const cz2 = fz - cz < 0.5 ? cz - 1 : cz + 1;
          k = (Math.imul(cx2, 73856093) ^ Math.imul(cy2, 19349663) ^ Math.imul(cz2, 83492791)) & mask;
          for (let i = head[k]; i >= 0; i = next[i]) {
            const pv = (i + first) * 3,
              ex = P[pv] - qx,
              ey = P[pv + 1] - qy,
              ez = P[pv + 2] - qz,
              dd = ex * ex + ey * ey + ez * ez;
            if (dd < best && N[pv] * nx + N[pv + 1] * ny + N[pv + 2] * nz > 0.3) {
              best = dd;
              hv = H[(i + first) * 2];
            }
          }
        }
        const dh = hv - h0;
        sum += dh;
        const sl = dh * invRSteps[s];
        if (sl > m) m = sl;
      }
      occ += sum * invSteps;
      const q = m >= 2 ? 255 : Math.round(m * 127.5);
      if (d < 4) w0 |= q << (d * 8);
      else w1 |= q << ((d - 4) * 8);
    }
    hz[v * 2] = w0 >>> 0;
    hz[v * 2 + 1] = w1 >>> 0;
    const cval = -occ * invCS;
    cv[v * 2] = cval < -1 ? -1 : cval > 1 ? 1 : cval;
  }
  for (let v = first; v < first + count; v++) {
    const g = Wd[v];
    if (g === v) continue;
    D.cv[v * 2] = D.cv[g * 2];
    D.cv[v * 2 + 1] = D.cv[g * 2 + 1];
    D.hz[v * 2] = D.hz[g * 2];
    D.hz[v * 2 + 1] = D.hz[g * 2 + 1];
  }
}

const SEAM = {};
export function seamTris(st, mask) {
  const L = lattice(4),
    full = st === 1 ? L.t0 : st === 2 ? L.t1 : L.t2;
  if (!mask || st === 4) return full;
  const key = st * 8 + mask;
  if (SEAM[key]) return SEAM[key];
  const N = 4,
    P = (q) => L.pts[q],
    cross = (a, b, c) => {
      const A = P(a),
        B = P(b),
        C = P(c);
      return (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
    };
  let T = [];
  for (let i = 0; i < full.length; i += 3) T.push([full[i], full[i + 1], full[i + 2]]);
  const gone = ([i, j]) => {
    if ((i === 0 && j === 0) || (i === N && j === 0) || (i === 0 && j === N)) return false;
    return (j === 0 && mask & 1) || (i + j === N && mask & 2) || (i === 0 && mask & 4);
  };
  for (let q = 0; q < L.pts.length; q++) {
    if (!gone(L.pts[q])) continue;
    const fan = T.filter((t) => t.includes(q));
    if (!fan.length) continue;
    T = T.filter((t) => !t.includes(q));
    const nx = new Map();
    for (const t of fan) {
      const k = t.indexOf(q);
      nx.set(t[(k + 1) % 3], t[(k + 2) % 3]);
    }
    const ends = new Set(nx.values());
    let s = [...nx.keys()].find((k) => !ends.has(k));
    const poly = [s];
    while (nx.has(s)) {
      s = nx.get(s);
      poly.push(s);
    }
    const shape = (a, b, c) => {
      const d = (u, v) => (P(u)[0] - P(v)[0]) ** 2 + (P(u)[1] - P(v)[1]) ** 2;
      return cross(a, b, c) / (d(a, b) + d(b, c) + d(c, a));
    };
    while (poly.length > 3) {
      let bi = -1,
        bs = 0;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[(i + poly.length - 1) % poly.length],
          b = poly[i],
          c = poly[(i + 1) % poly.length];
        if (cross(a, b, c) <= 0) continue;
        const v = shape(a, b, c);
        if (v > bs) {
          bs = v;
          bi = i;
        }
      }
      if (bi < 0) break;
      T.push([poly[(bi + poly.length - 1) % poly.length], poly[bi], poly[(bi + 1) % poly.length]]);
      poly.splice(bi, 1);
    }
    if (poly.length === 3 && cross(...poly) > 0) T.push(poly);
  }
  return (SEAM[key] = T.flat());
}
