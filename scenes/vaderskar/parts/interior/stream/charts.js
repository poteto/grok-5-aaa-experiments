export function findCharts(V, I, { minArea = 0.004, minSide = 0.012, edges = 0 } = {}) {
  const nv = V.length / 12,
    par = new Int32Array(nv);
  for (let i = 0; i < nv; i++) par[i] = i;
  const find = (a) => {
    while (par[a] !== a) {
      par[a] = par[par[a]];
      a = par[a];
    }
    return a;
  };
  for (let i = 0; i < I.length; i += 3) {
    const a = find(I[i]),
      b = find(I[i + 1]);
    if (a !== b) par[b] = a;
    const c = find(I[i + 2]),
      d = find(a);
    if (c !== d) par[c] = d;
  }
  const slot = new Int32Array(nv).fill(-1),
    C = [];
  for (let i = 0; i < I.length; i += 3) {
    const r = find(I[i]);
    let k = slot[r];
    if (k < 0) {
      k = slot[r] = C.length;
      C.push({
        A: 0,
        U: [0, 0, 0],
        W: [0, 0, 0],
        N: [0, 0, 0],
        c: [0, 0, 0, 0, 0],
        lo: [1e9, 1e9],
        hi: [-1e9, -1e9],
        tris: [],
        flip: 0,
      });
    }
    const c = C[k],
      a = I[i] * 12,
      b = I[i + 1] * 12,
      d = I[i + 2] * 12;
    c.tris.push(i);
    const e1x = V[b] - V[a],
      e1y = V[b + 1] - V[a + 1],
      e1z = V[b + 2] - V[a + 2],
      e2x = V[d] - V[a],
      e2y = V[d + 1] - V[a + 1],
      e2z = V[d + 2] - V[a + 2];
    const u1 = V[b + 6] - V[a + 6],
      v1 = V[b + 7] - V[a + 7],
      u2 = V[d + 6] - V[a + 6],
      v2 = V[d + 7] - V[a + 7];
    const nx = e1y * e2z - e1z * e2y,
      ny = e1z * e2x - e1x * e2z,
      nz = e1x * e2y - e1y * e2x,
      ar = Math.hypot(nx, ny, nz) * 0.5;
    for (const q of [a, b, d]) {
      c.lo[0] = Math.min(c.lo[0], V[q + 6]);
      c.lo[1] = Math.min(c.lo[1], V[q + 7]);
      c.hi[0] = Math.max(c.hi[0], V[q + 6]);
      c.hi[1] = Math.max(c.hi[1], V[q + 7]);
    }
    const det = u1 * v2 - u2 * v1;
    if (ar < 1e-10 || Math.abs(det) < 1e-13) continue;
    const s = ar / det;
    c.U[0] += (e1x * v2 - e2x * v1) * s;
    c.U[1] += (e1y * v2 - e2y * v1) * s;
    c.U[2] += (e1z * v2 - e2z * v1) * s;
    c.W[0] += (e2x * u1 - e1x * u2) * s;
    c.W[1] += (e2y * u1 - e1y * u2) * s;
    c.W[2] += (e2z * u1 - e1z * u2) * s;
    c.lu = (c.lu || 0) + Math.hypot(e1x * v2 - e2x * v1, e1y * v2 - e2y * v1, e1z * v2 - e2z * v1) * Math.abs(s);
    c.lv = (c.lv || 0) + Math.hypot(e2x * u1 - e1x * u2, e2y * u1 - e1y * u2, e2z * u1 - e1z * u2) * Math.abs(s);
    const sg = nx * V[a + 3] + ny * V[a + 4] + nz * V[a + 5] < 0 ? -1 : 1;
    c.N[0] += nx * sg;
    c.N[1] += ny * sg;
    c.N[2] += nz * sg;
    for (let j = 0; j < 3; j++) c.c[j] += ((V[a + j] + V[b + j] + V[d + j]) / 3) * ar;
    c.c[3] += ((V[a + 6] + V[b + 6] + V[d + 6]) / 3) * ar;
    c.c[4] += ((V[a + 7] + V[b + 7] + V[d + 7]) / 3) * ar;
    c.A += ar;
  }
  const out = [],
    owner = new Int32Array(nv).fill(-1);
  for (const c of C) {
    if (c.A < minArea) continue;
    const lu = c.lu / c.A,
      lv = c.lv / c.A;
    const w = (c.hi[0] - c.lo[0]) * lu,
      h = (c.hi[1] - c.lo[1]) * lv;
    if (Math.min(w, h) < minSide || Math.max(w, h) > 20) continue;
    const U = c.U.map((x) => x / c.A),
      W = c.W.map((x) => x / c.A),
      cc = c.c.map((x) => x / c.A);
    const nl = Math.hypot(...c.N) || 1,
      n = c.N.map((x) => x / nl);
    const ul = Math.hypot(...U) || 1,
      wl = Math.hypot(...W) || 1;
    const ax = U.map((x) => x / ul),
      ay = W.map((x) => x / wl);
    const du = cc[3] - c.lo[0],
      dv = cc[4] - c.lo[1];
    const o = [0, 1, 2].map((j) => cc[j] - U[j] * du - W[j] * dv);
    const id = out.length;
    out.push({
      id,
      area: c.A,
      uv0: c.lo.slice(),
      su: lu,
      sv: lv,
      w,
      h,
      o,
      ax,
      ay,
      n,
      flat: (nl * 0.5) / c.A,
      straight: Math.min(ul / lu, wl / lv),
    });
    for (const i of c.tris) {
      owner[I[i]] = id;
      owner[I[i + 1]] = id;
      owner[I[i + 2]] = id;
    }
    if (edges) out[id].edge = edgeProfile(V, I, c, w, h, lu, lv, edges);
  }
  return { charts: out, owner };
}

function edgeProfile(V, I, c, w, h, lu, lv, n) {
  const lo = new Float32Array(n).fill(1e9),
    hi = new Float32Array(n).fill(-1e9),
    st = w / (n - 1);
  const X = (q) => (V[q + 6] - c.lo[0]) * lu,
    Y = (q) => (V[q + 7] - c.lo[1]) * lv;
  for (const i of c.tris)
    for (let k = 0; k < 3; k++) {
      let a = I[i + k] * 12,
        b = I[i + ((k + 1) % 3)] * 12;
      let xa = X(a),
        ya = Y(a),
        xb = X(b),
        yb = Y(b);
      if (xa > xb) {
        [xa, xb] = [xb, xa];
        [ya, yb] = [yb, ya];
      }
      const j0 = Math.max(0, Math.ceil(xa / st - 1e-3)),
        j1 = Math.min(n - 1, Math.floor(xb / st + 1e-3));
      for (let j = j0; j <= j1; j++) {
        const y = xb - xa < 1e-7 ? ya : ya + (yb - ya) * Math.min(1, Math.max(0, (j * st - xa) / (xb - xa)));
        if (y < lo[j]) lo[j] = y;
        if (y > hi[j]) hi[j] = y;
      }
      if (xb - xa < 1e-7)
        for (let j = j0; j <= j1; j++) {
          if (yb < lo[j]) lo[j] = yb;
          if (yb > hi[j]) hi[j] = yb;
        }
    }
  const ok = (j) => hi[j] - lo[j] > h * 0.5;
  let first = 0;
  while (first < n && !ok(first)) first++;
  let last = n - 1;
  while (last >= 0 && !ok(last)) last--;
  const e = new Float32Array(n * 2);
  let prev = first < n ? first : -1;
  for (let j = 0; j < n; j++) {
    if (ok(j)) prev = j;
    e[j * 2] = prev < 0 ? 0 : lo[prev];
    e[j * 2 + 1] = prev < 0 ? h : hi[prev];
  }
  return e;
}
