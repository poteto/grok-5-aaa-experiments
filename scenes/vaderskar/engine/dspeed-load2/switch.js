import { CONFIG } from './config.js';

export function switches(options) {
  const on = {};
  for (const k in CONFIG.changes) on[k] = !!CONFIG.changes[k].on;
  let all = true;
  const apply = (v) => {
    if (v === undefined || v === null || v === '') return;
    if (v === false || v === 0 || v === '0' || v === 'off' || v === 'false') {
      all = false;
      return;
    }
    if (v === true || v === '1' || v === 'on') {
      all = true;
      return;
    }
    if (typeof v === 'string') {
      for (const t of v.split(',')) {
        const m = /^([-+]?)([\w.-]+)$/.exec(t.trim());
        if (!m) continue;
        const val = m[1] !== '-';
        for (const k in CONFIG.changes)
          if (k === m[2] || CONFIG.changes[k].tier === m[2] || CONFIG.changes[k].group === m[2] || m[2] === 'all')
            on[k] = val;
      }
      return;
    }
    if (typeof v === 'object')
      for (const k in v)
        for (const c in CONFIG.changes)
          if (c === k || CONFIG.changes[c].tier === k || CONFIG.changes[c].group === k) on[c] = !!v[k];
  };
  try {
    if (globalThis.location?.search) {
      const q = new URLSearchParams(location.search);
      apply(q.get('dspeed'));
      apply(q.get('dspeedLoad'));
      apply(q.get('dspeedLoad2'));
    }
  } catch {}
  apply(options?.dspeed);
  apply(options?.dspeedLoad);
  if (!all) for (const k in on) on[k] = false;
  on.__live = all;
  return on;
}
