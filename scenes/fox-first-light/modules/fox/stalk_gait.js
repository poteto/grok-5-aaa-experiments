import { FOX_PATH } from '../../world/layout.js';
import { LEGS } from './pose.js';
import { HANDOVER, headingTo, offsetXZ, footTrack } from './motion.js';
import { clamp, mix, ramp, hold, bump, HZ, N, TA, tOf, bake, sample, blur, hash } from './stalk_curves.js';

export const FREEZE = { lift: 2.84, held: 3.24, release: 3.8, land: 4.2 };
export const STRIDE = 0.9;
const SWING = 0.43;

export function planGait(env) {
  const { skel, H, handover } = env;
  const A = FOX_PATH.start,
    E = [handover.com[0], handover.com[2]];
  const h0 = headingTo(A, E),
    h1 = handover.heading;
  const D = Math.hypot(E[0] - A[0], E[1] - A[1]);
  const M = skel.marks.com;
  const scale = skel.legs.HR.joints.hip[1] / 0.343;
  const neutral = {},
    side = {};
  for (const l of LEGS) {
    neutral[l] = skel.legs[l].joints.ball[0] - M[0];
    side[l] = skel.legs[l].side;
  }
  const fin = {};
  for (const l of LEGS) {
    const p = handover.legs[l].target,
      dx = p[0] - E[0],
      dz = p[2] - E[1];
    fin[l] = {
      f: dx * Math.cos(h1) + dz * Math.sin(h1),
      r: -dx * Math.sin(h1) + dz * Math.cos(h1),
      sink: H(p[0], p[2]) + skel.legs[l].joints.ball[1] - p[1],
    };
  }
  const other = (l) => l[0] + (l[1] === 'L' ? 'R' : 'L');
  const leadOf = (g) => (fin[g + 'L'].f >= fin[g + 'R'].f ? g + 'L' : g + 'R');
  const order = ['HL', 'FL', 'HR', 'FR'];
  const phase = { HL: 0, FL: 0.25, HR: 0.5, FR: 0.75 };
  const swings = [];
  const sw = SWING * STRIDE;
  const g0 = FREEZE.lift - phase.FR * STRIDE;
  for (let c = -6; c <= 0; c++)
    for (const l of order) {
      const a = g0 + (c + phase[l]) * STRIDE;
      if (a < TA + 0.2) continue;
      if (c === 0 && l === 'FR') swings.push({ leg: l, a, b: FREEZE.land, freeze: true });
      else swings.push({ leg: l, a, b: a + sw });
    }
  const sFreeze = Math.min(1.3, D * 0.6);
  const start2 = FREEZE.land - 0.18,
    end2 = 6.75;
  const want = (D - sFreeze) / (0.088 * scale);
  let nSteps = 10,
    best = 1e9;
  for (let n = 6; n <= 16; n++) {
    const seq = Array.from({ length: n }, (_, k) => order[k % 4]);
    const miss = ['F', 'H'].filter((g) => seq.lastIndexOf(leadOf(g)) < seq.lastIndexOf(other(leadOf(g)))).length;
    const cost = Math.abs(n - want) + 2.5 * miss;
    if (cost < best) {
      best = cost;
      nSteps = n;
    }
  }
  const T2 = Math.min(1.0, (end2 - start2) / ((nSteps - 1) / 4 + SWING));
  for (let k = 0; k < nSteps; k++) {
    const a = start2 + (k * T2) / 4;
    swings.push({ leg: order[k % 4], a, b: a + SWING * T2 });
  }
  swings.sort((p, q) => p.a - q.a);
  const stop = swings[swings.length - 1].b;
  const shape1 = (t) => 1 - ramp(FREEZE.lift - 0.3, FREEZE.held + 0.08, t);
  const shape2 = (t) => ramp(FREEZE.release - 0.06, FREEZE.release + 0.5, t) * (1 - ramp(stop - 0.65, stop, t));
  const integ = (f) => {
    const a = new Float64Array(N);
    for (let i = 1; i < N; i++) a[i] = a[i - 1] + (0.5 * (f(tOf(i - 1)) + f(tOf(i)))) / HZ;
    return a;
  };
  const i1 = integ(shape1),
    i2 = integ(shape2);
  const z1 = sample(i1, 0),
    k1 = sFreeze / (i1[N - 1] - z1),
    k2 = (D - sFreeze) / i2[N - 1];
  const distT = bake((t, i) => (i1[i] - z1) * k1 + i2[i] * k2);
  const dist = (t) => sample(distT, t);
  const heading = (t) => mix(h0, h1, ramp(stop - 1.3, stop, t));
  const center = (t) => offsetXZ(A[0], A[1], h0, dist(t), 0);
  const byLeg = {};
  for (const l of LEGS) byLeg[l] = swings.filter((s) => s.leg === l);
  const freezeOff = { FL: -0.035, HR: 0.085, HL: -0.085 };
  const width = (l) => side[l] * Math.abs(skel.legs[l].joints.ball[2]) * (l[0] === 'F' ? 0.6 : 1.25);
  const place = (s, f, r, h) => {
    const [x, z] = offsetXZ(A[0], A[1], h0, s, 0);
    return offsetXZ(x, z, h, f, r);
  };
  const along = (x, z) => (x - A[0]) * Math.cos(h0) + (z - A[1]) * Math.sin(h0);
  const steps = {};
  for (const l of LEGS) {
    const list = byLeg[l],
      out = [];
    const bias = l[0] === 'F' ? 0.005 * scale : -0.008 * scale;
    const first = list[0];
    const [x, z] = place(dist(first.a - 0.3), neutral[l] + bias, width(l), h0);
    out.push({ t0: TA - 1, t1: first.a, x, z, h: h0, sink: 0.035, strength: 0.45 });
    list.forEach((s, i) => {
      const nx = list[i + 1];
      let p,
        h = heading(s.b),
        sink = 0.034 + 0.005 * hash(s.b * 3.1);
      if (!nx) {
        p = [handover.legs[l].target[0], handover.legs[l].target[2]];
        h = handover.legs[l].heading;
        sink = fin[l].sink;
      } else if (s.b <= FREEZE.held && nx.a >= FREEZE.release) {
        p = place(sFreeze, neutral[l] + freezeOff[l] * scale, width(l) * 1.1, h0);
      } else {
        let mid = 0.5 * (dist(s.b) + dist(nx.a));
        if (s.freeze) mid = Math.max(mid, sFreeze + 0.08 * scale);
        mid = Math.min(mid, D + fin[l].f - neutral[l] - bias - 0.12 * scale);
        const w = mix(width(l), fin[l].r, ramp(stop - 1.2, stop - 0.4, s.b));
        p = place(mid, neutral[l] + bias, w, h);
        h += side[l] * 0.05;
      }
      out.push({ t0: s.b, t1: nx ? nx.a : HANDOVER, x: p[0], z: p[1], h, sink, strength: 0.45, from: s });
      s.len = Math.hypot(p[0] - out[i].x, p[1] - out[i].z);
    });
    steps[l] = out;
  }
  const tracks = {},
    events = [];
  for (const l of LEGS) {
    const fore = l[0] === 'F';
    tracks[l] = footTrack(env, l, steps[l], (u, a, b, t) => {
      const s = b.from;
      let v = u,
        extra = 0;
      if (s.freeze) {
        v = 0.5 * ramp(FREEZE.lift, FREEZE.held + 0.04, t) + 0.5 * ramp(FREEZE.release, FREEZE.land, t);
        extra =
          0.008 * scale * hold(FREEZE.held + 0.08, FREEZE.held + 0.3, FREEZE.release - 0.12, FREEZE.release + 0.1, t);
      }
      const amp = clamp(0.6 + s.len / 0.9, 0.7, 1.0);
      const hgt = (s.freeze ? 0.082 : (fore ? 0.11 : 0.1) * amp) * scale;
      const lift =
        fore && !s.freeze
          ? ramp(0, 0.32, v) * (1 - 0.12 * ramp(0.45, 0.7, v)) * (1 - ramp(0.72, 1, v))
          : ramp(0, 0.42, v) * (1 - ramp(0.56, 1, v));
      let move = fore ? 0.75 * ramp(0.05, 0.82, v) + 0.25 * ramp(0.45, 0.96, v) : ramp(0.12, 0.96, v);
      if (s.freeze) {
        const a0 = along(a.x, a.z);
        const m = clamp((sFreeze + neutral.FR + 0.07 * scale - a0) / Math.max(0.05, along(b.x, b.z) - a0), 0.4, 1.0);
        move = m * ramp(0.05, 0.5, v) + (1 - m) * ramp(0.5, 0.95, v);
      }
      const fold =
        ramp(0, 0.42, v) * (1 - ramp(s.freeze ? 0.52 : fore ? 0.54 : 0.48, fore && !s.freeze ? 0.95 : 0.92, v));
      const free = ramp(0.02, 0.4, v) * (1 - ramp(0.58, 0.98, v));
      return {
        lift: hgt * lift + extra,
        move,
        flex: (s.freeze ? 0.85 : fore ? 1.0 * amp : -0.12 * amp) * fold + 5 * extra,
        toe: (s.freeze ? 0.2 : fore ? 0.25 : 0.1) * fold,
        toeFree: free,
      };
    });
    const ls = tracks[l].steps[tracks[l].steps.length - 1];
    ls.p = handover.legs[l].target.slice();
    events.push(...tracks[l].events);
  }
  const air = {},
    off = {},
    load = {};
  for (const l of LEGS) {
    air[l] = bake((t) => {
      let v = 0;
      for (const s of byLeg[l]) {
        if (t < s.a - 0.2 || t > s.b + 0.15) continue;
        v = Math.max(v, hold(s.a - 0.16, s.a + 0.14, s.b - 0.16, s.b + 0.12, t));
      }
      return v;
    });
    load[l] = bake((t) => {
      let v = 0;
      for (const s of byLeg[l]) if (t > s.b - 0.1 && t < s.b + 0.4) v += bump(s.b - 0.08, s.b + 0.36, t);
      return v;
    });
    off[l] = blur(
      bake((t) => {
        const p = tracks[l].at(t).target,
          c = center(t),
          h = heading(t);
        return (p[0] - c[0]) * Math.cos(h) + (p[2] - c[1]) * Math.sin(h) - neutral[l];
      }),
      0.03,
    );
  }
  const phaseT = blur(
    bake((t) =>
      t < FREEZE.held
        ? (t - g0) / STRIDE
        : t < FREEZE.release
          ? (FREEZE.held - g0) / STRIDE
          : (FREEZE.held - g0) / STRIDE + (t - FREEZE.release) / T2,
    ),
    0.06,
  );
  const freezes = [{ leg: 'FR', a: FREEZE.lift, held: FREEZE.held, release: FREEZE.release, b: FREEZE.land }];
  return {
    D,
    h0,
    h1,
    scale,
    dist,
    distT,
    heading,
    center,
    tracks,
    events,
    swings,
    byLeg,
    air,
    off,
    load,
    sFreeze,
    stop,
    freezes,
    phase: (t) => sample(phaseT, t),
  };
}
