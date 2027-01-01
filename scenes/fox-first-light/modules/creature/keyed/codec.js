export function unq(a) {
  if (!a || !a.$q) return a;
  const { c, n, lo, sc, b, d } = a,
    s = a.w || 1,
    o = new Float32Array(c * n);
  for (let k = 0; k < c; k++) {
    let p = 0;
    const base = k * n * 2;
    for (let i = 0; i < n; i++) {
      let v = b[base + i] | (b[base + n + i] << 8);
      if (d) {
        v = (p + v * s) & 0xffff;
        p = v;
      }
      o[i * c + k] = lo[k] + v * sc[k];
    }
  }
  return o;
}
export function q(A, c, steps, d = true) {
  const n = A.length / c,
    lo = [],
    sc = [],
    b = new Uint8Array(2 * A.length);
  for (let k = 0; k < c; k++) {
    let mn = Infinity,
      mx = -Infinity;
    for (let i = 0; i < n; i++) {
      const v = A[i * c + k];
      if (v < mn) mn = v;
      if (v > mx) mx = v;
    }
    const s = Math.max(steps || 0, (mx - mn) / 65535) || 1;
    lo.push(mn);
    sc.push(s);
    let p = 0;
    for (let i = 0; i < n; i++) {
      const v = Math.round((A[i * c + k] - mn) / s),
        e = d ? (v - p) & 0xffff : v;
      p = v;
      b[k * n * 2 + i] = e & 255;
      b[k * n * 2 + n + i] = e >> 8;
    }
  }
  return { $q: 1, c, n, lo, sc, b, d };
}
export function walkUnq(o) {
  if (!o || typeof o !== 'object' || ArrayBuffer.isView(o)) return o;
  if (o.$q) return unq(o);
  for (const k in o) o[k] = walkUnq(o[k]);
  return o;
}

export function packTake(T) {
  const S = T.nb * 7,
    X = new Float32Array(T.xf);
  const qq = q(X, S, 0.0002);
  return { ...T, xf: qq, cv: q(T.cv, T.ch.length, 0.0005) };
}
export function packForms(F, n) {
  return {
    ...F,
    n,
    shapes: F.shapes.map((s) => {
      const idx = [];
      for (let i = 0; i < s.delta.length / 3; i++)
        if (Math.hypot(s.delta[3 * i], s.delta[3 * i + 1], s.delta[3 * i + 2]) > 0.0002) idx.push(i);
      const mask = new Uint8Array(Math.ceil(n / 8)),
        v = new Uint8Array(idx.length * 3);
      let mx = 0.001;
      for (const i of idx) for (let k = 0; k < 3; k++) mx = Math.max(mx, Math.abs(s.delta[3 * i + k]));
      const st = mx / 127;
      idx.forEach((i, j) => {
        mask[i >> 3] |= 1 << (i & 7);
        for (let k = 0; k < 3; k++) v[k * idx.length + j] = 128 + Math.round(s.delta[3 * i + k] / st);
      });
      return { ...s, delta: undefined, mask, v, st, m: idx.length };
    }),
  };
}
export function unpackForms(F, n) {
  for (const s of F.shapes) {
    if (s.delta) {
      if (s.delta.length < 3 * n) {
        const d = new Float32Array(3 * n);
        d.set(s.delta);
        s.delta = d;
      }
      continue;
    }
    const d = new Float32Array(3 * n);
    let j = 0;
    for (let i = 0; i < F.n; i++)
      if (s.mask[i >> 3] & (1 << (i & 7))) {
        if (i < n) for (let k = 0; k < 3; k++) d[3 * i + k] = (s.v[k * s.m + j] - 128) * s.st;
        j++;
      }
    s.delta = d;
    delete s.mask;
    delete s.v;
  }
  return F;
}
