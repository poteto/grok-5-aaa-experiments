import { SH, RAW, flag } from './speed-host.js';
import { getDevice } from './gpu.js';
import { loadBin } from './mesh.js';
import { preheat, valid, primeLarge } from './speed-host-pipes.js';
import { native } from './speed-host-reuse.js';

let held = null;

async function manifest() {
  const b = await loadBin(new URL('./speed-host-pipes.bin', import.meta.url));
  if (b.byteLength < 16) return null;
  const M = JSON.parse(new TextDecoder().decode(b));
  return valid(M) ? M : null;
}

export function dropLoad() {
  const h = held;
  held = null;
  SH.device = null;
  if (!h) return;
  h.dead = true;
  if (h.w) h.w.off();
  if (h.d && !h.taken)
    try {
      h.d.destroy();
    } catch (e) {
      /* gone */
    }
}

export function startLoad(S) {
  dropLoad();
  const o = S.opts || {};
  if (globalThis.__speedHostRecord) return;
  if (flag('prime') && flag('entry')) SH.hooks.entry = (d) => primeLarge(d, (SH.info.entry = {}));
  if (!flag('warm') || o.sharedGpu || !SH.has.device) return;
  const info = (SH.info.warm = {});
  const h = (held = { p: null, d: null, w: null, taken: false, dead: false });
  h.p = (async () => {
    let M = null;
    try {
      M = await manifest();
    } catch (e) {
      M = null;
    }
    if (!M || h.dead) {
      info.none = 1;
      return null;
    }
    const hook = SH.device;
    SH.device = null;
    let dp;
    try {
      dp = getDevice();
    } finally {
      SH.device = hook;
    }
    const d = await dp;
    h.d = d;
    if (h.dead) {
      d.destroy();
      return null;
    }
    const reuse = !!flag('reuse');
    try {
      h.w = preheat(d, M, info, {
        prime: !!flag('prime'),
        reuse,
        raw: reuse ? (desc) => native(d, 'createShaderModule', desc) : RAW ? (desc) => RAW.call(d, desc) : null,
      });
    } catch (e) {
      info.error = String(e && e.message);
    }
    if (globalThis.__onPreheatStarted) {
      const fn = globalThis.__onPreheatStarted;
      globalThis.__onPreheatStarted = null;
      try {
        fn();
      } catch {}
    }
    return d;
  })().catch((e) => {
    info.error = String(e && e.message);
    return null;
  });
  SH.device = () => {
    h.taken = true;
    return h.p;
  };
}
