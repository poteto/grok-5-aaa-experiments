import { cutOf } from '../../scene/b-cut.js';
import { DEFAULTS, RIDE } from './config.js';
import { hostTracks, listen, dropReserve } from './host.js';
import { bake, growers, watchHidden } from './ride.js';
import { coursesOf } from './room.js';

const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== undefined ? +v : d);

function claim(S) {
  const B = S.schoolBridge;
  if (!B || typeof B !== 'object') return;
  try {
    const H = B.hostFish;
    if (!H?.groups) return;
    for (const g of H.groups) {
      g.hidden?.fill?.(0);
      g.off?.fill?.(0);
      g.kk3?.fill?.(0);
    }
    Object.defineProperty(B, 'hostFish', { get: () => null, configurable: true });
  } catch {}
}

export function install(ctx) {
  if (ctx.options?.surge === false || ctx.options?.surge?.schools === false) return;
  const o = ctx.options?.surge?.schools,
    R = { ...RIDE, ...(o && typeof o === 'object' ? o : {}) };
  return listen(ctx, R.fill > 0 && R.room !== 'off');
}

export default async function create(ctx) {
  const mod = { name: 'f10-schools' };
  const S = ctx.shared?.surge,
    opt = ctx.options?.surge?.schools;
  if (!S?.K || !S.velocity || !Array.isArray(S.SHOTS) || !S.SHOTS.length || opt === false) {
    dropReserve();
    return mod;
  }
  const K = S.K,
    R = {
      ...RIDE,
      ...(opt && typeof opt === 'object' ? opt : {}),
      mount: typeof ctx.options?.surge === 'object' && ctx.options.surge ? ctx.options.surge : {},
    };
  if (R.claim) claim(S);
  watchHidden(S);
  for (const k of growers(S)) watchHidden(S[k]);
  for (const k in DEFAULTS) if (K[k] === undefined) K[k] = num(ctx.options?.surge?.k?.[k], DEFAULTS[k]);
  S.stats = S.stats || {};
  const stats = (S.stats.schools = {});
  let ride = null,
    tracks = [],
    lastG = NaN,
    lastT = NaN,
    lastS = NaN,
    lastR = NaN,
    seen = null,
    seenN = -1,
    busy = false;
  const stale = () => {
    const src = S.school ?? S.schools ?? null,
      n = Array.isArray(src) ? src.length : src ? 1 : 0;
    if (src === seen && n === seenN) return false;
    seen = src;
    seenN = n;
    if (!ride || busy) return false;
    if (!src) return ride.live;
    return (
      ride.live ||
      coursesOf(
        S,
        S.SHOTS.map((h) => ({ sh: h, t0: h.t0, len: h.len ?? h.t1 - h.t0 })),
        R,
      ).live
    );
  };
  const poll = () => {
    if (stale()) rebake();
    else if (ride) read();
  };
  const read = () => {
    const on = num(K.on, 1) > 0;
    const g = on
      ? Math.max(0, num(K.flow, 1)) *
        Math.max(0, num(K.schools, 1)) *
        Math.max(0, num(S.amp ?? K.amp ?? ctx.options?.surge?.amp, 1))
      : 0;
    const th = on ? Math.min(R.thinMost, Math.max(0, num(K.thin, 0))) : 0;
    const sd = Math.max(0, num(K.thinStands, 1));
    const rm = on && num(K.room, 1) > 0 ? 1 : 0;
    if (g === lastG && th === lastT && sd === lastS && rm === lastR) return;
    const first = Number.isNaN(lastG);
    lastG = g;
    lastT = th;
    lastS = sd;
    lastR = rm;
    ride.set(g, th, sd, rm);
    stats.gain = g;
    stats.thin = th;
    stats.thinStands = sd;
    stats.room = rm;
    if (!first) for (const T of tracks) T.refresh();
  };
  const rebake = () => {
    for (const T of tracks) T.detach();
    ride = null;
    lastG = NaN;
    build();
  };
  const build = () => {
    const t0 = performance.now();
    if (R.claim) claim(S);
    seen = S.school ?? S.schools ?? null;
    seenN = Array.isArray(seen) ? seen.length : seen ? 1 : 0;
    busy = true;
    try {
      const last = S.SHOTS[S.SHOTS.length - 1];
      tracks = hostTracks(ctx, [S.SHOTS[0].t0, last.t1 ?? last.t0 + last.len]);
      if (!tracks.length) {
        stats.none = 'no host fish';
        return;
      }
      ride = bake(S, cutOf(ctx), tracks, R);
      if (!ride) return;
      read();
      tracks.forEach((T, i) => T.attach(ride.drivers[i], ride.span, poll));
      Object.assign(stats, {
        ms: Math.round(performance.now() - t0),
        hosts: ride.built.map((B) => B.T.name).join(' '),
        courses: ride.room,
        knots: ride.built.reduce((a, B) => a + B.knots.length, 0),
        shots: ride.summary,
      });
      Object.defineProperty(stats, 'measure', {
        value: (step) => ride?.measure(step),
        enumerable: false,
        configurable: true,
      });
      if (R.measure) stats.travel = ride.measure();
      for (const T of tracks) T.release?.();
    } catch (e) {
      console.warn('f10-schools failed', e);
      stats.error = String(e?.stack || e);
      for (const T of tracks)
        try {
          T.detach();
          const X = T.extra;
          if (X)
            T.attach(
              (t, D, stride, from = 0, to = T.count, shift = 0) => {
                for (let i = from; i < to; i++) if (X[i]) D[(i + shift) * stride + 3] = 0;
              },
              [0, 36],
            );
        } catch {}
      ride = null;
    } finally {
      busy = false;
    }
  };
  mod.link = async () => build();
  mod.preUpdate = (st) => {
    poll();
    if (!ride) return;
    for (const T of tracks) T.clock?.(st.time);
  };
  mod.dispose = () => {
    for (const T of tracks) T.detach();
    ride = null;
    tracks = [];
  };
  mod.ride = () => ride;
  return mod;
}
