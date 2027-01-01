import { Geo, SKIN, h01, logn, smax, TAU, clamp, sat, mix, sstep, noise, hash } from './geo.js';
import { Rng } from '../../corals/util.js';

export function growShelf(M, s, F, rng, g) {
  const R = s.rmax,
    dist = s.dist,
    G = new Geo(M, s),
    ph = rng.range(0, 90);
  const e = clamp(dist * 0.0045, 0.014, 0.12) * mix(1.1, 1.6, sstep(8, 18, dist));
  const oa = s.fx,
    ox = Math.cos(oa),
    oz = Math.sin(oa);
  const at = (hh, sd) => s.gnd[clamp(Math.round(hh / 0.07) + 2, 0, 7) * 10 + clamp(Math.round(sd / 0.08 + 4.5), 0, 9)];
  let w0 = at(0, 0);
  if (w0 > 1) w0 = 0;
  const slope = (p, q, l) => (p > 1 || q > 1 ? 0 : clamp((q - p) / l, -0.8, 0.8));
  const sh = slope(at(0, -0.16), at(0, 0.16), 0.32),
    sv = slope(at(-0.07, 0), at(0.14, 0), 0.21);
  const wall = (hh, sd) => w0 + sh * sd + sv * hh;
  const U = (d, sd) => ox * d - oz * sd,
    V = (d, sd) => oz * d + ox * sd;
  const pick = h01(s.seed, 61);
  const ledge = pick < 0.65 || R <= 0.18;
  const cr = new Rng(hash(s.seed, 5));
  const hw = ledge ? clamp(R * 0.4, 0.1, 0.2) : clamp(R * 0.95, 0.14, 0.32),
    hv = ledge ? 0.07 : clamp(R * 0.65, 0.1, 0.22),
    hc = ledge ? 0.0 : clamp(g.H * 0.6, 0.0, 0.18);
  const thick = ledge ? 0.04 : clamp(R * 0.55, 0.08, 0.18);
  const knobs = [],
    nk = clamp(Math.round((hw * hv) / 0.004), 4, 14);
  for (let i = 0; i < nk; i++) {
    const a = rng.range(0, TAU),
      f = Math.sqrt(rng.next()) * 0.75,
      r = Math.max(e * 1.8, logn(rng, Math.min(hw, hv) * 0.38, 0.3));
    knobs.push([Math.cos(a) * f * hw, Math.sin(a) * f * hv, r, thick * rng.range(0.6, 1.3)]);
  }
  const skin = dist > 9 ? SKIN.pitted : pick < 0.6 ? SKIN.knob : pick < 0.8 ? SKIN.nodule : SKIN.cerioid;
  G.skin(skin, rng.range(1, 1.3), 1, 0);
  const na = clamp(Math.round((TAU * hw) / e), 12, 40),
    nr = clamp(Math.round(hw / (e * 1.1)), 3, 10);
  G.grid(
    na,
    nr,
    (i, j) => {
      const a = (i / na) * TAU,
        f = j / nr,
        ca = Math.cos(a),
        sa = Math.sin(a);
      const lob = 1 + 0.3 * noise(ca * 1.8 + ph, sa * 1.8, 2) + 0.1 * noise(ca * 4, sa * 4 + ph, 5);
      const sd = ca * hw * f * lob,
        dv = sa * hv * f * lob,
        hh = hc + dv;
      let t = thick * 0.55 * Math.sqrt(Math.max(0, 1 - f * f)),
        t2 = 0;
      for (const [kx, ky, kr, kh] of knobs) {
        const q = 1 - ((sd - kx) ** 2 + (dv - ky) ** 2) / (kr * kr);
        if (q > 0) t2 = smax(t2, kh * Math.sqrt(q), 0.01);
      }
      t = smax(t, t2 * (1 - sstep(0.75, 1, f)), 0.02);
      const d = wall(hh, sd) + (j === nr ? -0.1 : t - 0.02);
      G.p(
        U(d, sd),
        hh,
        V(d, sd),
        clamp(0.55 + 0.5 * (t / thick), 0.5, 1),
        0,
        0,
        sat(0.4 + 0.3 * (t / thick)),
        0,
        sstep(0.8, 1, f) * 0.6,
      );
    },
    { closed: true, pole: true },
  );
  if (ledge) {
    const tiers = R > 0.25 && rng.chance(0.7) ? 2 : 1;
    const lskin = rng.chance(0.5) ? SKIN.nodule : dist > 9 ? SKIN.pitted : SKIN.knob;
    for (let t = 0; t < tiers; t++) {
      const hh = t ? clamp(g.H - 0.05, 0.1, 0.3) : 0,
        sd0 = t ? rng.sym(hw * 0.8) : 0;
      const reach = clamp(R * (t ? rng.range(0.55, 0.8) : 1.0), 0.12, 0.5),
        span = rng.range(1.8, 2.8),
        mid = rng.sym(0.4);
      const d0 = wall(hh, sd0) - 0.08;
      const n = clamp(Math.round((span * reach) / e), 10, 36),
        m = clamp(Math.round(reach / (e * 1.2)), 3, 9);
      const rise = rng.range(0.2, 0.45),
        roll = rng.sym(0.2),
        p2 = rng.range(0, 50),
        skew = rng.sym(0.5);
      const th0 = clamp(reach * 0.4, 0.07, 0.14),
        lip = Math.max(0.03, e * 0.5);
      const nl = rng.range(2, 3.5);
      const rad = (w) => {
        const ws = clamp(w + skew * w * (1 - w), 0, 1),
          sc = Math.abs(Math.sin(w * nl * Math.PI + p2));
        return (
          (reach * 1.15 + 0.08) *
          (0.4 + 0.6 * Math.pow(Math.sin(Math.PI * ws), 0.6)) *
          (1 - 0.35 * sat(0.5 + 1.2 * noise(w * 3 + p2, 1, 2))) *
          (0.85 + 0.15 * Math.sqrt(sc))
        );
      };
      const P = (i, f, o) => {
        const w = i / n,
          a = mid + (w - 0.5) * span,
          r = 0.02 + rad(w) * f,
          d = d0 + Math.cos(a) * r,
          sd = sd0 + Math.sin(a) * r;
        const k = noise(d * 8 + p2, sd * 8, 4) + 0.5 * noise(d * 16, sd * 16 + p2, 1);
        o[0] = U(d, sd);
        o[2] = V(d, sd);
        o[1] = hh + r * rise * f + roll * (w - 0.5) * r + 0.1 * reach * noise(w * 2.5 + p2, 3, 3) * f + 0.02 * k;
        o[3] = mix(th0, lip, Math.sqrt(f)) * (0.6 + 0.4 * Math.sin(Math.PI * w));
        o[4] = k;
        return o;
      };
      const o = [0, 0, 0, 0, 0];
      G.skin(lskin, rng.range(0.9, 1.2), 1, 0);
      G.grid(
        n,
        m * 2 + 1,
        (i, j) => {
          const top = j <= m,
            f = top ? j / m : (2 * m + 1 - j) / m;
          P(i, f, o);
          if (top)
            G.p(
              o[0],
              o[1] + o[3] * 0.4,
              o[2],
              clamp(mix(0.55, 1, sstep(0.1, 0.7, f)) + 0.2 * o[4], 0.4, 1),
              0.15 * sstep(0.8, 1, f),
              0,
              sat(0.5 + 0.3 * o[4]),
              0.6 * f * f,
            );
          else G.p(o[0], o[1] - o[3] * 0.6, o[2], mix(0.4, 0.65, f), 0, 0, 0.45, 0);
        },
        {},
      );
    }
  }
  return {
    H: g.H,
    own: 'all',
    look: {
      gain: 0.95 + cr.sym(0.06),
      warm: 0.03 + cr.sym(0.05),
      cool: -0.03,
      tip: 0.6,
      extra: [7.25, cr.next(), 0.8, 0],
    },
  };
}
