const nz = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const frame = (V) => {
  const f = nz(V),
    r = nz(cross(Math.abs(f[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0], f));
  return { f, r, u: cross(f, r) };
};

export const VIEWS = [0, 1, 2, 3].map((i) => {
  const a = i * 1.5708 + 0.4,
    e = i % 2 ? 0.45 : 0.12;
  return [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
});
export const LIGHTS = [0, 1, 2, 3].map((i) => nz([Math.cos(i * 1.5708 + 0.9), 0.6, Math.sin(i * 1.5708 + 0.9)]));

export function boxOf(g) {
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < g.nv; i++)
    for (let k = 0; k < 3; k++) {
      const x = g.f[i * 8 + k];
      if (x < lo[k]) lo[k] = x;
      if (x > hi[k]) hi[k] = x;
    }
  return [
    (lo[0] + hi[0]) / 2,
    (lo[1] + hi[1]) / 2,
    (lo[2] + hi[2]) / 2,
    Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 || 1,
  ];
}

export function raster(g, V, box, res = 96) {
  const F = frame(V),
    { f, r, u } = F,
    [cx, cy, cz, R] = box,
    sc = res / 2 / R,
    nv = g.nv,
    P = g.f;
  const X = new Float32Array(nv),
    Y = new Float32Array(nv),
    Z = new Float32Array(nv);
  for (let i = 0; i < nv; i++) {
    const x = P[i * 8] - cx,
      y = P[i * 8 + 1] - cy,
      z = P[i * 8 + 2] - cz;
    X[i] = (x * r[0] + y * r[1] + z * r[2]) * sc + res / 2;
    Y[i] = res / 2 - (x * u[0] + y * u[1] + z * u[2]) * sc;
    Z[i] = x * f[0] + y * f[1] + z * f[2];
  }
  const zb = new Float32Array(res * res).fill(-1e9),
    tb = new Int32Array(res * res).fill(-1),
    wb = new Float32Array(res * res * 2);
  for (let t = 0; t < g.ni; t += 3) {
    const a = g.idx[t],
      b = g.idx[t + 1],
      c = g.idx[t + 2],
      ax = X[a],
      ay = Y[a],
      bx = X[b],
      by = Y[b],
      qx = X[c],
      qy = Y[c];
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, qx) - 0.5)),
      x1 = Math.min(res - 1, Math.floor(Math.max(ax, bx, qx) - 0.5));
    if (x0 > x1) continue;
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, qy) - 0.5)),
      y1 = Math.min(res - 1, Math.floor(Math.max(ay, by, qy) - 0.5));
    if (y0 > y1) continue;
    const ar = (bx - ax) * (qy - ay) - (by - ay) * (qx - ax);
    if (Math.abs(ar) < 1e-9) continue;
    const ia = 1 / ar;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5,
          py = y + 0.5,
          w0 = ((qx - bx) * (py - by) - (qy - by) * (px - bx)) * ia;
        if (w0 < 0) continue;
        const w1 = ((ax - qx) * (py - qy) - (ay - qy) * (px - qx)) * ia;
        if (w1 < 0) continue;
        const w2 = 1 - w0 - w1;
        if (w2 < 0) continue;
        const z = w0 * Z[a] + w1 * Z[b] + w2 * Z[c],
          o = y * res + x;
        if (z > zb[o]) {
          zb[o] = z;
          tb[o] = t;
          wb[o * 2] = w1;
          wb[o * 2 + 1] = w2;
        }
      }
  }
  return { F, zb, tb, wb, res, sc };
}

export function shade(g, V, box, o = {}) {
  const res = o.res || 96,
    lights = (o.lights || LIGHTS).map(nz),
    amb = o.amb ?? 0.6,
    wrap = o.wrap ?? 0.2;
  const I = raster(g, V, box, res),
    out = new Float32Array(res * res * 3),
    sres = o.sres || 128;
  const SM = o.shadow === false ? null : lights.map((L) => raster(g, L, box, sres));
  const bias = ((box[3] * 2) / sres) * 3,
    { f, r, u } = I.F;
  let ny = 0,
    n = 0;
  for (let p = 0; p < res * res; p++) {
    const t = I.tb[p];
    if (t < 0) continue;
    n++;
    const w1 = I.wb[p * 2],
      w2 = I.wb[p * 2 + 1],
      W = [1 - w1 - w2, w1, w2];
    let nx = 0,
      nY = 0,
      nZ = 0,
      cr = 0,
      cg = 0,
      cb = 0,
      ao = 0;
    for (let k = 0; k < 3; k++) {
      const q = g.idx[t + k] * 32,
        w = W[k];
      nx += g.s[q + 12] * w;
      nY += g.s[q + 13] * w;
      nZ += g.s[q + 14] * w;
      cr += g.b[q + 28] * w;
      cg += g.b[q + 29] * w;
      cb += g.b[q + 30] * w;
      ao += g.b[q + 31] * w;
    }
    const l = 1 / (Math.hypot(nx, nY, nZ) || 1);
    nx *= l;
    nY *= l;
    nZ *= l;
    ao /= 255;
    ny += nY;
    const X = ((p % res) + 0.5 - res / 2) / I.sc,
      Y = (res / 2 - ((p / res) | 0) - 0.5) / I.sc,
      Z = I.zb[p];
    const px = r[0] * X + u[0] * Y + f[0] * Z,
      py = r[1] * X + u[1] * Y + f[1] * Z,
      pz = r[2] * X + u[2] * Y + f[2] * Z;
    let li = 0;
    for (let s = 0; s < lights.length; s++) {
      const L = lights[s];
      let vis = 1;
      if (SM) {
        const S = SM[s],
          sx = Math.min(sres - 1, Math.max(0, ((px * S.F.r[0] + py * S.F.r[1] + pz * S.F.r[2]) * S.sc + sres / 2) | 0)),
          sy = Math.min(sres - 1, Math.max(0, (sres / 2 - (px * S.F.u[0] + py * S.F.u[1] + pz * S.F.u[2]) * S.sc) | 0));
        vis = px * L[0] + py * L[1] + pz * L[2] + bias >= S.zb[sy * sres + sx] ? 1 : 0;
      }
      li += Math.max(0, (nx * L[0] + nY * L[1] + nZ * L[2] + wrap) / (1 + wrap)) * (0.35 + 0.65 * vis);
    }
    li =
      (amb * (0.5 + 0.5 * (nY * 0.5 + 0.5)) * ao + (1 - amb) * 1.8 * (li / lights.length) * (0.6 + 0.4 * ao)) / 127.5;
    out[p * 3] = cr * li;
    out[p * 3 + 1] = cg * li;
    out[p * 3 + 2] = cb * li;
  }
  return { img: out, mask: I.tb, n, ny: n ? ny / n : 0, res };
}

export function measure(g, box = boxOf(g), o = {}) {
  const views = o.views || VIEWS,
    sum = [0, 0, 0];
  let n = 0,
    l2 = 0,
    l1 = 0,
    ny = 0,
    tot = 0;
  for (const V of views) {
    const S = shade(g, V, box, o);
    tot += S.res * S.res;
    n += S.n;
    ny += S.ny * S.n;
    for (let p = 0; p < S.mask.length; p++) {
      if (S.mask[p] < 0) continue;
      const a = S.img[p * 3],
        b = S.img[p * 3 + 1],
        c = S.img[p * 3 + 2],
        L = a * 0.21 + b * 0.72 + c * 0.07;
      sum[0] += a;
      sum[1] += b;
      sum[2] += c;
      l1 += L;
      l2 += L * L;
    }
  }
  const m = Math.max(1, n);
  return {
    cov: n / tot,
    lit: sum.map((v) => v / m),
    lum: l1 / m,
    sd: Math.sqrt(Math.max(0, l2 / m - (l1 / m) ** 2)),
    ny: ny / m,
  };
}

export function matchTint(g, ref, box, o = {}) {
  const gain = [1, 1, 1],
    orig = new Uint8Array(g.nv * 3);
  for (let v = 0; v < g.nv; v++) for (let k = 0; k < 3; k++) orig[v * 3 + k] = g.b[v * 32 + 28 + k];
  for (let it = 0; it < 2; it++) {
    const M = measure(g, box, o);
    for (let k = 0; k < 3; k++)
      gain[k] = Math.min(1.6, Math.max(0.6, gain[k] * (ref.lit[k] / Math.max(1e-6, M.lit[k]))));
    for (let v = 0; v < g.nv; v++)
      for (let k = 0; k < 3; k++) g.b[v * 32 + 28 + k] = Math.min(255, Math.round(orig[v * 3 + k] * gain[k]));
  }
  return gain;
}

export function compare(chain, o = {}) {
  const box = o.box || boxOf(chain[0]),
    R = measure(chain[0], box, o);
  return chain.map((g, i) => {
    const M = i ? measure(g, box, o) : R;
    return {
      level: i,
      tris: g.ni / 3,
      cov: +(M.cov / R.cov).toFixed(3),
      lum: +(M.lum / R.lum).toFixed(3),
      contrast: +(M.sd / (R.sd || 1)).toFixed(3),
    };
  });
}
