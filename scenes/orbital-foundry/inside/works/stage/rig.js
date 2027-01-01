import { L } from './layout.js';
const D = Math.PI / 180;
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => mul(a, 1 / (len(a) || 1));
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const ss = (a, b, x) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
export const rot = (v, ax, a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return add(add(mul(v, c), cross(ax, v), s), ax, dot(ax, v) * (1 - c));
};
export const perp = (v, ax) => norm(add(v, ax, -dot(v, ax)));
/*                                                                     */
export const dirAE = (az, el) => [
  Math.sin(az * D) * Math.cos(el * D),
  Math.sin(el * D),
  Math.cos(az * D) * Math.cos(el * D),
];
/*                                                    */
export function inside(p, o = {}) {
  if (o.free) return p;
  const R = o.r ?? (L.bay.stowage ?? 3.4) - 0.25,
    y0 = L.bay.y0 + (o.lo ?? 0.6),
    y1 = L.bay.y1 - (o.hi ?? 0.5);
  let [x, y, z] = p;
  const r = Math.hypot(x, z);
  if (
    o.door &&
    r > R &&
    Math.abs(Math.atan2(x, z) / D - (L.door.az || 0)) < L.door.half - 8 &&
    y > L.door.y0 + 0.4 &&
    y < L.door.y1 - 0.4
  ) {
    if (r > o.door) {
      x *= o.door / r;
      z *= o.door / r;
    }
    return [x, y, z];
  }
  if (r > R) {
    x *= R / r;
    z *= R / r;
  }
  return [x, Math.min(y1, Math.max(y0, y)), z];
}
/*                                                 */
export const rolled = (pos, tgt, up, deg) =>
  deg ? rot(perp(up, norm(sub(tgt, pos))), norm(sub(tgt, pos)), deg * D) : up;
/*                                                                           */
export function keys(dur, f, n = 10) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n,
      k = f(u * dur, u);
    out.push({
      u,
      position: k.position,
      target: k.target,
      up: rolled(k.position, k.target, k.up || [0, 1, 0], k.roll || 0),
      fov: k.fov,
    });
  }
  return { keys: out };
}
/*                                                                      */
export function centre(T, w, t, smooth = 0.8) {
  let c = [0, 0, 0],
    s = 0;
  for (const k in w) {
    const p = T.path(k, t, smooth);
    if (p && w[k] > 0) {
      c = add(c, p, w[k]);
      s += w[k];
    }
  }
  return s ? mul(c, 1 / s) : null;
}
/*                                                          */
export function cover(T, who = ['a', 'b', 'sat'], pad = 0.5, lo = 2, hi = 5.5) {
  const b = T.box(who);
  if (!b) return null;
  return { center: mix(b.min, b.max, 0.5), half: Math.min(hi, Math.max(lo, len(sub(b.max, b.min)) / 2 + pad)) };
}
/*                                                                                      */
export const fovFor = (h, d, fill = 0.6) => (2 * Math.atan(h / fill / 2 / d)) / D;
/*                                                                                                            */
export const DIP = Math.acos(6371 / (6371 + 420)) / D;
/* 
                                                                       
                                                                                                                      
                                                                                                                    
 */
export function overEarth(
  C,
  { bearing = 180, horizon = -0.3, dist = 40, fov = 50, target = [0, -3, 0], roll = 0, shift = [0, 0] },
) {
  const Z = mul(norm(C), -1),
    ax = perp([0, 1, 0], Z),
    h = rot(ax, Z, bearing * D);
  const e = (DIP + Math.atan(horizon * Math.tan((fov * D) / 2)) / D) * D;
  const f = norm(add(mul(h, Math.cos(e)), Z, -Math.sin(e)));
  let up = perp(Z, f);
  if (roll) up = rot(up, f, roll * D);
  const r = cross(f, up),
    pos = add(target, f, -dist);
  const tgt = add(add(target, r, shift[0]), up, shift[1]);
  return { position: add(tgt, f, -dist), target: tgt, up, fov };
}
/*                                */
export const outline = (B, pad = 0.15) =>
  !B
    ? []
    : [
        add(B.head, B.up, pad),
        add(B.feet, B.up, -pad),
        B.pos,
        B.chest,
        ...B.hands,
        ...(B.legs || []).map((l) => add(l, norm(sub(l, B.pos)), pad)),
      ];
/* 
                                                                                                                 
                                                   
 */
export function fit(eye, pts, up, { fill = 0.8, bias = [0, 0], aspect = 16 / 9 } = {}) {
  let c = [0, 0, 0];
  for (const p of pts) c = add(c, p, 1 / pts.length);
  let f = norm(sub(c, eye)),
    ext = [0.3, 0.3];
  for (let it = 0; it < 6; it++) {
    const r = norm(cross(f, up)),
      u = cross(r, f);
    let x0 = 9,
      x1 = -9,
      y0 = 9,
      y1 = -9;
    for (const p of pts) {
      const v = sub(p, eye),
        z = Math.max(0.3, dot(v, f)),
        x = dot(v, r) / z,
        y = dot(v, u) / z;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    const h = Math.max((y1 - y0) / 2, (x1 - x0) / 2 / aspect) / fill;
    ext = [h, h];
    const cx = (x0 + x1) / 2 - bias[0] * h * aspect,
      cy = (y0 + y1) / 2 - bias[1] * h;
    f = norm(add(add(f, r, cx), u, cy));
  }
  return { dir: f, fov: (2 * Math.atan(ext[1])) / D };
}
const segDist = (p, a, b) => {
  const d = sub(b, a),
    t = Math.min(1, Math.max(0, dot(sub(p, a), d) / (dot(d, d) || 1)));
  return len(sub(p, add(a, d, t)));
};
/*                                                                                                               */
export function hidden(T, eye, who = 'b', t0 = 0, t1 = T.dur) {
  const other = who === 'a' ? 'b' : 'a';
  let h = 0,
    n = 0;
  for (const s of T.samples) {
    const B = s[who];
    if (!B || s.t < t0 || s.t > t1) continue;
    for (const [q, w] of [
      [B.head, 1.5],
      [B.chest, 1],
      [mix(B.head, B.chest, 0.5), 0.5],
    ]) {
      n += w;
      const dq = len(sub(q, eye));
      if (s.sat && len(sub(s.sat, eye)) < dq + 0.1 && segDist(s.sat, eye, q) < 0.42) {
        h += w;
        continue;
      }
      const O = s[other];
      if (O && [O.head, O.chest, O.pos].some((o) => len(sub(o, eye)) < dq - 0.2 && segDist(o, eye, q) < 0.25)) h += w;
    }
  }
  return n ? h / n : 0;
}
/*                                           */
export function facing(T, eye, who = 'b') {
  let f = 0,
    n = 0;
  for (const s of T.samples)
    if (s[who]) {
      f += dot(norm(sub(eye, s[who].head)), s[who].face);
      n++;
    }
  return n ? f / n : 0;
}

const cylT = (p, d, r) => {
  const a = d[0] * d[0] + d[2] * d[2];
  if (a < 1e-9) return 1e9;
  const b = 2 * (p[0] * d[0] + p[2] * d[2]),
    c = p[0] * p[0] + p[2] * p[2] - r * r,
    q = b * b - 4 * a * c;
  return q < 0 ? -1 : (-b + Math.sqrt(q)) / (2 * a);
};
const throughDoor = (q) =>
  Math.abs(((Math.atan2(q[0], q[2]) / D - (L.door.az || 0) + 540) % 360) - 180) < L.door.half - 2 &&
  q[1] > L.door.y0 + 0.2 &&
  q[1] < L.door.y1 - 0.2;
/*                                                             */
export const escapes = (p, d) => {
  const q = add(p, d, cylT(p, d, L.ship.r - 0.1));
  return throughDoor(q);
};
/*                                                               */
export function wallAt(p, d, r = (L.bay.stowage ?? 3.4) + 0.2) {
  let t = Math.max(0, cylT(p, d, r));
  if (d[1] > 1e-6) t = Math.min(t, (L.bay.y1 - 0.3 - p[1]) / d[1]);
  else if (d[1] < -1e-6) t = Math.min(t, (L.bay.y0 + 0.3 - p[1]) / d[1]);
  return add(p, d, Math.max(0, t));
}
/*                                                             */
export function beamOn(sun) {
  const d = mul(norm(sun), -1),
    out = [];
  for (let a = -0.85; a <= 0.86; a += 0.17)
    for (let y = 0.08; y < 1; y += 0.12) {
      const p = dirAE((L.door.az || 0) + a * L.door.half, 0).map((v, i) =>
        i === 1 ? L.door.y0 + (L.door.y1 - L.door.y0) * y : v * 4.2,
      );
      const q = wallAt(add(p, d, 1.0), d);
      if (len(sub(q, p)) > 2) out.push(q);
    }
  return out;
}
/*                                                      */
export function sunlit(T, sun, who = ['a'], t0 = 0, t1 = T.dur) {
  let a = 0,
    n = 0;
  T.samples.forEach((s, i) => {
    if (i % 2 || s.t < t0 || s.t > t1) return;
    for (const k of who)
      for (const p of k === 'sat' ? (s.sat ? [s.sat] : []) : s[k] ? [s[k].head, s[k].chest, s[k].pos] : []) {
        n++;
        if (escapes(p, sun)) a++;
      }
  });
  return n ? a / n : 0;
}
/*                                                                                                        */
export function seen(eye, f, up, fov, sun, n = 12) {
  const r = norm(cross(f, up)),
    u = cross(r, f),
    ty = Math.tan((fov * D) / 2),
    tx = (ty * 16) / 9;
  let lit = 0,
    sky = 0,
    N = 0;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n * 0.6; j++) {
      const d = norm(
        add(add(f, r, (((i + 0.5) / n) * 2 - 1) * tx), u, (((j + 0.5) / Math.ceil(n * 0.6)) * 2 - 1) * ty),
      );
      N++;
      if (escapes(eye, d)) {
        sky++;
        continue;
      }
      if (escapes(wallAt(eye, d), sun)) lit++;
    }
  return { lit: lit / N, sky: sky / N };
}
/*                                               */
export function covered(T, eye, who = 'a', t0 = 0, t1 = T.dur) {
  let h = 0,
    n = 0;
  for (const s of T.samples) {
    const B = s[who];
    if (!B || !s.sat || s.t < t0 || s.t > t1) continue;
    for (const q of [B.head, B.chest, B.pos, mix(B.pos, B.feet, 0.5)]) {
      n++;
      if (len(sub(s.sat, eye)) < len(sub(q, eye)) && segDist(s.sat, eye, q) < 0.4) h++;
    }
  }
  return n ? h / n : 0;
}

export const qrot = (q, v) => {
  const [x, y, z, w] = q,
    tx = 2 * (y * v[2] - z * v[1]),
    ty = 2 * (z * v[0] - x * v[2]),
    tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
};
const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];

const SAT_C = [0, -0.06, 0],
  SAT_H = [0.29, 0.21, 0.25],
  DISH_C = [-0.111, 0.261, 0.181],
  DISH_N = [-0.535, 0.697, -0.478],
  DISH_R = 0.125;
function segSeg(p1, q1, p2, q2) {
  const d1 = sub(q1, p1),
    d2 = sub(q2, p2),
    r = sub(p1, p2),
    a = dot(d1, d1),
    e = dot(d2, d2),
    f = dot(d2, r),
    c = dot(d1, r),
    b = dot(d1, d2);
  const cl = (x) => Math.min(1, Math.max(0, x));
  let s = 0,
    t = 0;
  if (e < 1e-9) s = cl(-c / a);
  else {
    const den = a * e - b * b;
    s = den > 1e-9 ? cl((b * f - c * e) / den) : 0;
    t = (b * s + f) / e;
    if (t < 0) {
      t = 0;
      s = cl(-c / a);
    } else if (t > 1) {
      t = 1;
      s = cl((b - c) / a);
    }
  }
  return len(sub(add(p1, d1, s), add(p2, d2, t)));
}
function satBlocks(s, eye, q) {
  if (!s.sat) return false;
  const qi = qinv(s.satQ || [0, 0, 0, 1]),
    o = qrot(qi, sub(eye, s.sat)),
    d = sub(qrot(qi, sub(q, s.sat)), o);
  let t0 = 0,
    t1 = 0.97;
  for (let i = 0; i < 3 && t0 <= t1; i++) {
    const lo = SAT_C[i] - SAT_H[i] - o[i],
      hi = SAT_C[i] + SAT_H[i] - o[i];
    if (Math.abs(d[i]) < 1e-9) {
      if (lo > 0 || hi < 0) t0 = 2;
      continue;
    }
    let a = lo / d[i],
      b = hi / d[i];
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, b);
  }
  if (t0 <= t1) return true;
  const dn = dot(d, DISH_N);
  if (Math.abs(dn) < 1e-9) return false;
  const t = dot(sub(DISH_C, o), DISH_N) / dn;
  return t > 0 && t < 0.98 && len(sub(add(o, d, t), DISH_C)) < DISH_R;
}
function blocked(s, eye, q, skip = () => false) {
  if (satBlocks(s, eye, q)) return true;
  for (const w of ['a', 'b'])
    for (const [A, B, r, tag] of s[w]?.limbs || []) if (!skip(w, tag) && segSeg(eye, q, A, B) < r) return true;
  return false;
}
/*                                                             */
export function cradlePts(h = 0.1) {
  const Q = L.deployer;
  if (!Q?.seat) return [];
  const q = Q.quat || [0, 0, 0, 1];
  return [90, -12, 192, 270].map((a) => {
    const r = a * D,
      o = qrot(q, [Math.cos(r) * 0.4, h, Math.sin(r) * 0.4]);
    return { at: add(Q.seat, o), out: qrot(q, [Math.cos(r), 0, Math.sin(r)]) };
  });
}
/*                                                                   */
export function seating(T) {
  const Q = L.deployer;
  if (!Q?.seat) return null;
  const gap = (s) =>
    s.sat && s.satQ ? dot(sub(add(s.sat, qrot(s.satQ, [0, 1, 0]), -0.35), Q.seat), Q.axis || [0, 1, 0]) : 9;
  const S = T.samples;
  let i1 = S.findIndex((s, i) => i > 0 && gap(s) < 0.03 && gap(S[i - 1]) >= 0.03);
  if (i1 < 0) return null;
  let i0 = i1;
  while (i0 > 0 && gap(S[i0]) < 0.22) i0--;
  return [S[i0].t, S[i1].t];
}
/*                                                                                                                                            */
export function reads(T, eye, t0 = 0.4, t1 = T.dur) {
  let va = 0,
    vb = 0,
    hands = 0,
    nh = 0,
    n = 0,
    dish = 0,
    pad = 0,
    np = 0,
    near = 9;
  const seatT = seating(T),
    P = cradlePts();
  T.samples.forEach((s, i) => {
    for (const w of ['a', 'b']) for (const [A, B] of s[w]?.limbs || []) near = Math.min(near, segDist(eye, A, B));
    if (s.t < t0 || s.t > t1 || i % 2) return;
    n++;
    for (const w of ['a', 'b']) {
      const B = s[w];
      if (!B) continue;
      const v = dot(norm(sub(eye, B.hc)), B.look),
        vis = add(B.hc, B.look, 0.12);
      const k = ss(0.05, 0.65, v) * (blocked(s, eye, vis, (o, tag) => o === w && tag === 'head') ? 0 : 1);
      if (w === 'a') va += k;
      else vb += k;
    }
    for (const c of s.contacts || []) {
      if (!c.at || !['sat', 'lever'].includes(c.on)) continue;
      nh++;
      if (!blocked(s, eye, c.at, (o, tag) => o === c.who && tag === 'fore' + c.hand)) hands++;
    }
    if (s.sat && s.satQ) dish += Math.abs(dot(norm(sub(eye, s.sat)), qrot(s.satQ, DISH_N)));
    if (seatT && s.t > seatT[0] - 0.4 && s.t < seatT[1] + 0.4) {
      np++;
      let m = 0;
      for (const p of P) {
        const v = dot(norm(sub(eye, p.at)), p.out);
        if (v > -0.1 && !blocked(s, eye, p.at)) m = Math.max(m, 0.5 + 0.5 * v);
      }
      pad += m;
    }
  });
  n = Math.max(n, 1);
  return { va: va / n, vb: vb / n, hands: nh ? hands / nh : 1, dish: dish / n, pad: np ? pad / np : 1, near };
}
