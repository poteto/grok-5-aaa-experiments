import { emitRain } from './squall/rain.js';
import { createSim } from './gen/phys.js';
import { simReady } from '../engine/spd/load/cache-sim.js';
import { loadActs } from './physics/load.js';
import { joinSim } from './physics/sim.js';
import { drawActs } from './physics/render.js';
import { eventActs } from './j8/event.js';
import { heroGusts, calmGusts, SITES } from './physics/sites.js';

const V_RIGID = /* wgsl */ `
fn materialVertex(v: VIn, inst: Instance, wp: vec3f, n: vec3f) -> vec3f {
  if (vPrev > 0.5) { return instXform(instances[vInst + u32(M.p[0].x)], v.pos); }
  return wp;
}`;

const V_SOFT = /* wgsl */ `
fn materialVertex(v: VIn, inst: Instance, wp: vec3f, n: vec3f) -> vec3f { return select(wp, instXform(inst, v.wind.xyz), vPrev > 0.5); }`;

const MOVER = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1];
export const live = {
  name: 'live',
  async build({ engine }) {
    const tune = engine.options.tune || {},
      fx = engine.fxOwns || {};
    const acts = tune.acts === 0 ? [] : await loadActs(engine, []);
    const rocks = SITES.filter((s) => s.keepOut && acts.some((a) => a.id === s.id)).map((s) => [
      s.at[0],
      s.at[2],
      s.keepOut,
    ]);
    const hits = acts.flatMap((a) =>
      (a.impacts || [])
        .filter((e) => e.on === 'water' && e.strength > 0.3)
        .map((e) => [e.t, e.p[0], e.p[2], e.strength]),
    );
    await simReady();
    const base = createSim(engine.rng('phys'), {
      falls: !fx.falls,
      rocks,
      rain: (D) => emitRain(D, engine.squallRain),
      fallImpacts: [...(engine.fxFallImpacts || []), ...hits],
    });
    const sim = (engine.sim = joinSim(base, acts, {
      owns: () => engine.fxOwns || {},
      gusts: [...heroGusts(), ...calmGusts(acts)],
      gain: tune.dgain ?? 1.15,
    }));
    const r = engine.renderer,
      dev = engine.device,
      M = engine.mats;
    let shown = 0;
    engine.simState = () => {
      const positions = [],
        m = new Float32Array(16);
      sim.bodies.forEach((b, i) => {
        if (b.soft) {
          const n = b.geometry.position.length,
            p = new Float32Array(n);
          sim.deform(i, shown, p);
          for (let k = 0; k < n; k += 3 * 97) positions.push(p[k], p[k + 1], p[k + 2]);
        } else {
          const a = new Float32Array(b.count * 16);
          sim.pose(i, shown, a);
          for (let k = 0; k < b.count; k++) positions.push(a[k * 16 + 3], a[k * 16 + 7], a[k * 16 + 11]);
        }
      });
      sim.samplePoints(shown, positions);
      for (const v of engine.anim?.positions?.(shown) || []) positions.push(v);
      sim.pose(0, shown, m);
      let h = 2166136261;
      const f = new Float32Array([m[15], ...positions]),
        u = new Uint32Array(f.buffer);
      for (const v of u) h = Math.imul(h ^ v, 16777619) >>> 0;
      return { digest: h.toString(16), positions };
    };
    const bodies = sim.bodies.map((b, i) => {
      const base = M[b.mat] || M.matte;
      const common = {
        name: 'sim-' + b.name,
        geometry: b.geometry,
        noCull: true,
        noLod: true,
        dynamic: true,
        noGI: true,
        castShadow: false,
        dynShadow: true,
        bounds: { center: [0, 2, 0], radius: 40 },
      };
      if (b.soft) {
        const n = b.geometry.position.length,
          pos = new Float32Array(n),
          nrm = new Float32Array(n),
          prev = new Float32Array(n),
          tmp = new Float32Array(n);
        sim.deform(i, 0, pos, nrm);
        const C2 = b.geometry.color.slice();
        let gm = 0;
        for (let k = 0; k < C2.length; k += 4) {
          gm = Math.max(gm, C2[k + 1]);
        }
        if (gm > 0.1) {
          const s = 0.085 / gm;
          for (let k = 0; k < C2.length; k += 4) {
            C2[k] *= s * 1.3;
            C2[k + 1] *= s;
            C2[k + 2] *= s * 1.2;
          }
        }
        const g = {
          ...b.geometry,
          color: C2,
          position: pos.slice(),
          normal: nrm.slice(),
          wind: new Float32Array((n / 3) * 4),
        };
        const inst = new Float32Array(16);
        sim.pose(i, 0, inst);
        inst[14] = Math.min(inst[14], 0.55);
        const o = engine.addObject({
          ...common,
          soft: true,
          instances: inst,
          geometry: g,
          material: {
            ...base,
            doubleSided: true,
            noMerge: true,
            vertexWgsl: V_SOFT,
            params2: [...MOVER.slice(0, 15), 2],
          },
        });
        const V = n / 3,
          buf = new Float32Array(V * 20),
          G = g;
        for (let k = 0; k < V; k++) {
          const q = k * 20;
          buf[q + 6] = G.uv[k * 2];
          buf[q + 7] = G.uv[k * 2 + 1];
          for (let c = 0; c < 4; c++) {
            buf[q + 8 + c] = G.color[k * 4 + c];
            buf[q + 16 + c] = G.extra[k * 4 + c];
          }
        }
        return (t, tp) => {
          sim.deform(i, tp, prev, tmp);
          sim.deform(i, t, pos, nrm);
          for (let k = 0; k < V; k++) {
            const q = k * 20,
              s = k * 3;
            buf[q] = pos[s];
            buf[q + 1] = pos[s + 1];
            buf[q + 2] = pos[s + 2];
            buf[q + 3] = nrm[s];
            buf[q + 4] = nrm[s + 1];
            buf[q + 5] = nrm[s + 2];
            buf[q + 12] = prev[s];
            buf[q + 13] = prev[s + 1];
            buf[q + 14] = prev[s + 2];
          }
          sim.pose(i, t, inst);
          inst[14] = Math.min(inst[14], 0.55);
          dev.queue.writeBuffer(o.instBuf, 0, inst);
          dev.queue.writeBuffer(o.vb, 0, buf);
        };
      }
      const N = b.count,
        arr = new Float32Array(N * 32),
        cur = arr.subarray(0, N * 16),
        old = arr.subarray(N * 16);
      sim.pose(i, 0, cur);
      old.set(cur);
      const G = b.geometry,
        lit = {
          ...G,
          position: G.position.slice(),
          normal: G.normal.slice(),
          color: G.color.slice(),
          extra: G.extra.slice(),
        };
      for (let k = 0; /float/.test(b.name) && k < lit.position.length / 3; k++) {
        const q = k * 3;
        lit.position[q + 1] = Math.max(lit.position[q + 1] * 0.2 - 0.003, -0.001);
        const nx = lit.normal[q] * 0.35,
          ny = lit.normal[q + 1],
          nz = lit.normal[q + 2] * 0.35,
          l = Math.hypot(nx, ny, nz) || 1;
        lit.normal.set([nx / l, ny / l, nz / l], q);
        lit.color[k * 4] *= 0.6;
        lit.color[k * 4 + 1] *= 0.62;
        lit.color[k * 4 + 2] *= 0.75;
        lit.extra[k * 4 + 3] = 0.08;
      }
      const o = engine.addObject({
        ...common,
        geometry: lit,
        instances: arr,
        instanceCount: N,
        material: {
          ...base,
          doubleSided: true,
          noMerge: true,
          vertexWgsl: V_RIGID,
          params: [N],
          params2: /float/.test(b.name) ? [...MOVER.slice(0, 15), 1.25] : MOVER,
        },
      });
      return (t, tp) => {
        sim.pose(i, t, cur);
        sim.pose(i, tp, old);
        dev.queue.writeBuffer(o.instBuf, 0, arr);
      };
    });
    const hero = drawActs(engine, await eventActs(engine, acts), {});
    const show = (t, tp) => {
      hero.update(t, tp);
      for (const u of bodies) u(t, tp);
    };
    if (r?.frameHooks && r.temporal) {
      show(0, 0);
      r.frameHooks.push((cam, t) => {
        const T = r.temporal;
        show(t, T.reset ? t : Math.max(0, t - T.dt));
      });
      return {
        objects: hero.objects,
        update(t) {
          shown = t;
        },
      };
    }
    return {
      objects: hero.objects,
      update(t) {
        shown = t;
        show(t, Math.max(0, t - 1 / 60));
      },
    };
  },
};
