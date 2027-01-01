import * as __forge from '../forest/forge-stable.js';
import { clearFanCover } from '../terrain/flint/talus/flint-cliff-fans.js';
import { groveCover } from '../terrain/flint/p4grove/cover.js';
import { cover as flintCover } from '../terrain/flint/index.js';
//
import { KINDS, K } from './shapes.js';
import { cameras, place, STRIDE } from './place.js';
import { buildTemplates, makeRenderer, palettes } from './render.js';
import { buildDrape, drawDrape, traceDrape } from './drape.js';
import { windAdapter, loadMotion } from './wind.js';
import { loadGround, replant } from './verge-data.js';
import { dressMeadow, MEADOW } from './meadow.js';
import { plantWake } from './wake-plants.js';
import { prepareWear } from './wear/index.js';
import { shelfCover, shelfVerge } from './ascent/index.js';
import { chasmCover } from './chasm-wild.js';

//
function traceMeshes(C, P, tmpl, pal, M, t) {
  const D = P.data,
    cam = C.api.shotCamera?.(t, null),
    groups = new Map(),
    meshes = [];
  let f = [0, 0, 0];
  if (cam) {
    f = [0, 1, 2].map((i) => cam.target[i] - cam.position[i]);
    const l = Math.hypot(...f);
    f = f.map((v) => v / l);
  }
  const nv = (i) => {
    const T = tmpl.T[i];
    let m = 0;
    for (let j = T.first; j < T.first + T.count; j++) m = Math.max(m, tmpl.ia[j]);
    return m + 1;
  };
  for (let i = 0; i < (P.sets ? P.sets.split : P.n); i++) {
    const o = i * STRIDE,
      kv = D[o + 7],
      k = KINDS[kv >> 2],
      s = D[o + 3],
      sy = D[o + 5];
    let d = 30;
    if (cam) {
      const v = [D[o] - cam.position[0], D[o + 1] - cam.position[1], D[o + 2] - cam.position[2]],
        w = v[0] * f[0] + v[1] * f[1] + v[2] * f[2];
      d = Math.hypot(...v);
      if (w < -6 || d > (k.mass ? 240 : k.solid || k.cast ? 160 : 90)) continue;
      d *= Math.tan(((cam.fovY || 40) * Math.PI) / 360) / 0.364;
    }
    const lod = d < k.lodD[0] * 2 ? 0 : d < k.lodD[1] * 2 ? 1 : 2,
      tint = k.solid ? (D[o + 11] > 0.4 ? 1 : 0) : D[o + 10] > 0.5 ? 1 : 0,
      key = (kv * 3 + lod) * 2 + tint;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = []));
    const c = Math.cos(D[o + 4]) * s,
      q = Math.sin(D[o + 4]) * s,
      gx = D[o + 8] * k.drape,
      gz = D[o + 9] * k.drape;
    g.push(c, gx * c - gz * q, -q, 0, sy, 0, q, gx * q + gz * c, c, D[o], D[o + 1], D[o + 2]);
  }
  const ch = M?.ALBEDO?.char || [0.045, 0.042, 0.04];
  for (const [key, xf] of groups) {
    const ti = key >> 1,
      tint = key & 1,
      T = tmpl.T[ti],
      k = KINDS[(ti / 12) | 0],
      n = nv(ti),
      pl = pal[k.pal];
    const pos = new Float32Array(n * 3),
      nor = new Float32Array(n * 3),
      alb = new Float32Array(n * 3),
      tr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const o = (T.base + i) * 12,
        V = tmpl.va,
        part = V[o + 11] | 0,
        r = V[o + 11] - part;
      let col = pl[[tint, 2 + tint, 4, 5][part] ?? tint];
      if (k.pal === 'wood') col = tint ? ch.map((x) => x * 1.5) : pl[part === 4 ? 1 : 0];
      else if (k.pal === 'stone') col = pl[1].map((x) => x * 0.85);
      for (let c = 0; c < 3; c++) {
        pos[i * 3 + c] = V[o + c] + V[o + 4 + c];
        nor[i * 3 + c] = V[o + 8 + c];
        alb[i * 3 + c] = col[c] * (0.8 + 0.4 * r);
        if (k.flex && part !== 2) tr[i * 3 + c] = alb[i * 3 + c] * [0.6, 0.5, 0.3][c];
      }
    }
    meshes.push({
      positions: pos,
      normals: nor,
      indices: tmpl.ia.subarray(T.first, T.first + T.count),
      albedo: alb,
      ...(k.flex ? { transmit: tr, f0: 0.03 } : {}),
      transforms: new Float32Array(xf),
    });
  }
  return meshes;
}

export default {
  name: 'cover',
  lateAfter: 'physics',
  async init(ctx) {
    let S = {};
    try {
      S = await import('../../world/geo/site.js');
    } catch {}
    const L = ctx.layout,
      ref = ctx.quality === 'ref',
      t0 = performance.now();
    let M = null;
    try {
      M = await import('../../lib/materials/index.js');
    } catch {}
    const C = await cameras(L);
    const P = place(ctx, S, C, (ctx.param?.('cvn', 90000) ?? 90000) * (ref ? 2 : 1));
    //
    const G = ctx.quality === 'ref' ? null : loadGround(ctx);
    if (G)
      try {
        replant(P, G, STRIDE, KINDS, S.SLIP_ZONE);
      } catch (e) {
        console.warn('ground:', e);
      }
    const cn =
      G && (ctx.param?.('canopy', 1) ?? 1) && (ctx.param?.('cnmeadow', MEADOW.on) ?? 1)
        ? dressMeadow(P, STRIDE, K, KINDS, S.SLIP_ZONE)
        : null;
    __forge.coverIn(ctx, P);
    shelfCover(ctx, P, STRIDE, K, KINDS);
    const wear = await prepareWear(ctx, P, C, K, KINDS, STRIDE, S.SLIP_ZONE);
    __forge.coverOut(ctx, P);
    flintCover(ctx, P, STRIDE, KINDS);
    shelfVerge(P, STRIDE, K, KINDS);
    chasmCover(ctx, P, STRIDE, K, KINDS);
    clearFanCover(ctx, P, STRIDE);
    groveCover(ctx, P, STRIDE, KINDS);
    const pal = palettes(M);
    const useDrape = !!(ctx.param?.('cvdrape', 1) ?? 1);
    let tmpl = null,
      drape = null;
    const getDrape = () => (useDrape ? (drape ||= buildDrape(ctx, P)) : null);
    const getTmpl = () => (tmpl ||= buildTemplates(ctx));
    const traceInput = (t) => {
      const meshes = traceMeshes(C, P, getTmpl(), pal, M, t ?? 0),
        D = getDrape(),
        m = D && traceDrape(D, pal);
      if (m) meshes.push(m);
      return { meshes };
    };
    //
    const bake = () => {
      const pos = new Float32Array([0, 1, 0, 1, 0, 0, 0, 0, 1, -1, 0, 0, 0, 0, -1]),
        nor = new Float32Array([0, 1, 0, 0.8, 0.6, 0, 0, 0.6, 0.8, -0.8, 0.6, 0, 0, 0.6, -0.8]),
        idx = new Uint32Array([0, 2, 1, 0, 3, 2, 0, 4, 3, 0, 1, 4]);
      const g = { berry: [], alder: [], stone: [], wood: [] };
      for (let i = 0; i < P.n; i++) {
        const o = i * STRIDE,
          D = P.data,
          k = KINDS[D[o + 7] >> 2];
        const key = k.pal;
        if (!g[key] || D[o + 3] < 0.3) continue;
        let r = D[o + 3] * 0.6,
          h = D[o + 5] * 0.8;
        if (k.i === K.limb) continue;
        if (k.i === K.bole) {
          r *= 0.6;
          h = 0.4;
        } else if (k.i === K.stump || k.i === K.stub) {
          r = D[o + 3];
          h = D[o + 5];
        }
        g[key].push(r, 0, 0, 0, h, 0, 0, 0, r, D[o], D[o + 1], D[o + 2]);
      }
      return {
        meshes: Object.entries(g)
          .filter((e) => e[1].length)
          .map(([k, x]) => ({
            positions: pos.slice(),
            normals: nor,
            indices: idx,
            albedo: pal[k][0].slice(),
            transforms: new Float32Array(x),
            coverage: k === 'berry' || k === 'alder' ? 0.5 : 1,
          })),
      };
    };
    if (ctx.baking) return { bakeInput: bake, traceInput };
    const lib = (ctx.param?.('cvmotion', 1) ?? 1) ? await loadMotion() : null;
    try {
      await lib?.foliagePhysics?.(ctx, {});
    } catch {}
    //
    if (!lib) {
      const front0 = L.trainFrontS?.(0) ?? -130;
      ctx.contributePhysics?.((desc) => {
        if (desc.plants && !Array.isArray(desc.plants)) return;
        desc.plants ||= [];
        const seen = new Set();
        let c = 0;
        for (let i = 0; i < P.n && c < 30; i++) {
          const s = P.where[i * 2],
            lat = P.where[i * 2 + 1],
            o = i * STRIDE,
            k = P.data[o + 7] >> 2;
          if (
            Math.abs(lat) > 5 ||
            s < front0 - 20 ||
            s > (L.TRESTLE?.sStart ?? -44) ||
            !(k === K.headed || k === K.tussock)
          )
            continue;
          const key = Math.round(s / 4);
          if (seen.has(key)) continue;
          seen.add(key);
          c++;
          desc.plants.push({
            kind: 'grass',
            position: [P.data[o], P.data[o + 1], P.data[o + 2]],
            height: P.data[o + 5],
            shed: 0.1,
            shedKind: 'straw',
            shedByTrain: true,
          });
        }
      });
    }
    const placeMs = performance.now() - t0;
    const byKind = {};
    for (let i = 0; i < P.n; i++) {
      const nm = KINDS[P.data[i * STRIDE + 7] >> 2].name;
      byKind[nm] = (byKind[nm] || 0) + 1;
    }
    ctx.cover = {
      stats: { n: P.n, placeMs: Math.round(placeMs), byKind, ...(cn ? { canopy: cn } : {}) },
      density: P.perM2,
    };
    if (wear) ctx.cover.wear = wear;
    if (!P.n) return {};
    getTmpl();
    getDrape();
    ctx.cover.stats.buildMs = Math.round(performance.now() - t0);
    let R = null,
      wind = null,
      undraw = null;
    return {
      async lateInit(c) {
        const t1 = performance.now();
        wind = await windAdapter(c, lib);
        let PW = P;
        if (wind.stemWGSL)
          try {
            PW = plantWake(c, P, STRIDE, K, KINDS);
            ctx.cover.wake = PW.wake;
          } catch (e) {
            console.warn('wake:', e);
          }
        try {
          R = await makeRenderer(c, PW, tmpl, wind, M);
        } catch (e) {
          if (wind.source === 'fallback') throw e;
          console.warn('cover: shared motion failed, using local wind', e.message);
          wind = await windAdapter(c, lib, true);
          R = await makeRenderer(c, P, tmpl, wind, M);
        }
        if (drape) undraw = drawDrape(c, drape, pal, M, wind);
        wear?.start?.(c);
        Object.assign(ctx.cover.stats, {
          lateMs: Math.round(performance.now() - t1),
          motion: wind.source,
          prelit: R.pre,
        });
        ctx.cover.swayAt = wind.sway;
      },
      update: (t, fr) => R?.update(t, fr),
      prepare: (e, fr) => R?.prepare(e, fr),
      bakeInput: bake,
      traceInput,
      dispose() {
        undraw?.();
        wear?.dispose?.();
        R?.dispose();
        wind?.dispose();
      },
    };
  },
};
