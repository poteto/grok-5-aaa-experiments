import { expand, add, scale, madd, cross, norm, len, makeRng, clamp, mix, ss, DEG, curve } from './form.js';
import { Plant, OPEN, sleeve, cascade } from './grow.js';
import { catmull, track } from './phys.js';
import { imbue } from './spray.js';
import { RECIPES, idOf, regrow } from './pieces.js';

const SIZES = {
  'column-twiner': [3.8, 0.4, 1.5, 6, 12000],
  'basket-trail': [1.45, 0.4, 0.8, 2.4, 12000],
  'wall-trail': [2.3, 1.1, 1.3, 3.6, 12000],
  'gallery-drape': [2.1, 1.4, 1.1, 3.4, 12000],
  'loose-festoon': [1.75, 1.9, 1.3, 2.8, 12000],
};

export const SPECIES = [
  { id: 'climber', kind: 'climber', height: 4, radius: 0.4, tris: 10000, variants: 4, heights: [1.5, 8] },
  { id: 'hanging', kind: 'hanging', height: 1.6, radius: 0.6, tris: 10000, variants: 4, heights: [0.5, 4] },
  ...Object.entries(SIZES).map(([id, [height, radius, lo, hi, tris]]) => ({
    id,
    kind: RECIPES[id].kind,
    hero: true,
    variants: 1,
    height,
    radius,
    tris,
    heights: [lo, hi],
    ...(RECIPES[id].span ? { span: RECIPES[id].span } : {}),
  })),
];

const CLIMBS = [
  {
    turn: [
      [0, -120],
      [0.2, -80],
      [0.4, -10],
      [0.55, 70],
      [0.75, 200],
      [0.9, 320],
      [1, 400],
    ],
    mass: [
      [0, 0.05],
      [0.2, 0.3],
      [0.35, 0.9],
      [0.5, 0.45],
      [0.65, 1],
      [1, 1],
    ],
    grow: [
      [0, 0.6],
      [0.45, 0.95],
      [0.8, 1.2],
      [1, 1],
    ],
    clusters: [
      [0.3, 'foot', 0.9, 0, 1],
      [0.42, 'solo', 1.05, 10, 1],
      [0.58, 'fan', 1.05, 0, -1],
      [0.72, 'reach', 1.1, 20, 1],
      [0.88, 'crown', 1.15, 0, 1],
    ],
    falls: [
      [0.95, 0.3, 'hook'],
      [0.8, 0.18, 'tuft'],
    ],
    roots: 3,
  },
  {
    turn: [
      [0, 60],
      [0.25, 30],
      [0.5, -20],
      [0.75, 10],
      [1, 60],
    ],
    mass: [
      [0, 0.3],
      [0.3, 0.8],
      [0.6, 1],
      [0.85, 0.9],
      [1, 0.6],
    ],
    grow: [
      [0, 0.7],
      [0.6, 1.1],
      [1, 0.8],
    ],
    clusters: [
      [0.25, 'shingle', 0.9, 0, 1],
      [0.5, 'shingle', 1.05, 0, -1],
      [0.7, 'solo', 1.15, -15, 1],
      [0.9, 'fan', 1, 0, 1],
    ],
    falls: [],
    roots: 2,
  },
  {
    turn: [
      [0, 150],
      [0.3, 60],
      [0.5, -40],
      [0.7, -150],
      [1, -330],
    ],
    mass: [
      [0, 0],
      [0.35, 0.15],
      [0.55, 0.6],
      [0.7, 1],
      [1, 1],
    ],
    grow: [
      [0, 0.6],
      [0.6, 1],
      [0.85, 1.25],
      [1, 1.05],
    ],
    clusters: [
      [0.55, 'solo', 1, 0, 1],
      [0.7, 'fan', 1.1, 0, 1],
      [0.82, 'reach', 1.15, 0, -1],
      [0.93, 'crown', 1.2, 0, 1],
    ],
    falls: [
      [0.97, 0.4, 'long'],
      [0.9, 0.25, 'full'],
      [0.75, 0.2, 'cross'],
    ],
    roots: 5,
  },
  {
    turn: [
      [0, -30],
      [0.2, 60],
      [0.45, 180],
      [0.65, 300],
      [0.85, 390],
      [1, 450],
    ],
    mass: [
      [0, 0.5],
      [0.2, 0.9],
      [0.4, 0.3],
      [0.6, 0.8],
      [0.8, 0.5],
      [1, 0.9],
    ],
    grow: [
      [0, 0.8],
      [0.5, 1],
      [1, 1.05],
    ],
    clusters: [
      [0.15, 'fan', 0.95, 0, 1],
      [0.6, 'crown', 1.05, 0, -1],
      [0.78, 'solo', 1, 0, 1],
      [0.95, 'reach', 1, 0, 1],
    ],
    falls: [[0.62, 0.22, 'whip']],
    roots: 2,
  },
];
function postEnv(R, lod) {
  const rad = (p) => Math.hypot(p[0], p[2]);
  const nrm = (p) => {
    const l = rad(p) || 1;
    return [p[0] / l, 0, p[2] / l];
  };
  return {
    ...OPEN,
    lod: () => lod,
    near: (p, r) => {
      const d = rad(p) - R;
      if (d > r) return null;
      const n = nrm(p);
      return { d, n, p: [n[0] * R, p[1], n[2] * R] };
    },
    push: (p, r) => {
      const d = rad(p);
      if (d >= R + r) return p;
      const n = nrm(p);
      return [n[0] * (R + r), p[1], n[2] * (R + r)];
    },
    hits: (a, b) => {
      for (let i = 1; i <= 4; i++) {
        const t = i / 4;
        if (Math.hypot(a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t) < R) return true;
      }
      return false;
    },
    free: (p) => p[1] + 0.05,
  };
}

function shade(O, mean = 0.88) {
  const cs = 0.2,
    G = new Map(),
    key = (x, y, z) => ((x + 256) * 512 + (y + 256)) * 512 + (z + 256);
  const C = O.leaves.map((L) => madd(L.p, L.d, L.s * 0.45).map((v) => Math.floor(v / cs)));
  O.leaves.forEach((L, i) => {
    const k = key(...C[i]);
    G.set(k, (G.get(k) || 0) + L.s * L.s);
  });
  const D = [
    [0, 1, 0],
    [1, 1, 0],
    [-1, 1, 0],
    [0, 1, 1],
    [0, 1, -1],
    [1, 0, 0],
    [-1, 0, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  const V = C.map((g) => {
    let o = G.get(key(...g)) * 0.5;
    for (const d of D)
      for (let s = 1; s <= 2; s++)
        o += ((G.get(key(g[0] + d[0] * s, g[1] + d[1] * s, g[2] + d[2] * s)) || 0) * (d[1] ? 1 : 0.5)) / s;
    return Math.exp(-o * 5);
  });
  const m = V.reduce((a, b) => a + b, 0) / (V.length || 1);
  O.leaves.forEach((L, i) => {
    const e = clamp((V[i] - m) * 2.5, -1, 1);
    L.ao = clamp(mean + e * 0.1, 0.7, 1);
    L.tr *= 1 + e * 0.12;
    L.col = scale(L.col, 1 + e * 0.08);
  });
}

function climber({ seed, lod, height: H, post = 0.15, species = 'cling', variant, size }) {
  const r = makeRng(seed * 101 + 7),
    vi = variant ?? (Math.abs(Math.round(seed)) - 1 + 4000) % 4,
    C = CLIMBS[vi % 4],
    vary = seed > 4 || variant != null ? 1 : 0;
  const L = [1, 2, 3][clamp(lod, 0, 2)],
    env = postEnv(post, L);
  let cnt = 0;
  if (lod === 1) env.lod = () => (cnt++ % 3 ? 2 : 1);
  const pl = new Plant(species, { seed, env, face: [0, 0, 1], ages: 0.7 }),
    big = species === 'pothos' || species === 'cling' || species === 'philo';
  const s = (size ?? (species === 'cling' ? 0.12 : pl.H.size * (big ? 0.9 : 1.0))) * clamp(0.85 + H * 0.04, 0.9, 1.1),
    r0 = 0.013 * clamp(H / 4, 0.7, 1.4);
  const off = vary ? (r() - 0.5) * 60 : 0,
    mir = vary && r() < 0.5 ? -1 : 1,
    k = [0.9, 1.0, 1.4][clamp(lod, 0, 2)];
  const at = (t, a) => {
    const d = [Math.sin(a), 0, Math.cos(a)],
      R = post + r0 * mix(1, 0.6, t) + 0.005 + 0.1 * (1 - ss(0, 0.06, t));
    return { p: [d[0] * R, t * H, d[2] * R], n: d };
  };
  const wind = big ? 0.45 : 1;
  const paths = sleeve(pl, at, H, {
    stems: lod > 1 ? 3 : 4,
    s: s * (lod > 1 ? 1.15 : 1),
    r: r0,
    gap: pl.H.gap * 0.9 * k,
    face: [0, 0, 1],
    faceK: 0.25,
    turn: (t) => (curve(C.turn, t) * wind * mir + off) * DEG,
    width: (t) => mix(20, 75, t) * DEG,
    mass: (t) => Math.min(1, curve(C.mass, t) * 1.15 + 0.1 * t),
    grow: (t) => mix(0.75, 1.2, ss(0, 3, t * H)) * mix(1, curve(C.grow, t), 0.4),
  });
  const path = paths.main,
    tr = track(path.pts),
    nrm = path.nrm,
    dens = (t) => curve(C.mass, t);
  for (const [t, name, sz, turn, m] of C.clusters) {
    const q = tr.at(t * tr.L);
    pl.cluster(q.p, nrm[q.i], name, {
      s: s * sz,
      track: tr,
      at: t * tr.L,
      turn,
      mirror: m * mir,
      age: mix(0.55, 0.3, t),
    });
  }
  if (!big) pl.shoots(path, { n: Math.round((H * 3) / k), len: 0.4, s, dens, face: [0, 0, 1] });
  else if (lod < 2) pl.roots(path, { n: C.roots, len: H * 0.35, t0: 0.5, t1: 0.9, ground: 0 });
  for (const [t, l, kind] of C.falls) {
    const q = tr.at(t * tr.L),
      d = nrm[q.i];
    const l0 = pl.O.leaves.length;
    pl.strand(q.p, norm(add(d, [0, 0.3, 0])), Math.min(H * l, q.p[1] - 0.2), {
      kind,
      s: s * 0.9,
      r: 0.004,
      face: d,
      gap: pl.H.gap * 1.1 * k,
      sway: 0.5,
      loose: 0.4,
    });
    imbue(pl, pl.O.leaves.slice(l0), kind === 'tuft' || kind === 'whip' ? 'y' : 'm');
  }
  return pl;
}

const LOBES = [
  [
    [0.3, 0.2, 1],
    [0.78, 0.12, 0.6],
  ],
  [
    [0.5, 0.22, 1],
    [0.15, 0.1, 0.45],
  ],
  [
    [0.2, 0.13, 0.75],
    [0.68, 0.18, 1],
  ],
  [
    [0.15, 0.25, 1],
    [0.55, 0.2, 0.55],
    [0.88, 0.1, 0.35],
  ],
];

function hanging({ seed, lod, height: H, width, species = 'philo', variant, size }) {
  const r = makeRng(seed * 211 + 3),
    vi = (variant ?? (Math.abs(Math.round(seed)) - 1 + 4000) % 4) % 4,
    vary = seed > 4;
  const L = [1, 2, 3][clamp(lod, 0, 2)],
    env = { ...OPEN, lod: () => L };
  let cnt = 0;
  if (lod === 1) env.lod = () => (cnt++ % 4 ? 2 : 1);
  const pl = new Plant(species, { seed, env, face: [0, 0, 1], ages: 0.7 });
  const s =
      (size ?? (species === 'pothos' ? 0.13 : pl.H.size * 1.1)) *
      clamp(0.8 + H * 0.12, 0.85, 1.2) *
      (lod > 1 ? 1.2 : 1),
    k = [0.9, 1.0, 1.4][clamp(lod, 0, 2)];
  const mir = vary && r() < 0.5,
    face = [0, 0, 1];
  const W = (width ?? clamp(H * 0.8, 0.5, 2.4)) / 2;
  const lobes = LOBES[vi].map(([c, w, l]) => [mir ? 1 - c : c, w, l * H * (vary ? 0.9 + 0.1 * r() : 1)]);
  const prof = (u) => Math.max(0, ...lobes.map(([c, w, l]) => (l / H) * Math.exp(-(((u - c) / (w * 1.6)) ** 2))));
  const run = catmull(
      [
        [-W, 0.01, 0],
        [-W * 0.5, -0.03, 0.03],
        [0, 0, 0.02],
        [W * 0.5, -0.03, 0.03],
        [W, 0.01, 0],
      ],
      0.05,
    ),
    tr = track(run);
  pl.stem(run, 0.007, 0.005, { woody: 0.6 });
  for (let i = 0; i < 2; i++)
    pl.dress(
      { pts: run },
      { free: 1, s, gap: pl.H.gap * k, face, dens: (t) => 0.15 + prof(t), sizeAt: (t) => 0.7 + 0.4 * prof(t) },
    );
  pl.shoots({ pts: run }, { n: Math.round((W * 8) / k), len: 0.3, s, face, rise: 0.1, dens: prof });
  const strand = pl.strand.bind(pl);
  let si = 0;
  pl.strand = (a, d, l, o = {}) => {
    if (o.sub) return strand(a, d, l, o);
    const l0 = pl.O.leaves.length,
      out = strand(a, d, l, o);
    imbue(pl, pl.O.leaves.slice(l0), ['m', 'y', 'o', 'm', 'm', 'y'][si++ % 6]);
    return out;
  };
  cascade(pl, (u) => ({ p: tr.at(u * tr.L).p, n: [0, 0, 1] }), 2 * W, {
    lobes,
    s,
    face,
    base: 0.12,
    pitch: s * 0.85 * k,
    gap: pl.H.gap * 1.05 * k,
    loose: 0.35,
    rise: 0.25,
  });
  return pl;
}

const PLACED = ['at', 'top', 'anchors', 'from', 'to', 'span', 'length', 'sag'];

function composed(id, { seed = 1, lod = 1, height, ...o }) {
  const R = RECIPES[id],
    S = SPECIES.find((q) => q.id === id);
  const given = PLACED.some((q) => o[q] != null);
  let length = o.length;
  if (length == null && height && !(o.top || (R.form === 'column' && o.anchors?.[1]))) {
    const h = given ? height : clamp(height, S.heights[0] * 0.8, S.heights[1] * 1.2);
    length = Math.abs(h - S.height) < 0.01 ? R.length : Math.max(0.3, R.length + h - S.height);
  }
  if (R.form === 'swag' && o.sag == null && !o.anchors && !o.from && length != null)
    o.sag = R.sag * (o.span ?? R.span) * clamp(0.6 + (0.4 * length) / R.length, 0.6, 1.4);
  return regrow(id, { ...o, seed, lod, length });
}

export function kitOrgans(id, { seed = 1, lod = 1, height, ...o } = {}) {
  let cid = idOf(id);
  if (!cid && id === 'hanging') {
    if (o.form === 'festoon') {
      cid = 'loose-festoon';
      o = { ...o, span: o.span ?? o.width ?? 3, sag: o.sag ?? Math.min(height || 0.6, 1.5), length: o.length ?? 1.0 };
    } else if (o.anchors || (o.from && o.to)) cid = 'gallery-drape';
    else if (o.at) cid = 'gallery-drape';
  }
  if (!cid && id === 'climber' && (o.at || o.top || o.anchors)) cid = 'column-twiner';
  let O;
  if (cid) O = composed(cid, { ...o, seed, lod, height });
  else {
    const S = SPECIES.find((q) => q.id === id) || SPECIES.find((q) => q.kind === id);
    if (!S) throw new Error('vine kit: unknown species ' + id);
    const H = clamp(height || S.height, S.heights[0] * 0.7, S.heights[1] * 1.3);
    O = (S.id === 'climber' ? climber : hanging)({ ...o, seed, lod, height: H }).O;
    shade(O);
  }
  const ph = (((seed * 0.618 + 0.21) % 1) + 1) % 1;
  for (const q of [...O.stems, ...O.leaves, ...O.strips]) q.ph = ph;
  for (const q of O.leaves) if (!q.sway) q.sway1 = 0.06;
  return O;
}
export function growSync(id, opts = {}) {
  const S =
    SPECIES.find((q) => q.id === id) || SPECIES.find((q) => q.id === idOf(id)) || SPECIES.find((q) => q.kind === id);
  return [
    {
      name: 'vine-' + (S ? S.id : id),
      mat: 'leaf',
      geometry: expand(kitOrgans(id, opts), { tagged: opts.tagged !== false }),
      doubleSided: true,
    },
  ];
}
export async function grow(id, opts = {}) {
  if (opts.baked) {
    const { baked, height, ...rest } = opts;
    id = baked;
    opts = rest;
  }
  if (!idOf(id) && !SPECIES.some((q) => q.id === id || q.kind === id)) {
    const { bakedPiece } = await import('./adapt.js');
    return [
      {
        name: 'vine-' + id,
        mat: 'leaf',
        geometry: expand(await bakedPiece(id, opts), { tagged: opts.tagged !== false }),
        doubleSided: true,
      },
    ];
  }
  return growSync(id, opts);
}
