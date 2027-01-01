export function shotField(S, s) {
  const sh = S.SHOTS[s],
    axis = sh.axis,
    q = S.shots?.[s],
    R = q?.sim;
  const t0 = R?.t0 ?? sh.t0 - 4,
    t1 = R ? R.t0 + (R.nf - 1) * R.dt : sh.t1 + 1.5,
    dt = 0.1,
    nf = Math.floor((t1 - t0) / dt) + 1;
  const P = [0, 0, 0];
  const surge = (x, y, z, t, out = [0, 0, 0]) => {
    P[0] = x;
    P[1] = y;
    P[2] = z;
    return S.velocity(P, t, out, s);
  };
  const mean = new Float32Array(nf * 3),
    u = [0, 0, 0];
  for (let f = 0; f < nf; f++) {
    surge(1e4, -7, 1e4, t0 + f * dt, u);
    mean.set(u, f * 3);
  }
  const open = (t, out = [0, 0, 0]) => {
    const ft = Math.min(Math.max((t - t0) / dt, 0), nf - 1.001),
      f0 = ft | 0,
      a = ft - f0;
    for (let e = 0; e < 3; e++) out[e] = mean[f0 * 3 + e] + (mean[f0 * 3 + 3 + e] - mean[f0 * 3 + e]) * a;
    return out;
  };
  const along = (v) => v[0] * axis[0] + v[2] * axis[1];
  const pushes = [];
  let s0 = 0,
    sg = 0,
    pk = 0,
    pt = 0;
  for (let f = 0; f <= nf; f++) {
    const t = t0 + f * dt,
      v = f < nf ? along(open(t, u)) : 0,
      g = Math.abs(v) < 0.08 ? 0 : Math.sign(v);
    if (g !== sg) {
      if (sg && Math.abs(pk) > 0.3) pushes.push({ t0: s0, t1: t, peak: pt, speed: pk, sign: sg });
      sg = g;
      s0 = t;
      pk = 0;
      pt = t;
    }
    if (Math.abs(v) > Math.abs(pk)) {
      pk = v;
      pt = t;
    }
  }
  let ref = 0.3;
  for (const p of pushes) ref = Math.max(ref, Math.abs(p.speed));
  const ride = (p, { mix = 0.4, tau = 2.2, hz = 20, lead = S.lead || 0 } = {}) => {
    const n = Math.floor((t1 - t0) * hz) + 1,
      D = new Float32Array(n * 3),
      w = [0, 0, 0],
      x = [0, 0, 0],
      m = [0, 0, 0],
      st = 1 / hz,
      v3 = [0, 0, 0];
    for (let k = 0; k < n; k++) {
      const t = t0 + k * st;
      surge(p[0], p[1], p[2], t, v3);
      open(t, w);
      for (let e = 0; e < 3; e++) {
        const v = v3[e] * (1 - mix) + w[e] * mix;
        x[e] += (v - x[e] / tau) * st;
        D[k * 3 + e] = x[e];
        m[e] += x[e] / n;
      }
    }
    for (let k = 0; k < n; k++) for (let e = 0; e < 3; e++) D[k * 3 + e] -= m[e];
    const at = (t, out = [0, 0, 0]) => {
      const f = Math.min(Math.max((t + lead - t0) * hz, 0), n - 1.001),
        i = f | 0,
        a = f - i;
      for (let e = 0; e < 3; e++) out[e] = D[i * 3 + e] + (D[i * 3 + 3 + e] - D[i * 3 + e]) * a;
      return out;
    };
    const range = (a, b) => {
      let lo = 1e9,
        hi = -1e9;
      const o = [0, 0, 0];
      for (let t = a; t <= b; t += 0.1) {
        const v = along(at(t, o));
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
      return hi - lo;
    };
    return { at, range, hz, t0, D };
  };
  return { t0, t1, dt, nf, axis, current: [0, 0, 0], surge, vel: surge, open, along, pushes, ref, ride };
}
