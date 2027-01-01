import tex from '../tex/index.js';
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
import shade from './shade.js';
import leaf from './leaf.js';
import gloss from './gloss.js';
import air from './air.js';

import swiftcache from '../eng/swift-cache.js';
import giMod from '../gi/index.js';
export const XMODS = [shade, leaf, gloss, air];
XMODS.push(swiftcache);

XMODS.unshift(giMod);
export async function xLoad(eng, loadAsset) {
  eng.xAssets = {};
  await Promise.all(
    XMODS.flatMap((m) => m.assets || []).map(async (a) => {
      eng.xAssets[a] = await loadAsset(a, true).catch(() => null);
    }),
  );
}
export function xPrepare(L, eng) {
  for (const m of XMODS) m.prepareLight?.(L, eng);
  return L;
}
export function xBindings(dev, lt, eng) {
  return XMODS.flatMap((m) => m.bindings?.(dev, lt, eng) || []);
}
export async function xWrap(base, eng) {
  const X = [];
  for (const m of XMODS)
    if (m.init) {
      const h = await m.init(eng);
      if (h) {
        h.name = m.name;
        X.push(h);
      }
    }
  eng.xmods = X;
  if (!X.length) return base;
  const o = { ...base };
  const on = (h) => !eng.skip.has(h.name);
  const chain = (k, live = true) => {
    const L = X.filter((h) => h[k]);
    if (!L.length) return;
    o[k] = (a, b) => {
      base[k]?.(a, b);
      for (const h of L) if (!live || on(h)) h[k](a, b);
    };
  };
  chain('resize', false);
  chain('dispose', false);
  chain('frameUniform');
  chain('beforeMain');
  chain('finalUniform');
  const A = X.filter((h) => h.afterFog);
  if (A.length)
    o.afterFog = (e, T) => {
      let first = true;
      if (base.afterFog) {
        base.afterFog(e, T);
        first = false;
      }
      for (const h of A)
        if (on(h)) {
          if (!first) T.refresh();
          h.afterFog(e, T);
          first = false;
        }
    };
  const R = X.filter((h) => h.afterResolve);
  if (R.length)
    o.afterResolve = (e, T) => {
      let ran = false,
        r;
      if (base.afterResolve) {
        r = base.afterResolve(e, T);
        ran = true;
      }
      for (const h of R)
        if (on(h)) {
          if (ran) {
            if (r && r.texture) eng.blitTo(e, r.texture, r.view, T.color, T.colorView, T.width, T.height);
            T.refresh();
          }
          r = h.afterResolve(e, T);
          ran = true;
        }
      return r;
    };
  const O = X.filter((h) => h.afterOpaque);
  if (O.length)
    o.afterOpaque = (e, T) => {
      for (const h of O)
        if (on(h) && h.afterOpaque(e, T)) {
          [T.src, T.dst] = [T.dst, T.src];
          [T.srcView, T.dstView] = [T.dstView, T.srcView];
        }
    };
  o.xReady = async () => {
    for (const h of X) await h.ready?.(eng);
  };
  return o;
}

XMODS.push(tex);
