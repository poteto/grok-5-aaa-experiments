import * as W from '../pinned/layout.js';
import * as F from './plants-field.js';
import * as Base from './plants-dress.js';
import { SPECIES, crownR, costOf } from './plants-cat.js';
import { makeRng, clamp, mix, ss, noise, hash, norm, sub, len } from './plants-flora.js';
export { cameras, ceiling, crowns, fit, siteClear } from './plants-dress.js';

const hyp = Math.hypot,
  cos = Math.cos,
  sin = Math.sin,
  d2 = (a, x, z) => hyp(a.x - x, a.z - z);
const TAXA = ['athyrium', 'dryopteris', 'osmundastrum', 'davallia', 'thelypteris'];
const cls = (p) => SPECIES[p.species]?.cls ?? 9,
  grp = (p) => SPECIES[p.species]?.group;

const axis = (s) => {
  const n = norm([s.center[0] - s.eye[0], 0, s.center[2] - s.eye[2]]);
  return {
    s,
    at: (t, u) => [s.center[0] + n[0] * t - n[2] * u, s.center[2] + n[2] * t + n[0] * u],
    tu: (x, z) => {
      const dx = x - s.center[0],
        dz = z - s.center[2];
      return [dx * n[0] + dz * n[2], dz * n[0] - dx * n[2]];
    },
  };
};

export function dress(plants, env, cfg = {}) {
  const L = W.L,
    shop = W.CORRIDOR?.shopZ ?? L.wz0,
    wing = (z) => z < L.wz1 + 0.3 && z > shop - 0.4;
  const sites = cfg.sites || env.sites || [],
    clears = sites.flatMap(Base.siteClear),
    { ceil } = Base.ceiling(env, cfg),
    r = makeRng(cfg.s2 ?? 2718);
  const drip = sites.find((s) => s.kind === 'drip' && s.eye),
    A = drip && axis(drip);
  const inDrip = (x, z) => {
    if (!A) return false;
    const [t, u] = A.tu(x, z);
    return t > 0.6 && t < (cfg.dripT ?? 3.0) && Math.abs(u) < 0.9 + t * 0.22;
  };
  const ct = sites.find((s) => s.kind === 'contact' && s.eye),
    B = ct && axis(ct),
    held = (x, z) => {
      if (!B) return false;
      const [t, u] = B.tu(x, z);
      return t > -0.5 && t < 6 && Math.abs(u) < 1.2 + t * 0.35;
    };
  let out = Base.dress(plants, env, cfg).filter((p) => p.hero || !(wing(p.z) && cls(p) === 1));
  out = out.filter(
    (p) =>
      !(
        cls(p) >= 1 &&
        cls(p) <= 3 &&
        !p.hero &&
        p.h < (cfg.dripH ?? 1.9) &&
        grp(p) !== 'flower' &&
        inDrip(p.x, p.z) &&
        !held(p.x, p.z) &&
        p.species !== 'cover'
      ),
  );
  let seed = 600000;
  const clear = (x, y, z, h, rad) =>
    clears.every(
      (c) =>
        c(x, y + 0.2, z) > 0.05 &&
        [0.4, 0.8].every((k) =>
          [0, 1, 2, 3, 4, 5].every((i) => c(x + cos(i) * rad * 0.8, y + h * k, z + sin(i) * rad * 0.8) > 0.05),
        ),
    );
  const put = (sp, x, z, h, o = {}) => {
    const y = env.ground(x, z),
      rad = o.r ?? crownR(sp, h) * (o.rk ?? 1),
      l = env.lean(x, z),
      S = SPECIES[sp];
    if (!env.plantable(x, z, 0.05) || (sp !== 'cover' && !clear(x, y, z, h, rad * (o.lit ? 0.15 : 1)))) return null;
    const p = {
      species: sp,
      x,
      y,
      z,
      h,
      r: rad,
      seed: (seed += 7919),
      q: 0.5,
      cap: costOf(sp, h, 0.5),
      I: clamp(env.sky(x, z) * 0.95),
      L: norm([l[0] * 0.6, 1, l[2] * 0.6]),
      moist: env.moist(x, z),
      age: r.range(0.5, 0.9),
      stress: 0.12,
      care: 0.5,
      off: [0, 0],
      hero: false,
      ...o,
    };
    delete p.k;
    p.cap *= o.k ?? 1;
    p.bk = o.k;
    out.push(p);
    return p;
  };
  const seek = (sp, x, z, h, R = 0.6, o) => {
    for (let i = 0; i < 24; i++) {
      const a = i * 2.4,
        d = R * Math.sqrt(i / 24),
        p = put(sp, x + cos(a) * d, z + sin(a) * d, h, o);
      if (p) return p;
    }
  };
  const pathX = (z) =>
    (env.pathPts || []).reduce((a, p) => (Math.abs(p[1] - z) < Math.abs(a[1] - z) ? p : a), [L.archX, 99])[0];
  const trees = [];
  (
    cfg.ferns || [
      [3.5, -2.0, 3.4, 1.85],
      [5.4, 1.95, 2.8, 1.6],
      [6.6, -1.6, 3.6, 1.85],
      [8.0, 1.6, 3.0, 1.55],
      [9.4, -1.8, 3.3, 1.8],
    ]
  ).forEach(([dz, dx, h, rad], i) => {
    const z = L.wz1 - dz,
      x = clamp(pathX(z) + dx, L.wx0 + 0.7, L.wx1 - 0.8),
      s = -Math.sign(dx);
    const p = seek('treefern', x, z, h, 0.4, {
      r: rad,
      taxon: 'cyathea',
      off: [s * 0.45, r.range(-0.2, 0.2)],
      I: 0.6,
      age: 0.85,
      care: 0.9,
      stress: 0.05,
      opt: 33,
      L: norm([s * 0.35, 0.95, 0]),
      k: cfg.tk ?? 0.85,
    });
    if (p) trees.push(p);
  });
  const KIND = ['fern', 'calathea', 'maiden', 'fern', 'nest', 'fern', 'philodendron', 'fern', 'begonia', 'maiden'];
  out = out.flatMap((p) => {
    if (!wing(p.z) || grp(p) !== 'fern') return [p];
    const pd = env.path(p.x, p.z),
      east = p.x > pathX(p.z) ? 1 : 0,
      zi = Math.floor((L.wz1 - p.z + noise(p.x, p.z, 3) * 0.8) / 1.25),
      kind = KIND[Math.floor(hash(zi, east, 17) * KIND.length)];
    const dt = Math.min(9, ...trees.map((t) => d2(t, p.x, p.z))),
      near = dt < 0.9,
      cap =
        Math.min(0.4 + 0.6 * Math.max(0, dt - 0.5), mix(0.55, cfg.floorH ?? 1.2, ss(0.1, 1.5, pd))) *
        r.range(0.85, 1.12);
    let sp = p.species;
    if (r() < 0.7) sp = kind === 'philodendron' && (pd < 0.6 || near || F.viewD(p.x, 0.5, p.z) < 5) ? 'calathea' : kind;
    if (sp === 'philodendron' && r() < 0.6) sp = 'calathea';
    const S = SPECIES[sp],
      h = clamp(mix(Math.min(p.h, cap), cap, 0.6), S.h[0], S.h[1]);
    return [
      {
        ...p,
        species: sp,
        h,
        r: Math.min(crownR(sp, h) * 1.1, 1.0),
        taxon: TAXA[Math.floor(hash(p.seed, 5, 1) * 5)],
        form: sp === 'fern' ? undefined : sp === 'begonia' ? [1, 3, 4][zi % 3] : (zi + ((r() * 2) | 0)) % 4,
        off: [0, 0],
        opt: 0,
      },
    ];
  });
  (
    cfg.acc || [
      [1.2, -2.4, 'areca', 2.2],
      [3.0, 2.0, 'areca', 2.1],
      [5.1, -2.7, 'kentia', 3.0],
      [5.0, -1.6, 'alocasia', 1.4],
      [6.7, 2.3, 'areca', 2.0],
      [8.3, -2.4, 'areca', 2.2],
      [8.0, -1.4, 'alocasia', 1.5],
      [2.4, 2.0, 'alocasia', 1.3],
      [4.2, 1.5, 'nest', 0.9],
      [2.6, -1.2, 'nest', 0.85],
      [9.6, 2.1, 'areca', 2.4],
      [2.2, -1.7, 'fern', 1.2],
      [10.3, -2.6, 'kentia', 3.0],
      [10.1, -1.5, 'clivia', 0.7],
    ]
  ).forEach(([dz, dx, sp, h]) => {
    const z = L.wz1 - dz,
      x = clamp(pathX(z) + dx, L.wx0 + 0.5, L.wx1 - 0.45);
    const a = seek(sp, x, z, h, 0.7);
    if (a && grp(a) === 'flower') for (let i = 0; i < 1; i++) seek(sp, a.x + 0.3 - 0.6 * i, a.z - 0.3, h * 0.85, 0.3);
  });
  for (const dz of cfg.ivy || [5.6]) {
    const z = L.wz1 - dz,
      x = F.wallX(0.5, z) + 0.12,
      y = env.ground(x + 0.5, z),
      rr = 1.8;
    out.push({
      species: 'creeper',
      x,
      y,
      z,
      h: 3.6,
      r: rr,
      seed: (seed += 77),
      q: 0.4,
      I: 0.5,
      age: 0.85,
      care: 0.3,
      stress: 0.1,
      cap: costOf('creeper', 3.6, 0.4),
      n: [1, 0, 0],
      host: { kind: 'wall', pts: [-1, 0, 1].map((k) => [x, y, z + k * rr]), r: [0, 0, 0] },
    });
  }
  if (A) {
    const tier = cfg.tiers || [
      [1.7, -1.2, 'fern', 1.1, 'dryopteris'],
      [1.8, -0.4, 'fern', 0.9, 'athyrium'],
      [2.4, 0.9, 'fern', 1.1, 'athyrium'],
      [2.2, -0.9, 'fern', 1.0, 'dryopteris'],
      [2.0, -1.6, 'fern', 1.2, 'athyrium'],
      [1.9, 0.7, 'fern', 0.9, 'davallia'],
      [2.3, -0.1, 'fern', 1.2, 'athyrium'],
      [2.6, 0.4, 'fern', 1.2, 'dryopteris'],
      [2.5, -1.2, 'calathea', 0.9, 0],
      [2.5, -0.6, 'fern', 1.2, 'davallia'],
    ];
    for (const [t, u, sp, h, v] of tier)
      seek(sp, ...A.at(t, u), h, 0.5, {
        I: r.range(0.6, 0.85),
        moist: 0.6,
        care: 0.9,
        stress: 0.05,
        lit: 1,
        k: 1.6,
        ...(typeof v === 'string' ? { taxon: v } : v != null ? { form: v } : {}),
      });
    for (let i = 0, n = 0; i < 120 && n < 9; i++) {
      const t = r.range(1.8, 3.4),
        u = r.range(-1.6, 0.3),
        [x, z] = A.at(t, u);
      if (out.some((p) => p.lit && d2(p, x, z) < 0.5)) continue;
      if (held(x, z)) continue;
      const sp = i % 3 || t < 2.3 ? 'fern' : 'calathea';
      if (
        put(sp, x, z, sp === 'fern' ? mix(0.5, 1.0, ss(1.4, 3.2, t)) * r.range(0.85, 1.1) : 0.6, {
          lit: 1,
          k: 1.0,
          I: 0.7,
          moist: 0.6,
          ...(sp === 'fern' ? { taxon: TAXA[[0, 1, 3][((i / 3) % 3) | 0]] } : { form: 0 }),
        })
      )
        n++;
    }
    for (const p of out) {
      const [t, u] = A.tu(p.x, p.z);
      if (
        STAMPED.test(p.species) &&
        p.species !== 'cover' &&
        t > 0.8 &&
        t < 3.8 &&
        Math.abs(u) < 1.2 + t * 0.3 &&
        u < 0.7
      ) {
        p.lit = 1;
        p.bk = 0.6;
      }
    }
  }
  const mids = () => out.filter((p) => cls(p) <= 1 && p.h > 1.5);
  for (const [sp, x, z, h] of cfg.groves || GROVES) {
    if (mids().some((p) => d2(p, x, z) < 0.7)) continue;
    const a = seek(sp, x, z, h, 0.7);
    if (!a) continue;
    for (let i = 0; i < 2; i++) {
      const an = r() * 6.28,
        d = a.r * 0.9 + 0.2,
        s2 = i ? 'calathea' : sp;
      seek(s2, a.x + cos(an) * d, a.z + sin(an) * d, i ? 0.7 : clamp(h * 0.6, SPECIES[sp].h[0], 9), 0.4);
    }
  }
  const G = new Map(),
    key = (i, j) => i * 4096 + j,
    C = 0.45,
    mark = (p) => G.set(key(Math.floor(p.x / C), Math.floor(p.z / C)), p.h);
  for (const p of out) if (cls(p) >= 1 && cls(p) <= 3 && p.h < 1.4 && p.h > 0.3 && grp(p) !== 'cover') mark(p);
  const st = 0.42,
    LOW = ['fern', 'maiden', 'fern', 'calathea', 'fern', 'maiden'];
  for (let gz = shop; gz < L.z1 - 0.3; gz += st)
    for (let gx = L.x0 + 0.35; gx < L.x1 - 0.3; gx += st) {
      const x = gx + r() * st,
        z = gz + r() * st;
      if (
        !env.plantable(x, z, 0.06) ||
        inDrip(x, z) ||
        held(x, z) ||
        (A && Math.abs(A.tu(x, z)[1]) < 2.4 && A.tu(x, z)[0] > -1 && A.tu(x, z)[0] < 1.5)
      )
        continue;
      const i = Math.floor(x / C),
        j = Math.floor(z / C);
      if (G.has(key(i, j))) continue;
      const v = F.viewD(x, 0.5, z);
      if (
        (!wing(z) && ((v < 8 && r() < 0.9) || r() < 0.6)) ||
        ((G.has(key(i + 1, j)) || G.has(key(i, j + 1))) && r() < (v > 12 ? 0.3 : 0.7))
      )
        continue;
      const y = env.ground(x, z),
        top = Math.min(ceil(x, z) - y, wing(z) && trees.some((t) => d2(t, x, z) < 1) ? 0.5 : wing(z) ? 1.1 : 1),
        e = env.path(x, z),
        nv = noise(x * 0.6, z * 0.6, 44);
      let sp = LOW[clamp(((nv - 0.25) * 12) | 0, 0, 5)];
      if (env.moist(x, z) < 0.45 && sp === 'maiden') sp = r() < 0.5 ? 'begonia' : 'calathea';
      const h = clamp(
        Math.min(top, (0.36 + (wing(z) ? 0.6 : 0.35) * ss(0, 1.4, e)) * r.range(0.8, 1.3)),
        SPECIES[sp].h[0],
        SPECIES[sp].h[1],
      );
      const p = top > 0.33 && put(sp, x, z, h, { rk: 1.15, off: [0, 0] });
      if (p) mark(p);
      else if (r() < 0.5) put('cover', x, z, 0.22, { r: 0.4 });
    }
  const used = [];
  for (const p of out) {
    const fern = p.species === 'fern';
    if ((!fern && p.species !== 'calathea') || p.hero) continue;
    const N = fern ? 5 : 4,
      w = new Array(N).fill(0);
    for (const u of used)
      if (u.species === p.species) {
        const d = d2(u, p.x, p.z);
        if (d < 3) w[fern ? TAXA.indexOf(u.taxon) : u.form] += 1 / (0.1 + d * d * d);
      }
    const k0 = fern
      ? TAXA.includes(p.taxon)
        ? TAXA.indexOf(p.taxon)
        : (hash(p.seed, 3, 8) * 5) | 0
      : ((p.form ?? hash(p.seed, 9, 2) * 4) | 0) % N;
    let k = k0;
    if (!p.lit) for (let n = 1; n < N; n++) if (w[(k0 + n) % N] < w[k] - 1e-3) k = (k0 + n) % N;
    if (fern) {
      p.taxon = TAXA[k];
      if (!p.lit && !held(p.x, p.z)) {
        p.r = (p.r ?? crownR('fern', p.h)) * r.range(0.85, 1.2);
        p.h = clamp(p.h * r.range(0.88, 1.1), 0.25, 1.2);
      }
    } else {
      p.form = k;
      delete p.taxon;
    }
    used.push(p);
  }
  return out;
}
const GROVES = [
  ['areca', -0.6, 8.0, 3.4],
  ['monstera', -2.0, 5.6, 1.9],
  ['strelitzia', 4.2, 6.6, 2.8],
  ['kentia', 3.6, 8.0, 4.2],
  ['alocasia', -4.5, 6.9, 1.7],
  ['kentia', -2.6, 6.6, 3.6],
];

export function finisher(env, cfg = {}) {
  const base = Base.finisher(env, cfg),
    site = (W.SITES || []).find((s) => s.kind === 'drip' && s.eye),
    c = site && { t: site.center, c: site.eye },
    g = cfg.lift ?? 3.6,
    R = cfg.liftR ?? 2.6;
  const n = c && norm(sub(c.t, c.c)),
    bx = c ? c.t[0] + n[0] * 2.6 : 0,
    bz = c ? c.t[2] + n[2] * 2.6 : 0,
    l = c ? hyp(n[0], n[2]) : 1;
  return (name, group) => {
    const f = base(name, group),
      gk = group === 'fern' ? 1 : name === 'calathea' || group === 'broad' ? 0.4 : 0.7;
    return (d, v0, v1, world = true, S = null) => {
      f(d, v0, v1, world, S);
      if (!world || !c || name === 'litter' || group === 'flower') return;
      for (let i = v0; i < v1; i++) {
        const o = i * 20,
          dx = d[o] - bx,
          dz = d[o + 2] - bz;
        if (dx * dx + dz * dz > R * R || d[o + 16] >= 4) continue;
        const w =
          (1 - ss(R * 0.55, R, Math.sqrt(dx * dx + dz * dz))) *
          (1 - ss(1.6, 3.0, d[o + 1])) *
          ss(1.3, 2.0, (d[o] - c.t[0]) * n[0] + (d[o + 2] - c.t[2]) * n[2]);
        if (w <= 0) continue;
        const w2 = w * (1 - ss(1.0, 1.9, Math.abs(-((d[o] - c.t[0]) * n[2] - (d[o + 2] - c.t[2]) * n[0]) / l + 0.5)));
        const up = (d[o + 16] >= 3 ? 0.2 : 1) * gk,
          k = 1 + Math.max(0, Math.min(g, (cfg.liftMax ?? 0.2) / (d[o + 9] + 0.005)) - 1) * up * w2;
        d[o + 8] *= k * (1 + 0.25 * w2);
        d[o + 9] *= k;
        d[o + 10] *= k * (1 - 0.3 * w2);
        d[o + 11] = mix(d[o + 11], 1, w2 * 0.8);
        d[o + 19] = mix(d[o + 19], Math.max(d[o + 19], 0.7), w2 * 0.5 * up);
      }
    };
  };
}

const STAMPED = /^(fern|maiden|calathea|cover|nest|shrub|begonia)$/;
export function grade(plants, env, o = {}) {
  const fixed = plants.filter((p) => p.bk),
    free = plants.filter((p) => !p.bk);
  let spent = 0;
  const mine = Base.grade(fixed, env, { ...o, target: 1e9, max: 1 }).map((p) => {
    p.cap = costOf(p.species, p.h, p.q) * p.bk;
    if (p.lit) p.near = Math.min(p.near, 1);
    spent += p.cap;
    return p;
  });
  return [...Base.grade(free, env, { ...o, target: o.target - spent }), ...mine];
}
