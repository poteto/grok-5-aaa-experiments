import * as C from './top-core.js';
const {
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  norm,
  mix3,
  clamp,
  mix,
  ss,
  dist,
  noise,
  noise3,
  resample,
  plen,
  TAU,
  GOLD,
  UP,
  at,
  tan,
  jit,
  march,
  wood,
  spray,
  stem,
  shootS,
  leavesOn,
  leaf,
  twig,
} = C;

export function bough(T, p, d, L, sp, o = {}) {
  const r = T.rng,
    flat = sp.kind !== 'vine',
    pts = march(T, p, d, L, 4, (o.g ?? sp.g ?? 0.8) * (0.5 + r()), {
      wob: flat ? 0.15 : 0.3,
      V: o.V,
      lam: o.lam,
      free: o.free,
    });
  if (!pts) return 0;
  const c0 = T.K.count,
    id = spray(T, pts[0], pts[pts.length - 1], o.flex ?? 0.3, sp.flutter, -1);
  stem(T, pts, 0.003 + L * 0.004, 0.002, sp.wood);
  const tone = o.tone ?? 0.45,
    shade = o.shade ?? 1,
    n = Math.round(sp.kids * (0.75 + 0.5 * r()) * (o.kids ?? 1));
  const az0 = Math.atan2(d[2], d[0]),
    up = jit(r, o.up || UP, flat ? 0.35 : 0.6);
  leavesOn(T, pts, sp, { t0: 0.6, tone, shade, up });
  let a = r() * TAU;
  for (let i = 0; i < n; i++) {
    const u = (i + r()) / n,
      t = (flat ? 0.3 : 0.25) + (flat ? 0.7 : 0.73) * u,
      q = at(pts, t),
      D = tan(pts, t);
    a += GOLD + (r() - 0.5) * 0.6;
    let dd;
    if (flat) {
      const az = az0 + (i & 1 ? 1 : -1) * mix(1.15, 0.35, u) * (0.7 + 0.6 * r());
      dd = norm([Math.cos(az), 0.12 + (r() - 0.4) * 0.35, Math.sin(az)]);
    } else dd = norm([D[0] + Math.cos(a) * 0.95, D[1] * 0.6 + (r() - 0.35) * 1.0, D[2] + Math.sin(a) * 0.95]);
    const tn = tone + (r() - 0.5) * 0.1 + u * 0.06;
    const s = march(
      T,
      q,
      dd,
      sp.shoot * (0.7 + 0.6 * r()) * (o.k ?? 1) * (flat ? mix(1.15, 0.8, u) : 1),
      3,
      (sp.g ?? 1) * (0.4 + 1.2 * r()),
      { wob: flat ? 0.2 : 0.35, free: o.free },
    );
    if (s) shootS(T, s, sp, id, { tone: tn, shade, up: flat ? up : jit(r, up, 0.6) });
  }
  if (T.mark && !o.free) T.mark(c0);
  return T.K.count - c0;
}

export function strand(T, p, out, L, sp, o = {}) {
  const r = T.rng,
    n = clamp(Math.round(L / 0.25), 3, 8),
    reach = o.reach ?? 0.25;
  const ph = r() * 6.28,
    amp = 0.1 + 0.25 * r(),
    fr = 3 + 5 * r(),
    sx = -out[2],
    sz = out[0];
  const V = (t) => {
    const w = Math.sin(ph + t * fr) * amp,
      q = Math.cos(ph * 1.7 + t * fr * 0.7) * amp * 0.6;
    return [out[0] * (0.06 + q) + sx * w, -1, out[2] * (0.06 + q) + sz * w];
  };
  const pts = march(T, p, norm([out[0] + (r() - 0.5) * 0.8, out[1] ?? 0, out[2] + (r() - 0.5) * 0.8]), L, n, 0, {
    V,
    lam: ((o.lam ?? 5) * (0.7 + 0.6 * r())) / (0.6 + reach * 2),
    wob: 0.22,
    free: o.free,
    min: 0.3,
    pad: o.pad ?? 0.02,
  });
  if (!pts) return;
  const id = spray(T, pts[0], pts[pts.length - 1], sp.flex, sp.flutter, o.parent ?? -1, o.freq);
  stem(T, pts, sp.r * 1.3, sp.r * 0.5, sp.wood);
  const up = norm([out[0], 0.6, out[2]]),
    tone = o.tone ?? 0.42 + (r() - 0.5) * 0.15;
  const cut = Math.max(1, Math.round((pts.length - 1) * (0.4 + 0.3 * r()))),
    kk = o.k ?? 1;
  leavesOn(T, pts.slice(0, cut + 1), sp, { up, tone, k: kk * 1.1, shade: o.shade, dens: 1.3 });
  if (cut < pts.length - 1)
    leavesOn(T, pts.slice(cut), sp, {
      up,
      tone: tone + 0.08,
      k: kk * 0.8,
      shade: o.shade,
      dens: 0.6 + 0.4 * r(),
      t0: 0.05,
      minN: 5,
    });
  if ((o.parent ?? -1) < 0 && L > 0.6) {
    const k = 1 + ((r() * 3) | 0);
    for (let i = 0; i < k; i++) {
      const q = at(pts, 0.05 + 0.5 * r()),
        s = march(T, q, jit(r, [out[0] * 0.7, -0.4, out[2] * 0.7], 1.6), L * (0.25 + 0.3 * r()), 3, 0, {
          V: [0, -1, 0],
          lam: 3,
          free: o.free,
        });
      if (s) shootS(T, s, sp, id, { up, tone, k: (o.k ?? 1) * 0.9 });
    }
  }
  return id;
}
