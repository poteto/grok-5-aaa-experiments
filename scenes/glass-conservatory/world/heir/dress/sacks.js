import { noise, fbm, clamp, mix, ss } from '../../layout.js';
import { TAU, cmix, ck, sc3, surf, sheet, spline, tube, clod } from '../../gen/props-geo.js';
import { C, mk } from '../../gen/props-tools.js';
import { LOAM, soft, logn } from './goods.js';

const PI = Math.PI,
  sin = Math.sin,
  cos = Math.cos,
  abs = Math.abs;
const JUTE = [0.15, 0.11, 0.07];
const INKS = [
  [0.11, 0.04, 0.03],
  [0.055, 0.058, 0.07],
  [0.05, 0.045, 0.04],
];

function creases(list) {
  return (x, y) => {
    let h = 0;
    for (const [ax, ay, bx, by, w, d] of list) {
      const ex = bx - ax,
        ey = by - ay,
        l2 = ex * ex + ey * ey,
        t = ((x - ax) * ex + (y - ay) * ey) / l2;
      if (t < 0 || t > 1) continue;
      const s = ((x - ax) * -ey + (y - ay) * ex) / Math.sqrt(l2),
        q = s / w;
      if (q > 3 || q < -3) continue;
      const f = sin(PI * t);
      h += d * f * (-Math.exp(-q * q * 2.2) + 0.45 * Math.exp(-((q - 1.5) ** 2) * 1.5));
    }
    return h;
  };
}

function bands(lo, hi, stripes) {
  const out = [];
  let a = lo;
  for (const [c, w] of stripes) {
    out.push([a, c - w, 0], [c - w, c + w, 1]);
    a = c + w;
  }
  out.push([a, hi, 0]);
  return out;
}

export function lyingSack(rng, { L = 0.74, W = 0.46, H = 0.2, col = JUTE, ink, sag = 0 } = {}) {
  return mk((o) => {
    const sd = rng() * 40,
      dye = ink || rng.pick(INKS),
      hl = L / 2,
      hw = W / 2;
    const cr = [];
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        for (let i = 0; i < 3; i++) {
          const a = rng.range(0.25, 1.2),
            l = rng.range(0.1, 0.2),
            x = sx * (hl - 0.03),
            z = sz * (hw - 0.02 - i * 0.03);
          cr.push([x, z, x - sx * cos(a) * l, z - sz * sin(a) * l, rng.range(0.008, 0.013), rng.range(0.008, 0.016)]);
        }
    for (let i = 0; i < 6; i++) {
      const x = rng.range(-hl * 0.6, hl * 0.6),
        sz = i % 2 ? 1 : -1,
        l = rng.range(0.07, 0.13);
      cr.push([x, sz * hw, x + rng.range(-0.05, 0.05), sz * (hw - l), 0.01, rng.range(0.006, 0.012)]);
    }
    const crease = creases(cr);
    const plan = (u, v) => {
      const eu = abs(u),
        ev = abs(v);
      let x = u * hl * (1 - 0.07 * (1 - ev * ev)),
        z = v * hw * (1 - 0.1 * (1 - eu * eu));
      const ear = ss(0.75, 1, eu) * ss(0.7, 1, ev);
      x += Math.sign(u) * 0.035 * ear;
      z += Math.sign(v) * 0.025 * ear;
      return [x + 0.006 * sin(v * 5 + sd), z + 0.008 * sin(u * 4 + sd)];
    };
    const full = (u, v) => {
      const a = 1 - Math.pow(abs(u), 5),
        b = 1 - Math.pow(abs(v), 3.2);
      return Math.pow(Math.max(0, a * b), 0.5);
    };
    const seamY = (u, v) =>
      H * 0.36 * (1 - 0.5 * ss(0.6, 1, abs(u)) * ss(0.5, 1, abs(v))) - sag * ss(0.35, 1, abs(u)) ** 1.5;
    const top = (u, v, e = 0) => {
      const [x, z] = plan(u, v),
        f = full(u, v),
        y0 = seamY(u, v);
      const lump = (fbm(x * 4 + sd, z * 4, 3, 2) - 0.5) * 0.035 - 0.018 * Math.exp(-((x * x) / 0.02 + (z * z) / 0.015));
      return [x, y0 + (H - H * 0.36) * f + (lump + crease(x, z)) * ss(0, 0.5, f) + 0.004 + e, z];
    };
    const bot = (u, v) => {
      const [x, z] = plan(u, v),
        f = full(u, v),
        y0 = seamY(u, v);
      return [x, Math.max(sag ? -sag : 0, y0 - H * 0.5 * Math.min(1, f * 1.5)) - 0.004, z];
    };
    const shade = (u, v, p, c, dyed, under) => {
      const q = fbm(p[0] * 6 + sd, p[2] * 6 + p[1] * 5, 5, 2),
        g = noise(p[0] * 30 + sd, p[2] * 30, 7);
      let k = ck(col, (0.86 + 0.28 * q) * (0.94 + 0.12 * g));
      if (dyed) k = cmix(k, ck(dye, 0.8 + 0.5 * g), 0.7 + 0.2 * q);
      const edge = Math.max(abs(u), abs(v)),
        seam = ss(0.9, 1, edge),
        low = ss(0.07, 0, p[1] + (q - 0.5) * 0.05);
      const cv = under ? 0 : clamp(-crease(p[0], p[2]) / 0.012, 0, 1);
      k = cmix(ck(k, 1 - 0.3 * cv - 0.22 * seam), LOAM, (under ? 0.45 : 0.3) * low + 0.25 * ss(0.62, 0.8, q));
      sc3(c, k);
      c[3] = 1 - 0.35 * cv - 0.25 * seam;
      c[5] = clamp(0.6 * low + 0.35 * ss(0.6, 0.8, q), 0, 1);
    };
    const m = soft(o, 'hessian', col, rng, 0.15, 0, 0),
      nu = 40;
    for (const [a, b, dyed] of bands(-1, 1, [
      [-0.14, 0.07],
      [0.06, 0.03],
      [0.2, 0.03],
    ]))
      surf(
        m,
        nu,
        Math.max(1, Math.round((b - a) * 14)),
        (s, t) => {
          const u = s * 2 - 1,
            v = mix(a, b, t),
            p = top(u, v);
          return [...p, p[0], p[2]];
        },
        { up: [0, 1, 0], ck: 4, col: (s, t, p, c) => shade(s * 2 - 1, mix(a, b, t), p, c, dyed, false) },
      );
    surf(
      m,
      24,
      14,
      (s, t) => {
        const p = bot(s * 2 - 1, t * 2 - 1);
        return [...p, p[0], p[2]];
      },
      { up: [0, -1, 0], col: (s, t, p, c) => shade(s * 2 - 1, t * 2 - 1, p, c, 0, true) },
    );
    const rim = [];
    const R = 28;
    for (let i = 0; i < R; i++) rim.push([-1 + (2 * i) / R, -1]);
    for (let i = 0; i < R / 2; i++) rim.push([1, -1 + (4 * i) / R]);
    for (let i = 0; i < R; i++) rim.push([1 - (2 * i) / R, 1]);
    for (let i = 0; i <= R / 2; i++) rim.push([-1, 1 - (4 * i) / R]);
    m.col = ck(col, 0.72);
    tube(
      m,
      rim.map(([u, v]) => {
        const [x, z] = plan(u, v);
        return [x, seamY(u, v), z];
      }),
      0.007,
      5,
      { closed: true },
    );
    const tw = o.s('rope', [0.2, 0.16, 0.1], [0.2, 0, 0, rng()]);
    for (let i = 0; i < 16; i++) {
      const v = -0.92 + (i * 1.84) / 15,
        a = top(0.93, v, 0.002),
        b = top(1, v + 0.05, 0.004),
        c2 = bot(0.95, v + 0.08);
      c2[1] -= 0.003;
      tube(tw, [a, [b[0] + 0.008, b[1] - 0.004, b[2]], c2], 0.0028, 3);
    }
    const fm = soft(o, 'hessian', col, rng, 0.2, 0.1, 0);
    sheet(fm, 3, 16, (s, t) => top(mix(0.86, 1, s), t * 2 - 1, 0.007 + 0.004 * (1 - s)), 0.005, {
      up: [0, 1, 0],
      su: 0.05,
      sv: W,
      col: (s, t, p, c) => {
        shade(0.9, t * 2 - 1, p, c, 0, false);
        for (let i = 0; i < 3; i++) c[i] *= 0.85;
      },
    });
    return { top: H * 0.92, bake: { k: 1.2 } };
  });
}

export function standSack(rng, { W = 0.44, D = 0.3, H = 0.6, col = JUTE, ink, open = true, lean = 0.04 } = {}) {
  return mk((o) => {
    const sd = rng() * 40,
      dye = ink || rng.pick(INKS),
      A = W / 2,
      B = D / 2,
      per = 2 * (W + D);
    const body = open ? H : H * 0.78;
    const cr = [];
    for (let i = 0; i < 16; i++) {
      const s = rng() * per,
        y = rng.range(0.1, 0.6) * body,
        l = rng.range(0.2, 0.4) * body;
      cr.push([s, y, s + rng.range(-0.07, 0.07), y + l, rng.range(0.011, 0.016), rng.range(0.012, 0.02)]);
    }
    for (let i = 0; i < 7; i++) {
      const s = rng() * per,
        y = rng.range(0.06, 0.16),
        l = rng.range(0.12, 0.25);
      cr.push([s, y, s + l, y + rng.range(-0.03, 0.03), 0.011, rng.range(0.01, 0.016)]);
    }
    const crease = creases(cr);
    const shape = (t) => {
      let k =
        mix(0.86, 1.08, ss(0, 0.16, t)) *
        (1 + 0.04 * sin(PI * clamp(t * 1.6, 0, 1))) *
        (1 - (open ? 0.2 : 0.14) * ss(0.2, 1, t));
      if (!open) k *= mix(1, 0.24, Math.pow(ss(0.55, 1.0, t), 1.3));
      return k;
    };
    const pleat = (a) =>
      0.6 * sin(a * 7 + sd) + 0.4 * sin(a * 12 + sd * 2.3) + 0.5 * (noise(cos(a) * 3 + sd, sin(a) * 3, 9) - 0.5);
    const P = (s, t, e = 0) => {
      const a = s * TAU + PI / 2,
        c = cos(a),
        n = sin(a),
        k = shape(t),
        ex = mix(2.9, 2.2, ss(0.1, 0.9, t));
      const bx = Math.sign(c) * Math.pow(abs(c), 2 / ex),
        bz = Math.sign(n) * Math.pow(abs(n), 2 / ex);
      let y = t * body;
      const arc = s * per;
      const cv =
        crease(arc, y) * ss(0, 0.08, t) * (open ? 1 : ss(0.8, 0.6, t)) +
        (open ? 0 : 0.014 * pleat(a) * ss(0.5, 0.95, t));
      const lump = (noise(c * 1.5 + sd, n * 1.5 + t * 3, 4) - 0.5) * 0.04;
      const ear = ss(0.12, 0, t) * Math.pow(abs(c), 8) * 0.04;
      const rx = A * k + cv + lump + e + ear,
        rz = B * k * (1 + 0.12 * (1 - t)) + cv + lump + e;
      if (open) y += (0.022 * sin(a + sd) + 0.008 * sin(a * 3 + sd)) * t * t;
      return [bx * rx + lean * t * t, y, bz * rz];
    };
    const shade = (s, t, p, c, dyed, k0 = 1) => {
      const q = fbm(p[0] * 6 + sd + p[2] * 4, p[1] * 6, 5, 2),
        g = noise(s * 60 + sd, p[1] * 30, 7);
      let k = ck(col, (0.86 + 0.28 * q) * (0.94 + 0.12 * g) * k0);
      if (dyed) k = cmix(k, ck(dye, 0.8 + 0.5 * g), 0.7 + 0.2 * q);
      const cv = clamp(-crease(s * per, t * body) / 0.012, 0, 1),
        low = ss(0.13, 0, p[1] + (q - 0.5) * 0.08);
      const under = open ? ss(0.8, 1, t) : 0;
      sc3(c, cmix(ck(k, 1 - 0.3 * cv - 0.3 * under), LOAM, 0.55 * low + 0.25 * ss(0.62, 0.8, q)));
      c[3] = 1 - 0.35 * cv - 0.4 * under;
      c[5] = clamp(0.6 * low + 0.3 * ss(0.6, 0.8, q), 0, 1);
    };
    const m = soft(o, 'hessian', col, rng, 0.15, 0, 0),
      nv = 30;
    const stripes = [
      [0.93, 0.008],
      [0.965, 0.016],
      [0.43, 0.008],
      [0.465, 0.016],
    ].sort((a, b) => a[0] - b[0]);
    for (const [a, b, dyed] of bands(0, 1, stripes))
      surf(
        m,
        Math.max(1, Math.round((b - a) * 96)),
        nv,
        (u, v) => {
          const s = mix(a, b, u);
          return [...P(s, v), s * per, v * body];
        },
        { out: [0, body / 2, 0], ck: 4, col: (u, v, p, c) => shade(mix(a, b, u), v, p, c, dyed) },
      );
    surf(
      m,
      40,
      1,
      (u, v) => {
        const p = P(u, 0);
        return [p[0] * (1 - v), 0, p[2] * (1 - v)];
      },
      { up: [0, -1, 0] },
    );
    m.col = ck(col, 0.7);
    for (const s of [0.25, 0.75])
      tube(
        m,
        Array.from({ length: 21 }, (_, i) => P(s, 0.02 + (i / 20) * (open ? 0.85 : 0.9), 0.002)),
        0.006,
        5,
      );
    const fm = soft(o, 'hessian', col, rng, 0.2, 0.1, 0);
    if (open) {
      const N = 72,
        roll = 0.065;
      const prof = [
        [-0.01, -0.07],
        [-0.01, -0.005],
        [-0.005, 0.01],
        [0.006, 0.016],
        [0.018, 0.01],
        [0.024, -0.004],
        [0.026, -roll * 0.45],
        [0.022, -roll * 0.55],
        [0.027, -roll * 0.7],
        [0.028, -roll],
        [0.02, -roll - 0.008],
        [0.003, -roll - 0.005],
      ];
      surf(
        fm,
        N,
        prof.length - 1,
        (u, v, i, j) => {
          const [e, dy] = prof[j],
            a = u * TAU,
            w = 1 + 0.35 * sin(a * 2 + sd) + 0.15 * sin(a * 5 + sd * 2),
            tuck = j > 4 ? 0.004 * sin(a * 13 + sd) + 0.003 * sin(a * 23) : 0;
          const p = P(u, 1 - Math.max(0, -dy * w) / body, e * 0.8 * (0.85 + 0.15 * w) + tuck);
          return [p[0], P(u, 1)[1] + dy * w, p[2], u * per, v * 0.2];
        },
        {
          wrap: true,
          out: [lean, body - 0.04, 0],
          ck: 3,
          col: (u, v, p, c, i, j) => {
            shade(u, 0.6, p, c, 0, 1.08);
            const d = j === 0 ? 0.5 : j >= 10 ? 0.6 : j === 7 ? 0.75 : 1;
            for (let q = 0; q < 3; q++) c[q] *= d;
            c[3] = d;
            c[5] = 0.3;
          },
        },
      );
      const sm = o.s('soil', LOAM, [0, 0, 0.2, rng()], 1, 0);
      surf(
        sm,
        40,
        8,
        (u, v) => {
          const p = P(u, 1, -0.008),
            k = 1 - v,
            x = lean + (p[0] - lean) * k,
            z = p[2] * k;
          return [
            x,
            p[1] -
              0.03 +
              0.05 * ss(0, 0.9, v) -
              0.035 * Math.exp(-((x - 0.05) ** 2 + z * z) / 0.005) +
              0.02 * (noise(x * 28 + sd, z * 28, 2) - 0.5) * ss(0, 0.3, v),
            z,
            x,
            z,
          ];
        },
        {
          up: [0, 1, 0],
          wrap: true,
          col: (u, v, p, c) => {
            sc3(c, LOAM, 0.9 + 0.6 * noise(p[0] * 30, p[2] * 30));
            c[3] = mix(0.55, 1, ss(0, 0.3, v));
          },
        },
      );
      for (let i = 0; i < 22; i++) {
        const [x, z] = rng.inDisc();
        sm.col = ck(LOAM, rng.range(0.8, 1.5));
        clod(sm, [lean + x * A * 0.6, body + 0.005, z * B * 0.6], logn(rng, 0.012), i, 0.6, 5);
      }
      return { top: body + 0.02, soil: body, bake: { k: 1.2 } };
    }
    const neck = body,
      cx = lean;
    const top = (u, v) => {
      const a = u * TAU + PI / 2,
        pl = pleat(a),
        w = clamp((v - 0.25) / 0.75, 0, 1);
      if (v <= 0.25) {
        const p = P(u, 1),
          q = v / 0.25;
        return [mix(p[0], cx + cos(a) * 0.04, q), neck - 0.005 + q * (H - body) * 0.25, mix(p[2], sin(a) * 0.034, q)];
      }
      const r = mix(0.04, 0.085, Math.sqrt(w)) * (1 + (0.08 + 0.22 * w) * pl),
        fl = w * w;
      return [
        cx + cos(a) * r * (1 + 0.25 * w) + 0.04 * fl,
        neck - 0.005 + (H - body) * (0.25 + 0.75 * w) - 0.03 * fl * (1 + cos(a)) + 0.012 * w * sin(a * 3 + sd),
        sin(a) * r * (0.85 - 0.3 * w),
      ];
    };
    surf(fm, 66, 12, (u, v) => [...top(u, v), u * 0.5, v * 0.15], {
      wrap: true,
      out: [cx, neck + 0.05, 0],
      ck: 4,
      col: (u, v, p, c) => shade(u, 0.5, p, c, 0, 0.95),
    });
    const mid = top(0, 0.6),
      inner = [cx + 0.01, mid[1], 0];
    surf(
      fm,
      66,
      2,
      (u, v) => {
        const p = top(u, 1);
        return [mix(p[0], inner[0], v), mix(p[1], inner[1], v), mix(p[2], inner[2], v)];
      },
      {
        up: [0, 1, 0],
        col: (u, v, p, c) => {
          sc3(c, col, 0.5);
          c[3] = 0.5;
        },
      },
    );
    const tw = o.s('rope', ck(C.twine, 1.1), [0.2, 0, 0, rng()]),
      ty = neck + (H - body) * 0.25;
    tube(
      tw,
      Array.from({ length: 61 }, (_, i) => {
        const a = (i / 20) * TAU;
        return [cx + cos(a) * 0.046, ty + i * 0.0004, sin(a) * 0.038];
      }),
      0.006,
      5,
    );
    for (const s of [-1, 1])
      tube(
        tw,
        spline(
          [
            [cx + s * 0.01, ty, 0.04],
            [cx + s * 0.04, ty - 0.04, 0.08],
            [cx + s * 0.06, ty - 0.1, 0.12],
          ],
          0.02,
        ),
        0.004,
        4,
        { cap: true },
      );
    return { top: H, bake: { k: 1.2 } };
  });
}
