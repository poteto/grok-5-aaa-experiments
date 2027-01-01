//
import { rand } from './rutil.js';
import { F32, boxBlur, downsample, upsample, sortByHeight, ss } from './grid.js';

//
export function smoothDir(h, n, cell, f, r) {
  const m = n / f,
    b = boxBlur(downsample(h, n, f), m, r, 1),
    gx = F32(m * m),
    gz = F32(m * m),
    c = 0.5 / (cell * f);
  for (let j = 1; j < m - 1; j++)
    for (let i = 1; i < m - 1; i++) {
      const k = j * m + i;
      gx[k] = (b[k + 1] - b[k - 1]) * c;
      gz[k] = (b[k + m] - b[k - m]) * c;
    }
  return f === 1 ? { gx, gz } : { gx: upsample(gx, m, f, false), gz: upsample(gz, m, f, false) };
}

//
function stroke(out, n, ax, az, bx, bz, a0, a1, wl, wr) {
  const w = Math.max(wl, wr),
    ex = bx - ax,
    ez = bz - az,
    il = 1 / (ex * ex + ez * ez || 1);
  const i0 = Math.max(0, Math.floor(Math.min(ax, bx) - w)),
    i1 = Math.min(n - 1, Math.ceil(Math.max(ax, bx) + w));
  const j0 = Math.max(0, Math.floor(Math.min(az, bz) - w)),
    j1 = Math.min(n - 1, Math.ceil(Math.max(az, bz) + w));
  const il2 = Math.sqrt(il),
    iwl = 1 / wl,
    iwr = 1 / wr;
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const px = i - ax,
        pz = j - az;
      let u = (px * ex + pz * ez) * il;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const qx = px - ex * u,
        qz = pz - ez * u,
        side = ex * pz - ez * px;
      const d = Math.sqrt(qx * qx + qz * qz) * (side > 0 ? iwl : iwr);
      if (d >= 1) continue;
      const v = (a0 + (a1 - a0) * u) * (1 - d),
        k = j * n + i;
      if (v > out[k]) out[k] = v;
    }
}

//
//
export function strokes(n, cell, dir, W, seed, { spacing, len, wid, amp, wander = 0.25, steps = 6, grow = 0 }) {
  const R = rand(seed),
    out = F32(n * n),
    sp = spacing / cell,
    L = len / cell / steps,
    w = wid / cell;
  for (let gz = 0; gz < n; gz += sp)
    for (let gx = 0; gx < n; gx += sp) {
      let x = gx + R() * sp,
        z = gz + R() * sp;
      const r0 = R(),
        r1 = R(),
        r2 = R(),
        r3 = R(),
        r4 = R();
      const k0 = (z | 0) * n + (x | 0);
      if (W[k0] <= 0.05 || r0 > W[k0]) continue;
      const A = amp * (0.5 + r1) * Math.min(1, 0.4 + W[k0]),
        ww = w * (0.7 + 0.6 * r2),
        wl = ww * (0.7 + 0.6 * r3),
        wr = ww * (1.3 - 0.6 * r3);
      const ns = Math.max(2, Math.round(steps * (0.6 + 0.8 * r4)));
      let ang = Math.atan2(-dir.gz[k0], -dir.gx[k0]) + (R() - 0.5) * wander * 2;
      const env = (t) =>
        grow
          ? Math.min(1, t * 3) * (1 - ss(0.7, 1, t)) * (1 - grow + grow * t * 1.3)
          : Math.min(1, t * 4) * Math.min(1, (1 - t) * 2.5);
      let prev = 0;
      for (let s = 0; s < ns; s++) {
        const k = (z | 0) * n + (x | 0),
          dx = dir.gx[k],
          dz = dir.gz[k];
        if (dx * dx + dz * dz < 0.04) break;
        let da = Math.atan2(-dz, -dx) - ang;
        da -= 6.2832 * Math.round(da / 6.2832);
        ang += da * 0.6 + (R() - 0.5) * wander;
        const nx = x + Math.cos(ang) * L,
          nz = z + Math.sin(ang) * L;
        if (nx < 1 || nz < 1 || nx > n - 2 || nz > n - 2) break;
        const cur = s === ns - 1 ? 0 : A * env((s + 1) / ns) * (0.75 + 0.5 * R());
        stroke(out, n, x, z, nx, nz, prev, cur, wl, wr);
        prev = cur;
        x = nx;
        z = nz;
      }
    }
  return out;
}

//
//
//
export function vcut(h, n, cell, W, a0, K, dmax, wall, minH, seed = 1) {
  const N = n * n,
    sh = 31 - Math.clz32(n),
    ord = sortByHeight(h),
    A = F32(N).fill(1),
    D = F32(N);
  const jit = jitterTable(seed, 0.2),
    rc = new Float64Array(4),
    lut = F32(1024);
  for (let a = 0; a < 1024; a++) lut[a] = Math.min(dmax, K * Math.pow(a, 0.45));
  for (let s = N - 1; s >= 0; s--) {
    const k = ord[s];
    if (h[k] < minH) break;
    const i = k & (n - 1),
      j = k >> sh;
    if (i < 1 || j < 1 || i > n - 2 || j > n - 2) continue;
    receivers(h, k, n, rc, jit);
    if (rc[0] >= 0) A[rc[0]] += A[k];
    const a = A[k] - a0;
    if (a > 0) D[k] = W[k] * lut[a < 1023 ? a | 0 : 1023];
  }
  const w1 = wall * cell,
    w2 = w1 * 1.4142;
  for (let j = 1; j < n - 1; j++)
    for (let i = 1, k = j * n + 1; i < n - 1; i++, k++) {
      let v = D[k],
        t;
      t = D[k - 1] - w1;
      if (t > v) v = t;
      t = D[k - n] - w1;
      if (t > v) v = t;
      t = D[k - n - 1] - w2;
      if (t > v) v = t;
      t = D[k - n + 1] - w2;
      if (t > v) v = t;
      D[k] = v;
    }
  for (let j = n - 2; j > 0; j--)
    for (let i = n - 2, k = j * n + i; i > 0; i--, k--) {
      let v = D[k],
        t;
      t = D[k + 1] - w1;
      if (t > v) v = t;
      t = D[k + n] - w1;
      if (t > v) v = t;
      t = D[k + n + 1] - w2;
      if (t > v) v = t;
      t = D[k + n - 1] - w2;
      if (t > v) v = t;
      D[k] = v;
    }
  for (let k = 0; k < N; k++) h[k] -= D[k];
  return D;
}

//
export function receivers(h, k, n, out, jit) {
  const y = h[k];
  let b1 = 0,
    m1 = -1,
    b2 = 0,
    m2 = -1,
    t,
    d;
  t = k + 1;
  d = (y - h[t]) * jit[t & 4095];
  if (d > b1) {
    b2 = b1;
    m2 = m1;
    b1 = d;
    m1 = t;
  } else if (d > b2) {
    b2 = d;
    m2 = t;
  }
  t = k - 1;
  d = (y - h[t]) * jit[t & 4095];
  if (d > b1) {
    b2 = b1;
    m2 = m1;
    b1 = d;
    m1 = t;
  } else if (d > b2) {
    b2 = d;
    m2 = t;
  }
  t = k + n;
  d = (y - h[t]) * jit[t & 4095];
  if (d > b1) {
    b2 = b1;
    m2 = m1;
    b1 = d;
    m1 = t;
  } else if (d > b2) {
    b2 = d;
    m2 = t;
  }
  t = k - n;
  d = (y - h[t]) * jit[t & 4095];
  if (d > b1) {
    b2 = b1;
    m2 = m1;
    b1 = d;
    m1 = t;
  } else if (d > b2) {
    b2 = d;
    m2 = t;
  }
  t = k + n + 1;
  d = (y - h[t]) * 0.7071 * jit[t & 4095];
  if (d > b1) {
    b2 = b1;
    m2 = m1;
    b1 = d;
    m1 = t;
  } else if (d > b2) {
    b2 = d;
    m2 = t;
  }
  t = k + n - 1;
  d = (y - h[t]) * 0.7071 * jit[t & 4095];
  if (d > b1) {
    b2 = b1;
    m2 = m1;
    b1 = d;
    m1 = t;
  } else if (d > b2) {
    b2 = d;
    m2 = t;
  }
  t = k - n + 1;
  d = (y - h[t]) * 0.7071 * jit[t & 4095];
  if (d > b1) {
    b2 = b1;
    m2 = m1;
    b1 = d;
    m1 = t;
  } else if (d > b2) {
    b2 = d;
    m2 = t;
  }
  t = k - n - 1;
  d = (y - h[t]) * 0.7071 * jit[t & 4095];
  if (d > b1) {
    b2 = b1;
    m2 = m1;
    b1 = d;
    m1 = t;
  } else if (d > b2) {
    b2 = d;
    m2 = t;
  }
  out[0] = m1;
  out[1] = m2;
  out[2] = b1;
  out[3] = b2;
}
export function jitterTable(seed, amt) {
  let rs = (seed * 2654435761) | 1;
  const jit = F32(4096);
  for (let q = 0; q < 4096; q++) {
    rs ^= rs << 13;
    rs ^= rs >>> 17;
    rs ^= rs << 5;
    jit[q] = 1 + amt * (2 * ((rs >>> 8) / 16777216) - 1);
  }
  return jit;
}
