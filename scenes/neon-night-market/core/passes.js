import { enter, leave } from '../parts/wokfire/calm.js';

import { buf, shader, readBuf, basis, viewProj } from './gpu.js';
import { exposureAt, GRID, packLights } from './look.js';

export const HOST_STAGES = [
  'frame',
  'shadow',
  'gbuffer',
  'opaque',
  'afterMain',
  'translucent',
  'volume',
  'velocity',
  'post',
  'final',
];
const ALIAS = {
  before: 'frame',
  compute: 'frame',
  prepare: 'frame',
  scene: 'opaque',
  after: 'afterMain',
  over: 'afterMain',
  transparent: 'translucent',
  trans: 'translucent',
  comp: 'volume',
  vol: 'volume',
  motion: 'velocity',
  vel: 'velocity',
  hdr: 'post',
};
const HDR = 'rgba16float';
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

const FS = /* wgsl */ `
struct Q { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vq(@builtin(vertex_index) i: u32) -> Q { var o: Q; let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); o.pos = vec4f(p * 2.0 - 1.0, 0, 1); o.uv = vec2f(p.x, 1.0 - p.y); return o; }
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<uniform> P: array<vec4f, 2>;
@fragment fn fcopy(q: Q) -> @location(0) vec4f { return textureLoad(src, vec2i(q.pos.xy), 0); }
@fragment fn facc(q: Q) -> @location(0) vec4f { let c = textureLoad(src, vec2i(q.pos.xy), 0); var v = clamp(c.rgb, vec3f(0), vec3f(P[0].y)); if (any(c.rgb != c.rgb)) { v = vec3f(0); } return vec4f(v * P[0].x, c.a * P[0].x); }
@fragment fn fscale(q: Q) -> @location(0) vec4f { let c = textureLoad(src, vec2i(q.pos.xy), 0); return vec4f(c.rgb * P[0].x, select(c.a * P[0].x, 0.0, P[0].y > 0.5)); }
`;

const BPP = {
  r8unorm: 1,
  rg8unorm: 2,
  rgba8unorm: 4,
  'rgba8unorm-srgb': 4,
  bgra8unorm: 4,
  r16float: 2,
  rg16float: 4,
  rgba16float: 8,
  r32float: 4,
  rg32float: 8,
  rgba32float: 16,
  depth32float: 4,
  r32uint: 4,
  rg32uint: 8,
  rgba32uint: 16,
  rg11b10ufloat: 4,
};
let HALF = null;
const half = () => {
  if (HALF) return HALF;
  HALF = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) {
    const s = i & 0x8000 ? -1 : 1,
      e = (i >> 10) & 31,
      m = i & 1023;
    HALF[i] = e === 0 ? s * m * 2 ** -24 : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * 2 ** (e - 15);
  }
  return HALF;
};

export async function readTex(d, tex, layer = 0) {
  const f = tex.format,
    bpp = BPP[f] || 4,
    w = tex.width,
    h = tex.height,
    bpr = Math.ceil((w * bpp) / 256) * 256;
  const b = d.createBuffer({ size: bpr * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
  const e = d.createCommandEncoder();
  e.copyTextureToBuffer(
    { texture: tex, origin: [0, 0, layer], ...(f.startsWith('depth') ? { aspect: 'depth-only' } : {}) },
    { buffer: b, bytesPerRow: bpr },
    [w, h],
  );
  d.queue.submit([e.finish()]);
  const raw = new Uint8Array(await readBuf(d, b));
  b.destroy();
  const o = new Uint8Array(w * h * bpp);
  for (let y = 0; y < h; y++) o.set(raw.subarray(y * bpr, y * bpr + w * bpp), y * w * bpp);
  if (f === 'bgra8unorm')
    for (let i = 0; i < o.length; i += 4) {
      const c = o[i];
      o[i] = o[i + 2];
      o[i + 2] = c;
    }
  if (f.includes('16float')) {
    const u = new Uint16Array(o.buffer),
      T = half(),
      r = new Float32Array(u.length);
    for (let i = 0; i < u.length; i++) r[i] = T[u[i]];
    return r;
  }
  if (f.includes('32float')) return new Float32Array(o.buffer);
  if (f.includes('uint') || f === 'rg11b10ufloat') return new Uint32Array(o.buffer);
  return o;
}

const halton = (i, b) => {
  let f = 1,
    r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
};
export function accumSpec(a) {
  if (!a) return null;
  if (typeof a === 'number') a = { samples: a };
  if (a === true) a = { samples: 16 };
  const n = Math.max(1, Math.min(4096, Math.round(a.samples ?? a.n ?? 16)));
  if (n < 2 && !a.force) return null;
  return { ...a, samples: n, shutter: a.shutter ?? 0, aperture: a.aperture ?? 0, jitter: a.jitter ?? 1 };
}

export function accumSample(A, i, t, cam, w, h) {
  const n = A.samples,
    k = i + 1;
  let c = { ...cam },
    tt = t;
  if (A.shutter > 0) {
    const u = (i * 0.6180339887 + 0.5 / n) % 1;
    tt = Math.max(0, t + (u - (A.center ? 0.5 : 1)) * A.shutter);
  }
  let sx = cam.shift ? cam.shift[0] : 0,
    sy = cam.shift ? cam.shift[1] : 0;
  if (A.jitter) {
    sx += ((halton(k, 2) - 0.5) * 2 * A.jitter) / w;
    sy += ((halton(k, 3) - 0.5) * 2 * A.jitter) / h;
  }
  if (A.aperture > 0) {
    const B = basis(cam),
      r = Math.sqrt(halton(k, 5)) * A.aperture,
      an = halton(k, 7) * 2 * Math.PI,
      x = r * Math.cos(an),
      y = r * Math.sin(an);
    const fd = cam.focusDistance || Math.hypot(...cam.target.map((v, j) => v - cam.position[j])),
      th = Math.tan(cam.fovY / 2);
    const o = [0, 1, 2].map((j) => B.r[j] * x + B.u[j] * y);
    c.position = cam.position.map((v, j) => v + o[j]);
    c.target = cam.target.map((v, j) => v + o[j]);
    sx += x / (fd * th * (w / h));
    sy += y / (fd * th);
  }
  c.shift = [sx, sy];
  c.sample = i;
  c.samples = n;
  if (A.sample) {
    const r = A.sample(i, n, tt, c, t, cam);
    if (r) {
      tt = r.t ?? tt;
      c = r.cam ?? c;
    }
  }
  return { t: tt, cam: c };
}

export async function makePasses(X, H) {
  const { d, S, opts, look, L } = H;
  const mod = await shader(d, FS, 'passes');
  const lay = d.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 2, texture: { sampleType: 'unfilterable-float' } },
      { binding: 1, visibility: 2, buffer: { type: 'uniform' } },
    ],
  });
  const pl = d.createPipelineLayout({ bindGroupLayouts: [lay] });
  const add1 = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
  const pipes = new Map();
  const pipe = (fs, format = HDR, blend) => {
    const k = fs + format + !!blend;
    let p = pipes.get(k);
    if (!p)
      pipes.set(
        k,
        (p = d.createRenderPipeline({
          layout: pl,
          vertex: { module: mod, entryPoint: 'vq' },
          fragment: { module: mod, entryPoint: fs, targets: [{ format, ...(blend ? { blend } : {}) }] },
        })),
      );
    return p;
  };
  const dummy = d.createTexture({ size: [1, 1], format: HDR, usage: 4 }).createView();
  const ubs = [];
  let ui = 0;
  const blit = (e, fs, src, dst, P = [1, 0, 0, 0], o = {}) => {
    const u = ubs[ui] || (ubs[ui] = buf(d, new Float32Array(8), GPUBufferUsage.UNIFORM));
    ui = (ui + 1) % 64;
    d.queue.writeBuffer(u, 0, new Float32Array([P[0] ?? 0, P[1] ?? 0, P[2] ?? 0, P[3] ?? 0]));
    const g = d.createBindGroup({
      layout: lay,
      entries: [
        { binding: 0, resource: src || dummy },
        { binding: 1, resource: { buffer: u } },
      ],
    });
    const p = e.beginRenderPass({
      colorAttachments: [{ view: dst, loadOp: o.load ? 'load' : 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
    });
    p.setPipeline(pipe(fs, o.format, o.blend));
    p.setBindGroup(0, g);
    p.draw(3);
    p.end();
  };
  const submit = (f) => {
    const e = d.createCommandEncoder();
    f(e);
    d.queue.submit([e.finish()]);
  };
  const pr =
    H.probes && H.probes.byteLength === GRID.dim[0] * GRID.dim[1] * GRID.dim[2] * 32 ? new Uint8Array(H.probes) : null;
  const probeAt = (p, s) => {
    if (!pr) return [0, 0, 0];
    const c = [0, 1, 2].map((k) =>
      Math.min(GRID.dim[k] - 1, Math.max(0, Math.floor((p[k] - GRID.min[k]) / GRID.cell))),
    );
    const o = ((s * GRID.dim[2] + c[2]) * GRID.dim[1] + c[1]) * GRID.dim[0] * 4 + c[0] * 4;
    return [0, 1, 2].map((k) => (pr[o + k] / 255) ** 2 * 8);
  };
  const ambientAt = (p, n) => {
    const g = look.liveBounce ?? look.bounce ?? 1;
    if (!n) {
      const o = [0, 0, 0];
      for (let s = 0; s < 6; s++) probeAt(p, s).forEach((v, k) => (o[k] += (v * g) / 6));
      return o;
    }
    const o = [0, 0, 0];
    for (let a = 0; a < 3; a++) probeAt(p, a * 2 + (n[a] > 0 ? 0 : 1)).forEach((v, k) => (o[k] += v * n[a] * n[a] * g));
    return o;
  };
  const lp = new Float32Array(96 * 20);
  let lt = NaN,
    lights = [];
  const sceneLights = (t) => {
    if (t === lt) return lights;
    lt = t;
    packLights(L, t, look, lp);
    lights = L.map((l, i) => {
      const o = i * 20;
      return {
        i,
        pos: [lp[o], lp[o + 1], lp[o + 2]],
        r: lp[o + 3],
        I: [lp[o + 4], lp[o + 5], lp[o + 6]],
        type: lp[o + 7],
        dir: [lp[o + 8], lp[o + 9], lp[o + 10]],
        cosOuter: lp[o + 11],
        cosInner: lp[o + 19],
        reach: lp[o + 7] === 1 ? 0 : lp[o + 15],
        role: l.role,
        src: l,
      };
    });
    return lights;
  };
  const wk = S.layout?.stall?.wok || [0, 1, 0];
  let keyI = -1;
  {
    let best = 0;
    for (const l of sceneLights(0)) {
      if (l.role === 'fire') continue;
      const d2 = (l.pos[0] - wk[0]) ** 2 + (l.pos[1] - wk[1]) ** 2 + (l.pos[2] - wk[2]) ** 2,
        w = (lum(l.I) / (d2 + l.r * l.r)) * (l.role === 'key' ? 4 : 1);
      if (w > best) {
        best = w;
        keyI = l.i;
      }
    }
  }
  const amb0 = ambientAt([wk[0], wk[1] + 0.3, wk[2]]).map((x) => x * Math.PI);
  const host = {
    ...H.pub,
    device: d,
    ext: X,
    shared: (S.shared ||= {}),
    hdr: HDR,
    depthFormat: 'depth32float',
    near: 0.05,
    buf: (data, usage) => buf(d, data, usage),
    shader: (code, label) => shader(d, code, label),
    readBuf: (b, n) => readBuf(d, b, n),
    read: (t, l) => readTex(d, texOf(t), l),
    viewProj,
    basis,
    sceneLights,
    ambientAt,
    exposure: (t) => exposureAt(look, t),
    fireLights: (t) => (X.fire ? X.fire(t) : []),
    copy: (e, src, dst, format) => blit(e, 'fcopy', src, dst, [1], { format }),
    get RT() {
      return RT;
    },
    get w() {
      return W;
    },
    get h() {
      return H_;
    },
    get R() {
      return R;
    },
    get api() {
      return api;
    },
  };
  const P = [];
  const hostFor = (ext) =>
    Object.defineProperties({ name: ext.name, track: ext.name, ctx: ext.ctx }, Object.getOwnPropertyDescriptors(host));
  for (const { src, ext } of X.passes) {
    let p = typeof src === 'function' ? await src(hostFor(ext)) : src;
    if (!p) continue;
    for (let q of [].concat(p)) {
      if (typeof q === 'function') q = { afterMain: q };
      if (q.init) {
        const r = await q.init(hostFor(ext));
        if (r === false) continue;
        if (r && typeof r === 'object') q = Object.assign(q, r);
      }
      const rec = { q, name: q.name || ext.name, order: q.order ?? 0, st: {} };
      for (const s of HOST_STAGES) if (typeof q[s] === 'function') rec.st[s] = q[s];
      for (const [k, s] of Object.entries(ALIAS)) if (typeof q[k] === 'function' && !rec.st[s]) rec.st[s] = q[k];
      if (typeof q.draw === 'function' && !Object.keys(rec.st).length) {
        const s = ALIAS[q.stage] || q.stage || 'volume';
        rec.st[s] = (e, t, cam, F) => q.draw(e, F);
      }
      P.push(rec);
    }
  }
  P.sort((a, b) => a.order - b.order);
  const by = {};
  for (const s of HOST_STAGES) by[s] = P.filter((r) => r.st[s]);
  const on = (r) => r.q.on !== false && r.q.enabled !== false && !(R && R.off === r.name);
  let W = 0,
    H_ = 0,
    RT = null,
    R = null,
    api = null,
    F = null,
    owned = [],
    acc = null,
    last = null,
    snaps = {};
  const texOf = (t) => {
    if (typeof t === 'string') t = RT[t] || RT.tex[t];
    if (t && t.format) return t;
    const m = RT && RT._of && RT._of.get(t);
    if (m) return m;
    if (acc) for (const k of ['a', 'o']) if (acc[k + 'v'] === t) return acc[k];
    throw new Error('read: pass a GPUTexture or a target name');
  };
  const C = {
    host,
    passes: P,
    copy: host.copy,
    has: (s) => by[s].length > 0,
    any: P.length > 0,
    blit,
    early: ['frame', 'shadow', 'gbuffer', 'opaque'].some((s) => by[s].length),
    resize(w, h, rt) {
      W = w;
      H_ = h;
      RT = rt;
      owned.forEach((t) => t.destroy());
      owned = [];
      acc = null;
      snaps = {};
      for (const r of P) if (r.q.resize) r.q.resize(w, h, rt, host);
    },
    begin(t, cam, VP) {
      const B = basis(cam),
        smp = cam.sample ?? X.sample ?? 0,
        n = cam.samples ?? X.samples ?? 1;
      X.sample = smp;
      X.samples = n;
      const sh = cam.shift || [0, 0];
      let fire, sl;
      F = {
        t,
        cam,
        w: W,
        h: H_,
        vp: VP,
        eye: cam.position,
        f: B.f,
        r: B.r,
        u: B.u,
        tanHalf: Math.tan(cam.fovY / 2),
        aspect: W / H_,
        near: 0.05,
        shift: sh,
        focus: cam.focusDistance || 5,
        color: RT.col,
        depth: RT.dep,
        RT,
        sample: smp,
        samples: n,
        ambient: amb0,
        key: null,
        gain: 1,
        exposure: exposureAt(look, t),
        solo: false,
        studio: false,
        stage: '',
        off: (R && R.off) || '',
        begin(e, o = {}) {
          const dep =
            o.depth === 'read'
              ? { view: RT.dep, depthReadOnly: true }
              : o.depth
                ? { view: RT.dep, depthLoadOp: 'load', depthStoreOp: 'store' }
                : null;
          return e.beginRenderPass({
            colorAttachments: (o.targets || [F.color]).map((view) => ({ view, loadOp: 'load', storeOp: 'store' })),
            ...(dep ? { depthStencilAttachment: dep } : {}),
          });
        },
        snapshot(e, name) {
          const src = name ? RT.tex[name] : F.colorTex,
            k = 'snap' + (name || F.stage);
          let c = snaps[k];
          if (!c) {
            const t = d.createTexture({ size: [src.width, src.height], format: src.format, usage: 7 });
            owned.push(t);
            c = snaps[k] = { tex: t, view: t.createView() };
            RT._of.set(c.view, t);
          }
          e.copyTextureToTexture({ texture: src }, { texture: c.tex }, [src.width, src.height]);
          return c.view;
        },
        get fire() {
          return fire || (fire = X.fire ? X.fire(t) : []);
        },
        get sceneLights() {
          return sl || (sl = sceneLights(t));
        },
      };
      if (keyI >= 0) {
        const k = sceneLights(t)[keyI];
        F.key = { pos: k.pos, I: k.I, r: k.r };
      }
      return F;
    },
    run(s, e, extra) {
      const A = by[s];
      if (!A.length || !F) return;
      F.stage = s;
      F.color = s === 'volume' ? RT.comp : s === 'post' ? RT.dof : s === 'velocity' ? RT.vel : RT.col;
      F.depth = RT.dep;
      F.colorTex = RT.tex[s === 'volume' ? 'comp' : s === 'post' ? 'dof' : s === 'velocity' ? 'vel' : 'col'];
      F.depthTex = RT.tex.dep;
      if (extra) Object.assign(F, extra);
      for (const r of A) {
        if (!on(r)) continue;
        r.st[s].call(r.q, e, F.t, F.cam, F);
      }
    },
    get F() {
      return F;
    },
    dispose() {
      for (const r of P) if (r.q.dispose) r.q.dispose();
    },
  };
  C.attach = (r, core) => {
    core = enter(r, core);
    R = r;
    const target = (format = HDR) => {
      const t = d.createTexture({ size: [W, H_], format, usage: 20 | 3 });
      owned.push(t);
      return t;
    };
    const accum = () => {
      if (!acc) {
        const f = d.features.has('float32-blendable') ? 'rgba32float' : HDR;
        acc = { f, a: target(f), o: target() };
        acc.av = acc.a.createView();
        acc.ov = acc.o.createView();
      }
      return acc;
    };
    api = {
      d,
      host,
      R: r,
      get RT() {
        return RT;
      },
      get width() {
        return W;
      },
      get height() {
        return H_;
      },
      draw(t, cam, o = {}) {
        if (o.full) {
          last = core.draw(t, cam);
          return last;
        }
        last = core.draw(t, cam, { hdr: true, blur: !!o.blur });
        return o.blur && RT.mb ? RT.mb : RT.comp;
      },
      finish(view, o = {}) {
        last = core.finish(view || RT.comp, o);
        return last;
      },
      read: (t, l) => readTex(d, texOf(t ?? last ?? RT.tex.comp), l),
      clear() {
        const A = accum();
        A.n = 0;
        submit((e) =>
          e
            .beginRenderPass({
              colorAttachments: [{ view: A.av, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
            })
            .end(),
        );
      },
      add(view, w = 1, clampTo = 60000) {
        const A = accum();
        A.n = (A.n || 0) + w;
        submit((e) => blit(e, 'facc', view, A.av, [w, clampTo], { load: true, format: A.f, blend: add1 }));
      },
      resolve(o = {}) {
        const A = accum();
        submit((e) => blit(e, 'fscale', A.av, A.ov, [1 / (A.n || 1), o.keepCoc ? 0 : 1]));
        return A.ov;
      },
      target,
      accumulate: (t, cam, spec) => accumulate(t, cam, accumSpec(spec)),
      sync: () => d.queue.onSubmittedWorkDone(),
    };
    Object.defineProperty(api, 'w', { get: () => W });
    Object.defineProperty(api, 'h', { get: () => H_ });
    const accumulate = async (t, cam, A) => {
      if (!A) return core.capture(t, cam);
      const spec = typeof A.at === 'function' ? accumSpec({ ...A, ...(A.at(t, cam) || {}) }) || A : A;
      api.clear();
      const keepDof = !(spec.aperture > 0) && spec.dof !== false;
      for (let i = 0; i < spec.samples; i++) {
        const s = accumSample(spec, i, t, cam, W, H_);
        const v = api.draw(s.t, s.cam, { blur: spec.blur ?? !(spec.shutter > 0) });
        api.add(v, 1, spec.clamp ?? 60000);
        if (i % 8 === 7) await d.queue.onSubmittedWorkDone();
      }
      X.sample = 0;
      X.samples = 1;
      const out = api.finish(api.resolve({ keepCoc: keepDof }), { t, cam, dof: keepDof });
      return readTex(d, out);
    };
    const captures = P.filter((q) => typeof q.q.capture === 'function');
    let chain = async (t, cam) => {
      const A = accumSpec(typeof X.accum === 'function' ? X.accum(t, cam) : (S.opts && S.opts.accum) || X.accum);
      return A ? accumulate(t, cam, A) : core.capture(t, cam);
    };
    for (const q of captures) {
      const inner = chain;
      chain = async (t, cam) => {
        if (!on(q)) return inner(t, cam);
        last = null;
        const a2 = Object.defineProperties({ next: inner, base: inner }, Object.getOwnPropertyDescriptors(api));
        const res = await q.q.capture(t, cam, a2);
        if (res === undefined || res === null) return last ? readTex(d, last) : inner(t, cam);
        if (res.format) return readTex(d, res);
        return res;
      };
    }
    r.capture = (t, cam) => chain(t, cam);
    leave(r);
    r.api = api;
    r.host = host;
    r.passes = P.map((q) => q.q);
    r.info.passes = P.map((q) => q.name);
    r.info.ext = X.names;
    const dis = r.dispose;
    r.dispose = () => {
      C.dispose();
      dis();
    };
  };
  Object.defineProperty(S, 'passCtx', { value: C, configurable: true, enumerable: false });
  return C;
}
