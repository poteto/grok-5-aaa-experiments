export const MARGIN = 0.003;
export const TURN = 3;
export const HEIGHT = 1080;
export const ASPECT = 16 / 9,
  ASPECT_MARGIN = 0.02;
export const WORTH = 40000;
const UP = [0, 1, 0];
function axes(c, out) {
  const a = c.position,
    b = c.target,
    u = c.up || UP;
  let x = b[0] - a[0],
    y = b[1] - a[1],
    z = b[2] - a[2];
  const l = Math.hypot(x, y, z) || 1;
  x /= l;
  y /= l;
  z /= l;
  let i = y * u[2] - z * u[1],
    j = z * u[0] - x * u[2],
    k = x * u[1] - y * u[0];
  const n = Math.hypot(i, j, k) || 1;
  out[0] = x;
  out[1] = y;
  out[2] = z;
  out[3] = i / n;
  out[4] = j / n;
  out[5] = k / n;
  return out;
}
const P0 = new Float64Array(6),
  P1 = new Float64Array(6);
const apart = (o) => Math.hypot(P0[o] - P1[o], P0[o + 1] - P1[o + 1], P0[o + 2] - P1[o + 2]);
export function onPath(c, p, tol = MARGIN) {
  const a = c.position,
    b = c.target,
    e = p.position,
    f = p.target;
  const d = Math.hypot(f[0] - e[0], f[1] - e[1], f[2] - e[2]) || 1,
    m = tol * d + 1e-3;
  for (let i = 0; i < 3; i++) if (Math.abs(a[i] - e[i]) > m || Math.abs(b[i] - f[i]) > 2 * m) return false;
  if (!(Math.abs(c.fovY - p.fovY) < Math.max(0.005, tol * 2) * p.fovY + 0.01)) return false;
  axes(c, P0);
  axes(p, P1);
  const turn = TURN * tol + 1e-3 / d;
  return apart(0) <= turn && apart(3) <= turn;
}
export const selectHeight = (given, target, on) => given || (on ? HEIGHT : Math.max(HEIGHT, target || HEIGHT));
export function stretchAt(list, t) {
  for (let i = 0; i < list.length; i++) if (t < list[i].t1) return list[i];
  return list[list.length - 1];
}
export function clearCounts(S) {
  const s = S.stats,
    c = S.culled,
    p = S.pass;
  for (const k in s) s[k] = 0;
  s.main = s.prepass = s.shadow = s.draws = 0;
  for (const k in c) c[k] = 0;
  for (const k in p) delete p[k];
}
