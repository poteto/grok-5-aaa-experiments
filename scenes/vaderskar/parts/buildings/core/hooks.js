import { Geo } from './geo.js';
import * as hero from '../surf/hero/geo.js';
import * as walls from '../surf/walls/geo.js';
import * as roofs from '../surf/roofs/geo.js';
import * as detail from '../surf/detail/geo.js';
import * as chapel from '../surf/chapel/geo.js';
import * as marine from '../surf/marine/geo.js';
import * as tower from '../surf/tower/geo.js';

export const SLOTS = [
  { name: 'hero', geo: hero, pipe: 'houses', off: 8192, mat: 128, knob: 6 },
  { name: 'detail', geo: detail, pipe: 'houses', off: 512, mat: 64, knob: 0 },
  { name: 'walls', geo: walls, pipe: 'houses', off: 128, mat: 32, knob: 1 },
  { name: 'roofs', geo: roofs, pipe: 'houses', off: 256, mat: 48, knob: 2 },
  { name: 'chapel', geo: chapel, pipe: 'other', off: 1024, mat: 80, knob: 3 },
  { name: 'marine', geo: marine, pipe: 'other', off: 2048, mat: 96, knob: 4 },
  { name: 'tower', geo: tower, pipe: 'other', off: 4096, mat: 112, knob: 5 },
];
export const hookState = { skip: new Set(), warn: (m) => console.warn(m), failed: new Set(), options: {} };
let cache = {},
  cut = null,
  live = null;

export function skipSlots(skip, options) {
  hookState.skip = new Set(skip === true || skip === 'all' ? ['all'] : skip || []);
  if (options) hookState.options = options;
  cache = {};
  cut = null;
  live = null;
  for (const k of ['bx', 'beam']) Geo.prototype[k] = hasAround(k) ? wrap(k, (g, ...a) => BASE[k].apply(g, a)) : BASE[k];
}
const BASE = { bx: Geo.prototype.bx, beam: Geo.prototype.beam };
export const active = () =>
  live || (live = SLOTS.filter((s) => !hookState.skip.has(s.name) && !hookState.skip.has('all')));
export const isCut = (m) => (cut || (cut = new Set(active().flatMap((s) => s.geo.cutout || [])))).has(m);
export const houseCuts = () => active().some((s) => s.pipe === 'houses' && (s.geo.cutout || []).length);

function list(kind, name) {
  const key = kind + name;
  return (
    cache[key] ||
    (cache[key] = active()
      .map((s) => ({ s, fn: kind ? s.geo[kind] && s.geo[kind][name] : s.geo[name] }))
      .filter((e) => typeof e.fn === 'function'))
  );
}
export const hasAround = (name) => list('around', name).length > 0;
const applies = (s, g) => s.geo.anywhere || (s.pipe === 'houses') === !!g.house;

function fail(s, name, e) {
  const key = s.name + '.' + name;
  if (!hookState.failed.has(key)) {
    hookState.failed.add(key);
    hookState.warn(`surf/${s.name} ${name} failed: ${(e && e.stack) || e}`);
  }
}
const mark = (g) => ({
  nv: g.nv,
  ni: g.ni,
  np: g.panels.length,
  na: g.anchors.length,
  ns: g.solids.length,
  depth: g.stack.length,
  m: g.m,
  st: g.state(),
});
function undo(g, k) {
  g.nv = k.nv;
  g.ni = k.ni;
  g.panels.length = k.np;
  g.anchors.length = k.na;
  g.solids.length = k.ns;
  if (g.stack.length > k.depth) g.stack.length = k.depth;
  if (g.m !== k.m) {
    g.m = k.m;
    g._nm();
  }
  g.restore(k.st);
}

export function wrap(name, base) {
  return function (g, ...a) {
    const L = list('around', name);
    if (!L.length) return base(g, ...a);
    const run = (i, args) => {
      while (i < L.length && !applies(L[i].s, g)) i++;
      if (i >= L.length) return base(g, ...args);
      const { s, fn } = L[i],
        k = mark(g);
      let inner = null;
      try {
        return fn(
          (g2, ...b) => {
            try {
              return run(i + 1, b);
            } catch (e) {
              inner = e;
              throw e;
            }
          },
          g,
          ...args,
        );
      } catch (e) {
        if (e === inner) throw e;
        fail(s, 'around.' + name, e);
        undo(g, k);
        return run(i + 1, args);
      }
    };
    return run(0, a);
  };
}

export function stage(name, g, info, base) {
  return wrap(name, base)(g, info);
}

export function each(name, g, ...a) {
  for (const { s, fn } of list('', name)) {
    if (!applies(s, g)) continue;
    const k = mark(g);
    try {
      fn(g, ...a);
    } catch (e) {
      fail(s, name, e);
      undo(g, k);
    }
  }
}

export function call(name, ...a) {
  for (const { s, fn } of list('', name)) {
    try {
      fn(...a);
    } catch (e) {
      fail(s, name, e);
    }
  }
}
export const has = (name) => list('', name).length > 0;
skipSlots();
