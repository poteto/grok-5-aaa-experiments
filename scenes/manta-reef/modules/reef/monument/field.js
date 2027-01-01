export function packField(G, step = 1.0) {
  const { F, S, NY, h, ox, oy, oz } = G,
    k = Math.max(1, Math.round(step / h)),
    c = h * k;
  const n = Math.floor((S - 1) / k) + 1,
    ny = Math.floor((NY - 1) / k) + 1,
    D = new Int8Array(n * n * ny);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++)
      for (let y = 0; y < ny; y++)
        D[(j * n + i) * ny + y] = Math.max(-127, Math.min(127, Math.round(F[(j * k * S + i * k) * NY + y * k] * 20)));
  return { D, n, ny, c, ox, oy, oz };
}
export function makeField(list) {
  const Q = list.filter((r) => r.field && r.idx.length).map((r) => ({ ...r.field, box: r.box }));
  const one = (q, x, y, z) => {
    const fx = (x - q.ox) / q.c,
      fy = (y - q.oy) / q.c,
      fz = (z - q.oz) / q.c;
    if (fx < 0 || fz < 0 || fx >= q.n - 1 || fz >= q.n - 1 || fy >= q.ny - 1) return 4;
    if (fy < 0) return -1;
    const i = fx | 0,
      k = fy | 0,
      j = fz | 0,
      u = fx - i,
      v = fy - k,
      w = fz - j,
      D = q.D,
      Y = q.ny,
      Z = q.n * Y,
      b = (j * q.n + i) * Y + k;
    const a0 = D[b] + (D[b + Y] - D[b]) * u,
      a1 = D[b + 1] + (D[b + 1 + Y] - D[b + 1]) * u,
      b0 = D[b + Z] + (D[b + Z + Y] - D[b + Z]) * u,
      b1 = D[b + Z + 1] + (D[b + Z + 1 + Y] - D[b + Z + 1]) * u;
    const p = a0 + (a1 - a0) * v,
      s = b0 + (b1 - b0) * v;
    return (p + (s - p) * w) / 20;
  };
  const G = 4,
    NONE = [];
  let gx = 1e9,
    gz = 1e9,
    hx = -1e9,
    hz = -1e9;
  for (const { box: b } of Q) {
    gx = Math.min(gx, b[0] - 3);
    gz = Math.min(gz, b[2] - 3);
    hx = Math.max(hx, b[3] + 3);
    hz = Math.max(hz, b[5] + 3);
  }
  const ci = (x) => Math.floor((x - gx) / G),
    cj = (z) => Math.floor((z - gz) / G);
  const nx = Q.length ? ci(hx) + 1 : 0,
    nz = Q.length ? cj(hz) + 1 : 0,
    grid = nx * nz > 0 && nx * nz < 1e5;
  const cols = grid ? Array.from({ length: nx * nz }, () => []) : null;
  if (grid)
    for (const q of Q) {
      const b = q.box;
      for (let j = cj(b[2] - 3); j <= cj(b[5] + 3); j++)
        for (let i = ci(b[0] - 3); i <= ci(b[3] + 3); i++) cols[j * nx + i].push(q);
    }
  const sdf = (x, y, z) => {
    let m = 4,
      L = Q;
    if (grid && x === x && z === z) {
      const i = Math.floor((x - gx) / G),
        j = Math.floor((z - gz) / G);
      L = i >= 0 && j >= 0 && i < nx && j < nz ? cols[j * nx + i] : NONE;
    }
    for (let k = 0; k < L.length; k++) {
      const q = L[k],
        b = q.box;
      if (x < b[0] - 3 || x > b[3] + 3 || z < b[2] - 3 || z > b[5] + 3 || y > b[4] + 3) continue;
      const d = one(q, x, y, z);
      if (d < m) m = d;
    }
    return m;
  };
  const blocked = (ax, ay, az, bx, by, bz) => {
    const dx = bx - ax,
      dy = by - ay,
      dz = bz - az,
      L = Math.hypot(dx, dy, dz) || 1,
      ux = dx / L,
      uy = dy / L,
      uz = dz / L;
    for (const q of Q) {
      const b = q.box;
      let t0 = 0,
        t1 = L;
      for (let a = 0; a < 3; a++) {
        const o = a === 0 ? ax : a === 1 ? ay : az,
          d = a === 0 ? ux : a === 1 ? uy : uz;
        if (Math.abs(d) < 1e-6) {
          if (o < b[a] || o > b[a + 3]) {
            t1 = -1;
            break;
          }
          continue;
        }
        let s0 = (b[a] - o) / d,
          s1 = (b[a + 3] - o) / d;
        if (s0 > s1) {
          const t = s0;
          s0 = s1;
          s1 = t;
        }
        if (s0 > t0) t0 = s0;
        if (s1 < t1) t1 = s1;
      }
      for (let t = t0; t < t1;) {
        const d = one(q, ax + ux * t, ay + uy * t, az + uz * t);
        if (d < -0.4) return true;
        t += Math.max(0.6, d);
      }
    }
    return false;
  };
  return { sdf, blocked };
}

export function hiddenPerShot(F0, layout, cuts, boxes, near = 12) {
  const edges = [0, ...cuts, layout.DURATION],
    out = [];
  for (let s = 0; s + 1 < edges.length; s++) {
    const cams = [];
    for (let i = 0; i <= 6; i++)
      cams.push(layout.cameraAt(edges[s] + 0.02 + ((edges[s + 1] - edges[s] - 0.04) * i) / 6).position);
    const hid = new Uint8Array(boxes.length),
      F = Array.isArray(F0) ? F0[s] || F0[0] : F0;
    boxes.forEach((b, n) => {
      const cx = (b[0] + b[3]) / 2,
        cz = (b[2] + b[5]) / 2;
      if (cams.some((c) => Math.hypot(c[0] - cx, c[2] - cz) < near)) return;
      const pts = [
        [cx, b[4], cz],
        [b[0], b[4], b[2]],
        [b[3], b[4], b[2]],
        [b[0], b[4], b[5]],
        [b[3], b[4], b[5]],
        [cx, (b[1] + b[4]) / 2, cz],
      ];
      for (const c of cams) for (const p of pts) if (!F.blocked(c[0], c[1], c[2], p[0], p[1], p[2])) return;
      hid[n] = 1;
    });
    out.push(hid);
  }
  return out;
}
