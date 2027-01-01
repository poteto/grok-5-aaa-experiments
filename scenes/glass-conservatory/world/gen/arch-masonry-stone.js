import { clamp, mix, ss } from '../layout.js';
import {
  PI,
  rnd,
  rr,
  use,
  block,
  prof,
  sweepP,
  run,
  str,
  arcRun,
  surf,
  revolve,
  lengths,
  arc,
} from './arch-masonry-geo.js';
const WARM = [1.06, 1.0, 0.92],
  COOL = [0.95, 0.98, 1.03];
export const stone = (o = {}) => {
  const r = rnd();
  return use('stone', { vary: 0.07, hue: 0.035, ...o, t: o.t ?? (r < 0.3 ? WARM : r < 0.5 ? COOL : [1, 1, 1]) });
};
const joint = (s, P, k, wall) => {
  const w = P[P.length - 1][0];
  s.cav = 0.5;
  s.ao = 0.8;
  s.P = P.map((p) => [p[0] + (p[0] < w / 2 ? 0.7 : -0.7) * k, p[1] > wall ? Math.max(wall, p[1] - k) : p[1]]);
};
export function laid(F, path, P, inside, o = {}) {
  const [a, b] = path,
    [y, z] = path.slice(-2),
    e = 0.012,
    ease = (p, q) => {
      const t = e / (Math.hypot(q[0] - p[0], q[1] - p[1]) || 1);
      return [mix(p[0], q[0], t), mix(p[1], q[1], t)];
    };
  const pts = [a, ease(a, b), ...path.slice(1, -1), ease(z, y), z];
  arcRun(F, pts, P, inside, {
    cap: false,
    st: (s, i, n) => (i === 0 || i === n - 1) && joint(s, P, o.drop ?? 0.012, o.wall ?? 0),
  });
}
export const voussoir = (F, cu, cy, R, a0, a1, P, o = {}) =>
  laid(F, arc(cu, cy, R, a0 + 0.004 / R, a1 - 0.004 / R, o.n ?? 3), P, [cu, cy], o);
export function impostP(y, h = 0.16, reach = 0.08, back = -0.06) {
  const v = (t) => y - h + t * h,
    x = (t) => reach * t;
  return prof(back, v(0))
    .to(x(0.25), v(0))
    .arc(x(0.18), 0.16 * h, 2)
    .to(x(0.43), v(0.2))
    .to(x(0.3), v(0.2))
    .to(x(0.3), v(0.3))
    .to(x(0.38), v(0.32))
    .ogee(x(0.5), 0.34 * h, 4, -1)
    .to(x(1), v(0.68))
    .to(x(1), v(0.93))
    .to(x(0.92), v(1))
    .to(back, v(1)).p;
}
export function stoppedPlinth(F, u0, u1, d, y0, y1, stop0, stop1) {
  const sec = (k) => {
    const h = Math.max(0.01, 0.08 * k),
      w = (0.05 * h) / 0.08;
    return [
      [d + 0.05, y0],
      [d + 0.05, y1 - h],
      [d + 0.05 - w, y1],
      [d - 0.05, y1],
    ];
  };
  for (const [a, b] of lengths(u0, u1, 1.3)) {
    const l = b - a,
      T =
        stop0 && a - u0 < 0.01
          ? [
              [0, 0],
              [0.1, 0],
              [0.16, 1],
            ]
          : [[0.003, 1]];
    T.push(
      ...(stop1 && u1 - b < 0.01
        ? [
            [l - 0.16, 1],
            [l - 0.1, 0],
            [l, 0],
          ]
        : [[l - 0.003, 1]]),
    );
    stone({ wear: 0.05 });
    sweepP(
      F,
      T.map(([t, q]) => ({ o: [a + t, 0, 0], A: [0, 0, 1], B: [0, 1, 0], P: sec(q) })),
      sec(1),
    );
  }
}
export function cope(F, a, b, P, o = {}) {
  const len = b - a,
    tilt = rr(-1, 1) * (o.tilt ?? 0.01),
    sag = o.sag || rr(-0.002, 0.002),
    off = rr(-0.002, 0.002);
  stone({ wear: 0.1, edge: 0.8, moss: 0.05 });
  str(F, a + 0.003, b - 0.003, P, {
    cap: o.cap,
    crease: 0.7,
    disp: (s, k, p) => [
      off,
      (sag + tilt * (s / len - 0.5)) * (o.seat === undefined ? 1 : ss(0.06, 0.14, Math.abs(p[0] - o.seat))),
    ],
  });
}
function rose(x, y) {
  const r = Math.hypot(x, y);
  if (r > 1) return 0;
  const pa = Math.cos((Math.atan2(y, x) + 0.3) * 6),
    lobe = 0.62 + 0.36 * Math.pow(0.5 + 0.5 * pa, 0.7);
  let h =
    ss(lobe, lobe - 0.35, r) * (0.5 + 0.3 * pa) * ss(0.15, 0.4, r) -
    0.15 * ss(0.8, 1, pa) * ss(0.35, 0.55, r) * ss(0.9, 0.65, r);
  return Math.max(0, h, ss(0.55, 0.3, r + 0.1 * pa) * 0.85, Math.sqrt(Math.max(0, 1 - (r / 0.24) ** 2)) * 1.25);
}
function leaf(F, [u0, v0], [u1, v1], wid, d, hgt, bend) {
  const c = u1 - u0,
    s = v1 - v0,
    len = Math.hypot(c, s);
  surf(F, 6, 10, (a, t) => {
    const x = a * 2 - 1,
      env = Math.sin(PI * (0.08 + t * 0.92)) ** 0.7 * (1 - 0.3 * t) * (0.78 + 0.25 * Math.abs(Math.cos(PI * t * 3)));
    const off = (x * wid * env + bend * len * t * t) / len,
      mid = 1 - Math.abs(x);
    const z =
      hgt *
      mid ** 0.7 *
      (0.35 + 0.65 * Math.sin(PI * Math.min(1, t * 1.1))) *
      (mid > 0.99 ? 0.7 : 1) *
      (1 - ss(0.85, 1, t));
    return [u0 + c * t - s * off, v0 + s * t + c * off, d + z, mid * 1.6 - 0.8, (1 - mid) * 0.7, mid * 0.6];
  });
}
export function keystone(F, cu, y0, y1, w0, w1, d, reach, back) {
  const H = y1 - y0,
    ab = H * 0.14,
    yt = y1 - ab,
    m = 0.03,
    o1 = reach * 0.7,
    dB = d - 0.02,
    dep = reach * 0.85;
  stone({ t: [1.08, 1.02, 0.93], vary: 0.02, edge: 0.7 });
  block(
    F,
    [
      [cu - w0, y0],
      [cu + w0, y0],
      [cu + w1, yt + 0.002],
      [cu - w1, yt + 0.002],
    ],
    back,
    d,
    {
      b: 0.012,
      rings: [
        [m, 0, 0.5, 0.9],
        [m + 0.01, -0.02, -0.8, 0.5, 0.6, 0.72],
      ],
    },
  );
  const sh = prof(-0.06, yt - 0.004)
    .to(0.004, yt - 0.004)
    .to(o1 * 0.3, yt + ab * 0.14)
    .to(0.01, yt + ab * 0.27)
    .arc(o1 * 0.9, ab * 0.35, 3, -1)
    .to(o1, yt + ab * 0.62)
    .to(o1, y1 - 0.006)
    .to(o1 - 0.006, y1)
    .to(-0.06, y1).p;
  run(
    F,
    [
      [cu - w1, -0.01],
      [cu - w1, d],
      [cu + w1, d],
      [cu + w1, -0.01],
    ],
    sh,
    [cu, -1],
    { cap: false },
  );
  const ins = m + 0.024,
    yb = y0 + ins,
    yT = yt - ins,
    W = (y) => mix(w0, w1, (y - y0) / (yt - y0)) - ins,
    cy = yb + (yT - yb) * 0.55,
    r = Math.min(W(cy) * 0.8, (yT - yb) * 0.4);
  revolve(
    F,
    cu,
    cy,
    [
      [r * 1.2, dB - 0.005],
      [r * 1.16, dB + dep * 0.3],
      [r * 1.09, dB + dep * 0.45],
      [r * 1.02, dB + dep * 0.3],
      [r * 0.98, dB - 0.003],
    ],
    24,
  );
  surf(F, 48, 9, (s, t) => {
    const x = Math.cos(s * 2 * PI) * (0.999 - t * 0.998),
      y = Math.sin(s * 2 * PI) * (0.999 - t * 0.998),
      h = rose(x, y);
    return [cu + x * r, cy + y * r, dB + 0.001 + h * dep, clamp((h - 0.5) * 1.2, -1, 1), clamp(0.8 - h, 0, 1), h * 0.5];
  });
  for (const s of [-1, 1]) {
    leaf(F, [cu + s * r * 0.55, cy + r * 0.95], [cu + s * W(yT), yT], 0.035, dB, reach * 0.5, -s * 0.12);
    leaf(F, [cu + s * r * 0.25, cy - r * 1.05], [cu + s * W(yb) * 0.8, yb], 0.033, dB, reach * 0.5, s * 0.12);
  }
  leaf(F, [cu, cy + r * 1.12], [cu, yT], 0.03, dB, reach * 0.5, 0);
}
