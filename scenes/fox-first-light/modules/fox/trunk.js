import { ellipsoid } from './field.js';
import { loft, muscle, bakeHalf, smin } from './sculpt.js';
import { formParams } from './form.js';
import { coat, tint, shade, PALETTE as C, REGION, noise, ss } from './coat.js';
import { lerp, mix3, clamp, keyed, add } from '../../engine/math.js';

const TIP = { root: [0.6, 0.54, 0.47], tip: [0.78, 0.72, 0.64] };
const ROAN = { root: [0.17, 0.125, 0.1], tip: [0.4, 0.25, 0.17] };

export function buildTrunk(skel) {
  const P = formParams();
  const T = skel.tail,
    S = skel.spine,
    N = skel.neck,
    H = skel.headPoint,
    F = skel.fore,
    Hd = skel.hind;
  const y0 = S[0][1];
  const ty = (x) => {
    for (let i = 0; i < 8; i++)
      if (x >= T[i + 1][0]) return lerp(T[i][1], T[i + 1][1], (T[i][0] - x) / (T[i][0] - T[i + 1][0]));
    return T[8][1];
  };
  const x0 = T[0][0],
    x1 = T[8][0],
    xEnd = lerp(T[7][0], T[8][0], 0.8);
  const tailU = (p) => (x0 - p[0]) / (x0 - x1);
  const xHip = S[0][0],
    xSh = S[5][0];
  const body = [
    [-0.246, [0.047, -0.06, 0.051], [0.018, -0.024, 0.02], 0.5, 0.0, 0],
    [-0.226, [0.0515, -0.068, 0.055], [0.023, -0.034, 0.028], 0.53, 0.08, 0],
    [-0.203, [0.054, -0.078, 0.057], [0.03, -0.05, 0.036], 0.58, 0.15, 0],
    [-0.16, [0.057, -0.084, 0.058], [0.035, -0.062, 0.042], 0.6, 0.2, 0],
    [-0.105, [0.057, -0.074, 0.051], [0.037, -0.052, 0.037], 0.62, 0.28, 1],
    [-0.055, [0.058, -0.081, 0.054], [0.038, -0.058, 0.04], 0.62, 0.32, 1],
    [0.0, [0.059, -0.096, 0.06], [0.039, -0.078, 0.046], 0.62, 0.35, 2],
    [0.06, [0.062, -0.11, 0.063], [0.042, -0.09, 0.048], 0.6, 0.4, 2],
    [0.115, [0.066, -0.111, 0.06], [0.046, -0.091, 0.044], 0.58, 0.4, 2],
    [0.158, [0.073, -0.102, 0.057], [0.05, -0.08, 0.039], 0.55, 0.35, 3],
  ];
  const neckSt = [
    [N[1][0], N[1][1], [0.069, 0.074, 0.053], [0.046, 0.054, 0.036]],
    [N[2][0], N[2][1], [0.061, 0.061, 0.05], [0.042, 0.044, 0.035]],
    [N[3][0], N[3][1], [0.044, 0.048, 0.044], [0.037, 0.04, 0.037]],
    [H(0.03, 0)[0], H(0.03, 0)[1], [0.03, 0.03, 0.03], [0.03, 0.03, 0.03]],
  ];
  const tailSt = [
    [0.15, 0.05, 0.021],
    [0.28, 0.058, 0.02],
    [0.42, 0.062, 0.018],
    [0.56, 0.059, 0.015],
    [0.7, 0.049, 0.012],
    [0.84, 0.034, 0.009],
    [1, 0.015, 0.006],
  ];
  const gscale = [1, P.waist, P.chest, P.neck];
  const rowsFor = (layer, g) => {
    const rows = [];
    for (let i = tailSt.length - 1; i >= 0; i--) {
      const [u, re, rf] = tailSt[i],
        x = i === tailSt.length - 1 ? xEnd : lerp(x0, x1, u),
        c = ty(x);
      const r = layer ? re * lerp(1, P.brush, ss(0.15, 0.4, u)) : rf;
      const under = layer ? 1 + 0.12 * ss(0.6, 0.15, u) : 1;
      rows.push([x, c + r * (layer ? 0.88 + 0.08 * ss(0.3, 0.6, u) : 1), c - r * under, r, 0.5, 0]);
    }
    for (const [x, e, f, waist, keel, grp] of body) {
      const [t, b, w] = layer ? e : f,
        k = layer ? gscale[grp] : g,
        c = (t + b) / 2;
      rows.push([
        x,
        y0 + (layer ? t : c + (t - c) * k),
        y0 + c + (b - c) * k + (layer && grp === 1 ? P.tuck : 0),
        w * k,
        waist,
        layer ? keel * 0.5 : keel,
      ]);
    }
    neckSt.forEach(([x, y, e, f], i) => {
      const [u, d, w] = layer ? e : f,
        k = layer ? (i < 2 ? P.neck : 1) : g,
        r = layer && i < 2 ? P.ruff : 1;
      rows.push([x, y + u * (layer ? k : 1), y - d * k * r, w * k * (1 + (r - 1) * 0.6), 0.5, layer ? 0.1 : 0.2]);
    });
    return rows;
  };
  const target = P.massL * P.trunkShare * 1e-3 * 0.85;
  let g = 1;
  for (let it = 0; it < 3; it++) {
    const v = loft(rowsFor(0, g)).volume(-0.25);
    g *= clamp(Math.sqrt(target / v), 0.8, 1.25);
  }
  g *= P.girth;
  const core = loft(rowsFor(0, g));
  const m = (a, b, r, k, o) => [muscle(a, b, r, o), k];
  const muscles = [
    m([-0.19, y0 + 0.02, 0.017], [0.08, y0 + 0.026, 0.016], [0.017, 0.016], 0.012, { peak: 0.35 }),
    m([-0.115, y0 + 0.02, 0.03], add(Hd.hip, [-0.012, -0.03, -0.006]), [0.026, 0.015], 0.014, { peak: 0.55 }),
    m([-0.208, y0 - 0.008, 0.02], [-0.195, y0 - 0.075, 0.028], [0.02, 0.015], 0.016, { peak: 0.4 }),
    m(add(F.scap, [-0.012, -0.008, -0.012]), add(F.shoulder, [-0.012, 0.0, -0.01]), [0.03, 0.016], 0.016, {
      peak: 0.5,
    }),
    m(add(F.shoulder, [-0.045, -0.04, -0.006]), [-0.03, y0 + 0.01, 0.034], [0.03, 0.014], 0.02, {
      peak: 0.4,
      bow: [0, 0, 0.008],
    }),
    m(add(F.shoulder, [0.012, -0.02, -0.024]), add(F.elbow, [-0.03, 0.062, -0.024]), [0.022, 0.018], 0.016),
    m(H(0.01, -0.005, 0.026), add(F.shoulder, [0.005, -0.012, -0.01]), [0.022, 0.014], 0.016, { peak: 0.55 }),
    m([0.02, y0 - 0.04, 0.036], [-0.12, y0 - 0.01, 0.028], [0.022, 0.012], 0.02),
  ];
  const fleshRaw = (x, y, z) => {
    let d = core(x, y, z);
    if (x > -0.3) for (let i = 0; i < muscles.length; i++) d = smin(d, muscles[i][0](x, y, z), muscles[i][1]);
    return d;
  };
  const lo = [xEnd - 0.03, 0.17, 0],
    hi = [0.34, 0.5, 0.11];
  const flesh = bakeHalf(fleshRaw, lo, hi, 0.006);
  const envCore = loft(rowsFor(1, 1));
  const hipCoat = ellipsoid([S[0][0] + 0.01, y0 - 0.022, 0.029], [0.066, 0.058, 0.03]),
    shCoat = ellipsoid([S[4][0] + 0.011, y0 - 0.018, 0.033], [0.064, 0.064, 0.03]);
  const envRaw = (x, y, z) => {
    const d0 = envCore(x, y, z),
      d = x > -0.35 && x < 0.3 ? smin(smin(d0, hipCoat(x, y, z), 0.035), shCoat(x, y, z), 0.035) : d0,
      k = ss(-0.27, -0.2, x) * ss(0.27, 0.21, x);
    const relief = k > 0 ? Math.min(0.012, Math.max(0, core(x, y, z) - fleshRaw(x, y, z))) : 0;
    return d + (P.lean - P.fill) * ss(0.29, 0.24, x) - 0.15 * P.relief * k * relief * ss(0.36, 0.31, y);
  };
  const env = bakeHalf(envRaw, lo, hi, 0.006);
  const loftAt = (x) =>
    lerp(P.tailLoft * lerp(0.8, 1.25, ss(x1, x0 - 0.16, x)), P.loft, ss(x0 - 0.15, x0 + 0.005, x)) * ss(0.3, 0.23, x);
  const field = (x, y, z) => {
    const o = Math.max(
      loftAt(x) * (1 - 0.45 * ss(-0.27, -0.22, x) * ss(-0.06, -0.11, x) * ss(y0 + 0.01, y0 - 0.05, y)),
      1e-4,
    );
    const e0 = env(x, y, z),
      e = e0 + (e0 > 0.04 || e0 < -0.06 ? 0 : P.grain * noise.simplex3(x * 11 + 3, y * 11, z * 11));
    const gap = flesh(x, y, z) - e;
    const q = 0.85 + 0.15 * Math.tanh(gap / (1.6 * o) - 1);
    const d = e + o * lerp(1, q, ss(-0.26, -0.2, x));
    return x < x0 ? smin(d, flesh(x, y, z) - 0.001, 0.006) : d;
  };
  field.locate = envCore.locate;
  function paint(p, n) {
    const l = field.locate(p[0], p[1], p[2]);
    const x = p[0],
      up = clamp(l.u, -1.3, 1.3),
      along = (x - xHip) / (xSh - xHip);
    const broad = noise.fbm3(x * 9, p[1] * 9, p[2] * 9, 3);
    const streak = noise.fbm3(x * 14 + 5, p[1] * 60, p[2] * 60, 2);
    const s = coat(C.russet);
    const back = ss(0.3, 1.0, up + 0.12 * broad),
      low = ss(0.1, -0.75, up + 0.12 * broad);
    const g2 = (c, r) => Math.exp(-(((along + 0.05 * broad - c) / r) ** 2));
    tint(s, C.deep, 0.75 * back);
    tint(s, C.buff, 0.5 * low);
    tint(s, ROAN, P.griz * 0.38 * ss(0.5, 0.0, along + 0.12 * broad) * (1 - 0.5 * low));
    shade(
      s,
      (1 + 0.1 * broad + 0.07 * streak) *
        (1 - 0.1 * g2(0.82, 0.08) * ss(-0.3, 0.5, up)) *
        (1 - 0.12 * g2(0.36, 0.12) * ss(0.5, -0.3, up)),
    );
    shade(s, P.tone);
    s.len = lerp(0.047, 0.062, ss(-0.6, 0.8, up)) * (1 + 0.06 * broad);
    s.clump = 0.5 + 0.15 * broad;
    s.stiff = lerp(0.55, 0.72, back);
    const sweepDown = 0.22 + 0.62 * (1 - Math.abs(n[1])) + 0.15 * g2(0.15, 0.2);
    s.comb = [-1, -sweepDown, 0.25 * n[2]];
    const edge = up + 0.12 * broad + 0.1 * streak;
    const front = ss(0.8, 1.08, along + 0.08 * broad);
    const reach = lerp(-0.85, -0.22, ss(0.92, 1.28, along)) + P.bib;
    const white = front * ss(reach + 0.32, reach - 0.15, edge);
    const belly = 0.45 * ss(-0.72, -1.0, edge) * ss(-0.1, 0.3, along);
    const w = Math.max(white, belly);
    tint(s, C.cream, ss(0, 0.6, w));
    tint(s, C.white, ss(0.4, 1, w));
    if (white > 0.55) {
      s.region = REGION.white;
      s.clump = 0.62;
      s.stiff = 0.5;
    }
    const nape = ss(0.8, 1.05, along) * back;
    s.stiff = lerp(s.stiff, 0.85, nape);
    s.len *= 1 - 0.25 * ss(1.25, 1.45, along);
    const u = tailU(p);
    if (u > -0.15) {
      const t = ss(-0.12, 0.22, u),
        uc = clamp(u, 0, 1.05);
      s.len = lerp(
        s.len,
        keyed(
          [
            [0, 0.064],
            [0.2, 0.076],
            [0.45, 0.088],
            [0.66, 0.066],
            [0.8, 0.047],
            [1.05, 0.043],
          ],
          uc,
        ) *
          (1 + 0.04 * broad),
        t,
      );
      s.density = lerp(s.density, 1.5, t);
      s.stiff = lerp(s.stiff, 0.5, t);
      s.clump = lerp(s.clump, lerp(0.4, 0.6, ss(0.1, 0.4, u)), t);
      s.comb = mix3(s.comb, [-l.t[0], -l.t[1] - 0.15, 0], t);
      tint(s, C.deep, 0.25 * t);
      tint(s, C.grizzle, 0.1 * t);
      tint(s, C.brown, 0.28 * t * ss(0.0, 1.0, up) * ss(0.12, 0.4, u) * (1 - ss(0.7, 0.82, u)));
      tint(s, C.brown, 0.35 * Math.exp(-(((u - 0.2) / 0.06) ** 2)) * ss(0.5, 0.9, up));
      tint(s, C.buff, 0.22 * t * ss(0, -0.9, up) * (1 - ss(0.55, 0.7, u)));
      const tip = ss(0.82, 0.93, u + 0.03 * streak + 0.02 * broad);
      tint(s, C.cream, ss(0, 0.6, tip) * 0.8);
      tint(s, TIP, ss(0.3, 1, tip));
      if (u > 0.0) s.region = REGION.tail;
    }
    return s;
  }
  const ruffC = [S[5][0] + 0.045, S[5][1] - 0.06];
  function finish(s, p, n) {
    if (
      s.len < 0.012 ||
      (s.region !== REGION.body && s.region !== REGION.white && s.region !== REGION.leg && s.region !== REGION.head)
    )
      return s;
    const r = Math.hypot((p[0] - ruffC[0]) / 0.11, (p[1] - ruffC[1]) / 0.085);
    const k = ss(1.0, 0.35, r) * ss(0.8, 0.1, n[1]) * ss(0.012, 0.03, s.len);
    if (k <= 0) return s;
    s.len = Math.min(0.095, s.len * (1 + 0.18 * k));
    s.density = lerp(s.density, 1.45, k);
    s.comb = mix3(s.comb, [-0.5, -1, 0.3 * n[2]], 0.7 * k);
    return s;
  }
  const limbInset = (x, y, fore) => P.limbInset * (fore ? ss(0.19, 0.3, y) : ss(0.2, 0.31, y));
  return {
    limbInset,
    field,
    paint,
    finish,
    tailU,
    flesh,
    env,
    loftAt,
    fit: { girth: g, fleshL: flesh.volume() * 1000, envL: env.volume() * 1000 },
  };
}
