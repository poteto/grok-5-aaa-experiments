import * as F from './plants-field.js';
import { ceiling, siteClear } from './plants-dress.js';
import { SPECIES, crownR, costOf } from './plants-cat.js';
import { makeRng, clamp, mix, ss, noise, norm } from './plants-flora.js';

export let lastStats = null;
const hyp = Math.hypot,
  cos = Math.cos,
  sin = Math.sin;

const HABITS = [
  { k: 'thelypteris', k2: 'athyrium', s: 0.15, hs: 1.3, wide: 1.0, tone: 1, w: 1.3 },
  { k: 'davallia', k2: 'athyrium', s: 0.15, hs: 0.85, wide: 1.15, tone: -0.6, w: 1.2 },
  { k: 'maiden', k2: 'maiden', s: 0, hs: 0.85, wide: 1.15, tone: 0.4, w: 1.5 },
  { k: 'athyrium', k2: 'davallia', s: 0.2, hs: 1.12, wide: 1.05, tone: -0.2, w: 0.9 },
  { k: 'calathea', k2: 'athyrium', s: 0.3, hs: 1.1, wide: 1.0, tone: 0.7, w: 0.8, leaf: 1 },
  { k: 'dryopteris', k2: 'davallia', s: 0.3, hs: 1.05, wide: 1.1, tone: -1, w: 0.5 },
];
const BINS = { fern: 3, calathea: 2, maiden: 1, cover: 1, begonia: 1, nest: 1 },
  STAMP_AT = 2.2;
const spOf = (k) => (k === 'maiden' || k === 'calathea' ? k : 'fern');
const lacy = (p) => p.species === 'fern' || p.species === 'maiden';

function cost(p) {
  const nb = BINS[p.species];
  if (!nb || (p.near ?? 99) <= STAMP_AT) return p.cap ?? costOf(p.species, p.h, p.q ?? 0.5);
  const [a, b] = SPECIES[p.species].h,
    i = clamp((((p.h - a) / (b - a)) * nb) | 0, 0, nb - 1);
  return costOf(p.species, mix(a, b, (i + 0.5) / nb), 0.5) * (p.taxon === 'osmundastrum' ? 0.95 : 0.88);
}

export function bed(plants, env, o = {}, sites = []) {
  const t0 = performance.now(),
    S0 = o.seed ?? 417,
    R = makeRng(S0),
    budget = o.extra ?? -25000,
    HB = o.habits || HABITS;
  const nz = (x, z, f, k) => clamp((noise(x * f, z * f, S0 + k) - 0.5) * 1.7 + 0.5);
  sites = (sites && sites.length ? sites : env.sites || []).filter((s) => s.center);
  const { ceil, near } = ceiling(env, {}),
    clears = sites.flatMap(siteClear);
  const clearD = (x, y, z) => {
    let d = 99;
    for (const c of clears) d = Math.min(d, c(x, y, z));
    return d;
  };
  const wk = (env.views || [])
      .filter((v) => v.wide)
      .map((v) => v.tanv)
      .sort((a, b) => a - b),
    lens = wk.length ? clamp(wk[wk.length >> 1] / 0.337, 0.7, 1.8) : 1;
  const vd = (x, y, z) => {
    const v = F.viewD(x, y, z);
    return v < 99 ? v / lens : 99;
  };
  const cls = (p) => SPECIES[p.species]?.cls ?? 9;
  const fixed = (p) => p.hero || p.comp || p.lit || p.bk || p.back || p.pot || p.host;
  const staged = (x, z, loose) =>
    sites.some((s) => {
      if (s.kind === 'hang') return false;
      const c = s.center,
        dx = x - c[0],
        dz = z - c[2];
      if (hyp(dx, dz) < (s.radius || 0.6) + (loose ? 0.1 : 0.5)) return true;
      if (!s.eye || s.kind === 'float' || s.kind === 'fall' || (loose && s.kind === 'perch')) return false;
      const ex = c[0] - s.eye[0],
        ez = c[2] - s.eye[2],
        l = hyp(ex, ez) || 1,
        t = (dx * ex + dz * ez) / l,
        u = Math.abs(dz * ex - dx * ez) / l;
      return t > -l && t < (s.kind === 'perch' ? 1.2 : s.kind === 'drip' ? 3.6 : 6) && u < (t > 0 ? 1 + t * 0.35 : 0.6);
    });
  const lowViews = (env.views || []).filter(
    (v) =>
      v.wide &&
      v.a[1] - (env.water ?? 0) < 1.3 &&
      env.pool(v.t[0], v.t[2]) < 0.6 &&
      hyp(v.t[0] - v.a[0], v.t[2] - v.a[2]) < 6,
  );
  const bank = (x, z) =>
    lowViews.length > 0 &&
    env.pool(x, z) < 3.2 &&
    lowViews.some((v) => F.viewD(x, 0.6, z, env.views.indexOf(v), 1.3) / lens < 12 || hyp(x - v.t[0], z - v.t[2]) < 4);
  const H = new Map(),
    hk = (i, j) => i * 4096 + j;
  const put = (p) => {
    const k = hk(Math.floor(p.x), Math.floor(p.z));
    let a = H.get(k);
    if (!a) H.set(k, (a = []));
    a.push(p);
    return p;
  };
  const drop = (p) => {
    const a = H.get(hk(Math.floor(p.x), Math.floor(p.z)));
    a.splice(a.indexOf(p), 1);
  };
  const around = (x, z, r, f) => {
    for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++)
      for (let j = Math.floor(z - r); j <= Math.floor(z + r); j++) {
        const a = H.get(hk(i, j));
        if (a)
          for (const p of a) {
            const d = hyp(p.x - x, p.z - z);
            if (d < r) f(p, d);
          }
      }
  };
  const reach = (p) => Math.min(p.r ?? crownR(p.species, p.h), 0.95) * (lacy(p) ? 0.72 : p.h > 1.3 ? 0.35 : 0.55);
  const gapAt = (x, z, skip) => {
    let g = 2;
    around(x, z, 1.8, (p, d) => {
      if (p !== skip) g = Math.min(g, d - reach(p));
    });
    return g;
  };
  const trunks = plants.filter((p) => cls(p) === 0 || (cls(p) === 1 && p.h > 2.2 && p.species !== 'shrub'));
  const onTrunk = (x, z) =>
    trunks.some(
      (t) =>
        Math.abs(t.x - x) < 1 &&
        Math.abs(t.z - z) < 1 &&
        hyp(t.x - x, t.z - z) < (t.species === 'fig' ? 0.9 : cls(t) === 0 ? 0.5 : 0.22),
    );
  const room = (x, y, z, lim = 1.1) => {
    let h = Math.min(lim, Math.max(0.26, ceil(x, z) - y + 0.12) + 0.16 * nz(x, z, 0.8, 1));
    const pd = env.path(x, z),
      wd = env.pool(x, z);
    h = Math.min(h, 0.4 + 0.55 * Math.max(0, pd) + 0.15 * nz(x, z, 0.6, 2));
    if (pd + wd < 1.7) h = Math.min(h, 0.36);
    else if (wd < 1) h = Math.min(h, 0.32 + 0.5 * (wd - 0.3));
    h = Math.min(h, (env.cam(x, y + 0.1, z) - 0.75) * 0.75);
    for (let g = 0; g < 9 && h > 0.18; g++) {
      if (F.freeD(x, y + h, z, 64) > -0.03 && clearD(x, y + h, z) > 0.1) return h;
      h *= 0.82;
    }
    return 0;
  };
  const RING = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [cos(i * 0.785) * 0.8, sin(i * 0.785) * 0.8]);
  const fits = (x, y, z, h, r) =>
    !clears.length ||
    clearD(x, y + h * 0.5, z) > r + h + 0.3 ||
    (clearD(x, y + 0.2, z) > 0.05 &&
      [0.3, 0.55, 0.8, 1].every(
        (k) => clearD(x, y + h * k, z) > 0.08 && RING.every(([a, b]) => clearD(x + a * r, y + h * k, z + b * r) > 0.03),
      ));
  const seen = (x, y, z) => {
    const v = vd(x, y + 0.4, z);
    return Math.max(v < 99 ? 1.3 - ss(3, 14, v) : 0.2, 1.1 - 0.9 * ss(0.5, 5, F.spaceD(x, y + 0.4, z)));
  };
  const grad = (f, x, z) => {
    const a = f(x - 0.25, z) - f(x + 0.25, z),
      b = f(x, z - 0.25) - f(x, z + 0.25),
      l = hyp(a, b) || 1;
    return [a / l, b / l];
  };
  const gather = (o.gather ?? 1) > 0,
    close = (p) => vd(p.x, (p.y ?? 0) + 0.5, p.z) < (o.away ?? 5) || F.spaceD(p.x, (p.y ?? 0) + 0.5, p.z) < 1.8;
  const out = [],
    low = [],
    mats = [];
  let spent = 0;
  for (const p of plants) {
    const c = cls(p);
    if (p.species === 'cover' && !fixed(p)) {
      mats.push(p);
      spent -= cost(p);
      continue;
    }
    if (c >= 1 && c <= 3 && p.h < 2.2 && p.species !== 'cover') {
      if (
        (lacy(p) || (p.species === 'nest' && o.nest !== 0) || (p.species === 'calathea' && gather && !close(p))) &&
        !fixed(p) &&
        !staged(p.x, p.z) &&
        !bank(p.x, p.z)
      ) {
        spent -= cost(p);
        low.push({ ...p, y: p.y ?? env.ground(p.x, p.z), r: p.r ?? crownR(p.species, p.h) });
        continue;
      }
      put(p);
    }
    out.push(p);
  }
  const freed = -spent;
  const [x0, z0, x1, z1] = env.bounds,
    cells = [],
    st = 0.3;
  for (let gz = z0; gz < z1; gz += st)
    for (let gx = x0; gx < x1; gx += st) {
      const x = gx + R() * st,
        z = gz + R() * st;
      if (!env.plantable(x, z, 0.04) || onTrunk(x, z)) continue;
      const y = env.ground(x, z);
      cells.push({ x, y, z, pd: env.path(x, z), w: seen(x, y, z), u: R() });
    }
  const area = cells.length * st * st;
  const size = o.size ?? 11,
    D0 = Math.sqrt(size),
    masses = [],
    lobes = [],
    same = (a, b) => a.z < (env.L?.z0 ?? -9) - 0.25 === b.z < (env.L?.z0 ?? -9) - 0.25;
  const cross = (x, z, l) => {
    for (const t of [0.3, 0.5, 0.7]) {
      const a = mix(x, l.x, t),
        b = mix(z, l.z, t);
      if (env.path(a, b) < -0.05 || env.pool(a, b) < 0) return true;
    }
    return false;
  };
  for (const c of cells
    .map((c) => [c.u + (c.pd > 0.6 && c.pd < 2.4 ? 0.6 : 0) + 0.3 * c.w, c])
    .sort((a, b) => b[0] - a[0])
    .map((a) => a[1])) {
    const nb = masses.filter((m) => same(m, c) && hyp(m.x - c.x, m.z - c.z) < D0 * 1.9);
    if (
      nb.some(
        (m) =>
          hyp(m.x - c.x, m.z - c.z) < (m.gap + D0) * 0.5 && (hyp(m.x - c.x, m.z - c.z) < 1.5 || !cross(c.x, c.z, m)),
      )
    )
      continue;
    const lim = room(c.x, c.y, c.z),
      mo = env.moist(c.x, c.z);
    let tot = 0;
    const w = HB.map((h) => {
      let v = h.leaf ? 0 : h.w;
      for (const m of nb) v *= m.h === h ? 0.03 : 0.6 + Math.abs(m.h.tone - h.tone) * 0.5;
      if (h.k === 'maiden') v *= (lim < 0.6 ? 2 : 0.8) * (0.6 + mo);
      if (h.hs > 1.15 && lim < 0.6) v *= 0.3;
      if (h.k === 'dryopteris' && c.w > 1) v *= 0.4;
      return (tot += v);
    });
    const u = R() * tot,
      m = {
        i: masses.length,
        x: c.x,
        z: c.z,
        h: HB[
          Math.max(
            0,
            w.findIndex((v) => u <= v),
          )
        ],
        gap: D0 * R.range(0.8, 1.3),
      };
    masses.push(m);
    let a = R() * 6.28;
    const turn = R.range(-0.7, 0.7);
    let x = c.x,
      z = c.z;
    lobes.push({ m, x, z, s: R.range(1.1, 1.5), top: 1 });
    for (let i = 1, n = 2 + Math.floor(R() * 3); i < n; i++) {
      a += turn + R.range(-0.4, 0.4);
      let ok = false;
      for (let t = 0; t < 8 && !ok; t++) {
        const q = { x: x + cos(a) * D0 * 0.4, z: z + sin(a) * D0 * 0.4 };
        if (env.plantable(q.x, q.z, 0) && !cross(x, z, q)) {
          x = q.x;
          z = q.z;
          ok = true;
        } else a += 0.9;
      }
      if (!ok) break;
      lobes.push({ m, x, z, s: R.range(0.8, 1.15) - i * 0.1, top: 1 - i * R.range(0.2, 0.32) });
    }
  }
  const massAt = (x, z) => {
    const wx = x + (nz(x, z, 0.7, 3) - 0.5) * 0.9,
      wz = z + (nz(x, z, 0.7, 4) - 0.5) * 0.9;
    const best = new Map();
    let A = null,
      da = 1e9;
    for (const l of lobes) {
      let e = hyp(wx - l.x, wz - l.z) / l.s + (same(l.m, { z }) ? 0 : 4);
      const b = best.get(l.m);
      if (b && e >= b.e) continue;
      if (e < 4 && cross(x, z, l)) e += 2.5;
      if (!b || e < b.e) best.set(l.m, { l, e });
    }
    let B = null,
      db = 1e9;
    for (const { l, e } of best.values()) {
      if (e < da) {
        B = A;
        db = da;
        A = l;
        da = e;
      } else if (e < db) {
        B = l;
        db = e;
      }
    }
    return A ? { m: A.m, l: A, n: (B || A).m, edge: db - da, up: clamp(A.top * (1.05 - 0.35 * da)) } : null;
  };
  const LH = HB.find((h) => h.leaf);
  if (LH && gather) {
    const cnt = new Map();
    let n = 0;
    for (const p of low) {
      const g = massAt(p.x, p.z);
      if (!g || close(p)) continue;
      const c = cnt.get(g.m) || { a: 0, b: 0, g };
      cnt.set(g.m, c);
      if (p.species === 'calathea') {
        c.a++;
        n++;
      } else if (p.h > 0.45) c.b++;
    }
    n *= o.gather ?? 1;
    for (const [m, c] of [...cnt].sort((a, b) => b[1].a + 0.2 * b[1].b - a[1].a - 0.2 * a[1].b)) {
      if (n < 3) break;
      if (!masses.some((q) => q.h === LH && hyp(q.x - m.x, q.z - m.z) < D0 * 2.2)) {
        m.h = LH;
        n -= (c.a + c.b) * (1 - LH.s);
      }
    }
  }
  const kindFor = (g, h) => {
    let m = g.m;
    if (R() < 0.5 * (1 - ss(0, o.blend ?? 0.35, g.edge))) m = g.n;
    const k = R() < m.h.s ? m.h.k2 : m.h.k;
    return k === 'maiden' && h > 0.95 ? 'davallia' : k === 'calathea' && h < 0.36 ? 'athyrium' : k;
  };
  const setKind = (p, k) => {
    p.species = spOf(k);
    delete p.form;
    if (p.species === 'fern') p.taxon = k;
    else delete p.taxon;
    if (p.species === 'calathea') p.form = o.form ?? 1;
  };
  const jitter = (s) => (((s * 2654435761) >>> 8) % 1000) / 1000;
  const seedFor = (s, t) => {
    const want = 0.5 + 0.45 * t;
    for (let i = 0; i < 40; i++) if (Math.abs(jitter(s + i * 7) - want) < 0.12) return s + i * 7;
    return s;
  };
  const tint = (p, t) => {
    const k = o.tone ?? 1;
    p.I = clamp(mix(p.I ?? 0.5, 0.55 + 0.35 * t, 0.8 * k) + R.range(-0.06, 0.06));
    p.moist = clamp(mix(p.moist ?? 0.65, 0.65 - 0.25 * t, 0.8 * k));
    if (k > 0) p.seed = seedFor(Math.floor(p.seed), t);
  };
  for (const p of low) put(p);
  const kept = [];
  let pulled = 0,
    moved = 0,
    leaves = 0,
    leafMax = low.filter((p) => p.species === 'calathea' && massAt(p.x, p.z)?.m.h !== LH).length;
  for (const p of low.sort((a, b) => b.h - a.h)) {
    const { x, z, y } = p,
      g = massAt(x, z),
      pd = env.path(x, z);
    if (!g) {
      spent += cost(p);
      kept.push(p);
      continue;
    }
    if (pd > 0.4 && kept.length && gapAt(x, z, p) < -(o.bury ?? 0.3) - 0.1 * seen(x, y, z)) {
      drop(p);
      pulled++;
      continue;
    }
    const sp0 = p.species,
      h0 = p.h,
      r0 = p.r,
      hb = g.m.h,
      [gx, gz] = grad(env.path, x, z);
    let h = h0 * mix(1, hb.hs * mix(0.75, 1.25, g.up), o.swell ?? 0.85) * R.range(0.92, 1.1);
    let k = kindFor(g, h);
    if (k === 'calathea' && (close(p) || pd < 0.4)) k = 'athyrium';
    if (k === 'calathea' && sp0 !== 'calathea') {
      if (leaves < leafMax * 0.8) leaves++;
      else k = 'athyrium';
    }
    const sp = spOf(k);
    const stamped = (p.near ?? 99) > STAMP_AT;
    let boost = 1;
    h = Math.min(h, Math.max(h0, stamped ? room(x, y, z) : 0));
    if (stamped && sp === 'fern' && h >= 0.883) {
      if (h <= (o.big ?? 1.15) || g.up < 0.8) {
        h = R.range(0.82, 0.88);
        boost = 1.1;
      }
    }
    setKind(p, k);
    h = clamp(
      h,
      sp === 'maiden' ? 0.22 : sp === 'calathea' ? 0.32 : 0.25,
      sp === 'fern' ? 1.2 : sp === 'calathea' ? 1 : 0.72,
    );
    const r = Math.min(
      1.15,
      crownR(sp, h) *
        clamp(sp0 !== sp || !lacy({ species: sp0 }) ? 1.1 : r0 / crownR(sp0, h0), 1.0, 1.25) *
        hb.wide *
        boost *
        (stamped ? 1 : 0.95),
    );
    if ((h > h0 || r > r0) && !fits(x, y, z, h, r)) {
      h = Math.min(h, h0);
      p.r = Math.min(r, r0);
    } else p.r = r;
    p.cap = ((p.cap ?? costOf(sp0, h0, p.q ?? 0.5)) * costOf(sp, h, p.q ?? 0.5)) / costOf(sp0, h0, p.q ?? 0.5);
    p.h = h;
    const ox = x - g.l.x,
      oz = z - g.l.z,
      ol = hyp(ox, oz) || 1,
      e = ss(0.8, 0.2, pd),
      m = p.r * R.range(0.12, 0.3);
    const fx = mix(ox / ol, gx, e),
      fz = mix(oz / ol, gz, e);
    p.off = [fx * m, fz * m];
    p.care = Math.max(p.care ?? 0.6, 0.65);
    p.stress = Math.min(p.stress ?? 0.1, 0.2);
    tint(p, hb.tone);
    moved++;
    spent += cost(p);
    kept.push(p);
  }
  let seed = 1300000;
  const add = [];
  const grow = (x, y, z, h) => {
    const g = massAt(x, z);
    if (!g) return null;
    let k = kindFor(g, h);
    if (k === 'calathea') k = 'athyrium';
    if (bank(x, z)) {
      let b = null,
        bd = 3;
      around(x, z, 3, (q, d) => {
        if (lacy(q) && !q.comp && d < bd) {
          bd = d;
          b = q;
        }
      });
      k = b && b.species === 'maiden' ? 'maiden' : b?.taxon === 'osmundastrum' || !b?.taxon ? 'athyrium' : b.taxon;
    }
    const sp = spOf(k);
    h = clamp(h, sp === 'fern' ? 0.3 : 0.24, sp === 'fern' ? 0.87 : 0.62);
    const r = crownR(sp, h) * R.range(1.12, 1.25) * g.m.h.wide;
    if (!fits(x, y, z, h, r)) return null;
    const v = Math.min(F.viewD(x, y + h * 0.6, z, -1, 1.25), near(x, y + h * 0.6, z)),
      nr = Math.min(v, F.spaceD(x, y + h * 0.6, z) + 1.5),
      q = nr <= STAMP_AT ? 0.6 : 0.4,
      l = env.lean ? env.lean(x, z) : [0, 1, 0],
      a = R() * 6.28;
    const [gx, gz] = env.path(x, z) < 0.5 ? grad(env.path, x, z) : [cos(a), sin(a)];
    const p = {
      species: sp,
      x,
      y,
      z,
      h,
      r,
      seed: (seed += 613),
      q,
      cap: Math.max(1700, costOf(sp, h, q) * 1.2),
      I: 0.55,
      L: norm([l[0] * 0.6, 1, l[2] * 0.6]),
      moist: 0.65,
      age: R.range(0.65, 0.95),
      care: 0.75,
      stress: 0.08,
      off: [gx * r * 0.2, gz * r * 0.2],
      hero: false,
      near: nr,
      opt: 64,
    };
    setKind(p, k);
    tint(p, g.m.h.tone);
    return p;
  };
  const fill = cells.filter((c) => !staged(c.x, c.z, true));
  for (const m of mats)
    if (env.plantable(m.x, m.z, 0.04) && !onTrunk(m.x, m.z) && !staged(m.x, m.z, true)) {
      const y = env.ground(m.x, m.z);
      fill.push({ x: m.x, y, z: m.z, pd: env.path(m.x, m.z), w: seen(m.x, y, m.z) + 0.15, u: R() });
    }
  for (const thr of [0.25, 0.08, -0.04, o.deep ?? -0.12]) {
    for (const c of fill) c.g = gapAt(c.x, c.z);
    for (const c of fill.filter((c) => c.g > thr).sort((a, b) => b.w + b.g + b.u * 0.2 - (a.w + a.g + a.u * 0.2))) {
      if (spent > budget - 1200) break;
      if ((thr < 0 && c.w < (thr < -0.1 ? 0.7 : 0.4)) || gapAt(c.x, c.z) <= thr) continue;
      const g = massAt(c.x, c.z);
      if (!g) continue;
      let over = 9;
      around(c.x, c.z, 1, (q, d) => {
        if (lacy(q) && d < q.r * 0.8) over = Math.min(over, q.h * 0.9);
      });
      const want = Math.min(over, (0.38 + 0.4 * g.up) * g.m.h.hs * R.range(0.85, 1.1)),
        h = Math.min(room(c.x, c.y, c.z, bank(c.x, c.z) ? 0.45 : 0.87), want);
      if (h < 0.24) continue;
      const p = grow(c.x, c.y, c.z, h);
      if (!p) continue;
      const ct = cost(p);
      if (spent + ct > budget) continue;
      spent += ct;
      add.push(put(p));
    }
  }
  if (spent > budget + 20000)
    for (const p of kept
      .map((p) => [seen(p.x, p.y, p.z) * 0.5 + gapAt(p.x, p.z, p), p])
      .sort((a, b) => a[0] - b[0])
      .map((a) => a[1])) {
      if (spent <= budget) break;
      drop(p);
      p.gone = 1;
      spent -= cost(p);
      pulled++;
    }
  const Q = makeRng(S0 + 77),
    mine = kept.filter((p) => !p.gone).concat(add),
    raised = [];
  const M = new Map();
  for (const p of mine) M.set(p, massAt(p.x, p.z));
  let more = 0;
  const edit = (p, f) => {
    const c0 = cost(p);
    f(p);
    more += cost(p) - c0;
  };
  const kill = (p) => {
    more -= cost(p);
    drop(p);
    p.gone = 1;
  };
  const move = (p, x, z) => {
    drop(p);
    p.x = x;
    p.z = z;
    p.y = env.ground(x, z);
    put(p);
  };
  const fitD = (x, z) => F.keepD(x, 0.5, z);
  const furniture = (x, z) => {
    const d = fitD(x, z);
    if (d > 1.5) return false;
    const [gx, gz] = grad(fitD, x, z),
      cx = x + gx * (d + 0.12),
      cz = z + gz * (d + 0.12);
    return (
      fitD(cx, cz) < 0 &&
      ((fitD(cx - gz * 0.08, cz + gx * 0.08) < 0 && fitD(cx + gz * 0.08, cz - gx * 0.08) < 0) ||
        fitD(cx + gx * 0.25, cz + gz * 0.25) < 0)
    );
  };
  const fg = (x, y, z) => Math.min(vd(x, y + 0.4, z), F.spaceD(x, y + 0.4, z) + 1);
  if (o.fine !== 0)
    for (const p of mine)
      if (p.species === 'fern' && p.taxon === 'dryopteris' && (fg(p.x, p.y, p.z) < 6 || p.h > 0.75)) {
        const g = M.get(p);
        p.taxon = (g && g.m.i % 3 === 0) !== Q() < 0.2 ? 'athyrium' : 'davallia';
      }
  let shifted = 0,
    trimmed = 0;
  const hems = [];
  const settleIn = (p, own) => {
    let { x, z } = p;
    const y = p.y ?? env.ground(x, z),
      fgk = ss(7, 2.5, fg(x, y, z)),
      lip = (0.15 + 0.18 * nz(x, z, 0.9, 7)) * (1 - 0.3 * fgk);
    const pd0 = env.path(x, z),
      kd0 = furniture(x, z) ? fitD(x, z) : 9;
    if (pd0 > 1.4 && kd0 > 1.4) return p;
    const q = own ? p : { ...p, y, r: p.r ?? crownR(p.species, p.h) };
    const wantP = Math.max(0.13, Math.min(0.45, q.r * 0.85 - lip)),
      wantK = Math.max(0.25, Math.min(0.55, q.r * 0.8));
    let was = null;
    const step = (f, want) => {
      for (let i = 0; i < 4; i++) {
        const d = f(x, z);
        if (d >= want - 0.01) break;
        const [gx, gz] = grad(f, x, z),
          s = Math.min(0.2, want - d),
          nx = x - gx * s,
          nz_ = z - gz * s;
        if (
          hyp(nx - p.x, nz_ - p.z) > 0.45 ||
          f(nx, nz_) <= d ||
          !env.plantable(nx, nz_, 0.08) ||
          (onTrunk(nx, nz_) && !onTrunk(x, z)) ||
          !fits(nx, env.ground(nx, nz_), nz_, q.h, q.r)
        )
          break;
        x = nx;
        z = nz_;
      }
    };
    if (kd0 < wantK) step(fitD, wantK);
    if (pd0 < wantP) step(env.path, wantP);
    if (x !== p.x || z !== p.z) {
      shifted++;
      was = [p.x, p.z];
      if (own) move(q, x, z);
      else {
        q.x = x;
        q.z = z;
        q.y = env.ground(x, z);
      }
    }
    const pd = env.path(x, z),
      kd = kd0 < 9 ? fitD(x, z) : 9;
    const rMax = Math.max(0.25, Math.min(pd < 1.4 ? (pd + lip) / 0.8 : 9, kd < 1.4 ? kd / 0.95 + 0.05 : 9));
    const apply = () => {
      if (q.r > rMax) {
        trimmed++;
        const st = (q.near ?? 99) > STAMP_AT;
        if (rMax < q.h * (st ? 0.765 : 0.85)) {
          const h = Math.max(q.species === 'fern' ? 0.25 : 0.22, rMax / (st ? 0.8 : 0.85));
          if (h < q.h) q.h = h;
        }
        q.r = Math.max(rMax, q.h * (st ? 0.78 : 0.8));
      }
      if (lacy(q) && kd < q.r + 0.15) {
        const [gx, gz] = grad(fitD, x, z),
          m = q.r * 0.3;
        q.off = [-gx * m, -gz * m];
      }
      if (lacy(q) && kd < q.r + 0.3 && (q.near ?? 99) > STAMP_AT) {
        q.cap = Math.max(1500, cost(q));
        q.near = 2;
        q.q = Math.min(q.q ?? 0.5, 0.6);
      }
    };
    if (was && kd0 >= 9 && hyp(x - was[0], z - was[1]) > 0.15)
      hems.push({ x: mix(was[0], x, 0.3), z: mix(was[1], z, 0.3), k: q.taxon });
    if (own) edit(q, apply);
    else {
      const c0 = cost(q);
      apply();
      more += cost(q) - c0;
    }
    return q;
  };
  if (o.edges !== 0) {
    for (const p of mine) if (lacy(p)) settleIn(p, true);
    for (let i = 0; i < out.length; i++) {
      const p = out[i];
      if (!fixed(p) && lacy(p) && !staged(p.x, p.z) && !bank(p.x, p.z)) out[i] = settleIn(p, false);
    }
    for (const e of hems) {
      const [gx, gz] = grad(env.path, e.x, e.z),
        d = 0.15 - env.path(e.x, e.z),
        x = e.x - gx * d,
        z = e.z - gz * d;
      let busy = false;
      around(x, z, 0.3, (q, d) => {
        if (d < (q.h < 0.45 ? 0.3 : 0.22)) busy = true;
      });
      if (busy || fitD(x, z) < 0.7 || !env.plantable(x, z, 0.08) || staged(x, z, true) || env.cam(x, 0.5, z) < 1.2)
        continue;
      const p = grow(x, env.ground(x, z), z, 0.3);
      if (!p) continue;
      setKind(p, e.k === 'athyrium' ? e.k : 'davallia');
      p.h = 0.34;
      p.r = 0.36;
      p.off = [0, 0];
      p.near = Math.max(p.near, 2.5);
      p.q = 0.4;
      more += cost(p);
      put(p);
      raised.push(p);
    }
  }
  const ARCH = [];
  for (let s = 11; s < 1000; s++) {
    const f = (s * 0.618 + 0.3) % 1;
    if (f > 0.5 && f < 0.9) ARCH.push(s);
  }
  const archSeed = () => ARCH[Math.floor(Q() * ARCH.length)];
  const growHere = (p, cap) => {
    p.near = Math.min(p.near ?? 99, 2);
    p.q = Math.min(p.q ?? 0.5, 0.6);
    p.cap = cap;
    p.opt = 64;
  };
  const lenMax = (p) => mix(0.82, 1.1, ss(2, 7, fg(p.x, p.y, p.z)));
  const arch = (p, k = 1.12) => {
    const h = p.h,
      r = p.r,
      L = Math.min((h * 0.45 + (Math.min(r, h * 1.1) / 0.9) * 0.55) * 1.08, lenMax(p));
    p.seed = archSeed();
    p.I = 0.25 + Q() * 0.15;
    p.stress = 0.1 + Q() * 0.12;
    p.age = 0.85 + Q() * 0.15;
    p.care = 0.7;
    if (p.taxon === 'dryopteris' || !p.taxon || /osmun|blech|nephro/.test(p.taxon)) p.taxon = 'athyrium';
    const size = Math.min(
      L,
      Math.max(0.35, Math.min(Math.max(Math.min(L, 0.55), (env.path(p.x, p.z) + 0.4) / 0.95), fitD(p.x, p.z) + 0.15)) *
        1.0,
    );
    p.h = clamp(size * 1.0, 0.25, 1.2);
    p.r = clamp(p.h * (0.93 + 0.08 * Q()), 0.26, 1.1);
    if (!fits(p.x, p.y, p.z, p.h, p.r)) {
      p.h = Math.min(p.h, h);
      p.r = Math.min(p.r, r);
    }
  };
  let split = 0;
  if (o.arch !== 0) {
    let left = o.archN ?? 40;
    for (const p of mine) {
      if (p.species !== 'fern' || p.gone || bank(p.x, p.z)) continue;
      const L = p.h * 0.45 + (p.r / 0.9) * 0.55;
      if ((p.h < 0.95 && L < 1.08) || fg(p.x, p.y, p.z) > 7) continue;
      const c0 = cost(p),
        a = Q() * 6.28,
        big = L > 1.0;
      split++;
      edit(p, () => {
        p.h = Math.min(p.h, 0.8);
        p.r = p.h;
      });
      if (!big) continue;
      for (let i = 0; i < 6; i++) {
        const x = p.x + cos(a + i) * 0.45,
          z = p.z + sin(a + i) * 0.45;
        if (env.path(x, z) < 0.35 || !env.plantable(x, z, 0.1) || onTrunk(x, z)) continue;
        const y = env.ground(x, z),
          h = Math.min(0.62, room(x, y, z));
        if (h < 0.35) continue;
        const q = grow(x, y, z, h);
        if (!q) continue;
        setKind(q, p.taxon === 'davallia' ? 'athyrium' : 'davallia');
        growHere(q, clamp(c0 * 0.5, 1800, 2600));
        arch(q);
        more += cost(q);
        put(q);
        raised.push(q);
        break;
      }
    }
    const list = mine
      .filter((p) => p.species === 'fern' && !p.gone && !bank(p.x, p.z))
      .map((p) => [fg(p.x, p.y, p.z) - p.h * 6 + Q(), p])
      .sort((a, b) => a[0] - b[0])
      .map((a) => a[1]);
    for (const p of list)
      edit(p, () => {
        const st = (p.near ?? 99) > STAMP_AT;
        if (!st || (left > 0 && p.h > 0.55 && env.path(p.x, p.z) > 0.35)) {
          if (st) {
            left--;
            growHere(p, cost(p));
          } else p.cap = Math.max(Math.min(p.cap ?? 1700, 3600), 1600);
          arch(p);
        } else if (p.h > 0.883) p.h = 0.88;
        else if (env.path(p.x, p.z) + 0.25 > p.h * 0.85 && fitD(p.x, p.z) > p.r) p.r = p.h * 0.9 * 1.2;
      });
  }
  const mids = [];
  const midOf = (p) => {
    const c = cls(p);
    if (c > 2 || p.h < 1.15) return;
    const S_ = SPECIES[p.species],
      stilt = c === 0 || ((p.species === 'kentia' || p.species === 'treefern') && p.h > 2.7) || S_.group === 'broad';
    mids.push({ x: p.x, z: p.z, r: stilt ? 0.3 : Math.min(p.r ?? 0.6, 0.9) * (p.h < 1.5 ? 0.5 : 0.7), t: stilt });
  };
  plants.forEach(midOf);
  const openMid = (x, z) => {
    let g = 4;
    for (const m of mids) if (!m.t) g = Math.min(g, hyp(m.x - x, m.z - z) - m.r);
    return g;
  };
  const headroom = (x, y, z, want) => {
    let h = Math.min(want, ceil(x, z) - y + 0.1);
    for (let i = 0; i < 8 && h > 1.1; i++, h -= 0.18)
      if (F.freeD(x, y + h, z, 64) > 0.2 && F.freeD(x, y + h * 0.7, z, 64) > 0.28 && clearD(x, y + h, z) > 0.8)
        return h;
    return 0;
  };
  const body = (species, x, z, h, cap, r) => {
    const y = env.ground(x, z),
      l = env.lean ? env.lean(x, z) : [0, 1, 0];
    const p = {
      species,
      x,
      y,
      z,
      h,
      r: r ?? crownR(species, h),
      seed: (seed += 977) + 800000,
      q: 0.35,
      cap,
      I: 0.45,
      L: norm([l[0] * 0.5, 1, l[2] * 0.5]),
      moist: 0.7,
      age: Q.range(0.5, 0.8),
      care: 0.85,
      stress: 0.1,
      off: [0, 0],
      hero: false,
      layer: 'under',
      near: 3,
      opt: 64,
    };
    raised.push(p);
    mids.push({ x, z, r: p.r * 0.7 });
    return p;
  };
  let groups = 0;
  if ((o.rise ?? 7) > 0 && mine.length) {
    const cand = [],
      view = (env.views || []).filter((v) => v.wide);
    for (const c of cells) {
      if (
        c.pd < 0.8 ||
        F.shellD(c.x, 1.5, c.z) < 0.7 ||
        c.w < 0.45 ||
        env.pool(c.x, c.z) < 1.6 ||
        F.freeD(c.x, c.y + 1.2, c.z, 64) < 0.3 ||
        (furniture(c.x, c.z) && fitD(c.x, c.z) < 0.9 && F.shellD(c.x, 1, c.z) > 1.3) ||
        !env.plantable(c.x, c.z, 0.12)
      )
        continue;
      if (
        F.spaceD(c.x, 1.4, c.z) < 1.8 ||
        env.cam(c.x, 1.4, c.z) < 3.6 ||
        staged(c.x, c.z) ||
        trunks.some((t) => hyp(t.x - c.x, t.z - c.z) < 0.5)
      )
        continue;
      const g = openMid(c.x, c.z);
      if (g < 0.45) continue;
      let vis = 0,
        block = 0;
      view.forEach((v) => {
        const d = F.viewD(c.x, c.y + 1.4, c.z, env.views.indexOf(v), 0.85) / lens;
        if (d > 3 && d < 16) {
          vis += 1.2 - d / 25;
          const ax = v.t[0] - v.a[0],
            az = v.t[2] - v.a[2],
            l = hyp(ax, az) || 1,
            dx = c.x - v.a[0],
            dz = c.z - v.a[2],
            t = (dx * ax + dz * az) / l,
            u = Math.abs(dz * ax - dx * az) / l;
          if (t > 0 && t < 7 && u < 0.25 * t + 0.4) block = 1;
        }
      });
      if (block) continue;
      c.sc =
        vis +
        Math.min(g, 1.5) * 0.8 +
        c.w * 0.6 +
        nz(c.x, c.z, 0.5, 9) * 0.6 +
        (trunks.some((t) => hyp(t.x - c.x, t.z - c.z) < 1.8) ? 0.3 : 0);
      cand.push(c);
    }
    cand.sort((a, b) => b.sc - a.sc);
    const made = [];
    for (const c of cand) {
      if (groups >= (o.rise ?? 7)) break;
      if (openMid(c.x, c.z) < 0.45 || made.some((m) => hyp(m.x - c.x, m.z - c.z) < (o.riseGap ?? 2.6))) continue;
      const inWing = c.z < (env.L?.z0 ?? -9),
        kind = 'kentia';
      const h = headroom(c.x, c.y, c.z, inWing ? Q.range(1.6, 2.1) : Q.range(1.9, 2.7));
      if (h < 1.4) continue;
      const r = Math.min(crownR(kind, h), c.pd + 0.25, 1.1);
      if (!fits(c.x, c.y, c.z, h, r)) continue;
      const cap = 7000;
      body(kind, c.x, c.z, h, cap, r);
      more += cap;
      made.push(c);
      groups++;
      const [gx, gz] = grad(env.path, c.x, c.z).map((v) => v * 0.3),
        side = Q() < 0.5 ? 1 : -1;
      for (let i = 0; i < 6 && (groups % 2 || o.shoulders); i++) {
        const a = Math.atan2(gz * 0.6 + gx * side, gx * 0.6 - gz * side) + i * 0.7 * (i % 2 ? 1 : -1),
          x = c.x + cos(a) * 0.85,
          z = c.z + sin(a) * 0.85,
          pd = env.path(x, z);
        if (
          pd < 0.6 ||
          !env.plantable(x, z, 0.12) ||
          onTrunk(x, z) ||
          fitD(x, z) < 0.35 ||
          env.pool(x, z) < 1.2 ||
          F.spaceD(x, 1.2, z) < 1.3 ||
          env.cam(x, 1.2, z) < 3.2
        )
          continue;
        const y = env.ground(x, z),
          k2 = kind === 'kentia' ? 'areca' : 'kentia',
          h2 = headroom(x, y, z, clamp(h * 0.65, 1.2, 1.6));
        if (h2 < 1.15) break;
        const r2 = Math.min(crownR(k2, h2), pd + 0.2);
        if (!fits(x, y, z, h2, r2)) continue;
        body(k2, x, z, h2, 6000, r2);
        more += 6000;
        break;
      }
      const near_ = [];
      around(c.x, c.z, 1.7, (p, d) => {
        if (M.has(p) && p.species === 'fern') near_.push([d, p]);
      });
      near_.sort((a, b) => a[0] - b[0]);
      near_.forEach(([d, p], i) => {
        if (d < 0.3) {
          kill(p);
          return;
        }
        if (i > 3) return;
        const lim = Math.min(room(p.x, p.y, p.z, 1.1), mix(1.05, 0.8, ss(0.4, 1.6, d)) * Q.range(0.9, 1.1));
        if (lim <= p.h) return;
        edit(p, () => {
          p.h = lim;
          p.r = lim * 0.95;
          growHere(p, 3000);
          arch(p, 1.05);
          if (fg(p.x, p.y, p.z) > 4.5 && env.path(p.x, p.z) > 1) {
            p.h = lim * 1.15;
            p.r = p.h * 0.9;
          }
          const k = (0.25 * p.r) / d;
          p.off = [(p.x - c.x) * k, (p.z - c.z) * k];
        });
      });
    }
  }
  const cap0 = o.extra ?? -30000;
  if (spent + more > cap0)
    for (const p of mine
      .filter(
        (p) =>
          !p.gone &&
          lacy(p) &&
          env.path(p.x, p.z) > 0.6 &&
          fg(p.x, p.y, p.z) > 3 &&
          !sites.some((s) => hyp(s.center[0] - p.x, s.center[2] - p.z) < 5) &&
          !raised.some((q) => q.h > 1 && hyp(q.x - p.x, q.z - p.z) < 0.9),
      )
      .map((p) => [seen(p.x, p.y, p.z) * 0.8 + ss(0.2, 0.8, env.path(p.x, p.z)) * -0.25 + gapAt(p.x, p.z, p) * 1.5, p])
      .sort((a, b) => a[0] - b[0])
      .map((a) => a[1])) {
      if (spent + more <= cap0) break;
      if (gapAt(p.x, p.z, p) > -(o.thin ?? 0.25)) continue;
      kill(p);
      pulled++;
    }
  if (spent + more > cap0 + 5000) {
    const U = mine.filter((p) => !p.gone && lacy(p) && (p.near ?? 99) <= STAMP_AT),
      tot = U.reduce((s, p) => s + cost(p), 0),
      k = tot ? clamp(1 - (spent + more - cap0) / tot, 0.8, 1) : 1;
    for (const p of U)
      edit(p, () => {
        p.cap = Math.max(1300, cost(p) * k);
      });
  }
  spent += more;
  lastStats = {
    mats: mats.length,
    low: low.length,
    moved,
    pulled,
    leaves,
    added: add.length,
    masses: masses.length,
    groups,
    split,
    shifted,
    trimmed,
    freed: freed | 0,
    extra: spent | 0,
    area: area | 0,
    ms: (performance.now() - t0) | 0,
  };
  return out.concat(
    kept.filter((p) => !p.gone),
    add.filter((p) => !p.gone),
    raised,
  );
}
