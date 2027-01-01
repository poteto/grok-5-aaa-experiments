//
//
//
import * as REG from './registry.js';
import { L } from '../layout.js';
const STANDIN = { lock: () => import('./standin/shots/lock.js'), close: () => import('./standin/shots/close.js') };
const cache = new Map();
const load = (k, f) => {
  if (!cache.has(k)) cache.set(k, Promise.resolve().then(f));
  return cache.get(k);
};
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const report = (where, e) => {
  console.warn(`[astro] ${where} failed:`, e?.stack || e);
  globalThis.__outside?.errors?.push(`${where}: ${e?.stack || e}`);
};

/*                                                 */
export const hookOf = (shot) =>
  REG.HOOKS?.[shot] ? load('own:' + shot, REG.HOOKS[shot]).catch(() => null) : Promise.resolve(null);

/*                                                        */
export function shape(r, shot, ACTS) {
  if (!r || typeof r !== 'object') return null;
  const cast = { ...(r.cast || {}) };
  for (const id of ['A', 'B', 'C']) if (!cast[id] && r[id]?.sample) cast[id] = r[id];
  for (const id in cast) {
    if (!cast[id] || cast[id].absent) delete cast[id];
    else if (typeof cast[id] === 'function') cast[id] = { sample: cast[id] };
  }
  const ids = Object.keys(cast);
  if (!ids.length) return null;
  if (ids.some((id) => typeof cast[id].sample !== 'function')) throw new Error('every cast member needs sample(t)');
  const table = (v) =>
    typeof v === 'function' ? v(shot) : v && !Array.isArray(v) && typeof v === 'object' && v[shot] ? v[shot] : v;
  const soft = (v) => (v == null ? [] : ACTS?.softOf ? ACTS.softOf(v, shot) : list(table(v)));
  const contacts = [...soft(r.contacts), ...soft(r.softContacts)],
    events = list(r.events).slice();
  const props =
    r.props &&
    typeof r.props === 'object' &&
    !Array.isArray(r.props) &&
    !r.props.model &&
    !r.props.models &&
    !r.props.add &&
    !r.props.movers &&
    !r.props.statics
      ? Object.values(r.props)
      : list(r.props).slice();
  const holds = list(table(r.holds)).concat(list(table(r.contacts)).filter((c) => c && !contacts.includes(c)));
  for (const id of ids) {
    const p = cast[id];
    for (const c of [...soft(p.contacts), ...soft(p.softContacts)]) if (!contacts.includes(c)) contacts.push(c);
    for (const c of list(p.contacts)) if (c && typeof c.hand === 'number') holds.push({ ...c, who: id });
    if (!r.events && p.events) events.push(...p.events);
    if (p.props) props.push(...list(p.props));
  }
  const out = { ...r, cast, events: events.sort((a, b) => a.t - b.t), contacts, props, holds, hook: shot };
  delete out.softContacts;
  delete out.A;
  delete out.B;
  delete out.C;
  if (out.footYaw == null && cast.B?.footYaw != null) out.footYaw = cast.B.footYaw;
  return out;
}

/*                                                                                                              */
function stowFrom(r, m) {
  for (const k of ['recess', 'lockFoot'])
    if (r[k] == null) {
      const v = m[k] ?? m.default?.[k];
      if (v === false || (v && typeof v === 'object')) r[k] = v;
    }
}

/*                                                                                                              */
function timed(shot, G, cfg) {
  const d = cfg?.duration || G?.ctx?.duration || L.shots?.[shot] || G?.duration || 5;
  if (G && typeof G === 'object') {
    G.duration = d;
    G.dur = d;
  }
  return { ...(globalThis.__cfg?.alt === 'duller' ? { alt: 'duller' } : {}), ...cfg, duration: d, dur: d };
}

/*                                                                              */
export async function hooked(shot, G, E, cfg, ACTS) {
  if (cfg?.hooks === false || cfg?.solo) return null;
  const c = { ...timed(shot, G, cfg), shot, energy: E };
  if (REG.HOOKS?.[shot] && !cfg?.standinOnly)
    try {
      const m = await load('own:' + shot, REG.HOOKS[shot]),
        f =
          m.perform ||
          m.default?.perform ||
          (typeof m.default === 'function' ? m.default : null) ||
          m.forShot ||
          m.build;
      if (typeof f !== 'function') throw new Error('exports no perform(G, E, cfg)');
      if (cfg?.crew2 !== false && ACTS?.loadCrew2) await ACTS.loadCrew2().catch(() => null);
      const r = shape(await f(G, E, c), shot, ACTS);
      if (r) {
        for (const k of ['proposedCamera', 'proposedSun']) {
          const v = r[k] ?? m[k] ?? m.default?.[k];
          if (v != null) r[k] = v;
        }
        stowFrom(r, m);
        return r;
      }
    } catch (e) {
      report(`${shot}/astro: outside/astro/shots/${shot}`, e);
    }
  if (STANDIN[shot])
    try {
      const m = await load('standin:' + shot, STANDIN[shot]);
      const r = shape(await m.perform(G, E, c), shot, ACTS);
      if (r) r.standinShot = true;
      return r;
    } catch (e) {
      console.warn(`[astro] stand-in for ${shot} failed:`, e?.stack || e);
    }
  return null;
}

/*                                                                                                                   */
export async function native(shot, G, E, cfg, ACTS, own) {
  cfg = timed(shot, G, cfg);
  if (cfg?.hooks === false || cfg?.solo) return own();
  const has = !!REG.HOOKS?.[shot],
    where = `${shot}/astro: outside/astro/shots/${shot}`;
  if (!has) return (STANDIN[shot] && (await hooked(shot, G, E, cfg, ACTS))) || own();
  const mine = ['wide', 'work', 'work-2'].includes(shot);
  //
  if (typeof ACTS?.shotFrom === 'function') {
    if (cfg?.crew2 !== false && ACTS.loadCrew2) await ACTS.loadCrew2().catch(() => null);
    const m = await hookOf(shot);
    let r = null;
    if (m && (m.perform || m.default?.perform || typeof m.default === 'function'))
      try {
        r = await ACTS.shotFrom(shot, G, E, { ...cfg, energy: E, shots: true });
      } catch (e) {
        report(where, e);
      }
    if (r?.supplied && Object.keys(r.cast || {}).length) {
      const contacts = [...(r.contacts || [])];
      for (const v of [r.softContacts, ...Object.values(r.cast).map((p) => p.contacts)])
        for (const c of ACTS.softOf?.(v, shot) || []) if (!contacts.includes(c)) contacts.push(c);
      const out = { ...r, contacts, hook: r.hook || shot };
      for (const k of ['proposedCamera', 'proposedSun']) {
        const v = r[k] ?? m[k] ?? m.default?.[k];
        if (v != null) out[k] = v;
      }
      stowFrom(out, m);
      if (out.footYaw == null && r.cast.B?.footYaw != null) out.footYaw = r.cast.B.footYaw;
      //
      const more = {};
      for (const k of ['movers', 'statics', 'lights', 'effects'])
        if (Array.isArray(r[k]) && r[k].length) more[k] = r[k];
      if (Object.keys(more).length) out.props = [...(r.props || []), more];
      if (r.focus?.center && !r.proposedFocus) out.proposedFocus = r.focus;
      return out;
    }
    if (m && (m.perform || m.default?.perform || typeof m.default === 'function')) {
      report(where, 'gave no performance (see the [astro] warning)');
      return (await hooked(shot, G, E, { ...cfg, standinOnly: true }, ACTS)) || own();
    }
    return (await hooked(shot, G, E, cfg, ACTS)) || own();
  }
  let r = null;
  try {
    r = await own();
  } catch (e) {
    report(where, e);
  }
  //
  const fell = !r || (STANDIN[shot] && r.cast?.A && (r.events || []).some((e) => /shove|glide/i.test(e.what || '')));
  if (fell) {
    if (r) report(where, 'the astronaut fell back to `work`');
    return (await hooked(shot, G, E, cfg, ACTS)) || r || own();
  }
  if (mine) return (await hooked(shot, G, E, cfg, ACTS)) || r;
  return { ...r, hook: r.hook || shot };
}
