export const N = 128,
  SIZE = 256,
  CELL = SIZE / N;
export let X0 = -150,
  Z0 = -90;
export const T0 = -3,
  RATE = 8,
  NF = 80,
  DT = 1 / RATE;
export const LAYERS = 4;
export const GROUP = 8,
  GROUPS = 8192,
  NP = GROUP * GROUPS;
export const MAXR = 8192;

export const DRIVE = {
  reflect: 1.3,
  wash: 0.8,
  next: 1,
  boil: 1,
  wing: 1,
  emit: 1,
  ambient: 0.5,
  crestRoll: 1,
  reach: 1,
  inside: 0.8,
  pre: 0.5,
  crestW: 0.7,
  tEnd: 6.2,
  tStart: -2.6,
  lobes: 380,
  flank: 0,
  line: 0,
  fan: 1,
  measW: 2.4,
  guard: 13,
  lateAt: 2.4,
  lateIn: 0.8,
  gather: 0,
  patch: 30,
  calm: 0,
  keepTr: 1,
  keepRoll: 1,
};

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const sm = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const G = (x) => Math.exp(-x * x);
const NN = N * N;
const X = (i) => X0 + (i + 0.5) * CELL,
  Z = (k) => Z0 + (k + 0.5) * CELL,
  T = (f) => T0 + f * DT;
const fIdx = (t) => clamp(Math.round((t - T0) * RATE), 0, NF - 1);

function rng(seed) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}
function h1(x) {
  const s = Math.sin(x * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

const H1T = new Float64Array(1024);
for (let i = 0; i < 1024; i++) H1T[i] = h1(i - 512);
function n1(x) {
  const i = Math.floor(x),
    f = x - i,
    u = f * f * (3 - 2 * f),
    j = i + 512;
  return j >= 0 && j < 1023 ? mix(H1T[j], H1T[j + 1], u) : mix(h1(i), h1(i + 1), u);
}
function h2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
const H2T = new Float64Array(128 * 128).fill(NaN);
function h2c(x, y) {
  const i = x + 64,
    j = y + 64;
  if (!(i >= 0 && i < 128 && j >= 0 && j < 128)) return h2(x, y);
  const o = j * 128 + i;
  let v = H2T[o];
  if (v !== v) v = H2T[o] = h2(x, y);
  return v;
}
function n2(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y),
    f = x - i,
    g = y - j,
    u = f * f * (3 - 2 * f),
    v = g * g * (3 - 2 * g);
  return mix(mix(h2c(i, j), h2c(i + 1, j), u), mix(h2c(i, j + 1), h2c(i + 1, j + 1), u), v);
}

const BTMP = new Float32Array(NN),
  BSUM = new Float64Array(N);
function blur(a, r = 1, passes = 2) {
  const tmp = BTMP,
    S = BSUM,
    w = 1 / (2 * r + 1);
  for (let p = 0; p < passes; p++) {
    for (let k = 0; k < N; k++) {
      const o = k * N,
        a0 = a[o],
        aN = a[o + N - 1];
      let s = 0,
        i = 0;
      for (let j = -r; j <= r; j++) s += a[o + clamp(j, 0, N - 1)];
      for (; i < r; i++) {
        tmp[o + i] = s * w;
        s += a[o + i + r + 1] - a0;
      }
      for (; i < N - r - 1; i++) {
        tmp[o + i] = s * w;
        s += a[o + i + r + 1] - a[o + i - r];
      }
      for (; i < N; i++) {
        tmp[o + i] = s * w;
        s += aN - a[o + i - r];
      }
    }
    S.fill(0);
    for (let k = -r; k <= r; k++) {
      const o = clamp(k, 0, N - 1) * N;
      for (let i = 0; i < N; i++) S[i] += tmp[o + i];
    }
    for (let k = 0; k < N; k++) {
      const o = k * N,
        hi = Math.min(N - 1, k + r + 1) * N,
        lo = Math.max(0, k - r) * N;
      for (let i = 0; i < N; i++) {
        const s = S[i];
        a[o + i] = s * w;
        S[i] = s + (tmp[hi + i] - tmp[lo + i]);
      }
    }
  }
  return a;
}

const kChurn = Math.exp(-DT / 5),
  kWake = Math.exp(-DT / 7),
  kRelax = Math.exp(-DT / 3);
function advect({ XS, ZS, fu, fv, gen, churn, churn2, wake, wake2, Dx, Dx2, Dz, Dz2, age, age2 }) {
  const x0 = X0,
    z0 = Z0;
  for (let k = 0; k < N; k++)
    for (let i = 0; i < N; i++) {
      const q = k * N + i,
        mx = fu[q] * DT,
        mz = fv[q] * DT,
        x = XS[i] - mx,
        z = ZS[k] - mz,
        g = gen[q];
      const tu = clamp((x - x0) / CELL - 0.5, 0, N - 1.001),
        tv = clamp((z - z0) / CELL - 0.5, 0, N - 1.001),
        ti = tu | 0,
        tk = tv | 0;
      const a = tu - ti,
        c_ = tv - tk,
        j = tk * N + ti,
        ia = 1 - a,
        ic = 1 - c_;
      churn2[q] = Math.min(
        1.5,
        Math.max(
          ((churn[j] * ia + churn[j + 1] * a) * ic + (churn[j + N] * ia + churn[j + N + 1] * a) * c_) * kChurn,
          g,
        ),
      );
      const w0 = ((wake[j] * ia + wake[j + 1] * a) * ic + (wake[j + N] * ia + wake[j + N + 1] * a) * c_) * kWake;
      wake2[q] = Math.min(1.5, Math.max(w0, g * 0.9) + 0);
      const reset = clamp(g * 0.1);
      const relax = kRelax * (1 - reset);
      Dx2[q] = ((Dx[j] * ia + Dx[j + 1] * a) * ic + (Dx[j + N] * ia + Dx[j + N + 1] * a) * c_ + mx) * relax;
      Dz2[q] = ((Dz[j] * ia + Dz[j + 1] * a) * ic + (Dz[j + N] * ia + Dz[j + N + 1] * a) * c_ + mz) * relax;
      age2[q] =
        ((age[j] * ia + age[j + 1] * a) * ic + (age[j + N] * ia + age[j + N + 1] * a) * c_ + DT) * (1 - clamp(g * 0.6));
    }
}

function store(
  { out, fu, fv, dh, churn, roll, face, wake, thin, Dx, Dz, age, shore, rvx, rvz, inside, gen, birth, bvx, bvz, rollF },
  b,
) {
  for (let q = 0; q < NN; q++) {
    const p = (b + q) * LAYERS * 4;
    out[p] = fu[q];
    out[p + 1] = fv[q];
    out[p + 2] = dh[q];
    out[p + 3] = churn[q];
    out[p + 4] = roll[q];
    out[p + 5] = face[q];
    out[p + 6] = wake[q];
    out[p + 7] = thin[q];
    const ex = Dx[q],
      ez = Dz[q];
    if (ex === 0 && ez === 0) {
      out[p + 8] = ex;
      out[p + 9] = ez;
    } else {
      const dl = Math.hypot(ex, ez),
        dk = 1 / (1 + dl / 10);
      out[p + 8] = ex * dk;
      out[p + 9] = ez * dk;
    }
    out[p + 10] = Math.min(age[q], 8);
    out[p + 11] = shore[q];
    out[p + 12] = rvx[q];
    out[p + 13] = rvz[q];
    out[p + 14] = inside[q];
    out[p + 15] = gen[q];
  }
  birth.set(gen, b);
  bvx.set(rvx, b);
  bvz.set(rvz, b);
  rollF.set(roll, b);
}

function compose(
  {
    XS,
    ZS,
    rowX,
    rowH,
    HL,
    shore,
    inside,
    RD,
    cSEA,
    cED,
    cGD,
    cHK,
    cHX,
    TR,
    su,
    sv,
    near,
    cDEC,
    carried,
    c,
    cL,
    shs,
    cZN,
    STREAM,
    cDX,
    cDZ,
    now,
    breakers,
    cMT,
    bg,
    bh,
    bu,
    bv,
    se,
    FR,
    f90,
    sl,
    cAL,
    tHit,
    cNZ,
    ANG,
    nx_,
    nz_,
    cIN,
    fu,
    fv,
    dh,
    roll,
    face,
    thin,
    gen,
    rvx,
    rvz,
    bkind,
    plainFan,
    noFan,
    fanG,
    nextG,
    quiet,
  },
  { f, t, b, crestOn0, guardOn, after, washOn, gone9, zr0, zr1, carry, grow, spT, mA, mB, fanT, nNow, nextOn },
) {
  for (let k = 0; k < N; k++) {
    const z = ZS[k],
      r = f * N + k,
      cxr = rowX[r],
      chr = rowH[r];
    const crestOn = HL ? mix(crestOn0, (1 - sm(1.8, 3.6, t)) * sm(T0, T0 + 0.5, t), sm(15, 40, z * HL.side)) : crestOn0;
    const rowOn = crestOn > 0 && chr > 1,
      wf = chr * 0.9 + 3,
      wb = chr * 2.2 + 4;
    let kk = 0,
      segK = 0,
      reachC = 0,
      outH = 0,
      peelK = 0,
      deep = 0,
      gH = 0,
      gR = 0;
    if (rowOn) {
      kk = crestOn * sm(2.5, 6, chr);
      segK = kk * clamp((0.35 + 0.9 * n1(z / 18 + 2.0 + t * 0.3)) * mix(0.8, 1.2, grow));
      reachC = wf * mix(0.25, 0.5, grow) * (0.5 + 1.0 * n1(z / 11 + t * 0.5));
      if (HL) {
        outH = sm(10, 45, z * HL.side);
        const peel = sm(0.3, 0.7, n1((z - 9 * t) / 26 + 4.0));
        deep = (7 + 8 * peel) * mix(0.8, 1.15, grow);
        peelK = kk * (0.6 + 0.4 * peel);
        gH = mix(1.0, 0.8, outH);
        gR = 1 - sm(HL.reach * 0.6, HL.reach, z * HL.side);
      }
    }
    for (let i = 0; i < N; i++) {
      const q = k * N + i,
        x = XS[i],
        sh = shore[q],
        ins = inside[q];
      const rd = RD[q];
      const sea = cSEA[q],
        ed = cED[q];
      const guard = 1 - guardOn * cGD[q];
      const hk = cHK[q] * guard * cHX[q];
      let h = 0,
        ro = 0,
        fa = 0,
        th = 0,
        g = 0,
        vx = 0,
        vz = 0,
        kind = 0;
      const tr = TR[b + q];
      let u0 = su[q],
        v0 = sv[q];
      if (tr < 1) {
        const nq = near[q],
          dec = cDEC[q];
        u0 = mix(su[nq] * dec + (carried ? su[q] * (1 - dec) * 0.5 : 0), su[q], tr);
        v0 = mix(sv[nq] * dec + (carried ? sv[q] * (1 - dec) * 0.5 : 0), sv[q], tr);
      }
      let u = u0 * carry + 0.8,
        v = v0 * carry;
      if (rowOn) {
        const uc = x - cxr;
        if (uc > -60 && uc < 50) {
          if (!carried && !HL) {
            const ext = (1 - ins) * sm(2, 16, sh) * ed;
            if (ext !== 0 || !quiet) h += prof(uc + 3, wf * 1.3, wb) * Math.min(chr, 12) * 0.25 * ext;
            u += c * 0.3 * G(uc / wf) * ext;
          }
          const rr = segK * (1 - sm(reachC * 0.6, reachC * 1.15, uc)) * sm(-2, 1.5, uc) * sm(1, 8, sh);
          ro = rr;
          vx = c;
          vz = 0;
          fa = kk * sm(-1, 3, uc) * (1 - sm(wf, wf * 2, uc));
          th = kk * G((uc - wf * 0.3) / (wf * 0.4));
          fa = Math.max(fa, kk * 0.7 * sm(-wb * 1.6, -wb * 0.6, uc) * (1 - sm(-4, 2, uc)));
          g = rr * 0.5;
          kind = 1;
          if (HL) {
            const r2 =
              peelK *
              (1 - sm(deep * 0.5, deep * 1.2, uc)) *
              sm(-12, -4, uc) *
              Math.max(sm(4, 14, sh), outH * sm(0, 6, shs[q] + 4));
            ro = r2;
            vx = cL;
            g = r2 * gH * gR;
          }
        }
      }
      const zone = after > 0 ? (1 - sm(zr0, zr1, rd)) * cZN[q] : 0;
      if (after > 0) {
        const sp = spT * zone * (1 - 0.55 * ins) * (0.5 + 1.0 * STREAM[q]);
        u += cDX[q] * sp;
        v += cDZ[q] * sp;
      }
      let refl = 0;
      for (let n = 0; n < nNow; n++) {
        const Fr = now[n];
        if (Fr.lat[q] <= 0) continue;
        const ar = Fr.R[q],
          uc = ar - (Fr.adv + Fr.bend[q]);
        if (uc < -45 || uc > 35) continue;
        const A = (Fr.A * Fr.lat[q] * Fr.on * Fr.off) / (1 + Fr.tau * 0.08);
        const wf = Fr.wf,
          wb = Fr.wb;
        if (hk !== 0 || !quiet || !(A >= 0 && A < 1e9)) h += prof(uc, wf, wb) * A * hk;
        const dx_ = (x - Fr.x) / ar,
          dz_ = (z - Fr.z) / ar;
        const push = G(uc / (wf * 1.3)) * A * 0.9;
        u += dx_ * push;
        v += dz_ * push;
        if (nextOn) refl = Math.max(refl, G(uc / (wf * 1.5)) * clamp(A / 2.5));
        const brk = Fr.bk * clamp(A / 2.2) * Fr.seg[q] * guard * sea;
        const reach = wf * Fr.rch[q];
        const rr = brk * (1 - sm(reach * 0.5, reach * 1.2, uc)) * sm(-4, 0, uc);
        if (rr > ro) {
          ro = rr;
          vx = dx_ * Fr.c;
          vz = dz_ * Fr.c;
        }
        if (rr > g) {
          g = rr;
          kind = 2;
        }
        fa = Math.max(fa, sm(-1, 2.5, uc) * (1 - sm(wf, wf * 2, uc)) * clamp(A / 3.5) * hk);
        if (hk !== 0 || !quiet || !(A >= 0 && A < 1e9))
          th = Math.max(th, G((uc - wf * 0.3) / (wf * 0.4)) * clamp(A / 4) * hk);
      }
      if (nextOn)
        for (let n = 0; n < breakers.length; n++) {
          const K = breakers[n];
          const kx = x - K.x,
            kz = z - K.z,
            uc = kx * K.dx + kz * K.dz - K.c * (t - K.t);
          if (uc < -25 || uc > 30) continue;
          const ac = -kx * K.dz + kz * K.dx,
            lat = 1 - sm(K.span * 0.7, K.span * 1.3, Math.abs(ac));
          if (lat <= 0) continue;
          const wf = K.H * 1.9 + 2;
          const body = G(uc / (wf * 1.2)) * lat * (1 - ins);
          const meet = Math.max(refl, zone * washOn * 0.6) * cMT[q];
          const col = body * meet * nextG * hk;
          h += col * 1.8;
          const push = body * 2.5 * after;
          u += K.dx * push;
          v += K.dz * push;
          const rr = col * (1 - sm(wf * 0.6, wf * 1.4, uc)) * sm(-6, 0, uc);
          if (rr > g) {
            g = rr;
            kind = 4;
            vx = K.dx * K.c * 0.6;
            vz = K.dz * K.c * 0.6;
          }
          if (rr * 0.8 > ro) {
            ro = rr * 0.8;
          }
        }
      if (bg[q] > 0) {
        h += bh[q] * hk;
        u += bu[q];
        v += bv[q];
        if (bg[q] > g) {
          g = bg[q];
          kind = 5;
          vx = bu[q];
          vz = bv[q];
        }
      }
      const meas = Math.max(se[q] * mA, clamp(FR[b + q] / f90) * gone9 * mB, sl[q] * 1.2) * tr * sea;
      if (meas > g) {
        g = meas;
        kind = 0;
        vx = u0;
        vz = v0;
      }
      if (after > 0 && !(sea === 0 && g >= 0 && plainFan)) {
        const al = cAL[q];
        const ga =
          al === 0 && plainFan
            ? 0
            : al * sm(tHit + rd / 25 - 0.3, tHit + rd / 25 + 0.8, t) * 0.7 * (0.5 + n1(cNZ[q] + t * 0.5));
        const fan =
          (zone === 0 && plainFan) || noFan
            ? 0
            : zone * after * sm(0.4, 0.65, STREAM[q] + 0.25 * (n2(rd / 16 - t * 0.4, ANG[q] * 6) - 0.5)) * fanT;
        const gg = Math.max(ga, fan * 0.85 * fanG) * sea;
        if (gg > g) {
          g = gg;
          kind = 6;
          vx = u;
          vz = v;
        }
      }
      const into = u * nx_[q] + v * nz_[q];
      if (into < 0) {
        const kk = cIN[q];
        u -= nx_[q] * into * kk;
        v -= nz_[q] * into * kk;
      }
      fu[q] = u;
      fv[q] = v;
      dh[q] = h > 0 ? 8 * Math.tanh(h / 8) : h;
      roll[q] = ro * ed;
      face[q] = fa * ed;
      thin[q] = th * ed;
      gen[q] = g * ed;
      rvx[q] = vx;
      rvz[q] = vz;
      bkind[b + q] = kind;
    }
  }
}

function gather(su, sv, se, sl, U, V, E, LAND, b, e50, e95, l90) {
  const se0 = sm(e50, e95, 0),
    sl0 = clamp(0 / l90, 0, 1.5);
  let any = (Object.is(se0, 0) ? 0 : 1) | (Object.is(sl0, 0) ? 0 : 2);
  for (let q = 0; q < NN; q++) {
    su[q] = U[b + q];
    sv[q] = V[b + q];
    const e = E[b + q],
      l = LAND[b + q];
    if (e === 0) se[q] = se0;
    else {
      se[q] = sm(e50, e95, e);
      any |= 1;
    }
    if (l === 0) sl[q] = sl0;
    else {
      sl[q] = clamp(l / l90, 0, 1.5);
      any |= 2;
    }
  }
  return any;
}
function pct(arr, q) {
  if (!arr.length) return 0;
  const a = Float32Array.from(arr).sort();
  return a[Math.min(a.length - 1, Math.floor(q * a.length))];
}

function prof(u, wf, wb) {
  const w = mix(wb, wf, sm(-4, 4, u)),
    x = Math.sqrt(u * u + 3) / w;
  return Math.exp(-Math.pow(x, 1.6)) - 0.18 * G((u - wf * 2.0) / (wf * 1.3));
}

const NF0 = NF;
let NFX = NF;
export function buildDrive(src, bedAt, opt = {}) {
  const NM = NF0,
    NF = (NFX = src.tail ? clamp(Math.ceil((src.tail.end + 0.25 - T0) * RATE) + 1, NF0, 128) : NF0);
  const fIdx = (t) => clamp(Math.round((t - T0) * RATE), 0, NF - 1);
  const O = { ...DRIVE, ...(src.tune || {}), ...opt };
  [X0, Z0] = src.origin || [-150, -90];
  const box = src.box;
  const bed = new Float32Array(NN),
    shore = new Float32Array(NN);
  for (let k = 0; k < N; k++)
    for (let i = 0; i < N; i++) {
      const b = bedAt(X(i), Z(k));
      bed[k * N + i] = Number.isFinite(b) ? b : -20;
    }
  const rock = new Float32Array(NN);
  for (let q = 0; q < NN; q++) rock[q] = bed[q] > -0.5 ? 1 : 0;
  const rockB = blur(Float32Array.from(rock), 2, 1);
  for (let q = 0; q < NN; q++) shore[q] = rock[q] && rockB[q] > 0.3 ? 0 : 1e3;
  const d1 = CELL,
    d2 = CELL * 1.4142;
  for (let k = 0; k < N; k++)
    for (let i = 0; i < N; i++) {
      const q = k * N + i;
      let s = shore[q];
      if (i > 0) s = Math.min(s, shore[q - 1] + d1);
      if (k > 0) {
        s = Math.min(s, shore[q - N] + d1);
        if (i > 0) s = Math.min(s, shore[q - N - 1] + d2);
        if (i < N - 1) s = Math.min(s, shore[q - N + 1] + d2);
      }
      shore[q] = s;
    }
  for (let k = N - 1; k >= 0; k--)
    for (let i = N - 1; i >= 0; i--) {
      const q = k * N + i;
      let s = shore[q];
      if (i < N - 1) s = Math.min(s, shore[q + 1] + d1);
      if (k < N - 1) {
        s = Math.min(s, shore[q + N] + d1);
        if (i < N - 1) s = Math.min(s, shore[q + N + 1] + d2);
        if (i > 0) s = Math.min(s, shore[q + N - 1] + d2);
      }
      shore[q] = s;
    }
  for (let q = 0; q < NN; q++) shore[q] = Math.min(shore[q], 150);
  const shs = blur(Float32Array.from(shore), 3, 2);
  const nx_ = new Float32Array(NN),
    nz_ = new Float32Array(NN);
  for (let k = 1; k < N - 1; k++)
    for (let i = 1; i < N - 1; i++) {
      const q = k * N + i,
        gx = shs[q + 1] - shs[q - 1],
        gz = shs[q + N] - shs[q - N],
        l = Math.hypot(gx, gz) || 1;
      nx_[q] = gx / l;
      nz_[q] = gz / l;
    }
  const inside = new Float32Array(NN),
    outD = new Float32Array(NN);
  for (let k = 0; k < N; k++)
    for (let i = 0; i < N; i++) {
      const q = k * N + i,
        x = X(i),
        z = Z(k);
      const ex = Math.max(box[0] - x, x - box[2]),
        ez = Math.max(box[1] - z, z - box[3]);
      const d = src.outAt
        ? src.outAt(x, z)
        : Math.hypot(Math.max(ex, 0), Math.max(ez, 0)) + Math.min(Math.max(ex, ez), 0);
      outD[q] = d;
      inside[q] = 1 - sm(-8, 4, d);
    }
  const F = NF * NN;
  const H = new Float32Array(F),
    U = new Float32Array(F),
    V = new Float32Array(F),
    FR = new Float32Array(F),
    TR = new Float32Array(F),
    OWN = new Float32Array(F);
  const o = new Float32Array(8);
  const [s0, s1] = src.span;
  const active = [];
  for (let q = 0; q < NN; q++) if (src.carried || outD[q] < 6) active.push(q);
  for (let f = 0; f < NF; f++) {
    const t = clamp(T(f), s0, s1),
      b = f * NN;
    for (const q of active) {
      src.sample(X(q % N), Z((q / N) | 0), t, o);
      H[b + q] = o[0];
      U[b + q] = o[1];
      V[b + q] = o[2];
      FR[b + q] = o[4];
      TR[b + q] = o[5];
      OWN[b + q] = o[6];
    }
  }
  const open = (q) => shore[q] > 3;
  const lipOf = (f, k, xa, xb, needW) => {
    const b = f * NN + k * N;
    let best = -1e9,
      bi = -1,
      lo = 1e9;
    const i0 = clamp(Math.floor((xa - X0) / CELL), 0, N - 1),
      i1 = clamp(Math.floor((xb - X0) / CELL), 0, N - 1);
    for (let i = i0; i <= i1; i++) {
      const q = k * N + i;
      if (shore[q] < 3) continue;
      if (needW && Math.max(TR[b + i], OWN[b + i]) < 0.3) continue;
      const h = H[b + i];
      if (h > best) {
        best = h;
        bi = i;
      }
      if (h < lo) lo = h;
    }
    if (bi < 0) return null;
    let i = bi;
    const thr = best - Math.max(0.8, 0.12 * (best - Math.min(lo, 0)));
    while (i < N - 2 && H[b + i + 1] > thr && shore[k * N + i + 1] >= 3 && i - bi < 15) i++;
    const h0 = H[b + i],
      h1_ = H[b + i + 1],
      fr = h0 > h1_ ? clamp((h0 - thr) / (h0 - h1_)) : 0;
    return [X(i) + fr * CELL, best, lo];
  };
  const ta = Math.max(s0 + 0.1, -1.6),
    tb = -0.4;
  const track = [];
  for (let f = fIdx(ta); f <= fIdx(tb); f++) {
    let sx = 0,
      sw = 0,
      top = 0,
      low = 1e9;
    for (let k = 0; k < N; k++) {
      const z = Z(k);
      if (z < box[1] + 6 || z > box[3] - 6) continue;
      const L = lipOf(f, k, box[0] + 2, 8, false);
      if (!L) continue;
      if (L[2] < low) low = L[2];
      if (L[1] > 1) {
        sx += L[0] * L[1];
        sw += L[1];
        top = Math.max(top, L[1]);
      }
    }
    if (sw > 0) track.push([T(f), sx / sw, top, low]);
  }
  let c = src.wave?.c || 12,
    xc0 = -8,
    top = src.wave?.H || 12,
    low = -4;
  if (track.length >= 3) {
    let mt = 0,
      mx = 0;
    for (const [t, x] of track) {
      mt += t;
      mx += x;
    }
    mt /= track.length;
    mx /= track.length;
    let a = 0,
      b = 0;
    for (const [t, x] of track) {
      a += (t - mt) * (x - mx);
      b += (t - mt) ** 2;
    }
    const cf = b > 0 ? a / b : c;
    if (cf > 6 && cf < 22) c = src.carried && src.wave?.c ? src.wave.c : clamp(cf, c * 0.85, c * 1.15);
    xc0 = clamp(mx - c * mt, -40, 10);
    top = clamp(
      pct(
        track.map((r) => r[2]),
        0.7,
      ),
      5,
      20,
    );
    low = clamp(
      pct(
        track.map((r) => r[3]),
        0.5,
      ),
      -10,
      0,
    );
  }
  const Hw = clamp(top - low, 8, 24);
  const depth = src.wave?.depth || 14;
  const cRef = clamp(Math.min(Math.sqrt(9.81 * depth), Math.max(c, 10.5)), 8, 13);
  const rowX = new Float32Array(NF * N),
    rowH = new Float32Array(NF * N),
    rowK = new Float32Array(NF * N);
  const zc = (box[1] + box[3]) / 2,
    zHalf = (box[3] - box[1]) / 2;
  const wing = (z) => Math.max(0, Math.abs(z - zc) - zHalf * 0.6);
  const HL = O.line > 0 && src.hostLine ? src.hostLine : null;
  const hostX = new Float32Array(N);
  if (HL) for (let k = 0; k < N; k++) hostX[k] = HL.x(Z(k));
  const cL = HL ? HL.c : c;
  for (let f = 0; f < NF; f++) {
    const t = T(f),
      xm = xc0 + c * t;
    for (let k = 0; k < N; k++) {
      const z = Z(k),
        r = f * N + k;
      const guess = HL ? hostX[k] + cL * t : xm - 0.25 * wing(z);
      rowX[r] = guess;
      if (t > (HL ? 4 : 2)) continue;
      const L = HL
        ? t < 0.3
          ? lipOf(f, k, guess - 14, guess + 16, true)
          : null
        : lipOf(f, k, guess - 30, guess + 25, true);
      if (L && L[1] > 2.5) {
        rowX[r] = L[0];
        rowH[r] = L[1];
        rowK[r] = 1;
      }
    }
  }
  if (HL) {
    let last = 0,
      lastH = top;
    for (let f = 0; f < NF; f++) {
      const r0 = f * N,
        t = T(f);
      let s = 0,
        n = 0,
        hs = 0;
      for (let k = 0; k < N; k++)
        if (rowK[r0 + k] && Z(k) * HL.side > 0) {
          s += rowX[r0 + k] - (hostX[k] + cL * t);
          hs += rowH[r0 + k];
          n++;
        }
      const dOff = n > 2 ? clamp(s / n, -8, 8) : last;
      last = f ? mix(last, dOff, 0.3) : dOff;
      if (n > 2) lastH = hs / n;
      const hh = lastH;
      for (let k = 0; k < N; k++) {
        const z = Z(k),
          r = r0 + k,
          base = hostX[k] + cL * t,
          e = Math.max(0, z * HL.side - 20);
        const carried = base + last * (1 - sm(0, 60, e));
        rowX[r] = rowK[r]
          ? mix(carried, clamp(rowX[r], carried - 5, carried + 5), 0.5 * (1 - sm(-0.3, 0.3, t)))
          : carried;
        rowH[r] = rowK[r] ? Math.max(rowH[r], hh * 0.8) : z * HL.side > 0 ? Math.max(hh, 9) * O.line : 0;
      }
      for (const A of [rowX, rowH]) {
        const tmp = A.slice(r0, r0 + N);
        for (let k = 0; k < N; k++) {
          let s2 = 0;
          for (let j = -6; j <= 6; j++) s2 += tmp[clamp(k + j, 0, N - 1)];
          A[r0 + k] = s2 / 13;
        }
      }
    }
  } else
    for (let f = 0; f < NF; f++) {
      const r0 = f * N;
      let lo = -1,
        hi = -1;
      for (let k = 0; k < N; k++)
        if (rowK[r0 + k]) {
          if (lo < 0) lo = k;
          hi = k;
        }
      if (lo < 0) continue;
      const avg = (A, k0, dir) => {
        let s = 0,
          n = 0;
        for (let j = 2; j < 8; j++) {
          const k = clamp(k0 + dir * j, 0, N - 1);
          if (rowK[r0 + k]) {
            s += A[r0 + k];
            n++;
          }
        }
        return n ? s / n : A[r0 + k0];
      };
      const xl = avg(rowX, lo, 1),
        hl = avg(rowH, lo, 1),
        xh = avg(rowX, hi, -1),
        hh = avg(rowH, hi, -1);
      for (let k = 0; k < N; k++) {
        if (rowK[r0 + k]) continue;
        if (k > lo && k < hi) {
          let a = k;
          while (!rowK[r0 + a]) a--;
          let b = k;
          while (!rowK[r0 + b]) b++;
          const u = (k - a) / (b - a);
          rowX[r0 + k] = mix(rowX[r0 + a], rowX[r0 + b], u);
          rowH[r0 + k] = mix(rowH[r0 + a], rowH[r0 + b], u);
          continue;
        }
        const e = (k < lo ? lo - k : k - hi) * CELL;
        rowX[r0 + k] = (k < lo ? xl : xh) - 0.3 * e;
        rowH[r0 + k] = src.carried ? 0 : (k < lo ? hl : hh) * (1 - sm(5, 45, e)) * O.wing;
      }
      for (const A of [rowX, rowH]) {
        const tmp = A.slice(r0, r0 + N);
        for (let k = 0; k < N; k++) {
          let s = 0;
          for (let j = -4; j <= 4; j++) s += tmp[clamp(k + j, 0, N - 1)];
          A[r0 + k] = s / 9;
        }
      }
    }
  const E = new Float32Array(F);
  const series = [];
  const cells = [];
  for (let q = 0; q < NN; q++) if (inside[q] > 0.5 && shore[q] > 1) cells.push(q);
  for (let f = 1; f < NF - 1; f++) {
    const b = f * NN,
      t = T(f);
    let imp = 0,
      cx = 0,
      cz = 0,
      back = 0,
      nb = 0,
      fall = 0,
      fx = 0,
      fz = 0;
    const valid = t > s0 && t < s1;
    for (const q of cells) {
      const h = H[b + q],
        u = U[b + q],
        v = V[b + q];
      const vy = (H[b + NN + q] - H[b - NN + q]) / (2 * DT);
      let e = 0;
      const gate = valid ? sm(1, 5, Math.hypot(u, v) + Math.abs(vy) * 0.7) : 0;
      if (valid) {
        const du = (U[b + q + 1] - U[b + q - 1]) / (2 * CELL),
          dv = (V[b + q + N] - V[b + q - N]) / (2 * CELL);
        const conv = Math.max(0, -(du + dv));
        const vort = Math.abs(V[b + q + 1] - V[b + q - 1] - (U[b + q + N] - U[b + q - N])) / (2 * CELL);
        const acc = Math.hypot(U[b + NN + q] - U[b - NN + q], V[b + NN + q] - V[b - NN + q]) / (2 * DT);
        const curv = Math.max(0, -(H[b + q + 1] + H[b + q - 1] + H[b + q + N] + H[b + q - N] - 4 * h) / (CELL * CELL));
        const hitRock = Math.max(0, -(u * nx_[q] + v * nz_[q])) * (1 - sm(4, 16, shore[q]));
        e = (conv * 1.5 + vort * 0.6 + acc * 0.06 + curv * 3 + hitRock * 0.15 + Math.max(0, -vy - 3) * 0.08) * gate;
      }
      E[b + q] = e;
      const x = X(q % N),
        z = Z((q / N) | 0);
      if (t > -0.6 && t < 2 && x > -30) {
        const w = e * e;
        imp += w;
        cx += x * w;
        cz += z * w;
      }
      if (x < -8 && x > -50 && shore[q] > 8) {
        back += -u;
        nb++;
      }
      if (t > 0.8 && vy < -2 && x > -35) {
        const w = -vy - 2;
        fall += w;
        fx += x * w;
        fz += z * w;
      }
    }
    series[f] = { t, imp, cx, cz, back: nb ? back / nb : 0, fall, fx, fz };
  }
  let ix = 0,
    iz = 0,
    iw = 0,
    it = 0;
  for (const s of series)
    if (s && s.imp > 0) {
      ix += s.cx;
      iz += s.cz;
      iw += s.imp;
      it += s.t * s.imp;
    }
  const hit = iw > 0 ? [clamp(ix / iw, -20, 10), clamp(iz / iw, box[1] + 5, box[3] - 5)] : [-5, zc];
  const tHit = iw > 0 ? clamp(it / iw - 0.4, -0.2, 0.8) : 0.2;
  let washV = 0,
    tWash = 2.5;
  for (const s of series) if (s && s.t > 0.5 && s.t < 6) washV = Math.max(washV, s.back);
  for (const s of series)
    if (s && s.t > 0.3 && s.back > Math.max(0.8, washV * 0.4)) {
      tWash = s.t;
      break;
    }
  tWash = clamp(tWash, 1.0, 3.2);
  const wash = clamp(washV, 2.5, 7);
  const LAND = new Float32Array(F);
  let lt = 0,
    lw = 0;
  const land = src.land || [];
  for (let j = 0; j < land.length; j += 4) {
    const t = land[j];
    if (t < 0.3 || t > T(NF - 1)) continue;
    const inM9 = t <= T(NM - 1);
    let i = Math.floor((land[j + 1] - X0) / CELL),
      k = Math.floor((land[j + 2] - Z0) / CELL);
    if (i < 1 || k < 1 || i >= N - 1 || k >= N - 1) continue;
    let q = k * N + i,
      steps = 0;
    while (shore[q] < 3 && steps++ < 14) {
      const gx = nx_[q],
        gz = nz_[q];
      if (!gx && !gz) break;
      i = clamp(Math.round(i + gx * 1.2), 1, N - 2);
      k = clamp(Math.round(k + gz * 1.2), 1, N - 2);
      q = k * N + i;
    }
    if (shore[q] < 3) continue;
    const w = land[j + 3] * (steps ? 0.5 : 1);
    LAND[fIdx(t + steps * 0.15) * NN + q] += w;
    if (inM9) {
      lt += t * w;
      lw += w;
    }
  }
  for (const q of cells)
    for (let f = fIdx(0.8); f < NF - 1; f++) {
      const b = f * NN,
        vy = (H[b + NN + q] - H[b - NN + q]) / (2 * DT);
      if (vy < -3 && T(f) < s1 && shore[q] < 30)
        LAND[b + q] += (-vy - 3) * (lw > 0 ? 0.02 : 1) * (lw > 0 ? lw / 2000 : 1);
    }
  let tFall = lw > 0 ? lt / lw : 0;
  if (!lw) {
    let a = 0,
      b = 0;
    for (const s of series)
      if (s && s.t < T(NM - 1)) {
        a += s.t * s.fall;
        b += s.fall;
      }
    tFall = b ? a / b : 3;
  }
  tFall = clamp(tFall, 2.2, 3.6);
  const samp = [];
  for (let f = fIdx(-0.5); f < NM - 1; f += 2)
    for (let j = 0; j < cells.length; j += 3) {
      const e = E[f * NN + cells[j]];
      if (e > 0) samp.push(e);
    }
  const e50 = pct(samp, 0.6),
    e95 = Math.max(pct(samp, 0.97), e50 + 1e-3);
  const lsamp = [];
  for (let j = 0; j < NM * NN; j += 1) if (LAND[j] > 0) lsamp.push(LAND[j]);
  const l90 = Math.max(pct(lsamp, 0.9), 1e-6);
  const fsamp = [];
  for (let f = fIdx(0); f < NM - 1; f += 3)
    for (let j = 0; j < cells.length; j += 2) {
      const e = FR[f * NN + cells[j]];
      if (e > 0.01) fsamp.push(e);
    }
  const f90 = Math.max(pct(fsamp, 0.9), 0.1);
  const ampK = clamp(Hw / 18, 0.8, 1.1);
  let lean = 0.7;
  if (src.view) {
    let a = Math.PI - Math.atan2(src.view[1], src.view[0]);
    if (a > Math.PI) a -= 2 * Math.PI;
    lean = clamp(a * 0.45, -0.9, 0.9);
  }
  const side = lean < 0 ? -1 : 1;
  const fronts = [
    {
      t: tHit,
      x: hit[0] + 12,
      z: hit[1],
      c: cRef * 1.1,
      A: 5.0 * ampK * O.reflect,
      r0: 14,
      life: 8,
      brk: 1.0,
      seed: 3.1,
      dir: Math.PI - lean,
      spread: 1.4,
    },
    {
      t: mix(tHit, tFall, 0.5),
      x: hit[0] + 10,
      z: hit[1] + 14 * side,
      c: cRef,
      A: 4.0 * ampK * O.reflect,
      r0: 12,
      life: 7,
      brk: 0.95,
      seed: 8.7,
      dir: Math.PI - lean - 0.1 * side,
      spread: 1.2,
    },
    {
      t: tFall,
      x: hit[0] + 8,
      z: hit[1] - 4 * side,
      c: cRef * 0.95,
      A: 3.6 * ampK * O.reflect,
      r0: 12,
      life: 7,
      brk: 0.9,
      seed: 5.3,
      dir: Math.PI - lean + 0.15 * side,
      spread: 1.2,
    },
  ];
  if (O.flank > 0) {
    const out = (side * Math.PI) / 2,
      A = O.flank * ampK;
    fronts[0] = { ...fronts[0], dir: out + side * 0.35, spread: 1.1 };
    fronts.push(
      {
        t: tHit + 0.1,
        x: hit[0] + 14,
        z: hit[1] + side * 8,
        c: cRef * 1.15,
        A: 4.2 * A,
        r0: 18,
        life: 6,
        brk: 1.0,
        seed: 2.3,
        dir: out - side * 0.75,
        spread: 1.0,
      },
      {
        t: mix(tHit, tFall, 0.55),
        x: hit[0] + 34,
        z: hit[1] + side * 10,
        c: cRef * 1.1,
        A: 3.6 * A,
        r0: 16,
        life: 6,
        brk: 0.95,
        seed: 6.1,
        dir: out - side * 0.6,
        spread: 1.0,
      },
    );
    if (O.seen > 0) fronts.splice(1, 2);
  }
  const seenK = (f, q) => {
    if (!(O.seen > 0) || !HL) return 1;
    const k = (q / N) | 0,
      z = Z(k) * side,
      back = hostX[k] + cL * T(f) - X(q % N);
    return (
      sm(-10, 15, z) *
      (1 - 0.85 * sm(18, 45, back) * sm(30, 60, z)) *
      (T(f) > 0.5 ? 1 - 0.8 * sm(-10, -35, X(q % N) - hit[0]) : 1)
    );
  };
  const breakers = (src.breakers || []).map((k) => ({ ...k }));
  const R = rng(1234);
  const boils = [];
  {
    const cand = [];
    for (let f = fIdx(0.5); f < NM - 4; f += 3)
      for (let k = 2; k < N - 2; k += 2)
        for (let i = 2; i < N - 2; i += 2) {
          let s = 0;
          for (let g = 0; g < 3; g++)
            for (let dk = -1; dk <= 1; dk++)
              for (let di = -1; di <= 1; di++) s += LAND[(f + g) * NN + (k + dk) * N + i + di];
          if (s > l90) cand.push([s, T(f), X(i), Z(k)]);
        }
    cand.sort((a, b) => b[0] - a[0]);
    for (const [s, t, x, z] of cand) {
      if (boils.length >= 14) break;
      if (boils.some((b) => Math.hypot(b.x - x, b.z - z) < 9 && Math.abs(b.t - t) < 1.5)) continue;
      boils.push({ t, x, z, r: 4 + 3 * clamp(s / (l90 * 12)), a: 1.3, src: 1 });
    }
    let tries = 0,
      n = 0;
    while (n < (O.seen > 0 ? 8 : 22) && tries++ < 500) {
      const ang =
          (O.flank > 0 && (n % 3 || O.seen > 0) ? (side * Math.PI) / 2 - side * 0.7 : Math.PI - lean * 0.85) +
          (R() - 0.5) * (O.flank > 0 ? 1.8 : 2.6),
        t = tHit + 0.8 + R() * 4.8,
        r = 14 + R() * Math.min(75, 20 + 14 * (t - tHit)) * O.reach;
      const x = hit[0] + Math.cos(ang) * r,
        z = hit[1] + Math.sin(ang) * r;
      const i = Math.floor((x - X0) / CELL),
        k = Math.floor((z - Z0) / CELL);
      if (i < 0 || k < 0 || i >= N || k >= N || shore[k * N + i] < 5) continue;
      if (O.seen > 0 && (t > 3 || z * side < 20)) continue;
      boils.push({ t, x, z, r: 4 + 5 * R(), a: 0.7 + 0.6 * R(), src: 0 });
      n++;
    }
  }
  const out = new Float32Array(F * LAYERS * 4);
  const birth = new Float32Array(F),
    bvx = new Float32Array(F),
    bvz = new Float32Array(F),
    bkind = new Uint8Array(F);
  const rollF = new Float32Array(F);
  const churn = new Float32Array(NN),
    churn2 = new Float32Array(NN),
    wake = new Float32Array(NN),
    wake2 = new Float32Array(NN);
  const Dx = new Float32Array(NN),
    Dz = new Float32Array(NN),
    Dx2 = new Float32Array(NN),
    Dz2 = new Float32Array(NN);
  const age = new Float32Array(NN),
    age2 = new Float32Array(NN);
  const fu = new Float32Array(NN),
    fv = new Float32Array(NN),
    dh = new Float32Array(NN),
    roll = new Float32Array(NN),
    face = new Float32Array(NN),
    gen = new Float32Array(NN),
    thin = new Float32Array(NN);
  const rvx = new Float32Array(NN),
    rvz = new Float32Array(NN);
  const bh = new Float32Array(NN),
    bu = new Float32Array(NN),
    bv = new Float32Array(NN),
    bg = new Float32Array(NN);
  const RD = new Float32Array(NN),
    ANG = new Float32Array(NN),
    STREAM = new Float32Array(NN);
  for (let q = 0; q < NN; q++) {
    const rx = X(q % N) - hit[0],
      rz = Z((q / N) | 0) - hit[1];
    RD[q] = Math.hypot(rx, rz) + 1e-3;
    ANG[q] = Math.atan2(-rz, -rx);
    STREAM[q] = n1(ANG[q] * 3.2 + 10) * 0.75 + n1(ANG[q] * 9 + 3) * 0.25;
  }
  for (const Fr of fronts) {
    if (Fr.A <= 0) continue;
    Fr.R = new Float32Array(NN);
    Fr.lat = new Float32Array(NN);
    Fr.bend = new Float32Array(NN);
    Fr.seg = new Float32Array(NN);
    Fr.rch = new Float32Array(NN);
    for (let q = 0; q < NN; q++) {
      const ax = X(q % N) - Fr.x,
        az = Z((q / N) | 0) - Fr.z;
      Fr.R[q] = Math.hypot(ax, az) + 1e-3;
      let ang = Math.atan2(az, ax) - Fr.dir;
      if (ang < -Math.PI) ang += 2 * Math.PI;
      else if (ang > Math.PI) ang -= 2 * Math.PI;
      Fr.lat[q] = (1 - sm(Fr.spread * 0.5, Fr.spread * 1.2, Math.abs(ang))) * (0.75 + 0.45 * n1(ang * 4 + Fr.seed * 2));
      Fr.bend[q] = 8 * (n1(ang * 3 + Fr.seed) - 0.5);
      Fr.seg[q] = sm(0.2, 0.55, n1(ang * 5 + Fr.seed) + 0.2);
      Fr.rch[q] = 0.4 + 1.0 * n1(ang * 9 + Fr.seed);
    }
  }
  const bil = (A, x, z) => {
    const u = clamp((x - X0) / CELL - 0.5, 0, N - 1.001),
      v = clamp((z - Z0) / CELL - 0.5, 0, N - 1.001),
      i = u | 0,
      k = v | 0,
      a = u - i,
      b = v - k,
      q = k * N + i;
    return (A[q] * (1 - a) + A[q + 1] * a) * (1 - b) + (A[q + N] * (1 - a) + A[q + N + 1] * a) * b;
  };
  const near = new Int32Array(NN);
  for (let k = 0; k < N; k++)
    for (let i = 0; i < N; i++) {
      const x = clamp(X(i), box[0] + 8, Math.min(box[2] - 8, hit[0] - 6)),
        z = clamp(Z(k), box[1] + 8, box[3] - 8);
      near[k * N + i] = clamp(Math.floor((z - Z0) / CELL), 0, N - 1) * N + clamp(Math.floor((x - X0) / CELL), 0, N - 1);
    }
  const su = new Float32Array(NN),
    sv = new Float32Array(NN),
    se = new Float32Array(NN),
    sl = new Float32Array(NN);
  const edge = (x, z) => sm(0, 30, Math.min(x - X0, X0 + SIZE - x, z - Z0, Z0 + SIZE - z));
  const tab = () => new Float64Array(NN);
  const XS = new Float64Array(N),
    ZS = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    XS[i] = X(i);
    ZS[i] = Z(i);
  }
  const cSEA = tab(),
    cED = tab(),
    cGD = tab(),
    cHK = tab(),
    cHX = tab(),
    cDEC = tab(),
    cZN = tab(),
    cDX = tab(),
    cDZ = tab(),
    cAL = tab(),
    cIN = tab(),
    cMT = tab(),
    cNZ = tab();
  for (let k = 0; k < N; k++)
    for (let i = 0; i < N; i++) {
      const q = k * N + i,
        x = XS[i],
        z = ZS[k],
        sh = shore[q],
        ins = inside[q];
      const rx = x - hit[0],
        rz = z - hit[1],
        rd = RD[q],
        ox = rx / rd,
        oz = rz / rd,
        ed = edge(x, z);
      cSEA[q] = sm(0, 5, sh);
      cED[q] = ed;
      cGD[q] = 1 - sm(O.guard * 0.6, O.guard * 1.6, rd);
      cHK[q] = mix(1, O.inside, ins) * sm(4, 22, shs[q]) * ed;
      cHX[q] = O.flank > 0 ? 1 - sm(hit[0] + 70, hit[0] + 110, x) : 1 - sm(hit[0] + 5, hit[0] + 30, x);
      cDEC[q] = Math.exp(-Math.max(outD[q], 0) / 30);
      cZN[q] = O.flank > 0 ? Math.max(sm(-0.7, 0.2, -ox), sm(-0.2, 0.5, oz * side)) : sm(-0.7, 0.2, -ox);
      let dx_ = ox * 0.65 + nx_[q] * 0.35 - 0.25 + 0.6 * O.flank * sm(0, 0.6, oz * side),
        dz_ = oz * 0.65 + nz_[q] * 0.35;
      const l = Math.hypot(dx_, dz_) || 1;
      dx_ /= l;
      dz_ /= l;
      cDX[q] = dx_;
      cDZ[q] = dz_;
      cAL[q] = (1 - sm(4, 16 + 14 * O.flank, sh)) * sm(0, 3, sh) * (1 - sm(30, 90 * O.reach, rd));
      cIN[q] = 1 - sm(1, 8, sh);
      cMT[q] = 1 - sm(50, 100, rd);
      cNZ[q] = x / 10 + z / 13;
    }
  const live = fronts
    .filter((Fr) => !(Fr.A <= 0))
    .map((Fr) => ({ ...Fr, wf: Fr.A * 1.7 + 3, wb: Fr.A * 3 + 4, tau: 0, on: 0, off: 0, adv: 0, bk: 0 }));
  const K1 = { XS, ZS, fu, fv, gen, churn, churn2, wake, wake2, Dx, Dx2, Dz, Dz2, age, age2 },
    K2 = {
      out,
      fu,
      fv,
      dh,
      churn,
      roll,
      face,
      wake,
      thin,
      Dx,
      Dz,
      age,
      shore,
      rvx,
      rvz,
      inside,
      gen,
      birth,
      bvx,
      bvz,
      rollF,
    };
  const now = [];
  const carried = !!src.carried,
    plainFan = O.fan >= 0 && O.fan < 1e9;
  const quiet =
    O.inside >= 0 &&
    O.inside < 1e9 &&
    O.next >= 0 &&
    O.next < 1e9 &&
    O.boil >= 0 &&
    O.boil < 1e9 &&
    breakers.every((K) => K.H > -1 && K.H < 1e9);
  const K3 = {
    XS,
    ZS,
    rowX,
    rowH,
    HL,
    shore,
    inside,
    RD,
    cSEA,
    cED,
    cGD,
    cHK,
    cHX,
    TR,
    su,
    sv,
    near,
    cDEC,
    carried,
    c,
    cL,
    shs,
    cZN,
    STREAM,
    cDX,
    cDZ,
    now,
    breakers,
    cMT,
    bg,
    bh,
    bu,
    bv,
    se,
    FR,
    f90,
    sl,
    cAL,
    tHit,
    cNZ,
    ANG,
    nx_,
    nz_,
    cIN,
    fu,
    fv,
    dh,
    roll,
    face,
    thin,
    gen,
    rvx,
    rvz,
    bkind,
    plainFan,
    noFan: O.fan === 0,
    fanG: O.fan,
    nextG: O.next,
    quiet,
  };
  for (let f = 0; f < NF; f++) {
    const t = T(f),
      b = f * NN;
    if (O.seen > 0 && t > Math.max(s1 + 0.5, src.tail ? src.tail.end + 1 : 0)) {
      out.copyWithin(b * LAYERS * 4, (b - NN) * LAYERS * 4, b * LAYERS * 4);
      continue;
    }
    const any = gather(su, sv, se, sl, U, V, E, LAND, b, e50, e95, l90);
    const gone9 = src.tail && t > Math.max(s1, src.tail.cut) ? Math.exp(-(t - Math.max(s1, src.tail.cut)) / 1.5) : 1;
    if (gone9 < 1)
      for (let q = 0; q < NN; q++) {
        su[q] *= gone9;
        sv[q] *= gone9;
      }
    blur(su, 1, 1);
    blur(sv, 1, 1);
    if (any & 1) blur(se, 1, 1);
    if (any & 2) blur(sl, 2, 1);
    const after = sm(tHit - 0.2, tHit + 1.0, t);
    const washOn = sm(tWash - 1.2, tWash + 0.8, t);
    const crestOn0 = (1 - sm(0.2, 1.6, t)) * sm(T0, T0 + 0.5, t);
    const guardOn = sm(-0.3, 0.3, t) * (1 - sm(tFall + 0.5, tFall + 2, t));
    bh.fill(0);
    bu.fill(0);
    bv.fill(0);
    bg.fill(0);
    for (const B of boils) {
      const tau = t - B.t;
      if (tau <= 0 || tau > 3.5) continue;
      const env = sm(0, 0.4, tau) * Math.exp(-tau / 1.4) * B.a * O.boil,
        rr = B.r * (0.6 + 0.5 * tau),
        ext = Math.ceil((B.r * 2.5) / CELL);
      const ci = Math.floor((B.x - X0) / CELL),
        ck = Math.floor((B.z - Z0) / CELL);
      for (let k = Math.max(0, ck - ext); k <= Math.min(N - 1, ck + ext); k++)
        for (let i = Math.max(0, ci - ext); i <= Math.min(N - 1, ci + ext); i++) {
          const bx = X(i) - B.x,
            bz = Z(k) - B.z,
            d = Math.hypot(bx, bz),
            q = k * N + i;
          if (d > B.r * 2.5) continue;
          const gd = G(d / rr);
          bh[q] += env * 1.6 * gd;
          const o_ = (env * 5 * (d / rr) * G(d / (rr * 1.2))) / (d + 0.5);
          bu[q] += bx * o_;
          bv[q] += bz * o_;
          bg[q] = Math.max(bg[q], env * gd * 1.2);
        }
    }
    const reachR = (30 + 18 * Math.max(0, t - tHit)) * O.reach,
      zr0 = reachR * 0.5,
      zr1 = reachR * 1.3;
    const carry = mix(0.35, 0.8, after),
      grow = sm(-2.5, -0.2, t);
    const surge = after * Math.exp(-Math.max(0, t - tHit - 0.5) / 3.5),
      spT = (wash * 1.0 * washOn + 6 * surge) * O.wash;
    const mA = mix(0.3, 1, after),
      mB = mix(0.4, 0.9, after),
      fanT = Math.exp(-Math.max(0, t - tHit - 2.0) / 4.0);
    now.length = 0;
    for (const Fr of live) {
      const tau = t - Fr.t;
      if (tau <= 0) continue;
      Fr.tau = tau;
      Fr.on = sm(0, 0.8, tau);
      Fr.off = 1 - sm(Fr.life * 0.6, Fr.life, tau);
      Fr.adv = Fr.r0 + Fr.c * tau;
      Fr.bk = Fr.brk * sm(0.2, 1.0, tau);
      now.push(Fr);
    }
    const nNow = now.length,
      nextOn = after > 0 && O.next > 0;
    compose(K3, {
      f,
      t,
      b,
      crestOn0,
      guardOn,
      after,
      washOn,
      gone9,
      zr0,
      zr1,
      carry,
      grow,
      spT,
      mA,
      mB,
      fanT,
      nNow,
      nextOn,
    });
    blur(fu, 1, 1);
    blur(fv, 1, 1);
    advect(K1);
    churn.set(churn2);
    wake.set(wake2);
    Dx.set(Dx2);
    Dz.set(Dz2);
    age.set(age2);
    blur(Dx, 2, 1);
    blur(Dz, 2, 1);
    blur(age, 1, 1);
    blur(churn, 2, 1);
    store(K2, b);
  }
  const B = new Float32Array(GROUPS * 12);
  const KW = [O.measW, O.crestW, 1.8, 0.6, 0.6, 1.6, 1.2];
  const cdf = new Float64Array(F);
  let tot = 0;
  const f0 = fIdx(O.tStart),
    f1 = Math.min(fIdx(O.tEnd), NM - 1);
  const wts = new Float32Array(F),
    perF = new Float64Array(NF);
  const laneA = new Float32Array(NN);
  for (let q = 0; q < NN; q++)
    laneA[q] =
      0.05 +
      2.0 *
        sm(
          0.45,
          0.72,
          n2(X(q % N) / 14 + 5, Z((q / N) | 0) / 11 - 3) * 0.65 + n2(X(q % N) / 5, Z((q / N) | 0) / 5) * 0.35,
        );
  for (let f = f0; f <= f1; f++)
    for (let q = 0; q < NN; q++) {
      const j = f * NN + q;
      if (birth[j] > 0.08) {
        wts[j] = birth[j] * birth[j] * KW[bkind[j]] * laneA[q] * seenK(f, q);
        perF[f] += wts[j];
      }
    }
  let meanF = 0;
  for (let f = f0; f <= f1; f++) meanF += perF[f] / (f1 - f0 + 1);
  for (let f = 0; f < NF; f++) {
    const kF = perF[f] > 0 ? Math.sqrt(meanF / (perF[f] + meanF * 0.1)) * (T(f) < -0.3 ? O.pre : 1) : 0;
    if (f < f0 || f > f1) {
      if (tot !== 0) cdf.fill(tot, f * NN, (f + 1) * NN);
      continue;
    }
    for (let q = 0; q < NN; q++) {
      const j = f * NN + q;
      tot += wts[j] * kF;
      cdf[j] = tot;
    }
  }
  const nAmb = Math.floor(GROUPS * 0.1 * clamp(O.ambient));
  let gi = 0;
  const put = (t, x, z, vx, vz, hold, mass, rad, kind, life) => {
    B.set([x, z, vx, vz, t, hold, mass, rad, kind, R(), life, R()], gi * 12);
    gi++;
  };
  for (let n = 0, tries = 0; n < nAmb && tries < nAmb * 20; tries++) {
    const x = X0 + 20 + R() * (SIZE - 40),
      z = Z0 + 20 + R() * (SIZE - 40);
    if (bil(shore, x, z) < 10 || n2(x / 40, z / 25) < 0.5) continue;
    put(T0 + R() * 0.3, x, z, 6, 0, 0, 0.45 + 0.3 * R(), 2.5, 9, 1.2);
    n++;
  }
  const pick = (C, total) => {
    const r = R() * total;
    let lo = 0,
      hi = C.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (C[m] < r) lo = m + 1;
      else hi = m;
    }
    return lo;
  };
  while (gi < GROUPS && tot > 0) {
    const j = pick(cdf, tot),
      f = (j / NN) | 0,
      q = j % NN,
      kind = bkind[j];
    const x = X(q % N) + (R() - 0.5) * CELL,
      z = Z((q / N) | 0) + (R() - 0.5) * CELL,
      t = T(f) + (R() - 0.5) * DT;
    const front = kind >= 1 && kind <= 3;
    const hold = front ? 0.15 + 0.6 * R() : 0.05 + 0.25 * R();
    const mass = (0.7 + 0.6 * R()) * (0.6 + 0.6 * clamp(birth[j])) * O.emit;
    put(
      t,
      x,
      z,
      bvx[j] * (front ? 1 : 0.8),
      bvz[j] * (front ? 1 : 0.8),
      hold,
      mass,
      1.2 + 1.6 * R(),
      kind,
      front ? 0.8 + 0.5 * R() : 1.1 + 0.6 * R(),
    );
  }
  const clumps = [],
    LOBE = 8;
  const lobe = (n, x, z, vx, vz, t, size, reach, str, kind, wide) => {
    const sp = Math.hypot(vx, vz) || 1,
      dx_ = vx / sp,
      dz_ = vz / sp,
      L = 1.2 + 0.6 * R();
    for (let m = 0; m < LOBE; m++) {
      const a = ((m + R()) / LOBE - 0.5) * wide,
        d = (R() - 0.5) * 1.5;
      clumps.push([
        x + dx_ * d - dz_ * a,
        z + dz_ * d + dx_ * a,
        vx,
        vz,
        t + R() * 0.2,
        L,
        size * (0.85 + 0.3 * R()),
        reach * (0.8 + 0.4 * R()),
        str,
        kind,
        R(),
        (n % 4096) / 4096,
      ]);
    }
  };
  let nl = 0;
  const csize = clamp(0.45 + top * 0.055, 0.8, 1.25) * O.crestRoll;
  for (let t = -2.4; t < (HL ? 2.6 : 1.0) && csize > 0; t += 0.3) {
    const f = fIdx(t);
    for (let z = Z0 + 30 + R() * 4; z < Z0 + SIZE - 30; z += 5) {
      const k = Math.floor((z - Z0) / CELL),
        r = f * N + k,
        chr = rowH[r],
        x = rowX[r];
      if (chr < 4) continue;
      let on = (1 - sm(-0.2, 0.6, t)) * sm(top * 0.4, top * 0.65, chr) * sm(4, 12, bil(shore, x, z)) * edge(x, z);
      let seg = sm(0.35, 0.6, n1(z / 22 + 2.0 + t * 0.25) + 0.15 * sm(-1.5, 0, t));
      if (HL) {
        const out = sm(15, 40, z * HL.side);
        on =
          mix(1 - sm(-0.6, 0.1, t), 1 - sm(1.4, 2.6, t), out) *
          Math.max(sm(10, 22, bil(shore, x, z)), out * 0.8) *
          edge(x, z) *
          (1 - sm(HL.reach * 0.7, HL.reach, z * HL.side));
        seg = 0.5 + 0.5 * sm(0.3, 0.7, n1((z - 9 * t) / 26 + 4.0));
      }
      const str = on * seg;
      if (str < 0.25) continue;
      const heavy = 0.5 + 0.9 * n1(z / 13 + 7 + t * 0.3);
      const sp_ = clamp((rowX[r + 2 * N] - rowX[r - 2 * N]) / (4 * DT), cL * 0.6, cL * 1.4);
      lobe(
        nl++,
        x - sp_ * 0.3 - (HL ? 4 : 0.5),
        z,
        sp_,
        0,
        t - 0.3,
        csize * heavy,
        (HL ? 5 + 4 * sm(-1.5, 0.5, t) : 2.5 + 2.5 * sm(-1.5, 0, t)) * heavy,
        str,
        0,
        6,
      );
    }
  }
  const rc = new Float64Array(F);
  let rt = 0;
  const conc = new Float32Array(NN);
  for (let q = 0; q < NN; q++) conc[q] = 0.15 + sm(0.35, 0.65, n2(X(q % N) / 18 + 11, Z((q / N) | 0) / 18));
  for (let f = fIdx(tHit); f <= f1; f++) {
    const t = T(f),
      guardOn = sm(-0.3, 0.3, t) * (1 - sm(tFall + 0.5, tFall + 2, t));
    for (let q = 0; q < NN; q++) {
      const j = f * NN + q,
        kind = bkind[j];
      let w = kind === 2 ? rollF[j] : 0;
      if (kind === 4 || kind === 5) w = sm(0.5, 1.1, birth[j]) * 0.6;
      if (kind === 0 && t > 0.8) w = sm(0.8, 1.2, birth[j]) * 0.35;
      if (w > 0.35) {
        w *= seenK(f, q);
        w *= 1 - guardOn * (1 - sm(O.guard, O.guard * 2, RD[q]));
        rt += w * w * w * conc[q];
      }
      rc[j] = rt;
    }
  }
  for (let j = (f1 + 1) * NN; j < F; j++) rc[j] = rt;
  const left = Math.min(MAXR / LOBE - nl, O.lobes);
  if (rt > 0)
    for (let n = 0; n < left; n++) {
      const j = pick(rc, rt),
        f = (j / NN) | 0,
        q = j % NN,
        front = bkind[j] === 2;
      const x = X(q % N),
        z = Z((q / N) | 0),
        t = T(f) - 0.3 + R() * 0.2,
        kv = front ? 1 : 0.5;
      lobe(
        nl++,
        x,
        z,
        bvx[j] * kv,
        bvz[j] * kv,
        t,
        front ? 1.4 : 1.0,
        front ? 5.5 : 3,
        clamp(0.6 + Math.max(rollF[j], birth[j]) * 0.6),
        front ? 0 : 1,
        front ? 7 : 4,
      );
    }
  let tailB = null;
  if (src.tail?.births && !(O.gather > 0 || O.calm > 0 || O.keepTr < 1 || O.keepRoll < 1)) {
    const g0 = Math.max(f1 + 1, fIdx(src.tail.cut)),
      g1 = fIdx(src.tail.end);
    if (g1 > g0 && tot > 0) {
      const R9 = rng(4321),
        n9 = (g1 - g0 + 1) * NN,
        c9 = new Float64Array(n9),
        r9 = new Float64Array(n9);
      let a9 = 0,
        b9 = 0;
      for (let f = g0; f <= g1; f++) {
        const ramp = 0.35 + 0.65 * sm(T(g0), T(g0) + 0.6, T(f));
        for (let q = 0; q < NN; q++) {
          const j = f * NN + q,
            k = j - g0 * NN,
            kind = bkind[j];
          if (birth[j] > 0.08) a9 += birth[j] * birth[j] * KW[kind] * laneA[q] * seenK(f, q) * ramp;
          let w =
            kind === 2
              ? rollF[j]
              : kind === 4 || kind === 5
                ? sm(0.5, 1.1, birth[j]) * 0.6
                : kind === 0
                  ? sm(0.8, 1.2, birth[j]) * 0.35
                  : kind === 6
                    ? sm(0.45, 0.9, birth[j]) * 0.6
                    : 0;
          if (w > 0.3) {
            w *= seenK(f, q);
            b9 += w * w * w * conc[q] * ramp;
          }
          c9[k] = a9;
          r9[k] = b9;
        }
      }
      const pk = (C, total) => {
        const r = R9() * total;
        let lo = 0,
          hi = C.length - 1;
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (C[m] < r) lo = m + 1;
          else hi = m;
        }
        return lo + g0 * NN;
      };
      const span9 = (g1 - g0 + 1) / Math.max(1, f1 - f0 + 1);
      const share = clamp(0.5 * span9, 0.04, 0.3);
      if (a9 > 0) {
        const ng = Math.ceil((GROUPS * share) / 8) * 8;
        tailB = new Float32Array(ng * 12);
        for (let i = 0; i < ng; i++) {
          const j = pk(c9, a9),
            f = (j / NN) | 0,
            q = j % NN,
            kind = bkind[j],
            front = kind >= 1 && kind <= 3;
          const x = X(q % N) + (R9() - 0.5) * CELL,
            z = Z((q / N) | 0) + (R9() - 0.5) * CELL,
            t = Math.max(T(g0) - DT / 2, T(f) + (R9() - 0.5) * DT);
          const hold = front ? 0.15 + 0.6 * R9() : 0.05 + 0.25 * R9(),
            mass = (0.7 + 0.6 * R9()) * (0.6 + 0.6 * clamp(birth[j])) * O.emit * 0.8;
          tailB.set(
            [
              x,
              z,
              bvx[j] * (front ? 1 : 0.8),
              bvz[j] * (front ? 1 : 0.8),
              t,
              hold,
              mass,
              1.2 + 1.6 * R9(),
              kind,
              R9(),
              front ? 0.8 + 0.5 * R9() : 1.1 + 0.6 * R9(),
              R9(),
            ],
            i * 12,
          );
        }
      }
      const nl9 = Math.min(
        Math.floor((MAXR - clumps.length) / LOBE),
        Math.round(clamp((0.6 * O.lobes * (g1 - g0 + 1)) / Math.max(8, f1 - fIdx(tHit) + 1), 6, 40)),
      );
      if (b9 > 0)
        for (let n = 0; n < nl9; n++) {
          const j = pk(r9, b9),
            f = (j / NN) | 0,
            q = j % NN,
            front = bkind[j] === 2,
            kv = front ? 1 : 0.5;
          const vx = bvx[j] * kv,
            vz = bvz[j] * kv,
            sp = Math.hypot(vx, vz) || 1,
            dx_ = vx / sp,
            dz_ = vz / sp,
            L = 1.2 + 0.6 * R9();
          const t = T(f) + R9() * 0.2,
            size = front ? 1.3 : 1.0,
            reach = front ? 5 : 3,
            str = clamp(0.5 + Math.max(rollF[j], birth[j]) * 0.5),
            wide = front ? 7 : 4,
            id = (nl++ % 4096) / 4096;
          for (let m = 0; m < LOBE; m++) {
            const a = ((m + R9()) / LOBE - 0.5) * wide,
              d = (R9() - 0.5) * 1.5;
            clumps.push([
              X(q % N) + dx_ * d - dz_ * a,
              Z((q / N) | 0) + dz_ * d + dx_ * a,
              vx,
              vz,
              t + R9() * 0.2,
              L,
              size * (0.85 + 0.3 * R9()),
              reach * (0.8 + 0.4 * R9()),
              str,
              front ? 0 : 1,
              R9(),
              id,
            ]);
          }
        }
    }
  }
  if (O.gather > 0 || O.calm > 0 || O.keepTr < 1 || O.keepRoll < 1) settleLate(O, { out, B, clumps, LOBE, hit });
  clumps.sort((a, b) => a[4] - b[4]);
  const RC = new Float32Array(Math.max(1, clumps.length) * 12);
  clumps.forEach((c_, i) => RC.set(c_, i * 12));
  const info = {
    team: src.team,
    origin: [X0, Z0],
    lean: +lean.toFixed(2),
    c: +c.toFixed(2),
    xc0: +xc0.toFixed(1),
    top: +top.toFixed(1),
    low: +low.toFixed(1),
    hit: hit.map((v) => +v.toFixed(1)),
    tHit: +tHit.toFixed(2),
    washMeasured: +washV.toFixed(2),
    wash: +wash.toFixed(2),
    tWash: +tWash.toFixed(2),
    tFall: +tFall.toFixed(2),
    fronts: fronts.map((F_) => ({ t: +F_.t.toFixed(2), A: +F_.A.toFixed(2), c: +F_.c.toFixed(1) })),
    breakers: breakers.length,
    boilsFromSolve: boils.filter((b) => b.src).length,
    boilsAdded: boils.filter((b) => !b.src).length,
    groups: gi,
    clumps: clumps.length,
    e: [e50, e95],
  };
  info.frames = NF;
  info.until = T(NF - 1);
  info.tailGroups = tailB ? tailB.length / 12 : 0;
  return { tailB, nf: NF, out, births: B, clumps: RC, nClumps: clumps.length, shore, inside, info, O };
}

function settleLate(O, { out, B, clumps, LOBE, hit }) {
  const S = 16,
    R = rng(77),
    late = (t) => sm(O.lateAt, O.lateAt + O.lateIn, t);
  const f0 = Math.max(0, fIdx(O.lateAt - 0.5)),
    P = new Float32Array(NFX * NN);
  if (O.gather > 0) {
    const sc = O.patch,
      pad = 16,
      M = N + 2 * pad,
      E = new Float32Array(M * M);
    for (let k = 0; k < M; k++)
      for (let i = 0; i < M; i++) {
        const x = X(i - pad) / sc,
          z = Z(k - pad) / sc;
        const wx = x + 0.8 * (n2(x * 0.8 + 3.1, z * 0.8 + 7.7) - 0.5),
          wz = z + 0.8 * (n2(x * 0.8 + 9.4, z * 0.8 + 1.9) - 0.5);
        E[k * M + i] = 0.7 * n2(wx + 21.3, wz * 0.8 + 4.2) + 0.3 * n2(wx * 2.3 + 5.5, wz * 2.0 + 13.1);
      }
    const sorted = Float32Array.from(E).sort(),
      lo = sorted[0],
      hi = sorted[M * M - 1],
      lut = new Float32Array(513);
    for (let i = 0, j = 0; i <= 512; i++) {
      const v = lo + ((hi - lo) * i) / 512;
      while (j < M * M - 1 && sorted[j] < v) j++;
      lut[i] = j / (M * M - 1);
    }
    for (let j = 0; j < M * M; j++) E[j] = lut[Math.round(((E[j] - lo) / (hi - lo)) * 512)];
    const at = (x, z) => {
      const u = clamp((x - X0) / CELL - 0.5 + pad, 0, M - 1.001),
        v = clamp((z - Z0) / CELL - 0.5 + pad, 0, M - 1.001),
        i = u | 0,
        k = v | 0,
        a = u - i,
        b = v - k,
        q = k * M + i;
      return (E[q] * (1 - a) + E[q + 1] * a) * (1 - b) + (E[q + M] * (1 - a) + E[q + M + 1] * a) * b;
    };
    const ux = new Float64Array(NN),
      uz = new Float64Array(NN);
    for (let q = 0; q < NN; q++) {
      const rx = X(q % N) - hit[0],
        rz = Z((q / N) | 0) - hit[1],
        r = Math.hypot(rx, rz) + 25;
      ux[q] = rx / r;
      uz[q] = rz / r;
    }
    for (let f = 0; f < NFX; f++) {
      const d = 1.0 * Math.max(0, T(f) - O.lateAt);
      if (f > 0 && d === 0 && Math.max(0, T(f - 1) - O.lateAt) === 0) {
        P.copyWithin(f * NN, 0, NN);
        for (let q = 0; q < NN; q++) out[(f * NN + q) * S + 15] = P[q];
        continue;
      }
      for (let q = 0; q < NN; q++) {
        const x = X(q % N),
          z = Z((q / N) | 0);
        const v = at(x - ux[q] * d, z - uz[q] * d);
        P[f * NN + q] = v;
        out[(f * NN + q) * S + 15] = v;
      }
    }
  }
  const pat = (x, z, t) =>
    P[fIdx(t) * NN + clamp(Math.floor((z - Z0) / CELL), 0, N - 1) * N + clamp(Math.floor((x - X0) / CELL), 0, N - 1)];
  if (O.calm > 0) {
    const cu = new Float32Array(NN),
      cv = new Float32Array(NN);
    for (let f = f0; f < NFX; f++) {
      const k = clamp(O.calm) * late(T(f) + 0.4);
      if (k <= 0) continue;
      const b = f * NN * S;
      for (let q = 0; q < NN; q++) {
        cu[q] = out[b + q * S];
        cv[q] = out[b + q * S + 1];
      }
      blur(cu, 6, 2);
      blur(cv, 6, 2);
      for (let q = 0; q < NN; q++) {
        const p = b + q * S;
        out[p] = mix(out[p], 0.6 + cu[q] * 0.2, k);
        out[p + 1] = mix(out[p + 1], cv[q] * 0.2, k);
        out[p + 2] *= 1 - 0.8 * k;
        out[p + 3] *= 1 - 0.7 * k;
        out[p + 4] *= 1 - k;
        out[p + 5] *= 1 - k;
        out[p + 6] *= 1 - 0.6 * k;
        out[p + 7] *= 1 - k;
      }
    }
  }
  for (let i = 0; i < GROUPS; i++) {
    const o = i * 12,
      t = B[o + 4];
    if (B[o + 6] <= 0 || t < O.lateAt) continue;
    const w = late(t + 0.3);
    const merit = O.gather > 0 ? 0.75 * pat(B[o], B[o + 1], t) + 0.25 * R() : R();
    if (merit < (1 - O.keepTr) * w) {
      B[o + 6] = 0;
      continue;
    }
    B[o + 6] *= 1 + (Math.min(2.5, 1 / Math.max(O.keepTr, 0.2)) - 1) * w * 0.7;
    const c = clamp(O.calm) * w;
    B[o + 2] *= 1 - 0.8 * c;
    B[o + 3] *= 1 - 0.8 * c;
    B[o + 5] *= 1 - 0.7 * c;
  }
  if (O.keepRoll < 1) {
    const keep = [];
    for (let i = 0; i + LOBE <= clumps.length; i += LOBE) {
      const L = clumps.slice(i, i + LOBE),
        t = L[0][4],
        end = t + L[0][5];
      if (end > O.lateAt) {
        const merit = O.gather > 0 ? 0.7 * pat(L[4][0], L[4][1], t) + 0.3 * R() : R();
        if (merit > O.keepRoll) {
          if (t > O.lateAt - 0.9) continue;
          for (const c of L) c[5] = Math.max(0.6, Math.min(c[5], O.lateAt + 0.1 - c[4]));
        } else if (t > O.lateAt - 0.3)
          for (const c of L) {
            c[2] *= 1 - 0.7 * O.calm;
            c[3] *= 1 - 0.7 * O.calm;
          }
      }
      for (const c of L) keep.push(c);
    }
    clumps.length = 0;
    for (const c of keep) clumps.push(c);
  }
}
