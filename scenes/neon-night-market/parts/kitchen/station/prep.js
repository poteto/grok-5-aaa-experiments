import { VF, hex, mix } from '../../../core/mesh.js';
import { MAT } from '../geo.js';

const TAU = Math.PI * 2;
const col = (c) => (typeof c === 'string' ? hex(c) : c);

export function prep(M, R) {
  const s = (m, c, q) => M.s(MAT[m], c, q);
  const jit = (c, k = 0.15) => {
    const f = 1 + (R() - 0.5) * 2 * k;
    return col(c).map((v) => v * f);
  };
  const raw = (c, wet = 0.5, k = 0.18) => {
    const q = jit(c, k),
      l = q[0] * 0.3 + q[1] * 0.6 + q[2] * 0.1;
    s(
      'raw',
      q.map((v) => (l + (v - l) * 0.8) * 0.62),
      { wet: wet * 0.7 },
    );
  };
  const shade = (v0, f) => {
    for (let i = v0; i < M.nv; i++) {
      const o = i * VF,
        k = f(M.v[o], M.v[o + 1], M.v[o + 2]);
      M.v[o + 8] *= k;
      M.v[o + 9] *= k;
      M.v[o + 10] *= k;
    }
  };
  const place = (p, tilt = 0.5) => M.at(p, R() * TAU, R.r(-tilt, tilt), R.r(-tilt, tilt));
  const P = {
    scallion(k = 1) {
      const L = R.r(0.03, 0.05) * k,
        r = R.r(0.0035, 0.005) * k,
        w = R();
      const c = w < 0.3 ? '#b8c49a' : w < 0.55 ? '#7f9a4a' : R.pick(['#3f6a1e', '#4d7a26', '#355c1a']);
      raw(c, 0.6);
      const b = R.r(-0.004, 0.004);
      M.tube(
        [
          [-L / 2, 0, 0],
          [0, b, 0],
          [L / 2, 0, b],
        ],
        r,
        7,
        true,
      );
      raw('#c9d2a8', 0.6, 0.1);
      M.tube(
        [
          [L / 2 - 0.0005, 0, b],
          [L / 2 + 0.0006, 0, b],
        ],
        r * 0.6,
        6,
        true,
      );
    },
    ring(k = 1) {
      const r = R.r(0.005, 0.008) * k,
        p = [];
      for (let i = 0; i <= 10; i++) {
        const a = (i / 10) * TAU;
        p.push([Math.cos(a) * r, 0, Math.sin(a) * r]);
      }
      raw(R.pick(['#4d7a26', '#6f8f3a', '#a8b880']), 0.6);
      M.tube(p, 0.0018 * k, 5);
    },
    chili(k = 1) {
      const r = R.r(0.007, 0.01) * k,
        p = [],
        a0 = R() * 2,
        arc = R() < 0.3 ? 4.5 : TAU;
      for (let i = 0; i <= 12; i++) {
        const a = a0 + (i / 12) * arc;
        p.push([Math.cos(a) * r * 1.25, 0, Math.sin(a) * r]);
      }
      raw(R.pick(['#8a2414', '#7a1e12', '#96301c']), 0.9);
      M.tube(p, 0.0026 * k, 6, arc < TAU);
      if (R() < 0.6) {
        raw('#c8a860', 0.5);
        for (let i = 0; i < 3; i++)
          M.sphere(R.r(-0.3, 0.3) * r, 0, R.r(-0.3, 0.3) * r, 0.0018 * k, 0.001 * k, 0.0015 * k, 5);
      }
    },
    pod(k = 1) {
      const L = R.r(0.05, 0.075) * k,
        b = R.r(0.004, 0.012) * k,
        p = [];
      for (let i = 0; i <= 8; i++) {
        const u = i / 8;
        p.push([(u - 0.5) * L, 0.002 * Math.sin(u * 5), b * Math.sin(u * 3)]);
      }
      raw(R.pick(['#8a160c', '#a01e10', '#6e120a']), 0.8);
      M.tube(p, (u) => (0.0065 * Math.min(1, 0.7 + u * 3) * (1 - u * u * 0.9) + 0.0008) * k, 8, true);
      raw('#4a5a22', 0.2);
      M.tube([p[0], [p[0][0] - 0.012 * k, 0.004, 0.003], [p[0][0] - 0.02 * k, 0.006, 0.008]], 0.0016 * k, 5);
    },
    carrot(k = 1) {
      const L = R.r(0.035, 0.055) * k,
        w = R.r(0.003, 0.0045) * k;
      raw(R.pick(['#b0602a', '#b86c30', '#a0562a']), 0.6, 0.12);
      M.box(-L / 2, -w / 2, -w / 2, L / 2, w / 2, w / 2, w * 0.25);
    },
    onion(k = 1) {
      const r = R.r(0.018, 0.03) * k,
        arc = R.r(1.2, 2.4),
        w = R.r(0.008, 0.014) * k,
        th = 0.0025 * k;
      raw(R.pick(['#c8b898', '#bcae90', '#b8a888', '#c4b49a']), 0.7, 0.12);
      M.grid(8, 2, (u, v) => {
        const a = (u - 0.5) * arc,
          ww = w * (0.5 + 0.5 * Math.sin(u * 3.14));
        return [
          Math.cos(a) * r - r * 0.7,
          (v - 0.5) * ww * 0.6 + 0.003 * Math.sin(v * 3),
          Math.sin(a) * r + (v - 0.5) * ww * 0.5,
        ];
      });
      const p = [];
      for (let i = 0; i <= 8; i++) {
        const a = (i / 8 - 0.5) * arc;
        p.push([Math.cos(a) * r - r * 0.7, 0, Math.sin(a) * r]);
      }
      M.tube(p, th, 5, true);
    },
    garlic(k = 1) {
      const L = R.r(0.011, 0.015) * k;
      raw(R.pick(['#cfc2a0', '#c4b48e', '#d6ccb0']), 0.4, 0.08);
      M.grid(
        10,
        6,
        (u, v) => {
          const a = u * TAU,
            e = Math.sin(v * 3.14159),
            rr = L * 0.55 * Math.pow(e, 0.7) * (1 - 0.35 * v);
          return [(v - 0.5) * 2 * L, Math.cos(a) * rr * 0.8 + 0.004 * k * e, -Math.sin(a) * rr];
        },
        0.03,
        0.03,
        true,
      );
    },
    ginger(k = 1) {
      const r = R.r(0.012, 0.018) * k,
        ph = R() * 6;
      raw('#c8a868', 0.5, 0.1);
      M.grid(
        14,
        3,
        (u, v) => {
          const a = u * TAU,
            rr = r * (1 + 0.15 * Math.sin(a * 3 + ph));
          const y = v < 0.5 ? -0.0015 : 0.0015,
            q = v === 0 || v === 1 ? 0 : 1;
          return [Math.cos(a) * rr * q * 1.2, y, -Math.sin(a) * rr * q];
        },
        0.05,
        0.02,
        true,
      );
    },
    leaf(k = 1) {
      const L = R.r(0.04, 0.06) * k,
        w = R.r(0.025, 0.04) * k,
        ph = R() * 9,
        cup = R.r(0.004, 0.012) * k;
      raw(R.pick(['#3c6420', '#4a7428', '#2f5418', '#5a8030']), 0.6, 0.2);
      M.grid(8, 5, (u, v) => {
        const e = Math.sin(Math.min(1, u * 1.1 + 0.05) * 3.0),
          z = (v - 0.5) * w * (0.25 + e);
        return [
          (u - 0.5) * L,
          cup * (v - 0.5) ** 2 * 4 + 0.004 * k * Math.sin(u * 7 + ph) + 0.002 * k * Math.sin(v * 9 + u * 5 + ph),
          z,
        ];
      });
      raw('#9aa870', 0.5);
      M.tube(
        [
          [-L * 0.55, 0.001, 0],
          [0, 0.004 * k * Math.sin(3.5 + ph) + 0.001, 0],
          [L * 0.3, 0.004 * k * Math.sin(5.6 + ph) + 0.001, 0],
        ],
        (u) => (0.003 - 0.002 * u) * k,
        5,
      );
    },
    sprout(k = 1) {
      const L = R.r(0.04, 0.06) * k,
        ph = R() * 6,
        p = [];
      for (let i = 0; i <= 5; i++) {
        const u = i / 5;
        p.push([(u - 0.5) * L, 0.003 * Math.sin(u * 5 + ph), 0.005 * Math.sin(u * 4 + ph * 2)]);
      }
      raw('#cfc6a8', 0.6, 0.1);
      M.tube(p, (u) => (0.0012 + 0.001 * u) * k, 5);
      raw('#b09a50', 0.5);
      M.sphere(p[5][0], p[5][1], p[5][2], 0.004 * k, 0.003 * k, 0.003 * k, 6);
    },
    meat(k = 1) {
      const L = R.r(0.04, 0.06) * k,
        w = R.r(0.02, 0.03) * k,
        ph = R() * 9;
      raw(R.pick(['#6a2218', '#7a2c20', '#5a1c14', '#80402e']), 1, 0.2);
      M.grid(
        10,
        5,
        (u, v) => {
          const a = u * TAU,
            e = Math.sin(v * 3.14159);
          return [
            (v - 0.5) * L,
            Math.cos(a) * 0.004 * k * e + 0.005 * k * Math.sin(v * 5 + ph),
            -Math.sin(a) * w * 0.5 * Math.pow(e, 0.6) * (1 + 0.2 * Math.sin(v * 8 + ph)),
          ];
        },
        0.05,
        0.05,
        true,
      );
    },
    mushroom(k = 1) {
      const r = R.r(0.016, 0.024) * k;
      raw('#6a4a30', 0.3, 0.2);
      M.grid(12, 5, (u, v) => {
        const a = u * 3.14159,
          b = v * 1.5708;
        return [Math.cos(a) * Math.cos(b) * r, Math.sin(b) * r * 0.3, -Math.sin(a) * Math.cos(b) * r];
      });
      raw('#b8a080', 0.3);
      M.grid(8, 1, (u, v) => {
        const a = u * 3.14159;
        return [Math.cos(a) * r * v, 0, -Math.sin(a) * r * v];
      });
    },
  };
  const piece = (kind, p, k = 1, tilt = 0.5) => {
    place(p, tilt);
    P[kind](k);
    M.pop();
  };
  const fill = (r, y, h, mixK, n, o = {}) => {
    const kinds = Object.entries(mixK).flatMap(([k, w]) => Array(w).fill(k)),
      k = o.k ?? 1,
      dir = o.dir ?? R() * TAU,
      dx = Math.cos(dir),
      dz = Math.sin(dir),
      ph = R() * 9;
    const H = (x, z) => {
      const q = Math.hypot(x, z) / r,
        side = (x * dx + z * dz) / r;
      return (
        y +
        h *
          Math.max(
            0.1,
            (0.65 + 0.4 * side) * (1 - 0.35 * q * q) + 0.18 * Math.sin(x * 70 + ph) * Math.sin(z * 60 + ph * 2),
          )
      );
    };
    s('raw', col(o.under || '#2a2414'), { wet: 0.4 });
    M.grid(
      24,
      6,
      (u, v) => {
        const a = u * TAU,
          q = (1 - v) * r * 0.97,
          x = Math.cos(a) * q,
          z = -Math.sin(a) * q;
        return [x, mix(y - 0.004, H(x, z), 0.6) - 0.004, z];
      },
      0.3,
      0.1,
      true,
    );
    const v0 = M.nv,
      base = M.m[7];
    for (let i = 0; i < n; i++) {
      const a = R() * TAU,
        q = Math.sqrt(R()) * r * (o.spread ?? 0.9),
        x = Math.cos(a) * q,
        z = Math.sin(a) * q,
        top = H(x, z),
        lay = 1 - (1 - i / n) ** 1.5;
      piece(
        R.pick(kinds),
        [x, mix(y, top, 0.35 + 0.65 * lay) + R.r(-0.004, 0.006), z],
        k * R.r(0.85, 1.15),
        o.tilt ?? 0.6,
      );
    }
    shade(v0, (px, py) => 0.6 + 0.4 * Math.min(1, Math.max(0, (py - base - y) / Math.max(0.01, h))));
    for (let i = 0; i < (o.over ?? 3); i++) {
      const a = dir + R.r(-1, 1),
        q = r * R.r(1.0, 1.08);
      M.at([Math.cos(a) * q, (o.rim ?? y + h) + 0.004, Math.sin(a) * q], -a + R.r(-0.5, 0.5), 0, R.r(-0.5, -0.1));
      P[R.pick(o.overK || kinds)](k);
      M.pop();
    }
  };
  const fillBox = (a, b, y, h, mixK, n, o = {}) => {
    const kinds = Object.entries(mixK).flatMap(([k, w]) => Array(w).fill(k)),
      k = o.k ?? 1,
      ph = R() * 9,
      sx = R() < 0.5 ? 1 : -1;
    const H = (x, z) =>
      y + h * Math.max(0.05, 0.5 + 0.45 * sx * (z / b) + 0.25 * Math.sin(x * 40 + ph) * Math.sin(z * 35 + ph));
    s('raw', col(o.under || '#2a2414'), { wet: 0.4 });
    M.grid(10, 10, (u, v) => {
      const x = (u * 2 - 1) * a,
        z = (1 - v * 2) * b;
      return [x, mix(y - 0.006, H(x, z), 0.4), z];
    });
    const v0 = M.nv,
      base = M.m[7];
    for (let i = 0; i < n; i++) {
      const x = R.r(-0.92, 0.92) * a,
        z = R.r(-0.92, 0.92) * b,
        lay = 1 - (1 - i / n) ** 1.5;
      piece(
        R.pick(kinds),
        [x, mix(y, H(x, z), 0.35 + 0.65 * lay) + R.r(-0.004, 0.006), z],
        k * R.r(0.85, 1.15),
        o.tilt ?? 0.55,
      );
    }
    shade(v0, (px, py) => 0.55 + 0.45 * Math.min(1, Math.max(0, (py - base - y) / Math.max(0.01, h))));
  };
  const noodles = (r, y, h, n, c, o = {}) => {
    const v0 = M.nv,
      base = M.m[7],
      nb = o.bundles ?? 5,
      B = [...Array(nb)].map(() => {
        const a = R() * TAU,
          q = R() * r * 0.5;
        return { x: Math.cos(a) * q, z: Math.sin(a) * q, d: R() * TAU, h: R.r(0.5, 1) };
      });
    for (let i = 0; i < n; i++) {
      const b = B[i % nb],
        lay = i / n;
      raw(c, o.wet ?? 0.5, 0.25);
      let x = b.x + R.r(-0.3, 0.3) * r,
        z = b.z + R.r(-0.3, 0.3) * r,
        d = b.d + R.r(-0.7, 0.7) + (R() < 0.5 ? 3.14 : 0),
        tr = R.r(-0.25, 0.25);
      const p = [],
        seg = 0.012,
        m = 10 + R.i(8),
        out = R() < (o.stray ?? 0.06);
      for (let j = 0; j < m; j++) {
        const q = Math.hypot(x, z) / r;
        if (q > (out ? 1.25 : 0.95)) {
          d = Math.atan2(-z, -x) + R.r(-1.2, 1.2);
        }
        const yy =
          q > 1
            ? (o.rim ?? y + h) + 0.004 - (q - 1.05) * r * 1.5
            : y + h * b.h * (0.3 + 0.7 * lay) * Math.max(0.2, 1 - q * q * 0.7) + 0.003 * Math.sin(j * 1.3 + i);
        p.push([x, Math.max(0.003, yy), z]);
        tr = tr * 0.85 + R.r(-0.12, 0.12);
        d += tr;
        x += Math.cos(d) * seg;
        z += Math.sin(d) * seg;
      }
      M.tube(p, (o.w ?? 0.0022) * R.r(0.85, 1.15), 4);
    }
    shade(v0, (px, py) => 0.5 + 0.5 * Math.min(1, Math.max(0, (py - base - y) / Math.max(0.01, h))));
  };
  const can = (r, h, label) => {
    s('steel', jit([0.45, 0.43, 0.4]), { wear: 1, aux: 0.35 });
    const p = [
      [0, 0],
      [r, 0],
      [r, 0],
    ];
    for (let i = 1; i < 8; i++) p.push([r * (i % 2 ? 0.985 : 1), (h * i) / 8]);
    p.push([r, h], [r, h], [r * 0.95, h * 0.97], [0, h * 0.97]);
    M.lathe(p, 28);
    s('paper', label, { wear: 0.9 });
    M.lathe(
      [
        [r + 0.0008, h * 0.12],
        [r + 0.0008, h * 0.88],
      ],
      28,
    );
    s('paper', jit('#b8a888'), { wear: 0.8 });
    M.lathe(
      [
        [r + 0.0012, h * 0.4],
        [r + 0.0012, h * 0.62],
      ],
      28,
    );
  };
  const tub = (r, h, c, lidc) => {
    s('plastic', c, { wear: 0.9, wet: 0.3 });
    M.lathe(
      [
        [0, 0],
        [r * 0.85, 0],
        [r * 0.85, 0],
        [r, h],
        [r, h],
        [r * 0.96, h],
        [r * 0.82, 0.005],
        [0, 0.005],
      ],
      32,
    );
    s('liquid', lidc);
    M.lathe(
      [
        [r * 0.93, h * 0.7],
        [0, h * 0.7],
      ],
      32,
    );
  };
  const cup = (r, h, c) => {
    s('glaze', c, { wear: 0.7 });
    M.lathe(
      [
        [0, 0],
        [r * 0.8, 0],
        [r * 0.8, 0],
        [r, h],
        [r, h],
        [r - 0.004, h],
        [r * 0.8 - 0.004, 0.006],
        [0, 0.006],
      ],
      28,
    );
    const p = [];
    for (let i = 0; i <= 8; i++) {
      const a = -1.6 + (i / 8) * 3.2;
      p.push([r * 0.95 + Math.cos(a) * 0.025, h * 0.55 + Math.sin(a) * h * 0.28, 0]);
    }
    M.tube(p, 0.005, 6);
    s('liquid', [0.12, 0.06, 0.02]);
    M.lathe(
      [
        [r * 0.9, h * 0.7],
        [0, h * 0.7],
      ],
      24,
    );
  };
  const tongs = () => {
    s('steel', [0.45, 0.44, 0.42], { wear: 0.9, aux: 0.3 });
    for (const k of [-1, 1]) {
      M.tube(
        [
          [-0.13, 0.006, k * 0.004],
          [0, 0.008, k * 0.018],
          [0.12, 0.008, k * 0.035],
        ],
        0.004,
        6,
        true,
      );
      M.sphere(0.125, 0.008, k * 0.036, 0.018, 0.008, 0.006, 8);
    }
  };
  const spill = (x, y, z, r, c, stretch = 1) => {
    const ph = R() * 9,
      a0 = R() * TAU;
    s(
      'liquid',
      c.map((v) => v * 0.5),
      { aux: 0.1 },
    );
    M.grid(
      28,
      3,
      (u, v) => {
        const a = u * TAU,
          rr =
            r *
            (1 - v) *
            (1 + 0.3 * Math.sin(a * 2 + ph) + 0.18 * Math.sin(a * 5 + ph * 2) + 0.08 * Math.sin(a * 9 + ph)),
          px = Math.cos(a) * rr * stretch,
          pz = -Math.sin(a) * rr;
        return [x + px * Math.cos(a0) - pz * Math.sin(a0), y + 0.0001 * v, z + px * Math.sin(a0) + pz * Math.cos(a0)];
      },
      r,
      r,
      true,
    );
  };
  return { P, piece, fill, fillBox, noodles, can, tub, cup, tongs, spill, s, jit };
}
