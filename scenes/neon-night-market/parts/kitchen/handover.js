import { burnerFit, span } from './station.js';

const off = (v) => v === 0 || v === false || v === '0' || v === 'off' || v === 'none';
const MODES = {
  full: 'full',
  all: 'full',
  1: 'full',
  true: 'full',
  burner: 'burner',
  split: 'burner',
  none: 'none',
  0: 'none',
  false: 'none',
};
function norm(v) {
  if (v === undefined || v === null) return null;
  const o = typeof v === 'object' ? { ...v } : { mode: v },
    m = MODES[String(o.mode ?? 'burner')];
  return m ? { ...o, mode: m } : null;
}

export async function chooseStation(S, U) {
  const o = S.opts || {};
  let c =
    norm(U.station) ||
    (U.noStation ? { mode: 'none', legacy: 1 } : null) ||
    norm(o.kitchenStation) ||
    norm(S.kitchenStation);
  if (c) return { from: 'opts', ...c };
  let T = [];
  try {
    T = (await import('../index.js')).tracks(S);
  } catch (e) {
    T = [];
  }
  let list = '';
  try {
    const r = await fetch(new URL('../index.js', import.meta.url));
    if (r.ok) list = await r.text();
  } catch (e) {
    list = '';
  }
  const named = {};
  for (const m of list.matchAll(/import\s*\*\s*as\s+(\w+)\s+from\s*['"]([^'"]+)['"]/g))
    named[m[1]] = new URL(m[2], new URL('../index.js', import.meta.url)).href;
  for (const t of T) {
    let v;
    try {
      v = t.kitchenStation;
    } catch (e) {
      v = null;
    }
    if (v === undefined) continue;
    let who = 'track';
    for (const n in named)
      if (n !== 'kitchen')
        try {
          if ((await import(named[n])) === t) {
            who = n;
            break;
          }
        } catch (e) {
          /* skip */
        }
    if (off(o[who])) continue;
    try {
      if (typeof v === 'function') v = v(S);
    } catch (e) {
      v = null;
    }
    if ((c = norm(v))) return { from: who, ...c };
  }
  for (const n of ['stall', 'stall2']) {
    if (!named[n] || off(o[n])) continue;
    try {
      const t = await import(named[n]);
      if (T.includes(t) && Object.keys(t).length) return { from: n, mode: 'burner' };
    } catch (e) {}
  }
  return { from: 'default', mode: (o.skip || []).includes('set') ? 'none' : 'full' };
}

export function stationInfo(S, K, c) {
  const B = K.drive.burner,
    cn = S.layout?.stall?.counter || { x0: -1.25, x1: -0.6, z0: -5.6, z1: -0.6, y: 0.9 };
  const info = {
    ...c,
    mode: c.mode,
    from: c.from,
    span: span(B, cn),
    fwd: K.drive.fwd,
    burner: burnerFit(B, Number.isFinite(c.deck) ? c.deck : cn.y + 0.004),
    set(v) {
      const q = norm(v);
      if (!q) return info;
      Object.assign(info, q, { from: 'set' });
      info.burner = burnerFit(B, Number.isFinite(info.deck) ? info.deck : cn.y + 0.004);
      return info;
    },
  };
  return info;
}
