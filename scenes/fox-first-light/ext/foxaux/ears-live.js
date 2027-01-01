const st = { E: null, K: null, hit: 0 };

function code(src, label) {
  const K = st.K;
  if (!K || (label !== 'heroStrand' && label !== 'heroBody')) return src;
  if (!(K.absorb > 0 || K.amb > 0) || src.includes('fn fxeLit0(')) return src;
  const lit = /fn lit\((\w+): vec3f, (\w+): vec3f\) -> Lit \{/.exec(src);
  if (
    !lit ||
    !src.includes('var<private> earMode') ||
    !/var<private> cup\b/.test(src) ||
    !src.includes('var<private> gSnow')
  )
    return src;
  let k;
  let c = src;
  if (label === 'heroStrand') {
    const m = /cup = select\(0\.0, q\.d\.w \* \(1\.0 - 0\.45 \* t\), earMode > 0u\);/.exec(c);
    if (!m) return src;
    c = c.replace(m[0], () => m[0] + ' fxeK = select(0.0, q.d.w, earMode == 1u);');
    k = 'fxeK';
  } else k = 'saturate((cup - 0.05) / 0.9)';
  const f = (v) => (+v).toFixed(3);
  const wrap = `var<private> fxeK: f32 = 0.0;
fn lit(d: vec3f, a: vec3f) -> Lit {
  if (earMode == 1u && u.light.w < 0.5) {
    let k = ${k} * (1.0 - gSnow);
    let gd = exp2(-${f(K.absorb)} * k); let ga = exp2(-${f(K.amb)} * k);
    let l = max(dot(d, vec3f(0.2126, 0.7152, 0.0722)), 0.0);
    return fxeLit0(mix(d, vec3f(l), 0.5 * k) * gd, a * ga);
  }
  return fxeLit0(d, a);
}
fn fxeLit0(${lit[1]}: vec3f, ${lit[2]}: vec3f) -> Lit {`;
  st.hit++;
  return c.replace(lit[0], () => wrap);
}

const ax = (M, b, k) => {
  const o = 16 * b + 4 * k,
    l = Math.hypot(M[o], M[o + 1], M[o + 2]) || 1;
  return [M[o] / l, M[o + 1] / l, M[o + 2] / l];
};
const dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function relQ(M, h, b) {
  const A = [ax(M, h, 0), ax(M, h, 1), ax(M, h, 2)],
    C = [ax(M, b, 0), ax(M, b, 1), ax(M, b, 2)],
    m = (r, c) => dt(A[r], C[c]);
  const m00 = m(0, 0),
    m11 = m(1, 1),
    m22 = m(2, 2),
    tr = m00 + m11 + m22;
  let q, s;
  if (tr > 0) {
    s = 0.5 / Math.sqrt(tr + 1);
    q = [(m(2, 1) - m(1, 2)) * s, (m(0, 2) - m(2, 0)) * s, (m(1, 0) - m(0, 1)) * s, 0.25 / s];
  } else if (m00 > m11 && m00 > m22) {
    s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    q = [0.25 * s, (m(0, 1) + m(1, 0)) / s, (m(0, 2) + m(2, 0)) / s, (m(2, 1) - m(1, 2)) / s];
  } else if (m11 > m22) {
    s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    q = [(m(0, 1) + m(1, 0)) / s, 0.25 * s, (m(1, 2) + m(2, 1)) / s, (m(0, 2) - m(2, 0)) / s];
  } else {
    s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    q = [(m(0, 2) + m(2, 0)) / s, (m(1, 2) + m(2, 1)) / s, 0.25 * s, (m(1, 0) - m(0, 1)) / s];
  }
  return q[3] < 0 ? q.map((v) => -v) : q;
}
function ease(q, hold, lim) {
  const a = 2 * Math.acos(Math.min(1, q[3]));
  if (a < 1e-5) return q;
  let b = a * (1 - hold);
  if (lim > 0) b = lim * Math.tanh(b / lim);
  const s = Math.sin(b / 2) / Math.sin(a / 2);
  return [q[0] * s, q[1] * s, q[2] * s, Math.cos(b / 2)];
}

function about(q, p) {
  const [x, y, z, w] = q;
  const R = [
    1 - 2 * (y * y + z * z),
    2 * (x * y + z * w),
    2 * (x * z - y * w),
    0,
    2 * (x * y - z * w),
    1 - 2 * (x * x + z * z),
    2 * (y * z + x * w),
    0,
    2 * (x * z + y * w),
    2 * (y * z - x * w),
    1 - 2 * (x * x + y * y),
    0,
    0,
    0,
    0,
    1,
  ];
  for (let i = 0; i < 3; i++) R[12 + i] = p[i] - (R[i] * p[0] + R[4 + i] * p[1] + R[8 + i] * p[2]);
  return R;
}
const mm = (A, ao, B) => {
  const o = new Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[4 * c + r] =
        A[ao + r] * B[4 * c] +
        A[ao + 4 + r] * B[4 * c + 1] +
        A[ao + 8 + r] * B[4 * c + 2] +
        A[ao + 12 + r] * B[4 * c + 3];
  return o;
};

function pose(M, t, slot, I) {
  const K = st.K;
  if (!K || !st.E) return M;
  if (!(K.hold > 0) && !(K.ownPivot > 0)) return M;
  const lim = K.hold > 0 ? (K.swing * Math.PI) / 180 : 0;
  for (const e of st.E) {
    const q1 = ease(relQ(M, K.head, e.bone), K.hold, lim),
      q2 = ease(relQ(M, e.bone, e.bone2), K.hold, lim * 0.5);
    const A = mm(M, 16 * K.head, about(q1, e.root)),
      B = mm(A, 0, about(q2, e.joint));
    M.set(A, 16 * e.bone);
    M.set(B, 16 * e.bone2);
  }
  return M;
}

export const live = {
  prepare(P, spec) {
    const fx = spec?.fx?.foxaux;
    st.E = fx?.ears || null;
    st.K = fx?.earsK || null;
    st.hit = 0;
  },
  code,
  pose,
  needs: (k) => k !== 'pose' || !!(st.K && (st.K.hold > 0 || st.K.ownPivot > 0)),
};
