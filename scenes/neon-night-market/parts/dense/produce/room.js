export function closest(px, py, pz, P, a, b, c, out) {
  const ax = P[a],
    ay = P[a + 1],
    az = P[a + 2];
  const abx = P[b] - ax,
    aby = P[b + 1] - ay,
    abz = P[b + 2] - az,
    acx = P[c] - ax,
    acy = P[c + 1] - ay,
    acz = P[c + 2] - az;
  const apx = px - ax,
    apy = py - ay,
    apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz,
    d2 = acx * apx + acy * apy + acz * apz;
  let u = 1,
    v = 0,
    w = 0;
  if (!(d1 <= 0 && d2 <= 0)) {
    const bpx = apx - abx,
      bpy = apy - aby,
      bpz = apz - abz;
    const d3 = abx * bpx + aby * bpy + abz * bpz,
      d4 = acx * bpx + acy * bpy + acz * bpz,
      vc = d1 * d4 - d3 * d2;
    if (d3 >= 0 && d4 <= d3) {
      u = 0;
      v = 1;
    } else if (vc <= 0 && d1 >= 0 && d3 <= 0) {
      v = d1 / (d1 - d3);
      u = 1 - v;
    } else {
      const cpx = apx - acx,
        cpy = apy - acy,
        cpz = apz - acz;
      const d5 = abx * cpx + aby * cpy + abz * cpz,
        d6 = acx * cpx + acy * cpy + acz * cpz,
        vb = d5 * d2 - d1 * d6;
      if (d6 >= 0 && d5 <= d6) {
        u = 0;
        w = 1;
      } else if (vb <= 0 && d2 >= 0 && d6 <= 0) {
        w = d2 / (d2 - d6);
        u = 1 - w;
      } else {
        const va = d3 * d6 - d5 * d4;
        if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
          w = (d4 - d3) / (d4 - d3 + (d5 - d6));
          v = 1 - w;
          u = 0;
        } else {
          const den = 1 / (va + vb + vc || 1);
          v = vb * den;
          w = vc * den;
          u = 1 - v - w;
        }
      }
    }
  }
  out[0] = ax + abx * v + acx * w;
  out[1] = ay + aby * v + acy * w;
  out[2] = az + abz * v + acz * w;
  out[3] = u;
  out[4] = v;
  out[5] = w;
}

export function field(P, I, own, cell = 0.01) {
  const nt = I.length / 3,
    B = new Float64Array(nt * 6),
    lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3] * 3,
      b = I[t * 3 + 1] * 3,
      c = I[t * 3 + 2] * 3;
    for (let k = 0; k < 3; k++) {
      const l = Math.min(P[a + k], P[b + k], P[c + k]),
        h = Math.max(P[a + k], P[b + k], P[c + k]);
      B[t * 6 + k] = l;
      B[t * 6 + 3 + k] = h;
      if (l < lo[k]) lo[k] = l;
      if (h > hi[k]) hi[k] = h;
    }
  }
  if (!nt) {
    lo.fill(0);
    hi.fill(0);
  }
  const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]),
    cs = Math.max(cell, ext / 160),
    iv = 1 / cs;
  const nx = Math.floor((hi[0] - lo[0]) * iv) + 1,
    ny = Math.floor((hi[1] - lo[1]) * iv) + 1,
    nz = Math.floor((hi[2] - lo[2]) * iv) + 1;
  const cx = (v) => Math.min(nx - 1, Math.max(0, Math.floor((v - lo[0]) * iv))),
    cy = (v) => Math.min(ny - 1, Math.max(0, Math.floor((v - lo[1]) * iv))),
    cz = (v) => Math.min(nz - 1, Math.max(0, Math.floor((v - lo[2]) * iv)));
  const start = new Int32Array(nx * ny * nz + 1);
  const each = (f) => {
    for (let t = 0; t < nt; t++) {
      const o = t * 6,
        x0 = cx(B[o]),
        y0 = cy(B[o + 1]),
        z0 = cz(B[o + 2]),
        x1 = cx(B[o + 3]),
        y1 = cy(B[o + 4]),
        z1 = cz(B[o + 5]);
      for (let z = z0; z <= z1; z++)
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) f((z * ny + y) * nx + x, t);
    }
  };
  each((c) => start[c + 1]++);
  for (let c = 0; c < nx * ny * nz; c++) start[c + 1] += start[c];
  const fillAt = start.slice(0, -1),
    list = new Int32Array(start[nx * ny * nz]);
  each((c, t) => (list[fillAt[c]++] = t));
  const mark = new Int32Array(nt),
    o = new Float64Array(6);
  let stamp = 0;
  let top = 0;
  for (let t = 0; t < nt; t++) if (own[t] > top) top = own[t];
  const slot = new Int32Array(top + 1).fill(-1),
    hits = [];
  const out = { n: 0, hits, I, P, own };
  out.near = (x, y, z, r, skip) => {
    for (let i = 0; i < out.n; i++) slot[hits[i].own] = -1;
    out.n = 0;
    stamp++;
    if (x + r < lo[0] || y + r < lo[1] || z + r < lo[2] || x - r > hi[0] || y - r > hi[1] || z - r > hi[2]) return out;
    const x0 = cx(x - r),
      x1 = cx(x + r),
      y0 = cy(y - r),
      y1 = cy(y + r),
      z0 = cz(z - r),
      z1 = cz(z + r),
      r2 = r * r;
    for (let k = z0; k <= z1; k++)
      for (let j = y0; j <= y1; j++)
        for (let i = x0; i <= x1; i++) {
          const c = (k * ny + j) * nx + i;
          for (let m = start[c], e = start[c + 1]; m < e; m++) {
            const t = list[m];
            if (mark[t] === stamp) continue;
            mark[t] = stamp;
            const w = own[t];
            if (w === skip) continue;
            const q = t * 6,
              bx = Math.max(B[q] - x, 0, x - B[q + 3]),
              by = Math.max(B[q + 1] - y, 0, y - B[q + 4]),
              bz = Math.max(B[q + 2] - z, 0, z - B[q + 5]);
            const s = slot[w],
              lim = s >= 0 ? hits[s].d2 : r2;
            if (bx * bx + by * by + bz * bz >= lim) continue;
            closest(x, y, z, P, I[t * 3] * 3, I[t * 3 + 1] * 3, I[t * 3 + 2] * 3, o);
            const dx = o[0] - x,
              dy = o[1] - y,
              dz = o[2] - z,
              d2 = dx * dx + dy * dy + dz * dz;
            if (d2 >= lim) continue;
            let h;
            if (s >= 0) h = hits[s];
            else {
              slot[w] = out.n;
              h =
                hits[out.n] ||
                (hits[out.n] = { own: 0, t: 0, d2: 0, d: 0, x: 0, y: 0, z: 0, a: 0, b: 0, c: 0, u: 0, v: 0, w: 0 });
              out.n++;
              h.own = w;
            }
            h.t = t;
            h.d2 = d2;
            h.x = o[0];
            h.y = o[1];
            h.z = o[2];
            h.u = o[3];
            h.v = o[4];
            h.w = o[5];
          }
        }
    for (let i = 0; i < out.n; i++) {
      const h = hits[i];
      h.d = Math.sqrt(h.d2);
      h.a = I[h.t * 3];
      h.b = I[h.t * 3 + 1];
      h.c = I[h.t * 3 + 2];
    }
    return out;
  };
  return out;
}

export function share(gap, mine, theirs) {
  if (mine <= 1e-7) return 1;
  const all = mine + Math.max(0, theirs);
  if (all <= gap) return 1;
  return Math.max(0, gap) / all;
}

export function vessels(pack, U, v0, kinds) {
  const { F, I } = pack,
    G = new Float32Array(U.buffer, U.byteOffset, U.length),
    P = [],
    J = [],
    map = new Map();
  for (const c of pack.H.chunks) {
    if (c.kind !== 0) continue;
    let held = false;
    const tris = [];
    for (let i = c.i0; i < c.i0 + c.ni; i += 3) {
      const o = I[i] * 14,
        m = pack.U[o + 6] >>> 24;
      if (m >= 66) {
        const k = kinds[Math.round(F[o + 9])];
        if (k && k.mode === 1) held = true;
      } else tris.push(i);
    }
    if (!held) continue;
    for (const i of tris)
      for (let e = 0; e < 3; e++) {
        const v = I[i + e];
        let w = map.get(v);
        if (w === undefined) {
          w = P.length / 3;
          map.set(v, w);
          const o = (v0 + v) * 14;
          P.push(G[o], G[o + 1], G[o + 2]);
        }
        J.push(w);
      }
  }
  return J.length ? field(Float64Array.from(P), Uint32Array.from(J), new Int32Array(J.length / 3), 0.012) : null;
}

export function toward(V, P, vs, r) {
  return vs.map((a) => {
    const x = P[a * 3],
      y = P[a * 3 + 1],
      z = P[a * 3 + 2],
      Q = V.near(x, y, z, r, -1);
    if (!Q.n) return null;
    const h = Q.hits[0],
      d = Math.max(h.d, 1e-6);
    return [(h.x - x) / d, (h.y - y) / d, (h.z - z) / d, h.d];
  });
}
export function fits(h, dx, dy, dz, grow = 0) {
  if (!h) return 1;
  const into = dx * h[0] + dy * h[1] + dz * h[2] + grow,
    l = Math.sqrt(dx * dx + dy * dy + dz * dz);
  let s = share(Math.max(0, h[3] - 0.001) * 0.85, into, 0);
  if (h[3] < 0.004 && l > 3e-4) {
    const k = Math.min(1, Math.max(0, (h[3] - 0.0008) / 0.0032));
    s = Math.min(s, k + (1 - k) * (3e-4 / l));
  }
  return s;
}

export function relief(G, D, V) {
  const { P, N, T, pieces, vp, na, count } = G,
    K = new Float32Array(na).fill(1);
  const Q = new Float64Array(na * 3);
  for (let i = 0; i < na * 3; i++) Q[i] = P[i] + D[i];
  const mode = (a) => pieces[vp[a]].k.mode;
  const eggs = [],
    cane = [],
    eo = [],
    co = [];
  for (let i = 0; i < count; i++) {
    const a = T[i * 3],
      m = mode(a);
    if (m === 3) {
      eggs.push(a, T[i * 3 + 1], T[i * 3 + 2]);
      eo.push(vp[a]);
    } else if (m === 4) {
      cane.push(a, T[i * 3 + 1], T[i * 3 + 2]);
      co.push(0);
    }
  }
  const E = eggs.length ? field(Q, Uint32Array.from(eggs), Int32Array.from(eo), 0.01) : null,
    C = cane.length ? field(Q, Uint32Array.from(cane), Int32Array.from(co), 0.01) : null;
  const take = (F, a, skip, reach, both) => {
    const x = Q[a * 3],
      y = Q[a * 3 + 1],
      z = Q[a * 3 + 2],
      R = F.near(x, y, z, reach * 2 + 0.002, skip);
    for (let i = 0; i < R.n; i++) {
      const h = R.hits[i],
        d = Math.max(h.d, 1e-6),
        face = ((h.x - x) * N[a * 3] + (h.y - y) * N[a * 3 + 1] + (h.z - z) * N[a * 3 + 2]) / d;
      if (face < -0.2 && h.d > 0.0015) continue;
      const k = share(Math.max(0, h.d - 0.0008), reach, both ? reach : 0);
      if (k < K[a]) K[a] = k;
    }
  };
  let foot = 9;
  for (const p of pieces) if (p.k.mode === 4) foot = Math.min(foot, p.lo[1]);
  for (let a = 0; a < na; a++) {
    const m = mode(a);
    if (m === 3) {
      take(E, a, vp[a], 0.0012, true);
      if (C) take(C, a, -1, 0.0012, true);
    } else if (m === 4) {
      if (E) take(E, a, -1, 0.0016, true);
      const up = Q[a * 3 + 1] - foot;
      if (up < 0.006 && N[a * 3 + 1] < 0.5) K[a] = Math.min(K[a], Math.max(0, (up - 0.002) / 0.004));
    } else if ((m === 1 || m === 2) && V) take(V, a, -1, 0.0015, false);
  }
  if (V)
    for (let i = 0; i < count; i++) {
      const a = T[i * 3],
        b = T[i * 3 + 1],
        c = T[i * 3 + 2];
      if (mode(a) !== 1) continue;
      const mid = (k) => (Q[a * 3 + k] + Q[b * 3 + k] + Q[c * 3 + k]) / 3,
        R = V.near(mid(0), mid(1), mid(2), 0.0023, -1);
      if (!R.n) continue;
      const k = share(Math.max(0, R.hits[0].d - 0.0008), 0.0015, 0);
      for (const v of [a, b, c]) if (k < K[v]) K[v] = k;
    }
  for (let it = 0; it < 2; it++) {
    const O = K.slice();
    for (let i = 0; i < count; i++) {
      const a = T[i * 3],
        b = T[i * 3 + 1],
        c = T[i * 3 + 2],
        m = Math.min(O[a], O[b], O[c]) + (it ? 0.3 : 0.1);
      if (m < K[a]) K[a] = m;
      if (m < K[b]) K[b] = m;
      if (m < K[c]) K[c] = m;
    }
  }
  return K;
}
