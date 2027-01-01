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
  smoother,
  reject,
  qaxis,
  qmul,
  qinv,
  qrot,
  qslerp,
  qfromto,
  qlook,
  qaim,
  qbasis,
  qexp,
  qlog,
  xf,
  xinv,
  xmul,
  mat,
  D2R,
} from '../../math.js';
import { DIM, fromCom, GRIP, ik2, boneQ, handFrom, wristAngles, solve, limitWrist } from '../../rig.js';
import { perform as solveBody, track, HZ } from '../../motion.js';
import * as GR from '../../grip.js';
import { restLayer } from './rest.js';
import { clearLayer, clearSwitch } from './clear.js';
import { swingTool } from '../../x13clip-tool-swing.js';
import { landLayer, landSwitch } from './land.js';
const opt = async (p) => {
  try {
    return await import(new URL(p, import.meta.url).href);
  } catch {
    return null;
  }
};
const GEAR = await opt('../../../gear/index.js');
const SHIP = await opt('../../../ship/index.js');
const KIT = await opt('../../../gear/kit.js');
const CARRY = await opt('../../../gear/carry.js');
const GEO = await opt('../../../../stage/geo.js');
const HANDS = await opt('../../../hands/astro.js');
const GSURF = await opt('../../../gear/surf.js');
const inBody = GR.inBody || (() => 0);

const seatFor = GR.seatFor || ((kind, s) => ({ at: GRIP }));
const handOn =
  GR.handOn ||
  ((seat, s, axis, up) => {
    const X = s ? axis : mul(axis, -1);
    return qbasis(X, up, cross(X, up));
  });
const sgn = (s) => (s ? -1 : 1);
const turn = (v, k, a) => qrot(qaxis(norm(k), a), v);
const shoulder = (s) => [DIM.shoulder[0] * sgn(s), DIM.shoulder[1], DIM.shoulder[2]];
const fromMat = (m) => ({
  q: qbasis(norm([m[0], m[1], m[2]]), norm([m[4], m[5], m[6]]), norm([m[8], m[9], m[10]])),
  p: [m[12], m[13], m[14]],
});
const v3 = (v) => (v && v.length >= 3 && typeof v[0] === 'number' ? [v[0], v[1], v[2]] : null);
/*                                                                            */
const pace = (E) => clamp(2 / 3 + (E - 0.5) * (2 / 3), 0.5, 1.15);
/*                    */
export function beats(E = 1) {
  const u = clamp((1 - E) / 0.5);
  const q = (a, b) => Math.round(lerp(a, b, u) * HZ) / HZ;
  return { stop: q(2.1, 2.05), aside: q(3.7, 3.7), free: q(2.4, 2.2), grip: q(3.8, 4.05), pull: q(3.85, 4.05), end: 5 };
}
/*                                                                                                           */
const glide = (u, a = 0.3, b = 0.35) => {
  u = clamp(u);
  const v = 1 / (1 - (a + b) / 2);
  if (u < a) return v * (u / 2 - (a / (2 * Math.PI)) * Math.sin((Math.PI * u) / a));
  if (u > 1 - b) {
    const w = 1 - u;
    return 1 - v * (w / 2 - (b / (2 * Math.PI)) * Math.sin((Math.PI * w) / b));
  }
  return v * (u - a / 2);
};
const ease = (t0, t1, t, a, b) => glide((t - t0) / (t1 - t0), a, b);
/*                                                                                     */
const gatherUp = (t, T, a = 1.1) => {
  if (t <= 0) return 0;
  const v = 1 / (T - a / 2);
  return t < a ? v * (t / 2 - (a / (2 * Math.PI)) * Math.sin((Math.PI * t) / a)) : v * (t - a / 2);
};
function keyed(f, t0 = -0.5, t1 = 5.3) {
  const dt = 1 / HZ,
    n = Math.ceil((t1 - t0) * HZ) + 1,
    S = [];
  for (let i = 0; i < n; i++) {
    const t = t0 + i * dt,
      a = f(t),
      b = f(t + dt),
      o = f(t - dt);
    S.push({
      t,
      c: a.c,
      q: a.q,
      v: mul(sub(b.c, o.c), HZ / 2),
      w: mul(qlog(qmul(b.q, qinv(o.q))), HZ / 2),
      a: mul(add(sub(b.c, a.c), sub(o.c, a.c)), HZ * HZ),
      held: 1,
    });
  }
  return track(S, t0);
}

const FOOT = { x: 8.2, th: 57, h: 0.35, pitch: 60, yaw: -8 };
export const BOLT = [0.1, 0.265, -0.055];
export const HANDLES = [
  [0.25, 0.33, -0.07],
  [-0.25, 0.33, -0.07],
];
function site(G, yaw) {
  const L = G.L,
    A = G.built?.ship?.anchors || G.ctx?.anchors || {};
  const foot = L.foot?.pitch != null ? { ...FOOT, ...L.foot } : FOOT;
  yaw ??= typeof foot.yaw === 'number' ? foot.yaw : FOOT.yaw;
  const n = G.normal(foot.th),
    c = G.hull(foot.x, foot.th, foot.h),
    f0 = [-1, 0, 0],
    f90 = cross(n, f0);
  const d = add(mul(f0, Math.cos(yaw * D2R)), mul(f90, Math.sin(yaw * D2R))),
    pa = foot.pitch * D2R;
  let F = {
    c,
    n,
    d,
    yaw,
    up: norm(add(mul(n, Math.cos(pa)), mul(d, Math.sin(pa)))),
    fw: norm(add(mul(d, Math.cos(pa)), mul(n, -Math.sin(pa)))),
  };
  try {
    const s = (G.mods?.ship?.footFrame || SHIP?.footFrame)?.(L, yaw);
    const up = v3(s?.up || s?.y),
      fw = v3(s?.forward || s?.z || s?.fwd),
      cc = v3(s?.position || s?.center || s?.c || s?.o);
    if (up && fw && cc && dot(norm(up), F.up) > 0.95) F = { ...F, c: cc, up: norm(up), fw: norm(fw) };
  } catch {}
  F.left = cross(F.up, F.fw);
  const bn = G.normal(L.bay.th),
    bt = G.normal(L.bay.th + 90),
    bo = G.hull(L.bay.x, L.bay.th, 0);
  const P = (x, y, z) => mad(mad(mad(bo, [1, 0, 0], x), bn, y), bt, z);
  const Dv = (x, y, z) => norm(mad(mad([x, 0, 0], bn, y), bt, z));
  let slot = A.baySlot;
  if (!slot)
    try {
      slot = (G.mods?.ship?.baySlot || SHIP?.baySlot)?.(L);
    } catch {}
  let U = { q: qbasis(bt, bn, [-1, 0, 0]), p: P(0.54, 0.02, 0) };
  if (slot) {
    const p = v3(slot.position || slot.center || slot.at);
    const q =
      slot.matrix?.length === 16
        ? fromMat(slot.matrix).q
        : v3(slot.up) && v3(slot.forward)
          ? qaim(slot.forward, slot.up)
          : U.q;
    if (p) U = { q, p: slot.seated || dot(sub(p, bo), bn) > -0.1 ? p : mad(p, bn, 0.3) };
  }
  return { F, U, P, Dv, n: bn, tg: bt, size: slot?.size || L.bag?.size || [0.7, 0.5, 0.42] };
}

export const SUN = [-0.824, 0.506, 0.256];
const FILMCAM = {
  sun: SUN,
  sel: 1,
  keys: [
    { t: 0, position: [6.02, 2.215, 5.09], target: [7.3, 2.8, 4.46], up: [0.194, 0.695, 0.693], fov: 47 },
    { t: 4, position: [6.14, 2.26, 5.02], target: [7.3, 2.81, 4.45], up: [0.194, 0.695, 0.693], fov: 46 },
  ],
};

const NUDGE = [-0.16, 0.02, 0, -0.23, 0.03, 1, 0.08];
function nudged(o, n) {
  if (!n || !n.some((v) => v)) return o;
  const k0 = o.keys[0],
    f = norm(sub(k0.target, k0.position)),
    rt = norm(cross(f, k0.up)),
    u = cross(rt, f);
  const off = (x, y, z = 0) => mad(mad(mul(rt, x), u, y), f, -z);
  const r4 = (v) => v.map((x) => +x.toFixed(4));
  return {
    ...o,
    keys: o.keys.map((k) => {
      const d = dist(k.target, k.position),
        fw = norm(sub(k.target, k.position)),
        y = ((n[6] || 0) * k.t) / 4;
      return {
        ...k,
        position: r4(add(k.position, off(n[0], n[1] + y, n[2]))),
        target: r4(add(mad(k.position, fw, d), off(n[3], n[4] + y))),
        fov: k.fov + (n[5] || 0),
      };
    }),
  };
}
/*                                                       */
function staging(o) {
  const dur = o.dur || 5,
    keys = o.keys.map((k) => ({
      t: +((k.t * dur) / 4).toFixed(4),
      position: [...k.position],
      target: [...k.target],
      up: [...k.up],
      fov: k.fov,
    }));
  const at = (t) => {
    let i = 0;
    while (i < keys.length - 2 && keys[i + 1].t < t) i++;
    const a = keys[i],
      b = keys[Math.min(i + 1, keys.length - 1)],
      u = b.t > a.t ? clamp((t - a.t) / (b.t - a.t)) : 0;
    return {
      position: mix(a.position, b.position, u),
      target: mix(a.target, b.target, u),
      up: norm(mix(a.up, b.up, u)),
      fov: lerp(a.fov, b.fov, u),
    };
  };
  const see = (p, t) => {
    const c = at(t),
      f = norm(sub(c.target, c.position)),
      rt = norm(cross(f, c.up)),
      u = cross(rt, f),
      v = sub(p, c.position),
      d = dot(v, f),
      z = d * Math.tan((c.fov * D2R) / 2);
    return [dot(v, rt) / z, dot(v, u) / z, d];
  };
  return { cam: { ...at(((o.sel ?? 1) * dur) / 4), at, keys, see }, sun: norm(o.sun || SUN) };
}

function aimer(s, ext) {
  const along = 0.24 + ext,
    above = 0.125;
  const seat = GEAR?.toolSeat
    ? fromMat(GEAR.toolSeat(s ? 'R' : 'L', GRIP))
    : { q: qbasis([0, 0, s ? -1 : 1], [s ? 1 : -1, 0, 0], [0, -1, 0]), p: GRIP };
  const inv = xinv(seat);
  const of = (T) => {
    const H = xmul(T, inv);
    return { T, H, centre: T.p, axis: qrot(H.q, [s ? 1 : -1, 0, 0]), back: qrot(H.q, [0, 0, 1]) };
  };
  const aim = (tip, dir, up) => {
    const q = qaim(dir, up);
    return of({ q, p: sub(tip, qrot(q, [0, above, along])) });
  };
  return { aim, of, along, above, seat };
}

const DARK = {
  satin: [[0.06, 0.065, 0.072], 0.5, 0.7],
  slots: [[0.22, 0.22, 0.23], 0.5, 0.8],
  slots2: [[0.15, 0.15, 0.16], 0.5, 0.8],
  anod: [[0.17, 0.17, 0.18], 0.5, 0.8],
  flute: [[0.3, 0.3, 0.31], 0.48, 0.8],
  knurl: [[0.3, 0.3, 0.3], 0.48, 0.8],
  turned: [[0.27, 0.27, 0.28], 0.48, 0.8],
  alu: [[0.32, 0.32, 0.33], 0.48, 0.8],
  aluS: [[0.27, 0.27, 0.28], 0.5, 0.8],
  steel: [[0.45, 0.45, 0.46], 0.42, 1],
  gloss: [[0.035, 0.035, 0.038], 0.45, 0],
};
function darken(model, over_) {
  try {
    if (!GSURF?.fields || !model?.parts) return model;
    const map = { ...DARK, ...(over_ && typeof over_ === 'object' ? over_ : {}) },
      K = GSURF.K || { METAL: 3, KNURL: 10 };
    const parts = model.parts.map((p) => {
      const n = p.gear,
        u = p.user;
      let f = KIT?.MATS?.[n];
      if (!f && u?.length >= 2 && u[0] >>> 24 === (GSURF.GATE ?? 47))
        f = {
          k: u[0] & 63,
          m: ((u[0] >>> 6) & 63) / 63,
          w: ((u[0] >>> 12) & 63) / 63,
          mode: (u[0] >>> 18) & 63,
          c: [u[1] & 255, (u[1] >>> 8) & 255, (u[1] >>> 16) & 255].map((v) => v / 255),
          r: (u[1] >>> 24) / 255,
          x: p.extra || [0, 0, 0, 0],
        };
      if (!f) return p;
      let d = map[n];
      if (!d && (f.k === K.METAL || f.k === K.KNURL) && Math.min(...f.c) > 0.5)
        d = [f.c.map((v) => v * 0.25), 0.5, 0.7];
      if (!d) return p;
      const g = GSURF.fields({ ...f, c: d[0], r: d[1] ?? f.r, m: d[2] ?? f.m }, n);
      const q = { ...p, finish: g.finish, tint: g.tint, user: g.user, fxSurface: g.fxSurface };
      delete q.finishId;
      if (p.material !== undefined) delete q.material;
      return q;
    });
    const out = { ...model, parts, meta: { ...(model.meta || {}), finish: 'dark' } };
    return GEO?.ready?.(out) || out;
  } catch (e) {
    console.warn('[close] finish kept:', e?.message || e);
    return model;
  }
}

const sq = (v) => v * v,
  over = (v, m) => (v > m ? v - m : 0);
const REACH = DIM.upper + DIM.fore;
const segD = (p, a, b) => {
  const d = sub(b, a),
    l = dot(d, d),
    u = l > 1e-12 ? clamp(dot(sub(p, a), d) / l) : 0;
  return dist(p, mad(a, d, u));
};
const pole0 = (s, y) => {
  const up = smooth(0.3, 0.8, y);
  return [sgn(s) * lerp(0.75, 1, up), lerp(-0.6, -0.2, up), lerp(-0.45, 0.1, up)];
};
const WIDE = [-90, -70, -50, -30, -10, 10, 30, 50, 70, 90];
const SCYE = [norm([1, -0.25, 0.1]), norm([-1, -0.25, 0.1])];
/*                                                                                                                  */
function armAt(s, w, hq, pole, sw = 0) {
  const sh = shoulder(s),
    d = sub(w, sh),
    L = len(d),
    sg = sgn(s);
  const rc = 2000 * sq(over(L / REACH, 0.95)) + 1500 * sq(over(0.62, L / REACH));
  const k = ik2(sh, w, DIM.upper, DIM.fore, pole, 0.12);
  const d1 = norm(sub(k.mid, sh)),
    d2 = norm(sub(k.end, k.mid));
  const q2 = boneQ(d2, qrot(qfromto(d1, d2), mul(k.pole, -1)));
  const A = wristAngles(q2, hq, s),
    tw = Math.abs(A.pron - 20);
  let c =
    rc +
    4 * sq(A.load) +
    60 * sq(over(A.load, 0.55)) +
    400 * sq(over(A.load, 0.8)) +
    sq((A.pron - 40) / 60) +
    2 * sq(over(tw, 70) / 10) +
    6 * sq(over(tw, 82) / 5) +
    0.6 * sq(sw / 45);
  const pen = Math.max(
    inBody(k.mid, 0.07),
    inBody(mix(sh, k.mid, 0.55), 0.07),
    inBody(mix(k.mid, k.end, 0.4), 0.06),
    inBody(mix(k.mid, k.end, 0.75), 0.06),
  );
  c +=
    4000 * pen * pen +
    20 * pen +
    300 * sq(over(d1[0] * -sg, 0.1)) +
    300 * sq(over(-d1[2], 0.15)) +
    150 * sq(over(d1[1], s ? 0.4 : -0.3)) +
    250 * sq(over(d1[0] * sg, s ? 0.75 : 0.65)) +
    60 * sq(over(k.bend, 1.6));
  return { c, el: k.mid, w: k.end, pole: k.pole, load: A.load, sh, d1, d2, q2, bend: k.bend, pron: A.pron };
}
/*                                                       */
function armFor(s, w, hq, sws = [-60, -30, 0, 30, 60], more = null, p0 = pole0(s, w[1])) {
  const dn = norm(sub(w, shoulder(s)));
  let best = null;
  for (const sw of sws) {
    const A = armAt(s, w, hq, turn(p0, dn, sw * D2R), sw);
    if (best && A.c >= best.c) continue;
    if (more) A.c += more(A);
    if (!best || A.c < best.c) best = A;
  }
  return best;
}
/*                                                          */
const hides = (A, e, p, r = 0.1) => {
  const g = Math.min(
    segD(A.el, e, p),
    segD(mix(A.el, A.w, 0.5), e, p),
    segD(mix(A.sh, A.el, 0.6), e, p),
    segD(A.w, e, p) + 0.03,
  );
  return over(r, g) / r;
};

const R_UP = 0.095,
  R_EL = 0.085,
  R_FORE = 0.08,
  R_HAND = 0.06,
  R_THIGH = 0.12,
  R_SHIN = 0.105;
/*                                                                        */
function flat(eye, at) {
  const f = norm(sub(at, eye)),
    r = norm(cross(f, Math.abs(f[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
    u = cross(r, f);
  const P = (p) => {
    const v = sub(p, eye),
      z = Math.max(0.2, dot(v, f));
    return [dot(v, r) / z, dot(v, u) / z, z];
  };
  const cap = (a, b, rad) => ({ a: P(a), b: P(b), rad, A: a, B: b });
  /*                                                                                       */
  const gap = (q, rad, C) => {
    const dx = C.b[0] - C.a[0],
      dy = C.b[1] - C.a[1],
      l = dx * dx + dy * dy,
      s = l > 1e-12 ? clamp(((q[0] - C.a[0]) * dx + (q[1] - C.a[1]) * dy) / l) : 0;
    const z = lerp(C.a[2], C.b[2], s);
    return (Math.hypot(q[0] - C.a[0] - dx * s, q[1] - C.a[1] - dy * s) - C.rad / z - rad / q[2]) * q[2];
  };
  const least = (p, rad, Cs) => {
    const q = P(p);
    let g = 9;
    for (const C of Cs) {
      const v = gap(q, rad, C);
      if (v < g) g = v;
    }
    return g;
  };
  /*                                                  */
  const blocks = (p, C) => {
    const d = sub(p, eye),
      L = len(d),
      n = mul(d, 1 / L),
      e = sub(C.B, C.A),
      w0 = sub(eye, C.A),
      b = dot(n, e),
      c = dot(e, e),
      dd = dot(n, w0),
      ee = dot(e, w0),
      den = c - b * b;
    let t = den > 1e-9 ? clamp((ee - b * dd) / den) : 0,
      s = b * t - dd;
    if (s < 0) {
      s = 0;
      t = c > 1e-9 ? clamp(ee / c) : 0;
    }
    if (s > L) return false;
    return dist(mad(eye, n, s), mad(C.A, e, t)) < C.rad;
  };
  return { eye, f, P, cap, gap, least, blocks };
}

const RESTS = (() => {
  const R = [];
  const ring = (z, cy, rad, angs, pen) => {
    for (const a of angs) {
      const n = [Math.sin(a * D2R), Math.cos(a * D2R), 0];
      R.push({ at: mad([0, cy, z], n, rad), n, pen: typeof pen === 'function' ? pen(a) : pen });
    }
  };
  ring(0.1, 0.125, 0.03, [0, 40, 80, 120, 160, -40, -80, -120, -160], (a) => (Math.abs(a) > 100 ? 3 : 0));
  ring(0.06, 0.125, 0.03, [60, 100, -60, -100], 1);
  ring(-0.04, 0.155, 0.035, [0, 50, 90, -50, -90], 2);
  for (const n of [
    [0, 0, -1],
    [0.5, 0.2, -1],
    [-0.5, 0.2, -1],
    [0, 0.6, -1],
    [0, 1, -0.6],
  ])
    R.push({ at: mad([0, 0.135, -0.09], norm(n), 0.015), n: norm(n), pen: 2 });
  return R;
})();

const PADS = (() => {
  const R = [];
  for (const x of [-0.08, -0.03, 0.02])
    for (const z of [-0.13, -0.07, -0.01, 0.05]) R.push({ at: [x, 0.275, z], n: [0, 1, 0], pen: 0 });
  for (const x of [-0.12, -0.06, 0]) R.push({ at: [x, 0.262, -0.19], n: norm([0, 1, -0.7]), pen: 3, edge: 1 });
  return R;
})();
const qang = (a, b) => len(qlog(qmul(b, qinv(a))));

const POSES = { drive: [23, 60, 32, 33, 7, 0.09], grip: [15, 63, 26, 35, 5, 0.04], end: [13, 60, 23, 34, 5, 0.04] };

const DEFB = {
  roll: 40,
  lean: 8,
  la: 50,
  asideAt: [90, 50, -10, 28, 0],
  show: 50,
  ext: 0.05,
  yaw: -18,
  knees: [0.12, -0.05],
};
export function perform(G, E = 1, cfg = {}) {
  E = cfg.energy ?? E;
  const o = { ...DEFB, ...(cfg.close && typeof cfg.close === 'object' ? cfg.close : {}) },
    k = o.pace ?? pace(E);
  const dur = cfg.duration || cfg.dur || (G.shot === 'close' && G.duration) || 5;
  const B_ = { ...beats(E), ...(o.beats || {}) },
    B1 = { ...beats(1), ...(o.beats1 || {}) };
  const S = site(G, o.yaw),
    F = S.F;
  const { cam, sun } = staging({ ...(o.cam?.keys ? o.cam : nudged(FILMCAM, o.nudge || NUDGE)), dur });
  const HS = 0,
    OS = 1;
  const upU = qrot(S.U.q, [0, 1, 0]),
    down = mul(upU, -1);
  const JACK = o.jack ?? 0.03,
    LIFT = o.lift ?? 0.06;
  const unitFor = (B, k) => {
    const T = B.end - B.pull;
    const j0 = ease(-0.6, B.stop, 0, 0.2, 0.55);
    const rise = (t) =>
      (JACK * k * (ease(-0.6, B.stop, Math.max(0, t), 0.2, 0.55) - j0)) / (1 - j0) +
      LIFT * k * gatherUp(t - B.pull, T, Math.min(k < 1 ? 0.7 : 1.0, T));
    return (t) => {
      const u = gatherUp(t - B.pull, T, Math.min(k < 1 ? 0.7 : 1.0, T));
      return {
        q: qmul(S.U.q, qmul(qaxis([0, 0, 1], -0.035 * k * u), qaxis([1, 0, 0], 0.012 * k * u))),
        p: mad(S.U.p, upU, rise(t)),
      };
    };
  };
  const unit = unitFor(B_, k),
    unit1 = unitFor(B1, 1);
  const ank = mad(F.c, F.up, 0.12);
  const sag = (a) => add(mul(F.up, Math.cos(a * D2R)), mul(F.fw, Math.sin(a * D2R)));
  const pose = ([a, kn, p, yaw = 0, roll = 0, lat = 0]) => {
    const th = a - kn,
      hip = mad(mad(mad(ank, sag(a), DIM.shin), sag(th), DIM.thigh), F.left, lat);
    let Y = sag(p),
      Z = sag(p + 90);
    let q = qbasis(cross(Y, Z), Y, Z);
    q = qmul(q, qmul(qaxis([0, 1, 0], yaw * D2R), qaxis([0, 0, 1], -roll * D2R)));
    const pel = clamp(-0.5 * Math.max(0, (p - th) * D2R), -0.55, 0.2);
    const at = add(DIM.waist, qrot(qaxis([1, 0, 0], pel), sub([0, DIM.hip[1], 0], DIM.waist)));
    return { q, c: add(hip, qrot(q, sub(DIM.com, at))), pel, yaw: yaw * D2R };
  };
  const PZ = { ...POSES, ...(o.poses || {}) };
  const LEAN = o.leanIn || [1.5, 1, 3, -3, 1.5, -0.01];
  const keysFor = (B, k) => {
    const amp = (o.amp ?? 1) * k,
      D = PZ.drive,
      H = PZ.grip,
      Z = PZ.end;
    const T = B.end - B.pull;
    const mid = D.map((v, i) => lerp(v, H[i], 0.5));
    const kk = Math.min(1, lerp(k, 1, 0.6)),
      d0 = D.map((v, i) => lerp(mid[i], v, kk)),
      h0 = H.map((v, i) => lerp(mid[i], v, kk));
    return (t) => {
      const at = (i, lag) => {
        const tt = t - lag;
        const a = ease(-1.5, B.stop + 1.0, tt, 0.3, 0.5),
          b = ease(B.stop - 0.9, B.grip + 0.9, tt, 0.4, 0.55);
        const c = gatherUp(tt - (B.pull - 0.3), T + 0.3, 1.0);
        return d0[i] + LEAN[i] * amp * (a - 0.5) + (h0[i] - d0[i]) * b * (o.amp ?? 1) + (Z[i] - H[i]) * amp * c;
      };
      return [at(0, 0.3), at(1, 0.25), at(2, 0), at(3, 0), at(4, 0.1), at(5, 0.3)];
    };
  };
  const kb = keysFor(B_, k),
    k1 = keysFor(B1, 1);
  const T1 = (t) => {
    const b = pose(k1(t));
    return fromCom(b.q, b.c);
  };
  const body = (t) => pose(kb(t));
  const tr = keyed(body, -0.5, dur + 0.4),
    TB = (t) => {
      const s = tr.at(t);
      return fromCom(s.q, s.c);
    };
  const feetAt = (s, t = 0, kk = k) => {
    const sg = sgn(s),
      dr = (o.kdrift ?? 0.06) * kk * Math.sin(t * (s ? 0.9 : 0.7) + s * 2);
    return {
      ankle: mad(mad(F.c, F.left, sg * 0.15), F.up, 0.12),
      q: qmul(qlook(F.fw, F.up), qaxis([0, 1, 0], sg * 0.12)),
      pole: add(F.fw, mul(F.left, o.knees[s] + dr)),
    };
  };
  const FEET = [feetAt(0, 0, 1), feetAt(1, 0, 1)];
  const pelOf = (b) => [b.pel, clamp(-b.yaw * 0.7, -0.5, 0.5), 0];
  /*                                                                      */
  const scene = (kf, t, U) => {
    const b = pose(kf(t)),
      T = fromCom(b.q, b.c),
      I = xinv(T),
      pq = qexp(pelOf(b)),
      PF = { q: pq, p: sub(DIM.waist, qrot(pq, DIM.waist)) };
    const eye = xf(I, cam.at(t).position),
      V = flat(eye, [0.1, 0.2, 0.3]);
    const legs = [0, 1].map((s) => {
      const hp = xf(PF, [DIM.hip[0] * sgn(s), DIM.hip[1], 0]),
        L = ik2(hp, xf(I, FEET[s].ankle), DIM.thigh, DIM.shin, qrot(I.q, FEET[s].pole), 0.15);
      return { hp, kn: L.mid, an: L.end };
    });
    const legC = legs.flatMap((l) => [V.cap(mix(l.hp, l.kn, 0.25), l.kn, R_THIGH), V.cap(l.kn, l.an, R_SHIN)]);
    const trunk = [
      V.cap([0, -0.05, 0], [0, 0.42, 0], 0.19),
      V.cap([-0.08, 0.36, 0.22], [0.08, 0.36, 0.22], 0.1),
      V.cap(DIM.head, add(DIM.head, [0, 0.02, 0]), 0.17),
    ];
    const c_ = cam.at(t),
      cf = norm(sub(c_.target, c_.position)),
      cup = qrot(I.q, cross(norm(cross(cf, c_.up)), cf));
    return { t, T, I, eye, V, legs, legC, trunk, U, cup, UI: xmul(xinv(U), T) };
  };
  const gw = o.gw ?? 0.4,
    want = o.gap ?? 0.02;
  const gapCost = (g) => {
    const x = Math.min(0.2, over(want, g));
    return gw * (1500 * sq(x) + 100 * x);
  };
  const shoulderCost = (Z, A, s) => {
    const e = norm(sub(Z.eye, A.sh)),
      out = dot(A.d1, SCYE[s]),
      t1 = dot(A.d1, e),
      t2 = dot(A.d2, norm(sub(Z.eye, A.el)));
    const crook = -dot(A.pole, e),
      hinge = Math.abs(dot(norm(cross(A.d1, A.pole)), e));
    return (
      (o.shw ?? 1) *
        (120 * sq(over(0.4, out)) +
          120 * sq(over(-t1, 0.2)) +
          100 * sq(over(t1, 0.65)) +
          60 * sq(over(Math.abs(t2), 0.65)) +
          20 * sq(over(crook, 0.45)) +
          10 * sq(over(0.5, hinge)) +
          1500 * sq(over(1.25, dist(Z.eye, A.sh)))) +
      (o.lowW ?? 1.5) *
        (200 * sq(over(dot(A.d1, Z.cup), o.low ?? -0.6)) +
          150 * sq(over(t1, 0.45)) +
          1500 * sq(over(1.2, dist(Z.eye, A.el))))
    );
  };
  /*                                                                                                          */
  const staging1 = (Z, hand) => (A) => {
    const V = Z.V,
      g = Math.min(
        V.least(hand || mad(A.w, A.d2, 0.09), R_HAND, Z.legC),
        V.least(A.w, R_FORE * 0.85, Z.legC),
        V.least(mix(A.el, A.w, 0.5), R_FORE, Z.legC),
        V.least(A.el, R_EL, Z.legC) + 0.06,
      );
    return gapCost(g) + shoulderCost(Z, A, HS);
  };
  const ext = o.ext,
    TL = aimer(HS, ext);
  const bolt = (t) => xf(unit(t), BOLT);
  const tm = B1.stop / 2,
    Z0 = scene(k1, tm, unit1(tm)),
    bolt0 = xf(Z0.U, BOLT);
  const toCam = norm(sub(cam.position, bolt0));
  let best = null;
  const cands = [];
  const ref = norm(reject(F.d, down));
  const I0 = Z0.I,
    eye = Z0.eye;
  const Zm = [scene(k1, 0, unit1(0)), scene(k1, B1.stop, unit1(B1.stop))];
  const armW = (s, H, Z = Z0, sws = WIDE, hand) =>
    armFor(s, xf(Z.I, H.p), qmul(Z.I.q, H.q), sws, s === HS ? staging1(Z, hand && xf(Z.I, hand)) : null);
  const BODYPTS = [
    [0, 0.125, -0.1],
    [0, 0.125, -0.02],
    [0, 0.125, 0.08],
    [0, 0.125, 0.18],
    [0, 0.17, -0.04],
    [0, 0.02, 0],
    [0, -0.06, 0.01],
    [0, -0.12, 0.02],
  ];
  const ALLPTS = [...BODYPTS, [0, 0.125, lerp(0.2, TL.along, 0.5)], [0, 0.125, TL.along]];
  const toolGap = (Z, L) => {
    let g = 9;
    for (const v of BODYPTS) g = Math.min(g, Z.V.least(xf(L, v), 0.035, Z.legC));
    return g;
  };
  const handleR = xf(unit1(B1.grip), HANDLES[OS]);
  for (const lean of o.lean != null ? [o.lean] : [0, 4, 8])
    for (const la of lean ? (o.la != null ? [o.la] : [-150, -100, -50, 0, 50, 100, 150]) : [0])
      for (let a = -180; a < 180; a += o.quick ? 20 : 10) {
        if (o.roll != null && a !== o.roll) continue;
        const d = norm(mad(down, turn(ref, down, la * D2R), Math.tan(lean * D2R)));
        const up = norm(reject(turn(ref, down, a * D2R), d)),
          h = TL.aim(bolt0, d, up);
        const X = qrot(h.T.q, [1, 0, 0]);
        let c = 0.3 * lean + o.show * (1 - Math.abs(dot(X, toCam))) + 4 * (1 - dot(h.back, toCam));
        if (Math.abs(dot(X, toCam)) < (o.pr ?? 0.75) && o.roll == null) continue;
        const L = xmul(I0, h.T);
        c += (o.nat ?? 20) * sq(over(0.3, qrot(L.q, [0, 1, 0])[1]));
        c += gapCost(toolGap(Z0, L));
        const A = armW(HS, h.H, Z0, WIDE, h.T.p);
        c += A.c + 80 * sq(over(A.bend, 1.3));
        c +=
          25 * hides(A, eye, xf(L, [0, 0.125, 0.12]), 0.09) +
          20 * hides(A, eye, xf(L, [0, -0.11, 0.02]), 0.08) +
          20 * hides(A, eye, xf(L, [0, 0.125, -0.08]), 0.08);
        {
          const g = L.p,
            hb = xf(L, [0, 0.125, 0.1]),
            bk = xf(L, [0, 0.125, -0.08]);
          c += 300 * over(0.07, segD(mix(g, A.w, 0.5), eye, hb)) + 300 * over(0.07, segD(mix(g, A.w, 0.5), eye, bk));
        }
        cands.push({ c, d, up, a, lean, la, st: A.c, h, A });
      }
  cands.sort((x, y) => x.c - y.c);
  const gkind = o.gkind || (HANDS?.fistGrip ? 'strap' : 'rail');
  const Zg = scene(k1, B1.grip, unit1(B1.grip)),
    Zm2 = scene(k1, lerp(B1.grip, B1.end, 0.5), unit1(lerp(B1.grip, B1.end, 0.5))),
    Ze = scene(k1, B1.end, unit1(B1.end));
  const fist = (() => {
    const s = OS,
      Ms = [Zg, Zm2, Ze];
    const eyeW = cam.at(B1.end - 0.6).position,
      pW = handleR,
      v = norm(sub(eyeW, pW)),
      axW = qrot(S.U.q, [0, 0, 1]);
    const loc = Ms.map((Z) => xf(Z.I, xf(Z.U, HANDLES[s])));
    let r = null;
    const wantE = o.curl ?? 60;
    for (const th of o.th ? [o.th] : [-1])
      for (const [tilt, pitch] of o.quick
        ? [
            [8, 0],
            [-2, 0],
            [18, 6],
          ]
        : [
            [8, 0],
            [26, 0],
            [-2, 0],
            [8, 6],
            [8, -6],
            [18, 6],
          ])
        for (let a = -180; a < 180; a += o.quick ? 10 : 5) {
          if (o.ga != null && a !== o.ga) continue;
          const seat = seatFor(gkind, s, tilt, pitch),
            ax = mul(axW, th),
            up = turn(upU, axW, a * D2R),
            hq = handOn(seat, s, ax, up);
          const back = qrot(hq, [0, 0, 1]),
            fin = qrot(hq, [0, -1, 0]),
            w = sub(pW, qrot(hq, seat.at));
          const hw = dot(sub(w, pW), upU),
            hk = dot(sub(mad(w, fin, 0.1), pW), upU);
          if (hw < 0.0 || hk < -0.04) continue;
          const e = Math.atan2(dot(v, fin), dot(v, back)) / D2R;
          const de = Math.abs(((((e - wantE) % 360) + 540) % 360) - 180);
          const c0 = (o.cw ?? 60) * sq(de / 30) + 0.5 * sq((tilt - 8) / 10) + sq(pitch / 6);
          if (r && c0 > r.c) continue;
          const lq = Ms.map((Z) => qmul(Z.I.q, hq)),
            lw = lq.map((q, i) => sub(loc[i], qrot(q, seat.at)));
          for (const sw of [-80, -60, -40, -20, 0, 20, 40, 60, 80]) {
            const pole = turn(pole0(s, lw[1][1]), norm(sub(lw[1], shoulder(s))), sw * D2R);
            const A1 = armAt(s, lw[1], lq[1], pole, sw * 0.6);
            if (r && c0 + (o.fw ?? 0.8) * 2.6 * A1.c > r.c) continue;
            let worst = A1.c,
              sum = A1.c,
              load = A1.load;
            for (const i of [0, 2]) {
              const A = armAt(s, lw[i], lq[i], A1.pole, sw * 0.6);
              worst = Math.max(worst, A.c);
              sum += A.c;
              load = Math.max(load, A.load);
            }
            let c = c0 + (o.fw ?? 0.8) * (1.6 * worst + sum / 3) + 600 * sq(over(load, 0.8));
            c +=
              40 * hides({ ...A1, w: mix(A1.el, A1.w, 0.3) }, Zm2.eye, loc[1], 0.15) +
              (40 * over(0.26, segD(DIM.head, Zm2.eye, loc[1]))) / 0.26;
            if (!r || c < r.c)
              r = {
                c,
                th,
                a,
                e,
                tilt,
                pitch,
                worst,
                up: qrot(qinv(S.U.q), up),
                pole: A1.pole,
                load,
                hq,
                lq: qmul(qinv(S.U.q), hq),
                seat,
                at: seat.at,
              };
          }
        }
    if (r) return r;
    const seat = seatFor(gkind, s),
      hq = handOn(seat, s, mul(axW, -1), upU);
    return {
      c: 999,
      th: -1,
      a: 0,
      e: 0,
      tilt: 8,
      pitch: 0,
      up: [0, 1, 0],
      pole: pole0(s, 0),
      load: 1,
      hq,
      lq: qmul(qinv(S.U.q), hq),
      seat,
      at: seat.at,
    };
  })();
  const rseat = seatFor('push', OS),
    mode = o.steady || 'unit';
  const angDiff = (B, w) => {
    const d = norm(sub(w, B.sh)),
      P = norm(reject(B.pole, d)),
      Q = norm(reject(fist.pole, d));
    return Math.acos(clamp(dot(P, Q), -1, 1));
  };
  const steadyOf = (C) => {
    const T = C.h.T,
      shO = shoulder(OS),
      gripL = xf(I0, T.p);
    const frames = [];
    if (mode !== 'unit')
      frames.push({ on: 'pgt', list: RESTS, F0: T, Fs: Zm.map((Z) => TL.aim(xf(Z.U, BOLT), C.d, C.up).T) });
    if (mode !== 'tool') frames.push({ on: 'unit', list: PADS, F0: Z0.U, Fs: Zm.map((Z) => Z.U) });
    const fqL = qmul(I0.q, fist.hq),
      fFin = qrot(fqL, [0, -1, 0]);
    let r = null;
    for (const fr of frames) {
      const M = xmul(I0, fr.F0),
        Mx = Zm.map((Z, i) => xmul(Z.I, fr.Fs[i])),
        onU = fr.on === 'unit';
      for (const R_ of fr.list) {
        const at = xf(M, R_.at),
          n0 = qrot(M.q, R_.n),
          ap = sub(at, shO);
        if (len(ap) > 0.68) continue;
        const trav = dist(xf(fr.F0, R_.at), handleR);
        if (trav < (o.tmin ?? 0.2)) continue;
        let f0 = reject(fFin, n0);
        if (len(f0) < 0.2) f0 = reject(ap, n0);
        if (len(f0) < 0.1) f0 = reject([0, -1, 0], n0);
        f0 = norm(f0);
        for (const sw of [-50, -25, 0, 25, 50])
          for (const tl of onU ? [8, 18, 28] : [0, 20, -15]) {
            const f = turn(f0, n0, sw * D2R),
              n = turn(n0, cross(f, n0), -tl * D2R),
              ff = turn(f, cross(f, n0), -tl * D2R);
            const hq = boneQ(ff, n),
              w = sub(at, qrot(hq, rseat.at));
            const tn = qang(hq, fqL);
            let c =
              R_.pen +
              0.08 * Math.abs(tl) +
              (o.turnW ?? 40) * sq(tn) +
              200 * sq(over(tn, 1.0)) +
              (o.tw ?? 4000) * sq(over(trav, 0.42)) +
              3000 * sq(over(o.tmin2 ?? 0.26, trav)) +
              (onU ? (o.unitPen ?? 0) : 0);
            if (r && c > r.c) continue;
            const mid = mad(w, ff, 0.08),
              tip = mad(w, ff, 0.16);
            const gap = Math.min(dist(mid, gripL), dist(w, gripL), dist(tip, gripL), dist(mid, C.A.w), dist(w, C.A.w));
            if (gap < 0.1) continue;
            if (onU) {
              const tu = xf(Z0.UI, tip),
                wu = xf(Z0.UI, w),
                mu = xf(Z0.UI, mid);
              const db = Math.min(...[tu, mu, wu].map((p) => Math.hypot(p[0] - BOLT[0], p[2] - BOLT[2])));
              const dh = Math.min(
                ...[tu, mu, wu].map((p) =>
                  Math.hypot(p[0] - HANDLES[OS][0], Math.max(0, Math.abs(p[2] - HANDLES[OS][2]) - 0.06)),
                ),
              );
              if (db < 0.1 || dh < 0.1) continue;
              c += 3000 * sq(over(0.14, db)) + 3000 * sq(over(0.13, dh));
              if (!R_.edge) c += 6000 * sq(over(Math.abs(tu[2]), 0.2)) + 2000 * sq(over(Math.abs(tu[0]), 0.37));
              else if (Math.sign(tu[2] - wu[2]) !== Math.sign(R_.n[2])) continue;
            }
            c += 3000 * sq(over(0.13, gap)) + 20000 * sq(over(dist(w, shO) / REACH, 0.95));
            if (r && c > r.c) continue;
            const B = armFor(OS, w, hq, [-60, -30, 0, 30, 60]);
            c += B.c + 8 * sq(angDiff(B, w));
            if (r && c > r.c) continue;
            const lq = qmul(qinv(M.q), hq);
            let worst = 0;
            for (const X of Mx) {
              const q = qmul(X.q, lq);
              const wx = sub(xf(X, R_.at), qrot(q, rseat.at));
              worst = Math.max(worst, armAt(OS, wx, q, B.pole).c + 20000 * sq(over(dist(wx, shO) / REACH, 0.95)));
            }
            c += worst;
            if (r && c > r.c) continue;
            c +=
              3000 * sq(over(0.17, segD(B.el, C.A.el, C.A.w))) +
              3000 * sq(over(0.16, segD(mix(B.el, w, 0.5), C.A.el, C.A.w)));
            const MT = xmul(I0, T);
            c += (o.see ?? 15) * hides(C.A, eye, mid, 0.12) + 30 * hides(B, eye, xf(MT, [0, 0.125, 0.2]), 0.08);
            for (const z of [-0.06, 0.02, 0.1, 0.18, 0.3]) {
              const q = xf(MT, [0, 0.125, z]);
              c += 400 * over(0.07, Math.min(segD(mid, eye, q), segD(tip, eye, q), segD(w, eye, q)));
            }
            c += 400 * over(0.08, Math.min(segD(mid, eye, gripL), segD(tip, eye, gripL)));
            {
              const q = xf(I0, handleR);
              c +=
                300 *
                over(
                  0.07,
                  Math.min(segD(mid, eye, q), segD(tip, eye, q), segD(w, eye, q), segD(mix(B.el, w, 0.7), eye, q)),
                );
            }
            c += 3 * (1 - dot(n, norm(sub(eye, mid))));
            if (!r || c < r.c)
              r = { c, on: fr.on, at: R_.at, n: R_.n, q: lq, pole: B.pole, load: B.load, trav, tn, edge: R_.edge };
          }
      }
    }
    return r || { c: 500, on: 'pgt', at: [0, 0.125, 0.1], n: [0, 1, 0], q: [0, 0, 0, 1], pole: pole0(OS, 0), tn: 0 };
  };
  const pick = [];
  for (const c of cands) {
    if (pick.some((p) => p.a === c.a && Math.abs(p.la - c.la) < 60)) continue;
    pick.push(c);
    if (pick.length >= (o.npick ?? (o.quick ? 6 : 16))) break;
  }
  for (const c of pick) {
    c.c +=
      0.5 *
      Zm.reduce((s, Z) => {
        const H = TL.aim(xf(Z.U, BOLT), c.d, c.up).H;
        return s + armFor(HS, xf(Z.I, H.p), qmul(Z.I.q, H.q), [-20, 0, 20], staging1(Z), c.A.pole).c;
      }, 0);
    c.rest = steadyOf(c);
    c.c += (o.rw ?? 0.8) * c.rest.c;
    if (!best || c.c < best.c) best = c;
  }
  const heldR = (Z) => {
    const p = xf(Z.I, xf(Z.U, HANDLES[OS])),
      q = qmul(Z.I.q, fist.hq);
    return { ...armAt(OS, sub(p, qrot(q, fist.at)), q, fist.pole), hand: p };
  };
  const armC = (Z, A, hand) => [
    Z.V.cap(A.sh, A.el, R_UP),
    Z.V.cap(A.el, A.w, R_FORE),
    Z.V.cap(A.w, hand || mad(A.w, A.d2, 0.1), R_HAND),
  ];
  const ASIDE = o.aside ?? 0.2,
    hv = S.size.map((v) => v / 2);
  const seated1 = TL.aim(xf(unit1(B1.stop), BOLT), best.d, best.up).T;
  const Za = scene(k1, B1.aside, unit1(B1.aside));
  const later = [Za, Zg, Ze].map((Z) => {
    const R = heldR(Z);
    return { Z, R, C: armC(Z, R, R.hand) };
  });
  const wayOff = (p0, d, off, u) => {
    const back = mad([0, 0, 0], d, dot(off, d)),
      side = sub(off, back),
      w = clamp((u - 0.22) / 0.78);
    return add(mad(p0, back, 1 - (1 - u) ** 1.25), mul(side, w * w * (2.2 - 1.2 * w)));
  };
  const aside = (() => {
    const side0 = norm(reject(sub(seated1.p, handleR), upU)),
      eyeW = cam.at(B1.aside).position;
    const home = norm(reject(sub(xf(Za.T, [0.05, 0.15, 0.1]), seated1.p), upU));
    let r = null;
    const tryIt = (az, el, tw, tip, tax) => {
      const hz = turn(side0, upU, az * D2R),
        dir = norm(add(mul(hz, Math.cos(el * D2R)), mul(upU, Math.sin(el * D2R))));
      const off = mul(dir, ASIDE);
      const q = qmul(qmul(qaxis(turn(side0, upU, tax * D2R), tip * D2R), qaxis(best.d, tw * D2R)), seated1.q);
      const W = { q, p: add(seated1.p, off) },
        H = TL.of(W).H;
      let c = (o.homeW ?? 20) * (1 - dot(hz, home)) + 0.012 * sq(tw) + 0.012 * sq(tip);
      c += (o.ashow ?? 40) * (1 - Math.abs(dot(qrot(q, [1, 0, 0]), norm(sub(eyeW, W.p)))));
      {
        const [x, y] = cam.see(W.p, B1.aside);
        c += 200 * sq(over(Math.abs(x), 1.2)) + 200 * sq(over(Math.abs(y), 0.7));
      }
      let pole = null,
        A0 = null;
      for (const [i, { Z, R, C }] of later.entries()) {
        const L = xmul(Z.I, W),
          w = xf(Z.I, H.p),
          hq = qmul(Z.I.q, H.q);
        const A = i
          ? armAt(HS, w, hq, pole)
          : armFor(HS, w, hq, [-60, -40, -20, 0, 20, 40, 60], staging1(Z, L.p), best.A.pole);
        if (!i) {
          pole = A.pole;
          A0 = A;
          c += A.c;
        } else c += 0.6 * (A.c + staging1(Z, L.p)(A));
        c += 150 * sq(over(A.bend, o.bendA ?? 1.45)) + 200 * sq(over(A.load, 0.75));
        if (r && c > r.c) return;
        {
          const tp = xf(L, [0, 0.125, TL.along]),
            tu = xf(Z.UI, tp);
          c += 8000 * sq(over(o.clear ?? 0.14, tu[1] - BOLT[1]));
          const s0 = cam.see(xf(Z.T, tp), Z.t);
          let top = -9;
          for (const x of [-1, 0, 1])
            for (const z of [-1, 0, 1]) {
              const q2 = cam.see(xf(Z.U, [x * hv[0], hv[1], z * hv[2]]), Z.t);
              if (Math.abs(q2[0] - s0[0]) < 0.5) top = Math.max(top, q2[1]);
            }
          if (top > -9) c += 600 * sq(over(o.day ?? 0.16, s0[1] - top));
        }
        {
          const x = Math.min(0.2, over(0.02, toolGap(Z, L)));
          c += (o.agw ?? 0.3) * (1000 * sq(x) + 100 * x);
        }
        const own = armC(Z, A, L.p).slice(0, 2);
        let hid = 0;
        ALLPTS.forEach((v, j) => {
          const p = xf(L, v);
          c +=
            400 * over(0.16, Math.min(...Z.legs.map((l) => segD(p, l.hp, l.kn)))) +
            300 * over(0.15, Math.min(segD(p, R.el, R.w), dist(p, R.hand))) +
            400 * inBody(p, 0.06);
          if (j < 5 && (own.some((q) => Z.V.blocks(p, q)) || C.some((q) => Z.V.blocks(p, q)))) hid++;
        });
        c += 6 * hid;
        const cap = Z.V.cap(xf(L, BODYPTS[0]), xf(L, [0, 0.125, TL.along]), 0.04);
        c +=
          300 * over(0.05, Z.V.gap(Z.V.P(R.hand), R_HAND, cap)) +
          200 * over(0.03, Z.V.least(R.hand, R_HAND, armC(Z, A, L.p)));
        if (r && c > r.c) return;
      }
      r = { c, off, q, pole, az, el, tw, tip, tax, A: A0 };
    };
    if (o.asideAt) tryIt(...o.asideAt);
    else {
      for (let az = -150; az <= 180; az += 30) {
        if (dot(turn(side0, upU, az * D2R), home) < 0) continue;
        for (const el of [50, 60, 70, 80])
          for (const tw of o.quick ? [0] : [-25, -10, 0, 10, 25])
            for (const tip of [0, 15, 28]) for (const tax of tip ? [0, 90, 180, 270] : [0]) tryIt(az, el, tw, tip, tax);
      }
      const b = r;
      for (const da of [-15, 0, 15])
        for (const de of b.el > 50 ? [-5, 0, 5] : [0, 5])
          for (const dt of [-8, 0, 8]) if (da || de || dt) tryIt(b.az + da, b.el + de, b.tw + dt, b.tip, b.tax);
    }
    return r;
  })();
  const WIND = (o.wind ?? 0.035) * k;
  const seated = TL.aim(bolt(B_.stop), best.d, turn(best.up, best.d, WIND)).T;
  const upK = mad([0, 0, 0], upU, dot(aside.off, upU)),
    sideK = sub(aside.off, upK);
  const offK =
    k >= 1
      ? mul(aside.off, k)
      : (() => {
          const L = ASIDE * k,
            h = Math.min(len(upK), L * 0.92, len(upK) * lerp(k, 1, 0.6));
          return add(mul(upU, h), mul(norm(sideK), Math.sqrt(Math.max(0, L * L - h * h))));
        })();
  const qK = qslerp(seated.q, aside.q, Math.min(1, k));
  const along = (() => {
    const n = 64,
      L = [0];
    let a = [0, 0, 0];
    for (let i = 1; i <= n; i++) {
      const b = wayOff([0, 0, 0], best.d, offK, i / n);
      L.push(L[i - 1] + dist(a, b));
      a = b;
    }
    return (s) => {
      const x = clamp(s) * L[n];
      let i = 1;
      while (i < n && L[i] < x) i++;
      return (i - 1 + (x - L[i - 1]) / Math.max(1e-9, L[i] - L[i - 1])) / n;
    };
  })();
  const driftAx = norm(cross(norm(offK), len(sideK) > 1e-4 ? norm(sideK) : [1, 0, 0]));
  const tool = (t) => {
    if (t <= B_.stop) {
      const w = WIND * ease(-0.5, B_.stop, t, 0.3, 0.5);
      return TL.aim(bolt(t), best.d, turn(best.up, best.d, w));
    }
    const q0 = seated.q;
    const u = along(ease(B_.stop, B_.aside, t, o.la0 ?? 0.3, o.lb0 ?? 0.6));
    const dr = gatherUp(t - (B_.aside - 0.6), B_.end - B_.aside + 0.6, 1.0);
    let p = wayOff(seated.p, best.d, offK, u);
    p = mad(
      mad(p, norm(offK), 0.015 * k * dr),
      upU,
      0.015 * k * dr +
        LIFT * k * 0.6 * gatherUp(t - B_.pull, B_.end - B_.pull, Math.min(k < 1 ? 0.7 : 1.0, B_.end - B_.pull)),
    );
    const q = qmul(qaxis(driftAx, 0.05 * k * dr), qslerp(q0, qK, ease(B_.stop + 0.25, B_.aside + 0.7, t, 0.35, 0.5)));
    return TL.of({ q, p });
  };
  const cTool = {
    hand: HS,
    t0: -9,
    t1: 99,
    hold: 'tool',
    on: 'pgt',
    fixed: true,
    thumb: 1,
    drive: [-1, B_.stop],
    trigger: (t) => lerp(-0.4, 1, 1 - smooth(B_.stop - 0.25, B_.stop + 0.1, t)),
    p: (t) => tool(t).centre,
    axis: (t) => tool(t).axis,
    up: (t) => tool(t).back,
    pole: best.A.pole,
  };
  const R_ = best.rest,
    onU = R_.on === 'unit';
  const restF = (t) => (onU ? unit(t) : tool(t).T);
  const restQ = (t) => qmul(restF(t).q, R_.q),
    gripQ = (t) => qmul(unit(t).q, fist.lq);
  const rpub = { ...rseat, at: GRIP },
    restAt = add(R_.at, qrot(R_.q, sub(GRIP, rseat.at)));
  const cRest = {
    hand: OS,
    t0: -9,
    t1: B_.free,
    hold: onU ? o.rkind || 'cushion' : 'push',
    on: R_.on,
    thumb: 1,
    rollSpan: 0,
    slip: 0,
    p: (t) => xf(restF(t), restAt),
    q: restQ,
    axis: (t) => qrot(restQ(t), rseat.axis),
    up: (t) => qrot(restQ(t), rseat.up),
    pole: R_.pole,
    release: 1,
    strain: 0.3,
  };
  const cGrip = {
    hand: OS,
    t0: B_.grip,
    t1: 99,
    hold: gkind,
    on: 'cargo',
    p: (t) => xf(unit(t), HANDLES[OS]),
    axis: (t) => qrot(unit(t).q, [0, 0, 1]),
    up: (t) => qrot(unit(t).q, fist.up),
    reach: 4,
    arc: 0.03,
    thumb: fist.th,
    rollSpan: 0,
    strain: (t) => (o.strain ?? 0.8) * smooth(B_.pull - 0.2, B_.pull + 0.8, t),
    slip: 0,
    pole: fist.pole,
    close: o.closeT ?? 0.4,
  };
  const contacts = [{ hand: 2, t0: -9, t1: 99, p: F.c }, cTool, cRest, cGrip];
  const free = (s, t) => ({
    wrist: [sgn(s) * 0.3, 0.2, 0.4],
    dir: [0, -0.3, 1],
    back: [sgn(s), 0.3, 0],
    grip: 0.3,
    pole: [sgn(s) * 0.75, -0.6, -0.3],
  });
  const B = solveBody(tr, { contacts, energy: 0.3, feet: feetAt, pelvis: (t) => pelOf(body(t)), free });
  const pin = (c, seat, qf) => {
    c.sol.seat = seat;
    c.sol.rigid = true;
    c.G = c.sol.G = c.G.map((g, i) => {
      const t = tr.S[Math.min(tr.S.length - 1, c.i0 + i)].t,
        q = qf(t),
        T = TB(t),
        lq = qmul(qinv(T.q), q);
      return { ...g, q, lq, w: sub(xf(xinv(T), g.p), qrot(lq, seat.at)), ap: qrot(q, [0, -1, 0]) };
    });
  };
  pin(cRest, rpub, restQ);
  pin(cGrip, fist.seat, gripQ);
  const raw0 = B.sample;
  const raw = (t) => {
    const r = raw0(t),
      A = r.P.arm[OS],
      c = t < B_.free ? cRest : t >= B_.grip ? cGrip : null;
    if (!c) return r;
    const I = xinv(r.T),
      hq = qmul(I.q, c === cRest ? restQ(t) : gripQ(t)),
      at = c.sol.seat.at;
    const hold = {
      kind: c === cRest ? 'push' : gkind,
      closure: 1,
      held: true,
      t0: c.t0,
      t1: c.t1,
      on: c.on,
      contact: c,
      seat: c.sol.seat,
    };
    const arm = r.P.arm.slice();
    arm[OS] = {
      ...A,
      wr: sub(xf(I, c.p(t)), qrot(hq, at)),
      hq,
      at,
      hold,
      grip: 1,
      wrist: { ...A.wrist, load: Math.min(A.wrist.load, 0.8) },
    };
    return { T: r.T, P: { ...r.P, arm } };
  };
  const poleOf = (A) => norm(reject(sub(A.el, A.sh), norm(sub(A.wr, A.sh))));
  const angBetween = (s, w, a, b) => {
    const d = norm(sub(w, shoulder(s))),
      P = norm(reject(a, d)),
      Q = norm(reject(b, d));
    return Math.atan2(dot(cross(P, Q), d), dot(P, Q));
  };
  const turnPole = (s, w, a, b, e) => {
    const d = norm(sub(w, shoulder(s)));
    return turn(norm(reject(a, d)), d, angBetween(s, w, a, b) * e);
  };
  const live = (t, r) => {
    const { T, P } = r,
      I = xinv(T),
      eye = xf(I, cam.at(t).position),
      V = flat(eye, [0.1, 0.2, 0.3]);
    const c_ = cam.at(t),
      cf = norm(sub(c_.target, c_.position)),
      cup = qrot(I.q, cross(norm(cross(cf, c_.up)), cf));
    return {
      T,
      I,
      eye,
      V,
      cup,
      legC: P.leg.flatMap((l) => [V.cap(mix(l.hp, l.kn, 0.25), l.kn, R_THIGH), V.cap(l.kn, l.an, R_SHIN)]),
    };
  };
  const solveArm = (s, wrist, hq, pole, A, extra = {}) => {
    const inp = {
      wrist,
      handQ: hq,
      pole,
      grip: A.grip,
      locked: true,
      exact: true,
      rigid: true,
      at: A.at,
      spread: A.spread,
      hold: A.hold,
      ...extra,
    };
    const other = { wrist: [-sgn(s) * 0.3, 0.1, 0.3], pole: [-sgn(s), -0.5, 0] },
      leg = { ankle: [0, -0.8, 0] };
    return solve({ arm: s ? [other, inp] : [inp, other], leg: [leg, leg] });
  };
  const fitPole = (s, ts, target) => {
    const Rs = ts.map((t) => {
      const r = raw(t),
        A = r.P.arm[s];
      return { A, Z: live(t, r), p: poleOf(A), hand: add(A.wr, qrot(A.hq, A.at || GRIP)) };
    });
    const mid = Rs[Rs.length >> 1],
      dn = norm(sub(mid.A.wr, mid.A.sh)),
      base = norm(reject(target, dn));
    let bst = { c: 1e9, p: base };
    for (let i = -4; i <= 4; i++) {
      const a = i * 10 * D2R,
        p = turn(base, dn, a);
      let c = 3 * sq(a / 0.8);
      for (const { A, Z, hand } of Rs) {
        const X = armAt(s, A.wr, A.hq, p);
        c +=
          (1.5 * X.c + 400 * sq(over(X.load, Math.max(0.8, A.wrist.load))) + (s === HS ? staging1(Z, hand)(X) : 0)) /
          Rs.length;
      }
      if (c < bst.c) bst = { c, p };
    }
    return bst.p;
  };
  const span = (a, b, n = 4) => Array.from({ length: n }, (_, i) => lerp(a, b, i / (n - 1)));
  const pD = fitPole(HS, span(0, B_.stop, 3), best.A.pole),
    pA = fitPole(HS, span(B_.aside, B_.end, 3), aside.pole);
  const pR = fitPole(OS, span(0, B_.free - 0.02, 3), R_.pole),
    pG = fitPole(OS, span(B_.grip + 0.02, B_.end, 3), fist.pole);
  const heldPole = (s, t, w) =>
    s === HS ? turnPole(s, w, pD, pA, ease(B_.stop, B_.aside + 0.3, t, 0.4, 0.5)) : t >= B_.grip - 1e-6 ? pG : pR;
  const endOf = (c, t) => {
    const r = raw(t),
      A = r.P.arm[OS],
      pole = heldPole(OS, t, A.wr),
      X = solveArm(OS, A.wr, A.hq, pole, A).arm[OS];
    return { w: A.wr, hq: A.hq, pole, ang: X.wrist, T: r.T, W: xf(r.T, A.wr), hold: A.hold, at: A.at, grip: A.grip };
  };
  const EA = endOf(cRest, B_.free - 1e-6),
    EB = endOf(cGrip, B_.grip);
  const restW = (t) => sub(cRest.p(t), qrot(restQ(t), GRIP));
  const gripW = (t) => sub(cGrip.p(t), qrot(gripQ(t), fist.at));
  const offA = sub(EA.W, restW(B_.free - 1e-6)),
    offB = sub(EB.W, gripW(B_.grip));
  const nOut = norm(qrot(restQ(B_.free), [0, 0, 1]));
  const bowR = o.bow || norm(add(mul(upU, 0.8), mul(nOut, 0.6)));
  const bowM = o.bowM ?? (onU ? 0.06 : 0.035);
  const way = (t, I) => {
    const u = clamp((t - B_.free) / (B_.grip - B_.free)),
      e = glide(u, o.ga0 ?? 0.35, o.gb0 ?? 0.45);
    const a = mix(add(restW(t), offA), EA.W, smooth(0, 0.5, u)),
      b = add(gripW(t), offB);
    return { w: xf(I, mad(mix(a, b, e), bowR, bowM * Math.sin(Math.PI * e))), u, e };
  };
  const NAMES = ['L', 'R'];
  const cache = new Map();
  const sample = (t) => {
    const hit = cache.get(t);
    if (hit) return hit;
    const r = raw(t),
      I = xinv(r.T);
    const out = { T: r.T, P: { B: { ...r.P.B }, arm: r.P.arm.slice(), leg: r.P.leg } };
    for (const s of [0, 1]) {
      let A = r.P.arm[s],
        Q;
      if (s === OS && t >= B_.free && t < B_.grip) {
        const W_ = way(t, I),
          pole = turnPole(s, W_.w, EA.pole, EB.pole, W_.e);
        const k_ = ik2(shoulder(s), W_.w, DIM.upper, DIM.fore, pole, 0.12),
          d1 = norm(sub(k_.mid, shoulder(s))),
          d2 = norm(sub(k_.end, k_.mid));
        const q2 = boneQ(d2, qrot(qfromto(d1, d2), mul(k_.pole, -1)));
        const a = EA.ang,
          b = EB.ang,
          e = glide(W_.u, 0.35, 0.4),
          rest = Math.sin(Math.PI * W_.u) ** 2 * 0.2;
        const hq = handFrom(
          q2,
          s,
          lerp(lerp(a.flex, b.flex, e), -4, rest),
          lerp(lerp(a.dev, b.dev, e), 3, rest),
          lerp(a.pron, b.pron, e),
        );
        const since = t - B_.free,
          until = B_.grip - t,
          E_ = W_.u < 0.5 ? EA : EB;
        const closure = W_.u < 0.5 ? 0.7 * (1 - smooth(0, 0.35, since)) : 0.7 * (1 - smooth(0, 0.3, until));
        const hold = { ...E_.hold, held: false, closure, open: 0.45 * Math.sin(Math.PI * W_.u) };
        Q = solveArm(s, W_.w, hq, pole, A, { hold, grip: lerp(0.5, 0.25, Math.sin(Math.PI * W_.u)), at: E_.at });
      } else if (A.hold?.held) Q = solveArm(s, A.wr, A.hq, heldPole(s, t, A.wr), A);
      else continue;
      for (const n of ['scye', 'uarm', 'farm', 'cuff', 'hand']) out.P.B[n + NAMES[s]] = Q.B[n + NAMES[s]];
      out.P.arm[s] = Q.arm[s];
    }
    if (cache.size > 4000) cache.clear();
    cache.set(t, out);
    return out;
  };
  const sw = clearSwitch(o, cfg);
  const clear =
    sw !== false && sw !== 0 && (sw != null || (k >= 0.99 && o.asideAt === DEFB.asideAt))
      ? clearLayer({ sample, solveArm, side: HS, stop: B_.stop, pole: (t, w) => heldPole(HS, t, w), sw })
      : null;
  const under0 = clear ? clear.sample : sample;
  const toolOut0 = clear
    ? (t) => {
        const W = tool(t).T,
          d = clear.shift(t);
        return d ? { q: W.q, p: add(W.p, d) } : W;
      }
    : (t) => tool(t).T;
  if (clear) {
    cTool.p = (t) => toolOut(t).p;
    B.toolClear = clear;
  }
  const swing = swingTool({
      shot: 'close',
      sample: under0,
      side: HS,
      tool: toolOut0,
      ext,
      contact: cTool,
      on: !!clear && sw == null,
    }),
    under = swing ? swing.sample : under0,
    toolOut = swing ? swing.tool : toolOut0;
  const layer =
    onU && o.rest !== false
      ? restLayer({
          sample: under,
          solveArm,
          side: OS,
          unit,
          free: B_.free,
          grip: B_.grip,
          contact: cRest,
          opt: typeof o.rest === 'object' ? o.rest : {},
        })
      : null;
  const lw = landSwitch(o, cfg);
  const land =
    layer && lw !== false && lw !== 0 && (lw != null || k >= 0.99)
      ? landLayer({
          sample: layer.sample,
          solveArm,
          side: OS,
          unit,
          grip: B_.grip,
          handle: HANDLES[OS],
          opt: typeof lw === 'object' ? lw : {},
        })
      : null;
  B.sample = land ? land.sample : layer ? layer.sample : under;
  const rep0 = B.report;
  B.report = () =>
    rep0().map((R0) => {
      const s = R0.hand === 'R' ? 1 : 0;
      let load = 0,
        lat = 0,
        miss = 0;
      for (let t = Math.max(0, R0.t0); t < Math.min(dur, R0.t1); t += 0.05) {
        const r = sample(t),
          A = r.P.arm[s],
          l = A.wrist.load;
        if (l > load) {
          load = l;
          lat = t;
        }
        if (s === OS && A.hold?.held)
          miss = Math.max(miss, dist(xf(r.T, add(A.wr, qrot(A.hq, A.at))), A.hold.contact.p(t)));
      }
      return { ...R0, ...(s === OS ? { miss: +miss.toFixed(3) } : {}), load: +load.toFixed(2), lat: +lat.toFixed(2) };
    });
  const RG = DIM.ring || [0.18, 0.11, 0.16];
  B.joints = (t) => {
    const { T } = B.sample(t);
    return { tetherL: xf(T, RG), tetherR: xf(T, [-RG[0], RG[1], RG[2]]), frame: mat(T.q, T.p) };
  };
  B.tetherL = (t) => B.joints(t).tetherL;
  B.tetherR = (t) => B.joints(t).tetherR;
  const toolAt = (t) => {
    const W = toolOut(t);
    return mat(W.q, W.p);
  };
  B.tool = toolAt;
  const spin = (t) => 2 * Math.PI * (o.rps ?? 0.9) * k * (B_.stop + 1) * ease(-1, B_.stop, t, 0.1, 0.2);
  const wfit = GEAR?.astroFit?.(DIM)?.carry;
  B.gear = {
    tool: false,
    ...(wfit && CARRY?.FRAMES
      ? {
          workstation: { plan: { frame: o.wf || 'half', pick: o.pick || { reel2: 0, tetherR: 1 } }, held: true },
          fit: { back: { at: [0, 0.585, -0.175], scale: [0.97, 0.88, 1] }, workstation: wfit },
        }
      : {}),
  };
  let gloveR = null;
  const rolled = new Map();
  const SHOW = o.gshow ?? clamp(Math.round((75 - fist.e) / 3) * 3, 0, 36);
  const rollOn = (name) => {
    if (rolled.has(name)) return rolled.get(name);
    let out = name;
    try {
      const G = gloveR?.inner?.def(name),
        d = G?.def;
      if (d?.give?.place && d.fit?.close) {
        const ta = d.fit.thumbAt;
        out = 'close#' + name;
        gloveR.inner.set(out, {
          ...d,
          give: { ...d.give, roll: (d.give.roll ?? d.roll ?? 0) + SHOW },
          fit: { ...d.fit, ...(ta ? { thumbAt: { ...ta, ang: ta.ang - SHOW } } : {}) },
        });
        gloveR.inner.def(out);
      }
    } catch {
      out = name;
    }
    rolled.set(name, out);
    return out;
  };
  const RC = o.rcurl ?? [0.25, 0.35, 0.4, 0.45];
  const drive0 = (t, side, inp) => {
    if (side === 'R' && layer) {
      const q = layer.drive(t, inp);
      if (q) return q;
    }
    if (side !== 'R' || !(inp.grip > 0) || !inp.hold) return inp;
    if (t < B_.free + 0.6 && onU && /^(cushion|push)/.test(inp.hold)) {
      const g = inp.grip;
      return {
        ...inp,
        spread: -0.8 * g,
        fingers: { index: RC[0] * g, middle: RC[1] * g, ring: RC[2] * g, little: RC[3] * g, thumb: 0.3 * g },
      };
    }
    if (t > B_.grip - 0.6 && SHOW > 0 && gloveR && /^(handle|strap)/.test(inp.hold))
      return { ...inp, hold: rollOn(inp.hold) };
    return inp;
  };
  B.gloves = {
    duration: dur,
    energy: 1,
    act: { show: 0 },
    drive: land
      ? (t, side, inp) => {
          const q = drive0(t, side, inp) || inp;
          return side === 'R' ? land.drive(t, q) : q;
        }
      : drive0,
  };
  const props = [
    (ctx, crew) => {
      gloveR = crew?.B?.gloves?.gloves?.R || null;
      return null;
    },
    ...(layer ? [layer.attach] : []),
    ...(land ? [land.attach] : []),
    (ctx, crew) => {
      const g = ctx?.built?.gear || G.built?.gear || ctx?.mods?.gear || GEAR;
      if (!g?.gearPart) return null;
      const part = g.gearPart('pgt', { lod: 0, number: '8', pgt: { ext, round: !crew?.B?.gloves } });
      const m = { id: 'astro.B.tool', model: o.dark === false ? part.local : darken(part.local, o.dark), pose: toolAt };
      if (crew?.B?.gear?.gearMovers) crew.B.gear.gearMovers.push(m);
      const out = [m];
      if (KIT?.Kit && o.kit !== false)
        try {
          const make = (name, f) => {
            const K_ = new KIT.Kit(name, 0, 7);
            f(K_);
            const md = K_.build({ ao: false });
            md.meta = { ...(md.meta || {}), gear: name };
            md.sockets ||= [];
            return GEO?.ready?.(md) || md;
          };
          const z0 = 0.205,
            z1 = 0.2 + ext;
          out.push({
            id: 'astro.B.socket',
            pose: (t) => {
              const W = xmul(toolOut(t), { q: qaxis([0, 0, 1], spin(t)), p: [0, 0.125, 0] });
              return mat(W.q, W.p);
            },
            model: make('close-socket', (K_) =>
              K_.on(
                [0, 0, 0],
                [0, 0, 1],
                () => {
                  K_.cyl('steel', 0.0105, z0, z1 + 0.004, 12, 0.001);
                  K_.cyl('steel', 0.0155, z1 + 0.006, z1 + 0.038, 6, 0.001);
                  K_.box('black', [0.0095, (z0 + z1) / 2, 0], [0.006, z1 - z0 - 0.008, 0.009], 0);
                  K_.box('yellow', [-0.0095, (z0 + z1) / 2, 0], [0.006, z1 - z0 - 0.008, 0.009], 0);
                  K_.box('black', [0.0135, z1 + 0.022, 0], [0.005, 0.024, 0.012], 0);
                  K_.box('yellow', [-0.0135, z1 + 0.022, 0], [0.005, 0.024, 0.012], 0);
                },
                [0, -1, 0],
              ),
            ),
          });
        } catch (e) {
          console.warn('[close] fittings skipped:', e?.message || e);
        }
      return out;
    },
  ];
  B.footYaw = F.yaw;
  const bag = (t) => {
    const u = unit(t);
    return {
      position: u.p,
      up: qrot(u.q, [0, 1, 0]),
      forward: qrot(u.q, [0, 0, 1]),
      squash: 0,
      matrix: mat(u.q, u.p),
      size: S.size,
      keepFrame: true,
    };
  };
  const handles = HANDLES.map((at, s) => ({
    face: '+y',
    at: [...at],
    axis: [0, 0, 1],
    rise: 0.08,
    w: 0.026,
    side: 0,
    hold: true,
    who: 'B',
    a: [at[0] / hv[0], 1, (at[2] - 0.056) / hv[2]],
    b: [at[0] / hv[0], 1, (at[2] + 0.056) / hv[2]],
  }));
  handles.push({
    face: '+x',
    at: [0.4, 0.12, 0.1],
    axis: [0, 1, 0],
    rise: 0.05,
    w: 0.026,
    side: 1,
    hold: true,
    who: 'A',
    role: 'catch',
  });
  const soft = [
    {
      bag: 'cargo',
      type: 'cargo',
      kind: 'hold',
      who: 'B',
      hands: 'R',
      t0: B_.grip,
      t1: 9,
      keepFrame: true,
      spec: { handles },
    },
    { tether: 'B', off: true },
  ];
  B.softContacts = soft;
  const ev = (t, dur, what) => ({ t: +t.toFixed(2), dur: +dur.toFixed(2), who: 'B', what });
  const events = [
    ev(0, B_.stop, 'drives the last bolt'),
    ev(B_.stop, B_.aside - B_.stop, 'lifts the driver clear'),
    ev(B_.free, B_.grip - B_.free, 'reaches for a handle'),
    ev(B_.pull, B_.end - B_.pull, 'begins to lift the unit'),
  ];
  B.events = events;
  const info = {
    roll: best.a,
    lean: best.lean,
    la: best.la,
    st: +best.st.toFixed(1),
    cost: +best.c.toFixed(1),
    rest: {
      on: R_.on,
      tn: Math.round(R_.tn / D2R),
      c: +best.rest.c.toFixed(1),
      at: best.rest.at.map((v) => +v.toFixed(3)),
      load: best.rest.load,
      trav: best.rest.trav,
    },
    ext,
    fist: [fist.th, fist.a, Math.round(fist.e), fist.tilt, +fist.c.toFixed(1), +fist.load.toFixed(2), fist.pitch],
    aside: [aside.az, aside.el, aside.tw, aside.tip, aside.tax, +aside.c.toFixed(1)],
    beats: B_,
    pace: k,
    show: SHOW,
  };
  B.info = info;
  if (layer) B.restLayer = layer;
  if (land) B.landLayer = land;
  return {
    ...(layer ? { touches: layer.touches } : {}),
    cast: { B },
    events,
    contacts: soft,
    props,
    proposedCamera: { ease: 'linear', keys: cam.keys },
    proposedSun: sun,
    footYaw: F.yaw,
    bag,
    size: S.size,
    info,
    handles: HANDLES.map((at) => ({ point: at, axis: [0, 0, 1], up: [0, 1, 0] })),
    bolt: BOLT,
  };
}
export default { perform };
