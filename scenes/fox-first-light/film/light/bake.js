import { FL_N, FL_LEVELS } from './api.js';

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function hash(x, y) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function vnoise(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j,
    a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v);
  const p = hash(i, j),
    q = hash(i + 1, j),
    r = hash(i, j + 1),
    s = hash(i + 1, j + 1);
  return p + (q - p) * a + (r - p) * b + (p - q - r + s) * a * b;
}
export const fbm = (x, y, o = 3) => {
  let s = 0,
    a = 0.5,
    t = 0;
  for (let i = 0; i < o; i++) {
    s += a * vnoise(x, y);
    t += a;
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 5.3;
    a *= 0.5;
  }
  return s / t;
};

function blur(src, N, r, passes = 2) {
  let a = Float32Array.from(src),
    b = new Float32Array(N * N);
  r = Math.max(1, Math.round(r));
  for (let p = 0; p < passes; p++)
    for (const [st, ln] of [
      [1, N],
      [N, 1],
    ]) {
      for (let j = 0; j < N; j++) {
        const o = j * ln;
        let s = 0;
        const at = (i) => a[o + (i < 0 ? 0 : i >= N ? N - 1 : i) * st];
        for (let i = -r; i <= r; i++) s += at(i);
        for (let i = 0; i < N; i++) {
          b[o + i * st] = s / (2 * r + 1);
          s += at(i + r + 1) - at(i - r);
        }
      }
      [a, b] = [b, a];
    }
  return a;
}

function upsample(g, M, N) {
  if (M === N) return g;
  const o = new Float32Array(N * N);
  for (let j = 0; j < N; j++) {
    const y = clamp(((j + 0.5) / N) * M - 0.5, 0, M - 1.001),
      y0 = y | 0,
      fy = y - y0;
    for (let i = 0; i < N; i++) {
      const x = clamp(((i + 0.5) / N) * M - 0.5, 0, M - 1.001),
        x0 = x | 0,
        fx = x - x0,
        k = y0 * M + x0;
      o[j * N + i] = (g[k] * (1 - fx) + g[k + 1] * fx) * (1 - fy) + (g[k + M] * (1 - fx) + g[k + M + 1] * fx) * fy;
    }
  }
  return o;
}

function sweep(l, k, { ux, uz, rise, ang, skip, outer, samp }) {
  const N = FL_N,
    E = l.E,
    c = E / N,
    H = l.H;
  const major = Math.abs(ux) >= Math.abs(uz);
  const su = major ? ux : uz,
    sv = major ? uz : ux,
    dir = su > 0 ? 1 : -1;
  const step = c / Math.abs(su),
    off = sv / Math.abs(su);
  const idx = major ? (a, b) => b * N + a : (a, b) => a * N + b;
  const pos = (a, b) => {
    const p = ((a + 0.5) / N - 0.5) * E,
      q = ((b + 0.5) / N - 0.5) * E;
    return major ? [p, q] : [q, p];
  };
  const C = new Float32Array(N * N),
    Dd = new Float32Array(N * N);
  const lag = Math.max(1, Math.round(skip / step));
  const CE = new Float32Array(N * N),
    PE = new Float32Array(N * N);
  const get = (A, a, b) => {
    const bb = clamp(b, 0, N - 1.001),
      b0 = bb | 0,
      f = bb - b0;
    return A[idx(a, b0)] * (1 - f) + A[idx(a, b0 + 1)] * f;
  };
  for (let s = 0; s < N; s++) {
    const a = dir > 0 ? N - 1 - s : s,
      up = a + dir;
    for (let b = 0; b < N; b++) {
      const q = idx(a, b),
        bb = b + off;
      let cc, dd;
      if (up < 0 || up >= N || bb < 0 || bb > N - 1) {
        if (outer) {
          const [x, z] = pos(a, b);
          cc = Math.max(samp(outer.Cs, outer.E, x, z), samp(outer.H, outer.E, x, z));
          dd = samp(outer.D, outer.E, x, z);
        } else {
          cc = -1e4;
          dd = 0;
        }
      } else {
        const hu = get(H, up, bb),
          cu = get(C, up, bb);
        if (hu >= cu) {
          cc = hu - step * rise;
          dd = step;
        } else {
          cc = cu - step * rise;
          dd = get(Dd, up, bb) + step;
        }
      }
      C[q] = cc;
      Dd[q] = dd;
      let ce = cc,
        de = dd;
      const a2 = a + dir * lag,
        b2 = b + off * lag;
      if (a2 >= 0 && a2 < N && b2 >= 0 && b2 <= N - 1) {
        const hu = get(H, a2, b2),
          cu = get(C, a2, b2),
          dist = lag * step;
        if (hu >= cu) {
          ce = hu - dist * rise;
          de = dist;
        } else {
          ce = cu - dist * rise;
          de = get(Dd, a2, b2) + dist;
        }
      }
      const w = Math.max(de * ang, c * 0.12, 0.05);
      CE[q] = Math.max(ce, H[q] - 4 * w - 20);
      PE[q] = Math.min(w, 60);
    }
  }
  l.Cs = C;
  l.D = Dd;
  return { CE, PE };
}

export function bakeLand(src) {
  const t0 = performance.now(),
    N = FL_N,
    L = src.sun,
    hl = Math.hypot(L[0], L[2]) || 1;
  const ux = L[0] / hl,
    uz = L[2] / hl,
    rise = Math.max(L[1], 0.01) / hl;
  const CH = src.canopyH || 14;
  const LV = src.levels || FL_LEVELS;
  const lv = LV.map((E, k) => {
    const M = Math.min(N, src.samples?.[k] || N),
      g = new Float32Array(M * M);
    for (let j = 0; j < M; j++)
      for (let i = 0; i < M; i++) {
        const h = src.height(((i + 0.5) / M - 0.5) * E, ((j + 0.5) / M - 0.5) * E);
        g[j * M + i] = Number.isFinite(h) ? h : 0;
      }
    const C = Math.min(N, src.coverSamples || 128),
      c = new Float32Array(C * C);
    if (src.cover)
      for (let j = 0; j < C; j++)
        for (let i = 0; i < C; i++)
          c[j * C + i] = clamp(src.cover(((i + 0.5) / C - 0.5) * E, ((j + 0.5) / C - 0.5) * E) || 0);
    let can = upsample(c, C, N);
    if (src.trees?.length && (k === 0 || !src.cover)) {
      const t = new Float32Array(N * N),
        cell = E / N;
      for (const tr of src.trees) {
        const h = tr.h || 12,
          cr = Math.max(cell * 0.75, Math.min(4.5, Math.max(1, h * 0.18)));
        const ci = (tr.x / E + 0.5) * N - 0.5,
          cj = (tr.z / E + 0.5) * N - 0.5,
          R = Math.ceil(cr / cell);
        if (ci < -R || cj < -R || ci > N + R || cj > N + R) continue;
        const w = (tr.dense ?? 0.35) * Math.min(1, (h * 0.18 * 2) / cell + 0.2);
        for (let b = -R; b <= R; b++)
          for (let a = -R; a <= R; a++) {
            const x = Math.round(ci) + a,
              y = Math.round(cj) + b;
            if (x < 0 || y < 0 || x >= N || y >= N) continue;
            const d = (Math.hypot(x - ci, y - cj) * cell) / cr;
            if (d < 1) t[y * N + x] += w * (1 - d * d);
          }
      }
      const tb = blur(t, N, Math.max(1, 1.5 / cell));
      const keep = src.cover ? (src.treeMix ?? 1) : 1,
        R = src.treeReach || 1e9;
      can = can.map((v, i) => {
        const s = 1 - Math.exp(-tb[i] * 1.5);
        const d = Math.hypot(((i % N) + 0.5) / N - 0.5, (((i / N) | 0) + 0.5) / N - 0.5) * E;
        return v + (s - v) * keep * (src.cover ? 1 - ss(R * 0.7, R, d) : 1);
      });
    }
    return { E, cell: E / N, H: upsample(g, M, N), C: can };
  });
  const samp = (A, E, x, z) => {
    const u = clamp((x / E + 0.5) * N - 0.5, 0, N - 1.001),
      v = clamp((z / E + 0.5) * N - 0.5, 0, N - 1.001),
      i = u | 0,
      j = v | 0,
      fu = u - i,
      fv = v - j,
      k = j * N + i;
    return (A[k] * (1 - fu) + A[k + 1] * fu) * (1 - fv) + (A[k + N] * (1 - fu) + A[k + N + 1] * fu) * fv;
  };
  const pick = (x, z, k0) => {
    const r = Math.max(Math.abs(x), Math.abs(z)) * 2;
    let k = k0;
    while (k < 2 && r > LV[k] * 0.98) k++;
    return k;
  };
  const Hat = (x, z, k0) => {
    const k = pick(x, z, k0);
    return samp(lv[k].H, lv[k].E, x, z);
  };
  const Cat = (x, z, k0) => {
    const k = pick(x, z, k0);
    return samp(lv[k].C, lv[k].E, x, z);
  };
  let top = -1e9;
  for (const l of lv) for (const h of l.H) if (h > top) top = h;
  const out = new Float32Array(N * 2 * N * 4 * 4);
  const W = N * 2;
  const ang = src.penumbra ?? 0.007;
  const stats = [];
  for (let k = 2; k >= 0; k--) {
    const l = lv[k];
    const S = src.marchN || 192,
      sky = new Float32Array(S * S),
      cs = new Float32Array(S * S);
    const cell = l.E / S;
    const dirs = [...Array(8)].map((_, i) => [Math.cos((i * Math.PI) / 4 + 0.3), Math.sin((i * Math.PI) / 4 + 0.3)]);
    const skyR = [40, 300, 2500][k];
    for (let j = 0; j < S; j++)
      for (let i = 0; i < S; i++) {
        const x = ((i + 0.5) / S - 0.5) * l.E,
          z = ((j + 0.5) / S - 0.5) * l.E,
          h = samp(l.H, l.E, x, z),
          q = j * S + i;
        let v = 0;
        for (const [dx, dz] of dirs) {
          let m = 0;
          for (let s = 1; s <= 8; s++) {
            const r = skyR * (s / 8) ** 2 + cell;
            const t = (Hat(x + dx * r, z + dz * r, k) - h) / r;
            if (t > m) m = t;
          }
          v += 1 / (1 + m * m);
        }
        sky[q] = v / 8;
        let tau = 0;
        const reach = Math.min(400, (CH * 1.6) / rise),
          st = Math.max(cell, reach / 28);
        for (let r = st * 0.5; r < reach; r += st) {
          const px = x + ux * r,
            pz = z + uz * r,
            y = h + r * rise - Hat(px, pz, k);
          if (y < CH) tau += Cat(px, pz, k) * st * (y < 0 ? 1 : 1 - 0.6 * ss(CH * 0.5, CH, y));
        }
        cs[q] = Math.exp(-tau * (src.canopyK ?? 0.025));
      }
    const { CE, PE } = sweep(l, k, {
      ux,
      uz,
      rise,
      ang,
      skip: src.skip?.[k] ?? [6, 12, 40][k],
      outer: k < 2 ? lv[k + 1] : null,
      samp,
    });
    const SK = upsample(sky, S, N),
      CS = upsample(cs, S, N);
    const CB = blur(l.C, N, Math.max(1, 8 / l.cell));
    const lit = new Float32Array(N * N);
    const inc = new Float32Array(N * N);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const q = j * N + i;
        lit[q] = ss(-PE[q], PE[q], l.H[q] - CE[q]) * CS[q];
        const gx = (l.H[j * N + Math.min(N - 1, i + 1)] - l.H[j * N + Math.max(0, i - 1)]) / (2 * l.cell),
          gz = (l.H[Math.min(N - 1, j + 1) * N + i] - l.H[Math.max(0, j - 1) * N + i]) / (2 * l.cell);
        const nl = (L[1] - gx * L[0] - gz * L[2]) / Math.hypot(gx, 1, gz);
        inc[q] = lit[q] * clamp(0.4 + (0.6 * Math.max(nl, 0)) / Math.max(L[1], 0.05), 0.4, 2.2);
      }
    const BO = blur(inc, N, Math.max(1, 5 / l.cell));
    const HB = blur(l.H, N, Math.max(2, [20, 120, 600][k] / l.cell));
    let mean = 0;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const q = j * N + i,
          o = ((k * N + j) * W + i) * 4,
          o2 = o + N * 4;
        const x = ((i + 0.5) / N - 0.5) * l.E,
          z = ((j + 0.5) / N - 0.5) * l.E;
        const hollow = clamp(0.5 + (HB[q] - l.H[q]) / [1.5, 12, 80][k]);
        out[o] = l.H[q];
        out[o + 1] = CE[q];
        out[o + 2] = PE[q];
        out[o + 3] = SK[q] * (1 - (src.canopyOcc ?? 0.45) * CB[q]);
        out[o2] = CB[q];
        out[o2 + 1] = CS[q];
        out[o2 + 2] = BO[q];
        out[o2 + 3] = clamp(hollow * (0.4 + 1.2 * fbm(x / (l.E / 10) + k * 9, z / (l.E / 10))));
        mean += lit[q];
      }
    l.CE = CE;
    l.PE = PE;
    l.SK = SK;
    l.CS = CS;
    l.CB = CB;
    l.BO = BO;
    stats[k] = +(mean / (N * N)).toFixed(3);
  }
  const at = (x, z) => {
    const k = pick(x, z, 0),
      l = lv[k],
      g = (A) => samp(A, l.E, x, z);
    return {
      h: g(l.H),
      ceil: g(l.CE),
      pen: g(l.PE),
      sky: g(l.SK) * (1 - (src.canopyOcc ?? 0.45) * g(l.CB)),
      canopy: g(l.CB),
      canopySun: g(l.CS),
      bounce: g(l.BO),
    };
  };
  return { data: out, at, stats, top, ms: performance.now() - t0, levels: lv };
}

export async function bakeLandAsync(src) {
  if (typeof Worker === 'undefined' || (navigator.hardwareConcurrency || 4) < 3) return bakeLand(src);
  const t0 = performance.now(),
    N = FL_N,
    L = src.sun,
    hl = Math.hypot(L[0], L[2]) || 1;
  const ux = L[0] / hl,
    uz = L[2] / hl,
    rise = Math.max(L[1], 0.01) / hl;
  const CH = src.canopyH || 14;
  const LV = src.levels || FL_LEVELS;
  const lv = LV.map((E, k) => {
    const M = Math.min(N, src.samples?.[k] || N),
      g = new Float32Array(M * M);
    for (let j = 0; j < M; j++)
      for (let i = 0; i < M; i++) {
        const h = src.height(((i + 0.5) / M - 0.5) * E, ((j + 0.5) / M - 0.5) * E);
        g[j * M + i] = Number.isFinite(h) ? h : 0;
      }
    const C = Math.min(N, src.coverSamples || 128),
      c = new Float32Array(C * C);
    if (src.cover)
      for (let j = 0; j < C; j++)
        for (let i = 0; i < C; i++)
          c[j * C + i] = clamp(src.cover(((i + 0.5) / C - 0.5) * E, ((j + 0.5) / C - 0.5) * E) || 0);
    let can = upsample(c, C, N);
    if (src.trees?.length && (k === 0 || !src.cover)) {
      const t = new Float32Array(N * N),
        cell = E / N;
      for (const tr of src.trees) {
        const h = tr.h || 12,
          cr = Math.max(cell * 0.75, Math.min(4.5, Math.max(1, h * 0.18)));
        const ci = (tr.x / E + 0.5) * N - 0.5,
          cj = (tr.z / E + 0.5) * N - 0.5,
          R = Math.ceil(cr / cell);
        if (ci < -R || cj < -R || ci > N + R || cj > N + R) continue;
        const w = (tr.dense ?? 0.35) * Math.min(1, (h * 0.18 * 2) / cell + 0.2);
        for (let b = -R; b <= R; b++)
          for (let a = -R; a <= R; a++) {
            const x = Math.round(ci) + a,
              y = Math.round(cj) + b;
            if (x < 0 || y < 0 || x >= N || y >= N) continue;
            const d = (Math.hypot(x - ci, y - cj) * cell) / cr;
            if (d < 1) t[y * N + x] += w * (1 - d * d);
          }
      }
      const tb = blur(t, N, Math.max(1, 1.5 / cell));
      const keep = src.cover ? (src.treeMix ?? 1) : 1,
        R = src.treeReach || 1e9;
      can = can.map((v, i) => {
        const s = 1 - Math.exp(-tb[i] * 1.5);
        const d = Math.hypot(((i % N) + 0.5) / N - 0.5, (((i / N) | 0) + 0.5) / N - 0.5) * E;
        return v + (s - v) * keep * (src.cover ? 1 - ss(R * 0.7, R, d) : 1);
      });
    }
    return { E, cell: E / N, H: upsample(g, M, N), C: can };
  });
  const samp = (A, E, x, z) => {
    const u = clamp((x / E + 0.5) * N - 0.5, 0, N - 1.001),
      v = clamp((z / E + 0.5) * N - 0.5, 0, N - 1.001),
      i = u | 0,
      j = v | 0,
      fu = u - i,
      fv = v - j,
      k = j * N + i;
    return (A[k] * (1 - fu) + A[k + 1] * fu) * (1 - fv) + (A[k + N] * (1 - fu) + A[k + N + 1] * fu) * fv;
  };
  const pick = (x, z, k0) => {
    const r = Math.max(Math.abs(x), Math.abs(z)) * 2;
    let k = k0;
    while (k < 2 && r > LV[k] * 0.98) k++;
    return k;
  };
  let top = -1e9;
  for (const l of lv) for (const h of l.H) if (h > top) top = h;
  const S = src.marchN || 192;
  const Hgrids = lv.map((l) => l.H),
    Cgrids = lv.map((l) => l.C),
    canopyK = src.canopyK ?? 0.025;
  let results;
  try {
    results = await Promise.all(
      [0, 1, 2].map(
        (k) =>
          new Promise((res, rej) => {
            const w = new Worker(new URL('./bake_worker.js', import.meta.url), { type: 'module' });
            w.onmessage = (e) => {
              w.terminate();
              res(e.data);
            };
            w.onerror = (err) => {
              err.preventDefault?.();
              w.terminate();
              rej(err);
            };
            w.postMessage({ k, N, S, LV, H: Hgrids, C: Cgrids, ux, uz, rise, CH, canopyK });
          }),
      ),
    );
  } catch {
    return bakeLand(src);
  }
  const byK = [];
  for (const r of results) byK[r.k] = r;
  const out = new Float32Array(N * 2 * N * 4 * 4);
  const W = N * 2,
    ang = src.penumbra ?? 0.007,
    stats = [];
  for (let k = 2; k >= 0; k--) {
    const l = lv[k],
      { sky, cs } = byK[k];
    const { CE, PE } = sweep(l, k, {
      ux,
      uz,
      rise,
      ang,
      skip: src.skip?.[k] ?? [6, 12, 40][k],
      outer: k < 2 ? lv[k + 1] : null,
      samp,
    });
    const SK = upsample(sky, S, N),
      CS = upsample(cs, S, N);
    const CB = blur(l.C, N, Math.max(1, 8 / l.cell));
    const lit = new Float32Array(N * N),
      inc = new Float32Array(N * N);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const q = j * N + i;
        lit[q] = ss(-PE[q], PE[q], l.H[q] - CE[q]) * CS[q];
        const gx = (l.H[j * N + Math.min(N - 1, i + 1)] - l.H[j * N + Math.max(0, i - 1)]) / (2 * l.cell),
          gz = (l.H[Math.min(N - 1, j + 1) * N + i] - l.H[Math.max(0, j - 1) * N + i]) / (2 * l.cell);
        const nl = (L[1] - gx * L[0] - gz * L[2]) / Math.hypot(gx, 1, gz);
        inc[q] = lit[q] * clamp(0.4 + (0.6 * Math.max(nl, 0)) / Math.max(L[1], 0.05), 0.4, 2.2);
      }
    const BO = blur(inc, N, Math.max(1, 5 / l.cell));
    const HB = blur(l.H, N, Math.max(2, [20, 120, 600][k] / l.cell));
    let mean = 0;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const q = j * N + i,
          o = ((k * N + j) * W + i) * 4,
          o2 = o + N * 4;
        const x = ((i + 0.5) / N - 0.5) * l.E,
          z = ((j + 0.5) / N - 0.5) * l.E;
        const hollow = clamp(0.5 + (HB[q] - l.H[q]) / [1.5, 12, 80][k]);
        out[o] = l.H[q];
        out[o + 1] = CE[q];
        out[o + 2] = PE[q];
        out[o + 3] = SK[q] * (1 - (src.canopyOcc ?? 0.45) * CB[q]);
        out[o2] = CB[q];
        out[o2 + 1] = CS[q];
        out[o2 + 2] = BO[q];
        out[o2 + 3] = clamp(hollow * (0.4 + 1.2 * fbm(x / (l.E / 10) + k * 9, z / (l.E / 10))));
        mean += lit[q];
      }
    l.CE = CE;
    l.PE = PE;
    l.SK = SK;
    l.CS = CS;
    l.CB = CB;
    l.BO = BO;
    stats[k] = +(mean / (N * N)).toFixed(3);
  }
  const at = (x, z) => {
    const k = pick(x, z, 0),
      l = lv[k],
      g = (A) => samp(A, l.E, x, z);
    return {
      h: g(l.H),
      ceil: g(l.CE),
      pen: g(l.PE),
      sky: g(l.SK) * (1 - (src.canopyOcc ?? 0.45) * g(l.CB)),
      canopy: g(l.CB),
      canopySun: g(l.CS),
      bounce: g(l.BO),
    };
  };
  return { data: out, at, stats, top, ms: performance.now() - t0, levels: lv };
}

export function bakeGobo(data, o = {}) {
  const W = FL_N * 2,
    H = FL_N,
    hw = o.hw || 24,
    hh = o.hh || 6,
    y0 = FL_N * 3;
  let s = (o.seed || 7) * 9301 + 49297;
  const R = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const g = new Float32Array(W * H).fill(1);
  const stroke = (ax, ay, bx, by, r0, r1, soft, k) => {
    const pad = Math.max(r0, r1) + soft;
    const i0 = Math.max(0, Math.floor((((Math.min(ax, bx) - pad) / hw) * 0.5 + 0.5) * W)),
      i1 = Math.min(W - 1, Math.ceil((((Math.max(ax, bx) + pad) / hw) * 0.5 + 0.5) * W));
    const j0 = Math.max(0, Math.floor((((Math.min(ay, by) - pad) / hh) * 0.5 + 0.5) * H)),
      j1 = Math.min(H - 1, Math.ceil((((Math.max(ay, by) + pad) / hh) * 0.5 + 0.5) * H));
    const dx = bx - ax,
      dy = by - ay,
      dd = dx * dx + dy * dy || 1e-6;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = ((i + 0.5) / W - 0.5) * 2 * hw,
          y = ((j + 0.5) / H - 0.5) * 2 * hh;
        const t = clamp(((x - ax) * dx + (y - ay) * dy) / dd),
          d = Math.hypot(x - ax - dx * t, y - ay - dy * t),
          r = r0 + (r1 - r0) * t;
        const c = 1 - ss(r - soft, r + soft, d);
        if (c > 0) {
          const q = j * W + i;
          g[q] = Math.min(g[q], 1 - c * k * Math.min(1, 0.35 + r / soft));
        }
      }
  };
  const limb = (x, y, a, len, r, soft, depth) => {
    let px = x,
      py = y;
    const n = 4;
    for (let i = 0; i < n; i++) {
      a += (R() - 0.5) * 0.5;
      const nx = px + (Math.cos(a) * len) / n,
        ny = py + (Math.sin(a) * len) / n;
      stroke(px, py, nx, ny, r * (1 - (i / n) * 0.7), r * (1 - ((i + 1) / n) * 0.7), soft, 0.95);
      if (depth > 0 && R() < 0.7)
        limb(nx, ny, a + (R() < 0.5 ? -1 : 1) * (0.4 + R() * 0.6), len * 0.6, r * 0.55, soft, depth - 1);
      px = nx;
      py = ny;
    }
  };
  let x = -hw;
  if (o.patches) {
    for (const [cu, cv, ru, rv, n] of o.patches) {
      for (let c = 0; c < n; c++) {
        const bx = cu + (R() - 0.5) * 2 * ru,
          r = 0.06 + R() * R() * 0.14,
          soft = 0.03 + R() * 0.07,
          lean = (R() - 0.5) * 0.5;
        let px = bx,
          py = cv - rv * (0.8 + R() * 0.6);
        const top = cv + rv * (0.6 + R() * 0.8),
          seg = 6,
          dy = (top - py) / seg;
        for (let i = 0; i < seg; i++) {
          const ny = py + dy,
            nx = px + (lean + (R() - 0.5) * 0.3) * dy,
            k0 = 1 - (i / seg) * 0.6,
            k1 = 1 - ((i + 1) / seg) * 0.6;
          stroke(px, py, nx, ny, r * k0, r * k1, soft, 1);
          if (R() < 0.6)
            limb(
              nx,
              ny,
              Math.PI / 2 + (R() < 0.5 ? -1 : 1) * (0.6 + R() * 0.8),
              0.5 + R() * 1.0,
              0.03 + R() * 0.03,
              soft,
              1,
            );
          px = nx;
          py = ny;
        }
      }
      const i0 = Math.max(0, Math.floor((((cu - ru * 1.5) / hw) * 0.5 + 0.5) * W)),
        i1 = Math.min(W - 1, Math.ceil((((cu + ru * 1.5) / hw) * 0.5 + 0.5) * W));
      const j0 = Math.max(0, Math.floor((((cv - rv * 1.5) / hh) * 0.5 + 0.5) * H)),
        j1 = Math.min(H - 1, Math.ceil((((cv + rv * 1.5) / hh) * 0.5 + 0.5) * H));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const u = ((i + 0.5) / W - 0.5) * 2 * hw,
            v = ((j + 0.5) / H - 0.5) * 2 * hh;
          const e = Math.hypot((u - cu) / ru, (v - cv) / rv);
          const m = (1 - e) * 0.9 + (fbm(u * 1.6 + 3, v * 2.2) - 0.5) * 2.2 + (vnoise(u * 7, v * 9) - 0.5) * 0.5;
          g[j * W + i] = Math.min(g[j * W + i], 1 - 0.95 * ss(0.05, 0.4, m));
        }
    }
    x = hw;
  }
  while (x < hw) {
    x += 0.8 + R() * R() * (o.gap || 5);
    const n = 1 + Math.floor(R() * 3);
    for (let c = 0; c < n; c++) {
      const bx = x + c * (0.3 + R() * 0.7),
        r = 0.05 + R() * R() * 0.16,
        soft = 0.04 + R() * 0.12,
        lean = (R() - 0.5) * 0.25;
      let px = bx,
        py = -hh - 0.5;
      for (let i = 0; i < 8; i++) {
        const ny = py + (2 * hh + 1) / 8,
          nx = px + (lean + (R() - 0.5) * 0.12) * (ny - py);
        stroke(px, py, nx, ny, r, r * 0.95, soft, 1);
        if (R() < (o.limbs ?? 0.45))
          limb(
            nx,
            ny,
            Math.PI / 2 + (R() < 0.5 ? -1 : 1) * (0.5 + R() * 0.7),
            1 + R() * 2.2,
            0.035 + R() * 0.03,
            soft * 0.8,
            2,
          );
        px = nx;
        py = ny;
      }
    }
  }
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const u = ((i + 0.5) / W - 0.5) * 2 * hw,
        v = ((j + 0.5) / H - 0.5) * 2 * hh;
      let val = g[j * W + i];
      for (const [cu, cv, ru, rv, k] of o.shade || []) {
        if (Math.abs(u - cu) > ru * 1.6 || Math.abs(v - cv) > rv * 1.6) continue;
        const e = Math.hypot((u - cu) / ru, (v - cv) / rv) + (fbm(u * 2.5, v * 1.2) - 0.5) * 1.2;
        val *= 1 - k * (1 - ss(0.6, 1.1, e));
      }
      for (const [cu, cv, ru, rv, keep = 1] of o.open || []) {
        if (Math.abs(u - cu) > ru * 1.6 || Math.abs(v - cv) > rv * 1.6) continue;
        const e = Math.hypot((u - cu) / ru, (v - cv) / rv) + (fbm(u * 0.8, v * 2.5) - 0.5) * 0.6;
        val += (1 - val) * (1 - ss(0.7, 1.2, e)) * keep;
      }
      const eu = (i + 0.5) / W,
        ev = (j + 0.5) / H;
      val += (1 - val) * (1 - ss(0.005, 0.12, Math.min(eu, 1 - eu, ev, 1 - ev)));
      const q = ((y0 + j) * W + i) * 4;
      data[q] = val;
      data[q + 1] = val;
      data[q + 2] = val;
      data[q + 3] = 1;
    }
}

export function bakeCasters(data, o) {
  const W = FL_N * 2,
    H = FL_N,
    y0 = FL_N * 3,
    { O, L, ax, ay, hw, hh } = o;
  let s = (o.seed || 7) * 9301 + 49297;
  const R = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const g = new Float32Array(W * H).fill(1);
  const uvOf = (x, y, z) => {
    const a = x - O[0],
      b = y - O[1],
      c = z - O[2];
    return [a * ax[0] + c * ax[2], a * ay[0] + b * ay[1] + c * ay[2], a * L[0] + b * L[1] + c * L[2]];
  };
  const put = (q, v) => {
    if (v < g[q]) g[q] = v;
  };
  const stroke = (x0, ya, x1, yb, r0, r1, soft, k, al) => {
    const pad = Math.max(r0, r1) + soft;
    const i0 = Math.max(0, Math.floor((((Math.min(x0, x1) - pad) / hw) * 0.5 + 0.5) * W)),
      i1 = Math.min(W - 1, Math.ceil((((Math.max(x0, x1) + pad) / hw) * 0.5 + 0.5) * W));
    const j0 = Math.max(0, Math.floor((((Math.min(ya, yb) - pad) / hh) * 0.5 + 0.5) * H)),
      j1 = Math.min(H - 1, Math.ceil((((Math.max(ya, yb) + pad) / hh) * 0.5 + 0.5) * H));
    const dx = x1 - x0,
      dy = yb - ya,
      dd = dx * dx + dy * dy || 1e-6;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = ((i + 0.5) / W - 0.5) * 2 * hw,
          y = ((j + 0.5) / H - 0.5) * 2 * hh;
        const t = clamp(((x - x0) * dx + (y - ya) * dy) / dd),
          d = Math.hypot(x - x0 - dx * t, y - ya - dy * t),
          r = r0 + (r1 - r0) * t;
        const c = 1 - ss(r - soft, r + soft, d);
        if (c > 0) put(j * W + i, 1 - c * k * Math.min(1, 0.4 + r / soft), al);
      }
  };
  const limb = (x, y, a, len, r, soft, depth, al) => {
    let px = x,
      py = y;
    const n = 4;
    for (let i = 0; i < n; i++) {
      a += (R() - 0.5) * 0.5;
      const nx = px + (Math.cos(a) * len) / n,
        ny = py + (Math.sin(a) * len) / n;
      stroke(px, py, nx, ny, r * (1 - (i / n) * 0.7), r * (1 - ((i + 1) / n) * 0.7), soft, 0.95, al);
      if (depth > 0 && R() < 0.7)
        limb(nx, ny, a + (R() < 0.5 ? -1 : 1) * (0.4 + R() * 0.6), len * 0.6, r * 0.55, soft, depth - 1, al);
      px = nx;
      py = ny;
    }
  };
  const cover = o.cover ?? 0.5,
    list = [],
    dap = o.dapple ?? 0;
  const du = o.du || 2.6,
    dv = o.dv || 0.7;
  const cells = (o.lead || []).map((q) => [q[0], q[1], q[2], q[3]]);
  const leads = cells.slice();
  for (let cv = -hh + dv * 0.5; cv < hh; cv += dv)
    for (let cu = -hw + du * 0.5; cu < hw; cu += du) {
      const u = cu + (R() - 0.5) * du * 0.9,
        v = cv + (R() - 0.5) * dv * 0.9,
        keep = R();
      if (keep > cover * (0.6 + 0.8 * fbm(u * 0.25 + 7, v * 0.9 + 3))) continue;
      if (leads.some((q) => Math.hypot(q[0] - u, (q[1] - v) * 3) < 3.2)) continue;
      cells.push([u, v, 0.9 + R() * 0.7, 0.32 + R() * 0.3]);
    }
  for (const [u, v, ru, rv] of cells) {
    const pick = R(),
      n = 3 + Math.floor(R() * 3);
    const al0 = clamp((-v * ay[1]) / Math.max(L[1], 0.05), -25, 25);
    const dist = (o.near ?? 14) + pick * ((o.far ?? 40) - (o.near ?? 14));
    const along = Math.max(al0 + dist, o.near ?? 14);
    const gx = O[0] + ax[0] * u + L[0] * along,
      gz = O[2] + ax[2] * u + L[2] * along;
    const base = o.ground(gx, gz);
    const [, vb, al] = uvOf(gx, base, gz);
    const hit = v - vb;
    const soft = (0.02 + dist * 0.0022) * (1 + 0.6 * dap);
    const fade = (y) => 1 - ss(70, 110, along + (y * ay[1]) / Math.max(L[1], 0.05));
    list.push([gx, base, gz]);
    const top = v + rv + 1.5 + R() * 3;
    for (let c = 0; c < n; c++) {
      const bx = u + (R() - 0.5) * 2 * ru,
        r = 0.05 + R() * R() * 0.11,
        lean = (R() - 0.5) * 0.12;
      const y1 = Math.max(vb, c ? v - rv * (1 + R() * 1.5) : v - rv * 4, -hh - 0.5),
        y2 = Math.min(top, c ? v + rv * (1 + R()) : hh + 0.5, hh + 0.5),
        seg = Math.max(1, Math.ceil((y2 - y1) / 0.25));
      let px = bx + lean * (y1 - vb),
        py = y1;
      for (let i = 0; i < seg; i++) {
        const ny = py + (y2 - y1) / seg,
          nx = px + (lean + (R() - 0.5) * 0.25) * (ny - py),
          hgt = ny - vb;
        const k = clamp(1 - hgt / 16, 0.35, 1);
        const ends = Math.min(1, (i + 0.5) / 3, (seg - i - 0.5) / 3);
        stroke(px, py, nx, ny, r * k, r * k, soft, ends * fade(ny), al);
        if (hgt > 1.2 && R() < 0.4)
          limb(
            nx,
            ny,
            Math.PI / 2 + (R() < 0.5 ? -1 : 1) * (0.6 + R() * 0.8),
            0.5 + R() * 0.9,
            0.03 + R() * 0.025,
            soft,
            1,
            al,
          );
        px = nx;
        py = ny;
      }
    }
    if (hit > 0.5) {
      const i0 = Math.max(0, Math.floor((((u - ru * 1.5) / hw) * 0.5 + 0.5) * W)),
        i1 = Math.min(W - 1, Math.ceil((((u + ru * 1.5) / hw) * 0.5 + 0.5) * W));
      const j0 = Math.max(0, Math.floor((((v - rv * 1.5) / hh) * 0.5 + 0.5) * H)),
        j1 = Math.min(H - 1, Math.ceil((((v + rv * 1.5) / hh) * 0.5 + 0.5) * H));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const x = ((i + 0.5) / W - 0.5) * 2 * hw,
            y = ((j + 0.5) / H - 0.5) * 2 * hh;
          const e = Math.hypot((x - u) / ru, (y - v) / rv);
          if (e > 2.2) continue;
          const m =
            (1 - e) * 1.1 + (fbm(x * 1.6 + 3, y * 2.2) - 0.5) * 2.2 + (vnoise(x * 7, y * 9) - 0.5) * (0.5 + 0.9 * dap);
          const c = ss(0.05 - 0.1 * dap, 0.4 + 0.15 * dap, m);
          if (c > 0.01) put(j * W + i, 1 - (0.97 - 0.12 * dap) * c, al);
        }
    }
  }
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const u = ((i + 0.5) / W - 0.5) * 2 * hw,
        v = ((j + 0.5) / H - 0.5) * 2 * hh;
      let val = g[j * W + i];
      if (dap > 0 && val < 0.9)
        val +=
          (1 - val) * dap * 0.6 * ss(0.55, 0.75, vnoise(u * 5 + 31, v * 7 + 17) * 0.7 + vnoise(u * 1.7, v * 2.5) * 0.3);
      if (val < 1)
        for (const [cu, cv, ru, rv, keep = 1] of o.open || []) {
          if (Math.abs(u - cu) > ru * 1.6 || Math.abs(v - cv) > rv * 1.6) continue;
          const e = Math.hypot((u - cu) / ru, (v - cv) / rv) + (fbm(u * 0.8, v * 2.5) - 0.5) * 0.6;
          val += (1 - val) * (1 - ss(0.7, 1.2, e)) * keep;
        }
      const eu = (i + 0.5) / W,
        ev = (j + 0.5) / H;
      val += (1 - val) * (1 - ss(0.005, 0.12, Math.min(eu, 1 - eu, ev, 1 - ev)));
      const q = ((y0 + j) * W + i) * 4;
      data[q] = val;
      data[q + 1] = val;
      data[q + 2] = val;
      data[q + 3] = 1;
    }
  return list;
}

export function bakeAlpine(land, { O, L, views, want = 0.62, maxSwing = 0.6, lift = 0.15, force = 0, rake = 0.5 }) {
  const l = land.levels[2],
    N = FL_N,
    E = l.E,
    c = E / N,
    H = l.H;
  const at = (x, z) => {
    const i = clamp(Math.floor((x / E + 0.5) * N), 0, N - 1),
      j = clamp(Math.floor((z / E + 0.5) * N), 0, N - 1);
    return H[j * N + i];
  };
  const S = [];
  let top = -1e9;
  for (const V of views)
    for (let k = -12; k <= 12; k++) {
      const a = V.az + (V.half * k) / 12,
        dx = Math.cos(a),
        dz = Math.sin(a);
      let best = -1;
      for (let d = 60; d < E * 0.7; d *= 1.02) {
        const x = O[0] + dx * d,
          z = O[2] + dz * d;
        if (Math.max(Math.abs(x), Math.abs(z)) > E * 0.49) break;
        const h = at(x, z),
          e = (h - O[1] - 2) / d;
        if (e > best) {
          best = e;
          if (d > 1500) {
            S.push([x, h, z, d]);
            if (h > top) top = h;
          }
        }
      }
    }
  if (S.length < 20 || top - O[1] < 150) return null;
  const rise = top - O[1],
    lo = O[1] + rise * 0.3,
    hi = O[1] + rise * 0.56;
  const U = S.filter((p) => p[1] > O[1] + rise * 0.45).map(([x, h, z]) => {
    const e = c * 1.5,
      gx = (at(x + e, z) - at(x - e, z)) / (2 * e),
      gz = (at(x, z + e) - at(x, z - e)) / (2 * e),
      n = Math.hypot(gx, 1, gz);
    return { x, h, z, n: [-gx / n, 1 / n, -gz / n] };
  });
  if (U.length < 10) return null;
  const share = (K) => {
    let s = 0;
    const step = Math.max(1, (U.length / 300) | 0);
    let m = 0;
    for (let i = 0; i < U.length; i += step) {
      const p = U[i];
      m++;
      const nl = p.n[0] * K[0] + p.n[1] * K[1] + p.n[2] * K[2];
      if (nl < 0.15) continue;
      let ok = 1;
      for (let d = 80; d < 2500; d += 80)
        if (at(p.x + K[0] * d, p.z + K[2] * d) > p.h + 15 + K[1] * d) {
          ok = 0;
          break;
        }
      s += ok;
    }
    return s / m;
  };
  let mx = 0,
    mz = 0;
  for (const p of U) {
    mx += O[0] - p.x;
    mz += O[2] - p.z;
  }
  const toV = Math.atan2(mz, mx),
    az0 = Math.atan2(L[2], L[0]),
    el0 = Math.asin(clamp(L[1], 0, 1));
  let da = toV - az0;
  da = Math.atan2(Math.sin(da), Math.cos(da));
  const dirOf = (sw, el) => [Math.cos(az0 + sw) * Math.cos(el), Math.sin(el), Math.sin(az0 + sw) * Math.cos(el)];
  const s0 = share(L),
    lim = Math.max(0, Math.min(Math.abs(da) - 0.6, maxSwing)),
    sg = Math.sign(da) || 1;
  let K = L,
    sw = 0,
    sh = s0,
    swung = false;
  if (force) {
    sw = sg * force;
    K = dirOf(sw, el0 + lift);
    sh = share(K);
    swung = true;
  } else if (s0 < want * 0.8 && lim > 0.02) {
    for (let i = 1; i <= 12; i++) {
      sw = (sg * lim * i) / 12;
      K = dirOf(sw, el0 + lift * Math.min(1, 0.5 + i / 8));
      sh = share(K);
      if (sh >= want) break;
    }
    swung = true;
    if (sh < s0 + 0.08) {
      K = L;
      sw = 0;
      sh = s0;
      swung = false;
    }
  } else if (rake > 0 && s0 > want + 0.2) {
    for (let i = 1; i <= 8; i++) {
      const w2 = (-sg * rake * i) / 8,
        K2 = dirOf(w2, el0),
        s2 = share(K2);
      sw = w2;
      K = K2;
      sh = s2;
      swung = true;
      if (s2 <= want + 0.05) break;
    }
  }
  const ds = U.map((p) => Math.hypot(p.x - O[0], p.z - O[2])).sort((a, b) => a - b);
  const near = ds[(ds.length * 0.1) | 0],
    far = Math.max(ds[(ds.length * 0.9) | 0], near * 1.4);
  const feet = [];
  for (const V of views)
    for (let k = -8; k <= 8; k++) {
      const a = V.az + (V.half * k) / 8,
        dx = Math.cos(a),
        dz = Math.sin(a);
      let best = -1;
      for (let d = 60; d < far * 1.2; d *= 1.02) {
        const h = at(O[0] + dx * d, O[2] + dz * d),
          e = (h - O[1] - 2) / d;
        if (e > best) {
          best = e;
          if (d > near * 0.75) {
            feet.push(h);
            break;
          }
        }
      }
    }
  feet.sort((a, b) => a - b);
  const foot = clamp((feet.length ? feet[feet.length >> 1] : lo) + rise * 0.03, O[1] + rise * 0.1, O[1] + rise * 0.32);
  const inc = [];
  for (const p of U) {
    const nl = p.n[0] * K[0] + p.n[1] * K[1] + p.n[2] * K[2];
    if (nl > 0.08) inc.push(nl);
  }
  inc.sort((a, b) => a - b);
  const mid = inc.length ? inc[inc.length >> 1] : 0.3;
  const hl = Math.hypot(K[0], K[2]) || 1;
  const tmp = { E, H };
  const { CE } = sweep(tmp, 2, {
    ux: K[0] / hl,
    uz: K[2] / hl,
    rise: Math.max(K[1], 0.02) / hl,
    ang: 0.01,
    skip: 70,
    outer: null,
    samp: null,
  });
  const W = N * 2;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) land.data[((2 * N + j) * W + N + i) * 4 + 3] = CE[j * N + i];
  const R = clamp(rise * 0.12, 90, 240) / c,
    HB = blur(H, N, R, 3),
    e = Math.max(1, Math.round(R * 0.7));
  const mass = new Float32Array(N * N),
    mv = new Float32Array(N * N);
  const { CE: CB } = sweep({ E, H: HB }, 2, {
    ux: K[0] / hl,
    uz: K[2] / hl,
    rise: Math.max(K[1], 0.02) / hl,
    ang: 0.01,
    skip: 150,
    outer: null,
    samp: null,
  });
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const q = j * N + i,
        i0 = Math.max(i - e, 0),
        i1 = Math.min(i + e, N - 1),
        j0 = Math.max(j - e, 0),
        j1 = Math.min(j + e, N - 1);
      const gx = ((HB[j * N + i1] - HB[j * N + i0]) / ((i1 - i0) * c)) * 1.5,
        gz = ((HB[j1 * N + i] - HB[j0 * N + i]) / ((j1 - j0) * c)) * 1.5;
      mass[q] = (K[1] - gx * K[0] - gz * K[2]) / Math.hypot(gx, 1, gz);
      mv[q] = 0.5 * ss(-60, 40, HB[q] + 20 - CB[q]) + 0.5 * ss(-50, 20, H[q] + 30 - CE[q]);
    }
  const MV = blur(mv, N, Math.max(1, R * 0.6));
  const bi = [];
  for (const p of U)
    bi.push(
      mass[clamp(Math.floor((p.z / E + 0.5) * N), 0, N - 1) * N + clamp(Math.floor((p.x / E + 0.5) * N), 0, N - 1)],
    );
  bi.sort((a, b) => a - b);
  const th = bi[clamp(bi.length * (1 - clamp(want * 1.05, 0.4, 0.85)), 0, bi.length - 1) | 0],
    hiM = Math.max(bi[(bi.length * 0.85) | 0], th + 0.08),
    gk = clamp((clamp(mid, 0.25, 0.6) * 1.2) / (hiM - th), 0.6, 3);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const o = ((3 * N + j) * W + N + i) * 4;
      land.data[o + 2] = clamp((mass[j * N + i] - th) * gk + 0.02, -1, 1.5);
      land.data[o + 3] = MV[j * N + i];
    }
  return { K, lo, hi, top, swing: sw, swung, mid, near, far, foot, rise, before: s0, after: sh };
}

export function findRidges(land, O, fx, fz) {
  const hits = [];
  for (let s = -0.12; s <= 0.121; s += 0.03) {
    const dx = fx - fz * s,
      dz = fz + fx * s;
    let best = -0.08,
      last = 0,
      run = null;
    const R = [];
    for (let d = 100; d < 3200; d *= 1.015) {
      const e = (land.at(O[0] + dx * d, O[2] + dz * d).h - O[1] - 1.5) / d;
      if (e > best) {
        best = e;
        if (!run || d > last * 1.3) {
          run = [d, d];
          R.push(run);
        }
        run[1] = d;
        last = d;
      }
    }
    hits.push(R.map((r) => Math.sqrt(r[0] * r[1])));
  }
  const med = (i) => {
    const a = hits
      .map((h) => h[i])
      .filter(Number.isFinite)
      .sort((p, q) => p - q);
    return a.length >= 3 ? a[a.length >> 1] : 0;
  };
  const a = clamp(med(0) || 300, 150, 600),
    b = clamp(med(1) || a * 2.8, a * 1.6, a * 4),
    c = clamp(med(2) || b * 1.8, b * 1.4, b * 3);
  return [a, b, c];
}

export function bakeFine(tile, { K, O, cut, sink = 0.05, bias = 1.5 }) {
  const { H, n, st, x0, z0, data } = tile;
  if (!H || !data || H.length !== n * n || data.length !== n * n * 4) return null;
  let ok = 0,
    tried = 0;
  for (let q = 0; q < 64; q++) {
    const i = 1 + ((q * 7919) % (n - 2)),
      j = 1 + ((q * 104729) % (n - 2)),
      k = j * n + i;
    const g = (H[k + 1] - H[k - 1]) / (2 * st),
      e = 127.5 + 127.5 * Math.sign(g) * Math.sqrt(Math.min(1, Math.abs(g) / 3));
    tried++;
    if (Math.abs(e - data[k * 4]) < 4) ok++;
  }
  if (ok < tried * 0.9) return null;
  const hl = Math.hypot(K[0], K[2]) || 1,
    ux = K[0] / hl,
    uz = K[2] / hl,
    rise = Math.max(K[1], 0.02) / hl + sink;
  const major = Math.abs(ux) > Math.abs(uz),
    mu = major ? ux : uz,
    nu = major ? uz : ux;
  const dir = mu > 0 ? -1 : 1,
    slope = nu / Math.abs(mu),
    len = st * Math.hypot(1, slope),
    drop = len * rise;
  const sa = major ? 1 : n,
    sb = major ? n : 1;
  const C = new Float32Array(n * n).fill(-1e4),
    Dd = new Float32Array(n * n);
  for (let s = 1; s < n; s++) {
    const a = dir > 0 ? s : n - 1 - s,
      row = a * sa,
      up = (a - dir) * sa;
    for (let b = 0; b < n; b++) {
      const fb = b + slope;
      if (fb < 0 || fb > n - 1) continue;
      const b0 = Math.min(n - 2, fb | 0),
        t = fb - b0,
        k0 = up + b0 * sb,
        k1 = k0 + sb,
        k = row + b * sb;
      const c0 = C[k0] > H[k0] ? C[k0] : H[k0],
        c1 = C[k1] > H[k1] ? C[k1] : H[k1];
      C[k] = c0 + (c1 - c0) * t - drop;
      const kk = t < 0.5 ? k0 : k1;
      Dd[k] = (H[kk] >= C[kk] ? 0 : Dd[kk]) + len;
    }
  }
  const out = new Uint8Array(data);
  let m = 0,
    sh = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        h = H[k];
      if (h < cut - 40) continue;
      if (Math.hypot(x0 + (i + 0.5) * st - O[0], z0 + (j + 0.5) * st - O[2]) < 1050) continue;
      const pen = Math.max(2.5, Dd[k] * 0.02),
        v = ss(-pen, pen, h + bias - C[k]);
      out[k * 4 + 2] = (v * 255 + 0.5) | 0;
      if (i > 0 && j > 0 && i < n - 1 && j < n - 1 && (k & 7) === 0) {
        const gx = (H[k + 1] - H[k - 1]) / (2 * st),
          gz = (H[k + n] - H[k - n]) / (2 * st);
        if ((K[1] - gx * K[0] - gz * K[2]) / Math.hypot(gx, 1, gz) > 0.2) {
          m++;
          sh += 1 - v;
        }
      }
    }
  return { out, share: sh / Math.max(m, 1) };
}

export const GAP_E = 12000;
export function bakeGaps(land, { O, views, rise, high, lift = 0, share = 0.35 }) {
  const G = 192,
    c = GAP_E / G,
    T = new Float32Array(G * G),
    M = new Float32Array(G * G),
    Wt = new Float32Array(G * G);
  const cell = (v) => clamp(Math.floor((v / GAP_E + 0.5) * G), 0, G - 1);
  const put = (x, z, top, m) => {
    const q = cell(z) * G + cell(x);
    T[q] += top * m;
    Wt[q] += m;
    if (m > M[q]) M[q] = m;
  };
  const eye = O[1] + 1.5,
    gaps = [];
  for (const V of views) {
    const n = Math.ceil(V.half / 0.012);
    for (let k = -n; k <= n; k++) {
      const a = V.az + k * 0.012,
        dx = Math.cos(a),
        dz = Math.sin(a);
      let best = -1,
        last = 0,
        low = 1e9,
        crest = 0;
      for (let d = 150; d < 6500; d *= 1.012) {
        const x = O[0] + dx * d,
          z = O[2] + dz * d;
        if (Math.max(Math.abs(x), Math.abs(z)) > GAP_E * 0.48) break;
        const h = land.at(x, z).h,
          e = (h - eye) / d;
        if (e <= best) {
          low = Math.min(low, h);
          continue;
        }
        if (last > 0 && d > last * 1.25 && d > 700 && crest - low > 15 && h < high) {
          const depth = crest - low,
            nz = fbm(x / 800 + 3.1, z / 800 - 7.7, 3);
          const th = clamp(depth * 0.25 + d * 0.012, 20, 80) * (1 + lift);
          gaps.push({
            dx,
            dz,
            d,
            last,
            nz,
            w: ss(15, 60, depth) * (1 - ss(high - rise * 0.1, high, h)),
            top: eye + best * d + th * (0.6 + 0.8 * nz),
          });
        }
        if (d > last * 1.2 || !last) low = 1e9;
        best = e;
        last = d;
        crest = h;
        low = Math.min(low, h);
      }
    }
  }
  const q = gaps.map((g) => g.nz).sort((p, r) => p - r),
    t0 = q.length ? q[Math.floor(q.length * (1 - share))] : 1;
  for (const g of gaps) {
    const pool = ss(t0 - 0.03, t0 + 0.07, g.nz) * g.w;
    if (pool < 0.02) continue;
    for (
      let s = Math.max(g.last + (g.d - g.last) * 0.4, g.d - Math.max(300, g.d * 0.25));
      s < g.d * 1.12;
      s += c * 0.5
    ) {
      const px = O[0] + g.dx * s,
        pz = O[2] + g.dz * s;
      if (s > g.d && land.at(px, pz).h > g.top + 40) break;
      put(px, pz, g.top, pool);
    }
  }
  const Ts = blur(T, G, 2),
    Ws = blur(Wt, G, 2),
    Ms = blur(M, G, 2);
  const T2 = blur(T, G, 8),
    W2 = blur(Wt, G, 8);
  const top = new Float32Array(G * G),
    den = new Float32Array(G * G);
  for (let q = 0; q < G * G; q++) {
    top[q] = Ws[q] > 1e-3 ? Ts[q] / Ws[q] : W2[q] > 1e-4 ? T2[q] / W2[q] : -500;
    den[q] = clamp(Ms[q] * 1.4);
  }
  const W = FL_N * 2,
    g = (A, u, v) => {
      const fx = clamp(u * G - 0.5, 0, G - 1.001),
        fz = clamp(v * G - 0.5, 0, G - 1.001),
        i = fx | 0,
        j = fz | 0,
        a = fx - i,
        b = fz - j,
        k = j * G + i;
      return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + G] * (1 - a) + A[k + G + 1] * a) * b;
    };
  for (let j = 0; j < FL_N; j++)
    for (let i = 0; i < FL_N; i++) {
      const q = ((FL_N * 3 + j) * W + i) * 4,
        u = (i + 0.5) / FL_N,
        v = (j + 0.5) / FL_N;
      land.data[q + 2] = g(top, u, v);
      land.data[q + 3] = g(den, u, v);
    }
  return { gaps: gaps.length };
}

export function findBackdrop(land, O, cam, target, tanY, L) {
  let fx = target[0] - cam[0],
    fz = target[2] - cam[2];
  const fl = Math.hypot(fx, fz) || 1;
  const pitch = (target[1] - cam[1]) / fl;
  fx /= fl;
  fz /= fl;
  const ds = [],
    es = [];
  let bright = 0,
    n = 0;
  for (let k = -6; k <= 6; k++) {
    const s = (k / 6) * tanY * 1.7,
      dx = fx - fz * s,
      dz = fz + fx * s;
    let best = -1;
    const rows = [-0.1, 0.15, 0.4, 0.65, 0.9].map((v) => pitch + v * tanY);
    let r = 0;
    for (let d = 150; d < 6000 && r < rows.length; d *= 1.015) {
      const x = cam[0] + dx * d,
        z = cam[2] + dz * d,
        a = land.at(x, z),
        e = (a.h - cam[1]) / d;
      if (e <= best) continue;
      best = e;
      while (r < rows.length && e >= rows[r]) {
        r++;
        const lit = ss(-a.pen - 2, a.pen + 2, a.h + 4 - a.ceil);
        bright += lit * (1 - 0.75 * clamp(a.canopy));
        n++;
        const q = Math.hypot(x - O[0], z - O[2]);
        ds.push(q);
        es.push((a.h + 12 - O[1]) / q);
      }
    }
  }
  if (n < 10) return null;
  ds.sort((a, b) => a - b);
  const near = clamp(ds[(ds.length * 0.15) | 0], 200, 2500);
  const at = (v) => (cam[1] + (pitch + v * tanY) * (near + fl) - O[1]) / near;
  return { near, bright: bright / n, e0: at(0.15), e1: at(0.75), span: tanY };
}

export function bakePool(data, o) {
  const W = FL_N * 2,
    H = FL_N,
    y0 = FL_N * 3,
    { O, L, ax, ay, hw, hh, pool: P } = o,
    depth = o.depth ?? 1;
  const gy = o.ground(P.x, P.z),
    ly = Math.max(L[1], 0.04);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const q = ((y0 + j) * W + i) * 4,
        g = data[q];
      const u = ((i + 0.5) / W - 0.5) * 2 * hw,
        v = ((j + 0.5) / H - 0.5) * 2 * hh;
      const bx = O[0] + ax[0] * u + ay[0] * v,
        by = O[1] + ay[1] * v,
        bz = O[2] + ax[2] * u + ay[2] * v;
      const t = (gy - by) / ly,
        dx = bx + L[0] * t - P.x,
        dz = bz + L[2] * t - P.z;
      const e0 = Math.hypot((-dx * P.fz + dz * P.fx) / P.ha, (dx * P.fx + dz * P.fz) / P.hd);
      let val = g;
      if (e0 < 6) {
        const n = fbm(u * 0.7 + 5, v * 2.2 + 1) - 0.5,
          e = e0 + n * 1.3 * ss(0.5, 1.0, e0);
        const inside = 1 - ss(0.9, 1.1, e);
        const ring = ss(0.95, 1.3, e) * (1 - ss(1.6, 3.0, e));
        const m = fbm(u * 1.3 + 11, v * 3.0 + 4) + 0.25 * (vnoise(u * 6, v * 8) - 0.5);
        const dap = o.dapple ?? 0;
        let c = ss(0.5 - 0.03 * dap, 0.57 + 0.04 * dap, m + 0.1 * ring) * ss(0.1, 0.5, ring);
        if (dap > 0 && c > 0) c *= 1 - 0.55 * dap * ss(0.55, 0.75, vnoise(u * 5 + 31, v * 7 + 17));
        val = Math.min(g, 1 - c * depth * (0.97 - 0.1 * dap));
        val += (1 - val) * inside;
        const eu = (i + 0.5) / W,
          ev = (j + 0.5) / H;
        val += (1 - val) * (1 - ss(0.005, 0.12, Math.min(eu, 1 - eu, ev, 1 - ev)));
      }
      data[q + 1] = val;
    }
}
