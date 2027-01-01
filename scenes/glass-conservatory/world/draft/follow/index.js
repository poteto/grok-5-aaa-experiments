import { knob } from '../config.js';
import { floatLilies } from './lily.js';

const SHADOW = knob('shadow', 1),
  LILY = Math.max(0, knob('lily', 1)),
  RIPPLE = Math.max(0, knob('ripple', 1));

let shadows = null,
  ripple = null,
  drift = null,
  pool = null;

export default {
  materials(M) {
    const m = M.leaf,
      a = 'let sd = heirLilySeam(si.extra, si.wp.xz);';
    if (LILY > 0 && m?.wgsl?.includes(a))
      M.leaf = {
        ...m,
        wgsl: m.wgsl.replace(
          a,
          'let sd = heirLilySeam(si.extra, si.wp.xz + select(vec2f(0.0), shadowRest.xz, all(abs(shadowRest) < vec3f(0.3))));',
        ),
      };
  },
  async last(parts, ctx) {
    if (RIPPLE > 0) ripple = await import('./ripple.js');
    if (!(LILY > 0)) return parts;
    drift = await import('./drift.js');
    const t0 = performance.now(),
      R = floatLilies(parts, drift.canShape());
    pool = R.box || null;
    ctx.engine.loadLog?.push(`follow lily ${JSON.stringify(R.stats)} ${Math.round(performance.now() - t0)} ms`);
    return R.parts;
  },
  object(p, o, e) {
    if (ripple && o?.material?.name === 'pool')
      try {
        if (ripple.ripplePool(o)) e.loadLog?.push('follow ripple on ' + o.name);
      } catch (err) {
        console.warn('follow ripple skipped: ' + err);
      }
    return o;
  },
  async build({ engine, renderer: r }) {
    r.followUni = [LILY, RIPPLE, 0, 0];
    engine.draftFollow = { ...(engine.draftFollow || {}), uni: r.followUni };
    if (pool) {
      const C = await import('../../camera.js'),
        spans = C.SHOTS.filter(Boolean)
          .map(C.withEnds)
          .map((s) => [s.t0, s.t1]);
      const shape = () => {
        r.followUni[2] = drift.shapePads(r.device, r, pool, spans) ? 1 : 0;
      };
      shape();
      const D = engine.draft;
      if (D?.rebake) {
        const re = D.rebake;
        D.rebake = (...a) => {
          const o = re.apply(D, a);
          shape();
          return o;
        };
      }
    }
    shadows = SHADOW > 0 ? (await import('./shadow.js')).setupShadows(engine, r, SHADOW) : null;
    return null;
  },
  async afterLoad() {
    await shadows?.afterLoad();
  },
};
