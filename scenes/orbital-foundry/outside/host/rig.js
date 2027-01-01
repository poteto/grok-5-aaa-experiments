//
// Import from '../host/rig.js' in outside/<part>/index.js, or use ctx.rig.
import { m4mul, m4inv } from '../../lib/api.js';
import { material } from '../../stage/materials.js';
import { F, pack, PAINT, CLOTH, FOIL, BARE, TUBE, WEB } from '../../adopted/fresh/geo-surf.js';
import { extract } from '../../lib/soft.js';
import { markSkin } from '../../lib/chars_adapt.js';

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const perp = (d, h) => {
  let p = madd(h, d, -dot(h, d));
  if (len(p) < 1e-5) {
    const o = Math.abs(d[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    p = madd(o, d, -dot(o, d));
  }
  return norm(p);
};
export const v3 = { add, sub, mul, madd, dot, cross, len, norm, mix, perp };
export { m4mul, m4inv };

/*                               */
export const frame = (o, x, y, z) =>
  new Float32Array([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, o[0], o[1], o[2], 1]);
/*                                                                                                     */
export const body = (o, up, fwd) => {
  const y = norm(up),
    z = perp(y, fwd);
  return frame(o, cross(y, z), y, z);
};
export const at = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
];
export const dirOf = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2],
];
export const origin = (m) => [m[12], m[13], m[14]];
export const axis = (m, k) => [m[k * 4], m[k * 4 + 1], m[k * 4 + 2]];
export const shift = (m, p) => {
  const o = Float32Array.from(m);
  const q = at(m, p);
  o[12] = q[0];
  o[13] = q[1];
  o[14] = q[2];
  return o;
};
/*                                          */
export const turn = (v, k, a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c)));
};

/*                                                                                                      */
export function ik2(root, target, l1, l2, pole) {
  let d = sub(target, root),
    L = len(d) || 1e-6;
  const n = mul(d, 1 / L);
  L = Math.min(Math.max(L, Math.abs(l1 - l2) + 1e-3), (l1 + l2) * 0.999);
  const a = (l1 * l1 - l2 * l2 + L * L) / (2 * L),
    h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  return { mid: madd(madd(root, n, a), perp(n, pole), h), end: madd(root, n, L) };
}

/*                                                                                                     */
export function bone(a0, b0, a1, b1, side0 = [0, 0, 1], side1 = side0) {
  const F0 = body(a0, sub(b0, a0), side0),
    F1 = body(a1, sub(b1, a1), side1);
  return m4mul(F1, m4inv(F0));
}

/* 
                                                               
                                                                                                                              
                                                                                                                                                                    
                                                                                                
                                                                                                            
 */
export function skin({ weights, bones, shape, parts, model, gpu, skinning, shadow, names }) {
  const cache = new WeakMap();
  const bind = (info) => {
    let B = cache.get(info);
    if (B) return B;
    const src = model ? extract(model, parts ? { parts } : { group: 'root' })?.src : null;
    const R = info.rest,
      n = R.length / 3,
      I = new Uint16Array(n * 4),
      W = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const w = weights([R[i * 3], R[i * 3 + 1], R[i * 3 + 2]], src ? src[i] : i)
        .filter((q) => q[1] > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4);
      const s = w.reduce((a, q) => a + q[1], 0) || 1;
      if (!w.length) w.push([0, 1]);
      w.forEach(([b, x], k) => {
        I[i * 4 + k] = b;
        W[i * 4 + k] = x / s;
      });
    }
    B = { I, W, n, Ns: [0, 1, 2].map(() => new Float32Array(n * 3)), k: 0, src: new Float32Array(n * 3) };
    cache.set(info, B);
    return B;
  };
  const fn = (t, out, rest, info) => {
    const B = bind(info),
      M = bones(t),
      { I, W } = B,
      N = B.Ns[(B.k = (B.k + 1) % 3)],
      RN = info.normals;
    let R = rest;
    if (shape) {
      B.src.set(rest);
      shape(t, B.src, rest, info);
      R = B.src;
    }
    for (let i = 0; i < B.n; i++) {
      const o = i * 3,
        x = R[o],
        y = R[o + 1],
        z = R[o + 2],
        a = RN[o],
        b = RN[o + 1],
        c = RN[o + 2];
      let X = 0,
        Y = 0,
        Z = 0,
        A = 0,
        C = 0,
        D = 0;
      for (let k = i * 4; k < i * 4 + 4; k++) {
        const w = W[k];
        if (w === 0) break;
        const m = M[I[k]];
        X += w * (m[0] * x + m[4] * y + m[8] * z + m[12]);
        Y += w * (m[1] * x + m[5] * y + m[9] * z + m[13]);
        Z += w * (m[2] * x + m[6] * y + m[10] * z + m[14]);
        A += w * (m[0] * a + m[4] * b + m[8] * c);
        C += w * (m[1] * a + m[5] * b + m[9] * c);
        D += w * (m[2] * a + m[6] * b + m[10] * c);
      }
      out[o] = X;
      out[o + 1] = Y;
      out[o + 2] = Z;
      const l = 1 / (Math.hypot(A, C, D) || 1);
      N[o] = A * l;
      N[o + 1] = C * l;
      N[o + 2] = D * l;
    }
    return { normals: N };
  };
  return parts ? { fn, parts } : markSkin(fn, { weights, bones, model, gpu, skinning, shadow, names });
}

/*                                                                                                                           */
export function chainWeights(J, blend = 0.06, first = 0) {
  return (p) => {
    let best = 0,
      bd = 1e9,
      bu = 0;
    for (let k = 0; k < J.length - 1; k++) {
      const d = sub(J[k + 1], J[k]),
        L2 = dot(d, d),
        u = Math.min(1, Math.max(0, dot(sub(p, J[k]), d) / L2)),
        e = len(sub(p, madd(J[k], d, u)));
      if (e < bd) {
        bd = e;
        best = k;
        bu = u;
      }
    }
    const L = len(sub(J[best + 1], J[best])),
      s = bu * L;
    if (best > 0 && s < blend) {
      const w = 0.5 + (0.5 * s) / blend;
      return [
        [first + best, w],
        [first + best - 1, 1 - w],
      ];
    }
    if (best < J.length - 2 && L - s < blend) {
      const w = 0.5 + (0.5 * (L - s)) / blend;
      return [
        [first + best, w],
        [first + best + 1, 1 - w],
      ];
    }
    return [[first + best, 1]];
  };
}

/* 
                                                                                                                  
                                                                            
 */
export function tether(S, id, path, o = {}) {
  const { count = 32, radius = 0.008, material: mt = 'blanket', kind = 'tube', ...rest } = o;
  const { fxSurface, ...m } = material(mt);
  S.take({
    deformers: [
      {
        id,
        kind,
        count,
        radius,
        castShadow: true,
        ...m,
        ...rest,
        update: (f, pts) => {
          const P = path(f.t);
          if (!P) return false;
          if (P.length === count * 3 && typeof P[0] === 'number') {
            pts.set(P);
            return true;
          }
          for (let i = 0; i < count; i++) {
            const u = (i / (count - 1)) * (P.length - 1),
              k = Math.min(P.length - 2, Math.floor(u)),
              w = u - k,
              a = P[k],
              b = P[k + 1];
            pts[i * 3] = a[0] + (b[0] - a[0]) * w;
            pts[i * 3 + 1] = a[1] + (b[1] - a[1]) * w;
            pts[i * 3 + 2] = a[2] + (b[2] - a[2]) * w;
          }
          return true;
        },
      },
    ],
  });
  return id;
}

/*                                                                                                              */
export function memo(fn, n = 4) {
  const K = [],
    V = [];
  return (t) => {
    const i = K.indexOf(t);
    if (i >= 0) return V[i];
    const v = fn(t);
    K.unshift(t);
    V.unshift(v);
    if (K.length > n) {
      K.pop();
      V.pop();
    }
    return v;
  };
}

/*                                                                            */
export function limb(prof, n = 16, sx = 1, sz = 1) {
  const P = [],
    N = [],
    I = [];
  prof.forEach(([r, y], j) => {
    const a = prof[Math.max(0, j - 1)],
      b = prof[Math.min(prof.length - 1, j + 1)],
      dr = b[0] - a[0],
      dy = b[1] - a[1],
      l = Math.hypot(dr, dy) || 1;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2,
        c = Math.cos(t),
        s = Math.sin(t);
      P.push(r * c * sx, y, -r * s * sz);
      N.push(...norm([(c * dy) / l / sx, -dr / l, (-s * dy) / l / sz]));
    }
  });
  for (let j = 0; j < prof.length - 1; j++)
    for (let i = 0; i < n; i++) {
      const a = j * n + i,
        b = j * n + ((i + 1) % n),
        c = a + n,
        d = b + n;
      I.push(a, b, d, a, d, c);
    }
  return { P, N, I };
}

const KINDS = { paint: PAINT, cloth: CLOTH, foil: FOIL, metal: BARE, tube: TUBE, web: WEB };
/* 
                                                                                              
                                                                                               
                                                                                                                      
 */
export function surface(color, rough = 0.6, metal = 0, o = {}) {
  const { kind, scale = 0.1, vary = 0.03, wear = 0, pitch = 0, ...rest } = o;
  const k = KINDS[kind] ?? (metal > 0.5 ? BARE : PAINT);
  return {
    base: metal > 0.5 ? 'aluminium' : 'paintGrey',
    color: color.map((v) => Math.max(0.01, v)),
    ...pack(F(k, color, rough, metal, { s: scale, v: vary, w: wear, p: pitch })),
    ...rest,
  };
}
