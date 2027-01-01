import { MAT, clamp, ss, n2, put, pack0, pack1, bond, poly, attr } from './quay-kit.js';
import { ashlar } from './quay-ashlar.js';
const face = (g, a, b, c, d, n) => poly(g, [a, b, c, d], n);
export function core(g, mat = MAT.MORTAR) {
  attr(g, mat ?? MAT.MORTAR, 0.5, 0.2, 0.3, 0.75, [0.95, 0.95, 0.95]);
}

const MAXG = 40;
const PX = new Float64Array(MAXG * MAXG * 3),
  AT = new Float64Array(MAXG * MAXG * 4);

export const STY = {
  sea: {
    mat: MAT.GRANITE,
    ch: 0.045,
    pillow: 0.008,
    rough: 0.016,
    chip: 0.85,
    chipS: 1.3,
    gap: 0.02,
    push: 0.06,
    tilt: 0.03,
    dep: 0.25,
    step: 0.55,
    vary: 0.14,
    cut: true,
  },
  wall: {
    mat: MAT.GRANITE,
    ch: 0.025,
    pillow: 0.005,
    rough: 0.01,
    chip: 0.6,
    chipS: 1.2,
    gap: 0.012,
    push: 0.025,
    tilt: 0.02,
    dep: 0.15,
    step: 0.65,
    vary: 0.09,
    cut: true,
  },
  fix: {
    mat: MAT.DRESSED,
    ch: 0.02,
    pillow: 0.003,
    rough: 0.003,
    chip: 0.12,
    gap: 0.01,
    push: 0.006,
    tilt: 0.004,
    dep: 0.12,
    step: 1.5,
    vary: 0.025,
    cut: true,
    tint: [1.22, 1.17, 1.1],
  },
  dmg: {
    mat: MAT.GRANITE,
    ch: 0.05,
    pillow: 0.015,
    rough: 0.025,
    chip: 1.7,
    gap: 0.026,
    push: 0.04,
    tilt: 0.025,
    dep: 0.2,
    step: 0.4,
    vary: 0.1,
    cut: true,
    tint: [0.93, 0.93, 0.93],
  },
  cope: {
    mat: MAT.DRESSED,
    ch: 0.06,
    pillow: 0.005,
    rough: 0.006,
    chip: 0.7,
    gap: 0.012,
    push: 0.006,
    tilt: 0.004,
    dep: 0.2,
    step: 0.7,
    vary: 0.06,
    wear: 0.45,
  },
  pave: {
    mat: MAT.DRESSED,
    ch: 0.016,
    pillow: -0.004,
    rough: 0.005,
    chip: 0.22,
    chipS: 0.6,
    gap: 0.01,
    push: 0.006,
    tilt: 0.005,
    dep: 0.11,
    step: 1.3,
    vary: 0.06,
    wear: 0.5,
  },
  tread: {
    mat: MAT.DRESSED,
    ch: 0.03,
    pillow: -0.008,
    rough: 0.004,
    chip: 0.6,
    gap: 0.01,
    push: 0.004,
    tilt: 0.004,
    dep: 0.1,
    step: 0.6,
    vary: 0.07,
    tint: [0.95, 0.95, 0.95],
    wear: 0.7,
  },
  rough: {
    mat: MAT.GRANITE,
    ch: 0.04,
    pillow: 0.008,
    rough: 0.018,
    chip: 0.8,
    gap: 0.018,
    push: 0.025,
    tilt: 0.015,
    dep: 0.16,
    step: 0.6,
    vary: 0.08,
    cut: true,
    tint: [0.85, 0.85, 0.85],
  },
  deep: {
    mat: MAT.GRANITE,
    ch: 0.035,
    pillow: 0.01,
    rough: 0,
    chip: 0,
    gap: 0.014,
    push: 0.02,
    tilt: 0.012,
    dep: 0.1,
    step: 99,
    vary: 0.08,
    cheap: true,
  },
};

export const LOD = { k: 0.4 };

function samples(len, ch, n, extra) {
  const a = [];
  for (const e of extra) if (e > ch + 0.03 && e < len - ch - 0.03 && a.every((q) => Math.abs(q - e) > 0.07)) a.push(e);
  for (let i = 1; i < n; i++) {
    const e = ch + ((len - 2 * ch) * i) / n;
    if (a.every((q) => Math.abs(q - e) > (len / n) * 0.45)) a.push(e);
  }
  a.sort((p, q) => p - q);
  return a.length > MAXG - 8 ? a.filter((_, i) => i % 2 === 0) : a;
}

export function stone(C, st, A, B, Cc, D, out, o = {}) {
  const L = globalThis.INVLOD;
  if (!L) return stone0(C, st, A, B, Cc, D, out, o);
  const v0 = C.g.nv,
    i0 = C.g.ni,
    r = stone0(C, st, A, B, Cc, D, out, o);
  L.quad(C.g, st, typeof st === 'string' ? STY[st] : st, A, B, Cc, D, out, o, v0, i0, L.grp);
  return r;
}
function stone0(C, st, A, B, Cc, D, out, o = {}) {
  const g = C.g,
    R = C.R,
    S = typeof st === 'string' ? STY[st] : st;
  let ux = (B[0] - A[0] + Cc[0] - D[0]) / 2,
    uy = (B[1] - A[1] + Cc[1] - D[1]) / 2,
    uz = (B[2] - A[2] + Cc[2] - D[2]) / 2;
  let vx = (D[0] - A[0] + Cc[0] - B[0]) / 2,
    vy = (D[1] - A[1] + Cc[1] - B[1]) / 2,
    vz = (D[2] - A[2] + Cc[2] - B[2]) / 2;
  let lu = Math.hypot(ux, uy, uz),
    lv = Math.hypot(vx, vy, vz);
  if (lu < 0.05 || lv < 0.05) return;
  let nx = uy * vz - uz * vy,
    ny = uz * vx - ux * vz,
    nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl;
  ny /= nl;
  nz /= nl;
  let flipw = false;
  if (nx * out[0] + ny * out[1] + nz * out[2] < 0) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
    flipw = true;
  }
  if (S.cut && !o.fixedCh && !(o.cheap ?? S.cheap))
    return ashlar(C, S, A, B, Cc, D, [nx, ny, nz], lu, lv, flipw, o, LOD.k);
  ux /= lu;
  uy /= lu;
  uz /= lu;
  vx /= lv;
  vy /= lv;
  vz /= lv;
  const bk = o.back || [-nx, -ny, -nz];
  const gap = (o.gap ?? S.gap) / 2,
    open = o.open || [0, 0, 0, 0];
  const dep = o.dep || [S.dep, S.dep, S.dep, S.dep];
  const g0 = open[3] ? 0 : gap,
    g1 = open[1] ? 0 : gap,
    h0 = open[0] ? 0 : gap,
    h1 = open[2] ? 0 : gap;
  const W = lu - g0 - g1,
    H = lv - h0 - h1;
  const cheap = o.cheap ?? S.cheap ?? false;
  const ch = o.fixedCh ? o.ch : Math.min((o.ch ?? S.ch) * R.r(0.8, 1.25), W * 0.2, H * 0.22);
  const tk = Math.min(1, 1.6 / lu),
    push = (o.push ?? 0) + (R() - 0.5) * S.push,
    tu = (R() - 0.5) * 2 * S.tilt * tk,
    tv = (R() - 0.5) * 2 * S.tilt;
  const seed = o.seed ?? R(),
    tone = 1 + (((seed * 7.31) % 1) - 0.5) * 2 * S.vary,
    warm = (((seed * 3.77) % 1) - 0.5) * 0.06,
    T = S.tint || [1, 1, 1],
    k = o.tone ?? 1;
  const p0 = pack0(o.mat ?? S.mat, seed),
    p1 = pack1(T[0] * tone * k * (1 + warm), T[1] * tone * k, T[2] * tone * k * (1 - warm));
  const ao0 = o.ao ?? 1,
    cav0 = o.cav ?? 0,
    w0 = o.wear ?? S.wear ?? 0.25;
  const off = R() * 60,
    off2 = R() * 60;
  const chips = [],
    eu = [],
    ev = [];
  const chipK = cheap ? 0 : (o.chip ?? S.chip) * (o.dmg ?? 1);
  const nc = R() < 0.35 - chipK * 0.2 ? 0 : Math.floor(chipK * 2 + R() * 1.3);
  const sc = clamp(Math.min(W, H) / 0.6, 0.6, 1.5) * (S.chipS ?? 1);
  const maxc = LOD.k < 0.3 ? 1 : LOD.k < 0.7 ? (chipK > 1.2 ? 4 : 2) : 5;
  for (let i = 0; i < nc && i < maxc; i++) {
    const r = R.r(0.06, 0.16) * sc * (0.8 + 0.3 * chipK);
    let cu,
      cv,
      ru = r,
      rv = r;
    if (R() < 0.45) {
      cu = R() < 0.5 ? 0 : W;
      cv = R() < 0.5 ? 0 : H;
      if (o.topChip) cv = H;
      ru = r * R.r(1.1, 2.0);
      rv = r * R.r(0.8, 1.4);
      eu.push(cu ? W - ru * 0.9 : ru * 0.9);
      ev.push(cv ? H - rv * 0.9 : rv * 0.9);
    } else {
      const side =
        o.topChip && R() < 0.75 ? 2 : W > H * 1.5 ? (R() < 0.8 ? (R() < 0.5 ? 0 : 2) : R() < 0.5 ? 1 : 3) : R.i(4);
      if (side === 0 || side === 2) {
        cu = R.r(0.15, 0.85) * W;
        cv = side ? H : 0;
        ru = r * R.r(1.4, 2.4);
        rv = r * 0.8;
        eu.push(cu - ru, cu, cu + ru);
        ev.push(cv ? H - rv : rv);
      } else {
        cv = R.r(0.2, 0.8) * H;
        cu = side === 1 ? W : 0;
        rv = r * R.r(1.2, 2);
        ru = r * 0.8;
        ev.push(cv - rv, cv, cv + rv);
        eu.push(cu ? W - ru : ru);
      }
    }
    chips.push([
      cu,
      cv,
      Math.min(ru, W * 0.45),
      Math.min(rv, H * 0.45),
      o.fixedCh ? Math.min(0.04, r * 0.4) : r * R.r(0.35, 0.6),
    ]);
  }
  const stp = 1.5 * S.step * Math.sqrt(0.4 / LOD.k) * (o.lodK ?? 1);
  const iu = cheap ? [] : samples(W, ch, clamp(Math.round(W / stp), 1, 10), eu),
    iv = cheap ? [] : samples(H, ch, clamp(Math.round(H / stp), 1, 8), ev);
  const two = !cheap && !o.fixedCh && (S.two || chips.length > 1);
  const axis = (L, inner, d0, d1, e0, e1) => {
    const a = [];
    if (d0 > 0) {
      a.push([0, 2, d0, -1]);
      if (e0 || two) a.push([e0 ? ch * 0.3 : 0, 1, 0, -1]);
      a.push([ch, 0, 0, 0]);
    } else a.push([0, 0, 0, 0]);
    for (const e of inner) a.push([e, 0, 0, 0]);
    if (d1 > 0) {
      a.push([L - ch, 0, 0, 0]);
      if (e1 || two) a.push([e1 ? L - ch * 0.3 : L, 1, 0, 1]);
      a.push([L, 2, d1, 1]);
    } else a.push([L, 0, 0, 0]);
    return a;
  };
  const AU = axis(W, iu, dep[3], dep[1], open[3], open[1]),
    AV = axis(H, iv, dep[0], dep[2], open[0], open[2]);
  const NU = AU.length,
    NV = AV.length,
    pil = S.pillow * R.r(0.6, 1.4),
    rgh = cheap ? 0 : S.rough;
  const skirt = o.open ? open : null;
  for (let j = 0; j < NV; j++)
    for (let i = 0; i < NU; i++) {
      const [u, ku, du, su] = AU[i],
        [v, kv, dv, sv] = AV[j];
      const fu = (u + g0) / lu,
        fv = (v + h0) / lv;
      const edge = Math.max(ku, kv);
      const ex = !!(skirt && ((ku > 0 && skirt[su > 0 ? 1 : 3]) || (kv > 0 && skirt[sv > 0 ? 2 : 0])));
      let d = edge >= 1 ? ch * (skirt ? 0.3 : 1) : 0;
      const de = Math.min(u, W - u, v, H - v);
      let hgt = push + tu * (u - W / 2) + tv * (v - H / 2);
      if (!cheap) {
        const f = ss(0, Math.min(0.25, Math.min(W, H) * 0.4), de);
        hgt += pil * f + rgh * n2(u * 1.8 + off, v * 1.8 + off2) - (pil < 0 ? rgh : 0);
      }
      let cut = 0,
        hit = 0;
      for (let c = 0; c < chips.length; c++) {
        const q = chips[c],
          t = 1 - Math.hypot((u - q[0]) / q[2], (v - q[1]) / q[3]);
        if (t > 0) {
          cut = Math.max(cut, q[4] * Math.min(1, t * 1.5));
          hit = Math.max(hit, Math.min(1, t * 2.5));
        }
      }
      let iu2 = 0,
        iv2 = 0;
      if (cut > 0 && edge >= 1 && !o.fixedCh && !two) {
        iu2 = -su * cut * 0.5;
        iv2 = -sv * cut * 0.5;
      }
      d += cut;
      let depth = d;
      if (edge === 2) {
        const dp = du ? (skirt && skirt[su > 0 ? 1 : 3] ? du + hgt : du) : 0,
          dq = dv ? (skirt && skirt[sv > 0 ? 2 : 0] ? dv + hgt : dv) : 0;
        depth = Math.max(dp, dq, o.fixedCh ? 0 : d + 0.01);
      }
      const mu = iu2 / lu,
        mv = iv2 / lv,
        a = fu + mu,
        b = fv + mv;
      const w00 = (1 - a) * (1 - b),
        w10 = a * (1 - b),
        w11 = a * b,
        w01 = (1 - a) * b,
        q = (j * NU + i) * 3;
      PX[q] = A[0] * w00 + B[0] * w10 + Cc[0] * w11 + D[0] * w01 + nx * hgt + bk[0] * depth;
      PX[q + 1] = A[1] * w00 + B[1] * w10 + Cc[1] * w11 + D[1] * w01 + ny * hgt + bk[1] * depth;
      PX[q + 2] = A[2] * w00 + B[2] * w10 + Cc[2] * w11 + D[2] * w01 + nz * hgt + bk[2] * depth;
      const t = (j * NU + i) * 4;
      if (edge === 2) {
        AT[t] = ex ? w0 : 0.45 + hit * 0.5;
        AT[t + 1] = ex ? cav0 + 0.05 : 0.55;
        AT[t + 2] = ao0 * (ex ? 0.95 : 0.6);
      } else if (edge > 0) {
        AT[t] = 0.7 + hit * 0.3;
        AT[t + 1] = cav0 + (ex ? 0 : 0.15);
        AT[t + 2] = ao0 * (ex ? 1 : 0.88);
      } else {
        const rim = cheap ? 0 : 1 - ss(ch, ch + 0.15, de);
        AT[t] = w0 + hit * 0.6 + rim * 0.1;
        AT[t + 1] = cav0 + hit * 0.1;
        AT[t + 2] = ao0 * (1 - rim * 0.06);
      }
      AT[t + 3] = 0;
    }
  const base = g.nv;
  for (let j = 0; j < NV; j++)
    for (let i = 0; i < NU; i++) {
      const ku = AU[i][1],
        kv = AV[j][1],
        q = (j * NU + i) * 3,
        t = (j * NU + i) * 4;
      let mx = 0,
        my = 0,
        mz = 0;
      if (ku > 0 || kv > 0) {
        const ex =
            (ku === 2 && (two || open[AU[i][3] > 0 ? 1 : 3])) || (kv === 2 && (two || open[AV[j][3] > 0 ? 2 : 0])),
          e0 = ex ? 0.25 : 1;
        const wu = ku === 2 ? (ex ? 1 : 0.75) : ku,
          wv = kv === 2 ? (ex ? 1 : 0.75) : kv;
        mx = nx * e0;
        my = ny * e0;
        mz = nz * e0;
        const s1 = AU[i][3] * wu,
          s2 = AV[j][3] * wv;
        mx += ux * s1 + vx * s2;
        my += uy * s1 + vy * s2;
        mz += uz * s1 + vz * s2;
      } else {
        const il = i > 0 && AU[i - 1][1] === 0 ? i - 1 : i,
          ir = i < NU - 1 && AU[i + 1][1] === 0 ? i + 1 : i;
        const jl = j > 0 && AV[j - 1][1] === 0 ? j - 1 : j,
          jr = j < NV - 1 && AV[j + 1][1] === 0 ? j + 1 : j;
        const a = (j * NU + il) * 3,
          b = (j * NU + ir) * 3,
          c = (jl * NU + i) * 3,
          e = (jr * NU + i) * 3;
        const ax = PX[b] - PX[a],
          ay = PX[b + 1] - PX[a + 1],
          az = PX[b + 2] - PX[a + 2],
          bx = PX[e] - PX[c],
          by = PX[e + 1] - PX[c + 1],
          bz = PX[e + 2] - PX[c + 2];
        mx = ay * bz - az * by;
        my = az * bx - ax * bz;
        mz = ax * by - ay * bx;
        const l = (Math.hypot(mx, my, mz) || 1) * (flipw ? -1 : 1);
        mx = mx / l + nx * 0.25;
        my = my / l + ny * 0.25;
        mz = mz / l + nz * 0.25;
      }
      const uu = AU[i][0] + AU[i][3] * AU[i][2],
        vv = AV[j][0] + AV[j][3] * AV[j][2];
      put(g, PX[q], PX[q + 1], PX[q + 2], mx, my, mz, uu + off, vv + off2, p0, p1, AT[t], AT[t + 1], AT[t + 2]);
    }
  for (let j = 0; j < NV - 1; j++)
    for (let i = 0; i < NU - 1; i++) {
      const q = base + j * NU + i;
      if (flipw) {
        g.tri(q, q + NU, q + NU + 1);
        g.tri(q, q + NU + 1, q + 1);
      } else {
        g.tri(q, q + 1, q + NU + 1);
        g.tri(q, q + NU + 1, q + NU);
      }
    }
  C.blocks++;
  return seed;
}

export function block(C, st, Q, y0, y1, sides = 15, o = {}) {
  const L = globalThis.INVLOD;
  if (!L) return block0(C, st, Q, y0, y1, sides, o);
  L.grp = { st: typeof st === 'string' ? st : 'custom', Q: Q.map((p) => [p[0], p[1]]), y0, y1, sides, o };
  try {
    return block0(C, st, Q, y0, y1, sides, o);
  } finally {
    L.grp = null;
  }
}
function block0(C, st, Q, y0, y1, sides = 15, o = {}) {
  const Y0 = (i) => (typeof y0 === 'number' ? y0 : y0[i]),
    Y1 = (i) => (typeof y1 === 'number' ? y1 : y1[i]);
  const S = typeof st === 'string' ? STY[st] : st,
    seed = o.seed ?? C.R(),
    ch = o.ch ?? S.ch;
  const cx = (Q[0][0] + Q[1][0] + Q[2][0] + Q[3][0]) / 4,
    cz = (Q[0][1] + Q[1][1] + Q[2][1] + Q[3][1]) / 4;
  const base = { ...S, push: 0, tilt: 0, gap: o.gap ?? S.gap };
  const oo = { ...o, seed };
  const P = Q.map((p) => p.slice()),
    g2 = base.gap / 2;
  const nrm = (i) => {
    const a = Q[i],
      b = Q[(i + 1) % 4];
    let x = b[1] - a[1],
      z = a[0] - b[0];
    const l = Math.hypot(x, z) || 1;
    x /= l;
    z /= l;
    if (x * ((a[0] + b[0]) / 2 - cx) + z * ((a[1] + b[1]) / 2 - cz) < 0) {
      x = -x;
      z = -z;
    }
    return [x, z];
  };
  const N2 = [0, 1, 2, 3].map(nrm);
  for (let i = 0; i < 4; i++)
    if (!(sides & (1 << i)) && !(o.tight & (1 << i)))
      for (const k of [i, (i + 1) % 4]) {
        P[k][0] -= N2[i][0] * g2;
        P[k][1] -= N2[i][1] * g2;
      }
  const top = (i, dy = 0) => [P[i][0], Y1(i) + dy, P[i][1]];
  const drop = o.drop ?? 0.14;
  const dep2 = [0, 1, 2, 3].map((i) => (sides & (1 << i) ? ch + 0.02 : o.tight & (1 << i) ? 0 : drop));
  stone(C, base, top(0), top(1), top(2), top(3), [0, 1, 0], {
    ...oo,
    gap: 0,
    dep: dep2,
    open: [1, 1, 1, 1],
    back: [0, -1, 0],
    ch,
    fixedCh: true,
    chip: o.chip ?? S.chip,
  });
  for (let i = 0; i < 4; i++)
    if (sides & (1 << i)) {
      const k = (i + 1) % 4,
        h = Math.min(Y1(i) - Y0(i), Y1(k) - Y0(k)) - ch - 0.02;
      if (h < 0.05) continue;
      const sideBase = { ...base, pillow: Math.abs(S.pillow) * 0.6, wear: 0.3 };
      const os = o.side ? { ...oo, tone: (o.tone ?? 1) * o.side, cav: 0.08 } : oo;
      const pv = sides & (1 << ((i + 3) % 4)),
        nx = sides & (1 << ((i + 1) % 4));
      stone(
        C,
        sideBase,
        [P[i][0], Y0(i), P[i][1]],
        [P[k][0], Y0(k), P[k][1]],
        top(k, -ch - 0.015),
        top(i, -ch - 0.015),
        [N2[i][0], 0, N2[i][1]],
        { ...os, gap: 0, dep: [0, nx ? 0 : 0.15, 0, pv ? 0 : 0.15], open: [0, 0, 0, 0], ch: 0.02, fixedCh: true },
      );
    }
  return seed;
}

export function wallStone(C, st, O, a, b, y0, tA, tB, offAt, o) {
  const f = O.f((a + b) / 2);
  stone(
    C,
    st,
    O.p(a, offAt(a, y0), y0),
    O.p(b, offAt(b, y0), y0),
    O.p(b, offAt(b, tB), tB),
    O.p(a, offAt(a, tA), tA),
    [f.nx, 0, f.nz],
    { back: [-f.nx, 0, -f.nz], ...o },
  );
}

export function wall(C, O, o) {
  const R = C.R,
    s0 = o.s0 ?? 0,
    s1 = o.s1 ?? O.L,
    fn = (v) => (typeof v === 'function' ? v : () => v);
  const top = fn(o.top),
    bot = fn(o.bot),
    offAt = o.offAt || (() => 0),
    holes = o.holes || [];
  let lo = 1e9,
    hi = -1e9;
  for (let s = s0; ; s = Math.min(s1, s + 0.5)) {
    lo = Math.min(lo, bot(s));
    hi = Math.max(hi, top(s));
    if (s >= s1) break;
  }
  const beds = o.beds || makeBeds(R, o.ref ?? hi, lo, o.course ?? 0.6, o.deep);
  const breaks = (o.breaks || []).filter((s) => s > s0 + 0.05 && s < s1 - 0.05).sort((a, b) => a - b);
  const spans = [];
  let prev = s0;
  for (const b of breaks) {
    spans.push([prev, b]);
    prev = b;
  }
  spans.push([prev, s1]);
  beds.forEach(([y0, y1], ci) => {
    if (y0 > hi) return;
    const mean = (o.mean ?? 1.6) * clamp((y1 - y0) / (o.course ?? 0.6), 0.75, 1.7) * (o.meanAt ? o.meanAt(y0) : 1);
    let lift = R.r(0.95, 1.05);
    for (const [sa, sb] of spans) {
      let s = sa;
      const hs = holes.filter((h) => y1 > h.y0 + 0.04 && y0 < h.y1 - 0.04);
      let runs = [[sa, sb]];
      for (const h of hs)
        runs = runs.flatMap(([a, b]) =>
          b <= h.s0 || a >= h.s1
            ? [[a, b]]
            : [
                [a, h.s0],
                [h.s1, b],
              ].filter(([p, q]) => q - p > 0.12),
        );
      for (const [ra, rb] of runs) {
        s = ra;
        const ws = bond(R, rb - ra, mean * R.r(0.9, 1.15), o.vary ?? 0.34, o.header ?? 0.15);
        for (const w of ws) {
          const a = s,
            b = s + w,
            m = s + w / 2;
          s = b;
          const tA = Math.min(y1, top(a)),
            tB = Math.min(y1, top(b));
          if (Math.max(tA, tB) < y0 + (o.minH ?? 0.08)) continue;
          if (y1 < Math.min(bot(a), bot(m), bot(b))) continue;
          const st = o.style ? o.style(m, (y0 + y1) / 2, ci, w) : o.st || 'wall';
          if (!st) continue;
          if (o.jump && y1 - y0 > 0.64 && tA === y1 && tB === y1 && w > 0.9 && R() < o.jump) {
            const ym = y0 + (y1 - y0) * R.r(0.4, 0.6),
              oo = { tone: lift, ...(typeof st === 'string' ? null : st) },
              k = typeof st === 'string' ? st : st.st;
            wallStone(C, k, O, a, b, y0, ym, ym, offAt, oo);
            wallStone(C, k, O, a, b, ym, y1, y1, offAt, { ...oo, tone: lift * R.r(0.9, 1.08) });
            continue;
          }
          wallStone(
            C,
            typeof st === 'string' ? st : st.st,
            O,
            a,
            b,
            y0,
            Math.max(y0 + 0.06, tA),
            Math.max(y0 + 0.06, tB),
            offAt,
            { tone: lift, ...(typeof st === 'string' ? null : st) },
          );
        }
      }
    }
  });
  if (o.core !== false) {
    const g = C.g,
      ins = o.core ?? 0.1,
      step = o.coreStep ?? 1.5;
    const cuts = [s0, s1, ...breaks, ...(o.coreCuts || O.acc.filter((x) => x > s0 + 0.01 && x < s1 - 0.01))];
    const n = Math.ceil((s1 - s0) / step);
    for (let i = 1; i < n; i++) cuts.push(s0 + ((s1 - s0) * i) / n);
    for (const h of holes) for (const x of [h.s0, h.s1]) if (x > s0 && x < s1) cuts.push(x);
    cuts.sort((a, b) => a - b);
    const deepB = fn(o.foot ?? bot);
    core(g, o.coreMat);
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = cuts[i],
        b = cuts[i + 1];
      if (b - a < 0.01) continue;
      const f = O.f((a + b) / 2),
        N = [f.nx, 0, f.nz],
        P = (s, y) => O.p(s, offAt(s, y) - ins, y);
      const ta = top(a) - 0.03,
        tb = top(b) - 0.03,
        ba = deepB(a),
        bb = deepB(b);
      if (ta < ba && tb < bb) continue;
      const hs = holes.filter((h) => (a + b) / 2 > h.s0 && (a + b) / 2 < h.s1).sort((p, q) => p.y0 - q.y0);
      let la = ba,
        lb = bb;
      const strip = (ua, ub) => {
        if (ua <= la + 0.01 && ub <= lb + 0.01) return;
        const k = Math.max(1, Math.ceil((ua - la) / (o.coreV ?? 4)));
        for (let q = 0; q < k; q++) {
          const y = (l, h, t) => l + ((h - l) * t) / k;
          face(g, P(a, y(la, ua, q)), P(b, y(lb, ub, q)), P(b, y(lb, ub, q + 1)), P(a, y(la, ua, q + 1)), N);
        }
      };
      for (const h of hs) {
        strip(h.y0, h.y0);
        la = lb = h.y1;
      }
      strip(ta, tb);
    }
  }
  return beds;
}
export function makeBeds(R, ref, lo, c, deep = -99, heavy = 0) {
  const out = [];
  let y = ref;
  while (y > lo) {
    const u = R(),
      h =
        c *
        (y < deep
          ? 1.8
          : (u < 0.22 ? R.r(0.7, 0.82) : u > 0.8 ? R.r(1.18, 1.35) : R.r(0.9, 1.1)) *
            (1 + heavy * clamp((3.5 - y) / 4.5)));
    out.push([y - h, y]);
    y -= h;
  }
  return out;
}

export function cavity(C, O, a, b, y0, y1, offAt, D = 0.4, below, above) {
  const L = globalThis.INVLOD;
  if (!L) return cavity0(C, O, a, b, y0, y1, offAt, D, below, above);
  const i0 = C.g.ni;
  cavity0(C, O, a, b, y0, y1, offAt, D, below, above);
  L.note('cavity', { geo: C.g, i0, i1: C.g.ni, O, a, b, y0, y1, offAt, D });
}
function cavity0(C, O, a, b, y0, y1, offAt, D = 0.4, below, above) {
  const g = C.g,
    R = C.R,
    f = O.f((a + b) / 2),
    N = [f.nx, 0, f.nz],
    T = [f.tx, 0, f.tz],
    P = (s, y, d) => O.p(s, offAt(s, y) - d, y);
  attr(g, MAT.GRANITE, R(), 0.5, 0.15, 0.85, [0.95, 0.95, 0.95]);
  for (const [s, k] of [
    [a, 1],
    [b, -1],
  ])
    face(g, P(s, y0, 0.08), P(s, y0, D), P(s, y1, D), P(s, y1, 0.08), [T[0] * k, 0, T[2] * k]);
  const lid = (y, nb, n) => {
    for (const [p, q] of nb && Math.abs(n > 0 ? nb.y1 - y : nb.y0 - y) < 0.01
      ? [
          [a, Math.min(b, nb.s0)],
          [Math.max(a, nb.s1), b],
        ]
      : [[a, b]])
      if (q - p > 0.01) face(g, P(p, y, 0.08), P(q, y, 0.08), P(q, y, D), P(p, y, D), [0, n, 0]);
  };
  lid(y0, below, 1);
  attr(g, MAT.GRANITE, R(), 0.3, 0.3, 0.7, [0.9, 0.9, 0.9]);
  lid(y1, above, -1);
  attr(g, MAT.MORTAR, R(), 0.1, 0.5, 0.7, [0.9, 0.9, 0.9]);
  face(
    g,
    P(a - 0.05, y0 - 0.05, D),
    P(b + 0.05, y0 - 0.05, D),
    P(b + 0.05, y1 + 0.05, D),
    P(a - 0.05, y1 + 0.05, D),
    N,
  );
  let s = a;
  const ym = y0 + (y1 - y0) * R.r(0.4, 0.6),
    back = (q, y) => offAt(q, y) - D + 0.12;
  while (s < b - 0.05) {
    const w = b - s < 1.4 ? b - s : R.r(0.8, 1.3);
    for (const [q0, q1] of R() < 0.85
      ? [[y0, y1]]
      : [
          [y0, ym],
          [ym, y1],
        ])
      wallStone(C, 'rough', O, s, s + w, q0, q1, q1, back, {
        ao: 0.9,
        cav: 0.05,
        tone: R.r(1.0, 1.15),
        gap: 0.03,
        push: R.r(-0.04, 0.1),
        dmg: 1.6,
        raw: true,
      });
    s += w;
  }
}

export function planLifts(R, first, lo, splits, o = {}) {
  const datums = [first[0]];
  let y = first[0];
  while (y > -1.5) {
    y -= R.r(1.5, 2.6);
    datums.push(y);
  }
  const low = makeBeds(R, y, lo, 0.75, -2.5);
  const lifts = [];
  for (let i = 0; i < datums.length - 1; i++) {
    const top = datums[i],
      h = top - datums[i + 1],
      cuts = splits.map((s) => s + R.r(-1.6, 1.6));
    const cols = [null, ...splits].map(() => {
      const c = (o.course ?? 0.56) * (1 + (o.heavy ?? 0.45) * clamp((4 - top) / 5)) * R.r(0.9, 1.12),
        n = Math.max(2, Math.round(h / c)),
        hs = [];
      let sum = 0;
      for (let k = 0; k < n; k++) {
        const u = R(),
          v = u < 0.25 ? R.r(0.68, 0.8) : u > 0.78 ? R.r(1.2, 1.4) : R.r(0.9, 1.1);
        hs.push(v);
        sum += v;
      }
      let yy = top;
      return hs.map((v) => {
        const a = yy;
        yy -= (v / sum) * h;
        return [yy, a];
      });
    });
    lifts.push({ top, bot: datums[i + 1], cuts, cols });
  }
  const P = { datums, lifts, splits, low, first };
  return P;
}
export function liftWall(C, O, P, o) {
  const s0 = o.s0 ?? 0,
    s1 = o.s1 ?? O.L;
  wall(C, O, { ...o, beds: [...(o.above || []), P.first] });
  P.lifts.forEach((l, li) => {
    const e = [-1e9, ...l.cuts, 1e9];
    for (let c = 1; c < e.length - 1; c++) {
      if (e[c] > s0 && e[c] < s0 + 1.2) e[c] = s0;
      if (e[c] < s1 && e[c] > s1 - 1.2) e[c] = s1;
    }
    l.cols.forEach((beds, c) => {
      const a = Math.max(s0, e[c]),
        b = Math.min(s1, e[c + 1]);
      if (b - a < 0.1) return;
      wall(C, O, {
        ...o,
        s0: a,
        s1: b,
        beds,
        mean: o.mean * (0.85 + 0.35 * (((c * 5 + li * 3) % 7) / 6)),
        style: (s, y, ci, w) => o.style(s, y, ci + li * 4, w),
      });
    });
  });
  wall(C, O, { ...o, beds: P.low, jump: 0 });
}
