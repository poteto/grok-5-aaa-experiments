import { readTurf, readWind, readBodies, takeSoftMeshes, ENV, clock } from './adapter.js';
import { describe } from './gust.js';
import { buildField, BASE, BEND0, MASK0, FIELD_SIZE } from './field.js';
import { buildBodies } from './bodies.js';
import { buildFlag } from './flag.js';
import { GUST } from './shaders.js';
export { GUST, SWAY, makeSway } from './shaders.js';
export { FIELD_SIZE };

export const WET = GUST + 'fn teamWet(M: Mat, p: vec3f, n: vec3f) -> Mat { return softGust(M, p, n); }\n';

export function editWorld(world, info) {
  try {
    takeSoftMeshes(world, info?.options);
  } catch (e) {
    console.warn('[physics.soft] editWorld skipped:', e);
  }
}

export class SoftModule {
  static id = 'physics.soft';
  order = 11.5;
  enabled = true;
  look = { strength: 1, gain: 0.6, tilt: 0.4, sheen: 0.5, gate: 1, debug: 0 };
  bodies = [];
  async init(ctx) {
    const o = (ctx.options || {}).soft;
    if (o === false) return;
    this.ctx = ctx;
    const cfg = o || {},
      stats = {};
    try {
      const t0 = performance.now(),
        F = ctx.services.fields;
      const T = cfg.turf !== false && F?.buffers?.physics?.size >= FIELD_SIZE * 16 ? readTurf(ctx) : null;
      if (T && (T.tris.length || T.discs.length || T.region)) {
        const W = readWind(ctx);
        this.field = buildField(T, describe({ ...ENV, field: W.field, seed: ctx.seed || 1 }), W, cfg);
        if (this.field) {
          F.write('physics', this.field.mask, MASK0 * 16);
          Object.assign(stats, {
            turfArea: Math.round(this.field.area),
            springs: this.field.cells,
            maskCell: +this.field.cell.toFixed(2),
            box: this.field.box,
            rmsBend: +this.field.rms.toFixed(3),
            coreWind: !!W.field,
          });
        }
      }
      stats.turfMs = Math.round(performance.now() - t0);
    } catch (e) {
      console.warn('[physics.soft] turf skipped:', e);
      this.field = null;
    }
    try {
      const S = readBodies(ctx);
      if (S && ctx.dynamic) {
        const t0 = performance.now();
        this.bodies = await buildBodies(ctx, SoftModule.id, S);
        stats.bodies = this.bodies.length;
        stats.bodiesMs = Math.round(performance.now() - t0);
      }
    } catch (e) {
      console.warn('[physics.soft] bodies skipped:', e);
    }
    let flag = null;
    try {
      if (cfg.flag === true && (flag = await buildFlag(ctx, SoftModule.id))) {
        this.bodies.push(...flag.meshes);
        Object.assign(stats, { flagMs: flag.ms, flagAt: flag.at });
      }
    } catch (e) {
      console.warn('[physics.soft] flag skipped:', e);
    }
    this.stats = stats;
    ctx.services.soft = { stats, look: this.look, flag };
  }
  header(on) {
    const h = this.field.head,
      L = this.look;
    h[0] = on ? L.strength : 0;
    h[10] = L.tilt;
    h[11] = L.sheen;
    h[12] = L.gain;
    h[13] = L.gate;
    h[14] = L.debug;
    this.ctx.services.fields.write('physics', h, BASE * 16);
  }
  setEnabled(on) {
    this.enabled = on;
    if (this.field) this.header(on);
  }
  onShot() {
    if (this.field && this.ctx.engine.hidden?.has(SoftModule.id)) this.header(false);
  }
  prepare(enc, fr) {
    if (!this.field) return;
    this.header(true);
    const out = this.field.sample(clock(fr.t));
    this.ctx.services.fields.write('physics', out, BEND0 * 16);
  }
  dispose() {
    if (this.field) {
      try {
        this.header(false);
      } catch (e) {}
    }
    this.field = null;
    for (const m of this.bodies) m.remove();
    this.bodies = [];
  }
}
