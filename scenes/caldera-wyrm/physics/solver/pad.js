import { clamp, sstep } from './common.js';

export function pad({
  halfLength = 1,
  halfWidth = 0.8,
  height = 0.5,
  modulus = 90e3,
  bearing = 150e3,
  limit = 0.18,
  friction = 0.7,
  damping = 0.65,
  claws = true,
} = {}) {
  const A0 = 2.6 * halfLength * halfWidth,
    R0 = Math.sqrt(A0 / Math.PI);
  const E = modulus > 0 ? modulus : 90e3,
    EMAX = 0.18,
    w = 2 * Math.PI * 5;
  let e = 0,
    ev = 0,
    sp = 0,
    z = 0,
    plast = 0,
    pr = 0,
    gx = 0,
    gz = 0,
    sl = 0,
    grip = 0,
    cr = 0,
    free = true;
  let dx = 0,
    dy = -1,
    dz = 0;
  const law = (p) =>
    bearing > 0 && Number.isFinite(bearing) && limit > 0 ? limit * (1 - Math.exp(-p / (bearing * limit))) : 0;
  return {
    step(force, dt, opt) {
      dt = clamp(dt || 0, 0, 0.5);
      const nrm = opt?.normal;
      let nx = 0,
        ny = 1,
        nz = 0;
      if (nrm) {
        const l = Math.hypot(nrm[0], nrm[1], nrm[2]) || 1;
        nx = nrm[0] / l;
        ny = nrm[1] / l;
        nz = nrm[2] / l;
      }
      let fx = force ? +force[0] || 0 : 0,
        fy = force ? +force[1] || 0 : 0,
        fz = force ? +force[2] || 0 : 0;
      const N = Math.max(0, -(fx * nx + fy * ny + fz * nz));
      const on = N > 1 || opt?.sink > 0;
      const fn = fx * nx + fy * ny + fz * nz,
        tx = fx - fn * nx,
        ty = fy - fn * ny,
        tz = fz - fn * nz,
        T = on ? Math.hypot(tx, ty, tz) : 0;
      let goal = 0,
        p = 0;
      if (N > 1) {
        const area = (s) => A0 * (0.6 + 0.55 * s);
        goal = 0.1;
        for (let k = 0; k < 5; k++) {
          const q = N / area(clamp(goal / EMAX));
          goal -= (E * goal * (1 + 25 * goal * goal) - q) / (E * (1 + 75 * goal * goal));
        }
        goal = clamp(goal, 0, 0.3);
        p = N / area(clamp(e / EMAX));
      }
      if (on) {
        if (free) plast = 0;
        free = false;
      }
      const steps = Math.max(1, Math.ceil(dt * 240)),
        h = dt / steps;
      for (let k = 0; k < steps; k++) {
        ev += (w * w * (goal - e) - 2 * damping * w * ev) * h;
        e += ev * h;
      }
      if (e < 0) {
        e = 0;
        ev = Math.max(0, ev);
      }
      e = Math.min(e, 0.3);
      const fl = clamp(e / EMAX),
        ease = (v, g, tau) => v + (g - v) * (1 - Math.exp(-dt / tau));
      sp = ease(sp, clamp((1 / Math.sqrt(1 - e) - 1) / 0.11 + 0.1 * Math.min(1, sl) * fl), 0.08);
      pr = ease(pr, p, 0.03);
      if (on) {
        let g = law(p);
        plast = Math.max(plast, 0.94 * g);
        g = Math.max(g, plast);
        if (opt?.sink != null) g = opt.sink;
        z = ease(z, g, g > z ? 0.04 : 0.12);
        const L = Math.hypot(fx, fy, fz);
        if (N > 1 && L > 0) {
          const b = Math.min(0.35 / Math.max(0.35, T / N), 0.5),
            X = -nx + (b * tx) / N,
            Y = -ny + (b * ty) / N,
            Z = -nz + (b * tz) / N,
            l = Math.hypot(X, Y, Z);
          dx = ease(dx, X / l, 0.1);
          dy = ease(dy, Y / l, 0.1);
          dz = ease(dz, Z / l, 0.1);
        }
      } else {
        free = true;
        z = ease(z, 0, 0.09);
      }
      const cap = friction * N * (1 + 0.3 * sstep(0.01, 0.12, z)) + 1;
      sl = ease(sl, on && N > 1 ? Math.min(1.5, T / cap) : 0, 0.05);
      grip = ease(
        grip,
        on && claws ? clamp(0.55 * fl + 0.6 * Math.min(1, sl) * sstep(0, 0.3, fl) + 0.15 * sstep(0, 0.1, z)) : 0,
        on ? 0.06 : 0.1,
      );
      const tau = T / A0,
        smax = 0.2 * height,
        mag = smax * (tau / (tau + E * 0.06));
      gx = ease(gx, T > 0 ? (-tx / T) * mag : 0, 0.06);
      gz = ease(gz, T > 0 ? (-tz / T) * mag : 0, 0.06);
      const R = R0 * Math.sqrt(0.6 + 0.55 * sp) * (on ? 0.4 + 0.6 * sstep(0, 0.15, fl) : 0);
      cr = ease(cr, R, on ? 0.03 : 0.08);
      if (!on && e < 1e-3 && z < 5e-4 && cr < 5e-3) {
        e = ev = sp = z = pr = gx = gz = sl = grip = cr = 0;
      }
      const l = Math.hypot(dx, dy, dz) || 1,
        sy = ny > 0.2 ? -(gx * nx + gz * nz) / ny : 0;
      return {
        sink: z,
        spread: clamp(sp),
        flatten: clamp(fl),
        pressure: pr,
        sinkDir: [dx / l, dy / l, dz / l],
        shear: [gx, sy, gz],
        slip: sl,
        grip,
        contactRadius: cr,
      };
    },
  };
}
