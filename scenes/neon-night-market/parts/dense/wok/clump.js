const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const CLUMP = { ease: 0.0015, width: 2, lim: 0.0025 };

function blur(A, n, w, ch, R, passes) {
  const T = new Float32Array(A.length);
  for (let it = 0; it < passes; it++) {
    T.set(A);
    for (let c = 0; c < ch; c++) {
      let acc = 0;
      const at = (r) => T[Math.min(n, Math.max(0, r)) * w + c];
      for (let j = -R; j <= R; j++) acc += at(j);
      for (let r = 0; r <= n; r++) {
        A[r * w + c] = acc / (2 * R + 1);
        acc += at(r + R + 1) - at(r - R);
      }
    }
  }
}
const cap = (x, y, lim) => {
  const l = Math.hypot(x, y);
  return l > 1e-9 ? (lim * Math.tanh(l / lim)) / l : 0;
};

export function clump(B, o = {}) {
  const C = { ...CLUMP, ...o },
    V = B.M.v,
    F0 = B.form,
    form = F0.slice(),
    spine = spines(B);
  for (const [a, b] of spine.list) {
    const n = b - a;
    if (n < 6) continue;
    const Q = new Float32Array((n + 1) * 2),
      D = new Float32Array((n + 1) * 2),
      at = (r) => (a + r) * 40;
    for (let r = 0; r <= n; r++) {
      Q[r * 2] = V[at(r)] + F0[(a + r) * 8];
      Q[r * 2 + 1] = V[at(r) + 1] + F0[(a + r) * 8 + 1];
    }
    const M = Q.slice();
    blur(M, n, 2, 2, C.width, 3);
    for (let r = 0; r <= n; r++) {
      const x = M[r * 2] - Q[r * 2],
        y = M[r * 2 + 1] - Q[r * 2 + 1],
        k = cap(x, y, C.ease) * ss(0, 4, Math.min(r, n - r));
      D[r * 2] = x * k;
      D[r * 2 + 1] = y * k;
    }
    for (let r = 0; r <= n; r++) {
      const q = (a + r) * 8,
        r0 = Math.max(0, r - 2),
        r1 = Math.min(n, r + 2),
        da = V[at(r1) + 8] - V[at(r0) + 8];
      for (let c = 0; c < 2; c++) {
        form[q + c] += D[r * 2 + c];
        if (da > 1e-4)
          form[q + 2 + c] = Math.max(-0.7, Math.min(0.7, form[q + 2 + c] + (D[r1 * 2 + c] - D[r0 * 2 + c]) / da));
      }
    }
  }
  return { form, form0: F0.slice(), spine, lim: C.lim };
}

export function spines(B) {
  const V = B.M.v,
    n = B.form.length >> 3,
    at = new Float32Array(n * 2),
    list = [];
  for (const r of B.runs) {
    if (r.first) list.push([r.v0 >> 1, 0]);
    list[list.length - 1][1] = (r.v0 >> 1) + r.n;
  }
  for (const [a, b] of list)
    for (let r = a; r <= b; r++) {
      at[r * 2] = V[r * 40 + 3] + V[r * 40 + 10];
      at[r * 2 + 1] = V[r * 40 + 8];
    }
  return { at, list };
}

export function easeSpines(S, FR, lim = 0.005, room = null) {
  const { at, list } = S.spine,
    form = S.form;
  const f0 = Math.floor(at[list[0][0] * 2]) * 12;
  if (!FR || Math.hypot(FR[f0], FR[f0 + 4], FR[f0 + 8]) < 0.5) return false;
  const P = (f, o) => [FR[f * 12 + 3 + o], FR[f * 12 + 7 + o], FR[f * 12 + 11 + o]];
  for (const [a, b] of list) {
    const n = b - a;
    if (n < 8) continue;
    const lo = Math.floor(at[a * 2]),
      hi = Math.floor(at[b * 2]) + 1;
    const W = new Float32Array((n + 1) * 3),
      fr = [];
    for (let r = 0; r <= n; r++) {
      const g = at[(a + r) * 2],
        f = Math.min(hi - 1, Math.max(lo, Math.floor(g))),
        s = g - f,
        s2 = s * s,
        s3 = s2 * s;
      const pa = P(f, 0),
        pb = P(f + 1, 0),
        ta = P(f, -1),
        tb = P(f + 1, -1),
        xa = P(f, -3),
        xb = P(f + 1, -3);
      const t = [0, 1, 2].map(
        (c) =>
          (6 * s2 - 6 * s) * pa[c] +
          (3 * s2 - 4 * s + 1) * ta[c] +
          (-6 * s2 + 6 * s) * pb[c] +
          (3 * s2 - 2 * s) * tb[c],
      );
      const tl = Math.hypot(...t) || 1;
      for (let c = 0; c < 3; c++) {
        t[c] /= tl;
        W[r * 3 + c] =
          (2 * s3 - 3 * s2 + 1) * pa[c] + (s3 - 2 * s2 + s) * ta[c] + (-2 * s3 + 3 * s2) * pb[c] + (s3 - s2) * tb[c];
      }
      const sd = [0, 1, 2].map((c) => xa[c] + (xb[c] - xa[c]) * s),
        d = sd[0] * t[0] + sd[1] * t[1] + sd[2] * t[2];
      for (let c = 0; c < 3; c++) sd[c] -= t[c] * d;
      const sl = Math.hypot(...sd) || 1;
      for (let c = 0; c < 3; c++) sd[c] /= sl;
      fr.push([sd, [t[1] * sd[2] - t[2] * sd[1], t[2] * sd[0] - t[0] * sd[2], t[0] * sd[1] - t[1] * sd[0]]]);
    }
    const M = W.slice();
    blur(M, n, 3, 3, 2, 3);
    const D = new Float32Array((n + 1) * 2);
    for (let r = 0; r <= n; r++) {
      const d = [M[r * 3] - W[r * 3], M[r * 3 + 1] - W[r * 3 + 1], M[r * 3 + 2] - W[r * 3 + 2]],
        [sd, up] = fr[r];
      const x = d[0] * sd[0] + d[1] * sd[1] + d[2] * sd[2],
        y = d[0] * up[0] + d[1] * up[1] + d[2] * up[2],
        k = cap(x, y, lim) * ss(0, 5, Math.min(r, n - r));
      const q = (a + r) * 8,
        ex = form[q] - S.form0[q],
        ey = form[q + 1] - S.form0[q + 1],
        tx = ex + x * k,
        ty = ey + y * k,
        tl = Math.hypot(tx, ty),
        tk = tl > S.lim ? S.lim / tl : 1;
      D[r * 2] = tx * tk - ex;
      D[r * 2 + 1] = ty * tk - ey;
    }
    for (let r = 0; r <= n; r++) {
      const q = (a + r) * 8,
        r0 = Math.max(0, r - 2),
        r1 = Math.min(n, r + 2),
        da = at[(a + r1) * 2 + 1] - at[(a + r0) * 2 + 1];
      form[q] += D[r * 2];
      form[q + 1] += D[r * 2 + 1];
      if (da > 1e-4)
        for (let c = 0; c < 2; c++)
          form[q + 2 + c] = Math.max(-0.7, Math.min(0.7, form[q + 2 + c] + (D[r1 * 2 + c] - D[r0 * 2 + c]) / da));
    }
    if (room) {
      const K = new Float32Array(n + 1);
      for (let r = 0; r <= n; r++) {
        const q = (a + r) * 8,
          [sd, up] = fr[r],
          w = (o) =>
            room(
              W[r * 3] + sd[0] * o[q] + up[0] * o[q + 1],
              W[r * 3 + 1] + sd[1] * o[q] + up[1] * o[q + 1],
              W[r * 3 + 2] + sd[2] * o[q] + up[2] * o[q + 1],
              FR,
            );
        K[r] = ss(0.008, 0.03, Math.min(w(form), w(S.form0)));
      }
      const K2 = K.map((_, r) => {
        let m = 1;
        for (let j = -4; j <= 4; j++) m = Math.min(m, K[Math.min(n, Math.max(0, r + j))]);
        return m;
      });
      blur(K2, n, 1, 1, 3, 2);
      for (let r = 0; r <= n; r++) {
        const q = (a + r) * 8,
          k = Math.min(K[r], K2[r]);
        if (k < 1) for (let c = 0; c < 5; c++) form[q + c] = S.form0[q + c] + (form[q + c] - S.form0[q + c]) * k;
      }
    }
  }
  return true;
}
