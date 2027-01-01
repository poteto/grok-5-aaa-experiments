import { PW } from '../pw/contract.js';

function holdSolve(ctx) {
  const W = ctx.world,
    ph = W.physics,
    T = W.terrain,
    lift = T?.pwLift;
  if (!lift || !ph?.solveSnow || ctx.options?.pwHoldSolve === false || ph.__pwHeld) return null;
  ph.__pwHeld = true;
  const up = (x, z) => lift(x, z);
  const solve = ph.solveSnow,
    hold = (args) => {
      const h = args.height;
      return { ...args, height: (x, z) => h(x, z) - up(x, z) };
    };
  if (typeof ph.solveAhead === 'function') {
    const ahead = ph.solveAhead;
    ph.solveAhead = (sim, args) => ahead.call(ph, sim, hold(args));
  }
  ph.solveSnow = (simulate, args, layer) => {
    const held = hold(args);
    return solve.call(ph, simulate, held, (c, a) => {
      c = (layer ? layer(c, a) : c) || c;
      const S = 20,
        n = c.count || 0;
      if (c.clumps && n) {
        const C = c.clumps.slice();
        for (let o = 0; o < n * S; o += S) {
          C[o + 3] += up(C[o + 2], C[o + 4]);
          C[o + 15] += up(C[o + 14], C[o + 16]);
        }
        c.clumps = C;
      }
      return c;
    });
  };
  const F = (globalThis.__follow ||= {}),
    cap = F.cap,
    view = ph.for;
  const lowered = new WeakMap();
  const lowSnow = (S) => {
    if (!S?.ejecta) return S;
    let E = lowered.get(S.ejecta);
    if (!E) {
      E = S.ejecta.slice();
      for (let o = 0; o < E.length; o += 10) E[o + 2] -= up(E[o + 1], E[o + 3]);
      lowered.set(S.ejecta, E);
    }
    return Object.assign(Object.create(S), { ejecta: E });
  };
  let armed = false;
  ph.for = (name) => {
    const v = view.call(ph, name);
    if (name !== 'effects') return v;
    return Object.create(v, {
      ground: {
        value: (G) => {
          armed = true;
          return Object.create(G, { height: { value: (x, z) => G.height(x, z) - up(x, z) } });
        },
      },
      snow: { value: (S) => lowSnow(v.snow(S)) },
    });
  };
  const g = (a) => {
    const r = cap?.(a);
    if (armed)
      try {
        const rise = ctx.options?.pwAirRise ?? 0.3,
          haze = ctx.options?.pwAirHaze ?? 0.75;
        for (const e of a.emits) {
          const u = up(e[0], e[2]);
          if (!e.coat && e[3] > a.tImp - 0.1 && e[3] < a.tImp + 0.4) {
            e[1] += rise * u;
            e[11] *= haze;
          }
          e[12] = Math.min(e[12] + u, e[1]);
        }
        for (const c of a.clumps) if (!(c.vi >= 0) && c.p) c.p = [c.p[0], c.p[1] + up(c.p[0], c.p[2]), c.p[2]];
      } catch (e) {
        console.warn('pwhold', e);
      }
    return r;
  };
  Object.assign(g, cap || {});
  F.cap = g;
  return null;
}

export const part = {
  name: 'pw_seek',
  modules: [
    { name: 'pwhold', before: 'snow', create: holdSolve },
    {
      name: 'pwgive',
      before: 'foxCoat',
      create(ctx) {
        const W = ctx.world,
          ph = W.physics,
          lift = W.terrain?.pwLift,
          bake = ph?.bakeCoatContact;
        const give = ctx.options?.pwGive ?? 0.8;
        if (!lift || typeof bake !== 'function' || !(give > 0)) return null;
        ph.bakeCoatContact = (f, mats, o = {}) => {
          if (!o.surface) return bake.call(ph, f, mats, o);
          const s = o.surface;
          return bake.call(ph, f, mats, { ...o, surface: (x, z, ...a) => s(x, z, ...a) - give * lift(x, z) });
        };
        const C = W.fox?.hero?.coatContact;
        if (C) C.lift = (C.lift || 0) - give * lift(PW.coil[0], PW.coil[2]);
        return null;
      },
    },
  ],
};
