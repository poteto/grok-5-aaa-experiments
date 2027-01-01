import { rng, clamp, sat, mix, ss, fbm, hash } from './gen/util.js';
import { lineAt } from './skyline.js';
import { CATALOG } from './catalog.js';
import { FRAME, STANDS, SINGLES } from './stands.js';
import { AREA, WOODS } from './woods.js';

export const rngAt = (a, b, c = 0) => rng(Math.floor(hash(a, b, c) * 2147483647));

const ROLES = {
  spire: {
    tl: ['tl-birch-spire', 'tl-birch-spire-b'],
    old: ['birch/clump', 'birch/crowded'],
    h: 10.5,
    k: 0.18,
    sh: 0.55,
    fam: 'n',
    tint: 0.45,
    hue: 0.6,
  },
  oval: {
    tl: ['tl-birch-oval', 'tl-birch-group'],
    old: ['birch/open', 'birch/twin', 'birch/clump'],
    h: 8.5,
    k: 0.32,
    sh: 0.4,
    fam: 'b',
    tint: 0.45,
    hue: 0.6,
  },
  aspen: {
    tl: ['tl-aspen-tall'],
    old: ['birch/open', 'alder/shore'],
    h: 10,
    k: 0.27,
    sh: 0.3,
    fam: 'b',
    tint: 0.4,
    hue: 0.6,
  },
  grove: {
    tl: ['tl-aspen-group', 'tl-aspen-tall'],
    old: ['alder/open', 'birch/twin'],
    h: 9.5,
    k: 0.36,
    sh: 0.25,
    fam: 'b',
    tint: 0.4,
    hue: 0.6,
  },
  dome: {
    tl: ['tl-alder-dome'],
    old: ['alder/broad', 'alder/open'],
    h: 8.5,
    k: 0.4,
    sh: 0.32,
    fam: 'b',
    tint: 0.4,
    hue: 0.5,
  },
  cone: {
    tl: ['tl-alder-cone'],
    old: ['alder/shore', 'alder/crowded'],
    h: 9.5,
    k: 0.29,
    sh: 0.55,
    fam: 'n',
    tint: 0.4,
    hue: 0.5,
  },
  mass: {
    tl: ['tl-alder-mass', 'tl-alder-dome'],
    old: ['alder/broad', 'alder/open'],
    h: 7,
    k: 0.45,
    sh: 0.32,
    fam: 'b',
    tint: 0.4,
    hue: 0.55,
  },
  round: {
    tl: ['tl-rowan-round'],
    old: ['rowan/clump', 'rowan/open'],
    h: 6.5,
    k: 0.4,
    sh: 0.35,
    fam: 'b',
    tint: 0.45,
    hue: 0.6,
  },
  bush: {
    tl: ['tl-willow-bush'],
    old: ['rowan/bush', 'rowan/clump'],
    h: 5,
    k: 0.52,
    sh: 0.35,
    fam: 'b',
    tint: 0.45,
    hue: 0.6,
  },
  low: {
    tl: ['tl-willow-low', 'tl-small-1', 'tl-small-2'],
    old: ['rowan/bush'],
    h: 3.5,
    k: 0.55,
    sh: 0.4,
    fam: 'b',
    tint: 0.45,
    hue: 0.55,
  },
  small: {
    tl: ['tl-small-1', 'tl-small-2', 'tl-small-3', 'tl-willow-low'],
    old: ['rowan/bush', 'rowan/young'],
    h: 3.3,
    k: 0.48,
    sh: 0.4,
    fam: 'b',
    tint: 0.4,
    hue: 0.5,
  },
  pine: {
    tl: ['tl-pine-old'],
    old: ['pine/mid', 'pine/mid-b', 'pine/veteran', 'pine/young'],
    h: 9,
    k: 0.28,
    sh: 0.35,
    fam: 'p',
    tint: 0.5,
    hue: 0.5,
  },
  pspire: {
    tl: ['tl-pine-spire'],
    old: ['pine/spire-b', 'pine/spire', 'pine/young'],
    h: 10.5,
    k: 0.19,
    sh: 0.55,
    fam: 'n',
    tint: 0.5,
    hue: 0.5,
  },
  pbroad: {
    tl: ['tl-pine-broad'],
    old: ['pine/edge', 'pine/open', 'pine/rock'],
    h: 7.5,
    k: 0.38,
    sh: 0.3,
    fam: 'p',
    tint: 0.5,
    hue: 0.5,
  },
};

const LOWER = {
  spire: 'oval',
  oval: 'round',
  aspen: 'round',
  grove: 'mass',
  dome: 'mass',
  cone: 'round',
  mass: 'bush',
  round: 'bush',
  bush: 'low',
  low: 'small',
  pine: 'pbroad',
  pspire: 'pine',
};

const LINES = {
  v3: {
    depth: [455, 590, 515],
    step: 3,
    tol: 0.5,
    lead: 12,
    gap: 0.012,
    body: 3,
    skirt: [0.3, 0.45, 446, 482],
    cover: [0.355, 0.425, 452.5, 455.5],
    crowns: [
      [0.267, 0.479, 0.013, 'spire', -0.6],
      [0.231, 0.496, 0.011, 'spire', -1],
      [0.32, 0.479, 0.013, 'spire', -1],
      [0.716, 0.448, 0.012, 'pspire'],
      [0.45, 0.463, 0.012, 'spire', -1],
      [0.509, 0.456, 0.012, 'pspire', -0.3],
      [0.533, 0.465, 0.012, 'spire'],
      [0.132, 0.538, 0.02, 'round'],
      [0.466, 0.464, 0.016, 'oval'],
      [0.489, 0.466, 0.016, 'grove'],
      [0.592, 0.481, 0.016, 'aspen'],
      [0.738, 0.472, 0.016, 'dome'],
      [0.612, 0.482, 0.014, 'spire'],
      [0.627, 0.48, 0.014, 'aspen'],
      [0.682, 0.482, 0.016, 'aspen'],
      [0.695, 0.484, 0.012, 'pine'],
      [0.52, 0.472, 0.012, 'oval'],
      [0.822, 0.475, 0.016, 'dome'],
      [0.39, 0.491, 0.016, 'dome'],
      [0.782, 0.474, 0.014, 'oval'],
      [0.66, 0.486, 0.012, 'cone'],
      [0.078, 0.576, 0.008, 'low'],
      [0.177, 0.557, 0.01, 'oval'],
      [0.207, 0.534, 0.014, 'mass'],
      [0.244, 0.527, 0.012, 'mass'],
      [0.29, 0.521, 0.013, 'mass'],
      [0.345, 0.509, 0.016, 'mass'],
      [0.37, 0.502, 0.012, 'oval'],
      [0.406, 0.503, 0.012, 'mass'],
      [0.419, 0.513, 0.01, 'low'],
      [0.43, 0.502, 0.01, 'pine'],
      [0.556, 0.507, 0.012, 'bush'],
      [0.57, 0.503, 0.011, 'pine'],
      [0.644, 0.492, 0.014, 'aspen'],
      [0.76, 0.486, 0.014, 'mass'],
      [0.852, 0.516, 0.012, 'low'],
      [0.99, 0.494, 0.012, 'spire'],
    ],
    fill: [
      [0.06, 0.11, 'low', 'small', 'bush'],
      [0.11, 0.3, 'mass', 'round', 'bush', 'dome', 'pine'],
      [0.3, 0.43, 'mass', 'dome', 'oval', 'pine', 'round', 'pbroad'],
      [0.43, 0.56, 'oval', 'mass', 'dome', 'cone', 'aspen', 'grove'],
      [0.56, 0.71, 'aspen', 'oval', 'pine', 'grove', 'cone', 'mass'],
      [0.71, 1, 'mass', 'dome', 'round', 'oval', 'pbroad', 'bush'],
    ],
    front: ['bush', 'round', 'mass', 'low', 'oval'],
    rows: 3,
    lift: [
      [0.58, 0.7, -0.004],
      [0.875, 0.965, -0.02],
    ],
    claim: [[0.565, 0.705, { dome: 'grove', mass: 'grove', cone: 'aspen', oval: 'aspen', round: 'aspen' }, 0.75]],
  },
  v2: {
    depth: [155, 275, 200],
    step: 2.5,
    tol: 0.5,
    lead: 12,
    gap: 0.008,
    body: 2,
    crowns: [
      [0.179, 0.501, 0.02, 'dome'],
      [0.455, 0.464, 0.013, 'cone'],
      [0.829, 0.458, 0.017, 'dome'],
      [0.262, 0.508, 0.007, 'pspire'],
      [0.347, 0.486, 0.007, 'pspire'],
      [0.383, 0.488, 0.01, 'pine'],
      [0.57, 0.462, 0.011, 'cone'],
      [0.6, 0.458, 0.013, 'cone'],
      [0.637, 0.463, 0.011, 'oval'],
      [0.662, 0.464, 0.014, 'dome'],
      [0.735, 0.47, 0.01, 'pspire'],
      [0.875, 0.466, 0.009, 'pspire'],
      [0.135, 0.539, 0.014, 'low'],
      [0.215, 0.524, 0.014, 'mass'],
      [0.236, 0.529, 0.009, 'round'],
      [0.362, 0.512, 0.007, 'low'],
      [0.435, 0.5, 0.01, 'mass'],
      [0.48, 0.484, 0.012, 'mass'],
      [0.503, 0.474, 0.013, 'dome'],
      [0.53, 0.473, 0.016, 'grove'],
      [0.622, 0.474, 0.01, 'mass'],
      [0.68, 0.476, 0.012, 'pine'],
      [0.702, 0.485, 0.01, 'round'],
      [0.716, 0.486, 0.008, 'pspire'],
      [0.765, 0.485, 0.009, 'round'],
      [0.795, 0.493, 0.01, 'bush'],
      [0.812, 0.477, 0.008, 'pine'],
      [0.895, 0.486, 0.01, 'bush'],
      [0.91, 0.474, 0.008, 'pspire'],
      [0.928, 0.48, 0.008, 'round'],
      [0.945, 0.481, 0.012, 'mass'],
    ],
    fill: [
      [0.12, 0.26, 'mass', 'round', 'dome', 'bush'],
      [0.425, 0.7, 'mass', 'dome', 'cone', 'oval', 'pine', 'round', 'pine'],
      [0.7, 0.81, 'round', 'bush', 'pine', 'oval', 'cone'],
      [0.81, 1, 'mass', 'round', 'oval', 'pine', 'dome'],
    ],
    front: ['bush', 'low', 'round'],
    rows: 2,
    lift: [
      [0.69, 0.81, 0.012],
      [0.855, 0.93, 0.006],
      [0.355, 0.372, -0.012],
      [0.392, 0.42, -0.004],
    ],
  },
  v1: {
    depth: [420, 720, 560],
    step: 5,
    tol: 0.6,
    lead: 0,
    gap: 0.008,
    body: 2,
    accent: 1,
    crowns: [
      [0.434, 0.553, 0.007, 'pspire'],
      [0.391, 0.557, 0.008, 'pspire'],
      [0.305, 0.566, 0.007, 'spire'],
      [0.34, 0.566, 0.008, 'pine'],
      [0.41, 0.56, 0.009, 'cone'],
      [0.064, 0.589, 0.01, 'pine'],
      [0.112, 0.574, 0.01, 'pbroad'],
      [0.126, 0.571, 0.009, 'pine'],
      [0.518, 0.565, 0.009, 'pine'],
      [0.626, 0.563, 0.008, 'pspire'],
      [0.642, 0.56, 0.008, 'spire'],
      [0.662, 0.56, 0.008, 'pspire'],
      [0.695, 0.563, 0.009, 'pine'],
      [0.744, 0.564, 0.009, 'oval'],
      [0.795, 0.561, 0.009, 'cone'],
      [0.97, 0.547, 0.008, 'pspire'],
      [0.935, 0.552, 0.012, 'dome'],
      [0.905, 0.555, 0.012, 'dome'],
    ],
    fill: [
      [0, 0.17, 'pine', 'pbroad', 'pine', 'mass', 'pspire'],
      [0.25, 0.45, 'pine', 'mass', 'cone', 'oval', 'pine'],
      [0.5, 0.84, 'pine', 'round', 'mass', 'oval', 'cone'],
    ],
    front: [],
    rows: 0,
  },
};

const OPEN_AT = [
  ['v3', 0, 'tl-open-a', 0.2625, 0.478, 1],
  ['v3', 1, 'tl-open-b', 0.2245, 0.496, 1],
  ['v3', 2, 'tl-open-c', 0.318, 0.479, 1],
];

const SLIDE = [['v2', 4, 168]];

const LOWER_AT = [['v3', 0.243, 0.535]];

const BODY = {
  v3: {
    span: [0.325, 0.44],
    edge: [
      [0.325, 0.505],
      [0.335, 0.511],
      [0.345, 0.513],
      [0.358, 0.51],
      [0.368, 0.504],
      [0.378, 0.5],
      [0.388, 0.492],
      [0.396, 0.498],
      [0.406, 0.506],
      [0.414, 0.514],
      [0.424, 0.513],
      [0.432, 0.505],
      [0.44, 0.5],
    ],
    heads: [
      [0.334, 0.505, 500, 'tl-pine-spire', 0.9, 0.5, 0.7],
      [0.341, 0.508, 505, 'tl-birch-spire-b', 0.9, 0.5, 0.8],
      [0.352, 0.507, 503, 'tl-pine-spire', 1.2, 0.45, 0.7],
      [0.362, 0.505, 508, 'tl-birch-spire-b', 0.9, 0.5, 0.8],
      [0.371, 0.499, 506, 'tl-alder-cone', 0.9, 0.5, 0.8],
      [0.388, 0.489, 498, 'tl-alder-cone', 1.05, 0.45, 0.8],
      [0.403, 0.5, 500, 'tl-pine-spire', 1.1, 0.5, 0.7],
      [0.428, 0.505, 504, 'tl-pine-spire', 1.0, 0.45, 0.7],
      [0.381, 0.521, 466, 'tl-birch-oval', 1.0, 0.75, 1.0],
      [0.408, 0.515, 470, 'tl-rowan-round', 1.0, 0.65, 0.9],
      [0.347, 0.52, 470, 'tl-rowan-round-2', 1.0, 0.6, 0.9],
      [0.364, 0.522, 490, 'tl-alder-cone', 1.0, 0.15, 0.5],
      [0.424, 0.535, 462, 'tl-alder-cone', 1.0, 0.5, 0.8],
    ],
  },
};

const KINDS = {
  f: ['dome', 'mass', 'round', 'oval', 'pbroad', 'mass', 'cone', 'pine', 'round', 'aspen'],
  b: ['round', 'mass', 'dome', 'oval', 'bush', 'round'],
  a: ['mass', 'dome', 'mass', 'cone'],
  s: ['small', 'low', 'bush', 'small'],
  c: ['pbroad', 'pine'],
};

const inPoly = (p, x, z) => {
  let c = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i],
      zi = p[i + 1],
      xj = p[j],
      zj = p[j + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
};
function edgeDist(p, x, z) {
  let m = 1e9;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const ex = p[i] - p[j],
      ez = p[i + 1] - p[j + 1],
      t = sat(((x - p[j]) * ex + (z - p[j + 1]) * ez) / (ex * ez + ez * ez || 1));
    m = Math.min(m, Math.hypot(x - p[j] - ex * t, z - p[j + 1] - ez * t));
  }
  return m;
}
const polyArea = (p) => {
  let a = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1];
  return Math.abs(a) / 2;
};

export function rolePicker(models) {
  const byId = new Map();
  const live = models.filter((m) => !m.dead && !m.v.hero && !String(m.v.id).startsWith('hero'));
  for (const m of live) byId.set(m.species + '/' + m.v.id, m);
  const cat = CATALOG.map((c) => c.id);
  const baseOf = (id) => {
    let b = null;
    for (const c of cat) if ((id === c || id.startsWith(c + '-')) && (!b || c.length > b.length)) b = c;
    return b;
  };
  const sets = {};
  for (const k in ROLES) {
    const ro = ROLES[k];
    const tl = live.filter((m) => (m.v.role ? m.v.role === k : ro.tl.includes(baseOf(String(m.v.id)))));
    const old = ro.old.map((id) => byId.get(id)).filter(Boolean);
    sets[k] = { tl, old, built: tl.some((m) => !m.v.tl) };
  }
  const cr = (m) => m.cr || m.R * 0.7;
  const tips = new Map();
  const tip = (m) => {
    if (m.tip0) return m.tip0;
    if (tips.has(m)) return tips.get(m);
    let x = 0,
      z = 0,
      n = 0;
    const A = m.pts;
    if (A)
      for (let i = 0; i < (m.count || 0) * 4; i += 4)
        if (A[i + 1] > m.H * 0.82) {
          x += A[i];
          z += A[i + 2];
          n++;
        }
    const t = n ? [x / n - (m.cx || 0), z / n - (m.cz || 0)] : [0, 0];
    tips.set(m, t);
    return t;
  };
  const pick = (role, h, r, noise, R, oldPen, first) => {
    const S = sets[role] || sets.mass;
    let best = null,
      bs = 1e9;
    const test = (m, pen) => {
      const s = h / m.H;
      let e = Math.abs(Math.log(s)) * 2.4 + pen + R() * noise;
      if (r) e += Math.abs(Math.log(r / (cr(m) * s))) * 1.4;
      if (e < bs) {
        bs = e;
        best = m;
      }
    };
    for (const m of S.tl) test(m, first && !cat.includes(m.v.id) ? 0.6 : 0);
    for (const m of S.old) test(m, oldPen ?? (S.built ? 0.8 : S.tl.length ? 0.45 : 0));
    if (!best) for (const m of live) test(m, 0);
    return best || models[0];
  };
  const fitRole = (role, h) => {
    let k = role;
    while (LOWER[k] && h < ROLES[k].h * 0.6) k = LOWER[k];
    return k;
  };
  return { pick, fitRole, cr, tip, info: (k) => ROLES[k] || ROLES.mass, has: live.length > 0 };
}

function bodyOf(top, w) {
  const n = top.length,
    pass = (A, f) =>
      A.map((_, i) => {
        let v = A[i];
        for (let k = -w; k <= w; k++) v = f(v, A[clamp(i + k, 0, n - 1)]);
        return v;
      });
  return pass(pass([...top], Math.max), Math.min);
}

export function compose(K) {
  const { L, H, F, P, add, free, ceiling, bdist, pdist, trees } = K;
  const seed = (P.seed || 7) * 31,
    pickr = rolePicker(K.models),
    cr = pickr.cr;
  const stats = { line: 0, missed: 0, stand: 0, single: 0 };
  const none = { hold: () => null, stats };
  if (!pickr.has || !L.views?.v5?.ortho || !F.views || !(P.density > 0)) return none;
  const cv = {};
  const cover = (x, z) => L.cover(x, z, cv) || cv;
  const plant = (R, role, x, z, h, r, o = {}) => {
    const k = o.keep ? role : pickr.fitRole(role, h),
      m = pickr.pick(k, h, r, o.noise ?? 0.35, R, o.oldPen, o.first);
    const s = clamp(h / m.H, 0.45, 1.7),
      w = r ? clamp(r / (cr(m) * s), o.wmin ?? 0.85, o.wmax ?? 1.3) : R.r(0.95, 1.15);
    const I = pickr.info(k);
    let turn = R.i(0, 3),
      jit = R.r(-0.35, 0.35);
    const tp = pickr.tip(m),
      lx = (m.cx || 0) + tp[0],
      lz = (m.cz || 0) + tp[1];
    if (o.face && Math.hypot(lx, lz) > 0.05) {
      const a = Math.atan2(o.face[1], o.face[0]) - Math.atan2(lz, lx) + (o.twist || 0),
        q = Math.round(a / (Math.PI / 2));
      turn = ((q % 4) + 4) % 4;
      jit = a - (q * Math.PI) / 2;
    }
    const lean = o.lean || [R.g() * 0.02, R.g() * 0.02],
      sh = (o.anchor || 0) * m.H * s;
    let tx = 0,
      tz = 0;
    if (o.anchor && I.fam === 'n') {
      const a = (turn * Math.PI) / 2 + jit,
        c = Math.cos(a),
        sn = Math.sin(a);
      tx = (c * tp[0] - sn * tp[1]) * s * w;
      tz = (sn * tp[0] + c * tp[1]) * s * w;
    }
    const t = add(m, x - lean[0] * sh - tx, z - lean[1] * sh - tz, s, {
      turn,
      jit,
      w,
      centre: true,
      lean,
      expo: o.expo ?? 0.9,
      R,
      tint: sat((o.tint ?? I.tint) + R.g() * (o.vary ?? 0.25)),
      hue: sat((o.hue ?? I.hue) + R.g() * 0.25),
    });
    t.tag = o.tag;
    t.role = k;
    return t;
  };
  const NB = 240,
    lines = [],
    byKey = {};
  for (const key in LINES) {
    if (!F.views[key]) continue;
    const S = LINES[key],
      up = (u) =>
        (S.lift || []).reduce(
          (a, [u0, u1, e]) => a + e * ss(u0 - 0.01, u0 + 0.01, u) * (1 - ss(u1 - 0.01, u1 + 0.01, u)),
          0,
        );
    const v = S.lift
      ? { ...F.views[key], top: F.views[key].top.map((t, i, A) => t - up((i + 0.5) / A.length)) }
      : F.views[key];
    const ln = {
      key,
      v,
      ...S,
      crowns: S.crowns.map((c) => [c[0], c[1] - up(c[0]), ...c.slice(2)]),
      top: new Float32Array(NB).fill(9),
      dep: new Float32Array(NB),
      done: new Set(),
      bod: bodyOf(v.top, S.body),
    };
    lines.push(ln);
    byKey[key] = ln;
  }
  const inFrame = (x, z) =>
    x > FRAME.minX && x < FRAME.maxX && z > FRAME.minZ && z < FRAME.maxZ && !(x > 100 && z < -60);
  const col = (u) => clamp(Math.floor(u * NB), 0, NB - 1);
  const mark = (t) => {
    const I = pickr.info(t.role),
      sh = t.role ? I.sh : 0.4;
    for (const ln of lines) {
      const lx = (t.lean?.[0] || 0) * t.h * 0.8,
        lz = (t.lean?.[1] || 0) * t.h * 0.8;
      const [u, w, d] = ln.v.proj(t.cx + lx, t.y + t.h, t.cz + lz);
      if (d < 20) continue;
      const hw = t.r / (2 * ln.v.tx * d),
        vh = t.h / (2 * ln.v.t * d);
      for (let i = Math.max(0, Math.floor((u - hw) * NB)); i <= Math.min(NB - 1, Math.floor((u + hw) * NB)); i++) {
        const q = ((i + 0.5) / NB - u) / hw;
        if (Math.abs(q) > 1) continue;
        const e = w + vh * sh * q * q;
        if (e < ln.top[i]) ln.top[i] = e;
        if (d > ln.depth[0] - 30 && Math.abs(q) < 0.8 && t.tag === 'line' && (!ln.dep[i] || d < ln.dep[i]))
          ln.dep[i] = d;
      }
    }
  };
  for (const t of trees) mark(t);
  const under = (v, line, x, y, z, u, d, r, h, sh) => {
    let m = v.rise(x, y, z, lineAt(line, u));
    const du = r / (2 * v.tx * d);
    for (const q of [-0.75, -0.4, 0.4, 0.75])
      m = Math.min(m, v.rise(x, y, z, lineAt(line, u + q * du)) + h * sh * q * q);
    return m;
  };
  const lidOthers = (ln, x, y, z, r, h, sh, tol, give1 = 0) => {
    let m = Infinity;
    for (const k in F.views) {
      if (k === ln.key) continue;
      const v = byKey[k] ? byKey[k].v : F.views[k];
      const [u, , d] = v.proj(x, y, z);
      if (d < v.near || u < -0.03 || u > 1.03) continue;
      if (k === 'v1' && u > 0.18 && u < 0.23) continue;
      if (byKey[k] && !byKey[k].accent) m = Math.min(m, under(v, v.top, x, y, z, u, d, r, h, sh) + tol);
      else if (v.tight && u > v.tight[0] && u < v.tight[3])
        m = Math.min(m, Math.max(v.rise(x, y, z, lineAt(v.top, u) - v.tight[1]), v.tight[2]) + 1.2);
      else
        m = Math.min(
          m,
          Math.max(v.rise(x, y, z, lineAt(v.top, u) - (v.slack || 0)), v.floor || 0) +
            (k === 'v1' ? 0.5 + tol * 1.5 + give1 : 1.5),
        );
    }
    return m;
  };
  const wooded =
    K.wooded ||
    ((x, z) => {
      if ((cover(x, z).forest || 0) > 0.12) return true;
      let n = 0;
      for (let k = 0; k < 6; k++)
        if ((cover(x + Math.cos(k * 1.047) * 10, z + Math.sin(k * 1.047) * 10).forest || 0) > 0.15) n++;
      return n >= 2;
    });
  const site = (R, ln, u, top, hw, role, o = {}) => {
    const [d0, d1, dp] = o.depth || ln.depth,
      I = pickr.info(role),
      want = o.want || I.h;
    let best = null,
      bs = 1e9;
    const others = o.lead ? lines.filter((q) => q !== ln && !q.accent) : [];
    for (let d = d0; d <= d1; d += ln.step) {
      const [x, z] = ln.v.at(u, d),
        y = H(x, z);
      if (y < 1) continue;
      let need = ln.v.rise(x, y, z, top);
      if (need < 2.2 || need > 16) continue;
      if (ln.accent && inFrame(x, z)) continue;
      const nat = need * I.k,
        r = clamp(hw ? mix(nat, ln.v.width(hw, d), o.pull ?? 0.5) : nat, 1, 5);
      if (o.fit) need = Math.min(need, under(ln.v, ln.v.top, x, y, z, u, d, r, need, I.sh) + 0.2);
      let mate = null;
      for (const q of others) {
        const [u2, , d2] = q.v.proj(x, y, z);
        if (d2 < q.depth[0] - 10 || d2 > q.depth[1] + 10) continue;
        for (let i = 0; i < q.lead; i++) {
          const c = q.crowns[i];
          if (
            q.done.has(i) ||
            Math.abs(c[0] - u2) > 0.006 ||
            pickr.info(c[3]).fam !== I.fam ||
            (I.fam === 'n' && (c[3] === 'spire') !== (role === 'spire'))
          )
            continue;
          const n2 = q.v.rise(x, y, z, c[1]);
          if (Math.abs(n2 - need) < 1.2) {
            mate = { q, i, n2 };
            break;
          }
        }
      }
      const lim = Math.min(
        lidOthers(ln, x, y, z, r, need, I.sh, mate ? 1.2 : (o.tol ?? ln.tol), o.lead ? (I.fam === 'n' ? 2.5 : 1) : 0),
        ceiling(x, z, r) - y,
      );
      const h = Math.min(mate ? (need + mate.n2) / 2 : need, lim);
      if (h < 2.2) continue;
      let e = Math.abs(h - want) * 0.5 + Math.max(0, need - h) * 4 + Math.abs(d - dp) * 0.02 + R() * 0.6;
      if (mate) e -= 3;
      else if (o.lead) e -= 0.5 * clamp(lim - need, 0, 4);
      if (e >= bs || !wooded(x, z) || !free(x, z, r, o.gap ?? 0.55) || bdist(x, z) < 4) continue;
      bs = e;
      best = { x, y, z, h, r, d, need, mate };
    }
    return best;
  };
  const crown = (R, ln, u, top, hw, role, lean, o = {}) => {
    const v = ln.v,
      I = pickr.info(role);
    const r0 = hw ? v.width(hw, (o.depth || ln.depth)[2]) : 0,
      rmax = I.h * I.k * (o.lead ? 1.7 : 1.45);
    if (r0 > rmax && !o.split) {
      const n = Math.min(3, Math.ceil(r0 / (rmax * 0.75))),
        sub = (hw / n) * 1.3;
      let ok = 0;
      for (let i = 0; i < n; i++) {
        const q = ((i + 0.5) / n) * 2 - 1;
        ok += crown(
          R,
          ln,
          u + q * (hw - sub * 0.8),
          top + (i === n >> 1 ? 0 : ((0.25 + Math.abs(q)) * hw * 0.45 * v.tx) / v.t),
          sub,
          role,
          0,
          { ...o, split: 1, gap: 0.4, lead: 0 },
        )
          ? 1
          : 0;
      }
      return ok > 0;
    }
    const S = site(R, ln, u, top, hw, role, o);
    if (!S) {
      if (!o.quiet) stats.missed++;
      return null;
    }
    if (S.mate) S.mate.q.done.add(S.mate.i);
    let tint;
    for (const q of lines)
      for (const [u0, u1, map, tn] of q.claim || []) {
        const [u2, w2, d2] = q.v.proj(S.x, S.y + S.h, S.z);
        if (d2 < q.depth[0] - 40 || u2 < u0 || u2 > u1 || w2 > lineAt(q.v.top, u2) + 0.02) continue;
        if (q !== ln && map[role]) role = map[role];
        tint = tn;
      }
    const face = lean ? [v.r[0] * Math.sign(lean), v.r[2] * Math.sign(lean)] : null;
    const lk = (lean || 0) * 0.05;
    const t = plant(R, role, S.x, S.z, S.h * (P.reach ?? 1.03), S.r, {
      face,
      twist: o.twist,
      lean: lean ? [v.r[0] * lk, v.r[2] * lk] : undefined,
      anchor: 0.8,
      tag: 'line',
      tint,
      first: o.lead,
      noise: o.noise ?? 0.2,
      wmin: 0.9,
      wmax: o.wmax ?? 1.3,
      keep: o.lead && S.h > I.h * 0.5,
    });
    stats.line++;
    mark(t);
    if (o.lead) (ln.led ||= [])[o.i] = t;
    return t;
  };
  const crownR = (ln, c) => rngAt(Math.round(c[0] * 1000), Math.round(c[1] * 1000), seed + ln.key.charCodeAt(1));
  const most = Math.max(0, ...lines.map((l) => l.lead));
  for (let i = 0; i < most; i++)
    for (const ln of lines)
      if (i < ln.lead && !ln.done.has(i)) {
        ln.done.add(i);
        const c = ln.crowns[i];
        crown(crownR(ln, c), ln, ...c.slice(0, 4), c[4] || 0, {
          lead: 1,
          i,
          tol: 0.6,
          wmax: 1.45,
          pull: 0.7,
          noise: 0.45,
          twist: [0, 0.7, -0.6][i % 3],
        });
      }
  for (const ln of lines)
    for (const c of ln.crowns.slice(ln.lead))
      crown(
        crownR(ln, c),
        ln,
        ...c.slice(0, 4),
        c[4] || 0,
        ln.accent ? { tol: 0.4, gap: 0.5, quiet: 1 } : { fit: 1, gap: 0.5 },
      );
  for (const ln of lines) {
    const v = ln.v,
      dp = ln.depth[2],
      unit = 1 / v.width(1, dp),
      ks = seed + 100 + ln.key.charCodeAt(1);
    for (const [u0, u1, ...roles] of ln.fill) {
      const n = Math.ceil((u1 - u0) / ((ln.accent ? 5 : 2.8) * unit));
      for (let j = 0; j < n; j++) {
        const R = rngAt(Math.round(u0 * 1000), j, ks),
          u = u0 + ((j + R()) / n) * (u1 - u0);
        const i = col(u),
          top = lineAt(ln.bod, u);
        if (ln.top[i] < top + ln.gap * 0.8) continue;
        const role = R.pick(roles);
        crown(R, ln, u, top + R.r(0, ln.gap * 0.8), 0, role, 0, {
          quiet: 1,
          fit: 1,
          noise: 0.5,
          gap: 0.5,
          want: pickr.info(role).h * R.r(0.8, 1.15),
        });
      }
    }
  }
  for (const ln of lines) {
    const D = new Float32Array(NB),
      ks = seed + 200 + ln.key.charCodeAt(1);
    for (let i = 0; i < NB; i++) {
      let s = 0,
        n = 0;
      for (let k = -10; k <= 10; k++) {
        const q = ln.dep[i + k];
        if (q) {
          s += q;
          n++;
        }
      }
      D[i] = n ? s / n : 0;
    }
    ln.D = D;
    const unit = 1 / ln.v.width(1, ln.depth[2]);
    for (const [u0, u1] of ln.fill) {
      for (let row = 0; row < ln.rows; row++) {
        const n = Math.ceil((u1 - u0) / ((ln.key === 'v3' ? 3.6 : 4.5) * unit));
        for (let j = 0; j < n; j++) {
          const R = rngAt(Math.round(u0 * 1000), j * 4 + row, ks),
            u = u0 + ((j + R()) / n) * (u1 - u0);
          const d = D[col(u)];
          if (!d) continue;
          const role = R.pick(ln.front),
            drop = [0.02, 0.035, 0.05][row] * (ln.key === 'v3' ? 1.4 : 1) * R.r(0.7, 1.4);
          const back = [9, 22, 40][row];
          crown(R, ln, u, lineAt(ln.bod, u) + drop, 0, role, 0, {
            quiet: 1,
            fit: 1,
            noise: 0.5,
            gap: 0.55,
            depth: [Math.max(ln.depth[0] - (ln.key === 'v3' ? 40 : 15), d - back - 14), d - back + 6, d - back],
          });
        }
      }
    }
    if (ln.skirt) {
      const [u0, u1, d0, d1] = ln.skirt,
        n = Math.ceil((u1 - u0) / (3.2 * unit));
      for (let row = 0; row < 3; row++)
        for (let j = 0; j < n; j++) {
          const R = rngAt(j, 77 + row, ks),
            u = u0 + ((j + R()) / n) * (u1 - u0),
            d = mix(d0, d1, (row + R()) / 3);
          const [x, z] = ln.v.at(u, d),
            y = H(x, z);
          if (y < 1 || !wooded(x, z) || bdist(x, z) < 4) continue;
          const lim = Math.min(
            lidOthers(ln, x, y, z, 1.5, 3, 0.4, 0.8),
            ceiling(x, z, 1.5) - y,
            ln.v.rise(x, y, z, lineAt(ln.bod, u) + 0.02),
          );
          const h = Math.min(R.r(3, 5), lim);
          if (h < 1.8 || !free(x, z, 1.6, 0.7)) continue;
          const t = plant(R, h < 3.6 ? R.pick(['low', 'small']) : R.pick(['bush', 'round', 'low']), x, z, h, h * 0.55, {
            tag: 'line',
            noise: 0.5,
          });
          stats.line++;
          mark(t);
        }
    }
    if (ln.cover) {
      const [u0, u1, d0, d1] = ln.cover,
        n = Math.ceil((u1 - u0) / (1.8 * unit));
      for (let j = 0; j < n; j++) {
        const R = rngAt(j, 91, ks),
          u = u0 + ((j + 0.2 + 0.6 * R()) / n) * (u1 - u0),
          d = mix(d0, d1, (j % 2) * 0.7 + 0.3 * R());
        const [x, z] = ln.v.at(u, d),
          y = H(x, z);
        if (y < 1 || !free(x, z, 1.6, 0.3)) continue;
        const lim = Math.min(lidOthers(ln, x, y, z, 1.2, 3, 0.4, 1.0), ceiling(x, z, 1.5) - y);
        const h = clamp(lim, 2.8, 3.8) * R.r(0.92, 1.05);
        const t = plant(R, 'low', x, z, h, 2.1, { tag: 'line', noise: 0.5, wmax: 1.5, tint: 0.3 });
        stats.line++;
        mark(t);
      }
    }
  }
  const shrubs = (L.shrubs || []).map((s) => (MOVED_SHRUBS[s.id] ? { ...s, ...MOVED_SHRUBS[s.id] } : s));
  const room = (x, y, z, r, single) => {
    let m = Math.min(ceiling(x, z, r) - y, slabLid(x, z, r) - y);
    for (const ln of lines) {
      if (ln.accent) continue;
      const [u, , d] = ln.v.proj(x, y, z);
      if (d > ln.v.near && u > 0 && u < 1 && d < (ln.D[col(u)] || ln.depth[2]) + 4)
        m = Math.min(m, ln.v.rise(x, y, z, lineAt(ln.bod, u) + 0.02));
    }
    for (const s of shrubs) if (Math.hypot(s.x - x, s.z - z) < (s.r || 1) + r * 0.7) return -1;
    for (const k in F.views) {
      const v = F.views[k],
        [u, , d] = v.proj(x, y + 1, z);
      if (d < 0) continue;
      if (u < -0.06 || u > 1.06) {
        if (
          (k === 'v2' || k === 'v4') &&
          d < (k === 'v2' ? 125 : 24) &&
          Math.abs(u - 0.5) - 0.5 < (r * 1.6 + 1) / (2 * v.tx * Math.max(d, 1))
        )
          return -1;
        continue;
      }
      if (k === 'v2' && d < 125) return -1;
      if (k === 'v3' && d < 400) return -1;
      if (k === 'v4' && d < 55) {
        if (u < 0.72 || d < 24) return -1;
      }
      if (k === 'v4') {
        const tg = v.tight && u > v.tight[0] && u < v.tight[3];
        m = Math.min(
          m,
          Math.max(v.rise(x, y, z, lineAt(v.top, u) - (tg ? 0 : (P.give4 ?? 0.012))), tg ? v.tight[2] : 4.5),
        );
      } else if (d >= v.near)
        m = Math.min(m, Math.max(v.rise(x, y, z, lineAt(v.top, u) - (v.slack || 0) * 0.3), v.floor || 0));
      if (k === 'v2' && d < 155 && single) m = Math.min(m, 3);
    }
    return m;
  };
  const tracks = (L.paths || [])
    .map((p, i) => (TRACKS[i] === undefined ? null : TRACKS[i] || (i === 0 ? p.pts.slice(0, 20) : p.pts)))
    .filter(Boolean);
  const onTrack = (x, z, e) =>
    tracks.some((p) => {
      for (let i = 1; i < p.length; i++) {
        const [ax, az] = p[i - 1],
          ex = p[i][0] - ax,
          ez = p[i][1] - az,
          t = sat(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1));
        if (Math.hypot(x - ax - ex * t, z - az - ez * t) < e) return true;
      }
      return false;
    });
  const chapel = (L.buildings || []).find((b) => b.kind === 'chapel');
  const blocked = (x, z, r) =>
    bdist(x, z) < Math.max(1.5, r * 0.8) ||
    pdist(x, z) < Math.max(1, r * 0.6) ||
    onTrack(x, z, 1.2 + r * 0.3) ||
    (chapel && Math.hypot(x - chapel.x, z - chapel.z) < 14 && bdist(x, z) < 5 + r * 0.5);
  const dens = (P.stands ?? 1.4) * P.density,
    wide = P.wide ?? 1.15;
  for (const [kind, per, h0, r0, poly] of STANDS) {
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9;
    for (let i = 0; i < poly.length; i += 2) {
      x0 = Math.min(x0, poly[i]);
      x1 = Math.max(x1, poly[i]);
      z0 = Math.min(z0, poly[i + 1]);
      z1 = Math.max(z1, poly[i + 1]);
    }
    const A = polyArea(poly),
      small = 1 - ss(150, 600, A);
    const have = trees.filter((t) => inPoly(poly, t.cx, t.cz)).length;
    const want = Math.max(1, Math.round(((A * per) / 100) * dens * (1 + 0.3 * small))) - have;
    const inner = (x, z) => {
      const e = edgeDist(poly, x, z);
      return (Math.abs(x - FRAME.maxX) < e + 0.5 || Math.abs(z - FRAME.maxZ) < e + 0.5) &&
        (x > FRAME.maxX - 6 || z > FRAME.maxZ - 6)
        ? 8
        : e;
    };
    const roles = KINDS[kind] || KINDS.f;
    const C = 1.2,
      cands = [];
    for (let j = Math.floor(z0 / C); j * C < z1; j++)
      for (let i = Math.floor(x0 / C); i * C < x1; i++) {
        const x = (i + hash(i, j, seed + 1)) * C,
          z = (j + hash(i, j, seed + 2)) * C;
        if (inPoly(poly, x, z)) cands.push([hash(i, j, seed + 3), x, z, i, j]);
      }
    cands.sort((a, b) => a[0] - b[0]);
    let n = 0;
    for (const relax of [0.85, 0.7, 0.58])
      for (const [, x, z, i, j] of cands) {
        if (n >= want) break;
        const y = H(x, z);
        if (y < 0.5) continue;
        const R = rngAt(i, j, seed + 4);
        const e = inner(x, z),
          core = Math.max(ss(0, 7, e), small * 0.7);
        const sz = R.g(),
          sv = P.sv ?? 0.18;
        const r = r0 * clamp(1 + sz * sv, 0.65, 1.45) * mix(0.9, 1.05, core) * wide;
        if (e < r * mix(0.4, 0.25, small)) continue;
        if (!free(x, z, r, relax) || blocked(x, z, r)) continue;
        let h =
          h0 *
          clamp(1 + (R.g() * 0.7 + sz * 0.7) * sv * 1.05, 0.65, 1.4) *
          mix(0.8, 1.05, core) *
          (0.9 + 0.2 * fbm(x / 14, z / 14, 71, 2));
        const lim = room(x, y, z, r, false);
        if (lim < 2.2) continue;
        let rr = r;
        if (h > lim * 0.95) {
          const q = 0.5 * R() + 0.5 * ss(0.3, 0.7, fbm(x / 9, z / 9, 73, 2)),
            cut = Math.max(Math.min(h, lim), 2.4) * mix(P.rag ?? 0.75, 1.04, q);
          rr = r * clamp(Math.sqrt(cut / h) * 1.1, 0.8, 1);
          h = Math.max(2.2, Math.min(h, cut));
        }
        const g = fbm(x / 11, z / 11, 72, 2),
          role = R() < 0.6 ? roles[Math.floor(sat((g - 0.3) / 0.4) * 0.999 * roles.length)] : R.pick(roles);
        plant(R, role, x, z, h, rr, { tag: 'stand', noise: 0.5, vary: 0.35, wmax: 1.35, expo: 0.8, oldPen: 0.5 });
        n++;
        stats.stand++;
      }
  }
  for (const [x, z, r0, h0, kind] of SINGLES) {
    const y = H(x, z);
    if (y < 0.5) continue;
    const R = rngAt(Math.round(x * 10), Math.round(z * 10), seed + 5);
    const r = r0 * (P.wide1 ?? 1.1);
    if (!free(x, z, r, 0.6) || blocked(x, z, r)) continue;
    const lim = room(x, y, z, r, true);
    if (lim < 1.8) continue;
    const h = Math.min(h0 * R.r(0.92, 1.1), lim);
    const roles =
      kind === 'b'
        ? h < 4.5
          ? ['bush', 'round', 'small', 'low']
          : ['round', 'mass', 'oval', 'dome']
        : kind === 's'
          ? ['small', 'small', 'small', 'low']
          : KINDS[kind] || KINDS.b;
    const Q = rngAt(Math.round(x * 10), Math.round(z * 10), seed + 6),
      k1 = (P.small1 ?? 0.85) * Q.r(0.8, 1.2);
    plant(R, R.pick(roles), x, z, h, r * k1, {
      tag: 'single',
      noise: 0.8,
      vary: 0.35,
      wmin: 0.8,
      wmax: 1.3,
      expo: 1.1,
      oldPen: 0.5,
    });
    stats.single++;
  }
  const hold = (x, y, z) => {
    if (inFrame(x, z)) return { drop: true, lid: 0 };
    let lid = Infinity,
      front = Infinity;
    for (const ln of lines) {
      if (ln.accent) continue;
      const [u, , d] = ln.v.proj(x, y, z);
      if (d < ln.v.near || u < -0.02 || u > 1.02) continue;
      const D = ln.D[col(u)],
        k = ln.key === 'v3' ? 1.5 : 1;
      const top = lineAt(ln.bod, u);
      if (!D) {
        if (ln.key === 'v2' && u > 0.26 && u < 0.43) lid = Math.min(lid, ln.v.rise(x, y, z, top + 0.006));
        continue;
      }
      if (d < D - 28) {
        if (ln.key === 'v2' && d < 155) return { drop: true, lid: 0 };
        front = Math.min(front, ln.v.rise(x, y, z, top + 0.03 * k));
        continue;
      }
      if (d < D + 4) lid = Math.min(lid, ln.v.rise(x, y, z, top + 0.03 * k));
      else lid = Math.min(lid, ln.v.rise(x, y, z, top + (P.behind ?? 0.01) * k));
    }
    if (front < Infinity) return { drop: true, lid: 0, front: Math.max(0, Math.min(front, lid)) };
    return lid < Infinity ? { drop: false, lid } : null;
  };
  const late = () => {
    for (const [key, u0, top] of P.lowerAt || LOWER_AT) {
      const ln = byKey[key];
      if (!ln) continue;
      for (const t of trees) {
        if (t.tag !== 'line' || ln.led?.includes(t)) continue;
        const [u, w, d] = ln.v.proj(t.cx, t.y + t.h, t.cz);
        if (d < ln.depth[0] - 40 || Math.abs(u - u0) > 0.006 || w > top) continue;
        const k = ln.v.rise(t.cx, t.y, t.cz, top) / t.h;
        t.s *= k;
        t.h *= k;
        t.r *= k;
      }
    }
    for (const key in P.body || BODY) {
      const ln = byKey[key],
        B = (P.body || BODY)[key];
      if (!ln || !B) continue;
      const v = ln.v,
        E = B.edge,
        edge = (u) => {
          let i = 1;
          while (i < E.length - 1 && E[i][0] < u) i++;
          return mix(E[i - 1][1], E[i][1], sat((u - E[i - 1][0]) / (E[i][0] - E[i - 1][0])));
        };
      for (const t of trees) {
        if (t.hero || t.far || t.tag === 'single' || t.tag === 'stand' || t.cx === undefined) continue;
        const [u, top, d] = v.proj(t.cx, t.y + t.h, t.cz);
        if (d < 400 || d > 650 || u < B.span[0] || u > B.span[1]) continue;
        const R = rngAt(Math.round(t.cx * 10), Math.round(t.cz * 10), seed + 77),
          hw = t.r / (2 * v.tx * d);
        const lim = Math.max(edge(u), (edge(u - hw * 0.6) + edge(u + hw * 0.6)) / 2 - (t.h * 0.25) / (2 * v.t * d));
        if (top < lim) {
          const k = Math.max(0.6, v.rise(t.cx, t.y, t.cz, lim) / t.h);
          t.s *= k;
          t.h *= k;
          t.r *= k;
        }
        t.tint = sat(mix(t.tint, R() < 0.5 ? R.r(0.1, 0.3) : R.r(0.5, 0.75), 0.6));
        t.hue = sat(mix(t.hue, R.r(0.6, 1), 0.7));
      }
      B.heads.forEach(([u, top, d, id, w, tint, hue], i) => {
        const m = K.models.find((q) => q.v.id === id);
        if (!m) return;
        const [x, z] = v.at(u, d),
          y = H(x, z),
          R = rngAt(i, 5, seed + 78);
        const h = Math.min(
          v.rise(x, y, z, top),
          lidOthers(ln, x, y, z, cr(m) * 0.6, 6, 0.5, 0.8),
          ceiling(x, z, 1.5) - y,
        );
        if (h < 2) return;
        const s = clamp(h / m.H, 0.4, 1.8);
        const t = add(m, x, z, s, {
          turn: R.i(0, 3),
          jit: R.r(-0.3, 0.3),
          w,
          centre: true,
          lean: [0, 0],
          expo: 0.9,
          R,
          tint,
          hue,
        });
        t.tag = 'line';
        t.role = 'cone';
        stats.line++;
      });
    }
    for (const [key, i, d] of P.slide || SLIDE) {
      const ln = byKey[key],
        t = ln?.led?.[i];
      if (!t) continue;
      const v = ln.v,
        [u, top, d0] = v.proj(t.cx, t.y + t.h, t.cz),
        [x, z] = v.at(u, d),
        y = H(x, z),
        k = v.rise(x, y, z, top) / t.h,
        kw = clamp(d / d0 / k, 0.8, 1.2);
      Object.assign(t, {
        x: x + (t.x - t.cx) * k * kw,
        z: z + (t.z - t.cz) * k * kw,
        cx: x,
        cz: z,
        y,
        s: t.s * k,
        h: t.h * k,
        w: t.w * kw,
        r: t.r * k * kw,
      });
    }
    for (const [key, i, id, u, top, w] of P.openAt || OPEN_AT) {
      const ln = byKey[key],
        t = ln?.led?.[i],
        m = K.models.find((q) => q.v.id === id);
      if (!t || !m) continue;
      const v = ln.v,
        d = v.proj(t.cx, t.y, t.cz)[2],
        [x, z] = v.at(u, d);
      const a = Math.atan2(v.P[2] - z, v.P[0] - x) - Math.atan2(m.v.face[1], m.v.face[0]),
        q = Math.round(a / (Math.PI / 2));
      const c = Math.cos(a),
        sn = Math.sin(a),
        y = H(x, z),
        s = clamp(v.rise(x, y, z, top) / m.H, 0.6, 1.5);
      Object.assign(t, {
        x,
        y,
        z,
        s,
        w,
        m: m.index,
        turn: ((q % 4) + 4) % 4,
        jit: a - (q * Math.PI) / 2,
        lean: [0, 0],
        h: m.H * s,
        r: cr(m) * s * w,
        cx: x + (c * m.cx - sn * m.cz) * s * w,
        cz: z + (sn * m.cx + c * m.cz) * s * w,
        sp: m.species,
        tint: 0.55,
        hue: 0.55,
      });
    }
  };
  return { hold, stats, pickr, late };
}

export function woodsField() {
  if (!WOODS.length || !AREA.length) return null;
  const C = 2,
    x0 = Math.min(...AREA.map((a) => a[0])),
    z0 = Math.min(...AREA.map((a) => a[1]));
  const nx = Math.ceil((Math.max(...AREA.map((a) => a[2])) - x0) / C),
    nz = Math.ceil((Math.max(...AREA.map((a) => a[3])) - z0) / C);
  const id = new Int16Array(nx * nz).fill(-1);
  WOODS.forEach(([, den, , p], k) => {
    let a = 1e9,
      b = -1e9,
      c = 1e9,
      d = -1e9;
    for (let i = 0; i < p.length; i += 2) {
      a = Math.min(a, p[i]);
      b = Math.max(b, p[i]);
      c = Math.min(c, p[i + 1]);
      d = Math.max(d, p[i + 1]);
    }
    for (let j = Math.max(0, Math.floor((c - z0) / C)); j < Math.min(nz, (d - z0) / C); j++)
      for (let i = Math.max(0, Math.floor((a - x0) / C)); i < Math.min(nx, (b - x0) / C); i++) {
        const q = j * nx + i;
        if (id[q] >= 0 && WOODS[id[q]][1] >= den) continue;
        if (inPoly(p, x0 + (i + 0.5) * C, z0 + (j + 0.5) * C)) id[q] = k;
      }
  });
  const inside = (x, z) => AREA.some((a) => x >= a[0] && z >= a[1] && x < a[2] && z < a[3]);
  const get = (x, z) => {
    const i = Math.floor((x + (fbm(x / 9, z / 9, 81, 2) - 0.5) * 9 - x0) / C),
      j = Math.floor((z + (fbm(x / 9, z / 9, 82, 2) - 0.5) * 9 - z0) / C);
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : id[j * nx + i];
  };
  const raw = (x, z) => {
    const i = Math.floor((x - x0) / C),
      j = Math.floor((z - z0) / C);
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : id[j * nx + i];
  };
  const out = { f: 0, h: 0, kind: 'm' };
  return {
    inside,
    at(x, z) {
      if (!inside(x, z)) return null;
      const k = get(x, z);
      if (k < 0) {
        out.f = 0;
        return out;
      }
      const w = WOODS[k];
      out.kind = w[0];
      out.f = w[1];
      out.h = w[2];
      return out;
    },
    cover(x, z, f) {
      if (!inside(x, z)) return f;
      const k = raw(x, z);
      return k < 0 ? 0 : WOODS[k][1];
    },
    near(x, z, e) {
      if (raw(x, z) >= 0) return true;
      for (let k = 0; k < 8; k++) if (raw(x + Math.cos(k * 0.785) * e, z + Math.sin(k * 0.785) * e) >= 0) return true;
      return false;
    },
  };
}

export function slabLid(x, z, r = 0) {
  if (x > 58.4 + r || x < 20 || z < 46 - r || z > 53 + r) return Infinity;
  return 5.9 + 0.6 * (58.4 - (x + r * 0.7));
}

const MOVED_SHRUBS = { s7: { x: 87.5, z: 40.2, r: 2.0 }, s8: { x: 74.0, z: 45.4, r: 2.2 } };

const TRACKS = {
  0: 0,
  2: 0,
  3: 0,
  5: [
    [97.8, -32.0],
    [98.6, -37.4],
    [99.9, -42.3],
    [101.0, -45.5],
    [102.1, -49.3],
    [103.2, -53.1],
    [102.9, -56.9],
    [101.6, -60.7],
    [100.8, -63.9],
    [101.3, -67.1],
    [101.3, -70.9],
    [100.8, -74.1],
    [101.6, -77.4],
    [102.6, -80.1],
  ],
  6: [
    [117.1, -14.9],
    [119.4, -14.8],
    [122.6, -15.0],
    [125.9, -14.5],
    [129.1, -13.7],
    [132.3, -13.1],
    [134.2, -13.7],
    [135.6, -15.6],
    [136.9, -17.2],
  ],
};
