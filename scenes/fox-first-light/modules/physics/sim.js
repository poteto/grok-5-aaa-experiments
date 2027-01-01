import { World, PHASE } from '../../physics/world.js';
import { Follower } from '../../physics/follower.js';
import { makeFeasible, sampleFeasible } from '../../physics/feasible.js';
import { Chain, chainPreset } from '../../physics/chain.js';
import { Air } from '../../physics/air.js';
import { recordProbe } from '../../physics/probe.js';
import { bake, Clip } from '../../physics/timeline.js';
import { clamp } from '../../physics/util.js';
import { sub } from '../../engine/math.js';
import { T0, HZ, LEGS } from './retake.js';

export const TAIL = { comp: 0.6, hz: [2.0, 3.0], droop: 0.03, bearing: 0.6 };

export const makeWorld = (site, materials, seed = 1, o = {}) =>
  new World({
    seed,
    hz: o.hz || 240,
    t0: T0,
    switches: o.switches || {},
    materials: { ...materials, ...site.materials },
    ground: { ...site.ground, ...o.ground },
  });

export function airFor(w, wind, gusts, bounds) {
  return w.add(new Air(w, { wind, gusts: gusts || [], bounds }));
}

export function simulate({ w, take, R, S, win, mass, air, statics = [], tail = true, full = false }) {
  const { n, spec } = take,
    K = spec.length,
    NT = take.tb.length;
  airFor(w, air.wind, air.gusts, air.bounds);
  const com = new Float64Array(3 * n),
    support = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const t = T0 + i / HZ;
    for (let k = 0; k < 3; k++) com[3 * i + k] = take.com[3 * i + k];
    support[i] = win.authority(t) < 0.99 || win.supports(t) || take.feet.some((f) => f.planted[i]) ? 1 : 0;
  }
  const F = full && makeFeasible({ hz: HZ, t0: T0, n, com, support, mass, mu: 0.7, maxShift: 0, maxForce: 6 });
  if (full) for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) com[3 * i + k] = F.com[3 * i + k];
  const rem = take.feet.map((f) => {
    const r = new Float32Array(n);
    let v = 9;
    for (let i = n - 1; i >= 0; i--) {
      v = f.planted[i] ? v + 1 / HZ : 0;
      r[i] = Math.min(v, 9);
    }
    return r;
  });
  const at = (t) => clamp((t - T0) * HZ, 0, n - 1.00001);
  const g = (A, s, k, i, u) => A[i * s + k] + (A[(i + 1) * s + k] - A[i * s + k]) * u;
  const drive = (t, D) => {
    const f = at(t),
      i = Math.floor(f),
      u = f - i;
    D.heading = g(take.head, 1, 0, i, u);
    D.pitch = g(take.pitch, 1, 0, i, u);
    D.roll = g(take.roll, 1, 0, i, u);
    D.authority = win.authority(t);
    sampleFeasible(F, Math.min(t, T0 + (n - 2) / HZ), D, w.dt);
    take.feet.forEach((ft, l) => {
      const r = D.legs[l];
      r.remain = rem[l][i];
      r.target[0] = g(ft.pos, 3, 0, i, u);
      r.target[1] = g(ft.pos, 3, 1, i, u);
      r.target[2] = g(ft.pos, 3, 2, i, u);
      r.planted = ft.planted[Math.round(f)];
      r.heading = ft.heading[i];
      const L = R ? R.load[l][i] : 0;
      r.load = L > 0 ? L : ft.load ? ft.load[i] : undefined;
    });
    return D;
  };
  const caps = {};
  if (full)
    for (const s of spec)
      if (s.kind === 'body' || s.kind === 'head' || s.kind === 'limb')
        caps[s.name] = w.addCollider({
          name: s.name,
          kind: s.kind,
          ra: s.ra,
          rb: s.rb,
          coat: s.coat,
          mass: s.kind === 'limb' ? 0.3 : 3,
        });
  for (const s of statics) w.addCollider({ kind: 'static', ...s });
  let body;
  const d = [0, 0, 0],
    P = new Float64Array(6);
  const delta = (i, u) => {
    for (let k = 0; k < 3; k++) d[k] = (body ? body.com[k] : g(com, 3, k, i, u)) - g(take.com, 3, k, i, u);
    return d;
  };
  const place = (t, dt) => {
    const f = at(t),
      i = Math.floor(f),
      u = f - i;
    delta(i, u);
    spec.forEach((s, c) => {
      const C = caps[s.name];
      if (!C) return;
      for (let k = 0; k < 6; k++) P[k] = g(take.cap, K * 6, 6 * c + k, i, u) + d[k % 3];
      dt ? C.moveTo(P[0], P[1], P[2], P[3], P[4], P[5], dt) : C.place([P[0], P[1], P[2]], [P[3], P[4], P[5]]);
    });
  };
  place(T0, 0);
  if (full) {
    const legs = LEGS.map((l) => {
      const G = S.legs[l];
      return {
        name: l,
        hip: sub(G.fore ? G.joints.shoulder : G.joints.hip, S.marks.com),
        length: 0.36,
        area: G.fore ? 0.0025 : 0.0023,
        aspect: 1.25,
        r: 0.018,
        mu: 1.2,
        weight: G.fore ? 1.4 : 1,
        maxForce: 320,
      };
    });
    const hull = [
      caps.chest && { collider: caps.chest, shapeK: 0.8 },
      caps.head && { collider: caps.head, shapeK: 0.4 },
    ].filter(Boolean);
    body = w.add(
      new Follower(w, {
        name: 'fox',
        mass,
        inertia: [0.02, 0.16, 0.16],
        legs,
        hullArea: 0.025,
        drive,
        maxSlip: 0.01,
        maxDeviation: 0.012,
        solved: true,
        hull,
        attached: Object.values(caps).filter((c) => c !== caps.chest && c !== caps.head),
      }),
    );
    w.add({
      name: 'rig',
      phase: PHASE.body + 1,
      step(dt, t) {
        place(t + dt, dt);
      },
    });
  }
  let chain = null;
  if (tail && NT > 1) {
    const lengths = take.tb.map((b) => S.bones[b].len),
      Wt = (NT + 1) * 3;
    const guide = (t, out) => {
      const f = at(t),
        i = Math.floor(f),
        u = f - i,
        r = win.relax(t);
      delta(i, u);
      for (let k = 0; k < 3; k++) out[k] = g(take.tail, Wt, k, i, u) + d[k];
      for (let k = 0; k < NT; k++) {
        const o = 3 * k,
          x = g(take.tail, Wt, o + 3, i, u) - g(take.tail, Wt, o, i, u),
          y = g(take.tail, Wt, o + 4, i, u) - g(take.tail, Wt, o + 1, i, u),
          z = g(take.tail, Wt, o + 5, i, u) - g(take.tail, Wt, o + 2, i, u);
        const hl = Math.hypot(x, z) || 1e-6,
          L = Math.hypot(x, y, z) || lengths[k],
          th0 = Math.atan2(y, hl),
          th = th0 - Math.min(TAIL.droop * r * (k < 5 ? 1 : 0.4), Math.max(0, th0 + 1.2));
        const c = Math.cos(th) * L;
        out[o + 3] = out[o] + (x / hl) * c;
        out[o + 4] = out[o + 1] + Math.sin(th) * L;
        out[o + 5] = out[o + 2] + (z / hl) * c;
      }
      return out;
    };
    chain = w.add(
      new Chain(
        w,
        chainPreset('foxTail', {
          count: NT,
          lengths,
          guide,
          damping: 0.65,
          gravityComp: (t) => 0.95 - (0.95 - TAIL.comp) * win.relax(t),
          stiffness: { hz: lengths.map((_, i) => TAIL.hz[0] + ((TAIL.hz[1] - TAIL.hz[0]) * i) / (NT - 1)) },
          bearing: TAIL.bearing,
          maxBend: 0.7,
          muscle: (t) => 1 + 14 * win.stiff(t) * (1 - 0.6 * win.work(t)) + 1.5 * win.brisk(t),
        }),
      ),
    );
    if (caps.hips)
      w.add({
        name: 'tailload',
        phase: PHASE.chain + 1,
        step() {
          let x = 0,
            y = 0,
            z = 0;
          for (let k = 0; k < NT; k++) {
            x += chain.gforce[3 * k];
            y += chain.gforce[3 * k + 1];
            z += chain.gforce[3 * k + 2];
          }
          caps.hips.push(x, y, z);
        },
      });
  }
  const clip = bake(w, win.duration + 1, { hz: HZ, ground: false, observe: full ? recordProbe(w) : undefined });
  if (!full) writeLoads(clip, w.ground, take, R, win);
  return { clip, chain: !!chain };
}

function writeLoads(clip, ground, take, R, win) {
  const n = clip.n,
    P = new Float32Array(13 * n),
    L = new Float32Array(40 * n),
    mu = new Float32Array(4 * n).fill(R?.stats.mu ?? 0.7);
  for (const s of R?.stances || []) for (let i = s.i0; i <= Math.min(s.i1, n - 1); i++) mu[4 * i + s.li] = s.mu;
  for (let i = 0; i < n; i++) {
    const q = Math.min(i, take.n - 1),
      a = Math.max(0, q - 3),
      b = Math.min(take.n - 1, q + 3),
      k = (HZ * HZ) / 9,
      C = take.com;
    const ax = q >= 3 && q < take.n - 3 ? (C[3 * b] + C[3 * a] - 2 * C[3 * q]) * k : 0,
      az = q >= 3 && q < take.n - 3 ? (C[3 * b + 2] + C[3 * a + 2] - 2 * C[3 * q + 2]) * k : 0;
    const auth = win.authority(T0 + i / HZ);
    P.set([C[3 * q], C[3 * q + 1], C[3 * q + 2], take.head[q], take.pitch[q], take.roll[q]], 13 * i);
    take.feet.forEach((f, l) => {
      const x = f.pos[3 * q],
        y = f.pos[3 * q + 1],
        z = f.pos[3 * q + 2],
        on = f.planted[q] ? 1 : 0,
        m = mu[4 * i + l];
      const F = on ? (f.load ? f.load[q] : R ? R.load[l][q] * auth : 0) : 0;
      let sx = ax / 9.81,
        sz = az / 9.81;
      const s = Math.hypot(sx, sz);
      if (s > m) {
        sx *= m / s;
        sz *= m / s;
      }
      L.set(
        [x, y, z, F * sx, F, F * sz, on, on ? Math.max(0, ground.height(x, z) - y) : 0, 0, on ? clamp(s / m, 0, 1) : 0],
        40 * i + 10 * l,
      );
    });
  }
  clip.channels['fox.pose'] = {
    width: 13,
    data: P,
    names: ['x', 'y', 'z', 'heading', 'pitch', 'roll', 'dx', 'dy', 'dz', 'dpitch', 'droll', 'fx', 'fy'],
  };
  clip.channels['fox.legs'] = {
    width: 40,
    data: L,
    meta: { stride: 10, fields: ['x', 'y', 'z', 'fx', 'fy', 'fz', 'planted', 'sink', 'slip', 'grip'] },
  };
}
