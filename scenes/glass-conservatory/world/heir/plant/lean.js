export function reach(crowns, V, on) {
  const near = (c, v) => {
    const dx = c.root[0] - v.e[0],
      dz = c.root[2] - v.e[2];
    return !(dx * dx + dz * dz > v.far * v.far);
  };
  const live = V.filter((v) => on(v.shot)),
    C = crowns.filter((c) => live.some((v) => near(c, v)));
  return { C, V: V.filter((v) => C.some((c) => near(c, v))) };
}

export function depthMaps(parts, views, Wd = 96, Ht = 54) {
  const hw = Wd / 2,
    hh = Ht / 2;
  const A = views.map((V) => {
    V.W = Wd;
    V.H = Ht;
    V.D = new Float32Array(Wd * Ht).fill(1e9);
    V.sx = Wd / 2 / ((V.tv * 16) / 9);
    V.sy = Ht / 2 / V.tv;
    return {
      V,
      D: V.D,
      ex: V.e[0],
      ey: V.e[1],
      ez: V.e[2],
      fx: V.f[0],
      fy: V.f[1],
      fz: V.f[2],
      rx: V.r[0],
      ry: V.r[1],
      rz: V.r[2],
      ux: V.u[0],
      uy: V.u[1],
      uz: V.u[2],
      sx: V.sx,
      sy: V.sy,
      far: V.far,
    };
  });
  if (!A.length) return;
  for (const p of parts) {
    const g = p.geometry;
    if (!g?.position || p.far || !(p.gen === 'understory' || p.gen === 'canopy' || p.gen === 'act')) continue;
    const P = g.position,
      n = P.length / 3,
      I = p.instances,
      st = Math.max(1, (n / (I ? 120 : 30000)) | 0) * 3,
      end = n * 3;
    if (!I) {
      for (const a of A) {
        const { D, ex, ey, ez, fx, fy, fz, rx, ry, rz, ux, uy, uz, sx, sy } = a;
        for (let i = 0; i < end; i += st) {
          const dx = P[i] - ex,
            dy = P[i + 1] - ey,
            dz = P[i + 2] - ez,
            d = dx * fx + dy * fy + dz * fz;
          if (d < 0.3) continue;
          const u = (hw + ((dx * rx + dy * ry + dz * rz) / d) * sx) | 0;
          if (u < 0 || u >= Wd) continue;
          const w = (hh - ((dx * ux + dy * uy + dz * uz) / d) * sy) | 0;
          if (w < 0 || w >= Ht) continue;
          const k = w * Wd + u;
          if (d < D[k]) D[k] = d;
        }
      }
      continue;
    }
    let ns = 0;
    for (let i = 0; i < end; i += st) ns++;
    const Q = new Float64Array(ns * 3);
    for (let o = 0; o < I.length; o += 16) {
      const m0 = I[o],
        m1 = I[o + 1],
        m2 = I[o + 2],
        m3 = I[o + 3],
        m4 = I[o + 4],
        m5 = I[o + 5],
        m6 = I[o + 6],
        m7 = I[o + 7],
        m8 = I[o + 8],
        m9 = I[o + 9],
        m10 = I[o + 10],
        m11 = I[o + 11];
      let placed = false;
      for (const a of A) {
        const { D, ex, ey, ez, fx, fy, fz, rx, ry, rz, ux, uy, uz, sx, sy } = a;
        const d0 = (m3 - ex) * fx + (m7 - ey) * fy + (m11 - ez) * fz;
        if (d0 < -1 || d0 > a.far + 1.5) continue;
        if (!placed) {
          placed = true;
          for (let i = 0, q = 0; i < end; i += st, q += 3) {
            const x = P[i],
              y = P[i + 1],
              z = P[i + 2];
            Q[q] = m0 * x + m1 * y + m2 * z + m3;
            Q[q + 1] = m4 * x + m5 * y + m6 * z + m7;
            Q[q + 2] = m8 * x + m9 * y + m10 * z + m11;
          }
        }
        for (let q = 0; q < ns * 3; q += 3) {
          const dx = Q[q] - ex,
            dy = Q[q + 1] - ey,
            dz = Q[q + 2] - ez,
            d = dx * fx + dy * fy + dz * fz;
          if (d < 0.3) continue;
          const u = (hw + ((dx * rx + dy * ry + dz * rz) / d) * sx) | 0;
          if (u < 0 || u >= Wd) continue;
          const w = (hh - ((dx * ux + dy * uy + dz * uz) / d) * sy) | 0;
          if (w < 0 || w >= Ht) continue;
          const k = w * Wd + u;
          if (d < D[k]) D[k] = d;
        }
      }
    }
  }
}

export function anyPalm(E) {
  for (let i = 2; i < E.length; i += 4) {
    const z = E[i];
    if (z >= 32 && z < 96) return true;
  }
  return false;
}

export function soft(f, x0, y0, z0) {
  const c = f.c,
    lo = f.lo,
    n0 = f.n[0],
    n1 = f.n[1],
    n2 = f.n[2],
    D = f.D,
    q = (f.hrQ ||= [0, 0, 0]);
  const x = (x0 - lo[0]) / c - 0.5,
    y = (y0 - lo[1]) / c - 0.5,
    z = (z0 - lo[2]) / c - 0.5;
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z),
    fx = x - i,
    fy = y - j,
    fz = z - k;
  let s = 0;
  for (let b = 0; b < 8; b++) {
    const a = b & 1,
      bb = (b >> 1) & 1,
      cc = b >> 2,
      w = (a ? fx : 1 - fx) * (bb ? fy : 1 - fy) * (cc ? fz : 1 - fz);
    if (w > 0.001) {
      const I = i + a,
        J = j + bb,
        K = k + cc;
      if (I < 0 || J < 0 || K < 0 || I >= n0 || J >= n1 || K >= n2) continue;
      let d = D[(K * n1 + J) * n0 + I];
      if (d < 0) {
        q[0] = lo[0] + (I + 0.5) * c;
        q[1] = lo[1] + (J + 0.5) * c;
        q[2] = lo[2] + (K + 0.5) * c;
        d = f.depth(q);
      }
      s += w * d;
    }
  }
  return s;
}
