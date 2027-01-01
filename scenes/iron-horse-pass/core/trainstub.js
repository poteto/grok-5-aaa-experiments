//
import * as L from '../layout.js';
const lens = [14.6, 9.4, ...L.CONSIST.slice(1).map((c) => c.length)];
export function standinTrainApi() {
  const frontS = L.trainFrontS,
    stackAt = (t) => L.trackAt(frontS(t) - 3, 0, 4.6);
  const pose = (i, t) => {
    let s = frontS(t);
    for (let k = 0; k < i; k++) s -= lens[k];
    const d = L.trackTangent(s),
      a = -Math.atan2(d[2], d[0]) / 2;
    return { position: L.trackPos(s), quaternion: [0, Math.sin(a), 0, Math.cos(a)] };
  };
  return {
    frontS,
    stackAt,
    state: (t) => ({
      s: frontS(t),
      speed: L.trainSpeed(t),
      effort: 0.8,
      slip: 0,
      beats: frontS(t) / 1.178,
      beatRate: L.trainSpeed(t) / 1.178,
    }),
    beat: (t) => (((frontS(t) / 1.178) % 1) + 1) % 1,
    pose,
    vehicles: lens.map((length) => ({ length })),
    emitters: (t) => [{ kind: 'stack', pos: stackAt(t), strength: 1 }],
    bodies: (t) => {
      let s = frontS(t);
      return lens.map((l) => {
        const c = s - l / 2;
        s -= l;
        return { pos: L.trackPos(c), fwd: L.trackTangent(c), halfLen: l / 2 };
      });
    },
  };
}
