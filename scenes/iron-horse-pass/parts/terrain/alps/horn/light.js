//
//
const f = (v) => (+v).toFixed(5);

const BAKE = (G, O, sun) => /* wgsl */ `
@group(0) @binding(0) var<storage, read> H: array<f32>;
@group(0) @binding(1) var<storage, read> MK: array<vec2u>;
@group(0) @binding(2) var<storage, read> HO: array<f32>;
@group(0) @binding(3) var o0: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(4) var o1: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(5) var o2: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(6) var o3: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(7) var<storage, read> WR: array<u32>;
const NX = ${G.nx}; const NY = ${G.ny}; const C = ${f(G.c)}; const ORG = vec2f(${f(G.u0)}, ${f(G.v0)});
const SUN = vec3f(${sun.map(f).join(',')}); // u, y, v
fn hI(i: i32, j: i32) -> f32 { return H[clamp(j, 0, NY - 1) * NX + clamp(i, 0, NX - 1)]; }
fn hC(c: vec2f) -> f32 { let q = clamp(c, vec2f(0.0), vec2f(${G.nx}.0, ${G.ny}.0) - 1.001); let i = vec2i(q); let t = q - vec2f(i); let k = i.y * NX + i.x;
  return mix(mix(H[k], H[k + 1], t.x), mix(H[k + NX], H[k + NX + 1], t.x), t.y); }
fn hW(w: vec2f) -> f32 {
  let c = (w - ORG) / C;
  if (c.x < 0.0 || c.y < 0.0 || c.x > ${G.nx - 1}.0 || c.y > ${G.ny - 1}.0) {
    let d = (w - vec2f(${f(O.u0)}, ${f(O.v0)})) / ${f(O.c)};
    if (d.x < 0.0 || d.y < 0.0 || d.x > ${O.nx - 2}.0 || d.y > ${O.ny - 2}.0) { return -1e4; }
    let i = vec2i(d); return HO[i.y * ${O.nx} + i.x];
  }
  return hC(c);
}
fn nrm(i: i32, j: i32, s: i32) -> vec3f {
  return normalize(vec3f((hI(i - s, j) - hI(i + s, j)) / (2.0 * f32(s) * C), 1.0, (hI(i, j - s) - hI(i, j + s)) / (2.0 * f32(s) * C)));
}
fn ring(i: i32, j: i32, r: f32) -> f32 { var a = 0.0;
  for (var d = 0; d < 8; d++) { let an = f32(d) * 0.7854; let c = vec2f(f32(i), f32(j)); let o = vec2f(cos(an), sin(an)) * r; a += hC(c + o) + hC(c + o * 0.5); }
  return a / 16.0; }

@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = i32(id.x); let j = i32(id.y); if (i >= NX || j >= NY) { return; }
  let k = j * NX + i; let h = H[k]; let w = ORG + vec2f(f32(i), f32(j)) * C;
  let m0 = unpack4x8unorm(MK[k].x); let m1 = unpack4x8unorm(MK[k].y);
  let N = nrm(i, j, 1);
  let sh = normalize(SUN.xz); let tn = SUN.y / length(SUN.xz);
  var clr = 1.0; var t = C * 1.5; let h0 = h + C * 0.3;
  for (var s = 0; s < 160; s++) {
    let y = h0 + t * tn; if (y > 4200.0 || t > 9000.0) { break; }
    clr = min(clr, (y - (hW(w + sh * t) - max(t - 2500.0, 0.0) * 0.25)) / t);
    if (clr < -0.08) { break; }
    t += max(C, t * 0.04);
  }
  var sky = 0.0; var wsum = 0.0; var bnc = 0.0;
  let rot = fract(sin(dot(vec2f(f32(i), f32(j)), vec2f(12.9898, 78.233))) * 43758.5453);
  for (var d = 0; d < 10; d++) {
    let an = (f32(d) + rot * 0.6) * 0.6283; let dir = vec2f(cos(an), sin(an));
    var hz = -0.6; var tt = C * 1.5; var hit = 0.0;
    for (var s = 0; s < 14; s++) { let e = (hW(w + dir * tt) - h) / tt; if (e > hz) { hz = e; hit = tt; } tt *= 1.5; }
    let tang = -dot(N.xz, dir) / max(N.y, 0.2);
    let a0 = atan(max(tang, -1.0)); let a1 = atan(max(hz, tang));
    let open = clamp((1.5708 - a1) / max(1.5708 - a0, 0.2), 0.0, 1.0);
    let wt = 0.5 + max(dot(N.xz, dir), 0.0);
    sky += open * wt; wsum += wt;
    if (hit > 0.0 && open < 0.98) {
      let c = vec2i((w + dir * hit * 0.8 - ORG) / C); let nq = nrm(c.x, c.y, 2);
      let kq = clamp(c.y, 0, NY - 1) * NX + clamp(c.x, 0, NX - 1);
      let sq = smoothstep(0.45, 0.55, unpack4x8unorm(MK[kq].x).x);
      bnc += wt * (1.0 - open) * max(dot(nq, SUN), 0.0) * mix(0.2, 1.0, sq);
    }
  }
  sky /= wsum; bnc /= wsum;
  let r1 = max(1.5, 14.0 / C); let r2 = max(3.0, 90.0 / C);
  let c1 = (ring(i, j, r1) - h) / (max(C, 12.0) * 0.8); let c2 = (ring(i, j, r2) - h) / 80.0;
  let ij = vec2i(i, j);
  textureStore(o0, ij, vec4f(N.x * 0.5 + 0.5, N.z * 0.5 + 0.5, clamp(0.5 + clr / 0.16, 0.0, 1.0), sky));
  textureStore(o1, ij, m0);
  textureStore(o2, ij, vec4f(m1.x, m1.y, m1.z, clamp(sqrt(bnc * 2.0), 0.0, 1.0)));
  textureStore(o3, ij, vec4f(clamp(0.5 + c1, 0.0, 1.0), clamp(0.5 + c2, 0.0, 1.0), m1.w, unpack4x8unorm(WR[k >> 2])[k & 3]));
}`;

const MIP = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var dst: texture_storage_2d_array<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = textureDimensions(dst); if (id.x >= n.x || id.y >= n.y) { return; }
  let b = vec2i(id.xy) * 2; let l = i32(id.z);
  let s = textureLoad(src, b, l, 0) + textureLoad(src, b + vec2i(1, 0), l, 0) + textureLoad(src, b + vec2i(0, 1), l, 0) + textureLoad(src, b + vec2i(1, 1), l, 0);
  textureStore(dst, vec2i(id.xy), l, s * 0.25);
}`;

export const lightPipes = (ctx, grids, sun) =>
  Promise.all([
    ctx.compute(MIP, 'horn-mip'),
    ...grids.map((G, i) => ctx.compute(BAKE(G, grids[1 - i], sun), 'horn-light' + i)),
  ]);

export function bakeLight(ctx, G, hbuf, mbuf, obuf, pb, pm) {
  const d = ctx.device,
    mips = 7;
  const tex = d.createTexture({
    label: 'hnMaps',
    size: [G.nx, G.ny, 4],
    format: 'rgba8unorm',
    mipLevelCount: mips,
    usage: 4 | 8 | 2,
  });
  const e = d.createCommandEncoder();
  const lv = (l) =>
    tex.createView({ dimension: '2d', baseMipLevel: 0, mipLevelCount: 1, baseArrayLayer: l, arrayLayerCount: 1 });
  let p = e.beginComputePass();
  p.setPipeline(pb);
  p.setBindGroup(
    0,
    d.createBindGroup({
      layout: pb.getBindGroupLayout(0),
      entries: [hbuf, mbuf, obuf]
        .map((buffer, binding) => ({ binding, resource: { buffer } }))
        .concat(
          [0, 1, 2, 3].map((l) => ({ binding: 3 + l, resource: lv(l) })),
          [{ binding: 7, resource: { buffer: G.wb } }],
        ),
    }),
  );
  p.dispatchWorkgroups(Math.ceil(G.nx / 8), Math.ceil(G.ny / 8));
  p.end();
  for (let m = 1; m < mips; m++) {
    p = e.beginComputePass();
    p.setPipeline(pm);
    p.setBindGroup(
      0,
      d.createBindGroup({
        layout: pm.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: tex.createView({ dimension: '2d-array', baseMipLevel: m - 1, mipLevelCount: 1 }) },
          { binding: 1, resource: tex.createView({ dimension: '2d-array', baseMipLevel: m, mipLevelCount: 1 }) },
        ],
      }),
    );
    p.dispatchWorkgroups(Math.ceil((G.nx >> m) / 8), Math.ceil((G.ny >> m) / 8), 4);
    p.end();
  }
  d.queue.submit([e.finish()]);
  return tex.createView({ dimension: '2d-array' });
}
