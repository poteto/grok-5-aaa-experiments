const Q = (() => {
  try {
    return new URLSearchParams(location.search);
  } catch (e) {
    return new URLSearchParams('');
  }
})();
const num = (k, d) => {
  const v = Q.get('t.' + k);
  return v != null && v !== '' && Number.isFinite(+v) ? +v : d;
};

export const KNOBS = {
  breath: 1,
  tone: 0.75,
  amp: 2.4,
  cap: 0.036,
  far: 0.65,
  trail: 1,
  vary: 1,
  flex: 1,
  flutter: 1,
  idle: 1,
  tilt: 1,
  spray: 1.1,
  carry: 1,
  sprayFlutter: 1,
  close: 1,
  hush: 0.35,
  shadow: 1,
  shade: 0.8,
  limbs: 1,
  limb: 1.8,
  low: 0.8,
  turn: 1,
  twist: 1,
  gate: 0.45,
  follow: 1,
  motes: 1,
  crisp: 1,
};
export const K = Object.fromEntries(
  Object.entries(KNOBS).map(([k, v]) => [k, num(k === 'breath' ? 'breath' : 'breath_' + k, v)]),
);
export const knob = (k, d) => num('breath_' + k, d);
export const BREATH_ON = K.breath > 0 && Q.get('t.spd_table') !== '0';
