//
export function elements(p, stride, k = 0) {
  const F = p.foliage[k],
    W = p.wood[k],
    n = F.n + W.n,
    base = p.gpu.levels[k].first;
  const E = {
    n,
    nf: F.n,
    base,
    c: new Float32Array(n * 3),
    ax: new Float32Array(n * 3),
    r: new Float32Array(n),
    area: new Float32Array(n),
  };
  for (let i = 0; i < n; i++) {
    const wood = i >= F.n,
      d = wood ? W.d : F.d,
      o = (wood ? i - F.n : i) * stride;
    const ax = d[o + 4],
      ay = d[o + 5],
      az = d[o + 6],
      l = Math.hypot(ax, ay, az),
      w = d[o + 3];
    E.c[i * 3] = d[o];
    E.c[i * 3 + 1] = d[o + 1] + (wood ? 0 : d[o + 7] * 0.6);
    E.c[i * 3 + 2] = d[o + 2];
    E.ax.set([ax, ay, az], i * 3);
    E.area[i] = Math.max(1e-5, wood ? 4 * l * w : 2 * l * w);
    E.r[i] = wood ? 0.02 + w : w * 1.1 + l * 0.35 + 0.03;
  }
  return E;
}
function stats(E, idx, a, b) {
  let W = 0,
    x = 0,
    y = 0,
    z = 0;
  for (let i = a; i < b; i++) {
    const e = idx[i],
      w = E.area[e];
    W += w;
    x += E.c[e * 3] * w;
    y += E.c[e * 3 + 1] * w;
    z += E.c[e * 3 + 2] * w;
  }
  x /= W;
  y /= W;
  z /= W;
  let xx = 0,
    xy = 0,
    xz = 0,
    yy = 0,
    yz = 0,
    zz = 0;
  for (let i = a; i < b; i++) {
    const e = idx[i],
      w = E.area[e] / W,
      dx = E.c[e * 3] - x,
      dy = E.c[e * 3 + 1] - y,
      dz = E.c[e * 3 + 2] - z;
    xx += dx * dx * w;
    xy += dx * dy * w;
    xz += dx * dz * w;
    yy += dy * dy * w;
    yz += dy * dz * w;
    zz += dz * dz * w;
  }
  let vx = 0.3 + xx,
    vy = 0.5 + yy * 0.5,
    vz = 0.2;
  for (let k = 0; k < 6; k++) {
    const qx = xx * vx + xy * vy + xz * vz,
      qy = xy * vx + yy * vy + yz * vz,
      qz = xz * vx + yz * vy + zz * vz,
      l = Math.hypot(qx, qy, qz);
    if (l < 1e-12) break;
    vx = qx / l;
    vy = qy / l;
    vz = qz / l;
  }
  return { c: [x, y, z], W, v: [vx, vy, vz], ext: xx + yy + zz };
}

function split(E, idx, a, b, S) {
  const [vx, vy, vz] = S.v,
    arr = Array.from(idx.subarray(a, b));
  const key = (e) => E.c[e * 3] * vx + E.c[e * 3 + 1] * vy + E.c[e * 3 + 2] * vz;
  const ks = arr.map((e) => [key(e), e]).sort((p, q) => p[0] - q[0]);
  let acc = 0,
    m = a + ((b - a) >> 1);
  for (let i = 0; i < ks.length; i++) idx[a + i] = ks[i][1];
  for (let i = 0; i < ks.length; i++) {
    acc += E.area[ks[i][1]];
    if (acc >= S.W / 2) {
      m = a + i + (acc - S.W / 2 > E.area[ks[i][1]] / 2 ? 0 : 1);
      break;
    }
  }
  return Math.max(a + 1, Math.min(b - 1, m));
}

//
function partition(E, idx, a, b, k, minN) {
  const G = [{ a, b, S: stats(E, idx, a, b) }];
  const merit = (g) => (g.b - g.a < minN * 2 ? -1 : g.S.ext * Math.sqrt(g.S.W));
  G[0].s = merit(G[0]);
  while (G.length < k) {
    let bi = 0;
    for (let i = 1; i < G.length; i++) if (G[i].s > G[bi].s) bi = i;
    const g = G[bi];
    if (g.s < 0) break;
    const m = split(E, idx, g.a, g.b, g.S);
    const p = { a: g.a, b: m, S: stats(E, idx, g.a, m) },
      q = { a: m, b: g.b, S: stats(E, idx, m, g.b) };
    p.s = merit(p);
    q.s = merit(q);
    G[bi] = p;
    G.push(q);
  }
  return G;
}

//
export function clusterTree(E, area, slots, dens, reach) {
  const idx = Int32Array.from({ length: E.nf }, (_, i) => i);
  let A = 0;
  for (let i = 0; i < E.nf; i++) A += E.area[i];
  const K = Math.max(1, Math.round(A / dens / area));
  const groups = partition(E, idx, 0, E.nf, K, 1);
  const cls = groups.map((g) => ({
    g,
    groups: partition(E, idx, g.a, g.b, slots - 1, 1).map((q) => Array.from(idx.subarray(q.a, q.b))),
    wood: [],
  }));
  //
  const cell = Math.max(0.5, Math.sqrt(area)),
    H = new Map(),
    key = (x, y, z) =>
      ((Math.floor(x / cell) + 512) * 1024 + Math.floor(y / cell) + 512) * 1024 + Math.floor(z / cell) + 512;
  cls.forEach((C, j) => {
    const k = key(...C.g.S.c);
    (H.get(k) || H.set(k, []).get(k)).push(j);
  });
  for (let e = E.nf; e < E.n; e++) {
    const x = E.c[e * 3],
      y = E.c[e * 3 + 1],
      z = E.c[e * 3 + 2];
    let bd = (cell * reach) ** 2,
      bi = -1;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          const L = H.get(key(x + i * cell, y + j * cell, z + k * cell));
          if (!L) continue;
          for (const q of L) {
            const c = cls[q].g.S.c,
              d = (c[0] - x) ** 2 + (c[1] - y) ** 2 + (c[2] - z) ** 2;
            if (d < bd) {
              bd = d;
              bi = q;
            }
          }
        }
    if (bi >= 0) cls[bi].wood.push(e);
  }
  for (const C of cls) {
    C.hasWood = C.wood.length > 0;
    if (C.hasWood) C.groups.push(C.wood);
    C.elems = C.groups.flat();
  }
  return cls;
}
