const loads = new WeakMap();

export function beginLoad(device) {
  const load = [];
  load.warm = new Warmer(device);
  loads.set(device, load);
}
export const isLoading = (device) => loads.has(device);

export function yieldLoad(device) {
  if (!loads.has(device)) return;
  device.queue.submit([]);
  return new Promise((r) => setTimeout(r, 0));
}

export function renderPipe(device, desc) {
  return loads.has(device)
    ? renderAsync(device, desc).catch(() => device.createRenderPipeline(desc))
    : device.createRenderPipeline(desc);
}
export function computePipe(device, desc) {
  return loads.has(device)
    ? device.createComputePipelineAsync(desc).catch(() => device.createComputePipeline(desc))
    : device.createComputePipeline(desc);
}

export function renderAsync(device, desc) {
  const load = loads.get(device);
  const p = device.createRenderPipelineAsync(desc);
  return load
    ? p.then((pipe) => {
        load.warm.add(pipe, desc);
        return pipe;
      })
    : p;
}

class Warmer {
  constructor(device) {
    this.device = device;
    this.list = [];
    this.views = new Map();
  }
  add(pipe, desc) {
    if (pipe?.slHeld) return;
    if ((desc.multisample?.count ?? 1) !== 1 || desc.depthStencil?.format.includes('stencil')) return;
    if (!this.list.length) setTimeout(() => this.flush(), 0);
    this.list.push({ pipe, desc });
  }
  view(format, slot) {
    const key = format + slot;
    let t = this.views.get(key);
    if (!t)
      this.views.set(
        key,
        (t = this.device.createTexture({
          label: 'warm',
          size: [4, 4],
          format,
          usage: GPUTextureUsage.RENDER_ATTACHMENT,
        })),
      );
    return t.createView();
  }
  flush() {
    if (!this.list.length) return;
    const enc = this.device.createCommandEncoder({ label: 'warm' });
    const groups = new Map();
    for (const { pipe, desc } of this.list) {
      const formats = desc.fragment ? [...desc.fragment.targets].map((t) => (t ? t.format : null)) : [];
      const depth = desc.depthStencil?.format;
      const key = formats.join() + '|' + depth;
      if (!groups.has(key)) groups.set(key, { formats, depth, pipes: [] });
      groups.get(key).pipes.push(pipe);
    }
    this.list = [];
    for (const { formats, depth, pipes } of groups.values()) {
      if (!depth && !formats.some(Boolean)) continue;
      const att = {
        colorAttachments: formats.map((f, i) => f && { view: this.view(f, i), loadOp: 'clear', storeOp: 'discard' }),
      };
      if (depth) {
        att.depthStencilAttachment = {
          view: this.view(depth, 'd'),
          depthLoadOp: 'clear',
          depthStoreOp: 'discard',
          depthClearValue: 0,
        };
      }
      const pass = enc.beginRenderPass(att);
      for (const p of pipes) pass.setPipeline(p);
      pass.end();
    }
    this.device.queue.submit([enc.finish()]);
  }
  dispose() {
    this.flush();
    for (const t of this.views.values()) t.destroy();
    this.views.clear();
  }
}

function track(device, p) {
  const load = loads.get(device);
  if (load) {
    p.catch(() => {});
    load.push(p);
  }
  return p;
}

export function whenReady(device, pipes, fn) {
  if (!loads.has(device) && !pipes.some((p) => p instanceof Promise)) return fn(...pipes);
  return track(
    device,
    Promise.all(pipes).then((r) => fn(...r)),
  );
}

export function detach(device, fn) {
  const p = fn();
  if (!loads.has(device)) return p;
  track(device, p);
}

export async function settleLoad(device) {
  const load = loads.get(device) || [];
  while (load.length) await Promise.all(load.splice(0));
}
export async function endLoad(device) {
  try {
    await settleLoad(device);
    loads.get(device)?.warm.dispose();
  } finally {
    loads.delete(device);
  }
}

export function keep(device, obj, key, pipe) {
  if (!(pipe instanceof Promise)) {
    obj[key] = pipe;
    return;
  }
  return track(
    device,
    pipe.then((p) => {
      obj[key] = p;
    }),
  );
}
export const renderInto = (device, obj, key, desc) => keep(device, obj, key, renderPipe(device, desc));
export const computeInto = (device, obj, key, desc) => keep(device, obj, key, computePipe(device, desc));
