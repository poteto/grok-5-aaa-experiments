import { shader, FULLSCREEN_VS, tex } from '../gpu.js';

const U = GPUTextureUsage;

const prep = (ss) => /* wgsl */ `
struct BU { cut: vec4f, a: vec4f, b: vec4f, lim: vec4f };
@group(0) @binding(0) var<uniform> B: BU;
@group(0) @binding(1) var dmap: texture_depth_2d;
struct O { @location(0) c: vec4f, @location(1) m: vec4f };
@fragment fn fs(i: FSOut) -> O {
  let p = vec2i(i.pos.xy) * ${ss};
  let off = dot(B.a.xyz, vec3f(i.uv, 1.0));
  var o: O;
  var sum = vec4f(0.0);
  for (var y = 0; y < ${ss}; y++) { for (var x = 0; x < ${ss}; x++) {
      let d = textureLoad(dmap, p + vec2i(x, y), 0);
      let s = select(d * B.a.w + off, 1000.0, d > 0.99999);
      let dist = max(B.cut - s, vec4f(0.0));
      let c = step(vec4f(s), B.cut);
      o.c += c;
      let e = dist + B.b;
      let f = min(e / (e + 1.0), dist / B.lim + 0.15);
      sum += c * f;
    } }
  o.c /= ${ss * ss}.0;
  o.m = sum / ${ss * ss}.0;
  return o;
}`;

const conv = (N) => /* wgsl */ `
struct KU { r: vec4f, px: vec4f };
@group(0) @binding(0) var<uniform> K: KU;
@group(0) @binding(1) var cT: texture_2d<f32>;
@group(0) @binding(2) var mT: texture_2d<f32>;
const N = ${N};
fn discW(d: f32, r: vec4f) -> vec4f { return saturate((r - d) / 1.2 + 0.5); }
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy - K.px.xy);
  let lim = vec2i(K.px.zw) - 1;
  var c = vec4f(0.0); var m = vec4f(0.0); var n = 0.0;
  for (var y = -N; y <= N; y++) { for (var x = -N; x <= N; x++) {
      let q = clamp(p + vec2i(x, y), vec2i(0), lim);
      let w = discW(length(vec2f(f32(x), f32(y))), vec4f(K.r.y)).x;
      c += w * textureLoad(cT, q, 0); m += w * textureLoad(mT, q, 0); n += w;
    } }
  c /= n; m /= n;
  if (all(c < vec4f(0.0005))) { return vec4f(1.0); }
  if (all(c > vec4f(0.9995))) { return vec4f(0.0); }
  let r0 = mix(vec4f(K.r.x), vec4f(K.r.y), m / max(c, vec4f(1e-5)));
  let r = sqrt(max(r0 * r0 - 1.0, vec4f(0.25)));
  var o = vec4f(0.0); var t = vec4f(0.0);
  for (var y = -N; y <= N; y++) { for (var x = -N; x <= N; x++) {
      let w = discW(length(vec2f(f32(x), f32(y))), r);
      o += w * textureLoad(cT, clamp(p + vec2i(x, y), vec2i(0), lim), 0); t += w;
    } }
  return 1.0 - o / t;
}`;

const DOWN = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@fragment fn fs(i: FSOut) -> @location(0) vec4f { return textureSampleLevel(src, smp, i.uv, 0.0); }`;

const HALF = /* wgsl */ `
@group(0) @binding(0) var<uniform> H: vec4f;
@group(0) @binding(1) var src: texture_depth_2d;
@fragment fn fs(i: FSOut) -> @builtin(frag_depth) f32 {
  return min(textureLoad(src, vec2i(i.pos.xy) * 2, 0) + H.x, 1.0);
}`;

export function makeBaker(device, sampler, loader, ss, reach) {
  const R = {},
    todo = {};
  const frag = (name, code, formats) => {
    const module = shader(device, FULLSCREEN_VS + code, 'ssv-' + name);
    const desc = {
      label: 'ssv-' + name,
      layout: 'auto',
      vertex: { module, entryPoint: 'vsFull' },
      fragment: { module, entryPoint: 'fs', targets: formats.map((format) => ({ format })) },
    };
    todo[name] = desc;
    loader?._track?.(
      device.createRenderPipelineAsync(desc).then(
        (p) => {
          R[name] ||= p;
        },
        () => {},
      ),
    );
  };
  frag('prep', prep(ss), ['rgba8unorm', 'rgba8unorm']);
  frag('conv', conv(reach), ['rgba8unorm']);
  frag('down', DOWN, ['rgba8unorm']);
  {
    const module = shader(device, FULLSCREEN_VS + HALF, 'ssv-half');
    const desc = {
      label: 'ssv-half',
      layout: 'auto',
      vertex: { module, entryPoint: 'vsFull' },
      fragment: { module, entryPoint: 'fs', targets: [] },
      depthStencil: { format: 'depth16unorm', depthWriteEnabled: true, depthCompare: 'less-equal' },
    };
    todo.half = desc;
    loader?._track?.(
      device.createRenderPipelineAsync(desc).then(
        (p) => {
          R.half ||= p;
        },
        () => {},
      ),
    );
  }
  const ensure = () => {
    for (const k in todo) R[k] ||= device.createRenderPipeline(todo[k]);
  };
  const bg = (p, list) =>
    device.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: list.map((resource, binding) => ({ binding, resource })),
    });
  const draw = (enc, p, list, views, rect) => {
    const r = enc.beginRenderPass({
      colorAttachments: [].concat(views).map((view) => ({ view, loadOp: rect ? 'load' : 'clear', storeOp: 'store' })),
    });
    r.setPipeline(p);
    r.setBindGroup(0, bg(p, list));
    if (rect) {
      r.setScissorRect(...rect);
    }
    r.draw(3);
    r.end();
  };
  const mipView = (t, m) => t.createView({ baseMipLevel: m, mipLevelCount: 1 });
  const mip = (enc, p, t) => {
    for (let m = 1; m < t.mipLevelCount; m++) draw(enc, p, [mipView(t, m - 1), sampler], mipView(t, m));
  };
  const ub = (arr, trash) => {
    const b = device.createBuffer({ size: arr.length * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(b, 0, new Float32Array(arr));
    trash.push(b);
    return { buffer: b };
  };
  return {
    half(enc, src, dst, reach, clear, trash) {
      ensure();
      const r = enc.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: {
          view: dst,
          depthClearValue: 1,
          depthLoadOp: clear ? 'clear' : 'load',
          depthStoreOp: 'store',
        },
      });
      r.setPipeline(R.half);
      r.setBindGroup(0, bg(R.half, [ub([reach, 0, 0, 0], trash), src]));
      r.draw(3);
      r.end();
    },
    slices({ fit, P, cuts, evalOff, sOff, out, depthFormat, drawTile }) {
      ensure();
      const d = device,
        { W, H } = fit,
        trash = [];
      const RT = U.RENDER_ATTACHMENT | U.TEXTURE_BINDING;
      const rmax = P.rmax / fit.texel,
        pad = reach + 2;
      const nx = Math.ceil((W * ss) / 4096),
        ny = Math.ceil((H * ss) / 4096);
      const tw = Math.ceil(W / nx),
        th = Math.ceil(H / ny),
        pw = tw + 2 * pad,
        ph = th + 2 * pad;
      const T = (w, h, f) => {
        const t = tex(d, w, h, f, RT);
        trash.push(t);
        return t.createView();
      };
      const dv = T(pw * ss, ph * ss, depthFormat),
        cT = T(pw, ph, 'rgba8unorm'),
        mT = T(pw, ph, 'rgba8unorm');
      const target = mipView(out, 0);
      let enc = d.createCommandEncoder();
      enc
        .beginRenderPass({
          colorAttachments: [{ view: target, loadOp: 'clear', storeOp: 'store', clearValue: [1, 1, 1, 1] }],
        })
        .end();
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const x = i * tw,
            y = j * th,
            w = Math.min(tw, W - x),
            h = Math.min(th, H - y);
          const rect = [x - pad, y - pad, pw, ph];
          drawTile(enc, rect, dv);
          const q = 1 / P.dhalf;
          const so = [
            (sOff[0] * pw) / W,
            (sOff[1] * ph) / H,
            sOff[2] + (sOff[0] * rect[0]) / W + (sOff[1] * rect[1]) / H,
          ];
          draw(
            enc,
            R.prep,
            [
              ub(
                [
                  ...cuts.map((c) => c * q),
                  ...so.map((v) => v * q),
                  fit.range * q,
                  ...evalOff.map((v) => v * q),
                  3 * q,
                  3 * q,
                  3 * q,
                  1e-3,
                ],
                trash,
              ),
              dv,
            ],
            [cT, mT],
          );
          const K = ub([P.rmin / fit.texel, rmax, 0, 0, rect[0], rect[1], pw, ph], trash);
          draw(enc, R.conv, [K, cT, mT], target, [x, y, w, h]);
          d.queue.submit([enc.finish()]);
          enc = d.createCommandEncoder();
        }
      mip(enc, R.down, out);
      d.queue.submit([enc.finish()]);
      for (const t of trash) t.destroy();
    },
  };
}
