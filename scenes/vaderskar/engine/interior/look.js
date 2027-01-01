export const REPLACED = ['local', 'lift', 'contrast', 'bloom', 'highlights', 'saturation', 'clarity', 'vignette'];

const FALLBACK = {
  local: [0, 2],
  lift: [-0.5, 1.5],
  contrast: [0.5, 1.6],
  bloom: [0, 0.3],
  highlights: [0, 1.5],
  saturation: [0, 2],
  clarity: [-0.5, 0.8],
  vignette: [0, 1],
};
export const OWN = { exposure: [1, 64], exterior: [0, 5], warmth: [-1, 1], tint: [-1, 1], contact: [0, 1] };
export const DEFAULTS = { exposure: 1, exterior: 0, warmth: 0, tint: 0, contact: 0 };

export function ranges(defs = {}) {
  const r = { ...OWN };
  for (const k of REPLACED) {
    const d = defs['post.' + k];
    r[k] = d && Number.isFinite(d.min) && Number.isFinite(d.max) ? [d.min, d.max] : FALLBACK[k];
  }
  return r;
}

const num = (v) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? +v : NaN);

export function mergeLook(layers, R, defaults = DEFAULTS) {
  const out = { ...defaults };
  for (const l of layers) {
    if (!l || typeof l !== 'object') continue;
    for (const k in R) {
      const v = num(l[k]);
      if (Number.isFinite(v)) out[k] = Math.min(R[k][1], Math.max(R[k][0], v));
    }
  }
  return out;
}

export function postInputs(look, P, extra = {}) {
  const Q = { ...P };
  for (const k of REPLACED) if (look[k] !== undefined) Q['post.' + k] = look[k];
  return { P: Q, look: { ...extra, exposure: 1, warmth: look.warmth || 0, tint: look.tint || 0 } };
}

export const hideList = (h) =>
  h == null || h === false
    ? null
    : (Array.isArray(h) ? h : String(h).split(',')).map((s) => String(s).trim()).filter(Boolean);

export function lodMap(l, slots) {
  if (l == null || l === false) return null;
  const ok = (v) => (Number.isFinite(+v) && +v > 0 ? Math.min(4, Math.max(0.1, +v)) : null);
  const out = {};
  if (typeof l === 'object') {
    const all = ok(l.all ?? l['*']);
    if (all) for (const s of slots) out[s] = all;
    for (const k in l)
      if (k !== 'all' && k !== '*') {
        const v = ok(l[k]);
        if (v) out[k] = v;
      }
  } else {
    const v = ok(l);
    if (v) for (const s of slots) out[s] = v;
  }
  return Object.keys(out).length ? out : null;
}
