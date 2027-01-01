import { CLOCK } from './seain.js';

export const SHARE_VEC4 = 8192;

const CODE = /* wgsl */ `
@group(1) @binding(0) var aT: texture_2d<f32>;
@group(1) @binding(1) var bT: texture_2d<f32>;
@group(1) @binding(2) var oT: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let c = vec2i(g.xy); if (c.x >= NX || c.y >= NZ) { return; }
  let A = textureLoad(aT, c, 0); let B = textureLoad(bT, c, 0);
  textureStore(oT, c, vec4f(B.x, A.z, A.w, B.y));
}`;
const FIELD = (k, fx, fz) => /* wgsl */ `
@group(1) @binding(0) var aT: texture_2d<f32>;
@group(1) @binding(1) var bT: texture_2d<f32>;
@group(1) @binding(2) var<storage, read_write> fld: array<vec4f>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let c = vec2i(g.xy); if (c.x >= ${fx} || c.y >= ${fz}) { return; }
  if (c.x == 0 && c.y == 0) { fld[0] = vec4f(ORG, CELL * ${k}.0, 0.0); fld[1] = vec4f(${fx}.0, ${fz}.0, 1.0, 0.0); }
  var acc = vec4f(0.0);
  for (var j = 0; j < ${k}; j++) { for (var i = 0; i < ${k}; i++) {
    let q = min(c * ${k} + vec2i(i, j), vec2i(NX - 1, NZ - 1)); let A = textureLoad(aT, q, 0); let B = textureLoad(bT, q, 0);
    acc = vec4f(max(acc.x, B.x), acc.yz + A.zw * ${'(' + (1 / (k * k)).toFixed(6) + ')'}, max(acc.w, B.y));
  } }
  fld[2 + c.y * ${fx} + c.x] = acc;
}`;

export async function shareFlood(ctx, kit, head, D, A, B, { outfalls, NS }) {
  const phys = (ctx.services.physics ||= {});
  const T = GPUTextureUsage,
    C = GPUShaderStage.COMPUTE;
  const view = kit.texture([D.nx, D.nz], 'rgba16float', T.STORAGE_BINDING | T.TEXTURE_BINDING).createView();
  const l1 = kit.layout(['t2', 't2', 's2'], C);
  const runs = [
    [
      await kit.compute('surgeShare', head + CODE, l1),
      kit.group(l1, [A, B, view]),
      Math.ceil(D.nx / 8),
      Math.ceil(D.nz / 8),
    ],
  ];
  const fb = ctx.services.fields?.buffers?.physics;
  if (fb && fb.size >= SHARE_VEC4 * 16) {
    let k = 2;
    while (Math.ceil(D.nx / k) * Math.ceil(D.nz / k) > SHARE_VEC4 - 2) k++;
    const fx = Math.ceil(D.nx / k),
      fz = Math.ceil(D.nz / k),
      l2 = kit.layout(['t2', 't2', 'w'], C);
    runs.push([
      await kit.compute('surgeShareF', head + FIELD(k, fx, fz), l2),
      kit.group(l2, [A, B, fb]),
      Math.ceil(fx / 8),
      Math.ceil(fz / 8),
    ]);
  }
  const wrap = (t) => (((t * CLOCK) % 24) + 24) % 24;
  phys.surfaceWater = { view, x0: D.x0, z0: D.z0, sizeX: D.nx * D.c, sizeZ: D.nz * D.c };
  phys.flood = {
    outfalls: outfalls.map((F) => {
      const lv = F.table.map((T_) => T_.fill);
      return {
        x: F.x,
        y: F.y,
        z: F.z,
        dir: [F.dx, F.dz],
        halfWidth: F.half,
        power: F.power,
        level: (t) => lv[Math.floor((wrap(t) / 24) * NS) % NS],
      };
    }),
  };
  return {
    run(p) {
      for (const [pp, g, x, y] of runs) {
        p.setPipeline(pp);
        p.setBindGroup(1, g);
        p.dispatchWorkgroups(x, y);
      }
    },
  };
}
