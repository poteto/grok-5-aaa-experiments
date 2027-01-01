import { DEFAULTS } from './speed/config.js';
import * as HOST from './speed/host/index.js';
import { makeSkip } from './speed/skip.js';
import { watchPipes } from './speed/guard.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isOff = (v) =>
  v === 0 ||
  v === false ||
  v === '0' ||
  v === 'off' ||
  v === 'none' ||
  (isObj(v) && (v.off === 1 || v.off === true || v.on === 0 || v.on === false));

const hostCfg = (cfg) => ({ host: cfg.host });

const seen = new WeakSet();
function arm(S) {
  if (!S || S.speed) return S && S.speed;
  if (!S.opts || !S.layout || !Array.isArray(S.movers) || seen.has(S)) return null;
  seen.add(S);
  const o = S.opts,
    u = o.speed;
  const sel = o.tracks ?? globalThis.process?.env?.TRACKS;
  if (sel !== undefined && sel !== null && !String(sel).split(',').includes('speed')) return null;
  if (isOff(u) || o.clay || o.preview || typeof GPUDevice === 'undefined') return null;
  const live = (S.prod && S.prod.quality === 'live') || /^(live|low|fast|realtime)$/i.test(String(o.quality || ''));
  const forced = u === 1 || u === true || u === '1' || u === 'on' || (isObj(u) && (u.on === 1 || u.on === true));
  if (!live && !forced) return null;
  const cfg = { ...DEFAULTS, ...(isObj(u) ? u : {}) };
  const hc = hostCfg(cfg);
  const st = (S.speed = { armed: true, on: true, cfg, info: {}, notes: [], span: 3 });
  if (cfg.plates) watchPipes();
  st.toggle = (on) => {
    st.on = !!on;
    if (HOST.toggle) HOST.toggle(S, st.on);
  };
  if (HOST.early) {
    try {
      const r = HOST.early(S, hc);
      if (r && typeof r === 'object' && !r.catch) st.info.host = r;
      if (r && r.catch) r.catch((e) => st.notes.push('early: ' + ((e && e.message) || e)));
    } catch (e) {
      st.notes.push('early: ' + ((e && e.message) || e));
      console.warn('speed: early skipped', e);
    }
  }
  return st;
}

export function dispatch(S) {
  try {
    arm(S);
  } catch (e) {
    console.warn('speed: off', e);
  }
}

const safe = async (st, what, f) => {
  try {
    return await f();
  } catch (e) {
    st.notes.push(`${what}: ${(e && e.message) || e}`);
    console.warn('speed: ' + what + ' skipped', e);
    return null;
  }
};

export async function world(S) {
  const st = arm(S);
  if (!st) return;
  if (st.cfg.skip) st.skip = makeSkip(S, st);
  const hc = hostCfg(st.cfg);
  if (HOST.world) await safe(st, 'world', () => HOST.world(S, hc));
}
