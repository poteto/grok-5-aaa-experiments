import { toWorld } from '../room.js';

const cr = (a, b, c, d, t) =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

export function makePath(mv) {
  const K = mv.keys || [mv.from, mv.to],
    n = K.length - 1,
    ease = mv.ease ?? 0.3;
  const at = (i) => K[Math.max(0, Math.min(n, i))];
  return (u) => {
    u = Math.min(1, Math.max(0, u));
    const e = (u + (u * u * (3 - 2 * u) - u) * ease) * n,
      i = Math.min(n - 1, Math.floor(e)),
      t = e - i;
    const f = (g) => cr(g(at(i - 1)), g(at(i)), g(at(i + 1)), g(at(i + 2)), t);
    const v = (k) => [0, 1, 2].map((j) => f((c) => c[k][j]));
    return { position: v('position'), target: v('target'), fovY: f((c) => c.fovY || 50) };
  };
}
export function worldPath(mv) {
  const p = makePath(mv);
  return (u) => {
    const c = p(u);
    return { position: toWorld(c.position), target: toWorld(c.target), fovY: c.fovY };
  };
}
