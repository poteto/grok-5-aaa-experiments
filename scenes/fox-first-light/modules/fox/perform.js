import { LEGACY_BEATS as B, warpPerformance } from './anim_clock.js';
const DURATION = B.loopEnd;
import { clamp, smoothstep, rng } from '../../engine/math.js';
import { LEGS, makeSolver, writeMatrices, cloneControls, toWorld } from './pose.js';
import { HANDOVER, handoverPose } from './motion.js';
import { buildStalk } from './act_stalk.js';
import { buildPounce } from './act_pounce.js';

const HZ = 120,
  T0 = -0.5,
  T1 = DURATION + 0.5;

export function buildPerformance(o) {
  return warpPerformance(buildAuthored(o));
}
function buildAuthored({ skel, terrain, seed = 1, pose, hook }) {
  let H = (x, z) => terrain.height(x, z);
  const solver = makeSolver(skel, H);
  const env = { skel, H, seed, solver, handover: null };
  env.handover = handoverPose(env);
  const A = buildStalk(env),
    P = buildPounce(env);
  const stance = (t) => smoothstep(6.2, 7.0, t) * (1 - smoothstep(9.3, 9.8, t));
  let controls = (t) => {
    const c = t < HANDOVER ? A.controls(t) : P.controls(t),
      s = 0.6 * stance(t);
    if (s > 0) for (const l of ['FL', 'FR']) c.legs[l].upright = Math.max(c.legs[l].upright || 0, s);
    return c;
  };
  if (pose) {
    const fixed = typeof pose === 'function' ? pose(env) : testPose(env, pose);
    controls = () => fixed;
  }
  const breathEvents = [];
  const R = rng(seed * 31 + 5);
  for (const [t, s, d, e] of [
    [0.6, 0.5, 0.8, 0],
    [2.5, 0.5, 0.8, 0],
    [5.0, 0.5, 0.8, 0],
    [7.0, 0.45, 0.7, 0],
    [12.7, 0.75, 0.26, 0.5],
    [14.4, 0.75, 0.55, 0.6],
    [16.3, 0.65, 0.5, 0.5],
    [17.6, 0.5, 0.45, 0.3],
    [19.2, 0.45, 0.42, 0.25],
  ])
    breathEvents.push({ t: t + (R() - 0.5) * 0.1, strength: s, duration: d, exertion: e, mouth: 0 });
  const flow = (t) => {
    let f = 0;
    for (const e of breathEvents) {
      const u = (t - e.t) / e.duration;
      if (u > 0 && u < 1) f = Math.max(f, e.strength * Math.sin(Math.PI * u) ** 1.5);
    }
    return f;
  };
  const hk =
    hook && !pose
      ? hook({ env, controls, solver, H, events: [...A.events, ...P.events], impact: P.impact, breath: breathEvents })
      : null;
  if (hk) {
    controls = hk.controls;
    if (hk.H) H = hk.H;
  }
  const nb = skel.bones.length,
    n = Math.round((T1 - T0) * HZ) + 1,
    NC = 10;
  const Q = new Float32Array(n * nb * 7),
    C = new Float32Array(n * NC),
    plants = [];
  let maxSlip = 0,
    slipAt = 0;
  for (let i = 0; i < n; i++) {
    const t = T0 + i / HZ,
      c = controls(t),
      T = solver.solve(c);
    if (hk?.post) hk.post(T, t, c);
    if (t >= 0 && t <= DURATION && T.slip > maxSlip) {
      maxSlip = T.slip;
      slipAt = t;
    }
    for (let b = 0; b < nb; b++) {
      const o = (i * nb + b) * 7,
        q = T[b].q;
      const sg =
        i > 0 &&
        q[0] * Q[o - nb * 7] + q[1] * Q[o - nb * 7 + 1] + q[2] * Q[o - nb * 7 + 2] + q[3] * Q[o - nb * 7 + 3] < 0
          ? -1
          : 1;
      for (let k = 0; k < 4; k++) Q[o + k] = q[k] * sg;
      Q[o + 4] = T[b].p[0];
      Q[o + 5] = T[b].p[1];
      Q[o + 6] = T[b].p[2];
    }
    C.set([...c.com, c.heading, H(c.com[0], c.com[2]), c.shake, c.snow, c.blinkL, c.blinkR, c.pupil], i * NC);
    plants.push(
      LEGS.filter((l) => c.legs[l].planted > 0.5).map((l) => {
        const k = c.legs[l];
        return {
          kind: 'paw',
          leg: l,
          x: k.target[0],
          y: H(k.target[0], k.target[2]),
          z: k.target[2],
          radius: 0.03,
          depth: 0.03,
          strength: 0.4,
        };
      }),
    );
  }
  const seek = (t) => {
    const f = clamp((t - T0) * HZ, 1, n - 3),
      i = Math.floor(f);
    return [i, f - i];
  };
  const cr = (A_, o, s, u) => {
    const a = A_[o - s],
      b = A_[o],
      c = A_[o + s],
      d = A_[o + 2 * s];
    return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
  };
  const ch = (t, k) => {
    const [i, u] = seek(t);
    return cr(C, i * NC + k, NC, u);
  };
  const lin = (t, k) => {
    const [i, u] = seek(t);
    return C[i * NC + k] * (1 - u) + C[(i + 1) * NC + k] * u;
  };
  const bone = (t, b) => {
    const [i, u] = seek(t),
      o = (i * nb + b) * 7,
      s = nb * 7;
    const q = [0, 1, 2, 3].map((k) => cr(Q, o + k, s, u)),
      l = Math.hypot(...q);
    return { q: q.map((v) => v / l), p: [4, 5, 6].map((k) => cr(Q, o + k, s, u)) };
  };
  const tmp = new Array(nb);
  const matrices = (t, out = new Float32Array(nb * 16)) => {
    for (let b = 0; b < nb; b++) tmp[b] = bone(t, b);
    return writeMatrices(skel, tmp, out);
  };
  const at = (t, b, r) => {
    const T = [];
    T[b] = bone(t, b);
    return solver.carry(T, b, r);
  };
  const com = (t) => [ch(t, 0), ch(t, 1), ch(t, 2)];
  let contactEvents = [...(hk?.events || [...A.events, ...P.events])]
    .filter((e) => e.t1 > -2.5 && e.t0 < DURATION)
    .map((e) => ({ ...e, t1: Math.min(e.t1, DURATION + 1) }))
    .sort((a, b) => a.t0 - b.t0);
  contactEvents = contactEvents.filter((e) => {
    if (e.kind === 'paw' && Math.abs(e.t0 - HANDOVER) < 1e-3) {
      const p = contactEvents.find(
        (o) =>
          o.kind === 'paw' &&
          o.leg === e.leg &&
          Math.abs(o.t1 - HANDOVER) < 1e-3 &&
          Math.hypot(o.x - e.x, o.z - e.z) < 0.005,
      );
      if (p) {
        p.t1 = e.t1;
        p.strength = Math.max(p.strength, e.strength);
        p.depth = Math.max(p.depth, e.depth);
        return false;
      }
    }
    return true;
  });
  const noseEv = contactEvents.find((e) => e.kind === 'nose');
  const phase = (t) =>
    t < B.stalkEnd
      ? 'stalk'
      : t < B.listenEnd
        ? 'listen'
        : t < B.crouchEnd
          ? 'crouch'
          : t < B.launch
            ? 'launch'
            : t < B.impact
              ? 'flight'
              : t < B.emerge
                ? 'dive'
                : t < B.shakeEnd
                  ? 'shake'
                  : t < B.restEnd
                    ? 'rest'
                    : 'trot';
  const I = skel.index,
    M = skel.marks;
  function evaluate(t) {
    const c = com(t),
      a = com(t - 0.02),
      b = com(t + 0.02),
      h = ch(t, 3);
    const [i] = seek(t);
    const contacts = plants[i].slice();
    if (!pose && noseEv && t >= noseEv.t0 && t < noseEv.t1)
      contacts.push({ kind: 'nose', x: noseEv.x, y: noseEv.y, z: noseEv.z, radius: 0.07, depth: 0.3, strength: 1 });
    const head = at(t, I.head, M.head),
      nose = at(t, I.head, M.nose),
      at0 = at(t, I.head, skel.atlas);
    const f = [nose[0] - at0[0], nose[1] - at0[1], nose[2] - at0[2]],
      fl = Math.hypot(...f);
    return {
      root: [c[0], ch(t, 4), c[2]],
      com: c,
      velocity: c.map((_, k) => (b[k] - a[k]) / 0.04),
      head,
      nose,
      mouth: at(t, I.jaw, M.mouth),
      headFwd: f.map((v) => v / fl),
      breath: flow(t),
      contacts,
      fwd: [Math.cos(h), 0, Math.sin(h)],
      phase: phase(t),
      snowOnHead: clamp(lin(t, 6), 0, 1),
      shake: clamp(lin(t, 5), 0, 1),
    };
  }
  const channels = (t) => ({
    blinkL: clamp(lin(t, 7), 0, 1),
    blinkR: clamp(lin(t, 8), 0, 1),
    pupil: lin(t, 9),
    breath: 0.5 + 0.5 * Math.sin(t * 3.2),
  });
  return {
    matrices,
    evaluate,
    channels,
    contactEvents: pose ? [] : contactEvents,
    breathEvents: pose ? [] : breathEvents,
    impact: P.impact,
    debug: { maxSlip, slipAt, env, controls, solver },
  };
}

export function testPose(env, pose) {
  const { skel } = env,
    c = cloneControls(env.handover);
  const name = typeof pose === 'string' ? pose : pose.name;
  c.com[1] += 0.03;
  c.neckPitch = 0;
  c.headPitch = 0;
  c.arch = 0.05;
  c.pitch = 0;
  const lift = (l, d, o) => {
    Object.assign(c.legs[l], {
      target: env.solver.legPoint(
        c,
        l,
        skel.legs[l].joints.ball.map((v, i) => v + d[i]),
      ),
      planted: 0,
      toeFree: 1,
      ...o,
    });
  };
  if (name === 'lift') {
    c.com[1] -= 0.05;
    c.neckPitch = -0.4;
    c.headPitch = -0.15;
    lift('FR', [0.08, 0.11, 0], { flex: 1.1, toe: 0.4 });
  }
  if (name === 'turn') {
    c.neckYaw = 0.3;
    c.headYaw = 0.6;
    c.headRoll = 0.25;
  }
  if (name === 'crouch') {
    c.com[1] -= 0.11;
    c.arch = 0.25;
    c.neckPitch = -0.4;
  }
  if (name === 'arch') {
    c.com[1] += 0.35;
    c.pitch = -0.35;
    c.arch = 0.95;
    c.neckPitch = -0.2;
    c.headPitch = -0.4;
    c.tailFloor = 0;
    c.tailLift = 0.1;
    for (const l of LEGS)
      lift(l, l[0] === 'F' ? [0.08, 0.08, 0] : [-0.08, 0.05, 0], { flex: l[0] === 'F' ? 0.6 : 0.2, toe: 0.5 });
  }
  if (name === 'extend') {
    c.com[1] += 0.2;
    c.pitch = 0.45;
    c.arch = -0.1;
    c.headPitch = -0.6;
    c.tailFloor = 0;
    for (const l of LEGS)
      lift(l, l[0] === 'F' ? [0.02, 0.12, 0] : [-0.16, 0.04, 0], { flex: l[0] === 'F' ? 1.0 : 0, toe: 0.5 });
  }
  if (name === 'twist') {
    c.twist = 1.4;
    c.headRoll = 0.6;
  }
  if (typeof pose === 'object') for (const k in pose) if (k !== 'name') c[k] = pose[k];
  return c;
}
