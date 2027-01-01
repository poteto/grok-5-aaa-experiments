import { DURATION } from '../../world/layout.js';

export const TRACK_HZ = 120;
export function buildTrack(fox) {
  const n = Math.ceil(DURATION * TRACK_HZ) + 1;
  const keys = ['root', 'head', 'nose', 'mouth', 'headFwd', 'velocity'];
  const T = { n, breath: new Float32Array(n), shake: new Float32Array(n), snow: new Float32Array(n) };
  for (const k of keys) T[k] = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const e = fox.evaluate(Math.min(i / TRACK_HZ, DURATION));
    for (const k of keys) {
      let v = e[k];
      if (!v)
        v = k === 'mouth' ? e.nose : k === 'headFwd' ? [1, 0, 0] : k === 'velocity' ? [0, 0, 0] : e.root || [0, 0, 0];
      T[k][i * 3] = v[0];
      T[k][i * 3 + 1] = v[1];
      T[k][i * 3 + 2] = v[2];
    }
    T.breath[i] = e.breath || 0;
    T.shake[i] = e.shake || 0;
    T.snow[i] = e.snowOnHead || 0;
  }
  T.at = (k, t) => {
    const f = Math.min(Math.max(t * TRACK_HZ, 0), n - 1.001),
      i = Math.floor(f),
      u = f - i,
      a = T[k];
    return [
      a[i * 3] + (a[i * 3 + 3] - a[i * 3]) * u,
      a[i * 3 + 1] + (a[i * 3 + 4] - a[i * 3 + 1]) * u,
      a[i * 3 + 2] + (a[i * 3 + 5] - a[i * 3 + 2]) * u,
    ];
  };
  T.vel = (k, t) => {
    const h = 1 / 60,
      a = T.at(k, t - h),
      b = T.at(k, t + h);
    return [(b[0] - a[0]) / (2 * h), (b[1] - a[1]) / (2 * h), (b[2] - a[2]) / (2 * h)];
  };
  T.breathAt = (t) => T.breath[Math.min(n - 1, Math.max(0, Math.round(t * TRACK_HZ)))];
  const lin = (a, t) => {
    const f = Math.min(Math.max(t * TRACK_HZ, 0), n - 1.001),
      i = Math.floor(f),
      u = f - i;
    return a[i] + (a[i + 1] - a[i]) * u;
  };
  T.shakeAt = (t) => lin(T.shake, t);
  T.snowAt = (t) => lin(T.snow, t);
  T.shakeSpan = null;
  for (let i = 0, s = -1, last = -1; i <= n; i++) {
    if (i < n && T.shake[i] > 0.05) {
      if (s < 0) s = i;
      last = i;
      continue;
    }
    if (s >= 0 && (i === n || i - last > 0.4 * TRACK_HZ)) {
      const sp = [s / TRACK_HZ, last / TRACK_HZ];
      if (!T.shakeSpan || sp[1] - sp[0] > T.shakeSpan[1] - T.shakeSpan[0]) T.shakeSpan = sp;
      s = -1;
    }
  }
  return T;
}
