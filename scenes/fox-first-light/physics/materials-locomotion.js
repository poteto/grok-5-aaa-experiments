const E = (value, unit, source) => ({ value, unit, basis: 'estimate', source });
const C = (value, unit, source) => ({ value, unit, basis: 'calibrated', source });
const M = (value, unit, source) => ({ value, unit, basis: 'measured', source });

export default {
  locomotion: {
    kind: 'locomotion',
    legMass: E(0.03, 'x body mass', 'effective mass moved when one paw is lifted'),
    carriedSnow: E(
      0.25,
      'x footprint volume',
      'snow clinging to a paw as it leaves its print, measured over one paw radius of depth',
    ),
    nominalClear: E(0.12, 'x leg length', 'clearance a paw keeps over firm ground'),
    ploughWeight: E(1, 'x ploughing work', 'weight of ploughing against lifting'),
    skim: E(0.5, '-', 'chance of catching uneven snow inside the usual clearance'),
    thigh: E(2, 'x shank radius', 'width of the upper limb swept through very deep snow'),
    shankTop: E(0.45, 'x leg length', 'height up the limb at which the wider upper limb begins'),
    foldCost: C(
      0.3,
      'x body weight x leg length',
      'price of folding the limb for a rise of gaitChangeRel plus half the clearance; puts the onset of wading near gaitChange',
    ),
    foldExp: E(10, '-', 'how sharply that price grows with rise'),
    gaitChange: M(0.14, 'm', 'Vanmechelen 2026 via materials.js: snow sink at which the gait changes'),
    gaitChangeRel: E(0.4, 'x leg length', '14 cm over a 0.35 m fox leg, used to carry the threshold to other sizes'),
    loadRamp: E(0.22, 'x stance', 'time over which a paw takes up or sheds its load'),
    maxRamp: E(0.15, 's', 'longest load ramp'),
    hump: E(0.15, '-', 'rounding of the stance load; doubled for running'),
    strideRange: E(0.25, '-', 'largest change of stride length from the nominal'),
    strideStiff: E(
      0.35,
      'x mg',
      'cost of transport on firm ground against which snow work is weighed (mechanical work scale)',
    ),
    stridePrice: C(0.5, 'x per-cycle snow work', 'weight of per-cycle snow work in the stride choice'),
    arcPrice: C(
      2,
      '-',
      'extra price of long reach per unit sink/leg length, as the upper limb levers through a wider arc of snow',
    ),
    dutyPrice: E(12, 'x strideStiff', 'cost of leaving the habitual duty; per squared duty'),
    dutyMax: E(0.1, 'duty', 'largest increase of duty sought in soft going'),
    dutyRelief: C(
      2.0,
      'x strideStiff',
      'saving per unit of extra duty at full effort: gentler push-off and more support while a paw is drawn out',
    ),
    slowGain: E(0.3, '-', 'speed given up in fully effortful going when speed is free'),
    effortScale: C(0.5, 'x strideStiff mg', 'extra cost of transport at which effort reaches 1'),
    follow: E(1.0, '-', 'share of solved sink the girdles follow'),
    reach: E(0.25, '-', 'share of sink beyond nominal the legs take up by extending'),
    wadeDrop: E(0.05, 'x leg length', 'lowering of the trunk at full effort'),
    wadePitch: E(0.05, 'rad', 'chest-down lean at full effort'),
    bounce: E(0.4, 'x sink beyond nominal', 'extra vertical excursion under each stepping foot'),
    lurch: E(0.8, '-', 'share of an unexpected foot drop that reaches its girdle'),
    lurchFreq: E(3.2, 'Hz', 'recovery oscillation after an unexpected drop'),
    lurchDamp: E(0.45, '-', ''),
    reflex: E(0.06, 's', 'delay before the animal reacts'),
    surprise: E(
      0.08,
      'x leg length',
      'drop beyond expectation too large to ignore; smaller drops are partly anticipated',
    ),
  },
};
