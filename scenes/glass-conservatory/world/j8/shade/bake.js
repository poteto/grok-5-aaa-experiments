const PRESET = {
  solid: { reach: 0.04, density: 1, thin: false },
  ground: { reach: 0.04, density: 1, thin: false },
  body: { reach: 0.015, density: 1, thin: false },
  leaf: { reach: 0.06, density: 0.6, thin: true },
  petal: { reach: 0.025, density: 0.45, thin: true },
  mixed: { reach: 0.04, density: 0.8, thin: false },
};
PRESET.foliage = PRESET.leaf;

export const SUN = [0.743, 0.669, 0];

function sphereDirs(n) {
  const D = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n,
      r = Math.sqrt(1 - y * y),
      a = i * 2.39996323;
    D[i * 3] = Math.cos(a) * r;
    D[i * 3 + 1] = y;
    D[i * 3 + 2] = Math.sin(a) * r;
  }
  return D;
}

function normalsOf(g) {
  if (g.normal && g.normal.length === g.position.length) return g.normal;
  const P = g.position,
    I = g.index,
    N = new Float32Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    for (const q of [a, b, c]) {
      N[q] += x;
      N[q + 1] += y;
      N[q + 2] += z;
    }
  }
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
    N[i] /= l;
    N[i + 1] /= l;
    N[i + 2] /= l;
  }
  return N;
}

function boundsOf(P) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const v = P[i + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  return { lo, hi };
}

function makeGrid(lo, hi, cell, maxCells) {
  let dims;
  for (;;) {
    dims = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / cell) + 3);
    if (dims[0] * dims[1] * dims[2] <= maxCells) break;
    cell *= 1.15;
  }
  const [nx, ny, nz] = dims,
    o = lo.map((v) => v - cell),
    A = new Float32Array(nx * ny * nz),
    inv = 1 / cell,
    sxy = nx * ny;
  const splat = (g, w) => {
    const P = g.position,
      I = g.index,
      k2 = w;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      const ax = (P[a] - o[0]) * inv,
        ay = (P[a + 1] - o[1]) * inv,
        az = (P[a + 2] - o[2]) * inv;
      const ux = (P[b] - o[0]) * inv - ax,
        uy = (P[b + 1] - o[1]) * inv - ay,
        uz = (P[b + 2] - o[2]) * inv - az;
      const vx = (P[c] - o[0]) * inv - ax,
        vy = (P[c + 1] - o[1]) * inv - ay,
        vz = (P[c + 2] - o[2]) * inv - az;
      const cx = uy * vz - uz * vy,
        cy = uz * vx - ux * vz,
        cz = ux * vy - uy * vx,
        area = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
      if (!(area > 0)) continue;
      const ext = Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz));
      if (
        Math.max(ax, ax + ux, ax + vx) < 0 ||
        Math.min(ax, ax + ux, ax + vx) >= nx ||
        Math.max(ay, ay + uy, ay + vy) < 0 ||
        Math.min(ay, ay + uy, ay + vy) >= ny ||
        Math.max(az, az + uz, az + vz) < 0 ||
        Math.min(az, az + uz, az + vz) >= nz
      )
        continue;
      const n = ext < 1 ? 1 : Math.min(64, Math.ceil(ext * 1.5)),
        m = n === 1 ? 1 : n * n,
        val = (area * k2) / m;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < 2 * (n - i) - 1; j++) {
          let s, q;
          if (n === 1) {
            s = q = 1 / 3;
          } else {
            const jj = j >> 1,
              f = j & 1 ? 2 / 3 : 1 / 3;
            s = (i + f) / n;
            q = (jj + f) / n;
          }
          const x = Math.floor(ax + ux * s + vx * q),
            y = Math.floor(ay + uy * s + vy * q),
            z = Math.floor(az + uz * s + vz * q);
          if (x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz) A[x + y * nx + z * sxy] += val;
        }
    }
  };
  return { A, nx, ny, nz, o, cell, inv, sxy, splat };
}

export function bakeShade(g, opt = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (typeof opt === 'string') opt = { kind: opt };
  if (opt.kind === 'foliage') opt = { ...opt, kind: 'leaf' };
  if (opt.radius && !opt.reach) opt = { ...opt, reach: opt.radius };
  if (opt.sunDir && !opt.sun) opt = { ...opt, sun: opt.sunDir };
  const pre = PRESET[opt.kind] || PRESET.mixed;
  const P = g.position,
    N = normalsOf(g),
    nv = P.length / 3;
  const { lo, hi } = boundsOf(P),
    ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 1e-4);
  const reach = opt.reach || Math.min(pre.reach, Math.max(ext * 0.5, 0.004));
  const thin = opt.thin ?? pre.thin,
    density = opt.density ?? pre.density;
  const rays = opt.rays || 48,
    D = sphereDirs(rays);
  const sunIn = opt.sun === true ? SUN : opt.sun ? Array.from(opt.sun).slice(0, 3) : null;
  const sun = sunIn
    ? (() => {
        const l = Math.hypot(...sunIn);
        return sunIn.map((v) => v / l);
      })()
    : null;
  const sunReach = sun ? opt.sunReach || reach * 2.5 : 0;
  const pad = Math.max(reach, sunReach);
  const occ = []
    .concat(opt.occluders || [])
    .map((q) => q.geometry || q)
    .filter((q) => q?.index?.length);
  const glo = lo.map((v) => v - (occ.length || opt.floor != null ? pad : 0)),
    ghi = hi.map((v) => v + (occ.length ? pad : 0));
  if (opt.floor != null && !occ.length) {
    glo[0] = lo[0] - reach;
    glo[2] = lo[2] - reach;
    ghi[0] = hi[0] + reach;
    ghi[2] = hi[2] + reach;
    glo[1] = Math.min(lo[1], opt.floor);
  }
  const G = makeGrid(glo, ghi, opt.cell || reach / (opt.detail || (thin ? 12 : 10)), opt.maxCells || 6e6);
  const { A, nx, ny, nz, o, cell, inv, sxy } = G;
  G.splat(g, density);
  for (const q of occ) G.splat(q, q.density ?? 1);
  if (opt.floor != null) {
    const y = Math.floor((opt.floor - o[1]) * inv);
    for (let j = 0; j <= Math.min(y, ny - 1); j++)
      for (let z = 0; z < nz; z++) A.fill(4, j * nx + z * sxy, j * nx + z * sxy + nx);
  }
  for (let i = 0; i < A.length; i++) if (A[i] > 0) A[i] = Math.min(A[i], 1.5) * 3.0;
  const R = reach * inv,
    Rc = Math.max(1.5, R * 0.25);
  const sched = [];
  for (let t = 0.75, s = 0.8; t < R; t += s, s *= 1.18)
    sched.push(t, s, 1 - Math.min(1, Math.max(0, (t - R * 0.6) / (R * 0.4))));
  const S = new Float32Array(sched);
  const at = (x, y, z) =>
    x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz ? 0 : A[(x | 0) + (y | 0) * nx + (z | 0) * sxy];
  const key = new Map(),
    slot = new Int32Array(nv),
    acc = [];
  const q = Math.max(1, opt.spacing || 1);
  for (let v = 0; v < nv; v++) {
    const x = (P[v * 3] - o[0]) * inv,
      y = (P[v * 3 + 1] - o[1]) * inv,
      z = (P[v * 3 + 2] - o[2]) * inv;
    const a = N[v * 3],
      b = N[v * 3 + 1],
      c = N[v * 3 + 2],
      aa = Math.abs(a),
      ab = Math.abs(b),
      ac = Math.abs(c);
    let f = aa > ab && aa > ac ? (a > 0 ? 0 : 1) : ab > ac ? (b > 0 ? 2 : 3) : c > 0 ? 4 : 5;
    if (thin) f >>= 1;
    const k = (Math.floor(x / q) + Math.floor(y / q) * nx + Math.floor(z / q) * sxy) * 8 + f;
    let s = key.get(k);
    if (s === undefined) {
      s = acc.length;
      key.set(k, s);
      acc.push(x, y, z, a, b, c, 1);
    } else {
      acc[s] += x;
      acc[s + 1] += y;
      acc[s + 2] += z;
      const sg = thin && acc[s + 3] * a + acc[s + 4] * b + acc[s + 5] * c < 0 ? -1 : 1;
      acc[s + 3] += a * sg;
      acc[s + 4] += b * sg;
      acc[s + 5] += c * sg;
      acc[s + 6]++;
    }
    slot[v] = s / 7;
  }
  const ns = acc.length / 7,
    out = new Float32Array(ns * 6);
  let SD = null;
  if (sun) {
    const up = Math.abs(sun[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let t1 = [sun[1] * up[2] - sun[2] * up[1], sun[2] * up[0] - sun[0] * up[2], sun[0] * up[1] - sun[1] * up[0]];
    const l1 = Math.hypot(...t1);
    t1 = t1.map((v) => v / l1);
    const t2 = [sun[1] * t1[2] - sun[2] * t1[1], sun[2] * t1[0] - sun[0] * t1[2], sun[0] * t1[1] - sun[1] * t1[0]],
      sp = opt.sunSpread ?? 0.08;
    SD = [sun];
    for (let i = 0; i < 6; i++) {
      const a = i * 1.0472,
        d = [0, 1, 2].map((k) => sun[k] + (t1[k] * Math.cos(a) + t2[k] * Math.sin(a)) * sp),
        l = Math.hypot(...d);
      SD.push(d.map((v) => v / l));
    }
  }
  const Rs = sunReach * inv;
  const res = [0, 0, 0, 0, 0];
  const hemi = (x, y, z, a, b, c) => {
    let vis = 0,
      cav = 0,
      ws = 0,
      bx = 0,
      by = 0,
      bz = 0;
    const sx = x + a * 1.2,
      sy = y + b * 1.2,
      sz = z + c * 1.2;
    for (let r = 0; r < rays; r++) {
      const dx = D[r * 3],
        dy = D[r * 3 + 1],
        dz = D[r * 3 + 2],
        w = dx * a + dy * b + dz * c;
      if (w < 0.2) continue;
      let tau = 0,
        tc = 0;
      for (let i = 0; i < S.length; i += 3) {
        const t = S[i],
          e = at(sx + dx * t, sy + dy * t, sz + dz * t);
        if (e > 0) {
          const d = e * S[i + 1];
          tau += d * S[i + 2];
          if (t < Rc) tc += d;
          if (tau > 4) break;
        }
      }
      const T = Math.exp(-tau),
        C = Math.exp(-tc);
      vis += T * w;
      cav += C * w;
      ws += w;
      bx += dx * T * w;
      by += dy * T * w;
      bz += dz * T * w;
    }
    res[0] = ws ? vis / ws : 1;
    res[1] = ws ? cav / ws : 1;
    res[2] = bx + a * 0.5;
    res[3] = by + b * 0.5;
    res[4] = bz + c * 0.5;
  };
  for (let s = 0; s < ns; s++) {
    const i = s * 7,
      n = acc[i + 6],
      x = acc[i] / n,
      y = acc[i + 1] / n,
      z = acc[i + 2] / n;
    let a = acc[i + 3],
      b = acc[i + 4],
      c = acc[i + 5];
    const l = Math.hypot(a, b, c) || 1;
    a /= l;
    b /= l;
    c /= l;
    if (thin && b < 0) {
      a = -a;
      b = -b;
      c = -c;
    }
    hemi(x, y, z, a, b, c);
    let v0 = res[0],
      v1 = res[1],
      bx = res[2],
      by = res[3],
      bz = res[4];
    if (thin) {
      hemi(x, y, z, -a, -b, -c);
      const k = opt.back ?? 0.5 - 0.25 * Math.min(1, b * 1.5);
      v0 = v0 * (1 - k) + res[0] * k;
      v1 = v1 * (1 - k) + res[1] * k;
    }
    let sv = 1;
    if (SD) {
      const nl = a * sun[0] + b * sun[1] + c * sun[2],
        sg = thin && nl < 0 ? -1 : 1;
      if (!thin && nl < -0.1) sv = 0.5;
      else {
        const sx = x + a * sg * 1.2 + sun[0] * 0.5,
          sy = y + b * sg * 1.2 + sun[1] * 0.5,
          sz = z + c * sg * 1.2 + sun[2] * 0.5;
        sv = 0;
        for (const d of SD) {
          let tau = 0;
          for (let t = 0.5, st = 0.8; t < Rs && tau < 5; t += st, st *= 1.08)
            tau += at(sx + d[0] * t, sy + d[1] * t, sz + d[2] * t) * st * (1 - Math.max(0, (t / Rs - 0.7) / 0.3));
          sv += Math.exp(-tau);
        }
        sv /= SD.length;
      }
    }
    const bl = Math.hypot(bx, by, bz) || 1,
      j = s * 6;
    out[j] = v0;
    out[j + 1] = v1;
    out[j + 2] = bx / bl;
    out[j + 3] = by / bl;
    out[j + 4] = bz / bl;
    out[j + 5] = sv;
  }
  const B = {
    ao: new Float32Array(nv),
    cavity: new Float32Array(nv),
    bent: new Float32Array(nv * 3),
    sun: sun ? new Float32Array(nv) : null,
    kind: opt.kind || 'mixed',
    reach,
    cell,
    samples: ns,
  };
  for (let v = 0; v < nv; v++) {
    const j = slot[v] * 6;
    B.ao[v] = out[j];
    B.cavity[v] = out[j + 1];
    if (sun) B.sun[v] = out[j + 5];
    const sg = thin && out[j + 2] * N[v * 3] + out[j + 3] * N[v * 3 + 1] + out[j + 4] * N[v * 3 + 2] < 0 ? -1 : 1;
    B.bent[v * 3] = out[j + 2] * sg;
    B.bent[v * 3 + 1] = out[j + 3] * sg;
    B.bent[v * 3 + 2] = out[j + 4] * sg;
  }
  smooth(g, B, opt.smooth ?? 2);
  B.ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  return B;
}

function smooth(g, B, n) {
  const I = g.index,
    nv = B.ao.length;
  if (!n || !nv) return;
  const ch = [B.ao, B.cavity, ...(B.sun ? [B.sun] : [])],
    C = ch.length,
    acc = new Float32Array(nv * (C + 1));
  for (let it = 0; it < n; it++) {
    acc.fill(0);
    for (let t = 0; t < I.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const a = I[t + e],
          b = I[t + ((e + 1) % 3)],
          ia = a * (C + 1),
          ib = b * (C + 1);
        for (let k = 0; k < C; k++) {
          acc[ia + k] += ch[k][b];
          acc[ib + k] += ch[k][a];
        }
        acc[ia + C]++;
        acc[ib + C]++;
      }
    for (let v = 0; v < nv; v++) {
      const i = v * (C + 1),
        w = acc[i + C];
      if (w) for (let k = 0; k < C; k++) ch[k][v] = 0.5 * ch[k][v] + (0.5 * acc[i + k]) / w;
    }
  }
}

const STRENGTH = {
  solid: [1.0, 0.8],
  ground: [1.0, 0.8],
  body: [1.0, 0.8],
  leaf: [0.7, 0.5],
  petal: [0.6, 0.5],
  mixed: [0.8, 0.6],
};

export function shadeFactor(B, { ao, cavity, most = 0.15, floor = 0.4, strength = 1 } = {}) {
  const [ka, kc] = STRENGTH[B.kind] || STRENGTH.mixed;
  const A = (ao ?? ka) * strength,
    C = (cavity ?? kc) * strength,
    n = B.ao.length,
    f = new Float32Array(n);
  if (!n) return f;
  for (let v = 0; v < n; v++) f[v] = A * Math.log(Math.max(B.ao[v], 0.03)) + C * Math.log(Math.max(B.cavity[v], 0.03));
  const lf = Math.log(floor),
    id = [A, C, most, floor].join();
  const fit = ((B.fit ||= {})[id] ||= (() => {
    const st = Math.max(1, (n / 4000) | 0),
      smp = [];
    for (let v = 0; v < n; v += st) smp.push(f[v]);
    smp.sort((x, y) => x - y);
    const top = smp[Math.floor(smp.length * 0.95)] ?? 0;
    const mean = (k) => {
      let m = 0;
      for (const x of smp) m += Math.exp(curve(x, top, k, lf));
      return m / smp.length;
    };
    let k = 1;
    if (mean(1) < 1 - most) {
      let lo = 0,
        hi = 1;
      for (let i = 0; i < 12; i++) {
        k = (lo + hi) / 2;
        if (mean(k) < 1 - most) hi = k;
        else lo = k;
      }
    }
    return { top, k };
  })());
  for (let v = 0; v < n; v++) f[v] = Math.exp(curve(f[v], fit.top, fit.k, lf));
  return f;
}
function curve(x, top, k, lf) {
  const d = Math.min(0, x - top) * k;
  return (-lf * d) / Math.sqrt(lf * lf + d * d);
}

export function lodBake(g, o = {}) {
  const B = bakeShade(g, { ...o, kind: o.shadeKind || o.kind });
  return { ao: shadeFactor(B, o), sun: B.sun };
}
