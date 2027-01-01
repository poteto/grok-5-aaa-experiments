import { EDIT, readTake, solve, bodyOf } from './solve.js';
import { VARIANT } from './variant.js';
import * as LAY from '../core/layout.js';
import { TIMELINE, DURATION } from '../../world/staging.js';

const merge = (a, b = {}) => {
  const o = { ...a, ...b };
  for (const k in b) if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) o[k] = { ...a[k], ...b[k] };
  return o;
};
const OPT = merge(merge(EDIT, VARIANT), LAY.meta?.cameraEdit || {});
const fin = Number.isFinite;

let take = null,
  BONES = null;
try {
  const { loadTake } = await import('../../modules/creature/keyed/body.js');
  const { playTake, xp } = await import('../../modules/creature/keyed/track.js');
  const C = await import('../../modules/creature/keyed/canon.js');
  BONES = C.BONES;
  const T = globalThis.__keyedTake || (await loadTake()),
    P = playTake(T);
  let mats = (t) => P.matrices(t);
  try {
    const { CFG } = await import('../../modules/creature/keyed/cfg.js');
    if (CFG.boneScale !== false) {
      const { boneScale } = await import('../../modules/creature/keyed/bonescale.js');
      const BS = boneScale(T, P, BONES, CFG.boneScale || {});
      if (BS)
        mats = (t) => {
          const m = P.matrices(t);
          BS.apply(t, m);
          return m;
        };
    }
  } catch {}
  const B = T.meta?.beats,
    own = { ...(Array.isArray(B) ? {} : B?.moments || {}), ...(T.meta?.moments || {}) };
  const moments = { ...TIMELINE.moments() };
  for (const k in own) if (fin(own[k])) moments[k] = own[k];
  if (fin(T.meta?.impact?.t)) moments.impact = T.meta.impact.t;
  if (fin(own.liftOff)) moments.launch = own.liftOff;
  if (fin(own.shakeStart)) moments.shake = [own.shakeStart, own.shakeStop ?? own.shakeEnd ?? own.shakeStart + 0.9];
  const canon = T.nb === BONES.length;
  take = {
    moments,
    beats: (Array.isArray(B) ? B : B?.beats) || TIMELINE.list,
    valid: Math.min(5, Math.max(0, T.t0 + (T.meta?.shift || 0))),
    hole: T.meta?.impact?.position,
    at: (t) => {
      const h = P.chan(t, 'heading'),
        c = [P.chan(t, 'com.x'), P.chan(t, 'com.y'), P.chan(t, 'com.z')];
      return {
        com: c,
        head: canon
          ? xp(P.matrices(t), C.BI.head, C.MARKS.head)
          : [c[0] + 0.33 * Math.cos(h), c[1] + 0.08, c[2] + 0.33 * Math.sin(h)],
        fwd: [Math.cos(h), 0, Math.sin(h)],
        shake: P.chan(t, 'shake'),
      };
    },
    body: canon ? bodyOf(BONES, mats) : null,
  };
} catch (e) {
  console.warn('[camera] take not read early', e);
}

const OWN =
  /^(id|role|beat|beats|t0|t1|tRef|position.*|target.*|end.*|to|keys|ease|camera|fovY.*|focalMm|fStop|focusDist.*|follow.*|lag|dolly|anchor|contain|leap.*|pin|up|clampGround|keepEye|note)$/;
const extra = (q) => {
  const o = {};
  for (const k in q || {}) if (!OWN.test(k)) o[k] = q[k];
  return o;
};
const toShots = (plan) =>
  plan.shots.map((s) => {
    const c = s.B.at((s.t0 + s.t1) / 2);
    return {
      ...extra(s.q),
      id: s.id,
      role: s.role,
      beats: s.beats,
      t0: s.t0,
      t1: s.t1,
      position: c.position,
      target: c.target,
      fovY: c.fovY,
      fStop: s.fStop,
      follow: 0,
      leapRoom: false,
      leapTop: 0,
      pin: false,
      camera: (t) => s.B.at(t),
    };
  });

let plan0 = null;
try {
  if (take) plan0 = solve(readTake({ ...take, ground: LAY.height, duration: DURATION }), LAY.raw, OPT);
} catch (e) {
  console.warn('[camera] early solve failed', e);
}

export const clock = 'scene';
export const cut = plan0 ? { ...plan0.cut } : undefined;
export const shots = plan0 ? toShots(plan0) : undefined;

function liveBody(fox, hero, t) {
  const names = hero?.bones;
  if (
    !BONES ||
    !hero?.boneMatrices ||
    !names ||
    names.length !== BONES.length ||
    names.some((n, i) => (n.name || n) !== BONES[i].name)
  )
    return null;
  const body = bodyOf(BONES, (t) => hero.boneMatrices(t));
  const p = body(t),
    c = fox.evaluate(t).com;
  for (let k = 0; k < p.length; k += 4)
    if (!(Math.hypot(p[k] - c[0], p[k + 1] - c[1], p[k + 2] - c[2]) < 1.2)) return null;
  return body;
}

const DELAY = /lead|delay|earliest|hold|wait|cue|after|offset|minT|tMin|from|pre$/i;
const ownDelay = (e) => [...Object.keys(e || {}), ...Object.keys(e?.staged || {})].some((k) => DELAY.test(k));
function earlyTouch(ST, CFG, e) {
  if (
    typeof ST.stageArch !== 'function' ||
    ownDelay(e) ||
    [...Object.keys(ST), ...Object.keys(CFG)].some((k) => DELAY.test(k))
  )
    return false;
  const src = String(ST.stageArch);
  return /cfg\.t\s*\?\?\s*s\.t0\s*\+\s*0?\.25\s*,/.test(src) && !/lead|earliest|shedAt|\.edit\b/i.test(src);
}

function cutAt(t, E) {
  const c0 = Math.round(t * 60) / 60 - 1e-6,
    len = E.t1 - E.t0;
  if (!(len > 0)) return c0;
  for (let j = 0; j < 200; j++) {
    const c = c0 - j * 7.3e-10,
      d = c - E.t0;
    if (E.t0 + (((d % len) + len) % len) >= c && d + E.t0 >= c) return c;
  }
  return c0;
}
function leadCuts(F, W, st, SHOTS) {
  const S = st?.shots;
  if (!Array.isArray(S) || S.length < 2 || !Array.isArray(SHOTS)) return;
  for (let i = 1; i < S.length; i++) {
    const c = cutAt(S[i].t0, F.cut);
    S[i].t0 = c;
    S[i - 1].t1 = c;
    if (fin(st.establish) && Math.abs(st.establish - c) < 1e-3) st.establish = c;
  }
  F._refresh?.();
  S.forEach((s, i) => {
    const q = SHOTS[i];
    if (q && q.id === s.id) {
      q.t0 = s.t0;
      q.t1 = s.t1;
    }
    const v = W.coverage?.shots?.[i];
    if (v && v.id === s.id) {
      v.a = s.t0;
      if (i < S.length - 1) v.b = s.t1;
    }
  });
}

let reframe = null,
  settleCuts = null;
export function ready() {
  try {
    settleCuts?.();
  } catch (e) {
    console.warn('[camera] cut alignment failed', e);
  }
  try {
    reframe?.();
  } catch (e) {
    console.warn('[camera] event reframe failed', e);
  }
}

export async function create(ctx) {
  const F = ctx.film,
    W = ctx.world,
    fox = W.physics?.authored?.camera?.fox || W.fox || W.motion;
  if (!fox?.evaluate) return null;
  const t0 = performance.now();
  const o = merge(OPT, ctx.options?.cameraEdit || {});
  const hero = fox.hero || W.fox?.hero,
    st = hero?.state ? (t) => hero.state(t) : (t) => fox.evaluate(t);
  const moments = { ...(take?.moments || {}), ...(TIMELINE.moments?.() || {}), ...(F.moments || {}) };
  const own = fox.beats?.moments;
  if (own) for (const k in own) if (fin(own[k])) moments[k] = own[k];
  let body = null;
  try {
    body = liveBody(fox, hero, moments.gather ?? 9);
  } catch {}
  const live = !!body;
  body ||= take?.body || null;
  const K = readTake({
    at: (t) => {
      const e = fox.evaluate(t),
        h = e.head ? e : st(t);
      return { com: e.com || h.com, head: e.head || h.head, fwd: e.fwd || h.fwd, shake: e.shake ?? h.shake };
    },
    body,
    ground: (x, z) => (W.terrain?.pwHeld || F.height)(x, z),
    moments,
    beats: TIMELINE.list.slice(),
    leap: F.leap,
    valid: take?.valid || 0,
    duration: DURATION,
    hole: fox.impact?.position || take?.hole,
  });
  const list = Array.isArray(ctx.options?.events) ? ctx.options.events : null;
  const plan = solve(K, LAY.raw, o, [], list);
  const fixed = ctx.options?.filmCut || (plan0 && !ctx.options?.cameraEdit);
  if (!fixed) {
    F.cut.t0 = plan.cut.t0;
    F.cut.t1 = plan.cut.t1;
  }
  const params = { width: 1, ev: 0 };
  let prior = null,
    cst = null;
  try {
    cst = (await import('../core/camera.js')).cameraState || null;
    prior = cst?.hook || null;
  } catch {}
  F.setShots(toShots(plan), { clock: 'scene' });
  F.setCameraHook((c, t, s, env) => {
    if (prior) c = { ...c, ...(prior(c, t, s, env) || {}) };
    if (params.width === 1 && !params.ev) return c;
    return {
      ...c,
      fovY: (360 / Math.PI) * Math.atan(Math.tan((c.fovY * Math.PI) / 360) * params.width),
      ev: (c.ev || 0) + params.ev,
    };
  });
  let SHOTS = null;
  try {
    SHOTS = (await import('../../world/layout.js')).SHOTS;
  } catch {}
  settleCuts = () => leadCuts(F, W, cst, SHOTS);
  try {
    settleCuts();
  } catch (e) {
    console.warn('[camera] cut alignment failed', e);
  }
  const span = (s, i) => {
    const q = cst?.shots?.[i];
    return q && q.id === s.id ? { t0: q.t0, t1: q.t1 } : { t0: s.t0, t1: s.t1 };
  };
  const report = {
    cut: { t0: F.cut.t0, t1: F.cut.t1 },
    moments: plan.M,
    liveBody: live,
    ms: performance.now() - t0,
    massif: plan.massif?.top,
    shots: plan.shots.map((s, i) => ({ id: s.id, ...span(s, i), ...s.B.info, cam: s.B.at(s.t0) })),
  };
  F.edit = report;
  globalThis.__cameraEdit = report;
  const stalk = plan.shots.find((s) => s.role === 'stalk');
  if (stalk && fin(K.M.pass) && K.M.pass - stalk.t0 >= 0.45) {
    report.shedAt = Math.min(stalk.t0 + 0.55, K.M.pass);
    if (o.shedCue !== false && F.has?.('events') && ctx.options)
      try {
        const given = ctx.options.events || LAY.raw.events;
        const CFG = await import('../events/config.js');
        const evs = given || ((F.heroesOf?.('event-shed', 'event-brush') || []).length ? null : CFG.EVENTS);
        const i = Array.isArray(evs)
          ? evs.findIndex((e) => e && e.kind === 'arch' && !e.off && e.t == null && !e.pos && e.cause !== 'gust')
          : -1;
        const ST = i >= 0 && K.speed(report.shedAt) > 0.9 ? await import('../events/stage.js') : null;
        if (ST && earlyTouch(ST, CFG, evs[i])) {
          const own = ST.stageArch(F, evs[i]),
            here = (e) => e?.cause === 'touch' && e.staged?.shot === stalk.id;
          if (here(own) && !ownDelay(own) && own.t - stalk.t0 < 0.45 && own.t >= stalk.t0) {
            const next = evs.map((e, k) => (k === i ? { ...e, t: report.shedAt } : e));
            const got = ST.stageArch(F, next[i]);
            if (here(got) && got.staged.clear >= 0.45) {
              ctx.options.events = next;
              report.shedCued = true;
            }
          }
        }
      } catch (e) {
        console.warn('[camera] shed cue skipped', e);
      }
  }
  reframe = () => {
    const all = W.filmEvents?.list || F.events || [];
    const evs = (Array.isArray(all) ? all : []).filter(
      (e) => e && e.focus && fin(e.focus[0]) && fin(e.focus[1]) && fin(e.focus[2]) && fin(e.at),
    );
    const i = plan.shots.findIndex((s) => s.role === 'stalk');
    if (!evs.length || i < 0) return;
    const s = plan.shots[i];
    if (!evs.some((e) => e.at >= s.t0 - 0.2 && e.at < s.t1)) return;
    const next = solve(K, LAY.raw, o, evs, list).shots[i];
    if (!next.B.info.shed) return;
    s.B = next.B;
    report.shots[i] = { id: next.id, ...span(next, i), ...next.B.info, cam: next.B.at(next.t0) };
    console.log(
      '[camera] reframed for event ' +
        JSON.stringify(next.B.info, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v)),
    );
  };
  console.log('[camera] ' + JSON.stringify(report, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v)));
  return { params, update() {} };
}
