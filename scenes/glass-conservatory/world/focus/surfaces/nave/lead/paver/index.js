import { BLIB, WLIB } from '../../../bkit.js';
import * as C from '../../../b/clayA-plan.js';
import * as M from './model.js';
import * as MS from './mesh.js';
import { TABLE } from './table.js';
import { common, body, main, water, film, trim, depthOf } from './shade.js';

const TEX = 'nave_brick_paver';

const knobOf = (K) => Math.max(0, 1 + K.get(0));
const builtAt = (K) => Math.min(2, knobOf(K) * depthOf(Math.max(1, K.strength())));

export default {
  textures: [{ name: TEX, h: 'relief-h.png', m: 'relief-m.png', gain: 1, cav: 1 }],
  materials(Mt, { engine, r, tex, K, tune }) {
    const m = Mt.pave,
      L = tex[TEX];
    if (L == null || !m?.wgsl?.includes('fn srfClayAEval(') || knobOf(K) <= 0.01) return;
    const o = { L, K };
    const head = K.wgsl + common(o);
    let src = water(trim(m.wgsl)).replace(/fn materialSurface\s*\(/, 'fn srfNaveBrickPPrev(');
    if (!src.includes('struct SrfF ')) src += WLIB;
    if (!src.includes('fn srfAdd(')) src += BLIB;
    const mat = (Mt[TEX] = {
      ...m,
      kind: 'custom',
      name: TEX,
      noMerge: true,
      noGI: true,
      translucentShadow: false,
      wgsl: head + src + body() + main('srfNaveBrickPPrev'),
    });
    const st = (engine.naveBrickPaver = {
      stats: {},
      objs: [],
      mat,
      depth: builtAt(K),
      joint: Math.min(2, Math.max(0, 1 + K.get(1))),
    });
    const add = r.addObject.bind(r);
    r.addObject = (ob) => {
      if (ob?.name === 'puddles' && ob.material?.wgsl?.includes('fn srfClayAFilm(') && ob.geometry?.uv) {
        try {
          ob = { ...ob, material: { ...ob.material, wgsl: head + film(ob.material.wgsl) } };
          st.stats.film = 1;
        } catch (e) {
          console.error('paver film: ' + e);
          if (tune?.strict) throw e;
        }
      }
      return add(ob);
    };
  },
  object(p, o, engine) {
    const st = engine?.naveBrickPaver;
    if (!st || engine.genOpts?.draft) return o;
    const g = o.geometry;
    if (p.name === 'arch-wing-pave' && g?.uv && !st.done) {
      const t0 = performance.now();
      st.done = true;
      const S = MS.survey(g);
      if (!S.cells.size) return o;
      const T = M.decode(TABLE, st.depth);
      let same = 0,
        all = 0;
      for (const c of S.cells.values()) {
        const P = T.get(c.k);
        if (!P || !c.full) continue;
        all++;
        if (Math.abs(P.ew - c.ex[3]) < 1e-3 && Math.abs(P.cr - c.col[0]) < 0.003) same++;
      }
      st.stats.same = same + '/' + all;
      st.objs.push({
        material: o.material,
        gen: o.gen,
        lod: false,
        name: TEX + '-old',
        geometry: MS.subset(g, (t) => S.mine[t]),
        castShadow: false,
        bp: false,
      });
      const r = MS.moved(g, S, T, MS.bedOf(T, S), st.joint);
      st.stats.tris = r.tris;
      st.objs.push({
        material: st.mat,
        lod: false,
        name: TEX,
        geometry: r.geometry,
        castShadow: false,
        noGI: true,
        bp: true,
      });
      o.geometry = MS.subset(g, (t) => !S.mine[t]);
      delete o.perf;
      st.stats.ms = Math.round(performance.now() - t0);
    } else if (p.name === 'arch-wing-soil' && g?.index && !st.soil) {
      st.soil = true;
      const P = g.position,
        I = g.index,
        { FL } = M;
      const under = (v) =>
        Math.abs(P[v * 3 + 1] + 0.03) < 0.003 && P[v * 3 + 2] < FL.z1 + 0.15 && P[v * 3 + 2] > FL.z0 - 0.1;
      const pick = (t) => under(I[t * 3]) && under(I[t * 3 + 1]) && under(I[t * 3 + 2]);
      const low = MS.subset(g, pick);
      if (!low.index.length) return o;
      const Q = low.position.slice();
      for (let i = 0; i < Q.length; i += 3) {
        const x = Q[i],
          z = Q[i + 2],
          e = Math.min(C.edgeAt(x, z), FL.z1 - z, z - FL.z0 - 0.3);
        Q[i + 1] -= 0.1 * C.ss(0.1, 0.4, e);
      }
      const base = { material: o.material, gen: o.gen, lod: false, castShadow: false };
      st.objs.push(
        { ...base, name: TEX + '-bed0', geometry: low, bp: false },
        { ...base, name: TEX + '-bed1', geometry: { ...low, position: Q }, noGI: true, bp: true },
      );
      o.geometry = MS.subset(g, (t) => !pick(t));
      delete o.perf;
    }
    return o;
  },
  build({ engine, r, K }) {
    const st = engine.naveBrickPaver;
    if (!st?.objs.length) return null;
    let live = null;
    const apply = () => {
      live ||= r.objects.filter((o) => o.bp != null);
      const on = K.strength() > 0.01;
      for (const o of live) o.visible = o.bp === on;
    };
    return { objects: st.objs, update: apply };
  },
};
