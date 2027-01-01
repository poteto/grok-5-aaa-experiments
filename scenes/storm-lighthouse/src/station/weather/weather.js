import { generated as __slGen } from '../../engine/speed-load-cache.js';

import { SCENE } from '../../sceneDesc.js';
import { LAYOUT } from '../layout.js';
import { WORLD } from '../../core/world.js';
import { bakeNoise, NOISE_N } from './noise.js';
import { fastMarch, showerTable, asCompute, BACK_CS, BLUR_CS } from './fast.js';
import { BACK, BLUR, MARCH, COMP, STREAK, COPY } from './shaders.js';

export const WEATHER_LOOK = {
  gain: 1.0,
  sheets: 0.02,
  spindrift: 0.04,
  veil: 0.004,
  curtains: 0.011,
  horizon: 0.01,
  scud: 0.06,
  scudHeight: 58,
  front: 0.35,
  slant: 1.7,
  ambient: 1.0,
  key: 0.06,
  beam: 1.0,
  beamSpread: 2.2,
  flash: 0.6,
  veilBright: 1.0,
  darkCurtains: 0.8,
  selfShadow: 1.0,
  glow: 0.5,
  rain: 1.0,
  rainOverSubject: 0.5,
  shutter: 0.014,
  flecks: 0.6,
  nearCap: 0.5,
  farCap: 0.62,
  showerLean: 1.0,
  showerTone: 1.12,
  steps: 72,
  farSteps: 48,
};

const PER_LAYER = 16000;

export const WEATHER_SPEED = {
  maxHeight: 181,
  interleave: '2x1',
  stepScale: 0.6,
  farScale: 0.6,
  beamSamples: 8,
  keyReuse: 25,
  soft: 0.8,
  kernel: 0.9,
  blend: 0.3,
  resetSoft: 1,
};

export class WeatherModule {
  static id = 'weather';
  static needs = ['stack'];
  order = 20.25;
  look = { ...WEATHER_LOOK };
  async init(ctx) {
    this.ctx = ctx;
    Object.assign(this.look, ctx.options.weatherLook || {});
    const dev = (this.dev = ctx.device),
      T = GPUTextureUsage,
      B = GPUBufferUsage,
      F = GPUShaderStage.FRAGMENT,
      VF = F | GPUShaderStage.VERTEX;
    this.nt = dev.createTexture({
      label: 'wxNoise',
      size: [NOISE_N, NOISE_N, NOISE_N],
      dimension: '3d',
      format: 'rgba8unorm',
      usage: T.TEXTURE_BINDING | T.COPY_DST,
    });
    dev.queue.writeTexture(
      { texture: this.nt },
      await __slGen('station/weather/noise.js', 'bakeNoise', bakeNoise, [7 + ctx.seed]),
      { bytesPerRow: NOISE_N * 4, rowsPerImage: NOISE_N },
      [NOISE_N, NOISE_N, NOISE_N],
    );
    this.nv = this.nt.createView();
    this.u = new Float32Array(40);
    this.ub = dev.createBuffer({ size: 160, usage: B.UNIFORM | B.COPY_DST });
    const lay = (extra, v = F) =>
      dev.createBindGroupLayout({
        entries: [
          { buffer: {}, visibility: v },
          { texture: { viewDimension: '3d' }, visibility: v },
          ...extra.map((e) => ({ ...e, visibility: v })),
        ].map((e, binding) => ({ binding, ...e })),
      });
    const t2 = { texture: { sampleType: 'unfilterable-float' } };
    this.lM = lay([{ texture: {} }]);
    this.lC = lay([t2, t2]);
    this.lS = lay([], VF);
    const bl = (s, d) => ({ color: { srcFactor: s, dstFactor: d }, alpha: { srcFactor: 'zero', dstFactor: 'one' } });
    const over = [{ format: ctx.HDR_FORMAT, blend: bl('one', 'one-minus-src-alpha') }];
    const pipe = (label, code, l, targets, world, topology = 'triangle-list') => {
      const module = ctx.shader(
        '// #include common\n// #include sceneinputs\n' +
          (world ? '// #include oceansample\n// #include stacksample\n' : '') +
          code,
        label,
      );
      return dev.createRenderPipelineAsync({
        label,
        layout: ctx.pipelineLayout(ctx.sceneInputLayout, l, world),
        vertex: { module, entryPoint: 'vs' },
        fragment: { module, entryPoint: 'fs', targets },
        primitive: { topology },
      });
    };
    const rt = { format: 'rgba16float' };
    const cm = ctx.shader(COPY, 'wxCopy');
    const mode = ctx.options?.weatherMode || (ctx.profile?.name === 'full' ? 'reference' : 'fast');
    const vol = mode === 'reference' ? null : ctx.services?.perf?.volumetrics;
    let fastPipes = null;
    if (vol) {
      const S = (this.speed = { ...WEATHER_SPEED, ...(ctx.options.weatherSpeed || {}) });
      this.showers = showerTable();
      const n = this.showers.length;
      this.fu = new Float32Array(16 + n * 8);
      this.fb = dev.createBuffer({ size: this.fu.byteLength, usage: B.UNIFORM | B.COPY_DST });
      let top = 0;
      this.showers.forEach(([x, z, R, H, a, b], k) => {
        this.fu.set([x, z, R, H], 16 + k * 4);
        this.fu.set([a, b, 0, 0], 16 + (n + k) * 4);
        top = Math.max(top, H * 1.16);
      });
      this.fu[14] = top;
      const CS = GPUShaderStage.COMPUTE,
        st = { storageTexture: { format: 'rgba16float' } };
      this.lF = lay([{ texture: {} }, { buffer: {} }, { sampler: {} }, st, st], CS);
      this.lD = dev.createBindGroupLayout({
        entries: [{ buffer: {} }, { texture: {} }, st].map((e, binding) => ({ ...e, binding, visibility: CS })),
      });
      const cs = (label, code, entryPoint, l) =>
        dev.createComputePipelineAsync({
          label,
          layout: l ? ctx.pipelineLayout(ctx.sceneInputLayout, l, true) : 'auto',
          compute: {
            module: l
              ? ctx.shader(
                  '// #include common\n// #include sceneinputs\n// #include oceansample\n// #include stacksample\n' +
                    code,
                  label,
                )
              : dev.createShaderModule({ code }),
            entryPoint,
          },
        });
      const [wx, wz] = SCENE.wind.dir,
        wl = Math.hypot(wx, wz);
      fastPipes = [
        cs('wxFast', asCompute(fastMarch(vol, n, { keyReuse: S.keyReuse || 0 })), 'main', this.lF),
        vol.createMarch({
          label: 'weather',
          layers: 2,
          adapted: true,
          maxDepth: 2400,
          reproject: [80, 700],
          velocity: [
            [(wx / wl) * 12, 0, (wz / wl) * 12],
            [(wx / wl) * 6, 0, (wz / wl) * 6],
          ],
          ...S,
          writable: true,
        }),
        cs('wxDown', BACK_CS, 'down', this.lD),
        cs('wxBlur', BLUR_CS, 'blur'),
      ];
    }
    [this.pB, this.pX, this.pY, this.pK, this.pM, this.pC, this.pD, this.pZ, this.pS] = await Promise.all([
      ...(fastPipes
        ? [0, 0, 0]
        : [
            pipe('wxBack', BACK, this.lM, [rt], false),
            pipe('wxBlurX', BLUR(1, 0), this.lM, [rt], false),
            pipe('wxBlurY', BLUR(0, 1), this.lM, [rt], false),
          ]),
      dev.createRenderPipelineAsync({
        label: 'wxCopy',
        layout: 'auto',
        vertex: { module: cm, entryPoint: 'vs' },
        fragment: { module: cm, entryPoint: 'fs', targets: [{ format: ctx.HDR_FORMAT }] },
      }),
      ...(fastPipes || [
        pipe('wxMarch', MARCH, this.lM, [rt, rt, rt], true),
        pipe('wxComp', COMP, this.lC, over, false),
        0,
        0,
      ]),
      pipe('wxStreak', STREAK, this.lS, over, true, 'triangle-strip'),
    ]);
    this.bt = [0, 1].map(() =>
      dev.createTexture({
        size: [64, 36],
        format: 'rgba16float',
        usage: (fastPipes ? T.STORAGE_BINDING : T.RENDER_ATTACHMENT) | T.TEXTURE_BINDING,
      }),
    );
    this.bv = this.bt.map((t) => t.createView());
    if (fastPipes) {
      this.layer = this.pC;
      this.nsmp = dev.createSampler({
        minFilter: 'linear',
        magFilter: 'linear',
        addressModeU: 'repeat',
        addressModeV: 'repeat',
        addressModeW: 'repeat',
      });
      this.groups = new Map();
      this.gZ = this.bg(this.pZ.getBindGroupLayout(0), [this.bv[1], this.bv[0]]);
      dev.queue.writeBuffer(this.fb, 0, this.fu);
    }
    this.gM = this.group(this.lM, [this.bv[0]]);
    this.gX = this.group(this.lM, [this.bv[0]]);
    this.gY = this.group(this.lM, [this.bv[1]]);
    this.gS = this.group(this.lS, []);
  }
  bg(layout, r) {
    return this.dev.createBindGroup({ layout, entries: r.map((resource, binding) => ({ binding, resource })) });
  }
  group(layout, extra) {
    return this.dev.createBindGroup({
      layout,
      entries: [{ buffer: this.ub }, this.nv, ...extra].map((resource, binding) => ({ binding, resource })),
    });
  }
  resize(w, h) {
    this.tex?.forEach((t) => t.destroy());
    this.size = [w, h];
    this.copy = null;
    this.postTAATexture?.destroy();
    this.postTAATexture = null;
    this.copies = new Map();
    if (this.look.rain > 0) this.makeOut();
    this.div = h > 1300 ? 4 : h >= 300 ? 3 : 1;
    if (this.layer) {
      this.tex = [];
      this.v = true;
      this.layer.reset();
      this.groups.clear();
      this.gDirect = this.ctx.engine.views?.color
        ? this.bg(this.lD, [{ buffer: this.ub }, this.ctx.engine.views.color, this.bv[1]])
        : null;
      if (!this.gDirect || this.ctx.engine.off.has('speedIdle')) this.makeCopy();
      return;
    }
    this.tex = [0, 1, 2].map(() =>
      this.dev.createTexture({
        size: [Math.ceil(w / this.div), Math.ceil(h / this.div)],
        format: 'rgba16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      }),
    );
    this.v = this.tex.map((t) => t.createView());
    this.copy = this.dev.createTexture({
      size: [w, h],
      format: this.ctx.HDR_FORMAT,
      usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.tex.push(this.copy);
    this.gB = this.group(this.lM, [this.copy.createView()]);
    this.gN = this.group(this.lC, [this.v[0], this.v[2]]);
    this.gF = this.group(this.lC, [this.v[1], this.v[2]]);
  }
  makeCopy() {
    this.copy = this.dev.createTexture({
      size: this.size,
      format: this.ctx.HDR_FORMAT,
      usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.tex.push(this.copy);
    this.gB = this.bg(this.lD, [{ buffer: this.ub }, this.copy.createView(), this.bv[1]]);
  }
  makeOut() {
    this.postTAATexture = this.dev.createTexture({
      size: this.size,
      format: this.ctx.HDR_FORMAT,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
    });
    this.out = this.postTAATexture.createView();
  }
  prepare(enc, fr) {
    const L = this.look,
      f = fr.frame.views;
    this.on = L.gain > 0 && !this.ctx.engine.off.has('weather');
    if (!this.on) return;
    const c = f.camPos,
      fw = f.camFwd,
      S = [LAYOUT.tower.c[0], 32, LAYOUT.tower.c[1]];
    const D = Math.max(30, Math.min(400, (S[0] - c[0]) * fw[0] + (S[1] - c[1]) * fw[1] + (S[2] - c[2]) * fw[2]));
    const [wx, wz] = SCENE.wind.dir,
      wl = Math.hypot(wx, wz);
    const len = WORLD.loop || 24,
      t = WORLD.looping !== false ? ((fr.t % len) + len) % len : fr.t;
    this.u.set([
      wx / wl,
      wz / wl,
      t,
      D * 0.7,
      ...S,
      D,
      L.sheets,
      L.spindrift,
      L.veil,
      L.curtains,
      L.scud,
      L.front,
      L.horizon,
      L.slant,
      L.ambient,
      L.key,
      L.beam,
      L.flash,
      L.veilBright,
      L.gain,
      L.scudHeight,
      L.selfShadow,
      L.rain * Math.min(1.5, L.gain),
      L.shutter,
      PER_LAYER,
      L.rainOverSubject,
      this.div || 2,
      this.layer ? Math.min(96, L.steps) : Math.min(96, Math.round(L.steps * 0.6)),
      Math.min(48, L.farSteps),
      t * 0.004,
      L.darkCurtains,
      L.beamSpread,
      L.flecks,
      L.glow,
      L.nearCap,
      L.farCap,
      L.showerLean,
      L.showerTone,
    ]);
    this.dev.queue.writeBuffer(this.ub, 0, this.u);
  }
  pass(enc, views, clear, fn) {
    const e = this.ctx.engine;
    const p = enc.beginRenderPass({
      colorAttachments: views.map((view) => ({
        view,
        loadOp: clear ? 'clear' : 'load',
        storeOp: 'store',
        clearValue: [0, 0, 0, 0],
      })),
    });
    p.setBindGroup(0, e.globalBG);
    p.setBindGroup(1, e.sceneInputBG);
    p.setBindGroup(3, e.sharedSvc.bindGroup);
    fn(p);
    p.end();
  }
  drawVolume(enc, fr, engine) {
    if (!this.on || !this.v) return;
    this.direct = !!(this.layer && this.gDirect) && !engine.off.has('speedIdle');
    if (!this.direct && !this.copy) this.makeCopy();
    if (!this.direct)
      enc.copyTextureToTexture({ texture: engine.targets.color }, { texture: this.copy }, [fr.width, fr.height]);
    if (this.layer) return this.drawFast(enc, fr, engine);
    for (const [v, pp, g] of [
      [this.bv[0], this.pB, this.gB],
      [this.bv[1], this.pX, this.gX],
      [this.bv[0], this.pY, this.gY],
    ])
      this.pass(enc, [v], true, (p) => {
        p.setPipeline(pp);
        p.setBindGroup(2, g);
        p.draw(3);
      });
    this.pass(enc, this.v, true, (p) => {
      p.setPipeline(this.pM);
      p.setBindGroup(2, this.gM);
      p.draw(3);
    });
    this.pass(enc, [engine.views.color], false, (p) => {
      p.setPipeline(this.pC);
      p.setBindGroup(2, this.gF);
      p.draw(3);
    });
  }
  drawFast(enc, fr, engine) {
    const S = this.speed,
      L = this.look,
      u = this.fu,
      f = fr.frame.views;
    const flash = f.flashPos[3] * L.flash,
      pf = this.flash || 0,
      df = Math.abs(flash - pf) / (Math.max(flash, pf) + 0.05);
    this.flash = flash;
    const info = this.layer.begin(fr, { reactivity: Math.min(1, df * 8) });
    u.set(info.params, 0);
    const near = Math.max(8, Math.min(96, Math.round(Math.min(96, L.steps) * S.stepScale)));
    u.set(
      [
        near,
        Math.min(48, Math.max(4, Math.round(Math.min(48, L.farSteps) * S.farScale))),
        0,
        near / Math.max(1, Math.min(96, L.steps)),
      ],
      8,
    );
    const wx = this.u[0],
      wz = this.u[1];
    u.set(
      [
        (-0.3 * wx + 0.65 * wz) * L.showerLean,
        (-0.3 * wz - 0.65 * wx) * L.showerLean,
        u[14],
        Math.min(12, Math.max(1, S.beamSamples)),
      ],
      12,
    );
    this.dev.queue.writeBuffer(this.fb, 0, u, 0, 16);
    const views = this.layer.inputViews;
    let g = this.groups.get(views);
    if (!g) this.groups.set(views, (g = this.group(this.lF, [this.bv[0], { buffer: this.fb }, this.nsmp, ...views])));
    this.layer.render(enc, fr, {
      compute: (c, { width, height }) => {
        c.setBindGroup(0, engine.globalBG);
        c.setBindGroup(1, engine.sceneInputBG);
        c.setBindGroup(3, engine.sharedSvc.bindGroup);
        c.setPipeline(this.pD);
        c.setBindGroup(2, this.direct ? this.gDirect : this.gB);
        c.dispatchWorkgroups(8, 9);
        c.setPipeline(this.pZ);
        c.setBindGroup(0, this.gZ);
        c.dispatchWorkgroups(8, 9);
        c.setPipeline(this.pM);
        c.setBindGroup(0, engine.globalBG);
        c.setBindGroup(2, g);
        c.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8));
      },
    });
    this.layer.composite(enc, engine.views.color, 1);
  }
  drawPostTransparent(enc, fr, engine) {
    if (!this.on || !this.v) return;
    const L = this.look;
    if (!(L.sheets > 0 || L.spindrift > 0 || L.veil > 0 || L.scud > 0 || L.beam > 0)) return;
    if (this.layer) return this.layer.composite(enc, engine.views.color, 0);
    this.pass(enc, [engine.views.color], false, (p) => {
      p.setPipeline(this.pC);
      p.setBindGroup(2, this.gN);
      p.draw(3);
    });
  }
  idlePostTAA() {
    return !this.on || !this.v || this.look.rain <= 0;
  }
  drawPostTAA(enc, resolved) {
    if (!this.on || !this.v || this.look.rain <= 0) return resolved;
    if (!this.postTAATexture) this.makeOut();
    let g = this.copies.get(resolved);
    if (!g)
      this.copies.set(
        resolved,
        (g = this.dev.createBindGroup({
          layout: this.pK.getBindGroupLayout(0),
          entries: [{ binding: 0, resource: resolved }],
        })),
      );
    const p = enc.beginRenderPass({
      colorAttachments: [{ view: this.out, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
    });
    p.setPipeline(this.pK);
    p.setBindGroup(0, g);
    p.draw(3);
    const e = this.ctx.engine;
    p.setPipeline(this.pS);
    p.setBindGroup(0, e.globalBG);
    p.setBindGroup(1, e.sceneInputBG);
    p.setBindGroup(2, this.gS);
    p.setBindGroup(3, e.sharedSvc.bindGroup);
    p.draw(4, PER_LAYER * 7);
    p.end();
    return this.out;
  }
  dispose() {
    this.layer?.dispose();
    this.fb?.destroy();
    this.bt?.forEach((t) => t.destroy());
    this.tex?.forEach((t) => t.destroy());
    this.nt?.destroy();
    this.postTAATexture?.destroy();
  }
}
