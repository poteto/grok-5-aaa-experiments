import { TILES } from './tiles.js';
import { TWIGS } from './twigs.js';
const LT = ['ltPool', 'ltDepth', 'ltGlow', 'ltSnow'];

export async function setupFrame(ctx, api, HR = {}) {
  const r = ctx.renderer,
    W = ctx.world,
    K = api.params;
  const get = (k) => (K.headroom > 0 && HR[k] !== undefined && !K[k] ? HR[k] : K[k]);
  const fields = globalThis.__perfFields || [];
  globalThis.__perfFields = [];
  const sw = [];
  const add = (name, set) => sw.push({ name, set, was: null });
  add('field', (v) => {
    for (const f of fields) f.on = v;
  });
  add('tiles', (v) => {
    TILES.on = v;
  });
  add('twigs', (v) => {
    for (const t of TWIGS.list) t.on = v;
  });
  const H = W.fox?.hero?.params;
  const hold = (o, k, f) => {
    if (!o || typeof o[k] !== 'number') return () => {};
    let b = o[k],
      set = o[k];
    return (q) => {
      if (o[k] !== set) b = o[k];
      o[k] = set = q === 1 ? b : f(b, q);
    };
  };
  const mul = (b, q) => b * q,
    furC = hold(H, 'cull', mul),
    furP = hold(H, 'targetPx', mul);
  const forest = r.modules.find((m) => m.name === 'forest')?.params;
  if (forest && LT.every((k) => k in forest)) {
    const lt = [];
    let off = false;
    add('grove', (v) => {
      if (v === off) return;
      LT.forEach((k, i) => {
        if (v) {
          lt[i] = forest[k];
          forest[k] = 0;
        } else forest[k] = lt[i];
      });
      off = v;
    });
  }
  const s0 = r.perfScale0 ?? r.scale;
  if (r.scale < 1) {
    const draw = r.render;
    r.render = function (...a) {
      const want = self.on && K.k > 0 && get('scale') > 0 ? Math.min(0.99, Math.max(0.5, +get('scale'))) : s0;
      if (want !== r.scale) {
        r.scale = want;
        if (r.hdr) {
          const w = r.outW,
            h = r.outH;
          r.outW = 0;
          r.resize(w, h);
        }
      }
      return draw.apply(this, a);
    };
  }
  const comp = [
    hold(forest, 'lod', (b, q) => b / q),
    hold(forest, 'fmin', (b, q) => b * (0.5 + 0.5 * q)),
    hold(r.stages.post?.params, 'sharpen', (b, q) => b * (1 + (K.crisp ?? 1) * (1 - q))),
  ];
  const self = {
    add,
    sw,
    fields,
    on: true,
    update(f, on) {
      self.on = on;
      for (const c of comp) c(r.scale / s0);
      const fur = on && get('fur') > 0;
      furC(fur ? +K.furCull : 1);
      furP(fur ? +K.furPx : 1);
      for (const s of sw) {
        const v = on && (K[s.name] ?? 1) > 0;
        if (v !== s.was) {
          s.was = v;
          s.set(v);
        }
      }
    },
  };
  r.perf = self;
  return self;
}
