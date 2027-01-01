import { SHOTS, shotCam } from '../shotset.js';

export function shotCameras(S) {
  const set = S && S.shotset && Array.isArray(S.shotset.SHOTS) ? S.shotset : { SHOTS, shotCam };
  return set.SHOTS.map((q, i) => {
    const from = +q.from || 0,
      rate = q.rate === undefined ? 1 : +q.rate;
    return { name: String(q.name), cam: (t) => ({ ...set.shotCam(i, (t - from) / rate) }) };
  });
}
