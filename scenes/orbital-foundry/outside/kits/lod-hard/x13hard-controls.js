const TAU = Math.PI * 2;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => mul(a, 1 / (Math.hypot(...a) || 1));
/*                                                                */
function rr(w, h, r, n) {
  r = Math.min(r, w / 2 - 1e-5, h / 2 - 1e-5);
  const o = [];
  for (let k = 0; k < 4; k++) {
    const sx = k === 0 || k === 3 ? 1 : -1,
      sy = k < 2 ? 1 : -1;
    for (let i = 0; i <= n; i++) {
      const a = ((k + i / n) * Math.PI) / 2,
        c = Math.cos(a),
        s = Math.sin(a);
      o.push([sx * (w / 2 - r) + c * r, sy * (h / 2 - r) + s * r, c, s]);
    }
  }
  return o;
}
const circ = (r, n, f) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * TAU,
      c = Math.cos(a),
      s = Math.sin(a),
      q = r - (f ? f(a) : 0);
    return [c * q, s * q, c, s];
  });
/*                                                              */
function face(K, o, u, n, hi) {
  const v = cross(n, u),
    P = (a, b, w) => add(add(add(o, mul(u, a)), mul(v, b)), mul(n, w)),
    N = (a, b, w) => norm(add(add(mul(u, a), mul(v, b)), mul(n, w)));
  const F = {
    P,
    n,
    u,
    v,
    /*                                                            */
    solid(m, O, cu, cv, w0, w1, b = 0.0008, { rot = 0, ao = 0.55, cap = true, dish = 0 } = {}) {
      const c = Math.cos(rot),
        s = Math.sin(rot),
        R = (x, y) => [x * c - y * s, x * s + y * c],
        L = O.length;
      b = Math.min(b, (w1 - w0) * 0.8);
      const rows = [
          [0, w0, 0, ao],
          [0, w1 - b, 0, 0.9],
        ],
        nb = hi ? 2 : 1;
      for (let i = 1; i <= nb; i++) {
        const t = ((i / nb) * Math.PI) / 2;
        rows.push([b * (1 - Math.cos(t)), w1 - b + b * Math.sin(t), t, 1]);
      }
      K.grid(m, L, rows.length - 1, (i, j) => {
        const q = O[i % L],
          [ins, w, t, A] = rows[j],
          [x, y] = R(q[0] - q[2] * ins, q[1] - q[3] * ins),
          [nx, ny] = R(q[2], q[3]);
        return [
          P(cu + x, cv + y, w),
          N(nx * Math.cos(t), ny * Math.cos(t), Math.sin(t)),
          i * 0.002,
          w,
          A,
          (1 - A) * 1.5,
        ];
      });
      const ks = dish ? [1, 0.6, 0] : [1, 0];
      if (cap)
        K.grid(m, L, ks.length - 1, (i, j) => {
          const q = O[i % L],
            k = ks[j],
            [x, y] = R((q[0] - q[2] * b) * k, (q[1] - q[3] * b) * k),
            [nx, ny] = R(q[2], q[3]),
            tl = dish ? -0.35 * k : 0;
          return [P(cu + x, cv + y, w1 - dish * (1 - k * k)), N(nx * tl, ny * tl, 1), x, y, 1, 0];
        });
    },
    box(m, cu, cv, w, h, r, w0, w1, b, o) {
      F.solid(m, rr(w, h, r, hi ? 3 : 2), cu, cv, w0, w1, b, o);
    },
    disc(m, cu, cv, r, w0, w1, b, o = {}) {
      F.solid(m, circ(r, o.n || (hi ? 24 : 12), o.f), cu, cv, w0, w1, b, o);
    },
    /*                                               */
    frame(m, cu, cv, w, h, r, t, w0, w1) {
      const n = hi ? 4 : 2,
        A = rr(w, h, r, n),
        B = rr(w - 2 * t, h - 2 * t, Math.max(0.0005, r - t), n),
        b = Math.min(t * 0.35, 0.0008);
      const rows = [
        [A, 0, w0, 1, 0, 0.5],
        [A, 0, w1 - b, 1, 0.2, 0.9],
        [A, b, w1, 0.3, 1, 1],
        [B, -b, w1, -0.3, 1, 1],
        [B, 0, w1 - b, -1, 0.2, 0.85],
        [B, 0, w0, -1, 0, 0.5],
      ];
      K.grid(m, A.length, rows.length - 1, (i, j) => {
        const [O, ins, ww, kr, ku, ao] = rows[j],
          q = O[i % A.length];
        return [
          P(cu + q[0] - q[2] * ins, cv + q[1] - q[3] * ins, ww),
          N(q[2] * kr, q[3] * kr, ku),
          i * 0.002,
          ww,
          ao,
          (1 - ao) * 1.5,
        ];
      });
    },
    /*                                                                                                 */
    lathe(m, cu, cv, prof, n = hi ? 18 : 10) {
      K.grid(m, n, prof.length - 1, (i, j) => {
        const a = ((i % n) / n) * TAU,
          [r, w, ao = 1] = prof[j],
          p0 = prof[Math.max(0, j - 1)],
          p1 = prof[Math.min(prof.length - 1, j + 1)];
        const dr = p1[0] - p0[0],
          dw = p1[1] - p0[1],
          l = Math.hypot(dr, dw) || 1,
          c = Math.cos(a),
          s = Math.sin(a);
        return [P(cu + r * c, cv + r * s, w), N((c * dw) / l, (s * dw) / l, -dr / l), a * r, w, ao, (1 - ao) * 1.5];
      });
    },
    screw(cu, cv, w, r = 0.0016) {
      F.lathe(
        'steel',
        cu,
        cv,
        [
          [r, w, 0.6],
          [r, w + r * 0.5],
          [r * 0.8, w + r * 0.7],
          [r * 0.5, w + r * 0.7],
        ],
        hi ? 10 : 6,
      );
      F.disc('black', cu, cv, r * 0.5, w, w + r * 0.55, 0.0001, { n: 6 });
    },
  };
  return F;
}

const radial = (K, a, r, y, hi) => {
  const n = [Math.cos(a), 0, Math.sin(a)];
  return face(K, [n[0] * r, y, n[2] * r], [n[2], 0, -n[0]], n, hi);
};
/*                                                                        */
export function x13hardRatchet(K, hi) {
  const F = face(K, [0, 0, 0], [1, 0, 0], [0, 1, 0], hi),
    r = 0.0325;
  F.lathe(
    'anod',
    0,
    0,
    [
      [0.027, 0.1405, 0.5],
      [r - 0.0012, 0.1405, 0.6],
      [r, 0.1417],
      [r, 0.1523],
      [r - 0.0015, 0.1538],
      [0.027, 0.1538, 0.6],
    ],
    hi ? 56 : 28,
  );
  for (let i = 0; i < 6; i++)
    radial(K, (i / 6) * TAU + 0.26, r, 0.147, hi).box('steel', 0, 0, 0.007, 0.01, 0.0025, -0.0015, 0.0022, 0.001);
}
/*                                                                                  */
export function x13hardMarks(k, which, r, y) {
  const at = (a, yy, d) => [(r + d) * Math.cos(a), yy, (r + d) * Math.sin(a)],
    up = [0, -1, 0];
  if (which === 'mode')
    ['A', 'B', 'CAL', 'A', 'B', 'CAL'].forEach((t, i) => {
      const a = (i / 6) * TAU + 0.785;
      k.text('black', t, at(a, y, t.length > 1 ? 0 : -0.0004), [Math.cos(a), 0, Math.sin(a)], 0.0056, up, 0.22);
    });
  else
    ['CW', 'MTR', 'CCW', 'CW', 'MTR', 'CCW'].forEach((t, i) => {
      const a = ((i + 0.5) / 6) * TAU + 0.26;
      k.text('paint', t, at(a, y, 0.0001), [Math.cos(a), 0, Math.sin(a)], 0.005, up, 0.22);
    });
}
/*                                                                                  */
export function x13hardRelease(K, e, hi) {
  const F = face(K, [e * 0.0285, -0.088, 0.02], [0, 0, 1], [e, 0, 0], hi);
  F.box('black', 0, 0, 0.03, 0.0105, 0.004, -0.001, 0.0004, 0.0002);
  F.frame('anod', 0, 0, 0.032, 0.0115, 0.0045, 0.0018, -0.001, 0.0022);
  F.box('steel', 0, 0, 0.026, 0.0068, 0.003, 0, 0.0026, 0.001, { dish: 0.0005 });
  for (const i of [-1, 0, 1]) F.box('black', i * 0.005, 0, 0.0018, 0.004, 0.0006, 0.0018, 0.0027, 0.0002);
}
