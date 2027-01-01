//
import { qrot, clamp, add } from './math.js';

export function cleanZones(list) {
  const out = [];
  for (const z of list || []) {
    const c = z?.center || z?.position,
      r = +z?.radius;
    if (c && c.length >= 3 && r > 0 && [c[0], c[1], c[2], r].every(Number.isFinite))
      out.push({ c: [c[0], c[1], c[2]], r });
  }
  return out;
}

//
export const reach = (rec, P) => {
  P = P || 12;
  return rec === 4 || rec === 5 || rec === 6
    ? clamp(P * 0.35, 2, 12)
    : rec === 1 || rec === 7
      ? clamp(P * 0.8, 3, 28)
      : clamp(P * 1.5, 6, 48);
};
//
export const spill = (rec, P) => {
  P = P || 12;
  return rec === 1 || (rec >= 4 && rec <= 7) ? clamp(P * 0.2, 1.5, 6) : clamp(P * 0.35, 2, 10);
};
const PAD = 48;

export function zonesNear(zones, lo, hi) {
  return zones.filter(({ c, r }) => {
    let d = 0;
    for (let i = 0; i < 3; i++) {
      const e = Math.max(lo[i] - c[i], 0, c[i] - hi[i]);
      d += e * e;
    }
    return d < (r + PAD) ** 2;
  });
}

function read(u, i) {
  const f = new Float32Array(u.buffer, u.byteOffset + i * 64, 16),
    o = i * 16,
    info = u[o + 3],
    k = info & 7;
  const tx = k === 0 || k === 3 ? 1 : f[12],
    tz = k === 0 || k === 3 ? 1 : k === 1 ? f[13] : tx;
  return {
    raw: u.slice(o, o + 16),
    k,
    c: [f[0], f[1], f[2]],
    q: [f[4], f[5], f[6], f[7]],
    h: [f[8], f[9], f[10]],
    tx,
    tz,
    rec: (info >> 15) & 31,
    mask: (info >> 20) & 63,
    P: f[15],
    seed: u[o + 11],
    info,
  };
}
function write(s, dst) {
  if (dst.n >= dst.cap) dst.grow(dst.cap * 2);
  const o = dst.n++ * 16,
    u = dst.u,
    f = dst.f;
  u.set(s.raw, o);
  f[o] = s.c[0];
  f[o + 1] = s.c[1];
  f[o + 2] = s.c[2];
  f[o + 8] = s.h[0];
  f[o + 9] = s.h[1];
  f[o + 10] = s.h[2];
  if (s.k === 1) {
    f[o + 12] = s.tx;
    f[o + 13] = s.tz;
  } else if (s.k === 2 || s.k === 4) f[o + 12] = s.tx;
  const rec = s.rec && (s.k === 2 || s.mask) ? s.rec : 0;
  u[o + 3] = ((s.info & ~(31 << 15) & ~(63 << 20)) | (rec << 15) | (s.mask << 20)) >>> 0;
  u[o + 11] = s.seed;
  if (!rec) f[o + 15] = 0;
}
//
const spillOf = (s, e) => spill(s.rec, s.P) + (s.k === 0 ? 0 : Math.min(14, 0.06 * Math.max(e[0], e[2])));
//
export function touches(src, zones) {
  for (let i = 0; i < src.n; i++) {
    const s = read(src.u, i),
      e = ext(s),
      R = s.rec ? reach(s.rec, s.P) + spillOf(s, e) : 0.5;
    if (zones.some((z) => gap(local(s, z.c), e) < z.r + R)) return true;
  }
  return false;
}
const ext = (s) => [s.h[0] * Math.max(1, s.tx), s.h[1], s.h[2] * Math.max(1, s.tz)];
const local = (s, p) => qrot([-s.q[0], -s.q[1], -s.q[2], s.q[3]], [p[0] - s.c[0], p[1] - s.c[1], p[2] - s.c[2]]);
const gap = (p, e) =>
  Math.hypot(
    Math.max(0, Math.abs(p[0]) - e[0]),
    Math.max(0, Math.abs(p[1]) - e[1]),
    Math.max(0, Math.abs(p[2]) - e[2]),
  );

//
function slice(s, ax, a, b) {
  const o = [0, 0, 0];
  o[ax] = (a + b) / 2;
  const n = {
    ...s,
    c: add(s.c, qrot(s.q, o)),
    h: s.h.slice(),
    mask: s.mask,
    seed: (s.seed ^ Math.imul(Math.round(a * 8) + 7, 2654435761)) >>> 0,
  };
  n.h[ax] = (b - a) / 2;
  if (s.k !== 0) {
    const t0 = (a + s.h[1]) / (2 * s.h[1]),
      t1 = (b + s.h[1]) / (2 * s.h[1]);
    const x0 = 1 + (s.tx - 1) * t0,
      x1 = 1 + (s.tx - 1) * t1,
      z0 = 1 + (s.tz - 1) * t0,
      z1 = 1 + (s.tz - 1) * t1;
    n.h[0] *= x0;
    n.h[2] *= z0;
    n.tx = x1 / x0;
    n.tz = z1 / z0;
  }
  return n;
}

//
function shell(s, e, f, R, S) {
  const a = f >> 1,
    sg = f & 1 ? -1 : 1,
    lo = [0, 0, 0],
    hi = [0, 0, 0];
  if (f < 0) {
    for (let i = 0; i < 3; i++) {
      const g = i === 1 ? S : R;
      lo[i] = -e[i] - g;
      hi[i] = e[i] + g;
    }
    return [lo, hi];
  }
  let inset = 0; //
  if (s.k === 4 && a !== 1) inset = new Float32Array(s.raw.buffer)[13] * Math.max(e[0], e[2]);
  else if (s.k === 1 && a !== 1) inset = e[a] - s.h[a] * Math.min(1, a ? s.tz : s.tx);
  for (let i = 0; i < 3; i++) {
    if (i !== a) {
      lo[i] = -e[i] - S;
      hi[i] = e[i] + S;
    } else if (sg > 0) {
      lo[i] = e[i] - inset;
      hi[i] = e[i] + R;
    } else {
      lo[i] = -e[i] - R;
      hi[i] = -e[i] + inset;
    }
  }
  return [lo, hi];
}
const off = (v, b, i) => Math.max(0, b[0][i] - v, v - b[1][i]);
const dist = (p, b, skip = -1) =>
  Math.hypot(skip === 0 ? 0 : off(p[0], b, 0), skip === 1 ? 0 : off(p[1], b, 1), skip === 2 ? 0 : off(p[2], b, 2));

function carve(s, zones, room, depth, out) {
  if (!s.rec) {
    out.push(s);
    return;
  }
  const e = ext(s),
    R = reach(s.rec, s.P),
    S = spillOf(s, e),
    hits = [],
    shells = [];
  if (s.k === 2) shells.push([-1, 63, shell(s, e, -1, R, S)]);
  else
    for (let f = 0; f < 6; f++)
      if ((s.mask >> f) & 1 || (s.k === 4 && f >> 1 !== 1 && s.mask & 51))
        shells.push([f, 1 << f, shell(s, e, f, R, S)]);
  let hit = 0;
  for (const z of zones) {
    const p = local(s, z.c),
      r = z.r;
    const on = shells
      .filter(([, bit, b]) => {
        if (dist(p, b) < r) {
          hit |= bit;
          return true;
        }
        return false;
      })
      .map((x) => x[2]);
    if (on.length) hits.push({ p, r, on });
  }
  const live = s.k === 2 ? 63 : s.mask;
  const touched = s.k === 4 && hit & 51 ? hit | 51 : hit; //
  if (!hits.length || !(live & touched)) {
    out.push(s);
    return;
  }
  const axes = s.k === 0 ? [0, 1, 2].sort((a, b) => e[b] - e[a]) : [1];
  const minLen = Math.max(4, (s.P || 12) * 0.6);
  for (const ax of axes) {
    if (room.n < 2 || depth > 3) break;
    //
    const iv = [];
    for (const { p, r, on } of hits)
      for (const b of on) {
        const d = dist(p, b, ax),
          w = Math.sqrt(Math.max(0, r * r - d * d)) + S;
        const v = [Math.max(-e[ax], p[ax] - w), Math.min(e[ax], p[ax] + w)];
        if (v[1] > v[0]) iv.push(v);
      }
    iv.sort((a, b) => a[0] - b[0]);
    if (!iv.length) continue;
    const merged = [];
    for (const v of iv) {
      const L = merged[merged.length - 1];
      if (L && v[0] - L[1] < minLen) L[1] = Math.max(L[1], v[1]);
      else merged.push(v.slice());
    }
    if (merged[0][0] + e[ax] < minLen) merged[0][0] = -e[ax];
    if (e[ax] - merged[merged.length - 1][1] < minLen) merged[merged.length - 1][1] = e[ax];
    const spans = [];
    let cur = -e[ax];
    for (const [a, b] of merged) {
      if (a > cur) spans.push([cur, a, false]);
      spans.push([a, b, true]);
      cur = b;
    }
    if (cur < e[ax]) spans.push([cur, e[ax], false]);
    if (spans.length < 2 || spans.length - 1 > room.n) continue;
    room.n -= spans.length - 1;
    for (const [a, b, on] of spans) {
      const t = slice(s, ax, a, b);
      if (a > -e[ax] + 1e-6) t.mask &= ~(2 << (2 * ax));
      if (b < e[ax] - 1e-6) t.mask &= ~(1 << (2 * ax));
      if (on) carve(t, zones, room, depth + 1, out);
      else out.push(t);
    }
    return;
  }
  const mask = s.mask & ~touched;
  out.push(s.k !== 2 && mask ? { ...s, mask } : { ...s, rec: 0 });
}

//
export function applyZones(src, from, to, nBody, zones, dst, budget) {
  const room = { n: Math.max(0, budget) },
    out = [];
  for (let i = from; i < to; i++) {
    const s = read(src.u, i);
    if (i - from < nBody) {
      carve(s, zones, room, 0, out);
      continue;
    }
    const e = ext(s),
      hit = zones.map((z) => ({ z, p: local(s, z.c), r: z.r + 0.5 })).filter((h) => gap(h.p, e) < h.r);
    if (!hit.length) {
      out.push(s);
      continue;
    }
    //
    const ax = s.k === 0 ? [0, 1, 2].sort((a, b) => e[b] - e[a])[0] : 1,
      o = Math.max(...e.filter((_, a) => a !== ax));
    if (s.k === 3 || e[ax] < o * 6 || e[ax] < 6) continue;
    const a0 = Math.min(...hit.map((h) => h.p[ax] - h.r)),
      a1 = Math.max(...hit.map((h) => h.p[ax] + h.r));
    const keep = [
      [-e[ax], a0],
      [a1, e[ax]],
    ].filter(([a, b]) => b - a > 3);
    if (keep.length > 1) {
      if (room.n < 1) keep.pop();
      else room.n--;
    }
    for (const [a, b] of keep) out.push({ ...slice(s, ax, a, b), rec: 0 });
  }
  for (const s of out) write(s, dst);
  return Math.max(0, budget) - room.n;
}
