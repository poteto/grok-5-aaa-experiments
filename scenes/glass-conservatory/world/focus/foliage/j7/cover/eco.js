import { rng, clamp, mix, ss, TAU, fbm } from './util.js';

export const SPECIES = [
  {
    id: 'moss',
    R: 0.2,
    H: 0.06,
    g: 0.1,
    L: [0.2, 0.4],
    M: [0.85, 0.35],
    wear: 0.8,
    tol: 0.9,
    disp: 0.22,
    kids: 0.5,
    layer: 0,
    share: 0.08,
    trunk: 0.5,
  },
  {
    id: 'sela',
    R: 0.24,
    H: 0.2,
    g: 0.13,
    L: [0.4, 0.4],
    M: [0.7, 0.35],
    wear: 0.45,
    tol: 0.6,
    disp: 0.3,
    kids: 0.6,
    layer: 1,
    share: 0.3,
  },
  {
    id: 'creep',
    R: 0.22,
    H: 0.1,
    g: 0.15,
    L: [0.6, 0.45],
    M: [0.4, 0.4],
    wear: 0.85,
    tol: 0.7,
    disp: 0.4,
    kids: 0.8,
    layer: 1,
    share: 0.2,
    run: 1,
  },
  {
    id: 'pilea',
    R: 0.2,
    H: 0.2,
    g: 0.13,
    L: [0.75, 0.35],
    M: [0.55, 0.35],
    wear: 0.55,
    tol: 0.55,
    disp: 0.28,
    kids: 0.6,
    layer: 1,
    share: 0.17,
  },
  {
    id: 'sedge',
    R: 0.18,
    H: 0.2,
    g: 0.11,
    L: [0.85, 0.35],
    M: [0.25, 0.4],
    wear: 0.4,
    tol: 0.5,
    disp: 0.35,
    kids: 0.4,
    layer: 1,
    share: 0.04,
    shy: 1,
  },
  {
    id: 'fern',
    R: 0.26,
    H: 0.32,
    g: 0.1,
    L: [0.3, 0.4],
    M: [0.6, 0.4],
    wear: 0.3,
    tol: 0.5,
    disp: 0.6,
    kids: 0.35,
    layer: 1,
    share: 0.15,
  },
  {
    id: 'seed',
    R: 0.13,
    H: 0.28,
    g: 0.12,
    L: [0.7, 0.4],
    M: [0.5, 0.5],
    wear: 0.2,
    tol: 0.6,
    disp: 0.5,
    kids: 0.25,
    layer: 2,
    share: 0.03,
  },
];
const adapt = (v, [p, b]) => {
  const d = (v - p) / b;
  return Math.exp(-0.5 * d * d);
};

export function simulate(S, o = {}) {
  const r = rng(o.seed || 1873),
    SP = o.species || SPECIES,
    NS = SP.length,
    steps = o.steps || 22;
  const cells = [];
  for (let k = 0; k < S.N; k++) if (S.mask[k] > 0.4) cells.push(k);
  const area = cells.length * S.c * S.c;
  if (!cells.length) return { plants: [], dead: [] };
  const spot = () => {
    const k = cells[(r() * cells.length) | 0];
    return [S.cx(k) + r.j(0.025), S.cz(k) + r.j(0.025)];
  };
  const soil = SP.map((_, i) => 300 + i * 17);
  const env = (x, z) => ({
    L: S.light(x, z),
    M: S.wet(x, z),
    w: S.f(S.wear, x, z),
    room: S.room(x, z),
    tr: ss(0.8, 0.1, S.f(S.dTrunk, x, z)),
    m: S.f(S.mask, x, z),
  });
  const fit = (s, e, x, z) => {
    const T = SP[s];
    let f = adapt(e.L, T.L) * adapt(e.M, T.M) * (1 - e.w * (1 - T.wear) * 0.9);
    if (T.trunk) f = Math.max(f, T.trunk * e.tr);
    f *= mix(0.4, 1.5, fbm(x * 0.7, z * 0.7, soil[s]));
    if (T.H > e.room) f *= clamp(e.room / T.H, 0.2, 1);
    if (T.shy) f *= 1 - 0.8 * ss(0.12, 0.2, S.imp(x, z));
    return clamp(f * 1.25);
  };
  const ok = (x, z) => {
    const k = S.cell(x, z);
    return k >= 0 && S.mask[k] > 0.35;
  };
  let plants = [];
  const dead = [];
  const make = (s, x, z, size, par) => {
    const e = env(x, z),
      T = SP[s],
      cap = r.u(0.75, 1.25);
    return {
      s,
      x,
      z,
      e,
      f: fit(s, e, x, z) * r.u(0.8, 1.15),
      size,
      cap,
      en: 0.7,
      age: 0,
      dir: par ? par.dir + r.g(0.6) : r() * TAU,
      clone: par ? par.clone : r(),
      shade: 0,
      crowd: 0,
      alive: true,
    };
  };
  const choose = (x, z) => {
    const e = env(x, z);
    let tot = 0;
    const w = SP.map((T, s) => {
      const v = fit(s, e, x, z) ** 3 * T.share * (T.layer === 2 ? 4 : 1);
      tot += v;
      return v;
    });
    let u = r() * tot;
    for (let s = 0; s < NS; s++) if ((u -= w[s]) <= 0) return s;
    return 1;
  };
  const guide = [],
    cand = [];
  for (let i = 0; i < 4000; i++) {
    const [x, z] = spot(),
      w = S.imp(x, z);
    if (w > 0.16 && S.f(S.dPave, x, z) < 1.0) cand.push([w + r() * 0.05, x, z]);
  }
  cand.sort((p, q) => q[0] - p[0]);
  const pool = (o.guide || ['pilea', 'sela', 'creep', 'fern', 'pilea', 'sela', 'creep'])
    .map((id) => SP.findIndex((t) => t.id === id))
    .filter((i) => i >= 0);
  let gi = 0;
  for (const [, x, z] of cand) {
    if (guide.some((g) => Math.hypot(g.x - x, g.z - z) < 0.9)) continue;
    const e = env(x, z);
    let s = -1,
      bs = -1;
    for (let t = 0; t < pool.length; t++) {
      const c = pool[(gi + t) % pool.length];
      if (guide.some((g) => g.s === c && Math.hypot(g.x - x, g.z - z) < 2.2)) continue;
      const v = fit(c, e, x, z) + 0.3 - t * 0.08;
      if (v > bs) {
        bs = v;
        s = c;
      }
    }
    if (s < 0) continue;
    gi++;
    guide.push({ x, z, s });
    const p = make(s, x, z, 0.8);
    p.f = Math.max(p.f, 0.8);
    p.keep = 1;
    plants.push(p);
    for (let j = 0; j < 3; j++) {
      const a = j * 2.1 + r(),
        qx = x + Math.cos(a) * 0.25,
        qz = z + Math.sin(a) * 0.25;
      if (ok(qx, qz)) {
        const c = make(s, qx, qz, 0.6, p);
        c.f = Math.max(c.f, 0.7);
        plants.push(c);
      }
    }
  }
  for (let i = 0; i < area * 1.3; i++) {
    const [x, z] = spot();
    if (guide.some((g) => Math.hypot(g.x - x, g.z - z) < 0.6)) continue;
    plants.push(make(choose(x, z), x, z, r.u(0.3, 0.8)));
  }
  const G = 0.7,
    gx = Math.ceil((S.nx * S.c) / G) + 1,
    gz = Math.ceil((S.nz * S.c) / G) + 1;
  const rad = (p) => SP[p.s].R * p.cap * (0.35 + 0.65 * p.size);
  const hgt = (p) => Math.min(p.e.room, SP[p.s].H * p.cap * (0.55 + 0.45 * p.size));
  const gain = new Float32Array(NS).fill(1);
  const key = (x, z) => (((z - S.z0) / G) | 0) * gx + (((x - S.x0) / G) | 0);
  const ins = (bins, p) => {
    const k = (p.k = key(p.x, p.z));
    let b = bins.get(k);
    if (!b) bins.set(k, (b = []));
    b.push(p);
  };
  const free = (bins, x, z, layer, gap) => {
    const k = key(x, z);
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        const B = bins.get(k + a + b * gx);
        if (B)
          for (const q of B)
            if (
              SP[q.s].layer === layer &&
              (q.x - x) ** 2 + (q.z - z) ** 2 < (layer === 2 ? 0.35 : q.r * 0.6 + gap) ** 2
            )
              return false;
      }
    return true;
  };
  for (let it = 0; it < steps; it++) {
    const bins = new Map();
    for (const p of plants) {
      p.r = rad(p);
      p.h = hgt(p);
      p.ab = p.f * (0.3 + 0.7 * p.size) * (0.6 + p.h * 2);
      ins(bins, p);
    }
    const cover = new Float32Array(NS);
    let tot = 0;
    for (const p of plants) {
      cover[p.s] += p.r * p.r;
      tot += p.r * p.r;
    }
    for (let s = 0; s < NS; s++)
      gain[s] = clamp(gain[s] * clamp(Math.sqrt(SP[s].share / Math.max(0.01, cover[s] / tot)), 0.8, 1.25), 0.4, 2.5);
    const born = [];
    for (const p of plants) {
      const T = SP[p.s];
      let crowd = 0,
        shade = 0,
        dom = 0;
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const B = bins.get(p.k + a + b * gx);
          if (!B) continue;
          for (const q of B) {
            if (q === p || !q.ab) continue;
            const dx = q.x - p.x,
              dz = q.z - p.z,
              R = p.r + q.r,
              d2 = dx * dx + dz * dz;
            if (d2 >= R * R) continue;
            const ov = 1 - Math.sqrt(d2) / R,
              U = SP[q.s];
            if (U.layer === T.layer) {
              crowd += ov * (q.s === p.s ? 0.7 : 1.2);
              if (q.ab * gain[q.s] > p.ab * gain[p.s]) dom = Math.max(dom, ov);
            } else if (U.layer > T.layer && q.h > p.h) shade += ov * (U.layer === 2 ? 0.3 : 1);
          }
        }
      p.crowd = crowd;
      p.shade = shade;
      const f =
        (T.layer === 2 ? 0.5 : clamp(p.f * gain[p.s])) *
        Math.exp(-1.2 * shade * (1.1 - T.tol)) *
        Math.exp(-1.0 * Math.max(0, crowd - 0.4));
      p.en = clamp(p.en + (f - 0.2) * 0.8);
      if (!p.keep && (p.en < 0.05 || (dom > 0.3 && r() < (1.15 - T.tol) * 0.9 * dom) || (p.age > 30 && r() < 0.05))) {
        p.alive = false;
        if (it > steps - 8 && p.size > 0.5) dead.push(p);
        continue;
      }
      p.size = Math.min(1, p.size + T.g * (0.3 + f) * (1.15 - p.size) * 1.4 * (1 - 0.5 * p.e.w * (1 - T.wear)));
      p.age++;
      if (p.size > 0.45 && r() < T.kids * clamp(f * 1.6) * gain[p.s]) {
        const a = T.run ? p.dir + r.g(0.5) : r() * TAU,
          d = T.disp * (0.6 - 0.6 * Math.log(1 - r() * 0.95));
        const x = p.x + Math.cos(a) * d,
          z = p.z + Math.sin(a) * d;
        if (ok(x, z) && free(bins, x, z, T.layer, T.R * 0.45)) {
          const c = make(p.s, x, z, 0.15, p);
          c.dir = a;
          if (p.f > c.f + 0.2) c.f = mix(c.f, p.f, 0.6);
          if (r() < (T.layer === 2 ? 0.5 : c.f * 1.5) * gain[p.s]) {
            born.push(c);
            c.r = rad(c);
            c.h = hgt(c);
            c.ab = 0;
            ins(bins, c);
          }
        }
      }
    }
    plants = plants.filter((p) => p.alive).concat(born);
    if (it < 6)
      for (let i = 0; i < area * 0.6; i++) {
        const [x, z] = spot();
        const k = (((z - S.z0) / G) | 0) * gx + (((x - S.x0) / G) | 0);
        let busy = false;
        for (let b = -1; b <= 1 && !busy; b++)
          for (let a = -1; a <= 1 && !busy; a++) {
            const B = bins.get(k + a + b * gx);
            if (B)
              for (const q of B)
                if ((q.x - x) ** 2 + (q.z - z) ** 2 < (q.r + 0.08) ** 2) {
                  busy = true;
                  break;
                }
          }
        if (!busy) {
          const p = make(choose(x, z), x, z, r.u(0.3, 0.6));
          p.r = rad(p);
          plants.push(p);
          ins(bins, p);
        }
      }
  }
  {
    const bins = new Map();
    const put = (p) => {
      p.r = rad(p);
      p.h = hgt(p);
      ins(bins, p);
    };
    plants.forEach(put);
    for (let i = 0; i < area * 25; i++) {
      const [x, z] = spot(),
        k = key(x, z);
      let best = 9,
        nb = null;
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const B = bins.get(k + a + b * gx);
          if (B)
            for (const q of B) {
              if (SP[q.s].layer === 2) continue;
              const d = Math.hypot(q.x - x, q.z - z) - q.r;
              if (d < best) {
                best = d;
                nb = q;
              }
            }
        }
      if (best < 0.07) continue;
      const p = nb && r() < 0.85 ? make(nb.s, x, z, r.u(0.5, 0.8), nb) : make(choose(x, z), x, z, r.u(0.5, 0.8));
      p.age = 6;
      plants.push(p);
      put(p);
    }
  }
  for (const p of plants) {
    p.r = rad(p);
    p.h = hgt(p);
    p.vig = clamp(0.35 + 0.65 * p.f) * (1 - 0.4 * p.e.w * (1 - SP[p.s].wear));
  }
  return { plants, dead, SP, guide };
}
