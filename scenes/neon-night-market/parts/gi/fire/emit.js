export const LOOK = {
  power: 2.5,
  curve: 1.3,
  follow: 0.7,
  hot: [1.45, 0.93, 0.55],
  cool: [1.75, 0.86, 0.38],
  size: 0.5,
  lift: 0.1,
  up: 0.25,
  down: 1.2,
  knee: 2.0,
  roll: 0.7,
  direct: 1.0,
  bounce: 1.0,
  steam: 1.5,
  spec: 1.0,
};
export const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export const place = (F, p) =>
  F.src ? p.map((v, k) => F.src.c[k] + (v - F.src.c[k]) * F.src.k + (k === 1 ? F.src.lift : 0)) : p;
export const unit = (c) => {
  const l = lum(c) || 1;
  return c.map((x) => x / l);
};

export function makeEmitters(F, data, look = LOOK, A = null, grp = null) {
  const [nx, ny, nz] = F.n,
    N = nx * ny * nz,
    dec = new Float32Array(256);
  for (let i = 0; i < 256; i++) dec[i] = (i / 255) ** 2 * F.emax;
  const hot = unit(look.hot),
    cool = unit(look.cool),
    cur = new Float32Array(N);
  const t0 = (F.f0 - 1) / F.fps,
    t1 = (F.f0 + F.nf) / F.fps;
  const env = F.tot.map((s, i) => {
    const a = s / F.peak,
      b = F.shown ? F.shown[i] : a;
    return Math.pow(Math.max(0, a + (b - a) * look.follow), look.curve);
  });
  const at = (A, t) => {
    if (!(t > t0 && t < t1)) return 0;
    const x = t * F.fps - F.f0,
      i = Math.floor(x),
      u = x - i,
      g = (j) => (j >= 0 && j < F.nf ? A[j] : 0);
    return g(i) * (1 - u) + g(i + 1) * u;
  };
  const sumAt = (t) => at(F.tot, t),
    level = (t) => at(env, t);
  let now = 0;
  const gainAt = (s) => (s > 0 ? (look.power * now) / s : 0);
  function grid(t) {
    cur.fill(0);
    now = level(t);
    if (!(t > t0 && t < t1)) return 0;
    const x = t * F.fps - F.f0,
      i = Math.floor(x),
      u = x - i;
    let s = 0;
    for (let k = 0; k < 2; k++) {
      const f = i + k,
        w = k ? u : 1 - u;
      if (f < 0 || f >= F.nf || w <= 1e-4) continue;
      const o = f * N;
      for (let j = 0; j < N; j++) {
        const v = data[o + j];
        if (v) {
          const e = dec[v] * w;
          cur[j] += e;
          s += e;
        }
      }
    }
    return s;
  }
  const K = A ? A.length / 4 : 0,
    NG = grp ? Math.max(...grp) + 1 : 0;
  const near = (x, y, z) => {
    let b = 0,
      bd = 1e9;
    for (let a = 0; a < K; a++) {
      const q = (A[a * 4] - x) ** 2 + (A[a * 4 + 1] - y) ** 2 + (A[a * 4 + 2] - z) ** 2;
      if (q < bd) {
        bd = q;
        b = a;
      }
    }
    return b;
  };
  const colour = (e, vol, k, out, o) => {
    const h = Math.min(1, Math.sqrt(e / vol / (F.emax * 0.3)));
    for (let c = 0; c < 3; c++) out[o + c] = (cool[c] + (hot[c] - cool[c]) * h) * k;
  };
  const layouts = new Map();
  const layout = (B) => {
    const key = B.join();
    let L = layouts.get(key);
    if (L) return L;
    const b = [Math.ceil(nx / B[0]), Math.ceil(ny / B[1]), Math.ceil(nz / B[2])],
      nb = b[0] * b[1] * b[2],
      of = new Uint32Array(N),
      cl = new Uint8Array(nb);
    for (let z = 0, j = 0; z < nz; z++)
      for (let y = 0; y < ny; y++)
        for (let x = 0; x < nx; x++, j++)
          of[j] = ((x / B[0]) | 0) + b[0] * (((y / B[1]) | 0) + b[1] * ((z / B[2]) | 0));
    if (K)
      for (let i = 0; i < nb; i++) {
        const q = [i % b[0], ((i / b[0]) | 0) % b[1], (i / (b[0] * b[1])) | 0];
        cl[i] = near(
          ...place(
            F,
            q.map((v, k) => F.lo[k] + (v + 0.5) * B[k] * F.cell),
          ),
        );
      }
    L = { nb, of, cl, acc: new Float32Array(nb * 4), vol: B[0] * B[1] * B[2] };
    layouts.set(key, L);
    return L;
  };
  const ks = F.src ? F.src.k : 1,
    o0 = place(
      F,
      F.lo.map((v) => v + 0.5 * F.cell),
    ),
    cs = F.cell * ks;
  const maxCount = (B) => Math.ceil(nx / B[0]) * Math.ceil(ny / B[1]) * Math.ceil(nz / B[2]);
  const cacc = new Float32Array(Math.max(1, K) * 8);
  function gather(B, out, sum, cl, gr, cen) {
    const g = gainAt(sum),
      L = layout(B),
      acc = L.acc;
    acc.fill(0);
    cacc.fill(0);
    if (cl) {
      cl.fill(0);
      for (let a = 0; a < K; a++) {
        cl.set([A[a * 4], A[a * 4 + 1], A[a * 4 + 2], A[a * 4 + 3]], a * 8);
        cl[a * 8 + 7] = a;
      }
    }
    if (gr) gr.fill(0);
    if (g <= 0) return 0;
    for (let z = 0, j = 0; z < nz; z++)
      for (let y = 0; y < ny; y++)
        for (let x = 0; x < nx; x++, j++) {
          const e = cur[j];
          if (e === 0) continue;
          const o = L.of[j] * 4;
          acc[o] += e * x;
          acc[o + 1] += e * y;
          acc[o + 2] += e * z;
          acc[o + 3] += e;
        }
    const r = Math.min(0.03, cs * Math.cbrt(L.vol) * 0.6);
    let n = 0;
    const C = [0, 0, 0, 0];
    for (let b = 0; b < L.nb; b++) {
      const e = acc[b * 4 + 3];
      if (e <= 0) continue;
      const o = n * 8,
        k = e * g,
        a = L.cl[b];
      out[o] = o0[0] + (acc[b * 4] / e) * cs;
      out[o + 1] = o0[1] + (acc[b * 4 + 1] / e) * cs;
      out[o + 2] = o0[2] + (acc[b * 4 + 2] / e) * cs;
      out[o + 3] = r;
      colour(e, L.vol, k, out, o + 4);
      out[o + 7] = K ? a : b;
      if (K) {
        const c = a * 8;
        cacc[c] += out[o] * k;
        cacc[c + 1] += out[o + 1] * k;
        cacc[c + 2] += out[o + 2] * k;
        cacc[c + 3] += k;
        cacc[c + 4] += out[o + 4];
        cacc[c + 5] += out[o + 5];
        cacc[c + 6] += out[o + 6];
        cacc[c + 7] += k * (out[o] ** 2 + out[o + 1] ** 2 + out[o + 2] ** 2);
      }
      C[0] += out[o] * k;
      C[1] += out[o + 1] * k;
      C[2] += out[o + 2] * k;
      C[3] += k;
      n++;
    }
    if (cl)
      for (let a = 0; a < K; a++) {
        const c = a * 8,
          k = cacc[c + 3];
        if (k <= 0) continue;
        const x = cacc[c] / k,
          y = cacc[c + 1] / k,
          z = cacc[c + 2] / k,
          v = Math.max(0, cacc[c + 7] / k - (x * x + y * y + z * z));
        cl.set([x, y, z, Math.sqrt(v * 0.67 + r * r), cacc[c + 4], cacc[c + 5], cacc[c + 6], a], c);
        if (gr) for (let q = 0; q < 3; q++) gr[grp[a] * 4 + q] += cacc[c + 4 + q];
      }
    if (cen) {
      cen[0] = C[0] / C[3];
      cen[1] = C[1] / C[3];
      cen[2] = C[2] / C[3];
      cen[3] = C[3];
    }
    return n;
  }
  return { grid, gather, level, sumAt, maxCount, cur, t0, t1, gainAt, F, K, NG, near };
}
