//
//

export const STEP = 0.0025;

/*                                                                                                                                       */
export function over(P, a, b, c, step, fn) {
  let ax = P[a],
    ay = P[a + 1],
    az = P[a + 2];
  let ux = P[b] - ax,
    uy = P[b + 1] - ay,
    uz = P[b + 2] - az,
    vx = P[c] - ax,
    vy = P[c + 1] - ay,
    vz = P[c + 2] - az;
  const lu = Math.sqrt(ux * ux + uy * uy + uz * uz),
    lv = Math.sqrt(vx * vx + vy * vy + vz * vz),
    lw = Math.sqrt((ux - vx) ** 2 + (uy - vy) ** 2 + (uz - vz) ** 2);
  fn(ax, ay, az, 0, 0);
  fn(ax + ux, ay + uy, az + uz, 1, 0);
  fn(ax + vx, ay + vy, az + vz, 0, 1);
  const L = Math.max(lu, lv, lw);
  if (L <= step) return;
  //
  let o = 0;
  if (lu <= lv && lu <= lw) o = 2;
  else if (lv <= lu && lv <= lw) o = 1;
  const n = Math.ceil(L / step),
    s = Math.min(lu, lv, lw);
  for (let i = 1; i < n; i++) {
    const f = i / n,
      m = Math.max(1, Math.ceil((s * f) / step));
    for (let k = 0; k <= m; k++) {
      const g = (k / m) * f;
      let u, v;
      if (o === 0) {
        u = f - g;
        v = g;
      } else if (o === 1) {
        u = 1 - f;
        v = g;
      } else {
        v = 1 - f;
        u = g;
      }
      fn(ax + ux * u + vx * v, ay + uy * u + vy * v, az + uz * u + vz * v, u, v);
    }
  }
  const m = Math.ceil(s / step);
  for (let k = 1; k < m; k++) {
    const g = k / m;
    let u, v;
    if (o === 0) {
      u = 1 - g;
      v = g;
    } else if (o === 1) {
      u = 0;
      v = g;
    } else {
      v = 0;
      u = g;
    }
    fn(ax + ux * u + vx * v, ay + uy * u + vy * v, az + uz * u + vz * v, u, v);
  }
}

/*                                                       */
export function tri2(P, a, b, c, px, py, pz) {
  const ax = P[a],
    ay = P[a + 1],
    az = P[a + 2],
    bx = P[b],
    by = P[b + 1],
    bz = P[b + 2],
    cx = P[c],
    cy = P[c + 1],
    cz = P[c + 2];
  const abx = bx - ax,
    aby = by - ay,
    abz = bz - az,
    acx = cx - ax,
    acy = cy - ay,
    acz = cz - az;
  let x = ax,
    y = ay,
    z = az;
  const apx = px - ax,
    apy = py - ay,
    apz = pz - az,
    d1 = abx * apx + aby * apy + abz * apz,
    d2 = acx * apx + acy * apy + acz * apz;
  if (d1 > 0 || d2 > 0) {
    const bpx = px - bx,
      bpy = py - by,
      bpz = pz - bz,
      d3 = abx * bpx + aby * bpy + abz * bpz,
      d4 = acx * bpx + acy * bpy + acz * bpz,
      vc = d1 * d4 - d3 * d2;
    if (d3 >= 0 && d4 <= d3) {
      x = bx;
      y = by;
      z = bz;
    } else if (vc <= 0 && d1 >= 0 && d3 <= 0) {
      const v = d1 / (d1 - d3);
      x += v * abx;
      y += v * aby;
      z += v * abz;
    } else {
      const cpx = px - cx,
        cpy = py - cy,
        cpz = pz - cz,
        d5 = abx * cpx + aby * cpy + abz * cpz,
        d6 = acx * cpx + acy * cpy + acz * cpz,
        vb = d5 * d2 - d1 * d6;
      if (d6 >= 0 && d5 <= d6) {
        x = cx;
        y = cy;
        z = cz;
      } else if (vb <= 0 && d2 >= 0 && d6 <= 0) {
        const w = d2 / (d2 - d6);
        x += w * acx;
        y += w * acy;
        z += w * acz;
      } else {
        const va = d3 * d6 - d5 * d4;
        if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
          const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
          x = bx + w * (cx - bx);
          y = by + w * (cy - by);
          z = bz + w * (cz - bz);
        } else {
          const den = 1 / (va + vb + vc),
            v = vb * den,
            w = vc * den;
          x += abx * v + acx * w;
          y += aby * v + acy * w;
          z += abz * v + acz * w;
        }
      }
    }
  }
  x -= px;
  y -= py;
  z -= pz;
  return x * x + y * y + z * z;
}

export function bounds(P, I, pad = 0) {
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < I.length; i++) {
    const v = I[i] * 3;
    for (let k = 0; k < 3; k++) {
      const q = P[v + k];
      if (q < lo[k]) lo[k] = q;
      if (q > hi[k]) hi[k] = q;
    }
  }
  for (let k = 0; k < 3; k++) {
    lo[k] -= pad;
    hi[k] += pad;
  }
  return { lo, hi };
}
/*                                            */
export function within(P, I, B) {
  const out = [],
    { lo, hi } = B;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    let k = 0;
    for (; k < 3; k++) {
      const p = P[a + k],
        q = P[b + k],
        r = P[c + k];
      if ((p < lo[k] && q < lo[k] && r < lo[k]) || (p > hi[k] && q > hi[k] && r > hi[k])) break;
    }
    if (k === 3) out.push(I[t], I[t + 1], I[t + 2]);
  }
  return out;
}

/* 
                                                                                                                   
                                                                                                       
 */
export function solid(P, I, box, h = 0.006) {
  const all = bounds(P, I),
    lo = [0, 1, 2].map((k) => Math.max(all.lo[k], box ? box.lo[k] : -1e9)),
    hi = [0, 1, 2].map((k) => Math.min(all.hi[k], box ? box.hi[k] : 1e9));
  const none = lo[0] >= hi[0] || lo[1] >= hi[1] || lo[2] >= hi[2];
  if (none) return { none, lo, hi, inside: () => false, dist: (x, y, z, m) => m, depth: () => 0, near: [] };
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1,
    ny = Math.ceil((hi[1] - lo[1]) / h) + 1,
    nz = Math.ceil((hi[2] - lo[2]) / h) + 1;
  const cols = new Array(nx * ny),
    cells = new Array(nx * ny * nz),
    near = [];
  const cl = (v, n) => (v < 0 ? 0 : v >= n ? n - 1 : v);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const x0 = Math.min(P[a], P[b], P[c]),
      x1 = Math.max(P[a], P[b], P[c]);
    if (x1 < lo[0] || x0 > hi[0]) continue;
    const y0 = Math.min(P[a + 1], P[b + 1], P[c + 1]),
      y1 = Math.max(P[a + 1], P[b + 1], P[c + 1]);
    if (y1 < lo[1] || y0 > hi[1]) continue;
    const z0 = Math.min(P[a + 2], P[b + 2], P[c + 2]),
      z1 = Math.max(P[a + 2], P[b + 2], P[c + 2]);
    const i0 = cl(Math.floor((x0 - lo[0]) / h), nx),
      i1 = cl(Math.floor((x1 - lo[0]) / h), nx),
      j0 = cl(Math.floor((y0 - lo[1]) / h), ny),
      j1 = cl(Math.floor((y1 - lo[1]) / h), ny);
    const inZ = z1 >= lo[2] && z0 <= hi[2];
    const k0 = cl(Math.floor((z0 - lo[2]) / h), nz),
      k1 = cl(Math.floor((z1 - lo[2]) / h), nz);
    if (inZ) near.push(I[t], I[t + 1], I[t + 2]);
    if (z1 < lo[2]) continue;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const q = j * nx + i;
        (cols[q] || (cols[q] = [])).push(t);
        if (inZ)
          for (let k = k0; k <= k1; k++) {
            const r = k * nx * ny + q;
            (cells[r] || (cells[r] = [])).push(t);
          }
      }
  }
  const inside = (x, y, z) => {
    if (x <= lo[0] || y <= lo[1] || z <= lo[2] || x >= hi[0] || y >= hi[1] || z >= hi[2]) return false;
    const L = cols[Math.floor((y - lo[1]) / h) * nx + Math.floor((x - lo[0]) / h)];
    if (!L) return false;
    let w = 0;
    for (let n = 0; n < L.length; n++) {
      const t = L[n],
        a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      if (P[a + 2] < z && P[b + 2] < z && P[c + 2] < z) continue;
      const ax = P[a] - x,
        ay = P[a + 1] - y,
        bx = P[b] - x,
        by = P[b + 1] - y,
        cx = P[c] - x,
        cy = P[c + 1] - y;
      let e0 = ax * by - ay * bx,
        e1 = bx * cy - by * cx,
        e2 = cx * ay - cy * ax,
        s = 1;
      if (e0 + e1 + e2 < 0) {
        s = -1;
      }
      //
      const side = (e, px, py, qx, qy) => {
        const f = e * s;
        if (f !== 0) return f > 0;
        const dy = (qy - py) * s,
          dx = (qx - px) * s;
        return dy > 0 || (dy === 0 && dx > 0);
      };
      if (!side(e0, ax, ay, bx, by) || !side(e1, bx, by, cx, cy) || !side(e2, cx, cy, ax, ay)) continue;
      const S = e0 + e1 + e2;
      if (S === 0) continue;
      const zz = (e1 * P[a + 2] + e2 * P[b + 2] + e0 * P[c + 2]) / S;
      if (zz > z) w += s;
    }
    return w !== 0;
  };
  const stamp = new Int32Array(I.length / 3);
  let mark = 0;
  const out = { t: -1, hit: -1 };
  const dist = (x, y, z, max = 0.03) => {
    let best = max * max,
      bt = -1;
    mark++;
    const i0 = cl(Math.floor((x - max - lo[0]) / h), nx),
      i1 = cl(Math.floor((x + max - lo[0]) / h), nx),
      j0 = cl(Math.floor((y - max - lo[1]) / h), ny),
      j1 = cl(Math.floor((y + max - lo[1]) / h), ny),
      k0 = cl(Math.floor((z - max - lo[2]) / h), nz),
      k1 = cl(Math.floor((z + max - lo[2]) / h), nz);
    for (let k = k0; k <= k1; k++)
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const L = cells[(k * ny + j) * nx + i];
          if (!L) continue;
          for (let n = 0; n < L.length; n++) {
            const t = L[n];
            if (stamp[t / 3] === mark) continue;
            stamp[t / 3] = mark;
            const d = tri2(P, I[t] * 3, I[t + 1] * 3, I[t + 2] * 3, x, y, z);
            if (d < best) {
              best = d;
              bt = t;
            }
          }
        }
    out.t = bt;
    return Math.sqrt(best);
  };
  /*                                                                               */
  //
  const state = new Int8Array(nx * ny * nz);
  const within_ = (x, y, z) => {
    if (x <= lo[0] || y <= lo[1] || z <= lo[2] || x >= hi[0] || y >= hi[1] || z >= hi[2]) return false;
    const i = Math.floor((x - lo[0]) / h),
      j = Math.floor((y - lo[1]) / h),
      k = Math.floor((z - lo[2]) / h),
      r = (k * ny + j) * nx + i;
    if (cells[r]) return inside(x, y, z);
    if (!state[r])
      state[r] = inside(
        lo[0] + Math.min((i + 0.5) * h, hi[0] - lo[0] - 1e-7),
        lo[1] + Math.min((j + 0.5) * h, hi[1] - lo[1] - 1e-7),
        lo[2] + Math.min((k + 0.5) * h, hi[2] - lo[2] - 1e-7),
      )
        ? 1
        : -1;
    return state[r] > 0;
  };
  const depth = (x, y, z, least = 0, max = 0.04) => {
    if (!within_(x, y, z)) return 0;
    if (least > 0 && dist(x, y, z, least) < least) return 0;
    const d = dist(x, y, z, max);
    out.hit = out.t;
    return d;
  };
  return { none, lo, hi, inside, dist, depth, near, out, P, I };
}

/*                                                                                                                 */
export function probe(P, I, S, least = 0, each = null, step = STEP) {
  let best = 0,
    at = null,
    tri = -1;
  if (S.none) return { d: 0, at, tri };
  const L = within(P, I, S);
  for (let t = 0; t < L.length; t += 3) {
    over(P, L[t] * 3, L[t + 1] * 3, L[t + 2] * 3, step, (x, y, z) => {
      const d = S.depth(x, y, z, each ? least : Math.max(least, best));
      if (d <= 0) return;
      if (each) each(x, y, z, d, t, L);
      if (d > best) {
        best = d;
        at = [x, y, z];
        tri = t;
      }
    });
  }
  return { d: best, at, tri, L };
}

/*                                                                                                                                         */
export function capped(R, I) {
  const nv = R.length / 3,
    key = new Map(),
    w = new Int32Array(nv);
  for (let v = 0; v < nv; v++) {
    const k = Math.round(R[v * 3] * 5e4) + ',' + Math.round(R[v * 3 + 1] * 5e4) + ',' + Math.round(R[v * 3 + 2] * 5e4);
    if (!key.has(k)) key.set(k, v);
    w[v] = key.get(k);
  }
  const E = new Map();
  for (let t = 0; t < I.length; t += 3)
    for (let j = 0; j < 3; j++) {
      const u = w[I[t + j]],
        v = w[I[t + ((j + 1) % 3)]];
      if (u === v) continue;
      const k = u < v ? u * 1e6 + v : v * 1e6 + u,
        e = E.get(k);
      if (e) e[2]++;
      else E.set(k, [u, v, 1]);
    }
  const open = [...E.values()].filter((e) => e[2] === 1),
    par = new Map(),
    f = (x) => {
      while (par.has(x) && par.get(x) !== x) x = par.get(x);
      return x;
    };
  for (const [u, v] of open) {
    const a = f(u),
      b = f(v);
    if (a !== b) par.set(a, b);
  }
  const loops = new Map();
  for (const [u, v] of open) {
    const r = f(u);
    if (!loops.has(r)) loops.set(r, []);
    loops.get(r).push([u, v]);
  }
  const L = [...loops.values()],
    out = new Uint32Array(I.length + open.length * 3);
  out.set(I);
  let n = I.length;
  L.forEach((l, i) => {
    for (const [u, v] of l) {
      out[n++] = v;
      out[n++] = u;
      out[n++] = nv + i;
    }
  });
  const fill = (P) => {
    if (!L.length) return P;
    const Q = new Float32Array((nv + L.length) * 3);
    Q.set(P);
    L.forEach((l, i) => {
      let x = 0,
        y = 0,
        z = 0;
      for (const [u] of l) {
        x += P[u * 3];
        y += P[u * 3 + 1];
        z += P[u * 3 + 2];
      }
      const o = (nv + i) * 3;
      Q[o] = x / l.length;
      Q[o + 1] = y / l.length;
      Q[o + 2] = z / l.length;
    });
    return Q;
  };
  return { I: out, open: open.length, loops: L.length, fill };
}

/*                                                                                   */
export function heights(P, I, box, low, h = 0.008) {
  const x0 = box.lo[0],
    y0 = box.lo[1],
    nx = Math.ceil((box.hi[0] - x0) / h) + 1,
    ny = Math.ceil((box.hi[1] - y0) / h) + 1,
    cols = new Array(nx * ny);
  let top = -1e9,
    bot = 1e9;
  const L = [],
    ext = new Float32Array(nx * ny).fill(low ? 1e9 : -1e9);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const i0 = Math.floor((Math.min(P[a], P[b], P[c]) - x0) / h),
      i1 = Math.floor((Math.max(P[a], P[b], P[c]) - x0) / h);
    if (i1 < 0 || i0 >= nx) continue;
    const j0 = Math.floor((Math.min(P[a + 1], P[b + 1], P[c + 1]) - y0) / h),
      j1 = Math.floor((Math.max(P[a + 1], P[b + 1], P[c + 1]) - y0) / h);
    if (j1 < 0 || j0 >= ny) continue;
    const zl = Math.min(P[a + 2], P[b + 2], P[c + 2]),
      zh = Math.max(P[a + 2], P[b + 2], P[c + 2]);
    if (low ? zl > box.hi[2] : zh < box.lo[2]) continue;
    if (zh > top) top = zh;
    if (zl < bot) bot = zl;
    L.push(I[t], I[t + 1], I[t + 2]);
    for (let j = Math.max(0, j0); j <= Math.min(ny - 1, j1); j++)
      for (let i = Math.max(0, i0); i <= Math.min(nx - 1, i1); i++) {
        const q = j * nx + i;
        (cols[q] || (cols[q] = [])).push(t);
        if (low ? zl < ext[q] : zh > ext[q]) ext[q] = low ? zl : zh;
      }
  }
  const none = low ? 1e9 : -1e9;
  const at = (x, y) => {
    const i = Math.floor((x - x0) / h),
      j = Math.floor((y - y0) / h);
    let m = none;
    if (i < 0 || j < 0 || i >= nx || j >= ny) return m;
    const C = cols[j * nx + i];
    if (!C) return m;
    for (let n = 0; n < C.length; n++) {
      const t = C[n],
        a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        det = ux * vy - vx * uy;
      if (det > -1e-12 && det < 1e-12) continue;
      const px = x - P[a],
        py = y - P[a + 1],
        u = (px * vy - vx * py) / det,
        v = (ux * py - px * uy) / det;
      if (u < -1e-5 || v < -1e-5 || u + v > 1.00001) continue;
      const z = P[a + 2] + u * (P[b + 2] - P[a + 2]) + v * (P[c + 2] - P[a + 2]);
      if (low ? z < m : z > m) m = z;
    }
    return m;
  };
  //
  const reach = (Q, a, b, c) => {
    const i0 = Math.max(0, Math.floor((Math.min(Q[a], Q[b], Q[c]) - x0) / h)),
      i1 = Math.min(nx - 1, Math.floor((Math.max(Q[a], Q[b], Q[c]) - x0) / h));
    const j0 = Math.max(0, Math.floor((Math.min(Q[a + 1], Q[b + 1], Q[c + 1]) - y0) / h)),
      j1 = Math.min(ny - 1, Math.floor((Math.max(Q[a + 1], Q[b + 1], Q[c + 1]) - y0) / h));
    let m = none;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const v = ext[j * nx + i];
        if (low ? v < m : v > m) m = v;
      }
    return m;
  };
  return { at, top, bot, L, reach };
}

/* 
                                                                                                                       
                                                           
 */
export function under(P, I, Q, J, gap, hit, step = STEP) {
  const box = bounds(Q, J, 0.002),
    below = heights(P, I, box, false);
  if (!below.L.length) return 0;
  box.hi[2] = below.top + gap;
  const above = heights(Q, J, box, true);
  if (!above.L.length) return 0;
  let n = 0;
  const A = above.L,
    B = below.L;
  for (let t = 0; t < A.length; t += 3) {
    const a = A[t] * 3,
      b = A[t + 1] * 3,
      c = A[t + 2] * 3,
      lim = below.reach(Q, a, b, c) + gap;
    if (Q[a + 2] > lim && Q[b + 2] > lim && Q[c + 2] > lim) continue;
    over(Q, a, b, c, step, (x, y, z) => {
      if (z > lim) return;
      n++;
      const d = below.at(x, y) + gap - z;
      if (d > 0) hit(x, y, d);
    });
  }
  for (let t = 0; t < B.length; t += 3) {
    const a = B[t] * 3,
      b = B[t + 1] * 3,
      c = B[t + 2] * 3,
      low = above.reach(P, a, b, c) - gap;
    if (P[a + 2] < low && P[b + 2] < low && P[c + 2] < low) continue;
    over(P, a, b, c, step, (x, y, z) => {
      if (z < low) return;
      n++;
      const d = z + gap - above.at(x, y);
      if (d > 0) hit(x, y, d);
    });
  }
  return n;
}
