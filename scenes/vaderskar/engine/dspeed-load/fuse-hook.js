import { early } from './boot.js';
export function install(E, r) {
  const F = early.fuse;
  if (!F) return r.skip(early.error || 'not installed');
  if (!F.seen())
    return r.skip(
      globalThis.__vkLoadRec ? 'recording for the load bake' : 'no pipeline recording loaded (needs the load bake)',
    );
  if (r.cfg.early !== 0) F.start(E.host?.device || E.device);
  r.ok();
  r.live(() => {
    const info = {
      groups: F.groups,
      kernels: F.kernels,
      served: F.served,
      failed: F.failed,
      late: F.late,
      planMs: F.planMs,
    };
    if (F.error) info.error = F.error;
    return F.served
      ? { on: true, info }
      : { on: false, skipped: F.state === 'on' ? 'no recorded kernel matched' : F.state, info };
  });
}
