import { add, sub, mul, mad, norm, len, dot, cross, mix3, lerp, clamp, ss, TAU } from './m.js';

export const HZ = 60,
  PRE = 5;

export function boxSmooth(a, r, passes = 2) {
  let s = Float64Array.from(a);
  const n = s.length;
  if (r < 1) return s;
  for (let p = 0; p < passes; p++) {
    const o = new Float64Array(n),
      c = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) c[i + 1] = c[i] + s[i];
    for (let i = 0; i < n; i++) {
      const k = Math.min(r, i, n - 1 - i);
      o[i] = (c[i + k + 1] - c[i - k]) / (2 * k + 1);
    }
    s = o;
  }
  return s;
}

export function resolveFlight(fl, duration, ground) {
  const beats = fl.beats || [];
  const beat = (k) => beats.find((b) => b.kind === k);
  const pos = (t) => {
    const p = fl.position(t);
    return [p[0], p[1], p[2]];
  };
  const speedAt = (t) => len(sub(pos(t + 0.1), pos(t - 0.1))) / 0.2;
  let TD = fl.touchdown,
    TO = fl.liftoff;
  if (!(TD >= 0) || !(TO > TD)) {
    let best = null,
      st = null;
    for (let t = 0; t <= duration + 1e-6; t += 0.05) {
      const still = t < duration && speedAt(t) < 1.0;
      if (still && st === null) st = t;
      if (!still && st !== null) {
        if (!best || t - st > best[1] - best[0]) best = [st, t];
        st = null;
      }
    }
    const L = beat('landing'),
      Lc = beat('launch'),
      Pb = beat('perched');
    if (!(TD >= 0))
      TD =
        best && best[1] - best[0] > 1 ? best[0] - 0.2 : L ? (L.key ?? (L.start + L.end) / 2) : Pb ? Pb.start - 0.5 : -1;
    if (!(TO > TD))
      TO =
        best && best[1] - best[0] > 1
          ? Math.min(best[1] + 0.2, duration + 5)
          : Lc
            ? Lc.start + 1.2
            : Pb
              ? Pb.end + 1
              : -1;
    if (best && best[1] >= duration - 0.05 && !Lc) TO = duration + 6;
  }
  const lands = TD >= 0 && TO > TD + 1.5;
  let perch, head;
  const flat = (v) => norm([v[0], 0, v[2]], null);
  if (lands) {
    const mid = pos((TD + Math.min(TO, duration)) / 2);
    perch = fl.perch?.position ? Array.from(fl.perch.position) : [mid[0], ground(mid[0], mid[2]), mid[2]];
    if (fl.snapPerch !== false) {
      const g = ground(perch[0], perch[2]);
      if (Math.abs(g - perch[1]) < 6) perch[1] = g;
    }
    const app = flat(sub(pos(TD), pos(TD - 2.5))),
      dep = TO < duration + 1 ? flat(sub(pos(Math.min(TO + 2.5, duration + 1)), pos(TO))) : null;
    head = (fl.perch?.heading && flat(fl.perch.heading)) || flat(add(app || [0, 0, 0], dep || [0, 0, 0])) || [0, 0, -1];
  }
  const N = Math.ceil((duration + PRE + 3) * HZ);
  const t0 = -PRE;
  const raw = [new Float64Array(N), new Float64Array(N), new Float64Array(N)];
  const pa = pos(0.02),
    va = mul(sub(pos(0.5), pa), 1 / 0.48),
    pb = pos(duration - 0.02),
    vb = mul(sub(pb, pos(duration - 0.5)), 1 / 0.48);
  for (let i = 0; i < N; i++) {
    const t = t0 + i / HZ;
    const p = fl.exact
      ? pos(t)
      : t < 0.02
        ? mad(pa, va, t - 0.02)
        : t > duration - 0.02
          ? mad(pb, vb, t - duration + 0.02)
          : pos(t);
    for (let k = 0; k < 3; k++) raw[k][i] = p[k];
  }
  return {
    TD: lands ? TD : 1e4,
    TO: lands ? TO : 1e4 + 10,
    lands,
    perch,
    head,
    N,
    t0,
    raw,
    beats,
    fl,
    origin: lands ? perch : pos(duration / 2),
  };
}
