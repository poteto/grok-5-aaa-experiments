import { LODS } from './mesh.js';
import { adaptGroup } from '../gi/adapt.js';
import { generateMeshes } from './generate.js';
import { SPECIES, HERO0 } from './species.js';
import { SHADE_WGSL, MATERIAL_WGSL, FRAG_WGSL } from './shade.wgsl.js';
import { CORE_WGSL, bodyOnlyWGSL } from './lean.wgsl.js';
import { SHADOW_WGSL } from './swim.wgsl.js';
import { HERO_MAT_WGSL, HERO_SHADE_WGSL } from './hero.wgsl.js';
import { reflectWGSL, FISH_LIGHT_WGSL, LIGHT_PASS_WGSL } from './reflect.wgsl.js';
import { multiscatterWGSL } from './multiscatter.js';

import { reefLife } from './reef-life.js';
import { attach as attachWall } from '../wall-life/index.js';
import { createLookPose } from './look-pose.js';
import { watchCanopy } from './xtr-canopy.js';
const INST_FLOATS = 28;
const STATE_STRIDE = 16;

const LOD_PX = [110, 56, 18, 0];
const LOD_PX_SCHOOL = [160, 64, 22, 0];

export function preload() {
  let meshes;
  try {
    const w = new Worker(new URL('./generate.worker.js', import.meta.url), { type: 'module' });
    meshes = new Promise((res) => {
      w.onmessage = (e) => {
        w.terminate();
        res(e.data);
      };
      w.onerror = (e) => {
        e.preventDefault?.();
        w.terminate();
        res(null);
      };
    });
  } catch {
    meshes = Promise.resolve(null);
  }
  return Promise.resolve({ meshes });
}

export function prepare({ engine, device }) {
  watchCanopy(device);
  const bgl = device.createBindGroupLayout({
    entries: [0, 1, 2, 3].map((b) => ({
      binding: b,
      visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
      buffer: { type: 'read-only-storage' },
    })),
  });
  const lightBgl = device.createBindGroupLayout({
    entries: [0, 1, 2].map((b) => ({
      binding: b,
      visibility: GPUShaderStage.COMPUTE,
      buffer: { type: b === 2 ? 'storage' : 'read-only-storage' },
    })),
  });
  const reflect = reflectWGSL(engine.lightingWGSL) + FISH_LIGHT_WGSL;
  const lightSrc = adaptGroup(
    engine.sharedWGSL(),
    {
      'fish.light': reflect + LIGHT_PASS_WGSL,
      'fish.body0': reflect + multiscatterWGSL() + bodyOnlyWGSL(SHADE_WGSL + MATERIAL_WGSL + FRAG_WGSL, 0),
      'fish.core': reflect + multiscatterWGSL() + SHADE_WGSL + MATERIAL_WGSL + FRAG_WGSL + CORE_WGSL,
      'fish.hero':
        reflect +
        multiscatterWGSL() +
        SHADE_WGSL +
        MATERIAL_WGSL +
        HERO_MAT_WGSL +
        FRAG_WGSL.replace('fn shadeFish(', 'fn shadeSmall(') +
        HERO_SHADE_WGSL,
    },
    'fish',
  )['fish.light'];
  const wgsl = reflect + multiscatterWGSL() + SHADE_WGSL + MATERIAL_WGSL + FRAG_WGSL;
  const hero =
    reflect +
    multiscatterWGSL() +
    SHADE_WGSL +
    MATERIAL_WGSL +
    HERO_MAT_WGSL +
    FRAG_WGSL.replace('fn shadeFish(', 'fn shadeSmall(') +
    HERO_SHADE_WGSL +
    `
fn shadeFish(iIn: VOut, front: bool) -> Shaded {
  let dUv = fwidth(iIn.uv);
  let dRay = fwidth(iIn.col.x);
  let dRest = length(fwidth(iIn.rest));
  heroDx = dpdx(iIn.rest); heroDy = dpdy(iIn.rest);
  let i = sanitize(iIn);
  let V = safeNormalize(frame.camPos.xyz - i.wpos, vec3f(0.0, 0.0, 1.0));
  return shadeHero(i, select(-i.nrm, i.nrm, front), V, dUv, dRay, dRest);
}
`;
  const pipeBody = {};
  for (const sp of [0, 4])
    pipeBody[sp] = engine.createPipeline({
      label: 'fish.body' + sp,
      wgsl: reflect + multiscatterWGSL() + bodyOnlyWGSL(SHADE_WGSL + MATERIAL_WGSL + FRAG_WGSL, sp),
      vertex: 'vs',
      fragment: 'fsOpaque',
      bindGroupLayouts: [bgl],
      cullMode: 'back',
    });
  return {
    bgl,
    lightBgl,
    pipeBody,
    pipeCore: engine.createPipeline({
      label: 'fish.core',
      wgsl: wgsl + CORE_WGSL,
      vertex: 'vsCore',
      fragment: 'fsCore',
      bindGroupLayouts: [bgl],
      cullMode: 'none',
    }),
    pipeLight: device.createComputePipeline({
      label: 'fish.light',
      layout: device.createPipelineLayout({ bindGroupLayouts: [engine.frameBGL, engine.lightBGL, lightBgl] }),
      compute: {
        module: device.createShaderModule({ label: 'fish.light', code: engine.sharedWGSL() + '\n' + lightSrc }),
        entryPoint: 'csLight',
      },
    }),
    pipeOpaque: engine.createPipeline({
      label: 'fish.opaque',
      wgsl,
      vertex: 'vs',
      fragment: 'fsOpaque',
      bindGroupLayouts: [bgl],
      cullMode: 'none',
    }),
    pipeFin: engine.createPipeline({
      label: 'fish.fin',
      wgsl,
      vertex: 'vs',
      fragment: 'fsFin',
      bindGroupLayouts: [bgl],
      cullMode: 'none',
      transparent: true,
    }),
    pipeHero: engine.createPipeline({
      label: 'fish.hero',
      wgsl: hero,
      vertex: 'vs',
      fragment: 'fsOpaque',
      bindGroupLayouts: [bgl],
      cullMode: 'none',
    }),
    pipeHeroFin: engine.createPipeline({
      label: 'fish.heroFin',
      wgsl: hero,
      vertex: 'vsFin',
      fragment: 'fsFin',
      bindGroupLayouts: [bgl],
      cullMode: 'none',
      transparent: true,
    }),
    pipeShadow: engine.createShadowPipeline({ label: 'fish.shadow', wgsl: SHADOW_WGSL, bindGroupLayouts: [bgl] }),
  };
}

export default async function create(ctx) {
  const { engine, device } = ctx;
  const t0 = performance.now();
  const { bgl, lightBgl, pipeLight, pipeOpaque, pipeFin, pipeHero, pipeHeroFin, pipeShadow, pipeCore, pipeBody } =
    ctx.prepared || prepare(ctx);
  const schools = await reefLife(ctx);
  const N = schools.count;
  ctx.shared.fish = schools;
  const state = new Float32Array(N * STATE_STRIDE);
  const instData = new Float32Array(N * INST_FLOATS);
  const gen = (ctx.preloaded && (await ctx.preloaded.meshes)) || generateMeshes();
  const { infoData } = gen;
  const upload = (arr, usage) => {
    const b = device.createBuffer({
      size: arr.byteLength,
      usage: usage | GPUBufferUsage.COPY_DST,
      mappedAtCreation: true,
    });
    new Uint8Array(b.getMappedRange()).set(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength));
    b.unmap();
    return b;
  };
  const meshes = gen.meshes.map((lods) =>
    lods.map((m) => ({
      vb: upload(m.vertices, GPUBufferUsage.VERTEX),
      ib: upload(m.indices, GPUBufferUsage.INDEX),
      fmt: m.indices instanceof Uint32Array ? 'uint32' : 'uint16',
      count: m.count,
      opaque: m.opaque,
      body: m.body,
      tris: m.count / 3,
    })),
  );
  const triTotal = meshes.map((lods) => lods.map((l) => l.tris).join('/'));
  const mkBuf = (size, usage) =>
    device.createBuffer({ size: Math.max(16, size), usage: usage | GPUBufferUsage.COPY_DST });
  const instBuf = mkBuf(N * INST_FLOATS * 4, GPUBufferUsage.STORAGE);
  const infoBuf = mkBuf(infoData.byteLength, GPUBufferUsage.STORAGE);
  device.queue.writeBuffer(infoBuf, 0, infoData);
  const NB = SPECIES.length * LODS.length;
  const remapCap = N * 4 + NB * 3;
  const remap = new Uint32Array(remapCap);
  const remapBuf = mkBuf(remapCap * 4, GPUBufferUsage.STORAGE);
  const lightBuf = mkBuf(N * 96, GPUBufferUsage.STORAGE);
  const bind = (layout, bufs) =>
    device.createBindGroup({ layout, entries: bufs.map((buffer, binding) => ({ binding, resource: { buffer } })) });
  const bg = bind(bgl, [instBuf, infoBuf, remapBuf, lightBuf]);
  const lightBg = bind(lightBgl, [instBuf, remapBuf, lightBuf]);
  const bucketCount = new Uint32Array(NB * 3);
  const bucketStart = new Uint32Array(NB * 3);
  const assign = new Int32Array(N * 3);
  const sortKey = new Float32Array(N);
  const stats = { visible: 0, tris: 0, shadowTris: 0, lod: [0, 0, 0, 0] };
  const planes = new Float32Array(24);
  const finTransparentLOD = 2;
  const softEdge = (sp, lod) => lod >= 2 && sp < HERO0 && sp !== 0 && sp !== 4;
  const SHELL_BIT = 0x80000000;
  let shellBase = 0;
  function extractPlanes(m) {
    const r = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
    const r0 = r(0),
      r1 = r(1),
      r2 = r(2),
      r3 = r(3);
    const ps = [
      r3.map((v, k) => v + r0[k]),
      r3.map((v, k) => v - r0[k]),
      r3.map((v, k) => v + r1[k]),
      r3.map((v, k) => v - r1[k]),
      r3.map((v, k) => v - r2[k]),
    ];
    ps.forEach((p, i) => {
      const l = Math.hypot(p[0], p[1], p[2]);
      for (let k = 0; k < 4; k++) planes[i * 4 + k] = p[k] / l;
    });
  }
  function inFrustum(x, y, z, rad) {
    for (let i = 0; i < 5; i++)
      if (planes[i * 4] * x + planes[i * 4 + 1] * y + planes[i * 4 + 2] * z + planes[i * 4 + 3] < -rad) return false;
    return true;
  }
  function inShadow(m, x, y, z, rad, sx, sy) {
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12],
      cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    return Math.abs(cx) < 1 + rad * sx && Math.abs(cy) < 1 + rad * sy;
  }
  const fill = new Uint32Array(NB * 3),
    backToFront = (p, q) => sortKey[q] - sortKey[p];
  const lookPose = createLookPose(ctx, schools, INST_FLOATS);
  let lastT = NaN;
  function preUpdate(st) {
    const t = st.time;
    if (t !== lastT) {
      schools.evaluate(t, state);
      lookPose.apply(t, state, instData);
      lastT = t;
    }
    for (let i = 0; i < N; i++) {
      const o = i * INST_FLOATS;
      instData[o + 16] = schools.species[i];
      instData[o + 17] = 1;
      instData[o + 18] = 0;
      instData[o + 19] = 0;
    }
  }
  function update(enc, st) {
    const cam = engine.camera;
    const vp = engine.viewProj;
    extractPlanes(vp);
    const H = engine.height;
    const focal = (H * 0.5) / Math.tan((cam.fovY * Math.PI) / 360);
    const cp = cam.position;
    bucketCount.fill(0);
    stats.visible = 0;
    stats.tris = 0;
    stats.shadowTris = 0;
    stats.lod.fill(0);
    const sm = engine.shadowMats,
      m0 = sm && sm[0].mat,
      sx0 = m0 ? Math.hypot(m0[0], m0[4], m0[8]) : 0,
      sy0 = m0 ? Math.hypot(m0[1], m0[5], m0[9]) : 0;
    for (let i = 0; i < N; i++) {
      const o = i * INST_FLOATS;
      const x = instData[o],
        y = instData[o + 1],
        z = instData[o + 2],
        size = instData[o + 3];
      const sp = schools.species[i];
      const rad = size * 0.75,
        vis = inFrustum(x, y, z, rad);
      assign[i * 3] = -1;
      assign[i * 3 + 1] = -1;
      assign[i * 3 + 2] = -1;
      if (!vis && (!sm || size < 0.3)) continue;
      const d = Math.max(Math.hypot(x - cp[0], y - cp[1], z - cp[2]), 0.05);
      const px = ((size * focal) / d) * (1080 / H);
      instData[i * INST_FLOATS + 18] = px;
      let lod = 0;
      const LP = sp === 0 ? LOD_PX_SCHOOL : LOD_PX;
      while (lod < 3 && px < LP[lod]) lod++;
      instData[i * INST_FLOATS + 19] = softEdge(sp, lod) ? 1 : 0;
      if (vis && px > 8) {
        const b = sp * 4 + lod;
        assign[i * 3] = b;
        bucketCount[b]++;
        stats.visible++;
        stats.lod[lod]++;
        stats.tris += meshes[sp][lod].tris;
        sortKey[i] = d;
      }
      if (!sm || size < 0.3 || d > 9) continue;
      if (!inShadow(m0, x, y, z, rad + 0.5, sx0, sy0)) continue;
      const sl = Math.min(3, Math.max(lod, 1) + 1);
      const b = NB + sp * 4 + sl;
      assign[i * 3 + 1] = b;
      bucketCount[b]++;
      stats.shadowTris += meshes[sp][sl].tris;
    }
    let acc = 0;
    for (let b = 0; b < NB * 3; b++) {
      bucketStart[b] = acc;
      acc += bucketCount[b];
    }
    fill.fill(0);
    for (let i = 0; i < N; i++)
      for (let k = 0; k < 2; k++) {
        const b = assign[i * 3 + k];
        if (b >= 0) remap[bucketStart[b] + fill[b]++] = i;
      }
    for (let b = 0; b < NB; b++) {
      const n = bucketCount[b];
      if (n < 2 || ((b & 3) > finTransparentLOD && !softEdge(b >> 2, b & 3))) continue;
      const s0 = bucketStart[b];
      remap.subarray(s0, s0 + n).sort(backToFront);
    }
    shellBase = acc;
    const mainN = bucketStart[NB];
    for (let k = 0; k < mainN; k++) remap[acc + k] = (remap[k] | SHELL_BIT) >>> 0;
    acc += mainN;
    device.queue.writeBuffer(instBuf, 0, instData);
    device.queue.writeBuffer(remapBuf, 0, remap, 0, Math.max(acc, 4));
  }
  const HB = HERO0 * 4;
  const opaquePipe = (sp, lod) => (softEdge(sp, lod) ? pipeCore : (lod >= 2 && pipeBody[sp]) || pipeOpaque);
  const opaquePipes = [pipeOpaque, pipeBody[0], pipeBody[4], pipeCore];
  function drawBuckets(pass, b0, mode, from = 0, to = NB, only = null) {
    for (let b = from; b < to; b++) {
      const n = bucketCount[b0 + b];
      if (!n) continue;
      const sp = b >> 2,
        lod = b & 3;
      if (only && (opaquePipe(sp, lod) !== only || (lod < 2 && pipeBody[sp]))) continue;
      const m = meshes[sp][lod];
      pass.setVertexBuffer(0, m.vb);
      pass.setIndexBuffer(m.ib, m.fmt);
      const first = bucketStart[b0 + b];
      if (mode !== 'shadow' && softEdge(sp, lod)) {
        if (mode === 'fin') pass.drawIndexed(m.count, n, 0, 0, first + shellBase);
        else pass.drawIndexed(m.opaque, n, 0, 0, first);
      } else if (mode === 'opaque') {
        const cnt = lod <= finTransparentLOD ? m.opaque : m.count;
        pass.drawIndexed(cnt, n, 0, 0, first);
      } else if (mode === 'fin') {
        if (lod <= finTransparentLOD) pass.drawIndexed(m.count - m.opaque, n, m.opaque, 0, first);
      } else {
        pass.drawIndexed(m.count, n, 0, 0, first);
      }
    }
  }
  const mod = {
    name: 'fish',
    link: () => attachWall(ctx, mod),
    preUpdate,
    update,
    afterShadow(enc) {
      if (!stats.visible) return;
      const pass = enc.beginComputePass({ label: 'fish.light' });
      pass.setPipeline(pipeLight);
      pass.setBindGroup(0, engine.frameBG);
      pass.setBindGroup(1, engine.lightBG);
      pass.setBindGroup(2, lightBg);
      pass.dispatchWorkgroups(Math.ceil(stats.visible / 64));
      pass.end();
    },
    drawShadow(pass, c) {
      pass.setPipeline(pipeShadow);
      pass.setBindGroup(1, bg);
      drawBuckets(pass, NB * (1 + c), 'shadow');
    },
    drawOpaque(pass) {
      pass.setBindGroup(2, bg);
      for (const p of opaquePipes) {
        pass.setPipeline(p);
        drawBuckets(pass, 0, 'opaque', 0, HB, p);
      }
      for (const sp of [0, 4])
        for (let l = 0; l < 2; l++) {
          const b = sp * 4 + l,
            n = bucketCount[b];
          if (!n) continue;
          const m = meshes[sp][l];
          pass.setVertexBuffer(0, m.vb);
          pass.setIndexBuffer(m.ib, m.fmt);
          pass.setPipeline(pipeBody[sp]);
          pass.drawIndexed(m.body, n, 0, 0, bucketStart[b]);
          pass.setPipeline(pipeOpaque);
          pass.drawIndexed(m.opaque - m.body, n, m.body, 0, bucketStart[b]);
        }
      pass.setPipeline(pipeHero);
      drawBuckets(pass, 0, 'opaque', HB);
    },
    drawTransparent(pass) {
      pass.setPipeline(pipeFin);
      pass.setBindGroup(2, bg);
      drawBuckets(pass, 0, 'fin', 0, HB);
      pass.setPipeline(pipeHeroFin);
      drawBuckets(pass, 0, 'fin', HB);
    },
    stats: () => ({ ...stats, lod: [...stats.lod], count: N, meshTris: triTotal, schools: schools.info }),
    schools,
  };
  mod.loadMs = performance.now() - t0;
  return mod;
}
