export const KINDS = {
  solid: { reach: 0.05, thick: 1.2, opacity: 1.0, sun: 1.0, ao: 1.0, face: 1.0, sheen: 0.6 },
  ground: { reach: 0.06, thick: 1.2, opacity: 1.0, sun: 1.0, ao: 1.0, face: 1.1, sheen: 0.5 },
  leaf: { reach: 0.07, thick: 0.25, opacity: 0.85, sun: 0.9, ao: 0.9, face: 1.0, sheen: 1.0 },
  petal: { reach: 0.035, thick: 0.3, opacity: 0.9, sun: 0.9, ao: 1.1, face: 1.4, sheen: 0.8 },
  body: { reach: 0.015, thick: 0.8, opacity: 0.95, sun: 0.9, ao: 1.0, face: 1.0, sheen: 0.8 },
  mixed: { reach: 0.06, thick: 1.0, opacity: 0.9, sun: 1.0, ao: 1.0, face: 1.0, sheen: 0.8 },
};

const OPTS = [
  'reach',
  'thick',
  'opacity',
  'sun',
  'ao',
  'face',
  'sheen',
  'only',
  'strength',
  'pad',
  'feather',
  'name',
  'cast',
  'off',
  'until',
];
const ALIAS = {
  stone: 'solid',
  hard: 'solid',
  wood: 'solid',
  prop: 'solid',
  floor: 'ground',
  paving: 'ground',
  terrain: 'ground',
  foliage: 'leaf',
  plant: 'leaf',
  fern: 'leaf',
  flower: 'petal',
  bloom: 'petal',
  creature: 'body',
  fruit: 'body',
};
export const kindName = (k) => (KINDS[k] ? k : ALIAS[k] || null);

export function optsOf(v) {
  if (v == null || v === true) return {};
  if (v === false || v === 0 || v === 'off' || v === 'none') return { off: true };
  if (typeof v === 'string') return pick({ kind: v });
  if (typeof v === 'number') return { strength: v };
  return typeof v === 'object' ? pick(v) : {};
}

export const regionsOf = (r) => (r.j8shadeRegions ||= []);

export function boxOf(P, inst, count) {
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9],
    st = 3 * Math.max(1, Math.floor(P.length / 3 / 200000));
  for (let i = 0; i < P.length; i += st)
    for (let k = 0; k < 3; k++) {
      const v = P[i + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  if (!inst) return { min: lo, max: hi };
  return place({ min: lo, max: hi }, inst, count ?? inst.length / 16);
}
export function place(b, inst, n) {
  const a = [1e9, 1e9, 1e9],
    c1 = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n * 16; i += 16)
    for (let c = 0; c < 8; c++) {
      const x = c & 1 ? b.max[0] : b.min[0],
        y = c & 2 ? b.max[1] : b.min[1],
        z = c & 4 ? b.max[2] : b.min[2];
      for (let k = 0; k < 3; k++) {
        const v = inst[i + k * 4] * x + inst[i + k * 4 + 1] * y + inst[i + k * 4 + 2] * z + inst[i + k * 4 + 3];
        if (v < a[k]) a[k] = v;
        if (v > c1[k]) c1[k] = v;
      }
    }
  return { min: a, max: c1 };
}

export function shapeOf(s) {
  if (!s) return null;
  if (s.length === 4 && typeof s[0] === 'number')
    return { min: [s[0] - s[3], s[1] - s[3], s[2] - s[3]], max: [s[0] + s[3], s[1] + s[3], s[2] + s[3]] };
  if (s.length === 6 && typeof s[0] === 'number')
    return { min: Array.from(s).slice(0, 3), max: Array.from(s).slice(3) };
  if (s.min && s.max) return { min: [s.min[0], s.min[1], s.min[2]], max: [s.max[0], s.max[1], s.max[2]] };
  const e =
    s.half || (s.radius == null ? null : typeof s.radius === 'number' ? [s.radius, s.radius, s.radius] : s.radius);
  if (s.center && e)
    return { min: [0, 1, 2].map((k) => s.center[k] - e[k]), max: [0, 1, 2].map((k) => s.center[k] + e[k]) };
  const o = s.object || (s.instData ? s : null),
    g = s.geometry || o?.geometry || (s.position ? s : null);
  if (g?.position?.length) return boxOf(g.position, s.instances || o?.instData, o?.instCount);
  const w = o?.worldBounds || s.bounds || s.box;
  if (w && w !== s) return shapeOf(w);
  return null;
}

export function addRegion(r, where, o = {}) {
  r = r.renderer || r;
  o = optsOf(o);
  const src = typeof where === 'function' || where?.length || where?.instData ? o : { ...pick(where), ...o };
  const kind = src.kind || 'mixed';
  const R = { kind, strength: 1, ...KINDS[kind], ...pick(src) };
  R.at = typeof where === 'function' ? where : where.at || null;
  R.box = R.at ? null : shapeOf(where);
  if (!R.at && !R.box) {
    console.warn('j8 shade: region without bounds', R.name || '');
    return { remove() {} };
  }
  const L = regionsOf(r);
  L.push(R);
  r.j8shadeRev = (r.j8shadeRev || 0) + 1;
  R.remove = () => {
    const i = L.indexOf(R);
    if (i >= 0) L.splice(i, 1);
    r.j8shadeRev++;
  };
  return R;
}
function pick(s) {
  const o = {};
  const k = kindName(s.kind);
  if (k) o.kind = k;
  if (s.size != null && s.reach == null && typeof s.size === 'number') o.reach = s.size;
  for (const k of OPTS) if (s[k] != null) o[k] = s[k];
  return o;
}

export function mergeBoxes(list, max = 48, gap = 0.08, slack = 1.6) {
  const vol = (b) => (b.max[0] - b.min[0] + 0.05) * (b.max[1] - b.min[1] + 0.05) * (b.max[2] - b.min[2] + 0.05);
  const join = (a, b) => ({
    min: a.min.map((v, k) => Math.min(v, b.min[k])),
    max: a.max.map((v, k) => Math.max(v, b.max[k])),
  });
  const dist = (a, b) =>
    Math.max(
      a.min[0] - b.max[0],
      b.min[0] - a.max[0],
      a.min[1] - b.max[1],
      b.min[1] - a.max[1],
      a.min[2] - b.max[2],
      b.min[2] - a.max[2],
      0,
    );
  const L = list.map((q) => ({ ...q }));
  const fuse = (i, j) => {
    const a = L[i],
      b = L[j],
      big = vol(a.box) >= vol(b.box) ? a : b;
    L[i] = { ...big, box: join(a.box, b.box), objs: (a.objs || []).concat(b.objs || []), cast: a.cast || b.cast };
    L.splice(j, 1);
  };
  for (let again = L.length < 1500; again;) {
    again = false;
    for (let i = 0; i < L.length; i++)
      for (let j = L.length - 1; j > i; j--) {
        if (L[i].key !== L[j].key || dist(L[i].box, L[j].box) > gap) continue;
        if (slack < Infinity && vol(join(L[i].box, L[j].box)) > slack * (vol(L[i].box) + vol(L[j].box)) + 0.002)
          continue;
        fuse(i, j);
        again = true;
      }
  }
  while (L.length > Math.max(max, 200)) {
    const C = 1 + L.length / 200,
      bins = new Map();
    for (const q of L.splice(0)) {
      const k = q.kind + [0, 1, 2].map((a) => Math.floor((q.box.min[a] + q.box.max[a]) / 2 / C)).join();
      const b = bins.get(k);
      if (b) {
        b.box = join(b.box, q.box);
        b.objs = b.objs.concat(q.objs);
      } else bins.set(k, { ...q });
    }
    if (bins.size > 200) {
      L.push(...[...bins.values()].sort((a, b) => vol(b.box) - vol(a.box)).slice(0, 200));
    } else L.push(...bins.values());
  }
  while (L.length > max) {
    let bi = 0,
      bj = 1,
      bc = Infinity;
    for (let i = 0; i < L.length; i++)
      for (let j = i + 1; j < L.length; j++) {
        const same = L[i].kind === L[j].kind,
          c = (vol(join(L[i].box, L[j].box)) - vol(L[i].box) - vol(L[j].box)) * (same ? 1 : 3) + (same ? 0 : 0.01);
        if (c < bc) {
          bc = c;
          bi = i;
          bj = j;
        }
      }
    fuse(bi, bj);
  }
  return L;
}
