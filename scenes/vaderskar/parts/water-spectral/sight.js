export function createSight(fld, T, rise = 0.25) {
  const N = fld.N,
    cell = fld.ext / N,
    x0 = fld.x0,
    z0 = fld.z0;
  const lo = new Float32Array(N * N),
    mid = new Float32Array(N * N);
  for (let k = 0; k < N * N; k++) lo[k] = mid[k] = fld.data[k * 4];
  const fold = (g) => {
    if (!g || !g.heights || !g.bounds || !g.width) return;
    const w = g.width,
      h = g.rows || g.width,
      b = g.bounds,
      sx = (b.maxX - b.minX) / w,
      sz = (b.maxZ - b.minZ) / h;
    const st = Math.max(1, Math.floor(0.5 / Math.max(sx, sz)));
    for (let j = 0; j < h; j += st) {
      const cj = Math.floor((b.minZ + (j + 0.5) * sz - z0) / cell);
      if (cj < 0 || cj >= N) continue;
      for (let i = 0; i < w; i += st) {
        const ci = Math.floor((b.minX + (i + 0.5) * sx - x0) / cell);
        if (ci < 0 || ci >= N) continue;
        const v = g.heights[j * w + i],
          k = cj * N + ci;
        if (v < lo[k]) lo[k] = v;
      }
    }
  };
  if (T) {
    fold(T);
    for (const d of T.details || []) fold(d);
  }
  const idx = (x, z) => {
    const i = Math.floor((x - x0) / cell),
      j = Math.floor((z - z0) / cell);
    return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i;
  };
  const RISE = Math.max(0.25, rise);
  const TOP = RISE + 0.15;
  const SINK = 0.25;
  let key = '',
    last = true;
  function test(f) {
    const c = f.cam,
      [x, y, z] = f.camPos;
    if (!c || !c.fwd || !c.right || !c.up || !c.tanX || !c.tanY) return true;
    const k0 = idx(x, z);
    if (y < 1 || y > 60 || k0 < 0 || lo[k0] < TOP + 0.5) return true;
    const { fwd, right, up, tanX, tanY } = c;
    if (Math.hypot(fwd[0], fwd[2]) < 0.5) return true;
    const az0 = Math.atan2(fwd[2], fwd[0]);
    let a0 = 1e9,
      a1 = -1e9,
      e0 = 1e9,
      e1 = -1e9;
    const m = 1.04;
    for (let sx = -1; sx <= 1; sx++)
      for (let sy = -1; sy <= 1; sy++) {
        const dx = fwd[0] + (right[0] * sx * tanX + up[0] * sy * tanY) * m,
          dy = fwd[1] + (right[1] * sx * tanX + up[1] * sy * tanY) * m,
          dz = fwd[2] + (right[2] * sx * tanX + up[2] * sy * tanY) * m;
        const h = Math.hypot(dx, dz);
        if (h < 0.2) return true;
        let a = Math.atan2(dz, dx) - az0;
        a -= 2 * Math.PI * Math.round(a / (2 * Math.PI));
        a0 = Math.min(a0, a);
        a1 = Math.max(a1, a);
        e0 = Math.min(e0, dy / h);
        e1 = Math.max(e1, dy / h);
      }
    if (a1 - a0 > 2.6) return true;
    const n = Math.min(256, Math.max(32, Math.ceil((a1 - a0) * 200)));
    const drop = (r) => (r * r) / 1.2742e7;
    const edge = -Math.sqrt((4 * Math.max(y - RISE, 0)) / 1.2742e7);
    for (let q = 0; q <= n; q++) {
      const a = az0 + a0 + ((a1 - a0) * q) / n,
        dx = Math.cos(a),
        dz = Math.sin(a);
      let hor = -1e9;
      for (let r = cell, st = cell; ; st = Math.max(cell, r * 0.01), r += st) {
        const k = idx(x + dx * r, z + dz * r);
        const near = (-y - 0.3 - drop(r)) / Math.max(r - st, 0.1);
        if (k < 0) {
          if (edge > hor && edge > e0 && near < e1) return true;
          break;
        }
        if (lo[k] < TOP) {
          const far = (RISE - y - drop(r)) / (r + st);
          if (far > hor && far > e0 && near < e1) return true;
          continue;
        }
        const s = (mid[k] - SINK - y) / r;
        if (s > hor) {
          hor = s;
          if (hor > e1 || hor > edge) break;
        }
      }
    }
    return false;
  }
  return {
    seen(f) {
      const c = f.cam;
      if (!c || !c.fwd) return true;
      const k =
        f.camPos[0] +
        ',' +
        f.camPos[1] +
        ',' +
        f.camPos[2] +
        ',' +
        c.fwd[0] +
        ',' +
        c.fwd[1] +
        ',' +
        c.fwd[2] +
        ',' +
        c.tanX +
        ',' +
        c.tanY +
        ',' +
        c.up[0];
      if (k !== key) {
        key = k;
        last = test(f);
      }
      return last;
    },
  };
}
