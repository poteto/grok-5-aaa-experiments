import {
  TAU,
  PI,
  clamp,
  sat,
  lerp,
  sstep,
  angd,
  rng,
  add,
  sub,
  mul,
  dot,
  cross,
  len,
  norm,
  mix3,
  UP,
  DOWN,
  perp,
  spin,
  turn,
  noise3,
  fbm3,
  MAT,
  grid,
  ihash,
} from './core.js';
import { radial, thetaOf, SNOW_C, WHITE, WOOD_AVG, gridNormals } from './mesh.js';
import { UV_M } from './shade.js';
import { limbTone } from './sprays.js';

const woodCol = (fresh, k = 1) => [
  lerp(0.25, 0.36, fresh) * k * lerp(0.75, 1, sat(fresh + 0.5)),
  lerp(0.215, 0.27, fresh) * k,
  lerp(0.18, 0.18, fresh) * k,
];
export function woodTint(age, k = 1) {
  const a = [0.42, 0.33, 0.23],
    b = [0.3, 0.27, 0.24],
    c = [0.2, 0.145, 0.1];
  const t = age < 0.5 ? mix3(a, b, age * 2) : mix3(b, c, age * 2 - 1);
  return [t[0] * k, t[1] * k, t[2] * k];
}

export function fracture(seed, r, o = {}) {
  const R = rng(seed),
    fa = o.fall ?? R() * TAU,
    ux = Math.cos(fa),
    uy = Math.sin(fa);
  const rise = o.rise ?? r * 1.5,
    rough = o.rough ?? 1,
    hollow = o.hollow ?? 0.2,
    sd = R() * 50;
  const slabs = [];
  let s0 = -1.3;
  while (s0 < 1.3) {
    const w = R.range(0.14, 0.34),
      cuts = [];
    let t0 = -1.4;
    while (t0 < 1.4) {
      cuts.push({ t: t0, h: R.gauss() * 0.5 + (R() < 0.1 ? R() : 0), sl: R.gauss() * 0.4 });
      t0 += R.range(0.3, 0.8);
    }
    slabs.push({ s: s0, w, off: R.gauss() * 0.5, cuts, tilt: R.gauss() * 0.4 });
    s0 += w;
  }
  const skew = o.skew ?? R.gauss() * 0.2,
    pw = o.pow ?? 1.6;
  const peak = o.peak ?? 0;
  const H = (x, y) => {
    const s = x * ux + y * uy,
      t = -x * uy + y * ux,
      rad = Math.sqrt(x * x + y * y);
    let k = sat(0.5 - 0.5 * s + skew * t);
    k = Math.pow(k, pw) * (1 - peak * sstep(0.2, 1.1, Math.abs(t + (o.peakT || 0))));
    let h = rise * k;
    const bl = o.block ?? 1;
    const sw = s + 0.07 * noise3(t * 1.7, sd, 1.3);
    let q = slabs[0];
    for (let i = 1; i < slabs.length; i++) {
      if (slabs[i].s <= sw) q = slabs[i];
      else break;
    }
    const tw = t + 0.05 * noise3(s * 3, sd, 7.1);
    let c = q.cuts[0];
    for (let i = 1; i < q.cuts.length; i++) {
      if (q.cuts[i].t <= tw) c = q.cuts[i];
      else break;
    }
    const u = (sw - q.s) / q.w;
    const amp = r * rough * (0.6 + 0.8 * k + 0.3);
    h += amp * bl * (0.25 * q.off + 0.18 * c.h + 0.12 * q.tilt * (u - 0.5) * 2 + 0.15 * c.sl * (tw - c.t));
    h +=
      r *
      rough *
      (0.1 * noise3(s * 5, t * 3, sd) + 0.05 * noise3(s * 11, t * 7, sd + 3) + 0.025 * noise3(s * 23, t * 15, sd + 5));
    h -= r * hollow * (1 - sstep(0.1, 0.9, rad));
    return h;
  };
  return { H, ux, uy, r, rise, fa };
}

function wv(M, p, c, ao, u, v, snow = 0, rot = 0.5, rad = 0, face = 0) {
  return M.v(p[0], p[1], p[2], c[0], c[1], c[2], 0.88, ao, MAT.WOOD, u, v, rot, rad, snow, face);
}

export function splinter(M, a, b, w, th, side, c, R, o = {}) {
  const d = sub(b, a),
    L = len(d);
  if (L < 1e-4) return;
  const ax = mul(d, 1 / L);
  let s1 = norm(add(side, ax, -dot(side, ax)));
  const s2 = cross(ax, s1);
  const n = o.n || 4,
    segs = o.segs || 3,
    bend = o.bend || [0, 0, 0];
  const prof = [];
  for (let i = 0; i < n; i++) {
    const an = ((i + R.range(-0.2, 0.2)) / n) * TAU;
    prof.push([Math.cos(an), Math.sin(an), R.range(0.7, 1.2)]);
  }
  const tipK = o.tip ?? R.range(0.05, 0.4),
    jag = prof.map(() => R() * (o.jag ?? 0.25));
  const ring = [];
  for (let j = 0; j <= segs; j++) {
    const t = j / segs,
      k = lerp(1, tipK, Math.pow(t, o.pow ?? 1.3));
    const ctr = add(add(a, d, t), bend, t * t);
    ring.push(
      prof.map((p, i) => {
        const e = j === segs ? -jag[i] * L : 0;
        return add(add(add(ctr, s1, p[0] * w * k * p[2]), s2, p[1] * th * k * p[2]), ax, e);
      }),
    );
  }
  for (let i = 0; i < n; i++) {
    const i2 = (i + 1) % n,
      sh = R.range(0.8, 1.15),
      cc = [c[0] * sh, c[1] * sh, c[2] * sh];
    const mid = mix3(ring[0][i], ring[0][i2], 0.5),
      out = sub(mid, a);
    grid(
      M,
      1,
      segs,
      (u, v, ii, jj) => {
        const k = lerp(0.8, 1.15, v);
        return wv(
          M,
          ring[jj][ii ? i2 : i],
          [cc[0] * k, cc[1] * k, cc[2] * k],
          lerp(o.ao0 ?? 0.6, 1, v),
          ((i + u) * w * 2) / UV_M + sh,
          (v * L) / UV_M,
          0,
          o.rot ?? 0.5,
        );
      },
      { out },
    );
  }
}

export function breakEnd(M, ring, sg, seed, lod, o = {}) {
  const f = ring.f,
    R = rng(seed),
    r = f.r,
    d = mul(f.d, sg);
  const fall = o.dir ? thetaOf(f, o.dir) : R() * TAU;
  const T = o.T || fracture(seed, r, { fall, ...o });
  const age = o.age ?? 0.5;
  const ns = ring.sides,
    shell = new Float32Array(ns + 1);
  for (let k = 0; k <= ns; k++) {
    const i = (ring.v + k) * 3;
    shell[k] = len([M.P[i] - f.p[0], M.P[i + 1] - f.p[1], M.P[i + 2] - f.p[2]]);
  }
  const sh = (th) => {
    let x = (th / TAU) % 1;
    if (x < 0) x += 1;
    x *= ns;
    const i = Math.min(ns - 1, x | 0);
    return lerp(shell[i], shell[i + 1], x - i);
  };
  const map = (x, y, e) => {
    const th = Math.atan2(y, x),
      k = sh(th);
    return [
      f.p[0] + (f.u[0] * x + f.v[0] * y) * k + d[0] * e,
      f.p[1] + (f.u[1] * x + f.v[1] * y) * k + d[1] * e,
      f.p[2] + (f.u[2] * x + f.v[2] * y) * k + d[2] * e,
    ];
  };
  const lift = o.lift ?? r * 0.25;
  const Hf = (x, y) => T.H(x, y) + lift;
  const na = clamp(Math.round(ns * (lod ? 0.7 : 0.75)), 6, [160, 48, 16][lod]),
    nr = [Math.round(clamp(na / 5, 4, 28)), 5, 2][lod];
  const E = new Float32Array(na + 1);
  for (let i = 0; i <= na; i++) {
    const th = ((i % na) / na) * TAU;
    E[i] = Math.max(0.004, Hf(Math.cos(th) * 0.97, Math.sin(th) * 0.97));
  }
  const shards = [];
  for (let i = 0; i < (o.shards || 0); i++)
    shards.push({
      a: fall + PI + (i ? R.gauss() * 1.1 : R.gauss() * 0.3),
      w: R.range(0.25, 0.6),
      h: T.rise * (i ? R.range(0.5, 1.1) : 1.3),
      sl: R.gauss() * 0.5,
      d: R.range(0.25, 0.45),
    });
  const shard = (x, y) => {
    let v = 0;
    const th = Math.atan2(y, x),
      rad = Math.hypot(x, y);
    for (const q of shards) {
      const e = angd(th, q.a) / q.w + 0.15 * noise3(th * 6, q.a, 1);
      if (Math.abs(e) < 1 && rad > 1 - q.d)
        v = Math.max(
          v,
          q.h * (1 + q.sl * e) * (0.9 + 0.2 * noise3(e * 3, q.a, 5)) * sstep(1 - q.d, 1 - q.d + 0.12, rad),
        );
    }
    return v;
  };
  if (shards.length)
    for (let i = 0; i <= na; i++) {
      const th = ((i % na) / na) * TAU;
      E[i] = Math.max(E[i], shard(Math.cos(th) * 0.97, Math.sin(th) * 0.97));
    }
  const rows = [clamp(Math.round(T.rise / 0.03), 3, 24), 3, 1][lod];
  const barkK = o.bark ?? 0.6;
  const v0 = M.n;
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= na; i++) {
      const th = ((i % na) / na) * TAU,
        t = j / rows,
        e = E[i] * t - (j === 0 ? 0.01 : 0);
      const src = ring.v + Math.round(((i % na) / na) * ns);
      const inset = 1 - 0.04 * t - (j === 0 ? 0.01 : 0);
      const p = map(Math.cos(th) * inset, Math.sin(th) * inset, e);
      const vi = M.v(
        p[0],
        p[1],
        p[2],
        M.C[src * 3],
        M.C[src * 3 + 1],
        M.C[src * 3 + 2],
        Math.max(M.R[src], 0.6 + 0.4 * t),
        M.AO[src],
        M.M[src],
        M.UV[src * 2],
        M.UV[src * 2 + 1] + (e * sg) / UV_M,
        M.X[src * 4],
        Math.max(M.X[src * 4 + 1], sat((1 - barkK) * 0.6 + t * t * 0.8 * (1.2 - barkK))),
        0,
        M.X[src * 4 + 3],
      );
      if (i === na) M.UV[vi * 2] = M.UV[(ring.v + ns) * 2];
      M.W[vi] = M.W[src];
      M.K[vi] = M.K[src];
      for (let c = 0; c < 3; c++) M.B[vi * 3 + c] = M.B[src * 3 + c];
      const ls = M.X[vi * 4 + 1];
      for (let c = 0; c < 3; c++) M.C[vi * 3 + c] = lerp(M.C[vi * 3 + c], WOOD_AVG[c], ls * 0.7);
    }
  const i0 = M.ni,
    W = na + 1;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < na; i++) {
      const a = v0 + j * W + i;
      if (sg > 0) M.quad(a, a + 1, a + W + 1, a + W);
      else M.quad(a, a + W, a + W + 1, a + 1);
    }
  gridNormals(M, v0, rows + 1, na);
  if (sg < 0) for (let i = v0 * 3; i < M.n * 3; i++) M.N[i] = -M.N[i];
  let hmin = 1e9,
    hmax = -1e9;
  const G = [];
  for (let j = 0; j <= nr; j++)
    for (let i = 0; i <= na; i++) {
      const q = lerp(0.96, 0.04, j / nr),
        th = (((i % na) + (j % 2) * 0.5 * (j > 0 ? 1 : 0)) / na) * TAU;
      const x = Math.cos(th) * q,
        y = Math.sin(th) * q,
        e = j === 0 ? E[i] : Math.max(Hf(x, y), shards.length ? shard(x, y) : -1);
      G.push([x, y, e]);
      hmin = Math.min(hmin, e);
      hmax = Math.max(hmax, e);
    }
  const sd = R() * 10;
  grid(
    M,
    na,
    nr,
    (u, v, i, j) => {
      const [x, y, e] = G[j * W + i],
        p = map(x, y, e),
        rad = Math.hypot(x, y);
      const rel = (e - hmin) / (hmax - hmin + 1e-6);
      const s = x * T.ux + y * T.uy,
        t = -x * T.uy + y * T.ux;
      const c = woodTint(
        sat(age + (1 - rad) * 0.35 - rel * 0.2 + 0.15 * noise3(s * 4, t * 2, sd)),
        0.85 + 0.3 * noise3(s * 9, t * 3, sd + 2),
      );
      return wv(
        M,
        p,
        c,
        lerp(0.45, 1, sat(rel * 1.3 + rad * 0.3)),
        (t * r) / UV_M + sd,
        (s * r + e) / UV_M,
        (o.snow || 0) * sstep(0.3, 0.8, d[1]) * (1 - rel),
        age,
        rad,
        1,
      );
    },
    { wrap: true, out: d },
  );
  const nf = Math.round((o.fibres ?? 10) * 0.9 * [1, 0.4, 0][lod] * clamp(r / 0.12, 0.3, 1.3));
  for (let i = 0; i < nf; i++) {
    const s = lerp(-0.92, o.spread ?? 0.5, R() ** 1.4),
      tm = Math.sqrt(Math.max(0, 0.88 - s * s)),
      t = R.range(-tm, tm);
    const x = s * T.ux - t * T.uy,
      y = s * T.uy + t * T.ux,
      e = Hf(x, y);
    const L = r * Math.min(o.flen ?? 0.8, 1.2) * (0.2 + 1.0 * R() ** 2.5);
    const a = map(x, y, e - r * 0.2),
      outw = norm(sub(map(x, y, 0), f.p));
    const b = add(add(a, d, L + r * 0.2), outw, L * R.range(-0.08, 0.12) + (o.splay || 0) * L);
    const side = norm(sub(map(-T.uy, T.ux, 0), f.p));
    const w = r * R.range(0.07, 0.2) * (0.7 + (L / (r + 1e-3)) * 0.3);
    splinter(M, a, b, w, w * R.range(0.3, 0.6), side, woodTint(sat(age + R.range(-0.2, 0.15))), R, {
      segs: lod ? 1 : 3,
      n: lod ? 3 : 4,
      tip: R.range(0.2, 0.6),
      jag: 0.3,
      bend: mul(outw, L * R.range(0, 0.06)),
    });
  }
  if (lod === 0 && r > 0.05) {
    const Q = rng(seed + 991),
      side = norm(sub(map(-T.uy, T.ux, 0), f.p));
    for (let c = 0; c < 4; c++) {
      const a0 = fall + PI + Q.gauss() * 1.3,
        q0 = Q.range(0.55, 0.92);
      for (let i = Q.int(3, 6); i > 0; i--) {
        const an = a0 + Q.gauss() * 0.15,
          q = clamp(q0 + Q.gauss() * 0.08, 0.2, 0.95),
          x = Math.cos(an) * q,
          y = Math.sin(an) * q,
          e = Hf(x, y);
        const L = r * Math.min(o.flen ?? 0.8, 1.2) * Q.range(0.25, 0.9),
          a = map(x, y, e - r * 0.1),
          outw = norm(sub(map(x, y, 0), f.p));
        const w = clamp(r * Q.range(0.025, 0.05), 0.004, 0.012);
        splinter(
          M,
          a,
          add(add(a, d, L + r * 0.1), outw, L * Q.range(-0.1, 0.2)),
          w,
          w * 0.6,
          side,
          woodTint(sat(age + Q.range(-0.3, 0.1)), 1.1),
          Q,
          { segs: 2, n: 3, tip: 0.1, jag: 0.2, bend: mul(outw, L * Q.range(0, 0.15)) },
        );
      }
    }
    if (r > 0.08)
      for (let i = 0; i < 6; i++) {
        const an = Q() * TAU,
          q = Q.range(0.1, 0.7),
          x = Math.cos(an) * q,
          y = Math.sin(an) * q,
          e = Hf(x, y),
          a = map(x, y, e - r * 0.05),
          w = r * Q.range(0.06, 0.12);
        splinter(
          M,
          a,
          add(a, norm(add(d, side, Q.gauss() * 0.4)), w * Q.range(1.5, 3)),
          w,
          w * 0.8,
          side,
          woodTint(sat(age + 0.3), Q.range(0.8, 1.2)),
          Q,
          { segs: 1, n: 4, tip: 0.7, jag: 0.3, rot: 1 },
        );
      }
  }
  return { T, map, H: Hf, d };
}

export function cap(M, ring, sg = 1, ext = 0.5) {
  const f = ring.f,
    src = ring.v,
    c = add(f.p, f.d, f.r * ext * sg);
  const ci = M.v(
    c[0],
    c[1],
    c[2],
    M.C[src * 3],
    M.C[src * 3 + 1],
    M.C[src * 3 + 2],
    M.R[src],
    M.AO[src],
    M.M[src],
    M.UV[src * 2],
    M.UV[src * 2 + 1],
    M.X[src * 4],
    M.X[src * 4 + 1],
    M.X[src * 4 + 2],
    M.X[src * 4 + 3],
  );
  for (let k = 0; k < 3; k++) M.B[ci * 3 + k] = M.B[src * 3 + k];
  M.W[ci] = M.W[src];
  M.K[ci] = M.K[src];
  M.setN(ci, f.d[0] * sg, f.d[1] * sg, f.d[2] * sg);
  for (let k = 0; k < ring.sides; k++) sg > 0 ? M.tri(src + k, src + k + 1, ci) : M.tri(src + k + 1, src + k, ci);
}

export function curl(M, A, s, th, w, h, R, lod, o = {}) {
  const C = A.C,
    f = C.at(s),
    r = o.r ?? f.r,
    sg = o.sg ?? R.sign();
  const roll = o.roll ?? R.range(1.5, 5.5),
    tight = o.tight ?? R.range(0.5, 1);
  const nu = lod ? 5 : clamp(Math.round(6 + roll * 2.5), 6, 18),
    nv = lod ? 2 : clamp(Math.round(h / 0.015), 3, 8);
  const inner = o.inner || mix3([0.62, 0.45, 0.33], [0.55, 0.42, 0.34], R()),
    outer = o.outer || mix3(WHITE, [0.55, 0.53, 0.5], R() * 0.7);
  const sd = R() * 100,
    skew = R.gauss() * 0.3;
  const prof = [];
  let x = 0,
    y = -0.002,
    an = 0;
  const dl = w / nu;
  for (let i = 0; i <= nu; i++) {
    const t = i / nu;
    prof.push([x, y, an]);
    an += (roll / nu) * (0.25 + 1.5 * t * tight + 0.3 * (1 - tight));
    x += Math.cos(an) * dl;
    y += Math.sin(an) * dl;
  }
  const top = [],
    bot = [];
  for (let i = 0; i <= nu; i++) {
    const t = i / nu;
    top.push(h * 0.5 * (1 - 0.55 * t * t * R.range(0.6, 1.2)) + noise3(t * 4, sd, 0) * h * 0.18);
    bot.push(-h * 0.5 * (1 - 0.5 * t * R.range(0.5, 1.3)) + noise3(t * 4, sd, 5) * h * 0.18);
  }
  const ragged = R.range(0.1, 0.35);
  const P = (i, j) => {
    const t = i / nu,
      v = j / nv;
    let [px, py] = prof[i];
    const cut = 1 - ragged * Math.max(0, noise3(v * 5, sd, 9)) * t;
    px *= cut;
    py *= cut;
    const along = lerp(bot[i], top[i], v) + skew * px;
    const ff = C.at(clamp(s + along, 0, C.L));
    const a2 = th + (sg * px) / r,
      rr = (o.rad ? o.rad(s + along, a2) : r) + py + 0.0015 + 0.002 * Math.sin(v * 3 + t * 5);
    return add(ff.p, radial(ff, a2), rr);
  };
  const k = R.range(0.85, 1.05);
  for (let side = 0; side < (lod ? 1 : 2); side++) {
    const col = side === 0 ? outer : inner;
    const v0 = grid(
      M,
      nu,
      nv,
      (u, v, i, j) => {
        const p = P(i, j),
          e = 0.9 + 0.2 * noise3(u * 6, v * 3, sd);
        const cc = side === 0 && o.flipCol ? inner : col;
        const m = k * e * (side ? lerp(0.8, 1.05, u) : 1);
        return M.v(
          p[0],
          p[1],
          p[2],
          cc[0] * m,
          cc[1] * m,
          cc[2] * m,
          0.6,
          lerp(0.7, 1, sat(u * 2)),
          MAT.PEEL,
          u * w + sd,
          v * h + sd,
          side,
          u,
          v,
          0,
        );
      },
      { flip: (side === 1) !== sg < 0 },
    );
    if (side === 1)
      for (let i = v0; i < M.n; i++) for (let c = 0; c < 3; c++) M.P[i * 3 + c] += M.N[i * 3 + c] * 0.0006;
  }
}

export function fungus(M, p, out, size, R, lod, o = {}) {
  const up = o.up ? norm(o.up) : UP;
  let fw = norm(add(out, up, -dot(out, up)));
  const side = norm(cross(up, fw));
  const kind = o.kind ?? (R() < 0.6 ? 0 : 1);
  const nu = [20, 12, 6][lod],
    nv = [12, 8, 4][lod];
  const wid = size * (kind ? R.range(1.0, 1.25) : R.range(1.0, 1.25)),
    dep = size * (kind ? 1.1 : 1.0),
    hgt = size * (kind ? R.range(0.6, 0.8) : R.range(0.75, 1.0));
  const seed = R() * 50,
    zones = kind ? 3 : R.range(4, 7),
    asym = R.gauss() * 0.12;
  const body = kind
    ? mix3([0.34, 0.25, 0.17], [0.24, 0.18, 0.13], R())
    : mix3([0.13, 0.115, 0.1], [0.21, 0.18, 0.15], R());
  const rimC = kind ? [0.5, 0.41, 0.3] : mix3([0.36, 0.27, 0.19], [0.3, 0.27, 0.23], R()),
    pore = kind ? [0.55, 0.5, 0.42] : [0.36, 0.3, 0.23];
  const back = size * 0.45;
  grid(
    M,
    nu,
    nv,
    (u, v) => {
      const a = (u - 0.5) * PI;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      const lob =
        1 + 0.09 * noise3(sa * 1.6 + seed, ca * 1.6, 0.5) + 0.03 * noise3(sa * 6 + seed, ca * 6, 2.5) + asym * sa;
      let rr,
        y,
        c,
        ao = 1,
        sn = 0;
      if (v <= 0.25) {
        const t = v / 0.25;
        rr = 0.15 + 0.85 * t;
        y = -(kind ? 0.3 : 0.1) * size * (1 - t * t) - 0.01 * size;
        c = mul(pore, 0.85 + 0.15 * t);
        ao = lerp(0.5, 0.85, t);
      } else {
        const t = (v - 0.25) / 0.75;
        if (kind) {
          const an = t * PI * 0.5;
          rr = Math.cos(an) * (1 + 0.08 * Math.sin(Math.min(1, t * 2.5) * PI));
          y = hgt * Math.sin(an) ** 0.9;
          rr = Math.pow(Math.max(rr, 0), 0.7);
        } else {
          rr = Math.pow(Math.cos(t * PI * 0.5), 0.9) * (1 - 0.25 * t);
          y = hgt * Math.pow(Math.sin(t * PI * 0.5), 1.3);
          const z = t * zones + 0.3 * noise3(sa * 2, seed, 1);
          const zf = z - Math.floor(z);
          rr += 0.05 * Math.sin(zf * PI) * (1 - t * 0.6);
        }
        const z = Math.sin((t * zones + 0.3 * noise3(sa * 2, seed, 1)) * TAU);
        c = mix3(rimC, body, sstep(0.0, kind ? 0.35 : 0.22, t));
        c = mul(c, (kind ? 0.95 + 0.06 * z : 0.85 + 0.2 * z) + 0.15 * noise3(sa * 5, t * 6, seed));
        ao = lerp(0.85, 1, sstep(0, 0.2, t)) * lerp(1, 0.8, sstep(0.8, 1, t));
        sn = (o.snow || 0) * sstep(kind ? 0.6 : 0.65, 0.9, t + 0.15 * noise3(sa * 3, seed, 4));
        if (sn > 0) y += sn * size * 0.07;
      }
      rr *= lob;
      const pinch = kind ? 1 : 1;
      const x = -back + (dep + back) * rr * Math.pow(ca, 0.8) * pinch + (kind ? 0 : 0),
        w = sa * rr * wid * (kind ? 1 + 0.15 * ca : 1);
      const q = add(add(add(p, fw, x), side, w), up, y);
      const cc = mix3(c, SNOW_C, sat(sn * 1.5));
      const vi = M.v(
        q[0],
        q[1],
        q[2],
        cc[0],
        cc[1],
        cc[2],
        0.85,
        ao,
        MAT.FUNGUS,
        u,
        v,
        kind,
        seed / 50,
        sat(sn * 1.5),
        sat(size / 0.2),
      );
      M.B[vi * 3] = c[0];
      M.B[vi * 3 + 1] = c[1];
      M.B[vi * 3 + 2] = c[2];
      return vi;
    },
    { out: add(fw, up, 0.3) },
  );
}

export const TWIG_A = [0.125, 0.092, 0.08],
  TWIG_B = [0.165, 0.125, 0.105],
  TWIG_DEAD = [0.15, 0.135, 0.125];

export function meshTwigs(M, segs, T, lod, o = {}) {
  const aoF = o.ao || (() => 0.85);
  const area = (t) => {
    if (t.area == null) {
      let a = 0;
      const p = t.p;
      for (let i = 1; i < t.n; i++)
        a += Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2], p[i * 3 + 2] - p[i * 3 - 1]);
      t.area = a * (t.r0 + t.r1);
    }
    return t.area;
  };
  const keep = o.keep ?? 1,
    px = o.px || 0;
  let thin = 1;
  const prob = (t, l, k = 1) => {
    const base = [1, 0.5, 0.2][l] * keep,
      heavy = t.r0 > 0.006 ? 4 : 1;
    if (t.lvl <= 2) return Math.min(1, base * 100 * heavy * (k < 0.5 ? k * 2 : 1));
    const p = Math.min(1, base * (t.lvl >= 4 ? 0.85 : l ? 2.2 : 100) * heavy);
    return k < 1 ? Math.min(1, p * (t.lvl === 3 ? Math.min(1, k * 1.25) : k)) : p;
  };
  const g0 = (pk) => Math.min(3, Math.pow(1 / pk, 0.85)) * (o.mass ?? 1);
  const tol = px * 2.2 * [1, 2, 4][lod];
  const pick = (t) => {
    const p = t.p,
      n = t.n;
    if (tol <= 0) {
      const stride = lod === 2 && n > 3 ? 2 : lod === 1 && t.lvl >= 3 && n > 3 ? 2 : 1,
        idx = [];
      for (let i = 0; i < n; i += stride) idx.push(i);
      if (idx[idx.length - 1] !== n - 1) idx.push(n - 1);
      return idx;
    }
    const idx = [0],
      tl = t.lvl <= 2 ? tol * 0.6 : tol,
      ld = t.load;
    let a = 0;
    while (a < n - 1) {
      let b = a + 1;
      while (b < n - 1) {
        const c = b + 1,
          ax = p[a * 3],
          ay = p[a * 3 + 1],
          az = p[a * 3 + 2],
          dx = p[c * 3] - ax,
          dy = p[c * 3 + 1] - ay,
          dz = p[c * 3 + 2] - az,
          l2 = dx * dx + dy * dy + dz * dz || 1e-9;
        let ok = true;
        for (let i = a + 1; i < c && ok; i++) {
          const ex = p[i * 3] - ax,
            ey = p[i * 3 + 1] - ay,
            ez = p[i * 3 + 2] - az,
            u = (ex * dx + ey * dy + ez * dz) / l2;
          if ((ex - dx * u) ** 2 + (ey - dy * u) ** 2 + (ez - dz * u) ** 2 > tl * tl) ok = false;
        }
        if (ok && ld)
          for (let i = a + 1; i < c; i++)
            if (Math.abs(ld[i] - lerp(ld[a], ld[c], (i - a) / (c - a))) > 0.3) {
              ok = false;
              break;
            }
        if (!ok) break;
        b = c;
      }
      idx.push(b);
      a = b;
    }
    return idx;
  };
  if (o.maxSegs) {
    const count = (k) => {
      let n = 0;
      for (const t of T.twigs) {
        t.o1 = t.keep < prob(t, lod, k) && !(t.par && t.par.o1 === false);
        if (t.o1) n += (t.idx ||= pick(t)).length - 1;
      }
      return n;
    };
    if (count(1) > o.maxSegs * 1.05) {
      let a = 0.08,
        b = 1;
      for (let it = 0; it < 6; it++) {
        const m = (a + b) / 2;
        if (count(m) > o.maxSegs) b = m;
        else a = m;
      }
      thin = a;
    }
  }
  const coarse = lod > 0 || thin < 1;
  const G = [1, 1, 1, 1, 1];
  if (coarse) {
    const want = [0, 0, 0, 0, 0],
      have = [0, 0, 0, 0, 0];
    for (const t of T.twigs) {
      const p0 = prob(t, 0),
        p1 = prob(t, lod, thin),
        l = Math.min(4, t.lvl);
      t.o0 = t.keep < p0 && !(t.par && t.par.o0 === false);
      t.o1 = t.keep < p1 && !(t.par && t.par.o1 === false);
      if (t.o0) want[l] += area(t) * g0(p0);
      if (t.o1) have[l] += area(t);
    }
    let spill = 0;
    for (let l = 4; l >= 2; l--) {
      const w = want[l] + spill;
      if (have[l] <= 0) {
        spill = w;
        continue;
      }
      G[l] = Math.min(l === 2 ? 4 : 8, Math.max(1, w / have[l]));
      spill = Math.max(0, w - G[l] * have[l]);
    }
  }
  for (const t of T.twigs) {
    const pk = prob(t, lod, thin),
      kept = t.idx;
    t.idx = null;
    t.on = t.keep < pk && !(t.par && t.par.on === false) && !(o.cut && o.cut(t));
    if (!t.on) continue;
    const gain = coarse ? G[Math.min(4, t.lvl)] : g0(pk);
    const wk = Math.min(gain, 1.8);
    let c = t.dead ? mix3(TWIG_DEAD, TWIG_B, t.col * 0.7) : mix3(TWIG_A, TWIG_B, t.col);
    if (o.tint) c = [c[0] * o.tint[0], c[1] * o.tint[1], c[2] * o.tint[2]];
    if (o.limbs) c = limbTone(t.r0 * 0.8, t.col, t.dead);
    const idx = kept || pick(t);
    const p = t.p,
      sides = 3;
    const v0 = M.n;
    let u = null;
    const thick = t.r0 > 0.005;
    for (let m = 0; m < idx.length; m++) {
      const i = idx[m],
        ia = idx[Math.max(0, m - 1)],
        ib = idx[Math.min(idx.length - 1, m + 1)];
      let dx = p[ib * 3] - p[ia * 3],
        dy = p[ib * 3 + 1] - p[ia * 3 + 1],
        dz = p[ib * 3 + 2] - p[ia * 3 + 2];
      const il = 1 / (Math.hypot(dx, dy, dz) || 1);
      dx *= il;
      dy *= il;
      dz *= il;
      if (o.noMesh) {
        const f = i / (t.n - 1);
        if (m > 0 && segs) {
          const j = idx[m - 1],
            f0 = j / (t.n - 1),
            x = p[i * 3],
            y = p[i * 3 + 1],
            z = p[i * 3 + 2];
          let sn = t.snow;
          if (t.load) {
            sn = t.load[j];
            if (o.load1) o.load1.push(t.load[i]);
          } else if (o.load1) o.load1.push(sn);
          segs.push(
            p[j * 3],
            p[j * 3 + 1],
            p[j * 3 + 2],
            lerp(t.r0, t.r1, f0),
            x,
            y,
            z,
            lerp(t.r0, t.r1, f),
            c[0],
            c[1],
            c[2],
            aoF(x, y, z),
            Math.min(1, t.sway + f0 * 0.2),
            Math.min(1, t.sway + f * 0.2),
            gain,
            sn,
          );
        }
        continue;
      }
      if (!u || m === 0) u = perp([dx, dy, dz])[0];
      let ux = u[0],
        uy = u[1],
        uz = u[2];
      const dd = ux * dx + uy * dy + uz * dz;
      ux -= dx * dd;
      uy -= dy * dd;
      uz -= dz * dd;
      const ul = 1 / (Math.hypot(ux, uy, uz) || 1);
      ux *= ul;
      uy *= ul;
      uz *= ul;
      u = [ux, uy, uz];
      const vx = dy * uz - dz * uy,
        vy = dz * ux - dx * uz,
        vz = dx * uy - dy * ux;
      const f = i / (t.n - 1),
        r = lerp(t.r0, t.r1, f) * wk * 1.15;
      const x = p[i * 3],
        y = p[i * 3 + 1],
        z = p[i * 3 + 2],
        ao = aoF(x, y, z);
      const last = m === idx.length - 1 && !thick;
      const sw = Math.min(1, t.sway + f * 0.2);
      if (m > 0 && segs) {
        const j = idx[m - 1],
          f0 = j / (t.n - 1);
        segs.push(
          p[j * 3],
          p[j * 3 + 1],
          p[j * 3 + 2],
          lerp(t.r0, t.r1, f0),
          x,
          y,
          z,
          lerp(t.r0, t.r1, f),
          c[0],
          c[1],
          c[2],
          ao,
          Math.min(1, t.sway + f0 * 0.2),
          sw,
          gain,
          t.snow,
        );
      }
      if (o.noMesh) continue;
      if (last) {
        const vi = M.v(x, y, z, c[0], c[1], c[2], 0.6, ao, MAT.TWIG, 0, f, r, gain, 0, 0);
        M.setN(vi, dx, dy, dz);
        M.W[vi] = sw;
        const b = vi - 3;
        for (let k = 0; k < 3; k++) M.tri(b + k, b + ((k + 1) % 3), vi);
        break;
      }
      for (let k = 0; k < 3; k++) {
        const cs = k === 0 ? 1 : -0.5,
          sn = k === 0 ? 0 : k === 1 ? 0.866 : -0.866;
        const nx = ux * cs + vx * sn,
          ny = uy * cs + vy * sn,
          nz = uz * cs + vz * sn;
        const vi = M.v(
          x + nx * r,
          y + ny * r,
          z + nz * r,
          c[0],
          c[1],
          c[2],
          0.6,
          ao,
          MAT.TWIG,
          k / 3,
          f,
          r,
          gain,
          0,
          0,
        );
        M.setN(vi, nx, ny, nz);
        M.W[vi] = sw;
      }
      if (m > 0) {
        const b = M.n - 6;
        for (let k = 0; k < 3; k++) {
          const k2 = (k + 1) % 3;
          M.quad(b + k, b + k2, b + 3 + k2, b + 3 + k);
        }
      }
    }
  }
}
