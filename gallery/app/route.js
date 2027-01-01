const decode = (s) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return '';
  }
};
const timeOf = (q) => {
  const asked = q.get('t');
  const t = asked && asked.trim() ? Number(asked) : NaN;
  if (!Number.isFinite(t) || t < 0) return { t: undefined, tText: '' };
  return { t, tText: /^\d+(\.\d+)?$/.test(asked) ? asked : String(t) };
};

// Shared links depend on these ids, so they stay as they are.
export const LINK_MODES = [
  'wireframe',
  'clay',
  'lighting',
  'albedo',
  'bounce',
  'normals',
  'depth',
  'lod',
  'density',
  'overdraw',
  'colliders',
  'reflections',
];
const ALSO = {
  'lighting-only': 'lighting',
  'surface-color': 'albedo',
  'bounced-light': 'bounce',
  'indirect-light': 'bounce',
  'level-of-detail': 'lod',
  'triangle-size': 'lod',
  'triangle-density': 'density',
  'collision-shapes': 'colliders',
};
export function linkMode(v) {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (LINK_MODES.includes(s)) return s;
  return Object.prototype.hasOwnProperty.call(ALSO, s) ? ALSO[s] : '';
}

let warm = null;

export function parseRoute() {
  const q = new URLSearchParams(location.search);
  if (q.get('warm') === '0' || q.get('warm') === '1') warm = q.get('warm');
  const m = /^\/scene\/([^/]+)\/?$/.exec(location.pathname);
  return { slug: m ? decode(m[1]) || null : null, ...timeOf(q), mode: linkMode(q.get('mode')) };
}
parseRoute();

export const warmAsked = () => warm;

function query(t, mode) {
  const q = [];
  if (t !== '' && t != null) q.push(`t=${t}`);
  if (linkMode(mode)) q.push(`mode=${linkMode(mode)}`);
  if (warm) q.push(`warm=${warm}`);
  return q.length ? `?${q.join('&')}` : '';
}

export const homeLink = () => `/${query('')}`;
export const sceneLink = (slug, t = '', mode = '') =>
  `/scene/${encodeURIComponent(slug)}${query(typeof t === 'number' ? (t > 0 ? +t.toFixed(2) : '') : t, mode)}`;
