import { COMMON_WGSL } from '../../../../../engine/shaders/common.js';
import { buffer, shader, tex, FULLSCREEN_VS } from '../../../../../engine/gpu.js';
import { ubuf, OVER } from '../../../../../engine/fx/util.js';
import { NAVE_FRAME as F } from '../flow.js';
import { POUR_TAKE } from './take.js';
import { pourW, pourD } from './flow.js';
import { createPour, CONTROL_DEFAULTS } from './kit/pour.js';
import { DEFAULTS as KIT_DEFAULTS, PRESETS as KIT_PRESETS } from './kit/src/index.js';
import { preloadLiquid } from './kit/src/player.js';
import { pourFeed, pourJetBox } from './jet.js';
import { makeGpu, norm, dot, MIP2 } from './kit/src/gpu.js';
import * as H from './host.js';
import * as KG from './kitglue.js';
import { pourBounds, pourInView } from './cull.js';
import { saveWanted } from './kit/src/save.js';

export const POUR_URL = new URL(
  `../../../../../assets/focus/water/pour/${POUR_TAKE.pack || ''}manifest.json`,
  import.meta.url,
).href;

export const pourLoad = (d, t = {}) => {
  const t0 = performance.now();
  return fetch(POUR_URL)
    .then((r) => r.json())
    .then((m) =>
      fetch(new URL(m.pack.file || 'liquid.pak', POUR_URL))
        .then((r) => r.arrayBuffer())
        .then((b) => {
          try {
            const q = ['high', 'medium', 'low'].includes(t.pourq)
                ? t.pourq
                : ['high', 'medium', 'low'][+t.pourq] || POUR_KIT.quality,
              O = { ...KIT_PRESETS[q || 'high'], ...POUR_KIT.controls, ...(POUR_TAKE.controls || {}) };
            if (m.pack.file)
              preloadLiquid(POUR_URL, { seamless: true, keep: O.keep, keepOfSource: true, volEvery: O.volEvery }, m, b);
          } catch {}
          return { manifest: m, bytes: b, pourMs: performance.now() - t0 };
        }),
    );
};

const MAXB = {
  color: { srcFactor: 'one', dstFactor: 'one', operation: 'max' },
  alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'max' },
};
const PRE = 'diagnostic(off, derivative_uniformity);\n';

export const POUR_LOOK = {
  tone: 1,
  expo: 0.24,
  live: 1.0,
  cover: 2.5,
  envK: 1.0,
  cube: 1,
  radius: 1.3,
  fade: -1,
  tol: 0.06,
  prip: 1.0,
  dy: 0,
  dx: 0,
  dz: 0,
  gain: 0.36,
  top: 0.9,
  hold: 0.7,
  tint: 0.3,
  warm: 0.06,
  sat: 1.0,
  mask: 0.85,
  fmask: 0.5,
  smask: 1.0,
  sunShare: 0.05,
  key: 1.0,
  sky: 1.0,
  keyWarm: 1.0,
  skyWarm: 0.0,
  wave: 0.12,
  waveR: 0.8,
  pcloud: 0.3,
  pgain: 1.0,
  pfroth: 0.0,
  size: 0.6,
  jetR: 1.0,
  jetW: 1.0,
  jetL: 1.0,
  jetC: 0.7,
  lift: 0.06,
  lipTol: 0.05,
  lanes: 1.2,
  swell: 0.015,
  lipW: 0.5,
};

export const POUR_KIT = { quality: 'high', controls: { inletShade: 0 } };

const KNOBS = [null, 'width', 'froth', 'fringe', 'spray', 'boil', null];

export class PourSim {
  constructor(engine, K, P, loading) {
    this.e = engine;
    this.K = K;
    this.P = P;
    const r = (this.r = engine.renderer);
    this.d = r.device;
    this.host = engine.pour;
    this.T = POUR_TAKE;
    this.on = true;
    this.ok = false;
    const look = POUR_TAKE.look || {};
    this.tune = { ...POUR_LOOK, ...CONTROL_DEFAULTS, ...POUR_KIT.controls, ...(POUR_TAKE.controls || {}), ...look };
    const t = engine.options?.tune || {};
    for (const n in t)
      if (n.startsWith('ps_')) {
        const c = n.slice(3);
        if (c in this.tune || c in KIT_DEFAULTS) this.tune[c] = +t[n];
      }
    this.quality = ['high', 'medium', 'low'].includes(t.pourq)
      ? t.pourq
      : ['high', 'medium', 'low'][+t.pourq] || POUR_KIT.quality;
    const cull = +(t.poursave ?? 1) !== 0 && +(t.poursave_cull ?? 1) !== 0;
    this.save = saveWanted(t);
    this.savings = {
      cull: {
        asked: cull,
        on: false,
        skipped: false,
        skips: 0,
        what: 'skip the fall while none of its water is in view',
      },
    };
    this.ready = (loading || pourLoad(this.d))
      .then(async (L) => {
        this.L = L;
        this.loadMs = L.pourMs || 0;
        const t1 = performance.now();
        await this.init();
        this.initMs = performance.now() - t1;
      })
      .catch((e) => {
        this.err = String(e?.stack || e);
        console.error('error pour: ' + this.err);
      });
    r.post.ready = Promise.all([r.post.ready, this.ready]);
    this.hook();
  }
  get k() {
    return this.on ? Math.max(0, 1 + this.K.get(-1)) : 0;
  }
  knob(i) {
    return Math.max(0, 1 + this.K.get(i));
  }
  toW(h) {
    return pourW([this.T.X0 - h[2], h[1], this.T.Z0 + h[0]]);
  }
  dirH(w) {
    return [dot(w, this.ax), w[1], dot(w, this.az)];
  }
  toH(w) {
    return this.dirH([w[0] - this.o[0], w[1] - this.o[1], w[2] - this.o[2]]);
  }
  xform() {
    const k = this.tune;
    return { position: this.toW([k.dx, k.dy, k.dz]), rotation: Math.atan2(-this.ax[2], this.ax[0]), scale: 1 };
  }
  poolOpt() {
    const k = this.tune;
    const p = { mode: 'churn', radius: k.radius, hostWater: k.tol || false, ripples: k.prip };
    if (k.fade >= 0) p.fade = k.fade;
    return p;
  }
  controls() {
    const c = {};
    for (const n in this.tune)
      if (!(n in POUR_LOOK) && (n in CONTROL_DEFAULTS || n in KIT_DEFAULTS)) c[n] = this.tune[n];
    KNOBS.forEach((n, i) => {
      if (n) {
        const f = this.knob(i);
        if (f !== 1 || this.knobbed) c[n] = (c[n] ?? CONTROL_DEFAULTS[n]) * f;
        if (f !== 1) this.knobbed = true;
      }
    });
    return c;
  }
  feed() {
    const T = this.T,
      P = this.P,
      C0 = T.channel,
      lip = T.hlip,
      src = this.L?.manifest?.source || {};
    const jet =
      T.jet === 'solved'
        ? null
        : { at: this.toH(P.spout.from), v0: this.dirH(P.spout.v0), time: P.spout.time, r: P.S.radius };
    const A = C0.along,
      surf = A[0][3],
      mouth = src.pour?.mouth ?? T.back;
    const x0 = Math.max(T.back - 0.06, mouth - 0.1);
    return {
      jet,
      D: {
        x0,
        w: C0.width / 2,
        z: lip[2],
        run: Math.min(lip[0] - 0.08, x0 + 0.22),
        surf,
        drop: Math.max(0, surf - A[A.length - 1][3]),
        floor: C0.floorY,
        lipY: lip[1],
      },
    };
  }
  async make() {
    const k = this.tune,
      r = this.r,
      g = k.tone ? 1 : k.expo;
    const s0 = [3.2, 2.95, 2.55],
      y0 = [0.5, 0.56, 0.66],
      ls = 2.974;
    const sunColor = s0.map((v) => (ls + (v - ls) * k.keyWarm) * k.key * g);
    const skyColor = y0.map((v, i) => (v + ([0.6, 0.56, 0.5][i] - v) * k.skyWarm) * k.sky * g);
    const sunDir = norm(r.env?.sunDir || [0.743, 0.669, 0]);
    const env = { sunDir, sunColor, skyColor, exposure: g };
    if (k.cube) {
      env.cube = this.envT;
      env.cubeSize = 512;
    }
    const url = this.packURL(),
      fd = (this.fd = this.feed());
    const pour = await createPour(this.d, {
      width: r.w || 1920,
      height: r.h || 1080,
      quality: this.quality,
      url,
      transform: this.xform(),
      env,
      pool: this.poolOpt(),
      controls: this.controls(),
      hook: pourFeed(fd.jet, fd.D),
      depthType: r.samples > 1 ? 'msaa' : 'depth',
      save: this.save,
      saveCtx: { reach: 0.5 * k.waveR },
      known: !this.pour && !this.url && this.e.bakes?.expect('liquid') ? this.e.bakes.liquid() : null,
      knownRefused: () => this.e.bakes?.refuse('liquid'),
    });
    this.made = { g, tone: k.tone };
    return pour;
  }
  packURL() {
    return this.url || POUR_URL;
  }
  async remake(o = {}) {
    Object.assign(this.tune, o);
    if (o.quality) this.quality = o.quality;
    const old = this.pour;
    const p = await this.make();
    this.adopt(p);
    old?.dispose();
    this.baked = 0;
    this.last = null;
    this.filled = false;
    return p;
  }
  adopt(pour) {
    this.pour = pour;
    const W = (this.W = pour.internal);
    Object.assign(this.savings, pour.savings);
    this.gP = this.cP.bind([this.cb, pour.ripples.texture, W.textures.pool2, this.g.clp, this.pv]);
    const b = W.box,
      R = this.tune.radius,
      c = W.churn;
    this.corners = [];
    for (let i = 0; i < 8; i++) this.corners.push(pour.toWorld([b[i & 1 ? 3 : 0], b[i & 2 ? 4 : 1], b[i & 4 ? 5 : 2]]));
    for (let i = 0; i < 16; i++)
      this.corners.push(
        pour.toWorld([c[0] + Math.cos((i * Math.PI) / 8) * R, 0, c[2] + Math.sin((i * Math.PI) / 8) * R]),
      );
    if (this.fd.jet) {
      const { lo, hi } = pourJetBox(this.fd.jet, this.fd.D);
      for (let i = 0; i < 8; i++)
        this.corners.push(pour.toWorld([i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]]));
      W.box = [
        Math.min(b[0], lo[0]),
        b[1],
        Math.min(b[2], lo[2]),
        Math.max(b[3], hi[0]),
        Math.max(b[4], hi[1]),
        Math.max(b[5], hi[2]),
      ];
    }
    this.wbox = null;
    this.bounds = pourBounds(
      pour,
      W,
      this.L?.manifest?.source?.grid,
      this.tune,
      this.fd.jet ? pourJetBox(this.fd.jet, this.fd.D) : null,
      this.P.spills[0].to,
    );
    this.savings.cull.on = this.savings.cull.asked && !!this.bounds;
    const lip = W.lip;
    this.top = pour.toWorld([lip[0] + 0.1, lip[1] - 0.1, lip[2]]);
    this.foot = pour.toWorld([c[0], 0.35, c[2]]);
  }
  async init() {
    const d = this.d,
      r = this.r,
      TU = GPUTextureUsage;
    this.o = this.toW([0, 0, 0]);
    this.ax = pourD([0, 0, 1]);
    this.az = pourD([-1, 0, 0]);
    const g = (this.g = makeGpu(d));
    const EN = 512,
      EM = 10;
    this.envT = g.tex([EN, EN, 6], 'rgba16float', TU.STORAGE_BINDING | TU.TEXTURE_BINDING, { mipLevelCount: EM });
    this.lb = g.buf(64);
    this.u = new Float32Array(28);
    this.ub = ubuf(d, 112);
    this.rb = ubuf(d, 16);
    this.cu = new Float32Array(12);
    this.cb = ubuf(d, 48);
    this.mv = new Float32Array(16);
    const C = GPUShaderStage.COMPUTE;
    const ent = {
      u: { buffer: {} },
      s: { buffer: { type: 'read-only-storage' } },
      w: { buffer: { type: 'storage' } },
      a: { texture: { viewDimension: '2d-array' } },
      t: { texture: {} },
      o: { storageTexture: { format: 'rgba16float', viewDimension: '2d-array', access: 'write-only' } },
    };
    const comp = async (n, spec, code) => {
      const bl = d.createBindGroupLayout({
        entries: [...spec].map((c, binding) => ({ binding, visibility: C, ...ent[c] })),
      });
      const p = await d.createComputePipelineAsync({
        label: 'pour' + n,
        layout: d.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, bl] }),
        compute: { module: shader(d, PRE + COMMON_WGSL + code, 'pour' + n), entryPoint: 'main' },
      });
      return {
        p,
        bind: (res) =>
          d.createBindGroup({
            layout: bl,
            entries: res.map((x, binding) => ({ binding, resource: x instanceof GPUBuffer ? { buffer: x } : x })),
          }),
      };
    };
    const [pour, cL, cE, cM, cM2, pI, pC, cP] = await Promise.all([
      this.make(),
      comp('Light', 'uawt', H.POUR_LIGHT),
      comp('Env', 'usao', KG.KIT_ENV),
      g.compute('mipA', H.POUR_MIPA, 'aA'),
      g.compute('mip2', MIP2('rgba16float'), 'tW'),
      g.render('in', FULLSCREEN_VS + KG.KIT_IN, 'urt', ['rgba16float'], { vs: 'vsFull' }),
      g.render(
        'comp',
        FULLSCREEN_VS + KG.KIT_COMP,
        'urtttu',
        [
          { format: 'rgba16float', blend: OVER },
          { format: 'r8unorm', blend: MAXB },
        ],
        { vs: 'vsFull' },
      ),
      g.compute('plunge', H.POUR_PLUNGE, 'uttsV'),
    ]);
    Object.assign(this, { cL, cE, cM, cM2, pI, pC, cP });
    this.lv = Array.from({ length: EM }, (_, l) =>
      this.envT.createView({ dimension: '2d-array', baseMipLevel: l, mipLevelCount: 1 }),
    );
    this.mips = this.lv.slice(1).map((v, i) => [cM.bind([this.lv[i], v]), (EN >> (i + 1)) / 8]);
    this.pt = tex(d, 136, 80, 'rgba8unorm', TU.TEXTURE_BINDING | TU.STORAGE_BINDING, {
      depth: 12,
      dimension: '3d',
      label: 'pourPlunge',
    });
    this.pv = this.pt.createView();
    this.adopt(pour);
    await this.warm();
    this.ok = true;
  }
  async warm() {
    const d = this.d,
      r = this.r,
      TU = GPUTextureUsage,
      size = [r.w || 1920, r.h || 1080];
    if (r.samples > 1) return;
    const a = d.createTexture({ size, format: 'rgba16float', usage: TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT }),
      b = d.createTexture({ size, format: 'rgba16float', usage: TU.RENDER_ATTACHMENT });
    const z = d.createTexture({ size, format: 'depth32float', usage: TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT });
    try {
      const enc = d.createCommandEncoder();
      this.pour.update(enc, 0);
      this.pour.render(enc, {
        camera: { pos: this.toW([4, 1.4, 1.5]), target: this.toW([0.2, 0.8, 0]), fov: 40 },
        scene: a.createView(),
        depth: z.createView(),
        target: b.createView(),
        extra: new Float32Array(16).fill(0.5),
      });
      d.queue.submit([enc.finish()]);
      await d.queue.onSubmittedWorkDone();
    } catch (e) {
      console.warn('pour warm-up: ' + e);
    }
    a.destroy();
    b.destroy();
    z.destroy();
    this.last = null;
  }
  hook() {
    const p = this.host,
      e = this.e,
      imp = e.impact;
    const draw0 = p.draw.bind(p);
    const keep = p.strands.slice(0, 1).map((s) => ({ ...s, from: [s.from[0], s.from[1] - 50, s.from[2]], air: 0 }));
    const A = new Float32Array(Math.max(1, keep.length) * 32);
    keep.forEach((s, j) =>
      A.set(
        [
          ...s.from,
          s.T,
          ...s.v0,
          s.w0,
          s.r,
          s.th0,
          s.seed,
          s.con,
          s.rough,
          s.brk,
          s.sway,
          s.air,
          ...s.drift,
          s.gate,
          s.om,
          s.osc,
          s.lead,
          s.em,
          ...s.ax,
          s.flare,
          s.soft,
          ...(s.ph || [0, 0, 0, 1]),
        ],
        j * 32,
      ),
    );
    this.ksb = buffer(this.d, A, GPUBufferUsage.STORAGE, 'pourKeep');
    const old = { sb: p.sb, strands: p.strands, ne: p.ne, box: null };
    let was = false;
    p.draw = (enc) => {
      const on = this.ok && this.k > 0.001;
      if (on !== was) {
        was = on;
        if (on) {
          p.rect();
          old.box = p.box;
          Object.assign(p, { sb: this.ksb, strands: keep, ne: 0 });
        } else Object.assign(p, old);
        p.src = null;
      }
      if (!on) return draw0(enc);
      const R = this.rect();
      if (!R) {
        if (p.nd) {
          const cr = p.tune.crown;
          p.tune.crown = 0;
          if (p.spd) p.spd.alone = this.savings.cull.asked;
          draw0(enc);
          if (p.spd) p.spd.alone = false;
          p.tune.crown = cr;
        } else p.sc = null;
        return;
      }
      const crown = p.tune.crown,
        nd = p.nd,
        nx = p.nx;
      p.tune.crown = 0;
      p.nd = 0;
      p.nx = 0;
      p.box = this.wbox;
      draw0(enc);
      p.tune.crown = crown;
      p.nd = nd;
      p.nx = nx;
      if (!p.drawn) {
        if (!p.probe || !p.P.pipe) return;
        this.r.sceneCopy.run(enc);
        if (!p.mask || p.mask.width !== this.r.w || p.mask.height !== this.r.h) {
          p.mask?.destroy();
          p.mask = tex(
            this.d,
            this.r.w,
            this.r.h,
            'r8unorm',
            GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
          );
          p.mask.v = p.mask.createView();
        }
        enc
          .beginRenderPass({
            colorAttachments: [{ view: p.mask.v, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
          })
          .end();
        p.drawn = true;
        p.sc = [R[0] / this.r.w, R[1] / this.r.h, R[2] / this.r.w, R[3] / this.r.h];
        this.draw(enc, R);
        return;
      }
      this.draw(enc, R);
      p.u[13] = nx;
      p.u[14] = nd;
      this.d.queue.writeBuffer(p.ub, 0, p.u);
      if (nx + nd) {
        const r = this.r,
          s = enc.beginRenderPass({
            colorAttachments: [
              { view: r.post.lit.v, loadOp: 'load', storeOp: 'store' },
              { view: p.mask.v, loadOp: 'load', storeOp: 'store' },
            ],
          });
        s.setPipeline(p.P.pipe);
        s.setBindGroup(0, r.frameBG);
        s.setBindGroup(
          1,
          p.P.memo([p.ub, p.sb, p.probe.cv, r.sceneCopy.colorView, r.sceneCopy.depthView, p.dv, p.eb, p.xb, p.db]),
        );
        s.draw(6, nx + nd);
        s.end();
      }
    };
    if (e.fxFalls) {
      const D = e.fxFalls,
        s0 = D.sample.bind(D),
        I0 = D.I;
      D.sample = (t, o) => {
        const on = this.ok && this.k > 0.001;
        D.I = on ? [] : I0;
        return on ? 0 : s0(t, o);
      };
    }
    if (e.wtrSim?.splash) {
      const c = e.wtrSim.splash,
        d0 = c.draw.bind(c);
      c.draw = (enc) => {
        if (!(this.ok && this.k > 0.001)) d0(enc);
      };
    }
    if (imp) {
      const prep = imp.prepare;
      let mine = false;
      imp.prepare = (enc) => {
        const on = this.ok && this.k > 0.001 && imp.ok;
        if (on !== mine) {
          mine = on;
          this.r.setExt(27, on ? this.pv : imp.ot.createView());
          this.last = null;
          if (on) {
            imp.nS = 0;
            imp.nSub = 0;
            imp.liq?.setExtraData(imp.X, 0);
          }
        }
        if (!on) return prep(enc);
        this.plunge(enc, imp);
      };
    }
  }
  rect() {
    const C = this.savings.cull;
    if (C.on) {
      C.skipped = !pourInView(this.bounds, this.r);
      if (C.skipped) {
        C.skips++;
        return null;
      }
    }
    return this.looseRect();
  }
  looseRect() {
    const r = this.r,
      M = r.viewProj;
    let x0 = 1e9,
      y0 = 1e9,
      x1 = -1e9,
      y1 = -1e9,
      back = 0;
    if (!this.wbox) {
      const lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      for (const c of this.corners)
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k], c[k] - 0.3);
          hi[k] = Math.max(hi[k], c[k] + 0.3);
        }
      this.wbox = [lo, hi];
    }
    for (const [x, y, z] of this.corners) {
      const w = M[3] * x + M[7] * y + M[11] * z + M[15];
      if (w < 0.1) {
        back++;
        continue;
      }
      const cx = (M[0] * x + M[4] * y + M[8] * z + M[12]) / w,
        cy = (M[1] * x + M[5] * y + M[9] * z + M[13]) / w;
      x0 = Math.min(x0, cx);
      x1 = Math.max(x1, cx);
      y0 = Math.min(y0, cy);
      y1 = Math.max(y1, cy);
    }
    if (back === this.corners.length) return null;
    if (back) {
      x0 = y0 = -1;
      x1 = y1 = 1;
    }
    if (x1 < -1 || x0 > 1 || y1 < -1 || y0 > 1) return null;
    const c = (v, n) => Math.min(n, Math.max(0, v));
    const R = [
      c(Math.floor((x0 * 0.5 + 0.5) * r.w) - 4, r.w),
      c(Math.floor((0.5 - y1 * 0.5) * r.h) - 4, r.h),
      c(Math.ceil((x1 * 0.5 + 0.5) * r.w) + 4, r.w),
      c(Math.ceil((0.5 - y0 * 0.5) * r.h) + 4, r.h),
    ];
    return R[2] - R[0] > 1 && R[3] - R[1] > 1 ? R : null;
  }
  play(enc) {
    const t = this.r.frameData[139];
    if (this.last !== t) {
      this.pour.update(enc, Math.max(0, t));
      this.last = t;
    }
    return t;
  }
  plunge(enc, imp) {
    const r = this.r,
      M = r.viewProj,
      at = this.P.spills[0].to;
    const w = M[3] * at[0] + M[7] * at[1] + M[11] * at[2] + M[15];
    const cx = M[0] * at[0] + M[4] * at[1] + M[8] * at[2] + M[12],
      cy = M[1] * at[0] + M[5] * at[1] + M[9] * at[2] + M[13];
    const seen = this.savings.cull.on
      ? pourInView(this.bounds, r)
      : w > -1.5 && Math.abs(cx) < w + 2.5 && Math.abs(cy) < w + 3.5;
    if (!seen && this.filled) return;
    this.play(enc);
    const k = this.tune,
      g = this.knob(5),
      W = this.W,
      S = W.stats.center,
      Q = this.pour.ripples,
      cw = k.size,
      cd = 0.26;
    this.cu.set([S[0], S[1], Q.origin[0], Q.origin[1], 1 / Q.size, k.wave, k.waveR, k.pcloud * g, cw, cd, 0, 0]);
    this.d.queue.writeBuffer(this.cb, 0, this.cu);
    const cp = enc.beginComputePass({ label: 'pourPlunge' });
    cp.setPipeline(this.cP.p);
    cp.setBindGroup(0, this.gP);
    cp.dispatchWorkgroups(17, 10, 12);
    cp.end();
    this.filled = true;
    const v = this.mv;
    v.set([at[0], at[2], 0, 0, 0, 0, 0, 0, F.ex[0], F.ex[1], 1, k.pgain, cw, cd, k.pfroth * g, 1]);
    for (const p of imp.pools)
      if (p.material.impact) {
        const Q = p.material.params;
        v[2] = Q[2];
        v[3] = Q[3];
        v.set(Q.slice(4, 8), 4);
        this.d.queue.writeBuffer(p.mbuf, 0, v);
      }
  }
  targets() {
    const r = this.r,
      sc = r.sceneCopy,
      TU = GPUTextureUsage,
      w = r.w,
      h = r.h;
    this.inT?.destroy();
    this.outT?.destroy();
    this.pour.resize(w, h);
    this.inT = this.d.createTexture({
      size: [w, h],
      format: 'rgba16float',
      mipLevelCount: 4,
      usage: TU.RENDER_ATTACHMENT | TU.STORAGE_BINDING | TU.TEXTURE_BINDING,
    });
    const idle = r.post.comb,
      lent = idle && idle.width === w && idle.height === h && idle.format === 'rgba16float';
    this.outT = lent
      ? null
      : this.d.createTexture({ size: [w, h], format: 'rgba16float', usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING });
    const lv = (l) => this.inT.createView({ baseMipLevel: l, mipLevelCount: 1 });
    this.inV = this.inT.createView();
    this.in0 = lv(0);
    this.outV = (this.outT || idle).createView();
    this.inMips = [1, 2, 3].map((l) => [this.cM2.bind([lv(l - 1), lv(l)]), (w >> l) / 8, (h >> l) / 8]);
    this.gI = this.pI.bind([this.ub, this.lb, sc.colorView]);
    this.gC = this.pC.bind([this.ub, this.lb, this.outV, this.in0, sc.colorView, this.rb]);
    this.gD = this.pC.bind([this.ub, this.lb, this.outV, sc.colorView, sc.colorView, this.rb]);
    this.csrc = sc.colorView;
  }
  draw(enc, R) {
    const r = this.r,
      d = this.d,
      h = this.host,
      k = this.tune,
      sc = r.sceneCopy,
      D = r.frameData;
    if (!h.probe) return;
    this.play(enc);
    const pc = r.post,
      meter = (pc.meterOn ? pc.meterH?.[pc.k] : pc.meterOne)?.v || pc.meterOne?.v || this.one();
    if (this.src !== h.probe.cv) {
      this.src = h.probe.cv;
      this.gLs = new Map();
      this.gE = this.cE.bind([this.ub, this.lb, h.probe.cv, this.lv[0]]);
      this.baked = 0;
    }
    let gL = this.gLs.get(meter);
    if (!gL) {
      if (this.gLs.size > 6) this.gLs.clear();
      this.gLs.set(meter, (gL = this.cL.bind([this.ub, h.probe.cv, this.lb, meter])));
    }
    if (this.csrc !== sc.colorView) this.targets();
    const w = R[2] - R[0],
      hh = R[3] - R[1];
    const live = k.live * this.knob(0);
    const direct = !k.tone && live === 1;
    this.u.set([
      k.tone,
      live,
      k.cover,
      this.made.g,
      k.gain * (k.tone ? this.knob(0) : 1),
      k.top,
      pc.u?.[10] || 1,
      Math.min(1, this.k),
      0.17 * (pc.set?.contrast ?? 1.34),
      k.tint,
      k.mask,
      k.sunShare * this.knob(6),
      ...this.top,
      k.warm,
      ...this.foot,
      k.hold,
      k.envK,
      k.sat,
      k.fmask,
      k.smask,
      r.w,
      r.h,
      0,
      0,
    ]);
    d.queue.writeBuffer(this.ub, 0, this.u);
    d.queue.writeBuffer(
      this.rb,
      0,
      new Float32Array([
        R[0] > 0 ? R[0] : -10,
        R[1] > 0 ? R[1] : -10,
        R[2] < r.w ? R[2] : r.w + 10,
        R[3] < r.h ? R[3] : r.h + 10,
      ]),
    );
    const key = [k.tone, k.tone ? k.gain + ',' + k.top : live, k.envK].join();
    if (key !== this.bkey) {
      this.bkey = key;
      this.baked = 0;
    }
    const cp = enc.beginComputePass({ label: 'pourLight' });
    cp.setBindGroup(0, r.frameBG);
    cp.setPipeline(this.cL.p);
    cp.setBindGroup(1, gL);
    cp.dispatchWorkgroups(1);
    const bake = k.cube && this.baked < 2;
    if (bake) {
      cp.setPipeline(this.cE.p);
      cp.setBindGroup(1, this.gE);
      cp.dispatchWorkgroups(64, 64, 6);
    }
    cp.end();
    if (bake) {
      this.baked++;
      const mp = enc.beginComputePass();
      for (const [b, n] of this.mips) this.g.dispatch(mp, this.cM, b, n, n, 6);
      mp.end();
    }
    if (!direct) {
      const p = enc.beginRenderPass({
        label: 'pourIn',
        colorAttachments: [{ view: this.in0, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
      });
      p.setPipeline(this.pI.p);
      p.setBindGroup(0, this.gI);
      p.draw(3);
      p.end();
      const mp = enc.beginComputePass();
      for (const [b, x, y] of this.inMips) this.g.dispatch(mp, this.cM2, b, x, y);
      mp.end();
    }
    const pk = [k.radius, k.fade, k.tol, k.prip, k.dx, k.dy, k.dz].join();
    if (pk !== this.pkey) {
      this.pkey = pk;
      this.pour.setTransform(this.xform());
      this.pour.setPool(this.poolOpt());
      this.adopt(this.pour);
    }
    this.pour.set(this.controls());
    this.fu = this.fu || new Float32Array(16);
    this.fu.set([
      k.jetR * Math.min(1.5, 0.5 + 0.5 * this.knob(1)),
      k.jetW * this.knob(2),
      k.jetL,
      k.jetC * this.knob(5),
      k.lift,
      k.lipTol,
      k.lanes,
      k.swell,
      k.lipW,
    ]);
    this.W.clipRect = R;
    this.pour.render(enc, {
      camera: { view: D.subarray(0, 16), proj: D.subarray(16, 32) },
      scene: direct ? sc.colorView : this.inV,
      depth: r.dview,
      target: this.outV,
      extra: this.fu,
    });
    const p = enc.beginRenderPass({
      label: 'pourComp',
      colorAttachments: [
        { view: r.post.lit.v, loadOp: 'load', storeOp: 'store' },
        { view: h.mask.v, loadOp: 'load', storeOp: 'store' },
      ],
    });
    p.setScissorRect(R[0], R[1], w, hh);
    p.setPipeline(this.pC.p);
    p.setBindGroup(0, direct ? this.gD : this.gC);
    p.draw(3);
    p.end();
    h.sc = [R[0] / r.w, R[1] / r.h, R[2] / r.w, R[3] / r.h];
    this.stat = { R, q: this.quality, mb: Math.round(this.pour.gpuBytes / 1e6) };
  }
  one() {
    if (!this.oneV) {
      this.oneT = this.g.tex([1, 1], 'rgba16float', GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST);
      this.d.queue.writeTexture(
        { texture: this.oneT },
        new Uint16Array([0x3c00, 0x3c00, 0x3c00, 0x3c00]),
        { bytesPerRow: 8 },
        [1, 1],
      );
      this.oneV = this.oneT.createView();
    }
    return this.oneV;
  }
  dispose() {
    this.oneT?.destroy();
    for (const b of [this.ksb, this.ub, this.rb, this.cb, this.pt, this.lb, this.envT, this.inT, this.outT])
      b?.destroy();
    this.pour?.dispose();
    this.ok = false;
  }
}
