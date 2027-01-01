import { encode, decode } from './io.js';
import { BONES } from './canon.js';
export { encode as encodeTake, decode as decodeTake };

export const CHANNELS = [
  'com.x',
  'com.y',
  'com.z',
  'heading',
  'shake',
  'snow',
  'blinkL',
  'blinkR',
  'pupil',
  'inhale',
  'w:FL',
  'w:FR',
  'w:HL',
  'w:HR',
];
export const CH_DEFAULT = { pupil: 0.45, inhale: 0.5 };

export function qToM(q, t, out, o) {
  const x = q[0],
    y = q[1],
    z = q[2],
    w = q[3];
  out[o] = 1 - 2 * (y * y + z * z);
  out[o + 1] = 2 * (x * y + z * w);
  out[o + 2] = 2 * (x * z - y * w);
  out[o + 3] = 0;
  out[o + 4] = 2 * (x * y - z * w);
  out[o + 5] = 1 - 2 * (x * x + z * z);
  out[o + 6] = 2 * (y * z + x * w);
  out[o + 7] = 0;
  out[o + 8] = 2 * (x * z + y * w);
  out[o + 9] = 2 * (y * z - x * w);
  out[o + 10] = 1 - 2 * (x * x + y * y);
  out[o + 11] = 0;
  out[o + 12] = t[0];
  out[o + 13] = t[1];
  out[o + 14] = t[2];
  out[o + 15] = 1;
  return out;
}
export function mToQ(m, o = 0) {
  const a = m[o],
    b = m[o + 4],
    c = m[o + 8],
    d = m[o + 1],
    e = m[o + 5],
    f = m[o + 9],
    g = m[o + 2],
    h = m[o + 6],
    i = m[o + 10],
    tr = a + e + i;
  let s;
  if (tr > 0) {
    s = 0.5 / Math.sqrt(tr + 1);
    return [(h - f) * s, (c - g) * s, (d - b) * s, 0.25 / s];
  }
  if (a > e && a > i) {
    s = 2 * Math.sqrt(1 + a - e - i);
    return [0.25 * s, (b + d) / s, (c + g) / s, (h - f) / s];
  }
  if (e > i) {
    s = 2 * Math.sqrt(1 + e - a - i);
    return [(b + d) / s, 0.25 * s, (f + h) / s, (c - g) / s];
  }
  s = 2 * Math.sqrt(1 + i - a - e);
  return [(c + g) / s, (f + h) / s, 0.25 * s, (d - b) / s];
}
export const xp = (M, b, p) => {
  const o = 16 * b;
  return [0, 1, 2].map((k) => M[o + k] * p[0] + M[o + 4 + k] * p[1] + M[o + 8 + k] * p[2] + M[o + 12 + k]);
};
export const xd = (M, b, p) => {
  const o = 16 * b;
  return [0, 1, 2].map((k) => M[o + k] * p[0] + M[o + 4 + k] * p[1] + M[o + 8 + k] * p[2]);
};

export function bakeTake({ t0 = -0.5, t1 = 20.5, hz = 60, extra = [], meta = {}, smooth = true }, fn) {
  const nb = 42,
    n = Math.round((t1 - t0) * hz) + 1,
    ch = [...CHANNELS, ...extra],
    C = ch.length;
  const xf = new Float32Array(n * nb * 7),
    cv = new Float32Array(n * C);
  for (let i = 0; i < n; i++) {
    const { mats, ch: c = {} } = fn(t0 + i / hz, i);
    for (let b = 0; b < nb; b++) {
      const q = mToQ(mats, 16 * b),
        o = (i * nb + b) * 7,
        p = o - nb * 7;
      const sg = i && q[0] * xf[p] + q[1] * xf[p + 1] + q[2] * xf[p + 2] + q[3] * xf[p + 3] < 0 ? -1 : 1;
      for (let k = 0; k < 4; k++) xf[o + k] = q[k] * sg;
      for (let k = 0; k < 3; k++) xf[o + 4 + k] = mats[16 * b + 12 + k];
    }
    ch.forEach((k, j) => (cv[i * C + j] = c[k] ?? CH_DEFAULT[k] ?? 0));
  }
  return { t0, hz, n, nb, xf, ch, cv, meta, smooth };
}

export function playTake(T) {
  const { xf, cv, ch, nb, n, t0, hz } = T,
    C = ch.length,
    S = nb * 7;
  const idx = Object.fromEntries(ch.map((k, i) => [k, i]));
  const seek = (t) => {
    const f = Math.min(n - 1.0001, Math.max(0, (t - t0) * hz)),
      i = Math.floor(f);
    return [i, f - i];
  };
  const cr = (A, o, s, i, u) => {
    const b = A[o],
      c = A[o + s];
    if (T.smooth === false) return b + (c - b) * u;
    const a = i > 0 ? A[o - s] : 2 * b - c,
      d = i + 2 < n ? A[o + 2 * s] : 2 * c - b;
    return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
  };
  const q = [0, 0, 0, 1],
    p = [0, 0, 0];
  const piv = nb === BONES.length ? BONES.map((b) => b.head) : null,
    C3 = piv ? new Float64Array(n * nb * 3) : null;
  const rot = (x, y, z, w, [a, b, c], o, k) => {
    const tx = 2 * (y * c - z * b),
      ty = 2 * (z * a - x * c),
      tz = 2 * (x * b - y * a);
    o[k] = a + w * tx + y * tz - z * ty;
    o[k + 1] = b + w * ty + z * tx - x * tz;
    o[k + 2] = c + w * tz + x * ty - y * tx;
  };
  if (piv)
    for (let i = 0; i < n; i++)
      for (let b = 0; b < nb; b++) {
        const o = i * S + b * 7,
          k = (i * nb + b) * 3,
          l = Math.hypot(xf[o], xf[o + 1], xf[o + 2], xf[o + 3]) || 1;
        rot(xf[o] / l, xf[o + 1] / l, xf[o + 2] / l, xf[o + 3] / l, piv[b], C3, k);
        for (let j = 0; j < 3; j++) C3[k + j] += xf[o + 4 + j];
      }
  return {
    take: T,
    meta: T.meta,
    names: ch,
    matrices(t, out = new Float32Array(16 * nb)) {
      const [i, u] = seek(t);
      for (let b = 0; b < nb; b++) {
        const o = i * S + b * 7;
        let l = 0;
        for (let k = 0; k < 4; k++) {
          q[k] = cr(xf, o + k, S, i, u);
          l += q[k] * q[k];
        }
        l = 1 / Math.sqrt(l);
        for (let k = 0; k < 4; k++) q[k] *= l;
        if (piv && u > 0) {
          const k0 = (i * nb + b) * 3;
          rot(q[0], q[1], q[2], q[3], piv[b], p, 0);
          for (let k = 0; k < 3; k++) p[k] = cr(C3, k0 + k, nb * 3, i, u) - p[k];
        } else for (let k = 0; k < 3; k++) p[k] = cr(xf, o + 4 + k, S, i, u);
        qToM(q, p, out, 16 * b);
      }
      return out;
    },
    chan(t, k) {
      const j = idx[k];
      if (j === undefined) return CH_DEFAULT[k] ?? 0;
      const [i, u] = seek(t);
      return cr(cv, i * C + j, C, i, u);
    },
  };
}

export function pawEvents(T, bones, ground, o = {}) {
  const P = playTake(T),
    ev = [],
    I = Object.fromEntries(bones.map((b, i) => [b.name, i]));
  for (const l of ['FL', 'FR', 'HL', 'HR']) {
    let cur = null;
    const j = T.ch.indexOf('w:' + l),
      b = I[l + '_toe'],
      r = [bones[b].head[0] + 0.014, 0, bones[b].head[2]];
    for (let i = 0; i <= T.n; i++) {
      const t = T.t0 + i / T.hz,
        w = i < T.n ? T.cv[i * T.ch.length + j] : 0;
      if (w > 0.5) {
        if (!cur) {
          const M = P.matrices(Math.min(t + 0.05, T.t0 + (T.n - 1) / T.hz)),
            M0 = i + 3 < T.n && T.cv[(i + 3) * T.ch.length + j] > 0.5 ? M : P.matrices(t);
          const s = xp(M0, b, r),
            d = xd(M0, b, [1, 0, 0]),
            dl = Math.hypot(d[0], d[2]) || 1;
          ev.push(
            (cur = {
              kind: 'paw',
              leg: l,
              t0: +t.toFixed(4),
              t1: t,
              x: +s[0].toFixed(4),
              y: +(ground(s[0], s[2]) - 0.04).toFixed(4),
              z: +s[2].toFixed(4),
              radius: l[0] === 'F' ? 0.03 : 0.028,
              depth: o.depth ?? 0.03,
              dir: [+(d[0] / dl).toFixed(4), +(d[2] / dl).toFixed(4)],
              strength: 0.45,
            }),
          );
        }
        cur.t1 = +(t + 1 / T.hz).toFixed(4);
      } else cur = null;
    }
  }
  return ev.sort((a, b) => a.t0 - b.t0);
}
