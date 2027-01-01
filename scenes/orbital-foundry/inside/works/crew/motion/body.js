import { L } from '../layout.js';
import * as m from './math.js';
import { pose, chestOf } from './rig.js';
const { add, sub, mul, madd, len, norm, qrot, qinv, qbasis, perp, clamp } = m;
export const SAT = L.sat,
  DEP = L.deployer;
export const [HX, HY, HZ] = SAT.handle;
export const half = SAT.size.map((v) => v / 2);
export const Z0 = [0, 0, 0];
export const qxy = (x, y) => {
  x = norm(x);
  const yy = norm(perp(y, x));
  return qbasis(x, yy, m.cross(x, yy));
};
export const qI = m.qnorm(DEP.quat || m.QI);
export const SEAT = madd(DEP.seat, DEP.axis || m.Y, half[1]);
export const handleAt = (c, q, sx) => add(c, qrot(q, [sx * HX, HY, HZ]));

const boxGap = (l, c, h) => {
  const x = Math.abs(l[0] - c[0]) - h[0],
    y = Math.abs(l[1] - c[1]) - h[1],
    z = Math.abs(l[2] - c[2]) - h[2];
  return Math.hypot(Math.max(x, 0), Math.max(y, 0), Math.max(z, 0)) + Math.min(Math.max(x, y, z), 0);
};
export const DISH = { c: [-0.07, 0.31, -0.04], n: norm([-0.475, 0.825, 0.305]), r: 0.2 };
/*                                                    */
export function satGap(s, p) {
  const l = qrot(qinv(s.quat), sub(p, s.pos));
  const body = Math.min(boxGap(l, [0, -0.055, 0], [0.24, 0.205, 0.26]), boxGap(l, [0, -0.085, 0], [0.31, 0.185, 0.3]));
  const d = sub(l, DISH.c),
    h = m.dot(d, DISH.n),
    r = len(madd(d, DISH.n, -h));
  const dish = Math.hypot(Math.max(r - DISH.r, 0), Math.max(Math.abs(h) - 0.04, 0));
  const scope = len(sub(l, [0.15, 0.22, 0.16])) - 0.08;
  return Math.min(body, dish, scope);
}
export function satGrips(satAt) {
  const on = (p) => (t) => {
    const s = satAt(t);
    return add(s.pos, qrot(s.quat, p));
  };
  const dir = (d) => (t) => qrot(satAt(t).quat, d);
  const clear = (p, t) => satGap(satAt(t), p);
  return {
    on,
    dir,
    clear,
    handle: (sx, o = {}) => ({
      on: 'sat',
      kind: 'rail',
      r: SAT.handleR || 0.016,
      at: on([sx * HX, HY, HZ]),
      axis: dir(SAT.handleAxis || m.Z),
      ref: dir(m.X),
      clear,
      ...o,
    }),
    palm: (p, n, o = {}) => ({
      on: 'sat',
      kind: 'flat',
      grip: 1,
      r: 0.06,
      at: on(madd(p, n, 0.003)),
      palm: dir(n),
      ref: dir(Math.abs(n[1]) > 0.9 ? m.X : m.Y),
      clear,
      ...o,
    }),
  };
}
export const withHands = (s, tr, t) => {
  const ch = chestOf(s);
  return { ...s, hand: { L: tr.L(t, ch), R: tr.R(t, ch) } };
};
export function emit(s, who, contacts) {
  const p = pose(s);
  for (const h of 'LR') {
    const H = s.hand[h];
    if (H.held)
      contacts.push({
        who,
        hand: h,
        on: H.on,
        at: H.at,
        dir: H.axis ? mul(norm(H.axis), H.sign || 1) : H.palm,
        r: H.r || 0.018,
        kind: H.kind,
      });
  }
  p.look = s.look;
  return p;
}
/*                                      */
export function bake(fn, T = 10, hz = 30, win = 4) {
  const n = Math.ceil(T * hz) + 1;
  let cur = [];
  for (let i = 0; i < n; i++) cur.push(fn(i / hz));
  if (win)
    for (let p = 0; p < 2; p++)
      cur = cur.map((_, i) => {
        let a = Z0;
        for (let j = -win; j <= win; j++) a = add(a, cur[clamp(i + j, 0, n - 1)]);
        return mul(a, 1 / (2 * win + 1));
      });
  return (t) => {
    const u = clamp(t * hz, 0, n - 1.001),
      i = Math.floor(u);
    return m.mix(cur[i], cur[i + 1], u - i);
  };
}
/*                                                                                             */
export function keepReach(pairs, lo0 = 0.4, hi0 = 0.58) {
  let mv = Z0;
  for (let i = 0; i < 8; i++)
    for (const [s, g, w = 1, lo1, hi1] of pairs) {
      const lo = lo1 ?? lo0,
        hi = hi1 ?? hi0;
      const d = sub(g, add(s, mv)),
        l = len(d);
      if (l > hi) mv = madd(mv, d, ((l - hi) / l) * 0.8 * w);
      else if (l < lo) mv = madd(mv, d, ((l - lo) / l) * 0.8 * w);
    }
  return mv;
}
