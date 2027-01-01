import { warmPlan as __speedWarm, warmRest as __speedWarmRest } from './modules/speed-gate/gate.js';
import { sxSettle, sxPlan, sxEarly } from './streamtex/index.js'; /*streamtex*/
import { exitHook as __speedExit } from './modules/speed-exit/exit.js';
import './modules/speed-air/weather.js';
import { gilLoad } from './gil/field.js'; /*gil*/
import { installEvo } from './evo/look.js';
import { startSpecialized, specializedReady } from './modules/speed/specialize.js';
import { FITTED } from './evo/fitted.js';

import { Engine, modId } from './engine/engine.js';
import { SCENE } from './sceneDesc.js';
import { Timeline } from './timeline.js';
import * as CAM from './camera.js';
import { createModules } from './modules/index.js';
import { writeFrameState, LOOK } from './state.js';
import { applyLook, tuneTarget } from './lookdev.js';
import CONFIG from './teams/performance/config.js';
import { WORLD, impactRecord } from './core/world.js';
import { setCameraPath } from './core/campath.js';
import { resolveAnchors, simOffsetOf, EDIT, SHOT_LIST, CUTS, DURATION, shotIndex, simTime } from './core/retime.js';
import { TEAMS, ownerOfModule } from './core/teams.js';
import { releaseGeometry } from './station/release.js';

export const ENGINE_NAME = 'storm-optics';
globalThis.ST = { CAM, LOOK, SCENE, WORLD, EDIT };

export async function mount(canvas, options = {}) {
  const t0 = performance.now();
  const pname = options.quality && CONFIG.profiles[options.quality] ? options.quality : CONFIG.default || 'live';
  const profile = { name: pname, ...CONFIG.profiles[pname] };
  const given = Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined));
  const opts = {
    autoplay: true,
    debug: false,
    capture: false,
    seed: 1,
    lod: profile.lod,
    surfaceQuality: profile.surfaceQuality,
    ...profile.options,
    ...given,
    budget: { ...(profile.scale ? { scale: profile.scale } : {}), ...profile.budget, ...given.budget },
    off: [
      ...(profile.off || []),
      ...String(given.off || '')
        .split(',')
        .filter(Boolean),
    ].join(','),
  };
  const engine = await Engine.create(canvas, opts, true);
  __speedExit(engine);
  engine.profile = profile;
  globalThis.ST.engine = engine;
  for (const [k, v] of Object.entries(TEAMS.lighting.includes || {})) engine.lib.add(k, v);
  await TEAMS.performance.setup?.(engine, profile);
  sxEarly(engine);
  engine.duration = SCENE.duration;
  const timeline = new Timeline(opts.seed);
  engine.timeline = timeline;
  const mods = await createModules(engine, opts);
  __trimEarly(engine);
  await engine.loadModules(mods);
  for (const m of engine.modules) m.team ||= ownerOfModule(modId(m));
  engine.particlesHidden = (m) =>
    !!engine.skipParticles && (m.constructor.id === 'spray' || m.constructor.id === 'surf' || !!m.isParticles);
  applyLook(engine);
  const evo = installEvo(engine, opts.evoLook || FITTED, opts);
  startSpecialized(engine);
  const fxCore = engine.services.effects;
  if (engine.fxLandings && fxCore && !fxCore.landings) fxCore.landings = engine.fxLandings;
  else if (engine.fxLandings && !fxCore) engine.services.effects = { landings: engine.fxLandings };
  if (!engine.services.impacts.every((e) => e.x !== undefined))
    engine.services.impacts = engine.services.impacts.map(impactRecord);
  await TEAMS.performance.afterLoad?.(engine, profile);
  if (!TEAMS.lighting.buildSurface) releaseGeometry(engine);
  if (engine.services.station?.surface?.gi?.ready) await engine.services.station.surface.gi.ready;
  await gilLoad(engine);
  await engine.device.queue.onSubmittedWorkDone();
  let width = opts.width || canvas.clientWidth || canvas.width || 1280,
    height = opts.height || canvas.clientHeight || canvas.height || 720;
  let dpr = opts.dpr ?? Math.min(window.devicePixelRatio || 1, 2);
  if (opts.capture) {
    width = opts.width || canvas.width;
    height = opts.height || canvas.height;
    dpr = 1;
  }
  engine.resize(width, height, dpr);
  const impacts =
    (engine.impactsPublished && engine.services.impacts) ||
    (engine.services.impacts !== engine.defaultImpacts && engine.services.impacts) ||
    engine.services.spray?.impacts ||
    engine.services.surf?.bursts
      ?.filter((b) => b.rel > 0.6)
      .map((b) => ({ t: b.t, pos: [b.st.x, 0, b.st.z], strength: Math.min(1.2, b.rel) }));
  resolveAnchors(engine.services.impacts);
  if (EDIT.rig !== 'legacy' && SHOT_LIST.some((S) => S.staging.anchor) && CAM.SHOTS?.every((S) => S.staging))
    CAM.setShots?.(SHOT_LIST.map((S) => ({ ...S, sim: simOffsetOf(S) })));
  const rig = CAM;
  rig.setImpacts?.(impacts);
  const D = DURATION,
    sensor = EDIT.sensorHeightMm ?? 24;
  const wrap = (t) => ((t % D) + D) % D;
  let time = wrap(opts.startTime ?? 0);
  let playing = false;
  let camOverride = null;
  let lastNow = performance.now();
  let raf = 0;
  let disposed = false;
  const fpsAcc = { n: 0, last: performance.now() };
  let lastRenderT = null;
  let lastRenderCam = null;
  let stillFrames = 0;
  let userHidden = new Set();
  const camCtx = { impacts: impacts || engine.services.impacts, world: WORLD, services: engine.services };
  const getCam = (t) => {
    const i = shotIndex(t),
      S = SHOT_LIST[i],
      st = S.staging;
    let c;
    const sampler = TEAMS.surge?.sample || (EDIT.rig === 'legacy' ? null : TEAMS.camera.sample);
    if (sampler) {
      c = { ...sampler(S, t, { ...camCtx, shot: S }) };
      c.fovY ??= 2 * Math.atan(sensor / 2 / (c.focalMm || 24));
      if (c.fovY > Math.PI) c.fovY *= Math.PI / 180;
      c.fStop ??= 8;
      c.focusDistance ??= Math.hypot(
        c.target[0] - c.position[0],
        c.target[1] - c.position[1],
        c.target[2] - c.position[2],
      );
      c.up ||= [0, 1, 0];
    } else c = { ...rig.authoredCamera(t, impacts) };
    c.up ||= [0, 1, 0];
    c.shot = i;
    c.editT = t;
    c.simShift = simOffsetOf(S);
    if (st.shaftGain !== undefined) c.shaftGain = st.shaftGain;
    return c;
  };
  setCameraPath(getCam);
  engine.externalCam = () => !!camOverride;
  const currentCam = () => camOverride || getCam(time);
  function timeStep() {
    if (lastRenderT === null) return { seek: true, dt: 1 / 60 };
    const fwd = wrap(time - lastRenderT);
    if (fwd <= SEEK_S) return { seek: false, dt: fwd };
    return { seek: true, dt: 1 / 60 };
  }
  let staged = null,
    undo = [];
  function enterShot(S) {
    if (staged === S) return;
    for (const [o, k, v, now] of undo.reverse()) if (o[k] === now) o[k] = v;
    undo = [];
    staged = S;
    engine.hidden = new Set([...userHidden, ...(S.staging.hide || [])]);
    engine.budget.cache.mat = null;
    const T = S.staging.tune || {};
    const put = (path, vals) => {
      const o = tuneTarget(engine, path);
      if (o && vals)
        for (const k in vals) {
          undo.push([o, k, o[k], vals[k]]);
          o[k] = vals[k];
        }
    };
    for (const g of ['look', 'post', 'station', 'lens']) put(g, T[g]);
    for (const [id, v] of Object.entries(T.mods || {})) put('mods.' + id, v);
    for (const m of engine.modules) m.onShot?.(S.host, S.staging.params?.[m.team] || {});
  }
  const viewless = new Map();
  function renderRaw(t, cam, dt) {
    const S = SHOT_LIST[shotIndex(t)],
      w = simTime(t, S);
    enterShot(S);
    if (camOverride) {
      if (!viewless.has(S))
        viewless.set(S, { ...S.staging, ev: 0, keyYaw: undefined, poolX: undefined, shaftGain: undefined });
      engine.staging = viewless.get(S);
    } else engine.staging = S.staging;
    engine.frameInfo = { filmT: t + S.shift, shot: S.host, staging: engine.staging };
    engine.render(cam, w, dt, (f, e) => writeFrameState(f, e, timeline.evaluate(w, S.host, t + S.shift), w));
  }
  let resets = 0;
  function prepareSeek(cam) {
    engine.invalidateHistory();
    engine.resetExposure = true;
    resets++;
  }
  function renderOnce(dtOverride) {
    const cam = currentCam();
    const { seek, dt } = timeStep();
    const editCut = !seek && shotIndex(time) !== shotIndex(lastRenderT);
    const cut =
      !seek &&
      lastRenderCam !== null &&
      (editCut || cam.shot !== lastRenderCam.shot || isCameraCut(lastRenderCam, cam));
    if (seek || cut) {
      prepareSeek(cam);
      stillFrames = 0;
    }
    const still = !seek && !cut && dt === 0 && lastRenderCam !== null && sameCamera(lastRenderCam, cam);
    const step = dtOverride ?? dt;
    stillFrames = still && engine.historyValid ? stillFrames + 1 : 0;
    renderRaw(time, cam, step);
    lastRenderT = time;
    lastRenderCam = cam;
  }
  function countFrame(now, cpuMs) {
    fpsAcc.n++;
    if (now - fpsAcc.last > 500) {
      engine.stats.fps = fpsAcc.n / ((now - fpsAcc.last) / 1000);
      engine.stats.frameMs = (now - fpsAcc.last) / fpsAcc.n;
      fpsAcc.n = 0;
      fpsAcc.last = now;
    }
    engine.stats.cpuMs = cpuMs;
  }
  function frameLoop(now) {
    raf = 0;
    if (disposed || !playing) return;
    raf = requestAnimationFrame(frameLoop);
    const dtReal = Math.min(0.1, Math.max(0, (now - lastNow) / 1000));
    lastNow = now;
    time = wrap(time + dtReal);
    const before = performance.now();
    renderOnce(dtReal);
    countFrame(now, performance.now() - before);
  }
  const controller = {
    duration: D,
    engine,
    setTime(t) {
      time = wrap(t);
      if (opts.renderOnSet && !playing) controller.renderFrame();
    },
    getTime() {
      return time;
    },
    setOff(list) {
      engine.off = new Set([
        ...(profile.off || []),
        ...String(list || '')
          .split(',')
          .filter(Boolean),
      ]);
      engine.envDirty = true;
      engine.invalidateHistory();
    },
    setCamera(c) {
      if (c) {
        const fov = c.fovY ?? getCam(time).fovY;
        camOverride = {
          ...c,
          position: [...c.position],
          target: [...c.target],
          fovY: fov > Math.PI ? (fov * Math.PI) / 180 : fov,
        };
        delete camOverride.shot;
        delete camOverride.ev;
        delete camOverride.shaftGain;
        delete camOverride.poolX;
        delete camOverride.dofGain;
        delete camOverride.simShift;
        delete camOverride.editT;
        camOverride.focusDistance =
          Number.isFinite(c.focusDistance) && c.focusDistance > 0 ? c.focusDistance : undefined;
        camOverride.focalMm = undefined;
        if (!(camOverride.fStop > 0)) delete camOverride.fStop;
        if (c.up) camOverride.up = [...c.up];
      } else camOverride = null;
      if (opts.renderOnSet && !playing) controller.renderFrame();
    },
    getCamera(t) {
      const c = getCam(t ?? time);
      return {
        position: [...c.position],
        target: [...c.target],
        up: [...c.up],
        fovY: c.fovY,
        focusDistance: c.focusDistance,
        fStop: c.fStop,
        focalMm: c.focalMm,
        shot: c.shot,
      };
    },
    play() {
      if (playing || disposed) return;
      playing = true;
      lastNow = performance.now();
      fpsAcc.n = 0;
      fpsAcc.last = lastNow;
      if (!opts.capture && !raf) raf = requestAnimationFrame(frameLoop);
    },
    pause() {
      playing = false;
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    },
    isPlaying() {
      return playing;
    },
    renderFrame(dt) {
      const before = performance.now();
      renderOnce(dt);
      if (!playing) {
        if (before - fpsAcc.last > 2000) {
          fpsAcc.n = 0;
          fpsAcc.last = before;
        }
        countFrame(before, performance.now() - before);
      }
    },
    settle(n = 16) {
      const count = Math.max(1, Math.min(64, Math.round(n)));
      const post = engine.post;
      sxSettle(engine);
      for (let i = 0; i < count; i++) {
        const fresh = lastRenderT === null || timeStep().seek || !engine.historyValid;
        const k = fresh ? 0 : stillFrames + 1;
        post.taaBlendOverride = k > 0 ? Math.min(0.5, Math.max(1 / (k + 1), 0.04)) : undefined;
        renderOnce();
      }
      post.taaBlendOverride = undefined;
      engine.exposureDtOverride = undefined;
    },
    resize(w, h, d = 1) {
      width = w;
      height = h;
      dpr = d;
      engine.resize(w, h, d);
    },
    stats() {
      return {
        fps: engine.stats.fps,
        frameMs: engine.stats.frameMs,
        loadMs: engine.stats.loadMs,
        cpuMs: engine.stats.cpuMs,
        errors: engine.errors.slice(0, 10),
      };
    },
    dispose() {
      disposed = true;
      playing = false;
      cancelAnimationFrame(raf);
      engine.dispose();
    },
    async captureFrame() {
      return engine.captureRGBA();
    },
    async gpuSync() {
      await engine.device.queue.onSubmittedWorkDone();
    },
    resetHistory() {
      lastRenderT = null;
      engine.invalidateHistory();
      engine.frameIndex = 0;
      engine.post.histIdx = 0;
    },
    getFrameInfo(t) {
      const u = wrap(t ?? time),
        S = SHOT_LIST[shotIndex(u)],
        s = timeline.evaluate(simTime(u, S), S.host, u + S.shift);
      return { lightning: Math.min(1, s.flash), beamAngle: s.beamAngle, shot: getCam(wrap(t ?? time)).shot };
    },
    getCameraFloor(x, z) {
      const w = engine.services.world;
      let h = 0;
      if (w)
        for (let i = 0; i < 9; i++) h = Math.max(h, w.height(x + ((i % 3) - 1) * 6, z + (Math.floor(i / 3) - 1) * 6));
      const ch = engine.services.cragHeight;
      if (ch) for (let i = 0; i < 9; i++) h = Math.max(h, ch(x + ((i % 3) - 1) * 12, z + (Math.floor(i / 3) - 1) * 12));
      return Math.max(EDIT.floor ?? 16, h + 10);
    },
    getSceneInfo() {
      return { cuts: CUTS.slice(), ending: EDIT.ending || 'cut', ...WORLD.layout.view, ...EDIT.view };
    },
    getOverrideCamera() {
      return camOverride;
    },
    setLook(v) {
      evo.set(v);
    },
    getLook() {
      return { ...evo.P };
    },
  };
  enterShot(SHOT_LIST[shotIndex(time)]);
  sxPlan(engine, SHOT_LIST);
  renderOnce(1 / 60);
  evo.set(evo.fitted);
  await specializedReady(engine);
  renderOnce(1 / 60);
  for (let i = 0; i < 4 && engine.modules.some((m) => m.busy?.then); i++) {
    await Promise.all(engine.modules.map((m) => m.busy));
    renderOnce(1 / 60);
  }
  if (!opts.noWarmup) {
    const t00 = time,
      r00 = resets;
    for (const S of SHOT_LIST) {
      if (S === SHOT_LIST[shotIndex(t00)] && SHOT_LIST.length > 1) continue;
      for (const f of [0.002, 0.5]) {
        time = wrap(S.t0 + (S.t1 - S.t0) * f);
        lastRenderT = null;
        renderOnce(1 / 60);
        time = wrap(time + 1 / 60);
        renderOnce(1 / 60);
        for (let i = 0; i < 2 && engine.modules.some((m) => m.busy?.then); i++)
          await Promise.all(engine.modules.map((m) => m.busy));
      }
    }
    for (const wt of __speedWarm(engine)) {
      time = wrap(wt);
      lastRenderT = null;
      renderOnce(1 / 60);
      for (let i = 0; i < 2 && engine.modules.some((m) => m.busy?.then); i++)
        await Promise.all(engine.modules.map((m) => m.busy));
    }
    __speedWarmRest(engine);
    time = t00;
    lastRenderT = null;
    renderOnce(1 / 60);
    for (let i = 0; i < 2 && engine.modules.some((m) => m.busy?.then); i++) {
      await Promise.all(engine.modules.map((m) => m.busy));
      renderOnce(1 / 60);
    }
    resets = r00;
  }
  if (engine.speedLoadSettle) await engine.speedLoadSettle();
  controller.resetHistory();
  renderOnce(1 / 60);
  await engine.device.queue.onSubmittedWorkDone();
  __trimReady(engine);
  try {
    __speedStatus(engine);
  } catch {}
  await __geofxControl(engine, controller); /*geofx-control*/
  engine.stats.loadMs = performance.now() - t0;
  if (opts.autoplay && !opts.capture) controller.play();
  __mxHost(engine, controller); /*geofx-masonry*/
  return controller;
}

const SEEK_S = 0.25;

function camFwd(c) {
  const v = [c.target[0] - c.position[0], c.target[1] - c.position[1], c.target[2] - c.position[2]];
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return { f: [v[0] / l, v[1] / l, v[2] / l], l };
}

function isCameraCut(a, b) {
  const A = camFwd(a),
    B = camFwd(b);
  const move = Math.hypot(b.position[0] - a.position[0], b.position[1] - a.position[1], b.position[2] - a.position[2]);
  if (move > Math.max(8, 0.1 * Math.min(A.l, B.l))) return true;
  const cosA = A.f[0] * B.f[0] + A.f[1] * B.f[1] + A.f[2] * B.f[2];
  if (cosA < Math.cos(0.35)) return true;
  const fr = b.fovY / a.fovY;
  return fr > 1.25 || fr < 0.8;
}

function sameCamera(a, b) {
  if (a === b) return true;
  for (let i = 0; i < 3; i++) if (a.position[i] !== b.position[i] || a.target[i] !== b.target[i]) return false;
  return a.fovY === b.fovY;
}

import { attachStatus as __speedStatus } from './modules/speed-status/status.js';
import { trimEarly as __trimEarly, trimReady as __trimReady } from './modules/speed-trim/hub.js';
import { mxHost as __mxHost } from './geofx/masonry/index.js'; /*geofx-masonry*/
import { attachControl as __geofxControl } from './geofx/control/index.js'; /*geofx-control*/
