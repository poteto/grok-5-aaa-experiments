//
export function makeTrack(sample, s0, s1, ds = 1) {
  const n = Math.max(2, Math.ceil((s1 - s0) / ds) + 1),
    D = new Float64Array(n * 10);
  for (let i = 0; i < n; i++) {
    const f = sample(s0 + i * ds),
      o = i * 10;
    D.set(f.p, o);
    D.set(f.f, o + 3);
    D.set(f.r, o + 6);
    D[o + 9] = f.k || 0;
  }
  return {
    s0,
    s1: s0 + (n - 1) * ds,
    /*                                       */
    at(s, out = new Float64Array(10)) {
      let x = (s - s0) / ds,
        ext = 0;
      if (x < 0) {
        ext = x * ds;
        x = 0;
      } else if (x > n - 1) {
        ext = (x - n + 1) * ds;
        x = n - 1;
      }
      const i = Math.min(n - 2, Math.floor(x)),
        u = x - i,
        a = i * 10,
        b = a + 10;
      for (let c = 3; c < 10; c++) out[c] = D[a + c] + (D[b + c] - D[a + c]) * u;
      //
      const u2 = u * u,
        u3 = u2 * u,
        h00 = 2 * u3 - 3 * u2 + 1,
        h10 = (u3 - 2 * u2 + u) * ds,
        h01 = 3 * u2 - 2 * u3,
        h11 = (u3 - u2) * ds;
      for (let c = 0; c < 3; c++) out[c] = h00 * D[a + c] + h10 * D[a + 3 + c] + h01 * D[b + c] + h11 * D[b + 3 + c];
      let l = Math.hypot(out[3], out[4], out[5]) || 1;
      out[3] /= l;
      out[4] /= l;
      out[5] /= l;
      for (let c = 0; c < 3; c++) out[c] += out[3 + c] * ext;
      return out;
    },
  };
}
export function trackSource(core, L, useCant = true) {
  const flat = (f) => {
    const l = Math.hypot(f[0], f[2]) || 1;
    return [-f[2] / l, 0, f[0] / l];
  };
  if (core?.trackAt)
    return (s) => {
      const t = core.trackAt(s);
      return { p: t.position, f: t.forward, r: useCant ? t.right : flat(t.forward), k: t.curvature };
    };
  return (s) => {
    const f = L.trackTangent(s),
      a = L.trackTangent(s - 2),
      b = L.trackTangent(s + 2);
    return { p: L.trackPos(s), f, r: flat(f), k: (a[2] * b[0] - a[0] * b[2]) / 4 };
  };
}
