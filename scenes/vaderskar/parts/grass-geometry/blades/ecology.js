import { aerialMask } from './aerial.js';
import { rng, clamp, sat, ss, mix, ih, vn, fbm } from './noise.js';
import { KINDS, K, ramp, RAMP } from './plants.js';

function rampInto(out, t) {
  t = sat(t);
  for (let i = 1; i < RAMP.length; i++)
    if (t <= RAMP[i][0]) {
      const a = RAMP[i - 1][0],
        A = RAMP[i - 1][1],
        b = RAMP[i][0],
        B = RAMP[i][1],
        u = (t - a) / (b - a);
      for (let j = 0; j < 3; j++) out[j] = A[j] + (B[j] - A[j]) * u;
      return out;
    }
  return RAMP[RAMP.length - 1][1];
}

function compete(live, S, own, n, NC, step) {
  for (let q = 0; q < live.length; q++) {
    const o = live[q] * NC;
    let b = 0,
      bv = -1e9;
    for (let c = 0; c < NC; c++)
      if (S[o + c] > bv) {
        bv = S[o + c];
        b = c;
      }
    own[live[q]] = b;
  }
  const cnt = new Int32Array(NC),
    prev = own.slice(),
    m = n - 1;
  for (let it = 0; it < 2; it++) {
    for (let q = 0; q < live.length; q++) {
      const k = live[q],
        i = k % n,
        j = (k / n) | 0;
      const l = i - step < 0 ? 0 : i - step,
        r = i + step > m ? m : i + step,
        u = (j - step < 0 ? 0 : j - step) * n,
        d = (j + step > m ? m : j + step) * n,
        o = j * n;
      for (let c = 0; c < NC; c++) cnt[c] = 0;
      let v0;
      if ((v0 = prev[o + r]) >= 0) cnt[v0]++;
      if ((v0 = prev[o + l]) >= 0) cnt[v0]++;
      if ((v0 = prev[d + i]) >= 0) cnt[v0]++;
      if ((v0 = prev[u + i]) >= 0) cnt[v0]++;
      if ((v0 = prev[d + r]) >= 0) cnt[v0]++;
      if ((v0 = prev[u + l]) >= 0) cnt[v0]++;
      if ((v0 = prev[u + r]) >= 0) cnt[v0]++;
      if ((v0 = prev[d + l]) >= 0) cnt[v0]++;
      let b = prev[k],
        bv = S[k * NC + b] + 0.06 * cnt[b];
      for (let c = 0; c < NC; c++)
        if (cnt[c]) {
          const v = S[k * NC + c] + 0.06 * cnt[c];
          if (v > bv) {
            bv = v;
            b = c;
          }
        }
      own[k] = b;
    }
    prev.set(own);
  }
}

function noiseTable(N, seed, base, oct) {
  const T = new Float32Array(N * N),
    R = rng(seed);
  let amp = 1,
    tot = 0;
  for (let o = 0; o < oct; o++) {
    const P = base << o,
      L = new Float32Array(P * P);
    for (let i = 0; i < P * P; i++) L[i] = R() * 2 - 1;
    for (let y = 0; y < N; y++) {
      const fy = (y / N) * P,
        j = fy | 0,
        j1 = (j + 1) % P;
      let v = fy - j;
      v = v * v * (3 - 2 * v);
      for (let x = 0; x < N; x++) {
        const fx = (x / N) * P,
          i = fx | 0,
          i1 = (i + 1) % P;
        let u = fx - i;
        u = u * u * (3 - 2 * u);
        const a = L[j * P + i],
          b = L[j * P + i1],
          c = L[j1 * P + i],
          d = L[j1 * P + i1];
        T[y * N + x] += amp * (a + (b - a) * u + (c - a + (a - b - c + d) * u) * v);
      }
    }
    tot += amp;
    amp *= 0.5;
  }
  let m = 0,
    q = 0;
  for (const v of T) m += v;
  m /= T.length;
  for (const v of T) q += (v - m) ** 2;
  q = Math.sqrt(q / T.length);
  for (let i = 0; i < T.length; i++) T[i] = (T[i] - m) / q;
  const M = N - 1;
  let top = 0;
  for (let i = 0; i < T.length; i++) top = Math.max(top, Math.abs(T[i]));
  const at = (x, y) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      u = x - i,
      v = y - j,
      a = i & M,
      b = j & M,
      c = (i + 1) & M,
      d = (j + 1) & M;
    const p = T[b * N + a],
      r = T[d * N + a];
    const t0 = p + (T[b * N + c] - p) * u,
      t1 = r + (T[d * N + c] - r) * u;
    return t0 + (t1 - t0) * v;
  };
  at.top = top + 0.01;
  return at;
}

function blur(A, n, r) {
  r = Math.max(1, Math.round(r));
  const T = new Float32Array(n * n),
    O = new Float32Array(n * n),
    w = 1 / (2 * r + 1);
  for (let j = 0; j < n; j++) {
    let s = 0;
    const o = j * n;
    for (let i = -r; i <= r; i++) s += A[o + clamp(i, 0, n - 1)];
    for (let i = 0; i < n; i++) {
      T[o + i] = s * w;
      s += A[o + Math.min(n - 1, i + r + 1)] - A[o + Math.max(0, i - r)];
    }
  }
  const S = new Float64Array(n);
  for (let j = -r; j <= r; j++) {
    const o = clamp(j, 0, n - 1) * n;
    for (let i = 0; i < n; i++) S[i] += T[o + i];
  }
  for (let j = 0; j < n; j++) {
    const o = j * n,
      a = Math.min(n - 1, j + r + 1) * n,
      b = Math.max(0, j - r) * n;
    for (let i = 0; i < n; i++) {
      const s = S[i];
      O[o + i] = s * w;
      S[i] = s + (T[a + i] - T[b + i]);
    }
  }
  return O;
}

function distField(mask, n, cell) {
  const D = new Float32Array(n * n),
    big = 1e4,
    a = cell,
    b = cell * 1.4142;
  for (let k = 0; k < n * n; k++) D[k] = mask[k] ? 0 : big;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      let d = D[k];
      if (!d) continue;
      if (i > 0 && D[k - 1] + a < d) d = D[k - 1] + a;
      if (j > 0) {
        if (D[k - n] + a < d) d = D[k - n] + a;
        if (i > 0 && D[k - n - 1] + b < d) d = D[k - n - 1] + b;
        if (i < n - 1 && D[k - n + 1] + b < d) d = D[k - n + 1] + b;
      }
      D[k] = d;
    }
  for (let j = n - 1; j >= 0; j--)
    for (let i = n - 1; i >= 0; i--) {
      const k = j * n + i;
      let d = D[k];
      if (!d) continue;
      if (i < n - 1 && D[k + 1] + a < d) d = D[k + 1] + a;
      if (j < n - 1) {
        if (D[k + n] + a < d) d = D[k + n] + a;
        if (i < n - 1 && D[k + n + 1] + b < d) d = D[k + n + 1] + b;
        if (i > 0 && D[k + n - 1] + b < d) d = D[k + n - 1] + b;
      }
      D[k] = d;
    }
  return D;
}

export const COMM = [
  {
    k: 'lush',
    sc: 5,
    f: (e) =>
      1.3 * ss(0.55, 0.85, e.m) * (0.55 + 0.45 * ss(0.1, 0.5, e.soil)) * (0.6 + 0.4 * e.yard) - 0.5 * e.tr - 0.4 * e.fo,
  },
  { k: 'meadow', sc: 4, f: (e) => 0.85 - 1.3 * Math.abs(e.m - 0.48) + 0.15 * e.soil - 0.4 * e.tr - 0.3 * e.fo },
  {
    k: 'straw',
    sc: 5,
    f: (e) => 1.15 * ss(0.55, 0.2, e.m) * (0.5 + 0.5 * ss(0.1, 0.55, e.soil)) - 0.9 * e.tr - 0.6 * e.fo,
  },
  { k: 'fescue', sc: 4, f: (e) => 0.9 * ss(0.5, 0.1, e.soil) + 0.25 * ss(0.6, 0.2, e.m) - 0.3 * e.tr },
  { k: 'turf', sc: 5, f: (e) => 1.25 * e.tr + 0.25 * e.yard - 0.2 },
  { k: 'litter', sc: 4, f: (e) => -0.15 + 0.4 * e.sh + 0.85 * e.fo + 0.2 * e.tr },
  {
    k: 'herb',
    sc: 4,
    f: (e) => -0.2 + 1.0 * e.wall + 0.3 * ss(0.7, 0.95, e.m) * e.soil + 0.5 * e.sh * e.m + 0.3 * e.fo,
  },
  {
    k: 'heather',
    sc: 6,
    f: (e) => -0.4 + 0.9 * ss(0.55, 0.2, e.m) * ss(0.85, 0.35, e.soil) + 0.7 * e.fo - 1.2 * e.tr - 1.0 * e.yard,
  },
  { k: 'moss', sc: 4, f: (e) => -0.25 + 0.6 * ss(0.35, 0.05, e.soil) * ss(0.2, 0.6, e.m + e.shade * 0.4) + 0.8 * e.fo },
  { k: 'rosette', sc: 3, f: (e) => -0.2 + 1.15 * e.tr * ss(0.2, 0.6, e.m) + 0.35 * e.yard },
];
COMM.forEach((c) => (c.i = K[c.k]));

export const HMAX = 1.0;
export const CMAX = 1.5;
const TABLES = new Map();
function tables(seed) {
  if (!TABLES.has(seed))
    TABLES.set(seed, [
      noiseTable(256, seed * 7 + 1, 8, 4),
      noiseTable(256, seed * 7 + 2, 8, 3),
      noiseTable(256, seed * 7 + 3, 16, 3),
    ]);
  return TABLES.get(seed);
}

export function insetGround(G, cx, cz, size, n) {
  const minX = Math.round(cx - size / 2),
    minZ = Math.round(cz - size / 2),
    cell = size / n,
    gc = G.size / G.n;
  const height = new Float32Array(n * n),
    cover = new Uint8Array(n * n * 8),
    clear = new Float32Array(n * n).fill(99);
  const FC =
    G.fineCover && G.fineCover.n > G.n
      ? G.fineCover
      : { n: G.n, minX: G.minX, minZ: G.minZ, size: G.size, data: G.cover };
  const C = FC.data,
    gn = G.n,
    CL = G.clear,
    fn_ = FC.n,
    fc = FC.size / fn_;
  const FH = G.fine && G.fine.data && G.fine.cell < gc ? G.fine : null;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = minX + (i + 0.5) * cell,
        z = minZ + (j + 0.5) * cell,
        k = j * n + i;
      const fx = clamp((x - G.minX) / gc - 0.5, 0, gn - 1.001),
        fz = clamp((z - G.minZ) / gc - 0.5, 0, gn - 1.001);
      const a = fx | 0,
        b = fz | 0,
        u = fx - a,
        v = fz - b,
        q = b * gn + a;
      if (FH) {
        const m = FH.n,
          hx = clamp((x - FH.x0) / FH.cell, 0, m - 1.001),
          hz = clamp((z - FH.z0) / FH.cell, 0, m - 1.001),
          hi = hx | 0,
          hj = hz | 0,
          hu = hx - hi,
          hv = hz - hj,
          o = hj * m + hi,
          D = FH.data;
        height[k] = (D[o] * (1 - hu) + D[o + 1] * hu) * (1 - hv) + (D[o + m] * (1 - hu) + D[o + m + 1] * hu) * hv;
      } else
        height[k] =
          (G.height[q] * (1 - u) + G.height[q + 1] * u) * (1 - v) +
          (G.height[q + gn] * (1 - u) + G.height[q + gn + 1] * u) * v;
      const cx = clamp((x - FC.minX) / fc - 0.5, 0, fn_ - 1.001),
        cz = clamp((z - FC.minZ) / fc - 0.5, 0, fn_ - 1.001),
        ci = cx | 0,
        cj = cz | 0,
        cu = cx - ci,
        cv = cz - cj,
        o = (cj * fn_ + ci) * 8,
        o2 = o + fn_ * 8;
      for (let c = 0; c < 8; c++)
        cover[k * 8 + c] =
          (C[o + c] * (1 - cu) + C[o + 8 + c] * cu) * (1 - cv) + (C[o2 + c] * (1 - cu) + C[o2 + 8 + c] * cu) * cv + 0.5;
      if (CL) clear[k] = CL[Math.round(fz) * gn + Math.round(fx)];
    }
  const feet = G.feet || [];
  if (feet.length && fn_ === G.n) {
    for (let k = 0; k < n * n; k++) cover[k * 8 + 7] = 0;
    for (const bd of feet) {
      const w = (bd.w || 4) / 2,
        d = (bd.d || 4) / 2,
        r = Math.hypot(w, d) + cell,
        c = Math.cos(bd.rotY || 0),
        s = Math.sin(bd.rotY || 0);
      const i0 = Math.max(0, ((bd.x - r - minX) / cell) | 0),
        i1 = Math.min(n - 1, ((bd.x + r - minX) / cell) | 0);
      const j0 = Math.max(0, ((bd.z - r - minZ) / cell) | 0),
        j1 = Math.min(n - 1, ((bd.z + r - minZ) / cell) | 0);
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const dx = minX + (i + 0.5) * cell - bd.x,
            dz = minZ + (j + 0.5) * cell - bd.z;
          const e = Math.max(Math.abs(c * dx - s * dz) - w, Math.abs(s * dx + c * dz) - d),
            o = (j * n + i) * 8 + 7;
          cover[o] = Math.max(cover[o], Math.round(255 * sat(1 - (e + cell * 0.5) / cell)));
        }
    }
  }
  return {
    n,
    minX,
    minZ,
    size,
    height,
    cover,
    clear,
    heightAt: G.heightAt,
    heroes: G.heroes,
    trees: G.trees,
    feet: G.feet,
    refined: G.refined,
    capAt: G.capAt,
    chapel: G.chapel,
  };
}

export function coverShare(g, s, f, r, p, sh, b, refined, gain = 1) {
  const v = sat(g + s);
  if (refined) return sat(v * gain) * (1 - ss(0.35, 0.8, p)) * (1 - ss(0.3, 0.7, b));
  let c = sat(Math.pow(v, 0.8) * 1.1 * gain);
  c = Math.max(c, 0.6 * ss(0.4, 0.9, f) * (1 - ss(0.5, 0.9, r)));
  return c * (1 - 0.3 * ss(0.5, 1, f));
}

function shapeEach(o, G, nz, fn) {
  const n = G.n,
    cell = G.size / n;
  const each = (x0, z0, x1, z1, f) => {
    if (x1 < G.minX || z1 < G.minZ || x0 > G.minX + G.size || z0 > G.minZ + G.size) return;
    const i0 = clamp(((x0 - G.minX) / cell) | 0, 0, n - 1),
      i1 = clamp(((x1 - G.minX) / cell) | 0, 0, n - 1),
      j0 = clamp(((z0 - G.minZ) / cell) | 0, 0, n - 1),
      j1 = clamp(((z1 - G.minZ) / cell) | 0, 0, n - 1);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) f(j * n + i, G.minX + (i + 0.5) * cell, G.minZ + (j + 0.5) * cell);
  };
  const soft = o.soft || 0.5,
    rag = o.rag ?? 0.6 * soft,
    W = o.w ?? 1;
  if (o.pts) {
    const P = o.pts,
      m = soft * 2 + rag * 2,
      xs = P.map((p) => p[0]),
      zs = P.map((p) => p[1]);
    each(Math.min(...xs) - m, Math.min(...zs) - m, Math.max(...xs) + m, Math.max(...zs) + m, (k, x, z) => {
      let inside = false,
        d2 = 1e9;
      for (let a = 0, b = P.length - 1; a < P.length; b = a++) {
        const [ax, az] = P[a],
          [bx, bz] = P[b];
        if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
        const ex = bx - ax,
          ez = bz - az,
          t = sat(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1));
        d2 = Math.min(d2, (x - ax - ex * t) ** 2 + (z - az - ez * t) ** 2);
      }
      const sc = Math.max(0.8, soft);
      const sd =
        (inside ? 1 : -1) * Math.sqrt(d2) + rag * (nz(x, z, sc, 51) + (o.rag ? 0.5 * nz(x, z, sc * 2.5, 53) : 0));
      const w = ss(-soft, soft, sd) * W;
      if (w > 0) fn(k, w);
    });
    return;
  }
  const R = Math.max(o.rx, o.rz) * 1.6,
    c = Math.cos(o.rot || 0),
    s = Math.sin(o.rot || 0);
  each(o.x - R, o.z - R, o.x + R, o.z + R, (k, x, z) => {
    const dx = x - o.x,
      dz = z - o.z,
      a = (dx * c + dz * s) / o.rx,
      b = (-dx * s + dz * c) / o.rz;
    const w = ss(1.2, 0.6, Math.hypot(a, b) + 0.22 * nz(x, z, Math.min(2, 0.5 + 0.3 * Math.min(o.rx, o.rz)), 50)) * W;
    if (w > 0) fn(k, w);
  });
}
const shapeNoise = (seed) => {
  const nC = tables(seed)[2];
  return (x, z, sc, o) => nC((x / sc) * 32 + o * 57.3, (z / sc) * 32 + o * 91.7);
};

export function fineMask(FC, gain = 1, over = [], seed = 1) {
  const n = FC.n,
    N = n * n,
    C = FC.data,
    cell = FC.size / n,
    out = new Uint8Array(N * 2),
    M = new Uint8Array(N),
    O = new Uint8Array(N);
  for (let k = 0; k < N; k++) {
    const o = k * 8;
    if (C[o + 1] | C[o + 3])
      out[k * 2] =
        coverShare(C[o + 1] / 255, C[o + 3] / 255, 0, 0, C[o + 5] / 255, 0, C[o + 7] / 255, true, gain) * 255 + 0.5;
  }
  const nz = shapeNoise(seed);
  let away = null;
  if (over.some((o) => o.fill && o.reach)) {
    for (let k = 0; k < N; k++) O[k] = out[k * 2] >= 128 ? 1 : 0;
    away = distField(O, n, cell);
    O.fill(0);
  }
  for (const o of over) {
    if (o.fill)
      shapeEach({ ...o, soft: cell * 0.6, rag: o.rag ?? 0.3 }, FC, nz, (k, w) => {
        if (o.reach) w *= ss(o.reach + 0.4, o.reach - 0.4, away[k]);
        const v = 255 * w * o.fill * (1 - ss(0.3, 0.7, C[k * 8 + 7] / 255));
        if (v > out[k * 2]) out[k * 2] = v;
      });
  }
  if (globalThis.__vkStage)
    for (const q of globalThis.__vkStage.zones) {
      if (q.grass === undefined) continue;
      const i0 = Math.max(0, Math.floor((q.box[0] - FC.minX) / cell)),
        i1 = Math.min(n, Math.ceil((q.box[2] - FC.minX) / cell)),
        j0 = Math.max(0, Math.floor((q.box[1] - FC.minZ) / cell)),
        j1 = Math.min(n, Math.ceil((q.box[3] - FC.minZ) / cell));
      for (let j = j0; j < j1; j++)
        for (let i = i0; i < i1; i++) {
          const w = q.w(FC.minX + (i + 0.5) * cell, FC.minZ + (j + 0.5) * cell);
          if (w > 0) out[(j * n + i) * 2] *= 1 + (q.grass - 1) * w;
        }
    }
  aerialMask(FC, out);
  for (let k = 0; k < N; k++) {
    if (out[k * 2] < 128) M[k] = 1;
    else O[k] = 1;
  }
  const D = distField(M, n, cell),
    E = distField(O, n, cell);
  for (let k = 0; k < N; k++) {
    const d = O[k] ? D[k] - cell * 0.5 : cell * 0.5 - E[k];
    out[k * 2 + 1] = sat(0.5 + d / 8) * 255 + 0.5;
  }
  return out;
}

export function growEcology(G, L, sun, wind, seed = 1, over = [], opt = {}) {
  const refined = !!G.refined;
  if (refined) over = over.filter((o) => !o.raw).map((o) => ({ ...o, cov: undefined, crack: undefined }));
  const n = G.n,
    N = n * n,
    cell = G.size / n,
    H = G.height,
    C = G.cover;
  const F = () => new Float32Array(N);
  const ch = (c) => {
    const A = F();
    for (let k = 0; k < N; k++) A[k] = C[k * 8 + c] / 255;
    return A;
  };
  const rock = ch(0),
    grass = ch(1),
    dry0 = ch(2),
    shrub = ch(3),
    forest = ch(4),
    path = ch(5),
    shore = ch(6),
    built = ch(7);
  const X = (i) => G.minX + (i + 0.5) * cell,
    Z = (j) => G.minZ + (j + 0.5) * cell;
  const [nA, nB, nC] = tables(seed);
  const nz = (T, x, z, sc, o = 0) => T((x / sc) * 32 + o * 57.3, (z / sc) * 32 + o * 91.7);
  const ci_ = (x) => clamp(((x - G.minX) / cell) | 0, 0, n - 1),
    cj_ = (z) => clamp(((z - G.minZ) / cell) | 0, 0, n - 1);
  const each = (x0, z0, x1, z1, fn) => {
    if (x1 < G.minX || z1 < G.minZ || x0 > G.minX + G.size || z0 > G.minZ + G.size) return;
    for (let j = cj_(z0), je = cj_(z1); j <= je; j++)
      for (let i = ci_(x0), ie = ci_(x1); i <= ie; i++) fn(j * n + i, X(i), Z(j));
  };
  let pd = null;
  const paths = (Array.isArray(L.paths) ? L.paths : []).filter((p) => p && (p.pts || p.points));
  if (paths.length && !refined) {
    pd = F().fill(1e3);
    for (const p of paths) {
      const pts = p.pts || p.points,
        hw = clamp((p.w || 1.2) * 0.28, 0.3, 0.65),
        R = hw + 6;
      for (let s = 0; s + 1 < pts.length; s++) {
        const [ax, az] = pts[s],
          [bx, bz] = pts[s + 1],
          ex = bx - ax,
          ez = bz - az,
          l2 = ex * ex + ez * ez || 1;
        each(Math.min(ax, bx) - R, Math.min(az, bz) - R, Math.max(ax, bx) + R, Math.max(az, bz) + R, (k, x, z) => {
          x -= ax;
          z -= az;
          const t = sat((x * ex + z * ez) / l2),
            d = Math.hypot(x - ex * t, z - ez * t) - hw;
          if (d < pd[k]) pd[k] = d;
        });
      }
    }
    const soft = Math.max(0.25, cell * 0.6);
    for (let k = 0; k < N; k++)
      if (pd[k] < 1e3) {
        const x = X(k % n),
          z = Z((k / n) | 0),
          d = pd[k] + 0.2 * nz(nC, x, z, 1.5, 60);
        grass[k] = sat(grass[k] + Math.min(path[k], Math.max(0, 1 - grass[k] - rock[k] - shrub[k])));
        path[k] = ss(soft, -soft, d);
        pd[k] = Math.max(0, d);
      }
  }
  const heroes = G.heroes || L.shrubs || [],
    trees = G.trees || L.trees || [];
  const near = F(),
    shadeN = F();
  const hl = Math.hypot(sun[0], sun[2]) || 1,
    sx = sun[0] / hl,
    sz = sun[2] / hl;
  for (const t of heroes) {
    const r = (t.r || 1) + 1.5;
    each(t.x - r - 2, t.z - r - 2, t.x + r + 2, t.z + r + 2, (k, x, z) => {
      near[k] = Math.max(near[k], ss(r, r * 0.5, Math.hypot(x - t.x, z - t.z)));
      shadeN[k] = Math.max(shadeN[k], ss(r, r * 0.4, Math.hypot(x - t.x + sx * 1.2, z - t.z + sz * 1.2)));
    });
  }
  for (const t of trees) {
    const r = (t.r || 2) * 1.1;
    each(t.x - r, t.z - r, t.x + r, t.z + r, (k, x, z) => {
      forest[k] = Math.max(forest[k], 0.45 * ss(r, r * 0.3, Math.hypot(x - t.x, z - t.z)));
    });
  }
  const veg = F(),
    gain = opt.cover ?? 1;
  for (let k = 0; k < N; k++)
    veg[k] = coverShare(grass[k], shrub[k], forest[k], rock[k], path[k], shore[k], built[k], refined, gain);
  const snz0 = shapeNoise(seed);
  const mk = (f) => {
    const M = new Uint8Array(N);
    for (let k = 0; k < N; k++) M[k] = f(k) ? 1 : 0;
    return M;
  };
  const away = over.some((o) => o.fill && o.reach)
    ? distField(
        mk((k) => veg[k] > 0.5),
        n,
        cell,
      )
    : null;
  for (const o of over)
    if (o.fill)
      shapeEach({ ...o, soft: Math.max(0.3, cell * 0.6), rag: o.rag ?? 0.3 }, G, snz0, (k, w) => {
        if (o.reach) w *= ss(o.reach + 0.4, o.reach - 0.4, away[k]);
        const v = w * o.fill * (1 - ss(0.3, 0.7, built[k]));
        if (v > veg[k]) {
          veg[k] = v;
          path[k] *= 1 - w;
        }
      });
  const Hc = F();
  for (let k = 0; k < N; k++) Hc[k] = Math.max(H[k], -1);
  const b1 = blur(blur(Hc, n, 2.5 / cell), n, 2.5 / cell),
    b2 = blur(blur(Hc, n, 10 / cell), n, 10 / cell);
  const dRock = distField(
    mk((k) => veg[k] < 0.5 && path[k] < 0.3 && built[k] < 0.5),
    n,
    cell,
  );
  const dSoil = distField(
    mk((k) => veg[k] > 0.5),
    n,
    cell,
  );
  const dPath = distField(
    mk((k) => path[k] > 0.4),
    n,
    cell,
  );
  if (pd) for (let k = 0; k < N; k++) if (pd[k] < 1e3) dPath[k] = pd[k];
  const dBuilt = distField(
    mk((k) => built[k] > 0.5),
    n,
    cell,
  );
  const shB = blur(shrub, n, 3 / cell);
  let hsig = opt.hsig;
  if (!hsig) {
    let hs = 0,
      hc = 0;
    for (let k = 0; k < N; k += 7)
      if (veg[k] > 0.5) {
        hs += (b1[k] - Hc[k]) ** 2;
        hc++;
      }
    hsig = clamp(Math.sqrt(hs / Math.max(1, hc)), 0.03, 0.5);
  }
  const waz = Math.atan2(wind[1], wind[0]),
    ca = Math.cos(waz),
    sa = Math.sin(waz);
  const forced = new Uint8Array(N);
  const snz = shapeNoise(seed);
  const ovEach = (o, fn) => shapeEach(o, G, snz, fn);
  for (const o of over)
    if (o.cov > 0 || o.rim > 0 || o.crack > 0 || o.fill > 0)
      ovEach({ ...o, soft: Math.max(o.soft || 0.5, cell) }, (k) => {
        forced[k] = 1;
      });
  const keepDry = F(),
    full = F(),
    held = F(),
    weeds = F(),
    calm = F(),
    cov = F(),
    moist = F(),
    soil = F(),
    tram = F(),
    tall = F(),
    dry = F(),
    tone = F(),
    comb = F(),
    lodge = F(),
    flow = F(),
    rim = F(),
    crack = F(),
    cap = F().fill(CMAX);
  const own = new Int8Array(N).fill(-1),
    own2 = new Int8Array(N),
    mixw = F(),
    ftype = new Uint8Array(N);
  const NC = COMM.length,
    S = new Float32Array(N * NC);
  const e = { shade: 0.5, soil: 0.5, m: 0.5, tr: 0.5, wall: 0.5, yard: 0.5, sh: 0.5, fo: 0.5 },
    live = [];
  const gstep = Math.max(1, Math.round(1 / cell));
  const CL = G.clear || null;
  const core = L.coreBounds;
  const fit = COMM.map((c) => c.f),
    fitSc = COMM.map((c) => c.sc * 1.8);
  const row = (j) => {
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        h = H[k];
      if (h < 0.15 || built[k] > 0.9) continue;
      const x = X(i),
        z = Z(j);
      const gx = (Hc[j * n + Math.min(n - 1, i + gstep)] - Hc[j * n + Math.max(0, i - gstep)]) / (2 * gstep * cell);
      const gz = (Hc[Math.min(n - 1, j + gstep) * n + i] - Hc[Math.max(0, j - gstep) * n + i]) / (2 * gstep * cell);
      const slope = refined ? 0 : Math.hypot(gx, gz);
      const hol = clamp((b1[k] - h) / hsig, -2.5, 2.5),
        hol2 = clamp((b2[k] - h) / (hsig * 4), -2, 2);
      const bare = refined
        ? 0
        : (1 - ss(0.45, 0.85, shore[k])) *
          (1 - ss(0.25, 0.75, path[k])) *
          ss(0.15, 0.5, h) *
          (1 - ss(1.0, 1.6, slope)) *
          (1 - ss(0.3, 0.7, built[k]));
      let g = veg[k];
      if (!refined) {
        g = sat(veg[k] + (veg[k] > 0.05 && veg[k] < 0.95 ? 0.06 * hol : 0)) * bare;
        g = Math.max(g, 0.55 * near[k] * bare);
      }
      const nearSoil = ss(7, 1, dSoil[k]);
      if (!refined && g < 0.5 && bare > 0.3 && nearSoil > 0) {
        const u = x * 0.8 + z * 0.6,
          v = -x * 0.6 + z * 0.8;
        const c1 = 1 - Math.abs(nz(nB, u * 0.35, v, 16, 3)) * 7,
          c2 = 1 - Math.abs(nz(nA, v * 0.5, u, 10, 5)) * 8;
        const gate = ss(0.0, 0.8, nz(nC, x, z, 6, 2));
        crack[k] = sat(Math.max(c1, c2 * 0.8)) * gate * nearSoil * bare;
      }
      if (g < 0.03 && crack[k] < 0.05 && !forced[k] && !(dSoil[k] < (refined ? 1.2 : 1.6) && (refined || bare > 0.5)))
        continue;
      cov[k] = g;
      if (CL && CL[k] < CMAX) cap[k] = Math.max(0.25, CL[k]);
      const warpX = x + 2.5 * nz(nB, x, z, 12, 1),
        warpZ = z + 2.5 * nz(nB, x, z, 12, 2);
      const expo = -(gx * sx + gz * sz);
      e.shade = sat(-expo * 3 + 0.3);
      e.soil = refined
        ? sat(0.15 + ss(0, 5, dRock[k]) * 0.75 + 0.15 * hol + 0.15 * nz(nA, warpX, warpZ, 7, 4))
        : sat(
            ss(0, 4, dRock[k]) * 0.55 +
              0.45 * ss(0.25, 0.8, grass[k] + shrub[k]) +
              0.12 * hol +
              0.12 * nz(nA, warpX, warpZ, 7, 4),
          );
      e.m = sat(
        (refined ? 0.76 - 0.54 * dry0[k] : 0.88 - 0.72 * dry0[k]) +
          0.08 * hol +
          0.06 * hol2 -
          0.06 * (1 - e.soil) -
          clamp(expo, -0.4, 0.4) * 0.3 +
          0.08 * nz(nA, warpX, warpZ, 18, 6) +
          0.06 * nz(nC, warpX, warpZ, 2.5, 7) +
          0.15 * shB[k] +
          0.2 * shadeN[k],
      );
      e.tr = sat(
        Math.max(
          dPath[k] - 0.5 * nC.top > 1.8 ? 0 : ss(1.8, 0.2, dPath[k] + 0.5 * nz(nC, x, z, 3, 8)),
          0.8 * ss(0.05, 0.4, path[k]),
        ),
      );
      const wall = dBuilt[k] - 0.35 * nC.top > 1.5 ? 0 : ss(1.5, 0.6, dBuilt[k] + 0.35 * nz(nC, x, z, 3, 9));
      e.wall = wall === 0 ? 0 : wall * ss(-0.8, 0.2, nz(nA, x, z, 8, 10));
      e.yard = ss(14, 4, dBuilt[k]);
      e.sh = sat(Math.max(shrub[k], 0.6 * near[k]));
      e.fo = sat(forest[k]);
      moist[k] = e.m;
      soil[k] = e.soil;
      tram[k] = e.tr;
      const u = (warpX * ca + warpZ * sa) * 0.6,
        v = -warpX * sa + warpZ * ca;
      for (let c = 0; c < NC; c++) S[k * NC + c] = fit[c](e) + 0.25 * nz(c & 1 ? nA : nB, u, v, fitSc[c], c + 11);
      live.push(k);
      comb[k] = waz + 1.3 * nz(nA, x, z, 14, 30) + 0.5 * nz(nC, x, z, 3, 31);
      lodge[k] = sat(0.35 + 0.15 * nz(nB, u, v, 6, 32));
      weeds[k] = 0.3 * e.yard * ss(0.5, 0.75, e.m) * (1 - e.tr);
      calm[k] = ss(-1.1, 0.9, nz(nA, warpX, warpZ, 16, 38) + 0.4 * nz(nB, x, z, 6, 39));
      tone[k] = nz(nB, warpX, warpZ, 14, 33) * 0.7 + nz(nC, x, z, 3, 34) * 0.35;
      tall[k] = 1 + 0.25 * nz(nA, u, v, 5, 35) + 0.15 * nz(nC, x, z, 1.4, 36) + 0.15 * (e.m - 0.5) + 0.1 * hol;
      if (!refined)
        rim[k] =
          1 *
          ss(-0.3, 0.9, nz(nB, x, z, 6, 37)) *
          bare *
          (1 - e.tr) *
          ss(0.5, 2, dBuilt[k]) *
          Math.max(ss(0.97, 0.85, g), ss(2.5, 1, dRock[k]));
      const fl = nz(nB, u, v, 7, 40) + 0.5 * nz(nC, x, z, 2, 41);
      if (fl > 2.2 && e.m > 0.35) {
        flow[k] = ss(2.2, 2.8, fl) * 0.06;
        ftype[k] = e.m > 0.6 ? 1 : nz(nA, x, z, 25, 42) > 0.8 ? 3 : 2;
      } else {
        const hd = nz(nA, u, v, 6, 43);
        flow[k] = ss(0.5, 1.8, hd) * (1 - e.tr) * ss(0.3, 0.7, e.soil);
        ftype[k] = 0;
      }
    }
  };
  for (let j = 0; j < n; j++) row(j);
  const hard = F().fill(99),
    bed = F(),
    Y = G.chapel;
  if (Y && G.capAt)
    each(Y.x - Y.reach, Y.z - Y.reach, Y.x + Y.reach, Y.z + Y.reach, (k, x, z) => {
      hard[k] = G.capAt(x, z);
    });
  for (const [oi, o] of over.entries()) {
    const ci = COMM.findIndex((c) => c.k === o.kind);
    ovEach(o, (k, w) => {
      if (S[k * NC] === 0 && S[k * NC + 1] === 0) return;
      if (ci >= 0) {
        let top = -1e9;
        for (let c = 0; c < NC; c++) if (c !== ci && S[k * NC + c] > top) top = S[k * NC + c];
        S[k * NC + ci] = mix(S[k * NC + ci], Math.max(S[k * NC + ci], top + 1.5), w) + 0.5 * w;
      }
      if (o.cov !== undefined) cov[k] = mix(cov[k], o.cov * (1 - ss(0.3, 0.7, built[k])), w);
      if (o.cov !== undefined && o.cov > 0.5) soil[k] = Math.max(soil[k], w);
      if (o.rim !== undefined) rim[k] = mix(rim[k], o.rim, w);
      if (o.crack !== undefined) crack[k] = mix(crack[k], o.crack, w);
      if (o.calm !== undefined) calm[k] = mix(calm[k], o.calm, w);
      if (o.keepDry) keepDry[k] = Math.max(keepDry[k], w);
      if (o.full) full[k] = Math.max(full[k], w);
      if (o.weeds !== undefined) weeds[k] = mix(weeds[k], o.weeds, w);
      if (o.m !== undefined) moist[k] = mix(moist[k], o.m, w);
      if (o.h !== undefined) {
        tall[k] = mix(tall[k], o.h * (1 + 0.12 * nz(nC, X(k % n), Z((k / n) | 0), 1.2, 36)), w);
        held[k] = Math.max(held[k], w);
      }
      if (o.tone !== undefined) tone[k] = mix(tone[k], o.tone, w);
      if (o.tr !== undefined) tram[k] = mix(tram[k], o.tr, w);
      if (o.flow !== undefined) {
        if (w > 0.3) {
          ftype[k] = o.flow;
          flow[k] = w * (o.fd ?? 0.8) * (0.75 + 0.25 * sat(0.5 + nz(nC, X(k % n), Z((k / n) | 0), 0.6, 52)));
        }
      }
    });
  }
  if (Y && G.capAt) {
    const ci = (n) => COMM.findIndex((c) => c.k === n),
      iH = ci('herb'),
      iT = ci('turf'),
      iL = ci('lush');
    each(Y.x - Y.reach, Y.z - Y.reach, Y.x + Y.reach, Y.z + Y.reach, (k, x, z) => {
      const hc = hard[k];
      if (hc > 50 || (S[k * NC] === 0 && S[k * NC + 1] === 0)) return;
      const w = Y.weedAt(x, z);
      let top = -1e9;
      for (let c = 0; c < NC; c++) top = Math.max(top, S[k * NC + c]);
      if (w > 0.4) {
        S[k * NC + iH] = top + 2;
        tall[k] = 1.15;
        moist[k] = 0.9;
        tram[k] = 0;
        weeds[k] = 0;
        flow[k] = 0;
        held[k] = 1;
        bed[k] = 1;
        return;
      }
      if (hc < 0.1) {
        S[k * NC + iT] = top + 2;
        tall[k] = 1.0;
        tram[k] = 0;
        weeds[k] = 0;
        flow[k] = 0;
        held[k] = 1;
      } else if (hc < 0.3 && keepDry[k] < 0.5) {
        if (S[k * NC + iL] < top) S[k * NC + iL] = top + 1;
        S[k * NC + iH] = Math.min(S[k * NC + iH], top - 1);
        moist[k] = Math.max(moist[k], 0.9);
      }
      if (hc < 0.2) {
        weeds[k] *= ss(0.12, 0.16, hc);
        if (ftype[k] === 0) flow[k] = 0;
      }
    });
  }
  compete(live, S, own, n, NC, Math.max(1, Math.round(1.2 / cell)));
  const share = {};
  let nshare = 0;
  const tally = new Int32Array(NC),
    kinds = COMM.map((c) => KINDS[c.i]);
  const mixes = COMM.map((c) => !!KINDS[c.i].grass && c.k !== 'fescue' && c.k !== 'litter'),
    lush = COMM.map((c) => c.k === 'lush');
  const finish = () => {
    for (let q0 = 0; q0 < live.length; q0++) {
      const k = live[q0],
        c = own[k];
      let b = c,
        bv = -1e9;
      for (let q = 0; q < NC; q++)
        if (q !== c && S[k * NC + q] > bv) {
          bv = S[k * NC + q];
          b = q;
        }
      own2[k] = b;
      mixw[k] = (mixes[b] && !lush[c] ? 0.12 : 0) + 0.35 * ss(0.4, 0, S[k * NC + c] - bv);
      const kd = kinds[c];
      if (cov[k] > 0.3) {
        tally[c]++;
        nshare++;
      }
      const edge = refined
        ? mix(mix(0.6, 1, ss(0.3, 2.5, dRock[k])), 1, Math.max(0.5 * held[k], full[k]))
        : mix(0.65, 1, Math.max(ss(0, 2.5, dRock[k]), ss(0.5, 0.9, cov[k])));
      const foot = kd.grass ? mix(mix(0.6, 1, ss(0.5, 2.5, dBuilt[k])), 1, held[k]) : 1;
      tall[k] = clamp(
        kd.h * clamp(tall[k], 0.5, 2.0) * edge * foot * (1 - 0.4 * tram[k]),
        0.03,
        Math.min(HMAX, cap[k] * 0.85 + 0.04),
      );
      if (!kd.grass) weeds[k] = 0;
      if (hard[k] < 50) tall[k] = Math.min(tall[k], hard[k] * (bed[k] ? 1 : 0.85));
      dry[k] = sat(0.08 + 0.86 * (1 - moist[k]) + kd.dry * 0.8 + 0.04 * tone[k]);
      dry[k] = Math.max(dry[k], 0.34 * ss(14, 26, dBuilt[k]));
      if (!kd.grass && ftype[k] === 0) flow[k] = 0;
    }
  };
  finish();
  if (nshare) {
    const seen = new Uint8Array(NC);
    let left = 0;
    for (let c = 0; c < NC; c++) if (tally[c]) left++;
    for (let q = 0; left > 0; q++) {
      const k = live[q],
        c = own[k];
      if (cov[k] > 0.3 && !seen[c]) {
        seen[c] = 1;
        left--;
        share[kinds[c].name] = (share[kinds[c].name] || 0) + tally[c];
      }
    }
  }
  if (L.stage)
    for (const q of L.stage.zones)
      if (q.grass !== undefined)
        each(q.box[0], q.box[1], q.box[2], q.box[3], (k, x, z) => {
          const w = q.w(x, z);
          if (w > 0) {
            const m = 1 + (q.grass - 1) * w;
            cov[k] *= m;
            crack[k] *= m;
            full[k] *= m;
            rim[k] *= m;
          }
        });
  const br = Math.max(1, 0.6 / cell);
  const liveMask = F();
  for (let k = 0; k < N; k++) liveMask[k] = own[k] >= 0 ? 1 : 0;
  const tallS = blur(tall, n, br),
    wS = blur(liveMask, n, br),
    dryS = blur(dry, n, br);
  for (const k of live) {
    const w = wS[k] || 1;
    tall[k] = bed[k]
      ? Math.min(tall[k], Math.max(hard[k], 0.2))
      : Math.min(mix(tall[k], tallS[k] / w, 0.5), cap[k], hard[k] * 0.85);
    if (hard[k] < cap[k]) cap[k] = Math.max(0.05, hard[k]);
    dry[k] = mix(dry[k], dryS[k] / w, 0.5);
  }
  if (cell < 0.6 && !refined) {
    const cs = blur(cov, n, Math.max(1, 0.3 / cell));
    for (let k = 0; k < N; k++) cov[k] = cs[k];
  }
  const light = opt.noLight ? { ceil: F(), face: F() } : canopyLight(tall, Hc, cov, n, cell, opt.light || sun);
  const A = new Uint8Array(N * 4),
    B = new Uint8Array(N * 4),
    Cc = new Uint8Array(N * 4),
    D = new Uint8Array(N * 4),
    E = new Uint8Array(N * 4);
  const q8 = (v) => (sat(v) * 255 + 0.5) | 0;
  const mean = KINDS.map((kd) => (kd.grass ? null : kd.pal[0].map((v, i) => (v + kd.pal[1][i]) / 2)));
  mean[K.heather] = mean[K.heather].map((v, i) => mix(v, KINDS[K.heather].pal[5][i], 0.1));
  const rd = [0, 0, 0],
    r6 = ramp(0.6);
  for (let k = 0; k < N; k++) {
    D[k * 4 + 1] = 128;
    Cc[k * 4] = Cc[k * 4 + 1] = 128;
  }
  const pack = () => {
    for (let q0 = 0; q0 < live.length; q0++) {
      const k = live[q0];
      const o = k * 4,
        c = COMM[own[k]].i,
        c2 = COMM[own2[k]].i;
      A[o] = q8(cov[k]);
      A[o + 1] = q8(dry[k]);
      A[o + 2] = q8(tall[k] / HMAX);
      A[o + 3] = q8(flow[k]);
      const cq = cap[k] < CMAX ? clamp(Math.round((cap[k] / CMAX) * 60), 1, 60) : 0;
      B[o] = c;
      B[o + 1] = c2;
      B[o + 2] = q8(mixw[k]);
      B[o + 3] = ftype[k] | (cq << 2);
      Cc[o] = q8(0.5 + 0.5 * Math.cos(comb[k]));
      Cc[o + 1] = q8(0.5 + 0.5 * Math.sin(comb[k]));
      Cc[o + 2] = q8(lodge[k]);
      Cc[o + 3] = q8(refined ? full[k] : Math.max(rim[k], crack[k]));
      const t = 1 + 0.1 * clamp(tone[k], -2, 2.5);
      if (cov[k] < 0.15 && crack[k] > 0) {
        E[o] = q8(r6[0] * 1.5);
        E[o + 1] = q8(r6[1] * 1.5);
        E[o + 2] = q8(r6[2] * 1.5);
      } else {
        const g = mean[c] && mean[c2] ? rd : rampInto(rd, dry[k]),
          ca_ = mean[c] || g,
          cb = mean[c2] || g,
          w = mixw[k];
        E[o] = q8(mix(ca_[0], cb[0], w) * t * 1.5);
        E[o + 1] = q8(mix(ca_[1], cb[1], w) * t * 1.5);
        E[o + 2] = q8(mix(ca_[2], cb[2], w) * t * 1.5);
      }
      E[o + 3] = Math.max(1, q8(0.5 + 0.2 * tone[k]));
      D[o] = q8(light.ceil[k] / HMAX);
      D[o + 1] = q8(0.5 + 0.5 * light.face[k]);
      D[o + 2] = q8(refined ? weeds[k] : crack[k]);
      D[o + 3] = KINDS[c].grass
        ? 204 + 51 * sat(calm[k])
        : c === K.heather
          ? 0
          : c === K.herb || c === K.rosette || c === K.weed
            ? 128
            : 64;
    }
  };
  pack();
  let front = live;
  for (let pass = 0; pass < 3; pass++) {
    const next = [];
    for (const k of front) {
      const i = k % n,
        p = k * 4;
      for (let d = 0; d < 4; d++) {
        const q = d === 0 ? (i < n - 1 ? k + 1 : -1) : d === 1 ? (i > 0 ? k - 1 : -1) : d === 2 ? k + n : k - n;
        if (q < 0 || q >= N) continue;
        const o = q * 4;
        if (E[o + 3]) continue;
        E[o] = E[p];
        E[o + 1] = E[p + 1];
        E[o + 2] = E[p + 2];
        E[o + 3] = E[p + 3];
        A[o + 1] = A[p + 1];
        A[o + 2] = A[p + 2] >> 1;
        D[o + 3] = D[p + 3];
        Cc[o] = Cc[p];
        Cc[o + 1] = Cc[p + 1];
        Cc[o + 2] = Cc[p + 2];
        B[o] = B[p];
        B[o + 1] = B[p + 1];
        B[o + 3] = B[p + 3];
        next.push(q);
      }
    }
    front = next;
  }
  for (const s in share) share[s] = +(share[s] / Math.max(1, nshare)).toFixed(3);
  const relight = (sun) => {
    const l = canopyLight(tall, Hc, cov, n, cell, sun);
    for (const k of live) {
      D[k * 4] = q8(l.ceil[k] / HMAX);
      D[k * 4 + 1] = q8(0.5 + 0.5 * l.face[k]);
    }
  };
  return {
    relight,
    n,
    minX: G.minX,
    minZ: G.minZ,
    size: G.size,
    A,
    B,
    C: Cc,
    D,
    E,
    veg,
    cov,
    tall,
    moist,
    soil,
    dRock,
    dPath,
    dBuilt,
    tram,
    share,
    rock,
    shrub,
    forest,
    path,
    shore,
    built,
    grass,
    dry0,
    Hc,
    b1,
    hsig,
    core,
    held,
    keepDry,
    dry,
    bed,
    live,
    hard,
  };
}

export function canopyLight(tall, H, cov, n, cell, sun) {
  const N = n * n,
    ceil = new Float32Array(N),
    face = new Float32Array(N);
  const hl = Math.hypot(sun[0], sun[2]) || 1,
    dx = sun[0] / hl,
    dz = sun[2] / hl;
  const rise = Math.min(sun[1] / hl, 1.6) * 0.6;
  const rel = new Float32Array(N);
  for (let k = 0; k < N; k++) rel[k] = tall[k] * 0.85 * sat(cov[k] * 1.5);
  const sm = blur(rel, n, Math.max(1, Math.round(1.0 / cell)));
  const st = Math.max(1, 0.5 / cell),
    steps = Math.ceil(2.5 / (cell * st));
  const r = Math.max(1, 1.5 / cell);
  const axis = (f, mul) => {
    const T = new Int32Array(n);
    for (let i = 0; i < n; i++) T[i] = clamp(Math.round(f(i)), 0, n - 1) * mul;
    return T;
  };
  const CX = [],
    CY = [],
    drop = new Float64Array(steps + 1);
  for (let s = 1; s <= steps; s++) {
    CX[s] = axis((i) => i + dx * s * st, 1);
    CY[s] = axis((j) => j + dz * s * st, n);
    drop[s] = s * st * cell * rise;
  }
  const ax = axis((i) => i - dx * r, 1),
    ay = axis((j) => j - dz * r, n),
    bx = axis((i) => i + dx * r, 1),
    by = axis((j) => j + dz * r, n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (cov[k] < 0.03) continue;
      let c = -1e9;
      for (let s = 1; s <= steps; s++) {
        const v = rel[CY[s][j] + CX[s][i]] - drop[s];
        if (v > c) c = v;
      }
      ceil[k] = clamp(c, 0, HMAX);
      const g = sm[ay[j] + ax[i]] - sm[by[j] + bx[i]];
      face[k] = clamp(g / 0.2, -1, 1);
    }
  return { ceil, face };
}
