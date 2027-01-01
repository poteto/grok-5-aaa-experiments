import { WING } from './rig.js';
import {
  add,
  sub,
  mul,
  mad,
  norm,
  len,
  dot,
  cross,
  reject,
  mix3,
  lerp,
  clamp,
  ss,
  rotAbout,
  qrot,
  qBetween,
  qslerp,
  qAlign,
} from './m.js';
import { ik2 } from './skel.js';
import { BD, BL } from './wing.js';

const UP = [0, 1, 0],
  X = [1, 0, 0],
  Z = [0, 0, 1],
  S = WING.S;
const blank = () => ({ d: new Array(15), u: new Array(15) });
export const wristOf = (s) => mad(mad(S, s.d[0], BL[0]), s.d[1], BL[1]);
const carry = (v, a, b) => qrot(qBetween(norm(a), norm(b)), v);

export function strokeShape(c) {
  const o = blank(),
    r = c.retract,
    lag = c.lag || [0, 0, 0, 0],
    droop = c.droop || 0;
  const cTwC = Math.cos(c.tw),
    cTwS = Math.sin(c.tw);
  const hasYaw = !!c.yaw,
    cYawC = hasYaw ? Math.cos(c.yaw) : 1,
    cYawS = hasYaw ? Math.sin(c.yaw) : 0;
  const putFrame = (idx, d0, el, tw, sw) => {
    const cs = Math.cos(sw),
      sn = Math.sin(sw);
    let dx = d0[0] * cs + d0[2] * sn,
      dy = d0[1],
      dz = -d0[0] * sn + d0[2] * cs;
    let ux = 0,
      uy = 1,
      uz = 0;
    if (tw !== 0) {
      const dl = Math.sqrt(dx * dx + dz * dz);
      const nx = dl > 1e-9 ? dx / dl : 1,
        nz = dl > 1e-9 ? dz / dl : 0;
      let ax = 1 + (nx - 1) * 0.6,
        az = nz * 0.6;
      const al = Math.sqrt(ax * ax + az * az);
      ax /= al;
      az /= al;
      const qs = Math.sin(-tw * 0.5),
        qw = Math.cos(-tw * 0.5),
        qx = ax * qs,
        qz = az * qs;
      let tx = 2 * (-qz * dy),
        ty = 2 * (qz * dx - qx * dz),
        tz = 2 * (qx * dy);
      dx += qw * tx - qz * ty;
      dy += qw * ty + qz * tx - qx * tz;
      dz += qw * tz + qx * ty;
      tx = 2 * -qz;
      tz = 2 * qx;
      ux = qw * tx;
      uy = 1 + qz * tx - qx * tz;
      uz = qw * tz;
    }
    if (c.tw !== 0) {
      let y1 = dy * cTwC - dz * cTwS,
        z1 = dy * cTwS + dz * cTwC;
      dy = y1;
      dz = z1;
      y1 = uy * cTwC - uz * cTwS;
      z1 = uy * cTwS + uz * cTwC;
      uy = y1;
      uz = z1;
    }
    if (el !== 0) {
      const ce = Math.cos(el),
        se = Math.sin(el);
      let x1 = dx * ce - dy * se,
        y1 = dx * se + dy * ce;
      dx = x1;
      dy = y1;
      x1 = ux * ce - uy * se;
      y1 = ux * se + uy * ce;
      ux = x1;
      uy = y1;
    }
    if (hasYaw) {
      let x1 = dx * cYawC + dz * cYawS,
        z1 = -dx * cYawS + dz * cYawC;
      dx = x1;
      dz = z1;
      x1 = ux * cYawC + uz * cYawS;
      z1 = -ux * cYawS + uz * cYawC;
      ux = x1;
      uz = z1;
    }
    o.d[idx] = [dx, dy, dz];
    o.u[idx] = [ux, uy, uz];
  };
  const e1 = c.e0 + c.e1 + lag[0],
    e2 = c.e0 + c.e1 + c.e2 + lag[1];
  const gt = c.gather || 0;
  const ck = c.crook || 0;
  putFrame(0, BD[0], c.e0, 0, c.sw + lerp(0.06, -0.5, r) - 0.3 * gt - ck);
  putFrame(1, BD[1], e1, 0, c.sw + lerp(-0.1, 0.55, r) + 0.45 * gt + 0.8 * ck);
  const gz = c.gather || 0,
    handSw = c.sw + c.handSw - 0.55 * r - 0.2 * gz;
  const coh = c.cohere || 0,
    sp = c.spread;
  for (let i = 0; i < 4; i++) {
    let acc = 0;
    const outer = 1 - i * lerp(0.28, 0.16, coh),
      twF = c.twist * (1 - i * lerp(0.15, 0.05, coh));
    for (let j = 0; j < 3; j++) {
      const k = 2 + i * 3 + j;
      acc += (c.bend[j] + (j ? lag[j + 1] : 0)) * outer - c.cup * (i / 3) * (j + 1) * 0.5;
      const b5 = BD[5 + j],
        bk = BD[k];
      let mx = b5[0] + (bk[0] - b5[0]) * sp,
        my = b5[1] + (bk[1] - b5[1]) * sp,
        mz = b5[2] + (bk[2] - b5[2]) * sp;
      const ml = Math.sqrt(mx * mx + my * my + mz * mz);
      const d = ml > 1e-9 ? [mx / ml, my / ml, mz / ml] : UP;
      putFrame(k, d, e2 - c.e2 * (1 - outer) + acc, twF * (0.5 + 0.35 * j), handSw);
      if (c.hang) {
        const dn = c.hang,
          n2 = norm(mad(o.d[k], dn, droop * (0.5 + 0.6 * j) * (0.6 + (0.4 * i) / 3)));
        o.u[k] = carry(o.u[k], o.d[k], n2);
        o.d[k] = n2;
      }
    }
  }
  o.d[14] = norm(add(o.d[2], mul(o.d[1], 0.15)));
  o.u[14] = o.u[2];
  return o;
}

function setArm(o, wt, pole) {
  const [e, w] = ik2(S, wt, BL[0], BL[1], pole);
  o.d[0] = norm(sub(e, S));
  o.d[1] = norm(sub(w, e));
  const hinge = norm(cross(o.d[0], o.d[1]), UP),
    rest = carry(UP, BD[0], o.d[0]);
  const roll = Math.atan2(dot(cross(rest, hinge), o.d[0]), dot(rest, hinge));
  const hr = rotAbout(rest, o.d[0], 1.5 * Math.tanh(roll / 1.5));
  o.u[0] = hr;
  o.u[1] = carry(hr, o.d[0], o.d[1]);
  return w;
}
const poleOf = (s) => {
  const e = mul(s.d[0], BL[0]),
    n = norm(mad(e, s.d[1], BL[1]));
  return reject(e, n);
};

export function arc(a, b, t) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const c = clamp(dot(a, b), -1, 1);
  if (c > 0.9999) return norm(mix3(a, b, t));
  let ax = cross(a, b);
  ax = len(ax) < 1e-4 ? norm(cross(a, UP)) : norm(ax);
  return rotAbout(a, ax, Math.acos(c) * t);
}

export function handFrom(lead, top, spread, curl = [0, 0, 0]) {
  lead = norm(lead);
  top = norm(reject(top, lead), UP);
  const q = qAlign(BD[5], UP, lead, top),
    lift = norm(cross(lead, top));
  const o = { d: [], u: [] };
  for (let i = 0; i < 4; i++) {
    let acc = 0;
    for (let j = 0; j < 3; j++) {
      const k = 2 + i * 3 + j;
      acc += curl[j];
      const d = rotAbout(qrot(q, norm(mix3(BD[5 + j], BD[k], spread))), lift, acc);
      o.d.push(d);
      o.u.push(top);
    }
  }
  return o;
}

const reachOf = (d, o, k) => mad(mad(mul(d[o + k], BL[k + 2]), d[o + k + 1], BL[k + 3]), d[o + k + 2], BL[k + 4]);

function frameOf(s, off = 2) {
  const v = (i) => reachOf(s.d, off, i * 3);
  const lead = norm(add(v(1), v(2))),
    dorsal = norm(reject(cross(v(3), v(0)), lead), norm(reject(s.u[off + 3], lead), UP));
  return { lead, top: dorsal, q: qAlign(X, UP, lead, dorsal) };
}

function putHand(o, A, ao, B, bo, t, stagger = 0) {
  const fa = frameOf(A, ao),
    fb = frameOf(B, bo);
  const ia = [-fa.q[0], -fa.q[1], -fa.q[2], fa.q[3]],
    ib = [-fb.q[0], -fb.q[1], -fb.q[2], fb.q[3]],
    q = qslerp(fa.q, fb.q, t);
  for (let n = 0; n < 12; n++) {
    const j = n % 3;
    const w = stagger ? clamp(t + stagger * Math.sin(Math.PI * t) * (0.6 - 0.5 * j)) : t;
    const qq = stagger && j ? qslerp(fa.q, fb.q, w) : q;
    const da = qrot(ia, A.d[ao + n]),
      db = qrot(ib, B.d[bo + n]);
    const d = arc(da, db, t),
      ua = carry(qrot(ia, A.u[ao + n]), da, d),
      ub = carry(qrot(ib, B.u[bo + n]), db, d);
    o.d[2 + n] = qrot(qq, d);
    o.u[2 + n] = qrot(qq, norm(mix3(ua, ub, t), UP));
  }
}

export function standShape(wt, pole, hand, claw) {
  const o = blank();
  setArm(o, wt, pole);
  for (let n = 0; n < 12; n++) {
    o.d[2 + n] = hand.d[n];
    o.u[2 + n] = hand.u[n];
  }
  o.d[14] = norm(claw.d);
  o.u[14] = claw.u;
  return o;
}
function mixHand(A, B, t, stagger = 0) {
  const o = blank();
  putHand(o, A, 0, B, 0, t, stagger);
  return { d: o.d.slice(2, 14), u: o.u.slice(2, 14) };
}

export function travel(F, G, k) {
  const o = blank(),
    a = k.arm,
    h = k.hand;
  if (a <= 0 && h <= 0) return F;
  if (a >= 1 && h >= 1) return G;
  const w0 = wristOf(F),
    w1 = wristOf(G),
    bow = Math.sin(Math.PI * clamp(a));
  const wt = mad(mix3(w0, w1, a), k.via, k.even ? bow * bow : bow);
  const p0 = poleOf(F),
    p1 = poleOf(G);
  const d0 = norm(p0, k.elbow),
    d1 = norm(p1, k.elbow),
    dm = norm(add(norm(add(d0, d1), k.elbow), mul(norm(k.elbow), k.pull ?? 0.6)));
  const pole = norm(mix3(norm(mix3(d0, dm, a)), norm(mix3(dm, d1, a)), a));
  const probe = blank();
  setArm(probe, wt, pole);
  const ea = k.even ? ss(0, 0.25, a) : ss(0, 0.6, a),
    eb = k.even ? ss(0.8, 1, a) : ss(0.5, 1, a);
  for (let n = 0; n < 2; n++) {
    let d = arc(F.d[n], probe.d[n], ea);
    let u = norm(mix3(carry(F.u[n], F.d[n], d), carry(probe.u[n], probe.d[n], d), ea));
    if (eb > 0) {
      const d2 = arc(d, G.d[n], eb);
      u = norm(mix3(carry(u, d, d2), carry(G.u[n], G.d[n], d2), eb));
      d = d2;
    }
    o.d[n] = d;
    o.u[n] = u;
  }
  if (k.carry) carryHand(o, F, G, k.carry);
  else {
    const c1 = Math.min(1, k.midAt + 0.3),
      c0 = Math.max(0, k.midAt - 0.3);
    const u1 = clamp(h / c1),
      u2 = clamp((h - c0) / (1 - c0));
    const tmp = mixHand({ d: F.d.slice(2, 14), u: F.u.slice(2, 14) }, k.mid, lerp(u1, ss(0, 1, u1), 0.6), k.stagger);
    putHand(o, tmp, 0, G, 2, lerp(u2, ss(0, 1, u2), 0.6), k.stagger);
  }
  o.d[14] = arc(F.d[14], G.d[14], a);
  o.u[14] = norm(mix3(F.u[14], G.u[14], a), G.u[14]);
  if (len(reject(o.u[14], o.d[14])) < 0.05) o.u[14] = G.u[14];
  for (let n = 0; n < 15; n++) if (len(reject(o.u[n], o.d[n])) < 0.03) o.u[n] = norm(cross(o.d[n], Z), UP);
  return o;
}

const bearing = (y, e) => [Math.cos(e) * Math.cos(y), Math.sin(e), Math.cos(e) * Math.sin(y)];
const level = (y, e) => [-Math.sin(e) * Math.cos(y), Math.cos(e), -Math.sin(e) * Math.sin(y)];
function angles(lead, top) {
  const y = Math.atan2(lead[2], lead[0]),
    e = Math.asin(clamp(lead[1], -1, 1)),
    l = level(y, e);
  return { y, e, r: Math.atan2(dot(cross(l, top), lead), dot(l, top)) };
}
export const anglesTo = (lead, top) => {
  lead = norm(lead);
  return angles(lead, norm(reject(top, lead), UP));
};
const frameQ = (y, e, r) => {
  const d = bearing(y, e);
  return qAlign(X, UP, d, rotAbout(level(y, e), d, r));
};
const wrap = (x, ref) => x - 2 * Math.PI * Math.round((x - ref) / (2 * Math.PI));

function carryHand(o, F, G, k) {
  const fa = frameOf(F),
    fb = frameOf(G),
    A = angles(fa.lead, fa.top),
    B = angles(fb.lead, fb.top),
    c = k.at;
  const ia = [-fa.q[0], -fa.q[1], -fa.q[2], fa.q[3]],
    ib = [-fb.q[0], -fb.q[1], -fb.q[2], fb.q[3]];
  const ar = wrap(A.r, 0.3),
    kr = wrap(k.key.r, ar + 1.2),
    br = wrap(B.r, kr);
  for (let n = 0; n < 12; n++) {
    const i = (n / 3) | 0,
      j = n % 3,
      w = clamp(k.h - 0.06 * j * Math.sin(Math.PI * k.h)),
      mid = 2 * w * (1 - w);
    const bez = (a, m, b) =>
      (1 - w) ** 2 * a + (mid * (m - (1 - c) ** 2 * a - c * c * b)) / (2 * c * (1 - c)) + w * w * b;
    const q = frameQ(bez(A.y, k.key.y, B.y), bez(A.e, k.key.e, B.e), bez(ar, kr, br));
    const fan = clamp(k.fan + (k.seq || 0.05) * (i - 1.5) * Math.sin(Math.PI * k.fan));
    const da = qrot(ia, F.d[2 + n]),
      db = qrot(ib, G.d[2 + n]);
    let d = arc(da, db, fan),
      u = norm(mix3(carry(qrot(ia, F.u[2 + n]), da, d), carry(qrot(ib, G.u[2 + n]), db, d), fan), UP);
    const fl = k.flex * Math.sin(Math.PI * w) * j;
    if (fl) {
      d = rotAbout(d, Z, fl);
      u = rotAbout(u, Z, fl);
    }
    o.d[2 + n] = qrot(q, d);
    o.u[2 + n] = qrot(q, u);
  }
}
