const P = (value, unit, basis, source) => ({ value, unit, basis, source });
const M = (v, u, s) => P(v, u, 'measured', s),
  D = (v, u, s) => P(v, u, 'derived', s),
  E = (v, u, s) => P(v, u, 'estimate', s);

function cccRatio(beta, Mf = 0.5) {
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 50; i++) {
    const s = (lo + hi) / 2,
      p = s / 3;
    s * s * (1 + 2 * beta) - Mf * Mf * (p + beta) * (1 - p) > 0 ? (hi = s) : (lo = s);
  }
  return lo / 2;
}
const wallC = (strength, beta, what) =>
  D(
    +(cccRatio(beta) * strength).toFixed(1),
    'Pa',
    `half the unconfined strength of Gaume 2018 cohesive Cam-Clay (M=0.5, beta=${beta}, ${what}) with p0 = library strength ${strength} Pa`,
  );

const common = {
  ejectAngle: M(53, 'deg', 'Deboeuf 2009: ejecta leave at 53 +/- 3 deg from horizontal (granular proxy)'),
  ejectAngleSd: M(3, 'deg', 'Deboeuf 2009: spread of the ejection angle (granular proxy)'),
  ejectExp: M(0.18, '-', 'Deboeuf 2009: ejecta speed scales as E^0.18 (granular proxy)'),
  ejectCountExp: M(0.7, '-', 'Deboeuf 2009: ejecta count scales as E^0.70 (granular proxy)'),
  ejectOblique: M(
    15,
    'deg',
    'Suo 2023: downrange angle drops ~15 deg for an impact 30 deg from horizontal (granular proxy)',
  ),
  ejectSpeed: E(1.0, 'm/s', 'anchor of the Deboeuf scaling at 1 J, giving ~1.9 m/s for a 38 J pounce'),
  ejectCap: E(0.25, '-', 'largest share of the column mass in the source area one impact may remove'),
  kick: E(0.9, '-', 'speed of kicked material / speed of the limb'),
  kickAngle: E(45, 'deg', 'elevation of material kicked forward by a sliding limb'),
  liftShare: E(0.5, '-', 'share of M.displace carried up by a limb pulled out of the pack'),
  crumble: E(0.3, '-', 'share of slumping wall mass released as falling clumps'),
};

const snow = (o) => ({ ...common, ...o });
const rigid = {
  ...common,
  wallCohesion: E(1e9, 'Pa', 'rigid ground'),
  looseDensity: E(150, 'kg/m3', 'density of snow cover lying on rigid ground'),
  powderShare: E(0.5, '-', ''),
  clumpRadius: E(0.006, 'm', ''),
  clumpDensity: E(180, 'kg/m3', 'as snowclump'),
  clumpRestitution: E(0.2, '-', 'snow clump landing on a hard surface'),
  clumpRoll: E(0.2, '-', 'rolling resistance of a lumpy clod on hard ground'),
  clumpShatter: E(0.7, '-', 'multiplier on snowclump.shatter for landing on a hard surface'),
};

export default {
  'snow.powder': snow({
    wallCohesion: wallC(200, 0.2, 'weak-layer beta; compare 18 Pa cohesion in Goswami 2022 dry snow'),
    looseDensity: E(90, 'kg/m3', 'disturbed powder settles a little denser than 80'),
    powderShare: E(0.6, '-', 'share of ejecta mass leaving as powder'),
    clumpRadius: E(0.008, 'm', 'median clump radius, within 5-30 mm'),
    clumpDensity: E(130, 'kg/m3', 'lightly compacted powder clump'),
    clumpRestitution: E(0.03, '-', ''),
    clumpRoll: E(0.5, '-', 'clods embed in soft powder'),
    clumpShatter: E(2.0, '-', 'soft bed cushions the impact'),
  }),
  'snow.fresh': snow({
    wallCohesion: wallC(700, 0.2, 'weak-layer beta'),
    looseDensity: E(120, 'kg/m3', 'disturbed fresh snow'),
    powderShare: E(0.4, '-', 'share of ejecta mass leaving as powder'),
    clumpRadius: E(0.008, 'm', 'median clump radius'),
    clumpDensity: E(160, 'kg/m3', 'lightly compacted'),
    clumpRestitution: E(0.05, '-', 'as snowclump'),
    clumpRoll: E(0.45, '-', 'clods embed in soft snow'),
    clumpShatter: E(1.6, '-', 'soft bed cushions the impact'),
  }),
  'snow.settled': snow({
    wallCohesion: wallC(3500, 0.2, 'weak-layer beta'),
    looseDensity: E(180, 'kg/m3', ''),
    powderShare: E(0.25, '-', ''),
    clumpRadius: E(0.01, 'm', 'median clump radius'),
    clumpDensity: E(220, 'kg/m3', ''),
    clumpRestitution: E(0.08, '-', ''),
    clumpRoll: E(0.35, '-', ''),
    clumpShatter: E(1.2, '-', ''),
  }),
  'snow.packed': snow({
    wallCohesion: wallC(40000, 0.05, 'slab beta'),
    looseDensity: E(250, 'kg/m3', 'chipped packed snow, loose bulk'),
    powderShare: E(0.2, '-', ''),
    clumpRadius: E(0.006, 'm', ''),
    clumpDensity: E(350, 'kg/m3', ''),
    clumpRestitution: E(0.15, '-', ''),
    clumpRoll: E(0.25, '-', ''),
    clumpShatter: E(0.9, '-', ''),
  }),
  'snow.crust': snow({
    wallCohesion: wallC(300, 0.2, 'soft snow under the crust'),
    looseDensity: E(130, 'kg/m3', ''),
    powderShare: E(0.35, '-', ''),
    clumpRadius: E(0.008, 'm', ''),
    clumpDensity: E(160, 'kg/m3', ''),
    clumpRestitution: E(0.1, '-', ''),
    clumpRoll: E(0.3, '-', ''),
    clumpShatter: E(1.0, '-', ''),
    crustDensity: E(300, 'kg/m3', 'wind or sun crust, near the 220-310 support threshold of Sullender 2023'),
    plateShare: E(0.4, '-', 'share of the crust in a ring around the failure released as plates'),
    plateRing: E(0.6, '-', 'width of the cracked ring / failure radius'),
  }),
  ice: { ...rigid },
  earth: { ...rigid },
  snowclump: {
    ...common,
    powderShare: E(0.4, '-', 'fallback for unknown ground materials'),
    clumpRadius: E(0.008, 'm', 'fallback'),
    clumpRestitution: E(0.05, '-', 'fallback'),
    clumpRoll: E(0.4, '-', 'fallback'),
    clumpShatter: E(1.0, '-', 'fallback'),
    crustDensity: E(300, 'kg/m3', 'fallback crust density'),
    plateShare: E(0.4, '-', 'fallback'),
    plateRing: E(0.6, '-', 'fallback'),
    shatterDensity: E(
      180,
      'kg/m3',
      'density at which snowclump.shatter applies; strength ~ rho^6 (below Barraclough 7-8) gives v_c ~ rho^2.5',
    ),
    shatterExp: E(2.5, '-', 'v_c ~ sqrt(strength/rho); exponent (6-1)/2'),
    shatterLoss: E(0.35, '-', 'share of a shattering clump spread directly on the ground'),
    shatterPowder: E(0.15, '-', 'share of a shattering clump released as powder'),
    bounceMin: E(0.4, 'm/s', 'normal impact speed below which contact is inelastic'),
    restSpeed: E(0.03, 'm/s', 'speed below which a held clump goes to sleep'),
  },
};
