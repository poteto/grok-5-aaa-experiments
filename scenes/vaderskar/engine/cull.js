const MAX_LODS = 4;
const CULL = /* wgsl */ `
struct vk_CullView {
  planes: array<vec4f, 6>, eye: vec4f, lod: vec4f, info: vec4f, args: array<vec4u, 4>, base: vec4u, misc: vec4f
};
@group(0) @binding(0) var<uniform> V: vk_CullView;
@group(0) @binding(1) var<storage, read> spheres: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> vis: array<u32>;
@group(0) @binding(3) var<storage, read_write> blocks: array<vec4u>;
@group(0) @binding(4) var<storage, read_write> outIdx: array<u32>;
@group(0) @binding(5) var<storage, read_write> args: array<u32>;

fn classify(i: u32) -> u32 {
  let s = spheres[i];
  for (var k = 0; k < 6; k++) { let p = V.planes[k]; if (dot(p.xyz, s.xyz) + p.w < -s.w) { return 4u; } }
  if (s.w < V.misc.x) { return 4u; }
  var d = distance(s.xyz, V.eye.xyz) * V.eye.w;
  if (V.misc.y > 0.0) { d = V.misc.y; }
  if (d > V.info.y || d < V.info.z) { return 4u; }
  let n = u32(V.info.w);
  var l = 0u;
  for (var k = 0u; k < 3u; k++) { if (k + 1u < n && d >= V.lod[k]) { l = k + 1u; } }
  return l;
}
var<workgroup> cnt: array<atomic<u32>, 4>;
var<workgroup> sh: array<vec4u, 256>;

@compute @workgroup_size(256) fn classifyMain(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) li: u32, @builtin(workgroup_id) wg: vec3u) {
  if (li < 4u) { atomicStore(&cnt[li], 0u); }
  workgroupBarrier();
  let i = g.x + wg.y * 65535u * 256u;
  if (i < u32(V.info.x)) { let l = classify(i); vis[i] = l; if (l < 4u) { atomicAdd(&cnt[l], 1u); } }
  workgroupBarrier();
  let b = wg.x + wg.y * 65535u;
  if (li == 0u && b < u32(V.misc.z)) {
    blocks[b] = vec4u(atomicLoad(&cnt[0]), atomicLoad(&cnt[1]), atomicLoad(&cnt[2]), atomicLoad(&cnt[3]));
  }
}

@compute @workgroup_size(256) fn scanMain(@builtin(local_invocation_index) li: u32) {
  let nb = u32(V.misc.z); let per = (nb + 255u) / 256u; let a = li * per; let e = min(a + per, nb);
  var sum = vec4u(0u);
  for (var k = a; k < min(e, a + 4096u); k++) { sum += blocks[k]; }
  sh[li] = sum; workgroupBarrier();
  for (var o = 1u; o < 256u; o <<= 1u) {
    var t = vec4u(0u); if (li >= o) { t = sh[li - o]; }
    workgroupBarrier(); sh[li] += t; workgroupBarrier();
  }
  var run = sh[li] - sum;
  for (var k = a; k < min(e, a + 4096u); k++) { let c = blocks[k]; blocks[k] = run; run += c; }
  if (li < 4u) {
    let o = li * 5u; let A = V.args[li];
    args[o] = A.x; args[o + 1u] = sh[255][li]; args[o + 2u] = A.y; args[o + 3u] = A.z; args[o + 4u] = 0u;
  }
}

@compute @workgroup_size(256) fn scatterMain(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) li: u32, @builtin(workgroup_id) wg: vec3u) {
  let i = g.x + wg.y * 65535u * 256u;
  var l = 4u; if (i < u32(V.info.x)) { l = vis[i]; }
  var one = vec4u(0u); if (l < 4u) { one[l] = 1u; }
  sh[li] = one; workgroupBarrier();
  for (var o = 1u; o < 256u; o <<= 1u) {
    var t = vec4u(0u); if (li >= o) { t = sh[li - o]; }
    workgroupBarrier(); sh[li] += t; workgroupBarrier();
  }
  if (l < 4u) { let b = wg.x + wg.y * 65535u; outIdx[V.base[l] + blocks[b][l] + sh[li][l] - 1u] = i; }
}`;

const CHECK_MAX = 4096;
function mayDraw(F, S, count) {
  const n = F[35],
    all = (1 << n) - 1;
  const ex = F[24],
    ey = F[25],
    ez = F[26],
    zoom = F[27],
    far = F[33],
    near = F[34],
    fixed = F[57];
  let mask = 0;
  for (let i = 0; i < count * 4; i += 4) {
    const x = S[i],
      y = S[i + 1],
      z = S[i + 2],
      r = S[i + 3];
    const m = 0.01 + 1e-4 * (Math.abs(x) + Math.abs(y) + Math.abs(z) + Math.abs(r));
    const d = fixed > 0 ? fixed : Math.hypot(x - ex, y - ey, z - ez) * zoom,
      md = m * Math.max(1, Math.abs(zoom)) + 1e-4 * Math.abs(d);
    if (d > far + md || d < near - md || r < F[56] - m) continue;
    let out = false;
    for (let k = 0; k < 24; k += 4)
      if (F[k] * x + F[k + 1] * y + F[k + 2] * z + F[k + 3] < -r - m - 1e-4 * Math.abs(F[k + 3])) {
        out = true;
        break;
      }
    if (out) continue;
    for (let l = n - 1; l >= 0; l--) {
      const t = l ? F[27 + l] : -Infinity;
      if (d >= t - md) mask |= 1 << l;
      if (d >= t + md) break;
    }
    if (mask === all) break;
  }
  return mask;
}

export async function createCuller(device) {
  const module = device.createShaderModule({ label: 'cull', code: CULL });
  const C = GPUShaderStage.COMPUTE;
  const bgl = device.createBindGroupLayout({
    entries: [0, 1, 2, 3, 4, 5].map((binding) => ({
      binding,
      visibility: C,
      buffer: { type: binding === 0 ? 'uniform' : binding === 1 ? 'read-only-storage' : 'storage' },
    })),
  });
  const layout = device.createPipelineLayout({ bindGroupLayouts: [bgl] });
  const [p1, p2, p3] = await Promise.all(
    ['classifyMain', 'scanMain', 'scatterMain'].map((entryPoint) =>
      device.createComputePipelineAsync({ label: 'cull.' + entryPoint, layout, compute: { module, entryPoint } }),
    ),
  );
  const sets = [];
  const S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
  function create(o) {
    const count = o.spheres.length / 4,
      lods = (o.lods || [{ count: o.vertexCount || o.indexCount || 0 }]).slice(0, MAX_LODS);
    const nb = Math.max(1, Math.ceil(count / 256));
    const mk = (size, usage = S) => device.createBuffer({ size: Math.max(16, Math.ceil(size / 16) * 16), usage });
    const spheres = mk(count * 16);
    if (count)
      device.queue.writeBuffer(spheres, 0, o.spheres instanceof Float32Array ? o.spheres : new Float32Array(o.spheres));
    const vis = mk(count * 4),
      blocks = mk(nb * 16);
    const cap = Math.max(1, Math.min(count, o.capacity || count));
    const stride = Math.ceil(cap / 64) * 64;
    const set = {
      count,
      lods,
      o,
      views: new Map(),
      spheres,
      enabled: true,
      owner: o.owner,
      cpu: !o.external && count && count <= CHECK_MAX ? Float32Array.from(o.spheres) : null,
      slot(key) {
        let v = set.views.get(key);
        if (v) return v;
        const ubo = mk(256, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST),
          out = mk(stride * lods.length * 4),
          args = mk(80, S | GPUBufferUsage.INDIRECT);
        const bg = device.createBindGroup({
          layout: bgl,
          entries: [ubo, spheres, vis, blocks, out, args].map((buffer, binding) => ({ binding, resource: { buffer } })),
        });
        v = {
          ubo,
          out,
          args,
          bg,
          mask: 15,
          data: new ArrayBuffer(256),
          ranges: lods.map((_, l) => ({ buffer: out, offset: l * stride * 4, size: stride * 4 })),
        };
        set.views.set(key, v);
        return v;
      },
      indices: (view, lod = 0) => set.slot(view.key).ranges[lod],
      any: (view, lod = 0) => (set.slot(view.key).mask & (1 << lod)) !== 0,
      draw(pass, view, lod = 0, indexed = true) {
        const v = set.slot(view.key);
        if (!(v.mask & (1 << lod))) return;
        if (indexed) pass.drawIndexedIndirect(v.args, lod * 20);
        else pass.drawIndirect(v.args, lod * 20);
      },
      update(arr) {
        device.queue.writeBuffer(spheres, 0, arr);
        if (set.cpu) set.cpu.set(arr.subarray ? arr.subarray(0, count * 4) : arr);
        set.version = (set.version || 0) + 1;
      },
      dispose() {
        for (const v of set.views.values()) {
          v.ubo.destroy();
          v.out.destroy();
          v.args.destroy();
        }
        spheres.destroy();
        vis.destroy();
        blocks.destroy();
        sets.splice(sets.indexOf(set), 1);
      },
    };
    if (o.capacity && o.capacity < count) throw new Error('cull capacity below count is not supported');
    sets.push(set);
    return set;
  }
  function encode(pass, set, view) {
    if (!set.count) return;
    const v = set.slot(view.key),
      F = new Float32Array(v.data),
      U = new Uint32Array(v.data),
      o = set.o,
      L = set.lods;
    view.planes.forEach((p, i) => F.set(p, i * 4));
    const shadow = view.kind === 'shadow';
    const zoom = (view.lodScale || 1) * (shadow ? (o.shadowLodBias ?? 1.5) : view.kind === 'reflection' ? 2 : 1);
    F.set([...view.lodEye, zoom], 24);
    for (let l = 0; l < 4; l++) F[28 + l] = L[l + 1] ? (L[l + 1].distance ?? 1e9) : 1e9;
    const nb = Math.ceil(set.count / 256);
    const maxD = shadow
      ? Math.min(o.maxDistance ?? 1e9, o.shadowDistance ?? 1e9)
      : view.kind === 'reflection'
        ? Math.min(o.maxDistance ?? 1e9, o.reflectionDistance ?? 1e9)
        : (o.maxDistance ?? 1e9);
    const world = (shadow && view.fixed) || view.kind === 'bake' || view.bake;
    F.set(
      [
        set.count,
        view.bake
          ? o.maxDistance !== undefined && o.maxDistance < 150
            ? -1
            : 1e9
          : world
            ? o.shadowDistance !== undefined && o.shadowDistance < 300
              ? -1
              : 1e9
            : maxD,
        world ? 0 : (o.minDistance ?? 0),
        L.length,
      ],
      32,
    );
    for (let l = 0; l < 4; l++) {
      const d = L[l] || {};
      U.set([d.count || 0, d.first || 0, d.baseVertex || 0, 0], 36 + l * 4);
      U[52 + l] = l * (Math.ceil(Math.max(1, set.count) / 64) * 64);
    }
    let fixed = 0;
    if (view.bake && view.bakeLod !== undefined) fixed = 1e-3 + view.bakeLod;
    else if (view.kind === 'bake' || view.bake)
      fixed = 1e-3 + (L[Math.min(L.length - 1, o.bakeLod ?? L.length - 1)].distance || 0);
    else if (world) fixed = 1e-3 + (L[Math.min(L.length - 1, o.shadowLod ?? L.length - 1)].distance || 0);
    else if (shadow && o.shadowLod !== undefined) fixed = 1e-3 + (L[Math.min(L.length - 1, o.shadowLod)].distance || 0);
    F.set([shadow && !view.bake ? view.texel * (o.minTexels ?? 0.75) : 0, fixed, nb, 0], 56);
    v.mask =
      set.cpu && view.kind === 'main' && !view.bake && !globalThis.__vkDspeedCuts?.keep?.notes?.(view)
        ? mayDraw(F, set.cpu, set.count)
        : 15;
    if (!v.mask) return;
    device.queue.writeBuffer(v.ubo, 0, v.data);
    const gx = Math.min(nb, 65535),
      gy = Math.ceil(nb / 65535);
    if (typeof pass === 'function') pass = pass();
    pass.setBindGroup(0, v.bg);
    pass.setPipeline(p1);
    pass.dispatchWorkgroups(gx, gy);
    pass.setPipeline(p2);
    pass.dispatchWorkgroups(1);
    pass.setPipeline(p3);
    pass.dispatchWorkgroups(gx, gy);
  }
  return { create, encode, sets };
}
