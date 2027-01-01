import { vkc, vkcFetch } from './vkc.js';

import { texArr, genMips, dispatch, loadImg, fetchJSON, fetchDeflated, ubuf } from './gpu.js';

const PACK = `
@group(0) @binding(0) var a: texture_2d<f32>;
@group(0) @binding(1) var b: texture_2d<f32>;
@group(0) @binding(2) var dst: texture_storage_2d_array<rgba8unorm, write>;
@group(0) @binding(3) var<uniform> u: vec4f;
fn lin(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c < vec3f(0.04045)); }
fn at(t: texture_2d<f32>, p: vec2i, n: i32) -> vec4f {
  let m = i32(textureDimensions(t).x);
  if (m >= n) { return textureLoad(t, p * m / n, 0); }
  let g = (vec2f(p) + 0.5) * f32(m) / f32(n) - 0.5 + f32(m); let i = vec2i(floor(g)); let f = g - floor(g);
  let i0 = i % m; let i1 = (i + 1) % m;
  return mix(mix(textureLoad(t, i0, 0), textureLoad(t, vec2i(i1.x, i0.y), 0), f.x), mix(textureLoad(t, vec2i(i0.x, i1.y), 0), textureLoad(t, i1, 0), f.x), f.y);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = i32(textureDimensions(dst).x); let p = vec2i(g.xy); if (p.x >= n || p.y >= n) { return; }
  let A = at(a, p, n); let B = at(b, p, n).r; let l = i32(u.y);
  if (u.x < 0.5) { textureStore(dst, p, l, vec4f(sqrt(lin(A.rgb)), B)); }
  else if (u.x < 1.5) { textureStore(dst, p, l, vec4f(A.r, B, 0.0, 1.0)); }
  else {
    textureStore(dst, p, l, vec4f(B, smoothstep(0.88, 0.92, B), smoothstep(0.68, 0.72, B), smoothstep(0.43, 0.47, B)));
  }
}`;

const BAKE = `
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var dst: texture_storage_2d_array<rgba8unorm, write>;
@group(0) @binding(2) var<storage, read> sun: vec4f;
@group(0) @binding(3) var<storage, read> prm: array<vec4f>;
fn H(p: vec2i, n: i32, l: i32) -> f32 { return textureLoad(src, (p + n * 4) % n, l, 0).r; }
fn enc(g: f32) -> f32 { return 0.5 + 0.5 * g / (1.0 + abs(g)); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = i32(textureDimensions(dst).x); let p = vec2i(g.xy); if (p.x >= n || p.y >= n) { return; }
  let l = i32(g.z); let u = prm[l]; let gr = prm[arrayLength(&prm) - 1u].xy;
  let s = textureLoad(src, p, l, 0); let h = s.r; let k = u.x * u.w;
  let gx = (H(p + vec2i(1, 0), n, l) - H(p - vec2i(1, 0), n, l)) * 0.5 * k;
  let gz = (H(p + vec2i(0, 1), n, l) - H(p - vec2i(0, 1), n, l)) * 0.5 * k;
  let L = vec3f(dot(sun.xz, gr), sun.y, dot(sun.xz, vec2f(-gr.y, gr.x)));
  let nn = normalize(vec3f(-gx, 1.0, -gz));
  let nl = max(dot(nn, L), 0.0);
  let hl = max(length(L.xz), 1e-3); let sd = L.xz / hl; let rise = max(L.y, 0.05) / hl * u.y / u.w;
  var vis = 1.0; var d = 1.0;
  if (nl > 0.0) {
    for (var i = 0; i < 32; i++) {
      if (d > u.z) { break; }
      let o = H(p + vec2i(round(sd * d)), n, l) - (h + d * rise + 0.004);
      vis = min(vis, saturate(0.5 - o / (d * rise * 0.12 + 0.006)));
      if (vis <= 0.0) { break; }
      d = d * 1.15 + 0.7;
    }
  }
  textureStore(dst, p, l, vec4f(enc(gx), enc(gz), s.g, saturate(nl * vis / max(L.y, 0.2) * 0.5)));
}`;

export const SCAN_PIPES = [
  ['scanpack', PACK],
  ['c_scan', BAKE],
];

export async function loadScanCPU(base) {
  const meta = await fetchJSON(base + 'scan.json');
  const u = new Uint8Array(await vkcFetch(base + 'scan_land.bin')),
    n = meta.land.cpu;
  for (let r = 0; r < u.length; r += n) for (let i = 1; i < n; i++) u[r + i] = (u[r + i] + u[r + i - 1]) & 255;
  return { ...meta, H: u.subarray(0, n * n), S: u.subarray(n * n) };
}

export async function loadScan(device, base, meta, baker, grain, opt = {}, warm) {
  const names = [
    'slab0',
    'slab1',
    'slab2',
    'slab_h',
    'slab_ao',
    'slab_veg',
    'slab_rank',
    'land',
    'land_h',
    'land_ao',
    'land_soil',
  ];
  const im = Object.fromEntries(
    (await Promise.all(names.map((k) => loadImg(device, `${base}scan_${k}.webp`)))).map((t, i) => [names[i], t]),
  );
  await warm;
  const n = meta.n;
  let tA = texArr(device, n, 5, 'rgba8unorm');
  const tD = texArr(device, n, 2, 'rgba8unorm'),
    keep = texArr(device, n, 2, 'rgba8unorm', false);
  const enc = device.createCommandEncoder();
  const all = (t) => t.createView({ dimension: '2d-array', baseMipLevel: 0, mipLevelCount: 1 });
  const pack = (a, b, dst, mode, l) =>
    dispatch(
      device,
      enc,
      'scanpack',
      PACK,
      [im[a].createView(), im[b].createView(), all(dst), ubuf(device, new Float32Array([mode, l, 0, 0]))],
      n,
      n,
    );
  pack('slab0', 'slab_h', tA, 0, 0);
  pack('slab1', 'slab_veg', tA, 0, 1);
  pack('slab2', 'slab_rank', tA, 0, 2);
  pack('land', 'land_h', tA, 0, 3);
  pack('land_soil', 'land_soil', tA, 2, 4);
  pack('slab_h', 'slab_ao', keep, 1, 0);
  pack('land_h', 'land_ao', keep, 1, 1);
  genMips(device, enc, tA, true);
  device.queue.submit([enc.finish()]);
  if (device.vkBC7) tA = await device.vkBC7(tA, 1);
  const prm = (m, reach, gain) => {
    const t = m.size / n;
    return [m.range / t, t / m.range, reach / t, gain];
  };
  baker.custom(
    'scan',
    BAKE,
    keep,
    tD,
    [
      prm(meta.slab, 0.8, opt.gain ?? 1.3),
      prm(meta.land, 3, opt.landGain ?? 1.1),
      [Math.cos(grain), Math.sin(grain), 0, 0],
    ],
    async () => {
      const im = await Promise.all(
        ['slab_h', 'slab_ao', 'land_h', 'land_ao'].map((k) => loadImg(device, `${base}scan_${k}.webp`)),
      );
      const t = texArr(device, n, 2, 'rgba8unorm', false),
        e = device.createCommandEncoder();
      for (const l of [0, 1])
        dispatch(
          device,
          e,
          'scanpack',
          PACK,
          [
            im[l * 2].createView(),
            im[l * 2 + 1].createView(),
            t.createView({ dimension: '2d-array', baseMipLevel: 0, mipLevelCount: 1 }),
            ubuf(device, new Float32Array([1, l, 0, 0])),
          ],
          n,
          n,
        );
      device.queue.submit([e.finish()]);
      im.forEach((x) => x.destroy());
      return t;
    },
  );
  if (globalThis.__vkL2?.later)
    globalThis.__vkL2.later(device.queue, () => {
      for (const k in im) im[k].destroy();
    });
  else {
    await device.queue.onSubmittedWorkDone();
    for (const k in im) im[k].destroy();
  }
  return {
    tA,
    tD,
    meta,
    dispose() {
      tA.destroy();
      tD.destroy();
      keep.destroy();
    },
  };
}
