import { buildTerrain } from './core.js';
import { placeScatter, addScatter } from './scatter.js';
import { watchWGSL, watchLayout } from './gpu.js';
import { addRocks } from './rocks.js';
import { EXTRAS, dropExtras } from './extras.js';
import { detailGrid } from './formation.js';

export const slot = 'terrain';
export const params = {
  airRock: { value: 0.65, min: 0.4, max: 1.5, label: 'Rock brightness from above' },
  rockGain: { value: 1, min: 0.5, max: 1.8, label: 'Rock brightness' },
  groundGain: { value: 1, min: 0.5, max: 1.8, label: 'Ground brightness' },
  tint: [1, 1, 1],
  contrast: { value: 0.8, min: 0, max: 1.8, label: 'Lichen patch contrast' },
  bump: { value: 1, min: 0, max: 2.5, label: 'Surface relief' },
  cavity: { value: 1, min: 0, max: 1.6, label: 'Cavity and self-shadow' },
  rough: { value: 1, min: 0.6, max: 1.2, label: 'Roughness' },
  scatter: { value: 1, min: 0, max: 2, label: 'Micro detail density (load time)' },
};

const HOST = /* wgsl */ `
fn hostClip(p: vec3f) -> vec4f { return toClip(p); }
fn hostCam() -> vec3f { return frame.camPos; }
fn hostEye() -> vec3f { return select(frame.mainCamPos, T.grid[3].xyz, NG < 4 && T.grid[3].w > 0.0); }
fn kGain() -> f32 { return param_rockGain(); }
fn kGround() -> f32 { return param_groundGain(); }
fn kTint() -> vec3f { return param_tint(); }
fn kContrast() -> f32 { return param_contrast(); }
fn kBump() -> f32 { return param_bump(); }
fn kCavity() -> f32 { return param_cavity(); }
fn kCanopy(p: vec2f) -> vec4f { return groundCanopy(p); }
`;
const FS = /* wgsl */ `
@fragment fn fs(i: VO) -> SurfaceOut {
  let dx = dpdx(i.w); let dy = dpdy(i.w);
  if (i.w.y < -0.3 && T.lod.z < 0.5) {
    let deep = 0.3 + 2.5 * smoothstep(0.25, 0.45, viewDir(i.w).y) * (1.0 - smoothstep(10.0, 30.0, distance(i.w, frame.camPos)));
    if (i.w.y < -deep) {
      let up = vec3f(0.0, 1.0, 0.0); let C = fcAt(i.w.xz, gLevel(i.w.xz), 0.5);
      let alb = mix(MEAN[M_TURF] * FR_GND * kGround(), FR_WET * kGain(), smoothstep(0.3, 0.7, C.m0.r)) * kTint();
      let lit = frame.sunColor * max(frame.sunDir.y, 0.0) * vk_shadow(i.w + frame.sunDir * 0.1, up, 1) * C.g.w;
      return vk_out(alb * (lit + frame.skyColor * C.g.z), 1.0, vec2f(0.0), 0.5, 0.0);
    }
  }
  let t = shadeTerrain(i.w, dx, dy, !isMainView());
  if (T.lod.z > 0.5) { return makeOutput(t.alb, i.w, i.w); }
  var s = makeSurface(i.w, t.n);
  s.geoNormal = t.n0; s.albedo = t.alb; s.roughness = clamp(t.rough * param_rough(), 0.05, 1.0);
  s.ao = t.ao; s.sunOcclusion = t.sh; s.shadowOffset = 0.05 + pixelSize(i.w) * 4.0;
  s.specular = mix(0.02, mix(0.022, 0.04, 1.0 - smoothstep(0.5, 0.8, t.rough)), t.rock);
  s.wrap = (1.0 - t.rock) * 0.3;
  return shade(s);
}`;

export async function init(ctx) {
  const L = ctx.layout.baseLayout || ctx.layout;
  const opts = (ctx.options && ctx.options.terrain) || {};
  if (opts.without) dropExtras(opts.without);
  const T = await buildTerrain({
    device: ctx.device,
    layout: L,
    sun: ctx.sun.dir,
    base: new URL('./data/', import.meta.url).href,
    opts,
    ctx,
  });
  T.shadeCode = () => HOST + T.code;
  const shape = (g) => ({
    bounds: { minX: g.x0, minZ: g.z0, maxX: g.x0 + g.size, maxZ: g.z0 + g.size },
    width: g.n,
    height: g.n,
    heights: g.H,
  });
  const cv = T.coverGrid();
  await ctx.terrain.publish({
    ...shape(T.grids[0]),
    heightAt: T.heightAt,
    details: [detailGrid(T.heightAt), ...T.grids.slice(1).reverse().map(shape)].filter(Boolean),
    cover: cv.cover,
  });
  ctx.terrain.setLayer?.('surface', cv.surface);
  ctx.addDraw({
    label: 'ground',
    code: HOST + T.code + FS,
    layouts: [T.bgl],
    bindGroups: [(v) => T.bindGroup(v.key)],
    cull: 'back',
    shadow: false,
    bake: false,
    order: 10,
    beforeView(enc, v, f) {
      if (v.kind === 'main') T.setEye?.(v.lodEye || v.camPos, v.lodScale || 1);
      T.select(
        v.key,
        v.lodEye || v.camPos,
        v.stable || v.viewProj,
        (v.pixelAngle || f.pixelAngle) * (v.kind === 'main' ? 1 : 3),
      );
    },
    draw(pass, v) {
      T.draw(pass, v.key);
    },
  });
  ctx.castTerrainShadow?.();
  const extras = [];
  for (const m of EXTRAS)
    if (m.add) {
      const e = await m.add(ctx, T, L, opts);
      if (e) extras.push(e);
    }
  const boxes = [...EXTRAS.flatMap((m) => (m.excludeBoxes && m.excludeBoxes(L)) || []), ...(T.surf?.keepOut || [])];
  const rocks = addRocks(
    ctx,
    T,
    L,
    opts.rocks === false ? false : { grain: opts.world?.grain, excludeBoxes: boxes, ...(opts.rocks || {}) },
  );
  let watch = null,
    wl = null,
    tick = 0;
  if (!ctx.onSun && ctx.compute && ctx.addPass) {
    wl = watchLayout(ctx.device);
    watch = await ctx.compute({ label: 'sun-watch', code: watchWGSL('frame.sunDir'), entry: 'watch', layouts: [wl] });
    ctx.addPass({
      stage: 'pre',
      label: 'sun-follow',
      run(enc, f) {
        if (f.bake || !f.shared) return;
        if (f.reset || opts.watch || tick++ % 20 === 0) T.baker.watch(enc, watch, wl, f.shared());
      },
    });
  }
  let sc = { total: 0 };
  const dens = ctx.params.scatter ?? 1;
  if (dens > 0) {
    const t0 = performance.now(),
      regions = [];
    for (const k in L.views) {
      const v = L.views[k],
        [x, y, z] = v.position;
      if (y - L.height(x, z) > 6 || L.height(x, z) < 0) continue;
      const dx = v.target[0] - x,
        dz = v.target[2] - z,
        l = Math.hypot(dx, dz) || 1;
      regions.push({ x: x + (dx / l) * 10, z: z + (dz / l) * 10, r: 16, k: 1 });
    }
    if (ctx.shots && ctx.shots.length)
      for (const s of ctx.shots) {
        const c = s.mid,
          [x, y, z] = c.position,
          g = L.height(x, z);
        if (y - Math.max(g, 0) < 14) {
          const dx = c.target[0] - x,
            dz = c.target[2] - z,
            l = Math.hypot(dx, dz) || 1;
          regions.push({ x: x + (dx / l) * 14, z: z + (dz / l) * 14, r: 18, k: 0.8 });
        }
      }
    else if (L.flight && L.duration)
      for (let t = 0; t <= L.duration; t += 1.5) {
        const c = L.flight(t),
          [x, y, z] = c.position,
          g = L.height(x, z);
        if (g > -1 && y - g < 14) {
          const dx = c.target[0] - x,
            dz = c.target[2] - z,
            l = Math.hypot(dx, dz) || 1;
          regions.push({ x: x + (dx / l) * 10, z: z + (dz / l) * 10, r: 14, k: 0.6 });
        }
      }
    const placed = placeScatter(T, L, regions, dens);
    if (boxes.length)
      for (const k in placed)
        if (Array.isArray(placed[k]))
          placed[k] = placed[k].map((a) =>
            Array.isArray(a)
              ? a.filter((e) => {
                  const m = e && e.matrix;
                  return !m || !boxes.some((b) => m[3] > b[0] && m[11] > b[1] && m[3] < b[2] && m[11] < b[3]);
                })
              : a,
          );
    sc = addScatter(ctx, placed);
    T.times.scatter = Math.round(performance.now() - t0);
  }
  if (opts.log) console.log('terrain ' + JSON.stringify({ ...T.stats(), scatter: sc.total }));
  for (const g of T.grids) g.M0 = g.M1 = g.M2 = null;
  T.surf = T.ctl = T.hero = null;
  return {
    setSun: async (s) => {
      await T.baker.setSun(s);
      for (const e of extras) await e.setSun?.(s);
    },
    heightAt: T.heightAt,
    offsetAt: (x, z) => T.heightAt(x, z) - L.height(x, z),
    stats: () => ({ ...T.stats(), scatter: sc.total, rocks: rocks.stats, extras: extras.map((e) => e.stats) }),
    dispose() {
      rocks.dispose?.();
      extras.forEach((e) => e.dispose?.());
      T.dispose();
    },
  };
}
