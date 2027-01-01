export const BASE = 8192,
  BEND0 = 8196,
  BEND_MAX = 1020,
  MASK0 = 9216,
  MASK_MAX = 8000;
export const FIELD_SIZE = MASK0 + MASK_MAX / 4;

export function buildField(T, D, wind, o = {}) {
  const { tris, discs, region } = T;
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  const grow = (x, z, r) => {
    if (!(Math.abs(x) < 1e4 && Math.abs(z) < 1e4)) return;
    x0 = Math.min(x0, x - r);
    x1 = Math.max(x1, x + r);
    z0 = Math.min(z0, z - r);
    z1 = Math.max(z1, z + r);
  };
  for (let i = 0; i < tris.length; i += 3) grow(tris[i], tris[i + 2], 0);
  for (let i = 0; i < discs.length; i += 4) grow(discs[i], discs[i + 2], discs[i + 3]);
  if (region) for (let i = 0; i < region.cells.length; i += 2) grow(region.cells[i], region.cells[i + 1], region.step);
  if (x1 <= x0 - 0.5 || z1 < z0) return null;
  let cell = Math.max(o.cell ?? 0.4, 0.1);
  for (;;) {
    const k = Math.max(1, Math.round(1.5 / cell)),
      c = cell;
    const nx = Math.ceil((x1 - x0) / (c * k)) + 1,
      nz = Math.ceil((z1 - z0) / (c * k)) + 1;
    if (nx * nz * k * k <= MASK_MAX && (nx + 1) * (nz + 1) <= BEND_MAX) break;
    cell *= 1.1;
  }
  const K = Math.max(1, Math.round(1.5 / cell)),
    B = cell * K;
  x0 -= cell;
  z0 -= cell;
  const bnx = Math.ceil((x1 - x0) / B) + 1,
    bnz = Math.ceil((z1 - z0) / B) + 1,
    nx = (bnx - 1) * K + 1,
    nz = (bnz - 1) * K + 1;
  if (nx * nz > MASK_MAX || bnx * bnz > BEND_MAX) return buildField(T, D, wind, { ...o, cell: cell * 1.1 });
  const sub = new Uint8Array(nx * nz),
    Y = new Float32Array(nx * nz).fill(-1e9),
    bits = new Uint8Array(nx * nz),
    seen = region ? new Uint8Array(nx * nz) : null;
  const mark = (c, y, bit) => {
    if (y > Y[c]) Y[c] = y;
    bits[c] |= bit;
  };
  const h = cell / 2;
  for (let t = 0; t < tris.length; t += 9) {
    const ax = tris[t],
      ay = tris[t + 1],
      az = tris[t + 2],
      bx = tris[t + 3],
      by = tris[t + 4],
      bz = tris[t + 5],
      cx = tris[t + 6],
      cy = tris[t + 7],
      cz = tris[t + 8];
    const det = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    const ci = Math.floor((((ax + bx + cx) / 3 - x0) / cell) * 2),
      cj = Math.floor((((az + bz + cz) / 3 - z0) / cell) * 2);
    mark((ci >> 1) + nx * (cj >> 1), (ay + by + cy) / 3, 1 << ((ci & 1) + 2 * (cj & 1)));
    if (Math.abs(det) < 1e-6) continue;
    const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / h - 0.5)),
      i1 = Math.min(nx * 2 - 1, Math.floor((Math.max(ax, bx, cx) - x0) / h - 0.5));
    const j0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - z0) / h - 0.5)),
      j1 = Math.min(nz * 2 - 1, Math.floor((Math.max(az, bz, cz) - z0) / h - 0.5));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const px = x0 + (i + 0.5) * h - ax,
          pz = z0 + (j + 0.5) * h - az,
          u = (px * (cz - az) - (cx - ax) * pz) / det,
          v = ((bx - ax) * pz - px * (bz - az)) / det;
        if (u >= -0.001 && v >= -0.001 && u + v <= 1.001)
          mark((i >> 1) + nx * (j >> 1), ay + u * (by - ay) + v * (cy - ay), 1 << ((i & 1) + 2 * (j & 1)));
      }
  }
  for (let d = 0; d < discs.length; d += 4) {
    const dx = discs[d],
      dy = discs[d + 1],
      dz = discs[d + 2],
      r = discs[d + 3];
    for (let j = Math.max(0, Math.floor((dz - r - z0) / h)); j < Math.min(nz * 2, (dz + r - z0) / h); j++)
      for (let i = Math.max(0, Math.floor((dx - r - x0) / h)); i < Math.min(nx * 2, (dx + r - x0) / h); i++) {
        const x = x0 + (i + 0.5) * h,
          z = z0 + (j + 0.5) * h;
        if ((x - dx) ** 2 + (z - dz) ** 2 > r * r) continue;
        const c = (i >> 1) + nx * (j >> 1),
          g = T.top(x, z),
          y = r > 2 && g > -1e8 ? g : dy;
        if (Y[c] < -1e8) Y[c] = y;
        sub[c] |= 1 << ((i & 1) + 2 * (j & 1));
      }
  }
  if (region) {
    const st = region.step;
    for (let q = 0; q < region.cells.length; q += 2) {
      const xa = region.cells[q] - st,
        za = region.cells[q + 1] - st;
      for (let j = Math.max(0, Math.floor((za - z0) / h)); j < Math.min(nz * 2, (za + 2 * st - z0) / h); j++)
        for (let i = Math.max(0, Math.floor((xa - x0) / h)); i < Math.min(nx * 2, (xa + 2 * st - x0) / h); i++) {
          const c = (i >> 1) + nx * (j >> 1),
            bit = 1 << ((i & 1) + 2 * (j & 1));
          if (seen[c] & bit) continue;
          seen[c] |= bit;
          const y = region.at(x0 + (i + 0.5) * h, z0 + (j + 0.5) * h);
          if (y !== null) mark(c, y, bit);
        }
    }
  }
  const mask = new Float32Array(Math.ceil((nx * nz) / 4) * 4),
    NB = bnx * bnz,
    BY = new Float32Array(NB),
    BN = new Float32Array(NB);
  let area = 0;
  for (let c = 0; c < nx * nz; c++) {
    const b = bits[c] | sub[c];
    if (!b) continue;
    const n = (b & 1) + ((b >> 1) & 1) + ((b >> 2) & 1) + ((b >> 3) & 1);
    area += (n / 4) * cell * cell;
    mask[c] = Math.round(Math.min(1000, Math.max(0, Y[c] + 64)) * 64) * 16 + Math.round(n * 3.75);
    const i = Math.round((c % nx) / K),
      j = Math.round(((c / nx) | 0) / K),
      q = i + bnx * j;
    BY[q] += Y[c];
    BN[q]++;
  }
  if (!area) return null;
  const act = [];
  for (let q = 0; q < NB; q++)
    if (BN[q]) {
      BY[q] /= BN[q];
      act.push(q);
    }
  const src = new Int32Array(NB).fill(-1);
  act.forEach((q, i) => (src[q] = i));
  for (let pass = 0; pass < 2; pass++) {
    const prev = src.slice();
    for (let q = 0; q < NB; q++)
      if (prev[q] < 0) {
        const i = q % bnx,
          j = (q / bnx) | 0;
        for (let b = -1; b <= 1; b++)
          for (let a = -1; a <= 1; a++) {
            if (i + a < 0 || j + b < 0 || i + a >= bnx || j + b >= bnz) continue;
            const r = prev[q + a + b * bnx];
            if (r >= 0) {
              src[q] = r;
              a = b = 2;
            }
          }
      }
  }
  const fps = o.fps ?? 12,
    F = Math.round(D.loop * fps),
    BL = fps * 2,
    WARM = fps * 3,
    SUB = 2,
    dt = 1 / (fps * SUB),
    mixF = o.fine ?? 0.65;
  const NA = act.length,
    hist = new Int16Array(F * NA * 3),
    tr = new Float32Array((F + BL) * 3),
    wv = [0, 0, 0];
  const hz = o.hz ?? 1.2,
    zeta = o.zeta ?? 0.3;
  const tmp = table(D, F, BL, WARM, fps);
  let dev = 0,
    cnt = 0;
  const raw = new Float32Array((F + BL) * NA * 3);
  for (let n = 0; n < NA; n++) {
    const q = act[n],
      x = x0 + (q % bnx) * B,
      z = z0 + ((q / bnx) | 0) * B,
      y = BY[q];
    const s = x * D.dx + z * D.dz,
      c = -x * D.dz + z * D.dx;
    let block = 0;
    for (let d = 1.5; d <= 40; d *= 1.5)
      block = Math.max(block, (T.top(x - D.dx * d, z - D.dz * d) - y - 0.5) / (d * 0.3 + 0.5));
    const expo = 1 - 0.6 * Math.min(1, block);
    const rise = Math.max(-1, Math.min(1.5, T.top(x + D.dx, z + D.dz) - T.top(x, z)));
    const lim = Math.max(0.5, Math.min(1.5, 1.4 - 0.6 * Math.atan(rise)));
    const w0 = 2 * Math.PI * hz * (0.88 + 0.24 * (0.5 + 0.5 * Math.sin(x * 0.9 + 2 * Math.sin(z * 0.7)))),
      sw = s + 2.2 * Math.sin(c * 0.55 + s * 0.21) + 0.8 * Math.sin(c * 1.13 - s * 0.47 + 1.3);
    const E = forcing(
      tmp,
      s,
      sw,
      c,
      wind.spatial
        ? (t) => {
            wind.spatial(x, y + 1, z, t, wv);
            return (wv[0] * D.dx + wv[2] * D.dz) / D.U;
          }
        : null,
    );
    let a = 0.8,
      b = 0,
      va = 0,
      vb = 0;
    for (let k = 0; k < WARM + F + BL; k++) {
      const G = E.g[k],
        u = (1 - mixF) * 1.3 * E.b[k] + mixF * 1.5 * E.f[k] * (1 + 0.35 * Math.tanh(G));
      const Ua = expo * Math.max(0.2, 1 + 0.4 * u),
        Uc = expo * 0.25 * (0.5 * E.l[k] + 0.5 * E.m[k]);
      for (let i = 0; i < SUB; i++) {
        const ra = Ua - 0.08 * va,
          rc = Uc - 0.08 * vb,
          sp = Math.sqrt(ra * ra + rc * rc);
        const drag = (1.9 * w0 * w0 * Math.pow(sp, 1.3)) / (sp || 1),
          qa = Math.max(a, 0);
        const stiff = w0 * w0 * (1 + 1.2 * qa * qa),
          damp = 1 / (1 + (2 * zeta * w0 + 0.08 * drag) * dt);
        va = (va + (drag * ra - stiff * a) * dt) * damp;
        vb = (vb + (drag * 2 * rc - stiff * b) * dt) * damp;
        a += va * dt;
        b += vb * dt;
        if (a > lim) {
          a = lim;
          if (va > 0) va = -0.1 * va;
          vb *= 0.5;
        }
      }
      const f = k - WARM;
      if (f >= 0) {
        tr[f * 3] = a;
        tr[f * 3 + 1] = b;
        tr[f * 3 + 2] = expo;
      }
    }
    for (let f = 0; f < (D.looping === false ? 0 : BL); f++) {
      const u = f / BL,
        m = u * u * (3 - 2 * u),
        j = (F + f) * 3;
      for (let k = 0; k < 2; k++) tr[f * 3 + k] = tr[j + k] + (tr[f * 3 + k] - tr[j + k]) * m;
    }
    const win = Math.min(F >> 1, fps * 3);
    let acc = 0;
    for (let f = -win; f <= win; f++) acc += tr[((f + F) % F) * 3];
    for (let f = 0; f < F; f++) {
      const A = tr[f * 3],
        Bv = tr[f * 3 + 1],
        mean = acc / (2 * win + 1);
      acc += tr[((f + win + 1) % F) * 3] - tr[((f - win + F) % F) * 3];
      const r = (f * NA + n) * 3;
      raw[r] = A - mean;
      raw[r + 1] = Bv;
      raw[r + 2] = A / 1.5;
      dev += (A - mean) ** 2;
      cnt++;
    }
  }
  const sc = 0.5 / Math.sqrt(dev / cnt || 1);
  for (let i = 0; i < F * NA * 3; i += 3) {
    hist[i] = Math.round(Math.tanh(raw[i] * sc) * 32000);
    hist[i + 1] = Math.round(Math.tanh(raw[i + 1] * sc) * 32000);
    hist[i + 2] = Math.round(Math.min(1, raw[i + 2]) * 32000);
  }
  const head = new Float32Array(16);
  head.set([1, x0, z0, cell, nx, nz, bnx, bnz, D.dx, D.dz, 0, 0, 0, 0, 0, K]);
  const out = new Float32Array(NB * 4),
    filled = [];
  for (let q = 0; q < NB; q++) if (src[q] >= 0) filled.push(q);
  return {
    head,
    mask,
    out,
    hist,
    F,
    area,
    cells: NA,
    cell,
    bend: B,
    rms: 0.5 / sc,
    box: [x0, z0, x1, z1],
    sample(t) {
      const x = ((((t / D.loop) % 1) + 1) % 1) * F,
        i = Math.min(F - 1, Math.floor(x)),
        j = (i + 1) % F,
        u = x - i;
      for (let n = 0; n < filled.length; n++) {
        const q = filled[n],
          a = (i * NA + src[q]) * 3,
          b = (j * NA + src[q]) * 3;
        for (let k = 0; k < 3; k++) out[q * 4 + k] = (hist[a + k] + (hist[b + k] - hist[a + k]) * u) / 32000;
      }
      return out;
    },
  };
}

function table(D, F, BL, WARM, fps) {
  const N = WARM + F + BL,
    groups = [
      [D.broad, 'G', 'ph', 0],
      [D.broad, 'A', 'ph', 0],
      [D.broad, 'A', 'ph2', 0],
      [D.fine, 'A', 'ph', 1],
      [D.fine, 'A', 'ph2', 1],
    ];
  const loop = D.loop;
  return {
    N,
    WARM,
    fps,
    loop,
    out: {
      g: new Float32Array(N),
      b: new Float32Array(N),
      l: new Float32Array(N),
      f: new Float32Array(N),
      m: new Float32Array(N),
    },
    groups: groups.map(([L, a, p, w]) => ({
      L,
      a,
      p,
      w,
      C: L.map((m) => Float32Array.from({ length: N }, (_, k) => m[a] * Math.cos((m.w * (k - WARM)) / fps))),
      S: L.map((m) => Float32Array.from({ length: N }, (_, k) => m[a] * Math.sin((m.w * (k - WARM)) / fps))),
    })),
  };
}
function forcing(T, s, sw, c, custom) {
  const keys = ['g', 'b', 'l', 'f', 'm'];
  T.groups.forEach((G, gi) => {
    const o = T.out[keys[gi]];
    o.fill(0);
    if (custom && gi < 3) return;
    G.L.forEach((m, i) => {
      const off = m[G.p] - m.kx * (G.w ? sw : s) - m.kz * c,
        co = Math.cos(off),
        so = Math.sin(off),
        C = G.C[i],
        S = G.S[i];
      for (let k = 0; k < T.N; k++) o[k] += C[k] * co - S[k] * so;
    });
  });
  if (custom) {
    let lp = custom(0);
    for (let k = 0; k < T.N; k++) {
      const v = custom(((((k - T.WARM) / T.fps) % T.loop) + T.loop) % T.loop);
      lp += (v - lp) * (1 / (T.fps * 4));
      T.out.g[k] = (v - 1) * 5;
      T.out.b[k] = (v - lp) * 8;
    }
  }
  return T.out;
}
