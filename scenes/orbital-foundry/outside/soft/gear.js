//
import { dist, mix, toW, fromMat } from './math.js';

/*                                                                                                         */
export const RINGS = { L: [0.26, 0.13, 0.13], R: [-0.26, 0.13, 0.13], front: [0, 0.45, 0.3] };

export async function findGear(ctx, lod = 1) {
  try {
    let G = ctx.built?.gear;
    if (!G?.parts && !G?.loadGear) {
      const M = ctx.mods?.gear;
      if (M?.loadGear) G = M;
      else if (!ctx.outside) {
        try {
          G = await import(new URL('../gear/index.js', import.meta.url).href);
        } catch (e) {
          G = null;
        }
      }
    }
    if (!G) return null;
    const set = G.loadGear ? await G.loadGear({ lod, only: ['hook', 'hookSmall', 'waistBearing', 'dcm'] }) : G;
    const hookOf = (p) => {
      if (!p?.local || !p.localAttach?.catch) return null;
      const c = p.localAttach.catch.at,
        e = p.localAttach.eye?.at || [0, 0, 0];
      return { model: p.local, catch: c, eye: e, length: dist(c, e) };
    };
    const wb = set.parts?.waistBearing?.attach,
      dcm = set.parts?.dcm;
    //
    let inChest = false;
    try {
      const fit = G.astroFit?.();
      inChest = !!(
        fit &&
        set.fit &&
        Object.keys(fit).some(
          (k) =>
            fit[k]?.at &&
            set.fit[k]?.at &&
            dist(fit[k].at, set.fit[k].at) < 1e-6 &&
            G.FIT?.[k]?.at &&
            dist(G.FIT[k].at, fit[k].at) > 1e-3,
        )
      );
    } catch (e) {
      /* unknown */
    }
    const D = globalThis.__gearAstro?.dim,
      lift = inChest && D?.hip ? -D.hip[1] : 0,
      up = (v) => v && [v[0], v[1] + lift, v[2]];
    return {
      hook: hookOf(set.parts?.hook),
      small: hookOf(set.parts?.hookSmall),
      chest: inChest && D?.chest && dcm?.attach?.front ? { front: dcm.attach.front.at, at: D.chest } : null,
      rings: {
        L: up(wb?.tetherL?.at) || RINGS.L,
        R: up(wb?.tetherR?.at) || RINGS.R,
        front: up(dcm?.attach?.front?.at) || RINGS.front,
      },
      dcm: dcm?.bounds || null,
    };
  } catch (e) {
    console.warn('[soft] gear unavailable:', e.message);
    return null;
  }
}

/*                                                                                                      */
export function bodyFrame(J) {
  const r = J.raw || {},
    m = r.gearFrame || r.gearMatrix || r.bodyMatrix || r.gear?.matrix || (typeof r.gear === 'object' && r.gear?.pelvis);
  if (m && m.length === 16) return fromMat(m);
  if (J.body) return J.body;
  return { ...J.F, p: mix(J.hipL, J.hipR, 0.5) };
}

/*                                                    */
export function ringPoint(J, s, rings = RINGS) {
  const r = J.raw || {},
    own =
      s > 0 ? r.tetherL || r['waistBearing.tetherL'] || r.dRingL : r.tetherR || r['waistBearing.tetherR'] || r.dRingR;
  const v = own?.at || own?.position || own;
  if (v && v.length === 3) return Array.from(v);
  if (v && v.length === 16) return [v[12], v[13], v[14]];
  return toW(bodyFrame(J), s > 0 ? rings.L : rings.R);
}
