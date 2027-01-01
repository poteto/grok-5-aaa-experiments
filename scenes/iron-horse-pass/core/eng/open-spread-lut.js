//
//
import { groundLayers, groundWGSL, groundBake, GROUND_N, GROUND_GROUPS, groundHeights } from './open-speed-ground.js';
export const LUT_BINDING = 70;
const N = 64,
  NY = 32,
  TY = NY + groundLayers(2 * N, N);
const BOX = [
  { c: [-100, -150], h: 1100, y0: -260, y1: 500 },
  { c: [-500, -1500], h: 9000, y0: -400, y1: 3200 },
];
const f = (v) => (+v).toFixed(1),
  g = (v) => (+v).toExponential(6);
const box = (b, i) =>
  `const OWL${i} = vec4f(${f(b.c[0] - b.h)}, ${f(b.y0)}, ${f(b.c[1] - b.h)}, 0.0); const OWS${i} = vec3f(${g(1 / (2 * b.h))}, ${g(1 / (b.y1 - b.y0))}, ${g(1 / (2 * b.h))});`;
const HEAD = `${box(BOX[0], 0)} ${box(BOX[1], 1)}\nconst OWN = vec3f(${f(N)}, ${f(NY)}, ${f(N)});\n`;

export const LUT_WGSL =
  `${HEAD}@group(0) @binding(${LUT_BINDING}) var owLut: texture_3d<f32>;
fn owLutAt(u: vec3f, k: f32) -> vec3f { let c = clamp(u, vec3f(0.0), vec3f(1.0)) * (OWN - 1.0) + 0.5; return textureSampleLevel(owLut, sLin, vec3f((c.x + k * OWN.x) / (2.0 * OWN.x), c.y / ${TY}.0, c.z / OWN.z), 0.0).xyz; }
// offset from a drawn point back to where it came from
fn owLutOff(q: vec3f) -> vec3f {
  let u = (q - OWL0.xyz) * OWS0; let e = min(min(u.x, 1.0 - u.x), min(u.z, 1.0 - u.z));
  let w = smoothstep(0.0, 0.06, e) * step(u.y, 1.0) * step(0.0, u.y);
  if (w >= 1.0) { return owLutAt(u, 0.0); }
  let far = owLutAt((q - OWL1.xyz) * OWS1, 1.0);
  if (w <= 0.0) { return far; }
  return mix(far, owLutAt(u, 0.0), w);
}
` + groundWGSL(2 * N, NY, N);

const NH = 128,
  GROW = 1.15;
export function makeLut(dev, fieldWGSL, fill) {
  const tex = dev.createTexture({
    label: 'open-lut',
    size: [2 * N, TY, N],
    dimension: '3d',
    format: 'rgba16float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
  });
  const view = tex.createView({ dimension: '3d' });
  const ub = dev.createBuffer({ size: 96, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const hb = dev.createBuffer({
    size: (2 * NH * NH + GROUND_N) * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const code =
    `struct OwF { envP: array<vec4f, 6> }; @group(0) @binding(0) var<uniform> frame: OwF;
@group(0) @binding(1) var owOut: texture_storage_3d<rgba16float, write>;
@group(0) @binding(2) var<storage, read> owH: array<f32>;
${fieldWGSL}
${HEAD}
const NH = ${NH};
fn owGround(p: vec2f, k: u32) -> f32 {
  let lo = select(OWL0.xz, OWL1.xz, k == 1u); let sc = select(OWS0.xz, OWS1.xz, k == 1u);
  let u = clamp(((p - lo) * sc - 0.5) / ${GROW} + 0.5, vec2f(0.0), vec2f(1.0)) * f32(NH - 1);
  let i = min(vec2i(u), vec2i(NH - 2)); let w = u - vec2f(i); let n = i32(k) * NH * NH + i.y * NH + i.x;
  return mix(mix(owH[n], owH[n + 1], w.x), mix(owH[n + NH], owH[n + NH + 1], w.x), w.y);
}
// Where relief was pressed flat the field has no single inverse in height, so each column is solved from its
// ground outward and never strays far from it.
@compute @workgroup_size(8, 1, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let k = id.x / ${N}u; let u = vec3f(vec3u(id.x % ${N}u, 0u, id.z)) / (OWN - 1.0);
  let q0 = select(OWL0.xyz + u / OWS0, OWL1.xyz + u / OWS1, k == 1u);
  let sy = select(OWS0.y, OWS1.y, k == 1u);
  var p = q0.xz;
  for (var i = 0; i < 14; i++) {
    let o = owMove(vec3f(p.x, owGround(p, k), p.y));
    let r = p + o.xz - q0.xz;
    p -= r * 0.65;
    if (dot(r, r) < 0.01) { break; }
  }
  let h = owGround(p, k);
  let g = h + owMove(vec3f(p.x, h, p.y)).y;
  let st = select(6.0, 40.0, k == 1u);
  for (var j = 0u; j < ${NY}u; j++) {
    let q = vec3f(q0.x, q0.y + f32(j) / (OWN.y - 1.0) / sy, q0.z);
    let dy = q.y - g; let ad = abs(dy); let sg = select(-1.0, 1.0, dy >= 0.0);
    let lim = min(ad * 3.0 + st, st * 40.0);
    let ds = max(st, lim / 24.0);
    var a = 0.0; var da = 0.0; var y = -1.0;
    for (var i = 1; i <= 24; i++) {
      let b = f32(i) * ds; let yy = h + sg * b;
      let db = (yy + owMove(vec3f(p.x, yy, p.y)).y - g) * sg;
      if (db >= ad) { y = a + (b - a) * saturate((ad - da) / max(db - da, 1e-4)); break; }
      if (db < da) { break; }
      a = b; da = db;
    }
    if (y < 0.0) { y = a + (ad - da); }
    textureStore(owOut, vec3i(i32(id.x), i32(j), i32(id.z)), vec4f(vec3f(p.x, h + sg * y, p.y) - q, 1.0));
  }
}` + groundBake(2 * N, NY, N, 2 * NH * NH);
  const mod = dev.createShaderModule({ label: 'open-lut', code });
  const lay = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 4, buffer: {} },
      {
        binding: 1,
        visibility: 4,
        storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' },
      },
      { binding: 2, visibility: 4, buffer: { type: 'read-only-storage' } },
    ],
  });
  const pl = dev.createPipelineLayout({ bindGroupLayouts: [lay] });
  const desc = (label, entryPoint) => ({ label, layout: pl, compute: { module: mod, entryPoint } });
  const D0 = desc('open-lut', 'main'),
    D1 = desc('open-ground', 'ground');
  let pipe, gpipe;
  dev.createComputePipelineAsync(D0).then(
    (p) => {
      pipe ||= p;
    },
    () => {},
  );
  dev.createComputePipelineAsync(D1).then(
    (p) => {
      gpipe ||= p;
    },
    () => {},
  );
  const bg = dev.createBindGroup({
    layout: lay,
    entries: [
      { binding: 0, resource: { buffer: ub } },
      { binding: 1, resource: view },
      { binding: 2, resource: { buffer: hb } },
    ],
  });
  const U = new Float32Array(172);
  let sig = '',
    seated = false;
  const update = (T) => {
    if (!seated && T?.heightAt) {
      seated = true;
      sig = '';
      const H = new Float32Array(2 * NH * NH + GROUND_N);
      groundHeights(T, H, 2 * NH * NH);
      BOX.forEach((b, k) => {
        for (let j = 0; j < NH; j++)
          for (let i = 0; i < NH; i++) {
            const v = T.heightAt(
              b.c[0] + (i / (NH - 1) - 0.5) * GROW * 2 * b.h,
              b.c[1] + (j / (NH - 1) - 0.5) * GROW * 2 * b.h,
            );
            H[k * NH * NH + j * NH + i] = Number.isFinite(v) ? v : 0;
          }
      });
      dev.queue.writeBuffer(hb, 0, H);
    }
    fill(U);
    U[148] = 1;
    const s = Array.prototype.join.call(U.subarray(148, 172), ',');
    if (s === sig) return;
    sig = s;
    pipe ||= dev.createComputePipeline(D0);
    if (seated) gpipe ||= dev.createComputePipeline(D1);
    dev.queue.writeBuffer(ub, 0, U, 148, 24);
    const e = dev.createCommandEncoder(),
      p = e.beginComputePass();
    p.setPipeline(pipe);
    p.setBindGroup(0, bg);
    p.dispatchWorkgroups((2 * N) / 8, 1, N / 8);
    if (seated) {
      p.setPipeline(gpipe);
      p.dispatchWorkgroups(GROUND_GROUPS, GROUND_GROUPS);
    }
    p.end();
    dev.queue.submit([e.finish()]);
  };
  return { binding: { binding: LUT_BINDING, layout: { texture: { viewDimension: '3d' } }, resource: view }, update };
}
