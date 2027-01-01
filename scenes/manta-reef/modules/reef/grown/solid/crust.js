import { Geo, SKIN, h01, ringAt, lobed, TAU, clamp, sat, mix, sstep, noise } from './geo.js';
import { growPlate } from './table.js';

export function growCrust(M, s, F, rng, g) {
  const R = s.rmean,
    dist = s.dist,
    G = new Geo(M, s),
    ph = rng.range(0, 90);
  const e = clamp(dist * 0.0042, 0.014, 0.16) * 1.9;
  const na = clamp(Math.round((TAU * R) / e / 4) * 4, 12, g.infill ? 28 : 72),
    nr = clamp(Math.round((R * 1.3) / e), 3, g.infill ? 6 : 16);
  const T = Math.max(0.015, g.H);
  const lob = lobed(rng, 64, rng.int(5, 9), 0.3, 0.2);
  const skins = [
    [SKIN.nodule, 1, 1],
    [SKIN.knobs, 1, 1.2],
    [SKIN.pitted, 1, 1.3],
    [SKIN.cerioid, 1, 1.2],
    [SKIN.nodule, 1, 0.8],
  ];
  const [sk, tag, k] = skins[Math.floor(g.habit * skins.length) % skins.length];
  G.skin(sk, k * rng.range(0.9, 1.1), tag, 0);
  const fq = Math.min(14, 0.4 / e),
    thr = 1.5 - 0.7 * g.wear;
  G.grid(
    na,
    nr,
    (i, j) => {
      const a = (i / na) * TAU,
        f = j / nr,
        c = s.contact(a);
      const ro = s.r(a) * mix(Math.min(1.08, ringAt(lob, a) * 1.12), 1.03, c),
        r = ro * f,
        x = Math.cos(a) * r,
        z = Math.sin(a) * r;
      const gd = s.groundAF(a, Math.min(1, r / s.r(a)));
      const nd = noise(x * fq + ph, z * fq, 3),
        knob = Math.max(0, nd) * 1.6;
      const body = mix(sstep(1, 0.45, f), 1, c * 0.7);
      const y =
        j === nr
          ? gd - 0.03
          : gd + T * (0.5 + 0.7 * knob) * body * (0.6 + 0.4 * (1 - f)) - 0.004 - 0.008 * sstep(0.7, 1, f);
      const dd = sat((noise(x * 4 + ph, z * 4, 9) + 0.3 * noise(x * 11, z * 11, ph) - thr * 0.6) * 6);
      G.p(
        x,
        y,
        z,
        0.85 + 0.15 * sat(knob),
        0.1 * sstep(0.8, 0.95, f) * (1 - c),
        dd,
        sat(0.55 + 0.3 * nd),
        sat(1 - ((1 - f) * R) / 0.3) * 0.8,
        sstep(0.55, 0.97, f) * (1 - 0.7 * c),
      );
    },
    { closed: true, pole: true },
  );
  return { H: g.H, own: 'all', look: { gain: 1, extra: [7.25, h01(s.seed, 3), 0.6, 0] } };
}

export function growTable(M, s, F, rng, g) {
  const R = s.rmean,
    G = new Geo(M, s),
    ph = rng.range(0, 90);
  const rise = clamp(g.H - 0.1, 0, 0.08),
    lift = s.lift;
  const foot = g.foot || clamp(R * 0.16, 0.08, 0.22);
  const ta = rng.range(0, TAU),
    tl = rng.range(0.01, 0.06),
    tx = Math.cos(ta) * tl,
    tz = Math.sin(ta) * tl,
    dish = rng.range(-0.02, 0.04);
  const budget = clamp(9000 * (R / 0.6) ** 1.5 * (10 / Math.max(8, s.dist)) ** 2.5, 900, 9000);
  const gd = clamp(s.gnd[0], -lift - 0.2, rise - 0.05);
  growPlate(G, rng, {
    x: 0,
    y: rise - 0.01,
    z: 0,
    R,
    dist: s.dist,
    root: [0, gd - 0.1, 0],
    foot,
    deep: Math.min((lift + rise) * 0.7, R * 0.25),
    budget,
    aoTop: 0.76,
    aoUnder: 0.35,
    tipK: 0.6,
    tall: 1.6,
    wear: rng.chance(0.1 + 0.4 * (g.wear - 0.4)) ? g.wear : 0,
    lim: (a, m) => s.r(a) * Math.min(1.03, m * 1.05),
    mid: (x, z, f) =>
      x * tx + z * tz + dish * f * f * Math.min(R, 1.1) + 0.018 * noise(x * 1.8 + ph, z * 1.8, 1) * (0.4 + 0.8 * f),
  });
  return { H: g.H, foot, own: 'all', look: { gain: 1, warm: 0.04, extra: [7.25, rng.next(), 0, 0] } };
}
