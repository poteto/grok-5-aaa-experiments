//
//
//
import { ASC_KNOBS } from './ascentknobs.js';
import { CA_KNOBS } from './chasm-air-knobs.js';
export const KNOBS = [
  ['on', 1],
  ['haze', 1],
  ['near', 250],
  ['clear', 250],
  ['dens', 0.00015],
  ['H', 700],
  ['hFloor', 0.7],
  ['knee', 2000],
  ['cap', 1.5],
  ['chroma', 0.8],
  ['gain', 0.95],
  ['shade', 0.45],
  ['glow', 1.0],
  ['far', 0.85],
  ['patchy', 0.3],
  ['sat', 0.88],
  ['phys', 0.2],
  ['nr', 0.2],
  ['ng', 0.32],
  ['nb', 0.58],
  ['deep', 1.0],
  ['mr', 0.36],
  ['mg', 0.5],
  ['mb', 0.76],
  ['ramp', 500],
  ['fr', 0.55],
  ['fg', 0.66],
  ['fb', 0.9],
  ['valley', 1],
  ['mist', 1.4],
  ['mDens', 0.0012],
  ['mH', 90],
  ['mGain', 1.1],
  ['mr2', 0.62],
  ['mg2', 0.72],
  ['mb2', 0.9],
  ['mShade', 0.4],
  ['cloud', 1.8],
  ['cSun', 0.55],
  ['cAmb', 0.85],
  ['cMax', 0.92],
  ['cWarm', 0.6],
  ['cErode', 1.0],
  ['cDrift', 8],
  ['cSteps', 14],
  ['cScale', 0.85],
  ['cSoft', 1.3],
  ['cBillow', 1.5],
  ['cGaps', 2.4],
  ['cDetail', 1.3],
  ['cShadow', 2.3],
  ['cHaze', 0.85],
  ['cFill', 0.25],
  ['step', 2.0],
  ['crisp', 1],
  ['drift', 1],
  ['dGain', 1.2],
  ['dH', 1],
  ['depthHaze', 1],
  ['depthMist', 1],
];
KNOBS.push(...ASC_KNOBS);
KNOBS.push(...CA_KNOBS);
export const NK = Math.ceil(KNOBS.length / 4);
export const NB = 10; //
//
export const NU = NK + 3 + NB * 3 + 120; //
export const DECL = KNOBS.map((k, i) => `fn xa_${k[0]}() -> f32 { return x_air_U[${i >> 2}][${i & 3}]; }`).join('\n');
//
const OPEN_AIR = { ascMist: 0.8, caMist: 0.7 };
for (const k of KNOBS) if (k[0] in OPEN_AIR) k[1] = OPEN_AIR[k[0]];
