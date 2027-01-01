import { CONFIG } from './config.js';
import { switches } from './switch.js';
import { installFusion } from './fuse.js';
import { watchRec, REC } from './rec.js';
import { deferSetup } from './defer.js';

export const early = { fuse: null, hold: null, defer: null, on: {} };
const has = (k) => CONFIG.changes[k] && !CONFIG.changes[k].skipped;
const cfgOf = (k) => CONFIG.changes[k]?.cfg || {};
try {
  if (globalThis.GPUDevice && !globalThis.__vkLoadRec && has('fuse-kernels')) {
    watchRec();
    if (has('fuse-kernels')) early.fuse = installFusion(cfgOf('fuse-kernels'));
  }
} catch (e) {
  early.error = String(e?.message || e);
}

export function bootPerf(options) {
  early.on = switches(options || {});
  REC.off = !!globalThis.__vkLoadRec || !early.on['fuse-kernels'];
  if (early.fuse) early.fuse.active = !!early.on['fuse-kernels'] && !globalThis.__vkLoadRec;
}

export function deviceReady(host) {
  early.defer = null;
  try {
    if (early.fuse?.active && host?.device && cfgOf('fuse-kernels').lead)
      early.fuse.lead?.(host.device).catch(() => {});
  } catch {}
  try {
    if (early.on['defer-setup'] && has('defer-setup') && host?.device && !globalThis.__vkLoadRec)
      early.defer = deferSetup(host.device, cfgOf('defer-setup'));
  } catch (e) {
    early.defer = { state: String(e?.message || e) };
  }
}
export const later = (dev) => (d) => (early.defer?.later ? early.defer.later(d) : dev.createRenderPipelineAsync(d));
export const setupDone = () => early.defer?.settle?.();

export function partsLoaded() {
  early.hold?.release?.();
  try {
    globalThis.__vkLoad?.pipes?.flush?.();
  } catch {}
}
