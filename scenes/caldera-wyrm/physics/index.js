import { G, RHO_AIR, madd } from './solver/common.js';
import * as solver from './physics.js';
import { setup, run, poseOf, BED_N } from './sim/scene.js';
import { tempAt } from './sim/debris.js';
import { windField } from './solver/wind.js';
import { createGpu } from './render.js';

export const objects = [
  [192, 'loose stones'],
  [193, 'thrown grit'],
  [194, 'volcanic bombs'],
  [195, 'clinker and rockfall'],
  [196, 'cinder bed'],
].map(([id, name]) => ({ id, name, kind: 'animated' }));
export const params = { 'physics.show': true };

const ZERO = () => ({ dh: 0, compaction: 0, disturbance: 0, scour: 0 });

export async function init(E) {
  const S = setup({ W: E.W, film: E.film, duration: E.duration }),
    gpu = createGpu(E);
  const input = { colliders: [], forces: [], events: [], bodies: [], cfg: { ...(E.ctx?.options?.physics || {}) } };
  let R = null,
    wind = windField({ dir: E.W.wind });
  const surf = (x, z) => {
    const s = (R ? R.surface : S.surf.at)(x, z);
    return { kind: s.kind, friction: s.friction, restitution: s.restitution, loose: s.loose, density: s.density };
  };
  const onShape = (c, p) => {
    const s = surf(p[0], p[2]);
    if (!c) return s;
    const k = S.surf.classes[c.surface] || S.surf.classes.rock;
    return {
      kind: c.surface,
      friction: c.friction ?? k.friction,
      restitution: c.restitution ?? k.restitution,
      loose: 0,
      density: k.density,
      collider: c.name,
    };
  };
  const tmp = new Float32Array(10),
    groupsByName = new Map();
  let callback = null,
    lastCb = NaN,
    cbOut = null,
    cbMap = null;
  const api = {
    active: true,
    version: 1,
    solver,
    wgsl: gpu.wgsl,
    wgslDeps: {},
    constants: { gravity: G, airDensity: RHO_AIR },
    classes: S.surf.classes,
    events: [],
    washes: [],
    groups: [],
    creature: {},
    deformArea: { center: S.bed.center, size: S.bed.size, n: BED_N, coverMode: 'none' },
    addCollider(c) {
      input.colliders.push(c);
      return c;
    },
    addForce(f) {
      input.forces.push(f);
      return f;
    },
    addEvents(l) {
      for (const e of Array.isArray(l) ? l : []) if (Number.isFinite(e?.t) && e.position) input.events.push(e);
    },
    addBodies(d) {
      input.bodies.push(d);
      return d;
    },
    configure(o) {
      Object.assign(input.cfg, o);
    },
    surface: surf,
    raycast(o, dir, max = 1000) {
      const h = S.query.raycast(o, dir, max);
      return h && { t: h.t, position: h.position, normal: h.normal, ...onShape(h.collider, h.position) };
    },
    contact(p, r = 0) {
      const n = S.query.groundNormal(p[0], p[2]),
        d = r - (p[1] - S.query.base(p[0], p[2])) * n[1],
        c = [0, 0, 0, 0, 0];
      let best = d > 0 ? { depth: d, position: madd(p, n, d - r), normal: n, ...surf(p[0], p[2]) } : null;
      if (
        S.query.shapes.length &&
        S.query.sphere(p[0], p[1], p[2], Math.max(r, 1e-3), c) &&
        (!best || c[3] > best.depth)
      ) {
        const m = [c[0], c[1], c[2]];
        best = { depth: c[3], position: madd(p, m, c[3] - r), normal: m, ...onShape(S.query.shapes[c[4]], p) };
      }
      return best;
    },
    wind: (p, t = 0) => wind.total(p[0], p[1], p[2], t, [0, 0, 0]),
    drift: (p, t0, t1, steps) => wind.drift(p, t0, t1, steps ?? 8),
    deform: (x, z, t) => (R?.deform ? R.deform.at(x, z, t) : ZERO()),
    ground: (x, z, t) =>
      (R?.bed?.inside(x, z) ? R.g(x, z) : S.query.base(x, z)) + (R?.deform ? R.deform.at(x, z, t).dh : 0),
    bodies(name, t) {
      const g = groupsByName.get(name);
      if (!g) return new Float32Array(0);
      const out = new Float32Array(g.items.length * 12);
      g.items.forEach((it, k) => {
        const on = poseOf(R, it, t, tmp),
          o = k * 12;
        out.set(
          [
            tmp[0],
            tmp[1],
            tmp[2],
            on ? it.b.radius : 0,
            tmp[3],
            tmp[4],
            tmp[5],
            tmp[6],
            tmp[7],
            tmp[8],
            tmp[9],
            on ? tempAt(it, t) : 0,
          ],
          o,
        );
      });
      return out;
    },
    async simulate() {
      for (const src of [E.W, E.perf, E.world, E.materials, E.fx, E.light, E.creature, E.film])
        for (const q of Array.isArray(src?.physicsInputs) ? src.physicsInputs : [])
          if (/^(add|configure)/.test(q?.method) && typeof api[q.method] === 'function' && q.arg) api[q.method](q.arg);
      if (E.W.looseStones?.length && typeof E.world?.hideLooseStones !== 'function') input.cfg.stones = false;
      R = await run(S, E, input, { seed: E.seed, strict: !!E.ctx?.options?.physicsStrict });
      for (const w of R.warnings) E.ctx?.warn?.('physics ' + w);
      if (R.deform && R.mode === 'callback') {
        try {
          const src = S.bed.src,
            n = src.n;
          cbOut = new Float32Array(n * n);
          cbMap = new Int32Array(n * n);
          for (let j = 0; j < n; j++)
            for (let i = 0; i < n; i++)
              cbMap[j * n + i] =
                4 * (Math.floor(((j + 0.5) / n) * BED_N) * BED_N + Math.floor(((i + 0.5) / n) * BED_N));
          E.world.setDeformation(cbOut);
          callback = true;
        } catch (e) {
          E.ctx?.warn?.('physics setDeformation: ' + e.message);
        }
      }
      if (
        input.cfg.stones !== false &&
        E.W.looseStones?.length &&
        R.debris.groups.some((g) => (g.name === 'stones' || g.name === 'cinders') && g.items.length)
      )
        E.world.hideLooseStones();
      wind = R.wind;
      gpu.upload(R);
      for (const g of R.debris.groups) groupsByName.set(g.name, g);
      Object.assign(api, {
        events: R.events,
        washes: wind.washes.map(
          ({ t, duration, position, direction, speed, radius, hit, clearance, hitSpeed, delay }) => ({
            t,
            duration,
            position,
            direction,
            speed,
            radius,
            hit,
            clearance,
            hitSpeed,
            delay,
          }),
        ),
        groups: R.debris.groups.map((g) => ({
          name: g.name,
          kind: g.kind,
          count: g.items.length,
          drawn: g.drawn,
          moving: g.items.filter((it) => it.tr.moving(it.i)).length,
        })),
        creature: {
          ...R.creature,
          wind(t, p) {
            if (typeof t !== 'number') [t, p] = [p, t];
            p ||= [0, 0, 0];
            return wind.free(p[0], p[1], p[2], t || 0, [0, 0, 0]);
          },
        },
        deformArea: { center: S.bed.center, size: S.bed.size, n: BED_N, coverMode: R.deform ? R.mode : 'none' },
      });
      api.result = R;
    },
    async ready() {
      if (!R) await api.simulate();
      await gpu.ready(R, !!E.ctx?.options?.physicsStrict);
    },
    update(f) {
      gpu.st.show = f.params?.['physics.show'] ?? true;
      if (callback && f.t !== lastCb) {
        lastCb = f.t;
        const s = R.deform.seg(f.t);
        if (!s) cbOut.fill(0);
        else {
          const [a, b, u] = s;
          for (let k = 0; k < cbOut.length; k++) {
            const q = cbMap[k];
            cbOut[k] = a[q] + (b[q] - a[q]) * u;
          }
        }
        E.world.setDeformation(cbOut);
      }
      gpu.update(f, f.t);
    },
    stats: () => ({
      visible: gpu.st.visible,
      bodies: api.groups.reduce((s, g) => s + g.count, 0),
      events: api.events.length,
      mode: api.deformArea.coverMode,
      ms: R?.timing,
      warnings: R?.warnings,
    }),
    dispose() {
      gpu.dispose();
    },
  };
  return api;
}
