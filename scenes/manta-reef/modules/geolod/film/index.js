import { filmReady } from './shade.js';

export const LOOK = {
  clump: 1.0,
  sep: 1.0,
  crown: 1.2,
  limb: 1.0,
  rim: 1.3,
  gain: -0.25,
  carry: 0.8,
  thick: 1.0,
  ruffle: 1.0,
  size: 0.3,
  gain2: 0.2,
  mid: 0.85,
  mid2: 0.6,
  near0: 0.0015,
  near1: 0.004,
  far0: 28,
  far1: 42,
};

export const LOOK_TEX = { clump: 1.2, sep: 0.7, crown: 0.8, gain: -0.2, gain2: 0.25 };

export const LOOK_GI = { sep: 0.4, crown: 0.45 };
export const SOFT_GI = { sep: 0.6, crown: 0.7, stem: 0.15 };

export const SOFT = {
  clump: 1.5,
  sep: 1.0,
  crown: 1.1,
  move: 1.0,
  fan: 0.6,
  fanGain: -0.6,
  gain: -0.72,
  fill: 1.0,
  stem: 0.3,
  hue: 0.5,
  far: 0.6,
  roll: 0.4,
};

export const SHOTS = [1, 1, 0, 1];

export const REACH = [null, [14, 20], null, null];
const CUTS = [9, 17.5, 27];

const COST = [
  [0, 0],
  [0.5, 0.2],
  [1, 0.2],
];
const PER_SHOT = [
  [
    [0, 0],
    [0.5, 0.2],
    [1, 0.2],
  ],
  [
    [0, 0],
    [0.5, 0.25],
    [1, 0.25],
  ],
  [
    [0, 0],
    [1, 0],
  ],
  [
    [0, 0],
    [0.5, 0.18],
    [1, 0.18],
  ],
];
const KEYS = Object.keys(LOOK),
  SKEYS = Object.keys(SOFT);

const states = new WeakMap();
export function filmState(ctx, engine) {
  if (ctx?.options?.geolod === false) return null;
  let S = states.get(engine);
  if (S) return S;
  const G = (globalThis.geolod ||= { parts: {} });
  G.parts ||= {};
  let q = 1;
  const U = new Float32Array(16);
  const shotOf = (t) => {
    const tl = engine.timeline;
    if (tl?.shotAt) return tl.shotAt(t).index;
    let i = 0;
    while (i < 3 && t >= CUTS[i]) i++;
    return i;
  };
  const isFree = () => {
    if (!engine.cameraIsOverride) return false;
    const c = engine.timeline?.camera?.(engine.time)?.position,
      p = engine.camera?.position;
    return !(c && p && Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]) < 0.05);
  };
  const part = {
    name: 'film',
    kind: 'geometry',
    weight: 1,
    min: 0,
    max: 1,
    cost: COST,
    perShot: PER_SHOT,
    apply(v) {
      v = +v;
      q = v > 0 ? Math.min(1, v) : 0;
    },
    tris: () => 0,
    look: { ...LOOK },
    soft: { ...SOFT },
    shots: SHOTS.slice(),
    reach: REACH.slice(),
    free: 1,
    info: {
      get hard() {
        return filmReady();
      },
      soft: false,
    },
    get strength() {
      return S.now();
    },
  };
  S = {
    part,
    now: () => (q > 0 ? q * (isFree() ? part.free : (part.shots[shotOf(engine.time)] ?? 0)) : 0),
    reach: () => (isFree() ? null : part.reach[shotOf(engine.time)]),
    surge(s) {
      U[0] = s;
      for (let i = 0; i < SKEYS.length; i++) U[i + 1] = part.soft[SKEYS[i]];
      return U;
    },
    drop() {
      if (G.parts.film === part) delete G.parts.film;
      states.delete(engine);
    },
  };
  G.parts.film = part;
  states.set(engine, S);
  return S;
}

const NONE = { dispose() {} };

const ROW = 36;
export function filmAttach(ctx, engine, d) {
  const S = filmState(ctx, engine);
  if (!S || !engine.updaters || !engine.frameUB || !engine.lookData || engine.lookData.length < 56) return NONE;
  const look = S.part.look,
    K = new Float32Array(20),
    last = new Float32Array(20);
  if (globalThis.finetex || engine.vshade?.ft) Object.assign(look, LOOK_TEX);
  if (engine.gi || /fn\s+giUnpack3\s*\(/.test(engine.sharedWGSL?.() || '')) {
    Object.assign(look, LOOK_GI);
    Object.assign(S.part.soft, SOFT_GI);
    S.part.info.traced = true;
  }
  const update = () => {
    if (engine.slotLook.length > ROW) return;
    K[0] = S.now();
    for (let i = 0; i < KEYS.length; i++) K[i + 1] = look[KEYS[i]];
    const r = S.reach();
    if (r) {
      K[16] = r[0];
      K[17] = r[1];
    }
    let same = true;
    for (let i = 0; i < 20; i++)
      if (K[i] !== last[i]) {
        same = false;
        break;
      }
    if (same) return;
    last.set(K);
    engine.lookData.set(K, ROW);
    d.queue.writeBuffer(engine.frameUB, (200 + ROW) * 4, K);
  };
  engine.updaters.push(update);
  return {
    dispose() {
      const i = engine.updaters.indexOf(update);
      if (i >= 0) engine.updaters.splice(i, 1);
      S.drop();
    },
  };
}
