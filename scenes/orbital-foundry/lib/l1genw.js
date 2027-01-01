//
import './l1z.js';
import '../outside/host/defaults.js';
import { print, plain } from './l1genh.js';
const buffers = (v) => {
  const s = new Set(),
    seen = new Set();
  const w = (x) => {
    if (!x || typeof x !== 'object' || seen.has(x)) return;
    seen.add(x);
    if (ArrayBuffer.isView(x)) {
      s.add(x.buffer);
      return;
    }
    if (Array.isArray(x)) {
      for (const y of x) w(y);
      return;
    }
    if (x instanceof Map) {
      for (const [k, y] of x) {
        w(k);
        w(y);
      }
      return;
    }
    if (x instanceof Set) {
      for (const y of x) w(y);
      return;
    }
    for (const k in x) w(x[k]);
  };
  w(v);
  return [...s];
};
const JOBS = {
  gear: () => import('../outside/gear/index.js'),
  interior: () => import('../outside/ship/interior.js'),
  stow: () => import('../outside/soft/stow.js'),
  hands: () => import('../outside/hands/index.js'),
  sleeve: () => import('../outside/kits/lod-suit/sleeve.js'),
  leg: () => import('../outside/kits/lod-suit/legs.js'),
  earth: () => import('../outside/skin/mirror/earth.js'),
};
self.onmessage = async ({ data: { id, kind, args, cfg, check } }) => {
  try {
    if (cfg) globalThis.__cfg = cfg;
    const m = await JOBS[kind](),
      t = performance.now(),
      r = await m.l1run(args);
    if (check && !plain(r)) throw new Error('not plain');
    const h = check ? print(r) : null;
    self.postMessage({ id, r, h, ms: performance.now() - t }, kind === 'hands' || kind === 'gear' ? [] : buffers(r));
  } catch (e) {
    self.postMessage({ id, err: String(e?.stack || e) });
  }
};
