const C = { shot: 'crag', ids: {}, svcs: [], alias: { reachSeam: 'seam' } };
const own = new Set(C.svcs),
  priv = {};
const reg = (globalThis.ASMLIQ ||= { shots: {}, base: {} });
reg.shots[C.shot] = priv;

export const G = new Proxy(
  {},
  {
    get: (t, k) => (k in t ? t[k] : globalThis[k]),
    set: (t, k, v) => ((t[k] = v), true),
    has: (t, k) => k in t || k in globalThis,
  },
);

let S = null,
  E = null;

function publish(shot) {
  if (!E || reg.now === shot) return;
  const real = E.services;
  if (C.alias) for (const [a, b] of Object.entries(C.alias)) if (real[a]) priv[b] = real[a];
  if (reg.now && reg.shots[reg.now])
    for (const k of Object.keys(reg.base)) {
      if (reg.base[k] === undefined) delete real[k];
      else real[k] = reg.base[k];
    }
  reg.base = {};
  reg.now = shot;
  const p = reg.shots[shot];
  if (p)
    for (const k of Object.keys(p)) {
      reg.base[k] = real[k];
      real[k] = p[k];
    }
}

export class AsmShots {
  static id = 'asm.shots.' + C.shot;
  static needs = [];
  order = -1000;
  init(ctx) {
    E = ctx.engine;
    E.services.liquids = reg.shots;
  }
  prepare(enc, fr) {
    publish(fr.shot?.id || null);
  }
}
