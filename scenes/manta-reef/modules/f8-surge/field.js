import { keyed } from './sim.js';

export function driveKeys(DRIVE, S, from, to) {
  const f = keyed(DRIVE.map(([t, a]) => [t, a, 0, 0])),
    K = [];
  for (let t = from; t <= to + 1e-6; t += 0.25) {
    const a = f(t)[0],
      c = (S.cross ?? 0.06) * a + 0.06 * Math.sin(t * 0.7 + 1.3) * Math.abs(a);
    K.push([+t.toFixed(2), a, c, (S.loop ?? 0.16) * f(t + (S.lead ?? 1))[0]]);
  }
  return K;
}

export function gridOf(grid, sdf, top) {
  const {
      o,
      h,
      n: [nx, ny, nz],
    } = grid,
    N = nx * ny * nz,
    solid = new Uint8Array(N),
    drag = new Float32Array(N);
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const x = o[0] + (i + 0.5) * h,
        z = o[2] + (k + 0.5) * h,
        c = top(x, z);
      for (let j = 0; j < ny; j++) {
        const y = o[1] + (j + 0.5) * h,
          q = i + nx * (j + ny * k),
          r = sdf(x, y, z);
        if (r < 0.05) solid[q] = 1;
        else drag[q] = (y < c - 0.1 ? 1.0 : 0) + 0.5 * Math.max(0, 1 - r / 0.8);
      }
    }
  return { solid, drag };
}

export function solveCfg(grid, cells, DRIVE, S, axis, sh, focus) {
  const { cross, loop, lead, ...rest } = S,
    t0 = sh.t0 - 8,
    t1 = sh.t1 + 1.6;
  return {
    ...grid,
    ...cells,
    axis,
    ...rest,
    focus,
    liftR: 16,
    keys: driveKeys(DRIVE, S, t0, t1 + 0.5),
    t0,
    t1,
    rec0: sh.t0 - 4,
    dt: 0.1,
    every: 2,
  };
}

export function measure(vel, axis, a, b, y = -7, at = [-4, -14]) {
  const pts = [];
  for (let i = 0; i < 6; i++) for (let k = 0; k < 8; k++) pts.push([at[0] + i * 2, y, at[1] + k * 2.4]);
  const u = [0, 0, 0],
    ser = [],
    up = [];
  for (let t = a - 1.5; t <= b + 1.5; t += 0.1) {
    let s = 0,
      l = 0;
    for (const p of pts) {
      vel(p[0], p[1], p[2], t, u);
      s += u[0] * axis[0] + u[2] * axis[1];
      l += u[1];
    }
    ser.push([t, s / pts.length]);
    up.push(l / pts.length);
  }
  const peaks = [],
    zero = [],
    sp = [];
  let um = 0,
    am = 0;
  for (let i = 3; i < ser.length - 3; i++) {
    const [t, v] = ser[i];
    if (Math.abs(v) > 0.3 && [-3, -2, -1, 1, 2, 3].every((j) => Math.abs(v) >= Math.abs(ser[i + j][1])))
      peaks.push([+t.toFixed(1), +v.toFixed(2)]);
    if (v * ser[i - 1][1] < 0) zero.push(+t.toFixed(1));
    if (t >= a && t <= b) {
      sp.push(Math.abs(v));
      um = Math.max(um, Math.abs(up[i]));
      am = Math.max(am, Math.abs(v));
    }
  }
  sp.sort((p, q) => p - q);
  return { peaks, zero, median: +sp[sp.length >> 1].toFixed(2), lift: +(um / am).toFixed(2) };
}
