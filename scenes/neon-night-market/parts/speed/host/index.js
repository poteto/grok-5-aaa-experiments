import { SH } from '../../../core/speed-host.js';
import { startLoad, dropLoad } from '../../../core/speed-host-load.js';
import { armUpload } from '../../../core/speed-host-upload.js';
import { armPost } from '../../../core/speed-host-post.js';
import { armFire } from '../../../core/speed-host-fire.js';
import { armSet } from '../../../core/speed-host-set.js';
import { armGlow } from '../../../core/speed-host-glow.js';
import { armVol } from '../../../core/speed-host-vol.js';
import { armSend } from '../../../core/speed-host-send.js';

export const defaults = {
  on: 1,
  warm: 1,
  prime: 1,
  reuse: 1,
  entry: 1,
  upload: 1,
  post: 1,
  postBlur: 1,
  postDof: 1,
  finish: 1,
  set: 1,
  setShade: 1,
  setSplit: 1,
  setCull: 1,
  setSoft: 1,
  setSoftR: 2,
  setSoftMin: 1.4,
  fireFast: 1,
  fireUp: 1,
  fireDiv: 1,
  fireRows: 360,
  fogFast: 1,
  fogDiv: 4,
  fogMax: 0.01,
  glowFast: 1,
  fast6: 1,
  sendEarly: 1,
  volFast: 1,
};

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isOff = (v) =>
  v === 0 ||
  v === false ||
  v === '0' ||
  v === 'off' ||
  v === 'none' ||
  (isObj(v) && (v.on === 0 || v.on === false || v.off === 1 || v.off === true));
const isScene = (v) => isObj(v) && isObj(v.opts) && Array.isArray(v.movers);

function settings(S, cfg) {
  const c = { ...defaults };
  const take = (v, own) => {
    if (isObj(v)) for (const k in defaults) if (v[k] !== undefined && (own || k !== 'on')) c[k] = v[k];
  };
  let off = false;
  for (const v of [cfg, S.opts.speed]) {
    if (v === undefined || v === null) continue;
    if (!isObj(v)) {
      if (v === cfg && isOff(v)) off = true;
      continue;
    }
    if (v === cfg && isOff(v)) off = true;
    take(v, false);
    if ('host' in v) {
      const g = v.host;
      if (isObj(g)) {
        if (isOff(g)) off = true;
        take(g, true);
      } else if (isOff(g)) off = true;
    }
  }
  return off ? null : c;
}

const seen = new WeakSet();

function disarm() {
  dropLoad();
  Object.assign(SH, {
    on: false,
    live: true,
    cfg: {},
    S: null,
    info: {},
    hooks: {},
    toggles: [],
    lens: null,
    watch2: null,
    cut: null,
  });
}

export function early(S, cfg) {
  try {
    if (!isScene(S)) return null;
    if (SH.on && SH.S === S) return SH.info;
    seen.add(S);
    disarm();
    const o = S.opts;
    if (o.clay || o.preview || typeof GPUBufferUsage === 'undefined' || !(globalThis.navigator && navigator.gpu))
      return null;
    const c = settings(S, cfg);
    if (!c) return null;
    Object.assign(SH, { on: true, live: true, cfg: c, S, info: {} });
    startLoad(S);
    if (c.upload) armUpload();
    armPost();
    armSet();
    armFire();
    armGlow();
    armVol();
    armSend();
    SH.watch2 = /^(k-live-prep|resolve|vol|comp|light-air|unpackF|unpackS|prep|light|support)$/;
    return SH.info;
  } catch (e) {
    console.warn('speed host: left off', e);
    try {
      disarm();
    } catch (e2) {
      /* off */
    }
    return null;
  }
}

export async function world(a, b) {
  const S = isScene(a) ? a : isScene(b) ? b : null;
  if (!S) return undefined;
  if (!seen.has(S)) early(S, S === a ? b : a);
  const info = S.speed && S.speed.info;
  if (SH.on && SH.S === S && isObj(info) && info.host === undefined) info.host = SH.info;
  return undefined;
}

export function toggle(S, on) {
  if (typeof S === 'boolean' || typeof S === 'number') on = S;
  SH.live = on === undefined ? !SH.live : !!on;
  for (const f of SH.toggles)
    try {
      f(SH.live);
    } catch (e) {
      console.warn('speed host: toggle', e);
    }
  return SH.live;
}
