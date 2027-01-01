const TS = 10;
export const tuftArea = (d, o) =>
  (2 * Math.sqrt(d[o + 3] * d[o + 3] + d[o + 4] * d[o + 4] + d[o + 5] * d[o + 5]) + 1.6 * d[o + 6]) * 2 * d[o + 6];
export const opacity = (sp) => (sp === 'larch' ? 0.6 : 0.9) * 1.2;

function nth(a, n, k) {
  let lo = 0,
    hi = n - 1;
  while (lo < hi) {
    const p = a[(lo + hi) >> 1];
    let i = lo,
      j = hi;
    while (i <= j) {
      while (a[i] < p) i++;
      while (a[j] > p) j--;
      if (i <= j) {
        const t = a[i];
        a[i] = a[j];
        a[j] = t;
        i++;
        j--;
      }
    }
    if (k <= j) hi = j;
    else if (k >= i) lo = i;
    else break;
  }
  return a[k];
}
export { nth };

export function widthOf(d, n, H, f0 = 0, cx = 0, cz = 0) {
  const st = Math.max(1, ((n - f0) / 6000) | 0),
    cap = Math.ceil((n - f0) / st) + 1,
    sec = Array.from({ length: 8 }, () => new Float32Array(cap)),
    cnt = new Int32Array(8);
  for (let i = f0; i < n; i += st) {
    const o = i * TS;
    if (d[o + 8]) continue;
    const x = d[o] - cx,
      z = d[o + 2] - cz,
      k = ((((Math.atan2(z, x) + Math.PI) / 6.2832) * 8) | 0) & 7;
    sec[k][cnt[k]++] = Math.sqrt(x * x + z * z);
  }
  let s = 0,
    c = 0;
  for (let k = 0; k < 8; k++) {
    if (cnt[k] < 5) continue;
    const r = nth(sec[k], cnt[k], Math.floor(cnt[k] * 0.98));
    s += r * r;
    c++;
  }
  return c ? (2 * Math.sqrt(s / c)) / H : 0;
}

export function project(d, n, H, k, f0 = 0, GR = 128, views = 2, stride = 1) {
  const sc = GR / H,
    GW = Math.ceil(GR * 1.2),
    GH = Math.ceil(GR * 1.1),
    band = Math.max(2, GR >> 5),
    NB = Math.ceil(GH / band);
  const out = { GR, GW, GH, band, NB, views: [] };
  for (let v = 0; v < views; v++) {
    const G = new Float32Array(GW * GH),
      cap = Math.ceil((n - f0) / stride / 2) + 2,
      xs = new Float32Array(cap),
      xb = new Uint16Array(cap),
      xc = new Int32Array(NB + 1);
    let nx = 0;
    const a = (v * Math.PI) / views,
      ca = Math.cos(a),
      sa = Math.sin(a);
    let odd = 0;
    for (let i = f0; i < n; i += stride) {
      const o = i * TS;
      if (d[o + 8]) continue;
      const x = (d[o] * ca + d[o + 2] * sa) * sc + GW / 2,
        y = d[o + 1] * sc;
      const ax = (d[o + 3] * ca + d[o + 5] * sa) * sc,
        ay = d[o + 4] * sc,
        e = tuftArea(d, o) * k * sc * sc * 0.5 * stride;
      if (y >= 0 && y < GH && (odd ^= 1)) {
        const b = (y / band) | 0;
        xs[nx] = x;
        xb[nx++] = b;
        xc[b + 1]++;
      }
      for (let s = -0.5; s <= 0.5; s += 1) {
        const fx = x + ax * s,
          fy = y + ay * s,
          ix = fx | 0,
          iy = fy | 0;
        if (ix < 0 || iy < 0 || ix >= GW - 1 || iy >= GH - 1) continue;
        const tx = fx - ix,
          ty = fy - iy,
          q = iy * GW + ix;
        G[q] += e * (1 - tx) * (1 - ty);
        G[q + 1] += e * tx * (1 - ty);
        G[q + GW] += e * (1 - tx) * ty;
        G[q + GW + 1] += e * tx * ty;
      }
    }
    const box = [];
    for (let b = 0; b < NB; b++) xc[b + 1] += xc[b];
    const fill = xc.slice(0, NB),
      sorted = new Float32Array(nx);
    for (let i = 0; i < nx; i++) sorted[fill[xb[i]]++] = xs[i];
    for (let b = 0; b < NB; b++) {
      const m = xc[b + 1] - xc[b];
      if (m < Math.max(6, 12 / stride)) continue;
      const l = sorted.subarray(xc[b], xc[b + 1]);
      const a0 = nth(l, m, (m * 0.03) | 0),
        a1 = nth(l, m, (m * 0.97) | 0),
        w = a1 - a0;
      if (w > GR * 0.05)
        box.push([b * band, Math.max(0, Math.round(a0 + w * 0.15)), Math.min(GW, Math.round(a1 - w * 0.15))]);
    }
    out.views.push({ G, box });
  }
  return out;
}
export function coverOf(P, s = 1) {
  let c = 0,
    n = 0;
  for (const { G, box } of P.views)
    for (const [y0, a, b] of box)
      for (let y = y0; y < Math.min(P.GH, y0 + P.band); y++) {
        n += Math.max(0, b - a);
        for (let x = a, q = y * P.GW + a; x < b; x++, q++) {
          const v = G[q] * s;
          if (v > 0) c += v > 7 ? 1 : 1 - Math.exp(-v);
        }
      }
  return n ? c / n : 0;
}
export function silOf(P, s = 1) {
  let c = 0;
  for (const { G } of P.views)
    for (let i = 0; i < G.length; i++) {
      const v = G[i] * s;
      if (v > 0) c += v > 7 ? 1 : 1 - Math.exp(-v);
    }
  return c / P.views.length / (P.GR * P.GR);
}

export function measure(T) {
  const { d, n, H } = T;
  let A = 0,
    y0 = 1e9,
    y1 = -1e9;
  const ys = [];
  const st = Math.max(1, (n / 4000) | 0);
  for (let i = 0; i < n; i += st) if (!d[i * TS + 8]) ys.push(d[i * TS + 1]);
  if (ys.length < 20) return { width: 0, cr: 0, thirds: [0, 0, 0], cover: 0, sil: 0, area: 0 };
  ys.sort((a, b) => a - b);
  y0 = ys[Math.floor(ys.length * 0.01)];
  y1 = Math.max(H, ys[ys.length - 1]);
  const th = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const o = i * TS;
    if (d[o + 8]) continue;
    const a = tuftArea(d, o);
    A += a;
    th[Math.max(0, Math.min(2, (((d[o + 1] - y0) / (y1 - y0)) * 3) | 0))] += a;
  }
  const p = project(d, n, H, opacity(T.sp), 0, 128, 4);
  return {
    width: widthOf(d, n, H),
    cr: (H - Math.max(0, y0)) / H,
    thirds: th.map((t) => t / A),
    cover: coverOf(p),
    sil: silOf(p),
    area: A / (H * H),
  };
}

export function outlineOf(d, n, H, f0 = 0, cx = null) {
  const ys = [],
    st = Math.max(1, ((n - f0) / 2500) | 0);
  for (let i = f0; i < n; i += st) if (!d[i * TS + 8]) ys.push(d[i * TS + 1] / H);
  if (ys.length < 20) return 0;
  ys.sort((a, b) => a - b);
  const y0 = Math.min(0.8, Math.max(0, ys[(ys.length * 0.01) | 0])),
    y1 = Math.min(1.3, Math.max(y0 + 0.15, ys[Math.min(ys.length - 1, (ys.length * 0.998) | 0)]));
  const NB = 24,
    span = y1 - y0,
    m2 = new Float64Array(NB * 2),
    C = new Float64Array(NB * 2);
  if (cx)
    for (let b = 0; b < NB; b++) {
      const c = cx((y0 + ((b + 0.5) / NB) * span) * H);
      C[b * 2] = c[0];
      C[b * 2 + 1] = c[1];
    }
  for (let i = f0; i < n; i++) {
    const o = i * TS;
    if (d[o + 8]) continue;
    const b = Math.min(NB - 1, Math.max(0, (((d[o + 1] / H - y0) / span) * NB) | 0)),
      dx = (d[o] - C[b * 2]) / H,
      dz = (d[o + 2] - C[b * 2 + 1]) / H,
      a = tuftArea(d, o);
    m2[b * 2] += (dx * dx + dz * dz) * a;
    m2[b * 2 + 1] += a;
  }
  const raw = new Float64Array(NB);
  for (let b = 0; b < NB; b++) raw[b] = m2[b * 2 + 1] > 0 ? Math.sqrt(m2[b * 2] / m2[b * 2 + 1]) * 1.45 : 0;
  let s = 0;
  for (let b = 0; b < NB; b++)
    s +=
      (2 * Math.max(0.015, 0.5 * raw[b] + 0.25 * (raw[Math.max(0, b - 1)] + raw[Math.min(NB - 1, b + 1)])) * span) / NB;
  return s;
}
