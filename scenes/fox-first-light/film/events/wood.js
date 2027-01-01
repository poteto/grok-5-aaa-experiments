import {
  add,
  sub,
  mul,
  ma,
  dot,
  len,
  nrm,
  cross,
  mix,
  cl,
  ss,
  sat,
  lerp,
  vn3,
  vn1,
  spline,
  perp,
  qrot,
  qmul,
  qvec,
  qnorm,
  QI,
} from './util.js';
import { K, tube } from './mesh.js';

export function rigRods(tree, bake) {
  for (const r of tree.rods) r.bones = r.P0.map((p) => bake.bone(p));
}
export function keyRods(tree, bake, f) {
  for (const r of tree.rods) for (let j = 0; j <= r.n; j++) bake.key(r.bones[j], f, r.P[j], r.Q[j]);
}
export function bind(r, s) {
  const i = cl(Math.floor(s), 0, r.n - 1);
  return { b0: r.bones[i].i, b1: r.bones[i + 1].i, w: cl(s - i, 0, 1) };
}

const TWIG_A = [0.105, 0.075, 0.07],
  TWIG_B = [0.16, 0.13, 0.125];

export function meshRod(M, R, r, o = {}) {
  const sc = o.sc || 1,
    r0 = r.rad[0],
    sub_ = r.level === 0 ? (o.detail ? 5 : 4) : 2,
    sides = r0 > 0.03 ? 14 : r0 > 0.012 ? 10 : r0 > 0.005 ? (o.detail ? 8 : 7) : 5;
  const rings = [];
  let s = 0,
    prev = null;
  const knots = (r.kids || []).map((c) => ({
    j: c.at + (c.off ? dot(c.off, nrm(r.seg[Math.min(c.at, r.n - 1)])) / r.h[Math.min(c.at, r.n - 1)] : 0),
    d: nrm(c.seg[0]),
    k: c.rad[0] / r.rad[Math.min(c.at, r.n)],
  }));
  const burls = Array.from({ length: r.level === 0 ? (o.detail ? 9 : 4) : 1 }, () => ({
    s: R.r(0.5, r.n - 1),
    a: R() * 6.28,
    k: R.r(0.1, 0.25),
  }));
  const start = r.parent ? -0.0 : o.bury ? -1 : 0;
  const seed = (r.seed ?? R()) * 0.99;
  for (let i = start * sub_; i <= r.n * sub_; i++) {
    const u = i / sub_;
    let p, rad;
    if (u < 0) {
      p = ma(r.P0[0], nrm(r.seg[0]), u * r.h[0] * 0.6);
      rad = r0;
    } else {
      p = spline(r.P0, u);
      const a = Math.min(r.n - 1, Math.floor(u));
      rad = lerp(r.rad[a], r.rad[a + 1], u - a);
    }
    if (prev) s += len(sub(p, prev));
    prev = p;
    if (r.parent) rad *= 1 + 0.35 * Math.exp(-u * 3);
    else if (o.bury) rad *= 1 + 0.3 * Math.exp(-Math.max(u, 0) * 1.5);
    for (const k of knots) rad *= 1 + 0.18 * k.k * Math.exp(-(((u - k.j) * 2.2) ** 2));
    rad *= (1 + 0.05 * (vn1((s * 9) / sc, seed * 10) - 0.5) * 2) * (o.girth || 1);
    const white = sat((o.white ?? 1) * ss(0.006 * (o.wk || 1), 0.016 * (o.wk || 1), rad));
    const b = bind(r, Math.max(0, u));
    let scar = 0;
    for (const k of knots) {
      const du = (u - k.j) * r.h[0];
      scar = Math.max(scar, Math.exp(-(((du + 0.02) / 0.035) ** 2)) * Math.min(1, k.k * 1.6));
    }
    if (r.parent) scar = Math.max(scar, 0.8 * Math.exp(-u * 4));
    rings.push({
      p,
      r: rad,
      ...b,
      s: o.bury ? s : s + seed * 10,
      c: [white, o.snowy ? o.snowy(u) : 0, seed + (o.bury && o.detail ? 1 : 0)],
      u,
      e: scar,
    });
  }
  if (r.parent) {
    const f = rings[0];
    rings.unshift({ ...f, p: ma(f.p, nrm(r.seg[0]), -r.parent.rad[r.at] * 0.5), r: f.r * 1.05 });
  }
  tube(M, rings, sides, K.BARK, {
    disp: (i, a, g) => {
      let d = 1 + 0.06 * Math.sin(a * 3 + g.u * 0.7 + seed * 9) + 0.04 * Math.sin(a * 5 - g.u * 1.3);
      for (const b of burls) {
        const da = Math.atan2(Math.sin(a - b.a), Math.cos(a - b.a));
        d += b.k * (o.detail ? 1.6 : 1) * Math.exp(-(((g.u - b.s) * 2.5) ** 2) - da * da * 2);
      }
      return d;
    },
  });
}

export function meshTwig(M, R, t, bone, o = {}) {
  const n = t.pts.length - 1,
    col = mix(TWIG_A, TWIG_B, t.tone * t.tone),
    g = R.r(0.85, 1.15);
  let s = 0;
  const rings = [];
  for (let i = 0; i <= n; i++) {
    const p = t.pts[i];
    if (i) s += len(sub(p, t.pts[i - 1]));
    const u = i / n,
      r = lerp(t.r0, t.r1, u) * (i === n ? 0.6 : 1);
    const c = [col[0] * g * (0.9 + 0.25 * u), col[1] * g * (0.95 + 0.1 * u), col[2] * g * (1.0 - 0.05 * u)],
      e = 0.75 + 0.25 * u;
    if (o.beads && i > 0 && i < n && (i + ((t.tone * 7) | 0)) % 2 === 0) {
      const a = t.pts[i - 1],
        b = t.pts[i + 1],
        f = Math.min(0.3, 0.008 / (t.L / n));
      rings.push(
        { p: mix(p, a, f), r, b0: bone, s, c, e },
        { p, r: r * 1.9 + 0.0006, b0: bone, s, c: [c[0] * 1.25, c[1] * 1.05, c[2] * 0.9], e },
        { p: mix(p, b, f), r, b0: bone, s, c, e },
      );
    } else rings.push({ p, r, b0: bone, s, c, e });
  }
  tube(M, rings, 3, K.TWIG, { rot: R() * 3 });
  const tip = t.pts[n],
    d = nrm(sub(tip, t.pts[n - 1]));
  if (t.depth >= 1 && R() < (o.buds ?? 0.5)) {
    const L = 0.007,
      c = [0.16 * g, 0.1 * g, 0.07 * g];
    tube(
      M,
      [
        { p: tip, r: 0.0008, b0: bone, s: 0, c },
        { p: ma(tip, d, L * 0.5), r: 0.0019, b0: bone, s: 0.5, c },
        { p: ma(tip, d, L), r: 0.0004, b0: bone, s: 1, c },
      ],
      3,
      K.TWIG,
    );
  }
  if (t.depth <= 1 && R() < (o.catkins ?? 0.06)) {
    for (let k = 0; k < 2; k++) {
      const dd = nrm(add(add(mul(d, 0.5), [0, -0.8, 0]), R.v(0.35))),
        L = R.r(0.02, 0.035),
        c = [0.17, 0.13, 0.08];
      tube(
        M,
        [0, 0.15, 0.5, 0.85, 1].map((u) => ({
          p: ma(ma(tip, dd, L * u), [0, -1, 0], L * 0.2 * u * u),
          r: 0.0026 * Math.sin(Math.PI * (0.1 + 0.85 * u)) + 0.0006,
          b0: bone,
          s: u,
          c,
        })),
        4,
        K.TWIG,
      );
    }
  }
}

export class Sprays {
  constructor(twigs, bake, R) {
    this.map = new Map();
    this.list = [];
    for (const t of twigs) {
      const key = t.rod.id * 100 + t.j;
      let s = this.map.get(key);
      if (!s) {
        s = {
          rod: t.rod,
          j: t.j,
          bone: bake.bone(t.rod.P0[t.j]),
          L: 0,
          n: 0,
          dir: [0, 0, 0],
          x: [0, 0, 0],
          v: [0, 0, 0],
        };
        this.map.set(key, s);
        this.list.push(s);
      }
      if (t.depth === 0 || !s.n) {
        s.L = Math.max(s.L, t.L);
        s.dir = add(s.dir, sub(t.pts[t.pts.length - 1], t.pts[0]));
        s.n++;
      }
      t.spray = s;
    }
    for (const s of this.list) {
      s.dir = nrm(s.dir);
      const L = Math.max(0.15, s.L);
      const fb = 0.28 * (0.0013 / (L * L)) * Math.sqrt(9.9e9 / 850),
        fp = Math.sqrt((1.5 * 9.81) / L) / 6.283;
      s.w = 6.283 * cl(Math.hypot(fb, fp) * R.r(0.85, 1.15), 1.8, 6);
      s.z = 0.1;
      s.Lm = L;
    }
  }
  step(dt) {
    for (const s of this.list) {
      if (s.still) continue;
      const a = s.rod.Acc[s.j];
      for (let k = 0; k < 3; k++) {
        s.v[k] += (-s.w * s.w * s.x[k] - 2 * s.z * s.w * s.v[k] - a[k] * 0.8) * dt;
        s.x[k] = cl(s.x[k] + s.v[k] * dt, -0.5 * s.Lm, 0.5 * s.Lm);
      }
    }
  }
  key(bake, f) {
    for (const s of this.list) {
      const q = s.rod.Q[s.j],
        d = qrot(q, s.dir),
        rv = mul(cross(d, s.x), 1.3 / s.Lm);
      bake.key(s.bone, f, s.rod.P[s.j], qnorm(qmul(qvec(rv), q)));
    }
  }
}
