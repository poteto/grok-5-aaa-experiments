import { LEGS, cloneControls, mixControls } from './pose.js';
import { HANDOVER, offsetXZ, setLeg } from './motion.js';
import { clamp, mix, ramp, hold, bump, track, snap, drift, bake, sample, blur, N, tOf } from './stalk_curves.js';
import { planGait, FREEZE } from './stalk_gait.js';
import { bakeTail, bakeHang } from './stalk_tail.js';

const softFloor = (x, lo, k = 0.06) => {
  const d = x - lo;
  return d >= k ? x : d <= -k ? lo : lo + ((d + k) * (d + k)) / (4 * k);
};

export function buildStalk(env) {
  const { skel, H, solver, handover: HO } = env;
  const G = planGait(env),
    S = G.scale;
  const span = skel.legs.FR.joints.shoulder[0] - skel.legs.HR.joints.hip[0];
  const standY = HO.com[1] - H(HO.com[0], HO.com[2]);
  const lift = clamp(skel.marks.com[1] - 0.0435 - standY, 0, 0.06);
  const gAt = (t, f) => {
    const [x, z] = G.center(t),
      [px, pz] = offsetXZ(x, z, G.heading(t), f, 0);
    return H(px, pz);
  };
  const gF = blur(
      bake((t) => gAt(t, span / 2)),
      0.15,
    ),
    gH = blur(
      bake((t) => gAt(t, -span / 2)),
      0.15,
    );
  const slope = (t) => Math.atan2(sample(gF, t) - sample(gH, t), span) * 0.7;
  const walk = (t) => 1 - ramp(6.6, 7.3, t);
  const moving = blur(
    bake((t) => clamp((G.dist(t + 0.05) - G.dist(t - 0.05)) / 0.1 / 0.35, 0, 1)),
    0.12,
  );
  const { air, off, load } = G;
  const unF = blur(
      bake((t, i) => air.FR[i] - air.FL[i]),
      0.06,
    ),
    unH = blur(
      bake((t, i) => air.HR[i] - air.HL[i]),
      0.06,
    );
  const rise = (L, R) => {
    const raw = bake((t, i) => Math.max(air[L][i], air[R][i]) - 0.9 * (load[L][i] + load[R][i]));
    const b = blur(raw, 0.08),
      m = blur(b, 0.5);
    let peak = 1e-6;
    for (let i = 0; i < N; i++) if (moving[i] > 0.8) peak = Math.max(peak, Math.abs(b[i] - m[i]));
    return bake((t, i) => clamp((b[i] - m[i]) / peak, -1, 1) * moving[i]);
  };
  const riseF = rise('FL', 'FR'),
    riseH = rise('HL', 'HR');
  const RISE = 0.013 * S;
  const strF = bake((t, i) => (off.FR[i] - off.FL[i]) / 0.2);
  const RL = FREEZE.release,
    sh = RL - 3.88;
  const settle = (t) => hold(2.8, 3.3, RL, RL + 0.52, t);
  const bodyF = track(0, [
    [2.8, 3.25, -0.018],
    [3.35, RL - 0.08, -0.008],
    [RL, RL + 0.52, 0],
    [6.6, 7.0, 0.012],
    [7.05, 7.5, 0.006],
    [7.55, 8.05, 0.02],
    [8.3, 9.18, 0],
  ]);
  const bodyY = track(1, [
    [2.8, 3.3, 1.1],
    [RL + 0.02, RL + 0.52, 1],
    [6.7, 7.45, 1.0],
    [8.3, 9.18, 0],
  ]);
  const bodyP = track(-0.02, [
    [2.8, 3.3, 0.03],
    [RL + 0.02, RL + 0.52, -0.02],
    [6.7, 7.45, 0.02],
    [8.3, 9.18, HO.pitch],
  ]);
  const bodyA = track(0.12, [
    [2.8, 3.3, 0.2],
    [RL + 0.02, RL + 0.52, 0.12],
    [6.75, 7.45, 0.1],
    [8.3, 9.18, HO.arch],
  ]);
  const breath = (t) => Math.sin(t * 3.2);
  const LEAD = 0.16;
  const yawMoves = [
    [1.0, 1.5, 0.08],
    [2.0, 2.5, 0.0],
    [3.0, 3.3, 0.14],
    [3.38, 3.64, 0.2],
    [3.95 + sh, 4.35 + sh, 0.02],
    [5.0, 5.5, 0.08],
    [5.8, 6.3, 0.0],
    [6.95, 7.3, -0.12],
    [7.4, 7.88, 0.66],
    [8.15, 8.4, 0.58],
    [8.5, 9.1, 0.0],
  ];
  const hYaw = snap(0.02, yawMoves, 0.04);
  const hPitch = snap(
    -0.04,
    [
      [3.0, 3.35, -0.02],
      [3.92 + sh, 4.35 + sh, -0.04],
      [6.45, 6.8, -0.1],
      [6.82, 7.42, 0.01],
      [7.45, 7.9, 0.02],
      [8.4, 9.16, HO.headPitch],
    ],
    0.04,
  );
  const hRoll = snap(
    0,
    [
      [3.05, 3.4, 0.08],
      [3.92 + sh, 4.35 + sh, 0.0],
      [7.0, 7.36, -0.28],
      [7.48, 7.92, 0.32],
      [8.2, 8.45, 0.28],
      [8.5, 9.12, 0.0],
    ],
    0.05,
  );
  const nPitch = track(-0.42, [
    [2.9, 3.3, -0.38],
    [3.9 + sh, 4.4 + sh, -0.42],
    [6.8, 7.44, 0.04],
    [7.46, 7.95, 0.06],
    [8.4, 9.16, HO.neckPitch],
  ]);
  const nYaw = track(
    0,
    yawMoves.map(([a, b, v], i) => [a + 0.04, Math.min(b + 0.08, (yawMoves[i + 1]?.[0] ?? 99) + 0.04), v * 0.55]),
  );
  const chestFollow = track(
    0,
    yawMoves.map(([a, b, v], i) => [a + 0.08, Math.min(b + 0.15, (yawMoves[i + 1]?.[0] ?? 99) + 0.08), v]),
  );
  const lookAhead = track(
    0,
    yawMoves.map(([a, b, v]) => [a - LEAD, a - LEAD + 0.12, v]),
  );
  const earTrack = (v0, keys) =>
    [0, 1, 2].map((j) =>
      snap(
        v0[j],
        keys.map((k) => [k[0], k[0] + 0.16, k[j + 1]]),
        0.06,
      ),
    );
  const earR = earTrack(
    [0.0, 0.12, -0.1],
    [
      [0.85, 0.15, 0.1, -0.08],
      [1.6, 0.0, 0.13, -0.1],
      [2.66, -0.08, 0.18, -0.12],
      [2.9, 0.16, 0.16, -0.1],
      [3.35, -0.1, 0.2, -0.12],
      [3.9 + sh, 0.0, 0.13, -0.1],
      [4.85, 0.15, 0.1, -0.08],
      [5.6, 0.0, 0.13, -0.1],
      [6.4, -0.08, 0.18, -0.12],
      [6.7, -0.1, 0.18, -0.13],
      [7.26, 0.16, 0.1, -0.08],
      [7.8, 0.14, 0.12, -0.08],
      [8.0, 0.02, 0.16, -0.12],
      [8.3, -0.1, 0.16, -0.1],
      [8.8, 0.0, 0.18, -0.04],
    ],
  );
  const earL = earTrack(
    [0.0, 0.12, -0.1],
    [
      [0.4, 0.14, 0.1, -0.08],
      [1.1, 0.0, 0.13, -0.1],
      [2.0, 0.15, 0.1, -0.08],
      [2.7, -0.08, 0.18, -0.12],
      [3.5, 0.18, 0.12, -0.08],
      [3.95 + sh, 0.0, 0.13, -0.1],
      [5.65, 0.15, 0.1, -0.08],
      [6.45, -0.08, 0.18, -0.12],
      [6.72, 0.12, 0.17, -0.12],
      [7.28, -0.1, 0.14, -0.12],
      [7.82, -0.1, 0.14, -0.14],
      [8.3, 0.16, 0.12, -0.08],
      [8.8, 0.0, 0.18, -0.04],
    ],
  );
  const flick = (t, list) => list.reduce((s, a) => s + bump(a, a + 0.18, t), 0);
  const blinks = [0.75, 2.3, 4.55, 6.2, 7.0, 8.5];
  const blink = (t) => blinks.reduce((s, a) => Math.max(s, hold(a, a + 0.06, a + 0.09, a + 0.2, t)), 0);
  const stance = (t) => ramp(6.5, 7.3, t);
  const creep = (t) => 1 - ramp(6.7, 7.45, t);
  function trunk(c, t) {
    const uF = sample(unF, t),
      uH = sample(unH, t),
      mv = sample(moving, t);
    const cr = creep(t),
      calmR = 1 - 0.25 * cr;
    const rF = sample(riseF, t) * RISE * calmR,
      rH = sample(riseH, t) * RISE * calmR;
    const st = settle(t),
      br = breath(t);
    const [x, z] = G.center(t);
    const h = G.heading(t);
    const follow = chestFollow(t);
    const latF = -uF * 0.022 * S,
      latH = -uH * 0.022 * S;
    const lat = 0.5 * (latF + latH) + 0.01 * S * follow;
    const [px, pz] = offsetXZ(x, z, h, bodyF(t) * S, lat);
    const a = sample(gF, t),
      b = sample(gH, t);
    c.com = [
      px,
      0.5 * (a + b) + standY + bodyY(t) * lift + 0.5 * (rF + rH) + 0.0015 * br - (0.03 + 0.003 * st) * S * cr,
      pz,
    ];
    c.heading = h + (latF - latH) / span;
    c.pitch = slope(t) + mix(bodyP(t), 0.0, cr) + (0.8 * (rF - rH)) / span;
    const chestRoll = 0.13 * uF,
      hipRoll = 0.13 * uH - 0.04 * st;
    c.roll = 0.5 * (chestRoll + hipRoll);
    c.twist = chestRoll - hipRoll + 0.06 * follow;
    c.hipRoll = 0;
    c.bend = -0.08 * clamp(sample(strF, t), -1.3, 1.3) * mv + 0.12 * follow;
    c.arch = mix(bodyA(t), 0.03, cr) + (0.03 * (rH - rF)) / RISE + 0.01 * br;
    c.archBias = -0.3 * st * (1 - cr);
  }
  const atlas = skel.bones[skel.index.head].head,
    nb0 = skel.bones[skel.index.neck1].head;
  const neckLen = Math.hypot(atlas[0] - nb0[0], atlas[1] - nb0[1]);
  const neckOf = (c, t, fix = 0) =>
    softFloor(nPitch(t) - (c.pitch - slope(t)) + fix - 0.26 * creep(t), -0.55 - 0.3 * creep(t));
  const tmp = cloneControls(HO);
  const headY = bake((t) => {
    trunk(tmp, t);
    tmp.neckPitch = neckOf(tmp, t);
    tmp.headPitch = hPitch(t) - tmp.pitch;
    tmp.neckYaw = nYaw(t);
    tmp.headYaw = hYaw(t);
    return solver.point(tmp, 'head', atlas)[1];
  });
  const headYs = blur(headY, 0.22);
  const tail = bakeTail({
    sway: blur(
      bake((t, i) => unH[i] * moving[i]),
      0.08,
    ),
    hipY: bake((t, i) => riseH[i] * RISE + bodyY(t) * lift - 0.5 * span * bodyP(t)),
    dist: G.distT,
    hipYaw: bake((t, i) => -0.05 * unH[i]),
    moving,
    G,
  });
  const hang = bakeHang(
    env,
    (t) => {
      trunk(tmp, t);
      return tmp;
    },
    (t) => (0.105 + 0.015 * ramp(6.6, 7.4, t) - 0.015 * creep(t)) * S,
  );
  let guard = null;
  function raw(t) {
    const c = cloneControls(HO);
    trunk(c, t);
    if (guard) c.com[1] -= sample(guard, t);
    const w = walk(t);
    const fix = clamp((sample(headYs, t) - sample(headY, t)) / neckLen, -0.08, 0.08) * 0.8 * w;
    const calm = 1 - 0.4 * settle(t);
    c.neckPitch = neckOf(c, t, fix + 0.01 * drift(t, 1) * calm);
    c.neckYaw = nYaw(t) - c.bend / 2 - (c.heading - G.heading(t));
    c.neckCurve = 0.04 * (1 - w);
    c.neckRoll = 0.3 * hRoll(t);
    c.headPitch = hPitch(t) - (0.14 + 0.03 * Math.sin(t * 2.3)) * creep(t) - c.pitch + 0.01 * drift(t, 4) * calm;
    c.headYaw = hYaw(t) - c.bend / 2 - (c.heading - G.heading(t)) + 0.01 * drift(t, 6) * calm;
    c.headRoll = hRoll(t) + 0.012 * drift(t, 7) * calm;
    const lead = clamp(lookAhead(t) - hYaw(t), -0.5, 0.5);
    c.gazeYaw = clamp(lead * 0.5, -0.2, 0.2);
    c.gazePitch = clamp((hPitch(t + 0.1) - hPitch(t)) * 0.5, -0.12, 0.12);
    c.blinkL = c.blinkR = blink(t);
    c.pupil = mix(0.45, 0.6, ramp(6.4, 7.2, t));
    c.breath = 0.5 + 0.5 * breath(t);
    const nod = clamp((nPitch(t) - nPitch(t - 0.08)) * 0.4, -0.06, 0.06);
    for (const [e, tr, fl] of [
      [c.earL, earL, [1.7, 5.3, 8.15]],
      [c.earR, earR, [2.3, RL - 0.18, 6.1]],
    ]) {
      const f = flick(t, fl);
      e.yaw = tr[0](t) + 0.08 * f;
      e.pitch = tr[1](t) + 0.5 * (hPitch(t) + 0.1) - nod - 0.06 * f;
      e.spread = tr[2](t) + 0.03 * f;
      e.tip = 0.4 * (tr[1](t - 0.05) - tr[1](t)) + 0.06 * f;
    }
    hang(c, t);
    c.tailYaw = 0;
    c.tailSide = 0;
    c.tailY.fill(0);
    tail(c, t, 1);
    for (const l of LEGS) {
      setLeg(c, l, G.tracks[l].at(t));
      const k = c.legs[l],
        o = sample(off[l], t) / S,
        ai = sample(air[l], t);
      if (l[0] === 'F') {
        k.scap = 0.5 * clamp(o, -0.15, 0.15) + 0.06 * ai + (l === 'FR' ? 0.08 * settle(t) : 0);
        k.scap += (1.0 * clamp(o, -0.1, 0.1) + 0.1) * stance(t);
        k.splay = 0.06 + 0.04 * ai;
        k.upright = 0.35 * creep(t) * (1 - ai);
        let peel = 0;
        for (const sw of G.byLeg[l]) if (t > sw.a - 0.2 && t < sw.a + 0.2) peel += bump(sw.a - 0.18, sw.a + 0.18, t);
        k.flex += 0.15 * peel;
      } else {
        k.splay = 0.08 + 0.06 * ai;
        k.flex += clamp(-1.2 * o, -0.1, 0.1) * (1 - ai);
      }
    }
    return c;
  }
  const need = new Float64Array(N);
  for (let i = 0; i < N; i += 2) {
    const t = tOf(i);
    if (t < -1 || t > HANDOVER) continue;
    const c = raw(t);
    for (const l of LEGS) {
      if (!c.legs[l].planted) continue;
      const g = skel.legs[l],
        ch = g.chain.slice(g.fore ? 1 : 0);
      const L = (skel.bones[ch[0]].len + skel.bones[ch[1]].len + skel.bones[ch[2]].len) * (g.fore ? 1.0 : 0.95);
      const R = solver.legPoint(c, l, skel.bones[ch[0]].head),
        p = c.legs[l].target;
      const hz = Math.hypot(R[0] - p[0], R[2] - p[2]),
        dy = R[1] - p[1];
      const lim = Math.sqrt(Math.max(0.01, L * L - hz * hz));
      need[i] = Math.max(need[i], dy - lim);
    }
    c.com[1] -= need[i] - 0.004;
    for (let k = 0; k < 10 && solver.solve(c).slip > 0; k++) {
      need[i] += 0.005;
      c.com[1] -= 0.005;
    }
    if (i + 1 < N) need[i + 1] = need[i];
  }
  if (need.some((v) => v > 0)) {
    const wide = bake((t, i) => {
      let m = 0;
      for (let j = Math.max(0, i - 30); j < Math.min(N, i + 31); j++) m = Math.max(m, need[j]);
      return m;
    });
    guard = blur(wide, 0.1);
  }
  function controls(t) {
    if (t >= HANDOVER) return cloneControls(HO);
    const c = raw(t),
      m = ramp(HANDOVER - 0.8, HANDOVER - 0.02, t);
    if (m <= 0) return c;
    const o = mixControls(c, HO, m);
    for (const l of LEGS) {
      o.legs[l].target = c.legs[l].target;
      o.legs[l].heading = c.legs[l].heading;
      o.legs[l].planted = c.legs[l].planted;
    }
    return o;
  }
  return { controls, events: G.events, plan: G, guard };
}
