const G = (globalThis.__lod ||= { cfg: null, parts: {}, S: null });

export const COLORS = [
  [0.9, 0.1, 0.1],
  [1.0, 0.5, 0.05],
  [0.95, 0.9, 0.1],
  [0.2, 0.8, 0.2],
  [0.1, 0.75, 0.8],
  [0.15, 0.35, 0.95],
  [0.6, 0.25, 0.9],
  [0.6, 0.6, 0.6],
];
export const color = (level) => COLORS[Math.max(0, Math.min(COLORS.length - 1, level | 0))];
export const COLORS_WGSL = `fn lodColor(l: u32) -> vec3f { var c = array<vec3f, 8>(${COLORS.map((c) => `vec3f(${c.map((v) => v.toFixed(2)).join(', ')})`).join(', ')}); return c[min(l, 7u)]; }`;

const off = (v) => v === 0 || v === false || v === '0' || v === 'off' || v === 'none';
const norm = (v, base) => {
  const o = { ...base };
  if (v === undefined || v === null || v === true || v === 'on') return o;
  if (off(v)) {
    o.on = false;
    return o;
  }
  if (typeof v === 'number' || (typeof v === 'string' && +v > 0)) {
    if (+v > 0) o.err = +v;
    return o;
  }
  if (v === 'max') {
    o.pin = 0;
    return o;
  }
  if (v === 'debug') {
    o.debug = true;
    return o;
  }
  if (typeof v !== 'object') return o;
  if (off(v.on) || v.off) o.on = false;
  if (+v.err > 0) o.err = +v.err;
  if (+v.shadow > 0) o.shadow = +v.shadow;
  if (v.gain !== undefined && +v.gain >= 0) o.gain = +v.gain;
  if (v.debug !== undefined) o.debug = !off(v.debug);
  if (v.pin !== undefined)
    o.pin =
      v.pin === 'max' || v.pin === 'dense' || v.pin === true
        ? 0
        : Number.isFinite(+v.pin) && v.pin !== null && v.pin !== false
          ? Math.max(0, +v.pin | 0)
          : -1;
  return o;
};
const BASE = { on: true, err: 1, shadow: 3, gain: 1, debug: false, pin: -1 };

function read(S) {
  if (G.S !== S || !G.cfg) {
    G.S = S;
    G.raw = S && S.opts ? S.opts.lod : undefined;
    G.cfg = norm(G.raw, BASE);
    G.over = {};
    G.cache = {};
  }
}

export function cfg(S, area = '') {
  read(S);
  let c = G.cache[area];
  if (c) return c;
  const P = (G.raw && typeof G.raw === 'object' && G.raw.parts) || {};
  c = norm(P[area], G.cfg);
  if (!G.cfg.on) c.on = false;
  c = norm(G.over[''], c);
  c = norm(G.over[area], c);
  c.shadow *= c.err;
  return (G.cache[area] = c);
}

export function set(S, v, area = '') {
  read(S);
  if (v === null) delete G.over[area];
  else G.over[area] = typeof v === 'object' ? { ...(G.over[area] || {}), ...v } : v;
  G.cache = {};
}

export const scale = (fovY, height) => height / (2 * Math.tan(fovY / 2));

export const px = (e, d, k) => (e * k) / Math.max(d, 1e-3);

export const footprint = (d, k) => Math.max(d, 1e-3) / k;

export function pick(errors, d, k, c, limit = c.err) {
  if (c.pin >= 0) return Math.min(c.pin, errors.length - 1);
  let l = 0;
  while (l + 1 < errors.length && px(errors[l + 1], d, k) <= limit) l++;
  return l;
}

export function pickShadow(errors, texel, c) {
  if (c.pin >= 0) return Math.min(c.pin, errors.length - 1);
  let l = 0;
  while (l + 1 < errors.length && errors[l + 1] / texel <= c.shadow) l++;
  return l;
}

export function report(area, fn) {
  G.parts[area] = fn;
}
export async function collect() {
  const out = { source: 0, drawn: 0, base: 0, mb: 0, ms: 0, loadMs: 0, areas: {} };
  for (const k of Object.keys(G.parts)) {
    let r;
    try {
      r = await G.parts[k]();
    } catch (e) {
      r = { error: String(e) };
    }
    out.areas[k] = r;
    for (const f of ['source', 'drawn', 'base', 'mb', 'ms', 'loadMs']) out[f] += +r[f] || 0;
  }
  return out;
}
G.api = { cfg, set, collect, report };
