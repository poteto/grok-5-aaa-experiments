import { clamp, ss, lerp, add, sub, mul, mad, dot, cross, len, norm } from './m.js';
import { n3, G, rng, measure } from './hide-sculpt.js';
import { BONES, BI, SOLE_Y } from './rig.js';
import { DETAIL } from './detail-hide.js';

const fbm = (x, y, z) =>
  (n3(x, y, z) - 0.5) * 1.1 +
  (n3(x * 2.1 + 5, y * 2.1, z * 2.1) - 0.5) * 0.6 +
  (n3(x * 4.3, y * 4.3 + 9, z * 4.3) - 0.5) * 0.3;
export const MCELL = 0.5;

const SCAR = 0,
  SCRATCH = 1,
  PATCH = 2,
  BITE = 3;

function grid(P, n, C, ok) {
  const invC = 1 / C;
  let cap = 16;
  while (cap < n) cap <<= 1;
  const mask = cap - 1;
  const gKey = new Int32Array(cap).fill(-1),
    gHead = new Int32Array(cap).fill(-1),
    gNext = new Int32Array(n).fill(-1);
  const slot = (k) => {
    let h = (Math.imul(k, 0x27d4eb2d) ^ (k >>> 15)) & mask;
    for (;;) {
      const e = gKey[h];
      if (e === k || e < 0) return h;
      h = (h + 1) & mask;
    }
  };
  const key = (a, b, c) => (a + 256) * 262144 + (b + 256) * 512 + (c + 256);
  for (let i = n - 1; i >= 0; i--) {
    if (ok && !ok(i)) continue;
    const i3 = i * 3;
    const k = key(Math.floor(P[i3] * invC), Math.floor(P[i3 + 1] * invC), Math.floor(P[i3 + 2] * invC));
    const h = slot(k);
    if (gKey[h] < 0) gKey[h] = k;
    gNext[i] = gHead[h];
    gHead[h] = i;
  }
  const each = (p, r, f) => {
    const px = p[0],
      py = p[1],
      pz = p[2],
      r2 = r * r;
    const x0 = Math.floor((px - r) * invC),
      x1 = Math.floor((px + r) * invC);
    const y0 = Math.floor((py - r) * invC),
      y1 = Math.floor((py + r) * invC);
    const z0 = Math.floor((pz - r) * invC),
      z1 = Math.floor((pz + r) * invC);
    for (let a = x0; a <= x1; a++)
      for (let b = y0; b <= y1; b++)
        for (let c = z0; c <= z1; c++) {
          const k = key(a, b, c),
            h = slot(k);
          if (gKey[h] !== k) continue;
          for (let i = gHead[h]; i >= 0; i = gNext[i]) {
            const i3 = i * 3,
              dx = P[i3] - px,
              dy = P[i3 + 1] - py,
              dz = P[i3 + 2] - pz,
              d = dx * dx + dy * dy + dz * dz;
            if (d < r2) f(i, Math.sqrt(d));
          }
        }
  };
  const nearXYZ = (px, py, pz, r) => {
    const r2 = r * r;
    const x0 = Math.floor((px - r) * invC),
      x1 = Math.floor((px + r) * invC);
    const y0 = Math.floor((py - r) * invC),
      y1 = Math.floor((py + r) * invC);
    const z0 = Math.floor((pz - r) * invC),
      z1 = Math.floor((pz + r) * invC);
    let best = -1,
      bd = r2;
    for (let a = x0; a <= x1; a++)
      for (let b = y0; b <= y1; b++)
        for (let c = z0; c <= z1; c++) {
          const k = key(a, b, c),
            h = slot(k);
          if (gKey[h] !== k) continue;
          for (let i = gHead[h]; i >= 0; i = gNext[i]) {
            const i3 = i * 3,
              dx = P[i3] - px,
              dy = P[i3 + 1] - py,
              dz = P[i3 + 2] - pz,
              d = dx * dx + dy * dy + dz * dz;
            if (d < bd) {
              bd = d;
              best = i;
            }
          }
        }
    return best;
  };
  const near = (p, r = 0.4, ok2) => {
    if (!ok2) return nearXYZ(p[0], p[1], p[2], r);
    let best = -1,
      bd = 1e9;
    each(p, r, (i, d) => {
      if (d < bd && ok2(i)) {
        bd = d;
        best = i;
      }
    });
    return best;
  };
  return { each, near, nearXYZ };
}

export function detailLayout(H, V, RP, n0) {
  if (!DETAIL.on) return RP;
  const n = H.count,
    P = H.pos,
    S = 40,
    R = rng(DETAIL.seed),
    K = DETAIL.bake;
  const M = RP.M || measure(H, n0);
  const pos = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]],
    nrm = (i) => [V[i * S + 4], V[i * S + 5], V[i * S + 6]];
  const cls = (i) => (i < n0 ? M.cls[i] : 5);
  const outer = (i) => H.ch[i * 13 + 2] < 0.2;
  const GV = grid(P, n, 0.4, outer);
  const prof = (z) => {
    const f = clamp((z + 11) / 0.2, 0, 138.99),
      k = f | 0,
      u = f - k,
      at = (A) => A[k] + (A[k + 1] - A[k]) * u;
    const lo = at(M.pr.lo),
      hi = at(M.pr.hi);
    return { c: 0.5 * (lo + hi), hh: Math.max(0.1, 0.5 * (hi - lo)), wd: Math.max(0.1, at(M.pr.wd)) };
  };
  const hit = (o, d, max = 4, ok) => {
    d = norm(d);
    let best = -1,
      bt = -1e9;
    for (let t = 0; t <= max; t += 0.2)
      GV.each(mad(o, d, t), 0.3, (i) => {
        if (ok && !ok(i)) return;
        const q = sub(pos(i), o),
          s = dot(q, d);
        if (s < 0 || s > max || s <= bt) return;
        if (dot(q, q) - s * s < 0.014) {
          bt = s;
          best = i;
        }
      });
    return best;
  };
  const trunk = (i) => cls(i) <= 2;
  const onTrunk = (z, deg, s = 1) => {
    const a = (deg * Math.PI) / 180,
      pr = prof(z);
    return hit([0, pr.c, z], [Math.sin(a) * s * pr.wd, Math.cos(a) * pr.hh, 0], 4, trunk);
  };
  const side = (z, y, s = 1) => hit([0, y, z], [s, 0, 0], 4, trunk);
  const onLimb = (bone, t, d, max = 1.6) => {
    const b = BONES[BI[bone]];
    return hit(add(b.head, mul(sub(b.tail, b.head), t)), d, max, (i) => cls(i) >= 3);
  };
  const segs = [],
    zones = [];
  const snap = (p, nn, r = 0.25) => {
    let acc = [0, 0, 0],
      na = [0, 0, 0],
      w = 0,
      bi = -1,
      bd = 1e9;
    GV.each(p, r, (i, d) => {
      const q = nrm(i);
      if (nn && dot(q, nn) < 0.2) return;
      const k = 1 - d / r + 0.05;
      acc = mad(acc, pos(i), k);
      na = mad(na, q, k);
      w += k;
      if (d < bd) {
        bd = d;
        bi = i;
      }
    });
    if (bi < 0) return null;
    const N = norm(na),
      c = mul(acc, 1 / w);
    return { p: mad(p, N, -dot(sub(p, c), N)), n: N, i: bi };
  };
  const walk = (s0, dir, L, bend, step = 0.12, wig = 0, ws = 0) => {
    const out = [s0];
    let s = s0,
      d = norm(mad(dir, s.n, -dot(dir, s.n)));
    const cnt = Math.max(2, Math.round(L / step));
    for (let k = 0; k < cnt; k++) {
      const side = cross(s.n, d),
        a = (bend + wig * (n3(((k * L) / cnt) * 2.2, ws, 3.3) - 0.5) * 2) * (L / cnt);
      d = norm(add(mul(d, Math.cos(a)), mul(side, Math.sin(a))));
      const q = snap(mad(s.p, d, L / cnt), s.n);
      if (!q) break;
      if (len(sub(q.p, s.p)) < (0.3 * L) / cnt) break;
      d = norm(mad(d, q.n, -dot(d, q.n)));
      s = q;
      out.push(q);
    }
    return out;
  };
  const emit = (pts, w, kind, str, seed, prof_ = (t) => Math.pow(Math.sin(Math.PI * t), 0.6)) => {
    if (pts.length < 2) return;
    const acc = [0];
    for (let k = 1; k < pts.length; k++) acc.push(acc[k - 1] + len(sub(pts[k].p, pts[k - 1].p)));
    const T = acc[acc.length - 1] || 1;
    for (let k = 0; k + 1 < pts.length; k++) {
      const t0 = acc[k] / T,
        t1 = acc[k + 1] / T;
      segs.push({
        a: pts[k].p,
        b: pts[k + 1].p,
        w0: w * prof_(t0),
        w1: w * prof_(t1),
        n: norm(add(pts[k].n, pts[k + 1].n)),
        kind,
        t0,
        t1,
        seed,
        str,
        T,
      });
    }
  };
  const stroke = (i, dir, L, w, kind = SCAR, o = {}) => {
    if (i < 0) return null;
    const s0 = { p: pos(i), n: nrm(i), i },
      bend = o.bend ?? (R() - 0.5) * 0.9,
      wig = o.wig ?? (kind === SCAR ? 1.6 : 0.5),
      ws = R() * 100;
    const f = walk(s0, dir, L * 0.5, bend, o.step, wig, ws),
      b = walk(s0, mul(dir, -1), L * 0.5, -bend, o.step, wig, ws + 50);
    const pts = b.slice(1).reverse().concat(f);
    const skew = o.skew ?? 0.7;
    emit(
      pts,
      w,
      kind,
      o.str ?? 1,
      R(),
      (t) =>
        Math.pow(Math.sin(Math.PI * Math.pow(t, skew)), 0.8) *
        (kind === SCAR ? 0.7 + 0.6 * n3(t * L * 2.5, ws, 8.1) : 1),
    );
    if (kind === SCAR) for (let k = 0; k < pts.length; k += 2) zones.push([pts[k].p, w * 3 + 0.1, 0.6]);
    return pts;
  };
  const offset = (i, dir, dist) => {
    const s0 = { p: pos(i), n: nrm(i), i };
    const side = norm(cross(s0.n, dir));
    const w = walk(s0, mul(side, Math.sign(dist) || 1), Math.abs(dist) + 1e-3, 0, 0.1);
    return w[w.length - 1].i;
  };
  const rake = (i, dir, L, w, cnt, gap, o = {}) => {
    if (i < 0) return;
    const bend = o.bend ?? (R() - 0.5) * 0.6,
      sd = norm(cross(nrm(i), dir));
    let off = (-(cnt - 1) / 2) * gap;
    for (let k = 0; k < cnt; k++) {
      const c = k - (cnt - 1) / 2,
        mid = 1 - Math.abs(c + 0.3) / (cnt * 0.7);
      let j = offset(i, dir, off);
      off += gap * (0.7 + 0.7 * R());
      const sh = walk({ p: pos(j), n: nrm(j), i: j }, mul(dir, R() < 0.5 ? -1 : 1), 0.05 + 0.4 * R() * L, 0);
      j = sh[sh.length - 1].i;
      const d = norm(mad(dir, sd, (R() - 0.5) * 0.3));
      stroke(j, d, L * (0.45 + 0.6 * mid) * (0.8 + 0.4 * R()), w * (0.55 + 0.6 * mid) * (0.8 + 0.4 * R()), SCAR, {
        bend: bend * (0.6 + 0.8 * R()),
        wig: o.wig ?? 1.2,
        str: (o.str ?? 1) * (0.65 + 0.35 * R()),
        skew: 0.55 + 0.3 * R(),
      });
    }
  };
  const bite = (i, dir, r, cnt, w) => {
    if (i < 0) return;
    const s0 = { p: pos(i), n: nrm(i), i },
      d = norm(mad(dir, s0.n, -dot(dir, s0.n))),
      side = cross(s0.n, d);
    for (let k = 0; k < cnt; k++) {
      if (R() < 0.2) continue;
      const a = (k / (cnt - 1) - 0.5) * 2.2,
        q = snap(add(s0.p, add(mul(d, Math.cos(a) * r - r * 0.6), mul(side, Math.sin(a) * r))), s0.n, 0.4);
      if (!q) continue;
      const ww = w * (0.6 + 0.8 * R());
      stroke(q.i, d, ww * (2.5 + 2 * R()), ww, BITE, { step: 0.05, skew: 0.8 });
    }
    zones.push([s0.p, r * 1.6, 0.9]);
  };
  const scuffs = (i, dir, L, cnt, spread, str = 1) => {
    if (i < 0) return;
    const s0 = { p: pos(i), n: nrm(i), i };
    for (let k = 0; k < cnt; k++) {
      const j = offset(i, dir, (R() - 0.5) * spread),
        a = (R() - 0.5) * 0.35,
        side = norm(cross(s0.n, dir));
      const d = norm(add(dir, mul(side, a)));
      const sh = walk({ p: pos(j), n: nrm(j), i: j }, mul(d, R() < 0.5 ? -1 : 1), R() * L * 0.5 + 0.02, 0);
      stroke(sh[sh.length - 1].i, d, L * (0.3 + 0.9 * R() * R() + 0.1), 0.016 + 0.02 * R(), SCRATCH, {
        str: str * (0.5 + 0.5 * R()),
        bend: (R() - 0.5) * 0.8,
        skew: 0.8 + 0.4 * R(),
        step: 0.15,
      });
    }
    zones.push([s0.p, L * 0.7, 0.7]);
  };
  if (DETAIL.scars > 0) {
    const sk = DETAIL.scars;
    rake(side(-4.5, 0.75), [0, -0.55, 0.85], 1.9, 0.07 * sk, 2, 0.45, { bend: 0.5 });
    stroke(
      hit([0, 1.0, -9.25], [1, 0.35, 0], 2, (i) => cls(i) === 1),
      [0.3, -0.8, 0.55],
      0.7,
      0.04 * sk,
      SCAR,
      { bend: 0.4, step: 0.06, wig: 1.0 },
    );
    stroke(onLimb('forearmR', 0.25, [0.7, 0.7, 0.0]), [0.3, -0.6, -0.75], 1.4, 0.075 * sk, SCAR, { bend: 0.5 });
    stroke(onLimb('humerusR', 0.55, [0.5, 0.85, -0.2]), [0.45, 0, -0.9], 1.5, 0.065 * sk, SCAR, {
      bend: -0.5,
      wig: 1.0,
    });
    stroke(side(7.0, 0.1), [0, -0.5, 0.85], 1.7, 0.075 * sk, SCAR, { bend: -0.9, wig: 2.0 });
    bite(side(10.4, 0.0), [0, 0.3, 1], 0.4, 6, 0.05 * sk);
    stroke(onLimb('thighR', 0.6, [1, 0, -0.2]), [0, -0.8, 0.6], 1.0, 0.06 * sk, SCAR);
    rake(side(-4.2, 0.8, -1), [0, -0.6, 0.8], 1.7, 0.07 * sk, 2, 0.42, { bend: -0.5 });
    stroke(onTrunk(0.5, 25, -1), [1, 0, 0.6], 1.6, 0.07 * sk, SCAR);
    stroke(side(5.5, 0.1, -1), [0, -0.5, 0.85], 1.5, 0.07 * sk, SCAR, { bend: 0.8 });
    stroke(onLimb('forearmL', 0.3, [0.4, -0.6, -0.7]), [-0.5, 0.3, 0.8], 1.0, 0.06 * sk, SCAR);
    for (let k = 0; k < 6; k++) {
      const s = k % 2 ? -1 : 1,
        z = -6.5 + R() * 18,
        i = onTrunk(z, 50 + R() * 70, s);
      stroke(i, [0, R() - 0.7, 1], 0.35 + 0.4 * R(), (0.03 + 0.015 * R()) * sk, SCAR, {
        str: 0.7 + 0.3 * R(),
        step: 0.08,
      });
    }
  }
  if (DETAIL.scratches > 0) {
    const q = DETAIL.scratches;
    for (const s of [1, -1]) {
      const X = s > 0 ? 'R' : 'L';
      scuffs(onTrunk(-3.4, 95, s), [0, -0.3, 1], 0.9, 7, 0.6, q);
      scuffs(onTrunk(-5.6, 100, s), [0, -0.4, 1], 0.7, 5, 0.4, q);
      scuffs(onTrunk(5.2, 110, s), [0, -0.15, 1], 1.3, 8, 0.5, q);
      scuffs(onTrunk(11.5, 115, s), [0, -0.1, 1], 1.0, 6, 0.35, q);
      scuffs(onTrunk(-0.5, 150, s), [0, 0, 1], 1.4, 8, 0.7, q);
      scuffs(onTrunk(0.8, 30, s), [0.3 * s, 0, 1], 1.2, 6, 0.6, q);
      scuffs(onLimb('humerus' + X, 0.95, [0.5 * s, 0.6, 0.3]), [0.8 * s, 0, -0.6], 0.8, 7, 0.4, q);
      scuffs(onLimb('forearm' + X, 0.5, [0.6 * s, 0.8, 0.3]), [0.5 * s, -0.4, -0.8], 0.7, 7, 0.4, q);
      scuffs(onLimb('forearm' + X, 0.6, [0.3 * s, -0.6, -0.7]), [0.8 * s, 0, -0.6], 0.8, 5, 0.35, q);
      scuffs(onLimb('thigh' + X, 0.9, [0.6 * s, 0, -0.8]), [0, -1, 0.4], 0.7, 6, 0.4, q);
      scuffs(
        hit([0, 1.05, -9.6], [s, 0.5, 0], 2, (i) => cls(i) === 1),
        [0, -0.1, 1],
        0.5,
        5,
        0.2,
        q,
      );
    }
  }
  const F = new Float32Array(n * 8);
  for (const [p, r, d] of zones)
    GV.each(p, r, (i, dist) => {
      const v = d * (1 - ss(r * 0.3, r, dist));
      if (v > F[i * 8 + 1]) F[i * 8 + 1] = v;
    });
  const wrist = BONES[BI.wristR].head,
    elbow = BONES[BI.forearmR].head,
    knee = BONES[BI.shinR].head;
  for (let i = 0; i < n; i++) {
    const f = i * S,
      o = i * 8,
      x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2],
      ax = Math.abs(x),
      ny = V[f + 5];
    const limb = i < n0 ? M.limb[i] : 1,
      isArm = i < n0 ? M.arm[i] : 1,
      arm = limb * isArm,
      leg = limb * (1 - isArm),
      tr = 1 - limb;
    const head = V[f + 21],
      jaw = V[f + 39],
      pr = prof(z),
      v = clamp((y - pr.c) / pr.hh, -1, 1),
      th = Math.acos(v) / Math.PI;
    const ao = H.ch[i * 13],
      curv = H.ch[i * 13 + 1],
      mac = V[f + 31];
    const b1 = fbm(x * 0.45 + 11, y * 0.45, z * 0.4),
      b2 = fbm(x * 0.8, y * 0.8 + 31, z * 0.8),
      b3 = fbm(x * 1.7 + 50, y * 1.7, z * 1.7);
    const neck = ss(-8.0, -6.8, z) * ss(-2.2, -3.8, z);
    let warm =
      tr *
      (neck * (0.15 + 0.6 * G(th, 0.55, 0.3)) +
        0.45 * G(z, -1.5, 1.5) * G(th, 0.62, 0.2) +
        0.3 * G(z, 6, 3) * G(th, 0.65, 0.15) -
        0.55 * ss(0.35, 0.1, th) * (1 - 0.6 * neck) -
        0.3 * ss(8, 14, z));
    warm = lerp(warm, -0.6 + 1.0 * ss(0.1, 0.8, jaw) * ss(0.75, 0.2, y) + 0.5 * G(z, -7.9, 0.4) * G(y, 0.6, 0.3), head);
    warm +=
      arm * (0.0 + 0.6 * G(ax, 3.0, 0.9) - 0.3 * ss(4.5, 7, ax)) +
      leg * (-0.2 - 0.4 * ss(-1.5, -3.5, y) + 0.4 * G(y, -0.8, 0.6));
    warm = clamp(warm + 0.55 * b1 + 0.25 * b2, -1, 1);
    const dE = Math.hypot(ax - elbow[0], y - elbow[1], z - elbow[2]),
      dW = Math.hypot(ax - wrist[0], y - wrist[1], z - wrist[2]),
      dK = Math.hypot(ax - knee[0], y - knee[1], z - knee[2]);
    const expo = clamp(
      0.25 +
        0.6 * Math.max(mac, 0) +
        0.5 * Math.max(curv, 0) +
        0.6 * G(dE, 0, 0.9) +
        0.5 * G(dK, 0, 0.7) +
        0.4 * G(dW, 0.6, 0.6) +
        0.3 * ss(6, 12, z) +
        0.4 * V[f + 16],
    );
    const dmg =
      clamp(Math.max(F[o + 1], expo * ss(-0.1, 0.5, b2) * 0.9 + 0.12 * ss(0.1, 0.5, b3)) * DETAIL.damage) *
      (1 - 0.6 * ss(0.5, 1, V[f + 22]));
    const up = Math.max(ny, 0),
      hollow = clamp((0.95 - ao) * 3 + Math.max(-mac, 0) * 0.8 + Math.max(-V[f + 35], 0));
    let ash =
      (0.15 + 0.85 * ss(0.2, 0.85, up)) * ss(-0.1, 0.45, b1 * 0.7 + b2 + 0.4 * b3) * 0.7 +
      0.5 * hollow * ss(-0.2, 0.4, b2);
    ash += 0.35 * tr * G(th, 0.4, 0.2) * ss(0.05, 0.5, b2 + 0.3 * b3);
    ash *= (1 - 0.6 * ss(0.2, 0.7, mac)) * (1 - 0.5 * head) * ss(0.85, 0.6, th * tr);
    const hgt = y - SOLE_Y;
    let mud = leg * (1 - ss(0.7, 2.6, hgt + 1.0 * b2 + 0.5 * b3));
    const along = (ax - elbow[0]) / (wrist[0] - elbow[0]);
    mud = Math.max(
      mud,
      arm * (1 - ss(0.6, 2.5, dW + 1.2 * b2 + 0.6 * b3 - 0.4 * ss(0.2, -0.6, ny))) * ss(0.25, 0.55, along),
    );
    mud = Math.max(
      mud,
      tr * ss(3, 7, z) * ss(0.62, 0.9, th + 0.4 * b2 + 0.2 * b3) * ss(-0.3, 0.3, b1 + 0.1) * 0.8,
      tr * ss(0.75, 0.95, th + 0.2 * b2) * ss(-3.5, -1.5, z) * 0.5,
    );
    let gloss =
      0.9 * b1 +
      0.6 * b2 +
      0.5 * mac +
      0.5 * V[f + 18] -
      0.5 * hollow +
      0.3 * G(ax, 3.2, 1.2) * arm +
      0.2 * neck * tr -
      0.3 * leg -
      1.0 * tr * ss(0.55, 0.8, th);
    gloss = clamp(gloss, -1, 1);
    const energy = clamp(0.55 + 0.9 * fbm(x * 0.6 + 90, y * 0.6, z * 0.55) + 0.3 * V[f + 18] - 0.25 * V[f + 19]);
    F[o] = warm;
    F[o + 1] = dmg;
    F[o + 2] = clamp(ash);
    F[o + 3] = clamp(mud);
    F[o + 4] = gloss;
    F[o + 5] = energy;
    F[o + 6] = arm;
    F[o + 7] = leg;
    if (arm > 0.01) {
      const wq = fbm(x * 0.9 + 3, y * 0.9, z * 0.9),
        bl = fbm(x * 1.6 + wq + 600, y * 1.1 + wq, z * 1.1);
      V[f + 10] = lerp(V[f + 10], Math.max(V[f + 10], clamp(0.5 + 1.6 * (bl - 0.12))), arm * clamp(K));
    }
    if (tr > 0.01 && head < 0.9) {
      const old = V[f + 10],
        tail = ss(1.5, 5, z);
      const wq = fbm(x * 0.7 + 3, y * 0.7, z * 0.6) * 1.2;
      const bl = fbm(x * 0.9 + wq + 200, y * 1.1 + wq, z * 0.75 - wq);
      const bl2 = (n3(x * 2.6 + 77, y * 2.6, z * 2.2) - 0.62) * 3;
      const reach = ss(0.9 + 0.15 * tail, 0.45 + 0.15 * tail, th + 0.2 * b1);
      let nb =
        Math.max((bl - 0.0 + 0.1 * tail + 0.25 * (1 - th)) * 5, bl2 * ss(0.2, 0.4, th)) * reach - (1 - reach) * 1.5;
      nb = Math.max(nb, (0.1 + 0.08 * b2 - th) * 8);
      const keep = lerp(0.6, 0.45, Math.max(tail, neck)) * ss(-0.5, 0.2, b1);
      const nv = lerp(clamp(0.5 + 0.3 * nb), old, keep);
      V[f + 10] = lerp(old, nv, tr * (1 - head) * clamp(K));
    }
  }
  let D = RP.D,
    ns = RP.ns;
  const nearV = new Int32Array(ns);
  const GA = grid(P, n, 0.3);
  for (let s = 0; s < ns; s++) {
    const q = s * 20,
      dx = D[q],
      dy = D[q + 1],
      dz = D[q + 2];
    let i = GA.nearXYZ(dx, dy, dz, 0.1);
    if (i < 0) i = GA.nearXYZ(dx, dy, dz, 0.5);
    nearV[s] = i;
  }
  const dead = new Uint8Array(ns),
    big = [],
    zoneOf = new Uint8Array(ns);
  if (DETAIL.plates > 0) {
    const SP = new Float32Array(ns * 3);
    for (let s = 0; s < ns; s++) SP.set(D.subarray(s * 20, s * 20 + 3), s * 3);
    const GS = grid(SP, ns, 0.25, (s) => D[s * 20 + 12] < 2.5);
    const order = [];
    for (let s = 0; s < ns; s++) {
      if (!(D[s * 20 + 12] < 2.5) || nearV[s] < 0) continue;
      const x = D[s * 20],
        y = D[s * 20 + 1],
        z = D[s * 20 + 2];
      let key = R();
      if (z > 2.6 && F[nearV[s] * 8 + 6] + F[nearV[s] * 8 + 7] < 0.5) {
        const pr = prof(z),
          g = clamp(Math.min(pr.wd, pr.hh) / 1.0, 0.5, 1.25),
          pitch = 0.16 * g;
        const u = (z + 0.012 * (z - 3) * (z - 3)) / 0.15 + 0.3 * n3(z * 0.7, 1, 2),
          row = Math.floor(u);
        const arc = Math.acos(clamp((y - pr.c) / pr.hh, -1, 1)) * 0.5 * (pr.hh + pr.wd),
          v = arc / (pitch * 1.35) + 0.5 * (row & 1);
        key = Math.hypot(u - row - 0.5, v - Math.floor(v) - 0.5) + 0.15 * key - 1;
      }
      order.push([s, key]);
    }
    order.sort((a, b) => a[1] - b[1]);
    const taken = new Map(),
      tk = (a, b, c) => (a + 256) * 262144 + (b + 256) * 512 + (c + 256),
      TC = 0.5;
    const free = (p, r) => {
      const a = Math.floor(p[0] / TC),
        b = Math.floor(p[1] / TC),
        c = Math.floor(p[2] / TC);
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (let k = -1; k <= 1; k++) {
            const L = taken.get(tk(a + i, b + j, c + k));
            if (L) for (const o of L) if (Math.hypot(o[0] - p[0], o[1] - p[1], o[2] - p[2]) < o[3] + r) return false;
          }
      return true;
    };
    const zone = (s, i) => {
      const q = s * 20,
        f = i * S,
        o = i * 8,
        x = D[q],
        y = D[q + 1],
        z = D[q + 2],
        ax = Math.abs(x),
        c = cls(i);
      if (V[f + 21] > 0.1 || V[f + 7] > 0.05 || V[f + 37] > 0.2 || c === 5 || c === 8) return null;
      const pr = prof(z),
        th = Math.acos(clamp((y - pr.c) / pr.hh, -1, 1)) / Math.PI,
        arm = F[o + 6],
        leg = F[o + 7];
      const nz_ = fbm(x * 0.8 + 400, y * 0.8, z * 0.7),
        flex = V[f + 22],
        out = D[q + 8] * Math.sign(x);
      if (arm > 0.5) {
        const w = ss(2.0, 3.0, ax) * ss(7.0, 5.6, ax) * ss(-0.7, 0.3, D[q + 9] + 0.5 * out) * (0.85 + 0.5 * nz_);
        return [3, w, lerp(0.12, 0.07, ss(2.5, 6.5, ax)), c === 4 ? 0.9 : 1.25, 0.75, 0.6, 0.18];
      }
      if (leg > 0.5) {
        const w = ss(-0.3, 0.5, out) * ss(-3.6, -2.8, y) * (0.8 + 0.5 * nz_) * (1 - 0.6 * flex);
        return [4, w, lerp(0.11, 0.07, ss(-0.5, -3, y)), 1.3, 0.8, 0.7, 0.18];
      }
      const g = clamp(Math.min(pr.wd, pr.hh) / 1.0, 0.5, 1.25);
      if (z > 2.6) {
        const w = ss(2.6, 3.8, z + nz_) * ss(0.95, 0.75, th + 0.1 * nz_) * ss(14.5, 12.5, z);
        return [1, w, 0.12 * g * lerp(1.1, 0.75, ss(0.3, 0.85, th)), 0.7, 5, lerp(1.1, 0.2, ss(0.25, 0.6, th)), 0.2];
      }
      if (z < -3.2) {
        const w = ss(-7.6, -6.6, z) * ss(0.65, 0.35, th + 0.12 * nz_) * (0.9 + 0.4 * nz_);
        return [2, w, 0.085 * g, 1.5, 1, 1.0, 0.22];
      }
      const w = (0.85 + 0.5 * nz_) * (1 - 0.7 * flex) * ss(0.8, 0.55, th + 0.1 * nz_);
      return th < 0.45 ? [5, w, 0.11 * g, 1.3, 1, 0.9, 0.2] : [6, w, 0.09 * g, 1.0, 0.8, 0.2, 0.15];
    };
    for (const [s] of order) {
      if (dead[s]) continue;
      const q = s * 20,
        Z = zone(s, nearV[s]);
      if (!Z) continue;
      const [id, w0, r1, asp, shape, keel, hk] = Z,
        w = w0 * DETAIL.plates;
      if (w < 0.3) continue;
      const p = [D[q], D[q + 1], D[q + 2]],
        r0 = 0.5 * (D[q + 3] + D[q + 7]);
      const rad = Math.max(
        r0 * 1.3,
        r1 *
          (id === 1 ? 0.8 : id === 2 ? 0.85 : 0.72) *
          lerp(0.5, 1.0, ss(0.3, 0.85, w)) *
          (id === 1 ? 0.93 + 0.14 * R() : 0.88 + 0.24 * R()),
      );
      const sp_ = rad * (id === 1 ? 0.85 : 0.92);
      if (!free(p, sp_)) continue;
      const k = tk(Math.floor(p[0] / TC), Math.floor(p[1] / TC), Math.floor(p[2] / TC));
      let L = taken.get(k);
      if (!L) taken.set(k, (L = []));
      L.push([p[0], p[1], p[2], sp_]);
      const N = [D[q + 8], D[q + 9], D[q + 10]];
      GS.each(p, rad * 1.5, (t) => {
        if (t !== s && !zoneOf[t] && dot(N, [D[t * 20 + 8], D[t * 20 + 9], D[t * 20 + 10]]) > 0.2) dead[t] = 1;
      });
      const sa = Math.sqrt(asp);
      D[q + 3] = rad * sa * 1.05;
      D[q + 7] = (rad / sa) * 1.05;
      D[q + 11] = Math.min(0.025, rad * hk * 0.75 * (0.8 + 0.4 * R()));
      D[q + 12] = shape;
      D[q + 19] = keel * (0.7 + 0.6 * R());
      D[q + 15] = 0.46 + 0.14 * R();
      zoneOf[s] = id;
      big.push(s);
    }
  }
  const keepIdx = [];
  for (let s = 0; s < ns; s++) if (!dead[s]) keepIdx.push(s);
  const D2 = new Float32Array(keepIdx.length * 20),
    SF = new Float32Array(keepIdx.length * 4);
  keepIdx.forEach((s, j) => {
    D2.set(D.subarray(s * 20, s * 20 + 20), j * 20);
    const q = j * 20,
      i = nearV[s];
    if (i < 0) return;
    const f = i * S,
      o = i * 8,
      x = D2[q],
      y = D2[q + 1],
      z = D2[q + 2];
    D2[q + 16] = V[f + 10];
    const r1 = R(),
      r2 = R(),
      r3 = R(),
      sh = D2[q + 12],
      rad = 0.5 * (D2[q + 3] + D2[q + 7]);
    if (sh === 3 && rad < 0.01) return;
    if (sh === 3 && z > 3 && r1 < 0.6) {
      D2[q + 11] = 0;
      D2[q + 3] = D2[q + 7] = 0.001;
      return;
    }
    const cl = n3(x * 4 + 13, y * 4, z * 4),
      dmg = F[o + 1];
    let kind = 0;
    const large = rad > 0.07;
    const pr = large ? 0.03 + 0.45 * dmg : dmg * ss(0.5, 0.75, cl) * 0.9 + 0.01 * dmg;
    if (r1 < pr) kind = large ? (r2 < 0.5 ? 1 : r2 < 0.9 ? 2 : 3) : r2 < 0.45 ? 3 : r2 < 0.8 ? 1 : 2;
    const neck = ss(-8, -6.8, z) * ss(-2, -3.8, z) * (1 - F[o + 6] - F[o + 7]);
    const knot = n3(x * 5 + 300, y * 5, z * 5),
      dens = (0.05 + 0.3 * neck + 0.1 * clamp(F[o])) * ss(0.35, 0.7, n3(x * 1.3, y * 1.3 + 60, z * 1.3));
    let sp = 0;
    if (r3 < dens) sp = R() < 0.6 ? 1 : -1;
    if (knot > 0.8 - 0.08 * neck && R() < 0.8) sp = n3(x * 0.8, y * 0.8, z * 0.8 + 99) > 0.5 ? 1 : -1;
    SF[j * 4] = kind;
    SF[j * 4 + 1] = sp * (0.6 + 0.4 * R());
    SF[j * 4 + 2] = (R() - 0.5) * 2;
    SF[j * 4 + 3] = zoneOf[s];
    if (sh < 1.5) D2[q + 11] *= lerp(0.6, 1.35, F[o + 5]) * (0.8 + 0.4 * R());
  });
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n * 3; i++) {
    const k = i % 3;
    lo[k] = Math.min(lo[k], P[i]);
    hi[k] = Math.max(hi[k], P[i]);
  }
  for (let k = 0; k < 3; k++) lo[k] -= 0.2;
  const dim = [0, 1, 2].map((k) => Math.ceil((hi[k] + 0.2 - lo[k]) / MCELL)),
    nc = dim[0] * dim[1] * dim[2];
  const lists = new Map(),
    SD = new Float32Array(Math.max(1, segs.length) * 20);
  segs.forEach((g, id) => {
    const reach =
      g.kind === SCAR
        ? Math.max(g.w0, g.w1) * 4 + 0.08
        : g.kind === PATCH
          ? Math.max(g.w0, g.w1) * 1.6 + 0.1
          : g.kind === BITE
            ? Math.max(g.w0, g.w1) * 3.5 + 0.06
            : Math.max(g.w0, g.w1) * 2 + 0.05;
    const depth = g.kind === PATCH ? 0.6 : 0.3;
    SD.set([...g.a, g.w0, ...g.b, g.w1, ...g.n, g.kind, g.t0, g.t1, g.seed, g.str, g.T, reach, depth, 0], id * 20);
    const r = Math.max(reach, depth) + 0.02,
      a = [0, 1, 2].map((k) => clamp(Math.floor((Math.min(g.a[k], g.b[k]) - r - lo[k]) / MCELL), 0, dim[k] - 1)),
      b = [0, 1, 2].map((k) => clamp(Math.floor((Math.max(g.a[k], g.b[k]) + r - lo[k]) / MCELL), 0, dim[k] - 1));
    for (let z = a[2]; z <= b[2]; z++)
      for (let y = a[1]; y <= b[1]; y++)
        for (let x = a[0]; x <= b[0]; x++) {
          const c = x + (y + z * dim[1]) * dim[0];
          let L = lists.get(c);
          if (!L) lists.set(c, (L = []));
          L.push(id);
        }
  });
  let tot = 0;
  for (const L of lists.values()) tot += L.length;
  const cells = new Uint32Array(nc + 1 + tot + 1);
  let at = 0;
  for (let c = 0; c < nc; c++) {
    cells[c] = at;
    const L = lists.get(c);
    if (L) for (const id of L) cells[nc + 1 + at++] = id;
  }
  cells[nc] = at;
  return {
    ...RP,
    D: D2,
    ns: keepIdx.length,
    detail: { F, SF, SD, cells, lo, dim, stats: { segs: segs.length, big: big.length, removed: ns - keepIdx.length } },
  };
}
