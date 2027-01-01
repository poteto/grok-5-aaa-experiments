const W = [0.5, 0.497, 0.485];
const g = (suit, color = W) => ({
  kind: 'fabric',
  color,
  rough: 0.88,
  sheen: 0.4,
  f0: 0.02,
  weave: 0.001,
  bump: 0.5,
  wear: 0,
  suit,
});
export const GLOVE_MATS = {
  gloveFinger: g('finger'),
  gloveGrip: g('palm'),
  gloveBack: g('back'),
  gloveCuff: g('cuff', [0.4, 0.398, 0.39]),
};
export const GLOVE_SHADERS = {};
