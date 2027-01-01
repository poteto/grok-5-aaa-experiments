//
import { GI, QPLAN, QCOST, CUTS, shotOf } from './state.js';
import { PARTS, FOLD } from './patch.js';
import * as fold from './fold.js';
import { LIT_FLOATS } from '../lit/ext.js';
const on = () => (GI.on ? PARTS : []);
const layoutOf = () => [
  ...(FOLD ? fold.foldLayout(on().flatMap(([, m]) => m.layout || [])) : on().flatMap(([, m]) => m.layout || [])),
];
//
export function giLayout(b) {
  if (
    !GI.on ||
    !(b?.entries?.length > 20 && b.entries[0].visibility === 7 && b.entries.some((e) => e.binding === 20)) ||
    b.entries.some((e) => e.binding === 72)
  )
    return b;
  return {
    ...b,
    entries: [
      ...b.entries,
      ...layoutOf().map(({ binding, layout, visibility }) => ({ binding, visibility: visibility ?? 7, ...layout })),
    ],
  };
}
export default {
  name: 'gi',
  get assets() {
    return on().flatMap(([, m]) => m.assets || []);
  },
  prepareLight(L, eng) {
    if (!GI.on || !L?.fields) return;
    L.gi = true;
    GI.L = L;
    for (const [, m] of on()) m.prepareLight?.(L, eng);
  },
  bindings(dev, lt, eng) {
    if (!GI.on) return [];
    //
    const q = dev.queue;
    GI.ub = { giSeat: true, destroy() {} };
    if (!q.__giSeat) {
      const wb = q.writeBuffer.bind(q);
      q.__giSeat = true;
      q.writeBuffer = (b, o, d, ...r) => (b?.giSeat ? wb(GI.seat, LIT_FLOATS * 4 + o, d, ...r) : wb(b, o, d, ...r));
    }
    GI.seat = lt.ub;
    GI.U[0] = 1;
    GI.U[1] = GI.q;
    dev.queue.writeBuffer(GI.ub, 0, GI.U);
    const all = () => on().flatMap(([, m]) => m.bindings?.(dev, lt, eng) || []);
    let more;
    if (FOLD) {
      fold.begin(dev);
      fold.open(dev, true);
      more = fold.end(dev, fold.watch(dev, all));
    } else more = all();
    return more;
  },
  async init(eng) {
    if (!GI.on) return null;
    eng.gi = GI;
    let fixed = null;
    const set = (v) => {
      fixed = v == null ? null : Math.min(1, Math.max(0, +v || 0));
    };
    const asked = eng.query?.get?.('gi.quality') ?? eng.query?.get?.('q');
    if (asked != null && asked !== '' && Number.isFinite(+asked)) set(asked);
    eng.params?.watch?.(
      'gi.quality',
      -1,
      (v) => {
        if (v >= 0) set(v);
      },
      { min: -1, max: 1 },
    );
    GI.setQuality = set;
    GI.consumer = {
      name: 'gi',
      kind: 'gi',
      cost: QCOST,
      weight: 1,
      min: 0,
      max: 1,
      apply: set,
      stats: () => ({ tris: 0, base: 0, mb: GI.mb || 0 }),
    };
    (eng.budgetConsumers ||= []).push(GI.consumer);
    //
    eng.budget?.add?.(GI.consumer);
    const H = [];
    for (const [n, m] of on())
      if (m.init) {
        const h = await m.init(eng, GI);
        if (h) H.push(h);
      }
    const all = (k) =>
      H.some((h) => h[k])
        ? (a, b) => {
            for (const h of H) h[k]?.(a, b);
          }
        : undefined;
    const o = {
      ready: async (e) => {
        for (const h of H) await h.ready?.(e);
      },
      resize: all('resize'),
      beforeMain: all('beforeMain'),
      finalUniform: all('finalUniform'),
      dispose: () => {
        for (const h of H) h.dispose?.();
        GI.ub?.destroy();
        GI.ub = null;
        fold.dispose();
      },
      frameUniform(U, fr) {
        GI.U[0] = GI.live === 0 ? 0 : 1;
        const si = shotOf(fr.t);
        GI.q = fixed ?? QPLAN[si];
        GI.U[1] = GI.q;
        GI.U[2] = si;
        GI.U[3] = fr.t;
        GI.U[4] = GI.K.bounce;
        GI.U[5] = GI.K.sky;
        GI.U[6] = GI.K.ev;
        GI.U[7] = GI.K.dbg;
        //
        //
        GI.anchor = eng.swift?.shown != null;
        //
        GI.soon = GI.anchor || si + 1 >= CUTS.length ? 0 : Math.min(1, Math.max(0, 1.2 - (CUTS[si + 1] - fr.t)));
        try {
          for (const h of H) h.frameUniform?.(U, fr);
        } finally {
          GI.anchor = false;
        }
        eng.device.queue.writeBuffer(GI.ub, 0, GI.U);
      },
    };
    const A = H.filter((h) => h.afterOpaque);
    if (A.length)
      o.afterOpaque = (e, T) => {
        let sw = false;
        for (const h of A)
          if (h.afterOpaque(e, T)) {
            sw = !sw;
            [T.src, T.dst] = [T.dst, T.src];
            [T.srcView, T.dstView] = [T.dstView, T.srcView];
          }
        if (sw) (([T.src, T.dst] = [T.dst, T.src]), ([T.srcView, T.dstView] = [T.dstView, T.srcView]));
        return sw;
      };
    return o;
  },
};
