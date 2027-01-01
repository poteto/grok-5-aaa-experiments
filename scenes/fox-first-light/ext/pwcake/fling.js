import { cl, mix, nrm, dot, cross, sub, add, mul, mad, dist, xp, xd, rng } from './math.js';
import { STROKES } from './layout.js';

export const FLING = {
  count: 1.8,
  reach: 0.36,
  open: 1.0,
  spread: 0.22,
  veil: 1.0,
  flakes: 0.6,
  fines: 1.0,
  body: 0.8,
  back: 0.0,
  behind: 0.2,
  life: 0.36,
  drag: 4.0,
  clumps: 0,
  shed: 1.0,
  loose: 0.45,
  rise: 0.45,
  seed: 1,
};

export const SPRAYS = [
  [0, 0.3, 1.3, -70, -105, 0.75, 0.4, 0.0],
  [1, 0.2, 1.6, -60, -118, 1.1, 1.6, 0.7],
  [2, 0.8, 2.2, 70, 110, 0.95, 1.15, 0.3],
  [3, 0.3, 2.0, -62, -122, 1.12, 1.65, 0.7],
  [3, 1.6, 2.6, -85, -120, 0.9, 0.45, 0.0],
  [4, 1.2, 2.8, 70, 112, 0.9, 0.8, 0.0],
  [5, 0.8, 2.2, -72, -112, 0.85, 0.55, 0.0],
];

export const SCATTER = [0, 0.6, 0.9, 0.9, 0.4, 0.2];

export const flyP = (p, v, k, t) => {
  const e = (1 - Math.exp(-k * t)) / k,
    tv = -9.81 / k;
  return [p[0] + v[0] * e, p[1] + tv * t + (v[1] - tv) * e, p[2] + v[2] * e];
};
export const flyV = (v, k, t) => {
  const e = Math.exp(-k * t),
    tv = -9.81 / k;
  return [v[0] * e, tv + (v[1] - tv) * e, v[2] * e];
};

export function measure(mats, b) {
  const W = [],
    h = 1 / 240;
  const prev = Float32Array.from(mats(12.2));
  for (let t = 12.2; t < 13.4; t += h) {
    const m = mats(t + h),
      u0 = xd(prev, b, [0, 1, 0]),
      u1 = xd(m, b, [0, 1, 0]),
      f = nrm(xd(m, b, [1, 0, 0]));
    W.push([t, dot(cross(nrm(u0), nrm(u1)), f) / h]);
    prev.set(m);
  }
  return W;
}
function snap(W, t, sg) {
  let best = null;
  for (const [tt, w] of W) if (Math.abs(tt - t) < 0.045 && (!best || Math.abs(w) > Math.abs(best[1]))) best = [tt, w];
  return best && Math.abs(best[1]) > 5
    ? { t: best[0], sg: Math.sign(best[1]), pk: Math.abs(best[1]) }
    : { t, sg, pk: 20 };
}

export function buildFling({ mats, L, floor, cam = null, seed = 1, opt = {} }) {
  const K = { ...FLING, ...opt },
    R = rng((seed + K.seed) * 977 + 5),
    emits = [];
  const S = L.stations,
    sc = L.scale,
    D2R = Math.PI / 180;
  const cache = new Map();
  const M = (t) => {
    const k = Math.round(t * 480);
    let m = cache.get(k);
    if (!m) cache.set(k, (m = Float32Array.from(mats(k / 480))));
    return m;
  };
  const m0 = M(12.3),
    m1 = M(13.3);
  const axis = nrm(add(xd(m0, S[2].b, [1, 0, 0]), xd(m1, S[2].b, [1, 0, 0])));
  const F = nrm([axis[0], 0, axis[2]]),
    UP = [0, 1, 0],
    SIDE = nrm(cross(F, UP));
  const C0 = xp(M(12.7), S[2].b, S[2].c);
  let away = SIDE,
    half = 1.1;
  if (cam?.position && cam.target) {
    const fw = sub(cam.target, cam.position);
    away = nrm([fw[0], 0, fw[2]]);
    const d = dist(cam.position, C0),
      fov = cam.fovY > 3.2 ? (cam.fovY * Math.PI) / 180 : cam.fovY;
    half = cl((d * Math.tan(fov / 2) * 16) / 9, 0.7, 1.6);
  }
  let T = nrm(cross(away, UP));
  if (dot(T, F) > 0) T = mul(T, -1);
  const AX = nrm(cross(UP, T));
  const W = S.map((s, i) => measure(M, i === 5 ? S[4].b : s.b));
  const radial = (a) => add(mul(UP, Math.cos(a)), mul(T, Math.sin(a)));
  const along = (x, t) => {
    x = cl(x, 0, S.length - 1.001);
    const i0 = Math.floor(x),
      f = x - i0,
      P = S[i0],
      Q = S[i0 + 1],
      m = M(t);
    const c0 = xp(m, P.b, P.c),
      c1 = xp(m, Q.b, Q.c);
    return { c: mad(c0, sub(c1, c0), f), r: mix(P.r, Q.r, f), lag: mix(P.lag, Q.lag, f) };
  };
  const strokeAt = (ki, si) => {
    const K0 = STROKES[ki],
      st = snap(W[si], K0.t + S[si].lag, K0.sg);
    return K0.t + (st.t - (K0.t + S[si].lag)) * 0.7 - 0.03;
  };
  const V = (far) => (far * sc * K.drag) / (1 - Math.exp(-K.drag * 0.3));
  const go = (d, far) => {
    const v = mul(d, V(far));
    v[1] += K.rise * Math.sqrt(sc);
    return v;
  };
  const emit = (t, p, v, o) => {
    const g = floor(p[0], p[2], t);
    if (p[1] < g + 0.05) p = [p[0], g + 0.05, p[2]];
    const e = flyP(p, v, K.drag, 0.4);
    emits.push({
      t,
      p,
      v,
      turn: 0,
      spread: K.spread,
      life: K.life,
      drag: K.drag,
      grains: 1,
      crumbs: 0.5 * K.flakes,
      wisps: 0,
      fines: 0.8 * K.fines,
      span: 0.05,
      tail: 0.5,
      size: 1,
      deep: 0.012,
      ...o,
      floor: Math.min(floor(e[0], e[2], t + 0.4), p[1] - 0.05) - 0.01,
    });
  };
  for (const [ki, s0, s1, h0, h1, rk, wt, veil] of K.sprays || SPRAYS) {
    if (!STROKES[ki]) continue;
    const t0 = strokeAt(ki, Math.min(4, Math.round((s0 + s1) / 2)));
    const sweep = (h1 - h0) * D2R * K.open,
      hm = ((h0 + h1) / 2) * D2R,
      dur = 0.09;
    const nk = wt > 1.2 ? 4 : wt > 0.7 ? 3 : 2;
    const knots = Array.from({ length: nk }, (_, i) => ({
      u: (i + R.range(0.25, 0.75)) / nk,
      x: mix(s0, s1, R()),
      s: i % 2 ? R.range(0.65, 0.9) : R.range(1.0, 1.2),
      w: i % 2 ? R.range(0.35, 0.7) : R.range(0.9, 1.3),
    }));
    const n = Math.max(2, Math.round(13 * wt * K.count));
    for (let j = 0; j < n; j++) {
      const J = knots[j % nk],
        loose = R() < K.loose;
      const u = loose ? R() : cl(J.u + R.gauss() * 0.06),
        x = loose ? mix(s0, s1, R()) : J.x + R.gauss() * 0.1;
      const t = t0 + along(x, t0).lag + (u - 0.5) * dur,
        q = along(x, t);
      const h = hm + sweep * (u - 0.5) + R.gauss() * 0.1;
      const toHead = cl(-Math.sin(h) * 2);
      const out = nrm(mad(radial(h * 0.8), away, 0.2 + 0.35 * toHead + R.gauss() * 0.25));
      const p = add(mad(q.c, out, q.r * 1.35), R.v(0.008 * sc));
      const d = nrm(
        add(mad(mad(radial(h), away, K.behind * (2 - toHead) + R.gauss() * 0.12), F, -0.05 - K.back), R.v(0.08)),
      );
      const far = K.reach * rk * (loose ? R.range(0.6, 1.2) : J.s) * (1.08 - 0.2 * u),
        w = loose ? 0.6 : J.w * 0.85;
      emit(t, p, go(d, far), {
        turn: sweep * 0.4,
        spread: K.spread * (loose ? 1.6 : 1),
        crumbs: 0.7 * K.flakes * w,
        fines: 0.8 * K.fines * w,
        wisps: loose ? 0 : 0.6 * veil * K.veil * w,
        size: 0.8 + 0.2 * wt,
      });
    }
    const nc = Math.round(2.2 * wt * K.shed * Math.min(1.5, K.count));
    for (let j = 0; j < nc; j++) {
      const u = R(),
        x = mix(s0, s1, R()),
        t = t0 + along(x, t0).lag + (u - 0.5) * dur,
        q = along(x, t);
      const h = hm + sweep * (u - 0.5);
      const p = mad(q.c, nrm(mad(radial(h * 0.8), away, 0.4)), q.r * 1.35);
      const d = nrm(add(mad(radial(h), away, K.behind + R.gauss() * 0.12), R.v(0.1)));
      const v = go(d, K.reach * rk * R.range(0.9, 1.2)),
        tb = R.range(0.06, 0.13);
      emit(t, p, v, { spread: 0.03, life: tb * 1.5, crumbs: 0.5, fines: 0.08, span: 0.01, tail: 0.05, deep: 0.004 });
      const kc = K.drag * 0.85,
        ex = Math.exp(-kc * tb),
        q_ = (1 - ex) / kc,
        tv = -1.6;
      const pb = [p[0] + v[0] * q_, p[1] + tv * tb + (v[1] - tv) * q_, p[2] + v[2] * q_],
        vb = [v[0] * ex, tv + (v[1] - tv) * ex, v[2] * ex];
      emit(t + tb, pb, mul(vb, 1.1), {
        spread: 0.32,
        life: K.life * 0.75,
        crumbs: 0.3 * K.flakes,
        fines: 0.7 * K.fines,
        span: 0.04,
        tail: 0.6,
        deep: 0.006,
      });
    }
  }
  if (K.body > 0)
    SCATTER.forEach((wt, ki) => {
      if (!wt) return;
      const t0 = strokeAt(ki, 3),
        sg = ki % 2 ? -1 : 1;
      const n = Math.round(6 * wt * K.body * K.count);
      for (let j = 0; j < n; j++) {
        const x = mix(1.8, 3.6, R() ** 1.3);
        const t = t0 + along(x, t0).lag + R.range(-0.05, 0.06),
          q = along(x, t);
        const h = sg * R.range(75, 110) * D2R;
        const out = nrm(mad(radial(h * 0.6), away, 0.3 + R.gauss() * 0.25));
        const p = add(mad(q.c, out, q.r * 1.3), R.v(0.01 * sc));
        const d = nrm(add(mad(mad(radial(h), away, K.behind * 1.5), F, -K.back), R.v(0.2)));
        emit(t, p, go(d, K.reach * R.range(0.5, 0.85) * (sg > 0 ? 0.8 : 1)), {
          spread: K.spread * 1.4,
          turn: 0.3 * sg,
          crumbs: 0.3 * K.flakes,
          fines: 0.45 * K.fines,
          span: 0.08,
          deep: 0.015,
        });
      }
    });
  emits.sort((a, b) => a.t - b.t);
  return { emits, clumps: [], axis: AX, centre: C0, half };
}
