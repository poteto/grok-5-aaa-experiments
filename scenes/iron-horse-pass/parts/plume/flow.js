//
import { schedule, stretches, firing, layoutFull } from './schedule.js';
export function rng(seed) {
  let s = seed >>> 0 || 7;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const vnoise = (x) => {
  const i = Math.floor(x),
    f = x - i,
    u = f * f * (3 - 2 * f);
  return hash(i) * (1 - u) + hash(i + 1) * u;
};

export const KEYS = 24,
  KA = 0.45;
export const keyC = (life) => Math.log(1 + life / KA) / (KEYS - 1);
export const keyAge = (k, c) => KA * (Math.exp(c * k) - 1);
export const NV = 6;
const NAIR = 10; //

const rot = (q, v) => {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]),
    ty = 2 * (z * v[0] - x * v[2]),
    tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
};
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/*                                                                     */
export function makeModes(seed, n, l0, l1, amp) {
  const R = rng(seed),
    m = new Float32Array(n * 8);
  const unit = () => {
    const z = 2 * R() - 1,
      a = R() * 6.2832,
      r = Math.sqrt(1 - z * z);
    return [r * Math.cos(a), z, r * Math.sin(a)];
  };
  let tot = 0;
  const w = [];
  for (let i = 0; i < n; i++) {
    const L = l0 * Math.pow(l1 / l0, i / (n - 1));
    w.push([L, Math.pow(L / l0, 0.15)]);
    tot += w[i][1] ** 2;
  }
  for (let i = 0; i < n; i++) {
    const [L, a] = w[i],
      k = unit();
    let b = unit();
    let c = [k[1] * b[2] - k[2] * b[1], k[2] * b[0] - k[0] * b[2], k[0] * b[1] - k[1] * b[0]];
    const cl = Math.hypot(...c) || 1;
    const kk = 6.2832 / L,
      A = (a / Math.sqrt(tot / 2)) * amp;
    m.set(
      [
        k[0] * kk,
        k[1] * kk,
        k[2] * kk,
        (0.15 + 0.5 * R()) * kk * amp * 2 + 0.05,
        (c[0] / cl) * A,
        (c[1] / cl) * A * 0.8,
        (c[2] / cl) * A,
        R() * 6.2832,
      ],
      i * 8,
    );
  }
  return m;
}

export function sampleHistory(ctx, P) {
  const tr = ctx.train,
    L = ctx.layout;
  const t0 = -Math.min(tr.preroll ?? ctx.physics?.desc?.train?.preroll ?? 8, Math.max(P.life, 4)),
    t1 = (L.DURATION ?? 35) + 0.2;
  const HZ = 240,
    n = Math.ceil((t1 - t0) * HZ) + 1;
  const H = {
    t0,
    t1,
    HZ,
    n,
    pos: new Float32Array(n * 3),
    up: new Float32Array(n * 3),
    fwd: new Float32Array(n * 3),
    beats: new Float64Array(n),
    eff: new Float32Array(n),
    rate: new Float32Array(n),
    slip: new Float32Array(n),
    speed: new Float32Array(n),
  };
  let acc = 0,
    last = 0;
  for (let i = 0; i < n; i++) {
    const t = t0 + i / HZ,
      st = tr.state(t),
      ph = tr.beat ? tr.beat(t) : (st.beats ?? 0) % 1;
    if (i === 0) acc = Number.isFinite(st.beats) ? st.beats : ph;
    else {
      let d = ph - last;
      if (d < -0.5) d += 1;
      if (d > 0.5) d -= 1;
      acc += Math.max(0, d);
    }
    if (Number.isFinite(st.beats) && Math.abs(st.beats - acc) < 0.25) acc = st.beats;
    last = ph;
    H.beats[i] = acc;
    H.pos.set(Array.from(tr.stackAt(t)), i * 3);
    const pose = tr.pose ? tr.pose(0, t) : null,
      q = pose?.quaternion || [0, 0, 0, 1];
    H.up.set(rot(q, [0, 1, 0]), i * 3);
    H.fwd.set(rot(q, [1, 0, 0]), i * 3);
    H.eff[i] = Math.min(1.1, Math.max(0, Number.isFinite(st.effort) ? st.effort : 0.7));
    H.slip[i] = Math.max(0, st.slip ?? 0);
    H.speed[i] = st.speed ?? 5;
    H.rate[i] = st.beatRate ?? -1;
  }
  for (let i = 0; i < n; i++)
    if (H.rate[i] < 0) {
      const a = Math.max(0, i - 12),
        b = Math.min(n - 1, i + 12);
      H.rate[i] = ((H.beats[b] - H.beats[a]) * HZ) / (b - a);
    }
  //
  H.steam = new Float32Array(n);
  H.gas = new Float32Array(n);
  H.soot = new Float32Array(n);
  H.work = new Float32Array(n);
  H.kick = new Float32Array(n);
  H.pulse = new Float32Array(n);
  H.merge = new Float32Array(n);
  //
  H.pull = new Float32Array(n);
  {
    let v = H.eff[0];
    const k = 1 - Math.exp(-1 / HZ / 2.0);
    for (let i = 0; i < n; i++) {
      v += (H.eff[i] - v) * k;
      H.pull[i] = Math.min(1, Math.max(0, (v - 0.3) / 0.6));
    }
  }
  //
  const strong = new Map();
  if (Array.isArray(ctx.physics?.exhaust))
    for (const b of ctx.physics.exhaust)
      if (Number.isFinite(b.strength)) strong.set(b.beat, Math.min(1.4, Math.max(0, b.strength)));
  for (let i = 0; i < n; i++) {
    const sb = strong.get(Math.floor(H.beats[i]));
    if (sb !== undefined) H.eff[i] = sb;
  }
  //
  for (let i = 0; i < n; i++) H.eff[i] = mix(schedule(t0 + i / HZ)[0], H.eff[i], P.follow);
  let lag = 0.5,
    fire = H.eff[0],
    slow = H.eff[0],
    held = H.eff[0],
    base = H.eff[0],
    kick = 0;
  const dt = 1 / HZ;
  const asym = [1.0, 0.86, 1.08, 0.92];
  for (let i = 0; i < n; i++) {
    const t = t0 + i * dt,
      b = H.beats[i],
      k = Math.floor(b),
      ph = b - k,
      rate = Math.max(0.5, H.rate[i]);
    const e = H.eff[i];
    //
    held += (e - held) * (1 - Math.exp(-dt / (e > held ? 0.06 : 0.9)));
    const work = Math.max(smooth(0.3, 0.7, held), smooth(0.5, 2.5, H.slip[i]));
    //
    const jump = smooth(0.3, 0.6, e - base);
    base += (e - base) * (1 - Math.exp(-dt / (e > base ? 1.5 : 3.0)));
    kick = Math.max(Math.min(jump, kick + dt / 0.4), kick * Math.exp(-dt / 2.2));
    H.work[i] = work;
    H.kick[i] = kick * P.kick;
    const merge = Math.max(smooth(1.0, 3.5, H.slip[i]), smooth(9, 14, rate));
    const g =
      (0.5 + 0.5 * asym[((k % 4) + 4) % 4]) *
      (0.88 + 0.24 * hash(k * 1.37)) *
      (0.88 + 0.24 * vnoise(t * 0.7 + 40)) *
      (0.93 + 0.14 * vnoise(t * 2.3 + 60));
    //
    const tp = 0.13 + 0.1 * merge + 0.05 * smooth(4, 9, rate);
    const x = ph / tp,
      sh = Math.pow(x + 1e-4, 1.2) * Math.exp(1.2 * (1 - x)); //
    const norm = Math.min(4.5, 1 / (tp * 2.45));
    const sharp = P.pulse * (1 - merge) * (1 - 0.55 * smooth(4, 8, rate)) * (0.15 + 0.85 * work);
    const pulse = 1 - sharp + sharp * Math.min(sh * norm, 3.2);
    //
    const race = smooth(0.5, 3, H.slip[i]);
    const drive = Math.max(Math.pow(Math.max(e, P.floorE * smooth(0.02, 0.15, e)), 1.1), 0.7 * race);
    const mean =
      (P.flow * Math.pow(drive, 0.75) * Math.pow(rate / 5, 0.4) * (1 + 0.2 * race) + 0.3) * (0.9 + 0.1 * work);
    const st = mean * pulse * g;
    lag += (mean - lag) * (1 - Math.exp(-dt / 0.07));
    fire += (e - fire) * (1 - Math.exp(-dt / 3));
    slow += (e - slow) * (1 - Math.exp(-dt / 6));
    const gas = 0.25 + 0.8 * lag + 0.8 * st;
    H.steam[i] = st;
    H.gas[i] = gas;
    H.pulse[i] = Math.min(1, sh * 1.15) * Math.min(1, sharp / 0.7) + merge * 0.4;
    H.merge[i] = merge;
    const transient = Math.max(0, e - slow) * 1.5;
    H.soot[i] =
      Math.min(
        8,
        (0.25 + 0.9 * Math.max(fire, 0.9 * e) + 0.5 * transient) *
          (0.75 + 0.8 * P.burst * smooth(0.4, 0.8, vnoise(t * 0.3 + 3.3))) +
          5.0 * H.kick[i],
      ) *
      (0.7 + 0.3 * work) *
      (0.8 + 0.4 * vnoise(t * 3.1 + 9.1));
  }
  return H;
}

/*                                                                                            */
export function worldWind(ctx) {
  let F = ctx.physics?.wind;
  if (!F?.mean && ctx.layout.makeWind) F = ctx.layout.makeWind(ctx.layout.WIND);
  if (F?.mean)
    return {
      mean: Array.from(F.mean).slice(0, 3),
      shared: true,
      at: (x, y, z, t, h) => Array.from(F.atHeight ? F.atHeight(x, z, h, t, [0, 0, 0]) : F.at(x, y, z, t, h)),
    };
  const d = ctx.layout.WIND || [0.4, 0, 0.9],
    l = Math.hypot(d[0], d[2]) || 1,
    m = [(d[0] / l) * 3.5, 0, (d[2] / l) * 3.5];
  return {
    mean: m,
    shared: false,
    at: (x, y, z, t, h) => {
      const k = Math.pow(Math.max(1, h) / 10, 0.2);
      return [m[0] * k, 0, m[2] * k];
    },
  };
}

export function simulate(ctx, H, P) {
  const wind = worldWind(ctx);
  const W = wind.mean,
    wspd = Math.hypot(W[0], W[2]) || 0.01;
  const c = keyC(P.life),
    ages = Array.from({ length: KEYS }, (_, k) => keyAge(k, c));
  const modes = makeModes(11, 8, 30, 6, P.meander * (0.6 + 0.25 * wspd));
  const ground = ctx.terrain?.heightAt ? (x, z) => ctx.terrain.heightAt(x, z) : null;
  //
  const SN = 4096,
    sinT = Float32Array.from({ length: SN + 1 }, (_, i) => Math.sin((i / SN) * 6.283185307));
  const fsin = (x) => {
    const q = x * (SN / 6.283185307);
    const i = Math.floor(q);
    return sinT[i & (SN - 1)];
  };
  const meander = (x, y, z, t, o) => {
    let a = 0,
      b = 0,
      e = 0;
    x -= W[0] * t;
    z -= W[2] * t;
    for (let i = 0; i < modes.length; i += 8) {
      const s = fsin(modes[i] * x + modes[i + 1] * y + modes[i + 2] * z + modes[i + 3] * t + modes[i + 7]);
      a += modes[i + 4] * s;
      b += modes[i + 5] * s;
      e += modes[i + 6] * s;
    }
    o[0] = a;
    o[1] = b;
    o[2] = e;
  };
  //
  const slugs = [];
  let i0 = 0,
    mS = 0,
    mG = 0,
    mK = 0,
    mP = 0;
  const dt = 1 / H.HZ;
  const G = P.perBeat;
  let nextPh = Math.floor(H.beats[0] * G) / G + 1 / G;
  for (let i = 0; i < H.n; i++) {
    mS += H.steam[i] * dt;
    mG += H.gas[i] * dt;
    mK += H.gas[i] * H.soot[i] * dt;
    mP = Math.max(mP, H.pulse[i]);
    if ((H.beats[i] >= nextPh && (i - i0) * dt > 0.04) || (i - i0) * dt > 0.1) {
      const span = Math.max(1, i - i0) * dt,
        mid = (i + i0 + 1) >> 1;
      slugs.push({
        i: mid,
        t: H.t0 + mid * dt,
        span,
        steam: mS,
        gas: mG,
        soot: mK,
        pulse: mP,
        beat: Math.floor(H.beats[i] - 1e-6),
        grp: H.eff[mid] < 0.1 ? Math.floor(H.beats[mid]) + 0.5 : Math.floor(H.beats[mid] + 0.35),
      });
      nextPh = (Math.floor(H.beats[i] * G) + 1) / G;
      i0 = i;
      mS = mG = mK = mP = 0;
    }
  }
  const N = slugs.length;
  const R = rng(5);
  let airC = null,
    airT = 0;
  const Z = stretches(P.take, H.t0, H.t1),
    fire = firing(P.take, H.t0, H.t1);
  for (const s of slugs) {
    const j = s.i * 3;
    s.x0 = [H.pos[j], H.pos[j + 1], H.pos[j + 2]];
    s.p = s.x0.slice();
    s.up = [H.up[j], H.up[j + 1], H.up[j + 2]];
    s.fw = [H.fwd[j], H.fwd[j + 1], H.fwd[j + 2]];
    const sp = H.speed[s.i],
      mass = s.steam + s.gas,
      flow = mass / s.span; //
    s.flow = flow;
    s.water = s.steam / mass;
    const ee = Math.max(H.eff[s.i], 0.7 * H.merge[s.i], P.floorE * smooth(0.02, 0.15, H.eff[s.i]));
    //
    s.work = Math.max(H.work[s.i], P.draught * smooth(0.02, 0.15, H.eff[s.i]));
    s.kick = Math.min(1.5, H.kick[s.i]);
    const bv = 1 + P.beatV * (hash(s.beat * 0.731 + 5) - 0.5) * 2;
    const zl = Z.lift(s.t) * 0.75 + Z.lift2(s.t) * 0.4,
      zs = Z.size(s.t),
      hard = smooth(0.4, 1.0, ee);
    const slowv = 1 + P.vary * zl;
    s.hard = hard;
    s.swell = zs * 0.7 + 0.6 * zl;
    const sc_ = schedule(s.t),
      pl = H.pull[s.i];
    s.pull = pl;
    sc_[1] *= mix(P.pullL0, P.pullL1, pl);
    sc_[2] *= mix(P.pullF0, P.pullF1, pl);
    s.full = sc_[2];
    s.last = sc_[1];
    s.gapF = layoutFull(s.t);
    s.nearW = Math.max(1, s.gapF / Math.max(sc_[2], 0.5));
    s.lifeK = (1 + P.lifeV * Z.life(s.t) + 0.12 * zs) * sc_[1];
    //
    const fz = fire(s.t);
    s.burstS = sc_[3] * fz[0];
    s.thinS = sc_[4] * fz[1];
    //
    s.lifeK *= 1 - P.sagLife * s.thinS;
    //
    //
    s.fullK = P.fullK * smooth(0.7, 0.9, s.full);
    s.fate = P.fateK * Z.fate(s.t) * mix(0.5, 1.0, s.fullK);
    s.ee = ee;
    s.gain = bv;
    //
    const u =
      mix(P.uidle, P.umin + (P.umax - P.umin) * hard, s.work) *
      (1 + 0.3 * P.vary * zl) *
      (1 + P.surgeK * s.kick) *
      s.gain;
    const sg = P.surge;
    const u1 = u * (1 - sg + sg * (0.6 + 0.9 * s.pulse));
    const bj = [vnoise(s.t * 1.7 + 1) - 0.5, 0, vnoise(s.t * 1.3 + 7) - 0.5];
    s.u0 = u1;
    s.v = [0, 1, 2].map((a) => s.fw[a] * sp + s.up[a] * u1 + bj[a] * 0.03 * u1);
    s.r = P.bore * 1.15;
    s.r0 = s.r;
    s.m = 1;
    //
    s.buoy = ((9.81 * P.heat) / 278) * slowv * mix(0.72, 1.08, hard) * (1 - 0.5 * (1 - s.work)) * (1 + 0.15 * s.kick);
    s.ent = P.ent * (1 + P.sizeV * s.swell) * mix(0.85, 1.05, hard) * (0.6 + 0.4 * s.work) * (1 + 0.1 * s.kick);
    s.kd = P.drag;
    s.spd = sp;
    //
    if (airC && s.t - airT < 0.2) {
      s.air = airC;
      s.nk = 0;
    } else {
      s.air = [];
      const gy = ground ? ground(s.x0[0], s.x0[2]) : s.x0[1] - 5,
        h0 = Math.min(20, Math.max(4, Number.isFinite(gy) ? s.x0[1] - gy : 5));
      for (let q = 0; q <= NAIR; q++) {
        const a = (q * P.life) / NAIR,
          up = 7 * (1 - Math.exp(-a / 2.5));
        const w = wind.at(s.x0[0] + W[0] * a, s.x0[1] + up, s.x0[2] + W[2] * a, s.t + a, Math.min(24, h0 + up));
        s.air.push([mix(W[0], w[0], 0.8), w[1] * 0.2, mix(W[2], w[2], 0.8)]);
      }
      airC = s.air;
      airT = s.t;
    }
    s.nk = 0;
    //
    let cx = s.v[0] - s.air[0][0],
      cz = s.v[2] - s.air[0][2];
    let cl = Math.hypot(cx, cz);
    if (cl < 0.5) {
      cx = s.fw[0];
      cz = s.fw[2];
      cl = Math.hypot(cx, cz) || 1;
    }
    s.rel = Math.max(2.5, Math.hypot(s.v[0] - W[0], s.v[2] - W[2]));
    s.e2 = [cx / cl, 0, cz / cl];
    s.e1 = [-s.e2[2], 0, s.e2[0]];
  }
  //
  for (let n = 0; n < N; n++) {
    let m = 0,
      k = 0,
      w = 0;
    let gm = 0;
    for (let j = Math.max(0, n - 12); j < Math.min(N, n + 13); j++) {
      const o = slugs[j],
        g = (1.002 - Math.abs(o.work - slugs[n].work)) * Math.exp(-(((o.t - slugs[n].t) / 0.25) ** 2));
      gm += g * o.gas;
      m += g * (o.steam + o.gas) * (0.4 + 1.6 * o.water);
      k += g * o.soot;
      w += g * o.span;
    }
    slugs[n].rate = m / w;
    slugs[n].krate = k / w;
    slugs[n].kmean = k / Math.max(gm, 1e-9);
  }
  const keys = new Float32Array(N * KEYS * 8);
  const store = (n, k) => {
    const s = slugs[n],
      o = (n * KEYS + k) * 8;
    keys.set([s.p[0], s.p[1], s.p[2], s.r, s.v[0], s.v[1], s.v[2], s.m], o);
  };
  //
  const groups = [];
  {
    let a = 0;
    const key = (n) => slugs[n].grp;
    for (let n = 1; n <= N; n++) {
      if (
        n === N ||
        (key(n) !== key(a) && (n - a >= 2 || Math.abs(slugs[n].work - slugs[a].work) > 0.5)) ||
        n - a >= 2 * G
      ) {
        groups.push({ a, b: n });
        a = n;
      }
    }
  }
  groups.forEach((g, gi) => {
    for (let n = g.a; n < g.b; n++) slugs[n].g = gi;
    g.c = g.a;
    for (let n = g.a; n < g.b; n++) if (slugs[n].flow > slugs[g.c].flow) g.c = n;
    let fl = 0;
    for (let n = g.a; n < g.b; n++) fl += slugs[n].steam + slugs[n].gas;
    g.mass = fl;
    g.t0 = slugs[g.a].t;
  });
  //
  //
  const vkeys = new Float32Array(groups.length * KEYS * NV * 8);
  for (const g of groups) {
    const s = slugs[g.c],
      u = s.u0;
    g.el = [];
    g.nk = 0;
    g.size = 0.85 + 0.35 * hash(s.g * 3.7 + 1);
    g.gam = P.gam * u * (0.5 + 1.0 * R());
    g.tilt = (R() - 0.5) * 0.6;
    g.spin = (R() - 0.5) * 0.8;
    g.imb = (R() - 0.5) * 0.7;
    const ph0 = R() * 6.283;
    for (let e = 0; e < NV; e++)
      g.el.push({
        th: ph0 + (e / NV) * 6.2832,
        d: [0, 0, 0],
        a: [0, 0, 0],
        o: [0, 0, 0],
        w: 0.7 + 0.6 * R(),
        core: 0.3,
        j: [R() - 0.5, R() - 0.5, R() - 0.5],
      });
  }
  const ind = (el, x, y, z, o) => {
    //
    let X = 0,
      Y = 0,
      Z = 0;
    for (let i = 0; i < el.length; i++) {
      const e = el[i];
      const rx = x - e.o[0],
        ry = y - e.o[1],
        rz = z - e.o[2];
      const d2 = rx * rx + ry * ry + rz * rz + e.core * e.core;
      const k = 0.0795775 / (d2 * Math.sqrt(d2));
      const a = e.a;
      X += (a[1] * rz - a[2] * ry) * k;
      Y += (a[2] * rx - a[0] * rz) * k;
      Z += (a[0] * ry - a[1] * rx) * k;
    }
    o[0] = X;
    o[1] = Y;
    o[2] = Z;
    return o;
  };
  const NBL = [],
    mo = [0, 0, 0],
    io = [0, 0, 0],
    io2 = [0, 0, 0];
  const step = 1 / 60;
  let first = 0,
    born = 0;
  const T1 = H.t1 + 0.1;
  const vel = new Float32Array(N * 3),
    pos = new Float32Array(N * 3);
  for (let t = H.t0; t <= T1; t += step) {
    while (born < N && slugs[born].t <= t) born++;
    while (first < born && t - slugs[first].t > P.life + step) first++;
    const hi = Math.min(H.n - 1, Math.max(0, Math.round((t - H.t0) * H.HZ))) * 3;
    carry(slugs, H, P, meander, mo, vel, pos, first, born, hi, t, step);
    //
    const tick = Math.round((t - H.t0) / step),
      vstep = step * 3;
    if (born > first && tick % 3 === 0)
      for (let gi = slugs[first].g; gi <= slugs[born - 1].g; gi++) {
        const g = groups[gi],
          s = slugs[Math.min(g.c, born - 1)],
          a = t - g.t0;
        if (a > 2.7) continue;
        const r = s.r;
        //
        const tiltA = g.tilt * 0.5 + 0.9 * smooth(0, 0.5, a) * Math.min(1, Math.hypot(s.v[0], s.v[2]) / 3 + 0.6);
        let ax = [
          -s.e2[0] * Math.sin(tiltA) + s.e1[0] * g.tilt,
          Math.cos(tiltA),
          -s.e2[2] * Math.sin(tiltA) + s.e1[2] * g.tilt,
        ];
        const al = Math.hypot(...ax);
        ax = ax.map((v) => v / al);
        let b1 = [
          ax[1] * s.e2[2] - ax[2] * s.e2[1],
          ax[2] * s.e2[0] - ax[0] * s.e2[2],
          ax[0] * s.e2[1] - ax[1] * s.e2[0],
        ];
        const bl = Math.hypot(...b1);
        b1 = b1.map((v) => v / bl);
        const b2 = [ax[1] * b1[2] - ax[2] * b1[1], ax[2] * b1[0] - ax[0] * b1[2], ax[0] * b1[1] - ax[1] * b1[0]];
        const brk = smooth(0.04, 0.45, a);
        const decay = Math.exp(-a / P.vlife) * 0.85 + 0.15 * Math.exp(-a / 6);
        const Rr = r * 0.62,
          len = (6.2832 * Rr) / NV,
          gam = (g.gam * decay) / Math.sqrt(1 + a * 2);
        //
        const pa = [-s.e2[0] * 0.95, 0.3 * (1 - brk * 0.7), -s.e2[2] * 0.95];
        //
        const cy = s.e2[2] * s.e1[0] - s.e2[0] * s.e1[2],
          pd = pa[0] * s.e2[0] + pa[2] * s.e2[2] > 0 ? 1 : -1;
        for (const e of g.el) {
          const th = e.th + g.spin * a * 0.5,
            cth = Math.cos(th),
            sth = Math.sin(th);
          const rad = [b1[0] * cth + b2[0] * sth, b1[1] * cth + b2[1] * sth, b1[2] * cth + b2[2] * sth];
          const tan = [
            ax[1] * rad[2] - ax[2] * rad[1],
            ax[2] * rad[0] - ax[0] * rad[2],
            ax[0] * rad[1] - ax[1] * rad[0],
          ];
          const side = rad[0] * s.e1[0] + rad[2] * s.e1[2],
            sg = side >= 0 ? 1 : -1,
            pw = (-sg * cy > 0 ? 1 : -1) * pd;
          const lat_ = sg * Rr * (0.6 + 0.4 * Math.abs(side)),
            lon_ = (rad[0] * s.e2[0] + rad[2] * s.e2[2]) * Rr * 1.2;
          const k1 = gam * len * e.w,
            k2 = pw * (0.35 + 0.65 * Math.abs(side)) * P.pair * (1 + sg * g.imb) * 1.6;
          for (let d = 0; d < 3; d++) {
            const pp = s.e1[d] * lat_ + pa[d] * lon_ + (d === 1 ? 0.1 * Rr : 0) + e.j[d] * Rr * 0.8;
            e.o[d] = mix(rad[d] * Rr, pp, brk) + e.d[d];
            e.a[d] = k1 * mix(tan[d], pa[d] * k2, brk);
          }
          e.core = Rr * (0.7 + 0.3 * brk);
        }
        //
        ind(g.el, 0, 0, 0, io2);
        NBL.length = 0;
        for (const o of [groups[gi - 1], groups[gi + 1]]) {
          if (!o || o.c >= born || t - o.t0 > P.life) continue;
          const so = slugs[o.c],
            dx = so.p[0] - s.p[0],
            dy = so.p[1] - s.p[1],
            dz = so.p[2] - s.p[2];
          if (dx * dx + dy * dy + dz * dz <= 16 * r * r + 4) NBL.push(o, dx, dy, dz);
        }
        for (const e of g.el) {
          ind(g.el, e.o[0], e.o[1], e.o[2], io);
          for (let d = 0; d < 3; d++) {
            e.d[d] += (io[d] - io2[d]) * vstep * 0.6;
            e.d[d] *= 1 - 0.3 * vstep;
          }
          for (let q = 0; q < NBL.length; q += 4) {
            const o = NBL[q],
              dx = NBL[q + 1],
              dy = NBL[q + 2],
              dz = NBL[q + 3];
            ind(o.el, e.o[0] - dx, e.o[1] - dy, e.o[2] - dz, io);
            for (let d = 0; d < 3; d++) e.d[d] += io[d] * vstep * 0.5;
          }
          const dl = Math.hypot(...e.d);
          if (dl > r * 0.6) for (let d = 0; d < 3; d++) e.d[d] *= (r * 0.6) / dl;
        }
        //
        const prev = groups[gi - 1];
        if (prev && t - prev.t0 < 4) {
          const so = slugs[prev.c];
          ind(prev.el, s.p[0] - so.p[0], s.p[1] - so.p[1], s.p[2] - so.p[2], io);
          const il = Math.hypot(...io),
            k = Math.min(1, 2 / (il + 1e-6)) * 0.15 * vstep;
          for (let n = g.a; n < Math.min(g.b, born); n++) for (let d = 0; d < 3; d++) slugs[n].p[d] += io[d] * k;
        }
        while (g.nk < KEYS && ages[g.nk] <= a + vstep * 0.5) {
          let o = (gi * KEYS + g.nk) * NV * 8;
          for (const e of g.el) {
            vkeys.set([e.o[0], e.o[1], e.o[2], e.core, e.a[0], e.a[1], e.a[2], 0.75 * brk], o);
            o += 8;
          }
          g.nk++;
        }
      }
    for (let n = first; n < born; n++) {
      const s = slugs[n],
        a = t - s.t;
      while (s.nk < KEYS && ages[s.nk] <= a + step) store(n, s.nk++);
      s.p[0] += s.v[0] * step;
      s.p[1] += s.v[1] * step;
      s.p[2] += s.v[2] * step;
    }
  }
  //
  for (let n = 0; n < N; n++) {
    const s = slugs[n],
      kz = s.ent / P.ent;
    for (let k = 0; k < KEYS; k++) {
      const a = ages[k],
        o = (n * KEYS + k) * 8 + 3;
      const r =
        P.bore * 1.15 +
        kz *
          (P.col * (1 - Math.exp(-a / 0.45)) +
            (P.open2 * (0.3 * smooth(0.2, 0.2 + 2 * P.openT, a) + 0.55 * (1 - Math.exp(-a / P.openT))) +
              P.spread2 * Math.sqrt(a) +
              0.02 * a +
              P.spreadL * Math.max(0, a - 2.5)) *
              s.full +
            P.fast * smooth(0.9, 1.3, s.full) * (1 - Math.exp(-a / 0.5))); //
      const rF =
        P.bore * 1.15 +
        kz *
          (P.col * (1 - Math.exp(-a / 0.45)) +
            (P.open2 * 0.75 * P.openF * (1 - Math.exp(-a / P.openFT)) +
              P.spread2 * Math.sqrt(a) +
              0.02 * a +
              1.2 * P.spreadL * Math.max(0, a - 2.0)) *
              s.full +
            P.fast * smooth(0.9, 1.3, s.full) * (1 - Math.exp(-a / 0.6)));
      keys[o] = mix(keys[o], mix(r, rF, s.fullK), P.shapeK); //
      const ca = Math.max(0, a - P.climb0);
      keys[o - 2] += P.climb * s.work * (1 + 0.5 * s.swell) * 20 * (1 - Math.exp(-ca / 20)) * smooth(0, 2.0, ca);
    }
  }
  for (let n = 0; n < N; n++)
    for (let k = Math.max(1, slugs[n].nk); k < KEYS; k++)
      keys.copyWithin((n * KEYS + k) * 8, (n * KEYS + k - 1) * 8, (n * KEYS + k) * 8);
  groups.forEach((g, gi) => {
    const S = NV * 8;
    for (let k = Math.max(1, g.nk); k < KEYS; k++)
      vkeys.copyWithin((gi * KEYS + k) * S, (gi * KEYS + k - 1) * S, (gi * KEYS + k) * S);
  });
  return { slugs, groups, keys, vkeys, c, ages, W };
}
//
function carry(slugs, H, P, meander, mo, vel, pos, first, born, hi, t, step) {
  const sp = H.speed[hi / 3],
    dt_ = step;
  for (let n = first; n < born; n++) {
    const s = slugs[n],
      a = t - s.t;
    const qf = Math.min(NAIR - 0.001, (a / P.life) * NAIR),
      qi = qf | 0,
      qu = qf - qi;
    const A0 = s.air[qi],
      A1 = s.air[qi + 1];
    const shear = 0.85 + 0.3 * smooth(0, 10, s.p[1] - s.x0[1]);
    meander(s.p[0], s.p[1], s.p[2], t, mo);
    const mw = smooth(0, 0.6, a);
    let wv = 0,
      wd = 0;
    const rx = s.p[0] - H.pos[hi],
      ry = s.p[1] - H.pos[hi + 1],
      rz = s.p[2] - H.pos[hi + 2];
    const back = -(rx * H.fwd[hi] + rz * H.fwd[hi + 2]),
      lat = Math.abs(-rx * H.fwd[hi + 2] + rz * H.fwd[hi]);
    if (back > -2 && back < 120 && lat < 3 && ry < 1.5) {
      const f = (1 - smooth(0.8, 3, lat)) * (1 - smooth(-0.8, 1.5, ry)) * smooth(-2, 1, back);
      wv = 0.25 * sp * f;
      wd = -0.06 * sp * f;
    }
    const ax = mix(A0[0], A1[0], qu) * shear + mo[0] * mw + H.fwd[hi] * wv,
      ay = mix(A0[1], A1[1], qu) + mo[1] * mw + wd,
      az = mix(A0[2], A1[2], qu) * shear + mo[2] * mw + H.fwd[hi + 2] * wv;
    const vx = s.v[0] - ax,
      vy = s.v[1] - ay,
      vz = s.v[2] - az,
      hor = Math.sqrt(vx * vx + vz * vz);
    //
    const lay = s.rel;
    const g_ =
      P.alpha * Math.abs(vy) +
      P.beta * hor * (0.6 + 0.6 * s.ee) +
      (P.diff * (0.1 + (0.9 * Math.min(lay, 9)) / 6.5) * (1 + P.early * Math.exp(-a / 0.9)) * 1 + P.late * a) /
        (0.7 + P.taperG * s.r);
    const r1 = s.r + s.ent * g_ * dt_;
    s.m *= (r1 / s.r) * (r1 / s.r);
    s.r = r1;
    //
    const lift = s.buoy * (0.75 + (0.25 * lay) / 6.5) * Math.exp(-a / P.buoyT) * smooth(0, 0.25, a);
    //
    const inv = Math.exp(-s.kd * (0.4 + 1.3 * Math.exp(-a / 0.35)) * dt_);
    const invh = Math.exp(-P.hdrag * (1.0 + 1.6 * (1 - smooth(0, 0.3, a))) * dt_);
    s.v[0] = ax + vx * invh;
    s.v[1] = ay + vy * inv + lift * dt_;
    s.v[2] = az + vz * invh;
    const vf = 0.1 + 0.2 * s.work;
    if (s.v[1] < vf) s.v[1] += (vf - s.v[1]) * Math.min(1, 4 * dt_);
  }
  //
  for (let n = first; n < born; n++) {
    const v = slugs[n].v;
    vel[n * 3] = v[0];
    vel[n * 3 + 1] = v[1];
    vel[n * 3 + 2] = v[2];
  }
  for (let n = first; n < born; n++) {
    const p = slugs[n].p;
    pos[n * 3] = p[0];
    pos[n * 3 + 1] = p[1];
    pos[n * 3 + 2] = p[2];
  }
  const W2 = 3;
  for (let n = first + W2; n < born - W2; n++) {
    const s = slugs[n],
      a = t - s.t,
      w = smooth(0.15, 1.2, a) * (1 - 0.4 * Math.min(1, s.kick) * (1 - smooth(0.8, 2, a))),
      k = Math.min(0.6, (P.couple0 + 16 * w) * P.couple * step),
      kp = Math.min(0.3, 14 * w * P.couple * step);
    for (let d = 0; d < 3; d++) {
      const i = n * 3 + d;
      s.v[d] += k * ((vel[i - 3] + vel[i + 3] + vel[i - 9] + vel[i + 9]) * 0.25 - vel[i]);
      s.p[d] += kp * ((pos[i - 3] + pos[i + 3] + pos[i - 9] + pos[i + 9]) * 0.25 - pos[i]);
    }
  }
}
const mix = (a, b, t) => a + (b - a) * t;

/* 
                                                                                                   
                                                                                                                                         
 */
export const ROLL_RATE = 9;
export function shedRolls(S, P) {
  const R = rng(91),
    { slugs } = S,
    N = slugs.length;
  const t0 = slugs[0].t,
    t1 = slugs[N - 1].t;
  const count = Math.ceil((t1 - t0) * ROLL_RATE) + 1,
    out = new Float32Array(count * 12);
  let n = 0;
  const unit = () => [R() + R() + R() - 1.5, R() + R() + R() - 1.5, R() + R() + R() - 1.5].map((v) => v / 1.5);
  const nrm = (v) => {
    const l = Math.hypot(...v) || 1;
    return v.map((x) => x / l);
  };
  for (let i = 0; i < count; i++) {
    const t = t0 + (i + R()) / ROLL_RATE;
    while (n < N - 1 && slugs[n].t < t) n++;
    const s = slugs[n],
      kind = i % 3,
      j = unit();
    const top = [-s.e2[2], 0, s.e2[0]]; //
    let off, ax, size, w, a0, span;
    if (kind === 0) {
      //
      off = [0, 1, 2].map((d) => (d === 1 ? 0.45 + 0.4 * R() : s.e1[d] * j[d] * 1.5));
      ax = nrm([0, 1, 2].map((d) => P.rollSign * top[d] + j[d] * 1.0));
      size = 0.4 + 0.25 * R();
      w = P.roll * (0.6 + 0.8 * R());
      a0 = 0.08 + 0.7 * R();
      span = 0.6 + 0.8 * R();
    } else if (kind === 1) {
      //
      off = j.map((v) => v * 1.8);
      ax = nrm(unit());
      size = 0.4 + 0.2 * R();
      w = P.roll * 0.6 * (0.6 + 0.8 * R());
      a0 = 0.8 + 2.4 * R();
      span = 1.5 + 2 * R();
    } else {
      //
      const sg = R() < 0.5 ? -1 : 1;
      off = [0, 1, 2].map((d) => (d === 1 ? -0.3 - 0.5 * R() : s.e1[d] * sg * 0.7 * R() - s.e2[d] * 0.2));
      ax = nrm([0, 1, 2].map((d) => -P.rollSign * top[d] + j[d] * 1.2));
      size = 0.35 + 0.25 * R();
      w = P.roll * (0.6 + 0.8 * R());
      a0 = 0.1 + 1.2 * R();
      span = 0.7 + 1.0 * R();
    }
    w = Math.min(w, 2.6 / span); //
    out.set([...off, size, ax[0] * w, ax[1] * w, ax[2] * w, span, a0, n, s.t, 0], i * 12);
  }
  return { data: out, count, t0 };
}
