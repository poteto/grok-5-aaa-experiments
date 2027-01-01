import { shader, tex, buffer } from './gpu.js';
import { HEAD } from './frame/base.js';
import { spdChain } from './spd/post/chain.js';
import { ACCUM } from './frame/accum-wgsl.js';
import { stage as gi } from './light/gi.js';
import { stage as vol } from './fx/mist.js';
import { stage as taa } from './perf/taau.js';
import { stage as lens } from './lens/lens.js';
import { stage as film } from './lens/film.js';
import * as EXP from './light/exposure.js';
import { autoDetail } from './frame/detail.js';
import { joinBuilder } from './spd/compile/passes.js';
export const STAGES = [
  ['gi', gi, 'gi'],
  ['vol', vol, 'volume'],
  ['taa', taa, 'taau'],
  ['lens', lens, 'lens'],
  ['film', film, 'film'],
];

const HDR = 'rgba16float',
  RT = () => GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;

export class PostChain {
  constructor(r) {
    this.r = r;
    this.d = r.device;
    this.fogEnabled = true;
    this.texs = [];
    this.ub = this.d.createBuffer({ size: 192, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.u = new Float32Array(48);
    this.k = 0;
    this.jobs = [];
    this.set = {
      ...EXP.settings,
      ...Object.assign({}, ...STAGES.map((x) => x[1].settings || {})),
      ...(r.opts.tune || {}),
    };
    this.settings = this.set;
    this.density =
      'const BOX0 = vec3f(-1.0); const BOX1 = vec3f(1.0); fn density(p: vec3f, t: f32) -> vec2f { return vec2f(0.0); } fn inside0(p: vec3f) -> f32 { return 1.0; }';
    if (r.opts.density) this.density = r.opts.density;
    this.init();
  }
  init() {
    const d = this.d,
      r = this.r;
    let J;
    const P = (this.P = {});
    const mk0 = (name, code, fmts, blend) => {
      const g = /@group\(1\)/.test(code) ? 1 : 0,
        ent = [],
        names = [];
      for (const m of code.matchAll(
        new RegExp(`@group\\(${g}\\) @binding\\((\\d+)\\) (var<uniform>|var) (\\w+): ([^;]+);`, 'g'),
      )) {
        const t = m[4],
          e = { binding: +m[1], visibility: GPUShaderStage.FRAGMENT };
        names.push(m[3]);
        if (m[2] !== 'var') e.buffer = { type: 'uniform' };
        else if (t === 'sampler') e.sampler = {};
        else if (t.includes('depth')) e.texture = { sampleType: 'depth' };
        else e.texture = { viewDimension: t.includes('3d') ? '3d' : '2d' };
        ent.push(e);
      }
      if ((J ||= joinBuilder(this, mk0)).hold(name, code, fmts, blend)) return;
      const bl = d.createBindGroupLayout({ entries: ent });
      const module = shader(d, code + HEAD, name);
      const O = (P[name] = { bl, names, g, cache: new Map() });
      this.jobs.push(
        d
          .createRenderPipelineAsync({
            label: name,
            layout: d.createPipelineLayout({ bindGroupLayouts: g ? [r.frameLayout, bl] : [bl] }),
            vertex: { module, entryPoint: 'vsFull' },
            fragment: { module, entryPoint: 'fs', targets: [].concat(fmts).map((format) => ({ format, blend })) },
          })
          .then((p) => {
            O.pipe = p;
          }),
      );
    };
    const mk = spdChain(this, mk0);
    mk('accum', ACCUM, HDR);
    this.mk = mk;
    const K = (...a) => ({ buffer: buffer(d, new Float32Array(a), GPUBufferUsage.UNIFORM) });
    this.K = K;
    for (const [, st] of STAGES) st.init({ pc: this, r, mk, K, HDR });
    this.jobs.push(autoDetail(r, this));
    J?.flush();
    this.ready = Promise.all(this.jobs);
    this.ready.catch(() => {});
    this.J = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  }
  resize(w, h, ow, oh) {
    for (const t of this.texs) t.destroy();
    this.texs = [];
    for (const o of Object.values(this.P)) o.cache.clear();
    this.views = new Map();
    this.ids = new Map();
    const T = (w, h, f = HDR) => {
      const t = tex(this.d, w, h, f, RT());
      this.texs.push(t);
      t.v = t.createView();
      return t;
    };
    const again = (t, w, h) => (t && t.width === w && t.height === h && t.format === HDR ? t : T(w, h));
    const hw = Math.ceil(w / 2),
      hh = Math.ceil(h / 2);
    for (const [, st] of STAGES) st.resize({ pc: this, r: this.r, T, again, w, h, ow, oh, hw, hh });
    this.r.sceneCopy.setSource(this.lit);
  }
  begin(cam, t) {
    this.cam = cam;
    this.t = t;
    const r = this.r,
      s = this.set,
      T = r.temporal,
      F = r.frameData;
    const exp = EXP.exposureFor(r, cam, t),
      f = F[16 + 5];
    const fl = 10.125 / Math.tan(cam.fovY / 2) / 1000,
      N = cam.fStop || 4;
    const fd =
      cam.focusDistance ||
      Math.hypot(cam.target[0] - cam.position[0], cam.target[1] - cam.position[1], cam.target[2] - cam.position[2]);
    const cocs = (((s.dof * ((fl * fl) / N) * (fd / Math.max(fd - fl, 0.05))) / 0.02025) * r.oh) / 2;
    const V = F;
    this.u.set([
      r.w,
      r.h,
      1 / r.w,
      1 / r.h,
      r.ow,
      r.oh,
      1 / r.ow,
      1 / r.oh,
      T.frames,
      T.reset || T.frames === 0 ? 1 : 0,
      exp,
      t,
      V[16],
      f,
      r.near,
      cam.haze ?? 1,
      s.giR,
      s.gi,
      s.bounce,
      s.giDebug,
      Math.max(fd, 0.1),
      cocs,
      (s.maxCoc * r.oh) / 1080,
      T.dt > 0 ? s.mb * Math.min(1.5, 1 / 60 / T.dt) : 0,
      s.contrast,
      s.sat,
      s.bloom,
      s.vig,
      s.grain,
      s.sharp,
      s.local,
      s.warm,
      ...(this.fogEnabled ? [s.air, s.mist, s.plume, s.beam] : [0, 0, 0, 0]),
      V[0],
      V[4],
      V[8],
      0,
      V[1],
      V[5],
      V[9],
      0,
      -V[2],
      -V[6],
      -V[10],
      0,
    ]);
    if (this.u[8] > 1000) this.u[8] = 100 + (T.frames % 900);
    this.d.queue.writeBuffer(this.ub, 0, this.u);
    this.d.queue.writeBuffer(this.J, 0, new Float32Array([(-r.jit[0] * r.w) / 2, (r.jit[1] * r.h) / 2, 0, 0]));
    this.k = this.u[9] > 0.5 ? 0 : this.k ^ 1;
    for (const [, st] of STAGES) st.begin?.(this, cam, t);
  }
  pass(enc, name, target, res, load) {
    const O = this.P[name],
      R = { P: (this._ub ||= { buffer: this.ub }), sm: this.r.linSamp, ...res };
    const list = O.names.map((n) => {
      const x = R[n];
      if (!x) throw new Error(name + ' missing ' + n);
      return x;
    });
    const key = list
      .map((x) => {
        if (!this.ids.has(x)) this.ids.set(x, this.ids.size);
        return this.ids.get(x);
      })
      .join();
    let bg = O.cache.get(key);
    if (!bg)
      O.cache.set(
        key,
        (bg = this.d.createBindGroup({
          layout: O.bl,
          entries: list.map((x, binding) => ({ binding, resource: x.createView ? x.v || x.createView() : x })),
        })),
      );
    const ts = [].concat(target);
    const p = enc.beginRenderPass({
      colorAttachments: ts.map((t) => ({ view: t.v || t, loadOp: load ? 'load' : 'clear', storeOp: 'store' })),
    });
    p.setPipeline(O.pipe);
    if (O.g) p.setBindGroup(0, this.r.frameBG);
    p.setBindGroup(O.g, bg);
    p.draw(3);
    p.end();
  }
  J_() {
    return (this._J ||= { buffer: this.J });
  }
  stage(name, E) {
    const st = STAGES.find((x) => x[0] === name)[1],
      a = this.k;
    const k = { pc: this, r: this.r, E, a, b: a ^ 1, skip: !!(this.r.skip || {})[name] };
    if (this.spdChain) return this.spdChain.run(name, st, E, k);
    st.run(k);
    for (const x of this.r.features) x['after_' + name]?.(E(), this.r, this);
  }
  lighting(enc) {
    this.stage('gi', () => enc);
  }
  run(_e, E, mark) {
    for (const [name, , m] of STAGES.slice(1)) {
      this.stage(name, E);
      mark(m);
    }
  }
}
