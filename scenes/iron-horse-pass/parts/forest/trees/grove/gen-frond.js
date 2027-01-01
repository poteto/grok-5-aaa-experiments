import { cl, mix, ss, at } from './gen-util.js';

const P = new Float32Array(6);
let REF = 0,
  SCAT = 0;

const KIND = {
  plate: {
    wid: 0.54,
    thick: 0.014,
    sweep: 1.3,
    droop: 0.36,
    lift: 0.5,
    comb: 0.07,
    combL: 0.02,
    asp: 0.2,
    dip: 0.24,
    out: 0.8,
    scat: 0.9,
    grain: 1,
    lobe: 0.035,
    upS: 0.2,
  },
  comb: {
    wid: 0.5,
    thick: 0.015,
    sweep: 1.3,
    droop: 0.62,
    lift: 0.35,
    comb: 0.24,
    combL: 0.032,
    asp: 0.2,
    dip: 0.3,
    out: 0.8,
    scat: 0.9,
    grain: 1,
    lobe: 0.03,
    upS: 0.1,
  },
  curtain: {
    wid: 0.52,
    thick: 0.014,
    sweep: 1.3,
    droop: 0.48,
    lift: 0.5,
    comb: 0.26,
    combL: 0.04,
    asp: 0.21,
    dip: 0.22,
    sl: 0.88,
    scat: 0.7,
    grain: 1,
    lobe: 0.04,
  },
};

function chain(B, R, x, y, z, dx, dy, dz, len, m, g, lift, asp, t0, t1, floor, jit) {
  let l = 1 / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1);
  dx *= l;
  dy *= l;
  dz *= l;
  const dl = len / m,
    h = dl * 0.7,
    gk = g / m;
  const sx = (R() - 0.5) * SCAT,
    sy = (R() - 0.5) * SCAT * 0.8,
    sz = (R() - 0.5) * SCAT;
  for (let i = 0; i < m; i++) {
    const f = (i + 0.5) / m;
    dy += -gk + (lift * f * f * 2.5) / m;
    dx += (R() - 0.5) * jit;
    dz += (R() - 0.5) * jit;
    if (y + dy * dl < floor && dy < 0) {
      if (i > 0) break;
      dy *= 0.3;
    }
    l = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
    dx *= l;
    dy *= l;
    dz *= l;
    const r = Math.sqrt(dl * REF) * asp * (1.3 - 0.7 * f) * (0.8 + 0.4 * R());
    B.add(
      x + dx * dl * 0.5,
      y + dy * dl * 0.5,
      z + dz * dl * 0.5,
      (dx + sx) * h,
      (dy + sy) * h,
      (dz + sz) * h,
      r,
      t0 + (t1 - t0) * f + (R() - 0.5) * 0.06,
      0,
    );
    x += dx * dl;
    y += dy * dl;
    z += dz * dl;
  }
}

export function dressFrond(T, L, budget, R) {
  const { B, H, S } = T,
    K = KIND[T.dress],
    m = L.m;
  REF = (H * 0.025) / T.fine;
  SCAT = (S.scat ?? K.scat ?? 0) * (0.4 + 0.6 * (1 - ss(0.75, 0.95, L.u)));
  const hang = T.hang * (m ? m.hang : 1) * (L.hang || 1) * (1.2 - 0.7 * L.u);
  const inner = cl(L.inner, 0, 0.6),
    leafy = L.len * (1 - inner);
  const sizeK = cl(L.len / (H * 0.12), 0.25, 1.4);
  const floor = Math.max(H * 0.01, T.yb - H * R.r(0.06, 0.13)),
    tipK = cl(L.len / (H * 0.05), 0.45, 1),
    hiK = 1 - 0.8 * ss(0.7, 0.95, L.u);
  const tone0 = L.tone;
  const asp = K.asp * (S.asp || 1),
    sl = (S.shootL || 1) * (K.sl || 1),
    dr = (S.droop || 1) * hiK;
  const thick = H * K.thick * (0.55 + 0.5 * sizeK) * (S.thick || 1) * (L.fill ? 1.6 : 1);
  const wid = (L.len * K.wid * (S.sec || 1) * (L.fill ? 1.3 : 1) + H * 0.008 * tipK) * R.r(0.85, 1.15);
  const roll = m && m.roll != null ? m.roll : R.g() * 0.15;
  const wx = T.wind * T.wx * 0.7,
    wz = T.wind * T.wz * 0.7;
  const comb = L.fill ? 0 : cl(K.comb * hang * (S.curtain || 1) * hiK, 0, 0.6);
  const n = Math.max(6, budget);
  const per = cl(Math.round((1.5 + 1.2 * sizeK) * T.fine), 2, 8);
  const nC = Math.max(3, Math.round((n * (1 - comb)) / per));
  const lopS = R.r(0.8, 1.2),
    side0 = R() < 0.5 ? 1 : -1,
    peak = R.r(0.1, 0.3);
  const ph = R() * 6.28,
    fr = R.r(5, 11);
  const jit = T.dress === 'curtain' ? 0.3 : 0.18;
  const det = (S.grain ?? K.grain ?? 1) * (L.fill ? 0.5 : 1) * (0.3 + 0.7 * hiK),
    old = cl((T.age - 0.3) * 1.4, 0, 1) * (1.1 - L.u);
  const nL = cl(Math.round(leafy / (H * (K.lobe || 0.035))), 2, 7),
    lobes = [];
  let lw = 0;
  for (let j = 0; j < nL; j++) {
    const t = cl(Math.pow((j + R.r(0.15, 0.85)) / nL, K.out || 0.9) * 0.95, 0, 0.95),
      sd = (j & 1 ? 1 : -1) * side0;
    const lost = R() < 0.22 * old * det * (1 - t);
    const wgt = lost ? 0.15 : (0.5 + R()) * (j === nL - 1 ? 1.3 : 1);
    lw += wgt;
    lobes.push({
      t,
      sd,
      acc: lw,
      out: R.r(0.15, 0.75),
      len: R.r(0.65, 1.45),
      ang: R.r(0.15, 1.0),
      rise: R.g() * 0.3,
      tone: R.g() * 0.1 - (lost ? 0.1 : 0),
      sp: R.r(0.5, 1.1) / nL,
    });
  }
  const upS = (K.upS || 0) * det;
  for (let i = 0; i < nC; i++) {
    const q = (i + R()) / nC,
      pick = R() * lw;
    let lb = lobes[0];
    for (let j = 0; j < nL; j++)
      if (pick <= lobes[j].acc) {
        lb = lobes[j];
        break;
      }
    const t0 = Math.pow(q, K.out || 0.9) * 0.97,
      t = cl(mix(t0, lb.t + (R() + R() - 1) * lb.sp, 0.75 * Math.min(1, det)), 0, 0.97),
      f = inner + (1 - inner) * t;
    at(L.p, f, P);
    let px = -P[5],
      pz = P[3];
    const pl = Math.sqrt(px * px + pz * pz) || 1;
    px /= pl;
    pz /= pl;
    const sd = R() < 0.8 * det ? lb.sd : (i & 1 ? 1 : -1) * side0;
    const prof = (0.55 + 0.45 * ss(0, peak, t)) * (1 - (0.85 * Math.max(0, t - peak)) / (1 - peak));
    const rag = 0.75 + 0.5 * R() + 0.15 * Math.sin(t * fr + ph + sd);
    const w = wid * prof * rag * (sd > 0 ? lopS : 2 - lopS);
    const v = R() + R() - 1,
      vo = v * thick * (0.4 + 0.7 * prof) * (v > 0 ? 0.8 : 1.25) + lb.rise * thick * det;
    const o = w * cl(mix(R() * 0.7, lb.out + (R() - 0.5) * 0.4, Math.min(1, det) * 0.7), 0, 0.95);
    const back = H * 0.015 * tipK;
    const x = P[0] + px * sd * o - P[3] * back,
      y = P[1] + vo + roll * sd * o - P[4] * back,
      z = P[2] + pz * sd * o - P[5] * back;
    const sp = mix(R.r(0.25, 0.75), lb.ang + R.g() * 0.3, Math.min(1, det)),
      fw = K.sweep * R.r(0.7, 1.4);
    const len = Math.max(
      H * 0.02 * tipK,
      Math.min(
        (0.036 * H * tipK + w * 0.4) * sl * R.r(0.7, 1.3) * mix(1, lb.len, Math.min(1, det)) * (1.1 - 0.3 * t),
        leafy * (1 - t) + H * 0.02 * tipK * sl,
      ),
    );
    const tn =
      tone0 +
      (t - 0.55) * 0.22 +
      v * (0.1 + 0.1 * (S.distinct || 0)) +
      R.g() * 0.12 * (1 - 0.5 * (S.distinct || 0)) +
      lb.tone * det;
    const k = per;
    if (upS && v > 0 && R() < upS) {
      chain(
        B,
        R,
        x,
        y,
        z,
        P[3] + px * sd * sp * 0.6 + wx,
        0.3 + R() * 0.5,
        P[5] + pz * sd * sp * 0.6 + wz,
        len * 0.6,
        2,
        0.1,
        0.2,
        asp * 1.1,
        tn + 0.05,
        tn + 0.2,
        floor,
        jit,
      );
      continue;
    }
    const g = K.droop * dr * (0.5 + 0.6 * hang) * R.r(0.6, 1.4);
    chain(
      B,
      R,
      x,
      y,
      z,
      P[3] * fw + px * sd * sp + wx,
      P[4] * fw + roll * sd * sp - K.dip * dr + lb.rise * det + R.g() * 0.15,
      P[5] * fw + pz * sd * sp + wz,
      len,
      k,
      g,
      K.lift * R.r(0.3, 1.5),
      asp * (1.15 - 0.45 * ss(0.5, 1, t)),
      tn - 0.05,
      tn + 0.1,
      floor,
      jit,
    );
  }
  at(L.p, 0.8, P);
  const tipL = L.len * 0.2 + H * 0.012 * tipK * sl * R.r(0.6, 1.6);
  for (let i = 0; i < (L.hurt === 1 ? 0 : 2); i++)
    chain(
      B,
      R,
      P[0],
      P[1],
      P[2],
      P[3] + R.g() * 0.2,
      P[4] + R.r(-0.1, 0.2),
      P[5] + R.g() * 0.2,
      tipL * (i ? 0.7 : 1),
      3,
      0.2 + K.droop * dr * 0.5,
      0.5,
      asp * 0.8,
      tone0 + 0.08,
      tone0 + 0.2,
      floor,
      0.15,
    );
  if (comb > 0) {
    const cl0 = H * K.combL * (0.6 + 0.5 * sizeK) * cl(0.5 + 0.6 * hang, 0.5, 1.6) * (S.curtain || 1);
    const kc = cl(Math.round(3 * Math.sqrt(T.fine)), 2, 6),
      nc = Math.round((n * comb) / kc);
    const c1 = R.r(0.3, 0.8);
    for (let i = 0; i < nc; i++) {
      const t = cl(R() < 0.5 ? c1 + R.g() * 0.2 : R.r(0.15, 0.95), 0.1, 0.97);
      at(L.p, inner + (1 - inner) * t, P);
      let px = -P[5],
        pz = P[3];
      const pl = Math.sqrt(px * px + pz * pz) || 1;
      px /= pl;
      pz /= pl;
      const o = (R() - 0.5) * 1.4 * wid * (1 - 0.7 * t),
        r1 = R();
      const y = P[1] - thick * 0.5,
        len = Math.min(cl0 * (0.4 + 1.2 * r1 * r1 + 0.2 * r1), Math.max(H * 0.005, y - floor));
      const tn = tone0 + (t - 0.55) * 0.2 - 0.04;
      chain(
        B,
        R,
        P[0] + px * o,
        y,
        P[2] + pz * o,
        P[3] * 0.8 + px * R.g() * 0.5 + wx,
        -0.3 - R() * 0.5,
        P[5] * 0.8 + pz * R.g() * 0.5 + wz,
        len,
        kc,
        R.r(1.0, 2.2),
        0,
        asp * 0.85,
        tn,
        tn - 0.08,
        floor,
        0.2,
      );
    }
  }
}

export function dressSpire(T, s, reach, R) {
  const { B, H, S } = T,
    K = KIND[T.dress],
    len = H * (S.spireL || 0.16),
    asp = K.asp * (S.asp || 1);
  REF = (H * 0.025) / T.fine;
  SCAT = 0.3;
  const n = Math.round(70 * T.fine * (S.spireK ?? T.Hb.spireK ?? 1));
  let a = R() * 6.28;
  for (let i = 0; i < n; i++) {
    const t = Math.pow((i + R()) / n, 0.9),
      y = s.top - H * 0.012 - len * (1 - t),
      b = s.fn(Math.min(y, s.y1));
    a += 2.4 + R.g() * 0.3;
    const r = Math.max(H * 0.004, reach(y) * (0.75 + 0.3 * R()) * (t < 0.3 ? 0.6 + t * 1.3 : 1));
    const rise = mix(0.25, 1.6, t * t) * R.r(0.7, 1.3),
      c = Math.cos(a),
      sn = Math.sin(a),
      l = Math.min(r * Math.sqrt(1 + rise * rise), (s.top - y) * 1.3 + H * 0.006);
    const tn = 0.52 + 0.1 * t + R.g() * 0.04;
    chain(
      B,
      R,
      b[0] + c * r * 0.15,
      y,
      b[1] + sn * r * 0.15,
      c,
      rise,
      sn,
      l * 0.9,
      3,
      0.1 * (1 - t),
      0.3,
      asp * 1.1,
      tn - 0.06,
      tn + 0.1,
      0,
      0.15,
    );
  }
}
