// Sharing between the exterior and the interior (controller hooks). What may be shared is decided at build
//
//   --opt shareFiles=on|off   identical data files are read from the exterior's copy (any host, workers too)
//   --opt shareGpu=on|off     one GPU device, borrowed material layers and Earth maps (iframe host only)
//   --opt shareGpu=kit,earth  only those parts on the shared device ('device' for the device alone)
// GPU sharing turns itself off when the interior has no access to the exterior's device.
import { host, KEY } from './share/host.js';

let H = null; // kept out of ctx.shared, which a worker host may copy

export function setup(ctx) {
  const c = ctx.cfg?.share;
  if (!c) return;
  H = host(ctx, c);
  Object.defineProperty(ctx, KEY, { value: H, configurable: true });
}
/** Before the realm's own watchers: take the untouched methods and adapt the relayed submit. */
export function opened(ctx) {
  H?.opened(ctx.win || ctx.host?.win);
}
export async function beforeMount(win, cfg, opts, r) {
  if (!cfg?.share?.gpu || !r?.outer || win !== globalThis || typeof document === 'undefined') return;
  const outer = r.outer[KEY];
  if (!outer?.native) return;
  const { guest } = await import('./share/guest.js');
  guest(outer, r);
}
export function extReady() {
  H?.extReady();
}
export function owns(device) {
  return !!device?.[KEY];
}
export function stats() {
  return H ? H.stats() : { device: false };
}
export function dispose() {
  H?.dispose();
  H = null;
}
/** Inside the worker host: how many reads came from the exterior's copy. */
export function innerStats() {
  const f = globalThis.__joinShareFiles;
  return f ? { served: f.served } : null;
}
