const STEPS = 20,
  GRID = 100;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export function pickFor(v, shot) {
  if (v == null || typeof v !== 'object' || Array.isArray(v)) return v;
  if (v[shot] !== undefined) return v[shot];
  if (v.default !== undefined) return v.default;
  const all = Object.values(v).filter((x) => x != null);
  if (!all.length) return undefined;
  if (all.every((x) => typeof x === 'number')) return all.reduce((a, b) => a + b, 0) / all.length;
  const fs = all.map(costOf);
  return [-1, -0.5, 0, 0.5, 1].map((q) => [q, fs.reduce((a, f) => a + f(q), 0) / fs.length]);
}
function costOf(c) {
  if (typeof c === 'function') return c;
  if (!Array.isArray(c) || !c.length) return (q) => q;
  const s = c.slice().sort((a, b) => a[0] - b[0]);
  return (q) => {
    if (q <= s[0][0]) return s[0][1];
    for (let i = 1; i < s.length; i++)
      if (q <= s[i][0]) {
        const a = s[i - 1],
          b = s[i];
        return a[1] + ((b[1] - a[1]) * (q - a[0])) / (b[0] - a[0] || 1);
      }
    return s[s.length - 1][1];
  };
}

const GROUP = { saving: 0, shading: 0.6, texture: 2.5, geometry: 2.5, gi: 4, physics: 4.4 };

export function split(list, shot) {
  const items = list.map((c) => {
    const f = costOf(pickFor(c.cost, shot)),
      z = f(0),
      top = clamp(c.max ?? 1, 0, 1);
    const hi = top > 0 && f(top) - z > 1e-3 ? top : 0;
    return {
      c,
      f: (q) => f(q) - z,
      w: Math.max(1e-3, pickFor(c.weight, shot) ?? 1),
      lo: clamp(c.min ?? -1, -1, 0),
      hi,
      g: GROUP[c.group || c.kind] ?? 3.4,
    };
  });
  let total = 0;
  for (const i of items) total += Math.abs(i.f(i.hi)) + Math.abs(i.f(i.lo));
  const eps = Math.max(1e-3, total * 0.03) / STEPS;
  const up = [],
    down = [];
  for (const i of items) {
    for (let s = 0; s < STEPS; s++) {
      const u = (s + 0.5) / STEPS;
      if (i.hi > 0) {
        const ms = Math.max(eps, i.f((i.hi * (s + 1)) / STEPS) - i.f((i.hi * s) / STEPS));
        up.push({ i, s, ms, key: (i.w * Math.pow(1.1 - u, 3)) / STEPS / Math.sqrt(ms * (total / STEPS || 1)) });
      }
      if (i.lo < 0) {
        const ms = Math.max(eps, i.f((i.lo * s) / STEPS) - i.f((i.lo * (s + 1)) / STEPS));
        down.push({ i, s, ms, key: -(i.g + u + 0.2 * Math.log2(i.w)) });
      }
    }
  }
  const fill = (slices, sign) => {
    const by = new Map();
    for (const sl of slices) {
      const p = by.get(sl.i);
      if (p !== undefined && sl.key > p) sl.key = p;
      by.set(sl.i, sl.key);
    }
    slices.sort((x, y) => y.key - x.key || x.s - y.s);
    const sum = slices.reduce((a, s) => a + s.ms, 0) || 1,
      cur = new Map(items.map((i) => [i, 0]));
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
      const part = slices[j];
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
  const q = (c, g) => {
    const i = map.get(c);
    if (!i || !g) return 0;
    const t = g > 0 ? i.up : i.down,
      x = Math.min(1, Math.abs(g)) * GRID,
      k = Math.min(GRID - 1, Math.floor(x));
    const v = t[k] + (t[k + 1] - t[k]) * (x - k);
    if (c.lead > 0) {
      const m = Math.abs(g) * c.lead * (g > 0 ? i.hi : -i.lo);
      return g > 0 ? Math.min(v, m) : Math.max(v, -m);
    }
    return v;
  };
  const ms = (c, v) => map.get(c)?.f(v) ?? 0;
  const sum = (g) => items.reduce((a, i) => a + i.f(q(i.c, g)), 0);
  return { q, ms, sum, top: items.some((i) => i.hi > 0) ? 1 : 0 };
}
