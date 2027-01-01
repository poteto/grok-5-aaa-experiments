const GN = 64;

function rng(seed) {
  let s = (seed * 747796405 + 2891336453) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function periodic(r, P, div) {
  const L = new Float32Array(P * P * P);
  for (let i = 0; i < L.length; i++) L[i] = r() * 2 - 1;
  const out = new Float64Array(GN * GN * GN),
    I0 = new Int32Array(GN),
    Wt = new Float64Array(GN);
  for (let i = 0; i < GN; i++) {
    const x = i / div,
      fx = Math.floor(x);
    let u = x - fx;
    u = u * u * (3 - 2 * u);
    I0[i] = fx & (P - 1);
    Wt[i] = u;
  }
  for (let k = 0; k < GN; k++) {
    const z0 = I0[k] * P * P,
      z1 = ((I0[k] + 1) & (P - 1)) * P * P,
      w = Wt[k];
    for (let j = 0; j < GN; j++) {
      const y0 = I0[j] * P,
        y1 = ((I0[j] + 1) & (P - 1)) * P,
        v = Wt[j];
      for (let q = 0; q < P; q++) {
        const q1 = (q + 1) & (P - 1);
        noiseLine(
          out,
          (k * GN + j) * GN + q * div,
          div,
          L[z0 + y0 + q],
          L[z0 + y0 + q1],
          L[z0 + y1 + q],
          L[z0 + y1 + q1],
          L[z1 + y0 + q],
          L[z1 + y0 + q1],
          L[z1 + y1 + q],
          L[z1 + y1 + q1],
          Wt,
          v,
          w,
        );
      }
    }
  }
  return out;
}
function noiseLine(out, o, n, a0, a1, b0, b1, c0, c1, d0, d1, Wt, v, w) {
  const da = a1 - a0,
    db = b1 - b0,
    dc = c1 - c0,
    dd = d1 - d0;
  for (let i = 0; i < n; i++) {
    const u = Wt[i];
    const a = a0 + da * u,
      b = b0 + db * u,
      c = c0 + dc * u,
      d = d0 + dd * u;
    const e = a + (b - a) * v,
      f = c + (d - c) * v;
    out[o + i] = e + (f - e) * w;
  }
}

export function makeGrain(seed) {
  const r = rng(seed + 991);
  const C = 8;
  const pts = new Float32Array(C * C * C * 7);
  for (let i = 0; i < pts.length; i += 7) {
    pts[i] = r();
    pts[i + 1] = r();
    pts[i + 2] = r();
    pts[i + 3] = r() * 2 - 1;
    pts[i + 4] = r() * 2 - 1;
    pts[i + 5] = r() * 2 - 1;
    pts[i + 6] = r() * 2 - 1;
  }
  const n4 = periodic(r, 4, 16),
    n8 = periodic(r, 8, 8),
    n16 = periodic(r, 16, 4),
    m16 = periodic(r, 16, 4);
  const chip = new Float32Array(GN * GN * GN),
    pore = new Float32Array(GN * GN * GN);
  const nb = new Float64Array(27 * 3),
    no = new Int32Array(27);
  for (let k = 0; k < GN; k++) chipSlice(k, pts, n4, chip, nb, no);
  for (let idx = 0; idx < pore.length; idx++) {
    const a8 = n8[idx],
      a16 = n16[idx],
      b16 = m16[idx],
      w = n4[idx];
    pore[idx] = (0.3 - Math.abs(a8)) * 1.6 + a16 * 0.75 - b16 * Math.abs(b16) * 1.3 + w * 0.25;
  }
  return { chip, pore };
}

function chipSlice(k, pts, n4, chip, nb, no) {
  const cs = GN / 8;
  let li = 99,
    lj = 99,
    lk = 99;
  for (let j = 0; j < GN; j++)
    for (let i = 0; i < GN; i++) {
      const idx = (k * GN + j) * GN + i;
      const w = n4[idx];
      const px = i / cs + w * 0.5,
        py = j / cs - w * 0.3,
        pz = k / cs + w * 0.4;
      const ci = Math.floor(px),
        cj = Math.floor(py),
        ck = Math.floor(pz);
      if (ci !== li || cj !== lj || ck !== lk) {
        li = ci;
        lj = cj;
        lk = ck;
        let n = 0;
        for (let c = -1; c <= 1; c++)
          for (let b = -1; b <= 1; b++)
            for (let a = -1; a <= 1; a++, n++) {
              const o = ((((ck + c) & 7) * 8 + ((cj + b) & 7)) * 8 + ((ci + a) & 7)) * 7;
              nb[n * 3] = ci + a + pts[o];
              nb[n * 3 + 1] = cj + b + pts[o + 1];
              nb[n * 3 + 2] = ck + c + pts[o + 2];
              no[n] = o;
            }
      }
      let d1 = 9,
        d2 = 9,
        best = 0;
      for (let n = 0; n < 27; n++) {
        const ex = px - nb[n * 3],
          ey = py - nb[n * 3 + 1],
          ez = pz - nb[n * 3 + 2];
        const d = ex * ex + ey * ey + ez * ez;
        if (d < d2) {
          if (d < d1) {
            d2 = d1;
            d1 = d;
            best = n;
          } else d2 = d;
        }
      }
      const bx = px - nb[best * 3],
        by = py - nb[best * 3 + 1],
        bz = pz - nb[best * 3 + 2],
        o = no[best];
      const edge = Math.sqrt(d2) - Math.sqrt(d1);
      const facet = pts[o + 6] * 0.55 + (bx * pts[o + 3] + by * pts[o + 4] + bz * pts[o + 5]) * 0.9;
      const crack = edge < 0.22 ? 1 - edge / 0.22 : 0;
      chip[idx] = facet + crack * crack * 0.7 - 0.15;
    }
}

export function fetch3(G, x, y, z) {
  x += 4096;
  y += 4096;
  z += 4096;
  const i = x | 0,
    j = y | 0,
    k = z | 0,
    u = x - i,
    v = y - j,
    w = z - k;
  const x0 = i & 63,
    x1 = (i + 1) & 63,
    y0 = (j & 63) << 6,
    y1 = ((j + 1) & 63) << 6,
    z0 = (k & 63) << 12,
    z1 = ((k + 1) & 63) << 12;
  const a = G[z0 + y0 + x0] + (G[z0 + y0 + x1] - G[z0 + y0 + x0]) * u,
    b = G[z0 + y1 + x0] + (G[z0 + y1 + x1] - G[z0 + y1 + x0]) * u;
  const c = G[z1 + y0 + x0] + (G[z1 + y0 + x1] - G[z1 + y0 + x0]) * u,
    d = G[z1 + y1 + x0] + (G[z1 + y1 + x1] - G[z1 + y1 + x0]) * u;
  const e = a + (b - a) * v,
    f = c + (d - c) * v;
  return e + (f - e) * w;
}
