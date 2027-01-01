const PROBE_WGSL = `
@group(2) @binding(0) var<storage, read> probePts: array<vec4f>;
@group(2) @binding(1) var<storage, read_write> probeOut: array<vec4f>;
@group(2) @binding(2) var<uniform> probeIdx: vec4u;
@compute @workgroup_size(16) fn probeMain(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= probeIdx.y) { return; }
  probeOut[probeIdx.x * probeIdx.y + id.x] = vec4f(surfaceSurge(probePts[id.x].xyz), 1.0);
}
`;

async function probeSurge(engine, water, pts, nT) {
  const device = engine.device;
  const nP = pts.length;
  const ptData = new Float32Array(nP * 4);
  pts.forEach((p, i) => ptData.set([p[0], p[1], p[2], 1], i * 4));
  const ptBuf = device.createBuffer({
    size: ptData.byteLength,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(ptBuf, 0, ptData);
  const outBuf = device.createBuffer({ size: nT * nP * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const idxBuf = device.createBuffer({ size: 256 * nT, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const idxData = new Uint32Array(64 * nT);
  for (let i = 0; i < nT; i++) {
    idxData[i * 64] = i;
    idxData[i * 64 + 1] = nP;
  }
  device.queue.writeBuffer(idxBuf, 0, idxData);
  const bgl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform', hasDynamicOffset: true } },
    ],
  });
  let pipe;
  try {
    const module = device.createShaderModule({ code: engine.sharedWGSL() + PROBE_WGSL });
    const info = await module.getCompilationInfo();
    if (info.messages.some((m) => m.type === 'error')) return null;
    pipe = await device.createComputePipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [engine.frameBGL, engine.lightBGL, bgl] }),
      compute: { module, entryPoint: 'probeMain' },
    });
  } catch (e) {
    return null;
  }
  const bg = device.createBindGroup({
    layout: bgl,
    entries: [
      { binding: 0, resource: { buffer: ptBuf } },
      { binding: 1, resource: { buffer: outBuf } },
      { binding: 2, resource: { buffer: idxBuf, size: 16 } },
    ],
  });
  const saved = { time: engine.time, surge: engine.surge.slice(), cam: engine.camera };
  const D = engine.duration;
  for (let i = 0; i < nT; i++) {
    const t = (i / nT) * D;
    engine.time = t;
    const enc = device.createCommandEncoder();
    const state = { time: t, dt: 1 / 60, camera: engine.camera, engine, frameIndex: engine.frameIndex };
    try {
      for (const u of engine.updaters) u(state);
      water?.preUpdate?.(state);
      engine.packFrame(1 / 60);
      water?.update?.(enc, state);
    } catch (e) {}
    const pass = enc.beginComputePass();
    pass.setPipeline(pipe);
    pass.setBindGroup(0, engine.frameBG);
    pass.setBindGroup(1, engine.lightBG);
    pass.setBindGroup(2, bg, [i * 256]);
    pass.dispatchWorkgroups(Math.ceil(nP / 16));
    pass.end();
    device.queue.submit([enc.finish()]);
  }
  const rb = device.createBuffer({ size: nT * nP * 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const enc = device.createCommandEncoder();
  enc.copyBufferToBuffer(outBuf, 0, rb, 0, nT * nP * 16);
  device.queue.submit([enc.finish()]);
  await rb.mapAsync(GPUMapMode.READ);
  const out = new Float32Array(rb.getMappedRange().slice(0));
  rb.unmap();
  engine.time = saved.time;
  const st = { time: saved.time, dt: 1 / 60, camera: saved.cam, engine, frameIndex: engine.frameIndex };
  try {
    for (const u of engine.updaters) u(st);
    water?.preUpdate?.(st);
    engine.surge = saved.surge;
    engine.packFrame(1 / 60);
    const e2 = device.createCommandEncoder();
    water?.update?.(e2, st);
    device.queue.submit([e2.finish()]);
  } catch (e) {
    engine.surge = saved.surge;
  }
  [ptBuf, outBuf, idxBuf, rb].forEach((b) => b.destroy());
  return out;
}

function analyze(sig, nT, K) {
  const mean = [0, 0, 0];
  for (let i = 0; i < nT; i++) for (let a = 0; a < 3; a++) mean[a] += sig[i * 3 + a] / nT;
  const re = new Float64Array(K * 3),
    im = new Float64Array(K * 3);
  for (let k = 1; k <= K; k++) {
    for (let i = 0; i < nT; i++) {
      const ph = (2 * Math.PI * k * i) / nT,
        c = Math.cos(ph),
        s = Math.sin(ph);
      for (let a = 0; a < 3; a++) {
        const v = sig[i * 3 + a] - mean[a];
        re[(k - 1) * 3 + a] += (v * c * 2) / nT;
        im[(k - 1) * 3 + a] -= (v * s * 2) / nT;
      }
    }
  }
  return { mean, re, im };
}

export const SURGE_HARMONICS = 12;

export async function buildSurgeModel(engine, pts) {
  const water =
    engine.modules.find((m) => m.name === 'water') ||
    engine.modules.find((m) => m !== undefined && m.preUpdate && m.name !== 'particles');
  const nT = 144;
  let raw = null;
  try {
    raw = await probeSurge(engine, water, pts, nT);
  } catch (e) {
    console.warn('particles: surge probe failed', e);
  }
  return fitVelocity(raw, pts, nT);
}

function fitVelocity(raw, pts, nT) {
  const K = SURGE_HARMONICS,
    nP = pts.length;
  const model = { K, nP, pts, data: new Float32Array(nP * (1 + 2 * K) * 4), strength: 0, mean: [0, 0, 0] };
  if (!raw) return model;
  let energy = 0;
  for (let p = 0; p < nP; p++) {
    const sig = new Float32Array(nT * 3);
    for (let i = 0; i < nT; i++)
      for (let a = 0; a < 3; a++) {
        const v = raw[(i * nP + p) * 4 + a];
        sig[i * 3 + a] = Number.isFinite(v) ? v : 0;
      }
    const { mean, re, im } = analyze(sig, nT, K);
    const o = p * (1 + 2 * K) * 4;
    model.data.set([mean[0], mean[1], mean[2], 0], o);
    for (let k = 0; k < K; k++) {
      for (let a = 0; a < 3; a++) {
        model.data[o + (1 + 2 * k) * 4 + a] = re[k * 3 + a];
        model.data[o + (2 + 2 * k) * 4 + a] = im[k * 3 + a];
        energy += re[k * 3 + a] ** 2 + im[k * 3 + a] ** 2;
      }
    }
    for (let a = 0; a < 3; a++) model.mean[a] += mean[a] / nP;
  }
  model.strength = Math.sqrt(energy / nP);
  return model;
}

export function fallbackSurgeModel(pts, duration) {
  const K = SURGE_HARMONICS,
    nP = pts.length;
  const model = {
    K,
    nP,
    pts,
    data: new Float32Array(nP * (1 + 2 * K) * 4),
    strength: 1,
    mean: [0, 0, 0],
    fallback: true,
  };
  const comps = [
    { k: Math.round(duration / 9), amp: 0.07, dir: [0.8, 0.6], ph: 0 },
    { k: Math.round(duration / 7.2), amp: 0.035, dir: [0.5, 0.86], ph: 1.7 },
  ];
  pts.forEach((p, i) => {
    const o = i * (1 + 2 * K) * 4;
    const decay = Math.exp(Math.min(p[1], 0) * 0.07);
    for (const c of comps) {
      const k = Math.max(1, Math.min(K, c.k));
      const ph = c.ph - (p[0] * c.dir[0] + p[2] * c.dir[1]) * 0.05;
      const a = c.amp * decay;
      for (const [ax, s] of [
        [0, c.dir[0]],
        [2, c.dir[1]],
      ]) {
        model.data[o + (1 + 2 * (k - 1)) * 4 + ax] += a * s * Math.cos(ph);
        model.data[o + (2 + 2 * (k - 1)) * 4 + ax] += a * s * Math.sin(ph);
      }
      model.data[o + (1 + 2 * (k - 1)) * 4 + 1] += a * 0.25 * Math.cos(ph + 1.57) * decay;
      model.data[o + (2 + 2 * (k - 1)) * 4 + 1] += a * 0.25 * Math.sin(ph + 1.57) * decay;
    }
  });
  return model;
}

const stripComments = (s) => s.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

export function findWGSLDisplacement(sharedWGSL, sharedWater) {
  let src = sharedWGSL,
    extra = '';
  const re = /fn\s+surgeDisplacement\s*\(([^)]*)\)\s*->\s*([A-Za-z0-9_<>]+)/;
  let m = re.exec(stripComments(src));
  if (!m && sharedWater) {
    for (const key of ['surgeWGSL', 'wgsl', 'sharedWGSL', 'surgeDisplacementWGSL']) {
      const s = sharedWater[key];
      if (typeof s === 'string' && (m = re.exec(stripComments(s)))) {
        extra = '\n' + s + '\n';
        src = sharedWGSL + extra;
        break;
      }
    }
  }
  if (!m) return null;
  const args = m[1]
    .split(',')
    .map((a) => a.trim())
    .filter(Boolean)
    .map((a) => {
      const [name, type] = a.split(':').map((x) => x.trim());
      return { name, type };
    });
  const ret = m[2];
  let posSeen = false;
  const callArgs = [];
  for (const a of args) {
    if (/^vec3/.test(a.type) && !posSeen) {
      callArgs.push('p');
      posSeen = true;
    } else if (/^vec2/.test(a.type) && !posSeen) {
      callArgs.push('p.xz');
      posSeen = true;
    } else if (a.type === 'f32' && /phase/i.test(a.name)) callArgs.push('loopPhase()');
    else if (a.type === 'f32' && /^(t|time|tm|tSec|seconds|sec)$|time/i.test(a.name)) callArgs.push('frameTime()');
    else if (a.type === 'f32' && /^(y|depth|h|height)$/i.test(a.name))
      callArgs.push(/depth/i.test(a.name) ? 'max(-p.y, 0.0)' : 'p.y');
    else return null;
  }
  if (!posSeen) return null;
  const call = `surgeDisplacement(${callArgs.join(', ')})`;
  let expr;
  if (/^vec3/.test(ret)) expr = call;
  else if (/^vec4/.test(ret)) expr = `${call}.xyz`;
  else if (/^vec2/.test(ret)) expr = `vec3f(${call}.x, 0.0, ${call}.y)`;
  else {
    const sm = new RegExp(`struct\\s+${ret}\\s*\\{([^}]*)\\}`).exec(stripComments(src));
    if (!sm) return null;
    const members = sm[1]
      .split(/[,;\n]/)
      .map((x) => x.split(':').map((y) => y.trim()))
      .filter((x) => x.length === 2 && /^vec3/.test(x[1]));
    const pick = members.find((x) => /disp|^d$|offset|pos/i.test(x[0])) || members[0];
    if (!pick) return null;
    expr = `${call}.${pick[0]}`;
  }
  return { expr, extraWGSL: extra };
}

const toVec3 = (v) => {
  if (!v) return null;
  if (typeof v === 'number') return null;
  if (Array.isArray(v) || ArrayBuffer.isView(v))
    return v.length >= 3 ? [v[0], v[1], v[2]] : v.length === 2 ? [v[0], 0, v[1]] : null;
  if (typeof v === 'object') {
    if ('x' in v) return [v.x, v.y ?? 0, v.z ?? 0];
    for (const k of ['displacement', 'disp', 'd', 'offset']) if (v[k]) return toVec3(v[k]);
  }
  return null;
};
const finite3 = (v) => v && v.every(Number.isFinite);

export function surgeParamsMean(sharedWater) {
  let sp = sharedWater?.surgeParams;
  if (typeof sp === 'function') {
    try {
      sp = sp();
    } catch (e) {
      sp = null;
    }
  }
  if (!sp || typeof sp !== 'object') return null;
  for (const k of ['meanFlow', 'meanCurrent', 'meanVelocity', 'steadyCurrent', 'current', 'drift', 'mean']) {
    const c = sp[k];
    if (c && typeof c === 'object' && Number.isFinite(c.speed)) {
      let d = null;
      if (c.dir && c.dir.length === 2) d = [c.dir[0], 0, c.dir[1]];
      else if (c.dir) d = toVec3(c.dir);
      else if (Number.isFinite(c.heading)) d = [Math.cos(c.heading), 0, Math.sin(c.heading)];
      if (finite3(d)) {
        const prof = Number.isFinite(c.z0)
          ? Math.min(Math.log((3 + c.z0) / c.z0) / Math.log((1 + c.z0) / c.z0), 1.6)
          : 1;
        return d.map((x) => x * c.speed * prof);
      }
    }
    const v = toVec3(c);
    if (finite3(v)) return v;
  }
  return null;
}

export function cpuDisplacementSampler(sharedWater, engine, key = 'surgeDisplacement') {
  const f = sharedWater?.[key];
  if (typeof f !== 'function') return null;
  const src = String(f);
  const head = src.slice(0, Math.max(0, src.indexOf(')')) + 1);
  const names = head
    .replace(/^[^(]*\(/, '')
    .replace(/\)$/, '')
    .split(',')
    .map((s) => s.trim().split(/[=\s]/)[0])
    .filter(Boolean);
  const call = (args) => {
    try {
      return toVec3(f.apply(sharedWater, args));
    } catch (e) {
      return null;
    }
  };
  const p = [0.5, -8, 1.5];
  const candidates = [];
  const scalarXYZ = names.length >= 3 && names[0] === 'x' && names[1] === 'y';
  const tIdx = names.findIndex((n) => /^(t|time|tm|tSec|seconds)$|time/i.test(n));
  if (scalarXYZ) {
    if (tIdx >= 0)
      candidates.push({
        timed: true,
        fn: (q, t) => {
          const a = [q[0], q[1], q[2]];
          a.splice(tIdx, 0, t);
          return call(a);
        },
      });
    candidates.push({ timed: true, fn: (q, t) => call([q[0], q[1], q[2], t]) });
    candidates.push({ timed: false, fn: (q) => call([q[0], q[1], q[2]]) });
  } else if (tIdx === 0) {
    candidates.push({ timed: true, fn: (q, t) => call([t, q]) });
  } else {
    candidates.push({ timed: true, fn: (q, t) => call([q, t]) });
    candidates.push({ timed: false, fn: (q) => call([q]) });
  }
  const D = engine.duration;
  for (const c of candidates) {
    const a = c.fn(p, (0.37 * D) / 4);
    if (!finite3(a)) continue;
    if (c.timed) {
      const b = c.fn(p, 0.61 * D);
      const e = c.fn(p, 0.83 * D);
      if (!finite3(b) || !finite3(e)) continue;
      const varies =
        Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) + Math.hypot(a[0] - e[0], a[1] - e[1], a[2] - e[2]);
      if (varies < 1e-7) continue;
    }
    return c;
  }
  return null;
}

function fitDisplacement(pts, nT, sig, duration) {
  const K = SURGE_HARMONICS,
    nP = pts.length;
  const model = {
    K,
    nP,
    pts,
    data: new Float32Array(nP * (1 + 2 * K) * 4),
    strength: 0,
    mean: [0, 0, 0],
    source: 'cpu-displacement',
  };
  const w0 = (2 * Math.PI) / duration;
  let energy = 0;
  for (let p = 0; p < nP; p++) {
    const s = new Float32Array(nT * 3);
    for (let i = 0; i < nT; i++) {
      const v = sig(p, i);
      for (let a = 0; a < 3; a++) s[i * 3 + a] = Number.isFinite(v?.[a]) ? v[a] : 0;
    }
    const { re, im } = analyze(s, nT, K);
    const o = p * (1 + 2 * K) * 4;
    for (let k = 0; k < K; k++) {
      const kw = (k + 1) * w0;
      for (let a = 0; a < 3; a++) {
        const vr = -im[k * 3 + a] * kw,
          vi = re[k * 3 + a] * kw;
        model.data[o + (1 + 2 * k) * 4 + a] = vr;
        model.data[o + (2 + 2 * k) * 4 + a] = vi;
        energy += vr * vr + vi * vi;
      }
    }
  }
  model.strength = Math.sqrt(energy / nP);
  return model;
}

export function buildSurgeModelFromCPU(sampler, pts, duration, mean) {
  const nT = 144;
  const model = fitDisplacement(pts, nT, (p, i) => sampler.fn(pts[p], (i / nT) * duration), duration);
  if (mean) {
    for (let p = 0; p < pts.length; p++) model.data.set(mean, p * (1 + 2 * SURGE_HARMONICS) * 4);
    model.mean = mean.slice();
  }
  return model;
}

export function buildSurgeModelFromCPUDriven(sampler, engine, pts, mean) {
  const water = engine.modules.find((m) => m.name === 'water');
  const nT = 144,
    D = engine.duration;
  const saved = { time: engine.time, surge: engine.surge.slice() };
  const samples = [];
  const drive = (t) => {
    engine.time = t;
    const state = { time: t, dt: 1 / 60, camera: engine.camera, engine, frameIndex: engine.frameIndex };
    try {
      for (const u of engine.updaters) u(state);
      water?.preUpdate?.(state);
    } catch (e) {}
  };
  for (let i = 0; i < nT; i++) {
    drive((i / nT) * D);
    samples.push(pts.map((p) => sampler.fn(p, (i / nT) * D)));
  }
  drive(saved.time);
  engine.surge = saved.surge;
  engine.packFrame(1 / 60);
  const model = fitDisplacement(pts, nT, (p, i) => samples[i][p], D);
  if (mean) {
    for (let p = 0; p < pts.length; p++) model.data.set(mean, p * (1 + 2 * SURGE_HARMONICS) * 4);
    model.mean = mean.slice();
  }
  return model;
}

const CPU_VELOCITY_KEYS = ['surgeVelocity', 'surfaceSurge', 'surgeAt'];
export function hasCPUSurge(sharedWater) {
  return ['surgeDisplacement', ...CPU_VELOCITY_KEYS].some((k) => typeof sharedWater?.[k] === 'function');
}

export function buildSurgeModelFromShared(sharedWater, engine, pts, duration, mean) {
  const sampler = cpuDisplacementSampler(sharedWater, engine);
  if (sampler) {
    const m = sampler.timed
      ? buildSurgeModelFromCPU(sampler, pts, duration, mean)
      : buildSurgeModelFromCPUDriven(sampler, engine, pts, mean);
    if (m.strength > 1e-5) return m;
  }
  for (const key of CPU_VELOCITY_KEYS) {
    const vs = cpuDisplacementSampler(sharedWater, engine, key);
    if (!vs?.timed) continue;
    const nT = 144,
      raw = new Float32Array(nT * pts.length * 4);
    for (let i = 0; i < nT; i++)
      for (let p = 0; p < pts.length; p++) {
        const v = vs.fn(pts[p], (i / nT) * duration);
        if (v) raw.set(v, (i * pts.length + p) * 4);
      }
    return { ...fitVelocity(raw, pts, nT), source: 'cpu-velocity' };
  }
  return null;
}
