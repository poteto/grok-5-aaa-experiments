import {
  TAU,
  PI,
  sub,
  mul,
  madd,
  dot,
  dist,
  norm,
  lerp,
  lerp3,
  X,
  T,
  RX,
  RY,
  M,
  frameY,
  rrect,
  ccw,
  inset,
  fillet,
  frames,
} from './geo.js';
import { filletSec, extrude, ss } from './l2-frame-relief.js';
import {
  top,
  hi,
  N,
  on,
  use,
  turn,
  hexY,
  bolt,
  screw,
  thread,
  round,
  strip,
  cap,
  box2,
  slab,
  rbox,
  segs,
} from './l2-frame-kit.js';
import { H, beam, plateOf } from './l2-frame-parts.js';
import { assembly, emit } from './l2-frame-rec.js';
const flute = (s, circ) => {
  const p = circ / Math.max(1, Math.round(circ / 0.012)),
    f = Math.abs(((s / p) % 1) - 0.5);
  return 6e-4 * ss(0.3, 0.45, f);
};
function bar(h, [mat, r, y0, y1], op) {
  const c = Math.min(0.004, r * 0.12, (y1 - y0) * 0.2),
    circ = TAU * r,
    tot = 2 * (r - c) + 2 * c * Math.SQRT2 + (y1 - y0 - 2 * c),
    v0 = r - c + c * Math.SQRT2,
    nf = Math.max(1, Math.round(circ / 0.012)),
    n = top(h) ? nf * 8 : 32;
  (h.use(mat, circ, tot, 0), (h.tag = op.C.u[15]));
  const b = h.nv,
    L = y1 - y0 - 2 * c,
    m = top(h) ? Math.ceil(L / 0.05) : 1;
  for (let j = 0; j <= m; j++)
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU,
        u = (circ * i) / n,
        d = top(h) ? flute(u, circ) : 0,
        sl = top(h) ? (flute(u + 5e-4, circ) - flute(u - 5e-4 + circ, circ)) / 0.001 : 0,
        ca = Math.cos(a),
        sa = Math.sin(a),
        q = r - d;
      ((h.ao = 1 - d * 300),
        h.v(q * ca, y0 + c + (L * j) / m, q * sa, ca - sa * sl, 0, sa + ca * sl, u, v0 + (L * j) / m, -sa, 0, ca));
    }
  for (let j = 0; j < m; j++)
    for (let i = 0; i < n; i++) {
      const q = b + j * (n + 1) + i;
      h.quad(q, q + n + 1, q + n + 2, q + 1);
    }
  h.ao = 1;
}
function extrusion(h, mat, path, sec, o) {
  const bb = box2(sec),
    s = bb[2] - bb[0],
    w = s / 2,
    c = s * 0.1,
    q = s * 0.14,
    e = s * 0.16,
    u = s * 0.21,
    side = [
      [-w + c, -w],
      [-q, -w],
      [-q, -w + e * 0.35],
      [-u, -w + e * 0.5],
      [-u, -w + e],
      [u, -w + e],
      [u, -w + e * 0.5],
      [q, -w + e * 0.35],
      [q, -w],
    ],
    P = [];
  for (let k = 0; k < 4; k++)
    for (const [x, y] of side)
      P.push(
        [
          [x, y],
          [-y, x],
          [-x, -y],
          [y, -x],
        ][k],
      );
  const F = frames(path, o.up),
    L = F.L[1];
  (use(h, mat, L, s),
    extrude(
      h,
      filletSec(P, 0.0025, top(h) ? 5 : 1),
      path[0],
      F.t[0],
      F.b[0],
      F.n[0],
      L,
      (x, y) => 1 - 0.55 * ss(0.001, e, w - Math.max(Math.abs(x), Math.abs(y))),
    ));
  for (const k of [0, 1])
    h.ngon(mat, P, (p) => madd(madd(path[k], F.b[0], p[0]), F.n[0], p[1]), mul(F.t[0], k ? 1 : -1), F.b[0], h.sd);
}
const near = (a, b) => Math.abs(a - b) < 1e-4;
function saddle(h, mat, a, b, L, t = 0.004, arc = 1.25, drop = 0.012) {
  const n = N(h, 6, 16),
    m = N(h, 4, 8),
    sec = [];
  for (let i = 0; i <= n; i++) {
    const q = lerp(-arc, arc, i / n);
    sec.push([Math.sin(q) * a, -Math.cos(q) * b]);
  }
  for (let i = n; i >= 0; i--) {
    const q = lerp(-arc, arc, i / n),
      w = Math.cos(((q / arc) * PI) / 2);
    sec.push([Math.sin(q) * (a + t), -Math.cos(q) * (b + t) - drop * w * w * w]);
  }
  use(h, mat);
  const base = h.nv,
    K = sec.length,
    S = ccw(sec);
  for (let j = 0; j <= m; j++) {
    const u = (j / m) * 2 - 1,
      e = Math.pow(Math.abs(u), 3),
      x = (u * L) / 2;
    for (let i = 0; i <= K; i++) {
      const p = S[i % K],
        p0 = S[(i + K - 1) % K],
        p1 = S[(i + 1) % K],
        rr = Math.hypot(p[0] / a, p[1] / b),
        k = rr > 1.01 ? 1 + (rr - 1) * (1 - 0.6 * e) : 1,
        s = k / rr,
        nz = p1[1] - p0[1],
        ny = -(p1[0] - p0[0]),
        l = Math.hypot(nz, ny) || 1;
      ((h.ao = rr > 1.01 ? 1 : 0.6), h.v(x, p[1] * s, p[0] * s, u * e * 0.8, ny / l, nz / l, x, i * 0.004, 1, 0, 0));
    }
  }
  const W = K + 1;
  for (let j = 0; j < m; j++)
    for (let i = 0; i < K; i++) {
      const q = base + j * W + i;
      h.quad(q, q + W, q + W + 1, q + 1);
    }
  h.ao = 1;
}
function standoff(h, rr) {
  const n = N(h, 16, 36);
  h.at(RX(-PI / 2), () => {
    if ((slab(h, 'anod', rrect(0.13, 0.07, 0.012, N(h, 2, 5)), -0.004, 0.012, { bev: 0.003, back: !0 }), top(h))) {
      use(h, 'machD');
      const G0 = rrect(0.118, 0.058, 0.008, 8),
        G1 = rrect(0.114, 0.054, 0.006, 8);
      strip(h, G0, 0.0122, G1, 0.0122, 0.6, 0.6);
    }
    for (const k of [-1, 1]) for (const j of [-1, 1]) bolt(h, k * 0.05, j * 0.02, 0.012, 0.0065, 'machD', 'mach');
  });
  for (const s of [-1, 1])
    (rbox(h, 'anod', 0.06, 0.03, 0.008, 0, -0.016, s * 0.03, 0.002, null, { c: 0.002 }),
      h.at(on([0, -0.018, s * 0.034], [0, 0, s], X), () => {
        for (const k of [-1, 1]) screw(h, k * 0.016, 0, 0, 0.0055, 'machD', 0.8);
      }));
  turn(
    h,
    'anod',
    [
      [0.03, 0.011, 0.7],
      [0.03, 0.018],
      [0.027, 0.021],
      [0.024, 0.022, 0.8],
      [0.021, 0.028],
      [0.02, 0.034],
      [0.02, 0.04],
      [0.018, 0.042],
      [0.014, 0.043, 0.6],
    ],
    n,
    0.6,
  );
  for (const s of [-1, 1])
    h.at(RY(s > 0 ? 0 : PI), () => {
      const P = [
        [0.012, 0.011],
        [0.04, 0.011],
        [0.04, 0.015],
      ];
      for (let i = 1; i < 8; i++) {
        const t = i / 8,
          q = 1 - t;
        P.push([q * q * 0.04 + 2 * q * t * 0.024 + t * t * 0.018, q * q * 0.015 + 2 * q * t * 0.02 + t * t * 0.04]);
      }
      (P.push([0.018, 0.04], [0.012, 0.04]), slab(h, 'anod', P, -0.0035, 0.0035, { bev: 0.001, back: !0 }));
    });
  (hexY(h, 'machD', 0.019, 0.044, 0.057, 0.3, 0.012),
    turn(
      h,
      'mach',
      [
        [0.012, 0.057],
        [0.017, 0.057],
        [0.017, 0.06],
        [0.012, 0.06],
      ],
      n,
    ),
    thread(h, 'mach', 0.0138, 0.06, 0.08, N(h, 0.006, 0.004), { n: N(h, 12, 24), flat: !0 }),
    turn(
      h,
      'anod',
      [
        [0.012, 0.079, 0.6],
        [0.016, 0.08],
        [0.0165, 0.082],
        [0.0165, 0.09],
        [0.015, 0.1],
      ],
      n,
      0.6,
    ));
  const Y0 = 0.125 - rr - 0.004,
    W = [
      [-0.016, 0.084],
      [0.016, 0.084],
    ];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8,
      q = 1 - t;
    W.push([
      q * q * 0.018 + 2 * q * t * 0.03 + t * t * 0.062,
      q * q * 0.086 + 2 * q * t * (Y0 - 0.004) + t * t * (Y0 - 0.002),
    ]);
  }
  W.push([0.064, Y0 + 0.006], [-0.064, Y0 + 0.006]);
  for (let i = 8; i >= 0; i--) {
    const t = i / 8,
      q = 1 - t;
    W.push([
      -(q * q * 0.018 + 2 * q * t * 0.03 + t * t * 0.062),
      q * q * 0.086 + 2 * q * t * (Y0 - 0.004) + t * t * (Y0 - 0.002),
    ]);
  }
  slab(h, 'anod', W, -0.007, 0.007, { bev: 0.0015, back: !0 });
  for (const k of [-1, 1])
    h.at(M(T(0, 0, k * 0.007), RY(k > 0 ? 0 : PI)), () => {
      for (const s of [-1, 1])
        (use(h, 'machD'),
          cap(
            h,
            round(
              [
                [s * 0.022, Y0 - 0.007],
                [s * 0.046, Y0 - 0.001],
                [s * 0.022, Y0 - 0.001],
              ],
              0.0015,
              2,
            ),
            3e-4,
            0.6,
          ));
      screw(h, 0, 0.093, 0.0095, 0.0045, 'mach', 0.6);
    });
  h.at(T(0, 0.125, 0), () => {
    (saddle(h, 'anod', rr, rr, 0.14, 0.005, 1.35, 0.008),
      h.at(M(T(0, -rr - 0.004, 0), RX(-PI / 2)), () => {
        const P = round(
          [
            [-0.07, -0.012],
            [-0.03, -0.016],
            [-0.026, -0.042],
            [0.026, -0.042],
            [0.03, -0.016],
            [0.07, -0.012],
            [0.07, 0.012],
            [0.03, 0.016],
            [0.026, 0.042],
            [-0.026, 0.042],
            [-0.03, 0.016],
            [-0.07, 0.012],
          ],
          0.006,
          N(h, 1, 3),
        );
        slab(h, 'anod', P, -0.012, 0.006, { bev: 0.003, back: !0 });
        for (const s of [-1, 1]) screw(h, 0, s * 0.031, 0.006, 0.0075, 'machD', 0.6);
      }));
  });
}
function grip(h, a, b, up, r, off, op) {
  const d = norm(sub(b, a)),
    sp = Math.min(0.05, off * 0.5),
    pts = [madd(madd(a, up, -off), d, -sp), a, b, madd(madd(b, up, -off), d, sp)],
    path = fillet(pts, Math.min(0.035, off * 0.5), N(h, 6, 16)),
    F = frames(path, up),
    L = F.L[path.length - 1],
    n = N(h, 16, 32, 72),
    tube = op.k === 'tube',
    C = op.C.u,
    ew = op.ew,
    eh = op.eh;
  (h.use(op.a[0], tube ? ew : L, tube ? eh : TAU * r, 0), (h.tag = C[15]));
  const base = h.nv,
    circ = tube ? eh : TAU * r,
    len0 = tube ? ew : L;
  for (let i = 0; i < path.length; i++) {
    const p = path[i],
      t = F.t[i],
      nn = F.n[i],
      s = F.b[i];
    for (let k = 0; k <= n; k++) {
      const q = (k / n) * TAU,
        c = Math.cos(q),
        e = Math.sin(q),
        fl = top(h) ? 1 - flute((circ * k) / n, circ) / r : 1,
        A = c * r * 0.72 * fl,
        B = e * r * 1.15 * fl,
        na = c / 0.72,
        nb = e / 1.15;
      h.v(
        p[0] + nn[0] * A + s[0] * B,
        p[1] + nn[1] * A + s[1] * B,
        p[2] + nn[2] * A + s[2] * B,
        nn[0] * na + s[0] * nb,
        nn[1] * na + s[1] * nb,
        nn[2] * na + s[2] * nb,
        (F.L[i] / L) * len0,
        (circ * k) / n,
        t[0],
        t[1],
        t[2],
      );
    }
  }
  for (let i = 0; i < path.length - 1; i++)
    for (let k = 0; k < n; k++) {
      const q = base + i * (n + 1) + k;
      h.quad(q, q + 1, q + n + 2, q + n + 1);
    }
}
function handrail(h, [a, b, upv, o], op) {
  const r = o.r ?? 0.016,
    off = o.off ?? 0.07,
    L = dist(a, b),
    d = norm(sub(b, a)),
    u = norm(madd(upv, d, -dot(upv, d))),
    oval = r >= 0.016 && L > 0.4 && o.ends !== !1,
    n = Math.max(1, Math.ceil(L / (o.span || 1) - 0.05)),
    sp = Math.min(0.05, off * 0.5),
    post = o.post || 'anod';
  for (const k of op.kids || [])
    !hi(h) && (k.k === 'tube' || k.k === 'sweep' || k.k === 'pipe')
      ? emit(h, k.C)
      : oval && (k.k === 'tube' || k.k === 'sweep')
        ? ((h.m = k.m), (h.flip = k.flip), (h.remap = k.remap), grip(h, a, b, u, r, off, k))
        : k.k === 'pipe'
          ? ((h.m = k.m),
            (h.flip = k.flip),
            (h.sd = k.seed),
            h.tube(k.a[0], fillet(k.a[1], k.a[3], N(h, 10, 18)), k.a[2], N(h, 16, 32), { seed: k.seed }))
          : k.k === 'raw' && emit(h, k.C);
  ((h.m = op.m), (h.flip = op.flip), (h.remap = op.remap), (h.sd = op.seed));
  for (let i = 0; i <= n; i++) {
    const p = lerp3(a, b, i / n),
      end = i === 0 || i === n,
      f = madd(p, u, -off),
      q = oval && end ? madd(f, d, (i ? 1 : -1) * sp) : f;
    h.at(frameY(u, q, d), () => {
      if (
        (h.at(RX(-PI / 2), () => {
          slab(h, post, rrect(0.094, 0.052, 0.014, N(h, 2, 5)), 0, 0.012, { bev: 0.0025 });
          for (const s of [-1, 1]) bolt(h, s * 0.035, 0, 0.012, 0.0062, 'mach');
        }),
        !end)
      ) {
        const s = segs(h, r, 16);
        (turn(
          h,
          post,
          [
            [r * 1.4, 0.011, 0.7],
            [r * 1.3, 0.016],
            [r * 0.95, 0.028],
            [r * 0.75, 0.036],
            [r * 0.75, off - r * 1.6],
            [r * 0.9, off - r],
          ],
          s,
        ),
          hexY(h, 'machD', r * 1.08, 0.03, 0.04, 0.2, r * 0.7),
          h.at(T(0, off, 0), () =>
            saddle(h, post, oval ? r * 1.15 : r, oval ? r * 0.72 : r, 0.055, 0.0035, 1.3, 0.01),
          ));
      }
    });
  }
}
const R = {
    ...H,
    whole: new Set([...H.whole, 'handrail', 'standoff']),
    handrail: (h, a, op) => (hi(h) ? handrail(h, a, op) : !1),
    standoff: (h, [rr]) => standoff(h, rr),
    bar,
    cyl: (h, a, op) => (op.tag === 'bar' ? bar(h, a, op) : H.cyl(h, a, op)),
    sweep: (h, a, op) => {
      const [mat, path, sec, o = {}] = a;
      if (sec.length === 24 && path.length === 2) return hi(h) ? extrusion(h, mat, path, sec, o) : !1;
      if (path.length === 2 && (sec.length === 8 || sec.length === 4) && /^(steelD|machD|mach|anod|worn)$/.test(mat)) {
        const L = dist(path[0], path[1]);
        return hi(h)
          ? beam(h, mat, path, sec, o, (f) =>
              hi(h) && f.a === 1 && L > 0.5 && f.h > 0.018
                ? {
                    R: [0.2, f.h * 0.22, f.w - 0.12, f.h * 0.78],
                    nx: Math.max(1, Math.round((f.w - 0.32) / 0.14)),
                    ny: 1,
                    d: 0.006,
                    web: 0.016,
                    rad: f.h * 0.25,
                    ao: 0.5,
                    floor: 'dark',
                  }
                : null,
            )
          : !1;
      }
      return H.sweep(h, a, op);
    },
    29: (h, a, op) => (hi(h) && a[5].mat === 'steelD' && a[3] > 0.06 && a[4] < 0.03 ? void 0 : H[29](h, a, op)),
    44: (h, a, op) => {
      const [mat, x, y, z, w, hh, d] = a;
      if (hi(h) && mat === 'anod' && near(w, 0.03) && near(hh, 0.022)) {
        (slab(h, mat, rrect(0.044, 0.04, 0.008, N(h, 1, 3), x, y), z + 0.004, z + d + 0.004, { bev: 0.002, back: !0 }),
          bolt(h, x, y, z + d + 0.004, 0.0075, 'machD', 'mach'));
        return;
      }
      return H[44](h, a, op);
    },
    box: (h, a, op) =>
      op.tag === 'rail' && a[0] === 'anod' && near(a[1], 0.05) && near(a[2], 0.05) && near(a[3], 0.05)
        ? void 0
        : H.box(h, a, op),
    plate: (h, a, op) => {
      const [mat, pts, z0, z1, bev] = a;
      return hi(h) && pts.length === 6 && mat === 'anod'
        ? plateOf(h, mat, pts, z0, z1, bev, { r: 0.01, pocket: round(inset(ccw(pts), 0.045), 0.006, 3), depth: 0.005 })
        : H.plate(h, a, op);
    },
  },
  rails = (g, name, fn) => assembly(g, name, fn, R, { error: [0.0014], size: 1.6, max: 8e3, gap: 4e3 });
export { R, rails };
