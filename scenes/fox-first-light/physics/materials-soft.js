const E = (value, unit, source) => ({ value, unit, basis: 'estimate', source });
const D = (value, unit, source) => ({ value, unit, basis: 'derived', source });

const guardMass = 3.8e6 * Math.PI * 3e-5 * 3e-5 * 0.04 * 1300;

const SOFT = {
  fur: {
    arealMass: D(
      +guardMass.toFixed(3),
      'kg/m2',
      'guard hairs only: 3.8e6 /m2 x 60 um x 40 mm x 1300 kg/m3 (core fur values, 40 mm length); treated solid, a hollow medulla would about halve it',
    ),
    dragCd: E(0.5, '-', 'drag coefficient of the outer coat on relative air flow'),
    shearMax: E(0.8, '-', 'largest tangential tip displacement as a fraction of loft'),
    swayMax: E(0.5, '-', 'largest inertial or wind tip displacement as a fraction of loft'),
    shearLength: E(0.5, '-', 'slip distance, in lofts, over which contact shear builds up'),
    againstComb: E(0.6, '-', 'share of the shear limit available when stroked against the grain'),
    setShare: E(
      0.5,
      '-',
      'share of compression that lingers after release; elastic rebound plus slow re-loft after Lu 2026 (arXiv:2612.25751), whose down setting is 1.5 s',
    ),
    reboundGain: E(0.2, '-', 'elastic rebound time constant as a multiple of recovery'),
    reloftGain: E(2.5, '-', 're-loft time constant of the lingering share as a multiple of recovery'),
    shearRecovery: E(0.25, 's', 'time constant for sheared fur to fall back'),
    partRecovery: E(0.6, 's', 'time constant for a brushed part in the coat to close'),
    flexShare: E(0.5, '-', 'sector-wide compression per unit intrusion of a stem; thin stems part only a narrow strip'),
    flexMax: E(0.3, '-', 'ceiling on sector-wide coat compression from flexible touchers'),
    flexSpread: E(
      1,
      'lofts',
      'saturation scale of summed stem intrusion when no maximum is reported; 8x this if force is unknown too',
    ),
    flexCover: E(0.25, '-', 'share of the coat area that the summed stem force is taken to act over'),
    wallShare: E(0.3, '-', 'share of lateral snow yield stress pressing on buried fur that is not ploughing'),
    soak: E(0.04, 'kg/m2/s', 'snow taken up by fur resting immersed, before the stick factor'),
    shedRate: E(8, '1/s', 'fractional shedding rate per unit of excess acceleration a/bond - 1'),
    shedPowder: E(0.3, '-', 'share of snow shaken out of fur that leaves as fine powder'),
    shedBatch: E(0.0004, 'kg', 'mass gathered before a shed event is emitted'),
    clumpRadius: E(0.005, 'm', 'radius of one shed piece of coat snow'),
  },
  tissue: {
    thickness: E(0.02, 'm', 'default soft layer over bone'),
    maxStrain: E(0.4, '-', 'compressive strain at which the layer is treated as bottomed out'),
    travel: E(0.3, '-', 'inertial travel limit as a fraction of thickness'),
    relax: E(0.03, 's', 'time constant of contact flattening release'),
  },
  pad: {
    padThickness: D(
      0.008,
      'm',
      'pad thickness scaled as M^1/3 to 6 kg from Chi & Roth 2010 (dogs 7-12.6 mm, cat 6.5 mm)',
    ),
    standLoad: D(14.7, 'N', 'quarter of a 6 kg body weight'),
    standPressure: D(4410, 'Pa', 'core body.footload; infers standing load from footprint area'),
    stiffness: D(
      27000,
      'N/m',
      'tangent stiffness at standing load, 4.5 N/mm per kg over canid fore pads in Chi & Roth 2010, near the low end (4 kg) of their data; cadavers, 0.01 mm/s',
    ),
    stiffnessHind: D(19200, 'N/m', 'same for hind pads, 3.2 N/mm per kg'),
    onset: E(
      0.05,
      '-',
      'a/F_stand in F = a (exp(b y)-1); Chi & Roth 2010 do not tabulate a. Sets absolute depth, hardly the travel above standing load',
    ),
    maxStrain: D(0.5, '-', 'upper end of the strain range tested by Chi & Roth 2010'),
    interdigital: E(
      4.5,
      '-',
      'multiplier on fur K for packed fur between the toes: Ito & Mamiya 1983 pelt curve without the loose outer layer',
    ),
    releaseGain: E(3, '-', 'unloading time constant divided by loading time constant'),
  },
};

export const DEFAULTS = {
  fur: {
    pressure: 60,
    maxCompression: 0.82,
    recovery: 0.35,
    mu: 0.4,
    frequency: 6,
    damping: 0.45,
    hold: 0.25,
    pickup: 0.02,
    bond: 60,
  },
  tissue: { modulus: 2e4, poisson: 0.48, density: 1000, frequency: 6, damping: 0.35 },
  pad: { modulus: 6e5, poisson: 0.45, spreadGain: 0.3, spreadLoad: 15, spreadTime: 0.04 },
};
for (const m in SOFT) for (const k in SOFT[m]) DEFAULTS[m][k] = SOFT[m][k].value;
export default SOFT;
