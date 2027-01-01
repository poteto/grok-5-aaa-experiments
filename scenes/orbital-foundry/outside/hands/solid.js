//
//
//

/*                                                      */
export function closest(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz, out) {
  const abx = bx - ax,
    aby = by - ay,
    abz = bz - az,
    acx = cx - ax,
    acy = cy - ay,
    acz = cz - az;
  let apx = px - ax,
    apy = py - ay,
    apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz,
    d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) {
    out[0] = ax;
    out[1] = ay;
    out[2] = az;
    return;
  }
  const bpx = px - bx,
    bpy = py - by,
    bpz = pz - bz,
    d3 = abx * bpx + aby * bpy + abz * bpz,
    d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) {
    out[0] = bx;
    out[1] = by;
    out[2] = bz;
    return;
  }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    out[0] = ax + v * abx;
    out[1] = ay + v * aby;
    out[2] = az + v * abz;
    return;
  }
  const cpx = px - cx,
    cpy = py - cy,
    cpz = pz - cz,
    d5 = abx * cpx + aby * cpy + abz * cpz,
    d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) {
    out[0] = cx;
    out[1] = cy;
    out[2] = cz;
    return;
  }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    out[0] = ax + w * acx;
    out[1] = ay + w * acy;
    out[2] = az + w * acz;
    return;
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    out[0] = bx + w * (cx - bx);
    out[1] = by + w * (cy - by);
    out[2] = bz + w * (cz - bz);
    return;
  }
  const den = 1 / (va + vb + vc),
    v = vb * den,
    w = vc * den;
  out[0] = ax + abx * v + acx * w;
  out[1] = ay + aby * v + acy * w;
  out[2] = az + abz * v + acz * w;
}

import { topology, gather, Solid } from './wind.js';
import { spreadIn, cells } from './faces.js';
/*                                                                                                   */
export function shells(P, I, { cap = true, rings = false, sheets = false } = {}) {
  const topo = topology(P, I),
    V = gather(topo, P),
    S = new Solid(topo, V, { cap, rings });
  const idx = Array.from(S.I),
    grp = Array.from(S.grp),
    kind = S.groups.map((g) => (g.closed ? 1 : 2));
  if (sheets)
    for (const d of S.dropped) {
      const g = kind.length;
      kind.push(0);
      for (const t of d.s.tris) {
        idx.push(topo.T[t * 3], topo.T[t * 3 + 1], topo.T[t * 3 + 2]);
        grp.push(g);
      }
    }
  const Q = Float32Array.from(S.V),
    J = Int32Array.from(idx),
    nt = grp.length,
    nc = kind.length;
  const count = new Int32Array(nc);
  for (let t = 0; t < nt; t++) count[grp[t]]++;
  const start = new Int32Array(nc + 1);
  for (let c = 0; c < nc; c++) start[c + 1] = start[c] + count[c];
  const fill = start.slice(0, nc),
    tris = new Int32Array(nt);
  for (let t = 0; t < nt; t++) tris[fill[grp[t]]++] = t;
  const box = new Float32Array(nc * 6),
    all = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (let c = 0; c < nc; c++) {
    const B = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let q = start[c]; q < start[c + 1]; q++)
      for (let e = 0; e < 3; e++) {
        const v = J[tris[q] * 3 + e] * 3;
        for (let k = 0; k < 3; k++) {
          const x = Q[v + k];
          if (x < B[k]) B[k] = x;
          if (x > B[k + 3]) B[k + 3] = x;
        }
      }
    box.set(B, c * 6);
    for (let k = 0; k < 3; k++) {
      all[k] = Math.min(all[k], B[k]);
      all[k + 3] = Math.max(all[k + 3], B[k + 3]);
    }
  }
  return { P: Q, I: J, nc, start, tris, box, kind: Uint8Array.from(kind), all, S, topo, nv: topo.nv };
}

/*                                                                                       */
export function field(S, lo, hi, h = 0.003, opt = {}) {
  const { P, I } = S,
    band = opt.band ?? 0.006,
    far = opt.far ?? 0.06,
    skin = opt.skin ?? 0.0006;
  const nx = Math.max(2, Math.ceil((hi[0] - lo[0]) / h) + 1),
    ny = Math.max(2, Math.ceil((hi[1] - lo[1]) / h) + 1),
    nz = Math.max(2, Math.ceil((hi[2] - lo[2]) / h) + 1);
  const N = [nx, ny, nz],
    st = [1, nx, nx * ny],
    n = nx * ny * nz;
  const ox = lo[0],
    oy = lo[1],
    oz = lo[2],
    O = [ox, oy, oz];
  const list = [];
  for (let c = 0; c < S.nc; c++) {
    const b = c * 6;
    if (
      S.box[b] > hi[0] + band ||
      S.box[b + 3] < lo[0] - band ||
      S.box[b + 1] > hi[1] + band ||
      S.box[b + 4] < lo[1] - band ||
      S.box[b + 2] > hi[2] + band ||
      S.box[b + 5] < lo[2] - band
    )
      continue;
    list.push(c);
  }
  if (!list.length) return null;
  const inside = new Uint8Array(n);
  const jx = 1.234e-6,
    jy = 2.345e-6;
  const range = (c, a) => [
    Math.max(0, Math.ceil((S.box[c * 6 + a] - O[a]) / h)),
    Math.min(N[a] - 1, Math.floor((S.box[c * 6 + 3 + a] - O[a]) / h)),
  ];
  const cast = (c, ax, mark) => {
    const u = (ax + 1) % 3,
      v = (ax + 2) % 3,
      [u0, u1] = range(c, u),
      [v0, v1] = range(c, v),
      [w0, w1] = range(c, ax);
    if (u1 < u0 || v1 < v0 || w1 < w0) return;
    const W = u1 - u0 + 1,
      H = v1 - v0 + 1,
      hits = [];
    for (let q = S.start[c]; q < S.start[c + 1]; q++) {
      const t = S.tris[q] * 3,
        a = I[t] * 3,
        b = I[t + 1] * 3,
        d = I[t + 2] * 3;
      const au = (P[a + u] - O[u] - jx) / h,
        av = (P[a + v] - O[v] - jy) / h,
        bu = (P[b + u] - O[u] - jx) / h,
        bv = (P[b + v] - O[v] - jy) / h,
        cu = (P[d + u] - O[u] - jx) / h,
        cv = (P[d + v] - O[v] - jy) / h;
      const i0 = Math.max(u0, Math.ceil(Math.min(au, bu, cu))),
        i1 = Math.min(u1, Math.floor(Math.max(au, bu, cu)));
      if (i1 < i0) continue;
      const j0 = Math.max(v0, Math.ceil(Math.min(av, bv, cv))),
        j1 = Math.min(v1, Math.floor(Math.max(av, bv, cv)));
      if (j1 < j0) continue;
      const ar = (bu - au) * (cv - av) - (bv - av) * (cu - au);
      if (Math.abs(ar) < 1e-12) continue;
      const aw = P[a + ax],
        bw = P[b + ax],
        cw = P[d + ax],
        sg = ar > 0 ? 1 : -1;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const e0 = (bu - i) * (cv - j) - (bv - j) * (cu - i),
            e1 = (cu - i) * (av - j) - (cv - j) * (au - i),
            e2 = (au - i) * (bv - j) - (av - j) * (bu - i);
          if (sg > 0 ? e0 < 0 || e1 < 0 || e2 < 0 : e0 > 0 || e1 > 0 || e2 > 0) continue;
          hits.push((j - v0) * W + (i - u0), (aw * e0 + bw * e1 + cw * e2) / ar, sg);
        }
    }
    const m = hits.length / 3;
    if (m < 2) return;
    const ord = new Int32Array(m);
    for (let i = 0; i < m; i++) ord[i] = i;
    ord.sort((p, q) => hits[p * 3] - hits[q * 3] || hits[p * 3 + 1] - hits[q * 3 + 1]);
    const sw = st[ax];
    for (let i = 0; i < m;) {
      const col = hits[ord[i] * 3];
      let e = i;
      while (e < m && hits[ord[e] * 3] === col) e++;
      const base = (u0 + (col % W)) * st[u] + (v0 + ((col / W) | 0)) * st[v];
      let wn = 0;
      for (let k = i; k < e - 1; k++) {
        const p = ord[k] * 3,
          q = ord[k + 1] * 3;
        if (hits[p + 2] === hits[q + 2] && Math.abs(hits[p + 1] - hits[q + 1]) < 1e-7 && k === i) {
          /*             */
        }
        wn += hits[p + 2];
        if (wn === 0) continue;
        const k0 = Math.max(w0, Math.ceil((hits[p + 1] - O[ax]) / h)),
          k1 = Math.min(w1, Math.floor((hits[q + 1] - O[ax]) / h));
        for (let w = k0; w <= k1; w++) mark(base + w * sw);
      }
      i = e;
    }
  };
  const set = (i) => {
    inside[i] = 1;
  };
  let votes = null;
  const vote = (i) => {
    votes[i]++;
  };
  for (const c of list) {
    if (S.kind[c] === 1) cast(c, 0, set);
    else if (S.kind[c] === 2) {
      votes ||= new Uint8Array(n);
      cast(c, 0, vote);
      cast(c, 1, vote);
      cast(c, 2, vote);
      const [a0, a1] = range(c, 0),
        [b0, b1] = range(c, 1),
        [c0, c1] = range(c, 2);
      for (let k = c0; k <= c1; k++)
        for (let j = b0; j <= b1; j++)
          for (let i = a0; i <= a1; i++) {
            const q = i + j * nx + k * nx * ny;
            if (votes[q] >= 2) inside[q] = 1;
            votes[q] = 0;
          }
    }
  }
  //
  const D = new Float32Array(n).fill(1e9),
    cp = [0, 0, 0],
    b2 = band * band;
  const near = [];
  for (const c of list) {
    const off = S.kind[c] ? 0 : skin;
    for (let q = S.start[c]; q < S.start[c + 1]; q++) {
      const t = S.tris[q] * 3,
        a = I[t] * 3,
        b = I[t + 1] * 3,
        d = I[t + 2] * 3;
      const ax = P[a],
        ay = P[a + 1],
        az = P[a + 2],
        bx = P[b],
        by = P[b + 1],
        bz = P[b + 2],
        cx = P[d],
        cy = P[d + 1],
        cz = P[d + 2];
      const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - band - ox) / h)),
        i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) + band - ox) / h));
      if (i1 < i0) continue;
      const j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - band - oy) / h)),
        j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, cy) + band - oy) / h));
      if (j1 < j0) continue;
      const k0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - band - oz) / h)),
        k1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) + band - oz) / h));
      if (k1 < k0) continue;
      let mx = (by - ay) * (cz - az) - (bz - az) * (cy - ay),
        my = (bz - az) * (cx - ax) - (bx - ax) * (cz - az),
        mz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      const ml = Math.hypot(mx, my, mz);
      if (ml < 1e-14) continue;
      mx /= ml;
      my /= ml;
      mz /= ml;
      const pl = mx * ax + my * ay + mz * az;
      near.push(S.tris[q]);
      for (let k = k0; k <= k1; k++) {
        const z = oz + k * h;
        for (let j = j0; j <= j1; j++) {
          const y = oy + j * h,
            r0 = my * y + mz * z - pl;
          let ia = i0,
            ib = i1;
          if (Math.abs(mx) > 1e-4) {
            const s0 = ((-band - r0) / mx - ox) / h,
              s1 = ((band - r0) / mx - ox) / h;
            ia = Math.max(i0, Math.ceil(Math.min(s0, s1)));
            ib = Math.min(i1, Math.floor(Math.max(s0, s1)));
          } else if (Math.abs(r0 + mx * ox) > band + Math.abs(mx) * nx * h) continue;
          for (let i = ia; i <= ib; i++) {
            const x = ox + i * h;
            closest(x, y, z, ax, ay, az, bx, by, bz, cx, cy, cz, cp);
            const dx = x - cp[0],
              dy = y - cp[1],
              dz = z - cp[2],
              d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < b2) {
              const id = i + j * nx + k * nx * ny,
                dd = Math.sqrt(d2) - off;
              if (dd < D[id]) D[id] = dd;
            }
          }
        }
      }
    }
  }
  //
  const s1 = h,
    s2 = h * Math.SQRT2;
  for (let i = 0; i < n; i++) if (D[i] > 1e8) D[i] = far;
  const nxy = nx * ny;
  const relax = (i, j, s) => {
    const v = D[j] + s;
    if (v < D[i]) D[i] = v;
  };
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const q = i + j * nx + k * nxy;
        if (D[q] <= band) continue;
        if (i > 0) relax(q, q - 1, s1);
        if (j > 0) {
          relax(q, q - nx, s1);
          if (i > 0) relax(q, q - nx - 1, s2);
          if (i < nx - 1) relax(q, q - nx + 1, s2);
        }
        if (k > 0) {
          relax(q, q - nxy, s1);
          if (i > 0) relax(q, q - nxy - 1, s2);
          if (i < nx - 1) relax(q, q - nxy + 1, s2);
          if (j > 0) relax(q, q - nxy - nx, s2);
          if (j < ny - 1) relax(q, q - nxy + nx, s2);
        }
      }
  for (let k = nz - 1; k >= 0; k--)
    for (let j = ny - 1; j >= 0; j--)
      for (let i = nx - 1; i >= 0; i--) {
        const q = i + j * nx + k * nxy;
        if (D[q] <= band) continue;
        if (i < nx - 1) relax(q, q + 1, s1);
        if (j < ny - 1) {
          relax(q, q + nx, s1);
          if (i > 0) relax(q, q + nx - 1, s2);
          if (i < nx - 1) relax(q, q + nx + 1, s2);
        }
        if (k < nz - 1) {
          relax(q, q + nxy, s1);
          if (i > 0) relax(q, q + nxy - 1, s2);
          if (i < nx - 1) relax(q, q + nxy + 1, s2);
          if (j > 0) relax(q, q + nxy - nx, s2);
          if (j < ny - 1) relax(q, q + nxy + nx, s2);
        }
      }
  //
  const E = new Float32Array(n);
  let any = false;
  for (let i = 0; i < n; i++) {
    if (inside[i]) {
      E[i] = far;
      any = true;
    } else E[i] = -Math.min(D[i], h);
  }
  if (any) {
    const rl = (i, j, s) => {
      const v = E[j] + s;
      if (v < E[i]) E[i] = v;
    };
    for (let k = 0; k < nz; k++)
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const q = i + j * nx + k * nxy;
          if (!inside[q]) continue;
          if (i > 0) rl(q, q - 1, s1);
          if (j > 0) {
            rl(q, q - nx, s1);
            if (i > 0) rl(q, q - nx - 1, s2);
            if (i < nx - 1) rl(q, q - nx + 1, s2);
          }
          if (k > 0) {
            rl(q, q - nxy, s1);
            if (i > 0) rl(q, q - nxy - 1, s2);
            if (i < nx - 1) rl(q, q - nxy + 1, s2);
            if (j > 0) rl(q, q - nxy - nx, s2);
            if (j < ny - 1) rl(q, q - nxy + nx, s2);
          }
        }
    for (let k = nz - 1; k >= 0; k--)
      for (let j = ny - 1; j >= 0; j--)
        for (let i = nx - 1; i >= 0; i--) {
          const q = i + j * nx + k * nxy;
          if (!inside[q]) continue;
          if (i < nx - 1) rl(q, q + 1, s1);
          if (j < ny - 1) {
            rl(q, q + nx, s1);
            if (i > 0) rl(q, q + nx - 1, s2);
            if (i < nx - 1) rl(q, q + nx + 1, s2);
          }
          if (k < nz - 1) {
            rl(q, q + nxy, s1);
            if (i > 0) rl(q, q + nxy - 1, s2);
            if (i < nx - 1) rl(q, q + nxy + 1, s2);
            if (j > 0) rl(q, q + nxy - nx, s2);
            if (j < ny - 1) rl(q, q + nxy + nx, s2);
          }
        }
    for (let i = 0; i < n; i++)
      if (inside[i]) D[i] = -(D[i] <= band && E[i] < D[i] + 1.6 * h ? D[i] : Math.max(E[i], Math.min(D[i], band)));
  }
  const grow = opt.grow || 0;
  const ih = 1 / h,
    mx = nx - 1.001,
    my = ny - 1.001,
    mz = nz - 1.001;
  const at = (x, y, z) => {
    let fx = (x - ox) * ih,
      fy = (y - oy) * ih,
      fz = (z - oz) * ih,
      ex = 0;
    if (fx < 0) {
      ex -= fx;
      fx = 0;
    } else if (fx > mx) {
      ex += fx - mx;
      fx = mx;
    }
    if (fy < 0) {
      ex -= fy;
      fy = 0;
    } else if (fy > my) {
      ex += fy - my;
      fy = my;
    }
    if (fz < 0) {
      ex -= fz;
      fz = 0;
    } else if (fz > mz) {
      ex += fz - mz;
      fz = mz;
    }
    const i = fx | 0,
      j = fy | 0,
      k = fz | 0,
      u = fx - i,
      v = fy - j,
      w = fz - k,
      q = i + j * nx + k * nxy;
    const a = D[q] + (D[q + 1] - D[q]) * u,
      b = D[q + nx] + (D[q + nx + 1] - D[q + nx]) * u;
    const r = q + nxy,
      c = D[r] + (D[r + 1] - D[r]) * u,
      d = D[r + nx] + (D[r + nx + 1] - D[r + nx]) * u;
    const e = a + (b - a) * v,
      f = c + (d - c) * v;
    return e + (f - e) * w + ex * h - grow;
  };
  //
  const seen = new Set(),
    pts = [],
    step = opt.step ?? 0.0025,
    q = 1 / (step * 0.6);
  const take = (x, y, z) => {
    const key = (Math.round((x - ox) * q) * 4096 + Math.round((y - oy) * q)) * 4096 + Math.round((z - oz) * q);
    if (seen.has(key)) return;
    seen.add(key);
    if (at(x, y, z) > -0.0012 - grow) pts.push(x, y, z);
  };
  for (const t of near) {
    const a = I[t * 3],
      b = I[t * 3 + 1],
      c = I[t * 3 + 2];
    if (a >= S.nv || b >= S.nv || c >= S.nv) continue;
    for (const w of [a, b, c]) {
      const v = w * 3,
        x = P[v],
        y = P[v + 1],
        z = P[v + 2];
      if (x >= lo[0] && y >= lo[1] && z >= lo[2] && x <= hi[0] && y <= hi[1] && z <= hi[2]) take(x, y, z);
    }
    spreadIn(P, a * 3, b * 3, c * 3, step, lo, hi, take);
  }
  const G = cells(pts);
  return {
    S,
    at,
    h,
    far,
    lo,
    hi: [ox + (nx - 1) * h, oy + (ny - 1) * h, oz + (nz - 1) * h],
    pts: G.pts,
    G,
    near,
    D,
    N,
  };
}
