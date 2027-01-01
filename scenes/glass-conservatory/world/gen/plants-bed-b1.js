import * as F from './plants-field.js';
import { SPECIES, crownR, costOf } from './plants-cat.js';
import { ceiling, siteClear } from './plants-dress.js';
import { makeRng, clamp, mix, ss, norm, sub, dot } from './plants-flora.js';

const COARSE = /^(monstera|alocasia|colocasia|philodendron|banana|strelitzia|canna|fanpalm|lyrata|nest)$/;
const MID = /^(areca|kentia|treefern|shrub)$/,
  PALM = /^(areca|kentia)$/;

const FERNS = [
  ['athyrium', 1.2, 1.06],
  ['thelypteris', 1.1, 1.04],
  ['davallia', 1.0, 0.95],
  ['dryopteris', 0.9, 1.0],
  ['osmundastrum', 0.85, 0.95],
  ['maiden', 1.0, 0.85],
];
const hyp = Math.hypot,
  d2 = (a, b) => hyp(a.x - b.x, a.z - b.z),
  grp = (p) => SPECIES[p.species]?.group,
  cls = (p) => SPECIES[p.species]?.cls ?? 9;
const kindOf = (p) => (p.species === 'fern' ? p.taxon || '' : p.species);

export function bed(plants, env, o = {}, sites = []) {
  const rnd = makeRng(o.seed ?? 4177),
    { ceil } = ceiling(env, {}),
    clears = sites.flatMap(siteClear);
  const bush = o.bush ?? -1;
  const P = plants.map((p) =>
    SPECIES[p.species] && (p.y == null || p.r == null)
      ? { ...p, y: p.y ?? env.ground(p.x, p.z), r: p.r ?? crownR(p.species, p.h) }
      : p,
  );
  const L = env.L || {},
    wall = L.z0 ?? -9,
    gate = L.archX ?? -2.3,
    gw = (L.archHW ?? 1.25) + 0.4;
  const views = (env.views || []).map((v) => {
    const c = v.a.map((a, i) => (a + (v.b || v.a)[i]) / 2),
      n = norm(sub(v.t, c)),
      r = norm([-n[2], 0, n[0]]),
      k = v.tanv || 0.34;
    return {
      c,
      n,
      r,
      u: [r[1] * n[2] - r[2] * n[1], r[2] * n[0] - r[0] * n[2], r[0] * n[1] - r[1] * n[0]],
      k,
      e: clamp(Math.sqrt(k / 0.34), 0.75, 1.2),
    };
  });
  const seen = (a, x, z) =>
    a[2] < wall === z < wall || Math.abs(a[0] + ((x - a[0]) * (wall - a[2])) / (z - a[2]) - gate) < gw;
  const look = (V, q, m = 0.4) => {
    const d = sub(q, V.c),
      t = dot(d, V.n);
    if (t < 0.2) return 99;
    if (
      Math.abs(dot(d, V.r)) > t * V.k * 1.95 + m ||
      Math.abs(dot(d, V.u)) > t * V.k * 1.1 + m ||
      !seen(V.c, q[0], q[2])
    )
      return 99;
    return t * V.e;
  };
  const vd = (x, y, z, m) => {
    let b = 99;
    const q = [x, y, z];
    for (const V of views) b = Math.min(b, look(V, q, m));
    return b;
  };
  const sd = (x, y, z, h) => F.spaceD(x, clamp(1.4, y, y + h), z);
  const cand = P.filter((p) => COARSE.test(p.species) && !p.comp && !p.pot && !p.host).map((p) => ({
    p,
    v: Math.min(vd(p.x, p.y + p.h * 0.6, p.z), vd(p.x, p.y + p.h * 0.9, p.z)),
    raw: env.view ? env.view(p.x, p.y + p.h * 0.6, p.z) : 99,
    s: sd(p.x, p.y, p.z, p.h),
  }));
  let purse = 0;
  for (const { p, raw, s } of cand) {
    const was = (p.cap || costOf(p.species, p.h, p.q ?? 0.5)) * (grp(p) === 'aroid' ? 0.85 : 0.75);
    purse += (p.hero ? raw < 8 : raw < 6 || s < 1.6)
      ? p.h > 1.05
        ? 0.45 * (costOf('areca', p.h, p.q ?? 0.5) + costOf('kentia', p.h, p.q ?? 0.5))
        : 2600
      : was;
  }
  const others = P.filter((p) => (MID.test(p.species) || COARSE.test(p.species)) && p.h > 1.1);
  const crowd = (x, z, R, skip) => others.reduce((n, m) => n + (m !== skip && hyp(m.x - x, m.z - z) < R ? 1 : 0), 0);
  const hide = ({ p, v, s }) =>
    Math.min(s, 6) * 1.2 +
    Math.min(env.path(p.x, p.z), env.pool(p.x, p.z), 4) * 0.6 +
    Math.min(v, 25) * 0.15 +
    Math.min(crowd(p.x, p.z, 1.6, p), 3) * 0.4 +
    (p.species === 'alocasia' ? 1.2 : 0);
  const keep = new Set();
  let kept = 0;
  for (const c of cand) if (c.p.hero && c.v >= (o.heroAt ?? 10) && c.raw >= 8) keep.add(c.p);
  for (const c of cand
    .filter((c) => !c.p.hero && c.s > 2.2 && c.v > 9 && (grp(c.p) === 'aroid' || c.p.species === 'fanpalm'))
    .sort((a, b) => hide(b) - hide(a))) {
    if (kept >= (o.keep ?? 2)) break;
    if ([...keep].some((k) => d2(k, c.p) < 3)) continue;
    keep.add(c.p);
    kept++;
  }
  for (const p of keep) purse -= (p.cap || 0) * 0.6;
  const gone = cand
      .filter((c) => !keep.has(c.p))
      .sort((a, b) => (b.p.hero ? 1 : 0) - (a.p.hero ? 1 : 0) || b.p.h - a.p.h),
    out = new Set(gone.map((c) => c.p));
  const mids = P.filter((p) => (MID.test(p.species) || keep.has(p)) && !out.has(p)),
    lows = P.filter(
      (p) => !out.has(p) && !keep.has(p) && !PALM.test(p.species) && ((grp(p) === 'fern' && p.h < 1.5) || cls(p) === 2),
    );
  const add = [],
    swap = new Map(),
    used = { areca: 0, kentia: 0, shrub: 0, fern: 0 },
    fresh = new Set(),
    lifted = new Set(),
    fine = o.fernTop ?? 1.35;
  let seed = 930000;
  const clear = (x, y, z, h, r, up) =>
    clears.every(
      (c) =>
        c(x, y + 0.2, z) > 0.05 &&
        (up ? [0.8, 0.95] : [0.3, 0.55, 0.8, 1]).every(
          (k) =>
            c(x, y + h * k, z) > 0.1 &&
            [0, 1, 2, 3, 4, 5, 6, 7].every(
              (i) => c(x + Math.cos(i * 0.785) * r * 0.75, y + h * k, z + Math.sin(i * 0.785) * r * 0.75) > 0.03,
            ),
        ),
    );
  const worth = (x, y, z, h) =>
    mix(1.25, 0.8, ss(3, 13, vd(x, y + h * 0.6, z)) * mix(0.5, 1, ss(0.5, 3, sd(x, y, z, h))));
  const rec = (p, species, x, z, h, r, cap, extra = {}) => {
    const here = x === p.x && z === p.z,
      y = here ? p.y : env.ground(x, z);
    const t = {
      species,
      x,
      y,
      z,
      h,
      r,
      seed: here ? p.seed : (seed += 6151),
      q: clamp(p.q ?? 0.5, 0.45, 0.68),
      cap,
      I: clamp(p.I ?? env.sky(x, z), 0.5, 0.85),
      moist: 0.65,
      age: rnd.range(0.8, 0.95),
      care: 0.88,
      stress: 0.06,
      off: [0, 0],
      near: p.lit ? 1 : here ? Math.max(p.near ?? 3, vd(x, y + h * 0.6, z) < 4 ? 0 : 2.5) : 9,
      hero: false,
      opt: (here ? (p.opt || 0) & 33 : 0) | (PALM.test(species) ? 32 : 0),
      ...extra,
    };
    if (p.L) t.L = p.L;
    if (p.lit) t.lit = 1;
    fresh.add(t);
    return t;
  };
  const same = (list, kind, x, z, R) => {
    let w = 0;
    for (const m of list) {
      if (kindOf(m) !== kind) continue;
      const d = hyp(m.x - x, m.z - z);
      if (d < R) w += 1 - (d / R) * 0.8;
    }
    return w;
  };
  const room = (x, y, z, h, most) =>
    Math.min(h, F.camD(x, y + 0.1, z) - 0.8, Math.max(0.35, ceil(x, z) - y + 0.2), most);
  const low = (p, x, z, h, to) => {
    const here = x === p.x && z === p.z,
      y = here ? p.y : env.ground(x, z);
    h = clamp(here ? Math.min(h, F.camD(x, y + 0.1, z) - 0.8) : room(x, y, z, h, Math.max(p.h, 0.45)), 0.3, fine);
    const near = lows.filter((m) => Math.abs(m.x - x) < 1.4 && Math.abs(m.z - z) < 1.4);
    let best = FERNS[0],
      bw = -1e9;
    for (const f of FERNS) {
      if (f[0] === 'maiden' && h > (here ? 0.6 : 0.8)) continue;
      const w = f[1] + rnd() * 0.6 - 1.6 * same(near, f[0], x, z, 1.4);
      if (w > bw) {
        bw = w;
        best = f;
      }
    }
    const sp = best[0] === 'maiden' ? 'maiden' : 'fern';
    h = sp === 'maiden' ? clamp(h * best[2], 0.25, 0.62) : clamp(h * best[2], 0.3, fine);
    let r = Math.min(1.1, h * mix(1.02, 0.82, ss(0.7, 1.3, h)) * rnd.range(0.95, 1.12));
    if (!clear(x, y, z, h, r)) {
      if (!here) return null;
      h = Math.min(h, 0.45);
      r = 0.4;
    }
    const extra = sp === 'fern' ? { taxon: best[0] } : {};
    if (to) {
      const l = hyp(to.x - x, to.z - z) || 1;
      extra.off = [((to.x - x) / l) * r * 0.3, ((to.z - z) / l) * r * 0.3];
    }
    const t = rec(
      p,
      sp,
      x,
      z,
      h,
      r,
      clamp(costOf(sp, Math.min(h, 1.2), 0.5) * worth(x, y, z, h) * 1.05, 1800, 4000),
      extra,
    );
    lows.push(t);
    return t;
  };
  const share = { areca: 0.45, kentia: 0.42, shrub: bush >= 0 ? 0.13 : 0, ...o.mix };
  const mid = (p, x, z, h, capK = 1, avoid) => {
    const here = x === p.x && z === p.z,
      y = here ? p.y : env.ground(x, z),
      tot = used.areca + used.kentia + used.shrub + 2;
    const near = mids.filter((m) => m.h < 4.2 && Math.abs(m.h - h) < 1.6),
      w = { areca: 0.2, kentia: h > 2.7 ? -3 : h > 2.2 ? -0.3 : 0 };
    if (share.shrub > 0 && h < 2.1 && (!p.hero || avoid)) w.shrub = -0.1;
    const order = Object.keys(w)
      .filter((k) => k !== avoid && share[k] > 0)
      .map((k) => [
        k,
        w[k] + rnd() * 0.4 - 1.5 * same(near, k, x, z, 2.2) + 3 * (share[k] - (used[k] + share[k] * 2) / tot),
      ])
      .sort((a, b) => b[1] - a[1]);
    for (const [k] of order) {
      const g = worth(x, y, z, h) * capK;
      let hh, r, cap;
      if (k === 'shrub') {
        hh = clamp(h * rnd.range(0.92, 1.05), 1.05, 2.1);
        r = clamp(hh * 0.52, 0.6, 0.95);
        cap = clamp(2400 + 1400 * hh, 3500, 5200) * clamp(g, 0.8, 1.2);
      } else {
        hh = clamp(h * rnd.range(0.95, 1.1), 1.15, 4.2);
        r = Math.max(crownR(k, hh) * rnd.range(1.0, 1.12), here ? Math.min(p.r * 0.85, crownR(k, hh) * 1.3) : 0);
        cap = costOf(k, hh, 0.5) * 0.62 * g;
      }
      r = Math.min(r, Math.max(0.6, F.camD(x, y + hh * 0.8, z) - 0.7));
      if (!clear(x, y, z, hh, r, k === 'kentia')) {
        r *= 0.8;
        if (!clear(x, y, z, hh, r, k === 'kentia')) continue;
      }
      const t = rec(
        p,
        k,
        x,
        z,
        hh,
        r,
        cap,
        k === 'shrub'
          ? { form: bush, near: 1, q: 0.6 }
          : { I: clamp(p.I ?? 0.6, 0.65, 0.9), age: k === 'kentia' ? rnd.range(0.55, 0.8) : 0.9 },
      );
      used[k]++;
      mids.push(t);
      return t;
    }
    return null;
  };
  const spot = (c, d0, d1, list, gap, pad, make) => {
    let best = null,
      bs = -1e9;
    const a0 = rnd() * 6.28,
      near = list.filter((m) => m !== c && Math.abs(m.x - c.x) < d1 + 2 && Math.abs(m.z - c.z) < d1 + 2);
    for (let i = 0; i < 14; i++) {
      const a = a0 + i * 2.4,
        d = rnd.range(d0, d1),
        x = c.x + Math.cos(a) * d,
        z = c.z + Math.sin(a) * d,
        j = rnd() * 0.2;
      let g = 2;
      for (const m of near) g = Math.min(g, hyp(m.x - x, m.z - z));
      if (g < gap || g + j < bs) continue;
      if (
        !env.plantable(x, z, pad) ||
        Math.abs(env.ground(x, z) - c.y) > 0.45 ||
        clears.some((f) => f(x, c.y + 0.5, z) < 0.3)
      )
        continue;
      bs = g + j;
      best = [x, z];
    }
    const t = best && make(best[0], best[1]);
    if (t) add.push(t);
    return t;
  };
  const aroidUp = (p) => p.h * 1.2;
  const lift = (p, t, n, h) =>
    lows
      .filter(
        (m) =>
          m.species === 'fern' &&
          m !== t &&
          !lifted.has(m) &&
          !fresh.has(m) &&
          !m.comp &&
          !m.pot &&
          !m.hero &&
          !m.lit &&
          m.h < h &&
          d2(m, t) < 1.0,
      )
      .sort((a, b) => d2(a, t) - d2(b, t))
      .slice(0, n)
      .forEach((m, i) => {
        const hh = Math.min(1.2, room(m.x, m.y, m.z, h * (1 - i * 0.2) * rnd.range(0.92, 1.08), aroidUp(p)));
        if (hh < m.h + 0.08) return;
        const r = Math.min(1.0, Math.max(m.r, m.r * mix(1, hh / m.h, 0.7)));
        if (!clear(m.x, m.y, m.z, hh, r)) return;
        lifted.add(m);
        swap.set(m, { ...m, h: hh, r });
      });
  for (const { p, v, s } of gone) {
    const close = v < 10 || s < 2;
    if (p.h > 1.05) {
      const twin = mids.find((m) => fresh.has(m) && d2(m, p) < 0.7),
        thick = crowd(p.x, p.z, 1.8, p) >= 2;
      const asFern =
        !p.hero &&
        p.h < 1.5 &&
        used.fern < 6 &&
        ((twin && d2(twin, p) < 0.5) || (p.h < 1.35 && rnd() < (thick ? 0.55 : 0.15)));
      const t = asFern
        ? null
        : mid(p, p.x, p.z, twin && Math.abs(twin.h - p.h) < 0.5 ? p.h * 0.8 : p.h, p.hero ? 1.25 : 1);
      if (!t) {
        used.fern++;
        const f = low(p, p.x, p.z, Math.min(p.h, 1.28));
        swap.set(p, f);
        lift(p, f, 1, 0.75);
        spot(f, 0.3, 0.6, lows, 0.4, 0.06, (x, z) => low(p, x, z, f.h * 0.7, f));
        continue;
      }
      swap.set(p, t);
      const R = Math.max(p.r, t.r),
        lone = !mids.some((m) => m !== t && m.h > 1 && m.h < 4.2 && d2(m, t) < 1.4);
      if (t.h > 1.7 && (lone || ((p.hero || p.r > 1.3) && v < 11))) {
        const hs = clamp(t.h * rnd.range(0.58, 0.7), 1.25, 2.4);
        spot(
          t,
          0.5,
          Math.max(0.85, R * 0.6),
          mids.filter((m) => m.h < 4.2),
          0.55,
          0.12,
          (x, z) => (ceil(x, z) - env.ground(x, z) < hs * 0.8 ? null : mid(p, x, z, hs, 0.75, t.species)),
        );
      }
      lift(p, t, R > 1.2 ? 3 : 2, clamp(t.h * 0.5, 0.8, 1.15));
      const n = p.hero && v < 10 ? 2 : close && (R > 1.2 || t.species !== 'areca') ? 1 : 0;
      for (let i = 0; i <= n; i++)
        spot(t, 0.25, 0.5 + R * 0.3, lows, i < n ? 0.3 : 0.55, 0.06, (x, z) =>
          low(p, x, z, (i ? 0.65 : clamp(t.h * 0.5, 0.8, 1.1)) * rnd.range(0.88, 1.1), t),
        );
    } else {
      const aroid = p.species !== 'nest',
        t = low(p, p.x, p.z, Math.max(p.h * (aroid ? rnd.range(1.2, 1.4) : rnd.range(1.02, 1.18)), 0.5));
      swap.set(p, t);
      if (aroid) lift(p, t, 2, t.h * 0.9);
      spot(t, 0.3, 0.55, lows, 0.5, 0.06, (x, z) => low(p, x, z, t.h * 0.75, t));
    }
  }
  for (const p of keep)
    if (!p.hero) {
      const f = p.h > 1.2 ? 0.7 : 0.85;
      swap.set(p, {
        ...p,
        h: Math.max(SPECIES[p.species].h[0], p.h * f),
        r: p.r * (0.4 + 0.6 * f),
        cap: (p.cap || 5000) * 0.8,
      });
    }
  const rich = new Set(),
    per = o.rich ?? 2;
  for (const V of views) {
    const C = [],
      got = [];
    for (const p of lows.concat(mids)) {
      if (
        p.comp ||
        p.pot ||
        p.hero ||
        rich.has(p) ||
        lifted.has(p) ||
        p.h < 0.45 ||
        p.h > 2.6 ||
        !((p.species === 'fern' && (fresh.has(p) || (p.near ?? 9) <= 2.2)) || (fresh.has(p) && p.species !== 'shrub'))
      )
        continue;
      const q = [p.x, p.y + p.h * 0.6, p.z],
        t = look(V, q, 0);
      if (t > 9) continue;
      const d = sub(q, V.c),
        u = Math.abs(dot(d, V.r)) / (dot(d, V.n) * V.k * 1.78);
      if (u > 0.8) continue;
      C.push([p, (Math.min(p.r, 1) / Math.max(t, 2)) * (1 - 0.4 * u) * (fresh.has(p) ? 2.5 : 1)]);
    }
    for (const [p] of C.sort((a, b) => b[1] - a[1])) {
      if (got.length >= per) break;
      if (got.some((g) => d2(g, p) < 1.2)) continue;
      got.push(p);
      rich.add(p);
    }
  }
  let fixed = rich.size * 1800,
    flex = 0;
  for (const t of fresh)
    PALM.test(t.species)
      ? (flex += t.cap * 0.95)
      : (fixed += t.species === 'shrub' ? t.cap : mix(2000, 3600, ss(0.4, 1.0, t.h)));
  for (const m of lifted) if (m.h < 0.88 && swap.get(m).h >= 0.88) fixed += 1200;
  const allow = purse * (o.spend ?? 1.0) - fixed,
    k = flex ? clamp(allow / flex, 0.85, 1.2) : 1;
  for (const t of fresh) if (PALM.test(t.species)) t.cap = Math.max(3200, t.cap * k);
  const far = P.filter(
      (p) => PALM.test(p.species) && !p.hero && !p.comp && p.cap > 4000 && vd(p.x, p.y + p.h * 0.7, p.z) > 10,
    ),
    pool = far.reduce((a, p) => a + p.cap, 0);
  const trim = pool ? clamp((flex * k - allow) / pool, 0, o.trim ?? 0.15) : 0;
  if (trim > 0) for (const p of far) swap.set(p, { ...p, cap: p.cap * (1 - trim) });
  const boost = (p) =>
    PALM.test(p.species)
      ? { ...p, cap: p.cap * 1.35 }
      : { ...p, q: Math.max(p.q ?? 0.5, 0.75), near: 0.5, cap: Math.max((p.cap || 0) * 1.25, 4500) };
  return P.concat(add).map((p) => {
    const q = swap.get(p) || p;
    return rich.has(q) ? boost(q) : q;
  });
}
