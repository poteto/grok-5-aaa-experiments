const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
function hash(x, y, s = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function rng(a, b, s) {
  let q = (hash(a, b, s) * 4294967296) >>> 0;
  const f = () => {
    q = (q + 0x6d2b79f5) >>> 0;
    let t = q;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.r = (lo, hi) => lo + (hi - lo) * f();
  f.g = (k = 1) => (f() + f() + f() - 1.5) * 2 * k;
  f.pick = (A) => A[Math.floor(f() * A.length)];
  return f;
}
function noise(x, y, s) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = hash(i, j, s),
    b = hash(i + 1, j, s),
    c = hash(i, j + 1, s),
    d = hash(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y, s) => noise(x, y, s) * 0.65 + noise(x * 2.3 + 5.1, y * 2.3 + 1.7, s + 1) * 0.35;

const YARD = [
  ['clover', 4.0, 12.8, 0.8, 4, 1.4, 0.6],
  ['plantain', 1.4, 12.4, 0.9, 3, 1.3, 0],
  ['plantain', 3.4, 13.8, 1.0, 3, 1.3, 0],
  ['dandelion', 3.0, 12.4, 1.0, 3, 1.4, 0.4],
  ['dandelion', 4.2, 14.2, 0.8, 3, 1.3, 0],
  ['plantain', -0.4, 13.6, 0.8, 3, 1.2, 0],
  ['tuft', 4.6, 10.6, 0.7, 3, 1.3, 1],
  ['clover', -1.4, 13.2, 0.8, 4, 1.4, 0],
  ['clover', 3.3, 11.2, 0.7, 3, 1.4, 0.3],
  ['flecks', 5.0, 8.8, 0.4, 2, 1.4, 1.4],
  ['forb', -2.2, 20.6, 1.2, 6, 1.6, 1.5],
  ['sorrel', -2.4, 21.0, 1.0, 3, 1.5, 1.5],
  ['forb', -2.9, 18.4, 1.0, 5, 1.5, 1.5],
  ['hawkweed', -2.6, 19.4, 0.9, 3, 1.4, 1.5],
  ['trefoil', -3.1, 17.0, 0.8, 2, 1.4, 1.5],
  ['tuft', -3.3, 15.6, 0.8, 4, 1.4, 1.5],
  ['spikes', -2.0, 21.6, 0.8, 2, 1.4, 1.5],
  ['litter', -2.5, 19.8, 1.0, 3, 1.4, 1.5],
  ['bedstraw', -8.5, 1.0, 1.6, 8, 1.8, 1.5],
  ['spikes', -9.5, 4.5, 1.8, 9, 1.8, 1.4],
  ['bedstraw', -10.5, -2.5, 1.6, 7, 1.6, 1.2],
  ['spikes', -11.5, 0.5, 1.8, 7, 1.6, 1.5],
  ['sorrel', -8, -4, 1.4, 5, 1.5, 1.3],
  ['forb', -9, 7.5, 1.6, 7, 1.5, 1.2],
  ['deadstalk', -10, 6, 1.5, 2, 1.2, 0],
  ['bedstraw', -12.5, 8, 1.4, 6, 1.6, 1.0],
  ['spikes', -13, 11, 1.6, 6, 1.6, 1.0],
  ['yarrow', -7, 12, 1.2, 4, 1.5, 0.8],
  ['whiteclover', 6.6, 12.0, 0.5, 3, 1.4, 0.4],
  ['flecks', 6.7, 12.1, 0.5, 6, 1.4, 1.0],
  ['flecks', 9.3, 10.9, 0.45, 6, 1.4, 0.8],
  ['flecks', 7.4, 4.5, 0.6, 6, 1.4, 1.4],
  ['flecks', 6.4, 15.7, 0.4, 6, 1.4, 0.6],
  ['flecks', 10.4, 7.6, 0.45, 5, 1.4, 1.2],
  ['clover', 7, 6, 1.2, 6, 1.5, 1.4],
  ['dandelion', 8, 3, 1.2, 5, 1.4, 1.4],
  ['flecks', 8.5, 0.5, 0.7, 7, 1.4, 1.4],
  ['plantain', 6.8, 9, 1.2, 5, 1.4, 1],
  ['tuft', 9.5, 9.5, 1.0, 4, 1.5, 1.0],
  ['clover', 9, 11.5, 1.0, 5, 1.5, 0.8],
  ['dandelion', 10.5, 6.5, 1.2, 5, 1.5, 1.2],
  ['yarrow', 11.5, 8.5, 1.0, 3, 1.6, 1.2],
  ['spikes', 12.5, 5, 1.4, 5, 1.8, 1.4],
  ['bedstraw', 11, 13, 1.2, 5, 1.8, 0.9],
  ['spikes', 10, 14.5, 1.3, 4, 1.8, 0.8],
  ['forb', 12, 10.5, 1.4, 6, 1.6, 1.1],
  ['tuft', 6.2, 4, 0.8, 3, 1.4, 1.5],
  ['forb', 6.5, 15.5, 1.0, 4, 1.5, 0.5],
  ['flecks', -3.8, 10.8, 0.6, 6, 1.4, 1.0],
  ['bedstraw', -7.5, 9.5, 1.2, 4, 1.6, 1.2],
  ['spikes', -8, 11.5, 1.3, 4, 1.6, 1.2],
];

const LAWN4 = [
  [0.62, 0.874, 0.012, 0.011, 11, 4],
  [0.598, 0.862, 0.009, 0.01, 4, 2],
  [0.668, 0.868, 0.009, 0.008, 4, 2],
  [0.572, 0.834, 0.009, 0.011, 5, 2],
  [0.535, 0.824, 0.006, 0.007, 2, 1],
  [0.565, 0.8, 0.01, 0.006, 1, 0],
  [0.655, 0.925, 0.006, 0.006, 2, 1],
  [0.702, 0.945, 0.007, 0.007, 3, 1],
  [0.662, 0.992, 0.008, 0.005, 3, 0],
  [0.803, 0.99, 0.008, 0.006, 3, 0],
  [0.745, 0.96, 0.02, 0.015, 1, 0],
  [0.86, 0.95, 0.02, 0.015, 1, 0],
  [0.71, 0.89, 0.015, 0.01, 1, 0],
  [0.93, 0.9, 0.02, 0.01, 1, 0],
];

const MEADOW = [
  ['bedstraw', 97.2, 14.2, 0.9, 7, 2.2, 1.6],
  ['bedstraw', 101.0, 20.0, 0.7, 4, 2.0, 1.5],
  ['bedstraw', 95.8, 10.2, 0.8, 5, 2.2, 1.4],
  ['forb', 95.0, 12.6, 1.0, 5, 1.6, 1.4],
  ['hawkweed', 96.0, 15.6, 0.7, 4, 2.0, 1.6],
  ['yarrow', 98.6, 15.6, 1.1, 5, 2.4, 1.9],
  ['sorrel', 96.5, 17.0, 0.8, 5, 2.0, 1.3],
  ['forb', 99.0, 12.2, 1.2, 5, 1.6, 1.2],
  ['chives', 97.8, 18.3, 0.5, 3, 2.0, 1.2],
  ['chives', 100.2, 22.0, 0.7, 3, 2.0, 1.6],
  ['stonecrop', 97.0, 18.8, 1.8, 5, 1.5, 1.0],
  ['stonecrop', 99.0, 20.5, 2.0, 5, 1.5, 1.4],
  ['stonecrop', 98.5, 23.5, 1.8, 4, 1.5, 0.5],
  ['orpine', 99.0, 19.0, 0.8, 2, 1.4, 1.2],
  ['trefoil', 97.2, 17.8, 0.7, 2, 1.5, 1.2],
  ['yarrow', 101.0, 8.5, 1.0, 4, 2.2, 1.4],
  ['forb', 100.5, 23.5, 1.2, 5, 1.5, 1.5],
  ['harebell', 100.3, 18.8, 0.7, 3, 2.0, 1.3],
  ['dropwort', 103.5, 14.8, 1.3, 6, 2.2, 1.5],
  ['dropwort', 107.5, 8.5, 1.6, 5, 2.4, 1.3],
  ['bedstraw', 101.8, 11.5, 1.2, 6, 2.4, 1.5],
  ['spikes', 102.5, 20.5, 1.3, 6, 2.2, 1.4],
  ['yarrow', 102.5, 23.0, 1.0, 4, 2.2, 1.4],
  ['bedstraw', 99.8, 24.5, 0.9, 4, 2.2, 1.5],
  ['redclover', 102.5, 18.6, 0.7, 3, 1.8, 1.3],
  ['sorrel', 101, 6.0, 1.1, 4, 2.2, 1.4],
  ['deadstalk', 99.0, 13.2, 0.6, 1, 1, 0],
  ['deadstalk', 97.3, 15.0, 0.3, 1, 1, 0],
  ['deadstalk', 103.5, 18.5, 1.0, 1, 1, 0],
  ['deadstalk', 104, 10.5, 1.5, 2, 1, 0],
  ['deadstalk', 101, 21.5, 0.8, 1, 1, 0],
  ['litter', 96.5, 15.5, 1.5, 4, 1.5, 1.4],
  ['litter', 98, 18.3, 1.0, 3, 1.4, 1.2],
  ['spikes', 108, 13, 2.0, 6, 2.2, 1.4],
  ['raspberry', 102.5, 10.0, 0.8, 1, 1.5, 1.4],
  ['raspberry', 104, 24.5, 1.0, 1, 1.5, 1.4],
  ['dropwort', 110, 12, 1.6, 4, 2.2, 1.4],
  ['forb', 97.0, 16.6, 0.7, 4, 1.5, 1.4],
  ['spikes', 100, 14.2, 1.0, 4, 2.2, 1.4],
  ['forb', 96.2, 11.0, 0.8, 4, 1.6, 1.3],
  ['forb', 105, 16.5, 1.5, 4, 1.6, 1.4],
  ['forb', 46.5, 42.5, 1.2, 5, 1.6, 0.8],
  ['forb', 45.5, 38.5, 1.4, 5, 1.5, 1.0],
  ['spikes', 55, 45.5, 1.5, 4, 2.0, 0.8],
  ['sorrel', 47.5, 45.5, 1.0, 3, 2.0, 0.6],
  ['spikes', 57, 46.5, 1.6, 5, 2.0, 0.8],
  ['deadstalk', 56, 44.5, 1.5, 3, 1, 0],
  ['dropwort', 70, 37, 2.2, 5, 2.4, 0.8],
  ['bedstraw', 66, 32, 2.0, 5, 2.4, 0.8],
  ['dropwort', 78, 28, 2.2, 5, 2.4, 0.8],
];

const DRIFT = [
  ['bedstraw', 0.45, 1.1, 0.1, 0.9],
  ['yarrow', 0.3, 1.0, 0.0, 0.9],
  ['hawkweed', 0.55, 1.1, 0.3, 0.85],
  ['sorrel', 0.5, 1.1, 0.2, 0.9],
  ['spikes', 0.4, 1.1, 0.0, 1.05],
  ['chives', 0.5, 1.1, 0.8, 1.0],
  ['trefoil', 0.4, 1.1, 0.5, 0.85],
  ['harebell', 0.5, 1.1, 0.3, 0.8],
  ['dropwort', 0.15, 0.7, -0.3, 0.85],
  ['redclover', 0.2, 0.7, 0.0, 0.8],
  ['buttercup', 0.1, 0.6, -0.2, 0.8],
];
const LAWN = [
  ['clover', 3],
  ['dandelion', 2.2],
  ['plantain', 2],
  ['tuft', 1.2],
  ['flecks', 0.8],
  ['whiteclover', 0.5],
];

const GRADED = {
  bedstraw: [0, 3, 1, 4, 2],
  sorrel: [0, 3, 1, 2],
  spikes: [0, 3, 1, 2],
  yarrow: [0, 4, 1, 3, 2],
  dropwort: [0, 3, 1, 2],
  hawkweed: [0, 1, 2],
  chives: [0, 1, 2],
};

export function place(env, lib, P) {
  const { ground: G, layout: L } = env,
    Y = G.chapel,
    seed = (env.seed || 1) * 101;
  const out = [],
    count = {};
  const nearAt = G.nearAt || (() => 1),
    capAt = G.capAt || (() => 99),
    clearAt = G.clearAt || (() => 99);
  const C = {},
    C2 = {};
  const eyes = [];
  const eye = (c, reach, w = 1) => {
    if (!c?.position) return;
    const dx = c.target[0] - c.position[0],
      dz = c.target[2] - c.position[2],
      l = Math.hypot(dx, dz) || 1;
    eyes.push({
      x: c.position[0],
      z: c.position[2],
      fx: dx / l,
      fz: dz / l,
      reach,
      w,
      half: Math.cos(Math.min(3, Math.atan(Math.tan(((c.fovY || 45) * Math.PI) / 360) * (c.aspect || 16 / 9)) + 0.2)),
    });
  };
  eye(L.views?.v4, 22);
  eye(L.views?.v2, 40, 0.8);
  const shots = (env.shots?.length ? env.shots : L.shots) || [];
  for (const s of shots)
    if (/meadow|chapel/.test(s.name || ''))
      for (const c of [s.from, s.mid, s.to]) eye(c, /meadow/.test(s.name) ? 26 : 30, /meadow/.test(s.name) ? 1 : 0.7);
  const focus = (x, z) => {
    let f = 0.08;
    for (const e of eyes) {
      const dx = x - e.x,
        dz = z - e.z,
        d = Math.hypot(dx, dz);
      if (d > e.reach * 1.6) continue;
      const facing = d < 4 || (dx * e.fx + dz * e.fz) / d > e.half;
      f = Math.max(f, (facing ? e.w : 0.2) * (1 - ss(e.reach * 0.6, e.reach * 1.6, d)));
    }
    return f;
  };
  const shrubs = [...(G.heroes || L.shrubs || [])]
    .filter((h) => Number.isFinite(h.x))
    .map((h) => ({ x: h.x, z: h.z, r: h.r || 1, h: h.h || 1, sp: h.species || '', id: h.id, hero: 1 }));
  const shared = env.team?.shrubs;
  if (Array.isArray(shared))
    for (const s of shared)
      if (Number.isFinite(s?.x)) shrubs.push({ x: s.x, z: s.z, r: s.r || 1, h: s.h || 1, sp: s.species || '' });
  let crowns = G.crowns?.length ? G.crowns : null;
  if (!crowns)
    try {
      crowns = env.ctx?.get?.('trees.crowns');
    } catch {}
  const trees = (Array.isArray(crowns) && crowns.length ? crowns : G.trees || [])
    .filter((t) => Number.isFinite(t?.x))
    .map((t) => ({ x: t.trunk?.[0] ?? t.x, z: t.trunk?.[2] ?? t.z, r: t.r || 2, tr: (t.trunk?.[3] || 0.25) + 0.3 }));
  const grid = (list) => {
    const m = new Map();
    for (const o of list) {
      const R = o.r + 3;
      for (let i = Math.floor((o.x - R) / 8); i <= Math.floor((o.x + R) / 8); i++)
        for (let j = Math.floor((o.z - R) / 8); j <= Math.floor((o.z + R) / 8); j++) {
          const k = i * 4096 + j;
          (m.get(k) || m.set(k, []).get(k)).push(o);
        }
    }
    return (x, z) => m.get(Math.floor(x / 8) * 4096 + Math.floor(z / 8)) || [];
  };
  const shrubsNear = grid(shrubs),
    treesNear = grid(trees);
  const feet = (G.feet || []).map((f) => ({
    ...f,
    c: Math.cos(f.rotY || 0),
    s: Math.sin(f.rotY || 0),
    r: Math.hypot(f.w, f.d) / 2 + 4,
  }));
  const feetNear = grid(feet);
  const wallD = (x, z) => {
    let m = 9;
    for (const f of feetNear(x, z)) {
      const dx = x - f.x,
        dz = z - f.z;
      m = Math.min(
        m,
        Math.hypot(
          Math.max(Math.abs(f.c * dx - f.s * dz) - f.w / 2, 0),
          Math.max(Math.abs(f.s * dx + f.c * dz) - f.d / 2, 0),
        ),
      );
    }
    return m;
  };
  const props = (L.props || []).filter((p) => Number.isFinite(p.x));
  const BAKED = { 0.3: 1.6, 0.5: 2.1, 0.75: 1.3, 0.78: 1.8, 0.15: 2.0, 0.92: 1.3, 0.7: 2.0, 0.6: 1.6, 0.9: 2.0 };
  let baked = false;
  if (env.swardAt && eyes.length) {
    let hit = 0,
      n = 0;
    for (const e of eyes)
      for (let k = 1; k < 12; k++) {
        const s = env.swardAt(e.x + e.fx * k * 2.3 + (k % 3), e.z + e.fz * k * 2.3);
        if (!s || s.guess || !(s.cover > 0.3) || s.dry < 0.1) continue;
        n++;
        if (s.type === undefined && BAKED[s.dry]) hit++;
      }
    baked = n > 5 && hit > n * 0.8;
  }
  const lawnish = (s, x, z) => (s.type ? s.type === 'lawn' : baked ? s.dry < 0.1 : s.dry < 0.25 && capAt(x, z) < 50);
  const tall = (s, x, z) => {
    const h = clamp(s.h || 0, 0, 1.2);
    if (lawnish(s, x, z)) return h * 1.3 + 0.01;
    return baked ? h * (BAKED[s.dry] || 1.6) * 1.1 + 0.05 : h * 1.6 + 0.05;
  };
  const sward = (x, z, c) => {
    const s = env.swardAt ? env.swardAt(x, z) : null;
    if (s && !s.guess && Number.isFinite(s.h))
      return {
        h: tall(s, x, z),
        raw: s.h,
        dry: s.dry ?? c.dry,
        cover: s.cover ?? c.grass,
        real: 1,
        lawn: lawnish(s, x, z),
      };
    return {
      h: Math.min(capAt(x, z) * 0.85, mix(0.14, 0.25, ss(0.1, 0.7, c.dry)) * (0.6 + 0.4 * c.grass)),
      dry: c.dry,
      cover: c.grass,
    };
  };
  const rockNear = (x, z, r = 1.2) => {
    let m = 0;
    for (let k = 0; k < 6; k++) {
      const a = k * 1.047 + 0.3;
      m = Math.max(m, G.coverAt(x + Math.cos(a) * r, z + Math.sin(a) * r, C2).rock);
    }
    return m;
  };
  const grassNear = (x, z, r = 0.6) => {
    let m = 0;
    for (let k = 0; k < 6; k++) {
      const a = k * 1.047;
      m = Math.max(m, G.coverAt(x + Math.cos(a) * r, z + Math.sin(a) * r, C2).grass);
    }
    return m;
  };
  function put(name, x, z, R, o = {}) {
    const V = lib[name];
    if (!V) return false;
    const gr = GRADED[name],
      pickv = R();
    const m =
      o.v !== undefined
        ? V[o.v % V.length]
        : gr && o.vig !== undefined
          ? V[gr[Math.min(gr.length - 1, Math.floor(clamp(o.vig + (pickv - 0.5) * 0.5) * gr.length))] % V.length]
          : V[Math.floor(pickv * V.length)];
    const rot = R() * 6.2832,
      sc = (o.s || 1) * (o.vig !== undefined ? R.r(0.75, 1.2) : R.r(0.82, 1.18)),
      ph = R(),
      rank = R() * 1.5,
      tv = R.r(0.88, 1.1),
      hv = R.g(0.06),
      jv = o.vig !== undefined ? R.r(0.4, 1.5) * mix(0.7, 1.25, o.vig) : R.r(0.6, 1.4);
    if (nearAt(x, z) < 0.3 + 0.5 * ph) return false;
    if (G.stage && !o.stage && (G.stage.keep('herbs', x, z) < 0.2 + 0.6 * ph || G.stage.keep('grass', x, z) < 0.5))
      return false;
    const c = G.coverAt(x, z, C);
    const thin = name === 'stonecrop';
    if (c.built > 0.2 || c.path > (thin ? 0.3 : 0.25) || c.shore > 0.5) return false;
    if (
      thin
        ? c.rock < 0.3
          ? rockNear(x, z, 0.5) < 0.6
          : c.rock > 0.8 && grassNear(x, z, 0.35) < 0.5
        : c.rock > (o.rock ?? 0.45) || c.grass < 0.4
    )
      return false;
    if (wallD(x, z) < (name === 'carpet' ? 0.15 : Math.min(0.5, m.rad * 0.8 + 0.1))) return false;
    if (Y && Y.weedAt(x, z) > 0.15) return false;
    for (const s of shrubsNear(x, z)) if (Math.hypot(s.x - x, s.z - z) < s.r * 0.8) return false;
    for (const t of treesNear(x, z)) if (Math.hypot(t.x - x, t.z - z) < t.tr) return false;
    for (const p of props) if (Math.abs(p.x - x) < 0.6 && Math.abs(p.z - z) < 0.6) return false;
    if (G.narrowPaths && G.trackAt) {
      const t = G.trackAt(x, z);
      if (t && t.track.tread > 0 && t.d < t.track.tread * 0.5 + 0.2 && t.wear > 0.3) return false;
      if (t && t.d < (t.track.verge || 0) * 0.5 && m.top > 0.3) return false;
    }
    const sw = sward(x, z, c);
    if (!thin && sw.cover < 0.25) return false;
    if (sw.real && !m.low && m.rise > 0) {
      let mx = 0,
        av = 0;
      for (let k = 0; k < 4; k++) {
        const a = k * 1.571 + 0.4,
          qx = x + Math.cos(a) * 0.6,
          qz = z + Math.sin(a) * 0.6,
          q = env.swardAt(qx, qz);
        const hh = q && q.h > 0 ? tall(q, qx, qz) : 0;
        mx = Math.max(mx, hh);
        av += hh / 4;
      }
      sw.h = clamp(mix(av, mx, 0.5), sw.h, sw.h * 1.6 + 0.05);
    }
    const y = G.heightAt(x, z);
    if (y < 0.4) return false;
    if (G.flooded?.keep && G.flooded.keep(x, z) < 0.3 + 0.5 * ph) return false;
    if (G.normalAt && G.normalAt(x, z, 0.4)[1] < (thin ? 0.8 : 0.72)) return false;
    const ceil = Math.min(capAt(x, z), clearAt(x, z));
    let sx = sc,
      sy = sc * (o.hk || 1),
      lift = 0;
    const nat = m.top * sy,
      rise = m.rise || 0,
      over = (m.over || 0) * jv * (o.ok || 1);
    if (rise > 0) {
      const want = mix(nat, Math.max(sw.h * 1.1 + over, nat * (m.low ? 0.75 : o.vig !== undefined ? 0.9 : 0.95)), rise);
      if (want > nat) {
        const hi = m.bloom || name === 'sorrel' || name === 'spikes';
        const k = Math.min(want / nat, m.low ? 1.2 : hi ? 1.8 : 1.4);
        sy *= k;
        sx *= Math.min(m.tiny || m.low ? 1.05 : 1.25, Math.sqrt(k));
        lift = Math.min(m.low ? 0.25 : hi ? 0.35 : 0.25, want - m.top * sy);
      } else sy *= want / nat;
    }
    let top = m.top * sy + lift;
    const lim = ceil * 0.97;
    if (top > lim) {
      const cut = Math.min(lift, top - lim);
      lift -= cut;
      top -= cut;
      if (top > lim) {
        const k = lim / top;
        if (k < (o.minK || 0.55)) return false;
        sy *= k;
        sx *= Math.max(0.75, Math.sqrt(k));
      }
    }
    const dry = clamp(sw.dry),
      g = tv * (o.k || 1);
    const tint = [g * (1.04 + 0.25 * dry + hv), g * (1 + 0.02 * dry), g * (0.9 + 0.1 * dry - hv)];
    out.push({
      m,
      x,
      y: y - 0.01,
      z,
      rot,
      sy,
      sx,
      lift,
      sward: thin ? 0 : sw.h * 0.8 * (o.occ ?? 1),
      tint,
      ph,
      cap: Math.min(ceil, 9),
      drape: m.drape ?? (m.rad > 0.25 ? 0.8 : 0.5),
      flags: m.low ? 0 : 2,
      rank: o.rank ?? rank,
      bias: 1,
      cast: !!m.cast,
    });
    count[name] = (count[name] || 0) + 1;
    return true;
  }
  function group(name, x, z, r, n, st, ang, R, o = {}) {
    if (GRADED[name] || (lib[name]?.[0].bloom && !lib[name][0].tiny)) return drift(name, x, z, r, n, st, ang, R, o);
    const ca = Math.cos(ang),
      sa = Math.sin(ang),
      want = Math.round(n * 1.5);
    let got = 0;
    for (let i = 0; i < want * 2 && got < want; i++) {
      const a = R() * 6.2832,
        d = (R() < 0.15 ? 1 + R() * 0.8 : Math.sqrt(R())) * r,
        u = Math.cos(a) * d * st,
        v = (Math.sin(a) * d) / Math.sqrt(st);
      if (
        put(name, x + u * ca - v * sa, z + u * sa + v * ca, R, { ...o, s: (o.s || 1) * mix(1.1, 0.85, clamp(d / r)) })
      )
        got++;
    }
  }
  function drift(name, x, z, r, n, st, ang, R, o = {}) {
    const want = Math.round(n * 1.5),
      dir = R() < 0.5 ? 1 : -1,
      ca = Math.cos(ang) * dir,
      sa = Math.sin(ang) * dir,
      bend = R.g(0.5);
    const len = r * Math.max(1.6, st) * 1.5,
      knot = R() < 0.5 ? R.r(0.35, 0.6) : -1,
      vig0 = o.full ? 1.3 : R.r(0.85, 1.1);
    let got = 0;
    for (let i = 0; i < want * 3 && got < want; i++) {
      const q = R();
      let t = q < 0.35 ? Math.abs(R.g(0.22)) : knot > 0 && q < 0.55 ? knot + R.g(0.1) : Math.pow(R(), 1.3);
      t = clamp(t, -0.1, 1.2);
      const core = Math.max(Math.exp(-t * t * 9), knot > 0 ? 0.75 * Math.exp(-((t - knot) ** 2) * 40) : 0);
      const vig = clamp(Math.max(core, 0.6 * (1 - t)) * vig0);
      const u = (t - 0.1) * len,
        v = R.g(r * (0.4 + 0.3 * t)) + bend * r * t * t;
      if (put(name, x + u * ca - v * sa, z + u * sa + v * ca, R, { ...o, vig, s: (o.s || 1) * mix(0.78, 1.15, vig) }))
        got++;
    }
  }
  if (P('gallery', 0)) {
    const names = Object.keys(lib);
    names.forEach((n, i) => {
      const m = lib[n][Math.min(1, lib[n].length - 1)],
        x = 100 + i * 3,
        z = 60;
      out.push({
        m,
        x,
        y: G.heightAt(x, z) + 30,
        z,
        rot: 0.5,
        sy: 1,
        sx: 1,
        lift: 0,
        sward: 0,
        tint: [1, 1, 1],
        ph: 0.3,
        cap: 9,
        drape: 0,
        flags: 0,
        rank: 0,
      });
    });
    return out;
  }
  const v4 = L.views?.v4;
  if (Y && v4?.position && v4.target && v4.fovY && Math.hypot(v4.position[0] - 55.96, v4.position[2] - 51.84) < 3) {
    const E = v4.position,
      tn = Math.tan((v4.fovY * Math.PI) / 360),
      asp = v4.aspect || 2.2161;
    const nrm = (a) => {
      const l = Math.hypot(a[0], a[1], a[2]) || 1;
      return a.map((q) => q / l);
    };
    const fw = nrm([v4.target[0] - E[0], v4.target[1] - E[1], v4.target[2] - E[2]]),
      rt = nrm([-fw[2], 0, fw[0]]);
    const up = [rt[1] * fw[2] - rt[2] * fw[1], rt[2] * fw[0] - rt[0] * fw[2], rt[0] * fw[1] - rt[1] * fw[0]];
    const under = (u, v, hh) => {
      const a = (u * 2 - 1) * tn * asp,
        b = (1 - v * 2) * tn,
        d = nrm([0, 1, 2].map((k) => fw[k] + rt[k] * a + up[k] * b));
      const gap = (s) => E[1] + d[1] * s - hh - G.heightAt(E[0] + d[0] * s, E[2] + d[2] * s);
      for (let s = 1; s < 40; s += 0.15)
        if (gap(s) <= 0) {
          let lo = s - 0.15,
            hi = s;
          for (let k = 0; k < 6; k++) {
            const m = (lo + hi) / 2;
            if (gap(m) > 0) lo = m;
            else hi = m;
          }
          return [E[0] + d[0] * hi, 0, E[2] + d[2] * hi];
        }
      return null;
    };
    LAWN4.forEach(([u0, v0, ru, rv, nf, nl], i) => {
      const R = rng(i, 23, seed),
        sub = [
          [0, 0],
          [R.g(0.6), R.g(0.6)],
          [R.g(0.6), R.g(0.6)],
        ],
        near = ss(0.86, 0.98, v0);
      const spot = (k = 1) => {
        const c = R.pick(sub),
          far = R() < 0.12 ? 1.7 : 1;
        const u = u0 + (c[0] * 0.8 + R.g(0.5)) * ru * k * far,
          v = v0 + (c[1] * 0.8 + R.g(0.5)) * rv * k * far;
        return under(u, v, 0.2);
      };
      for (let k = 0; k < Math.round(nl * 1.5); k++) {
        const g = spot(1.3);
        if (g)
          put(R() < 0.9 ? 'clover' : 'dandelion', g[0], g[2], R, { minK: 0.45, s: R.r(0.7, 0.95), ok: 1.2, k: 1.08 });
      }
      const want = Math.round(nf * 1.5);
      let got = 0;
      for (let k = 0; k < want * 3 && got < want; k++) {
        const g = spot();
        if (!g) continue;
        const q = R();
        if (
          put(q < 0.72 ? 'flecks' : q < 0.88 + 0.12 * near ? 'whiteclover' : 'lowyarrow', g[0], g[2], R, {
            minK: 0.45,
            s: R.r(0.8, 1.1) * mix(1.05, 0.85, near),
            ok: mix(1.7, 0.8, ss(0.82, 0.94, v0)),
          })
        )
          got++;
      }
    });
  }
  if (Y)
    YARD.forEach(([n, lx, lz, r, k, st, a], i) => {
      const [x, z] = Y.toWorld(lx * Y.side, lz),
        [x2, z2] = Y.toWorld((lx + Math.cos(a)) * Y.side, lz + Math.sin(a));
      group(
        n,
        x,
        z,
        r,
        k,
        st,
        Math.atan2(z2 - z, x2 - x),
        rng(i, 7, seed),
        lx < -6
          ? { minK: 0.45, s: 1.2, ok: 1.4, full: 1 }
          : (lx > 5.5 || lx < -3) && lib[n]?.[0].tiny
            ? { minK: 0.45, s: 1.9, ok: 3.2, k: 1.25 }
            : { minK: 0.45 },
      );
    });
  const ms = shots.find((s) => s.name === 'meadow');
  const composed = ms?.from && Math.hypot(ms.from.position[0] - 89, ms.from.position[2] - 12) < 6;
  const settle = (n, x, z) => {
    const s0 = env.swardAt?.(x, z);
    if (!ms.mid || !s0 || s0.guess || !(GRADED[n] || lib[n]?.[0].bloom) || n === 'chives') return [x, z];
    const moist = /dropwort|redclover|buttercup/.test(n);
    let best = [x, z],
      bv = -1e9;
    for (let k = 0; k < 13; k++) {
      const a = k * 2.4,
        d = k ? 0.8 + k * 0.22 : 0,
        px = x + Math.cos(a) * d,
        pz = z + Math.sin(a) * d,
        s = env.swardAt(px, pz);
      if (!s || s.cover < 0.6) continue;
      let v = -d * 0.12 - Math.max(0, tall(s, px, pz) - 0.4) * 2 + (moist ? (0.6 - s.dry) * 2 : 0);
      const ex = ms.mid.position[0] - px,
        ez = ms.mid.position[2] - pz,
        el = Math.hypot(ex, ez) || 1;
      if (el < 25)
        for (const f of [0.8, 1.6, 2.5]) {
          const qx = px + (ex / el) * f,
            qz = pz + (ez / el) * f,
            q = env.swardAt(qx, qz);
          if (q && q.h > 0) v -= Math.max(0, tall(q, qx, qz) - 0.26 - f * 0.05) * 2;
        }
      for (const q of shrubsNear(px, pz)) if (Math.hypot(q.x - px, q.z - pz) < q.r + 0.8) v -= 2;
      if (v > bv) {
        bv = v;
        best = [px, pz];
      }
    }
    return best;
  };
  if (composed)
    MEADOW.forEach(([n, x, z, r, k, st, a], i) => {
      [x, z] = settle(n, x, z);
      group(n, x, z, r, k, st, a, rng(i, 11, seed), { rock: /chives|orpine|trefoil/.test(n) ? 0.6 : 0.45 });
    });
  if (Y) {
    const R0 = (i, j) => rng(i, j, seed + 3);
    const run = (ax, az, bx, bz, nx, nz, id, dens) => {
      const len = Math.hypot(bx - ax, bz - az);
      for (let i = 0; i * 0.26 < len; i++) {
        const R = R0(id, i),
          t = ((i + R()) * 0.26) / len;
        const q = noise(i * 0.17, id * 7.3, 5);
        if (q > dens) continue;
        const d = 0.35 + R() * (0.7 + 3 * (dens - q));
        const [x, z] = Y.toWorld(mix(ax, bx, t) + nx * d, mix(az, bz, t) + nz * d);
        put('carpet', x, z, R, { minK: 0.5, s: 1.15, occ: 0.5 });
      }
    };
    const w = Y.halfW,
      d = Y.halfD,
      s = Y.side;
    run(w * s, -d, w * s, d, s, 0, 1, 0.6);
    run(-w, -d, w, -d, 0, -1, 2, 0.55);
    run(-w * s, -d, -w * s, d, -s, 0, 3, 0.45);
  }
  shrubs.forEach((s, i) => {
    if (nearAt(s.x, s.z) < 0.5) return;
    const R = rng(Math.round(s.x * 10), Math.round(s.z * 10), seed + 5),
      f = focus(s.x, s.z);
    const broad = /broad|rose|bramble/.test(s.sp) || (!s.sp && (s.hero || R() < 0.12));
    const n = (broad ? 2 : R() < (s.hero ? 0.35 : 0.04) ? 1 : 0) * (s.hero ? 1.5 : 0.8) * (0.4 + f);
    for (let k = 0; k < Math.round(n + R() * 0.8); k++) {
      const a = R() * 6.2832,
        d = s.r + R.r(0.1, 0.7);
      put('raspberry', s.x + Math.cos(a) * d, s.z + Math.sin(a) * d, R, { s: R.r(0.8, 1.1) });
    }
    if (f > 0.4 && (s.hero || R() < 0.4))
      for (let k = 0; k < 3; k++) {
        const a = R() * 6.2832,
          d = s.r + R.r(0, 0.8);
        put(k ? 'forb' : 'litter', s.x + Math.cos(a) * d, s.z + Math.sin(a) * d, R);
      }
  });
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (const e of eyes) {
    x0 = Math.min(x0, e.x - 60);
    x1 = Math.max(x1, e.x + 110);
    z0 = Math.min(z0, e.z - 100);
    z1 = Math.max(z1, e.z + 60);
  }
  if (!eyes.length) return out;
  const dens = P('amount', 1),
    S = 3,
    v2e = L.views?.v2?.position;
  const lawnW = LAWN.reduce((a, b) => a + b[1], 0);
  for (let j = Math.floor(z0 / S); j < z1 / S; j++)
    for (let i = Math.floor(x0 / S); i < x1 / S; i++) {
      const R = rng(i, j, seed),
        x = (i + R()) * S,
        z = (j + R()) * S;
      if (nearAt(x, z) < 0.5) continue;
      const f = focus(x, z),
        q = R(),
        q2 = R();
      const c = { ...G.coverAt(x, z, C) };
      if (c.built > 0.5 || c.forest > 0.6) continue;
      const rk = rockNear(x, z, 1.5);
      if (
        rk > 0.5 &&
        c.grass > 0.05 &&
        q2 < 0.3 * f * dens + 0.03 &&
        !(L.views?.v4 && Math.hypot(x - L.views.v4.position[0], z - L.views.v4.position[2]) < 14)
      )
        group('stonecrop', x, z, 1.4, 1 + Math.floor(R() * 3), 1.6, R() * 3.14, R);
      if (c.grass < 0.4) continue;
      const sw = sward(x, z, c);
      const inYard =
        Y &&
        Math.hypot(x - Y.x, z - Y.z) < 20 &&
        (sw.real ? sw.lawn || (sw.dry < 0.35 && capAt(x, z) < 50) : sw.dry < 0.35);
      const busy = ss(0.38, 0.68, fbm(x / 11, z / 11, seed + 21));
      const ang = 0.9 + noise(x / 30, z / 30, 3) * 1.5;
      if (inYard) {
        const [lx, lz] = Y.toLocal(x, z);
        const seen = lx * Y.side > -3 && lx * Y.side < 6 && lz > 9 && lz < 18;
        if (seen || q > 0.55 * f * dens) continue;
        let w = R() * lawnW,
          n = LAWN[0][0];
        for (const [nm, ww] of LAWN) {
          if ((w -= ww) < 0) {
            n = nm;
            break;
          }
        }
        group(n, x, z, R.r(0.6, 1.2), 2 + Math.floor(R() * 4), 1.5, ang, R);
        continue;
      }
      const hand = composed && x > 93 && x < 106 && z > 6 && z < 25;
      if (q < (0.04 + 0.3 * busy) * f * dens * (hand ? 0 : 1)) {
        let best = null,
          bv = -1,
          second = null;
        const quiet = v2e ? Math.max(1 - ss(22, 40, Math.hypot(x - v2e[0], z - v2e[2])), 0.4) : 0;
        const hollow =
          G.heightAt(x, z) -
          (G.heightAt(x + 4, z) + G.heightAt(x - 4, z) + G.heightAt(x, z + 4) + G.heightAt(x, z - 4)) / 4;
        DRIFT.forEach(([n, d0, d1, ra, w], k) => {
          let fit =
            ss(d0 - 0.15, d0 + 0.1, sw.dry) *
            (1 - ss(d1 - 0.05, d1 + 0.15, sw.dry)) *
            w *
            Math.max(0.1, 1 + ra * (rk - 0.3) * 2);
          if (n === 'dropwort') fit *= 1 + clamp(-hollow * 3, -0.6, 1.5);
          if (quiet > 0 && lib[n]?.[0].bloom) fit *= 1 - 0.85 * quiet;
          const v = fit * (0.1 + 2.5 * fbm(x / 9, z / 9, seed + 40 + k * 3) ** 2) * R.r(0.8, 1.2);
          if (v > bv) {
            second = best;
            best = n;
            bv = v;
          } else if (!second) second = n;
        });
        if (best && bv > 0.15) {
          const far = 1 - f;
          group(best, x, z, R.r(0.7, 1.6), 2 + Math.floor(R() * 3 + busy * 3), R.r(1.8, 2.8), ang + R.g(0.4), R, {
            s: 1 + far * 0.15,
            rock: 0.5,
          });
          if (second && R() < 0.2) group(second, x + R.g(1), z + R.g(1), 1, 2 + Math.floor(R() * 3), 1.5, ang, R);
        }
      }
      const nf = Math.floor((0.4 + 2.5 * busy) * f * dens + R());
      for (let k = 0; k < nf; k++) put('forb', x + R.g(1.5), z + R.g(1.5), R);
      if (R() < 0.06 * (0.3 + f) * dens * ss(0.3, 0.7, sw.dry)) put('deadstalk', x + R.g(1), z + R.g(1), R);
      if (f > 0.5 && R() < 0.25 * dens) put('litter', x + R.g(1), z + R.g(1), R);
      if (rk > 0.5 && R() < 0.12 * f) put('orpine', x, z, R, { rock: 0.6 });
    }
  out.info = { kinds: Object.keys(count).length };
  if (P('info', 0)) {
    out.info.count = count;
    if (P('info', 0) > 1)
      out.info.list = out.map((p) => [
        p.m.name,
        +p.x.toFixed(1),
        +p.z.toFixed(1),
        +(p.m.top * p.sy + p.lift).toFixed(2),
      ]);
  }
  return out;
}
