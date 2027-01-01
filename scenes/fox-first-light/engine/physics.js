import { solveAhead } from './authored.js';

import { DURATION } from '../world/staging.js';
import { WIND, WIND_AT } from '../world/wind.js';
import { GROUND_PHYSICS, EXTRA_COLLIDERS, EXTRA_STEMS } from '../world/ground.js';
import * as slot from '../modules/physics/slot.js';
import { extend } from './physics2.js';

export const CONSUMERS = ['motion', 'body', 'snow', 'coat', 'plants', 'effects'];
const MASS = 5.5,
  G = 9.81,
  PAD = 0.0025,
  LEGS = ['FL', 'FR', 'HL', 'HR'];

export async function createPhysics(ctx) {
  const W = ctx.world,
    r = ctx.renderer;
  r.settings.wind = WIND.shown.slice();
  let mode = ctx.options.physics ?? slot.DEFAULT ?? 'fallback';
  if (mode === 'off' || mode === false) mode = 'fallback';
  const H = (x, z) => W.terrain.height(x, z);
  const offset = (x, z, t) => W.snow?.offset?.(x, z, t) || 0;
  const toMS = (w, out) => {
    const l = Math.hypot(w[0], w[1]) || 1;
    out[0] = (w[0] / l) * WIND.speed * w[2];
    out[1] = 0;
    out[2] = (w[1] / l) * WIND.speed * w[2];
    return out;
  };
  let evs = null,
    probeP = null;
  const legacyEvents = () => {
    const f = W.fox || W.motion;
    if (!f) return [];
    if (evs?.src === f) return evs.list;
    const list = [];
    for (const e of f.contactEvents || []) {
      const pos = [e.x, e.y ?? H(e.x, e.z), e.z],
        collider = e.leg || e.kind;
      if (e.kind === 'impact')
        list.push({
          type: 'impact',
          t: e.t0,
          collider,
          pos,
          vel: f.impact?.velocity || [0, -2.4, 0],
          radius: e.radius,
          mass: MASS,
          energy: 0.5 * MASS * (f.impact?.velocity || [0, 2.4, 0]).reduce((s, v) => s + v * v, 0),
        });
      else {
        list.push({ type: 'touchdown', t: e.t0, collider, pos, vel: [0, 0, 0], force: null, depth: e.depth });
        list.push({ type: 'liftoff', t: e.t1, collider, pos, vel: [0, 0, 0], force: 0 });
      }
    }
    for (const b of f.breathEvents || []) {
      const s = f.evaluate(b.t);
      list.push({
        type: 'exhale',
        t: b.t,
        pos: s.mouth || s.nose,
        vel: s.headFwd,
        volume: 45e-6 * (b.strength ?? 0.5) * 2,
        duration: b.duration,
      });
    }
    list.sort((a, b) => a.t - b.t);
    evs = { src: f, list };
    return list;
  };
  const base = {
    gravity: G,
    ground: {
      height: H,
      offset,
      surface: (x, z, t) => H(x, z) + offset(x, z, t),
      normal: (x, z) => W.terrain.normal?.(x, z) || [0, 1, 0],
      material: (x, z) => GROUND_PHYSICS.materialAt?.(x, z) || GROUND_PHYSICS.material || 'snow.fresh',
      sample: (x, z, t) => {
        const s = W.snow?.sample?.(x, z, t) || { offset: 0, compaction: 0, loose: 0 };
        return { ...s, height: H(x, z) + s.offset, material: ph.ground.material(x, z) };
      },
    },
    air: {
      get mean() {
        return toMS(ph.wind(0), [0, 0, 0]);
      },
      velocity: (x, y, z, t, out = [0, 0, 0]) => toMS(ph.wind(t), out),
      ambient: (x, y, z, t, out = [0, 0, 0]) => toMS(ph.wind(t), out),
      wgsl: () => null,
    },
    wind: (t) => (WIND_AT ? WIND_AT(t || 0) : r.settings.wind),
    body: {
      mass: MASS,
      sample: (t) => {
        const s = (W.fox || W.motion).evaluate(t);
        return { com: s.com, vel: s.velocity, momentum: s.velocity.map((v) => v * MASS), offset: [0, 0, 0] };
      },
    },
    contacts: (t) => {
      const C = (W.fox || W.motion).evaluate(t).contacts || [];
      return C.map((c) => ({
        collider: c.leg || c.kind,
        part: c.kind,
        pos: [c.x, c.y, c.z],
        normal: [0, 1, 0],
        area: c.kind === 'paw' ? PAD : Math.PI * (c.radius || 0.05) ** 2,
        depth: c.depth || 0,
        load: c.strength ?? 0.5,
        force: c.force ?? null,
      }));
    },
    events: (t0 = -Infinity, t1 = Infinity, type) =>
      legacyEvents().filter((e) => e.t >= t0 && e.t < t1 && (!type || e.type === type)),
    colliders: (t) => W.fox?.colliders?.(t) || rigColliders(W.motion, t),
    coat: (name, t) => {
      const c = ph.colliders(t).find((q) => q.name === name);
      if (!c) return null;
      const d = Math.max(
        ph.ground.surface(c.a[0], c.a[2], t) - (c.a[1] - c.ra - c.coat),
        ph.ground.surface(c.b[0], c.b[2], t) - (c.b[1] - c.rb - c.coat),
      );
      const k = Math.min(0.8, Math.max(0, d / (c.coat || 0.01)) * 0.5);
      return { compression: k, sectors: [k, k, k, k], sway: [0, 0, 0], snow: 0 };
    },
    plants: { stems: [], nodes: () => null },
    loose: { debris: () => null, airborne: () => null },
    clip: null,
    channel: () => null,
    probe() {
      return (probeP ||= audit(W, ph));
    },
  };
  let early = null;
  let stock = null;
  const used = new Set(),
    views = {};
  const view = (name) =>
    (views[name] ||= (() => {
      used.add(name);
      const hook = (k, v, ...a) => {
        if (k === 'simParams') stock = v;
        if (name === 'snow' && k === 'simParams' && ph.snowLink && !v.link) v = { ...v, link: ph.snowLink };
        const h = ph.provider?.hooks?.[name]?.[k] ?? ph.provider?.hooks?.['*']?.[k];
        if (!h) return v;
        const o = h(v, ...a);
        return o === undefined ? v : o;
      };
      return {
        name,
        get live() {
          return !!(ph.provider?.hooks?.[name] || ph.provider?.hooks?.['*']);
        },
        footing: (T) => hook('footing', T),
        motion: (M) => hook('motion', M),
        fox: (F) => hook('fox', F),
        ground: (T) => hook('ground', T),
        snow: (S) => hook('snow', S),
        adjust: (key, v, ...a) => hook(key, v, ...a),
      };
    })());
  const ph = {
    ...base,
    version: 1,
    mode: 'fallback',
    error: null,
    provider: null,
    clip: null,
    for: view,
    consumers: used,
    inputs: {
      seed: ctx.seed || 1,
      duration: DURATION,
      height: H,
      ground: GROUND_PHYSICS,
      wind: WIND,
      stems: EXTRA_STEMS.slice(),
      colliders: EXTRA_COLLIDERS.slice(),
      undergrowth: null,
      statics(bounds, pad = 2) {
        const [x0, z0, x1, z1] = bounds || W.motion.bounds(),
          inside = (x, z) => x > x0 - pad && x < x1 + pad && z > z0 - pad && z < z1 + pad,
          out = this.colliders.slice();
        (W.forest?.trees || [])
          .filter((q) => inside(q.x, q.z))
          .forEach((q, i) =>
            out.push({
              name: 'trunk' + i,
              kind: 'static',
              static: true,
              a: [q.x, H(q.x, q.z), q.z],
              b: [q.x, H(q.x, q.z) + Math.min(q.h, 3), q.z],
              ra: q.r,
              rb: q.r,
            }),
          );
        (W.forest?.logs?.() || [])
          .filter((q) => inside(q.x, q.z))
          .forEach((q, i) => {
            const dx = (Math.cos(q.ang) * q.L) / 2,
              dz = (Math.sin(q.ang) * q.L) / 2;
            out.push({
              name: 'log' + i,
              kind: 'static',
              static: true,
              a: [q.x - dx, H(q.x - dx, q.z - dz) + q.r * 0.5, q.z - dz],
              b: [q.x + dx, H(q.x + dx, q.z + dz) + q.r * 0.5, q.z + dz],
              ra: q.r,
              rb: q.r,
            });
          });
        return out;
      },
    },
    core: () => import('../physics/index.js'),
    install(p, name = 'custom') {
      ph.provider = p;
      ph.mode = name;
      ph.extend(p.api);
      ph.extend(p.v2);
    },
    drop(err) {
      for (const k in base) ph[k] = base[k];
      ph.provider = null;
      ph.mode = 'fallback';
      ph.error = String(err?.message || err);
      console.warn('[physics] fell back: ' + ph.error);
      r.settings.wind = WIND.shown.slice();
    },
    solveAhead: (simulate, args, again) =>
      ph.authored
        ? ph.authored.ahead?.(simulate, args, stock, again)
        : again && early
          ? early.again(args, null, again)
          : (early = solveAhead(simulate, args, ctx.options, null, again)),
    solveSnow: (simulate, args, layer) =>
      ph.authored
        ? ph.authored.solveSnow(simulate, args, stock, layer)
        : ((c) => (layer ? layer(c, args) || c : c))(
            ((e) => ((early = null), e?.own(simulate, args)))(early) || simulate(args),
          ),
    async stage(name, ...a) {
      if (!ph.provider?.[name]) return null;
      try {
        const o = await ph.provider[name](...a);
        return name === 'motion' ? o : o || null;
      } catch (e) {
        if (ctx.options.physicsStrict) throw e;
        console.warn(e);
        ph.drop(e);
        return null;
      }
    },
    sync(t) {
      if (ph.provider?.windAt || WIND_AT) r.settings.wind = (ph.provider?.windAt || WIND_AT)(t);
    },
  };
  extend(ph, base, W, ctx);
  if (mode && mode !== 'fallback') {
    const load = mode === 'core' ? () => import('../modules/physics/reference.js') : slot.PROVIDER;
    try {
      if (!load) throw new Error(`no physics provider '${mode}'`);
      ph.install(await (await load()).create(ctx, ph), mode);
    } catch (e) {
      if (ctx.options.physicsStrict) throw e;
      console.warn(e);
      ph.drop(e);
    }
  }
  return ph;
}

const CAPS = [
  ['hips', 'body', 'pelvis', 0.03, 'spine2', 0.035, 0.055, 0.052, 0.03, ['pelvis', 'spine1']],
  [
    'chest',
    'body',
    'spine2',
    0.035,
    'neck1',
    0.05,
    0.055,
    0.062,
    0.03,
    ['spine2', 'spine3', 'chest', 'scapulaR', 'scapulaL'],
  ],
  ['neck', 'body', 'neck1', 0.03, 'head', 0.02, 0.05, 0.042, 0.03, ['neck1', 'neck2', 'neck3']],
  ['head', 'head', 'head', 0, null, 0, 0.045, 0.018, 0.012, ['head', 'jaw']],
];
export function rigColliders(M, t) {
  if (!M) return [];
  const S = M.skel,
    X = M.matrices(t),
    at = (n, d) => {
      const h = S.bones[S.index[n]].head;
      return M.carry(n, [h[0], h[1] - d, h[2]], t, X);
    };
  const out = CAPS.map(([name, kind, a, da, b, db, ra, rb, coat, bones]) => ({
    name,
    kind,
    bones,
    a: at(a, da),
    b: b ? at(b, db) : M.carry('head', S.marks.nose, t, X),
    ra,
    rb,
    coat,
  }));
  for (const l of LEGS) {
    const g = S.legs[l],
      c = g.chain.map((i) => S.names[i]).slice(g.fore ? 1 : 0);
    out.push({
      name: 'up' + l,
      kind: 'limb',
      bones: [c[0]],
      a: at(c[0], 0),
      b: at(c[1], 0),
      ra: g.fore ? 0.026 : 0.038,
      rb: 0.02,
      coat: g.fore ? 0.01 : 0.018,
    });
    out.push({
      name: 'lo' + l,
      kind: 'limb',
      bones: c.slice(1),
      a: at(c[1], 0),
      b: at(c[3], 0),
      ra: 0.018,
      rb: 0.014,
      coat: 0.006,
    });
    out.push({
      name: l,
      kind: 'foot',
      bones: [c[3]],
      a: at(c[3], 0),
      b: M.carry(c[3], S.bones[S.index[c[3]]].tail, t, X),
      ra: 0.018,
      rb: 0.016,
      coat: 0.004,
    });
  }
  for (let k = 0; k < 8; k += 2)
    out.push({
      name: 'tail' + k,
      kind: 'tail',
      bones: ['tail' + k, 'tail' + (k + 1)],
      a: at('tail' + k, 0),
      b: M.carry('tail' + (k + 1), S.tail[k + 2], t, X),
      ra: 0.025,
      rb: 0.02,
      coat: 0.04,
    });
  return out;
}

async function audit(W, ph) {
  const { auditKinematic } = await import('../physics/audit.js'),
    M = W.motion,
    S = M.skel;
  return auditKinematic({
    name: 'fox',
    mass: ph.body.mass,
    duration: DURATION,
    hz: 60,
    com: (t) => M.evaluate(t).com,
    ground: ph.ground.height,
    surface: (x, z, t) => ph.ground.surface(x, z, t + 1 / 15),
    maxSink: 0.08,
    feet: LEGS.map((l) => {
      const g = S.legs[l],
        ev = M.contactEvents.filter((e) => e.kind === 'paw' && e.leg === l);
      return {
        name: l,
        area: PAD,
        pos: (t) => M.carry(S.names[g.chain.at(-1)], g.sole, t),
        planted: (t) => ev.some((e) => t >= e.t0 && t < e.t1),
      };
    }),
  });
}
