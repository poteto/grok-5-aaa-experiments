import { clamp } from './plan.js';

const ORDER = { shading: 0, texture: 1, geometry: 2, gi: 3, physics: 4, resolution: 5 };
const STEPS = 20,
  GRID = 100;

const avgCache = new WeakMap();
export function pick(v, shot) {
  if (v == null || typeof v !== 'object' || Array.isArray(v)) return v;
  const hit = v[shot] ?? v.default;
  if (hit !== undefined) return hit;
  if (avgCache.has(v)) return avgCache.get(v);
  const all = Object.values(v).filter((x) => x != null);
  let out;
  if (all.length && all.every((x) => typeof x === 'number')) out = all.reduce((a, b) => a + b, 0) / all.length;
  else if (all.length) {
    const fs = all.map((x) => {
      const f = costFn(x),
        z = f(0);
      return (q) => f(q) - z;
    });
    out = [-1, -0.5, 0, 0.25, 0.5, 0.75, 1].map((q) => [q, fs.reduce((a, f) => a + f(q), 0) / fs.length]);
  }
  avgCache.set(v, out);
  return out;
}

export function costFn(cost) {
  if (typeof cost === 'function') return cost;
  if (!Array.isArray(cost) || !cost.length) return (q) => q * 2;
  const c = cost.slice().sort((a, b) => a[0] - b[0]);
  if (c.length === 1) (c.push(c[0][0] === 0 ? [1, c[0][1]] : [0, 0]), c.sort((a, b) => a[0] - b[0]));
  return (q) => {
    let i = 1;
    while (i < c.length - 1 && c[i][0] < q) i++;
    const a = c[i - 1],
      b = c[i],
      d = b[0] - a[0];
    return d > 0 ? a[1] + ((b[1] - a[1]) * (q - a[0])) / d : b[1];
  };
}

export function buildAlloc(list, shot, gated = true) {
  const items = list.map((c) => {
    const f = costFn(pick(c.cost, shot));
    const base = f(0);
    const lo = clamp(c.min ?? -1, -1, 0),
      hi = c.kind === 'resolution' ? 0 : clamp(c.max ?? 1, 0, 1);
    const apart = gated && c.kind === 'resolution';
    return {
      c,
      f: (q) => f(q) - base,
      w: Math.max(1e-3, pick(c.weight, shot) ?? 1),
      lo,
      hi,
      on: c.enabled !== false && !apart,
      known: pick(c.cost, shot) != null,
    };
  });
  const live = items.filter((i) => i.on);
  let total = 0;
  for (const i of live) total += Math.abs(i.f(i.hi)) + Math.abs(i.f(i.lo));
  const eps = Math.max(1e-3, total * 0.02) / STEPS;
  const up = [],
    down = [];
  for (const i of live) {
    for (let s = 0; s < STEPS && i.hi > 0; s++) {
      const a = (i.hi * s) / STEPS,
        b = (i.hi * (s + 1)) / STEPS;
      const ms = Math.max(eps, i.f(b) - i.f(a));
      const u = (s + 0.5) / STEPS;
      const gain = (Math.sqrt(i.w) * (1.05 - u) * (1.05 - u)) / STEPS;
      up.push({ i, s, ms, key: gain / ms });
    }
    for (let s = 0; s < STEPS && i.lo < 0; s++) {
      const a = (i.lo * s) / STEPS,
        b = (i.lo * (s + 1)) / STEPS;
      const ms = Math.max(eps, i.f(a) - i.f(b));
      const tier = ORDER[i.c.kind] ?? 2;
      const pos = tier === 5 ? 100 + s / STEPS : tier * 0.6 + s / STEPS + 0.25 * Math.log2(i.w);
      down.push({ i, s, ms, key: -pos });
    }
  }
  const fill = (slices, sign) => {
    const byItem = new Map();
    for (const sl of slices) {
      const p = byItem.get(sl.i);
      if (p != null && sl.key > p) sl.key = p;
      byItem.set(sl.i, sl.key);
    }
    slices.sort((x, y) => y.key - x.key || x.s - y.s);
    const sum = slices.reduce((a, s) => a + s.ms, 0) || 1;
    const cur = new Map(items.map((i) => [i, 0]));
    for (const i of items) i[sign > 0 ? 'up' : 'down'] = new Float64Array(GRID + 1);
    let acc = 0,
      j = 0;
    for (let g = 1; g <= GRID; g++) {
      const goal = (sum * g) / GRID;
      while (j < slices.length && acc + slices[j].ms <= goal + 1e-12) {
        const sl = slices[j++];
        acc += sl.ms;
        cur.set(sl.i, (sl.s + 1) / STEPS);
      }
      const part = j < slices.length ? slices[j] : null;
      for (const i of items) {
        let u = g === GRID ? 1 : cur.get(i);
        if (part && part.i === i && g < GRID) u = (part.s + (goal - acc) / part.ms) / STEPS;
        i[sign > 0 ? 'up' : 'down'][g] = u * (sign > 0 ? i.hi : i.lo);
      }
    }
  };
  fill(up, 1);
  fill(down, -1);
  const map = new Map(items.map((i) => [i.c, i]));
  return {
    q(c, g) {
      const i = map.get(c);
      if (!i || !i.on || g === 0) return 0;
      const t = g > 0 ? i.up : i.down,
        x = Math.min(1, Math.abs(g)) * GRID,
        k = Math.min(GRID - 1, Math.floor(x));
      return t[k] + (t[k + 1] - t[k]) * (x - k);
    },
    ms(c, q) {
      const i = map.get(c);
      return i ? i.f(q) : 0;
    },
    get known() {
      return live.some((i) => i.known);
    },
    get count() {
      return live.length;
    },
    knownTotal(g) {
      let s = 0;
      for (const i of live) if (i.known) s += i.f(this.q(i.c, g));
      return s;
    },
    total(g) {
      let s = 0;
      for (const i of live) s += i.f(this.q(i.c, g));
      return s;
    },
  };
}
