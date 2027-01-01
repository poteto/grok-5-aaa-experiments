export const GAUSS = [
  [58.95, 7.52, 1.67, 47.1, 50.4],
  [169.66, 0.24, 1, 0, 50.4],
  [38.55, 8.05, 1.67, 47.1, 46],
  [81.54, 6.55, 1.699, 30.1, 46],
  [25.5, 11.41, 1, 0, 36],
  [0, 9.0, 1, 0, 34.2],
  [-28.99, 2.36, 1.603, 38.0, 34],
  [81.54, 12.13, 1.658, 57.3, 40],
  [-40.77, 0.38, 1, 0, 40],
  [874.13, 6.44, 1.717, 48.0, 40],
  [-79.46, 72.228, 1, 0, 40],
];
const STOP = 5;
function build(P, band, stopK) {
  let z = 0;
  return P.map(([R, t, n, v, d], i) => {
    const dn = v ? ((n - 1) / v) * band : 0,
      s = { R, z, n: n + dn, a: (d / 2) * (i === STOP ? stopK : 1) };
    z += t;
    return s;
  }).concat([{ z }]);
}
function ray(S, o, d, clip = true) {
  let [x, y, z] = o,
    [dx, dy, dz] = d,
    n0 = 1;
  for (let i = 0; i < S.length - 1; i++) {
    const s = S[i];
    let t,
      nx = 0,
      ny = 0,
      nz = -1;
    if (!s.R) t = (s.z - z) / dz;
    else {
      const cz = s.z + s.R,
        ox = x,
        oy = y,
        oz = z - cz,
        b = ox * dx + oy * dy + oz * dz,
        c = ox * ox + oy * oy + oz * oz - s.R * s.R,
        q = b * b - c;
      if (q < 0) return null;
      t = s.R > 0 ? -b - Math.sqrt(q) : -b + Math.sqrt(q);
      const k = 1 / s.R;
      nx = (ox + dx * t) * k;
      ny = (oy + dy * t) * k;
      nz = (oz + dz * t) * k;
    }
    x += dx * t;
    y += dy * t;
    z += dz * t;
    if (clip && x * x + y * y > s.a * s.a) return null;
    if (s.n !== n0) {
      const eta = n0 / s.n,
        ci = -(nx * dx + ny * dy + nz * dz),
        k = 1 - eta * eta * (1 - ci * ci);
      if (k < 0) return null;
      const m = eta * ci - Math.sqrt(k);
      dx = eta * dx + m * nx;
      dy = eta * dy + m * ny;
      dz = eta * dz + m * nz;
      n0 = s.n;
    }
  }
  return [x, y, z, dx, dy, dz];
}
const hit = (r, z) => {
  const t = (z - r[2]) / r[5];
  return [r[0] + r[3] * t, r[1] + r[4] * t];
};
export function trace(P = GAUSS, { stopK = 0.8, maxTan = 0.42, n = 9, grid = 22, taps = 16 } = {}) {
  const G = build(P, 0, stopK),
    B = build(P, 0.5, stopK),
    Rd = build(P, -0.5, stopK);
  const a = ray(G, [0, 0.5, -10], [0, 0, 1], false),
    f = -0.5 / (a[4] / a[5]),
    z0 = a[2] - (a[1] / a[4]) * a[5];
  const A = G[0].a,
    zf = z0;
  const bundle = (S, tan, g = grid) => {
    const l = Math.hypot(tan, 1),
      d = [0, tan / l, 1 / l],
      out = [],
      ext = A * 1.3,
      back = 30;
    const cy = -tan * (back + 25);
    for (let j = 0; j < g; j++)
      for (let i = 0; i < g; i++) {
        const px = ((i + 0.5) / g) * 2 - 1,
          py = ((j + 0.5) / g) * 2 - 1;
        const r = ray(S, [px * ext, cy + py * ext, -back], d);
        if (r) out.push(r);
      }
    return out;
  };
  const cen = (L, z) => {
    let x = 0,
      y = 0;
    for (const r of L) {
      const h = hit(r, z);
      x += h[0];
      y += h[1];
    }
    return [x / L.length, y / L.length];
  };
  const spread = (L, z) => {
    const c = cen(L, z);
    let s = 0;
    for (const r of L) {
      const h = hit(r, z);
      s += (h[0] - c[0]) ** 2 + (h[1] - c[1]) ** 2;
    }
    return Math.sqrt(s / L.length);
  };
  const best = (L) => {
    let lo = zf - 4,
      hi = zf + 4;
    for (let i = 0; i < 24; i++) {
      const m1 = lo + (hi - lo) / 3,
        m2 = hi - (hi - lo) / 3;
      if (spread(L, m1) < spread(L, m2)) hi = m2;
      else lo = m1;
    }
    return (lo + hi) / 2;
  };
  const L0 = bundle(G, 0),
    zb = best(L0),
    rows = [];
  let shape = null;
  for (let i = 0; i < n; i++) {
    const tan = (maxTan * i) / (n - 1),
      L = i ? bundle(G, tan) : L0;
    if (L.length < 8) {
      rows.push({ ...rows[rows.length - 1], tan });
      continue;
    }
    const c = cen(L, zb),
      zc = best(L),
      ideal = f * tan;
    const Lb = bundle(B, tan, 12),
      Lr = bundle(Rd, tan, 12);
    const ca = Lb.length && Lr.length ? (cen(Lb, zb)[1] - cen(Lr, zb)[1]) / f : 0;
    const zd = zb - 6,
      cd = cen(L, zd);
    let sx = 0,
      sy = 0;
    const H = L.map((r) => {
      const h = hit(r, zd);
      return [h[0] - cd[0], h[1] - cd[1]];
    });
    for (const h of H) {
      sx += h[0] * h[0];
      sy += h[1] * h[1];
    }
    sx = Math.sqrt(sx / H.length);
    sy = Math.sqrt(sy / H.length);
    rows.push({
      tan,
      pass: L.length / L0.length / (1 + tan * tan) ** 1.0,
      dist: i ? c[1] / ideal - 1 : 0,
      curv: (zc - zb) / f,
      ca,
      spot: spread(L, zb) / f,
      squash: sy / sx,
    });
    const rr = H.map((h) => Math.hypot(h[0], h[1])),
      mx = Math.max(...rr);
    if (i === 0) shape = { r0: sx * Math.SQRT2, bins: [0, 0, 0, 0] };
    if (i === 0) for (const v of rr) shape.bins[Math.min(3, Math.floor((v / mx) ** 2 * 4))] += 4 / rr.length;
    if (i === Math.round((n - 1) * 0.7)) shape.off = H.map((h) => [h[0] / shape.r0, h[1] / shape.r0]);
    if (i === 0) shape.on = H.map((h) => [h[0] / shape.r0, h[1] / shape.r0]);
  }
  return { f, zf: zb, rows, shape, maxTan, taps, ghosts: ghosts(G, f, zb) };
}
export function look(T, key, tan) {
  const u = Math.min(Math.max(tan / T.maxTan, 0), 1) * (T.rows.length - 1),
    i = Math.min(Math.floor(u), T.rows.length - 2),
    k = u - i;
  return T.rows[i][key] + (T.rows[i + 1][key] - T.rows[i][key]) * k;
}
function ghosts(S, f, zb) {
  const N = S.length - 1,
    nAt = (i) => (i < 0 ? 1 : S[i].n),
    out = [];
  const run = (y, u, i, j) => {
    let z = S[0].z,
      n = 1;
    const go = (k) => {
      y += u * (S[k].z - z);
      z = S[k].z;
    };
    const pass = (k, n2) => {
      go(k);
      const c = S[k].R ? 1 / S[k].R : 0;
      u = (n * u - y * c * (n2 - n)) / n2;
      n = n2;
    };
    const back = (k) => {
      go(k);
      const c = S[k].R ? 1 / S[k].R : 0;
      u = -u - 2 * y * c;
    };
    for (let k = 0; k < i; k++) pass(k, nAt(k));
    back(i);
    for (let k = i - 1; k > j; k--) pass(k, nAt(k - 1));
    back(j);
    for (let k = j + 1; k < N; k++) pass(k, nAt(k));
    return y + u * (zb - z);
  };
  for (let i = 1; i < N; i++)
    for (let j = 0; j < i; j++) {
      if (!S[i].R || !S[j].R || Math.abs(nAt(i) - nAt(i - 1)) < 0.3 || Math.abs(nAt(j) - nAt(j - 1)) < 0.3) continue;
      const t = 0.1,
        sc = run(0, t, i, j) / (f * t),
        blur = Math.abs(run(8, 0, i, j));
      if (Number.isFinite(sc) && Math.abs(sc) > 0.3 && Math.abs(sc) < 2.5 && blur < 25) out.push({ sc, blur });
    }
  return out.sort((a, b) => a.blur - b.blur).slice(0, 3);
}
