import { GIL_HELD } from './light.wgsl.js';
import { sxFrame, sxHook, sxAttach } from '../../streamtex/index.js'; /*streamtex*/
import { gilForm, gilDetail } from '../../gil/shade.wgsl.js';
import { createCache as gilCache, trimLook as gilTrim } from '../../gil/cache.js';
import { scratchTexture } from '../../engine/scratch.js';
import { see as __speedSee, guardGlow as __speedGlow } from '../../modules/speed-station/guard.js';
import { lodcoreStart, lodcoreAttach, lodcoreEarly } from '../../lodcore/core.js'; /*geofx-masonry*/ /*lodcore*/

import { createBuffer } from '../../engine/gpu.js';
import { VLAYOUT, ILAYOUT } from '../geo.js';
import { LAYOUT } from '../layout.js';
import { KNOBS, UNI, U_FLOATS, MAXL, packKnobs } from './shared.wgsl.js';
import { VERT as VERT0, GBUF, SHADOW } from './gbuf.wgsl.js';
import { TEAMS } from '../../core/teams.js';
import { withFields, makeFields, swayHook, shadeHook as shadeHook0 } from '../../core/surfacekit.js';
const shadeHook = (c, ...a) => gilDetail(shadeHook0(c, ...a), GIL_HELD);
const VERT = swayHook(VERT0);
import { GB_IN, LIGHTFN, VISPASS, SHADE, RESOLVE, GATHER, GLOW, DENOISE_ALL } from './light.wgsl.js';
import { MATW } from './mat.wgsl.js';
import { layout, bg, pipeR, pipeF, fsPass } from './util.js';
import { buildTextures } from './texgen.js';
import { packScene, frustum, drawList } from './batch.js';
import { buildGI, prefetchGI, volWGSL, TRACE } from './gi.js';
import { createCache } from '../../modules/speed-station/cache.js';
import { globalWithAniso } from '../../modules/speed-station/sampler.js';
import { createShader } from '../../modules/speed-station/guard.js';

const GI_AT = Object.keys(KNOBS).indexOf('gather');
const GLOW_AT = Object.keys(KNOBS).indexOf('glow');
const HDR = 'rgba16float';
const GF = ['rgba16float', 'rg32float', 'rgba8unorm', 'rgba8unorm', 'rg16float'];

export const QUALITY = { full: { rays: 1, gdiv: 3, fast: 0 }, live: { rays: 1, gdiv: 3, fast: 1 } };

export async function buildSurface(ctx, world, heights) {
  const d = ctx.device,
    E = ctx.engine,
    S = ctx.services.station,
    opts = ctx.options || {};
  const look = (S.look = Object.assign(S.look || {}, KNOBS, opts.surfaceLook || {}));
  const oq = opts.surfaceQuality,
    Q = { ...QUALITY.full, ...(typeof oq === 'string' ? QUALITY[oq] : oq) };
  const info = (S.surface = { times: {}, quality: Q, qualities: QUALITY });
  const lap = async (k, p) => {
    const t = performance.now();
    const r = await p();
    info.times[k] = Math.round(performance.now() - t);
    return r;
  };
  const lamp = world.info.lamp || LAYOUT.lamp;
  const giPreP = prefetchGI(d);
  const texP = lap('textures', () => buildTextures(ctx, opts.surfaceTex || 1024));
  const [gLay, vLay, sLay, rLay] = [
    layout(d, ['u']),
    layout(d, ['u', 't', 'n', 't', 't', 'd', '3', '3', '3', '3']),
    layout(d, ['u', 't', 'n', 't', 't', 'd', '3', '3', '3', '3', '3', 'a', 'a', 't', 't', 'D']),
    layout(d, ['u', 't', 't', 't', 't', 'd', 't']),
  ];
  const pS = pipeR(d, {
    label: 'sfShadow',
    layout: ctx.pipelineLayout(ctx.viewLayout),
    vertex: { module: ctx.shader(SHADOW, 'sfShadow'), entryPoint: 'vs', buffers: [VLAYOUT, ILAYOUT] },
    depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
  });
  const pR = pipeF(
    ctx,
    '// #include common\n' + UNI + RESOLVE,
    'sfResolve',
    ctx.sceneTargets(),
    [ctx.globalLayout, rLay],
    { depthStencil: ctx.sceneDepth() },
  );
  const scene = await lap('pack', () => packScene(d, world, lamp));
  const lodcH = lodcoreStart(ctx, world, scene); /*lodcore*/
  const geoP = ctx.services.perf?.geometry?.startStation?.(ctx, scene, lamp);
  if (!geoP)
    scene.pages.forEach((pg) => {
      pg.V = null;
    });
  Object.assign(info, scene.stats, { clusters: scene.clusters.length });
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const outward = (w) => {
    const h = Math.hypot(w.n[0], w.n[2]);
    return w.flat > 0.4 && h > 0.5 ? [w.n[0] / h, 0, w.n[2] / h, 1] : [0, 0, 0, 0];
  };
  let lights = world.lights.map((l) => {
    let dir = l.dir ? [...l.dir, 1] : [0, 0, 0, 0],
      pos = l.pos.slice(),
      best = 3.2;
    if (!l.dir)
      for (const w of scene.wins) {
        const e = dist(l.pos, w.c);
        if (e < best && outward(w)[3]) {
          best = e;
          dir = outward(w);
          pos = [0, 1, 2].map((k) => w.c[k] - dir[k] * 0.4);
        }
      }
    return {
      pos,
      color: l.color || [1, 0.6, 0.3],
      power: (l.power ?? 1) * (dir[3] ? 9 : 5),
      radius: l.radius || 12,
      dir,
    };
  });
  for (const w of scene.wins) {
    if (lights.length >= MAXL) break;
    if (lights.some((l) => dist(l.pos, w.c) < 4)) continue;
    const dir = outward(w);
    if (!dir[3]) continue;
    lights.push({ pos: w.c.map((v, k) => v - dir[k] * 0.4), color: [1, 0.6, 0.3], power: 5, radius: 8, dir });
  }
  if (TEAMS.lighting.lights) lights = TEAMS.lighting.lights(lights) || lights;
  const rockH = (x, z) => (S.rockHeight ? S.rockHeight(x, z) : -50);
  const gi = await lap('voxel', () => buildGI(ctx, scene, rockH, lights, lamp, giPreP));
  const FL = await makeFields(ctx, { world, heights, scene, gi, lights });
  const flay = (g) => [ctx.globalLayout, g, ...(FL ? FL.layouts : [])];
  let curFr = null;
  const fgrp = (g) => [E.globalBG, g, ...(FL ? FL.groups(curFr) : [])];
  const gm = ctx.shader(withFields('// #include common\n' + UNI + VERT + GBUF), 'sfGbuf');
  const gDesc = {
    label: 'sfGbuf',
    layout: FL ? d.createPipelineLayout({ bindGroupLayouts: flay(gLay) }) : ctx.pipelineLayout(gLay),
    vertex: { module: gm, entryPoint: 'vs', buffers: [VLAYOUT, ILAYOUT] },
    fragment: { module: gm, entryPoint: 'fs', targets: GF.map((format) => ({ format })) },
    depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
  };
  const pG = pipeR(d, gDesc);
  lodcoreEarly(lodcH, gDesc, withFields('// #include common\n' + UNI + VERT + GBUF)); /*geofx-masonry*/
  info.voxels = gi.V.dim;
  info.probes = gi.V.pdim;
  info.lights = lights.length;
  const common = '// #include common\n' + UNI + VERT + volWGSL(gi.V) + GB_IN + TRACE + LIGHTFN;
  const dLay = layout(d, ['t', 't']),
    hLay = layout(d, ['u', 'd']);
  const pH = pipeF(
    ctx,
    '// #include common\n' + UNI + GLOW,
    'sfGlow',
    ctx.sceneTargets({
      blend: { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } },
      writeVelocity: false,
    }),
    [ctx.globalLayout, hLay],
    { depthStencil: ctx.sceneDepth({ write: false, compare: 'always' }) },
  );
  const [Pg, Den, G, Sh, R, Pv, Pl, tex] = await lap('pipes', () =>
    Promise.all([
      pipeF(ctx, withFields(common + gilForm(MATW) + GATHER), 'sfGather', [HDR, HDR], flay(vLay)),
      null,
      pG,
      pS,
      pR,
      pipeF(ctx, withFields(common + VISPASS), 'sfVis', [HDR], flay(vLay)),
      pipeF(ctx, shadeHook(sxHook(common + SHADE + MATW, MATW)), 'sfShade', [HDR, HDR, HDR, 'rg16float'], flay(sLay)),
      texP,
    ]),
  );
  const H = await pH;
  const geo = (info.geo = await geoP);
  await geo?.attach(gDesc, G);
  ctx.services.crownlod?.attach(geo);
  const U = new Float32Array(U_FLOATS),
    ub = createBuffer(d, U, GPUBufferUsage.UNIFORM, 'sfU');
  const gBG = bg(d, gLay, [ub]);
  let T = null,
    prevBeam = null,
    inShadow = false;
  const lodc = await lodcoreAttach(lodcH, {
    geo,
    info,
    gDesc,
    G,
    gBG,
    Sh,
    fgrp,
    frame,
    code: withFields('// #include common\n' + UNI + VERT + GBUF),
  }); /*lodcore*/
  function resize(w, h) {
    if (T) T.all.forEach((t) => t.destroy());
    const all = [],
      mk = (format) => {
        const t = d.createTexture({
          size: [w, h],
          format,
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        });
        all.push(t);
        return t.createView();
      };
    const g = GF.map(mk),
      dep = mk('depth32float'),
      vis = g[2];
    const L = [HDR, HDR, HDR, 'rg16float'].map((format, i) => {
      const t = scratchTexture(d, i, {
        size: [w, h],
        format,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
      all.push(t);
      return t.createView();
    });
    const base = [ub, g[0], g[1], g[2], g[3], dep, gi.vox, gilCache(E).A, gilCache(E).B, gi.wx];
    const mh = () => {
      const t = d.createTexture({
        size: [Math.ceil(w / Q.gdiv), Math.ceil(h / Q.gdiv)],
        format: HDR,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
      all.push(t);
      return t.createView();
    };
    const H0 = [mh(), mh()],
      H1 = H0;
    T = {
      gdiv: Q.gdiv,
      all,
      base,
      g,
      dep,
      vis,
      L,
      H0,
      H1,
      d0: bg(d, dLay, H0),
      d1: bg(d, dLay, H1),
      v: bg(d, vLay, base),
      s: bg(d, sLay, [...base, gi.run, tex.A, tex.B, ...H0, gilCache(E).sm]),
      h: bg(d, hLay, [ub, dep]),
      r: bg(d, rLay, [ub, ...L, dep, g[4]]),
    };
  }
  function bakeNow() {
    const t = performance.now();
    let enc = d.createCommandEncoder(),
      k = 0;
    gi.bake((fn) => {
      const c = enc.beginComputePass();
      fn(c);
      c.end();
      if (++k % 3 === 0) {
        d.queue.submit([enc.finish()]);
        enc = d.createCommandEncoder();
      }
    });
    d.queue.submit([enc.finish()]);
    d.queue.onSubmittedWorkDone().then(() => (info.times.bake = Math.round(performance.now() - t)));
  }
  const shadeHooks = { groups: [], draw: null, resolve: null };
  const shade = (enc, fr) => {
    const G = fgrp(T.s);
    for (const h of shadeHooks.groups) h(G, fr);
    if (!shadeHooks.draw?.(enc, fr, G)) fsPass(enc, T.L, Pl, G);
  };
  const fast = (info.speed = createShader({
    ctx,
    world,
    code: shadeHook(sxHook(common + SHADE + MATW, MATW)),
    U,
    layouts: flay(sLay),
    formats: [HDR, HDR, HDR, 'rg16float'],
  }));
  shadeHooks.draw = (enc, fr, G) => fast.draw(enc, fr, T.L, G);
  info.aniso = opts.speedStation === false ? 8 : (opts.speedStation?.aniso ?? 2);
  shadeHooks.groups.push((G) => {
    if (info.aniso < 8 && !E.off?.has('speedStation') && !E.off?.has('speedAniso'))
      G[0] = globalWithAniso(E, info.aniso) || G[0];
  });
  sxAttach(E, fast);
  fast.attach?.(createCache, { resolve: RESOLVE });
  function frame(enc, fr, only) {
    if (lodc && !only) lodc.pre(fr); /*lodcore*/
    if (!T || T.gdiv !== Q.gdiv) resize(fr.width, fr.height);
    curFr = fr;
    ctx.services.crownlod?.pre?.(fr);
    const f = fr.frame.views,
      o = packKnobs(U, gilTrim(E, look, f)),
      b = f.beamDir0;
    const pb = prevBeam && fr.historyValid ? prevBeam : [b[0], b[2]];
    prevBeam = [b[0], b[2]];
    const cp = f.camPos;
    const ls =
      lights.length > MAXL
        ? lights
            .map((l) => [Math.hypot(l.pos[0] - cp[0], l.pos[1] - cp[1], l.pos[2] - cp[2]) - l.radius, l])
            .sort((a, c) => a[0] - c[0])
            .slice(0, MAXL)
            .map((x) => x[1])
        : lights;
    U.set([pb[0], pb[1], Q.fast ? 1 : 0, Q.rays, ls.length, Q.gdiv, 0, 0], o);
    if (!Q.rays) U[GI_AT] = 0;
    ls.forEach((l, i) => U.set([...l.pos, l.radius, ...l.color, l.power, ...l.dir], o + 8 + i * 12));
    d.queue.writeBuffer(ub, 0, U);
    const gather = () => {
      fsPass(enc, T.H0, Pg, fgrp(T.v));
    };
    if (lodc && (!only || only === 'g')) lodc.frame(enc, fr); /*lodcore*/
    if (only === 'i') return gather();
    if (only === 'l') return shade(enc, fr);
    ctx.services.crownlod?.frame(enc, fr);
    const p = enc.beginRenderPass({
      label: 'sfGbuf',
      colorAttachments: T.g.map((view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })),
      depthStencilAttachment: { view: T.dep, depthLoadOp: 'clear', depthStoreOp: 'store', depthClearValue: 0 },
    });
    p.setPipeline(G);
    p.setBindGroup(0, E.globalBG);
    p.setBindGroup(1, gBG);
    if (FL) FL.groups(fr).forEach((q, i) => p.setBindGroup(2 + i, q));
    if (!info.hide)
      Object.assign(
        info,
        geo?.on()
          ? geo.draw(p, fr, info)
          : drawList(p, scene, info.noCull ? null : frustum(f.viewProj), cp, ctx.services.crownlod?.keep),
      );
    if (E.dynamic.list.length) E.dynamic.draw(p);
    if (lodc) lodc.draw(p, fr); /*lodcore*/
    for (const g of E.gbufDrawers) if (!E.hidden.has(g.id)) g.draw(p, fr);
    p.end();
    if (only) return;
    sxFrame(E, enc, fr, T);
    if (Q.rays) gather();
    else
      enc
        .beginRenderPass({
          colorAttachments: T.H0.map((view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] })),
        })
        .end();
    if (!info.offPass?.includes('l')) shade(enc, fr);
  }
  const orig = E.renderShadows.bind(E);
  E.renderShadows = (enc, fr) => {
    if (info.off || E.hidden.has('stack')) return;
    inShadow = true;
    try {
      orig(enc, fr);
    } finally {
      inShadow = false;
    }
    if (!gi.baked) {
      gi.bake((fn) => {
        const c = enc.beginComputePass();
        fn(c);
        c.end();
      });
    }
    frame(enc, fr);
  };
  E.modules.push({
    order: 14,
    modId: 'glow',
    team: 'lighting',
    get busy() {
      return fast.busy;
    },
    drawTransparent(p) {
      if (
        !T ||
        info.off ||
        (U[GLOW_AT] <= 0 && !info.glowAlways && opts.speedStation !== false && !E.off?.has('speedGlowSkip'))
      )
        return;
      p.setPipeline(H);
      p.setBindGroup(1, T.h);
      p.draw(3);
    },
  });
  info.rebake = () => {
    bakeNow();
  };
  Object.assign(info, { liveLights: lights, gi, targets: () => T });
  return {
    resize,
    drawOpaque(p) {
      if (!T || info.off) return;
      p.setPipeline(R);
      p.setBindGroup(1, shadeHooks.resolve?.() || T.r);
      p.draw(3);
    },
    drawShadow(p, fr, i) {
      if (lodc) lodc.shadow(p, fr, i, inShadow); /*lodcore*/
      p.setPipeline(Sh);
      if (geo?.on()) {
        geo.drawShadow(p, fr, i, inShadow);
        return;
      }
      if (i === 0)
        drawList(p, scene, inShadow ? frustum(fr.frame.views.keyShadowMat, true) : null, null, (c) => c.shadow);
      else
        drawList(p, scene, frustum(fr.frame.views['beamShadowMat' + (i - 1)], true), null, (c) => c.shadow && !c.spin);
    },
  };
}
