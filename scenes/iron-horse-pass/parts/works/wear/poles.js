import { MAT, SHAPE, CL, rng, add, sub, mad, dot, len, nrm, UP } from '../kit.js';
import { CROSS } from '../site.js';
const PINS = [-1.0, -0.7, -0.4, 0.4, 0.7, 1.0],
  DROP = 0.62;
export function dressPoles(W, s0 = -330) {
  const R = rng(611),
    keep = W.R.at(),
    site = W.site;
  const shafts = W.parts
    .filter((p) => p.pole && p.shape === SHAPE.ROD && p.L > 4 && p.s < CROSS.s0 && p.s > s0)
    .sort((a, b) => a.s - b.s);
  const arms = W.parts.filter((p) => p.pole && p.shape === SHAPE.BOX && p.s < CROSS.s0);
  const line = [];
  for (const p of shafts) {
    const arm = arms.find((a) => a.s === p.s);
    if (!arm) continue;
    const o = (q) => ({ s: p.s, lineside: true, flex: null, ...q });
    const f = site.F(p.s),
      at = (y) => mad(p.o, p.ax, y),
      rad = (y) => p.hy * (1 - ((p.taper || 0) * y) / p.L);
    const yc = dot(sub(arm.c, p.o), p.ax) - DROP,
      off = dot(sub(arm.c, at(yc + DROP)), f.H);
    const across = nrm(mad(arm.ax, UP, R.s(0.025))),
      c = mad(at(yc), f.H, off);
    const a2 = W.beam(
      mad(c, across, -1.15),
      mad(c, across, 1.15),
      0.11,
      0.1,
      UP,
      o({ gnd: p.gnd - 5, age: R.r(0.5, 0.95), wear: R.r(0.5, 0.9), warp: 0.4, pole: 1 }),
    );
    for (const k of [-1, 1])
      W.beam(
        mad(at(yc - 0.55), f.H, off + 0.06),
        mad(mad(c, across, k * 0.6), f.H, 0.06),
        0.04,
        0.012,
        f.H,
        o({ mat: MAT.IRON, cl: CL.MID }),
      );
    W.bolt(mad(c, f.H, 0.05), f.H, a2, 0.04, { cl: CL.DETAIL });
    const pins = PINS.map((d) => {
      const q = add(mad(c, across, d), [0, 0.05, 0]);
      W.part(SHAPE.ROD, MAT.WOOD, q, UP, across, 0.08, 0.018, 0.018, o({ cl: CL.DETAIL, gnd: p.gnd - 5 }));
      W.part(SHAPE.INSUL, MAT.GLASS, add(q, [0, 0.07, 0]), UP, across, 0.12, 0.055, 0.055, o({ cl: CL.MID }));
      return add(q, [0, 0.15, 0]);
    });
    for (let y = 1.2 + 2.4, k = 1; y < yc - 0.8; y += 0.42, k = -k) {
      const b = mad(at(y), arm.ax, k * (rad(y) - 0.03)),
        e = mad(b, arm.ax, k * 0.2);
      W.rod(b, e, 0.012, o({ cl: CL.DETAIL }));
      W.rod(e, add(e, [0, 0.04, 0]), 0.012, o({ cl: CL.TINY }));
    }
    line.push({ p, pins, at, yc, f });
  }
  for (let i = 0; i + 1 < line.length; i++) {
    const A = line[i],
      B = line[i + 1],
      slack = R.i(9);
    A.pins.forEach((a, k) => {
      const b = B.pins[k],
        L = len(sub(a, b));
      if (L > 90) return;
      W.wires.push({ a, b, r: 0.004, sag: L * (0.015 + R() * 0.006) * (k === slack ? 1.7 : 1) });
    });
  }
  const Z = line[line.length - 1];
  if (Z && line.length > 1) {
    const o = (q) => ({ s: Z.p.s, lineside: true, flex: null, ...q }),
      back = mad([0, 0, 0], Z.f.H, -Z.p.hy);
    const top = add(Z.at(Z.yc - 0.3), back),
      box = add(Z.at(1.2 + 3.2), back);
    Z.pins.forEach((a) => W.wires.push({ a, b: top, r: 0.005, sag: 0.12 }));
    W.rod(top, box, 0.02, o({ cl: CL.MID }));
    W.beam(
      add(box, [0, -0.3, 0]),
      add(box, [0, 0.3, 0]),
      0.16,
      0.36,
      Z.f.H,
      o({ cl: CL.MID, age: 0.8, gnd: Z.p.gnd - 3 }),
    );
  }
  W.R.at(keep);
  return line.length;
}
