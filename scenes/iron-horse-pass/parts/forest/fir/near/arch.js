import { mulberry, SF } from '../../trees/grow.js';
const TAU = 6.283185307;
const mix = (a, b, t) => a + (b - a) * t;
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const cl = (x) => (x < -1 ? -1 : x > 1 ? 1 : x);
const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const rng = (s) => {
  const R = mulberry(s);
  return [R, (a, b) => a + (b - a) * R(), () => (R() + R() + R() - 1.5) * 1.4];
};
export const ARCH = { densC: 0.9, gap: 1, wide: 1, lop: 0.2, heroN: 3.2, heroD: 0.8 };
export const builds = (spec) =>
  (spec.species === 'larch' ? spec.hero != null : spec.species === 'fir' || spec.species === 'spruce') &&
  spec.form !== 'charred' &&
  spec.H > 3;
const KIND = [
  [0.95, 0.7, 0.0, 1.1],
  [1.02, -1.1, 0.08, 1.0],
  [1.0, -0.8, -0.04, 1.0],
  [0.98, -1.1, 0.08, 1.2],
  [0.95, 1.0, 0.02, 0.8],
  [0.95, 0.8, -0.02, 1.1],
];
export function layConifer(K) {
  const { o, center, h0, h1, span, sub, env, shelf, limb, uS, old, deadTop, sh1 } = K,
    A = ARCH;
  const [R, rr, gs] = rng(o.seed * 613 + 40 + (sub ? 7 : 0));
  const [kw, kl, kd, kg] = KIND[((o.frame || 1) - 1) % KIND.length];
  const spr = o.species === 'spruce',
    fz = o.front || 1;
  const hold = rr(-0.06, 0.06) - kd - 0.1,
    own = A.wide * kw,
    lop = A.lop * kl;
  const E = (u) => env(u) * own * (1 - 0.25 * ss(0.4, 0.95, u));
  const fr = 0.5 * (spr ? 1.15 : 0.9),
    topU = 0.87;
  const stub = (y, a, u, e) => limb(center(y), a, Math.max(0.4, e * rr(0.4, 0.85)), rr(-0.35, 0.05), u, { dead: true });
  const ang = (u) => mix(spr ? -0.3 : -0.2, 0.5, Math.pow(u, 1.2)) + hold * (1 - u);
  const frontA = (fz * Math.PI) / 2,
    zp = R() * 6;
  for (const sd of [1, -1]) {
    const a0 = sd > 0 ? 0 : Math.PI,
      weak = lop * sd < 0,
      fk = weak ? 1 - Math.abs(lop) * 1.3 : 1 + Math.abs(lop) * 0.3;
    const p1 = R() * 6,
      p2 = R() * 6,
      wl = rr(2.8, 4.2) * uS;
    let lost = 0,
      next = rr(0.1, 0.3) + (weak ? 0 : 0.08);
    const nl = Math.round(3.5 * kg * (weak ? 0.65 : 0.4) + R() * 0.6);
    for (let y = h0 + (weak ? rr(0.02, 0.08) * span : R() * 0.3); y < h0 + span * topU;) {
      const u = sat((y - h0) / span),
        e = E(u) * mix(fk, 1, 0.6 * ss(0.5, 1, u)) * (1 + 0.1 * sd * Math.sin(u * 9 + zp)),
        w = 1 - 0.5 * ss(0.6, 0.95, u);
      const gap = A.gap * uS * mix(1.15, 0.5, ss(0.25, 0.95, u)) * (0.6 + 1.1 * R() * R()) * mix(0.95, 1.1, old);
      const a = a0 + gs() * 0.45;
      if (u > next && lost < nl && u < 0.8) {
        lost++;
        next = u + rr(0.14, 0.3);
        if (R() < 0.7) stub(y, a, u, e);
        y += gap * 0.9;
        continue;
      }
      const q = ((y - h0) / wl) * TAU;
      let k = (0.6 * Math.sin(q + p1) + 0.4 * Math.sin(q * 2.3 + p2)) * 0.32 + gs() * 0.192;
      const odd = R();
      if (odd < 0.12) k += 0.28;
      else if (odd > 0.86) k -= 0.35;
      const L = Math.max(0.3, e * Math.max(0.45, Math.min(1.25, 1 + k * w)) * 1.05);
      const e0 = ang(u) + gs() * 0.32 * w,
        tn = gs() * 0.5,
        ff = fr * rr(0.6, 1.4);
      shelf(center(y), a, L, e0, u, tn, 1.1, ff, L > 0.8 * uS ? 1 : 0, false);
      const nc = Math.floor(1.6 * (0.6 + L * 0.5) + R());
      for (let c = 0; c < nc; c++) {
        const s2 = c & 1 ? -1 : 1,
          dy = rr(-0.12, 0.25) * gap;
        shelf(
          center(Math.max(0.2, y + dy)),
          a + s2 * rr(0.45, 0.95),
          L * rr(0.6, 0.9),
          e0 + gs() * 0.1,
          u,
          tn + gs() * 0.15,
          1.0,
          ff * 0.9,
          0,
          false,
        );
      }
      if (R() < 0.75)
        shelf(
          center(y + gap * rr(0.2, 0.7)),
          frontA + Math.PI + sd * fz * rr(0.1, 0.8),
          Math.max(0.25, e * rr(0.45, 0.8)),
          ang(u) + gs() * 0.2,
          u,
          tn - 0.3,
          0.95,
          fr,
          0,
          true,
        );
      const hi = ss(0.4, 0.85, u);
      if (R() < 0.4 + 0.5 * hi)
        shelf(
          center(y + gap * rr(0.1, 0.6)),
          frontA - sd * fz * rr(0.15, 0.8),
          Math.max(0.25, e * rr(0.5, 0.85)),
          ang(u) + gs() * 0.2,
          u,
          tn,
          1.0,
          fr,
          0,
          false,
        );
      const nb = Math.floor((0.35 + 1.5 * hi) * rr(0.5, 1.5) + R());
      for (let i = 0; i < nb; i++) {
        const y2 = y + gap * rr(0.3, 0.8),
          u2 = sat((y2 - h0) / span);
        shelf(
          center(y2),
          a0 + gs() * 0.8,
          Math.max(0.25, E(u2) * fk * (rr(0.3, 0.55) + 0.25 * hi)),
          0.4 * u2 + gs() * 0.2,
          u2,
          tn - 0.3,
          0.9,
          fr * 0.8,
          0,
          true,
        );
      }
      y += gap;
    }
  }
  let a = R() * TAU;
  for (let y = h0 + span * topU - 0.1; y < h1; y += 0.15 * uS * rr(0.7, 1.3)) {
    a += 2.4 + gs() * 0.5;
    const u = sat((y - h0) / span);
    shelf(
      center(y),
      a,
      Math.max(0.14 + 0.5 * (1 - u) * uS, E(u) * rr(0.6, 1.35)),
      mix(0.45, 0.85, (u - topU) / (1 - topU)),
      u,
      0.3,
      1,
      0.15,
      0,
      true,
    );
  }
  if (deadTop === 0 || sub) {
    const tp = center(h1 - 0.3);
    sh1(tp[0], tp[1], tp[2], 0.02, 0.8 * uS, 0.01, 0.06 * uS + 0.01, 0, 0.3, 0, 0.8, 0, 0);
  }
}
export function dressHero(g, spec, fol0, wd0) {
  let R, rr, gs;
  const K = ARCH;
  const h0 = g.crownBase,
    span = g.crownTop - h0,
    uS = Math.max(0.6, Math.min(1.4, g.H / 15));
  while (g.out.n + fol0.length * K.heroN * 2.5 + 500 > g.out.cap) g.out.alloc(g.out.cap * 2);
  const f = g.out.f,
    nm = g.out.nrm,
    M = new Map();
  let tot = 0;
  for (const i of fol0) {
    const o = i * SF,
      li = f[o + 9],
      L = g.limbs[li];
    let m = M.get(li);
    if (!m) M.set(li, (m = { li, n: 0, r: 0, y: 0, ry: 0, rr: 0, hi: 0.3 }));
    const r = Math.hypot(f[o] + f[o + 3] / 2 - L.x, f[o + 2] + f[o + 5] / 2 - L.z),
      y = f[o + 1] + f[o + 4] / 2 - L.y;
    m.n++;
    m.r += r;
    m.y += y;
    m.ry += r * y;
    m.rr += r * r;
    m.hi = Math.max(m.hi, r);
    tot += f[o + 13];
  }
  for (const m of M.values()) {
    [R, rr, gs] = rng(spec.seed * 331 + m.li * 7919);
    const L = g.limbs[m.li],
      u = (m.u = sat((L.y - h0) / span)),
      v = m.rr / m.n - (m.r / m.n) ** 2;
    m.k = v > 1e-3 ? cl((m.ry / m.n - (m.r * m.y) / m.n / m.n) / v) : 0;
    m.r /= m.n;
    m.y /= m.n;
    const w = m.li ? 1 - 0.7 * u * u : 0;
    const want = mix(-0.25, 0.4, u) + cl(gs() * 1.3) * 0.182;
    m.tilt = Math.max(-0.2, Math.min(0.2, (want - m.k) * 0.6)) * w * 0.3;
    m.bow = rr(0.02, 0.1) * w;
    m.len = 1 + (gs() * 0.08 - 0.09 - 0.12 * ss(1.6, 2.6, m.hi)) * w;
    m.lit = gs() * 0.35;
    m.ph = gs() * 0.8;
    m.cp = R() * 6;
    m.hang = 0.22 * rr(0.5, 1.5) * (1 - 0.5 * u);
    m.gap = R() < 0.6 ? rr(0.3, 0.7) : -1;
  }
  const at = (m, x, y, z) => {
    const L = g.limbs[m.li],
      dx = (x - L.x) * m.len,
      dz = (z - L.z) * m.len,
      r = Math.hypot(dx, dz),
      q = Math.min(1.2, r / m.hi);
    return [L.x + dx, y + (m.tilt + m.bow * (1.5 - 2 * q)) * r, L.z + dz];
  };
  const va = spec.view ?? 1.57,
    rx = -Math.sin(va),
    rz = Math.cos(va),
    C = new Map(),
    cs = 1 / 0.3;
  const key = (i) => {
    const o = i * SF,
      x = (f[o] + f[o + 3] / 2) * rx + (f[o + 2] + f[o + 5] / 2) * rz;
    return Math.floor(x * cs + 64) * 256 + Math.floor((f[o + 1] + f[o + 4] / 2) * cs + 64);
  };
  let dm = 0;
  for (const i of fol0) {
    const k = key(i),
      a = f[i * SF + 13];
    for (let p = -1; p <= 1; p++)
      for (let q = -1; q <= 1; q++) {
        const k2 = k + p * 256 + q;
        C.set(k2, (C.get(k2) || 0) + a * (p | q ? 0.5 : 1));
      }
  }
  for (const i of fol0) dm += (C.get(key(i)) * f[i * SF + 13]) / tot;
  const fol = [],
    info = [];
  let sa = 0;
  const mean = tot / fol0.length;
  for (const i of fol0) {
    const o = i * SF,
      li = f[o + 9],
      m = M.get(li),
      L = g.limbs[li];
    [R, rr, gs] = rng(spec.seed * 17 + i * 104729);
    const cx = f[o] + f[o + 3] / 2,
      cy = f[o + 1] + f[o + 4] / 2,
      cz = f[o + 2] + f[o + 5] / 2;
    const r = Math.hypot(cx - L.x, cz - L.z),
      t = li ? sat(r / m.hi) : 1;
    if (li && m.hi > 1 && (Math.abs(t - m.gap) < 0.05 || (t < 0.2 * (1 - m.u) && R() < 0.5))) continue;
    const d = cy - L.y - (m.y + m.k * (r - m.r));
    const up0 = li ? d * 2.2 + (f[o + 12] - 1) * 1.5 + (t - 0.55) * 1.0 + m.lit : 0.7;
    const [x, y, z] = at(m, f[o], f[o + 1], f[o + 2]);
    const dx = f[o + 3] * m.len,
      dz = f[o + 5] * m.len,
      dy = at(m, f[o] + f[o + 3], f[o + 1] + f[o + 4], f[o + 2] + f[o + 5])[1] - y;
    const l = Math.hypot(dx, dy, dz) || 0.1,
      A = f[o + 13] * Math.pow(dm / C.get(key(i)), 0.6),
      hangs = dy < -0.5 * l;
    const az = Math.atan2(dz, dx),
      el = Math.asin(cl(dy / l)),
      ph = m.ph + (t - 0.5) * 0.5 + 0.3 * Math.sin(t * 7 + m.cp);
    const n = Math.max(1, Math.round(K.heroN * Math.min(1.8, A / mean) + R() - 0.5));
    if (li) {
      const pore = Math.sin(cx * 7 + cy * 5 + 1.3) * Math.sin(cz * 6 - cy * 8),
        top = ss(0.5, 0.85, m.u),
        px = cx * rx + cz * rz;
      const hole =
        Math.sin(px * 8 + cy * 2.1 + 0.7) * Math.sin(cy * 8.8 - px * 3.3 + 2.0) + 0.4 * Math.sin(px * 13 - cy * 9);
      if (hole > 0.45 && R() < 0.7 * ss(0.6, 1.3, C.get(key(i)) / dm) * (1 - 0.5 * top)) continue;
      const keep =
        Math.max(0.25, Math.min(1, ((dm * 0.85) / C.get(key(i))) ** 2)) *
        (1 - ((hangs ? 0.15 : 0) + 0.25 * ss(0.25, 0.55, pore)) * (1 - 0.6 * top));
      if (R() > keep) continue;
    }
    for (let k = 0; k < n; k++) {
      const lead = k === 0,
        s = lead ? 0 : rr(0.05, 0.6),
        sd = k & 1 ? 1 : -1;
      let a = az + (lead ? 0 : sd * rr(0.3, 1.1)),
        e = el + (lead ? 0 : gs() * 0.42),
        tl = Math.max(0.25 * uS, l * 0.82 * (lead ? 1 : rr(0.7, 1))),
        up = up0 + (lead ? 0.2 : gs() * 0.51);
      if (hangs) tl = Math.min(tl, 0.6 * rr(0.7, 1.2) * uS);
      else if (!lead && R() < m.hang) {
        e = -rr(0.42, 1.2);
        tl = 0.36 * rr(0.55, 1.4) * uS * (1 - 0.3 * m.u);
        up -= 0.5;
        a = az + gs() * 1.3;
      }
      const ce = Math.cos(e),
        j = g.out.n,
        q = j * SF,
        w = (A / n) * (lead ? 1.3 : 0.8);
      const sp = lead ? 0 : 0.2 * l,
        jx = gs() * sp,
        jy = gs() * sp * 0.6;
      g.out.add(
        x + dx * s + rx * jx,
        y + dy * s + jy + f[o + 7] * 4 * s * (1 - s),
        z + dz * s + rz * jx,
        Math.cos(a) * ce * tl,
        Math.sin(e) * tl,
        Math.sin(a) * ce * tl,
        0.05,
        0.05 * tl,
        0,
        li,
        f[o + 10],
        f[o + 11],
        1.001 + cl(up) * 0.3,
      );
      g.out.o(j, nm[i * 3], nm[i * 3 + 1] + cl(up) * 0.4, nm[i * 3 + 2]);
      f[q + 13] = w;
      sa += w;
      fol.push(j);
      info.push(t, cl(up), cl(ph));
    }
  }
  for (const i of wd0) {
    const o = i * SF,
      m = M.get(f[o + 9]);
    if (!m) continue;
    const A = at(m, f[o], f[o + 1], f[o + 2]),
      B = at(m, f[o] + f[o + 3], f[o + 1] + f[o + 4], f[o + 2] + f[o + 5]);
    for (let c = 0; c < 3; c++) {
      f[o + c] = A[c];
      f[o + 3 + c] = B[c] - A[c];
    }
    f[o + 6] *= 0.9;
  }
  const ka = (tot * K.heroD) / sa;
  for (const i of fol) {
    const o = i * SF;
    f[o + 13] *= ka;
    f[o + 6] = f[o + 13] / (2 * Math.hypot(f[o + 3], f[o + 4], f[o + 5])) / 0.7;
  }
  g.arch = { info: Float32Array.from(info), isL: true };
  return fol;
}
export function lightArch(g, L0, LS) {
  const d = L0.d,
    nf = L0.n,
    I = g.arch.info,
    isL = g.arch.isL,
    A = [0, 1, 2, 3].map(() => new Float32Array(nf)),
    K = ARCH;
  let rad = 0,
    tot = 0,
    m = 0,
    m2 = 0,
    mt = 0,
    my = 0,
    me = 0;
  for (let e = 0; e < nf; e++) {
    const o = e * LS,
      w = d[o + 9];
    rad += Math.hypot(d[o], d[o + 2]) * w;
    tot += w;
    m += d[o + 20] * w;
    m2 += d[o + 20] ** 2 * w;
  }
  rad /= tot || 1;
  m /= tot || 1;
  const sd = Math.sqrt(Math.max(1e-4, m2 / (tot || 1) - m * m)),
    span = g.crownTop - g.crownBase;
  for (let e = 0; e < nf; e++) {
    const o = e * LS,
      w = d[o + 9] / (tot || 1),
      r = Math.hypot(d[o], d[o + 2]),
      u = sat((d[o + 1] - g.crownBase) / span),
      z = cl(((d[o + 20] - m) / sd) * 0.5) * 2;
    const t = I ? I[e * 3] : sat(d[o + 11] / Math.max(0.3, g.limbs[d[o + 13]].len));
    A[3][e] = sat(1 - r / (rad * 1.8 * (1 - 0.75 * u * u) + 0.2));
    A[0][e] = (t - 0.6) * 2 + z * 0.25;
    A[1][e] = I ? I[e * 3 + 2] : d[o + 10];
    if (isL) {
      const q = I[e * 3 + 1];
      A[2][e] = cl(z * 0.7 + q * 0.5);
      d[o + 20] = sat(d[o + 20] + 0.06 * (0.5 + q));
      for (let i = 0; i < 8; i++) L0.tau[e * 8 + i] *= 1 - 0.1 * q;
    } else {
      A[2][e] = z * 0.6 + 0.8 * ((t - 0.6) * 1.6 - (A[3][e] - 0.4));
      me += A[2][e] * w;
    }
    my += A[0][e] * w;
    mt += A[1][e] * w;
  }
  for (let e = 0; e < nf; e++) {
    A[0][e] = cl(A[0][e] - my);
    A[1][e] = cl((A[1][e] - mt) * 1.3);
    A[2][e] = cl(A[2][e] - me);
  }
  g.arch = { isL, A };
}
export function archCodes(g, F, FAMS, LS) {
  const q5 = (v) => Math.round((cl(v) * 0.5 + 0.5) * 31);
  const pack = (A, e) => q5(A[0][e]) | (q5(A[1][e]) << 5) | (q5(A[2][e]) << 10) | (Math.round(sat(A[3][e]) * 7) << 17);
  let A = g.arch.A;
  const codes = [Uint32Array.from(A[0], (_, e) => pack(A, e))];
  FAMS.forEach((gs, k) => {
    const s = F[k].d,
      B = A.map(() => new Float32Array(gs.length));
    codes.push(
      Uint32Array.from(gs, (G, e) => {
        let w = 0;
        for (const i of G) {
          const a = s[i * LS + 9] + 1e-6;
          w += a;
          for (let c = 0; c < 4; c++) B[c][e] += A[c][i] * a;
        }
        for (let c = 0; c < 4; c++) B[c][e] = c < 3 ? cl((B[c][e] / w) * 1.25) : B[c][e] / w;
        return pack(B, e);
      }),
    );
    A = B;
  });
  g.arch = { isL: g.arch.isL };
  return codes;
}
