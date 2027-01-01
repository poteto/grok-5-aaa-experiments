import { headWarp } from '../../creature/hide-sculpt.js';
import { vn, sat, mix, ss, G, clamp, fcEye } from './noise.js';

export function lidDist(ex, ey) {
  const a = 0.16,
    b = ey > 0 ? 0.083 : 0.088,
    xx = ex / a;
  if (Math.abs(xx) >= 1) return Math.hypot(Math.abs(ex) - a, ey);
  const sh = b * (1 - xx * xx),
    sl = (2 * b * xx) / a;
  return (Math.abs(ey) - sh) / Math.sqrt(1 + sl * sl * 0.6);
}

const NC = [0.4, 1.09, -10.03],
  NN = [0.8629, 0.4061, -0.3046],
  NU = [0.3328, 0, 0.943],
  NV = [-0.3825, 0.914, 0.135];
export function nostril(ax, y, z, o) {
  const x = ax - NC[0],
    yy = y - NC[1],
    zz = z - NC[2];
  const u = x * NU[0] + yy * NU[1] + zz * NU[2] - 0.004,
    v = x * NV[0] + yy * NV[1] + zz * NV[2] - 0.004;
  o[0] = u * 0.955 + v * 0.296;
  o[1] = v * 0.955 - u * 0.296;
  o[2] = x * NN[0] + yy * NN[1] + zz * NN[2];
  const w = 0.043 * (1 - 0.2 * clamp(o[0] / 0.08, -1, 1));
  o[3] = Math.hypot(o[0] / 0.082, o[1] / w);
  return o;
}

export function unwarpZ(zw) {
  if (zw > -8.7) return zw;
  let z = zw;
  for (let i = 0; i < 8; i++) z -= (headWarp(0, 0.62, z)[2] - zw) * 0.8;
  return z;
}

export function toothRoots(A, nH, n) {
  const T = new Map();
  for (let i = nH; i < n; i++) {
    const o = i * 20;
    if (A[o + 11] !== 12 || A[o] < 0) continue;
    const s = A[o + 14];
    let t = T.get(s);
    if (!t) T.set(s, (t = { z: 0, c: 0, jaw: A[o + 17] > 0 ? 1 : 0, g: A[o + 3] }));
    t.z += A[o + 2];
    t.c++;
  }
  return [...T.values()].map((t) => [unwarpZ(t.z / t.c), t.jaw, t.g / 6.283]);
}

export function makeFace(V, n, roots) {
  const Z0 = -10.5,
    DZ = 0.05,
    NZ = 66;
  const upLo = new Float32Array(NZ).fill(9),
    jwHi = new Float32Array(NZ).fill(-9),
    top = new Float32Array(NZ).fill(-9),
    bot = new Float32Array(NZ).fill(9),
    wid = new Float32Array(NZ),
    widJ = new Float32Array(NZ);
  for (let i = 0; i < n; i++) {
    const o = i * 40,
      x = V[o],
      y = V[o + 1],
      z = V[o + 2];
    if (x < 0.05 || z < Z0) continue;
    const k = ((z - Z0) / DZ) | 0;
    if (k >= NZ) continue;
    if (V[o + 39] > 0.5) {
      if (V[o + 7] < 0.3) jwHi[k] = Math.max(jwHi[k], y);
      bot[k] = Math.min(bot[k], y);
      widJ[k] = Math.max(widJ[k], x);
    } else {
      if (V[o + 7] < 0.3 && V[o + 21] > 0.5) upLo[k] = Math.min(upLo[k], y);
      if (x < 0.45) top[k] = Math.max(top[k], y);
      wid[k] = Math.max(wid[k], x);
    }
  }
  const curve = (A, bad, r = 2) => {
    let last = -1;
    for (let k = 0; k < NZ; k++) {
      if (bad(A[k])) continue;
      if (last < 0) A.fill(A[k], 0, k);
      else for (let j = last + 1; j < k; j++) A[j] = mix(A[last], A[k], (j - last) / (k - last));
      last = k;
    }
    if (last < 0) A.fill(0.6);
    else A.fill(A[last], last);
    const o = new Float32Array(NZ);
    for (let k = 0; k < NZ; k++) {
      let s = 0,
        w = 0;
      for (let j = -r; j <= r; j++) {
        const g = r + 1 - Math.abs(j);
        s += A[clamp(k + j, 0, NZ - 1)] * g;
        w += g;
      }
      o[k] = s / w;
    }
    return (z) => {
      const f = clamp((z - Z0) / DZ - 0.5, 0, NZ - 1.001),
        k = f | 0;
      return o[k] + (o[k + 1] - o[k]) * (f - k);
    };
  };
  const edgeU = curve(upLo, (v) => v > 8, 3),
    edgeL = curve(jwHi, (v) => v < -8, 3),
    topY = curve(top, (v) => v < -8, 5),
    botY = curve(bot, (v) => v > 8, 5);
  const halfU = curve(wid, (v) => v <= 0, 4),
    halfL = curve(widJ, (v) => v <= 0, 4);
  const swell = (z, jw) => {
    let s = 0;
    for (const r of roots) {
      if (r[1] !== jw) continue;
      const d = (z - r[0]) / 0.22;
      if (d * d < 9) s += Math.exp(-d * d) * ss(jw ? 0.024 : 0.032, jw ? 0.03 : 0.041, r[2]);
    }
    return sat(s * 0.8);
  };
  const GZ = -10.6,
    GY = -0.5,
    GS = 0.02,
    GW = 170,
    GH = 135,
    GN = GW * GH;
  const blur = (A, r, it = 2) => {
    let a = Float32Array.from(A),
      b = new Float32Array(GN);
    for (let q = 0; q < it; q++)
      for (const [st, len, cnt, cs] of [
        [1, GW, GH, GW],
        [GW, GH, GW, 1],
      ]) {
        for (let c = 0; c < cnt; c++) {
          const o = c * cs;
          let s = 0;
          for (let j = -r; j <= r; j++) s += a[o + clamp(j, 0, len - 1) * st];
          for (let j = 0; j < len; j++) {
            b[o + j * st] = s / (2 * r + 1);
            s += a[o + Math.min(len - 1, j + r + 1) * st] - a[o + Math.max(0, j - r) * st];
          }
        }
        [a, b] = [b, a];
      }
    return a;
  };
  const at = (A, z, y) => {
    const fa = clamp((z - GZ) / GS, 0, GW - 1.001),
      fb = clamp((y - GY) / GS, 0, GH - 1.001),
      a = fa | 0,
      b = fb | 0,
      u = fa - a,
      v = fb - b,
      i = b * GW + a;
    return (A[i] * (1 - u) + A[i + 1] * u) * (1 - v) + (A[i + GW] * (1 - u) + A[i + GW + 1] * u) * v;
  };
  const lin = (a, b, x) => sat((x - a) / (b - a));
  const path = (K) => (z) => {
    if (z >= K[0][0]) return K[0][1];
    for (let i = 1; i < K.length; i++)
      if (z >= K[i][0]) return mix(K[i - 1][1], K[i][1], (K[i - 1][0] - z) / (K[i - 1][0] - K[i][0]));
    return K[K.length - 1][1];
  };
  const brkE = (d, w = 0.025) => ss(-w, w, d);
  const browY = path([
    [-7.5, 1.52],
    [-7.9, 1.47],
    [-8.2, 1.445],
    [-8.45, 1.43],
    [-8.65, 1.405],
    [-8.9, 1.37],
  ]);
  const edgeA = (z) => mix(browY(z), topY(z) - 0.3 * (topY(z) - edgeU(z)), ss(-8.65, -9.25, z));
  const browK = path([
    [-7.6, 0],
    [-7.95, 0.5],
    [-8.2, 0.95],
    [-8.6, 1],
    [-8.95, 0.6],
    [-9.3, 0.45],
    [-9.8, 0.4],
    [-10.2, 0],
  ]);
  const cheekY = path([
    [-7.6, 0.82],
    [-7.95, 0.89],
    [-8.3, 0.95],
    [-8.6, 0.98],
    [-8.9, 0.95],
  ]);
  const snoutM = (z) => {
    const L = edgeU(z),
      H = Math.max(0.3, edgeA(z) - L);
    return L + 0.36 * H + 0.04 * swell(z, 0);
  };
  const edgeB = (z) => mix(cheekY(z), snoutM(z), ss(-8.7, -9.3, z));
  const cheekK = path([
    [-7.6, 0],
    [-7.85, 0.8],
    [-8.15, 1],
    [-8.55, 1],
    [-8.9, 0.6],
    [-9.4, 0],
  ]);
  const jawQ = path([
    [-7.6, 0.62],
    [-7.95, 0.68],
    [-8.5, 0.62],
    [-9.3, 0.58],
    [-10.2, 0.55],
  ]);
  const edgeJ = (z) => {
    const L = edgeL(z),
      D = Math.min(0.85, Math.max(0.2, L - botY(z)));
    return L - jawQ(z) * D;
  };
  const jawK = path([
    [-7.4, 0],
    [-7.7, 1],
    [-9.7, 1],
    [-10.25, 0],
  ]);
  const rearZ = (y) => {
    const u = 0.55 - y;
    return u < 0 ? -7.62 + 0.4 * u : -7.62 - 0.25 * u - 1.6 * u * u;
  };
  const HZ = -7.74,
    HY = 0.42;
  const hinge = (z, y) => {
    const hz = z - HZ,
      hy = y - HY - 0.35 * hz;
    const u = hz > 0 ? hz / 0.18 : -hz / 0.6,
      v = hy > 0 ? hy / 0.26 : -hy / 0.26;
    const r = Math.max(u, v) * 0.5 + Math.hypot(u, v) * 0.5;
    return Math.min(1, Math.max(0, 1.15 - r * 1.15));
  };
  const O = { f: 0, ty: 0, tz: 0, w: 0, ao: 0 };
  function upper(z, y) {
    const A = edgeA(z),
      B = edgeB(z),
      L = edgeU(z),
      bk = browK(z),
      ck = cheekK(z);
    const dA = y - A,
      dB = y - B;
    const skull = ss(-9.35, -8.7, z + 0.4 * (y - 1.0));
    const sn = lin(-10.35, -9.95, z) * lin(-8.6, -9.1, z),
      sw2 = lin(-10.35, -9.95, z) * lin(-8.4, -8.8, z);
    let f = 0;
    const under = mix(0.18, 0.09, skull);
    const crest = dA < 0 ? lin(-under, 0, dA) : 1 - 0.7 * lin(0, 0.3, dA);
    f += 0.14 * bk * crest;
    const orb = ss(-7.95, -8.2, z) * ss(-8.95, -8.65, z);
    const sock = lin(-0.03, -0.12, dA) * lin(0.02, 0.16, dB);
    f -= 0.035 * orb * sock;
    const tz0 = (z + 7.98) / 0.26,
      ty0 = (y - 1.22 - 0.3 * (z + 7.98)) / 0.14;
    const tmpH = lin(1.25, 0.5, Math.hypot(tz0, ty0) * 0.7 + 0.3 * Math.max(Math.abs(tz0), Math.abs(ty0)));
    f -= 0.03 * tmpH;
    const drop = Math.max(0.2, B - L + 0.02) + 0.3 * ss(-8.1, -7.85, z);
    const ch = dB > 0 ? 1 - lin(0, 0.2, dB) : 1 - lin(0, drop, -dB);
    f += 0.11 * ck * ch;
    const H = Math.max(0.3, A - L),
      M = B,
      dM = y - M;
    const hol = 0.6 + 0.8 * G(z, -9.05, 0.3);
    const side = dM > 0 && dA < 0 ? sat(dM / Math.max(0.1, A - M)) : 0;
    f +=
      sn *
      (0.05 * (dM > 0 ? 1 - lin(0, 0.64 * H, dM) : 1 - 0.6 * lin(0, 0.36 * H, -dM)) -
        0.03 * hol * (1 - Math.abs(2 * side - 1)));
    const aUp = brkE(dA, 0.025),
      bUp = brkE(dB, 0.025),
      mUp = brkE(dM, 0.03);
    const fwd = ss(-8.3, -8.75, z + 0.5 * (y - 0.95));
    const sTy = mix(mix(mix(-0.4, -0.3, fwd), mix(0.55, 0.45, fwd), bUp), 0.75, aUp);
    const sTz = mix(mix(mix(0.12, -0.05, fwd), mix(0.15, -0.05, fwd), bUp), 0.1, aUp);
    const cut = (1 - aUp) * brkE(dA + under + 0.02, 0.03) * orb;
    const kTy = mix(sTy, -0.8, cut);
    const kw = Math.max(sat(bk * 2), sat(ck * 2), sw2) * lin(-7.6, -7.95, z);
    const nTy = mix(mix(-0.25, 0.12, mUp), 0.85, aUp);
    const nTz = 0.05;
    O.f = f;
    O.ty = mix(nTy, kTy, skull);
    O.tz = mix(nTz, sTz, skull);
    O.w = mix(sw2, kw, skull);
    O.ao =
      0.35 * tmpH +
      0.2 * orb * sock -
      0.4 * bk * aUp * (1 - lin(0.05, 0.25, dA)) -
      0.3 * ck * bUp * (1 - lin(0.02, 0.16, dB)) +
      0.15 * ck * (1 - bUp) * (1 - lin(0.05, 0.25, -dB)) +
      sn * (1 - skull) * mix(mix(0.3, 0.1 * hol, mUp), -0.35, aUp);
  }
  function lower(z, y) {
    const J = edgeJ(z),
      L = edgeL(z),
      d = y - J,
      e = z - rearZ(y),
      k = jawK(z) * ss(0.12, -0.06, e);
    const span = Math.max(0.15, L - J);
    const f = d > 0 ? 0.06 * (1 - lin(0, span, d)) : 0.06 - 0.09 * lin(0, 0.18, -d) + 0.03 * lin(0.18, 0.45, -d);
    const up = brkE(d, 0.03);
    const rear = ss(-8.9, -8.3, z),
      up2 = ss(-0.08, 0.08, d - 0.55 * span + 0.25 * (z + 8.3));
    const bow = 0.14 * (sat(d / span) - 0.5);
    const turn = ss(-0.22, -0.02, e);
    O.f = k * f;
    O.ty = mix(-0.75, mix(0.08, mix(-0.08, 0.04, up2), rear) + bow, up);
    O.tz = mix(-0.05, mix(0.0, mix(0.0, 0.08, up2), rear), up) + 0.3 * turn;
    O.w = k;
    O.ao = 0.45 * (1 - up) * k;
  }
  function field(z, y, jaw) {
    const share = lin(-8.3, -8.05, z),
      t = mix(jaw ? 1 : 0, lin(0.8, 0.6, y), share);
    let f = 0,
      ty = 0,
      tz = 0,
      w = 0,
      ao = 0;
    if (t < 1) {
      upper(z, y);
      f = O.f;
      ty = O.ty;
      tz = O.tz;
      w = O.w;
      ao = O.ao;
    }
    if (t > 0) {
      lower(z, y);
      f = mix(f, O.f, t);
      ty = mix(ty, O.ty, t);
      tz = mix(tz, O.tz, t);
      w = mix(w, O.w, t);
      ao = mix(ao, O.ao, t);
    }
    const hg = hinge(z, y);
    const e = z - rearZ(y),
      run = ss(0.05, 0.28, y) * ss(0.78, 0.6, y);
    const back = run * (e < 0 ? lin(-0.1, 0.02, e) : 1 - lin(0.02, 0.34, e));
    f += 0.075 * hg - 0.04 * back;
    const corner = G(Math.hypot((z + 7.98) / 0.22, (y - 0.62) / 0.13), 0, 1);
    f *= 1 - 0.5 * corner;
    if (hg > 0) {
      const hz = z - HZ,
        hy = y - HY - 0.35 * hz,
        hw = ss(0, 0.4, hg);
      const up = brkE(hy, 0.04),
        bk2 = ss(-0.02, 0.08, hz - 0.5 * Math.abs(hy));
      ty = mix(ty, mix(mix(-0.35, 0.35, up), 0.1, bk2), hw);
      tz = mix(tz, mix(0.05, 0.4, bk2), hw);
      w = Math.max(w, hw);
      ao -= 0.1 * hw * up * (1 - bk2);
    }
    O.f = f;
    O.ty = ty;
    O.tz = tz;
    O.w = w;
    O.ao = ao + 0.55 * back;
    return O;
  }
  const bake = (jaw) => {
    const F = new Float32Array(GN),
      TY = new Float32Array(GN),
      TZ = new Float32Array(GN),
      W = new Float32Array(GN),
      AO = new Float32Array(GN),
      SH = new Float32Array(GN);
    for (let b = 0; b < GH; b++)
      for (let a = 0; a < GW; a++) {
        const i = b * GW + a,
          o = field(GZ + a * GS, GY + b * GS, jaw);
        F[i] = o.f;
        TY[i] = o.ty;
        TZ[i] = o.tz;
        W[i] = o.w;
        AO[i] = o.ao;
      }
    const LY = 0.95,
      LZ = 0.3,
      RISE = jaw ? 0.8 : 0.4;
    for (let b = 0; b < GH; b++)
      for (let a = 0; a < GW; a++) {
        const i = b * GW + a,
          z = GZ + a * GS,
          y = GY + b * GS;
        let s = 0;
        for (let q = 1; q <= 18; q++) {
          const r = q * 0.025,
            dh = at(F, z + LZ * r, y + LY * r) - F[i] - RISE * r;
          if (dh > s) s = dh;
        }
        let sh = sat(s / 0.05) * (jaw ? 0.4 : mix(0.3, 1, ss(-9.3, -8.8, z)));
        if (!jaw) {
          const d = edgeA(z) - y,
            run = ss(-8.05, -8.25, z) * ss(-8.85, -8.6, z),
            len = 0.18 + 0.07 * G(z, -8.45, 0.2);
          sh = Math.max(sh, run * ss(0.0, 0.05, d) * (1 - ss(len * 0.6, len, d)));
        }
        SH[i] = sh;
      }
    return { F: blur(F, 1, 1), TY: blur(TY, 1, 1), TZ: blur(TZ, 1, 1), W, AO: blur(AO, 1, 1), SH: blur(SH, 1, 2) };
  };
  const U = bake(false),
    D = bake(true);
  const fe = [0, 0, 0],
    no = [0, 0, 0, 0],
    out = { h: 0, tone: 0, calm: 0, ty: 0, tz: 0, nw: 0, top: 0 };
  const ledge = (d, rise, hold, fall) => ss(0, rise, d) * (1 - ss(rise + hold, rise + hold + fall, d));
  return function face(x, y, z, nx, ny, nz, jw, mouth) {
    const ax = Math.abs(x),
      ox = x < 0 ? -nx : nx,
      J = jw >= 0.5,
      Gf = J ? D : U;
    let h = 0,
      tone = 0,
      calm = 0;
    const brk = vn(ax * 5 + 3, y * 5, z * 5) - 0.5,
      along = ss(-8.1, -8.6, z),
      outer = 1 - ss(0.2, 0.55, mouth);
    fcEye(x, y, z, fe);
    const ex = fe[0],
      ey = fe[1],
      near = J ? 0 : ss(1.05, 0.75, Math.hypot(ex, ey)) * ss(-0.25, -0.05, fe[2]) * ss(0.12, 0.3, ax);
    const ld = lidDist(ex, ey);
    nostril(ax, y, z, no);
    const nw = !J && no[3] < 6 && no[2] > -0.25 ? ss(-0.25, -0.12, no[2]) : 0;
    const Wd = J ? halfL(z) : halfU(z);
    const skin = ss(Wd - 0.5, Wd - 0.3, ax) * ss(-0.15, 0.3, ox + (J ? 0 : 0.4 * Math.max(0, ny)));
    const keep = (near > 0 ? mix(1, ss(0.03, 0.1, ld), near) : 1) * (1 - nw * (1 - ss(1.3, 3.0, no[3])));
    const f = at(Gf.F, z, y);
    const w = at(Gf.W, z, y) * keep * skin;
    h += f * keep * skin * clamp(ox * 1.4, 0, 1);
    const py = at(Gf.TY, z, y),
      pz = at(Gf.TZ, z, y);
    let tw = 0;
    const pw = w * ss(0.2, 0.65, J ? ox : ox + 0.5 * Math.max(0, ny) * ss(-0.05, 0.05, y - edgeA(z))) * 0.85;
    if (!J) {
      const top = ss(0.5, 0.85, ny) * lin(-8.5, -8.9, z) * lin(-10.3, -10.0, z) * (1 - nw * (1 - ss(1.3, 3.0, no[3])));
      if (top > 0) {
        const q = ax / Wd;
        h += top * 0.03 * (1 - lin(0, 0.8, q)) - top * 0.012 * lin(0.3, 0.7, q);
        tw = top * 0.7;
      }
    }
    const sh = at(Gf.SH, z, y) * Math.max(skin, near * ss(-0.05, 0.1, fe[2])) * (1 - nw * (1 - ss(1.3, 2.5, no[3])));
    const ao = at(Gf.AO, z, y) * skin * keep;
    tone -= 0.9 * sh + 0.7 * ao;
    calm = 0.5 * w;
    if (!J) {
      if (near > 0) {
        const up = ss(-0.015, 0.03, ey),
          dn = 1 - up,
          front = ss(0.02, 0.1, fe[2]),
          span = ss(0.2, 0.07, Math.abs(ex));
        const lidU = ledge(ld + 0.004, 0.03, 0.012, 0.035),
          lidL = ledge(ld + 0.004, 0.04, 0.03, 0.08);
        const lid = (up * lidU * (0.8 + 0.3 * ss(-0.1, 0.1, ex)) + dn * lidL) * (0.2 + 0.8 * span) * front;
        h += near * lid * mix(0.022, 0.024, up);
        const cr =
          (up * G(ld, 0.085 + 0.01 * brk, 0.024) * 0.8 + dn * G(ld, 0.14 + 0.015 * brk, 0.04) * 0.4) * span * front;
        h -= near * 0.02 * cr;
        tone += near * (0.6 * lid * dn - 0.4 * cr + 0.35 * dn * front * G(ld, 0.12, 0.1) * ss(0.3, 0.1, Math.abs(ex)));
        calm = Math.max(calm, near * front * (1 - ss(0.1, 0.18, ld)) * 0.8);
      }
      if (nw > 0) {
        const r = no[3],
          hole = 1 - ss(0.75, 1.1, r);
        const boss = G(r, 1.75, 0.75) * ss(0.8, 1.3, r) * (0.7 + 0.3 * ss(-0.04, 0.04, no[1]));
        const dip = G(no[0], 0.2, 0.07) * G(no[1], 0.0, 0.12);
        h += nw * (0.05 * boss - 0.025 * hole - 0.025 * dip);
        tone += nw * (0.5 * boss - 1.2 * hole - 0.5 * dip);
        calm = Math.max(calm, nw * (1 - ss(2.0, 3.2, r)) * 0.6);
      }
      if (along > 0) tone -= along * 0.5 * (1 - ss(0.0, 0.03, y - edgeU(z))) * outer;
    } else if (along > 0) tone -= along * 0.5 * (1 - ss(0.0, 0.03, edgeL(z) - y)) * outer;
    tone -= 0.8 * ss(0.4, 0.9, mouth) * along;
    out.h = h * outer;
    out.tone = clamp(tone, -1, 1);
    out.calm = sat(calm) * outer;
    out.ty = py;
    out.tz = pz;
    out.nw = sat(pw) * outer;
    out.top = tw * outer;
    return out;
  };
}

export function tooth(t, a, r) {
  const body = ss(0.35, 0.55, t) * (1 - ss(0.7, 0.92, t));
  const edge = G(Math.abs(a), 1.5708, 0.5),
    face = G(a, 0, 0.6);
  return r * body * (0.12 * edge - 0.06 * face);
}
