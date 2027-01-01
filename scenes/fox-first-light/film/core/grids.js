import * as L from './layout.js';
import { unpack } from './sampled.js';

export const INNER = 64;
export const OUTER = 6400;

export const FAR = (() => {
  let cx = 0,
    cz = 0;
  const seen = [];
  const look = (p, t, fov) => {
    p = L.vec3(p);
    t = L.vec3(t);
    if (!p || !t) return;
    const dx = t[0] - p[0],
      dz = t[2] - p[2],
      l = Math.hypot(dx, dz) || 1;
    cx += dx / l;
    cz += dz / l;
    const f = fov > 0 ? (fov < 1.75 ? fov : (fov * Math.PI) / 180) : 0.35,
      half = Math.atan((Math.tan(Math.min(f, 2) / 2) * 16) / 9);
    for (const R of [300, 1600]) seen.push([Math.atan2(p[2] + (dz / l) * R, p[0] + (dx / l) * R), half + 0.1]);
  };
  const DIR = { ...(L.meta.direct || L.raw.direct || {}), ...(L.meta.cameraEdit?.direct || {}) };
  const fovOf = (o) => o.fovY ?? (o.mm > 0 ? (360 / Math.PI) * Math.atan(10.125 / o.mm) : undefined);
  const roleOf = (q) => {
    const id = String(q.id || '').toLowerCase(),
      b = []
        .concat(q.beats || [])
        .join(' ')
        .toLowerCase();
    return (
      q.role ||
      (/estab|open|wide|vista/.test(id) || /^estab/.test(b)
        ? 'establish'
        : /hunt|pounce|leap/.test(id) || /pounce|impact/.test(b)
          ? 'hunt'
          : /exit|leave|depart|clos/.test(id) || /exit|leave/.test(b)
            ? 'exit'
            : 'stalk')
    );
  };
  for (const k in DIR) {
    const o = DIR[k];
    if (o?.position && o.target) {
      look(o.position, o.target, fovOf(o));
      if (o.to) look(o.to.position || o.position, o.to.target || o.target, o.to.fovY ?? fovOf(o));
    }
  }
  for (const s of L.shots) {
    if (!s) continue;
    const to = s.to || s.end || {},
      o = DIR[roleOf(s)] ?? DIR[s.id];
    if (o?.position && o.target) continue;
    const abs = o && (Number.isFinite(o.az) ? -o.az : Number.isFinite(o.bearing) ? o.bearing : null),
      sweep = o?.to?.bearing || 0;
    if (o && (o.turn || abs != null || sweep || o.fovY || o.mm || o.w)) {
      const p = L.vec3(s.position) || [0, 1, 12],
        t = L.vec3(s.target) || [0, 0, 0];
      const d = o.dist || Math.hypot(t[0] - p[0], t[2] - p[2]) || 10,
        b = (abs ?? (Math.atan2(t[0] - p[0], p[2] - t[2]) * 180) / Math.PI) - (o.turn || 0);
      const fv = fovOf(o) ?? (o.w > 0 ? (360 / Math.PI) * Math.atan((o.w * 9) / 32 / d) : s.fovY);
      for (const q of sweep ? [b, b + sweep] : [b]) {
        const r = (q * Math.PI) / 180;
        look(p, [p[0] + Math.sin(r) * d, t[1], p[2] - Math.cos(r) * d], fv);
      }
      continue;
    }
    look(s.position, s.target, s.fovY);
    const p1 = s.positionEnd ?? s.position2 ?? s.endPosition ?? to.position,
      t1 = s.targetEnd ?? s.target2 ?? s.endTarget ?? to.target;
    if (p1 || t1) look(p1 ?? s.position, t1 ?? s.target, s.fovYEnd ?? to.fovY ?? s.fovY);
    if (Array.isArray(s.keys)) for (const q of s.keys) if (q) look(q.position, q.target, q.fovY ?? s.fovY);
  }
  const mid = Math.hypot(cx, cz) > 0.3 ? Math.atan2(cz, cx) : -Math.PI / 2;
  let NA = 768;
  const NR = 320,
    R0 = 56,
    R1 = 9000;
  const M = 4096,
    cdf = new Float64Array(M + 1),
    ramp = (x) => {
      const t = Math.min(1, Math.max(0, x / 0.5));
      return 1 - t * t * (3 - 2 * t);
    };
  const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const more = seen.map(([a, h]) => [wrapA(a - mid), h]).filter(([a, h]) => Math.abs(a) + h > 0.6);
  for (let i = 0; i < M; i++) {
    const a = ((i + 0.5) / M) * 2 * Math.PI - Math.PI;
    let w = ramp(Math.abs(a) - 0.6);
    for (const [b, h] of more) w = Math.max(w, ramp(Math.abs(wrapA(a - b)) - h));
    cdf[i + 1] = cdf[i] + 1 + 5 * w;
  }
  if (more.length) NA = Math.min(1152, 48 * Math.ceil((768 * cdf[M]) / (M * (1 + (5 * 1.7) / (2 * Math.PI))) / 48));
  const ang = new Float64Array(NA + 1),
    ca = new Float32Array(NA + 1),
    sa = new Float32Array(NA + 1);
  for (let i = 0, k = 0; i <= NA; i++) {
    const g = (i / NA) * cdf[M];
    while (k < M - 1 && cdf[k + 1] < g) k++;
    const u = (k + (g - cdf[k]) / (cdf[k + 1] - cdf[k])) / M;
    ang[i] = mid - Math.PI + u * 2 * Math.PI;
    ca[i] = Math.cos(ang[i]);
    sa[i] = Math.sin(ang[i]);
  }
  const inv = new Float32Array(M + 1);
  for (let k = 0; k <= M; k++) inv[k] = (cdf[k] / cdf[M]) * NA;
  const lr = Math.log(R1 / R0),
    rad = new Float32Array(NR);
  for (let j = 0; j < NR; j++) rad[j] = R0 * Math.exp((lr * j) / (NR - 1));
  return {
    w: NA + 1,
    n: NR,
    NA,
    NR,
    R0,
    R1,
    ang,
    ca,
    sa,
    rad,
    mid,
    wide: more.length > 0,
    x: (i, j) => ca[i] * rad[j],
    z: (i, j) => sa[i] * rad[j],
    ia(x, z) {
      let u = (Math.atan2(z, x) - mid + Math.PI) / (2 * Math.PI);
      u -= Math.floor(u);
      const f = u * M,
        k = Math.min(M - 1, f | 0);
      return inv[k] + (inv[k + 1] - inv[k]) * (f - k);
    },
    ir(x, z) {
      return (Math.log(Math.max(R0, Math.hypot(x, z)) / R0) / lr) * (NR - 1);
    },
  };
})();

const lin = (half, n) => ({ n, w: n, half, at: (i) => -half + (2 * half * i) / (n - 1) });
export const GRIDS = {
  near: { ...lin(48, 257), h: 1 },
  mid: { ...lin(192, 257), h: 1 },
  nearM: { ...lin(128, 129), m: 1 },
  far: { n: FAR.n, w: FAR.w, polar: 1, h: 1, m: 1, half2: 1 },
};

export async function loadLand() {
  const E = await L.loadLand();
  if (E) {
    const n = E.n;
    GRIDS.tile = {
      n,
      w: n,
      tile: 1,
      h: 1,
      m: 1,
      half2: 4,
      ax: (i) => E.x0 + ((i + 0.5) * E.S) / n,
      az: (j) => E.z0 + ((j + 0.5) * E.S) / n,
    };
  }
}

export const presampled = () => (L.eroded && GRIDS.tile ? unpack(L.eroded, L, FAR) : null);

export function sampleRows(G, L, j0, j1) {
  const n = G.w,
    rows = j1 - j0,
    h = G.h ? new Float32Array(rows * n) : null,
    m = G.m ? new Float32Array(rows * n * 4) : null;
  const step = G.half2 === true || G.half2 === 1 ? 2 : G.half2 || 1;
  for (let j = j0; j < j1; j++) {
    for (let i = 0; i < n; i++) {
      const o = (j - j0) * n + i;
      const x = G.polar ? FAR.x(i, j) : G.tile ? G.ax(i) : G.at(i),
        z = G.polar ? FAR.z(i, j) : G.tile ? G.az(j) : G.at(j);
      if (h) h[o] = L.height(x, z);
      if (
        G.polar &&
        FAR.rad[j] > 150 &&
        FAR.rad[j] < 2600 &&
        (Math.abs(FAR.ang[i] - FAR.mid) < 0.75 || (FAR.wide && FAR.ang[i + 1] - FAR.ang[i] < 0.008))
      ) {
        const R = FAR.rad[j],
          w = (FAR.rad[j + 1] - R) * 0.75,
          c = FAR.ca[i],
          s = FAR.sa[i];
        const a = L.height(c * (R - w), s * (R - w)),
          b = L.height(c * (R + w), s * (R + w));
        if (h[o] > (a + b) / 2 + 0.02 * w) {
          let top = h[o],
            at = 0;
          for (let k = -3; k <= 3; k++) {
            if (!k) continue;
            const q = R + (w * k) / 4,
              v = L.height(c * q, s * q);
            if (v > top) {
              top = v;
              at = k;
            }
          }
          if (top > a && top > b && at) h[o] = top;
        }
      }
      if (m) {
        if (G.tile && j % step) continue;
        if (i % step) {
          m.copyWithin(o * 4, o * 4 - 4, o * 4);
          continue;
        }
        const c = L.cover(x, z);
        m[o * 4] = L.rock(x, z);
        m[o * 4 + 1] = c.birch;
        m[o * 4 + 2] = c.spruce;
        m[o * 4 + 3] = c.brush;
      }
    }
  }
  return { h, m };
}
