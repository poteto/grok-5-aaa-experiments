import { createShafts } from './shafts.js';
import { createCaustics } from './caustics.js';
import { COST, ROOM, MORE_GI, LATE } from './cost.js';

const clamp01 = (v) => Math.min(1, Math.max(0, +v || 0));
const sum = (r) => (!r ? 0 : typeof r === 'number' ? r : Object.values(r).reduce((a, v) => a + (+v || 0), 0));
const costAt = (c, q) => {
  if (q <= 0) return 0;
  if (q < c[1][0]) return c[1][1] * 0.85 + c[1][1] * 0.15 * (q / c[1][0]);
  for (let i = 1; i < c.length; i++)
    if (q <= c[i][0]) {
      const [a, x] = c[i - 1],
        [b, y] = c[i];
      return x + ((y - x) * (q - a)) / (b - a);
    }
  return c[c.length - 1][1];
};
const qFor = (c, ms) => {
  let q = 0;
  for (let i = 1; i <= 20; i++) {
    if (costAt(c, i / 20) > ms) break;
    q = i / 20;
  }
  return q;
};

export function roomIn(plan, s) {
  const K = s.keys || [];
  if (!K.length) return 0;
  const res = sum(s.reserveMs ?? plan.reserveMs),
    T = (plan.targetMs ?? 15.5) - res,
    L = (plan.limitMs ?? 16.7) - res;
  const avg = (f) => K.reduce((a, k) => a + f(k), 0) / K.length;
  if (avg((k) => k.q) < 0.8) return 0;
  return Math.max(0, Math.min(T - avg((k) => k.ms), L + 0.8 - Math.max(...K.map((k) => k.p95 ?? k.ms))));
}

export function share(parts, shot, ms, more = null) {
  const out = {};
  for (const p of parts) {
    const c = p.full[shot] || p.full.default,
      late = LATE[p.name];
    const room = !late ? ms : !late.shots.includes(shot) ? 0 : ms + (more ? more(shot) : 0);
    let q = qFor(c, room + 1e-6);
    if (q < 0.5) q = 0;
    out[p.name] = q;
    ms -= costAt(c, q);
  }
  return out;
}

const make = (engine, f) =>
  Promise.resolve()
    .then(() => f(engine))
    .catch((e) => {
      console.warn('extras left out:', e);
      return null;
    });
const build = (engine) => Promise.all([make(engine, createShafts), make(engine, createCaustics)]);
const ahead = new WeakMap();

export function extrasAhead(engine, options = {}) {
  if (options.extras === false || !engine.waterDebug) return;
  ahead.set(engine, { code: engine.sharedWGSL(), light: engine.lightBGL, made: build(engine) });
}

export async function attachExtras(engine, options = {}) {
  const opt = options.extras;
  if (opt === false) return null;
  const O = opt && typeof opt === 'object' ? opt : {};
  const water = engine.modules.find((m) => m.name === 'water');
  if (!water?.composite || !engine.waterDebug) return null;
  try {
    return await start(engine, water, O);
  } catch (e) {
    console.warn('extras left out:', e);
    return null;
  }
}

async function start(engine, water, O) {
  const url = new URLSearchParams(globalThis.location?.search || '');
  const num = (k) => (url.get(k) != null && url.get(k) !== '' && isFinite(+url.get(k)) ? +url.get(k) : null);
  const held = O.q ?? num('extras'),
    fixed = num('q');
  const A = ahead.get(engine);
  ahead.delete(engine);
  let made = A ? await A.made : null;
  if (A && (A.code !== engine.sharedWGSL() || A.light !== engine.lightBGL)) {
    for (const fx of made) fx?.dispose();
    made = null;
  }
  const [sh, ca] = made || (await build(engine));
  const parts = [];
  const add = (name, fx, weight) => {
    if (!fx) return;
    const p = { name, fx, q: 0, driven: false, full: COST[name], cap: {} };
    const apply = (q) => {
      p.driven = true;
      p.q = clamp01(q);
    };
    p.consumer = {
      name,
      kind: 'shading',
      weight,
      min: 0,
      max: 1,
      onCut: false,
      rate: 0.5,
      cost: { ...COST[name] },
      apply,
    };
    parts.push(p);
  };
  add('fineShafts', sh, 0.05);
  add('causticNet', ca, 0.02);
  if (!parts.length) return null;
  const cap = (p, shot, k) => {
    const c = p.full[shot] || p.full.default;
    p.cap[shot] = clamp01(k);
    p.consumer.cost[shot] = [0, 0.1, 0.5, 1].map((q) => [q, +costAt(c, q * p.cap[shot]).toFixed(3)]);
  };
  const fit = (room, more) => {
    for (const shot in room) {
      const S = share(parts, shot, room[shot], more);
      for (const p of parts) cap(p, shot, S[p.name]);
    }
  };
  fit(ROOM, engine.gi ? (shot) => MORE_GI[shot] || 0 : null);
  const G = globalThis.geolod;
  let joined = false;
  const join = () => {
    if (joined) return;
    const B = globalThis.budget;
    if (!B?.b) return;
    joined = true;
    const plan = B.plan;
    if (plan?.shots?.length && !plan.extras) {
      const held = engine.gi ? +(B.reserve?.gi ?? 0) : 0;
      const room = Object.fromEntries(plan.shots.map((s) => [s.name, roomIn(plan, s)]));
      if (O.fit !== false) fit(room, (shot) => (room[shot] > 0 ? held : 0));
      const r2 = (v) => Math.round(v * 100) / 100;
      api.plan = {
        ...plan,
        extras: api.caps,
        shots: plan.shots.map((s) => {
          const more = (g) =>
            g > 0
              ? parts.reduce((a, p) => a + costAt(p.consumer.cost[s.name] || p.full.default, Math.min(1, g)), 0)
              : 0;
          if (more(1) <= 0) return s;
          return {
            keep: true,
            ...s,
            keys: s.keys.map((k) => ({
              ...k,
              ms: r2(k.ms + more(k.q)),
              p95: r2((k.p95 ?? k.ms) + more(k.q)),
              curve: k.curve?.map(([g, m, h]) => [g, r2(m + more(g)), r2((h ?? m) + more(g))]),
            })),
          };
        }),
      };
    } else if (plan?.extras && typeof plan.extras === 'object') {
      for (const p of parts) for (const [shot, k] of Object.entries(plan.extras[p.name] || {})) cap(p, shot, k);
    }
    for (const p of parts) {
      if (B.handles?.[p.name]) B.handles[p.name].set?.({ cost: { ...p.consumer.cost } });
      else if (B.list && B.handles) {
        B.list.push({ rec: p.consumer, src: p.consumer });
        B.handles[p.name] = B.b.add(p.consumer);
      } else B.b.add?.(p.consumer);
    }
    if (api.plan) B.b.setPlan?.(api.plan);
  };
  if (G?.parts) for (const p of parts) G.parts[p.name] = p.consumer;
  const shotOf = (t) => {
    const tl = engine.timeline;
    if (!tl?.shotAt) return 'free';
    if (engine.cameraIsOverride) {
      const c = tl.camera?.(t)?.position,
        p = engine.camera?.position;
      if (!c || !p || Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]) >= 0.05) return 'free';
    }
    return String(tl.shotAt(t).id);
  };
  const level = (p, shot) => {
    if (!api.on) return 0;
    if (p.force != null) return p.force;
    if (held != null) return clamp01(held);
    const k = p.cap[shot] ?? (LATE[p.name] ? 0 : 1);
    return (p.driven ? p.q : fixed != null ? clamp01(fixed) : 1) * k;
  };
  const draw = water.composite,
    drop = water.dispose;
  let dead = false;
  const guard = (f) => {
    try {
      f();
      return true;
    } catch (e) {
      dead = true;
      console.warn('extras stopped:', e);
      return false;
    }
  };
  water.composite = function (enc, io, state) {
    if (dead) return draw.call(this, enc, io, state);
    join();
    const shot = shotOf(state.time);
    for (const p of parts) p.now = level(p, shot);
    const a = parts.find((p) => p.fx === sh),
      c = parts.find((p) => p.fx === ca);
    const lit = c && c.now > 0.01 && !dead && guard(() => ca.trace(enc, io, c.now, state.time));
    const r = draw.call(this, enc, io, state);
    if (lit && !dead) guard(() => ca.apply(enc, io));
    if (a && a.now > 0.01 && !dead) guard(() => sh.run(enc, io, a.now));
    return r;
  };
  water.dispose = function () {
    for (const p of parts) p.fx.dispose();
    if (G?.parts) for (const p of parts) delete G.parts[p.name];
    if (globalThis.extras === api) delete globalThis.extras;
    return drop?.call(this);
  };
  const api = {
    on: true,
    plan: null,
    join,
    consumers: parts.map((p) => p.consumer),
    register(b) {
      return parts.map((p) => b.add(p.consumer));
    },
    apply(q) {
      for (const p of parts) p.consumer.apply(q);
    },
    force(name, q) {
      for (const p of parts) if (!name || p.name === name) p.force = q == null ? null : clamp01(q);
    },
    settings: Object.fromEntries(parts.map((p) => [p.name, p.fx.o])),
    get levels() {
      return Object.fromEntries(parts.map((p) => [p.name, p.now ?? 0]));
    },
    get caps() {
      return Object.fromEntries(parts.map((p) => [p.name, { ...p.cap }]));
    },
  };
  globalThis.extras = api;
  join();
  return api;
}
