import { shaderModule, uniformBuffer } from '../../../engine/gpu.js';
import { DEFAULT_LIGHTING_WGSL } from '../../../engine/shaders.js';

export const SWELL_DIR = [Math.cos(0.35), Math.sin(0.35)];
const WAVES = [
  [3, 0.22, 0, 0.0],
  [4, 0.12, 8, 1.3],
  [5, 0.08, -12, 4.1],
  [6, 0.06, 20, 2.2],
  [1, 0.03, 0, 0.6],
];
function waveK(omega, h) {
  const g = 9.81,
    mu = (omega * omega * h) / g;
  let kh = (mu + Math.pow(mu, 1.986) * Math.exp(-1.863 - 1.198 * Math.pow(mu, 1.366))) / Math.sqrt(Math.tanh(mu));
  for (let i = 0; i < 2; i++) kh = (kh * kh + mu * Math.cosh(kh) ** 2) / (kh + 0.5 * Math.sinh(2 * kh));
  return kh / h;
}
const waveCache = new Map();
function waveSet(duration) {
  if (waveCache.has(duration)) return waveCache.get(duration);
  const base = Math.atan2(SWELL_DIR[1], SWELL_DIR[0]);
  const set = WAVES.map(([n, a, deg, ph]) => {
    const om = (2 * Math.PI * n) / duration,
      al = base + (deg * Math.PI) / 180;
    return { n, a, om, ph, ex: Math.cos(al), ez: Math.sin(al), kRef: waveK(om, 15) };
  });
  waveCache.set(duration, set);
  return set;
}

export function fallbackSurge(p, t, duration, out = [0, 0, 0], bed = p[1] - 0.4) {
  const h = Math.max(-bed, 2.0);
  const z = Math.min(Math.max(p[1] - bed, 0.05), h);
  let ux = 0,
    uy = 0,
    uz = 0;
  const set = waveSet(duration);
  for (let j = 0; j < set.length; j++) {
    const w = set[j];
    const k = waveK(w.om, h);
    const psi = w.om * t - w.kRef * (p[0] * w.ex + p[2] * w.ez) + w.ph;
    const sh = Math.sinh(k * h);
    let c = Math.cos(psi);
    if (j === 0) c += 0.1 * Math.cos(2 * psi);
    const uh = ((w.a * w.om * Math.cosh(k * z)) / sh) * c;
    ux += uh * w.ex;
    uz += uh * w.ez;
    uy -= ((w.a * w.om * Math.sinh(k * z)) / sh) * Math.sin(psi);
  }
  const z0 = 0.02,
    Uref = 0.06;
  const uc = Uref * Math.min(Math.log((z + z0) / z0) / Math.log((1 + z0) / z0), 1.6);
  const ca = Math.atan2(SWELL_DIR[1], SWELL_DIR[0]) + 0.52;
  out[0] = ux + uc * Math.cos(ca);
  out[1] = uy;
  out[2] = uz + uc * Math.sin(ca);
  return out;
}

const PROBE_FS = (n) => `
@group(2) @binding(0) var<uniform> probeU: array<vec4f, ${n}>;
struct VOut { @builtin(position) pos: vec4f };
@vertex fn vsProbe(@builtin(vertex_index) vi: u32) -> VOut {
  var o: VOut; let p = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u)); o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0); return o;
}
@fragment fn fsProbe(i: VOut) -> @location(0) vec4f {
  let k = u32(i.pos.x);
  return vec4f(surfaceSurge(probeU[k].xyz), 1.0);
}
`;

function findTimeOffsets(engine) {
  const saveT = engine.time;
  const f = engine.frameData;
  engine.time = 1.2345678;
  engine.packFrame(1 / 60);
  const a = Float32Array.from(f);
  engine.time = 2.3456789;
  engine.packFrame(1 / 60);
  const b = Float32Array.from(f);
  engine.time = saveT;
  const tIdx = [],
    pIdx = [];
  for (let i = 0; i < f.length; i++) {
    if (Math.abs(a[i] - 1.2345678) < 1e-5 && Math.abs(b[i] - 2.3456789) < 1e-5) tIdx.push(i);
    else if (Math.abs(a[i] - 1.2345678 / engine.duration) < 1e-6 && Math.abs(b[i] - 2.3456789 / engine.duration) < 1e-6)
      pIdx.push(i);
  }
  return { tIdx, pIdx };
}

export async function captureSurge(ctx, probes, nT = 288, beds = null) {
  const { engine, device, shared } = ctx;
  const duration = ctx.layout.DURATION;
  const nP = probes.length;
  const data = new Float32Array(nT * nP * 3);
  let source = 'shared';
  const w = shared?.water;
  const velFn = w && (w.surgeVelocity || w.surfaceSurge || w.surgeAt || w.surge);
  const dispFn = w && w.surgeDisplacement;
  const vec = (r) =>
    Array.isArray(r) || ArrayBuffer.isView(r) ? r : r?.velocity || r?.v || [r?.x || 0, r?.y || 0, r?.z || 0];
  const sampleCpu = (fn, out) => {
    for (let j = 0; j < nT; j++)
      for (let i = 0; i < nP; i++) {
        const v = vec(fn.call(w, probes[i], (j / nT) * duration));
        out[(j * nP + i) * 3] = v[0] || 0;
        out[(j * nP + i) * 3 + 1] = v[1] || 0;
        out[(j * nP + i) * 3 + 2] = v[2] || 0;
      }
    return out.some((x) => Math.abs(x) > 1e-6);
  };
  let disp = null;
  if (typeof dispFn === 'function') {
    try {
      const d = new Float32Array(nT * nP * 3);
      if (sampleCpu(dispFn, d)) disp = d;
    } catch (e) {
      console.warn('soft: shared.water.surgeDisplacement failed', e);
    }
  }
  if (typeof velFn === 'function') {
    try {
      if (sampleCpu(velFn, data)) {
        if (disp) mergeDispVelocity(data, disp, nT, nP, duration);
        return { nT, nP, data, disp, source: disp ? 'shared-cpu+disp' : 'shared-cpu' };
      }
    } catch (e) {
      console.warn('soft: shared.water surge query failed', e);
    }
  }
  if (disp) {
    data.fill(0);
    mergeDispVelocity(data, disp, nT, nP, duration);
    return { nT, nP, data, disp, source: 'shared-cpu-disp' };
  }
  if (engine.lightingWGSL !== DEFAULT_LIGHTING_WGSL)
    try {
      const ok = await gpuProbe(ctx, probes, nT, data);
      if (ok) return { nT, nP, data, source };
    } catch (e) {
      console.warn('soft: GPU surge probe failed', e);
    }
  source = 'fallback';
  const v = [0, 0, 0];
  for (let j = 0; j < nT; j++)
    for (let i = 0; i < nP; i++) {
      fallbackSurge(probes[i], (j / nT) * duration, duration, v, beds ? beds[i] : probes[i][1] - 0.4);
      data.set(v, (j * nP + i) * 3);
    }
  return { nT, nP, data, source };
}

function mergeDispVelocity(vel, disp, nT, nP, duration) {
  const K = Math.min(Math.floor(nT / 2) - 1, 64);
  const cosT = new Float64Array(nT),
    sinT = new Float64Array(nT);
  for (let j = 0; j < nT; j++) {
    cosT[j] = Math.cos((2 * Math.PI * j) / nT);
    sinT[j] = Math.sin((2 * Math.PI * j) / nT);
  }
  for (let i = 0; i < nP; i++)
    for (let c = 0; c < 3; c++) {
      let mean = 0;
      for (let j = 0; j < nT; j++) mean += vel[(j * nP + i) * 3 + c];
      mean /= nT;
      const out = new Float64Array(nT).fill(mean);
      for (let k = 1; k <= K; k++) {
        let re = 0,
          im = 0;
        for (let j = 0; j < nT; j++) {
          const x = disp[(j * nP + i) * 3 + c];
          const a = (k * j) % nT;
          re += x * cosT[a];
          im -= x * sinT[a];
        }
        re /= nT;
        im /= nT;
        const om = (2 * Math.PI * k) / duration;
        const vr = -om * im,
          vi = om * re;
        const f = k === nT / 2 ? 1 : 2;
        if (k === nT / 2) continue;
        for (let j = 0; j < nT; j++) {
          const a = (k * j) % nT;
          out[j] += f * (vr * cosT[a] - vi * sinT[a]);
        }
      }
      for (let j = 0; j < nT; j++) vel[(j * nP + i) * 3 + c] = out[j];
    }
}

async function gpuProbe(ctx, probes, nT, data) {
  const { engine, device } = ctx;
  const duration = ctx.layout.DURATION;
  const nP = probes.length;
  const MAXP = 256;
  if (nP > MAXP) throw new Error('too many probes');
  const { tIdx, pIdx } = findTimeOffsets(engine);
  if (!tIdx.length) return false;
  const bgl = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }],
  });
  const pu = uniformBuffer(device, MAXP * 16, 'soft.probeU');
  const pd = new Float32Array(MAXP * 4);
  probes.forEach((p, i) => pd.set([p[0], p[1], p[2], 1], i * 4));
  device.queue.writeBuffer(pu, 0, pd);
  const pbg = device.createBindGroup({ layout: bgl, entries: [{ binding: 0, resource: { buffer: pu } }] });
  const mod = shaderModule(device, engine.sharedWGSL() + PROBE_FS(MAXP), 'soft.probe');
  const pipe = device.createRenderPipeline({
    label: 'soft.probe',
    layout: device.createPipelineLayout({ bindGroupLayouts: [engine.frameBGL, engine.lightBGL, bgl] }),
    vertex: { module: mod, entryPoint: 'vsProbe' },
    fragment: { module: mod, entryPoint: 'fsProbe', targets: [{ format: 'rgba32float' }] },
  });
  const tex = device.createTexture({
    size: [nP, 1],
    format: 'rgba32float',
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
  });
  const view = tex.createView();
  const rowBytes = Math.ceil((nP * 16) / 256) * 256;
  const rb = device.createBuffer({ size: rowBytes * nT, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const earlier = engine.modules.slice();
  const saveT = engine.time,
    saveSurge = engine.surge.slice();
  const frameUB = uniformBuffer(device, 1024, 'soft.probeFrame');
  const fbg = device.createBindGroup({
    layout: engine.frameBGL,
    entries: [
      { binding: 0, resource: { buffer: frameUB } },
      { binding: 1, resource: engine.shadowTex.createView({ dimension: '2d-array' }) },
      { binding: 2, resource: engine.samplers.shadow },
      { binding: 3, resource: engine.samplers.linearClamp },
      { binding: 4, resource: engine.samplers.linearRepeat },
    ],
  });
  const runEarlier = (t, enc) => {
    const state = { time: t, dt: 1 / 60, camera: engine.camera, engine, frameIndex: engine.frameIndex };
    for (const m of earlier) {
      try {
        m.preUpdate?.(state);
      } catch (e) {}
    }
    engine.time = t;
    engine.packFrame(1 / 60);
    if (enc)
      for (const m of earlier) {
        try {
          m.update?.(enc, state);
        } catch (e) {}
      }
  };
  const sampleOnce = (j, slot) => {
    const t = (j / nT) * duration;
    const enc = device.createCommandEncoder();
    runEarlier(t, enc);
    const f = Float32Array.from(engine.frameData);
    for (const i of tIdx) f[i] = t;
    for (const i of pIdx) f[i] = t / duration;
    device.queue.writeBuffer(frameUB, 0, f);
    const pass = enc.beginRenderPass({
      colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
    });
    pass.setPipeline(pipe);
    pass.setBindGroup(0, fbg);
    pass.setBindGroup(1, engine.lightBG);
    pass.setBindGroup(2, pbg);
    pass.draw(3);
    pass.end();
    enc.copyTextureToBuffer({ texture: tex }, { buffer: rb, offset: slot * rowBytes, bytesPerRow: rowBytes }, [nP, 1]);
    device.queue.submit([enc.finish()]);
  };
  const testJ = [0, Math.floor(nT / 3), Math.floor((2 * nT) / 3)];
  testJ.forEach((j, i) => sampleOnce(j, i));
  await rb.mapAsync(GPUMapMode.READ, 0, rowBytes * 3);
  const test = new Float32Array(rb.getMappedRange(0, rowBytes * 3).slice(0));
  rb.unmap();
  let tmax = 0;
  for (let i = 0; i < 3; i++)
    for (let k = 0; k < nP; k++)
      for (let c = 0; c < 3; c++) tmax = Math.max(tmax, Math.abs(test[(i * rowBytes) / 4 + k * 4 + c]) || 0);
  if (tmax > 1e-5) for (let j = 0; j < nT; j++) sampleOnce(j, j);
  {
    const enc = device.createCommandEncoder();
    engine.surge = saveSurge;
    runEarlier(saveT, enc);
    device.queue.submit([enc.finish()]);
  }
  if (tmax <= 1e-5) {
    rb.destroy();
    tex.destroy();
    pu.destroy();
    frameUB.destroy();
    return false;
  }
  await rb.mapAsync(GPUMapMode.READ);
  const raw = new Float32Array(rb.getMappedRange().slice(0));
  rb.unmap();
  let maxAbs = 0,
    varies = 0;
  for (let j = 0; j < nT; j++)
    for (let i = 0; i < nP; i++)
      for (let c = 0; c < 3; c++) {
        const v = raw[(j * rowBytes) / 4 + i * 4 + c];
        const val = Number.isFinite(v) ? v : 0;
        data[(j * nP + i) * 3 + c] = val;
        maxAbs = Math.max(maxAbs, Math.abs(val));
        varies = Math.max(varies, Math.abs(val - raw[i * 4 + c]));
      }
  rb.destroy();
  tex.destroy();
  pu.destroy();
  frameUB.destroy();
  return maxAbs > 1e-4 && varies > 1e-4;
}
