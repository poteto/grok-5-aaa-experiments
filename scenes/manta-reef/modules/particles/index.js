import { COMMON, computeWGSL, DRAW, hasVolumeCaustics, publicVolumeCaustic } from './wgsl.js';
import { adaptPass } from '../gi/adapt.js';
import * as M from '../../engine/math.js';
import {
  buildSurgeModel,
  fallbackSurgeModel,
  SURGE_HARMONICS,
  findWGSLDisplacement,
  surgeParamsMean,
  hasCPUSurge,
  buildSurgeModelFromShared,
} from './surge.js';

const LAYERS = [
  { size: [7, 6, 7], shift: 0.22, fade: 0.55, inner: 0, innerW: 0, scale: 1.0, count: 1700, drifts: 50 },
  { size: [16, 12, 16], shift: 0.25, fade: 0.55, inner: 2.6, innerW: 1.6, scale: 1.25, count: 3000, drifts: 90 },
  { size: [34, 20, 34], shift: 0.28, fade: 0.5, inner: 6.5, innerW: 3.5, scale: 1.5, count: 1900, drifts: 90 },
  { size: [18, 1, 18], shift: 0.25, fade: 0.55, inner: 0, innerW: 0, scale: 1.0, count: 1100, drifts: 36, bed: true },
];

const TYPES = [
  {
    id: 0,
    name: 'snow',
    w: [0.5, 0.52, 0.55, 0.25],
    r: [0.003, 0.026],
    aspect: [1.2, 2.6],
    albedo: [0.5, 0.85],
    opacity: [0.2, 0.45],
    sink: [0.0004, 0.0025],
  },
  {
    id: 1,
    name: 'flake',
    w: [0.2, 0.2, 0.18, 0.1],
    r: [0.003, 0.017],
    aspect: [1.6, 3.2],
    albedo: [0.55, 0.9],
    opacity: [0.35, 0.6],
    sink: [0.0008, 0.003],
  },
  {
    id: 2,
    name: 'filament',
    w: [0.06, 0.06, 0.05, 0.0],
    r: [0.01, 0.026],
    aspect: [3.5, 6.0],
    albedo: [0.55, 0.8],
    opacity: [0.15, 0.28],
    sink: [0.0004, 0.0015],
  },
  {
    id: 3,
    name: 'detritus',
    w: [0.08, 0.08, 0.08, 0.6],
    r: [0.0025, 0.01],
    aspect: [1.2, 2.4],
    albedo: [0.35, 0.6],
    opacity: [0.45, 0.75],
    sink: [0.0015, 0.005],
  },
  {
    id: 4,
    name: 'plankton',
    w: [0.16, 0.14, 0.14, 0.05],
    r: [0.0018, 0.0045],
    aspect: [1.0, 1.8],
    albedo: [0.6, 0.9],
    opacity: [0.3, 0.6],
    sink: [-0.0008, 0.0008],
  },
  {
    id: 5,
    name: 'bubble',
    w: [0.004, 0.003, 0.0, 0.0],
    r: [0.0006, 0.0015],
    aspect: [1.0, 1.0],
    albedo: [0.9, 1.0],
    opacity: [0.2, 0.35],
    sink: [-0.06, -0.03],
  },
];

export const DEFAULTS = {
  focus: 5.0,
  bokeh: 1.7,
  maxPx: 6.5,
  brightness: 6.0,
  current: [0.035, 0.0, -0.06],
  minPx: 1.25,
  surgeGain: 1.0,
  ambient: 0.08,
  glint: 1.0,
  density: 1.0,
  bubbles: 1.0,
  mantaPush: 1.0,
  shutter: 1 / 60,
  tails: 1.0,
};

function pickType(rng, layer, bubbles) {
  const w = (t) => t.w[layer] * (t.id === 5 ? bubbles : 1);
  let s = 0;
  for (const t of TYPES) s += w(t);
  let x = rng.next() * s;
  for (const t of TYPES) {
    x -= w(t);
    if (x <= 0) return t;
  }
  return TYPES[0];
}

function powerLaw(a, b, u, xi = 3.5) {
  const e = 1 - xi;
  return Math.pow(Math.pow(a, e) + u * (Math.pow(b, e) - Math.pow(a, e)), 1 / e);
}

function makeDrifts(rng, L) {
  const S = L.size[0];
  const drifts = [];
  let total = 0;
  const off0 = [rng.next(), rng.next(), rng.next()];
  for (let c = 0; c < L.drifts; c++) {
    const w = Math.pow(rng.range(0.4, 1), -1.0);
    const az = rng.range(0, Math.PI * 2),
      el = rng.gauss() * 0.25;
    const dir = [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)];
    const side = [-Math.sin(az), 0, Math.cos(az)];
    const len = S * rng.range(0.03, 0.07);
    const knots = Array.from({ length: rng.int(2, 5) }, () => rng.gauss() * 0.8);
    total += w;
    const home = [0.7548776662, 0.569840291, 0.430159709].map((g, k) => (off0[k] + g * c + rng.gauss() * 0.06 + 1) % 1);
    drifts.push({
      home,
      life: rng.next(),
      cur: rng.range(0.9, 1.1),
      acc: total,
      dir,
      side,
      len,
      thick: len * rng.range(0.25, 0.6),
      bend: rng.gauss() * 0.5,
      lift: rng.gauss() * 0.3,
      knots,
      gain: rng.range(0.7, 1.3),
    });
  }
  return { drifts, total };
}
function driftOffset(rng, d) {
  const u = rng.next() < 0.6 ? rng.pick(d.knots) + rng.gauss() * 0.3 : rng.gauss();
  const along = u * d.len,
    across = d.bend * d.len * (u * u - 0.6) + rng.gauss() * d.thick;
  const up = d.lift * d.len * Math.sin(u * 1.7) + rng.gauss() * d.thick * 0.7;
  return [0, 1, 2].map((k) => d.dir[k] * along + d.side[k] * across + (k === 1 ? up : 0));
}

function generate(rng, density, bubbles) {
  const total = LAYERS.reduce((s, l) => s + Math.round(l.count * density), 0);
  const data = new Float32Array(total * 20);
  let n = 0;
  LAYERS.forEach((L, li) => {
    const count = Math.round(L.count * density);
    const { drifts, total: wsum } = makeDrifts(rng.fork('drifts' + li), L);
    for (let i = 0; i < count; i++) {
      const T = pickType(rng, li, bubbles);
      const o = n * 20;
      const inClump = T.id !== 5 && rng.next() < 0.75;
      let home,
        life,
        cur,
        off = [0, 0, 0],
        gain = 1;
      if (inClump) {
        const x = rng.next() * wsum;
        const d = drifts.find((c) => c.acc >= x) || drifts[drifts.length - 1];
        home = d.home;
        life = d.life + rng.range(-0.03, 0.03);
        cur = d.cur * rng.range(0.97, 1.03);
        off = driftOffset(rng, d);
        gain = d.gain;
      } else {
        home = [rng.next(), rng.next(), rng.next()];
        life = rng.next();
        cur = rng.range(0.8, 1.2);
      }
      const r = powerLaw(T.r[0], T.r[1], Math.pow(rng.next(), 0.35));
      const big = Math.log(r / T.r[0]) / Math.log(T.r[1] / T.r[0]);
      data.set([home[0], home[1], home[2], rng.next() * 100 + 0.5], o);
      data.set([r, T.id, li, rng.range(T.aspect[0], T.aspect[1])], o + 4);
      const sink = T.sink[0] + (T.sink[1] - T.sink[0]) * Math.min(1, Math.max(0, big * 0.7 + rng.next() * 0.3));
      const cyc = T.id === 5 ? 3 : 1;
      data.set([((life % 1) + 1) % 1, cyc, L.bed ? 0 : sink, T.id === 5 ? 0.5 : cur * (L.bed ? 0.6 : 1)], o + 8);
      const tumble = T.id === 5 ? 0 : Math.round(rng.range(1, 5)) * (rng.next() < 0.5 ? -1 : 1) * (T.id === 1 ? 2 : 1);
      const scatter = Math.min(2.6, Math.max(0.2, Math.exp(rng.gauss() * 0.6 - 0.15))) * gain;
      data.set(
        [rng.range(T.albedo[0], T.albedo[1]) * scatter, rng.range(T.opacity[0], T.opacity[1]), tumble, rng.next()],
        o + 12,
      );
      if (L.bed) off = [off[0], 0.05 + Math.abs(rng.gauss()) * 0.45, off[2]];
      data.set([off[0], off[1], off[2], inClump ? 1 : 0], o + 16);
      n++;
    }
  });
  return { data, count: n };
}

function buildHeightGrid(layout, shared) {
  const reef = shared?.reef;
  const f = reef?.surfaceAt;
  const coralSdf = typeof reef?.coralSdf === 'function' ? reef.coralSdf : null;
  const N = 128,
    x0 = -48,
    z0 = -56,
    size = 96;
  const h = new Float32Array(N * N * 4);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = x0 + ((i + 0.5) / N) * size,
        z = z0 + ((j + 0.5) / N) * size;
      let y = layout.macroHeight(x, z),
        sand = Math.min(1, Math.max(0, (-y - 12.5) / 1.5)),
        ao = 1;
      if (typeof f === 'function') {
        try {
          const v = f(x, z);
          const yy = typeof v === 'number' ? v : (v?.y ?? v?.height);
          if (Number.isFinite(yy)) y = yy;
          if (v && typeof v === 'object') {
            if (Number.isFinite(v.sand)) sand = v.sand;
            else if (v.kind) sand = v.kind === 'sand' ? 1 : 0;
            if (Number.isFinite(v.ao)) ao = v.ao;
          }
        } catch (e) {}
      }
      let top = y;
      if (coralSdf) {
        try {
          let t = y + 3.0;
          if (coralSdf([x, y + 1.5, z]) > 1.6 && coralSdf([x, y + 0.3, z]) > 0.6) t = y;
          for (let k = 0; k < 40 && t > y; k++) {
            const d = coralSdf([x, t, z]);
            if (!(d > 0.03)) {
              top = Math.max(y, t);
              break;
            }
            t -= Math.max(d * 0.9, 0.05);
          }
        } catch (e) {
          top = y;
        }
      }
      if (top > y + 0.05) sand *= 0.3;
      h.set([y, top, sand, ao], (j * N + i) * 4);
    }
  return { N, x0, z0, size, h };
}

const optionsOf = (ctx) => ({ ...DEFAULTS, ...(ctx.options?.particles || {}) });

const reportErrors = (m) =>
  m.getCompilationInfo().then((info) => {
    for (const msg of info.messages)
      if (msg.type === 'error') console.error(`particles WGSL ${msg.lineNum}:${msg.linePos} ${msg.message}`);
  });

export function prepare(ctx) {
  const { engine, device } = ctx;
  const opts = optionsOf(ctx);
  const C = GPUShaderStage.COMPUTE,
    V = GPUShaderStage.VERTEX,
    F = GPUShaderStage.FRAGMENT;
  const simBGL = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: C, buffer: { type: 'uniform' } },
      { binding: 1, visibility: C, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: C, buffer: { type: 'storage' } },
      { binding: 3, visibility: C, buffer: { type: 'read-only-storage' } },
      { binding: 4, visibility: C, buffer: { type: 'read-only-storage' } },
      { binding: 5, visibility: C, buffer: { type: 'storage' } },
      { binding: 6, visibility: C, buffer: { type: 'read-only-storage' } },
    ],
  });
  const drawBGL = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: V | F, buffer: { type: 'uniform' } },
      { binding: 1, visibility: V, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: F, texture: { sampleType: 'depth' } },
    ],
  });
  const shared = engine.sharedWGSL();
  const hasWater = engine.modules.some((m) => m.name === 'water');
  const sharedWater = ctx.shared?.water;
  const simLayout = device.createPipelineLayout({ bindGroupLayouts: [engine.frameBGL, engine.lightBGL, simBGL] });
  const simDesc = (direct, volCaus) => ({
    label: 'particles.sim',
    layout: simLayout,
    compute: {
      module: device.createShaderModule({
        label: 'particles.sim',
        code:
          shared +
          (direct ? direct.extraWGSL : '') +
          COMMON +
          adaptPass('particles.sim', computeWGSL(direct ? direct.expr : null, volCaus), shared),
      }),
      entryPoint: 'simMain',
    },
  });
  const phys = ctx.shared?.physics?.surge;
  const direct0 = phys?.particlesWGSL
    ? { expr: phys.particlesWGSL, extraWGSL: '' }
    : hasWater && opts.surgeSource !== 'probe' && opts.surgeSource !== 'cpu'
      ? findWGSLDisplacement(shared, sharedWater)
      : null;
  const vol0 = hasWater && hasVolumeCaustics(shared) ? publicVolumeCaustic(shared) || true : false;
  const standard =
    (!direct0 ||
      (!direct0.extraWGSL && (direct0.expr === 'surgeDisplacement(p)' || direct0.expr === phys?.particlesWGSL))) &&
    (!vol0 || vol0 === 'vec3f(volumeCaustic(p))' || vol0 === 'volumeCaustic(p)');
  let sim;
  if (standard) {
    const desc = simDesc(direct0, vol0);
    reportErrors(desc.compute.module);
    sim = { simPipe: device.createComputePipeline(desc), direct: direct0, volCaus: vol0 };
  } else {
    const tries = [[direct0, vol0]];
    if (direct0 && vol0) tries.push([direct0, false], [null, vol0]);
    tries.push([null, false]);
    sim = (async () => {
      for (let i = 0; ; i++) {
        const [direct, volCaus] = tries[i];
        try {
          return { simPipe: await device.createComputePipelineAsync(simDesc(direct, volCaus)), direct, volCaus };
        } catch (e) {
          if (i === tries.length - 1) {
            console.error('particles WGSL', e?.message || e);
            throw e;
          }
          console.warn('particles: sim variant unusable, falling back:', e?.message || e);
        }
      }
    })();
    sim.catch(() => {});
  }
  const drawMod = device.createShaderModule({ code: shared + COMMON + DRAW, label: 'particles.draw' });
  reportErrors(drawMod);
  const premul = {
    color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
  };
  const drawPipe = device.createRenderPipeline({
    label: 'particles.draw',
    layout: device.createPipelineLayout({ bindGroupLayouts: [engine.frameBGL, engine.lightBGL, drawBGL] }),
    vertex: { module: drawMod, entryPoint: 'vsP' },
    fragment: { module: drawMod, entryPoint: 'fsP', targets: [{ format: 'rgba16float', blend: premul }] },
    primitive: { topology: 'triangle-strip' },
  });
  return { simBGL, drawBGL, sim, drawPipe, hasWater };
}

export default async function create(ctx) {
  const { engine, device, layout } = ctx;
  const t0 = performance.now();
  const opts = optionsOf(ctx);
  const { simBGL, drawBGL, sim, drawPipe, hasWater } = ctx.prepared || prepare(ctx);
  const quality = ctx.quality === 'low' ? 0.5 : ctx.quality === 'medium' ? 0.75 : 1;
  const rng = engine.rng('particles');
  const { data, count } = generate(rng, opts.density * quality, opts.bubbles);
  const hgrid = buildHeightGrid(layout, ctx.shared);
  const gN = [5, 4, 6];
  const g0 = [-16, -15, -28],
    g1 = [8, 4.5, 9];
  const probes = [];
  for (let z = 0; z < gN[2]; z++)
    for (let y = 0; y < gN[1]; y++)
      for (let x = 0; x < gN[0]; x++) probes.push([g0[0] + x * g1[0], g0[1] + y * g1[1], g0[2] + z * g1[2]]);
  let driftWake = null;
  if (ctx.shared?.physics?.flow && ctx.options?.drift !== false)
    try {
      driftWake = await (await import('../physics/drift-wake.js')).driftWake(ctx);
    } catch (e) {
      console.warn('particles: drift wake skipped', e);
    }
  const params = new Float32Array(60 + 320);
  const paramBuf = device.createBuffer({
    size: 240 + 1280,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    label: 'particles.params',
  });
  const partBuf = device.createBuffer({
    size: data.byteLength,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    label: 'particles.data',
  });
  device.queue.writeBuffer(partBuf, 0, data);
  const OUT_STRIDE = 6 * 16;
  const outBuf = device.createBuffer({
    size: count * OUT_STRIDE,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
    label: 'particles.out',
  });
  const layerData = new Float32Array(LAYERS.length * 8);
  LAYERS.forEach((L, i) => {
    layerData.set([...L.size, L.shift, L.fade, L.inner, L.innerW, L.bed ? -L.scale : L.scale], i * 8);
  });
  const layerBuf = device.createBuffer({
    size: layerData.byteLength,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(layerBuf, 0, layerData);
  const surgeStride = (1 + 2 * SURGE_HARMONICS) * 16;
  const surgeBuf = device.createBuffer({
    size: probes.length * surgeStride,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    label: 'particles.surge',
  });
  const hBuf = device.createBuffer({
    size: hgrid.h.byteLength,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    label: 'particles.bed',
  });
  device.queue.writeBuffer(hBuf, 0, hgrid.h);
  const countBuf = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  const sharedWater = ctx.shared?.water;
  const declaredMean = ctx.shared?.physics?.surge?.current?.slice() || surgeParamsMean(sharedWater);
  const useWaterCurrent = !!declaredMean && !(ctx.options?.particles && 'current' in ctx.options.particles);
  let direct = null;
  const simBG = device.createBindGroup({
    layout: simBGL,
    entries: [
      { binding: 0, resource: { buffer: paramBuf } },
      { binding: 1, resource: { buffer: partBuf } },
      { binding: 2, resource: { buffer: outBuf } },
      { binding: 3, resource: { buffer: surgeBuf } },
      { binding: 4, resource: { buffer: layerBuf } },
      { binding: 5, resource: { buffer: countBuf } },
      { binding: 6, resource: { buffer: hBuf } },
    ],
  });
  const drawBGs = new WeakMap();
  const drawBG = (depthView) => {
    let bg = drawBGs.get(depthView);
    if (!bg) {
      bg = device.createBindGroup({
        layout: drawBGL,
        entries: [
          { binding: 0, resource: { buffer: paramBuf } },
          { binding: 1, resource: { buffer: outBuf } },
          { binding: 2, resource: depthView },
        ],
      });
      drawBGs.set(depthView, bg);
    }
    return bg;
  };
  let surgeReady = false,
    surgeInfo = null;
  const writeParams = () => {
    const h = engine.height || 1080;
    params.set([opts.focus, opts.bokeh, opts.brightness, count], 0);
    params.set([...(useWaterCurrent ? [0, 0, 0] : opts.current), layout.DURATION], 4);
    params.set([opts.density, opts.minPx, 1, h / 1080], 8);
    params.set([0, 0, 0, opts.debug || 0], 12);
    params.set([opts.surgeGain, opts.ambient, opts.glint, 0], 16);
    params.set([...g0, surgeReady ? 1 : 0], 20);
    params.set(direct ? [...(declaredMean || [0, 0, 0]), 0] : [...g1, 0], 24);
    params.set([...gN, 0], 28);
    if (direct && ctx.shared?.f10host?.particles(engine.time, surgeBuf)) params[31] = 1;
    params.set([hgrid.x0, hgrid.z0, hgrid.size, hgrid.N], 32);
    const ms = ctx.shared?.mantaState;
    if (ms?.position) params.set([ms.position[0], ms.position[1], ms.position[2], opts.mantaPush], 36);
    else params.set([0, 0, 0, 0], 36);
    writeWake(ms);
    const sh = Math.max(0, opts.shutter || 0);
    params.set(prevViewProj(sh), 40);
    params.set([sh, (40 * h) / 1080, opts.tails, opts.maxPx], 56);
    if (driftWake) driftWake(params, engine.time, opts.mantaPush);
    else params.set([1.4, 0.2, -0.55, params[39]], 36);
    device.queue.writeBuffer(paramBuf, 0, params);
  };
  const WAKE_AGES = [0, 0.25, 0.5, 0.8, 1.2, 1.7, 2.3, 3.0, 3.9, 5.0, 6.3, 8.0];
  const writeWake = (ms) => {
    const D = layout.DURATION;
    for (let k = 0; k < 12; k++) {
      const age = WAKE_AGES[k];
      let st = ms;
      if (k > 0 && typeof layout.mantaAt === 'function')
        st = (ctx.shared?.chaseAt || layout.mantaAt)(((((engine.time - age) % D) + D) % D) / D);
      if (!st?.position) {
        params.set([0, -1000, 0, age, 1, 0, 0, 0], 60 + k * 8);
        continue;
      }
      const f = st.forward || [0, 0, 1];
      const r = M.norm(M.cross(f, [0, 1, 0]));
      const sp = Number.isFinite(st.speed) ? Math.min(1.5, st.speed / 1.5) : 1;
      const beat = Number.isFinite(st.thrust)
        ? 0.35 + 0.6 * Math.min(2, st.thrust)
        : Number.isFinite(st.beat)
          ? 0.75 + 0.25 * Math.sin(st.beat * Math.PI * 2)
          : 1;
      params.set([st.position[0], st.position[1], st.position[2], age, r[0], r[1], r[2], sp * beat], 60 + k * 8);
    }
  };
  const near3 = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 1e-4;
  const prevViewProj = (sh) => {
    const cam = engine.camera;
    if (!cam) return M.mat4();
    let c = cam;
    if (sh > 0 && typeof layout.cameraAt === 'function') {
      const now = engine.timeline ? engine.timeline.camera(engine.time) : layout.cameraAt(engine.time);
      if (near3(now.position, cam.position) && near3(now.target, cam.target)) {
        const D = layout.DURATION;
        c = engine.timeline
          ? engine.timeline.cameraNear(engine.time, -sh)
          : layout.cameraAt((((engine.time - sh) % D) + D) % D);
      }
    }
    const view = M.lookAt(c.position, c.target, c.up || cam.up || [0, 1, 0]);
    const proj = M.perspectiveReversedZ(
      (c.fovY * Math.PI) / 180,
      (engine.width || 1920) / (engine.height || 1080),
      0.05,
    );
    return M.mul(proj, view);
  };
  writeParams();
  const initSurge = async () => {
    const m = await buildSurgeModel(engine, probes);
    m.source = 'probe';
    surgeInfo = m;
    if (m.strength > 1e-5 || Math.hypot(...m.mean) > 1e-5) {
      device.queue.writeBuffer(surgeBuf, 0, m.data);
      surgeReady = true;
    }
    writeParams();
  };
  const built = await sim;
  const { simPipe, volCaus } = built;
  direct = built.direct;
  let frameDepth = null;
  const mod = {
    name: 'particles',
    params: opts,
    get surgeInfo() {
      return surgeInfo;
    },
    volumeCaustics: typeof volCaus === 'string' ? 'public' : volCaus ? 'internal' : false,
    loadMs: 0,
    composite(enc, io) {
      writeParams();
      enc.clearBuffer(countBuf);
      const pass = enc.beginComputePass({ label: 'particles.sim' });
      pass.setPipeline(simPipe);
      pass.setBindGroup(0, engine.frameBG);
      pass.setBindGroup(1, engine.lightBG);
      pass.setBindGroup(2, simBG);
      pass.dispatchWorkgroups(Math.ceil(count / 64));
      pass.end();
      frameDepth = io.depthView;
    },
    afterTransparent(enc, io) {
      const pass = enc.beginRenderPass({
        label: 'particles.draw',
        colorAttachments: [{ view: io.hdr.view, loadOp: 'load', storeOp: 'store' }],
      });
      pass.setPipeline(drawPipe);
      pass.setBindGroup(0, engine.frameBG);
      pass.setBindGroup(1, engine.lightBG);
      pass.setBindGroup(2, drawBG(io.depthView || frameDepth));
      pass.draw(4, count);
      pass.end();
    },
    async readVisibleCount() {
      const rb = device.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      const enc = device.createCommandEncoder();
      enc.copyBufferToBuffer(countBuf, 0, rb, 0, 16);
      device.queue.submit([enc.finish()]);
      await rb.mapAsync(GPUMapMode.READ);
      const v = new Uint32Array(rb.getMappedRange().slice(0))[0];
      rb.unmap();
      rb.destroy();
      return v;
    },
    count,
    outBuf,
    dispose() {
      [paramBuf, partBuf, outBuf, layerBuf, surgeBuf, countBuf, hBuf].forEach((b) => b.destroy());
    },
  };
  if (direct) {
    surgeInfo = { source: 'wgsl-displacement', expr: direct.expr, mean: declaredMean || [0, 0, 0] };
    writeParams();
  } else {
    let m = null;
    const cpu = hasWater && hasCPUSurge(sharedWater);
    if (cpu) {
      try {
        m = buildSurgeModelFromShared(sharedWater, engine, probes, layout.DURATION, declaredMean);
      } catch (e) {
        console.warn('particles: cpu surge sampler failed', e);
        m = null;
      }
      if (m && !(m.strength > 1e-5)) m = null;
    } else if (hasWater) {
      try {
        await initSurge();
      } catch (e) {
        console.warn('particles: surge init failed', e);
      }
    }
    if (!m && (cpu || !hasWater)) {
      m = fallbackSurgeModel(probes, layout.DURATION);
      m.source = 'synthetic';
    }
    if (m) {
      surgeInfo = m;
      device.queue.writeBuffer(surgeBuf, 0, m.data);
      surgeReady = true;
    }
    writeParams();
  }
  mod.loadMs = performance.now() - t0;
  return mod;
}
