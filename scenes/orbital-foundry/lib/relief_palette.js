//
import { toneOf, DEFAULT_TONES } from './planworld.js';

export const MATERIALS = [
  [0.46, 0.455, 0.45, 0.5, 0],
  [0.11, 0.115, 0.12, 0.55, 0.1],
  [0.3, 0.31, 0.33, 0.5, 0.1],
  [0.045, 0.045, 0.05, 0.6, 0.3],
  [0.42, 0.41, 0.4, 0.45, 0.85],
  [0.78, 0.78, 0.77, 0.36, 1],
  [0.85, 0.52, 0.36, 0.38, 1],
  [0.9, 0.64, 0.28, 0.32, 1],
  [0.74, 0.73, 0.71, 0.45, 0],
  [0.55, 0.3, 0.07, 0.5, 0],
  [0.45, 0.47, 0.5, 0.42, 0.25],
  [0.2, 0.21, 0.23, 0.5, 0.15],
  [0.02, 0.02, 0.02, 0.2, 0, [2.4, 1.6, 0.9]],
  [0.02, 0.02, 0.022, 0.35, 0],
  [0.75, 0.75, 0.76, 0.32, 1],
  [0.24, 0.24, 0.25, 0.55, 0.25],
  [0.31, 0.33, 0.36, 0.42, 0.4],
  [0.12, 0.12, 0.12, 0.6, 0.5],
  [0.3, 0.27, 0.24, 0.55, 0.1],
  [0.16, 0.16, 0.165, 0.55, 0.1],
  [0.6, 0.61, 0.62, 0.45, 0.05],
  [0.24, 0.25, 0.26, 0.5, 0.15],
  [0.1, 0.1, 0.1, 0.5, 0, [14, 12, 9.5]],
  [0.1, 0, 0, 0.5, 0, [20, 1.5, 0.8]],
  [0.1, 0.1, 0.1, 0.5, 0, [16, 17, 20]],
  [0.05, 0.03, 0.02, 0.5, 0, [5, 1.4, 0.3]],
  [0.07, 0.075, 0.085, 0.55, 0.15],
  [0.66, 0.65, 0.63, 0.45, 0.1],
  [0.38, 0.38, 0.39, 0.5, 0.1],
  [0, 0.1, 0, 0.5, 0, [1, 14, 4]],
  [0.4, 0.24, 0.14, 0.55, 0.15],
  [0.53, 0.51, 0.48, 0.5, 0],
];

export const SLOT = {
  DARK: 3,
  STEEL: 4,
  ALU: 5,
  WIN: 12,
  BLACK: 13,
  GRATE: 17,
  LAMP: 22,
  NAVR: 23,
  NAVW: 24,
  EMBER: 25,
  NAVG: 29,
};

const FREE = [0, 1, 11, 18, 19, 20, 21, 26, 27, 28, 30, 31];
const SHARED = [2, 8, 9, 10, 15];
const PAINT = [...FREE, ...SHARED, 3, 13];
const GAIN = 1.06; //

export const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
export function emitOf(e) {
  return Array.isArray(e) ? Math.max(0, ...e) || 0 : +e || 0;
}

//
function feat(c, g = 1) {
  const r = Math.cbrt(Math.max(0, c[0] / g)),
    gg = Math.cbrt(Math.max(0, c[1] / g)),
    b = Math.cbrt(Math.max(0, c[2] / g));
  return [0.3 * r + 0.55 * gg + 0.15 * b, r - gg, 0.5 * (r + gg) - b];
}
const dist = (a, b) => Math.hypot(1.6 * (a[0] - b[0]), a[1] - b[1], a[2] - b[2]);

function roughWeight(s) {
  if (s.size) {
    const z = [].concat(s.size);
    return 2 * ((z[0] || 1) * (z[1] ?? z[0]) + (z[1] ?? z[0]) * (z[2] ?? z[0]) + (z[0] || 1) * (z[2] ?? z[0]));
  }
  const L =
    s.from && s.to ? Math.hypot(s.to[0] - s.from[0], s.to[1] - s.from[1], s.to[2] - s.from[2]) : (s.length ?? 1);
  const r = Array.isArray(s.radius) ? Math.max(...s.radius) : (s.radius ?? 1);
  if (s.shape === 'hull' && s.sections?.length) {
    const A = s.sections;
    let m = 0;
    for (const q of A) m = Math.max(m, (q.w || 0) + (q.h || 0));
    return Math.abs(A[A.length - 1].x - A[0].x) * m * 1.5 + m * m * 0.2;
  }
  if (s.shape === 'sphere') return 12 * r * r;
  if (s.shape === 'torus') {
    const t = s.tube ?? r * 0.1;
    return 39 * r * (Array.isArray(t) ? (t[0] + t[1]) / 2 : t);
  }
  if (s.shape === 'frustum' && s.half)
    return 8 * (s.half[0] * s.half[1] + s.half[1] * s.half[2] + s.half[0] * s.half[2]);
  if (s.shape === 'beam') return 2 * ((s.w ?? 2) + (s.h ?? s.w ?? 2)) * L;
  return 6.3 * r * L + 6.3 * r * r;
}

const shade = (c) => {
  const k = lum(c) < 0.1 ? 1.35 : 0.8;
  return c.map((v) => v * k);
};
const paint = (c, rough = 0.5) => {
  const l = lum(c),
    k = c.map((v) => Math.min(0.92, Math.max(0.005, v * GAIN)));
  return [k[0], k[1], k[2], rough, l > 0.4 ? 0.05 : 0.12];
};

const cache = new WeakMap();
function build(plan) {
  if (plan && cache.has(plan)) return cache.get(plan);
  const P = MATERIALS.map((m) => m.slice());
  plan = plan || {};
  const named = (n) => (plan.tones?.[n] || DEFAULT_TONES[n]).slice(0, 3);
  const light = named('light'),
    mid = named('mid'),
    dark = named('dark'),
    acc = named('accent');
  //
  const fixed = [];
  const pin = (i, c, ok, keep) => {
    if (ok) {
      const e = paint(c, P[i][3]);
      if (keep) e[4] = P[i][4];
      P[i] = e;
      fixed.push(i);
    }
    return ok;
  };
  pin(8, light, lum(light) > 0.5);
  pin(2, mid, lum(mid) > 0.15 && lum(mid) < 0.4);
  pin(9, acc, lum(acc) > 0.12 && lum(acc) < 0.6);
  const tally = new Map();
  const addT = (c, w) => {
    if (!c || c.length < 3 || !c.slice(0, 3).every(Number.isFinite)) return;
    const key = c
      .slice(0, 3)
      .map((v) => v.toFixed(3))
      .join(',');
    const t = tally.get(key);
    if (t) t.w += w;
    else tally.set(key, { c: c.slice(0, 3), f: feat(c), w });
  };
  for (const s of plan.masses || [])
    if (s.role !== 'melt' && emitOf(s.emit) <= 0)
      addT(toneOf(plan, s.tone), 10 + Math.sqrt(Math.max(0, roughWeight(s)) || 0) * 10);
  for (const n of ['light', 'mid', 'dark', 'accent']) addT(named(n), 5);
  for (const n of Object.keys(plan.tones || {}))
    if (n !== 'melt' && Array.isArray(plan.tones[n])) addT(plan.tones[n], 4);
  const list = [...tally.values()].sort((a, b) => b.w - a.w);
  const free = FREE.slice(),
    chosen = fixed.map(
      (i) => list.find((t) => dist(t.f, feat(P[i], GAIN)) < 0.004) || { f: feat(P[i], GAIN), gen: true },
    );
  const put = (c, rough) => {
    const i = free.shift();
    P[i] = paint(c, rough);
    chosen.push({ c, f: feat(c), i });
  };
  const near = (f, th) => chosen.some((q) => dist(q.f, f) < th);
  let th = 0.025;
  const take = (limit) => {
    for (const t of list) {
      if (free.length <= limit) break;
      if (!near(t.f, th)) put(t.c);
    }
  };
  take(9);
  //
  const err = list.map((t) => Math.min(1, ...chosen.map((q) => dist(q.f, t.f))));
  const heads = chosen.filter((q) => q.c).length;
  while (free.length > Math.min(4, heads)) {
    let bi = -1,
      bs = 0;
    list.forEach((t, j) => {
      const s = err[j] > th ? t.w * err[j] * err[j] : 0;
      if (s > bs) {
        bs = s;
        bi = j;
      }
    });
    if (bi < 0) break;
    put(list[bi].c);
    list.forEach((t, j) => {
      err[j] = Math.min(err[j], dist(list[bi].f, t.f));
    });
  }
  //
  const mains = chosen.filter((q) => !q.gen && q.c);
  for (const q of mains) {
    if (!free.length) break;
    const d = shade(q.c);
    if (!near(feat(d), 0.03)) put(d, 0.52);
  }
  th = 0.012;
  take(0);
  //
  for (const i of free) {
    const others = PAINT.filter((j) => j !== i).map((j) => feat(P[j], GAIN));
    if (others.some((o) => dist(o, feat(P[i], GAIN)) < 0.03)) {
      const ramp = [0.05, 0.09, 0.13, 0.18, 0.24, 0.32, 0.4, 0.5, 0.62];
      let best = null,
        bd = -1;
      for (const v of ramp) {
        const f = feat([v, v, v]);
        const d = Math.min(...others.map((o) => dist(o, f)));
        if (d > bd) {
          bd = d;
          best = v;
        }
      }
      P[i] = paint([best, best, best * 1.02]);
    }
  }
  const feats = PAINT.map((i) => feat(P[i], GAIN));
  const memo = new Map();
  const match = (c) => {
    const key = c[0] + ',' + c[1] + ',' + c[2];
    let r = memo.get(key);
    if (r !== undefined) return r;
    const f = feat(c);
    let bd = 1e9;
    PAINT.forEach((i, j) => {
      const d = dist(f, feats[j]) + (i === 3 || i === 13 ? 0.03 : 0);
      if (d < bd) {
        bd = d;
        r = i;
      }
    });
    memo.set(key, r);
    return r;
  };
  const tmemo = new Map();
  //
  const trim = (i) => {
    let r = tmemo.get(i);
    if (r !== undefined) return r;
    const c = P[i].slice(0, 3).map((v) => v / GAIN),
      f0 = feat(c),
      f = feat(shade(c));
    r = i;
    let bd = 0.06;
    PAINT.forEach((j, n) => {
      const g = feats[n];
      if (j === i || j === 13) return;
      const dl = Math.abs(g[0] - f0[0]);
      if (dl < 0.02 || dl > 0.075 || Math.hypot(g[1] - f0[1], g[2] - f0[2]) > 0.05) return;
      const dd = Math.min(dist(f, g), 0.03 + dist(f0, g));
      if (dd < bd) {
        bd = dd;
        r = j;
      }
    });
    tmemo.set(i, r);
    return r;
  };
  const out = { P, match, trim };
  cache.set(plan, out);
  return out;
}

export function palette(plan) {
  return build(plan).P.map((m) => m.map((v) => (Array.isArray(v) ? v.slice() : v)));
}
export const matcher = (plan) => build(plan);
