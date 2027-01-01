import * as L from './layout.js';
import * as CAM from './camera.js';
import { startSampling, buildGround, setRoute, routeDist, stageDist, stageWeight, ROUTE, STAGE } from './ground.js';
import { INNER, OUTER, loadLand } from './grids.js';
import { hasLight, withLight } from './fl.js';
import { snowHook, createFar, uploadShade, LOOK as LAND } from './terrain.js';
import { dawnSun, dawnSky, SKY_OPTS, TUNE as DAWN, PART_TUNE } from './dawn.js';
import { COMMON_WGSL } from '../../engine/common.js';
import { saveOpts, SAVE_TUNE, TRIM } from './budget.js';
import { rng } from '../../engine/math.js';
import { makeNoise } from '../../engine/noise.js';
import { CUT, SHOTS, TIMELINE, DURATION } from '../../world/layout.js';
import * as FH from '../../modules/force/hooks.js';

export const SLOTS = [
  { name: 'light', after: 'terrain', order: 900 },
  { name: 'rock', after: 'physics', order: 100, kind: 'geometry' },
  { name: 'hero', as: 'herowood', after: 'physics', order: 110, kind: 'geometry' },
  { name: 'trees', after: 'physics', order: 120, kind: 'geometry' },
  { name: 'cover', after: 'physics', order: 130, kind: 'geometry' },
  { name: 'snow', after: 'snow', order: 5 },
  { name: 'camera', after: 'physics', order: -500, kind: 'geometry' },
  { name: 'events', after: 'fx', order: 60, kind: 'effects' },
  { name: 'rpeaks', after: 'physics', order: 95, kind: 'geometry' },
  { name: 'rvalley', after: 'physics', order: 125, kind: 'geometry' },
  { name: 'rwood', after: 'physics', order: 115, kind: 'geometry' },
  { name: 'rdress', after: 'physics', order: 135, kind: 'geometry' },
  { name: 'rsculpt', after: 'physics', order: 140, kind: 'geometry' },
  { name: 'rbake', after: 'physics', order: 145, kind: 'geometry' },
  { name: 'rsnow', after: 'snow', order: 6 },
  { name: 'rfx', after: 'fx', order: 65, kind: 'effects' },
];

SLOTS.sort((a, b) => (b.name === 'camera') - (a.name === 'camera'));

const loaded = new Map();
const fail = (slot, e) => {
  const m = `[film:${slot}] ${e?.stack || e}`;
  console.error(m);
  (globalThis.__filmErrors ||= []).push(m);
};

const LOAD = {
  light: () => import('../light/index.js'),
  rock: () => import('../rock/index.js'),
  hero: () => import('../hero/index.js'),
  trees: () => import('../trees/index.js'),
  cover: () => import('../cover/index.js'),
  snow: () => import('../snow/index.js'),
  camera: () => import('../camera/index.js'),
  events: () => import('../events/index.js'),
  rpeaks: () => import('../rpeaks/index.js'),
  rvalley: () => import('../rvalley/index.js'),
  rwood: () => import('../rwood/index.js'),
  rdress: () => import('../rdress/index.js'),
  rsculpt: () => import('../rsculpt/index.js'),
  rbake: () => import('../rbake/index.js'),
  rsnow: () => import('../rsnow/index.js'),
  rfx: () => import('../rfx/index.js'),
};
async function loadSlot(name) {
  try {
    const m = await LOAD[name]();
    return m.empty ? null : m;
  } catch (e) {
    fail(name, e);
    return null;
  }
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export async function discover(options) {
  const off = new Set([].concat(options.filmOff || []));
  loaded.clear();
  const mods = await Promise.all(SLOTS.map((s) => (off.has(s.name) || off.has('all') ? null : loadSlot(s.name))));
  SLOTS.forEach((s, i) => {
    if (mods[i]) loaded.set(s.name, mods[i]);
  });
  const cam = loaded.get('camera');
  [TAKE] = await Promise.all([earlyTrack(), loadLand()]);
  const auto = TAKE.moments && L.meta.autoCut !== false ? CAM.cutFor(TAKE.moments, TAKE.valid, DURATION) : {};
  const win = {
    ...L.CUT,
    ...auto,
    ...(L.raw.cut || L.meta.cut || {}),
    ...(cam?.cut || {}),
    ...(options.filmCut || {}),
  };
  CUT.t0 = win.t0;
  CUT.t1 = win.t1;
  if (TAKE.at) {
    const live = [];
    for (let t = Math.max(TAKE.valid, CUT.t0 - 0.3); t <= Math.min(DURATION, CUT.t1 + 0.6); t += 0.05) {
      const c = TAKE.at(t).com;
      live.push([c[0], c[2]]);
    }
    setRoute(live);
  }
  const dawn = !hasLight(COMMON_WGSL) && !loaded.get('light')?.ownsLight && L.meta.dawn !== false && !L.sun.exact;
  SAVE = !!(options.filmSave ?? L.meta.save ?? false);
  const all = Object.assign(
    {},
    dawn ? { sky: { ...SKY_OPTS, ...(L.preview.sky || {}) } } : L.preview.sky ? { sky: L.preview.sky } : {},
    ...[...loaded.values()].map((m) => m.options || {}),
  );
  for (const [k, v] of Object.entries(L.meta.options || {})) all[k] = plain(v) && plain(all[k]) ? over(all[k], v) : v;
  MOUNT = options;
  return SAVE ? saveOpts(all) : all;
}
let MOUNT = {};
const plain = (v) => v && typeof v === 'object' && !Array.isArray(v);
const over = (a, b) => {
  const o = { ...a };
  for (const k in b) o[k] = plain(b[k]) && plain(a[k]) ? over(a[k], b[k]) : b[k];
  return o;
};

export function layoutOpts(opts) {
  const own = { ...(L.meta.options || {}) };
  for (const k in own) {
    if (!plain(own[k])) {
      if (!(k in MOUNT)) opts[k] = own[k];
      continue;
    }
    opts[k] = over(over(plain(opts[k]) ? opts[k] : {}, own[k]), plain(MOUNT[k]) ? MOUNT[k] : {});
  }
  return opts;
}
let SAVE = false;
let OWN = false;

const SURFACE = {
  'rig.snowGrain': 1.0,
  'rig.snowSharp': 1.6,
  'snow.relief': 1.45,
  'snow.glints': 1.6,
  'form.snowGrain': 0.25,
};

function ownLand() {
  const o = { ...(L.meta.land || {}) };
  if (o.forestFrom === 250 && o.forestTo === 700 && (o.forest ?? 1) === 1 && !o.exact) {
    delete o.forestFrom;
    delete o.forestTo;
    delete o.forest;
  }
  delete o.exact;
  return o;
}
const CLAIMED = (() => {
  const S = new Set(),
    R = L.raw,
    M = L.meta,
    lt = plain(R.light) ? R.light : {};
  const add = (g, o) => {
    if (plain(o))
      for (const k in o)
        if (!plain(o[k]))
          S.add(
            g === 'light' && k.includes('.')
              ? k.replace(/^cam\./, 'flcam.').replace(/^grade\./, 'flgrade.')
              : g + '.' + k,
          );
  };
  add('light', M.light);
  add('light', lt.k);
  add('flcam', lt.cam);
  add('flgrade', lt.grade);
  add('land', ownLand());
  add('trees', R.trees?.params);
  add('rock', (R.rockKit || M.rockKit)?.params);
  add('cover', M.coverLook);
  add('herowood', R.heroWood?.params);
  add('volumetric', R.air?.near);
  if (M.land?.treesTo > 0 || R.trees?.treesTo > 0 || R.trees?.forestFrom || R.trees?.forestTo) {
    S.add('land.forestFrom');
    S.add('land.forestTo');
  }
  return S;
})();
export const unclaimed = (o) => {
  if (!o || !CLAIMED.size) return o;
  const r = {};
  for (const k in o) if (!CLAIMED.has(k)) r[k] = o[k];
  return r;
};

export const slotTune = () =>
  Object.assign(
    unclaimed(
      Object.assign(
        {},
        SURFACE,
        SAVE && !OWN ? SAVE_TUNE : {},
        OWN
          ? {}
          : L.meta.dawn === false
            ? { 'lens.o.shutter': 0.6 }
            : Object.assign({}, DAWN, ...[...loaded.keys()].map((n) => PART_TUNE[n] || {})),
        L.preview.tune || {},
        ...[...loaded.values()].map((m) => m.tune || {}),
        TRIM,
      ),
    ),
    L.meta.tune || {},
  );

let TAKE = {};
async function earlyTrack() {
  try {
    const { loadTake } = await import('../../modules/creature/keyed/body.js');
    const T = await loadTake(),
      C = T.ch.length,
      ix = (k) => T.ch.indexOf(k),
      cx = ix('com.x'),
      cy = ix('com.y'),
      cz = ix('com.z'),
      hd = ix('heading');
    const at = (t) => {
      const i = clamp(Math.round((t - T.t0) * T.hz), 0, T.n - 1) * C,
        c = [T.cv[i + cx], T.cv[i + cy], T.cv[i + cz]],
        h = hd >= 0 ? T.cv[i + hd] : 0;
      return { com: c, head: [c[0] + 0.33 * Math.cos(h), c[1] + 0.08, c[2] + 0.33 * Math.sin(h)] };
    };
    const B = T.meta?.beats,
      own = { ...(Array.isArray(B) ? {} : B?.moments || {}), ...(T.meta?.moments || {}) };
    const moments = { ...TIMELINE.moments() };
    for (const k in own) if (Number.isFinite(own[k])) moments[k] = own[k];
    if (Number.isFinite(T.meta?.impact?.t)) moments.impact = T.meta.impact.t;
    if (Number.isFinite(own.liftOff)) moments.launch = own.liftOff;
    if (Number.isFinite(own.stop)) moments.stalkEnd = own.stop;
    if (Number.isFinite(own.shakeStart))
      moments.shake = [own.shakeStart, own.shakeStop ?? own.shakeEnd ?? own.shakeStart + 0.9];
    const valid = Math.max(0, T.t0 + (T.meta?.shift || 0));
    return { at, beats: Array.isArray(B) ? B : B?.beats, moments, valid: Math.min(valid, 5) };
  } catch (e) {
    console.warn('[film] take not read early', e);
    return {};
  }
}

function publishShots(r, W) {
  const S = CAM.cameraState.shots;
  SHOTS.splice(0, SHOTS.length, ...S.map((s) => ({ id: s.id, t0: s.t0, t1: s.t1, camera: (t) => CAM.cameraOf(s, t) })));
  W.coverage = {
    shots: S.map((s) => ({
      id: s.id,
      a: s.t0,
      b: s.t1 + (s === S[S.length - 1] ? 1 : 0),
      width: s.width,
      q: { fStop: s.src.fStop },
      cam: (t) => CAM.cameraOf(s, t),
    })),
  };
  const pp = r.stages.post?.params;
  if (pp) {
    pp.shots ||= {};
    for (const s of S)
      pp.shots[s.id] = {
        ev: 0,
        farEv: 0,
        midEv: 0,
        fill: 0,
        toe: 0,
        shoulder: 0,
        hazeContrast: 0,
        midContrast: 0,
        snowLift: 0,
        coatLift: 0,
        coatSat: 0,
        ...(s.src.grade || {}),
      };
  }
}

function buildClear(F) {
  const rays = [],
    sunRays = [],
    cams = [];
  const d = F.sun.dir,
    LP = CAM.leap();
  for (const s of CAM.cameraState.shots) {
    const n = clamp(Math.ceil((s.t1 - s.t0) * 2), 3, 12);
    for (let i = 0; i <= n; i++) {
      const t = s.t0 + (s.t1 - s.t0) * Math.min(0.999, i / n),
        c = CAM.cameraOf(s, t),
        f = CAM.foxAt(t);
      cams.push({ p: c.position, shot: s.id });
      if (s.src.clear === false) continue;
      const g = F.height(f[0], f[2]);
      if (
        s.establish &&
        s.sees &&
        s.src.clear !== false &&
        Math.hypot(f[0] - c.position[0], f[2] - c.position[2]) < 120
      )
        for (const y of [0.2, 0.7]) rays.push({ a: c.position, b: [f[0], g + y, f[2]], shot: s.id });
      if (s.hunt || s.src.clear === true || (!s.establish && s.sees)) {
        const fw = sub(f, c.position),
          l = Math.hypot(fw[0], fw[2]) || 1,
          rx = -fw[2] / l,
          rz = fw[0] / l;
        const leap = t > LP.launch - 0.6 && t < LP.impact + 0.5;
        for (const o of [-0.6, 0, 0.6])
          for (const y of leap ? [0.15, 0.8, Math.max(1.5, LP.top)] : [0.12, 0.6])
            rays.push({ a: c.position, b: [f[0] + rx * o, g + y, f[2] + rz * o], shot: s.id });
      } else if (s.src.clear !== undefined || s.establish) {
        const fw = sub(c.target, c.position),
          l = Math.hypot(...fw) || 1,
          reach = Math.min(l, s.src.clearReach ?? 25);
        rays.push({ a: c.position, b: c.position.map((v, k) => v + (fw[k] / l) * reach), shot: s.id, wide: true });
      }
    }
  }
  const span = L.meta.sunLane === 'all' ? [CUT.t0, CUT.t1, 0.5] : [LP.push - 0.6, LP.clear, 0.4];
  for (let t = span[0]; t <= span[1]; t += span[2]) {
    const f = CAM.foxAt(t),
      g = F.height(f[0], f[2]);
    for (const y of [0.25, 1.0])
      sunRays.push({ a: [f[0], g + y, f[2]], b: [f[0] + d[0] * 150, g + y + d[1] * 150, f[2] + d[2] * 150] });
  }
  for (const R of [...rays, ...sunRays]) {
    R.x0 = Math.min(R.a[0], R.b[0]);
    R.x1 = Math.max(R.a[0], R.b[0]);
    R.z0 = Math.min(R.a[2], R.b[2]);
    R.z1 = Math.max(R.a[2], R.b[2]);
  }
  const low = (list, x, z, r, only) => {
    let y = Infinity;
    for (const R of list) {
      if (x < R.x0 - r || x > R.x1 + r || z < R.z0 - r || z > R.z1 + r) continue;
      if (only && R.shot !== only) continue;
      const dx = R.b[0] - R.a[0],
        dz = R.b[2] - R.a[2],
        u = clamp(((x - R.a[0]) * dx + (z - R.a[2]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const ex = R.a[0] + dx * u - x,
        ez = R.a[2] + dz * u - z;
      if (ex * ex + ez * ez < r * r) y = Math.min(y, R.a[1] + (R.b[1] - R.a[1]) * u);
    }
    return y;
  };
  const hl = Math.hypot(d[0], d[2]) || 1,
    ux = d[0] / hl,
    uz = d[2] / hl,
    rise = Math.max(0.05, d[1] / hl);
  const sunA = (x, z) => x * ux + z * uz,
    sunC = (x, z) => -x * uz + z * ux;
  const lit = [];
  for (let t = CUT.t0; t <= CUT.t1; t += 0.5) {
    const f = CAM.foxAt(t),
      c = CAM.authoredCamera(t).position,
      dx = c[0] - f[0],
      dz = c[2] - f[2],
      l = Math.hypot(dx, dz) || 1;
    for (const k of [-1.5, 0, 2.5, 5]) {
      const x = f[0] + (dx / l) * k,
        z = f[2] + (dz / l) * k;
      lit.push([sunA(x, z), sunC(x, z), F.height(x, z)]);
    }
  }
  let c0 = 1e9,
    c1 = -1e9,
    a1 = -1e9,
    gy = 0;
  for (const [a, c, y] of lit) {
    c0 = Math.min(c0, c);
    c1 = Math.max(c1, c);
    a1 = Math.max(a1, a);
    gy += y / lit.length;
  }
  const shadeOn = (x, z, h = 16, cr = 2.5, lo = 0.35) => {
    const a = sunA(x, z),
      c = sunC(x, z);
    if (c < c0 - cr || c > c1 + cr || a > a1 + 250) return 0;
    const y = F.height(x, z) - gy,
      s0 = a - Math.max(0, y + h) / rise,
      s1 = a - Math.max(0, y + h * lo) / rise;
    let n = 0;
    for (const [pa, pc] of lit) if (pa > s0 && pa < s1 && Math.abs(pc - c) < cr) n++;
    return Math.min(1, n / 6);
  };
  const bins = new Float32Array(Math.ceil((c1 - c0) / 2) + 8);
  const admit = (x, z, h = 16, cr = 2.5, o = {}) => {
    const k = shadeOn(x, z, h, cr, o.lo ?? 0.35);
    if (k <= 0) return true;
    const c = sunC(x, z),
      cap = o.cap ?? L.meta.meadowShade ?? 0.5,
      w = (o.dense ?? 0.45) * k;
    const b0 = Math.max(0, Math.floor((c - cr * 0.7 - c0) / 2) + 4),
      b1 = Math.min(bins.length - 1, Math.floor((c + cr * 0.7 - c0) / 2) + 4);
    if (!o.force) for (let b = b0; b <= b1; b++) if (bins[b] + w > cap) return false;
    for (let b = b0; b <= b1; b++) bins[b] += w;
    return true;
  };
  return { rays, sunRays, cams, low, shadeOn, admit };
}

const VISTA = L.raw.vista || L.meta.vista || null;
const VISTAS = [
  ...new Set(
    [
      VISTA,
      ...Object.keys(L.raw)
        .filter((k) => /vista/i.test(k))
        .flatMap((k) => [].concat(L.raw[k])),
      ...L.shots.map((s) => s?.vista),
    ].filter((v) => v && typeof v === 'object'),
  ),
];

function makeApi(ctx) {
  const r = ctx.renderer,
    W = ctx.world;
  let C = null;
  const clear = () => (C ||= buildClear(F));
  const occluders = [],
    trees = [];
  const F = {
    layout: L.raw,
    meta: L.meta,
    sun: L.sun,
    air: L.air,
    heroes: L.heroes,
    warnings: L.warnings,
    vista: VISTA,
    vistas: VISTAS,
    clumps: Array.isArray(L.raw.clumps) ? L.raw.clumps : [],
    eventSites: L.raw.eventSites || [],
    inner: INNER,
    outer: OUTER,
    stage: STAGE,
    route: ROUTE,
    cut: CUT,
    toScene: (t) => t + CUT.t0,
    toFilm: (t) => t - CUT.t0,
    fromOld: (t) => t + L.OLD_T0,
    get beats() {
      return filmBeats();
    },
    cues: TIMELINE.cues,
    get moments() {
      return CAM.moments();
    },
    beatTime: TIMELINE.at,
    height: (x, z) => W.terrain.height(x, z),
    normal(x, z, e = 0.25) {
      const H = F.height,
        hx = H(x + e, z) - H(x - e, z),
        hz = H(x, z + e) - H(x, z - e),
        l = Math.hypot(hx, 2 * e, hz);
      return [-hx / l, (2 * e) / l, -hz / l];
    },
    slope(x, z, e = 0.5) {
      const H = F.height;
      return Math.hypot(H(x + e, z) - H(x - e, z), H(x, z + e) - H(x, z - e)) / (2 * e);
    },
    rock: (x, z) => L.rock(x, z) * (1 - stageWeight(x, z)),
    cover: (x, z) => L.cover(x, z),
    mask(x, z) {
      const G = F.ground;
      return { rock: G.mask(x, z, 0), birch: G.mask(x, z, 1), spruce: G.mask(x, z, 2), brush: G.mask(x, z, 3) };
    },
    heroesOf: (...kinds) =>
      L.heroes.filter((h) => kinds.some((k) => (k instanceof RegExp ? k.test(h.kind) : h.kind === k))),
    sunDir: L.sun.dir,
    sunVisible: (x, y, z) => (W.light?.sunVis ? W.light.sunVis(x, y, z) : F.ground ? F.ground.shade.at(x, y, z) : 1),
    routeDist,
    stageDist,
    stageWeight,
    foxAt: (t) => CAM.foxAt(t),
    get leap() {
      return CAM.leap();
    },
    get shots() {
      return CAM.cameraState.shots.map((s) => ({
        id: s.id,
        beats: s.beats,
        t0: s.t0,
        t1: s.t1,
        establish: s.establish,
        hunt: s.hunt,
        leap: s.leap,
        sees: s.sees,
        width: s.width,
        src: s.src,
        cam: CAM.cameraOf(s, (s.t0 + s.t1) / 2),
        at: (t) => CAM.cameraOf(s, t),
      }));
    },
    cameraAt: (t) => CAM.authoredCamera(t),
    shotAt: (t) => CAM.shotAt(t)?.id,
    clearHeight(x, z, r = 0.3, o = {}) {
      const K = clear(),
        g = F.height(x, z),
        pad = o.pad ?? 0.25;
      let y = o.view === false ? Infinity : K.low(K.rays, x, z, r + pad, o.shot);
      if (o.sun) y = Math.min(y, K.low(K.sunRays, x, z, r + (o.sunPad ?? 0.6)));
      if (o.route !== false && routeDist(x, z) < r + (o.routePad ?? 0.8)) return 0;
      for (const c of K.cams)
        if (Math.hypot(c.p[0] - x, c.p[2] - z) < r + (o.camPad ?? 1.0)) y = Math.min(y, c.p[1] - 0.3);
      return Math.max(0, y - g);
    },
    blocksView: (x, z, r = 0.3, h = 20, o) => F.clearHeight(x, z, r, o) < h,
    blocksSun: (x, z, r = 0.3, h = 20, pad = 0.6) => clear().low(clear().sunRays, x, z, r + pad) - F.height(x, z) < h,
    shadesMeadow: (x, z, h, cr, lo) => clear().shadeOn(x, z, h, cr, lo),
    admitShade: (x, z, h, cr, o) => clear().admit(x, z, h, cr, o),
    keepClear: (x, z, r = 0.3, h = 20, o = {}) =>
      Math.abs(x) < 400 &&
      Math.abs(z) < 400 &&
      (F.blocksView(x, z, r, h, o) || (o.sun !== false && F.blocksSun(x, z, r, h, o.sunPad))),
    seenPx(x, y, z, r = 1, only) {
      let best = 0;
      for (const v of (F._views ||= views())) {
        if (only && v.id !== only) continue;
        const d = sub([x, y, z], v.p),
          zc = dot(d, v.f);
        if (zc < -r) continue;
        const zz = Math.max(zc, 0.1);
        if (Math.abs(dot(d, v.r)) > zz * v.tx + r * 1.5 || Math.abs(dot(d, v.u)) > zz * v.ty + r * 1.5) continue;
        best = Math.max(best, (r / (zz * v.ty)) * 1080);
      }
      return best;
    },
    addOccluder(o) {
      for (const q of [].concat(o))
        if (q && Number.isFinite(q.x) && Number.isFinite(q.z))
          occluders.push({ x: q.x, z: q.z, r: q.r ?? 0.2, h: q.h ?? 2 });
    },
    addTree(o) {
      for (const q of [].concat(o))
        if (q && Number.isFinite(q.x) && Number.isFinite(q.z)) {
          const t = {
            x: q.x,
            z: q.z,
            y: q.y ?? F.height(q.x, q.z),
            r: q.r ?? 0.15,
            h: q.h ?? 12,
            kind: q.kind || 'mature',
            dense: q.dense ?? (/spruce|pine|fir|conifer/.test(q.kind || '') ? 1 : 0.35),
          };
          trees.push(t);
          if (Math.abs(t.x) < 130 && Math.abs(t.z) < 130) (W.lightInput.trees ||= []).push(t);
        }
    },
    occluders,
    trees,
    rng: (s) =>
      rng(
        ((typeof s === 'string'
          ? [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261)
          : s || 0) ^
          Math.imul(ctx.seed || 1, 7919)) >>>
          0,
      ),
    noise: (s) => makeNoise(s || 1),
    setShots(src, o = {}) {
      CAM.setupCamera({ src, clock: o.clock || 'scene', hook: o.hook, window: CUT });
      refresh();
    },
    setCameraHook(fn) {
      CAM.setupCamera({ hook: fn });
      refresh();
    },
    addStage(at, st, name) {
      (F._stages ||= []).push({ at, st, name: name || `film_${at}_${F._stages.length}` });
    },
    wgsl: () => withLight(r.commonWGSL),
    slots: {},
    has: (n) => loaded.has(n),
    ground: null,
  };
  const along = (s) => {
    const at = (u) => CAM.cameraOf(s, s.t0 + (s.t1 - s.t0) * u),
      dir = (c) => {
        const f = sub(c.target, c.position),
          l = Math.hypot(...f) || 1;
        return f.map((v) => v / l);
      };
    let n = 0,
      a = at(0.02);
    for (let i = 1; i <= 8; i++) {
      const b = at(0.02 + 0.12 * i);
      n +=
        Math.acos(clamp(dot(dir(a), dir(b)), -1, 1)) / (((b.fovY * Math.PI) / 180) * 0.6) +
        Math.hypot(...sub(a.position, b.position)) / 6;
      a = b;
    }
    const k = clamp(Math.ceil(n), 2, 10);
    return Array.from({ length: k + 1 }, (_, i) => 0.02 + (0.96 * i) / k);
  };
  const views = () =>
    CAM.cameraState.shots.flatMap((s) =>
      along(s).map((u) => {
        const c = CAM.cameraOf(s, s.t0 + (s.t1 - s.t0) * u),
          f0 = sub(c.target, c.position),
          l = Math.hypot(...f0) || 1,
          f = f0.map((v) => v / l);
        let rr = [-f[2], 0, f[0]];
        const rl = Math.hypot(...rr) || 1;
        rr = rr.map((v) => v / rl);
        const up = [rr[1] * f[2] - rr[2] * f[1], rr[2] * f[0] - rr[0] * f[2], rr[0] * f[1] - rr[1] * f[0]],
          ty = Math.tan((c.fovY * Math.PI) / 360);
        return { id: s.id, p: c.position, f, r: rr, u: up, ty, tx: (ty * 16) / 9 };
      }),
    );
  const refresh = (F._refresh = () => {
    C = null;
    F._views = null;
    publishShots(r, W);
  });
  return F;
}

export function filmBeats() {
  const L0 = TIMELINE.list.map((b) => ({ ...b })),
    e = CAM.cameraState.establish;
  if (e == null || !L0.length) return L0;
  const rest = L0.filter((b) => b.t1 > e + 0.05);
  if (rest[0]) rest[0].t0 = Math.max(rest[0].t0, e);
  return [{ id: 'establish', t0: CUT.t0, t1: e, role: 'setting' }, ...rest];
}

export async function early(ctx) {
  const r = ctx.renderer,
    W = ctx.world;
  const F = (ctx.film = W.film = makeApi(ctx));
  r.sun.dir = L.sun.dir.slice();
  F.ownLight = OWN =
    hasLight(r.commonWGSL) || !!loaded.get('light')?.ownsLight || !r.commonWGSL.includes('fn landShade(');
  (W.lightInput ||= {}).height = (x, z) => (F.ground ? (F.ground.held || F.height)(x, z) : L.height(x, z));
  W.lightInput.trees ||= [];
  W.lightInput.cover ||= (x, z) => {
    const G = F.ground;
    return G ? { birch: G.mask(x, z, 1), spruce: G.mask(x, z, 2), brush: G.mask(x, z, 3) } : L.cover(x, z);
  };
  const later = ctx.options.lateWorkers !== false;
  F._sampling = later ? null : startSampling(ctx.options);
  const tr = TAKE;
  const cam = loaded.get('camera');
  CAM.setupCamera({
    src: cam?.shots,
    clock: cam?.shots ? cam.clock || 'scene' : undefined,
    foxAt: tr.at,
    beats: tr.beats,
    moments: tr.moments,
    ground: L.height,
    window: CUT,
    world: W,
  });
  W.forest = {
    site: null,
    trees: [],
    props: [],
    wild: [],
    logs: () => [],
    settle() {},
    canopyOcclusion: (x, z) => {
      if (!F.ground) return 0;
      const m = F.mask(x, z);
      return Math.min(0.8, 0.35 * m.birch + 0.6 * m.spruce);
    },
  };
  W.filmBeats = filmBeats;
  const go = async () => {
    F._sampling ||= startSampling(ctx.options);
    for (const [n, m] of loaded)
      if (m.early) {
        try {
          await m.early(ctx);
        } catch (e) {
          fail(n, e);
        }
      }
  };
  if (later) F._go = go;
  else await go();
}
export async function startWork(ctx) {
  const F = ctx.film,
    g = F._go;
  F._go = null;
  if (g) await g();
}

export async function stage(name, make, r, ctx) {
  for (const [n, m] of loaded)
    if (m.stages?.[name]) {
      try {
        const s = await m.stages[name](r, ctx, make);
        if (s) return s;
      } catch (e) {
        fail(n, e);
      }
    }
  return make();
}

const MINE = new Map();
export const added = (n) => MINE.get(n);
export function insert(list) {
  const last = {};
  MINE.clear();
  for (const s of SLOTS) {
    const m = loaded.get(s.name);
    if (!m?.create) continue;
    const name = 'film_' + s.name,
      after = m.after || s.after;
    let i = list.findIndex((e) => e[0] === (last[after] || after));
    if (i < 0) i = list.length - 1;
    list.splice(i + 1, 0, [name, async () => ({ create: (ctx) => createSlot(ctx, s, m) })]);
    last[after] = name;
    MINE.set(name, [s.kind || null, m.authored]);
  }
  const before = (n, m) => {
    const i = list.findIndex((e) => e[0] === n),
      j = list.findIndex((e) => e[0] === m);
    if (j >= 0 && i > j) list.splice(j, 0, ...list.splice(i, 1));
  };
  before('plume', 'snowair');
  before('land', 'fox');
  return list;
}

const UNDER_TREES = { forestFrom: 220, forestTo: 480, forest: 1, woodFill: 0.3, woodFillTo: 1400 };
function handOver(P, before, m, list, opt) {
  const own = {};
  for (const k in P) if (P[k] !== before[k]) own[k] = P[k];
  if (own.forestFrom === 700 && own.forestTo === 2000) {
    delete own.forestFrom;
    delete own.forestTo;
  }
  for (const src of [m.land, ...list.map((q) => q.land)])
    if (src && src !== P && typeof src === 'object') Object.assign(own, src);
  const reach = own.treesTo ?? own.treeReach ?? own.treesReach ?? own.handover;
  if (reach > 0 && own.forestFrom === undefined) {
    own.forestFrom = reach * 0.6;
    own.forestTo ??= reach * 1.2;
  }
  const mine = ownLand(),
    LT = L.raw.trees || {};
  if (LT.treesTo > 0 || LT.forestFrom || LT.forestTo)
    for (const k of ['treesTo', 'forestFrom', 'forestTo']) delete mine[k];
  else if (mine.treesTo > 0 && mine.forestFrom === undefined) {
    mine.forestFrom = mine.treesTo * 0.6;
    mine.forestTo ??= mine.treesTo * 1.2;
  }
  Object.assign(P, { forestFrom: before.forestFrom, forestTo: before.forestTo }, own, mine, opt);
}

async function createSlot(ctx, s, m) {
  const F = ctx.film,
    r = ctx.renderer;
  try {
    const before = F.land && { ...F.land };
    const pwH = (s.name === 'events' || s.name === 'camera') && ctx.world.terrain?.pwHeld ? F.height : null;
    if (pwH) F.height = ctx.world.terrain.pwHeld;
    let out;
    try {
      out = await m.create({
        ...ctx,
        slot: s.name,
        treesPlace: { route: ROUTE.filter((_, i) => i % 3 === 0 || i === ROUTE.length - 1) },
      });
    } finally {
      if (pwH) F.height = pwH;
    }
    if (!out) return null;
    const list = [].concat(out).filter(Boolean);
    list.forEach((q, i) => {
      q.name = i ? (q.name && q.name !== s.name ? q.name : `${s.name}${i}`) : s.as || s.name;
      if (q.name === 'hero') q.name = 'herowood' + (i || '');
      q.filmSlot = s.name;
      q.order ??= q.drawSky && !q.drawOpaque ? 1100 : s.order;
      if (s.name === 'events' || s.name === 'rfx') q.fx ??= true;
      q.listed ??= true;
      if (q.staticShadow && q.drawShadow && !q.shadowSource) q.shadowSource = () => [null, q._off ? 0 : 1];
      guard(q, s.name);
    });
    F.slots[s.name] = list[0];
    if (s.name === 'trees' && !m.placeholder && F.land) handOver(F.land, before, m, list, ctx.options.land || {});
    for (const q of list.slice(1)) r.addModule(q);
    return list[0];
  } catch (e) {
    if (ctx.options.filmStrict) throw e;
    fail(s.name, e);
    return null;
  }
}

const HOOKS = [
  'update',
  'encodePre',
  'drawShadow',
  'drawOpaque',
  'drawSky',
  'drawTransparent',
  'encodeTransparent',
  'drawTransparentDepth',
  'encodeSplats',
  'encodeAfterOpaque',
];
function guard(q, n) {
  let dead = false;
  for (const h of HOOKS)
    if (typeof q[h] === 'function') {
      const f = q[h];
      q[h] = function (...a) {
        if (dead) return;
        try {
          return f.apply(q, a);
        } catch (e) {
          dead = true;
          fail(n, e);
        }
      };
    }
}

export const terrain = {
  async create(ctx) {
    const r = ctx.renderer,
      W = ctx.world,
      F = ctx.film,
      t0 = performance.now();
    if (!F.ownLight) {
      if (L.meta.dawn !== false && !L.sun.exact) r.sun.color = dawnSun(L.sun);
      else if (L.sun.color) r.sun.color = L.sun.color.slice();
    }
    const edits = [...loaded]
      .filter(([, m]) => m.ground)
      .map(([n, m]) => async (g) => {
        try {
          await m.ground(g, ctx);
        } catch (e) {
          fail(n, e);
        }
      });
    if (L.meta.guard ?? L.preview.guard ?? true)
      edits.unshift(
        (g) => guardSight(g),
        (g) => guardPaws(g),
      );
    const G = (F.ground = await buildGround(ctx, F._sampling, edits));
    const hf = G.hf,
      sink = ctx.options.snowSink ?? 0.04;
    if (G.shade.at(0, hf.height(0, 0) + 0.3, 0) < 0.5) {
      L.warn('the landform shades the stage from the sun');
      if (L.sun.keepStageLit !== false) openStage(G);
    }
    const realTrees = loaded.has('trees') && !loaded.get('trees').placeholder;
    F.land =
      G.look =
      (W.tunables ||= {}).land =
        { ...LAND, ...(realTrees ? UNDER_TREES : {}), ...(L.meta.land || {}), ...(ctx.options.land || {}) };
    uploadShade(r, G, L.sun.landShade === false ? 0 : 1);
    W.terrain = {
      hf,
      sink,
      hfMs: performance.now() - t0,
      height: (x, z) => hf.height(x, z),
      foxGround: { height: (x, z) => hf.height(x, z) - sink },
      normal: (x, z) => {
        const e = 0.05,
          hx = hf.height(x + e, z) - hf.height(x - e, z),
          hz = hf.height(x, z + e) - hf.height(x, z - e),
          l = Math.hypot(hx, 2 * e, hz);
        return [-hx / l, (2 * e) / l, -hz / l];
      },
      filmSnow: () => snowHook(ctx, G),
      filmInner: INNER,
    };
    CAM.setupCamera({ ground: W.terrain.height });
    F._refresh();
    setupAir(r, ctx);
    return null;
  },
};

function guardSight(g) {
  const segs = [];
  for (const s of CAM.cameraState.shots) {
    if (!s.hunt || s.src.guard === false) continue;
    for (let i = 0; i <= 6; i++) {
      const t = s.t0 + ((s.t1 - s.t0) * i) / 6,
        c = CAM.cameraOf(s, t).position,
        f = CAM.foxAt(t),
        fg = g.at(f[0], f[2]);
      if (c[1] - fg < 5 && Math.hypot(c[0] - f[0], c[2] - f[2]) < 45) segs.push([c[0], c[1], c[2], f[0], fg, f[2]]);
    }
  }
  if (!segs.length) return;
  const N = 353,
    E = 44,
    st = (2 * E) / (N - 1),
    M = new Float32Array(N * N).fill(1e9);
  for (const [cx, cy, cz, fx, fy, fz] of segs) {
    const dx = fx - cx,
      dz = fz - cz,
      len = Math.hypot(dx, dz) || 1,
      ix = (v) => clamp(Math.round((v + E) / st), 0, N - 1);
    for (let j = ix(Math.min(cz, fz) - 4); j <= ix(Math.max(cz, fz) + 4); j++)
      for (let i = ix(Math.min(cx, fx) - 4); i <= ix(Math.max(cx, fx) + 4); i++) {
        const x = i * st - E - cx,
          z = j * st - E - cz,
          along = (x * dx + z * dz) / len,
          d = Math.abs(x * dz - z * dx) / len;
        if (along > len || along < -1 || d > 4) continue;
        const u = clamp(along / len, 0, 1);
        const off = Math.max(0, along - (len - 1.2)) * 1.0 + Math.max(0, -along) + Math.max(0, d - 0.7) * 0.35;
        M[j * N + i] = Math.min(M[j * N + i], (cy - 0.3) * (1 - u) + (fy + 0.1) * u + off);
      }
  }
  g.each(0, 0, E - 1, (x, z, o) => {
    const fa = (x + E) / st,
      fb = (z + E) / st,
      i = fa | 0,
      j = fb | 0,
      k = j * N + i;
    if (M[k] > 1e8 || M[k + 1] > 1e8 || M[k + N] > 1e8 || M[k + N + 1] > 1e8) return;
    const u = fa - i,
      v = fb - j,
      lim = (M[k] * (1 - u) + M[k + 1] * u) * (1 - v) + (M[k + N] * (1 - u) + M[k + N + 1] * u) * v,
      h = g.A[o];
    const f = g.hf.fine ? g.hf.fine[o] : 0,
      b = h - f;
    if (b > lim) g.A[o] = lim + 0.06 * (1 - Math.exp(-(b - lim) / 0.3)) + 0.6 * f;
    else if (f && h > lim) g.A[o] = lim + (h - lim) * 0.6;
  });
}

function guardPaws(g) {
  const R = g.hf.fine;
  if (!R) return;
  const N = 353,
    E = 44,
    st = (2 * E) / (N - 1),
    M = new Float32Array(N * N).fill(1e9);
  let any = false;
  for (const s of CAM.cameraState.shots) {
    if (s.src.guard === false) continue;
    for (let i = 0; i <= 12; i++) {
      const t = s.t0 + ((s.t1 - s.t0) * i) / 12,
        c = CAM.cameraOf(s, t).position,
        f = CAM.foxAt(t),
        fg = g.at(f[0], f[2]);
      const dx = f[0] - c[0],
        dz = f[2] - c[2],
        len = Math.hypot(dx, dz);
      if (c[1] - fg > 1.6 || len > 30 || len < 3) continue;
      any = true;
      const ix = (v) => clamp(Math.round((v + E) / st), 0, N - 1);
      for (let j = ix(Math.min(c[2], f[2]) - 3); j <= ix(Math.max(c[2], f[2]) + 3); j++)
        for (let k = ix(Math.min(c[0], f[0]) - 3); k <= ix(Math.max(c[0], f[0]) + 3); k++) {
          const x = k * st - E - c[0],
            z = j * st - E - c[2],
            along = (x * dx + z * dz) / len,
            d = Math.abs(x * dz - z * dx) / len;
          if (along > len || along < 0 || d > 3) continue;
          const u = along / len,
            off = Math.max(0, d - 1) * 0.06 + Math.max(0, along - (len - 1.5)) * 0.1;
          M[j * N + k] = Math.min(M[j * N + k], c[1] + (fg - 0.065 - c[1]) * u + off);
        }
    }
  }
  if (!any) return;
  const S = new Float32Array(N * N);
  for (let j = 1; j < N - 1; j++)
    for (let i = 1; i < N - 1; i++) {
      const k = j * N + i;
      if (M[k] > 1e8) continue;
      let need = 0;
      for (let v = -1; v <= 1; v++)
        for (let u = -1; u <= 1; u++) {
          const x = i * st - E + u * 0.1,
            z = j * st - E + v * 0.1,
            o = (((z + g.h0) / g.ts) | 0) * g.n + (((x + g.h0) / g.ts) | 0),
            f = R[o];
          if (f > 0) need = Math.max(need, Math.min(f, g.A[o] - M[k]));
        }
      S[k] = need;
    }
  const D = new Float32Array(N * N),
    W = 6;
  for (let j = W; j < N - W; j++)
    for (let i = W; i < N - W; i++) {
      const q = S[j * N + i];
      if (q <= 0) continue;
      for (let v = -W; v <= W; v++)
        for (let u = -W; u <= W; u++) {
          const r = clamp((Math.hypot(u, v) - 1) / W, 0, 1),
            w = q * (1 - r * r * (3 - 2 * r)),
            k = (j + v) * N + i + u;
          if (w > D[k]) D[k] = w;
        }
    }
  g.each(0, 0, E - 1, (x, z, o) => {
    const fa = (x + E) / st,
      fb = (z + E) / st,
      i = fa | 0,
      j = fb | 0,
      k = j * N + i;
    if (!(D[k] || D[k + 1] || D[k + N] || D[k + N + 1])) return;
    const u = fa - i,
      v = fb - j,
      q = (D[k] * (1 - u) + D[k + 1] * u) * (1 - v) + (D[k + N] * (1 - u) + D[k + N + 1] * u) * v;
    const w = q * clamp((g.stageDist(x, z) - 0.3) / 1.2, 0, 1);
    g.A[o] -= w;
    R[o] -= w;
  });
}

function openStage(G) {
  const Lv = G.shade.levels[0],
    n = SHADE_N;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = -Lv.half + (i + 0.5) * Lv.ts,
        z = -Lv.half + (j + 0.5) * Lv.ts,
        d = Math.hypot(x, z),
        q = j * n + i;
      const w = 1 - clamp((d - 40) / 80, 0, 1);
      if (w > 0 && Lv.c[q] > Lv.h[q] - 2) Lv.c[q] += (Lv.h[q] - 2 - Lv.d[q] * 0.012 - Lv.c[q]) * w;
    }
}
const SHADE_N = 256;

function setupAir(r, ctx) {
  const V = r.stages.volumetric?.params,
    A = r.stages.ao?.params;
  if (ctx.film.ownLight) {
    if (V) Object.assign(V, L.air.near || {}, ctx.options.volumetric || {});
    return;
  }
  if (V)
    Object.assign(V, {
      mist: 0.4,
      shaftLayer: 0.022,
      poolSun: 1.2,
      poolDensity: 0.05,
      mistDensity: 0.005,
      tailKeep: 0.1,
      layerKeep: 0.02,
      poolRise: 0.005,
      standMix: 0.6,
      standFloor: 0.15,
      airDensity: L.air.density,
      airFalloff: L.air.falloff,
      airBase: L.air.base ?? 0,
      airColor: L.meta.dawn !== false ? [1, 0.98, 0.97] : L.air.color,
      airSky: L.air.sky ?? 0.7,
      airSun: L.air.sun ?? 0.6,
      ...(L.preview.vol || {}),
      ...(L.air.near || {}),
      ...(ctx.options.volumetric || {}),
    });
  if (A) Object.assign(A, { canopy: 0.45, ...(ctx.options.ao || {}) });
  if (!ctx.film.ownLight) r.settings.shadowDistance = L.meta.shadowDistance ?? L.preview.shadowDistance ?? 120;
}

export function bindFox(ctx) {
  const W = ctx.world,
    fox = W.physics?.authored?.camera?.fox || W.fox;
  if (!fox) return;
  CAM.setupCamera({ foxAt: (t) => fox.evaluate(t), beats: TIMELINE.list.slice() });
  const hooks = FH.PARTS.filter((p) => p.camera);
  if (hooks.length && !CAM.cameraState.hook) CAM.setupCamera({ hook: (c, t) => FH.fold('camera', c, t, { world: W }) });
  ctx.film._refresh();
}

export const land = { create: (ctx) => createFar(ctx, ctx.film.ground) };

export function finish(ctx) {
  const r = ctx.renderer,
    W = ctx.world,
    F = ctx.film;
  const near = F.trees.filter((t) => Math.abs(t.x) < 130 && Math.abs(t.z) < 130);
  const theirs = (W.forest?.trees || []).filter((t) => !near.includes(t));
  if (W.forest) W.forest.trees = [...theirs, ...near];
  W.filmOccluders = [...F.occluders, ...theirs, ...F.trees]
    .filter((o) => Math.hypot(o.x, o.z) < 60)
    .map(({ x, z, r, h }) => ({ x, z, r, h }));
  const skyC = L.meta.dawn !== false && !L.sun.exact ? dawnSky(L.sun) : L.sun.sky;
  if (skyC && !F.ownLight) {
    const sh = r.rig0?.sh || r.sh;
    const up = [0, 1, 2].map((k) =>
      Math.max(1e-4, 0.282095 * sh[k] + 0.488603 * sh[4 + k] - 0.315392 * sh[24 + k] - 0.546274 * sh[32 + k]),
    );
    const g = up.map((u, k) => clamp(skyC[k] / u, 0.2, 5));
    for (let i = 0; i < 9; i++) for (let k = 0; k < 3; k++) sh[i * 4 + k] *= g[k];
  }
  if (F._stages?.length) {
    r.exStages ||= { preAo: [], postAo: [], postVol: [], prePost: [] };
    for (const { at, st, name } of F._stages) {
      st._e = { _on: true };
      (r.exStages[at] ||= []).push(st);
      r.stages[name] = st;
    }
  }
  {
    const pwH = F.height;
    if (W.terrain?.pwHeld) F.height = W.terrain.pwHeld;
    for (const [n, m] of loaded)
      if (m.ready) {
        try {
          m.ready(ctx);
        } catch (e) {
          fail(n, e);
        }
      }
    F.height = pwH;
  }
  const base = r.settings.shadowDistance,
    cc = r.computeCascades.bind(r);
  if (!F.ownLight)
    r.computeCascades = (c, aspect) => {
      const d =
        c.focusDist ||
        c.filmFocus ||
        Math.hypot(c.target[0] - c.position[0], c.target[1] - c.position[1], c.target[2] - c.position[2]);
      r.settings.shadowDistance =
        F.shadowDistance ?? (d > 40 ? clamp(Math.ceil((d * 2.5) / 50) * 50, base, 600) : base);
      return cc(c, aspect);
    };
  if (L.warnings.length) console.log('[film] ' + L.warnings.join('; '));
}
