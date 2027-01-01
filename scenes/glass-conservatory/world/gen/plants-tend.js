import * as W from '../pinned/layout.js';
import * as F from './plants-field.js';
import { ceiling } from './plants-dress.js';
import { SPECIES, crownR, costOf } from './plants-cat.js';
import { makeRng, clamp, mix, ss, norm, noise, sub, len } from './plants-flora.js';

const cls = (p) => SPECIES[p.species]?.cls ?? 9;
const segD = (a, n, l, x, y, z) => {
  const dx = x - a[0],
    dy = y - a[1],
    dz = z - a[2],
    t = dx * n[0] + dy * n[1] + dz * n[2],
    s = clamp(t, 0, l);
  return Math.hypot(dx - n[0] * s, dy - n[1] * s, dz - n[2] * s);
};

const ASK = [...(W.PRUNE || []), ...(W.VIEW_GAPS || [])];
export const planGaps = !!ASK.length;

export function gaps(o = {}, sites = []) {
  const out = [],
    s = norm(F.SUN_DIR);
  for (const g of ASK)
    out.push({
      a: g.at,
      n: g.to ? norm(sub(g.to, g.at)) : s,
      l: g.to ? len(sub(g.to, g.at)) : 16,
      r: g.r,
      lo: g.lo ?? o.gapLo ?? 3.2,
    });
  if (W.CROWN?.replace) return out;
  for (const [cx, cy, cz, r] of o.spot || []) out.push({ a: [cx, cy, cz], n: s, l: 14, r });
  for (const [a, b, r] of o.air || []) out.push({ a, n: norm(sub(b, a)), l: len(sub(b, a)), r });
  for (const [x, y, z, r] of o.overhead || []) out.push({ a: [x, y, z], n: [0, 1, 0], l: 6, r });
  return out;
}
const gapD = (G, x, y, z) => {
  let d = 99;
  for (const g of G) d = Math.min(d, segD(g.a, g.n, g.l, x, y, z) - g.r);
  return d;
};

export function tend(plants, env, o = {}, sites = []) {
  if (W.CROWN?.scale) o = { ...o, lobeK: W.CROWN.scale };
  if (o.lens) F.setLensRoom(o.lens + 0.08);
  const L = W.L,
    r = makeRng(9001),
    G = gaps(o, sites);
  let out = [];
  for (let p of plants) {
    p = { ...p };
    const c = cls(p);
    if (o.lobeK && p.crown)
      p.crown = p.crown.map((l) => [
        l[0],
        l[1],
        l[2],
        l[3] * (W.shadeWant && W.shadeWant(l[0], l[1], l[2]) > 0.5 ? 1 : o.lobeK),
      ]);
    p.y ??= env.ground(p.x, p.z);
    p.r ??= crownR(p.species, p.h);
    if (c === 0 && p.crown && G.length) {
      const kept = [],
        pushed = [];
      for (const l of p.crown) {
        let q = l.slice();
        for (const g of G) {
          let d = segD(g.a, g.n, g.l, q[0], q[1], q[2]) - g.r - q[3] * (o.gapK ?? 0.8);
          if (d >= 0) continue;
          const t = clamp((q[0] - g.a[0]) * g.n[0] + (q[1] - g.a[1]) * g.n[1] + (q[2] - g.a[2]) * g.n[2], 0, g.l),
            h = norm([q[0] - g.a[0] - g.n[0] * t, 0, q[2] - g.a[2] - g.n[2] * t + 1e-3]);
          q = [q[0] + h[0] * -d * 1.1, q[1], q[2] + h[2] * -d * 1.1, q[3] * 0.85, -d];
        }
        (q[4] > (o.shift ?? 1.3) || !held(q, env) ? pushed : kept).push(q.slice(0, 4));
      }
      if (kept.length >= 2 && kept.length < p.crown.length && o.thinCap)
        p.cap = (p.cap || costOf(p.species, p.h, p.q ?? 0.6)) * Math.max(0.6, kept.length / p.crown.length);
      if (kept.length >= 2) p.crown = kept;
      else p.crown = p.crown.map((l) => [l[0], l[1], l[2], l[3] * 0.7]);
    }
    if (
      c === 1 &&
      G.length &&
      !p.hero &&
      p.h > 2.4 &&
      p.y + p.h > (o.gapLo ?? 3.2) &&
      gapD(G, p.x, p.y + p.h * 0.8, p.z) < p.r * 0.4
    ) {
      p.h *= 0.7;
      p.r *= 0.8;
    }
    if (
      o.back &&
      !p.hero &&
      c >= 1 &&
      c <= 2 &&
      /^(banana|strelitzia|fanpalm)$/.test(p.species) &&
      F.spaceD(p.x, clamp(1.4, p.y, p.y + p.h), p.z) - p.r * 0.8 < o.back
    )
      p = as(p, p.h > 1.3 ? (p.seed % 2 ? 'kentia' : 'areca') : 'fern', p.h, env);
    if (o.lens && c >= 1 && c <= 3 && p.h > 0.35 && p.z > L.z0) {
      const d = Math.min(F.camD(p.x, p.y + p.h * 0.7, p.z), F.camD(p.x, p.y + p.h, p.z));
      if (d - p.r * 0.9 < o.lens && !p.hero) {
        const base = F.camD(p.x, p.y + 0.1, p.z);
        if (base < o.lens + 0.2) continue;
        const h = clamp(base - o.lens - 0.15, 0.15, p.h);
        p = h < 0.3 ? as(p, 'cover', 0.2, env) : as(p, 'fern', Math.min(h, 0.6), env);
        p.r = Math.min(p.r, 0.5);
        p.bk = undefined;
      }
    }
    out.push(p);
  }
  return out;
}

export function after(plants, env, o = {}, sites = []) {
  const L = W.L,
    r = makeRng(9002);
  let out = o.boost
    ? plants.map((p) => {
        const k = o.boost[p.species] ?? o.boost[SPECIES[p.species].group];
        return k ? { ...p, cap: p.cap * k, q: Math.min(0.85, (p.q ?? 0.5) + 0.15) } : p;
      })
    : plants.slice();
  if (o.wing) {
    const [amt, lift] = o.wing,
      R = makeRng(9003),
      T = ['athyrium', 'davallia', 'thelypteris', 'osmundastrum'];
    let n = 0;
    for (let z = (W.CORRIDOR?.shopZ ?? -20) + 0.3; z < L.wz1 - 0.3; z += 0.36)
      for (let x = L.wx0 + 0.3; x < L.wx1 - 0.2; x += 0.36) {
        const px = x + R.range(-0.16, 0.16),
          pz = z + R.range(-0.16, 0.16),
          u = R(),
          v = noise(px * 1.3, pz * 1.3, 311),
          pd = env.path(px, pz);
        if (v < 0.55 - amt * 0.15 || u > 0.8 || pd > 1.8 || !env.plantable(px, pz, 0.05)) continue;
        const y = env.ground(px, pz),
          k = noise(px * 0.8, pz * 0.8, 312),
          sp = k > 0.55 ? 'maiden' : 'fern';
        const h =
          clamp(0.28 + lift * (v - 0.4) * 3 + Math.max(0, pd) * 0.2, 0.25, Math.min(0.8, SPECIES[sp].h[1])) *
          R.range(0.85, 1.15);
        n++;
        out.push({
          species: sp,
          x: px,
          y,
          z: pz,
          h,
          r: crownR(sp, h),
          seed: 840000 + n * 41,
          q: 0.5,
          cap: costOf(sp, h, 0.5),
          I: env.sky(px, pz),
          moist: 0.85,
          age: 0.7,
          care: 0.6,
          stress: 0.1,
          off: [0, 0],
          ...(sp === 'fern' ? { taxon: T[((noise(px * 0.9, pz * 0.9, 313) * 9) | 0) % 4] } : {}),
        });
      }
  }
  if (o.drift) {
    const { ceil } = ceiling(env, {}),
      [amt, lift] = o.drift,
      T = ['athyrium', 'davallia', 'thelypteris', 'dryopteris'];
    let n = 0;
    for (let z = L.z0 + 0.5; z < L.z1 - 0.4; z += 0.3)
      for (let x = L.x0 + 0.5; x < L.x1 - 0.4; x += 0.3) {
        const px = x + r.range(-0.15, 0.15),
          pz = z + r.range(-0.15, 0.15),
          u = r(),
          v = noise(px * 1.1, pz * 1.1, 301);
        if (v < 0.52 - amt * 0.15 || u > 0.75 || !env.plantable(px, pz, 0.04)) continue;
        const y = env.ground(px, pz),
          top = ceil(px, pz) - y;
        if (top > 1.0) continue;
        const k = noise(px * 0.7, pz * 0.7, 302),
          sp = k > 0.5 ? 'maiden' : 'fern',
          h =
            clamp(Math.max(top, 0.2) + lift * (v - 0.4) * 2.5, 0.24, Math.min(0.75, SPECIES[sp].h[1])) *
            r.range(0.85, 1.15);
        if (F.camD(px, y + h, pz) < 1.1 || F.sightD(px, y + h, pz) < 0.05) continue;
        n++;
        out.push({
          species: sp,
          x: px,
          y,
          z: pz,
          h,
          r: crownR(sp, h),
          seed: 870000 + n * 37,
          q: 0.5,
          cap: costOf(sp, h, 0.5),
          I: env.sky(px, pz),
          moist: 0.75,
          age: 0.7,
          care: 0.7,
          stress: 0.1,
          off: [0, 0],
          ...(sp === 'fern' ? { taxon: T[((noise(px * 0.9, pz * 0.9, 303) * 7) | 0) % 4] } : {}),
        });
      }
  }
  if (o.comp)
    for (const s of sites) if (s.eye && (s.kind === 'perch' || s.kind === 'drip')) out.push(...company(s, env, r, o));
  return out;
}
const held = (q, env) => env.free(q[0], q[1], q[2]) > 0.3;
function as(p, species, h, env) {
  const S = SPECIES[species];
  h = clamp(h, S.h[0], S.h[1]);
  const q = { ...p, species, h, r: crownR(species, h), cap: costOf(species, h, p.q ?? 0.5), off: [0, 0], opt: 0 };
  delete q.taxon;
  delete q.form;
  if (q.bk) q.bk = undefined;
  return q;
}

const COMP = {
  perch: [
    [0.12, -0.3, 'fern', -0.17, 0.3],
    [0.28, 0.3, 'lantana', -0.18, 0.26],
    [0.05, 0.14, 'maiden', -0.22, 0.26],
    [0.42, -0.14, 'fern', -0.12, 0.34],
    [0.2, 0.1, 'fern', -0.22, 0.26],
    [0.5, 0.62, 'fern', -0.1, 0.4],
    [0.35, -0.7, 'fern', -0.12, 0.4],
  ],
  drip: [
    [0.9, -1.05, 'fern', -0.3, 0.45],
    [1.15, -0.55, 'fern', -0.36, 0.45],
    [0.85, -0.1, 'maiden', -0.5, 0.34],
    [1.2, 0.6, 'fern', -0.36, 0.45],
    [0.7, -0.6, 'maiden', -0.55, 0.32],
    [1.3, 0.1, 'fern', -0.3, 0.5],
    [0.45, -0.4, 'cover', -0.75, 0.4],
    [0.75, 0.0, 'cover', -0.75, 0.4],
  ],
};
function company(s, env, r, o) {
  const c = s.center,
    d = norm([c[0] - s.eye[0], 0, c[2] - s.eye[2]]),
    list = o.comp[s.kind] || COMP[s.kind],
    out = [];
  list.forEach(([t, u, sp, top, rad], i) => {
    for (let k = 0; k < 12; k++) {
      const a = k * 2.4,
        e = k * 0.03,
        x = c[0] + d[0] * t - d[2] * u + Math.cos(a) * e,
        z = c[2] + d[2] * t + d[0] * u + Math.sin(a) * e;
      if (!env.plantable(x, z, 0.03)) continue;
      const y = env.ground(x, z),
        h = clamp(c[1] + top - y, SPECIES[sp].h[0] * 0.9, SPECIES[sp].h[1]);
      const q = 1;
      out.push({
        species: sp,
        x,
        y,
        z,
        h,
        r: rad,
        seed: 880000 + out.length * 131 + (s.kind === 'drip' ? 5000 : 0) + (o.compSeed || 0),
        q,
        cap: costOf(sp, h, q) * 2,
        I: 0.65,
        moist: 0.8,
        age: 0.7,
        care: 0.9,
        stress: 0.05,
        comp: s.id,
        bk: 2,
        near: 1,
        off: [0, 0],
        ...(sp === 'fern' ? { taxon: ['athyrium', 'davallia'][i % 2] } : {}),
      });
      break;
    }
  });
  return out;
}

export function compClear(s) {
  const c = s.center,
    perch = s.kind === 'perch',
    d = norm(sub(c, s.eye));
  return (x, y, z) =>
    Math.min(
      Math.hypot(x - c[0], z - c[2]) - (perch ? 0.07 : 0.3),
      perch
        ? Math.max(c[1] - 0.1 - y - 0.0, Math.hypot(x - c[0], z - c[2]) - 0.5)
        : Math.max(c[1] - 0.5 - y, Math.hypot(x - c[0], z - c[2]) - 0.8),
      Math.min(99, ...[s.to, s.from].filter(Boolean).map((q) => Math.hypot(x - q[0], y - q[1], z - q[2]) - 0.15)),
    );
}
export const gapClear = (G, lo = 3.2) =>
  ASK.some((g) => g.lo != null)
    ? (x, y, z) => {
        let d = 9;
        for (const g of G) {
          const l = g.lo ?? lo;
          if (y > l - 0.5) d = Math.min(d, Math.max(segD(g.a, g.n, g.l, x, y, z) - g.r, l - y));
        }
        return d;
      }
    : (x, y, z) => (y < lo - 0.5 ? 9 : Math.max(gapD(G, x, y, z), lo - y));
export const CROWN = W.CROWN || null;
