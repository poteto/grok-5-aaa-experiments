import * as S from './shaders.js';
import { adaptPass } from '../../gi/adapt.js';
import { norm, cross, dot, sub, add, mul, len } from './geo.js';

const buf = (dev, data, usage) => {
  const b = dev.createBuffer({
    size: Math.max(16, Math.ceil(data.byteLength / 16) * 16),
    usage,
    mappedAtCreation: true,
  });
  new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  b.unmap();
  return b;
};
const be = (binding, visibility, type) => ({ binding, visibility, buffer: { type } });
const U_ = 'uniform',
  RO = 'read-only-storage',
  RW = 'storage';

export function createPipes(engine) {
  const dev = engine.device,
    shared = engine.sharedWGSL();
  const mod = (code, label) => {
    const m = dev.createShaderModule({ code, label });
    m.getCompilationInfo?.().then((i) => {
      for (const e of i.messages)
        if (e.type === 'error') console.error(`WGSL error ${label}: ${e.message} @${e.lineNum}`);
    });
    return m;
  };
  const bgl = (entries) => dev.createBindGroupLayout({ entries });
  const lay = (...l) => dev.createPipelineLayout({ bindGroupLayouts: l });
  const main = (...l) => lay(engine.frameBGL, engine.lightBGL, ...l);
  const mapL = bgl([be(0, 1, U_), be(1, 1, RO)]);
  const bakeL = bgl([
    be(0, 4, U_),
    be(1, 4, RW),
    { binding: 2, visibility: 4, texture: { sampleType: 'depth', viewDimension: '2d-array' } },
  ]);
  const probeL = bgl([be(0, 4, U_), be(1, 4, RW)]);
  const drawL = bgl([be(0, 1, U_), be(1, 1, RO), be(2, 1, RO), be(3, 1, RO)]);
  const depthL = bgl([be(0, 1, U_), be(1, 1, RO), be(2, 1, RO)]);
  const dm = mod(shared + '\n' + adaptPass('hero.draw', S.DRAW_WGSL, shared), 'hero.draw');
  const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' };
  const comp = (layout, module, entryPoint) =>
    dev.createComputePipeline({ label: entryPoint, layout, compute: { module, entryPoint } });
  return {
    mapL,
    bakeL,
    probeL,
    drawL,
    depthL,
    map: dev.createRenderPipeline({
      label: 'hero.map',
      layout: lay(mapL),
      vertex: { module: mod(S.MAP_WGSL, 'hero.map'), entryPoint: 'vsMap' },
      primitive: { cullMode: 'none' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    }),
    bake: comp(lay(bakeL), mod(S.BAKE_WGSL, 'hero.bake'), 'csBake'),
    probe: comp(
      main(probeL),
      mod(
        shared +
          '\n' +
          adaptPass('hero.probe', S.PROBE_WGSL(/fn\s+reefSunVis\s*\(/.test(engine.lightingWGSL || '')), shared),
        'hero.probe',
      ),
      'csProbe',
    ),
    draw: dev.createRenderPipeline({
      label: 'hero.draw',
      layout: main(drawL),
      vertex: { module: dm, entryPoint: 'vsStrand' },
      fragment: {
        module: dm,
        entryPoint: 'fsStrand',
        targets: [
          {
            format: 'rgba16float',
            blend: { color: over, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } },
          },
        ],
      },
      primitive: { cullMode: 'none' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'greater-equal' },
    }),
    shadow: engine.createShadowPipeline({
      label: 'hero.shadow',
      wgsl: S.SHADOW_WGSL,
      buffers: [],
      bindGroupLayouts: [depthL],
    }),
  };
}

const LOOK = {
  gain: 0.85,
  warmth: 0,
  trans: 0.4,
  fade: 0.5,
  filter: 1.0,
  dense: 0.4,
  girth: 1.25,
  relief: 0.7,
  tone: 0.5,
  sheet: 0.3,
  shade: 1,
  far: 0.65,
  clear: 0,
};

export function createDrawable(engine, P, org, opt = {}) {
  const dev = engine.device,
    M = org.strands,
    ni = M.I.length;
  const vb = buf(dev, M.F, 0x80),
    ib = buf(dev, M.I, 0x10);
  const db = buf(dev, org.rig.data, 0x88),
    pb = dev.createBuffer({ size: S.PROBE_LEN * 16, usage: 0x80 });
  const U = new Float32Array(24 + 64 + 20),
    ub = dev.createBuffer({ size: U.byteLength, usage: 0x48 });
  const O = org.rig.origin,
    c = org.center,
    R = org.radius,
    k = { ...LOOK, ...(opt.look || {}) };
  const setMat = (i, dir) => {
    const z = mul(dir, -1),
      x = norm(cross(Math.abs(z[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], z)),
      y = cross(z, x);
    const r = [mul(x, 1 / R), mul(y, 1 / R), mul(z, 0.5 / R)],
      t = [-dot(r[0], c), -dot(r[1], c), 0.5 - dot(r[2], c)];
    for (let j = 0; j < 3; j++) U.set([r[0][j], r[1][j], r[2][j], 0], 24 + i * 16 + j * 4);
    U.set([...t, 1], 24 + i * 16 + 12);
  };
  setMat(0, norm(Array.from(engine.sunDirWater())));
  for (let i = 0; i < 3; i++) {
    const a = i * 2.094 + 0.4;
    setMat(i + 1, norm([Math.cos(a) * 0.75, 1, Math.sin(a) * 0.75]));
  }
  U.set([...(org.axis || [0, 0, 1]), 0], 104);
  let dirty = true;
  const push = () => {
    U.set([
      ...O,
      R,
      ...c,
      org.cell,
      k.gain,
      k.warmth,
      k.trans,
      M.n,
      k.fade,
      k.filter,
      k.dense,
      k.girth,
      k.relief,
      k.tone,
      k.sheet,
      k.shade,
      k.far,
      k.clear || 0,
      k.crisp || 0,
      0,
    ]);
    org.pal.forEach((p, i) => U.set([p[0], p[1], p[2], 1], 88 + i * 4));
    dev.queue.writeBuffer(ub, 0, U);
    dirty = false;
  };
  push();
  const g = (layout, list) =>
    dev.createBindGroup({
      layout,
      entries: list.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
    });
  const tex = dev.createTexture({ size: [1024, 1024, 4], format: 'depth32float', usage: 0x14 });
  const enc = dev.createCommandEncoder(),
    gm = g(P.mapL, [ub, vb]);
  for (let i = 0; i < 4; i++) {
    const p = enc.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: {
        view: tex.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }),
        depthClearValue: 1,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
      },
    });
    p.setPipeline(P.map);
    p.setBindGroup(0, gm);
    p.setIndexBuffer(ib, 'uint32');
    p.drawIndexed(ni, 1, 0, 0, i);
    p.end();
  }
  const cp = enc.beginComputePass();
  cp.setPipeline(P.bake);
  cp.setBindGroup(0, g(P.bakeL, [ub, vb, tex.createView({ dimension: '2d-array' })]));
  const groups = Math.ceil(M.n / 64);
  cp.dispatchWorkgroups(Math.min(groups, 4096), Math.ceil(groups / 4096));
  cp.end();
  dev.queue.submit([enc.finish()]);
  tex.destroy();
  const cw = add(O, c),
    gD = g(P.depthL, [ub, vb, db]),
    gM = g(P.drawL, [ub, vb, db, pb]),
    gP = g(P.probeL, [ub, pb]),
    lmax = opt.far ?? 32;
  const d = {
    org,
    look: k,
    on: true,
    vis: false,
    near: false,
    dist: 0,
    tris: ni / 3,
    bytes: M.F.byteLength + M.I.byteLength + org.rig.data.byteLength,
    center: cw,
    retune() {
      dirty = true;
    },
    cull(cam, aspect, scale = 1) {
      const f = norm(sub(cam.target, cam.position)),
        v = sub(cw, cam.position),
        z = dot(v, f),
        l = Math.max(len(v), 1e-3);
      const t = Math.tan((cam.fovY * Math.PI) / 360);
      const r = norm(cross(f, cam.up || [0, 1, 0])),
        u = cross(r, f),
        tx = t * aspect;
      const inside =
        Math.abs(dot(v, r)) - tx * z < R * Math.hypot(1, tx) && Math.abs(dot(v, u)) - t * z < R * Math.hypot(1, t);
      d.dist = (l * (t / 0.577)) / scale;
      d.vis = d.on && inside && d.dist - R < lmax;
      d.near = d.on && opt.cast !== false && d.dist < (opt.castDist ?? 5);
      d.away = !d.on || d.dist - R >= lmax;
    },
    upload() {
      dev.queue.writeBuffer(db, 0, org.rig.data);
    },
    prepare(pass) {
      if (dirty) push();
      pass.setBindGroup(2, gP);
      pass.dispatchWorkgroups(Math.ceil(S.PROBE_LEN / 64));
    },
    drawShadow(p, i) {
      if (!d.near || i > 0) return;
      p.setPipeline(P.shadow);
      p.setBindGroup(1, gD);
      p.setIndexBuffer(ib, 'uint32');
      p.drawIndexed(ni);
    },
    draw(p) {
      if (!d.vis) return;
      p.setPipeline(P.draw);
      p.setBindGroup(2, gM);
      p.setIndexBuffer(ib, 'uint32');
      p.drawIndexed(ni);
    },
    dispose() {
      for (const b of [vb, ib, db, ub, pb]) b.destroy();
    },
  };
  return d;
}
