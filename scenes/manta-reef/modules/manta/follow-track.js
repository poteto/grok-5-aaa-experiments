import * as layout from '../../scene/layout.js';
import { FOLLOW, followState, followAlong } from './follow.js';
import { BEND, strokeWave, ownBend } from './bend.js';
import { frameOf, pitchOf, clamp } from './motion-loop.js';
import { leadingZ, trailingZ, zOf } from './shape.js';

const TAU = Math.PI * 2;
export const FOLLOW_SPAN = (layout.MANTA_DISC_WIDTH || 3.6) * FOLLOW.scale;
const SCALE = FOLLOW_SPAN / 3.6;

let bend = null;

export const followBend = () => (bend ||= ownBend(followAlong, { drift: 2.6, scale: SCALE }));
const clock = (t) => ((t % layout.DURATION) + layout.DURATION) % layout.DURATION;

export function followBody(t) {
  const S = followState(t),
    F = frameOf(S.forward, S.bank);
  return { pos: S.position, fwd: S.forward, up: F.u, vel: S.velocity, span: FOLLOW_SPAN };
}

export function fillPose(U, t, S, bnd, scale) {
  const F = frameOf(S.forward, S.bank);
  U.set(
    [
      ...F.l.map((v) => v * scale),
      0,
      ...F.u.map((v) => v * scale),
      0,
      ...F.f.map((v) => v * scale),
      0,
      ...S.position,
      1,
    ],
    0,
  );
  const q = S.phase,
    flapW = 1 - S.glide;
  U.set([-0.04 * strokeWave(q - 0.1, S.hold) * flapW, -pitchOf(q, flapW), -S.turn * 0.03, 0], 16);
  bnd.bendWings(U, 48, {
    t: bnd.sim ? (S.t ?? t) : clock(t),
    phase: q,
    hold: S.hold,
    glide: S.glide,
    glideV: 0.56,
    turn: clamp(S.turn / 0.3, -1, 1),
    loopA: TAU * S.u,
  });
  const x = (12 + 4 * BEND.n + BEND.tailN) * 4;
  if (bnd.extra && U.length >= x + 32) bnd.extra(U, x, S.t ?? t);
  return S;
}

export function poseToWorld(U, p, out, o, wings = true) {
  let [x, y, z] = p;
  const ax = Math.abs(x),
    side = x >= 0 ? 1 : -1;
  if (wings && ax > BEND.x0) {
    const f = clamp((ax - BEND.x0) / ((BEND.x1 - BEND.x0) / (BEND.n - 1)), 0, BEND.n - 1),
      i = Math.min(Math.floor(f), BEND.n - 2),
      w = f - i;
    const k = 48 + ((side > 0 ? 0 : 2 * BEND.n) + 2 * i) * 4,
      A = (c) => U[k + c] + (U[k + 8 + c] - U[k + c]) * w;
    const cx = A(2),
      cz = A(3),
      tw = A(4),
      pz = A(6),
      dz = z - pz,
      cb = A(7),
      r = Math.min(dz, 0);
    const c = 1 / Math.sqrt(1 + tw * tw),
      s = tw * c,
      yy = y + cb * r * r,
      h = dz * s + yy * c;
    x = (A(0) - cz * h) * side;
    y = A(1) + cx * h;
    z = pz + (dz - 0.6 * cb * cb * r * r * r) * c - yy * s + A(5);
  }
  x += U[18] * z * z;
  const c = Math.cos(U[17]),
    s = Math.sin(U[17]);
  [y, z] = [c * y - s * z + U[16], s * y + c * z];
  for (let e = 0; e < 3; e++) out[o + e] = U[e] * x + U[4 + e] * y + U[8 + e] * z + U[12 + e];
}

export const SKIN = [];
for (let i = 0; i <= 14; i++) {
  const x = -1.75 + 0.25 * i || 1e-3,
    a = leadingZ(Math.abs(x)),
    b = trailingZ(Math.abs(x));
  for (const u of [0.1, 0.5, 0.9]) SKIN.push([x, 0, a + (b - a) * u]);
}
const U = new Float32Array((12 + 4 * BEND.n + BEND.tailN) * 4);

export function followSkin(t) {
  fillPose(U, t, followState(t), followBend(), SCALE);
  const out = new Float32Array(SKIN.length * 3);
  SKIN.forEach((p, i) => poseToWorld(U, p, out, i * 3));
  return out;
}

export function followTail(t) {
  const S = fillPose(U, t, followState(t), followBend(), SCALE),
    off = (12 + 4 * BEND.n) * 4,
    out = new Float32Array(BEND.tailN * 3);
  followBend().bendTail(U, off, { t: clock(t), pitch: pitchOf(S.phase, 1 - S.glide) });
  const z0 = zOf(0.425);
  for (let i = 0; i < BEND.tailN; i++)
    poseToWorld(
      U,
      [U[off + 4 * i], U[off + 4 * i + 1], z0 - (BEND.tailL * i) / (BEND.tailN - 1) + U[off + 4 * i + 2]],
      out,
      3 * i,
      false,
    );
  return out;
}

export const followTrack = Object.assign(followBody, {
  id: 'manta-follower',
  span: FOLLOW_SPAN,
  scale: SCALE,
  duration: layout.DURATION,
  loop: layout.mantaPath?.open !== true,
  state: followState,
  skin: followSkin,
  tail: followTail,
});
