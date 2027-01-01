import * as staging from '../world/staging.js';
import { shakeSpan } from './timeline.js';
import { CUT } from '../world/shots.js';
import { gpuTap } from './gpu.js';

const LEGS = ['FL', 'FR', 'HL', 'HR'],
  G = 9.81,
  none = () => null;
const mark = (f) => {
  Object.defineProperty(f, 'adapted', { value: true });
  return f;
};

const layer = (b, v) =>
  Object.defineProperties(
    Object.create(b),
    Object.fromEntries(
      Object.entries(v).map(([k, value]) => [k, { value, writable: true, enumerable: true, configurable: true }]),
    ),
  );

const dualBody = (b, call, sample = b.sample) => {
  const f = (t) => call(t);
  for (const k in b) f[k] = b[k];
  return mark(Object.assign(f, { mass: b.mass, sample }));
};
const dualEvents = (q) => {
  const f = (a, b, type) => q(a, b, type);
  Object.defineProperty(f, 'length', { get: () => q().length });
  f[Symbol.iterator] = () => q()[Symbol.iterator]();
  for (const k of ['filter', 'map', 'forEach', 'find', 'some', 'slice']) f[k] = (...a) => q()[k](...a);
  return mark(f);
};
const dualWind = (one, four) => mark((a, b, c, d, o) => (b === undefined ? one(a) : four(a, b, c, d, o)));

const finish = (e) =>
  e.collider === undefined && e.leg !== undefined
    ? { ...e, collider: e.leg, force: e.force ?? e.load ?? null }
    : e.leg === undefined && LEGS.includes(e.collider)
      ? { leg: e.collider, load: e.force ?? null, ...e }
      : e;

export function extend(ph, base, W, ctx) {
  const TL = staging.TIMELINE,
    b1 = base.body,
    e1 = base.events,
    w1 = base.wind,
    none = () => null;
  const fox = () => W.fox || W.motion;
  const call1 = (sample) => (t) => {
    const d = fox().evaluate(t).fwd,
      s = sample(t);
    return { heading: Math.atan2(d[2], d[0]), pitch: s.dPitch ?? 0, roll: s.dRoll ?? 0, effort: 0, lurch: 0, ...s };
  };
  Object.assign(base, {
    solveTake: (...a) => (ph.adaptTake || none)(...a),
    adaptTake: none,
    suggestGait: none,
    bakeCoatContact: none,
    coatContact: none,
    snowLink: null,
    onSnowCache: null,
    live: null,
    top: base.ground.height,
    surface: (x, z, t) => ph.ground.surface(x, z, t),
    groundAt: (x, z) =>
      ph.ground.inspect?.(x, z) || {
        material: ph.ground.material(x, z),
        firmness: ph.inputs.firmness(x, z),
        crust: 0,
        density: null,
        sinkFor: none,
      },
    eventsBetween: (a, b, type) => ph.events(a, b, type),
    feet: (t) => {
      const M = W.motion;
      if (!M) return [];
      const C = ph.contacts(t),
        X = M.matrices(t);
      return LEGS.map((leg) => {
        const g = M.skel.legs[leg],
          sole = M.carry(M.skel.names[g.chain.at(-1)], g.sole, t, X),
          c = C.find((q) => q.collider === leg);
        return {
          leg,
          sole,
          force: c?.forceVec || (c?.force != null ? [0, c.force, 0] : null),
          planted: !!c,
          sink: Math.max(0, base.top(sole[0], sole[2]) - sole[1]),
          slip: c?.slip || 0,
        };
      });
    },
    tail: (t, out) => {
      const P = W.motion?.targets(t).tail;
      if (!P) return null;
      if (!out) return P.slice();
      P.forEach((p, i) => out.set(p, 3 * i));
      return out;
    },
  });
  base.body = dualBody(b1, call1(b1.sample));
  base.events = dualEvents((a, b, type) => e1(a, b, type).map(finish));
  base.wind = dualWind(w1, (x, y, z, t, o) => ph.air.velocity(x, y, z, t, o));
  Object.assign(ph, base);
  let own = {},
    seen = null,
    stances = null,
    moments = null;
  const acc = (o, k, get, set) => Object.defineProperty(o, k, { get, set, enumerable: true, configurable: true });
  acc(
    ph,
    'eventList',
    () => ph.events(),
    (v) => put({ events: v }),
  );
  acc(
    ph,
    'enabled',
    () => !!ph.provider && own.enabled !== false,
    (v) => {
      own.enabled = v;
    },
  );
  const now = () => {
    if (seen !== W.motion) {
      seen = W.motion;
      stances = moments = null;
    }
    return seen;
  };
  acc(
    ph,
    'stances',
    () => {
      now();
      return (
        own.stances ||
        (stances ||= (fox()?.contactEvents || [])
          .filter((e) => e.kind === 'paw')
          .map((e) => ({
            leg: e.leg,
            x: e.x,
            y: e.y,
            z: e.z,
            t0: e.t0,
            t1: e.t1,
            depth: e.depth || 0,
            load: e.force ?? null,
          })))
      );
    },
    (v) => {
      own.stances = v;
    },
  );
  const I = ph.inputs,
    pin = (k, get) => acc(I, k, get, (value) => Object.defineProperty(I, k, { value, writable: true }));
  Object.assign(I, {
    top: base.ground.height,
    materialAt: base.ground.material,
    firmness: (x, z) => I.ground.firmness?.(x, z) ?? null,
    edit: { ...CUT },
    outcome: staging.OUTCOME,
  });
  pin('sink', () => W.terrain?.sink || 0);
  pin('moments', () => {
    const M = now();
    return (moments ||= TL.moments(M ? { impact: M.impact?.t, shake: shakeSpan(M.evaluate, TL.duration) } : {}));
  });
  pin(
    'keep',
    () =>
      ph.windows?.keep ||
      now()?.keep ||
      TL.keep ||
      staging.PHYSICS_KEEP ||
      (I.moments.impact != null ? [{ t0: I.moments.gather, t1: I.moments.firstStepAway, fade: 0.4 }] : []),
  );
  pin('spans', () => (Array.isArray(now()?.cues) ? now().cues : []));
  const group = (k) => (ph[k] === base[k] ? (ph[k] = layer(base[k], {})) : ph[k]);
  const special = {
    body(v) {
      if (typeof v === 'function') {
        const s = v.sample || b1.sample,
          mass = v.mass || own.mass || b1.mass,
          both = (t) => ({ ...s(t), ...v(t) });
        return dualBody({ mass }, both, both);
      }
      const b = layer(b1, v);
      return dualBody(b, call1(b.sample), b.sample);
    },
    events(v) {
      const q = Array.isArray(v)
        ? (a = -Infinity, b = Infinity, type) => v.filter((e) => e.t >= a && e.t < b && (!type || e.type === type))
        : (a = -Infinity, b = Infinity, type) => v(a, b, type);
      return dualEvents((a, b, type) => q(a, b, type).map(finish));
    },
    wind(v) {
      if (v.length < 3) return dualWind(v, (x, y, z, t, o) => ph.air.velocity(x, y, z, t, o));
      if (!Object.hasOwn(ph.air, 'velocity') || ph.air === base.air)
        group('air').velocity = (x, y, z, t, o = [0, 0, 0]) => {
          const r = v(x, y, z, t, o) || o;
          if (r !== o) for (let i = 0; i < 3; i++) o[i] = r[i];
          return o;
        };
      return dualWind((t) => (ph.provider?.windAt ? ph.provider.windAt(t) : w1(t)), v);
    },
  };
  for (const k in special) {
    let val = base[k];
    acc(
      ph,
      k,
      () => val,
      (v) => {
        val = v && !v.adapted && ph.provider ? special[k](v) : v;
      },
    );
  }
  function put(A) {
    if (!A) return;
    Object.assign(own, A);
    const rank = (k) => (k in special ? 2 : k === 'ground' || k === 'air' ? 0 : 1);
    for (const k of Object.keys(A).sort((a, b) => rank(a) - rank(b))) {
      const v = A[k];
      if (v === undefined) continue;
      if (k === 'ground' && v && (v.world || v.matAt)) {
        ph.solverGround = v;
        continue;
      }
      if (k === 'probe' && v && typeof v === 'object') {
        ph.provider.probe ||= v;
        continue;
      }
      ph[k] = k in special || !base[k] || typeof base[k] !== 'object' ? v : layer(base[k], v);
    }
    if (A.surface && !A.ground?.surface) group('ground').surface = A.surface;
    if (A.top && !A.ground?.height) group('ground').height = A.top;
    if (A.groundAt && !A.ground?.material)
      group('ground').material = (x, z) => A.groundAt(x, z)?.material ?? base.ground.material(x, z);
    if (A.eventsBetween && !own.events) ph.events = (a = -Infinity, b = Infinity, type) => A.eventsBetween(a, b, type);
    if (A.feet && !own.contacts)
      ph.contacts = (t) =>
        A.feet(t)
          .filter((f) => f.planted)
          .map((f) => {
            const F = f.force?.length ? f.force[1] : (f.force ?? null);
            return {
              collider: f.leg,
              part: 'paw',
              pos: f.sole,
              normal: [0, 1, 0],
              area: 0.0025,
              depth: f.sink || 0,
              load: F == null ? 0.5 : Math.min(1, F / (0.6 * ph.body.mass * G)),
              force: F,
              forceVec: f.force?.length ? f.force : undefined,
              slip: f.slip,
            };
          });
    if (A.live) {
      W.probeFeatures ||= {};
      for (const k in A.live) W.probeFeatures['physics.' + k] = (on) => A.live[k](on);
    }
  }
  ph.extend = put;
  const drop = ph.drop;
  ph.drop = (err) => {
    for (const k in own) if (!(k in base) && !['stances', 'enabled', 'events'].includes(k)) delete ph[k];
    delete ph.solverGround;
    delete ph.authored;
    own = {};
    ph.version = 1;
    for (const k in W.probeFeatures || {}) if (k.startsWith('physics.')) delete W.probeFeatures[k];
    drop.call(ph, err);
  };
  const safe = (what, f, alt) => {
    try {
      return f();
    } catch (e) {
      if (ctx.options.physicsStrict) throw e;
      console.warn(`[physics] ${what} skipped:`, e);
      return alt;
    }
  };
  const stage = ph.stage;
  ph.stage = (name, ...a) => {
    const done = name === 'afterSnow' && W.snow?.cache && (ph.onSnowCache || ph.provider?.onSnowCache);
    if (done) safe('onSnowCache', () => done(W.snow.cache));
    return stage.call(ph, name, ...a);
  };
  ph.seams = {
    async groom(load) {
      const H = ph.provider?.hooks?.coat;
      if (!H || !(H.lagBuffer || H.poseShader || H.drawShader)) return load();
      const V = ph.for('coat'),
        K = { furPose: 'poseShader', furDraw: 'drawShader' },
        called = new Set(),
        adjust = V.adjust;
      V.adjust = (k, ...a) => {
        called.add(k);
        return adjust(k, ...a);
      };
      const feed = (k, v) => (k && H[k] && !called.has(k) ? safe(k, () => adjust(k, v), v) : v);
      gpuTap.buffer = (buf, label) => (label === 'furLag' ? feed('lagBuffer', buf) : buf);
      gpuTap.shader = (code, label) => feed(K[label], code);
      try {
        return await load();
      } finally {
        V.adjust = adjust;
        gpuTap.buffer = gpuTap.shader = null;
      }
    },
  };
}
