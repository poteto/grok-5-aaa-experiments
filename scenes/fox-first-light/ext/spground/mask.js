const N = 128;
export async function landMask(dev, make, group, L) {
  const E = (b) => group.entries.find((e) => e.binding === b)?.resource;
  const ub = E(L.ub),
    tex = E(L.tex);
  if (!ub?.buffer || !tex) return null;
  const code = `struct V { o: vec4f };
@group(0) @binding(0) var<uniform> VP: V; @group(0) @binding(1) var t: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> o: array<f32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let d = vec2f(textureDimensions(t)); let di = vec2i(d) - 1;
  let a = vec2i(floor(vec2f(g.xy) / ${N}.0 * d)) - 1; let b = vec2i(ceil(vec2f(g.xy + 1u) / ${N}.0 * d)) + 1;
  let n = min(b - a, vec2i(24));
  var m = 0.0;
  for (var j = 0; j <= n.y; j++) { for (var i = 0; i <= n.x; i++) {
    let q = a + vec2i(vec2f(f32(i), f32(j)) / vec2f(n) * vec2f(b - a));
    m = max(m, textureLoad(t, clamp(q, vec2i(0), di), 0).x); } }
  o[g.y * ${N}u + g.x] = m;
  if (g.x == 0u && g.y == 0u) { o[${N * N}u] = VP.o.x; }
}`;
  const p = await dev.createComputePipelineAsync({
    layout: 'auto',
    label: 'spgMask',
    compute: { module: make({ code, label: 'spgMask' }), entryPoint: 'main' },
  });
  const bytes = (N * N + 4) * 4;
  const out = dev.createBuffer({ size: bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const rd = dev.createBuffer({ size: bytes, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const bg = dev.createBindGroup({
    layout: p.getBindGroupLayout(0),
    entries: [ub, tex, { buffer: out }].map((resource, binding) => ({ binding, resource })),
  });
  const enc = dev.createCommandEncoder(),
    c = enc.beginComputePass();
  c.setPipeline(p);
  c.setBindGroup(0, bg);
  c.dispatchWorkgroups(N / 8, N / 8);
  c.end();
  enc.copyBufferToBuffer(out, 0, rd, 0, bytes);
  dev.queue.submit([enc.finish()]);
  await rd.mapAsync(GPUMapMode.READ);
  const M = new Float32Array(rd.getMappedRange().slice(0));
  rd.unmap();
  rd.destroy();
  out.destroy();
  return table(M, M[N * N], L);
}

export function cpuMask(G, L) {
  const Q = G?.S?.nearM;
  if (!Q?.m || !G.U || !(Q.n > 1) || Q.m.length !== Q.n * Q.n * 4 || Math.abs(Q.G?.half * 2 - L.size) > 1e-3)
    return null;
  const n = Q.n;
  const C = new Float32Array(N * N);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const v = Q.m[(j * n + i) * 4];
      if (!(v > 0)) continue;
      const c0 = Math.max(0, Math.floor(((i - 1) / n) * N)),
        c1 = Math.min(N - 1, Math.floor(((i + 2) / n) * N));
      const d0 = Math.max(0, Math.floor(((j - 1) / n) * N)),
        d1 = Math.min(N - 1, Math.floor(((j + 2) / n) * N));
      for (let y = d0; y <= d1; y++) for (let x = c0; x <= c1; x++) if (v > C[y * N + x]) C[y * N + x] = v;
    }
  return table(C, G.U[0], L);
}

function table(M, g0, L) {
  const gain = Math.max(1, 2 * g0),
    lim = (L.min * 0.5) / gain;
  const W = N + 1,
    I = new Int32Array(W * W);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++)
      I[(j + 1) * W + i + 1] = (M[j * N + i] > lim ? 1 : 0) + I[j * W + i + 1] + I[(j + 1) * W + i] - I[j * W + i];
  const cell = (v) => Math.max(0, Math.min(N - 1, Math.floor((v / L.size + 0.5) * N)));
  const hit = (x, z, s) => {
    if (Math.max(Math.abs(x), Math.abs(x + s), Math.abs(z), Math.abs(z + s)) > L.seam - 0.1) return true;
    const i0 = cell(x - 0.1),
      i1 = cell(x + s + 0.1) + 1,
      j0 = cell(z - 0.1),
      j1 = cell(z + s + 0.1) + 1;
    return I[j1 * W + i1] - I[j0 * W + i1] - I[j1 * W + i0] + I[j0 * W + i0] > 0;
  };
  hit.gain = gain;
  hit.cells = I[W * W - 1];
  return hit;
}
