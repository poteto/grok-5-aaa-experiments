import { TW } from '../../../station/tower/tower.js';
import { rng, clamp, ss, mix, TAU } from '../../../station/tower/kit.js';
const u8 = (x) => (x <= 0 ? 0 : x >= 1 ? 255 : (x * 255 + 0.5) | 0);

export function setoff(ctx, P, zoneAt, B = 0) {
  const o = (0.16 + 0.32 * B) * Math.min(1.5, P.k),
    con = 1 + 0.8 * B;
  const out = [],
    y = TW.mid,
    rRef = TW.r(y),
    count = 36,
    half = Math.PI / count;
  const prof = [
    [-0.3, y - 0.5, 0.5],
    [0.08, y - 0.5, 0.5],
    [0.2 + o, y - 0.42, 0],
    [0.27 + o, y - 0.3, 0],
    [0.26 + o, y - 0.17, 0],
    [0.19 + o, y - 0.1, 0.1],
    [0.22 + o, y - 0.04, 0],
    [0.22 + o, y + 0.16, 0],
    [0.16 + o, y + 0.24, 0],
    [-0.2 + o * 0.5, y + 0.72, 0],
    [-TW.step - 0.06, y + 1.15, 0],
    [-0.9, y + 1.2, 0],
  ];
  const acc = [0];
  for (let i = 1; i < prof.length; i++)
    acc.push(acc[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
  const LEN = acc[acc.length - 1],
    lip = acc[3],
    lip2 = acc[7];
  const sample = (t) => {
    let i = 1;
    while (i < acc.length - 1 && acc[i] < t) i++;
    const f = clamp((t - acc[i - 1]) / (acc[i] - acc[i - 1])),
      A = prof[i - 1],
      B = prof[i],
      l = acc[i] - acc[i - 1];
    return [mix(A[0], B[0], f), mix(A[1], B[1], f), (B[1] - A[1]) / l, -(B[0] - A[0]) / l, mix(A[2], B[2], f)];
  };
  for (const s of ctx.stones) {
    if (s.src !== 'tower' || s.name !== 'tw-setoff') continue;
    const a = Math.atan2(s.M[8], s.M[0]),
      c = [TW.cx + Math.cos(a) * rRef, y + 0.2, TW.cz + Math.sin(a) * rRef],
      n = [Math.cos(a), 0, Math.sin(a)];
    const fp = ctx.seen(c, n, 1.2);
    if (!fp) continue;
    const R = rng(s.id * 31 + 5),
      d = clamp(zoneAt(a, y) + (R() - 0.6) * 0.5),
      W = 2 * half * rRef;
    const off = (R() - 0.5) * 0.02 + (R() < 0.12 ? 0.05 : 0),
      dy = 0,
      tone = R.r(0.94, 1.05);
    const chips = [];
    const nc = (R() < 0.02 + 0.5 * d ? 1 : 0) + (R() < d * 0.2 ? 1 : 0);
    for (let i = 0; i < nc; i++)
      chips.push({
        u: R() < 0.6 ? (R() < 0.5 ? 0 : W) : R() * W,
        t: R() < 0.6 ? lip : lip2,
        ru: R.r(0.5, 0.8),
        rt: R.r(0.35, 0.55),
        dep: R.r(0.12, 0.18) * P.k * P.chip,
      });
    const gap = R.r(0.04, 0.09),
      gk = R() < 0.4 ? R.r(0.4, 0.8) : 0.15;
    const A = s.attr;
    const fld = (u, t) => {
      const e = Math.min(u, W - u),
        j = clamp(1 - e / gap) * gk * (1 - 0.7 * ss(acc[8], acc[9], t));
      let z = off * P.k - j * 0.1,
        ch = 0;
      for (const q of chips) {
        const k = 1 - (Math.abs(u - q.u) / q.ru + Math.abs(t - q.t) / q.rt);
        if (k > 0) {
          z = Math.min(z, off - q.dep * (0.4 + k));
          ch = 1;
        }
      }
      return [z, j, ch];
    };
    const emit = (e) => {
      const nu = Math.max(2, Math.round(W / e));
      const ts = [];
      for (let i = 1; i < acc.length; i++) {
        const m = Math.max(1, Math.round((acc[i] - acc[i - 1]) / e));
        for (let k = 0; k < m; k++) ts.push(mix(acc[i - 1], acc[i], k / m));
      }
      ts.push(LEN);
      const us = [];
      for (let i = 0; i <= nu; i++) us.push((i / nu) * W);
      if (!us.some((u) => Math.abs(u - gap) < e * 0.5)) {
        us.splice(1, 0, gap);
        us.splice(us.length - 1, 0, W - gap);
      }
      const g = new ctx.Geo(us.length * ts.length),
        w1 = us.length;
      for (let j = 0; j < ts.length; j++)
        for (let i = 0; i < w1; i++) {
          const u = us[i],
            t = ts[j],
            [dr, yy, nr, ny, cv] = sample(Math.min(LEN - 1e-4, Math.max(1e-4, t)));
          const [z, jt, ch] = fld(u, t),
            h = 0.06;
          const gu = (fld(Math.min(W, u + h), t)[0] - fld(Math.max(0, u - h), t)[0]) / (2 * h),
            gt = (fld(u, t + h)[0] - fld(u, t - h)[0]) / (2 * h);
          const an = a + half - (u / W) * 2 * half,
            ca = Math.cos(an),
            sa = Math.sin(an);
          const fade = ss(0, 0.3, t) * (1 - ss(LEN - 0.5, LEN, t));
          const rr = rRef + dr + nr * z * fade,
            Y = yy + dy * fade + ny * z * fade;
          const mr = nr + ny * gt,
            my = ny - nr * gt,
            mu = -gu;
          g.set(A.mat, {
            seed: A.seed,
            wear: clamp(A.wear + 0.3 * ch),
            cavity: clamp(cv + 0.3 * jt),
            ao: clamp(1 - 0.35 * jt - 0.5 * cv - 0.1 * ch - 0.3 * Math.max(0, -my)),
            tint: A.tint.map(
              (v) => v * tone * (1 - 0.2 * jt) * (ch ? 1.15 : 1) * (1 + con * (my > 0 ? 0.45 * my : 0.5 * my)),
            ),
          });
          g.v(TW.cx + ca * rr, Y, TW.cz + sa * rr, ca * mr + sa * mu, my, sa * mr - ca * mu, u, t);
        }
      for (let j = 0; j < ts.length - 1; j++)
        for (let i = 0; i < w1 - 1; i++) {
          const q = j * w1 + i;
          g.quad(q, q + 1, q + w1 + 1, q + w1);
        }
      return g;
    };
    const e = clamp(fp * 0.8, 0.05, 0.2);
    out.push({
      c,
      r: 1.6,
      n,
      hide: [s.hide],
      inst: true,
      levels: [
        { geo: emit(e), err: 0 },
        { geo: emit(e * 2.5), err: chips.length ? 0.06 : 0.04 },
        { geo: emit(e * 6), err: chips.length ? 0.14 : 0.08 },
      ],
    });
  }
  void TAU;
  void u8;
  return out;
}
