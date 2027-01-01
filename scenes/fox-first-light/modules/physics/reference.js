import {
  createScene,
  Kinematic,
  bake,
  makeAirSampler,
  externalGround,
  sampleDebris,
  sampleAirborne,
} from '../../physics/index.js';

export async function create(ctx, ph) {
  const W = ctx.world,
    I = ph.inputs,
    api = {},
    hooks = {};
  const fallback = { coat: ph.coat, events: ph.events, colliders: ph.colliders };
  return {
    api,
    hooks,
    afterSnow() {
      const M = W.motion,
        t0 = -0.5,
        span = I.duration + 0.5,
        bounds = M.bounds(1);
      const hz = 60,
        n = Math.ceil(span * hz) + 1,
        frames = Array.from({ length: n }, (_, i) => fallback.colliders(t0 + i / hz));
      const C0 = frames[0],
        cache = W.snow?.cache;
      const w = createScene({
        seed: I.seed,
        hz: 120,
        t0,
        switches: ctx.options.physicsSwitches || {},
        ground: {
          height: I.height,
          ...I.ground,
          bounds,
          cell: 0.02,
          ...(cache && W.snow.offset
            ? {
                external: externalGround({
                  height: I.height,
                  offset: W.snow.offset,
                  region: [cache.x0, cache.z0, cache.x0 + cache.nx * cache.cell, cache.z0 + cache.nz * cache.cell],
                }),
              }
            : {}),
        },
        air: { wind: ph.air.mean, gusts: I.wind.gusts, bounds },
        soft: true,
        plants: I.stems.length ? {} : false,
        ...(ctx.options.physicsLoose ? { debris: true, airborne: true } : {}),
      });
      const K = w.add(new Kinematic(w, { name: 'fox' }));
      C0.forEach((c, k) =>
        K.add({
          name: c.name,
          kind: c.kind,
          ra: c.ra,
          rb: c.rb,
          coat: c.coat,
          mass: c.kind === 'body' ? 3 : 0.3,
          path(t, o) {
            const f = Math.min(Math.max((t - t0) * hz, 0), n - 1.001),
              i = Math.floor(f),
              u = f - i,
              A = frames[i][k],
              B = frames[i + 1][k];
            for (let q = 0; q < 3; q++) {
              o[q] = A.a[q] + (B.a[q] - A.a[q]) * u;
              o[q + 3] = A.b[q] + (B.b[q] - A.b[q]) * u;
            }
          },
        }),
      );
      for (const s of I.statics(bounds)) w.addCollider(s);
      for (const s of I.stems) w.plants.addStem(s);
      const soft = K.items.filter((it) => it.c.kind !== 'foot');
      for (const it of soft) w.soft.addCoat(it.c);
      const clip = bake(w, span, { hz: 60, ground: false });
      const air = makeAirSampler(clip.extra.air, I.height),
        idx = Object.fromEntries(soft.map((it, i) => [it.c.name, i]));
      const cc = new Float32Array(soft.length * 12),
        sc = new Float32Array(soft.length * 2),
        sec = clip.channels['soft.sectors'];
      const own = clip.events;
      Object.assign(ph, {
        clip,
        channel: (name, t, out) => clip.sample(name, t, out),
        air: { mean: ph.air.mean, velocity: air.velocity, ambient: air.ambient, wgsl: air.wgsl },
        coat: (name, t) => {
          const i = idx[name];
          if (i === undefined) return fallback.coat(name, t);
          clip.sample('soft.coat', t, cc);
          clip.sample('soft.snow', t, sc);
          const m = sec.meta.items[i],
            q = clip.sample('soft.sectors', t);
          return {
            compression: cc[i * 12 + 3],
            sectors: [...q.subarray(m.offset, m.offset + m.sectors)],
            sway: [...cc.subarray(i * 12 + 8, i * 12 + 11)],
            snow: sc[i * 2],
          };
        },
        events: (a = -Infinity, b = Infinity, type) =>
          [
            ...fallback.events(a, b, type),
            ...own.filter(
              (e) =>
                e.t >= a &&
                e.t < b &&
                (!type || e.type === type) &&
                e.type !== 'impact' &&
                e.type !== 'touchdown' &&
                e.type !== 'liftoff',
            ),
          ].sort((p, q) => p.t - q.t),
        plants: { stems: clip.extra.plants || [], nodes: (t, out) => clip.sample('plants.nodes', t, out) },
        loose: {
          debris: (t, buf) => (clip.extra.debris ? sampleDebris(clip.extra.debris, t, buf) : null),
          airborne: (t, buf) => (clip.extra.airborne ? sampleAirborne(clip.extra.airborne, t, buf) : null),
        },
      });
      if (ctx.options.physicsBreeze)
        hooks.effects = {
          breeze: (_, t) => {
            const c = M.evaluate(t).com;
            return air.velocity(c[0], c[1], c[2], t);
          },
        };
      console.log('physics bake', clip.meta.bakeMs | 0, 'ms');
    },
  };
}
