import { LIVE, readTake, normalize, leadRoute } from './take.js';
import { follow } from './plume.js';
import { capSnow } from './cap.js';
import * as wood from './wood.js';
import { REG } from '../reg.js';

const opt = async (p) => {
  try {
    return await import(p);
  } catch {
    return null;
  }
};
const info = {};
let O = {},
  camAt = null,
  W0 = null;

async function plume(B, world, I, O1, dir, shake) {
  try {
    if (O.plume === false) return null;
    const { loadBin } = await import('../../modules/creature/keyed/finish.js');
    const body = world.fox?.hero?.body;
    let mats = body?.boneMatrices && body.boneMatrices(I.t).length === 16 * 42 ? (t) => body.boneMatrices(t) : null;
    if (!mats && globalThis.__keyedTake) {
      const { playTake } = await import('../../modules/creature/keyed/track.js');
      const P = playTake(globalThis.__keyedTake);
      mats = (t) => (P.scaled || P.matrices)(t);
    }
    if (!mats) return null;
    const S = await loadBin(new URL('./plume-src.bin', import.meta.url));
    const ev = world.motion?.evaluate || world.fox.evaluate;
    const R = follow(
      B,
      S,
      {
        t: I.t,
        O: O1,
        dir,
        mats,
        ground: (x, z) => world.terrain.height(x, z),
        shake: shake - I.t,
        cam: camAt,
        body: ev,
      },
      O.plume || {},
    );
    info.plume = R ? R.info : 'other bake';
    console.log('[follow] plume', JSON.stringify(info.plume));
    return R?.B || null;
  } catch (e) {
    console.warn('[follow] plume', e?.stack || e);
    return null;
  }
}

export const ext = {
  name: 'follow',
  order: -100,
  async early(ctx) {
    O = ctx.options.follow || {};
    W0 = ctx.world;
    W0.follow = info;
    if (O === false || ctx.options.follow === false || ctx.options.motion === 'legacy') return;
    const L = await import('../../world/layout.js');
    const cam = await opt('../../world/camera_cover.js');
    camAt = (t) => {
      try {
        const C = cam?.coverage?.();
        const s = C?.shots?.find((q) => t >= q.a && t < q.b) || C?.shots?.[C.shots.length - 1];
        return s ? s.cam(Math.min(s.b, Math.max(s.a, t))).position : null;
      } catch {
        return null;
      }
    };
    globalThis.__follow = {
      plume,
      cap: (api) => {
        if (O.cap === false) return;
        try {
          info.cap = capSnow(api, camAt, O.cap || {});
        } catch (e) {
          console.warn('[follow] cap', e?.stack || e);
        }
      },
    };
    if (REG.core && !REG.core.followed) {
      const f = REG.core.exSnow;
      REG.core.followed = true;
      REG.core.exSnow = (c, x) => f(c, LIVE.on && wood.WOOD.moved && x ? { ...x, route: leadRoute() || x.route } : x);
    }
    const body = await opt('../../modules/creature/keyed/body.js');
    if (!body?.loadTake) return;
    const FH = await opt('../../modules/force/hooks.js');
    if (FH?.PARTS && !FH.PARTS.some((p) => p.name === 'follow'))
      FH.PARTS.push({
        name: 'follow',
        take: (T) => {
          normalize(T, L.DURATION);
          return T;
        },
      });
    try {
      const T = await body.loadTake();
      if (!readTake(T, L.TIMELINE, L.DURATION)) return;
      Object.assign(info, LIVE.info);
      if (LIVE.info.resynced && LIVE.edit) await reEdit(L);
    } catch (e) {
      console.warn('[follow] take', e?.stack || e);
      return;
    }
    if (O.wood === false) return;
    try {
      const X = await opt('../../modules/wood/gx/ext.js'),
        W = await opt('../../modules/wood/gx/wild-core.js');
      if (X && W && X.EXT.some((e) => e.name === 'wild')) {
        const P = X.EXT.some((e) => e.name === 'storm') ? await opt('../../modules/wood/gx/storm-plan.js') : null;
        const scout = await opt('../../world/cam_scout.js'),
          edit = await opt('../../world/cam_edit.js');
        wood.setup(LIVE, { W, P, X, scout, edit }, O.wood || {});
        info.wood = wood.WOOD.info;
      }
    } catch (e) {
      console.warn('[follow] wood', e?.stack || e);
    }
  },
};

async function reEdit(L) {
  const E = LIVE.edit,
    B = L.BEATS;
  L.EDIT.t0 = E.t0;
  L.EDIT.t1 = E.t1;
  const plan = await opt('../../world/camera_plan.js'),
    edit = await opt('../../world/cam_edit.js');
  if (!plan?.cutTimes) return;
  const f = edit?.ACTIVE ? edit.editCuts : plan.cutTimes;
  const k = f(
    { stop: B.stalkEnd - 0.35, exit: Math.min(L.DURATION - 1, B.restEnd + 0.27) },
    { beats: LIVE.meta.beats, prey: true },
  ).cuts;
  if (k.length !== L.SHOTS.length + 1) return;
  L.SHOTS.forEach((sh, i) => {
    sh.t0 = i ? k[i] : 0;
    sh.t1 = i < L.SHOTS.length - 1 ? k[i + 1] : L.DURATION;
  });
  L.CUT.t0 = k[0];
  L.CUT.t1 = k[k.length - 1];
  info.cuts = k;
}
