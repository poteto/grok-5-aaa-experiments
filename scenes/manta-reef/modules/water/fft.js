export const fftWGSL = (N) => `
const N: u32 = ${N}u;
const LOGN: u32 = ${Math.log2(N)}u;
const HALF: u32 = ${N / 2}u;
@group(0) @binding(0) var<storage, read> src: array<vec2f>;
@group(0) @binding(1) var<storage, read_write> dst: array<vec2f>;
var<workgroup> buf: array<vec2f, ${2 * N}>;

fn cmul(a: vec2f, b: vec2f) -> vec2f { return vec2f(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }

fn transform(j: u32) {
  var off = 0u;
  var ns = 1u;
  for (var s = 0u; s < LOGN; s++) {
    let k = j & (ns - 1u);
    let a = buf[off + j];
    let ang = 3.14159265358979 * f32(k) / f32(ns);
    let bw = cmul(buf[off + j + HALF], vec2f(cos(ang), sin(ang)));
    let o = (j - k) * 2u + k;
    let nb = N - off;
    buf[nb + o] = a + bw;
    buf[nb + o + ns] = a - bw;
    workgroupBarrier();
    off = nb;
    ns = ns << 1u;
  }
}

fn result(i: u32) -> vec2f { return buf[select(0u, N, (LOGN & 1u) == 1u) + i]; }

//
@compute @workgroup_size(${N / 2}, 1, 1)
fn main(@builtin(local_invocation_id) l: vec3u, @builtin(workgroup_id) wg: vec3u) {
  let base = wg.y * N * N;
  let j = l.x;
  buf[j] = src[base + wg.x * N + j]; buf[j + HALF] = src[base + wg.x * N + j + HALF];
  workgroupBarrier();
  transform(j);
  dst[base + j * N + wg.x] = result(j); dst[base + (j + HALF) * N + wg.x] = result(j + HALF);
}
`;

const FFT_PIPES = new WeakMap();
export function createFFT(device, N, layers, bufA, bufB) {
  let cache = FFT_PIPES.get(device);
  if (!cache) FFT_PIPES.set(device, (cache = {}));
  if (!cache[N]) {
    const mod = device.createShaderModule({ code: fftWGSL(N), label: 'water.fft' + N });
    const bgl = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      ],
    });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [bgl] });
    cache[N] = {
      bgl,
      pipe: device.createComputePipeline({ label: 'water.fft', layout, compute: { module: mod, entryPoint: 'main' } }),
    };
  }
  const { bgl, pipe } = cache[N];
  const bgAB = device.createBindGroup({
    layout: bgl,
    entries: [
      { binding: 0, resource: { buffer: bufA } },
      { binding: 1, resource: { buffer: bufB } },
    ],
  });
  const bgBA = device.createBindGroup({
    layout: bgl,
    entries: [
      { binding: 0, resource: { buffer: bufB } },
      { binding: 1, resource: { buffer: bufA } },
    ],
  });
  return {
    run(pass) {
      pass.setPipeline(pipe);
      pass.setBindGroup(0, bgAB);
      pass.dispatchWorkgroups(N, layers);
      pass.setBindGroup(0, bgBA);
      pass.dispatchWorkgroups(N, layers);
    },
  };
}
