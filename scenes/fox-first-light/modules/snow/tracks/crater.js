export const params = {};

export const knobs = { flatten: 0.8, relief: 0.018, size: 1.0, from: 0.05, full: 0.09, loose: 1.0 };

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const u = clamp((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};
function rng(s) {
  let a = s >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function blur(A, n, m, r, passes = 3) {
  let a = Float32Array.from(A),
    b = new Float32Array(A.length);
  const w = 1 / (2 * r + 1);
  for (let p = 0; p < passes; p++) {
    for (let j = 0; j < m; j++) {
      let s = 0;
      const o = j * n;
      for (let i = -r; i <= r; i++) s += a[o + clamp(i, 0, n - 1)];
      for (let i = 0; i < n; i++) {
        b[o + i] = s * w;
        s += a[o + Math.min(n - 1, i + r + 1)] - a[o + Math.max(0, i - r)];
      }
    }
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = -r; j <= r; j++) s += b[clamp(j, 0, m - 1) * n + i];
      for (let j = 0; j < m; j++) {
        a[j * n + i] = s * w;
        s += b[Math.min(m - 1, j + r + 1) * n + i] - b[Math.max(0, j - r) * n + i];
      }
    }
  }
  return a;
}

export function applyTracks(cache, ctx, over) {
  const K = { ...knobs, ...over },
    imp = ctx.impact;
  if (!cache?.data || !imp) return cache;
  let ix = imp.position ? imp.position[0] : imp.x,
    iz = imp.position ? imp.position[2] : imp.z;
  const it = Number.isFinite(imp.t) ? imp.t : imp.t0;
  if (!Number.isFinite(ix) || !Number.isFinite(iz) || !Number.isFinite(it)) return cache;
  const { nx, nz, cell: cs, x0, z0, tnx } = cache,
    { tileOff, keyT, keyI, data } = cache;
  const Rc = clamp(cache.stats?.Rc || (imp.radius || 0.14) * 1.35, 0.1, 0.45);
  const span = Rc * 2.8 + 0.12;
  const I0 = Math.max(0, Math.floor((ix - span - x0) / cs)),
    I1 = Math.min(nx, Math.ceil((ix + span - x0) / cs));
  const J0 = Math.max(0, Math.floor((iz - span - z0) / cs)),
    J1 = Math.min(nz, Math.ceil((iz + span - z0) / cs));
  const n = I1 - I0,
    m = J1 - J0;
  if (n < 8 || m < 8) return cache;
  const N = n * m,
    X = (i) => x0 + (I0 + i + 0.5) * cs,
    Z = (j) => z0 + (J0 + j + 0.5) * cs;
  const slot = (i, j, s) => (s << 10) + (((j & 31) << 5) | (i & 31));
  const tileOf = (i, j) => (j >> 5) * tnx + (i >> 5);
  const hAt = (ti, o, t) => {
    const a = tileOff[ti],
      b = tileOff[ti + 1];
    if (a === b) return 0;
    let k = a;
    while (k + 1 < b && keyT[k + 1] <= t) k++;
    return ((data[(keyI[k] << 10) + o] << 16) >> 16) / 20000;
  };
  const F = new Float32Array(N);
  let sx = 0,
    sz = 0,
    sw = 0,
    deepest = 0;
  for (let j = 0; j < m; j++)
    for (let i = 0; i < n; i++) {
      const gi = I0 + i,
        gj = J0 + j,
        ti = tileOf(gi, gj),
        a = tileOff[ti],
        b = tileOff[ti + 1];
      if (a === b) continue;
      const h = (F[j * n + i] = ((data[slot(gi, gj, keyI[b - 1])] << 16) >> 16) / 20000);
      const dx = X(i) - ix,
        dz = Z(j) - iz;
      if (dx * dx + dz * dz < (Rc * 2) ** 2) {
        if (-h > deepest) deepest = -h;
        if (h < -0.06) {
          sx += dx * -h;
          sz += dz * -h;
          sw -= h;
        }
      }
    }
  if (sw <= 0 || deepest < K.from + 0.03) return cache;
  ix += sx / sw;
  iz += sz / sw;
  const full = Math.min(K.full, Math.max(K.from + 0.02, deepest * 0.65));
  const M = new Float32Array(N),
    cells = (r) => Math.max(1, Math.round(r / cs));
  const Fm = blur(F, n, m, cells(0.012), 2);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        edge = Math.min(i, j, n - 1 - i, m - 1 - j) * cs;
      M[k] =
        ss(K.from, full, -Math.min(F[k], Fm[k])) *
        ss(K.from * 0.7, K.from * 1.2, -F[k]) *
        (1 - ss(Rc * 1.6, Rc * 2.4, Math.hypot(X(i) - ix, Z(j) - iz))) *
        ss(0, 0.05, edge);
    }
  const Mb = blur(M, n, m, cells(0.012), 2);
  for (let k = 0; k < N; k++) M[k] = F[k] > -K.from * 0.7 ? 0 : Math.min(1, 1.1 * Math.sqrt(M[k] * Mb[k]));
  const W = new Float32Array(N),
    FW = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    W[k] = ss(K.from * 0.8, full, -F[k]) * (Mb[k] > 0.02 ? 1 : 0.02);
    FW[k] = F[k] * W[k];
  }
  const nblur = (r) => {
    const a = blur(FW, n, m, r),
      b = blur(W, n, m, r);
    for (let k = 0; k < N; k++) a[k] = b[k] > 1e-4 ? a[k] / b[k] : F[k];
    return a;
  };
  const fine = nblur(cells(0.01)),
    broad = nblur(cells(0.055));
  const R = rng((((ctx.seed || 1) * 2654435761) ^ 0x5bd1e995) >>> 0);
  const D = new Float32Array(N);
  const drift = new Float32Array(N);
  for (let k = 0; k < N; k++) drift[k] = R();
  const dr = blur(drift, n, m, cells(0.03), 2);
  let dmu = 0,
    dsd = 0;
  for (let k = 0; k < N; k++) dmu += dr[k] / N;
  for (let k = 0; k < N; k++) dsd += (dr[k] - dmu) ** 2 / N;
  dsd = Math.sqrt(dsd) || 1;
  const scatter = (step, rmin, rmax, amp, keep) => {
    step *= K.size;
    rmin *= K.size;
    rmax *= K.size;
    const csN = Math.ceil((n * cs) / step),
      csM = Math.ceil((m * cs) / step);
    for (let q = 0; q < csN * csM; q++) {
      const cx = ((q % csN) + R()) * step,
        cz = (((q / csN) | 0) + R()) * step,
        u = R(),
        r = rmin + (rmax - rmin) * u * u + (rmax - rmin) * 0.15 * u;
      const ang = R() * 3.1416,
        asp = 1 + 0.45 * R(),
        tall = 0.5 + 0.45 * R(),
        tx = (R() - 0.5) * 0.9,
        tz = (R() - 0.5) * 0.9,
        p1 = R() * 6.28,
        p2 = R() * 6.28,
        cutz = 0.55 + 0.4 * R(),
        pick = R();
      const ci = (cx / cs) | 0,
        cj = (cz / cs) | 0;
      if (ci >= n || cj >= m) continue;
      const kc = cj * n + ci;
      if (Mb[kc] < 0.05) continue;
      const dens = clamp(0.5 + (0.45 * (dr[kc] - dmu)) / dsd, 0.1, 1);
      if (pick > keep * (0.3 + dens)) continue;
      const ca = Math.cos(ang) / asp,
        sa = Math.sin(ang) / asp,
        ext = Math.ceil((r * asp * 1.35) / cs),
        hgt = amp * ((r / rmax) * 0.7 + 0.4) * tall * (0.6 + 0.5 * dens);
      for (let j = Math.max(0, cj - ext); j <= Math.min(m - 1, cj + ext); j++)
        for (let i = Math.max(0, ci - ext); i <= Math.min(n - 1, ci + ext); i++) {
          const a = (i + 0.5) * cs - cx,
            b = (j + 0.5) * cs - cz,
            lu = (a * ca + b * sa) / r,
            lv = ((b * ca - a * sa) * asp * asp) / r;
          const d2 = lu * lu + lv * lv;
          if (d2 > 1.5) continue;
          const d1 = Math.sqrt(d2),
            cu = d1 > 1e-5 ? lu / d1 : 0,
            cv = d1 > 1e-5 ? lv / d1 : 0,
            d =
              d1 *
              (1 + 0.15 * ((cu * cu - cv * cv) * Math.cos(p2)) + 0.1 * cu * (cu * cu - 3 * cv * cv) * Math.sin(p1));
          if (d >= 1) continue;
          const q1 = 1 - d * d,
            cap = cutz + 0.3 + 0.5 * (tx * lu + tz * lv),
            dm = q1 * q1 * 1.8,
            v = Math.max(0, (dm * cap) / Math.sqrt(dm * dm + cap * cap)) * hgt;
          const k = j * n + i;
          const o = D[k];
          D[k] = Math.sqrt(o * o + v * v) * 0.5 + 0.5 * Math.max(o, v);
        }
    }
  };
  scatter(0.05, 0.03, 0.044, 1.0, 0.6);
  scatter(0.032, 0.022, 0.032, 0.65, 0.7);
  scatter(0.022, 0.017, 0.024, 0.4, 0.6);
  const Ds = blur(D, n, m, 1, 1);
  const Dm = blur(Ds, n, m, cells(0.035));
  let rr = 0,
    rw = 0;
  for (let k = 0; k < N; k++) {
    rr += (Ds[k] - Dm[k]) ** 2 * M[k];
    rw += M[k];
  }
  rr = Math.sqrt(rr / (rw || 1)) || 1;
  const C = new Float32Array(N);
  const e = cells(0.02);
  for (let k = 0; k < N; k++)
    if (M[k] > 0) {
      const i = k % n,
        j = (k - i) / n,
        gx = broad[j * n + Math.min(n - 1, i + e)] - broad[j * n + Math.max(0, i - e)],
        gz = broad[Math.min(m - 1, j + e) * n + i] - broad[Math.max(0, j - e) * n + i];
      const lie = 1 - 0.55 * ss(0.6, 1.4, Math.hypot(gx, gz) / (2 * e * cs));
      const band = fine[k] - broad[k] + 0.5 * (F[k] - fine[k]);
      C[k] =
        M[k] *
        (-K.flatten * clamp(band, -0.06, 0.06) + K.relief * 0.6 * lie * clamp((Ds[k] - 0.7 * Dm[k]) / rr, -3, 3));
    }
  for (let pass = 0; pass < 3; pass++) {
    let s = 0;
    for (let k = 0; k < N; k++) s += C[k];
    const off = s / (rw || 1);
    for (let k = 0; k < N; k++)
      if (M[k] > 0) {
        C[k] -= off * M[k];
        const top = -K.from * 0.9 - F[k];
        if (C[k] > top) C[k] = Math.max(0, top);
      }
  }
  const probe = [];
  for (let j = 0; j < m; j += 5)
    for (let i = 0; i < n; i += 5)
      if (M[j * n + i] > 0.3)
        probe.push([tileOf(I0 + i, J0 + j), ((J0 + j) & 31) * 32 + ((I0 + i) & 31), F[j * n + i]]);
  const vol = (t) => {
    let s = 0;
    for (const [ti, o, f] of probe) s += Math.max(0, f - hAt(ti, o, t));
    return s;
  };
  let peakT = it,
    peak = 0;
  const vs = [];
  for (let s = 0; s <= 40; s++) {
    const t = it + s * 0.15,
      v = vol(t);
    vs.push(v);
    if (v > peak) {
      peak = v;
      peakT = t;
    }
  }
  let setT = peakT + 1;
  for (let s = Math.round((peakT - it) / 0.15); s < vs.length; s++)
    if (vs[s] < peak * 0.25) {
      setT = it + s * 0.15;
      break;
    }
  setT = clamp(setT, it + 0.8, it + 4);
  const set0 = Math.min(peakT, it + 1, setT - 0.5);
  const gain = (t) => 0.4 * ss(it + 0.05, it + 0.5, t) + 0.6 * ss(set0, setT, t);
  const out = data.slice(),
    final = cache.final && cache.final.length === nx * nz ? Float32Array.from(cache.final) : new Float32Array(nx * nz);
  const seen = new Uint8Array(data.length >> 10);
  seen[0] = 1;
  const lq = Math.round(255 * clamp(K.loose));
  const list = [],
    g0 = -K.from * 20000 * 0.6,
    g1 = -Math.max(K.from * 1.2, full * 0.8) * 20000;
  for (let tj = J0 >> 5; tj <= (J1 - 1) >> 5; tj++)
    for (let ti_ = I0 >> 5; ti_ <= (I1 - 1) >> 5; ti_++) {
      const ti = tj * tnx + ti_;
      list.length = 0;
      for (let o = 0; o < 1024; o++) {
        const i = ti_ * 32 + (o & 31) - I0,
          j = tj * 32 + (o >> 5) - J0;
        if (i < 0 || j < 0 || i >= n || j >= m) continue;
        const k = j * n + i;
        if (M[k] > 0.004) list.push(o, C[k] * 20000, M[k]);
      }
      if (!list.length) continue;
      const L = Float32Array.from(list);
      for (let q = tileOff[ti]; q < tileOff[ti + 1]; q++) {
        const s = keyI[q];
        if (seen[s] || keyT[q] <= it) {
          seen[s] = 1;
          continue;
        }
        seen[s] = 1;
        const g = gain(keyT[q]);
        if (g <= 0) continue;
        shift(out, s << 10, L, g, g0, 1 / (g1 - g0), lq);
      }
      const b = tileOff[ti + 1];
      if (b === tileOff[ti]) continue;
      for (let e = 0; e < list.length; e += 3) {
        const o = list[e];
        final[(tj * 32 + (o >> 5)) * nx + ti_ * 32 + (o & 31)] = ((out[(keyI[b - 1] << 10) + o] << 16) >> 16) / 20000;
      }
    }
  const res = { ...cache, data: out, final };
  return ctx.makeCache ? ctx.makeCache(res) : res;
}

function shift(out, O, L, g, g0, ig, lq) {
  const gl = Math.min(1, g * 2.5) * lq;
  for (let e = 0; e < L.length; e += 3) {
    const o = O + L[e],
      w = out[o],
      h = (w << 16) >> 16;
    let u = (h - g0) * ig;
    if (u <= 0) continue;
    if (u > 1) u = 1;
    let nh = Math.round(h + L[e + 1] * g * u);
    if (nh < -32000) nh = -32000;
    let l = w >>> 24;
    if (l < gl) {
      const lt = gl * Math.min(1, L[e + 2] * 2);
      if (lt > l) l = Math.round(lt);
    }
    out[o] = ((nh & 0xffff) | (w & 0xff0000) | (l << 24)) >>> 0;
  }
}
