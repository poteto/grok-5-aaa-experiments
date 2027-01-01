import {
  G,
  qfrom,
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
  rng,
  flat,
  spline,
  QI,
  qmul,
  qrot,
  qax,
  qnorm,
  qvec,
  perp,
  UP,
} from './util.js';
import { MAT } from './rod.js';
import { walk, taper, twigs } from './grow.js';
import { SNOW, emitPiece } from './snow.js';
import { layer } from './blanket.js';
import { Mesh } from './mesh.js';
import { Bake } from './bake.js';
import { AirSim } from './air.js';
import { FALL } from './fall.js';
import { rigRods, keyRods, meshRod, meshTwig, Sprays } from './wood.js';
import { track } from './brush.js';

export const SHRUB = {
  cause: 'touch',
  pre: 0.3,
  dur: 3.0,
  tall: 0.66,
  back: 1.05,
  depth: 0.024,
  piece: 0.03,
  lift: 0.3,
  zeta: 0.1,
  hold: 0.18,
  give: 0.04,
  crack: 5.0,
  lag: 0.09,
  stagger: 0.13,
  splay: 0.6,
  keep: 0.45,
  wind: 0.5,
  life: 0.7,
  drift: 0.6,
  quality: 1,
};

class Stem {
  constructor(P, rad, id, R) {
    this.P0 = P;
    this.n = P.length - 1;
    this.rad = rad;
    this.id = id;
    this.level = 0;
    this.kids = [];
    this.parent = null;
    this.seed = R();
    this.seg = [];
    this.h = [];
    let L = 0;
    for (let i = 0; i < this.n; i++) {
      const d = sub(P[i + 1], P[i]);
      this.seg.push(d);
      this.h.push(len(d));
      L += len(d);
    }
    this.L = L;
    const e = sub(P[this.n], P[0]),
      out = Math.hypot(e[0], e[2]) > 0.02 ? flat(e) : [1, 0, 0];
    this.out = out;
    this.A = nrm(cross(out, [0, -1, 0]));
    this.B = UP;
    this.P = P.map((p) => p.slice());
    this.Q = P.map(() => QI);
    this.V = P.map(() => [0, 0, 0]);
    this.Acc = P.map(() => [0, 0, 0]);
    const phi = Array.from({ length: this.n }, (_, i) => 0.45 + (1.1 * (i + 0.5)) / this.n),
      s = phi.reduce((a, b) => a + b);
    this.phi = phi.map((v) => v / s);
    this.phi2 = Array.from({ length: this.n }, (_, i) => (Math.sin(((i + 0.5) / this.n) * 6.283 - 0.6) / this.n) * 3);
    const r = rad[0] * 0.8;
    this.f = cl(((0.56 * r) / (L * L)) * Math.sqrt(MAT.birch.E / MAT.birch.rho) * 0.3, 1.4, 2.6) * R.r(0.88, 1.12);
    this.phi3 = Array.from({ length: this.n }, (_, i) => (Math.cos(((i + 0.5) / this.n) * 3.4) / this.n) * 2.5);
    this.q = [0, 0, 0, 0];
    this.qd = [0, 0, 0, 0];
    this.eq = [0, 0, 0, 0];
    this.load = 0;
    this.load0 = 0;
    this.lift = 0;
  }
  pose() {
    let q = QI,
      p = this.P0[0];
    if (this.up) {
      q = this.up.Q[this.at];
      p = this.up.P[this.at];
      this.P[0] = p;
      this.Q[0] = q;
    }
    for (let i = 0; i < this.n; i++) {
      q = qmul(
        qmul(qax(this.B, this.q[2] * this.phi[i]), q),
        qax(this.A, this.q[0] * this.phi[i] + this.q[1] * this.phi2[i] + this.q[3] * this.phi3[i]),
      );
      p = add(p, qrot(q, this.seg[i]));
      this.P[i + 1] = p;
      this.Q[i + 1] = q;
    }
  }
  step(dt, zeta) {
    const left = this.load0 ? this.load / this.load0 : 0;
    this.eq[0] = -this.lift * (1 - left);
    const w0 = (6.283 * this.f) / Math.sqrt(1 + 1.2 * left);
    for (let k = 0; k < 4; k++) {
      const w = w0 * (k === 1 ? 2.6 : k === 2 ? 1.1 : k === 3 ? 1.5 : 1),
        z = zeta * (k === 1 || k === 3 ? 1.4 : 1);
      this.qd[k] = (this.qd[k] - dt * w * w * (this.q[k] - this.eq[k])) / (1 + dt * 2 * z * w + dt * dt * w * w);
      this.q[k] = cl(this.q[k] + dt * this.qd[k], -1.0, 1.0);
    }
    const prev = this.P.slice();
    this.pose();
    for (let j = 1; j <= this.n; j++)
      for (let k = 0; k < 3; k++) {
        const v = (this.P[j][k] - prev[j][k]) / dt;
        this.Acc[j][k] += (cl((v - this.V[j][k]) / dt, -150, 150) - this.Acc[j][k]) * 0.35;
        this.V[j][k] = v;
      }
  }
  jac(j) {
    const a = [0, 0, 0],
      b = [0, 0, 0];
    for (let i = 0; i < j; i++) {
      const r = sub(this.P0[j], this.P0[i]),
        da = cross(this.A, r),
        db = cross(this.B, r);
      for (let k = 0; k < 3; k++) {
        a[k] += da[k] * this.phi[i];
        b[k] += db[k] * this.phi[i];
      }
    }
    return [a, b];
  }
  reach(j, d, lim = 0.7) {
    const [a, b] = ((this.J ||= {})[j] ||= this.jac(j));
    const aa = dot(a, a) + 0.004,
      bb = dot(b, b) + 0.004,
      ab = dot(a, b),
      ad = dot(a, d),
      bd = dot(b, d),
      det = aa * bb - ab * ab || 1e-6;
    return [cl((bb * ad - ab * bd) / det, -lim, lim), cl((aa * bd - ab * ad) / det, -lim, lim)];
  }
  kick(j, v, whip = 1.5) {
    const [a, b] = this.reach(j, v, 6);
    this.qd[0] += a;
    this.qd[2] += b;
    this.qd[1] += whip;
  }
  press(j, d, k, dt) {
    const M = [0, 2, 3],
      q0 = this.q.slice(),
      p0 = (this.pose(), this.P[j]);
    const J = M.map((m) => {
      this.q[m] += 0.02;
      this.pose();
      const r = mul(sub(this.P[j], p0), 50);
      this.q[m] = q0[m];
      return r;
    });
    const e = sub(add(this.P0[j], d), p0),
      dq = [0, 0, 0],
      res = e.slice();
    for (let it = 0; it < 6; it++)
      for (let i = 0; i < 3; i++) {
        const x = dot(J[i], res) / (dot(J[i], J[i]) + 0.01);
        dq[i] += x;
        for (let c = 0; c < 3; c++) res[c] -= J[i][c] * x;
      }
    M.forEach((m, i) => {
      const nq = cl(q0[m] + dq[i] * k, -0.8, 0.8);
      this.qd[m] = lerp(this.qd[m], cl((nq - q0[m]) / dt, -6, 6), 0.4);
      this.q[m] = nq;
    });
    this.pose();
  }
}

function bowed(R, a, b, top, n, o = {}) {
  const D = sub(b, a),
    X = Math.max(0.05, Math.hypot(D[0], D[2])),
    Y = D[1],
    dir = flat(D),
    side = [-dir[2], 0, dir[0]];
  const a0 = o.a0 ?? 0.2,
    g0 = o.g ?? 0.3,
    kk = o.kink ?? 1,
    kn = [
      [R.r(0.2, 0.4), R.r(0.05, 0.12) * kk],
      [R.r(0.55, 0.75), R.r(0.04, 0.1) * kk],
    ];
  const shape = (u) => {
    let f = g0 * u + (1 - g0) * Math.pow(u, 1.7);
    for (const [c, k] of kn) f += k * ss(c - 0.06, c + 0.06, u);
    return f;
  };
  const run = (A) => {
    let x = 0,
      y = 0,
      t = 0;
    const pts = [[0, 0]];
    for (let i = 0; i < n; i++) {
      const an = a0 + A * shape((i + 0.5) / n);
      x += Math.sin(an) / n;
      y += Math.cos(an) / n;
      t = Math.max(t, y);
      pts.push([x, y]);
    }
    return { x, y, t, pts };
  };
  let best = null;
  for (let A = 0.3; A <= 4.2; A += 0.05) {
    const S = run(A);
    if (S.x < 0.1) continue;
    const L = Math.hypot(X, Y) / Math.hypot(S.x, S.y),
      rot = Math.atan2(Y, X) - Math.atan2(S.y, S.x);
    const c = Math.cos(rot),
      s = Math.sin(rot);
    let t = 0;
    for (const [x, y] of S.pts) t = Math.max(t, (x * s + y * c) * L);
    const err = Math.abs(t - top) * 4 + Math.abs(rot) * 0.6;
    if (!best || err < best.err) best = { err, S, L, c, s };
  }
  const { S, L, c, s } = best,
    sw = R.g(o.sway ?? 0.04);
  let w = 0;
  return S.pts.map(([x, y], i) => {
    const u = i / n;
    w = w * 0.5 + R.g(0.008);
    const k = Math.sin(Math.PI * u);
    return add(ma(ma(a, dir, (x * c - y * s) * L), side, (sw + w) * k), [0, (x * s + y * c) * L, 0]);
  });
}

export function buildShrub(cfg, env) {
  const C = { ...SHRUB, ...cfg },
    seed = C.seed ?? 1,
    H = env.ground,
    Q = cl(C.quality, 0.3, 1.5);
  const sc = cl((C.scale || 0.86) / 0.86, 0.88, 1.3);
  const sn = cl(sc, 0.95, 1.15);
  const tStart = -C.pre,
    tEnd = C.dur;
  const dir0 = flat(C.dir || [1, 0, 0]),
    side0 = [-dir0[2], 0, dir0[0]],
    away = flat(C.away || side0);
  const travel = C.travel ? flat(C.travel) : dir0,
    view = C.view ? flat(C.view) : away,
    right = [-view[2], 0, view[0]];
  const near = dot(away, view) < 0;
  const wd = C.windDir ? flat(C.windDir) : flat(env.wind || [0.8, 0, 0.6]);
  const body = env.body ? track(env, tStart, Math.min(tEnd, 1.8)) : null;
  const R = rng(seed * 13 + 5);
  let K0 = C.tip ? C.tip.slice() : null,
    axisP = null;
  const pad = 0.03;
  if (body && !K0) {
    const caps = body.at(0),
      ch = caps.find((c) => c.name === 'chest') || caps.find((c) => c.kind === 'body') || caps[0];
    if (ch) {
      const u = C.grip ?? (near ? 0.5 : 0.15),
        m = mix(ch.a, ch.b, u),
        rc = lerp(ch.ra, ch.rb, u);
      let ys = 0,
        yn = 0;
      for (let k = -0.1; k <= 0.21; k += 0.05) {
        const q = body.at(k).find((c) => c.name === ch.name && c.kind === ch.kind);
        if (q) {
          ys += lerp(q.a[1], q.b[1], u);
          yn++;
        }
      }
      if (yn) m[1] = Math.max(m[1], ys / yn);
      axisP = m;
      K0 = near ? add(ma(m, away, rc * 0.8), [0, rc * 0.45, 0]) : add(ma(m, away, rc * 0.5), [0, rc * 0.4, 0]);
    }
  }
  const back = C.back * sc,
    tall = C.tall * Math.max(sc, 0.96);
  if (!K0) {
    const p = C.pos || [0, 0, 0];
    K0 = ma([p[0], H(p[0], p[2]) + 0.32, p[2]], dir0, back);
  }
  axisP ||= ma(K0, away, -0.06);
  let root = ma(K0, dir0, -back);
  root = [root[0], H(root[0], root[2]), root[2]];
  const across = mul(
    right,
    Math.sign(Math.abs(dot(right, travel)) > 0.15 ? dot(right, travel) : dot(right, dir0)) || 1,
  );
  const ax = mul(right, Math.sign(dot(right, dir0)) || 1);
  let az = [-ax[2], 0, ax[0]];
  if (dot(az, away) < 0) az = mul(az, -1);
  const W = (x, z, y) => [root[0] + ax[0] * x + az[0] * z, root[1] + y, root[2] + ax[2] * x + az[2] * z];
  const span = Math.max(0.6 * sc, dot(sub(K0, root), ax));
  const pathPts = [];
  if (env.com)
    for (let t = -1.6; t <= 1.6; t += 0.1) {
      const p = env.com(t);
      if (p) pathPts.push(p);
    }
  const offPath = (p) => {
    let d = dot(sub(p, axisP), away);
    if (pathPts.length > 3) {
      let m = 1e9;
      for (const q of pathPts) m = Math.min(m, Math.hypot(p[0] - q[0], p[2] - q[2]));
      return d < 0 ? -m : m;
    }
    return d;
  };
  const route = Array.isArray(C.path) ? C.path : [];
  const offRoute = (p, m) => {
    for (let it = 0; it < 3; it++) {
      let d = 1e9,
        q = null;
      for (const a of route) {
        const e = Math.hypot(p[0] - a[0], p[2] - a[1]);
        if (e < d) {
          d = e;
          q = a;
        }
      }
      if (!q || d >= m) break;
      const u = d > 1e-3 ? [(p[0] - q[0]) / d, 0, (p[2] - q[1]) / d] : away;
      p = ma(p, u, m - d + 0.005);
    }
    return p;
  };
  const hc = tall - 0.04 * sc;
  const plan = [
    [back, 0, hc * 0.95, 0, 1.15, 0.03, -0.02, 0.25],
    [cl(span - 0.4, 0.36 * sc, span * 0.66), 0.16, hc * 0.78, hc * 0.54, 1.0, 0.0, 0.04, 0.18],
    [cl(span - 0.6, 0.16 * sc, span * 0.4), 0.04, hc * 1.06, hc * 0.88, 0.9, -0.02, -0.03, 0.08],
    [-0.36 * sc, 0.12, hc * 0.82, hc * 0.58, 0.95, -0.05, 0.03, 0.3],
  ];
  const stems = [],
    n = 12;
  const addStem = (P, rad, par, at) => {
    const st = new Stem(P, rad, stems.length, R);
    if (par) {
      st.up = par;
      st.at = at;
      par.kids.push({ at, seg: [st.seg[0]], rad: [rad[0]] });
      st.top = par.top;
    } else st.top = st;
    stems.push(st);
    return st;
  };
  const mains = plan.map((s, i) => {
    const j = i ? 1 : 0,
      a = W(s[5] * sc, s[6] * sc, 0);
    a[1] = H(a[0], a[2]);
    const fn = i && C.fan?.[i - 1];
    let b = fn
      ? [root[0] + fn[0] + R.g(0.03), root[1] + s[3] * (1 + R.g(0.05)), root[2] + fn[1] + R.g(0.03)]
      : i
        ? W(s[0] + R.g(0.03), s[1] * sc + R.g(0.03), s[3] * (1 + R.g(0.05)))
        : K0.slice();
    if (i) {
      const d = offPath(b);
      if (d < 0.25) b = ma(b, away, 0.25 - d);
      b = offRoute(b, 0.3);
    }
    const P = bowed(R, a, b, s[2] * (1 + j * R.g(0.04)) + (root[1] - a[1]), n, {
      a0: s[7],
      g: i ? 0.35 : 0.25,
      sway: i ? 0.05 : 0.02,
      kink: i ? 1 : 1.6,
    });
    const st = addStem(P, taper(n, 0.0058 * s[4] * sc, (i ? 0.0015 : 0.0022) * sc, 0.9));
    st.lift = C.lift * (i ? R.r(0.7, 1.1) : 1.15);
    st.k = i;
    return st;
  });
  const lead = mains[0];
  const keepOut = (p, m = 0.16) => {
    if (p[1] - H(p[0], p[2]) >= 0.5) return p;
    const d = offPath(p);
    return offRoute(d < m ? ma(p, away, m - d) : p, m + 0.06);
  };
  const limbs = [],
    tw = [];
  const limb = (par, j, d, L, k = 0.62) => {
    const m = 5,
      T = nrm(sub(par.P0[Math.min(par.n, j + 1)], par.P0[j - 1]));
    let P = walk(R, par.P0[j], d, L, m, {
      kink: 0.26,
      every: 2,
      wander: 0.04,
      up: 0.7,
      droop: 2.4,
      pull: T,
      pullK: 0.6,
    });
    P = P.map((p, i) => {
      if (!i) return p;
      const q = keepOut(p);
      return [q[0], Math.max(q[1], H(q[0], q[2]) + 0.1), q[2]];
    });
    const st = addStem(P, taper(m, Math.max(0.0022 * sc, par.rad[j] * k), 0.0011 * sc, 0.9), par, j);
    st.level = 1;
    st.f = cl(st.f, 2.2, 3.6) * R.r(1.0, 1.25);
    st.lift = C.lift * R.r(0.5, 0.9);
    limbs.push(st);
    return st;
  };
  for (const st of mains) {
    const P = st.P0,
      nl = st === lead ? 6 : 3;
    let sd = R() < 0.5 ? 1 : -1;
    for (let k = 0; k < nl; k++) {
      const u = st === lead ? 0.24 + (0.62 * (k + R.r(0.2, 0.8))) / nl : 0.3 + (0.5 * (k + R.r(0.1, 0.9))) / nl;
      const j = cl(Math.round(u * n), 2, n - 2),
        T = nrm(sub(P[j + 1], P[j - 1]));
      sd = R() < 0.85 ? -sd : sd;
      const outer = st === lead && u > 0.6 && sd > 0;
      const d = nrm(
        add(add(add(mul(T, 0.75), mul(across, sd * R.r(0.55, 0.9))), mul(view, R.g(0.55))), [
          0,
          R.r(-0.05, 0.3) - T[1] * 0.5,
          0,
        ]),
      );
      const L = (st === lead ? R.r(0.26, 0.38) : R.r(0.2, 0.32)) * sc * (1.25 - 0.6 * u) * (outer ? 0.7 : 1);
      limb(st, j, d[1] > 0.45 ? nrm([d[0], 0.45 * Math.max(0.6, Math.hypot(d[0], d[2])), d[2]]) : d, L);
    }
  }
  const twigAt = (st, j, d, L, r = 0.0021, o = {}) =>
    twigs(R, tw, st, j, st.P0[j], nrm(d), L * sc, r * sc, 0, {
      droop: 1.3,
      up: 0.7,
      zig: 1,
      max: Q > 0.6 ? 1 : 0,
      ...o,
    });
  for (const st of limbs) {
    const P = st.P0,
      nt = Math.max(1, Math.round(2.4 * Q));
    for (let k = 0; k < nt; k++) {
      const j = cl(1 + Math.floor(((k + R()) / nt) * 3.6), 1, 4),
        T = nrm(sub(P[j + 1], P[j - 1]));
      twigAt(st, j, add(add(add(T, mul(across, k % 2 ? 0.7 : -0.7)), R.v(0.4)), [0, 0.1, 0]), R.r(0.1, 0.18));
    }
    twigAt(st, 5, add(nrm(sub(P[5], P[4])), R.v(0.2)), R.r(0.08, 0.14), 0.0017);
  }
  for (const st of mains) {
    const P = st.P0;
    for (let j = 3; j < n - 1; j += 2)
      if (R() < (st === lead && j > 6 ? 1 : 0.6)) {
        const T = nrm(sub(P[j + 1], P[j - 1]));
        twigAt(
          st,
          j,
          add(add(T, mul(across, R() < 0.5 ? 0.8 : -0.8)), add(R.v(0.4), [0, 0.2, 0])),
          R.r(0.1, 0.2) * (j > 8 ? 0.75 : 1),
          0.0022,
        );
      }
    const Tt = nrm(sub(P[n], P[n - 1]));
    if (st === lead) {
      for (let k = 0; k < 3; k++) {
        const j = n - (k ? 1 : 0);
        const t = twigAt(
          st,
          j,
          add(add(mul(Tt, [0.9, 0.6, 0.6][k]), mul(across, [0.15, -0.8, 0.5][k])), [0, [-0.2, 0.1, 0][k], 0]),
          [0.05, 0.11, 0.07][k],
          0.0023,
          { droop: 0.8, up: 0.1, max: k === 1 ? 1 : 0 },
        );
        t.tip = 1;
      }
    } else for (let k = 0; k < 2; k++) twigAt(st, n, add(Tt, R.v(0.45)), R.r(0.08, 0.15), 0.0018);
  }
  for (const t of tw)
    if (!(t.rod === lead && t.j >= n - 1))
      t.pts = t.pts.map((p, i) => {
        if (!i) return p;
        const q = keepOut(p, 0.13);
        return [q[0], Math.max(q[1], H(q[0], q[2]) + 0.04), q[2]];
      });
  const bake = new Bake(tStart, tEnd, 30),
    wood = new Mesh(),
    snow = new Mesh();
  const tree = { rods: stems };
  rigRods(tree, bake);
  const sprays = new Sprays(tw, bake, R);
  const D = C.depth * sn * (C.load ?? 1),
    bodies = [];
  const mk = (pc, st, j, o = {}) => {
    const b = {
      pc,
      st,
      j,
      bone: bake.bone([0, 0, 0]),
      state: 0,
      p: pc.c.slice(),
      q: QI,
      v: [0, 0, 0],
      w: [0, 0, 0],
      s: 1,
      m: pc.m,
      m0: pc.m,
      rel: sub(pc.c, st.P0[j]),
      ...o,
    };
    b.rad = Math.max(0.006, Math.cbrt(pc.vol * 0.24));
    emitPiece(snow, pc, b.bone.i);
    bodies.push(b);
    for (let r = st; r; r = r.up) r.load0 += pc.m;
    return b;
  };
  const size = C.piece * sn * (1 + 0.6 * Math.max(0, 1 - Q));
  const lay = (st, P, s0, s1, dep, o = {}) => {
    const N = Math.max(4, Math.ceil((s1 - s0) * 4)),
      sp = [];
    for (let i = 0; i <= N; i++) sp.push(spline(P, lerp(s0, s1, i / N)));
    let L = 0;
    for (let i = 1; i <= N; i++) L += len(sub(sp[i], sp[i - 1]));
    if (L < 0.04) return;
    const r = o.r ?? st.rad[Math.round((s0 + s1) / 2)] * 1.3,
      forks = o.forks || [];
    const pcs = layer(
      R,
      sp,
      (u, s, p, T) => {
        let f = o.taper ? lerp(1.15, 0.65, u) : 1;
        for (const x of forks) f += 0.3 * Math.exp(-((((u - x) * L) / 0.05) ** 2));
        f *= 1 - 0.35 * ss(0.6, 0.95, Math.abs(T[1]));
        const h = dep * f;
        return { h, w: r * 0.9 + h * 0.5 };
      },
      {
        r,
        size: size * (o.size || 1),
        na: o.na || 6,
        step: o.step || 0.012,
        lean: o.lean || ax,
        open0: o.open0,
        swell: 0.07,
        rough: 1.5,
        fade: 2.2,
        under: 0.25,
        droop: 0.3,
        torn: 0.05,
      },
    );
    for (const pc of pcs) {
      const j = o.j ?? cl(Math.round(lerp(s0, s1, pc.u)), 1, st.n);
      mk(pc, st, j, { u: pc.u });
    }
  };
  const runs = (st, s0, s1, dep, o) => {
    let s = s0;
    const per = st.L / st.n;
    while (s < s1 - 0.5) {
      let e = s + (R.r(0.2, 0.45) * sc) / per;
      if (s1 - e < 0.12 / per) e = s1;
      lay(st, st.P0, s, e, dep * R.r(0.85, 1.15), {
        ...o,
        forks: st.kids.filter((k) => k.at > s && k.at < e).map((k) => (k.at - s) / (e - s)),
      });
      s = e + (R.r(0.04, 0.09) * sc) / per;
    }
  };
  for (const st of mains) {
    if (st === lead) {
      runs(st, 3.2, n - 3.5, D * 1.1, { na: 8, step: 0.011 });
      lay(st, st.P0, n - 3.2, n - 0.8, D * 0.7, { taper: 1, na: 6 });
    } else runs(st, 3.4 + R() * 0.8, n - 0.2, D, { na: 8, step: 0.011 });
  }
  for (const st of limbs) lay(st, st.P0, 0.1, R.r(3.6, 4.9), D * 0.75, { taper: 1, open0: 1, na: 6, size: 0.9 });
  const laden = tw.filter(
    (t) => t.depth === 0 && !t.tip && t.L > 0.1 * sc && Math.abs(nrm(sub(t.pts[5], t.pts[0]))[1]) < 0.75,
  );
  for (const t of laden)
    if (R() < 0.25 * Math.min(1.2, Q)) {
      lay(t.rod, t.pts, 0.3, R.r(3, 4.6), D * 0.55, { j: t.j, r: t.r0, taper: 1, na: 6, step: 0.013, size: 0.9 });
      t.laden = 1;
    }
  for (const st of stems) {
    st.load = st.load0;
    if (!st.load0) st.lift = 0;
  }
  for (const s of sprays.list) if (tw.some((t) => t.spray === s && t.laden)) s.still = true;
  for (const st of stems) {
    if (st.up) st.parent = st.up;
    meshRod(wood, R, st, {
      sc: 0.8,
      bury: !st.up,
      white: C.white ?? (st.up ? 0 : 0.25),
      wk: 0.7,
      girth: st.up ? 1.35 : 1.3,
      detail: st.up ? 0 : 1,
      snowy: (u) => (u > (st.up ? 0 : 3) ? 0.25 : 0.05),
    });
  }
  for (const t of tw) meshTwig(wood, R, t, t.spray.bone.i, { buds: 0.3, beads: Q > 0.6 ? 1 : 0, catkins: 0.05 });
  const emits = [],
    stirs = [],
    marks = [];
  const emit = (kind, t, p, v, d, mass, life) => emits.push({ kind, t, p, v, d, mass, life });
  const amt = C.drift * Q,
    cnt = (x) => Math.floor(x * amt + R());
  const puff = (t, p, v, mass, nF, r, spread = 0.25, life = 1) => {
    const f = cnt(nF);
    for (let i = 0; i < f; i++)
      emit(
        1,
        t + R() * 0.05,
        add(p, R.v(r * 0.6)),
        add(v, R.v(spread)),
        cl(R.logn(0.00045, 0.3), 0.00025, 0.0009),
        mass / Math.max(1, f),
        C.life * life * R.r(0.7, 1.15),
      );
  };
  const crumbs = (t, p, v, mass, nC, r, spread = 0.25, size_ = 1) => {
    const g = cnt(nC);
    for (let i = 0; i < g; i++) {
      const w = add(mul(v, R.r(0.8, 1.05)), R.v(spread));
      w[1] = Math.min(w[1], 0.5);
      emit(
        0,
        t + R() * 0.05,
        add(p, R.v(r * 0.6)),
        w,
        cl(R.logn(0.008, 0.35) * size_, 0.006, 0.015),
        mass / Math.max(1, g),
        1.2,
      );
    }
  };
  const grains = (t, p, v, mass, nG, r, spread = 0.2) => {
    const g = cnt(nG);
    for (let i = 0; i < g; i++)
      emit(
        0,
        t + R() * 0.06,
        add(p, R.v(r * 0.6)),
        add(mul(v, R.r(0.6, 1)), R.v(spread)),
        cl(R.logn(0.0032, 0.25), 0.0022, 0.0046),
        mass / Math.max(1, g),
        1.2,
      );
  };
  const at = (b) => add(b.st.P[b.j], qrot(b.st.Q[b.j], b.rel));
  let tHit = null,
    hitBy = null,
    hitV = mul(travel, 1.5);
  const kicks = [];
  const sx = (p) => dot(sub(p, K0), across);
  let rear = 0;
  if (body) {
    rear = 1e9;
    for (let t = 0.45; t <= 1.3; t += 0.1)
      for (const c of body.at(t)) if (c.kind === 'body' || c.kind === 'tail') rear = Math.min(rear, sx(c.a), sx(c.b));
    if (rear > 1e8) rear = 0;
  }
  const edge = cl(rear - 0.08, -0.7, 0.1);
  const rears = [];
  for (let t = 0; t <= 1.8; t += 0.05) {
    let m = 1e9;
    if (body) for (const c of body.at(t)) if (c.kind === 'body' || c.kind === 'tail') m = Math.min(m, sx(c.a), sx(c.b));
    rears.push(m > 1e8 ? 9 : m);
  }
  const rearAt = (t) => rears[cl(Math.round(t / 0.05), 0, rears.length - 1)];
  const planGo = () => {
    lead.lag = 0;
    lead.gain = 1;
    const gap = (a, b) => {
      let m = 9;
      for (let i = 4; i <= n; i += 2) for (let j = 4; j <= n; j += 2) m = Math.min(m, len(sub(a.P0[i], b.P0[j])));
      return m;
    };
    const order = mains
      .slice(1)
      .map((st) => ({ st, d: len(sub(st.P0[8], K0)) * 0.6 + gap(lead, st) }))
      .sort((a, b) => a.d - b.d);
    order.forEach((o, i) => {
      o.st.lag = C.lag + i * 0.06 * R.r(0.8, 1.2);
      o.st.gain = 0.75 - i * 0.12;
      o.st.rank = i;
    });
    for (const l of limbs) {
      l.lag = l.up.lag + 0.04 + (l.up === lead ? ((((n - l.at) / n) * lead.L) / C.crack) * 0.6 : R.r(0, 0.06));
      l.gain = l.up.gain * 0.8;
    }
    for (const st of stems) if (st !== lead) kicks.push({ st, t: tHit + st.lag, k: st.gain * R.r(0.8, 1.2) });
    const along = (b) =>
      b.st === lead ? ((n - b.j) / n) * lead.L : ((n - b.st.at) / n) * lead.L + (b.j / b.st.n) * b.st.L;
    const taken = [];
    let lastSt = null,
      runLeft = 0,
      hold = 0;
    for (const b of bodies) {
      const top = b.st.top,
        d = top === lead ? along(b) / sc : len(sub(b.pc.c, K0)) / sc;
      let t0;
      if (top === lead) t0 = d < 0.4 ? 0.005 + d * 0.12 : C.give + (d - 0.4) / C.crack;
      else t0 = top.lag + 0.03 + (Math.max(0, d - 0.6) / C.crack) * 0.3;
      if (b.st.up) t0 += 0.03;
      const jit = d < 0.5 && top === lead ? R() * 0.04 : C.stagger * (R() < 0.2 ? R.r(1, 2.4) : R() * 0.8);
      b.tGo = tHit + t0 + jit;
      b.d = d;
      if (body && !(top === lead && d < 0.22)) {
        const ox = sx(b.pc.c);
        let w8 = 0;
        while (w8 < 0.15 && ox > rearAt(b.tGo + w8 + 0.15) - 0.04) w8 += 0.05;
        b.tGo += w8 * 0.6;
      }
      if (b.st !== lastSt || --runLeft < 0) {
        lastSt = b.st;
        runLeft = 1 + ((R() * 4) | 0);
        hold = R();
      }
      b.stay = top !== lead && hold < C.keep * (0.4 + 0.45 * top.rank);
      if (b.stay) b.tGo = null;
    }
    const live = bodies.filter((b) => b.tGo != null).sort((a, b) => a.tGo - b.tGo);
    for (const b of live) {
      const p = b.pc.c,
        ox = sx(p),
        hgt = Math.max(0.1, p[1] - H(p[0], p[2]));
      const vy = R.r(-0.7, 0.05),
        tf = ((vy + Math.sqrt(vy * vy + 2 * G * hgt)) / G) * 1.1,
        tl = b.tGo + tf;
      const reach = 0.12 * sc * C.splay;
      let best = ox,
        bs = -1e9;
      const lim = Math.max(edge, Math.min(ox, edge));
      for (let i = 0; i < 8; i++) {
        const tx = Math.min(Math.max(lim, ox - 0.45), ox + R.r(-1, 1) * reach - 0.05);
        let g = 1;
        for (const o of taken) g = Math.min(g, Math.hypot(tx - o.x, (tl - o.t) * 1.8));
        const s_ = Math.min(g, 0.15) - 0.1 * Math.abs(tx - ox);
        if (s_ > bs) {
          bs = s_;
          best = tx;
        }
      }
      taken.push({ x: best, t: tl });
      b.vx = cl((best - ox) / tf, -0.9, 0.6);
      if (ox > edge + 0.08) {
        b.crumble = true;
        b.vx = Math.min(b.vx, -0.5);
      }
      b.vy = vy;
      b.vz = R.r(-0.25, 0.35);
    }
  };
  const spin = (k) => add(mul(view, (R() < 0.5 ? -1 : 1) * R.r(3, 7) * k), R.v(2.5 * k));
  let released = 0,
    mass = 0;
  const go = (b, t) => {
    b.p = at(b);
    b.q = b.st.Q[b.j];
    const sv = mul(b.st.V[b.j], 0.3);
    sv[1] = cl(sv[1], -0.3, 0.1);
    const room = offPath(b.p) - 0.1;
    let vz = b.vz;
    if (vz < 0) vz = Math.max(vz, -Math.max(0, room) * 2);
    b.v = add(add(mul(across, b.vx), mul(away, vz)), [0, b.vy + sv[1], 0]);
    b.state = 2;
    b.t = t;
    b.acc = 0;
    b.w = spin(1);
    b.big = b.pc.vol > 1.4e-5 * sn ** 3;
    b.weak = R.r(0.5, 1.3);
    if (b.crumble) b.tDust = t + R.r(0.03, 0.1);
    else if (R() < (b.big ? 0.7 : 0.85)) b.tDust = t + R.r(0.04, 0.22);
    for (let r = b.st; r; r = r.up) r.load = Math.max(0, r.load - b.m);
    released++;
    mass += b.m;
    b.st.qd[1] += R.r(-0.3, 0.3);
    grains(t, b.p, b.v, b.m * 0.08, 0.7, b.rad);
    puff(t, b.p, mul(b.v, 0.5), b.m * 0.1, b.big ? 0.6 : 0.3, b.rad * 2, 0.18);
  };
  const dust = (b, t) => {
    crumbs(t, b.p, b.v, b.m * 0.55, 2.2, b.rad * 1.3, 0.22, 1.1);
    grains(t, b.p, b.v, b.m * 0.25, 2.0, b.rad * 1.5, 0.25);
    puff(t, b.p, mul(b.v, 0.45), b.m * 0.2, 0.7, b.rad * 2.5, 0.2);
    b.state = 4;
  };
  const land = (b, t, gy) => {
    const sp = len(b.v),
      E = 0.5 * b.m * sp * sp,
      r = b.rad * b.s;
    b.state = 3;
    const keep = R() < (b.big ? 0.4 : 0.15) ? R.r(0.6, 0.85) : 0;
    b.p = [b.p[0], gy, b.p[2]];
    b.q = qnorm(qmul(qax(UP, R() * 6.28), qfrom(b.pc.U, nrm([R.g(0.35), 1, R.g(0.35)]))));
    b.s *= keep;
    if (!keep) b.state = 4;
    marks.push({ x: b.p[0], z: b.p[2], t, r: r * 1.7 + 0.02, depth: 0.01, heap: (b.m * 0.6) / SNOW.rho, E, seed: R() });
    const ve = cl(1.3 * Math.pow(Math.max(E, 1e-3), 0.18), 0.5, 1.6),
      ne = cnt(cl(1 + 60 * Math.pow(E, 0.7), 1, 3));
    for (let i = 0; i < ne; i++) {
      const a = R() * 6.283,
        el = FALL.eject + R.g(0.15),
        s = ve * R.r(0.3, 1.1),
        d = [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)];
      emit(
        0,
        t + R() * 0.04,
        [b.p[0] + d[0] * r, gy + 0.02, b.p[2] + d[2] * r],
        mul(d, s * 0.8),
        cl(R.logn(0.0032, 0.25), 0.0022, 0.0046),
        (b.m * 0.3) / ne,
        1.0,
      );
    }
    puff(t, [b.p[0], gy + 0.05, b.p[2]], [0, 0.3, 0], b.m * 0.1, b.big ? 0.8 : 0.4, r * 3, 0.3);
  };
  const record = (f) => {
    keyRods(tree, bake, f);
    sprays.key(bake, f);
    for (const b of bodies) {
      if (b.gone) continue;
      if (b.state === 0) {
        b.p = at(b);
        b.q = b.st.Q[b.j];
      }
      if (b.state === 4) {
        bake.key(b.bone, f, b.p, b.q, 0.0001);
        b.gone = true;
        continue;
      }
      bake.key(b.bone, f, b.p, b.q, b.s);
      if (b.state === 3) b.gone = true;
    }
  };
  record(0);
  const hz = 240,
    dt = 1 / hz,
    every = 8,
    nSteps = Math.round((tEnd - tStart) * hz),
    wind3 = mul(wd, C.wind);
  let tipMax = 0,
    drag = [0, 0, 0],
    c0 = null;
  for (let s = 1; s <= nSteps; s++) {
    const t = tStart + s * dt;
    if (tHit === null && t >= Math.max(-0.02, C.earliest ?? -1)) {
      for (const c of body ? body.at(t) : []) {
        if (c.kind !== 'body' || c.name === 'neck') continue;
        for (let j = n - 2; j <= n && tHit === null; j++) {
          const d = sub(lead.P[j], c.a),
            u = sat(dot(d, c.d) / c.dd);
          if (len(ma(d, c.d, -u)) < lerp(c.ra, c.rb, u) + pad) {
            tHit = t;
            hitBy = c.name || c.kind;
            hitV = c.v;
          }
        }
      }
      if (tHit === null && t > 0.06) {
        tHit = t;
        hitBy = body ? 'flank' : 'none';
      }
      if (tHit !== null) {
        planGo();
        c0 = env.com ? env.com(t) : null;
        const hv = ma(ma([0, 0.3, 0], away, 0.3), travel, 0.3),
          kp = add(lead.P[n - 1], [0, 0.02, 0]);
        crumbs(t + 0.01, kp, hv, 0.003, 8, 0.05, 0.3);
        grains(t, kp, hv, 0.002, 16, 0.06, 0.3);
        puff(t + 0.02, kp, hv, 0.0015, 6, 0.05, 0.2, 0.8);
      }
    }
    const sp = cl(len(hitV), 0.8, 2);
    for (const k of kicks)
      if (!k.done && t >= k.t) {
        k.done = true;
        const st = k.st,
          g = k.k * (st.up ? 0.6 : 1);
        st.kick(st.n - 1, ma(ma(mul(across, sp * 1.3 * g), away, 0.5 * g), UP, -1.1 * g), 2.5 * g);
      }
    if (tHit !== null && t < tHit + C.hold) {
      const a = t - tHit;
      let mv = c0 ? sub(env.com(t), c0) : mul(travel, sp * a);
      mv = [mv[0], 0, mv[2]];
      const l0 = len(mv),
        cap = 0.17 * sc,
        l = cap * Math.tanh(l0 / cap);
      if (l0 > 1e-6) mv = mul(mv, l / l0);
      const dy = c0 ? cl(env.com(t)[1] - c0[1], -0.03, 0.02) : 0;
      drag = ma(ma(mul(mv, 0.9), away, l * 0.2), UP, dy * 0.6 - l * 0.05);
      lead.press(n, drag, 0.12 + 0.2 * sat(a / 0.06), dt);
      if (t + dt >= tHit + C.hold) {
        lead.qd[1] -= 3;
      }
    }
    const zeta = C.zeta + ss(tEnd - 1.2, tEnd - 0.1, t) * 0.8;
    if (tHit !== null) {
      for (const st of stems) st.step(dt, zeta);
      sprays.step(dt);
    }
    for (const b of bodies) {
      if (b.state === 0) {
        if (b.tGo != null && t >= b.tGo) go(b, t);
        continue;
      }
      if (b.state !== 2) continue;
      const rel = sub(b.v, wind3),
        spd = len(rel),
        kd = (0.5 * SNOW.rhoAir * SNOW.cd * Math.PI * b.rad * b.rad * (b.big ? 1.6 : 2.6)) / Math.max(b.m, 2e-4),
        f = 1 / (1 + kd * spd * dt);
      b.v = [wind3[0] + rel[0] * f, rel[1] * f - G * dt, wind3[2] + rel[2] * f];
      const d = mul(b.v, dt);
      b.p = add(b.p, d);
      b.q = qnorm(qmul(qvec(mul(b.w, dt)), b.q));
      if (b.tDust && t > b.tDust) {
        dust(b, t);
        continue;
      }
      b.acc += len(d);
      if (b.tDust) b.s = Math.min(b.s, 0.45 + 0.55 * sat((b.tDust - t) / 0.1));
      if (b.acc > 0.07) {
        b.acc = 0;
        const lost = Math.min(b.m * 0.5, b.m0 * FALL.erode * 6 * b.weak * 0.07);
        b.m -= lost;
        b.s = Math.min(b.s, Math.cbrt(b.m / b.m0));
        const bk = ma(b.p, b.v, -0.015);
        crumbs(t, bk, b.v, lost, 0.2 * b.weak, b.rad, 0.12, 0.85);
        grains(t, bk, b.v, lost, 0.6 * b.weak, b.rad);
        puff(t, bk, mul(b.v, 0.7), b.m0 * 0.05, b.big ? 0.5 : 0.25, b.rad, 0.08, 0.7);
      }
      if (s % 8 === 0 && b.big) stirs.push({ t, p: b.p, v: b.v, r: b.rad * 3 });
      const gy = H(b.p[0], b.p[2]);
      if (b.p[1] - b.rad * b.s * 0.4 < gy) land(b, t, gy);
    }
    tipMax = Math.max(tipMax, len(sub(lead.P[n], K0)));
    if (s % every === 0) record(s / every);
  }
  let air = { parts: [], hz: 15 };
  if (emits.length) {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (const e of emits)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], e.p[k]);
        hi[k] = Math.max(hi[k], e.p[k]);
      }
    const dr = C.wind * 2;
    for (const k of [0, 2]) {
      lo[k] -= 0.3 + Math.max(0, -wd[k]) * dr;
      hi[k] += 0.3 + Math.max(0, wd[k]) * dr;
    }
    lo[1] -= 0.2;
    hi[1] += 0.4;
    air = new AirSim({
      wind: [wd[0] * C.wind, wd[2] * C.wind],
      gust: () => 1,
      ground: H,
      lo,
      hi,
      cell: Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 16,
      seed,
      scale: 0.5,
      churn: 0.05,
    });
    for (const e of emits) {
      const life = Math.min(e.life, tEnd - e.t - 0.05);
      if (life > 0.1) air.emit(e.kind, e.t, e.p, e.v, e.d, Math.max(e.mass, 2e-5), life);
    }
    for (const q of stirs) air.stir(q.t, q.p, q.v, q.r, 2.5);
    air.run(Math.max(tStart, Math.min(...emits.map((e) => e.t)) - 0.02), tEnd);
  }
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  const growB = (p) => {
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], p[k]);
      hi[k] = Math.max(hi[k], p[k]);
    }
  };
  for (let i = 0; i < wood.nv; i += 5) growB(wood.pos(i));
  const rest = mains.flatMap((st) => st.P.filter((_, i) => i % 2 === 0));
  for (const p of rest) growB(p);
  for (const m of marks) growB([m.x, H(m.x, m.z), m.z]);
  for (const q of air.parts) for (let i = 0; i < q.tr.length; i += 9) growB([q.tr[i], q.tr[i + 1], q.tr[i + 2]]);
  let top = 0,
    bare = 0,
    x0 = 1e9,
    x1 = -1e9,
    snowKg = 0;
  for (const b of bodies) {
    snowKg += b.m0;
    top = Math.max(top, b.pc.c[1] - root[1] + b.rad);
  }
  for (const st of stems)
    for (const p of st.P) {
      bare = Math.max(bare, p[1] - root[1]);
      const x = sx(p);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
    }
  const med = (A) => (A.length ? A.sort((a, b) => a - b)[A.length >> 1] : 0);
  const stats = {
    form: 'shrub',
    cause: 'touch',
    hitBy,
    hitT: +(tHit ?? 0).toFixed(2),
    stems: mains.length,
    limbs: limbs.length,
    topM: +top.toFixed(2),
    bareM: +bare.toFixed(2),
    spanM: +(x1 - x0).toFixed(2),
    fBare: +(mains.reduce((a, s) => a + s.f, 0) / mains.length).toFixed(2),
    snowKg: +snowKg.toFixed(2),
    dragM: +len(drag).toFixed(2),
    reboundM: +tipMax.toFixed(2),
    lagS: mains
      .slice(1)
      .map((s) => +(s.lag || 0).toFixed(2))
      .sort((a, b) => a - b),
    depthCm: +(med(bodies.map((b) => b.pc.h)) * 100).toFixed(1),
    pieceCm: +(med(bodies.map((b) => b.pc.len)) * 100).toFixed(1),
    clumps: mains.length,
    fragments: bodies.length,
    heavy: bodies.filter((b) => b.big).length,
    released,
    mass: +mass.toFixed(2),
    parcels: air.parts.length,
    tris: (wood.ni + snow.ni) / 3,
    root: root.map((v) => +v.toFixed(2)),
    tip: K0.map((v) => +v.toFixed(2)),
    miss: 0,
  };
  let focus = [0, 0, 0];
  for (const st of mains) for (let j = 5; j <= n; j++) focus = ma(focus, st.P0[j], 1 / (mains.length * (n - 4)));
  focus = [focus[0], root[1] + hc * 0.75, focus[2]];
  return {
    kind: 'bough',
    cfg: {
      ...C,
      airScale: C.airScale ?? 1.0,
      minPx: 0.6,
      veil: C.veil ?? 0.22,
      streak: 0.1,
      scatter: 0.6,
      grainGain: 1.8,
      shutter: 1.0,
      form: 0.6,
      snowForm: 0.8,
      soft: 0.8,
      glint: 0.4,
      woodGain: C.woodGain ?? 1,
    },
    bake: bake.finish(),
    wood: wood.done(),
    snow: snow.done(),
    air,
    marks,
    stats,
    lo,
    hi,
    focus,
    tStart,
    tEnd,
    rest,
    laden: lead.P0,
  };
}
