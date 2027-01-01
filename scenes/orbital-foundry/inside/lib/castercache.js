//
//
//

const sizes = new WeakMap();
let tracking = false;
/*                                                                      */
export function trackDepthViews() {
  if (tracking || typeof GPUTexture === 'undefined') return;
  tracking = true;
  const make = GPUTexture.prototype.createView;
  GPUTexture.prototype.createView = function (d) {
    const v = make.call(this, d);
    if (this.format === 'depth32float' && this.sampleCount === 1 && this.mipLevelCount === 1)
      sizes.set(v, [this.width, this.height]);
    return v;
  };
}

const COPY = `@group(0) @binding(0) var t: texture_depth_2d;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0, 1); }
@fragment fn fs(@builtin(position) p: vec4f) -> @builtin(frag_depth) f32 { return textureLoad(t, vec2i(p.xy), 0); }`;

const same = (a, b) => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

export function createCasterCache(device, max = 24) {
  const module = device.createShaderModule({ code: COPY, label: 'caster copy' });
  let pipe = null,
    dead = false;
  const ready = device
    .createRenderPipelineAsync({
      label: 'caster copy',
      layout: 'auto',
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [] },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'always' },
    })
    .then(
      (p) => {
        pipe = p;
      },
      () => {
        dead = true;
      },
    );
  const seen = new WeakMap(),
    live = [];
  const drop = (e) => {
    if (e.tex) {
      e.tex.destroy();
      e.tex = null;
      const i = live.indexOf(e);
      if (i >= 0) live.splice(i, 1);
    }
  };
  //
  const evict = (e) => {
    const t = e.tex;
    e.tex = null;
    live.splice(live.indexOf(e), 1);
    setTimeout(
      () =>
        device.queue.onSubmittedWorkDone().then(
          () => t.destroy(),
          () => {},
        ),
      1000,
    );
  };
  const touch = (e, enc) => {
    e.enc = enc;
    const i = live.indexOf(e);
    if (i >= 0 && i < live.length - 1) {
      live.splice(i, 1);
      live.push(e);
    }
    return e;
  };
  return {
    ready,
    /* 
                                                                      
                                                                                                               
     */
    lookup(view, key, sig, enc = null) {
      if (!pipe || dead) return null;
      const sz = sizes.get(view);
      if (!sz) return null;
      let e = seen.get(view);
      if (!e) {
        seen.set(view, { key: Float64Array.from(key), hits: 0, tex: null });
        return null;
      }
      if (!same(e.key, key)) {
        e.key = Float64Array.from(key);
        e.hits = 0;
        return null;
      }
      e.hits++;
      if (e.tex && same(e.built, key) && same(e.sig, sig)) return touch(e, enc);
      if (e.hits < 2) return null; //
      if (!e.tex) {
        if (live.length >= max) {
          const old = live.find((x) => !enc || x.enc !== enc);
          if (!old) return null;
          evict(old);
        }
        e.tex = device.createTexture({
          label: 'caster cache',
          size: sz,
          format: 'depth32float',
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        });
        e.view = e.tex.createView();
        e.g = device.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: [{ binding: 0, resource: e.view }],
        });
        live.push(e);
      }
      e.built = Float64Array.from(key);
      e.sig = sig;
      e.fresh = true;
      return touch(e, enc);
    },
    copy(pass, e) {
      pass.setPipeline(pipe);
      pass.setBindGroup(0, e.g);
      pass.draw(3);
    },
    clear() {
      for (const e of live.slice()) drop(e);
    },
  };
}
