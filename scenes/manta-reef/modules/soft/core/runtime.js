import { storageBuffer, uniformBuffer, createBuffer, shaderModule } from '../../../engine/gpu.js';
import { adaptPass } from '../../gi/adapt.js';
import { HDR_FORMAT, DEPTH_FORMAT } from '../../../engine/engine.js';
import { packNodes } from './skeleton.js';
import { captureSurge } from './surge.js';
import { bakeResponses, CLASS_NAMES, SEG } from './motion.js';
import { SOLVER_WGSL } from './solver.wgsl.js';
import { tubeIndex } from './tube.wgsl.js';
import { unifiedVS, unifiedShadowVS, guestFS } from './unified.wgsl.js';
import { MATERIAL_WGSL } from './material.wgsl.js';
import { SHADE_WGSL } from './shade.wgsl.js';
import { slimSheet } from './slim.wgsl.js';
import { hookShaders, vertexLit } from './hooks.wgsl.js';
import { MESH_LAYOUT, MESH_STRIDE, meshCommon, SHEET_WGSL } from './mesh.wgsl.js';
import { SHEET_RES, SHEET_MIPS, sheetFade, bakeMips } from './sheet.js';

export const SUPPORTS_SHADOW_PROXY = true;

export const TUBE_LODS = [
  [16, 8],
  [11, 6],
  [7, 5],
  [5, 4],
  [3, 3],
];
const NT = 288;

const MIN_RADIUS_PX = 0.75;

const SURF_FS = `
fn softSurface(mat: u32, along_: f32, u: f32, var_: f32, lp: vec3f, radMM_: f32, N: vec3f, wp: vec3f, ao_: f32, fp: vec3f) -> SoftSurf {
  //
  let along = clamp(along_, 0.0, 1.0);
  let radMM = clamp(radMM_, 0.0, 100.0);
  let ao = clamp(ao_, 0.0, 1.0);
  let m = softMaterial(mat, along, u, clamp(var_, 0.0, 1.0), lp, radMM, fp);
  var s: SoftSurf;
  let nb = N + m.bumpN;
  s.albedo = m.albedo; s.N = nb * inverseSqrt(max(dot(nb, nb), 1e-12)); s.V = normalize(frame.camPos.xyz - wp);
  s.rough = m.rough; s.spec = m.spec; s.trans = m.trans; s.thickMM = m.thick; s.ldMM = m.ld;
  s.ao = ao * m.ao; s.fluor = m.fluor; s.fluorExc = m.exc; s.sheen = m.sheen; s.wrap = m.wrap;
  s.cav = m.cav * mix(1.0, ao, 0.6);
  let pxM = distance(wp, frame.camPos.xyz) * 2.0 / (frame.resolution.y * frame.proj[1][1]);
  s.fine = 1.0 - smoothstep(1.5, 6.0, radMM * 0.001 / pxM);
  return s;
}
fn softRadiance(mat: u32, along: f32, u: f32, var_: f32, lp: vec3f, radMM: f32, N: vec3f, wp: vec3f, ao: f32, fp: vec3f) -> vec3f {
  return softShade(softSurface(mat, along, u, var_, lp, radMM, N, wp, ao, fp), wp);
}
fn footprint(u: f32, along: f32, lp: vec3f) -> vec3f {
  let d = fwidth(vec2f(u, along));
  return vec3f(d, length(fwidth(lp)));
}
//
//
fn filterNormal(N: vec3f, V: vec3f, sub: f32) -> vec3f {
  let n = N + V * (1.2 * clamp(sub, 0.0, 1.0));
  return n * inverseSqrt(max(dot(n, n), 1e-12));
}
`;

const covNoise = `
fn covIGN(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(floor(p), vec2f(0.06711056, 0.00583715)))); }
fn covSeed(seed: u32) -> vec2f {
  var h = seed * 747796405u + 2891336453u;
  h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u;
  h = (h >> 22u) ^ h;
  return vec2f(f32(h & 0xffffu), f32(h >> 16u)) / 65536.0;
}
`;
const covWGSL = (samples) =>
  covNoise +
  (samples > 1
    ? `
fn covMask(cov: f32, p: vec2f, seed: u32) -> u32 {
  if (cov >= 0.999) { return 15u; }
  let o = covSeed(seed);
  let k = u32(clamp(floor(cov * 4.0 + fract(covIGN(p) + o.x)), 0.0, 4.0));
  let rot = u32(fract(covIGN(p.yx + vec2f(17.0, 31.0)) + o.y) * 4.0) & 3u;
  var m = 0u;
  for (var s = 0u; s < 4u; s++) { if (((s + rot) & 3u) < k) { m |= 1u << s; } }
  return m;
}
`
    : `
fn covMask(cov: f32, p: vec2f, seed: u32) -> u32 { return select(0u, 1u, cov > fract(covIGN(p) + covSeed(seed).x) || cov >= 0.999); }
`);

const preOut = (samples) => (samples > 1 ? '-> @builtin(sample_mask) u32' : '');
const preRet = (samples) => (samples > 1 ? 'return m;' : 'if (m == 0u) { discard; }');

const SOFT_FS = (samples, guest) =>
  covWGSL(samples) +
  guestFS(guest) +
  `
@fragment fn fsPre(i: UOut) ${preOut(samples)} {
${
  samples > 1
    ? `  var m: u32;
  //
  if (i.cov.z > 1.5) { m = (0xfb910u >> (4u * u32(clamp(floor(i.cov.x * 4.0 + 0.25 + 0.5 * covIGN(i.clip.xy)), 0.0, 4.0)))) & 15u; }
  else { m = covMask(clamp(i.cov.x, 0.0, 1.0), i.clip.xy, i.seed); }`
    : '  let m = covMask(clamp(i.cov.x, 0.0, 1.0), i.clip.xy, i.seed);'
}
  ${preRet(samples)}
}
@fragment fn fsSoft(i: UOut, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  let fp = footprint(i.uv.x, i.along, i.lp);
  var N = i.nrm * inverseSqrt(max(dot(i.nrm, i.nrm), 1e-12));
  let V = normalize(frame.camPos.xyz - i.wp);
  if (!ff && (i.cov.z != 1.0 || dot(N, V) < 0.0)) { N = -N; }
  N = filterNormal(N, V, i.cov.y);
  var surf: SoftSurf;
${
  guest
    ? `  let g = GuestIn(i.wp, N, V, i.uv, i.ext, i.lp, i.seed, fwidth(i.lp), fwidth(i.ext), dpdx(i.wp), dpdy(i.wp), dpdx(i.ext), dpdy(i.ext));
  if (i.cov.z > 1.5) { surf = guestSurface(g); } else `
    : ''
}{ surf = softSurface(u32(i.ext.z + 0.5), i.along, i.uv.x, i.ext.y, i.lp, i.ext.w, N, i.wp, i.ext.x, fp); }
  return vec4f(max(applyMedium(softShade(surf, i.wp), i.wp), vec3f(0.0)), 1.0);
}
`;

function coveragePipelines(engine, { label, wgsl, vertex, fragment, buffers, bindGroupLayouts }) {
  const device = engine.device;
  const module = shaderModule(device, engine.sharedWGSL() + '\n' + adaptPass(label, wgsl, engine.sharedWGSL()), label);
  const layout = device.createPipelineLayout({
    bindGroupLayouts: [engine.frameBGL, engine.lightBGL, ...bindGroupLayouts],
  });
  const make = (suffix, fs, writeMask, depthWriteEnabled, depthCompare) =>
    device.createRenderPipeline({
      label: label + suffix,
      layout,
      vertex: { module, entryPoint: vertex, buffers },
      fragment: { module, entryPoint: fs, targets: [{ format: HDR_FORMAT, writeMask }] },
      primitive: { topology: 'triangle-list', cullMode: 'none', frontFace: 'ccw' },
      depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled, depthCompare },
      multisample: { count: engine.sampleCount },
    });
  return {
    pre: make('.pre', 'fsPre', 0, true, 'greater-equal'),
    shade: make('', fragment, GPUColorWrite.ALL, false, 'equal'),
  };
}

function tubeIndices(rings, sides) {
  const idx = [],
    at = (r, s) => tubeIndex(rings, sides, r, s);
  for (let r = 0; r < rings; r++)
    for (let s = 0; s < sides; s++) {
      const a = at(r, s),
        b = at(r, s + 1),
        c = at(r + 1, s),
        d = at(r + 1, s + 1);
      idx.push(a, b, c, b, d, c);
    }
  return idx;
}

function frustumPlanes(m) {
  const r = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
  const r0 = r(0),
    r1 = r(1),
    r2 = r(2),
    r3 = r(3);
  const pl = [
    r3.map((v, i) => v + r0[i]),
    r3.map((v, i) => v - r0[i]),
    r3.map((v, i) => v + r1[i]),
    r3.map((v, i) => v - r1[i]),
    r3.map((v, i) => v - r2[i]),
  ];
  return pl.map((p) => {
    const l = Math.hypot(p[0], p[1], p[2]);
    return l > 1e-9 ? p.map((v) => v / l) : [0, 0, 0, 1];
  });
}
const sphereIn = (pl, c, r) => {
  for (const p of pl) if (p[0] * c[0] + p[1] * c[1] + p[2] * c[2] + p[3] < -r) return false;
  return true;
};

export function prepareRuntime(ctx, guest = null, hooks = []) {
  const { engine, device } = ctx;
  const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const drawBGL = device.createBindGroupLayout({
    entries: (guest ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 1, 2, 3, 4, 5, 6]).map((b) => ({
      binding: b,
      visibility: VF,
      buffer: { type: 'read-only-storage' },
    })),
  });
  const camBGL = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }],
  });
  const main = hookShaders(MATERIAL_WGSL, SHADE_WGSL, hooks);
  const pipes = coveragePipelines(engine, {
    label: 'soft.draw',
    wgsl: unifiedVS(guest) + main.material + main.shade + SURF_FS + SOFT_FS(engine.sampleCount, guest),
    vertex: 'vsSoft',
    fragment: 'fsSoft',
    buffers: [],
    bindGroupLayouts: [drawBGL, camBGL],
  });
  const sheetBGL = device.createBindGroupLayout({
    entries: [
      ...[0, 1, 4, 5].map((b) => ({ binding: b, visibility: VF, buffer: { type: 'read-only-storage' } })),
      { binding: 6, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: '2d-array' } },
      { binding: 7, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
    ],
  });
  const slim0 = slimSheet(MATERIAL_WGSL, SHADE_WGSL, SHEET_WGSL, vertexLit(hooks));
  const slim = { sheet: slim0.sheet, ...hookShaders(slim0.material, slim0.shade, hooks, true) };
  const sheetPipe = engine.createPipeline({
    label: 'soft.sheet',
    wgsl: meshCommon(2) + slim.material + slim.shade + SURF_FS + slim.sheet,
    vertex: 'vsSheet',
    fragment: 'fsSheet',
    buffers: [MESH_LAYOUT],
    bindGroupLayouts: [sheetBGL],
    cullMode: 'none',
    transparent: true,
  });
  const CS = GPUShaderStage.COMPUTE;
  const solverBGL = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: CS, buffer: { type: 'uniform', hasDynamicOffset: true } },
      ...[1, 2, 3].map((b) => ({ binding: b, visibility: CS, buffer: { type: 'read-only-storage' } })),
      { binding: 4, visibility: CS, buffer: { type: 'storage' } },
      { binding: 5, visibility: CS, buffer: { type: 'read-only-storage' } },
      { binding: 6, visibility: CS, buffer: { type: 'read-only-storage' } },
    ],
  });
  const solverPipe = device.createComputePipeline({
    label: 'soft.solve',
    layout: device.createPipelineLayout({ bindGroupLayouts: [solverBGL] }),
    compute: { module: shaderModule(device, SOLVER_WGSL, 'soft.solve'), entryPoint: 'solveLevel' },
  });
  const shadowPipe = engine.createShadowPipeline({
    label: 'soft.shadow',
    wgsl: unifiedShadowVS(guest),
    vertex: 'vsSoftShadow',
    buffers: [],
    bindGroupLayouts: [drawBGL],
  });
  return { guest, drawBGL, camBGL, pipes, solverBGL, solverPipe, sheetBGL, sheetPipe, shadowPipe };
}

export async function createRuntime(ctx, kit, gpu = prepareRuntime(ctx)) {
  const { engine, device } = ctx;
  const duration = ctx.layout.DURATION;
  const t0 = performance.now();
  const { drawBGL, camBGL, pipes, solverBGL, solverPipe, sheetBGL, sheetPipe, shadowPipe } = gpu;
  const probeList = kit.probes.length ? kit.probes : [{ p: [0, -10, 0], bed: -10.4 }];
  const hosted = ctx.shared.physics?.soft?.attach
    ? await ctx.shared.physics.soft.attach(kit, NT, duration, CLASS_NAMES, SEG)
    : null;
  const surge = hosted
    ? hosted.surge
    : await captureSurge(
        ctx,
        probeList.map((p) => p.p),
        NT,
        probeList.map((p) => p.bed),
      );
  const flows = probeList.map((_, i) => {
    const f = new Float32Array(NT * 3);
    if (!hosted)
      for (let j = 0; j < NT; j++)
        for (let c = 0; c < 3; c++) f[j * 3 + c] = surge.data[(j * probeList.length + i) * 3 + c];
    return f;
  });
  const t1 = performance.now();
  const used = new Uint8Array(flows.length * CLASS_NAMES.length);
  for (const n of kit.skel.nodes) if (n.parent >= 0 && n.gain !== 0) used[n.probe * CLASS_NAMES.length + n.cls] = 1;
  const baked = hosted || bakeResponses(flows, NT, duration, CLASS_NAMES, used);
  const t2 = performance.now();
  const nodes = kit.skel.nodes;
  const packed = nodes.length ? packNodes(nodes) : new Float32Array(32);
  for (let i = 0; i < nodes.length; i++) {
    packed[i * 32 + 8] = baked.slot[nodes[i].probe * baked.nC + nodes[i].cls];
    packed[i * 32 + 9] = 0;
  }
  const nodeBuf = storageBuffer(device, packed, 'soft.nodes');
  const solvedBuf = storageBuffer(device, Math.max(nodes.length, 1) * 32, 'soft.solved');
  {
    const init = new Float32Array(Math.max(nodes.length, 1) * 8);
    nodes.forEach((n, i) => init.set([n.p[0], n.p[1], n.p[2], 1, 0, 0, 0, 1], i * 8));
    device.queue.writeBuffer(solvedBuf, 0, init);
  }
  const groups = kit.skel.groups;
  const groupBuf = storageBuffer(device, new Uint32Array(groups.length ? groups.flat() : [0, 0]), 'soft.groups');
  const groupVis = new Uint32Array(Math.max(groups.length, 1)).fill(1);
  const groupVisBuf = storageBuffer(device, groupVis, 'soft.groupVis');
  const tableBuf = storageBuffer(device, baked.table, 'soft.table');
  baked.buf = tableBuf;
  baked.nodes = nodeBuf;
  baked.packed = packed;
  const nodeGroup = new Int32Array(nodes.length).fill(-1);
  groups.forEach(([st, cnt], g) => {
    for (let i = st; i < st + cnt; i++) nodeGroup[i] = g;
  });
  const size = new Int32Array(nodes.length).fill(1),
    heavy = new Int32Array(nodes.length).fill(-1);
  for (let i = nodes.length - 1; i >= 0; i--) {
    const p = nodes[i].parent;
    if (p < 0) continue;
    if (nodeGroup[p] !== nodeGroup[i]) throw new Error('soft: node parent outside its solve group');
    size[p] += size[i];
    if (heavy[p] < 0 || size[i] > size[heavy[p]]) heavy[p] = i;
  }
  const runOf = new Int32Array(nodes.length).fill(-1),
    runs = [];
  let maxDepth = 0;
  for (let i = 0; i < nodes.length; i++) {
    if (nodeGroup[i] < 0) continue;
    const p = nodes[i].parent;
    if (p >= 0 && heavy[p] === i) {
      runOf[i] = runOf[p];
      runs[runOf[i]].ids.push(i);
      continue;
    }
    const d = p >= 0 ? runs[runOf[p]].d + 1 : 0;
    maxDepth = Math.max(maxDepth, d);
    runOf[i] = runs.length;
    runs.push({ d, g: nodeGroup[i], ids: [i] });
  }
  const levels = [];
  {
    const cnt = new Uint32Array(maxDepth + 1);
    for (const r of runs) cnt[r.d]++;
    let off = 0;
    for (let d = 0; d <= maxDepth; d++) {
      levels.push([off, cnt[d]]);
      off += cnt[d];
    }
  }
  const levelData = new Uint32Array(Math.max(runs.length, 1) * 4 + ((nodes.length + 3) & ~3));
  {
    const fill = levels.map((l) => l[0]);
    let tail = Math.max(runs.length, 1) * 4;
    for (const r of runs) {
      levelData.set([r.ids[0], r.g, tail, r.ids.length], fill[r.d]++ * 4);
      for (let k = 1; k < r.ids.length; k++) levelData[tail++] = r.ids[k];
    }
  }
  const levelBuf = storageBuffer(device, levelData, 'soft.levels');
  const SUB = 32 + 256 + 16;
  const SLOT = 512;
  const solverUB = uniformBuffer(device, SLOT * levels.length, 'soft.solverU');
  const sU = new ArrayBuffer(SLOT * levels.length),
    sUf = new Float32Array(sU),
    sUu = new Uint32Array(sU);
  const solverBG = device.createBindGroup({
    layout: solverBGL,
    entries: [
      { binding: 0, resource: { buffer: solverUB, size: SUB } },
      ...[nodeBuf, groupBuf, tableBuf, solvedBuf, groupVisBuf, levelBuf].map((b, i) => ({
        binding: i + 1,
        resource: { buffer: b },
      })),
    ],
  });
  const strands = kit.strands;
  const sAB = new ArrayBuffer(Math.max(strands.length, 1) * 48);
  {
    const u = new Uint32Array(sAB),
      f = new Float32Array(sAB);
    strands.forEach((s, i) => {
      u.set([s.first, s.count, s.base, s.mat], i * 12);
      f.set([s.seed, s.radScale, s.cap, s.len, s.colorVar, s.aoScale, s.rmax, s.opacity ?? 1], i * 12 + 4);
    });
  }
  const strandBuf = storageBuffer(device, new Uint8Array(sAB), 'soft.strands');
  const matData = new Float32Array(Math.max(kit.materials.length, 1) * 32);
  kit.materials.forEach((m, i) => matData.set(m, i * 32));
  const matBuf = storageBuffer(device, matData, 'soft.mats');
  const NB = TUBE_LODS.length,
    NSH = 2;
  const bucketCap = Math.max(strands.length, 1);
  const visData = new Uint32Array(bucketCap * (NB + 2 * NSH));
  const visBuf = storageBuffer(device, visData.byteLength, 'soft.visible');
  const camUB = uniformBuffer(device, 16, 'soft.tubeCam');
  const camBG = device.createBindGroup({ layout: camBGL, entries: [{ binding: 0, resource: { buffer: camUB } }] });
  const SH_LODS = [3, 4];
  const meshInfo = buildMeshes(kit, device);
  const fadeData = new Float32Array(Math.max(kit.meshes.length, 1) * 4);
  const fadeBuf = storageBuffer(device, fadeData.byteLength, 'soft.fade');
  const meshEntries = [
    { binding: 0, resource: { buffer: nodeBuf } },
    { binding: 1, resource: { buffer: solvedBuf } },
    { binding: 4, resource: { buffer: matBuf } },
    { binding: 5, resource: { buffer: fadeBuf } },
  ];
  const guest = gpu.guest && kit.guest ? kit.guest : null;
  const drawBufs = [nodeBuf, solvedBuf, strandBuf, visBuf, matBuf, fadeBuf, meshInfo.vb];
  if (gpu.guest) drawBufs.push(guest ? guest.buffer : fadeBuf);
  const drawBG = device.createBindGroup({
    layout: drawBGL,
    entries: drawBufs.map((b, i) => ({ binding: i, resource: { buffer: b } })),
  });
  const sheets = new Map();
  const layers = new Map();
  let blank = null;
  kit.meshes.forEach((m, mi) => {
    if (!m.sheet || !m.idx.length) return;
    const org = kit.orgs[m.org],
      S = m.sheet;
    const mips = S.mips || (blank ||= bakeMips(new Float32Array(SHEET_RES * SHEET_RES).fill(1)));
    if (!layers.has(mips)) {
      layers.set(mips, layers.size);
      if (S.vein) layers.set(S.vein, layers.size);
    }
    const layer = layers.get(mips);
    if (!sheets.has(org.index)) sheets.set(org.index, []);
    sheets
      .get(org.index)
      .push({
        mi,
        spacing: S.spacing * org.scale,
        normal: kit.dirToWorld(org, [0, 0, 1]),
        layer,
        card: !!S.card,
        order: S.order || 0,
      });
    fadeData.set([S.card ? 1 : 0, layer, !S.card ? 0 : S.vein ? 4 : S.dark ? 3 : S.flip ? 2 : 1, S.edge || 0], mi * 4);
    S.mips = null;
  });
  device.queue.writeBuffer(fadeBuf, 0, fadeData);
  let sheetBG = null;
  if (sheets.size) {
    const tex = device.createTexture({
      label: 'soft.sheets',
      size: [SHEET_RES, SHEET_RES, layers.size],
      format: 'r8unorm',
      mipLevelCount: SHEET_MIPS,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    for (const [mips, layer] of layers)
      mips.forEach((d, l) => {
        const R = SHEET_RES >> l;
        device.queue.writeTexture({ texture: tex, mipLevel: l, origin: [0, 0, layer] }, d, { bytesPerRow: R }, [
          R,
          R,
          1,
        ]);
      });
    layers.clear();
    const smp = device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      maxAnisotropy: 4,
    });
    sheetBG = device.createBindGroup({
      layout: sheetBGL,
      entries: [
        ...meshEntries,
        { binding: 6, resource: tex.createView({ dimension: '2d-array' }) },
        { binding: 7, resource: smp },
      ],
    });
  }
  const sheetDraws = [];
  const orgs = kit.orgs;
  const counts = new Uint32Array(NB + 2 * NSH);
  const meshDraws = [];
  const meshShadowDraws = [[], []];
  const stats = { strands: 0, tris: 0, meshTris: 0, cardTris: 0, solvedGroups: 0 };
  let solvedOnce = false;
  const tmpCam = new Float32Array(4);
  function lodFor(s, pxPerM) {
    const lp = s.len * pxPerM,
      rp = s.rmax * pxPerM;
    const q = Math.sqrt(lp * Math.max(rp, 0.3)) * (s.lodBias || 1);
    if (q > 60) return 0;
    if (q > 30) return 1;
    if (q > 14) return 2;
    if (q > 6) return 3;
    return 4;
  }
  function cull(state) {
    const cam = state.camera;
    const pl = frustumPlanes(engine.viewProj);
    const H = engine.height;
    const pxPerMAt1 = H / (2 * Math.tan((cam.fovY * Math.PI) / 360));
    tmpCam[0] = 1 / pxPerMAt1;
    tmpCam[1] = MIN_RADIUS_PX;
    device.queue.writeBuffer(camUB, 0, tmpCam);
    counts.fill(0);
    meshDraws.length = 0;
    sheetDraws.length = 0;
    meshShadowDraws[0].length = 0;
    meshShadowDraws[1].length = 0;
    const shadowPl = engine.shadowMats ? engine.shadowMats.map((s) => frustumPlanes(s.mat)) : null;
    stats.strands = 0;
    stats.tris = 0;
    stats.meshTris = 0;
    stats.cardTris = 0;
    stats.solvedGroups = 0;
    for (const org of orgs) {
      if (org.disabled || org.hidden) {
        for (let g = 0; g < org.groupCount; g++) groupVis[org.groupStart + g] = 0;
        continue;
      }
      const c = org.centerW,
        r = hosted ? org.radius * org.scale * 1.45 + 0.2 : org.radius * org.scale * 1.3 + 0.1;
      const d = Math.max(
        Math.hypot(c[0] - cam.position[0], c[1] - cam.position[1], c[2] - cam.position[2]) - r * 0.5,
        0.3,
      );
      const vis = d < org.maxDist && sphereIn(pl, c, r);
      let shVis0 = false,
        shVis1 = false;
      if (org.shadow && shadowPl && d < 40) {
        shVis0 = d < 16 && sphereIn(shadowPl[0], c, r);
        shVis1 = sphereIn(shadowPl[1], c, r) && !shVis0 ? true : sphereIn(shadowPl[1], c, r) && d > 8;
      }
      const any = vis || shVis0 || shVis1;
      for (let g = 0; g < org.groupCount; g++) groupVis[org.groupStart + g] = any ? 1 : 0;
      if (any) stats.solvedGroups += org.groupCount;
      if (!any) continue;
      const pxPerM = pxPerMAt1 / d;
      for (const si of org.strands) {
        const s = strands[si];
        if (vis) {
          let l = lodFor(s, pxPerM);
          if (s.maxLod !== undefined) l = Math.max(l, 0);
          if (!(s.minPx && s.len * pxPerM < s.minPx)) {
            visData[l * bucketCap + counts[l]++] = si;
            stats.strands++;
            stats.tris += TUBE_LODS[l][0] * TUBE_LODS[l][1] * 2;
          }
        }
        if (!s.noShadow && (s.rmax * pxPerM > 0.35 || s.shadowAlways)) {
          if (shVis0) visData[(NB + 0) * bucketCap + counts[NB + 0]++] = si;
          if (shVis1) visData[(NB + 2) * bucketCap + counts[NB + 2]++] = si;
        }
      }
      let fade = 0;
      const want = d < org.lod[0] ? 1 : d < org.lod[1] ? 2 : 4;
      const list = vis ? sheets.get(org.index) : null;
      if (list)
        for (const sheet of list) {
          const dx = cam.position[0] - c[0],
            dy = cam.position[1] - c[1],
            dz = cam.position[2] - c[2],
            dl = Math.hypot(dx, dy, dz) || 1;
          if (sheet.card) {
            const m = meshInfo.ranges[sheet.mi];
            if (m.lodMask & want) {
              sheetDraws.push({ m, d: dl + sheet.order });
              stats.cardTris += m.count / 3;
            }
            continue;
          }
          const facing = Math.abs(dx * sheet.normal[0] + dy * sheet.normal[1] + dz * sheet.normal[2]) / dl;
          fade = sheetFade(((sheet.spacing * pxPerMAt1) / Math.max(dl, 0.1)) * Math.sqrt(Math.max(facing, 0.15)));
          if (fade > 0.002) {
            fadeData[sheet.mi * 4] = fade;
            sheetDraws.push({ m: meshInfo.ranges[sheet.mi], d: dl });
          }
        }
      for (const mi of org.meshes) {
        const m = meshInfo.ranges[mi];
        if (!m || m.count === 0 || m.sheet) continue;
        const lm = m.lodMask;
        if (lm === 0) {
          if (m.shadow) {
            if (shVis0) meshShadowDraws[0].push(m);
            if (shVis1) meshShadowDraws[1].push(m);
          }
          continue;
        }
        if (!(lm & want)) continue;
        if (m.sheetFade) fadeData[mi * 4] = fade;
        if (vis && !(m.sheetFade && fade > 0.998)) {
          meshDraws.push(m);
          stats.meshTris += m.count / 3;
        }
        if (m.shadow) {
          if (shVis0) meshShadowDraws[0].push(m);
          if (shVis1) meshShadowDraws[1].push(m);
        }
      }
    }
    if (!solvedOnce) {
      groupVis.fill(1);
      solvedOnce = true;
    }
    if (sheets.size) {
      device.queue.writeBuffer(fadeBuf, 0, fadeData);
      sheetDraws.sort((a, b) => b.d - a.d);
    }
    device.queue.writeBuffer(groupVisBuf, 0, groupVis);
    for (let b = 0; b < NB + 2 * NSH; b++)
      if (counts[b]) device.queue.writeBuffer(visBuf, b * bucketCap * 4, visData, b * bucketCap, counts[b]);
  }
  const repulsors = new Float32Array(64);
  const mod = {
    name: 'soft',
    stats,
    surge,
    baked,
    kit,
    solvedBuf,
    timings: { surgeMs: t1 - t0, bakeMs: t2 - t1, gpuSetupMs: performance.now() - t2 },
    setRepulsors(list) {
      repulsors.fill(0);
      list
        .slice(0, 8)
        .forEach((r, i) => repulsors.set([r.a[0], r.a[1], r.a[2], r.r, r.b[0], r.b[1], r.b[2], r.k ?? 1], i * 8));
    },
    update(encoder, state) {
      cull(state);
      for (let l = 0; l < levels.length; l++) {
        const o = (l * SLOT) / 4;
        sUf[o] = state.time;
        sUf[o + 1] = state.time / duration;
        sUf[o + 2] = duration;
        sUf[o + 3] = NT;
        sUu[o + 4] = groups.length;
        sUu[o + 5] = CLASS_NAMES.length;
        sUu[o + 6] = SEG;
        sUu[o + 7] = probeList.length;
        sUf.set(repulsors, o + 8);
        sUu[o + 72] = levels[l][0];
        sUu[o + 73] = levels[l][1];
      }
      device.queue.writeBuffer(solverUB, 0, sU);
      if (!groups.length) return;
      const enc = device.createCommandEncoder({ label: 'soft.solve' });
      const p = enc.beginComputePass({ label: 'soft.solve' });
      p.setPipeline(solverPipe);
      for (let l = 0; l < levels.length; l++) {
        if (!levels[l][1]) continue;
        p.setBindGroup(0, solverBG, [l * SLOT]);
        p.dispatchWorkgroups(Math.ceil(levels[l][1] / 64));
      }
      p.end();
      device.queue.submit([enc.finish()]);
    },
    drawShadow(pass, cascade) {
      const b = NB + cascade * 2,
        md = meshShadowDraws[cascade];
      const gd = guest && guest.shadow && guest.shadow(cascade);
      if (!counts[b] && !md.length && !gd) return;
      pass.setPipeline(shadowPipe);
      pass.setBindGroup(1, drawBG);
      pass.setIndexBuffer(meshInfo.ib, 'uint32');
      if (counts[b]) {
        const t = meshInfo.tubes[SH_LODS[cascade]];
        pass.drawIndexed(t.count, counts[b], t.first, 0, b * bucketCap);
      }
      for (const m of md) pass.drawIndexed(m.count, 1, m.first, 0, 0);
      if (gd) pass.drawIndexed(meshInfo.guest.count, guest.instances, meshInfo.guest.first, 0, 0);
    },
    drawOpaque(pass) {
      const gd = guest && (!guest.visible || guest.visible());
      if (!meshDraws.length && !stats.strands && !gd) return;
      pass.setBindGroup(2, drawBG);
      pass.setBindGroup(3, camBG);
      pass.setIndexBuffer(meshInfo.ib, 'uint32');
      for (const stage of ['pre', 'shade']) {
        pass.setPipeline(pipes[stage]);
        for (const m of meshDraws) pass.drawIndexed(m.count, 1, m.first, 0, m.id);
        for (let l = 0; l < NB; l++)
          if (counts[l]) {
            const t = meshInfo.tubes[l];
            pass.drawIndexed(t.count, counts[l], t.first, 0, l * bucketCap);
          }
        if (gd) pass.drawIndexed(meshInfo.guest.count, guest.instances, meshInfo.guest.first, 0, 0);
      }
    },
    drawTransparent(pass) {
      if (!sheetDraws.length) return;
      pass.setPipeline(sheetPipe);
      pass.setBindGroup(2, sheetBG);
      pass.setVertexBuffer(0, meshInfo.vb);
      pass.setIndexBuffer(meshInfo.ib, 'uint32');
      for (const { m } of sheetDraws) pass.drawIndexed(m.count, 1, m.first, 0, m.id);
    },
  };
  return mod;
}

function buildMeshes(kit, device) {
  let nv = 0,
    ni = 0;
  for (const m of kit.meshes) {
    nv += m.verts.length;
    ni += m.idx.length;
  }
  const G = kit.guest,
    gnv = G ? G.vertices.length / 12 : 0;
  if (G) {
    nv += gnv;
    ni += G.indices.length;
  }
  const vb = new ArrayBuffer(Math.max(nv, 1) * MESH_STRIDE),
    VS = MESH_STRIDE / 4;
  const f = new Float32Array(vb),
    u = new Uint32Array(vb);
  const tubeIdx = TUBE_LODS.map(([r, s]) => tubeIndices(r, s));
  const ib = new Uint32Array(ni + tubeIdx.reduce((a, t) => a + t.length, 0));
  const ranges = [];
  let vo = 0,
    io = 0;
  for (const m of kit.meshes) {
    const org = kit.orgs[m.org];
    const X = kit.dirToWorld(org, [1, 0, 0]),
      Y = kit.dirToWorld(org, [0, 1, 0]),
      Z = kit.dirToWorld(org, [0, 0, 1]);
    const sc = org.scale,
      P = org.pos;
    const x0 = X[0],
      x1 = X[1],
      x2 = X[2],
      y0 = Y[0],
      y1 = Y[1],
      y2 = Y[2],
      z0 = Z[0],
      z1 = Z[1],
      z2 = Z[2];
    const seeds = m.sheet && m.sheet.card ? null : featureSeeds(m);
    const V = m.verts,
      p0 = P[0],
      p1 = P[1],
      p2 = P[2],
      base = vo;
    for (let k = 0; k < V.length; k++) {
      const v = V[k],
        o = vo * VS;
      if (seeds) u[o + 20] = seeds[k] + base;
      let d = v.p,
        a = d[0] * sc,
        b = d[1] * sc,
        c = d[2] * sc;
      f[o] = x0 * a + y0 * b + z0 * c + p0;
      f[o + 1] = x1 * a + y1 * b + z1 * c + p1;
      f[o + 2] = x2 * a + y2 * b + z2 * c + p2;
      d = v.n;
      a = d[0];
      b = d[1];
      c = d[2];
      f[o + 3] = x0 * a + y0 * b + z0 * c;
      f[o + 4] = x1 * a + y1 * b + z1 * c;
      f[o + 5] = x2 * a + y2 * b + z2 * c;
      f[o + 6] = v.uv ? v.uv[0] : 0;
      f[o + 7] = v.uv ? v.uv[1] : 0;
      u[o + 8] = v.node;
      u[o + 9] = v.node2 ?? v.node;
      f[o + 10] = v.w || 0;
      f[o + 11] = v.along || 0;
      f[o + 12] = v.ao ?? 1;
      f[o + 13] = v.var ?? 0.5;
      f[o + 14] = v.mat ?? m.mat;
      f[o + 15] = v.radMM ?? 3;
      d = v.thin;
      if (m.sheet && m.sheet.card) {
        f[o + 19] = v.alpha ?? 1;
        if (!m.sheet.flip && !m.sheet.vein && V.length % 4 === 0) {
          const p = V[k & ~3].p,
            q = V[(k & ~3) + 2].p;
          a = ((p[0] + q[0]) / 2 - v.p[0]) * 0.5 * sc;
          b = ((p[1] + q[1]) / 2 - v.p[1]) * 0.5 * sc;
          c = ((p[2] + q[2]) / 2 - v.p[2]) * 0.5 * sc;
          f[o + 16] = x0 * a + y0 * b + z0 * c;
          f[o + 17] = x1 * a + y1 * b + z1 * c;
          f[o + 18] = x2 * a + y2 * b + z2 * c;
        }
      } else if (d) {
        a = d[0] * sc;
        b = d[1] * sc;
        c = d[2] * sc;
        f[o + 16] = x0 * a + y0 * b + z0 * c;
        f[o + 17] = x1 * a + y1 * b + z1 * c;
        f[o + 18] = x2 * a + y2 * b + z2 * c;
        f[o + 19] = (v.thinR || 0) * sc;
      }
      vo++;
    }
    for (let i = 0; i < m.idx.length; i++) ib[io + i] = m.idx[i] + base;
    ranges.push({
      id: ranges.length,
      sheet: !!m.sheet,
      sheetFade: m.sheetFade,
      first: io,
      count: m.idx.length,
      lodMask: m.lodMask ?? 7,
      shadow: m.shadow,
    });
    io += m.idx.length;
  }
  let guest = null;
  if (G) {
    for (let k = 0; k < gnv; k++) {
      f.set(G.vertices.subarray(k * 12, k * 12 + 8), (vo + k) * VS);
      f.set(G.vertices.subarray(k * 12 + 8, k * 12 + 12), (vo + k) * VS + 12);
    }
    for (let i = 0; i < G.indices.length; i++) ib[io + i] = 0x20000000 + vo + G.indices[i];
    guest = { first: io, count: G.indices.length };
    io += G.indices.length;
  }
  const tubes = tubeIdx.map((t) => {
    ib.set(t, io);
    io += t.length;
    return { first: io - t.length, count: t.length };
  });
  return {
    vb: createBuffer(device, new Uint8Array(vb), GPUBufferUsage.VERTEX | GPUBufferUsage.STORAGE, 'soft.meshVB'),
    ib: createBuffer(device, ib, GPUBufferUsage.INDEX, 'soft.meshIB'),
    ranges,
    tubes,
    guest,
  };
}

function featureSeeds(m) {
  const V = m.verts,
    I = m.idx,
    n = V.length;
  let any = false;
  for (let i = 0; i < n; i++)
    if (V[i].thin) {
      any = true;
      break;
    }
  if (!any) return null;
  const par = new Int32Array(n);
  for (let i = 0; i < n; i++) par[i] = i;
  const find = (a) => {
    while (par[a] !== a) {
      par[a] = par[par[a]];
      a = par[a];
    }
    return a;
  };
  for (let t = 0; t < I.length; t += 3) {
    if (!V[I[t]].thin) continue;
    const a = find(I[t]);
    par[find(I[t + 1])] = a;
    par[find(I[t + 2])] = a;
  }
  for (let i = 0; i < n; i++) par[i] = find(i);
  return par;
}
