import { TAU, sub, dist, clamp, frames } from './geo.js';
import { closeViews, VIEWS } from '../l2/lod-views.js';
import { reserve } from './l2-cloth.js';
const PER = {
    bags: [0.04, 6],
    rail: [0.4, 1.9],
    rack: [0.3, 2.5],
    panel: [0.7, 2],
    'suit-a': [0.3, 3],
    'suit-b': [0.12, 4],
  },
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function top(p, rad) {
  let best = null,
    bs = 0;
  for (const v of closeViews(p, rad, { owner: 'cloth', behind: 6.5 })) {
    if (!PER[v.name]) continue;
    const d = sub(p, v.eye),
      off = Math.max(Math.abs(dot(d, v.right)) / (v.depth * v.tx), Math.abs(dot(d, v.up)) / (v.depth * v.ty)),
      sc = v.budget / (1 + 4 * Math.max(0, off - 0.6) ** 2 * 4);
    sc > bs && ((bs = sc), (best = v));
  }
  if (best) {
    const [k, e] = PER[best.name];
    let err = best.error,
      cap = best.budget * k;
    const at = (v) => ((Math.max(Math.hypot(...sub(p, v.eye)) - rad * 0.7, 0.1) * v.ty) / 540) * 0.75,
      own = at(best);
    for (const v of VIEWS) {
      if (v.name === best.name || !v.share.cloth || v.share.cloth >= best.budget) continue;
      const d = sub(p, v.eye),
        z = Math.max(dot(d, v.fwd), 0),
        off = Math.max(Math.abs(dot(d, v.right)) - z * v.tx, Math.abs(dot(d, v.up)) - z * v.ty);
      if (off > rad * 1.6 + 0.1) continue;
      const o = at(v);
      o > own * 1.12
        ? (err = Math.min(err, (own + o) / 2))
        : off > 0 && (cap = Math.min(cap, Math.max(v.share.cloth * 0.4, cap * 0.5)));
    }
    return { name: best.name, err, film: best.filmError, edge: best.px * e, cap, eye: best.eye };
  }
  return Math.hypot(p[0] - 1.35, p[1] - 6.15, p[2] - 3.7) < 0.6
    ? { name: 'door', err: 0.0016, film: 0.0038, edge: 0.003, cap: 16e4, eye: [-1.144, 4.272, -2.27] }
    : null;
}
function sampler(C, F) {
  const I = new Int32Array(F.length),
    T = new Float32Array(F.length);
  let k = 0;
  for (let i = 0; i < F.length; i++) {
    for (; k < C.length - 2 && C[k + 1] < F[i];) k++;
    ((I[i] = k), (T[i] = clamp((F[i] - C[k]) / (C[k + 1] - C[k] || 1))));
  }
  return { I, T };
}
function upsample(src, cw, ch, su, sv, stride = 1) {
  const W = su.I.length,
    H = sv.I.length,
    out = new Float32Array(W * H * stride);
  for (let j = 0, o = 0; j < H; j++) {
    const r0 = sv.I[j] * cw,
      r1 = r0 + cw,
      ty = sv.T[j];
    for (let i = 0; i < W; i++) {
      const a = su.I[i],
        tx = su.T[i];
      for (let c = 0; c < stride; c++, o++) {
        const p = src[(r0 + a) * stride + c],
          q = src[(r0 + a + 1) * stride + c],
          r = src[(r1 + a) * stride + c],
          s = src[(r1 + a + 1) * stride + c];
        out[o] = (p + (q - p) * tx) * (1 - ty) + (r + (s - r) * tx) * ty;
      }
    }
  }
  return out;
}
function twisted(h, mat, P, r, o = {}) {
  const sides = o.sides || 12,
    lay = o.lay || r * 9,
    depth = o.depth ?? 0.14,
    Q = [P[0]];
  for (let i = 1; i < P.length; i++) {
    const n = Math.max(1, Math.ceil(dist(P[i - 1], P[i]) / (lay / 6)));
    for (let k = 1; k <= n; k++) {
      const t = k / n,
        a = P[i - 1],
        b = P[i];
      Q.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }
  const F = frames(Q, o.up),
    L = F.L[Q.length - 1],
    circ = TAU * r,
    W = sides + 1;
  (h.use(mat, L, circ, o.seed ?? 0.5), reserve(h, Q.length * W, Q.length * sides * 6));
  const base = h.nv,
    strands = o.strands || 3;
  for (let i = 0; i < Q.length; i++) {
    const p = Q[i],
      t = F.t[i],
      n = F.n[i],
      b = F.b[i],
      ph = (F.L[i] / lay) * TAU;
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * TAU,
        ca = Math.cos(a),
        sa = Math.sin(a),
        w = strands * (a - ph),
        lobe = Math.sqrt(Math.abs(Math.cos(w / 2))),
        rr = r * (1 - depth + depth * lobe * 1.3),
        sl = -Math.sin(w) * depth * 1.6,
        nx = n[0] * ca + b[0] * sa,
        ny = n[1] * ca + b[1] * sa,
        nz = n[2] * ca + b[2] * sa,
        mx = -n[0] * sa + b[0] * ca,
        my = -n[1] * sa + b[1] * ca,
        mz = -n[2] * sa + b[2] * ca;
      ((h.ao = 1 - depth * (1 - lobe)),
        h.v(
          p[0] + nx * rr,
          p[1] + ny * rr,
          p[2] + nz * rr,
          nx - mx * sl + t[0] * sl * 0.5,
          ny - my * sl + t[1] * sl * 0.5,
          nz - mz * sl + t[2] * sl * 0.5,
          F.L[i],
          (circ * k) / sides,
          t[0],
          t[1],
          t[2],
        ));
    }
  }
  h.ao = 1;
  for (let i = 0; i < Q.length - 1; i++)
    for (let k = 0; k < sides; k++) {
      const a = base + i * W + k;
      h.quad(a, a + 1, a + W + 1, a + W);
    }
}
export { sampler, top, twisted, upsample };
