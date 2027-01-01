import { rng, clamp, sat, mix, ss, hash, vnoise } from './gen/util.js';
import { CRISP } from './carve.js';
import { openLine, OPEN_CFG } from './openline.js';

const LID = [
  [-0.5, 0.37],
  [-0.03, 0.39],
  [0.04, 0.385],
  [0.09, 0.33],
  [0.13, 0.31],
  [0.17, 0.34],
  [0.21, 0.325],
  [0.26, 0.36],
  [0.29, 0.41],
  [0.31, 0.44],
  [0.35, 0.445],
  [0.375, 0.4],
  [0.4, 0.4],
  [0.44, 0.45],
  [0.5, 0.47],
  [0.84, 0.47],
  [0.9, 0.42],
  [0.95, 0.375],
  [1.02, 0.355],
  [1.5, 0.35],
];
const lidAt = (u) => {
  if (u <= LID[0][0]) return LID[0][1];
  for (let i = 1; i < LID.length; i++)
    if (u <= LID[i][0]) return mix(LID[i - 1][1], LID[i][1], (u - LID[i - 1][0]) / (LID[i][0] - LID[i - 1][0]));
  return LID[LID.length - 1][1];
};

const CHAPEL = [
  [0.315, 70, 'birch', 'twin', 4.3, 0.85, 0.5, 0.4],
  [0.925, 58, 'rowan', 'open', 3.0, 0.9, 0.5, 0.4],
  [0.035, 50, 'pine', 'young', 3.0, 1.0, 0.5, 0.4],
  [0.06, 52, 'pine', 'sapling', 2.2, 1.0, 0.55, 0.45],
  [0.105, 60, 'pine', 'sapling', 3.0, 1.0, 0.5, 0.4],
  [0.122, 63, 'rowan', 'bush', 2.3, 1.1, 0.6, 0.5],
  [0.075, 78, 'pine', 'young', 3.8, 1.0, 0.5, 0.4],
  [0.01, 56, 'rowan', 'bush', 2.2, 1.1, 0.5, 0.5],
  [0.2, 80, 'pine', 'sapling', 3.0, 1.0, 0.5, 0.4],
];

const LEAD = [
  [0.11, 150, 'pine', 'mid-b', 0.29, 0.9, 0.6],
  [0.14, 165, 'pine', 'tl-open-a', 0.28, 0.95, 0.6],
  [0.075, 170, 'pine', 'veteran', 0.335, 1.0, 0.55],
  [0.175, 150, 'birch', 'open', 0.325, 1.0, 0.9],
  [0.215, 160, 'aspen', 'tl-aspen-tall', 0.315, 1.0, 0.8],
  [0.01, 170, 'pine', 'open', 0.375, 1.0, 0.55],
  [0.25, 150, 'pine', 'edge', 0.35, 1.0, 0.55],
  [0.15, 145, 'alder', 'tl-alder-cone', 0.35, 1.0, 0.4],
  [0.385, 170, 'pine', 'tl-open-c', 0.375, 1.0, 0.6],
  [0.405, 160, 'birch', 'clump', 0.4, 1.0, 0.85],
  [0.965, 160, 'pine', 'mid', 0.345, 0.95, 0.6],
  [0.99, 175, 'pine', 'spire-b', 0.33, 0.95, 0.6],
  [0.93, 150, 'aspen', 'tl-aspen-tall', 0.38, 1.0, 0.8],
];

const MEADOW = [
  [0.8, 82, 'pine', 'mid-b', 9.0, 0.95, 0.65, 0.5],
  [0.835, 92, 'pine', 'spire-b', 10.5, 0.9, 0.6, 0.4],
  [0.775, 88, 'alder', 'open', 7.0, 1.0, 0.5, 0.4],
  [0.82, 76, 'birch', 'clump', 6.5, 1.0, 0.9, 0.7],
  [0.86, 100, 'aspen', 'tl-aspen-tall', 8.5, 1.0, 0.8, 0.6],
  [0.79, 70, 'rowan', 'clump', 4.6, 1.1, 0.75, 0.6],
  [0.73, 54, 'birch', 'twin', 6.8, 0.9, 0.8, 0.6],
  [0.9, 62, 'rowan', 'bush', 3.6, 1.1, 0.7, 0.6],
  [0.96, 80, 'pine', 'edge', 8, 1.0, 0.6, 0.5],
];

export const SHORE = { t: [0.9, 48, 'pine', 'coastal', 6.8, 1.05, 0.5, 0.45], face: 0.3, lean: 0.06 };

const CFG0 = {
  maxChunks: 3000,
  cardBudget: 110000,
  holdCards: 110000,
  maxSprigChunks: 12000,
  holdSprigs: 10000,
  woodDist: 40,
  heroReach: 2.8,
  fVar: 1.3,
  variation: 1.1,
};
export const BACKDROP_CFG = CRISP ? { ...CFG0, ...OPEN_CFG } : CFG0;

export function backdrop(trees, models, S, H, L, opt = {}) {
  const lift = opt.lift || 0,
    shore = opt.shore || SHORE;
  const R = rng(4242),
    out = [];
  const find = (sp, id) =>
    models.find((m) => m.species === sp && m.v.id === id) ||
    models.find((m) => m.species === sp && !m.dead && !m.v.hero);
  const cr = (m) => m.cr || m.R * 0.7;
  const blds = L.buildings || [];
  const rocky = (x, z) =>
    [
      [0, 0],
      [1.2, 0],
      [-1.2, 0],
      [0, 1.2],
      [0, -1.2],
    ].some(([a, b]) => S.keep('trees', x + a, z + b) < 0.5);
  const blocked = (x, z, r) =>
    rocky(x, z) || blds.some((b) => Math.hypot(b.x - x, b.z - z) < Math.max(b.w || 3, b.d || 3) * 0.55 + r * 0.5 + 0.5);
  const put = (s, [u, d, sp, id, h, w, tint, hue], prio = 1, ang) => {
    const m = find(sp, id);
    if (!m) return null;
    let [x, z] = s.xzAt(u, d);
    for (let k = 0; k < 12 && (H(x, z) < 0.8 || blocked(x, z, (cr(m) * h) / m.H)); k++) {
      d += k < 6 ? 2 : -5;
      [x, z] = s.xzAt(u, d);
    }
    const y = H(x, z);
    if (y < 0.6) return null;
    const sc = h / m.H;
    let turn = R.i(0, 3),
      jit = R.r(-0.4, 0.4);
    const fa =
      ang ??
      (m.v.face
        ? Math.atan2(s.cam.position[2] - z, s.cam.position[0] - x) - Math.atan2(m.v.face[1], m.v.face[0])
        : null);
    if (fa !== null) {
      const q = Math.round(fa / (Math.PI / 2));
      turn = ((q % 4) + 4) % 4;
      jit = fa - (q * Math.PI) / 2;
    }
    const a = (turn * Math.PI) / 2 + jit,
      c = Math.cos(a),
      sn = Math.sin(a);
    const mx = (m.cx || 0) * sc * w,
      mz = (m.cz || 0) * sc * w,
      ox = c * mx - sn * mz,
      oz = sn * mx + c * mz;
    const t = {
      x: x - ox,
      y: y - 0.1,
      z: z - oz,
      s: sc,
      m: m.index,
      turn,
      jit,
      w,
      tint,
      hue,
      seed: R(),
      open: 1,
      expo: 1,
      r: cr(m) * sc * w,
      h: m.H * sc,
      cx: x,
      cz: z,
      sp,
      prio,
      tag: 'set',
    };
    out.push(t);
    return t;
  };
  if (!S.dropTrees?.shorePine && shore) {
    const Sh = S.shots.shore,
      ang = Math.atan2(-Sh.r[2], -Sh.r[0]) + shore.face;
    const t = put(Sh, shore.t, 1, ang);
    if (t) {
      t.lean = [-Sh.r[0] * shore.lean, -Sh.r[2] * shore.lean];
      t.tag = 'shorePine';
    }
  }
  const C = S.shots.chapel,
    Mw = S.shots.meadow;
  const ragged = (u) => (vnoise(u * 22, 0.5, 3) - 0.5) * 0.05 + (vnoise(u * 45, 1.5, 4) - 0.5) * 0.02;
  const hFor = (x, y, z, v) => {
    const p = C.project([x, y, z]);
    return C.at(p[0], v, p[2])[1] - y;
  };
  const room = (x, y, z, r) => {
    const p = C.project([x, y, z]);
    if (p[2] < 15) return Infinity;
    const du = r / ((p[2] * 2 * C.t * 16) / 9);
    if (p[0] + du < -0.2 || p[0] - du > 1.2) return Infinity;
    return hFor(x, y, z, lidAt(p[0]) + ragged(p[0]) - lift + hash(Math.round(x), Math.round(z), 5) * 0.045);
  };
  const kept = [];
  for (const t of trees) {
    if (t.hero === 't5' || t.hero === 't6') continue;
    const x = t.cx ?? t.x,
      z = t.cz ?? t.z,
      p = C.project([x, t.y, z]);
    if (p[2] > 10 && p[0] > -0.6 && p[0] < 1.8) {
      if (p[2] < 120) continue;
      const rm = room(x, t.y, z, t.r);
      if (t.h > rm) {
        if (rm < 2.5) continue;
        const k = rm / t.h;
        if (k < 0.4) continue;
        t.s *= k;
        t.h *= k;
        t.r *= k;
      }
    }
    kept.push(t);
  }
  for (const e of CHAPEL) put(C, e);
  const n1 = out.length;
  for (const [u, d, sp, id, v, w, tint] of LEAD) {
    const [x, z] = C.xzAt(u, d);
    put(C, [u, d, sp, id, clamp(hFor(x, H(x, z), z, v - lift), 4, 18), w, tint, 0.45]);
  }
  const FILL = [
    ['pine', 'mid'],
    ['pine', 'mid-b'],
    ['pine', 'spire-b'],
    ['birch', 'tl-birch-oval'],
    ['birch', 'clump'],
    ['aspen', 'tl-aspen-tall'],
    ['alder', 'tl-alder-cone'],
    ['pine', 'edge'],
    ['rowan', 'tl-rowan-round'],
    ['pine', 'tl-pine-old'],
    ['birch', 'tl-birch-spire'],
  ];
  const LOW = [
    ['willow', 'tl-willow-bush'],
    ['rowan', 'bush'],
    ['pine', 'sapling'],
    ['birch', 'young'],
  ];
  for (let i = 0; i < 700; i++) {
    const u = R.r(-0.15, 1.15),
      d = R.r(140, 250);
    if (lidAt(u) > 0.42 && R() < 0.6) continue;
    const [x, z] = C.xzAt(u, d),
      y = H(x, z);
    if (out.some((t) => Math.hypot(t.cx - x, t.cz - z) < 4.2)) continue;
    const rm = room(x, y, z, 2);
    if (rm < 2.5) continue;
    const [sp, id] = rm < 4.5 ? R.pick(LOW) : R.pick(FILL);
    put(
      C,
      [
        u,
        d,
        sp,
        id,
        Math.min(rm, R.r(6, 15)),
        R.r(0.9, 1.2),
        sp === 'birch' || sp === 'aspen' ? R.r(0.6, 1.0) : R.r(0.3, 0.7),
        R.r(0.3, 0.6),
      ],
      0,
    );
  }
  const n2 = out.length;
  for (const e of MEADOW) put(Mw, e);
  put(Mw, [0.815, 96, 'pine', 'spire', 11.5, 0.9, 0.8, 0.5]);
  if (CRISP && opt.open !== 0) return openLine({ out, kept, n1, n2, nLead: LEAD.length, models, S, opt });
  return out.concat(kept);
}
