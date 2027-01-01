const REG = (globalThis.__forgeFxReg ||= new Map());
export function registerShotFx(shotId, factory) {
  REG.set(shotId, factory);
}
/*                                                   */
import { bayFx as txBayFx } from '../lib/texkit_bay.js'; // texkit
export function addShotFx(shotId, key, factory) {
  REG.set(shotId + '#' + key, txBayFx(key, factory));
}
/*                                                                                                                         */
export function startShotFx(device, ctx) {
  const shots = ctx.film?.shots || [],
    started = new Map();
  const start = () => {
    for (const [k, f] of REG) {
      const id = k.split('#')[0],
        i = shots.findIndex((s) => s.id === id);
      if (i < 0 || started.has(k)) continue;
      const j = (async () => {
        const late = [],
          G = ctx.fxGeometry,
          c = G
            ? Object.create(ctx, { fxGeometry: { value: { ...G, create: (o) => G.create({ ...o, late }) } } })
            : ctx;
        const h = await f(device, c, shots[i], i);
        await Promise.all(late);
        return { i, h };
      })();
      j.catch(() => {});
      started.set(k, j);
    }
  };
  start();
  return () => {
    start();
    return Promise.all(started.values()).then((l) => l.filter((m) => m.h));
  };
}
export async function withShotFx(device, ctx, fx) {
  const shots = ctx.film?.shots || [];
  let mine = [];
  if (!fx) return fx;
  if (ctx.shotFx) {
    const done = ctx.shotFx().then((l) => {
      mine = l;
    });
    const ready = Promise.all([fx.ready, done]).then(() => {});
    ready.catch(() => {});
    return wrap(fx, () => mine, ready);
  }
  for (const [k, f] of REG) {
    const id = k.split('#')[0],
      i = shots.findIndex((s) => s.id === id);
    if (i < 0) continue;
    const h = await f(device, ctx, shots[i], i);
    if (h) mine.push({ i, h });
  }
  if (!mine.length) return fx;
  return wrap(fx, () => mine, fx.ready);
}
function wrap(fx, list, ready) {
  const on = (f, k, ...a) => {
    for (const m of list()) if (m.i === f.shotIndex) m.h[k]?.(...a);
  };
  return Object.assign(Object.create(fx), {
    ready,
    resize(w, h, T) {
      fx.resize?.(w, h, T);
      for (const m of list()) m.h.resize?.(w, h, T);
    },
    geometry(f) {
      fx.geometry?.(f);
      on(f, 'geometry', f);
    },
    encode(e, f) {
      on(f, 'encode', e, f);
      fx.encode?.(e, f);
    },
    onShot(s, i) {
      fx.onShot?.(s, i);
    },
    reset() {
      fx.reset?.();
      for (const m of list()) m.h.reset?.();
    },
    dispose() {
      fx.dispose?.();
      for (const m of list()) m.h.dispose?.();
    },
  });
}
