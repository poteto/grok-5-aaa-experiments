export const TAU = Math.PI * 2,
  GOLD = 2.39996,
  UP = [0, 1, 0];
export const STEM = 0,
  OVATE = 1,
  LANCE = 2,
  PETAL = 3,
  BLADE = 4,
  SPINDLE = 5,
  STRAP = 6,
  BROAD = 7,
  LOBED = 8,
  ROUND = 9;
export const M_STEM = 0,
  M_LEAF = 1,
  M_PETAL = 2,
  M_GLOSS = 3,
  M_BLADE = 4,
  M_DRY = 5,
  M_FLESH = 6;
export const W = 24;

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const dirAE = (a, e) => [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
export function basis(n) {
  const t = norm(cross(n, Math.abs(n[1]) < 0.95 ? UP : [1, 0, 0]));
  return [t, cross(n, t)];
}
const rotAbout = (v, k, a) => {
  const c = Math.cos(a),
    s = Math.sin(a),
    d = dot(k, v),
    x = cross(k, v);
  return [
    v[0] * c + x[0] * s + k[0] * d * (1 - c),
    v[1] * c + x[1] * s + k[1] * d * (1 - c),
    v[2] * c + x[2] * s + k[2] * d * (1 - c),
  ];
};

export function rng(seed) {
  let q = (seed * 2654435761) >>> 0;
  const f = () => {
    q = (q + 0x6d2b79f5) >>> 0;
    let t = q;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.r = (a, b) => a + (b - a) * f();
  f.i = (a, b) => Math.floor(a + (b - a + 1) * f());
  f.g = (k = 1) => (f() + f() + f() - 1.5) * 2 * k;
  f.v = (k = 1) => [f.g(k), f.g(k), f.g(k)];
  f.pick = (a) => a[Math.floor(f() * a.length)];
  f.disc = (r) => {
    const a = f() * TAU,
      d = Math.sqrt(f()) * r;
    return [Math.cos(a) * d, Math.sin(a) * d];
  };
  return f;
}
function hash(x, y, s = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export function noise(x, y, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = hash(i, j, s),
    b = hash(i + 1, j, s),
    c = hash(i, j + 1, s),
    d = hash(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export class Bed {
  constructor(seed, lod = 1) {
    this.R = rng(seed);
    this.buf = [[], [], [], []];
    this.roots = [];
    this.lod = lod;
    this.cur = 0;
    this.plants = [];
    this.dry = 0;
    this.tint = [1, 1, 1];
  }
  get count() {
    return this.buf.reduce((a, b) => a + b.length / W, 0);
  }
  root(p, H, o = {}) {
    const R = this.R;
    this.cur = this.roots.length / 8;
    this.roots.push(
      p[0],
      p[1],
      p[2],
      H,
      R() * TAU,
      o.amp ?? 0.035,
      o.fr ?? R.r(3.2, 4.6) / Math.sqrt(Math.max(H, 0.3)),
      o.sward ?? 0.3,
    );
    this.plants.push({ p, H, sward: o.sward ?? 0.3 });
    return this;
  }
  push(cls, p, ax, hw, shape, bend, fold, side, k, col, mat, fl = 0) {
    const b = this.buf[cls],
      T = this.tint;
    if (this.rec) this.rec.push(cls, b.length);
    b.push(
      p[0],
      p[1],
      p[2],
      hw,
      ax[0],
      ax[1],
      ax[2],
      shape,
      bend[0],
      bend[1],
      bend[2],
      fold,
      side[0],
      side[1],
      side[2],
      k,
      col[0] * T[0],
      col[1] * T[1],
      col[2] * T[2],
      mat,
      this.cur,
      1,
      1,
      fl,
    );
  }
  stem(a, b, r, col, o = {}) {
    const ax = sub(b, a),
      L = len(ax),
      bend = o.bow || [0, 0, 0];
    const cls = o.cls ?? (L > 0.25 ? 3 : L > 0.08 ? 1 : 0);
    if (this.rec) this.rec.stem(a, b, r, col, bend, o);
    this.push(cls, a, ax, r, STEM, bend, 0, UP, o.taper ?? 0.6, col, o.mat ?? M_STEM, 0);
    return {
      a,
      b,
      L,
      at: (t) => {
        const q = 4 * t * (1 - t);
        return [a[0] + ax[0] * t + bend[0] * q, a[1] + ax[1] * t + bend[1] * q, a[2] + ax[2] * t + bend[2] * q];
      },
      dir: (t) => norm(mad(ax, bend, 4 - 8 * t)),
    };
  }
  stalk(p, H, r, col, o = {}) {
    const R = this.R,
      az = o.az ?? R() * TAU,
      lean = o.lean ?? R.r(0.02, 0.18);
    const d = [Math.cos(az), 0, Math.sin(az)];
    const top = [p[0] + d[0] * lean * H, p[1] + H, p[2] + d[2] * lean * H];
    const bow = o.bow ?? R.r(0.02, 0.07);
    const side = [-d[2], 0, d[0]];
    return this.stem(p, top, r, col, {
      bow: add(mul(d, bow * H), mul(side, R.g(0.03) * H)),
      taper: o.taper ?? 0.55,
      mat: o.mat,
      cls: o.cls,
    });
  }
  leaf(p, dir, L, hw, shape, col, o = {}) {
    const R = this.R,
      d = norm(dir);
    let up = o.up || UP;
    let sd = cross(d, up);
    if (len(sd) < 1e-3) sd = cross(d, [1, 0, 0.1]);
    sd = norm(sd);
    if (o.roll) sd = rotAbout(sd, d, o.roll);
    const nm = cross(sd, d);
    const arch = o.arch ?? 0.12;
    const bend = add(mul(nm, arch * L), mul(sd, (o.curl || 0) * L));
    const cls = o.cls ?? (L > 0.07 && this.lod > 0.7 ? 2 : L > 0.025 ? 1 : 0);
    if (this.rec) this.rec.leaf(p, d, L, hw, shape, col, sd, bend, o);
    this.push(cls, p, mul(d, L), hw, shape, bend, o.fold ?? 0.25, sd, 0, col, o.mat ?? M_LEAF, o.fl ?? 0.03);
  }
  pod(p, dir, L, hw, col, mat = M_DRY, cls = 0) {
    if (this.rec) this.rec.pod(p, norm(dir), L, hw, col, mat);
    this.push(cls, p, mul(norm(dir), L), hw, SPINDLE, [0, 0, 0], 0, UP, 0, col, mat, 0);
  }
  floret(p, n, r, col, o = {}) {
    const R = this.R,
      [t, b] = basis(n),
      a0 = R() * TAU,
      mat = o.mat ?? M_PETAL;
    const k = o.k ?? (this.lod > 0.8 ? 3 : 1);
    if (this.rec) this.rec.floret(p, n, r, col, a0, k, o);
    if (k === 1) {
      const d = add(mul(t, Math.cos(a0)), mul(b, Math.sin(a0)));
      this.leaf(mad(p, d, -r), d, 2 * r, r * 0.95, ROUND, col, { up: n, arch: -0.15, fold: 0.3, mat, cls: 0, fl: 0 });
      return;
    }
    const cup = o.cup ?? 0.35;
    for (let i = 0; i < k; i++) {
      const a = a0 + (i / k) * TAU,
        rad = add(mul(t, Math.cos(a)), mul(b, Math.sin(a)));
      const big = o.outer && i === 0 ? o.outer : 1;
      const d = norm(mad(o.outer && i === 0 ? o.outDir : rad, n, cup + R.g(0.15)));
      this.leaf(p, d, r * 1.15 * big, r * (k > 3 ? 0.55 : 0.8) * Math.sqrt(big), PETAL, col, {
        up: n,
        arch: 0.08,
        fold: 0.2,
        mat,
        cls: 0,
        fl: 0,
      });
    }
    if (this.rec) this.rec.end();
  }
  bloom(p, n, r, k, col, o = {}) {
    const R = this.R,
      [t, b] = basis(n),
      a0 = R() * TAU;
    for (let i = 0; i < k; i++) {
      const a = a0 + ((i + R.g(0.12)) / k) * TAU,
        rad = add(mul(t, Math.cos(a)), mul(b, Math.sin(a)));
      if (o.miss && R() < o.miss) continue;
      const d = norm(mad(rad, n, (o.cup ?? 0.3) + R.g(o.jit ?? 0.12)));
      const L = r * R.r(0.88, 1.1);
      this.leaf(
        mad(p, rad, r * (o.inner ?? 0.1)),
        d,
        L,
        L * (o.wr ?? 0.45),
        o.shape ?? PETAL,
        mul(col, R.r(0.93, 1.04)),
        {
          up: n,
          arch: o.arch ?? -0.1,
          fold: o.fold ?? 0.2,
          mat: o.mat ?? M_PETAL,
          cls: o.cls ?? (L > 0.012 && this.lod > 0.7 ? 1 : 0),
          fl: 0.01,
          roll: R.g(0.15),
        },
      );
    }
  }
  green(base, age = 0) {
    const R = this.R;
    let c = mul(base, R.r(0.85, 1.15));
    c = [c[0] * R.r(0.92, 1.1), c[1], c[2] * R.r(0.9, 1.15)];
    if (this.dry) c = mix3(c, [c[0] * 1.5 + 0.02, c[1] * 1.05, c[2] * 1.2], this.dry);
    if (age > 0) c = mix3(c, [0.26, 0.2, 0.06], clamp(age));
    return c;
  }
}

const LEAFG = [0.068, 0.12, 0.026],
  STEMG = [0.15, 0.2, 0.055],
  WHITE = [0.68, 0.665, 0.59];

export function umbel(B, p, n, r, o = {}) {
  const R = B.R,
    [t, b] = basis(n),
    st = o.st || 'open',
    lod = B.lod;
  if (B.rec) B.rec.begin('umbel', { p, n, r, st });
  const rays = Math.round((o.rays || R.i(8, 12)) * (lod < 0.7 ? 0.75 : 1));
  const dome = o.dome ?? 0.35,
    rayC = o.rayC || [0.17, 0.22, 0.07];
  const gapA = R() * TAU,
    gap = R() < 0.4 ? R.r(0.3, 0.8) : 0,
    skew = R.g(0.12),
    [sk] = [add(mul(t, Math.cos(gapA)), mul(b, Math.sin(gapA)))];
  if (lod > 0.7 && st !== 'dry' && st !== 'nest' && o.bracts !== false)
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9 + R.g(0.2),
        rad = add(mul(t, Math.cos(a)), mul(b, Math.sin(a)));
      B.leaf(p, norm(mad(rad, n, R.r(-0.5, 0.3))), r * R.r(0.35, 0.6), r * 0.025, LANCE, rayC, {
        up: n,
        arch: 0.15,
        cls: 0,
      });
    }
  const a0 = R() * TAU,
    col0 = o.col || WHITE;
  const close = st === 'bud' ? 0.45 : st === 'nest' ? 0.6 : 1;
  for (let i = 0; i < rays; i++) {
    const f = Math.sqrt((i + 0.5) / rays),
      a = a0 + i * GOLD + R.g(0.25);
    if (gap && f > 0.4 && Math.cos(a - gapA) > Math.cos(gap)) continue;
    if (st !== 'bud' && R() < 0.06) continue;
    const rad = add(mul(t, Math.cos(a)), mul(b, Math.sin(a)));
    const rr = r * (0.15 + 0.9 * f) * close * R.r(0.85, 1.12);
    let h = r * (0.9 - dome * f * f + skew * f * Math.cos(a - gapA)) * R.r(0.9, 1.1);
    if (st === 'nest') h = r * (0.7 + 0.5 * f);
    const q = mad(mad(p, rad, rr), n, h);
    if (lod > 0.5 || i % 2 === 0)
      B.stem(p, q, Math.max(0.0012, r * 0.02), st === 'nest' || st === 'dry' ? [0.2, 0.15, 0.08] : rayC, {
        bow: add(mul(rad, r * 0.1), mul(n, -r * 0.04)),
        cls: lod > 0.8 ? 1 : 0,
        taper: 0.8,
      });
    const un = norm(mad(n, rad, f * (0.5 + dome)));
    const [t2, b2] = basis(un),
      ur = r * (o.ur ?? 0.275) * (st === 'bud' ? 0.75 : 1) * R.r(0.75, 1.2);
    const nf = Math.max(4, Math.round((o.nf || 10) * (lod > 0.8 ? 1 : lod > 0.5 ? 0.6 : 0.4)));
    const fr = ur * (o.fr ?? 0.3) * Math.sqrt(11 / nf);
    const hub = mad(q, un, -ur * 0.8);
    if (B.rec) B.rec.umbellet({ q, un, ur, hub, f, rad, nf, fr, rayC });
    if (st === 'seed' || st === 'nest' || st === 'dry') {
      const sc = st === 'seed' ? o.seedC || [0.13, 0.15, 0.05] : [0.17, 0.12, 0.07];
      for (let j = 0; j < Math.ceil(nf * 0.6); j++) {
        const aa = j * GOLD,
          ff = Math.sqrt((j + 0.5) / (nf * 0.6));
        const rd = add(mul(t2, Math.cos(aa)), mul(b2, Math.sin(aa)));
        const d = norm(mad(un, rd, ff * 0.8));
        B.pod(mad(hub, d, ur * 0.5), d, ur * 0.9, ur * 0.14, mul(sc, R.r(0.8, 1.2)), st === 'seed' ? M_STEM : M_DRY);
      }
      continue;
    }
    const tone = R.r(0.88, 1.04);
    for (let j = 0; j < nf; j++) {
      const aa = j * GOLD + a,
        ff = Math.sqrt((j + 0.5) / nf);
      const rd = add(mul(t2, Math.cos(aa)), mul(b2, Math.sin(aa)));
      const fp = mad(mad(q, rd, ur * ff), un, ur * (0.25 - 0.45 * ff * ff) + R.g(ur * 0.08));
      const fn = norm(add(mad(un, rd, ff * 0.9), R.v(0.2)));
      if (B.rec) B.rec.at = { fp, fn, ff, rd };
      if (st === 'bud') {
        B.pod(
          mad(fp, fn, -fr * 0.5),
          fn,
          fr * 1.4,
          fr * 0.6,
          mul(mix3([0.24, 0.3, 0.12], [0.42, 0.44, 0.28], R()), R.r(0.85, 1.15)),
          M_PETAL,
        );
        continue;
      }
      if (lod > 0.8 && j % 2 === 0) B.stem(hub, fp, 0.0009, rayC, { cls: 0, taper: 1 });
      let c = mul(col0, tone * R.r(0.94, 1.03));
      if (st === 'old') {
        if (R() < 0.35) {
          B.pod(mad(fp, fn, -fr), fn, fr * 1.6, fr * 0.3, [0.12, 0.14, 0.05], M_STEM);
          continue;
        }
        c = mix3(c, [0.4, 0.36, 0.24], R.r(0.2, 0.7));
      } else if (ff < 0.45) c = mix3(c, [0.4, 0.45, 0.25], 0.45);
      const edge = f > 0.7 && ff > 0.6;
      B.floret(fp, fn, fr * (edge ? 1.25 : 1), c, {
        k: lod > 0.8 ? (edge ? 5 : 3) : 1,
        cup: 0.45,
        outer: edge ? 1.5 : 0,
        outDir: norm(add(rad, rd)),
      });
    }
  }
  if (B.rec) B.rec.finish();
}

export function fernLeaf(B, p, dir, L, col, o = {}) {
  const R = B.R,
    d = norm(dir);
  if (B.rec) B.rec.begin('fern', { p, d, L, col });
  let sd = norm(cross(d, UP));
  if (o.roll) sd = rotAbout(sd, d, o.roll);
  const nm = cross(sd, d);
  const rach = B.stem(p, mad(p, d, L), Math.max(0.0012, L * 0.008), mul(col, 1.3), { bow: mul(nm, L * 0.14), cls: 1 });
  const pairs = o.pairs || (B.lod > 0.7 ? 5 : 3);
  for (let i = 0; i < pairs; i++) {
    const u = i / pairs,
      t = 0.25 + 0.68 * u,
      q = rach.at(t),
      tg = rach.dir(t);
    const pl = L * 0.42 * (1 - u * 0.75) * R.r(0.9, 1.1);
    for (const s of [-1, 1]) {
      const pd = norm(add(mad(mul(tg, 0.75), sd, s), mul(nm, R.g(0.2) - 0.12)));
      if (B.lod > 0.7 && pl > 0.05) {
        const sub2 = B.stem(q, mad(q, pd, pl), 0.001, mul(col, 1.2), { bow: mul(nm, pl * 0.1), cls: 0 });
        const m = pl > 0.09 ? 4 : 3;
        for (let j = 0; j < m; j++) {
          const v = j / m,
            qq = sub2.at(0.15 + 0.7 * v),
            ll = pl * 0.5 * (1 - v * 0.5) + 0.012;
          for (const s2 of [-1, 1]) {
            const ld = norm(add(mad(mul(pd, 0.8), cross(nm, pd), s2 * 0.8), mul(nm, R.g(0.3) - 0.15)));
            B.leaf(qq, ld, ll, ll * 0.3, LOBED, mul(col, R.r(0.85, 1.15)), {
              up: nm,
              arch: R.r(0.08, 0.2),
              fold: R.r(0.25, 0.5),
              cls: 1,
              roll: R.g(0.4),
            });
          }
        }
        B.leaf(sub2.at(0.8), pd, pl * 0.4, pl * 0.12, LOBED, col, { up: nm, cls: 1 });
      } else
        B.leaf(q, pd, pl * 1.15, pl * 0.3, LOBED, mul(col, R.r(0.9, 1.1)), {
          up: nm,
          arch: 0.1,
          cls: 1,
          roll: R.g(0.25),
        });
    }
  }
  B.leaf(rach.at(0.88), rach.dir(0.95), L * 0.25, L * 0.08, LOBED, col, { up: nm, cls: 1 });
  if (B.rec) B.rec.finish();
}

export function ternate(B, p, dir, L, col, o = {}) {
  const R = B.R,
    d = norm(dir);
  let sd = norm(cross(d, UP));
  sd = rotAbout(sd, d, o.roll ?? R.g(0.3));
  const nm = cross(sd, d);
  const ll = L * 0.55;
  const q = B.stem(p, mad(p, d, L * 0.45), 0.0018, mul(col, 1.4), { bow: mul(nm, L * 0.06), cls: 0 }).b;
  const one = (at, dd, k) =>
    B.leaf(
      at,
      norm(mad(dd, nm, R.g(0.15) - 0.08)),
      ll * k * R.r(0.9, 1.1),
      ll * k * (o.wr ?? 0.27),
      o.shape ?? BROAD,
      mul(col, R.r(0.85, 1.15)),
      { up: nm, arch: R.r(0.1, 0.22), fold: R.r(0.2, 0.45), roll: R.g(0.35), curl: R.g(0.04) },
    );
  one(q, d, 1.1);
  for (const s of [-1, 1]) {
    const dd = norm(mad(mul(d, 0.45), sd, s));
    if (o.bi && B.lod > 0.5) {
      const q2 = mad(q, dd, ll * 0.45);
      B.stem(q, q2, 0.0013, mul(col, 1.4), { cls: 0 });
      one(q2, dd, 0.9);
      one(q2, norm(add(dd, d)), 0.75);
      one(q2, norm(mad(dd, d, -0.8)), 0.7);
    } else one(q, dd, 0.9);
  }
}

const stageOf = (R, o) => {
  if (o.st) return o.st;
  const q = R();
  return q < 0.07 ? 'bud' : q < 0.86 ? 'open' : q < 0.94 ? 'old' : 'seed';
};
const headStage = (R) => {
  const q = R();
  return q < 0.08 ? 'bud' : q < 0.15 ? 'old' : q < 0.2 ? 'seed' : 'open';
};

export const SPECIES = {
  chervil(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, o);
    const st = stageOf(R, o),
      dryP = st === 'seed' || st === 'dry';
    const sc = dryP
      ? [0.2, 0.17, 0.08]
      : mul(mix3(STEMG, [0.2, 0.12, 0.09], R() < 0.25 ? 0.45 : R() * 0.15), R.r(0.85, 1.1));
    const lc = B.green(o.leaf || [0.058, 0.105, 0.024], dryP ? 0.55 : 0);
    const az = o.az ?? R() * TAU,
      lean = o.lean ?? R.r(0.04, 0.28),
      nodes = 5;
    let q0 = p,
      head0 = az,
      tilt = lean * (o.arc ? 0.6 : 1.3);
    const segs = [],
      r0 = 0.005 * (0.6 + H * 0.5);
    const segL = (H * 0.92) / nodes;
    for (let i = 0; i < nodes; i++) {
      const d = norm([Math.cos(head0) * tilt + R.g(0.07), 1, Math.sin(head0) * tilt + R.g(0.07)]);
      const q1 = mad(q0, d, segL * R.r(0.9, 1.1));
      segs.push(
        B.stem(q0, q1, r0 * (1 - i * 0.13), i < 2 && !dryP ? mix3(sc, [0.16, 0.1, 0.08], 0.3) : sc, {
          bow: mul(R.v(1), segL * 0.02),
          taper: 0.87,
          cls: 1,
        }),
      );
      q0 = q1;
      tilt = tilt * 0.75 + (o.arc || 0) * 0.12;
      head0 += R.g(0.5);
    }
    const s = {
      b: q0,
      at: (t) => {
        const f = clamp(t, 0, 0.9999) * nodes,
          i = Math.floor(f);
        return segs[i].at(f - i);
      },
      dir: (t) => segs[Math.min(nodes - 1, Math.floor(t * nodes))].dir(0.5),
    };
    const ur = (o.ur || 0.062) * R.r(0.75, 1.25) * clamp(0.6 + H * 0.45, 0.7, 1.2);
    const dome = o.dome ?? R.r(0.15, 0.55),
      pc = mul(o.col || WHITE, R.r(0.9, 1.05));
    const head = (q, d, k, s2) => {
      const tl = R() < 0.3 ? R.r(0.4, 0.65) : 0.18,
        ta = R() * TAU;
      umbel(B, q, norm(add(mix3(d, UP, 0.5), [Math.cos(ta) * tl, 0, Math.sin(ta) * tl])), ur * k, {
        st: s2,
        rays: o.rays,
        dome: dome * R.r(0.7, 1.3),
        col: pc,
        bracts: o.bracts,
      });
    };
    head(s.b, s.dir(1), 1.1, st);
    const nb = o.nb ?? R.i(3, 6);
    let a = R() * TAU;
    const branch = (q, a, out, up, r) => {
      const d = [Math.cos(a), 0, Math.sin(a)];
      const e = [q[0] + d[0] * out, q[1] + up, q[2] + d[2] * out];
      return B.stem(q, e, r, sc, { bow: [d[0] * out * 0.28, -up * 0.1, d[2] * out * 0.28], cls: 1 });
    };
    for (let i = 0; i < nb; i++) {
      a += GOLD + R.g(0.5);
      const u = i / nb,
        t = clamp(mix(0.8, 0.4, u) + R.g(0.04), 0.3, 0.9),
        q = s.at(t);
      const out = H * mix(0.1, 0.27, u) * R.r(0.7, 1.3),
        up = H * mix(0.1, 0.36, u) * R.r(0.6, 1.2);
      const br = branch(q, a, out, up, 0.0028);
      const s2 = st === 'open' ? headStage(R) : st;
      head(br.b, br.dir(1), R.r(0.6, 1.05), s2);
      if (R() < 0.5 && B.lod > 0.5) {
        const m = br.at(R.r(0.4, 0.65)),
          a2 = a + (R() < 0.5 ? 1 : -1) * R.r(0.8, 1.4);
        const b2 = branch(m, a2, out * 0.6, up * R.r(0.4, 0.65), 0.002);
        head(b2.b, b2.dir(1), R.r(0.55, 0.75), st === 'open' ? (R() < 0.25 ? 'bud' : headStage(R)) : s2);
        fernLeaf(B, m, dirAE(a2 + 3, R.r(0, 0.4)), 0.09, lc, { roll: R.g(0.3), pairs: 3 });
      }
      if (!dryP || R() < 0.4)
        fernLeaf(B, q, dirAE(a + R.g(0.4), R.r(-0.1, 0.7)), mix(0.12, 0.28, u) * clamp(H, 0.7, 1.2), B.green(lc), {
          roll: R.g(0.55),
          pairs: u < 0.3 ? 3 : undefined,
        });
    }
    const nl = o.nl ?? (dryP ? 1 : 5);
    for (let i = 0; i < nl; i++)
      fernLeaf(
        B,
        s.at(R.r(0.12, 0.5)),
        dirAE(a + i * GOLD, R.r(0.2, 0.75)),
        R.r(0.26, 0.4) * clamp(H, 0.7, 1.2),
        B.green(lc, R() < 0.15 ? 0.45 : 0),
        { roll: R.g(0.55) },
      );
  },
  elder(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.025, ...o });
    const lc = B.green(o.leaf || [0.07, 0.13, 0.028]);
    const n = o.n ?? R.i(4, 7);
    let a = R() * TAU;
    for (let i = 0; i < n; i++) {
      a += GOLD;
      const h = H * R.r(0.55, 1),
        out = h * R.r(0.2, 0.6);
      const [dx, dz] = R.disc(0.08);
      const b0 = [p[0] + dx, p[1] - 0.02, p[2] + dz],
        e = [b0[0] + Math.cos(a) * out, b0[1] + h, b0[2] + Math.sin(a) * out];
      B.stem(b0, e, 0.0025, [0.12, 0.17, 0.06], { bow: [0, h * 0.08, 0], cls: 1 });
      ternate(B, e, dirAE(a, R.r(-0.3, 0.35)), R.r(0.17, 0.25) * (o.ls || 1), B.green(lc, R() < 0.06 ? 0.4 : 0), {
        bi: R() < 0.6,
        wr: o.wr,
      });
    }
    if (o.flower) {
      const s = B.stalk(p, o.flower, 0.004, [0.13, 0.19, 0.05]);
      umbel(B, s.b, norm(add(UP, R.v(0.15))), 0.065, { rays: 14, dome: 0.2, st: stageOf(R, o) });
      for (let i = 0; i < 2; i++) {
        const q = s.at(0.7 + i * 0.08),
          aa = R() * TAU,
          e = [q[0] + Math.cos(aa) * 0.1, q[1] + 0.16, q[2] + Math.sin(aa) * 0.1];
        const br = B.stem(q, e, 0.0025, [0.13, 0.19, 0.05], { cls: 1 });
        umbel(B, e, norm(mix3(br.dir(1), UP, 0.6)), 0.05, { rays: 11, dome: 0.2 });
      }
      ternate(B, s.at(0.55), dirAE(R() * TAU, 0.3), 0.16, lc);
    }
  },
  elderTuft(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.02, ...o });
    const lc = B.green(o.leaf || [0.07, 0.13, 0.028]),
      n = o.n ?? 8,
      cr = o.cr || 0.14,
      L0 = o.L || 0.11;
    let a = R() * TAU;
    for (let i = 0; i < n; i++) {
      a += GOLD;
      const top = i / n,
        h = H * mix(0.6, 1.05, top) * R.r(0.92, 1.08);
      const [dx, dz] = R.disc(cr);
      const e = [p[0] + dx, p[1] + h, p[2] + dz];
      if (i % 3 === 0)
        B.stem([p[0] + dx * 0.3, p[1] - 0.02, p[2] + dz * 0.3], e, 0.003, [0.13, 0.18, 0.06], { cls: 0 });
      const d = dirAE(a, R.r(-0.25, 0.2)),
        sd = norm(rotAbout(norm(cross(d, UP)), d, R.g(0.25))),
        nm = cross(sd, d);
      const c = B.green(lc, R() < 0.05 ? 0.35 : 0),
        L = L0 * R.r(0.8, 1.2),
        cls = top > 0.45 && o.fine ? 1 : 0;
      const one = (at, dd, k) =>
        B.leaf(at, norm(mad(dd, nm, R.g(0.15) - 0.08)), L * k, L * k * 0.3, OVATE, mul(c, R.r(0.88, 1.12)), {
          up: nm,
          arch: 0.14,
          fold: 0.25,
          roll: R.g(0.3),
          cls,
          fl: 0.02,
        });
      one(e, d, 1.05);
      for (const s of [-1, 1]) {
        const q = mad(e, sd, s * L * 0.35);
        one(q, norm(mad(mul(d, 0.45), sd, s)), 0.9);
        one(q, norm(mad(d, sd, s * 0.4)), 0.8);
      }
    }
  },
  yarrow(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.025, ...o });
    const st = o.st || (R() < 0.15 ? 'dry' : 'open');
    const sc = st === 'dry' ? [0.2, 0.16, 0.1] : [0.12, 0.15, 0.07],
      lc = B.green([0.07, 0.11, 0.045]);
    const s = B.stalk(p, H, 0.003, sc, { az: o.az, lean: o.lean });
    const col = st === 'dry' ? [0.2, 0.15, 0.1] : R() < 0.15 ? [0.58, 0.48, 0.47] : [0.64, 0.62, 0.54];
    const top = s.b,
      n = norm(add(mix3(s.dir(1), UP, 0.7), R.v(0.12))),
      [t, b] = basis(n),
      r = (o.ur || 0.045) * R.r(0.8, 1.2);
    const nf = B.lod > 0.7 ? 34 : 16,
      fr = r * (B.lod > 0.7 ? 0.17 : 0.26);
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05,
        e = mad(top, add(mul(t, Math.cos(a)), mul(b, Math.sin(a))), r * 0.7);
      B.stem(s.at(1 - (r * 1.1) / H), e, 0.0013, sc, { cls: 0 });
    }
    for (let i = 0; i < nf; i++) {
      const f = Math.sqrt((i + 0.5) / nf),
        a = i * GOLD,
        rad = add(mul(t, Math.cos(a)), mul(b, Math.sin(a)));
      const q = mad(mad(top, rad, r * f), n, r * (0.18 - 0.3 * f * f) + R.g(0.003));
      const fn = norm(add(mad(n, rad, f * 0.7), R.v(0.15)));
      if (st === 'dry') B.pod(q, fn, fr * 1.5, fr * 0.8, mul(col, R.r(0.7, 1.3)));
      else {
        B.floret(q, fn, fr * 1.2, mul(col, R.r(0.9, 1.03)), { k: B.lod > 0.7 ? 4 : 1, cup: 0.2 });
        if (B.lod > 0.7) B.pod(q, fn, fr * 0.5, fr * 0.4, [0.5, 0.42, 0.2], M_PETAL);
      }
    }
    let a = R() * TAU;
    for (let i = 0; i < 9; i++) {
      a += GOLD;
      const u = i / 9,
        q = s.at(mix(0.2, 0.88, u)),
        L = mix(0.13, 0.05, u);
      const d = dirAE(a, 0.7);
      if (B.lod > 0.7) {
        const lf = B.stem(q, mad(q, d, L), 0.001, lc, { bow: [0, L * 0.1, 0], cls: 0 });
        const sd = norm(cross(d, UP));
        for (let j = 0; j < 7; j++)
          for (const k of [-1, 1])
            B.leaf(lf.at(0.1 + j * 0.13), norm(add(mad(d, sd, k), [0, 0.3, 0])), L * 0.22, L * 0.05, LANCE, lc, {
              cls: 0,
            });
      } else B.leaf(q, d, L, L * 0.15, LOBED, lc, { cls: 1 });
    }
  },
  sorrel(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.04, ...o });
    const k = o.k || 1,
      sc = mix3([0.16, 0.12, 0.05], [0.2, 0.08, 0.04], R()),
      fc = o.col ? mul(o.col, R.r(0.8, 1.2)) : mix3([0.3, 0.08, 0.04], [0.26, 0.13, 0.05], R());
    const s = B.stalk(p, H, 0.0028 * k, sc, { az: o.az, lean: o.lean ?? R.r(0.03, 0.15) });
    const nb = R.i(6, 10);
    let a = R() * TAU;
    const beads = (st, t0, n) => {
      for (let j = 0; j < n; j++) {
        const t = mix(t0, 1, j / n),
          q = st.at(t),
          d = norm(add(st.dir(t), R.v(0.8)));
        B.pod(q, d, 0.012 * k, 0.0045 * k, mul(fc, R.r(0.75, 1.25)), M_PETAL);
      }
    };
    beads(s, 0.6, B.lod > 0.7 ? 26 : 12);
    for (let i = 0; i < nb; i++) {
      a += GOLD;
      const u = i / nb,
        q = s.at(mix(0.55, 0.88, u)),
        L = H * mix(0.24, 0.08, u) * R.r(0.8, 1.2);
      const d = dirAE(a, R.r(1.0, 1.3));
      const br = B.stem(q, mad(q, d, L), 0.0014, sc, {
        bow: [Math.cos(a) * L * 0.12, 0, Math.sin(a) * L * 0.12],
        cls: 0,
      });
      beads(br, 0.15, Math.round((B.lod > 0.7 ? 16 : 8) * (1 - u * 0.5)));
    }
    for (let i = 0; i < 4; i++) {
      a += GOLD + R.g(0.4);
      B.leaf(
        s.at(0.05 + i * 0.11 + R.g(0.02)),
        dirAE(a, R.r(0.5, 1.0)),
        (0.12 - i * 0.015) * k,
        0.014 * k,
        LANCE,
        B.green(LEAFG, R.r(0.1, 0.5)),
        { cls: 1, arch: 0.2, roll: R.g(0.5) },
      );
    }
  },
  goldenrod(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.03, ...o });
    const sc = [0.15, 0.15, 0.06],
      lc = B.green([0.07, 0.11, 0.03]),
      old = R() < 0.2;
    const s = B.stalk(p, H, 0.0026, sc, { az: o.az, lean: o.lean ?? R.r(0.04, 0.22), bow: R.r(0.02, 0.08) });
    const col = old ? [0.4, 0.3, 0.12] : mix3([0.62, 0.42, 0.04], [0.55, 0.4, 0.06], R());
    let a = R() * TAU;
    for (let i = 0; i < 10; i++) {
      a += GOLD;
      const u = i / 10,
        L = H * mix(0.2, 0.09, u);
      B.leaf(
        s.at(mix(0.12, 0.68, u)),
        dirAE(a, R.r(0.4, 0.9)),
        L,
        L * 0.16,
        LANCE,
        B.green(lc, u < 0.3 && R() < 0.5 ? 0.5 : 0),
        { cls: 1, arch: 0.15, roll: R.g(0.3) },
      );
    }
    const nb = 12;
    for (let i = 0; i < nb; i++) {
      a += GOLD;
      const u = i / nb,
        q = s.at(mix(0.62, 0.98, u)),
        L = H * mix(0.13, 0.03, u) * R.r(0.8, 1.2);
      const d = dirAE(a, R.r(0.8, 1.15)),
        e = mad(q, d, L);
      B.stem(q, e, 0.001, sc, { cls: 0 });
      const nh = Math.round(mix(7, 3, u)),
        gk = o.k || 1;
      for (let j = 0; j < nh; j++) {
        const t = mix(0.3, 1, j / nh),
          c = add(mix3(q, e, t), R.v(0.006));
        const fn = norm(add(d, R.v(0.7)));
        B.pod(c, fn, 0.013 * gk, 0.006 * gk, mul(col, R.r(0.8, 1.15)), old ? M_DRY : M_PETAL);
      }
    }
  },
  buttercup(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.045, ...o });
    const sc = [0.12, 0.17, 0.05],
      s = B.stalk(p, H, 0.0022, sc, { az: o.az, lean: o.lean ?? R.r(0.05, 0.25) });
    const fl = (q, d) => {
      const n = norm(add(mix3(d, UP, 0.3), o.face ? mul(o.face, 0.6) : R.v(0.4)));
      const r = R.r(0.013, 0.017);
      if (R() < 0.15) {
        B.pod(q, n, 0.012, 0.006, [0.25, 0.28, 0.05], M_STEM);
        return;
      }
      B.bloom(q, n, r, 5, [0.72, 0.48, 0.04], { cup: 0.55, wr: 0.5, mat: M_GLOSS, arch: -0.12 });
      B.pod(q, n, 0.007, 0.005, [0.4, 0.35, 0.03], M_STEM);
    };
    fl(s.b, s.dir(1));
    const nb = R.i(2, 4);
    let a = R() * TAU;
    for (let i = 0; i < nb; i++) {
      a += GOLD;
      const q = s.at(R.r(0.5, 0.8)),
        L = H * R.r(0.18, 0.3),
        d = dirAE(a, R.r(0.9, 1.25));
      const br = B.stem(q, mad(q, d, L), 0.0015, sc, { cls: 1, bow: [Math.cos(a) * 0.02, 0, Math.sin(a) * 0.02] });
      fl(br.b, br.dir(1));
      for (let k = -1; k <= 1; k++)
        B.leaf(q, dirAE(a + k * 0.5 + 2, 0.6), 0.07, 0.007, LANCE, B.green(LEAFG), { cls: 0 });
    }
    for (let i = 0; i < 3; i++) {
      const aa = R() * TAU,
        q = s.at(R.r(0.2, 0.4));
      for (let k = -2; k <= 2; k++)
        B.leaf(q, dirAE(aa + k * 0.45, 0.3), 0.08, 0.018, LOBED, B.green(LEAFG), { cls: 1 });
    }
  },
  daisy(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.04, ...o });
    const sc = [0.1, 0.15, 0.05],
      s = B.stalk(p, H, 0.0026, sc, { az: o.az, lean: o.lean ?? R.r(0.04, 0.22), bow: R.r(0.03, 0.09) });
    const n = norm(add(add(mul(UP, 0.8), o.face ? mul(o.face, R.r(0.5, 1.1)) : R.v(0.6)), R.v(0.3)));
    const r = (o.r || 0.034) * R.r(0.85, 1.15),
      q = s.b,
      old = R() < (o.old ?? 0.2);
    B.pod(mad(q, n, -0.008), n, 0.01, r * 0.3, [0.1, 0.14, 0.05], M_STEM);
    B.bloom(q, n, r * 0.8, B.lod > 0.7 ? 22 : 13, old ? [0.48, 0.44, 0.36] : [0.68, 0.67, 0.62], {
      inner: 0.25,
      cup: old ? -0.35 : R.r(-0.15, 0.25),
      wr: B.lod > 0.7 ? 0.12 : 0.19,
      shape: STRAP,
      arch: R.r(-0.04, 0.14),
      miss: old ? 0.25 : 0.04,
      jit: 0.14,
    });
    const [t, b] = basis(n);
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1,
        d = add(mul(t, Math.cos(a)), mul(b, Math.sin(a)));
      B.leaf(
        mad(mad(q, d, -r * 0.36), n, 0.002),
        d,
        r * 0.72,
        r * 0.36,
        ROUND,
        old ? [0.45, 0.28, 0.04] : [0.62, 0.38, 0.04],
        { up: n, arch: 0.3, fold: -0.4, mat: M_PETAL, cls: 1, fl: 0 },
      );
    }
    let a = R() * TAU;
    for (let i = 0; i < 9; i++) {
      a += GOLD;
      const u = i / 9;
      B.leaf(
        s.at(mix(0.12, 0.72, u)),
        dirAE(a, R.r(0.6, 1.0)),
        mix(0.12, 0.05, u),
        mix(0.016, 0.007, u),
        LOBED,
        B.green([0.06, 0.105, 0.03], u < 0.2 && R() < 0.4 ? 0.5 : 0),
        { cls: 1, arch: 0.18 },
      );
    }
  },
  clover(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.03, ...o });
    const sc = [0.12, 0.16, 0.06],
      lc = B.green([0.06, 0.11, 0.035]);
    const s = B.stalk(p, H, 0.0026, sc, { az: o.az, lean: o.lean ?? R.r(0.1, 0.35), bow: 0.08 });
    const head = (q, d) => {
      const n = norm(mix3(d, UP, 0.4)),
        [t, b] = basis(n),
        r = R.r(0.014, 0.018),
        c = mad(q, n, r * 0.6);
      const old = R() < 0.15,
        base = old ? [0.25, 0.13, 0.1] : mix3([0.3, 0.16, 0.2], [0.27, 0.16, 0.23], R());
      const k = B.lod > 0.7 ? 40 : 18;
      for (let i = 0; i < k; i++) {
        const y = 1 - (1.6 * (i + 0.5)) / k,
          rr = Math.sqrt(1 - y * y),
          a = i * GOLD;
        const dd = norm(add(mul(n, y), add(mul(t, rr * Math.cos(a)), mul(b, rr * Math.sin(a)))));
        B.pod(
          mad(c, dd, r * 0.3),
          norm(mad(dd, n, 0.5)),
          r * 0.95,
          r * (B.lod > 0.7 ? 0.17 : 0.27),
          mul(mix3(base, [0.42, 0.32, 0.34], y < -0.2 ? 0.4 : 0.15 * R()), R.r(0.8, 1.15)),
          old ? M_DRY : M_PETAL,
        );
      }
      ternate(B, mad(q, n, -0.01), norm(add(R.v(1), [0, 0.2, 0])), 0.07, lc, { shape: OVATE, wr: 0.25 });
    };
    head(s.b, s.dir(1));
    if (R() < 0.7) {
      const q = s.at(0.6),
        a = R() * TAU,
        br = B.stem(q, mad(q, dirAE(a, 1.0), H * 0.35), 0.002, sc, { cls: 1 });
      head(br.b, br.dir(1));
    }
    for (let i = 0; i < 4; i++)
      ternate(B, s.at(0.25 + i * 0.15), dirAE(R() * TAU, 0.4), 0.11, lc, { shape: OVATE, wr: 0.24 });
  },
  vetch(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.035, ...o });
    const sc = [0.1, 0.15, 0.06],
      lc = B.green([0.07, 0.12, 0.045]);
    const s = B.stalk(p, H, 0.0022, sc, { az: o.az, lean: o.lean ?? R.r(0.15, 0.4), bow: 0.12 });
    const col = mix3([0.22, 0.15, 0.42], [0.28, 0.16, 0.4], R());
    let a = R() * TAU;
    for (let i = 0; i < 4; i++) {
      a += GOLD;
      const q = s.at(0.6 + i * 0.12),
        d = dirAE(a, 1.1),
        L = R.r(0.08, 0.13);
      const rc = B.stem(q, mad(q, d, L * 1.4), 0.0014, sc, { cls: 0, bow: [0, 0.01, 0] });
      const side = norm([Math.cos(a), -0.5, Math.sin(a)]);
      for (let j = 0; j < 16; j++) {
        const u = j / 16;
        B.pod(
          rc.at(0.35 + u * 0.65),
          norm(add(side, R.v(0.35))),
          0.018 * (1 - u * 0.4),
          0.0045,
          mul(col, R.r(0.8, 1.3)),
          M_PETAL,
        );
      }
    }
    for (let i = 0; i < 5; i++) {
      a += GOLD;
      const q = s.at(0.3 + i * 0.13),
        d = dirAE(a, 0.4),
        L = 0.12;
      const lf = B.stem(q, mad(q, d, L), 0.001, sc, { cls: 0, bow: [0, 0.015, 0] });
      const sd = norm(cross(d, UP));
      for (let j = 0; j < 7; j++)
        for (const k of [-1, 1])
          B.leaf(lf.at(0.1 + j * 0.12), norm(mad(mul(d, 0.5), sd, k)), 0.025, 0.005, LANCE, lc, { cls: 0 });
    }
  },
  culm(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.06, fr: R.r(3.5, 5), ...o });
    const ripe = o.ripe ?? R.r(0.4, 1);
    const sc = mix3([0.16, 0.18, 0.07], [0.36, 0.28, 0.14], ripe),
      hc = mix3([0.24, 0.2, 0.12], [0.42, 0.33, 0.19], ripe * R.r(0.6, 1));
    const s = B.stalk(p, H, 0.0018, sc, {
      az: o.az,
      lean: o.lean ?? R.r(0.05, 0.25),
      bow: R.r(-0.06, 0.02),
      taper: 0.5,
    });
    const kind = o.kind || (R() < 0.65 ? 'panicle' : 'spike');
    if (kind === 'spike') {
      const n = B.lod > 0.7 ? 22 : 10;
      for (let i = 0; i < n; i++) {
        const t = 0.86 + (0.14 * i) / n;
        B.pod(s.at(t), norm(add(s.dir(t), R.v(0.35))), 0.016, 0.004, mul(hc, R.r(0.8, 1.15)));
      }
    } else {
      const nodes = B.lod > 0.7 ? 7 : 4;
      for (let i = 0; i < nodes; i++) {
        const u = i / nodes,
          t = mix(0.76, 0.98, u),
          q = s.at(t),
          tg = s.dir(t);
        for (let k = 0; k < 3; k++) {
          const a = R() * TAU,
            L = mix(0.09, 0.025, u) * R.r(0.7, 1.3) * H;
          const d = norm(add(mul(tg, 1.0), [Math.cos(a) * 0.7, 0, Math.sin(a) * 0.7]));
          const br = B.stem(q, mad(q, d, L), 0.0006, sc, { cls: 0, bow: [0, L * 0.1, 0] });
          for (let j = 0; j < (B.lod > 0.7 ? 4 : 2); j++)
            B.pod(
              br.at(0.5 + j * 0.16),
              norm(add(d, R.v(0.4))),
              0.014,
              0.0032,
              mul(mix3(hc, [0.3, 0.2, 0.16], R() * 0.4), R.r(0.8, 1.2)),
            );
        }
      }
    }
    for (let i = 0; i < 2; i++)
      B.leaf(s.at(0.2 + i * 0.25), dirAE(R() * TAU, 0.7), 0.25, 0.004, BLADE, mix3(B.green(LEAFG), sc, ripe * 0.6), {
        arch: 0.2,
        mat: M_BLADE,
        cls: 1,
      });
  },
  deadstalk(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.02, ...o });
    const sc = mul([0.24, 0.18, 0.11], R.r(0.8, 1.2)),
      s = B.stalk(p, H, 0.005, sc, { az: o.az, lean: o.lean ?? R.r(0.05, 0.25), mat: M_DRY });
    umbel(B, s.b, norm(add(s.dir(1), R.v(0.2))), 0.06, { st: R() < 0.5 ? 'nest' : 'dry', rays: 12 });
    for (let i = 0; i < 2; i++) {
      const a = R() * TAU,
        q = s.at(R.r(0.6, 0.8)),
        e = [q[0] + Math.cos(a) * 0.12, q[1] + 0.2, q[2] + Math.sin(a) * 0.12];
      const br = B.stem(q, e, 0.003, sc, { cls: 1, mat: M_DRY, bow: [Math.cos(a) * 0.03, 0, Math.sin(a) * 0.03] });
      umbel(B, e, br.dir(1), 0.045, { st: 'dry', rays: 9 });
    }
  },
  tuft(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.05, sward: 0.1, ...o });
    const n = Math.round((o.n || 70) * (B.lod > 0.7 ? 1 : 0.6)),
      dry = o.dry ?? 0.4,
      spread = o.spread || 0.08;
    const g0 = o.col || [0.08, 0.12, 0.04];
    for (let i = 0; i < n; i++) {
      const [dx, dz] = R.disc(spread),
        a = Math.atan2(dz, dx) + R.g(0.6),
        f = Math.hypot(dx, dz) / spread;
      const L = H * R.r(0.55, 1.25),
        e = mix(1.45, 0.75, f) + R.g(0.2);
      const isDry = R() < dry;
      const c = isDry
        ? mul(mix3([0.34, 0.27, 0.15], [0.26, 0.2, 0.12], R()), R.r(0.8, 1.15))
        : B.green(g0, R() < 0.2 ? 0.3 : 0);
      let d = dirAE(a, isDry ? e - 0.3 : e);
      if (o.wind) d = norm(mad(d, o.wind, 0.25));
      B.leaf([p[0] + dx, p[1] - 0.03, p[2] + dz], d, L, (o.w || 0.0045) * R.r(0.7, 1.3), BLADE, c, {
        arch: R.r(0.1, 0.3),
        fold: 0.4,
        mat: M_BLADE,
        cls: B.lod > 0.7 ? 2 : 1,
        roll: R.g(0.6),
        fl: 0.02,
      });
    }
    const nc = o.culms ?? 5;
    for (let i = 0; i < nc; i++) {
      const [dx, dz] = R.disc(spread * 0.6),
        b0 = [p[0] + dx, p[1], p[2] + dz],
        h = H * R.r(1.1, 1.6);
      const s = B.stalk(b0, h, 0.0016, [0.3, 0.26, 0.14], { az: Math.atan2(dz, dx), lean: R.r(0.1, 0.45), cls: 1 });
      for (let j = 0; j < 10; j++) {
        const t = 0.78 + j * 0.022;
        B.pod(s.at(t), norm(add(s.dir(t), R.v(0.5))), 0.02, 0.004, mul([0.36, 0.28, 0.17], R.r(0.8, 1.2)));
      }
    }
  },
  thrift(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.04, sward: 0.05, ...o });
    const cr = o.cr || 0.13,
      g0 = [0.05, 0.09, 0.035];
    const nb = Math.round((B.lod > 0.7 ? 160 : 90) * clamp(cr / 0.16, 0.5, 1.2));
    for (let i = 0; i < nb; i++) {
      const a = R() * TAU,
        f = Math.sqrt(R()),
        e = mix(1.5, 0.25, f);
      const d = dirAE(a, e),
        b0 = [p[0] + Math.cos(a) * cr * 0.4 * f, p[1] - 0.01, p[2] + Math.sin(a) * cr * 0.4 * f];
      B.leaf(b0, d, cr * R.r(0.7, 1.1), 0.004, BLADE, R() < 0.12 ? [0.25, 0.2, 0.1] : B.green(g0), {
        arch: 0.15,
        mat: M_BLADE,
        cls: 1,
        fl: 0.005,
      });
    }
    const nh = o.nh ?? R.i(9, 16),
      pink = mix3([0.45, 0.28, 0.33], [0.42, 0.29, 0.36], R());
    for (let i = 0; i < nh; i++) {
      const a = R() * TAU,
        f = Math.sqrt(R()) * 0.7,
        b0 = [p[0] + Math.cos(a) * cr * f * 0.6, p[1] + cr * 0.4, p[2] + Math.sin(a) * cr * f * 0.6];
      const s = B.stalk(b0, H * R.r(0.6, 1.1), 0.0022, [0.12, 0.15, 0.07], { az: a, lean: 0.1 + f * 0.6, cls: 1 });
      const n = s.dir(1),
        [t, b] = basis(n),
        r = R.r(0.017, 0.023),
        old = R() < 0.15;
      const k = B.lod > 0.7 ? 30 : 14;
      for (let j = 0; j < k; j++) {
        const y = 1 - (1.5 * (j + 0.5)) / k,
          rr = Math.sqrt(1 - y * y),
          aa = j * GOLD;
        const dd = norm(add(mul(n, y), add(mul(t, rr * Math.cos(aa)), mul(b, rr * Math.sin(aa)))));
        const c = old
          ? mul([0.4, 0.3, 0.22], R.r(0.8, 1.1))
          : mul(mix3(pink, [0.54, 0.46, 0.48], R() * 0.4), R.r(0.85, 1.1));
        B.pod(mad(s.b, dd, r * 0.2), dd, r * R.r(0.85, 1.1), r * (B.lod > 0.7 ? 0.26 : 0.4), c, old ? M_DRY : M_PETAL);
      }
      B.pod(mad(s.b, n, -r * 1.2), n, r, 0.004, [0.3, 0.24, 0.16]);
    }
  },
  chives(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.04, sward: 0.08, ...o });
    const cr = o.cr || 0.1,
      n = o.n || 40,
      g0 = [0.07, 0.135, 0.045];
    for (let i = 0; i < n; i++) {
      const [dx, dz] = R.disc(cr),
        a = Math.atan2(dz, dx),
        L = H * R.r(0.5, 1.05);
      B.stem(
        [p[0] + dx, p[1] - 0.02, p[2] + dz],
        mad([p[0] + dx, p[1], p[2] + dz], dirAE(a, R.r(0.95, 1.5)), L),
        0.0036,
        B.green(g0, R() < 0.08 ? 0.6 : 0),
        { cls: 1, taper: 0.3, bow: [-Math.cos(a) * L * 0.04, L * 0.03, -Math.sin(a) * L * 0.04] },
      );
    }
    const nh = o.nh ?? R.i(7, 13),
      col = mix3([0.32, 0.2, 0.4], [0.37, 0.23, 0.41], R());
    for (let i = 0; i < nh; i++) {
      const [dx, dz] = R.disc(cr),
        a = Math.atan2(dz, dx);
      const s = B.stalk([p[0] + dx, p[1], p[2] + dz], H * R.r(0.75, 1.15), 0.003, g0, {
        az: a,
        lean: R.r(0.05, 0.35),
        cls: 1,
        taper: 0.8,
      });
      const nn = s.dir(1),
        [t, b] = basis(nn),
        r = R.r(0.024, 0.032),
        q = R(),
        old = q < 0.1,
        bud = q > 0.92,
        k = B.lod > 0.7 ? 22 : 12;
      if (bud) {
        B.pod(s.b, nn, r * 1.3, r * 0.45, [0.4, 0.3, 0.4], M_PETAL);
        continue;
      }
      for (let j = 0; j < k; j++) {
        const y = 1 - (1.6 * (j + 0.5)) / k,
          rr = Math.sqrt(1 - y * y),
          aa = j * GOLD + R.g(0.2);
        const dd = norm(add(add(mul(nn, y), add(mul(t, rr * Math.cos(aa)), mul(b, rr * Math.sin(aa)))), R.v(0.12)));
        const c = old
          ? mul([0.35, 0.27, 0.24], R.r(0.8, 1.1))
          : mul(mix3(col, [0.46, 0.39, 0.48], R() * 0.35), R.r(0.8, 1.2));
        const f0 = mad(s.b, dd, r * R.r(0.3, 0.45));
        B.pod(f0, norm(mad(dd, nn, 0.25)), r * R.r(0.6, 0.75), r * (B.lod > 0.7 ? 0.2 : 0.3), c, old ? M_DRY : M_PETAL);
      }
    }
  },
  stonecrop(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.005, sward: 0.03, ...o });
    const cr = o.cr || 0.2,
      g = o.ground || (() => p[1]),
      n = Math.round((o.n || 160) * (B.lod > 0.7 ? 1 : 0.6)),
      bloomK = o.bloom ?? 0.6;
    const st = o.stretch || 1,
      ca = Math.cos(o.ang || 0),
      sa = Math.sin(o.ang || 0);
    for (let i = 0; i < n; i++) {
      let [dx, dz] = R.disc(cr);
      const f = Math.hypot(dx, dz) / cr;
      dx *= st;
      const x = p[0] + dx * ca - dz * sa,
        z = p[2] + dx * sa + dz * ca,
        y = g(x, z) - 0.01;
      const h = H * R.r(0.5, 1.2) * (1 - 0.5 * f),
        d = norm([dx * 2 + R.g(0.2), 1, dz * 2 + R.g(0.2)]);
      const c = mix3([0.13, 0.16, 0.03], [0.25, 0.1, 0.04], clamp(R() * 0.7 + f * 0.4 - 0.2));
      const b0 = [x, y, z];
      B.pod(b0, d, h, 0.009, c, M_FLESH);
      for (let j = 0; j < 3; j++)
        B.pod(mad(b0, d, h * (0.3 + j * 0.2)), norm(add(d, R.v(0.9))), 0.014, 0.006, mul(c, R.r(0.9, 1.2)), M_FLESH);
      if (R() < bloomK * (1.2 - f * 0.6))
        B.bloom(
          mad(b0, d, h),
          norm(add(d, R.v(0.3))),
          0.013,
          B.lod > 0.7 ? 5 : 3,
          mul([0.7, 0.5, 0.05], R.r(0.85, 1.05)),
          { cup: 0.3, wr: B.lod > 0.7 ? 0.35 : 0.55, shape: LANCE, cls: 0 },
        );
    }
  },
  nettle(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.025, ...o });
    const lc = B.green(o.leaf || [0.05, 0.095, 0.025]),
      s = B.stalk(p, H, 0.0035, [0.1, 0.13, 0.05], { az: o.az, lean: o.lean ?? R.r(0.05, 0.3) });
    let a = R() * TAU;
    const n = 7;
    for (let i = 0; i < n; i++) {
      a += 1.57 + R.g(0.2);
      const u = i / n,
        L = mix(0.13, 0.06, u * u) * (o.ls || 1);
      for (const k of [0, Math.PI])
        B.leaf(
          s.at(mix(0.25, 0.98, u)),
          dirAE(a + k, mix(-0.1, 0.6, u) + R.g(0.15)),
          L,
          L * 0.3,
          BROAD,
          B.green(lc, i === 0 && R() < 0.4 ? 0.5 : 0),
          { arch: 0.15, fold: 0.25, roll: R.g(0.3) },
        );
    }
  },
  mat(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.01, sward: 0.05, ...o });
    const cr = o.cr || 0.25,
      g = o.ground || (() => p[1]),
      st = o.stretch || 1.8,
      ca = Math.cos(o.ang || 0),
      sa = Math.sin(o.ang || 0),
      n = o.n || 160;
    for (let i = 0; i < n; i++) {
      let [dx, dz] = R.disc(cr);
      const f = Math.hypot(dx, dz) / cr;
      dx *= st;
      const x = p[0] + dx * ca - dz * sa,
        z = p[2] + dx * sa + dz * ca,
        y = g(x, z) - 0.015;
      const q = R(),
        a = R() * TAU;
      const c =
        q < 0.3
          ? mul([0.2, 0.1, 0.045], R.r(0.7, 1.2))
          : q < 0.55
            ? mul([0.3, 0.24, 0.13], R.r(0.7, 1.1))
            : q < 0.75
              ? mul([0.1, 0.11, 0.035], R.r(0.7, 1.2))
              : B.green([0.08, 0.12, 0.04]);
      if (q > 0.55 && q < 0.75) {
        B.pod([x, y, z], norm([R.g(0.5), 1, R.g(0.5)]), H * 0.5 * (1 - f * 0.5), 0.014, c, M_FLESH);
        continue;
      }
      B.leaf(
        [x, y, z],
        dirAE(a, q < 0.55 ? R.r(0.05, 0.4) : R.r(0.5, 1.2)),
        H * R.r(0.8, 1.8) * (1 - f * 0.5),
        0.005,
        BLADE,
        c,
        { arch: 0.15, mat: M_BLADE, cls: 1, fl: 0.005, roll: R.g(0.5) },
      );
    }
  },
  moss(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0, sward: 0.04, ...o });
    const cr = o.cr || 0.15,
      g = o.ground || (() => p[1]),
      n = o.n || 30;
    const tone = noise(p[0] * 2, p[2] * 2, 9);
    const base = tone < 0.4 ? [0.09, 0.12, 0.03] : tone < 0.65 ? [0.13, 0.14, 0.04] : [0.17, 0.11, 0.05];
    for (let i = 0; i < n; i++) {
      const [dx, dz] = R.disc(cr),
        x = p[0] + dx,
        z = p[2] + dz,
        y = g(x, z);
      if (Math.abs(y - p[1]) > 0.2) continue;
      const c = mul(base, R.r(0.75, 1.25));
      if (R() < 0.2)
        B.leaf(
          [x, y, z],
          dirAE(R() * TAU, R.r(0.05, 0.3)),
          R.r(0.06, 0.12),
          0.005,
          BLADE,
          mul([0.28, 0.22, 0.12], R.r(0.7, 1.1)),
          { arch: 0.1, mat: M_BLADE, cls: 0, fl: 0 },
        );
      else
        B.leaf([x, y + 0.005, z], dirAE(R() * TAU, R.r(0.1, 0.5)), H * R.r(0.8, 1.4), H * 0.35, ROUND, c, {
          arch: 0.3,
          fold: -0.3,
          mat: M_DRY,
          cls: 0,
          fl: 0,
        });
    }
  },
  forb(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.03, ...o });
    const lc = B.green(o.leaf || LEAFG, o.age || 0);
    let a = R() * TAU;
    const n = o.n || 4;
    for (let i = 0; i < n; i++) {
      a += GOLD;
      const [dx, dz] = R.disc(0.06);
      fernLeaf(
        B,
        [p[0] + dx, p[1] + H * R.r(0.1, 0.5), p[2] + dz],
        dirAE(a, R.r(0.4, 1.0)),
        H * R.r(0.6, 0.9),
        B.green(lc, R() < 0.15 ? 0.5 : 0),
        { roll: R.g(0.4) },
      );
    }
  },
  dock(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.02, ...o });
    const lc = B.green([0.06, 0.1, 0.03]);
    let a = R() * TAU;
    for (let i = 0; i < 8; i++) {
      a += GOLD;
      const L = H * R.r(0.8, 1.3);
      B.leaf(p, dirAE(a, R.r(0.4, 1.1)), L, L * 0.17, OVATE, B.green(lc, R() < 0.2 ? 0.5 : 0), {
        arch: 0.2,
        fold: 0.3,
        roll: R.g(0.3),
        curl: R.g(0.06),
      });
    }
  },
};
