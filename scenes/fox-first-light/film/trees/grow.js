import {
  rng,
  nrm,
  nv,
  add,
  sub,
  dot,
  cross,
  len,
  mixv,
  spin,
  rot,
  dirAE,
  perp,
  clamp,
  sat,
  lerp,
  sstep,
  TAU,
  D2R,
  vnoise,
} from './util.js';
import { SP } from './sprays.js';

export const heightOf = (d) => 1.35 + 21.45 * (1 - Math.exp(-8 * d));
export const crownOf = (d) => clamp(0.037 * Math.pow(d * 100, 1.41), 0.5 + d * 9, 4.3);

function limb(lvl, p, o = {}) {
  return { lvl, p: [p], r: [0], kids: [], w: 0, ...o };
}

function growLimb(T, R, G, lvl, p0, d0, L, depth, o = {}) {
  const l = limb(lvl, p0, { dead: o.dead || 0, w0: o.w0 || 0, seed: R(), low: o.low });
  T.limbs.push(l);
  const step0 = o.step || clamp(L / (lvl === 1 ? 5 : 3), 0.25, 1.0);
  let p = p0,
    d = d0,
    s = 0,
    az = R() * TAU,
    i = 0;
  const kink = (o.kink ?? G.kink) * (lvl === 1 ? 1 : 1.2);
  const fall = (o.fall ?? G.droop) * (lvl === 1 ? 0.08 : lvl === 2 ? 0.16 : 0.25);
  const up = (o.up ?? G.up) * (lvl === 1 ? 0.2 : 0.12);
  while (s < L - 1e-3 && i < 14) {
    const st = Math.min(L - s + 0.05, step0 * R.r(0.7, 1.3));
    const t = s / L;
    p = add(p, d, st);
    s += st;
    i++;
    l.p.push(p);
    l.r.push(0);
    if (s >= L - 0.08) break;
    if (o.env && i > 1 && o.env(p) > 1.15) break;
    const tt = s / L;
    let nd = [
      d[0] + R.g() * kink,
      d[1] + R.g() * kink * 0.7 + up * (1 - tt) - fall * (0.4 + tt * 1.4) * st * 1.6,
      d[2] + R.g() * kink,
    ];
    if (G.out) {
      nd[0] += G.out[0];
      nd[2] += G.out[1];
    }
    if (!o.dead) nd[1] = Math.max(nd[1], -0.25);
    nd = nv(nd);
    if (depth > 0 && tt > (o.t0 ?? 0.15)) {
      const nk = lvl === 1 ? (R() < 0.95 * G.dens ? 1 : 0) + (R() < 0.35 * G.dens ? 1 : 0) : R() < 0.4 * G.dens ? 1 : 0;
      for (let k = 0; k < nk; k++) {
        az += 2.4 + R.g() * 0.6;
        const fork = lvl <= 2 && !o.forked && R() < (G.fork ?? 0.18) && tt > 0.25 && tt < 0.8;
        const ang = fork ? R.r(0.3, 0.5) : (G.ang2 ?? 0.72) * R.r(0.75, 1.3);
        let cd = spin(nd, ang, az);
        if (!o.dead && lvl >= 1) cd = nrm(cd[0], Math.max(cd[1], -0.1) + 0.12, cd[2]);
        const rem = L - s;
        const cl = fork
          ? rem * R.r(0.7, 1.05)
          : clamp((L * 0.55 - s * 0.3) * R.r(0.6, 1.3), 0.25, lvl === 1 ? 3.2 : 1.6);
        if (cl < 0.35 && lvl >= 1) {
          spray(T, R, G, l, i, cd, Math.max(cl, 0.5), o);
          continue;
        }
        const c = growLimb(T, R, G, fork ? lvl : lvl + 1, p, cd, cl, fork ? Math.min(depth, 1) : depth - 1, {
          ...o,
          t0: 0.1,
          step: 0,
          w0: (o.w0 || 0) + 0.2,
          forked: fork,
        });
        c.forked = fork;
        l.kids.push({ i, c });
        nd = nv(add(nd, cd, fork ? -0.35 : -0.1));
      }
    }
    if (lvl >= 2 || (lvl === 1 && tt > (G.inner ?? 0.12)) || depth === 0) {
      const ns = (((o.dead ? 0.8 : 1.5) * G.dens * (o.sk ?? 1) * st) / G.sprayL) * (lvl === 1 ? 0.8 + 0.4 * tt : 1.0);
      const n = Math.floor(ns + R());
      for (let k = 0; k < n; k++) {
        az += 2.4 + R.g() * 0.5;
        spray(T, R, G, l, i, spin(nd, R.r(0.4, 0.9), az), R.r(0.7, 1.3) * G.sprayL, o, R());
      }
    }
    d = nd;
  }
  if (o.broken) {
    l.broken = 1;
    l.tipW = o.tipW || 0.02;
    return l;
  }
  spray(T, R, G, l, l.p.length - 1, d, R.r(0.8, 1.3) * G.sprayL, o, 0, true);
  if (!o.dead && lvl <= 2 && R() < 0.5)
    spray(T, R, G, l, l.p.length - 1, spin(d, 0.5, R() * TAU), R.r(0.6, 1.0) * G.sprayL, o, 0.3);
  return l;
}

function spray(T, R, G, l, i, d, L, o, back = 0, tip = false) {
  let p = l.p[i];
  if (back > 0 && i > 0) p = mixv(p, l.p[i - 1], back);
  const hrel = sat((p[1] - T.cb) / Math.max(1, T.H - T.cb));
  let tpl, dir;
  if (o.dead) {
    tpl = R.pick(SP.dead);
    dir = nv(add(d, [0, -0.3, 0]));
    L *= 0.8;
  } else {
    const hangP = G.droop * lerp(0.7, 0.1, hrel) * sstep(2.5, 5, p[1]);
    if (R() < hangP) {
      tpl = R.pick(SP.hang);
      const k = lerp(1.3, 0.75, sat(G.droop)) * R.r(0.7, 1.4);
      dir = nrm(d[0] * k + R.g() * 0.2, -1.0, d[2] * k + R.g() * 0.2);
      L *= R.r(0.85, 1.3) * lerp(1.1, 0.8, hrel);
    } else {
      tpl = R.pick(SP.rise);
      dir = nrm(d[0] + R.g() * 0.25, d[1] + 0.2, d[2] + R.g() * 0.25);
    }
  }
  if (p[1] + dir[1] * L < 0.15) {
    if (dir[1] < 0) L = Math.max(0.2, (p[1] - 0.15) / -dir[1]);
  }
  const s = {
    a: p,
    b: add(p, dir, L),
    tpl,
    L,
    clump: o.clump,
    low: o.low,
    dead: o.dead || 0,
    tone: R(),
    w: Math.min(1, (o.w0 || 0) + 0.5),
    flip: R() < 0.5,
    limb: l,
    i,
  };
  T.sprays.push(s);
  (l.sp ||= []).push(s);
}

function pipes(l, tip, ex = 2.2) {
  const n = l.p.length;
  const acc = new Float64Array(n);
  for (const k of l.kids) acc[k.i] += Math.pow(pipes(k.c, tip, ex), ex);
  if (l.sp) for (const s of l.sp) acc[s.i] += Math.pow(tip * (0.6 + 0.5 * s.L), ex);
  let a = Math.pow(l.tipW || tip, ex);
  for (let i = n - 1; i >= 0; i--) {
    a += acc[i];
    l.r[i] = Math.pow(a, 1 / ex);
    a *= 1.0 + 0.02;
  }
  return l.r[0];
}

function trunk(T, R, spec, base, r0, H, top, leanAz, lean, o = {}) {
  const l = limb(0, [base[0], base[1] - 0.6, base[2]], { stem: true, r0, H, seed: R(), ev: [] });
  T.limbs.push(l);
  T.stems.push(l);
  let x = base[0],
    y = base[1],
    z = base[2];
  l.p.push([x, y, z]);
  l.r.push(0);
  const ck = spec.crook ?? 1;
  let lx = Math.cos(leanAz) * lean,
    lz = Math.sin(leanAz) * lean;
  const rec = o.rec ?? spec.rec ?? 0.12;
  let wx = 0,
    wz = 0;
  const swA = R() * TAU,
    swM = R.r(0.02, 0.07) * ck,
    swL = R.r(2, 5);
  const crooks = [];
  for (let k = 0; k < (ck < 0.5 ? 0 : R.i(1, 3)); k++)
    crooks.push([R.r(0.8, H * 0.65), R() * TAU, R.r(0.08, 0.2) * ck]);
  const kinks = [];
  if (ck >= 0.5 && !spec.sp)
    for (let k = R.i(1, 2); k > 0; k--) {
      const a = R() * TAU,
        m = R.r(0.03, 0.09) * ck;
      kinks.push([R.r(1, H * 0.7), Math.cos(a) * m, Math.sin(a) * m]);
    }
  let kx = 0,
    kz = 0;
  while (y < top - 1e-3) {
    const st = Math.min(
      top - y,
      (y < 4 ? 0.5 : o.fineFrom !== undefined && y > o.fineFrom ? 0.4 : 0.8) * R.r(0.8, 1.2) * clamp(H / 12, 0.4, 1.2),
    );
    const q = Math.min(1, st / 0.7);
    wx = wx * Math.pow(0.85, q) + R.g() * 0.012 * ck * Math.sqrt(q);
    wz = wz * Math.pow(0.85, q) + R.g() * 0.012 * ck * Math.sqrt(q);
    const k = Math.exp(-y * rec) * (1 - (spec.hold ?? 0.5)) + (spec.hold ?? 0.5);
    const sw = swM * Math.cos(y / swL);
    let dx = lx * k + wx + Math.cos(swA) * sw,
      dz = lz * k + wz + Math.sin(swA) * sw;
    for (const c of crooks) {
      const e = y - c[0];
      if (e > 0 && e < 3) {
        const m = c[2] * Math.cos(e * 1.6) * Math.exp(-e / 1.5);
        dx += Math.cos(c[1]) * m;
        dz += Math.sin(c[1]) * m;
      }
    }
    if (spec.bend) {
      const b = spec.bend * Math.pow(y / H, 1.6);
      dx += Math.cos(leanAz) * b;
      dz += Math.sin(leanAz) * b;
    }
    for (const c of kinks)
      if (y > c[0]) {
        kx += c[1];
        kz += c[2];
        c[0] = 1e9;
      }
    kx *= 0.97;
    kz *= 0.97;
    dx += kx;
    dz += kz;
    if (o.push) {
      dx += o.push[0];
      dz += o.push[1];
    }
    const inv = 1 / Math.sqrt(1 + dx * dx + dz * dz);
    x += dx * st * inv;
    z += dz * st * inv;
    y += st * (spec.bend || lean > 0.3 ? inv : 1);
    l.p.push([x, y, z]);
    l.r.push(0);
    if (o.at) o.at(l, l.p.length - 1);
    if (l.stop) break;
  }
  return l;
}
const idxAt = (l, y) => {
  let i = 1;
  while (i < l.p.length - 1 && l.p[i][1] < y) i++;
  return i;
};

export function growBirch(spec) {
  const R = rng(spec.seed);
  const d0 = spec.d,
    H0 = spec.h ?? heightOf(d0) * R.r(0.92, 1.06);
  const T = { spec, limbs: [], stems: [], sprays: [], H: H0, cb: H0 * (spec.cb ?? 0.4), cr: 0, kind: 'birch' };
  const young = d0 < 0.07;
  const G = {
    droop: spec.droop ?? 0.8,
    up: spec.up ?? 1,
    kink: spec.kink ?? 0.075,
    dens: spec.dens ?? 1,
    fork: spec.forkP ?? 0.16,
    ang2: spec.ang2 ?? 0.7,
    sprayL: spec.sprayL ?? clamp(0.5 + H0 * 0.038, 0.6, 1.3),
    inner: young ? 0.15 : 0.35,
  };
  const ns = spec.stems || 1,
    az0 = spec.fan ? 0 : R() * TAU;
  for (let s = 0; s < ns; s++) {
    const sc = s === 0 ? 1 : R.r(spec.scLo ?? 0.6, 0.95);
    const r0 = (d0 / 2) * sc,
      H = H0 * (s === 0 ? 1 : lerp(0.72, 1, sc) * R.r(0.92, 1.02));
    const az = spec.fan
      ? (s % 2 ? Math.PI : 0) + (s > 1 ? (s % 4 < 2 ? 0.55 : -0.55) : R.r(-0.25, 0.25))
      : az0 + (s / ns) * TAU + R.r(-0.4, 0.4);
    const leanAz = ns > 1 ? az : (spec.leanAz ?? R() * TAU);
    const lean = ns > 1 ? (spec.lean ?? 0.2) * R.r(0.7, 1.3) : (spec.lean ?? R.r(0.04, 0.16));
    const off = ns > 1 ? r0 * 1.1 + 0.03 : 0;
    const brk = spec.brk ? spec.brk * (s ? R.r(0.6, 1.1) : 1) : 0;
    const top = brk || H;
    const CR = (spec.cr ?? crownOf(d0 * sc)) * (spec.crK ?? 1) * 0.95;
    const cb = H * (spec.cb ?? (young ? 0.25 : R.r(0.35, 0.5)));
    T.cb = Math.min(T.cb, cb);
    const Gs = ns > 1 ? { ...G, out: [Math.cos(az) * 0.06, Math.sin(az) * 0.06], dens: G.dens * 0.75 } : G;
    const l = trunk(
      T,
      R,
      { ...spec, hold: spec.hold ?? (ns > 1 ? 0.3 : 0.6) },
      [Math.cos(az) * off, 0, Math.sin(az) * off],
      r0,
      H,
      top,
      leanAz,
      lean,
      { rec: ns > 1 ? (spec.fan ? (spec.rec ?? 0.25) : 0.25) : spec.rec, fineFrom: cb - 1 },
    );
    l.crust = (spec.crust ?? (young ? 0 : clamp((r0 - 0.03) * 12, 0.3, 1.4) * R.r(0.5, 1.3))) * 0.85;
    if (brk) {
      l.broken = 1;
      l.tipW = r0 * (1 - brk / H) * 0.9 + 0.01;
    }
    const leaders = [{ l, from: cb, to: H, CR, bias: ns > 1 ? az : spec.bias }];
    const nf = brk ? 0 : (spec.forks ?? (R() < 0.6 ? 1 : 0));
    for (let f = 0; f < nf; f++) {
      const host = f && leaders.length > 1 && R() < 0.6 ? leaders[1].l : l;
      const fy = (spec.forkAt ?? R.r(0.3, 0.55)) * H + f * H * 0.15;
      const i = idxAt(host, fy);
      if (i >= host.p.length - 2) continue;
      const fa = (spec.forkAz ?? R() * TAU) + f * 2.5,
        sep = (spec.sep ?? 0.36) * R.r(0.8, 1.25);
      const p0 = host.p[i];
      const pushM = sep * 0.45;
      for (let j = i + 1; j < host.p.length; j++) {
        const e = host.p[j][1] - p0[1];
        const m = pushM * (2.5 * (1 - Math.exp(-e / 2.5)) + e * 0.25);
        host.p[j] = [host.p[j][0] - Math.cos(fa) * m, host.p[j][1], host.p[j][2] - Math.sin(fa) * m];
      }
      const fl = limb(0, p0, { leader: true, seed: R(), H, ev: [] });
      T.limbs.push(fl);
      const ftop = p0[1] + (H - p0[1]) * R.r(0.75, 0.98);
      let p = p0,
        wx = 0,
        wz = 0;
      while (p[1] < ftop) {
        const e = p[1] - p0[1],
          k = sep * (0.25 + 0.95 * Math.exp(-e / 3));
        wx = wx * 0.86 + R.g() * 0.024;
        wz = wz * 0.86 + R.g() * 0.024;
        const st = R.r(0.35, 0.6);
        p = [p[0] + (Math.cos(fa) * k + wx) * st, p[1] + st, p[2] + (Math.sin(fa) * k + wz) * st];
        fl.p.push(p);
        fl.r.push(0);
      }
      host.kids.push({ i, c: fl });
      leaders.push({ l: fl, from: Math.max(cb, p0[1] + 0.8), to: ftop, CR: CR * 0.85, bias: fa });
      leaders[0].bias ??= fa + Math.PI;
      (host.ev ||= []).push({ th: fa, y: p0[1] + r0 * 1.5, w: r0 * 0.7, h: r0 * 1.6, rise: 0.1, dark: 0.9 });
    }
    if (!spec.bare)
      for (const Ld of leaders) {
        const span = Ld.to - Ld.from;
        if (span < 0.5) continue;
        const nL = Math.round(clamp(span * (young ? 7 : 2.7) * (spec.limbs ?? 1), 5, 30));
        let th = R() * TAU;
        const lobePh = R() * 10;
        const c0 = Ld.l.p[idxAt(Ld.l, Ld.from)],
          c1 = Ld.l.p[Ld.l.p.length - 1];
        const envF = (q) => {
          const u = (q[1] - Ld.from) / span;
          if (u > 1.05) return 2;
          const c = mixv(c0, c1, sat(u));
          const e = Math.pow(Math.sin(Math.PI * clamp(0.25 + u * 0.72, 0, 1)), 0.55);
          return Math.hypot(q[0] - c[0], q[2] - c[2]) / (Ld.CR * 1.4 * e + 0.6);
        };
        for (let k = 0; k < nL; k++) {
          const t = Math.pow((k + R() * 0.9) / nL, 1.1);
          const yy = Ld.from + span * t * 0.96;
          const i = idxAt(Ld.l, yy);
          if (i >= Ld.l.p.length - 1 && Ld.l.broken) continue;
          const p = Ld.l.p[i];
          th += 2.4 + R.g() * 0.7;
          const ln0 = vnoise(Math.cos(th) * 1.3 + lobePh + t * 2, Math.sin(th) * 1.3 + t * 3, 7),
            lobe = young ? 0.82 + 0.36 * ln0 : 0.62 + 0.8 * ln0;
          if (R() < (young ? 0.08 * (1.3 - lobe) : 0.5 * sstep(0.55, 0.25, ln0))) continue;
          const env = Math.pow(Math.sin(Math.PI * clamp(0.25 + t * 0.7, 0, 1)), 0.6);
          let lk = lobe;
          if (Ld.bias != null) lk *= 0.72 + 0.4 * Math.cos(th - Ld.bias);
          const ang = (lerp(spec.ang ?? 46, (spec.ang ?? 46) - 20, t) + R.g() * 7) * D2R;
          const reach = Ld.CR * env * lk;
          const L = clamp(
            Math.min(
              ((reach + 0.2) / Math.max(0.6, Math.sin(ang))) * R.r(0.75, 1.25),
              (Ld.to - yy) / Math.max(0.5, Math.cos(ang)) + 0.8,
            ),
            0.4,
            8,
          );
          const dead = spec.dead || (t < 0.12 && R() < 0.25) ? 1 : 0;
          const d = dirAE(th, Math.PI / 2 - ang);
          const depth = dead ? 1 : L > 2.6 ? 2 : 1;
          const c = growLimb(T, R, Gs, 1, p, d, dead && !spec.dead ? L * 0.6 : L, depth, {
            dead,
            w0: 0.1 + t * 0.2,
            t0: young ? 0.15 : 0.28,
            sk: lerp(0.8, 1.0, t) * (young ? 1 : clamp(0.3 + 1.5 * ln0, 0.4, 1.6)),
            clump: R(),
            step: clamp(L / 5, 0.3, 1.2),
            env: envF,
          });
          Ld.l.kids.push({ i, c });
        }
        if (!Ld.l.broken)
          for (let k = 0; k < 3; k++)
            spray(
              T,
              R,
              { ...Gs, droop: 0.1 },
              Ld.l,
              Ld.l.p.length - 1 - (k % 2),
              spin([0, 1, 0], R.r(0.1, 0.6), R() * TAU),
              G.sprayL * R.r(0.7, 1.1),
              { dead: spec.dead, w0: 0.3 },
            );
      }
    if (r0 > 0.04) {
      const yMax = Math.min(top - 0.3, Math.max(cb, 2.5));
      const nst = Math.round(R.r(0, 3) * (spec.stubs ?? 1));
      for (let k = 0; k < nst; k++) {
        const i = idxAt(l, R.r(0.8, yMax)),
          th = R() * TAU,
          L = R.r(0.15, 0.6) + r0;
        const c = growLimb(T, R, G, 1, l.p[i], dirAE(th, R.r(0.2, 0.9)), L, 0, {
          dead: 1,
          broken: 1,
          tipW: R.r(0.006, 0.016) * (0.6 + r0 * 4),
          step: L / 2,
          low: 1,
        });
        c.stub = 1;
        l.kids.push({ i, c });
        l.ev.push({ th, y: l.p[i][1], w: 0.05 + r0 * 0.3, h: 0.06 + r0 * 0.4, rise: 0.12, dark: 1 });
      }
      const nlow = spec.low ?? (R() < 0.2 ? 1 : 0);
      for (let k = 0; k < nlow; k++) {
        const i = idxAt(l, spec.lowY ? R.r(spec.lowY[0], spec.lowY[1]) : R.r(1.6, Math.max(2.2, yMax))),
          th = spec.lowY ? (k % 2 ? Math.PI : 0) + R.r(-0.5, 0.5) : R() * TAU,
          dead = spec.dead || R() < (spec.lowY ? 0.3 : 0.5) ? 1 : 0;
        const c = growLimb(
          T,
          R,
          { ...G, dens: spec.lowY ? 1.2 : 0.8, sprayL: 0.8 },
          1,
          l.p[i],
          dirAE(th, R.r(0.3, 0.9)),
          spec.lowY ? R.r(1.3, 2.4) : R.r(0.8, 1.6),
          1,
          { dead, low: 1, fall: 0.2, w0: 0.1 },
        );
        l.kids.push({ i, c });
        l.ev.push({ th, y: l.p[i][1], w: 0.06 + r0 * 0.3, h: 0.08 + r0 * 0.4, rise: 0.14, dark: 1 });
      }
      for (let k = 0; k < 7; k++)
        l.ev.push({
          th: R() * TAU,
          y: R.r(0.4, 5),
          w: R.r(0.03, 0.07) + r0 * 0.2,
          h: R.r(0.04, 0.09) + r0 * 0.25,
          rise: R.r(0.06, 0.14),
          dark: R.r(0.7, 1),
        });
      const nb = spec.burls ?? (r0 > 0.1 && R() < 0.5 ? R.i(1, 2) : 0);
      for (let k = 0; k < nb; k++)
        l.ev.push({
          th: R() * TAU,
          y: R.r(0.5, 3.5),
          w: r0 * R.r(0.6, 1.0),
          h: r0 * R.r(0.7, 1.3),
          rise: R.r(0.3, 0.55),
          dark: 0.85,
          burl: 1,
        });
    }
    if (spec.bare || (brk && spec.dead)) {
      for (let k = 0; k < (spec.bare ? 5 : 0); k++) {
        const i = idxAt(l, R.r(top * 0.4, top * 0.95)),
          th = R() * TAU;
        const c = growLimb(T, R, G, 1, l.p[i], dirAE(th, R.r(0.2, 1)), R.r(0.6, 2.2), 1, {
          dead: 1,
          broken: R() < 0.6,
          tipW: 0.012,
          low: 1,
        });
        l.kids.push({ i, c });
      }
    }
    pipes(l, 0.0018);
    rescale(l, r0, H, cb);
  }
  const cap =
    spec.cap ??
    Math.round(clamp((80 + 11 * Math.pow(H0, 1.5)) * (ns > 1 ? 1.3 : 1) * (spec.forks > 1 ? 1.25 : 1), 140, 1100));
  if (T.sprays.length > cap) {
    const k = cap / T.sprays.length,
      g = Math.min(1.25, Math.pow(1 / k, 0.3));
    const cs = G.sprayL * 0.9,
      key = (q) =>
        Math.floor((q.a[0] + q.b[0]) / 2 / cs) +
        ',' +
        Math.floor((q.a[1] + q.b[1]) / 2 / cs) +
        ',' +
        Math.floor((q.a[2] + q.b[2]) / 2 / cs);
    for (const q of T.sprays) q.ck = key(q);
    const seen = new Map();
    for (const q of T.sprays) {
      const n = seen.get(q.ck) || 0;
      seen.set(q.ck, n + 1);
      q.pr = n * 0.6 + R() * 1.5 + (q.clump ?? 0.5) * 1.5 + (q.dead ? 3 : 0);
    }
    T.sprays = T.sprays
      .slice()
      .sort((a, b) => a.pr - b.pr)
      .slice(0, cap);
    for (const q of T.sprays) {
      q.L *= g;
      q.b = mixv(q.a, q.b, g);
    }
  }
  finish(T);
  return T;
}

function rescale(l, r0, H, cb) {
  const k = r0 / l.r[1];
  const walk = (q, kk, cap) => {
    for (let i = 0; i < q.p.length; i++) {
      let r = q.r[i] * kk;
      if (q.lvl > 0) r = Math.max(r, 0.0012);
      q.r[i] = Math.min(r, cap);
    }
    if (q.stem)
      for (let i = 0; i < q.p.length; i++) {
        const y = Math.max(0, q.p[i][1]),
          t = sat(y / H);
        const bole = r0 * Math.pow(1 - t, 0.75) * (1 + 0.12 * (1 - sat(y / Math.max(cb, 1))) ** 2);
        q.r[i] = q.broken
          ? Math.max(bole, r0 * 0.3)
          : Math.max(0.004, y < cb ? bole : lerp(bole, Math.min(q.r[i], bole * 1.1), 0.5));
      }
    for (const { i, c } of q.kids) {
      const pr = q.r[i];
      let kc = kk;
      if (c.lvl > 0 && q.lvl === 0) {
        let L = 0;
        for (let j = 1; j < c.p.length; j++) L += len(sub(c.p[j], c.p[j - 1]));
        const want = c.stub ? c.tipW * 1.5 : Math.min(pr * 0.65, (H < 7 ? 0.006 : 0.003) + 0.0085 * Math.pow(L, 1.3));
        kc = want / c.r[0];
      } else if (c.leader) kc = Math.min(pr * 0.8, Math.max(c.r[0] * kk, pr * 0.68)) / c.r[0];
      walk(c, kc, c.leader ? pr * 0.85 : pr * 0.8);
      if (c.leader) {
        const n = c.p.length,
          b = c.r[0];
        for (let j = 0; j < n; j++) c.r[j] = Math.max(0.004, lerp(b * Math.pow(1 - j / n, 0.8), c.r[j], 0.4));
      }
    }
  };
  walk(l, k, 10);
}

function finish(T) {
  let hi = 0,
    rr = 0.3,
    cx = 0,
    cz = 0,
    n = 0;
  for (const l of T.limbs)
    for (const p of l.p) {
      if (p[1] > hi) hi = p[1];
    }
  for (const s of T.sprays) {
    if (s.b[1] > hi) hi = s.b[1];
    cx += s.b[0];
    cz += s.b[2];
    n++;
  }
  T.h = hi;
  T.cx = n ? cx / n : 0;
  T.cz = n ? cz / n : 0;
  const ds = [];
  for (const s of T.sprays) ds.push(Math.hypot(s.b[0] - T.cx, s.b[2] - T.cz));
  for (const l of T.limbs) for (const p of l.p) rr = Math.max(rr, Math.hypot(p[0], p[2]));
  for (const s of T.sprays) rr = Math.max(rr, Math.hypot(s.b[0], s.b[2]) + s.L * 0.3);
  ds.sort((a, b) => a - b);
  T.cr = ds.length ? ds[Math.floor(ds.length * 0.9)] : 0.5;
  T.rr = rr;
  let lo = hi;
  for (const s of T.sprays) if (!s.low) lo = Math.min(lo, s.b[1], s.a[1]);
  if (lo === hi) for (const s of T.sprays) lo = Math.min(lo, s.b[1], s.a[1]);
  T.clo = Math.max(0, Math.min(lo, hi));
}

export function growSpruce(spec) {
  const R = rng(spec.seed),
    H = spec.h,
    r0 = spec.d / 2;
  const T = { spec, limbs: [], stems: [], sprays: [], H, cb: H * (spec.cb ?? 0.08), cr: 0, kind: 'spruce' };
  const l = trunk(T, R, { crook: 0.25, hold: 0.8 }, [0, 0, 0], r0, H, H, R() * TAU, 0.01);
  l.crust = 99;
  for (let i = 0; i < l.p.length; i++) l.r[i] = Math.max(0.006, r0 * Math.pow(1 - sat(l.p[i][1] / H), 0.9) + 0.004);
  const CR = spec.cr ?? H * 0.17;
  const at = (y) => {
    const i = idxAt(l, y),
      a = l.p[i - 1],
      b = l.p[i];
    return mixv(a, b, sat((y - a[1]) / (b[1] - a[1] || 1)));
  };
  let y = T.cb,
    wh = 0;
  const ph = R() * 9;
  const gap = spec.gap ?? 0.42;
  while (y < H - 0.3) {
    const t = (y - T.cb) / (H - T.cb);
    const nb = R.i(4, 6),
      a0 = R() * TAU;
    for (let k = 0; k < nb; k++) {
      const vn0 = vnoise(Math.cos(a0 + (k / nb) * TAU) * 1.2 + ph, y * 0.45 + Math.sin(a0 + (k / nb) * TAU), 3);
      if (R() < 0.1 + (spec.ragged ?? 0.15) * (1 - vn0) * 2 * (1 - t * 0.6)) continue;
      const az = a0 + (k / nb) * TAU + R.g() * 0.3;
      const env = Math.pow(1 - t, spec.taper ?? 0.85) * (0.75 + 0.25 * sstep(0, 0.15, t));
      const L = Math.max(0.35, CR * env * R.r(0.7, 1.2) * (0.65 + 0.7 * vn0) * 1.1);
      const p0 = at(y + R.g() * 0.06);
      const b = limb(1, p0, { seed: R(), w0: 0.2 });
      T.limbs.push(b);
      let el = lerp(-0.15, 0.75, t * t) + R.g() * 0.1,
        p = p0;
      const n = L > 1.5 ? 4 : L > 0.7 ? 3 : 2,
        rb = 0.006 + 0.011 * L;
      b.r[0] = rb;
      for (let i = 0; i < n; i++) {
        const u = i / n;
        const d = dirAE(az + R.g() * 0.08, el - 0.35 * Math.sin(u * 3) * (1 - t) + 0.45 * u * u);
        p = add(p, d, L / n);
        b.p.push(p);
        b.r.push(rb * (1 - ((i + 1) / n) * 0.85));
      }
      const m = Math.max(1, Math.round(L / 1.3));
      for (let j = 0; j < m; j++) {
        const u0 = m === 1 ? 0.05 : 0.1 + (0.75 * j) / m,
          u1 = Math.min(1.08, u0 + Math.max(0.45, 1.3 / m));
        const P = (u) => {
          const f = u * n,
            i = Math.min(n - 1, Math.floor(f));
          return mixv(b.p[i], b.p[i + 1], f - i);
        };
        const A = P(u0),
          B = P(u1),
          len2 = len(sub(B, A));
        const w = 0.3 + 0.5 * u1;
        T.sprays.push({
          a: A,
          b: B,
          tpl: R.pick(SP.bough),
          L: len2,
          tone: R(),
          w,
          flip: R() < 0.5,
          flat: 1,
          wid: R.r(0.9, 1.25),
        });
        if (len2 > 0.5)
          T.sprays.push({
            a: A,
            b: B,
            tpl: R.pick(SP.comb),
            L: len2,
            tone: R(),
            w,
            flip: false,
            comb: 1,
            wid: R.r(0.8, 1.3) * lerp(1.1, 0.6, t),
          });
        if (L > 2.0 && j < m - 1)
          for (const s of [-1, 1]) {
            const d = dirAE(az + s * 0.8, -0.1 + R() * 0.2),
              sl = len2 * 0.8;
            T.sprays.push({
              a: A,
              b: add(mixv(A, B, 0.5), d, sl),
              tpl: R.pick(SP.bough),
              L: sl,
              tone: R(),
              w,
              flip: R() < 0.5,
              flat: 1,
              wid: 1,
            });
          }
      }
    }
    y += gap * R.r(0.7, 1.35) * lerp(1.15, 0.7, t) * (spec.ragged && t < 0.7 && R() < 0.08 ? 3 : 1);
    wh++;
  }
  for (let k = 0; k < (T.cb > 1.5 ? 14 : 3); k++) {
    const yy = R.r(0.5, Math.max(0.8, T.cb + 0.5)),
      p0 = at(yy),
      az = R() * TAU,
      L = R.r(0.4, 1.4);
    const b = limb(1, p0, { seed: R(), dead: 1, w0: 0 });
    T.limbs.push(b);
    b.r[0] = 0.01;
    b.p.push(add(p0, dirAE(az, -0.1), L * 0.5), add(p0, dirAE(az + 0.1, -0.25), L));
    b.r.push(0.006, 0.002);
  }
  const tp = l.p[l.p.length - 1];
  T.sprays.push({
    a: [tp[0], tp[1] - 1.0, tp[2]],
    b: [tp[0], tp[1] + 0.2, tp[2]],
    tpl: SP.bough[0],
    L: 1.2,
    tone: 0.7,
    w: 0.6,
    flip: false,
    wid: 0.5,
  });
  finish(T);
  return T;
}

export function growPine(spec) {
  const R = rng(spec.seed),
    H = spec.h,
    r0 = spec.d / 2;
  const T = { spec, limbs: [], stems: [], sprays: [], H, cb: H * (spec.cb ?? 0.55), cr: 0, kind: 'pine' };
  const l = trunk(T, R, { crook: 0.8, hold: 0.7 }, [0, 0, 0], r0, H, H, R() * TAU, spec.lean ?? 0.03);
  l.crust = H * 0.45;
  const CR = spec.cr ?? H * 0.17;
  const tuft = (p, d, L, w) =>
    T.sprays.push({
      a: p,
      b: add(p, d, L),
      tpl: R.pick(SP.tuft),
      L,
      tone: R(),
      w,
      flip: R() < 0.5,
      wid: R.r(0.9, 1.2),
    });
  const branch = (p0, d0, L, lvl, w) => {
    const b = limb(lvl, p0, { seed: R(), w0: w });
    T.limbs.push(b);
    const n = lvl === 1 ? 5 : 3;
    let p = p0,
      d = d0;
    for (let i = 1; i <= n; i++) {
      p = add(p, d, L / n);
      b.p.push(p);
      b.r.push(0);
      const t = i / n;
      if (lvl === 1 && i >= 2 && i < n)
        for (let k = 0; k < (R() < 0.4 ? 2 : 1); k++) {
          const [s] = perp(d);
          const sg = (i + k) % 2 ? 1 : -1;
          const cd = nv(add(add(d, s, sg * R.r(0.6, 1.1)), [0, R.r(0, 0.4), 0]));
          b.kids.push({ i, c: branch(p, cd, L * (1 - t) * R.r(0.6, 1.0) + 0.4, 2, w + 0.2) });
        }
      if (t > 0.4 && R() < 0.5)
        tuft(mixv(b.p[i - 1], p, R()), nv(add(spin(d, 0.8, R() * TAU), [0, 0.5, 0])), R.r(1.1, 1.6), w + 0.3);
      d = nrm(d[0] + R.g() * 0.22, d[1] + R.g() * 0.15 + 0.12 * t + (i === 1 ? -0.1 : 0.05), d[2] + R.g() * 0.22);
    }
    for (let k = 0; k < 2; k++)
      tuft(add(p, d, -0.4), nv(add(spin(d, 0.6, R() * TAU), [0, 0.6, 0])), R.r(1.1, 1.6), w + 0.3);
    b.tipW = 0.012;
    return b;
  };
  let y = T.cb;
  const ph = R() * 9;
  while (y < H - 0.6) {
    const t = (y - T.cb) / (H - T.cb),
      i = idxAt(l, y),
      nb = R.i(3, 4),
      a0 = R() * TAU;
    for (let k = 0; k < nb; k++) {
      const az = a0 + (k / nb) * TAU + R.g() * 0.4;
      const env = (spec.flat ? 1 - 0.45 * t * t : 1 - 0.8 * t * t) * (0.7 + 0.3 * sstep(0, 0.2, t));
      const L = Math.max(0.7, CR * env * R.r(0.7, 1.2) * (0.7 + 0.6 * vnoise(az + ph, y * 0.3, 4)));
      if (R() < 0.12) continue;
      l.kids.push({ i, c: branch(l.p[i], dirAE(az, lerp(0.05, 0.7, t) + R.g() * 0.15), L, 1, 0.2) });
    }
    y += R.r(1.0, 1.5);
  }
  for (let k = 0; k < 8; k++) {
    const i = idxAt(l, R.r(T.cb * 0.5, T.cb)),
      p0 = l.p[i],
      az = R() * TAU,
      L = R.r(0.3, 1.5);
    const b = limb(1, p0, { seed: R(), dead: 1, w0: 0, stub: 1, broken: 1, tipW: 0.012 });
    T.limbs.push(b);
    b.p.push(add(p0, dirAE(az, 0), L * 0.5), add(p0, dirAE(az, -0.15), L));
    b.r.push(0, 0);
    l.kids.push({ i, c: b });
  }
  const tp = l.p[l.p.length - 1];
  for (let k = 0; k < 5; k++) tuft(add(tp, [0, -1, 0]), spin([0, 1, 0], 0.6, R() * TAU), 1.4, 0.4);
  pipes(l, 0.01);
  for (let i = 0; i < l.p.length; i++) l.r[i] = Math.max(0.01, r0 * Math.pow(1 - sat(l.p[i][1] / H), 0.6));
  const fix = (q, cap) => {
    let L = 0;
    for (let j = 1; j < q.p.length; j++) L += len(sub(q.p[j], q.p[j - 1]));
    const b = Math.min(cap, 0.008 + 0.016 * L);
    for (let j = 0; j < q.p.length; j++) q.r[j] = b * (1 - (0.8 * j) / (q.p.length - 1));
    for (const k of q.kids) fix(k.c, q.r[k.i] * 0.7);
  };
  for (const k of l.kids) fix(k.c, l.r[k.i] * 0.6);
  finish(T);
  return T;
}

export const LIBRARY = [
  {
    name: 'sapling1',
    cls: 'sapling',
    d: 0.04,
    h: 3.0,
    cb: 0.2,
    crook: 1.2,
    lean: 0.06,
    droop: 0,
    cr: 0.7,
    sprayL: 0.6,
    limbs: 1.0,
    tau: 0.6,
    dens: 1.0,
  },
  {
    name: 'sapling2',
    cls: 'sapling',
    d: 0.05,
    h: 4.8,
    cb: 0.22,
    crook: 1.2,
    droop: 0,
    cr: 0.85,
    stems: 2,
    lean: 0.15,
    sprayL: 0.65,
    limbs: 0.9,
    tau: 0.6,
    dens: 1.0,
  },
  { name: 'pole1', cls: 'pole', d: 0.1, h: 11, cb: 0.35, droop: 0.6, cr: 1.4, forks: 0, lean: 0.1, crook: 1.3 },
  { name: 'pole2', cls: 'pole', d: 0.13, h: 12.5, cb: 0.32, droop: 0.8, cr: 1.7, forks: 1, forkAt: 0.35, crook: 1.5 },
  { name: 'pole3', cls: 'pole', d: 0.09, h: 9, cb: 0.25, droop: 0.7, cr: 1.75, forks: 0, edge: 1 },
  {
    name: 'mature1',
    cls: 'mature',
    d: 0.2,
    h: 18,
    cb: 0.36,
    droop: 0.9,
    cr: 2.5,
    forks: 0,
    lean: 0.08,
    crook: 1.4,
    crust: 1.1,
  },
  {
    name: 'mature2',
    cls: 'mature',
    d: 0.27,
    h: 19.5,
    cb: 0.36,
    droop: 1.0,
    cr: 2.8,
    forks: 1,
    forkAt: 0.3,
    sep: 0.4,
    crust: 1.5,
  },
  {
    name: 'mature3',
    cls: 'mature',
    d: 0.17,
    h: 16.5,
    cb: 0.32,
    droop: 0.75,
    cr: 2.4,
    forks: 1,
    forkAt: 0.42,
    crook: 1.7,
    lean: 0.14,
    crust: 0.6,
  },
  {
    name: 'mature4',
    cls: 'mature',
    d: 0.204,
    h: 17,
    cb: 0.25,
    droop: 1.0,
    cr: 3.13,
    forks: 1,
    forkAt: 0.3,
    edge: 1,
    ang: 58,
  },
  {
    name: 'downy',
    cls: 'mature',
    d: 0.22,
    h: 15,
    cb: 0.3,
    droop: 0.4,
    cr: 2.5,
    forks: 1,
    forkAt: 0.2,
    sep: 0.42,
    crook: 1.6,
    crust: 1.0,
    lean: 0.1,
  },
  {
    name: 'veteran1',
    cls: 'veteran',
    d: 0.42,
    h: 21,
    cb: 0.35,
    droop: 1.0,
    cr: 3.86,
    forks: 2,
    forkAt: 0.22,
    sep: 0.36,
    burls: 2,
    crust: 1.8,
    ang: 58,
    limbs: 0.8,
  },
  {
    name: 'veteran2',
    cls: 'veteran',
    d: 0.36,
    h: 19,
    cb: 0.3,
    droop: 0.95,
    cr: 3.68,
    forks: 2,
    forkAt: 0.14,
    sep: 0.42,
    burls: 1,
    crust: 1.5,
    crook: 1.8,
    limbs: 0.8,
  },
  {
    name: 'clump1',
    cls: 'clump',
    d: 0.17,
    h: 16,
    stems: 3,
    lean: 0.24,
    cb: 0.35,
    droop: 0.85,
    cr: 2.04,
    forks: 0,
    limbs: 0.75,
  },
  {
    name: 'clump2',
    cls: 'clump',
    d: 0.145,
    h: 14,
    stems: 2,
    lean: 0.2,
    cb: 0.35,
    droop: 0.7,
    cr: 1.95,
    forks: 0,
    limbs: 0.85,
  },
  {
    name: 'clump3',
    cls: 'clump',
    d: 0.111,
    h: 11,
    stems: 4,
    lean: 0.3,
    cb: 0.3,
    droop: 0.5,
    cr: 1.53,
    forks: 0,
    limbs: 0.7,
    crust: 0.4,
  },
  {
    name: 'lean1',
    cls: 'lean',
    d: 0.17,
    h: 15,
    lean: 0.24,
    leanAz: 0,
    hold: 0.55,
    rec: 0.1,
    cb: 0.35,
    droop: 1.0,
    cr: 2.21,
    forks: 0,
  },
  {
    name: 'lean2',
    cls: 'lean',
    d: 0.11,
    h: 11,
    lean: 0.16,
    leanAz: 0,
    hold: 0.6,
    rec: 0.15,
    cb: 0.35,
    droop: 0.5,
    cr: 1.5,
    forks: 0,
  },
  { name: 'broken1', cls: 'broken', d: 0.24, h: 17, brk: 9, cb: 0.3, dead: 1, cr: 2.04, limbs: 0.8 },
  { name: 'snag1', cls: 'broken', d: 0.26, h: 17, brk: 5.5, bare: 1, dead: 1, crust: 1.5 },
  { name: 'broken2', cls: 'broken', d: 0.22, h: 17, brk: 12, cb: 0.4, droop: 0.8, cr: 2.21 },
  { name: 'spruce1', cls: 'spruce', sp: 'spruce', d: 0.34, h: 20, cb: 0.12, cr: 3.0 },
  { name: 'spruce2', cls: 'spruce', sp: 'spruce', d: 0.26, h: 15, cb: 0.06, cr: 2.6 },
  { name: 'pine1', cls: 'pine', sp: 'pine', d: 0.36, h: 19, cb: 0.42, cr: 3.0 },
  { name: 'pine2', cls: 'pine', sp: 'pine', d: 0.42, h: 21, cb: 0.5, cr: 3.5, flat: 1 },
  { name: 'pine3', cls: 'pine', sp: 'pine', d: 0.28, h: 16, cb: 0.35, cr: 2.7, lean: 0.06 },
  { name: 'fir1', cls: 'fir', sp: 'spruce', d: 0.3, h: 18, cb: 0.15, cr: 2.1, gap: 0.5, ragged: 0.2 },
  { name: 'fir2', cls: 'fir', sp: 'spruce', d: 0.24, h: 14, cb: 0.1, cr: 1.8, gap: 0.5 },
  { name: 'spruce4', cls: 'spruceY', sp: 'spruce', d: 0.1, h: 5, cb: 0.05, cr: 1.3, gap: 0.36 },
  { name: 'fir3', cls: 'fir', sp: 'spruce', d: 0.36, h: 23, cb: 0.3, cr: 2.0, gap: 0.55, ragged: 0.35, taper: 0.6 },
  { name: 'fir4', cls: 'fir', sp: 'spruce', d: 0.3, h: 12, cb: 0.04, cr: 2.6, gap: 0.45, ragged: 0.2, taper: 1.2 },
  { name: 'spruce3', cls: 'spruce', sp: 'spruce', d: 0.4, h: 23, cb: 0.25, cr: 2.7, gap: 0.5, ragged: 0.3, taper: 0.7 },
  { name: 'pine4', cls: 'pine', sp: 'pine', d: 0.22, h: 12, cb: 0.2, cr: 2.6, lean: 0.04 },
  {
    name: 'mature5',
    cls: 'mature',
    d: 0.19,
    h: 20,
    cb: 0.45,
    droop: 0.8,
    cr: 2.0,
    forks: 0,
    lean: 0.06,
    crook: 1.2,
    tau: 0.4,
    ang: 40,
  },
  {
    name: 'mature6',
    cls: 'mature',
    d: 0.24,
    h: 15.5,
    cb: 0.3,
    droop: 0.6,
    cr: 3.0,
    forks: 2,
    forkAt: 0.3,
    sep: 0.45,
    crook: 1.6,
    lean: 0.12,
    tau: 0.55,
    ang: 55,
  },
  {
    name: 'rwLeanA',
    cls: 'rw',
    d: 0.23,
    h: 16,
    lean: 0.46,
    leanAz: 0,
    hold: 0.4,
    rec: 0.2,
    cb: 0.3,
    droop: 1.1,
    cr: 3.0,
    forks: 0,
    crust: 1.6,
    low: 2,
    lowY: [1.4, 3.2],
  },
  {
    name: 'rwLeanB',
    cls: 'rw',
    d: 0.16,
    h: 14,
    lean: 0.34,
    leanAz: 0,
    hold: 0.65,
    rec: 0.1,
    cb: 0.28,
    droop: 1.0,
    cr: 2.6,
    forks: 1,
    forkAt: 0.4,
    forkAz: 3.14,
    sep: 0.45,
    crust: 0.9,
  },
  {
    name: 'rwLeanC',
    cls: 'rw',
    d: 0.11,
    h: 11,
    lean: 0.5,
    leanAz: 0,
    hold: 0.25,
    rec: 0.35,
    cb: 0.25,
    droop: 0.8,
    cr: 2.0,
    forks: 0,
    crook: 1.6,
    crust: 0.4,
  },
  {
    name: 'rwForkA',
    cls: 'rw',
    d: 0.27,
    h: 17,
    lean: 0.08,
    leanAz: 0,
    cb: 0.28,
    droop: 1.1,
    cr: 3.4,
    forks: 1,
    forkAt: 0.07,
    forkAz: 0,
    sep: 0.5,
    crust: 1.5,
    crook: 1.4,
  },
  {
    name: 'rwForkB',
    cls: 'rw',
    d: 0.22,
    h: 18,
    lean: 0.12,
    leanAz: 0,
    cb: 0.3,
    droop: 1.0,
    cr: 3.0,
    forks: 2,
    forkAt: 0.12,
    forkAz: 0,
    sep: 0.55,
    crust: 1.2,
    low: 1,
    lowY: [1.2, 2.4],
  },
  {
    name: 'rwForkC',
    cls: 'rw',
    d: 0.14,
    h: 13,
    lean: 0.1,
    leanAz: 3.14,
    cb: 0.25,
    droop: 0.7,
    cr: 2.3,
    forks: 1,
    forkAt: 0.1,
    forkAz: 0,
    sep: 0.48,
    crust: 0.5,
  },
  {
    name: 'rwFanA',
    cls: 'rw',
    d: 0.19,
    h: 16,
    stems: 3,
    fan: 1,
    lean: 0.38,
    hold: 0.28,
    rec: 0.3,
    cb: 0.3,
    droop: 1.0,
    cr: 2.2,
    dens: 1.3,
    forks: 0,
    limbs: 0.7,
    crust: 1.1,
  },
  {
    name: 'rwFanB',
    cls: 'rw',
    d: 0.13,
    h: 12.5,
    stems: 4,
    fan: 1,
    lean: 0.42,
    hold: 0.3,
    rec: 0.3,
    cb: 0.25,
    droop: 0.6,
    cr: 1.7,
    dens: 1.2,
    forks: 0,
    limbs: 0.6,
    crust: 0.5,
    scLo: 0.5,
  },
  {
    name: 'rwFanC',
    cls: 'rw',
    d: 0.22,
    h: 17,
    stems: 2,
    fan: 1,
    lean: 0.3,
    hold: 0.3,
    rec: 0.25,
    cb: 0.32,
    droop: 1.1,
    cr: 2.6,
    dens: 1.4,
    forks: 0,
    limbs: 0.8,
    crust: 1.4,
  },
  {
    name: 'rwOldA',
    cls: 'rw',
    d: 0.39,
    h: 18,
    lean: 0.16,
    leanAz: 0,
    cb: 0.26,
    droop: 1.15,
    cr: 4.2,
    forks: 2,
    forkAt: 0.1,
    forkAz: 0,
    sep: 0.6,
    burls: 3,
    crust: 1.8,
    ang: 60,
    limbs: 0.75,
    crook: 2.0,
    low: 2,
    lowY: [1.3, 3.0],
  },
  {
    name: 'rwOldB',
    cls: 'rw',
    d: 0.34,
    h: 19,
    lean: 0.26,
    leanAz: 0,
    hold: 0.4,
    rec: 0.2,
    cb: 0.3,
    droop: 1.1,
    cr: 4.0,
    forks: 1,
    forkAt: 0.2,
    forkAz: 3.14,
    sep: 0.55,
    burls: 2,
    crust: 1.7,
    ang: 58,
    limbs: 0.8,
    crook: 2.0,
    stubs: 2,
  },
  {
    name: 'rwPoleA',
    cls: 'rw',
    d: 0.1,
    h: 11,
    lean: 0.14,
    leanAz: 0,
    cb: 0.22,
    droop: 0.6,
    cr: 1.9,
    forks: 0,
    crust: 0.2,
    low: 1,
    lowY: [1.2, 2.2],
  },
  {
    name: 'rwPoleB',
    cls: 'rw',
    d: 0.12,
    h: 14,
    lean: 0.08,
    leanAz: 0,
    cb: 0.3,
    droop: 0.9,
    cr: 2.0,
    forks: 1,
    forkAt: 0.3,
    forkAz: 0,
    sep: 0.45,
    crust: 0.4,
  },
  {
    name: 'rwWhipA',
    cls: 'rw',
    d: 0.06,
    h: 5.5,
    stems: 3,
    fan: 1,
    lean: 0.4,
    hold: 0.5,
    cb: 0.15,
    droop: 0.1,
    cr: 1.0,
    forks: 0,
    sprayL: 0.7,
    limbs: 0.6,
    tau: 0.6,
  },
  {
    name: 'rwWhipB',
    cls: 'rw',
    d: 0.065,
    h: 6.5,
    lean: 0.2,
    leanAz: 0,
    cb: 0.15,
    droop: 0.2,
    cr: 1.2,
    forks: 0,
    sprayL: 0.7,
    limbs: 0.8,
    tau: 0.6,
    crook: 1.5,
  },
  {
    name: 'rwBow',
    cls: 'rw',
    d: 0.065,
    h: 7,
    lean: 0.15,
    bend: 1.3,
    leanAz: 0,
    cb: 0.3,
    droop: 0.6,
    cr: 1.0,
    forks: 0,
    sprayL: 0.7,
    limbs: 0.8,
    tau: 0.6,
  },
  {
    name: 'rwSnap',
    cls: 'rw',
    d: 0.25,
    h: 16,
    brk: 7,
    lean: 0.18,
    leanAz: 0,
    cb: 0.18,
    droop: 0.9,
    cr: 2.6,
    limbs: 1.1,
    crust: 1.8,
    low: 2,
    lowY: [1.2, 2.6],
  },
].map((s, i) => ({ seed: 101 + i * 37, ...s }));

export const grow = (spec) =>
  spec.sp === 'spruce' ? growSpruce(spec) : spec.sp === 'pine' ? growPine(spec) : growBirch(spec);
