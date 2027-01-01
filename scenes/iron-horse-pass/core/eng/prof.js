//
//
//
//
const MAXQ = 256;
export class Prof {
  constructor(dev) {
    this.dev = dev;
    this.enabled = false;
    this.perPart = false;
    this.hasGpu = dev.features.has('timestamp-query');
    this.method = this.hasGpu ? 'timestamp' : 'serial';
    this.chain = Promise.resolve();
    this.clear();
    this.inflight = [];
    this.pool = [];
    this.cur = [];
    this.tag = 'other';
    this.next = null;
  }
  clear() {
    this.gpu = {};
    this.cpu = {};
    this.frames = 0;
    this.gframes = 0;
    this.list = [];
    this.over = 0;
  }
  setEnabled(on = true) {
    this.enabled = !!on;
    if (on && this.hasGpu && !this.qs) {
      this.qs = this.dev.createQuerySet({ type: 'timestamp', count: MAXQ });
      this.rb = this.dev.createBuffer({
        size: MAXQ * 8,
        usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
      });
    }
    this.clear();
  }
  get serial() {
    return this.enabled && this.method === 'serial';
  }
  tw(name) {
    if (!this.enabled) return undefined;
    if (this.serial) {
      this.next = name;
      return undefined;
    }
    if (!this.qs || this.cur.length * 2 >= MAXQ) return undefined;
    const i = this.cur.length * 2;
    this.cur.push(name);
    return { querySet: this.qs, beginningOfPassWriteIndex: i, endOfPassWriteIndex: i + 1 };
  }
  addCpu(name, ms) {
    this.cpu[name] = (this.cpu[name] || 0) + ms;
  }
  begin() {
    const d = this.dev;
    if (!this.serial) return d.createCommandEncoder();
    const segs = (this.segs = []);
    this.tag = 'other';
    this.next = null;
    const seg = (name) => {
      let s = segs[segs.length - 1];
      if (!s || s.name !== name) segs.push((s = { name, e: d.createCommandEncoder() }));
      return s.e;
    };
    return new Proxy(
      {},
      {
        get: (_, k) => {
          if (k === 'beginRenderPass' || k === 'beginComputePass')
            return (desc) => {
              const n = this.next || this.tag;
              this.next = null;
              return seg(n)[k](desc);
            };
          if (typeof k !== 'string') return undefined;
          return (...a) => seg(this.tag === 'other' && k.startsWith('copy') ? 'copies' : this.tag)[k](...a);
        },
      },
    );
  }
  end(enc, t, cpuMs) {
    this.frames++;
    const rec = { t, cpuMs: +cpuMs.toFixed(3), gpuMs: null, passes: {} };
    this.list.push(rec);
    this.rec = rec;
    this.names = this.cur;
    this.cur = [];
    this.out = null;
    if (!this.names.length || this.inflight.length > 120) return;
    const n = this.names.length * 2;
    enc.resolveQuerySet(this.qs, 0, n, this.rb, 0);
    this.out =
      this.pool.pop() ||
      this.dev.createBuffer({ size: MAXQ * 8, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    enc.copyBufferToBuffer(this.rb, 0, this.out, 0, n * 8);
  }
  acc(rec, name, ms) {
    this.gpu[name] = (this.gpu[name] || 0) + ms;
    rec.passes[name] = +((rec.passes[name] || 0) + ms).toFixed(3);
    rec.gpuMs = +((rec.gpuMs || 0) + ms).toFixed(3);
  }
  submit(enc) {
    const q = this.dev.queue;
    if (this.serial && this.segs) {
      const segs = this.segs.map((s) => ({ name: s.name, cb: s.e.finish() })),
        rec = this.rec;
      this.segs = null;
      this.chain = this.chain
        .then(async () => {
          await q.onSubmittedWorkDone();
          {
            const a = performance.now();
            q.submit([this.dev.createCommandEncoder().finish()]);
            await q.onSubmittedWorkDone();
            this.over = (this.over || 0) + performance.now() - a;
          }
          for (const s of segs) {
            const a = performance.now();
            q.submit([s.cb]);
            await q.onSubmittedWorkDone();
            this.acc(rec, s.name, performance.now() - a);
          }
          this.gframes++;
        })
        .catch(() => {});
      return;
    }
    q.submit([enc.finish()]);
    if (!this.enabled) return;
    const b = this.out,
      names = this.names,
      rec = this.rec;
    if (!b) return;
    this.out = null;
    const p = b
      .mapAsync(GPUMapMode.READ)
      .then(() => {
        const t = new BigInt64Array(b.getMappedRange());
        for (let i = 0; i < names.length; i++) {
          const ms = Number(t[2 * i + 1] - t[2 * i]) / 1e6;
          if (ms >= 0 && ms < 1000) this.acc(rec, names[i], ms);
        }
        this.gframes++;
        b.unmap();
        this.pool.push(b);
      })
      .catch(() => {})
      .finally(() => {
        this.inflight = this.inflight.filter((x) => x !== p);
      });
    this.inflight.push(p);
  }
  idle() {
    return this.chain;
  }
  async read() {
    await this.chain;
    while (this.inflight.length) await Promise.all(this.inflight);
    const avg = (o, n) =>
      Object.fromEntries(
        Object.entries(o)
          .sort((a, b) => b[1] - a[1])
          .map(([k, v]) => [k, +(v / Math.max(1, n)).toFixed(3)]),
      );
    const r = {
      method: this.method,
      gpuMs: avg(this.gpu, this.gframes),
      cpuMs: avg(this.cpu, this.frames),
      frames: this.frames,
      gpuFrames: this.gframes,
      overheadMs: +(this.over / Math.max(1, this.gframes)).toFixed(3),
      framesMs: this.list,
    };
    this.clear();
    return r;
  }
}
