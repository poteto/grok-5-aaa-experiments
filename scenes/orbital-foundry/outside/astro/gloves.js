//
import { clamp, lerp, smooth } from './math.js';
import { useSeats, SEATS } from './grip.js';
import { noteContext, fitLayers, layerOptions } from './holdlayer.js';

const FRAME = { forward: '-y', up: '+z' };
let probe = null,
  owner = null;
const fitted = new Map();

/*                                 */
export async function findHands(ctx) {
  noteContext(ctx);
  let h = ctx.built?.hands?.makeGlove ? ctx.built.hands : ctx.mods?.hands;
  if (!h && !ctx.outside)
    try {
      h = await import(new URL('../hands/index.js', import.meta.url).href);
    } catch {
      h = null;
    }
  return h?.makeGlove ? h : null;
}
const nameOf = (kind, tilt, pitch) => (tilt === SEATS[kind].tilt && !pitch ? kind : `${kind}_${tilt}_${pitch}`);
const fitOn = (g, kind, tilt, pitch) => {
  const n = nameOf(kind, tilt, pitch);
  return n === kind ? g.grip(kind) : g.fit(n, { base: kind, tilt, pitch });
};

/*                                                                                   */
export function prepareGloves(H) {
  if (owner === H.makeGlove) return;
  owner = H.makeGlove;
  fitted.clear();
  probe = H.makeGlove('R', { lod: 2 });
  const bases = {};
  if (probe.seat && H.wearGloves) {
    //
    for (const k of ['rail', 'tool', 'strap']) {
      const g = probe.seat(k);
      bases[k] = { at: Array.from(g.origin), tilt: g.tilt, roll: g.roll };
    }
    const src = (kind, tilt, pitch) => {
      if (kind === 'push') return null;
      const g = probe.seat(kind, { tilt, pitch });
      return { at: Array.from(g.origin), axis: Array.from(g.axis), up: Array.from(g.up), name: kind };
    };
    src.cheap = true;
    useSeats(src, bases);
    return;
  }
  for (const k of ['rail', 'tool', 'strap']) {
    const g = probe.grip(k);
    bases[k] = { at: Array.from(g.origin), tilt: Math.round((Math.atan2(g.axis[2], g.axis[0]) * 180) / Math.PI) };
  }
  useSeats((kind, tilt, pitch) => {
    if (kind === 'push') return null;
    const key = `${kind}|${tilt}|${pitch}`;
    if (!fitted.has(key)) {
      const g = fitOn(probe, kind, tilt, pitch);
      fitted.set(key, {
        at: Array.from(g.origin),
        axis: Array.from(g.axis),
        up: Array.from(g.up),
        name: nameOf(kind, tilt, pitch),
      });
    }
    return fitted.get(key);
  }, bases);
}

/*                               */
export function mountGloves(H, body, id, detail = 1, o = {}) {
  if (H.wearGloves) {
    const who = id.split('.').pop();
    body.gloves = H.wearGloves(body, {
      id,
      who,
      shot: body.env?.shot,
      ...(detail < 0.55 ? { cheap: true } : {}),
      ...layerOptions(body, { shot: body.env?.shot, ...o }),
    });
    fitLayers(body, o);
    return body.gloves.movers;
  }
  const lod = detail >= 0.9 ? 1 : 2,
    out = [];
  ['L', 'R'].forEach((N, s) => {
    const g = H.makeGlove(N, { lod, frame: FRAME, anchor: 'hand' });
    const have = new Set(['rail', 'tool', 'strap', 'push']);
    const holdOf = (st) => {
      if (!st || st.kind === 'fixed') return null;
      if (!have.has(st.name)) {
        fitOn(g, st.kind, st.tilt, st.pitch);
        have.add(st.name);
      }
      return st.name;
    };
    for (const k of body.perf?.contacts || []) if (k.hand === s && k.sol) holdOf(k.sol.seat);
    const drive = (t) => {
      const A = body.state(t).P.arm[s],
        h = A.hold,
        w = A.wrist;
      const wrist = { flex: w.flex, dev: w.dev };
      if (h?.kind) {
        const hold = holdOf(h.seat) || (have.has(h.kind) ? h.kind : 'rail');
        //
        const grip = h.held ? 1 : clamp(h.closure / 0.6) * 0.55;
        return {
          curl: lerp(0.35, 0.1, clamp(h.open || 0)),
          grip: h.held && h.t0 != null ? lerp(0.55, 1, smooth(0, 0.1, t - h.t0)) : grip,
          hold,
          wrist,
        };
      }
      return { curl: clamp(A.grip * 1.15), wrist };
    };
    out.push({
      id: `${id}.glove${N}`,
      model: g.model,
      pose: (t) => body.matrix(t, 'hand' + N),
      deform: g.deformer(drive),
    });
  });
  return out;
}
