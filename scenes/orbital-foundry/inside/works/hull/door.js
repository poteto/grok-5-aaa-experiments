import { H, D2R, P, N, S3 } from './spec.js';
import { G, M, lerp, onHull, norm, add, mul } from './kit.js';
const D = H.door,
  DA = D.az * D2R,
  DH = D.half * D2R,
  R = H.R;
const m2a = (m) => m / R;
/*                                                            */
function hug(k, m, a0, a1, y0, y1, o0, o1) {
  const nu = Math.max(1, Math.ceil((a1 - a0) / (3 * D2R))),
    nv = Math.max(1, Math.ceil((y1 - y0) / 0.4));
  const A = (u) => lerp(a0, a1, u),
    Y = (v) => lerp(y0, y1, v);
  const face = (o, s) =>
    k.patch(m, nu, nv, (u, v) => {
      const a = A(u),
        y = Y(v),
        n = N(a, y);
      return [...S3(a, y, o), n[0] * s, n[1] * s, n[2] * s, a * R, y];
    });
  face(o1, 1);
  for (const [y, s] of [
    [y0, -1],
    [y1, 1],
  ])
    k.patch(m, nu, 1, (u, v) => {
      const a = A(u);
      return [...S3(a, y, lerp(o0, o1, v)), 0, s, 0, a * R, v * 0.1];
    });
  for (const [a, s] of [
    [a0, -1],
    [a1, 1],
  ])
    k.patch(m, nv, 1, (u, v) => {
      const y = Y(u);
      return [...S3(a, y, lerp(o0, o1, v)), Math.cos(a) * s, 0, -Math.sin(a) * s, y, v * 0.1];
    });
}
/*                                                                  */
function panel(k, m, edge, a0, a1, y0, y1, o, c) {
  const nu = Math.ceil((a1 - a0) / (2.5 * D2R)),
    nv = Math.ceil((y1 - y0) / 0.4),
    ca = m2a(c);
  const A = (u) => lerp(a0 + ca, a1 - ca, u),
    Y = (v) => lerp(y0 + c, y1 - c, v);
  k.patch(m, nu, nv, (u, v) => {
    const a = A(u),
      y = Y(v);
    return [...S3(a, y, o), ...N(a, y), a * R, y];
  });
  const side = (n, f) =>
    k.patch(edge, n, 1, (u, v) => {
      const [a, y, d] = f(u, v),
        nn = norm(add(N(a, y), mul(d, 0.6)));
      return [...S3(a, y, lerp(o, -0.005, v)), ...nn, a * R + y, v * 0.1];
    });
  for (const [y, s] of [
    [y0 + c, -1],
    [y1 - c, 1],
  ])
    side(nu, (u, v) => [lerp(a0 + ca - ca * v, a1 - ca + ca * v, u), y + s * c * v, [0, s, 0]]);
  for (const [a, s] of [
    [a0 + ca, -1],
    [a1 - ca, 1],
  ])
    side(nv, (u, v) => [
      a + s * ca * v,
      lerp(y0 + c - c * v, y1 - c + c * v, u),
      [Math.cos(a) * s, 0, -Math.sin(a) * s],
    ]);
}
/*                                                                                                                 */
function sweep(k, m, sec) {
  const a0 = DA - DH,
    a1 = DA + DH,
    n = 24;
  const path = [];
  const side = (f, c) => {
    for (let i = 0; i < c; i++) path.push((o) => f(i / c, o));
  };
  const X = (o) => m2a(o);
  side((t, o) => [lerp(a0 - X(o), a1 + X(o), t), D.y0 - o, [0, -1, 0]], n);
  side((t, o) => [a1 + X(o), lerp(D.y0 - o, D.y1 + o, t), null], 1);
  side((t, o) => [lerp(a1 + X(o), a0 - X(o), t), D.y1 + o, [0, 1, 0]], n);
  side((t, o) => [a0 - X(o), lerp(D.y1 + o, D.y0 - o, t), null], 1);
  path.push(path[0]);
  const dirAt = (i) => {
    const [a, , d] = path[i](0);
    return d || (i === n ? [Math.cos(a), 0, -Math.sin(a)] : [-Math.cos(a), 0, Math.sin(a)]);
  };
  for (let s = 0; s + 1 < sec.length; s++) {
    const [o0, h0] = sec[s],
      [o1, h1] = sec[s + 1],
      l = Math.hypot(o1 - o0, h1 - h0) || 1,
      no = -(h1 - h0) / l,
      nh = (o1 - o0) / l;
    for (const [i0, i1] of [
      [0, n],
      [n, n + 1],
      [n + 1, 2 * n + 1],
      [2 * n + 1, 2 * n + 2],
    ]) {
      const d = dirAt(i0);
      k.patch(m, i1 - i0, 1, (u, v, i) => {
        const [a, y] = path[i0 + i](lerp(o0, o1, v)),
          h = lerp(h0, h1, v);
        return [
          ...P(a, R + h, y),
          Math.sin(a) * nh + d[0] * no,
          d[1] * no,
          Math.cos(a) * nh + d[2] * no,
          a * R + y,
          lerp(o0, o1, v) + h,
        ];
      });
    }
  }
}
export function door(k) {
  const a0 = DA - DH,
    a1 = DA + DH;
  const fw = 0.18,
    fr1 = R + 0.03;
  const fh = fr1 - R;
  sweep(k, 'steel', [
    [0.02, -0.01],
    [0.02, fh - 0.008],
    [0.028, fh],
    [fw - 0.012, fh],
    [fw, fh - 0.012],
    [fw, 0],
  ]);
  for (const [s0, s1] of [
    [0.045, 0.075],
    [0.11, 0.13],
  ])
    sweep(k, 'seal', [
      [s0, fh],
      [s0 + 0.004, fh + 0.01],
      [s1 - 0.004, fh + 0.01],
      [s1, fh],
    ]);
  sweep(k, 'doubler', [
    [fw, 0.008],
    [0.485, 0.008],
    [0.5, -0.002],
  ]);
  const bolt = (a, y) =>
    k.on(P(a, R + 0.008, y), [Math.sin(a), 0, Math.cos(a)], () => k.cyl('dull', 0.011, 0, 0.008, 6));
  const nb = 24,
    bo = 0.3;
  for (let i = 0; i <= nb; i++) {
    const a = lerp(a0 - m2a(bo), a1 + m2a(bo), i / nb);
    bolt(a, D.y0 - bo);
    bolt(a, D.y1 + bo);
  }
  for (let i = 1; i < nb; i++) {
    const y = lerp(D.y0 - bo, D.y1 + bo, i / nb);
    bolt(a0 - m2a(bo), y);
    bolt(a1 + m2a(bo), y);
  }
  const keeper = (a, y, rot) =>
    k.at(M(onHull(a, y, 0.008), G.RZ(rot)), () => {
      k.box('dull', 0.13, 0.06, 0.008, [0, 0, 0.004], 0.003);
      k.box('void', 0.09, 0.026, 0.002, [0, 0, 0.0085], 0);
      k.box('steel', 0.09, 0.012, 0.012, [0, 0, 0.013], 0.003);
    });
  for (const t of [0.15, 0.38, 0.62, 0.85]) {
    keeper(a0 - m2a(0.235), lerp(D.y0, D.y1, t), Math.PI / 2);
    keeper(a1 + m2a(0.235), lerp(D.y0, D.y1, t), Math.PI / 2);
  }
  for (const t of [0.12, 0.5, 0.88]) keeper(lerp(a0, a1, t), D.y1 + 0.235, 0);
  const e = 0.12,
    ea = m2a(e),
    o = 0.07;
  const b0 = a0 - ea,
    b1 = a1 + ea,
    hgt = D.y1 - D.y0 + 2 * e;
  const y0 = D.y1 + D.gap,
    y1 = y0 + hgt;
  const go = 0.44,
    ga = [a0 - m2a(go), a1 + m2a(go)];
  const gy0 = D.y0 - e - 0.1,
    gy1 = y1 + 0.1;
  for (const a of ga) {
    hug(k, 'doubler', a - m2a(0.06), a + m2a(0.06), D.y1 + 0.48, gy1, -0.005, 0.008);
    hug(k, 'gun', a - m2a(0.03), a + m2a(0.03), gy0, gy1, 0.008, 0.016);
    hug(k, 'dull', a - m2a(0.014), a + m2a(0.014), gy0, gy1, 0.016, 0.042);
    for (const y of [gy0, gy1]) k.at(onHull(a, y), () => k.box('dull', 0.09, 0.08, 0.07, [0, 0, 0.035]));
  }
  panel(k, 'door', 'doubler', b0, b1, y0, y1, o, 0.05);
  const reach = go - e + 0.16;
  for (const [s, a] of [
    [-1, ga[0]],
    [1, ga[1]],
  ])
    for (const y of [y0 + 0.45, y1 - 0.45]) {
      k.at(onHull(a, y), () => {
        k.box('dull', 0.1, 0.3, 0.06, [0, 0, 0.06]);
        k.box('gun', 0.06, 0.2, 0.012, [0, 0, 0.095], 0);
        const x = -s,
          z0 = 0.055,
          z1 = 0.085,
          sag = (u) => (u * u) / (2 * R);
        const P4 = [
          [0.03, 0.1],
          [reach, 0.05],
          [reach, -0.05],
          [0.03, -0.1],
        ].map(([u, v]) => [x * u, v]);
        k.poly(
          'dull',
          P4.map(([u, v]) => [u, v, z1 - sag(u)]),
          [0, 0, 1],
        );
        k.poly(
          'dull',
          P4.map(([u, v]) => [u, v, z0 - sag(u)]),
          [0, 0, -1],
        );
        for (let i = 0; i < 4; i++) {
          const p = P4[i],
            q = P4[(i + 1) % 4],
            c = [(x * reach) / 2, 0];
          k.quad(
            'dull',
            [p[0], p[1], z0 - sag(p[0])],
            [q[0], q[1], z0 - sag(q[0])],
            [q[0], q[1], z1 - sag(q[0])],
            [p[0], p[1], z1 - sag(p[0])],
            [(p[0] + q[0]) / 2 - c[0], (p[1] + q[1]) / 2, 0],
          );
        }
        for (const v of [-0.1, 0.1]) k.on([0, v, 0.09], [0, 0, 1], () => k.cyl('gun', 0.012, 0, 0.01, 6));
      });
    }
}
