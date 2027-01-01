import { PI, sub, dot, cross, norm, lerp } from './geo.js';
import { hi, N, top, on, use, rev, nut } from './l2-frame-kit.js';
import { head, ss } from './l2-frame-relief.js';
function ribbon(h, us, map, nrm, sec, u0) {
  const b = h.nv;
  let fl = null,
    K = 0;
  for (const u of us) {
    const n = nrm(u),
      o = map(u, 0, 0),
      s = norm(sub(map(u, 0.01, 0), o)),
      t = norm(sub(map(u + 0.005, 0, 0), o));
    fl === null && (fl = dot(cross(t, s), n) < 0);
    const Q = sec(u);
    K = Q.length;
    for (let j = 0; j < K; j++) {
      const [v, z, nv, nz, ao] = Q[j];
      ((h.ao = ao ?? 1),
        h.v(
          o[0] + s[0] * v + n[0] * z,
          o[1] + s[1] * v + n[1] * z,
          o[2] + s[2] * v + n[2] * z,
          s[0] * nv + n[0] * nz,
          s[1] * nv + n[1] * nz,
          s[2] * nv + n[2] * nz,
          u - u0,
          v,
          t[0],
          t[1],
          t[2],
        ));
    }
  }
  for (let i = 0; i < us.length - 1; i++)
    for (let j = 0; j < K - 1; j++) {
      const q = b + i * K + j;
      fl ? h.quad(q, q + 1, q + K + 1, q + K) : h.quad(q, q + K, q + K + 1, q + 1);
    }
  h.ao = 1;
}
function sealRun(h, [map, nrm, u0, u1, stations]) {
  if (!hi(h)) return !1;
  const L = 0.05,
    st = top(h) ? 0.004 : 0.02,
    n = Math.ceil((u1 - u0) / st),
    us = Array.from({ length: n + 1 }, (_, i) => lerp(u0, u1, i / n)),
    jog = (u) => {
      let j = 0;
      for (const s of stations) j = Math.max(j, ss(0.062, 0.033, Math.abs(u - s)));
      return j;
    },
    Z = 0.0056,
    land = [
      [-L - 0.0065, -0.001, -0.7, 0.7, 0.7],
      [-L - 0.001, Z - 0.0015, -0.7, 0.7, 1],
      [-L + 0.001, Z, -0.3, 1, 1],
      [-L + 0.003, Z, 0, 1, 1],
      [L - 0.003, Z, 0, 1, 1],
      [L - 0.001, Z, 0.3, 1, 1],
      [L + 0.001, Z - 0.0015, 0.7, 0.7, 1],
      [L + 0.0065, -0.001, 0.7, 0.7, 0.7],
    ];
  (use(h, 'steelD', u1 - u0, 0.1), ribbon(h, us, map, nrm, () => land, u0));
  const m = top(h) ? 16 : 6,
    bulb = [];
  for (let i = 0; i <= m; i++) {
    const a = PI - (i / m) * PI,
      x = Math.cos(a),
      y = Math.sin(a);
    bulb.push([x * 0.0062, Z + y * 0.006, x * 0.8, y + 0.3, 0.75 + 0.25 * y]);
  }
  for (const k of [-1, 1]) {
    const c = (u) => k * (0.022 + 0.014 * jog(u));
    (use(h, 'rubber', u1 - u0, 0.02),
      ribbon(
        h,
        us,
        map,
        nrm,
        (u) => {
          const o = c(u);
          return bulb.map((q) => [o + q[0], q[1], q[2], q[3], q[4]]);
        },
        u0,
      ),
      use(h, 'anod'));
    for (const e of [-1, 1])
      ribbon(
        h,
        us,
        map,
        nrm,
        (u) => {
          const o = c(u) + e * 0.0085;
          return [
            [o - 0.0022, Z, -0.6, 0.8, 0.8],
            [o - 0.0012, Z + 0.0025, -0.3, 1, 1],
            [o + 0.0012, Z + 0.0025, 0.3, 1, 1],
            [o + 0.0022, Z, 0.6, 0.8, 0.8],
          ];
        },
        u0,
      );
  }
  const at = (u, v, z) => on(map(u, v, z), nrm(u), sub(map(u + 0.01, 0, 0), map(u, 0, 0)));
  for (const s of stations)
    h.at(at(s, 0, Z), () => {
      (use(h, 'machD'),
        rev(
          h,
          [
            [0.019, 0, 0.7],
            [0.0185, 0.002],
            [0.016, 0.0035],
            [0, 0.0035],
          ],
          N(h, 12, 20, 48),
        ),
        nut(h, 0, 0, 0.0035, 0.01, 'mach', 'chrome', 'steelD'));
    });
  if (top(h)) {
    use(h, 'mach');
    for (let u = u0 + 0.03; u < u1 - 0.02; u += 0.05)
      stations.every((s) => Math.abs(s - u) > 0.08) && h.at(at(u, 0, Z), () => head(h, 0, 0, 0, 0.0045, 18));
  }
}
export { sealRun };
