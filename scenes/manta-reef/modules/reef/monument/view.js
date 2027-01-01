export function shotCams(layout, cuts, only, n = 8) {
  const E = [0, ...cuts, layout.DURATION],
    out = [];
  for (const s of only)
    if (s >= 0)
      for (let i = 0; i < n; i++) {
        const c = layout.cameraAt(E[s] + ((i + 0.5) / n) * (E[s + 1] - E[s]));
        out.push([...c.position, ...c.target, c.fovY]);
      }
  return out;
}
export function camsOf(layout, n = 30) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const c = layout.cameraAt(((i + 0.3) / n) * layout.DURATION);
    out.push([...c.position, ...c.target, c.fovY]);
  }
  return out;
}
export function makeView(list) {
  const cams = list.map((c) => {
    let fx = c[3] - c[0],
      fy = c[4] - c[1],
      fz = c[5] - c[2];
    const l = Math.hypot(fx, fy, fz);
    fx /= l;
    fy /= l;
    fz /= l;
    let rx = -fz,
      rz = fx;
    const rl = Math.hypot(rx, rz);
    rx /= rl;
    rz /= rl;
    const ty = Math.tan((c[6] * Math.PI) / 360);
    return {
      x: c[0],
      y: c[1],
      z: c[2],
      fx,
      fy,
      fz,
      rx,
      rz,
      ux: -rz * fy,
      uy: rz * fx - rx * fz,
      uz: rx * fy,
      ty,
      tx: (ty * 16) / 9,
    };
  });
  const inside = (c, dx, dy, dz) => {
    const f = dx * c.fx + dy * c.fy + dz * c.fz;
    return (
      f > 0 &&
      Math.abs(dx * c.rx + dz * c.rz) < f * c.tx + 1.5 &&
      Math.abs(dx * c.ux + dy * c.uy + dz * c.uz) < f * c.ty + 1.5
    );
  };
  return {
    view(x, y, z) {
      let best = 1e9;
      for (let q = 0; q < cams.length; q++) {
        const c = cams[q],
          dx = x - c.x,
          dy = y - c.y,
          dz = z - c.z,
          d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d >= best) continue;
        const e = inside(c, dx, dy, dz) ? d : d * 1.3 + 6;
        if (e < best) best = e;
      }
      return best;
    },
    share(x, y, z) {
      let n = 0;
      for (const c of cams) if (inside(c, x - c.x, y - c.y, z - c.z)) n++;
      return n / cams.length;
    },
    seen(x, y, z, nx, ny, nz) {
      let best = 0;
      for (let q = 0; q < cams.length; q++) {
        const c = cams[q],
          dx = x - c.x,
          dy = y - c.y,
          dz = z - c.z;
        if (!inside(c, dx, dy, dz)) continue;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz),
          f = -(dx * nx + dy * ny + dz * nz) / d;
        const w = Math.min(1, Math.max(0, (f + 0.45) / 0.9));
        if (w > best) {
          best = w;
          if (w === 1) break;
        }
      }
      return Math.max(best, 0.15);
    },
  };
}
