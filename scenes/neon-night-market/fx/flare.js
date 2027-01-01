import { FIRE } from './firesim.js';
export function findFlares(strength, dur = 8) {
  const hz = 60,
    s = [];
  for (let i = 0; i <= dur * hz; i++) s.push(strength(i / hz));
  const out = [];
  for (let i = 1; i < s.length; i++) {
    if (s[i] < 0.3 || s[i] < s[i - 1] || (i < s.length - 1 && s[i + 1] > s[i])) continue;
    let lo = true;
    for (let j = Math.max(0, i - 20); j < Math.min(s.length, i + 20); j++)
      if (s[j] > s[i]) {
        lo = false;
        break;
      }
    if (lo && (!out.length || i / hz - out[out.length - 1].tp > 0.6))
      out.push({ tp: i / hz, g: Math.min(1.3, s[i]), k: out.length });
  }
  return out;
}
const len = (FIRE.frames - 1) / FIRE.fps;

export function flareAt(F, t) {
  for (const f of F) {
    let a = t - f.tp + FIRE.peak;
    if (f.lead && t < f.tp) a = FIRE.peak - ((f.tp - t) * FIRE.peak) / f.lead;
    if (a >= 0 && a < len) return [a * FIRE.fps, f.g, f.rot ?? f.k * 2.4 + 0.6];
  }
  return null;
}
export function flarePower(F, t) {
  const q = flareAt(F, t);
  if (!q) return 0;
  const i = Math.floor(q[0]),
    u = q[0] - i;
  return (FIRE.power[i] * (1 - u) + FIRE.power[i + 1] * u) * q[1];
}
