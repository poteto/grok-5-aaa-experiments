const fetchBin = async (env, rel) =>
  env.load ? env.load(rel) : (await fetch(new URL(rel, import.meta.url))).arrayBuffer();
export async function loadBin(env, rel) {
  let b = await fetchBin(env, rel);
  if (ArrayBuffer.isView(b)) b = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  const h = new Uint8Array(b, 0, 2);
  return h[0] === 0x1f && h[1] === 0x8b
    ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    : b;
}
export async function loadJSON(env, rel) {
  return JSON.parse(new TextDecoder().decode(await loadBin(env, rel)));
}
async function loadImg(env, rel) {
  return createImageBitmap(new Blob([await fetchBin(env, rel)], { type: 'image/webp' }), {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
}

const PACK = /* wgsl */ `
@group(0) @binding(0) var a: texture_2d<f32>;
@group(0) @binding(1) var b: texture_2d<f32>;
@group(0) @binding(2) var c: texture_2d<f32>;
struct VO { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) o: vec2i };
@vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> VO {
  return VO(vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0), vec2i(i32(k % COLSu), i32(k / COLSu)) * TS);
}
struct FO { @location(0) c: vec4f, @location(1) n: vec4f };
@fragment fn fs(i: VO) -> FO {
  let p = vec2i(i.pos.xy) + i.o;
  let C = textureLoad(a, p, 0); let N = textureLoad(b, p, 0); let X = textureLoad(c, p, 0);
  return FO(vec4f(C.rgb, N.b), vec4f(N.rg, X.r, X.g));
}`;
const MIP = /* wgsl */ `
@group(0) @binding(0) var a: texture_2d<f32>;
@group(0) @binding(1) var b: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
struct FO { @location(0) c: vec4f, @location(1) n: vec4f };
@fragment fn fs(@builtin(position) pos: vec4f) -> FO {
  let p = vec2i(pos.xy) * 2; var c = vec3f(0.0); var c0 = vec3f(0.0); var n = vec4f(0.0); var n0 = vec4f(0.0);
  var w = 0.0; var m2 = 0.0;
  for (var k = 0; k < 4; k++) {
    let q = p + vec2i(k & 1, k >> 1); let C = textureLoad(a, q, 0); let N = textureLoad(b, q, 0);
    c += C.rgb * C.a; n += N * C.a; c0 += C.rgb; n0 += N; w += C.a; m2 += dot(N.xy - 0.5, N.xy - 0.5);
  }
  var o: FO;
  if (w > 1e-3) {
    o.c = vec4f(c / w, w * 0.25); o.n = n / w; let d = o.n.xy - 0.5;
    o.n.z = min(1.0, o.n.z + max(0.0, m2 * 0.25 - dot(d, d)) * 2.0);
  }
  else { o.c = vec4f(c0 * 0.25, 0.0); o.n = n0 * 0.25; }
  return o;
}`;

export const loadImages = (env) =>
  Promise.all(['atlas-c.webp', 'atlas-n.webp', 'atlas-x.webp'].map((f) => loadImg(env, f)));
export async function loadAtlas(env, A, imgs) {
  const dev = env.device,
    U = GPUTextureUsage;
  const src = imgs.map((im, i) => {
    const t = dev.createTexture({
      size: [im.width, im.height],
      format: i ? 'rgba8unorm' : 'rgba8unorm-srgb',
      usage: U.TEXTURE_BINDING | U.COPY_DST | U.RENDER_ATTACHMENT,
    });
    dev.queue.copyExternalImageToTexture({ source: im }, { texture: t }, [im.width, im.height]);
    im.close?.();
    return t;
  });
  const n = A.tiles.length,
    mips = Math.log2(A.size) + 1;
  const mk = (format) =>
    dev.createTexture({
      size: [A.size, A.size, n],
      mipLevelCount: mips,
      format,
      usage: U.TEXTURE_BINDING | U.RENDER_ATTACHMENT,
    });
  let C = mk('rgba8unorm-srgb'),
    N = mk('rgba8unorm');
  const targets = [{ format: 'rgba8unorm-srgb' }, { format: 'rgba8unorm' }];
  const pipe = (code) => {
    const m = dev.createShaderModule({ code });
    return dev.createRenderPipelineAsync({ layout: 'auto', vertex: { module: m }, fragment: { module: m, targets } });
  };
  const [pp, mp] = await Promise.all([
    pipe(PACK.replaceAll('COLSu', A.cols + 'u').replace('* TS', '* ' + A.size)),
    pipe(MIP),
  ]);
  const view = (t, l, m) =>
    t.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1, baseMipLevel: m, mipLevelCount: 1 });
  const bg = dev.createBindGroup({
    layout: pp.getBindGroupLayout(0),
    entries: src.map((t, binding) => ({ binding, resource: t.createView() })),
  });
  const att = (v) => ({ view: v, loadOp: 'clear', storeOp: 'store' });
  const enc = dev.createCommandEncoder();
  for (let l = 0; l < n; l++) {
    let p = enc.beginRenderPass({ colorAttachments: [att(view(C, l, 0)), att(view(N, l, 0))] });
    p.setPipeline(pp);
    p.setBindGroup(0, bg);
    p.draw(3, 1, 0, l);
    p.end();
    for (let m = 1; m < mips; m++) {
      const g = dev.createBindGroup({
        layout: mp.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: view(C, l, m - 1) },
          { binding: 1, resource: view(N, l, m - 1) },
        ],
      });
      p = enc.beginRenderPass({ colorAttachments: [att(view(C, l, m)), att(view(N, l, m))] });
      p.setPipeline(mp);
      p.setBindGroup(0, g);
      p.draw(3);
      p.end();
    }
  }
  dev.queue.submit([enc.finish()]);
  dev.queue.onSubmittedWorkDone().then(() => src.forEach((t) => t.destroy()));
  if (dev.vkBC7) {
    C = await dev.vkBC7(C, 1);
    N = await dev.vkBC7(N, 1);
  }
  return { C, N };
}

export function unpack(buf, meta) {
  const B = new Uint8Array(buf),
    n = meta.count,
    out = new ArrayBuffer(n * 64),
    F = new Float32Array(out),
    U = new Uint32Array(out);
  const g = (i, k) => B[k * n + i];
  const sn = (v, bits) => {
    const m = (1 << (bits - 1)) - 1;
    return ((v << 24) >> 24) / m;
  };
  const s8 = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 127) & 255,
    u8 = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255);
  const pk = (a, b, c, d) => (a | (b << 8) | (c << 16) | (d << 24)) >>> 0;
  for (const m of meta.models) {
    const X = m.box;
    for (let i = m.first; i < m.first + m.n; i++) {
      const b = i * 16,
        q = (k) => (g(i, k) | (g(i, k + 1) << 8)) / 65535;
      for (let k = 0; k < 3; k++) F[b + k] = X[k] + q(k * 2) * (X[k + 3] - X[k]);
      F[b + 3] = X[6] + q(6) * (X[7] - X[6]);
      F[b + 4] = q(8) * X[8];
      const mode = g(i, 21) & 7,
        wb = g(i, 32);
      U[b + 5] = pk(s8(sn(g(i, 10), 7)), s8(sn(g(i, 11), 7)), s8(sn(g(i, 12), 7)), s8(sn(g(i, 16), mode ? 8 : 6)));
      U[b + 6] = pk(s8(sn(g(i, 13), 6)), s8(sn(g(i, 14), 6)), s8(sn(g(i, 15), 6)), s8(sn(g(i, 17), 5)));
      U[b + 7] = pk(
        s8(sn(g(i, 18), 5)),
        s8(mode ? 0 : (((wb >> 3) & 15) / 15 - 0.5) / 2),
        s8((wb & 7) / 14),
        s8(sn(g(i, 19), 6)),
      );
      const h = Math.imul(i + 1, 2654435761) >>> 24;
      U[b + 8] = pk(g(i, 20), g(i, 21), h, u8((i - m.first) / m.n));
      const tg = g(i, 25),
        af = g(i, 30);
      U[b + 9] = pk(g(i, 22) * 2, g(i, 23) * 2, g(i, 24) * 2, (tg & 15) * 17);
      U[b + 10] = pk(u8(g(i, 26) / 63), u8(g(i, 27) / 31), u8(g(i, 29) / 63), (tg >> 4) * 17);
      const v = (k) => ((g(i, 33 + (k >> 1)) >> ((k & 1) * 4)) & 15) * 17;
      U[b + 11] = pk(v(0), v(1), v(2), v(3));
      U[b + 12] = pk(v(4), v(5), v(6), v(7));
      U[b + 13] = pk((af & 15) * 17, (af >> 4) * 17, u8(g(i, 31) / 31), u8(g(i, 28) / 31));
    }
  }
  return out;
}
