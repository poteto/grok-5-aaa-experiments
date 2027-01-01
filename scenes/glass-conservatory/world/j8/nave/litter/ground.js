import { clamp } from './mesh.js';

export function raster(P, I, G, cb, stride = 3, keep) {
  const { x0, z0, c, nx, nz } = G,
    ic = 1 / c,
    x1 = x0 + nx * c,
    z1 = z0 + nz * c;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      e = I[t + 2],
      A = a * stride,
      B = b * stride,
      E = e * stride;
    if (
      (P[A + 2] < z0 && P[B + 2] < z0 && P[E + 2] < z0) ||
      (P[A + 2] > z1 && P[B + 2] > z1 && P[E + 2] > z1) ||
      (P[A] < x0 && P[B] < x0 && P[E] < x0) ||
      (P[A] > x1 && P[B] > x1 && P[E] > x1)
    )
      continue;
    const ax = (P[A] - x0) * ic,
      az = (P[A + 2] - z0) * ic,
      bx = (P[B] - x0) * ic - ax,
      bz = (P[B + 2] - z0) * ic - az,
      cx = (P[E] - x0) * ic - ax,
      cz = (P[E + 2] - z0) * ic - az;
    const i0 = Math.max(0, Math.floor(ax + Math.min(0, bx, cx))),
      i1 = Math.min(nx - 1, Math.ceil(ax + Math.max(0, bx, cx)));
    if (i0 > i1) continue;
    const j0 = Math.max(0, Math.floor(az + Math.min(0, bz, cz))),
      j1 = Math.min(nz - 1, Math.ceil(az + Math.max(0, bz, cz)));
    if (j0 > j1) continue;
    const det = bx * cz - cx * bz;
    if (Math.abs(det) < 1e-12) continue;
    if (keep && !keep(a, b, e)) continue;
    const ya = P[A + 1],
      yb = P[B + 1] - ya,
      yc = P[E + 1] - ya,
      id = 1 / det;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const px = i + 0.5 - ax,
          pz = j + 0.5 - az,
          u = (px * cz - cx * pz) * id,
          v = (bx * pz - px * bz) * id;
        if (u < -0.002 || v < -0.002 || u + v > 1.002) continue;
        cb(j * nx + i, ya + yb * u + yc * v, a, b, e, u, v);
      }
  }
}
export function blur(src, w, h, r, passes = 2) {
  r = Math.max(1, Math.round(r));
  let a = Float32Array.from(src),
    b = new Float32Array(w * h);
  const k = 1 / (2 * r + 1);
  const run = (S, D, n, m, st, sm) => {
    for (let j = 0; j < m; j++) {
      const o = j * sm;
      let acc = 0;
      for (let i = -r; i <= r; i++) acc += S[o + (i < 0 ? 0 : i >= n ? n - 1 : i) * st];
      for (let i = 0; i < n; i++) {
        D[o + i * st] = acc * k;
        const p = i + r + 1,
          q = i - r;
        acc += S[o + (p >= n ? n - 1 : p) * st] - S[o + (q < 0 ? 0 : q) * st];
      }
    }
  };
  for (let p = 0; p < passes; p++) {
    run(a, b, w, h, 1, w);
    run(b, a, h, w, w, 1);
  }
  return a;
}

export function makeGround(parts, box, shared, now) {
  const c = 0.01,
    G = { x0: box[0], z0: box[1], c, nx: Math.ceil((box[2] - box[0]) / c), nz: Math.ceil((box[3] - box[1]) / c) },
    N = G.nx * G.nz,
    W = G.nx;
  const H = new Float32Array(N).fill(-1),
    kind = new Uint8Array(N);
  const seen = new Set(),
    src = [];
  for (const p of parts) {
    const q = p.j8nFrom || p;
    if (q.j8n === 'new' || seen.has(q)) continue;
    seen.add(q);
    src.push(q);
  }
  for (const p of src) {
    const g = p.geometry;
    if (!g?.index || p.instances || !g.position) continue;
    const nm = p.name || '';
    const k =
      p.mat === 'pave'
        ? 1
        : nm === 'nave_floor-curb'
          ? 2
          : nm === 'nave_floor-bank' || nm === 'paveA-soil' || nm === 'arch-wing-soil' || nm === 'detail-mosscore'
            ? 3
            : 0;
    if (!k) continue;
    raster(g.position, g.index, G, (i, y) => {
      if (y < H[i] || y > 0.3) return;
      H[i] = y;
      kind[i] = k;
    });
  }
  let used = 0;
  if (shared?.height)
    for (let j = 0; j < G.nz; j++)
      for (let i = 0; i < W; i++) {
        const h = shared.height(G.x0 + (i + 0.5) * c, G.z0 + (j + 0.5) * c);
        if (h != null && Number.isFinite(h)) {
          const k = j * W + i;
          if (kind[k] !== 2 && kind[k] && h - H[k] > 0.03) kind[k] = 2;
          else if (kind[k] === 2 && H[k] - h > 0.03) kind[k] = 1;
          H[k] = h;
          used++;
          if (!kind[k]) kind[k] = 1;
        }
      }
  let over = null;
  for (const p of now || []) {
    const g = p.geometry,
      nm = p.name || '';
    if (p.j8n !== 'new' || !/^j8n_curb/.test(nm) || !g?.index || !g.position || p.instances) continue;
    const k = /soil|bed|bank/.test(nm) ? 3 : 2;
    over ||= { h: new Float32Array(N).fill(-1), k: new Uint8Array(N) };
    const D = p.j8nLod;
    let I = g.index;
    if (D?.kind === 'tiles' && D.all && D.ranges && D.nl > 2) {
      const l = D.nl - 2,
        A = [];
      for (let t = 0; t < D.n; t++) {
        const q = (t * D.nl + l) * 2;
        for (let i = 0; i < D.ranges[q + 1]; i++) A.push(D.all[D.ranges[q] + i]);
      }
      if (A.length) I = A;
    }
    raster(g.position, I, G, (i, y) => {
      if (y > over.h[i] && y < 0.3) {
        over.h[i] = y;
        over.k[i] = k;
      }
    });
  }
  if (over)
    for (let k = 0; k < N; k++) {
      const y = over.h[k];
      if (y < -0.5) continue;
      if (over.k[k] === 2) {
        if (kind[k] === 2 || y > H[k] + 0.008) {
          H[k] = y;
          kind[k] = 2;
          continue;
        }
      } else if (kind[k] !== 1 && kind[k] !== 2) {
        H[k] = y;
        kind[k] = 3;
        continue;
      }
      over.h[k] = -1;
    }
  for (let k = 0; k < N; k++) if (!kind[k]) H[k] = -0.03;
  const cellOf = (x, z) =>
    clamp(Math.floor((z - G.z0) / c), 0, G.nz - 1) * W + clamp(Math.floor((x - G.x0) / c), 0, W - 1);
  const bil = (A, x, z) => {
    const fx = clamp((x - G.x0) / c - 0.5, 0, W - 1.001),
      fz = clamp((z - G.z0) / c - 0.5, 0, G.nz - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * W + i;
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + W] * (1 - u) + A[k + W + 1] * u) * v;
  };
  const height = (x, z) => {
    if (used && !(over && over.h[cellOf(x, z)] > -0.5)) {
      const h = shared.height(x, z);
      if (h != null && Number.isFinite(h)) return h;
    }
    return bil(H, x, z);
  };
  const S = new Float32Array(N);
  for (let j = 0; j < G.nz; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      let m = H[k];
      if (kind[k] !== 2)
        for (let b = -1; b <= 1; b++)
          for (let a = -1; a <= 1; a++) {
            const q = clamp(j + b * 2, 0, G.nz - 1) * W + clamp(i + a * 2, 0, W - 1);
            if (kind[q] === 1 && H[q] > m && H[q] - H[k] < 0.03) m = H[q];
          }
      S[k] = m;
    }
  return { G, H, S, kind, used, height, support: (x, z) => bil(S, x, z), kindAt: (x, z) => kind[cellOf(x, z)] };
}

export function readOld(parts, box, take) {
  const items = [],
    cut = new Map();
  const inb = (x, z) => x > box[0] && x < box[2] && z > box[1] && z < box[3];
  for (const p of parts) {
    const g = p.geometry,
      nm = p.name || '';
    if (!g?.index || !g.extra || p.j8n) continue;
    const lit = /^nave_floor-litter/.test(nm),
      pb = false;
    if (!lit || !/c$/.test(nm)) continue;
    const P = g.position,
      I = g.index,
      E = g.extra,
      C = g.color,
      U = g.uv,
      cast = /c$/.test(nm);
    const groups = [];
    let cur = null;
    const par = new Int32Array(P.length / 3).fill(-1),
      root = (i) => {
        let r = i;
        while (par[r] !== r) r = par[r];
        while (i !== r) {
          const n = par[i];
          par[i] = r;
          i = n;
        }
        return r;
      };
    const T = [];
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t],
        x = P[a * 3],
        z = P[a * 3 + 2];
      if (x < box[0] - 0.3 || x > box[2] + 0.3 || z < box[1] - 0.3 || z > box[3] + 0.3) continue;
      T.push(t);
      for (let e = 0; e < 3; e++) if (par[I[t + e]] < 0) par[I[t + e]] = I[t + e];
      const r = root(a);
      par[root(I[t + 1])] = r;
      par[root(I[t + 2])] = r;
    }
    const comp = new Map();
    for (const t of T) {
      const r = root(I[t]);
      let q = comp.get(r);
      if (!q) {
        const a = I[t];
        comp.set(r, (q = { T: [], v: a, kind: pb ? 2 : Math.round(E[a * 4]), seed: E[a * 4 + 3], t0: t }));
      }
      q.T.push(t);
    }
    const list = [...comp.values()].sort((a, b) => a.t0 - b.t0);
    for (const q of list) {
      const a = q.v;
      if (lit) {
        if (q.kind !== 3 && q.kind !== 5) {
          cur = null;
          continue;
        }
        if (q.kind === 3 && !cast) {
          cur = null;
          continue;
        }
      }
      if (
        lit &&
        cur &&
        cur.seed === q.seed &&
        (cur.kind === q.kind || (cur.kind === 3 && q.kind === 5)) &&
        q.t0 - cur.t1 < 3 * 400
      ) {
        for (const t of q.T) cur.T.push(t);
        cur.t1 = q.T[q.T.length - 1];
        if (cur.kind === 3 && q.kind === 5) cur.stalk = q.v;
        continue;
      }
      cur = { kind: q.kind, seed: q.seed, T: q.T.slice(), v: a, t1: q.T[q.T.length - 1], body: q.T };
      groups.push(cur);
    }
    const gone = new Uint8Array(I.length / 3);
    let ng = 0;
    for (const q of groups) {
      let x = 0,
        z = 0,
        n = 0,
        lo = 1e9,
        hi = -1e9;
      const vs = new Set();
      for (const t of q.T) for (let e = 0; e < 3; e++) vs.add(I[t + e]);
      for (const v of vs) {
        x += P[v * 3];
        z += P[v * 3 + 2];
        n++;
        lo = Math.min(lo, P[v * 3 + 1]);
        hi = Math.max(hi, P[v * 3 + 1]);
      }
      x /= n;
      z /= n;
      if (!inb(x, z) || (take && !take(x, z))) continue;
      let xx = 0,
        xz = 0,
        zz = 0,
        R = 0,
        cr = 0,
        cg = 0,
        cb = 0,
        ca = 0,
        cn = 0;
      for (const v of vs) {
        const dx = P[v * 3] - x,
          dz = P[v * 3 + 2] - z;
        xx += dx * dx;
        xz += dx * dz;
        zz += dz * dz;
        R = Math.max(R, Math.hypot(dx, dz));
      }
      for (const t of q.body) {
        const v = I[t];
        cr += C[v * 4];
        cg += C[v * 4 + 1];
        cb += C[v * 4 + 2];
        ca += C[v * 4 + 3];
        cn++;
      }
      let ang = 0.5 * Math.atan2(2 * xz, xx - zz);
      const tr = (xx + zz) / n,
        dt = Math.sqrt(((xx - zz) / n) ** 2 + 4 * (xz / n) ** 2);
      const a = q.v;
      let col = [cr / cn, cg / cn, cb / cn],
        ao = ca / cn,
        bx = x,
        bz = z,
        len,
        wid,
        h = hi - lo,
        y0 = lo;
      if (q.kind === 3) {
        const bv = new Set();
        for (const t of q.body) for (let e = 0; e < 3; e++) bv.add(I[t + e]);
        const A = [0, 0, 0],
          Z = [0, 0, 0];
        let c3 = [0, 0, 0],
          c4 = 0,
          m = 0;
        for (const v of bv) {
          const w = U[v * 2 + 1],
            T = w < 0.25 ? A : w > 0.75 ? Z : null;
          if (T) {
            T[0] += P[v * 3];
            T[1] += P[v * 3 + 2];
            T[2]++;
          }
          for (let k = 0; k < 3; k++) c3[k] += C[v * 4 + k];
          c4 += C[v * 4 + 3];
          m++;
        }
        if (A[2] && Z[2]) ang = Math.atan2(Z[1] / Z[2] - A[1] / A[2], Z[0] / Z[2] - A[0] / A[2]);
        col = c3.map((v) => v / m);
        ao = c4 / m;
        const ca_ = Math.cos(ang),
          sa = Math.sin(ang);
        let u0 = 1e9,
          u1 = -1e9,
          w0 = 1e9,
          w1 = -1e9,
          l0 = 1e9,
          l1 = -1e9;
        for (const v of bv) {
          const u = P[v * 3] * ca_ + P[v * 3 + 2] * sa,
            w = -P[v * 3] * sa + P[v * 3 + 2] * ca_;
          u0 = Math.min(u0, u);
          u1 = Math.max(u1, u);
          w0 = Math.min(w0, w);
          w1 = Math.max(w1, w);
          l0 = Math.min(l0, P[v * 3 + 1]);
          l1 = Math.max(l1, P[v * 3 + 1]);
        }
        const uc = (u0 + u1) / 2,
          wc = (w0 + w1) / 2;
        bx = uc * ca_ - wc * sa;
        bz = uc * sa + wc * ca_;
        len = u1 - u0;
        wid = w1 - w0;
        h = l1 - l0;
        y0 = l0;
      } else {
        const ca_ = Math.cos(ang),
          sa = Math.sin(ang);
        let u0 = 1e9,
          u1 = -1e9;
        for (const v of vs) {
          const u = P[v * 3] * ca_ + P[v * 3 + 2] * sa;
          u0 = Math.min(u0, u);
          u1 = Math.max(u1, u);
        }
        len = u1 - u0;
        wid = len / 8;
      }
      items.push({
        kind: q.kind,
        x: bx,
        z: bz,
        y: y0,
        h,
        r: R,
        len,
        wid,
        ang,
        elong: Math.sqrt((tr + dt) / Math.max(1e-9, tr - dt)),
        col,
        ao,
        a: E[a * 4 + 1],
        wet: E[a * 4 + 2],
        seed: q.seed,
        tris: q.T.length,
        cast,
      });
      for (const t of q.T) {
        gone[t / 3] = 1;
        ng++;
      }
    }
    if (!ng) continue;
    const A = new Uint32Array(ng * 3),
      B = new Uint32Array(I.length - ng * 3);
    let ia = 0,
      ib = 0;
    for (let t = 0; t < I.length; t += 3) {
      if (gone[t / 3]) {
        A[ia++] = I[t];
        A[ia++] = I[t + 1];
        A[ia++] = I[t + 2];
      } else {
        B[ib++] = I[t];
        B[ib++] = I[t + 1];
        B[ib++] = I[t + 2];
      }
    }
    cut.set(p, { inside: A, outside: B });
  }
  return { items, cut };
}
