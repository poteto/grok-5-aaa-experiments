//
//

//
//
//
export function riverSight(path, views, H, { margin = 3, reach = 300, cell = 3, skip = null } = {}) {
  const n = path.length,
    seen = new Uint8Array(n),
    side = new Float32Array(n);
  if (!n || !views.length) return { ceil: () => 1e9, seen: () => 0, far: () => 0.5, lines: 0 };
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (const p of path) {
    x0 = Math.min(x0, p[0]);
    z0 = Math.min(z0, p[2]);
    x1 = Math.max(x1, p[0]);
    z1 = Math.max(z1, p[2]);
  }
  x0 -= reach;
  z0 -= reach;
  x1 += reach;
  z1 += reach;
  const nx = Math.ceil((x1 - x0) / cell),
    nz = Math.ceil((z1 - z0) / cell),
    G = new Float32Array(nx * nz).fill(1e9);
  const across = (i) => {
    const a = path[Math.max(0, i - 2)],
      b = path[Math.min(n - 1, i + 2)],
      l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
    return [-(b[2] - a[2]) / l, (b[0] - a[0]) / l];
  };
  let lines = 0;
  for (const v of views) {
    const o = v.p;
    for (let i = 0; i < n; i++) {
      const p = path[i];
      if (skip && skip(p, i)) continue;
      const q = v.proj(p[0], p[1] + 0.5, p[2]);
      if (!q || Math.abs(q.x) > 1.05 || Math.abs(q.y) > 1.05) continue;
      const dx = p[0] - o[0],
        dz = p[2] - o[2],
        D = Math.hypot(dx, dz);
      if (D < 20) continue;
      const ux = dx / D,
        uz = dz / D,
        ty = p[1] + 0.6,
        slope = (ty - o[1]) / D;
      //
      let open = true;
      for (let r = D - 8; r > 6; r -= 3 + r * 0.03)
        if (H(o[0] + ux * r, o[2] + uz * r) > o[1] + slope * r + 0.8) {
          open = false;
          break;
        }
      if (!open) continue;
      seen[i]++;
      lines++;
      const [ax, az] = across(i);
      side[i] += ax * ux + az * uz;
      const hw = p[3] * 0.9 + margin + D * 0.004;
      for (let r = D + p[3] * 0.5; r > Math.max(10, D - reach); r -= cell * 0.8) {
        const y = o[1] + slope * Math.min(r, D),
          w = hw * Math.max(0.35, r / D),
          cx = o[0] + ux * r,
          cz = o[2] + uz * r;
        for (let s = -w; s <= w + 0.01; s += Math.min(cell, w)) {
          const gi = ((cx - uz * s - x0) / cell) | 0,
            gj = ((cz + ux * s - z0) / cell) | 0;
          if (gi < 0 || gj < 0 || gi >= nx || gj >= nz) continue;
          const k = gj * nx + gi;
          if (y < G[k]) G[k] = y;
        }
      }
    }
  }
  const at = (x, z) => {
    const i = Math.floor((x - x0) / cell),
      j = Math.floor((z - z0) / cell);
    return i < 0 || j < 0 || i >= nx || j >= nz ? 1e9 : G[j * nx + i];
  };
  return {
    lines,
    ceil: (x, z, r = 0) =>
      r > 0 ? Math.min(at(x, z), at(x + r, z), at(x - r, z), at(x, z + r), at(x, z - r)) : at(x, z),
    seen: (i) => seen[i],
    far: (i, sd) => (seen[i] ? 0.5 + (0.5 * sd * side[i]) / seen[i] : 0.5),
  };
}

//
//
export function meadowStrip(G, H, noise, { u0 = 40, u1 = 720, step = 10, width = 1 } = {}) {
  const n = Math.ceil((u1 - u0) / step) + 1,
    lo = new Float32Array(n),
    hi = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = u0 + i * step,
      A = G.axisAt(u),
      c = G.torrentV ? G.torrentV(u) : 0;
    const at = (v) => {
      const [x, z] = G.valleyXZ(u, v);
      return H(x, z);
    };
    const y0 = Math.min(at(c), A.y + 4),
      want = (12 + 0.22 * A.w) * width;
    const walk = (sd) => {
      //
      const sm = (a, b) => {
        const t = Math.min(1, Math.max(0, (u - a) / (b - a)));
        return t * t * (3 - 2 * t);
      };
      const wideL = sm(120, 220) * (1 - sm(300, 430)),
        lim = want * (sd > 0 ? 0.8 : 1.05 + 1.0 * wideL - 0.15 * sm(380, 480)) * (1 + 0.3 * noise(u / 70, sd * 3)),
        most = lim * (sd > 0 ? 0.6 : 0.6 + 0.3 * wideL);
      let d = 4;
      while (d < lim && (d < most || at(c + sd * d) - y0 < 5 + u * 0.01)) d += 4;
      return c + sd * d;
    };
    lo[i] = walk(-1);
    hi[i] = walk(1);
  }
  for (let it = 0; it < 2; it++)
    for (const a of [lo, hi]) for (let i = 1; i < n - 1; i++) a[i] = (a[i - 1] + 2 * a[i] + a[i + 1]) / 4;
  const dist = (u, v) => {
    if (u < u0 || u > u1) return 1e9;
    const f = Math.min(n - 1.001, (u - u0) / step),
      i = f | 0,
      t = f - i;
    const a = lo[i] + (lo[i + 1] - lo[i]) * t,
      b = hi[i] + (hi[i + 1] - hi[i]) * t;
    //
    const end = Math.max(0, 1 - Math.min((u - u0) / 40, (u1 - u) / 240)) * 80;
    return Math.max(a - v, v - b) + end;
  };
  dist.edge = (u, sd) => {
    const i = Math.max(0, Math.min(n - 1, Math.round((u - u0) / step)));
    return sd > 0 ? hi[i] : lo[i];
  };
  return dist;
}
