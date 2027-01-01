// One real canvas, two hosts. Each host gets a canvas of its own that only holds its size, and a context that
// binds the real GPUCanvasContext to that host's device the moment the host asks for a frame to draw into.
// Binding and drawing happen in the same task, so a read right after renderFrame() sees the new picture.
export function surface(canvas) {
  let ctx = null,
    bound = null;
  const real = () => (ctx ||= canvas.getContext('webgpu'));
  const copyable = new WeakMap();
  const bind = (conf) => {
    if (bound === conf) return;
    real().configure(conf);
    bound = conf;
  };
  // The same configuration, open to copies. Used only once a host pre-renders.
  const withCopy = (conf) => {
    let c = copyable.get(conf);
    if (!c) copyable.set(conf, (c = { ...conf, usage: (conf.usage || 0x10) | 0x02 }));
    return c;
  };
  return {
    /** For host adapters that bring their own pictures. */
    present: {
      context: () => {
        bound = null;
        return real();
      },
      bind,
      texture: (conf) => {
        bind(conf);
        return real().getCurrentTexture();
      },
    },
    /** The same, but a picture that arrives after the page moved on goes nowhere. */
    guarded(ok) {
      let sink = null;
      return {
        ...this.present,
        bind: (conf) => {
          if (ok()) bind(conf);
        },
        texture: (conf) => {
          if (ok()) return this.present.texture(conf);
          if (!sink || sink.w !== canvas.width || sink.h !== canvas.height || sink.d !== conf.device) {
            sink?.t.destroy();
            sink = {
              w: canvas.width,
              h: canvas.height,
              d: conf.device,
              t: conf.device.createTexture({
                size: [canvas.width, canvas.height],
                format: conf.format,
                usage: (conf.usage || 0x10) | 0x12,
              }),
            };
          }
          return sink.t;
        },
      };
    },
    /** win: the host's realm. */
    host(win, w, h, onDevice) {
      const el = win.document.createElement('canvas');
      el.width = w;
      el.height = h;
      const H = { el, conf: null, live: false, off: null, device: null };
      const context = {
        canvas: el,
        configure(c) {
          if (bound === H.conf) bound = null;
          H.conf = c;
          H.device = c.device;
          if (H.off) {
            H.off.destroy();
            H.off = null;
          }
          onDevice?.(c.device);
        },
        unconfigure() {
          if (bound && bound === H.conf) {
            real().unconfigure();
            bound = null;
          }
          H.conf = null;
        },
        getConfiguration() {
          return H.conf;
        },
        getCurrentTexture() {
          if (H.live) {
            bind(H.copy ? withCopy(H.conf) : H.conf);
            return real().getCurrentTexture();
          }
          // frames drawn while loading or warming stay off the page
          const W = el.width,
            Hh = el.height;
          if (!H.off || H.off.width !== W || H.off.height !== Hh) {
            H.off?.destroy();
            H.off = H.device.createTexture({
              size: [W, Hh],
              format: H.conf.format,
              usage: (H.conf.usage || 0x10) | 0x11,
              viewFormats: H.conf.viewFormats || [],
            });
          }
          return H.off;
        },
      };
      el.getContext = (k, ...a) =>
        k === 'webgpu' ? context : win.HTMLCanvasElement.prototype.getContext.call(el, k, ...a);
      Object.defineProperty(el, 'clientWidth', { get: () => canvas.clientWidth || el.width });
      Object.defineProperty(el, 'clientHeight', { get: () => canvas.clientHeight || el.height });
      /** Copies the last off-screen frame to the page. */
      H.show = () => {
        if (!H.off) return false;
        H.copy = true;
        bind(withCopy(H.conf));
        const e = H.device.createCommandEncoder();
        e.copyTextureToTexture({ texture: H.off }, { texture: real().getCurrentTexture() }, [
          H.off.width,
          H.off.height,
        ]);
        H.device.queue.submit([e.finish()]);
        return true;
      };
      H.drop = () => {
        H.off?.destroy();
        H.off = null;
      };
      H.idle = () => (H.device ? H.device.queue.onSubmittedWorkDone().catch(() => {}) : Promise.resolve());
      return H;
    },
    size(w, h) {
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
    },
    release() {
      if (ctx && bound)
        try {
          ctx.unconfigure();
        } catch {}
      bound = null;
    },
  };
}
