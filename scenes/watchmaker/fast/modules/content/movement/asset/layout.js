export const D2R = Math.PI / 180;
export const polar = (c, d, aDeg) => [c[0] + d * Math.cos(aDeg * D2R), c[1] + d * Math.sin(aDeg * D2R)];
export const angleOf = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
export const TEETH = {
  barrel: 80,
  centrePinion: 10,
  centre: 80,
  thirdPinion: 10,
  third: 75,
  fourthPinion: 10,
  fourth: 80,
  escapePinion: 8,
  escape: 15,
  ratchet: 66,
  crown: 36,
};
export const MODULE = { barrel: 0.21, centre: 0.185, third: 0.165, fourth: 0.156, winding: 0.215 };
const cd = (m, a, b) => (m * (a + b)) / 2;
export const ESC_SCALE = 1.85;
export const EP = (2.25 * ESC_SCALE) / Math.cos(30 * D2R);
export const PB = 3.9 * ESC_SCALE;
export const A = {
  barrelCentre: cd(MODULE.barrel, 80, 10),
  centreThird: cd(MODULE.centre, 80, 10),
  thirdFourth: cd(MODULE.third, 75, 10),
  fourthEscape: cd(MODULE.fourth, 80, 8),
  winding: cd(MODULE.winding, 66, 36),
};
const tip = (m, z) => (m * z) / 2 + 1.3 * m;
const centre = [-3.6, 2.1];
const barrel = polar(centre, A.barrelCentre, 100);
const third = polar(centre, A.centreThird, 196);
const fourth = polar(third, A.thirdFourth, 298);
const escape = polar(fourth, A.fourthEscape, 313);
export const escAngle = 12 * D2R;
const pallet = polar(escape, EP, escAngle / D2R);
const balance = polar(pallet, PB, escAngle / D2R);
const crown = polar(barrel, A.winding, -6);
export const POS = { barrel, centre, third, fourth, escape, pallet, balance, crown };
export const RAD = {
  plate: 25,
  barrel: tip(MODULE.barrel, 80),
  centre: tip(MODULE.centre, 80),
  third: tip(MODULE.third, 75),
  fourth: tip(MODULE.fourth, 80),
  escape: 2.34 * ESC_SCALE,
  balance: 10.5,
  balanceRim: 9.8,
  ratchet: (MODULE.winding * 66) / 2 + 0.25,
  crown: (MODULE.winding * 36) / 2 + 0.25,
};
export const TOP = 12;
export const H = {
  bottom: 6.7,
  barrelFloor: 7.2,
  barrel0: 7.4,
  barrelTeeth: 0.44,
  barrel1: 9.2,
  midFloor: 8.5,
  centre: 9.55,
  third: 10.45,
  tw: 0.42,
  escFloor: 9.7,
  esc: 10.7,
  escT: 0.36,
  fourth: 11.38,
  tw4: 0.4,
  step: 10.85,
  seat: 12.0,
  bridge0: 12.0,
  bridge1: 13.0,
  pallet0: 11.6,
  pallet1: 12.02,
  bal: 13.6,
  balT: 0.74,
  spring: 14.72,
  rise: 0.42,
  cock0: 15.6,
  cock1: 16.55,
};
export const LAYOUT = {
  diameter: 50,
  plateTop: TOP,
  frequency: 2.5,
  teeth: TEETH,
  module: MODULE,
  centreDistance: A,
  radii: RAD,
  levels: H,
  centres: Object.fromEntries(Object.entries(POS).map(([k, p]) => [k, [p[0], -p[1]]])),
  escapementDirection: [Math.cos(escAngle), 0, -Math.sin(escAngle)],
};
