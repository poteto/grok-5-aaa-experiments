import { computeNormals } from './field.js';
import { HEAD_MARKS as M, HEAD_PITCH } from './head_marks.js';
import { add, sub, scale, cross, dot, norm, madd, clamp, lerp, keyed } from '../../engine/math.js';

export const FACE_MAT = { eye: 1, nose: 2, lip: 3, lid: 4, ear: 5, skin: 6, whisker: 7 };

export const toModelDir = (d, sg = 1) => {
  const c = Math.cos(HEAD_PITCH),
    s = Math.sin(HEAD_PITCH);
  return [d[0] * c - d[1] * s, d[0] * s + d[1] * c, d[2] * sg];
};
export const toHeadDir = (d, sg = 1) => {
  const c = Math.cos(HEAD_PITCH),
    s = Math.sin(HEAD_PITCH);
  return [d[0] * c + d[1] * s, -d[0] * s + d[1] * c, d[2] * sg];
};

export const EYE = (() => {
  const A = norm([0.5, 0.3, 0.81]);
  let X = norm(cross(A, [0, 1, 0]));
  let Y = cross(X, A);
  const tilt = 0.38,
    ct = Math.cos(tilt),
    st = Math.sin(tilt);
  [X, Y] = [add(scale(X, ct), scale(Y, st)), add(scale(Y, ct), scale(X, -st))];
  const G = norm(add(add(scale(norm(M.gaze), 0.5), scale(A, 0.5)), scale(Y, 0.1)));
  const GX = norm(cross(G, [0, 1, 0])),
    GY = cross(GX, G);
  const rs = 0.98,
    rc = 0.88,
    apex = 1.04,
    cz = apex - rc;
  const lz = (rs * rs - rc * rc + cz * cz) / (2 * cz),
    lr = Math.sqrt(rs * rs - lz * lz);
  return {
    C: M.eye,
    R: M.eyeRadius,
    A,
    X,
    Y,
    G,
    GX,
    GY,
    half: 0.0102,
    up: 0.0056,
    down: 0.0045,
    close: -0.0024,
    rs,
    rc,
    cz,
    apex,
    lz,
    lr,
    topK: 0.9,
    botK: 0.92,
  };
})();

export function eyeSurface(c) {
  const { rs, rc, cz } = EYE,
    s2 = cz * cz * (1 - c * c),
    disc = rc * rc - s2;
  const t = disc > 0 ? cz * c + Math.sqrt(disc) : 0;
  const d = Math.abs(t - rs),
    k = 0.02,
    h = Math.max(k - d, 0) / k;
  return Math.max(t, rs) + h * h * k * 0.25;
}

export function lidTop(x) {
  const t = clamp(x / EYE.half, -1, 1),
    k = t + 0.18 * (1 - t * t);
  return EYE.up * Math.pow(Math.max(0, 1 - k * k), EYE.topK);
}
export function lidBot(x) {
  const t = clamp(x / EYE.half, -1, 1),
    k = t - 0.15 * (1 - t * t);
  return -EYE.down * Math.pow(Math.max(0, 1 - k * k), EYE.botK);
}
export function lidShut(x) {
  const t = clamp(x / EYE.half, -1, 1);
  return EYE.close * Math.max(0, 1 - t * t);
}
export const eyeToHead = (x, y, z) => madd(madd(madd(EYE.C, EYE.X, x), EYE.Y, y), EYE.A, z);
export const headToEye = (p) => {
  const d = sub(p, EYE.C);
  return [dot(d, EYE.X), dot(d, EYE.Y), dot(d, EYE.A)];
};

export function eyeEdge(x, y) {
  const cx = clamp(x, -EYE.half, EYE.half);
  const t = lidTop(cx),
    b = lidBot(cx);
  if (Math.abs(x) > EYE.half) return Math.hypot(x - cx, y);
  const slope = 1 / Math.sqrt(1 + 1.2 * (cx / EYE.half) ** 4 * 4);
  if (y > t) return (y - t) * slope;
  if (y < b) return (b - y) * slope;
  return -Math.min(t - y, y - b) * slope;
}

export const NOSE = { C: [M.nose[0] - 0.0072, M.nose[1] + 0.0004, 0], r: [0.0075, 0.0073, 0.011] };

export function patch(skel, sg, nu, nv, fn, { wrap = false, hint, normals } = {}) {
  const cols = wrap ? nv : nv + 1,
    V = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j < cols; j++) V.push(fn(i, j));
  let idx = [];
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const a = i * cols + j,
        b = (i + 1) * cols + j,
        c = (i + 1) * cols + ((j + 1) % cols),
        d = i * cols + ((j + 1) % cols);
      idx.push(a, b, c, a, c, d);
    }
  if (hint) {
    let vote = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const A = V[idx[t]],
        B = V[idx[t + 1]],
        C = V[idx[t + 2]];
      vote += dot(cross(sub(B.p, A.p), sub(C.p, A.p)), hint(A.p, A));
    }
    if (vote < 0) for (let t = 0; t < idx.length; t += 3) [idx[t + 1], idx[t + 2]] = [idx[t + 2], idx[t + 1]];
  }
  if (sg < 0) for (let t = 0; t < idx.length; t += 3) [idx[t + 1], idx[t + 2]] = [idx[t + 2], idx[t + 1]];
  const P = new Float32Array(V.length * 3);
  V.forEach((q, k) => P.set(skel.headPoint(q.p[0], q.p[1], q.p[2] * sg), k * 3));
  const I = Uint32Array.from(idx);
  let N;
  if (normals) {
    N = new Float32Array(V.length * 3);
    V.forEach((q, k) => N.set(toModelDir(norm(normals(q)), sg), k * 3));
  } else N = computeNormals(P, I);
  return { pos: P, nrm: N, idx: I, count: V.length, V };
}

export function castIn(f, from, dir, maxT = 0.08, step = 0.001) {
  let t0 = 0;
  for (let t = step; t <= maxT; t += step) {
    const p = madd(from, dir, t);
    if (f(p[0], p[1], p[2]) < 0) {
      let a = t0,
        b = t;
      for (let k = 0; k < 14; k++) {
        const m = (a + b) / 2,
          q = madd(from, dir, m);
        if (f(q[0], q[1], q[2]) < 0) b = m;
        else a = m;
      }
      return madd(from, dir, (a + b) / 2);
    }
    t0 = t;
  }
  return null;
}
export function grad(f, p, e = 0.0006) {
  const [x, y, z] = p;
  return norm([f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)]);
}

export function profile(keys, n = 256) {
  const u0 = keys[0][0],
    u1 = keys[keys.length - 1][0],
    m = keys[0][1].length,
    T = new Float64Array((n + 1) * m);
  for (let i = 0; i <= n; i++) T.set(keyed(keys, lerp(u0, u1, i / n)), i * m);
  const k = n / (u1 - u0);
  const at = (u, out) => {
    const x = clamp((u - u0) * k, 0, n - 1e-6),
      i = x | 0,
      f = x - i,
      o = i * m;
    for (let c = 0; c < m; c++) out[c] = T[o + c] + (T[o + m + c] - T[o + c]) * f;
    return out;
  };
  at.u0 = u0;
  at.u1 = u1;
  return at;
}
