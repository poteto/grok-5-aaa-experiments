//
//
//
//
import { add, sub, mul, mad, dot, cross, norm, mix, lerp, clamp, smooth, ease, perp, toW, dirW } from './math.js';

export const STOW = { size: [0.84, 0.5, 0.4], mass: 15 };
export const H = STOW.size.map((v) => v / 2);

/*                                                                                                                                          */
export const SHIFT = [-0.33, 0.24, 0.1];
const C1 = add([0.06, -0.39, -0.21], SHIFT),
  N1 = norm([-0.26, 1.0, -0.02]),
  F1 = norm(perp([-1.0, 0.0, -0.08], N1));
/*                          */
export const SEAT = { p: C1, x: cross(F1, N1), y: F1, z: N1 };
/* 
                                                                                                                       
                                                                                                                     
                                       
 */
/*                                                                                     */
export const AHEAD = 0.05;
export const RECESS = {
  center: mad(mad(C1, N1, -H[2]), F1, AHEAD),
  normal: N1,
  along: SEAT.x,
  across: F1,
  size: [0.57, 0.5],
  wall: 0.26,
  side: 0.06,
};
export const FOOT = { center: add([0.74, -1.1, -0.02], SHIFT), size: [0.5, 0.35] };
//
//
export const CAM = {
  position: [-1.335, 1.229, -0.853],
  target: [0.225, -0.161, 0.127],
  up: [0, 1, 0],
  fov: 37,
  offset: [-1.56, 1.39, -0.98],
  follow: [
    [0, [0.225, -0.161, 0.127]],
    [0.5, [0.236, -0.16, 0.112]],
    [1, [0.262, -0.152, 0.082]],
    [1.5, [0.313, -0.127, 0.036]],
    [2, [0.372, -0.097, -0.014]],
    [2.5, [0.397, -0.103, -0.063]],
    [3, [0.404, -0.115, -0.091]],
    [3.5, [0.399, -0.121, -0.093]],
    [4, [0.37, -0.137, -0.067]],
    [4.5, [0.321, -0.162, -0.026]],
    [5, [0.287, -0.174, 0.012]],
  ],
};
export const SUN = norm([-0.38, 0.7, 0.6]);

/* 
                                                                                                                             
                                                                                                                     
                                                        
 */
export const GRIP_AT = [0.16, -0.02, H[2] + 0.045];
export const GRIPS = [
  { side: 'L', point: [-0.15, 0.01, GRIP_AT[2]], axis: norm([1, -0.3, 0]) },
  { side: 'R', point: [0.175, -0.05, GRIP_AT[2]], axis: norm([1, 0.18, 0]) },
];
/*                                                               */
export function crossY(x) {
  //
  const [a, b] = GRIPS,
    m = (a.point[0] + b.point[0]) / 2,
    h = (b.point[0] - a.point[0]) / 2,
    y0 = (a.point[1] + b.point[1]) / 2;
  return y0 + ((b.point[1] - a.point[1]) / 2) * 1.3 * Math.tanh((x - m) / h) + 0.012 * ((x - m) / h) ** 2;
}
/*                                 */
export function hatchFrame(L, hull) {
  const h = L?.hatch || { x: 12.5, th: 50 },
    a = (h.th * Math.PI) / 180,
    n = [0, Math.cos(a), Math.sin(a)],
    R = L?.ship?.r ?? 4.5;
  const p = hull ? Array.from(hull(h.x, h.th, 0)) : [h.x, n[1] * R, n[2] * R];
  return { p, x: [1, 0, 0], y: n, z: cross([1, 0, 0], n) };
}
export const frameW = (W, F) => ({ p: toW(W, F.p), x: dirW(W, F.x), y: dirW(W, F.y), z: dirW(W, F.z) });

/*                                 */
export const DUR = 6;
/*                                                                                   */
export const paceOf = (E) => lerp(2 / 3, 1, clamp(((E ?? 1) - 0.5) / 0.5));

/* 
                                                                                                                      
                                                                        
 */
export function glide(t0, t1, up, down = up) {
  const T = t1 - t0,
    k = Math.min(1, T / (up + down)),
    a = up * k,
    b = down * k,
    v = 1 / (T - (a + b) / 2);
  const ramp = (x, r) => (r > 0 ? v * (x / 2 - (r / (2 * Math.PI)) * Math.sin((Math.PI * x) / r)) : 0);
  const f = (t) => {
    const x = t - t0;
    if (x <= 0) return 0;
    if (x >= T) return 1;
    if (x < a) return ramp(x, a);
    if (x > T - b) return 1 - ramp(T - x, b);
    return v * (x - a / 2);
  };
  f.peak = v;
  return f;
}

/*                                                                                                */
export function spline(K) {
  const n = K.length,
    vec = Array.isArray(K[0][1]),
    dim = vec ? K[0][1].length : 1,
    g = (i, c) => (vec ? K[i][1][c] : K[i][1]);
  const M = K.map((k, i) =>
    Array.from({ length: dim }, (_, c) => {
      if (i === 0 || i === n - 1) return 0;
      const a = (g(i, c) - g(i - 1, c)) / (k[0] - K[i - 1][0]),
        b = (g(i + 1, c) - g(i, c)) / (K[i + 1][0] - k[0]);
      const m = k[2] != null ? ((a + b) / 2) * k[2] : a * b <= 0 ? 0 : (2 * a * b) / (a + b);
      return m;
    }),
  );
  return (t) => {
    if (t <= K[0][0]) return K[0][1];
    if (t >= K[n - 1][0]) return K[n - 1][1];
    let i = 0;
    while (K[i + 1][0] < t) i++;
    const h = K[i + 1][0] - K[i][0],
      u = (t - K[i][0]) / h,
      u2 = u * u,
      u3 = u2 * u;
    const f = (c) =>
      (2 * u3 - 3 * u2 + 1) * g(i, c) +
      (u3 - 2 * u2 + u) * h * M[i][c] +
      (-2 * u3 + 3 * u2) * g(i + 1, c) +
      (u3 - u2) * h * M[i + 1][c];
    return vec ? Array.from({ length: dim }, (_, c) => f(c)) : f(0);
  };
}

const heading = (f) => Math.atan2(f[2], f[0]);
/*                                                                                                                         */
export function bagFrame(p, a, pitch = 0, roll = 0) {
  const f = [Math.cos(a), 0, Math.sin(a)],
    up = [0, 1, 0],
    r = cross(f, up);
  const y = add(mul(f, Math.cos(pitch)), mul(up, Math.sin(pitch))),
    z0 = cross(r, y);
  const x = add(mul(r, Math.cos(roll)), mul(z0, Math.sin(roll)));
  return { p, x, y, z: cross(x, y) };
}
const angles = (F) => {
  const a = heading(F.y),
    f = [Math.cos(a), 0, Math.sin(a)],
    r = cross(f, [0, 1, 0]),
    z0 = cross(r, F.y);
  return [a, Math.asin(F.y[1]), Math.atan2(dot(F.x, z0), dot(F.x, r))];
};

/*                                                                                    */
export const JAM = 0.25;

//
const FOOT_A = lerp(heading([-1.0, 0.0, 0.25]) - 2 * Math.PI, heading(F1), 0.6);
export const footHeading = () => FOOT_A;
/*                                                                                                    */
export function footAxes(tilt = FOOT_TILT) {
  const f = [Math.cos(FOOT_A), 0, Math.sin(FOOT_A)],
    a = (tilt * Math.PI) / 180;
  return {
    normal: [f[0] * Math.sin(a), Math.cos(a), f[2] * Math.sin(a)],
    forward: [f[0] * Math.cos(a), -Math.sin(a), f[2] * Math.cos(a)],
  };
}
const FOOT_TILT = 15;

/* 
                                                                                                                           
                                                                                                                      
 */
export function lockPlan(E = 1, o = {}) {
  const pace = paceOf(E);
  const T = { land: 1.8, hit: 2.3, off: 4.5, clear: 5.0, end: DUR, free: [4.55, 4.85] };
  const D = o.depth ?? 0.1;
  const G = o.grip || GRIP_AT,
    GS = o.grips || GRIPS.map((g) => g.point);
  //
  const press = glide(T.hit - 0.25, T.off + 0.4, 0.85, 1.3);
  const sink = press;
  const load = (t) => {
    if (t <= T.hit) return 0;
    //
    const p0 = press(T.hit),
      p1 = press(T.off - 0.15),
      u = clamp((press(t) - p0) / (p1 - p0));
    const v = u * (1.5 - 0.5 * u);
    return D * v * (1 - ease(T.off, T.off + 1.0, t));
  };
  /*                                                                                     */
  const loadOf = (s, t) => load(t - (s ? 0 : 0.06)) * (s ? 0.97 : 1.08);
  /*                                                                                                                                             */
  const HZ = 60,
    t00 = T.land - 0.5,
    nD = Math.ceil((T.end + 0.5 - t00) * HZ);
  const DENT = [0, 1].map((s) => {
    const a = new Float32Array(nD + 1);
    let m = 0,
      pk = 0;
    for (let i = 0; i <= nD; i++) {
      const v = loadOf(s, t00 + i / HZ);
      pk = Math.max(pk, v);
      const fl = pk * 0.2;
      m = v >= m ? v : Math.max(v, fl + (m - fl) * Math.exp(-1 / HZ / 0.45));
      a[i] = m;
    }
    return a;
  });
  const dent = (s, t) => {
    const x = clamp((t - t00) * HZ, 0, nD),
      i = Math.min(nD - 1, x | 0);
    return lerp(DENT[s][i], DENT[s][i + 1], x - i);
  };
  const [a1, p1, r1] = angles(SEAT);
  const jam = mad(C1, N1, JAM);
  //
  //
  const way = o.way || norm(add(add(mul(SEAT.x, -0.85), mul(SEAT.y, 0.15)), mul(SEAT.z, 0.5 + 1.0 * (1 - pace))));
  const S0 = o.start || mad(jam, way, 0.3 * pace);
  const a0 = o.a0 ?? a1 - 0.24 * pace;
  //
  const go = glide(-0.4, T.land + 0.25, 0.9, 1.5),
    g0 = go(0);
  const along = (t) => (go(t) - g0) / (1 - g0),
    settle = glide(0.4, T.hit, 0.8, 1.1);
  const turn = glide(-0.6, T.hit + 0.1, 1.2, 1.4),
    u0 = turn(0);
  const turned = (t) => (turn(t) - u0) / (1 - u0);
  const at = (t) => {
    if (t >= T.off + 0.4) return SEAT;
    const s = sink(t),
      u = along(t),
      w = turned(t),
      k = 1 - w;
    //
    const ph = clamp((t - T.hit) / (T.off + 0.3 - T.hit)),
      lead = Math.sin(Math.PI * ph) ** 2 * 0.035 * pace;
    //
    const off = sub(S0, jam),
      hgt = dot(off, N1),
      v = settle(t);
    const p = mad(mad(jam, mad(off, N1, -hgt), 1 - u), N1, hgt * (1 - v) - JAM * s);
    return bagFrame(p, lerp(a0, a1, w), p1 + 0.07 * pace * k, r1 + 0.06 * pace * k - lead);
  };
  /*                                                                                                  */
  const fold = (t) => smooth(T.land, T.hit + 0.6, t);
  /*                                                           */
  const grip = (s, t) => {
    const d = dent(s, t),
      k = sink(t);
    //
    const g = GS[s];
    return [g[0] * (1 - 0.15 * k - 0.15 * d), g[1], g[2] - d - 0.04 * fold(t)];
  };
  return { E, pace, T, D, G, load, loadOf, dent, fold, sink, press, along, at, grip, a0, a1, S0 };
}

/*                                                                        */
export function stowage(plan = lockPlan(1)) {
  const { side, ...r } = RECESS,
    { normal, forward } = footAxes();
  return {
    recess: { ...r, shelf: [r.size[0] + 2 * side, r.size[1]] },
    lockFoot: { center: FOOT.center, normal, forward, size: FOOT.size },
  };
}

const FOLLOW = new WeakMap();
//
const CAM_UP = (() => {
  const f = norm(mul(CAM.offset, -1)),
    r = norm(cross(f, [0, 1, 0]));
  return cross(r, f);
})();
export const CAMFIT = {
  aim: SHIFT,
  move: [-0.26, 0.22, 0.08],
  back: -0.02,
  fov: 40,
  steep: [2, 6],
  up: [
    [0, 0.15],
    [1, 0.115],
    [2, 0.04],
    [3, -0.02],
    [4, -0.11],
    [5, -0.105],
    [6, -0.06],
  ],
};
let camUp = null;
const steepen = glide(0.5, 5.0, 2, 2.2);
/*                                                                                                     */
export function camAt(t, c = CAM) {
  if (!c.follow) return c;
  let f = FOLLOW.get(c);
  if (!f) FOLLOW.set(c, (f = spline(c.follow)));
  const target = f((t * c.follow[c.follow.length - 1][0]) / DUR);
  if (c !== CAM) return { position: add(target, c.offset), target, up: c.up, fov: c.fov };
  const K = CAMFIT,
    lift = mul(CAM_UP, (camUp ||= spline(K.up))(t)),
    aim = add(add(target, K.aim), lift);
  const L = Math.hypot(...c.offset),
    h = Math.hypot(c.offset[0], c.offset[2]),
    el = Math.asin(c.offset[1] / L) + (lerp(K.steep[0], K.steep[1], steepen(t)) * Math.PI) / 180;
  const dir = [(c.offset[0] / h) * Math.cos(el), Math.sin(el), (c.offset[2] / h) * Math.cos(el)];
  return { position: mad(add(add(target, K.move), lift), dir, K.back + L), target: aim, up: c.up, fov: K.fov };
}
