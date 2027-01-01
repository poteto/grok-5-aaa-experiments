export function coupleMover(hist, shapes, cfg, env, t0, t1) {
  const hz = 30,
    h = 1 / hz,
    pre = 8,
    start = t0 - pre,
    n = Math.ceil((t1 + 1 - start) * hz) + 2;
  const s0 = shapes[0],
    P = new Float64Array(9),
    Q = new Float64Array(9),
    U = [0, 0, 0],
    U2 = [0, 0, 0],
    N = [0, 0, 0];
  const vol = cfg.volume ?? (4 / 3) * Math.PI * s0.hr * s0.hu * Math.max(s0.hf, s0.hr);
  const rho = cfg.density ?? 1025,
    ca = cfg.addedMass ?? 0.6,
    M = (rho + ca * 1025) * vol;
  const area = cfg.area ?? Math.PI * s0.hr * Math.max(s0.hf, s0.hr),
    cd = cfg.drag ?? 0.5;
  const fk = ((1 + ca) * 1025) / (rho + ca * 1025);
  const wn = (2 * Math.PI) / (cfg.hold ?? Math.max(1.5, 7 * Math.cbrt(vol))),
    zeta = 0.8;
  const gEff = ((1025 - rho) * 9.81) / (rho + ca * 1025);
  const clear = cfg.clearance ?? Math.max(0.05, 1.5 * s0.hu),
    look = cfg.lookahead ?? 1.5;
  const off = new Float32Array(3 * n),
    x = [0, 0, 0],
    v = [0, 0, 0],
    push = [0, 0, 0],
    pv = [0, 0, 0];
  const mean = [0, 0, 0];
  const probeClear = (t, tgt) => {
    tgt[0] = tgt[1] = tgt[2] = 0;
    if (cfg.avoid === false || clear <= 0) return;
    for (let a = 0; a <= 3; a++) {
      const w = 1 - a / 5;
      for (let p = 0; p < shapes.length; p++) {
        hist(p, t + (a * look) / 3, Q);
        const r = Math.min(shapes[p].hu, shapes[p].hr);
        const d = env.sdf(Q[0] + x[0], Q[1] + x[1], Q[2] + x[2]) - r;
        if (d < clear) {
          env.sdfNormal(Q[0] + x[0], Q[1] + x[1], Q[2] + x[2], N);
          const need = (clear - d) * (a ? 0.6 + 0.4 * w : 1),
            have = tgt[0] * N[0] + tgt[1] * N[1] + tgt[2] * N[2];
          if (need > have) for (let k = 0; k < 3; k++) tgt[k] += (need - have) * N[k];
        }
      }
    }
  };
  const tgt = [0, 0, 0];
  hist(0, start, P);
  env.baseAt(P[0], P[1], P[2], start, mean);
  for (let i = 0; i < n; i++) {
    const t = start + i * h;
    hist(0, t, P);
    const cx = P[0] + x[0],
      cy = P[1] + x[1],
      cz = P[2] + x[2];
    env.baseAt(cx, cy, cz, t, U);
    env.baseAt(cx, cy, cz, t + h, U2);
    for (let k = 0; k < 3; k++) mean[k] += (U[k] - mean[k]) * Math.min(1, h / 30);
    const r = [U[0] - mean[0] - v[0], U[1] - mean[1] - v[1], U[2] - mean[2] - v[2]],
      sp = Math.hypot(...r),
      kd = (0.5 * 1025 * cd * area * sp) / M;
    for (let k = 0; k < 3; k++) {
      const acc = (fk * (U2[k] - U[k])) / h + kd * r[k] + (k === 1 ? gEff : 0) - wn * wn * x[k] - 2 * zeta * wn * v[k];
      v[k] += acc * h;
      x[k] += v[k] * h;
    }
    probeClear(t, tgt);
    const wa = 2.5 / Math.max(0.4, look);
    for (let k = 0; k < 3; k++) {
      pv[k] += (wa * wa * (tgt[k] - push[k]) - 2 * wa * pv[k]) * h;
      push[k] += pv[k] * h;
      off[3 * i + k] = x[k] + push[k];
    }
  }
  return (t, o) => {
    const f = Math.min(Math.max((t - start) * hz, 0), n - 1.000001),
      i = Math.floor(f),
      u = f - i;
    for (let k = 0; k < 3; k++) o[k] = off[3 * i + k] + (off[3 * i + 3 + k] - off[3 * i + k]) * u;
    return o;
  };
}
