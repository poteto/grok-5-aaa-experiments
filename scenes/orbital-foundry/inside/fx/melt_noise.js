//
//
//
export const NOISE_N = 128,
  NOISE_MIPS = 6;

export const NOISE_WGSL = /* wgsl */ `
@group(0) @binding(0) var o: texture_storage_3d<rgba8unorm, write>;
@group(0) @binding(1) var o2: texture_storage_3d<rgba8unorm, write>;
fn h3(c: vec3i, n: i32, s: u32) -> vec3f {
  var v = vec3u(((c % n) + n) % n) * vec3u(1664525u, 22695477u, 2654435761u) + s * 747796405u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3f(v >> vec3u(8u)) / 16777216.0;
}
fn gn(p: vec3f, n: i32, s: u32) -> f32 {
  let q = p * f32(n); let i = vec3i(floor(q)); let f = fract(q); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var a: array<f32, 8>;
  for (var k = 0; k < 8; k++) {
    let c = vec3i(k & 1, (k >> 1) & 1, k >> 2);
    a[k] = dot(normalize(h3(i + c, n, s) * 2.0 - 1.0 + 1e-4), f - vec3f(c));
  }
  return mix(mix(mix(a[0], a[1], u.x), mix(a[2], a[3], u.x), u.y), mix(mix(a[4], a[5], u.x), mix(a[6], a[7], u.x), u.y), u.z);
}
fn cells(p: vec3f, n: i32, s: u32) -> vec2f {
  let q = p * f32(n); let i = vec3i(floor(q)); let f = fract(q);
  var d1 = 9.0; var d2 = 9.0; var id = 0.0;
  for (var k = 0; k < 27; k++) {
    let c = vec3i(k % 3 - 1, (k / 3) % 3 - 1, k / 9 - 1);
    let h = h3(i + c, n, s);
    let r = vec3f(c) + 0.12 + 0.76 * h - f; let d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = fract(dot(h, vec3f(7.13, 3.71, 5.37))); } else if (d < d2) { d2 = d; }
  }
  return vec2f(1.0 - exp(-3.5 * (sqrt(d2) - sqrt(d1))), id); //            
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  let p = (vec3f(g) + 0.5) / ${NOISE_N}.0;
  let a = gn(p, 4, 1u) * 1.5 + gn(p, 8, 2u) * 0.7 + gn(p, 16, 3u) * 0.3;
  let b = gn(p, 5, 4u) * 1.4 + gn(p, 10, 5u) * 0.8 + gn(p, 20, 6u) * 0.3;
  let w = vec3f(gn(p, 6, 7u), gn(p, 6, 8u), gn(p, 6, 9u));
  let w2 = vec3f(gn(p, 16, 17u), gn(p, 16, 18u), gn(p, 16, 19u));
  let c = cells(fract(p + w * 0.035 + w2 * 0.008), 6, 10u);
  let c2 = cells(fract(p + w * 0.04 + w2 * 0.012), 10, 20u);
  let d = gn(p, 12, 11u) * 1.3 + gn(p, 24, 12u) * 0.8 + gn(p, 40, 13u) * 0.45;
  let e = gn(p, 6, 14u) * 1.5 + gn(p, 12, 15u) * 0.7;
  textureStore(o, g, clamp(vec4f(a * 0.85 + 0.5, b * 0.85 + 0.5, c.x, d * 0.8 + 0.5), vec4f(0.0), vec4f(1.0)));
  textureStore(o2, g, clamp(vec4f(c.y, c2.x, c2.y, e * 0.9 + 0.5), vec4f(0.0), vec4f(1.0)));
}`;

export const MIP_WGSL = /* wgsl */ `
@group(0) @binding(0) var src: texture_3d<f32>;
@group(0) @binding(1) var dst: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g >= textureDimensions(dst))) { return; }
  var s = vec4f(0.0);
  for (var k = 0; k < 8; k++) { s += textureLoad(src, vec3i(g) * 2 + vec3i(k & 1, (k >> 1) & 1, k >> 2), 0); }
  textureStore(dst, g, s / 8.0);
}`;

//
//
const MLEV = (() => {
  const L = [];
  let at = 0;
  for (let l = 0; l < NOISE_MIPS; l++) {
    const n = NOISE_N >> l,
      row = Math.max(64, n);
    L.push({ n, row, at });
    at += row * n * n;
  }
  return { L, size: at };
})();
const mipOff = () => `array<u32, ${NOISE_MIPS}>(${MLEV.L.map((q) => q.at * 2 + 'u').join(', ')})`;
const CHAIN_WGSL = NOISE_WGSL.slice(NOISE_WGSL.indexOf('fn h3'))
  .replace(
    '@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {',
    'fn gen(g: vec3u) -> array<vec4f, 2> {',
  )
  .replace(/textureStore\(o, g, (.*)\);\n\s*textureStore\(o2, g, (.*)\);/, 'return array<vec4f, 2>($1, $2);')
  //
  .replace(/for \(var (\w+) = 0; \1 < (\d+);/g, 'for (var $1 = 0; $1 < $2 + min(i32(lv.w), 0) && $1 < $2;');
const joined = /* wgsl */ `
@group(0) @binding(0) var<storage, read_write> B: array<u32>;
@group(0) @binding(1) var<uniform> lv: vec4u;
//                       
${CHAIN_WGSL}
fn cell(l: u32, i: u32, g: vec3u) -> u32 { var o = ${mipOff()}; let n = ${NOISE_N}u >> l; return o[l] + i * max(n, 64u) * n * n + (g.z * n + g.y) * max(n, 64u) + g.x; }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  let l = lv.x; if (g.x >= (${NOISE_N}u >> l)) { return; }
  if (l == 0u) { let r = gen(g); B[cell(0u, 0u, g)] = pack4x8unorm(r[0]); B[cell(0u, 1u, g)] = pack4x8unorm(r[1]); return; }
  for (var i = 0u; i < 2u + min(lv.w, 0u); i++) {
    var s = vec4f(0.0);
    for (var k = 0u; k < 8u + min(lv.w, 0u); k++) { s += unpack4x8unorm(B[cell(l - 1u, i, g * 2u + vec3u(k & 1u, (k >> 1u) & 1u, k >> 2u))]); }
    B[cell(l, i, g)] = pack4x8unorm(s / 8.0);
  }
}`;

//
const SHEET_W = 1024;
const hosted =
  joined.replace(
    /@compute @workgroup_size\(4, 4, 4\) fn main\(@builtin\(global_invocation_id\) g: vec3u\) \{/,
    'fn body(g: vec3u) {',
  ) +
  `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.5, 1.0); }
@fragment fn fs(@builtin(position) q: vec4f) -> @location(0) vec4f {
  let n = ${NOISE_N}u >> lv.x; let k = u32(q.x) + u32(q.y) * ${SHEET_W}u;
  if (k < n * n * n) { body(vec3u(k % n, (k / n) % n, k / (n * n))); }
  return vec4f(0.0);
}`;

//
export async function buildNoise(device, noises) {
  if (CHAIN_WGSL.includes('textureStore') || CHAIN_WGSL.includes('@compute')) return false;
  const Fu = device.fxFuser,
    hp = Fu && (await Fu.host(hosted, 'melt-bake.fs'));
  const pipe =
    hp ||
    (await device.createComputePipelineAsync({
      label: 'melt-noise',
      layout: 'auto',
      compute: { module: device.createShaderModule({ code: joined, label: 'melt-noise' }), entryPoint: 'main' },
    }));
  const U = GPUBufferUsage,
    buf = device.createBuffer({ size: MLEV.size * 8, usage: U.STORAGE | U.COPY_SRC }),
    ub = device.createBuffer({ size: 256 * NOISE_MIPS, usage: U.UNIFORM | U.COPY_DST });
  const u = new Uint32Array(64 * NOISE_MIPS);
  for (let l = 0; l < NOISE_MIPS; l++) u[l * 64] = l;
  device.queue.writeBuffer(ub, 0, u);
  const enc = device.createCommandEncoder(),
    cp = hp ? null : enc.beginComputePass();
  cp?.setPipeline(pipe);
  const sheet =
      hp &&
      device.createTexture({
        size: [SHEET_W, NOISE_N ** 3 / SHEET_W],
        format: 'rgba16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
      }),
    sv = sheet && sheet.createView();
  MLEV.L.forEach(({ n }, l) => {
    const bg = device.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: buf } },
        { binding: 1, resource: { buffer: ub, offset: l * 256, size: 16 } },
      ],
    });
    if (hp) {
      const rp = Fu.encoder(enc).beginRenderPass({
        colorAttachments: [{ view: sv, loadOp: 'clear', storeOp: 'discard' }],
      });
      rp.setScissorRect(0, 0, SHEET_W, Math.ceil(n ** 3 / SHEET_W));
      rp.setPipeline(hp);
      rp.setBindGroup(0, bg);
      rp.draw(3);
      rp.end();
    } else {
      cp.setBindGroup(0, bg);
      const k = Math.ceil(n / 4);
      cp.dispatchWorkgroups(k, k, k);
    }
  });
  cp?.end();
  for (let i = 0; i < 2; i++)
    MLEV.L.forEach(({ n, row, at }, l) =>
      enc.copyBufferToTexture(
        { buffer: buf, offset: (at * 2 + i * row * n * n) * 4, bytesPerRow: row * 4, rowsPerImage: n },
        { texture: noises[i], mipLevel: l },
        [n, n, n],
      ),
    );
  device.queue.submit([enc.finish()]);
  buf.destroy();
  ub.destroy();
  if (sheet) sheet.destroy();
  return true;
}
