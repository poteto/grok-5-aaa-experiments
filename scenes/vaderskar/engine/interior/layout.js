import { buildFlight, shotKit } from '../shots.js';

export const AFTER = 'chapel';
const KINDS = ['establish', 'flight', 'approach', 'landing', 'perched', 'launch', 'action', 'other'];
const SUN_KEYS = ['sun', 'sunDir', 'sunPreset'];

export const isInterior = (p) =>
  !!p &&
  !p.standin &&
  (p.slot === 'interior' || p.name === 'interior' || /^interior[-_]/.test(p.name || '') || p.mod?.interior === true);
export const findInterior = (parts) => (parts || []).find(isInterior) || null;

const isOff = (v) => [false, 0, '0', 'false', 'off'].includes(v);
export const hostOff = (opts = {}) => isOff(opts.interiorHost);
export const hostConfig = (opts = {}, look = {}) => ({
  ...(look.interior || {}),
  ...(opts.interiorHost && typeof opts.interiorHost === 'object' ? opts.interiorHost : {}),
});

const vec = (v) => {
  if (!v) return null;
  const a =
    Array.isArray(v) || ArrayBuffer.isView(v)
      ? Array.from(v).slice(0, 3).map(Number)
      : typeof v === 'object'
        ? [v.x, v.y, v.z].map(Number)
        : null;
  return a && a.length === 3 && a.every(Number.isFinite) ? a : null;
};
const aspectOf = (a) => {
  if (Array.isArray(a)) a = a[0] / a[1];
  else if (typeof a === 'string') {
    const [x, y] = a.split(/[:/x]/).map(Number);
    a = y ? x / y : x;
  }
  return a > 0 && Number.isFinite(+a) ? +a : undefined;
};
const call = (v, ...a) => (typeof v === 'function' ? v(...a) : v);

export function cleanCam(c) {
  if (!c || typeof c !== 'object') return null;
  const position = vec(c.position ?? c.pos ?? c.eye),
    target = vec(c.target ?? c.lookAt ?? c.at);
  if (!position || !target) return null;
  const o = { ...c, position, target };
  for (const k of SUN_KEYS) delete o[k];
  if (o.fovY === undefined && Number.isFinite(o.fov)) o.fovY = o.fov;
  delete o.fov;
  if (o.aspect !== undefined) {
    const a = aspectOf(o.aspect);
    if (a) o.aspect = a;
    else delete o.aspect;
  }
  return o;
}

export function cleanViews(views, warn = () => {}) {
  const out = {};
  if (!views || typeof views !== 'object') return out;
  const list = Array.isArray(views)
    ? views.map((v, i) => [v?.name || v?.id || `interior-${i + 1}`, v])
    : Object.entries(views);
  for (const [k, v] of list) {
    const c = cleanCam(v);
    if (!c) {
      warn(`interior view '${k}' needs position and target`);
      continue;
    }
    out[k] = { ...c, fovY: c.fovY ?? 50 };
  }
  return out;
}

export function cleanShot(s, warn = () => {}) {
  if (!s || typeof s !== 'object') return null;
  const path = typeof s.camera === 'function' ? s.camera : typeof s.path === 'function' ? s.path : null;
  let from = cleanCam(s.from ?? s),
    to = s.to ? cleanCam(s.to) : null;
  if (path) {
    from = cleanCam(path(0));
    to = cleanCam(path(1));
  }
  if (!from || (s.to && !to)) {
    warn(`interior shot '${s.name || 'interior'}' needs from.position and from.target`);
    return null;
  }
  const dur = +(s.dur ?? s.duration ?? 5);
  if (!(dur > 0 && dur < 600)) {
    warn(`interior shot has an unusable duration`);
    return null;
  }
  const o = {
    ...s,
    name: String(s.name || 'interior'),
    dur,
    from,
    clear: s.clear ?? false,
    kind: KINDS.includes(s.kind) ? s.kind : 'other',
    minHeight: s.minHeight ?? -1e6,
  };
  if (to) o.to = to;
  else delete o.to;
  for (const k of [...SUN_KEYS, 'position', 'target', 'fovY', 'camera', 'path', 'duration']) delete o[k];
  if (!o.look && from.look) o.look = from.look;
  if (path) Object.defineProperty(o, 'pathFn', { value: path, enumerable: false });
  return o;
}

export function insertShot(specs, shot, after = AFTER) {
  const list = specs.slice();
  const i = list.findIndex((s) => s.name === shot.name);
  if (i >= 0) {
    const host = list[i],
      m = { ...shot, ...host, clear: host.clear ?? shot.clear, minHeight: host.minHeight ?? shot.minHeight };
    if (host.look || shot.look) m.look = { ...shot.look, ...host.look };
    if (shot.pathFn && !host.from) Object.defineProperty(m, 'pathFn', { value: shot.pathFn, enumerable: false });
    list[i] = m;
    return { list, shot: m };
  }
  const j = list.findIndex((s) => s.name === (shot.after || after));
  list.splice(j >= 0 ? j + 1 : list.length, 0, shot);
  return { list, shot };
}

const keepsFlight = (opts, look) =>
  opts.flight === 'layout' || opts.flight === 'original' || opts.shots === false || !!look.flight;

export const FLIGHT_KEYS = ['duration', 'flight', 'cuts', 'shots', 'shotAt', 'flightPath', 'clearance', 'edited'];

const wrapFlight = (fl, D) => (t) => {
  const c = fl(Math.min(Math.max(t, 0), D));
  if (!c) return c;
  const o = { ...c, position: Array.from(c.position), target: Array.from(c.target), fovY: c.fovY ?? 50 };
  delete o.sun;
  delete o.viewName;
  return o;
};

function buildWith(L, state, spec, warn) {
  if (state.noShot) return null;
  if (!spec) {
    const own = state.specs?.find((q) => q?.name === 'interior' && q.from);
    if (!own) return null;
    spec = { name: 'interior', from: own.from };
  }
  if (!state.specs?.length) {
    warn('interior shot ignored: this flight has no edited shots');
    return null;
  }
  let list = [];
  try {
    const v = call(spec, shotKit(L));
    list = (Array.isArray(v) ? v : [v])
      .map((q, i) => cleanShot(i && q && !q.name ? { ...q, name: `interior-${i + 1}` } : q, warn))
      .filter(Boolean);
  } catch (e) {
    warn(`interior shot ignored: ${e.message}`);
  }
  if (!list.length) return null;
  let specs = state.specs,
    after = state.after;
  const shots = [];
  for (const s of list) {
    const r = insertShot(specs, s, after);
    specs = r.list;
    shots.push(r.shot);
    after = r.shot.name;
  }
  const base = { ...L, clearance: state.clearance };
  const { settle, ...pub } = buildFlight(specs, base);
  if (state.settle) settle(...state.settle);
  if (shots.every((s) => s.clear === false) && L.clearance) pub.clearance = L.clearance;
  const out = { ...pub, edited: true, flight: wrapFlight(pub.flight, pub.duration) };
  const pubs = shots.map((shot) => {
    const P = out.shots.find((q) => q.name === shot.name);
    for (const k of ['hide', 'lod', 'cull', 'look']) if (shot[k] !== undefined) P[k] = shot[k];
    if (shot.pathFn) {
      const fl = out.flight,
        last = P === out.shots.at(-1),
        at = (u) => {
          const c = cleanCam(shot.pathFn(Math.min(1, Math.max(0, u)))) || shot.from;
          const o = {
            ...c,
            fovY: c.fovY ?? 50,
            aspect: 16 / 9,
            focusDistance:
              shot.focus ??
              c.focusDistance ??
              Math.hypot(c.target[0] - c.position[0], c.target[1] - c.position[1], c.target[2] - c.position[2]),
            shot: P.name,
            shotIndex: P.index,
          };
          if (shot.look) o.look = { ...shot.look, ...c.look };
          return o;
        };
      out.flight = (t) => (t >= P.t0 && (t < P.t1 || last) ? at((t - P.t0) / (P.t1 - P.t0)) : fl(t));
      Object.assign(P, { from: at(0), mid: at(0.5), to: at(1) });
      P.lodEye = shot.lodEye || P.mid.position;
      const { fps, stride, data } = out.flightPath;
      for (let i = Math.ceil(P.t0 * fps); i * stride < data.length && i / fps < P.t1; i++) {
        const c = out.flight(i / fps);
        data.splice(i * stride, 7, ...c.position, ...c.target, c.fovY);
      }
    }
    return P;
  });
  return { fields: out, shot: shots[0], pub: pubs[0], shots };
}

export const shotOf = (o) => (o && (o.shot || (Array.isArray(o.shots) ? o.shots : null))) || null;

function viewsWith(state, spec, warn) {
  let v = {};
  try {
    v = cleanViews(call(spec, shotKit(state.L)), warn);
  } catch (e) {
    warn(`interior views ignored: ${e.message}`);
  }
  const out = {};
  for (const k in v) {
    if (state.L.views[k] && !state.views.has(k)) {
      warn(`interior view '${k}' ignored: the layout has a view of that name`);
      continue;
    }
    const c = { ...v[k], ...(state.look.cameras?.[k] || {}), view: k, viewName: k };
    for (const s of SUN_KEYS) delete c[s];
    out[k] = c;
  }
  return out;
}

const placeholder = (s) => !!s && !s.from && !s.camera && !s.path;
const filled = (specs) =>
  Array.isArray(specs) && specs.some(placeholder) ? specs.filter((s) => !placeholder(s)) : specs;
function withoutPlaceholders(normalize, raw, opts, look) {
  const src = opts.shots || look.shots;
  if (typeof src === 'function') {
    const f = (kit) => filled(src(kit));
    return opts.shots ? normalize(raw, { ...opts, shots: f }, look) : normalize(raw, opts, { ...look, shots: f });
  }
  const g = filled(src);
  return g === src
    ? normalize(raw, opts, look)
    : opts.shots
      ? normalize(raw, { ...opts, shots: g }, look)
      : normalize(raw, opts, { ...look, shots: g });
}

export async function interiorLayout(normalize, raw, opts = {}, look = {}, parts = []) {
  const part = findInterior(parts);
  if (!part || hostOff(opts)) return withoutPlaceholders(normalize, raw, opts, look);
  const cfg = hostConfig(opts, look);
  const state = {
    part: part.name,
    mod: part.mod,
    cfg,
    look,
    opts,
    views: new Set(),
    shot: null,
    pub: null,
    specs: null,
    settle: null,
    clearance: undefined,
    after: cfg.after || AFTER,
    noShot: isOff(cfg.shot) || isOff(opts.interiorShot),
  };
  const src = opts.shots || look.shots;
  const keep = (kit) => {
    const specs = typeof src === 'function' ? src(kit) : src;
    state.specs = specs || null;
    state.clearance = kit.L.clearance;
    return filled(specs);
  };
  let L;
  if (!keepsFlight(opts, look) && src)
    L = opts.shots
      ? await normalize(raw, { ...opts, shots: keep }, look)
      : await normalize(raw, opts, { ...look, shots: keep });
  else L = await normalize(raw, opts, look);
  if (!L.edited) state.specs = null;
  state.L = L;
  if (L.settleFlight) {
    const s0 = L.settleFlight;
    L.settleFlight = (h, m) => {
      state.settle = [h, m];
      return s0(h, m);
    };
  }
  Object.defineProperty(L, 'interior', { value: state, enumerable: false, configurable: true });
  return L;
}

export function previewLayout(L) {
  const state = L.interior;
  if (!state) return null;
  const b = buildWith(L, state, shotOf(state.mod), () => {});
  return { ...(b ? b.fields : {}), views: { ...L.views, ...viewsWith(state, state.mod.views, () => {}) } };
}

export function commitLayout(L, { shot, views } = {}, warn = () => {}) {
  const state = L.interior;
  if (!state) return false;
  state.before = { fields: Object.fromEntries(FLIGHT_KEYS.map((k) => [k, Array.isArray(L[k]) ? L[k].slice() : L[k]])) };
  const add = { ...viewsWith(state, state.mod.views, warn), ...viewsWith(state, views, warn) };
  for (const k in add) {
    L.views[k] = add[k];
    state.views.add(k);
    const d = L.suns?.[0];
    if (d?.views && !d.views.includes(k)) d.views.push(k);
  }
  const b = buildWith(L, state, shot || shotOf(state.mod), warn);
  if (!b) return false;
  const old = L.shots,
    cuts = L.cuts;
  Object.assign(L, b.fields);
  if (Array.isArray(old)) {
    old.splice(0, old.length, ...b.fields.shots);
    L.shots = old;
  }
  if (Array.isArray(cuts)) {
    cuts.splice(0, cuts.length, ...b.fields.cuts);
    L.cuts = cuts;
  }
  if (L.default && L.default !== L && typeof L.default === 'object') {
    L.default = { ...L.default };
    for (const k of FLIGHT_KEYS) L.default[k] = L[k];
  }
  state.shot = b.shot;
  state.pub = b.pub;
  state.shots = b.shots;
  return true;
}

export async function withoutInterior(L, fn) {
  const b = L.interior?.before;
  if (!b) return fn();
  const views = { ...L.views },
    now = {};
  for (const k of L.interior.views) delete L.views[k];
  const swap = (to) => {
    for (const k of FLIGHT_KEYS) {
      if (Array.isArray(L[k]) && Array.isArray(to[k])) L[k].splice(0, L[k].length, ...to[k]);
      else L[k] = to[k];
    }
  };
  if (L.interior.shot) {
    for (const k of FLIGHT_KEYS) now[k] = Array.isArray(L[k]) ? L[k].slice() : L[k];
    swap(b.fields);
  }
  try {
    return await fn();
  } finally {
    Object.assign(L.views, views);
    if (L.interior.shot) swap(now);
  }
}
