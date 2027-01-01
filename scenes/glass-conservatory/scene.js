import { begin } from './fast/boot/begin.js';
export const DURATION = 24.8;

export async function mount(canvas, options = {}) {
  if (!/[?&]dense=0(&|$)/.test(globalThis.location?.search || '')) globalThis.finePool ??= 36;
  const boot = begin(options);
  let main;
  try {
    main = await import('./main.js');
  } catch (e) {
    boot.abort();
    throw e;
  }
  const ctrl = await main.mount(canvas, options, boot);
  const stats = ctrl.stats;
  if (typeof stats === 'function' && boot.mem)
    ctrl.stats = function () {
      const s = stats.apply(this, arguments);
      if (s && s.gpuMB == null) s.gpuMB = Math.round(boot.mem.bytes / 1e6);
      const lost = ctrl.engine?.renderer?.pipeLoader?.rescued;
      if (s && lost?.length) s.failedPipelines = lost.slice();
      return s;
    };
  return ctrl;
}
