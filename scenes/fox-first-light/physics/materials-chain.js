const P = (value, unit, basis, source) => ({ value, unit, basis, source });
const D = (v, u, s) => P(v, u, 'derived', s),
  E = (v, u, s) => P(v, u, 'estimate', s);

export default {
  fur: {
    chainBearing: E(
      0.25,
      '-',
      'share of the flattened brush footprint that actually carries load (denser tufts near the centre line); at about 1 N a 0.12 kg tail leaves a 1-2 cm furrow in 200 Pa powder',
    ),
    chainAero: E(0.7, '-', 'share of coat loft that counts toward the aerodynamic radius'),
    chainCd: E(0.9, '-', 'cross-flow drag coefficient of a porous fur cylinder, slightly below a bare cylinder'),
    chainContactDamping: E(0.8, '-', 'damping ratio of fur pressing on ground or bark'),
    chainCohesion: E(0.2, '-', 'share of ground shear cohesion felt by fur sliding over snow'),
  },
  tissue: { cd: E(1.1, '-', 'cross-flow cylinder drag') },
  chain: {
    kind: 'custom',
    axialDrag: E(0.05, '-', 'axial drag coefficient of a smooth cylinder relative to its side area'),
    axialDragFur: E(0.12, '-', 'axial drag coefficient of a furred cylinder relative to its side area'),
    lowRe: D(10, '-', 'coefficient in Cd = Cd0 + 10 Re^(-2/3), White-type fit for cylinder drag'),
    bareBearing: E(0.75, '-', 'bearing width of a resting cylinder as a share of its diameter'),
    axialPlough: E(0.15, '-', 'share of cross-section each trailing link ploughs when sliding along its axis'),
    rigidCoat: E(0.5, '-', 'fixed share of coat loft kept as a rigid shell when soft.coat is off'),
    contactPush: E(0.5, 'm/s', 'fastest recovery from deep overlap with a rigid surface'),
    foxTailFreq: E(2.5, 'Hz', 'f = 2-3 Hz for a fox tail'),
    foxTailDamping: D(
      0.35,
      '-',
      'decay time 0.3 s at 2.5 Hz gives zeta = 1/(2 pi f tau) = 0.21; raised for muscle co-contraction',
    ),
    foxTailMass: E(0.022, '-', 'tail share of body mass, middle of the 1.5-3% range'),
  },
};
