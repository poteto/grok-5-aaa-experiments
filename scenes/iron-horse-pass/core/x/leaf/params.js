//
//
export const KNOBS = [
  ['thin', 1.15],
  ['sat', 1],
  ['warm', 1],
  ['vary', 1],
  ['gain', 1.1],
  ['recede', 1],
  ['airy', 1],
  ['detail', 1],
  ['trans', 1],
  ['sGain', 1],
  ['sThin', 1],
  ['fGain', 1],
  ['cap', 1.3],
  ['fThin', 1],
  ['tThin', 1],
  ['haze', 1],
  ['near', 1],
  //
  ['body', 1],
  ['notch', 1],
  ['skirt', 1],
  ['fill', 0.5],
  ['close', 1.0],
  ['form', 0.7],
  ['calm', 1],
  ['gold', 0.7],
  ['bSat', 0.86],
  ['bWarm', 0.85],
  ['bGain', 1.06],
  ['bFar', 1],
  ['bCap', 1.5],
  ['bSize', 1],
  ['tGain', 1],
  ['bSGain', 1],
  ['bFGain', 1],
  ['bSFill', 1],
  ['bTFill', 1],
  ['bGrain', 1],
  ['bCan', 1],
  ['bAmb', 1.1],
  ['bRag', 1],
  ['bShade', 0.8],
  ['bLift', 1],
  ['bHue', 0.8],
  ['bHuge', 0.45],
  ['bFarSat', 0.07],
  ['bFarVal', 0.15],
  ['bTSat', 0.97],
];
//
const AT = Object.fromEntries(KNOBS.map(([n], i) => [n, `x_leaf_U[${i >> 2}].${'xyzw'[i & 3]}`]));
export const knobs = (src) =>
  src.replace(/\$([A-Za-z0-9]+)/g, (m, n) => {
    if (!AT[n]) throw new Error('leaf knob ' + n);
    return AT[n];
  });
export const NVEC = Math.ceil(KNOBS.length / 4);
