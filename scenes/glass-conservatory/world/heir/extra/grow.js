import * as C from '../../sprays/top-core.js';
import { bough, strand } from '../../sprays/top-trees.js';
import { shadeLeaf } from '../../sprays/top-shade.js';
import { sculpt } from './wood.js';
const {
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  norm,
  mix3,
  clamp,
  mix,
  ss,
  dist,
  noise,
  noise3,
  resample,
  plen,
  TAU,
  GOLD,
  UP,
  at,
  tan,
  jit,
  march,
  spray,
  stem,
  leavesOn,
  leaf,
  anyPerp,
} = C;

export function species(T) {
  const K = T.K,
    P = (col, shape, o = {}) =>
      K.palette({
        col,
        shape,
        gloss: 0.35,
        trans: 0.7,
        cup: 0.2,
        vary: 0.6,
        back: [col[0] * 1.3 + 0.004, col[1] * 1.18 + 0.004, col[2] * 1.3 + 0.004],
        ...o,
      });
  const S = (col) => K.palette({ col, back: col, young: col, shape: 'stem', gloss: 0.15, trans: 0, vary: 0.3 });
  const pal = {
    fig: P([0.044, 0.082, 0.032], 'ovate', {
      gloss: 0.5,
      trans: 0.78,
      vary: 0.45,
      young: [0.09, 0.135, 0.036],
      back: [0.07, 0.108, 0.05],
    }),
    figB: P([0.054, 0.09, 0.031], 'ovate', {
      gloss: 0.42,
      trans: 0.8,
      vary: 0.45,
      young: [0.095, 0.135, 0.036],
      back: [0.078, 0.114, 0.05],
    }),
    figC: P([0.038, 0.074, 0.035], 'lance', {
      gloss: 0.48,
      trans: 0.76,
      vary: 0.45,
      young: [0.095, 0.14, 0.038],
      back: [0.064, 0.1, 0.052],
    }),
    broad: P([0.045, 0.083, 0.031], 'obovate', {
      gloss: 0.45,
      trans: 0.74,
      vary: 0.45,
      young: [0.095, 0.13, 0.036],
      back: [0.072, 0.108, 0.05],
    }),
    broadB: P([0.055, 0.091, 0.032], 'ovate', {
      gloss: 0.4,
      trans: 0.76,
      vary: 0.45,
      young: [0.095, 0.13, 0.038],
      back: [0.08, 0.114, 0.05],
    }),
    leg: P([0.058, 0.1, 0.036], 'obovate', {
      gloss: 0.25,
      trans: 0.9,
      cup: 0.1,
      vary: 0.45,
      young: [0.12, 0.165, 0.038],
    }),
    legB: P([0.05, 0.092, 0.039], 'obovate', {
      gloss: 0.25,
      trans: 0.88,
      cup: 0.1,
      vary: 0.45,
      young: [0.11, 0.16, 0.04],
    }),
    vine: P([0.044, 0.08, 0.032], 'ovate', { gloss: 0.4, trans: 0.72, young: [0.1, 0.14, 0.035] }),
    vineB: P([0.054, 0.09, 0.032], 'heart', { gloss: 0.35, trans: 0.75, young: [0.12, 0.15, 0.04] }),
    jas: P([0.04, 0.076, 0.032], 'lance', { gloss: 0.48, trans: 0.72, young: [0.09, 0.125, 0.035] }),
    jasB: P([0.05, 0.086, 0.034], 'lance', { gloss: 0.42, trans: 0.75, young: [0.11, 0.14, 0.04] }),
    pothos: P([0.048, 0.088, 0.03], 'heart', { gloss: 0.45, trans: 0.62, young: [0.13, 0.15, 0.04] }),
    pothosB: P([0.04, 0.078, 0.032], 'heart', { gloss: 0.45, trans: 0.6, young: [0.11, 0.14, 0.04] }),
    hang: P([0.054, 0.09, 0.04], 'round', { gloss: 0.3, trans: 0.72, young: [0.11, 0.15, 0.04] }),
    hangB: P([0.045, 0.082, 0.036], 'heart', { gloss: 0.38, trans: 0.7, young: [0.1, 0.14, 0.04] }),
    creep: P([0.036, 0.068, 0.028], 'heart', {
      gloss: 0.38,
      trans: 0.6,
      young: [0.085, 0.12, 0.034],
      back: [0.05, 0.082, 0.04],
    }),
    creepB: P([0.042, 0.074, 0.028], 'heart', {
      gloss: 0.35,
      trans: 0.62,
      young: [0.09, 0.125, 0.034],
      back: [0.055, 0.088, 0.04],
    }),
    twin: P([0.04, 0.072, 0.03], 'ovate', {
      gloss: 0.35,
      trans: 0.68,
      young: [0.09, 0.125, 0.035],
      back: [0.055, 0.088, 0.042],
    }),
    twinB: P([0.046, 0.078, 0.03], 'lobed', {
      gloss: 0.32,
      trans: 0.7,
      young: [0.095, 0.13, 0.035],
      back: [0.06, 0.092, 0.042],
    }),
    dusk: P([0.026, 0.05, 0.024], 'ovate', {
      gloss: 0.25,
      trans: 0.45,
      vary: 0.35,
      young: [0.045, 0.072, 0.028],
      back: [0.034, 0.058, 0.032],
    }),
    duskB: P([0.03, 0.054, 0.024], 'heart', {
      gloss: 0.25,
      trans: 0.45,
      vary: 0.35,
      young: [0.048, 0.075, 0.028],
      back: [0.037, 0.062, 0.032],
    }),
    bloom: K.palette({
      col: [0.6, 0.58, 0.5],
      shape: 'petal',
      gloss: 0.2,
      trans: 0.6,
      petal: 1,
      young: [0.6, 0.55, 0.42],
      vary: 0.2,
      cup: 0.2,
    }),
    wood: S([0.085, 0.075, 0.062]),
    wood2: S([0.065, 0.052, 0.04]),
    green: S([0.06, 0.08, 0.032]),
  };
  const base = { ...shadeLeaf(T), wood: pal.wood };
  return {
    pal,
    fig: {
      ...base,
      kind: 'flat',
      tree: true,
      fig: true,
      pal: pal.fig,
      pal2: pal.figC,
      pals: [pal.fig, pal.figB, pal.figC],
      bark: [0.118, 0.107, 0.09],
      rootc: [0.1, 0.078, 0.06],
      style: 4,
      moss: 0.22,
      L: 0.1,
      W: 0.52,
      n: 70,
      arr: 'alt',
      fwd: 0.75,
      shoot: 0.36,
      kids: 7,
      g: 0.15,
      droop: 0.14,
      curl: 0.22,
      roll: 0.55,
      jit: 0.4,
      miss: 0.03,
      flush: 0.18,
      r: 0.003,
      flat: 0.85,
      thick: 0.3,
      tilt: 0.4,
      flex: 0.25,
      flutter: 0.3,
    },
    banyan: {
      ...base,
      kind: 'flat',
      tree: true,
      fig: true,
      pal: pal.broad,
      pal2: pal.broadB,
      pals: [pal.broad, pal.broadB, pal.fig],
      bark: [0.122, 0.113, 0.098],
      rootc: [0.1, 0.08, 0.062],
      style: 4,
      moss: 0.25,
      L: 0.115,
      W: 0.56,
      n: 58,
      arr: 'alt',
      fwd: 0.7,
      shoot: 0.38,
      kids: 7,
      g: 0.12,
      droop: 0.12,
      curl: 0.2,
      roll: 0.55,
      jit: 0.4,
      miss: 0.03,
      flush: 0.15,
      r: 0.0035,
      flat: 0.85,
      thick: 0.32,
      tilt: 0.4,
      flex: 0.22,
      flutter: 0.28,
    },
    legume: {
      ...base,
      kind: 'flat',
      tree: true,
      pal: pal.leg,
      pal2: pal.legB,
      pals: [pal.leg, pal.legB],
      wood: pal.wood2,
      bark: [0.13, 0.115, 0.098],
      rootc: [0.1, 0.085, 0.07],
      style: 0,
      uvk: 1.6,
      moss: 0.2,
      L: 0.075,
      W: 0.5,
      n: 100,
      arr: 'pair',
      fwd: 0.5,
      droop: 0.06,
      curl: 0.12,
      roll: 0.35,
      vee: 0.08,
      jit: 0.3,
      shoot: 0.4,
      kids: 8,
      g: 0.1,
      miss: 0.03,
      r: 0.0022,
      flat: 1,
      thick: 0.26,
      tilt: 0.25,
      flex: 0.3,
      flutter: 0.4,
    },
    vine: {
      kind: 'vine',
      pal: pal.vine,
      pal2: pal.vineB,
      pals: [pal.vine, pal.vineB],
      wood: pal.wood2,
      bark: [0.09, 0.075, 0.06],
      style: 0,
      L: 0.085,
      W: 0.6,
      n: 42,
      arr: 'alt',
      fwd: 0.7,
      droop: 0.4,
      curl: 0.3,
      roll: 1.1,
      jit: 0.7,
      flex: 0.45,
      flutter: 0.4,
      shoot: 0.45,
      g: 1.0,
      kids: 6,
      r: 0.003,
      miss: 0.06,
      t0: 0.08,
      flat: 0.2,
    },
    jasmine: {
      kind: 'vine',
      pal: pal.jas,
      pal2: pal.jasB,
      pals: [pal.jas, pal.jasB],
      wood: pal.green,
      bark: [0.09, 0.075, 0.06],
      style: 0,
      L: 0.07,
      W: 0.45,
      n: 56,
      arr: 'opp',
      fwd: 0.8,
      droop: 0.3,
      curl: 0.25,
      roll: 0.9,
      jit: 0.6,
      flex: 0.5,
      flutter: 0.4,
      shoot: 0.42,
      g: 1.0,
      kids: 6,
      r: 0.0025,
      miss: 0.05,
      t0: 0.08,
      flat: 0.2,
      bloom: 0.1,
    },
    pothos: {
      kind: 'vine',
      pal: pal.pothos,
      pal2: pal.pothosB,
      pals: [pal.pothos, pal.pothosB],
      wood: pal.green,
      bark: [0.08, 0.08, 0.05],
      style: 3,
      L: 0.11,
      W: 0.72,
      n: 34,
      arr: 'alt',
      fwd: 0.2,
      droop: 0.85,
      curl: 0.22,
      roll: 0.8,
      jit: 0.5,
      flex: 0.25,
      flutter: 0.3,
      shoot: 0.45,
      g: 1.2,
      kids: 5,
      r: 0.004,
      miss: 0.04,
      t0: 0.05,
      flat: 0.1,
    },
    creeper: {
      kind: 'vine',
      pal: pal.creep,
      pal2: pal.creepB,
      pals: [pal.creep, pal.creepB],
      wood: pal.green,
      bark: [0.1, 0.085, 0.065],
      style: 0,
      L: 0.12,
      W: 0.7,
      n: 32,
      arr: 'alt',
      fwd: 0.3,
      droop: 0.8,
      curl: 0.25,
      roll: 0.8,
      jit: 0.5,
      flex: 0.25,
      flutter: 0.3,
      shoot: 0.42,
      g: 1.1,
      kids: 5,
      r: 0.004,
      miss: 0.05,
      t0: 0.05,
      flat: 0.1,
      flush: 0.1,
    },
    twiner: {
      kind: 'vine',
      pal: pal.twin,
      pal2: pal.twinB,
      pals: [pal.twin, pal.twinB],
      wood: pal.wood2,
      bark: [0.1, 0.085, 0.065],
      style: 0,
      L: 0.11,
      W: 0.6,
      n: 36,
      arr: 'alt',
      fwd: 0.7,
      droop: 0.45,
      curl: 0.3,
      roll: 1.0,
      jit: 0.6,
      flex: 0.4,
      flutter: 0.35,
      shoot: 0.45,
      g: 1.0,
      kids: 6,
      r: 0.003,
      miss: 0.06,
      t0: 0.08,
      flat: 0.2,
      flush: 0.12,
    },
    dusk: {
      kind: 'vine',
      pal: pal.dusk,
      pal2: pal.duskB,
      pals: [pal.dusk, pal.duskB],
      wood: pal.wood2,
      bark: [0.08, 0.07, 0.056],
      style: 0,
      L: 0.1,
      W: 0.68,
      n: 40,
      arr: 'alt',
      fwd: 0.5,
      droop: 0.65,
      curl: 0.25,
      roll: 0.8,
      jit: 0.45,
      flex: 0.25,
      flutter: 0.25,
      shoot: 0.36,
      g: 1.0,
      kids: 5,
      r: 0.003,
      miss: 0.04,
      t0: 0.05,
      flat: 0.1,
      flush: 0,
    },
    duskTrail: {
      kind: 'vine',
      pal: pal.duskB,
      pal2: pal.dusk,
      pals: [pal.duskB, pal.dusk],
      wood: pal.wood2,
      bark: [0.08, 0.07, 0.056],
      style: 0,
      L: 0.085,
      W: 0.7,
      n: 42,
      arr: 'spiral',
      fwd: 0.3,
      droop: 0.8,
      curl: 0.25,
      roll: 1.2,
      jit: 0.45,
      flex: 0.45,
      flutter: 0.3,
      r: 0.0028,
      t0: 0.04,
      miss: 0.06,
      shoot: 0.36,
      kids: 5,
      g: 1.2,
      flush: 0,
    },
    trail: {
      kind: 'vine',
      pal: pal.hangB,
      pal2: pal.vine,
      pals: [pal.hangB, pal.vineB],
      wood: pal.green,
      bark: [0.09, 0.075, 0.06],
      style: 0,
      L: 0.08,
      W: 0.7,
      n: 44,
      arr: 'spiral',
      fwd: 0.3,
      droop: 0.8,
      curl: 0.25,
      roll: 1.4,
      jit: 0.6,
      flex: 0.55,
      flutter: 0.35,
      r: 0.0028,
      t0: 0.04,
      miss: 0.08,
      shoot: 0.4,
      kids: 5,
      g: 1.2,
    },
    bead: {
      kind: 'vine',
      pal: pal.hang,
      pal2: pal.hangB,
      pals: [pal.hang, pal.hangB],
      wood: pal.green,
      bark: [0.09, 0.075, 0.06],
      style: 0,
      L: 0.055,
      W: 0.8,
      n: 75,
      arr: 'spiral',
      fwd: 0.6,
      droop: 0.35,
      curl: 0.2,
      roll: 1.6,
      jit: 0.6,
      miss: 0.1,
      flex: 0.55,
      flutter: 0.4,
      r: 0.0022,
      t0: 0.04,
      shoot: 0.4,
      kids: 5,
      g: 1.2,
    },
  };
}
export const leafArea = (sp) => sp.L * sp.L * sp.W * 0.65 * 0.9;

export function wood(T, pts, r0, r1, sp, seg, o = {}) {
  if (!pts || pts.length < 2) return;
  const m = T.bark,
    rf = typeof r0 === 'function' ? r0 : (t) => mix(r0, r1, t),
    R0 = rf(0);
  if (sp.tree && (o.sculpt || R0 > 0.06)) return sculpt(T, pts, rf, sp, { knots: 0, seg: 8, step: 0.2, max: 40, ...o });
  const k = 0.9 + 0.2 * T.rng(),
    col = (o.col || sp.bark).map((v) => v * k);
  C.barkMat(m, col, o.style ?? sp.style ?? 0, T.rng(), o.moss ?? 0.06, 0.12, o.ao ?? 0.85);
  C.tube(m, pts, rf, seg || (R0 > 0.1 ? 12 : R0 > 0.05 ? 9 : R0 > 0.025 ? 6 : R0 > 0.012 ? 5 : 4), o);
}
export const taper =
  (r0, r1, e = 0.85) =>
  (t) =>
    mix(r0, r1, Math.pow(t, e));

export function settle(f, p, pad, steps = 10, h = 0.25) {
  let q = p.slice();
  for (let i = 0; i < steps; i++) {
    const d = f(q[0], q[1], q[2]);
    if (d >= pad) break;
    q = madd(q, C.grad(f, q, 0.2), Math.min(h, pad - d + 0.03));
  }
  return q;
}
const worst = (pts, f, from = 1) => {
  let w = 9;
  for (let i = from; i < pts.length; i++) {
    const d = f(pts[i][0], pts[i][1], pts[i][2]);
    if (d < w) w = d;
  }
  return w;
};

export function limb(T, a, b, f, o = {}) {
  const r = T.rng,
    L = dist(a, b);
  if (L < 0.05) return [a, b];
  const D = norm(sub(b, a));
  let side = norm([D[2], 0, -D[0]]);
  if (!isFinite(side[0]) || Math.hypot(D[0], D[2]) < 0.05) side = [1, 0, 0];
  const lift = o.lift ?? 0.12,
    wob = o.wob ?? 0.06,
    pad = o.pad ?? 0.08,
    n = o.n || clamp(Math.round(L / 0.25), 4, 28);
  const m = clamp(Math.round(L / 0.7), 3, 8),
    bow = (r() - 0.5) * 0.2 * Math.min(L, 5);
  const jitv = Array.from({ length: m + 1 }, () => [r() - 0.5, r() - 0.5, r() - 0.5]);
  const gn = o.gnarl || 0,
    elbow = [];
  if (gn) {
    let sx = 0,
      sy = 0,
      sg = r() < 0.5 ? 1 : -1;
    const ph = r() * 2;
    for (let i = 0; i <= m; i++) {
      if (r() < 0.55) sg = -sg;
      sx = sx * 0.4 + sg * (0.5 + r());
      sy = sy * 0.4 + (r() - 0.5) * 1.6;
      elbow.push([sx + Math.sin((i / m) * 5 + ph) * 0.8, sy]);
    }
  }
  const make = (dy, ds, via) => {
    if (via) return resample([a, ...via, b], n);
    const c = [];
    for (let i = 0; i <= m; i++) {
      const t = i / m,
        e = Math.sin(t * Math.PI),
        w = e * wob * Math.min(L, 3.5) * 2;
      let p = mix3(a, b, t),
        s = (bow + ds) * e,
        up = (lift * L + dy) * e;
      if (o.arch) {
        const k = 1 - (1 - t) ** (1 + o.arch * 1.6);
        p = [p[0], mix(a[1], b[1], k), p[2]];
      }
      if (gn) {
        const g = gn * Math.min(L, 3.5) * 0.07 * Math.sqrt(e);
        s += elbow[i][0] * g;
        up += elbow[i][1] * g * 0.6;
      }
      c.push([
        p[0] + side[0] * s + jitv[i][0] * w,
        p[1] + up + jitv[i][1] * w * 0.6,
        p[2] + side[2] * s + jitv[i][2] * w,
      ]);
    }
    if (o.d0) c[1] = mix3(c[1], madd(a, o.d0, (L / m) * 1.2), 0.55);
    return resample(c, n);
  };
  const from = o.from ?? Math.min(n - 1, Math.ceil(0.4 / (L / n)));
  let best = make(0, 0, o.via),
    bw = worst(best, f, from);
  if (bw < pad && !o.via && o.search !== false) {
    const k = Math.min(o.reach ?? 1.6, 0.35 * L + 0.3);
    for (const [dy, ds] of [
      [-0.5, 0],
      [0.5, 0],
      [0, 0.6],
      [0, -0.6],
      [-1, 0],
      [1, 0],
      [0, 1.2],
      [0, -1.2],
      [-0.8, 0.8],
      [-0.8, -0.8],
      [0.8, 0.8],
      [0.8, -0.8],
    ]) {
      const c = make(dy * k, ds * k),
        w = worst(c, f, from) - 0.05 * (Math.abs(dy) + Math.abs(ds));
      if (w > bw) {
        bw = w;
        best = c;
      }
      if (w > pad) break;
    }
  }
  if (bw < pad && o.relax !== false) {
    let P = best.map((p) => p.slice());
    for (let it = 0; it < 6; it++) {
      for (let i = 1; i < n; i++) {
        const d = f(...P[i]);
        if (d < pad) P[i] = madd(P[i], C.grad(f, P[i], 0.2), Math.min(0.3, pad - d));
      }
      P = P.map((p, i) => (i === 0 || i === n ? p : mix3(p, mix3(P[i - 1], P[i + 1], 0.5), 0.4)));
    }
    best = P;
  }
  return best;
}

function blossoms(T, p, up) {
  const r = T.rng,
    n = 4 + ((r() * 5) | 0);
  for (let i = 0; i < n; i++) {
    const c = [p[0] + (r() - 0.5) * 0.1, p[1] + (r() - 0.5) * 0.1, p[2] + (r() - 0.5) * 0.1],
      N = jit(r, up, 1.2),
      A = anyPerp(N),
      B = cross(N, A),
      a0 = r() * 6;
    for (let k = 0; k < 5; k++) {
      const a = a0 + k * 1.2566,
        ca = Math.cos(a),
        sa = Math.sin(a);
      leaf(
        T,
        c[0],
        c[1],
        c[2],
        A[0] * ca + B[0] * sa + N[0] * 0.3,
        A[1] * ca + B[1] * sa + N[1] * 0.3,
        A[2] * ca + B[2] * sa + N[2] * 0.3,
        N[0],
        N[1],
        N[2],
        0.022,
        0.013,
        T.SP.pal.bloom,
        0.1,
        r(),
        0.2,
      );
    }
  }
}

export function tuft(T, p, d, len, sp, o = {}) {
  const r = T.rng,
    f = o.free || T.free,
    c0 = T.K.count;
  const pts = march(T, p, d, len, 3, o.g ?? sp.g ?? 0.6, { wob: 0.2, free: f, min: 0.3, pad: o.pad ?? 0.0 });
  if (!pts) return 0;
  const id = spray(T, pts[0], pts[pts.length - 1], o.flex ?? 0.3, sp.flutter ?? 0.35, -1);
  stem(T, pts, (sp.r ?? 0.003) * 1.8, (sp.r ?? 0.003) * 0.7, sp.wood);
  const up = o.up || UP,
    tone = o.tone ?? 0.45,
    shade = o.shade ?? 1,
    k = o.k ?? 1,
    dens = o.dens ?? 1;
  leavesOn(T, pts, sp, { t0: 0.35, tone, shade, up, k, dens, minN: 6 });
  const A = anyPerp(d),
    B = cross(d, A),
    nk = Math.max(2, Math.round((sp.kids ?? 6) * (o.kids ?? 1) * (0.75 + 0.5 * r())));
  const flat = o.flat ?? sp.flat ?? 0.3;
  let a = r() * TAU,
    cur = id;
  for (let i = 0; i < nk; i++) {
    const u = (i + r()) / nk,
      t = 0.15 + 0.8 * u,
      q = at(pts, t);
    a += GOLD + (r() - 0.5) * 0.7;
    const ca = Math.cos(a),
      sa = Math.sin(a),
      s = mix(1.3, 0.6, u);
    let dd = [
      d[0] + (A[0] * ca + B[0] * sa) * s,
      d[1] + (A[1] * ca + B[1] * sa) * s,
      d[2] + (A[2] * ca + B[2] * sa) * s,
    ];
    dd[1] = dd[1] * (1 - flat * 0.8) + 0.1 * flat;
    dd = norm(dd);
    const sl = (sp.shoot ?? 0.45) * (0.65 + 0.7 * r()) * k * mix(1.15, 0.8, u);
    const sh = march(T, q, dd, sl, 2, (o.g ?? sp.g ?? 0.6) * (0.4 + 1.2 * r()), {
      wob: 0.3,
      free: f,
      min: 0.4,
      pad: o.pad ?? 0.0,
    });
    if (!sh) continue;
    if (C.inSpray(T) > 128 - sl * sp.n * dens - 6)
      cur = spray(T, sh[0], sh[sh.length - 1], sp.flex ?? 0.35, sp.flutter ?? 0.35, id);
    stem(T, sh, sp.r ?? 0.003, (sp.r ?? 0.003) * 0.4, sp.wood);
    leavesOn(T, sh, sp, {
      tone: tone + (r() - 0.5) * 0.1 + u * 0.06,
      shade: shade * (0.92 + 0.08 * r()),
      up: jit(r, up, 0.7),
      k,
      dens,
      minN: 6,
    });
  }
  if (sp.bloom && r() < (o.bloom ?? sp.bloom) && C.inSpray(T) < 80) blossoms(T, at(pts, 0.8), up);
  if (cur !== id) C.endSpray(T, 4);
  return T.K.count - c0;
}

export function clump(T, root, c, e, sp, budget, o = {}) {
  const r = T.rng,
    f = o.free || T.free,
    c0 = T.K.count,
    seed = r() * 40;
  const pals = sp.pals || [sp.pal],
    pi = (r() * pals.length) | 0;
  const S = { ...sp, pal: pals[pi], pal2: pals[(pi + 1) % pals.length] };
  const out = o.out || norm(sub(c, root)),
    size = (e[0] + e[1] + e[2]) / 3;
  const tone = o.tone ?? 0.45,
    k = o.k ?? 1,
    gap = o.gap ?? 0.3;
  const nr = clamp(Math.round(size * 7), 3, 8),
    ribs = [];
  const a0 = r() * TAU;
  for (let i = 0; i < nr; i++) {
    const az = a0 + i * GOLD,
      el = mix(-0.35, 1.1, (i + r()) / nr),
      ce = Math.cos(el);
    let dir = norm([Math.cos(az) * ce + out[0] * 0.5, Math.sin(el) + out[1] * 0.4, Math.sin(az) * ce + out[2] * 0.5]);
    let tip = [c[0] + dir[0] * e[0] * 0.7, c[1] + dir[1] * e[1] * 0.7, c[2] + dir[2] * e[2] * 0.7];
    for (let j = 0; j < 4 && f(...tip) < 0.05; j++) tip = mix3(tip, root, 0.3);
    if (dist(tip, root) < 0.15) continue;
    const mid = mix3(root, tip, 0.5);
    mid[1] += 0.12 * size;
    const pts = C.arc(root, mid, tip, 4);
    if (o.wood !== false && size > 0.3)
      wood(T, pts, taper(clamp(size * 0.03, 0.008, 0.022) * (o.wk ?? 1), 0.004), 0, sp, 4, { ao: 0.7 });
    ribs.push(pts);
  }
  if (!ribs.length) ribs.push([root, mix3(root, c, 0.5), c]);
  let tries = 0;
  const maxT = 30 + budget / 25;
  while (T.K.count - c0 < budget && tries++ < maxT) {
    const rb = ribs[(r() * ribs.length) | 0],
      t = 0.3 + 0.7 * Math.sqrt(r()),
      q = at(rb, t);
    let dir = [(q[0] - c[0]) / e[0], (q[1] - c[1]) / e[1], (q[2] - c[2]) / e[2]];
    const D = tan(rb, t);
    let d = jit(
      r,
      norm([dir[0] + D[0] * 0.6 + out[0] * 0.3, dir[1] * 0.8 + D[1] * 0.5 + 0.15, dir[2] + D[2] * 0.6 + out[2] * 0.3]),
      1.1,
    );
    d[1] *= 1 - (sp.flat ?? 0.3) * 0.6;
    d = norm(d);
    const len = clamp(size * (0.55 + 0.5 * r()), 0.3, 0.95) * (o.len ?? 1),
      m = madd(q, d, len * 0.6);
    const qq = Math.hypot((m[0] - c[0]) / e[0], (m[1] - c[1]) / e[1], (m[2] - c[2]) / e[2]);
    const nz = noise3(m[0] * 2.2 + seed, m[1] * 2.2, m[2] * 2.2, 5);
    if (tries < maxT * 0.7 && (qq > 1.05 + (nz - 0.5) * 0.9 || nz < gap)) continue;
    if (f(m[0], m[1], m[2]) < -0.05) continue;
    if (T.occ(m[0], m[1], m[2]) > (o.occ ?? 7) + tries * 0.02) continue;
    const hi = clamp(((m[1] - c[1]) / e[1]) * 0.5 + 0.5),
      k0 = T.K.count;
    const up = jit(r, norm([d[0] * 0.7 + out[0] * 0.4, 0.9 + d[1] * 0.4, d[2] * 0.7 + out[2] * 0.4]), 0.6);
    tuft(T, q, d, len, S, {
      free: f,
      up,
      tone: tone + 0.14 * (hi - 0.5) + (qq - 0.6) * 0.15 + (r() - 0.5) * 0.08,
      shade: (o.shade ?? 1) * mix(0.72, 1, clamp(qq * 0.8 + hi * 0.3)),
      k: k * (0.9 + 0.2 * r()),
      g: (o.g ?? sp.g ?? 0.6) * (0.5 + r()),
      kids: o.kids,
      dens: o.dens,
      bloom: o.bloom,
    });
    T.mark(k0);
  }
  return T.K.count - c0;
}

export function fan(T, p, d, len, sp, o = {}) {
  const r = T.rng,
    c0 = T.K.count,
    up = o.up || UP,
    tone = o.tone ?? 0.45,
    shade = o.shade ?? 1,
    k = o.k ?? 1,
    dens = o.dens ?? 1;
  let S = cross(d, up);
  if (C.len(S) < 0.05) S = anyPerp(d);
  S = norm(S);
  const N = norm(cross(S, d)),
    rise = o.rise ?? 0.12,
    fall = o.fall ?? 0.15;
  const tip = o.tip || madd(p, d, len);
  const ctl = madd(mix3(p, tip, 0.5), N, len * rise);
  const pts = C.arc(p, ctl, madd(tip, N, -len * fall * 0.3), 3);
  const id = spray(T, pts[0], pts[3], o.flex ?? sp.flex ?? 0.25, sp.flutter ?? 0.3, -1);
  const rr = sp.r ?? 0.003;
  stem(T, pts, rr * 1.7, rr * 0.6, sp.wood);
  const nk = Math.max(3, Math.round((sp.kids ?? 7) * (o.kids ?? 1))),
    per = Math.max(5, Math.min(110, (o.n ?? len * sp.n * 3) / (nk + 1)));
  const put = (sh, tn, shd, u2) => {
    const l = dist(sh[0], sh[sh.length - 1]) || 0.1;
    leavesOn(T, sh, sp, {
      t0: 0.12,
      tone: tn,
      shade: shd,
      up: u2,
      k,
      dens: per / Math.max(0.5, l * 0.88 * sp.n),
      minN: 4,
    });
  };
  put([pts[1], pts[2], pts[3]], tone + 0.05, shade, N);
  const spread = o.spread ?? 1.1,
    sg0 = r() < 0.5 ? 1 : -1;
  for (let i = 0; i < nk; i++) {
    const u = (i + 0.5 * r()) / nk,
      t = 0.2 + 0.72 * u,
      q = at(pts, t),
      sg = (i & 1 ? 1 : -1) * sg0;
    const an = mix(1.15, 0.4, u) * spread * (0.8 + 0.4 * r()),
      cs = Math.cos(an),
      sn = Math.sin(an) * sg,
      lift = (r() - 0.4) * 0.35;
    const dd = [
      d[0] * cs + S[0] * sn + N[0] * lift,
      d[1] * cs + S[1] * sn + N[1] * lift,
      d[2] * cs + S[2] * sn + N[2] * lift,
    ];
    let sl = len * mix(0.75, 0.45, u) * (0.8 + 0.4 * r()) * (o.wide ?? 1);
    let e = madd(q, dd, sl);
    if (o.clip) {
      e = o.clip(q, e);
      sl = dist(q, e);
      if (sl < 0.06) continue;
    }
    if (C.inSpray(T) + per + 4 > 128) spray(T, q, e, sp.flex ?? 0.25, sp.flutter ?? 0.3, id);
    const sh = [q, madd(mix3(q, e, 0.5), N, sl * 0.08), madd(e, N, -sl * fall * 0.4)];
    C.twig(T, q, sh[2], rr, rr * 0.4, sp.wood);
    put(sh, tone + (r() - 0.5) * 0.08 + u * 0.05, shade, jit(r, N, 0.3));
  }
  return T.K.count - c0;
}

export function outline(r, lobes = 5, amp = 0.16) {
  const ph = [r() * 6, r() * 6, r() * 6],
    n2 = lobes + 3 + ((r() * 3) | 0);
  return (a) =>
    1 + amp * (0.5 * Math.sin(a * 2 + ph[0]) + 0.6 * Math.sin(a * lobes + ph[1]) + 0.4 * Math.sin(a * n2 + ph[2]));
}

export function pad(T, root, c, e, sp, budget, o = {}) {
  const r = T.rng,
    f = o.free || T.free,
    c0 = T.K.count;
  const pals = sp.pals || [sp.pal],
    pi = (r() * pals.length) | 0;
  const S = { ...sp, pal: pals[pi], pal2: pals[(pi + 1) % pals.length] };
  const [rx, th, rz] = e,
    R = Math.sqrt(rx * rz),
    edge = o.edge || outline(r, clamp(Math.round(R * 5), 3, 7), o.scallop ?? 0.2);
  const tone = o.tone ?? 0.45,
    k = o.k ?? 1,
    tilt = o.tilt || [0, 0],
    seed = r() * 30,
    gap = o.gap ?? 0.15;
  const base = (x, z) => c[1] + tilt[0] * (x - c[0]) + tilt[1] * (z - c[2]);
  const rad = (x, z) => {
    const u = (x - c[0]) / rx,
      v = (z - c[2]) / rz;
    return Math.hypot(u, v) / edge(Math.atan2(v, u));
  };
  const bump = (x, z) => 0.75 + 0.5 * noise(x * 1.8 + seed, z * 1.8, 9);
  const top = (q) => th * (0.3 + 0.7 * Math.sqrt(Math.max(0, 1 - q * q * q)));
  const bot = (q) => th * 0.12 * q * q - th * 0.1 * ss(0.7, 1.05, q);
  const P = (a, q, h) => {
    const g = edge(a) * q,
      x = c[0] + Math.cos(a) * g * rx,
      z = c[2] + Math.sin(a) * g * rz;
    return [x, base(x, z) + h, z];
  };
  const clip = (q, e2) => {
    let g = rad(e2[0], e2[2]);
    const lim = 1.0 + 0.06 * r();
    if (g > lim) {
      const g0 = rad(q[0], q[2]);
      if (g0 >= lim) return q;
      e2 = mix3(q, e2, clamp((lim - g0) / (g - g0 || 1)));
      g = lim;
    }
    const b = base(e2[0], e2[2]);
    e2 = [e2[0], clamp(e2[1], b + bot(g) - 0.03, b + top(g) * bump(e2[0], e2[2]) + 0.04), e2[2]];
    for (let i = 0; i < 3 && f(e2[0], e2[1], e2[2]) < 0; i++) e2 = mix3(q, e2, 0.55);
    return e2;
  };
  const nr = clamp(Math.round(3 + R * 5), 3, 9),
    ribs = [],
    a0 = r() * TAU;
  const inA = Math.atan2(root[2] - c[2], root[0] - c[0]),
    off = Math.hypot(root[0] - c[0], root[2] - c[2]) / R;
  for (let i = 0; i < nr; i++) {
    const a =
      off > 0.4 ? inA + Math.PI + ((i + 0.5) / nr - 0.5) * 4.4 + (r() - 0.5) * 0.3 : a0 + ((i + r() * 0.6) / nr) * TAU;
    let tip = P(a, 0.72 + 0.12 * r(), 0.02);
    for (let j = 0; j < 4 && f(...tip) < 0.03; j++) tip = mix3(tip, root, 0.3);
    const l = dist(tip, root);
    if (l < 0.12) continue;
    let from = root;
    if (i > 2 && ribs.length && r() < 0.5) {
      let bd = 1e9;
      for (const rb of ribs) {
        const q = at(rb, 0.45),
          d = dist(q, tip);
        if (d < bd) {
          bd = d;
          from = q;
        }
      }
    }
    const mid = mix3(from, tip, 0.5);
    mid[1] = Math.min(mid[1], base(mid[0], mid[2])) - 0.03 - 0.04 * l;
    const pts = C.arc(from, mid, tip, 5);
    if (o.wood !== false)
      wood(T, pts, taper(clamp(0.008 + R * 0.022 + l * 0.008, 0.008, o.rmax ?? 0.04) * (o.wk ?? 1), 0.005), 0, sp, 5, {
        ao: 0.8,
        gnarl: 0.6,
      });
    ribs.push(pts);
  }
  if (!ribs.length) ribs.push([root, mix3(root, c, 0.5), c]);
  const fl = clamp(R * 0.55, 0.28, 0.6) * (o.len ?? 1),
    area = Math.PI * rx * rz;
  const nf = clamp(Math.round(Math.max((area / (fl * fl * 0.42)) * 1.5, budget / 150)), 6, 400),
    per = clamp(budget / nf, 18, 220);
  const holes = [];
  for (let i = 0; i < Math.round(gap * 8 * Math.min(1.5, R)); i++)
    holes.push([r() * TAU, 0.3 + 0.5 * r(), 0.12 + 0.12 * r()]);
  const nearest = (q) => {
    let b = ribs[0][0],
      bd = 1e9;
    for (const rb of ribs)
      for (let i = 1; i < rb.length; i++) {
        const p = rb[i],
          d = (p[0] - q[0]) ** 2 + (p[2] - q[2]) ** 2;
        if (d < bd) {
          bd = d;
          b = p;
        }
      }
    return b;
  };
  const sh0 = o.shade ?? 1,
    tl = sp.tilt ?? 0.35;
  for (let i = 0, tries = 0; T.K.count - c0 < budget && tries < nf * 2.2; i++, tries++) {
    const j = i % nf,
      q = Math.sqrt((j + 0.5) / nf) * 0.98,
      a = j * GOLD + a0 + (i >= nf ? 1.3 : 0) + (r() - 0.5) * 0.4;
    const layer = (i * 0.618 + r() * 0.3) % 1,
      rim = q > 0.72;
    let skip = false;
    for (const h of holes) {
      const dx = Math.cos(a) * q - Math.cos(h[0]) * h[1],
        dz = Math.sin(a) * q - Math.sin(h[0]) * h[1];
      if (dx * dx + dz * dz < h[2] * h[2]) {
        skip = true;
        break;
      }
    }
    if (skip) continue;
    const hh = rim ? mix(0.15, 0.85, layer) : mix(0.1, 1, Math.sqrt(layer));
    const tgt = P(a, Math.min(1.02, q + 0.12), 0);
    tgt[1] += mix(bot(q), top(q) * bump(tgt[0], tgt[2]), hh);
    if (f(tgt[0], tgt[1], tgt[2]) < 0) continue;
    let ox = tgt[0] - c[0] + (tgt[0] - root[0]) * 0.5,
      oz = tgt[2] - c[2] + (tgt[2] - root[2]) * 0.5;
    const ol = Math.hypot(ox, oz) || 1;
    ox /= ol;
    oz /= ol;
    const sw = (r() - 0.5) * 1.0,
      dx = ox * Math.cos(sw) - oz * Math.sin(sw),
      dz = ox * Math.sin(sw) + oz * Math.cos(sw);
    const L1 = fl * (0.8 + 0.4 * r());
    let st = [tgt[0] - dx * L1, 0, tgt[2] - dz * L1];
    const q0 = Math.min(1, rad(st[0], st[2]));
    st[1] = base(st[0], st[2]) + mix(bot(q0), top(q0), hh * 0.55) - 0.02;
    const nb = nearest(st);
    if (f(st[0], st[1], st[2]) < 0) st = [nb[0], clamp(nb[1], tgt[1] - 0.3, tgt[1] + 0.1), nb[2]];
    const d = norm(sub(tgt, st)),
      len = dist(st, tgt);
    if (len < 0.08) continue;
    if (dist(nb, st) > 0.12 && (i % 3 === 0 || (rim && hh < 0.5))) {
      spray(T, nb, st, 0.1, 0.1, -1);
      C.twig(T, nb, st, 0.005, 0.003, sp.wood);
    }
    const out = (rim ? 1.6 : 0.6) * tl * q + 0.1;
    const up = jit(r, norm([ox * out - tilt[0], 1, oz * out - tilt[1]]), 0.25);
    const nz = noise(tgt[0] * 2 + seed, tgt[2] * 2, 7) - 0.5;
    fan(T, st, d, len, S, {
      tip: tgt,
      up,
      n: per,
      k: k * (rim ? 0.95 : 1.05),
      clip,
      kids: clamp(per / 14, 0.6, 1.4),
      tone: tone + 0.16 * (hh - 0.5) + 0.1 * (q - 0.5) + nz * 0.15,
      shade: sh0 * mix(0.78, 1, clamp(hh * 0.7 + q * 0.4)),
      fall: rim ? 0.35 : 0.12,
      rise: 0.1,
    });
  }
  T.mark(c0);
  return T.K.count - c0;
}

export function tress(T, p, out, L, n, sp, o = {}) {
  const r = T.rng,
    f = o.free || T.free,
    w = o.w ?? 0.18,
    tone = o.tone ?? 0.42,
    ph = r() * 6.28;
  const oh = Math.hypot(out[0], out[2]) > 0.1 ? norm([out[0], 0, out[2]]) : [1, 0, 0],
    sx = -oh[2],
    sz = oh[0];
  const sway = (r() - 0.5) * 0.3,
    c0 = T.K.count;
  for (let i = 0; i < n; i++) {
    const v = i === 0 ? 0 : ((i & 1 ? 1 : -1) * Math.ceil(i / 2)) / Math.ceil(n / 2),
      len = L * (i === 0 ? 1 : clamp(0.85 - 0.5 * Math.abs(v) + (r() - 0.5) * 0.25, 0.25, 0.95));
    const q = o.at
      ? o.at(v)
      : [p[0] + sx * v * w + oh[0] * (r() - 0.3) * w * 0.5, p[1], p[2] + sz * v * w + oh[2] * (r() - 0.3) * w * 0.5];
    const m = clamp(Math.round(len / 0.22), 4, 16),
      reach = (o.reach ?? 0.15) * (o.splay ? r() * 2 - 0.6 : 0.6 + 0.8 * r()),
      pts = [q],
      ph2 = ph + r() * 2.5,
      spl = (o.splay ?? 0.06) * (0.6 + 0.8 * r());
    for (let j = 1; j <= m; j++) {
      const t = j / m,
        s = t * len,
        e = 1 - Math.exp(-s * 5),
        wv = Math.sin(ph2 + s * 3.2) * 0.045 * Math.min(1, s * 2) + sway * t * t * 0.5 + v * spl * e;
      const nx = [
        q[0] + oh[0] * reach * e + sx * wv,
        q[1] - s + 0.04 * e * (1 - t),
        q[2] + oh[2] * reach * e + sz * wv,
      ];
      if (f(nx[0], nx[1], nx[2]) < 0) break;
      pts.push(nx);
    }
    if (pts.length < 3) continue;
    const S = i && o.sp2 && r() < 0.25 ? o.sp2 : sp,
      up = norm([oh[0], 0.5, oh[2]]),
      M = pts.length - 1,
      kk = (o.k ?? 1) * (i ? 0.92 : 1.05);
    let id = -1;
    for (let j = 0; j < M; j += 3) {
      const seg = pts.slice(j, Math.min(M, j + 3) + 1),
        u = j / M;
      const sid = spray(T, seg[0], seg[seg.length - 1], id < 0 ? 0.4 : 0.3, S.flutter ?? 0.35, id);
      if (id < 0) id = sid;
      stem(T, seg, (S.r ?? 0.003) * mix(1.5, 0.7, u), (S.r ?? 0.003) * mix(1.3, 0.5, u), S.wood);
      const tuftK = 0.7 + 0.6 * noise(u * 6 + i * 3.1, ph);
      leavesOn(T, seg, S, {
        up,
        tone: tone + u * 0.14,
        k: kk * mix(1.2, 0.7, u),
        dens: mix(1.7, 0.8, u) * tuftK * (o.dens ?? 1),
        t0: 0.03,
        minN: 4,
        shade: mix(0.85, 1, u) * (o.shade ?? 1),
      });
      if (u < 0.6 && r() < (o.side ?? 0.3)) {
        const a = r() * TAU,
          l = 0.12 + 0.18 * r() * (1 - u),
          e2 = [seg[0][0] + Math.cos(a) * l, seg[0][1] - l * 1.2, seg[0][2] + Math.sin(a) * l];
        if (f(e2[0], e2[1], e2[2]) > 0 && C.inSpray(T) < 100)
          leavesOn(T, [seg[0], mix3(seg[0], e2, 0.5), e2], S, {
            up,
            tone,
            k: kk * 0.9,
            dens: 1,
            t0: 0.1,
            minN: 4,
            shade: 0.9,
          });
      }
    }
  }
  return T.K.count - c0;
}

export { bough, strand };
