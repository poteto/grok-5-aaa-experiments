import {
  PI,
  D2R,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  norm,
  lerp,
  X,
  Y,
  Z,
  T,
  S,
  RX,
  RY,
  RZ,
  M,
  basis,
  xp,
  wall,
  azp,
  rrect,
  rect,
  circle,
  ccw,
  inset,
} from './geo.js';
import * as P from './props.js';
import * as K from './structure-kit.js';
import * as C from './structure-cull.js';
import { rec } from './l2-frame-rec.js';
const { bolt, stud, screw, bolts4, on, pad, block } = K;
const RI = 3.86,
  RM = 4.22,
  SPL = 0.16,
  SL = Math.hypot(0.3, SPL);

export function slab(g, mat, pts, z, d, c = 0.003) {
  return C.piece(g, 46, pts[0][0], pts[0][1], z, d + pts.length, () => slab_(g, mat, pts, z, d, c), [
    mat,
    pts,
    z,
    d,
    c,
  ]);
}
function slab_(g, mat, pts, z, d, c = 0.003) {
  pts = ccw(pts);
  const I = inset(pts, c);
  K.band(g, mat, pts, z, pts, z + d - c);
  K.band(g, mat, pts, z + d - c, I, z + d);
  K.flat(g, mat, I, z + d);
}

export function well(g, mat, pts, z, d, o = {}) {
  return C.piece(g, 47, pts[0][0], pts[0][1], z, d + pts.length, () => well_(g, mat, pts, z, d, o), [
    mat,
    pts,
    z,
    d,
    o,
  ]);
}
function well_(g, mat, pts, z, d, o = {}) {
  pts = ccw(pts);
  const c = o.c ?? 0.005,
    rim = o.rim ?? 0.012;
  const O = inset(pts, -rim),
    I = inset(pts, c);
  K.band(g, mat, O, z, pts, z + d);
  K.band(g, o.wall || mat, pts, z + d, I, z + 0.001, 0.7);
  K.flat(g, o.floor || 'dark', I, z + 0.001, o.ao ?? 0.6);
}

function sealRun(g, map, nrm, u0, u1, stations, step = 0.25) {
  return rec(g, 'seal', [map, nrm, u0, u1, stations], () => sealRun_(g, map, nrm, u0, u1, stations, step), true);
}
function sealRun_(g, map, nrm, u0, u1, stations, step = 0.25) {
  const half = 0.034,
    land = 0.05;
  const U = [u0];
  for (const s of stations) U.push(s - 0.06, s - 0.035, s + 0.035, s + 0.06);
  U.push(u1);
  const us = [U[0]];
  for (let i = 1; i < U.length; i++) {
    const n = Math.ceil((U[i] - U[i - 1]) / step);
    for (let k = 1; k <= n; k++) us.push(lerp(U[i - 1], U[i], k / n));
  }
  const jog = (u) => {
    let j = 0;
    for (const s of stations) j = Math.max(j, 1 - Math.min(1, Math.max(0, (Math.abs(u - s) - 0.035) / 0.025)));
    return j;
  };
  const strip = (mat, f0, f1, h, skirt) => {
    g.use(mat, u1 - u0, 0.02);
    const b = g.nv;
    us.forEach((u) => {
      const n = nrm(u),
        t = norm(sub(map(u + 0.01, 0, 0), map(u, 0, 0)));
      for (const [f, v] of [
        [f0, 0],
        [f1, 0.02],
      ])
        g.v(...map(u, f(u), h), ...n, u - u0, v, ...t);
    });
    const p0 = map(u0, f0(u0), h),
      p1 = map(us[1], f0(us[1]), h),
      p2 = map(us[1], f1(us[1]), h);
    const flip = dot(cross(sub(p1, p0), sub(p2, p0)), nrm(u0)) < 0;
    for (let i = 0; i < us.length - 1; i++) {
      const q = b + i * 2;
      flip ? g.quad(q, q + 1, q + 3, q + 2) : g.quad(q, q + 2, q + 3, q + 1);
    }
    if (skirt)
      for (const [f, sg] of [
        [f0, -1],
        [f1, 1],
      ]) {
        g.use(mat, u1 - u0, 0.005);
        const c = g.nv;
        us.forEach((u) => {
          const n = nrm(u),
            e = norm(add(mul(norm(sub(map(u, f(u) + sg * 0.01, 0), map(u, f(u), 0))), 1), mul(n, 0.6))),
            t = norm(sub(map(u + 0.01, 0, 0), map(u, 0, 0)));
          g.v(...map(u, f(u) + sg * 0.005, -0.001), ...e, u - u0, 0, ...t);
          g.v(...map(u, f(u), h), ...e, u - u0, 0.005, ...t);
        });
        const a0 = map(u0, f(u0) + sg * 0.005, -0.001),
          a1 = map(us[1], f(us[1]) + sg * 0.005, -0.001),
          a2 = map(us[1], f(us[1]), h);
        const fl = dot(cross(sub(a1, a0), sub(a2, a0)), nrm(u0)) < 0;
        for (let i = 0; i < us.length - 1; i++) {
          const q = c + i * 2;
          fl ? g.quad(q, q + 1, q + 3, q + 2) : g.quad(q, q + 2, q + 3, q + 1);
        }
      }
  };
  strip(
    'steelD',
    () => -land,
    () => land,
    0.005,
    true,
  );
  for (const k of [-1, 1]) {
    const c = (u) => k * (half - 0.012 + 0.014 * jog(u));
    strip(
      'rubber',
      (u) => c(u) - 0.0055,
      (u) => c(u) + 0.0055,
      0.008,
    );
  }
  for (const s of stations)
    g.at(on(map(s, 0, 0.005), nrm(s), sub(map(s + 0.01, 0, 0), map(s, 0, 0))), () => {
      g.use('machD', 0, 0);
      K.disc(g, 0, 0, 0.0008, 0.017, 10);
      bolt(g, 0, 0, 0, 0.009);
    });
}

function keeper(g, w = 0.2, h = 0.12) {
  return C.piece(g, 48, 0, 0, 0, w + h, () => keeper_(g, w, h), [w, h]);
}
function keeper_(g, w = 0.2, h = 0.12) {
  if (!K.faces(g)) return;
  well(g, 'anod', rect(w, h, 0.018), -0.001, 0.01, { rim: 0.014, c: 0.006 });
  for (const k of [-1, 1]) block(g, 'machD', k * (w / 2 - 0.03), 0, 0, 0.03, h * 0.6, 0.012, 0.003);
  g.c('brass', 'x', 0.014, w - 0.07, 0, 0, 0.008, 14, { ch: 0 });
}

function doubler(g, l, w, dir = 1) {
  return C.piece(g, 49, 0, 0, 0, l + w, () => doubler_(g, l, w, dir), [l, w, dir]);
}
function doubler_(g, l, w, dir = 1) {
  if (!K.faces(g)) return;
  const pts = [
    [-l / 2, -w * 0.22],
    [-l * 0.1, -w / 2],
    [l / 2, -w / 2],
    [l / 2, w / 2],
    [-l * 0.1, w / 2],
    [-l / 2, w * 0.22],
  ].map(([x, y]) => [x * dir, y]);
  slab(g, 'anod', pts, -0.001, 0.007, 0.003);
  for (const k of [-1, 1]) {
    bolt(g, dir * (l / 2 - 0.025), k * (w / 2 - 0.022), 0.006, 0.008, 'machD');
    bolt(g, dir * -l * 0.05, k * (w / 2 - 0.024), 0.006, 0.008, 'machD');
  }
  bolt(g, -dir * (l / 2 - 0.03), 0, 0.006, 0.008, 'machD');
}

function taper(g, l, w, dir = 1) {
  return C.piece(g, 50, 0, 0, 0, l + w, () => taper_(g, l, w, dir), [l, w, dir]);
}
function taper_(g, l, w, dir = 1) {
  if (!K.faces(g)) return;
  const a = w / 2,
    b = w * 0.28,
    r = 0.02;
  const pts = [
    [-l / 2, -b + r * 0.5],
    [-l / 2 + r, -b],
    [l / 2 - r, -a],
    [l / 2, -a + r],
    [l / 2, a - r],
    [l / 2 - r, a],
    [-l / 2 + r, b],
    [-l / 2, b - r * 0.5],
  ].map(([x, y]) => [x * dir, y]);
  well(g, K.hm('jamb', 'frame'), pts, -0.001, 0.012, { floor: K.hm('jamb', 'frame'), ao: 0.6, rim: 0.016, c: 0.006 });
}

function cover(g, l, w, key, rot = 0) {
  if (!K.faces(g)) return;
  slab(g, 'greyL', rrect(l, w, 0.02, 2), -0.001, 0.006, 0.002);
  for (const a of [-1, 1]) for (const b of [-1, 1]) screw(g, a * (l / 2 - 0.018), b * (w / 2 - 0.018), 0.005, 0.006);
  if (key)
    g.at(M(RZ(rot), S(g.flip ? -1 : 1, 1, 1)), () =>
      P.label(g, key, 0, 0, 0.0065, rot ? w - 0.02 : Math.min(l - 0.06, (w - 0.03) * 3)),
    );
}

function splayAt(a, y, s, t) {
  const p = azp(a, lerp(RM, RI + 0.06, t), y + s * SPL * t),
    rad = [Math.sin(a * D2R), 0, Math.cos(a * D2R)];
  const along = norm(add(mul(rad, -0.3), [0, s * SPL, 0])),
    n = norm(add(mul(rad, -0.16), [0, -s * SPL * 1.875, 0]));
  return basis(cross(along, n), along, n, p);
}

export function edge(g, A0, A1, y, s, ls, has) {
  const tc = 0.8,
    R0 = lerp(RM, RI + 0.06, tc),
    rad = (a) => [Math.sin(a * D2R), 0, Math.cos(a * D2R)];
  const along = (a) => norm(add(mul(rad(a), -0.3), [0, s * SPL, 0])),
    nrm = (a) => norm(add(mul(rad(a), -SPL), [0, -s * 0.3, 0]));
  const toA = (u) => u / R0 / D2R,
    toU = (a) => a * D2R * R0;
  const map = (u, v, h) => {
    const a = toA(u);
    return madd(madd(azp(a, R0, y + s * SPL * tc), along(a), v), nrm(a), h);
  };
  const u0 = toU(A0 + 6.5),
    u1 = toU(A1 - 6.5);
  const cuts = [u0, ...ls.filter(has).flatMap((a) => [toU(a) - 0.13, toU(a) + 0.13]), u1];
  for (let i = 0; i < cuts.length; i += 2) {
    const a = cuts[i],
      b = cuts[i + 1],
      L = b - a;
    if (L < 0.2) continue;
    const st =
      L > 1.6 ? [0.08, 0.2, 0.5, 0.78, 0.9].map((f) => a + f * L) : L > 0.45 ? [a + 0.1, b - 0.1] : [(a + b) / 2];
    sealRun(g, map, nrm, a, b, st);
  }
  for (const a of ls) if (has(a)) g.at(splayAt(a, y, s, 0.74), () => keeper(g, 0.2, 0.13));
  const face = (a, f) => g.at(wall(a, RI, y + s * 0.325), f);
  const mid = (A0 + A1) / 2;
  if (s < 0) {
    face(mid - 4, () => cover(g, 0.34, 0.13, 'nostep'));
    face(mid - 17, () => taper(g, 0.5, 0.12, -1));
    face(mid + 4.5, () => doubler(g, 0.36, 0.13, -1));
    face(mid + 16.5, () => taper(g, 0.26, 0.11, 1));
  } else {
    ls.slice(0, -1).forEach((a, i) => {
      const m = (a + ls[i + 1]) / 2;
      if (i === 0) face(m, () => taper(g, 0.46, 0.11, 1));
      else if (i === 1) face(m + 1, () => cover(g, 0.3, 0.12, 'lock'));
      else if (i === 3) face(m, () => doubler(g, 0.4, 0.12, 1));
    });
  }
}

export function jamb(g, d, jy, has, s) {
  const n = norm([-0.3, 0, -SPL]),
    along = norm([SPL, 0, -0.3]);
  const at = (t, y) => madd([0, y, RM], along, t * SL);
  const F = (t, y) => basis(cross(along, n), along, n, at(t, y));
  const map = (u, v, h) => madd(madd(at(0.8, u), along, v), n, h);
  const live = jy.filter(has);
  const cuts = [d.y0 + 0.45, ...live.flatMap((y) => [y - 0.13, y + 0.13]), d.y1 - 0.45];
  for (let i = 0; i < cuts.length; i += 2) {
    const a = cuts[i],
      b = cuts[i + 1],
      L = b - a;
    if (L < 0.16) continue;
    const k = i / 2,
      st =
        L > 1
          ? [a + 0.12, a + L * 0.45, b - 0.12]
          : L > 0.35
            ? k % 2
              ? [a + 0.11, b - 0.16]
              : [a + L * 0.4]
            : [(a + b) / 2];
    sealRun(g, map, () => n, a, b, st, 1);
  }
  for (const y of live) g.at(F(0.74, y), () => keeper(g, 0.2, 0.13));
  g.at(on([0.5, 0, 4.1], X, Y), () => {
    for (const [y, l, k] of [
      [2.5, 0.5, 1],
      [4.05, 0.42, -1],
    ])
      g.at(T(y, 0, 0), () => taper(g, l, 0.2, k));
  });
}

export function jambFace(g, jy, s) {
  for (let i = 0; i < jy.length - 1; i++) {
    const lo = jy[i] + 0.232,
      hi = jy[i + 1] - 0.232,
      L = 0.16;
    const at = (y, f) => g.at(M(T(-0.305, y, 0), RZ(PI / 2)), f);
    const k = (i + (s > 0 ? 0 : 2)) % 5;
    if (k === 0) at(lo, () => doubler(g, L, 0.12, -1));
    else if (k === 1) {
      at(hi, () => taper(g, L, 0.1, 1));
      at(lo, () => taper(g, L * 0.7, 0.08, -1));
    } else if (k === 2) at(lo, () => cover(g, L, 0.12, 'lock', -PI / 2));
    else if (k === 3) at(hi, () => doubler(g, L, 0.12, 1));
    else at(hi, () => taper(g, L, 0.1, 1));
  }
}

export function corner(g) {
  const c = 0.42;
  for (const f of [0.3, 0.5, 0.7]) {
    const q = (f * PI) / 2,
      dx = Math.sin(q),
      dy = Math.cos(q),
      r0 = c + 0.06,
      r1 = Math.min((c + 0.01) / dx, (c + 0.01) / dy);
    if (r1 - r0 < 0.03) continue;
    g.at(M(T(-c + dx * r0, -c + dy * r0, 0), RZ(Math.atan2(dy, dx))), () =>
      slab(
        g,
        'anod',
        [
          [0, -0.008],
          [r1 - r0, -0.014],
          [r1 - r0, 0.014],
          [0, 0.008],
        ],
        -0.001,
        0.014,
        0.003,
      ),
    );
  }
  for (const f of [0.4, 0.6]) {
    const q = (f * PI) / 2,
      r = c + 0.1;
    bolt(g, -c + r * Math.sin(q), -c + r * Math.cos(q), 0, 0.009);
  }
}
