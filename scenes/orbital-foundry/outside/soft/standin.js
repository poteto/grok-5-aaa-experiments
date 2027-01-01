//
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
  ease,
  perp,
  rot,
  frameYZ,
  toW,
  dirW,
  track,
  mat,
} from './math.js';
import { site } from './site.js';
import { BAGS } from './bags.js';

const spring = (t, w = 9, z = 0.45) =>
  t <= 0
    ? 0
    : 1 -
      Math.exp(-z * w * t) *
        (Math.cos(w * Math.sqrt(1 - z * z) * t) + (z / Math.sqrt(1 - z * z)) * Math.sin(w * Math.sqrt(1 - z * z) * t));
const kick = (t, w = 8) => (t <= 0 ? 0 : w * t * Math.exp(1 - w * t));

function ik(a, b, l1, l2, pole) {
  let d = sub(b, a),
    L = len(d);
  const max = (l1 + l2) * 0.995;
  d = norm(d);
  if (L > max) {
    L = max;
    b = mad(a, d, L);
  }
  L = Math.max(L, 0.05);
  const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L),
    h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  return [mad(mad(a, d, x), norm(perp(pole, d)), h), b];
}

/*                                                              */
export function body(F, o) {
  const P = (x, y, z) => toW(F, [x, y, z]);
  const J = {
    pelvis: F.p,
    chest: P(0, 0.35, 0),
    head: P(0, 0.68, 0.03),
    waist: P(o.waistSide ?? -0.27, 0.06, 0.1),
    frame: mat(F),
    forward: F.z,
  };
  for (const [k, s] of [
    ['L', 1],
    ['R', -1],
  ]) {
    const sh = P(s * 0.25, 0.46, 0),
      hp = P(s * 0.12, -0.06, 0);
    const [el, ha] = ik(
      sh,
      o['hand' + k] || P(s * 0.3, 0.12, 0.32),
      0.33,
      0.36,
      dirW(F, o['pole' + k] || [s * 0.7, -0.7, -0.3]),
    );
    const [kn, ft] = ik(hp, o['foot' + k] || P(s * 0.15, -0.82, -0.12), 0.45, 0.45, dirW(F, [s * 0.15, 0, 1]));
    Object.assign(J, {
      ['shoulder' + k]: sh,
      ['elbow' + k]: el,
      ['hand' + k]: ha,
      ['hip' + k]: hp,
      ['knee' + k]: kn,
      ['foot' + k]: ft,
    });
  }
  return J;
}

export function standin(shot = 'work-2', layout, o = {}) {
  const S = site(layout),
    E = o.energy ?? 1,
    dur = o.duration ?? 5;
  const H = BAGS.cargo.size.map((v) => v / 2);
  const crew = {},
    contacts = [];
  let view;
  //
  const foot = S.hull(S.foot.x, S.foot.th, S.foot.h),
    up = S.normal(S.foot.th);
  const aft = S.rail('aft') || S.rails[1] || S.rails[0],
    fwdR = S.rail('fwd') || S.rails[0];
  const gripA = S.onRail(aft, S.hull(S.foot.x - 1.6, aft.to[1], aft.h ?? 0.12));
  const throwDir = norm(perp(sub(gripA, foot), up));
  const standB = (lean, twist, shift = [0, 0, 0]) => {
    // body pivots about the boots
    const base = frameYZ(foot, up, throwDir);
    const ax = norm(add(add(up, mul(base.z, lean)), mul(base.x, shift[0])));
    const f = rot(base.z, ax, twist);
    return frameYZ(mad(foot, ax, 0.7 - (shift[1] || 0)), ax, f);
  };
  const feetB = (F) => {
    const b = frameYZ(foot, up, throwDir);
    return { footL: toW(b, [0.13, 0.06, 0]), footR: toW(b, [-0.13, 0.06, 0]) };
  };
  //
  const hc = S.hatch,
    hn = S.normal(hc.th),
    sill = S.rail('sill');
  const hookAt = sill ? mix(sill.a, sill.b, 0.3) : S.hull(hc.x - 0.4, hc.th - 9, 0.12);
  const toRail = norm(perp(sub(hookAt, S.hull(hc.x, hc.th, 0)), hn));
  const tHook = 3.2,
    toolRest = mad(mad(hookAt, hn, 0.3), toRail, 0.12);
  const C = (t) => {
    const out = ease(0, 1.6, t) - 0.6 * ease(3.3, 5, t),
      sway = Math.sin(t * 1.3) * 0.04;
    const ax = norm(add(hn, mul(toRail, 0.15 + 0.3 * out)));
    const F = frameYZ(add(S.hull(hc.x + sway, hc.th, -0.55 + 0.3 * out), mul(toRail, 0.1 * out)), ax, toRail);
    const reachP = mad(toolRest, hn, 0.24),
      carry = toW(F, [-0.2, 0.45, 0.4]);
    let hr = mix(carry, reachP, ease(1.0, 2.3, t));
    hr = mad(hr, hn, 0.06 * kick(t - 2.8, 8));
    hr = mix(hr, toW(F, [-0.3, 0.3, 0.35]), ease(tHook, tHook + 1.2, t));
    return body(F, {
      handL: mad(S.hull(hc.x, hc.th, 0.04), norm(add(toRail, mul(F.x, 0.8))), hc.w / 2),
      handR: hr,
      footL: toW(F, [0.15, -0.8, 0.1]),
      footR: toW(F, [-0.15, -0.75, 0.25]),
    });
  };
  if (shot === 'work-2' || shot === 'close' || o.heave) {
    const tR = 1.9,
      tT = 2.1,
      tC = 2.3,
      tStop = 3.4,
      gw = H[0] + 0.09;
    //
    const reach = (t) =>
      t < 1.1
        ? track([
            [0, 0.6],
            [0.7, 0.6],
            [1.1, 0.5],
          ])(t)
        : t <= tR
          ? lerp(0.5, 0.7, ((t - 1.1) / (tR - 1.1)) ** 2.2)
          : track([
              [tR, 0.7],
              [tR + 0.25, 0.68],
              [3.0, 0.4],
            ])(t);
    const lift = track([
      [0, 0.12],
      [0.7, 0.3],
      [1.1, 0.3],
      [tR, 0.34, 'lin'],
      [2.2, 0.36],
      [3.2, 0.12],
    ]);
    const leanB = (t) =>
      0.35 +
      (t <= tR
        ? track([
            [0, 0.2],
            [0.7, 0.0],
            [1.1, -0.14],
            [tR, 0.14, 'lin'],
          ])(t)
        : 0.14) -
      0.12 * E * spring(t - tR + 0.05, 5, 0.5);
    const open = (t) => ease(tR - 0.02, tR + 0.3, t);
    crew.B = (t) => {
      const tw = track([
        [0, 0.45],
        [1.0, 0],
      ])(t);
      const F = standB(leanB(t), tw, [0, 0.04 * kick(t - 1.0, 5)]);
      const r = reach(t),
        w = gw + 0.1 * open(t),
        y = lift(t);
      return body(F, {
        ...feetB(F),
        handL: toW(F, [w, y, r]),
        handR: toW(F, [-w, y, r]),
        poleL: [1, -0.6, -0.3],
        poleR: [-1, -0.6, -0.3],
      });
    };
    //
    const faceA = mul(throwDir, -1),
      chestB = toW(standB(0.49, 0), [0, 0.35, 0]);
    let home = mad(mad(chestB, throwDir, 1.58), up, -0.4);
    home = mad(home, S.upAt(home), Math.max(0, 0.6 - S.heightOf(home)));
    const upA = S.upAt(home),
      sideA = norm(cross(upA, faceA));
    const railP = S.onRail(aft, mad(home, faceA, 0.95)),
      near = dot(sideA, [0, 0.3, 1]) >= 0 ? 1 : -1;
    const driftAt = (t) => {
      //
      if (t < tT) return 0;
      const D = 0.36 * E,
        T = tStop - tT,
        u = (t - tT) / T;
      if (u < 1) return (D * (u < 0.2 ? (u * u) / 0.4 : u - 0.1)) / 0.9;
      const w = t - tStop;
      return D - 0.05 * E * (1 - Math.exp(-w * 5)) + 0.012 * Math.exp(-w * 8) * Math.sin(w * 30);
    };
    const frameA = (t) => {
      const back = driftAt(t),
        ready = 0.06 * ease(1.2, 2.0, t),
        sway = 0.015 * Math.sin(t * 1.7);
      const p = add(mad(home, faceA, ready - back), mul(upA, sway));
      const tilt = 0.22 * E * spring(t - tC + 0.1, 5, 0.6) + 0.12 * E * kick(t - tStop, 6) - 0.1 * ease(1.2, 2.1, t);
      const ax = norm(add(upA, mul(faceA, -tilt + 0.15)));
      return frameYZ(p, ax, rot(faceA, ax, 0.17 * E * clamp((t - tT) / (tStop - tT))));
    };
    const lift2 = (p) => mad(p, S.upAt(p), Math.max(0, 0.18 - S.heightOf(p)));
    crew.A = (t) => {
      const F = frameA(t),
        cz = 0.28 + H[2] + 0.35 * H[2];
      const hand = (fs) => {
        let h = mix([fs * 0.32, 0.15, 0.3], [fs * (gw + 0.02), 0.28, 0.75], ease(1.4, tT, t));
        h = mix(h, [fs * gw, 0.28, cz], clamp((t - tT) / (tC - tT)));
        const sq = 0.07 * E * (t < tC ? 0 : Math.max(kick(t - tC, 7), 0.25 * smooth(tC, tC + 0.3, t)));
        return toW(F, [h[0], h[1], h[2] - sq]);
      };
      const lag = 0.22 * E * kick(t - tC - 0.1, 3.5) - 0.15 * E * kick(t - tStop, 4);
      return body(F, {
        handL: hand(1),
        handR: hand(-1),
        poleL: [1, -1, -0.3],
        poleR: [-1, -1, -0.3],
        footL: lift2(toW(F, [0.16, -0.55, -0.55 + lag])),
        footR: lift2(toW(F, [-0.16, -0.6, -0.45 + lag * 0.8])),
        waistSide: -0.27,
      });
    };
    contacts.push(
      { bag: 'cargo', kind: 'hold', who: 'B', hands: 'LR', t0: 0, t1: tR, grip: [0, 0, -0.35 * H[2]] },
      {
        bag: 'cargo',
        kind: 'catch',
        who: 'A',
        hands: 'LR',
        touch: tT,
        t: tC,
        against: 'chest',
        follow: 0.3,
        again: tStop,
        lead: -0.03,
      },
      { tether: 'A', from: 'cargo', side: near, ring: [-near * 0.8, -0.55, -1] },
      { tether: 'A', local: true, anchor: railP, after: tC, side: near },
    );
    const an = mad(mad(home, faceA, -1.6), sideA, -near * 1.0);
    contacts.push({ tether: 'A', anchor: S.hull(an[0], S.thOf(an), 0.1), slack: 0.2, side: -near });
    contacts.push({ tether: 'B', anchor: S.hull(S.foot.x - throwDir[0] * 1.5, S.foot.th + 8, 0.1), slack: 0.25 });
    view = { mid: mix(chestB, add(home, mul(upA, 0.3)), 0.5), up, dir: throwDir, A: add(home, mul(upA, 0.3)), tC, tR };
  } else {
    //
    const a0 = S.onRail(fwdR, S.hull(fwdR.to[0] + 1.6, fwdR.from[1], 0.12)),
      a1 = fwdR.b,
      b0 = aft.a;
    const dir = norm(sub(b0, a0)),
      gap = dist(a1, b0);
    const s1 = dist(a0, a1),
      sEnd = s1 + gap + 0.5;
    const tPush = 1.4,
      tGrab = 2.7;
    const along = (t) => {
      if (t < tPush) {
        const u = t / tPush;
        return s1 * (0.75 * u + 0.25 * u * u) * 0.85 + 0;
      }
      const v = (gap + 0.15 * s1 + 0.2) / (tGrab - tPush);
      if (t < tGrab) return 0.85 * s1 + v * (t - tPush);
      return s1 + gap + 0.2 + (v / 5) * (1 - Math.exp(-5 * (t - tGrab)));
    };
    const pathAt = (s) => mad(a0, dir, s);
    crew.A = (t) => {
      const s = along(t),
        r = pathAt(s),
        n = S.upAt(r),
        side = norm(cross(n, dir));
      const sw = spring(t - tGrab, 5, 0.45),
        glide = smooth(tPush - 0.2, tPush + 0.4, t);
      //
      const ax = norm(add(add(mul(dir, 1 - 0.75 * sw), mul(n, 0.25 + 0.9 * sw)), mul(side, 0.35 * sw * E)));
      const face = norm(add(mul(n, -1), mul(dir, 0.3 + 1.2 * sw)));
      const p = add(mad(r, n, 0.62 + 0.12 * glide + 0.1 * sw), mul(side, 0.1 + 0.3 * sw * E));
      const F = frameYZ(mad(p, dir, -0.35 * (1 - sw)), ax, face);
      //
      const per = 0.85,
        ph = t / per;
      const grip = (k, off) => {
        const q = ph + off,
          i = Math.floor(q),
          u = q - i;
        const g0 = along((i - off) * per) + 0.55,
          g1 = g0 + 0.85 * (s1 / tPush) * 0.9;
        const gs = lerp(g0 - 0.4, g1 - 0.4, ease(0.55, 1, u)),
          liftg = Math.sin(Math.PI * clamp((u - 0.55) / 0.45)) * 0.12;
        return mad(pathAt(Math.min(gs + 0.3, s1)), n, liftg);
      };
      let hl = grip('L', 0),
        hr = grip('R', 0.5);
      const fly = smooth(tPush - 0.1, tPush + 0.35, t);
      hl = mix(hl, toW(F, [0.3, 0.2, 0.3]), fly);
      hr = mix(hr, toW(F, [-0.2, 0.85, 0.35]), fly);
      const tgt = mad(b0, dir, 0.35);
      hr = mix(hr, tgt, smooth(tGrab - 0.3, tGrab, t));
      const lag = kick(t - tGrab, 4) * E;
      return body(F, {
        handL: hl,
        handR: hr,
        footL: toW(F, [0.16, -0.8, -0.05 + 0.3 * lag]),
        footR: toW(F, [-0.15, -0.78, 0.1 + 0.25 * lag]),
      });
    };
    crew.B = (t) => {
      const F = standB(0.45 + 0.05 * Math.sin(t * 2), 0.3 + 0.15 * Math.sin(t * 0.9));
      const j = 0.01 * Math.sin(t * 40) * (Math.sin(t * 3) > 0 ? 1 : 0);
      return body(F, { ...feetB(F), handR: toW(F, [-0.15, 0.25 + j, 0.5]), handL: toW(F, [0.2, 0.2, 0.45]) });
    };
    contacts.push({ tether: 'A', anchor: S.hull(fwdR.to[0] + 2.0, fwdR.from[1] + 7, 0.1), taut: true });
    contacts.push({ tether: 'B', anchor: S.hull(S.foot.x + 1.2, S.foot.th + 10, 0.1), slack: 0.18 });
    contacts.push({ bag: 'hipA', type: 'hip', kind: 'wear', who: 'A', side: 'L' });
    contacts.push({
      bag: 'cargo',
      kind: 'stow',
      at: S.hull(S.bay.x - 0.3, S.bay.th, 0.05),
      y: S.normal(S.bay.th),
      z: [1, 0, 0],
    });
    view = { mid: mad(pathAt(s1 + gap / 2), up, 0.6), up, dir };
  }
  crew.C = C;
  contacts.push(
    { bag: 'tool', type: 'tool', kind: 'hold', who: 'C', hands: 'R', t0: 0, t1: tHook, keepOut: false, auto2: true },
    { bag: 'tool', kind: 'stow', t0: tHook, drift: 1, auto2: true },
    { tether: 'rail', from: 'tool', anchor: hookAt, slack: 0.3 },
  );
  const joints = (t) => {
    const r = {};
    for (const k in crew) r[k] = crew[k](clamp(t, 0, dur));
    return r;
  };
  return { joints, contacts, crew, view, standin: true, ids: Object.keys(crew) };
}
