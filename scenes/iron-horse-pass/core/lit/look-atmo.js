//
//
const RB = 6360,
  RT = 6460,
  PI = Math.PI;
//
const BR = [8.316e-3, 15.77e-3, 30.745e-3],
  BO = [2.548e-3, 1.305e-3, 0.133e-3],
  LAM = [620, 530, 450];
const SOL = [1.614, 1.772, 1.733];
const MX = [
  [157.131, -33.147, 3.034],
  [7.243, 100.049, -8.577],
  [-0.351, -10.905, 108.584],
].map((r) => r.map((v, i) => v * SOL[i]));
const MXL = [1, 1, 1].map((_, i) => MX[i].reduce((a, b) => a + b, 0));
const MY = 0.2126 * MXL[0] + 0.7152 * MXL[1] + 0.0722 * MXL[2];
export const lumY = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
export const hgJS = (c, g) => (1 - g * g) / (4 * PI * Math.pow(1 + g * g - 2 * g * c, 1.5));
//
export const aerPhase = (c, g = 0.68) => 0.95 * hgJS(c, g) + 0.03 * hgJS(c, 0.92) + 0.02 * hgJS(c, -0.6);
export const rayPhase = (c) => (3 / (16 * PI)) * (1 + c * c);

export const ATMO_DEFAULTS = {
  alt: 1600, //
  mie: 1.3, //
  mieH: 1.3, //
  angstrom: 1.1,
  albedo: 0.92,
  valley: 0.03, //
  valleyPath: 0.35, //
  valleyH: 1.2, //
  g: 0.62,
  fill: 0.85,
  knee: 1.0,
  glow: 0.5,
  ground: 0.15,
  scale: 14, //
  sunCal: [1, 1, 1],
  skyCal: [0.7, 0.8, 0.92],
  clearTint: [0.9, 1.03, 1.0],
  carry: 1.4,
  skySat: 1.0,
  skyGain: 0.74,
  glowWide: 0.17,
  skyLift: 0.08,
  rose: 0.05,
};

export function makeAtmo(sun, o = {}) {
  const P = { ...ATMO_DEFAULTS, ...o },
    alt = P.alt / 1000;
  const BM = LAM.map((l) => 0.03 * P.mie * Math.pow(550 / l, P.angstrom));
  const BV = LAM.map((l) => P.valley * Math.pow(550 / l, P.angstrom + 0.1));
  const dR = (h) => Math.exp(-Math.max(h, 0) / 8);
  const dM = (h) => Math.exp(-Math.max(h, 0) / P.mieH);
  const dV = (h) => Math.exp(-Math.max(h - alt, -1.0) / P.valleyH);
  const dO = (h) => Math.max(0, 1 - Math.abs(h - 25) / 15);
  const ext = (h, c) => BR[c] * dR(h) + BM[c] * dM(h) + BV[c] * dV(h) + BO[c] * dO(h);
  //
  const NT = 96,
    HMAX = 70,
    tab = new Float64Array(NT * 3),
    sy = sun[1],
    sx = Math.sqrt(Math.max(0, 1 - sy * sy));
  const hOf = (i) => HMAX * (i / (NT - 1)) ** 2;
  for (let i = 0; i < NT; i++) {
    const r = RB + hOf(i) + 0.01,
      b = r * sy;
    if (b * b - (r * r - RB * RB) > 0 && sy < 0) {
      tab.fill(1e3, i * 3, i * 3 + 3);
      continue;
    }
    const tm = -b + Math.sqrt(b * b - (r * r - RT * RT)),
      N = 40;
    let prev = 0;
    for (let k = 0; k < N; k++) {
      const t1 = tm * ((k + 1) / N) ** 1.6,
        dt = t1 - prev,
        s = (t1 + prev) / 2;
      prev = t1;
      const h = Math.hypot(sx * s, r + sy * s) - RB,
        a = dR(h),
        m = dM(h),
        v = dV(h) * P.valleyPath,
        z = dO(h);
      for (let c = 0; c < 3; c++) tab[i * 3 + c] += dt * (BR[c] * a + BM[c] * m + BV[c] * v + BO[c] * z);
    }
  }
  const sunT = (h, out) => {
    const x = Math.min(NT - 1.001, Math.sqrt(Math.max(0, h) / HMAX) * (NT - 1)),
      i = x | 0,
      u = x - i;
    for (let c = 0; c < 3; c++) out[c] = Math.exp(-(tab[i * 3 + c] * (1 - u) + tab[i * 3 + 3 + c] * u));
    return out;
  };
  //
  const NM = 24,
    ms = new Float64Array(NM * 3),
    mH = (i) => 30 * (i / (NM - 1)) ** 2,
    ts = [0, 0, 0];
  for (let i = 0; i < NM; i++) {
    const r = RB + mH(i) + 0.02,
      L2 = [0, 0, 0],
      Fm = [0, 0, 0];
    const D = 10;
    for (let k = 0; k < D; k++) {
      const mu = 1 - (2 * (k + 0.5)) / D,
        q = Math.sqrt(1 - mu * mu),
        b = r * mu;
      const gq = b * b - (r * r - RB * RB),
        hit = mu < 0 && gq > 0;
      const tm = hit ? -b - Math.sqrt(gq) : -b + Math.sqrt(b * b - (r * r - RT * RT));
      const T = [1, 1, 1],
        N = 12;
      let prev = 0;
      for (let s = 0; s < N; s++) {
        const t1 = tm * ((s + 1) / N) ** 1.5,
          dt = t1 - prev,
          tt = (t1 + prev) / 2;
        prev = t1;
        const h = Math.hypot(q * tt, r + mu * tt) - RB,
          a = dR(h),
          m = dM(h),
          v = dV(h),
          z = dO(h);
        sunT(h, ts);
        for (let c = 0; c < 3; c++) {
          const sm = BM[c] * m + BV[c] * v,
            ss = BR[c] * a + sm * P.albedo,
            se = BR[c] * a + sm + BO[c] * z,
            e = Math.exp(-se * dt),
            w = ((1 - e) / se) * T[c];
          L2[c] += (w * ss * ts[c]) / (4 * PI) / D;
          Fm[c] += (w * ss) / D;
          T[c] *= e;
        }
      }
      if (hit) {
        sunT(0, ts);
        for (let c = 0; c < 3; c++) L2[c] += (T[c] * ts[c] * Math.max(sy, 0) * P.ground) / PI / D;
      }
    }
    for (let c = 0; c < 3; c++) ms[i * 3 + c] = (L2[c] / (1 - Math.min(Fm[c], 0.95))) * P.fill;
  }
  const msAt = (h, out) => {
    const x = Math.min(NM - 1.001, Math.sqrt(Math.max(0, h) / 30) * (NM - 1)),
      i = x | 0,
      u = x - i;
    for (let c = 0; c < 3; c++) out[c] = ms[i * 3 + c] * (1 - u) + ms[i * 3 + 3 + c] * u;
    return out;
  };
  const msv = [0, 0, 0];
  //
  const march = (d, opt = {}) => {
    const h0 = opt.h ?? alt,
      r = RB + h0,
      b = r * d[1],
      gq = b * b - (r * r - RB * RB);
    let tm = d[1] < 0 && gq > 0 ? -b - Math.sqrt(gq) : -b + Math.sqrt(b * b - (r * r - RT * RT));
    if (opt.tmax) tm = Math.min(tm, opt.tmax);
    const mu = d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2],
      pR = rayPhase(mu),
      pM = opt.phase ? opt.phase(mu) : aerPhase(mu, P.g);
    const L = [0, 0, 0],
      Ls = [0, 0, 0],
      T = [1, 1, 1],
      N = opt.N || 28,
      q = Math.sqrt(Math.max(0, 1 - d[1] * d[1]));
    let prev = 0;
    for (let k = 0; k < N; k++) {
      const t1 = tm * ((k + 1) / N) ** 2,
        dt = t1 - prev,
        s = (t1 + prev) / 2;
      prev = t1;
      const h = Math.hypot(q * s, r + d[1] * s) - RB,
        a = dR(h),
        m = dM(h),
        v = dV(h),
        z = dO(h);
      sunT(h, ts);
      msAt(h, msv);
      for (let c = 0; c < 3; c++) {
        const sr = BR[c] * a,
          sm = BM[c] * m + BV[c] * v,
          se = sr + sm + BO[c] * z,
          sms = sm * P.albedo;
        const e = Math.exp(-se * dt),
          w = (se * dt < 1e-4 ? dt : (1 - e) / se) * T[c];
        const S = (sr * pR + sms * pM) * ts[c];
        Ls[c] += w * S;
        L[c] += w * (S + (sr + sms) * msv[c]);
        T[c] *= e;
      }
    }
    return { L, Ls, T };
  };
  const toRGB = (L) => MX.map((r) => Math.max(0, r[0] * L[0] + r[1] * L[1] + r[2] * L[2]) / MY);
  //
  const local = (h) => [0, 1, 2].map((c) => ({ r: BR[c] * dR(h), m: BM[c] * dM(h) + BV[c] * dV(h) }));
  return { P, alt, sunT, msAt, march, toRGB, local, ext };
}

//
export const SUN_REF = [3.65, 2.79, 1.87];
let calCache = null;
function calibration(o) {
  const key = JSON.stringify(o);
  if (calCache && calCache.key === key) return calCache;
  const e = (14 * PI) / 180,
    A = makeAtmo([Math.cos(e), Math.sin(e), 0], o),
    s = A.toRGB(A.sunT(A.alt, [0, 0, 0]));
  const k = lumY(SUN_REF) / lumY(s);
  return (calCache = { key, k, sun: s.map((v, i) => (lumY(s) > 0 ? SUN_REF[i] / (v * k) : 1)) });
}
//
export function skyModel(sun, o = {}) {
  const A = makeAtmo(sun, o),
    P = A.P,
    cal = calibration(o),
    k = cal.k * (P.scale / 14);
  const sunAt = (h) => A.toRGB(A.sunT(h, [0, 0, 0])).map((v, i) => v * k * cal.sun[i] * P.sunCal[i]);
  const warm = cal.sun.map((v) => 1 + (v - 1) * P.carry);
  const rgb = (L, w) => A.toRGB(L).map((v, i) => v * k * PI * P.skyCal[i] * P.skyGain * w[i]);
  const sat = (c) => {
    const y = lumY(c);
    return c.map((v) => Math.max(0, y + (v - y) * P.skySat));
  };
  //
  const split = (r) => {
    const one = [1, 1, 1],
      S = rgb(r.Ls, warm),
      D = rgb(
        r.L.map((v, i) => Math.max(0, v - r.Ls[i])),
        one,
      );
    return { S, D };
  };
  const raw = (r) => {
    const { S, D } = split(r);
    return sat(S.map((v, i) => v + D[i]));
  };
  //
  const soft = (c) => {
    const y = lumY(c);
    if (y <= P.knee) return 1;
    const x = y - P.knee;
    return (P.knee + x / (1 + x * P.glow)) / y;
  };
  const col = (L) => {
    const c = raw(L),
      s = soft(c);
    return c.map((v) => v * s);
  };
  //
  const sunE = sunAt(A.alt),
    hl = Math.hypot(sun[0], sun[2]) || 1;
  //
  const wide = (d) => {
    const ca = (d[0] * sun[0] + d[2] * sun[2]) / ((Math.hypot(d[0], d[2]) || 1) * hl);
    const az = 0.12 + 0.88 * Math.pow(Math.max(0, 0.5 + 0.5 * ca), 1.1),
      y = Math.max(d[1], 0),
      hgt = Math.exp(-y / 0.26) / (1 + 2.5 * Math.pow(Math.max(ca, 0), 12));
    //
    const rs = P.rose * Math.max(0, -ca) ** 1.5 * Math.exp(-(((y - 0.12) / 0.14) ** 2)) * lumY(sunE) * 0.5,
      lf = P.skyLift * Math.min(1, y * 2.5) * 0.3;
    const R = [1.25, 0.95, 0.95],
      U = [0.62, 1.04, 1.6];
    return sunE.map((v, i) => v * P.glowWide * az * hgt + rs * R[i] + lf * U[i]);
  };
  //
  const clean = (d) => {
    const mu = d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2];
    return (1 - Math.pow(Math.max(0, 0.4 + 0.6 * mu), 2.5)) * Math.min(1, 0.3 + Math.max(d[1], 0) * 4);
  };
  const full = (r) => {
    const g = wide(r.d),
      w = clean(r.d),
      c = raw(r).map((v, i) => v * (1 + (P.clearTint[i] - 1) * w) + g[i]),
      s = soft(c);
    return c.map((v) => v * s);
  };
  const sky = (d, opt) => {
    const y = Math.max(d[1], 0.006),
      l = Math.hypot(d[0], d[2]) || 1,
      q = Math.sqrt(1 - y * y) / l,
      dd = [d[0] * q, y, d[2] * q];
    const c = full({ ...A.march(dd, opt), d: dd }),
      f = d[1] < 0 ? 1 - 0.55 * Math.min(1, -d[1] * 2.5) : 1;
    return c.map((v) => v * f);
  };
  return { A, P, k, sunE, sunAt, col, full, wide, raw, split, sat, soft, sky };
}

//
//
export const AIR_NA = 14,
  AIR_EL = [0.012, 0.07, 0.2, 0.36]; //
export function fitAir(sun, o = {}, air = {}) {
  const M = skyModel(sun, o),
    az0 = Math.atan2(sun[2], sun[0]),
    tab = [],
    share = [],
    near_ = [],
    path = air.path || 4;
  const gain = air.gain ?? 1,
    tint = air.tint || [1, 1, 1];
  //
  //
  const near = (d) => {
    const r = M.A.march(d, { N: 16, tmax: 6 }),
      { S, D } = M.split(r);
    return S.map((v, k) => (v + D[k]) / Math.max(1 - r.T[k], 1e-4));
  };
  const loc = M.A.local(M.A.alt + 0.3),
    e = loc.map((x) => (x.r + x.m) / 1000),
    ch = air.chroma ?? 1,
    m = air.density ?? 1;
  const beta = e.map((x) => (e[1] + (x - e[1]) * ch) * m);
  //
  //
  //
  //
  //
  const F0 = { g: 0.6, back: 0.06, ms: 0.15, k: 1, hue: 0.5, knee: 2, fallF: 0, ...(air.local || {}) };
  F0.hueF ??= F0.hue;
  const phase = (c) => (1 - F0.back) * hgJS(c, F0.g) + F0.back * hgJS(c, -0.3);
  const step = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (const [row, y] of AIR_EL.entries())
    for (let i = 0; i < AIR_NA; i++) {
      const az = az0 + PI * (i / (AIR_NA - 1)) ** 2,
        q = Math.sqrt(1 - y * y),
        d = [Math.cos(az) * q, y, Math.sin(az) * q];
      const r = M.A.march(d, { N: 20 });
      let c = M.full({ ...r, d });
      if (row > 2) {
        const y0 = AIR_EL[2],
          q0 = Math.sqrt(1 - y0 * y0),
          d0 = [Math.cos(az) * q0, y0, Math.sin(az) * q0],
          a = near(d0),
          b = near(d),
          c0 = M.full({ ...M.A.march(d0, { N: 20 }), d: d0 });
        c = c0.map((v, k) => (v * b[k]) / Math.max(a[k], 1e-6));
      }
      const { S: S0, D } = M.split(r),
        S = S0.map((v, k) => v + M.wide(d)[k]);
      tab.push(c.map((v, k) => v * gain * tint[k]));
      if (air.local) {
        const r2 = M.A.march(d, { N: 16, tmax: path, phase }),
          all = M.A.toRGB(r2.L.map((v, k) => v + (v - r2.Ls[k]) * F0.ms));
        //
        const op = 1 - Math.exp(-(air.tau ? air.tau(y, beta[1]) : beta[1] * path * 1000));
        const mu = d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2],
          fwd = step(-0.7, 0.3, mu);
        const lev = F0.k * (1 - F0.fallF * fwd * Math.min(1, Math.max(0, (y - 0.09) / 0.27))),
          hue = F0.hue + (F0.hueF - F0.hue) * fwd;
        let q = all.map((v, k) => (v * M.k * PI * lev) / (1 - Math.pow(1 - op, k === 1 ? 1 : beta[k] / beta[1])));
        //
        const yq = lumY(q),
          yc = Math.max(lumY(c), 1e-5),
          s = yq > F0.knee ? (F0.knee + (yq - F0.knee) / (1 + 0.6 * (yq - F0.knee))) / yq : 1;
        q = q.map((v, k) => (v + ((c[k] * yq) / yc - v) * hue) * s * gain);
        near_.push(q);
      }
      //
      const f = lumY(S) / Math.max(1e-6, lumY(S) + lumY(D));
      share.push(Math.min(0.85, Math.max(0.3, f * 0.8 + 0.1)));
    }
  return { beta, H: air.H ?? 1800, tab, local: air.local ? near_ : tab, share, sunE: M.sunE };
}
