import { Support, sinkFor, ploughPressure, yieldPressure, bulbDepth } from './ground.js';
import { G, clamp, lerp, smooth } from './util.js';
import defs from './materials-locomotion.js';

const params = (ground) => {
  ground.world.materials.extend(defs);
  return ground.world.materials.get('locomotion');
};
const rigid = (ground, M) => ground.world.switches['ground.yield'] === false || M.strength >= 1e6;

function legOf(l, i, legs, mass, P, ground) {
  const n = legs.length,
    xs = legs.map((q) => q.hip?.[0] ?? 0),
    mx = xs.reduce((a, b) => a + b, 0) / n;
  const x = l.hip?.[0] ?? 0,
    girdle = l.girdle ?? (x >= mx ? 'fore' : 'hind');
  const nf = legs.filter((q) => (q.girdle ?? ((q.hip?.[0] ?? 0) >= mx ? 'fore' : 'hind')) === 'fore').length;
  const fs = ground.world.materials.get('body').foreShare;
  const share = l.share ?? (nf === 0 || nf === n ? 1 : girdle === 'fore' ? (fs * n) / nf : ((1 - fs) * n) / (n - nf));
  const length = l.length ?? 0.35,
    area = l.area ?? (mass * G) / n / ground.world.materials.get('body').footload;
  const r = Math.sqrt(area / Math.PI);
  return {
    ...l,
    index: i,
    name: l.name ?? 'leg' + i,
    hip: l.hip || [0, 0, 0],
    girdle,
    share,
    length,
    area,
    r,
    aspect: l.aspect ?? 1.2,
    shank: l.shank ?? 0.8 * r,
    mass: l.mass ?? P.legMass * mass,
    body: mass,
  };
}

export function probeSink(ground, x, z, load, area = 0.0025) {
  const s = {};
  ground.matAt(x, z, s);
  const p = load / area;
  if (rigid(ground, s.mat) || (s.mat.crust > 0 && p <= s.mat.crust * s.gain)) return 0;
  return sinkFor(s.mat, p, s.gain, Math.sqrt(area / Math.PI));
}

export function compactWork(M, gain, area, r, zf, z0 = 0) {
  if (!(zf > z0)) return 0;
  const Lb = bulbDepth(M, r),
    N = 12,
    dz = (zf - z0) / N;
  let w = 0;
  for (let i = 0; i < N; i++) w += yieldPressure(M, z0 + (i + 0.5) * dz, gain, Lb) * area * dz;
  return w;
}

export const SWING_N = 24;
export function swingProfile(y0, y1, apex, width = 0.5, warp = 0.5, o = {}) {
  const move = (o.move ||= new Float64Array(SWING_N + 1)),
    y = (o.y ||= new Float64Array(SWING_N + 1)),
    lift = (o.lift ||= new Float64Array(SWING_N + 1));
  const a = 0.04 + 0.9 * (0.5 - width);
  for (let i = 0; i <= SWING_N; i++) {
    const u = i / SWING_N,
      q = u < warp ? (0.5 * u) / warp : 0.5 + (0.5 * (u - warp)) / (1 - warp),
      m = (move[i] = smooth(a, 1 - a, q));
    y[i] = q < 0.5 ? lerp(y0, apex, smooth(0, width, q)) : lerp(apex, y1, smooth(1 - width, 1, q));
    lift[i] = y[i] - lerp(y0, y1, m);
  }
  return o;
}
export function tableAt(T, u) {
  const n = T.length - 1,
    f = clamp(u, 0, 1) * n,
    i = Math.min(n - 1, Math.floor(f));
  return T[i] + (T[i + 1] - T[i]) * (f - i);
}
const topAt = (env, u) => env[Math.min(env.length - 1, Math.floor(u * env.length))];

const foldWork = (P, leg, rise) =>
  leg.body *
  G *
  P.foldCost *
  Math.pow(rise / ((P.gaitChangeRel + 0.5 * P.nominalClear) * (leg.foldLength ?? leg.length)), P.foldExp) *
  leg.length;

function swingCost(P, leg, env, y0, dist, dur, apex, prof, snow) {
  const L = leg.length,
    N = SWING_N,
    rise = Math.max(0, apex - y0);
  const liftW = (leg.mass + snow) * G * rise,
    foldW = foldWork(P, leg, rise);
  let ploughW = 0;
  for (let i = 1; i <= N; i++) {
    const u0 = prof.move[i - 1],
      u1 = prof.move[i],
      dm = u1 - u0;
    if (dm <= 1e-6) continue;
    const um = 0.5 * (u0 + u1),
      e = topAt(env, um);
    if (!e.M) continue;
    const d = e.top - 0.5 * (prof.y[i - 1] + prof.y[i]);
    if (d <= 0) continue;
    const along = um * dist,
      open = smooth(0.5 * leg.r, 1.5 * leg.r, Math.min(along, dist - along));
    if (open <= 0) continue;
    const dx = dm * dist,
      v = (dx * N) / dur,
      top = P.shankTop * L;
    const d1 = Math.min(d, 1.2 * leg.r),
      d2 = Math.max(0, Math.min(d, top) - d1),
      d3 = Math.max(0, d - top);
    let F = 2 * leg.r * d1 * ploughPressure(e.M, d - 0.5 * d1, v, e.gain);
    if (d2 > 0) F += 2 * leg.shank * d2 * ploughPressure(e.M, d - d1 - 0.5 * d2, v, e.gain);
    if (d3 > 0) F += 2 * P.thigh * leg.shank * d3 * ploughPressure(e.M, 0.5 * d3, v, e.gain);
    ploughW += open * F * e.M.shape * dx;
  }
  return { liftW, foldW, ploughW, cost: liftW + foldW + P.ploughWeight * ploughW };
}

function searchSwing(P, leg, env, y0, y1, dist, dur, clear, snow, fine = true, maxApex = Infinity) {
  let surf = -Infinity;
  for (const e of env) surf = Math.max(surf, e.top);
  const c0 = clear * clamp(dist / (0.5 * leg.length), 0.4, 1);
  const lo = Math.max(y0, y1),
    low = Math.max(lo, y0 + 0.5 * c0),
    hi = Math.max(low, Math.min(maxApex, Math.max(surf, lo) + c0)),
    base = y0;
  let press = 0;
  for (const e of env) press += (e.M ? ploughPressure(e.M, 0.01, dist / dur, e.gain) : 3000) / env.length;
  const prof = {};
  let best = null;
  const toy = 0.01 * leg.mass * G * leg.length;
  const tryIt = (apex, width, warp) => {
    swingProfile(y0, y1, apex, width, warp, prof);
    const c = swingCost(P, leg, env, y0, dist, dur, apex, prof, snow);
    const gap = Math.max(0, Math.min(c0, surf + c0 - apex)),
      skim = P.ploughWeight * P.skim * 2 * leg.r * gap * dist * press;
    const rank = c.cost + skim + toy * (Math.abs(width - 0.5) * 4 + Math.abs(warp - 0.5) * 4);
    if (!best || rank < best.rank) best = { ...c, rank, apex, width, warp };
  };
  const K = hi - low > 0.004 ? 12 : 0,
    st = K ? (hi - low) / K : 0,
    mid = Math.min(hi, low + (K ? 0 : c0));
  for (let k = 0; k <= K; k++) {
    tryIt(mid + k * st, K ? 0.35 : 0.5, 0.5);
    if (K && fine) tryIt(mid + k * st, 0.5, 0.5);
  }
  if (K) {
    const a0 = best.apex;
    for (const w of fine ? [0.2, 0.28, 0.35, 0.42, 0.5] : [0.25, 0.35])
      for (const d of [-0.5, 0, 0.5]) tryIt(clamp(a0 + d * st, low, hi), w, 0.5);
    if (fine) {
      const b = best;
      tryIt(b.apex, b.width, 0.4);
      tryIt(b.apex, b.width, 0.6);
    }
  }
  const { rank, ...out } = best,
    depth = Math.max(0, surf - base);
  return Object.assign(out, {
    rise: out.apex - y0,
    clearance: out.apex - surf,
    depth,
    dist,
    duration: dur,
    wade: out.apex < surf && surf - out.apex > 0.15 * depth,
    work: out.liftW + out.ploughW,
  });
}
const clinging = (P, leg, M, pit) =>
  M ? P.carriedSnow * 1.5 * M.density * leg.area * Math.min(Math.max(pit, 0), 2 * leg.r) : 0;

export function planSwing(o) {
  const ground = o.ground,
    P = params(ground);
  const leg = o.leg?.r ? o.leg : legOf(o.leg || {}, 0, [o.leg || {}], o.mass ?? 5.5, P, ground);
  const [x0, y0, z0] = o.from,
    [x1, y1, z1] = o.to,
    dist = Math.hypot(x1 - x0, z1 - z0),
    dur = Math.max(0.03, o.duration ?? 0.3);
  const env = [],
    s = {};
  for (const u of [0.3, 0.5, 0.7, 0.85]) {
    ground.sample(lerp(x0, x1, u), lerp(z0, z1, u), s);
    env.push({ M: rigid(ground, s.mat) ? null : s.mat, gain: s.gain, top: s.h0 });
  }
  ground.sample(x0, z0, s);
  const sw = searchSwing(
    P,
    leg,
    env,
    y0,
    y1,
    dist,
    dur,
    o.clearance ?? P.nominalClear * leg.length,
    clinging(P, leg, rigid(ground, s.mat) ? null : s.mat, s.h0 - y0),
    true,
    y0 + (o.maxRise ?? Infinity),
  );
  return Object.assign(sw, swingProfile(y0, y1, sw.apex, sw.width, sw.warp));
}

export function swingAt(sw, from, to, u, out = [0, 0, 0]) {
  const m = tableAt(sw.move, u);
  out[0] = lerp(from[0], to[0], m);
  out[2] = lerp(from[2], to[2], m);
  out[1] = lerp(from[1], to[1], m) + tableAt(sw.lift, u);
  return out;
}

export function makePlanner(o) {
  const ctx = prepare(o);
  ctx.gait = (q) => chooseGait(q, ctx);
  ctx.swing = (q) =>
    planSwing({ ground: ctx.ground, ...q, leg: typeof q.leg === 'number' ? ctx.legs[q.leg] : q.leg || ctx.legs[0] });
  return ctx;
}
function prepare(o) {
  const ground = o.ground,
    P = params(ground),
    mass = o.mass ?? 5.5,
    raw = o.legs || [{ hip: [0, 0, 0] }];
  const legs = raw.map((l, i) => legOf(l, i, raw, mass, P, ground));
  return { ground, P, mass, legs, L: legs.reduce((a, l) => a + l.length, 0) / legs.length };
}

function levelSwing(P, leg, M, gain, hard, zf, dist, dur) {
  const clear = P.nominalClear * leg.length;
  if (zf < 0.002) return { rise: clear, cost: 0, ploughW: 0 };
  const sw = searchSwing(P, leg, [{ M, gain, top: 0 }], -zf, -zf, dist, dur, clear, clinging(P, leg, M, zf), false);
  const firm = leg.mass * G * clear + foldWork(P, leg, clear);
  return { rise: sw.rise, cost: Math.max(0, sw.cost - firm), ploughW: sw.ploughW };
}

function cycle(ctx, M, gain, duty, stride, speed) {
  const { ground, P, mass, legs, L } = ctx,
    n = legs.length,
    hard = rigid(ground, M),
    dist = stride * (1 - duty),
    dur = dist / Math.max(speed, 0.05);
  const out = { sink: 0, comp: 0, swing: 0, plough: 0, rise: 0 };
  const memo = ctx.memo || (ctx.memo = new Map());
  for (const leg of legs) {
    const load = ((mass * G * leg.share) / (n * duty)) * (1 + P.hump * (duty < 0.5 ? 2 : 1)),
      p = load / leg.area;
    const zf = hard || (M.crust > 0 && p <= M.crust * gain) ? 0 : sinkFor(M, p, gain, leg.r);
    const key = [
      M.name,
      gain.toFixed(2),
      leg.r.toFixed(4),
      leg.shank.toFixed(4),
      Math.round(zf * 400),
      Math.round(dist * 25),
      Math.round(dur * 10),
    ].join();
    let sw = memo.get(key);
    if (!sw) memo.set(key, (sw = levelSwing(P, leg, M, gain, hard, zf, dist, dur)));
    out.sink += zf / n;
    out.comp += hard ? 0 : compactWork(M, gain, leg.area, leg.r, zf);
    out.swing += sw.cost;
    out.plough += sw.ploughW;
    out.rise += sw.rise / n;
  }
  return out;
}

function refSnow(ctx, z, duty) {
  const { ground, mass, legs } = ctx,
    mats = ground.world.materials;
  if (z < 0.002) return mats.get('earth');
  const leg = legs[0],
    p = (((mass * G) / (legs.length * duty)) * (1 + ctx.P.hump * (duty < 0.5 ? 2 : 1))) / leg.area;
  const layer = Math.max(0.25, 2.5 * z),
    M = {
      ...mats.get('snow.fresh'),
      name: 'ref' + z.toFixed(3) + duty.toFixed(2),
      strength: 1,
      layer,
      hardening: 7,
      crust: 0,
      bulb: 0,
      depthGain: 1,
    };
  M.strength = p / yieldPressure(M, z, 1, 0);
  M.lateral = 0.6;
  M.density = 110;
  M.drag = 2;
  M.shape = 1;
  return M;
}

export function chooseGait(o, ctx) {
  ctx = ctx || prepare(o);
  const { ground, P, mass, legs, L } = ctx,
    v0 = Math.max(o.speed ?? 0.5, 0.05),
    L0 = o.stride ?? 1.3 * L,
    d0 = o.duty ?? 0.6;
  const s = {};
  ground.matAt(o.x ?? 0, o.z ?? 0, s);
  if (o.material) {
    s.mat = ground.world.materials.get(o.material);
    s.gain = o.gain ?? 1;
  }
  const ref = o.nominal ? ground.world.materials.get(o.nominal) : refSnow(ctx, o.nominalSink ?? 0, d0);
  const base = P.strideStiff * mass * G,
    a = 0.5 * base * L0,
    b = a / (L0 * L0);
  const drag = (c) => P.ploughWeight * c.plough,
    perCycle = (c) => c.comp + Math.max(0, c.swing - drag(c)),
    total = (c) => c.comp + c.swing;
  const R = o.range ?? P.strideRange,
    dMax = Math.min(o.dutyMax ?? P.dutyMax, Math.max(0, 0.85 - d0));
  let best = null,
    x0 = 0,
    y0 = 0;
  for (let k = 0; k <= 5; k++) {
    const dd = (k / 5) * dMax,
      c = cycle(ctx, s.mat, s.gain, d0 + dd, L0, v0),
      r = cycle(ctx, ref, 1, d0 + dd, L0, v0);
    const more = Math.max(0, total(c) - total(r)),
      gainX = P.stridePrice * Math.max(0, (perCycle(c) - perCycle(r)) * (more > 0 ? 1 : 0)),
      A = a + gainX;
    const rel = (c.sink - r.sink) / L;
    const arc = o.arcPrice ?? P.arcPrice,
      B = (b + gainX / (L0 * L0)) * (1 + arc * Math.max(rel, -0.25 / arc));
    const Ls = clamp(Math.sqrt(A / B), L0 * (1 - R), L0 * (1 + R));
    const C =
      k === 0
        ? 0
        : (perCycle(c) - perCycle(r) - x0) / L0 +
          (drag(c) - drag(r) - y0) / L0 +
          base * P.dutyPrice * dd * dd -
          base * P.dutyRelief * dd * effortOf(P, base, L, Math.max(0, total(c) - total(r)) / L0, c.sink, r.sink);
    if (k === 0) {
      x0 = perCycle(c) - perCycle(r);
      y0 = drag(c) - drag(r);
    }
    if (!best || C < best.C - 1e-9) best = { C, c, r, more, duty: d0 + dd, stride: Ls };
  }
  const { c, r, duty, stride, more } = best;
  const effort = effortOf(P, base, L, more / L0, c.sink, r.sink),
    speed = o.fixedSpeed ? v0 : v0 * (1 - P.slowGain * effort),
    period = stride / speed;
  return {
    material: s.mat.name,
    sink: c.sink,
    stepHeight: c.rise,
    stride,
    strideScale: stride / L0,
    speed,
    speedScale: speed / v0,
    period,
    cadence: 1 / period,
    duty,
    swingDuty: 1 - duty,
    dwell: duty * period,
    swingTime: (1 - duty) * period,
    effort,
    wade: smooth(0.8, 1.2, c.sink / L / P.gaitChangeRel),
    work: total(c),
    compactWork: c.comp,
    swingWork: c.swing,
    ploughWork: c.plough,
    cost: total(c) / (stride * mass * G),
  };
}

function effortOf(P, base, L, more, sink, ref, span = 1) {
  const byWork = more / (P.effortScale * base),
    bySink = Math.max(0, sink - ref) / Math.max(0.5 * P.gaitChangeRel * L, P.gaitChangeRel * L - ref) / span;
  return clamp(0.5 * byWork + 0.5 * bySink, 0, 1);
}

const smoothArr = (A, sig) => {
  if (sig < 0.3) return A;
  const r = Math.max(1, Math.round(sig)),
    n = A.length,
    T = new Float64Array(n);
  for (let pass = 0; pass < 3; pass++) {
    let acc = 0;
    const at = (i) => A[i < 0 ? 0 : i >= n ? n - 1 : i];
    for (let i = -r; i <= r; i++) acc += at(i);
    for (let i = 0; i < n; i++) {
      T[i] = acc / (2 * r + 1);
      acc += at(i + r + 1) - at(i - r);
    }
    A.set(T);
  }
  return A;
};
const hold0 = (A) => {
  let last = -1;
  for (let i = 0; i < A.length; i++)
    if (A[i] === A[i]) {
      if (last < 0) A.fill(A[i], 0, i);
      else for (let j = last + 1; j < i; j++) A[j] = lerp(A[last], A[i], (j - last) / (i - last));
      last = i;
    }
  A.fill(last < 0 ? 0 : A[last], last + 1);
  return A;
};

export function planLocomotion(o) {
  const ctx = prepare(o),
    { P, mass, legs, L } = ctx,
    W = mass * G;
  const src = o.ground,
    hz = o.hz ?? 120,
    dt = 1 / hz;
  const saved = !o.mutate && src.nx ? src.save() : null,
    dirty = src.dirty && src.dirty.slice(),
    hook = src.onStamp;
  if (!o.mutate) src.onStamp = null;
  try {
    return run(o, ctx, P, mass, legs, L, W, hz, dt);
  } finally {
    if (saved) {
      src.load(saved);
      src.dirty = dirty;
    }
    src.onStamp = hook;
  }
}

function run(o, ctx, P, mass, legs, L, W, hz, dt) {
  const g = ctx.ground,
    nom = o.nominalSink ?? 0,
    byName = Object.fromEntries(legs.map((l) => [l.name, l]));
  const S = o.stances
    .map((q) => ({
      ...q,
      prev: null,
      next: null,
      enter: 0,
      li: typeof q.leg === 'number' ? q.leg : byName[q.leg].index,
      heading: q.heading ?? 0,
    }))
    .sort((a, b) => a.t0 - b.t0);
  for (const q of S) q.leg = legs[q.li];
  const t0 = o.t0 ?? (S.length ? Math.max(S[0].t0, -10) : 0),
    t1 =
      o.t1 ??
      Math.min(
        S.reduce((m, q) => Math.max(m, q.t1), t0),
        t0 + 120,
      );
  const N = Math.max(2, Math.ceil((t1 - t0) * hz - 1e-9) + 1);
  const events = [];
  const wt = (q, t) => {
    const D = q.t1 - q.t0,
      r = Math.max(0.02, Math.min(P.loadRamp * D, P.maxRamp)),
      u = clamp((t - q.t0) / D, 0, 1);
    const up =
        q.settle || q.t0 < t0 - 1e-6 ? 1 : (o.minLoad ?? 0.15) + (1 - (o.minLoad ?? 0.15)) * smooth(0, r, t - q.t0),
      dn = q.t1 > t1 ? 1 : (o.minLoad ?? 0.15) + (1 - (o.minLoad ?? 0.15)) * smooth(0, r, q.t1 - t);
    const hump = D < 1.2 ? 1 + P.hump * (D < 0.3 ? 2 : 1) * (2 * Math.sin(Math.PI * u) - 1.27) : 1;
    return q.leg.share * up * dn * hump * (q.weight ?? 1);
  };
  const perLeg = legs.map(() => []);
  for (const q of S) perLeg[q.li].push(q);
  const k0 = (q) => clamp(Math.round((q.t0 - t0) * hz), 0, N - 1),
    k1 = (q) => clamp(Math.round((q.t1 - t0) * hz), 0, N - 1);
  const sum = new Float64Array(N),
    cnt = new Uint8Array(N);
  for (const q of S) {
    q.k0 = k0(q);
    q.k1 = Math.max(q.k0, k1(q));
    q.len = q.k1 - q.k0 + 1;
    q.loadT = new Float32Array(q.len);
    q.sinkT = new Float32Array(q.len);
    q.wT = new Float32Array(q.len);
    for (let i = 0; i < q.len; i++) {
      const w = wt(q, t0 + (q.k0 + i) * dt);
      q.wT[i] = w;
      sum[q.k0 + i] += w;
      cnt[q.k0 + i]++;
    }
  }
  const sup =
    o.flightBoost === false
      ? null
      : smoothArr(
          Float64Array.from(cnt, (c) => (c ? 1 : 0)),
          0.25 * hz,
        );
  const flightBoost = (k) => (sup ? clamp(1 / Math.max(sup[k], 0.4), 1, 2.2) : 1);
  for (const q of S)
    for (let i = 0; i < q.len; i++) {
      const k = q.k0 + i,
        t = t0 + k * dt;
      q.loadT[i] =
        q.load !== undefined
          ? typeof q.load === 'function'
            ? q.load(t)
            : q.load
          : (W * flightBoost(k) * (o.weight ? o.weight(t) : 1) * q.wT[i]) / sum[k];
      if (o.bedding && q.load === undefined && q.t1 - q.t0 >= 1.2 && !q.settle && i * dt < 0.5) {
        const b =
          ((o.bedding * W * q.leg.share) / legs.length) * Math.min(1, 0.4 + i * dt * 8) * (o.weight ? o.weight(t) : 1);
        q.loadT[i] = Math.max(q.loadT[i], b * (1 - smooth(0.35, 0.5, i * dt)));
      }
    }
  const before = g.nx && g.world.switches['ground.history'] !== false;
  const live = [],
    hist = [];
  let next = 0;
  const open = (q) => {
    const l = q.leg,
      sp = (q.sup = new Support({ area: l.area, aspect: l.aspect, mu: l.mu ?? 1, height: l.footHeight ?? 2 * l.r }));
    sp.x = sp.hx = q.x;
    sp.z = sp.hz = q.z;
    sp.ax = Math.cos(q.heading);
    sp.az = Math.sin(q.heading);
    const s = g.sample(q.x, q.z, {});
    q.h0 = s.h0;
    q.mat = s.mat;
    q.material = s.mat.name;
    q.gain = s.gain;
    q.hard = rigid(g, s.mat);
    q.work = 0;
    q.peak = 0;
    q.breakT = null;
    q.impulse = 0;
    q.mu = 0;
    sp.y = s.h0 - s.zp;
    sp.zp = before ? s.zp : 0;
    sp.contact = false;
    if (!before && g.world.switches['ground.history'] !== false && !q.hard)
      for (const h of hist) {
        const d = Math.hypot(h.x - q.x, h.z - q.z);
        if (d < l.r) {
          sp.zp = Math.max(sp.zp, h.sink);
          sp.crustBroken ||= h.broke;
        }
      }
    if (sp.zp > 0) {
      sp.y = s.h0 - sp.zp + 1e-5;
      sp.contact = true;
      sp.crustBroken ||= true;
    }
    q.prior = sp.zp;
    q.priorBroken = sp.crustBroken || sp.zp > 0;
    q.cap = q.hard ? 0 : (q.maxSink ?? l.maxSink ?? o.maxSink ?? Infinity);
    if ((q.settle || q.t0 < t0 - 0.1) && !q.hard) {
      const z = Math.min(q.cap, Math.max(sp.zp, probeSink(g, q.x, q.z, q.loadT[0], l.area)));
      if (z > 0) {
        sp.zp = z;
        sp.y = s.h0 - z;
        sp.contact = true;
        sp.crustBroken = true;
        const e = Math.sqrt(l.aspect);
        g.stamp(q.x, q.z, sp.y, l.r * e, l.r / e, sp.ax, sp.az, 0.15, true);
      } else sp.y = s.h0 - sp.zp;
    }
    q.start = sp.zp;
    q.idle = 0;
    q.idleF = 0;
    live.push(q);
  };
  const close = (q) => {
    const sp = q.sup;
    q.sink = sp.zp;
    q.y = q.h0 - q.sink;
    q.y0 = q.h0 - q.start;
    q.mean = q.impulse / (q.len * dt);
    if (!q.mu) q.mu = q.mat.mu * (q.leg.mu ?? 1);
    if (sp.zp > 0) hist.push({ x: q.x, z: q.z, sink: sp.zp, broke: sp.crustBroken });
    delete q.sup;
    delete q.wT;
  };
  for (let k = 0; k < N; k++) {
    while (next < S.length && S[next].k0 <= k) open(S[next++]);
    for (let j = live.length - 1; j >= 0; j--) {
      const q = live[j],
        sp = q.sup,
        i = k - q.k0,
        F = Math.max(q.loadT[i], (0.02 * W) / legs.length);
      q.peak = Math.max(q.peak, F);
      q.impulse += F * dt;
      if (q.hard) {
        q.mu = (g.world.switches['ground.yield'] === false ? 0.7 : q.mat.mu) * sp.muScale;
      } else if (!(q.idle > 6 && F <= q.idleF)) {
        sp.vx = sp.vz = 0;
        sp.vy = Math.min(sp.vy, 0);
        const z0 = sp.zp,
          kel = q.mat.stiffness * sp.area,
          floorY = q.h0 - z0;
        const crusted = q.mat.crust > 0 && !sp.crustBroken;
        if (i === 0) {
          sp.y =
            floorY -
            Math.min(
              F,
              (crusted ? q.mat.crust * q.gain : yieldPressure(q.mat, z0, q.gain, bulbDepth(q.mat, sp.radius))) *
                sp.area,
            ) /
              kel -
            1e-6;
          sp.contact = true;
          sp.hx = sp.x;
          sp.hz = sp.z;
        }
        const mm = F / G;
        sp.solve(g, mm, 0, -F, 0, dt);
        if (sp.zp > q.cap) {
          sp.zp = q.cap;
          sp.vy = 0;
        }
        if (sp.y > q.h0 - sp.zp) {
          sp.y = q.h0 - sp.zp;
          sp.vy = Math.min(sp.vy, 0);
        }
        if (sp.y < q.h0 - sp.zp - 0.01) sp.y = q.h0 - sp.zp - 0.01;
        q.work += sp.work;
        if (sp.fn > 1 && sp.limit > 0) q.mu = Math.max(q.mu * 0.98, Math.min(3, sp.limit / sp.fn));
        if (sp.justBroke && q.breakT === null) {
          q.breakT = t0 + k * dt;
          q.breakLoad = sp.fn;
          events.push({
            type: 'break',
            t: q.breakT,
            leg: q.leg.name,
            li: q.li,
            pos: [q.x, q.h0, q.z],
            radius: q.leg.r,
            material: q.material,
            pressure: F / q.leg.area,
          });
        }
        if (sp.zp - z0 < 2e-6 && sp.contact) {
          q.idle++;
          q.idleF = Math.max(q.idleF, F);
        } else {
          q.idle = 0;
          q.idleF = 0;
        }
      }
      q.sinkT[i] = sp.zp;
      if (k >= q.k1) {
        close(q);
        live[j] = live[live.length - 1];
        live.pop();
      }
    }
  }
  const sinkAt = (q, t) => {
    const z = q.sinkT[clamp(Math.round((t - t0) * hz) - q.k0, 0, q.len - 1)];
    return q.enter > 0 ? Math.max(z, q.enter) : z;
  };
  const loadOf = (q, t) => (t < q.t0 || t > q.t1 ? 0 : q.loadT[clamp(Math.round((t - t0) * hz) - q.k0, 0, q.len - 1)]);
  const swings = [];
  for (const list of perLeg)
    for (let i = 0; i + 1 < list.length; i++) {
      const a = list[i],
        b = list[i + 1],
        dur = b.t0 - a.t1;
      if (dur <= 0 || a.noSwing) continue;
      const from = [a.x, a.y, a.z],
        to = [b.x, b.y, b.z];
      const sw = planSwing({
        ground: g,
        leg: a.leg,
        from,
        to,
        duration: Math.min(b.swingTime ?? dur, dur),
        clearance: b.clearance ?? a.leg.clearance ?? o.clearance,
        maxRise: b.maxRise ?? a.leg.maxRise,
      });
      const ye = sw.apex < b.y0 - 0.005 ? Math.max(b.y, sw.apex - 0.3 * P.nominalClear * a.leg.length) : b.y0;
      to[1] = ye;
      swingProfile(a.y, ye, Math.max(sw.apex, ye), sw.width, sw.warp, sw);
      b.enter = b.h0 - ye;
      Object.assign(sw, { li: a.li, leg: a.leg, t0: a.t1, t1: b.t0, from, to, a, b });
      a.next = b.prev = sw;
      swings.push(sw);
    }
  const fore = legs.filter((l) => l.girdle === 'fore'),
    hind = legs.filter((l) => l.girdle === 'hind');
  const mean = (list, k) => (list.length ? list.reduce((s, l) => s + l.hip[k], 0) / list.length : 0);
  const span = Math.max(0.2 * L, Math.abs(mean(fore, 0) - mean(hind, 0))),
    wide = Math.max(0.1 * L, (2 * legs.reduce((s, l) => s + Math.abs(l.hip[2]), 0)) / legs.length);
  const ant = { fore: new Float64Array(N), hind: new Float64Array(N) },
    kick = { fore: new Float64Array(N), hind: new Float64Array(N) };
  const effortA = new Float64Array(N),
    bob = new Float64Array(N),
    rollA = new Float64Array(N),
    lur = legs.map(() => new Float64Array(N));
  let expect = nom;
  for (const q of S) {
    const total = Math.max(0, q.sink - q.start);
    q.surprise =
      q.breakT !== null
        ? (o.surprise ?? 1) * total
        : (o.surprise ?? 0.5) * clamp(q.sink - Math.max(expect, nom) - P.surprise * L, 0, total);
    expect += 0.4 * (q.sink - expect);
    q.drop = q.breakT ?? t0 + q.k0 * dt;
    if (q.surprise > 0.003 && q.len > 2) {
      const w = 2 * Math.PI * P.lurchFreq,
        A = lur[q.li],
        dly = Math.round(0.5 * P.reflex * hz),
        lim = q.sink - q.surprise;
      let x = 0,
        v = 0;
      for (let k = q.k0 + 1; k < Math.min(N, q.k1 + 1.5 * hz); k++) {
        const i = k - q.k0;
        if (i < q.len) v += 1.7 * P.lurch * w * (Math.max(0, q.sinkT[i] - lim) - Math.max(0, q.sinkT[i - 1] - lim));
        v += (-w * w * x - 2 * P.lurchDamp * w * v) * dt;
        x += v * dt;
        if (k + dly < N) A[k + dly] += clamp(x, -0.1 * L, 0.25 * L);
      }
      if (q.surprise > 0.5 * P.surprise * L)
        events.push({ type: 'lurch', t: q.drop, leg: q.leg.name, li: q.li, pos: [q.x, q.y, q.z], drop: q.surprise });
    }
    const cl = P.nominalClear * q.leg.length,
      firm = q.leg.mass * G * cl + foldWork(P, q.leg, cl),
      Xn = 0.55 * q.peak * nom + 2 * q.leg.mass * G * nom;
    q.costWork = q.work + (q.prev ? Math.max(0, q.prev.cost - firm) : 0);
    const st = q.prev ? q.prev.dist : 0;
    q.effort =
      st > 0.25 * L
        ? effortOf(
            P,
            P.strideStiff * W,
            L,
            (Math.max(0, q.costWork - Xn) * legs.length) / st / (o.effortSpan ?? 1),
            q.sink,
            nom,
            o.effortSpan,
          )
        : 0;
  }
  for (const l of legs) {
    const list = perLeg[l.index],
      nc = (l.girdle === 'fore' ? fore : hind).length;
    if (!list.length) continue;
    const floor = new Float64Array(N).fill(NaN),
      eff = new Float64Array(N).fill(NaN);
    for (const q of list) {
      const D = q.t1 - q.t0,
        ant0 = q.sink - q.surprise,
        walking = D < 1.5 && Math.max(q.prev?.dist ?? 0, q.next?.dist ?? 0) > 0.3 * L;
      for (let i = 0; i < q.len; i++) {
        const k = q.k0 + i,
          t = t0 + k * dt;
        floor[k] = ant0 + q.surprise * smooth(q.drop + 0.1, q.drop + 0.6, t);
        eff[k] = q.effort * (1 - smooth(q.t0 + 0.8, q.t0 + 1.6, t));
        if (walking)
          bob[k] +=
            ((P.bounce * Math.max(0, q.sink - nom)) / Math.max(1, legs.length / 2)) *
            Math.cos((2 * Math.PI * (t - q.t0)) / D);
      }
    }
    hold0(floor);
    hold0(eff);
    for (let k = 0; k < N; k++) {
      ant[l.girdle][k] += floor[k] / nc;
      kick[l.girdle][k] += lur[l.index][k] * (nc > 1 ? 0.75 : 1);
      effortA[k] += eff[k] / legs.length;
      rollA[k] += Math.sign(l.hip[2]) * lur[l.index][k];
    }
  }
  const take = (d) => P.follow * (d - P.reach * Math.max(0, d - nom));
  for (const [A, B] of [
    [ant.fore, ant.hind],
    [kick.fore, kick.hind],
  ]) {
    if (!fore.length) A.set(B);
    else if (!hind.length) B.set(A);
  }
  smoothArr(ant.fore, 0.08 * hz);
  smoothArr(ant.hind, 0.08 * hz);
  smoothArr(effortA, 0.2 * hz);
  smoothArr(bob, 0.04 * hz);
  smoothArr(rollA, 0.02 * hz);
  const T = {
    fore: new Float32Array(N),
    hind: new Float32Array(N),
    dy: new Float32Array(N),
    pitch: new Float32Array(N),
    roll: new Float32Array(N),
    lurch: new Float32Array(N),
    effort: new Float32Array(N),
    bounce: new Float32Array(N),
    lean: new Float32Array(N),
  };
  const ref = take(nom);
  for (let k = 0; k < N; k++) {
    const e = clamp(effortA[k], 0, 1),
      lu = 0.5 * (kick.fore[k] + kick.hind[k]);
    const f = ref - take(ant.fore[k]) - kick.fore[k] - P.wadeDrop * L * e + bob[k],
      h = ref - take(ant.hind[k]) - kick.hind[k] - 0.6 * P.wadeDrop * L * e + bob[k];
    T.fore[k] = f;
    T.hind[k] = h;
    T.dy[k] = 0.5 * (f + h);
    T.pitch[k] = Math.atan2(f - h, span);
    T.roll[k] = clamp((0.5 * rollA[k]) / (4 * wide), -0.15, 0.15);
    T.lurch[k] = lu;
    T.effort[k] = e;
    T.bounce[k] = bob[k];
    T.lean[k] = -P.wadePitch * e;
  }
  events.sort((a, b) => a.t - b.t);
  const fr = (t) => clamp((t - t0) * hz, 0, N - 1);
  const body = (t, out = {}) => {
    const f = fr(t),
      i = Math.min(N - 2, Math.floor(f)),
      u = f - i;
    for (const k in T) out[k] = T[k][i] + (T[k][i + 1] - T[k][i]) * u;
    return out;
  };
  const find = (li, t) => {
    const list = perLeg[li];
    let lo = 0,
      hi = list.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (list[m].t0 <= t) lo = m;
      else hi = m - 1;
    }
    return list[lo];
  };
  const load = (t, li) => {
    const q = find(typeof li === 'number' ? li : byName[li].index, t);
    return q ? loadOf(q, t) : 0;
  };
  const foot = (li, t, out = [0, 0, 0]) => {
    const q = find(typeof li === 'number' ? li : byName[li].index, t);
    if (t > q.t1 && q.next) return swingAt(q.next, q.next.from, q.next.to, (t - q.t1) / (q.next.t1 - q.t1), out);
    out[0] = q.x;
    out[1] = q.h0 - sinkAt(q, t);
    out[2] = q.z;
    return out;
  };
  const support = (k) => cnt[k];
  let projection = null;
  if (o.project) {
    const pr = o.project,
      mu = new Float64Array(N);
    for (const q of S) for (let k = q.k0; k <= q.k1; k++) mu[k] += q.mu / cnt[k];
    const com = pr.com,
      ph = pr.hz ?? hz,
      n = com.length / 3,
      M2 = new Float64Array(n),
      C2 = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const k = Math.round(fr((pr.t0 ?? t0) + i / ph));
      M2[i] = mu[k];
      C2[i] = cnt[k];
    }
    projection = projectTrajectory({ t0: pr.t0 ?? t0, support: C2, mu: M2, ...pr, hz: ph });
  }
  const plan = {
    t0,
    t1,
    hz,
    dt,
    N,
    legs,
    stances: S,
    byLeg: perLeg,
    swings,
    events,
    signals: T,
    body,
    load,
    loadOf,
    sinkAt,
    foot,
    support,
    projection,
    ctx,
  };
  plan.stats = summarize(plan, o.statsRange);
  return plan;
}

export function summarize(plan, range = [-Infinity, Infinity], filter, leaving = false) {
  const out = {};
  for (const q of plan.stances) {
    if (q.t0 < range[0] || q.t0 > range[1] || (filter && !filter(q))) continue;
    const r = (out[q.material] ||= {
      n: 0,
      sink: 0,
      peakLoad: 0,
      work: 0,
      compactWork: 0,
      liftWork: 0,
      ploughWork: 0,
      breaks: 0,
      stride: 0,
      stepHeight: 0,
      dwell: 0,
      speed: 0,
      wading: 0,
      m: 0,
    });
    r.n++;
    r.sink += q.sink;
    r.peakLoad += q.peak;
    r.compactWork += q.work;
    r.work += q.work;
    if (q.breakT !== null) r.breaks++;
    const w0 = leaving ? q.next : q.prev,
      sw = w0 && w0.dist > 0.3 * q.leg.length ? w0 : null;
    if (sw) {
      r.liftWork += sw.liftW;
      r.ploughWork += sw.ploughW;
      r.work += sw.work;
      const rest = q.t1 - q.t0 > 1.5 || sw.t1 - sw.t0 > 1;
      if (!rest) {
        r.m++;
        r.stride += sw.dist;
        r.stepHeight += sw.rise;
        r.dwell += q.t1 - q.t0;
        r.speed += sw.dist / (leaving ? sw.t1 - q.t0 : q.t1 - sw.t0);
        if (sw.wade) r.wading++;
      }
    }
  }
  for (const k in out) {
    const r = out[k];
    r.sink /= r.n;
    r.peakLoad /= r.n;
    r.workPerStep = r.work / r.n;
    for (const f of ['stride', 'stepHeight', 'dwell', 'speed', 'wading']) r[f] = r.m ? r[f] / r.m : null;
    r.moving = r.m;
    delete r.m;
  }
  return out;
}

export function projectTrajectory(o) {
  const X0 = Float64Array.from(o.com),
    n = Math.floor(X0.length / 3),
    hz = o.hz ?? 60,
    h2 = 1 / (hz * hz),
    g = o.g ?? G;
  const maxAcc = o.maxAcc ?? 4 * g,
    shift = o.maxShift ?? 0.04,
    gain = o.strength ?? 1,
    ms = o.muScale ?? 0.9;
  const muAt = (i) => ms * (typeof o.mu === 'number' || o.mu === undefined ? (o.mu ?? 0.6) : o.mu[i] || 0.6);
  const on = (i) => o.support[i] > 0;
  const A = new Float64Array(3);
  const feasible = (i, ax, ay, az) => {
    A[0] = ax;
    A[1] = ay;
    A[2] = az;
    if (o.free && o.free[i] > 0) return A;
    const c = (on(i - 1) ? 1 : 0) + (on(i) ? 1 : 0) + (on(i + 1) ? 1 : 0);
    if (c === 0) {
      A[0] = 0;
      A[1] = -g;
      A[2] = 0;
      return A;
    }
    let fy = clamp(ay + g, 0, maxAcc),
      fh = Math.hypot(ax, az);
    const lim = Math.min(muAt(on(i) ? i : on(i - 1) ? i - 1 : i + 1) * fy, o.maxHoriz ?? Infinity);
    const q = fh > lim && fh > 0 ? lim / fh : 1;
    A[0] = ax * q;
    A[1] = fy - g;
    A[2] = az * q;
    return A;
  };
  const acc = (X, i, k) => (X[3 * i + 3 + k] - 2 * X[3 * i + k] + X[3 * i - 3 + k]) / h2;
  const resid = (X) => {
    let s = 0,
      f = 0,
      fn = 0,
      gm = 0;
    for (let i = 1; i < n - 1; i++) {
      const ax = acc(X, i, 0),
        ay = acc(X, i, 1),
        az = acc(X, i, 2),
        B = feasible(i, ax, ay, az),
        r = (ax - B[0]) ** 2 + (ay - B[1]) ** 2 + (az - B[2]) ** 2;
      s += r;
      if (!on(i)) {
        f += r;
        fn++;
      } else if (!(o.free && o.free[i] > 0)) gm = Math.max(gm, Math.hypot(ax - B[0], az - B[2]));
    }
    return {
      residual: Math.sqrt(s / Math.max(1, n - 2)) / g,
      flight: fn ? Math.sqrt(f / fn) / g : 0,
      excessHoriz: gm / g,
    };
  };
  const tau = o.window ?? 0.12,
    lam = (tau * tau) ** 2;
  const q = lam / (h2 * h2);
  const wgt = new Float64Array(n).fill(1),
    X = X0.slice(),
    target = new Float64Array(3 * n);
  const d0 = new Float64Array(n),
    d1 = new Float64Array(n),
    d2 = new Float64Array(n),
    rhs = new Float64Array(n);
  const factor = () => {
    d0.set(wgt);
    d1.fill(0);
    d2.fill(0);
    for (const i of o.pin || []) d0[i] += 1e4;
    d0[0] += o.pinEnds === false ? 0 : 10;
    d0[n - 1] += o.pinEnds === false ? 0 : 10;
    for (let i = 1; i < n - 1; i++) {
      d0[i - 1] += q;
      d0[i] += 4 * q;
      d0[i + 1] += q;
      d1[i] -= 2 * q;
      d1[i + 1] -= 2 * q;
      d2[i + 1] += q;
    }
    for (let i = 0; i < n; i++) {
      if (i > 1) {
        d2[i] /= d0[i - 2];
        d1[i] -= d2[i] * d1[i - 1];
      }
      if (i > 0) d1[i] /= d0[i - 1];
      d0[i] = Math.sqrt(d0[i] - d1[i] * d1[i] - d2[i] * d2[i]);
    }
  };
  const solve = (k) => {
    rhs.fill(0);
    for (let i = 1; i < n - 1; i++) {
      const r = q * h2 * (target[3 * i + k] - acc(X0, i, k));
      rhs[i - 1] += r;
      rhs[i] -= 2 * r;
      rhs[i + 1] += r;
    }
    for (let i = 0; i < n; i++)
      rhs[i] = (rhs[i] - (i > 0 ? d1[i] * rhs[i - 1] : 0) - (i > 1 ? d2[i] * rhs[i - 2] : 0)) / d0[i];
    for (let i = n - 1; i >= 0; i--)
      rhs[i] = (rhs[i] - (i < n - 1 ? d1[i + 1] * rhs[i + 1] : 0) - (i < n - 2 ? d2[i + 2] * rhs[i + 2] : 0)) / d0[i];
    for (let i = 0; i < n; i++) X[3 * i + k] = X0[3 * i + k] + rhs[i];
  };
  if (n > 4) {
    factor();
    const relax = 1.6;
    for (let it = 0; it < (o.iterations ?? 60); it++) {
      for (let i = 1; i < n - 1; i++) {
        const ax = acc(X, i, 0),
          ay = acc(X, i, 1),
          az = acc(X, i, 2),
          B = feasible(i, ax, ay, az);
        const over = (c, b) => (it > 0 && b !== c ? b + (relax - 1) * (b - c) : b);
        target[3 * i] = over(ax, B[0]);
        target[3 * i + 1] = over(ay, B[1]);
        target[3 * i + 2] = over(az, B[2]);
      }
      for (let k = 0; k < 3; k++) solve(k);
      if (it % 10 === 9) {
        let ch = false;
        for (let i = 0; i < n; i++) {
          const d = Math.hypot(X[3 * i] - X0[3 * i], X[3 * i + 1] - X0[3 * i + 1], X[3 * i + 2] - X0[3 * i + 2]);
          if (d > 0.8 * shift) {
            wgt[i] *= clamp((d / (0.8 * shift)) ** 2, 1.2, 4);
            ch = true;
          }
        }
        if (ch) factor();
      }
    }
  }
  let mx = 0;
  const sc = new Float64Array(n).fill(1);
  for (let i = 0; i < n; i++) {
    const d = Math.hypot(X[3 * i] - X0[3 * i], X[3 * i + 1] - X0[3 * i + 1], X[3 * i + 2] - X0[3 * i + 2]);
    if (d > shift) sc[i] = shift / d;
  }
  smoothArr(sc, 0.05 * hz);
  for (let i = 0; i < n; i++) {
    const d = Math.hypot(X[3 * i] - X0[3 * i], X[3 * i + 1] - X0[3 * i + 1], X[3 * i + 2] - X0[3 * i + 2]);
    const s = gain * Math.min(sc[i], d > shift ? shift / d : 1);
    for (let k = 0; k < 3; k++) X[3 * i + k] = X0[3 * i + k] + s * (X[3 * i + k] - X0[3 * i + k]);
    mx = Math.max(mx, d * s);
  }
  const delta = new Float64Array(3 * n);
  for (let i = 0; i < 3 * n; i++) delta[i] = X[i] - X0[i];
  const T0 = o.t0 ?? 0;
  return {
    com: X,
    delta,
    hz,
    t0: T0,
    maxShift: mx,
    before: resid(X0),
    after: resid(X),
    at(t, out = [0, 0, 0]) {
      const f = clamp((t - T0) * hz, 0, n - 1),
        i = Math.min(n - 2, Math.floor(f)),
        u = f - i;
      for (let k = 0; k < 3; k++) out[k] = lerp(delta[3 * i + k], delta[3 * i + 3 + k], u);
      return out;
    },
  };
}
