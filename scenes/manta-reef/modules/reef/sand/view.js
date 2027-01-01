export function cameraSamples(layout, n = 24) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const c = layout.cameraAt((i / n) * layout.DURATION);
    const p = c.position,
      t = c.target;
    let fx = t[0] - p[0],
      fy = t[1] - p[1],
      fz = t[2] - p[2];
    const l = Math.hypot(fx, fy, fz) || 1;
    fx /= l;
    fy /= l;
    fz /= l;
    let rx = -fz,
      rz = fx;
    const rl = Math.hypot(rx, rz) || 1;
    rx /= rl;
    rz /= rl;
    const ux = -rz * fy,
      uy = rz * fx - rx * fz,
      uz = rx * fy;
    const fov = c.fovY || 50,
      ty = Math.tan((fov < Math.PI ? fov : (fov * Math.PI) / 180) / 2);
    out.push({ x: p[0], y: p[1], z: p[2], fx, fy, fz, rx, rz, ux, uy, uz, ty, tx: (ty * 16) / 9 });
  }
  return out;
}

export function buildView(cams, F) {
  const C = 1,
    nx = Math.ceil((F.maxX - F.minX) / C) + 1,
    nz = Math.ceil((F.maxZ - F.minZ) / C) + 1;
  const dist = new Float32Array(nx * nz),
    seen = new Float32Array(nx * nz);
  const pts = [];
  for (const c of cams) if (!pts.some((q) => (q.x - c.x) ** 2 + (q.z - c.z) ** 2 < 0.5)) pts.push(c);
  let cx = 0,
    cz = 0;
  for (const c of cams) {
    cx += c.x;
    cz += c.z;
  }
  cx /= cams.length;
  cz /= cams.length;
  let rad = 0;
  for (const c of cams) rad = Math.max(rad, Math.hypot(c.x - cx, c.z - cz));
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = F.minX + i * C,
        z = F.minZ + j * C,
        k = j * nx + i;
      const dc = Math.hypot(x - cx, z - cz);
      if (dc > rad + 40) {
        dist[k] = dc - rad;
        continue;
      }
      let d2 = 1e12;
      for (let m = 0; m < pts.length; m++) {
        const q = pts[m],
          e = (q.x - x) ** 2 + (q.z - z) ** 2;
        if (e < d2) d2 = e;
      }
      dist[k] = Math.sqrt(d2);
      if (dist[k] > 34) continue;
      const y = F.sample(F.base, x, z);
      let s = 0;
      for (let m = 0; m < cams.length; m++) {
        const c = cams[m],
          vx = x - c.x,
          vy = y - c.y,
          vz = z - c.z;
        const w = vx * c.fx + vy * c.fy + vz * c.fz;
        if (w < 1 || w > 34) continue;
        const sy = (vx * c.ux + vy * c.uy + vz * c.uz) / (w * c.ty);
        if (sy < -1.05 || sy > 1) continue;
        const sx = (vx * c.rx + vz * c.rz) / (w * c.tx);
        if (sx < -1.05 || sx > 1.05) continue;
        const edge = Math.max(0, Math.min(1, (sy + 0.95) / 0.35)) * Math.min(1, (1.05 - Math.abs(sx)) / 0.3);
        s += edge * Math.min(1.5, 100 / (w * w)) * Math.min(1, (34 - w) / 10);
      }
      seen[k] = s / cams.length;
    }
  const at = (A) => (x, z) => {
    let fx = (x - F.minX) / C,
      fz = (z - F.minZ) / C;
    fx = fx < 0 ? 0 : fx > nx - 1.001 ? nx - 1.001 : fx;
    fz = fz < 0 ? 0 : fz > nz - 1.001 ? nz - 1.001 : fz;
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * nx + i;
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + nx] * (1 - u) + A[k + nx + 1] * u) * v;
  };
  return { nx, nz, C, dist, seen, camDist: at(dist), seenAt: at(seen) };
}
