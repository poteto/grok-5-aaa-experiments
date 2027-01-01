//
//
//
import { SETTINGS } from './registry.js';

const G = globalThis;
const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const off = (v) =>
  v === false ||
  v === 0 ||
  v === 'off' ||
  v === 'false' ||
  (obj(v) && (v.on === false || v.dense === false || v.off === true || v.enabled === false));

/*                                                                                            */
export function denseSwitch() {
  if (G.__dense) return G.__dense;
  const c = (G.__cfg ||= {});
  const asked = [c.lod, c.dense, c.outside?.dense, c.outside?.lod, c.config?.lod].filter(
    (v) => v !== undefined && v !== null,
  );
  const on = asked.length ? !asked.some(off) : !off(SETTINGS?.dense);
  const R = G[Symbol.for('of.lod')];
  const opts = { ...(obj(SETTINGS?.dense) ? SETTINGS.dense : {}), ...Object.assign({}, ...asked.filter(obj)) };
  if (!on) {
    //
    c.lod = false;
    c.dense = false;
    if (R?.cfg) R.cfg.on = false;
  } else if (Object.keys(opts).length && R?.cfg) {
    for (const k of ['error', 'force', 'debug', 'cover', 'views', 'shotError', 'zoom'])
      if (opts[k] !== undefined) R.cfg[k] = opts[k];
    if (opts.teams) R.cfg.teams = { ...R.cfg.teams, ...opts.teams };
    for (const k in opts.budget || {})
      R.cfg.budget = { ...R.cfg.budget, [k]: { ...R.cfg.budget?.[k], ...opts.budget[k] } };
  }
  if (on && Object.keys(opts).length && c.lod === undefined) c.lod = opts;
  //
  const fs0 = c.formStrength ?? c.outside?.formStrength ?? c.outside?.parts?.formStrength ?? SETTINGS?.formStrength,
    strength = fs0 != null && fs0 !== '' && Number.isFinite(+fs0) ? +fs0 : 1;
  return (G.__dense = { on, live: !!(R || G.__lod), cfg: opts, strength });
}
denseSwitch();

const HOOKS = ['attachDense', 'afterBuild', 'dense', 'densify', 'attach', 'dress', 'apply', 'build', 'install'];
/*                                                                    */
function takesCtx(f, strict) {
  const m = /^[^(=]*\(\s*([A-Za-z_$][\w$]*|\{)?|^([A-Za-z_$][\w$]*)\s*=>/.exec(String(f).replace(/^async\s+/, ''));
  const a = m && (m[1] || m[2]);
  if (!a) return false;
  if (/^(ctx|context|C|S|stage|scene|shot|host|content|world|W|X|env|cx|st)$/.test(a)) return true;
  return (
    !strict &&
    !/^(model|m|mdl|mesh|part|p|body|b|name|n|id|item|it|suit|geo|g|geom|unit|u|buf|data|d|o|opt|opts|options|cfg|src|base|cage|info|t|tool|prop|bag|glove|G|K|M|P|B|T|R|\{)$/.test(
      a,
    ) &&
    f.length <= 2
  );
}
/*                                                                                         */
export function denseHook(m, kit) {
  if (!m) return null;
  const q = obj(m.default) ? { ...m, ...m.default } : m;
  if (q.hostHook === false) return null;
  for (const k of kit ? HOOKS : ['attachDense', 'densify', 'afterBuild']) {
    const f = q[k];
    if (typeof f !== 'function') continue;
    //
    if (
      kit && (k === 'attachDense' || k === 'afterBuild')
        ? takesCtx(f, false) || /^[^(]*\(\s*(c|s|x)\b/.test(String(f))
        : takesCtx(f, !kit || !['dense', 'densify', 'attach', 'build'].includes(k))
    )
      return f.bind(q);
  }
  if (kit && typeof m.default === 'function' && takesCtx(m.default, false)) return m.default;
  return null;
}
export const isDenseName = (k) => /^bag(\/|$)/.test(k) || /(^|[-_])(lod|dense)|(lod|dense)([-_]|$)/i.test(k);
