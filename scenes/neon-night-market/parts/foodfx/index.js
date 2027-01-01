const off = (v) => v === 0 || v === false || v === '0' || v === 'off' || v === null;
export function setting(S) {
  let w = S && S.opts ? S.opts.foodfx : undefined;
  if (w === undefined || w === true) return { k: 1, o: {} };
  if (off(w)) return { k: 0, o: {} };
  if (typeof w === 'object') {
    if (off(w.on)) return { k: 0, o: {} };
    const k = +(w.strength ?? w.k ?? 1);
    return { k: k > 0 ? Math.min(2, k) : 0, o: w };
  }
  const k = +w;
  return { k: isFinite(k) ? Math.max(0, Math.min(2, k)) : 1, o: {} };
}

export function widen(host, K) {
  const { k, o } = setting(host.S || {});
  if (!(k > 0) || !K.velGeo || !K.food || !K.drive) return;
  const g = 1 + (((o.geo && o.geo.blurCover) ?? 2.2) - 1) * Math.min(1, k);
  if (!(g > 1)) return;
  const v = Float32Array.from(K.velGeo.v);
  for (let i = 0; i < v.length; i += 20)
    if (v[i + 11] === 0 && v[i + 3] !== v[i + 7]) {
      v[i] *= g;
      v[i + 1] *= g;
    }
  K.velGeo = { ...K.velGeo, v };
}

export const wanted = (host, K, ctx) =>
  setting(host.S || {}).k > 0 && !!K && !!K.food && !!K.drive && !!ctx.split && !!ctx.ALT && !!ctx.ALT.ok;

export async function make(host, K, ctx) {
  const S = host.S || {},
    { k, o } = setting(S);
  if (!wanted(host, K, ctx)) return null;
  let impl = null,
    n = 0;
  const api = {
    k,
    ctx,
    host,
    K,
    o,
    get impl() {
      return impl;
    },
    live() {
      return !!(impl && impl.on);
    },
    steady() {
      return impl && impl.on && impl.place && impl.place.again ? impl.place : null;
    },
    place(t, FR, Q) {
      if (impl && impl.on && impl.place) impl.place(t, FR, Q);
    },
    pre(p, t, cam, L, O) {
      impl.pre(p, t, cam, L, O);
    },
    draw(p, t, cam, L, O, g1) {
      impl.draw(p, t, cam, L, O, g1);
    },
    async reload(x) {
      const tag = '?r=' + Date.now() + '_' + n++;
      const M = await import('./core.js' + tag);
      const next = await M.build(host, K, ctx, { k, o: { ...o, ...(x || {}) }, tag });
      if (impl && impl.dispose) impl.dispose();
      impl = next;
      return impl.info || 'ok';
    },
  };
  const dev = !!S.opts?.light?.dev;
  try {
    const M = await import('./core.js');
    impl = await M.build(host, K, ctx, { k, o, tag: '' });
  } catch (e) {
    console.warn('foodfx: ' + ((e && e.stack) || e));
    impl = null;
    if (!dev) return null;
  }
  K.foodfx = api;
  if (dev) globalThis.__foodfx = api;
  return api;
}
