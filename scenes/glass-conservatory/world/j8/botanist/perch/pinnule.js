import { tab, clamp, mix, ss } from './core.js';

export const KINDS = {
  athyrium: {
    P: tab([0, 0.08, 0.25, 0.5, 0.7, 0.85, 0.95, 1], [0.62, 0.92, 1, 0.95, 0.82, 0.62, 0.4, 0.15]),
    cut: 0.26,
    teeth: 5,
    ear: 0.16,
    lean: 0.45,
  },
  deep: {
    P: tab([0, 0.06, 0.2, 0.45, 0.65, 0.82, 0.94, 1], [0.7, 0.95, 1, 0.92, 0.78, 0.58, 0.36, 0.12]),
    cut: 0.4,
    teeth: 6,
    ear: 0.12,
    lean: 0.5,
  },
  dryopteris: {
    P: tab([0, 0.06, 0.3, 0.55, 0.75, 0.88, 0.96, 1], [0.8, 0.98, 1, 0.98, 0.92, 0.78, 0.55, 0.22]),
    cut: 0.18,
    teeth: 5,
    ear: 0.06,
    lean: 0.22,
  },
  davallia: {
    P: tab([0, 0.15, 0.35, 0.55, 0.72, 0.86, 0.95, 1], [0.4, 0.66, 0.92, 1, 0.96, 0.78, 0.5, 0.2]),
    cut: 0.36,
    teeth: 4,
    ear: 0.15,
    lean: 0.3,
  },
};

export function relief(x, y, f) {
  const a = Math.abs(x);
  return (
    f.vee * Math.min(a, 0.6) - f.dome * a * a * (0.6 + 0.4 * a) + f.rib * Math.max(0, 1 - a / 0.22) * (1 - y * 0.7)
  );
}

function finish(v, t, grade) {
  const o = [];
  let A = 0;
  for (let i = 0; i < t.length; i += 3) {
    const a = v[t[i]],
      b = v[t[i + 1]],
      c = v[t[i + 2]],
      s = ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
    if (s > 1e-7) {
      A += s;
      o.push(t[i], t[i + 1], t[i + 2]);
    } else if (s < -1e-7) {
      A -= s;
      o.push(t[i], t[i + 2], t[i + 1]);
    }
  }
  return { v, t: o, grade, area: A, tris: o.length / 3 };
}

const lean = (K, y) => K.lean * y * y;
const half = (K, y, s) =>
  K.P(y) *
  (s > 0 ? 1 + K.ear * Math.max(0, 1 - Math.abs(y - 0.22) / 0.22) : 1 - K.ear * 0.5 * Math.max(0, 1 - y / 0.4));

function zip(v, t, A, B) {
  let i = 0,
    j = 0;
  while (i < A.length - 1 || j < B.length - 1) {
    const adv = j >= B.length - 1 || (i < A.length - 1 && v[A[i + 1]][1] <= v[B[j + 1]][1]);
    if (adv) {
      t.push(A[i], B[j], A[i + 1]);
      i++;
    } else {
      t.push(A[i], B[j], B[j + 1]);
      j++;
    }
  }
}

function build(K, grade) {
  const v = [],
    t = [],
    add = (x, y, e = 0, s = 0, l = 0) => {
      v.push([x + lean(K, y), y, e, s, l]);
      return v.length - 1;
    };
  if (grade >= 4) {
    let p = -1;
    for (const [y, w] of [
      [0, 0.95],
      [0.62, 1.0],
    ]) {
      const a = add(-half(K, y, -1) * w, y, 1, -1);
      add(half(K, y, 1) * w, y, 1, 1);
      if (p >= 0) t.push(p, p + 1, a + 1, p, a + 1, a);
      p = a;
    }
    const q = add(0.1, 1.02, 1);
    t.push(p, p + 1, q);
    return finish(v, t, grade);
  }
  if (grade === 3) {
    const C = [0, 0.5].map((y) => add(0, y)),
      tip = add(0.05 * (K.lean > 0), 1.02, 1);
    C.push(tip);
    for (const s of [-1, 1]) {
      const M = [0, 0.55, 0.88].map((y) => add(s * half(K, y, s) * (y ? 1.04 : 1), y, 1, s));
      M.push(tip);
      zip(v, t, C, M);
    }
    return finish(v, t, grade);
  }
  const n = grade === 0 ? K.teeth : grade === 1 ? Math.max(3, K.teeth - 1) : K.teeth > 5 ? 4 : 3;
  if (grade >= 1) {
    const y0 = 0.08,
      y1 = 0.9,
      d = (y1 - y0) / n,
      C = [],
      nc = grade === 1 ? 3 : 2;
    for (let i = 0; i <= nc; i++) C.push(add(0, (i / nc) * (grade === 1 ? 0.8 : 0.7)));
    const tip = add(0.05 * (K.lean > 0), 1.02, 1);
    C.push(tip);
    for (const s of [-1, 1]) {
      const M = [add(s * half(K, 0, s) * 0.95, 0, 1, s, 0)],
        I = [add(s * half(K, 0, s) * 0.5, 0, 0.5, s, 0)];
      for (let i = 0; i < n; i++) {
        const c = K.cut * (1 - (0.45 * i) / n) * (grade === 2 ? 0.8 : 1),
          a = y0 + i * d - (s > 0 ? 0.025 : 0),
          b = a + d * 0.62;
        if (grade === 1 || i > 0) M.push(add(s * half(K, a, s) * (1 - c * 0.6), a, 1, s, -0.6));
        M.push(add(s * half(K, b, s) * (1 + c * 0.4), b, 1, s, 0.5));
        if (grade === 1 && (n < 5 || i % 2 === 0 || i === n - 1))
          I.push(add(s * half(K, b - 0.04, s) * 0.55, b - 0.04, 0.5, s, 0.6));
      }
      M.push(tip);
      I.push(tip);
      if (grade === 1) {
        zip(v, t, C, I);
        zip(v, t, I, M);
      } else zip(v, t, C, M);
    }
    return finish(v, t, grade);
  }
  const S = [
      [0, 0, -1],
      [0.38, 0.85, 0.9],
      [0.75, 1, 0.5],
    ],
    cols = [0.5, 1];
  const y0 = 0.06,
    y1 = 0.9,
    d = (y1 - y0) / n,
    sh = 0.07,
    cut = K.cut;
  const rows = [[0, 0.6, 0, 0]];
  for (let i = 0; i < n; i++)
    for (const [ph, w, l] of S) {
      if (i === 0 && ph === 0) continue;
      rows.push([y0 + (i + ph) * d - sh, w, l, 1 - (0.45 * i) / n]);
    }
  rows.push([y1 - sh * 0.5, 0.5, 0, 0.4]);
  const C = rows.map(([y], j) => add(0, Math.max(0, y)));
  const tip = add(0.05 * (K.lean > 0), 1.02, 1);
  for (const s of [-1, 1]) {
    const off = s > 0 ? -0.025 : 0;
    let prev = null;
    rows.forEach(([y, w, l, k], j) => {
      const c = cut * k,
        W = 1 + c * 0.45 - (1 - w) * c * 1.15,
        row = [C[j]];
      for (const a of cols) {
        let yy = clamp(y + sh * a + (j ? off * a : 0), 0, 0.97);
        const ww = a < 1 ? mix(1, W, 0.35) : W;
        row.push(add(s * half(K, yy, s) * a * ww, yy, a < 1 ? 0.5 : 1, s, l * (a < 1 ? 1 : 0.7) * Math.max(0.5, k)));
      }
      if (prev)
        for (let i = 0; i < cols.length; i++) t.push(prev[i], prev[i + 1], row[i + 1], prev[i], row[i + 1], row[i]);
      prev = row;
    });
    for (let i = 0; i < cols.length; i++) t.push(prev[i], prev[i + 1], tip);
  }
  return finish(v, t, grade);
}

const cache = new Map();
export function template(kind, grade, form, asp = 5) {
  const key = kind + grade + form.id + Math.round(asp);
  let T = cache.get(key);
  if (T) return T;
  const K = KINDS[kind],
    ref = refArea(kind),
    B = build(K, grade),
    k = ref / B.area;
  const n = B.v.length,
    D = new Float32Array(n * 8),
    e = 0.04;
  const z = (x, y) => {
    const xx = x - lean(K, y);
    return (
      relief(xx, y, form) +
      form.arch * asp * (y - y * y * 1.25) * 0.5 +
      form.twist * xx * y -
      (form.curl || 0) * asp * ss(0.55, 1, y) ** 2 * 0.25
    );
  };
  const lobe = form.tooth * (grade === 0 ? 1 : grade === 1 ? 0.8 : 0.5);
  B.v.forEach(([x0, y, ed, s, l], i) => {
    const L = lean(K, y),
      x = L + (x0 - L) * k;
    const h = z(x, y) + l * lobe * (1 - 0.4 * y),
      gx = (z(x + e, y) - z(x - e, y)) / (2 * e),
      gy = (z(x, y + e / asp) - z(x, y - e / asp)) / (2 * e);
    let nx = -gx,
      ny = -gy,
      nz = 1;
    const m = 1 / Math.hypot(nx, ny, nz);
    const ac = Math.min(1, Math.abs(x - L) / Math.max(0.2, half(K, y, x < L ? -1 : 1) * k));
    D.set([x, y, h, nx * m, ny * m, nz * m, ac * (x < L ? -1 : 1), l * 0.6 + (ac - 0.5) * 0.8], i * 8);
  });
  const N = new Float32Array(n * 3);
  let A3 = 0;
  for (let i = 0; i < B.t.length; i += 3) {
    const [a, b, c] = [B.t[i] * 8, B.t[i + 1] * 8, B.t[i + 2] * 8];
    const ux = D[b] - D[a],
      uy = (D[b + 1] - D[a + 1]) * asp,
      uz = D[b + 2] - D[a + 2],
      vx = D[c] - D[a],
      vy = (D[c + 1] - D[a + 1]) * asp,
      vz = D[c + 2] - D[a + 2];
    let X = uy * vz - uz * vy,
      Y = uz * vx - ux * vz,
      Z = ux * vy - uy * vx;
    if (Z < 0) {
      X = -X;
      Y = -Y;
      Z = -Z;
    }
    A3 += (0.5 * Math.hypot(X, Y, Z)) / asp;
    for (let j = 0; j < 3; j++) {
      const q = B.t[i + j] * 3;
      N[q] += X;
      N[q + 1] += Y;
      N[q + 2] += Z;
    }
  }
  if (grade <= 2)
    for (let i = 0; i < n; i++) {
      const q = i * 3,
        o = i * 8,
        m = Math.hypot(N[q], N[q + 1], N[q + 2]) || 1,
        w = grade === 2 ? 0.3 : grade === 1 ? 0.4 : 0.65;
      const x = mix(D[o + 3], N[q] / m, w),
        y = mix(D[o + 4], N[q + 1] / m, w),
        zz = mix(D[o + 5], N[q + 2] / m, w),
        l = 1 / Math.hypot(x, y, zz);
      D[o + 3] = x * l;
      D[o + 4] = y * l;
      D[o + 5] = zz * l;
    }
  T = { D, I: Uint16Array.from(B.t), n, tris: B.tris, area: ref, swell: A3 / ref, grade };
  cache.set(key, T);
  return T;
}
const refs = {};
export function refArea(kind) {
  return (refs[kind] ??= build(KINDS[kind], 1).area);
}
export const COST = [124, 42, 16, 8, 3];

export function release() {
  cache.clear();
  for (const k in refs) delete refs[k];
}
