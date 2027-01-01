import { add, sub, norm, reject, qaxis, qinv, qmul, qrot, qfromto, xf, D2R } from './math.js';
import { DIM, ik2, boneQ } from './rig.js';
import { repose } from './holdlayer.js';

const LIFT = [
  17.2, 20.9, 23.9, 26.4, 28.2, 29.5, 30.1, 30.1, 30.1, 30.1, 30, 29.9, 29.9, 29.8, 29.6, 29.5, 29.5, 29.4, 29.3, 29.2,
  29, 28.5, 27.7, 26.4, 24.6, 22.1, 19.2, 15.9, 11.7, 6.9, 3.2, 1.1, 0.2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.1, 0.7, 2.2, 4.6, 7.9, 10.8, 12.9, 14.7, 16.2, 17.3, 18,
  18.5, 18.7, 19, 19.3, 19.8, 20.4, 21.1, 21.8, 22.6, 23.2, 23.8, 24.2, 24.5, 24.6, 24.7, 24.8, 24.7, 24.7, 24.6, 24.3,
  23.8, 23, 21.7, 20.1, 18.1, 14.7, 10, 5.6, 2.3, 0.5, 0,
];
const BOOT = { yaw: -4, off: [0.005, 0, 0.008], pivot: [0, -0.1, 0.06] };
/*                                                                          */
export function releg(P, s, an, fq) {
  const L = P.leg[s],
    N = s ? 'R' : 'L';
  const pole = reject(sub(L.kn, L.hp), norm(sub(L.an, L.hp)));
  const m = ik2(L.hp, an, DIM.thigh, DIM.shin, pole, 0.15),
    e1 = norm(sub(m.mid, L.hp)),
    e2 = norm(sub(m.end, m.mid));
  const t1 = boneQ(e1, m.pole),
    t2 = boneQ(e2, qrot(qfromto(e1, e2), qrot(t1, [0, 0, 1])));
  const leg = P.leg.slice();
  leg[s] = { ...L, kn: m.mid, an: m.end, bend: m.bend, q1: t1, q2: t2, fq };
  return {
    ...P,
    leg,
    B: {
      ...P.B,
      ['thigh' + N]: { q: t1, p: L.hp },
      ['shin' + N]: { q: t2, p: m.mid },
      ['foot' + N]: { q: fq, p: m.end },
    },
  };
}
function liftHand(r, t) {
  const u = t * 30;
  if (u >= LIFT.length - 1) return r;
  const i = Math.max(0, Math.floor(u)),
    w = Math.max(0, u - i),
    h = (LIFT[i] + (LIFT[i + 1] - LIFT[i]) * w) / 1000;
  if (h <= 0) return r;
  const H = r.P.B.handR,
    p = xf(r.T, H.p),
    n = norm([0, p[1], p[2]]);
  return { ...r, P: repose(r.P, 1, add(H.p, qrot(qinv(r.T.q), [0, n[1] * h, n[2] * h])), H.q) };
}
function seatBoot(r) {
  const F = r.P.B.footL,
    q = qmul(F.q, qaxis([0, 1, 0], BOOT.yaw * D2R));
  const c = add(add(F.p, qrot(F.q, BOOT.pivot)), qrot(F.q, BOOT.off));
  return { ...r, P: releg(r.P, 0, sub(c, qrot(q, BOOT.pivot)), q) };
}
export function f2wideC(C) {
  const top = globalThis.__cfg || {};
  if ((C.shot || C.id) !== 'wide' || top.f2wideC === false || top.outside?.parts?.f2wideC === false) return;
  if ((C.energy ?? top.energy ?? 1) < 0.99) return;
  const crew = C.built?.astro?.crew || {};
  const lay = (body, f) => {
    if (body?.layer?.f2c) body.layer.f2c((r, t) => (globalThis.__x13clipRaw || !r.P ? r : f(r, t)));
  };
  if (crew.A?.holdLayer) {
    lay(crew.A, liftHand);
    for (const it of C.items || []) if (it.id === 'astro.A.gloveR') it.o?.deform?.flush?.();
  }
  lay(crew.B, seatBoot);
}
