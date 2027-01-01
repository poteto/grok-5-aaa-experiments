//
import { rng, clamp, sat, mix, ss } from './kit.js';
import { strokes, outline, trunk, TW, TH, NSL, Y0, Y1, SUNA } from './dense.js';
export const CG = { wide: 0.6, fill: 1.04, gam: 2.1 };
const NZ = Float32Array.from({ length: 4096 }, rng(7)),
  nz = (i) => NZ[i & 4095],
  TL = 0.2,
  PI = Math.PI;
export function growConifer(sp, seed, P = CG) {
  const R = rng(seed * 977 + 131),
    r1 = () => R() * 2 - 1,
    S = strokes(1500),
    ex = [];
  const { fir, cls, open, irr } = sp,
    young = cls === 'young',
    worn = cls === 'worn',
    old = cls === 'veteran' || worn;
  const O0 = outline(sp, 1, 0.3),
    top = O0.top;
  const base = young ? O0.base * 0.6 : Math.min(0.35, Math.max(O0.base, cls === 'edge' ? 0.05 : 0.08) + sp.lift),
    len = top - base;
  const ph = R() * 6.28,
    ph2 = R() * 6.28,
    wam = 0.004 + 0.008 * R() * irr;
  const cx = (y) => O0.cx(y) + wam * Math.sin(y * 7 + ph) * y;
  const side = sp.side * sp.sd * (0.8 + 0.6 * R()),
    cut = young ? 0.03 : (0.02 + 0.05 * R()) * irr;
  const cone = (s) =>
    (0.03 + Math.pow(sat(s / (sp.sh0 - 0.06)), sp.tp - 0.03)) *
    (1 - Math.max(0, s - 0.85) * 1.8) *
    (0.3 + 0.7 * ss(0, 0.2, s));
  let pa = 0;
  for (let k = 0; k < 20; k++) pa += cone((k + 0.5) / 20) / 20;
  const R0 = (P.wide * sp.wk * O0.A) / (len * pa);
  const reach = (y, a) => {
    const s = sat((top - y) / len),
      c = Math.cos(a),
      q = c > 0 ? ph : ph2;
    return (
      R0 *
      cone(s) *
      (1 + side * c * (c * side > 0 ? 0.6 : 1.2)) *
      (1 + 0.11 * irr * Math.abs(c) * sat(s * 2 - 0.2) * (0.6 * Math.sin(s * 7 + q) + 0.4 * Math.sin(s * 15 + q * 3)))
    );
  };
  const O = { base, top, len, A: O0.A, reach, cx };
  const gaps = (sp.gaps || []).map(([y, d, e]) => [y, d > 0 ? 0 : PI, e * 0.55 * (0.5 + open)]),
    clr = [];
  for (let k = gaps.length; k < (young ? 1 : 3); k++)
    gaps.push([
      base + len * (0.1 + 0.3 * k + 0.2 * R()),
      ((k + (ph > 3)) & 1) * PI + r1() * 0.5,
      (0.013 + 0.018 * R()) * (0.5 + open),
    ]);
  for (let k = 0; k < (young ? 1 : 3); k++)
    clr.push([base + len * (0.1 + 0.2 * k + 0.12 * R()), (0.014 + 0.016 * R()) * (0.5 + open)]);
  const inGap = (y, a) => gaps.some(([gy, ga, ge]) => Math.abs(y - gy) < ge && Math.cos(a - ga) > 0.2),
    inClr = (y) => clr.some(([gy, ge]) => Math.abs(y - gy) < ge);
  let lost = 0;
  const B = [],
    nt = Math.max(8, Math.round(19 * (0.55 + 0.5 * len) * (1.12 - 0.25 * open) * sp.per)),
    clump = Math.min(1.3, sp.clump * irr);
  const limb = (sj, a, st, v, e, gr, g) => {
    sj = clamp(sj, 0.04, 1);
    const c = Math.cos(a),
      y = top - sj * len,
      Lr = reach(y, a),
      q = R(),
      kv = sat(sj * 3);
    if (c * side < -0.05 && sj > 1 - cut) return;
    let f = mix(1, v, kv) * (1.02 + r1() * 0.22 * irr * (0.4 + 0.6 * kv));
    if (q < 0.1 * irr) f *= 1.2;
    else if (q < 0.25 * irr && sj > 0.2) f *= 0.6 + 0.2 * R();
    if ((sj > 0.25 && inGap(y, a)) || R() < (cls === 'edge' && c * side < 0 && sj > 0.3 ? 0.35 : open * 0.08 * sj)) {
      if (lost++ & 1 || R() < 0.3) f *= 0.45 + 0.2 * R();
      else {
        if (R() < 0.7 && sj > 0.3) B.push({ y, a, l: Lr * (0.3 + 0.5 * R()), s: sj, bare: 1 });
        return;
      }
    }
    B.push({
      y,
      a,
      l: clamp(Lr * Math.max(f, 0.45), 0.01, R0 * 1.2),
      s: sj,
      e,
      gr,
      m: 0.8 + 0.45 * R(),
      st: clamp(st, 0.6 / nt, 1.4 / nt) * len,
      g,
    });
  };
  for (const sd of [0, 1]) {
    const D = [];
    let tot = 0,
      left = 0,
      s = 0.04 + 0.02 * R(),
      v = 1,
      p = 0,
      e = 0,
      id = sd * 100;
    for (let g = 0; g < nt; g++) {
      const first = left-- <= 0;
      if (first) left = (R() * 2.6) | 0;
      const d =
        (0.6 + (0.8 * g) / nt) *
        (g < 4 ? 1 + 0.3 * r1() : first ? 1 + clump * (0.1 + 0.7 * R()) : 1 - clump * (0.1 + 0.35 * R()));
      D.push([d, first]);
      tot += d;
    }
    const a0 = sd * PI,
      dir = sd ? -1 : 1,
      fr = r1() * 0.5;
    for (const [d, first] of D) {
      const st = (d / tot) * 0.94;
      s += st;
      if (first) {
        v = 1 + r1() * 0.16 * irr;
        p = 0.6 * r1() + fr;
        e = r1();
        id++;
      }
      const t = s - st / 2,
        ee = e + (first ? 0.4 : -0.3);
      limb(t, a0 + r1() * 0.4, st, v, ee, p, id);
      if (R() < 0.9) limb(t + r1() * 0.45 * st, a0 + dir * (0.75 + 0.65 * R()), st, v, ee - 0.2, p, id);
      if (R() < 0.63) limb(t + r1() * 0.45 * st, a0 - dir * (0.8 + 0.7 * R()), st, v, ee - 0.4, p, id);
    }
  }
  for (const [y, sd, f] of sp.limbs || [])
    if (y > base && y < top - 0.15)
      limb((top - y) / len, (sd > 0 ? 0 : PI) + r1() * 0.25, 0.05 / len, f * 1.1, 0.5, r1(), -1 - B.length);
  for (let k = 0; k < base * 30 + (worn ? 8 : old ? 3 : 0); k++)
    B.push({ y: base * (0.35 + 0.65 * Math.sqrt(R())), a: R() * 6.28, l: sp.w * (0.08 + 0.2 * R()), s: 1.05, bare: 1 });
  if (sp.dead)
    for (let k = 0; k < 9; k++) B.push({ y: top + sp.dead * R() * 0.8, a: R() * 6.28, l: 0.03, s: 0, bare: 1 });
  if (sp.ascShape) sp.ascShape.limbs(B, O);
  O.rad = trunk(
    strokes(50),
    B,
    cx,
    (sp.trunk || 0.012) * (young ? 0.75 : old ? 1.0 : 0.9) * (0.9 + 0.25 * R()),
    top,
    R,
    1,
  );
  let G = null;
  const GF = {};
  const bv = (x, y, z) => (G ? (1.5 * (y - TL * z - G[0] - ((x - G[3]) * G[4] + z * G[5]) * G[1])) / G[2] : 0);
  const spray = (x, y, z, dx, dy, dz, L, w0, w1, bd, l0, l1, sl) => {
    const k = L / (Math.hypot(dx, dy, dz) || 1),
      j = r1() * 0.5,
      X = x + dx * k,
      Y = y + dy * k + bd * L * 0.4,
      Z = z + dz * k;
    ex.push(bv(x, y, z), bv(X, Y, Z), G ? 1.5 / G[2] : 0, bd);
    S.add(x, y, z, X, Y, Z, w0, w1, 0, l0 + j, l1 + j, sl);
  };
  const wood = (p, q, r0, r1_, k, sl) => {
    ex.push(0, 0, 0, 0);
    S.add(...p, ...q, r0, r1_, k, 0, 0, sl);
  };
  const treeRise = r1() * 0.12,
    pose = 1.05 * irr * (young ? 0.7 : 1),
    bd = fir ? 0.3 : -0.25;
  for (const b of B) {
    const dx = Math.cos(b.a),
      dz = Math.sin(b.a),
      x0 = cx(b.y),
      s = b.s,
      up = 1 - ss(0.02, young ? 0.7 : 0.4, s),
      w = (1 - up * 0.7) * pose;
    const sl = dz > 0.45 ? 2 : dz < -0.45 ? 0 : 1,
      ps = R(),
      cleared = sl === 2 && s > 0.2 && inClr(b.y);
    if (cleared && !b.bare && Math.abs(dx) < 0.6) continue;
    let rise =
      treeRise +
      sp.rise +
      0.5 * up -
      (fir ? 0.13 : 0.19) * s -
      (old ? 0.06 * s : 0) +
      (0.16 * r1() + 0.14 * (b.gr || 0)) * w -
      (b.bare ? 0.25 : 0);
    let dip = (0.04 + 0.08 * R()) * w * (0.5 + s),
      curl = (0.04 + 0.1 * R()) * (fir ? 1.2 : 0.8);
    if (ps < (fir ? 0.22 : 0.3) * (0.5 + s)) rise -= 0.2 * w;
    else if (ps < 0.58) {
      dip += 0.12 * w;
      curl += 0.18 * pose * R();
    } else if (ps > 0.8) rise += 0.22 * w;
    rise = clamp(rise, Math.max(-0.35, (0.01 - b.y) / b.l + dip + TL * Math.max(0, dz)), 0.9);
    const at = (t) => [
      x0 + dx * b.l * t,
      Math.min(1, b.y + b.l * (rise * t - dip * (1 - Math.exp(-5 * t)) + curl * t * t * t)),
      dz * b.l * t,
    ];
    const rw = 0.0009 + b.l * 0.015,
      t0 = cleared ? 0.4 + 0.2 * R() : 0.02 + (0.02 + 0.1 * open) * sat(s * 1.4) * (0.3 + R()),
      we = b.bare || cleared ? 1 : t0 + 0.3;
    for (let k = 0; k < 3; k++)
      wood(at((we * k) / 3), at((we * (k + 1)) / 3), rw * (1 - k / 4), rw * (0.75 - k / 4), b.bare ? 2 : 1, sl);
    if (b.bare) {
      for (const k of [-1, 1]) {
        const p = at(0.4 + 0.4 * R()),
          L = b.l * 0.3;
        wood(
          p,
          [p[0] + (dx - dz * k) * L, p[1] + (r1() * 0.4 - 0.15) * L, p[2] + (dz + dx * k) * L],
          rw / 2,
          rw / 4,
          2,
          sl,
        );
      }
      continue;
    }
    let o = 0,
      ov = 0;
    for (const c of B) {
      const dy = c.y - b.y,
        cs = Math.cos(c.a - b.a);
      if (!c.bare && dy > 0.006 && dy < 0.12 && cs > 0.6) {
        const q = (cs - 0.6) * 2.5 * (1 - dy / 0.12);
        o += q * Math.min(1.2, c.l / b.l);
        if (q > 0.25) ov = Math.max(ov, Math.min(1.1, c.l / b.l));
      }
    }
    const fn = 0.65 + 0.35 * ss(0.03, 0.2, s),
      th = Math.min(0.006 + 0.09 * b.l, Math.max(0.006, b.st * 0.4)) * 1.45 * b.m * sp.th * fn;
    const wid = 0.014 * fn + 0.53 * b.l,
      fl = b.l * (1 - t0),
      le = (0.5 - Math.min(1, o / 2)) * 0.9 + 0.3 * b.e;
    const lit = (t) => le + 1.8 * (t - 0.6 + 0.6 * ss(ov / 2, ov + 0.15, t) - 0.36);
    const sw = clamp(0.0044 * fn + 0.53 * th, 0.003, 0.015);
    const y0 = at(0.3)[1],
      k0 = (at(0.9)[1] - y0) / (0.6 * b.l) - TL * dz,
      h0 = (GF[b.g] ||= [y0 - k0 * 0.3 * b.l, k0]);
    G = [
      mix(y0 - k0 * 0.3 * b.l, h0[0], 0.3),
      mix(k0, h0[1], 0.3),
      (th * 0.6 + wid * 0.08 * Math.abs(dx) + sw) * 1.24,
      x0,
      dx,
      dz,
    ];
    const n = clamp(Math.round(fl / 0.06), 1, 3);
    for (let k = 0; k < n; k++) {
      const ta = mix(t0, 1, k / n),
        tb = mix(t0, 1, Math.min(1, (k + 1.15) / n)),
        p = at(ta),
        q = at(tb),
        last = k === n - 1;
      spray(
        ...p,
        q[0] - p[0],
        q[1] - p[1],
        q[2] - p[2],
        (tb - ta) * b.l * 1.08,
        sw * (1.25 - (0.45 * k) / n),
        sw * (last ? 0.15 : 1.25 - (0.45 * (k + 1)) / n),
        last ? 0.4 : 0,
        lit(ta),
        lit(tb),
        sl,
      );
    }
    if (sl && s > 0.15 && !inClr(b.y) && R() < 0.3) {
      const p = at(0.04);
      spray(
        p[0] - dx * 0.012,
        p[1] + r1() * th,
        0.012 + 0.01 * R(),
        dx * 0.8 + 0.01,
        r1() * 0.3 - 0.25,
        0.6,
        0.02 + b.l / 4,
        sw * 1.2,
        sw * 0.4,
        bd,
        lit(0.2) - 0.3,
        lit(0.4),
        2,
      );
    }
    const nb = Math.max(2, Math.round(fl * (sl ? 80 : 40)));
    for (let k = 0; k < nb; k++) {
      const u = ((k + R()) / nb) * 0.85,
        t = mix(t0, 1, u),
        p = at(t),
        ty = (at(t + 0.06)[1] - p[1]) / (0.06 * b.l);
      const env = Math.min(1, 0.65 + u * 3) * (1 - 0.8 * u * (0.4 + 0.6 * u)),
        s2 = (k & 1 ? 1 : -1) * (0.5 + 0.7 * R()),
        v = r1() * 0.9;
      const l = lit(t),
        ww = sw * (0.75 + 0.4 * env) * (0.8 + 0.4 * R());
      spray(
        p[0],
        p[1] + v * th * env * 0.7,
        p[2],
        dx - dz * s2,
        ty + v * 0.4 + (fir ? 0.02 : -0.06),
        dz + dx * s2,
        Math.min(wid * env * (0.6 + 0.8 * R()) * (fir ? 1 : 0.85), (1.08 - t) * b.l + 0.012 * fn),
        ww,
        ww * 0.2,
        fir ? bd + 0.2 * r1() : v < 0.3 ? -0.3 : 0.15,
        l - 0.7,
        l + 0.9,
        sl,
      );
    }
  }
  G = null;
  for (let k = 0; k < 110 * (1.3 - open); k++) {
    const y = top - (0.12 + 0.84 * R()) * len,
      a = r1() * 1.7 - 1.57;
    if (inGap(y, a)) continue;
    const r = reach(y, a) * (0.05 + 0.4 * R()),
      ca = Math.cos(a),
      sa = Math.sin(a);
    spray(
      cx(y) + ca * r,
      y,
      sa * r - 0.01,
      ca,
      r1() * 0.3 - 0.2,
      sa / 2,
      0.03 + 0.02 * R(),
      0.009,
      0.004,
      bd,
      -1.3,
      -1,
      0,
    );
  }
  if (!sp.dead) {
    spray(cx(top - 0.12), top - 0.12, 0.004, cx(top) - cx(top - 0.12), 0.12, 0, 0.12, 0.008, 0.0025, 0, 0.2, 0.8, 1);
    for (let k = 0; k < 30; k++) {
      const f = (k + R()) / 30,
        y = top - 0.01 - f * 0.14;
      spray(
        cx(y),
        y,
        0,
        Math.cos(k * 2.4),
        1.1 - 0.6 * f,
        Math.sin(k * 2.4) * 0.5,
        0.01 + 0.03 * f,
        0.004 + 0.003 * f,
        0.0015,
        0.3,
        0,
        0.7,
        1,
      );
    }
  }
  if (sp.ascShape) sp.ascShape.strokes(S, O, ex);
  return { S, O, ex, limbs: B };
}
export function bakeConifer(sp, seed, sunEl, P = CG) {
  const { S, O, ex } = growConifer(sp, seed, P),
    d = S.d,
    N = TW * TH,
    NC = 7,
    M = N * NSL,
    B = new Float32Array(M * NC);
  let ext = 0.08;
  for (let i = 3; i < S.n * 12; i += 12) ext = Math.max(ext, Math.abs(d[i]));
  ext = Math.min(0.4, ext + 0.01);
  const g8 = new Uint8Array(16384);
  let nc = 0;
  for (let i = 0; i < S.n * 12; i += 12)
    if (!d[i + 8])
      for (let f = 0; f < 1; f += 0.2) {
        const r = mix(d[i + 6], d[i + 7], f) * 130,
          X = mix(d[i], d[i + 3], f) * 128 + 64,
          Y = (mix(d[i + 1], d[i + 4], f) - TL * mix(d[i + 2], d[i + 5], f)) * 128;
        for (let y = Math.max(0, Math.round(Y - r)); y < Math.min(128, Y + r); y++)
          for (let x = Math.max(0, Math.round(X - r)); x < Math.min(128, X + r); x++)
            if (!g8[y * 128 + x]) nc += g8[y * 128 + x] = 1;
      }
  const fk = clamp(0.87 * ((P.fill * (1.1 - 0.2 * sp.open) * O.A * 16384) / nc) ** 2, 0.7, 1.15);
  const sx = TW / (2 * ext),
    sy = TH / (Y1 - Y0),
    asp = sy / sx,
    top = Y1 * sy,
    Z = new Float32Array(M).fill(-9),
    A = new Float32Array(M),
    Lc = new Float32Array(M);
  const wood = (q, c, z, l, a, t, k) => {
    const o = q * NC;
    Z[q] = B[o + 6] = z;
    A[q] = B[o] = Math.max(A[q], c);
    B[o + 1] = B[o + 2] = sat(l);
    B[o + 3] = sat(a);
    B[o + 4] = t;
    B[o + 5] = k;
  };
  for (let y = 0; y < TH; y++) {
    const Y = Y1 - (y + 0.5) / sy;
    if (Y > 1) continue;
    const X = (O.cx(Y) + ext) * sx,
      r = Math.max(0.6, O.rad(Y) * sx * (0.94 + 0.12 * nz((y >> 3) + seed * 31)));
    for (let x = Math.max(0, Math.floor(X - r)); x <= Math.min(TW - 1, X + r); x++) {
      const c = sat(Math.min(x + 1, X + r) - Math.max(x, X - r));
      if (c <= 0.05) continue;
      const u = clamp((x + 0.5 - X) / r, -1, 1),
        col = ((u + 1) * 3.5) | 0,
        f = nz(col * 131 + (((y + col * 5) / 7) | 0) * 17 + seed),
        g = 0.45 + 1.1 * f;
      wood(N + y * TW + x, c, 0.002, (0.5 - u / 2) * g, (0.7 - 0.4 * u * u) * g, f, Y > O.top - 0.005 ? 1 : 0.75);
    }
  }
  const T = strokes(S.n * 5),
    V = new Float32Array(S.n * 25);
  for (let i = 0, id = seed * 101; i < S.n; i++, id += 37) {
    const p = i * 12,
      x = d[p],
      y = d[p + 1],
      z = d[p + 2],
      dx = d[p + 3] - x,
      dy = d[p + 4] - y,
      dz = d[p + 5] - z,
      kind = d[p + 8],
      off = d[p + 11] * N;
    let X0 = (x + ext) * sy,
      Ys = (y - TL * z) * sy;
    const ax = dx * sy,
      ay = (dy - TL * dz) * sy;
    let len = Math.hypot(ax, ay) || 1e-3;
    if (kind) {
      for (let k = 0, st = Math.ceil(len) + 1; k <= st; k++) {
        const f = k / st,
          X = (X0 + ax * f) / asp,
          Y = top - Ys - ay * f,
          r = mix(d[p + 6], d[p + 7], f) * sy,
          zz = z + dz * f + 0.002;
        for (let yy = Math.max(0, (Y - r) | 0); yy <= Math.min(TH - 1, Y + r); yy++)
          for (let xx = Math.max(0, (X - r) | 0); xx <= Math.min(TW - 1, X + r); xx++) {
            const c = sat(r + 0.6 - Math.sqrt((xx + 0.5 - X) ** 2 + (yy + 0.5 - Y) ** 2)),
              q = off + yy * TW + xx;
            if (c > 0.1 && !(zz < Z[q] && A[q] > 0.5)) wood(q, c, zz, 0.4, 0.6, 0.5, kind === 2 ? 1 : 0.75);
          }
      }
      continue;
    }
    const h0 = d[p + 6] * fk,
      h1 = d[p + 7] * fk,
      l0 = d[p + 9],
      l1 = d[p + 10],
      H = h0 * sy;
    const e0 = ex[i * 4],
      e1 = ex[i * 4 + 1] - e0,
      ih = ex[i * 4 + 2] / sy;
    for (let k = 0; k < 5; k++) {
      const f = k / 6,
        o = (nz(id + k) - 0.5) * 0.9,
        l = (l0 + e0) * 0.2 + (nz(id + k * 7) - 0.5) * 1.2,
        X = x + dx * f,
        Y = y + dy * f,
        Zz = z + dz * f;
      V[T.n * 5 + 3] = l;
      T.add(
        X,
        Y,
        Zz,
        X + dx * 0.35 - dz * o * 0.6,
        Y + dy * 0.35,
        Zz + dz * 0.35 + dx * o * 0.6,
        h0 * 0.5,
        h0 * 0.25,
        0,
        0.5,
        l,
        0,
      );
    }
    const hl = Math.hypot(dx, dz) || 1e-6,
      bxs = (-dz / hl) * 1.5,
      bys = ((-TL * dx) / hl) * 1.5,
      endOn = len < 1.6 * Math.abs(bxs) * H;
    let ux = ax / len,
      uy = ay / len;
    if (endOn) {
      len = 2.4 * Math.abs(bxs) * H;
      ux = ax < 0 ? -1 : 1;
      uy = 0;
      X0 += ax / 2 - (ux * len) / 2;
      Ys += ay / 2;
    }
    const sg = ux < 0 ? -1 : 1,
      nx = -uy * sg,
      ny = ux * sg,
      bn = bxs * nx + bys * ny,
      kw = Math.sqrt(bn * bn + ny * ny + (nx * nx) / 2) * sy;
    const sag = ex[i * 4 + 3] * len * 0.4 * Math.abs(ux),
      R2 = h0 * kw * 1.5 + Math.abs(sag) / 4 + 1,
      X1 = X0 + ux * len,
      Y2 = Ys + uy * len;
    const xa = Math.max(0, ((Math.min(X0, X1) - R2) / asp) | 0),
      xb = Math.min(TW - 1, ((Math.max(X0, X1) + R2) / asp) | 0);
    const ya = Math.max(0, (top - Math.max(Ys, Y2) - R2) | 0),
      yb = Math.min(TH - 1, (top - Math.min(Ys, Y2) + R2) | 0);
    const w0 = h0 * kw,
      w1 = (h1 - h0) * kw;
    for (let yy = ya; yy <= yb; yy++)
      for (let xx = xa; xx <= xb; xx++) {
        const px = (xx + 0.5) * asp - X0,
          py = top - yy - 0.5 - Ys,
          a = px * ux + py * uy,
          f = a / len;
        if (f < 0 || f > 1) continue;
        const c1 = px * nx + py * ny,
          c0 = c1 + sag * f * (1 - f),
          ac = Math.abs(c0),
          w = Math.max(0.7, (w0 + w1 * f * f) * Math.min(1, endOn ? 0.3 + 4 * Math.min(f, 1 - f) : 0.6 + 4 * f));
        if (ac > w * 1.6 + 0.5) continue;
        const sd = id + (c0 > 0),
          lp = (a - ac * 0.7) / 9 + 64,
          li = lp | 0,
          lf = lp - li,
          ln = nz(sd + li * 2 + 2000);
        const tp = (a - ac * 0.8) / 3.4 + 64,
          ti = tp | 0,
          tf = tp - ti,
          k = sd + ti * 2,
          gr = nz(((a * 0.7) | 0) * 13 + (((c0 + 64) / 2) | 0) * 101 + id);
        const c = Math.min(
          1,
          w * (0.5 + 0.7 * (0.25 + nz(k)) * (1.3 - tf) * (0.35 + 1.3 * ln * (0.4 + lf))) -
            ac +
            0.5 -
            (ac > w / 2 ? (gr * ac) / w / 2 : 0),
        );
        if (c <= 0.03) continue;
        const q = off + yy * TW + xx,
          prev = A[q],
          o = q * NC,
          v = clamp(c0 / (w + 0.5), -1.2, 1.2),
          zz = z + dz * f + (w / kw) * (1.2 - v * v * 0.7 + 0.3 * lf);
        A[q] = B[o] = prev + c - prev * c;
        if (prev > 0.3 && (zz <= Z[q] || (c < 0.35 && prev > 0.6))) continue;
        Z[q] = B[o + 6] = zz;
        B[o + 5] = 0;
        const e = e0 + e1 * f + c1 * ny * ih;
        Lc[q] =
          l0 +
          (l1 - l0) * f +
          e / (1 + 0.3 * Math.abs(e)) +
          1.3 * v * (1 - 0.6 * nx * v) -
          0.5 * (v - 0.4) ** 2 +
          nz(k + 977) +
          0.6 * tf +
          ln +
          0.8 * lf +
          0.2 * gr -
          1.8;
      }
  }
  const C = new Float32Array(N),
    Zc = new Float32Array(N).fill(-9),
    U = new Float32Array(N);
  for (let j = 0; j < N; j++) {
    let tr = 1;
    for (let q = j + 2 * N; q >= 0; q -= N)
      if (A[q] > 0) {
        if (A[q] > 0.4 && Zc[j] < -8) Zc[j] = Z[q];
        tr *= 1 - A[q];
      }
    C[j] = 1 - tr;
  }
  for (let x = 0; x < TW; x++) {
    let u = 0,
      dn = 0;
    for (let j = x; j < N; j += TW) {
      U[j] = -u;
      u += (C[j] - u) * 0.14;
    }
    for (let j = N - TW + x; j >= 0; j -= TW) {
      U[j] += dn;
      dn += (C[j] - dn) * 0.14;
    }
  }
  const D = SUNA.flatMap((a) => [Math.cos(a) * 0.6, Math.sin(a) * 0.6]),
    idx = new Int32Array(M),
    W = new Float32Array(M);
  let n = 0,
    area = 0;
  for (let y = 0; y < TH; y++) {
    const Y = Y1 - (y + 0.5) / sy,
      yc = clamp(Y, O.base, O.top - 0.01),
      ir = 1 / Math.max(0.03, (O.reach(yc, 0) + O.reach(yc, PI)) / 2),
      c0 = O.cx(Y);
    for (let x = 0; x < TW; x++) {
      const j = y * TW + x;
      if (!C[j]) continue;
      area += C[j];
      let tr = 1;
      const fx = clamp(((x + 0.5) / sx - ext - c0) * ir, -1.2, 1.2);
      for (let q = j + 2 * N; q >= 0; q -= N) {
        const c = A[q],
          o = q * NC;
        if (c <= 0) continue;
        const w = c * tr;
        tr *= 1 - c;
        if (B[o + 5] > 0) continue;
        const z = Z[q],
          fz = clamp(z * ir, -1.2, 1.2);
        const rr = Math.sqrt(fx * fx + fz * fz);
        let l = Lc[q] + 2 * U[j] + 0.8 * Math.min(1.1, rr) - 0.5;
        if (y > 12 && x > 12)
          for (let k = 2; k <= 11; k += 3) {
            let e = Zc[j - k * TW] - z;
            if (e > 0.004 && e < 0.12) l -= 0.45;
            e = Zc[j - k - (k >> 1) * TW] - z;
            if (e > 0.004 && e < 0.12) l -= 0.45;
          }
        B[o + 1] = l + fx * D[0] + fz * D[1];
        B[o + 2] = l + fx * D[2] + fz * D[3];
        B[o + 3] = l + 0.6 * rr;
        B[o + 4] = sat(0.5 + 0.4 * l);
        idx[n] = o;
        W[n++] = w + 0.02;
      }
    }
  }
  const Hh = new Float32Array(512),
    Q = new Uint16Array(n);
  for (let ch = 1; ch <= 3; ch++) {
    Hh.fill(0);
    let tot = 1e-6,
      acc = 0;
    for (let j = 0; j < n; j++) {
      Q[j] = clamp(((B[idx[j] + ch] + 8) * 32) | 0, 0, 511);
      tot += W[j];
      Hh[Q[j]] += W[j];
    }
    for (let h = 0; h < 512; h++) {
      const q = (acc + Hh[h] / 2) / tot;
      acc += Hh[h];
      Hh[h] = ch < 3 ? mix(q, ss(0.1, 0.95, q), 0.3) ** P.gam : mix(q, ss(0, 1, q), 0.3) ** 1.4;
    }
    for (let j = 0; j < n; j++) B[idx[j] + ch] = Hh[Q[j]];
  }
  return { B, NC, ext, fk: 1, area: (area / N) * 2 * ext * (Y1 - Y0), O, src: { d: T.d, n: T.n, V } };
}
