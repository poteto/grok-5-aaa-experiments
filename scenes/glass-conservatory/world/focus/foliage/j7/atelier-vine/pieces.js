import {
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  rotateAxis,
  makeRng,
  clamp,
  mix,
  ss,
  UP,
  DEG,
  dist,
  curve,
  template,
} from './form.js';
import { Plant, OPEN, sleeve } from './grow.js';
import { catmull, track, shoot, bendLength, catenary, braid, settle, plen } from './phys.js';
import { line, sprigs, drape, imbue } from './spray.js';

const horiz = (v, alt = [0, 0, 1]) => {
  const h = [v[0], 0, v[2]],
    l = len(h);
  return l < 1e-3 ? alt : scale(h, 1 / l);
};
const fn = (k, d = 1) => (k == null ? () => d : (t) => curve(k, t));
const SEG = [
  [0, 'o'],
  [0.2, 'm'],
  [0.45, 'y'],
  [0.62, 'm'],
  [0.82, 'y'],
];

export const RECIPES = {
  'basket-trail': {
    form: 'basket',
    kind: 'hanging',
    species: 'philo',
    seed: 11,
    size: 0.12,
    length: 1.35,
    radius: 0.24,
    rise: 0.09,
    arc: [-170, 170],
    ages: 0.5,
    strands: [
      [0.1, 0.6, 'tuft'],
      [0.18, 1.2, 'trail', 'y'],
      [0.25, 1.0, 'full'],
      [0.32, 1.35, 'long'],
      [0.38, 0.95, 'cross'],
      [0.5, 0.55, 'tuft'],
      [0.58, 1.25, 'long', 'm'],
      [0.65, 0.85, 'hook'],
      [0.72, 1.1, 'long'],
      [0.9, 0.5, 'tuft'],
      [1.0, 1.0, 'trail', 'm'],
    ],
  },
  'wall-trail': {
    form: 'drape',
    kind: 'hanging',
    species: 'philo',
    seed: 13,
    size: 0.13,
    span: 2.0,
    length: 2.0,
    wall: true,
    rev: true,
    r: 0.01,
    braid: 2,
    ages: 0.5,
    dens: [
      [0, 1],
      [0.4, 0.9],
      [0.7, 0.3],
      [1, 0.5],
    ],
    masses: [
      [0.12, 0.42, 0.34, 0.26],
      [0.48, 0.34, 0.26, 0.24],
    ],
    strands: [
      [0.06, 1.5, 'full'],
      [0.15, 2.0, 'long'],
      [0.25, 1.4, 'cross'],
      [0.45, 1.6, 'hook'],
      [0.55, 1.1, 'full'],
      [0.85, 0.9, 'tuft'],
    ],
  },
  'column-twiner': {
    form: 'column',
    kind: 'climber',
    species: 'cissus',
    seed: 7,
    size: 0.15,
    length: 3.8,
    post: 0.1,
    r: 0.016,
    stems: 3,
    gap: 0.36,
    ages: 0.6,
    tr: 1.05,
    foot: 0.08,
    turn: [
      [0, -170],
      [0.2, -80],
      [0.35, -10],
      [0.5, 80],
      [0.62, 190],
      [0.75, 320],
      [0.88, 400],
      [1, 470],
    ],
    width: [
      [0, 15],
      [0.3, 45],
      [0.6, 40],
      [1, 65],
    ],
    dens: [
      [0, 0.3],
      [0.15, 0.8],
      [0.3, 1],
      [0.45, 0.35],
      [0.55, 0.3],
      [0.68, 1],
      [0.85, 1],
      [1, 0.9],
    ],
    grow: [
      [0, 0.9],
      [0.4, 1.05],
      [0.8, 1.15],
      [1, 1],
    ],
    shoots: { n: 14, t0: 0.15, len: 0.38 },
    strands: [
      [0.36, 0.8, 'trail'],
      [0.4, 0.55, 'tuft'],
      [0.8, 1.3, 'long'],
      [0.84, 0.9, 'cross'],
      [0.95, 1.0, 'hook'],
    ],
  },
  'gallery-drape': {
    form: 'drape',
    kind: 'hanging',
    species: 'cissus',
    seed: 7,
    size: 0.16,
    span: 2.7,
    length: 2.0,
    rev: true,
    r: 0.012,
    gap: 0.36,
    loose: 0.2,
    ages: 0.6,
    dens: [
      [0, 1],
      [0.3, 0.9],
      [0.45, 0.25],
      [0.6, 0.3],
      [0.75, 0.9],
      [1, 0.4],
    ],
    shoots: {
      n: 12,
      len: 0.4,
      dens: [
        [0, 1],
        [0.35, 1],
        [0.5, 0],
        [0.7, 0.8],
        [1, 0.3],
      ],
    },
    strands: [
      [0.07, 2.0, 'long'],
      [0.11, 1.5, 'full'],
      [0.15, 1.1, 'cross'],
      [0.19, 0.75, 'tuft'],
      [0.5, 1.4, 'trail'],
      [0.54, 1.0, 'full'],
      [0.58, 0.7, 'tuft'],
      [0.82, 1.1, 'hook'],
      [0.86, 0.7, 'tuft'],
    ],
  },
  'loose-festoon': {
    form: 'swag',
    kind: 'hanging',
    species: 'cissus',
    seed: 41,
    size: 0.16,
    span: 3.6,
    length: 1.2,
    sag: 0.2,
    skew: 0.8,
    r: 0.011,
    braid: 2,
    ages: 0.7,
    tr: 1.1,
    dens: [
      [0, 1],
      [0.22, 1],
      [0.34, 0.7],
      [0.44, 0.3],
      [0.5, 0.05],
      [0.64, 0.05],
      [0.72, 0.35],
      [0.84, 0.9],
      [1, 1],
    ],
    sprigs: 6,
    groups: [
      [0.14, 0.6, 1.2, 4],
      [0.32, 0.35, 0.6, 2],
      [0.88, 0.45, 0.85, 3],
    ],
  },
};
export const ALIAS = {
  basket: 'basket-trail',
  column: 'column-twiner',
  drape: 'gallery-drape',
  rail: 'gallery-drape',
  wall: 'wall-trail',
  swag: 'loose-festoon',
  festoon: 'loose-festoon',
};
export const recipeOf = (id) => RECIPES[id] || RECIPES[ALIAS[id]] || null;
export const idOf = (id) => (RECIPES[id] ? id : ALIAS[id] || null);

function postEnv(c, R) {
  const rad = (p) => Math.hypot(p[0] - c[0], p[2] - c[2]);
  const nrm = (p) => {
    const l = rad(p) || 1;
    return [(p[0] - c[0]) / l, 0, (p[2] - c[2]) / l];
  };
  return {
    near: (p, r) => {
      const d = rad(p) - R;
      if (d > r) return null;
      const n = nrm(p);
      return { d, n, p: [c[0] + n[0] * R, p[1], c[2] + n[2] * R] };
    },
    push: (p, r) => {
      const d = rad(p);
      if (d >= R + r) return p;
      const n = nrm(p);
      return [c[0] + n[0] * (R + r), p[1], c[2] + n[2] * (R + r)];
    },
    hits: (a, b) => {
      for (let i = 1; i <= 4; i++) {
        const t = i / 4;
        if (Math.hypot(a[0] + (b[0] - a[0]) * t - c[0], a[2] + (b[2] - a[2]) * t - c[2]) < R * 0.95) return true;
      }
      return false;
    },
  };
}
function wallEnv(o, n) {
  const D = (p) => (p[0] - o[0]) * n[0] + (p[2] - o[2]) * n[2];
  return {
    near: (p, r) => {
      const d = D(p);
      return d > r ? null : { d, n, p: madd(p, n, -d) };
    },
    push: (p, r) => {
      const d = D(p);
      return d >= r ? p : madd(p, n, r - d);
    },
    hits: (a, b) => D(b) < -0.005,
  };
}
function bowlEnv(c, R) {
  const depth = R * 0.9,
    inside = (p) => {
      const y = c[1] + 0.05 - p[1];
      if (y < 0 || y > depth) return false;
      return Math.hypot(p[0] - c[0], p[2] - c[2]) < R * Math.sqrt(1 - (y / depth) ** 2);
    };
  return {
    push: (p, r) => {
      const y = c[1] + 0.05 - p[1];
      if (y < -r || y > depth + r) return p;
      const dx = p[0] - c[0],
        dz = p[2] - c[2],
        l = Math.hypot(dx, dz) || 1e-3;
      const w = R * Math.sqrt(Math.max(0, 1 - (Math.max(0, y) / (depth + r)) ** 2)) + r;
      return l >= w ? p : [c[0] + (dx / l) * w, p[1], c[2] + (dz / l) * w];
    },
    hits: (a, b) => inside(b) || inside(mix3(a, b, 0.5)),
  };
}

export function occlude(O, mean = 0.9, depth = 1) {
  const cs = 0.15,
    G = new Map(),
    key = (x, y, z) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);
  const C = O.leaves.map((L) => madd(L.p, L.d, L.s * 0.45).map((x) => Math.floor(x / cs)));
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
    return Math.exp(-o * 6);
  });
  if (!V.length) return O;
  const m = V.reduce((a, b) => a + b, 0) / V.length,
    sd = Math.sqrt(V.reduce((a, b) => a + (b - m) ** 2, 0) / V.length) || 1;
  O.leaves.forEach((L, i) => {
    const e = clamp(((V[i] - m) / sd) * 0.6, -1, 1) * depth;
    L.ao = clamp(mean + ((L.ao ?? 0.9) - 0.9) + e * 0.1, 0.65, 1);
    L.tr = clamp(L.tr * (1 + e * 0.3), 0.3, Math.max(1.15, L.tr));
    L.col = scale(L.col, 1 + e * 0.12);
  });
  return O;
}

export function rope(a, b, sag, skew) {
  const d = dist(a, b);
  let C = catenary(a, b, clamp((8 / 3) * (sag / Math.max(d, 0.05)) ** 2, 0.005, 1), Math.max(12, Math.round(d / 0.05)));
  if (skew && skew !== 1)
    C = C.map((p, i) => {
      const t = i / (C.length - 1),
        ch = mix3(a, b, t),
        s = Math.sin(Math.PI * t),
        w = s > 1e-3 ? Math.sin(Math.PI * Math.pow(t, skew)) / s : 1;
      return [p[0], ch[1] + (p[1] - ch[1]) * Math.min(2.5, w), p[2]];
    });
  return C;
}

function tiles(span, own, r) {
  const n = Math.max(1, Math.round(span / own));
  if (n === 1) return [{ a: 0, b: 1, flip: false, k: 1 }];
  const w = Array.from({ length: n }, () => 0.75 + 0.5 * r()),
    sum = w.reduce((x, y) => x + y);
  let a = 0;
  return w.map((q, i) => {
    const t = { a, b: a + q / sum, flip: i % 2 === 1, k: i ? 0.7 + 0.3 * r() : 1 };
    a = t.b;
    return t;
  });
}

const BUDGET = [30000, 12000, 5000];
const stemTris = (S) => (S.pts.length - 1) * (S.seg || 4) * 2;
const leafTris = (L, l) => template(L.shape, L.pose, l, 0).I.length / 3 + (L.from ? (l <= 1 ? 18 : 2) : 0);

export function detail(O, lod, budget = BUDGET[lod]) {
  const keep = [1, 1, 0.72][lod];
  if (keep < 1) {
    let acc = 0;
    O.leaves = O.leaves.filter((L) => {
      acc += keep;
      if (acc < 1) return false;
      acc -= 1;
      L.s *= 1.15;
      return true;
    });
  }
  if (lod > 0)
    for (const S of O.stems) {
      const n = S.pts.length,
        k = lod > 1 ? 3 : 2,
        r0 = Array.isArray(S.r) ? S.r[0] : S.r;
      if (r0 < 0.006 || lod > 1) S.seg = Math.min(S.seg || 4, 3);
      else S.seg = Math.min(S.seg || 4, 5);
      if (n > 6) {
        const ix = [];
        for (let i = 0; i < n - 1; i += k) ix.push(i);
        ix.push(n - 1);
        for (const f of ['r', 'sway', 'ao'])
          if (Array.isArray(S[f]) && S[f].length === n) S[f] = ix.map((i) => S[f][i]);
        S.pts = ix.map((i) => S.pts[i]);
      }
    }
  let left = budget;
  for (const S of O.stems) left -= stemTris(S);
  const [fine, coarse] = [
      [1, 2],
      [1, 2],
      [2, 3],
    ][lod],
    L = O.leaves;
  if (!L.length) return O;
  let lo = 0,
    hi = 0;
  for (const q of L) {
    lo += leafTris(q, coarse);
    hi += leafTris(q, fine);
  }
  if (lo > left && lod === 1) {
    const share = clamp((lo - left) / Math.max(1, lo - L.reduce((s, q) => s + leafTris(q, 3), 0)));
    let acc = 0;
    for (const q of L) {
      acc += share;
      q.lod = acc >= 1 ? 3 : 2;
      if (acc >= 1) acc -= 1;
    }
    return O;
  }
  const share = clamp((left - lo) / Math.max(1, hi - lo));
  let acc = 0.5;
  for (const q of L) {
    acc += share;
    q.lod = acc >= 1 ? fine : coarse;
    if (acc >= 1) acc -= 1;
  }
  return O;
}

export function regrow(id, o = {}) {
  const R0 = typeof id === 'object' ? id : recipeOf(id);
  if (!R0) throw new Error('vine: unknown piece ' + id);
  const R = { ...R0, ...(o.recipe || {}) },
    lod = clamp(Math.round(o.lod ?? 1), 0, 2),
    seed = o.seed == null || o.seed === 1 ? R.seed : R.seed + o.seed * 17;
  const full = o.full ?? 1,
    gapK = 1.05 / Math.sqrt(Math.max(0.3, full)),
    countK = full;
  const side = makeRng(seed * 31 + 5),
    mir = (o.mirror ? -1 : 1) * (R.rev ? -1 : 1);
  const at = o.at || [0, 0, 0];
  let A = o.anchors || (o.from && o.to ? [o.from, o.to] : null);
  const mid = A ? A.reduce((s, p) => add(s, p), [0, 0, 0]).map((v) => v / A.length) : at;
  let face = o.face ? horiz(o.face) : o.eye ? horiz(sub(o.eye, mid)) : null;
  if (!face && A && A.length > 1) {
    const d = horiz(sub(A[A.length - 1], A[0]), null);
    face = d ? cross(d, UP) : [0, 0, 1];
  }
  face ||= [0, 0, 1];
  const right = cross(UP, face),
    faceAt = (p) => (o.eye && !o.face ? horiz(sub(o.eye, p), face) : face);
  const L = Math.max(0.2, o.length ?? o.height ?? R.length),
    kL = L / R.length;
  const env = { ...OPEN, lod: () => 1 };
  if (o.floor != null) env.free = (p) => p[1] - o.floor;
  if (o.clear) {
    const f0 = env.free,
      C =
        typeof o.clear === 'function'
          ? o.clear
          : (p) => {
              let d = 9;
              for (const c of o.clear) d = Math.min(d, Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) - c[3]);
              return d;
            };
    env.free = (p) => Math.min(f0(p), C(p));
  }
  const mk = (more) => {
    const e = { ...env, ...(more || {}), ...(o.env || {}) };
    e.lod = () => 1;
    const size = o.size ?? R.size * clamp(Math.pow(kL, 0.25), 0.8, 1.15);
    return new Plant(o.species || R.species, {
      seed,
      env: e,
      face,
      eye: o.eye,
      size,
      ages: R.ages,
      tr: o.tr ?? R.tr,
      tone: o.tone ?? R.tone,
    });
  };
  const strand = (pl, a, d, l, kind, age, more = {}) => {
    if (l < 0.15) return [];
    const l0 = pl.O.leaves.length;
    const out = pl.strand(a, d, l, { kind, face: faceAt(a), gap: (R.gap ?? pl.H.gap) * gapK, loose: R.loose, ...more });
    if (age || R.ages) {
      const k = pl.r;
      pl.r = side;
      imbue(pl, pl.O.leaves.slice(l0), age || side.pick(['m', 'y', 'm', 'o']));
      pl.r = k;
    }
    return out;
  };
  let pl,
    extent = 1;
  if (R.form === 'basket') {
    const c = A ? A[0] : at,
      rad = o.radius ?? R.radius,
      rim = [c[0], c[1] + (R.rise * rad) / R.radius, c[2]];
    pl = mk(bowlEnv(c, rad * 0.85));
    const r = pl.r,
      f = faceAt(c);
    for (const [t, l, kind, age] of R.strands) {
      const ang = mix(R.arc[0], R.arc[1], t) * DEG * mir,
        n = rotateAxis(f, UP, ang),
        a = add(rim, [n[0] * rad, 0, n[2] * rad]),
        len1 = l * kL;
      const d = norm(add(add(n, scale(f, 0.3)), [(r() - 0.5) * 0.6, 0.15, (r() - 0.5) * 0.6]));
      const top = madd(mix3(c, a, 0.6), UP, 0.06),
        fall = shoot(a, d, len1, {
          lb: bendLength(pl.H.r * 0.7),
          env: pl.env,
          r: 0.03,
          curl: 0.4,
          drift: (u) => 0.04 * len1 * Math.sin(u * 5 + t * 20) * u,
        });
      if (fall.length < 3) continue;
      strand(pl, a, d, len1, kind, age, {
        face: dot(n, f) < -0.2 ? horiz(mix3(n, f, 0.3), f) : f,
        t0: 0.08,
        pts: [...catmull([c, top, a], 0.04).slice(0, -1), ...fall],
      });
    }
    if (o.crown !== false)
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4 + r(),
          d = [Math.cos(a), 0, Math.sin(a)],
          q = madd(c, d, rad * (0.2 + 0.5 * r()));
        pl.cluster(q, norm(add(d, [0, 0.8, 0])), i % 2 ? 'crown' : 'fan', {
          s: pl.size * 0.9,
          turn: r() * 60 - 30,
          age: 0.3 + 0.2 * r(),
        });
      }
    extent = clamp(kL, 0.6, 1.5);
  } else if (R.form === 'column') {
    const c = A ? A[0] : at,
      top = o.top || (A && A[1]),
      H = top ? Math.max(0.3, top[1] - c[1]) : L,
      post = o.post ?? R.post,
      f = faceAt(c),
      r0 = R.r;
    pl = mk(postEnv(c, post));
    const kt = clamp(H / R.length, 0.4, 1.6),
      t0 = R.turn[0][1],
      turn = (t) => (t0 + (curve(R.turn, t) - t0) * kt) * DEG * mir;
    const on = (t, a) => {
      const d = rotateAxis(f, UP, a),
        rr = post + r0 * mix(1, 0.6, t) + 0.005 + (R.foot || 0) * (1 - ss(0, 0.06, t));
      return { p: [c[0] + d[0] * rr, c[1] + 0.05 + t * (H - 0.05), c[2] + d[2] * rr], n: d };
    };
    const dens = fn(R.dens, 0.8);
    const path = sleeve(pl, on, H, {
      stems: R.stems ?? 3,
      r: r0,
      gap: R.gap * gapK,
      face: f,
      from: 0.05,
      turn,
      width: (t) => curve(R.width, t) * DEG,
      mass: dens,
      grow: fn(R.grow),
    }).main;
    if (R.shoots)
      pl.shoots(path, {
        ...R.shoots,
        n: Math.round(R.shoots.n * countK * clamp(H / R.length, 0.5, 1.5)),
        face: f,
        dens,
        gap: pl.H.gap * gapK,
      });
    const tr = track(path.pts),
      fall = o.fall ?? clamp(H / R.length, 0.5, 1.2);
    if (fall > 0)
      for (const [t, l, kind, age] of R.strands || []) {
        const q = tr.at(t * tr.L),
          n = horiz(mix3(path.nrm[q.i], f, 0.4), f);
        strand(pl, q.p, norm(add(n, [0, 0.2, 0])), Math.min(l * fall, q.p[1] - c[1] - 0.2), kind, age, {
          face: f,
          r: 0.0045,
          loose: 0.3,
        });
      }
    extent = clamp(H / R.length, 0.6, 1.5);
  } else if (R.form === 'drape') {
    let G = A;
    if (!G) {
      const W = (o.span ?? R.span) / 2;
      G = [madd(at, right, -W * mir), madd(at, right, W * mir)];
    }
    const wall = o.wall ?? R.wall;
    pl = mk(wall ? wallEnv(madd(G[0], face, -0.02), face) : null);
    const r = pl.r,
      w = r() * 9;
    let P = catmull(G, 0.05);
    const span = plen(P);
    P = P.map((p, i) => {
      const s = i * 0.05,
        e = Math.min(1, s / 0.3, (span - s) / 0.3);
      return add(p, [0, 0.03 * Math.sin(s * 3.7 + w) * Math.max(0, e), 0]);
    });
    const nAt = (i) => {
      if (G.length < 3 || wall) return face;
      const T = horiz(sub(P[Math.min(P.length - 1, i + 3)], P[Math.max(0, i - 3)]), right);
      let n = cross(T, UP);
      return dot(n, faceAt(P[i])) < 0 ? scale(n, -1) : n;
    };
    const nrm = P.map((_, i) => norm(add(nAt(i), [0, wall ? 0 : 0.2, 0]))),
      path = { pts: P, nrm },
      tr = track(P);
    const T = tiles(span, R.span, r);
    const U = (q, t) => mix(q.a, q.b, q.flip ? 1 - t : t),
      find = (t) => T.find((q) => t <= q.b) || T[T.length - 1];
    const local = (t) => {
      const q = find(t),
        u = (t - q.a) / (q.b - q.a);
      return q.flip ? 1 - u : u;
    };
    const dens = fn(R.dens, 0.8),
      r0 = R.r ?? 0.01;
    pl.trunk(path, { r0, r1: r0 * 0.45, braid: R.braid });
    pl.dress(path, {
      gap: (R.gap ?? pl.H.gap) * gapK,
      dens: (t) => dens(local(t)),
      sizeAt: (t) => fn(R.grow)(local(t)),
      face,
    });
    for (const q of T) {
      const kw = clamp((span * (q.b - q.a)) / R.span, 0.5, 1.5);
      if (R.shoots) {
        const S = R.shoots,
          n = Math.max(1, Math.round(S.n * countK * kw));
        pl.shoots(path, {
          n,
          len: S.len,
          t0: q.a + 0.03 * (q.b - q.a),
          t1: q.b - 0.03 * (q.b - q.a),
          face,
          dens: S.dens ? (t) => curve(S.dens, local(t)) : undefined,
          gap: pl.H.gap * gapK,
        });
      }
      for (const [t, x, y, z] of R.masses || []) {
        const k = clamp(Math.sqrt(kL), 0.7, 1.2);
        pl.mass(tr.at(U(q, t) * tr.L).p, face, {
          ext: [x * k, y * k, z],
          gap: pl.H.gap * 0.9 * gapK,
          n: Math.max(3, Math.round((4 + (x + y) * 10) * countK * k)),
        });
      }
      (R.strands || []).forEach(([t, l, kind, age], i) => {
        if (kw < 0.7 && i % 3 === 2 && l < R.length) return;
        const g = tr.at(clamp(U(q, t)) * tr.L),
          a = g.p,
          f = faceAt(a),
          d = norm(add(add(nAt(g.i), scale(f, 0.3)), [(r() - 0.5) * 0.6, 0.15, (r() - 0.5) * 0.6]));
        strand(pl, a, d, l * kL * q.k, kind, age);
      });
      if (R.groups)
        drape(pl, P, {
          nrm,
          faceAt,
          open: 1,
          gap: (R.gap ?? pl.H.gap) * gapK,
          groups: R.groups.map(([t, wd, l, n, age]) => [
            U(q, t),
            wd,
            l * kL * q.k,
            Math.max(1, Math.round(n * countK)),
            age,
          ]),
        });
    }
    extent = clamp(Math.sqrt((span / R.span) * kL), 0.6, 4);
  } else if (R.form === 'swag') {
    if (!A) {
      const W = (o.span ?? R.span) / 2,
        dr = (R.drop || 0) * W * 2;
      A = [add(madd(at, right, -W * mir), [0, -dr, 0]), madd(at, right, W * mir)];
    }
    pl = mk();
    const r0 = R.r ?? 0.01,
      dens = fn(R.dens, 0.8);
    let total = 0;
    for (let i = 0; i + 1 < A.length; i++) {
      const a = A[i],
        b = A[i + 1],
        d = dist(a, b);
      if (d < 0.1) continue;
      total += d;
      const vary = A.length > 2 ? [1, 0.6, 1.25, 0.8][i % 4] : 1;
      const sag = Array.isArray(o.sag) ? o.sag[i % o.sag.length] : (o.sag ?? R.sag * d) * vary;
      let C = rope(a, b, sag, i % 2 ? 1 / (o.skew ?? R.skew ?? 1) : (o.skew ?? R.skew));
      if (o.env) C = settle(C, { pins: [0, C.length - 1], env: pl.env, r: 0.02, it: 20, g: 0.001 });
      const flip = i % 2 === 1,
        U = (t) => (flip ? 1 - t : t),
        D = (t) => dens(U(t)),
        sw = (t) => 0.35 * Math.sin(Math.PI * t) * (o.sway ?? 1);
      const put = (P, x, y, woody) => {
        const st = pl.stem(P, x, y, { woody });
        st.sway = st.pts.map((_, j) => sw(j / (st.pts.length - 1)));
      };
      put(C, r0, r0 * 0.8, 0.7);
      for (let k = 1; k < (R.braid ?? 1); k++)
        put(
          braid(C, (u) => r0 * 1.4 * Math.sin(Math.PI * u) + 0.002, 0.6, k * 2),
          r0 * 0.7,
          r0 * 0.5,
          0.7,
        );
      const f = faceAt(C[C.length >> 1]),
        kS = clamp(d / R.span, 0.4, 1.6);
      line(pl, C, {
        gap: 0.4 * gapK,
        under: 0.65,
        droop: 0.75,
        fwd: 0.5,
        segs: SEG,
        jit: 0.3,
        scatter: 0.42,
        sizeAt: (t) =>
          curve(
            [
              [0, 1.05],
              [0.4, 1.1],
              [1, 0.85],
            ],
            t,
          ),
        runs: [7, 0.7],
        back: 0.75,
        dens: D,
        face: f,
        sway: sw,
      });
      sprigs(pl, C, {
        n: Math.round((R.sprigs ?? 4) * d * countK),
        len: 0.42,
        gap: 0.55,
        trail: 0.7,
        segs: SEG,
        dens: (t) => Math.max(0, D(t) * 1.25 - 0.25),
        face: f,
        sway: sw,
      });
      if (R.groups)
        drape(pl, C, {
          faceAt,
          sway: sw,
          open: 1,
          loose: 0.35,
          gap: pl.H.gap * 1.1 * gapK,
          groups: R.groups.map(([t, wd, l, n, age]) => [
            U(t),
            wd * kS,
            l * kL,
            Math.max(1, Math.round(n * countK * Math.min(1.3, kS))),
            age,
          ]),
        });
    }
    extent = clamp(total / R.span, 0.6, 4);
  }
  if (o.occlude !== false) occlude(pl.O);
  detail(pl.O, lod, (o.budget ?? BUDGET[lod]) * extent);
  return pl.O;
}
