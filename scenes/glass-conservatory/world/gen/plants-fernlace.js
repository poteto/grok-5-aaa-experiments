import {
  Mesh,
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  makeRng,
  UP,
  TAU,
  GOLD,
  clamp,
  mix,
  ss,
  dirAE,
  hash,
  noise,
  fbm,
  anyPerp,
} from './plants-flora.js';
import { costOf } from './plants-cat.js';
import {
  ST,
  V,
  T,
  TO,
  finishNormals,
  setCol,
  setEx,
  stalk,
  ribbon,
  lamina,
  strapTpl,
  fanTpl,
  pinnaTpl,
  placeTpl,
  Sheet,
  lay,
  Support,
  rest,
} from './plants-fernlace-kit.js';
const O6 = new Float64Array(6);
const nrm = (v, f = UP) => (len(v) < 1e-6 ? f.slice() : norm(v));
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

function ctx(B, S, name) {
  const num = (v, d) => (Number.isFinite(v) ? v : d);
  const h = Math.max(0.05, num(S.h, 1)),
    r = Math.max(0.04, num(S.r, h * 0.8)),
    q = clamp(num(S.q, 0.6));
  const cap = Number.isFinite(S.cap) ? Math.max(150, S.cap) : costOf(name, h, q);
  const seed = (Math.floor(num(S.seed, 1) * 7919) ^ Math.floor((num(S.seed, 1) % 1) * 1e6)) >>> 0;
  const rng = makeRng((hash(seed, 17, 3) * 4294967295) >>> 0 || 7);
  const L = nrm(Array.isArray(S.L) || S.L?.length === 3 ? [num(S.L[0], 0), num(S.L[1], 1), num(S.L[2], 0)] : UP);
  const lh = Math.hypot(L[0], L[2]);
  const env = B.env,
    p = [S.x, S.y, S.z];
  const C = {
    B,
    S,
    p,
    h,
    r,
    q,
    cap: cap * 0.97 * ((q > 0.7 || S.hero) && name !== 'nest' ? 1.3 : 1),
    rng,
    seed,
    L,
    lh: Math.min(1, lh * 1.4),
    laz: Math.atan2(L[2], L[0]),
    I: clamp(num(S.I, 0.5)),
    age: clamp(num(S.age, 0.6)),
    stress: clamp(num(S.stress, 0.15)),
    care: clamp(num(S.care, 0.3)),
    moist: clamp(num(S.moist, 0.7)),
    off: [num(S.off?.[0], 0), num(S.off?.[1], 0)],
    mounted: !!S.host,
  };
  const cell = Math.max(0.06, Math.max(r, h) / 7),
    lat = new Map();
  const raw = (x, y, z) => env.free(x, y, z);
  const samp = (i, j, k) => {
    const key = ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512);
    let v = lat.get(key);
    if (v === undefined) lat.set(key, (v = raw(p[0] + i * cell, p[1] + j * cell, p[2] + k * cell)));
    return v;
  };
  const coarse = (x, y, z) => {
    const fx = (x - p[0]) / cell,
      fy = (y - p[1]) / cell,
      fz = (z - p[2]) / cell;
    const i = Math.round(fx),
      j = Math.round(fy),
      k = Math.round(fz),
      d = samp(i, j, k);
    if (d - Math.abs(C.bias) > cell * 1.5) return d;
    const i0 = Math.floor(fx),
      j0 = Math.floor(fy),
      k0 = Math.floor(fz),
      u = fx - i0,
      v = fy - j0,
      w = fz - k0;
    return mix(
      mix(mix(samp(i0, j0, k0), samp(i0 + 1, j0, k0), u), mix(samp(i0, j0 + 1, k0), samp(i0 + 1, j0 + 1, k0), u), v),
      mix(
        mix(samp(i0, j0, k0 + 1), samp(i0 + 1, j0, k0 + 1), u),
        mix(samp(i0, j0 + 1, k0 + 1), samp(i0 + 1, j0 + 1, k0 + 1), u),
        v,
      ),
      w,
    );
  };
  const f0 = raw(p[0], p[1] + Math.min(0.3, h * 0.3), p[2]);
  C.bias = f0 < 0.05 ? 0.05 - f0 : 0;
  C.free = (x, y, z) => coarse(x, y, z) + C.bias;
  C.floor = C.mounted
    ? () => p[1] - h * 1.5
    : (x, z) => {
        const g = env.ground(x, z);
        return g > C.water ? g : C.water;
      };
  C.water = env.water ?? -1e9;
  C.grad = (x, y, z) => {
    const e = cell * 0.5;
    return nrm([
      coarse(x + e, y, z) - coarse(x - e, y, z),
      coarse(x, y + e, z) - coarse(x, y - e, z),
      coarse(x, y, z + e) - coarse(x, y, z - e),
    ]);
  };
  C.open = raw(p[0], p[1] + h * 0.7, p[2]) > r * 1.8 + Math.hypot(...C.off);
  ST.ph = B.phase;
  ST.st = B.stiff;
  ST.ao = 1;
  ST.sw = 0;
  ST.fl = 0;
  C.organ = () => {
    B.organ();
    ST.st = clamp(B.stiff + B.var);
  };
  C.rng2 = makeRng((seed ^ 0x5bd1e995) >>> 0 || 3);
  const hv = hash(seed, 3, 77) * 2 - 1,
    hl = hash(seed, 4, 78);
  C.hue = [
    (0.94 + 0.15 * hv) * mix(1, clamp(B.tint[0] / (B.tint[1] || 1), 0.9, 1.2), 0.3),
    0.82 + 0.24 * hl,
    1.1 - 0.22 * hv,
  ];
  return C;
}
const left = (C) => C.cap - C.B.tris;
function leafCol(C, base, a, amt = 0.14) {
  const r = C.rng2,
    v = 1 + (r() - 0.5) * 2 * amt,
    old = clamp((a - 0.55) / 0.45),
    yng = clamp((0.25 - a) / 0.25),
    st = C.stress,
    [hr, hg, hb] = C.hue;
  const sun = C.I - 0.45,
    k = v * (1 + 0.12 * yng + 0.1 * sun - 0.08 * old) * hg,
    fh = (r() - 0.5) * 0.16;
  const g = base[1] * k * (1 + 0.05 * st);
  return [
    g * clamp((base[0] / base[1]) * hr * (1 + 0.08 * old + 0.1 * yng + 0.22 * st + 0.08 * sun + fh), 0.37, 0.7),
    g,
    base[2] * k * hb * (1 - 0.1 * st - fh * 0.8),
  ];
}
const deadCol = (C, k = 1) => {
  const v = C.rng2.range(0.8, 1.2) * k;
  return [0.1 * v + 0.012, 0.064 * v, 0.038 * v];
};

function spine(C, o, n = 16) {
  const pts = [o.p.slice()],
    ds = o.L / n;
  let az = o.az,
    el = o.el,
    p = o.p.slice(),
    dev = 0,
    lift = 0,
    hit = 0;
  const pow = o.pow ?? 1.3,
    seg = o.knee ? (t) => 0.6 * ss(0.12, o.knee + 0.35, t) + 0.4 * Math.pow(t, 1.6) : (t) => Math.pow(t, pow);
  let prevF = 0;
  const pad = o.pad ?? o.L * 0.06,
    clr = o.clr ?? 0.03;
  for (let i = 1; i <= n; i++) {
    const t = i / n,
      f = seg(t);
    el -= o.bend * (f - prevF);
    prevF = f;
    az += (o.curl || 0) / n + (o.wander ? (o.wander * Math.sin(t * 4 + o.ph)) / n : 0);
    let e = Math.max(el + lift, -1.45),
      d = dirAE(az + dev, Math.min(e, 1.65));
    let q = madd(p, d, ds);
    if (o.pull) {
      q = [q[0] + o.pull[0] / n, q[1], q[2] + o.pull[1] / n];
    }
    if (!C.open && i > 1) {
      let c = C.free(q[0], q[1], q[2]);
      if (c < pad) {
        hit++;
        const g = C.grad(q[0], q[1], q[2]);
        const ha = Math.atan2(g[2], g[0]),
          da = Math.atan2(Math.sin(ha - (az + dev)), Math.cos(ha - (az + dev)));
        const kk = 12 / n;
        if (Math.hypot(g[0], g[2]) > 0.3) dev += clamp(da, -0.8, 0.8) * 0.4 * kk;
        if (e < 1.25 && g[1] > -0.4) lift += 0.08 * kk;
        else if (g[1] < -0.4) lift -= 0.12 * kk;
        e = clamp(el + lift, -1.45, 1.65);
        d = dirAE(az + dev, e);
        q = madd(p, d, ds);
        c = C.free(q[0], q[1], q[2]);
        if (c < 0) {
          const G = C.grad(q[0], q[1], q[2]),
            dn = dot(d, G);
          if (dn < 0.2) {
            d = nrm(madd(d, G, 0.25 - dn), G);
            dev = Math.atan2(d[2], d[0]) - az;
            el = Math.asin(clamp(d[1], -1, 1)) - lift;
          }
          q = madd(p, d, ds);
        }
      }
    }
    if (!C.mounted) {
      const fl = C.floor(q[0], q[2]) + clr;
      if (q[1] < fl && i > 1 && d[1] < 0.1) {
        const hz = nrm([d[0], 0, d[2]], [Math.cos(az), 0, Math.sin(az)]);
        q = [p[0] + hz[0] * ds, Math.min(fl, p[1] + ds * 0.6), p[2] + hz[2] * ds];
        el = Math.max(el, -lift - 0.2);
      }
    }
    pts.push(q);
    p = q;
  }
  return { pts, hit, az };
}
function clearance(C, pts) {
  let w = 1e9;
  for (let i = 3; i < pts.length; i += 3) {
    const p = pts[i];
    const c = C.free(p[0], p[1], p[2]);
    if (c < w) w = c;
  }
  const p = pts[pts.length - 1];
  return Math.min(w, C.free(p[0], p[1], p[2]));
}
function fitSpine(C, o, W, n) {
  const res = spine(C, o, n);
  if (C.open) return { pts: res.pts, L: o.L, az: o.az, k: 1 };
  const merit = (rs, k) => Math.min(clearance(C, rs.pts) - W * k * 0.3, W * 0.2) - (rs.hit / n) * W * 2 + k * W;
  let best = res,
    bs = merit(res, 1),
    bL = o.L,
    baz = o.az;
  if (res.hit > 1 || bs < W) {
    const g = C.grad(o.p[0] + Math.cos(o.az) * o.L * 0.3, o.p[1] + o.L * 0.3, o.p[2] + Math.sin(o.az) * o.L * 0.3),
      ga = Math.atan2(g[2], g[0]);
    const da = Math.atan2(Math.sin(ga - o.az), Math.cos(ga - o.az)),
      spread = (C.rng() - 0.5) * 1.6;
    for (const [turn, k, up] of TRIES) {
      const az = o.az + da * turn + spread * turn * 0.6,
        oo = { ...o, az, L: o.L * k, el: Math.min(1.45, o.el + up), bend: o.bend * (0.6 + 0.4 * k), pull: null };
      const r2 = spine(C, oo, n),
        sc = merit(r2, k);
      if (sc > bs) {
        best = r2;
        bs = sc;
        bL = oo.L;
        baz = az;
      }
      if (r2.hit <= 2 && clearance(C, r2.pts) > W * k * 0.3) break;
    }
  }
  return { pts: best.pts, L: bL, az: baz, k: bL / o.L };
}
const TRIES = [
  [0.15, 0.85, 0.12],
  [0.45, 0.8, 0.15],
  [0.7, 0.7, 0.15],
  [0.9, 0.6, 0.2],
  [0.85, 0.42, 0.3],
];

function frondProfile(sp, t) {
  t = clamp(t);
  const pk = sp.peak,
    lo = sp.low;
  if (t < pk) {
    const u = t / pk;
    return lo + (1 - lo) * (1 - (1 - u) * (1 - u));
  }
  const u = (t - pk) / (1 - pk);
  return Math.max(0.06, Math.pow(Math.max(0, 1 - Math.pow(u, sp.full ?? 1.6)), 0.85));
}
function planFrond(C, sp, o) {
  const W0 = o.L * sp.w;
  const f = fitSpine(
    C,
    {
      p: o.p,
      az: o.az,
      el: o.el,
      L: o.L,
      bend: o.bend,
      pow: o.pow ?? sp.pow ?? 1.3,
      knee: o.knee,
      curl: o.curl ?? C.rng.gauss() * 0.35,
      wander: 0.35,
      ph: C.rng() * 6,
      pad: W0 * 0.35,
      pull: o.pull,
      clr: o.clr ?? Math.max(0.015, o.L * 0.03),
    },
    o.n ?? 16,
  );
  if (!C.open) relax(f.pts);
  const T0 = nrm(sub(f.pts[2], f.pts[0]));
  const side = nrm(cross([-Math.cos(f.az) * 0.8 + 0, 1, -Math.sin(f.az) * 0.8], T0), [
    -Math.sin(f.az),
    0,
    Math.cos(f.az),
  ]);
  const toL = dot(side, C.L) * 0.6;
  const W = f.L * sp.w * (o.wk ?? 1) * (1 - 0.18 * C.stress) * mix(1.08, 0.94, C.I);
  const a = o.age,
    r = C.rng;
  const sh = new Sheet(f.pts, side, W, {
    t0: sp.stipe,
    roll: clamp(-toL, -0.5, 0.5) + r.gauss() * (o.rollJ ?? 0.2),
    twist: r.gauss() * sp.twist,
    rollW: 0.08,
    seed: r() * 10,
    nx: o.nx ?? 5,
    vee: sp.vee * mix(1.6, 0.7, a) + 0.2 * C.I,
    droop: sp.droop * mix(0.6, 1.4, a) + 0.4 * C.stress + (o.droopAdd || 0),
    lopsided: r.range(-0.3, 0.3),
    wave: sp.wave * r.range(0.6, 1.4),
    wf: r.range(7, 13),
    grav: sp.grav * mix(0.6, 1.4, a) + C.stress * 0.2,
  });
  const fr_ = { ...o, sh, L: f.L, W, k: f.k, az: f.az, sp };
  return fr_;
}
function relax(P) {
  for (let it = 0; it < 3; it++) {
    let prev = P[1];
    for (let i = 2; i < P.length - 1; i++) {
      const c = P[i];
      P[i] = mix3(c, mix3(prev, P[i + 1], 0.5), 0.6);
      prev = c;
    }
  }
}
const profOf = (sp) => (t) => frondProfile(sp, t);
function settle(C, fr, sup, gap) {
  const sh = fr.sh,
    clr = Math.max(0.01, fr.L * 0.02);
  if (sup) rest(sh, sup, gap, fr.L * (fr.maxLift ?? 0.25), fr.liftFrom ?? 0.15);
  if (!C.mounted) {
    let low = false;
    const G = sh.G;
    for (let i = 1; i < G.length; i += 18)
      if (G[i] < C.p[1] + 0.4) {
        low = true;
        break;
      }
    if (low) rest(sh, C.floor, clr, 10, -0.15);
  }
  if (!C.open) {
    const G = sh.G,
      R6 = sh.nC * 6;
    for (const sg of [-1, 1]) {
      const K = new Float32Array(sh.ns + 1).fill(1);
      let any = false;
      for (let i = 0; i <= sh.ns; i++) {
        const c0 = i * R6 + sh.nx * 6,
          c1 = c0 + sg * sh.nx * 6,
          d1 = C.free(G[c1], G[c1 + 1], G[c1 + 2]);
        if (d1 < 0.03) {
          const d0 = C.free(G[c0], G[c0 + 1], G[c0 + 2]);
          K[i] = clamp((d0 - 0.03) / Math.max(1e-3, d0 - d1), 0.25, 1);
          any = true;
        }
      }
      if (!any) continue;
      for (let i = 1; i <= sh.ns; i++) K[i] = Math.min(K[i], K[i - 1] + 0.12);
      for (let i = sh.ns - 1; i >= 0; i--) K[i] = Math.min(K[i], K[i + 1] + 0.12);
      for (let i = 0; i <= sh.ns; i++)
        for (let j = 1; j <= sh.nx; j++) {
          const c0 = i * R6 + sh.nx * 6,
            c1 = c0 + sg * j * 6,
            k = K[i];
          for (let q = 0; q < 3; q++) G[c1 + q] = mix(G[c0 + q], G[c1 + q], k);
          G[c1 + 1] += (1 - k) * j * sh.dx * 0.4;
        }
    }
  }
  sh.bake();
  if (sup) sup.put(sh, profOf(fr.sp), fr.sp.stipe);
}
function frondNode(C, fr, parent, M, k = fr.L, wk = fr.W) {
  const pts = fr.sh.pts,
    n = pts.length - 1,
    P = [],
    w = [],
    t0 = fr.sp.stipe;
  let up = fr.sh.F[Math.round(n * 0.5) + 1].N;
  for (let i = 0; i <= 6; i++) {
    const t = i / 6,
      q = pts[Math.round(t * n)];
    P.push(M ? xfp(M, q) : q);
    w.push(t <= t0 ? 0.01 : wk * frondProfile(fr.sp, (t - t0) / (1 - t0)));
  }
  C.B.node(parent, 'frond', P, { up: M ? xfd(M, up) : up, w, r: [k * 0.008, k * 0.001], fill: fr.sp.fill ?? 0.6 });
  return P[3];
}
const swayAt = (fr, t) => Math.min(1, fr.sw0 + fr.sw1 * t * (0.55 + 0.45 * t));
function emitFrond(C, fr, budget) {
  const { sh, L, W, sp } = fr,
    m = C.B.leaf,
    r = C.rng2,
    dead = fr.dead;
  C.organ();
  const col = dead ? deadCol(C, fr.dk ?? 1) : fr.col || leafCol(C, C.plantCol || sp.col, fr.age);
  const dmgF = dead ? 0.98 : fr.dmg || 0,
    frnd = r();
  const t0 = sp.stipe,
    s0 = t0 * L,
    blade = L - s0;
  const rR = L * (sp.rr ?? 0.006),
    sc0 = dead ? mul(col, 0.75) : sp.stipeCol,
    sc1 = dead ? mul(col, 0.85) : sp.rachCol || mix3(col, [0.07, 0.085, 0.045], 0.4);
  setEx(3, dead ? 0.98 : 0, 0.4, frnd, 0.3);
  ST.ao = 0.95;
  ST.fl = 0;
  const start = m.tris,
    nseg = sh.pts.length - 1,
    stepN = budget > 1500 ? 1 : budget > 250 ? 2 : 4,
    P = [],
    S_ = [],
    N_ = [],
    tt = [];
  for (let i = 0; i < nseg + stepN; i += stepN) {
    const j = Math.min(i, nseg),
      f = sh.F[j + sh.pre];
    P.push(sh.pts[j]);
    S_.push(f.S);
    N_.push(f.N);
    tt.push(j / nseg);
  }
  const rf = (_, i) => {
    const t = tt[i];
    setCol(mix3(sc0, sc1, ss(t0 * 0.8, t0 + 0.5, t)));
    ST.sw = swayAt(fr, t);
  };
  if (budget > (sp.ground ? 900 : 500))
    stalk(m, P, rR, rR * 0.15, budget > 5000 ? 6 : budget > 2500 ? 5 : budget > 900 ? 4 : 3, {
      fn: rf,
      rf: (t) => rR * mix(1, 0.1, t) * (t < 0.1 ? 1.35 : 1),
    });
  else ribbon(m, P.slice(0, Math.max(3, Math.ceil(P.length * 0.85))), S_, N_, rR * 1.2, rR * 0.4, rf);
  if (sp.scaleCol && !dead) {
    const nn = Math.min(40, Math.floor(budget * 0.01));
    if (nn > 6) scales(C, sh.pts, (t) => rR * (1 - t * 0.7), nn, L * 0.012, L * 0.002, sp.scaleCol, fr.sw0 + 0.02, 0.2);
  }
  budget -= m.tris - start;
  const sp_ = Math.max(budget, 20),
    minPer = sp.ground ? clamp(sp_ / 34, 20, 70) : clamp(sp_ / 44, 24, 400);
  const pairs = Math.round(clamp(Math.floor(sp_ / ((sp.strap ? 4.5 : minPer) * 2)), 6, sp.pairs));
  const span = blade * (1 - sp.apex),
    list = [];
  let wsum = 0;
  const jit = r() * 50,
    rollF = sp.roll * r.range(0.7, 1.3);
  const fl = sp.flut * 0.5,
    irr = sp.irr,
    posU = (u) => u * (1.2 - 0.2 * u),
    gapSeed = r() * 50;
  for (let i = 0; i < pairs; i++)
    for (let sg = -1; sg <= 1; sg += 2) {
      const u = (i + (sg > 0 ? (sp.alt ?? 0.4) : 0)) / pairs,
        uu = posU(u),
        pitch = ((1.2 - 0.4 * u) / pairs) * span;
      if (fr.loss && noise(u * 6 + gapSeed, sg * 3) < fr.loss && u > 0.1) continue;
      const cl = noise(uu * 4 + jit, sg * 2.3 + 11) - 0.5,
        cl2 = noise(uu * 5 + jit, sg * 1.7 + 31);
      let k = frondProfile(sp, uu) * (1 + (noise(uu * 5 + jit, sg + 4) - 0.5) * 0.25 * irr + (r() - 0.5) * 0.06);
      if (!dead && u > 0.05 && r() < 0.03) k *= 0.65;
      const ang = mix(sp.ang0, sp.ang1, uu * uu * 0.6 + uu * 0.4) + (r() - 0.5) * 0.12 * irr + cl * 0.45 * irr;
      const ln = Math.max((W * k) / Math.max(0.7, Math.sin(ang)), pitch * 1.2);
      const wt = Math.pow(ln / W, 0.8);
      wsum += wt;
      list.push({ uu, sg, pitch, ang, ln, wt, cl, cl2 });
    }
  const end = m.tris + budget * 0.985;
  for (let i = 0; i < list.length; i++) {
    const e = list[i],
      per = Math.max(6, ((end - m.tris) * e.wt) / Math.max(wsum, 1e-9));
    wsum -= e.wt;
    const s = s0 + e.uu * span,
      comp = !sp.strap && (e.ln > W * 0.2 || per > 30);
    const H = sp.strap
      ? clamp(e.pitch * 0.4, e.ln / 24, e.ln / 15)
      : comp
        ? clamp(
            e.pitch * Math.sin(e.ang) * 0.5 * sp.over * (0.82 + 0.35 * e.cl2),
            e.ln / 12,
            e.ln / Math.max(sp.minAsp, (sp.ground ? 8.5 : 10) - per / 14),
          )
        : e.ln / 9;
    const tp = sp.strap
      ? strapTpl(clamp(Math.round((per - 1) / 2), 1, 6))
      : comp
        ? pinnaTpl(sp.div, e.ln / H, per * 1.06, (((i >> 1) + (e.sg > 0 ? 1 : 0)) % 4) + (e.cl2 < 0.36 ? 4 : 0))
        : lamina(0);
    const v = 0.92 + 0.16 * r(),
      g = noise(e.uu * 3 + jit, e.sg) - 0.5;
    let c = [col[0] * v * (1 + 0.05 * e.uu + g * 0.14), col[1] * v * (1 + 0.06 * e.uu), col[2] * v];
    let dmg = dmgF;
    if (!dead && dmgF)
      dmg = noise(e.uu * 4 + jit, 9 + e.sg) + e.uu * 0.35 > (fr.col ? 0.6 : 0.8) ? clamp(dmgF * 1.1, 0, 0.6) : 0;
    if (fr.bronze) c = mix3(c, fr.bronze, sp.bronzeK * (0.5 + 0.5 * e.uu));
    setEx(
      1,
      dmg,
      dead ? 1 : fr.age * 0.5,
      (frnd + 0.37 * ((i * 0.618) % 1)) % 1,
      sp.tr * mix(1.06, 0.94, fr.age) + (r() - 0.5) * 0.08,
    );
    const sw = swayAt(fr, s / L);
    lay(m, sh, tp, s, 0, e.sg, e.ang, sp.falc * (0.6 + 0.8 * r()), e.ln, H, {
      col: c,
      roll: rollF * (0.6 + 0.8 * r()) + (e.cl2 - 0.5) * 0.3 * irr,
      lift: (r() - 0.5) * 0.12 * irr + e.cl * 0.15 + (fr.liftAdd || 0),
      sag: fr.sag ? fr.sag * (0.5 + r()) : 0,
      h0: i % 4 < 2 ? 0 : 0.003 * L,
      hk: H * (fr.cupK ?? 1),
      sw,
      dsw: Math.max(0, Math.min(0.08, 1 - sw)),
      fl,
      ao: mix(fr.ao ?? 0.92, 1, e.uu * 0.8),
      tint: dead ? 0 : 0.03,
    });
  }
  const a0 = s0 + span * 0.97,
    ln = L - a0 + W * 0.05,
    H = ln / 7;
  setEx(1, dmgF, dead ? 1 : fr.age * 0.5, frnd, sp.tr);
  lay(m, sh, sp.strap ? strapTpl(2) : pinnaTpl(sp.div, 7, clamp(budget * 0.015, 8, 80)), a0, 0, 1, 0, 0, ln, H, {
    col,
    fl,
    sw: swayAt(fr, 0.95),
    dsw: 0.03,
  });
}

function crozier(C, p, az, L, R, parent, sw, col, scaleCol, nscales, budget) {
  const nc = budget > 400 ? 20 : budget > 150 ? 13 : 8,
    seg = budget > 400 ? 6 : budget > 150 ? 4 : 3,
    hx = Math.cos(az),
    hz = Math.sin(az);
  const Rc = Math.max(R * 2.6, L * 0.13),
    lean = 0.1 + C.rng() * 0.2,
    turns = budget > 150 ? 1.6 : 1.2,
    pts = [];
  const path = [];
  for (let i = 0; i < 4; i++) {
    const u = i / 4;
    path.push([L * lean * u * u * 0.6, L * u]);
  }
  const x0 = L * lean * 0.6,
    y0 = L;
  for (let i = 0; i <= nc; i++) {
    const u = i / nc,
      th = u * turns * TAU,
      rad = Rc * (1 - 0.72 * u);
    path.push([x0 - Rc + Math.cos(th) * rad, y0 + Math.sin(th) * rad]);
  }
  for (const [X, Y] of path) pts.push([p[0] + hx * X, p[1] + Y, p[2] + hz * X]);
  const n = pts.length - 1,
    ctr = [p[0] + hx * (x0 - Rc), p[1] + y0, p[2] + hz * (x0 - Rc)];
  C.B.node(parent, 'stem', pts.slice(0, 6), { r: [R, R * 0.5] });
  C.organ();
  const m = C.B.leaf,
    thick = ((Rc * 0.72) / turns) * 0.62;
  setEx(3, 0, 0.1, C.rng(), 0.35);
  ST.ao = 0.95;
  ST.fl = 0;
  const rf = (t) => mix(Math.max(R, thick), thick * 0.5, ss(0.1, 1, t));
  stalk(m, pts, R, R * 0.3, seg, {
    rf,
    cap: true,
    fn: (t) => {
      setCol(mix3(mix3(mul(scaleCol, 0.7), col, 0.5), col, ss(0.15, 0.7, t)));
      ST.sw = sw + t * 0.08;
    },
  });
  if (nscales > 0) scales(C, pts, rf, nscales, R * 1.7, R * 0.45, scaleCol, sw);
  if (budget > 300) {
    const tp = lamina(2),
      sd = [-hz, 0, hx];
    setEx(3, 0, 0.1, C.rng(), 0.5);
    const inward = [-hx, 0, -hz];
    for (let i = 0; i < 10; i++) {
      const t = 0.08 + i * 0.03,
        f = t * n,
        k = f | 0,
        c = mix3(pts[k], pts[k + 1], f - k),
        d = nrm(sub(pts[k + 1], pts[k])),
        inn = i < 5 ? inward : nrm(sub(ctr, c));
      for (const s of [-1, 1]) {
        const dd = nrm(add(add(scale(d, 1), scale(sd, s * 0.35)), scale(inn, 0.35))),
          nn = nrm(cross(dd, sd)),
          nn2 = dot(nn, inn) > 0 ? scale(nn, -1) : nn;
        placeTpl(
          m,
          tp,
          madd(madd(c, sd, s * rf(t) * 0.8), inn, rf(t) * 0.3),
          dd,
          nrm(cross(nn2, dd)),
          nn2,
          Math.max(R * 3, L * 0.14) * (1 - i * 0.06),
          R * 0.7,
          R,
          col,
          sw + t * 0.08,
          sw + t * 0.08,
          0,
        );
      }
    }
  }
}
function scales(C, pts, rf, count, L, w, col, sw, along = 1, up = 0.7) {
  const m = C.B.leaf,
    r = C.rng2,
    n = pts.length - 1;
  ST.sw = sw;
  ST.fl = 0;
  ST.ao = 0.95;
  const tufts = Math.ceil((count * 0.8) / 3);
  for (let i = 0; i < tufts; i++) {
    const t = r() ** 1.2 * along * 0.98,
      f = t * n,
      k = Math.min(n - 1, f | 0),
      c = mix3(pts[k], pts[k + 1], f - k),
      d = nrm(sub(pts[k + 1], pts[k]));
    const a = anyPerp(d),
      b = cross(d, a),
      th = r() * TAU,
      out = add(scale(a, Math.cos(th)), scale(b, Math.sin(th))),
      sd = cross(d, out);
    const rr = rf(t) * 0.85,
      base = madd(c, out, rr),
      ww = Math.min(w * 2.2, rr * 0.6 + w),
      kc = r.range(0.7, 1.25);
    setEx(1, 0.98, 1, r(), 0.3);
    setCol(col, kc * 0.8);
    const B3 = [0, 1, 2, 3].map((j) => {
      const q = madd(base, sd, ww * (j / 1.5 - 1) * (j === 1 || j === 2 ? 1.2 : 1)),
        q2 = madd(q, d, (j % 2) * w);
      return V(m, q2[0], q2[1], q2[2], out[0], out[1], out[2], 0.3 + 0.13 * j, 0.2);
    });
    for (let j = 0; j < 3; j++) {
      const l = L * r.range(0.6, 1.4),
        dir = nrm(add(add(scale(d, up), scale(out, r.range(0.25, 0.8))), scale(sd, (j - 1) * 0.5 + (r() - 0.5) * 0.4)));
      setCol(col, kc * 1.2);
      TO(m, B3[j], B3[j + 1], m3(m, madd(madd(base, sd, ww * (j - 1) * 0.6), dir, l), out));
    }
  }
}
const m3 = (m, p, n) => V(m, p[0], p[1], p[2], n[0], n[1], n[2], 0.5, 0.9);

const CYATHEA = {
  id: 'cyathea',
  w: 0.25,
  peak: 0.25,
  low: 0.65,
  full: 2.1,
  stipe: 0.32,
  pairs: 22,
  over: 1.15,
  irr: 1,
  ang0: 1.45,
  ang1: 0.8,
  falc: 0.45,
  roll: 0.25,
  minAsp: 8.5,
  apex: 0.05,
  vee: 0.15,
  droop: 0.8,
  wave: 0.5,
  grav: 0.18,
  twist: 0.4,
  rr: 0.009,
  fill: 0.4,
  col: [0.03, 0.068, 0.027],
  col2: [0.036, 0.072, 0.025],
  stipeCol: [0.045, 0.03, 0.018],
  rachCol: [0.065, 0.06, 0.028],
  tr: 0.72,
  flut: 0.7,
  div: { id: 'cya', n: 34, dens: 3.3, ang: 1.3, base: 0.75, tail: 0.7, hang: 0.6, fill: 0.9, asym: 0.1 },
  scaleCol: [0.12, 0.08, 0.045],
  N: [11, 14],
  trunk: 0.065,
  skirt: 5,
  bark: [0.085, 0.06, 0.042],
  scaly: 1,
  el: [1.45, 1.15],
  tip: [0.05, -0.75],
  rise: 0.68,
};
const DICKSONIA = {
  id: 'dicksonia',
  w: 0.2,
  peak: 0.4,
  low: 0.3,
  full: 1.9,
  stipe: 0.25,
  pairs: 26,
  over: 1.1,
  irr: 1,
  ang0: 1.4,
  ang1: 0.8,
  falc: 0.35,
  roll: 0.2,
  minAsp: 8,
  apex: 0.05,
  vee: 0.2,
  droop: 0.85,
  wave: 0.35,
  grav: 0.15,
  twist: 0.35,
  rr: 0.008,
  fill: 0.45,
  col: [0.025, 0.06, 0.026],
  col2: [0.031, 0.062, 0.022],
  stipeCol: [0.05, 0.03, 0.018],
  rachCol: [0.06, 0.058, 0.026],
  tr: 0.65,
  flut: 0.6,
  div: { id: 'dic', n: 30, dens: 3.3, ang: 1.1, base: 0.85, tail: 0.7, hang: 0.6, fill: 0.85 },
  scaleCol: [0.12, 0.065, 0.038],
  N: [12, 15],
  trunk: 0.085,
  skirt: 6,
  bark: [0.09, 0.06, 0.042],
  scaly: 0,
  el: [1.4, 1.0],
  tip: [-0.1, -0.95],
  rise: 0.56,
};
const tfPose = (sp, a) => ({
  el: mix(sp.el[0], sp.el[1], a),
  bend: mix(sp.el[0], sp.el[1], a) - mix(sp.tip[0], sp.tip[1], a),
  knee: sp.stipe,
});
function trunk(C, sp, top, R) {
  const B = C.B,
    r = C.rng2,
    m = B.bark,
    p = C.p,
    H = top[1] - p[1];
  const cap = Math.max(300, C.cap * 0.07);
  const bend = [r.range(-1, 1) * 0.05 * H, r.range(-1, 1) * 0.05 * H];
  const at = (t) => [
    mix(p[0], top[0], t * (0.6 + 0.4 * t)) + bend[0] * Math.sin(t * Math.PI),
    mix(p[1] - 0.12 * Math.min(1, H + 0.2), top[1], t),
    mix(p[2], top[2], t * (0.6 + 0.4 * t)) + bend[1] * Math.sin(t * Math.PI),
  ];
  const hm = (t) => t * H;
  const rad = (t) =>
    R *
    (1 +
      0.85 * Math.exp(-hm(t) / (0.28 + R)) * (0.6 + 0.4 * C.age) +
      0.28 * ss(H - 0.5, H, hm(t)) * (sp.scaly ? 0.6 : 1) +
      0.06 * Math.sin(hm(t) * 3 + 1));
  const nodePts = [0, 0.25, 0.5, 0.75, 1].map(at),
    nodeR = [0, 0.25, 0.5, 0.75, 1].map(rad);
  const sway = (t) => 0.08 * t * t * clamp(H / 2);
  const id = B.node(-1, 'stem', nodePts, { r: [nodeR[0], nodeR[4]] });
  B.host(
    nodePts.map((q) => q.slice()),
    nodeR.slice(),
    'trunk',
  );
  const segs = clamp(Math.round(8 + cap / 400), 8, 22),
    rings = clamp(Math.round((cap * 0.45) / (segs * 2)), 5, Math.round(14 + H * 30));
  const sd = (C.seed & 1023) + 11,
    mossA = r() * TAU,
    b = m.n,
    i0 = m.ni;
  const bump = (a, y) => {
    const cx = Math.cos(a),
      sz = Math.sin(a);
    const ph1 = Math.sin(a * 3 + (y / (R * 0.4)) * 1.9),
      ph2 = Math.sin(a * 5 - (y / (R * 0.4)) * 1.2),
      scar = 0.1 * ph1 * ph2 * ss(0.1 * H, 0.8 * H, y);
    return (
      1 +
      scar +
      0.4 * (noise(cx * 1.5 + 5 + sz * 0.5, y * 1.6 + sz * 1.5, sd) - 0.5) +
      0.28 * (noise(cx * 3.5 + 20 + y * 2, y * 6 + sz * 3.5, sd + 1) - 0.5)
    );
  };
  const mossAt = (a, y, t) =>
    clamp(
      (0.25 + 0.9 * C.moist) *
        (fbm(Math.cos(a) * 1.3 + y * 0.2, y * 1.8 + Math.sin(a) * 1.3, sd, 3) * 1.8 - 0.35) *
        (1.15 - t * 0.8) *
        (0.75 + 0.35 * Math.cos(a - mossA)) *
        (1 - 0.5 * C.care),
    );
  for (let i = 0; i <= rings + 2; i++) {
    const t = Math.min(1, i / rings),
      c = at(t),
      y = hm(t);
    let rr = rad(t),
      dy = 0;
    if (i === rings + 1) {
      rr *= 0.7;
      dy = R * 0.6;
    }
    if (i === rings + 2) {
      rr = R * 0.08;
      dy = R * 0.8;
    }
    ST.sw = sway(t);
    ST.fl = 0;
    for (let k = 0; k <= segs; k++) {
      const a = ((k % segs) / segs) * TAU,
        bk = bump(a, y),
        q = rr * bk,
        mo = t > 0.97 ? 0 : mossAt(a, y, t),
        sh = 0.8 + 0.4 * noise(a * 3, y * 4, sd + 5);
      const bc = mul(mix3(sp.bark, [0.085, 0.07, 0.055], 0.4 * (1 - t)), sh);
      setCol(mix3(bc, [0.055, 0.072, 0.022], mo * 0.55));
      ST.ao = clamp(0.85 + (bk - 0.85) * 0.5, 0.85, 1);
      ST.e0 = 2;
      ST.e1 = mo;
      ST.e2 = 0.15 + 0.35 * C.moist;
      ST.e3 = 0.37;
      V(
        m,
        c[0] + Math.cos(a) * q,
        c[1] + dy,
        c[2] + Math.sin(a) * q,
        Math.cos(a),
        0.1,
        Math.sin(a),
        (k / segs) * TAU * R,
        y + dy,
      );
      if (i && k) {
        const e = b + i * (segs + 1) + k,
          f = e - segs - 1;
        T(m, f - 1, e - 1, e);
        T(m, f - 1, e, f);
      }
    }
  }
  finishNormals(m, b, i0, 0.2);
  for (let i = 0; i <= rings + 2; i++) {
    const a0 = (b + i * (segs + 1)) * 20,
      a1 = a0 + segs * 20;
    for (let k = 3; k < 6; k++) m.d[a0 + k] = m.d[a1 + k] = (m.d[a0 + k] + m.d[a1 + k]) * 0.5 + (k === 4 ? 1e-4 : 0);
  }
  ST.ph = B.phase;
  const spent = () => (m.ni - i0) / 3;
  const nb = clamp(Math.floor((cap * 0.3) / 30), 8, 60),
    span = Math.min(H * 0.9, R * (sp.scaly ? 14 : 8));
  for (let i = 0; i < nb && spent() < cap * 0.85; i++) {
    const dep = (i / nb) * span,
      t = clamp(1 - dep / H),
      a = i * GOLD + (r() - 0.5) * 0.2,
      fresh = 1 - dep / span,
      l = R * r.range(3.5, 6) * (sp.scaly ? 1 : 0.6),
      w = R * r.range(0.16, 0.22),
      t0 = Math.max(0, t - l / H);
    const Q = (u, k) => {
      const tt = mix(t0, t, u),
        c = at(tt),
        q = rad(tt) * bump(a, hm(tt)) * k;
      return [c[0] + Math.cos(a) * q, c[1], c[2] + Math.sin(a) * q];
    };
    ST.sw = sway(t);
    setCol(mix3(sp.bark, [0.14, 0.085, 0.05], fresh), r.range(0.75, 1.2));
    ST.e0 = 2;
    ST.e1 = mossAt(a, hm(t), t) * 0.5;
    ST.e2 = 0.2;
    ST.e3 = r();
    ST.ao = 0.95;
    const kick = r.range(0.05, 0.25);
    stalk(m, [Q(0, 0.8), Q(0.45, 1.05), Q(0.85, 1.12), Q(1, 1.15 + kick)], w, w, 4, {
      bark: true,
      cap: true,
      rf: (u) => w * (0.8 + 0.4 * Math.sin(u * 3)),
    });
  }
  const locks = Math.min(700, Math.floor((cap - spent()) / 4)),
    u1 = clamp(R / 0.12, 0.6, 1.6);
  const surf = (tt, a, k) => {
    const c = at(tt),
      q = rad(tt) * bump(a, hm(tt)) * k;
    return [c[0] + Math.cos(a) * q, c[1], c[2] + Math.sin(a) * q];
  };
  for (let i = 0; i < locks; i++) {
    const t = 0.06 + Math.pow(r(), 1.25) * 0.9,
      a = r() * TAU,
      y = hm(t),
      mo = mossAt(a, y, t),
      c = at(t),
      ox = Math.cos(a),
      oz = Math.sin(a);
    ST.sw = sway(t);
    ST.e0 = 2;
    ST.e1 = mo;
    ST.e3 = r();
    ST.ao = 0.92;
    if (mo > 0.55 && r() < 0.5) {
      const s = r.range(0.025, 0.06) * u1,
        q0 = surf(t, a, 0.97);
      setCol([0.05, 0.066, 0.02], r.range(0.8, 1.2));
      ST.e1 = 1;
      ST.ao = 1;
      const cI = V(m, q0[0] + ox * s * 0.6, q0[1] + s * 0.2, q0[2] + oz * s * 0.6, ox, 0.4, oz, 0.05, y),
        rim = [];
      ST.ao = 0.88;
      for (let k = 0; k < 4; k++) {
        const th = (k / 4) * TAU + i,
          w = s * r.range(0.8, 1.4),
          dx = Math.cos(th),
          dy = Math.sin(th);
        rim.push(
          V(
            m,
            q0[0] - oz * dx * w - ox * s * 0.2,
            q0[1] + dy * w * 1.2,
            q0[2] + ox * dx * w - oz * s * 0.2,
            ox - oz * dx * 0.8,
            dy * 0.8 + 0.2,
            oz + ox * dx * 0.8,
            0.05 + dx * s,
            y + dy * s,
          ),
        );
      }
      for (let k = 0; k < 4; k++) TO(m, cI, rim[k], rim[(k + 1) % 4]);
      continue;
    }
    const l = Math.min(y + 0.04, r.range(0.08, 0.3) * u1),
      w = r.range(0.006, 0.016) * u1,
      sw_ = ((r() - 0.5) * 0.7) / Math.max(0.5, u1),
      lift = r.range(1.04, 1.13);
    setCol(sp.bark, r.range(0.7, 1.25));
    const A = surf(t, a, 0.94),
      tm = Math.max(0, t - (l * 0.45) / H),
      M_ = surf(tm, a + sw_ * 0.5, lift),
      E = surf(Math.max(0, t - l / H), a + sw_, r() < 0.3 ? lift * 1.03 : 0.96);
    if (t - l / H < 0) E[1] -= 0.06;
    const ma = a + sw_ * 0.5,
      mx = Math.cos(ma),
      mz = Math.sin(ma);
    const v0 = V(m, A[0] + oz * w, A[1], A[2] - ox * w, ox + oz * 0.7, 0, oz - ox * 0.7, 0, y),
      v1 = V(m, A[0] - oz * w, A[1], A[2] + ox * w, ox - oz * 0.7, 0, oz + ox * 0.7, w * 2, y);
    const v2 = V(m, M_[0], M_[1], M_[2], mx, 0.3, mz, w, y - l * 0.4),
      v3 = V(
        m,
        M_[0] - mx * w * 1.2 - mz * w * 0.9,
        M_[1],
        M_[2] - mz * w * 1.2 + mx * w * 0.9,
        mx - mz,
        0,
        mz + mx,
        w * 2,
        y - l * 0.5,
      );
    const v4 = V(m, E[0], E[1], E[2], mx, -0.2, mz, w, y - l);
    TO(m, v0, v1, v2);
    TO(m, v0, v2, v4);
    TO(m, v1, v3, v2);
    TO(m, v2, v3, v4);
  }
  return { id, at, rad, sway: sway(1) };
}
function treefern(B, S) {
  const C = ctx(B, S, 'treefern'),
    r = C.rng;
  const pickK = hash(C.seed, 91, 5);
  const sp = S.taxon ? (S.taxon === 'dicksonia' ? DICKSONIA : CYATHEA) : S.hero || pickK < 0.6 ? CYATHEA : DICKSONIA;
  const R = C.r,
    H = C.h;
  const tr0 =
    clamp(sp.trunk * (0.55 + (0.45 * R) / 1.8) * (0.75 + 0.35 * C.age) + 0.03, 0.05, 0.3) * clamp(H / 1.2, 0.5, 1);
  const f_ = hash(C.seed, 51, 9),
    form = S.hero ? mix(0.3, 0.7, f_) : f_,
    rise = Math.min(R * sp.rise * mix(1.06, 0.95, form), H * 0.7),
    laxF = mix(-0.1, 0.1, form),
    lopAz = hash(C.seed, 52, 9) * TAU,
    lop = S.hero ? 0.04 : 0.1 * hash(C.seed, 53, 9);
  C.plantCol = mix3(sp.col, sp.col2, hash(C.seed, 54, 9));
  let th = Math.max(0.08 * H, H - rise);
  let ox = C.off[0],
    oz = C.off[1];
  const omax = th * 0.45;
  const leanAmt = th * 0.12 * C.lh;
  ox += Math.cos(C.laz) * leanAmt + r.gauss() * 0.04 * th;
  oz += Math.sin(C.laz) * leanAmt + r.gauss() * 0.04 * th;
  const ol2 = Math.hypot(ox, oz);
  if (ol2 > omax) {
    ox *= omax / ol2;
    oz *= omax / ol2;
  }
  let top = [C.p[0] + ox, C.p[1] + th, C.p[2] + oz];
  for (let i = 0; i < 8 && C.free(top[0], top[1], top[2]) < Math.min(0.4, R * 0.25); i++) {
    const g = C.grad(...top);
    top = [
      clamp(top[0] + g[0] * 0.08 * th, C.p[0] - omax, C.p[0] + omax),
      top[1] + (g[1] < -0.5 ? -0.08 * th : 0),
      clamp(top[2] + g[2] * 0.08 * th, C.p[2] - omax, C.p[2] + omax),
    ];
  }
  th = top[1] - C.p[1];
  const TR = trunk(C, sp, top, tr0),
    sw = TR.sway,
    apexP = [top[0], top[1] + tr0 * 0.4, top[2]];
  let N = clamp(
    Math.round(mix(sp.N[0], sp.N[1], C.age) - 3 * C.stress + r.range(-1, 1)),
    7,
    Math.max(7, Math.floor(C.cap / 1500)),
  );
  const az0 = r() * TAU,
    Lf = R * 1.4;
  const sup = new Support(top, R * 1.3),
    fronds = [];
  const wild = C.care < 0.15,
    neglect = neglectOf(C);
  for (let i = N - 1; i >= 0; i--) {
    const a = i / (N - 1),
      roll_ = r();
    let az = az0 + i * GOLD + (r() - 0.5) * 0.35;
    const tow = Math.cos(az - C.laz) * C.lh,
      cross_ = a > 0.3 && roll_ > 0.88;
    const P0 = tfPose(sp, a);
    let el = Math.min(1.48, P0.el - laxF + r.gauss() * 0.07 + (C.I - 0.45) * 0.2),
      bend = P0.bend + r.gauss() * 0.15 + C.stress * 0.3 + laxF,
      curl_ = r.gauss() * 0.3;
    const Lk =
      mix(0.78, 1.0, ss(0, 0.4, a)) *
      r.range(0.88, 1.08) *
      (1 + 0.08 * tow) *
      (1 + lop * Math.cos(az - lopAz)) *
      (1 - 0.1 * C.stress);
    if (cross_) {
      const sg = r.sign();
      curl_ = sg * r.range(0.6, 0.9);
      az -= sg * 0.3;
    }
    const out = [Math.cos(az), 0, Math.sin(az)],
      rr_ = tr0 * mix(0.4, 0.85, a),
      p = [apexP[0] + out[0] * rr_, apexP[1] - tr0 * (0.3 + 2.2 * a), apexP[2] + out[2] * rr_];
    const dmg = a > 0.6 && r() < 0.1 + 0.5 * C.stress + 0.06 * (1 - C.care) ? r.range(0.2, 0.35) + 0.2 * C.stress : 0;
    const fr = planFrond(C, sp, {
      p,
      az,
      el,
      bend,
      knee: sp.stipe,
      curl: curl_,
      L: Lf * Lk,
      age: a * 0.95,
      dmg,
      n: 18,
      nx: 5,
      sw0: sw,
      sw1: 0.75,
      ao: mix(0.95, 0.88, a),
      liftFrom: 0.3,
      maxLift: 0.15,
      droopAdd: r.range(-0.15, 0.3) + laxF,
      rollJ: 0.18,
      wk: r.range(0.92, 1.08),
      loss: dmg ? 0.1 + 0.15 * C.stress : 0,
    });
    settle(C, fr, sup, R * 0.03);
    fr.weight = (1.1 - 0.3 * fr.age) * fr.k * fr.k;
    fronds.push(fr);
  }
  if (wild && fronds.length > 6 && r() < 0.5 + C.stress) {
    const f0 = fronds[0],
      fr = planFrond(C, sp, {
        p: f0.p,
        az: f0.az + 1.0,
        el: 0.6,
        bend: 2.0,
        L: Lf * 0.85,
        age: 1,
        dmg: 0.45,
        n: 12,
        sw0: sw,
        sw1: 0.6,
        ao: 0.88,
        droopAdd: 0.6,
        loss: 0.2,
        col: [0.056, 0.068, 0.026],
      });
    fr.own = true;
    settle(C, fr, null, 0);
    fr.weight = 0.6;
    fronds.unshift(fr);
  }
  const avail = left(C),
    fur = avail * 0.06;
  B.bind(TR.id);
  C.organ();
  scales(
    C,
    [[top[0], top[1] - tr0 * 0.6, top[2]], apexP, [top[0], top[1] + tr0 * 0.85, top[2]]],
    (t) => tr0 * (1.1 - 0.6 * t),
    Math.floor(fur * 0.2),
    tr0 * (sp.scaly ? 0.7 : 0.45),
    tr0 * (sp.scaly ? 0.1 : 0.04),
    mul(sp.scaleCol, 0.8),
    sw,
  );
  const nc = clamp(Math.round(2 - 2 * C.stress + r()), 1, 3);
  for (let i = 0; i < nc; i++) {
    const az = az0 - (i + 1) * GOLD,
      o = [Math.cos(az), 0, Math.sin(az)];
    crozier(
      C,
      madd(apexP, o, tr0 * 0.3),
      az,
      R * r.range(0.16, 0.28) * (i ? 0.8 : 1.05),
      clamp(tr0 * 0.14, 0.008, 0.035),
      TR.id,
      sw,
      [0.06, 0.095, 0.034],
      sp.scaleCol,
      Math.floor((fur * 0.2) / nc),
      avail * (C.q > 0.5 ? 0.012 : 0.004),
    );
  }
  const nDead = wild ? 16 : Math.round(sp.skirt * (0.4 + 1.6 * neglect));
  const DSP = { ...sp, w: sp.w * 0.55, stipe: 0.25, pairs: 14, irr: 1.4, twist: 1 };
  for (let i = 0; i < nDead; i++) {
    const az = az0 + (N + i) * GOLD + r.gauss() * 0.3,
      dl = Math.min(Lf * (wild ? r.range(0.5, 0.9) : r.range(0.2, 0.35)), th * 0.6),
      p = madd(madd(top, [Math.cos(az), 0, Math.sin(az)], tr0), UP, -tr0 * (1 + 2 * r()));
    const fr = planFrond(C, DSP, {
      p,
      az,
      el: r.range(-0.6, 0.1),
      bend: 1.6,
      pow: 0.6,
      L: Math.max(dl, 0.2),
      age: 1,
      n: 8,
      nx: 3,
      dead: true,
      dk: r.range(0.7, 1.1),
      sw0: sw,
      sw1: 0.15,
      loss: 0.45,
      cupK: 2,
      sag: 0.2,
      curl: r.gauss() * 0.8,
      rollJ: 0.5,
    });
    fr.sh.warp((G, c, e, t) => {
      if (t < 0.1) return;
      const cc = TR.at(clamp((G[c + 1] - C.p[1]) / th)),
        dx = G[c] - cc[0],
        dz = G[c + 2] - cc[2],
        d = Math.hypot(dx, dz) || 1e-3,
        mn = TR.rad(clamp((G[c + 1] - C.p[1]) / th)) * 1.5;
      if (d < mn) {
        G[c] = cc[0] + (dx / d) * mn;
        G[c + 2] = cc[2] + (dz / d) * mn;
      }
    });
    settle(C, fr, null, 0);
    if (i < 8) frondNode(C, fr, TR.id);
    if (i % (wild ? 2 : 4) === 1) emitFrond(C, fr, clamp(avail * 0.015, 300, 900));
    else {
      setEx(3, 0.98, 0.4, r(), 0.2);
      setCol(deadCol(C, fr.dk));
      ST.fl = 0.1;
      stalk(B.leaf, fr.sh.pts, Lf * 0.004, Lf * 0.001, 3, {
        fn: (t) => {
          ST.sw = swayAt(fr, t);
        },
      });
    }
  }
  drawFronds(
    C,
    fronds,
    TR.id,
    bank(sp, TF_ROWS, emitFrond, { n: 18, nx: 5, sw0: 0.08, sw1: 0.75, wk: 1 }, 0.5),
    emitFrond,
    (fr, i, q) => {
      if (i % 4 === 1) B.anchor('perch', q, fr.sh.F[10].N, 0.06, swayAt(fr, 0.5));
    },
  );
}
const TF_ROWS = [
  [1300, 0.2],
  [1500, 0.55],
  [1350, 0.9],
  [2000, 0.25],
  [2300, 0.6, { curl: 0.6 }],
  [1900, 0.9, { dmg: 0.3, loss: 0.1 }],
  [3300, 0.4],
  [3200, 0.8],
  [5500, 0.3],
  [5500, 0.75],
  [11000, 0.2],
  [12500, 0.55],
  [11000, 0.88],
];

const hueOf = (i) => [-0.8, 0.9, 0.1, 1.4, -1.3, 0.5][i % 6],
  PROTOS = new Map();
const xfp = (M, p) => [
  M[0] * p[0] + M[1] * p[1] + M[2] * p[2] + M[3],
  M[4] * p[0] + M[5] * p[1] + M[6] * p[2] + M[7],
  M[8] * p[0] + M[9] * p[1] + M[10] * p[2] + M[11],
];
const xfd = (M, p) =>
  nrm([
    M[0] * p[0] + M[1] * p[1] + M[2] * p[2],
    M[4] * p[0] + M[5] * p[1] + M[6] * p[2],
    M[8] * p[0] + M[9] * p[1] + M[10] * p[2],
  ]);
function pose(pts) {
  const n = pts.length - 1,
    o = pts[0],
    A = sub(pts[Math.round(n * 0.5)], o),
    Z = sub(pts[n], o),
    d = add(A, scale(Z, 0.6));
  const e0 = sub(pts[Math.round(n * 0.25)], o),
    e1 = sub(pts[n], pts[Math.round(n * 0.7)]),
    el = (v) => Math.asin(clamp(v[1] / (len(v) || 1), -1, 1));
  return { az: Math.atan2(d[2], d[0]), el: el(d), sag: el(e0) - el(e1), chord: len(d) };
}
function proto(key, sp, i, bud, a, emit, o, stiffness) {
  let P = PROTOS.get(key);
  if (P) return P;
  const mesh = new Mesh(bud),
    saved = { ...ST },
    seed = 811 + i * 37 + sp.id.charCodeAt(1) * 13,
    rng = makeRng(seed),
    hv = hueOf(i);
  const C = {
    B: {
      leaf: mesh,
      node() {
        return 0;
      },
    },
    p: [0, 0, 0],
    h: 1,
    r: 1,
    q: 0.6,
    cap: bud,
    rng,
    rng2: makeRng(seed + 1),
    seed,
    L: UP,
    lh: 0,
    laz: 0,
    I: 0.6,
    age: 0.6,
    stress: 0.3,
    care: 0.4,
    off: [0, 0],
    mounted: true,
    open: true,
    hue: [0.98 + 0.1 * hv, 0.95 + (0.07 * (((i * 3) % 4) - 1.5)) / 1.5, 1.08 - 0.15 * hv],
    plantCol: mix3(sp.col || ADI_COL, sp.col2 || sp.col || ADI_COL, (i * 0.618) % 1),
    organ: () => {
      ST.st = stiffness;
    },
  };
  ST.ph = 0;
  ST.st = stiffness;
  const fr = planFrond(C, sp, {
    p: [0, 0, 0],
    az: 0,
    L: 1,
    age: a,
    n: 12,
    nx: 4,
    sw0: 0,
    sw1: 0.6,
    ao: mix(0.95, 0.87, a),
    rollJ: 0.12,
    curl: (i % 2 ? -1 : 1) * (0.2 + 0.35 * rng()),
    wk: 0.95,
    ...o,
  });
  fr.sh.bake();
  emit(C, fr, bud);
  Object.assign(ST, saved);
  const probes = [],
    pts = fr.sh.pts,
    n = pts.length - 1,
    wid = (t) => (t <= sp.stipe ? 0.01 : fr.W * frondProfile(sp, (t - sp.stipe) / (1 - sp.stipe)));
  for (const t of [0.4, 0.6, 0.8, 0.97]) {
    probes.push(pts[Math.round(t * n)]);
    if (t < 0.9 && t > sp.stipe)
      for (const sg of [-0.8, 0.8]) {
        fr.sh.at(t, sg * wid(t), O6);
        probes.push([O6[0], O6[1], O6[2]]);
      }
  }
  P = { key: 'fernlace-' + key, mesh, tris: mesh.tris, probes, fr, ps: pose(pts) };
  PROTOS.set(key, P);
  return P;
}
function bank(sp, rows, emit, o, stf) {
  return (sp.bank ||= rows.map(([bud, a, x = {}], i) => {
    const opt = {
      ...(sp.tip ? tfPose(sp, a) : { el: mix(sp.el[0], sp.el[1], a), bend: mix(sp.bend[0], sp.bend[1], a) }),
      ...o,
      ...x,
    };
    return {
      bud,
      a,
      sag: opt.bend * 0.85,
      dmg: !!opt.dmg,
      hv: hueOf(i),
      get: () => proto(sp.id + i, sp, i, bud, a, emit, opt, stf),
    };
  }));
}
function instX(p, az, pitch, roll, sx, sy, sz) {
  const ca = Math.cos(az),
    sa = Math.sin(az),
    cp = Math.cos(pitch),
    sp_ = Math.sin(pitch),
    cr = Math.cos(roll),
    sr = Math.sin(roll);
  const X = [ca * cp, sp_, sa * cp],
    Y0 = [-ca * sp_, cp, -sa * sp_],
    Z0 = [-sa, 0, ca];
  const Y = add(scale(Y0, cr), scale(Z0, sr)),
    Z = add(scale(Z0, cr), scale(Y0, -sr));
  return [
    X[0] * sx,
    Y[0] * sy,
    Z[0] * sz,
    p[0],
    X[1] * sx,
    Y[1] * sy,
    Z[1] * sz,
    p[1],
    X[2] * sx,
    Y[2] * sy,
    Z[2] * sz,
    p[2],
  ];
}
function fits(C, P, M, tol) {
  for (const q of P.probes) {
    const w = xfp(M, q);
    if (!C.mounted && w[1] < C.floor(w[0], w[2]) - tol) return 1;
    if (!C.open && C.free(w[0], w[1], w[2]) < -tol) return 2;
  }
  return 0;
}
function fitProto(C, P, fr, ps) {
  const r = C.rng2,
    p = fr.sh.pts[0],
    L = clamp(ps.chord / P.ps.chord, fr.L * 0.8, fr.L * 1.15),
    az = ps.az - P.ps.az;
  const pitch = clamp(ps.el - P.ps.el, -0.45, 0.5),
    wk = clamp(fr.W / fr.L / (P.fr.W / P.fr.L), 0.8, 1.25),
    roll = clamp(r.gauss() * 0.18, -0.35, 0.35),
    tol = L * 0.04;
  for (const [k, lift, w] of [
    [1, 0, 1],
    [0.95, 0.12, 0.9],
    [0.82, 0.2, 0.8],
  ]) {
    const s = L * k,
      M = instX(p, az, pitch + lift, roll * w, s, s, s * wk * w);
    if (!fits(C, P, M, tol)) return { M, s, w: s * wk * w };
  }
  return null;
}
function drawFronds(C, fronds, parent, bk, emit, after) {
  let wsum = fronds.reduce((s, f) => s + f.weight, 0);
  const r = C.rng2,
    hv = (C.hue[0] - 0.94) / 0.15 + (C.stress - 0.3) * 1.5 + (C.I - 0.6),
    used = [];
  const shared = !C.B.site && left(C) / fronds.length > bk[0].bud * 0.75;
  fronds.forEach((fr, j) => {
    const budget = (left(C) * fr.weight) / wsum;
    wsum -= fr.weight;
    if (budget < 40) return;
    if (shared && !fr.dead && !fr.own) {
      const ps = pose(fr.sh.pts);
      let best = -1,
        bs = 1e9;
      bk.forEach((b, i) => {
        const e = Math.log(b.bud / budget);
        if ((e > (wsum > 1e-6 ? 0.55 : 0.3) && b.bud > budget + C.cap * 0.1) || e < -0.85) return;
        const sc =
          Math.abs(e) * 2.2 +
          Math.abs(b.sag - ps.sag) * 0.9 +
          Math.abs(b.a - fr.age) * 0.4 +
          (used[i] || 0) * 0.2 +
          Math.abs(b.hv - hv) * 0.25 +
          (b.dmg !== !!fr.dmg ? 0.5 : 0) +
          r() * 0.3;
        if (sc < bs) {
          bs = sc;
          best = i;
        }
      });
      if (best >= 0) {
        const P = bk[best].get(),
          F = fitProto(C, P, fr, ps);
        if (F) {
          used[best] = (used[best] || 0) + 1;
          const mid = frondNode(C, P.fr, parent, F.M, F.s, P.fr.W * F.w);
          C.B.inst(P.key, (m) => m.add(P.mesh), F.M, { tint: r() });
          after?.(fr, j, mid);
          return;
        }
      }
    }
    const mid = frondNode(C, fr, parent);
    emit(C, fr, budget);
    after?.(fr, j, mid);
  });
}

function caudex(C, top, R) {
  const B = C.B,
    m = B.bark,
    p = C.p,
    base = [p[0], p[1] - Math.min(0.05, C.h * 0.15), p[2]];
  const id = B.node(-1, 'stem', [base, top], { r: [R, R * 0.7] });
  ST.sw = 0;
  ST.fl = 0;
  setCol([0.095, 0.068, 0.05]);
  ST.ao = 0.88;
  ST.e0 = 2;
  ST.e1 = 0.5 * C.moist;
  ST.e2 = 0.3;
  ST.e3 = C.rng();
  const n = C.cap > 2500 ? 7 : 5;
  stalk(m, [base, mix3(base, top, 0.6), top], R, R, n, {
    bark: true,
    rf: (t) => R * [1.1, 1.0, 0.45][Math.round(t * 2)],
    cap: true,
  });
  return id;
}
const FINE = (id, o) => ({ id, n: 22, dens: 3, ang: 1.25, base: 0.85, tail: 0.75, hang: 0.35, fill: 1.05, ...o });
const HABITS = [
  {
    id: 'athyrium',
    w: 0.23,
    peak: 0.45,
    low: 0.25,
    full: 1.4,
    stipe: 0.16,
    pairs: 14,
    over: 1.4,
    ang0: 1.35,
    ang1: 0.9,
    falc: 0.3,
    vee: 0.25,
    droop: 0.65,
    wave: 0.4,
    grav: 0.25,
    twist: 0.45,
    col: [0.027, 0.066, 0.03],
    col2: [0.034, 0.07, 0.026],
    stipeCol: [0.06, 0.05, 0.03],
    tr: 0.62,
    flut: 0.9,
    div: FINE('ath', {}),
    N: 10,
    el: [1.4, 1.0],
    bend: [0.75, 1.6],
    lk: 1.1,
    trunk: 0.04,
  },
  {
    id: 'dryopteris',
    w: 0.32,
    peak: 0.15,
    low: 0.85,
    full: 1.2,
    stipe: 0.3,
    pairs: 12,
    over: 1.45,
    ang0: 1.25,
    ang1: 0.85,
    falc: 0.3,
    vee: 0.15,
    droop: 0.55,
    wave: 0.4,
    grav: 0.2,
    twist: 0.4,
    col: [0.022, 0.052, 0.025],
    col2: [0.028, 0.058, 0.02],
    stipeCol: [0.07, 0.045, 0.03],
    tr: 0.5,
    flut: 0.5,
    div: FINE('dry', { ang: 1.05, asym: 0.45, tail: 0.9 }),
    N: 9,
    el: [1.4, 1.1],
    bend: [0.9, 1.7],
    pow: 1.6,
    lk: 1.15,
    trunk: 0.03,
    bronze: [0.085, 0.045, 0.026],
    bronzeK: 0.5,
    spread: 0.05,
  },
  {
    id: 'davallia',
    w: 0.36,
    peak: 0.08,
    low: 0.95,
    full: 1.1,
    stipe: 0.26,
    pairs: 11,
    over: 1.35,
    ang0: 1.1,
    ang1: 0.75,
    falc: 0.25,
    alt: 0.5,
    vee: 0.15,
    droop: 0.6,
    wave: 0.45,
    grav: 0.25,
    twist: 0.5,
    col: [0.027, 0.064, 0.033],
    col2: [0.03, 0.068, 0.027],
    stipeCol: [0.07, 0.06, 0.038],
    tr: 0.62,
    flut: 0.9,
    rr: 0.005,
    div: FINE('dav', { ang: 0.95, asym: 0.3, tail: 0.95 }),
    N: 9,
    el: [1.4, 1.15],
    bend: [0.9, 1.6],
    pow: 1.5,
    lk: 1.1,
    trunk: 0.02,
    spread: 0.12,
  },
  {
    id: 'nephrolepis',
    strap: 1,
    per: 0.7,
    w: 0.15,
    peak: 0.45,
    low: 0.35,
    full: 1.8,
    stipe: 0.12,
    pairs: 26,
    ang0: 1.4,
    ang1: 1.0,
    falc: 0.3,
    vee: 0.35,
    droop: 0.65,
    wave: 0.5,
    grav: 0.3,
    twist: 0.6,
    col: [0.025, 0.058, 0.02],
    col2: [0.033, 0.066, 0.022],
    stipeCol: [0.09, 0.06, 0.035],
    tr: 0.58,
    flut: 0.7,
    N: 14,
    el: [1.4, 1.1],
    bend: [0.8, 1.8],
    pow: 1.7,
    lk: 1.08,
    trunk: 0.06,
  },
  {
    id: 'thelypteris',
    w: 0.27,
    peak: 0.3,
    low: 0.55,
    full: 1.6,
    stipe: 0.2,
    pairs: 14,
    over: 1.5,
    ang0: 1.45,
    ang1: 1.0,
    falc: 0.35,
    alt: 0.3,
    vee: 0.3,
    droop: 0.55,
    wave: 0.4,
    grav: 0.2,
    twist: 0.4,
    col: [0.039, 0.072, 0.024],
    col2: [0.035, 0.07, 0.027],
    stipeCol: [0.06, 0.06, 0.03],
    tr: 0.65,
    flut: 0.8,
    div: FINE('the', { ang: 1.3, tail: 0.75 }),
    N: 10,
    el: [1.45, 1.2],
    bend: [0.8, 1.55],
    lk: 1.12,
    trunk: 0.03,
    spread: 0.12,
  },
];
for (const h of HABITS)
  Object.assign(h, {
    irr: 0.7,
    roll: 0.2,
    minAsp: 7,
    apex: 0.05,
    ground: 1,
    over: 1.15,
    pairs: h.pairs + (h.strap ? 4 : 2),
  });
const GF_ROWS = [
  [240, 0.4],
  [300, 0.8],
  [390, 0.25],
  [470, 0.6],
  [420, 0.9, { dmg: 0.3, loss: 0.12 }],
  [680, 0.35],
  [740, 0.8],
  [1100, 0.3],
  [1150, 0.75],
];
const pullOf = (C, k = 1) => {
  const lim = C.r * 0.8,
    l = Math.hypot(...C.off),
    s = l > lim ? lim / l : 1;
  return [C.off[0] * s * k + C.L[0] * C.r * 0.15 * k, C.off[1] * s * k + C.L[2] * C.r * 0.15 * k];
};
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const neglectOf = (C) => clamp(1 - C.care * 1.15 + C.stress * 0.5);
function groundFern(B, S) {
  const C = ctx(B, S, 'fern'),
    r = C.rng;
  const sp =
    HABITS.find((h) => h.id === S.taxon || (h.strap && (S.taxon === 'osmundastrum' || S.taxon === 'blechnum'))) ||
    HABITS[
      Number.isInteger(S.seed) && Math.abs(S.seed) < 1000
        ? ((S.seed % 5) + 5) % 5
        : Math.floor(hash(C.seed, 7, 13) * HABITS.length)
    ];
  C.plantCol = mix3(sp.col, sp.col2, r());
  const form = Number.isInteger(S.seed) && Math.abs(S.seed) < 1000 ? (((S.seed * 0.618 + 0.3) % 1) + 1) % 1 : r(),
    up = mix(0.1, -0.18, form),
    bendK = mix(0.82, 1.18, form) * r.range(0.92, 1.08),
    lop = r(),
    lopAz = r() * TAU,
    wk = r.range(0.9, 1.15),
    lax = r.range(-0.15, 0.3);
  const fan = lop > 0.6 ? lop - 0.5 : 0.12;
  const size = Math.sqrt((C.h * C.r) / 0.9),
    th = size * sp.trunk * (0.4 + 0.8 * C.age),
    cr = size * 0.045;
  const top = [C.p[0], C.p[1] + th + cr * 0.2, C.p[2]],
    root = caudex(C, top, cr);
  const perF = 500 * mix(0.8, 1.15, ss(1200, 4500, C.cap)) * (sp.per ?? 1),
    Nmax = Math.round(sp.N * mix(0.8, 1.15, C.age) * (1 - 0.3 * C.stress));
  const N = clamp(Math.min(Nmax, Math.round(C.cap / perF)), C.cap < 1300 ? 3 : 4, 15);
  const Lf = (C.h * 0.45 + (C.r / 0.9) * 0.55) * sp.lk * 1.02,
    az0 = r() * TAU,
    neg = neglectOf(C),
    narrow = clamp(C.r / C.h / 0.9, 0.5, 1.5);
  const fill = clamp(1.2 - (0.15 * N) / sp.N, 1.05, 1.15) * wk;
  const sup = new Support([C.p[0] + C.off[0] * 0.5, C.p[1], C.p[2] + C.off[1] * 0.5], C.r * 1.3, 20),
    fronds = [];
  if (C.cap > 2500 && C.care < 0.2 && r() < 0.6) {
    const fr = planFrond(C, sp.deadSp || (sp.deadSp = { ...sp, over: 1.0, flut: 0.2, twist: 0.9 }), {
      p: [C.p[0], C.p[1] + th * 0.5, C.p[2]],
      az: az0 + 1,
      el: 0.25,
      bend: 0.8,
      L: Lf * 0.7,
      wk: 0.75,
      age: 1,
      n: 8,
      nx: 3,
      dead: true,
      sw0: 0,
      sw1: 0.1,
      loss: 0.25,
      cupK: 2,
      liftAdd: 0.02,
      maxLift: 0.1,
      dk: 0.85,
    });
    settle(C, fr, sup, 0.01);
    fr.weight = 0.4;
    fronds.push(fr);
  }
  const sway = r.range(0.1, 0.4);
  let st_ = Math.max(2, Math.round(N * 0.38));
  while (gcd(st_, N) !== 1) st_++;
  const ORD = { 4: [0, 2, 1, 3], 6: [0, 3, 1, 4, 2, 5] }[N];
  for (let i = N - 1; i >= 0; i--) {
    const a = i / (N - 1),
      rad_ = (sp.spread || 0.03) * size * (0.5 + a) * r.range(0.6, 1.2);
    let az = az0 + ((ORD ? ORD[i] : (i * st_) % N) / N) * TAU + ((r() - 0.5) * (N < 7 ? 1.8 : 3)) / N,
      aa = N < 8 ? mix(0.25, 0.9, a) : a;
    az += Math.sin(lopAz - az) * fan * (N < 7 ? 0.5 : 0.8);
    const tow = Math.cos(az - C.laz) * C.lh,
      side = Math.cos(az - lopAz) * (0.4 + fan);
    const L =
      Lf *
      mix(0.85, 1.05, ss(0, 0.35, aa)) *
      r.range(0.78, 1.08) *
      (1 + 0.1 * tow + 0.12 * side) *
      (1 - 0.12 * C.stress);
    const el =
      Math.min(1.55, mix(sp.el[0], sp.el[1], aa) + 0.08) +
      up +
      r.gauss() * 0.1 +
      (C.I - 0.45) * 0.25 +
      (1 - narrow) * 0.5 -
      side * 0.1;
    const bend =
      mix(sp.bend[0], sp.bend[1], aa) * 0.92 * bendK * (0.8 + 0.4 * r()) + C.stress * 0.3 + (narrow - 1) * 0.6;
    const dmg = a > 0.5 && r() < 0.08 + 0.5 * C.stress + 0.1 * neg ? r.range(0.2, 0.45) : 0;
    const fr = planFrond(C, sp, {
      p: [
        C.p[0] + Math.cos(az) * rad_,
        (sp.spread || 0) > 0.08 ? C.p[1] - 0.02 : top[1] - cr * 0.6 * a,
        C.p[2] + Math.sin(az) * rad_,
      ],
      az,
      el,
      bend,
      pow: (sp.pow ?? 1.3) * r.range(0.85, 1.2),
      L,
      wk: fill * r.range(0.9, 1.1),
      age: a,
      dmg,
      n: 12,
      nx: 4,
      sw0: 0,
      sw1: clamp(0.3 + size * 0.5, 0.3, 0.8),
      ao: mix(0.95, 0.86, a),
      loss: dmg ? 0.15 : 0,
      pull: pullOf(C),
      bronze: sp.bronze && a < 0.1 && r() < 0.5 ? sp.bronze : null,
      liftFrom: 0.3,
      maxLift: 0.18,
      droopAdd: lax,
      curl: clamp(r.gauss(), -1.5, 1.5) * (sway + (N < 7 ? 0.05 : 0.2)),
      rollJ: 0.25,
    });
    settle(C, fr, sup, size * 0.03);
    fr.weight = (1.2 - 0.45 * a) * fr.k;
    fronds.push(fr);
  }
  if (C.cap > 3000 && C.stress < 0.6)
    crozier(
      C,
      top,
      az0 - GOLD,
      size * r.range(0.25, 0.45),
      size * 0.014,
      root,
      0,
      [0.05, 0.085, 0.03],
      [0.1, 0.075, 0.04],
      20,
      C.cap * 0.04,
    );
  drawFronds(C, fronds, root, bank(sp, GF_ROWS, emitFrond, { wk: 1.05 }, 0.3), emitFrond);
}

const ADIANTUM = {
  id: 'ad',
  el: [1.45, 1.1],
  bend: [0.9, 1.8],
  w: 0.27,
  peak: 0.12,
  low: 0.9,
  full: 1.2,
  stipe: 0.4,
  vee: 0.12,
  droop: 0.45,
  wave: 0.35,
  grav: 0.22,
  twist: 0.35,
  fill: 0.55,
};
const ADI_COL = [0.03, 0.064, 0.027],
  WIREC = [0.028, 0.02, 0.022];
const AD_ROWS = [
  [180, 0.5],
  [280, 0.3],
  [300, 0.8, { dmg: 0.35 }],
  [420, 0.05],
  [480, 0.5],
  [450, 0.85],
  [750, 0.4],
  [1150, 0.6],
];
function maiden(B, S) {
  const C = ctx(B, S, 'maiden'),
    r = C.rng,
    sp = ADIANTUM;
  const size = Math.sqrt((C.h * C.r) / 0.9);
  const root = caudex(C, [C.p[0], C.p[1] + size * 0.04, C.p[2]], size * 0.07);
  let N = clamp(Math.round(mix(6, 8, C.age) * (1 - 0.3 * C.stress) * mix(0.8, 1.1, ss(600, 5000, C.cap))), 5, 12);
  const mf = hash(C.seed, 61, 4) - 0.5;
  const az0 = r() * TAU,
    sup = new Support(C.p, C.r * 1.3, 16),
    fronds = [],
    neg = neglectOf(C),
    narrow = clamp(C.r / C.h / 0.9, 0.5, 1.5);
  const nDead = C.care < 0.2 ? Math.min(2, Math.floor(neg * 2 * r.range(0.4, 1.2))) : 0;
  for (let i = 0; i < nDead; i++) {
    const fr = planFrond(
      C,
      { ...sp, w: 0.22 },
      {
        p: [C.p[0], C.p[1] - 0.01, C.p[2]],
        az: r() * TAU,
        el: 0.5,
        bend: 1.6,
        L: size * 0.9,
        age: 1,
        n: 8,
        nx: 3,
        dead: true,
        sw0: 0,
        sw1: 0.2,
        pow: 1.2,
        size,
      },
    );
    settle(C, fr, sup, 0.01);
    fr.weight = 0.2;
    fronds.push(fr);
  }
  for (let i = N - 1; i >= 0; i--) {
    const a = i / (N - 1),
      az = az0 + i * GOLD + r.gauss() * 0.3;
    const fr = planFrond(C, sp, {
      p: [C.p[0] + Math.cos(az) * size * 0.06, C.p[1] - 0.02, C.p[2] + Math.sin(az) * size * 0.06],
      az,
      el: mix(1.45, 1.1, a) - mf * 0.15 + r.gauss() * 0.08 + (1 - narrow) * 0.5 + (C.I - 0.4) * 0.2,
      bend: mix(0.85, 1.7, a) * (1 + mf * 0.3) * r.range(0.85, 1.15) + C.stress * 0.4,
      pow: 1.8,
      L: size * 1.25 * mix(1.1, 0.85, a) * r.range(0.8, 1.1),
      age: a,
      n: 10,
      nx: 4,
      sw0: 0,
      sw1: 0.6,
      pull: pullOf(C),
      liftFrom: 0.35,
      maxLift: 0.25,
      size,
      dmg: a > 0.6 && r() < 0.1 + 0.6 * C.stress ? 0.35 : 0,
      rollJ: 0.25,
    });
    settle(C, fr, sup, size * 0.06);
    fr.weight = fr.k * (1.1 - 0.3 * a);
    fronds.push(fr);
  }
  drawFronds(C, fronds, root, bank(sp, AD_ROWS, emitAdiantum, { pow: 1.8, n: 10, size: 0.8 }, 0.15), emitAdiantum);
}
function emitAdiantum(C, fr, bud) {
  const m = C.B.leaf,
    r = C.rng2,
    { sh, L, W, sp, size } = fr,
    s0 = sp.stipe * L,
    bl = L - s0,
    st0 = m.tris;
  C.organ();
  let col = fr.dead ? deadCol(C, 1.0) : leafCol(C, ADI_COL, fr.age);
  if (!fr.dead && fr.age < 0.1) col = mix3(col, [0.07, 0.068, 0.04], 0.3);
  setEx(3, fr.dead ? 0.98 : 0, 0.4, r(), 0.3);
  ST.ao = 1;
  ST.fl = 0;
  setCol(WIREC);
  const step = bud > 350 ? 1 : 2,
    P = [],
    Sx = [],
    Nx = [],
    wr = Math.max(0.001, size * 0.0035),
    nseg = sh.pts.length - 1;
  for (let i = 0; i <= nseg; i += step) {
    P.push(sh.pts[i]);
    Sx.push(sh.F[i + 1].S);
    Nx.push(sh.F[i + 1].N);
  }
  if (nseg % step) {
    P.push(sh.pts[nseg]);
    Sx.push(sh.F[nseg + 1].S);
    Nx.push(sh.F[nseg + 1].N);
  }
  const f1 = (_, i) => {
    ST.sw = swayAt(fr, Math.min(1, (i * step) / nseg));
  };
  if (bud > 400) stalk(m, P, wr, wr * 0.3, 3, { fn: f1 });
  else ribbon(m, P, Sx, Nx, wr * 1.2, wr * 0.5, f1);
  const rem = bud - (m.tris - st0),
    lvl = fr.dead ? 0 : rem > 3000 ? 3 : rem > 1500 ? 2 : rem > 260 ? 1 : 0,
    tp = fanTpl(lvl),
    want = Math.max(6, (rem * 0.94) / tp.nt);
  const frnd = r(),
    WR = [],
    LIST = [],
    bl2 = bl;
  const layout = (u0) => {
    WR.length = 0;
    LIST.length = 0;
    const pitch = u0 * 0.62,
      np = clamp(Math.round(bl2 / (u0 * 1.2)), 4, 14);
    for (let i = 0; i < np; i++) {
      const u = i / np,
        sg = i % 2 ? 1 : -1,
        s = s0 + u * bl2 * 0.9,
        ln = W * frondProfile(sp, u),
        ang = mix(1.1, 0.75, u),
        ca = Math.cos(ang),
        sa = Math.sin(ang);
      WR.push(s, 0, s + ca * ln * 0.92, sg * sa * ln * 0.92, 1);
      const cnt = Math.max(1, Math.round(ln / pitch));
      if (i > 0) LIST.push(s - 0.02 * bl2, 0, -sg, 0.9, 1.0);
      for (let j = 1; j <= cnt; j++) {
        const v = (j - 0.3) / cnt,
          ps = s + ca * ln * v,
          px = sg * sa * ln * v,
          a2 = j === cnt ? ang : ang + (j % 2 ? -0.75 : 0.75),
          sb_ = ln * 0.36 * (1 - v);
        if (sb_ > u0 * 1.5) {
          const c2 = Math.max(2, Math.round(sb_ / pitch)),
            cb = Math.cos(a2),
            sb = Math.sin(a2);
          WR.push(ps, px, ps + cb * sb_, px + sg * sb * sb_, 0);
          for (let k = 1; k <= c2; k++)
            LIST.push(
              ps + (cb * sb_ * k) / c2,
              px + (sg * sb * sb_ * k) / c2,
              sg,
              a2 + (k === c2 ? 0 : k % 2 ? 0.7 : -0.7),
              0.95,
            );
        } else LIST.push(ps, px, sg, a2, mix(1.08, 0.85, v));
      }
    }
    LIST.push(s0 + bl2 * 0.92, 0, 1, 0.1, 1.0);
  };
  let u0 = clamp(Math.sqrt((W * bl2 * 0.9) / want), size * 0.02, size * 0.2);
  for (let it = 0; it < 4; it++) {
    layout(u0);
    const e = LIST.length / 5 / want;
    if (Math.abs(e - 1) < 0.08 || it === 3) break;
    u0 = clamp(u0 * Math.sqrt(e), size * 0.02, size * 0.25);
  }
  setEx(3, fr.dead ? 0.98 : 0, 0.4, frnd, 0.3);
  setCol(WIREC);
  for (let i = 0; i < WR.length; i += 5) {
    if (!WR[i + 4] && rem < 600) continue;
    sh.at(WR[i], WR[i + 1], O6);
    sh.at(WR[i + 2], WR[i + 3], O6b);
    ST.sw = swayAt(fr, clamp(WR[i] / L));
    const n_ = [O6[3], O6[4], O6[5]],
      a = [O6[0], O6[1], O6[2]],
      b = [O6b[0], O6b[1], O6b[2]],
      sd = nrm(cross(n_, sub(b, a)), [1, 0, 0]);
    ribbon(m, [a, b], [sd, sd], [n_, n_], wr * 0.7, wr * 0.35);
  }
  const cnt = LIST.length / 5,
    stride = fr.dead ? 1.6 : cnt > want * 1.2 ? cnt / (want * 1.1) : 1;
  if (fr.dead) u0 *= 0.7;
  const eps = 0.01 * L,
    ao = mix(0.95, 0.88, fr.age);
  for (let q = 0; q < cnt; q += stride) {
    const o = Math.floor(q) * 5,
      s = LIST[o],
      x = LIST[o + 1],
      sg = LIST[o + 2],
      ang = LIST[o + 3] + (r() - 0.5) * 0.3,
      k = LIST[o + 4];
    sh.at(s, x, O6);
    const l = u0 * 1.5 * k * r.range(0.85, 1.12),
      p = [O6[0] + O6[3] * l * 0.05 * (o % 3), O6[1] + O6[4] * l * 0.05 * (o % 3), O6[2] + O6[5] * l * 0.05 * (o % 3)];
    const n0 = nrm([O6[3] + (r() - 0.5) * 0.4, O6[4] + 0.5, O6[5] + (r() - 0.5) * 0.4]);
    sh.at(s + eps, x, O6b);
    const fT = nrm([O6b[0] - O6[0], O6b[1] - O6[1], O6b[2] - O6[2]], [1, 0, 0]);
    sh.at(s, x + sg * eps, O6b);
    const fS = nrm([O6b[0] - O6[0], O6b[1] - O6[1], O6b[2] - O6[2]], [0, 0, 1]);
    const ca = Math.cos(ang),
      sa = Math.sin(ang);
    const d = nrm([
      fT[0] * ca + fS[0] * sa,
      (fT[1] * ca + fS[1] * sa) * 0.7 - 0.2 * r() - (fr.dead ? 0.5 : 0),
      fT[2] * ca + fS[2] * sa,
    ]);
    let sd = nrm(cross(n0, d), fS);
    const nn = cross(d, sd);
    if (dot(sd, fT) < 0) sd = scale(sd, -1);
    const v = r.range(0.9, 1.1) * mix(0.92, 1.08, clamp((s - s0) / bl)),
      sw = swayAt(fr, clamp(s / L));
    setEx(
      fr.dead ? 1 : 3,
      fr.dead ? 0.98 : fr.dmg && r() < 0.4 ? fr.dmg * 1.2 : 0,
      fr.dead ? 1 : fr.age * 0.55,
      (frnd + r() * 0.5) % 1,
      0.6,
    );
    ST.ao = ao;
    placeTpl(m, tp, p, d, sd, nn, l, l * 0.46, l * 0.7, mul(col, v), sw, Math.min(1, sw + 0.04), 0.5);
  }
}
const O6b = new Float64Array(6);

const nestW = (t) =>
  t < 0.6
    ? 0.12 + 0.88 * Math.pow(Math.sin((t / 0.6) * 1.5708), 1.3)
    : Math.pow(Math.max(0, 1 - Math.pow((t - 0.6) / 0.4, 2.4)), 0.7);
function nest(B, S) {
  const C = ctx(B, S, 'nest'),
    r = C.rng,
    m = B.leaf,
    size = Math.sqrt((C.h * C.r) / 0.85),
    cr = size * 0.1;
  const top = [C.p[0], C.p[1] + size * 0.1, C.p[2]],
    root = caudex(C, top, cr * 1.1);
  const neg = neglectOf(C),
    N = clamp(Math.round(mix(12, 20, C.age) * (1 - 0.3 * C.stress) * mix(0.8, 1.1, ss(800, 4000, C.cap))), 7, 22);
  const nDead = C.care < 0.2 ? Math.min(3, Math.floor(neg * 3 * r.range(0.5, 1.1))) : 0;
  const az0 = r() * TAU,
    pull = pullOf(C),
    narrow = clamp(C.r / C.h / 0.75, 0.5, 1.6);
  const crisp = r() < 0.4 ? 1.6 : 1,
    nform = r.range(-1, 1),
    nwk = r.range(0.88, 1.12);
  scales(
    C,
    [
      [C.p[0], C.p[1] + cr * 0.3, C.p[2]],
      [C.p[0], top[1] + cr * 0.4, C.p[2]],
    ],
    (t) => cr * (1.05 - 0.7 * t),
    Math.floor(clamp(C.cap * 0.03, 8, 120)),
    cr * 0.6,
    cr * 0.12,
    [0.08, 0.055, 0.045],
    0,
  );
  const env = [];
  const all = [];
  for (let i = 0; i < nDead; i++) all.push({ a: 1, az: az0 + (N + i) * GOLD, dead: true });
  for (let i = N - 1; i >= 0; i--) all.push({ a: i / (N - 1), az: az0 + i * GOLD + r.gauss() * 0.04 });
  const Lf = size * 1.1,
    nseg = 12,
    wsum0 = all.reduce((s, f) => s + (f.dead ? 0.4 : 1), 0);
  let wsum = wsum0;
  for (const f of all) {
    const { a, az, dead } = f,
      o = [Math.cos(az), 0, Math.sin(az)],
      tow = Math.cos(az - C.laz) * C.lh;
    const L =
      Lf *
      (dead ? 0.85 : mix(0.8, 1.05, ss(0, 0.4, a))) *
      r.range(0.93, 1.05) *
      (1 + 0.08 * tow) *
      (1 - 0.12 * C.stress);
    const el = dead
      ? 0.5
      : mix(1.5, 1.12, Math.pow(a, 0.9)) + r.gauss() * 0.05 + (1 - narrow) * 0.4 + (C.I - 0.45) * 0.2 - C.stress * 0.1;
    const bend = dead
      ? 1.5
      : mix(0.2, 0.8, Math.pow(a, 1.3)) * r.range(0.9, 1.1) +
        C.stress * 0.4 +
        (narrow - 1) * 0.5 +
        nform * 0.2 * (0.5 + a);
    const rr0 = cr * mix(0.35, 1, a),
      p0 = [C.p[0] + o[0] * rr0, top[1] - cr * (0.2 + 0.7 * a), C.p[2] + o[2] * rr0];
    const fit = fitSpine(C, { p: p0, az, el, bend, L, pow: 1.5, pull, pad: L * 0.08, clr: 0.02 }, L * 0.1, nseg);
    let pts = fit.pts;
    if (!dead) {
      for (let i = 2; i <= nseg; i++) {
        const q = pts[i];
        let dx = q[0] - C.p[0],
          dz = q[2] - C.p[2],
          rad = Math.hypot(dx, dz) || 1e-3,
          lim = 1e9;
        for (const e of env) {
          if (e.dead) continue;
          const da = Math.abs(Math.atan2(Math.sin(e.az - fit.az), Math.cos(e.az - fit.az)));
          if (da > 0.75) continue;
          const gap = size * 0.07 + (1 - da / 0.75) * size * 0.02;
          const E = e.pts;
          for (let j = 1; j <= nseg; j++) {
            const y0 = E[j - 1][1],
              y1 = E[j][1];
            if (y1 > y0 && q[1] >= y0 && q[1] <= y1) {
              const u = (q[1] - y0) / (y1 - y0),
                er = Math.hypot(mix(E[j - 1][0], E[j][0], u) - C.p[0], mix(E[j - 1][2], E[j][2], u) - C.p[2]);
              lim = Math.min(lim, er - gap);
              break;
            }
          }
        }
        if (rad > lim) {
          const d = Math.min(rad - Math.max(lim, rad * 0.5), L * 0.02) * (C.open ? 1 : 0.5);
          const sx = (-dx / rad) * d,
            sz = (-dz / rad) * d;
          for (let j = i; j <= nseg; j++) {
            pts[j] = [pts[j][0] + sx, pts[j][1], pts[j][2] + sz];
          }
        }
      }
    }
    env.push({ az: fit.az, pts, dead });
    const LL = fit.L,
      W = LL * (dead ? 0.05 : 0.095 * nwk) * mix(1.08, 0.92, C.I) * (1 - 0.15 * C.stress);
    const wt = dead ? 0.4 : 1,
      bud = (left(C) * wt) / wsum;
    wsum -= wt;
    const T0 = nrm(sub(pts[3], pts[0])),
      side = nrm(cross([-o[0] * 0.8, 1, -o[2] * 0.8], T0), [-o[2], 0, o[0]]);
    const seed = r() * 20,
      dmg = dead
        ? 0.98
        : a > 0.5 && r() < 0.15 + 0.5 * C.stress + 0.1 * neg
          ? r.range(0.2, 0.45)
          : C.stress > 0.5 && r() < 0.3
            ? 0.2
            : 0;
    const sh = new Sheet(pts, side, W, {
      t0: 0,
      nx: 4,
      roll: clamp(-dot(side, C.L) * 0.4, -0.3, 0.3) + r.gauss() * 0.08,
      twist: r.gauss() * (dead ? 1.4 : 0.25) * (0.5 + a * 0.7),
      seed,
      vee: dead ? 1.0 : mix(0.8, 0.5, a),
      droop: dead ? 0.2 : mix(0.6, 1.2, a),
      wave: 0.3,
      wf: 8,
      grav: 0.1 * a,
      lopsided: r.range(-0.3, 0.3),
    }).bake();
    const np = [],
      nw = [];
    for (let i = 0; i <= 6; i++) {
      np.push(pts[i * 2]);
      nw.push(W * nestW(i / 6) + 0.003);
    }
    B.node(root, 'leaf', np, { up: sh.F[7].N.slice(), w: nw, r: [LL * 0.01, 0.002] });
    C.organ();
    const col = dead ? deadCol(C) : leafCol(C, [0.034, 0.077, 0.026], a * 0.95, 0.08);
    const cols = bud > 900 ? 10 : bud > 240 ? 6 : bud > 90 ? 4 : 2;
    const rows = clamp(Math.floor((bud - (bud > 200 ? 16 : 0)) / (cols * 2)), 4, 64),
      amp = (0.16 + 0.08 * r()) * crisp * (rows >= 24 ? 1 : rows >= 14 ? 0.75 : 0.4),
      wf = Math.min(r.range(6, 9) * (crisp > 1 ? 1.25 : 1), rows / 5),
      wph = [r() * 6, r() * 6];
    const tear = !dead && dmg && rows > 14 ? { s: r.sign(), j: Math.round(rows * r.range(0.45, 0.8)) } : null;
    const xs =
      cols === 2
        ? [-1, 0, 1]
        : cols === 4
          ? [-1, -0.5, 0, 0.5, 1]
          : cols === 6
            ? [-1, -0.7, -0.35, 0, 0.35, 0.7, 1]
            : [-1, -0.75, -0.5, -0.26, -0.06, 0, 0.06, 0.26, 0.5, 0.75, 1];
    setEx(2, dmg, a * 0.65, r(), 0.6);
    const v0 = m.n,
      i0 = m.ni,
      K = xs.length;
    const asym = r.range(-0.1, 0.1);
    for (let j = 0; j <= rows; j++) {
      const t = j / rows,
        hw = W * nestW(t) * (j === rows ? 0 : 1) + (j === rows ? LL * 0.002 : 0);
      ST.sw = clamp(0.45 * t * t * Math.min(1, size + 0.3));
      ST.fl = 0.15 * t;
      for (let c = 0; c < K; c++) {
        const e = xs[c],
          ae = Math.abs(e),
          sg = e < 0 ? -1 : 1,
          si = sg > 0 ? 1 : 0;
        let x = e * hw * (1 + asym * sg),
          hh =
            amp *
            W *
            Math.pow(ae, 2.2) *
            Math.sin(t * wf * TAU + wph[si] + 1.5 * Math.sin(t * 7 + seed)) *
            ss(0.05, 0.4, t) *
            (0.4 + 0.6 * nestW(t));
        let s = t * LL;
        if (cols >= 6 && ae < 0.01) hh -= W * 0.06;
        if (tear && sg === tear.s && j >= tear.j && ae > 0.3) {
          const k = (1 - ss(0, 0.12, t - tear.j / rows)) * ae;
          hh -= k * W * 0.25;
          s += k * LL * 0.015;
        }
        sh.at(s, x, O6);
        const nse = 0.92 + 0.16 * noise(t * 5 + seed, e * 2);
        let cc = col;
        const g = mix(0.85, 1.05, ss(0, 0.6, t)) * nse;
        let R_ = cc[0] * g * (1 + 0.06 * ae * ae),
          G_ = cc[1] * g,
          B_ = cc[2] * g;
        if (!dead && ae < 0.01) {
          const mk = (1 - ss(0.75, 0.95, t)) * (cols >= 8 ? 0.95 : 0.5);
          R_ = mix(R_, 0.022, mk);
          G_ = mix(G_, 0.017, mk);
          B_ = mix(B_, 0.016, mk);
        }
        ST.r = R_;
        ST.g = G_;
        ST.b = B_;
        ST.ao = mix(0.86, 1, ss(0, 0.5, t));
        let y = O6[1] + O6[4] * hh;
        const X = O6[0] + O6[3] * hh,
          Z = O6[2] + O6[5] * hh;
        if (!C.mounted && y < C.p[1] + 0.3 && j > 1) {
          const fl = C.floor(X, Z) + 0.01;
          if (y < fl) y = fl;
        }
        V(m, X, y, Z, O6[3], O6[4], O6[5], 0.5 + e * 0.5, t);
        if (j && c) {
          const id = m.n - 1;
          T(m, id - K - 1, id - 1, id);
          T(m, id - K - 1, id, id - K);
        }
      }
    }
    finishNormals(m, v0, i0, 0.15);
    if (bud > 200 && !dead && cols < 10) {
      setEx(3, 0, 0.5, r(), 0.3);
      const P = [],
        Sx = [],
        Nx = [],
        n2 = 8;
      for (let i = 0; i <= n2; i++) {
        sh.at((i / n2) * LL * 0.8, 0, O6);
        const fr = sh.F[Math.min(sh.ns, 1 + Math.round((i / n2) * 9.6))];
        const off = -(cols >= 6 ? W * 0.04 : -0.002);
        P.push([O6[0] + O6[3] * off, O6[1] + O6[4] * off, O6[2] + O6[5] * off]);
        Sx.push(scale(fr.S, 1));
        Nx.push([O6[3], O6[4], O6[5]]);
      }
      ribbon(m, P, Sx, Nx, LL * 0.006, LL * 0.0012, (t) => {
        setCol(mix3([0.025, 0.02, 0.018], col, ss(0.8, 1.3, t)));
        ST.sw = clamp(0.45 * (t * 0.8) ** 2 * Math.min(1, size + 0.3));
        ST.fl = 0;
        ST.ao = mix(0.88, 1, t);
      });
    }
  }
}
export const CATALOG = {
  treefern: { kind: 'fern', stiff: 0.5, build: treefern },
  fern: { kind: 'fern', stiff: 0.3, build: groundFern },
  maiden: { kind: 'fern', stiff: 0.15, build: maiden },
  nest: { kind: 'broad', stiff: 0.55, build: nest },
};
