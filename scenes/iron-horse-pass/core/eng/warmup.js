export function warmPipelines(dev, active = () => true) {
  const views = new Map();
  const view = (format, sampleCount, slot) => {
    const k = `${format}|${sampleCount}|${slot}`;
    let v = views.get(k);
    if (!v)
      views.set(
        k,
        (v = dev
          .createTexture({ size: [4, 4], format, sampleCount, usage: GPUTextureUsage.RENDER_ATTACHMENT })
          .createView()),
      );
    return v;
  };
  const shape = (d) => ({
    color: Array.from(d.fragment?.targets || [], (t) => (t ? t.format : null)),
    depth: d.depthStencil?.format || null,
    n: d.multisample?.count || 1,
  });
  const bind = (pipe, s) => {
    if (!active()) return;
    dev.pushErrorScope('validation');
    try {
      const e = dev.createCommandEncoder();
      let p;
      if (!s) p = e.beginComputePass();
      else {
        const desc = {
          colorAttachments: s.color.map((f, i) =>
            f ? { view: view(f, s.n, i), loadOp: 'clear', storeOp: 'discard' } : null,
          ),
        };
        if (s.depth) {
          const a = (desc.depthStencilAttachment = { view: view(s.depth, s.n, 'z') });
          if (s.depth.includes('depth'))
            Object.assign(a, { depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' });
          if (s.depth.includes('stencil'))
            Object.assign(a, { stencilClearValue: 0, stencilLoadOp: 'clear', stencilStoreOp: 'discard' });
        }
        p = e.beginRenderPass(desc);
      }
      p.setPipeline(pipe);
      p.end();
      dev.queue.submit([e.finish()]);
    } catch {}
    dev.popErrorScope().catch(() => {});
  };
  for (const [kind, of] of [
    ['Render', shape],
    ['Compute', () => null],
  ]) {
    const sync = `create${kind}Pipeline`,
      async = sync + 'Async';
    const f = dev[sync].bind(dev),
      g = dev[async].bind(dev);
    dev[sync] = (d) => {
      const p = f(d);
      if (active())
        try {
          bind(p, of(d));
        } catch {}
      return p;
    };
    dev[async] = (d) => {
      const r = g(d);
      if (!active()) return r;
      let s;
      try {
        s = of(d);
      } catch {
        return r;
      }
      return r.then((p) => {
        bind(p, s);
        return p;
      });
    };
  }
}
