export function rng(seed) {
  let s = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0 || 1;
  const f = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  f();
  f();
  return f;
}
const hsh = (i, j, k) => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function noise(x, z, k = 0) {
  const i = Math.floor(x),
    j = Math.floor(z),
    u = x - i,
    v = z - j,
    a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v);
  const p = hsh(i, j, k),
    q = hsh(i + 1, j, k),
    r = hsh(i, j + 1, k),
    s = hsh(i + 1, j + 1, k);
  return p + (q - p) * a + (r - p) * b + (p - q - r + s) * a * b;
}
export const fbm = (x, z, k = 0) =>
  0.55 * noise(x, z, k) +
  0.3 * noise(x * 2.13 + 7.1, z * 2.13 - 3.3, k + 1) +
  0.15 * noise(x * 4.37 - 1.7, z * 4.37 + 9.2, k + 2);
export const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const baseHeight = (W) =>
  typeof W.surfaceHeight === 'function'
    ? (x, z) => {
        const v = W.surfaceHeight(x, z);
        return Number.isFinite(v) ? v : W.height(x, z);
      }
    : (x, z) => W.height(x, z);

export function makeSite(E, film, opt = {}) {
  const W = E.W,
    C = E.creature;
  const perch = W.perch || film?.perch || { position: [320, 90, 250], radius: 6 };
  const P = Array.from(perch.position),
    R = opt.radius || 48,
    N = opt.grid || 384,
    cell = (2 * R) / N;
  const given = typeof W.surfaceHeight === 'function',
    fine = opt.drawn || null;
  const H = fine || baseHeight(W);
  const x0 = P[0] - R,
    z0 = P[2] - R;
  const X = (i) => x0 + (i + 0.5) * cell,
    Z = (j) => z0 + (j + 0.5) * cell;
  const h = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) h[j * N + i] = H(X(i), Z(j));
  const at = (A, x, z) => {
    const u = Math.min(N - 1.001, Math.max(0, (x - x0) / cell - 0.5)),
      v = Math.min(N - 1.001, Math.max(0, (z - z0) / cell - 0.5)),
      i = u | 0,
      j = v | 0,
      a = u - i,
      b = v - j,
      k = j * N + i;
    return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + N] * (1 - a) + A[k + N + 1] * a) * b;
  };
  const blur = (A, r) => {
    const T = new Float32Array(N * N),
      O = new Float32Array(N * N),
      w = 1 / (2 * r + 1),
      c = (i) => (i < 0 ? 0 : i >= N ? N - 1 : i);
    for (let j = 0; j < N; j++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += A[j * N + c(i)];
      for (let i = 0; i < N; i++) {
        T[j * N + i] = s * w;
        s += A[j * N + c(i + r + 1)] - A[j * N + c(i - r)];
      }
    }
    for (let i = 0; i < N; i++) {
      let s = 0;
      for (let j = -r; j <= r; j++) s += T[c(j) * N + i];
      for (let j = 0; j < N; j++) {
        O[j * N + i] = s * w;
        s += T[c(j + r + 1) * N + i] - T[c(j - r) * N + i];
      }
    }
    return O;
  };
  const b1 = blur(h, Math.max(1, Math.round(1.0 / cell))),
    b2 = blur(blur(h, Math.round(3 / cell)), Math.round(3 / cell));
  const td = film?.touchdown ?? C?.touchdown ?? 12.5,
    lo = film?.liftoff ?? C?.liftoff ?? 21.3;
  const feet = [],
    body = [],
    tail = [];
  const add = (L, p) => {
    if (
      p &&
      p.length >= 3 &&
      Math.hypot(p[0] - P[0], p[2] - P[2]) < R &&
      !L.some((q) => Math.hypot(q[0] - p[0], q[2] - p[2]) < 0.5)
    )
      L.push([p[0], p[1], p[2]]);
  };
  for (const c of perch.contacts || []) add(feet, c.position);
  for (let t = td - 0.5; t <= lo + 1.0; t += 0.1) {
    let s = null;
    try {
      s = C?.state?.(t);
    } catch {}
    if (!s) continue;
    for (const f of s.feet || s.contacts || []) {
      const p = f.position;
      if (p && ((f.contact ?? f.load ?? 0) > 0 || p[1] - H(p[0], p[2]) < 1.2)) add(feet, p);
    }
    if (s.grounded > 0.5 && s.position) {
      add(body, s.position);
      if (s.chest) add(body, s.chest);
      if (s.tail && s.tail[1] - H(s.tail[0], s.tail[2]) < 4) add(tail, s.tail);
    }
  }
  if (!body.length) body.push(P);
  const FR = opt.footClear ?? 1.5;
  const keep = new Float32Array(N * N).fill(99),
    sweep = new Float32Array(N * N).fill(99);
  const hub = body[body.length >> 1],
    low = feet.length ? Math.min(...feet.map((q) => q[1])) : P[1];
  const baseRad = feet.length ? Math.min(perch.radius || 6, 3.5) : perch.radius || 6;
  const nf = feet.length,
    fAx = new Float64Array(nf),
    fAz = new Float64Array(nf),
    fDx = new Float64Array(nf),
    fDz = new Float64Array(nf),
    fL = new Float64Array(nf);
  for (let m = 0; m < nf; m++) {
    const a = feet[m],
      dx = hub[0] - a[0],
      dz = hub[2] - a[2];
    fAx[m] = a[0];
    fAz[m] = a[2];
    fDx[m] = dx;
    fDz[m] = dz;
    fL[m] = dx * dx + dz * dz || 1;
  }
  const nb = body.length,
    bX = new Float64Array(nb),
    bZ = new Float64Array(nb);
  for (let m = 0; m < nb; m++) {
    bX[m] = body[m][0];
    bZ[m] = body[m][2];
  }
  const nt = tail.length,
    tAx = new Float64Array(nt),
    tAz = new Float64Array(nt),
    tDx = new Float64Array(nt),
    tDz = new Float64Array(nt),
    tL = new Float64Array(nt);
  for (let m = 0; m < nt; m++) {
    const a = tail[m],
      dx = hub[0] - a[0],
      dz = hub[2] - a[2];
    tAx[m] = a[0];
    tAz[m] = a[2];
    tDx[m] = dx;
    tDz[m] = dz;
    tL[m] = dx * dx + dz * dz || 1;
  }
  const px0 = P[0],
    pz0 = P[2];
  for (let j = 0; j < N; j++) {
    const z = Z(j),
      dpz = z - pz0,
      dpz2 = dpz * dpz,
      row = j * N;
    if (dpz2 > 1600) continue;
    for (let i = 0; i < N; i++) {
      const x = X(i),
        dpx = x - px0,
        dp2 = dpx * dpx + dpz2;
      if (dp2 > 1600) continue;
      let d = Math.sqrt(dp2) - baseRad;
      if (nf) {
        let fm2 = 1e18;
        for (let m = 0; m < nf; m++) {
          const rx = x - fAx[m],
            rz = z - fAz[m],
            dx = fDx[m],
            dz = fDz[m];
          let u = (rx * dx + rz * dz) / fL[m];
          u = u < 0 ? 0 : u > 1 ? 1 : u;
          const qx = rx - dx * u,
            qz = rz - dz * u,
            q2 = qx * qx + qz * qz;
          if (q2 < fm2) fm2 = q2;
        }
        const fd = Math.sqrt(fm2) - FR;
        if (fd < d) d = fd;
      }
      if (nb) {
        let bm2 = 1e18;
        for (let m = 0; m < nb; m++) {
          const qx = x - bX[m],
            qz = z - bZ[m],
            q2 = qx * qx + qz * qz;
          if (q2 < bm2) bm2 = q2;
        }
        const bd = Math.sqrt(bm2) - 2.5;
        if (bd < d) d = bd;
      }
      const k = row + i;
      if (d < 3) {
        const ld = (low - 2.0 - h[k]) * 2;
        if (ld > d) d = ld;
      }
      keep[k] = d;
      if (nt) {
        let tm2 = 1e18;
        for (let m = 0; m < nt; m++) {
          const rx = x - tAx[m],
            rz = z - tAz[m],
            dx = tDx[m],
            dz = tDz[m];
          let u = (rx * dx + rz * dz) / tL[m];
          u = u < 0 ? 0 : u > 1 ? 1 : u;
          const qx = rx - dx * u,
            qz = rz - dz * u,
            q2 = qx * qx + qz * qz;
          if (q2 < tm2) tm2 = q2;
        }
        const ed = Math.sqrt(tm2) - 1.2;
        sweep[k] = ed < 99 ? ed : 99;
      }
    }
  }
  const trees = [],
    put = (x, y, z, th, kind, burnt, r) => {
      if (!(th > 0) || Math.abs(x - P[0]) > R || Math.abs(z - P[2]) > R) return;
      trees.push({
        x,
        y: Number.isFinite(y) ? y : H(x, z),
        z,
        h: th,
        r: r || th * 0.24,
        dead: kind === 'snag' || kind === 'dead',
        burnt: !!burnt,
      });
    };
  for (const src of [E.nearTrees, E.vegetation]) {
    const L = Array.isArray(src) ? src : src?.trees;
    if (!Array.isArray(L)) continue;
    for (const t of L)
      if (t && t.kind !== 'shrub') put(t.x, t.y, t.z, t.h, typeof t.kind === 'string' ? t.kind : 'pine', t.burnt, t.r);
  }
  if (!trees.length) for (const q of E.cuesNear || []) put(q[0], q[1], q[2], q[3], q[4], false);
  const cams = [];
  if (film?.camera)
    for (let t = Math.max(0, td - 4); t < lo + 5; t += 0.25) {
      let c;
      try {
        c = film.camera(t);
      } catch {
        continue;
      }
      if (!c?.position || !c.target || Math.hypot(c.position[0] - P[0], c.position[2] - P[2]) > 220) continue;
      const e = Array.from(c.position),
        f = [c.target[0] - e[0], c.target[1] - e[1], c.target[2] - e[2]],
        l = Math.hypot(...f);
      f[0] /= l;
      f[1] /= l;
      f[2] /= l;
      const rl = Math.hypot(f[0], f[2]) || 1,
        r = [-f[2] / rl, 0, f[0] / rl],
        u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
      const ty = Math.tan(((c.fovY || 30) * Math.PI) / 360);
      cams.push({ t, e, f, r, u, ty, tx: (ty * 16) / 9 });
    }
  const footprint = (x, y, z, m = 0.15) => {
    if (!cams.length) return 0.03;
    let best = Infinity;
    for (const c of cams) {
      const a = x - c.e[0],
        b = y - c.e[1],
        d = z - c.e[2],
        q = a * c.f[0] + b * c.f[1] + d * c.f[2];
      if (q < 1) continue;
      if (
        Math.abs(a * c.r[0] + d * c.r[2]) > q * c.tx * (1 + m) + 2 ||
        Math.abs(a * c.u[0] + b * c.u[1] + d * c.u[2]) > q * c.ty * (1 + m) + 2
      )
        continue;
      best = Math.min(best, (q * c.ty) / 540);
    }
    return best;
  };
  const sample = (k, x, z, dflt = 0) => {
    try {
      const v = W.sample ? W.sample(k, x, z) : dflt;
      return Number.isFinite(v) ? v : dflt;
    } catch {
      return dflt;
    }
  };
  const wind = W.wind && W.wind.length >= 2 ? [W.wind[0], W.wind[W.wind.length > 2 ? 2 : 1]] : [0.8, 0.6],
    wl = Math.hypot(wind[0], wind[1]) || 1;
  return {
    W,
    P,
    R,
    seat: (given ? 'surfaceHeight' : 'height') + (fine ? '+drawn(' + fine.from + ')' : ''),
    marks: [],
    N,
    cell,
    x0,
    z0,
    X,
    Z,
    grid: h,
    at,
    blur,
    H,
    hAt: (x, z) => at(h, x, z),
    normal(x, z, e = 0.5) {
      const a = (at(h, x - e, z) - at(h, x + e, z)) / (2 * e),
        b = (at(h, x, z - e) - at(h, x, z + e)) / (2 * e),
        l = Math.hypot(a, 1, b);
      return [a / l, 1 / l, b / l];
    },
    hollow: (x, z) => at(b1, x, z) - at(h, x, z),
    basin: (x, z) => at(b2, x, z) - at(h, x, z),
    clear: (x, z) => at(keep, x, z),
    swept: (x, z) => at(sweep, x, z),
    keep,
    sweep,
    feet,
    trees,
    cams,
    footprint,
    sample,
    lava: (x, z) => sample('lavaDist', x, z, 1000),
    wind: [wind[0] / wl, wind[1] / wl],
    sun: Array.from(E.lightConfig?.sun || [-0.935, 0.292, -0.199]),
    touchdown: td,
    liftoff: lo,
    quality: opt.quality || 'rich',
    cheap: opt.quality === 'cheap',
    seed: (E.seed || 1) + 17,
  };
}
