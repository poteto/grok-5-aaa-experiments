import { clamp, sstep, vnoise, fbm } from './common.js';

const axes = (s) => {
  const x = s.fwdX ?? 1,
    z = s.fwdZ ?? 0,
    l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
};

export function clawBase(c) {
  const l = Math.hypot(c.f + 0.4, c.r) || 1,
    m = (c.length || 0.3) * (c.tip && c.length < 0.45 ? 0.55 : c.tip ? 0.65 : 1);
  return [c.f - ((c.f + 0.4) / l) * m, c.r - (c.r / l) * m];
}
export function footClaws(s) {
  if (Array.isArray(s.claws)) {
    const c = s.claws.filter((c) => Number.isFinite(c?.f) && Number.isFinite(c?.r)).slice(0, 6);
    if (c.length) {
      const m = c.reduce((a, c) => a + c.r, 0) / c.length,
        sp = c.length > 3 ? 1.18 : 1.06;
      return c.map((c) => ({ f: c.f, r: m + (c.r - m) * sp, length: c.length || 0.3, tip: true }));
    }
  }
  const g = 1 + 0.08 * (s.spread || 0),
    A = (s.halfLength || 0.8) * g,
    B = (s.halfWidth || 0.6) * g,
    sd = s.side || 1;
  if (s.kind === 'knuckle')
    return [
      { f: 1.3 * A, r: -0.8 * B * sd, length: 0.55 * A },
      { f: 1.25 * A, r: 0.25 * B * sd, length: 0.4 * A },
    ];
  return [
    [1.12, -1.05, 1.05],
    [1.42, -0.08, 1.12],
    [1.18, 0.95, 0.98],
  ].map(([f, r, w]) => ({ f: f * A, r: r * B * sd, length: 0.32 * A, w }));
}

export function footprint(s) {
  const kind = s.kind || 'pad',
    [fx, fz] = axes(s),
    out = [];
  const L = (f0, r0, f1, r1, ra, rb, d, da = d, c = 0) =>
    out.push([
      s.x + fx * f0 - fz * r0,
      s.z + fz * f0 + fx * r0,
      s.x + fx * f1 - fz * r1,
      s.z + fz * f1 + fx * r1,
      ra,
      rb,
      da,
      d,
      c,
    ]);
  const g = 1 + 0.08 * (s.spread || 0),
    A = (s.halfLength || s.r || 0.8) * g,
    B = (s.halfWidth || s.r || A * 0.8) * g,
    sd = s.side || 1;
  if (kind === 'capsule' || kind === 'claw') {
    const r = s.r || s.halfWidth || (kind === 'claw' ? 0.08 : 0.3),
      two = s.x2 != null && s.z2 != null,
      h = s.halfLength || r;
    L(-h, 0, h, 0, r, s.r2 ?? r, s.d1 ?? 1, s.d0 ?? 1, kind === 'claw' ? 1 : 0);
    if (two) out[0].splice(0, 4, s.x, s.z, s.x2, s.z2);
    return out;
  }
  if (kind === 'ellipse') {
    const m = Math.min(A, B),
      e = Math.abs(A - B);
    L(A > B ? -e : 0, A > B ? 0 : -e, A > B ? e : 0, A > B ? 0 : e, m, m, 1);
    return out;
  }
  const claws = footClaws(s),
    k = clamp(Math.sqrt((A * B) / 0.8), 0.7, 1.3);
  const gash = (c, ext, w) => {
    const q = clawBase(c),
      l = Math.hypot(c.f - q[0], c.r - q[1]) || 1,
      u = (c.f - q[0]) / l,
      v = (c.r - q[1]) / l;
    const mf = c.f + u * ext * 0.5,
      mr = c.r + v * ext * 0.5;
    L(q[0], q[1], mf, mr, w * 0.7, w, 1.7, 0.6, 1);
    L(mf, mr, c.f + u * ext * 1.5, c.r + v * ext * 1.5, w, w * 0.5, 0.6, 1.7, 1);
  };
  if (kind === 'knuckle') {
    L(-0.35 * A, -0.1 * B * sd, 0.15 * A, 0.05 * B * sd, 0.68 * B, 0.78 * B, 1);
    L(0.4 * A, -0.55 * B, 0.45 * A, -0.45 * B, 0.4 * B, 0.4 * B, 0.95);
    L(0.35 * A, 0.45 * B, 0.4 * A, 0.55 * B, 0.45 * B, 0.45 * B, 1.05);
    for (const c of claws) {
      const q = clawBase(c),
        f0 = 0.3 * A,
        r0 = c.r * 0.55;
      if (Math.hypot(q[0] - f0, q[1] - r0) > 0.2) L(f0, r0, q[0], q[1], 0.14, 0.11, 0.7, 0.8);
      gash(c, 0.22, 0.12);
    }
    return out;
  }
  const fr = Math.max(...claws.map((c) => c.f)),
    span = clamp(fr + A, 1.2 * A, 3 * A),
    cr = claws.reduce((a, c) => a + c.r, 0) / claws.length;
  const rs = claws.map((c) => c.r),
    wid = Math.max(...rs) - Math.min(...rs),
    mid = (Math.max(...rs) + Math.min(...rs)) / 2;
  const gap = rs.length > 1 ? clamp(wid / (rs.length - 1) + (s.claws ? 0.05 : 0.1), 0.35, 0.9 * B) : 0.8 * B,
    tight = claws.length > 3;
  const pw = clamp(0.45 * wid + 0.15 * B, 0.6 * B, tight ? 0.8 * B : 1.0 * B),
    sh = tight ? 0.12 : 0,
    at = (u) => fr - span * (1 - u) - sh * span,
    tr = clamp(gap * 0.36, 0.14, 0.28);
  L(at(0.16), cr * 0.3 + 0.06 * B * sd, at(0.3), cr * 0.5, 0.4 * pw, 0.5 * pw, 1.0, 0.9);
  L(at(0.36), cr * 0.6 - 0.45 * pw * sd, at(0.33), cr * 0.6 + 0.4 * pw * sd, 0.4 * pw, 0.37 * pw, 0.95, 1.06);
  for (const c of claws) {
    const q = clawBase(c),
      r0 = tr * (c.w || 1),
      f0 = Math.min(at(0.38), q[0] - 0.15),
      s0 = cr * 0.6 + (c.r - mid) * 0.62;
    const l = Math.hypot(c.f - q[0], c.r - q[1]) || 1,
      e0 = q[0] - ((c.f - q[0]) / l) * r0 * 0.9,
      e1 = q[1] - ((c.r - q[1]) / l) * r0 * 0.9;
    const m0 = f0 + (e0 - f0) * 0.55,
      m1 = s0 + (e1 - s0) * 0.6;
    L(f0, s0, m0, m1, r0 * 0.95, r0 * 0.78, 0.85, 0.95, tight ? 2 : 0);
    L(m0, m1, e0, e1, r0 * 0.78, r0, 1.06, 0.85, tight ? 2 : 0);
    gash(c, 0.22 * k, 0.12 * k);
  }
  return out;
}

export function granular({
  center = [0, 0],
  size = 32,
  n = 256,
  height,
  depth = 0.25,
  repose = 0.6,
  density = 900,
  compress = 0.4,
  stiffness,
  maxSink = 0.24,
  threshold = 6,
  seed = 1,
  top = 0.3,
  bite = 0,
} = {}) {
  const N = n * n,
    cell = size / n,
    kgm = cell * cell * density,
    x0 = center[0] - size / 2 + cell / 2,
    z0 = center[1] - size / 2 + cell / 2;
  const K = stiffness > 0 ? stiffness : 1e5,
    C = clamp(compress, 0, 0.9),
    tanR = Math.tan(clamp(repose, 0.2, 1.3)),
    TOP = top;
  const F32 = () => new Float32Array(N),
    H = F32(),
    D = F32(),
    LO = F32(),
    HI = F32(),
    dh = F32(),
    cmp = F32(),
    dis = F32(),
    scr = F32();
  const fade = new Float32Array(n),
    ox = (seed * 37.3) % 500,
    oz = (seed * 91.7) % 500;
  for (let i = 0; i < n; i++) fade[i] = sstep(0.5, Math.max(2, n * 0.06), Math.min(i, n - 1 - i));
  const edge = (i, j) => Math.min(fade[i], fade[j]);
  for (let c = 0; c < N; c++) {
    const h = typeof height === 'number' ? height : height?.[c],
      d = typeof depth === 'number' ? depth : depth?.[c],
      e = edge(c % n, (c / n) | 0);
    H[c] = Number.isFinite(h) ? h : 0;
    D[c] = d > 0 && d < 1e3 ? d : 0;
    LO[c] = -D[c] * e;
    HI[c] = TOP * e;
  }
  const set = (c, v) => {
    const b = dh[c];
    dh[c] = v < LO[c] ? LO[c] : v > HI[c] ? HI[c] : v;
    return dh[c] - b;
  };
  const ci = (x) => (x - x0) / cell,
    cj = (z) => (z - z0) / cell;
  const at = (x, z) => clamp(Math.round(cj(z)), 0, n - 1) * n + clamp(Math.round(ci(x)), 0, n - 1);
  const inside = (x, z, m = 0) => x > x0 - m && z > z0 - m && x < x0 + size + m && z < z0 + size + m;
  const box = (xa, za, xb, zb) => [
    Math.max(0, Math.floor(ci(xa))),
    Math.max(0, Math.floor(cj(za))),
    Math.min(n - 1, Math.ceil(ci(xb))),
    Math.min(n - 1, Math.ceil(cj(zb))),
  ];
  const TL = 16,
    nt = Math.ceil(n / TL),
    tiles = new Uint8Array(nt * nt);
  let anyT = false;
  const touch = ([a, b, c, d]) => {
    anyT = true;
    for (let y = Math.max(0, (b - 2) >> 4); y <= Math.min(nt - 1, (d + 2) >> 4); y++)
      for (let x = Math.max(0, (a - 2) >> 4); x <= Math.min(nt - 1, (c + 2) >> 4); x++) tiles[y * nt + x] = 8;
  };
  const lump = (x, z) => vnoise(x * 1.25 + ox, z * 1.25 + oz) + 0.5 * vnoise(x * 2.4 + oz, z * 2.4 + ox);
  const limitAt = (d) => {
    const f = clamp(0.98 - 1.2 * d + 0.2 * (C - 0.4), 0.6, 0.86);
    return Math.min(maxSink, d * (f + (0.92 - f) * bite));
  };
  const sinkFor = (p, d, pack = 0) => {
    const L = limitAt(d),
      k = K * (1 + 0.08 * pack) ** 4.5;
    return L > 1e-4 && p > 0 ? L * (1 - Math.exp(-p / (k * L))) : 0;
  };
  const heap = (c, v, amt = 1) => {
    if (!(v > 0)) return;
    const room = clamp((HI[c] - dh[c]) / 0.12),
      a = set(c, dh[c] + v * Math.max(room, 0.05));
    const t = 1 - Math.exp(-a * 20 * amt);
    dis[c] += (1 - dis[c]) * t;
    cmp[c] *= 1 - t;
    scr[c] *= 1 - t;
  };
  let W4 = [
    new Float32Array(1024),
    new Float32Array(1024),
    new Float32Array(1024),
    new Float32Array(1024),
    new Float32Array(1024),
  ];
  function press(s, force = [0, 0, 0]) {
    const res = { sink: 0, displacedKg: 0 };
    if (!s || !Number.isFinite(s.x) || !Number.isFinite(s.z)) return res;
    const lobes = s.lobes || footprint(s);
    if (!lobes.length) return res;
    const hull = s.hull ?? (!s.lobes && (!s.kind || s.kind === 'pad' || s.kind === 'knuckle'));
    const F = typeof force === 'number' ? [0, -force, 0] : force || [0, 0, 0];
    const Nf = Math.max(0, -(F[1] || 0)),
      Tx = F[0] || 0,
      Tz = F[2] || 0,
      T = Math.hypot(Tx, Tz),
      ux = T > 1e-6 ? Tx / T : 0,
      uz = T > 1e-6 ? Tz / T : 0;
    let xa = 1e9,
      za = 1e9,
      xb = -1e9,
      zb = -1e9,
      A = 0,
      R = 0,
      dm = 0,
      hm = 0,
      pk = 0;
    for (const l of lobes) {
      const r = Math.max(l[4], l[5]),
        c = at((l[0] + l[2]) / 2, (l[1] + l[3]) / 2);
      R = Math.max(R, r);
      dm += D[c] / lobes.length;
      hm += H[c] / lobes.length;
      pk += cmp[c] / lobes.length;
      xa = Math.min(xa, Math.min(l[0], l[2]) - r);
      xb = Math.max(xb, Math.max(l[0], l[2]) + r);
      za = Math.min(za, Math.min(l[1], l[3]) - r);
      zb = Math.max(zb, Math.max(l[1], l[3]) + r);
      A += ((l[4] + l[5]) * Math.hypot(l[2] - l[0], l[3] - l[1]) + 1.57 * (l[4] ** 2 + l[5] ** 2)) * (hull ? 0.65 : 1);
    }
    const mx = (xa + xb) / 2,
      mz = (za + zb) / 2,
      ext = Math.max(0.3, 0.5 * Math.max(xb - xa, zb - za));
    if (!inside(mx, mz, 1 + 2 * ext)) return res;
    const sink = (res.sink =
      s.sink != null
        ? Math.max(0, Math.min(s.sink, limitAt(dm) * 1.1))
        : sinkFor(Nf / Math.max(A, 0.02), dm, 0.5 * pk));
    const gouge = clamp(s.gouge || 0),
      ratio = T / (Nf + (s.sink != null ? 1e-3 : 500));
    const tilt = hull ? clamp(ratio, 0, 0.6) * 0.5 : 0,
      bias = clamp(ratio * 2.2 + 0.5 * gouge);
    const wall = Math.max(2.3 * cell, sink * (gouge ? 1.6 : 1.2)),
      W = Math.max(4 * cell, clamp(sink * 3.4 + R * 0.5, 0.3, 0.8)) * 1.25;
    const B4 = box(xa - W - wall, za - W - wall, xb + W + wall, zb + W + wall),
      [i0, j0, i1, j1] = B4,
      w = i1 - i0 + 1,
      h = j1 - j0 + 1,
      M = w * h;
    if (w <= 0 || h <= 0) return res;
    if (W4[0].length < M) W4 = W4.map(() => new Float32Array(M * 2));
    const [cut, cov, sd, nrm] = W4;
    cut.fill(0, 0, M);
    cov.fill(0, 0, M);
    sd.fill(9, 0, M);
    nrm.fill(0, 0, M);
    const sm = hull ? 0.5 * ext : 0.15;
    const acc = W4[4];
    acc.fill(0, 0, M);
    for (const l of lobes) {
      const claw = l[8] === 1 ? 1 : 0,
        soft = l[8] === 2,
        wl = claw
          ? clamp(sink * 1.4, 2.4 * cell, Math.max(2.8 * cell, 0.24))
          : soft
            ? Math.max(wall, 2.3 * cell)
            : wall;
      const ex = l[2] - l[0],
        ez = l[3] - l[1],
        ll = Math.max(1e-9, ex * ex + ez * ez),
        pad = Math.max(l[4], l[5]) + W + wl;
      const a0 = Math.max(i0, Math.floor(ci(Math.min(l[0], l[2]) - pad))),
        a1 = Math.min(i1, Math.ceil(ci(Math.max(l[0], l[2]) + pad)));
      const b0 = Math.max(j0, Math.floor(cj(Math.min(l[1], l[3]) - pad))),
        b1 = Math.min(j1, Math.ceil(cj(Math.max(l[1], l[3]) + pad)));
      for (let j = b0; j <= b1; j++)
        for (let i = a0; i <= a1; i++) {
          const X = x0 + i * cell - l[0],
            Z = z0 + j * cell - l[1];
          let u = (X * ex + Z * ez) / ll;
          u = u < 0 ? 0 : u > 1 ? 1 : u;
          const px = X - ex * u,
            pz = Z - ez * u,
            r = l[4] + (l[5] - l[4]) * u,
            dist = Math.sqrt(px * px + pz * pz),
            s1 = dist - r;
          if (s1 > W + wl) continue;
          const m = (j - j0) * w + i - i0,
            inner = claw ? Math.min(r, wl * 0.5) : soft ? Math.min(wl * 0.6, r * 0.8) : Math.min(wl * 0.6, r * 0.8),
            outer = Math.min(wl - inner, claw ? 1.5 * cell + 0.04 : soft ? Math.max(cell, 0.75 * wl) : wl),
            W_ = inner + outer;
          let t = (outer - s1) / W_;
          if (t > 0) {
            t = t > 1 ? 1 : t;
            const e = t * t * (3 - 2 * t),
              q = Math.min(1, dist / (r + outer));
            const f = e * (l[6] + (l[7] - l[6]) * u) * (1 - 0.2 * q * q);
            const kk = soft ? 0.2 : 0.12,
              o = Math.max(0, kk - Math.abs(f - cut[m]));
            cut[m] =
              cut[m] > 0
                ? Math.max(f, cut[m]) + ((o * o) / (4 * kk)) * Math.min(1, Math.min(f, cut[m]) * (soft ? 4 : 10))
                : f;
            if (e > cov[m]) cov[m] = e;
          }
          const s2 = s1 - outer * 0.5;
          if (s2 < sd[m]) {
            sd[m] = s2;
            nrm[m] = (px * ux + pz * uz) / (dist + 1e-6);
          }
          if (hull) acc[m] += Math.exp(-Math.max(s2 - (claw ? 0.1 : 0), -0.2) / sm);
        }
    }
    const brk = clamp(s.broken ?? (hull ? 0.7 : 0.25)),
      ph = s.phase ?? ox;
    let V = 0,
      ws = 0;
    const ref = Math.max(0.05, Math.min(0.11, 0.55 * limitAt(dm)));
    const rim = acc;
    const hs = (m) => -sm * Math.log(acc[m] + 1e-9);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const m = j * w + i,
          c = (j + j0) * n + i + i0,
          X = x0 + (i + i0) * cell,
          Z = z0 + (j + j0) * cell;
        const along = clamp(((X - mx) * ux + (Z - mz) * uz) / ext, -1, 1),
          e = cov[m],
          d1 = sd[m];
        const hd = hull ? Math.max(hs(m), d1) : d1;
        rim[m] = 0;
        const lv = hull ? clamp((hm - H[c]) * 0.3, -0.03, 0.03) * e : 0;
        const floor = -sink * cut[m] * (1 + tilt * along) + lv + Math.max(0, d1) * 1.5;
        cov[m] = floor;
        if (sink > 0 && floor < dh[c]) {
          const lo = Math.max(floor, -Math.min(D[c], Math.min(D[c] * 0.9, limitAt(D[c]) * 1.2))),
            k = lo < dh[c] ? -set(c, lo) : 0;
          if (k > 0 || e > 0) {
            V += k;
            const pack = sstep(0, 1, -dh[c] / ref) * sstep(0.1, 0.8, e);
            if (gouge > 0) {
              const g = gouge * sstep(0, 0.04, k + 0.2 * Math.max(0, -dh[c])) * e;
              cmp[c] = Math.min(Math.max(cmp[c], pack * (1 - gouge)), Math.max(cmp[c] * (1 - g), pack * (1 - gouge)));
              dis[c] = Math.max(dis[c], g);
            } else {
              cmp[c] = Math.max(cmp[c], pack);
              dis[c] *= 1 - pack * sstep(0, 0.02, k);
              dis[c] = Math.max(dis[c], 0.35 * Math.sin(Math.PI * e) * sstep(0, 0.03, k));
            }
            scr[c] *= 1 - pack * sstep(0, 0.02, k);
          }
        } else if (D[c] <= 0.005 && sink === 0 && Nf > 0) dis[c] = Math.max(dis[c], 0.3 * e * edge(i + i0, j + j0));
        if (sink <= 0 || d1 > W + wall || d1 > 8) continue;
        const out = hull
          ? clamp(((X - mx) * ux + (Z - mz) * uz) / (Math.hypot(X - mx, Z - mz) + 0.2), -0.5, 1)
          : nrm[m];
        const nz = lump(X, Z),
          wr = (W / 1.25) * (0.85 + 0.25 * bias * (hull ? along : nrm[m]) + 0.12 * nz);
        const v = (hd + 0.25 * wall) / wr;
        if (v <= 0 || v >= 1) continue;
        let q = Math.sin(Math.PI * v);
        q *= q;
        q *=
          (1 - sstep(0.15, 0.6, e)) *
          clamp(1 + 1.5 * bias * (hull ? 0.6 * out + 0.4 * along : nrm[m]), 0.2, 2.6) *
          Math.max(0.35, 1 + 0.55 * nz) *
          clamp(0.3 + D[c] * 8);
        if (brk > 0) {
          const dx = X - mx,
            dz = Z - mz,
            dl = Math.hypot(dx, dz) + 1e-6;
          q *=
            1 -
            brk +
            brk *
              (hull
                ? 1.6 * sstep(-0.25, 0.35, vnoise(ph + (2.2 * dx) / dl, 5.5 + (2.2 * dz) / dl) + 0.6 * along * bias)
                : clamp(0.8 + 1.5 * nz, 0.1, 1.6));
        }
        rim[m] = q;
        ws += q;
      }
    res.displacedKg = V * kgm;
    const spoil = V * (1 - C * (1 - gouge)) * (s.spoil ?? 1);
    if (spoil > 1e-7 && ws > 0)
      for (let m = 0; m < M; m++)
        if (rim[m] > 0) {
          const c = (((m / w) | 0) + j0) * n + (m % w) + i0;
          heap(c, Math.min((spoil * rim[m]) / ws, 0.12, Math.max(0, cov[m] - dh[c])));
        }
    if (V > 1e-6) touch(B4);
    return res;
  }
  function fan(x, z, dirX, dirZ, length, width, kg) {
    const l = Math.hypot(dirX, dirZ);
    if (!(kg > 0) || l < 1e-9 || !inside(x, z, length)) return;
    const ux = dirX / l,
      uz = dirZ / l,
      Lf = Math.max(length, 4 * cell),
      Wd = Math.max(width, 2 * cell),
      far = Lf * 1.35,
      broad = Wd + 0.9 * Lf,
      ph = x * 1.7 + z * 2.9 + ox;
    const B4 = [Math.min(x - Wd, x + ux * far - broad), Math.min(z - Wd, z + uz * far - broad)].map((v) => v - 0.5);
    const Bx = box(
      B4[0],
      B4[1],
      Math.max(x + Wd, x + ux * far + broad) + 0.5,
      Math.max(z + Wd, z + uz * far + broad) + 0.5,
    );
    const [i0, j0, i1, j1] = Bx,
      w = i1 - i0 + 1,
      M = w * (j1 - j0 + 1);
    if (w <= 0 || M <= 0) return;
    const wt = new Float32Array(M);
    let ws = 0;
    for (let m = 0; m < M; m++) {
      const i = i0 + (m % w),
        j = j0 + ((m / w) | 0),
        X = x0 + i * cell - x,
        Z = z0 + j * cell - z,
        a = X * ux + Z * uz,
        b = Z * ux - X * uz;
      if (a < -0.4) continue;
      const hw = Wd + 0.45 * Math.max(0, a),
        v = b / hw;
      if (Math.abs(v) > 1.3) continue;
      const jet = vnoise(v * 2.2 + ph, 3.3) + 0.4 * vnoise(v * 4.5 + ph, 8.1),
        reach = Lf * (0.95 + 0.35 * jet) * (1 - 0.35 * v * v);
      const u = (a + 0.35) / (reach + 0.35);
      if (u >= 1) continue;
      const c = j * n + i,
        q =
          sstep(0, 0.28, u) *
          (1 - u) ** 1.2 *
          (1 - sstep(0.45, 1.25, Math.abs(v))) *
          (0.8 + 0.45 * jet) *
          Math.max(0.4, 1 + 0.4 * lump(X + x, Z + z));
      wt[m] = q * (1 - 0.7 * cmp[c]);
      ws += wt[m];
    }
    if (ws > 0)
      for (let m = 0; m < M; m++)
        if (wt[m] > 0) heap(j0 * n + ((m / w) | 0) * n + i0 + (m % w), ((kg / kgm) * wt[m]) / ws, 1.6);
    touch(Bx);
  }
  function mound(ax, az, bx, bz, ra, rb, kg, cap = 0.22) {
    if (!(kg > 0) || !inside(ax, az, 2)) return;
    ra = Math.max(ra, 2 * cell);
    rb = Math.max(rb, 1.8 * cell);
    const ex = bx - ax,
      ez = bz - az,
      ll = Math.max(1e-9, ex * ex + ez * ez),
      R = Math.max(ra, rb) * 1.4;
    const B4 = box(Math.min(ax, bx) - R, Math.min(az, bz) - R, Math.max(ax, bx) + R, Math.max(az, bz) + R),
      [i0, j0, i1, j1] = B4,
      w = i1 - i0 + 1,
      M = w * (j1 - j0 + 1);
    if (w <= 0 || M <= 0) return;
    const wt = new Float32Array(M),
      fq = clamp(0.8 / Math.max(ra, rb), 1.5, 3) * Math.min(1, 0.12 / cell + 0.2);
    let ws = 0,
      top = 0;
    for (let m = 0; m < M; m++) {
      const X = x0 + (i0 + (m % w)) * cell,
        Z = z0 + (j0 + ((m / w) | 0)) * cell,
        u = clamp(((X - ax) * ex + (Z - az) * ez) / ll);
      const nz = vnoise(X * fq + oz, Z * fq + ox) + 0.4 * vnoise(X * fq * 1.8 + ox, Z * fq * 1.8),
        r = (ra + (rb - ra) * u) * (1 + 0.35 * nz);
      const d = Math.hypot(X - ax - ex * u, Z - az - ez * u) / r;
      if (d >= 1) continue;
      const c = (j0 + ((m / w) | 0)) * n + i0 + (m % w),
        q = (1 - d * d) ** 2 * Math.max(0.2, 1 + 0.6 * nz) * (1 - 0.8 * cmp[c]);
      wt[m] = q;
      ws += q;
      if (q > top) top = q;
    }
    if (ws <= 0) return;
    const g = Math.min(kg / kgm / ws, cap / top);
    for (let m = 0; m < M; m++)
      if (wt[m] > 0) {
        const c = (j0 + ((m / w) | 0)) * n + i0 + (m % w);
        heap(c, g * wt[m] * clamp(1 - dh[c] / (cap * 0.9)), 1.3);
      }
    touch(B4);
  }
  function blanket(x, z, rx, dirX, dirZ, bias, amount, thick = 0.03) {
    if (!inside(x, z, rx)) return;
    const R = rx * (1 + bias) * 1.3,
      [i0, j0, i1, j1] = box(x - R, z - R, x + R, z + R),
      ph = (x * 7.1 + z * 3.3) % 6,
      h0 = H[at(x, z)];
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const c = j * n + i,
          bare = D[c] < 0.02;
        if (bare && Math.abs(H[c] - h0) > 1.5) continue;
        const X = x0 + i * cell,
          Z = z0 + j * cell,
          dx = X - x,
          dz = Z - z,
          l = Math.hypot(dx, dz) + 1e-6,
          ca = dx / l,
          sa = dz / l;
        const ray = vnoise(ca * 2.2 + ph * 9, sa * 2.2 + ox) * 0.8 + 0.6 * vnoise(ca * 5 + oz, sa * 5 + ph),
          al = ca * dirX + sa * dirZ;
        const reach = rx * (1 + bias * al) * clamp(0.85 + 0.6 * ray, 0.45, 1.3),
          u = l / reach;
        if (u >= 1) continue;
        const q =
          (1 - sstep(0.15, 1, u + 0.3 * vnoise(X * 3.1, Z * 3.1))) *
          amount *
          edge(i, j) *
          (1 - cmp[c]) *
          (0.75 + 0.35 * vnoise(X * 1.7 + ox, Z * 1.7 + oz)) *
          (bare ? 0.7 : 1);
        if (q > dis[c]) dis[c] = Math.min(1, q);
        if (!bare && thick > 0 && dh[c] > -0.02 && dh[c] < thick)
          dh[c] = Math.min(HI[c], Math.max(dh[c], thick * q * Math.max(0, 0.6 + vnoise(X * 2.9, Z * 2.9 + ox))));
      }
  }
  function ridge(segs) {
    for (const [ax, az, bx, bz, ra, rb, wl, hl, hr] of segs) {
      const ex = bx - ax,
        ez = bz - az,
        ll = Math.max(1e-6, ex * ex + ez * ez),
        il = 1 / Math.sqrt(ll),
        R = Math.max(ra, rb) + wl * 2.6,
        B4 = box(Math.min(ax, bx) - R, Math.min(az, bz) - R, Math.max(ax, bx) + R, Math.max(az, bz) + R);
      for (let j = B4[1]; j <= B4[3]; j++)
        for (let i = B4[0]; i <= B4[2]; i++) {
          const X = x0 + i * cell,
            Z = z0 + j * cell,
            u = ((X - ax) * ex + (Z - az) * ez) / ll;
          if (u < -0.15 || u > 1.15) continue;
          const sd = ((Z - az) * ex - (X - ax) * ez) * il,
            h = sd > 0 ? hl : hr;
          if (h <= 0) continue;
          const o = ra + (rb - ra) * clamp(u),
            nz = lump(X, Z),
            v = (Math.abs(sd) - o - wl * (1 + 0.5 * nz)) / wl;
          if (Math.abs(v) > 1.8) continue;
          const c = j * n + i;
          if (D[c] < 0.03) continue;
          const tgt = h * Math.exp(-v * v * 1.6) * Math.max(0.3, 1 + 0.45 * nz) * Math.min(1, D[c] * 6);
          if (dh[c] < tgt && dh[c] > -0.13) {
            const add = Math.min(tgt - dh[c], 0.06);
            heap(c, add, 1.5);
          }
          if (v > -0.8 && v < 1.8 && dh[c] > -0.02)
            dis[c] = Math.max(dis[c], 0.45 * (1 - Math.abs(v) / 1.8) * edge(i, j));
        }
      touch(B4);
    }
  }
  function scrape(ax, az, bx, bz, r, amount) {
    return press(
      { x: ax, z: az, lobes: [[ax, az, bx, bz, r, r, 1, 1]], sink: amount, gouge: 0.8, spoil: 0.7 },
      [bx - ax, -1, bz - az],
      0.1,
    ).displacedKg;
  }
  function push(x, z, radius = 0.5, dirX = 1, dirZ = 0, amount = 0.05, reach) {
    if (!(amount > 0) || !(radius > 0) || !inside(x, z, radius)) return 0;
    const l = Math.hypot(dirX, dirZ),
      ux = l > 1e-9 ? dirX / l : 1,
      uz = l > 1e-9 ? dirZ / l : 0,
      r = Math.max(radius, 2 * cell);
    amount = Math.min(amount, maxSink);
    const B4 = box(x - r, z - r, x + r, z + r);
    let V = 0;
    for (let j = B4[1]; j <= B4[3]; j++)
      for (let i = B4[0]; i <= B4[2]; i++) {
        const q = ((x0 + i * cell - x) ** 2 + (z0 + j * cell - z) ** 2) / (r * r);
        if (q >= 1) continue;
        const c = j * n + i,
          o = dh[c],
          k = -set(c, Math.max(o - amount * (1 - q) ** 2, Math.min(o, -limitAt(D[c]) * 1.12))),
          t = 1 - Math.exp(-k * 25);
        V += k;
        dis[c] += (1 - dis[c]) * t;
        cmp[c] *= 1 - t;
      }
    touch(B4);
    fan(x + ux * r * 0.6, z + uz * r * 0.6, ux, uz, reach ?? r * 2.5, r * 0.8, V * kgm);
    return V * kgm;
  }
  const G = Math.min(16, Math.max(4, n >> 3)),
    gw = new Float32Array((G + 1) ** 2 * 2),
    o3 = [0, 0, 0],
    S = (G + 1) * 2;
  const bil = (g, tx, tz) =>
    (gw[g] * (1 - tx) + gw[g + 2] * tx) * (1 - tz) + (gw[g + S] * (1 - tx) + gw[g + S + 2] * tx) * tz;
  let base, macro, ero;
  const fields = [];
  function streakField() {
    let best = fields[0],
      bd = -2;
    for (const f of fields) {
      let a = 0,
        b = 1e-9;
      for (let g = 0; g < gw.length; g += 2) {
        const l1 = Math.hypot(gw[g], gw[g + 1]),
          l0 = Math.hypot(f.w[g], f.w[g + 1]);
        a += (gw[g] * f.w[g] + gw[g + 1] * f.w[g + 1]) / (l0 || 1);
        b += l1;
      }
      if (a / b > bd) {
        bd = a / b;
        best = f;
      }
    }
    if (best && (bd > 0.7 || fields.length >= 3)) return best.a;
    if (!base) {
      base = F32();
      macro = F32();
      ero = F32();
      const sc = Math.min(2, 0.3 / cell);
      for (let c = 0; c < N; c++) {
        const X = (c % n) * cell + ox,
          Z = ((c / n) | 0) * cell + oz,
          wx = X + 0.8 * vnoise(X * 0.3, Z * 0.3),
          wz = Z + 0.8 * vnoise(X * 0.3 + 40, Z * 0.3);
        base[c] =
          vnoise((0.8 * wx - 0.6 * wz) * sc, (0.6 * wx + 0.8 * wz) * sc) +
          0.8 * vnoise(wx * sc * 0.6 + 31, wz * sc * 0.6);
        macro[c] = fbm(X * 0.16, Z * 0.16, 2);
      }
    }
    const fl = new Float32Array(N * 2),
      A = F32(),
      tap = Math.max(1, 0.3 / cell),
      taps = 9;
    for (let j = 0; j < n; j++) {
      const fz = ((j + 0.5) / n) * G;
      for (let i = 0; i < n; i++) {
        const fx = ((i + 0.5) / n) * G,
          g = (fz | 0) * S + (fx | 0) * 2,
          u = bil(g, fx - (fx | 0), fz - (fz | 0)),
          v = bil(g + 1, fx - (fx | 0), fz - (fz | 0)),
          l = Math.sqrt(u * u + v * v) || 1,
          c = (j * n + i) * 2;
        fl[c] = (u / l) * tap;
        fl[c + 1] = (v / l) * tap;
      }
    }
    const lim = n - 1;
    let ss = 0,
      cnt = 0;
    for (let c = 0; c < N; c++) {
      if (D[c] <= 0.002) continue;
      let a = base[c];
      for (let sg = -1; sg <= 1; sg += 2) {
        let x = c % n,
          y = (c / n) | 0;
        for (let k = 0; k < taps; k++) {
          const q = ((y + 0.5) | 0) * n + ((x + 0.5) | 0);
          a += k ? base[q] : 0;
          x += sg * fl[q * 2];
          y += sg * fl[q * 2 + 1];
          x = x < 0 ? 0 : x > lim ? lim : x;
          y = y < 0 ? 0 : y > lim ? lim : y;
        }
      }
      A[c] = a;
      ss += a * a;
      cnt++;
    }
    const gn = 1 / Math.sqrt(ss / (cnt || 1) || 1);
    for (let c = 0; c < N; c++) A[c] = sstep(-1.1, 1.9, 1.3 * A[c] * gn + 1.5 * macro[c] - 0.2);
    fields.push({ w: gw.slice(), a: A });
    return A;
  }
  const ut0 = 0.07 * threshold;
  function erode(windAt, dt = 0.1) {
    if (typeof windAt !== 'function' || !(dt > 0)) return 0;
    let top = 0;
    for (let g = 0; g < (G + 1) ** 2; g++) {
      o3[0] = o3[1] = o3[2] = 0;
      const r =
        windAt(center[0] + ((g % (G + 1)) / G - 0.5) * size, center[1] + (((g / (G + 1)) | 0) / G - 0.5) * size, o3) ||
        o3;
      let u = r[0] || 0,
        v = r[2] || 0;
      const sp = Math.hypot(u, v);
      if (!Number.isFinite(sp)) u = v = 0;
      else if (sp > 1e-3) {
        const k = Math.hypot(sp, 0.5 * (r[1] || 0)) / sp;
        u *= k;
        v *= k;
      }
      gw[g * 2] = u;
      gw[g * 2 + 1] = v;
      top = Math.max(top, sp * 1.1);
    }
    if (top < threshold * 0.85) return 0;
    const AV = streakField(),
      FULL = 0.007,
      rate = 0.012 * dt;
    let V = 0;
    for (let gj = 0; gj < G; gj++)
      for (let gi = 0; gi < G; gi++) {
        const g = gj * S + gi * 2;
        let mx = 0;
        for (const o of [g, g + 2, g + S, g + S + 2]) mx = Math.max(mx, Math.hypot(gw[o], gw[o + 1]));
        if (mx < threshold * 0.85) continue;
        const ja = Math.max(0, Math.ceil((gj * n) / G - 0.5)),
          jb = Math.ceil(((gj + 1) * n) / G - 0.5),
          ia = Math.max(0, Math.ceil((gi * n) / G - 0.5)),
          ib = Math.ceil(((gi + 1) * n) / G - 0.5);
        for (let j = ja; j < jb; j++) {
          const tz = ((j + 0.5) / n) * G - gj;
          const ua = gw[g] + (gw[g + S] - gw[g]) * tz,
            ub = gw[g + 2] + (gw[g + S + 2] - gw[g + 2]) * tz,
            va = gw[g + 1] + (gw[g + S + 1] - gw[g + 1]) * tz,
            vb = gw[g + 3] + (gw[g + S + 3] - gw[g + 3]) * tz;
          for (let i = ia; i < ib; i++) {
            const c = j * n + i,
              av = AV[c];
            if (av <= 0.01 || D[c] <= 0.002) continue;
            const fines = FULL * 1.15 * av * Math.min(1, D[c] * 12) * Math.min(fade[i], fade[j]);
            if (ero[c] >= fines) continue;
            const tx = ((i + 0.5) / n) * G - gi,
              u = ua + (ub - ua) * tx,
              v = va + (vb - va) * tx,
              us = Math.min(1.6, 0.07 * Math.sqrt(u * u + v * v));
            const ut = ut0 * (1.2 - 0.35 * av) * (1 + 3 * cmp[c]);
            if (us <= ut) continue;
            const e = Math.min(
              fines - ero[c],
              rate * ut * (us * us - ut * ut) * (1 - sstep(0.1, 0.5, cmp[c])) * (1.2 - ero[c] / fines),
            );
            if (e <= 0) continue;
            ero[c] += e;
            V -= set(c, dh[c] - e);
            const sc = Math.min(0.9, ero[c] / FULL);
            if (sc > scr[c]) scr[c] = sc;
          }
        }
      }
    return V * kgm;
  }
  function relax(iterations = 1) {
    if (!anyT) return;
    const NB = [1, n, n + 1, n - 1],
      DL = [1, 1, Math.SQRT2, Math.SQRT2].map((d) => d * cell * tanR);
    for (let it = 0; it < Math.min(iterations, 200); it++) {
      anyT = false;
      const rev = it & 1;
      for (let ti = 0; ti < nt * nt; ti++) {
        if (!tiles[ti]) continue;
        let moved = 0;
        const a0 = Math.max(1, (ti % nt) * TL),
          b0 = Math.max(1, ((ti / nt) | 0) * TL),
          a1 = Math.min(n - 2, (ti % nt) * TL + TL - 1),
          b1 = Math.min(n - 2, ((ti / nt) | 0) * TL + TL - 1);
        for (let jj = 0; jj <= b1 - b0; jj++) {
          const j = rev ? b1 - jj : b0 + jj;
          for (let ii = 0; ii <= a1 - a0; ii++) {
            const c = j * n + (rev ? a1 - ii : a0 + ii);
            for (let q = 0; q < 4; q++) {
              const o = c + NB[q];
              if (dh[c] === 0 && dh[o] === 0) continue;
              const base = H[c] - H[o],
                d = base + dh[c] - dh[o],
                sg = d > 0 ? 1 : -1,
                up = d > 0 ? c : o,
                dn = d > 0 ? o : c;
              const ex = d * sg - Math.max(DL[q] * (1 + 0.4 * cmp[up]), base * sg + 0.002);
              if (ex <= 2e-4) continue;
              const m = Math.min(ex * 0.2, (D[up] + dh[up]) * 0.5, HI[dn] - dh[dn], dh[up] - LO[up]);
              if (m <= 1e-5) continue;
              dh[up] -= m;
              dh[dn] += m;
              moved += m;
              dis[dn] = Math.min(1, Math.max(dis[dn], Math.min(dis[up], 0.6)));
            }
          }
        }
        tiles[ti] = moved < 2e-3 ? 0 : tiles[ti] - 1;
        if (tiles[ti]) anyT = true;
      }
    }
  }
  function pack(soft = 0.6) {
    const out = new Float32Array(N * 4),
      k = cell > 0.1 ? soft : soft * 0.6,
      ch = [dh, cmp, dis];
    for (let q = 0; q < 3; q++) {
      const A = ch[q];
      for (let j = 1; j < n - 1; j++)
        for (let i = 1; i < n - 1; i++) {
          const c = j * n + i;
          if (!(A[c] || A[c - 1] || A[c + 1] || A[c - n] || A[c + n])) continue;
          const s =
            (4 * A[c] +
              2 * (A[c - 1] + A[c + 1] + A[c - n] + A[c + n]) +
              A[c - n - 1] +
              A[c - n + 1] +
              A[c + n - 1] +
              A[c + n + 1]) /
            16;
          let v = A[c] + (s - A[c]) * k;
          if (q === 0) v = v < LO[c] ? LO[c] : v > HI[c] ? HI[c] : v;
          out[c * 4 + q] = v;
        }
    }
    for (let c = 0; c < N; c++) out[c * 4 + 3] = scr[c];
    return out;
  }
  return {
    n,
    size,
    center,
    cell,
    dh,
    compaction: cmp,
    disturbance: dis,
    scour: scr,
    press,
    push,
    fan,
    mound,
    blanket,
    ridge,
    scrape,
    erode,
    relax,
    pack,
    sinkFor,
    limitAt,
    depthAt: (x, z) => (inside(x, z) ? D[at(x, z)] : 0),
    heightAt: (x, z) => H[at(x, z)],
    contains: (x, z) => inside(x, z),
  };
}
