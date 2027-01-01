import { createWarmer } from './warmup.js';

const PENDING = Symbol('pendingPipeline');
let hooked = false;

function hookSetPipeline() {
  if (hooked) return;
  hooked = true;
  for (const C of [GPURenderPassEncoder, GPURenderBundleEncoder, GPUComputePassEncoder]) {
    const set = C.prototype.setPipeline;
    C.prototype.setPipeline = function (p) {
      return set.call(this, p && p[PENDING] ? p.resolve() : p);
    };
  }
}

export function deferPipelines(device) {
  hookSetPipeline();
  const pending = [];
  const warmer = createWarmer(device);
  const kinds = ['createRenderPipeline', 'createComputePipeline'];
  for (const k of kinds) {
    const sync = device[k].bind(device),
      later = device[k + 'Async'].bind(device);
    device[k] = (desc) => {
      if (!desc || desc.layout === 'auto') return sync(desc);
      const h = {
        [PENDING]: true,
        label: desc.label || '',
        real: null,
        resolve() {
          return this.real || (this.real = sync(desc));
        },
        getBindGroupLayout(i) {
          return this.resolve().getBindGroupLayout(i);
        },
      };
      pending.push(
        later(desc).then(
          (r) => {
            h.real = h.real || r;
            if (warmer && desc.vertex) warmer.warm(r, desc);
          },
          () => {
            h.resolve();
          },
        ),
      );
      return h;
    };
  }
  return async function finish() {
    for (const k of kinds) delete device[k];
    await Promise.all(pending);
    warmer?.dispose();
  };
}
