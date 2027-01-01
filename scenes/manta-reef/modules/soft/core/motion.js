const RHO = 1025;
const TAU = Math.PI * 2;

export const MOTION_CLASSES = {
  tentacle: { l: 0.075, D: 0.006, EI: 1.5e-6, cd: 1.2, tau: 0.1, maxBend: 1.25 },
  bulb: { l: 0.08, D: 0.008, EI: 3.0e-6, cd: 1.2, tau: 0.12, maxBend: 1.15 },
  carpet: { l: 0.015, D: 0.003, EI: 6.0e-8, cd: 1.2, tau: 0.04, maxBend: 0.5 },
  column: { l: 0.15, D: 0.12, EI: 2.0e-2, cd: 1.0, tau: 0.03, maxBend: 0.12 },
  softTrunk: { l: 0.35, D: 0.04, EI: 6.0e-3, cd: 1.2, tau: 0.06, maxBend: 0.35 },
  softTip: { l: 0.08, D: 0.006, EI: 3.0e-6, cd: 1.2, tau: 0.1, maxBend: 0.8 },
  fan: { l: 0.6, D: 0.01, EI: 3.0e-2, cd: 1.2, tau: 0.04, maxBend: 0.3 },
  whip: { l: 1.0, D: 0.007, EI: 4.0e-3, cd: 1.2, tau: 0.15, maxBend: 1.1 },
  crinoid: { l: 0.14, D: 0.004, EI: 2.0e-5, cd: 1.2, tau: 0.08, maxBend: 0.7 },
  polyp: { l: 0.02, D: 0.002, EI: 2.0e-8, cd: 1.2, tau: 0.08, maxBend: 1.0 },
};
export const CLASS_NAMES = Object.keys(MOTION_CLASSES);
export const CLASS_INDEX = Object.fromEntries(CLASS_NAMES.map((n, i) => [n, i]));
export const SEG = 12;

const thetaStatic = (ca) => (Math.PI / 2) * (1 - Math.pow(1 + ca / 4.8, -0.64));

const trigCache = new Map();
function trig(n) {
  let t = trigCache.get(n);
  if (!t) {
    t = { c: new Float64Array(n), s: new Float64Array(n) };
    for (let j = 0; j < n; j++) {
      t.c[j] = Math.cos((TAU * j) / n);
      t.s[j] = Math.sin((TAU * j) / n);
    }
    trigCache.set(n, t);
  }
  return t;
}

const K_MAX = 48;
function dft(x) {
  const n = x.length,
    K = Math.min(Math.floor(n / 2), K_MAX);
  const T = trig(n);
  const re = new Float64Array(K + 1),
    im = new Float64Array(K + 1);
  for (let k = 0; k <= K; k++) {
    let r = 0,
      i = 0;
    for (let j = 0; j < n; j++) {
      const a = (k * j) % n;
      r += x[j] * T.c[a];
      i -= x[j] * T.s[a];
    }
    re[k] = r / n;
    im[k] = i / n;
  }
  return { re, im };
}

export function strandParams(cls, uRms, uPeak) {
  const { l, D, EI, cd } = cls;
  const m = (2 * RHO * Math.PI * D * D) / 4;
  const fn = 0.56 * Math.sqrt(EI / (l ** 4 * m));
  const wn = TAU * fn;
  const c = (4 / (3 * Math.PI)) * RHO * cd * D * Math.max(uRms, 0.02);
  const zeta = c / (2 * m * wn);
  const caPeak = (0.5 * RHO * cd * D * l ** 3 * uPeak * uPeak) / EI;
  return { m, fn, wn, zeta, caPeak };
}

function taperProfile({ tipD = 1, tipE = 1 }) {
  const N = 110,
    d = (s) => 1 + (tipD - 1) * s,
    E = (s) => Math.pow(tipE, s);
  const ang = new Float64Array(N + 1);
  let disp = 0;
  for (let i = 0; i < N; i++) {
    const s = (i + 0.5) / N;
    let M = 0;
    for (let j = i; j < N; j++) {
      const x = (j + 0.5) / N;
      M += (d(x) * (x - s)) / N;
    }
    ang[i + 1] = ang[i] + M / (E(s) * d(s) ** 4);
  }
  for (let i = 0; i < N; i++) disp += (0.5 * (ang[i] + ang[i + 1])) / ang[N] / N;
  const prof = new Float64Array(SEG);
  for (let k = 0; k < SEG; k++) prof[k] = ang[(k * N) / (SEG - 1)] / ang[N];
  return { prof, disp };
}

function shapeSway(sw, xg, Xc, comp, uc, nT, seed) {
  const quick = sw.quick || 0,
    even = sw.even || 0,
    eddy = sw.eddy || 0;
  let a2 = 0,
    b2 = 0,
    xx = 0,
    xz = 0,
    zz = 0;
  for (let j = 0; j < nT; j++) {
    xg[j * 2] -= Xc[0];
    xg[j * 2 + 1] -= Xc[1];
    const x = xg[j * 2],
      z = xg[j * 2 + 1];
    a2 += x * x + z * z;
    b2 += (comp[0][j] - uc[0]) ** 2 + (comp[2][j] - uc[1]) ** 2;
    xx += x * x;
    xz += x * z;
    zz += z * z;
  }
  if (a2 < 1e-20) return 0;
  const kv = Math.sqrt(a2 / Math.max(b2, 1e-20));
  for (let j = 0; j < nT; j++) {
    xg[j * 2] = xg[j * 2] * (1 - quick) + (comp[0][j] - uc[0]) * kv * quick;
    xg[j * 2 + 1] = xg[j * 2 + 1] * (1 - quick) + (comp[2][j] - uc[1]) * kv * quick;
  }
  const rms = () => {
    let s = 0;
    for (let i = 0; i < nT * 2; i++) s += xg[i] * xg[i];
    return Math.sqrt(s / nT) || 1;
  };
  if (even > 0) {
    const r = rms(),
      W = Math.round(nT / 12),
      g = new Float64Array(nT);
    for (let j = 0; j < nT; j++) {
      let s = 0,
        w = 0;
      for (let k = -W; k <= W; k++) {
        const q = (j + k + nT) % nT,
          h = 1 - Math.abs(k) / (W + 1);
        s += h * (xg[q * 2] ** 2 + xg[q * 2 + 1] ** 2);
        w += h;
      }
      g[j] = Math.min(2.5, Math.pow(r / Math.max(Math.sqrt(s / w), 0.2 * r), even));
    }
    for (let j = 0; j < nT; j++) {
      xg[j * 2] *= g[j];
      xg[j * 2 + 1] *= g[j];
    }
  }
  if (eddy > 0) {
    const r = rms(),
      ax = 0.5 * Math.atan2(2 * xz, xx - zz);
    const ca = Math.cos(ax),
      sa = Math.sin(ax);
    [
      [7, 0.75, 1],
      [9, 0.6, -1],
      [11, 0.4, 1],
    ].forEach(([n, w, dir], i) => {
      const A = w * r * eddy * 1.4,
        ph = seed + i * 2.4;
      for (let j = 0; j < nT; j++) {
        const t = (TAU * n * j) / nT + ph,
          u = A * Math.sin(t),
          v = 0.6 * A * dir * Math.cos(t);
        xg[j * 2] += ca * u - sa * v;
        xg[j * 2 + 1] += sa * u + ca * v;
      }
    });
  }
  return 1.8 * rms();
}

export function bakeClass(cls, flow, nT, duration) {
  const comp = [0, 1, 2].map((c) => {
    const a = new Float64Array(nT);
    for (let j = 0; j < nT; j++) a[j] = flow[j * 3 + c];
    return a;
  });
  let s2 = 0,
    pk = 0;
  for (let j = 0; j < nT; j++) {
    const m = Math.hypot(comp[0][j], comp[2][j]);
    s2 += m * m;
    pk = Math.max(pk, m);
  }
  const uRms = Math.sqrt(s2 / nT);
  const P = strandParams(cls, uRms, pk);
  const F = [dft(comp[0]), dft(comp[2])];
  const K = F[0].re.length - 1;
  const r1 = TAU / duration / P.wn;
  const gam = P.wn > 0 ? 1.57 + (1.0 - 1.57) * Math.min(Math.max((r1 * 3 - 0.5) / 1.5, 0), 1) : 1;
  const X = [0, 1].map(() => ({ re: new Float64Array(K + 1), im: new Float64Array(K + 1) }));
  for (let k = 1; k <= K; k++) {
    const w = (TAU * k) / duration;
    const r = w / P.wn;
    const nr = 2 * P.zeta * P.wn,
      ni = w;
    const dr = P.wn * P.wn * (1 - r * r),
      di = 2 * P.zeta * P.wn * w;
    const den = dr * dr + di * di;
    const hr = (gam * (nr * dr + ni * di)) / den,
      hi = (gam * (ni * dr - nr * di)) / den;
    for (let c = 0; c < 2; c++) {
      X[c].re[k] = F[c].re[k] * hr - F[c].im[k] * hi;
      X[c].im[k] = F[c].re[k] * hi + F[c].im[k] * hr;
    }
  }
  const uc = [F[0].re[0], F[1].re[0]];
  const ucm = Math.hypot(uc[0], uc[1]);
  const caC = (0.5 * RHO * cls.cd * cls.D * cls.l ** 3 * ucm * ucm) / cls.EI;
  const thC = thetaStatic(caC);
  const Xc = ucm > 1e-6 ? [(0.75 * cls.l * thC * uc[0]) / ucm, (0.75 * cls.l * thC * uc[1]) / ucm] : [0, 0];
  const Xmax = Math.max(0.85 * cls.l * (thetaStatic(P.caPeak) / (Math.PI / 2)), 1e-5);
  const n = cls.shape || 3 + Math.pow(P.caPeak / 100, 0.6);
  const nShape = Math.min(n, cls.nMax || 5);
  const tau = cls.tau * 12;
  const prof = new Float64Array(SEG);
  for (let k = 0; k < SEG; k++) prof[k] = 1 - Math.pow(1 - k / (SEG - 1), nShape);
  let arm = 0.75;
  if (cls.taper) {
    const tp = taperProfile(cls.taper);
    let d0 = 0;
    for (let k = 1; k < SEG; k++) d0 += (0.5 * (prof[k] + prof[k - 1])) / (SEG - 1);
    arm = (0.75 * tp.disp) / d0;
    prof.set(tp.prof);
  }
  const out = new Float32Array(nT * SEG * 4);
  const xg = new Float64Array(nT * 2);
  const TT = trig(nT);
  let xmax2 = 0;
  for (let k = 1; k <= K; k++) xmax2 = Math.max(xmax2, Math.hypot(X[0].re[k], X[0].im[k], X[1].re[k], X[1].im[k]));
  for (let j = 0; j < nT; j++) {
    xg[j * 2] = Xc[0];
    xg[j * 2 + 1] = Xc[1];
  }
  for (let k = 1; k <= K; k++) {
    if (Math.hypot(X[0].re[k], X[0].im[k], X[1].re[k], X[1].im[k]) < xmax2 * 1e-4) continue;
    const f = k === nT / 2 ? 1 : 2;
    for (let j = 0; j < nT; j++) {
      const a = (k * j) % nT,
        ca = TT.c[a],
        sa = TT.s[a];
      xg[j * 2] += f * (X[0].re[k] * ca - X[0].im[k] * sa);
      xg[j * 2 + 1] += f * (X[1].re[k] * ca - X[1].im[k] * sa);
    }
  }
  const sw = cls.sway;
  const spk = sw ? shapeSway(sw, xg, Xc, comp, uc, nT, Math.atan2(F[0].im[3] || 0, F[0].re[3] || 1)) : 0;
  const sampleX = (t) => {
    const f = ((((t / duration) % 1) + 1) % 1) * nT;
    const j = Math.floor(f) % nT,
      j2 = (j + 1) % nT,
      a = f - Math.floor(f);
    return [xg[j * 2] * (1 - a) + xg[j2 * 2] * a, xg[j * 2 + 1] * (1 - a) + xg[j2 * 2 + 1] * a];
  };
  for (let j = 0; j < nT; j++) {
    const t = (j / nT) * duration;
    for (let k = 0; k < SEG; k++) {
      const s = k / (SEG - 1);
      const [x, z] = sampleX(t - tau * s);
      const xm = Math.hypot(x, z);
      let th = 0,
        ex = 0,
        ez = 0;
      if (xm > 1e-9) {
        if (sw) th = spk > 0 ? sw.amp * Math.tanh(xm / spk) : 0;
        else th = Math.min((Xmax * Math.tanh(xm / Xmax)) / (arm * cls.l), cls.maxBend);
        ex = x / xm;
        ez = z / xm;
      }
      const o = (j * SEG + k) * 4;
      out[o] = ex * th * prof[k];
      out[o + 1] = 0;
      out[o + 2] = ez * th * prof[k];
      out[o + 3] = th;
    }
  }
  return { out, params: { ...P, nShape, Xmax, uRms, uPeak: pk } };
}

export function bakeResponses(probesFlow, nT, duration, classes = CLASS_NAMES, used = null) {
  const nC = classes.length,
    nP = probesFlow.length;
  const slot = new Int32Array(nP * nC);
  let nS = 0;
  for (let i = 0; i < slot.length; i++) if (!used || used[i]) slot[i] = nS++;
  const table = new Float32Array(Math.max(nS, 1) * nT * SEG * 4);
  const info = [];
  for (let p = 0; p < nP; p++)
    for (let c = 0; c < nC; c++) {
      if (used && !used[p * nC + c]) continue;
      const { out, params } = bakeClass(MOTION_CLASSES[classes[c]], probesFlow[p], nT, duration);
      table.set(out, slot[p * nC + c] * nT * SEG * 4);
      if (p === 0)
        info.push({
          cls: classes[c],
          fn: +params.fn.toFixed(3),
          zeta: +params.zeta.toFixed(2),
          ca: +params.caPeak.toFixed(1),
          n: +params.nShape.toFixed(2),
        });
    }
  return { table, slot, nP, nC, nT, seg: SEG, info };
}
