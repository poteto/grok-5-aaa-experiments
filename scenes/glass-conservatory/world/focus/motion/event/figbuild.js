import { makeRng, noise3 } from '../../../gen/plants-flora.js';

const TAU = 6.283185,
  clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x),
  ss = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function figBuild(S, tone, hero, worn = 0) {
  const r = makeRng(((S.ph * 3571) | 0) + 101),
    ph = r() * 40,
    amp = hero ? 0.8 : 1;
  const oval = amp * r.range(0.025, 0.05),
    oa = r() * TAU,
    lobe = amp * r.range(0.012, 0.028),
    la = r() * TAU;
  const sh = r() * TAU,
    shK = amp * r.range(0.03, 0.06),
    shT = r.range(0.4, 0.6);
  const dents = Array.from({ length: hero ? 2 : 3 }, () => ({
    a: r() * TAU,
    t: r.range(0.2, 0.6),
    w: r.range(0.35, 0.6),
    d: amp * r.range(0.03, 0.06) * (1 + worn),
  }));
  const side = r() * TAU,
    ripeK = hero ? 0.2 : r.range(0.2, 0.4),
    k = hero ? 1.0 : 0.9;
  const amber = [
    tone.body[0] * 1.5 + tone.green[0] * 0.35,
    tone.body[1] * 1.5 + tone.green[1] * 0.3,
    tone.body[2] * 0.9 + tone.green[2] * 0.1,
  ];
  const da = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  return {
    shape(t, a) {
      const hold = 1 - ss(0.8, 1, t),
        env = Math.sin(Math.PI * clamp(t * 1.1));
      let s =
        oval * Math.cos(2 * (a - oa)) * env +
        lobe * Math.cos(3 * a + la) * env +
        shK * Math.cos(a - sh) * Math.exp(-(((t - shT) / 0.18) ** 2));
      for (const D of dents) s -= D.d * Math.exp(-((da(a, D.a) / D.w) ** 2) - ((t - D.t) / 0.13) ** 2);
      return 1 + hold * s;
    },
    tint(c, t, a, d) {
      const n = noise3(d[0] * 2.6 + ph, d[1] * 2.2, d[2] * 2.6) - 0.5,
        m = noise3(d[0] * 7 + ph, d[1] * 4, d[2] * 7 + 3) - 0.5;
      const late = ss(0.1, 0.9, 0.5 + 0.5 * Math.cos(a - side) + 0.9 * n) * ss(0.15, 0.6, t) * ripeK;
      const o = mix3(c, amber, late),
        g = 1 + k * (0.55 * n + 0.4 * m);
      return [o[0] * g * (1 + 0.15 * m), o[1] * g, o[2] * g * (1 - 0.2 * m)];
    },
  };
}
