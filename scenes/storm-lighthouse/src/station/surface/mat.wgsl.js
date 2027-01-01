import { LEGACY } from './mat-legacy.js';
import { STATE } from './mat/host.js';
import { packLayers } from './mat-layers.js';
export let MATW = LEGACY;
STATE.setCode = (c) => {
  const packed = STATE.plan && packLayers(c);
  if (!packed) STATE.plan = null;
  MATW = packed || c;
};
STATE.legacy = LEGACY;
