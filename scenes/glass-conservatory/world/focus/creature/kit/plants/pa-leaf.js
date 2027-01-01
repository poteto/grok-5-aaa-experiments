import {
  LEAVES,
  LEAF_RECTS,
  LEAF_X,
  STRIPS,
  leafHalf,
  veinRise,
  veinPhase,
  leafRelief,
  clamp,
  mix,
  smooth,
} from './pa-atlas.js';
import { add, sub, mul, mad, dot, cross, norm, len, rot, ortho, UP } from './pa-mesh.js';

export function leafSpine(o, K = 16) {
  const pts = [o.base],
    dirs = [],
    sides = [];
  let d = norm(o.dir),
    side = norm(cross(d, o.up || UP));
  if (o.roll) side = rot(side, d, o.roll);
  const step = o.L / K;
  for (let i = 0; i <= K; i++) {
    const t = i / K;
    dirs.push(d);
    sides.push(side);
    if (i === K) break;
    pts.push(mad(pts[i], d, step));
    const nrm = cross(side, d);
    const hz_ = norm(cross(d, UP)),
      bend =
        (o.droop + 3 * (o.droop2 || 0) * t * t + (o.arch || 0) * Math.cos(t * 3.14) * 1.5) / K +
        (o.kink && Math.abs(t - o.kink[0]) < 0.5 / K ? o.kink[1] : 0);
    d = norm(rot(rot(d, Math.abs(d[1]) > 0.97 ? side : hz_, -bend), nrm, (o.curve || 0) / K));
    side = ortho(rot(side, d, (o.twist || 0) / K), d);
  }
  return { pts, dirs, sides, K };
}

export function addLeaf(M, o, R) {
  const L = LEAVES[o.tile],
    T = LEAF_RECTS[o.tile],
    sp = o.spine || leafSpine(o),
    K = sp.K,
    len_ = o.L;
  const ws = o.ws || 1,
    asym = o.asym ?? R.s(0.07),
    curlS = o.curlS || 0,
    curlSide = o.curlSide || 0,
    skewT = o.skewT || 0,
    fold = o.fold ?? R.r(0.15, 0.4),
    lam = L.aspect * R.r(0.6, 1.2),
    eps = R.r(0.004, 0.012) * (0.6 + (o.age ?? 0.5)),
    wave = (lam * Math.sqrt(eps)) / Math.PI,
    wf = 6.283 / lam,
    wp = R.r(0, 6.28),
    wp2 = wp + (R() < 0.6 ? 3.14 : 0) + R.s(0.6),
    wm = R.r(3, 7),
    bow = (o.bow ?? R.s(0.12)) * L.aspect * 0.5,
    edgeRoll = R.r(0.0, 0.35);
  const gains = Array.from({ length: 32 }, () => R.r(0.5, 1.4));
  const reliefK = (o.lod === 0 ? 1.0 : 0.4) * R.r(0.4, 1.3),
    mir = R() < 0.5 ? -1 : 1,
    foldA = o.foldA ?? R.s(0.14),
    warp = R.s(0.15),
    lumpP = R.r(0, 6.28),
    lumpA = R.r(0.003, 0.012);
  const at = (arr, t) => {
    const x = clamp(t) * K,
      i = Math.min(K - 1, x | 0),
      f = x - i,
      a = arr[i],
      b = arr[i + 1];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  };
  const bites = o.bites || null;
  const pet = o.petiole ?? len_ * 0.08;
  if (pet > 0 && o.node) {
    M.mat(2, 0.75, 0.5, 0.1);
    M.col(0.8, 0.88, 0.78);
    M.ao = 0.8;
    const r = 0.0004 + len_ * 0.0055,
      mid = mad(add(mul(o.node, 0.5), mul(o.base, 0.5)), UP, pet * 0.1);
    M.tube(
      o.lod === 2 ? [o.node, mad(o.base, sp.dirs[0], 0.002)] : [o.node, mid, mad(o.base, sp.dirs[0], 0.001)],
      o.lod === 0 ? 5 : 3,
      (f) => r * (1 - 0.4 * f),
      STRIPS.stem,
      { hook: (f) => M.bind(o.b0, o.parent, 0.4 + 0.6 * f, 0) },
    );
  }
  M.mat(0, o.rough ?? 0.52, o.trans ?? 1, o.sheen ?? 0.25);
  const tint = o.tint || [1, 1, 1],
    rough0 = M.rough,
    trans0 = M.trans;
  const v1 = R.r(0, 6.28),
    v2 = R.r(0, 6.28),
    v3 = R.r(0, 6.28),
    vf = R.r(3, 6),
    grad = R.s(0.18),
    flank = R.s(0.12),
    warmT = R.s(0.2);
  const emit = (s, t, f, k = 0) => {
    const c = at(sp.pts, t),
      d = at(sp.dirs, t),
      sd = at(sp.sides, t),
      nr = cross(sd, d);
    const sgn = s > 0 ? 1 : -1;
    const tw = skewT ? clamp(t + skewT * sgn * Math.sin(Math.PI * t)) : t;
    let hw = leafHalf(L, tw) * ws * (1 + asym * sgn) * (1 + warp * Math.sin((t - 0.4) * 4));
    if (bites)
      for (const bite of bites)
        if (Math.sign(s) === bite[0]) {
          const q = (t - bite[1]) / bite[2];
          if (q > -1 && q < 1) hw *= 1 - bite[3] * Math.sqrt(1 - q * q);
        }
    const a = Math.abs(s);
    let x = s * hw;
    const ph = t * wf + (s > 0 ? wp : wp2) + 0.8 * Math.sin(t * wm + wp),
      amp = wave * (0.85 + 0.45 * Math.sin(t * wm * 1.3 + wp2));
    let y =
      (fold + (s > 0 ? foldA : -foldA)) * Math.abs(x) -
      edgeRoll * hw * a * a +
      lumpA * a * Math.sin(t * 7 + lumpP + s * 2) +
      amp * Math.exp(-(1 - a) / 0.35) * Math.sin(ph) * smooth(0.05, 0.4, t);
    if (o.lod === 0) y += 0.3 * amp * Math.exp(-(1 - a) / 0.12) * Math.sin(ph * 2.3) * smooth(0.1, 0.4, t);
    let cav = 0;
    if (o.lod < 2) {
      const rl = leafRelief(L, s * mir, t, f, k) * reliefK * gains[(k + 1 + (s > 0 ? 16 : 0)) & 31];
      y += rl;
      cav = clamp(rl / 0.004, -1, 1);
    }
    if (curlS && a > 0) {
      const amt =
          curlS * (curlSide && curlSide !== sgn ? 0.25 : 1) * (0.55 + 0.45 * Math.sin(Math.PI * clamp(t * 1.1))),
        th = amt * a;
      if (Math.abs(th) > 1e-3) {
        const rad = hw / amt;
        x = sgn * rad * Math.sin(th);
        y += rad * (1 - Math.cos(th));
      }
    }
    y *= 1 - smooth(0.85, 1, t);
    const X = (x + bow * Math.sin(Math.PI * t)) * len_,
      Y = y * len_;
    if (o.b1 !== undefined && o.b1 !== o.b0) {
      if (t < 0.12) M.bind(o.b0, o.parent, 0.6 + (0.4 * t) / 0.12, t * 0.8);
      else M.bind(o.b1, o.b0, smooth(0.25, 0.8, t), 0.3 + 0.7 * t);
    } else M.bind(o.b0, o.parent, t < 0.15 ? 0.6 + (0.4 * t) / 0.15 : 1, 0.2 + 0.8 * t);
    const nz =
      0.6 * Math.sin(t * vf + v1 + s * 1.8) + 0.4 * Math.sin(t * vf * 1.9 + v2 - s * 3.1 + Math.sin(v3 + t * 4));
    const g = (0.88 + 0.08 * t) * (0.98 + 0.02 * cav) * (1 + 0.1 * nz + grad * (t - 0.5) + flank * s),
      wrm = warmT * (t - 0.4) + 0.06 * nz;
    M.col(tint[0] * g * (1 + wrm), tint[1] * g, tint[2] * g * (1 - wrm * 0.7));
    M.rough = clamp(rough0 + 0.04 * nz - 0.02 * cav, 0.7, 0.92);
    M.trans = trans0 * (1 - 0.15 * nz + 0.1 * a);
    M.ao = (0.72 + 0.28 * smooth(0, 0.35, t)) * (0.95 + 0.05 * cav);
    const ux = s * mir * leafHalf(L, t);
    return M.v(
      c[0] + sd[0] * X + nr[0] * Y,
      c[1] + sd[1] * X + nr[1] * Y,
      c[2] + sd[2] * X + nr[2] * Y,
      T.u0 + T.du * ((ux / LEAF_X) * 0.5 + 0.5),
      T.v0 + T.dv * (1 - t),
    );
  };
  if (o.lod === 1) {
    const rows = 10;
    for (const side of [-1, 1]) {
      const s0 = M.n;
      for (let i = 0; i <= rows; i++)
        for (const s of [0, 0.3, 0.65, 1]) {
          const t = i / rows,
            [k, f] = veinPhase(L, side * mir, clamp(t, 0.01, 0.99), s);
          emit(side * s, t, f, k);
        }
      M.grid(s0, rows + 1, 4, side < 0);
    }
  } else if (o.lod === 0) {
    const cols = o.lod === 0 ? [0, 0.1, 0.28, 0.48, 0.68, 0.85, 1] : [0, 0.35, 0.7, 1];
    const sub_ = o.lod === 0 ? [0, 0.33, 0.67] : [0, 0.5];
    for (const side of [-1, 1]) {
      const v = L.veins[side * mir > 0 ? 1 : 0],
        n = v.length,
        s0 = M.n;
      const knots = [-0.12, ...v, 0.98];
      const rows = [];
      for (let k = 0; k < knots.length - 1; k++) {
        const list = k === 0 ? [0, 0.5, 0.8] : k === knots.length - 2 ? [0, 0.15, 0.35, 0.6, 1] : sub_;
        for (const f of o.lod === 1 && list !== sub_ ? (k === 0 ? [0, 0.6] : [0, 0.4, 1]) : list) rows.push([k, f]);
      }
      for (const [k, f] of rows)
        for (const a of cols) {
          const ta = knots[k] + veinRise(L, Math.max(0, knots[k]), a),
            tb = knots[k + 1] + veinRise(L, knots[k + 1], a);
          let t;
          if (k === 0) t = Math.max(0.01, tb) * f;
          else if (k === knots.length - 2) {
            const t0 = Math.min(ta, 0.97);
            t = t0 + (1 - t0) * f;
          } else t = clamp(mix(ta, tb, f), 0.01, 0.97);
          const ph = k === 0 || k === knots.length - 2 ? veinPhase(L, side * mir, t, a)[1] : f;
          emit(side * a, t, ph, k - 1);
        }
      M.grid(s0, rows.length, cols.length, side < 0);
    }
  } else {
    const rows = 7;
    for (const side of [-1, 1]) {
      const s0 = M.n;
      for (let i = 0; i <= rows; i++) for (const s of [0, 0.55, 1]) emit(side * s, i / rows, 0.5);
      M.grid(s0, rows + 1, 3, side < 0);
    }
  }
  return sp;
}
