export const SPECIES = ['fusilier', 'anthias', 'anthiasMale', 'chromis', 'jack', 'wrasse', 'damsel', 'snapper'];
const sp = (name) => SPECIES.indexOf(name);

export const SCHOOLS = [
  { t: 5.5, cast: [0, 0.34, 0.1, 0.75], n: 64, cross: 60, seed: 5, dy: -0.2, opt: { sideways: 0.2, looseness: 0.5 } },
  {
    t: 11,
    cast: [4, 0.42, 0, 1],
    n: 26,
    cross: 60,
    seed: 1,
    dy: -0.2,
    share: 0.45,
    opt: { sideways: 0.3, looseness: 0.6, cavityHeight: 0.4 },
  },
  { t: 15.5, cast: [7, 0.34, 0, 1], n: 48, cross: 30, seed: 5, dy: -0.2, opt: { sideways: 0.2, looseness: 0.6 } },
  {
    t: 21,
    cast: [0, 0.42, 0.82, 1],
    n: 90,
    cross: 90,
    seed: 1,
    dy: 0.1,
    shape: [1.1, 0.65, 0.8],
    opt: {
      sideways: 0.1,
      looseness: 0.45,
      clearance: 0.75,
      cavityHeight: 0.2,
      cavityWidth: 0.6,
      lookahead: 1.8,
      flash: 0.3,
    },
  },
];

export const REEF_TIMES = [4, 12, 17, 21];
export const REEF_CASTS = [
  [1, 0.18, 0.23, 0, 0.3],
  [6, 0.17, 0.21, 0.6, 1],
  [1, 0.18, 0.23, 0, 0.3],
];

export const SAND_SITES = [
  [1.0, -2.4, 1.3, 14, 24],
  [1.0, -5.2, 1.3, 12, 30.5],
];

export const ANEMONES = [
  [2.9, 6.0, 1.0, 'rose'],
  [3.9, 6.3, 0.85, 'rose'],
  [5.0, -1.5, 0.95, 'amber'],
  [5.6, -0.7, 0.8, 'amber'],
  [4.6, -2.4, 0.8, 'amber'],
  [-4.9, 1.9, 0.9, 'amber'],
];
export const GROWN_ANEMONES = { 0: 1.0, 3: 1.0 };

export const CLUMPS = [
  [4, 1.8],
  [9, 1.9],
  [13.5, 1.9],
  [17.5, 1.9],
  [25, 1.9],
  [32, 1.9],
];
export const WHIP_FORM = {
  count: 24,
  spreadR: 0.5,
  radius: 0.008,
  even: 0.6,
  archK: 0.65,
  tropK: 1.3,
  coilP: 0.08,
  splay: 0.28,
  tipK: 0.55,
};
export const WHIP_COLOR = { name: 'brick', rgb: [0.62, 0.28, 0.12] };

const DEFAULTS = {
  schools: SCHOOLS,
  reefTimes: REEF_TIMES,
  reefCasts: REEF_CASTS,
  sandSites: SAND_SITES,
  anemones: ANEMONES,
  grownAnemones: GROWN_ANEMONES,
  clumps: CLUMPS,
  forage: false,
};

export const plan = { ...DEFAULTS };

function fullSchool(s, i) {
  const base = SCHOOLS[i % SCHOOLS.length];
  const idx = typeof s.species === 'string' ? sp(s.species) : s.species;
  const cast =
    s.cast || (idx >= 0 || s.length ? [idx >= 0 ? idx : base.cast[0], s.length ?? base.cast[1], 0.2, 0.9] : base.cast);
  return {
    ...(s.at ? { at: s.at, facing: s.facing } : {}),
    ...(s.calm ? { calm: s.calm } : {}),
    ...(s.cruise ? { cruise: true } : {}),
    t: s.t,
    cast,
    n: s.n ?? s.count ?? 60,
    cross: s.cross ?? 60,
    seed: s.seed ?? 1 + i,
    dy: s.dy ?? -0.2,
    share: s.share,
    bias: s.bias,
    shape: s.shape,
    opt: { sideways: 0.2, looseness: 0.5, ...(s.opt || {}) },
    ...(s.path ? { path: s.path, speed: s.speed } : {}),
  };
}

export function setPlan(over) {
  Object.assign(plan, DEFAULTS);
  if (!over) return plan;
  for (const k of Object.keys(DEFAULTS)) if (over[k] !== undefined) plan[k] = over[k];
  plan.schools = plan.schools.map((s, i) => (SCHOOLS.includes(s) ? s : fullSchool(s, i)));
  return plan;
}
