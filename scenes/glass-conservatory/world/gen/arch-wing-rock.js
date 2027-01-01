import { W, BEDS, bedH } from './arch-wing-plan.js';
import { TAU, clamp, mix, ss, fbm, noise, f3, n3, cmix, makeRng, groundH, curvature } from './arch-wing-geo.js';
import { bayD } from './arch-wing-floor.js';
const STRATA = [
    [0.135, 0.122, 0.1],
    [0.125, 0.122, 0.112],
  ],
  TUFA = [
    [0.14, 0.127, 0.1],
    [0.118, 0.112, 0.095],
  ];
function outline(rng, k, sub, sq = 0.75) {
  const C = [];
  for (let i = 0; i < k; i++) {
    const a = ((i + (rng() - 0.5) * 0.5) / k) * TAU,
      c = Math.cos(a),
      s = Math.sin(a),
      r = 0.85 + rng() * 0.25;
    C.push([Math.sign(c) * Math.pow(Math.abs(c), sq) * r, Math.sign(s) * Math.pow(Math.abs(s), sq) * r]);
  }
  const o = [];
  for (let i = 0; i < k; i++)
    for (let j = 0; j < sub; j++) {
      const a = C[i],
        b = C[(i + 1) % k],
        t = j / sub;
      o.push([mix(a[0], b[0], t), mix(a[1], b[1], t)]);
    }
  return o;
}
function stack(m, rows, pc, o, cap) {
  const n = rows[0].length,
    v0 = m.n,
    i0 = m.ni;
  const put = (q) => {
    const [x, y, z, cav, k, up] = q,
      nn = fbm(x * 2.2, z * 2.2 + y, 71, 2);
    m.sh(
      pc[0] * k,
      pc[1] * k,
      pc[2] * k,
      1 - cav * 0.45,
      0,
      cav,
      0,
      clamp((o.moss ?? 0.6) * (0.35 + 0.7 * up + cav * 0.6) * (0.5 + nn), 0, 1),
      clamp((o.wet ?? 0.3) + cav * 0.2, 0, 1),
    );
    m.v(o.hidden !== undefined ? Math.max(x, o.hidden - 0.04) : x, y, z, 0, 1, 0, z + x, y);
  };
  let b = m.n,
    st = m.ni,
    prev = b;
  for (const q of rows[0]) put(q);
  for (let j = 1; j < rows.length; j++) {
    const R = rows[j],
      cur = m.n;
    for (const q of R) put(q);
    for (let i = 0; i < n; i++) {
      const a = prev + i,
        c = prev + ((i + 1) % n);
      if (o.hidden !== undefined && Math.max(m.d[a * 20], m.d[c * 20], m.d[(cur + i) * 20]) <= o.hidden - 0.039)
        continue;
      m.quad(a, cur + i, cur + ((i + 1) % n), c);
    }
    prev = cur;
    if (R.hard) {
      m.smooth(b, st);
      b = prev = m.n;
      st = m.ni;
      for (const q of R) put(q);
    }
  }
  const cx = rows[rows.length - 1].reduce((s, q) => s + q[0], 0) / n,
    cy = rows[rows.length - 1].reduce((s, q) => s + q[1], 0) / n,
    cz = rows[rows.length - 1].reduce((s, q) => s + q[2], 0) / n;
  put([cx, cy + (cap || 0), cz, 0, 1, 1]);
  const ci = m.n - 1;
  for (let i = 0; i < n; i++) m.tri(ci, prev + ((i + 1) % n), prev + i);
  m.smooth(b, st);
  curvature(m, v0, i0, 3);
  for (let i = v0; i < m.n; i++) {
    const q = i * 20;
    if (m.d[q + 15] > 0.5) m.d[q + 13] = Math.min(m.d[q + 13], -m.d[q + 15] * 0.7);
  }
}
export function strata(m, rng, cx, cy, cz, rx, h, rz, o = {}) {
  const rot = o.rot ?? 0,
    cs = Math.cos(rot),
    sn = Math.sin(rot),
    dip = o.dip ?? 0.12,
    dipz = o.dipz ?? 0,
    sd = rng() * 90;
  m.use(cmix(STRATA[0], STRATA[1], rng()), 0.1, { hue: 0.06 });
  const O = outline(rng, 5 + (rng() < 0.5), 3, 0.7).map((p, i) => {
      const q = 0.94 + 0.1 * noise(i * 0.7, sd, 7);
      return [p[0] * q, p[1] * q * (1 + 0.25 * p[0])];
    }),
    ins = Math.min(0.1, 0.025 / Math.min(rx, rz));
  const loop = (y, k, cav, up, t) =>
    O.map((p, i) => {
      const lx = p[0] * rx * k,
        lz = p[1] * rz * k,
        x = cx + lx * cs - lz * sn,
        z = cz + lx * sn + lz * cs;
      return [
        x,
        cy + y + dip * lx + dipz * lz + (0.05 * f3(x * 2.5 + sd, 1, z * 2.5, 2) + 0.012 * f3(x * 9, sd, z * 9, 2)) * up,
        z,
        cav,
        t,
        up,
      ];
    });
  const lip = loop(h - 0.012, 1, 0, 0.2, 1.04);
  lip.hard = true;
  stack(
    m,
    [
      loop(-0.2, 1.03, 0.7, 0, 0.75),
      loop(h * 0.4, 1.01, 0.15, 0, 0.95),
      lip,
      loop(h, 1 - ins, 0, 1, 1.05),
      loop(h + 0.008, 0.65, 0.05, 1, 0.97 + 0.06 * rng()),
      loop(h + 0.012, 0.3, 0.05, 1, 1.02),
    ],
    m.pc,
    o,
    0,
  );
}
export function tufa(m, rng, cx, cy, cz, rx, h, rz, o = {}) {
  const rot = o.rot ?? 0,
    cs = Math.cos(rot),
    sn = Math.sin(rot),
    sd = rng() * 90,
    res = o.res || 0.07;
  const na = clamp(Math.round(((rx + rz) * 3.2) / res), 9, 30),
    nr = clamp(Math.round((h + Math.min(rx, rz)) / res), 5, 14);
  m.use(cmix(TUFA[0], TUFA[1], rng()), 0.1, { hue: 0.06 });
  const rows = [],
    amp = Math.min(1.4, 0.45 + rx + rz);
  for (let j = 0; j <= nr; j++) {
    const t = j / nr,
      e = mix(-0.3, 1.35, t),
      R = [];
    for (let i = 0; i < na; i++) {
      const a = (i / na) * TAU,
        ca = Math.cos(a),
        sa = Math.sin(a),
        ce = Math.cos(e),
        se = Math.sin(e);
      const big = f3(ca * ce * 1.1 + sd, se * 1.1, sa * ce * 1.1, 2),
        mid = f3(ca * ce * 2.6 + sd, se * 2.6, sa * ce * 2.6, 2);
      const pit = ss(0.6, 0.82, n3(ca * ce * 4 + sd, se * 4, sa * ce * 4));
      const r = 1 + 0.32 * big + 0.16 * mid - 0.14 * pit,
        lx = ca * ce * r * rx,
        lz = sa * ce * r * rz;
      const y = j === 0 ? -0.12 : h * 0.3 + se * r * h * 0.72;
      R.push([
        cx + lx * cs - lz * sn,
        cy + y,
        cz + lx * sn + lz * cs,
        clamp(pit * 0.9 + Math.max(0, -mid) * 0.6 + (j === 0 ? 0.7 : 0), 0, 1),
        1 + mid * 0.2 - pit * 0.3,
        ss(0, 0.8, se),
      ]);
    }
    rows.push(R);
  }
  stack(m, rows, m.pc, o, 0.01 * amp);
}
const wallWet = (z) =>
  clamp(
    0.25 + 0.6 * Math.exp(-((z - (W.z1 - 2.8)) ** 2) / 0.8) + 0.5 * Math.exp(-((z - (W.z1 - 8.1)) ** 2) / 0.6),
    0,
    1,
  );
export const CRAGS = [];
for (let i = 0; i + 1 < W.ribs.length && W.ribs[i] > W.zt + 0.1; i++) {
  const kinds = [
    [0.55, 0.4, 0.7, 0],
    [0.4, 0.62, 0.85, 1],
    [0.62, 0.5, 0.8, 0],
    [0.42, 0.55, 0.8, 1],
  ][i % 4];
  const z = W.ribs[i] - kinds[0] * W.bay;
  CRAGS.push({ z, h: kinds[1], d: kinds[2], tufa: !!kinds[3], len: 1.0 + 0.15 * (i % 3) });
}
export function buildRockery(C) {
  const m = C.rock,
    rng = makeRng(9081),
    x0 = W.x0,
    G = (x, z) => groundH(Math.max(x, x0 + 0.05), z);
  for (const c of CRAGS) {
    const wet = wallWet(c.z),
      dipz = (rng() - 0.5) * 0.12,
      base = G(x0 + 0.4, c.z) - 0.06;
    if (!c.tufa) {
      for (const [fx, dz, a, b, hh, r] of [
        [0.15, 0.1, 0.9, 0.6, 0.6, 0.35],
        [0.2, 0.95, 0.7, 0.42, 0.34, -0.5],
        [0.25, -0.8, 0.65, 0.4, 0.3, 0.7],
        [0.95, 0.5, 0.45, 0.36, 0.2, 1.1],
        [0.85, -0.3, 0.4, 0.3, 0.16, -0.6],
      ]) {
        const x = x0 + c.d * fx,
          z = c.z + dz * c.len;
        strata(m, rng, x, G(x + 0.2, z) - 0.1, z, c.d * a, c.h * hh + 0.08, c.len * b, {
          wet,
          dip: 0.3 + rng() * 0.15,
          dipz: dipz + (rng() - 0.5) * 0.3,
          rot: r,
          moss: 0.55,
          hidden: x0 - 0.16,
        });
      }
    } else {
      tufa(m, rng, x0 + 0.15, base, c.z, c.d * 0.62, c.h, 0.62, { wet, hidden: x0 - 0.16, res: 0.065 });
      tufa(m, rng, x0 + 0.15, base - 0.05, c.z + 0.62, 0.4, c.h * 0.62, 0.45, { wet, hidden: x0 });
      tufa(m, rng, x0 + 0.12, base - 0.05, c.z - 0.6, 0.36, c.h * 0.5, 0.42, { wet, hidden: x0 });
      const fx = x0 + c.d * 0.85;
      if (bayD(fx + 0.3, c.z) < 0.4 || bayD(fx + 0.3, c.z + 0.5) < 0.4 || bayD(fx + 0.3, c.z - 0.5) < 0.4) continue;
      tufa(m, rng, fx, G(fx, c.z - 0.2) - 0.1, c.z - 0.2, 0.28, 0.32, 0.36, { wet: wet * 0.8, moss: 0.75 });
      strata(m, rng, fx - 0.05, G(fx, c.z + 0.45) - 0.08, c.z + 0.45, 0.26, 0.2, 0.34, {
        wet,
        dip: 0.25,
        rot: 0.3,
        moss: 0.75,
      });
      tufa(m, rng, fx + 0.22, G(fx + 0.22, c.z - 0.55) - 0.08, c.z - 0.55, 0.15, 0.17, 0.18, {
        res: 0.06,
        wet: 0.3,
        moss: 0.8,
      });
    }
  }
  CRAGS.forEach((c, i) => {
    const nxt = CRAGS[i + 1] ? CRAGS[i + 1].z + 0.95 : W.zt + 0.45;
    let z = c.z - 1.0;
    while (z - 0.5 > nxt) {
      const L2 = Math.min(z - nxt, 0.6 + rng() * 0.4),
        zc = z - L2 / 2;
      z -= L2 * 0.95;
      const x = x0 + 0.38 + 0.08 * Math.sin(zc * 1.3);
      if (rng() < 0.15) continue;
      strata(m, rng, x, G(x, zc) - 0.08, zc, 0.26, 0.16 + rng() * 0.06, L2 * 0.48, {
        dip: 0.3,
        rot: (rng() - 0.5) * 0.8,
        wet: wallWet(zc),
        moss: 0.75,
      });
    }
  });
  {
    let z = W.z1 - 0.3;
    while (z - 0.3 > CRAGS[0].z + 0.95) {
      const L2 = 0.4,
        x = x0 + 0.35;
      strata(m, rng, x, G(x, z) - 0.08, z - 0.1, 0.22, 0.2, 0.2, { dip: 0.2, moss: 0.75 });
      z -= L2;
    }
  }
  for (const B of BEDS)
    if (B.west)
      for (const [fz, fx, s] of [
        [0.2, 0.2, 1],
        [0.7, 0.25, 0.9],
        [0.45, 0.55, 0.6],
      ]) {
        const z = mix(W.zt, B.b[1], fz),
          x = mix(x0, B.b[2] - 0.12, fx);
        tufa(m, rng, x, bedH(B, x, z) - 0.14 * s, z, 0.32 * s, 0.5 * s, 0.4 * s, {
          rot: rng() * 3,
          wet: 0.2,
          moss: 0.45,
          hidden: x0,
        });
      }
}
