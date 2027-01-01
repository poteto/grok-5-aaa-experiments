import { bodiesAt, companionSkin, companions } from '../physics/manta-body.js';
import { followTrack } from '../manta/follow-track.js';
import { liveBody, liveSkin, leadState, mateState, scaleOf } from './wild-chase-flight.js';

const OFF = 400,
  N = 720 + 2 * OFF,
  key = (t) => Math.min(N - 1, Math.max(0, Math.round(t * 20) + OFF)),
  tOf = (k) => (k - OFF) / 20;
const TAB = new Array(N),
  SK = [new Array(N), new Array(N)];
function pair(t) {
  const k = key(t);
  let B = TAB[k];
  if (!B) {
    const a = liveBody(0, tOf(k)),
      b = liveBody(1, tOf(k)),
      sp = b.span;
    B = TAB[k] = [a, { ...b, radii: [0.56 * sp, 0.26 * sp, 0.4 * sp], offset: -0.05 * sp }];
  }
  return B;
}
const skin = (i, t) => {
  const k = key(t);
  return (SK[i][k] ||= liveSkin(i, tOf(k)));
};

export const chaseBodiesAt = (t) => {
  const B = pair(t);
  if (companions() > 1) {
    const o = bodiesAt(t);
    if (Array.isArray(o) && o.length > 2) return [...B, ...o.slice(2)];
  }
  return B;
};
export const chaseSkin = (t) => skin(0, t);
export const chaseMateSkin = (i, t) => (i ? companionSkin(i, t) : skin(1, t));

export const leadTrack = Object.assign((t) => liveBody(0, t), {
  id: 'manta-lead',
  span: 3.6,
  scale: 1,
  duration: 36,
  loop: false,
  state: leadState,
  skin: (t) => skin(0, t),
});
export const mateTrack = Object.assign((t) => liveBody(1, t), {
  id: followTrack.id,
  span: 3.6 * scaleOf(1),
  scale: scaleOf(1),
  duration: 36,
  loop: false,
  state: mateState,
  skin: (t) => skin(1, t),
});
