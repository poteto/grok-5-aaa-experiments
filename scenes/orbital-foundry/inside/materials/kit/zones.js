//
//
export const ROLES = {
  auto: 0,
  plain: 1,
  armour: 2,
  insulated: 3,
  service: 4,
  thermal: 5,
  refit: 6,
  cargo: 7,
  engine: 8,
  bare: 9,
};
const ALIAS = { armor: 2, insulation: 3, refurbished: 6, hot: 8 };
const id = (r) => {
  if (typeof r === 'number') return r & 15;
  const k = String(r).toLowerCase(),
    v = ROLES[k] ?? ALIAS[k];
  if (v === undefined) throw new Error(`unknown hull role "${r}"`);
  return v;
};
//
export const withRole = (flags, role) => {
  const r = id(role);
  return ((flags | 0) & ~0xf0) | (r << 4) | (r > 1 ? 4 : 0);
};
export const roleOf = (flags) => ((flags | 0) >> 4) & 15;

//
export const ROLE_INFO = {
  plain: { finish: null, age: 1 },
  armour: { finish: null, age: 1 },
  insulated: { finish: 4, age: 1 },
  service: { finish: 10, age: 1.3 },
  thermal: { finish: 14, age: 0.8 },
  refit: { finish: null, age: 0.15 },
  cargo: { finish: null, age: 1.2 },
  engine: { finish: 11, age: 1.3 },
  bare: { finish: 7, age: 0.8 },
};

//
export function hullRole(t, keel = 0) {
  const r =
    t < 0.14
      ? 8
      : t < 0.26
        ? 4
        : t > 0.9 || keel < -0.6
          ? 2
          : t > 0.72
            ? keel > 0.5
              ? 6
              : 3
            : keel > 0.7
              ? 5
              : Math.abs(keel) > 0.35
                ? 2
                : 7;
  return Object.keys(ROLES)[r];
}

function rng(seed) {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

//
//
export function planHull(length, { seed = 1, finish = 0, age = 0.4, module = 60, plan } = {}) {
  const r = rng(seed),
    n = plan ? plan.length : Math.max(3, Math.round(length / module));
  const w = Array.from({ length: n }, () => 0.65 + 0.7 * r()),
    sum = w.reduce((a, b) => a + b, 0);
  let x = 0;
  return w.map((v, i) => {
    const start = x,
      end = i === n - 1 ? length : x + (v / sum) * length;
    x = end;
    let role = plan ? Object.keys(ROLES)[id(plan[i])] : hullRole((start + end) / 2 / length, 0);
    const u = r();
    if (!plan && (role === 'cargo' || role === 'armour'))
      role = u < 0.3 ? 'armour' : u < 0.42 ? 'refit' : u < 0.52 ? 'thermal' : role;
    const info = ROLE_INFO[role] || ROLE_INFO.plain,
      keep = (finish >= 4 && finish <= 6) || finish >= 12;
    return {
      start,
      end,
      role,
      seed: r(),
      finish: keep || info.finish === null ? finish : info.finish,
      age: Math.min(1, age * info.age * (0.6 + 0.8 * r())),
      tint: 0.92 + 0.14 * r(),
      flags: withRole(4, role),
    };
  });
}

//
//
//
export function assignZones(
  parts,
  { axis, flip = false, up = 1, heatSources = [], minSize = 20, seed = 1, module = 60 } = {},
) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (const p of parts)
    if (p.center)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], p.center[k]);
        hi[k] = Math.max(hi[k], p.center[k]);
      }
  const ext = hi.map((h, k) => Math.max(h - lo[k], 1e-3));
  if (axis === undefined) axis = ext.indexOf(Math.max(...ext));
  if (up === axis) up = (axis + 1) % 3;
  const plan = planHull(ext[axis], { seed, module });
  for (const p of parts) {
    if (!p.center || roleOf(p.flags) || (p.size !== undefined && p.size < minSize)) continue;
    let t = (p.center[axis] - lo[axis]) / ext[axis];
    if (flip) t = 1 - t;
    const keel = ((p.center[up] - lo[up]) / ext[up]) * 2 - 1,
      m = plan.find((z) => t * ext[axis] <= z.end) || plan[plan.length - 1];
    let role = Math.abs(keel) > 0.6 && m.role !== 'engine' && m.role !== 'service' ? hullRole(t, keel) : m.role;
    if (heatSources.some((s) => Math.hypot(p.center[0] - s[0], p.center[1] - s[1], p.center[2] - s[2]) < (s[3] ?? 40)))
      role = 'engine';
    p.flags = withRole(p.flags, role);
    p.age = Math.min(1, (p.age ?? 0.4) * ROLE_INFO[role].age * (0.7 + 0.6 * m.seed));
  }
  return parts;
}
