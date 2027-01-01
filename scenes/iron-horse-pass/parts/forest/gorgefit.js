import * as __adapt from '../../core/eng/adapt.js';
//
//
import { clamp, mix, ss, vn, rng, gauss } from './snoise.js';
import { camera, keyAt, plumeClear } from './vista.js';
import { crownR, crownOut, SPECIES } from './grow.js';
import { planGroves, sized } from './groves.js';

const RING = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export const GORGEFIT = { most: 300, from: 80 };

export const hasGorge = (T) => !!T.gorge && typeof T.gorgeAt === 'function';

//
export async function gorgeReader(T) {
  try {
    const m = await import('../terrain/gorge.js');
    if (typeof m.gorgeAt === 'function') {
      const at = (z) => m.gorgeAt(z, T.baseHeightAt || T.heightAt);
      if (!__adapt.ownGorge(T, at)) return at;
    }
  } catch {}
  return (z) => T.gorgeAt(z);
}

//
export function gorgeInside(T, at = (z) => T.gorgeAt(z)) {
  const rows = new Map();
  const row = (z) => {
    const k = Math.round(z / 2);
    if (rows.has(k)) return rows.get(k);
    const g = at(k * 2),
      r = g && g.left && g.right ? { k, g } : null;
    rows.set(k, r);
    return r;
  };
  //
  const kind = typeof T.wallKindAt === 'function' ? (x, z) => T.wallKindAt(x, z) || 0 : null;
  const hard = (k) => k === 1 || k === 2 || k === 4;
  const walled = (x, z) => {
    if (!kind) return false;
    if (hard(kind(x, z))) return true;
    for (const [a, b] of RING) if (hard(kind(x + a, z + b))) return true;
    return false;
  };
  return {
    row,
    kind,
    //
    edge(x, z) {
      const r = row(z);
      if (!r || (r.g.weight ?? 1) < 0.5) return 1e9;
      const { g } = r,
        s = x < g.x ? g.left : g.right;
      if ((T.gorgeWeight?.(x, z) ?? 1) < 0.3) return 1e9;
      return Math.abs(x - g.x) - Math.abs(s.rimX - g.x);
    },
    inside(x, z) {
      if ((T.gorgeClear?.(x, z) || 0) > 0.4 || walled(x, z)) return true;
      const e = this.edge(x, z);
      return e < 400 && e < (row(z).g.down === false ? 0 : 2 + 2 * vn(x / 12, z / 12, 7101));
    },
  };
}

const filter = (a, drop) => {
  let n = 0,
    c = 0;
  for (const t of a) {
    if (drop(t)) c++;
    else a[n++] = t;
  }
  a.length = n;
  return c;
};

export function fitGorge(E, trees, others, H) {
  const { L, T } = E,
    I = gorgeInside(T, H.at),
    out = { cleared: 0, clearedFar: 0, backing: 0, turned: 0 };
  let id = trees.reduce((m, t) => Math.max(m, t.id), 0) + 500;
  filter(trees, (t) => {
    if (t.hero || !I.inside(t.x, t.z)) return false;
    out[t.skip ? 'clearedFar' : 'cleared']++;
    return true;
  });
  for (const a of others) if (a) filter(a, (t) => I.inside(t.x, t.z));
  const G = planGroves(E);
  if (!G) return out;
  if (H.backing === false) return out;
  //
  const front = L.trainFrontS || ((t) => -130 + 7 * t),
    c = G.c;
  let lo = 9,
    hi = -9;
  const lifts = [];
  for (let i = 0; i < 6; i++) {
    const k = camera(keyAt(G.V.sh, i / 8));
    for (const [b, up] of [
      [14, 14],
      [25, 19],
      [50, 22],
    ]) {
      const e = L.trackAt(front(k.t) - b, 0, up),
        dx = e[0] - k.p[0],
        dz = e[2] - k.p[2],
        l = Math.hypot(dx, dz) || 1;
      const x = e[0] + (dx / l) * 160,
        z = e[2] + (dz / l) * 160,
        u = G.U(x, z);
      if (!(Math.abs(u) < 1.2)) continue;
      lo = Math.min(lo, u);
      hi = Math.max(hi, u);
      lifts.push((e[1] - c.p[1]) / Math.hypot(e[0] - c.p[0], e[2] - c.p[2]));
    }
  }
  if (hi <= lo) return out;
  lifts.sort((a, b) => a - b);
  const tanTop = lifts[Math.floor(lifts.length * 0.6)];
  const cover = (u, x, z) => {
    const w = u + 0.06 * vn(x / 25, z / 25, 7102);
    return ss(lo - 0.1, lo + 0.04, w) * ss(hi + 0.08, hi - 0.04, w);
  };
  //
  const C = 4,
    DEEP = 300,
    cells = new Map(),
    key = (i, j) => (i + 4096) * 8192 + j + 4096;
  const put = (t) => {
    const k = key(Math.floor(t.x / C), Math.floor(t.z / C));
    const s = cells.get(k);
    s ? s.push(t) : cells.set(k, [t]);
  };
  const free = (x, z, r) => {
    const i0 = Math.floor(x / C),
      j0 = Math.floor(z / C);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const o of cells.get(key(i0 + i, j0 + j)) || []) if ((o.x - x) ** 2 + (o.z - z) ** 2 < r * r) return false;
    return true;
  };
  const Q = rng(7171),
    col = (u) => Math.floor((u + 2) * 30),
    tops = new Map(),
    band = {};
  const slope = (x, y, z) => (y - c.p[1]) / Math.hypot(x - c.p[0], z - c.p[2]);
  for (const t of trees) {
    if (t.height < 4) continue;
    const u = G.U(t.x, t.z);
    if (!(u > lo - 0.5 && u < hi + 0.5)) continue;
    const l = Math.hypot(t.x - c.p[0], t.z - c.p[2]) - G.d0(u);
    if (l < 20 || l > DEEP + 60) continue;
    put(t);
    if (!SPECIES.includes(t.species)) continue;
    if (t.height > 8 && l > GORGEFIT.from - 20) (band[Math.floor(l / 50)] ||= []).push(t.height);
    if (l < DEEP) {
      const k = col(u),
        a = tops.get(k) || [];
      a.push(slope(t.x, t.y + t.height * 0.85, t.z));
      tops.set(k, a);
    }
    if ((t.species === 'larch' || t.species === 'pine') && !t.hero && !t.framing && l > GORGEFIT.from) {
      const w = cover(u, t.x, t.z) * (0.75 + 0.5 * vn(t.x / 14, t.z / 14, 7106)) * ss(DEEP + 60, DEEP, l);
      if (Q() < w * 0.85) {
        const s = SPECIES.indexOf(t.species),
          sp = Q() < 0.4 ? 2 : 1;
        t.species = SPECIES[sp];
        t.radius *= crownR(sp, t.height) / crownR(s, t.height);
        out.turned++;
      }
    }
  }
  for (const k in band) band[k].sort((m, n) => m - n);
  const local = (l, p) => {
    const a = band[Math.floor(l / 50)];
    return a?.length > 8 ? a[Math.floor(p * (a.length - 1))] : mix(14, 22, p);
  };
  const now = (k) => {
    const a = tops.get(k);
    return a?.length > 5 ? a.sort((m, n) => n - m)[5] : -1;
  };
  const lack = (u) => {
    const k = col(u);
    return ss(-0.01, 0.01, tanTop - (now(k - 1) + 2 * now(k) + now(k + 1)) / 4);
  };
  const budget = Math.min(GORGEFIT.most, Math.max(200, out.cleared)),
    cand = [];
  for (let i = 0; i < 8000; i++) {
    const u = mix(lo - 0.1, hi + 0.08, Q()),
      l = GORGEFIT.from + (DEEP - GORGEFIT.from) * Q(),
      [x, z] = G.at(u, G.d0(u) + l),
      r1 = Q(),
      r2 = Q();
    if (r1 > cover(u, x, z) * lack(u) * ss(GORGEFIT.from, GORGEFIT.from + 25, l + 20 * vn(x / 15, z / 15, 7107)))
      continue;
    const y = T.heightAt(x, z),
      reach = slope(x, y + local(l, 0.8), z);
    cand.push({ x, z, u, l, s: reach + 0.012 * r2 - 0.00003 * l });
  }
  cand.sort((a, b) => b.s - a.s);
  const plant = (x, z, h) => {
    if (out.backing >= budget || !free(x, z, 2.2) || I.inside(x, z)) return;
    const y = T.heightAt(x, z),
      p = E.line(x, z);
    if (T.waterAt?.(x, z) || E.WD[E.G.idx(x, z)] < 4 || E.occupied(x, z) || (T.apronAt?.(x, z) || 0) > 0.1) return;
    h = Math.min(sized(h, p.d, 0.5), E.hardRoom(x, y, z) - 0.5, E.room(x, y, z) - 1);
    if (h < 8) return;
    const sp = Q() < 0.4 ? 2 : 1,
      r = crownR(sp, h, 0.6);
    if (p.d < 20 || plumeClear(L, p.s, p.d, y + h - p.y, r) || !H.fit(x, y, z, h, r) || H.foot(x, z) < 0.3) return;
    const v = 0.84 + 0.16 * Q(),
      yaw = Q() * 6.2832,
      far = H.dist(x, z) > H.nearR + 120;
    const t = {
      x,
      y,
      z,
      id: id++,
      species: SPECIES[sp],
      age: clamp(0.2 + h / 40, 0.15, 0.9),
      height: h,
      yaw,
      tint: [v, v, v],
      hue: Q(),
      vigor: 0.85,
      crowd: 0.65,
      form: 'normal',
      hero: false,
      radius: far ? crownR(sp, h, 0.6) : crownOut(sp, h, 0.4),
      openYaw: yaw,
    };
    if (far) t.skip = true;
    if (H.apron?.(t)) return;
    t.fitted = 1;
    put(t);
    trees.push(t);
    out.backing++;
  };
  const per = {};
  for (const cap of [14, 36])
    for (const o of cand) {
      if (out.backing >= budget) break;
      const b = col(o.u);
      if ((per[b] || 0) >= cap) continue;
      const h = local(o.l, clamp(0.8 + 0.2 * vn(o.u * 11, o.l / 50, 7104), 0.6, 0.9)),
        n0 = out.backing,
        m = 5 + ((Q() * 6) | 0);
      for (let j = 0; j < m; j++)
        plant(o.x + (j ? gauss(Q) * 4.5 : 0), o.z + (j ? gauss(Q) * 4.5 : 0), h * (j ? 0.78 + 0.22 * Q() : 1));
      per[b] = (per[b] || 0) + out.backing - n0;
    }
  out.span = [+lo.toFixed(2), +hi.toFixed(2), +tanTop.toFixed(3)];
  return out;
}
