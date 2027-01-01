// Stored results of crew setup: body and gear meshes, solved grips, simulated lines.
import { CFG } from './cfg.js';
import { fetchPack, pack, expand } from './codec.js';
const G = globalThis,
  opt = G.__jfOpt || {};
export const S = { rec: null, data: null, hits: 0, miss: 0, used: new Set() };
const inWorker = typeof document === 'undefined' && !globalThis.__joinHost;
if (G.__fmRec) {
  S.rec = {};
  G.__fmRec.setup = S.rec;
} else if (
  CFG.setup &&
  !opt.off &&
  !opt.nomotion &&
  !opt.nosetup &&
  !inWorker &&
  !(G.__cfg && Object.keys(G.__cfg).length) &&
  !G.__lightBake
) {
  try {
    S.data = expand(await fetchPack(new URL('setup.bin', import.meta.url).href));
  } catch (e) {
    console.warn('join-fast: ' + e.message);
  }
}
const stats = () => ((G.__fast ||= {}).motion ||= {});

/** The stored value for `key`, or undefined. */
export function get(key) {
  if (!S.data) return undefined;
  const v = S.data[key];
  const st = stats();
  if (v === undefined) {
    st.setupMiss = (st.setupMiss || 0) + 1;
    return undefined;
  }
  st.setupHits = (st.setupHits || 0) + 1;
  return v;
}
export const peek = (key) => S.data?.[key];
export const recording = () => !!S.rec;
export function put(key, v, ms = 0) {
  if (!S.rec) return;
  try {
    const b = pack(v),
      o = S.rec[key];
    if (o) {
      if (o.b && (o.b.length !== b.length || o.b.some((x, i) => x !== b[i]))) S.rec[key] = { ms, bad: 'ambiguous' };
      return;
    }
    S.rec[key] = { ms, b };
  } catch (e) {
    S.rec[key] = { ms, bad: String(e.message) };
  }
}
/** value = make(), remembered under key. */
export function memo(key, make) {
  if (S.rec) {
    const t = performance.now(),
      v = make();
    put(key, v, performance.now() - t);
    return v;
  }
  const v = get(key);
  return v === undefined ? make() : v;
}
export const on = () => !!(S.rec || S.data);
export function drop() {
  S.data = null;
}
export const has = (key) => !!S.rec?.[key];
const kept = new Map();
/** Like get, counting each key once. */
export function once(key) {
  if (!kept.has(key)) kept.set(key, get(key));
  return kept.get(key);
}
/** Work only a live pose needs waits until one is asked for. */
export const lazy = () => !!S.data?.lazy;
