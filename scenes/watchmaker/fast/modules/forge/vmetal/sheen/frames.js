const top = (K, N, i) => K[i * 4] < 0.25 && N[i * 3 + 1] > 0.85;
export function pieces(m, off, keep) {
  const P = m.positions,
    N = m.normals,
    K = m.masks,
    I = m.indices,
    U = m.uvs;
  if (!P || !N || !K || !I || !U || m.dynamic) return null;
  const G = new Map();
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i],
      b = I[i + 1],
      c = I[i + 2],
      s = K[a * 4 + 2];
    if (s !== K[b * 4 + 2] || s !== K[c * 4 + 2] || !(s >= 0 && s <= 1.5)) return null;
    let g = G.get(s);
    if (!g)
      G.set(
        s,
        (g = {
          seed: s,
          w: 0,
          x: 0,
          z: 0,
          xx: 0,
          zz: 0,
          xz: 0,
          y: -1e9,
          ylo: 1e9,
          ur: 0,
          tri: [],
          lo: [1e9, 1e9],
          hi: [-1e9, -1e9],
          top: -1e9,
        }),
      );
    const ax = P[a * 3] + off[0],
      az = P[a * 3 + 2] + off[2],
      ay = P[a * 3 + 1] + off[1];
    if (ax < g.lo[0]) g.lo[0] = ax;
    if (ax > g.hi[0]) g.hi[0] = ax;
    if (az < g.lo[1]) g.lo[1] = az;
    if (az > g.hi[1]) g.hi[1] = az;
    if (ay > g.top) g.top = ay;
    if (!top(K, N, a)) continue;
    const bx = P[b * 3] + off[0],
      bz = P[b * 3 + 2] + off[2],
      cx = P[c * 3] + off[0],
      cz = P[c * 3 + 2] + off[2];
    const w = Math.abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az)) * 0.5;
    if (!(w > 1e-7)) continue;
    const mx = (ax + bx + cx) / 3,
      mz = (az + bz + cz) / 3;
    g.w += w;
    g.x += w * mx;
    g.z += w * mz;
    g.xx += (w * (ax * ax + bx * bx + cx * cx + 9 * mx * mx)) / 12;
    g.zz += (w * (az * az + bz * bz + cz * cz + 9 * mz * mz)) / 12;
    g.xz += (w * (ax * az + bx * bz + cx * cz + 9 * mx * mz)) / 12;
    if (ay > g.y) g.y = ay;
    if (ay < g.ylo) g.ylo = ay;
    const ur = Math.hypot(U[a * 2], U[a * 2 + 1]);
    if (ur > g.ur) g.ur = ur;
    g.tri.push(ax, az);
    if (keep) (g.pts || (g.pts = [])).push(mx, mz, w);
  }
  const out = [];
  for (const g of G.values()) {
    g.bx = (g.lo[0] + g.hi[0]) / 2;
    g.bz = (g.lo[1] + g.hi[1]) / 2;
    g.br = Math.max(g.hi[0] - g.lo[0], g.hi[1] - g.lo[1]) / 2;
    if (g.w > 0) {
      const mx = g.x / g.w,
        mz = g.z / g.w,
        xx = g.xx / g.w - mx * mx,
        zz = g.zz / g.w - mz * mz,
        xz = g.xz / g.w - mx * mz;
      const th = 0.5 * Math.atan2(2 * xz, xx - zz),
        ca = Math.cos(th),
        sa = Math.sin(th);
      let u0 = 1e9,
        u1 = -1e9,
        v0 = 1e9,
        v1 = -1e9;
      for (let i = 0; i < g.tri.length; i += 2) {
        const dx = g.tri[i] - mx,
          dz = g.tri[i + 1] - mz,
          u = dx * ca + dz * sa,
          v = -dx * sa + dz * ca;
        if (u < u0) u0 = u;
        if (u > u1) u1 = u;
        if (v < v0) v0 = v;
        if (v > v1) v1 = v;
      }
      const uc = (u0 + u1) / 2,
        vc = (v0 + v1) / 2;
      g.cx = mx + uc * ca - vc * sa;
      g.cz = mz + uc * sa + vc * ca;
      g.ax = ca;
      g.az = sa;
      g.hl = Math.max((u1 - u0) / 2, 0.3);
      g.hw = Math.max((v1 - v0) / 2, 0.2);
      const d = Math.hypot(xx - zz, 2 * xz);
      g.mx = mx;
      g.mz = mz;
      g.su = Math.min(g.hl, Math.max(0.4, Math.sqrt(1.5 * Math.max(xx + zz + d, 0))));
      g.sv = Math.min(g.hw, Math.max(0.3, Math.sqrt(1.5 * Math.max(xx + zz - d, 0))));
    }
    g.tri = null;
    out.push(g);
  }
  return out;
}
export function fittings(g, sites) {
  const hit = [];
  for (const s of sites) {
    if (s.y < g.ylo - 0.4 || s.y > g.y + 0.9) continue;
    const dx = s.x - g.cx,
      dz = s.z - g.cz,
      u = dx * g.ax + dz * g.az,
      v = -dx * g.az + dz * g.ax;
    if (Math.abs(u) > g.hl + 0.2 || Math.abs(v) > g.hw + 0.2) continue;
    hit.push(s);
  }
  hit.sort((a, b) => b.k - a.k || b.r - a.r);
  const pick = [];
  for (const s of hit) {
    if (pick.length < 2 && pick.every((p) => Math.hypot(p.x - s.x, p.z - s.z) > p.r + s.r)) pick.push(s);
  }
  return pick;
}
