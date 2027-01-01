import { sat, clamp, mix, ss, rng, hash, camBasis, unproject } from './util.js';
import { ledgePlan, ledgeGround } from './ledge.js';
import { EXTRAS } from './extras.js';

const V2 = [
  {
    cols: [
      [0.115, 0.81, 0.826],
      [0.14, 0.8, 0.832],
      [0.155, 0.794, 0.832],
      [0.175, 0.784, 0.834],
      [0.205, 0.781, 0.836],
      [0.24, 0.772, 0.836],
      [0.275, 0.763, 0.83],
      [0.305, 0.753, 0.822],
      [0.335, 0.746, 0.814],
      [0.365, 0.74, 0.808],
      [0.395, 0.734, 0.806],
      [0.42, 0.729, 0.806],
      [0.445, 0.726, 0.804],
      [0.465, 0.727, 0.79],
      [0.485, 0.735, 0.775],
      [0.5, 0.748, 0.765],
    ],
    h: 0.6,
    run: 1.6,
    seg: 5.0,
    maxD: 8,
    tone: 0.12,
    lich: 0.6,
    seed: 3,
    crisp: 1,
    clefts: [
      [0.196, 0.5, 0.25],
      [0.27, 0.35, 0.12],
      [0.335, 0.4, 0.15],
      [0.414, 0.4, 0.3],
      [0.432, 0.55, 0.45],
      [0.462, 0.6, 0.4],
    ],
  },
  {
    cols: [
      [0.2, 0.744, 0.75],
      [0.225, 0.736, 0.748],
      [0.25, 0.726, 0.742],
      [0.275, 0.718, 0.734],
      [0.3, 0.711, 0.728],
      [0.33, 0.707, 0.724],
      [0.36, 0.706, 0.72],
      [0.385, 0.71, 0.716],
    ],
    h: 0.23,
    run: 1.8,
    seg: 3,
    maxD: 5,
    tone: 0.14,
    lich: 0.4,
    seed: 5,
    fill: 0.8,
  },
  {
    cols: [
      [0.295, 0.676, 0.684],
      [0.315, 0.668, 0.694],
      [0.34, 0.662, 0.698],
      [0.365, 0.658, 0.7],
      [0.39, 0.662, 0.7],
      [0.415, 0.668, 0.698],
      [0.44, 0.678, 0.694],
    ],
    h: 0.4,
    run: 3.6,
    seg: 3.5,
    maxD: 9,
    tone: 0.14,
    lich: 0.45,
    seed: 8,
    fill: 0.85,
  },
  {
    cols: [
      [0.535, 0.712, 0.722],
      [0.55, 0.706, 0.742],
      [0.57, 0.705, 0.748],
      [0.59, 0.706, 0.744],
      [0.61, 0.708, 0.736],
      [0.63, 0.708, 0.724],
      [0.645, 0.71, 0.716],
    ],
    h: 0.3,
    run: 2.52,
    seg: 3,
    maxD: 7,
    tone: 0.14,
    lich: 0.45,
    seed: 11,
    fill: 0.85,
  },
  {
    cols: [
      [0.61, 0.664, 0.67],
      [0.635, 0.66, 0.672],
      [0.66, 0.66, 0.67],
    ],
    h: 0.17,
    run: 2.16,
    seg: 3,
    maxD: 4,
    tone: 0.12,
    lich: 0.4,
    seed: 12,
  },
  {
    cols: [
      [0.672, 0.66, 0.668],
      [0.69, 0.654, 0.676],
      [0.715, 0.652, 0.68],
      [0.74, 0.656, 0.686],
      [0.76, 0.66, 0.688],
      [0.778, 0.668, 0.68],
    ],
    h: 0.4,
    run: 3.6,
    seg: 3.5,
    maxD: 8,
    tone: 0.16,
    lich: 0.4,
    seed: 14,
    fill: 0.9,
  },
  {
    cols: [
      [0.745, 0.712, 0.72],
      [0.76, 0.706, 0.73],
      [0.775, 0.71, 0.734],
      [0.795, 0.722, 0.734],
    ],
    h: 0.25,
    run: 2.16,
    seg: 2.5,
    maxD: 5,
    tone: 0.12,
    lich: 0.4,
    seed: 17,
  },
  {
    cols: [
      [0.8, 0.656, 0.664],
      [0.82, 0.65, 0.668],
      [0.84, 0.648, 0.676],
      [0.86, 0.652, 0.68],
      [0.875, 0.664, 0.676],
    ],
    h: 0.35,
    run: 3.24,
    seg: 3,
    maxD: 7,
    tone: 0.14,
    lich: 0.4,
    seed: 19,
  },
];

function ray(B, u, v) {
  const a = (u * 2 - 1) * B.t * B.aspect,
    b = (1 - v * 2) * B.t;
  const d = [0, 1, 2].map((k) => B.f[k] + B.r[k] * a + B.u[k] * b),
    l = Math.hypot(...d);
  return d.map((q) => q / l);
}

function outcrop(L, B, O, nz) {
  const R = rng(O.seed * 7919),
    rr = (a, b) => a + (b - a) * R();
  const fx = B.f[0] / Math.hypot(B.f[0], B.f[2]),
    fz = B.f[2] / Math.hypot(B.f[0], B.f[2]);
  const uOf = (x, z) => {
    const dx = x - B.P[0],
      dz = z - B.P[2],
      d = dx * fx + dz * fz,
      s = -dx * fz + dz * fx;
    return 0.5 + (0.5 * s) / (d * B.t * B.aspect);
  };
  const cols = [];
  for (const [u, vt, vb] of O.cols) {
    const p = unproject(B, u, vb, L.height, 400);
    if (!p) return null;
    const d0 = Math.hypot(p[0] - B.P[0], p[2] - B.P[2]);
    const r = ray(B, u, vt),
      hl = Math.hypot(r[0], r[2]);
    const band = (vb - vt) * 2 * B.t * d0;
    const h = Math.min(O.h, band * (O.crisp ? 0.5 : 0.35));
    let d1 = d0 + O.maxD;
    for (let d = d0 + O.run; d < d0 + O.maxD; d += 0.2) {
      const s = d / hl,
        x = B.P[0] + r[0] * s,
        z = B.P[2] + r[2] * s,
        y = B.P[1] + r[1] * s;
      if (y <= L.height(x, z) + h) {
        d1 = d;
        break;
      }
    }
    cols.push({ u, d0, D: clamp(d1 - d0, O.run + 0.8, O.maxD), h, y0: p[1] });
  }
  let sm = cols;
  for (let it = 0; it < 3; it++)
    sm = sm.map((c, i) => {
      const a = sm[Math.max(0, i - 1)],
        b = sm[Math.min(sm.length - 1, i + 1)];
      return { ...c, d0: (a.d0 + 2 * c.d0 + b.d0) / 4, y0: (a.y0 + 2 * c.y0 + b.y0) / 4, D: (a.D + 2 * c.D + b.D) / 4 };
    });
  const u0 = sm[0].u,
    u1 = sm[sm.length - 1].u,
    dm = sm.reduce((s, c) => s + c.d0, 0) / sm.length;
  const mPerU = dm * 2 * B.t * B.aspect,
    len = (u1 - u0) * mPerU;
  const at = (u) => {
    let i = 0;
    while (i < sm.length - 2 && sm[i + 1].u < u) i++;
    const a = sm[i],
      b = sm[i + 1],
      t = sat((u - a.u) / (b.u - a.u));
    return { d0: mix(a.d0, b.d0, t), D: mix(a.D, b.D, t), h: mix(a.h, b.h, t), y0: mix(a.y0, b.y0, t) };
  };
  const cuts = (O.clefts || []).map((c) => ({ s: (c[0] - u0) * mPerU, w: c[1], d: c[2] }));
  const bounds = [0, ...cuts.map((c) => c.s), len].sort((a, b) => a - b),
    edges = [bounds[0]];
  for (let i = 0; i < bounds.length - 1; i++) {
    let s = bounds[i];
    const e = bounds[i + 1];
    while (e - s > O.seg * 1.6) {
      s += O.seg * (0.5 + R());
      if (e - s < O.seg * 0.5) break;
      edges.push(s);
      if (R() < 0.4) cuts.push({ s, w: 0.2, d: rr(0.04, 0.1) });
    }
    edges.push(e);
  }
  const cr = O.crisp || 0,
    segs = [];
  for (let i = 0; i < edges.length - 1; i++)
    segs.push({
      a: edges[i],
      b: edges[i + 1],
      off: rr(-0.5, 0.5) * O.h,
      hk: rr(0.9, 1.1),
      run: O.run * rr(0.75, 1.4),
      tilt: rr(-0.05, 0.05),
      back: rr(-0.03, 0.03),
      tone: rr(-0.06, 0.06),
      skew: rr(-0.3, 0.3),
      step: R() < cr * 0.45 ? rr(0.45, 0.7) : 0,
      tread: rr(0.6, 1.3),
    });
  let bx0 = 1e9,
    bz0 = 1e9,
    bx1 = -1e9,
    bz1 = -1e9;
  for (const c of sm)
    for (const d of [c.d0 - 4, c.d0 + c.D + 8]) {
      const r = ray(B, c.u, 0.5),
        hl = Math.hypot(r[0], r[2]);
      const x = B.P[0] + (r[0] / hl) * d,
        z = B.P[2] + (r[2] / hl) * d;
      bx0 = Math.min(bx0, x - 3);
      bx1 = Math.max(bx1, x + 3);
      bz0 = Math.min(bz0, z - 3);
      bz1 = Math.max(bz1, z + 3);
    }
  const ph = O.seed * 13.7,
    fill = O.fill ?? 1,
    taper = Math.min(cr ? 2.2 : 4, len * 0.3);
  const res = { y: 0, w: 0, rock: -1, tone: 0, lich: 0, joint: 0, face: 0 };
  function evalAt(x, z, base) {
    if (x < bx0 || x > bx1 || z < bz0 || z > bz1) return null;
    const u = uOf(x, z),
      s = (u - u0) * mPerU;
    if (s < -2 || s > len + 2) return null;
    const c = at(u),
      d = Math.hypot(x - B.P[0], z - B.P[2]);
    let q = d - c.d0;
    if (q < -4 || q > c.D + 8) return null;
    const n1 = nz.n2(x / 2.2 + ph, z / 2.2),
      n2 = nz.n2(x / 0.7 + ph, z / 0.7 + 9),
      n3 = nz.n2(x / 5 - ph, z / 5);
    const sj = s + q * 0.18 + n1 * 0.15;
    let si = 0;
    for (let i = 0; i < segs.length; i++) if (sj >= segs[i].a) si = i;
    const S = segs[si];
    const nb = sj - S.a < S.b - sj ? segs[si - 1] : segs[si + 1],
      eb = Math.min(sj - S.a, S.b - sj);
    const bw = nb ? 0.5 * (1 - ss(0, cr ? 0.45 : 0.8, eb)) : 0,
      P = (k) => (nb ? mix(S[k], nb[k], bw) : S[k]);
    const mid = (S.a + S.b) / 2,
      run = P('run');
    const env = ss(-1.0, taper, s) * ss(len + 1.0, len - taper, s);
    const envR = ss(-0.5, taper * 0.4, s + n1 * 0.6) * ss(len + 0.5, len - taper * 0.4, s + n1 * 0.6);
    q -= P('off') + (sj - mid) * S.skew * (1 - bw * 2) + n1 * (cr ? 0.15 : 0.3);
    const h = c.h * P('hk') * env + (sj - mid) * S.tilt * env * (1 - bw * 2);
    let f = sat(q / run);
    let prof = cr
      ? f < 0.75
        ? (f / 0.75) * 0.88
        : 0.88 + 0.12 * (1 - (1 - (f - 0.75) / 0.25) ** 2)
      : 1 - (1 - f) * (1 - f);
    let runT = run;
    if (S.step && cr) {
      const r1 = run * 0.7,
        a1 = sat(q / r1),
        a2 = sat((q - r1 - S.tread) / (run * 0.7));
      prof = S.step * a1 + (1 - S.step) * a2;
      runT = r1 + S.tread + run * 0.7;
    }
    const top = base + h - Math.max(0, q - runT) * P('back') + n3 * 0.1 + n1 * 0.02;
    const back = 1 - ss(c.D, c.D + 6, q);
    let y = mix(base - 0.08 * env, top, prof);
    let w = (q < 0 ? ss(-3.5, -0.3, q) : 1) * back * ss(0, 0.6, env);
    let joint = 0,
      cut = 0;
    for (const k of cuts) {
      const e = Math.abs(sj - k.s);
      const cw = k.w * 0.5 * (0.7 + 0.5 * n2);
      if (e < cw + 0.6) {
        const depth = k.d * (1 - ss(runT * 0.8, runT + 1.5, q)) * ss(-0.5, 0.3, q);
        cut = Math.max(cut, depth * (1 - ss(cw * 0.4, cw + 0.25, e)));
        joint = Math.max(joint, (1 - ss(cw * 0.6, cw + 0.25, e)) * sat(k.d * 2.5) * (1 - ss(runT, runT + 2.5, q)));
      }
    }
    if (S.step && cr) joint = Math.max(joint, 0.5 * (1 - ss(0, 0.3, Math.abs(q - run * 0.7 - S.tread))));
    y -= cut * env * Math.min(1, prof * 1.5);
    res.y = Math.max(y, base - 0.4);
    res.w = w;
    const n4 = nz.n2(s / 1.6 + ph, q / 0.9 + 40),
      n5 = nz.n2(s / 4 + ph, q / 2.5 - 20);
    const edge = Math.min(q + 0.15 + n1 * 0.5 + n4 * 0.4, c.D - q + 0.3 + n5 * 1.6 + n4 * 0.7);
    let rk = clamp(edge * 0.25, -0.4, 0.4) * 1 + n2 * 0.05 - (1 - envR) * 0.5;
    if (fill < 1) rk -= (1 - fill) * 1.6 * sat(0.5 + n3 * 2 + n1) * ss(0.3, 2.0, q);
    rk -= joint * 0.45 * ss(runT + 1.5, runT + 3.5, q) * sat(n1 + 0.6);
    if (cr) rk -= 0.5 * ss(0.35, 0.6, n5 + n4 * 0.5) * ss(runT * 0.8, runT + 1.5, q);
    res.rock = rk;
    res.tone = O.tone + S.tone + (prof > 0.9 ? 0.05 : -0.03);
    res.lich = O.lich;
    res.joint = joint * env;
    res.face = 1 - prof;
    return res;
  }
  return { evalAt, bb: [bx0, bz0, bx1, bz1] };
}

export function buildAuthored(L, ctl, nz, grain) {
  const zones = [],
    crops = [],
    features = [],
    fractures = [],
    clear = [];
  const V = L.views || {};
  const known = V.v2 && V.v2.name === 'meadow' && V.v3 && V.v3.name === 'shore';
  if (!known) return { zones, crops, features, fractures: [], apply: null };
  const B2 = camBasis(V.v2);
  const gone = new Set(EXTRAS.flatMap((m) => m.replaces || []));
  const plan = gone.has('ledge') ? null : ledgePlan(L);
  V2.forEach((O, i) => {
    if (gone.has(i === 0 ? 'ledge' : 'outcrops')) return;
    const c = i === 0 && plan ? ledgeGround(plan, nz) : outcrop(L, B2, O, nz);
    if (c) crops.push(c);
  });
  const disc = (cx, cz, r0, r1) => (x, z) => 1 - ss(r0, r1, Math.hypot(x - cx, z - cz));
  const ridgePts = [];
  for (let u = 0.42; u <= 1.05; u += 0.04) {
    const p = unproject(B2, u, 0.555, L.height, 500);
    if (p) ridgePts.push(p);
  }
  if (ridgePts.length > 3 && !gone.has('ridge')) {
    const near = (x, z) => {
      let m = 1e9;
      for (const p of ridgePts) {
        const d = (x - p[0]) ** 2 + (z - p[2]) ** 2;
        if (d < m) m = d;
      }
      return Math.sqrt(m);
    };
    zones.push({
      w: (x, z, h) => (h < 5 ? 0 : (1 - ss(14, 30, near(x, z))) * ss(5.5, 7.5, h)),
      rough: 1,
      rock: 0.25,
      kind: 3,
      tone: -0.08,
      amp: 1,
    });
  }
  const B3 = camBasis(V.v3);
  const shoreAt = (u, back) => {
    const r = ray(B3, u, 0.5),
      hl = Math.hypot(r[0], r[2]),
      dx = r[0] / hl,
      dz = r[2] / hl;
    let d = 100;
    while (d < 500 && L.height(B3.P[0] + dx * d, B3.P[2] + dz * d) < 0.25) d += 0.5;
    return [B3.P[0] + dx * (d + back), B3.P[2] + dz * (d + back)];
  };
  const sp = [];
  for (let u = 0.3; u <= 1.0; u += 0.05) sp.push(shoreAt(u, 12));
  const nearS = (x, z) => {
    let m = 1e9;
    for (const p of sp) {
      const d = (x - p[0]) ** 2 + (z - p[1]) ** 2;
      if (d < m) m = d;
    }
    return Math.sqrt(m);
  };
  zones.push({
    w: (x, z, h) => (1 - ss(14, 28, nearS(x, z))) * (1 - ss(2.5, 4, h)),
    rough: 0.5,
    kind: 2,
    rock: 0.05,
    tone: -0.08,
  });
  const cl = (u0, b0, u1, b1, o) =>
    !gone.has('shoreFeatures') &&
    features.push({ pts: [shoreAt(u0, b0), shoreAt((u0 + u1) / 2 + 0.006, (b0 + b1) / 2), shoreAt(u1, b1)], ...o });
  cl(0.7, 0, 0.735, 9, { w: 1.1, d: 0.7, veg: 0.2 });
  cl(0.585, 1, 0.61, 8, { w: 0.8, d: 0.5, veg: 0.2 });
  cl(0.86, 0, 0.875, 10, { w: 0.9, d: 0.6, veg: 0.3 });
  cl(0.47, 2, 0.5, 10, { w: 0.8, d: 0.5, veg: 0.3 });
  cl(0.62, 7, 0.8, 11, { h: 0.45, reach: 9, rise: 0.8, flat: 0.5, side: -1, cut: 0.2 });
  cl(0.8, 5, 0.98, 9, { h: 0.4, reach: 9, rise: 0.8, flat: 0.5, side: -1, cut: 0.2 });
  const lh = (L.buildings || []).find((b) => b.kind === 'lighthouse');
  let skerry = null;
  if (lh) {
    zones.push({ w: disc(lh.x, lh.z, 14, 22), washed: 1, calm: 0.6 });
    if (V.v1) {
      const B1 = camBasis(V.v1),
        l = Math.hypot(B1.f[0], B1.f[2]),
        ax = -B1.f[2] / l,
        az = B1.f[0] / l,
        fx = B1.f[0] / l,
        fz = B1.f[2] / l;
      const K = [
        [-2.4, -0.5, 1.5, 1.6, 0.6],
        [-1.2, -1.8, 1.8, 1.3, 0.5],
        [1.5, -1.5, 1.8, 1.4, 0.4],
        [3.0, 0.3, 1.4, 1.5, 0.4],
        [4.7, 0.8, 1.0, 1.2, 0.55],
        [6.0, 0.4, 0.9, 1.0, 0.35],
        [0.5, 1.8, 2.4, 1.6, 0.4],
      ];
      skerry = (x, z, base) => {
        const dx = x - lh.x,
          dz = z - lh.z;
        if (Math.abs(dx) > 12 || Math.abs(dz) > 12) return base;
        const a = dx * ax + dz * az,
          b = dx * fx + dz * fz,
          n = nz.n2(x / 1.3, z / 1.3) * 0.25 + nz.n2(x / 0.5, z / 0.5) * 0.08;
        let y = base;
        for (const [ka, kb, ra, rb, kh] of K) {
          const e = Math.hypot((a - ka) / ra, (b - kb) / rb) + n;
          if (e < 1.6) y = Math.max(y, kh * (1 - ss(0.3, 1.0, e)) - Math.max(0, e - 0.9) * 2.5 + n * 0.3);
        }
        return Math.min(y, base + 1.5);
      };
    }
  }
  let bb = [1e9, 1e9, -1e9, -1e9];
  for (const c of crops) {
    bb[0] = Math.min(bb[0], c.bb[0]);
    bb[1] = Math.min(bb[1], c.bb[1]);
    bb[2] = Math.max(bb[2], c.bb[2]);
    bb[3] = Math.max(bb[3], c.bb[3]);
  }
  function apply(x, z, base, off, o) {
    if (skerry && Math.abs(x - lh.x) < 15 && Math.abs(z - lh.z) < 15) {
      const r = Math.hypot(x - lh.x, z - lh.z);
      if (r < 14) {
        const y = Math.min(base + off, -0.12 + 0.6 * (1 - ss(1.4, 3.2, r)));
        if (y < base + off) {
          o.free = 1;
          return y - base;
        }
      }
    }
    if (x < bb[0] || x > bb[2] || z < bb[1] || z > bb[3]) return off;
    for (const c of crops) {
      const r = c.evalAt(x, z, base);
      if (!r) continue;
      if (r.w > 0) off = mix(off, Math.max(r.y - base, off * 0.3 - 0.3), r.w);
      if (r.rock > -0.3) {
        const k = ss(-0.3, 0.0, r.rock);
        o.rock = Math.max(o.rock, r.rock);
        o.tone = mix(o.tone, sat(0.5 + (o.tone - 0.5) * 0.4 + r.tone), k);
        o.joint = Math.max(o.joint * (1 - k * 0.5), r.joint);
        o.moss *= 1 - k * 0.8;
        o.rust *= 1 - k * 0.6;
        o.soil *= 1 - k;
        o.cav = mix(o.cav, 0.5 - r.joint * 0.4, k);
      }
    }
    return off;
  }
  const br = (L.buildings || []).find((b) => b.id === 'boathouse-red');
  if (br && !gone.has('shoreFractures')) {
    const at = (pts) => pts.map(([x, z]) => [br.x + x + 31.52, br.z + z + 66.8]);
    const fr = (pts, o) => fractures.push({ pts: at(pts), ...o });
    clear.push([br.x - 22, br.z + 4, 14], [br.x + 8, br.z + 8, 9], [br.x - 4, br.z - 28, 8]);
    fr(
      [
        [-60.5, -57.5],
        [-57.6, -59.6],
        [-56.2, -61.0],
        [-55.9, -61.6],
        [-54.6, -63.6],
        [-53.4, -66.5],
        [-52.6, -69.5],
      ],
      { step: 0.34, side: 1, reach: 9, hold: 3, front: 5, lo: 0.45, tp: 2.5, w: 0.02 },
    );
    fr(
      [
        [-53.5, -54.5],
        [-51.2, -57.2],
        [-50.4, -58.8],
        [-49.6, -59.2],
        [-48.2, -61.8],
        [-47.6, -64.5],
      ],
      { step: 0.3, side: 1, reach: 6, hold: 1.5, front: 4, lo: 0.5, tp: 2, w: 0.018 },
    );
    fr(
      [
        [-55.9, -61.6],
        [-57.3, -63.4],
        [-58.6, -64.6],
        [-61.5, -68.5],
      ],
      { w: 0.016, t0: 0, t1: 2.5 },
    );
    fr(
      [
        [-54.6, -63.6],
        [-52.8, -62.6],
        [-51.6, -62.4],
        [-49.5, -61.0],
      ],
      { w: 0.012, t0: 0, t1: 1.5 },
    );
    fr(
      [
        [-58.2, -59.2],
        [-60.5, -61.0],
        [-62, -61.6],
      ],
      { w: 0.01, t0: 0.5, t1: 1.5 },
    );
    fr(
      [
        [-57.5, -70.5],
        [-56.6, -67.8],
        [-56.9, -66.2],
      ],
      { w: 0.014, t0: 0, t1: 1.5 },
    );
    fr(
      [
        [-27.5, -63.5],
        [-25.6, -60.5],
        [-25.2, -59.6],
        [-23.8, -57.0],
        [-23.0, -53.0],
        [-23.4, -49],
      ],
      { step: 0.45, side: 1, reach: 8, hold: 2, front: 3.5, lo: 0.35, tp: 2.5, w: 0.025 },
    );
    fr(
      [
        [-23.8, -57.0],
        [-26.5, -56.2],
        [-28.5, -56.4],
      ],
      { w: 0.025, t0: 0, t1: 0.5 },
    );
    fr(
      [
        [-38.5, -99],
        [-37.2, -95.5],
        [-36.6, -94.8],
        [-36.0, -91.5],
        [-36.4, -89],
      ],
      { step: 0.4, side: 1, reach: 7, hold: 2, front: 3, lo: 0.35, tp: 2, w: 0.025 },
    );
    fr(
      [
        [-36.6, -94.8],
        [-33.5, -96.5],
        [-30, -97.5],
      ],
      { w: 0.025, t0: 0, t1: 2 },
    );
    fr(
      [
        [-40.5, -80.5],
        [-37.5, -79.2],
        [-35.5, -79.0],
      ],
      { w: 0.022, t0: 0, t1: 1.5 },
    );
  }
  const touches = (z) => (skerry && Math.abs(z - lh.z) < 15) || !(z < bb[1] || z > bb[3]);
  const reach = [...(skerry ? [[lh.x - 15, lh.z - 15, lh.x + 15, lh.z + 15]] : []), ...(crops.length ? [bb] : [])];
  return { zones, crops, features, apply, touches, reach, fractures, clear };
}
