import { collectSuns, sunDir } from './suns.js';
import { buildFlight, shotKit } from './shots.js';
const arr = (v) =>
  Array.isArray(v) || ArrayBuffer.isView(v)
    ? Array.from(v)
    : v && typeof v === 'object'
      ? [v.x, v.y, v.z].filter((x) => x !== undefined)
      : v;

export async function normalizeLayout(mod, opts = {}, look = {}) {
  let src = mod;
  for (const k of ['init', 'load', 'ready', 'setup'])
    if (typeof mod[k] === 'function') {
      const r = await mod[k]();
      if (r && r.height) src = { ...mod, ...r };
      break;
    }
  if (!src.height && src.default)
    src = typeof src.default === 'function' ? await src.default() : { ...src, ...src.default };
  if (typeof src.height !== 'function') throw new Error('layout must export height(x, z)');
  const L = { ...src, ...(look.layout ? look.layout(src) || {} : {}) };
  const b = L.bounds;
  if (Array.isArray(b)) L.bounds = { minX: b[0], minZ: b[1], maxX: b[2], maxZ: b[3] };
  L.cover ||= () => ({ rock: 1 });
  L.buildings ||= [];
  L.jetties ||= [];
  L.props ||= [];
  let sun = L.sun || {};
  if (Array.isArray(sun)) sun = { dir: sun };
  L.sun = { ...sun, dir: sunDir(look.sun) || sunDir(sun) || sunDir([0.5, 0.7, 0.5]) };
  const w = L.wind || {};
  L.wind = { ...w, dir: arr(w.dir || [1, 0]), speed: w.speed ?? 5 };
  if (L.wind.dir.length === 3) L.wind.dir = [L.wind.dir[0], L.wind.dir[2]];
  L.duration = +(L.duration || 30);
  const cam = (c, name) =>
    c && {
      ...c,
      position: arr(c.position),
      target: arr(c.target),
      fovY: c.fovY ?? 50,
      ...(name && { view: name, viewName: name }),
    };
  let views = L.views || {};
  if (Array.isArray(views)) views = Object.fromEntries(views.map((v, i) => [v.id || v.name || 'v' + (i + 1), v]));
  L.views = {};
  for (const k in views) {
    const v = cam({ ...views[k], ...(look.cameras?.[k] || {}) }, k);
    if (Array.isArray(v.aspect)) v.aspect = v.aspect[0] / v.aspect[1];
    L.views[k] = v;
  }
  for (const k in look.viewSunDefaults || {}) {
    const v = L.views[k];
    if (v && (v.sun ?? v.sunDir ?? v.sunPreset) == null) v.sun = look.viewSunDefaults[k];
  }
  for (const k in look.viewSuns || {}) if (L.views[k]) L.views[k].sun = look.viewSuns[k];
  const raw = L.suns || L.sunPresets || {};
  const named = Array.isArray(raw) ? Object.fromEntries(raw.map((s, i) => [s.name || s.id || 's' + (i + 1), s])) : raw;
  L.sunWarnings = [];
  const off = opts.viewSuns === false || opts.viewSuns === '0' || opts.viewSuns === 'false';
  if (off)
    for (const k in L.views) {
      delete L.views[k].sun;
      delete L.views[k].sunDir;
      delete L.views[k].sunPreset;
    }
  L.suns = collectSuns(L.sun, { ...named, ...(look.suns || {}) }, L.views, { warn: (m) => L.sunWarnings.push(m) });
  L.startSun = 'default';
  L.pinSun = false;
  if (opts.sun) {
    const o = String(opts.sun),
      p =
        L.suns.find((s) => s.name === o) ||
        (L.views[o] && (L.suns.find((s) => s.name === L.views[o].sun?.name) || L.suns[0]));
    if (p) {
      L.startSun = p.name;
      L.pinSun = !opts.sunStart;
    } else if (sunDir(opts.sun)) {
      for (const k in L.views) delete L.views[k].sun;
      L.suns = collectSuns(sunDir(opts.sun), {}, L.views);
      L.pinSun = true;
    } else if (!opts.sunStart)
      L.sunWarnings.push(`unknown sun '${o}'; presets: ${L.suns.map((s) => s.name).join(', ')}`);
  }
  const st = L.suns.find((s) => s.name === L.startSun);
  L.sun = { ...L.sun, dir: st.dir.slice(), azimuth: st.azimuth, elevation: st.elevation };
  const keep = opts.flight === 'layout' || opts.flight === 'original' || opts.shots === false;
  let edit = null;
  if (!keep && !look.flight && (opts.shots || look.shots)) {
    try {
      const src = opts.shots || look.shots,
        specs = typeof src === 'function' ? src(shotKit(L)) : src;
      if (specs?.length) edit = buildFlight(specs, L);
    } catch (e) {
      L.sunWarnings.push(`shots ignored: ${e.message}`);
    }
  }
  if (edit) {
    const { settle, ...pub } = edit;
    L.layoutFlight = L.flight;
    Object.assign(L, pub);
    L.settleFlight = settle;
    L.edited = true;
    if (L.default && typeof L.default === 'object') L.default = { ...L.default, ...pub };
  } else if (L.cuts?.length && !L.shotAt) {
    const edges = [0, ...L.cuts.filter((c) => c > 0 && c < L.duration).sort((a, b) => a - b), L.duration],
      f0 = L.flight;
    const list = edges.slice(1).map((t1, index) => {
      const t0 = edges[index],
        mid = f0((t0 + t1) / 2);
      return {
        name: L.shots?.[index]?.name || `shot${index + 1}`,
        index,
        t0,
        t1,
        cut: true,
        from: f0(t0),
        mid,
        to: f0(t1 - 1e-3),
        lodEye: arr(mid.position),
      };
    });
    L.shots = list;
    L.shotAt = (t) => list.findLast((s) => t >= s.t0) || list[0];
  }
  const fl = look.flight || L.flight;
  const first = Object.values(L.views)[0] || { position: [0, 50, 100], target: [0, 0, 0], fovY: 50 };
  L.flight =
    typeof fl === 'function'
      ? (t) => {
          const c = cam(fl(Math.min(Math.max(t, 0), L.duration)));
          if (c) {
            delete c.sun;
            delete c.viewName;
          }
          return c;
        }
      : () => {
          const { sun: _, viewName: __, ...c } = first;
          return c;
        };
  L.cuts = (L.cuts || []).filter((c) => typeof c === 'number' && c > 0 && c < L.duration).sort((a, b) => a - b);
  return L;
}

export function surfaceLayout(L, T) {
  if (!T.published && !T.coverPublished) return L;
  const S = { ...L, baseHeight: L.height, baseLayout: L };
  if (T.coverPublished) S.cover = (x, z, out = {}) => (T.inside(x, z) ? T.cover(x, z, out) : L.cover(x, z, out));
  if (!T.published) return S;
  S.height = (x, z) => (T.inside(x, z) ? T.height(x, z) : L.height(x, z));
  S.normal = (x, z, e = 1) => {
    const a = S.height(x - e, z) - S.height(x + e, z),
      b = S.height(x, z - e) - S.height(x, z + e),
      l = Math.hypot(a, 2 * e, b);
    return [a / l, (2 * e) / l, b / l];
  };
  const lift = (list) =>
    list &&
    list.map((o) =>
      typeof o.y === 'number' && !/afloat/.test(o.kind || '') ? { ...o, y: o.y + T.offsetAt(o.x, o.z) } : o,
    );
  for (const k of ['trees', 'shrubs', 'props']) if (L[k]) S[k] = lift(L[k]);
  if (L.grid?.height && L.grid.n) {
    const g = L.grid,
      H = new Float32Array(g.n * g.n);
    for (let j = 0; j < g.n; j++)
      for (let i = 0; i < g.n; i++) H[j * g.n + i] = S.height(g.minX + i * g.cell, g.minZ + j * g.cell);
    S.grid = { ...g, height: H };
  }
  if (L.default && typeof L.default === 'object') S.default = S;
  return S;
}
