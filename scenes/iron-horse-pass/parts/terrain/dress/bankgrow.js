import { noise, clamp, sat, mix, rand } from '../range/rutil.js';
import { ss } from '../range/grid.js';
import * as D from './plan.js';
const nz = noise(4417);
function mesher() {
  const V = [],
    I = [];
  const v = (p, ao, n, t = 1) => {
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    V.push(p[0], p[1], p[2], ao, n[0] / l, n[1] / l, n[2] / l, t);
    return V.length / 8 - 1;
  };
  const tri = (a, b, c) => I.push(a, b, c);
  return { V, I, v, tri };
}
function lobe(m, R, c, r, sq, core, H, seg = 6, rings = 3, jag = 0.25) {
  const base = m.V.length / 8,
    t = 0.8 + 0.4 * R(),
    ph = R() * 6;
  const put = (dx, dy, dz) => {
    const k = 1 + jag * (R() - 0.5) * 2,
      p = [c[0] + dx * r * k, c[1] + dy * r * sq * k, c[2] + dz * r * k];
    const o = [p[0] - core[0], p[1] - core[1], p[2] - core[2]],
      ol = Math.hypot(...o) || 1;
    const ao = sat(0.05 + 0.6 * (p[1] / H) + 0.2 * dy);
    return m.v(
      p,
      ao,
      [dx * 0.6 + (o[0] / ol) * 0.6, dy * 0.6 + (o[1] / ol) * 0.6 + 0.25, dz * 0.6 + (o[2] / ol) * 0.6],
      t,
    );
  };
  const top = put(0, 1, 0);
  for (let i = 1; i <= rings; i++) {
    const th = (i / (rings + 0.6)) * 2.6;
    for (let j = 0; j < seg; j++) {
      const a = ph + ((j + 0.5 * (i & 1)) / seg) * 6.283;
      put(Math.sin(th) * Math.cos(a), Math.cos(th), Math.sin(th) * Math.sin(a));
    }
  }
  for (let j = 0; j < seg; j++) m.tri(top, base + 1 + j, base + 1 + ((j + 1) % seg));
  for (let i = 0; i < rings - 1; i++)
    for (let j = 0; j < seg; j++) {
      const a = base + 1 + i * seg + j,
        b = base + 1 + i * seg + ((j + 1) % seg);
      m.tri(a, a + seg, b);
      m.tri(b, a + seg, b + seg);
    }
}
function leaf(m, R, p, d, len, w, ao, core) {
  const l = Math.hypot(...d) || 1,
    u = d.map((x) => x / l);
  let s = [R() - 0.5, R() - 0.5, R() - 0.5];
  const dp = s[0] * u[0] + s[1] * u[1] + s[2] * u[2];
  s = s.map((x, i) => x - u[i] * dp);
  const sl = Math.hypot(...s) || 1;
  s = s.map((x) => (x / sl) * w);
  const o = [p[0] - core[0], p[1] - core[1] + 0.3, p[2] - core[2]],
    ol = Math.hypot(...o) || 1,
    j = () => (R() - 0.5) * 0.9;
  const n = [o[0] / ol + j(), o[1] / ol + 0.3 + j() * 0.5, o[2] / ol + j()],
    t = 0.7 + 0.6 * R();
  const a = m.v(
      p.map((x, i) => x + s[i]),
      ao * 0.8,
      n,
      t,
    ),
    b = m.v(
      p.map((x, i) => x - s[i]),
      ao * 0.8,
      n,
      t,
    ),
    c = m.v(
      p.map((x, i) => x + u[i] * len),
      ao + 0.15,
      n,
      t * 1.1,
    );
  m.tri(a, b, c);
}
function mass(m, R, c, r, sq, core, H, ext, leaves, size) {
  lobe(m, R, c, r * 0.72, sq, core, H, 5, 2, 0.25);
  for (let i = 0; i < leaves; i++) {
    const a = i * 2.4 + R(),
      y = 1 - (1.5 * (i + R())) / leaves,
      h = Math.sqrt(Math.max(0, 1 - y * y)),
      d = [Math.cos(a) * h, y, Math.sin(a) * h],
      k = 0.55 + 0.3 * R();
    const p = [c[0] + d[0] * r * k, c[1] + d[1] * r * sq * k, c[2] + d[2] * r * k];
    const out = sat(Math.hypot(p[0] - core[0], p[2] - core[2]) / ext);
    leaf(
      m,
      R,
      p,
      [d[0] + (R() - 0.5) * 0.8, d[1] + 0.5, d[2] + (R() - 0.5) * 0.8],
      size * (0.8 + 0.5 * R()),
      size * 0.38,
      sat(0.1 + (0.6 * p[1]) / H + 0.25 * out + 0.2 * y),
      core,
    );
  }
}
function stem(m, a, b, r) {
  const n0 = m.V.length / 8;
  for (let j = 0; j < 2; j++) {
    const an = j * 2.094,
      o = [Math.cos(an), 0, Math.sin(an)];
    m.v([a[0] + o[0] * r, a[1], a[2] + o[2] * r], 0.3, o, -1);
    m.v([b[0] + o[0] * r * 0.5, b[1], b[2] + o[2] * r * 0.5], 0.4, o, -1);
  }
  for (let j = 0; j < 3; j++) {
    const i = n0 + j * 2,
      k = n0 + ((j + 1) % 3) * 2;
    m.tri(i, i + 1, k);
    m.tri(k, i + 1, k + 1);
  }
}
function rock(m, R, seg, wear, tilt = 0.6) {
  const a0 = R() * 6,
    tx = tilt * (R() - 0.5),
    tz = tilt * (R() - 0.5),
    lx = tilt * 0.6 * (R() - 0.5),
    lz = tilt * 0.6 * (R() - 0.5);
  const O = Array.from({ length: seg }, (_, i) => {
    const a = a0 + ((i + 0.6 * (R() - 0.5)) / seg) * 6.283,
      r = 0.72 + 0.5 * R();
    return [Math.cos(a) * r, Math.sin(a) * r, (R() - 0.5) * 0.4 * tilt];
  });
  const rings = [
    [-2.5, 1.3, 0.35, 0.1],
    [0.05, 1, 0.5, 0.2],
    [0.5, mix(0.95, 0.84, wear), 0.85, 0.5],
    [0.75, mix(0.82, 0.5, wear), 1.1, 1.3],
  ]
    .filter((_, i) => seg > 5 || i !== 1)
    .map(([y, r, ao, ny]) =>
      O.map(([x, z, j]) => {
        const f = sat(y + 0.3),
          px = x * r + lx * f,
          pz = z * r + lz * f;
        return { p: [px, y + (tx * px + tz * pz + j) * f, pz], n: [x - tx * ny, ny, z - tz * ny], ao };
      }),
    );
  const top = { p: [lx * 2, 0.78 + 0.14 * wear, lz * 2], n: [-tx, 1, -tz], ao: 1.1 };
  const face = (Q, t) => {
    const [a, b, c] = Q.map((q) => q.p),
      u = [0, 1, 2].map((i) => b[i] - a[i]),
      w = [0, 1, 2].map((i) => c[i] - a[i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = (Math.hypot(...n) || 1) * (n[0] * a[0] + n[1] * a[1] + n[2] * a[2] < 0 ? -1 : 1);
    const b0 = Q.map((q) =>
      m.v(
        q.p,
        q.ao,
        [0, 1, 2].map((i) => mix(n[i] / l, q.n[i], wear)),
        t,
      ),
    );
    for (let i = 1; i < b0.length - 1; i++) m.tri(b0[0], b0[i], b0[i + 1]);
  };
  for (let i = 0; i < seg; i++) {
    const j = (i + 1) % seg,
      t = 0.88 + 0.24 * R();
    for (let r = 0; r < rings.length - 1; r++) face([rings[r][i], rings[r][j], rings[r + 1][j], rings[r + 1][i]], t);
    face([rings.at(-1)[i], rings.at(-1)[j], top], 1.08);
  }
}
const SHAPES = {
  willow(m, R, lod) {
    const H = 1.4,
      core = [0, 0.4, 0],
      n = lod ? 3 : 5;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + R(),
        d = i ? 0.4 + 0.25 * R() : 0,
        y = i ? 0.45 + 0.4 * R() : 0.9;
      mass(
        m,
        R,
        [Math.cos(a) * d, y, Math.sin(a) * d],
        (lod ? 0.6 : 0.45) + 0.12 * R(),
        1.0,
        core,
        H,
        1.0,
        lod ? 5 : 16,
        lod ? 0.6 : 0.36,
      );
    }
  },
  alder(m, R, lod) {
    const H = 2.4,
      core = [0, 1.2, 0],
      n = lod ? 3 : 5;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + R(),
        d = 0.3 + 0.45 * R(),
        c = [Math.cos(a) * d, 1.1 + 0.9 * R(), Math.sin(a) * d];
      if (!lod && i < 3) stem(m, [c[0] * 0.15, -0.1, c[2] * 0.15], c, 0.05);
      mass(m, R, c, (lod ? 0.65 : 0.5) + 0.12 * R(), 0.8, core, H, 1.2, lod ? 5 : 16, lod ? 0.65 : 0.4);
    }
  },
  scrub(m, R, lod) {
    const H = 0.8,
      core = [0, 0.0, 0],
      n = lod ? 1 : 3;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + R(),
        d = i ? 0.5 : 0;
      mass(
        m,
        R,
        [Math.cos(a) * d, 0.25, Math.sin(a) * d],
        lod ? 0.95 : 0.55 + 0.15 * R(),
        0.65,
        core,
        H,
        1.0,
        lod ? 8 : 14,
        lod ? 0.6 : 0.36,
      );
    }
  },
  grass(m, R, lod) {
    const n = lod ? 6 : 11;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + R() * 0.5,
        ca = Math.cos(a),
        sa = Math.sin(a),
        r0 = 0.25 * R(),
        h = 0.6 + 0.5 * R(),
        out = 0.3 + 0.6 * R(),
        w = lod ? 0.2 : 0.13,
        t = 0.8 + 0.45 * R();
      const nn = [ca * 0.6, 1, sa * 0.6],
        p = (f, o) => [
          ca * (r0 + out * f * f) - sa * o,
          h * (f * 1.3 - 0.35 * f * f * out) - 0.05,
          sa * (r0 + out * f * f) + ca * o,
        ];
      const A = m.v(p(0, -w), 0.15, nn, t),
        B = m.v(p(0, w), 0.15, nn, t),
        C = m.v(p(0.55, -w * 0.7), 0.65, nn, t),
        E = m.v(p(0.55, w * 0.7), 0.65, nn, t),
        F = m.v(p(1, 0), 1.1, nn, t * 1.15);
      m.tri(A, B, C);
      m.tri(B, E, C);
      m.tri(C, E, F);
    }
  },
  fir(m, R, lod) {
    const tiers = lod ? 4 : 6,
      seg = lod ? 6 : 10;
    if (!lod) stem(m, [0, -0.05, 0], [0, 0.5, 0], 0.025);
    for (let i = 0; i < tiers; i++) {
      const f = i / tiers,
        y = 0.12 + 0.8 * f,
        r = 0.27 * (1 - f * 0.85) + 0.02,
        ph = R() * 6,
        top = m.v([0, y + (0.9 / tiers) * 1.9, 0], 0.5 + 0.5 * f, [0, 1, 0], 0.9);
      const b = m.V.length / 8;
      for (let j = 0; j < seg; j++) {
        const a = ph + (j / seg) * 6.283,
          k = (j & 1 ? 0.6 : 1) * (0.85 + 0.3 * R()),
          ca = Math.cos(a),
          sa = Math.sin(a);
        m.v(
          [ca * r * k, y - 0.03 * k, sa * r * k],
          0.45 + 0.5 * f + (j & 1 ? -0.2 : 0.15),
          [ca, 0.7, sa],
          j & 1 ? 0.8 : 1.15,
        );
      }
      for (let j = 0; j < seg; j++) m.tri(top, b + j, b + ((j + 1) % seg));
    }
  },
  stone(m, R, lod) {
    rock(m, R, lod ? 5 : 5 + ((R() * 3) | 0), 0.05 + 0.6 * R(), 0.4 + 0.6 * R());
  },
  slab(m, R, lod) {
    const sk = R() - 0.5,
      dip = 0.16 * (R() - 0.5),
      j = (a) => a * (R() - 0.5);
    let y = 0.05;
    for (let l = 0; l < (lod ? 3 : 4); l++) {
      const span = 2.2 - 0.4 * l,
        mid = j(0.8),
        th = (lod ? 0.18 : 0.11) + 0.08 * R(),
        tone = 0.85 + 0.25 * R();
      if (l) y += th;
      for (let a = mid - span + 0.6 * R(); a < mid + span - 0.4;) {
        const b = Math.min(mid + span, a + (lod ? 1.6 : 1) + 1.3 * R()),
          c = (a + b) / 2,
          f = 1.1 - 0.55 * l - 0.22 * c * c + j(0.7),
          d = 1.2 + 0.6 * R(),
          h = y + dip * c + j(0.08) - 0.04 * c * c,
          t = tone * (1 + j(0.2)),
          tx = dip + j(0.1),
          tz = -0.1 + j(0.12);
        const P = (x, z, dy) => [x + sk * z, h + tx * (x - c) + tz * (z - f) - 0.25 * Math.max(0, f - z - 0.9) + dy, z];
        const O = [
          [a + 0.25, f + j(0.4)],
          [c + j(0.5), f + 0.2 * R()],
          [b - 0.25, f + j(0.4)],
          [b, f - 0.3 - 0.4 * R()],
          [b - 0.2, f - d],
          [a + 0.2, f - d],
          [a, f - 0.3 - 0.4 * R()],
        ];
        const ctr = m.v(P(c, f - d / 2, 0.06), 1.08, [-tx, 1, -tz], t * 1.08),
          top = O.map(([x, z]) =>
            m.v(
              P(mix(x, c, 0.08), mix(z, f - d / 2, 0.1), 0),
              1,
              [-tx + 0.18 * (x - c), 1, -tz + 0.22 * (z - f + d / 2)],
              t * (1 + j(0.2)),
            ),
          );
        O.forEach(([x0, z0], i) => {
          const k = (i + 1) % 7,
            [x1, z1] = O[k],
            n = [z0 - z1, 0.5, x1 - x0],
            s = t * (0.8 + 0.15 * R());
          const q = (x, z, dy, ao) => m.v(P(x, z, dy), ao, n, s),
            A = q(x0, z0, -0.03, 0.95),
            B = q(x1, z1, -0.03, 0.95),
            C = q(x1, z1, -th - 0.04, 0.5),
            E = q(x0, z0, -th - 0.04, 0.5),
            F = q(mix(x1, c, -0.2), z1 + 0.2, -1.2, 0.4),
            G = q(mix(x0, c, -0.2), z0 + 0.2, -1.2, 0.4);
          m.I.push(ctr, top[i], top[k], top[i], top[k], B, top[i], B, A, A, B, C, A, C, E, E, C, F, E, F, G);
        });
        a = b + (R() < 0.3 ? 0.3 : 0.03);
      }
    }
  },
  log(m, R, lod, root) {
    const seg = lod ? 4 : 6,
      n = lod ? 2 : 5,
      b = m.V.length / 8,
      ph = R() * 6;
    for (let i = 0; i <= n; i++) {
      const f = i / n,
        r = mix(1, 0.45, f) * (root && i === 0 ? 1.5 : 1),
        bz = 0.5 * Math.sin(f * 3.14 + ph),
        by = 0.2 * Math.sin(f * 6.28);
      for (let j = 0; j < seg; j++) {
        const a = (j / seg) * 6.283,
          jag = i === n ? 0.04 * R() : 0;
        m.v(
          [f - 0.5 + jag, by + Math.cos(a) * r, bz + Math.sin(a) * r],
          0.4 + 0.65 * sat(Math.cos(a) * 0.6 + 0.5),
          [0, Math.cos(a), Math.sin(a)],
          0.85 + 0.3 * R(),
        );
      }
    }
    for (let i = 0; i < n; i++)
      for (let j = 0; j < seg; j++) {
        const a = b + i * seg + j,
          c = b + i * seg + ((j + 1) % seg);
        m.tri(a, a + seg, c);
        m.tri(c, a + seg, c + seg);
      }
    const cap = m.v([-0.5, 0, 0], 0.6, [-1, 0, 0], 0.8);
    for (let j = 0; j < seg; j++) m.tri(cap, b + j, b + ((j + 1) % seg));
    const spike = (p, d, w) => {
      const q = [p[0] + d[0], p[1] + d[1], p[2] + d[2]],
        nn = [0, 1, d[2] * 0.2];
      const A = m.v([p[0] - w, p[1], p[2]], 0.6, nn, 0.8),
        B = m.v([p[0] + w, p[1] + 0.4, p[2] + 0.4], 0.6, nn, 0.8),
        C = m.v([p[0], p[1] - 0.4, p[2] - 0.5], 0.5, nn, 0.8),
        E = m.v(q, 0.9, nn, 0.9);
      m.tri(A, B, E);
      m.tri(B, C, E);
      m.tri(C, A, E);
    };
    if (!lod)
      for (let i = 0; i < 3; i++) {
        const f = 0.3 + 0.6 * R(),
          a = (R() - 0.5) * 3;
        spike([f - 0.5, 0, 0], [0.05 + 0.04 * R(), Math.cos(a) * 1.8, Math.sin(a) * 2.2], 0.015);
      }
    if (root)
      for (let i = 0; i < (lod ? 5 : 11); i++) {
        const a = (i / 11) * 6.283 + R() * 0.5,
          l = 1.5 + 1.8 * R();
        spike(
          [-0.5, Math.cos(a) * 0.8, Math.sin(a) * 0.8],
          [-0.02 - 0.04 * R(), Math.cos(a) * l * 0.8, Math.sin(a) * l],
          0.03,
        );
      }
  },
};
const MAT = { willow: 0, alder: 0, scrub: 0, grass: 1, fir: 0, stone: 2, slab: 2, log: 3, rootlog: 3 };
const nvOf = (k) => (k === 'stone' ? 6 : 2);
function templates() {
  const m = mesher(),
    T = {};
  Object.keys(MAT).forEach((k, ki) => {
    T[k] = [[], []];
    for (let lod = 0; lod < 2; lod++)
      for (let v = 0; v < nvOf(k); v++) {
        const s = m.I.length,
          R = rand(300 + ki * 31 + v * 7);
        if (k === 'rootlog') SHAPES.log(m, R, lod, true);
        else SHAPES[k](m, R, lod);
        T[k][lod].push([s, m.I.length - s]);
      }
  });
  return { V: new Float32Array(m.V), I: new Uint32Array(m.I), T };
}
const PAL = {
  willow: [
    [0.062, 0.09, 0.036],
    [0.09, 0.105, 0.042],
    [0.11, 0.104, 0.048],
    [0.075, 0.095, 0.058],
  ],
  alder: [
    [0.045, 0.07, 0.032],
    [0.058, 0.078, 0.034],
    [0.078, 0.085, 0.038],
  ],
  scrub: [
    [0.055, 0.072, 0.032],
    [0.075, 0.078, 0.036],
    [0.115, 0.085, 0.038],
    [0.12, 0.058, 0.032],
  ],
  grass: [
    [0.105, 0.118, 0.06],
    [0.2, 0.175, 0.11],
  ],
  fir: [
    [0.03, 0.048, 0.027],
    [0.038, 0.055, 0.03],
  ],
  stone: [
    [0.28, 0.268, 0.25],
    [0.13, 0.126, 0.122],
  ],
  log: [
    [0.3, 0.28, 0.25],
    [0.18, 0.14, 0.105],
  ],
};
const mixc = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const detailAt = (z, cz) => 150 / (150 + Math.max(0, cz - 160 - z, z - cz - 60) * 2.2);
export async function growBanks(ctx, R, maps, K, cz) {
  const T = ctx.terrain,
    H = (x, z) => T.rockTopAt?.(x, z) ?? T.heightAt(x, z),
    rnd = rand(5150),
    room = K.room ?? 1;
  const items = [],
    count = {};
  const C = D.CROSS;
  const offTrack = (x, z) => {
    const s = D.alongS(x, z);
    return s > C.s0 - 15 && s < C.s1 + 15 && Math.abs(D.alongL(x, z)) < 16;
  };
  const blocks = R.blocks.filter((b) => b[1] < cz + K.down + 20);
  const bz = Math.min(...blocks.map((b) => b[1] - b[2])),
    inBlock = (x, z, r) =>
      z > bz - r &&
      blocks.some(
        (b) =>
          Math.abs(b[0] - x) < b[2] + r && Math.abs(b[1] - z) < b[2] + r && Math.hypot(b[0] - x, b[1] - z) < b[2] + r,
      );
  const claimed = (x, z) =>
    (T.rockClaim?.(x, z) || 0) > 0.5 || T.rockTopAt?.(x, z) != null || (T.talusAt?.(x, z) || 0) > 0.5;
  maps.forEach((M) => {
    const far = !!M.box.far,
      N = M.n,
      near = maps[0];
    const stamp = (x, z, r, a) => {
      const ci = (x - M.box.x0) / M.c,
        cj = (z - M.box.z0) / M.c,
        rr = Math.max(r / M.c, 0.8),
        e = Math.ceil(rr);
      for (let j = Math.max(0, (cj | 0) - e); j <= Math.min(N - 1, (cj | 0) + e); j++)
        for (let i = Math.max(0, (ci | 0) - e); i <= Math.min(N - 1, (ci | 0) + e); i++) {
          const d = Math.hypot(i + 0.5 - ci, j + 0.5 - cj) / rr;
          if (d < 1) {
            const k = j * N + i;
            M.occ[k] = Math.min(1, Math.max(M.occ[k], a * (1 - d * d)));
          }
        }
    };
    const grad = (k) => {
      const i = k % N,
        j = (k / N) | 0;
      if (i < 2 || j < 2 || i > N - 3 || j > N - 3) return [0, 0];
      return [(M.hs[k + 2] - M.hs[k - 2]) / (4 * M.c), (M.hs[k + 2 * N] - M.hs[k - 2 * N]) / (4 * M.c)];
    };
    const taken = new Map(),
      key = (i, j) => i * 4096 + j;
    const free = (x, z, r, g = 1) => {
      const i = Math.floor(x / 8),
        j = Math.floor(z / 8);
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (const t of taken.get(key(i + a, j + b)) || [])
            if (Math.hypot(t[0] - x, t[1] - z) < (t[2] + r) * g) return false;
      return true;
    };
    const take = (x, z, r) => {
      const k = key(Math.floor(x / 8), Math.floor(z / 8));
      (taken.get(k) || taken.set(k, []).get(k)).push([x, z, r]);
    };
    const add = (kind, x, y, z, sx, sy, sz, yaw, col, o = {}) => {
      const g = 0.88 + 0.24 * rnd();
      items.push({
        kind,
        keep: o.keep,
        v: (rnd() * nvOf(kind)) | 0,
        lod: o.lod ?? (far || detailAt(z, cz) < 0.42 ? 1 : 0),
        d: [
          x,
          y,
          z,
          sx,
          Math.cos(yaw),
          Math.sin(yaw),
          sy,
          sz,
          col[0] * g,
          col[1] * g,
          col[2] * g,
          o.w ?? R.lvAt(x, z),
          o.gx || 0,
          o.gz || 0,
          MAT[kind],
          o.x || 0,
        ],
      });
      count[kind] = (count[kind] || 0) + 1;
      if (o.occ !== 0) stamp(x, z, o.r || Math.max(sx, sz) * 1.5, o.occ ?? 0.85);
    };
    const pick = (list, x, z, salt) => {
      const u = sat(0.5 + 1.1 * nz.n2(x / 23 + salt, z / 23) + (rnd() - 0.5) * 0.6);
      return list[Math.min(list.length - 1, (u * list.length) | 0)];
    };
    const ok = (x, z) => {
      const k = M.idx(x, z);
      if (k < 0 || M.w[k] < 0.35 || M.edge[k] < 1 || M.slope[k] > 1) return -1;
      if (far) {
        const q = near.idx(x, z);
        if (q >= 0 && near.w[q] > 0.35) return -1;
      }
      return offTrack(x, z) || claimed(x, z) ? -1 : k;
    };
    const grey = (t) => mixc(PAL.stone[0], PAL.stone[1], t);
    const row = (z, s) => M.rows[clamp(((z - M.box.z0) / M.c) | 0, 0, N - 1)]?.[s < 0 ? 0 : 1];
    const stone = (x, z, r, moss = 0, gap = 0.8) => {
      const k = M.idx(x, z);
      if (k < 0 || !free(x, z, r, gap) || inBlock(x, z, r * 1.4 + 1.2) || claimed(x, z) || offTrack(x, z)) return 0;
      const wa = R.wAt(x, z),
        w = Math.abs(wa - R.lvAt(x, z)) < 2 ? wa : R.lvAt(x, z),
        g = H(x, z),
        wet = g < w,
        fl = r * ((wet ? 0.5 : 0.6) + 0.45 * rnd()),
        [gx, gz] = grad(k);
      if (wet ? w - g > 0.9 + r : M.w[k] < 0.3 || (M.slope[k] > 0.6 && g - w > 1.2 + r)) return 0;
      const y = wet ? Math.max(g, w + 0.08 + r * (0.25 + 0.35 * rnd()) - 0.8 * fl) : g - fl * (0.1 + 0.35 * rnd());
      add(
        'stone',
        x,
        y,
        z,
        r * (1 + 0.6 * rnd()),
        fl,
        r * (0.85 + 0.3 * rnd()),
        rnd() * 6.283,
        grey(r > 1.5 ? 0.25 + 0.6 * rnd() : rnd()),
        {
          w,
          gx: gx * 0.5 + (rnd() - 0.5) * 0.4,
          gz: gz * 0.5 + (rnd() - 0.5) * 0.4,
          r: r * 1.9,
          occ: wet ? 0 : 0.9,
          x: moss,
          lod: r < 0.6 || far ? 1 : 0,
        },
      );
      take(x, z, r);
      return 1;
    };
    const group = (x, z, r, n, moss = 0) => {
      if (!stone(x, z, r, moss)) return 0;
      for (let i = 0; i < n; i++)
        stone(
          x + (rnd() - 0.5) * (2 * r + 3),
          z + (rnd() * 1.5 - 0.5) * (r + 4),
          Math.max(0.3, r * (0.2 + 0.4 * rnd() ** 1.5)),
          moss * 0.5,
        );
      return 1;
    };
    const ledge = (x, z, r, s, moss = 0.4, up = 0) => {
      const w = R.lvAt(x, z),
        y = Math.max(H(x, z) - 0.05 * r, w + 0.15) + up,
        sy = r * (1.3 + 0.4 * rnd()),
        yaw = Math.atan2(12, R.x(z + 6) - R.x(z - 6)) + (s < 0 ? Math.PI : 0) + (rnd() - 0.5) * 0.7;
      add('slab', x, y, z, r, sy, r, yaw, grey(0.3 + 0.3 * rnd()), {
        gx: s * 0.12,
        gz: 0.1,
        r: r * 1.6,
        occ: 0.7,
        x: moss,
      });
      take(x, z, r * 1.2);
      if (moss > 0.3) {
        const q = 0.8 + 0.6 * rnd(),
          xx = x + s * r;
        add(
          'scrub',
          xx,
          Math.max(H(xx, z), y + 0.35 * sy) - 0.1,
          z,
          q * 1.3,
          q,
          q * 1.3,
          yaw,
          PAL.scrub[(rnd() * 3) | 0],
          { occ: 0 },
        );
      }
    };
    const clump = (x, z, s, kind, col, n = 1 + ((rnd() * 2.6) | 0)) => {
      for (let i = 0; i < n; i++) {
        const a = rnd() * 6.283,
          d = i ? s * (0.9 + 0.4 * rnd()) : 0,
          t = i ? s * (0.55 + 0.3 * rnd()) : s,
          px = x + Math.cos(a) * d,
          pz = z + Math.sin(a) * d;
        add(
          i && rnd() < 0.4 ? 'scrub' : kind,
          px,
          H(px, pz) - 0.15,
          pz,
          t * 1.1,
          t * (0.9 + 0.3 * rnd()),
          t * 1.1,
          a,
          col,
          { r: t * 1.7, occ: 0.95, keep: !i },
        );
      }
      take(x, z, s * 1.3);
    };
    if (!far)
      for (const s of [-1, 1]) {
        const z0 = Math.max(M.box.za + 20, cz - 300),
          z1 = M.box.zb - 8,
          X = (z, e) => R.at(z, s, e);
        const bare = (x, z) => {
          const k = M.idx(x, z);
          return k >= 0 && (M.edge[k] < 0.5 || Math.max(M.grav[k], M.rock[k], M.talus[k]) > 0.45);
        };
        for (let z = z0; z < z1; z += 2.5 + 4 * rnd()) {
          const S = row(z, s);
          if (!S || S.near < 0.3) continue;
          if (S.led > 0.6) {
            const r = 2.7 + 0.8 * rnd();
            for (let e = r * 0.8 - Math.min(S.out, 3); e < 6; e += 2) {
              const x = X(z, e);
              if (
                free(x, z, r, 1.3) &&
                !inBlock(x, z, r + 2) &&
                !claimed(x, z) &&
                !claimed(X(z, e + 2 * r), z) &&
                !offTrack(x, z) &&
                H(x, z) - S.lv < 4
              ) {
                ledge(x, z, r, s, 0.15);
                ledge(X(z + 2, e + r * 1.4), z + 2, r * 0.85, s, 0.5, 0.5);
                for (let i = 0; i < 7; i++) {
                  const zz = z + (rnd() - 0.5) * r * 5;
                  stone(X(zz, e - r - 2 * rnd()), zz, 0.4 + 0.7 * rnd() ** 2);
                }
                break;
              }
            }
            continue;
          }
          if (rnd() < S.rub * 0.55 + S.out * 0.06) {
            const r = 1.1 + 1.2 * rnd() ** 1.5 + 0.4 * S.steep,
              e = Math.max(
                mix(-S.out * 0.8, Math.min(S.wide, 14) * 0.5 * (1 - 0.8 * S.steep), rnd() ** 1.4),
                r > 1.7 ? -1.5 : -9,
              );
            for (let q = 0; q < 3; q++) if (group(X(z, e + q * 2.5), z, r, 8 + 8 * rnd())) break;
          }
        }
        for (let z = z0; z < z1; z += 2 + 2 * rnd()) {
          const S = row(z, s);
          if (!S || S.grn < 0.5) continue;
          const x = X(z, S.rim + 0.6 + 6 * rnd()),
            wil = rnd() < 0.65;
          if (ok(x, z) >= 0 && free(x, z, 0.8, 0.8))
            clump(
              x,
              z,
              1.2 + 1 * rnd(),
              wil ? 'willow' : 'scrub',
              wil ? pick(PAL.willow, x, z, 3) : PAL.scrub[(rnd() * 3) | 0],
              2,
            );
        }
        for (const [r0, r1, per, lip] of [
          [0.75, 1.6, 1.6, 1],
          [0.4, 0.8, 3, 1],
          [0.7, 1.5, 1.4, 0],
          [0.3, 0.75, 7, 0],
        ])
          for (let z = z0; z < z1; z += 1 / per) {
            const zz = z + rnd() / per,
              S = row(zz, s);
            if (!S || S.near < 0.3 || S.led > 0.5) continue;
            const lo = -S.out * (r1 < 1 ? 0.7 : 1) - 1,
              e = lip ? mix(1.2, lo, rnd() ** 1.3) : mix(1, Math.min(S.wide + 2, 20), rnd() ** 1.3),
              x = X(zz, e);
            const d =
              S.rub *
              (lip ? 0.5 + ss(lo, 0.5, e) : mix(1, 0.5, ss(0, 14, e)) * (0.4 + S.wide / 14)) *
              sat((lip ? 0.6 : r1 < 1 ? 0.65 : 0.4) + 2.4 * nz.n2(e / 6 + s * 31, zz / 8));
            if (rnd() < d && bare(x, zz)) stone(x, zz, mix(r0, r1, rnd() ** 1.5), 0, e < 0 ? 1.05 : 0.85);
          }
      }
    const step = far ? 6 : 2.4,
      dens = K.grow;
    const zA = Math.max(M.box.za, M.box.z0 + 4),
      zB = Math.min(M.box.zb, M.box.z0 + M.box.size - 4);
    for (let zz = zA; zz < zB; zz += step) {
      const down = !far && zz > cz + K.from,
        reach = far ? 70 : down ? 14 : K.reach * 0.85;
      for (let xx = R.west(zz) - reach; xx < R.east(zz) + reach; xx += step) {
        const x = xx + rnd() * step,
          z = zz + rnd() * step,
          q = rnd() / dens,
          q2 = rnd(),
          q3 = rnd();
        const k = ok(x, z);
        if (k < 0) continue;
        const e = M.edge[k],
          ab = M.above[k],
          sl = M.slope[k];
        const sv = detailAt(z, cz),
          upk = far ? 1 : ss(0.6, 0.35, sv),
          big = far ? 1.4 : 1 + 0.3 * upk;
        if (!far && !down && rnd() < 0.8 * ss(40, 90, e)) continue;
        const gv = M.grav[k],
          rk = M.rock[k],
          tl = M.talus[k],
          sh = M.shrub[k],
          dry = M.dry[k],
          hk = M.hero[k],
          [gx, gz] = grad(k),
          hr = e < 30 ? 3 + 0.4 * e : 99;
        const y = H(x, z),
          yaw = rnd() * 6.283;
        if (gv > 0.5) {
          if (far) continue;
          if (e > 3 && q < 0.05 * sat(0.5 + 1.5 * nz.n2(e / 6, z / 18)) * (1 - hk))
            group(x, z, (0.6 + 0.8 * q2 ** 2) * big, 3);
          else if (gv < 0.85 && ab > 1 && e > 4 && q < 0.5 * (1 - upk) && !down) {
            const s = 0.6 + 0.4 * q2;
            add('grass', x, y, z, s, s * 0.9, s, yaw, mixc(PAL.grass[0], PAL.grass[1], 0.5 + 0.5 * q3), { occ: 0.3 });
          }
          continue;
        }
        if (rk > 0.5 || tl > 0.5) {
          if (e < 3.5 || inBlock(x, z, 2) || (hk > 0.5 && e < 16)) continue;
          if (rk > 0.5) {
            if (!far && !down && sl < 0.8 && q < 0.03 * K.ledge * (1 - 0.6 * upk) && free(x, z, 6))
              ledge(x, z, 2 + 1.5 * q2, x < R.x(z) ? -1 : 1, 0.6);
          } else if (q < (far ? 0.05 : 0.08) * (1 - 0.5 * (far ? 0 : upk)))
            group(x, z, (0.6 + 1.2 * q2 ** 2) * big, far ? 1 : 4, down ? 0 : 0.4 * q3);
          continue;
        }
        if (down || e < 2 || ab < 0.4) continue;
        const lim = Math.max(0.8, hr);
        const grove = nz.n2(x / 16 + 200, z / 16);
        if (e > 12 + 14 * hk && grove > 0.3 && q < (far ? 0.06 : 0.16)) {
          const h = Math.min((2.5 + 5 * q2 * q2) * (far ? 1.5 : 1), hr - 0.5);
          if (h > 1.8 && free(x, z, 1)) {
            add('fir', x, y - 0.2, z, h * (1 + 0.3 * q3), h, h * (1 + 0.3 * q3), yaw, PAL.fir[q3 < 0.5 ? 0 : 1], {
              r: h * 0.35,
              occ: 0.9,
            });
            take(x, z, 1);
            continue;
          }
        }
        if (q < (sh > 0.5 ? (far ? 0.3 : 0.5) : far ? 0.02 : 0.05) * (1 - 0.5 * (far ? 0 : upk))) {
          const core = ss(0.5, 0.75, sh),
            tall = !far && e > 8 && core > 0.3 && nz.n2(x / 30 + 70, z / 30) > 0.15;
          let s = (1.0 + 0.5 * core + 0.8 * q2) * big;
          if (free(x, z, s * 1.2)) {
            if (tall) {
              s = Math.min(s * 1.1, Math.max(lim, 2.5) / 2.3);
              clump(x, z, s, 'alder', pick(PAL.alder, x, z, 5), 1 + (q3 < 0.5 ? 1 : 0));
            } else {
              s = Math.min(s, Math.max(lim, 2.2) / 1.4);
              clump(
                x,
                z,
                s,
                q3 < 0.2 ? 'scrub' : 'willow',
                q3 < 0.2 ? pick(PAL.scrub, x, z, 9) : pick(PAL.willow, x, z, 3),
                far || upk > 0.5 ? 1 : undefined,
              );
            }
            continue;
          }
        }
        if (q2 > 0.985 && !far && free(x, z, 1)) {
          stone(x, z, 0.5 + 0.8 * q3, 0.8);
          continue;
        }
        if (!far && q3 < 0.5 * (1 - 0.9 * upk) * dens) {
          const s = (0.9 + 0.7 * rnd()) * (1 - 0.3 * hk);
          add(
            'grass',
            x,
            y,
            z,
            s * 1.2,
            s * (0.8 + 0.5 * rnd()),
            s * 1.2,
            yaw,
            mixc(PAL.grass[0], PAL.grass[1], sat(dry * 1.2 - 0.1 + (rnd() - 0.5) * 0.4)),
            { gx: gx * 0.7, gz: gz * 0.7, occ: 0.2 },
          );
        }
      }
    }
    const log = (x, z, len, r, ang, root, lift = 0) => {
      const dx = Math.cos(ang),
        dz = Math.sin(ang),
        ax = x - (dx * len) / 2,
        az = z - (dz * len) / 2,
        bx = x + (dx * len) / 2,
        bz = z + (dz * len) / 2;
      if (
        ok(ax, az) < 0 ||
        ok(bx, bz) < 0 ||
        R.edge(ax, az) < 1.5 ||
        R.edge(bx, bz) < 1.5 ||
        inBlock(x, z, 1) ||
        inBlock(ax, az, 0.5) ||
        inBlock(bx, bz, 0.5)
      )
        return false;
      const fl = (px, pz) => Math.max(H(px, pz), R.lvAt(px, pz) - 0.1);
      let ay = fl(ax, az),
        by = fl(bx, bz);
      const mid = fl(x, z) - (ay + by) / 2;
      if (mid > 0) {
        ay += mid;
        by += mid;
      }
      if (Math.abs(ay - by) > len * 0.3 || Math.abs(mid) > 1) return false;
      const g = (by - ay) / len;
      add(
        root ? 'rootlog' : 'log',
        x,
        (ay + by) / 2 + r * 0.7 + lift,
        z,
        len,
        r,
        r,
        ang,
        mixc(PAL.log[0], PAL.log[1], rnd() ** 1.5),
        { gx: dx * g, gz: dz * g, occ: 0 },
      );
      for (let u = -0.5; u <= 0.5; u += 1 / len) stamp(x + dx * len * u, z + dz * len * u, r * 2.5, 0.6);
      return true;
    };
    const flowAt = (z) => Math.atan2(16, R.x(z + 8) - R.x(z - 8));
    let logs = 0;
    const want = far ? 6 : 22;
    for (let i = 0; i < 800 && logs < want * dens; i++) {
      const z = mix(zA, Math.min(zB, cz - 30), rnd()),
        s = rnd() < 0.5 ? -1 : 1,
        e = 4 + 14 * rnd() ** 1.3,
        x = s < 0 ? R.west(z) - e : R.east(z) + e,
        k = ok(x, z);
      if (k < 0 || M.grav[k] < 0.5 || M.slope[k] > 0.4 || M.hero[k] > 0.3) continue;
      const flow = flowAt(z),
        sc = far ? 1.5 : 1;
      if (rnd() < 0.15) {
        const a0 = flow + (rnd() - 0.5) * 1.4;
        let n = 0;
        if (log(x, z, (9 + 4 * rnd()) * sc, 0.45 * sc, a0, true)) {
          n++;
          for (let j = 0; j < 5; j++)
            if (
              log(
                x + (rnd() - 0.5) * 6,
                z + (rnd() - 0.5) * 6 - 2,
                (4 + 5 * rnd()) * sc,
                (0.22 + 0.15 * rnd()) * sc,
                a0 + (rnd() - 0.5) * 1.1,
                false,
                (0.25 * rnd() * j) / 3,
              )
            )
              n++;
        }
        logs += n;
      } else if (log(x, z, (6 + 7 * rnd()) * sc, (0.3 + 0.18 * rnd()) * sc, flow + (rnd() - 0.5) * 0.7, rnd() < 0.5))
        logs++;
    }
  });
  if (!items.length) return { n: 0 };
  const tp = templates(),
    vb = ctx.buffer(tp.V, 32),
    ib = ctx.buffer(tp.I, 16);
  const groups = new Map(),
    chunks = new Map(),
    all = new Float32Array(items.length * 16);
  let n = 0,
    tris = 0;
  const reach = [1100, mix(420, 800, room), mix(280, 600, room)],
    swap = mix(280, 450, room),
    share = mix(0.6, 1, room);
  for (const it of items) {
    const ch = Math.floor(it.d[2] / 100),
      k = it.kind,
      cls =
        k === 'grass' || (k === 'stone' && it.d[3] < 0.9)
          ? 2
          : k === 'slab' || k === 'fir' || k.endsWith('log') || (k === 'stone' && it.d[3] > 1.4) || it.keep
            ? 0
            : 1,
      key = `${ch}|${k}|${it.lod}|${it.v}|${cls}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { ch, t: tp.T[k][it.lod][it.v], t1: tp.T[k][1][it.v], cls, l: [] }));
    g.l.push(it.d);
  }
  for (const g of groups.values()) {
    let C2 = chunks.get(g.ch);
    if (!C2) chunks.set(g.ch, (C2 = { b: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], runs: [] }));
    const m = g.cls === 2 ? Math.ceil(g.l.length * share) : g.l.length;
    C2.runs.push([g.t, g.t1, m, n, reach[g.cls]]);
    tris += (g.t[1] / 3) * m;
    for (let i = 0; i < m; i++) {
      const d = g.l[i];
      all.set(d, n++ * 16);
      for (let a = 0; a < 3; a++) {
        C2.b[a] = Math.min(C2.b[a], d[a] - 10);
        C2.b[a + 3] = Math.max(C2.b[a + 3], d[a] + 12);
      }
    }
  }
  const ab = ctx.buffer(all, 32),
    list = [...chunks.values()];
  const A = (l, c) =>
    Array.from({ length: c }, (_, i) => ({ shaderLocation: l + i, offset: i * 16, format: 'float32x4' }));
  const vis = (pl, b) =>
    !pl ||
    pl.every(
      (p) =>
        p[0] * (p[0] > 0 ? b[3] : b[0]) + p[1] * (p[1] > 0 ? b[4] : b[1]) + p[2] * (p[2] > 0 ? b[5] : b[2]) + p[3] >= 0,
    );
  ctx.addDrawable({
    label: 'dress-banks',
    code: code(K, cz),
    order: 1.5,
    vertexBuffers: [
      { arrayStride: 32, attributes: A(0, 2) },
      { arrayStride: 64, stepMode: 'instance', attributes: A(2, 4) },
    ],
    draw(p, view) {
      if (view.kind && view.kind !== 'main') return;
      p.setVertexBuffer(0, vb);
      p.setVertexBuffer(1, ab);
      p.setIndexBuffer(ib, 'uint32');
      const e = view.camPos,
        zoom = view.fovY ? clamp(Math.tan(view.fovY / 2) / 0.45, 0.5, 1.5) : 1;
      for (const { b, runs } of list) {
        if (!vis(view.planes, b)) continue;
        const d = e
          ? zoom *
            Math.hypot(clamp(e[0], b[0], b[3]) - e[0], clamp(e[1], b[1], b[4]) - e[1], clamp(e[2], b[2], b[5]) - e[2])
          : 0;
        for (const r of runs)
          if (d < r[4]) {
            const t = r[d > swap ? 1 : 0];
            p.drawIndexed(t[1], r[2], t[0], 0, r[3]);
          }
      }
    },
  });
  return { n, tris: Math.round(tris), ...count };
}
const code = (K, cz) => `
struct BI { @location(0) p: vec4f, @location(1) n: vec4f, @location(2) a: vec4f, @location(3) b: vec4f, @location(4) c: vec4f, @location(5) d: vec4f };
struct BO { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) c: vec3f, @location(2) m: vec4f, @location(3) l: vec3f };
@vertex fn vs(i: BI) -> BO {
  let cs = i.b.xy; let l = i.p.xyz * vec3f(i.a.w, i.b.z, i.b.w);
  var q = vec3f(l.x * cs.x - l.z * cs.y, l.y, l.x * cs.y + l.z * cs.x);
  q.y += dot(q.xz, i.d.xy);
  let w = i.a.xyz + q;
  let ln = i.n.xyz / max(vec3f(i.a.w, i.b.z, i.b.w), vec3f(0.01));
  let n = normalize(vec3f(ln.x * cs.x - ln.z * cs.y, ln.y, ln.x * cs.y + ln.z * cs.x) + vec3f(0.0, 1e-4, 0.0));
  let up = vec3f(0.0, 1.0, 0.0);
  let lp = i.a.xyz + vec3f(0.0, max(0.6, min(i.b.z, 6.0) * 0.8), 0.0);
  var s = terrainVisN(lp, up); if (s > 0.0) { s *= objShadow1(lp) * sunAtt(lp); }
  let amb = groundAmbient(i.a.xyz + vec3f(0.0, 0.3, 0.0), up, up);
  let L = frame.sunDir.xyz; let E = frame.sunE.rgb * s;
  let mat = i.d.z; let ao = i.p.w;
  var alb = i.c.rgb * max(i.n.w, 0.0);
  if (i.n.w < 0.0) { alb = vec3f(0.07, 0.058, 0.048); }
  let deepK = 1.0 - smoothstep(250.0, 600.0, length(i.a.xz));
  let sky = normalize(vec3f(0.3, 0.75, 0.6));
  let gk = deepK * (1.0 - smoothstep(-60.0, 30.0, i.a.z - ${cz.toFixed(2)}));
  let fill = frame.sunE.rgb * ${(0.03 * K.fill).toFixed(4)} * gk * (1.0 - saturate(s * 1.5));
  let A = amb * (1.0 + 0.8 * deepK) + fill;
  let V = normalize(frame.camPos.xyz - w);
  var o: BO; o.pos = frame.viewProj * vec4f(w, 1.0); o.w = w; o.m = vec4f(0.0, 99.0, mat, 0.0); o.l = vec3f(0.0);
  var c: vec3f;
  if (mat < 1.5) {
    // dark skirts and lit crowns, so each clump stands apart in shade
    let deep = smoothstep(0.1, 0.95, ao);
    let crown = saturate(dot(n, sky) * 0.7 + 0.4);
    let tr = alb * vec3f(0.7, 0.65, 0.35);
    let fl = saturate(dot(n, L) * 0.8 + 0.25);
    let back = saturate(-dot(V, L));
    let lit = select(mix(0.16, 1.75, deep * deep * 0.6 + deep * 0.4) * (0.5 + 0.8 * crown), mix(0.35, 1.3, deep) * (0.7 + 0.4 * crown), mat > 0.5);
    c = alb * mix(vec3f(0.9, 1.0, 1.05), vec3f(1.12, 1.05, 0.85), deep) * A * lit + E * (alb * fl * 0.85 + tr * (0.12 + 0.35 * back * back)) * mix(0.1, 1.0, deep);
  } else {
    // lit crowns and shaded flanks, so each stone stands apart in shade
    let st = mat < 2.5;
    let form = select(0.38 + 0.95 * saturate(dot(n, sky) * 0.7 + 0.4), mix(0.36, 1.6, smoothstep(-0.3, 0.85, dot(n, normalize(vec3f(-0.7, 0.62, 0.35))))), st);
    let light = select(A, mix(vec3f(lum(A)), A, 0.65), st) * ao * form + E * max(dot(n, L), 0.0) * select(1.0, 0.7 * ao, st);
    c = alb * light;
    o.m = vec4f(select(0.0, i.d.w * smoothstep(0.6, 0.9, n.y), st), w.y - i.c.w, mat, smoothstep(0.8, 2.0, i.a.w));
    o.l = light * ${K.gain.toFixed(3)};
  }
  o.c = c * ${K.gain.toFixed(3)};
  return o;
}
fn bkNz(q: vec3f) -> vec4f { return (noise3(q) - vec4f(0.514, 0.507, 0.496, 0.481)) * vec4f(3.47, 3.8, 3.6, 2.85); }
@fragment fn fs(i: BO) -> GOut {
  var c = i.c;
  if (i.m.z > 1.5) {
    let g = bkNz(i.w * 0.07); let g2 = bkNz(i.w * 0.31);
    let wet = 1.0 - smoothstep(0.15, 0.5 + 0.15 * g.x, i.m.y);
    if (i.m.z < 2.5) {
      // fractures part the larger stone
      let cr = (1.0 - smoothstep(0.0, 0.1, abs(bkNz(i.w * vec3f(0.08, 0.16, 0.08) + 3.0).w))) * smoothstep(-0.5, 0.5, g.x) * i.m.w;
      c *= max(1.0 + 0.2 * g.y + 0.16 * g2.x + 0.12 * g2.w * i.m.w, 0.6) * (1.0 - 0.45 * cr);
      // moss on the tops
      let moss = smoothstep(0.5, 0.8, i.m.x * 0.8 + 0.5 * g.z + 0.1 * g2.y) * (1.0 - wet);
      c = mix(c, vec3f(0.085, 0.10, 0.045) * (1.0 + 0.3 * g2.z) * i.l, 0.8 * moss);
    } else { c *= 1.0 + 0.15 * g2.x; }
    c *= mix(1.0, 0.5, wet);
  }
  return makeOut(c, i.w, i.w);
}`;
