import { rng, clamp, sat, mix, ss } from './kit.js';
import { strokes, outline, trunk, bake, TW, TH, Y0, Y1 } from './dense.js';
const hyp = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
export const LG = {
  nl: 100,
  med: 1.0,
  smooth: 0.45,
  loc: 1.05,
  sunK: 1.35,
  tpush: 0.02,
  front: 0.42,
  full: 0.25,
  hang: 0.9,
  tgt: 0.6,
  far: 0.35,
  farw: 1.1,
  cur: 1.15,
  splat: 2.0,
  nd: 0.9,
  core: 0.62,
  fgain: 1.6,
};
const HABITS = [
  [1.0, 1.0, 1.0, 1.0, 0.4, 0.25, 1.0, 1.0],
  [0.8, 0.92, 1.08, 0.75, 0.65, 0.1, 0.7, 1.1],
  [1.3, 1.05, 1.0, 1.25, 0.3, 0.4, 1.1, 0.95],
  [1.6, 0.95, 1.15, 1.0, 0.4, 0.25, 0.9, 1.1],
  [1.1, 1.05, 0.85, 1.1, 0.35, 0.35, 1.3, 0.85],
  [1.2, 1.0, 1.0, 1.1, 0.45, 0.3, 2.2, 0.95],
  [0.6, 1.0, 1.0, 0.85, 0.6, 0.2, 1.2, 1.1],
  [0.6, 1.08, 0.93, 1.0, 0.45, 0.35, 1.7, 1.0],
];
export function growLarch(sp, seed, P = LG) {
  const R = rng(seed * 31 + 7),
    r1 = () => R() * 2 - 1,
    S = strokes(40000);
  const O0 = outline(sp, 1.0, 0.4),
    { top } = O0;
  const old = sp.id === 'L7' || sp.id === 'L15' || (sp.trunk || 0) > 0.014,
    sparse = sp.dens < 0.9;
  let hi = (Math.imul(sp.stock + 3, 2654435761) >>> 7) % 6;
  if (old && hi === 1) hi = 2;
  if (sparse) hi = 4;
  if (sp.hab) hi = sp.hab;
  const spi = hi > 5 ? 1 : 0;
  const [hU, hF, hD, hH, hS, hW, hA, hN] = HABITS[hi];
  const base = Math.min(0.4, O0.base + 0.03 * (0.3 + 1.4 * R())),
    len = top - base;
  const wph = R() * 6.28,
    wam = 0.003 + 0.005 * R();
  const cx = (y) => O0.cx(y) + wam * (Math.sin(y * 7 + wph) + 0.4 * Math.sin(y * 17 + wph * 2)) * y * 1.8;
  const reach = (y, a) => {
    const s = (top - y) / len,
      r =
        O0.reach(O0.top - s * O0.len, a) *
        (1 + P.full * hU * (1 - ss(0.12, 0.7, s)) * ss(0.0, 0.12, s)) *
        mix(1, hF, ss(0.5, 1, s));
    return spi ? mix(0.15 * hF * sat(s) * (1 - 0.2 * ss(0.85, 1, s)), r * 0.8, 0.4) : r;
  };
  const O = { base, top, len, A: spi ? 0.118 * hF * len : O0.A, reach, cx };
  const dens = clamp(sp.dens, 0.85, 1.1) * (0.94 + 0.12 * R()) * hD;
  const limbs = [];
  const gaps = (spi ? [] : sp.gaps || []).map(([y, s, e]) => [y, s > 0 ? 0 : s < 0 ? Math.PI : 9, e * 1.2 * 0.8]);
  for (let k = 0; k < 3 + spi; k++)
    gaps.push([
      base + len * (0.08 + (0.6 + 0.2 * spi) * R()),
      (k & 1 ? 0 : Math.PI) + r1() * 0.6,
      (0.02 + 0.03 * R()) * (0.8 - 0.2 * spi),
    ]);
  const inGap = (y, a) =>
    y < top - (0.3 - 0.15 * spi) * len &&
    gaps.some(([gy, ga, ge]) => Math.abs(y - gy) < ge && (ga > 8 ? R() < 0.6 : Math.cos(a - ga) > 0.3));
  const nl = Math.round(P.nl * hN * clamp(0.45 + len * 0.75, 0.7, 1.15));
  const flank = (0.05 + 0.1 * R()) * hA * (R() < 0.5 ? -1 : 1);
  for (let side = 0; side < 2; side++) {
    let y = top - 0.008 - 0.006 * R(),
      grp = 0,
      gk,
      gt,
      gl,
      gp,
      gj;
    const ph = R() * 6.28,
      ph2 = R() * 6.28;
    while (y > base) {
      const s = (top - y) / len,
        step = ((2 * len) / nl) * (0.5 + 1.0 * s),
        ir = 0.45 + 0.3 * spi + 0.6 * ss(0.15, 0.5, s);
      if (grp-- <= 0) {
        grp = (R() * 5) | 0;
        gk = 1 + 0.22 * r1();
        gt = r1();
        gl = r1();
        gp = R();
        gj = 0.25 * r1() * (0.4 + 0.6 * ss(0.1, 0.4, s));
        if (gj < 0) gj *= 1 - ss(0.7, 1, s);
        y -= step * (3.6 - 1.0 * spi) * R() ** 2.5 * ss(0.2 - 0.1 * spi, 0.7 - 0.2 * spi, s);
      }
      const a = side * Math.PI + Math.asin(r1() * 0.7) + (R() < 0.3 ? r1() : 0);
      let f =
        (1 + (gk - 1 + 0.28 * r1() + 0.12 * Math.sin(y * 9 + ph) + 0.07 * Math.sin(y * 23 + ph2)) * ir) *
        (1 + flank * Math.cos(a));
      const q = R();
      if (q < 0.1 + 0.04 * spi) f *= 1.15 + 0.15 * spi;
      else if (q < 0.26 + 0.1 * spi && s > 0.3 - 0.15 * spi) f *= 0.65;
      const l = reach(y, a) * Math.min(f, 1.25 + 0.15 * spi);
      if (inGap(y, a) || R() < (sparse ? 0.13 : 0.04 + 0.06 * spi) * (0.3 + s)) {
        if (R() < 0.35 + 0.15 * spi) limbs.push({ y, a, l: l * (0.35 + 0.5 * R()), s, bare: 1 });
      } else
        limbs.push({
          y,
          a,
          l: Math.max(0.01, l),
          s,
          t: 0.6 * gt + 0.4 * r1(),
          e: 0.5 * gl + 0.5 * r1(),
          m: 0.65 + 0.7 * R(),
          p: mix(gp, R(), 0.55),
          j: gj,
        });
      y -= step * mix(0.8, 0.1 + 2.2 * R() * R(), sat(ir)) * 0.9;
    }
  }
  for (const [gy, sd, f] of sp.limbs || []) {
    if (gy < base || gy > top - 0.05) continue;
    const aa = (sd > 0 ? 0 : Math.PI) + r1() * 0.3;
    limbs.push({
      y: gy,
      a: aa,
      l: reach(gy, aa) * Math.min(f, 1.25),
      s: (top - gy) / len,
      t: r1(),
      e: 0.5,
      m: 1.25,
      p: R(),
    });
  }
  for (let k = 0; k < base * 26; k++)
    limbs.push({
      y: base * (0.4 + 0.6 * Math.sqrt(R())),
      a: R() * 6.28,
      l: sp.w * (0.06 + 0.2 * R()),
      s: 1.05,
      bare: 1,
    });
  if (sp.dead)
    for (let k = 0; k < 7; k++)
      limbs.push({ y: top + sp.dead * R() * 0.8, a: R() * 6.28, l: 0.015 + 0.03 * R(), s: 0, bare: 1 });
  const hid = [];
  for (let v = base + 0.08 + 0.1 * R(); v < top - 0.3 * len; v += 0.12 + 0.1 * R()) {
    hid.push(v);
    limbs.push({
      y: v,
      a: 1.57 + (R() < 0.5 ? 1 : -1) * 0.7,
      l: Math.min(0.12, reach(v, 1.57) * 0.9),
      s: (top - v) / len,
      t: r1(),
      e: 0.3,
      m: 1.8,
      p: 0.9,
      x: 1,
    });
  }
  const n0 = S.n,
    rad = trunk(S, limbs, cx, (sp.trunk || 0.012) * (1.08 - 0.12 * spi), top, R, 1);
  for (let i = n0; i < S.n; i++) {
    const o = i * 12,
      th = (0.6 + 0.4 * ss(0.1, 0.4, (top - S.d[o + 1]) / len)) * (1 + 0.07 * Math.sin(i * 1.3 + wph));
    S.d[o + 6] *= th;
    S.d[o + 7] *= th;
    if (hid.some((v) => Math.abs(S.d[o + 1] - v) < 0.035) || S.d[o + 1] > top - (0.28 - 0.12 * spi) * len)
      S.d[o + 10] = 0;
  }
  const hangK = P.hang * hH;
  let lsum = 0;
  for (const b of limbs) if (!b.bare) lsum += b.l * (0.02 + 0.3 * b.l);
  const ck = P.cur * (1 + 0.1 * spi) * Math.sqrt(clamp((O.A * dens * 2.6) / lsum, 0.5, 2.5));
  const strands = [];
  const strand = (x, y, z, dx, dy, dz, L, g, w, tone, loc, sl) => {
    let il = 1 / (hyp(dx, dy, dz) || 1);
    dx *= il;
    dy *= il;
    dz *= il;
    const p = new Float32Array(12),
      st = L / 3;
    p[0] = x;
    p[1] = y;
    p[2] = z;
    for (let k = 1; k <= 3; k++) {
      dy -= g * 0.58 * (0.6 + 0.8 * R()) - r1() * 0.12;
      dx += r1() * 0.25;
      dz += r1() * 0.25;
      il = 1 / hyp(dx, dy, dz);
      dx *= il;
      dy *= il;
      dz *= il;
      x += dx * st;
      y += dy * st;
      z += dz * st;
      p[k * 3] = x;
      p[k * 3 + 1] = y;
      p[k * 3 + 2] = z;
    }
    strands.push({ p, L, w, tone, loc, sl });
    return p;
  };
  const pt = (p, f) => {
    const q = clamp(f, 0, 0.999) * 3,
      i = q | 0,
      u = q - i,
      o = i * 3;
    return [mix(p[o], p[o + 3], u), mix(p[o + 1], p[o + 4], u), mix(p[o + 2], p[o + 5], u)];
  };
  for (const b of limbs) {
    const dx = Math.cos(b.a),
      dz = Math.sin(b.a),
      x0 = cx(b.y),
      s = b.s,
      up = 1 - ss(0.03, 0.4, s);
    const sl = dz > 0.4 ? 2 : dz < -0.4 ? 0 : 1;
    const ps = hS + 0.35 * up - 0.15 * s,
      pw = hW * (1 - up) + 0.15 * s;
    let e0,
      e1,
      sw = 0;
    if (b.bare) {
      e0 = 0.1 * r1();
      e1 = -0.3 - 0.3 * R() + 0.6 * spi * up;
    } else if (b.p < ps) {
      sw = 1;
      if (R() < 0.6) {
        e0 = -0.1 + 0.25 * R();
        e1 = 0.7 + 0.5 * R();
      } else {
        e0 = 0.55 + 0.3 * R();
        e1 = 0.35 + 0.3 * R();
      }
    } else if (b.p < ps + pw) {
      e0 = 0.22 + 0.3 * R();
      e1 = -0.42 - 0.35 * R();
    } else {
      e0 = -0.4 + 0.3 * R();
      e1 = 0.3 + 0.35 * R();
    }
    const jit = 0.2 * r1() + (b.j || 0);
    e0 += jit;
    e1 += jit;
    const M = 8,
      pts = [[x0, b.y, 0]],
      wob = r1() * 0.25,
      kink = r1() * 0.25,
      kt = 2 + ((R() * 4) | 0);
    const st = (b.l / M) * (1 + 0.6 * Math.abs(e0 + e1) * 0.5);
    let px = x0,
      py = b.y,
      pz = 0;
    for (let k = 0; k < M; k++) {
      const t = (k + 0.5) / M,
        e = mix(e0, e1, t * t * (1.6 - 0.6 * t)) + (k >= kt ? kink : 0),
        c = Math.cos(e),
        o = wob * Math.sin(t * 3.1);
      px += (dx - dz * o) * c * st;
      pz += (dz + dx * o) * c * st;
      py = Math.min(1.0, py + Math.sin(e) * st);
      pts.push([px, py, pz]);
    }
    const at = (t) => {
      const f = clamp(t, 0, 0.9999) * M,
        i = f | 0,
        u = f - i,
        p = pts[i],
        q = pts[i + 1];
      return [mix(p[0], q[0], u), mix(p[1], q[1], u), mix(p[2], q[2], u)];
    };
    const rw = 0.0006 + b.l * 0.012;
    let t0 = clamp((0.05 + 0.25 * s) * 0.7 * (sparse ? 1.3 : 1) * (0.3 + 1.2 * R()), 0.04, 0.5);
    if (b.x) t0 = 0.02;
    else if (sl === 2 && s > 0.28 && R() < 0.8) t0 = Math.max(t0, P.front * (0.4 + 0.8 * s) * (0.6 + 0.7 * R()));
    const wend = b.bare
      ? M
      : sl === 2 || s < 0.25 - 0.15 * spi
        ? 0
        : Math.min(M - 1, Math.ceil((t0 + 0.2 * R() + 0.12 * spi) * M));
    for (let k = 0; k < wend; k++) {
      const p = pts[k],
        q = pts[k + 1];
      S.add(
        p[0],
        p[1],
        p[2],
        q[0],
        q[1],
        q[2],
        rw * (1 - (0.8 * k) / M),
        rw * (1 - (0.8 * (k + 1)) / M),
        b.bare ? 2 : 1,
        0.4 + 0.3 * R(),
        -0.2,
        sl,
      );
    }
    if (b.bare) {
      for (let k = 0; k < 3; k++) {
        const p = at(0.3 + 0.6 * R()),
          L = b.l * 0.35,
          sd = k & 1 ? 1 : -1;
        S.add(
          p[0],
          p[1],
          p[2],
          p[0] + (dx * 0.7 - dz * sd * 0.6) * L,
          p[1] + r1() * 0.4 * L,
          p[2] + (dz * 0.7 + dx * sd * 0.6) * L,
          rw * 0.5,
          rw * 0.2,
          2,
          0.5,
          0,
          sl,
        );
      }
      continue;
    }
    const tone = sat(0.5 + 0.28 * b.t + 0.15 * (0.5 - s));
    const size = spi ? 0.48 + 0.47 * sat(s * 4) : 0.75 + 0.25 * sat(s * 4);
    const hk =
      hangK * (0.55 + 0.9 * R()) * (0.45 + 0.55 * ss(0.05, 0.5, s)) * (sw ? 0.75 : 1) * (1 - 0.35 * ss(0.8, 1, s));
    const le = 0.5 * b.e + (sl - 1) * 0.45,
      bw = (b.m * (1 + (1.0 - 0.2 * spi) * up)) / Math.pow(0.5 + b.l * 6, 0.3);
    const LL = b.l * (1 - t0);
    for (let k = 0; k < 3; k++) {
      const ta = mix(t0, 1, k / 3),
        A = at(ta),
        B = at(mix(t0, 1, (k + 1) / 3)),
        L = hyp(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
      strand(
        A[0],
        A[1],
        A[2],
        B[0] - A[0],
        B[1] - A[1],
        B[2] - A[2],
        k === 2 ? L * 1.2 : L,
        0.03,
        bw * 0.7,
        tone + 0.05 * k,
        le + 0.8 * (ta - 0.5) + 0.5,
        sl,
      );
    }
    const nb = Math.max(2, Math.round((LL / 0.026) * ck * (1 + 0.8 * up)));
    for (let k = 0; k < nb; k++) {
      const u = (k + R()) / nb,
        t = mix(t0, 0.97, u),
        p = at(t),
        q = at(t + 0.06),
        p0 = at(t - 0.06);
      let tx = q[0] - p0[0],
        ty = q[1] - p0[1],
        tz = q[2] - p0[2];
      const tl = hyp(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;
      const env = (0.7 + 0.3 * ss(0, 0.3, u)) * (1 - 0.5 * ss(0.55, 1.05, u));
      const sd = k & 1 ? 1 : -1,
        s2 = 0.4 + 0.8 * R(),
        vy = ty * 0.8 + 0.32 + 0.45 * r1() + 0.3 * sw;
      const L = (0.018 + 0.3 * b.l) * 1.2 * env * (0.6 + 0.8 * R()) * size;
      const loc = le + 0.9 * (t - 0.6) + 0.3 * r1(),
        bt = sat(tone + 0.12 * r1() + 0.12 * (t - 0.6));
      const bx = tx - dz * sd * s2,
        bz = tz + dx * sd * s2;
      const T = strand(
        p[0],
        p[1],
        p[2],
        bx,
        vy,
        bz,
        L,
        sw ? 0.15 + 0.3 * R() : (0.5 + 0.4 * hk) * (0.6 + 0.8 * R()),
        bw * 0.75,
        bt,
        loc + 0.45,
        sl,
      );
      if (sl < 2 && R() < 0.2)
        for (let j = 0; j < 6; j += 3)
          S.add(
            T[j],
            T[j + 1],
            T[j + 2] + 0.003,
            T[j + 3],
            T[j + 4],
            T[j + 5] + 0.003,
            0.0008 - j * 0.0001,
            0.0005 - j * 0.0001,
            1,
            0.5,
            -0.2,
            sl,
          );
      const nc = Math.max(1, Math.round((L / 0.008) * ck * (0.7 + 0.6 * R())));
      const cl = Math.min(0.05, (0.018 + 0.027 * R()) * hk * env * size * (0.7 + 2.5 * b.l));
      for (let j = 0; j < nc; j++) {
        const f = Math.min(0.99, (j + 0.1 + 1.6 * R()) / (nc + 0.7)),
          c = pt(T, f);
        const Lc = Math.max(0.008, Math.min(0.055, cl * (0.4 + 1.05 * R()) * (1.1 - 0.4 * f)));
        const ex = bx * 0.8 + r1() * 0.85,
          ey = 0.3 * sw + 0.08 - 0.5 * R() + 0.25 * vy + 0.35 * r1(),
          ez = bz * 0.8 + r1() * 0.85;
        const C = strand(
          c[0],
          c[1],
          c[2],
          ex,
          ey,
          ez,
          Lc,
          0.48 + 0.32 * R(),
          bw * (1 + 0.3 * r1()),
          sat(bt + 0.06 * r1()),
          loc - 0.12 + 0.35 * r1() + 0.25 * ey,
          sl,
        );
        if (Lc > 0.02 && R() < 0.35) {
          const d = pt(C, 0.25 + 0.4 * R());
          strand(
            d[0],
            d[1],
            d[2],
            ex + (j & 1 ? 1 : -1) * (0.6 + 0.8 * R()),
            ey + 0.2,
            ez + r1(),
            Lc * 0.5,
            0.6,
            bw * 0.8,
            bt,
            loc - 0.1 + 0.3 * r1(),
            sl,
          );
        }
      }
    }
  }
  for (const v of hid) {
    const sd = R() < 0.5 ? 1 : -1,
      L = 0.05 + 0.03 * R(),
      x = cx(v) - sd * 0.025;
    const T = strand(x, v + 0.01, 0.06, sd, 0.2, 0.2, L, 0.6, 1.6, 0.55, 0.5, 2);
    for (let j = 0; j < 10; j++) {
      const c = pt(T, j / 10);
      strand(
        c[0],
        c[1],
        c[2],
        sd * 0.4 + r1() * 0.5,
        -0.6,
        0.2,
        0.025 + 0.03 * R(),
        0.8,
        2.6,
        0.5,
        0.3 + 0.3 * r1(),
        2,
      );
    }
  }
  for (let k = 0; k < 280 - 40 * spi; k++) {
    const f = Math.pow(R(), 1.1) * 0.36,
      yy = top - 0.012 - f * len,
      aa = R() * 6.28,
      e = R() * R(),
      rr = reach(yy, aa) * 0.8 * e,
      dz = Math.sin(aa);
    strand(
      cx(yy) + Math.cos(aa) * rr,
      yy,
      dz * rr + 0.015,
      Math.cos(aa),
      0.5 - 2.5 * f,
      dz,
      (0.008 + 0.05 * f + 0.01 * R()) * (0.6 + sat(f * 8) * 0.4),
      0.7,
      2.6 - 5 * f,
      0.6,
      0.8 * e + 0.25 * r1(),
      dz > -0.3 ? 2 : 0,
    );
  }
  for (const T of strands) {
    const p = T.p,
      w0 = 0.0006 * (0.8 + 0.4 * R()) * Math.sqrt(T.w),
      seg = T.L / 3;
    for (let k = 0; k < 3; k++) {
      const o = k * 3,
        f = k / 3,
        loc = T.loc - 0.07 - 0.6 * f + 0.18 * r1(),
        tn = sat(T.tone + 0.06 * f),
        wa = w0 * (1.15 - 0.6 * f) * P.core;
      const ax = p[o],
        ay = p[o + 1],
        az = p[o + 2],
        dx = p[o + 3] - ax,
        dy = p[o + 4] - ay,
        dz = p[o + 5] - az,
        m = 0.75 / seg;
      if (T.L >= 0.03) S.add(ax, ay, az, ax + dx, ay + dy, az + dz, wa, wa * 0.8, 0, tn, loc, T.sl);
      else if (k === 1) S.add(p[0], p[1], p[2], p[9], p[10], p[11], wa * 1.2, wa * 0.7, 0, tn, loc, T.sl);
      const per = 0.012 / seg,
        ph = R(),
        wk = w0 * (0.75 + 0.5 * R());
      for (let j = Math.floor((seg / 0.005) * P.nd + R()); j > 0; j--) {
        const u0 = R(),
          u = sat(mix(u0, (Math.floor(u0 / per) + ph) * per, 0.5)),
          x = ax + dx * u + r1() * 0.002,
          y = ay + dy * u,
          z = az + dz * u,
          L = (0.006 + 0.008 * R()) * (1.05 - 0.4 * f),
          e = r1();
        S.add(
          x,
          y,
          z,
          x + (dx * m + r1() * 0.85) * L,
          y + (dy * m + e * 0.6 - 0.2) * L,
          z + (dz * m + r1() * 0.85) * L,
          wk,
          wk * 0.6,
          0,
          tn,
          loc + 0.28 * e,
          T.sl,
        );
      }
    }
  }
  return { S, O, limbs, dens, rad, seed };
}
function blur(A, w, h, r) {
  const T = new Float32Array(A.length),
    k = 1 / (2 * r + 1);
  for (const [S, D, n, m, a, b] of [
    [A, T, w, h, 1, w],
    [T, A, h, w, w, 1],
  ])
    for (let j = 0; j < m; j++) {
      let s = 0;
      const o = j * b;
      for (let i = 0; i < r && i < n; i++) s += S[o + i * a];
      for (let i = 0; i < n; i++) {
        if (i + r < n) s += S[o + (i + r) * a];
        if (i > r) s -= S[o + (i - r - 1) * a];
        D[o + i * a] = s * k;
      }
    }
  return A;
}
function bark(K, G) {
  const { B, NC, ext } = K,
    { O, rad } = G,
    N = TW * TH,
    tx = (2 * ext) / TW,
    ph = rng(G.seed + 5)() * 9;
  for (let y = 0; y < TH; y++) {
    const yy = Y1 - ((y + 0.5) / TH) * (Y1 - Y0);
    if (yy > O.top) continue;
    const c = O.cx(yy),
      r = rad(yy);
    if (r < tx * 1.2) continue;
    const xb = Math.min(TW - 1, ((c + r + ext) / tx) | 0);
    for (let x = Math.max(0, ((c - r + ext) / tx) | 0); x <= xb; x++) {
      const b = (N + y * TW + x) * NC;
      if (!B[b] || B[b + 5] < 0.6) continue;
      const f = ((x + 0.5) * tx - ext - c) / r;
      const u = f * 7 + ph + 1.2 * Math.sin(yy * 35 + ph),
        k = Math.floor(u / 6.28 + 0.25),
        row = yy * 14 + k * 0.37,
        e = row - Math.floor(row);
      const hv = ((Math.imul(k * 73 + Math.floor(row) * 151 + G.seed, 2654435761) >>> 8) & 255) / 255;
      const pl = sat(
        ss(-0.9, 0.3, Math.sin(u) + 0.5 * Math.sin(yy * 140 + f * 4 + ph)) *
          (0.65 + 0.7 * hv) *
          (0.3 + 0.7 * ss(0, 0.25, Math.min(e, 1 - e) * 2)),
      );
      const lit = sat(0.75 - 0.8 * f) * (0.05 + 1.35 * pl) * (0.8 + 0.4 * sat(B[b + 1] * 1.6));
      B[b + 1] = B[b + 2] = sat(lit * 1.45);
      B[b + 3] = sat(0.05 + 1.05 * pl * (1 - 0.35 * Math.abs(f)));
      B[b + 4] = pl;
      B[b + 5] = 0.75 + 0.22 * sat(lit);
    }
  }
}
function spire(M, off, K, G, P) {
  const { NC, ext } = K,
    O = G.O,
    gw = TW / 4,
    gh = TH / 4,
    gn = gw * gh,
    F = [0, 1, 2, 3, 4].map(() => new Float32Array(gn)),
    mn = [0, 0, 0];
  let ws = 0;
  for (let y = 0; y < TH; y += 2)
    for (let x = 0; x < TW; x += 2) {
      const o = off + (y * TW + x) * NC,
        c = (M[o] * (1 - sat(M[o + 5] * 2))) / 4;
      if (c <= 0) continue;
      const k = (y >> 2) * gw + (x >> 2);
      F[0][k] += c;
      for (let q = 1; q < 5; q++) F[q][k] += M[o + q] * c;
      mn[1] += M[o + 1] * c;
      mn[2] += M[o + 2] * c;
      ws += c;
    }
  mn[1] /= ws || 1;
  mn[2] /= ws || 1;
  for (const f of F) blur(f, gw, gh, 1);
  for (let j = 0; j < gh; j++) {
    const yy = Y1 - ((j + 0.5) / gh) * (Y1 - Y0),
      s = (O.top - yy) / O.len;
    if (s < 0 || s > 1.1) continue;
    const cx = O.cx(yy),
      yq = Math.max(yy, O.base + 0.08),
      rl = Math.max(0.01, ((O.reach(yq, Math.PI) + O.reach(yq, 0)) / 2) * P.farw);
    for (let i = 0; i < gw; i++) {
      const k = j * gw + i,
        nb = F[0][k];
      if (nb < 0.01) continue;
      const f = clamp((((i + 0.5) / gw) * 2 * ext - ext - cx) / rl, -1.3, 1.3),
        g = 1 - 0.6 * f + 0.2 * (0.5 - s);
      const a = P.far * sat(nb * 3) * (1 - ss(0.7, 1.2, Math.abs(f)));
      for (let q = 0; q < 16; q++) {
        const o = off + ((j * 4 + (q >> 2)) * TW + i * 4 + (q & 3)) * NC,
          c = sat(M[o] * P.fgain),
          t = c + a * (1 - c);
        if (t < 0.01) continue;
        const w = c / t;
        for (let ch = 1; ch < 5; ch++) {
          const v = mix(F[ch][k] / nb, M[o + ch], w);
          M[o + ch] = ch < 3 ? sat(mix(v, mn[ch] * g, 0.35)) : v;
        }
        M[o + 5] *= w;
        M[o] = t;
      }
    }
  }
}
export function bakeLarch(sp, seed, sunEl, P = LG) {
  const G = growLarch(sp, seed, P);
  const K = bake(G.S, G.O, sunEl, { ...P, target: P.tgt * G.dens * G.O.A });
  bark(K, G);
  return { ...K, O: G.O, n: G.S.n, nl: G.limbs.length, far: (M, off) => spire(M, off, K, G, P) };
}
