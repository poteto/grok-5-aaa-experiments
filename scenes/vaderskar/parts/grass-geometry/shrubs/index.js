import { vkc, vkcFetch } from './vkc.js';

import { rng, clamp, norm, fbm } from './util.js';
import { loadPlants, createLeafRenderer, leafTextures } from './leaves.js';
import { scatter } from './place.js';

export async function createGrass(env) {
  const none = { update() {}, stats: () => ({ instances: 0 }), dispose() {} };
  if (env.layers && env.layers.shrubs === false) return none;
  const { device: dev, ground: G, layout: L } = env;
  const P = (k, d) => (env.param ? +env.param(k, d) : d);
  const seed = env.seed | 0 || 1,
    t0 = performance.now(),
    tm = {};
  const loading = env.load('plants.bin');
  const K = {
    albedo: [1, 0.4, 2],
    translucency: [1, 0, 3],
    selfShadow: [1, 0, 2],
    skyLight: [1, 0, 3],
    sway: [1, 0, 4],
    gloss: [1, 0, 3],
    ageing: [1, 0, 2],
    detail: [1, 0.3, 3],
  };
  const params = {
      debug: 0,
      extShadow: 1,
      contrast: 1,
      bounce: 1,
      wrap: 0.1,
      finePx: 16,
      forceLod: -1,
      cast: 1,
      tt: 0,
      hide: 0,
      midPx: 9,
      fullPx: 5.5,
    },
    knobs = {};
  for (const k in K) {
    params[k] = K[k][0];
    knobs[k] = { value: K[k][0], min: K[k][1], max: K[k][2], step: 0.01 };
  }
  knobs.debug = 0;
  for (const k in params) params[k] = P(k, params[k]);
  const lib = loadPlants(await vkc(await loading));
  tm.load = Math.round(performance.now() - t0);
  const heroes = (G.heroes || L.shrubs || []).filter((h) => h && Number.isFinite(h.x) && Number.isFinite(h.z));
  const byHero = {},
    byForm = {};
  for (const m of lib.models) {
    if (m.hero) (byHero[m.hero] ||= []).push(m);
    else if (m.lib) (byForm[m.lib] ||= []).push(m);
  }
  const clearAt = G.clearAt
    ? (x, z) => G.clearAt(x, z)
    : (x, z) => {
        const c = L.clearance?.(x, z);
        return c < 1e6 ? Math.max(0, c - G.heightAt(x, z)) : 99;
      };
  let t1 = performance.now();
  const apart = !!(env.layers?.scrubApart || env.taken?.has?.('scrub')) && typeof G.nearAt === 'function';
  const authored = heroes.some((h) => byHero[h.id]);
  let list = P('scatter', 1)
    ? scatter(G, L, seed, heroes, {
        density: P('density', 1),
        shots: env.shots || L.shots || [],
        authored,
        only: apart ? (x, z) => G.nearAt(x, z) > 0.5 : null,
      })
    : [];
  if (G.stage)
    list = list.filter((s) => G.stage.keep('shrubs', s.x, s.z) >= 0.5 && G.stage.keep('grass', s.x, s.z) >= 0.3);
  let crowns = null;
  if (typeof G.underCrown === 'function') list = list.filter((s) => !G.underCrown(s.x, s.z, s.r));
  else
    try {
      crowns = env.ctx?.get?.('trees.crowns');
    } catch {}
  if (Array.isArray(crowns) && crowns.length) {
    const C = 16,
      grid = new Map(),
      key = (i, j) => (i + 1024) * 4096 + j + 1024;
    for (const c of crowns) {
      if (!c || !(c.r > 0)) continue;
      const e = c.r + 2;
      for (let j = Math.floor((c.z - e) / C); j <= Math.floor((c.z + e) / C); j++)
        for (let i = Math.floor((c.x - e) / C); i <= Math.floor((c.x + e) / C); i++) {
          const k = key(i, j);
          let a = grid.get(k);
          if (!a) grid.set(k, (a = []));
          a.push(c);
        }
    }
    list = list.filter(
      (s) =>
        !(grid.get(key(Math.floor(s.x / C), Math.floor(s.z / C))) || []).some(
          (c) => Math.hypot(c.x - s.x, c.z - s.z) < c.r + 0.5 * s.r,
        ),
    );
  }
  tm.scatter = Math.round(performance.now() - t1);
  const plants = [],
    kept = [];
  const swayOf = (m, H) => (m.sway ?? 1) * clamp(H / 1.5, 0.5, 1.4);
  const pick = (form, s) => {
    const v = byForm[form] || byForm.ragged;
    return v && v[s % v.length];
  };
  heroes.forEach((hb, i) => {
    const id = hb.id ?? 'h' + i;
    if (env.taken?.has?.(id)) return;
    const h0 = hb.h || 1.5,
      r0 = hb.r || 1,
      y = G.heightAt(hb.x, hb.z);
    let ms = byHero[id];
    if (ms && hb.form && ms[0].form && ms[0].form !== hb.form) ms = null;
    if (ms)
      for (const m of ms) {
        const sx = r0 / m.r,
          sy = h0 / m.h;
        plants.push({
          m,
          x: hb.x,
          y,
          z: hb.z,
          sx,
          sy,
          rot: 0,
          drape: m.drape,
          tint: m.tint,
          phase: i * 0.37,
          sway: swayOf(m, h0),
          hero: true,
          bias: m.bias || 1.6,
          core: true,
        });
      }
    else {
      const form = byForm[hb.form]
        ? hb.form
        : hb.species === 'broadleaf'
          ? r0 > h0 * 1.1
            ? 'thicket'
            : 'leafy'
          : r0 > h0 * 1.3
            ? 'mat'
            : h0 > 2.8
              ? 'column'
              : 'ragged';
      const m = pick(form, i);
      if (!m) return;
      plants.push({
        m,
        x: hb.x,
        y,
        z: hb.z,
        sx: r0 / m.r,
        sy: h0 / m.h,
        rot: m.rot,
        drape: m.drape,
        phase: i * 0.37,
        sway: swayOf(m, h0),
        hero: true,
        bias: 1.3,
        core: true,
      });
    }
  });
  const cv = {};
  for (const s of list) {
    const m = pick(s.form, s.seed),
      r = rng(s.seed);
    if (!m) continue;
    let sy = s.h / m.h,
      sx = s.r / m.r;
    sx = clamp(sx, sy * 0.6, sy * 1.7);
    const cl = s.clear ?? clearAt(s.x, s.z);
    if (cl < 90 && m.top * sy > cl) {
      sy = cl / m.top;
      if (sy * m.top < 0.25) continue;
      sx = Math.min(sx, sy * 1.7);
    }
    G.coverAt(s.x, s.z, cv);
    const b = (s.tone || 1) * r.range(0.9, 1.1) * (0.92 + 0.16 * fbm(s.x / 15, s.z / 15, 21, 2)),
      dry = (cv.dry || 0.5) - 0.5;
    plants.push({
      m,
      x: s.x,
      y: G.heightAt(s.x, s.z),
      z: s.z,
      sx,
      sy,
      rot: m.rot,
      drape: m.drape,
      tint: [b * (1 + dry * 0.15 + r.g() * 0.05), b, b * (1 - dry * 0.15 + r.g() * 0.08)].map(
        (v, k) => v * (m.tint ? m.tint[k] : 1),
      ),
      phase: r(),
      sway: swayOf(m, s.h),
      gloss: r.range(0.7, 1.3),
      rough: r.g() * 0.06,
      age: r.g() * 0.08,
      bias: (s.hand ? 1.05 : s.core ? 1 : 0.7) * r.range(0.9, 1.1),
      core: s.core || s.hand,
    });
    kept.push({ x: s.x, z: s.z, r: s.r, h: s.h });
  }
  env.share?.('shrubs', kept);
  if (!plants.length) return none;
  const morton = (p) => {
    const x = clamp((((p.x - G.minX) / G.size) * 1024) | 0, 0, 1023),
      z = clamp((((p.z - G.minZ) / G.size) * 1024) | 0, 0, 1023);
    let m = 0;
    for (let b = 0; b < 10; b++) m |= (((x >> b) & 1) << (2 * b)) | (((z >> b) & 1) << (2 * b + 1));
    return m;
  };
  for (const p of plants) p.key = morton(p);
  plants.sort((a, b) => a.key - b.key);
  const occluders = [];
  for (const p of plants) {
    const m = p.m,
      th = m.top * p.sy * 0.9;
    if (th > 0.8 && (p.core || p.hero)) {
      const c = Math.cos(p.rot || 0),
        sn = Math.sin(p.rot || 0),
        ox = (c * m.mc[0] + sn * m.mc[1]) * p.sx,
        oz = (-sn * m.mc[0] + c * m.mc[1]) * p.sx;
      occluders.push({
        x: p.x + ox,
        y: G.heightAt(p.x + ox, p.z + oz),
        z: p.z + oz,
        h: th,
        r: Math.max(0.4, m.mc[2] * p.sx),
        density: 0.6,
      });
    }
  }
  t1 = performance.now();
  const tex = leafTextures(dev, lib);
  const R = createLeafRenderer(env, lib, plants, params, tex);
  R.relight(norm(Array.from(env.sun.dir)));
  tm.gpu = Math.round(performance.now() - t1);
  const pl = new Float32Array(16),
    last = new Float32Array(16).fill(NaN);
  let lastA = 0;
  function cull(f) {
    const M = f.viewProj;
    if (!M) return;
    const held = !!f.shot && !!f.lodEye;
    let pa = f.pixelAngle || (2 * Math.tan(((f.fovY || 50) * Math.PI) / 360)) / (f.height || 1080);
    const fov = held && f.shot.mid?.fovY;
    if (fov) pa = (2 * Math.tan((fov * Math.PI) / 360)) / (f.height || 1080);
    const base = f.main?.lodScale;
    if (base > 0 && f.lodScale > 0) pa *= f.lodScale / base;
    let same = pa === lastA;
    for (let i = 0; i < 16 && same; i++) if (M[i] !== last[i]) same = false;
    if (same) return;
    last.set(M);
    lastA = pa;
    for (let k = 0; k < 4; k++) {
      const a = k >> 1,
        sg = k & 1 ? -1 : 1;
      let x = M[3] + sg * M[a],
        y = M[7] + sg * M[4 + a],
        z = M[11] + sg * M[8 + a],
        w = M[15] + sg * M[12 + a];
      const l = Math.hypot(x, y, z) || 1;
      pl.set([x / l, y / l, z / l, w / l], k * 4);
    }
    R.select(pl, f.lodEye || f.camPos, pa, held);
  }
  R.onFrame = cull;
  tm.total = Math.round(performance.now() - t0);
  return {
    update(t, f) {
      cull(f);
    },
    setSun(dir, s) {
      R.relight(norm(Array.from(dir?.dir || s?.dir || dir)));
    },
    occluders: P('occluders', 1) ? occluders : [],
    params: knobs,
    setParams(o) {
      for (const k in o) if (k in params) params[k] = +o[k];
      lastA = 0;
      R.writeU();
    },
    stats: () => ({
      ...R.stats(),
      heroes: plants.filter((p) => p.hero).length,
      scattered: kept.length,
      occluders: occluders.length,
      models: lib.models.length,
      ms: tm,
    }),
    dispose() {
      R.dispose();
      for (const k in tex) tex[k].destroy();
    },
  };
}
