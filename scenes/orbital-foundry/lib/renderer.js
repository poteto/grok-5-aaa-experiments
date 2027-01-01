import * as __L1 from './l1snap.js';
import * as __gen from './l1gen.js';
import { stageGuard } from './loadguard.js';
/*lockgeo*/ import { createLockGeo } from './lockgeo.js';
/*/lockgeo*/ import { createLockLight } from './locklight.js';
import { createFxFold } from './fxfold.js';

import * as LODC from './lod_core.js';
import { startWatch } from './gpuwatch.js';
import { softDraws } from './soft_draw.js';
import { collectChars, hostChars } from './chars_gpu.js';
import { charsMesh } from './chars_gpu.js';
import * as A from './api.js';
import * as LODS from './lod_shared.js';
import './lod_halves.js';
import { createTargets, createShared, gbufWgsl, SHARED_STRUCTS, GPACK, GFORMATS, MAX_LIGHTS } from './gbuf.js';
import {
  createGrains,
  compile,
  explainPipelineErrors,
  mkBuf,
  bindList,
  fillFrame,
  FRAME_O as O,
  FSIZE,
} from './grains.js';
import { createGlue, DEBUG_VIEWS } from './glue.js';
import { TAA, BLOOM, FINAL, SUNVIS, graded } from './post.js';
import { createScene } from './world.js';
import { trimmed, trimPlumes } from './trim.js';
import { carryOver, yardStill } from './yard.js';
import { coverPlan, coverAssembly, withCoverage } from './coverage.js';
import { cutShots, cutPlan, cutAssembly, cutTakes } from './cut.js';
import { load } from './modules.js';
import {
  preload,
  preloadOn,
  materialsReady,
  quiet,
  sharePipelines,
  leanOn,
  enablePixelPasses,
  pixelList,
  pixelRun,
  pixelPassesOn,
  pixelService,
} from './preload.js';
import { createFxGeometry } from './fxgeo.js';
import { fastOn, earlyKit, hasShotFx } from './fastload.js';
import { primePipelines } from './prime.js';
import { geoReady } from './headstart.js';
import { startGpuEarly } from './headstart_gpu.js';
import { leanPost } from './postlean.js';
import { yardSpec } from './yard.js';
import { labelPasses, createEnvMap, clearRings, REACTIVE } from './services.js';
import { attachSceneMaterials, wantsSceneMaterials } from './reliefmat.js';
const { add, sub, mul, len, norm, dot, cross } = A;
const BU = GPUBufferUsage,
  TU = GPUTextureUsage;
const root = new URL('../', import.meta.url);
const imp = load;
const halton = (i, b) => {
  let f = 1,
    r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
};
export function viewOf(c) {
  let f = sub(c.target, c.position);
  f = len(f) < 1e-6 ? [0, 0, -1] : norm(f);
  let up = c.up || [0, 1, 0];
  if (Math.abs(dot(f, norm(up))) > 0.9995) up = Math.abs(f[1]) > 0.99 ? [0, 0, -1] : [0, 1, 0];
  const r = norm(cross(f, up));
  return { r, u: cross(r, f), f };
}
async function __txCreate(device, format, config, o = {}) {
  const __guard = stageGuard();
  const TM = {};
  const timed = (k, p) => {
    const a = performance.now();
    return Promise.resolve(p).then((v) => {
      TM[k] = Math.round(performance.now() - a);
      return v;
    });
  };
  const mark2 = () => Object.fromEntries(Object.entries(TM).map(([k, v]) => ['mod.' + k, v]));
  const T0 = {};
  let tl = performance.now();
  const mark = (k) => {
    const n = performance.now();
    T0[k] = Math.round(n - tl);
    tl = n;
    __guard.done(k);
  };
  const seed = o.seed ?? 1;
  startWatch();
  if (!o.deviceP) explainPipelineErrors(device);
  const shader = (c, l) => compile(device, c, l),
    buf = (...a) => mkBuf(device, ...a),
    bg = (...a) => bindList(device, ...a);
  const [camMod, planMod, asmMod, cfgModels, reliefMod, perf] = await Promise.all([
    imp('direction/camera.js'),
    imp('direction/plan.js'),
    imp('world/assembly.js'),
    imp('models/models.js'),
    imp('lib/relief.js'),
    imp('perf/perf.js'),
  ]);
  const src0 = asmMod.planFor
    ? await asmMod.planFor(config.plan || planMod.default, cfgModels, {
        ...config,
        ...(asmMod.config || {}),
        ...(o.use || {}),
      })
    : config.plan || planMod.default;
  const film0 = carryOver(src0, coverPlan(src0)),
    wholeFilm = camMod.createFilm(film0),
    C0 = { ...config, ...(asmMod.config || {}), ...(o.use || {}) };
  const table = C0.adopt === false || C0.adopt === 'off' ? {} : (await imp('adopted/index.js')).SHOTS,
    gone = [].concat(C0.retired || []).filter((i) => film0.shots.some((s) => s.id === i));
  const AD = Object.keys(table).length || gone.length ? await imp('lib/adopt.js') : null,
    base0 = gone.length ? { ...film0, retired: gone } : film0;
  const kitF = earlyKit(cfgModels, C0);
  const skyConfigOf = (plan, config) => {
    const P = plan.planet || { center: [0, -66e6, 0], radius: 6e7, axis: [0.53, 0.56, 0.63] },
      f = fastOn(config);
    const c = {
      centerDirection: norm(P.center),
      distance: len(P.center) / 1000,
      radius: P.radius / 1000,
      axis: P.axis,
      exposureScale: 1,
      together: true,
      ...(f && f.skyFlow !== false ? { flow: true } : {}),
      ...(config.skyConfig || {}),
      ...(P.sky || {}),
    };
    if (P.axis === undefined) delete c.axis;
    return c;
  };
  const EGP = AD
    ? startGpuEarly({ deviceP: o.deviceP, config: C0, plan: base0, seed, root, skyConfigOf }).catch(() => null)
    : null;
  const adopt =
    AD &&
    (await AD.adoption(await AD.loadShots(table, C0.adopt), {
      plan: base0,
      kit: cfgModels,
      config: C0,
      host: asmMod.hostAt?.(),
    }));
  const whole = adopt ? coverPlan(adopt.plan) : base0;
  const excerpt = AD ? AD.playable(whole, C0.cut, cutShots) : cutShots(whole, C0.cut);
  const cut0 = excerpt ? cutPlan(whole, excerpt) : whole,
    plan = adopt ? adopt.cut(cut0) : cut0,
    film = excerpt || adopt ? camMod.createFilm(plan) : wholeFilm;
  const asmP = timed(
    'assembly',
    asmMod.assemble
      ? asmMod.assemble(
          adopt
            ? {
                plan: whole,
                film: camMod.createFilm(whole),
                seed,
                models: cfgModels,
                config: adopt.config({ ...config, ...(o.use || {}) }, film),
                adopt: { ...adopt, unfit: { plan: film0, film: wholeFilm }, yardPlan: coverPlan(adopt.yardPlan) },
              }
            : { plan: film0, film: wholeFilm, seed, models: cfgModels, config: { ...config, ...(o.use || {}) } },
        )
      : asmMod.default || {},
  );
  asmP.catch(() => {});
  if (kitF.startAhead)
    asmP.then((a) => kitF.startAhead(cutAssembly(a || {}, plan.cut).instances, a?.models)).catch(() => {});
  config = adopt ? adopt.config(C0, film) : C0;
  const cfgUse = (k) => config[k] === 'next';
  const ctxFor = (d, x = {}) => ({
    ...base,
    ...x,
    baseUrl: new URL(d + '/', root),
    loadBin: (p) => A.loadBin(new URL(p, new URL(d + '/', root))),
  });
  const base = { device, seed, film, plan, config, limits: device?.limits, shader, api: A };
  const perfOn = config.perf === 'next' || config.perf === true;
  const EG = await EGP;
  if (o.deviceP) {
    device = base.device = await o.deviceP;
    base.limits = device.limits;
    if (!EG) explainPipelineErrors(device);
  }
  if (perfOn && perf.tune) Object.assign(config, (await perf.tune(ctxFor('perf'))) || {});
  const unprime = EG
    ? EG.unprime
    : fastOn(config) && fastOn(config).prime !== false
      ? primePipelines(device)
      : () => {};
  const unshare = EG ? EG.unshare : sharePipelines(base),
    shared = EG ? EG.shared : createShared(device);
  enablePixelPasses(device, config);
  const lean = leanOn(config);
  const overlap = !!lean && lean.overlap !== false;
  base.pixelPass = pixelService(device);
  /*lockgeo*/ const LG = createLockGeo(config);
  /*/lockgeo*/
  const P = plan.planet || { center: [0, -66e6, 0], radius: 6e7, axis: [0.53, 0.56, 0.63] };
  const pd = len(P.center),
    skyCfg = {
      centerDirection: norm(P.center),
      distance: pd / 1000,
      radius: P.radius / 1000,
      axis: P.axis,
      exposureScale: 1,
      ...(overlap && cfgUse('sky')
        ? { together: true, ...(fastOn(config) && fastOn(config).skyFlow !== false ? { flow: true } : {}) }
        : {}),
      ...(config.skyConfig || {}),
      ...(P.sky || {}),
    };
  if (P.axis === undefined) delete skyCfg.axis;
  const skyP = timed(
    'sky',
    (async () => {
      const m = await imp(cfgUse('sky') ? 'sky/module.js' : 'classic/sky.js');
      const c = ctxFor('sky');
      const s = await (EG?.take(skyCfg, c) ||
        m.createSky(device, {
          seed,
          baseUrl: cfgUse('sky') ? c.baseUrl : new URL('classic/', root),
          config: { ...skyCfg, ...(cfgUse('sky') ? {} : config.classicSkyConfig || {}) },
          ctx: c,
        }));
      await s.ready?.('reversed');
      return s;
    })(),
  );
  const noRelief = config.relief === false || config.relief === 'off';
  const ys =
    !noRelief &&
    lean &&
    config.relief !== true &&
    config.fit !== false &&
    config.fit !== 'off' &&
    cfgModels.MODELS?.length &&
    (asmMod.fitInput
      ? !!asmMod.fitInput(film0, cfgModels, config).yard
      : !!yardSpec(film0, cfgModels, config, asmMod.YARD || {}));
  let gotRelief;
  const reliefP = ys && new Promise((r) => (gotRelief = r));
  const grainsO = {
    ...(config.grains || {}),
    createGenerator: perfOn && perf.createGenerator ? perf.createGenerator : null,
    prepareGenerator: (perfOn && perf.prepareGenerator) || null,
    resolveCover: perfOn && perf.resolveCover ? (c) => perf.resolveCover(c, config) : null,
    genContext: { film, plan, cameraAt: (t, asp = 16 / 9) => camMod.aimCamera(film.cameraAt(t), asp), config },
  };
  const grainsP = timed(
    'grainsCompile',
    ys
      ? reliefP.then((r) => createGrains(device, null, { ...grainsO, none: !r.statics.length && !r.moving.length }))
      : createGrains(device, null, { ...grainsO, none: noRelief }),
  );
  const glueP = createGlue(
    device,
    shader,
    shared,
    format,
    !!lean && lean.lazyDebug !== false,
    !!(ys || noRelief) && !!lean && !!fastOn(config),
  );
  let classicMat;
  const matP = (async () => {
    classicMat = await imp('lib/mat_simple.js');
    const m = cfgUse('materials') ? await imp('materials/materials.js') : classicMat;
    return timed(
      'materials',
      m.createMaterials
        ? m.createMaterials(ctxFor('materials', { classic: classicMat, kitOptions: { background: preloadOn(config) } }))
        : (await imp('lib/matwrap.js')).wrapKit(ctxFor('materials'), new URL('materials/kit/', root)),
    );
  })();
  let lightMod = await imp(cfgUse('lighting') ? 'lighting/lighting.js' : 'lib/light_classic.js');
  if (cfgUse('lighting') && config.closeLook) lightMod = trimmed(lightMod);
  const gradeMod = cfgUse('grade') ? await imp('lighting/lighting.js') : {};
  const GRADE = gradeMod.GRADE || null;
  const pipesP = (async () => {
    if (pixelPassesOn(device))
      return leanPost(device, shader, {
        TAA,
        BLOOM,
        FINAL: GRADE?.wgsl ? graded(GRADE.wgsl) : FINAL,
        SUNVIS,
        format,
        one: !!fastOn(config) && fastOn(config).oneFinal !== false,
      });
    const [a, b, c, d] = await Promise.all([
      shader(TAA, 'taa'),
      shader(BLOOM, 'bloom'),
      shader(GRADE?.wgsl ? graded(GRADE.wgsl) : FINAL, 'final'),
      shader(SUNVIS, 'sunvis'),
    ]);
    const cp = (module, entryPoint) =>
      device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint } });
    const rp = (f) =>
      device.createRenderPipelineAsync({
        layout: 'auto',
        vertex: { module: c, entryPoint: 'vs' },
        fragment: { module: c, entryPoint: 'fs', targets: [{ format: f }] },
      });
    const [taa, down, up, sv, fin, cap] = await Promise.all([
      cp(a, 'taa'),
      cp(b, 'down'),
      cp(b, 'up'),
      cp(d, 'sunvis'),
      rp(format),
      rp('rgba8unorm'),
    ]);
    return { taa, down, up, sv, fin, cap };
  })();
  /*xt*/ const __xt = __xtCreate(device, config);
  /*/xt*/ [skyP, grainsP, glueP, matP, pipesP].forEach((p) => p.catch(() => {}));
  /*lockgeo*/ const lgPipes = LG ? LG.post(device, pipesP, { TAA, BLOOM }) : pipesP;
  lgPipes.catch(() => {});
  /*/lockgeo*/ const bare = !!(ys || noRelief);
  const pre = preload(base, shared, lightMod, matP, bare);
  const asm0 = coverAssembly(await asmP, adopt ? whole : film0),
    asmF = cutAssembly(adopt ? await adopt.assemble(asm0, film) : asm0, plan.cut);
  if (asmF.config) config = { ...config, ...asmF.config, ...(o.use || {}) };
  await cfgModels.prepare?.({ baseUrl: new URL('models/', root) });
  if (cfgUse('fx')) {
    const cap = (await imp('fx/fx.js')).CAPABILITIES || {};
    config = { launchMelt: cap.launchMelt ?? true, dropWeldLights: cap.dropWeldLights ?? true, ...config };
  }
  const moverMods = [];
  if (config.physics !== false) {
    const m = await imp('physics/physics.js'),
      pc = ctxFor('physics');
    if (adopt && m.handlesTakes) {
      const t = await imp('physics/takes.js'),
        K = adopt.takes(config.physicsConfig?.takes || t.default || t.TAKES || [], film, config.physicsConfig?.skip);
      pc.config = { ...config, physicsConfig: { ...config.physicsConfig, ...K } };
    }
    if (m.createMovers)
      moverMods.push({
        create:
          m.handlesTakes && !m.handlesCoverage
            ? withCoverage(m.createMovers, async () => {
                const t = await imp('physics/takes.js');
                return t.default || t.TAKES || [];
              })
            : m.createMovers,
        ctx: pc,
        order: 1,
      });
    if (config.takes !== false && !m.handlesTakes) {
      const t = await imp('physics/takes.js'),
        list = (t.default || t.TAKES || []).map((k) => ({ ...k, ...(asmF.takes?.[k.id] || {}) })).filter((k) => !k.off);
      list.push(...(asmF.extraTakes || []));
      if (config.standIns !== false) {
        const sid = (k) => (typeof k.shot === 'number' ? film.shots[k.shot]?.id : k.shot);
        const taken = (k) =>
          list.some(
            (q) =>
              (q.event ?? q.hero?.event ?? q.id) === k.event ||
              sid(q) === (plan.events || []).find((e) => e.id === k.event)?.shot,
          );
        const si = await imp('world/standins.js');
        list.push(
          ...(si.default || [])
            .filter((k) => !taken(k))
            .map((k) => ({ ...k, file: new URL(k.file, new URL('world/', root)).href, placeholder: true })),
        );
      }
      if (list.length) list.splice(0, list.length, ...cutTakes(list, plan.cut));
      if (list.length) {
        const { createTakes } = await imp('lib/takes.js');
        moverMods.push({
          create: (x) => createTakes(x, list, x.baseUrl),
          ctx: ctxFor('physics', { createMeltSurface: t.createMeltSurface || m.createMeltSurface }),
          order: 2,
        });
      }
    }
  }
  if (adopt) moverMods.push(...adopt.movers(film, ctxFor));
  if (config.animation !== false) {
    const m = await imp('animation/animation.js');
    if (m.createMovers)
      moverMods.push({
        create: (x) =>
          m.createMovers({
            ...x,
            config: yardStill(x.scene, x.config),
            takes: x.scene.takes,
            heroes: x.scene.takes.map((k) => k.hero || k),
          }),
        ctx: ctxFor('animation'),
        order: 0,
      });
  }
  const mkMesh = async (materials, b = bare) =>
    (await imp('lib/mesh.js')).createMeshRenderer({
      device,
      shader,
      shared,
      materials,
      config,
      options: { maxDraws: config.maxDraws || 8192, deferPipelines: !!pre, lean: !!pre && !!fastOn(config) },
      bare: b && !!pre,
    });
  const meshP = matP.then((m) => (wantsSceneMaterials(config, m, asmF) ? null : mkMesh(m)));
  meshP.catch(() => {});
  hostChars(moverMods, { asm: asmF, film, config });
  const W = await createScene({
    plan,
    film,
    kit: kitF,
    assembly: asmF,
    config,
    ctxBase: { root },
    reliefMod: noRelief ? null : reliefMod,
    moverMods,
    seed,
  });
  const S = W.S;
  base.scene = S;
  kitF.dropAhead?.();
  mark('scene');
  await __L1.readyLate;
  await __gen.wait(['interior', 'gear', 'hands'], 600);
  const relief = {
    statics: W.relief.statics,
    moving: W.relief.moving || [],
    materials: W.relief.materials || reliefMod.palette?.(plan) || reliefMod.MATERIALS || [],
  };
  relief.moving = relief.moving.map((m) => {
    const [k] = A.m4split(W.W.nodes[m.nodeIndex].rest).scale;
    if (Math.abs(k - 1) < 1e-4) return m;
    const u = Uint32Array.from(m.solids),
      f = new Float32Array(u.buffer);
    for (let i = 0; i < u.length; i += 16) for (const j of [0, 1, 2, 8, 9, 10]) f[i + j] *= k;
    return { ...m, solids: u };
  });
  if (asmF.solids && noRelief) console.warn('config.relief is off: assembly solids ignored');
  if (asmF.solids && !noRelief) {
    const x = asmF.solids;
    const a = new Uint32Array(relief.statics.length + x.length);
    a.set(relief.statics);
    a.set(x, relief.statics.length);
    relief.statics = a;
  }
  gotRelief?.(relief);
  const early = pre?.ahead(W, grainsP, relief),
    [materials, gfac] = await Promise.all([matP, grainsP]);
  const grains = early ? await early : gfac.build(relief);
  S.solids = {
    data: relief.statics,
    count: relief.statics.length / 16,
    stride: 16,
    materials: relief.materials.map((m) => (m[5] ? [...m.slice(0, 5), m[5].map((v) => v / 6)] : m.slice(0, 5))),
  };
  const camAt = (t, asp = 16 / 9) => camMod.aimCamera(film.cameraAt(t), asp);
  const sb = S.bounds,
    sc = A.mix(sb.min, sb.max, 0.5),
    sr = Math.min(12000, len(sub(sb.max, sb.min)) / 2);
  const shots = film.shots.map((s, index) => {
    const tm = s.start + s.duration / 2,
      c = camMod.aimCamera(film.cameraAt(tm)),
      su = film.sunAt(tm);
    const cc = film.cameraAt(tm),
      dist = Math.max(1, len(sub(cc.target, c.position)));
    const fo = s.focus || (s.animation?.focus?.radius ? s.animation.focus : null),
      r = fo?.radius || A.clamp(dist * Math.tan((c.fovY * Math.PI) / 360) * 1.8, 2, 6000);
    const focus = { center: fo?.center || cc.target, radius: r };
    let sh = s.shadow ||
      asmF.shadows?.[s.id] || [
        { center: sr < 3000 ? sc : focus.center, half: Math.min(sr, 3000) },
        { center: focus.center, half: Math.max(r * 3, Math.sqrt(r * Math.min(sr, 3000))) },
        { center: focus.center, half: r },
      ];
    sh = sh.slice().sort((a, b) => b.half - a.half);
    if (sh.length === 1 && sh[0].half > 800) {
      const h0 = sh[0];
      sh = [h0, { center: h0.center, half: h0.half * 0.75 }, { center: h0.center, half: h0.half * 0.55 }];
    }
    while (sh.length < 3) sh.push({ center: focus.center, half: sh[sh.length - 1].half / 3 });
    sh = [sh[0], sh[sh.length - 2], sh[sh.length - 1]];
    return {
      index,
      shot: s,
      look: asmF.looks?.[s.id] || null,
      t0: s.start,
      t1: s.end,
      sunDir: su.dir,
      strength: su.strength,
      focus,
      shadow: sh,
      camera: c,
      moverShadow: s.moverShadow || {
        center: focus.center,
        half: Math.max(r * 1.5, sh[0].half > 600 && r > 200 ? sh[0].half : 0),
      },
    };
  });
  if (W.soft?.any)
    for (const si of shots)
      if (!si.shot.moverShadow) si.moverShadow = W.soft.widen(si.moverShadow, si.focus, si.shot.id);
  const CHARS = await collectChars({ W, asm: asmF, film, shots, config, device });
  pre?.scene(shots);
  await attachSceneMaterials({
    device,
    shader,
    config,
    materials,
    grains,
    relief,
    reliefMod,
    world: W,
    assembly: asmF,
    plan,
    film,
  });
  const fast = lean && fastOn(config);
  const fxFirst =
    !!fast &&
    fast.fxFirst !== false &&
    overlap &&
    !!pre &&
    cfgUse('fx') &&
    cfgUse('lighting') &&
    !!lightMod.EARLY_START &&
    !!(await imp('fx/fx.js')).CAPABILITIES?.beforeSky;
  pre?.claim();
  const mesh =
    bare && !grains.empty ? await mkMesh(materials, false) : (await charsMesh(meshP)) || (await mkMesh(materials));
  const assets = new Map();
  const assetOf = (m) => {
    if (!assets.has(m)) {
      const a = mesh.addModel(m, { doubleSided: !!m.doubleSided });
      assets.set(m, { a, groups: a.groups || ['root'], m });
    }
    return assets.get(m);
  };
  const pick = cfgModels.pickLod || ((m, d, fov) => 0);
  const samples = shots.map((si) =>
    [0, 1, 2, 3, 4].map((k) => {
      const t = si.shot.start + si.shot.duration * Math.min(k / 4, 0.999);
      return { c: film.cameraAt(t), st: W.evaluate(W.fAt(t, si.index)) };
    }),
  );
  for (const I of W.instances) {
    const have = [0, 1, 2].filter((l) => I.lods[l]);
    const near = (l) => have.reduce((b, x) => (Math.abs(x - l) < Math.abs(b - l) ? x : b));
    I.lodFor = shots.map((si) => {
      if (I.spec.lod != null) return near(I.spec.lod);
      let best = 2;
      for (let k = 0; k < 5; k++) {
        const { c, st } = samples[si.index][k];
        const p = I.moving ? A.m4p(st.root[I.index], I.lcenter) : I.center,
          scl = I.radius / (len(sub(I.model.bounds.max, I.model.bounds.min)) / 2 || 1);
        best = Math.min(
          best,
          pick(
            I.model,
            len(sub(p, c.position)) / (scl * (I.spec.lodBias || 1) * (config.meshLodScale || 1)),
            c.fovY,
            1080,
          ),
        );
      }
      return near(best);
    });
    I.assets = {};
  }
  const addAssets = () => {
    for (const I of W.instances) {
      const have = [0, 1, 2].filter((l) => I.lods[l]);
      for (const l of new Set(have)) {
        const e = assetOf(I.lods[l]);
        I.assets[l] = { ...e, map: e.groups.map((g) => Math.max(0, I.groups.indexOf(g))) };
      }
    }
  };
  const hiddenOf = (I, m) => {
    const h = I.spec.hide || [];
    if (!h.length && !W.hiddenRoles.size) return undefined;
    return new Set(
      m.parts
        .filter((p) => h.includes(p.name) || (p.role && (h.includes(p.role) || W.hiddenRoles.has(p.role))))
        .map((p) => p.id),
    );
  };
  let D = [],
    SD = null,
    meshBuilt = null,
    madeMeshes;
  const meshesMade = new Promise((r) => (madeMeshes = r));
  const buildMeshes = async () => {
    await geoReady();
    await LODS.prepare({ W, film, shots, config, device, camAt, mesh, chars: CHARS });
    addAssets();
    D = W.deformers.map((d) => {
      if (d.X) return { d, soft: true };
      const cap = (d.maxVertices || d.count) * 3;
      return {
        d,
        h: mesh.addDeformer(d),
        a: new Float32Array(cap),
        b: new Float32Array(cap),
        fa: new Float32Array(cap),
        fb: new Float32Array(cap),
      };
    });
    SD = W.soft?.any ? softDraws(W, mesh, film, S, hiddenOf) : null;
    if (CHARS) CHARS.attach(mesh, mesh.charMaterials || materials);
    meshBuilt = Promise.resolve(mesh.commit());
    if (overlap && cfgUse('fx') && cfgUse('lighting')) meshBuilt.catch(() => {});
    else await meshBuilt;
    D.forEach((q, i) => {
      if (q.d.dynamic || q.soft) return;
      let r = null;
      search: for (const u of [0, 0.5, 0.25, 0.75, 0.99])
        for (let k = 0; k < film.shots.length; k++) {
          const s = film.shots[k];
          if (q.d.shots && !q.d.shots.includes(s.id)) continue;
          if ((r = W.deformAt(q.d, i, W.evaluate(W.fAt(s.start + s.duration * u, k)), q.a, q.fa))) break search;
        }
      if (r) {
        mesh.setDeformer(q.h, q.a, q.a, null, null, true);
        mesh.setDeformer(q.h, q.a, q.a, null, null, false);
      }
    });
    mark('meshes');
    madeMeshes();
  };
  if (!fxFirst) await buildMeshes();
  const lightEarly = fxFirst && fast.lightEarly !== false;
  const stills = [];
  const stillOf = (I, e, si) => {
    if (!mesh.cachesCasters) return null;
    const T = stills[si] || findStill(si),
      m = T.get(I.index);
    if (!m) return null;
    return e.still?.[si] || ((e.still ||= [])[si] = e.map.map((g) => m[g]));
  };
  function findStill(si) {
    let T;
    if (!T) {
      T = stills[si] = new Map();
      const s = shots[si].shot,
        S8 = [0, 0.13, 0.29, 0.41, 0.57, 0.71, 0.86, 0.999].map((u) => W.evaluate(W.fAt(s.start + s.duration * u, si)));
      for (const J of W.instances) {
        const i = J.index;
        if (!S8.every((q) => q.vis[i]) || J.model.mesh.indices.length < 3000) continue;
        T.set(
          i,
          J.groups.map((g, k) => {
            const m = S8[0].grp[i][k];
            return S8.every((q) => {
              const n = q.grp[i][k];
              if (n === m) return true;
              for (let c = 0; c < 16; c++) if (n[c] !== m[c]) return false;
              return true;
            });
          }),
        );
      }
    }
    return T;
  }
  let drawKey = 0;
  function poseScene(st, pst) {
    const list = [];
    SD?.begin();
    CHARS?.pose(st, pst);
    for (const I of W.instances) {
      const i = I.index;
      if (!st.vis[i]) continue;
      const e = I.assets[I.lodNow ?? I.lodFor[st.f.shotIndex]],
        pv = pst.vis[i] ? pst : st,
        s8 = st.st8[i],
        mv = !baked(I, st.f.shot.id);
      const mats = e.map.map((g) => st.grp[i][g]);
      list.push({
        asset: e.a,
        matrices: mats,
        prev: pv === st || !I.moving ? mats : e.map.map((g) => pv.grp[i][g]),
        kind: mv ? 33 : 32,
        mover: mv ? i + 1 : 0,
        inst: i + 1,
        seed: I.seed,
        tint: I.spec.tint,
        emit: s8?.emit ?? 1,
        kelvin: s8?.kelvin ?? 0,
        castShadow: I.castShadow,
        dynamic: mv,
        hidden: e.hid,
      });
      if (SD && I.skin) SD.host(I, e, list[list.length - 1], st, pst);
      if (I.charHost) list[list.length - 1].visible = false;
    }
    if (mesh.cachesCasters) {
      let k = 0;
      for (const I of W.instances)
        if (st.vis[I.index])
          list[k++].still = stillOf(I, I.assets[I.lodNow ?? I.lodFor[st.f.shotIndex]], st.f.shotIndex);
    }
    LODS.afterPose(st, list);
    mesh.setDraws(list);
    SD?.free(st, pst);
    D.forEach((q, i) => {
      if (q.soft) return;
      const r = W.deformAt(q.d, i, st, q.a, q.fa);
      if (!r) {
        mesh.setDeformer(q.h, q.a, q.a, null, null, false);
        return;
      }
      if (pst === st || !W.deformAt(q.d, i, pst, q.b, q.fb)) q.b.set(q.a);
      mesh.setDeformer(
        q.h,
        q.a,
        q.b,
        ArrayBuffer.isView(r) ? r : r.frames || (q.fa[0] || q.fa[1] || q.fa[2] ? q.fa : null),
        q.d.dynamic ? r : q.d.adopted && r.temp != null ? { temp: r.temp } : null,
        true,
      );
    });
    const G = (s) =>
      relief.moving.map((m) => {
        const n = W.W.nodes[m.nodeIndex];
        return s.on.get(n) === 0 ? { position: [0, -1e7, 0], quat: A.QI } : A.m4split(s.node(n));
      });
    const gc = G(st),
      gp = pst === st ? gc : G(pst).map((p, i) => (len(sub(p.position, gc[i].position)) > 500 ? gc[i] : p));
    return [gc, gp];
  }
  const lockHidden = () => {
    for (const I of W.instances) for (const e of Object.values(I.assets)) e.hid = hiddenOf(I, e.m);
  };
  lockHidden();
  const fxAhead = !!pre && cfgUse('fx') && !!(await imp('fx/fx.js')).CAPABILITIES?.beforeSky,
    lightAhead = !!pre && !!lightMod.EARLY_START;
  let sky,
    anyRot,
    envMap = null;
  const env = {},
    rot = (si) => si.skyRotation;
  const setSky = (si) => {
    if (sky.setRotation && anyRot) sky.setRotation(rot(si));
  };
  const setEnv = (si) => {
    setSky(si);
    Object.assign(env, sky.updateEnvironment(si.sunDir), {
      sh: si.sh,
      sunDir: si.sunDir,
      planetDir: sky.centerDirection || skyCfg.centerDirection,
      planetRadius: sky.planetAngularRadius || Math.asin(P.radius / pd),
    });
    envMap?.fill(env.prefiltered);
  };
  const sunP = quiet(async () => {
    sky = await skyP;
    mark('sky');
    for (const si of shots) {
      si.skyRotation = si.shot.planet?.rotation || asmF.skyRotation?.[si.shot.id] || null;
      if (!si.skyRotation && cfgUse('sky') && config.clearRings !== false && sky.planetAngularRadius) {
        sky.setRotation?.(null);
        const c = clearRings(
          sky,
          [film.sunAt(si.t0).dir, si.sunDir, film.sunAt(si.t1 - 1e-3).dir],
          sky.planetAngularRadius,
        );
        if (c) {
          si.skyRotation = c.rows;
          si.skySwing = c.deg;
          console.info(`sky of ${si.shot.id} turned ${c.deg} degrees to clear the rings`);
        }
        sky.setRotation?.(null);
      }
    }
    anyRot = shots.some(rot);
    for (const si of shots) {
      setSky(si);
      si.bakeSun = Math.max(0, ...[si.t0, si.t1 - 1e-3].map((t) => sky.sunLight(film.sunAt(t).dir).visibility ?? 1));
      const l = sky.sunLight(si.sunDir);
      si.transmittance = l.transmittance;
      si.irradiance = mul(l.irradiance, si.strength);
      si.sh = sky.irradianceSH?.(si.sunDir);
    }
    setEnv(shots[0]);
    return sky;
  });
  if (!lightAhead) await sunP;
  let fx = null,
    lightDry = null,
    lightK = null;
  const fxFold = createFxFold(device, config);
  const lockLight = fxFold ? createLockLight(device, config) : null;
  const svc = {
    wgsl: (g = 0, opt = {}) => gbufWgsl(g, opt),
    layout: (omit) => shared.layout(omit),
    bind: (T, omit) => shared.bind(T || R.T, omit),
    formats: GFORMATS,
    frameBuffer: shared.frameBuf,
    lightBuffer: shared.lightBuf,
    maxLights: MAX_LIGHTS,
    shots,
    env,
    sky,
    brdf: materials.brdf || null,
    reactive: REACTIVE,
    frameAt,
    hasMovers:
      W.instances.some((I) => I.moving && !baked(I) && I.castShadow) ||
      W.deformers.length > 0 ||
      grains.movers > 0 ||
      !!CHARS?.casts,
    expandRelief: (a) => grains.expandRegion(a),
    captureEnv(i) {
      setEnv(shots[i]);
      cur = -1;
      return { ...env };
    },
    renderCasters(enc, a) {
      if (lightDry) return;
      let clear = !!a.clear;
      if (grains.empty && mesh.cachesCasters) {
        mesh.renderCasters(enc, { compare: 'less', which: 'all', ...a, clear });
        return;
      }
      if ((a.compare || 'less') === 'less') {
        grains.casters(enc, { ...a, clear, frameKey: drawKey });
        clear = false;
      }
      mesh.renderCasters(enc, { compare: 'less', which: 'all', ...a, clear });
    },
    async bakeCasters(a) {
      if (!meshBuilt || lightEarly) await meshesMade;
      await meshBuilt;
      await grains.bakeCasters({ ...a, clear: !!a.clear });
      if (a.shotIndex != null) bakingShot = a.shotIndex;
      if (bakingShot != null && posed !== bakingShot) poseStatic(bakingShot);
      const enc = device.createCommandEncoder();
      mesh.renderCasters(enc, { ...a, which: 'static', compare: 'less', clear: false });
      device.queue.submit([enc.finish()]);
    },
  };
  function baked(I, sid) {
    return (
      !I.moving ||
      (!!I.still &&
        (!cfgUse('lighting') || (!!config.stage && !I.anchored)) &&
        !(I.rides && (sid === undefined || I.rides.includes(sid))))
    );
  }
  let toZ = () => {};
  let bakingShot = 0,
    posed = null,
    cur = -1;
  function frameAt(t, shotIndex) {
    const fa = W.fAt(t, shotIndex),
      c = camAt(t),
      b = viewOf(c),
      su = film.sunAt(t);
    return {
      ...fa,
      camera: {
        position: [...c.position],
        target: [...c.target],
        right: b.r,
        up: b.u,
        forward: b.f,
        fovY: c.fovY,
        tanHalfY: Math.tan((c.fovY * Math.PI) / 360),
      },
      sun: { dir: su.dir, irradiance: shots[fa.shotIndex].irradiance },
      info: shots[fa.shotIndex],
    };
  }
  function poseStatic(i) {
    const st = W.evaluate(W.fAt(shots[i].shot.start + 0.001, i));
    CHARS?.hide();
    mesh.setDraws(
      LODC.bake(
        W.instances
          .filter((I) => baked(I, shots[i].shot.id) && (!I.moving || st.vis[I.index]))
          .map((I) => {
            const e = I.assets[I.lodFor[i]],
              m = e.map.map((g) => st.grp[I.index][g]);
            return {
              asset: e.a,
              matrices: m,
              prev: m,
              kind: 32,
              mover: 0,
              inst: I.index + 1,
              seed: I.seed,
              emit: 1,
              kelvin: 0,
              castShadow: I.castShadow,
              dynamic: false,
              hidden: SD ? SD.mask(I, e, i) : e.hid,
            };
          }),
        i,
      ),
    );
    posed = i;
  }
  const fxCore = await imp('classic/fx-host.js');
  const fxMod = cfgUse('fx') ? await imp('fx/fx.js') : fxCore;
  const fxC = ctxFor('fx', {
    ...svc,
    classic: fxCore,
    melts: asmF.melts || [],
    welds: asmF.welds || [],
    vents: asmF.vents || [],
  });
  svc.fxGeometry = fxC.fxGeometry = await createFxGeometry(
    device,
    shader,
    shared,
    (enc) => toZ(enc),
    fast && fast.mergeFx !== false && cfgUse('fx') && hasShotFx(film) ? config : null,
  );
  if (perfOn) perf.instrument?.(ctxFor('perf', svc));
  const fxP = quiet(async () => await startFx()).finally(() => {
    S.lightsAt = (t) => lightsAt(typeof t === 'object' ? t : W.fAt(t));
  });
  async function startFx() {
    if (!fxAhead) await sunP;
    if (config.fx !== 'off' && (cfgUse('fx') || fxC.melts.length || fxC.welds.length || fxC.vents.length)) {
      envMap = await createEnvMap(device, shader, cfgUse('fx') ? 1 : 6, undefined, overlap && fxAhead);
      if (sky) envMap.fill(env.prefiltered);
      else
        sunP.then(
          () => envMap.fill(env.prefiltered),
          () => {},
        );
      fxC.envTex = envMap.tex;
    }
    if (overlap && lightAhead && fxMod.CAPABILITIES?.deferCompile) fxC.deferCompile = true;
    if (
      fast &&
      fast.shotFx !== false &&
      fxC.deferCompile &&
      hasShotFx(film) &&
      /withShotFx/.test(String(fxMod.createFx))
    )
      fxC.shotFx = (await import('../fx/adopted-fx.js')).startShotFx(device, fxC);
    if (cfgUse('fx') && config.plumeTrim) fxC.config = { ...config, fxConfig: trimPlumes(S, fxMod, config) };
    return (fx = config.fx === 'off' ? null : await timed('fx', fxMod.createFx(device, fxC)));
  }
  const normL = (l, i) => ({ ...l, position: l.position || l.pos, id: l.id ?? 'fx' + i, kind: l.kind || 'practical' });
  const lightsAt = (fa0, c) => {
    const fa = W.evaluate(fa0).f;
    let lights = [
      ...(S._drop.size
        ? W.evaluate(fa).lights.filter((l) => !S._drop.has(l.id) && !(l.source === 'plan' && S._drop.has(l.kind + ':')))
        : W.evaluate(fa).lights),
      ...(fx?.lights?.(fa.t, fa) || []).map(normL),
    ];
    const cap = config.maxLights || 48;
    if (lights.length > cap) {
      const tgt = c || shots[fa.shotIndex].focus.center,
        sc = (l) =>
          (l.priority || 0) * 1e6 + (l.color[0] + l.color[1] + l.color[2]) / (len(sub(l.position, tgt)) + l.range) ** 2;
      lights = lights
        .map((l) => [sc(l), l])
        .sort((x, y) => y[0] - x[0])
        .slice(0, cap)
        .map((x) => x[1]);
    }
    return lights;
  };
  const mkLight = () => {
    const c = ctxFor('lighting', {
      ...svc,
      ...(cfgUse('lighting')
        ? {
            classic: {
              createLighting: async () =>
                (await imp('lib/light_classic.js')).createLighting(ctxFor('lighting', { ...svc, backend: grains })),
            },
          }
        : { backend: grains }),
    });
    if (lightAhead) {
      c.ready = { sky: sunP.then((k) => (c.sky = k)), lights: fxP.then(() => {}) };
      c.ready.sky.catch(() => {});
      c.ready.lights.catch(() => {});
    }
    return timed('lighting', lightMod.createLighting(c));
  };
  const lightP = lightEarly ? mkLight() : null;
  lightP?.catch(() => {});
  if (fxFirst) {
    await new Promise((r) => setTimeout(r, 0));
    await buildMeshes();
    lockHidden();
  }
  if (!lightAhead && !(pre && lightMod.independent)) await fxP;
  const [light, glue, PP] = await Promise.all([
    lightP || mkLight(),
    glueP,
    pipesP,
    fxC.deferCompile ? fxP.then((x) => x?.ready) : fxP,
    materialsReady(materials),
    meshBuilt,
    fxAhead && overlap ? fxP.then(() => envMap?.ready) : null,
  ]);
  /*lockgeo*/ await lgPipes; /*/lockgeo*/
  if (mesh.cachesCasters && grains.empty) for (const si of shots) findStill(si.index);
  W.settleCache?.();
  unshare();
  unprime();
  toZ = (enc) => glue.toZ(enc);
  mark('lighting');
  lockHidden();
  /*xt*/ await __xt.ready;
  /*/xt*/ const linS = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  /*lever*/ await __lvReady();
  /*/lever*/ const finBuf = buf(80, BU.UNIFORM),
    glBuf = buf(16, BU.STORAGE);
  let R = null,
    OW,
    OH,
    SS = 1,
    frame = 0,
    prev = null,
    ping = 0,
    debug = null;
  function resize(w, h) {
    if (R) {
      R.T.destroy();
      R.own.forEach((x) => x.destroy());
    }
    OW = w;
    OH = h;
    SS = Math.max(1, Math.min(config.renderScale ?? 1, Math.sqrt(9e6 / (w * h))));
    /*lever*/ SS = __lvSize(SS, w, h);
    /*/lever*/ w = Math.round(w * SS);
    h = Math.round(h * SS);
    const T = createTargets(device, w, h),
      own = [];
    const tx = (
      fmt,
      a = w,
      b = h,
      usage = TU.STORAGE_BINDING |
        TU.TEXTURE_BINDING |
        (PP.taa.pixel || PP.down.pixel || PP.up.pixel ? TU.RENDER_ATTACHMENT : 0),
    ) => {
      const t = device.createTexture({ size: [a, b], format: fmt, usage });
      own.push(t);
      return t;
    };
    const hist = [tx('rgba16float'), tx('rgba16float')],
      dn = [],
      upt = [];
    let bw = w,
      bh = h;
    for (let i = 0; i < 6; i++) {
      bw = Math.max(1, bw >> 1);
      bh = Math.max(1, bh >> 1);
      dn.push(tx('rgba16float', bw, bh));
    }
    for (let i = 0; i < 5; i++) upt.push(tx('rgba16float', dn[i].width, dn[i].height));
    const bpr = Math.ceil((OW * 4) / 256) * 256,
      out = tx(PP.capFormat || 'rgba8unorm', OW, OH, TU.RENDER_ATTACHMENT | TU.COPY_SRC),
      rb = null;
    const pb = (k, l) =>
      !PP.merged || k !== PP.down
        ? pixelList(device, k, l)
        : l.length === 3
          ? pixelList(device, k, [...l, l[0]])
          : pixelList(device, k, l, 0, 1);
    const gl = PP.sv ? [glBuf] : [T.views.depth, grains.frameBuf];
    R = {
      T,
      own,
      w,
      h,
      dn,
      out,
      outV: out.createView(),
      rb,
      bpr,
      taa: [0, 1].map((i) =>
        pb(PP.taa, [grains.frameBuf, T.views.hdr, hist[i], T.views.depth, T.views.motion, linS, hist[1 - i]]),
      ),
      sv: PP.sv && bg(PP.sv, [grains.frameBuf, T.views.depth, glBuf]),
      d0: [0, 1].map((i) => pb(PP.down, [hist[1 - i], linS, dn[0]])),
      d: dn.slice(1).map((t, i) => pb(PP.down, [dn[i], linS, t])),
      u: [4, 3, 2, 1, 0].map((i) => ({ g: pb(PP.up, [i === 4 ? dn[5] : upt[i + 1], linS, upt[i], dn[i]]), t: upt[i] })),
      fin: [0, 1].map((i) => bg(PP.fin, [finBuf, hist[1 - i], upt[0], linS, ...gl])),
      cap: [0, 1].map((i) => bg(PP.cap, [finBuf, hist[1 - i], upt[0], linS, ...gl])),
    };
    /*lockgeo*/ LG?.resize(R, PP, { hist, dn, upt, linS, frame: grains.frameBuf });
    /*/lockgeo*/ mesh.resize(w, h, T);
    grains.resize(w, h, T, mesh.coverage?.());
    glue.resize(T, grains.bodyBuf);
    /*xt*/ __xt.resize(R, hist, linS, grains.frameBuf);
    /*/xt*/ light.resize?.(w, h, T);
    fx?.resize?.(w, h, T);
    cur = -1;
    prev = null;
    /*lockgeo*/ LG?.start({
      w,
      h,
      shots: shots.map((s) => ({ t0: s.t0, t1: s.t1, id: s.shot?.id, index: s.index })),
      camAt: (t) => camAt(t, w / h),
      render: (t, c) => render(t, c, null, false, false),
      done: () => {
        cur = -1;
        reset();
      },
    });
    /*/lockgeo*/
    if (light.specialize) {
      const go = light.specialize,
        enc = device.createCommandEncoder(),
        seen = new Set();
      try {
        lightK = go({
          w,
          h,
          camAt: (t) => camAt(t, w / h),
          run(t, c, edit) {
            const i = film.shotIndexAt(t),
              first = !seen.has(i);
            seen.add(i);
            const D = (lightDry = { enc: first ? device.createCommandEncoder() : enc, edit });
            try {
              render(t, c, null, false, false)?.catch?.(() => {});
              if (!D.ok) throw D.err || new Error('probe frame failed');
              if (first) device.queue.submit([D.enc.finish()]);
            } finally {
              lightDry = null;
            }
          },
        });
      } catch (e) {
        console.warn('lighting: ' + e.message);
      }
      lightDry = null;
      cur = -1;
      reset();
    }
    if (fxFold && fx?.encode && !fxFold.started) {
      fxFold.started = true;
      try {
        const k = fxFold.start({
          shots: shots.map((s) => ({ t0: s.t0, t1: s.t1, id: s.shot?.id })),
          camAt: (t) => camAt(t, w / h),
          run: (t, c, free, full) => {
            if (full) {
              render(t, c, null, false, free)?.catch?.(() => {});
              return;
            }
            const Q = (lightDry = { fx: true });
            try {
              render(t, c, null, false, free)?.catch?.(() => {});
            } finally {
              lightDry = null;
            }
            if (!Q.ok) throw Q.err || new Error('probe frame failed');
          },
        });
        lightK = Promise.all([lightK, k]).then(() => {});
      } catch (e) {
        console.warn('fx fold: ' + e.message);
      }
      cur = -1;
      reset();
    }
    if (lockLight && fx?.encode) {
      try {
        lightK = lockLight.start(
          T,
          shots.map((s) => ({ t0: s.t0, t1: s.t1, id: s.shot?.id })),
          (t) => {
            const Q = (lightDry = { fx: true, ll: true });
            try {
              render(t, camAt(t, w / h), null, false, false)?.catch?.(() => {});
            } finally {
              lightDry = null;
            }
            if (!Q.ok) throw Q.err || new Error('probe frame failed');
          },
          lightK,
          svc,
        );
      } catch (e) {
        console.warn('lock light: ' + e.message);
      }
      cur = -1;
      reset();
    }
  }
  /*lockgeo*/ if (LG) {
    const lgResize = resize;
    resize = (w, h) => {
      lgResize(w, h);
      lightK = LG.ready(lightK);
    };
  }
  /*/lockgeo*/ const enter = (i) => {
    if (cur === i || __txp === 2) return;
    cur = i;
    setEnv(shots[i]);
    light.onShot?.(shots[i].shot, shots[i]);
    fx?.onShot?.(shots[i].shot, shots[i]);
  };
  function needsReset(t, c) {
    if (!prev) return true;
    const b = viewOf(c),
      dt = t - prev.t,
      dc = len(sub(c.position, prev.pos)),
      dist = len(sub(c.position, c.target));
    return (
      dt < -1e-6 ||
      dt > 0.25 ||
      dc > Math.max(5, dist * 0.25) ||
      dot(b.f, prev.f) < 0.9 ||
      Math.abs(c.fovY - prev.fov) / prev.fov > 0.15 ||
      film.shotIndexAt(t) !== prev.si
    );
  }
  const skyFrame = (f, enc) => ({
    encoder: enc,
    target: R.T.hdr,
    targetView: R.T.views.hdr,
    width: R.w,
    height: R.h,
    camera: { right: f.camera.right, up: f.camera.up, forward: f.camera.forward, fovY: f.camera.fovY },
    sunDir: f.sun.dir,
    depth: { texture: R.T.depthZ, mode: 'reversed' },
    jitter: f.camera.jitter,
    loadOp: 'load',
    t: f.t,
    shot: f.shot,
    shotIndex: f.shotIndex,
    local: f.local,
  });
  async function settleSky(t, c) {
    /*lever*/ __lvSync(resize, OW, OH, debug); /*/lever*/
    if (!needsReset(t, c) || !sky.settle) return;
    enter(film.shotIndexAt(t));
    const b = viewOf(c);
    await sky.settle({
      width: R.w,
      height: R.h,
      target: R.T.hdr,
      targetView: R.T.views.hdr,
      camera: { right: b.r, up: b.u, forward: b.f, fovY: c.fovY },
      sunDir: film.sunAt(t).dir,
      depth: { texture: R.T.depthZ, mode: 'reversed' },
      t,
      ...W.fAt(t),
    });
  }
  function reset() {
    prev = null;
    frame = 0;
    light.reset?.();
    fx?.reset?.();
    sky.reset?.();
  }
  const cpass = (enc, p, g, x, y) => {
    /*lockgeo*/ if (LG && LG.step(enc, p, g)) return;
    /*/lockgeo*/ if (p.pixel) return pixelRun(enc, p, [g]);
    const c = enc.beginComputePass();
    c.setPipeline(p);
    c.setBindGroup(0, g);
    c.dispatchWorkgroups(x, y);
    c.end();
  };
  const PC = {
    bloom: 0.07,
    glare: 1,
    vignette: 0.35,
    sharpen: 0.25,
    grain: 0.012,
    contrast: 1.25,
    saturation: 1.2,
    split: 0.7,
    film: 0,
    ...(config.post || {}),
  };
  let __txp = false;
  function __txProbe(t, c, free, away) {
    const p = prev,
      n = frame;
    prev = null;
    frame = 0;
    __txp = away ? 2 : true;
    try {
      return render(t, c, null, false, free);
    } finally {
      __txp = false;
      prev = p;
      frame = n;
    }
  }
  async function render(t, c, target, profile, free) {
    /*lever*/ if (!__txp && !lightDry) __lvSync(resize, OW, OH, debug); /*/lever*/
    const fa = W.fAt(t),
      si = shots[fa.shotIndex];
    enter(fa.shotIndex);
    const { w, h, T } = R,
      asp = w / h,
      b = viewOf(c),
      tanY = Math.tan((c.fovY * Math.PI) / 360);
    const near = fa.shot.near ?? config.near ?? A.clamp(si.focus.radius / 200, 0.05, 0.5);
    const vp0 = A.viewProj(b, tanY, asp, near);
    const rs = needsReset(t, c);
    let still = false;
    if (rs) {
      if (!__txp) reset();
    } else still = t === prev.t && len(sub(c.position, prev.pos)) === 0;
    const mi = DEBUG_VIEWS.indexOf(debug) + 1,
      raw = mi && mi !== 4;
    const ji = (frame % 16) + 1,
      jit = raw ? [0, 0] : [halton(ji, 2) - 0.5, halton(ji, 3) - 0.5];
    const vp = A.viewProj(b, tanY, asp, near, (-jit[0] * 2) / w, (jit[1] * 2) / h);
    const su = film.sunAt(t),
      sl = sky.sunLight(su.dir);
    const exposure = (light.exposure ? light.exposure(fa) : 6) * su.exposure;
    const st = W.evaluate(fa),
      pst = rs ? st : W.evaluate(W.fAt(prev.t, fa.shotIndex));
    const lights = lightsAt(fa);
    const f = {
      ...fa,
      tPrev: rs ? t : prev.t,
      frameIndex: frame,
      reset: rs,
      still,
      debugView: debug,
      width: w,
      height: h,
      camera: {
        position: [...c.position],
        target: [...c.target],
        right: b.r,
        up: b.u,
        forward: b.f,
        fovY: c.fovY,
        tanHalfY: tanY,
        aspect: asp,
        near,
        jitter: jit,
        viewProj: vp,
        viewProjNJ: vp0,
        prevViewProj: rs ? vp0 : prev.vp,
        camDelta: rs ? [0, 0, 0] : sub(c.position, prev.pos),
      },
      sun: {
        dir: su.dir,
        irradiance: mul(sl.irradiance, su.strength),
        transmittance: sl.transmittance,
        angularRadius: sky.encoding?.sunAngularRadius || 0.00465,
      },
      authored: !free,
      exposure,
      lights,
      lightBuffer: shared.lightBuf,
      lightCount: shared.writeLights(lights, c.position),
      targets: T,
    };
    Object.assign(f, {
      viewProj: vp,
      camPos: f.camera.position,
      right: b.r,
      up: b.u,
      fwd: b.f,
      tanHalfY: tanY,
      frame,
      hdr: T.hdr,
      depth: T.depth,
      envTex: envMap?.tex,
      sunDir: su.dir,
      sunColor: f.sun.irradiance,
    });
    if (lightDry) lightDry.edit?.(f);
    shared.writeFrame(f, mi);
    if (lightDry?.fx) {
      try {
        if (lightDry.ll) lockLight.sample(fx, f);
        else fxFold.sample(fx, f);
        lightDry.ok = true;
      } catch (e) {
        lightDry.err = e;
      }
      frame++;
      prev = { t, pos: [...c.position], f: b.f, fov: c.fovY, vp: vp0, si: fa.shotIndex };
      return {};
    }
    if (lightDry) {
      f.encoder = lightDry.enc;
      f.probing = true;
      try {
        light.encode(f);
        lightDry.ok = true;
      } catch (e) {
        lightDry.err = e;
      }
      return {};
    }
    for (const I of W.instances) {
      if (!free || I.spec.lod != null || (SD && SD.keep(I, st.f.shotIndex))) {
        I.lodNow = undefined;
        continue;
      }
      const have = Object.keys(I.assets).map(Number);
      let l = pick(
        I.model,
        len(sub(A.m4p(st.root[I.index], I.lcenter), c.position)) /
          ((I.spec.scale?.length ? 1 : I.spec.scale || 1) * (I.spec.lodBias || 1)),
        c.fovY,
        1080,
      );
      I.lodNow = have.reduce((x, y) => (Math.abs(y - l) < Math.abs(x - l) ? y : x));
    }
    drawKey++;
    posed = null;
    mesh.setFrame(f);
    const [gc, gp] = poseScene(st, pst);
    /*lockgeo*/ if (LG?.posing) return LG.posed(f);
    /*/lockgeo*/ grains.F.set([...su.dir, 1], O.sun);
    grains.setFrame(f, gc, gp);
    let stage = 'shadows';
    const mkEnc = () => labelPasses(device.createCommandEncoder(), () => stage);
    let enc = mkEnc(),
      t0 = 0;
    const prof = {};
    f.encoder = enc;
    const cut = async (k) => {
      device.queue.submit([enc.finish()]);
      await device.queue.onSubmittedWorkDone();
      const n = performance.now();
      prof[k] = n - t0;
      t0 = n;
      enc = f.encoder = mkEnc();
    };
    if (profile) {
      await device.queue.onSubmittedWorkDone();
      t0 = performance.now();
    }
    const gx = Math.ceil(w / 8),
      gy = Math.ceil(h / 8);
    const needLight = !raw || mi === 5 || mi === 6;
    if (needLight && !__txp) light.prepare?.(f);
    if (profile) await cut('shadows');
    stage = 'generate';
    grains.generate(enc);
    if (profile) await cut('generate');
    stage = 'raster';
    const under = grains.covers?.();
    const whole = mesh.fillsAll?.() && grains.empty;
    if (whole) mesh.encodeGeometry(enc);
    else {
      if (under) grains.raster(enc, (e) => mesh.encodeGeometry(e));
      else {
        grains.raster(enc);
        glue.toZ(enc);
      }
      glue.motion(enc);
    }
    if (profile) await cut('raster');
    stage = 'meshes';
    if (!under) mesh.encodeGeometry(enc);
    if (profile) await cut('meshes');
    stage = 'materials';
    /*save*/ reuseFrame(!__txp && !mi);
    /*/save*/ /*lever*/ __lvBefore(!__txp);
    /*/lever*/ mesh.encodeMaterials(enc);
    if (__txp) {
      device.queue.submit([enc.finish()]);
      return prof;
    }
    if (fx?.geometry) {
      stage = 'fx';
      fx.geometry(f);
      stage = 'materials';
    }
    if (mi === 4) glue.neutral(enc);
    glue.toZ(enc);
    if (profile) await cut('materials');
    if (needLight) {
      stage = 'light';
      const llHeld = !!lockLight && !raw && !mi && !!fx && lockLight.begin(enc, f, profile);
      light.encode(f);
      if (llHeld) {
        enc = f.encoder = lockLight.split(enc, mkEnc, profile);
      }
      if (profile) await cut('light');
      if (!raw) {
        stage = 'sky';
        /*lockgeo*/ if (LG) LG.sky(sky, skyFrame(f, enc), enc, whole && !profile && !!fx && mi !== 4);
        else /*/lockgeo*/ sky.render(skyFrame(f, enc));
        if (profile) await cut('sky');
        stage = 'fx';
        if (llHeld) lockLight.effects();
        if (fx && mi !== 4) {
          try {
            if (fxFold) fxFold.encode(fx, enc, f);
            else fx.encode(enc, f);
          } catch (e) {
            if (llHeld) lockLight.drop();
            throw e;
          }
        }
        if (llHeld && !profile) lockLight.end();
        if (profile) await cut('fx');
      }
    }
    stage = 'post';
    if (raw) glue.debug(enc, mi, target || R.outV, !!target || PP.capFormat === format, OW, OH);
    else {
      const sz = dot(su.dir, b.f);
      let x = 9,
        y = 9,
        gs = 0;
      if (sz > 0.05) {
        x = dot(su.dir, b.r) / sz / tanY / 2;
        y = -dot(su.dir, b.u) / sz / tanY / 2;
        const out = Math.max(Math.abs(x) - asp / 2, Math.abs(y) - 0.5, 0);
        gs = (GRADE?.glare ?? PC.glare) * Math.max(0, 1 - out / 0.6);
        if (sky.glare) gs *= sky.glare(fa.shotIndex);
      }
      device.queue.writeBuffer(
        finBuf,
        0,
        new Float32Array([
          exposure,
          GRADE?.bloom?.strength ?? PC.bloom,
          Math.floor(t * 60),
          PC.vignette,
          OW,
          OH,
          PC.sharpen /*xt*/ + __xt.sharp(f) /*/xt*/,
          PC.grain,
          x,
          y,
          gs,
          /*lever*/ __lvUp(SS) /*/lever*/,
          ...f.sun.irradiance,
          0,
          ...(GRADE?.wgsl ? GRADE.params?.(f) || [0, 0, 0, 0] : [PC.contrast, PC.saturation, PC.split, PC.film]),
        ]),
      );
      if (PP.sv) cpass(enc, PP.sv, R.sv, 1, 1);
      /*xt*/ if (!__xt.run(enc, ping, f, typeof LG !== 'undefined' ? LG : null, PP.taa, R.taa[ping], cpass))
        /*/xt*/ cpass(enc, PP.taa, R.taa[ping], gx, gy);
      cpass(enc, PP.down, R.d0[ping], Math.ceil(R.dn[0].width / 8), Math.ceil(R.dn[0].height / 8));
      R.d.forEach((g, i) =>
        cpass(enc, PP.down, g, Math.ceil(R.dn[i + 1].width / 8), Math.ceil(R.dn[i + 1].height / 8)),
      );
      R.u.forEach(({ g, t: tt }) => cpass(enc, PP.up, g, Math.ceil(tt.width / 8), Math.ceil(tt.height / 8)));
      const p = enc.beginRenderPass({
        colorAttachments: [{ view: target || R.outV, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
      });
      p.setPipeline(target ? PP.fin : PP.cap);
      p.setBindGroup(0, (target ? R.fin : R.cap)[ping]);
      p.draw(3);
      p.end();
      ping = 1 - ping;
    }
    if (profile) await cut('post');
    else if (lockLight) lockLight.submit(enc);
    else device.queue.submit([enc.finish()]);
    frame++;
    prev = { t, pos: [...c.position], f: b.f, fov: c.fovY, vp: vp0, si: fa.shotIndex };
    return prof;
  }
  async function read() {
    if (!R.rb) {
      R.rb = buf(R.bpr * OH, BU.MAP_READ);
      R.own.push(R.rb);
    }
    const enc = device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: R.out }, { buffer: R.rb, bytesPerRow: R.bpr }, [OW, OH]);
    device.queue.submit([enc.finish()]);
    await R.rb.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(R.rb.getMappedRange()),
      out = new Uint8Array(OW * OH * 4);
    for (let y = 0; y < OH; y++) out.set(src.subarray(y * R.bpr, y * R.bpr + OW * 4), y * OW * 4);
    if (R.out.format === 'bgra8unorm') {
      const u = new Uint32Array(out.buffer);
      for (let i = 0; i < u.length; i++) {
        const v = u[i];
        u[i] = (v & 0xff00ff00) | ((v & 255) << 16) | ((v >>> 16) & 255);
      }
    }
    R.rb.unmap();
    return { width: OW, height: OH, data: out };
  }
  return {
    __txh: { device, materials, aspect: () => (R ? R.w / R.h : 0), probe: __txProbe },
    film,
    plan,
    whole,
    scene: S,
    svc,
    camAt,
    resize,
    render,
    read,
    reset,
    get ready() {
      return lightK;
    },
    settle: settleSky,
    loadBreakdown: { ...T0, ...mark2() },
    config,
    grains,
    setDebug(v) {
      v = DEBUG_VIEWS.includes(v) ? v : null;
      if (v !== debug) {
        debug = v;
        reset();
      }
    },
    counters: async () => (
      await globalThis.__lodSoft?.sync?.(),
      { ...(await grains.counters()), mesh: mesh.stats?.() }
    ),
    dispose() {
      /*xt*/ __xt.dispose();
      /*/xt*/ lockLight?.dispose();
      for (const m of [fx, light, mesh, materials, sky, ...W.movers]) m?.dispose?.();
    },
  };
}
import { hookEngine as __txHook } from './texkit_host.js';
export async function createRenderer(...a) {
  return __txHook(await __txCreate(...a));
} // texkit host
/*save*/ import { reuseFrame } from './save_reuse.js';
/*/save*/
/*xt*/ import { createExtraTaa as __xtCreate } from './extra_taa.js';
/*/xt*/
/*lever*/ import { lvReady as __lvReady } from './lever_hook.js';
import { lvSize as __lvSize, lvUp as __lvUp, lvSync as __lvSync } from './lever.js';
import { lvBefore as __lvBefore, lvAfter as __lvAfter } from './lever_shade.js';
/*/lever*/
