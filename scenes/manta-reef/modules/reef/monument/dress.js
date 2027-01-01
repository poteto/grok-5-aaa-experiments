import { Rng, hash, clamp, sat, mix, sstep } from '../corals/util.js';
import { H, STRIDE } from '../corals/site.js';
import { Mesh } from '../corals/mesh.js';
import { SPECIES, SP } from '../corals/species.js';
import { XW } from '../grown/plan.js';
import { LW } from '../grown/looks.js';
import { under } from '../giants/frame.js';
import { growForm, formCost } from './dress-forms.js';
import { standAt, lush, keyAt, openness, keyVis } from './cover-stands.js';
import { thicket, layTables, tablesCost, growTables } from './cover-giants.js';
import { slimLimbs } from './cover-fine.js';
import * as SITES from './sites.js';
import * as GREAT from './great.js';

export const DRESS = {
  budget: 3.4e6,
  far: 70,
  maxView: 66,
  floor: 1.2e5,
  gain: 1.0,
  giants: 1.0,
  tables: 1.15,
  tiers: 1.0,
  heads: 1.0,
  lean: 450,
  leanTo: 420,
  fine: 0.82,
  fill: 0.13,
  close: 12,
  closePer: 2400,
  closeMax: 3.5e5,
  giantFrom: 10,
  lens: 5,
  lush: 0.1,
  tall: 1.08,
  z0: -60,
  z1: 30,
  along: 560,
  alongMax: 3.0e5,
  alongD: 30,
  offPer: 300,
  offMax: 1.0e5,
};

const NONE = [],
  byOrder = (a, b) => b.ord - a.ord || a.i - b.i;
function clearance(x, y, z) {
  let m = 99;
  const K = SITES.KEEP || NONE,
    LS = SITES.LANES || NONE;
  for (let n = 0; n < K.length; n++) {
    const q = K[n],
      dx = x - q[0],
      dz = z - q[2],
      dy = Math.max(0, q[1] - y) * 1.5,
      t = m + 4.5;
    if (t > 0 && dx * dx + dz * dz + dy * dy > t * t * (1 + 1e-9) + 1e-9) continue;
    m = Math.min(m, Math.hypot(Math.hypot(dx, dz), dy) - 4.5);
  }
  for (let l = 0; l < LS.length; l++)
    for (let n = 0, L = LS[l]; n + 1 < L.pts.length; n++) {
      const A = L.pts[n],
        B = L.pts[n + 1],
        ex = B[0] - A[0],
        ey = B[1] - A[1],
        ez = B[2] - A[2];
      const t = sat(((x - A[0]) * ex + (y - A[1]) * ey + (z - A[2]) * ez) / (ex * ex + ey * ey + ez * ez || 1));
      const dx = x - A[0] - ex * t,
        dy = y - A[1] - ey * t,
        dz = z - A[2] - ez * t,
        r = m + L.r * 0.8;
      if (r > 0 && dx * dx + dy * dy + dz * dz > r * r * (1 + 1e-9) + 1e-9) continue;
      m = Math.min(m, Math.hypot(dx, dy, dz) - L.r * 0.8);
    }
  if (y > -10.5) {
    const fl = 3.0 + Math.max(0, -8 - y) * 0.5;
    if (GREAT.faceNear) {
      const f = GREAT.faceNear(x, z);
      if (f.d < 7) m = Math.min(m, fl - f.d);
    }
    if (GREAT.flankNear) {
      const f = GREAT.flankNear(x, z);
      if (f.d < 7) m = Math.min(m, fl - f.d);
    }
  }
  return m;
}

const MIXES = {
  stag: [
    ['staghorn', 5],
    ['hispid', 2],
    ['corymbose', 0.7],
  ],
  corymb: [
    ['corymbose', 4],
    ['pocillopora', 0.8],
    ['hispid', 1.2],
    ['staghorn', 1.4],
    ['platygyra', 0.6],
    ['turbinaria', 0.4],
  ],
  heads: [
    ['porites', 3],
    ['platygyra', 2],
    ['favites', 1.5],
    ['dipsastraea', 1],
    ['lobophyllia', 1.3],
    ['columnar', 0.8],
  ],
  bush: [
    ['pocillopora', 3],
    ['hispid', 3],
    ['corymbose', 1.2],
    ['staghorn', 0.6],
  ],
  plates: [
    ['turbinaria', 2.2],
    ['porites', 1.5],
    ['corymbose', 1.5],
    ['crust', 0.6],
  ],
  sponge: [
    ['crust', 2.5],
    ['porites', 1.5],
    ['columnar', 1.2],
    ['lobophyllia', 1],
  ],
  any: [
    ['corymbose', 1.4],
    ['staghorn', 2.4],
    ['hispid', 1.4],
    ['pocillopora', 1.0],
    ['porites', 1.0],
    ['platygyra', 1.5],
    ['favites', 1],
    ['dipsastraea', 0.6],
    ['lobophyllia', 0.9],
    ['turbinaria', 1.2],
    ['columnar', 0.8],
  ],
};

const CHAR = {
  platygyra: [11, 16, 12, 14, 8, 8, 9],
  favites: [13, 17, 7, 7, 7, 2],
  dipsastraea: [15, 21, 15, 4, 21],
  porites: [1, 19, 5, 18, 1],
  lobophyllia: [3, 6, 3, 6, 3],
};

const FARHEAD = [11, 16, 13, 15, 17, 14, 15, 12],
  FARSMALL = [8, 7, 9, 21, 4, 8];
const charOf = (sp, R, r, d = 0) =>
  (d > 8 ? r.pick(R > 0.4 ? FARHEAD : FARSMALL) : R > 0.4 ? r.pick(CHAR[sp].slice(0, 3)) : r.pick(CHAR[sp].slice(2))) +
  1;

const RMAX = {
  staghorn: 0.85,
  hispid: 0.6,
  corymbose: 0.7,
  pocillopora: 0.45,
  porites: 1.0,
  platygyra: 0.7,
  favites: 0.55,
  dipsastraea: 0.5,
  lobophyllia: 0.55,
  columnar: 0.55,
  turbinaria: 0.5,
  crust: 1.0,
};
const pickW = (L, rng) => {
  let w = 0;
  for (const e of L) w += e[1];
  let r = rng.next() * w;
  for (const e of L) {
    r -= e[1];
    if (r <= 0) return e[0];
  }
  return L[0][0];
};
const ANY = [0, 1, 2, 8, 4, 5, 6, 7, 9, 7, 1, 2];

const BROAD = {
  stag: [
    ['staghorn', 3],
    ['hispid', 1],
    ['corymbose', 1.5],
  ],
  corymb: [
    ['corymbose', 4],
    ['hispid', 1],
    ['staghorn', 1.2],
    ['platygyra', 0.7],
  ],
  heads: [
    ['porites', 3],
    ['platygyra', 2],
    ['favites', 1],
    ['corymbose', 2],
  ],
  bush: [
    ['hispid', 2],
    ['pocillopora', 2],
    ['corymbose', 2],
  ],
  plates: [
    ['porites', 2],
    ['corymbose', 3],
    ['staghorn', 1],
  ],
  sponge: [
    ['porites', 1],
    ['crust', 2],
    ['corymbose', 2],
    ['hispid', 1.5],
  ],
  any: [
    ['corymbose', 2.8],
    ['staghorn', 2.4],
    ['hispid', 1.8],
    ['porites', 0.8],
    ['platygyra', 1.0],
    ['turbinaria', 0.5],
  ],
};
const broadD = (form) => (form === 'corymb' ? 25.5 : form === 'massive' || form === 'crust' ? 28 : 26);

function fromChannel(x, y, z, nx, ny, nz) {
  if (z < DRESS.z0 || z > DRESS.z1 || !GREAT.faceNear || !GREAT.flankNear) return 0;
  const a = GREAT.faceNear(x, z),
    b = GREAT.flankNear(x, z);
  if (a.d < -5 || b.d < -5) return 0;
  const A = GREAT.faceAt(a.s),
    B = GREAT.flankAt(b.s);
  let dx = (A.x + B.x) / 2 - x,
    dy = -8 - y,
    dz = (A.z + B.z) / 2 - z;
  const l = Math.hypot(dx, dy, dz) || 1;
  if (a.d > 6 && b.d > 6) return 0.8;
  return sat(((dx * nx + dy * ny + dz * nz) / l + 0.45) / 0.9);
}

export function dress({ site, samples: S, SW, rock, seats, rng, view, seen, ground, budget }) {
  const sea = site.sea ?? 0,
    per = site.per || 0.3;
  const C = [],
    back = [],
    off = [];
  let area = 0,
    top = -1e9;
  for (let b = 1; b < S.length; b += SW) top = Math.max(top, S[b]);
  const lowHead = top < -7.5;
  for (let i = 0; i < S.length / SW; i++) {
    const b = i * SW,
      x = S[b],
      y = S[b + 1],
      z = S[b + 2],
      nx = S[b + 3],
      ny = S[b + 4],
      nz = S[b + 5];
    const rise = y - ground(x, z);
    if (rise < 0.2 || y > sea - 0.7) continue;
    const d = view(x, y, z),
      rnd = (hash(i, site.seed, 5) & 0xffff) / 65536;
    const w = d < DRESS.maxView ? seen(x, y, z, nx, ny, nz) : 0;
    const hid = w < 0.2;
    const ch = hid ? fromChannel(x, y, z, nx, ny, nz) : 0;
    if (hid && ch <= 0.25 && (rnd > 0.45 || d > 70)) continue;
    const open = openness(rock, x, y, z, nx, ny, nz),
      form = S[b + 9];
    const c = {
      i,
      x,
      y,
      z,
      nx,
      ny,
      nz,
      ao: S[b + 6],
      sky: S[b + 7],
      cav: S[b + 8],
      form,
      d,
      w,
      rise,
      rnd,
      open,
      lush: Math.min(1, lush(x, y, z, ny, form, open) + DRESS.lush),
      sil: hid ? 0 : sat((1 - Math.abs(w - 0.5) * 2) * 1.3),
      lit: undefined,
      st: null,
      ord: 0.5,
    };
    if (ch > 0.25) {
      c.w = ch * 0.8;
      c.d = Math.min(d, DRESS.alongD);
      c.sil = sat((1 - Math.abs(c.w - 0.5) * 2) * 1.3);
      off.push(c);
    } else if (hid) back.push(c);
    else {
      C.push(c);
      area += per;
    }
  }
  if (area < 80 && off.length) {
    for (const c of off) {
      C.push(c);
      area += per;
    }
    off.length = 0;
  }
  budget = Math.max(budget, Math.min(DRESS.floor, (S.length / SW) * per * 250));
  let closeA = 0;
  for (const c of C) if (c.d < DRESS.close) closeA += per;
  if (site.z > DRESS.z0 - 8 && site.z < DRESS.z1 + 8 && !site.extra && budget < area * DRESS.along)
    budget = Math.max(budget, Math.min(DRESS.alongMax, area * DRESS.along));
  budget = Math.max(budget, Math.min(DRESS.closeMax, closeA * DRESS.closePer) * 1.3);
  const dens = budget / Math.max(60, area),
    coarse = clamp(Math.sqrt(2400 / Math.max(200, dens)), 0.8, 1.8);
  const lean = area > 60 && dens < DRESS.lean && closeA < 20;
  if (lean) budget = Math.max(budget, Math.min(2.6e5, area * DRESS.leanTo));
  const steepOf = (c) => 1 - sstep(0.25, 0.6, c.ny);
  const fineOf = (c) => 1 - sstep(18, 30, c.d);
  const gdist = (c, form) => {
    if (c.d < DRESS.close) {
      if (form === 'massive' || form === 'crust') return clamp(c.d * 0.75, 7, 12);
      if (form === 'corymb') return clamp(c.d * 0.9, 11, 14);
      if (form === 'table' || form === 'whorl') return clamp(c.d, 10, 16);
      return 15.5;
    }
    const d = c.d * coarse;
    if (form === 'massive' || form === 'crust') return clamp(d * 0.7, 10, 28);
    if (form === 'corymb') return clamp(d * mix(0.75, 0.68, fineOf(c)), 11, 25.5);
    if (form === 'table' || form === 'whorl') return clamp(d, 16, 32);
    return d < 23 ? 15.5 : d < 29 ? 20 : 26;
  };
  const lit = (c) => {
    if (c.lit === undefined) {
      const KEY = keyAt(c.x),
        f = sat((c.nx * KEY[0] + c.ny * KEY[1] + c.nz * KEY[2]) * 0.8 + 0.35);
      c.lit = f * (0.35 + 0.65 * keyVis(rock, c.x, c.y, c.z, c.nx, c.ny, c.nz));
    }
    return c.lit;
  };
  const shadeOf = (c) => clamp(0.72 + 0.4 * lit(c) + 0.3 * (c.open - 0.6), 0.62, 1.12);
  const st = (c) => c.st || (c.st = standAt(c.x, c.y, c.z));
  const order = (L, f) => {
    const o = L.slice();
    for (let q = 0; q < o.length; q++) o[q].ord = f(o[q]);
    return o.sort(byOrder);
  };
  const near = (c) => 1 / (1 + Math.max(0, c.d - 12) * 0.06);
  const outward = (c) => {
    let ox = c.nx,
      oz = c.nz;
    const e = 1.5;
    ox += (rock(c.x + e, c.y - 0.5, c.z) - rock(c.x - e, c.y - 0.5, c.z)) * 0.4;
    oz += (rock(c.x, c.y - 0.5, c.z + e) - rock(c.x, c.y - 0.5, c.z - e)) * 0.4;
    const l = Math.hypot(ox, oz);
    return l < 0.15 ? [Math.cos(site.face || 0), Math.sin(site.face || 0)] : [ox / l, oz / l];
  };
  const seedOf = (c, k = 0) => hash(c.i, site.seed, 100 + k) & 0xffffff;
  const bodies = [],
    discs = [];
  const taken = (x, y, z) => {
    for (let k = 0; k < bodies.length; k++) {
      const b = bodies[k];
      if (Math.abs(x - b.x) < 5 && Math.abs(y - b.y) < 5 && Math.abs(z - b.z) < 5 && under(b.f, x, y, z, 0.0))
        return true;
    }
    return false;
  };
  const headroom = (x, y, z, h) => {
    for (let k = 0; k < discs.length; k++) {
      const q = discs[k];
      if (!(q.y > y - 0.2)) continue;
      const dx = q.x - x,
        dz = q.z - z,
        r = q.R + 0.1;
      if (r > 0 && dx * dx + dz * dz > r * r * (1 + 1e-9) + 1e-9) continue;
      if (Math.hypot(dx, dz) < r) h = Math.min(h, q.y - y - 0.15 - q.R * 0.2);
    }
    return h;
  };
  const freeOf = (x, y, z) => {
    let f = 9;
    for (const b of bodies) f = Math.min(f, Math.hypot(x - b.x, y - b.y, z - b.z) - b.R);
    for (const q of discs) f = Math.min(f, Math.hypot(x - q.x, (y - q.y) * 1.5, z - q.z) - q.R * 0.8);
    return f;
  };
  const stock = (c, sp, R, o = {}) => {
    const F = SPECIES[SP[sp]],
      gd = o.gd || gdist(c, F.form);
    const s = st(c).s;
    let hmax = headroom(c.x, c.y, c.z, Math.min(o.hmax ?? 9, sea - 0.5 - c.y));
    if (hmax < 0.12) return null;
    const tilt = F.form === 'massive' || F.form === 'crust' ? 0.85 : mix(0.85, 0.45, sstep(0.0, 0.8, c.ny));
    const sh = shadeOf(c);
    return seats.add({
      x: c.x,
      y: c.y,
      z: c.z,
      nx: c.nx,
      ny: c.ny,
      nz: c.nz,
      sp,
      R,
      dist: c.d,
      gd,
      ao: 0.55 + 0.45 * c.ao,
      sky: sat(0.6 + c.sky * 0.7),
      expo: 0.7,
      clone: o.clone ?? s.clone,
      seed: seedOf(c, seats.list.length),
      hmax,
      tilt: o.tilt ?? tilt,
      habit: o.habit ?? s.habit,
      wear: 0.2,
      fuse: o.fuse ?? 1,
      overlap: o.overlap ?? 0.15,
      pig: o.pig ?? s.pig,
      gain: DRESS.gain * (o.gain ?? 1) * rng.range(0.93, 1.07),
      jit: rng.sym(1),
      look: { occ: sh, tip: 0.85 },
      ...o.more,
    });
  };
  const nT =
    area < 8
      ? 0
      : Math.max(
          1,
          Math.round(clamp(area / 80, 0, 8) * DRESS.tables * clamp(budget / 5e5, 0.4, 1) * (lean ? 0.6 : 0.9)),
        );
  const groups = [];
  const tCand = order(
    C.filter(
      (c) =>
        c.ny > -0.15 &&
        c.ny < (lowHead ? 1.1 : 0.9) &&
        c.rise > (lowHead ? 0.6 : 1.5) &&
        c.open > 0.55 &&
        c.y < sea - 8 &&
        c.d < 45 &&
        c.d > DRESS.lens,
    ),
    (c) =>
      (1 +
        c.sil * 0.9 +
        c.form * 0.7 +
        c.rnd * 0.8 +
        c.open * 0.5 +
        (st(c).s.lead === 'plates' ? 0.6 : 0) -
        1.2 * sstep(-6, 1, c.y)) *
      near(c),
  );
  let tries = 0;
  for (const c of tCand) {
    if (groups.length >= nT || tries > 120 || (lean && groups.length && seats.spent > budget * 0.15)) break;
    if (groups.some((g) => Math.hypot(g.x - c.x, g.y - c.y, g.z - c.z) < 4.5)) continue;
    tries++;
    const r = new Rng(seedOf(c, 1)),
      R = groups.length < 2 ? r.range(1.1, 1.5) : r.range(0.65, 1.2),
      [ox, oz] = outward(c);
    const dip = mix(0.1, 0.2, sstep(-11, -2, c.y)) * r.range(0.8, 1.5);
    const P = layTables(
      c,
      R,
      lean ? r.int(2, 3) : R > 1.1 ? r.int(2, 5) : r.int(1, 3),
      r,
      rock,
      clearance,
      ox,
      oz,
      dip,
    );
    if (!P) continue;
    const gd = c.d;
    groups.push(c);
    for (const p of P) discs.push(p);
    seats.custom({
      x: c.x,
      y: c.y,
      z: c.z,
      nx: c.nx,
      ny: c.ny,
      nz: c.nz,
      sp: 'table',
      R,
      hh: 0.3,
      tilt: 0,
      layer: 1,
      dist: c.d,
      ao: 0.95,
      sky: 0.9,
      seed: seedOf(c, 2),
      clone: 6500000 + c.i,
      grow: { kind: 'tables', P, d: gd },
      cost: tablesCost(P, gd),
      oc: [P[0].x, P[0].y, P[0].z],
      den: 2,
      orad: R * 0.8,
      look: { occ: 0.85 + 0.2 * lit(c), tip: 0.7, extra: [7.25, 0.5, 0, 0] },
    });
    const q = seats.list[seats.list.length - 1];
    q.pig = r.pick([1, 0, 7, 9, 2]);
    q.gain = DRESS.gain * 0.95;
    q.jit = r.sym(1);
  }
  const nG =
    area < 15 ? 0 : Math.max(1, Math.round(clamp(area / 60, 0, 10) * DRESS.giants * clamp(budget / 6e5, 0.3, 1)));
  const room = (x, y, z, d) => {
    let r = Math.min(2.5, d[1] > 0.3 ? (sea - 0.8 - y) / d[1] : 2.5);
    for (let k = 1; k <= 4; k++) {
      const h = k * 0.5;
      if (clearance(x + d[0] * h, y + d[1] * h, z + d[2] * h) < 0) return (k - 1) * 0.5;
    }
    return Math.max(0, r);
  };
  const gCand = order(
    C.filter(
      (c) =>
        c.ny > 0.05 &&
        c.open > 0.6 &&
        c.rise > (lowHead ? 0.5 : 1) &&
        c.d < 48 &&
        c.d > DRESS.giantFrom &&
        c.y < sea - 2,
    ),
    (c) => (1 + c.form * 0.8 + c.w * 0.5 + c.rnd * 0.9 + c.lush * 0.5 + c.sil * 0.3) * near(c),
  );
  tries = 0;
  const kinds = ['dome', 'antler', 'mantle', 'antler', 'mantle', 'antler'],
    k0 = rng.int(0, 5);
  for (const c of gCand) {
    if (bodies.length >= nG || tries > 70 || seats.spent > budget * (lean ? 0.22 : 0.45)) break;
    if (freeOf(c.x, c.y, c.z) < 1.6 || clearance(c.x, c.y, c.z) < 0.8) continue;
    tries++;
    let kind = kinds[(k0 + bodies.length) % kinds.length];
    if (c.ny < 0.6 && kind === 'antler') kind = 'dome';
    if (c.ny < 0.25) kind = 'mantle';
    if (kind !== 'antler' && c.d < 13) continue;
    const r = new Rng(seedOf(c, 3)),
      R = r.range(1.1, 1.7),
      gd = lean ? 26 : clamp(c.d * coarse * mix(0.8, 0.7, fineOf(c)), 12, 23);
    const T = thicket(kind, c, R, gd, seedOf(c, 4), rock, room, freeOf, true);
    if (!T) continue;
    const { r: g, sp, K } = T,
      pig = (kind === 'antler' ? [0, 9, 1, 8] : [1, 5, 2, 0, 6, 7, 8])[
        (k0 + bodies.length * 3) % (kind === 'antler' ? 4 : 7)
      ],
      sh = shadeOf(c),
      clone = 5000000 + (c.i % 900000) + site.seed * 1000;
    bodies.push({ x: c.x, y: c.y, z: c.z, R: R * 0.9, f: g.f });
    for (let k = 0; k < g.nrec; k++) {
      const q = g.recs.subarray(k * 12, k * 12 + 12);
      seats.part({
        x: c.x,
        y: c.y,
        z: c.z,
        nx: c.nx,
        ny: c.ny,
        nz: c.nz,
        ax: q[4],
        ay: q[5],
        az: q[6],
        sp,
        R: q[3] * 0.8,
        hh: 0.4,
        rec: [0.4, q[0], q[1], q[2], q[3], 0],
        dist: c.d,
        ao: 0.9,
        sky: 0.9,
        expo: 0.7,
        seed: seedOf(c, 5),
        clone,
        pig,
        gain: DRESS.gain * (K.gain ?? 1) * 0.92,
        jit: r.sym(0.3),
        look: { occ: q[7] * sh, tip: 0.8 },
        mesh: k ? null : g,
        cost: k ? 0 : g.i.length / 3,
        foot: k ? 0 : R * 0.6,
        layer: 0,
        den: k ? 0 : 0.6,
        orad: R * 0.6,
        ox: c.x,
        oy: c.y + 0.4,
        oz: c.z,
      });
    }
  }
  const nH = area < 8 ? 0 : Math.round(clamp(area / 60, 1, 9) * DRESS.heads);
  let heads = 0;
  const hl = [];
  for (const c of order(
    C.filter((c) => c.ny > -0.1 && c.open > 0.55 && c.d > DRESS.lens + 3 && c.rise > (lowHead ? 0.4 : 0.8)),
    (c) => (1 + c.form * 0.6 + c.rnd + c.w * 0.4 + (st(c).s.lead === 'heads' ? 0.8 : 0)) * near(c),
  )) {
    if (heads >= nH) break;
    if (
      freeOf(c.x, c.y, c.z) < 1.5 ||
      hl.some((h) => Math.hypot(h.x - c.x, h.y - c.y, h.z - c.z) < 4.5) ||
      taken(c.x, c.y, c.z)
    )
      continue;
    const r = new Rng(seedOf(c, 6)),
      R = r.range(0.9, 1.5) * (lowHead ? 0.8 : 1) * mix(1, 0.85, fineOf(c)) * mix(0.55, 0.9, sstep(8, 20, c.d)),
      sp = r.pick(['porites', 'platygyra', 'platygyra', 'favites', 'dipsastraea']);
    const s = stock(c, sp, R, {
      gd: lean ? 28 : clamp(c.d * 0.6, 11, 18),
      pig: r.pick([4, 0, 5, 3, 1]),
      habit: r.range(0, 0.6),
      fuse: 0,
      clone: 6000000 + c.i,
      more: { tol: 1.3, minR: R * 0.65, hk: 1.35, head: c.d < 30 && c.ny > 0.1 ? charOf(sp, R, r, 9) : 0 },
    });
    if (s) {
      heads++;
      hl.push(c);
    }
  }
  let nP = Math.round(clamp(area / 60, 0, 10) * DRESS.tiers * clamp(budget / 5e5, 0.3, 1));
  const pl = [];
  for (const c of order(
    C.filter((c) => Math.abs(c.ny) < 0.4 && c.rise > 1.5 && c.open > 0.5 && c.d < 42 && c.d > DRESS.lens),
    (c) => c.rnd + c.sil * 0.6 + (st(c).s.lead === 'plates' ? 1 : 0),
  )) {
    if (nP <= 0) break;
    if (freeOf(c.x, c.y, c.z) < 1 || pl.some((h) => Math.hypot(h.x - c.x, h.y - c.y, h.z - c.z) < 3.5)) continue;
    const [ox, oz] = outward(c),
      R = rng.range(0.55, 0.85),
      cx = c.x + ox * R * 0.6,
      cz = c.z + oz * R * 0.6;
    if (rock(cx, c.y, cz) < R * 0.3 || clearance(cx, c.y, cz) < R) continue;
    const n = rng.int(2, 4),
      s = st(c).s;
    const q = seats.custom({
      x: c.x,
      y: c.y,
      z: c.z,
      nx: c.nx,
      ny: c.ny,
      nz: c.nz,
      sp: 'shelf',
      R,
      hh: 0.3,
      tilt: 0,
      layer: 1,
      dist: c.d,
      ao: 0.9,
      sky: 0.8,
      seed: seedOf(c, 7),
      clone: 6700000 + c.i,
      grow: { kind: 'tiers', n, tuft: false, skin: rng.pick(['rib', 'nodule']) },
      cost: formCost('tiers', R, c.d, { n }),
      oc: [cx, c.y - 0.4, cz],
      orad: R * 0.8,
      look: { occ: shadeOf(c), tip: 0.6, extra: [7.25, rng.next(), 0.6, 0] },
    });
    q.pig = s.lead === 'plates' ? s.pig : rng.pick([1, 2, 3, 5, 7, 0]);
    q.gain = DRESS.gain;
    q.jit = rng.sym(1);
    pl.push(c);
    nP--;
  }
  const live = C.filter((c) => c.ny > -0.55 && c.open > 0.18 && !taken(c.x, c.y, c.z));
  const cover = order(
    live,
    (c) =>
      c.rnd * 1.2 +
      c.lush * 1.5 +
      c.w * 0.4 +
      c.sil * 0.4 +
      c.open * 0.5 -
      c.d * (lean ? 0.01 : 0.03) +
      (lean ? 0.3 * steepOf(c) : 0),
  );
  const cap = budget * 0.94;
  const depthOf = (c, form) => {
    const k = steepOf(c),
      base = mix(1.3, 1.18, fineOf(c)) * mix(1, DRESS.tall, sstep(10, 18, c.d));
    return form === 'corymb' ? base + 0.2 * k : form === 'massive' ? 1 + 0.12 * k : base;
  };
  const passes = lean
    ? [
        [0.62, 0.45, 0.6, 0.3],
        [0.48, 0.25, 0.85, 0.2],
        [0.38, 0.12, 1.0, 0.1],
      ]
    : [
        [0.65, 0.4, 0.65, 0.45],
        [0.45, 0.15, 0.82, 0.3],
        [0.32, 0.05, 0.92, 0.2],
        [0.24, 0.0, 0.97, 0.15],
        [0.17, -0.02, 1.0, 0.15],
      ];
  let JX = 0,
    JY = 0,
    JZ = 0;
  passes.forEach(([Rm, gap, share, minL], p) => {
    for (const c of cover) {
      if (seats.spent > cap * share) break;
      if (c.lush < minL + (p === 0 ? 0.2 * c.rnd : 0)) continue;
      if (p >= 3 && c.d > 36 + 10 * c.rnd) continue;
      if (lean) {
        const free = seats.free(c.x, c.y, c.z, gap);
        if (free < gap) continue;
        const { s, edge } = st(c),
          own = rng.chance(0.6 + 0.3 * edge);
        let sp = pickW(own ? BROAD[s.lead] : BROAD.any, rng);
        if (c.ny < -0.2) sp = rng.pick(['porites', 'corymbose']);
        const F = SPECIES[SP[sp]],
          R = Math.min(
            RMAX[sp] * 1.1,
            free + Rm * 0.4,
            Math.max(0.25, Rm * s.size * clamp(Math.exp(rng.gauss() * 0.35), 0.6, 1.6)),
          );
        const pig = own ? (rng.chance(0.85) ? s.pig : s.alt) : rng.pick(ANY);
        stock(c, sp, R, {
          gd: broadD(F.form),
          pig,
          clone: own ? s.clone + (pig === s.pig ? 0 : 7) : 0,
          fuse: own ? 1 : 0,
          overlap: own ? 0.3 : 0.15,
          habit: own ? s.habit : undefined,
          more: { tol: 1.8, hk: 1.25, tall: depthOf(c, F.form) },
        });
        continue;
      }
      let q = c;
      if (p > 0) {
        const j = 0.45;
        let x = c.x + rng.sym(j),
          y = c.y + rng.sym(j),
          z = c.z + rng.sym(j);
        const dd = rock(x, y, z);
        if (Math.abs(dd) > 0.5) continue;
        const qx = x - c.nx * dd,
          qy = y - c.ny * dd,
          qz = z - c.nz * dd;
        if (taken(qx, qy, qz)) continue;
        q = null;
        JX = qx;
        JY = qy;
        JZ = qz;
      }
      const fk = mix(1, DRESS.fine, fineOf(c));
      const free = q ? seats.free(q.x, q.y, q.z, gap * fk) : seats.free(JX, JY, JZ, gap * fk);
      if (free < gap * fk) continue;
      if (!q) q = Object.assign(Object.create(c), { x: JX, y: JY, z: JZ });
      const { s, edge } = st(c);
      const own = rng.chance(0.6 + 0.3 * edge);
      let sp = pickW(own ? MIXES[s.lead] : MIXES.any, rng);
      if (c.ny < -0.1 && (sp === 'staghorn' || sp === 'columnar' || sp === 'turbinaria'))
        sp = rng.pick(['porites', 'corymbose', 'hispid', 'pocillopora']);
      if (c.ny < -0.3) sp = rng.pick(['crust', 'porites', 'favites', 'lobophyllia']);
      else if (sp === 'crust' && c.ny < 0.4) sp = rng.pick(['favites', 'lobophyllia', 'corymbose', 'pocillopora']);
      const fm = SPECIES[SP[sp]].form;
      const R = Math.min(
        RMAX[sp] * mix(1, 0.85, fineOf(c)),
        fm === 'massive' && c.d < 12 ? 0.55 : 9,
        free + Rm * 0.4,
        Math.max(0.13, Rm * fk * s.size * clamp(Math.exp(rng.gauss() * 0.4), 0.55, 1.7) * (c.d > 30 ? 1.15 : 1)),
      );
      const pig = own ? (rng.chance(0.85) ? s.pig : s.alt) : rng.pick(ANY);
      stock(q, sp, sp === 'crust' ? Math.max(R, 0.5) : R, {
        pig,
        clone: own ? s.clone + (pig === s.pig ? 0 : 7) : 0,
        fuse: own ? 1 : 0,
        overlap: own ? 0.25 : 0.12,
        habit: own ? s.habit : undefined,
        gain: s.lead === 'sponge' && own ? 1.05 : 1,
        more:
          sp === 'crust'
            ? { hk: 2.5, tol: 1.2 }
            : {
                tol: 1.7,
                hk: 1.25,
                tall: depthOf(c, fm),
                head: c.d < 30 && fm === 'massive' && R > 0.25 ? charOf(sp, R, rng, c.d) : 0,
              },
      });
    }
  });
  {
    const fr = new Rng(hash(site.seed, 4242, 1));
    const lim = Math.max(budget, seats.spent + budget * DRESS.fill);
    const gaps = order(
      C.filter((c) => c.ny > -0.5 && c.ny < 2 && c.open > 0.12 && !taken(c.x, c.y, c.z)),
      (c) => c.rnd + c.w * 0.5 + c.open * 0.5 - c.d * 0.02,
    );
    for (const c of gaps) {
      if (seats.spent > lim) break;
      const free = seats.free(c.x, c.y, c.z, lean ? 0.25 : 0.12);
      if (free < (lean ? 0.25 : 0.12)) continue;
      const hmax = headroom(c.x, c.y, c.z, Math.min(9, sea - 0.5 - c.y));
      if (hmax < 0.12) continue;
      const s = st(c).s,
        cheap = lean || c.d > 32;
      let sp =
        c.ny < -0.2 ? fr.pick(['porites', 'favites', 'corymbose']) : pickW(cheap ? BROAD[s.lead] : MIXES[s.lead], fr);
      if (sp === 'crust') sp = 'favites';
      const F = SPECIES[SP[sp]],
        R = Math.min(RMAX[sp], free + 0.18, fr.range(lean ? 0.35 : 0.2, lean ? 0.6 : 0.4));
      seats.add({
        x: c.x,
        y: c.y,
        z: c.z,
        nx: c.nx,
        ny: c.ny,
        nz: c.nz,
        sp,
        R,
        dist: c.d,
        gd: cheap ? broadD(F.form) : Math.max(gdist(c, F.form), F.form === 'massive' ? 18 : 17),
        ao: 0.55 + 0.45 * c.ao,
        sky: sat(0.6 + c.sky * 0.7),
        expo: 0.7,
        clone: s.clone,
        seed: seedOf(c, 9000 + seats.list.length),
        hmax,
        tilt: F.form === 'massive' ? 0.85 : mix(0.85, 0.45, sstep(0.0, 0.8, c.ny)),
        habit: s.habit,
        wear: 0.2,
        fuse: 1,
        overlap: 0.25,
        pig: fr.chance(0.8) ? s.pig : s.alt,
        gain: DRESS.gain * fr.range(0.93, 1.07),
        jit: fr.sym(1),
        look: { occ: shadeOf(c), tip: 0.75 },
        tol: 1.8,
        hk: 1.25,
        tall: depthOf(c, F.form),
      });
    }
  }
  let nR = Math.round(area / 25);
  for (const c of live) {
    if (nR <= 0) break;
    if (c.lush > 0.6 || c.d > 36 || seats.free(c.x, c.y, c.z, 0.3) < 0.3) continue;
    if (c.ny > 0.45) {
      const q = seats.custom({
        x: c.x,
        y: c.y,
        z: c.z,
        nx: c.nx,
        ny: c.ny,
        nz: c.nz,
        sp: 'porites',
        R: 0.7,
        hh: 0.1,
        tilt: 1,
        dist: c.d,
        ao: 0.85,
        sky: 0.8,
        seed: seedOf(c, 8),
        foot: 0.5,
        den: 0,
        grow: { kind: 'rubble' },
        cost: 500,
        look: { occ: shadeOf(c), extra: [7.25, 0.5, 0.6, 0] },
      });
      q.pig = 3;
      q.gain = 1.0;
      nR--;
    } else if (c.rnd < 0.3) {
      if (
        stock(c, rng.pick(['pocillopora', 'favites', 'corymbose', 'crust']), rng.range(0.15, 0.3), {
          pig: rng.pick(ANY),
          clone: 0,
          fuse: 0,
        })
      )
        nR--;
    }
  }
  if (off.length) {
    const orr = new Rng(hash(site.seed, 5151, 2)),
      lim = seats.spent + Math.min(DRESS.offMax, off.length * per * DRESS.offPer);
    const L = order(
      off.filter((c) => c.ny > -0.4 && c.open > 0.2 && c.lush > 0.25),
      (c) => c.rnd + c.lush + c.w * 0.5,
    );
    for (const [Rm, gap] of [
      [0.6, 0.4],
      [0.42, 0.2],
    ])
      for (const c of L) {
        if (seats.spent > lim) break;
        const free = seats.free(c.x, c.y, c.z, gap);
        if (free < gap) continue;
        const s = st(c).s;
        let sp = pickW(orr.chance(0.75) ? BROAD[s.lead] : BROAD.any, orr);
        if (c.ny < -0.2) sp = 'corymbose';
        const F = SPECIES[SP[sp]],
          R = Math.min(
            RMAX[sp],
            free + Rm * 0.4,
            Math.max(0.25, Rm * s.size * clamp(Math.exp(orr.gauss() * 0.35), 0.6, 1.6)),
          );
        stock(c, sp, R, {
          gd: broadD(F.form),
          overlap: 0.25,
          more: sp === 'crust' ? { hk: 2.5, tol: 1.2 } : { tol: 1.8, hk: 1.25, tall: depthOf(c, F.form) },
        });
      }
  }
  const cap2 = Math.max(budget, seats.spent + Math.max(budget * 0.08, Math.min(4e4, back.length * per * 200)));
  for (const c of order(back, (c) => c.rnd + c.lush - c.d * 0.02)) {
    if (seats.spent > cap2) break;
    if (c.lush < 0.3 || c.ny < -0.35 || c.open < 0.3 || seats.free(c.x, c.y, c.z, 0.3) < 0.3) continue;
    const s = st(c).s,
      sp = pickW(rng.chance(0.8) ? BROAD[s.lead] : BROAD.any, rng),
      F = SPECIES[SP[sp]];
    stock(c, sp, Math.min(RMAX[sp], rng.range(0.35, 0.7)) * (F.form === 'massive' ? 0.8 : 1), {
      gd: broadD(F.form),
      more: sp === 'crust' ? { hk: 2.5, tol: 1.2 } : { tol: 1.7, hk: 1.25, tall: F.form === 'massive' ? 1 : 1.2 },
    });
  }
}

let shared = null;

export function growGroup(D, X, list, growBatch, { site, rock }) {
  const n = list.length,
    stock = [];
  for (let m = 0; m < n; m++) if (!list[m].custom) stock.push(m);
  const info = new Float32Array(n * 6),
    seen = new Float32Array(n * 6),
    looks = new Float32Array(n * LW);
  let base = null;
  if (stock.length) {
    const d = new Float32Array(stock.length * STRIDE),
      x = new Float32Array(stock.length * XW);
    stock.forEach((m, k) => {
      d.set(D.subarray(m * STRIDE, (m + 1) * STRIDE), k * STRIDE);
      x.set(X.subarray(m * XW, (m + 1) * XW), k * XW);
      if (list[m].gd) d[k * STRIDE + H.dist] = list[m].gd;
    });
    base = growBatch({ D: d, X: x });
    stock.forEach((m, k) => {
      info.set(base.info.subarray(k * 6, k * 6 + 6), m * 6);
      seen.set((base.seen || base.info).subarray(k * 6, k * 6 + 6), m * 6);
      looks.set(base.looks.subarray(k * LW, (k + 1) * LW), m * LW);
      looks[m * LW + 2] = 0;
      looks[m * LW + 3] = 0;
    });
    const byId = new Map();
    stock.forEach((m) => {
      const c = list[m];
      if (
        c.tall &&
        (c.F.form === 'branch' ||
          c.F.form === 'hispid' ||
          c.F.form === 'corymb' ||
          c.F.form === 'bush' ||
          (c.F.form === 'massive' && c.tall > 1.01))
      )
        byId.set(D[m * STRIDE + H.id], c);
    });
    if (byId.size) {
      const F = new Float32Array(base.v),
        W = new Uint32Array(base.v);
      let last = -1,
        c = null;
      for (let e = 0; e < F.length; e += 8) {
        const id = W[e + 7] & 0xffff;
        if (id !== last) {
          last = id;
          c = byId.get(id);
          if (c && c.hmax < c.hh * c.tall) c = null;
        }
        if (!c) continue;
        const h = (F[e] - c.x) * c.ax + (F[e + 1] - c.y) * c.ay + (F[e + 2] - c.z) * c.az;
        if (h <= 0) continue;
        const k = h * (c.tall - 1);
        F[e] += c.ax * k;
        F[e + 1] += c.ay * k;
        F[e + 2] += c.az * k;
      }
    }
  }
  if (stock.length && list[stock[0]].dist < 26)
    slimLimbs({ F: new Float32Array(base.v), S: new Int8Array(base.v), I: base.i }, 0, base.i.length, 0.85);
  const M = shared || (shared = new Mesh(1 << 15));
  M.nv = 0;
  M.ni = 0;
  const ms = base ? base.ms : {},
    pre = [];
  for (let m = 0; m < n; m++) {
    const c = list[m];
    if (!c.custom) continue;
    const id = D[m * STRIDE + H.id];
    if (c.part) {
      info.set(c.rec, m * 6);
      seen.set(c.rec, m * 6);
      if (c.mesh) {
        const W = new Uint32Array(c.mesh.v);
        for (let e = 7; e < W.length; e += 8) W[e] = (W[e] + id) >>> 0;
        pre.push(c.mesh);
        ms['mon.giant'] = (ms['mon.giant'] || 0) + (c.mesh.ms.giant || 0);
      }
      continue;
    }
    const v0 = M.nv,
      t0 = performance.now();
    if (c.grow.kind === 'tables') {
      M.col = id;
      M.canopy = 0;
      M.fade = 0;
      M.extra = 0;
      M.soft = 0;
      growTables(M, c.grow.P, c.grow.d, c.seed, rock);
    } else growForm(M, c, id, rock);
    const key = 'mon.' + c.grow.kind;
    ms[key] = (ms[key] || 0) + performance.now() - t0;
    let x0 = 1e9,
      y0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      y1 = -1e9,
      z1 = -1e9;
    for (let i = v0 * 8, e = M.nv * 8; i < e; i += 8) {
      const F = M.F;
      if (F[i] < x0) x0 = F[i];
      if (F[i] > x1) x1 = F[i];
      if (F[i + 1] < y0) y0 = F[i + 1];
      if (F[i + 1] > y1) y1 = F[i + 1];
      if (F[i + 2] < z0) z0 = F[i + 2];
      if (F[i + 2] > z1) z1 = F[i + 2];
    }
    const e =
      M.nv > v0
        ? [c.hh, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2, 0]
        : [c.hh, c.x, c.y, c.z, c.R, 0];
    info.set(e, m * 6);
    seen.set(e, m * 6);
  }
  let vb = M.nv * 32,
    ni = M.ni;
  if (base) {
    vb += base.v.byteLength;
    ni += base.i.length;
  }
  for (const p of pre)
    if (p) {
      vb += p.v.byteLength;
      ni += p.i.length;
    }
  const v = new Uint8Array(vb),
    idx = new Uint32Array(ni);
  let vo = 0,
    io = 0;
  if (base) {
    v.set(new Uint8Array(base.v), 0);
    idx.set(base.i, 0);
    vo = base.v.byteLength;
    io = base.i.length;
  }
  v.set(M.U.subarray(0, M.nv * 32), vo);
  {
    const off = vo / 32,
      I = M.I;
    for (let k = 0, e = M.ni; k < e; k++) idx[io + k] = I[k] + off;
  }
  vo += M.nv * 32;
  io += M.ni;
  for (const p of pre) {
    if (!p) continue;
    v.set(new Uint8Array(p.v), vo);
    const off = vo / 32,
      I = p.i;
    for (let k = 0; k < I.length; k++) idx[io + k] = I[k] + off;
    vo += p.v.byteLength;
    io += I.length;
  }
  return { v: v.buffer, i: idx, info, seen, looks, ms };
}
