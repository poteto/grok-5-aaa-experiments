export const mem = { bytes: 0 };
const BPP = { rgba8unorm: 4, r32float: 4, rgba16float: 8, r8unorm: 1, rg8unorm: 2, r16float: 2 };
export function texArr(device, n, layers, format, mips = true, extra = 0) {
  const levels = mips ? Math.floor(Math.log2(n)) + 1 : 1;
  mem.bytes += n * n * layers * BPP[format] * (mips ? 1.333 : 1);
  return device.createTexture({
    size: [n, n, layers],
    format,
    mipLevelCount: levels,
    usage:
      GPUTextureUsage.TEXTURE_BINDING |
      GPUTextureUsage.STORAGE_BINDING |
      GPUTextureUsage.COPY_DST |
      GPUTextureUsage.COPY_SRC |
      extra,
  });
}
export const layerView = (t, l, m = 0) =>
  t.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1, baseMipLevel: m, mipLevelCount: 1 });

const cache = new WeakMap();
function pipe(device, key, code) {
  let c = cache.get(device);
  if (!c) cache.set(device, (c = {}));
  return (
    c[key] ||
    (c[key] = device.createComputePipeline({
      layout: 'auto',
      compute: { module: device.createShaderModule({ code, label: key }), entryPoint: 'main' },
    }))
  );
}

export function warmPipes(device, extra = []) {
  let c = cache.get(device);
  if (!c) cache.set(device, (c = {}));
  const list = [
    ['mipfalse', MIP(false)],
    ['miptrue', MIP(true)],
    ['keep', KEEP],
    ['bakeD', BAKE_D],
    ['bakeG', BAKE_G],
    ['bakeA', BAKE_A],
    ...extra,
  ];
  return Promise.all(
    list.map(([key, code]) =>
      c[key]
        ? null
        : device
            .createComputePipelineAsync({
              layout: 'auto',
              compute: { module: device.createShaderModule({ code, label: key }), entryPoint: 'main' },
            })
            .then(
              (p) => {
                if (!c[key]) c[key] = p;
              },
              () => {},
            ),
    ),
  );
}
export function dispatch(device, enc, key, code, res, w, h, d = 1) {
  const p = pipe(device, key, code);
  const bg = device.createBindGroup({
    layout: p.getBindGroupLayout(0),
    entries: res.map((r, i) => ({ binding: i, resource: r })),
  });
  const pass = enc.beginComputePass();
  pass.setPipeline(p);
  pass.setBindGroup(0, bg);
  pass.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8), d);
  pass.end();
}
export function ubuf(device, arr) {
  const b = device.createBuffer({
    size: Math.max(16, arr.byteLength),
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(b, 0, arr);
  return { buffer: b };
}

const MIP = (sq) => `
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var dst: texture_storage_2d_array<rgba8unorm, write>;
fn dec(c: vec4f) -> vec4f { ${sq ? 'return vec4f(c.rgb * c.rgb, c.a);' : 'return c;'} }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(dst); if (g.x >= n.x || g.y >= n.y) { return; }
  let p = vec2i(g.xy) * 2; let l = i32(g.z);
  var c = (dec(textureLoad(src, p, l, 0)) + dec(textureLoad(src, p + vec2i(1, 0), l, 0)) + dec(textureLoad(src, p + vec2i(0, 1), l, 0)) + dec(textureLoad(src, p + vec2i(1, 1), l, 0))) * 0.25;
  ${sq ? 'c = vec4f(sqrt(c.rgb), c.a);' : ''}
  textureStore(dst, vec2i(g.xy), l, c);
}`;
export function genMips(device, enc, t, sq = false) {
  for (let m = 1; m < t.mipLevelCount; m++) {
    const n = Math.max(1, t.width >> m);
    dispatch(
      device,
      enc,
      'mip' + sq,
      MIP(sq),
      [
        t.createView({ dimension: '2d-array', baseMipLevel: m - 1, mipLevelCount: 1 }),
        t.createView({ dimension: '2d-array', baseMipLevel: m, mipLevelCount: 1 }),
      ],
      n,
      n,
      t.depthOrArrayLayers,
    );
  }
}

const KEEP = `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var src2: texture_2d<f32>;
@group(0) @binding(2) var dst: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = i32(textureDimensions(dst).x); let p = vec2i(g.xy); if (p.x >= n || p.y >= n) { return; }
  let m = i32(textureDimensions(src2).x);
  textureStore(dst, p, vec4f(textureLoad(src, p * i32(textureDimensions(src).x) / n, 0).r, textureLoad(src2, p * m / n, 0).g, 0.0, 1.0));
}`;

const BAKE_D = `
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var dst: texture_storage_2d_array<rgba8unorm, write>;
@group(0) @binding(2) var<storage, read> sun: vec4f;
@group(0) @binding(3) var<storage, read> prm: array<vec4f>;
fn H(p: vec2i, n: i32, l: i32) -> f32 { return textureLoad(src, (p + n * 4) % n, l, 0).r; }
fn enc(g: f32) -> f32 { return 0.5 + 0.5 * g / (1.0 + abs(g)); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = i32(textureDimensions(dst).x); let p = vec2i(g.xy); if (p.x >= n || p.y >= n) { return; }
  let l = i32(g.z); let u = prm[l];
  let s = textureLoad(src, p, l, 0); let h = s.r; let k = u.x;
  let gx = (H(p + vec2i(1, 0), n, l) - H(p - vec2i(1, 0), n, l)) * 0.5 * k;
  let gz = (H(p + vec2i(0, 1), n, l) - H(p - vec2i(0, 1), n, l)) * 0.5 * k;
  let hl = max(length(sun.xz), 1e-3); let sd = sun.xz / hl; let rise = max(sun.y, 0.05) / hl * u.y;
  var vis = 1.0; var d = 1.0;
  for (var i = 0; i < 28; i++) {
    if (d > u.z) { break; }
    let o = H(p + vec2i(round(sd * d)), n, l) - (h + d * rise);
    vis = min(vis, saturate(0.5 - o / (d * rise * 0.25 + 0.01)));
    d = d * 1.15 + 0.7;
  }
  textureStore(dst, p, l, vec4f(enc(gx), enc(gz), s.g, vis));
}`;

const BAKE_G = `
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var dst: texture_storage_2d_array<rgba8unorm, write>;
@group(0) @binding(2) var<storage, read> sun: vec4f;
@group(0) @binding(3) var<storage, read> prm: array<vec4f>;
fn H(p: vec2i, n: i32, l: i32) -> f32 { return textureLoad(src, clamp(p, vec2i(0), vec2i(n - 1)), l, 0).r; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = i32(textureDimensions(dst).x); let p = vec2i(g.xy); if (p.x >= n || p.y >= n) { return; }
  let l = i32(g.z); let u = prm[l]; let cell = u.x;
  let h = H(p, n, l);
  if (h < -3.0) { textureStore(dst, p, l, vec4f(0.5, 0.5, 1.0, 1.0)); return; }
  let gx = (H(p + vec2i(1, 0), n, l) - H(p - vec2i(1, 0), n, l)) / (2.0 * cell);
  let gz = (H(p + vec2i(0, 1), n, l) - H(p - vec2i(0, 1), n, l)) / (2.0 * cell);
  let nn = normalize(vec3f(-gx, 1.0, -gz));
  let hl = max(length(sun.xz), 1e-3); let sd = sun.xz / hl; let rise = max(sun.y, 0.05) / hl;
  var vis = 1.0; var s = 1.0; let h0 = h + cell * 0.3 + 0.01;
  for (var i = 0; i < 32; i++) {
    let dist = s * cell; if (dist > u.y) { break; }
    let q = p + vec2i(round(sd * s));
    if (any(q < vec2i(0)) || any(q >= vec2i(n))) { break; }
    let o = textureLoad(src, q, l, 0).r - (h0 + dist * rise);
    vis = min(vis, saturate(0.5 - o / (dist * 0.06 + cell * 0.5)));
    if (vis <= 0.0) { break; }
    s = s * 1.2 + 0.7;
  }
  var occ = 0.0;
  for (var d = 0; d < 8; d++) {
    let a = f32(d) * 0.7854 + 0.3; let dir = vec2f(cos(a), sin(a)); var m = 0.0; var r = 1.5;
    for (var i = 0; i < 10; i++) {
      if (r * cell > u.z) { break; }
      m = max(m, (H(p + vec2i(round(dir * r)), n, l) - h) / (r * cell)); r *= 1.8;
    }
    occ += m / sqrt(1.0 + m * m);
  }
  textureStore(dst, p, l, vec4f(nn.x * 0.5 + 0.5, nn.z * 0.5 + 0.5, saturate(1.0 - occ / 8.0 * u.w), vis));
}`;

const BAKE_A = `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var src2: texture_2d<f32>;
@group(0) @binding(2) var dst: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(3) var<uniform> u: vec4f;
fn lin(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c < vec3f(0.04045)); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = i32(textureDimensions(dst).x); let p = vec2i(g.xy); if (p.x >= n || p.y >= n) { return; }
  let s = textureLoad(src, p * i32(textureDimensions(src).x) / n, 0); let m = i32(textureDimensions(src2).x);
  let t = textureLoad(src2, p * m / n, 0);
  if (u.x > 0.5) { textureStore(dst, p, vec4f(s.rgb, t.r)); }
  else { textureStore(dst, p, vec4f(sqrt(lin(s.rgb)), t.r)); }
}`;

export async function loadImg(device, url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('missing ' + url);
  const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const t = device.createTexture({
    size: [bmp.width, bmp.height],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  device.queue.copyExternalImageToTexture({ source: bmp }, { texture: t }, [bmp.width, bmp.height]);
  bmp.close();
  return t;
}

export async function fetchJSON(url) {
  return (await fetch(url)).json();
}
export async function fetchDeflated(url) {
  const r = await fetch(url);
  return new Response(r.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
}
const sbuf = (device, arr, extra = 0) => {
  const b = device.createBuffer({
    size: Math.max(16, arr.byteLength),
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | extra,
  });
  device.queue.writeBuffer(b, 0, arr);
  return b;
};
const bind = (device, p, res) =>
  device.createBindGroup({
    layout: p.getBindGroupLayout(0),
    entries: res.map((r, i) => ({ binding: i, resource: r })),
  });

export const watchWGSL = (liveSun) => `
@group(1) @binding(0) var<storage, read_write> baked: vec4f;
@group(1) @binding(1) var<storage, read> want: array<vec4u>;
@group(1) @binding(2) var<storage, read_write> args: array<vec4u>;
@compute @workgroup_size(1) fn watch() {
  let s = normalize(${liveSun});
  let ch = dot(s, baked.xyz) < 0.99995;
  if (ch) { baked = vec4f(s, 0.0); }
  for (var i = 0u; i < arrayLength(&want); i++) { args[i] = select(vec4u(0u), want[i], ch); }
}`;
export function watchLayout(device) {
  const e = (b, type) => ({ binding: b, visibility: GPUShaderStage.COMPUTE, buffer: { type } });
  return device.createBindGroupLayout({ entries: [e(0, 'storage'), e(1, 'read-only-storage'), e(2, 'storage')] });
}

export function makeSunBaker(device, sun) {
  const l = Math.hypot(...sun) || 1;
  const sunBuf = sbuf(device, new Float32Array([sun[0] / l, sun[1] / l, sun[2] / l, 0]));
  const jobs = [],
    owned = [sunBuf];
  const add = (key, code, src, dst, prm, again) => {
    const pb = sbuf(device, new Float32Array(prm.flat()));
    owned.push(pb);
    const p = pipe(device, key, code);
    const bgOf = (s) =>
      bind(device, p, [s.createView({ dimension: '2d-array' }), layerAll(dst, 0), { buffer: sunBuf }, { buffer: pb }]);
    jobs.push({
      p,
      bg: bgOf(src),
      bgOf,
      src,
      again,
      n: [Math.ceil(dst.width / 8), Math.ceil(dst.width / 8), dst.depthOrArrayLayers, 0],
    });
    const mp = pipe(device, 'mipfalse', MIP(false));
    for (let m = 1; m < dst.mipLevelCount; m++) {
      const n = Math.max(1, dst.width >> m);
      jobs.push({
        p: mp,
        bg: bind(device, mp, [layerAll(dst, m - 1), layerAll(dst, m)]),
        n: [Math.ceil(n / 8), Math.ceil(n / 8), dst.depthOrArrayLayers, 0],
      });
    }
  };
  let want, args, wbg;
  const run = (enc, indirect) => {
    const pass = enc.beginComputePass();
    jobs.forEach((j, i) => {
      pass.setPipeline(j.p);
      pass.setBindGroup(0, j.bg);
      if (indirect) pass.dispatchWorkgroupsIndirect(args, i * 16);
      else pass.dispatchWorkgroups(j.n[0], j.n[1], j.n[2]);
    });
    pass.end();
  };
  return {
    sunBuf,
    material: (src, dst, prm, again) => add('bakeD', BAKE_D, src, dst, prm, again),
    release() {
      for (const j of jobs)
        if (j.again && j.src) {
          j.src.destroy();
          j.src = null;
          j.bg = null;
        }
    },
    grid: (src, dst, prm) => add('bakeG', BAKE_G, src, dst, prm),
    custom: (key, code, src, dst, prm, again) => add('c_' + key, code, src, dst, prm, again),
    bake(enc) {
      run(enc, false);
    },
    async setSun(s) {
      const d = s.dir || s,
        l = Math.hypot(d[0], d[1], d[2]) || 1;
      const gone = jobs.filter((j) => j.again && !j.src);
      if (gone.length) {
        const made = await Promise.allSettled(gone.map((j) => j.again()));
        const bad = made.find((m) => m.status === 'rejected');
        if (bad) {
          for (const m of made) m.value?.destroy();
          throw bad.reason;
        }
        gone.forEach((j, i) => {
          j.src = made[i].value;
          j.bg = j.bgOf(j.src);
        });
      }
      device.queue.writeBuffer(sunBuf, 0, new Float32Array([d[0] / l, d[1] / l, d[2] / l, 0]));
      const enc = device.createCommandEncoder();
      run(enc, false);
      device.queue.submit([enc.finish()]);
      for (const j of gone) {
        j.src.destroy();
        j.src = null;
        j.bg = null;
      }
      await device.queue.onSubmittedWorkDone();
    },
    watch(enc, pipeline, layout, shared) {
      if (!want) {
        want = sbuf(device, new Uint32Array(jobs.flatMap((j) => j.n)));
        args = sbuf(device, new Uint32Array(jobs.length * 4), GPUBufferUsage.INDIRECT);
        owned.push(want, args);
        wbg = device.createBindGroup({
          layout,
          entries: [sunBuf, want, args].map((b, i) => ({ binding: i, resource: { buffer: b } })),
        });
      }
      const pass = enc.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, shared);
      pass.setBindGroup(1, wbg);
      pass.dispatchWorkgroups(1);
      pass.end();
      run(enc, true);
    },
    dispose() {
      owned.forEach((b) => b.destroy());
    },
  };
}
const layerAll = (t, m) => t.createView({ dimension: '2d-array', baseMipLevel: m, mipLevelCount: 1 });

export async function loadLibrary(device, base, lib, baker, warm) {
  const L = lib.mats.length;
  let tA = texArr(device, lib.albedo, L, 'rgba8unorm');
  const tD = texArr(device, lib.data, L, 'rgba8unorm');
  const kD = texArr(device, lib.data, L, 'rgba8unorm', false);
  const imgs = await Promise.all([
    ...lib.mats.flatMap((m) => [loadImg(device, base + m.name + '_a.jpg'), loadImg(device, base + m.name + '_d.jpg')]),
    loadImg(device, base + 'meso_a.jpg'),
    loadImg(device, base + 'meso_b.jpg'),
  ]);
  await warm;
  const enc = device.createCommandEncoder();
  const prm = (n, size, range, reach, gain) => {
    const texel = size / n;
    return [(range / texel) * gain, texel / range, Math.min(200, reach / texel), 0];
  };
  const P = [];
  lib.mats.forEach((m, i) => {
    const a = imgs[i * 2],
      d = imgs[i * 2 + 1];
    dispatch(
      device,
      enc,
      'bakeA',
      BAKE_A,
      [a.createView(), d.createView(), layerView(tA, i), ubuf(device, new Float32Array(4))],
      lib.albedo,
      lib.albedo,
    );
    dispatch(device, enc, 'keep', KEEP, [d.createView(), d.createView(), layerView(kD, i)], lib.data, lib.data);
    P.push(prm(lib.data, m.size, m.range, Math.min(0.15, m.range * 2.5), m.gain || 1));
  });
  const ma = imgs[L * 2],
    mb = imgs[L * 2 + 1];
  let tS0 = texArr(device, lib.meso.n, 1, 'rgba8unorm');
  const tS1 = texArr(device, lib.meso.n, 1, 'rgba8unorm'),
    kS = texArr(device, lib.meso.n, 1, 'rgba8unorm', false);
  dispatch(
    device,
    enc,
    'bakeA',
    BAKE_A,
    [ma.createView(), mb.createView(), layerView(tS0, 0), ubuf(device, new Float32Array([1, 0, 0, 0]))],
    lib.meso.n,
    lib.meso.n,
  );
  dispatch(device, enc, 'keep', KEEP, [ma.createView(), mb.createView(), layerView(kS, 0)], lib.meso.n, lib.meso.n);
  const again = (n, pairs) => async () => {
    const im = await Promise.all(pairs.flat().map((f) => loadImg(device, base + f)));
    const t = texArr(device, n, pairs.length, 'rgba8unorm', false),
      e = device.createCommandEncoder();
    pairs.forEach((_, i) =>
      dispatch(device, e, 'keep', KEEP, [im[i * 2].createView(), im[i * 2 + 1].createView(), layerView(t, i)], n, n),
    );
    device.queue.submit([e.finish()]);
    im.forEach((x) => x.destroy());
    return t;
  };
  const names = lib.mats.map((m) => [m.name + '_d.jpg', m.name + '_d.jpg']),
    dn = lib.data,
    mn = lib.meso.n;
  baker.material(kD, tD, P, again(dn, names));
  baker.material(
    kS,
    tS1,
    [prm(lib.meso.n, lib.meso.size, lib.meso.range, 0.4, 1)],
    again(mn, [['meso_a.jpg', 'meso_b.jpg']]),
  );
  genMips(device, enc, tA, true);
  genMips(device, enc, tS0);
  device.queue.submit([enc.finish()]);
  if (device.vkBC7) {
    tA = await device.vkBC7(tA, 1);
    tS0 = await device.vkBC7(tS0, 1);
  }
  if (globalThis.__vkL2?.later)
    globalThis.__vkL2.later(device.queue, () => {
      imgs.forEach((t) => t.destroy());
    });
  else {
    await device.queue.onSubmittedWorkDone();
    imgs.forEach((t) => t.destroy());
  }
  return { tA, tD, tS0, tS1, keep: [kD, kS] };
}
