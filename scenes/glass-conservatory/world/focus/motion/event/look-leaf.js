import {
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  rotateAxis,
  anyPerp,
  makeRng,
  noise3,
} from '../../../gen/plants-flora.js';
import { clamp, mix, ss } from '../../../physics/acts/brush-rig.js';
import { wood } from '../../../physics/acts/drop-geo.js';
const UP = [0, 1, 0];
const LEAF_TAG = 7;

export function lookLeaf(
  B,
  r0,
  p,
  d,
  up,
  L,
  { age = 0.4, fine = 1, col = [0.01, 0.026, 0.007], pet = 0.3, hang = 0.5, ok, lift = false } = {},
) {
  r0.range(0, 1);
  r0.range(0, 1);
  r0.gauss();
  r0();
  if (r0() < 0.2) r0.range(0, 1);
  r0.range(0, 1);
  r0.range(0, 1);
  r0.gauss();
  r0();
  r0.range(0, 1);
  const m0 = r0() < 0.8 ? 5 : 3;
  r0.range(0, 1);
  r0.range(0, 1);
  r0.range(0, 1);
  for (let i = 0; i < m0; i++) {
    r0.gauss();
    r0.range(0, 1);
  }
  const r = makeRng(
    ((Math.abs(Math.sin(p[0] * 127.1 + p[1] * 311.7 + p[2] * 74.7 + d[0] * 19.3) * 43758.5453) % 1) * 1e9) | 0,
  );
  d = norm(d);
  const d0 = d,
    L0 = L;
  L = L0 * r.range(0.85, 1.12) * 0.93;
  pet *= r.range(0.8, 1.3) * 1.15;
  hang = r.range(0.15, 1.0);
  if (lift) hang *= 0.3;
  for (let i = 0; i < 6; i++) {
    const e = norm(add(d0, [r.gauss() * 0.45, r.gauss() * 0.4, r.gauss() * 0.45]));
    if (!ok || ok(madd(p, e, L * 0.8), L)) {
      d = e;
      break;
    }
  }
  const st = madd(madd(p, d, L * pet), UP, L * 0.07);
  wood(
    B,
    [p, madd(mix3(p, st, 0.5), UP, L * 0.035), madd(st, d, 0.004)],
    (t) => Math.max(0.0016, L * mix(0.02, 0.014, t)),
    { col: [0.045, 0.058, 0.02], seg: 5, mat: 'leaf', ex: [3, 0.4, 0.3, 0.2], cap: false },
  );
  const k = r.range(0.75, 1.25),
    y = r.range(-0.15, 0.15) + 0.4 * Math.max(0, age - 0.5),
    c = [col[0] * k * (1 + y), col[1] * k, col[2] * k * (1 - y)];
  const T = norm(madd(d, UP, -hang)),
    up2 = add(up, [r.gauss() * 0.6, r.gauss() * 0.25, 0.2 + Math.abs(r.gauss()) * 0.5]);
  let N = madd(up2, T, -dot(up2, T));
  N = len(N) < 0.05 ? anyPerp(T) : norm(N);
  N = rotateAxis(N, T, r.gauss() * 0.25);
  if (N[2] + 0.3 * N[1] < 0) N = scale(N, -1);
  const S = cross(N, T);
  const rnd = LEAF_TAG + r() * 0.99,
    dmg = r() < 0.2 ? r.range(0.1, 0.22) * 1.25 : 0,
    droop = r.range(0.4, 1.4) * (lift ? 0.5 : 1),
    cup = r.range(-0.15, 0.35),
    tw = r.gauss() * 0.35,
    ph = r() * 6;
  const ex = [1 + dmg, clamp(age * 0.8 + (dmg ? 0.15 : 0)), rnd, r.range(0.3, 0.4)];
  const five = r() < 0.7,
    sp = r.range(0.75, 1.1),
    palm = r.range(0.32, 0.44) * 0.93,
    wid = r.range(0.27, 0.35) * 0.93;
  const lobes = (
    five
      ? [
          [-sp - 0.95, 0.56],
          [-sp, 0.86],
          [0, 1],
          [sp, 0.86],
          [sp + 0.95, 0.56],
        ]
      : [
          [-sp * 0.95, 0.84],
          [0, 1],
          [sp * 0.95, 0.84],
        ]
  ).map(([a, l]) => [a + r.gauss() * 0.07, l * r.range(0.88, 1.08)]);
  const edge = (ang) => {
    const dx = Math.cos(ang),
      dy = Math.sin(ang);
    let best = L * palm * (1 - 0.6 * ss(2.0, 2.9, Math.abs(ang)));
    for (const [b, m] of lobes) {
      const cb = Math.cos(b),
        sb = Math.sin(b),
        ux = dx * cb + dy * sb,
        uy = dy * cb - dx * sb;
      const A_ = 0.42 * m * L,
        B_ = wid * m * L * (1.2 - 0.25 * m),
        cx = -0.58 * m * L,
        qa = (ux / A_) ** 2 + (uy / B_) ** 2,
        qb = (2 * cx * ux) / A_ ** 2,
        qc = (cx / A_) ** 2 - 1,
        disc = qb * qb - 4 * qa * qc;
      if (disc > 0) best = Math.max(best, (-qb + Math.sqrt(disc)) / (2 * qa));
    }
    return best;
  };
  const span = 2.75,
    nu = fine > 0.8 ? 16 : fine > 0.5 ? 10 : 4,
    nv = fine > 0.8 ? 8 : fine > 0.5 ? 6 : 3;
  const vein = [c[0] * 1.8 + 0.008, c[1] * 1.5 + 0.01, c[2] * 1.4 + 0.002];
  const near = (ang, rn) => {
    let dv = 9,
      vl = 1;
    for (const [b, m] of lobes) {
      const e = Math.abs(Math.sin(ang - b)) * rn + (Math.cos(ang - b) < 0 ? 9 : 0);
      if (e < dv) {
        dv = e;
        vl = m;
      }
    }
    return [dv, vl];
  };
  const at = (f, lat) => {
    const rn = Math.hypot(f, lat) / L,
      ang = Math.atan2(lat, f),
      [dv] = near(ang, rn);
    const bulge = 0.03 * ss(0, 0.14, dv) * ss(0.05, 0.4, rn);
    const h =
      L *
      (cup * rn * rn -
        0.15 * rn * rn * rn +
        tw * (lat / L) * (f / L) +
        0.03 * Math.sin(ang * 8 + ph) * rn * rn +
        bulge);
    const sag = 0.5 * droop * L * Math.max(0, f / L + 0.1) ** 2 + 0.35 * droop * L * (lat / L) ** 2;
    return add(madd(madd(madd(st, T, f), S, lat), N, h), [0, -sag, 0]);
  };
  const o = B.of('leaf'),
    n0 = o.n,
    e2 = 0.002 * L,
    keys = [];
  lobes.forEach(([b, m], i) => {
    const lo = i ? (b - lobes[i - 1][0]) / 2 : b + span,
      hi = i < lobes.length - 1 ? (lobes[i + 1][0] - b) / 2 : span - b;
    const A = Array.from({ length: nu + 1 }, (_, j) => {
      const q0 = (j / nu) * 2 - 1,
        q = Math.sign(q0) * Math.abs(q0) ** 1.3;
      return [q, b + q * (q < 0 ? lo : hi)];
    });
    let E = A.map(([, ang]) => edge(ang));
    for (let it = 0; it < (nu > 8 ? 2 : 1); it++)
      E = E.map((e, j) => (j && j < nu ? 0.5 * e + 0.25 * (E[j - 1] + E[j + 1]) : e));
    const base = o.n;
    B.grid(
      'leaf',
      nu,
      nv,
      (u, v) => {
        const j = Math.round(u * nu),
          [q, ang] = A[j],
          rr = Math.max(0.0015, E[j] * v),
          f = Math.cos(ang) * rr,
          lat = Math.sin(ang) * rr,
          rn = rr / L;
        const onV = j === nu / 2 ? 1 : 0;
        const nz = noise3(f * 30 + ph, lat * 30, 0.5, 3);
        let cc = scale(mix3(c, vein, 0.45 * onV * (1 - 0.6 * v)), 0.88 + 0.24 * nz);
        if (dmg)
          cc = mix3(
            cc,
            [cc[0] * 1.7, cc[1] * 1.15, cc[2] * 0.9],
            0.6 * ss(0.7, 1, v) * ss(0.4, 0.8, rn / m) * ss(0.3, 0.7, nz),
          );
        keys.push([f, lat]);
        return [
          at(f, lat),
          cc,
          0.86 + 0.08 * ss(0, 0.5, rn),
          [0.5 + 0.36 * q * (0.4 + 0.6 * v), clamp(0.15 + (0.75 * rn) / m)],
        ];
      },
      ex,
      { hint: () => N },
    );
    for (let k2 = base; k2 < o.n; k2++) {
      const [f, lat] = keys[k2 - n0],
        P = at(f, lat);
      let n = norm(cross(sub(at(f, lat + e2), P), sub(at(f + e2, lat), P)));
      if (dot(n, N) < 0) n = scale(n, -1);
      o.normal[k2 * 3] = n[0];
      o.normal[k2 * 3 + 1] = n[1];
      o.normal[k2 * 3 + 2] = n[2];
    }
  });
  return madd(st, T, L * 0.45);
}
