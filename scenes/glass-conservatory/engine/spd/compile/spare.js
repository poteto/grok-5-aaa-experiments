export const SPARE = {
  down: 'heirDownC',
  gather: 'heirCGather',
  light: 'heirApplyC',
  heirPrep: 'heirDownC',
  heirDetApply: 'spdDirect',
  heirDetCopy: 'spdDirect',
  le3: 'heirZone',
  vacc: 'hrAirMarch',
  comb: 'hrAirMarch',
  mistBake: 'hrAirMarch',
  vol: 'hrAirMarch',
};

export const PASSES = ['gather', 'light', 'vol'];

export const ALONG = { mistBake: 'comb' };

export const SUPERSEDED = { heirMass1: 'heirMass2' };

const RISKY = /^t\.(h_|heir$|form_(?!save)|air_|grade|dbg$|giDebug$|gi$|spd_chain$|spd_join$|spd_spare$|local$)/;
export function spareOn() {
  try {
    for (const [k] of new URLSearchParams(location.search)) if (RISKY.test(k)) return false;
    return true;
  } catch (e) {
    return false;
  }
}
