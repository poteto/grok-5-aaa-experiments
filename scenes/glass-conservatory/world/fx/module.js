import { addTransparentMaterials, poolMaterial } from '../water.js';
import { FALLS } from '../gen/phys.js';
import { Liquid } from '../../engine/liquid.js';
import { Pour, patchPour, pourTune, POUR_IMPACT } from '../../engine/fx/pour.js';
import * as PLAN from '../layout.js';
const FONT_PTS = PLAN.FONT_PTS;
import { fitFlow } from './flow.js';
import { Impact, patchPool, impactTune, IMPACT_TUNE } from '../../engine/fx/impact.js';
import { claimFalls, withImpacts, tipDribble } from './impact-drops.js';
import { stainStone } from './stain.js';
import { attachSim, warpFroth } from '../focus/water/sim/index.js';
import { navePool } from '../focus/water/nave/index.js';
const STREAMS = fitFlow(FALLS);
function waterObject(p, tune, engine) {
  if (tune.pour !== 0) Object.assign(IMPACT_TUNE, POUR_IMPACT);
  const fed = !!STREAMS[1],
    basin = fed && /bowl|basin/.test(p.name);
  const material = fed
    ? poolMaterial(basin ? FONT_PTS.bowlHit : STREAMS[1].to, basin ? 1.0 : 1.1, basin)
    : poolMaterial([0, 0, 0], 0, false);
  if (!basin) {
    material.params.splice(4, 3, 0.0055, 0.006, 0.0045);
    if (fed) patchPool(material, tune);
  }
  if (fed) patchPour(material, tune, basin);
  if (fed && !basin) warpFroth(material, tune);
  return {
    name: p.name,
    geometry: p.geometry,
    layer: 'water',
    sortKey: 0,
    material: navePool(material, { name: p.name, basin, streams: STREAMS, part: p }, engine),
  };
}

export default {
  prepare(parts, { engine }) {
    const t = engine.options?.tune || {};
    const claim =
      STREAMS[1] &&
      parts.some((p) => p.mat === 'water' && !/bowl|basin/.test(p.name)) &&
      t.imp !== 0 &&
      impactTune(t).own &&
      !engine.fxOwns?.falls;
    if (claim && patchPool(poolMaterial(STREAMS[1].to, 1, false), t)) engine.fxFalls = claimFalls(engine, STREAMS);
    return parts;
  },
  materials(M) {
    addTransparentMaterials(M);
    stainStone(M);
  },
  async afterLoad(engine) {
    await engine.pour?.capture();
  },
  object(p, o, engine) {
    return p.mat === 'water' ? waterObject(p, engine?.options?.tune || engine?.renderer?.opts?.tune || {}, engine) : o;
  },
  build({ engine }) {
    const sim = engine.sim,
      r = engine.renderer,
      dev = engine.device;
    const max0 = sim.drops?.max || 0,
      own = engine.fxFalls,
      tip = own && (r.opts.tune || {}).pour !== 0 ? tipDribble(sim, pourTune(r.opts.tune || {}).dribble) : null,
      max = max0 + (own ? own.max : 0) + (tip ? tip.max : 0),
      D = new Float32Array(Math.max(1, max) * 8);
    const hitPools = r.objects.filter((o) => o.material.impact),
      tune = r.opts.tune || {};
    const impact = (engine.impact = hitPools.length
      ? new Impact(r, STREAMS[1], { pools: hitPools, live: true })
      : null);
    const pour = (engine.pour =
      tune.pour !== 0 && STREAMS[1]
        ? new Pour(
            r,
            STREAMS.map((f) => {
              const L = f.name === 'overflow' && PLAN.FONT_FLOW?.lips?.find((l) => l.id === 'overflow')?.pts;
              if (!L || L.length < 2) return f;
              const a = L[0],
                b = L[L.length - 1],
                n = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
              return { ...f, axis: [(b[0] - a[0]) / n, (b[2] - a[2]) / n] };
            }),
            max,
          )
        : null);
    if (pour && sim?.info?.spills?.length) pour.spill0 = sim.info.spills[0];
    const liq = (engine.liquid =
      pour ||
      new Liquid(
        r,
        STREAMS.map((f) => ({
          ...f,
          splashKeep: impact && f.name === 'overflow' ? impactTune(tune).old : undefined,
          splash: f.name !== 'overflow-edge',
          spread: f.name === 'overflow-edge' ? 0.35 : f.spread,
        })),
        max,
        engine.rng('falls'),
      ));
    if (impact) {
      impact.attach(liq);
      pour?.drive(impact);
      engine.addFeature({
        name: 'fx impact under',
        owner: 'effects',
        prepare: (enc) => impact.prepare(enc),
        drawLiquid: (enc) => impact.drawUnder(enc),
      });
    }
    engine.addFeature({
      drawLiquid: (enc) => liq.draw(enc),
      after_taa: (enc, r, pc) => pour?.resolve(enc, pc),
      dispose() {
        if (pour) return pour.dispose();
        liq.a?.destroy();
        liq.b?.destroy();
        liq.eb.destroy();
        liq.db.destroy();
        liq.xb.destroy();
      },
    });
    if (pour) attachSim(engine, r, pour, STREAMS);
    if (impact)
      engine.addFeature({
        name: 'fx impact',
        owner: 'effects',
        drawLiquid: (enc) => impact.draw(enc),
        dispose: () => impact.dispose(),
      });
    const pools = r.objects.filter((o) => o.material.name === 'pool'),
      q = new Float32Array(16);
    return {
      objects: [],
      update(t) {
        const n0 = Math.min(max0, sim.droplets(t, D.subarray(0, max0 * 8)));
        const n1 = n0 + (own ? own.sample(t, D.subarray(n0 * 8)) : 0);
        liq.setDrops(D, n1 + (tip ? tip.sample(t, D.subarray(n1 * 8)) : 0));
        if (pools.length) {
          let im0 = own ? withImpacts(own, t, sim.impacts(t) || []) : sim.impacts(t) || [];
          if (tip) im0 = withImpacts(tip, t, im0);
          const im = im0.slice().sort((a, b) => b.strength * Math.exp(-b.age * 2) - a.strength * Math.exp(-a.age * 2));
          for (const p of pools) {
            q.fill(0);
            const bowl = p.material.params[3] > 0.5;
            let k = 0;
            for (const e of im) {
              const inB = !!STREAMS[1] && Math.hypot(e.x - FONT_PTS.bowl[0], e.z - FONT_PTS.bowl[2]) < FONT_PTS.bowlR;
              if (inB !== bowl || k > 3) continue;
              q.set([e.x, e.z, e.age, e.strength], k++ * 4);
            }
            dev.queue.writeBuffer(p.mbuf, 64, q);
          }
        }
      },
    };
  },
};
