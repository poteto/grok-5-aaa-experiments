import { LOOK } from './state.js';
import { mergedTune } from './core/teams.js';
export const DEV = mergedTune();
export function tuneTarget(engine, path) {
  if (path === 'look') return (engine.look ||= { ...LOOK });
  if (path === 'post') return engine.post.settings;
  if (path === 'lens') return engine.post.lens.s;
  if (path === 'station') return engine.services.station?.look;
  if (path.startsWith('mods.')) {
    const m = engine.modules.find((q) => q.constructor.id === path.slice(5));
    return m && (m.look || m.params);
  }
  return null;
}
function assign(engine, path, o, vals, strict) {
  if (!vals) return;
  for (const k in vals) {
    if (strict && o && !(k in o)) (engine.unknownKnobs ||= []).push(path + '.' + k);
    if (o) o[k] = vals[k];
  }
}
export function applyLook(engine, d = DEV) {
  const strict = d === DEV;
  for (const g of ['look', 'post', 'station', 'lens']) {
    const o = tuneTarget(engine, g);
    assign(engine, g, o, d[g], strict);
  }
  for (const [id, v] of Object.entries(d.mods || {})) {
    const o = tuneTarget(engine, 'mods.' + id);
    assign(engine, 'mods.' + id, o, v, strict);
  }
  engine.envDirty = true;
  engine.invalidateHistory();
}
globalThis.ST2 = { DEV, applyLook };
