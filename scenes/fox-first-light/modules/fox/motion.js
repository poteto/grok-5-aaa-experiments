import { FOX_PATH } from '../../world/layout.js';
import { LEGACY_BEATS as BEATS } from './anim_clock.js';
import { clamp, lerp, smoothstep, smootherstep, keyed } from '../../engine/math.js';
import { LEGS, defaultControls, fwdOf, rightOf, standAt, mixControls } from './pose.js';

export const HANDOVER = BEATS.listenEnd;
export const SINK = 0.03;

export const headingTo = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
export const JUMP_HEADING = headingTo(FOX_PATH.stalkEnd, FOX_PATH.pounceLand);

export const offsetXZ = (x, z, h, f, r) => {
  const F = fwdOf(h),
    R = rightOf(h);
  return [x + F[0] * f + R[0] * r, z + F[2] * f + R[2] * r];
};

export const ease = smootherstep;
export const window4 = (a, b, c, d, t) => smoothstep(a, b, t) * (1 - smoothstep(c, d, t));
export { keyed, clamp, lerp, smoothstep };

export const wander = (t, s = 0) =>
  0.5 * Math.sin(t * 1.13 + s * 12.9) + 0.3 * Math.sin(t * 2.31 + s * 7.1) + 0.2 * Math.sin(t * 3.97 + s * 3.3);

export function handoverPose(env) {
  const { skel, H } = env,
    c = defaultControls(skel);
  const [x, z] = FOX_PATH.stalkEnd,
    h = JUMP_HEADING;
  c.heading = h;
  c.com = [x, H(x, z) + skel.marks.com[1] - SINK - 0.028, z];
  c.pitch = -0.03;
  c.arch = 0.07;
  c.neckPitch = -0.25;
  c.headPitch = -0.28;
  c.earL.pitch = c.earR.pitch = 0.2;
  c.tailLift = -0.45;
  c.tailCurl = 0.5;
  c.tailP = [-0.04, -0.04, -0.03, -0.01, 0.02, 0.03, 0.04, 0.04];
  const stagger = { FL: 0.035, FR: -0.065, HL: 0.06, HR: -0.02 };
  for (const l of LEGS) {
    const b = skel.legs[l].joints.ball;
    const [px, pz] = offsetXZ(x, z, h, b[0] - skel.marks.com[0] + stagger[l], b[2]);
    Object.assign(c.legs[l], { target: standAt(H, px, pz, SINK), heading: h, planted: 1 });
  }
  return c;
}

export function footTrack(env, leg, steps, swing) {
  const { H, skel } = env,
    fore = skel.legs[leg].fore;
  for (const s of steps) {
    s.sink ??= SINK;
    s.strength ??= 0.4;
    s.g = H(s.x, s.z);
    s.p = standAt(H, s.x, s.z, s.sink);
  }
  const events = steps.map((s) => {
    const [x, z] = offsetXZ(s.x, s.z, s.h, 0.014, 0);
    return {
      kind: 'paw',
      leg,
      t0: s.t0,
      t1: s.t1,
      x,
      y: s.g,
      z,
      radius: fore ? 0.03 : 0.028,
      depth: s.sink,
      dir: [Math.cos(s.h), Math.sin(s.h)],
      strength: s.strength,
    };
  });
  function at(t) {
    let i = 0;
    while (i < steps.length - 1 && t >= steps[i + 1].t0) i++;
    const a = steps[i],
      b = steps[i + 1];
    if (t < a.t1 || !b)
      return { target: a.p.slice(), heading: a.h, flex: 0, toe: 0, toeFree: 0, splay: 0.05, scap: 0, planted: 1, u: 0 };
    const u = (t - a.t1) / (b.t0 - a.t1),
      bell = Math.sin(Math.PI * u);
    const sh = {
      lift: 0.06 * bell,
      move: smootherstep(0, 1, u),
      flex: (fore ? 0.9 : 0.3) * bell,
      toe: 0.4 * bell,
      toeFree: 0.8 * bell,
      dx: 0,
      dz: 0,
      ...(swing ? swing(u, a, b, t) : {}),
    };
    const target = [
      lerp(a.p[0], b.p[0], sh.move) + sh.dx,
      lerp(a.p[1], b.p[1], sh.move) + sh.lift,
      lerp(a.p[2], b.p[2], sh.move) + sh.dz,
    ];
    return {
      target,
      heading: lerp(a.h, b.h, sh.move),
      flex: sh.flex,
      toe: sh.toe,
      toeFree: sh.toeFree,
      splay: 0.05,
      scap: 0,
      planted: 0,
      u,
    };
  }
  return { at, events, steps };
}

export function setLeg(c, l, s) {
  const { u, ...rest } = s;
  Object.assign(c.legs[l], rest);
}
