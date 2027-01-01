import { WINGS } from '../../focus/creature/kit/creature/source.js';
import { fullscreenPipeline, tex, mipGenerator } from '../../../engine/gpu.js';
import { buildForm } from './form.js';
import { coverOf, levels } from './mesh.js';
import { shaders } from './wgsl.js';
import { takeBody } from '../../../fast/cpu/visit.js';

export const LOOK = {
  relief: 2,
  form: 5,
  ao: 0.14,
  aoTrim: 0.02,
  limit: 0.45,
  trim: 0,
  shade: 0.75,
  across: 0.6,
  edge: 0.35,
};

const LOD = { edge: 0.012, err: 0.5, near: 0.0075, fade: [0.016, 0.027], grid: 4 };
export const wingJob = { gw: 1792 / LOD.grid, gh: 1200 / LOD.grid, edge: LOD.edge };

const PACK = `
@group(0) @binding(0) var sm: sampler;
@group(0) @binding(1) var a: texture_2d<f32>;
@group(0) @binding(2) var b: texture_2d<f32>;
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let c = textureLoad(a, vec2i(i.pos.xy), 0); let r = textureSampleLevel(b, sm, vec2f(i.uv.x, fract(i.uv.y * 2.)), 0.);
  return select(vec4f(c.r, r.g, c.b, r.b), vec4f(c.rgb, r.r), i.uv.y < .5);
}`;

export const wants = (engine, list) => {
  const T = engine.options?.tune || {};
  return (
    +T.j8 !== 0 &&
    +T.j8_wing !== 0 &&
    +T.j8_heir !== 0 &&
    +T.j8_heir_wing !== 0 &&
    list.length === 1 &&
    list[0].species === 'swallowtail' &&
    list[0].hero !== false
  );
};

async function heightOf(url, w, h) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('missing wing data');
  const img = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = new OffscreenCanvas(w, h),
    x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, 0, 0, w, h);
  img.close();
  const d = x.getImageData(0, 0, w, h).data,
    o = new Float32Array(w * h);
  for (let i = 0; i < o.length; i++) o[i] = d[i * 4] / 255;
  return o;
}

function repack(d, t1, F) {
  const U = GPUTextureUsage,
    FB = 'rgba8unorm',
    w = t1.width,
    h = t1.height;
  const m = tex(d, F.W, F.H, FB, U.TEXTURE_BINDING | U.COPY_DST);
  d.queue.writeTexture({ texture: m }, F.map, { bytesPerRow: F.W * 4 }, [F.W, F.H]);
  const t = tex(d, w, h, FB, U.RENDER_ATTACHMENT | U.TEXTURE_BINDING, { mips: t1.mipLevelCount, label: 'creature' });
  const pipe = fullscreenPipeline(d, PACK, FB, { label: 'j8wing' }),
    sm = d.createSampler({ minFilter: 'linear', magFilter: 'linear' });
  const bg = d.createBindGroup({
    layout: pipe.getBindGroupLayout(0),
    entries: [sm, t1.createView(), m.createView()].map((resource, binding) => ({ binding, resource })),
  });
  const e = d.createCommandEncoder(),
    p = e.beginRenderPass({
      colorAttachments: [{ view: t.createView({ mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store' }],
    });
  p.setPipeline(pipe);
  p.setBindGroup(0, bg);
  p.draw(3);
  p.end();
  d.queue.submit([e.finish()]);
  mipGenerator(d)(t, FB);
  d.queue.onSubmittedWorkDone().then(() => m.destroy());
  return t;
}

export async function withWing(engine, list, opts, make) {
  const t0 = performance.now(),
    tune = engine.options?.tune || {},
    W = WINGS.swallowtail,
    d = engine.device,
    r = engine.renderer;
  const L = { ...LOOK, ...(opts.look || {}) },
    gw = 1792 / LOD.grid,
    gh = 1200 / LOD.grid;
  let src,
    sh,
    pre = null;
  try {
    sh = shaders(L);
    if (!opts.assets) pre = await takeBody('swallowtail', true);
    const base = opts.assets
      ? new URL(String(opts.assets).replace(/\/?$/, '/'), location.href)
      : new URL('../../../assets/focus/creature/', import.meta.url);
    if (!pre) src = await heightOf(new URL(W.files.data, base), gw, gh);
  } catch (e) {
    return fail(e);
  }
  function fail(e) {
    if (tune.hstrict) throw e;
    console.warn('j8 wing failed: ' + (e?.stack || e));
    (engine.j8 ||= {}).heir_wing = { removed: 0, added: 0, error: String(e) };
    return null;
  }
  let info = null,
    obj = null,
    buf = null,
    mine = null,
    params = null,
    err = null;
  const add = engine.addObject;
  const host = {
    device: d,
    renderer: r,
    options: engine.options,
    addObject: (o) => {
      if (o.name !== 'creature-swallowtail') return add(o);
      let q = o;
      try {
        const tb = performance.now(),
          F = pre ? pre.wing.F : buildForm(src, gw, gh, W, coverOf(o.geometry)),
          M = pre ? pre.wing.M : levels(o.geometry, F.at, LOD.edge);
        mine = repack(d, o.material.tex1, F);
        params = Float32Array.from(o.material.params);
        params[12] = L.relief;
        params[13] = L.form;
        params[14] = L.ao;
        q = {
          ...o,
          geometry: M.geometry,
          dlod: false,
          shade: false,
          material: {
            ...o.material,
            wgsl: sh.frag,
            vertexWgsl: sh.vert,
            shadeWgsl: sh.shade,
            tex1: mine,
            params: [...params],
          },
        };
        info = {
          ranges: M.ranges,
          wing: M.wing,
          body: M.body,
          hair: M.hair,
          err: M.err,
          form: F.stats,
          buildMs: performance.now() - tb,
          addMB: (((M.geometry.position.length - o.geometry.position.length) / 3) * 80 + M.wing[0] * 12) / 1e6,
        };
        buf = o.instances;
        src = null;
      } catch (e) {
        err = e;
        q = o;
      }
      const made = add(q);
      if (q !== o) obj = made;
      return made;
    },
  };
  const C = await make(host, list, { ...opts, j8wing: false, ...(pre ? { made: pre } : {}) });
  if (!obj) {
    fail(err || new Error('no creature object'));
    return C;
  }
  const ctl = { lod: tune.j8_winglod != null ? +tune.j8_winglod : -1, bias: +tune.j8_wingpx || 1, on: 1 };
  const tris = info.ranges.map((q) => q[1] / 3);
  const cut = Math.max(LOD.near, info.err / LOD.err);
  const now = { level: -1, mmPerPx: 0, tris: 0, form: 0 };
  const stats = { ...info, levels: tris, cutMm: cut * 70, now };
  C.stats.tris.swallowtail = tris[0];
  let cam0 = null,
    cur = -1;
  const flush = (cam) => {
    C.flush(cam);
    cam = cam || cam0;
    cam0 = cam;
    if (!obj.visible) {
      now.level = 2;
      now.tris = 0;
      return;
    }
    let pxu = 0.01,
      pxo = 0.01;
    if (cam?.position) {
      const dx = buf[3] - cam.position[0],
        dy = buf[7] - cam.position[1],
        dz = buf[11] - cam.position[2],
        k = (Math.sqrt(dx * dx + dy * dy + dz * dz) * 2 * Math.tan((cam.fovY || 0.7) / 2)) / buf[14];
      pxu = k / 810;
      pxo = k / (r.oh || r.h || 1080);
    }
    const li = ctl.lod >= 0 ? ctl.lod : pxo * ctl.bias < cut ? 0 : 1;
    if (li !== cur) {
      cur = li;
      obj.ibOff = info.ranges[li][0] * 4;
      obj.indexCount = info.ranges[li][1];
    }
    const t = Math.min(1, Math.max(0, (pxu - LOD.fade[0]) / (LOD.fade[1] - LOD.fade[0])));
    buf[15] = (1 - t * t * (3 - 2 * t)) * ctl.on;
    d.queue.writeBuffer(obj.instBuf, 60, buf, 15, 1);
    now.level = li;
    now.mmPerPx = pxo * 70;
    now.tris = tris[li];
    now.form = buf[15];
  };
  const setLook = (o) => {
    Object.assign(L, o);
    params[12] = L.relief;
    params[13] = L.form;
    params[14] = L.ao;
    d.queue.writeBuffer(obj.mbuf, 0, params);
  };
  stats.ms = performance.now() - t0 - C.stats.ms + info.buildMs;
  (engine.j8 ||= {}).heir_wing = { removed: tris[1], added: tris[0], stats };
  return {
    update: C.update,
    flush,
    objects: C.objects,
    stats: C.stats,
    j8: stats,
    ctl,
    look: L,
    setLook,
    dispose() {
      C.dispose();
      mine.destroy();
    },
  };
}
