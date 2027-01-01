import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  dist,
  norm,
  mix,
  lerp,
  clamp,
  smooth,
  qaxis,
  qmul,
  qinv,
  qrot,
  qslerp,
  qlook,
  xf,
  xinv,
  D2R,
} from '../math.js';
import { DIM, GRIP, fromCom } from '../rig.js';
import { perform } from '../motion.js';
import {
  SOFT,
  sgn,
  turn,
  comFor,
  frameOf,
  keyed,
  leg,
  publish,
  gripAt,
  fitHold,
  loose,
  shoulder,
  pace,
  glide,
  wander,
} from './kit.js';
import { repair } from './repair.js';
import { easeLimbs as x13clipLimbs } from './x13clip-f2-body-limbs.js';
import { wideC } from '../x13clip-out-wide-ease.js';
function toolGrip() {
  try {
    const g = SOFT?.grips?.('tool')?.find((g) => g.hold);
    if (g) return g.point;
  } catch {}
  return [0, 0.26, 0.02];
}
export function aboard(G, E = 1, shift = 0, cfg = {}) {
  if (shift && typeof shift === 'object') {
    cfg = shift;
    shift = cfg.shift || 0;
  }
  const shot = cfg.shot || G.shot || 'wide',
    close = shot === 'work-2';
  E = cfg.energy ?? (close ? E / 0.67 : E);
  const k = pace(E, 1, 0.67);
  const h = G.L.hatch;
  const o = {
    ...(close
      ? { legR: [55, 95, 0], side: -0.12, top: 0.36, heading: -18 }
      : {
          legR: [50, 90, 0],
          side: -0.22,
          tuck: true,
          top: 0.28,
          deep: 0.25,
          legL: [55, 95, 0],
          lo: [-0.18, 0.42, 0.42],
          hi: [-0.16, 0.58, 0.44],
        }),
    ...(cfg.hatch || {}),
  };
  const n = G.normal(h.th),
    C0 = G.hull(h.x, h.th, 0),
    X = [1, 0, 0],
    Zt = cross(X, n);
  const at3 = (x, y, z) => mad(mad(mad(C0, X, x), n, y), Zt, z);
  const loc = (p) => {
    const v = sub(p, C0);
    return [dot(v, X), dot(v, n), dot(v, Zt)];
  };
  const END = Math.max(5, G.duration || G.L.shots?.[shot] || (close ? 7 : 5));
  const hd = (o.heading ?? 8) * D2R,
    face = norm(add(mul(X, -Math.cos(hd)), mul(Zt, Math.sin(hd))));
  const left = cross(n, face);
  const att = (lean, yaw, roll = 0) => {
    const f = turn(face, n, yaw);
    return qlook(f, norm(add(add(mul(n, Math.cos(lean)), mul(f, Math.sin(lean))), mul(left, roll))));
  };
  const back = (d, y, l = o.side ?? 0.04) => mad(mad(mad(C0, face, 0.05 - d), n, y), left, l);
  const contacts = [{ hand: 2, t0: -9, t1: 99, p: C0 }];
  const top = o.top ?? 0.4;
  const hx = h.len / 2 - 0.16,
    hz = h.w / 2 - 0.16;
  const inside = (p) => {
    const l = loc(p);
    const m = smooth(0.1, 0.3, l[1]);
    const cx = clamp(l[0], -hx, hx),
      cz = clamp(l[2], -hz, hz);
    return at3(lerp(cx, l[0], m), l[1], lerp(cz, l[2], m));
  };
  const legR = o.legR || [15, 45, 8];
  const legs = (s, t) => {
    const u = glide(-1, END + 1, t) * k;
    return s
      ? leg(s, legR[0] + 8 * u, legR[1] + 6 * u, legR[2])
      : leg(s, (o.legL?.[0] ?? 30) + 10 * u, (o.legL?.[1] ?? 60) - 8 * u, o.legL?.[2] ?? 8);
  };
  if (close) {
    const sill = G.rails.sill;
    const go = (t) => glide(0.5, END + 0.8, t);
    const q0 = att(0.06, -0.22 * k),
      q1 = att(0.12, 0.1 * k, -0.04);
    const c0 = comFor(q0, DIM.chest, back(0.2, top - 0.1 * k)),
      c1 = comFor(q1, DIM.chest, back(0.14, top + 0.04));
    const tr = keyed(
      (t) => {
        const u = go(t);
        return { q: qslerp(q0, q1, u), c: mad(mix(c0, c1, u), n, 0.01 * wander(t, 1)) };
      },
      -0.5,
      END + 0.3,
    );
    const TC = frameOf(tr),
      tOn = o.tOn ?? 4.2;
    let held = false;
    if (sill) {
      const ax = norm(sub(sill.b, sill.a)),
        L = dist(sill.a, sill.b),
        sh = xf(TC(tOn), shoulder(1));
      const want = mad(sh, face, o.ahead ?? 0.22),
        p = mad(sill.a, ax, clamp(dot(sub(want, sill.a), ax), 0.15, L - 0.15));
      if (dist(p, sh) < 0.64) {
        held = true;
        contacts.push(
          fitHold(1, tOn, 99, () => ({ p, axis: ax, out: n }), TC, {
            hold: 'rail',
            on: 'sill',
            still: true,
            extra: { reach: 1.6, close: 0.3 },
            solve: { rollSpan: 60, slip: 40 },
          }).contact,
        );
      }
    }
    const C = perform(tr, {
      contacts,
      energy: 0.5,
      pelvis: (t) => [-0.15, -0.12 * go(t) * k, 0],
      legs,
      free: (s, t) => {
        const F = TC(t),
          u = glide(3.6, END + 0.5, t) * k;
        const w = s ? mix([-0.3, 0.26, 0.34], [-0.34, 0.2, 0.4], go(t)) : mix([0.2, 0.26, 0.34], [0.18, 0.42, 0.38], u);
        return loose(s, xf(xinv(F), inside(xf(F, w))), {
          grip: lerp(0.35, 0.2, s ? 0 : u),
          pole: [sgn(s) * (s ? 0.5 : 0.15), -1, -0.2],
        });
      },
    });
    publish(C);
    if (G.shot && cfg.repair !== false) repair(C, shot, 'C', { end: END, rail: sill, L: G.L });
    if (G.shot && cfg.repair !== false) x13clipLimbs(C, shot, 'C', E);
    C.softContacts = [
      { bag: 'tool', type: 'tool', off: true },
      { tether: 'C', from: 'tool', off: true },
    ];
    C.events = [
      { t: tOn - 1.6, dur: 1.6, who: 'C', what: held ? 'takes the sill rail' : 'leans out of the hatch' },
      { t: 3.6, dur: END - 3.6, who: 'C', what: 'turns to watch A come home' },
    ];
    return C;
  }
  const go = (t) => glide(0.6, END + 0.8, t),
    lift = (t) => glide(2.0, END + 0.8, t);
  const q0 = att(0.04, -0.14 * k),
    q1 = att(0.12, 0.04);
  const dp = o.deep ?? 0;
  const c0 = comFor(q0, DIM.chest, back(0.2 + dp, top - 0.2 * k)),
    c1 = comFor(q1, DIM.chest, back(0.18 + dp, top + 0.04));
  const tr = keyed(
    (t) => {
      const u = go(t);
      return { q: qslerp(q0, q1, u), c: mix(c0, c1, u) };
    },
    -0.5,
    END + 0.3,
  );
  const TC = frameOf(tr);
  const gp = toolGrip();
  const lo = o.lo || [-0.28, 0.36, 0.4],
    hi = mix(lo, o.hi || [-0.32, 0.6, 0.46], k);
  const handR = (t) => inside(xf(TC(t), mix(lo, hi, lift(t))));
  const axis = norm(add(left, mul(face, 0.3)));
  contacts.push(
    fitHold(1, -9, 99, (t) => ({ p: handR(t), axis }), TC, { hold: 'strap', on: 'tool', slip: 0.6 }).contact,
  );
  const C = perform(tr, {
    contacts,
    energy: 0.5,
    pelvis: (t) => [-0.15, 0.12 * go(t) * k, 0],
    legs,
    free: (s, t) => {
      const F = TC(t),
        u = go(t);
      const w = s
        ? [-0.3, 0.3, 0.34]
        : o.tuck
          ? mix([0.2, 0.26, 0.34], [0.16, 0.22, 0.38], u)
          : mix([0.28, 0.36, 0.36], [0.32, 0.3, 0.42], u);
      return loose(s, xf(xinv(F), inside(xf(F, w))), { pole: [sgn(s) * (o.tuck && !s ? 0.15 : 0.5), -1, -0.2] });
    },
  });
  publish(C);
  const fr = (p, q) => ({ p, x: qrot(q, [1, 0, 0]), y: qrot(q, [0, 1, 0]), z: qrot(q, [0, 0, 1]) });
  const qBag = qlook(cross(axis, n), n);
  C.bag = (t) => fr(sub(gripAt(C, 1, t), qrot(qBag, gp)), qBag);
  const under = { sample: C.sample };
  const joint = (t) => {
    const { T, P } = under.sample(t);
    return xf(T, xf(P.B.handR, GRIP));
  };
  if (G.shot && cfg.repair !== false)
    repair(C, shot, 'C', { end: END, bag: (t) => ({ q: qBag, p: sub(joint(t), qrot(qBag, gp)) }) });
  let hang = (J) => J.handR;
  if (C.beneath) {
    C.bag = (t) => fr(sub(gripAt(under, 1, t), qrot(qBag, gp)), qBag);
    const K = [];
    for (let t = -0.5; t <= END + 1.5; t += 1 / 120) {
      const { T, P } = C.sample(t);
      K.push([xf(T, xf(P.B.handR, GRIP)), joint(t)]);
    }
    hang = (J) => {
      let b = K[0],
        d = 1e9;
      for (const q of K) {
        const e = dist(q[0], J.handR);
        if (e < d) {
          d = e;
          b = q;
        }
      }
      return d < 0.003 ? add(b[1], sub(J.handR, b[0])) : J.handR;
    };
  }
  C.softContacts = [
    {
      bag: 'tool',
      type: 'tool',
      kind: 'hold',
      who: 'C',
      hands: 'R',
      t0: 0,
      t1: END + 1,
      frame: (J) => fr(sub(hang(J), qrot(qBag, gp)), qBag),
    },
    { tether: 'C', from: 'tool', side: -1, slack: 0.25 },
  ];
  wideC(C, shot, cfg, { end: END, ok: E >= 0.99 && !!G.shot });
  C.events = [{ t: 0, dur: END, who: 'C', what: 'rises out of the hatch and lifts a tool bag out' }];
  return C;
}
