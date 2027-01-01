import { RAIN_COMMON_WGSL } from './rainCommon.wgsl.js';
import { RAIN_STREAKS_WGSL } from './rainStreaks.wgsl.js';
import { RAIN_SPLASH_WGSL } from './rainSplash.wgsl.js';
import { RAIN_VEIL_WGSL } from './rainVeil.wgsl.js';
import { SCENE } from '../../sceneDesc.js';
import { authoredCamera } from '../../core/campath.js';
import { FULLSCREEN_VS } from '../../engine/gpu.js';
import { renderInto, computeInto } from '../../engine/loader.js';

const LOOP = SCENE.duration;
const FALL = 7.5;

const LAYERS = [
  { box: 7, fwd: 0.3, range: [0.25, 0.7, 2.2, 3.4], count: 3000, minD: 1.0, alpha: 1.0, minLen: 0 },
  { box: 16, fwd: 0.32, range: [1.8, 3.2, 5.0, 7.6], count: 20000, minD: 0.9, alpha: 1.1, minLen: 0 },
  { box: 40, fwd: 0.34, range: [4.5, 7.5, 12.0, 19.0], count: 55000, minD: 0.9, alpha: 1.5, minLen: 3 },
  { box: 100, fwd: 0.36, range: [11.0, 18.0, 30.0, 48.0], count: 60000, minD: 1.0, alpha: 2.4, minLen: 4 },
  { box: 240, fwd: 0.38, range: [28.0, 46.0, 75.0, 115.0], count: 60000, minD: 1.2, alpha: 3.5, minLen: 4 },
];
const BEAM_DROPS = 12000;
const SPLASH_SLOTS = 2048 + 4096;
const SPLASH_DROPS = 12;
const U_VEC4 = 15;

const COMPOSITE_WGSL =
  FULLSCREEN_VS +
  /* wgsl */ `
@group(0) @binding(0) var srcTex: texture_2d<f32>;
@group(0) @binding(1) var rainTex: texture_2d<f32>;
@group(0) @binding(2) var veilTex: texture_2d<f32>;
@group(0) @binding(3) var depthTex: texture_depth_2d;
@group(0) @binding(4) var<uniform> cu: vec4f; //

fn lin(d: f32) -> f32 { return cu.x / max(d, 1e-7); }

@fragment fn fsComp(i: FsOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy);
  var s = textureLoad(srcTex, p, 0).rgb;
  if (cu.y > 0.5) {
    //
    let vd = vec2i(textureDimensions(veilTex));
    let dd = vec2i(textureDimensions(depthTex));
    let z = lin(textureLoad(depthTex, p, 0));
    let fp = i.pos.xy / cu.z - 0.5;
    let b = vec2i(floor(fp));
    let f = fp - floor(fp);
    var acc = vec4f(0.0);
    var wsum = 0.0;
    for (var k = 0; k < 4; k++) {
      let o = vec2i(k & 1, k >> 1);
      let q = clamp(b + o, vec2i(0), vd - 1);
      let bw = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1);
      let zq = lin(textureLoad(depthTex, clamp(vec2i((vec2f(q) + 0.5) * cu.z), vec2i(0), dd - 1), 0));
      let w = bw * (1.0 / (1e-3 + abs(zq - z) / max(z, 1.0) * 8.0)) + 1e-5;
      acc += textureLoad(veilTex, q, 0) * w;
      wsum += w;
    }
    let v = acc / wsum;
    s = s * (1.0 - v.a) + v.rgb;
  }
  let r = textureLoad(rainTex, p, 0);
  return vec4f(r.rgb + s * (1.0 - r.a), 1.0);
}`;

const norm3 = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export class RainModule {
  static id = 'rain';
  static needs = [];
  order = 20;
  async init(ctx) {
    this.ctx = ctx;
    this.enabled = true;
    const device = ctx.device;
    this.device = device;
    this.params = {
      exposure: 1 / 110,
      opacity: 34,
      minWidth: 0.8,
      defocus: 0.2,
      focus: 30,
      ambient: 1.1,
      beam: 8.0,
      flash: 0.08,
      key: 1.0,
      sheetStrength: 0.55,
      sheetScale: 60,
      sheetSlant: 0.5,
      osc: 0.6,
      sparkle: 0.3,
      rate: 1.1,
      camBlur: 0.5,
      noBeamShadow: 0,
      splashSize: 1.5,
      splashAlpha: 0.9,
      veil: 0.0004,
      veilStreaks: 0.3,
      gust: 1.0,
      windScale: 0.6,
    };
    this.uBuf = device.createBuffer({ size: U_VEC4 * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.uData = new Float32Array(U_VEC4 * 4);
    this.cuBuf = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const layers = [];
    let first = 0;
    LAYERS.forEach((l, i) => {
      layers.push({ ...l, first, kind: 0, seed: 17 + i * 31 });
      first += l.count;
    });
    layers.push({
      box: 1,
      fwd: 0,
      range: [0.5, 1.5, 400, 600],
      count: BEAM_DROPS,
      first,
      kind: 1,
      seed: 991,
      minD: 1.0,
      alpha: 2.5,
      minLen: 5,
    });
    first += BEAM_DROPS;
    this.total = first;
    const ld = new Float32Array(layers.length * 16);
    layers.forEach((l, i) => {
      ld.set(
        [l.box, l.box, l.box, l.fwd, ...l.range, l.first, l.count, l.seed, l.kind, 1.0, l.alpha, l.minD, l.minLen],
        i * 16,
      );
    });
    this.layerBuf = device.createBuffer({
      size: ld.byteLength,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(this.layerBuf, 0, ld);
    const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    this.bgLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: VF, buffer: {} },
        { binding: 1, visibility: VF, buffer: { type: 'read-only-storage' } },
      ],
    });
    this.bg = device.createBindGroup({
      layout: this.bgLayout,
      entries: [
        { binding: 0, resource: { buffer: this.uBuf } },
        { binding: 1, resource: { buffer: this.layerBuf } },
      ],
    });
    const head = `// #include common
// #include sceneinputs
// #include stacksample
// #include oceansample
${RAIN_COMMON_WGSL}
`;
    const blend = {
      color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
      alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    };
    const mod = ctx.shader(
      head + RAIN_STREAKS_WGSL + '\n@fragment fn fsRain(i: SOut) -> @location(0) vec4f { return streakShade(i); }\n',
      'rainStreaks',
    );
    renderInto(device, this, 'pipe', {
      label: 'rainStreaks',
      layout: ctx.pipelineLayout(ctx.sceneInputLayout, this.bgLayout, true),
      vertex: { module: mod, entryPoint: 'vsRain' },
      fragment: { module: mod, entryPoint: 'fsRain', targets: [{ format: ctx.HDR_FORMAT, blend }] },
      primitive: { topology: 'triangle-strip' },
    });
    const vmod = ctx.shader(head + RAIN_VEIL_WGSL, 'rainVeil');
    renderInto(device, this, 'veilPipe', {
      label: 'rainVeil',
      layout: ctx.pipelineLayout(ctx.sceneInputLayout, this.bgLayout, true),
      vertex: { module: vmod, entryPoint: 'vsVeil' },
      fragment: { module: vmod, entryPoint: 'fsVeil', targets: [{ format: ctx.HDR_FORMAT }] },
    });
    this.splashBuf = device.createBuffer({ size: SPLASH_SLOTS * 64, usage: GPUBufferUsage.STORAGE });
    const VFC = VF | GPUShaderStage.COMPUTE;
    const spLayoutC = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: VFC, buffer: {} },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      ],
    });
    const spLayoutR = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: VF, buffer: {} },
        { binding: 3, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      ],
    });
    this.spBGc = device.createBindGroup({
      layout: spLayoutC,
      entries: [
        { binding: 0, resource: { buffer: this.uBuf } },
        { binding: 2, resource: { buffer: this.splashBuf } },
      ],
    });
    this.spBGr = device.createBindGroup({
      layout: spLayoutR,
      entries: [
        { binding: 0, resource: { buffer: this.uBuf } },
        { binding: 3, resource: { buffer: this.splashBuf } },
      ],
    });
    const spMod = ctx.shader(head + RAIN_SPLASH_WGSL, 'rainSplash');
    computeInto(device, this, 'spComp', {
      label: 'rainSplashTrace',
      layout: ctx.pipelineLayout(ctx.sceneInputLayout, spLayoutC, true),
      compute: { module: spMod, entryPoint: 'csSplash' },
    });
    renderInto(device, this, 'spPipe', {
      label: 'rainSplash',
      layout: ctx.pipelineLayout(ctx.sceneInputLayout, spLayoutR, true),
      vertex: { module: spMod, entryPoint: 'vsSplash' },
      fragment: { module: spMod, entryPoint: 'fsSplash', targets: [{ format: ctx.HDR_FORMAT, blend }] },
      primitive: { topology: 'triangle-strip' },
    });
    const cmod = ctx.shader(COMPOSITE_WGSL, 'rainComposite');
    renderInto(device, this, 'compPipe', {
      label: 'rainComposite',
      layout: 'auto',
      vertex: { module: cmod, entryPoint: 'vsFull' },
      fragment: { module: cmod, entryPoint: 'fsComp', targets: [{ format: ctx.HDR_FORMAT }] },
    });
  }
  drawPostTAA(enc, resolved) {
    if (!this.enabled || !this.outView) return resolved;
    this.renderRain(enc, resolved);
    return this.outView;
  }
  resize(w, h) {
    const d = this.device;
    this.rainTex?.destroy();
    this.outTex?.destroy();
    this.veilTex?.destroy();
    const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC;
    this.rainTex = d.createTexture({ size: [w, h], format: this.ctx.HDR_FORMAT, usage });
    this.outTex = d.createTexture({ size: [w, h], format: this.ctx.HDR_FORMAT, usage });
    this.veilDiv = h >= 900 ? 4 : 2;
    this.veilTex = d.createTexture({
      size: [Math.max(1, Math.ceil(w / this.veilDiv)), Math.max(1, Math.ceil(h / this.veilDiv))],
      format: this.ctx.HDR_FORMAT,
      usage,
    });
    this.rainView = this.rainTex.createView();
    this.outView = this.outTex.createView();
    this.postTAATexture = this.outTex;
    this.veilView = this.veilTex.createView();
    this.compBGs = new Map();
  }
  cameraVelocity(fr) {
    const cam = fr.cam.position;
    const a = authoredCamera(fr.cam.editT ?? fr.t).position;
    if (Math.hypot(a[0] - cam[0], a[1] - cam[1], a[2] - cam[2]) < 1e-3) {
      const h = 1 / 120;
      const p0 = authoredCamera((fr.cam.editT ?? fr.t) - h).position,
        p1 = authoredCamera((fr.cam.editT ?? fr.t) + h).position;
      this.prevCam = null;
      if (Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]) > 1) return [0, 0, 0];
      return [(p1[0] - p0[0]) / (2 * h), (p1[1] - p0[1]) / (2 * h), (p1[2] - p0[2]) / (2 * h)];
    }
    let cv = [0, 0, 0];
    if (this.prevCam && fr.historyValid && fr.dt > 0 && fr.dt < 0.1) {
      cv = [(cam[0] - this.prevCam[0]) / fr.dt, (cam[1] - this.prevCam[1]) / fr.dt, (cam[2] - this.prevCam[2]) / fr.dt];
      if (Math.hypot(...cv) > 60) cv = [0, 0, 0];
    }
    this.prevCam = [...cam];
    return cv;
  }
  strokeInfo(t, expo) {
    const out = [-1, 0, -1, 0];
    const tl = this.ctx.engine.tlState;
    const ev = tl?.flashEvent;
    if (!ev || !ev.strokes || ev.kind !== 'bolt') return out;
    let n = 0;
    for (const [o, a] of ev.strokes) {
      const x = tl.flashLocalT - o;
      if (x >= 0 && x <= expo && n < 2) {
        out[n * 2] = 1 - x / expo;
        out[n * 2 + 1] = 0.4 * Math.min(1, a);
        n++;
      }
    }
    return out;
  }
  prepare(enc, fr) {
    const P = this.params;
    const f = fr.frame.views;
    const u = this.uData;
    const t = fr.t;
    const cv = this.cameraVelocity(fr);
    const wd = f.wind;
    const U = wd[2] * P.windScale;
    const slant = (U / FALL) * P.sheetSlant;
    const qSpeed = Math.abs(U - slant * FALL);
    const qTiles = Math.max(2, 2 * Math.round((qSpeed * LOOP) / P.sheetScale / 2));
    const yTiles = Math.max(2, 2 * Math.round((FALL * LOOP) / (P.sheetScale * 2.5) / 2));
    const Sq = (qSpeed * LOOP) / qTiles;
    const Sy = (FALL * LOOP) / yTiles;
    const ph = (t / LOOP) * Math.PI * 2;
    let gd = 0,
      gv = 0,
      cd = 0,
      cvv = 0;
    const G = [
      [3, 1.0, 3.2],
      [7, 2.3, 2.0],
      [13, 0.7, 1.2],
    ];
    for (const [k, p0, A] of G) {
      const w = (k * Math.PI * 2) / LOOP;
      gv += A * Math.sin(k * ph + p0);
      gd -= (A / w) * Math.cos(k * ph + p0);
      cvv += 0.5 * A * Math.sin(k * ph + p0 * 1.7);
      cd -= ((0.5 * A) / w) * Math.cos(k * ph + p0 * 1.7);
    }
    const gs = P.gust;
    u.set([wd[0], wd[1], U, LOOP], 0);
    const tele = Math.min(1.2, Math.max(0.3, f.camRight[3] / 0.38));
    u.set([FALL, P.exposure * tele, P.rate * (f.fogColor[3] / 0.8), t], 4);
    u.set([P.opacity, P.minWidth, P.defocus, P.focus], 8);
    u.set([P.ambient, P.beam, P.flash, P.key], 12);
    u.set([P.sheetStrength, Sq, Sy, wd[3]], 16);
    u.set([P.camBlur, P.osc, P.debug || 0, fr.dt], 20);
    u.set([cv[0], cv[1], cv[2], slant], 24);
    u.set([BEAM_DROPS / 2, 160, P.sparkle, P.noBeamShadow ? 1 : 0], 28);
    const rd = norm3([wd[0] * U, -FALL, wd[1] * U]);
    const bu = norm3(cross3(rd, [0, 1, 0]));
    const bv = cross3(bu, rd);
    const lb = SCENE.lighthouse.base;
    const sc = [SCENE.stack.center[0] + 2, 34, SCENE.stack.center[2] - 1];
    const cam = fr.cam.position;
    const fwd = norm3([fr.cam.target[0] - cam[0], fr.cam.target[1] - cam[1], fr.cam.target[2] - cam[2]]);
    const toS = [sc[0] - cam[0], sc[1] - cam[1], sc[2] - cam[2]];
    const dS = Math.hypot(...toS);
    const reach = Math.min(Math.max(dot3(toS, fwd), 4), 30);
    const focus = [cam[0] + fwd[0] * reach, cam[1] + fwd[1] * reach, cam[2] + fwd[2] * reach];
    const localW = 1 - Math.min(1, Math.max(0, (dS - 50) / 30));
    u.set([P.splashSize, P.splashAlpha, 0.6, localW], 32);
    u.set([P.veil, 20, 420, P.veilStreaks], 36);
    u.set(this.strokeInfo(t, P.exposure), 40);
    u.set([gd * gs, gv * gs, cd * gs, cvv * gs], 44);
    u.set([sc[0], sc[1], sc[2], 42], 48);
    u.set([dot3(focus, bu), dot3(focus, bv), 0, 0], 52);
    u.set([lb[0], lb[1], lb[2], SCENE.lighthouse.baseRadius + 2.5], 56);
    this.device.queue.writeBuffer(this.uBuf, 0, u);
    this.device.queue.writeBuffer(
      this.cuBuf,
      0,
      new Float32Array([f.params[2], P.veil > 0 ? 1 : 0, this.veilDiv || 2, 0]),
    );
  }
  renderRain(enc, resolved) {
    const engine = this.ctx.engine;
    const P = this.params;
    if (P.splashAlpha > 0) {
      const cpass = enc.beginComputePass();
      cpass.setPipeline(this.spComp);
      cpass.setBindGroup(0, engine.globalBG);
      cpass.setBindGroup(1, engine.sceneInputBG);
      cpass.setBindGroup(2, this.spBGc);
      cpass.setBindGroup(3, engine.sharedSvc.bindGroup);
      cpass.dispatchWorkgroups(SPLASH_SLOTS / 64);
      cpass.end();
    }
    if (P.veil > 0) {
      const vp = enc.beginRenderPass({
        colorAttachments: [{ view: this.veilView, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
      });
      vp.setPipeline(this.veilPipe);
      vp.setBindGroup(0, engine.globalBG);
      vp.setBindGroup(1, engine.sceneInputBG);
      vp.setBindGroup(2, this.bg);
      vp.setBindGroup(3, engine.sharedSvc.bindGroup);
      vp.draw(3);
      vp.end();
    }
    const pass = enc.beginRenderPass({
      colorAttachments: [{ view: this.rainView, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
    });
    pass.setBindGroup(0, engine.globalBG);
    pass.setBindGroup(1, engine.sceneInputBG);
    pass.setBindGroup(2, this.bg);
    pass.setBindGroup(3, engine.sharedSvc.bindGroup);
    pass.setPipeline(this.pipe);
    pass.draw(4, this.total);
    if (P.splashAlpha > 0) {
      pass.setPipeline(this.spPipe);
      pass.setBindGroup(2, this.spBGr);
      pass.draw(4, SPLASH_SLOTS * SPLASH_DROPS);
    }
    pass.end();
    let bg = this.compBGs.get(resolved);
    if (!bg) {
      bg = this.device.createBindGroup({
        layout: this.compPipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: resolved },
          { binding: 1, resource: this.rainView },
          { binding: 2, resource: this.veilView },
          { binding: 3, resource: engine.views.depthCopy },
          { binding: 4, resource: { buffer: this.cuBuf } },
        ],
      });
      this.compBGs.set(resolved, bg);
    }
    const cp = enc.beginRenderPass({
      colorAttachments: [{ view: this.outView, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
    });
    cp.setPipeline(this.compPipe);
    cp.setBindGroup(0, bg);
    cp.draw(3);
    cp.end();
  }
  dispose() {
    this.enabled = false;
    this.rainTex?.destroy();
    this.outTex?.destroy();
    this.veilTex?.destroy();
  }
}
