export const LANES = [
  {
    x0: 0.008,
    x1: 0.02,
    w0: 0.075,
    w1: 0.03,
    h0: 0.012,
    h1: 0.023,
    con: 0.32,
    brk: 0.3,
    air: 1.0,
    rough: 1.05,
    pull: 0.7,
  },
  {
    x0: -0.05,
    x1: -0.004,
    w0: 0.036,
    w1: 0.014,
    h0: 0.009,
    h1: 0.014,
    f: 0.014,
    con: 0.3,
    brk: 0.5,
    air: 0.9,
    pull: 1,
  },
  {
    x0: 0.085,
    x1: 0.06,
    w0: 0.052,
    w1: 0.02,
    h0: 0.009,
    h1: 0.018,
    f: -0.014,
    con: 0.27,
    brk: 0.45,
    air: 1.0,
    pull: 0.6,
  },
  {
    x0: 0.14,
    x1: 0.092,
    w0: 0.036,
    w1: 0.011,
    h0: 0.006,
    h1: 0.011,
    f: 0.012,
    con: 0.22,
    brk: 0.8,
    air: 0.9,
    pull: 0.6,
  },
  {
    x0: 0.1,
    x1: 0.118,
    w0: 0.011,
    w1: 0.008,
    h0: 0.008,
    h1: 0.008,
    f: -0.01,
    con: 0.2,
    brk: 1.0,
    air: 0.9,
    em: 0.25,
    gate: 0.3,
  },
  {
    x0: 0.03,
    x1: 0.035,
    w0: 0.011,
    w1: 0.008,
    h0: 0.008,
    h1: 0.008,
    f: 0.045,
    con: 0.2,
    brk: 1.0,
    air: 0.9,
    em: 0.32,
    gate: 0.3,
  },
  {
    x0: 0.08,
    x1: 0.065,
    w0: 0.01,
    w1: 0.007,
    h0: 0.007,
    h1: 0.007,
    f: -0.04,
    con: 0.2,
    brk: 1.1,
    air: 0.9,
    em: 0.38,
    gate: 0.38,
  },
  {
    x0: 0.0,
    x1: -0.008,
    w0: 0.009,
    w1: 0.0065,
    h0: 0.0065,
    h1: 0.0065,
    f: -0.02,
    con: 0.2,
    brk: 1.1,
    air: 0.8,
    em: 0.4,
    gate: 0.45,
  },
];

export const STRIDE = 32;

export function lanes(B, jet, thread) {
  const out = [];
  let seed = 5;
  const rad = B.rad;
  for (const c of LANES) {
    const cv = -0.5 * B.curv * c.x0 * c.x0,
      f = c.f || 0;
    const from = [B.from[0] + B.ax[0] * c.x0 + rad[0] * cv, B.from[1], B.from[2] + B.ax[1] * c.x0 + rad[1] * cv];
    const to = [B.to[0] + B.ax[0] * c.x1 + rad[0] * f, B.to[2] + B.ax[1] * c.x1 + rad[1] * f];
    out.push({
      from,
      T: B.T,
      v0: [(to[0] - from[0]) / B.T, B.v0[1], (to[1] - from[2]) / B.T],
      ...c,
      seed: (seed += 7),
      ax: B.ax,
      rad,
      lead: c.em ? 0 : B.lead,
      rise: B.rise,
      kind: 0,
      bow: B.bow,
    });
  }
  if (jet) {
    const hl = Math.hypot(jet.v0[0], jet.v0[2]) || 1,
      hd = [jet.v0[0] / hl, jet.v0[2] / hl],
      ax = [-hd[1], hd[0]];
    const J = (o) =>
      out.push({
        from: jet.from,
        T: jet.time,
        v0: jet.v0,
        seed: (seed += 7),
        ax,
        rad: hd,
        lead: 0,
        rise: 0,
        kind: 1,
        bow: 0,
        x0: 0,
        x1: 0,
        con: 0.3,
        ...o,
      });
    J({ w0: 0.015, w1: 0.0145, h0: 0.014, h1: 0.0145, brk: 0.5, air: 1.0, rough: 1.1 });
    const off = (o, f) => [jet.v0[0] + ax[0] * o + hd[0] * f, jet.v0[1], jet.v0[2] + ax[1] * o + hd[1] * f];
    J({
      v0: off(0.07, 0.08),
      w0: 0.006,
      w1: 0.0055,
      h0: 0.006,
      h1: 0.0055,
      brk: 1.1,
      air: 0.7,
      em: 0.35,
      gate: 0.35,
      con: 0.1,
    });
    J({
      v0: off(-0.08, 0.02),
      w0: 0.0055,
      w1: 0.005,
      h0: 0.0055,
      h1: 0.005,
      brk: 1.1,
      air: 0.7,
      em: 0.4,
      gate: 0.4,
      con: 0.1,
    });
  }
  if (thread) {
    const hl = Math.hypot(thread.v0[0], thread.v0[2]) || 1,
      hd = [thread.v0[0] / hl, thread.v0[2] / hl];
    out.push({
      from: thread.from,
      T: thread.T,
      v0: thread.v0,
      seed: (seed += 7),
      ax: [-hd[1], hd[0]],
      rad: hd,
      lead: 0,
      rise: 0,
      kind: 2,
      bow: 0,
      x0: 0,
      x1: 0,
      w0: 0.003,
      w1: 0.0026,
      h0: 0.0026,
      h1: 0.0026,
      con: 0.1,
      brk: 1.6,
      air: 0.3,
      rough: 1.3,
      gate: 0.6,
    });
  }
  out.sort((a, b) => a.w1 * a.h1 - b.w1 * b.h1);
  const A = new Float32Array(out.length * STRIDE);
  out.forEach((s, j) =>
    A.set(
      [
        ...s.from,
        s.T,
        ...s.v0,
        s.w0,
        s.w1,
        s.h0,
        s.h1,
        s.seed,
        s.rough ?? 1.1,
        s.brk,
        s.air,
        s.con,
        ...s.ax,
        s.lead,
        s.em || 0,
        ...s.rad,
        s.rise,
        s.kind,
        s.gate || 0,
        0,
        s.x0,
        s.x1,
        s.bow,
        s.pull || 0,
        0,
        0,
      ],
      j * STRIDE,
    ),
  );
  return { list: out, data: A };
}
