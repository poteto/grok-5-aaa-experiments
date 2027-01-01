import { ST, clamp, ss } from './mesh.js';
import { chainOf } from './chain.js';
import { makeGround, readOld, raster, blur } from './ground.js';
import { layout, BOX, inView } from './layout.js';

export const FIELD = (() => {
  const c = 0.004,
    x0 = BOX[0] - 0.15,
    z0 = BOX[1] - 0.15;
  return {
    x0,
    z0,
    c,
    nx: Math.ceil((BOX[2] - BOX[0] + 0.3) / c),
    nz: Math.ceil((BOX[3] - BOX[1] + 0.3) / c),
    y0: -0.06,
    yr: 0.255,
  };
})();

export const BIAS = { leaf: 1.1, twig: 1.3, shed: 1 };

function samples(K) {
  if (K.smp) return K.smp;
  const I = K.L[2],
    set = [...new Set(I)],
    step = Math.max(1, Math.floor(set.length / 120)),
    S = [];
  for (let i = 0; i < set.length; i += step) {
    const k = set[i] * ST;
    S.push(K.d[k], K.d[k + 1], K.d[k + 2]);
  }
  return (K.smp = Float32Array.from(S));
}

export const pack = (c, f) => Math.round(clamp(c, 0, 1) * 1000) + 0.1 + 0.8 * clamp(f);

export function buildAll(parts, o = {}) {
  const t0 = performance.now();
  const g = makeGround(o.orig || parts, [BOX[0] - 0.2, BOX[1] - 0.2, BOX[2] + 0.2, BOX[3] + 0.2], o.ground, parts);
  const { items, cut } = readOld(parts, BOX, inView);
  if (!items.length) return null;
  const { list } = layout(items, !!o.ground?.height);
  const sun = o.sun || [0.743, 0.669, 0];
  const F = FIELD,
    c = F.c,
    N = F.nx * F.nz,
    W = F.nx;
  const base = new Float32Array(N),
    top = new Float32Array(N);
  {
    const G = g.G,
      S = g.S,
      gw = G.nx,
      xi = new Int32Array(W),
      xu = new Float32Array(W);
    for (let i = 0; i < W; i++) {
      const f = clamp((F.x0 + (i + 0.5) * c - G.x0) / G.c - 0.5, 0, gw - 1.001);
      xi[i] = f | 0;
      xu[i] = f - xi[i];
    }
    for (let j = 0; j < F.nz; j++) {
      const f = clamp((F.z0 + (j + 0.5) * c - G.z0) / G.c - 0.5, 0, G.nz - 1.001),
        r0 = (f | 0) * gw,
        v = f - (f | 0);
      for (let i = 0; i < W; i++) {
        const k = r0 + xi[i],
          u = xu[i];
        base[j * W + i] = (S[k] * (1 - u) + S[k + 1] * u) * (1 - v) + (S[k + gw] * (1 - u) + S[k + gw + 1] * u) * v;
      }
    }
  }
  top.set(base);
  const hero = new Float32Array(N).fill(-1);
  const ci = (x, z) => clamp(((z - F.z0) / c) | 0, 0, F.nz - 1) * W + clamp(((x - F.x0) / c) | 0, 0, W - 1);
  list.sort((a, b) => a.order - b.order);
  const kept = [];
  for (const p of list) {
    const K = p.K,
      S = samples(K),
      cs = Math.cos(p.yaw),
      sn = Math.sin(p.yaw),
      s = p.s,
      sx = s * p.sx,
      sy = s * p.sy,
      kind = K.kind,
      n = S.length / 3;
    const X = new Float32Array(n),
      Y = new Float32Array(n),
      Z = new Float32Array(n),
      U = new Float32Array(n),
      G0 = new Float32Array(n),
      need = new Float32Array(n),
      R = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const lx = S[i * 3] * sx,
        lz = S[i * 3 + 2] * s;
      X[i] = lx * cs + lz * sn;
      Z[i] = -lx * sn + lz * cs;
      Y[i] = S[i * 3 + 1] * sy;
    }
    let ax = 0,
      az = 0,
      y;
    const g0 = base[ci(p.x, p.z)];
    for (let i = 0; i < n; i++) {
      const k = ci(p.x + X[i], p.z + Z[i]);
      if (base[k] - g0 > 0.025) {
        U[i] = G0[i] = g0;
        continue;
      }
      G0[i] = Math.max(base[k], g0 - 0.02);
      U[i] = Math.min(G0[i] + (top[k] - base[k]) * 0.6, g0 + 0.03);
    }
    for (let i = 0; i < n; i++) need[i] = U[i] - Y[i];
    const q = kind === 'twig' ? 0.7 : 0.9,
      lim = p.calm ? 0.08 : 0.2;
    const lvl = () => {
      for (let i = 0; i < n; i++) R[i] = need[i] - ax * X[i] - az * Z[i];
      R.sort();
      return R[Math.floor(n * q)];
    };
    {
      let mx = 0,
        mz = 0,
        mu = 0;
      for (let i = 0; i < n; i++) {
        mx += X[i] / n;
        mz += Z[i] / n;
        mu += G0[i] / n;
      }
      let sxx = 0,
        sxz = 0,
        szz = 0,
        ex = 0,
        ez = 0;
      for (let i = 0; i < n; i++) {
        const x = X[i] - mx,
          z = Z[i] - mz,
          e = G0[i] - mu;
        sxx += x * x;
        sxz += x * z;
        szz += z * z;
        ex += x * e;
        ez += z * e;
      }
      const a = sxx + 1e-4,
        d = szz + 1e-4,
        det = a * d - sxz * sxz;
      ax = clamp((d * ex - sxz * ez) / det, -lim, lim);
      az = clamp((a * ez - sxz * ex) / det, -lim, lim);
    }
    y = lvl();
    const bx = ax,
      bz = az,
      more = p.calm ? 0.05 : 0.12;
    for (let it = 0; it < 3; it++) {
      let sxx = 0,
        sxz = 0,
        szz = 0,
        ex = 0,
        ez = 0;
      for (let i = 0; i < n; i++) {
        const e = need[i] - (y + ax * X[i] + az * Z[i]);
        if (e < -0.008) continue;
        sxx += X[i] * X[i];
        sxz += X[i] * Z[i];
        szz += Z[i] * Z[i];
        ex += X[i] * e;
        ez += Z[i] * e;
      }
      const a = sxx + 2e-4,
        d = szz + 2e-4,
        det = a * d - sxz * sxz;
      ax = clamp(ax + (d * ex - sxz * ez) / det, bx - more, bx + more);
      az = clamp(az + (a * ez - sxz * ex) / det, bz - more, bz + more);
      y = lvl();
    }
    if (kind === 'leaf') {
      for (let i = 0; i < n; i++) R[i] = G0[i] - Y[i] - ax * X[i] - az * Z[i];
      R.sort();
      y = Math.max(y, R[Math.floor(n * (p.calm ? 0.9 : 0.97))]) + 0.0015;
    } else y += 0.0008;
    const m = new Float32Array(16);
    m[0] = cs * sx;
    m[1] = 0;
    m[2] = sn * s;
    m[3] = p.x;
    m[4] = (ax * cs - az * sn) * sx;
    m[5] = sy;
    m[6] = (ax * sn + az * cs) * s;
    m[7] = y;
    m[8] = -sn * sx;
    m[9] = 0;
    m[10] = cs * s;
    m[11] = p.z;
    p.m = m;
    p.y = y;
    kept.push(p);
    const I = K.L[kind === 'leaf' ? 3 : 3],
      P = new Float32Array(I.length * 3),
      J = new Uint32Array(I.length),
      d = K.d;
    for (let t = 0; t < I.length; t++) {
      const k = I[t] * ST,
        a = d[k],
        b = d[k + 1],
        e = d[k + 2];
      P[t * 3] = m[0] * a + m[2] * e + m[3];
      P[t * 3 + 1] = m[4] * a + m[5] * b + m[6] * e + m[7];
      P[t * 3 + 2] = m[8] * a + m[10] * e + m[11];
      J[t] = t;
    }
    raster(P, J, F, (k, v) => {
      if (v > top[k]) top[k] = v;
      if (p.hero && v > hero[k]) hero[k] = v;
    });
    if (kind !== 'leaf')
      for (let t = 0; t < I.length; t++) {
        const k = ci(P[t * 3], P[t * 3 + 2]);
        if (P[t * 3 + 1] > top[k]) top[k] = P[t * 3 + 1];
      }
  }
  const occ = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    const h = top[k] - base[k];
    occ[k] = h > 0.0007 ? 1 - 0.6 * ss(0.006, 0.035, h) : 0;
  }
  const near = blur(occ, W, F.nz, 2, 2),
    wide = blur(occ, W, F.nz, 4, 2),
    act = blur(occ, W, F.nz, 10, 1);
  const sl = Math.hypot(sun[0], sun[2]) || 1,
    sdx = sun[0] / sl,
    sdz = sun[2] / sl,
    rise = sun[1] / sl;
  const sunAt = (x, y, z) => {
    let v = 1;
    for (let i = 1; i <= 10; i++) {
      const d = 0.003 + 0.05 * (i / 10) ** 1.3,
        k = ci(x + sdx * d, z + sdz * d);
      if (top[k] - base[k] < 0.0007) continue;
      const h = top[k] - (y + d * rise);
      if (h > 0.001) {
        v = Math.min(v, 1 - ss(0.001, 0.003 + d * 0.2, h));
        if (v <= 0.02) break;
      }
    }
    return v;
  };
  const sunF = new Float32Array(N);
  for (let j = 0; j < F.nz; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      if (act[k] > 0.001) sunF[k] = 1 - sunAt(F.x0 + (i + 0.5) * c, base[k], F.z0 + (j + 0.5) * c);
    }
  const sunS = blur(sunF, W, F.nz, 1, 1),
    shade = new Uint8Array(N * 4),
    enc = (v) => Math.round(clamp((v - F.y0) / F.yr) * 255);
  for (let k = 0; k < N; k++) {
    shade[k * 4] = clamp(near[k] * 0.6 + wide[k] * 0.4) * 255;
    shade[k * 4 + 1] = clamp(sunS[k]) * 255;
    shade[k * 4 + 2] = enc(top[k]);
    shade[k * 4 + 3] = enc(base[k]);
  }
  const groups = new Map();
  let source = 0;
  for (const p of kept) {
    const K = p.K,
      S = samples(K),
      m = p.m;
    let cov = 0,
      n = 0;
    for (let i = 0; i < S.length; i += 9) {
      const a = S[i],
        b = S[i + 1],
        e = S[i + 2],
        x = m[0] * a + m[2] * e + m[3],
        y = m[4] * a + m[5] * b + m[6] * e + m[7],
        z = m[8] * a + m[10] * e + m[11];
      cov += ss(0.006, 0.03, top[ci(x, z)] - y);
      n++;
    }
    m[12] = pack(p.col[0], p.seed);
    m[13] = pack(p.col[1], p.dec ?? 0);
    m[14] = pack(p.col[2], p.wet);
    m[15] = p.ao * (1 - (0.15 * cov) / Math.max(1, n));
    let G = groups.get(K.name);
    if (!G) groups.set(K.name, (G = { chain: chainOf(K), list: [] }));
    G.list.push(p);
    source += K.L[0].length / 3;
  }
  let bytes = shade.length,
    unique = 0;
  const kits = [];
  for (const G of groups.values()) {
    const ch = G.chain,
      n = G.list.length,
      inst = new Float32Array(n * 16),
      sph = new Float32Array(n * 5);
    G.list.forEach((p, i) => {
      inst.set(p.m, i * 16);
      sph.set([p.x, p.y + ch.sphere[1] * p.s, p.z, ch.sphere[3] * p.s * 1.1, p.s * (1 + 0.8 * p.near)], i * 5);
    });
    kits.push({ chain: ch, inst, sph, n });
    unique += ch.levels[0].tris;
    bytes += (ch.geometry.position.length / 3) * 80 + ch.levels.reduce((s, l) => s + l.index.length * 4, 0);
  }
  const decal = o.defer ? null : decalOf(g, base, shade);
  const count = {},
    was = {};
  for (const p of kept) {
    const k = p.K.kind;
    count[k] = (count[k] || 0) + 1;
  }
  for (const i of items) was[i.kind] = (was[i.kind] || 0) + 1;
  return {
    kits,
    cut,
    decal,
    shade,
    list: kept,
    g,
    ...(o.defer ? { F, base, top, sun, hero } : {}),
    stats: {
      before: items.reduce((s, i) => s + i.tris, 0),
      source,
      unique,
      drawn: 0,
      bytes: bytes + (decal ? (decal.position.length / 3) * 80 : 0),
      count,
      was,
      kits: kits.length,
      shared: g.used,
      ms: Math.round(performance.now() - t0),
    },
  };
}

export function decalOf(g, base, shade) {
  const F = FIELD,
    c = F.c,
    W = F.nx;
  const st = 5,
    dw = Math.floor(W / st),
    dh = Math.floor(F.nz / st),
    DP = [],
    DI = [],
    vid = new Int32Array((dw + 1) * (dh + 1)).fill(-1);
  const dv = (i, j) => {
    const k = j * (dw + 1) + i;
    if (vid[k] >= 0) return vid[k];
    const x = F.x0 + i * st * c,
      z = F.z0 + j * st * c;
    let y = -1;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) y = Math.max(y, g.height(x + a * 0.01, z + b * 0.01));
    vid[k] = DP.length / 3;
    DP.push(x, y + 0.002, z);
    return vid[k];
  };
  for (let j = 0; j < dh; j++)
    for (let i = 0; i < dw; i++) {
      let mx = 0,
        lo = 1,
        hi = -1;
      for (let b = 0; b < st; b += 2)
        for (let a = 0; a < st; a += 2) {
          const k = (j * st + b) * W + i * st + a;
          mx = Math.max(mx, shade[k * 4], shade[k * 4 + 1]);
          lo = Math.min(lo, base[k]);
          hi = Math.max(hi, base[k]);
        }
      if (mx < 6 || hi - lo > 0.02) continue;
      const a = dv(i, j),
        b = dv(i + 1, j),
        e = dv(i + 1, j + 1),
        f = dv(i, j + 1);
      const ys = [a, b, e, f].map((q) => DP[q * 3 + 1]);
      if (Math.max(...ys) - Math.min(...ys) > 0.02) continue;
      DI.push(a, f, e, a, e, b);
    }
  const dn = DP.length / 3,
    decal = {
      position: Float32Array.from(DP),
      normal: new Float32Array(dn * 3),
      uv: new Float32Array(dn * 2),
      color: new Float32Array(dn * 4).fill(1),
      wind: new Float32Array(dn * 4),
      extra: new Float32Array(dn * 4),
      index: Uint32Array.from(DI),
    };
  for (let i = 0; i < dn; i++) decal.normal[i * 3 + 1] = 1;
  return decal;
}

export function select(kits, ex, ey, ez, fx, fy, fz, fovY, aspect, px, buckets, cap, force, out) {
  const ty = Math.tan(fovY / 2),
    mpp = (2 * ty) / 1080,
    tx = ty * aspect;
  let rx = -fz,
    rz = fx;
  const rl = Math.hypot(rx, rz) || 1;
  rx /= rl;
  rz /= rl;
  const ux = -rz * fy,
    uy = rz * fx - rx * fz,
    uz = rx * fy;
  let p = px;
  for (let pass = 0, fill = !cap; ; pass++) {
    let tris = 0;
    out.hist.fill(0);
    for (let k = 0; k < kits.length; k++) {
      const kit = kits[k],
        chain = kit.chain,
        inst = kit.inst,
        sph = kit.sph,
        n = kit.n,
        B = buckets[k],
        L = chain.levels,
        bias = BIAS[chain.kind];
      for (let l = 0; l < 4; l++) B[l].n = 0;
      for (let i = 0; i < n; i++) {
        const q = i * 5,
          dx = sph[q] - ex,
          dy = sph[q + 1] - ey,
          dz = sph[q + 2] - ez,
          r = sph[q + 3];
        const z = dx * fx + dy * fy + dz * fz;
        if (z < -r) continue;
        const zz = z > 0 ? z : 0;
        if (
          Math.abs(dx * rx + dz * rz) > zz * tx + r * 1.5 ||
          Math.abs(dx * ux + dy * uy + dz * uz) > zz * ty + r * 1.5
        )
          continue;
        let l = force;
        if (l < 0) {
          const d = Math.max(0.05, Math.sqrt(dx * dx + dy * dy + dz * dz) - r * 0.5),
            tol = (d * mpp * p * bias) / sph[q + 4];
          l = 0;
          while (l < 3 && L[l + 1].error <= tol) l++;
        }
        const b = B[l];
        if (fill) {
          const o = b.n * 16,
            s = i * 16,
            A = b.a;
          for (let c = 0; c < 16; c++) A[o + c] = inst[s + c];
        }
        b.n++;
        tris += L[l].tris;
        out.hist[l]++;
      }
    }
    if (fill) {
      out.tris = tris;
      out.px = p;
      return out;
    }
    if (tris > cap && pass < 8) p *= 1.2;
    else fill = true;
  }
}
export const bucketsFor = (kits) =>
  kits.map((k) => k.chain.levels.map(() => ({ n: 0, a: new Float32Array(k.n * 16) })));
export const result = () => ({ tris: 0, px: 0, hist: [0, 0, 0, 0] });
