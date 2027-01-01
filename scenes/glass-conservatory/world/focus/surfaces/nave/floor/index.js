import { spdPaveHook } from './spd.js';
import { wrapB, WLIB } from '../../bkit.js';
import { views, seen } from '../../../foliage/j7/geo.js';
import { GAIN, common, body, pave, film } from './shade.js';
import { SHEETS } from './plan.js';
import { FLOOR_MAP_WGSL } from '../../floor-wet.js';
import { VERTEX, dress } from './dress.js';
import { buildCurbs, curbMask, split } from './curb.js';
import { loadItems, buildLitter } from './litter.js';

const MAT = 'nave_floor';
const tile = (n, ext = 'jpg', cav = 0.8) => ({
  name: 'nave_floor_' + n,
  h: `${n}-h.png`,
  m: `${n}-m.${ext}`,
  gain: GAIN[n] ?? 1,
  cav,
});

function addSheets(g) {
  const n0 = g.position.length / 3,
    map = new Map(),
    P = [],
    I = [];
  const key = (x, z) => Math.round(x * 10) + ',' + Math.round(z * 10);
  const H = new Map();
  for (const [x, z, y] of SHEETS)
    for (const [a, b] of [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 0],
    ]) {
      const k = key(x + a * 0.1, z + b * 0.1);
      H.set(k, Math.max(H.get(k) ?? -9, y));
    }
  const v = (x, z) => {
    const k = key(x, z);
    let i = map.get(k);
    if (i == null) {
      i = n0 + P.length / 3;
      map.set(k, i);
      P.push(x, H.get(k) + 0.012, z);
    }
    return i;
  };
  for (const [x, z] of SHEETS) {
    const a = v(x, z),
      b = v(x, z + 0.1),
      c = v(x + 0.1, z + 0.1),
      d = v(x + 0.1, z);
    I.push(a, b, c, a, c, d);
  }
  const n = P.length / 3,
    grow = (A, w, fill) => {
      const B = new Float32Array((n0 + n) * w);
      B.set(A);
      for (let i = 0; i < n; i++) B.set(fill(i), (n0 + i) * w);
      return B;
    };
  const index = new Uint32Array(g.index.length + I.length);
  index.set(g.index);
  index.set(I, g.index.length);
  return {
    ...g,
    position: grow(g.position, 3, (i) => P.slice(i * 3, i * 3 + 3)),
    normal: grow(g.normal, 3, () => [0, 1, 0]),
    uv: grow(g.uv, 2, () => [1, 1]),
    color: grow(g.color, 4, () => [1, 1, 1, 1]),
    wind: grow(g.wind, 4, () => [0, 0, 0, 0]),
    extra: grow(g.extra, 4, () => [0, 0, 0, 0.5]),
    index,
  };
}
function filmShade(src, K, T) {
  const A = 'fn transparentShade(si: SurfaceIn) -> vec4f {';
  if (!src.includes(A)) return null;
  return (
    src.replace(A, 'fn srfNaveFloorPrevT(si: SurfaceIn) -> vec4f {') +
    K.wgsl +
    common(T) +
    film(T) +
    `
fn transparentShade(si: SurfaceIn) -> vec4f {
  let k = srfNaveFloorWet();
  if (si.uv.x > 0.5) { if (k <= 0.0) { return vec4f(0.0); } return srfNaveFloorFilm(si) * k; }
  if (k <= 0.0 || fwClay(si.wp) > 0.5) { return srfNaveFloorPrevT(si); }
  if (k >= 1.0) { return vec4f(0.0); }
  return srfNaveFloorPrevT(si) * (1.0 - k);
}`
  );
}

export default {
  textures: [
    tile('plana', 'png', 0),
    tile('planb', 'png', 0),
    tile('stone'),
    tile('grain'),
    tile('cover'),
    tile('tool'),
  ],
  materials(M, { engine, tex, K, tune }) {
    const src = M.pave?.wgsl;
    if (!src?.includes('fn srfFloor(') || tex.nave_floor_stone == null) return;
    const g = (n) => tex['nave_floor_' + n];
    const T = {
      a: g('plana'),
      b: g('planb'),
      stone: g('stone'),
      grain: g('grain'),
      cover: g('cover'),
      tool: g('tool'),
      clay: src.includes('fn srfFloorClay('),
    };
    M.pave = wrapB({ ...M.pave, wgsl: pave(src, T) }, body(T), K.wgsl + common(T), 'srfNaveFloor');
    spdPaveHook(engine, tune);
    M[MAT] = {
      kind: 'custom',
      name: MAT,
      wgsl: K.wgsl + WLIB + FLOOR_MAP_WGSL + common(T) + dress(T),
      vertexWgsl: VERTEX,
      doubleSided: true,
      noMerge: true,
      noGI: true,
    };
    const st = (engine.naveFloor = { items: loadItems(), stats: {} });
    st.items.catch(() => 0);
    const add = engine.addObject;
    if (add)
      engine.addObject = (o) => {
        if (o?.name === 'puddles' && o.material?.wgsl?.includes('fn srfRefl(') && o.geometry?.uv) {
          try {
            const w = filmShade(o.material.wgsl, K, T);
            if (w) {
              o = { ...o, geometry: addSheets(o.geometry), material: { ...o.material, wgsl: w } };
              st.stats.film = 1;
            }
          } catch (e) {
            console.error('nave floor film: ' + e);
            if (tune?.strict) throw e;
          }
        }
        return add(o);
      };
  },
  async late(parts, { engine, opts, tune }) {
    const st = engine?.naveFloor;
    if (!st || opts?.draft) return parts;
    const V = views(3),
      size = (x, z) => seen(V, x, 0.05, z, 1, 0.3);
    const out = [],
      mine = (name, m, castShadow) => {
        if (m.ni) {
          out.push({
            name: 'nave_floor-' + name,
            mat: MAT,
            geometry: m.build(),
            lod: false,
            castShadow,
            doubleSided: true,
          });
          st.stats[name] = m.tris;
        }
      };
    let grow = [];
    const res = parts.map((p) => {
      if (p.name !== 'arch-wing-stone' || !p.geometry?.index) return p;
      const mask = curbMask(p.geometry);
      if (!mask.some(Boolean)) return p;
      const { perf, ...rest } = p;
      out.push({ ...rest, name: 'nave_floor-old', geometry: split(p.geometry, mask, 1) });
      const C = buildCurbs((x, z) => {
        const k = size(x, z);
        return k > 0.6 ? 0.012 : k > 0.25 ? 0.02 : 0.035;
      });
      mine('curb', C.mesh, true);
      mine('bank', C.soil, false);
      grow = C.grow;
      return { ...rest, geometry: split(p.geometry, mask, 0) };
    });
    for (const e of buildLitter((await st.items).concat(grow), (x, z) => {
      const k = size(x, z);
      return k > 0.6 ? 2 : k > 0.2 ? 1 : 0;
    }))
      mine('litter' + e.key, e.m, e.cast);
    st.items = null;
    return res.concat(out);
  },
  object(p, o, engine) {
    if (o && engine?.naveFloor && p.name?.startsWith('nave_floor-')) o.naveFloor = p.name === 'nave_floor-old' ? -1 : 1;
    return o;
  },
  build({ r, K }) {
    const objs = (r.objects || []).filter((o) => o.naveFloor);
    if (!objs.length) return null;
    const apply = () => {
      const on = K.get(-1) > -0.5 && K.get(5) > -0.5;
      for (const o of objs) o.visible = o.naveFloor > 0 === on;
    };
    apply();
    return { update: apply };
  },
};
