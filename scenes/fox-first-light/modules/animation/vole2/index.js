import { uniformBuffer, storageBuffer, indexBuffer, shader } from '../../../engine/gpu.js';
import { COMMON_WGSL, SHADOW_PASS_WGSL } from '../../../engine/common.js';
import { OPAQUE_TARGETS, DEPTH_STATE, HDR_FORMAT, VEL_FORMAT, DEPTH_FORMAT } from '../../../engine/renderer.js';
import { buildMesh } from './mesh.js';
import { makeRig } from './pose.js';
import { DRAW_WGSL, SHADOW_WGSL } from './shader.js';

export async function create(ctx) {
  const r = ctx.renderer,
    world = ctx.world;
  const params = { fringe: 0.7, rim: 1.2, ambient: 4.5, sun: 1.0, bounce: 1.0, gain: 1, ...(ctx.options?.prey || {}) };
  if ((r.commonWGSL || COMMON_WGSL).includes('fn flShade(') && ctx.options?.prey?.ambient === undefined)
    params.ambient = 4.3;
  Object.assign(params, ctx.airVole || {});
  delete params.rig;
  let G = null,
    shown = false,
    cast = false;
  function build(prey) {
    const t0 = performance.now(),
      dev = r.device;
    const mesh = buildMesh(prey.size || {}, ctx.seed || 1),
      rig = makeRig(mesh, world, { ...(ctx.airRig || {}), ...(ctx.options?.prey?.rig || {}) }),
      n = mesh.vertexCount;
    const rest = new Float32Array(n * 16),
      R = rig.ROWS * 4;
    for (let i = 0; i < n; i++) {
      const a = i * 3,
        b = i * 4;
      rest.set(
        [
          mesh.pos[a],
          mesh.pos[a + 1],
          mesh.pos[a + 2],
          mesh.attr[b],
          mesh.col[a],
          mesh.col[a + 1],
          mesh.col[a + 2],
          mesh.attr[b + 2],
          mesh.nrm[a],
          mesh.nrm[a + 1],
          mesh.nrm[a + 2],
          mesh.attr[b + 1],
          mesh.skin[i * 2],
          mesh.skin[i * 2 + 1],
          mesh.attr[b + 3],
          0,
        ],
        i * 16,
      );
    }
    const U = new Float32Array(12 + 2 * R);
    const bufs = [storageBuffer(dev, rest, 'preyRest'), uniformBuffer(dev, U.byteLength, 'preyU')];
    const ib = indexBuffer(dev, mesh.indices, 'preyIndex');
    const vis = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    const layout = dev.createBindGroupLayout({
      entries: [0, 1].map((binding) => ({
        binding,
        visibility: vis,
        buffer: { type: binding < 1 ? 'read-only-storage' : 'uniform' },
      })),
    });
    const bg = dev.createBindGroup({
      layout,
      entries: bufs.map((buffer, binding) => ({ binding, resource: { buffer } })),
    });
    const mod = shader(dev, (r.commonWGSL || COMMON_WGSL) + DRAW_WGSL, 'preyDraw'),
      pl = r.pipelineLayout([layout]);
    const pipe = dev.createRenderPipeline({
      label: 'prey',
      layout: pl,
      vertex: { module: mod, entryPoint: 'vs' },
      fragment: { module: mod, entryPoint: 'fs', targets: OPAQUE_TARGETS },
      primitive: { cullMode: 'back' },
      depthStencil: DEPTH_STATE,
    });
    const hull = { vertex: { module: mod, entryPoint: 'vsFringe' }, primitive: { cullMode: 'front' }, layout: pl };
    const fpipe = dev.createRenderPipeline({
      ...hull,
      label: 'preyFringe',
      fragment: {
        module: mod,
        entryPoint: 'fsFringe',
        targets: [
          {
            format: HDR_FORMAT,
            blend: {
              color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
              alpha: { srcFactor: 'zero', dstFactor: 'one' },
            },
          },
          { format: VEL_FORMAT, writeMask: 0 },
        ],
      },
      depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: 'greater' },
    });
    const zpipe = dev.createRenderPipeline({
      ...hull,
      label: 'preyFringeZ',
      fragment: { module: mod, entryPoint: 'fsFringeZ', targets: [{ format: VEL_FORMAT }] },
      depthStencil: DEPTH_STATE,
    });
    const spipe = dev.createRenderPipeline({
      label: 'preyShadow',
      layout: r.pipelineLayout([layout], true),
      vertex: { module: shader(dev, COMMON_WGSL + SHADOW_PASS_WGSL + SHADOW_WGSL, 'preyShadow'), entryPoint: 'vss' },
      depthStencil: DEPTH_STATE,
    });
    m.loadMs = performance.now() - t0;
    m.stats = { vertices: n, triangles: mesh.indices.length / 3, size: mesh.size, sim: rig.info() };
    const draw = (p, pp, count = mesh.indices.length) => {
      p.setPipeline(pp);
      p.setBindGroup(1, r.emptyBG);
      p.setBindGroup(2, bg);
      p.setIndexBuffer(ib, 'uint32');
      p.drawIndexed(count);
    };
    return {
      update(f) {
        const a = rig.pose(f.time);
        if (!a) return false;
        U.set([
          a.p[0],
          a.p[1],
          a.p[2],
          mesh.size.r,
          a.vis,
          0,
          params.fringe,
          params.rim,
          params.ambient,
          params.sun,
          params.bounce,
          params.gain,
        ]);
        rig.rows(a, U, 12);
        const dt = f.historyValid === false ? 0 : (f.dt ?? 1 / 60);
        const b = dt ? rig.pose(f.time - dt) : null;
        if (b && Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]) < 0.5) rig.rows(b, U, 12 + R);
        else U.copyWithin(12 + R, 12, 12 + R);
        dev.queue.writeBuffer(bufs[1], 0, U);
        cast = a.vis > 0.5;
        return true;
      },
      shadow(p) {
        p.setPipeline(spipe);
        p.setBindGroup(2, bg);
        p.setIndexBuffer(ib, 'uint32');
        p.drawIndexed(mesh.solidIndices);
      },
      opaque: (p) => draw(p, pipe),
      fringe: (p) => draw(p, fpipe, mesh.bodyIndices),
      fringeZ: (p) => draw(p, zpipe, mesh.bodyIndices),
      dispose() {
        for (const b of [...bufs, ib]) b.destroy();
      },
    };
  }
  const m = {
    name: 'vole',
    order: 12,
    hero: true,
    params,
    shadowCascades: [0, 1, 2],
    loadMs: 0,
    update(f) {
      shown = cast = false;
      const prey = world.fox?.prey || world.motion?.prey;
      if (!prey || typeof prey.at !== 'function') return;
      shown = (G ||= build(prey)).update(f);
    },
    drawShadow(p) {
      if (cast) G.shadow(p);
    },
    drawOpaque(p) {
      if (shown) G.opaque(p);
    },
    drawTransparent(p) {
      if (shown && params.fringe > 0) G.fringe(p);
    },
    drawTransparentDepth(p) {
      if (shown && params.fringe > 0) G.fringeZ(p);
    },
    dispose() {
      G?.dispose();
      G = null;
      shown = cast = false;
    },
  };
  const prey = world.fox?.prey || world.motion?.prey;
  if (prey && typeof prey.at === 'function') G = build(prey);
  return m;
}
