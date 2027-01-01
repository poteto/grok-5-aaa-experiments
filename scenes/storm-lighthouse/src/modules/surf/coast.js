import { SCENE } from '../../sceneDesc.js';
import { clamp, smoothstep, mix } from '../../lib/math.js';

const wl = Math.hypot(SCENE.wind.dir[0], SCENE.wind.dir[1]) || 1;
export const WIND = [SCENE.wind.dir[0] / wl, SCENE.wind.dir[1] / wl];
export const FLOOR = -40;

export function makeGrid(height, half, n) {
  const cell = (2 * half) / n,
    h = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    const z = -half + (j + 0.5) * cell;
    for (let i = 0; i < n; i++) {
      const v = height(-half + (i + 0.5) * cell, z);
      h[j * n + i] = Number.isFinite(v) ? Math.max(FLOOR, Math.min(v, 600)) : FLOOR;
    }
  }
  return gridOf(h, half, n);
}

export function gridOf(h, half, n) {
  const cell = (2 * half) / n,
    k = 1 / cell;
  const at = (x, z, a = h) => {
    const fx = clamp((x + half) * k - 0.5, 0, n - 1.001),
      fz = clamp((z + half) * k - 0.5, 0, n - 1.001);
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      o = j * n + i;
    const p = a[o] + (a[o + 1] - a[o]) * u,
      q = a[o + n] + (a[o + n + 1] - a[o + n]) * u;
    return p + (q - p) * v;
  };
  const pos = (i) => -half + (i + 0.5) * cell;
  const idx = (x) => clamp(Math.floor((x + half) * k), 0, n - 1);
  return { h, half, n, cell, at, pos, idx };
}

export function shoreDistance(G, iso = 0) {
  const { h, n, cell } = G;
  const d = new Float32Array(n * n).fill(1e5);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const o = j * n + i,
        a = h[o] - iso;
      if (i < n - 1) {
        const b = h[o + 1] - iso;
        if (a > 0 !== b > 0) {
          const f = a / (a - b);
          d[o] = Math.min(d[o], f * cell);
          d[o + 1] = Math.min(d[o + 1], (1 - f) * cell);
        }
      }
      if (j < n - 1) {
        const b = h[o + n] - iso;
        if (a > 0 !== b > 0) {
          const f = a / (a - b);
          d[o] = Math.min(d[o], f * cell);
          d[o + n] = Math.min(d[o + n], (1 - f) * cell);
        }
      }
    }
  const s = cell,
    g = cell * 1.4142;
  for (let j = 1; j < n - 1; j++)
    for (let i = 1; i < n - 1; i++) {
      const o = j * n + i;
      d[o] = Math.min(d[o], d[o - 1] + s, d[o - n] + s, d[o - n - 1] + g, d[o - n + 1] + g);
    }
  for (let j = n - 2; j > 0; j--)
    for (let i = n - 2; i > 0; i--) {
      const o = j * n + i;
      d[o] = Math.min(d[o], d[o + 1] + s, d[o + n] + s, d[o + n - 1] + g, d[o + n + 1] + g);
    }
  for (let o = 0; o < n * n; o++) d[o] = Math.min(d[o], 400) * (h[o] > iso ? -1 : 1);
  return d;
}

const CASES = [
  [],
  [[3, 0]],
  [[0, 1]],
  [[3, 1]],
  [[1, 2]],
  [
    [3, 0],
    [1, 2],
  ],
  [[0, 2]],
  [[3, 2]],
  [[2, 3]],
  [[2, 0]],
  [
    [0, 1],
    [2, 3],
  ],
  [[2, 1]],
  [[1, 3]],
  [[1, 0]],
  [[0, 3]],
  [],
];

function trace(G, iso) {
  const { h, n, cell, half } = G;
  const val = (i, j) => (i === 0 || j === 0 || i === n - 1 || j === n - 1 ? cell : iso - h[j * n + i] + 1e-4);
  const next = new Int32Array(2 * n * n).fill(-1),
    px = new Float32Array(2 * n * n),
    pz = new Float32Array(2 * n * n);
  const starts = [];
  const edge = (i, j, e) => {
    const I = e === 1 ? i + 1 : i,
      J = e === 2 ? j + 1 : j,
      v = e & 1,
      id = (J * n + I) * 2 + v;
    const a = val(I, J),
      b = v ? val(I, J + 1) : val(I + 1, J),
      f = a / (a - b || 1e-6);
    px[id] = (I + 0.5 + (v ? 0 : f)) * cell - half;
    pz[id] = (J + 0.5 + (v ? f : 0)) * cell - half;
    return id;
  };
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      const c =
        (val(i, j) < 0 ? 1 : 0) |
        (val(i + 1, j) < 0 ? 2 : 0) |
        (val(i + 1, j + 1) < 0 ? 4 : 0) |
        (val(i, j + 1) < 0 ? 8 : 0);
      if (c === 0 || c === 15) continue;
      for (const [a, b] of CASES[c]) {
        const s = edge(i, j, a);
        next[s] = edge(i, j, b);
        starts.push(s);
      }
    }
  const loops = [];
  for (const s of starts) {
    if (next[s] < 0) continue;
    const pts = [];
    let e = s,
      area = 0;
    while (next[e] >= 0) {
      pts.push([px[e], pz[e]]);
      const q = next[e];
      next[e] = -1;
      e = q;
    }
    if (pts.length < 6) continue;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i],
        b = pts[(i + 1) % pts.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    if (area < 0) pts.reverse();
    loops.push({ pts, area: Math.abs(area) / 2 });
  }
  return loops;
}

function smooth(a, r) {
  const m = a.length,
    b = new Float32Array(m);
  r = Math.max(0, Math.min(r, m >> 2));
  for (let i = 0; i < m; i++) {
    let s = 0,
      w = 0;
    for (let d = -r; d <= r; d++) {
      const q = r + 1 - Math.abs(d);
      s += a[(((i + d) % m) + m) % m] * q;
      w += q;
    }
    b[i] = s / w;
  }
  return b;
}

export function shelter(G, reach) {
  const { h, n, cell } = G;
  const ax = Math.abs(WIND[0]) >= Math.abs(WIND[1]);
  const sg = (ax ? WIND[0] : WIND[1]) > 0 ? 1 : -1;
  const drift = ax ? WIND[1] / Math.abs(WIND[0]) : WIND[0] / Math.abs(WIND[1]);
  const sh = new Float32Array(n * n);
  const decay = Math.exp(-cell / reach);
  const at = (a, b) => (ax ? b * n + a : a * n + b);
  for (let s = 0; s < n; s++) {
    const a = sg > 0 ? s : n - 1 - s;
    for (let b = 0; b < n; b++) {
      const o = at(a, b);
      let v = 0;
      if (s > 0) {
        const fb = clamp(b - drift, 1, n - 2.001),
          b0 = fb | 0,
          f = fb - b0,
          pa = a - sg;
        const c = sh[at(pa, b0)] * (1 - f) + sh[at(pa, b0 + 1)] * f;
        v = (c * 0.7 + 0.15 * (sh[at(pa, b0 - 1)] + sh[at(pa, b0 + 1)])) * decay;
      }
      sh[o] = Math.max(v, smoothstep(2, 30, h[o]) * 0.97);
    }
  }
  return sh;
}

export function survey(G, { spacing, maxCount, scale = 1, exact, skip }) {
  const dist = (G.dist ||= shoreDistance(G));
  const shade = (G.shade ||= shelter(G, 60 * scale));
  const H = exact || G.at;
  const loops = trace(G, 0).filter((l) => l.area > 10 * scale * scale);
  let total = 0;
  for (const l of loops) {
    l.acc = [0];
    for (let i = 0; i < l.pts.length; i++) {
      const a = l.pts[i],
        b = l.pts[(i + 1) % l.pts.length];
      l.acc.push(l.acc[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    l.len = l.acc[l.pts.length];
    total += l.len;
  }
  const step = Math.max(spacing, total / maxCount);
  const out = [];
  let id = 0;
  for (const l of loops) {
    const m = Math.max(6, Math.round(l.len / step));
    const X = new Float32Array(m),
      Z = new Float32Array(m);
    let k = 0;
    for (let i = 0; i < m; i++) {
      const s = (i / m) * l.len;
      while (l.acc[k + 1] < s) k++;
      const a = l.pts[k],
        b = l.pts[(k + 1) % l.pts.length],
        f = (s - l.acc[k]) / Math.max(l.acc[k + 1] - l.acc[k], 1e-6);
      X[i] = mix(a[0], b[0], f);
      Z[i] = mix(a[1], b[1], f);
    }
    const sp = l.len / m;
    const e = Math.max(G.cell * 1.5, sp * 1.2);
    const NX = new Float32Array(m),
      NZ = new Float32Array(m);
    for (let i = 0; i < m; i++) {
      const a = (i + m - 1) % m,
        b = (i + 1) % m;
      let tx = Z[b] - Z[a],
        tz = X[a] - X[b];
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      let gx = G.at(X[i] + e, Z[i], dist) - G.at(X[i] - e, Z[i], dist),
        gz = G.at(X[i], Z[i] + e, dist) - G.at(X[i], Z[i] - e, dist);
      const gl = Math.hypot(gx, gz) || 1;
      NX[i] = tx * 0.5 + gx / gl;
      NZ[i] = tz * 0.5 + gz / gl;
    }
    const SX = smooth(NX, 2),
      SZ = smooth(NZ, 2);
    const made = [];
    for (let i = 0; i < m; i++) {
      const x = X[i],
        z = Z[i];
      const nl = Math.hypot(SX[i], SZ[i]) || 1,
        nx = SX[i] / nl,
        nz = SZ[i] / nl;
      if (Math.max(Math.abs(x), Math.abs(z)) > G.half - G.cell * 4 || (skip && skip(x, z))) {
        made.push(null);
        continue;
      }
      const inl = (d) => H(x - nx * d, z - nz * d);
      const ds = Math.max(0.75, G.cell);
      let top = 0,
        topD = ds;
      const prof = [0];
      for (let d = ds; d <= 30 * scale; d += ds) {
        const v = inl(d);
        prof.push(v);
        if (v > top) {
          top = v;
          topD = d;
        }
        if (d > 12 * scale && v < top - 6) break;
      }
      if (top < 0.8) {
        made.push(null);
        continue;
      }
      const band = Math.min(top, 14),
        find = (y) => {
          for (let q = 1; q < prof.length; q++)
            if (prof[q] >= y)
              return (q - 1 + clamp((y - prof[q - 1]) / Math.max(prof[q] - prof[q - 1], 1e-3), 0, 1)) * ds;
          return topD;
        };
      const slope = Math.min(8, (0.7 * band) / Math.max(find(0.85 * band) - find(0.15 * band), 0.3));
      const back = top > 18 ? 18 / Math.max(find(18), 1) : 0;
      const sl2 = Math.max(slope, back),
        foot = Math.atan(slope);
      const depth = Math.max(
        2,
        -Math.min(
          G.at(x + nx * 12 * scale, z + nz * 12 * scale),
          G.at(x + nx * 28 * scale, z + nz * 28 * scale),
          G.at(x - WIND[0] * 30 * scale, z - WIND[1] * 30 * scale),
        ),
      );
      let cav = 0;
      const R = 10 * scale;
      for (let q = -2; q <= 2; q++) {
        const an = q * 0.7,
          c = Math.cos(an),
          s = Math.sin(an);
        if (G.at(x + (nx * c - nz * s) * R, z + (nz * c + nx * s) * R) > 3) cav += 0.2;
      }
      const ox = x + nx * Math.max(4, G.cell * 2),
        oz = z + nz * Math.max(4, G.cell * 2);
      const open = 1 - G.at(ox, oz, shade) * 0.85;
      const face = -(nx * WIND[0] + nz * WIND[1]);
      const expo = clamp(open * mix(0.55, 1, smoothstep(-0.9, 0.6, face)), 0.2, 1);
      const st = {
        id: id++,
        x,
        z,
        nx,
        nz,
        top,
        slope,
        angle: foot,
        depth,
        cav,
        open,
        face,
        expo,
        sp,
        steep: smoothstep(0.4, 1.1, sl2),
        mass: smoothstep(30, 600, l.area / (scale * scale)),
        events: [],
      };
      made.push(st);
      out.push(st);
    }
    for (let i = 0; i < m; i++)
      if (made[i]) {
        made[i].prev = made[(i + m - 1) % m];
        made[i].next = made[(i + 1) % m];
      }
  }
  return { list: out, step, length: total };
}

let cached = null;

export function nearCoast(world) {
  if (cached && cached.fn === world.height) return cached;
  const ext = Math.min(world.extent || 1536, 1600);
  const H = (x, z) => {
    const v = world.height(x, z);
    return Number.isFinite(v) ? clamp(v, FLOOR, 600) : FLOOR;
  };
  const half = Math.min(160, Math.max(ext, 64)),
    wide = ext > half * 1.5;
  const grid = makeGrid(H, half, 512);
  const shore = survey(grid, {
    spacing: 3,
    maxCount: 520,
    exact: H,
    skip: wide ? (x, z) => Math.max(Math.abs(x), Math.abs(z)) > half - 12 : null,
  });
  return (cached = { fn: world.height, H, ext, half, wide, grid, shore });
}
