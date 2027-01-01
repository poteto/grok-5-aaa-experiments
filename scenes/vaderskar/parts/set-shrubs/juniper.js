import {
  rng,
  clamp,
  sat,
  mix,
  ss,
  TAU,
  GOLD,
  noise3,
  fbm3,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  lerp3,
  perp,
  jit,
  cone,
  bez,
  along,
  plen,
  spline,
} from './util.js';
import { MAT } from './mats.js';

const UP = [0, 1, 0];

export function column(o, seed) {
  const C = {
    x: 0,
    z: 0,
    y: 0,
    h: 2,
    r: 0.7,
    lx: 0,
    lz: 0,
    y0: 0,
    belly: 0.3,
    foot: 0.65,
    point: 0.6,
    rough: 0.22,
    asym: 0,
    asymA: 0,
    wob: 0.06,
    ...o,
  };
  C.rz ??= C.r * 0.9;
  C.seed = seed;
  const ph = seed * 1.37;
  const tab = (P, t) => {
    let i = 0;
    while (i < P.length - 2 && P[i + 1][0] < t) i++;
    const [t0, v0] = P[i],
      [t1, v1] = P[i + 1];
    return mix(v0, v1, sat((t - t0) / (t1 - t0)));
  };
  C.prof = (t) => {
    if (t >= 1) return 0;
    if (C.shape) return tab(C.shape, t);
    if (t < C.belly) return mix(C.foot, 1, Math.sin(sat(t / C.belly) * 1.5708));
    const s = (t - C.belly) / (1 - C.belly);
    const coneP = Math.pow(1 - s, 0.85),
      dome = Math.sqrt(Math.max(0, 1 - s * s * s * 0.6 - s * s * 0.4));
    return mix(dome, coneP, C.point);
  };
  C.axis = (t) => {
    const k = t * (0.5 + 0.5 * t),
      bx = C.bend ? tab(C.bend, t) : 0;
    return [
      C.x + bx + C.lx * k + C.wob * C.h * 0.3 * noise3(t * 2.2, ph, 0.5, seed),
      C.y + C.y0 + (C.h - C.y0) * t,
      C.z + C.lz * k + C.wob * C.h * 0.3 * noise3(t * 2.2, ph, 7.5, seed),
    ];
  };
  C.rad = (t, a) => {
    const ca = Math.cos(a),
      sa = Math.sin(a);
    let m = 1 + C.rough * fbm3(ca * 1.1 + ph, t * C.h * 1.3, sa * 1.1, seed) * 1.6;
    m *= 1 + C.asym * Math.cos(a - C.asymA);
    if (C.bumps)
      for (const [bt, ba, bk, bh = 0.12, bw = 0.9] of C.bumps) {
        let da = (a - ba) % TAU;
        if (da > Math.PI) da -= TAU;
        if (da < -Math.PI) da += TAU;
        m += bk * Math.exp(-(((t - bt) / bh) ** 2) - (da / bw) ** 2);
      }
    return C.prof(t) * Math.max(0.3, m);
  };
  C.at = (t, a, k = 1) => {
    const c = C.axis(t),
      f = C.rad(t, a) * k;
    return [c[0] + Math.cos(a) * C.r * f, c[1], c[2] + Math.sin(a) * C.rz * f];
  };
  C.depth = (p) => {
    const t = (p[1] - C.y - C.y0) / (C.h - C.y0);
    if (t > 1 || t < -0.05) return -1;
    const c = C.axis(sat(t)),
      dx = (p[0] - c[0]) / C.r,
      dz = (p[2] - c[2]) / C.rz;
    return (C.prof(sat(t)) - Math.hypot(dx, dz)) * C.r;
  };
  return C;
}

function makeCtx(S, R, o) {
  return {
    S,
    R,
    mat: MAT[o.mat || 'juniper'],
    shoot: o.shoot ?? 0.07,
    sw: o.sw ?? 0.0125,
    dens: o.dens ?? 1,
    rise: o.rise ?? 0.5,
    spread: o.spread ?? 0.75,
    nod: o.nod ?? 0.2,
    sweep: o.sweep || [0, 0, 0],
    berries: o.berries ?? 0,
    tone: o.tone ?? 0.5,
    hue: o.hue ?? 0.5,
    rust: MAT[o.rustMat || 'juniperRust'],
    bark: MAT[o.bark || 'bark'],
    twig: MAT[o.twig || 'twig'],
    vary: o.vary ?? 1,
    wild: o.wild ?? 0,
    seed: o.seed || 1,
  };
}

export function spray(X, base, dir, L, out, tone, hue, o = {}) {
  const { S, R } = X;
  const mat = o.mat ?? X.mat,
    sl = X.shoot * (o.k ?? 1);
  const n = Math.max(3, Math.round((L / sl) * 3.6 * X.dens * (o.dens ?? 1)));
  const nod = (o.nod ?? X.nod) * R.r(0.4, 1.6),
    spread = (o.spread ?? X.spread) * (X.wild ? 1 + X.wild * (R() - 0.5) * 0.8 : 1),
    rise = o.rise ?? X.rise;
  const u = perp(dir),
    w = cross(dir, u);
  const ph0 = R() * TAU,
    st = tone + R.g() * 0.03,
    sh = hue + R.g() * 0.03;
  const flat = o.flat ?? 1,
    N0 = o.n || out;
  for (let i = 0; i < n; i++) {
    const t = Math.pow((i + R()) / n, 0.85);
    const bx = base[0] + dir[0] * L * t,
      by = base[1] + (dir[1] * t - nod * t * t) * L,
      bz = base[2] + dir[2] * L * t;
    const an = ph0 + i * GOLD + R() * 0.7,
      ca = Math.cos(an),
      sa = Math.sin(an) * flat;
    const rx = u[0] * ca + w[0] * sa,
      ry = u[1] * ca + w[1] * sa,
      rz = u[2] * ca + w[2] * sa;
    const sp = spread * (1.15 - 0.75 * t) * R.r(0.7, 1.3);
    let dx = dir[0] + rx * sp + out[0] * 0.25 + X.sweep[0],
      dy = dir[1] + ry * sp + out[1] * 0.25 + rise * 0.5 - nod * t * 1.5 + X.sweep[1],
      dz = dir[2] + rz * sp + out[2] * 0.25 + X.sweep[2];
    const il = 1 / Math.hypot(dx, dy, dz);
    dx *= il;
    dy *= il;
    dz *= il;
    const l = sl * R.r(0.7, 1.3) * (1.1 - 0.35 * t);
    let nx = rx * 0.6 + N0[0] + dx * 0.3,
      ny = ry * 0.6 + N0[1] + dy * 0.3 + 0.2,
      nz = rz * 0.6 + N0[2] + dz * 0.3;
    const nl = 1 / (Math.hypot(nx, ny, nz) || 1);
    S.put(
      bx - dx * l * 0.15,
      by - dy * l * 0.15,
      bz - dz * l * 0.15,
      dx,
      dy,
      dz,
      l,
      nx * nl,
      ny * nl,
      nz * nl,
      X.sw * (o.k ?? 1) * R.r(0.85, 1.2),
      mat,
      st + (t - 0.5) * 0.2 + R.g() * 0.03,
      sh,
      (R(), o.hg ?? 0.5),
    );
  }
  if (S.rec) S.rec.push([base, dir, L, nod, S.flex, S.phase, S.n, S.from]);
  S.el(
    mad(base, dir, L * 0.9),
    dir,
    sl * 1.35,
    norm(add(out, dir)),
    X.sw * 0.9 * (o.k ?? 1),
    mat,
    st + 0.3,
    sh,
    (R(), o.hg ?? 0.5),
  );
  if (X.berries && R() < X.berries) {
    const c = mad(mad(base, dir, L * R.r(0.3, 0.7)), out, 0.02);
    for (let i = R.i(2, 5); i > 0; i--)
      S.el(mad(c, R.dir(), 0.015), UP, 0.01, out, 0.0055, MAT.berry, R() < 0.6 ? 0.9 : 0.3, 0.5, 0.5);
  }
}

export function plume(X, P, W, out, tone, hue, o = {}) {
  const { R } = X;
  const L = plen(P);
  const sl = (o.sl ?? 0.16) * R.r(0.85, 1.15);
  const area = L * W * 4;
  const n = Math.max(3, Math.round((area / (sl * sl * 0.42)) * (o.dens ?? 1)));
  const ph0 = R() * TAU,
    open = (o.open ?? 0.9) * R.r(0.75, 1.3),
    nod = (o.nod ?? X.nod) * R.r(0.3, 1.8);
  const bias = R.dir();
  for (let i = 0; i < n; i++) {
    const t = 0.1 + 0.9 * Math.pow((i + R()) / n, 0.75);
    const c = along(P, t),
      tg = norm(sub(along(P, Math.min(1, t + 0.1)), along(P, Math.max(0, t - 0.1))));
    const prof = Math.sin(Math.PI * Math.min(0.98, 0.2 + t * 0.8));
    const an = ph0 + i * GOLD + R() * 1.0;
    let rad = cone(tg, 1.5708, an);
    if (dot(rad, out) < -0.3 && R() < 0.65) rad = norm(mad(rad, out, -1.6 * dot(rad, out)));
    let reach = W * (0.4 + 0.75 * prof) * R.r(0.6, 1.3);
    let l = sl * R.r(0.65, 1.35) * (1.15 - 0.35 * t);
    let d = norm(
      add(add(mul(tg, o.fwd ?? 0.85), mul(rad, open * (1.3 - 0.6 * t))), [
        X.sweep[0] + bias[0] * 0.25 + R.g() * 0.35,
        (o.up ?? 0.3) + R.g() * 0.3,
        X.sweep[2] + bias[2] * 0.25 + R.g() * 0.35,
      ]),
    );
    let snod = nod;
    if (X.wild) {
      const q = noise3(c[0] * 5 + rad[0] * 0.8, c[1] * 5, c[2] * 5 + rad[2] * 0.8, X.seed);
      if (q < 0.5 * X.wild - 0.95) continue;
      reach *= 0.92 + q * 0.6 * X.wild;
      l *= 1 + (R() - 0.5) * 0.6 * X.wild;
      const arch = R() < 0.3 * X.wild;
      d = norm([
        d[0] + R.g() * 0.35 * X.wild + (arch ? rad[0] * 0.6 : 0),
        d[1] + R.g() * 0.3 * X.wild - (arch ? 0.5 : 0),
        d[2] + R.g() * 0.35 * X.wild + (arch ? rad[2] * 0.6 : 0),
      ]);
      snod = nod * R.r(0.3, 1.6) + (arch ? 0.35 : 0);
    }
    const tip = mad(mad(c, rad, reach), tg, l * 0.5);
    const nn = norm(add(mul(rad, 0.8), mul(out, 0.7)));
    const so = o.rust && R() < o.rust ? { ...o, nod: snod, mat: X.rust } : { ...o, nod: snod };
    if (o.head) so.n = norm(add(mul(rad, 0.6), mul(o.head, 0.95)));
    if (X.S.rec) X.S.from = c;
    spray(X, mad(tip, d, -l), d, l, nn, tone + (t - 0.6) * 0.3 + (reach / W - 0.8) * 0.2, hue, so);
    if (X.S.rec) X.S.from = null;
  }
  const e = along(P, 1),
    tg = norm(sub(e, along(P, 0.85)));
  if (!X.wild || R() < 0.6)
    spray(X, mad(e, tg, -sl * 0.4), jit(R, tg, X.wild ? 0.3 : 0.15), sl * 1.25, norm(add(out, tg)), tone + 0.2, hue, {
      ...o,
      spread: 0.55,
      nod,
    });
}

export function deadTwig(S, R, a, d, L, r, depth = 2, mat = MAT.deadtwig, thick = MAT.deadwood) {
  const P = [a];
  let p = a,
    dd = d;
  const n = 4;
  for (let i = 0; i < n; i++) {
    dd = jit(R, add(dd, [0, 0.08, 0]), 0.22);
    p = mad(p, dd, L / n);
    P.push(p);
  }
  S.path(P, r, r * 0.35, thick, mat, R.r(0.3, 0.8), 0.011);
  if (depth > 0)
    for (let i = 0, m = R.i(2, 3); i < m; i++) {
      const t = R.r(0.35, 0.95);
      deadTwig(
        S,
        R,
        along(P, t),
        norm(add(cone(dd, R.r(0.4, 0.9), R() * TAU), [0, 0.25, 0])),
        L * R.r(0.35, 0.6),
        Math.max(0.002, r * 0.55),
        depth - 1,
        mat,
        thick,
      );
    }
}

const inCut = (cuts, p) => {
  let c = 0;
  for (const q of cuts || []) {
    const v = Math.hypot((p[0] - q[0]) / q[3], (p[1] - q[1]) / q[4], (p[2] - q[2]) / q[5]);
    if (v < 1) c = Math.max(c, 1 - v);
  }
  return c;
};

export function juniper(S, spec) {
  const seed = spec.seed || 1,
    R = rng(seed),
    X = makeCtx(S, R, spec);
  const g = spec.ground || (() => 0);
  const cols = spec.cols.map((c, i) => column({ y: g(c.x || 0, c.z || 0), ...c }, seed * 7 + i));
  const crown = spec.crown || [cols[0].x, cols[0].z];
  const bough = spec.bough ?? 0.34;
  const H = Math.max(...cols.map((c) => c.h));
  const buried = (p, C, m = spec.bury ?? 0.12) => cols.some((O) => O !== C && O.depth(p) > m);
  for (const C of cols) {
    const ctone = X.tone + (C.tone || 0),
      chue = X.hue + (C.hue || 0);
    const cmat = C.mat ? MAT[C.mat] : X.mat;
    const ns = C.stems ?? clamp(Math.round(C.r / 0.28), 1, 5);
    const stems = [];
    for (let i = 0; i < ns; i++) {
      const a = (i / ns) * TAU + R() * 1.5,
        top = i === 0 ? 0.93 : R.r(0.5, 0.8);
      const rx = mix(crown[0], C.x, C.root ?? 0.5) + R.g() * 0.06,
        rz = mix(crown[1], C.z, C.root ?? 0.5) + R.g() * 0.06;
      const off = i === 0 ? 0.05 : R.r(0.25, 0.45);
      const ctrl = [[rx, g(rx, rz) - 0.25, rz]];
      for (const t of [0.08, 0.3, 0.55, 0.8, 1]) {
        const tt = t * top;
        const q = C.at(tt, a, off * (0.6 + 0.6 * Math.sin(t * 3)));
        ctrl.push([q[0] + R.g() * 0.03, q[1], q[2] + R.g() * 0.03]);
      }
      const P = spline(ctrl, 3);
      const r0 = (C.stemR ?? clamp(0.014 + 0.013 * C.h, 0.015, 0.06)) * (i === 0 ? 1 : 0.75);
      S.phase = R();
      S.flex = 0;
      S.path(P, r0, 0.004, X.bark, X.twig, R.r(0.2, 0.7), 0.008, 0, 0.5 * top, 0.8);
      stems.push(P);
    }
    const attach = (tip, drop) => {
      let best = stems[0][1],
        bc = 1e9;
      for (const P of stems)
        for (let i = 1; i < P.length - 1; i++) {
          const q = P[i],
            dy = tip[1] - q[1];
          if (dy < 0) continue;
          const c = Math.abs(dy - drop) + 0.5 * Math.hypot(tip[0] - q[0], tip[2] - q[2]);
          if (c < bc) {
            bc = c;
            best = q;
          }
        }
      return best;
    };
    const span = C.h - C.y0,
      bs = (C.bough ?? bough) * clamp(0.55 + C.r * 0.6, 0.6, 1.25);
    let surf = 0;
    for (let i = 0; i < 20; i++) surf += (TAU * (C.r + C.rz) * 0.5 * C.prof((i + 0.5) / 20) * span) / 20;
    const nb = Math.max(6, Math.round((surf / (bs * bs)) * (C.fill ?? spec.fill ?? 1.6)));
    const tips = [];
    for (let i = 0, tries = 0; tips.length < nb && tries < nb * 30; tries++, i++) {
      const t = R.r(C.tmin ?? 0.06, 0.97),
        a = R() * TAU;
      if (R() > C.prof(t) * 1.1 + 0.08) continue;
      const p = C.at(t, a, 1);
      if (p[1] < g(p[0], p[2]) + 0.12) continue;
      if (tips.some((q) => Math.hypot(q.p[0] - p[0], (q.p[1] - p[1]) * 0.8, q.p[2] - p[2]) < bs * 0.55)) continue;
      tips.push({ p, t, a });
    }
    for (const [t, a, k = 1.2, s = 1.2] of C.extra || []) tips.push({ p: C.at(t, a, k), t, a, k, s, forced: true });
    const ms = (C.mass ?? spec.mass ?? 0.75) * clamp(0.6 + C.r * 0.5, 0.7, 1.2),
      masses = [];
    for (const B of tips)
      if (!masses.some((m) => len(sub(m.c, B.p)) < ms))
        masses.push({
          c: B.p,
          v: R.r(-1, 1),
          tone: clamp(R.g() * 0.25, -0.22, 0.22) * X.vary,
          hue: R.g() * 0.16 * X.vary,
          lean: [R.g() * 0.35, R.g() * 0.2, R.g() * 0.35],
          k: R.r(0.8, 1.25),
        });
    const massK = C.massK ?? spec.massK ?? 1;
    for (const B of tips) {
      const { t, a } = B;
      let M1 = masses[0],
        d1 = 1e9,
        d2 = 1e9;
      for (const m of masses) {
        const d = Math.hypot(m.c[0] - B.p[0], (m.c[1] - B.p[1]) * 0.75, m.c[2] - B.p[2]) / m.k;
        if (d < d1) {
          d2 = d1;
          d1 = d;
          M1 = m;
        } else if (d < d2) d2 = d;
      }
      const edge = sat((d2 - d1) / (ms * 0.5));
      const c = C.axis(t);
      const out = norm([Math.cos(a) / C.r, 0.15 + 0.9 * ss(0.5, 1, t) * (1 - C.point * 0.6), Math.sin(a) / C.rz]);
      const vig = B.s ?? clamp(R.r(0.75, 1.3) * (1 + 0.25 * M1.v * massK), 0.55, 1.6);
      const push = massK * (0.16 * M1.v - 0.3 * (1 - Math.sqrt(edge)));
      let tip = B.forced ? B.p : C.at(t, a, Math.max(0.45, 0.86 + 0.25 * sat((vig - 0.6) / 0.9) + push + R.g() * 0.06));
      if (!B.forced && buried(tip, C)) continue;
      const cut = inCut(spec.cuts, tip);
      const gap = !B.forced && (R() < (C.gaps ?? spec.gaps ?? 0.05) || (edge < 0.25 * massK && R() < 0.6));
      const fr = C.prof(t) * C.r;
      let pl = clamp(bs * 1.5 * vig, 0.2, 0.8) * clamp(0.5 + fr * 1.2, 0.55, 1.1) * (C.pl ?? spec.pl ?? 1);
      let pw = bs * 0.5 * vig * clamp(0.55 + fr, 0.6, 1.1) * (C.pw ?? spec.pw ?? 1);
      const upk = C.up ?? spec.up ?? 1.0;
      const ok = (C.open ?? spec.open ?? 0.9) * (1 - 0.5 * t) * R.r(0.6, 1.4);
      const rel = sub(tip, M1.c),
        rl = 1 / (len(rel) + 0.2);
      let pd = norm([
        out[0] * ok + X.sweep[0] + M1.lean[0] + rel[0] * rl * 0.35 + R.g() * 0.3,
        upk + M1.lean[1] + R.g() * 0.2,
        out[2] * ok + X.sweep[2] + M1.lean[2] + rel[2] * rl * 0.35 + R.g() * 0.3,
      ]);
      let habit = null;
      if (X.wild) {
        const w = X.wild,
          h = M1.v;
        pl *= 1 - h * 0.3 * w;
        pw *= 1 + h * 0.35 * w;
        const sw = (M1.k - 1.02) * 3 * w;
        pd = norm([
          pd[0] + out[0] * h * 0.4 * w - out[2] * sw + M1.lean[0] * 0.6 * w,
          pd[1] - h * 0.3 * w + R.g() * 0.2 * w,
          pd[2] + out[2] * h * 0.4 * w + out[0] * sw + M1.lean[2] * 0.6 * w,
        ]);
        habit = {
          open: (C.popen ?? 0.9) * (1 + h * 0.4 * w),
          fwd: 0.85 - h * 0.3 * w,
          nod: (C.nod ?? X.nod) * Math.max(0.2, 1 + (h * 0.8 + M1.lean[1] * 2) * w),
          up: 0.3 - h * 0.25 * w,
        };
      }
      const pb = mad(tip, pd, -pl);
      const root = attach(pb, 0.1 + 0.5 * Math.hypot(pb[0] - c[0], pb[2] - c[2]));
      S.phase = R();
      const fl = 0.25 + 0.75 * sat((tip[1] - C.y) / H);
      const mid = [
        (root[0] + pb[0]) / 2 + out[0] * 0.05,
        Math.min(root[1], pb[1]) + (pb[1] - root[1]) * 0.3 - 0.04,
        (root[2] + pb[2]) / 2 + out[2] * 0.05,
      ];
      const limb = [0, 0.25, 0.5, 0.75, 1].map((u) => bez(root, mid, pb, u));
      const lr = clamp(0.005 + len(sub(pb, root)) * 0.012, 0.005, 0.016);
      if (cut > 0.15 || gap) {
        if (R() < 0.7) {
          S.flex = fl * 0.4;
          const dead = R() < 0.6;
          S.path(limb, lr, lr * 0.6, dead ? MAT.deadwood : X.bark, dead ? MAT.deadtwig : X.twig, R.r(0.3, 0.8));
          deadTwig(
            S,
            R,
            pb,
            pd,
            pl * R.r(0.5, 0.9),
            lr * 0.6,
            2,
            dead ? MAT.deadtwig : X.twig,
            dead ? MAT.deadwood : X.bark,
          );
        }
        continue;
      }
      S.path(limb, lr, lr * 0.6, X.bark, X.twig, R(), 0.01, fl * 0.3, fl * 0.7);
      const pm = mad(lerp3(pb, tip, 0.5), [out[0], 0, out[2]], pl * 0.12);
      const P = [0, 0.2, 0.4, 0.6, 0.8, 1].map((u) => bez(pb, pm, tip, u));
      S.path(P, lr * 0.6, 0.002, X.bark, X.twig, 0.4, 0.01, fl * 0.7, fl);
      S.flex = fl;
      let rc = inCut(spec.rust, tip);
      for (const [rt, ra, rk = 0.8, rs = 0.1] of C.rust || []) {
        let da = Math.abs(((((a - ra) % TAU) + TAU * 1.5) % TAU) - Math.PI);
        rc = Math.max(rc, rk * Math.exp(-(((t - rt) / rs) ** 2) - (da / 0.7) ** 2));
      }
      if (R() < (spec.rustK ?? 0.02)) rc = Math.max(rc, 0.6);
      const rust = rc > 0.15 ? Math.min(0.9, rc * 1.3) : 0;
      const macro = noise3(tip[0] * 1.2, tip[1] * 1.2, tip[2] * 1.2, seed + 11);
      const tone = ctone + macro * 0.14 + M1.tone + rel[1] * rl * 0.12 + R.g() * 0.03 + (t - 0.5) * 0.12 + push * 0.5;
      const hue = chue + M1.hue + noise3(tip[0], tip[1], tip[2], seed + 21) * 0.18 + R.g() * 0.02;
      const back = out[2] > 0.45 && !spec.allRound;
      const head = norm([out[0] + rel[0] * rl * 0.9, out[1] + rel[1] * rl * 0.9 + 0.1, out[2] + rel[2] * rl * 0.9]);
      plume(X, P, pw, out, tone, hue, {
        head,
        hg: sat(0.55 + M1.tone * 1.6 + rel[1] * rl * 0.5 + push * 1.2),
        mat: cmat,
        rust,
        k: back ? 1.35 : 1,
        sl: (spec.sl ?? 0.16) * clamp(0.6 + fr, 0.75, 1.1) * (back ? 1.2 : 1),
        dens: (1 - rust * 0.3) * (back ? 0.5 : 1),
        ...habit,
        ...(spec.plume || {}),
      });
      if (len(sub(pb, root)) > 0.25)
        for (let k = 0; k < 2; k++) {
          const q = along(limb, R.r(0.6, 0.95));
          spray(X, q, jit(R, add(pd, out), 0.4), spec.sl ?? 0.16, out, tone - 0.2, hue, { mat: cmat, dens: 0.8 });
        }
    }
    const inner = C.inner ?? spec.inner ?? 0.55;
    for (let i = 0; i < nb * 5 * inner; i++) {
      const t = R.r(0.02, 0.9),
        a = R() * TAU;
      if (R() > C.prof(t) + 0.1) continue;
      const p = C.at(t, a, R.r(0.5, 0.72));
      if (inCut(spec.cuts, p) > 0.3 && R() < 0.8) continue;
      const out = norm([Math.cos(a), 0.2, Math.sin(a)]);
      S.flex = 0.3 * t;
      S.phase = R();
      spray(X, p, jit(R, [out[0], 1, out[2]], 0.4), (spec.sl ?? 0.16) * 1.25, out, ctone - 0.3, chue, {
        mat: R() < 0.06 ? X.rust : cmat,
        k: 1.5,
        dens: 0.8,
      });
    }
    const nl = C.leaders ?? (C.point > 0.4 ? 1 : 0);
    for (let i = 0; i < nl; i++) {
      const a = i && C.lead2 !== undefined ? C.lead2 : R() * TAU,
        ext = (C.lead ?? 0.35) * (i ? R.r(0.3, 0.7) : 1);
      const b = C.at(0.72, a, i ? 0.6 : 0.1),
        top = C.axis(1);
      const e = [
        top[0] + (i ? Math.cos(a) * C.r * 0.5 : 0) + (C.leadX || 0),
        top[1] + ext,
        top[2] + (i ? Math.sin(a) * C.r * 0.3 : 0),
      ];
      const m = [(b[0] + e[0]) / 2 + R.g() * 0.1, (b[1] + e[1]) / 2, (b[2] + e[2]) / 2 + R.g() * 0.1];
      const P = [0, 0.2, 0.4, 0.6, 0.8, 1].map((u) => bez(b, m, e, u));
      S.phase = R();
      S.path(P, 0.01, 0.003, X.bark, X.twig, 0.5, 0.012, 0.7, 1);
      S.flex = 1;
      const K = (spec.sl ?? 0.16) / 0.16,
        L = plen(P),
        n = Math.max(4, Math.round(L / (0.07 * K)));
      for (let k = 0; k < n; k++) {
        const u = ((k + R()) / n) * 0.9,
          q = along(P, u),
          tg = norm(sub(along(P, u + 0.1), along(P, u - 0.05)));
        const an = k * GOLD + R(),
          rad = [Math.cos(an), 0, Math.sin(an)];
        const lump = 0.5 + 0.5 * noise3(u * 5, rad[0] * 0.8 + i * 3.1, rad[2] * 0.8, seed + 3);
        if (lump < 0.3 && u < 0.7) continue;
        const wdt = (C.leadW ?? 0.2) * (0.25 + 0.75 * Math.pow(1 - u, 0.7)) * (0.6 + 0.8 * lump);
        const d = jit(R, norm(add(tg, mul(rad, 0.55))), 0.15),
          l = 0.14 * K + wdt * 1.1;
        const e2 = mad(q, d, l);
        const w0 = X.wild;
        X.wild *= 0.4;
        plume(
          X,
          [q, mad(lerp3(q, e2, 0.5), rad, wdt * 0.3), e2],
          0.03 + wdt * 0.35,
          rad,
          ctone + 0.05 + u * 0.1,
          chue,
          { mat: cmat, sl: 0.11 * K, open: 0.7, spread: 0.65 },
        );
        X.wild = w0;
      }
      spray(X, mad(e, norm(sub(e, m)), -0.08), norm(sub(e, m)), 0.18, UP, ctone + 0.2, chue, {
        mat: cmat,
        spread: 0.5,
        nod: 0.08,
      });
    }
  }
  for (const [a, b, r = 0.012] of spec.dead || []) {
    S.phase = R();
    S.flex = 0.3;
    const ga = g(a[0], a[2]);
    const A = [a[0], a[1] + ga, a[2]],
      B = [b[0], b[1] + ga, b[2]];
    deadLimb(S, R, A, B, r);
  }
  return cols;
}

export function deadLimb(S, R, A, B, r, bend = 0.15) {
  const d = sub(B, A),
    L = len(d);
  const ctrl = [A];
  for (let i = 1; i < 4; i++) ctrl.push(mad(lerp3(A, B, i / 4), R.dir(), L * bend * 0.5));
  ctrl.push(B);
  const P = spline(ctrl, 3);
  S.path(P, r, r * 0.3, MAT.deadwood, MAT.deadtwig, R.r(0.4, 0.9), 0.008);
  const dn = norm(d);
  for (let i = 0, m = Math.round(3 + L * 4); i < m; i++) {
    const t = R.r(0.3, 1);
    deadTwig(
      S,
      R,
      along(P, t),
      norm(add(cone(dn, R.r(0.5, 1.0), R() * TAU), [0, 0.4, 0])),
      clamp(L * R.r(0.15, 0.35), 0.08, 0.4),
      Math.max(0.003, r * (1 - t * 0.6) * 0.5),
      2,
    );
  }
}

export function mat(S, spec) {
  const seed = spec.seed || 1,
    R = rng(seed),
    g = spec.ground || (() => 0);
  const [wx, wz] = spec.wind || [1, 0];
  const X = makeCtx(S, R, { sweep: [wx * 0.35, 0, wz * 0.35], nod: 0.2, rise: 0.35, ...spec });
  const M = spec.mounds,
    root = spec.root || [M[0][0], M[0][1]];
  const H = (x, z) => {
    const qx = x + 0.25 * noise3(x * 1.3, 0.3, z * 1.3, seed),
      qz = z + 0.25 * noise3(x * 1.3, 5.3, z * 1.3, seed);
    let h = 0;
    for (const [mx, mz, rx, rz, mh] of M) {
      const q = Math.hypot((qx - mx) / rx, (qz - mz) / rz);
      if (q < 1) h = Math.max(h, mh * Math.pow(1 - q * q, 0.55));
    }
    for (const [hx, hz, hr] of spec.holes || []) h *= ss(0.5, 1.2, Math.hypot(qx - hx, qz - hz) / hr);
    if (h > 0 && spec.keep) {
      const k = spec.keep(x, z);
      if (k < 0) return 0;
      h *= 0.55 + 0.45 * sat(k * 2);
    }
    return h * (1 + 0.3 * fbm3(x * 1.8, 2.2, z * 1.8, seed + 1));
  };
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  for (const [mx, mz, rx, rz] of M) {
    x0 = Math.min(x0, mx - rx);
    x1 = Math.max(x1, mx + rx);
    z0 = Math.min(z0, mz - rz);
    z1 = Math.max(z1, mz + rz);
  }
  const bs = spec.bough ?? 0.3;
  const limbs = [];
  for (const [mx, mz, rx, rz, mh] of M)
    for (let i = 0; i < 4; i++) {
      const a = R() * TAU,
        e = [mx + Math.cos(a) * rx * 0.7, mz + Math.sin(a) * rz * 0.7];
      const ctrl = [];
      for (let k = 0; k <= 4; k++) {
        const t = k / 4,
          x = mix(root[0], e[0], t) + R.g() * 0.12,
          z = mix(root[1], e[1], t) + R.g() * 0.12;
        ctrl.push([x, g(x, z) + (k === 0 ? -0.15 : 0.04 + H(x, z) * 0.35 * t), z]);
      }
      const P = spline(ctrl, 3);
      limbs.push(P);
      S.phase = R();
      S.path(P, spec.stemR ?? 0.03, 0.006, X.bark, X.twig, R(), 0.008, 0, 0.3);
    }
  const tips = [];
  const area = (x1 - x0) * (z1 - z0);
  for (let i = 0; i < (area / (bs * bs)) * 6; i++) {
    const x = R.r(x0 - 0.2, x1 + 0.2),
      z = R.r(z0 - 0.2, z1 + 0.2),
      h = H(x, z);
    if (h < 0.07) continue;
    if (tips.some((q) => Math.hypot(q[0] - x, q[1] - z) < bs * 0.75)) continue;
    tips.push([x, z, h]);
  }
  const Q = spec.rag ? rng(seed + 977) : null;
  for (const [x, z, h] of tips) {
    const e = 0.15,
      gx = H(x - e, z) - H(x + e, z),
      gz = H(x, z - e) - H(x, z + e);
    const out = norm([gx * 2.5, 0.5, gz * 2.5]);
    const vig = R.r(0.75, 1.3);
    const gy = g(x, z),
      top = [x, gy + h * (0.85 + (0.25 * (vig - 0.75)) / 0.55), z];
    const pl = clamp(0.25 + h * 0.5, 0.25, 0.6) * vig;
    const pd = norm([
      wx * (spec.lean ?? 0.9) + out[0] * 0.6 + R.g() * 0.35,
      (spec.up ?? 0.75) * R.r(0.7, 1.3),
      wz * (spec.lean ?? 0.9) + out[2] * 0.6 + R.g() * 0.35,
    ]);
    const pb = mad(top, pd, -pl);
    pb[1] = Math.max(pb[1], g(pb[0], pb[2]) + 0.03);
    const pm = lerp3(pb, top, 0.5);
    pm[1] += pl * 0.15;
    const P = [0, 0.25, 0.5, 0.75, 1].map((u) => bez(pb, pm, top, u));
    S.phase = R();
    let best = limbs[0][0],
      bd = 1e9;
    for (const L of limbs)
      for (const q of L) {
        const d = len(sub(q, pb));
        if (d < bd) {
          bd = d;
          best = q;
        }
      }
    S.flex = 0.2;
    S.seg(best, pb, 0.008, 0.006, X.twig);
    if (S.rec) (S.links ||= new Set()).add(S.n - 1);
    S.path(P, 0.006, 0.002, X.bark, X.twig, 0.5, 0.01, 0.3, 0.6);
    S.flex = 0.6;
    const macro = noise3(x * 1.3, 0, z * 1.3, seed + 11);
    const rust = R() < (spec.rustK ?? 0.02);
    const po = {
      mat: rust ? X.rust : X.mat,
      hg: sat(0.62 + macro * 0.7),
      sl: spec.sl ?? 0.14,
      fwd: 0.9,
      open: 1.1,
      up: 0.2,
      dens: rust ? 0.7 : 1,
    };
    const tn = X.tone + macro * 0.24 + R.g() * 0.03,
      hu = X.hue + noise3(x, 3, z, seed + 4) * 0.28;
    const n0 = S.n;
    plume(X, P, bs * 0.6 * vig, out, tn, hu, po);
    const n1 = S.n;
    for (let k = 0; k < 4 * (spec.inner ?? 1); k++) {
      const fx = x + R.g() * bs * 0.5,
        fz = z + R.g() * bs * 0.5,
        fh = H(fx, fz);
      if (fh < 0.05) continue;
      spray(
        X,
        [fx, g(fx, fz) + fh * R.r(0.05, 0.6), fz],
        jit(R, [pd[0], 0.6, pd[2]], 0.4),
        0.18,
        out,
        X.tone - 0.3,
        X.hue,
        { k: 1.4, dens: 0.8 },
      );
    }
    if (Q) {
      const rag = spec.rag,
        X2 = { ...X, R: Q, wild: spec.loose ?? 0 };
      const hab = clamp(noise3(x * 1.7, 4.1, z * 1.7, seed + 31) * 1.8, -1, 1) * rag;
      let gap = inCut(spec.cuts, [x, h, z]);
      if (Q() < (spec.gaps ?? 0)) gap = 1;
      const keepIn = gap > 0.2 ? (S.n - n1) >> 1 : S.n - n1;
      S.d.copyWithin(n0 * 18, n1 * 18, (n1 + keepIn) * 18);
      S.n = n0 + keepIn;
      if (gap > 0.2) {
        if (Q() < 0.7) deadTwig(S, Q, lerp3(pb, top, 0.2), pd, pl * 0.7, 0.005, 2);
        continue;
      }
      const lift = (hab * 0.1 + 0.04 + Q.g() * 0.04) * h,
        side = Q.g() * 0.06 * rag;
      const PP = P.map((q, i) => [q[0] + (side - hab * 0.05) * (i / 4), q[1] + lift * (i / 4), q[2]]);
      plume(X2, PP, bs * 0.6 * vig * (1 - hab * 0.25), out, tn + hab * 0.06, hu, {
        ...po,
        open: 1.1 - hab * 0.4,
        up: 0.2 + hab * 0.35,
        fwd: 0.9 + hab * 0.2,
        nod: X.nod * Math.max(0.3, 1 - hab * 0.8),
        hg: sat(po.hg + 0.05 + hab * 0.2),
        sl: po.sl * (1 + hab * 0.15),
      });
    }
  }
  if (Q)
    for (const [x, z, l, ln = 0.5, wd = 1] of spec.sprays || []) {
      let zz = z,
        top = -1e9;
      if (z === null)
        for (let q = -0.6; q <= 1.0; q += 0.1) {
          const hh = H(x, q);
          if (hh > 0.1 && g(x, q) + hh > top) {
            top = g(x, q) + hh;
            zz = q;
          }
        }
      if (zz === null) continue;
      const h = H(x, zz);
      if (h < 0.1) continue;
      const b = [x, g(x, zz) + h * 0.9, zz],
        e = [x + l * ln, b[1] + l, zz + Q.g() * 0.05];
      const m = [mix(b[0], e[0], 0.75), mix(b[1], e[1], 0.4), mix(b[2], e[2], 0.5)];
      const P = [0, 0.25, 0.5, 0.75, 1].map((u) => bez(b, m, e, u));
      S.phase = Q();
      S.path(P, 0.007, 0.002, X.bark, X.twig, 0.5, 0.01, 0.4, 0.8);
      S.flex = 0.8;
      const X2 = { ...X, R: Q, wild: 0.2, sweep: mul(X.sweep, 0.6) };
      const out = norm([0.2, 0.6, -0.8]);
      const shoot = (P, l, wd) => {
        const n = Math.round(8 + l * 32);
        for (let i = 0; i < n; i++) {
          const t = 0.15 + 0.8 * ((i + Q()) / n),
            q = along(P, t),
            tg = norm(sub(along(P, t + 0.1), along(P, t - 0.1)));
          if (noise3(t * 6, x * 3, l * 7, seed) < -0.35) continue;
          const rad = cone(tg, 1.5708, i * GOLD + Q()),
            w = (0.03 + 0.09 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1))) * wd;
          const d = jit(Q, norm(add(tg, mul(rad, 0.6))), 0.2),
            sl = (0.15 - 0.06 * t) * Q.r(0.8, 1.2);
          spray(
            X2,
            mad(mad(q, rad, w * 0.5), d, -sl * 0.3),
            d,
            sl,
            norm(add(rad, out)),
            X.tone + 0.05 + t * 0.12,
            X.hue,
            { hg: 0.72, spread: 0.6, nod: 0.12 },
          );
        }
        const e = along(P, 1),
          tg = norm(sub(e, along(P, 0.8)));
        spray(X2, mad(e, tg, -0.06), tg, 0.14, out, X.tone + 0.2, X.hue, { hg: 0.8, spread: 0.5, nod: 0.08 });
      };
      shoot(P, l, wd);
      const f0 = along(P, 0.4),
        f1 = [f0[0] + (ln > 0.3 ? -0.25 : 0.45) * l, f0[1] + 0.4 * l, f0[2] - 0.03];
      S.seg(f0, f1, 0.004, 0.002, X.twig);
      shoot([f0, lerp3(f0, f1, 0.5), f1], l * 0.5, wd * 0.7);
    }
  for (const [a, b, r = 0.015] of spec.dead || []) {
    S.phase = R();
    S.flex = 0.15;
    deadLimb(S, R, [a[0], a[1] + g(a[0], a[2]), a[2]], [b[0], b[1] + g(b[0], b[2]), b[2]], r, 0.25);
  }
  return H;
}
