//
//
const BU = GPUBufferUsage;
const NB = 8192,
  GROUPS = 256,
  STEP = GROUPS * 64;

const src = (MAXV) =>
  /* wgsl */ `
@group(0) @binding(0) var<storage, read_write> vis: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> lists: array<u32>;
@group(0) @binding(2) var<storage, read> cnt: array<u32>;
@group(0) @binding(3) var<storage, read_write> bc: array<atomic<u32>>; // [0,NB) counts, then cursors
@group(0) @binding(4) var<storage, read_write> tmp: array<vec4u>;     //                                                      
const MAXV = ${MAXV}u; const NB = ${NB}u; const HB = NB / 2u; const STEP = ${STEP}u; const MAXB = 1024u;
fn total() -> u32 { return min(min(cnt[1], MAXV) + min(cnt[2], MAXV), MAXV); }
fn n0() -> u32 { return min(cnt[1], MAXV); }
fn at(i: u32) -> u32 { return select(MAXV + i - min(n0(), i), i, i < n0()); }
fn mixh(h: u32, v: vec4u) -> u32 { var x = ((h ^ v.x) * 0x9E3779B1u) ^ ((v.y * 0x85EBCA77u)) ^ (v.z * 0xC2B2AE3Du) ^ (v.w * 0x27D4EB2Fu); x ^= x >> 15u; x *= 0x2C1B3C6Du; return x ^ (x >> 12u); }
var<workgroup> part: array<u32, 256>;
@compute @workgroup_size(256) fn ordScan(@builtin(local_invocation_index) l: u32) {
  const per = NB / 256u; var s = 0u;
  for (var j = 0u; j < ${NB / 256}u; j++) { s += atomicLoad(&bc[l * per + j]); }
  part[l] = s; workgroupBarrier();
  for (var d = 1u; d < 256u; d <<= 1u) { var v = 0u; if (l >= d) { v = part[l - d]; } workgroupBarrier(); part[l] += v; workgroupBarrier(); }
  var run = part[l] - s;
  for (var j = 0u; j < ${NB / 256}u; j++) { let b = l * per + j; atomicStore(&bc[NB + b], run); run += atomicLoad(&bc[b]); }
}
fn ordCount_1(i: u32) {
  let id = lists[at(i)]; let o = id * 4u;
  let a = vis[o]; let b = vis[o + 1u]; let c = vis[o + 2u]; let d = vis[o + 3u];
  var k0 = mixh(mixh(mixh(mixh(17u, a), b), c), d); k0 = (k0 ^ (k0 >> 16u)) * 0x7feb352du; k0 ^= k0 >> 15u;
  let k1 = mixh(mixh(mixh(mixh(0x9e3779b9u, d.wzyx), c.wzyx), b.wzyx), a.wzyx);
  let bk = select(HB, 0u, i < n0()) + (k0 & (HB - 1u));
  tmp[MAXV + i] = vec4u(k0, k1, id, bk);
  atomicAdd(&bc[bk], 1u);
}
fn ordScatter_1(i: u32) { let e = tmp[MAXV + i]; tmp[atomicAdd(&bc[NB + e.w], 1u)] = e; }
fn ordRank_1(i: u32) {
  let e = tmp[i]; let hi = atomicLoad(&bc[NB + e.w]); let lo = hi - atomicLoad(&bc[e.w]);
  var r = lo;
  if (hi - lo > MAXB) { r = i; } else {
  for (var j = lo; j < min(hi, lo + MAXB); j++) { let f = tmp[j]; if (f.x < e.x || (f.x == e.x && (f.y < e.y || (f.y == e.y && j < i)))) { r++; } } }
  let o = 2u * MAXV + r * 4u; tmp[o] = vis[e.z * 4u]; tmp[o + 1u] = vis[e.z * 4u + 1u]; tmp[o + 2u] = vis[e.z * 4u + 2u]; tmp[o + 3u] = vis[e.z * 4u + 3u];
}
fn ordMove_1(i: u32) { //                                                                                   
  let o = 2u * MAXV + i * 4u; vis[i * 4u] = tmp[o]; vis[i * 4u + 1u] = tmp[o + 1u]; vis[i * 4u + 2u] = tmp[o + 2u]; vis[i * 4u + 3u] = tmp[o + 3u];
  lists[at(i)] = i;
}
` +
  ['ordCount', 'ordScatter', 'ordRank', 'ordMove']
    .map(
      (n) =>
        `@compute @workgroup_size(64) fn ${n}(@builtin(global_invocation_id) g: vec3u) { let m = total(); for (var k = 0u; k < ${Math.ceil(MAXV / STEP)}u; k++) { let i = g.x + k * STEP; if (i >= m) { break; } ${n}_1(i); } }\n`,
    )
    .join('');

//
export function createOrderProgram(device, MAXV, make) {
  const module = device.createShaderModule({ code: src(MAXV), label: 'order' });
  const bgl = device.createBindGroupLayout({
    entries: ['storage', 'storage', 'read-only-storage', 'storage', 'storage'].map((type, binding) => ({
      binding,
      visibility: 4,
      buffer: { type },
    })),
  });
  const layout = device.createPipelineLayout({ bindGroupLayouts: [bgl] });
  const all = ['ordCount', 'ordScan', 'ordScatter', 'ordRank', 'ordMove'].map((n) =>
    make({ label: n, layout, compute: { module, entryPoint: n } }),
  );
  const inst = (P) => (G) => {
    const bc = device.createBuffer({ size: 2 * NB * 4, usage: BU.STORAGE | BU.COPY_DST }),
      tmp = device.createBuffer({ size: 6 * MAXV * 16, usage: BU.STORAGE });
    const g = device.createBindGroup({
      layout: bgl,
      entries: [G.vis, G.lists, G.cnt, bc, tmp].map((buffer, binding) => ({ binding, resource: { buffer } })),
    });
    return {
      clear: (enc) => enc.clearBuffer(bc, 0, NB * 4),
      encode(p) {
        p.setBindGroup(0, g);
        P.forEach((q, i) => {
          p.setPipeline(q);
          p.dispatchWorkgroups(i === 1 ? 1 : GROUPS);
        });
      },
    };
  };
  return all[0] instanceof Promise ? Promise.all(all).then(inst) : inst(all);
}
