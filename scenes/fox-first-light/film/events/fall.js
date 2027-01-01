import {
  G,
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
  QI,
  qmul,
  qvec,
  qrot,
  qnorm,
  qconj,
  qax,
  rng,
} from './util.js';
import { SNOW, lump, emitPiece } from './snow.js';

export const FALL = {
  erode: 0.16,
  powder: 0.12,
  breakV: 1.5,
  shatter: 2.5,
  eject: (53 * Math.PI) / 180,
  ejectShare: 0.03,
  sink: 0.6,
};

const lerp_ = (a, b, u) => a + (b - a) * u;
export class Fall {
  constructor(o) {
    this.o = o;
    this.R = rng(o.seed || 11);
    this.ground = o.ground;
    this.sc = o.sc || 1;
    this.bodies = [];
    this.marks = [];
    this.emits = [];
    this.stirs = [];
    this.amount = o.amount ?? 1;
    this.stats = { released: 0, mass: 0, broken: 0, shattered: 0, rested: 0, air: 0 };
    this.budget = o.budget ?? 2500;
    this.used = 0;
  }
  add(pc, bake, mesh, o = {}) {
    const b = {
      pc,
      bone: bake.bone([0, 0, 0]),
      state: 0,
      p: pc.c.slice(),
      q: QI,
      v: [0, 0, 0],
      w: [0, 0, 0],
      s: 1,
      m: pc.m,
      m0: pc.m,
      r: Math.cbrt((pc.vol * 0.75) / Math.PI),
      weak: cl(this.R.logn(1, 0.4), 0.4, 2.5),
      kids: null,
      ...o,
    };
    b.rad = Math.max(0.006, b.r);
    if (mesh) emitPiece(mesh, pc, b.bone.i);
    this.bodies.push(b);
    return b;
  }
  fracture(b, bake, mesh, n) {
    const R = this.R,
      pc = b.pc;
    b.kids = [];
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 0 : (i / (n - 1) - 0.5) * 0.7;
      const off = add(add(mul(pc.T, u * pc.len), mul(pc.X, R.g(pc.w * 0.3))), mul(pc.U, R.g(pc.h * 0.15)));
      const k = (R.r(0.6, 1.15) / Math.cbrt(n)) * 0.95;
      const q0 = Math.cbrt(pc.len * 0.5 * pc.h * 0.5 * pc.w) * k;
      const sz = [
        Math.max(0.008, lerp_(q0, pc.len * 0.5 * k, 0.5)),
        Math.max(0.007, lerp_(q0 * 0.8, pc.h * 0.5 * k * 1.2, 0.5)),
        Math.max(0.008, lerp_(q0, pc.w * k, 0.5)),
      ];
      const L = lump(R, add(pc.c, off), add(pc.T, R.v(0.4)), sz, { nu: 7, nv: 5, cuts: 3, rough: 1.4 });
      const c = this.add(L, bake, mesh, { state: -1, off, gen: 1, host: b });
      b.kids.push(c);
    }
    const tot = b.kids.reduce((s, c) => s + c.m, 0);
    for (const c of b.kids) {
      c.share = c.m / tot;
    }
  }
  release(b, t, v, w, slide) {
    b.state = 1;
    b.t = t;
    b.v = v.slice();
    b.w = w.slice();
    b.slide = slide || null;
    b.dist = 0;
    b.acc = 0;
    b.vb = FALL.breakV * b.weak * (b.gen ? 1.8 : 1) * cl(0.05 / Math.max(b.pc.len * 0.5, 0.02), 0.6, 1.6);
    if (!b.gen) {
      this.stats.released++;
      this.stats.mass += b.m;
    }
    if (!b.kids && !b.gen && !b.shatter) b.crumb = this.R.r(0.1, 0.45);
  }
  puff(kind, t, p, v, mass, n, spread, o = {}) {
    this.emits.push({ kind, t, p, v, mass, n, spread, ...o });
    this.stats.air += mass;
  }
  step(t, dt, wind) {
    const R = this.R;
    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i];
      if (b.state !== 1) continue;
      const age = t - b.t;
      if (b.slide && age < b.slide.T) {
        const S = b.slide,
          sp = S.at();
        const n = sp.n,
          gn = -G * n[1];
        let gt = [-n[0] * gn, -G - n[1] * gn, -n[2] * gn];
        gt = ma(gt, S.dir, G * S.push);
        const gl = len(gt),
          fr = SNOW.mu * 0.5 * Math.abs(gn) * (1 - age / S.T);
        const a = gl > fr ? mul(gt, (gl - fr) / gl) : [0, 0, 0];
        S.v = ma(S.v, a, dt);
        S.d = ma(S.d, S.v, dt);
        const roll = qvec(mul(S.axis, (len(S.d) / Math.max(0.02, b.rad)) * 0.6));
        const np = add(sp.p, S.d);
        b.v = mul(sub(np, b.p), 1 / dt);
        b.p = np;
        b.q = qnorm(qmul(roll, sp.q));
        if (age + dt >= S.T) {
          b.v = add(sp.v, S.v);
          b.w = add(mul(S.axis, cl(len(S.v) / Math.max(0.03, b.rad), 1, 9) * 0.5), R.v(1.5));
          b.slide = null;
          this.puff(0, t, b.p, b.v, b.m * 0.04, 3, 0.25, { r: b.rad });
          b.m *= 0.96;
        }
        continue;
      }
      const rel = sub(b.v, wind),
        sp = len(rel),
        area = Math.PI * b.rad * b.rad * (b.gen ? 1 : 1.3);
      const kd = (0.5 * SNOW.rhoAir * SNOW.cd * area) / Math.max(b.m, 1e-5);
      const f = 1 / (1 + kd * sp * dt);
      b.v = [wind[0] + rel[0] * f, wind[1] + rel[1] * f - G * dt, wind[2] + rel[2] * f];
      const d = mul(b.v, dt);
      b.p = add(b.p, d);
      b.dist += len(d);
      b.q = qnorm(qmul(qvec(mul(b.w, dt)), b.q));
      const er = Math.min(
        b.m * 0.5,
        ((b.m0 * FALL.erode * (b.weak > 1 ? 0.6 : 1.4)) / b.weak) *
          len(d) *
          (0.3 + (sp * sp) / 9) *
          (this.o.erode ?? 1),
      );
      b.m -= er;
      b.acc += er;
      b.s = Math.cbrt(Math.max(0.05, b.m / b.m0));
      const quantum = Math.max(b.m0 * 0.02, 0.0003 * this.sc ** 3);
      if (b.acc > quantum) {
        this.puff(2, t, b.p, b.v, b.acc, 1, 0.12, { r: b.rad * b.s, trail: b });
        b.acc = 0;
      }
      if (((t * 60) | 0) !== b.ls) {
        b.ls = (t * 60) | 0;
        this.stirs.push({ t, p: b.p, v: b.v, r: b.rad * b.s * 1.5 });
      }
      if (b.crumb != null && age > b.crumb + 0.1) {
        this.puff(2, t, b.p, b.v, b.m * 0.5, this.o.grain ? 3 : 6, this.o.grain ? 0.2 : 0.35, {
          r: b.rad,
          trail: b,
          coarse: 1,
        });
        b.state = 3;
        b.s = 0;
        continue;
      }
      if (b.kids && sp > b.vb && age > 0.05) {
        this.split(b, t);
        continue;
      }
      if (b.s < (b.gen ? 0.6 : 0.45)) {
        this.puff(2, t, b.p, b.v, b.m, 4, 0.3, { r: b.rad * b.s });
        b.state = 3;
        b.s = 0;
        continue;
      }
      const gy = this.ground(b.p[0], b.p[2]);
      if (b.p[1] - b.rad * b.s * 0.5 < gy) this.land(b, t, gy);
    }
  }
  split(b, t) {
    const R = this.R;
    this.stats.broken++;
    const lost = R.r(0.15, 0.3);
    this.puff(2, t, b.p, b.v, b.m * lost, 6, 0.4, { r: b.rad });
    for (const c of b.kids) {
      const off = mul(qrot(b.q, c.off), b.s);
      c.p = add(b.p, off);
      c.q = b.q;
      c.m = c.m0 = b.m * (1 - lost) * c.share;
      c.s0 = b.s;
      const v = add(add(b.v, cross(b.w, off)), add(mul(nrm(add(off, [0, 1e-4, 0])), R.r(0.15, 0.5)), R.v(0.2)));
      if (c.weak < (this.o.crumble ?? 1.0)) {
        this.puff(2, t, c.p, v, c.m * 0.5, 5, 0.3, { r: c.rad, trail: c, coarse: 1 });
        continue;
      }
      this.release(c, t, v, add(mul(b.w, 1.3), R.v(5)));
    }
    b.state = 3;
    b.s = 0;
  }
  land(b, t, gy) {
    const R = this.R,
      sp = len(b.v),
      E = 0.5 * b.m * sp * sp,
      r = b.rad * b.s;
    const p = [b.p[0], gy, b.p[2]];
    const A = Math.PI * r * r,
      pen = cl(E / (A * 700 * 2.5 + 1e-6), 0.004, 0.12 * Math.max(1, this.sc));
    const vc = FALL.shatter * (0.7 + 0.5 * b.weak);
    if (sp > vc || b.shatter) {
      this.stats.shattered++;
      const keep = R.r(0.15, 0.4) * (b.gen ? 1 : 0.8);
      const ve = cl(1.0 * Math.pow(Math.max(E, 1e-3), 0.18) * 1.3, 0.5, 2.6);
      this.puff(
        3,
        t,
        [p[0], gy + 0.01, p[2]],
        [b.v[0] * 0.3, ve, b.v[2] * 0.3],
        b.m * 0.15,
        cl(Math.round(3 + 10 * Math.pow(E, 0.7)), 3, 22),
        ve,
        { r: r * 1.2, E },
      );
      this.marks.push({
        x: p[0],
        z: p[2],
        t,
        r: r * 1.5 + 0.01,
        depth: pen,
        heap: (b.m * 0.6) / SNOW.rho,
        E,
        seed: R(),
      });
      if (b.kids) {
        for (const c of b.kids) {
          if (R() < 0.4) continue;
          const a = R() * 6.283,
            d = r * R.r(0.3, 1.6);
          c.p = [p[0] + Math.cos(a) * d, 0, p[2] + Math.sin(a) * d];
          c.p[1] = this.ground(c.p[0], c.p[2]) - c.rad * 0.2;
          c.q = qax(R.dir(), R() * 6);
          c.state = 2;
          c.s = R.r(0.5, 0.8);
          c.s0 = b.s;
          c.tl = t;
        }
        b.state = 3;
        b.s = 0;
      } else if (R() < 0.55) {
        b.state = 2;
        b.s *= 0.45 + keep;
        b.p = [p[0], gy - r * 0.25, p[2]];
        b.tl = t;
      } else {
        b.state = 3;
        b.s = 0;
      }
    } else {
      this.stats.rested++;
      b.state = 2;
      b.p = [p[0], gy + r * (0.5 - FALL.sink) - pen * 0.3, p[2]];
      b.tl = t;
      this.puff(3, t, [p[0], gy + 0.01, p[2]], [0, 0.6, 0], b.m * 0.05, 2, 0.6, { r, E });
      this.marks.push({
        x: p[0],
        z: p[2],
        t,
        r: r * 1.3 + 0.008,
        depth: pen * 0.7,
        heap: (b.m * 0.2) / SNOW.rho,
        E,
        seed: R(),
      });
    }
  }
  record(bake, f) {
    for (const b of this.bodies) {
      if (b.state === -1) {
        if (f === 0) bake.key(b.bone, 0, b.host.p, b.host.q, 0);
        continue;
      }
      if (b.state === 3 && b.gone) continue;
      const s = b.state === 3 ? 0 : b.s * (b.s0 ?? 1);
      if (b.state === 3) {
        bake.key(b.bone, f, b.p, b.q, 0.0001);
        b.gone = true;
        continue;
      }
      if (b.state === 2 && b.done) continue;
      if (b.gen && !b.shown) {
        if (f > 0) bake.key(b.bone, f - 1, b.p, b.q, 0.0001);
        b.shown = true;
      }
      bake.key(b.bone, f, b.p, b.q, Math.max(s, 0.0001));
      if (b.state === 2) b.done = true;
    }
  }
  fill(air, o = {}) {
    const R = this.R,
      amt = this.amount;
    let total = 0;
    for (const e of this.emits) total += e.n;
    const k = Math.min(1.5, this.budget / Math.max(1, total * 3)) * amt;
    const cnt = (x) => {
      const y = x * k;
      return Math.floor(y) + (R() < y - Math.floor(y) ? 1 : 0);
    };
    const life = o.life ?? 3.2;
    for (const e of this.emits) {
      const r = e.r || 0.02;
      if (e.kind === 3) {
        const n = cnt(e.n * 2.2),
          lobes = 5 + ((R() * 4) | 0),
          ph = R() * 6.28;
        for (let i = 0; i < n; i++) {
          const az = ph + ((((R() * lobes) | 0) + R.g(0.18)) / lobes) * 6.283,
            el = FALL.eject + R.g(0.12),
            sp = e.spread * R.r(0.35, 1.15);
          const d = [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)];
          const p = [e.p[0] + d[0] * r, e.p[1] + R() * 0.02, e.p[2] + d[2] * r];
          air.emit(
            0,
            e.t + R() * 0.04,
            p,
            [d[0] * sp + e.v[0], d[1] * sp, d[2] * sp + e.v[2]],
            this.o.grain
              ? cl(R.logn(this.o.grain, 0.35), 0.002, this.o.grainMax ?? 0.0048)
              : cl(R.logn(0.0022, 0.5), 0.0008, 0.008),
            e.mass / Math.max(1, n),
            this.o.grainLife ?? 1.6,
          );
        }
        const m = cnt(e.n * 0.8 * (this.o.fine ?? 1));
        for (let i = 0; i < m; i++) {
          const az = R() * 6.283,
            sp = e.spread * R.r(0.3, 0.9);
          air.emit(
            1,
            e.t + R() * 0.08,
            [e.p[0] + Math.cos(az) * r, e.p[1] + 0.03 + R() * 0.05, e.p[2] + Math.sin(az) * r],
            [Math.cos(az) * sp + e.v[0], sp * R.r(0.3, 1.0), Math.sin(az) * sp + e.v[2]],
            cl(R.logn(0.00022, 0.35), 0.0001, 0.0005),
            (e.mass * 0.5) / Math.max(1, m),
            life * R.r(0.5, 1.0),
          );
        }
        continue;
      }
      let streak = null;
      if (e.trail) {
        const b = e.trail;
        b.streaks ||= Array.from({ length: 3 }, () => ({ o: R.v(0.7), d: R.logn(0.0024, 0.5), v: R.v(0.12) }));
        streak = b.streaks[(R() * 3) | 0];
      }
      const src = e.trail ? e.trail.host || e.trail : null;
      if (src && src.veil === undefined) src.veil = R() < 0.45 ? R.r(1.2, 2.6) : 0.15;
      const vk = (src ? src.veil : 0.8) * (this.o.fine ?? 1);
      const ng = cnt(e.n * (e.kind === 0 ? 2 : 2.4)),
        nf = e.kind === 0 ? cnt(e.n * 0.3 * vk) : cnt(e.n * 1.3 * vk);
      for (let i = 0; i < ng; i++) {
        const off = streak && R() < 0.75 ? add(mul(streak.o, r), R.v(r * 0.25)) : R.v(r * 0.7);
        const d = this.o.grain
          ? cl(R.logn(this.o.grain * (e.coarse ? 1.5 : 1), 0.4), 0.002, this.o.grainMax ?? 0.0048)
          : cl(R.logn((streak ? streak.d : 0.0022) * (e.coarse ? 1.4 : 1), 0.45), 0.0007, 0.014);
        const v = add(add(mul(e.v, R.r(0.75, 1.0)), R.v(e.spread)), streak ? streak.v : [0, 0, 0]);
        air.emit(
          0,
          e.t + R() * 0.03,
          add(e.p, off),
          v,
          d,
          (e.mass * (1 - FALL.powder)) / Math.max(1, ng),
          this.o.grainLife ?? 2.5,
        );
      }
      for (let i = 0; i < nf; i++) {
        const off = streak ? add(mul(streak.o, r * 1.2), R.v(r * 0.35)) : R.v(r);
        air.emit(
          1,
          e.t + R() * 0.05,
          add(e.p, off),
          add(add(mul(e.v, R.r(0.6, 0.95)), R.v(e.spread * 0.5)), streak ? streak.v : [0, 0, 0]),
          cl(R.logn(0.0003, 0.4), 0.00012, 0.0008),
          (e.mass * FALL.powder * vk) / Math.max(1, nf),
          life * R.r(0.5, 1.1),
        );
      }
    }
    for (const s of this.stirs) air.stir(s.t, s.p, s.v, s.r, 1.5);
  }
}
