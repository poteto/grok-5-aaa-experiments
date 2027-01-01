import { CPU } from '../cpu-list.js';
import { holdExtra, addExtra, EXTRA } from './slots.js';

export const OWN = [
  'foxbody',
  'foxlega',
  'foxleap',
  'foxeyes',
  'foxcoat',
  'foxhead',
  'foxlife',
  'foxvole',
  'foxsave',
  'foxfur',
  'foxform',
  'foxmuscle',
  'foxlight',
  'foxaux',
];
export const SHIP = { gen: {} };
const own = (n) => OWN.includes(n);
const ALL = CPU.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
export const FX = ALL.slice();
const obj = (v) => v && typeof v === 'object' && !Array.isArray(v);
export function fxMerge(a, b) {
  const o = { ...a };
  for (const k in b) o[k] = obj(b[k]) && obj(o[k]) ? fxMerge(o[k], b[k]) : b[k];
  return o;
}
for (const c of ALL) if (c.ship) SHIP.gen[c.name] = fxMerge(c.ship, SHIP.gen[c.name] || {});
export function fxGen(o) {
  const off = new Set(o?.fxOff || []);
  FX.splice(0, FX.length, ...ALL.filter((c) => !own(c.name) || !(off.has(c.name) || off.has('*'))));
  if (o && Object.keys(SHIP.gen).length) Object.assign(o, fxMerge(SHIP.gen, o));
  return o;
}
const fail = (c, k, e) => {
  const m = `[fx ${c.name}.${k}] ${e?.stack || e}`;
  console.error(m);
  (globalThis.__fxErr ||= []).push(m);
};
export async function fxFold(k, v, ...a) {
  for (const c of FX)
    if (c[k]) {
      if (!own(c.name) && k === 'specimen') {
        v = (await c[k](v, a[0])) || v;
        continue;
      }
      try {
        const t0 = performance.now();
        const r = await c[k](v, ...a);
        (api.ms ||= {})[c.name + '.' + k] = Math.round(performance.now() - t0);
        if (r && typeof r === 'object') v = r;
      } catch (e) {
        fail(c, k, e);
      }
    }
  return v;
}
export const fxLook = () => Object.assign({}, ...FX.map((c) => c.lookSet || {}));
let api = {};
export async function fxBody(src, a) {
  api = a;
  src.mesh.index = Uint32Array.from(src.mesh.index);
  src.mesh.count = src.mesh.pos.length / 3;
  src.fx = {};
  src = await fxFold('body', src, api);
  src.mesh.index = Uint32Array.from(src.mesh.index);
  src.mesh.count = src.mesh.pos.length / 3;
  api.fx = { ...(src.fx || {}) };
  return src;
}
export function fxGroom(src) {
  const each =
    (k) =>
    (...a) => {
      for (const c of FX)
        if (c[k]) {
          try {
            c[k](...a);
          } catch (e) {
            fail(c, k, e);
          }
        }
    };
  const g0 = src.groomEdit,
    c0 = src.coatEdit,
    g1 = each('groomEdit'),
    c1 = each('coatEdit');
  if (FX.some((c) => c.groomEdit))
    src.groomEdit = (...a) => {
      g0?.(...a);
      g1(...a);
    };
  if (FX.some((c) => c.coatEdit))
    src.coatEdit = (...a) => {
      c0?.(...a);
      c1(...a);
    };
  src.groomParams = Object.assign({}, src.groomParams, ...FX.map((c) => c.groomParams || {}));
  src.look = Object.assign({}, src.look, ...FX.map((c) => c.look || {}));
}
export function fxKeep(s) {
  api.at = s.at;
  delete s.at;
  s.fx = api.fx || {};
  return s;
}
export const fxSpec = (s, o) => fxFold('specimen', s, o || {}, api);
export const fxForms = async (F, s) => holdExtra(await fxFold('forms', F, s, api), s);
export async function fxPacked(P, s) {
  addExtra(P);
  await fxFold('packed', P, s, api);
  await fxFold('late', P, s, api);
  s.fx = { ...s.fx, ms: api.ms || {} };
  if (globalThis.__fxErr) s.fx.err = globalThis.__fxErr;
}

let WS = null,
  map = null,
  mapFor = null;
const XW = new Float32Array(EXTRA);
export const fxExtra = () => XW;
const ev = (s, t) => {
  const w = s.weights,
    f = Math.min(w.length - 1.0001, Math.max(0, (t - s.t0) * s.hz)),
    i = Math.floor(f);
  return w[i] + (w[i + 1] - w[i]) * (f - i);
};
export function fxWeights(w, FORM, mats, t, I) {
  WS ||= FX.filter((c) => c.weights);
  const X = FORM?.extra;
  if ((!WS.length && !X) || !w || !FORM) return w;
  if (mapFor !== FORM.driver) {
    mapFor = FORM.driver;
    map = {};
    FORM.index.forEach((j, i) => (map[FORM.names[i]] = j));
  }
  const o = {};
  for (const k in map) o[k] = w[map[k]];
  if (X) for (const s of X) o[s.name] = ev(s, t);
  for (const c of WS) {
    try {
      c.weights(o, mats, t, I);
    } catch (e) {
      if (!c.__w) {
        c.__w = 1;
        fail(c, 'weights', e);
      }
    }
  }
  if (X) for (let i = 0; i < X.length; i++) XW[i] = o[X[i].name] || 0;
  const out = Array.from(w);
  for (const k in map) out[map[k]] = o[k];
  return out;
}
