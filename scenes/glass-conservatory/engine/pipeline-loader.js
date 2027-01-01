const FIELDS = ['pipe', 'shadowPipe', 'folPipe', 'prePipe'];

export function quietly(device, fn) {
  device.pushErrorScope('validation');
  try {
    return fn();
  } finally {
    device.popErrorScope().catch(() => {});
  }
}

export class PipelineLoader {
  constructor(device) {
    this.device = device;
    this.on = false;
    this.pending = new Set();
    this.shared = new Map();
    this.holders = new Set();
    this.slots = [];
    this.beforeFlush = null;
  }
  create(desc, key, fallback, rescue) {
    const d = this.device;
    if (!this.on) return d.createRenderPipeline(desc);
    let job = key && this.shared.get(key);
    if (!job) {
      job = fallback ? quietly(d, () => d.createRenderPipelineAsync(desc)) : d.createRenderPipelineAsync(desc);
      if (key) this.shared.set(key, job);
    }
    const ph = { pending: true, real: null, now: () => d.createRenderPipeline(fallback ? fallback() : desc) };
    const last = (x, e) => {
      if (!rescue || !e?.fastCrashed) return d.createRenderPipeline(x);
      let r;
      try {
        r = rescue(x);
      } catch (err) {
        return d.createRenderPipeline(x);
      }
      return d.createRenderPipelineAsync(r).then(
        (p) => {
          (this.rescued ||= []).push(
            String(desc.label || '')
              .replace(/\s+/g, ' ')
              .slice(0, 40),
          );
          return p;
        },
        () => d.createRenderPipeline(x),
      );
    };
    this._track(
      job
        .then(
          (p) => p,
          (e) => {
            if (!fallback) return last(desc, e);
            const alt = fallback();
            return d.createRenderPipelineAsync(alt).catch((e2) => last(alt, e2));
          },
        )
        .then((p) => {
          ph.real ||= p;
        }),
    );
    return ph;
  }
  _track(job) {
    const done = job.then(() => {
      this.pending.delete(done);
    });
    this.pending.add(done);
  }
  hold(holder) {
    if (this.on) this.holders.add(holder);
    return holder;
  }
  _install() {
    const real = (ph) => (ph.real ||= ph.now());
    for (const h of this.holders) for (const k of FIELDS) if (!h.lazy?.[k] && h[k]?.pending) h[k] = real(h[k]);
    for (const [ph, set] of this.slots) set(real(ph));
    this.holders.clear();
    this.slots = [];
  }
  async flush() {
    this.beforeFlush?.();
    while (this.pending.size) await Promise.all([...this.pending]);
    this._install();
  }
  finish() {
    this.beforeFlush?.();
    this.on = false;
    this.beforeFlush = null;
    this._install();
    this.shared.clear();
  }
}

export function deferPipelines(loader, fn) {
  if (!loader?.on) return fn();
  const d = loader.device,
    undo = [];
  for (const n of ['createRenderPipeline', 'createComputePipeline']) {
    const own = Object.prototype.hasOwnProperty.call(d, n),
      sync = d[n];
    d[n] = (desc) => {
      if (!desc.layout || desc.layout === 'auto') return sync.call(d, desc);
      const ph = { deferred: true, real: null, now: () => sync.call(d, desc) };
      loader._track(
        d[n + 'Async'](desc)
          .catch(ph.now)
          .then((p) => {
            ph.real ||= p;
          }),
      );
      return ph;
    };
    undo.push(() => {
      if (own) d[n] = sync;
      else delete d[n];
    });
  }
  let holders;
  try {
    holders = fn();
  } finally {
    undo.forEach((u) => u());
  }
  for (const h of holders)
    for (const k of Object.keys(h)) {
      const v = h[k];
      if (v?.deferred)
        loader.slots.push([
          v,
          (p) => {
            h[k] = p;
          },
        ]);
      else if (v instanceof Map)
        for (const [mk, mv] of v) if (mv?.deferred) loader.slots.push([mv, (p) => v.set(mk, p)]);
    }
  return holders;
}
