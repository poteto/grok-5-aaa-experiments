import { sub, cross, norm, lerp3, clamp, mix, rot, perp, rng, resample, spline } from './lib.js';
import { growFrond, formOf, grownTag, heading } from './frond.js';

export const KINDS = {
  chain: {
    form: formOf('woodwardia', { gap: 0.54 }),
    each: { dense: 1.0, shingle: 0.2, vary: 0.08, stalk: 0.0055, fan: 1, spread: 0.6, wide: 1.1, vee: -0.2 },
    stem: [0.04, 0.045, 0.02],
    tr: 0.62,
    lod: [0, 1, 3],
  },
};

export const spine = (P, K = 16) => resample(spline(P, 40), K);

function rolled(pts, L, twist, roll) {
  const K = pts.length - 1,
    T = [],
    S = [],
    N = [],
    d = heading(pts, L),
    s0 = [-d[2], 0, d[0]];
  for (let i = 0; i <= K; i++) {
    const t = norm(sub(pts[Math.min(K, i + 1)], pts[Math.max(0, i - 1)])),
      a = roll + twist * (i / K - 0.5),
      s = perp(s0, t),
      n = cross(s, t);
    T.push(t);
    S.push(rot(s, t, a));
    N.push(rot(n, t, a));
  }
  return { T, S, N };
}

export function growBlade(M, kd, f) {
  const F = kd.form,
    g = f.gain ?? 0,
    [d0, d1] = f.deep || [-0.15, 0.1],
    st = f.stipe ?? F.stipe,
    v0 = M.n;
  const a = growFrond(M, {
    ...kd.each,
    ...f,
    form: F,
    frames: rolled(f.pts, f.L, f.twist || 0, f.roll || 0),
    r: rng(f.seed || 1),
    stem: lerp3(kd.stem, f.col, 0.3).map((v) => v * 0.45),
    age0: mix(0.12, 0.5, f.age),
    detail: kd.lod[f.lod ?? 0],
    spec: true,
    open: true,
    loose: f.loose ?? 1,
    flutter: 0.25,
    gainAt: (p, u) => g + mix(d0, d1, clamp((u - st) / (0.8 - st))),
  });
  for (let i = v0; i < M.n; i++) {
    const o = i * 20 + 12;
    M.d[o] = Math.max(0.002, M.d[o]);
    M.d[o + 1] = f.phase ?? 0.4;
  }
  return a;
}

export function foot(M, at, R, H, gain, plant = 0, phase = 0.4) {
  const n = 10;
  M.st.set([
    0.05,
    0.038,
    0.022,
    gain - 0.3,
    0.002,
    phase,
    0,
    0.3,
    3,
    0.8 + 128 + 2 * (grownTag(0.8, 0, true, false, true) + 128),
    256.5 + (plant & 31),
    0.1,
  ]);
  let prev = -1;
  for (let j = 0; j <= 4; j++) {
    const h = j / 4,
      rr = R * [1.15, 1.1, 1, 0.75, 0.15][j],
      b = M.n;
    for (let i = 0; i < n; i++) {
      const a = ((i + (j & 1) * 0.5) / n) * 6.2832,
        c = Math.cos(a),
        s = Math.sin(a),
        k = (i + j) & 1 ? 1.15 : 0.92;
      M.v(
        at[0] + c * rr * k,
        at[1] - 0.04 + h * (H + 0.04),
        at[2] + s * rr * k,
        c,
        0.3 + h,
        s,
        0.5,
        0.4,
        (i + j) & 1 ? 1.3 : 0.75,
      );
    }
    if (prev >= 0) for (let i = 0; i < n; i++) M.q(prev + i, prev + ((i + 1) % n), b + ((i + 1) % n), b + i);
    prev = b;
  }
}
