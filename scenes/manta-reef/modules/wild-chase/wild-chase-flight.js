import { swimState } from '../manta/swim.js';
import { followState } from '../manta/follow.js';
import { frameOf } from '../manta/motion-loop.js';
import { followTrack, fillPose, poseToWorld, SKIN } from '../manta/follow-track.js';
import { simBend } from '../manta/sim-bend.js';
import { TRACK } from './wild-chase-track.js';

const D = 36;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const NC = TRACK.cols.length,
  HZ = TRACK.hz,
  C = Object.fromEntries(TRACK.cols.map((c, i) => [c, i]));
function reader(A) {
  const n = A.length / NC - 1;
  return (t) => {
    const q0 = (t - TRACK.t0) * HZ,
      q = clamp(q0, 0, n - 1e-6),
      i = Math.floor(q),
      u = q - i,
      o = new Array(NC);
    const b = i * NC,
      c = (i + 1) * NC;
    for (let k = 0; k < NC; k++) {
      const p1 = A[b + k],
        p2 = A[c + k],
        p0 = i ? A[b - NC + k] : 2 * p1 - p2,
        p3 = i + 2 <= n ? A[c + NC + k] : 2 * p2 - p1;
      o[k] = p1 + 0.5 * u * (p2 - p0 + u * (2 * p0 - 5 * p1 + 4 * p2 - p3 + u * (3 * (p1 - p2) + p3 - p0)));
    }
    if (q0 !== q && Math.abs(q0 - q) > 1e-4) {
      const e = (q0 - q) / HZ,
        yaw = o[C.yaw],
        v = Math.max(0.8, o[C.speed]);
      o[0] += Math.sin(yaw) * v * e;
      o[2] += Math.cos(yaw) * v * e;
      o[C.phase] += e * 0.28;
    }
    return o;
  };
}

const MORE = TRACK.more || [];
const R = [reader(TRACK.lead), reader(TRACK.mate), ...MORE.map((m) => reader(m.k))];
export const COUNT = R.length;
export const scaleOf = (k) => (k === 0 ? 1 : k === 1 ? TRACK.mateScale || followTrack.scale : MORE[k - 2].scale || 1);
export const FROM = 0,
  TO = D;
export const inChase = () => true;
export const toFilm = (t) => t;
const home = (k, t) => (k ? followState(clamp(t, 0, D - 0.01)) : swimState(clamp(t, 0, D - 0.01)));

function flown(k, t) {
  const S = home(k, t),
    o = R[k](t),
    yaw = o[C.yaw],
    pit = o[C.pitch],
    cp = Math.cos(pit);
  const p = R[k](t - 0.05),
    q = R[k](t + 0.05),
    past = R[k](t - 0.8),
    u = clamp(t, 0, D - 0.001) / D;
  const speed = o[C.speed],
    turn = o[C.turn],
    coast = clamp(o[C.coast], 0, 1),
    feed = clamp(o[C.feed] || 0, 0, 1);
  const fin = (c) => (c && feed > 0 ? [c[0], c[1], c[2] + (1 - c[2]) * feed, c[3]] : c);
  return {
    ...S,
    u,
    t,
    arc: u,
    position: [o[0], o[1], o[2]],
    forward: [Math.sin(yaw) * cp, Math.sin(pit), Math.cos(yaw) * cp],
    velocity: [0, 1, 2].map((i) => (q[i] - p[i]) * 10),
    speed,
    turn,
    turnRate: turn,
    curvature: turn / Math.max(speed, 0.5),
    bank: o[C.bank],
    phase: o[C.phase],
    beat: o[C.phase],
    beatHz: (q[C.phase] - p[C.phase]) * 10,
    glide: coast,
    pastCurve: past[C.turn] / Math.max(past[C.speed], 0.5),
    amp: o[C.amp],
    coast,
    feed,
    nod: o[C.nod],
    thrust: o[C.thrust],
    join: 1,
    ampL: C.ampL !== undefined ? o[C.ampL] : o[C.amp],
    ampR: C.ampR !== undefined ? o[C.ampR] : o[C.amp],
    trim: C.trim !== undefined ? o[C.trim] : 0,
    heave: C.heave !== undefined ? o[C.heave] : 0,
    cephL: fin(S.cephL),
    cephR: fin(S.cephR),
    body: k,
  };
}
export const leadState = (t) => flown(0, t);
export const mateState = (t) => flown(1, t);
export const stateOf = (k, t) => flown(k, t);

function simOf(k) {
  const col = (o, c, d) => (C[c] !== undefined ? o[C[c]] : d),
    len = (k === 0 ? TRACK.lead : k === 1 ? TRACK.mate : MORE[k - 2].k).length / NC;
  const read = (t) => {
    const o = R[k](t),
      yaw = o[C.yaw],
      pit = o[C.pitch],
      cp = Math.cos(pit);
    return {
      pos: [o[0], o[1], o[2]],
      fwd: [Math.sin(yaw) * cp, Math.sin(pit), Math.cos(yaw) * cp],
      speed: o[C.speed],
      turn: o[C.turn],
      bank: o[C.bank],
      phase: o[C.phase],
      ampL: col(o, 'ampL', o[C.amp]),
      ampR: col(o, 'ampR', o[C.amp]),
      coast: o[C.coast],
      trim: col(o, 'trim', 0),
      heave: col(o, 'heave', 0),
      nod: o[C.nod],
      feed: col(o, 'feed', 0),
      thrust: o[C.thrust],
      amp: o[C.amp],
      pitch: pit,
    };
  };
  const others = Array.from({ length: k }, (_, j) => bendOf(j).phase);
  const B = simBend(read, {
    t0: TRACK.t0,
    t1: TRACK.t0 + (len - 1) / HZ,
    scale: scaleOf(k),
    seed: k,
    twist: k ? 0.8 : 1,
    others,
  });
  return {
    sim: true,
    bendWings(out, off, args) {
      B.bendWings(out, off, args.t ?? 0);
    },
    bendTail(out, off, args) {
      B.bendTail(out, off, args.t ?? 0, args.pitch || 0);
    },
    fins: B.fins,
    heave: B.heave,
    nod: B.nod,
    phase: B.phase,
    extra: B.extra,
  };
}

const flownBend = (k) => simOf(k);
const BENDS = [];
export const leadBend = () => (BENDS[0] ||= flownBend(0));
export const mateBend = () => (BENDS[1] ||= flownBend(1));
export const bendOf = (k) => (k === 0 ? leadBend() : k === 1 ? mateBend() : (BENDS[k] ||= flownBend(k)));

export function bodyPose(U, S) {
  if (!S.join) return;
  const sc = Math.hypot(U[0], U[1], U[2]) || 1,
    B = bendOf(S.body || 0);
  U[16] = B.heave(S.t) / sc;
  U[17] = -B.nod(S.t);
  U[18] = -0.06 * Math.tanh((S.turn || 0) / 0.4);
}

function bodyOf(k, S) {
  return { pos: S.position, fwd: S.forward, up: frameOf(S.forward, S.bank).u, vel: S.velocity, span: 3.6 * scaleOf(k) };
}
export const liveBody = (k, t) => bodyOf(k, flown(k, t));
const PU = new Float32Array(16384);
export function liveSkin(k, t) {
  const S = flown(k, t);
  fillPose(PU, S.t, S, bendOf(k), scaleOf(k));
  bodyPose(PU, S);
  const out = new Float32Array(SKIN.length * 3);
  SKIN.forEach((p, i) => poseToWorld(PU, p, out, i * 3));
  return out;
}
