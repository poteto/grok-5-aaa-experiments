import * as groom from './groom.js';
import * as old from './old-groom.js';
import { coatOf, fur } from './furlib.js';
import { OLD } from './params.js';

const HOOKS = ['build', 'settle', 'forms', 'packed', 'late'];
const wrap = (pick, M) => {
  const o = {};
  for (const k of HOOKS) if (M.some((m) => m[k])) o[k] = (ctx, ...a) => pick(ctx)?.[k]?.(ctx, ...a);
  for (const k of ['lookSet', 'mount', 'weights']) if (M[0][k]) o[k] = M[0][k];
  return o;
};

export const groomMod = wrap((ctx) => (coatOf(ctx.P) ? groom : oldWrap), [groom, old]);
const oldWrap = {
  ...old,
  build(ctx) {
    const g = ctx.P.groom;
    ctx.P.groom = { ...(OLD[ctx.P.variant] || OLD.a), ...(ctx.P.oldGroom || {}) };
    try {
      return old.build(ctx);
    } finally {
      ctx.P.groom = g;
    }
  },
};
export const coatMod = (M) => wrap((ctx) => (coatOf(ctx.P) ? M : null), [M]);

export const furMod = {
  build(ctx) {
    if (!coatOf(ctx.P)) return;
    ctx.P.rig = { ...ctx.P.rig, guard: 0 };
    ctx.carry();
    const C = ctx.C;
    for (const s of ctx.strands[0])
      if (!ctx.own[s] && C.tri[s] !== ctx.keep.tri[s]) ctx.seat(s, C.tri[s], C.bary[2 * s], C.bary[2 * s + 1]);
    fur(ctx);
  },
  settle(ctx) {
    const F = ctx.fur;
    if (!F) return;
    const T = { ...F.tune, ...(ctx.P.tune || {}) };
    if (Object.keys(T).length) ctx.fx.fur.tune = T;
  },
};
