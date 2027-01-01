import { closeViews } from '../l2/lod-views.js';
import { CAMS } from './structure-hidden.js';
import { sub, dot, cross, norm } from './geo.js';
const V = CAMS.map((c) => {
  const d = [c[3] - c[0], c[4] - c[1], c[5] - c[2]],
    l = Math.hypot(...d);
  return { p: c, f: d.map((v) => v / l), k: (2 * Math.tan((c[6] * Math.PI) / 360)) / 1080 };
});
function filmPx(x, y, z, r = 0, n = V.length) {
  let best = 0;
  for (let i = 0; i < n; i++) {
    const v = V[i],
      a = x - v.p[0],
      b = y - v.p[1],
      c = z - v.p[2],
      l = Math.hypot(a, b, c);
    if ((a * v.f[0] + b * v.f[1] + c * v.f[2]) / l < 0.5 - r / l) continue;
    const px = Math.max(0.1, l - r * 0.7) * v.k;
    (!best || px < best) && (best = px);
  }
  return best;
}
const LV = [
  [
    [-1.144, 4.272, -2.27, 1.616, 4.729, 0.679, 38.96],
    'bffefffffffffffffffdfffffffffffffffffffff8ffffc0ffffe0fffff8fffffcfffffeffffffff7fff',
  ],
  [
    [-1.586, 3.9, -1.974, 0.154, 2.734, 2.08, 38.2],
    'fff001fff803fffc03fffe03ffff03ffffe37fffe337fff30ffffb87ffff87fff78fffff9fffffbfffff',
  ],
  [
    [0.232, 3.697, 4.957, -0.424, 2.417, 2.448, 41.02],
    'fff3bcfff298fffffefff791ff87f0fffff0fffff8dffffcbffffefffffefffffffffffffbfffffffbff',
  ],
].map(([c, s]) => {
  const e = c.slice(0, 3),
    f = norm(sub(c.slice(3, 6), e)),
    r = norm(cross(f, [0, 1, 0]));
  return { e, f, r, u: cross(r, f), ty: Math.tan((c[6] * Math.PI) / 360), s };
});
function lit(x, y, z, rad = 0.1) {
  let best = -1;
  for (const v of LV) {
    const d = [x - v.e[0], y - v.e[1], z - v.e[2]],
      w = dot(d, v.f);
    if (w < 0.1) continue;
    const sx = dot(d, v.r) / ((w * v.ty * 16) / 9),
      sy = dot(d, v.u) / (w * v.ty),
      m = rad / (w * v.ty);
    if (Math.abs(sx) > 1 + m * 0.56 || Math.abs(sy) > 1 + m) continue;
    best = 0;
    const cx = Math.floor((sx * 0.5 + 0.5) * 24),
      cy = Math.floor((0.5 - sy * 0.5) * 14),
      n = Math.min(2, 1 + Math.floor(m * 7));
    for (let j = -n; j <= n; j++)
      for (let i = -n; i <= n; i++) {
        const a = cx + i,
          b = cy + j;
        if (a < 0 || b < 0 || a > 23 || b > 13) continue;
        const q = b * 24 + a;
        if (parseInt(v.s[q >> 2], 16) & (8 >> (q & 3))) return 1;
      }
  }
  return best;
}
function calm(x, y, z) {
  if (y > 4.6) return !1;
  const v = LV[2],
    d = [x - v.e[0], y - v.e[1], z - v.e[2]],
    w = dot(d, v.f);
  return w > 0 && Math.abs(dot(d, v.r)) < (w * v.ty * 16) / 9 + 0.6 && Math.abs(dot(d, v.u)) < w * v.ty + 0.6;
}
const GAIN = {
  rail: 0.7,
  jamb: 0.5,
  berth: 3,
  bags: 3.6,
  rack: 8,
  panel: 4,
  'suit-a': 3.4,
  deployer: 2.7,
  'suit-b': 0.9,
  'back-a': 0.8,
  satellite: 8,
  glove: 8,
};
function close(x, y, z, rad = 0.2, behind = 3, sr = rad) {
  const L = closeViews([x, y, z], rad, { owner: 'frame', behind });
  if (!L.length) return null;
  let v = L[0],
    best = 1e9,
    error = 0;
  for (const q of L) {
    const d = [x - q.eye[0], y - q.eye[1], z - q.eye[2]],
      l = Math.hypot(...d),
      s = Math.max(0.1, l - sr * 0.7) / Math.max(l, 0.1);
    error = Math.max(error, q.error * s);
    const off =
      Math.hypot(dot(d, q.right) / (q.depth * q.tx), dot(d, q.up) / (q.depth * q.ty)) - (q.budget >= 2e6 ? 0.6 : 0);
    off < best && ((best = off), (v = q));
  }
  const fp = filmPx(x, y, z, sr) || v.filmError / 0.9;
  error = Math.min(error, fp * 0.62);
  let k = GAIN[v.name] || 1.5;
  for (const q of closeViews([x, y, z], sr * 1.1, { owner: 'frame', behind: 20 })) {
    const g = GAIN[q.name] || 1.5;
    q.budget < 5e5
      ? (k = Math.max(k, v.shot === 'work' ? 7 : g))
      : v.budget < 2e6
        ? (k = Math.max(k, g * 0.8))
        : q.budget < 1e6 && (k = Math.max(k, 1.3));
  }
  return { error, film: Math.max(fp * 1.3, error * 1.8), edge: Math.min(0.012, v.edge * k), k, name: v.name };
}
function facing(p, n, rad = 0.5) {
  for (const q of closeViews(p, rad, { owner: 'frame', behind: 3 }))
    if ((q.eye[0] - p[0]) * n[0] + (q.eye[1] - p[1]) * n[1] + (q.eye[2] - p[2]) * n[2] > -0.3) return !0;
  return !1;
}
export { calm, close, facing, filmPx, lit };
