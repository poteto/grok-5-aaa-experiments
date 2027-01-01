import { noise, clamp, sat, mix, sstep, TAU } from './util.js';
import { sheet, nub, tube } from './emit.js';
import { detail } from './massive.js';
import { PAT } from './species.js';

let FC = new Float64Array(2 * 256),
  FS = new Float32Array(3 * 256),
  PC = new Float64Array(8 * 256),
  PR = new Float64Array(8 * 64);
const A = new Float64Array(4);

function growFront(na, a0, a1, closed, limit, rng, rough, steps = 14) {
  const n = closed ? na : na + 1;
  if (FC.length < 2 * n) {
    FC = new Float64Array(4 * n);
    FS = new Float32Array(6 * n);
  }
  const r = new Float32Array(n),
    lim = FS.subarray(0, n),
    v = FS.subarray(n, 2 * n),
    tmp = FS.subarray(2 * n, 3 * n);
  const ph = rng.range(0, 100);
  let mx = 0;
  for (let i = 0; i < n; i++) {
    const a = a0 + ((a1 - a0) * i) / na;
    FC[i] = Math.cos(a);
    FC[n + i] = Math.sin(a);
    lim[i] = limit(a);
    mx = Math.max(mx, lim[i]);
    r[i] = Math.min(lim[i], 0.02);
  }
  const sp = (mx / steps) * 1.25,
    sd = sp + 1e-5,
    wrap = closed && n >= 3;
  for (let t = 0; t < steps; t++) {
    for (let i = 0; i < n; i++) {
      const x = FC[i] * r[i],
        z = FC[n + i] * r[i];
      let im, ip, im2, ip2;
      if (wrap) {
        im = i ? i - 1 : n - 1;
        ip = i + 1 < n ? i + 1 : 0;
        im2 = i >= 3 ? i - 3 : i + n - 3;
        ip2 = i + 3 < n ? i + 3 : i + 3 - n;
      } else if (closed) {
        im = (i + n - 1) % n;
        ip = (i + 1) % n;
        im2 = (i + n - 3) % n;
        ip2 = (i + 3) % n;
      } else {
        im = i ? i - 1 : 0;
        ip = i + 1 < n ? i + 1 : n - 1;
        im2 = i >= 3 ? i - 3 : 0;
        ip2 = i + 3 < n ? i + 3 : n - 1;
      }
      const lead = (r[i] - 0.25 * (r[im] + r[ip] + r[im2] + r[ip2])) / sd;
      v[i] =
        sp *
        clamp(
          1 +
            rough *
              (1.6 * noise(x * 5 + ph, z * 5, 0.3) + 0.9 * noise(x * 16, z * 16 + ph, 2.1) + 0.5 * clamp(lead, -1, 1)),
          0.3,
          1.8,
        );
    }
    for (let i = 0; i < n; i++) {
      const im = i ? i - 1 : closed ? n - 1 : 0,
        ip = i + 1 < n ? i + 1 : closed ? 0 : n - 1;
      tmp[i] = Math.min(lim[i], r[i] + mix(v[i], 0.5 * (v[im] + v[ip]), 0.35));
    }
    r.set(tmp);
  }
  return r;
}

function plate(M, s, o) {
  const { na, nr, a0 = 0, a1 = TAU, rad, cu = 0, cv = 0, surf, thick, attr, r0 = 0, under = true } = o;
  const closed = a1 - a0 >= TAU - 1e-6,
    n = closed ? na : na + 1;
  if (PC.length < 8 * n) PC = new Float64Array(16 * n);
  if (PR.length < 8 * (nr + 1)) PR = new Float64Array(16 * (nr + 1));
  const cols = PC,
    rowsT = PR,
    bare = M.bare,
    warp = o.warp,
    bump = o.bump;
  for (let i = 0; i < n; i++) {
    const a = a0 + ((a1 - a0) * i) / na;
    cols[i * 8] = Math.cos(a);
    cols[i * 8 + 1] = Math.sin(a);
    if (o.col) o.col(a, cols, i * 8);
  }
  const side = (sgn, rows) => {
    for (let j = 0; j <= rows; j++) {
      const f0 = j / rows,
        f = sgn > 0 ? (o.even ? f0 : 1 - Math.pow(1 - f0, 1.25)) : f0;
      rowsT[j * 8] = f;
      if (o.row) o.row(f, rowsT, j * 8, sgn);
    }
    const lipK = sgn > 0 ? (o.lipTop ?? o.lip ?? 0.3) : (o.lip ?? 0.3);
    return sheet(
      M,
      s,
      na,
      rows,
      (i, j, a, _f, out) => {
        const ro = j * 8,
          co = i * 8,
          f = rowsT[ro],
          ii = i;
        const R = rad[ii],
          r = r0 + (R - r0) * f;
        const x = cu + cols[co] * r,
          z = cv + cols[co + 1] * r;
        const th = thick(f, a, ii, co, ro) * (j === rows ? lipK : 1);
        out[0] = x;
        out[1] = surf(f, a, x, z, ii, co, ro) + sgn * th * 0.5 + (sgn > 0 && bump ? bump(f, x, z, a, co, ro) : 0);
        out[2] = z;
        if (warp) warp(f, a, out);
        if (bare) return;
        attr(f, a, x, z, sgn, A, ii, co, ro);
        out[5] = A[0];
        out[6] = A[1];
        out[7] = A[2];
        out[8] = A[3];
      },
      sgn < 0,
      a0,
      a1,
      closed && r0 === 0,
    );
  };
  M.extra = 0.5;
  const top = side(1, nr);
  if (!under) {
    M.extra = 0;
    return top;
  }
  const nur = Math.max(2, Math.ceil(nr / 2));
  const m0 = M.mat,
    u0 = M.uvs;
  if (o.underMat) {
    M.mat = o.underMat[0];
    M.uvs = o.underMat[1];
  }
  const bot = side(-1, nur);
  if (bare) {
    M.extra = 0;
    M.mat = m0;
    M.uvs = u0;
    return top;
  }
  if (o.rimMat) {
    M.mat = o.rimMat[0];
    M.uvs = o.rimMat[1];
  }
  const v0 = M.nv,
    i0 = M.ni;
  const F = M.F;
  const t0 = top.id(0, nr),
    b0 = bot.id(0, nur);
  for (let i = 0; i < n; i++) {
    for (let q = 0; q < 2; q++) {
      const src = (q ? b0 : t0) + i,
        p = src * 8,
        b = src * 32;
      M.v(
        F[p],
        F[p + 1],
        F[p + 2],
        0,
        1,
        0,
        (i / na) * 2,
        q ? 0.01 : 0,
        M.U[b + 20] / 255,
        M.U[b + 21] / 255,
        M.U[b + 22] / 255,
        M.U[b + 23] / 255,
      );
    }
  }
  for (let i = 0; i < na; i++) {
    const a = v0 + i * 2,
      b = v0 + ((i + 1) % n) * 2;
    M.tri(a, b, b + 1);
    M.tri(a, b + 1, a + 1);
  }
  M.finish(v0, i0);
  M.extra = 0;
  M.mat = m0;
  M.uvs = u0;
  const S = M.S;
  for (let i = 0; i < n; i++)
    for (let q = 0; q < 2; q++) {
      const r = (v0 + i * 2 + q) * 32 + 12,
        f = ((q ? b0 : t0) + i) * 32 + 12;
      let x = S[r] + S[f] * 0.8,
        y = S[r + 1] + S[f + 1] * 0.8,
        z = S[r + 2] + S[f + 2] * 0.8;
      const l = Math.hypot(x, y, z) || 1;
      M.setN((r - 12) / 32, x / l, y / l, z / l);
    }
  return top;
}

const Q6 = new Float64Array(8);
function lathe(M, s, na, rows, fn) {
  return sheet(M, s, na, rows, (i, j, a, _f, out) => {
    fn(i % na, j, a, Q6);
    out[0] = Q6[0];
    out[1] = Q6[1];
    out[2] = Q6[2];
    out[3] = 0;
    out[4] = 0;
    out[5] = Q6[3];
    out[6] = Q6[4];
    out[7] = Q6[5];
    out[8] = Q6[6];
  });
}

export function growTable(M, s, F, rng) {
  const e = detail(s),
    R = s.rmean;
  const lod = e < 0.022 ? 0 : e < 0.04 ? 1 : e < 0.07 ? 2 : 3;
  const na = clamp(Math.round((TAU * R) / e / 4) * 4, 36, 112),
    nr = clamp(Math.round(R / (e * 1.1)), 7, 18);
  const ph = rng.range(0, 100),
    old = sstep(0.5, 1.0, s.life);
  const habit = rng.int(0, 2);
  const nl = rng.int(5, 9),
    lobes = [],
    depth = rng.range(0.1, 0.2),
    elong = rng.range(0.0, 0.2),
    ea = rng.range(0, TAU);
  let acc = 0;
  for (let q = 0; q < nl; q++) {
    const w = rng.range(0.6, 1.5);
    lobes.push([acc, w, rng.range(0.5, 1.2)]);
    acc += w;
  }
  const rot = rng.range(0, TAU);
  const notchAt = (a) => {
    const t = (((((a - rot) / TAU) % 1) + 1) % 1) * acc;
    let qi = 0;
    for (let q = 0; q < nl; q++) if (t >= lobes[q][0]) qi = q;
    const L = lobes[qi],
      w = (t - L[0]) / L[1];
    const d = w < 0.5 ? L[2] : lobes[(qi + 1) % nl][2];
    return (1 - Math.sqrt(Math.max(0, 1 - (2 * w - 1) ** 2))) * d;
  };
  const lim = (a) =>
    s.r(a) *
    (1 - elong * (0.5 + 0.5 * Math.cos(2 * (a - ea)))) *
    (1 - depth * notchAt(a)) *
    (1.04 -
      0.1 * (0.5 + 0.5 * noise(Math.cos(a) * 3 + ph, Math.sin(a) * 3, 3)) -
      0.04 * (0.5 + 0.5 * noise(Math.cos(a) * 9, Math.sin(a) * 9 + ph, 5)));
  const rad = growFront(na, 0, TAU, true, lim, rng, 0.25, 24);
  for (let i = 0; i < na; i++) rad[i] = mix(rad[i], lim((i / na) * TAU), 0.6);
  let cu = 0,
    cv = 0;
  for (let i = 0; i < na; i++) {
    const a = (i / na) * TAU;
    cu += (Math.cos(a) * rad[i]) / na;
    cv += (Math.sin(a) * rad[i]) / na;
  }
  cu *= 2;
  cv *= 2;
  {
    const l = Math.hypot(cu, cv),
      k = Math.min(1, (R * 0.2) / (l || 1));
    cu *= k;
    cv *= k;
  }
  const rr = new Float32Array(na);
  const radAt0 = (a) => {
    let fi = (a / TAU) * na;
    fi -= Math.floor(fi / na) * na;
    const i = Math.min(na - 1, fi | 0);
    return mix(rad[i], rad[(i + 1) % na], fi - i);
  };
  let rLo = Infinity,
    rHi = 0;
  for (let i = 0; i < na; i++) {
    rLo = Math.min(rLo, rad[i]);
    rHi = Math.max(rHi, rad[i]);
  }
  const lo2 = rLo > 1e-6 ? (rLo * 0.999999) ** 2 : -1,
    hi2 = (rHi * 1.000001) ** 2 + 1e-12;
  for (let i = 0; i < na; i++) {
    const a = (i / na) * TAU,
      ca = Math.cos(a),
      sa = Math.sin(a);
    let lo = 0,
      hi = s.rmax * 1.5;
    for (let it = 0; it < 16; it++) {
      const m = (lo + hi) / 2,
        x = cu + ca * m,
        z = cv + sa * m,
        d2 = x * x + z * z;
      if (d2 < lo2) lo = m;
      else if (d2 > hi2 || Math.hypot(x, z) > radAt0(Math.atan2(z, x))) hi = m;
      else lo = m;
    }
    rr[i] = lo;
  }
  const radAt = (a) => {
    let fi = (a / TAU) * na;
    fi -= Math.floor(fi / na) * na;
    const i = Math.min(na - 1, fi | 0);
    return mix(rr[i], rr[(i + 1) % na], fi - i);
  };
  const dish = [rng.range(0.0, 0.02), rng.range(0.02, 0.05), rng.range(-0.03, -0.01)][habit];
  const tiltA = rng.range(0, TAU),
    tilt = rng.range(0.0, 0.04),
    tcx = Math.cos(tiltA) * tilt,
    tcz = Math.sin(tiltA) * tilt;
  const wav = rng.range(0.012, 0.024);
  const lift = s.lift;
  const lip = clamp(0.008 + R * 0.016, 0.014, 0.03) * rng.range(0.9, 1.15) + (lod > 1 ? 0.006 : 0);
  const span = Math.min(R, 1.1);
  const rise = clamp(Math.min(0.5 * R, s.hmax - 0.1) - lift, 0, 0.06);
  const tall = lift + rise;
  const surf = (f, x, z) =>
    rise +
    lip * 0.7 +
    dish * f * f * span * 1.4 +
    x * tcx +
    z * tcz +
    wav * (noise(x * 1.8 + ph, z * 1.8, 1) + 0.4 * noise(x * 4, z * 4 + ph, 6)) * (0.4 + 0.8 * f);
  const cf = Math.min(6, 0.3 / e);
  const clump = (x, z) => noise(x * cf + ph, z * cf, 3.3) * 0.8 + noise(x * 2.6, z * 2.6 + ph, 8.1) * 0.6;
  const bumpK = (0.012 + 0.004 * lod) * (habit === 2 ? 1.3 : 1);
  const topOf = (f, x, z, c) => surf(f, x, z) + lip * 0.7 + 0.015 * (1 - f) + bumpK * c * (1 - sstep(0.8, 1, f));
  const foot = clamp(R * rng.range(0.14, 0.18), 0.08, 0.22);
  const fu = cu * 0.4,
    fv = cv * 0.4;
  const gnd = (x, z) => clamp(s.ground(x, z), -lift - 0.2, rise - 0.05);
  const deep = Math.min(tall * 0.7, R * rng.range(0.22, 0.3));
  const under = (w, x, z) => surf(1 - w, x, z) - lip * 1.1 - 0.02 - deep * Math.pow(w, 2.5);
  const nUnder = [10, 9, 8, 6][lod],
    nLip = lod < 2 ? 2 : 1;
  const rows = nr + nLip + nUnder;
  const nrib = rng.int(9, 13),
    nb = rng.int(3, 5);
  M.uvs = rng.range(0.9, 1.15) / (lod === 0 ? 0.45 : 0.6 + 0.1 * lod);
  M.extra = 0.5;
  const scar = old > 0.3 && rng.chance(0.35),
    scarA = rng.range(0, TAU);
  const scx = Math.cos(scarA) * R * 0.55,
    scz = Math.sin(scarA) * R * 0.55;
  const deadAt = (x, z) =>
    scar
      ? 0.75 *
        (1 - sstep(0.5, 1.1, Math.hypot(x - cu - scx, z - cv - scz) / (R * 0.35) + 0.5 * noise(x * 6 + ph, z * 6, 5)))
      : 0;
  const TC = new Float64Array(na * 8),
    TF = new Float64Array(nr + 1),
    aoT = [0.55, 0.6, 0.7, 0.85][lod],
    bare = M.bare;
  for (let j = 0; j <= nr; j++) TF[j] = 1 - Math.pow(1 - j / nr, 1.2);
  for (let i = 0; i < na; i++) {
    const a = 0 + ((TAU - 0) * i) / na,
      ca = Math.cos(a),
      sa = Math.sin(a),
      r1 = rr[i],
      ex = cu + ca * r1,
      ez = cv + sa * r1,
      o = i * 8;
    TC[o] = ca;
    TC[o + 1] = sa;
    TC[o + 2] = surf(1, ex, ez);
    TC[o + 3] = clump(ex, ez);
    TC[o + 4] = Math.sin(a * nrib + 2 * noise(ca * 2, sa * 2, ph));
    TC[o + 5] = gnd(fu + ca * foot, fv + sa * foot);
    TC[o + 6] = Math.cos(a * nb + ph + 1.5 * noise(ca * 1.5, sa * 1.5, 4));
  }
  lathe(M, s, na, rows, (i, j, a, O) => {
    const o = i * 8,
      ca = TC[o],
      sa = TC[o + 1],
      r1 = rr[i];
    const ex = cu + ca * r1,
      ez = cv + sa * r1,
      ey = TC[o + 2];
    const cl = TC[o + 3];
    if (j <= nr) {
      const f = TF[j],
        r = (r1 - lip * 0.5) * f,
        x = cu + ca * r,
        z = cv + sa * r,
        c = clump(x, z);
      O[0] = x;
      O[1] = topOf(f, x, z, c);
      O[2] = z;
      if (bare) return;
      O[3] = clamp(aoT + 0.12 * f + c * 0.25, 0.3, 1);
      O[4] = 0.2 * sstep(0.88, 1, f);
      O[5] = deadAt(x, z);
      O[6] = sat(0.45 + c * 0.8);
    } else if (j <= nr + nLip) {
      const t = (j - nr) / (nLip + 1),
        an = t * Math.PI,
        r = r1 - lip * 0.5 + Math.sin(an) * lip * (0.9 + 0.4 * cl);
      O[0] = cu + ca * r;
      O[1] = ey + Math.cos(an) * lip * 0.9 - lip * 0.1;
      O[2] = ez;
      if (bare) return;
      O[3] = mix(0.9, 0.5, t);
      O[4] = 0.25 * (1 - t);
      O[5] = deadAt(ex, ez) * 0.8;
      O[6] = sat(0.4 + cl);
    } else {
      const t = (j - nr - nLip) / nUnder;
      const rib = TC[o + 4],
        gb = TC[o + 5];
      const w = Math.min(1, t / 0.62),
        v = sat((t - 0.62) / 0.38);
      const bk = TC[o + 6];
      const kink = 1 + 0.15 * noise(ca * 2.2 + ph, t * 4 + sa * 2.2, 2.2) + 0.2 * bk * v;
      const ox = mix(cu, fu, w),
        oz = mix(cv, fv, w);
      const r = mix(r1 - lip * 0.8, foot * kink, w) + foot * 0.6 * v * v;
      const x = ox + ca * r,
        z = oz + sa * r;
      const yTop = under(w, x, z) + 0.012 * rib * sstep(0, 0.3, w) * (1 - v);
      const yBot = Math.min(gb, yTop - 0.03) - 0.1;
      O[0] = x;
      O[2] = z;
      O[1] = mix(yTop, yBot, v);
      O[3] = clamp(mix(0.4, 0.22, sstep(0, 0.55, t)) + 0.08 * rib * (1 - v), 0.22, 1);
      O[4] = 0;
      O[5] = 0.1 + 0.25 * sstep(0.5, 0.9, t);
      O[6] = sat(0.5 + 0.4 * rib);
    }
  });
  M.extra = 0;
  const mat1 = M.mat,
    uv1 = M.uvs;
  if (lod <= 2) {
    M.mat = PAT.DEAD;
    M.uvs = 1 / 0.35;
    const nL = [11, 8, 6][lod],
      P5 = new Float32Array(15),
      R5 = new Float32Array(5);
    for (let q = 0; q < nL; q++) {
      const a = ((q + rng.sym(0.35)) / nL) * TAU,
        r1 = radAt(a),
        end = rng.range(0.55, 0.85);
      const rad = rng.range(0.022, 0.034) * (0.7 + R * 0.5),
        bendA = rng.sym(0.3);
      const ca = Math.cos(a + bendA * 0.2),
        sa = Math.sin(a + bendA * 0.2);
      const gb0 = gnd(fu + ca * foot, fv + sa * foot) - 0.05;
      const wEnd = clamp((r1 - lip - r1 * end) / Math.max(0.05, r1 - lip - foot), 0, 1);
      for (let k = 0; k < 5; k++) {
        const wk = mix(1, wEnd, Math.max(0, (k - 1) / 3)),
          r = k === 0 ? foot * 1.2 : mix(r1 - lip * 0.8, foot, wk);
        const x = mix(cu, fu, wk) + ca * r,
          z = mix(cv, fv, wk) + sa * r,
          yU = under(wk, x, z);
        P5[k * 3] = x;
        P5[k * 3 + 2] = z;
        P5[k * 3 + 1] = k === 0 ? Math.min(gb0, yU - 0.03) : yU + (k === 4 ? rad : -rad * 0.1);
        R5[k] = rad * (1.3 - 0.2 * k);
      }
      tube(
        M,
        s,
        P5,
        R5,
        5,
        lod < 2 ? 6 : 4,
        (k, A) => {
          A[0] = 0.3 + 0.04 * k;
          A[1] = 0;
          A[2] = k < 2 ? 0.6 : 0.3;
          A[3] = 0.5;
        },
        0,
        1.3,
        a,
        0.1,
      );
    }
    M.mat = mat1;
    M.uvs = uv1;
  }
  if (lod <= 2) {
    const mat0 = M.mat,
      uv0 = M.uvs;
    M.mat = PAT.SCALE;
    M.uvs = 1 / 0.16;
    M.canopy = [0.55, 0.65, 0.75][lod];
    const area = Math.PI * R * R * 0.7;
    const sp = Math.max([0.021, 0.034, 0.055][lod], e * 1.1, Math.sqrt(area / [2000, 800, 260][lod]));
    const br = Math.min(sp * 0.48, [0.014, 0.022, 0.034][lod]),
      tall = rng.range(0.85, 1.2) * (habit === 1 ? 1.2 : 1);
    const n = Math.ceil((s.rmax + 0.3) / (sp * 0.86));
    let rrMax = 0;
    for (let i = 0; i < na; i++) rrMax = Math.max(rrMax, rr[i]);
    const fMax = lod === 0 ? 0.97 : 0.95,
      far2 = (rrMax * fMax * 1.000001) ** 2 + 1e-12,
      aoB = [0.48, 0.55, 0.65][lod];
    for (let gi = -n; gi <= n; gi++)
      for (let gj = -n; gj <= n; gj++) {
        const u = (gi + (gj & 1) * 0.5 + rng.sym(0.4)) * sp,
          v = (gj * 0.866 + rng.sym(0.4)) * sp;
        if (u * u + v * v > far2) continue;
        const a = Math.atan2(v, u),
          f = Math.hypot(u, v) / radAt(a);
        if (f > fMax) continue;
        const x = cu + u,
          z = cv + v;
        if (deadAt(x, z) > 0.45) continue;
        const c = clump(x, z);
        if (lod === 2 && c < -0.25) continue;
        const y = topOf(f, x, z, c) - 0.012;
        const len =
          (0.015 + br * (lod < 2 ? 1.1 : 0.8)) *
          tall *
          rng.range(0.8, 1.2) *
          clamp(1 + 0.3 * c, 0.8, 1.25) *
          mix(1, 0.7, sstep(0.85, 1, f));
        const ln = 0.1 + 1.8 * f ** 6,
          dx = Math.cos(a) * ln + rng.sym(0.25),
          dz = Math.sin(a) * ln + rng.sym(0.25);
        const tp = (0.12 + 0.2 * sat(c + 0.3)) * rng.range(0.6, 1.2);
        nub(
          M,
          s,
          x,
          y,
          z,
          dx,
          1,
          dz,
          len,
          br * rng.range(0.85, 1.2),
          aoB,
          lod > 1 ? tp * 0.6 : tp,
          sat(0.5 + c * 0.8 + rng.sym(0.3)),
        );
      }
    M.mat = mat0;
    M.uvs = uv0;
    M.canopy = 0;
  }
  return { H: 0.1 + rise, foot };
}

const SHELF = [
  {
    mat: PAT.TUFT,
    tile: 0.45,
    th: 0.08,
    lip: 0.034,
    rise: [0.12, 0.32],
    span: [2.0, 2.9],
    ruf: 0.5,
    lobe: 0.35,
    knob: 0.022,
    tiers: 0.6,
    reach: 1.05,
  },
  {
    mat: PAT.KNOB,
    tile: 0.26,
    th: 0.09,
    lip: 0.038,
    rise: [0.12, 0.4],
    span: [2.2, 3.4],
    ruf: 0.6,
    lobe: 0.35,
    knob: 0.035,
    tiers: 0.8,
    reach: 1.0,
  },
  {
    mat: PAT.RIB,
    tile: 0.24,
    th: 0.065,
    lip: 0.025,
    rise: [0.22, 0.42],
    span: [2.2, 3.0],
    ruf: 0.85,
    lobe: 0.35,
    knob: 0.014,
    tiers: 0.75,
    reach: 0.95,
  },
  {
    mat: PAT.NODULE,
    tile: 0.24,
    th: 0.085,
    lip: 0.036,
    rise: [0.12, 0.35],
    span: [2.0, 3.0],
    ruf: 0.5,
    lobe: 0.33,
    knob: 0.025,
    tiers: 0.7,
    reach: 0.9,
  },
];

export function growShelf(M, s, F, rng) {
  const e = detail(s),
    R = s.rmax;
  const oa = s.fx,
    ox = Math.cos(oa),
    oz = Math.sin(oa);
  const wall = (hh, sd) => {
    const j = clamp(Math.round(hh / 0.07) + 2, 0, 7),
      i = clamp(Math.round(sd / 0.08 + 4.5), 0, 9);
    return s.gnd[j * 10 + i];
  };
  const lod = e < 0.025 ? 0 : e < 0.05 ? 1 : e < 0.08 ? 2 : 3;
  const pick = rng.next(),
    kind = lod > 1 ? (pick < 0.2 ? 0 : pick < 0.65 ? 1 : 2) : pick < 0.15 ? 0 : pick < 0.4 ? 1 : pick < 0.8 ? 2 : 3,
    K = SHELF[kind];
  const tiers = clamp(1 + Math.floor((0.2 + s.life * 4) * rng.range(0.5, 1.2) * K.tiers), 1, 3);
  const old = sstep(0.4, 0.9, s.life);
  const th = K.th * rng.range(0.8, 1.25) * clamp(R / 0.3, 0.7, 1.3),
    ruffle = K.ruf * rng.range(0.7, 1.3);
  const mat0 = M.mat,
    uv0 = M.uvs;
  M.mat = kind === 1 && rng.chance(0.5) ? PAT.RIDGE : K.mat;
  M.uvs = rng.range(0.85, 1.2) / (M.mat === PAT.RIDGE ? 0.2 : K.tile);
  const matK = M.mat,
    uvK = M.uvs;
  const P = new Float32Array(9),
    Rr = new Float32Array(3);
  const fingerH = rng.range(0.05, 0.1);
  let top = 0.05;
  const used = [];
  for (let t = 0; t < tiers; t++) {
    let hh = 0,
      sd = 0;
    if (t) {
      let ok = false;
      for (let tries = 0; tries < 6 && !ok; tries++) {
        hh = rng.range(-0.12, 0.32);
        sd = rng.sym(Math.min(0.32, R * 0.9));
        ok =
          Math.abs(wall(hh, sd)) < 0.25 &&
          used.every(([a, b]) => Math.abs(a - hh) > 0.11 || Math.abs(b - sd) > R * 0.9);
      }
      if (!ok) continue;
    }
    let w0 = wall(hh, sd);
    if (w0 > 1) w0 = 0;
    used.push([hh, sd]);
    const span = rng.range(K.span[0], K.span[1]),
      mid = oa + rng.sym(0.35);
    const k = t === 0 ? 1 : rng.range(0.5, 0.9);
    const reach = clamp(R * k * 1.1 * K.reach, 0.12, 0.52);
    const na = clamp(Math.round((span * reach) / (e * 1.1)), 10, 48),
      nr = clamp(Math.round(reach / (e * 1.2)), 3, 11);
    const back = 0.08;
    const d0 = w0 - back;
    const cu = ox * d0 - oz * sd,
      cv = oz * d0 + ox * sd;
    const a0 = mid - span / 2,
      a1 = mid + span / 2;
    const ph = rng.range(0, 100),
      nl = rng.range(1.5, 4.5),
      skew = rng.sym(0.25),
      lobe = K.lobe * rng.range(0.5, 1.0);
    const lim = (a) => {
      const w = (a - mid) / (span / 2),
        ws = clamp(w - skew * (1 - w * w), -1, 1);
      const room = t === 0 ? Math.max(s.r(a), reach * 0.75) : reach;
      const cut = sat(0.5 + 0.9 * noise(w * nl + ph, 3.3, ph) + 0.3 * noise(w * nl * 3, 7.1, ph));
      return Math.max(0.04, Math.min(reach, room) * (1 - lobe * cut) * (1 - 0.55 * ws * ws) + back);
    };
    const rad = growFront(na, a0, a1, false, lim, rng, 0.5, 8);
    const rise = rng.range(K.rise[0], K.rise[1]);
    const n1 = rng.range(2.5, 6),
      n2 = Math.min(rng.range(7, 12), (na / span) * 1.4),
      A1 = rng.range(0.05, 0.11) * reach * ruffle,
      p1 = rng.range(0, 6),
      p2 = rng.range(0, 6),
      roll = rng.sym(0.15);
    const deadT = rng.chance(old * 0.35);
    const wl = wall(hh, sd - 0.16),
      wr = wall(hh, sd + 0.16);
    const sl = wl > 1 || wr > 1 ? 0 : clamp((wr - wl) / 0.32, -0.8, 0.8);
    const nfq = Math.min(14, 0.35 / e),
      knob = (x, z) => noise(x * nfq + ph, z * nfq, 4.4);
    const bf = Math.min(11, nr * 2);
    const band = (f, x, z) => Math.sin(f * bf + noise(x * 6, z * 6, ph) * 2.5);
    const nrib = Math.min(rng.range(10, 16), (na / span) * 1.5);
    const rib = (a, f) => Math.sin(a * nrib + p2 + 1.5 * noise(a * 2, f * 2, ph));
    const warp = (f, a, out) => {
      const lat = -(out[0] - cu) * oz + (out[2] - cv) * ox;
      const q = sl * lat * (1 - f * 0.7);
      out[0] += ox * q;
      out[2] += oz * q;
    };
    const endK = (a) => 1 - 0.7 * ((a - mid) / (span / 2)) ** 4;
    const surf = (f, a, x, z) =>
      hh +
      (rise + roll * (a - mid)) * f * reach * (0.3 + 0.7 * f) +
      A1 * (Math.sin(n1 * a + p1) * 0.6 + noise(a * 1.5 + ph, 1, 2) * 0.8) * f * f * endK(a) +
      A1 * 0.3 * Math.sin(n2 * a + p2) * f * f * f * endK(a) +
      0.01 * noise(x * 12, z * 12, ph);
    const thick = (f) => mix(th * 2.0, K.lip + Math.min(0.025, e * 0.35), Math.pow(f, 0.6));
    const relief = (f, a, x, z) =>
      kind === 2 ? rib(a, f) * 0.6 + band(f, x, z) * 0.4 : knob(x, z) + 0.4 * band(f, x, z);
    const bump = (f, x, z, a) => K.knob * (1 + 0.2 * lod) * relief(f, a, x, z) * (1 - f * f * f);
    let bd = 0,
      rb = 0,
      kn = 0;
    const sample = (f, a, x, z, sg) => {
      bd = band(f, x, z);
      if (kind === 2 || sg < 0) rb = rib(a, f);
      kn = kind === 2 ? rb * 0.6 + bd * 0.4 : knob(x, z) + 0.4 * bd;
    };
    plate(M, s, {
      na,
      nr,
      a0,
      a1,
      rad,
      cu,
      cv,
      r0: 0.005,
      lip: 0.7,
      warp,
      underMat: [PAT.NODULE, 1 / 0.2],
      rimMat: [PAT.SCALE, 1 / 0.14],
      col: (a, T, o) => {
        T[o + 2] = rise + roll * (a - mid);
        T[o + 3] = A1 * (Math.sin(n1 * a + p1) * 0.6 + noise(a * 1.5 + ph, 1, 2) * 0.8);
        T[o + 4] = endK(a);
        T[o + 5] = A1 * 0.3 * Math.sin(n2 * a + p2);
      },
      row: (f, T, o) => {
        T[o + 1] = thick(f);
        T[o + 2] = mix(kind === 2 ? 0.6 : 0.45, 1, sstep(0.05, 0.7, f));
        T[o + 3] = sstep(0.88, 1, f) * (kind === 2 ? 0.3 : 0.15);
      },
      surf: (f, a, x, z, ii, o) =>
        hh +
        PC[o + 2] * f * reach * (0.3 + 0.7 * f) +
        PC[o + 3] * f * f * PC[o + 4] +
        PC[o + 5] * f * f * f * PC[o + 4] +
        0.01 * noise(x * 12, z * 12, ph),
      thick: (f, a, ii, o, q) => PR[q + 1],
      bump: (f, x, z, a) => {
        sample(f, a, x, z, 1);
        return K.knob * (1 + 0.2 * lod) * kn * (1 - f * f * f);
      },
      attr: (f, a, x, z, sg, A, ii, o, q) => {
        if (sg < 0) sample(f, a, x, z, sg);
        A[0] =
          sg > 0
            ? clamp(PR[q + 2] + kn * 0.35, 0.3, 1)
            : clamp(mix(kind === 2 ? 0.55 : 0.4, 0.8, f) + rb * 0.12, 0.3, 1);
        A[1] = PR[q + 3];
        A[2] = deadT ? sstep(0.0, 0.3, noise(x * 5 + ph, z * 5, 2)) : 0;
        A[3] = sat(0.5 + 0.25 * bd + 0.7 * kn);
      },
    });
    if (lod < 3 && (kind === 0 || kind === 3 || (kind === 1 && lod < 2))) {
      M.mat = kind === 1 ? PAT.KNOB : PAT.SCALE;
      M.uvs = 1 / (kind === 1 ? 0.2 : 0.13);
      M.canopy = kind === 0 ? 0.75 : 0.55;
      const sp = Math.max([0.024, 0.05, 0, 0.036][kind], e * 1.2),
        O = [0, 0, 0];
      const cnt = Math.min([180, 70, 30][lod], Math.round((0.5 * span * reach * reach * 1.3) / (sp * sp)));
      for (let q = 0; q < cnt; q++) {
        const fi = rng.range(0.04, 0.96) * na,
          i = Math.min(na - 1, fi | 0),
          a = a0 + (span * fi) / na,
          rr = mix(rad[i], rad[i + 1], fi - i);
        const f = Math.sqrt(mix(0.1, 0.93, rng.next())),
          r = rr * f,
          ca = Math.cos(a),
          sa = Math.sin(a);
        const x = cu + ca * r,
          z = cv + sa * r;
        O[0] = x;
        O[1] = surf(f, a, x, z) + thick(f) * 0.45 + bump(f, x, z, a) - 0.008;
        O[2] = z;
        warp(f, a, O);
        const tone = rng.next(),
          ao = mix(0.45, 0.8, f);
        if (kind === 0) {
          if (lod > 1) break;
          nub(
            M,
            s,
            O[0],
            O[1],
            O[2],
            ca * f * 0.8 + rng.sym(0.25),
            1,
            sa * f * 0.8 + rng.sym(0.25),
            (0.014 + sp * 0.6) * rng.range(0.8, 1.2),
            Math.min(sp * 0.42, 0.016),
            ao + 0.1,
            0.2,
            tone,
            0.8,
          );
          continue;
        }
        const len = (kind === 1 ? 0.035 : fingerH) * rng.range(0.6, 1.3) * (1.1 - 0.5 * f * f),
          rad0 = kind === 1 ? 0.016 : Math.min(0.02, sp * 0.34) * rng.range(0.8, 1.2);
        const lx = ca * (0.3 + 0.7 * f) + rng.sym(0.3),
          lz = sa * (0.3 + 0.7 * f) + rng.sym(0.3);
        P[0] = O[0];
        P[1] = O[1];
        P[2] = O[2];
        P[3] = O[0] + lx * len * 0.5;
        P[4] = O[1] + len * 0.45;
        P[5] = O[2] + lz * len * 0.5;
        P[6] = P[3] + lx * len * 0.2;
        P[7] = P[4] + len * 0.5;
        P[8] = P[5] + lz * len * 0.2;
        Rr[0] = rad0 * 1.2;
        Rr[1] = rad0;
        Rr[2] = rad0 * 0.6;
        tube(
          M,
          s,
          P,
          Rr,
          3,
          lod ? 3 : 4,
          (m, A) => {
            A[0] = mix(ao, 1, m / 2);
            A[1] = m === 2 ? (kind === 1 ? 0.3 : 0.6 - 0.15 * lod) : 0;
            A[2] = 0;
            A[3] = tone;
          },
          kind === 1 ? 2 : 4,
          1,
          tone * 6,
          0,
        );
      }
      M.mat = matK;
      M.uvs = uvK;
      M.canopy = 0;
    }
    top = Math.max(top, hh + 0.05);
  }
  M.mat = mat0;
  M.uvs = uv0;
  return { H: top };
}

export function growWhorl(M, s, F, rng) {
  const e = detail(s),
    R = s.rmean;
  const n = clamp(2 + Math.floor(s.life * 3.5 * rng.range(0.8, 1.2)), 2, 5);
  let a = rng.range(0, TAU);
  const y = s.gnd[0] - 0.02 - R * 0.15;
  const dir = rng.chance(0.5) ? 1 : -1,
    H = Math.min(s.hmax, R * rng.range(0.45, 0.7));
  const old = sstep(0.4, 0.9, s.life),
    cup = rng.range(1.3, 1.9),
    fold = rng.range(0.8, 1.3);
  if (rng.chance(0.25)) M.mat = PAT.NODULE;
  const off = R * rng.range(0.1, 0.25),
    offA = rng.range(0, TAU);
  const shrink = rng.range(0.8, 0.9),
    step = H * rng.range(0.14, 0.2);
  for (let t = 0; t < n; t++) {
    const q = n > 1 ? t / (n - 1) : 0;
    const span = t === 0 ? rng.range(4.6, 6.0) : rng.range(3.2, 5.0),
      k = shrink ** t;
    const na = clamp(Math.round((span * R * k) / (e * 1.0)), 12, 60),
      nr = clamp(Math.round((R * k) / (e * 1.2)), 4, 10);
    const a0 = a,
      a1 = a + span;
    const oa2 = offA + q,
      cu = Math.cos(oa2) * off * q,
      cv = Math.sin(oa2) * off * q;
    const ph = rng.range(0, 50),
      nw = rng.int(3, 6),
      nl = rng.range(1.5, 3.5);
    const rad = growFront(
      na,
      a0,
      a1,
      false,
      (b) => {
        const w = (b - a0) / span,
          end = Math.max(0, Math.sin(Math.PI * w)) ** 0.45;
        const room = Math.max(0.03, s.r(b) - off * q * Math.cos(b - oa2));
        return Math.min(room, s.r(b) * k * (0.4 + 0.6 * end) * (0.86 + 0.14 * Math.sin(w * nl * 3.1 + ph)));
      },
      rng,
      0.4,
      8,
    );
    const y0 = y + step * t,
      hgt = H * 0.8 * (0.25 + 0.75 * k),
      lift = step * 0.8;
    const deadL = t === 0 && rng.chance(old * 0.5);
    const ribF = Math.min(16, (na / span) * 1.2),
      th0 = 0.04 + R * 0.06,
      th1 = clamp(e * 0.4, 0.016, 0.028);
    plate(M, s, {
      na,
      nr,
      a0,
      a1,
      rad,
      cu,
      cv,
      r0: 0.01 + R * 0.06 * (1 - q),
      lip: 0.7,
      col: (b, T, o) => {
        const w = (b - a0) / span,
          rb = Math.sin(b * ribF + ph);
        T[o + 2] = (dir > 0 ? w : 1 - w) * lift;
        T[o + 3] = 0.05 * R * fold * (Math.sin(b * nw + ph) + 0.6 * noise(b * 2, ph, 1));
        T[o + 4] = 0.008 * rb;
        T[o + 5] = 0.1 * rb;
        T[o + 6] = 0.6 + 0.4 * Math.sin(Math.PI * sat(w)) ** 0.3;
      },
      row: (f, T, o, sg) => {
        T[o + 1] = y0 + hgt * Math.pow(f, cup);
        T[o + 2] = mix(th0, th1, Math.pow(f, 0.6));
        T[o + 3] = mix(0.4, 1, sstep(0.05, 0.85, f)) * (sg > 0 ? 1 : 0.7);
        T[o + 4] = sstep(0.88, 1, f) * 0.4;
      },
      surf: (f, b, x, z, ii, o, q) => PR[q + 1] + PC[o + 2] * f + PC[o + 3] * f * f * f,
      bump: (f, x, z, b, o) => PC[o + 4] * (1 - f * f),
      thick: (f, b, ii, o, q) => PR[q + 2] * PC[o + 6],
      attr: (f, b, x, z, sg, A, ii, o, q) => {
        const band = Math.sin(f * 13 + ph + noise(x * 8, z * 8, ph) * 2);
        A[0] = clamp(PR[q + 3] + PC[o + 5], 0.3, 1);
        A[1] = PR[q + 4];
        A[2] = deadL ? sstep(0.1, 0.4, noise(x * 8 + ph, z * 8, 2)) : 0;
        A[3] = sat(0.4 + 0.3 * f + 0.25 * band + 0.4 * noise(x * 10, z * 10, ph));
      },
    });
    a += dir * rng.range(1.6, 3.0);
  }
  return { H };
}
