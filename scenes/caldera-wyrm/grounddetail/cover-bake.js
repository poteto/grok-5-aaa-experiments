function rng(seed) {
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
function noise(x, z, k = 0) {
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
const fbm = (x, z, k = 0) =>
  0.55 * noise(x, z, k) +
  0.3 * noise(x * 2.13 + 7.1, z * 2.13 - 3.3, k + 1) +
  0.15 * noise(x * 4.37 - 1.7, z * 4.37 + 9.2, k + 2);
const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function undelta(u) {
  const n = u.length >> 1,
    o = new Int32Array(n);
  let v = 0;
  for (let i = 0; i < n; i++) {
    v += ((u[i] | (u[n + i] << 8)) << 16) >> 16;
    o[i] = v;
  }
  return o;
}

function blur(A, nx, nz, r) {
  const T = new Float32Array(nx * nz),
    O = new Float32Array(nx * nz),
    w = 1 / (2 * r + 1);
  for (let j = 0; j < nz; j++) {
    const o = j * nx;
    let s = 0;
    for (let i = -r; i <= r; i++) s += A[o + Math.min(nx - 1, Math.max(0, i))];
    for (let i = 0; i < nx; i++) {
      T[o + i] = s * w;
      s += A[o + Math.min(nx - 1, i + r + 1)] - A[o + Math.max(0, i - r)];
    }
  }
  for (let i = 0; i < nx; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++) s += T[Math.min(nz - 1, Math.max(0, j)) * nx + i];
    for (let j = 0; j < nz; j++) {
      O[j * nx + i] = s * w;
      s += T[Math.min(nz - 1, j + r + 1) * nx + i] - T[Math.max(0, j - r) * nx + i];
    }
  }
  return O;
}

function rasterRock(E, G) {
  const { nx, nz, x0, z0, cell } = G,
    W = E.W;
  const pick = new Float32Array(nx * nz).fill(0.5),
    top = new Float32Array(nx * nz).fill(-1e9),
    solid = new Float32Array(nx * nz),
    open = new Float32Array(nx * nz).fill(0.6),
    block = new Float32Array(nx * nz);
  const pk = W._?.basalt?.[0],
    b = (E.perf?.batches || []).find((q) => q.name === 'basalt');
  if (!pk?.meta?.origin || !pk.meta.s?.list || !b?.parts) return null;
  const O = pk.meta.origin,
    nb = pk.meta.s.list.length;
  let pk1 = 0.5;
  const tri = (ax, ay, az, bx, by, bz, cx, cy, cz, s, o, bl) => {
    const ux = (ax - x0) / cell - 0.5,
      uz = (az - z0) / cell - 0.5,
      vx = (bx - x0) / cell - 0.5,
      vz = (bz - z0) / cell - 0.5,
      wx = (cx - x0) / cell - 0.5,
      wz = (cz - z0) / cell - 0.5;
    const i0 = Math.max(0, Math.ceil(Math.min(ux, vx, wx))),
      i1 = Math.min(nx - 1, Math.floor(Math.max(ux, vx, wx)));
    const j0 = Math.max(0, Math.ceil(Math.min(uz, vz, wz))),
      j1 = Math.min(nz - 1, Math.floor(Math.max(uz, vz, wz)));
    if (i0 > i1 || j0 > j1) {
      const i = Math.round(ux),
        j = Math.round(uz);
      if (i >= 0 && j >= 0 && i < nx && j < nz) {
        const k = j * nx + i;
        if (ay > top[k]) {
          top[k] = ay;
          solid[k] = s;
          open[k] = o;
          block[k] = bl;
          pick[k] = pk1;
        }
      }
      return;
    }
    const d = (vz - wz) * (ux - wx) + (wx - vx) * (uz - wz);
    if (Math.abs(d) < 1e-9) return;
    const id = 1 / d;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const l0 = ((vz - wz) * (i - wx) + (wx - vx) * (j - wz)) * id,
          l1 = ((wz - uz) * (i - wx) + (ux - wx) * (j - wz)) * id,
          l2 = 1 - l0 - l1;
        if (l0 < -0.01 || l1 < -0.01 || l2 < -0.01) continue;
        const y = l0 * ay + l1 * by + l2 * cy,
          k = j * nx + i;
        if (y > top[k]) {
          top[k] = y;
          solid[k] = s;
          open[k] = o;
          block[k] = bl;
          pick[k] = pk1;
        }
      }
  };
  for (let m = 0; m < nb && m < b.parts.length; m++) {
    const L = b.parts[m].L[0],
      P = L.positions,
      I = L.indices,
      A = L.attrs;
    if (!P || !I || !A) continue;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t],
        c = I[t + 1],
        e = I[t + 2],
        rub = (A[a * 4 + 3] + A[c * 4 + 3] + A[e * 4 + 3]) / 3;
      const s = rub < 0.3 ? 1 : 0.85 - 0.3 * clamp01((rub - 0.5) * 2);
      tri(
        P[a * 3] + O[0],
        P[a * 3 + 1] + O[1],
        P[a * 3 + 2] + O[2],
        P[c * 3] + O[0],
        P[c * 3 + 1] + O[1],
        P[c * 3 + 2] + O[2],
        P[e * 3] + O[0],
        P[e * 3 + 1] + O[1],
        P[e * 3 + 2] + O[2],
        s,
        A[a * 4],
        0,
      );
    }
  }
  const F = pk.fields,
    n = pk.meta.count || 0;
  if (F.ip0 && F.iu && n) {
    const Q = [0, 1, 2].map((c) => undelta(F['ip' + c])),
      U = F.iu,
      u = (c, i) => U[c * n + i];
    for (let i = 0; i < n; i++) {
      const sa = Math.exp(u(4, i) / 40 - 4),
        sb = Math.exp(u(5, i) / 40 - 4),
        sc = Math.exp(u(6, i) / 40 - 4),
        sc0 = Math.max(sa, sb, sc);
      if (sc0 < 0.45) continue;
      const gx = Q[0][i] / 100 + O[0],
        gy = Q[1][i] / 100 + O[1],
        gz = Q[2][i] / 100 + O[2];
      if (gx < x0 - 4 || gz < z0 - 4 || gx > x0 + nx * cell + 4 || gz > z0 + nz * cell + 4) continue;
      const part = b.parts[nb + u(0, i)];
      if (!part) continue;
      const x = (u(1, i) - 128) / 127,
        y = (u(2, i) - 128) / 127,
        z = (u(3, i) - 128) / 127,
        w = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z));
      const m = [
        (1 - 2 * (y * y + z * z)) * sa,
        2 * (x * y + z * w) * sa,
        2 * (x * z - y * w) * sa,
        2 * (x * y - z * w) * sb,
        (1 - 2 * (x * x + z * z)) * sb,
        2 * (y * z + x * w) * sb,
        2 * (x * z + y * w) * sc,
        2 * (y * z - x * w) * sc,
        (1 - 2 * (x * x + y * y)) * sc,
      ];
      const L = part.L[Math.min(part.L.length - 1, 1)],
        P = L.positions,
        I = L.indices,
        nv = P.length / 3,
        T = new Float32Array(nv * 3);
      for (let v = 0; v < nv; v++) {
        const px = P[v * 3],
          py = P[v * 3 + 1],
          pz = P[v * 3 + 2];
        T[v * 3] = gx + m[0] * px + m[3] * py + m[6] * pz;
        T[v * 3 + 1] = gy + m[1] * px + m[4] * py + m[7] * pz;
        T[v * 3 + 2] = gz + m[2] * px + m[5] * py + m[8] * pz;
      }
      pk1 = ((Math.imul(i + 1, 2654435761) >>> 8) & 1023) / 1023;
      const rub = u(10, i) / 5,
        s = (rub > 0.8 ? 0.7 : 1) * sstep(0.5, 1.2, sc0),
        o = u(9, i) / 31;
      for (let t = 0; t < I.length; t += 3) {
        const a = I[t] * 3,
          c = I[t + 1] * 3,
          e = I[t + 2] * 3;
        tri(T[a], T[a + 1], T[a + 2], T[c], T[c + 1], T[c + 2], T[e], T[e + 1], T[e + 2], s, o, 1);
      }
    }
  }
  return { top, solid, open, block, pick };
}

export function bakeCover(E, site, opt = {}) {
  const W = E.W,
    P = site.P,
    cheap = !!opt.cheap;
  let ax = P[0] - 40,
    bx = P[0] + 32,
    az = P[2] - 36,
    bz = P[2] + 28;
  const trees = (site.trees || []).filter((t) => Math.hypot(t.x - P[0], t.z - P[2]) < 48);
  for (const t of trees) {
    ax = Math.min(ax, t.x - 10);
    bx = Math.max(bx, t.x + 14);
    az = Math.min(az, t.z - 10);
    bz = Math.max(bz, t.z + 12);
  }
  ax = Math.max(ax, P[0] - 56);
  bx = Math.min(bx, P[0] + 48);
  az = Math.max(az, P[2] - 52);
  bz = Math.min(bz, P[2] + 44);
  const lo = 0.5,
    sx0 = site.x0 ?? P[0] - site.R,
    sz0 = site.z0 ?? P[2] - site.R,
    span = 2 * site.R;
  ax = Math.max(ax, sx0 + lo);
  az = Math.max(az, sz0 + lo);
  bx = Math.min(bx, sx0 + span - lo);
  bz = Math.min(bz, sz0 + span - lo);
  const cell = Math.max(cheap ? 0.6 : 0.45, Math.sqrt(((bx - ax) * (bz - az)) / (opt.cells || 20000)));
  const nx = Math.max(8, Math.floor((bx - ax) / cell / 2) * 2),
    nz = Math.max(8, Math.floor((bz - az) / cell / 2) * 2),
    N = nx * nz;
  const G = { nx, nz, x0: ax, z0: az, cell };
  const X = (i) => ax + (i + 0.5) * cell,
    Z = (j) => az + (j + 0.5) * cell;
  let rock = null;
  try {
    rock = rasterRock(E, G);
  } catch (e) {
    if (opt.strict) throw e;
    console.warn('cover: rock survey skipped', e);
  }
  const drawn = typeof W.surfaceHeight === 'function';
  const h = new Float32Array(N),
    solid = new Float32Array(N),
    open = new Float32Array(N),
    lava = new Float32Array(N),
    keep = new Float32Array(N),
    sweep = new Float32Array(N);
  const cs = 4,
    cx = Math.ceil(nx / cs) + 1,
    cz = Math.ceil(nz / cs) + 1,
    cL = new Float32Array(cx * cz),
    cS = new Float32Array(cx * cz),
    cA = new Float32Array(cx * cz);
  for (let j = 0; j < cz; j++)
    for (let i = 0; i < cx; i++) {
      const x = ax + i * cs * cell,
        z = az + j * cs * cell,
        k = j * cx + i;
      cL[k] = site.lava(x, z);
      let loose = 0;
      try {
        const s = W.surfaceAt ? W.surfaceAt(x, z) : null;
        if (s) loose = s.loose ?? 0;
      } catch {}
      cS[k] = 1 - loose;
      cA[k] = site.sample ? site.sample('age', x, z, 0.7) : 0.7;
    }
  const cat = (A, i, j) => {
    const u = (i + 0.5) / cs,
      v = (j + 0.5) / cs,
      a = u | 0,
      b = v | 0,
      fu = u - a,
      fv = v - b,
      k = b * cx + a;
    return (A[k] * (1 - fu) + A[k + 1] * fu) * (1 - fv) + (A[k + cx] * (1 - fu) + A[k + cx + 1] * fu) * fv;
  };
  const D = W._,
    bed = D?.gL || D?.gD;
  let hmin = 1e9,
    hmax = -1e9;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        x = X(i),
        z = Z(j),
        g = (site.hAt || site.H)(x, z);
      let y = g,
        s = cat(cS, i, j) * 0.8,
        o = 0.7;
      if (rock && rock.top[k] > -1e8) {
        y = drawn ? Math.max(g, rock.top[k]) : rock.top[k];
        s = rock.solid[k];
        o = rock.open[k];
      }
      if (bed && Math.abs(x - bed.cx) < bed.size / 2 && Math.abs(z - bed.cz) < bed.size / 2 && bed.at(x, z) > 0.03) {
        s = 0;
        y = Math.max(y, D.gB ? D.gB.at(x, z) : g);
      }
      h[k] = y;
      solid[k] = s;
      open[k] = o;
      lava[k] = cat(cL, i, j);
      keep[k] = site.clear(x, z);
      sweep[k] = site.swept(x, z);
      if (y < hmin) hmin = y;
      if (y > hmax) hmax = y;
    }
  const r1 = Math.max(1, Math.round(1.0 / cell)),
    r3 = Math.round(3 / cell);
  const b1 = blur(h, nx, nz, r1),
    b3 = blur(blur(h, nx, nz, r3), nx, nz, r3),
    hs = blur(h, nx, nz, 1);
  const slope = new Float32Array(N),
    gxA = new Float32Array(N),
    gzA = new Float32Array(N);
  const at = (i, j) => (j < 0 ? 0 : j >= nz ? nz - 1 : j) * nx + (i < 0 ? 0 : i >= nx ? nx - 1 : i);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const gx = (hs[at(i + 1, j)] - hs[at(i - 1, j)]) / (2 * cell),
        gz = (hs[at(i, j + 1)] - hs[at(i, j - 1)]) / (2 * cell);
      gxA[k] = gx;
      gzA[k] = gz;
      slope[k] = Math.hypot(gx, gz);
    }
  const order = new Uint32Array(N);
  for (let k = 0; k < N; k++) order[k] = k;
  order.sort((a, b) => h[b] - h[a]);
  const NB = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, 1.414],
    [-1, 1, 1.414],
    [1, -1, 1.414],
    [-1, -1, 1.414],
  ];
  const flow = new Float32Array(N),
    grit = new Float32Array(N),
    wts = new Float32Array(8),
    idx = new Int32Array(8);
  for (let q = 0; q < N; q++) {
    const k = order[q],
      i = k % nx,
      j = (k / nx) | 0,
      sl = slope[k];
    let f = flow[k] + 0.15 + 0.85 * sstep(0.3, 1.2, sl) + 0.3 * (1 - solid[k]);
    let tot = 0,
      steep = 0;
    for (let d = 0; d < 8; d++) {
      const a = i + NB[d][0],
        b = j + NB[d][1];
      wts[d] = 0;
      if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
      const m = b * nx + a,
        s = (h[k] - h[m]) / (NB[d][2] * cell);
      idx[d] = m;
      if (s > 0) {
        wts[d] = s * s;
        tot += s * s;
        if (s > steep) steep = s;
      }
    }
    const settle = tot > 0 ? (1 - sstep(0.12, 0.6, steep)) * 0.45 + 0.04 : 1;
    const dep = f * settle;
    grit[k] = dep;
    f = (f - dep) * 0.93;
    if (tot > 0) for (let d = 0; d < 8; d++) if (wts[d] > 0) flow[idx[d]] += (f * wts[d]) / tot;
  }
  const [wx, wz] = site.wind || [0.8, 0.6],
    fall = new Float32Array(N),
    burn = new Float32Array(N),
    shade = new Float32Array(N);
  const R = rng((site.seed || 1) + 91);
  for (const t of trees) {
    const cr = Math.max(1.2, t.r || t.h * 0.24),
      amt = t.burnt ? 0.9 : t.dead ? 0.35 : 1;
    const drift = t.h * 0.25,
      reach = cr * 2.5 + t.h * 1.2;
    const i0 = Math.max(0, ((t.x - reach - ax) / cell) | 0),
      i1 = Math.min(nx - 1, ((t.x + reach - ax) / cell) | 0),
      j0 = Math.max(0, ((t.z - reach - az) / cell) | 0),
      j1 = Math.min(nz - 1, ((t.z + reach - az) / cell) | 0);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * nx + i,
          dx = X(i) - t.x,
          dz = Z(j) - t.z,
          d = Math.hypot(dx, dz);
        const al = dx * wx + dz * wz,
          ac = -dx * wz + dz * wx;
        const core = Math.exp(-(d * d) / (2 * (cr * 1.05) ** 2));
        const a2 = (al - drift) / (al > drift ? cr * 2.0 : cr * 1.1),
          c2 = ac / (cr * (1.0 + 0.08 * Math.max(0, al)));
        const tailv = Math.exp(-0.5 * (a2 * a2 + c2 * c2));
        fall[k] += amt * (1.5 * core + 1.0 * tailv);
        shade[k] = Math.max(shade[k], core);
        if (t.burnt) {
          const bb = Math.exp(-0.5 * (((al - 1.0) / (cr * 2.2)) ** 2 + (ac / (cr * 1.7)) ** 2));
          burn[k] = Math.max(burn[k], bb * 1.4);
        }
      }
  }
  const lit = new Float32Array(N),
    mv = Float32Array.from(fall);
  for (let q = 0; q < N; q++) {
    const k = order[q],
      i = k % nx,
      j = (k / nx) | 0;
    let f = mv[k];
    if (f < 1e-3) continue;
    let tot = 0,
      steep = 0;
    for (let d = 0; d < 8; d++) {
      const a = i + NB[d][0],
        b = j + NB[d][1];
      wts[d] = 0;
      if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
      const m = b * nx + a,
        s = (h[k] - h[m]) / (NB[d][2] * cell);
      idx[d] = m;
      if (s > 0) {
        wts[d] = s * s;
        tot += s * s;
        if (s > steep) steep = s;
      }
    }
    const hollow = b1[k] - h[k];
    const stay =
      tot > 0 ? clamp01(0.95 - 0.8 * sstep(0.25, 1.0, steep) + 2.5 * Math.max(0, hollow) + 0.1 * (1 - solid[k])) : 1;
    const dep = f * Math.max(0.12, stay) * (tot > 0 ? 0.75 : 1);
    lit[k] += dep;
    f = (f - dep) * 0.93;
    if (tot > 0) for (let d = 0; d < 8; d++) if (wts[d] > 0) mv[idx[d]] += (f * wts[d]) / tot;
  }
  {
    const si = Math.abs(wx) > 0.38 ? Math.sign(wx) : 0,
      sj = Math.abs(wz) > 0.38 ? Math.sign(wz) : 0,
      carry = new Float32Array(N);
    for (let jj = 0; jj < nz; jj++)
      for (let ii = 0; ii < nx; ii++) {
        const i = si < 0 ? nx - 1 - ii : ii,
          j = sj < 0 ? nz - 1 - jj : jj,
          k = j * nx + i,
          a = i + si,
          b = j + sj;
        let f = carry[k] + lit[k] * 0.35;
        lit[k] *= 0.65;
        if (a < 0 || b < 0 || a >= nx || b >= nz) {
          lit[k] += f;
          continue;
        }
        const m = b * nx + a,
          rise = (h[m] - h[k]) / cell,
          hollow = b1[k] - h[k];
        const stop = clamp01(0.12 + sstep(0.25, 0.9, rise) * 0.8 + Math.max(0, hollow) * 2 + (1 - solid[k]) * 0.08);
        lit[k] += f * stop;
        carry[m] += f * (1 - stop) * 0.9;
      }
  }
  const litB = blur(lit, nx, nz, 1),
    gritB = blur(grit, nx, nz, 1),
    solB = blur(solid, nx, nz, 1),
    burnB = blur(burn, nx, nz, 2);
  const col = new Float32Array(N),
    seed = (site.seed || 1) * 7;
  const cands = [];
  for (let c = 0; c < 900; c++) {
    const i = 6 + ((R() * (nx - 12)) | 0),
      j = 6 + ((R() * (nz - 12)) | 0),
      k = j * nx + i,
      x = X(i),
      z = Z(j);
    if (keep[k] < 2.5 || sweep[k] < 1 || lava[k] < 28 || burnB[k] > 0.05 || litB[k] > 0.5) continue;
    const basin = b3[k] - h[k],
      sl = slope[k];
    let sc =
      solB[k] *
      (0.6 + 0.4 * clamp01(open[k])) *
      (0.7 + 0.5 * sstep(0.2, 0.9, sl)) *
      (1 - 0.5 * sstep(0.5, 1.5, basin)) *
      (0.6 + 0.8 * fbm(x / 11 + 3, z / 11, seed + 11));
    sc *= sstep(28, 45, lava[k]) * (0.6 + 0.4 * R());
    const fpx = site.footprint ? site.footprint(x, h[k], z) : 0.03;
    sc *= fpx < 0.05 ? 1.6 : fpx < 1 ? 1.1 : 0.8;
    sc *= 1.25 - 0.5 * sstep(10, 35, Math.hypot(x - P[0], z - P[2]));
    cands.push({ x, z, sc });
  }
  cands.sort((p, q) => q.sc - p.sc);
  const chosen = [],
    nCol = opt.colonies || (cheap ? 30 : 42);
  for (const c of cands) {
    if (chosen.length >= nCol) break;
    if (chosen.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < 4)) continue;
    chosen.push(c);
  }
  const stamp = (x, z, rad, str) => {
    const el = 1 + R() * 0.9,
      an = R() * 3.14,
      ca = Math.cos(an),
      sa = Math.sin(an),
      ext = rad * el * 1.3;
    const i0 = Math.max(0, ((x - ext - ax) / cell) | 0),
      i1 = Math.min(nx - 1, ((x + ext - ax) / cell) | 0),
      j0 = Math.max(0, ((z - ext - az) / cell) | 0),
      j1 = Math.min(nz - 1, ((z + ext - az) / cell) | 0);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const dx = X(i) - x,
          dz = Z(j) - z,
          p = (dx * ca + dz * sa) / (rad * el),
          q = (-dx * sa + dz * ca) / rad,
          k = j * nx + i;
        col[k] = Math.max(col[k], str * (1 - sstep(0.5, 1.2, Math.sqrt(p * p + q * q))));
      }
  };
  chosen.forEach((c, n) => {
    const u = R(),
      rad = 1.1 + 1.1 * u * u + (n < 6 ? 0.4 : 0);
    stamp(c.x, c.z, rad, 1);
    for (let s = 0, m = 1 + ((R() * 3) | 0); s < m; s++) {
      const a = R() * 6.283,
        d = rad * (1.3 + R() * 1.2);
      stamp(c.x + Math.cos(a) * d, c.z + Math.sin(a) * d, 0.5 + 0.6 * R(), 0.75);
    }
  });
  const contact = new Float32Array(N),
    extra = new Float32Array(N),
    scorch = new Float32Array(N),
    trap = new Float32Array(N);
  const SHADE = { grass: 0.6, shrub: 1, cushion: 0.8, stone: 1, wood: 0.9, char: 0.6, needles: 0 };
  let nMarks = 0;
  const marks = Array.isArray(site.marks) ? site.marks : [];
  let nN = 0,
    nC = 0;
  for (const m of marks) {
    if (m?.kind === 'needles') nN++;
    else if (m?.kind === 'char') nC++;
  }
  const kN = Math.min(1, Math.sqrt(200 / Math.max(1, nN))),
    kC = Math.min(1, Math.sqrt(60 / Math.max(1, nC)));
  for (const m of marks) {
    if (!m || !(m.r > 0) || !Number.isFinite(m.x) || !Number.isFinite(m.z)) continue;
    const kind = m.kind,
      sh = SHADE[kind] ?? 0.8,
      r = Math.min(m.r, 4),
      spread = kind === 'needles' || kind === 'char';
    const rr = spread ? Math.min(4, r * 1.3 + 0.45) : Math.min(4, r * 1.4 + cell * 0.7);
    const share = Math.min(1, (r * r * 3.14) / (cell * cell) + 0.25);
    const i0 = Math.max(0, Math.floor((m.x - rr - ax) / cell)),
      i1 = Math.min(nx - 1, Math.floor((m.x + rr - ax) / cell)),
      j0 = Math.max(0, Math.floor((m.z - rr - az) / cell)),
      j1 = Math.min(nz - 1, Math.floor((m.z + rr - az) / cell));
    if (i0 > i1 || j0 > j1) continue;
    nMarks++;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * nx + i,
          d = Math.hypot(X(i) - m.x, Z(j) - m.z),
          v = 1 - sstep(r * 0.5, rr, d);
        if (v <= 0) continue;
        if (sh > 0) contact[k] = Math.max(contact[k], v * sh * share);
        if (kind === 'needles') extra[k] = Math.min(1, extra[k] + v * kN);
        else if (kind === 'char') scorch[k] = Math.min(1, scorch[k] + v * kC);
        else if (kind === 'stone' || kind === 'wood' || kind === 'shrub') trap[k] = Math.max(trap[k], v * share);
      }
  }
  const out = new Uint8Array(N * 4),
    aux = new Uint8Array(N * 4);
  const sun = site.sun || E.lightConfig?.sun || [-0.9, 0.3, -0.2],
    sunx = sun[0],
    sunz = sun[2];
  let nL = 0,
    nT = 0,
    nG = 0;
  const gain = opt.gain ?? 1;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        x = X(i),
        z = Z(j),
        sl = slope[k],
        hollow = b1[k] - h[k],
        basin = b3[k] - h[k];
      const edge = sstep(0, 4, Math.min(i, j, nx - 1 - i, nz - 1 - j) * cell);
      const free = sstep(0.3, 2.2, keep[k]) * edge,
        swept = 1 - sstep(-0.5, 1.5, sweep[k]);
      const ld = lava[k],
        flat = 1 - sstep(0.55, 1.1, sl);
      const n1 = fbm(x / 9, z / 9, seed),
        n2 = noise(x / 2.3, z / 2.3, seed + 5);
      let L = 1 - Math.exp(-litB[k] * 1.3);
      L =
        L * (0.75 + 0.5 * n2) +
        Math.max(0, Math.min(0.3, hollow)) * 1.2 * sstep(0.03, 0.25, L) +
        trap[k] * 0.3 * sstep(0.05, 0.3, L);
      L = Math.max(L, extra[k] * 0.95);
      L *= (1 - sstep(1.2, 2.4, sl)) * free * (1 - 0.7 * swept) * sstep(6, 14, ld);
      const B = clamp01(Math.max(burnB[k], scorch[k] * 0.8) * (0.8 + 0.5 * n2)) * free;
      L = Math.max(L, B * 0.95 * (1 - sstep(1.6, 3.0, sl)));
      let Gr = 1 - Math.exp(-gritB[k] * 0.22);
      Gr = Gr * 0.9 + Math.max(-0.2, Math.min(0.35, hollow * 1.6)) + 0.25 * sstep(0.1, 0.9, basin) + (n1 - 0.5) * 0.5;
      Gr = clamp01((Gr - 0.35) * 1.5) * flat * free * sstep(4, 10, ld) * (1 - 0.5 * swept);
      const age = 0.55 + 0.45 * sstep(0.2, 0.7, cat(cA, i, j));
      const lee = clamp01(0.5 - (gxA[k] * sunx + gzA[k] * sunz) * -0.6);
      const shelter = 0.75 + 0.35 * sstep(-1.2, 0.6, basin) - 0.5 * sstep(0.25, 0.6, hollow);
      const own = rock && rock.block[k] > 0 ? 1.15 * sstep(0.25, 0.4, rock.pick[k]) : 1;
      let C =
        col[k] *
        1.3 *
        own *
        (0.5 + 0.5 * solB[k]) *
        (solB[k] > 0.05 ? 1 : 0) *
        age *
        shelter *
        (0.85 + 0.3 * lee) *
        (0.7 + 0.4 * clamp01(open[k]));
      C *=
        sstep(18, 38, ld) *
        sstep(0.5, 3.5, keep[k]) *
        edge *
        (1 - 0.85 * swept) *
        (1 - clamp01(B * 2)) *
        (1 - 0.5 * clamp01(L * 1.3)) *
        (1 - 0.4 * shade[k]);
      C = clamp01((C * 1.5 - 0.12) * gain);
      L = clamp01(sstep(0.38, 0.85, L) * gain);
      Gr = clamp01(sstep(cheap ? 0.35 : 0.15, 0.8, Gr) * gain);
      if (C > 0.3) nL++;
      if (L > 0.3) nT++;
      if (Gr > 0.3) nG++;
      out[k * 4] = C * 255;
      out[k * 4 + 1] = L * 255;
      out[k * 4 + 2] = Gr * 255;
      out[k * 4 + 3] = B * 255;
      aux[k * 4] = clamp01(0.5 + gxA[k] * 0.25) * 255;
      aux[k * 4 + 1] = clamp01(0.5 + gzA[k] * 0.25) * 255;
      aux[k * 4 + 2] =
        clamp01(
          sstep(0.1, 0.3, hollow) *
            sstep(0.55, 0.68, n1) *
            sstep(45, 65, ld) *
            (cheap ? 0 : 0.35) *
            free *
            (1 - swept) *
            (1 - B),
        ) * 255;
      aux[k * 4 + 3] = clamp01(contact[k] * free * 0.7) * 255;
    }
  return {
    ...G,
    h,
    hmin,
    hmax,
    map: out,
    aux,
    rock: !!rock,
    trees: trees.length,
    marks: nMarks,
    cover: { lichen: +(nL / N).toFixed(3), litter: +(nT / N).toFixed(3), grit: +(nG / N).toFixed(3) },
  };
}
