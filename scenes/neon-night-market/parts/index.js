import '../core/speed-host-reuse.js';
import * as natural from './natural.js';
import * as shotset from './shotset.js';
import * as kitchen from './kitchen.js';
import * as wokfire from './wokfire.js';
import * as stall2 from './stall2.js';
import * as props from './props.js';
import * as lodprops from './lodprops.js';
import * as light from './light.js';
import * as optics from './optics.js';
import * as mend from './mend.js';
import * as lodstall from './lodstall.js';
import * as prod from './prod.js';
import * as join from './join.js';
import * as fxfire from './fxfire.js';
import * as gi from './gi.js';
import * as speed from './speed.js';
import * as lens from './lens.js';
const ALL = {
  natural,
  shotset,
  kitchen,
  wokfire,
  stall2,
  props,
  lodprops,
  light,
  optics,
  mend,
  lodstall,
  prod,
  join,
  fxfire,
  gi,
  speed,
  lens,
};
export function tracks(S) {
  natural.apply(S);
  if (typeof prod.dispatch === 'function') prod.dispatch(S, ALL);
  if (ALL.speed && ALL.speed.dispatch) ALL.speed.dispatch(S);
  const w = S?.opts?.tracks ?? globalThis.process?.env?.TRACKS;
  const on = w === undefined || w === null ? null : String(w).split(',');
  return Object.entries(ALL)
    .filter(([n]) => !on || on.includes(n))
    .map(([, t]) => t);
}
export async function hook(S, k, ...a) {
  for (const t of tracks(S)) if (t[k]) await t[k](...a);
}
