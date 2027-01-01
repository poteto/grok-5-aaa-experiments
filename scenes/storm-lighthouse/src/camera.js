import { SHOT_LIST as __RT } from './core/retime.js';

import { OPTICS } from './optics.js';
import { SHOT_LIST } from './core/edit.js';
import { reframeShot } from './modules/reframe/live.js';
import { add, sub, scale, cross, norm, len, mix3, mix, smoothstep, clamp } from './lib/math.js';
import { makeRng } from './lib/rng.js';

export const fovFromMm = (mm) => 2 * Math.atan(OPTICS.sensorHeightMm / 2 / mm);

export function place(az, d, h, mm, ox = 0, ty = 30) {
  const a = (az * Math.PI) / 180,
    p = [-Math.sin(a) * d, h, Math.cos(a) * d];
  const hw = (12 / mm) * (16 / 9) * d,
    fx = -p[0] / d,
    fz = -p[2] / d;
  return { p, a: [-fz * ox * hw, ty, fx * ox * hw] };
}
export const shot = (t0, t1, A, B, o = {}) => {
  const s = place(...A),
    e = place(...B);
  return { t0, t1, p0: s.p, p1: e.p, a0: s.a, a1: e.a, mm0: A[3], mm1: B[3], fStop: 2.8, ...o };
};

export let SHOTS = __RT.map((S) => ({ ...S, sim: S.simOffset }));
export function setShots(s) {
  SHOTS = s;
  rigs.length = 0;
}
export function shotAt(t) {
  let i = 0;
  for (let k = 1; k < SHOTS.length; k++) if (t >= SHOTS[k].t0) i = k;
  return i;
}

const HZ = 240;
let impacts = OPTICS.heroImpacts.map((h) => ({ t: h.t, pos: h.pos, strength: 1 }));
export function setImpacts(list) {
  if (list?.length) {
    impacts = list.filter((h) => (h.strength ?? 1) >= 0.7);
    rigs.length = 0;
  }
}

const rigs = [];
function rig(i) {
  if (rigs[i]) return rigs[i];
  const S = SHOTS[i],
    rng = makeRng(911 + i * 77);
  const n = Math.ceil((S.t1 - S.t0) * HZ) + 2,
    pre = HZ * 3,
    dt = 1 / HZ;
  const out = new Float32Array(n * 5);
  const x = [0, 0, 0],
    v = [0, 0, 0],
    w = [0, 0, 0],
    w2 = [0, 0, 0];
  const om = [7, 8.5, 5].map((o) => o * (S.stiff ?? 1)),
    zeta = 0.55;
  const kicks = [
    ...impacts
      .flatMap((h) => [-24, 0, 24].map((k) => ({ ...h, t: h.t - (S.sim || 0) + k })))
      .map((h) => ({
        t: h.t + 0.12,
        a: (S.kick ?? 1) * clamp(h.strength ?? 1, 0, 1.5) * clamp(180 / len(sub(S.p0, h.pos || [0, 0, 0])), 0.35, 1.4),
      })),
    ...(S.kicks || []).map(([t, a]) => ({ t, a })),
  ];
  const ph = rng.range(0, 6.28);
  let hv = 0,
    hvv = 0;
  for (let k = -pre; k < n; k++) {
    const t = S.t0 + k * dt;
    for (const q of kicks)
      if (t >= q.t && t < q.t + dt) {
        v[0] += 4 * q.a * (i % 2 ? 1 : -1);
        v[1] += 9 * q.a;
        v[2] += 6 * q.a;
      }
    for (let c = 0; c < 3; c++) {
      w[c] += ((rng.next() * 2 - 1) * 60 - w[c]) * dt * 5;
      w2[c] += (w[c] - w2[c]) * dt * 9;
      const F = w2[c] * 9 + Math.sin(t * (0.9 + c * 0.4) + c) * 6;
      const a = F - om[c] * om[c] * x[c] - 2 * zeta * om[c] * v[c];
      v[c] += a * dt;
      x[c] += v[c] * dt;
    }
    const swell = Math.sin(t * 0.62 + ph) + 0.35 * Math.sin(t * 1.1 + ph * 2);
    const ah = 2.2 * (swell - hv) - 1.6 * hvv;
    hvv += ah * dt;
    hv += hvv * dt;
    if (k >= 0) out.set([x[0], x[1], x[2], hv, hvv], k * 5);
  }
  return (rigs[i] = out);
}

export function authoredCamera(t) {
  const i = shotAt(t),
    S = reframeShot(SHOTS[i]),
    R = rig(i);
  const u = clamp((t - S.t0) / (S.t1 - S.t0), 0, 1);
  const ease = S.ease ?? 0.3;
  const e = u * (1 - ease) + ease * smoothstep(0, 1, u);
  const f = clamp((t - S.t0) * HZ, 0, R.length / 5 - 2),
    k = Math.floor(f),
    fr = f - k;
  const ch = (c) => mix(R[k * 5 + c], R[k * 5 + 5 + c], fr);
  let p = mix3(S.p0, S.p1, e),
    a = mix3(S.a0, S.a1, e);
  p = [p[0], p[1] + ch(3) * (S.heave ?? 0.3), p[2]];
  const d = len(sub(a, p)),
    fw = norm(sub(a, p)),
    r = norm(cross(fw, [0, 1, 0])),
    up = cross(r, fw);
  const mm = mix(S.mm0, S.mm1, e),
    fov = fovFromMm(mm);
  const g = (S.shake ?? 0.012) * d * fov * 0.8;
  a = add(a, add(scale(r, ch(0) * g), scale(up, ch(1) * g)));
  const roll = (S.roll ?? 0) + ch(2) * 0.006 * (S.rollShake ?? 1) + ch(4) * 0.012 * (S.heave ?? 0.3);
  const upv = norm(add([0, Math.cos(roll), 0], scale(r, Math.sin(roll))));
  const focus = S.focus
    ? Array.isArray(S.focus)
      ? mix(S.focus[0], S.focus[1], smoothstep(S.focus[2] ?? 0, S.focus[3] ?? 1, u))
      : S.focus
    : d;
  return {
    position: p,
    target: a,
    up: upv,
    fovY: fov,
    focusDistance: focus,
    fStop: S.fStop,
    focalMm: mm,
    shot: i,
    ev: S.ev,
    shaftGain: S.shaftGain,
    dofGain: S.dofGain,
    editT: t,
    simShift: S.sim || 0,
    poolX: S.poolX,
    shutter: S.shutter,
  };
}

export function aimInShot(i, t, sx, r, y) {
  const c = authoredCamera(t),
    f = sub(c.target, c.position);
  const base = Math.atan2(f[2], f[0]) + Math.atan(sx * Math.tan(c.fovY / 2) * (16 / 9));
  const d = [Math.cos(base), Math.sin(base)],
    o = [c.position[0], c.position[2]];
  const b = o[0] * d[0] + o[1] * d[1],
    k = o[0] ** 2 + o[1] ** 2 - r * r,
    s = -b + Math.sqrt(Math.max(0, b * b - k));
  return [o[0] + d[0] * s, y, o[1] + d[1] * s];
}

export function pointInFrame(t, sx, sy, y) {
  const c = authoredCamera(t),
    f = norm(sub(c.target, c.position)),
    r = norm(cross(f, [0, 1, 0])),
    u = cross(r, f);
  const k = Math.tan(c.fovY / 2),
    d = norm(add(f, add(scale(r, sx * k * (16 / 9)), scale(u, sy * k))));
  const s = clamp((y - c.position[1]) / Math.max(d[1], 0.05), 1200, 6000);
  return [c.position[0] + d[0] * s, y, c.position[2] + d[2] * s];
}
