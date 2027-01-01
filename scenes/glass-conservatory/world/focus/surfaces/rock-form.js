import * as W from '../../layout.js';

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const PLANES = 9;

export const hash = (k, r) => {
  const v = (k * 0.6180339 + r * 17.31) * 7.13;
  return v - Math.floor(v);
};
export function planes(r) {
  const out = [],
    a0 = r * 37.0;
  for (let k = 0; k < PLANES; k++) {
    const h = hash(k, r),
      h2 = hash(k + 11, r);
    let x, y, z, d;
    if (k === 0) {
      x = (h - 0.5) * 0.5;
      y = 1;
      z = (h2 - 0.5) * 0.5;
      d = 0.9;
    } else if (k <= 5) {
      const a = a0 + (k + (h - 0.5) * 0.6) * 1.2566;
      x = Math.cos(a);
      z = Math.sin(a);
      y = 0.05 + h2 * 0.4;
      d = 0.8 + h * 0.1;
    } else {
      const a = a0 + (k * 2.094 + 0.6 + (h - 0.5) * 0.8);
      x = Math.cos(a);
      z = Math.sin(a);
      y = 0.9 + h2 * 0.5;
      d = 0.84 + h * 0.08;
    }
    const l = Math.hypot(x, y, z);
    out.push([x / l, y / l, z / l, d]);
  }
  return out;
}

const KEEP = (W.SITES || [])
  .filter((s) => s.center && s.kind !== 'gust')
  .map((s) => [s.center[0], s.center[2], (s.radius || 0.5) + 0.1]);
if (W.FONT?.pier) KEEP.push([W.FONT.pier[0], W.FONT.pier[1], 2.9]);
const BOX = (W.KEEP || []).filter((b) => b.length >= 6);
const guarded = (x, z, r, top) =>
  KEEP.some((k) => Math.hypot(x - k[0], z - k[1]) < k[2] + r) ||
  BOX.some((b) => b[1] < top + 0.1 && x > b[0] - r && x < b[3] + r && z > b[2] - r && z < b[5] + r);

export function formRocks(g, { carve = true, stats = {} } = {}) {
  const P0 = g.position,
    I = g.index,
    nv = P0.length / 3,
    water = W.L.water;
  const par = new Int32Array(nv);
  for (let i = 0; i < nv; i++) par[i] = i;
  const find = (a) => {
    while (par[a] !== a) {
      par[a] = par[par[a]];
      a = par[a];
    }
    return a;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = find(I[t]);
    par[find(I[t + 1])] = a;
    par[find(I[t + 2])] = a;
  }
  const used = new Uint8Array(nv);
  for (let t = 0; t < I.length; t++) used[I[t]] = 1;
  const groups = new Map();
  for (let i = 0; i < nv; i++) {
    if (!used[i]) continue;
    const r = find(i);
    let G = groups.get(r);
    if (!G) groups.set(r, (G = []));
    G.push(i);
  }
  const P = P0.slice(),
    D = g.wind.slice(),
    U = g.uv.slice();
  let done = 0,
    cut = 0;
  for (const V of groups.values()) {
    if (V.length < 100) continue;
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    let wet = 0;
    for (const i of V) {
      for (let k = 0; k < 3; k++) {
        const v = P0[i * 3 + k];
        if (v < lo[k]) lo[k] = v;
        if (v > hi[k]) hi[k] = v;
      }
      wet = Math.max(wet, g.extra[i * 4 + 2]);
    }
    const rx = (hi[0] - lo[0]) / 2,
      rz = (hi[2] - lo[2]) / 2,
      size = Math.max(rx, rz);
    if (size < 0.09 || Math.min(rx, rz) < 0.04) continue;
    const ry = Math.max(0.06, Math.min((hi[1] - lo[1]) * 0.6, size * 0.9));
    const cx = (lo[0] + hi[0]) / 2,
      cy = hi[1] - ry,
      cz = (lo[2] + hi[2]) / 2;
    const pl = planes(g.extra[V[0] * 4 + 3]);
    const pond = wet > 0.2 && lo[1] < water + 0.05 ? 1 : 0;
    const move = carve && !guarded(cx, cz, size * 0.6, hi[1]);
    const n = V.length,
      Q = new Float32Array(n * 3),
      F = new Float32Array(n * PLANES),
      sum = new Float64Array(PLANES * 2);
    for (let j = 0; j < n; j++) {
      const i = V[j],
        x = (P0[i * 3] - cx) / rx,
        y = (P0[i * 3 + 1] - cy) / ry,
        z = (P0[i * 3 + 2] - cz) / rz;
      Q[j * 3] = x;
      Q[j * 3 + 1] = y;
      Q[j * 3 + 2] = z;
      U[i * 2] = x;
      U[i * 2 + 1] = z;
      D[i * 4] = -(8 + y);
      D[i * 4 + 1] = ry / rx;
      D[i * 4 + 2] = -(2 + pond);
      D[i * 4 + 3] = rz / rx;
      if (!move) continue;
      const l = Math.hypot(x, y, z) || 1;
      let best = 9,
        kb = -1;
      for (let k = 0; k < PLANES; k++) {
        const p = pl[k],
          d = (x * p[0] + y * p[1] + z * p[2]) / l,
          f = d > 0.05 ? p[3] / d : 9;
        F[j * PLANES + k] = f;
        if (f < best) {
          best = f;
          kb = k;
        }
      }
      if (kb >= 0 && y > -0.6) {
        const p = pl[kb];
        sum[kb * 2] += x * p[0] + y * p[1] + z * p[2];
        sum[kb * 2 + 1]++;
      }
    }
    done++;
    if (!move) continue;
    cut++;
    const lim = Math.min(0.05, size * 0.16);
    for (let j = 0; j < n; j++) {
      const i = V[j],
        x = Q[j * 3],
        y = Q[j * 3 + 1],
        z = Q[j * 3 + 2],
        l = Math.hypot(x, y, z) || 1;
      let best = 9;
      for (let k = 0; k < PLANES; k++) best = Math.min(best, F[j * PLANES + k]);
      let sw = 0,
        sh = 0,
        up = 0;
      for (let k = 0; k < PLANES; k++) {
        const w = 1 - ss(0, 0.06, F[j * PLANES + k] - best);
        if (w <= 0 || sum[k * 2 + 1] < 6) continue;
        const p = pl[k],
          d = x * p[0] + y * p[1] + z * p[2];
        if (d < 0.2 * l) continue;
        sw += w;
        sh += w * (sum[k * 2] / sum[k * 2 + 1] / d - 1);
        up += w * p[1];
      }
      if (sw <= 0) continue;
      const dx = x * rx,
        dy = y * ry,
        dz = z * rz,
        len = Math.hypot(dx, dy, dz) || 1,
        top = Math.max(ss(0.6, 0.95, up / sw), g.normal ? ss(0.55, 0.85, g.normal[i * 3 + 1]) : 0);
      const m =
        (clamp((len * 0.8 * sh) / sw, -lim * (1 - 0.75 * top), lim * 0.6 * (1 - 0.7 * top)) * ss(-1.0, -0.4, y)) / len;
      P[i * 3] += dx * m;
      P[i * 3 + 1] += dy * m;
      P[i * 3 + 2] += dz * m;
    }
  }
  stats.rocks = (stats.rocks || 0) + done;
  stats.cut = (stats.cut || 0) + cut;
  return { position: P, wind: D, uv: U };
}
