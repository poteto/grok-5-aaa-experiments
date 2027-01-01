//
//
//
//
//
//
//

//
const MIP = /* wgsl */ `
@group(0) @binding(0) var a: texture_2d_array<f32>;
@group(0) @binding(1) var b: texture_storage_2d_array<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= textureDimensions(b))) { return; } let p = g.xy * 2u;
  textureStore(b, g.xy, g.z, 0.25 * (textureLoad(a, p, g.z, 0) + textureLoad(a, p + vec2u(1, 0), g.z, 0) + textureLoad(a, p + vec2u(0, 1), g.z, 0) + textureLoad(a, p + vec2u(1, 1), g.z, 0)));
}`;

export const TEX_MAX = 512; //

const pipes = new WeakMap();
let waiting = [],
  host = null,
  on = true,
  cfg = { tex: 0, ao: false };
export const texStats = { layers: 0, skipped: 0, ms: 0, shared: false, canvas: 0, savedMB: 0, tex: '', car: '' };
export const par = (ctx, k, d) => {
  const v = ctx?.param ? +ctx.param(k, d) : d;
  return Number.isFinite(v) ? v : d;
};
export const loadOn = (ctx) => par(ctx, 'huload', 1) > 0;
export const bytesOf = (w, h, l, n) => {
  let s = 0;
  for (let m = 0; m < n; m++) s += Math.max(1, w >> m) * Math.max(1, h >> m) * l * 4;
  return s;
};
let savedB = 0;
export const saved = (b) => {
  savedB += b;
  texStats.savedMB = Math.round(savedB / 1e5) / 10;
};

/*                                          */
export function mipPipe(dev) {
  let p = pipes.get(dev);
  if (!p) {
    p = dev.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: dev.createShaderModule({ code: MIP }), entryPoint: 'main' },
    });
    p.catch(() => {});
    pipes.set(dev, p);
  }
  return p;
}
/*                                                             */
export function holdLoad(p) {
  const q = Promise.resolve(p).catch((e) => console.warn('train: haul load', e?.message || e));
  if (host) host.push(q);
  else waiting.push(q);
  return q;
}
export function attach(ctx) {
  host = ctx?.engine?.pending || null;
  on = loadOn(ctx) && par(ctx, 'huload.mips', 1) > 0;
  const whole = !on || ctx?.quality === 'ref' || par(ctx, 'hulive', 0) > 0;
  cfg = { tex: whole ? 0 : par(ctx, 'huload.tex', TEX_MAX), ao: !whole && par(ctx, 'huload.ao', 1) > 0 };
  route?.(null, null);
  savedB = 0;
  texStats.savedMB = 0;
  texStats.tex = texStats.car = '';
  if (host) {
    for (const q of waiting) host.push(q);
    waiting = [];
  }
}
export const settings = () => cfg;

/*                                                                                                */
export function shareMips(ctx, make, dev) {
  attach(ctx);
  if (!on) return make(dev);
  let found;
  const got = new Promise((r) => (found = r));
  const mods = new WeakSet();
  const view = new Proxy(dev, {
    get(o, k) {
      if (k === 'createShaderModule')
        return (d) => {
          const m = o.createShaderModule(d);
          if (d?.code === MIP) mods.add(m);
          return m;
        };
      if (k === 'createComputePipelineAsync')
        return (d) => {
          const p = o.createComputePipelineAsync(d);
          if (d?.layout === 'auto' && mods.has(d.compute?.module) && !d.compute.constants) {
            texStats.shared = true;
            found(p);
          }
          return p;
        };
      const v = o[k];
      return typeof v === 'function' ? v.bind(o) : v;
    },
  });
  const own = () =>
    dev.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: dev.createShaderModule({ code: MIP }), entryPoint: 'main' },
    });
  const p = got.then((x) => x || own()).catch(own);
  p.catch(() => {});
  pipes.set(dev, p);
  const r = make(view);
  //
  Promise.resolve(r).then(
    () => found(null),
    () => found(null),
  );
  return r;
}

const USAGE = () =>
  GPUTextureUsage.TEXTURE_BINDING |
  GPUTextureUsage.COPY_DST |
  GPUTextureUsage.RENDER_ATTACHMENT |
  GPUTextureUsage.STORAGE_BINDING;
export const levelsOf = (w, h, maxL = 99) => Math.max(1, Math.min(maxL, Math.floor(Math.log2(Math.max(w, h))) + 1));
export const mipTexture = (dev, w, h, layers, n, more = 0) =>
  dev.createTexture({ size: [w, h, layers], format: 'rgba8unorm', mipLevelCount: n, usage: USAGE() | more });
const view = (t, m, l0 = 0, count = 1) =>
  t.createView({
    dimension: '2d-array',
    baseMipLevel: m,
    mipLevelCount: 1,
    baseArrayLayer: l0,
    arrayLayerCount: count,
  });

function halver(dev, mp) {
  const lay = mp.getBindGroupLayout(0),
    e = dev.createCommandEncoder();
  let c = null;
  const H = {
    step(a, b, w, h, count) {
      if (!c) {
        c = e.beginComputePass();
        c.setPipeline(mp);
      }
      c.setBindGroup(
        0,
        dev.createBindGroup({
          layout: lay,
          entries: [
            { binding: 0, resource: a },
            { binding: 1, resource: b },
          ],
        }),
      );
      c.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8), count);
    },
    chain(t, l0, count) {
      let prev = view(t, 0, l0, count);
      for (let m = 1; m < t.mipLevelCount; m++) {
        const next = view(t, m, l0, count);
        H.step(prev, next, Math.max(1, t.width >> m), Math.max(1, t.height >> m), count);
        prev = next;
      }
    },
    copy(a, b, size) {
      if (c) {
        c.end();
        c = null;
      }
      e.copyTextureToTexture(a, b, size);
    },
    done() {
      if (c) c.end();
      c = null;
      dev.queue.submit([e.finish()]);
    },
  };
  return H;
}

/*                                                         */
export function buildMips(dev, tex, l0 = 0, count = tex.depthOrArrayLayers) {
  if (tex.mipLevelCount < 2) return Promise.resolve();
  return holdLoad(
    mipPipe(dev).then((mp) => {
      const H = halver(dev, mp);
      H.chain(tex, l0, count);
      H.done();
    }),
  );
}

/* 
                                                                                    
                                                                                                     
                                                                                                                  
 */
export function fill(dev, tex, jobs, k = 0, after = null) {
  const put = (t, j, origin) =>
    dev.queue.copyExternalImageToTexture(
      { source: j.im, origin: j.from || [0, 0] },
      { texture: t, mipLevel: 0, origin },
      j.size || [j.im.width, j.im.height],
    );
  if (!k) {
    for (const j of jobs) {
      put(tex, j, j.at);
      j.im.close?.();
      texStats.layers++;
    }
    return buildMips(dev, tex);
  }
  const [w, h] = jobs[0].size || [jobs[0].im.width, jobs[0].im.height],
    B = Math.min(4, jobs.length);
  return holdLoad(
    mipPipe(dev).then(
      (mp) => {
        const S = [];
        for (let s = 0; s <= k; s++)
          S.push(mipTexture(dev, w >> s, h >> s, B, 1, s === k ? GPUTextureUsage.COPY_SRC : 0));
        const W = w >> k,
          Ht = h >> k,
          direct = W === tex.width && Ht === tex.height;
        for (let i = 0; i < jobs.length; i += B) {
          const part = jobs.slice(i, i + B),
            n = part.length,
            H = halver(dev, mp);
          part.forEach((j, q) => {
            put(S[0], j, [0, 0, q]);
            j.im.close?.();
            texStats.layers++;
          });
          for (let s = 1; s <= k; s++) {
            const run = direct && s === k && part.every((j, q) => j.at[2] === part[0].at[2] + q);
            H.step(
              view(S[s - 1], 0, 0, n),
              run ? view(tex, 0, part[0].at[2], n) : view(S[s], 0, 0, n),
              w >> s,
              h >> s,
              n,
            );
            if (s === k && !run)
              part.forEach((j, q) =>
                H.copy({ texture: S[s], origin: [0, 0, q] }, { texture: tex, origin: j.at }, [W, Ht, 1]),
              );
          }
          H.done();
        }
        const H = halver(dev, mp);
        after?.(H);
        H.chain(tex, 0, tex.depthOrArrayLayers);
        H.done();
        for (const s of S) s.destroy();
      },
      (e) => {
        for (const j of jobs) j.im.close?.();
        throw e;
      },
    ),
  );
}

function canvasTexture(dev, imgs, maxL) {
  const first = imgs.find(Boolean),
    w = first.width,
    h = first.height,
    n = levelsOf(w, h, maxL);
  const tex = dev.createTexture({
    size: [w, h, imgs.length],
    format: 'rgba8unorm',
    mipLevelCount: n,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  const chain = [];
  for (let m = 1, W = w, H = h; m < n; m++) {
    W = Math.max(1, W >> 1);
    H = Math.max(1, H >> 1);
    const c = new OffscreenCanvas(W, H),
      x = c.getContext('2d');
    x.imageSmoothingQuality = 'high';
    chain.push([c, x, W, H]);
  }
  imgs.forEach((im, k) => {
    if (!im) return;
    dev.queue.copyExternalImageToTexture({ source: im }, { texture: tex, mipLevel: 0, origin: [0, 0, k] }, [w, h]);
    let src = im;
    chain.forEach(([c, x, W, H], m) => {
      x.drawImage(src, 0, 0, W, H);
      dev.queue.copyExternalImageToTexture({ source: c }, { texture: tex, mipLevel: m + 1, origin: [0, 0, k] }, [W, H]);
      src = c;
    });
    im.close?.();
  });
  texStats.canvas++;
  return tex;
}

/*                                   */
export function loadWhole(dev, imgs, maxL = 99) {
  if (!on) return canvasTexture(dev, imgs, maxL);
  const t0 = performance.now(),
    w = imgs[0].width,
    h = imgs[0].height;
  const tex = mipTexture(dev, w, h, imgs.length, levelsOf(w, h, maxL));
  fill(
    dev,
    tex,
    imgs.map((im, i) => ({ im, at: [0, 0, i] })),
  );
  texStats.ms += performance.now() - t0;
  return tex;
}
/*                                           */
export function loadLess(dev, imgs, k, maxL = 99) {
  if (k <= 0) return loadWhole(dev, imgs, maxL);
  const t0 = performance.now(),
    w = imgs[0].width,
    h = imgs[0].height,
    n0 = levelsOf(w, h, maxL);
  const W = w >> k,
    H = h >> k,
    n = levelsOf(W, H, Math.max(1, n0 - k));
  const tex = mipTexture(dev, W, H, imgs.length, n);
  fill(
    dev,
    tex,
    imgs.map((im, i) => ({ im, at: [0, 0, i] })),
    k,
  );
  saved(bytesOf(w, h, imgs.length, n0) - bytesOf(W, H, imgs.length, n));
  texStats.ms += performance.now() - t0;
  return tex;
}

let route = null;
/*                                                       */
export const setRoute = (f) => {
  route = f;
};
/*                                                */
export function loadTexture(dev, imgs, maxL = 99, probe) {
  if (!on) {
    route?.(null, null);
    return canvasTexture(dev, imgs, maxL);
  }
  return (route && route(dev, imgs, maxL, probe)) || loadWhole(dev, imgs, maxL);
}
