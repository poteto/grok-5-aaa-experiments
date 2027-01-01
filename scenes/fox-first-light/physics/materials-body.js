const E = (value, unit, source) => ({ value, unit, basis: 'estimate', source });
const D = (value, unit, source) => ({ value, unit, basis: 'derived', source });

export default {
  body: {
    stiffnessScale: D(
      715,
      'N/m per kg^0.67',
      'Farley et al. 1993 via arXiv:2609.00539: k = 0.715 M^0.67 kN/m for the legs in contact',
    ),
    stiffnessExp: D(0.67, '-', 'Farley et al. 1993 via arXiv:2609.00539'),
    strength: E(6, 'x body weight', 'total peak push of all legs; a 3.1 m/s take-off over 0.15 m needs about 4.3 g'),
    legCap: E(3, 'x body weight', 'peak push of one leg'),
    plungeSpeed: E(1.6, 'm/s', 'speed at which a paw presses through snow it expects to give'),
    giveSpeed: E(0.7, 'm/s', 'speed at which a paw follows ground that gives unexpectedly'),
    yieldStiffness: E(0.6, 'x leg stiffness', 'drop of leg force per metre of uncompensated give'),
    yieldRecover: E(0.2, 's', 'time in which the animal takes up unexpected give under a foot'),
    yieldLoss: E(0.6, '-', 'largest share of a leg force lost to unexpected give'),
    reflex: E(0.08, 's', 'delay before other legs take over from a yielding one'),
    slipRange: E(0.3, 'x leg length', 'sideways excursion over which a slipping leg unloads'),
    clearMax: E(0.45, 'x leg length', 'most extra lift a swing leg adds to clear snow it sank into'),
    ploughCap: E(0.12, 'x body weight', 'most drag one swing leg transmits; a leg yields before pulling harder'),
    impactSpeed: E(0.8, 'm/s', 'closing speed above which a contact emits impact'),
    hullBearing: E(0.8, '-', 'bearing width of a hull capsule as a fraction of its diameter'),
  },
  fur: { hullMu: E(0.8, 'x ground mu', 'coat sliding friction relative to a planted paw') },
};
