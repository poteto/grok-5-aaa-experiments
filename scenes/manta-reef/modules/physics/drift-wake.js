const AGES = [-0.4, 0, 0.5, 1.1, 1.8, 2.6, 3.5, 4.6, 6.0, 8.0],
  SLOTS = 4;

export async function driftWake(ctx) {
  const flow = ctx.shared.physics.flow,
    opt = flow.part ? flow.part('fish', ctx.options?.drift) : ctx.options?.drift;
  if (opt === false) return null;
  if (opt && opt.particles === false) return null;
  await flow.load();
  if (!flow.bodyCount()) return null;
  const open = flow.open === true || ctx.layout?.mantaPath?.open === true,
    T = flow.duration,
    span = flow.bodyFrame(0, 0).span;
  const row = new Float32Array(8);
  return (params, time, push) => {
    params[36] = 0.39 * span;
    params[37] = flow.wake.sink;
    params[38] = flow.wake.core * span;
    params[39] = push;
    const n = flow.bodyCount();
    let list = [0, 1, 2, 3];
    if (n > SLOTS) {
      const e = ctx.engine.camera?.position || [0, 0, 0];
      list = [...Array(n).keys()]
        .map((b) => {
          const p = flow.bodyFrame(b, time).p;
          return [Math.hypot(p[0] - e[0], p[1] - e[1], p[2] - e[2]), b];
        })
        .sort((a, b) => a[0] - b[0])
        .map((q) => q[1]);
    }
    for (let j = 0; j < SLOTS; j++)
      for (let k = 0; k < 10; k++) {
        const b = list[j],
          age = AGES[k],
          o = 60 + (j * 10 + k) * 8;
        if (b >= n) {
          params[o] = 0;
          params[o + 1] = -1000;
          params[o + 2] = 0;
          params[o + 3] = age;
          params[o + 4] = 1;
          params[o + 5] = params[o + 6] = params[o + 7] = 0;
          continue;
        }
        let t = time - age;
        if (open) t = Math.min(T - 0.125, Math.max(0, t));
        const dt = 1 / 8,
          t0 = Math.floor(t / dt) * dt,
          A = flow.bodyFrame(b, t0),
          B = flow.bodyFrame(b, t0 + dt);
        const u = Math.hypot(A.p[0] - B.p[0], A.p[1] - B.p[1], A.p[2] - B.p[2]) > 1 ? 0 : (t - t0) / dt;
        for (let c = 0; c < 3; c++) {
          row[c] = A.p[c] + (B.p[c] - A.p[c]) * u;
          row[4 + c] = A.r[c] + (B.r[c] - A.r[c]) * u;
        }
        row[3] = age;
        row[7] = Math.min(
          1.6,
          (A.sp * (A.effort ?? 1) * (1 - u) + B.sp * (B.effort ?? 1) * u) * flow.wake.strength * 1.5,
        );
        params.set(row, o);
      }
  };
}
