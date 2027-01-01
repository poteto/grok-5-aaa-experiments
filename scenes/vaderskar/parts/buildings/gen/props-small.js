import { T, RY, RX, RZ, S, chain, add, norm, clamp, lerp, noise2, scale3, mix3, spline } from '../core/geo.js';
import {
  TAU,
  rngFor,
  tint,
  WOOD,
  ROPE,
  mat,
  face,
  faceAuto,
  beam,
  box,
  log,
  rope,
  sagLine,
  coil,
  torus,
  lathe,
  lifebuoy,
} from './jetty-timber.js';
import { fin, fitGround, restFrame, finish, footFn } from './props-util.js';
import { oar } from './props-boat.js';
import { billet, woodLook, crate } from './props-yard.js';

const dim = (v, d, lo, hi) => clamp(fin(v, d) > 0 ? fin(v, d) : d, lo, hi);
const small = (maxDist = 120) => ({ maxDist, lodDist: [20, 60], noVolume: true });
const ZINC = [0.42, 0.43, 0.44];
const zinc = (g, R, age = 0.5) =>
  mat(g, 'metal', tint(ZINC, R.range(0.85, 1.1)), { rough: 0.5, param: 1, age, seed: R() });
const wood = (g, R, c = WOOD.grey, age = 0.8) =>
  mat(g, 'wood', tint(c, R.range(0.8, 1.15), R.jit(0.04)), { age: clamp(age + R.jit(0.1)), seed: R() });

let M = rngFor(1, 9);
const side = (C) => {
  M = rngFor(C.seed, 9);
};
const plastic = (g, R, c, age = 0.6) => mat(g, 'enamel', c, { rough: 0.6, age, seed: R() });

export const ACCENTS = [
  [0.55, 0.16, 0.04],
  [0.4, 0.08, 0.05],
  [0.5, 0.36, 0.09],
  [0.11, 0.19, 0.32],
  [0.11, 0.2, 0.13],
];
const NEUTRAL = [
  [0.52, 0.51, 0.47],
  [0.3, 0.3, 0.29],
  [0.06, 0.06, 0.06],
];
const fade = (c, k = 0.25) => mix3(c, [0.4, 0.39, 0.36], k);

function pail(g, R, col, s = 1) {
  const r = 0.15 * s,
    h = 0.28 * s,
    fill = R();
  if (col) plastic(g, M, col);
  else zinc(g, M);
  lathe(
    g,
    g.lod
      ? [
          [r * 0.75, 0],
          [r, h],
          [0, h * 0.8],
        ]
      : [
          [0, 0],
          [r * 0.75, 0],
          [r, h],
          [r * 1.04, h],
          [r * 0.95, h],
          [r * 0.72, 0.015],
          [0, 0.015],
        ],
    12,
    g.lod
      ? null
      : (rr, y, a, o, k) => {
          g.ao = k > 4 ? 0.55 : lerp(0.75, 1, y / h);
        },
  );
  g.ao = 1;
  if (!g.lod) {
    if (fill < 0.4) {
      mat(g, 'glass', [0.05, 0.05, 0.04], { param: 0.3 });
      g.lathe(
        [
          [r * 0.86, h * 0.6],
          [0, h * 0.6],
        ],
        12,
      );
    }
    mat(g, 'iron', [0.2, 0.2, 0.2], { age: 0.4 });
    const P = [];
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * Math.PI;
      P.push([Math.cos(a) * r, h - 0.02 - Math.sin(a) * r * 0.5, Math.sin(a) * r * 1.05]);
    }
    g.tube(P, 0.004, { seg: 3, caps: false });
  }
}
function wateringCan(g, R, col) {
  if (col) plastic(g, M, col, 0.6);
  else zinc(g, M, 0.5);
  g.push(chain(T(-0.08, 0, 0), S(0.85)));
  g.push(S(1.25, 1, 0.85));
  lathe(
    g,
    g.lod
      ? [
          [0.12, 0],
          [0.12, 0.28],
          [0, 0.3],
        ]
      : [
          [0, 0],
          [0.12, 0],
          [0.12, 0.26],
          [0.08, 0.3],
          [0, 0.3],
        ],
    12,
  );
  g.pop();
  g.tube(
    [
      [0.12, 0.06, 0],
      [0.36, 0.3, 0],
    ],
    g.lod ? 0.03 : (f) => 0.026 - 0.012 * f,
    { seg: g.lod ? 4 : 6, caps: false },
  );
  if (!g.lod) {
    g.push(chain(T(0.37, 0.31, 0), RZ(-0.8)));
    g.lathe(
      [
        [0.015, 0],
        [0.045, 0.04],
        [0, 0.045],
      ],
      8,
    );
    g.pop();
    g.tube(
      spline(
        [
          [0.08, 0.29, 0],
          [0, 0.4, 0],
          [-0.14, 0.36, 0],
          [-0.2, 0.22, 0],
          [-0.14, 0.1, 0],
        ],
        8,
      ),
      0.012,
      { seg: 4, caps: false },
    );
    mat(g, 'dark', [0.02, 0.02, 0.02]);
    g.tr(-0.02, 0.302, 0);
    g.lathe(
      [
        [0.06, 0],
        [0, 0],
      ],
      8,
    );
    g.pop();
  }
  g.pop();
}

function pot(g, R, r, plant = true, fl = null) {
  const h = r * 0.95,
    Q = R.fork(),
    pc = tint([0.33, 0.15, 0.09], Q.range(0.8, 1.15));
  mat(g, 'plain', pc, { rough: 0.9, seed: Q() });
  lathe(
    g,
    g.lod
      ? [
          [r * 0.7, 0],
          [r, h],
          [0, h],
        ]
      : [
          [0, 0],
          [r * 0.68, 0],
          [r * 0.93, h * 0.8],
          [r, h * 0.8],
          [r, h],
          [r * 0.9, h],
          [r * 0.88, h * 0.9],
        ],
    12,
    g.lod
      ? null
      : (rr, y, a, o, k) => {
          g.col = mix3(pc, [0.42, 0.38, 0.33], 0.35 * noise2(a * 2 + r * 50, y * 12));
          g.ao = lerp(0.7, 1, y / h);
        },
  );
  g.ao = 1;
  if (!g.lod) {
    mat(g, 'plain', [0.06, 0.045, 0.03], { rough: 1 });
    g.lathe(
      [
        [r * 0.9, h * 0.9],
        [0, h * 0.92],
      ],
      10,
    );
  }
  if (!plant) return;
  const G0 = [0.07, 0.12, 0.035];
  mat(g, 'leaf', G0, { rough: 0.7 });
  if (g.lod) {
    g.blobAt(0, h + r * 0.65, 0, r * 1.05, r * 0.75, r * 1.05, g.lod === 1 ? 6 : 4, g.lod === 1 ? 3 : 2, { lump: 0.3 });
    if (fl && g.lod === 1) {
      g.col = fl;
      g.blobAt(0, h + r * 1.35, 0, r * 0.6, r * 0.2, r * 0.6, 5, 2);
    }
    return;
  }
  g.col = scale3(G0, 0.6);
  g.blobAt(0, h + r * 0.55, 0, r * 0.75, r * 0.6, r * 0.75, 7, 4, { lump: 0.4 });
  for (let i = 0; i < 22; i++) {
    const a = i * 2.4 + Q(),
      f = i / 22,
      y = h + r * (0.15 + f * 1.0);
    g.seed = Q();
    g.col = tint(G0, Q.range(0.7, 1.3), Q.jit(0.15));
    g.push(chain(T(Math.cos(a) * r * 0.3, y, Math.sin(a) * r * 0.3), RY(-a), RZ(lerp(0.15, 1.0, f) + Q.jit(0.25))));
    g.leaf(r * Q.range(0.8, 1.1), r * 0.85, 0.35, 0.25, 2);
    g.pop();
  }
  if (fl)
    for (let i = 0; i < 5; i++) {
      const a = i * 1.3 + Q(),
        d = r * Q.range(0.2, 0.75),
        x = Math.cos(a) * d,
        z = Math.sin(a) * d,
        y = h + r * Q.range(1.35, 1.8);
      mat(g, 'leaf', G0, { rough: 0.7 });
      g.tube(
        [
          [x * 0.3, h + r * 0.6, z * 0.3],
          [x, y, z],
        ],
        0.006,
        { seg: 3, caps: false },
      );
      mat(g, 'leaf', tint(fl, Q.range(0.85, 1.1)), { rough: 0.7, seed: Q() });
      g.blobAt(x, y, z, r * 0.2, r * 0.16, r * 0.2, 6, 4, { lump: 0.6, freq: 3 });
    }
}
function float1(g, R, r, col, long) {
  plastic(g, M, col, R.range(0.5, 0.85));
  const dirt = (rr, y) => {
    g.col = mix3(col, [0.2, 0.18, 0.14], 0.3 * clamp(0.3 - y / (r * 4)));
  };
  if (long)
    lathe(
      g,
      g.lod
        ? [
            [0, -r * 2.6],
            [r, -r * 1.6],
            [r, r * 1.6],
            [0, r * 2.6],
          ]
        : [
            [0, -r * 2.9],
            [r * 0.22, -r * 2.85],
            [r * 0.25, -r * 2.55],
            [r * 0.6, -r * 2.35],
            [r * 0.88, -r * 2.05],
            [r, -r * 1.7],
            [r * 1.04, -r * 1.6],
            [r, -r * 1.5],
            [r, 0],
            [r, r * 1.5],
            [r * 1.04, r * 1.6],
            [r, r * 1.7],
            [r * 0.88, r * 2.05],
            [r * 0.6, r * 2.35],
            [r * 0.25, r * 2.55],
            [r * 0.22, r * 2.85],
            [0, r * 2.9],
          ],
      14,
      g.lod ? null : dirt,
    );
  else
    lathe(
      g,
      g.lod
        ? [
            [0, -r],
            [r, 0],
            [0, r],
          ]
        : [
            [0, -r * 1.1],
            [r * 0.4, -r * 1.0],
            [r * 0.75, -r * 0.72],
            [r * 0.95, -r * 0.35],
            [r * 1.03, -r * 0.05],
            [r * 1.03, r * 0.05],
            [r * 0.95, r * 0.35],
            [r * 0.75, r * 0.72],
            [r * 0.45, r * 0.95],
            [r * 0.2, r * 1.05],
            [r * 0.18, r * 1.3],
            [0, r * 1.32],
          ],
      14,
      g.lod ? null : dirt,
    );
}
function jerrycan(g, R, col) {
  plastic(g, M, col, 0.75);
  if (g.lod) {
    g.bx(-0.17, 0, -0.1, 0.17, 0.38, 0.1, { skip: 'y' });
    return;
  }
  g.rboxAt(0, 0.17, 0, 0.34, 0.34, 0.18, 0.04, 0.12, {
    bs: 1,
    fn: (p) => {
      g.col = mix3(col, [0.2, 0.18, 0.15], 0.4 * clamp(1 - (p[1] + 0.17) / 0.15));
    },
  });
  g.col = col;
  g.tube(
    [
      [-0.12, 0.33, 0],
      [-0.1, 0.4, 0],
      [0.04, 0.4, 0],
      [0.06, 0.33, 0],
    ],
    0.016,
    { seg: 4, caps: false },
  );
  mat(g, 'plain', [0.05, 0.05, 0.05], { rough: 0.6 });
  g.tr(0.11, 0.33, 0);
  g.cyl(0.03, 0.03, 0, 0.05, 8);
  g.pop();
}

function netHeap(g, R, rx, rz, h, col, fc) {
  const Q = R.fork(),
    sd = Q() * 20,
    lod = g.lod;
  const env = (x, z) => {
    const f = Math.hypot(x / rx, z / rz) * (1 + 0.6 * (noise2(x * 1.5 + sd, z * 1.5) - 0.5));
    return h * 0.75 * Math.pow(Math.max(0, 1 - f * f), 0.8);
  };
  const H = (x, z) => env(x, z) * (0.6 + 0.6 * noise2(x * 3 + sd, z * 3 + 7)) - 0.03;
  mat(g, 'cloth', col, { age: 0.6, seed: Q(), rough: 1 });
  const n = lod === 0 ? 12 : lod === 1 ? 6 : 4;
  g.surf(
    n,
    n,
    (s, t, o) => {
      const x = (s * 2 - 1) * rx * 1.3,
        z = (1 - t * 2) * rz * 1.3;
      o[0] = x;
      o[1] = H(x, z);
      o[2] = z;
      g.col = scale3(col, lod ? 0.95 : 0.6 + 0.3 * noise2(x * 5, z * 5));
      g.ao = lod ? 0.9 : 0.6;
    },
    { uvS: rx * 2.6, uvT: rz * 2.6 },
  );
  g.ao = 1;
  const pts = [],
    ph = Q() * 6,
    folds = 9;
  for (let k = 0; k < folds; k++) {
    const f = k / (folds - 1),
      a = (k % 2 ? 0.5 : -0.4) + Q.jit(0.5) + ph,
      c = Math.cos(a),
      s = Math.sin(a),
      off = Q.jit(0.45) * rz * (1 - f * 0.6),
      L = rx * Q.range(0.7, 1.05) * (1 - f * 0.35),
      r = Q.range(0.07, 0.12),
      wv = Q() * 6,
      tone = Q.range(0.8, 1.3);
    const P = [];
    for (let i = 0; i <= 8; i++) {
      const u = lerp(-L, L, i / 8),
        w = off + Math.sin(i * 0.9 + wv) * 0.1,
        x = c * u - s * w,
        z = (s * u + c * w) * (rz / rx);
      P.push([x, Math.max(r * 0.4, H(x, z) + r * 0.3 + f * 0.06 * (env(x, z) / h)), z]);
    }
    if (k % 3 === 1) pts.push(...P.map((p) => [p[0], p[1] + r * (lod ? 0.6 : 0.45), p[2]]));
    if (lod === 2 || (lod === 1 && k % 3)) continue;
    g.col = scale3(col, tone);
    g.seed = tone % 1;
    if (lod) {
      g.tube(
        P.filter((_, i) => i % 4 === 0),
        (t) => r * (0.35 + 0.65 * Math.sin(Math.PI * t)),
        { seg: 4, sq: 0.6, caps: false, fn: (t, an, rr) => rr * (1 + 0.3 * Math.sin(an * 3 + t * 14 + wv)) },
      );
      continue;
    }
    const S = spline(P, 14),
      cc = g.col;
    g.surf(
      14,
      6,
      (u, v, o) => {
        const i = Math.round(u * 14),
          p = S[i],
          q = S[Math.min(14, i + 1)],
          b = S[Math.max(0, i - 1)];
        let tx = q[0] - b[0],
          tz = q[2] - b[2];
        const tl = Math.hypot(tx, tz) || 1;
        tx /= tl;
        tz /= tl;
        const across = v * 2 - 1,
          taper = Math.sin(Math.PI * clamp(u * 0.9 + 0.05));
        const wd = r * (1.0 + 0.9 * taper) * (0.85 + 0.3 * noise2(u * 5 + wv, k));
        const crease = Math.sin(across * 7 + u * 9 + wv) * 0.5 + Math.sin(across * 13 - u * 5) * 0.25;
        const arch = Math.sqrt(Math.max(0, 1 - across * across));
        const x = p[0] - tz * across * wd,
          z = p[2] + tx * across * wd;
        const lift = r * 0.75 * arch * (0.4 + 0.6 * taper) + crease * 0.018 * arch;
        o[0] = x;
        o[2] = z;
        o[1] = lerp(Math.min(p[1], Math.max(0, H(x, z) + 0.01)) - 0.02, p[1] - r * 0.3, arch) + lift;
        g.col = scale3(cc, 0.75 + 0.3 * arch + 0.15 * crease);
        g.ao = 0.55 + 0.45 * arch;
      },
      { uvS: L * 2, uvT: r * 4, flip: true },
    );
    g.ao = 1;
  }
  if (lod === 2) return;
  mat(g, 'plain', fc, { rough: 0.6 });
  for (let i = 1; i < pts.length; i += lod ? 5 : 2) {
    if (i % 9 === 8) continue;
    const p = pts[i],
      q = pts[i + 1];
    g.push(chain(T(p[0], p[1], p[2]), RY(-Math.atan2(q[2] - p[2], q[0] - p[0])), RZ(Math.PI / 2)));
    g.lathe(
      [
        [0, -0.04],
        [0.026, -0.02],
        [0.026, 0.02],
        [0, 0.04],
      ],
      lod ? 4 : 6,
    );
    g.pop();
  }
  if (lod) return;
  for (let k = 0; k < 3; k++) rope(g, pts.slice(k * 9, k * 9 + 9), 0.008, [0.3, 0.28, 0.22], { seg: 3 });
  mat(g, 'net', scale3(col, 1.4), { seed: Q() });
  for (let k = 0; k < 3; k++) {
    const a = Q() * TAU,
      c = Math.cos(a),
      s = Math.sin(a);
    g.surf(
      8,
      4,
      (u, v, o) => {
        const l = lerp(0, 1.5, u) * rx,
          w = (v - 0.5) * rz * 1.1,
          x = c * l - s * w,
          z = s * l + c * w;
        o[0] = x;
        o[2] = z;
        o[1] = Math.max(0.015 + 0.03 * noise2(x * 6, z * 6), H(x, z) + 0.1 * (env(x, z) / h) + 0.04 + k * 0.012);
      },
      { uvS: 2.0, uvT: 1.4 },
    );
  }
}
function grapnel(g, R) {
  mat(g, 'iron', [0.08, 0.07, 0.065], { age: 0.8, seed: M() });
  if (g.lod === 2) {
    g.bx(-0.3, 0, -0.1, 0.3, 0.15, 0.1, { skip: 'y' });
    return;
  }
  g.push(chain(T(0, 0.1, 0), RZ(Math.PI / 2 - 0.25)));
  g.tube(
    [
      [0, -0.25, 0],
      [0, 0.3, 0],
    ],
    g.lod ? 0.025 : 0.016,
    { seg: g.lod ? 3 : 5, caps: !g.lod },
  );
  for (let i = 0; i < 4; i++) {
    const a = (i * TAU) / 4 + 0.78,
      c = Math.cos(a),
      s = Math.sin(a);
    g.tube(
      [
        [0, -0.25, 0],
        [c * 0.12, -0.24, s * 0.12],
        [c * 0.18, -0.12, s * 0.18],
        [c * 0.17, -0.04, s * 0.17],
      ],
      g.lod ? 0.02 : 0.012,
      { seg: g.lod ? 3 : 4, caps: false },
    );
  }
  if (!g.lod) {
    g.push(chain(T(0, 0.34, 0), RX(Math.PI / 2)));
    torus(g, 0.04, 0.008, 8, 4);
    g.pop();
  }
  g.pop();
}

function basket(g, R, fill) {
  const Q = R.fork(),
    c = tint([0.34, 0.25, 0.15], Q.range(0.8, 1.1));
  mat(g, 'wood', c, { age: 0.55, seed: Q() });
  const P = [
    [0, 0],
    [0.15, 0],
    [0.17, 0.07],
    [0.185, 0.14],
    [0.195, 0.21],
    [0.2, 0.28],
    [0.21, 0.29],
    [0.19, 0.29],
    [0.15, 0.03],
    [0, 0.03],
  ];
  g.push(S(1.3, 1, 1));
  lathe(
    g,
    g.lod
      ? [
          [0.15, 0],
          [0.2, 0.28],
          [0, 0.26],
        ]
      : P,
    16,
    g.lod
      ? null
      : (r, y, a, o, k) => {
          g.col = scale3(c, (k + Math.round((a / TAU) * 16)) % 2 ? 1.1 : 0.8);
          g.ao = k > 6 ? 0.5 : 1;
        },
  );
  g.pop();
  g.ao = 1;
  g.col = c;
  if (g.lod === 2) return;
  g.tube(
    spline(
      [
        [-0.25, 0.28, 0],
        [-0.15, 0.5, 0],
        [0.15, 0.5, 0],
        [0.25, 0.28, 0],
      ],
      g.lod ? 4 : 8,
    ),
    g.lod ? 0.02 : 0.012,
    { seg: 4, caps: false },
  );
  if (fill && !g.lod)
    for (let i = 0; i < 7; i++) {
      g.push(
        chain(
          T(Q.jit(0.03), 0.17 + i * 0.022, ((i % 3) - 1) * 0.09 + Q.jit(0.02)),
          RY(Math.PI / 2 + Q.jit(0.25)),
          RX(Q.jit(0.15)),
        ),
      );
      billet(g, 0.05, 0.36, Q, woodLook(Q, 0.4), { back: true });
      g.pop();
    }
}
const at = (g, G, x, z, yaw, fn, dy = 0) => {
  g.push(chain(T(x, G(x, z) + dy, z), RY(yaw)));
  fn();
  g.pop();
};

function wallGear(g, spec, ctx, C) {
  const { R, G } = C,
    lod = g.lod,
    zw = -0.15,
    y0 = G(0, 0) + Math.min(0, (spec.h || 1.9) - 1.9);
  const a0 = R.pick(ACCENTS.slice(0, 3)),
    acc = spec.accent || a0,
    ring0 = R() < 0.85,
    one = spec.style === 'ring',
    hasRing = ring0 || one || spec.white !== undefined,
    sx = R() < 0.5 ? -1 : 1,
    w0 = R() < 0.6,
    white = spec.white ?? w0,
    tilt = R.jit(0.3);
  const peg = (x, y) => {
    if (lod) return;
    mat(g, 'iron', [0.06, 0.06, 0.06], { age: 0.6 });
    g.bx(x - 0.01, y - 0.01, zw - 0.08, x + 0.01, y + 0.01, zw + 0.1);
  };
  const rx = one ? 0 : sx * 0.1,
    ry = y0 + 1.5;
  if (hasRing) {
    if (lod === 2) {
      plastic(g, M, white ? [0.6, 0.58, 0.55] : [0.6, 0.12, 0.02]);
      g.push(chain(T(rx, ry, zw + 0.08), RX(Math.PI / 2)));
      torus(g, 0.27, 0.07, 24, 6);
      g.pop();
    } else {
      peg(rx, ry + 0.22);
      g.push(chain(T(rx, ry, zw + 0.08), RZ(tilt)));
      lifebuoy(g, 0.27, { white });
      g.pop();
    }
  }
  const n0 = R.int(1, 3),
    n = one ? 0 : (spec.floats ?? n0);
  for (let i = 0; i < n; i++) {
    const x = -sx * (0.42 + (i % 2) * 0.27) + (hasRing ? 0 : sx * 0.5),
      y = y0 + R.range(1.6, 1.85),
      long = R() < 0.5,
      r0 = R.range(0.1, 0.14),
      r = long ? 0.075 : r0,
      drop = R.range(0.12, 0.4) + (i === 2 ? 0.45 : 0),
      hl = long ? r * 2.8 : r * 1.2,
      useA = i === 0 || R() < 0.4,
      tw = R.jit(0.08) * 0.4;
    const Q = R.fork();
    if (lod === 2 && i > 0) continue;
    peg(x, y);
    const eye = long ? r * 2.75 : r * 1.2;
    rope(
      g,
      [
        [x, y, zw + 0.06],
        [x - Math.sin(tw) * eye, y - drop - hl + Math.cos(tw) * eye, zw + r + 0.01],
      ],
      0.008,
      ROPE.blue,
      { seg: 4 },
    );
    g.push(chain(T(x, y - drop - hl, zw + r + 0.01), RZ(tw)));
    float1(g, Q, r, useA ? acc : NEUTRAL[0], long);
    g.pop();
  }
  const hank0 = R() < 0.7,
    hank = spec.hank ?? hank0,
    col = R.pick([ROPE.hemp, ROPE.white, ROPE.grey]);
  if (lod < 2 && hank && !one) {
    const cx = sx * (hasRing ? 0.68 : 0.6),
      y = y0 + 1.45;
    peg(cx, y);
    mat(g, 'rope', col, { rough: 0.95 });
    if (lod) {
      const P = [];
      for (let i = 0; i <= 6; i++) {
        const a = (i / 6) * TAU,
          f = 0.5 - 0.5 * Math.cos(a);
        P.push([cx + Math.sin(a) * 0.1 * (0.6 + 0.8 * f), y - f * 0.55, zw + 0.06]);
      }
      g.tube(P, 0.03, { seg: 3, caps: false });
    } else {
      const Q = rngFor(C.seed, 31),
        P = [],
        turns = 9,
        m = 16;
      for (let k = 0; k < turns; k++) {
        const len = Q.range(0.5, 0.62),
          wd = Q.range(0.08, 0.12),
          lean = Q.jit(0.05),
          dz = zw + 0.04 + (k / turns) * 0.07 + Q.jit(0.01),
          tw = Q.jit(0.03);
        for (let i = 0; i < m; i++) {
          const a = (i / m) * TAU,
            f = 0.5 - 0.5 * Math.cos(a),
            s = Math.sin(a);
          P.push([cx + s * wd * (0.35 + 1.0 * f) + lean * f, y + 0.01 - f * len, dz + tw * s * f + 0.02 * f]);
        }
      }
      P.push(P[0].map((v, i) => (i === 2 ? v + 0.07 : v)));
      g.tube(P, 0.011, { seg: 5, caps: false, up: [0, 0, 1] });
      const bind = [];
      for (let i = 0; i <= 24; i++) {
        const a = (i / 8) * TAU;
        bind.push([cx + Math.cos(a) * 0.075, y - 0.1 - i * 0.0028, zw + 0.08 + Math.sin(a) * 0.055]);
      }
      g.tube(bind, 0.01, { seg: 4, caps: false });
      g.tube(
        spline(
          [
            [cx + 0.06, y - 0.15, zw + 0.12],
            [cx + 0.1, y - 0.4, zw + 0.14],
            [cx + 0.07, y - 0.75, zw + 0.12],
          ],
          6,
        ),
        0.01,
        { seg: 4, caps: false },
      );
    }
  }
  return small(150);
}

function leaning(g, spec, ctx, C) {
  const { R, G } = C,
    lod = g.lod,
    zw = -0.25,
    tools = (spec.style || (R() < 0.6 ? 'oars' : 'tools')) === 'tools';
  const n0 = R.int(2, 3),
    n = tools ? n0 : n0;
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * (tools ? 0.3 : 0.2) + R.jit(0.04),
      L0 = R(),
      L = tools ? lerp(1.4, 1.65, L0) : lerp(2.0, 2.25, L0) * Math.min(1, (spec.h || 2.2) / 2.2),
      out = R.range(0.35, 0.48);
    const a = [x + R.jit(0.08), G(x, zw + out), zw + out],
      b = [x + R.jit(0.1), a[1] + Math.sqrt(L * L - out * out), zw + 0.03],
      k = R.range(0.8, 1.1);
    if (lod === 2 && i) continue;
    if (!tools && i < 2) {
      oar(g, a, b, tint([0.3, 0.23, 0.16], k), norm([0, 0.2, 1]));
      continue;
    }
    wood(g, M, tools ? [0.3, 0.24, 0.17] : WOOD.grey, 0.6);
    log(g, a, b, 0.017, 0.016, { seg: 6, n: 1, wob: 0 });
    if (lod) continue;
    mat(g, 'iron', [0.1, 0.1, 0.1], { age: 0.6 });
    if (!tools)
      g.tube([b, add(b, [0, 0.1, -0.02]), add(b, [0.06, 0.12, -0.02]), add(b, [0.07, 0.06, -0.01])], 0.008, { seg: 4 });
    else if (i % 2) {
      g.bx(a[0] - 0.2, a[1] + 0.04, a[2] - 0.01, a[0] + 0.2, a[1] + 0.07, a[2] + 0.01);
      for (let q = -5; q <= 5; q++)
        g.bx(a[0] + q * 0.036 - 0.004, a[1], a[2] - 0.004, a[0] + q * 0.036 + 0.004, a[1] + 0.05, a[2] + 0.004, {
          skip: 'yY',
        });
    } else {
      g.push(chain(T(a[0], a[1] + 0.12, a[2] + 0.02), RX(-0.25)));
      g.prism(
        [
          [-0.1, 0.12],
          [-0.09, -0.06],
          [0, -0.14],
          [0.09, -0.06],
          [0.1, 0.12],
        ],
        -0.005,
        0.005,
      );
      g.pop();
    }
  }
  return small(100);
}

function ladder(g, spec, ctx, C) {
  const { G } = C,
    lod = g.lod,
    L = dim(spec.h, 2.6, 2, 4.5),
    zw = -0.4,
    out = 0.72,
    y0 = G(0, zw + out);
  const F = finish(g, rngFor(C.seed, 3), 'grey', { age: spec.age ?? 0.8 });
  const P = (x, f) => [x, y0 + f * Math.sqrt(L * L - out * out), zw + 0.04 + out * (1 - f)];
  for (const s of [-1, 1]) {
    F();
    beam(g, P(s * 0.22, 0), P(s * 0.2, 1), 0.07, 0.04, [1, 0, 0], { bev: 0.006 });
  }
  const n = Math.round(L / 0.3);
  if (lod < 2)
    for (let i = 1; i < n; i++) {
      if (lod && i % 2) continue;
      F(1, 0.5);
      beam(g, P(-0.21, i / n), P(0.21, i / n), 0.035, 0.03, [0, 1, 0], { bev: 0.005, caps: 0 });
    }
  return small(120);
}
function sawhorse(g, spec, ctx, C) {
  const { R, G } = C,
    lod = g.lod,
    y0 = G(0, 0),
    h = 0.75;
  if (lod === 2) {
    wood(g, M);
    for (const s of [-1, 1]) g.bx(s * 0.4 - 0.04, y0, -0.25, s * 0.4 + 0.04, y0 + h, 0.25, { skip: 'y' });
  } else
    for (const s of [-1, 1])
      for (const k of [-1, 1]) {
        const x = s * 0.4 + k * 0.025;
        wood(g, M);
        beam(g, [x, G(x, k * 0.35) - 0.03, k * 0.35], [x, y0 + h + 0.22, -k * 0.16], 0.08, 0.045, [1, 0, 0], {
          bev: 0.005,
        });
      }
  if (lod < 2)
    for (const k of [-1, 1]) {
      wood(g, M);
      beam(g, [-0.5, y0 + 0.3, k * 0.2], [0.5, y0 + 0.3, k * 0.2], 0.09, 0.025, [0, 0, k], { bev: 0.004 });
    }
  const has = R() < 0.85,
    e = R.range(0.6, 0.9),
    bc = R() < 0.6 ? [0.17, 0.13, 0.1] : [0.27, 0.25, 0.22];
  const yc = y0 + (h + 0.25) * (0.35 / 0.51) - 0.03 + 0.12;
  if (has) {
    mat(g, 'bark', bc, { seed: M() });
    log(g, [-0.75, yc, 0], [e, yc + 0.02, 0.02], 0.08, 0.07, { seg: 8, n: 2, wob: 0.1, endCol: [0.42, 0.33, 0.21] });
  }
  if (!lod)
    for (let i = 0; i < 5; i++) {
      const x = R.range(0.55, 0.85) * (i % 3 ? 1 : -1),
        z = R.range(0.15, 0.4) * (i % 2 ? 1 : -1),
        a = R() * 3,
        y = G(x, z) + 0.06;
      mat(g, 'bark', bc, { seed: M() });
      log(
        g,
        [x - Math.cos(a) * 0.16, y, z - Math.sin(a) * 0.16],
        [x + Math.cos(a) * 0.16, y, z + Math.sin(a) * 0.16],
        0.07,
        0.07,
        { seg: 7, n: 1, endCol: [0.42, 0.33, 0.21] },
      );
    }
  return small(120);
}
function wheelbarrow(g, spec, ctx, C) {
  const { R, G } = C,
    lod = g.lod,
    { m } = restFrame(G, 0, 0, 0.5, 0.3, 0, 1, 0.25);
  g.push(chain(m, T(0.1, 0, 0)));
  const col = R.pick([[0.08, 0.17, 0.1], [0.26, 0.08, 0.06], null]),
    load = R() < 0.6;
  if (col) mat(g, 'enamel', col, { rough: 0.6, age: 0.8, param: 1, wear: 0.35, seed: M() });
  else zinc(g, M, 0.7);
  const ring = (f, s) => {
    const a = s * TAU,
      c = Math.cos(a),
      q = Math.sin(a),
      ex = (v) => Math.sign(v) * Math.pow(Math.abs(v), 0.6);
    const hx = lerp(0.26, 0.45, f),
      hz = lerp(0.2, 0.32, f),
      x = ex(c) * hx;
    return [
      x + lerp(-0.05, 0.02, f) + (x > 0 ? f * 0.08 : 0),
      lerp(0.36, 0.6, f) + (x > 0 ? f * 0.03 : 0),
      -ex(q) * hz,
    ];
  };
  const ns = lod === 0 ? 16 : lod === 1 ? 8 : 6;
  g.surf(
    ns,
    lod ? 1 : 2,
    (s, t, o) => {
      const p = ring(t, s);
      o[0] = p[0];
      o[1] = p[1];
      o[2] = p[2];
      g.ao = lerp(0.7, 1, t);
    },
    { wrapS: true, uvS: 2.5, uvT: 0.3 },
  );
  g.ao = 0.7;
  face(
    g,
    Array.from({ length: ns }, (_, i) => ring(0, i / ns)),
    [0, 1, 0],
  );
  g.ao = 1;
  mat(g, 'plain', [0.04, 0.04, 0.04], { rough: 0.9 });
  if (lod === 2) {
    g.bx(0.3, 0, -0.04, 0.62, 0.34, 0.04, { skip: 'y' });
    g.bx(-0.8, 0.4, -0.25, -0.3, 0.46, 0.25, { skip: 'y' });
    g.pop();
    return small(120);
  }
  g.push(chain(T(0.45, 0.19, 0), RX(Math.PI / 2)));
  torus(g, 0.14, 0.05, 14, 6);
  g.pop();
  mat(g, 'iron', [0.12, 0.12, 0.12], { age: 0.6 });
  if (!lod) {
    g.push(chain(T(0.45, 0.19, 0), RX(Math.PI / 2)));
    g.cyl(0.1, 0.1, -0.03, 0.03, 10);
    g.pop();
  }
  for (const s of [-1, 1]) {
    const r = lod ? 0.025 : 0.015;
    g.tube(
      [
        [0.45, 0.19, s * 0.07],
        [0.2, 0.35, s * 0.18],
        [-0.3, 0.35, s * 0.18],
        [-0.85, 0.55, s * 0.28],
      ],
      r,
      { seg: lod ? 3 : 5, caps: !lod },
    );
    g.tube(
      [
        [-0.25, 0.35, s * 0.18],
        [-0.3, 0.0, s * 0.24],
      ],
      r,
      { seg: lod ? 3 : 4, caps: false },
    );
  }
  if (!lod && load)
    for (let i = 0; i < 9; i++) {
      g.push(
        chain(
          T(-0.02 + R.jit(0.05), 0.42 + Math.floor(i / 4) * 0.08, ((i % 4) - 1.5) * 0.1),
          RY(Math.PI / 2 + R.jit(0.3)),
          RX(R.jit(0.15)),
        ),
      );
      billet(g, 0.06, 0.36, R, woodLook(R, 0.4), { back: true });
      g.pop();
    }
  g.pop();
  return small(120);
}

function washingLine(g, spec, ctx, C) {
  const { R, G } = C,
    lod = g.lod,
    L = dim(spec.w, 4, 2.5, 8),
    H = 1.85;
  const A = [-L / 2, G(-L / 2, 0) + H, 0],
    B = [L / 2, G(L / 2, 0) + H, 0];
  for (const p of [A, B]) {
    const lx = R.jit(0.04);
    wood(g, M);
    beam(g, [p[0], p[1] - H - 0.2, 0], [p[0] + lx, p[1] + 0.08, 0], 0.07, 0.07, [0, 0, 1], { bev: 0.008, caps: 1 });
  }
  const wind = ctx.wind && ctx.wind.dir ? clamp(ctx.wind.dir[1], -1, 1) : 0.4;
  const a0 = R.pick([
      [0.12, 0.22, 0.4],
      [0.45, 0.1, 0.08],
      [0.5, 0.4, 0.12],
    ]),
    acc = spec.accent || a0;
  if (lod < 2) {
    mat(g, 'rope', ROPE.white, { rough: 0.95 });
    g.tube(sagLine(A, B, 0.12, lod ? 4 : 10), lod ? 0.015 : 0.006, { seg: 3, caps: false });
  }
  const yAt = (x) => {
    const f = (x + L / 2) / L;
    return lerp(A[1], B[1], f) - 0.12 * 4 * f * (1 - f);
  };
  let x = -L / 2 + R.range(0.3, 0.8),
    i = 0;
  while (x < L / 2 - 1.2 && i < 6) {
    const sheet = i === 0 && R() < 0.5,
      w = sheet ? 1.3 : R.range(0.4, 0.8),
      h = sheet ? 1.0 : R.range(0.45, 0.8),
      c0 = R.pick([[0.6, 0.59, 0.56], [0.58, 0.56, 0.5], fade(acc, 0.6)]),
      c = i % 3 === 1 ? fade(acc, 0.2) : c0,
      ph = R() * 6,
      x0 = x,
      sd = R();
    x += w + R.range(0.1, 0.5);
    i++;
    mat(g, 'cloth', c, { age: 0.3, seed: sd });
    const fall = (hh, off) =>
      g.surf(
        lod ? (lod === 1 ? 2 : 1) : 8,
        lod ? 1 : 5,
        (s, t, o) => {
          const xx = x0 + s * w * (1 - 0.06 * t) + 0.03 * w * t,
            f = Math.sin(s * w * 16 + ph) * 0.025 + Math.sin(s * 5 + ph) * 0.03;
          o[0] = xx;
          o[1] = yAt(xx) - t * hh * (1 - 0.12 * Math.abs(wind)) + 0.02 * Math.sin(s * 7 + ph) * t;
          o[2] = off + wind * 0.4 * t * t * hh + f * (0.3 + t);
        },
        { uvS: w, uvT: hh },
      );
    fall(h, 0.012);
    if (!lod) fall(h * 0.35, -0.012);
  }
  return { maxDist: 160, lodDist: [20, 70], noVolume: true };
}
function deckChair(g, spec, ctx, C) {
  const { R, G } = C,
    lod = g.lod,
    { m } = restFrame(G, 0, 0, 0.5, 0.3, 0, 1, 0.2);
  g.push(m);
  const a0 = R.pick([
      [0.12, 0.2, 0.35],
      [0.4, 0.1, 0.07],
      [0.15, 0.26, 0.18],
      [0.5, 0.38, 0.12],
    ]),
    acc = fade(spec.accent || a0, 0.15),
    pale = [0.58, 0.56, 0.51];
  const top = [-0.45, 0.85],
    front = [0.4, 0.38];
  wood(g, M, [0.32, 0.24, 0.16], 0.5);
  for (const s of [-1, 1]) {
    if (lod === 2) {
      if (s > 0) beam(g, [0.35, 0, 0], [top[0], top[1], 0], 0.06, 0.4, [0, 0, 1], { caps: 0 });
      continue;
    }
    beam(g, [0.35, 0, s * 0.28], [top[0], top[1], s * 0.28], 0.04, 0.025, [0, 0, 1]);
    beam(g, [-0.5, 0, s * 0.25], [front[0], front[1], s * 0.25], 0.04, 0.025, [0, 0, 1]);
    if (lod < 2) beam(g, [-0.3, 0.05, s * 0.3], [-0.05, 0.45, s * 0.3], 0.035, 0.02, [0, 0, 1]);
  }
  if (!lod) for (const p of [top, front]) beam(g, [p[0], p[1], -0.27], [p[0], p[1], 0.27], 0.03, 0.03);
  const P = (s, t, o) => {
    o[0] = lerp(top[0], front[0], s) - 0.12 * Math.sin(Math.PI * s);
    o[1] = lerp(top[1], front[1], s) - 0.22 * Math.sin(Math.PI * s);
    o[2] = lerp(-0.24, 0.24, t);
  };
  mat(g, 'cloth', lod ? mix3(acc, pale, 0.4) : acc, { age: 0.5, seed: M() });
  if (lod === 2) g.surf(2, 1, P, { uvS: 1.2, uvT: 0.5 });
  else if (lod)
    for (let k = 0; k < 5; k++) {
      g.col = k % 2 ? pale : acc;
      g.surf(4, 1, (s, t, o) => P(s, (k + t) / 5, o), { uvS: 1.2, uvT: 0.1 });
    }
  else
    for (let k = 0; k < 5; k++) {
      g.col = k % 2 ? pale : acc;
      g.surf(8, 1, (s, t, o) => P(s, (k + t) / 5, o), { uvS: 1.2, uvT: 0.1 });
    }
  g.pop();
  return small(120);
}
function pots(g, spec, ctx, C) {
  const { R, G } = C,
    n0 = R.int(2, 3),
    n = spec.n || n0;
  const fl = R.pick([
    [0.5, 0.06, 0.07],
    [0.5, 0.18, 0.25],
    [0.6, 0.58, 0.55],
    [0.5, 0.06, 0.07],
  ]);
  for (let i = 0; i < n; i++) {
    const r = i ? R.range(0.1, 0.14) : R.range(0.15, 0.18),
      x = (i - (n - 1) / 2) * 0.36,
      z = R.jit(0.06),
      pl = R() < 0.85 || !i,
      f2 = R() < 0.75 ? fl : null;
    at(g, G, x, z, R() * 6, () => pot(g, R, r, pl, f2), -0.02);
  }
  return small(90);
}
function can(g, spec, ctx, C) {
  const { R, G } = C;
  const c = R() < 0.6 ? null : [0.12, 0.22, 0.13];
  at(g, G, 0, 0, 0, () => wateringCan(g, R, c), -0.01);
  return small(70);
}
function bucket(g, spec, ctx, C) {
  const { R, G } = C;
  const c = R.pick([null, null, NEUTRAL[2], NEUTRAL[0], 'a']);
  at(g, G, 0, 0, 0, () => pail(g, R, c === 'a' ? (spec.accent ? fade(spec.accent) : null) : c), -0.01);
  return small(70);
}
function netPile(g, spec, ctx, C) {
  const { R, G } = C,
    { m } = restFrame(G, 0, 0, 0.5, 0.4, 0, 1, 0.3);
  const col = R.pick([
      [0.06, 0.11, 0.08],
      [0.13, 0.07, 0.05],
      [0.07, 0.09, 0.13],
      [0.08, 0.1, 0.07],
    ]),
    f0 = R.pick([ACCENTS[0], NEUTRAL[0], ACCENTS[2]]);
  g.push(m);
  netHeap(
    g,
    R,
    dim(spec.w, 1.3, 0.6, 3) / 2,
    dim(spec.d, 1, 0.5, 2) / 2,
    dim(spec.h, 0.35, 0.15, 0.8),
    col,
    spec.accent || f0,
  );
  g.pop();
  return small(120);
}
function anchor(g, spec, ctx, C) {
  const { R, G } = C;
  at(g, G, 0.25, 0, 0, () => grapnel(g, R));
  if (g.lod < 2)
    coil(g, [-0.4, G(-0.4, 0.05), 0.05], 0.16, R, ROPE.white, {
      turns: 4,
      per: 10,
      floor: G,
      tail: [-0.1, G(-0.1, 0) + 0.03, 0],
      tailFree: true,
    });
  return small(70);
}
function fuelCans(g, spec, ctx, C) {
  const { R, G } = C,
    n = R.int(1, 2),
    c = R.pick([
      [0.36, 0.07, 0.05],
      [0.1, 0.18, 0.11],
      [0.36, 0.07, 0.05],
    ]);
  for (let i = 0; i < n; i++)
    at(g, G, (i - (n - 1) / 2) * 0.42, R.jit(0.06), R.jit(0.4), () => jerrycan(g, R, i ? NEUTRAL[0] : c), -0.01);
  return small(90);
}
function woodBasket(g, spec, ctx, C) {
  const { R, G } = C;
  at(g, G, 0, 0, 0, () => basket(g, R, true), -0.01);
  return small(70);
}

function cleaningTable(g, spec, ctx, C) {
  const { R, G } = C,
    lod = g.lod,
    f = fitGround(G, 0.6, 0.3),
    y = f.y + 0.9,
    hl = 0.7,
    hd = 0.32,
    n = lod ? 1 : 4;
  for (let i = 0; i < n; i++) {
    wood(g, M, WOOD.silver, 0.85);
    const z = lerp(-hd, hd, (i + 0.5) / n),
      c = g.col;
    beam(g, [-hl, y, z], [hl, y, z], (2 * hd) / n - 0.008, 0.04, [0, 1, 0], {
      bev: 0.006,
      n: 4,
      fn: (t) => {
        const k = 1 - Math.abs(t - 0.5) * 2;
        g.wear = k;
        g.col = scale3(c, 1 - 0.3 * k);
      },
    });
  }
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      wood(g, M);
      const x = sx * (hl - 0.08),
        z = sz * (hd - 0.06);
      beam(g, [x, G(x, z) - 0.04, z], [x, y, z], 0.07, 0.07, [0, 0, 1], { caps: 0, n: 2, fn: footFn(g) });
    }
  if (lod < 2) {
    wood(g, M);
    beam(g, [-hl, y + 0.07, -hd], [hl, y + 0.07, -hd], 0.12, 0.025, [0, 0, 1]);
    for (const s of [-1, 1]) {
      beam(g, [s * hl, y + 0.07, -hd], [s * hl, y + 0.07, hd], 0.12, 0.025, [s, 0, 0]);
      beam(g, [-hl + 0.08, y - 0.6, s * (hd - 0.06)], [hl - 0.08, y - 0.6, s * (hd - 0.06)], 0.09, 0.03, [0, 0, s], {
        caps: 0,
      });
    }
    at(g, G, 0.4, 0.02, 0, () => pail(g, R, spec.accent ? fade(spec.accent, 0.3) : NEUTRAL[2]), -0.01);
    at(g, G, -0.2, 0, 0.1, () => crate(g, R.fork(), { col: WOOD.grey, age: 0.85 }), -0.01);
    if (!lod) {
      wood(g, M, [0.3, 0.22, 0.14], 0.6);
      g.push(chain(T(-0.15, y + 0.035, 0.05), RY(0.1)));
      box(g, [0, 0, 0], [0.5, 0.03, 0.3]);
      mat(g, 'iron', [0.3, 0.3, 0.3], { age: 0.2 });
      g.bx(0, 0.015, 0, 0.16, 0.02, 0.03);
      g.pop();
    }
  }
  return small(140);
}

function lumber(g, spec, ctx, C) {
  const { R, G } = C,
    lod = g.lod,
    L = dim(spec.w, 3, 1.5, 5),
    { m } = restFrame(G, 0, 0, L * 0.35, 0.3, 0, 1, 0.2);
  g.push(m);
  const c = R() < 0.5 ? WOOD.silver : mix3(WOOD.treated, WOOD.grey, 0.5),
    rows = R.int(3, 5),
    top = 0.08 + rows * 0.05;
  if (lod) {
    wood(g, M, c, 0.6);
    g.bx(-L / 2 + 0.1, 0.02, -0.29, L / 2 - 0.1, top, 0.3, { skip: 'y' });
    g.pop();
    return small(140);
  }
  for (const s of [-1, 1]) {
    wood(g, M, WOOD.dark);
    beam(g, [s * L * 0.33, 0.03, -0.4], [s * L * 0.33, 0.03, 0.4], 0.1, 0.1);
  }
  for (let r = 0; r < rows; r++)
    for (let i = 0; i < 4; i++) {
      if (r === rows - 1 && R() < 0.4) continue;
      wood(g, M, c, 0.6);
      const z = -0.22 + i * 0.15,
        o = R.jit(0.12),
        l = L / 2 - R() * 0.2;
      beam(g, [-l + o, 0.1 + r * 0.05, z], [l + o, 0.1 + r * 0.05, z + R.jit(0.02)], 0.14, 0.045, [0, 1, 0], {
        bev: 0.004,
        bottom: false,
      });
    }
  g.pop();
  return small(140);
}

const K = (f) => (g, spec, ctx, C) => {
  side(C);
  return f(g, spec, ctx, C);
};
export const REG = {
  'wall-gear': { f: K(wallGear), w: 1.7, d: 0.3, h: 1.9 },
  oars: { f: K(leaning), w: 0.8, d: 0.5, h: 2.2 },
  ladder: { f: K(ladder), w: 0.5, d: 0.8, h: 2.6 },
  sawhorse: { f: K(sawhorse), w: 1.8, d: 0.8, h: 0.95 },
  wheelbarrow: { f: K(wheelbarrow), w: 1.5, d: 0.65, h: 0.65 },
  'washing-line': { f: K(washingLine), w: 4, d: 0.6, h: 1.9 },
  'deck-chair': { f: K(deckChair), w: 1.1, d: 0.6, h: 0.85 },
  'flower-pots': { f: K(pots), w: 1.1, d: 0.4, h: 0.5 },
  'watering-can': { f: K(can), w: 0.55, d: 0.25, h: 0.35 },
  bucket: { f: K(bucket), w: 0.3, d: 0.3, h: 0.3 },
  'net-pile': { f: K(netPile), w: 1.3, d: 1, h: 0.35 },
  anchor: { f: K(anchor), w: 1.2, d: 0.4, h: 0.25 },
  'fuel-cans': { f: K(fuelCans), w: 0.8, d: 0.35, h: 0.4 },
  'wood-basket': { f: K(woodBasket), w: 0.55, d: 0.4, h: 0.5 },
  'cleaning-table': { f: K(cleaningTable), w: 1.4, d: 0.65, h: 1 },
  lumber: { f: K(lumber), w: 3, d: 0.7, h: 0.3 },
};
export const AGAINST_WALL = ['wall-gear', 'oars', 'ladder'];
export const ALIASES = {
  'wall-gear': 'lifebuoy life-buoy lifering life-ring hanging-buoys hanging-fenders wall-buoys livboj',
  oars: 'oar paddles leaning-oars garden-tools tools rake aror åror',
  ladder: 'wooden-ladder stege',
  sawhorse: 'saw-horse sawbuck sagbock sågbock',
  wheelbarrow: 'barrow skottkarra skottkärra',
  'washing-line': 'clothesline clothes-line laundry washing drying-line',
  'deck-chair': 'deckchair sun-chair lounge-chair solstol',
  'flower-pots': 'pots flowerpots flower-pot plant-pots planter',
  'watering-can': 'wateringcan',
  bucket: 'pail buckets hink',
  'net-pile': 'net-heap heap-of-nets fishing-nets',
  anchor: 'grapnel ankare dragg',
  'fuel-cans': 'jerrycan jerry-can fuel-can petrol-can jerrycans',
  'wood-basket': 'basket firewood-basket log-basket',
  'cleaning-table': 'fish-cleaning-table gutting-table rensbord workbench',
  lumber: 'planks timber-pile plank-pile boards virke',
};

export const GROUPS = {
  firewood: ['woodpile', 'chopping-block', 'sawhorse', 'wood-basket', 'wheelbarrow'],
  garden: ['table', 'bench', 'deck-chair', 'flower-pots', 'watering-can', 'washing-line', 'well', 'fence'],
  upkeep: ['ladder', 'lumber', 'barrel', 'bucket', 'oars'],
  fishing: ['net-rack', 'net-pile', 'crates', 'buoys', 'cleaning-table', 'bucket'],
  boating: ['wall-gear', 'oars', 'rope', 'anchor', 'fuel-cans', 'buoys', 'buoy-afloat'],
};

export const CLUSTERS = {
  'wood-cutting': {
    wall: true,
    items: [
      ['woodpile', 0, 0.3, 0, 1],
      ['chopping-block', 0.6, 2.0, 0.4, 0.9],
      ['wood-basket', -0.6, 1.1, 0.3, 0.6],
      ['sawhorse', -2.5, 1.4, 0.2, 0.4],
    ],
  },
  'coffee-spot': {
    items: [
      ['table', 0, 0, 0, 1],
      ['flower-pots', 2.0, -0.7, 0.3, 0.5],
      ['deck-chair', -2.2, 0.7, -0.9, 0.5],
    ],
  },
  'wash-day': {
    items: [
      ['washing-line', 0, 0, 0, 1],
      ['bucket', 1.2, 0.8, 0, 0.8],
    ],
  },
  doorstep: {
    wall: true,
    items: [
      ['flower-pots', 0, 0.35, 0, 1],
      ['watering-can', 1.0, 0.4, 0.6, 0.7],
      ['bench', -1.8, 0.4, 0, 0.5],
    ],
  },
  rest: {
    wall: true,
    items: [
      ['bench', 0, 0.4, 0, 1],
      ['flower-pots', 1.6, 0.35, 0, 0.7, { n: 2, w: 0.8 }],
    ],
  },
  repairs: {
    wall: true,
    items: [
      ['ladder', 0, 0.44, 0, 1],
      ['lumber', 2.2, 1.0, 0.05, 0.9],
      ['bucket', -0.7, 0.7, 0, 0.7],
      ['wheelbarrow', -2.0, 1.5, 0.5, 0.5],
    ],
  },
  'rain-corner': {
    wall: true,
    items: [
      ['barrel', 0, 0.45, 0, 1, { style: 'wood' }],
      ['watering-can', 0.8, 0.7, 2.6, 0.8],
      ['oars', -1.0, 0.29, 0, 0.6, { style: 'tools', h: 1.7 }],
    ],
  },
  'well-side': {
    items: [
      ['well', 0, 0, 0, 1],
      ['bucket', 1.1, 0.5, 0, 0.8],
      ['watering-can', -1.1, 0.6, 1, 0.5],
    ],
  },
  'net-mending': {
    shore: true,
    items: [
      ['net-pile', 0, 0, 0, 1],
      ['crates', 1.7, 0.3, 0.3, 0.9],
      ['buoys', -1.6, 0.4, 0.8, 0.8],
      ['bucket', 0.5, 1.0, 0, 0.6],
    ],
  },
  'net-drying': {
    shore: true,
    items: [
      ['net-rack', 0, 0, 0, 1, { w: 5 }],
      ['crates', 1.5, 1.3, 0.2, 0.8],
      ['buoys', -1.5, 1.2, 0.5, 0.6],
    ],
  },
  'fish-cleaning': {
    shore: true,
    items: [
      ['cleaning-table', 0, 0, 0, 1],
      ['crates', 1.8, 0.1, 0.2, 1],
      ['bucket', -1.2, 0.3, 0, 0.8],
      ['barrel', -1.8, -0.6, 0, 0.4],
    ],
  },
  'boathouse-wall': {
    wall: true,
    shore: true,
    items: [
      ['wall-gear', 0, 0.21, 0, 1],
      ['oars', 1.5, 0.29, 0, 0.9, { style: 'oars' }],
      ['fuel-cans', -1.5, 0.4, 0, 0.5],
      ['rope', 0.3, 1.0, 0, 0.7],
    ],
  },
  'shore-gear': {
    wall: true,
    shore: true,
    items: [
      ['crates', 0, 0.5, 0, 1, { d: 0.7 }],
      ['buoys', 1.7, 1.0, 0.4, 0.9],
      ['oars', -1.6, 0.29, 0, 0.6, { style: 'oars' }],
      ['barrel', -1.6, 1.3, 0, 0.3],
    ],
  },
  landing: {
    shore: true,
    items: [
      ['crates', 0, 0, 0, 1],
      ['rope', 1.3, 0.4, 0, 0.9],
      ['anchor', -1.6, 0.5, 0.4, 0.5],
      ['buoys', 0.2, 1.2, 1.0, 0.7],
    ],
  },
};
