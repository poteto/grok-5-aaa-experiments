//
//
//
import { shotInfo } from './camtrack.js';

const NEAR = 8,
  FADE = 10,
  NONE = Object.freeze({});
//
const ONE = ['exposure', 'contrast', 'sat', 'saturation'],
  ZERO = ['ev', 'stops', 'tint'];
const WARM = ['warmth', 'temperature', 'temp'],
  TONE = ['shade', 'shadows', 'shadowTint', 'shadowsTint', 'light', 'highlights', 'highlightTint', 'highlightsTint'];
const WHITE = ['white', 'whiteBalance'];
const toward = (v, n, k) => n + (v - n) * (1 - k);

export function fadeGrade(g, k) {
  if (!g || typeof g !== 'object') return k < 0.5 ? g : NONE;
  const o = {};
  for (const [f, v] of Object.entries(g)) {
    const white = WHITE.includes(f) || TONE.includes(f),
      arr = white || f === 'lift';
    let n = ONE.includes(f)
      ? 1
      : ZERO.includes(f) || f === 'lift'
        ? 0
        : WARM.includes(f) || TONE.includes(f)
          ? Math.abs(v) > 100
            ? 6500
            : 0
          : null;
    if (arr && (Array.isArray(v) || ArrayBuffer.isView(v))) o[f] = Array.from(v, (x) => toward(x, white ? 1 : 0, k));
    else if (arr && v && typeof v === 'object') {
      o[f] = {};
      for (const c in v) o[f][c] = toward(v[c], white ? 1 : 0, k);
    } else if (n !== null && Number.isFinite(v)) o[f] = n === 6500 ? 6500 * (v / 6500) ** (1 - k) : toward(v, n, k);
    else if (k < 0.5) o[f] = v;
  }
  return o;
}

//
export function freeWeight(a, o) {
  const p = a.position,
    q = a.target;
  const dx = q[0] - p[0],
    dy = q[1] - p[1],
    dz = q[2] - p[2],
    rx = o[0] - p[0],
    ry = o[1] - p[1],
    rz = o[2] - p[2];
  const l2 = dx * dx + dy * dy + dz * dz || 1,
    near = Math.min(2 * NEAR, Math.max(NEAR, 0.3 * Math.sqrt(l2)));
  const u = Math.min(1, Math.max(0, (dx * rx + dy * ry + dz * rz) / l2));
  const k = Math.min(1, Math.max(0, (Math.hypot(rx - dx * u, ry - dy * u, rz - dz * u) - near) / FADE));
  return k * k * (3 - 2 * k);
}

export function freeLook(cam, a, t) {
  const k = freeWeight(a, cam.position),
    o = { ...cam, exposure: a.exposure, shutter: a.shutter ?? 1 / 120, grade: a.grade };
  if (k <= 0) return o;
  o.exposure = (a.exposure || 1) ** (1 - k);
  o.grade = k >= 1 ? NONE : fadeGrade(a.grade ?? shotInfo(t, cam).grade, k);
  return o;
}
