import { curve, rng, wave, clamp, mix, RAD } from './lib.js';

export const TILES = [];
for (let i = 0; i < 12; i++) TILES.push([(i % 8) * 128, (i >> 3) * 256, 128, 256]);
for (let i = 0; i < 8; i++) TILES.push([512 + (i % 4) * 128, 256 + (i >> 2) * 128, 128, 128]);
for (let i = 0; i < 4; i++) TILES.push([i * 256, 512, 256, 512]);
export const TAG = 1000,
  PLAIN = 31;
export const tagFor = (tile, look = 0) => TAG + tile + 32 * look;

const cache = new WeakMap();
export function prof(o, n = 32) {
  const key = o;
  let c = cache.get(key);
  if (c && c.n === n) return c;
  const P = o.pts;
  let top = 0,
    x0 = 0,
    x1 = 0;
  for (const p of P) {
    top = Math.max(top, p[1]);
    x0 = Math.min(x0, p[0]);
    x1 = Math.max(x1, p[0]);
  }
  const L = new Float32Array(n + 1),
    R = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const y = clamp(i / n, 0.004, 0.996) * top;
    let a = 1e9,
      b = -1e9;
    for (let k = 0; k < P.length; k++) {
      const p = P[k],
        q = P[(k + 1) % P.length];
      if (p[1] <= y !== q[1] <= y) {
        const x = p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]);
        if (x < a) a = x;
        if (x > b) b = x;
      }
    }
    if (a > b) {
      a = b = i ? (L[i - 1] + R[i - 1]) / 2 : 0;
    }
    L[i] = a / top;
    R[i] = b / top;
  }
  let area = 0;
  for (let i = 0; i < n; i++) area += (R[i] - L[i] + R[i + 1] - L[i + 1]) / 2 / n;
  c = { n, L, R, area, half: Math.max(-x0, x1) / top, top };
  cache.set(key, c);
  return c;
}
export const profAt = (F, t) => {
  const x = clamp(t) * F.n,
    i = Math.min(F.n - 1, x | 0),
    f = x - i;
  return [F.L[i] + (F.L[i + 1] - F.L[i]) * f, F.R[i] + (F.R[i + 1] - F.R[i]) * f];
};

export function fan(o, n = 24) {
  let c = o.__fan;
  if (c) return c;
  const P = o.pts;
  let a0 = 9,
    a1 = -9,
    rm = 0;
  for (const p of P) {
    const r = Math.hypot(p[0], p[1]);
    rm = Math.max(rm, r);
    if (r > 0.15) {
      const a = Math.atan2(p[0], p[1]);
      a0 = Math.min(a0, a);
      a1 = Math.max(a1, a);
    }
  }
  const R = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const a = mix(a0 + 0.01, a1 - 0.01, i / n),
      dx = Math.sin(a),
      dy = Math.cos(a);
    let best = 0;
    for (let k = 0; k < P.length; k++) {
      const p = P[k],
        q = P[(k + 1) % P.length],
        ex = q[0] - p[0],
        ey = q[1] - p[1],
        den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = (p[0] * ey - p[1] * ex) / den,
        s = (p[0] * dy - p[1] * dx) / den;
      if (t > 0 && s >= 0 && s <= 1) best = Math.max(best, t);
    }
    R[i] = best / rm || 0.5;
  }
  c = { n, a0, a1, R, rm };
  Object.defineProperty(o, '__fan', { value: c, enumerable: false });
  return c;
}

export function layout(D, seed = D.seed || 1, scaleN = 1) {
  const r = rng(seed * 7919 + 13),
    out = [],
    n = Math.max(2, Math.round(D.n * scaleN));
  const s0 = D.start ?? 0.04,
    s1 = D.end ?? 0.93,
    sq = D.squeeze ?? 0.3;
  const at = (x) => s0 + (s1 - s0) * (1 - Math.pow(1 - x, 1 + sq));
  for (let i = 0; i < n; i++)
    for (const s of [-1, 1]) {
      const x = (i + (s > 0 ? (D.alt ?? 0.4) : 0)) / n;
      if (x > 1) continue;
      const y = clamp(at(x) + (clamp(r.s(1), -2, 2) * (D.jit ?? 0.03) * 4 * (s1 - s0)) / n, s0, 1),
        t = clamp((y - s0) / (s1 - s0));
      const env = (s < 0 ? D.envL : D.envR) || D.env;
      const g = wave(t * (D.groups ?? 3) + s * 5, seed) * (D.group ?? 0.05);
      const E = (scaleN === 1 && D.edits?.[i + ':' + s]) || {};
      const gap = at(Math.min(1, x + 1 / n)) - at(x) || 0.05;
      let L = curve(env, t) * (1 + g + r.s(D.jit ?? 0.03)) * (E.len ?? 1);
      const ang = (curve(D.angle ?? 65, t) + g * 50 + clamp(r.s(1), -2, 2) * (D.ajit ?? 2) + (E.ang ?? 0)) * RAD;
      const nl = D.leaves.length,
        leaf =
          E.leaf || D.leaves[D.mixLeaves ? Math.min(nl - 1, (r() * nl) | 0) : Math.min(nl - 1, Math.floor(t * nl))];
      const wid = (D.wide ?? 1) * (E.wid ?? 1) * (1 + r.s(0.04));
      const tone = r.s(1),
        tilt = r.s(1);
      if (E.gone || L < 0.004) continue;
      out.push({
        i,
        side: s,
        t,
        x: curve(D.costa || 0, y),
        y,
        a: ang * s,
        len: L,
        wid,
        leaf,
        gap,
        tone,
        tilt,
        wear: E.wear || 0,
      });
    }
  return out;
}

export function extent(list, outlines, n = 16, pad = 1) {
  const L = new Float32Array(n + 1),
    R = new Float32Array(n + 1);
  for (const q of list) {
    const F = prof(outlines[q.leaf]),
      dx = Math.sin(q.a),
      dy = Math.cos(q.a);
    for (let k = 0; k <= 8; k++) {
      const t = k / 8,
        [a, b] = profAt(F, t);
      for (const e of [a, b]) {
        const w = e * q.len * q.wid,
          x = q.x + dx * q.len * t + dy * w,
          y = q.y + dy * q.len * t - dx * w;
        const j = clamp(Math.round(y * n), 0, n);
        if (x < 0) L[j] = Math.max(L[j], -x * pad);
        else R[j] = Math.max(R[j], x * pad);
      }
    }
  }
  const sm = (A) => {
    const B = A.slice();
    for (let i = 0; i <= n; i++) B[i] = Math.max(A[i], 0.5 * ((A[i - 1] ?? A[i]) + (A[i + 1] ?? A[i])));
    return B;
  };
  return { L: sm(L), R: sm(R), n };
}
