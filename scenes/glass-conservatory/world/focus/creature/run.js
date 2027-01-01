import { HERO } from './kit/core.js';

import { P, POSE_N, DENTS, V, makePose, solveBones } from './kit/core.js';
import { makeCreatures, creaturesAhead } from './kit/creature/creature.js';
import { plantView, texAhead } from './plantview.js';
import { perchView, perchAhead } from '../../j8/perch.js';
import { canWork } from '../../../fast/cpu/job.js';
import { CFG } from '../../stage/perch.js';
import { loadActs } from '../../physics/load.js';
import { cameraAt } from '../../camera.js';

function sample(arr, n, frames, fps, t, out) {
  const x = Math.min(frames - 1, Math.max(0, t * fps)),
    i = Math.max(0, Math.min(frames - 2, Math.floor(x))),
    u = x - i,
    a = i * n,
    b = Math.min(frames - 1, i + 1) * n;
  for (let k = 0; k < n; k++) out[k] = arr[a + k] + (arr[b + k] - arr[a + k]) * u;
  return out;
}
const PTS = [P.pos, P.probe, ...[0, 1, 2, 3, 4, 5].map((k) => P.feet + k * 3)];
function toWorld(S, p) {
  const { c, s, o } = S;
  for (const k of PTS) {
    const x = p[k],
      z = p[k + 2];
    p[k] = c * x + s * z + o[0];
    p[k + 1] += o[1];
    p[k + 2] = -s * x + c * z + o[2];
  }
  for (const k of [P.fwd, P.up]) {
    const x = p[k],
      z = p[k + 2];
    p[k] = c * x + s * z;
    p[k + 2] = -s * x + c * z;
  }
  return p;
}

const actorsOf = (perf) =>
  perf.actors.map((a, i) => ({ species: a.species, seed: (0.37 + i * 0.618) % 1, hero: true }));
export function visitAhead(engine) {
  const T = engine.options?.tune || {};
  if (T.acts === 0 || T.crt === 0 || !canWork()) return;
  try {
    const act = (engine.acts || []).find((a) => a.data?.crt);
    if (!act) return;
    const { plant, perf } = act.data.crt;
    perchAhead(act, engine);
    texAhead(plant.atlas);
    creaturesAhead(engine, actorsOf(perf)).catch(() => {});
  } catch {}
}

export function bodyAhead(engine) {
  const T = engine.options?.tune || {};
  if (T.acts === 0 || T.crt === 0 || !canWork() || !engine.physicsJobs) return;
  try {
    const j = engine.physicsJobs.find((j) => j.s.act === 'crt-visit'),
      S = j?.s.opts?.stage;
    if (!S) return;
    creaturesAhead(engine, actorsOf({ actors: [{ species: { ...HERO, ...S.act }.species }] })).catch(() => {});
  } catch {}
}

export async function buildVisit(engine) {
  const T = engine.options.tune || {};
  if (T.acts === 0 || T.crt === 0) return null;
  const act = (await loadActs(engine, [])).find((a) => a.data?.crt);
  if (!act) return null;
  const { S, plant, perf } = act.data.crt,
    r = engine.renderer,
    nb = plant.bones.length;
  S.M = [S.c, 0, S.s, S.o[0], 0, 1, 0, S.o[1], -S.s, 0, S.c, S.o[2]];
  const view = await perchView(plantView, engine, act, { ...(plant.look || {}), ...(CFG.look || {}) });
  const list = perf.actors.map((a, i) => ({ species: a.species, seed: (0.37 + i * 0.618) % 1, hero: true }));
  const bloom =
    T.crtbloom === 0 || CFG.bloom === 0
      ? false
      : plant.perches.map(({ pos: [x, y, z], normal: [a, b, c], radius }) => ({
          radius,
          pos: [S.c * x + S.s * z + S.o[0], y + S.o[1], -S.s * x + S.c * z + S.o[2]],
          normal: [S.c * a + S.s * c, b, -S.s * a + S.c * c],
        }));
  const C = await makeCreatures(engine, list, {
    bounds: { center: S.o, radius: 6 },
    bloom,
    ...(CFG.wblur != null ? { blur: CFG.wblur } : {}),
  });
  const A = makePose(),
    B = makePose(),
    rot = new Float32Array(nb * 3),
    M = [new Float32Array(nb * 12), new Float32Array(nb * 12)],
    D = [new Float32Array(DENTS * 8), new Float32Array(DENTS * 8)];
  const poseAt = (i, t, out) => {
    const lt = t - act.start;
    sample(perf.actors[i].track, POSE_N, perf.frames, perf.fps, lt, out);
    if (!(out[P.scale] > 0)) out[P.scale] = 1;
    out[P.seed] = list[i].seed;
    if (lt < -0.001 || lt > perf.duration + 0.001 || T.crtfly === 0) out[P.visible] = 0;
    return toWorld(S, out);
  };
  const win = { center: [S.o[0], S.o[1] - 0.05, S.o[2]], radius: CFG.shadowR || 0.6, crt: 1 };
  const near = (cam) =>
    !!cam?.position &&
    V.len(V.sub(cam.position, S.o)) < 4 &&
    V.dot(V.norm(V.sub(S.o, cam.position)), V.norm(V.sub(cam.target, cam.position))) > 0.75;
  let held = null;
  const show = (cam, t, tp) => {
    const lt = Math.min(perf.duration, Math.max(0, t - act.start)),
      lp = Math.min(perf.duration, Math.max(0, tp - act.start));
    r.crtTight = !r.crtNoShadow && near(cam) ? 1 : 0;
    if (!(held === lt && lt === lp)) {
      [lt, lp].forEach((q, k) => {
        solveBones(plant.bones, sample(perf.rot, nb * 3, perf.frames, perf.fps, q, rot), M[k]);
        if (perf.dents) sample(perf.dents, DENTS * 8, perf.frames, perf.fps, q, D[k]);
      });
      view.update(M[0], D[0], M[1], D[1]);
      held = lt === lp ? lt : null;
    }
    for (let i = 0; i < list.length; i++) {
      poseAt(i, t, A);
      poseAt(i, tp, B);
      B[P.visible] = A[P.visible];
      C.update(i, A, B);
    }
    C.flush(cam);
  };
  const blur = CFG.blur ?? 1;
  const hook = (cam, t) => {
    const tm = r.temporal;
    show(cam, t, !tm || tm.reset ? t : Math.max(0, t - Math.min(tm.dt || 0, 1 / 30) * blur));
  };
  r.frameHooks.push(hook);
  show(null, 0, 0);
  const follow = r.followDynamicShadows;
  if (follow && T.crtsh !== 0)
    r.followDynamicShadows = function (place, first) {
      return follow.call(this, (cam, t) => (near(cam) ? win : place(cam, t)), first);
    };
  else r.crtNoShadow = 1;
  const warm = () => {
    if (engine.options.capture || T.crtwarm === 0) return;
    const render = r.render;
    r.render = function (cam, t) {
      r.render = render;
      render.call(this, cam, t);
      const tm = r.temporal,
        keep = { ...tm },
        t0 = act.start + Math.max(0.1, (perf.events?.land ?? 1) - 0.4);
      try {
        for (let i = 0; i < 2; i++) {
          const w = t0 + i / 60,
            c = cameraAt(w);
          for (const u of engine.updaters) u(w, engine);
          Object.assign(tm, {
            reset: i === 0,
            frames: i,
            dt: i ? 1 / 60 : 0,
            still: false,
            prevViewProj: i ? r.viewProj.slice() : null,
            prevCam: i ? c : null,
            prevTime: i ? w - 1 / 60 : w,
          });
          render.call(this, c, w);
        }
      } catch (e) {
        console.warn('creature warm-up: ' + e);
      }
      Object.assign(tm, keep, { reset: true, frames: 0, dt: 0 });
      r.uvp = null;
      for (const u of engine.updaters) u(t, engine);
      const out = render.call(this, cam, t);
      Object.assign(tm, keep);
      return out;
    };
  };
  engine.crt = {
    warm,
    act,
    S,
    plant,
    perf,
    view,
    creatures: C,
    position: (t) => [...poseAt(0, t, makePose()).slice(0, 3)],
  };
  return {
    objects: [],
    dispose() {
      const k = r.frameHooks.indexOf(hook);
      if (k >= 0) r.frameHooks.splice(k, 1);
      C.dispose?.();
      view.dispose();
    },
  };
}
