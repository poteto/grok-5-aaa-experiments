import { solve, PARENT } from './skel.js';
import { sub, norm, cross, smooth, qmul, qinv, qaxis, qrot, QI } from './util.js';
const win = (t, a, b, c, d) => (t <= a || t >= d ? 0 : smooth(a, b, t) * (1 - smooth(c, d, t)));
const KNEE = -0.18,
  FREE = 0.07,
  ARM = -0.2,
  EARLY = -0.1;

function swivel(pose, J, [a, m, e], ang) {
  const A = J[a],
    M = J[m],
    E = J[e],
    q = qaxis(norm(sub(E.pos, A.pos)), ang);
  pose.rot[a] = qmul(qinv(J[PARENT[a]].quat), qmul(q, A.quat));
  pose.rot[e] = qmul(qinv(qmul(q, M.quat)), E.quat);
}

function swing(pose, J, s, dir, ang) {
  const th = 'thigh' + s,
    u = qrot(qinv(J[PARENT[th]].quat), sub(J['shin' + s].pos, J[th].pos));
  pose.rot[th] = qmul(qaxis(norm(cross(u, dir)), ang), pose.rot[th] || QI);
}
export function f2Fix(sample) {
  return (t) => {
    const r = sample(t);
    if (globalThis.__x13clipRaw || !r?.b) return r;
    const l = win(t, 1.4, 2.3, 3.0, 3.7);
    const a = ARM * win(t, 6.9, 7.8, 8.9, 9.6) + EARLY * win(t, 4.6, 5.1, 5.6, 6.3);
    if (l <= 0 && a === 0) return r;
    const b = { ...r.b, rot: { ...r.b.rot } },
      J = solve(b).joint;
    if (l > 0) {
      swivel(b, J, ['thighL', 'shinL', 'footL'], KNEE * l);
      swing(b, J, 'R', [-1, 0.3, -0.4], FREE * l);
    }
    if (a !== 0) swivel(b, J, ['armR', 'foreR', 'handR'], a);
    return { ...r, b };
  };
}
