//
//
export function findSeams(X, nw, EA, EB, ne, tol) {
  //
  const bv = new Int32Array(nw).fill(-1),
    list = [];
  let el = 0;
  for (let i = 0; i < ne; i++) {
    const a = EA[i],
      b = EB[i];
    if (bv[a] < 0) {
      bv[a] = list.length;
      list.push(a);
    }
    if (bv[b] < 0) {
      bv[b] = list.length;
      list.push(b);
    }
    el += Math.hypot(X[a * 3] - X[b * 3], X[a * 3 + 1] - X[b * 3 + 1], X[a * 3 + 2] - X[b * 3 + 2]);
  }
  const cs = Math.max((el / Math.max(1, ne)) * 2, tol * 4),
    inv = 1 / cs;
  const key = (i, j, k) => ((i + 8192) * 16384 + (j + 8192)) * 16384 + (k + 8192);
  const G = new Map(),
    next = new Int32Array(list.length);
  for (let q = 0; q < list.length; q++) {
    const v = list[q] * 3,
      k = key(Math.floor(X[v] * inv), Math.floor(X[v + 1] * inv), Math.floor(X[v + 2] * inv));
    next[q] = G.get(k) ?? -1;
    G.set(k, q);
  }
  const on = new Map(),
    best = new Map();
  for (let i = 0; i < ne; i++) {
    const a = EA[i],
      b = EB[i],
      ax = X[a * 3],
      ay = X[a * 3 + 1],
      az = X[a * 3 + 2],
      dx = X[b * 3] - ax,
      dy = X[b * 3 + 1] - ay,
      dz = X[b * 3 + 2] - az,
      l2 = dx * dx + dy * dy + dz * dz,
      l = Math.sqrt(l2);
    if (l < 1e-5) continue;
    const r = Math.min(tol, l * 0.15);
    const i0 = Math.floor((Math.min(ax, ax + dx) - r) * inv),
      i1 = Math.floor((Math.max(ax, ax + dx) + r) * inv),
      j0 = Math.floor((Math.min(ay, ay + dy) - r) * inv),
      j1 = Math.floor((Math.max(ay, ay + dy) + r) * inv),
      k0 = Math.floor((Math.min(az, az + dz) - r) * inv),
      k1 = Math.floor((Math.max(az, az + dz) + r) * inv);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) * (k1 - k0 + 1) > 400) continue;
    for (let ci = i0; ci <= i1; ci++)
      for (let cj = j0; cj <= j1; cj++)
        for (let ck = k0; ck <= k1; ck++) {
          for (let q = G.get(key(ci, cj, ck)) ?? -1; q >= 0; q = next[q]) {
            const v = list[q];
            if (v === a || v === b) continue;
            const px = X[v * 3] - ax,
              py = X[v * 3 + 1] - ay,
              pz = X[v * 3 + 2] - az,
              t = (px * dx + py * dy + pz * dz) / l2;
            if (t < 0.02 || t > 0.98) continue;
            const ex = px - dx * t,
              ey = py - dy * t,
              ez = pz - dz * t,
              d2 = ex * ex + ey * ey + ez * ez;
            if (d2 > r * r) continue;
            const o = best.get(v);
            if (!o || d2 < o.d2 - 1e-10 || (d2 < o.d2 + 1e-10 && l < o.l)) best.set(v, { e: i, t, d2, l });
          }
        }
  }
  for (const [v, o] of best) {
    let L = on.get(o.e);
    if (!L) on.set(o.e, (L = []));
    L.push([o.t, v]);
  }
  for (const L of on.values()) L.sort((p, q) => p[0] - q[0]);
  return { on, best };
}

//
export function tieSeams(X, nw, EA, EB, ne, tol) {
  const { on, best } = findSeams(X, nw, EA, EB, ne, tol);
  const res = new Map(),
    seam = new Uint8Array(ne);
  const solve = (v, depth) => {
    const o = best.get(v);
    if (!o) return null;
    let r = res.get(v);
    if (r !== undefined) return r;
    if (depth > 12) return null;
    res.set(v, null);
    const a = EA[o.e],
      b = EB[o.e],
      ra = solve(a, depth + 1),
      rb = solve(b, depth + 1);
    //
    let A = a,
      B = b,
      t = o.t;
    if (ra || rb) {
      const ends = [ra ? ra.a : a, ra ? ra.b : a, rb ? rb.a : b, rb ? rb.b : b];
      let far = -1;
      for (const p of ends)
        for (const q of ends) {
          const d =
            (X[p * 3] - X[q * 3]) ** 2 + (X[p * 3 + 1] - X[q * 3 + 1]) ** 2 + (X[p * 3 + 2] - X[q * 3 + 2]) ** 2;
          if (d > far) {
            far = d;
            A = p;
            B = q;
          }
        }
      const dx = X[B * 3] - X[A * 3],
        dy = X[B * 3 + 1] - X[A * 3 + 1],
        dz = X[B * 3 + 2] - X[A * 3 + 2];
      t = Math.min(
        1,
        Math.max(
          0,
          ((X[v * 3] - X[A * 3]) * dx + (X[v * 3 + 1] - X[A * 3 + 1]) * dy + (X[v * 3 + 2] - X[A * 3 + 2]) * dz) /
            (far || 1),
        ),
      );
    }
    r = { v, a: A, b: B, t };
    res.set(v, r);
    return r;
  };
  const ties = [];
  for (const v of best.keys()) {
    const r = solve(v, 0);
    if (r) ties.push(r);
  }
  for (let i = 0; i < ne; i++) if (on.has(i) || res.get(EA[i]) || res.get(EB[i])) seam[i] = 1;
  return { ties, seam };
}
