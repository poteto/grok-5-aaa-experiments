import { TAU, cl, mix, ss } from './gen-util.js';

export const CHAR = {
  plain: { rag: 0.8 },
  needle: { rag: 0.7, size: 0.76, taper: 1.3, upper: 0.8, spire: 0.1, cr: 0.95, shootL: 0.85, tiers: 1.1 },
  broad: { rag: 0.8, size: 1.25, taper: 1.0, flare: 0.08, cr: 0.97, dens: 1.1 },
  half: {
    rag: 0.8,
    size: 0.97,
    lop: 0.45,
    lopHi: 1,
    strip: 0.6,
    stripU: [0.0, 0.7],
    stripW: 1.9,
    lean: 0.04,
    skirt: 0.2,
    asym: 0.6,
  },
  bitten: {
    rag: 0.9,
    bites: [
      [0.55, 0.1, 0.9, 1],
      [0.22, 0.07, 0.7, -1],
    ],
  },
  storey: { rag: 0.8, bands: [[0.45, 0.05, 0.8]], waist: 0.3, waistU: 0.45, waistW: 0.1, showTrunk: 1 },
  ladder: {
    rag: 1.4,
    steps: 8,
    size: 0.97,
    dens: 0.88,
    tiers: 0.8,
    filler: 0.2,
    core: 0.4,
    skip: 0.1,
    lenV: 1.4,
    bigK: 0.18,
    inner: 2.0,
    cr: 0.9,
    showTrunk: 1,
    thick: 0.8,
    reachMax: 1.45,
  },
  lean: { rag: 0.9, lean: 0.1, bend: 0.025, bendU: 0.72, sweep: 0.03, lop: 0.32, lopHi: 1 },
  regrown: { rag: 1.0, top: 'bayonet', cut: 0.64, bayW: 0.04, neck: 0.18, neckU: 0.62 },
  stout: { rag: 0.9, taper: 0.82, upper: 1.2, vMax: 0.75, tuck: 0.2, size: 1.15, cr: 0.93 },
  skirt: { rag: 0.8, neck: 0.32, neckU: 0.45, flare: 0.1, size: 1.05 },
  column: { rag: 0.8, taper: 0.72, upper: 1.2, vMax: 0.68, tuck: 0.25, size: 0.86, tiers: 1.15, shootL: 0.85 },
  droop: { rag: 0.9, lift: -0.25, hang: 1.5, droop: 1.5, sag: 1.4, curtain: 1.3 },
  level: { rag: 1.1, lift: 0.25, droop: 0.5, hang: 0.5, whorl: 0.4, steps: 7, tiers: 0.9, thick: 0.75 },
  high: { rag: 0.9, cr: 0.8, taper: 0.9, vMax: 0.78, tuck: 0.25, stubs: 12, size: 0.95 },
  arm: { rag: 0.8, arms: [[0.52, 0.13, 0.55, 1]], bites: [[0.28, 0.09, 0.8, -1]], lop: 0.2, reachMax: 1.5 },
};

export function withChar(S) {
  if (!S.char) return S;
  const names = [].concat(S.char);
  let o = {};
  for (const n of names) if (CHAR[n]) o = { ...o, ...CHAR[n] };
  return { ...o, ...S };
}

export function charPlan(S, R, side, young) {
  const rag = (S.rag ?? 0) * (young ? 0.6 : 1);
  const hiRag = S.hiRag ?? 0.5;
  const nS = S.steps || R.i(4, 6);
  const flanks = [];
  for (let f = 0; f < 4; f++) {
    const cuts = [0];
    for (let i = 1; i < nS; i++) cuts.push(((i + R.r(-0.3, 0.3)) / nS) * 0.95);
    cuts.push(1.2);
    const seg = [];
    let prev = R() < 0.5 ? 1 : -1;
    for (let i = 0; i < nS; i++) {
      if (R() < 0.75) prev = -prev;
      const amp = (f & 1 ? 0.7 : 1) * rag;
      seg.push({
        u0: cuts[i],
        u1: cuts[i + 1],
        k: 1 + prev * R.r(0.15, 0.38) * amp,
        slope: R.r(-0.3, 0.3) * amp,
        keep: prev < 0 ? 1 - R.r(0.05, 0.35) * amp : 1,
      });
    }
    flanks.push({ a: side + (f * TAU) / 4, seg });
  }
  const mark = ([u, h, k, s]) => ({ u: u + R.g() * 0.05, h, k, a: side + (s < 0 ? Math.PI : 0) + R.g() * 0.25 });
  const bites = (S.bites || []).map(mark),
    arms = (S.arms || []).map(mark);
  const bands = (S.bands || []).map(([u, h, k]) => ({ u: u + R.g() * 0.03, h, k, ph: R() * TAU }));
  const fadeAt = (u) => 1 - ss(mix(0.6, 0.75, hiRag), mix(0.9, 0.97, hiRag), u);
  const segAt = (F, u) => {
    for (const s of F.seg) if (u < s.u1) return s;
    return F.seg[F.seg.length - 1];
  };
  const val = (s, u) => s.k + s.slope * ((u - s.u0) / (s.u1 - s.u0) - 0.5);
  const flankK = (F, u) => {
    const s = segAt(F, u),
      e = 0.02;
    let v = val(s, u);
    if (u - s.u0 < e && s.u0 > 0) v = mix(val(segAt(F, s.u0 - 1e-3), u), v, 0.5 + (0.5 * (u - s.u0)) / e);
    else if (s.u1 - u < e) v = mix(val(segAt(F, s.u1 + 1e-3), u), v, 0.5 + (0.5 * (s.u1 - u)) / e);
    return v;
  };
  const reach = (a, u) => {
    let f = 0,
      w = 0;
    if (rag > 0)
      for (const F of flanks) {
        const c = Math.cos(a - F.a);
        if (c > 0) {
          const q = c * c;
          f += flankK(F, u) * q;
          w += q;
        }
      }
    let k = w ? mix(1, f / w, fadeAt(u)) : 1;
    for (const b of bites) {
      const d = Math.abs(u - b.u) / b.h;
      if (d < 1.4) k *= 1 - b.k * (1 - ss(0.7, 1.4, d)) * ss(-0.5, 0.3, Math.cos(a - b.a));
    }
    for (const b of arms) {
      const d = (u - b.u) / b.h;
      if (d > -2.5 && d < 2.5) k *= 1 + b.k * Math.exp(-d * d) * ss(-0.2, 0.7, Math.cos(a - b.a));
    }
    for (const b of bands) {
      const d = Math.abs(u - b.u - 0.02 * Math.sin(a + b.ph)) / b.h;
      if (d < 1.4) k *= 1 - 0.5 * b.k * (1 - ss(0.5, 1.4, d));
    }
    return k;
  };
  const lost = (a, u) => {
    let p = 0;
    if (rag > 0) {
      let f = 0,
        w = 0;
      for (const F of flanks) {
        const c = Math.cos(a - F.a);
        if (c > 0) {
          f += (1 - segAt(F, u).keep) * c * c;
          w += c * c;
        }
      }
      p = (f / (w || 1)) * fadeAt(u);
    }
    for (const b of bites) {
      const d = Math.abs(u - b.u) / b.h;
      if (d < 1) p = Math.max(p, b.k * 1.1 * ss(-0.4, 0.3, Math.cos(a - b.a)));
    }
    for (const b of bands) {
      const d = Math.abs(u - b.u - 0.02 * Math.sin(a + b.ph)) / b.h;
      if (d < 1) p = Math.max(p, b.k);
    }
    return p;
  };
  const upper = S.upper || 1,
    neck = S.neck || 0,
    neckU = S.neckU ?? 0.5;
  const envK = (u) =>
    (1 + (upper - 1) * ss(0.3, 0.7, u) * (1 - ss(0.8, 1, u))) * (1 - neck * ss(neckU - 0.1, neckU + 0.12, u));
  return { reach, lost, envK, rag, on: rag > 0 || bites.length > 0 || bands.length > 0 || arms.length > 0 };
}
