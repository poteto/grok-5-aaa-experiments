import { fullscreenPipeline, tex, mipGenerator } from '../../../engine/gpu.js';
import { WLIB, wrap, splice, swap, f4 } from './kit.js';
export { WLIB, wrap, splice, swap, f4 };

export function knobsFor(r, slot, name = 'x') {
  const b = slot * 8,
    N = 'srf' + name[0].toUpperCase() + name.slice(1);
  return {
    slot,
    name,
    base: b,
    k: `(1.0 + srfBGet(${b}))`,
    d: (i) => `srfBGet(${b + 1 + i})`,
    wgsl: `\nfn ${N}K() -> f32 { return 1.0 + srfBGet(${b}); }\nfn ${N}D(i: i32) -> f32 { return srfBGet(${b + 1} + i); }\n`,
    get: (i) => r.srfB[b + 1 + i],
    set: (i, v) => r.srfSet(b + 1 + i, v),
  };
}

export function guard(name, l, slot) {
  let K = null;
  const with_ = (c) => ({ ...c, K: (K ||= knobsFor(c.r, slot, name)) });
  const fail = (c, e) => {
    console.error(`surface layer ${name}: ${e?.stack || e}`);
    if (c?.tune?.strict) throw e;
  };
  const o = { textures: (l.textures || []).map((t) => ({ ...t, h: 'b/' + t.h, m: t.m && 'b/' + t.m })) };
  if (l.materials)
    o.materials = async (M, c) => {
      const keep = { ...M };
      try {
        await l.materials(M, with_(c));
      } catch (e) {
        for (const k in M) delete M[k];
        Object.assign(M, keep);
        fail(c, e);
      }
    };
  for (const h of ['prepare', 'late'])
    if (l[h])
      o[h] = async (p, c) => {
        const t0 = performance.now();
        try {
          const out = (await l[h](p, with_(c))) || p;
          if (c.tune?.strict) console.log(`layer ${name} ${h} ${Math.round(performance.now() - t0)} ms`);
          return out;
        } catch (e) {
          fail(c, e);
          return p;
        }
      };
  if (l.object) o.object = (p, ob, e) => l.object(p, ob, e, (K ||= knobsFor(e.srf.r, slot, name)));
  if (l.build)
    o.build = async (c) => {
      try {
        return await l.build(with_(c));
      } catch (e) {
        fail(c, e);
        return null;
      }
    };
  return o;
}

export async function loadTex(d, file, o = {}) {
  const get = async (f) => {
    const r = await fetch(new URL(`../../../assets/focus/surfaces/b/${f}`, import.meta.url));
    if (!r.ok) throw new Error('missing ' + f);
    return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  };
  const [a, b] = await Promise.all([get(file), o.alpha ? get(o.alpha) : null]);
  const U = GPUTextureUsage,
    W = a.width,
    H = a.height,
    F = 'rgba8unorm';
  const up = (bm) => {
    const t = tex(d, W, H, F, U.TEXTURE_BINDING | U.COPY_DST | U.RENDER_ATTACHMENT);
    d.queue.copyExternalImageToTexture({ source: bm }, { texture: t }, [W, H]);
    return t;
  };
  const A = up(a),
    B = b ? up(b) : A;
  const t = tex(d, W, H, F, U.RENDER_ATTACHMENT | U.TEXTURE_BINDING | U.COPY_SRC, {
    mips: o.mips === false ? 1 : Math.floor(Math.log2(Math.max(W, H))) + 1,
    label: file,
  });
  const pipe = fullscreenPipeline(
    d,
    `@group(0) @binding(0) var a: texture_2d<f32>; @group(0) @binding(1) var b: texture_2d<f32>;
@fragment fn fs(i: FSOut) -> @location(0) vec4f { let p = vec2i(i.pos.xy); var c = textureLoad(a, p, 0); let m = textureLoad(b, p, 0).r;
  ${o.srgb ? 'c = vec4f(select(pow((c.rgb + 0.055) / 1.055, vec3f(2.4)), c.rgb / 12.92, c.rgb <= vec3f(0.04045)), c.a);' : ''}
  return vec4f(c.rgb, ${b ? 'm' : 'c.a + m * 0.0'});
}`,
    F,
    { label: 'srfLoad' },
  );
  const bg = d.createBindGroup({
    layout: pipe.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: A.createView() },
      { binding: 1, resource: B.createView() },
    ],
  });
  const e = d.createCommandEncoder();
  const p = e.beginRenderPass({
    colorAttachments: [{ view: t.createView({ mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store' }],
  });
  p.setPipeline(pipe);
  p.setBindGroup(0, bg);
  p.draw(3);
  p.end();
  d.queue.submit([e.finish()]);
  if (o.mips !== false) mipGenerator(d)(t, F);
  d.queue.onSubmittedWorkDone().then(() => {
    A.destroy();
    if (b) {
      B.destroy();
      b.close();
    }
    a.close();
  });
  return t;
}

export function dataTex(d, w, h, data, format = 'rgba8unorm', mips = false) {
  const U = GPUTextureUsage,
    bpp = format === 'rgba32float' ? 16 : format === 'rgba16float' ? 8 : 4;
  const t = tex(d, w, h, format, U.TEXTURE_BINDING | U.COPY_DST | U.RENDER_ATTACHMENT, {
    mips: mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1,
  });
  d.queue.writeTexture({ texture: t }, data, { bytesPerRow: w * bpp }, [w, h]);
  if (mips) mipGenerator(d)(t, format);
  return t;
}

export const BLIB = /* wgsl */ `
fn srfAdd(s: ptr<function, Surface>, shadow: f32, ind: f32, sp: f32) {
  if ((*s).aux.w == 2.0) { (*s).aux = vec4f(max((*s).aux.x, shadow), (*s).aux.y + ind, (*s).aux.z + sp, 2.0); }
  else if ((*s).aux.w == 0.0) { (*s).aux = vec4f(shadow, ind, sp, 2.0); }
}
//
fn srfAniso(p: vec2f, l: i32, dx: vec2f, dy: vec2f) -> vec4f {
  let a = length(dx); let b = length(dy); let ax = select(dy, dx, a > b); let hi = max(a, b); let lo = min(a, b);
  let lod = log2(max(max(hi / 4.0, lo) * 0.8 * 1024.0, 1.0));
  let st = ax * (0.3 * saturate((hi / max(lo, 1e-7) - 1.0) * 0.5));
  return (srfLod(p - st, l, lod) + srfLod(p, l, lod) + srfLod(p + st, l, lod)) / 3.0;
}
//
fn srfParallax(f: SrfF, si: SurfaceIn, layer: i32, size: f32, off: vec2f, depth: f32) -> vec2f {
  let nv = dot(si.v, si.n); if (depth <= 0.0 || nv < 0.05 || f.fp <= 0.0) { return vec2f(0.0); }
  let lod = log2(max(f.fp / size * 1024.0, 1.0));
  let full = -vec2f(dot(si.v, f.T), dot(si.v, f.B)) / max(nv, 0.25) * depth;
  let n = i32(mix(14.0, 6.0, saturate(nv))); let st = 1.0 / f32(n);
  var z = 0.0; var h = 1.0 - srfLod((f.uv + full * -0.5) / size + off, layer, lod).z; var prev = h;
  for (var i = 0; i < 14; i++) { if (i >= n || z >= h) { break; } prev = h - z; z += st; h = 1.0 - srfLod((f.uv + full * (z - 0.5)) / size + off, layer, lod).z; }
  let after = z - h; let t = select(z - st * after / max(after + prev, 1e-4), 0.0, z <= 0.0);
  return full * (t - 0.5);
}
`;

export function wrapB(m, body, help = '', name = 'srf') {
  const add = m?.wgsl && !m.wgsl.includes('fn srfAdd(') ? BLIB : '';
  return wrap(m, body, add + help, name);
}
