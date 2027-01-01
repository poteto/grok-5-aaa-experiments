import { soft as __hr_soft } from '../../../../heir/plant/lean.js';

import { add, sub, mul, mad, dot, cross, dist, norm, mix3, clamp, mix, ss, D2R, UP, rng, tab, perp } from './vec.js';
import { SPECIES, BANK, M_STEM, M_CANE, M_FIBRE } from './species.js';
import { Buf, TESS, emit, tube, winder, xform } from './mesh.js';
import { tag, phaseOf, part } from '../botgrow.js';

const GOLD = 137.5 * D2R,
  TAU = Math.PI * 2;

export const FORMS = {
  kentia: [
    { name: 'classic', vig: 1.0, n: 0, lift: 0, lean: 1.5, wear: 0.25, dead: 0, mat: 0, tint: [1, 1, 1], spear: 1 },
    {
      name: 'vigorous',
      vig: 1.1,
      n: 2,
      lift: 3,
      lean: 2.5,
      wear: 0.1,
      dead: 0,
      mat: 0.05,
      tint: [0.95, 1.0, 1.04],
      spear: 1,
      girth: 1.1,
    },
    {
      name: 'leaning',
      vig: 0.97,
      n: -1,
      lift: -4,
      lean: 7,
      wear: 0.6,
      dead: 1,
      mat: 0.05,
      tint: [1.05, 1.0, 0.95],
      spear: 0,
      bend: 1,
    },
    {
      name: 'upright',
      vig: 0.92,
      n: 1,
      lift: 7,
      lean: 2,
      wear: 0.3,
      dead: 0,
      mat: -0.05,
      tint: [1.03, 1.04, 1.0],
      spear: 1,
      girth: 0.92,
    },
    {
      name: 'young',
      vig: 1.0,
      n: -2,
      lift: 4,
      lean: 1,
      wear: 0,
      dead: 0,
      mat: -0.4,
      tint: [1.08, 1.08, 1.02],
      spear: 1,
      stems: 2,
      young: 1,
    },
    {
      name: 'old',
      vig: 1.06,
      n: 3,
      lift: -6,
      lean: 4,
      wear: 1,
      dead: 2,
      mat: 0.35,
      tint: [1.02, 0.95, 0.96],
      spear: 0,
      girth: 1.2,
      old: 1,
      spikes: 1,
    },
  ],
  areca: [
    { name: 'classic', vig: 1.0, n: 0, canes: 8, spread: 1, wear: 0.25, dead: 0, mat: 0, tint: [1, 1, 1], low: 0.58 },
    {
      name: 'full',
      vig: 1.05,
      n: 0,
      canes: 9,
      spread: 1.15,
      wear: 0.2,
      dead: 0,
      mat: 0.05,
      tint: [0.96, 1.0, 1.04],
      low: 0.54,
    },
    {
      name: 'open',
      vig: 1.0,
      n: 0,
      canes: 7,
      spread: 1.3,
      wear: 0.6,
      dead: 1,
      mat: 0.05,
      tint: [1.06, 1.0, 0.94],
      low: 0.62,
      dying: 1,
    },
    {
      name: 'slender',
      vig: 0.93,
      n: 0,
      canes: 7,
      spread: 0.8,
      wear: 0.3,
      dead: 0,
      mat: 0,
      tint: [1.02, 1.03, 1.0],
      low: 0.64,
    },
    {
      name: 'young',
      vig: 1.0,
      n: -1,
      canes: 6,
      spread: 1.1,
      wear: 0,
      dead: 0,
      mat: -0.4,
      tint: [1.06, 1.08, 1.02],
      low: 0.55,
      young: 1,
    },
    {
      name: 'old',
      vig: 1.05,
      n: 1,
      canes: 10,
      spread: 1.2,
      wear: 1,
      dead: 2,
      mat: 0.35,
      tint: [1.04, 0.96, 0.95],
      low: 0.55,
      old: 1,
      dying: 1,
    },
  ],
};

export const BUDGET = { kentia: [34000, 8000, 2000], areca: [60000, 12000, 2600] };

function choose(lib, sp, age, r, o) {
  let best = null,
    bs = 1e9;
  for (const f of lib) {
    if (f.sp !== sp || f.dead) continue;
    if (!!f.small !== !!o.small) continue;
    if (!!f.worn !== !!o.worn) {
      if (!(o.worn && o.small)) continue;
    }
    if ((f.deep && !o.deep) || f.hero || !!f.open !== !!o.open) continue;
    const s = Math.abs(f.age - age) + r() * 0.14 + (o.used.has(f.id) ? 0.12 : 0) + (o.deep && !f.deep ? o.deep : 0);
    if (s < bs) {
      bs = s;
      best = f;
    }
  }
  return best;
}

export function plan(lib, c) {
  const r = rng(c.seed || 1),
    n = c.n,
    out = [],
    used = new Set(),
    byId = (id) => lib.find((f) => f.id === id);
  const yaw = c.yaw ?? r() * TAU,
    dirn = r() < 0.5 ? 1 : -1,
    a0 = c.a0 ?? 0.05,
    a1 = c.a1 ?? 0.92;
  const nWorn = Math.round((c.wear || 0) * 2.4 + r() * 0.4);
  for (let i = 0; i < n; i++) {
    const k = n > 1 ? i / (n - 1) : 0.5,
      age = clamp(a0 + (a1 - a0) * Math.pow(k, c.ak || 1) + r.s() * 0.03);
    const fx = c.fixed?.find((f) => f.slot === i);
    const worn = i >= n - nWorn || (nWorn > 1 && i === n - 4);
    const gd = !fx && c.guide ? c.guide[i] : null;
    let F = fx
      ? byId(fx.id)
      : choose(lib, c.sp, age, r, { small: c.small, worn: worn && !c.small, used, deep: c.deep, open: c.open });
    if (!F) F = choose(lib, c.sp, age, r, { small: c.small, used, open: c.open });
    used.add(F.id);
    const L =
      fx?.L ||
      c.L *
        (0.9 + 0.14 * Math.sin(Math.PI * Math.min(1, k * 1.15 + 0.1))) *
        r.r(0.95, 1.05) *
        (c.young ? 1 - 0.15 * k : 1);
    const y0 = yaw + i * GOLD * dirn + r.s() * 0.07;
    const tilt0 = ((c.lift || 0) * (0.4 + 0.6 * k) + r.s() * 3) * D2R;
    const place = (y, sc, mirror, tilt) => {
      const o = (c.out ?? 0.02) * (0.3 + 0.9 * k);
      return {
        F,
        at: [c.at[0] + Math.cos(y) * o, c.at[1] - (c.drop ?? 0.1) * k + (fx?.dy || 0), c.at[2] + Math.sin(y) * o],
        yaw: y,
        sc,
        mirror,
        tilt,
        age: fx ? F.age : age,
        fx,
        k,
      };
    };
    let best = place(fx ? fx.yaw * D2R : y0, L / F.L, fx ? !!fx.mirror : r() < 0.5, fx ? (fx.tilt || 0) * D2R : tilt0);
    if (gd) {
      const cands = lib.filter(
        (f) =>
          f.sp === c.sp &&
          !f.dead &&
          !f.worn &&
          !f.hero &&
          !f.open &&
          !!f.small === !!c.small &&
          Math.abs(f.age - age) < 0.4,
      );
      if (!cands.includes(F)) cands.push(F);
      let bs = 1e9;
      const m0 = best.mirror,
        sc = (gd.L || L) / F.L;
      for (const G of cands)
        for (const dy of [0, 0.2, -0.2]) {
          const q = place(gd.yaw + dy, (gd.L || L) / G.L, m0, tilt0 * 0.5);
          q.F = G;
          const X = xform(q.at, q.yaw, q.sc, q.mirror, q.tilt);
          let s = 0;
          for (const [t, o] of gd.pts) {
            const j = Math.round(t * G.K) * 3,
              w = X.p(G.R[j], G.R[j + 1], G.R[j + 2]);
            s += dist(w, o);
          }
          s = (s / (gd.L || L)) * 6 + Math.abs(G.age - age) * 1.5 + (used.has(G.id) ? 0.5 : 0) + r() * 0.3;
          if (s < bs) {
            let cc = 0;
            if (c.cost) {
              const A = G.probes;
              for (let j = 0; j < A.length; j += 6) cc += c.cost(X.p(A[j], A[j + 1], A[j + 2]));
            }
            s += cc;
            if (s < bs) {
              bs = s;
              best = q;
              q.cc = cc;
            }
          }
        }
      if (best.cc > (c.give ?? 16) * 0.6) continue;
      used.add(best.F.id);
    } else if (!fx && (c.cost || c.prefer)) {
      let bs = 1e9;
      const m0 = best.mirror;
      const merit = (q) => {
        let s = 0;
        if (c.cost) {
          const X = xform(q.at, q.yaw, q.sc, q.mirror, q.tilt),
            A = q.F.probes;
          for (let j = 0; j < A.length; j += 3) s += c.cost(X.p(A[j], A[j + 1], A[j + 2]));
        }
        if (c.prefer) s -= c.prefer(Math.cos(q.yaw), Math.sin(q.yaw), q);
        for (const o of out) {
          const d = Math.abs(Math.atan2(Math.sin(o.yaw - q.yaw), Math.cos(o.yaw - q.yaw)));
          if (d < 0.45 && Math.abs(o.k - q.k) < 0.45) s += (0.45 - d) * 5;
        }
        return s;
      };
      for (const dy of [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.6, -1.6, 2.3, -2.3, 3.1]) {
        for (const kk of c.cost ? [1, 0.85] : [1]) {
          const q = place(y0 + dy, (L / F.L) * kk, m0, tilt0);
          const s = merit(q) + Math.abs(dy) * (c.cost ? 1.0 : 0.8) + (1 - kk) * 8;
          if (s < bs) {
            bs = s;
            best = q;
          }
          if (s < (c.good ?? 1)) break;
        }
        if (bs < (c.good ?? 1)) break;
      }
      if (c.cost && bs > (c.give ?? 16)) continue;
    }
    if (c.face && best.F.twist > 15 && (!fx || fx.mirror == null)) {
      const sx = -Math.sin(best.yaw),
        sz = Math.cos(best.yaw);
      if (fx || r() < 0.75) best.mirror = sx * c.face[0] + sz * c.face[1] < 0;
    }
    out.push(best);
  }
  for (const q of out) {
    q.X = xform(q.at, q.yaw, q.sc, q.mirror, q.tilt);
  }
  return out;
}

function topOf(F) {
  let t = -1e9;
  for (const q of F) {
    const A = q.F.probes;
    for (let j = 0; j < A.length; j += 3) t = Math.max(t, q.X.p(A[j], A[j + 1], A[j + 2])[1]);
    for (let j = 0; j <= q.F.K; j += 2) t = Math.max(t, q.X.p(q.F.R[j * 3], q.F.R[j * 3 + 1], q.F.R[j * 3 + 2])[1]);
  }
  return t;
}
function shift(F, d) {
  for (const q of F) {
    q.at = add(q.at, d);
    q.X = xform(q.at, q.yaw, q.sc, q.mirror, q.tilt);
  }
}

export class Field {
  constructor(lo, hi, cell) {
    this.lo = lo;
    this.c = cell;
    this.n = [0, 1, 2].map((j) => Math.max(2, Math.ceil((hi[j] - lo[j]) / cell) + 1));
    this.A = new Float32Array(this.n[0] * this.n[1] * this.n[2]);
    this.D = new Float32Array(this.A.length).fill(-1);
  }
  idx(x, y, z) {
    const i = Math.floor((x - this.lo[0]) / this.c),
      j = Math.floor((y - this.lo[1]) / this.c),
      k = Math.floor((z - this.lo[2]) / this.c);
    return i < 0 || j < 0 || k < 0 || i >= this.n[0] || j >= this.n[1] || k >= this.n[2]
      ? -1
      : (k * this.n[1] + j) * this.n[0] + i;
  }
  add(p, a) {
    const i = this.idx(p[0], p[1], p[2]);
    if (i >= 0) this.A[i] += a;
  }
  depth(p) {
    const i0 = this.idx(p[0], p[1], p[2]);
    if (i0 < 0) return 0;
    if (this.D[i0] >= 0) return this.D[i0];
    let s = this.A[i0] * 0.5;
    const c = this.c;
    for (const d of DIRS)
      for (let i = 1; i <= 5; i++) {
        const q = this.idx(p[0] + d[0] * c * i, p[1] + d[1] * c * i, p[2] + d[2] * c * i);
        if (q >= 0) s += this.A[q] * d[3];
      }
    return (this.D[i0] = s / (c * c));
  }
  soft(p) {
    return __hr_soft(this, p[0], p[1], p[2]);
  }
  soft0(p) {
    const c = this.c,
      x = (p[0] - this.lo[0]) / c - 0.5,
      y = (p[1] - this.lo[1]) / c - 0.5,
      z = (p[2] - this.lo[2]) / c - 0.5;
    const i = Math.floor(x),
      j = Math.floor(y),
      k = Math.floor(z),
      fx = x - i,
      fy = y - j,
      fz = z - k;
    let s = 0;
    for (let b = 0; b < 8; b++) {
      const a = b & 1,
        bb = (b >> 1) & 1,
        cc = b >> 2,
        w = (a ? fx : 1 - fx) * (bb ? fy : 1 - fy) * (cc ? fz : 1 - fz);
      if (w > 0.001)
        s +=
          w *
          this.depth([
            this.lo[0] + (i + a + 0.5) * c,
            this.lo[1] + (j + bb + 0.5) * c,
            this.lo[2] + (k + cc + 0.5) * c,
          ]);
    }
    return s;
  }
}
const DIRS = [
  [0, 1, 0, 1.4],
  [0.7, 0.7, 0, 1],
  [-0.7, 0.7, 0, 1],
  [0, 0.7, 0.7, 1],
  [0, 0.7, -0.7, 1],
  [0.95, 0.2, 0.2, 0.5],
  [-0.95, 0.2, -0.2, 0.5],
  [0.2, 0.2, -0.95, 0.5],
  [-0.2, 0.2, 0.95, 0.5],
];

function fieldOf(crowns, L) {
  const pts = [];
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const c of crowns)
    for (const q of c.F) {
      if (q.F.dead) continue;
      const F = q.F,
        a = q.sc * q.sc;
      for (let i = 0; i < F.leaves.length; i += 2) {
        const l = F.leaves[i],
          w = l.l * l.w * 0.74 * a;
        for (const k of [4, 9]) {
          const o = l.o + k * 3,
            p = q.X.p(F.P[o], F.P[o + 1], F.P[o + 2]);
          pts.push(p, w);
          for (let j = 0; j < 3; j++) {
            if (p[j] < lo[j]) lo[j] = p[j];
            if (p[j] > hi[j]) hi[j] = p[j];
          }
        }
      }
    }
  const cell = clamp(L * 0.16, 0.12, 0.4);
  const f = new Field(
    lo.map((v) => v - cell),
    hi.map((v) => v + cell),
    cell,
  );
  for (let i = 0; i < pts.length; i += 2) f.add(pts[i], pts[i + 1]);
  let s = 0,
    n = 0;
  for (let i = 0; i < pts.length; i += 14) {
    s += f.depth(pts[i]);
    n++;
  }
  f.mean = n ? s / n : 1;
  return f;
}

export function frondCol(sp, tint, age, f = 0, ol = 0) {
  const P = SPECIES[sp],
    y = 1 - ss(0, 0.4, age),
    o = ss(0.6, 1, age);
  const a = clamp(f + 0.7 * y - 0.35 * o, -1, 1),
    k = a > 0 ? a * 0.75 : a;
  return [
    P.alb[0] * (1 + 0.06 * o) * tint[0] * 2 ** (0.42 * k + 0.14 * ol),
    P.alb[1] * (1 - 0.04 * o) * tint[1] * 2 ** (0.34 * k - 0.08 * ol),
    P.alb[2] * tint[2] * 2 ** (0.14 * k + 0.2 * ol),
  ];
}
const q16 = (v) => Math.round(clamp(v) * 16) / 16;

function detail(crowns, budget, lod) {
  let nl = 0,
    nf = 0;
  for (const c of crowns)
    for (const q of c.F) {
      nl += q.F.leaves.length;
      nf++;
    }
  const range = [
    [0, 3],
    [crowns[0]?.open ? 2 : 3, 6],
    [6, 7],
  ][lod] || [3, 6];
  for (let i = range[0]; i <= range[1]; i++) {
    const t = TESS[i],
      cost = nl * t.tris + nf * t.rtris;
    if (cost <= budget * 1.08) return { tess: t, keep: 1 };
  }
  const t = TESS[range[1]];
  return { tess: t, keep: clamp((budget - nf * t.rtris) / (nl * t.tris), lod === 2 ? 0.2 : 0.33, 1) };
}

function emitCrown(B, c, env) {
  const P = SPECIES[c.sp],
    r = rng((c.seed || 1) + 77),
    f = env.field;
  const crown = [c.at[0], c.at[1] - 0.15 * c.L, c.at[2]];
  const tint = c.tint || env.tint;
  const cf = (c.fresh || 0) + r.s() * 0.3,
    co = (c.olive || 0) + r.s() * 0.5;
  for (const q of c.F) {
    const dead = !!q.F.dead,
      dying = q.dying;
    const v = 1 + r.s() * 0.1,
      fr = cf + r.s() * 0.75,
      ol = co + r.s() * 0.8,
      fg = r.s() * 0.18;
    let col = dead ? mul(P.dead, r.r(0.85, 1.1)) : mul(frondCol(c.sp, tint, q.age, fr, clamp(ol, -1, 1)), v);
    if (dying) col = [0.13, 0.105, 0.03];
    const tr = dead
      ? 0.2
      : q16(
          0.6 *
            (q.age < 0.45 ? mix(1.35, 1, q.age / 0.45) : mix(1, 0.75, (q.age - 0.45) / 0.55)) *
            (1 + r.s() * 0.1 - fr * 0.1),
        );
    const tg = tag(P.cls, env.id, Math.floor(r() * 16) / 16);
    const ao = (p, s, u) => {
      const d = f.soft(p),
        rad = Math.hypot(p[0] - crown[0], p[2] - crown[2]) / c.L;
      let g = -0.85 * Math.log((d + 0.4) / (f.mean + 0.4));
      g +=
        0.5 * (ss(0, 0.7, s) - 0.7) + 0.5 * (ss(0.05, 0.65, rad) - 0.7) - 0.45 * (q.k - 0.4) + fg + (q.fx?.gain || 0);
      g = g < 0 ? g * 1.25 : 0.6 * Math.tanh(g / 0.6);
      return clamp(env.ao + 0.25 * clamp(g, -2.4, 0.6));
    };
    const stem = dead
      ? mul(P.dead, 0.9)
      : dying
        ? [0.14, 0.11, 0.035]
        : P.stem.map((x, j) => x * tint[j] * (env.stemK || 1));
    const stem2 = dead || dying ? stem : P.stem2.map((x, j) => x * tint[j]);
    emit(B, dying ? dyingOf(q.F) : q.F, {
      X: q.X,
      tess: q.fx?.tess != null ? TESS[q.fx.tess] : env.tess,
      keep: (q.fx?.tess != null ? 1 : env.keep) * (dead ? 0.8 : 1),
      col,
      stem,
      stem2,
      ao,
      wind: c.wind,
      tag: tg,
      age: dead || dying ? 1 : q16(q.age),
      tr,
      crown,
      crownK: dead ? 0 : 0.15,
      blend: dead ? 0.2 : env.lod === 0 ? 0.45 : 0.55,
      salt: Math.floor(r() * 8),
      lvar: 0.05,
      wsc: c.wsc || 1,
      floor: 0.04,
      rsc: c.rsc,
    });
  }
}
const DYING = new WeakMap();
function dyingOf(F) {
  let d = DYING.get(F);
  if (!d) {
    const leaves = F.leaves.map((l, i) => ({ ...l, strip: BANK.dying[0] + (Math.floor(i / 4) % BANK.dying[1]) }));
    d = { ...F, dead: 1, leaves, ranks: [leaves.filter((l) => l.sd > 0), leaves.filter((l) => l.sd < 0)] };
    DYING.set(F, d);
  }
  return d;
}

function spear(B, at, h, r, col, wind, e, lod, rr) {
  const a = rr() * TAU,
    pts = [],
    n = lod ? 4 : 7;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push([at[0] + Math.cos(a) * 0.05 * h * t * t, at[1] - 0.05 + h * t, at[2] + Math.sin(a) * 0.05 * h * t * t]);
  }
  tube(B, pts, (t) => r * (1 - 0.9 * t * t) * (t < 0.3 ? 1 : 1.15), {
    rc: lod ? 4 : 6,
    col,
    ao: () => 0.8,
    wind: (t) => wind(t * 0.6),
    e,
  });
}

function sheath(B, base, az, R, H, peel, wrap, col, col2, e, wind, n, ao = 0.8) {
  B.need((n + 1) * (n + 1));
  const b0 = B.n;
  for (let j = 0; j <= n; j++) {
    const v = j / n,
      w = wrap * mix(1, 0.15, Math.pow(v, 0.9));
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * 2 - 1,
        a = az + s * w,
        c = Math.cos(a),
        sn = Math.sin(a);
      const rr = R * (1.03 + peel * v * v + (1 - Math.abs(s)) * 0.15 * v);
      const k = mix(0.8, 1.12, v) * (1 - 0.15 * Math.abs(s));
      B.v(
        [base[0] + c * rr, base[1] + H * v * (1 - 0.25 * Math.abs(s)), base[2] + sn * rr],
        norm([c, -peel * 0.5, sn]),
        s * w * R,
        v * H,
        mul(mix3(col, col2, v), k),
        ao,
        wind,
        e,
      );
    }
  }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = b0 + j * (n + 1) + i,
        b = a + 1,
        c = a + n + 1,
        d = c + 1;
      B.t(a, c, b);
      B.t(b, c, d);
    }
}
function fibres(B, ctr, R, H, count, r, wind, e, col) {
  for (let i = 0; i < count; i++) {
    const a = r() * TAU,
      y = (r() - 0.5) * H,
      L = R * r.r(0.8, 2.2),
      da = r.s() * 0.5,
      w = 0.0025 + r() * 0.003,
      out = R * r.r(0.1, 0.5),
      c = mul(col, r.r(0.7, 1.25));
    B.need(5);
    const b = B.n;
    for (let j = 0; j < 3; j++) {
      const t = j / 2,
        an = a + da * t,
        rr = R * 1.1 + out * t * (1.4 - 0.6 * t),
        dx = Math.cos(an),
        dz = Math.sin(an),
        q = [ctr[0] + dx * rr, ctr[1] + y - L * t, ctr[2] + dz * rr];
      if (j < 2)
        for (const sg of [-1, 1])
          B.v([q[0] + dz * w * sg, q[1], q[2] - dx * w * sg], [dx, 0, dz], 0.5 + sg * 0.5, t, c, 0.75, wind, e);
      else B.v(q, [dx, 0, dz], 0.5, 1, c, 0.75, wind, e);
    }
    B.t(b, b + 1, b + 2);
    B.t(b + 1, b + 3, b + 2);
    B.t(b + 2, b + 3, b + 4);
  }
}

function roots(B, foot, R, count, r, col, e) {
  for (let i = 0; i < count; i++) {
    const a = r() * TAU,
      h = R * r.r(0.2, 1.0),
      o = R * r.r(1.5, 2.3),
      c = Math.cos(a),
      s = Math.sin(a),
      rr = R * r.r(0.07, 0.12);
    const P = (d, y) => [foot[0] + c * d, foot[1] + y, foot[2] + s * d];
    tube(
      B,
      [P(R * 0.9, h), P(R * 1.35, h * 0.75), P((R * 1.35 + o) / 2, h * 0.3), P(o, -0.03)],
      (t) => rr * (1 - 0.4 * t),
      { rc: 4, col: mul(col, r.r(0.8, 1.2)), ao: () => 0.8, e, metric: true },
    );
  }
}

export function kentiaSize(h, form) {
  const mat = clamp(ss(1.3, 5.5, h) * 0.85 + 0.1 + (form.mat || 0));
  const L =
    Math.min(
      h * mix(0.92, 0.66, ss(1.5, 3, h)),
      tab([
        [1, 0.92],
        [1.5, 1.35],
        [2.5, 1.75],
        [3.5, 2.05],
        [4.5, 2.35],
        [6, 2.7],
        [9, 3.1],
      ]),
    ) * (form.vig || 1);
  return { mat, L };
}

function kentia(lib, o) {
  const form = o.form,
    r = rng(o.seed * 7919 + 13),
    h = o.height,
    lod = o.lod,
    fit = o.fit || {};
  let { mat, L } = kentiaSize(h, form);
  if (fit.L) L = fit.L;
  const P = SPECIES.kentia,
    phase = phaseOf(o.seed),
    id = (o.seed * 7) % 32;
  const tint = (fit.tint || form.tint).map((v, j) => v * (1 + r.s() * 0.03));
  const stems = fit.stems ?? (form.stems && h < 3.2 ? form.stems : 1);
  const crowns = [];
  const la = r() * TAU;
  for (let s = 0; s < stems; s++) {
    const main = s === 0,
      hs = main ? h : h * 0.72,
      Ls = main ? L : L * 0.78;
    const n = Math.round(
      clamp(
        (fit.n ?? Math.max(mix(6, 13, mat) + form.n * 0.8, mix(5.5, 8, ss(1.5, 3.5, hs)))) * (main ? 1 : 0.75),
        5,
        18,
      ),
    );
    const R = clamp(0.022 + 0.0115 * hs + 0.012 * mat, 0.02, 0.11) * (form.girth || 1);
    const small = fit.small ?? (Ls < 1.4 || (form.young && Ls < 1.75));
    const c = {
      sp: 'kentia',
      at: [0, 0, 0],
      L: Ls,
      n,
      seed: o.seed * 131 + s * 17,
      small,
      wear: fit.wear ?? form.wear,
      lift: (form.lift || 0) + (fit.lift || 0) + (hs < 2 ? 3 : 0),
      out: R * 0.7,
      drop: Math.min(R * 4, Ls * 0.14),
      young: form.young,
      a0: form.old ? 0.12 : 0.04,
      a1: form.young ? 0.8 : mix(0.9, 0.98, mat),
      ak: fit.cost ? 1 : 1.1,
      yaw: fit.yaw,
      rsc: fit.cost ? 1 : 1.15,
      open: !fit.cost,
    };
    let F = plan(lib, c);
    const up = topOf(F);
    let th = fit.trunk ?? Math.max(0.1 + R, hs - up);
    if (!fit.trunk && hs - up < 0.12) {
      const k = (hs - 0.12) / up;
      c.L *= k;
      F = plan(lib, c);
      th = Math.max(0.08, hs - topOf(F));
    }
    const ang = main ? la : la + 2.5 + s,
      off = main ? Math.tan((form.lean || 0) * D2R) * th : 0.12 + 0.12 * th;
    const foot = main ? [0, 0, 0] : [Math.cos(ang) * R * 2.2, 0, Math.sin(ang) * R * 2.2];
    let top = [foot[0] + Math.cos(ang) * off, th, foot[2] + Math.sin(ang) * off];
    if (fit.top) top = fit.top;
    c.at = top;
    if (fit.cost || fit.fixed || fit.prefer) {
      Object.assign(c, {
        cost: fit.cost,
        fixed: fit.fixed,
        prefer: fit.prefer,
        face: fit.face,
        give: fit.give,
        guide: fit.guide,
        deep: fit.deep,
        wsc: fit.wsc,
      });
      F = plan(lib, c);
    } else shift(F, top);
    const nd = fit.dead ?? (main && th > 0.7 ? form.dead : 0);
    const deads = lib.filter((f) => f.sp === 'kentia' && f.dead);
    for (let i = 0; i < nd; i++) {
      const D = deads[(i + o.seed) % deads.length],
        y = fit.deadYaw ?? r() * TAU,
        sc = Math.min(c.L * 0.85, ((th - 0.15) / -D.bot) * 1.05) / D.L;
      if (sc * D.L < 0.5) continue;
      const at = [top[0] + Math.cos(y) * R, top[1] - c.drop - R * 0.5 - i * R, top[2] + Math.sin(y) * R],
        q = { F: D, at, yaw: y, sc, mirror: r() < 0.5, tilt: 0, age: 1, k: 1 };
      q.X = xform(at, y, sc, q.mirror, 0);
      F.push(q);
    }
    Object.assign(c, { F, R, foot, th, main });
    crowns.push(c);
  }
  const field = fieldOf(crowns, L);
  const budget = fit.budget || BUDGET.kentia[lod] * clamp(0.75 + h * 0.08, 0.85, 1.25);
  const det = detail(crowns, budget * 0.92, lod);
  const env = { field, ...det, tint, id, ao: 0.84, lod };
  const LB = new Buf(Math.ceil(budget * 0.9)),
    BB = new Buf(1024);
  const rnd = r();
  for (const c of crowns) {
    const { R, th, foot } = c,
      top = c.at,
      base = 0.08 * ss(0.5, 3, th);
    c.wind = winder(phase, base);
    const tw = (t) => (c.wind(0)[0] > 0 ? [(0.7 * Math.round(base * t * 32)) / 32, phase, 0, 0.6] : [0, phase, 0, 0.6]);
    const sink = 0.06,
      len_ = th + sink,
      seg = lod === 0 ? clamp(Math.round(len_ / 0.08), 8, 48) : lod === 1 ? clamp(Math.round(len_ / 0.25), 5, 14) : 4;
    const pts = [],
      bx = -(top[2] - foot[2]),
      bz = top[0] - foot[0],
      bend = form.bend ? 0.5 : 0.15;
    for (let i = 0; i <= seg; i++) {
      const t = lod < 2 ? Math.pow(i / seg, 1.25) : i / seg,
        e = t * (1.5 - 0.5 * t),
        w = Math.sin(t * Math.PI) * bend;
      pts.push([mix(foot[0], top[0], e) + bx * w, mix(-sink, top[1] + R * 0.3, t), mix(foot[2], top[2], e) + bz * w]);
    }
    const grey = mix3([0.062, 0.078, 0.042], [0.085, 0.088, 0.062], ss(0.4, 1, mat)),
      grn = [0.054, 0.076, 0.036];
    const flare = 0.35 + 0.35 * mat;
    const rad = (t, m) =>
      R *
      (1.05 - 0.12 * t) *
      (1 + flare * Math.exp(-Math.max(0, m - sink * 0.6) / (R * 1.7))) *
      (1 + 0.15 * ss(0.85, 1, t));
    tube(BB, pts, rad, {
      rc: [14, 8, 5][lod],
      metric: true,
      slope: true,
      lobe:
        lod === 0
          ? (a, m) => 0.12 * Math.exp(-m / (R * 2.5)) * (Math.sin(a * 5 + rnd * 9) * 0.6 + Math.sin(a * 3 + 1) * 0.4)
          : null,
      col: (t, m) => mix3(mix3([0.07, 0.062, 0.05], grey, ss(0, 0.35, m)), grn, ss(0.25, 0.95, t) * 0.9),
      ao: (p, t) => mix(0.82, 0.97, ss(0, 0.3, t)) - 0.1 * ss(0.8, 1, t),
      wind: tw,
      e: (t, m) => [t > 0.85 ? 3 : 1, 0.15 * (1 - ss(0, 0.8, m)), 0.1, rnd],
    });
    if (lod === 0 && mat > 0.3) roots(BB, foot, R, 9, r, [0.075, 0.062, 0.048], [0, 0, 0.2, rnd]);
    const w0 = tw(1),
      sH = Math.min(R * 4.5 + 0.04, th * 0.9 + R),
      nS = [9, 5, 0][lod];
    for (let i = 0; i < nS; i++) {
      const k = i / nS,
        y = top[1] - sH * mix(1.25, 0.55, k);
      sheath(
        BB,
        [top[0], y, top[2]],
        i * GOLD + rnd * 6,
        R * (1.12 - 0.08 * k),
        sH * mix(0.7, 0.85, k),
        mix(0.55, 0.2, k),
        1.5,
        mix3([0.075, 0.06, 0.042], grn, ss(0.3, 0.9, k)),
        mix3([0.095, 0.078, 0.055], grn, ss(0.2, 0.8, k)),
        [k < 0.5 ? 2 : 3, 0, 0.1, rnd],
        w0,
        lod ? 2 : 4,
        0.85,
      );
    }
    if (lod === 0)
      fibres(
        LB,
        [top[0], top[1] - sH * 0.4, top[2]],
        R * 1.25,
        sH * 0.6,
        40 + Math.round(30 * (form.wear || 0)),
        r,
        w0,
        [M_FIBRE, 1, tag(1, id, 0.5), 0.1],
        [0.13, 0.095, 0.06],
      );
    tube(
      LB,
      [
        [top[0], top[1] - c.drop - R, top[2]],
        [top[0], top[1] - c.drop * 0.4, top[2]],
        [top[0], top[1] + R * 0.8, top[2]],
        [top[0], top[1] + R * 1.6, top[2]],
      ],
      (t) => R * (1.05 - 0.9 * t * t),
      {
        rc: lod ? 5 : 8,
        col: mul(P.stem, 0.85),
        ao: () => 0.65,
        wind: () => w0,
        e: [M_STEM, 0.5, tag(1, id, 0.5), 0.2],
      },
    );
    if ((form.spear || r() < 0.3) && lod < 2)
      spear(
        LB,
        top,
        c.L * r.r(0.4, 0.55),
        c.L * 0.009,
        mix3(P.stem, P.alb, 0.4),
        c.wind,
        [M_STEM, 0, tag(1, id, 0.5), 0.3],
        lod,
        r,
      );
    if (form.spikes && lod < 2 && th > 1.5 && c.main) {
      const a = r() * TAU,
        b = [top[0] + Math.cos(a) * R, top[1] - c.drop - R * 2.5, top[2] + Math.sin(a) * R];
      for (let i = 0; i < 4; i++) {
        const aa = a + (i - 1.5) * 0.35,
          Ln = r.r(0.55, 0.75),
          sp = [];
        for (let j = 0; j <= 6; j++) {
          const t = j / 6,
            d = 0.16 * Math.sqrt(t) + 0.02 * i * t;
          sp.push([b[0] + Math.cos(aa) * d, b[1] + 0.06 * Math.sin(t * 3) - Ln * t * t, b[2] + Math.sin(aa) * d]);
        }
        tube(LB, sp, (t) => 0.008 * (1 - 0.4 * t), {
          rc: lod ? 3 : 5,
          col: [0.1, 0.095, 0.05],
          ao: () => 0.75,
          wind: (t) => c.wind(t * 0.3),
          e: [M_STEM, 0.8, tag(1, id, 0.5), 0.1],
        });
      }
    }
    emitCrown(LB, c, env);
  }
  return finish('kentia', LB, BB, o, fit);
}

export function arecaSize(h, form) {
  const mat = clamp(ss(1.3, 5.5, h) * 0.85 + 0.1 + (form.mat || 0));
  const L =
    Math.min(
      h * 0.6,
      tab([
        [1, 0.62],
        [1.5, 0.9],
        [2.5, 1.22],
        [3.5, 1.45],
        [4.5, 1.65],
        [6, 1.9],
        [9, 2.1],
      ]),
    ) * (form.vig || 1);
  return { mat, L };
}

function areca(lib, o) {
  const form = o.form,
    r = rng(o.seed * 6007 + 29),
    h = o.height,
    lod = o.lod,
    fit = o.fit || {};
  let { mat, L } = arecaSize(h, form);
  if (fit.L) L = fit.L;
  const P = SPECIES.areca,
    phase = phaseOf(o.seed + 101),
    id = (o.seed * 11 + 3) % 32;
  const tint = (fit.tint || form.tint).map((v) => v * (1 + r.s() * 0.03));
  const nc = fit.canes?.length || fit.nc || Math.round(clamp(form.canes * mix(0.8, 1.15, ss(1.5, 5, h)), 4, 12));
  const spread = h * 0.17 * (form.spread || 1) * (fit.spread || 1);
  const crowns = [];
  let az = r() * TAU;
  const deads = lib.filter((f) => f.sp === 'areca' && f.dead);
  for (let i = 0; i < nc; i++) {
    az += GOLD + r.s() * 0.3;
    const k = nc > 1 ? i / (nc - 1) : 0,
      fc = fit.canes?.[i];
    if (fc) az = Math.atan2(fc.top[2] + 1e-3, fc.top[0] + 1e-3);
    const hh = h * (i ? clamp(mix(0.93, form.low + 0.04, k) + r.s() * 0.07, 0.4, 0.97) : 1);
    const Lc = fc?.L || L * mix(0.95, 0.7, k) * r.r(0.95, 1.05) * (hh < L * 1.6 ? Math.max(0.7, hh / (L * 1.6)) : 1);
    const R = clamp(0.007 + 0.0062 * hh, 0.008, 0.04) * (fc ? 1 : 1.2);
    const d = [Math.cos(az), 0, Math.sin(az)];
    const out = spread * (i ? mix(0.45, 1.05, k) : 0.12) * r.r(0.8, 1.15);
    const foot = fc?.foot || mul(d, i ? Math.max(R * 3, 0.03 + out * 0.25) : R);
    const n = fc?.n || fit.n || Math.round(clamp(mix(6, 4.5, k) + form.n * 0.7 + r.s() * 0.6, 4, 8));
    const ct = tint.map((v, j) => v * (1 + r.s() * 0.04));
    const c = {
      sp: 'areca',
      at: [0, 0, 0],
      L: Lc,
      n,
      seed: o.seed * 211 + i * 13,
      small: fc ? Lc < 0.95 : Lc < 0.8 || (!!form.young && Lc < 1.1),
      wear: (fit.wear ?? form.wear) * (i % 2 ? 0.8 : 0.3),
      out: R * 0.5,
      drop: R * 2.5,
      a0: 0.06,
      a1: fit.cost ? 0.92 : 0.8,
      tint: ct,
      yaw: az,
    };
    const bias = i ? 1.3 : 0.2;
    c.prefer = (x, z) => (x * d[0] + z * d[2]) * bias;
    c.good = -0.6 * bias;
    let F, top;
    if (fc) {
      top = fc.top;
      c.at = top;
      Object.assign(c, {
        cost: fit.cost,
        fixed: fc.fixed,
        face: fit.face,
        give: fit.give,
        good: 1,
        guide: fc.guide,
        wsc: fit.wsc,
      });
      const pr = c.prefer;
      if (fit.prefer) c.prefer = (x, z, q) => pr(x, z) * 0.5 + fit.prefer(x, z, q, top);
      F = plan(lib, c);
    } else {
      F = plan(lib, c);
      const up = topOf(F);
      const th = Math.max(0.12, hh - up);
      top = [foot[0] + d[0] * out, th, foot[2] + d[2] * out];
      c.at = top;
      shift(F, top);
    }
    if (form.dying && !fit.clean && i === 2 && F.length) F[F.length - 1].dying = 1;
    const nd = fit.dead ?? form.dead;
    if (i >= 1 && i <= nd && top[1] > 0.8) {
      const D = deads[0],
        sc = Math.min(Lc * 0.85, (top[1] - 0.2) / -D.bot) / D.L,
        at = [top[0], top[1] - 0.05, top[2]];
      F.push({ F: D, at, yaw: az, sc, mirror: false, tilt: 0, age: 1, k: 1, X: xform(at, az, sc, false, 0) });
    }
    Object.assign(c, { F, R, foot, k, i });
    crowns.push(c);
  }
  const field = fieldOf(crowns, L);
  const budget = fit.budget || BUDGET.areca[lod] * clamp(0.75 + h * 0.09, 0.85, 1.3);
  const det = detail(crowns, budget * 0.9, lod);
  const env = { field, ...det, tint, id, ao: 0.84, stemK: form.old ? 1.05 : 1, lod };
  const LB = new Buf(Math.ceil(budget)),
    BB = new Buf(256);
  for (const c of crowns) {
    const { R, foot } = c,
      top = c.at,
      th = top[1] - foot[1],
      base = 0.3 * ss(0.4, 3, th);
    c.wind = winder(phase, base);
    const tw = (t) => [(0.7 * Math.round(base * t * t * 32)) / 32, phase, 0, 0.6];
    const shaft = clamp(c.L * 0.26, 0.15, 0.5),
      cu = clamp(1 - shaft / th, 0.4, 0.92);
    const seg = [10, 6, 3][lod],
      pts = [];
    const P3 = (t) => {
      const e = 1 - Math.pow(1 - t, 1.35);
      return [mix(foot[0], top[0], e), mix(foot[1] - 0.05, top[1], t), mix(foot[2], top[2], e)];
    };
    for (let j = 0; j <= seg; j++) pts.push(P3((j / seg) * cu));
    const old = (1 - c.k) * 0.5 + mat * 0.5;
    const cane = mix3([0.095, 0.11, 0.04], [0.115, 0.11, 0.055], old);
    const tg = tag(2, id, (c.i % 8) / 8);
    const ring = clamp(R * 3.2, 0.04, 0.11);
    tube(LB, pts, (t, m) => R * (1.08 - 0.15 * t) * (1 + 0.4 * Math.exp(-m / (R * 2.5))), {
      rc: [8, 5, 3][lod],
      vrep: 2.5,
      col: (t, m) => mix3(mix3([0.08, 0.07, 0.05], cane, ss(0.02, 0.3, m)), [0.075, 0.105, 0.038], ss(0.6, 1, t)),
      ao: (p, t) => mix(0.74, 0.86, ss(0, 0.5, t)) - 0.06 * ss(0.7, 1, t),
      wind: (t) => tw(t * cu),
      e: [M_CANE, q16(old), tg, q16((ring - 0.04) / 0.07)],
    });
    const sp = [];
    const ns = lod ? 3 : 6;
    for (let j = 0; j <= ns; j++) sp.push(P3(mix(cu - 0.005, 1, j / ns)));
    sp[ns] = [top[0], top[1] + 0.02, top[2]];
    tube(LB, sp, (t) => R * (t < 0.01 ? 0.95 : 1.22 - 0.25 * ss(0.6, 1, t) - 0.3 * ss(0.9, 1, t)), {
      rc: [8, 5, 3][lod],
      col: (t) => mix3([0.07, 0.105, 0.038], mul(P.stem2, 0.85), ss(0.3, 1, t)),
      ao: () => 0.72,
      wind: (t) => tw(mix(cu, 1, t)),
      e: [M_STEM, 0.4, tg, 0.15],
    });
    if (c.i < 2 && lod < 2 && r() < 0.7)
      spear(LB, top, c.L * 0.4, c.L * 0.009, mix3(P.stem2, P.alb, 0.5), c.wind, [M_STEM, 0, tg, 0.3], lod, r);
    emitCrown(LB, c, env);
  }
  if (!fit.canes) {
    const rb = 0.05 + spread * 0.22;
    tube(
      BB,
      [
        [0, -0.06, 0],
        [0, -0.01, 0],
        [0, 0.015, 0],
        [0, 0.03, 0],
      ],
      (t) => rb * (1.15 - 0.9 * t * t),
      {
        rc: [10, 7, 5][lod],
        metric: true,
        slope: true,
        col: [0.05, 0.043, 0.033],
        ao: () => 0.8,
        e: [2, 0.2, 0.2, r()],
      },
    );
    if (lod === 0) {
      roots(BB, [0, 0, 0], rb * 0.9, 10, r, [0.08, 0.068, 0.05], [0, 0, 0.2, 0.3]);
      for (let i = 0; i < 3; i++) {
        const a = r() * TAU,
          b = [Math.cos(a) * rb * 0.8, -0.02, Math.sin(a) * rb * 0.8],
          hh = r.r(0.08, 0.2);
        tube(
          BB,
          [b, [b[0] * 1.2, hh, b[2] * 1.2], [b[0] * 1.2, hh + 0.002, b[2] * 1.2]],
          (t) => (t > 0.999 ? 0.002 : 0.014),
          { rc: 6, metric: true, col: [0.11, 0.095, 0.07], ao: () => 0.85, e: [1, 0, 0.1, 0.6] },
        );
      }
    }
  }
  return finish('areca', LB, BB, o, fit);
}

function finish(sp, LB, BB, o, fit) {
  const out = [part(sp + '-leaf', 'leaf', LB.done())];
  if (BB.ni) out.push(part(sp + '-bark', 'bark', BB.done()));
  return out;
}

export function build(lib, sp, o) {
  return (sp === 'areca' ? areca : kentia)(lib, o);
}
