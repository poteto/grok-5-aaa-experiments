const E = (value, unit, source) => ({ value, unit, basis: 'estimate', source });
const D = (value, unit, source) => ({ value, unit, basis: 'derived', source });

export default {
  grass: {
    mu: E(0.45, '-', 'dry grass sliding on fur or skin'),
    setGain: E(0.12, '-', 'share of bending past yield that stays as permanent set'),
    maxSet: E(0.25, 'rad', 'largest permanent set at one joint'),
    kinkGain: E(
      4,
      '-',
      'soft hollow culms concentrate curvature at one internode; multiplies the mean joint strain compared with yieldStrain',
    ),
    snowHold: E(0.004, 'kg/m', 'snow mass per metre a thin culm typically carries'),
    snowSlope: E(1.2, 'tan', 'ratio of along-stem to across-stem load at which snow slides off; about 50 deg'),
    snowTilt: E(0.5, 'rad', 'rotation from the settled pose at which the snow cap rolls off a swaying culm'),
    snowShake: E(40, 'm/s2', 'acceleration that knocks snow off a culm'),
    snowShed: E(0.9, '-', 'share of held snow released in one failure'),
    snowPowder: E(0.5, '-', 'powder share of shed snow'),
    stemLength: E(0.4, 'm', 'default height; tufts 20-60 cm'),
    stemRadius: E(0.0008, 'm', 'default culm radius, 1.6 mm diameter'),
    taper: E(0.5, '-', 'default tip/base radius'),
  },
  birch: {
    mu: E(0.5, '-', 'bark friction, same as the core bark estimate'),
    setGain: E(0, '-', 'twigs spring back fully in this model'),
    maxSet: E(0, 'rad', ''),
    kinkGain: E(1, '-', 'no localization'),
    snowHold: D(0.05, 'kg/m', 'cap about 2 cm wide and 2.5 cm deep at 100 kg/m3 on a near-horizontal twig'),
    snowSlope: E(1.4, 'tan', 'snow rests below about 50-60 deg'),
    snowTilt: E(0.3, 'rad', 'rotation from the settled pose at which the snow cap rolls off'),
    snowShake: E(20, 'm/s2', 'acceleration, filtered over 12 ms, that knocks cold dry snow off a twig'),
    snowShed: E(0.85, '-', 'share of held snow released in one failure; a thin line remains'),
    snowPowder: E(0.3, '-', 'powder share of shed snow'),
    stemLength: E(0.5, 'm', 'default twig length; hanging twigs 0.3-1.2 m'),
    stemRadius: E(0.0015, 'm', 'default twig base radius, 3 mm diameter'),
    taper: E(0.5, '-', 'default tip/base radius'),
  },
};
