//
import { GEO } from '../kit.js';
import { camera } from './surface.js';
import { dress } from './place.js';
import { loadMeadow } from './meadow.js';
import { GROW } from '../grow.js';

//
export async function shotCams() {
  const m = await import('../../../../vista/stage.js'),
    s = m.FILM_SHOTS[4],
    len = Math.min(3.2, s.t1 - s.t0 - 0.01);
  return [0, 0.5, 1].map((f) => {
    const q = m.filmCamera(s.t0 + len * f);
    return camera(Array.from(q.position), Array.from(q.target), q.fovY);
  });
}

const empty = () => ({ role: 'free', cover: false, pieces: [] });

export async function loadRock(env) {
  try {
    const set = await (env.rock || env.shared?.('chisel'));
    return set?.pieces?.length ? set : null;
  } catch (e) {
    console.warn('dress: no chisel rock', e?.message || e);
    return null;
  }
}

//
export async function loadGeology() {
  const g = { skew: 0.5, seeps: [] };
  try {
    const L = (await import('../chisel/layout.js')).LAYOUT,
      D = Math.PI / 180;
    const J = Object.values(L.joints || {});
    //
    if (J.length)
      g.skew = Math.min(
        0.7,
        Math.max(0.2, (J.reduce((a, j) => a + Math.abs((j.A || 0) - (j.B || 0)), 0) / J.length) * D),
      );
    for (const s of L.seeps || []) {
      const f = L.frames?.[s.in || 'a'];
      if (!f || !s.at) continue;
      const nx = Math.cos(f.az * D),
        nz = Math.sin(f.az * D),
        [u, y, w] = s.at;
      g.seeps.push([f.o[0] + nz * u + nx * w, y, f.o[2] - nx * u + nz * w]);
    }
  } catch (e) {}
  return g;
}

export async function build(env) {
  if (env.baking) return empty();
  const t0 = performance.now();
  const pre = Promise.all([loadMeadow(), loadGeology(), shotCams()]).catch((e) => e);
  const rock = await loadRock(env);
  if (!rock) return empty();
  const got = await pre,
    t1 = performance.now(),
    P = (k, d) => (env.param ? +env.param(k, d) : d);
  let D;
  try {
    const [kit, geology, cams] = got;
    GROW.kit = kit;
    GROW.sun = env.sun || GEO.sun;
    D = dress(rock, {
      sun: env.sun || GEO.sun,
      cams,
      kit,
      geology,
      track: env.layout?.trackProject,
      heightAt: env.heightAt,
      seed: P('dressseed', 11),
      amount: { density: P('dressdens', 1) },
    });
  } catch (e) {
    console.warn('dress: build failed', e?.stack || e);
  }
  if (!D) return empty();
  console.log(
    `dress: ${JSON.stringify(D.info.counts)} wait ${(t1 - t0).toFixed(0)} ms, build ${(performance.now() - t1).toFixed(0)} ms`,
  );
  return {
    role: 'free',
    cover: false,
    bake: false,
    detail: false,
    pieces: D.pieces,
    textures: D.textures,
    wgsl: D.wgsl,
  };
}
