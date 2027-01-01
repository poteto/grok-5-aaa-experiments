import { SCENE } from './sceneDesc.js';
import { OPTICS } from './optics.js';
import { WORLD, gustAt } from './core/world.js';
import { makeRng } from './lib/rng.js';
import { TAU, smoothstep, clamp } from './lib/math.js';

export function buildLightning(seed = 1) {
  const rng = makeRng(seed * 7919 + 13);
  const events = [
    ...OPTICS.lightning.slice(0, 8).map((e) => {
      const pos = e.pos;
      return {
        power: 1,
        kind: 'sheet',
        ...e,
        pos,
        ...(e.kind === 'bolt' ? { ground: e.ground || [pos[0] + 60, 0, pos[2] + 40] } : {}),
      };
    }),
  ];
  for (const e of events) {
    const n = 2;
    const fixed = e.strokes;
    e.strokes = [];
    let t = 0;
    for (let i = 0; i < n; i++) {
      e.strokes.push([t, i === 0 ? 1 : 0.35 + 0.6 * rng.next()]);
      t += e.kind === 'bolt' ? 0.09 + rng.next() * 0.05 : 0.14 + rng.next() * 0.1;
    }
    const sd = Math.floor(rng.next() * 1e9);
    e.seed = e.seed ?? sd;
    if (fixed) {
      e.strokes = fixed.slice(0, 3);
      t = e.strokes.length ? e.strokes[e.strokes.length - 1][0] + 0.15 : 0;
    }
    e.length = t + 0.4;
  }
  return events;
}

export function strokeEnvelope(e, lt) {
  if (lt < 0 || lt > e.length) return 0;
  let s = 0;
  for (const [o, a] of e.strokes) {
    const x = lt - o;
    if (x < 0) continue;
    const decay = e.kind === 'bolt' ? 0.075 : 0.14;
    s += a * Math.exp(-x / decay) * (x < 0.004 ? x / 0.004 : 1);
  }
  s += 0.08 * Math.exp(-lt / 0.25) * (e.kind === 'bolt' ? 1 : 0.6);
  return s;
}

export class Timeline {
  constructor(seed = 1) {
    this.duration = SCENE.duration;
    this.lightning = buildLightning(seed);
  }
  evaluate(t, shot = null, filmT = t) {
    const D = this.duration;
    const B = WORLD.light.beam,
      st = shot?.staging?.beam;
    const ang = st
      ? (st.deg * Math.PI) / 180 + ((filmT - shot.t0 - (st.at || 0)) / B.period) * TAU
      : ((B.phase?.deg || 0) * Math.PI) / 180 + ((t - (B.phase?.t || 0)) / B.period) * TAU;
    let flash = 0,
      flashPos = [0, 800, -800],
      active = null,
      localT = 0;
    for (const e of this.lightning) {
      let lt = t - e.t0;
      if (lt < 0 && WORLD.looping) lt += D;
      const s = strokeEnvelope(e, lt) * e.power;
      if (s > flash) {
        flash = s;
        flashPos = e.pos;
        active = e;
        localT = lt;
      }
    }
    return {
      t,
      phase: t / D,
      beamAngle: ang,
      flash,
      flashPos,
      flashEvent: active,
      flashLocalT: localT,
      gust: gustAt(t),
    };
  }
}
