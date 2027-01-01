//
//
import { GEO, unpackSet } from '../kit.js';
import { camera } from './util.js';
import { dressWall } from './place.js';
import { loadLook, LIGHT } from './plants.js';
import { forestHook, plantInForest } from './trees.js';
export { plantInForest };
import { rubble, mottle } from './mat.js';
import { grit } from './flint-cliff-grit.js';

export async function shotCams(shots = [6, 7]) {
  const out = [];
  try {
    const m = await import('../../../../vista/stage.js');
    for (const s of shots) {
      const S = m.FILM_SHOTS[s - 1];
      if (!S) continue;
      const n = s === 6 ? 3 : 4,
        t0 = s === 6 ? Math.max(S.t0, S.t1 - 2.9) : S.t0; //
      for (let i = 0; i < n; i++) {
        const f = (i + 0.5) / n;
        let C = null;
        if (m.filmCamera && S.t1 > S.t0) {
          const q = m.filmCamera(t0 + (S.t1 - t0) * f);
          if (q && q.position && q.target)
            C = camera(Array.from(q.position), Array.from(q.target), q.fovY || S.fov || 40, s);
        }
        if (!C && S.keys && S.keys.length) {
          const k = S.keys[Math.round(f * (S.keys.length - 1))];
          C = camera([k[1], k[2], k[3]], [k[4], k[5], k[6]], S.fov || 40, s);
        }
        if (C && Number.isFinite(C.e[0] + C.f[0] + C.t)) out.push(C);
      }
    }
  } catch (e) {}
  return out;
}

const empty = () => ({ role: 'free', cover: false, pieces: [], trees: [] });

export async function build(env) {
  if (env.baking) return empty();
  const P = (k, d) => {
    const v = env.param ? +env.param(k, d) : d;
    return Number.isFinite(v) ? v : d;
  };
  if (!P('talus', 1)) return empty();
  const t0 = performance.now();
  const wallP = Promise.resolve(env.shared ? env.shared('wall') : null).catch(() => null);
  const camP = shotCams(),
    nearP = env.hasClose === false ? [] : shotCams([5]),
    lookP = loadLook(),
    hookP = P('talustrees', 1) && env.ctx ? forestHook() : null;
  const kitP = env.load
    ? Promise.resolve()
        .then(() => env.load('terrain-flint-cliff-blocks.bin'))
        .then((b) => (b ? unpackSet(b) : null))
        .catch(() => null)
    : null;
  //
  await new Promise((r) => setTimeout(r, 0));
  const tt = performance.now(),
    textures = [rubble(), mottle(), ...grit(env.sun || GEO.sun)],
    texMs = performance.now() - tt;
  const wall = await wallP;
  if (!wall || !wall.pieces || !wall.pieces.length) return empty();
  const [cams, look, hook, avoid, kit] = await Promise.all([camP, lookP, hookP, nearP, kitP]);
  const t1 = performance.now();
  const base = (env.land && env.land.base) || {},
    heightAt = env.heightAt || base.heightAt;
  if (!heightAt) return empty();
  const L = env.layout || {};
  const waterAt = base.waterAt
    ? (x, z) => {
        const w = base.waterAt(x, z);
        return w == null ? null : typeof w === 'number' ? w : w.y;
      }
    : L.riverGuideX
      ? (x, z) => (Math.abs(x - L.riverGuideX(z)) < L.riverGuideHalfWidth(z) ? L.riverGuideY(z) : null)
      : null;
  //
  let footings = [].concat(wall.footings || []);
  try {
    const G = await import('../../../works/greatplan.js'),
      T = L.TRESTLE,
      sp = L.SPANS && L.SPANS[0];
    const Z = G.frozenFor && T && sp ? G.frozenFor(T.sStart, T.sEnd, sp.s0, sp.s1) : null;
    if (Z && Z.zones) footings = footings.concat(Z.zones);
  } catch (e) {}
  const trees = wall.trees || env.trees;
  const saved = { ...LIGHT };
  LIGHT.sun *= P('talussun', 1);
  LIGHT.amb *= P('talusamb', 1);
  let D = null;
  try {
    D = dressWall(wall, {
      sun: env.sun || GEO.sun,
      cams,
      look,
      layout: L,
      heightAt,
      waterAt,
      footings,
      forestAt: base.forestAt,
      forest: !!P('talustrees', 1),
      trees,
      avoid,
      kit,
      textures,
      seed: P('talusseed', 7),
      density: P('talusdens', 1),
      veg: P('talusveg', 1),
      tris: P('talustris', 0.6),
      fans: P('talusfans', 5),
      colonies: P('taluscols', 12),
      cover: !!P('taluscover', 1),
    });
  } catch (e) {
    console.warn('talus: build failed', (e && e.stack) || e);
  } finally {
    Object.assign(LIGHT, saved);
  }
  if (!D) return empty();
  //
  const spots = D.trees.map(({ x, y, z, h, sp, q, yaw }) => ({ x, y, z, h, sp, q, yaw, bush: false }));
  if (hook && !env.ctx.forest && !env.deferTrees)
    try {
      plantInForest(hook, spots);
    } catch (e) {
      console.warn('talus: trees unavailable', e);
    }
  const g = P('talusgain', 1);
  if (g !== 1) for (const p of D.pieces) if (p.name !== 'talus-plants') p.gain = g;
  console.log(
    `talus: ${JSON.stringify(D.info.counts)} wait ${(t1 - t0).toFixed(0)} ms, build ${(performance.now() - t1 + texMs).toFixed(0)} ms ${JSON.stringify(D.info.ms)}`,
  );
  D.info.trees = spots;
  if (env.ctx)
    try {
      env.ctx.talus = D.info;
    } catch (e) {}
  return {
    role: 'free',
    cover: D.cover,
    trees: spots,
    bake: false,
    detail: false,
    pieces: D.pieces,
    textures: D.textures,
    wgsl: D.wgsl,
  };
}
