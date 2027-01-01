import { pixelList, pixelRun } from '../../lib/pixpass.js';
import * as W from './wgsl.js';
export const DEFAULTS = {
  strength: 1,
  gain: 3.0,
  limit: 0.28,
  knee: 0.82,
  ref: 0.9,
  fine: 0.9,
  shape: 0.68,
  upper: 0.6,
  range: 1.3,
  reach: 1.6,
  lift: 0.7,
  budget: 0.003,
  cover: 0.12,
  neutral: 0.55,
  hot: 4.5,
  sky: 0,
  quiet: 0.015,
  loss0: 0.1,
  loss1: 0.6,
  spend: 0.055,
  floor: 0.5,
  lean: 0.3,
  shift: 0.1,
};
const KEYS = [...Object.keys(DEFAULTS), 'lift6', 'debug'];
const KEYS_W = KEYS.map((k, i) => `fn optics_k_${k}() -> f32 { return optics_P[${i >> 2}][${i & 3}]; }`).join('\n');
const NF = Math.ceil(KEYS.length / 4) * 4;
const VS = `@vertex fn optics_vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0, 1); }\n`;
const CALL = /\bof_grade\(\s*([\w.]+)\s*,\s*([\w.]+)\s*,\s*([\w.]+)\s*\)/;
const settings = (base, v) => {
  if (v === undefined || v === null || v === true || v === 'on') return base;
  if (v === false || v === 'off') return { ...base, strength: 0 };
  if (typeof v === 'number') return { ...base, strength: v };
  return typeof v === 'object'
    ? { ...base, ...v, strength: v.strength === false ? 0 : (v.strength ?? base.strength) }
    : base;
};
export async function install(v, per = new Map()) {
  let G = settings(DEFAULTS, v);
  let wholeOf = () => undefined,
    frame = null,
    gen = 0;
  try {
    ({ wholeOf } = await import('../../lib/whole.js'));
  } catch {}
  const cache = new Map();
  const forShot = (id) => {
    let k = cache.get(id);
    if (!k) {
      const w = wholeOf(id);
      const off = [].concat(w?.off ?? []).includes('optics') && ![].concat(w?.keep ?? []).includes('optics');
      k = off
        ? { ...G, strength: 0 }
        : settings(G, per.has(id) ? per.get(id) : w?.fxKit === false ? false : w?.fxKit?.optics);
      cache.set(id, k);
    }
    return k;
  };
  globalThis.__opticsSet = (x) => {
    G = { ...G, ...x };
    cache.clear();
    gen++;
  };
  globalThis.__opticsPost = async (device, shader, src, next) => {
    try {
      const { GRADE } = await import('../../lighting/lighting.js');
      if (!GRADE) return next(device, shader, src);
      const inner = GRADE.params || (() => [0, 0, 0, 0]);
      const out = await build(
        device,
        shader,
        src,
        next,
        () => {
          const f = frame;
          if (!f) return G;
          if (f.debugView) return null;
          return forShot(f.shot?.id);
        },
        () => gen,
      );
      if (out)
        GRADE.params = function (f) {
          frame = f;
          return inner.call(this, f);
        };
      return out || next(device, shader, src);
    } catch (e) {
      console.warn('optics off: ' + (e?.message || e));
      return next(device, shader, src);
    }
  };
}
async function build(device, shader, src, next, current, genOf) {
  const F = src.FINAL,
    fs = F.indexOf('@fragment fn fs(');
  if (fs < 0) return null;
  const body = F.slice(fs),
    m = CALL.exec(body);
  if (!m) return null;
  const lift6 = /lfL/.test(body) ? 1 : 0;
  const FRAG = GPUShaderStage.FRAGMENT,
    TU = GPUTextureUsage;
  let prefix = F.slice(0, fs);
  const bare = prefix.replace(/\/\/[^\n]*/g, '').replace(/@group\(0\) @binding\(\d+\)[^;]*;/g, '');
  const used = (n) => new RegExp(`(?<![\\w.])${n}\\b`).test(bare);
  const extraBinds = [
    ['img', 1],
    ['bl', 2],
    ['s', 3],
    ['glare', 4],
  ].filter(([n]) => used(n));
  prefix = prefix.replace(/@group\(0\) @binding\((\d+)\)[^;]*;/g, (d, i) =>
    i === '0' || extraBinds.some((e) => e[1] === +i) ? d : '',
  );
  const ubuf = device.createBuffer({ size: NF * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const smp = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const tex = (binding, unf) => ({
    binding,
    visibility: FRAG,
    texture: { sampleType: unf ? 'unfilterable-float' : 'float' },
  });
  const uni = (binding) => ({ binding, visibility: FRAG, buffer: { type: 'uniform' } });
  const smpl = (binding) => ({ binding, visibility: FRAG, sampler: {} });
  const layout = (ins) =>
    device.createBindGroupLayout({ entries: [uni(0), uni(1), smpl(2), tex(3), ...ins.map((u, i) => tex(4 + i, u))] });
  const head = W.common(KEYS_W, NF / 4);
  const pipe = async (name, lay, code, nOut = 1, h = head) => {
    const module = device.createShaderModule({ code: h + VS + code, label: 'optics_' + name });
    const p = await device.createRenderPipelineAsync({
      label: 'optics_' + name,
      layout: device.createPipelineLayout({ bindGroupLayouts: [lay] }),
      vertex: { module, entryPoint: 'optics_vs' },
      fragment: { module, entryPoint: 'optics_fs', targets: Array(nOut).fill({ format: 'rgba16float' }) },
    });
    return { p, lay };
  };
  const calLay = device.createBindGroupLayout({
    entries: [
      uni(0),
      ...extraBinds.map(([, i]) =>
        i === 3 ? smpl(3) : i === 4 ? { binding: 4, visibility: FRAG, buffer: { type: 'read-only-storage' } } : tex(i),
      ),
    ],
  });
  const L1 = layout([0]),
    L2 = layout([0, 0]),
    LP = layout([0, 1]);
  const fin =
    F.slice(0, fs) +
    W.final(KEYS_W, NF / 4) +
    '\n' +
    body.replace(CALL, (_, c, uv, e) => `optics_apply(of_grade(${c}, ${uv}, ${e}), ${c}, ${uv})`);
  const [cal, anc, prep, blurH, blurV, meter] = await Promise.all([
    pipe('cal', calLay, W.CAL, 1, prefix),
    pipe('anchor', L1, W.ANCHOR),
    pipe('prep', LP, W.PREP, 2),
    pipe('blurH', L2, W.BLUR('vec2f(1, 0)'), 2),
    pipe('blurV', L2, W.BLUR('vec2f(0, 1)'), 2),
    pipe('meter', L2, W.METER),
  ]);
  const P = await next(device, shader, { ...src, FINAL: fin });
  if (!P.taa.pixel || !P.down.pixel) {
    console.warn('optics off: post passes are not pixel passes');
    return next(device, shader, src);
  }
  let S = null,
    last = null,
    lastGen = -1;
  const data = new Float32Array(NF);
  const upload = (K) => {
    if (K === last && lastGen === genOf()) return;
    last = K;
    lastGen = genOf();
    KEYS.forEach((k, i) => (data[i] = k === 'lift6' ? lift6 : +(K?.[k] ?? 0) || 0));
    device.queue.writeBuffer(ubuf, 0, data);
  };
  const mk = (w, h) => {
    const t = device.createTexture({
      size: [Math.max(1, w), Math.max(1, h)],
      format: 'rgba16float',
      usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING,
    });
    S.own.push(t);
    return t.createView();
  };
  const fresh = () => {
    if (S) S.own.forEach((t) => t.destroy());
    S = { own: [], frames: [] };
  };
  const att = (outs) => ({
    colorAttachments: outs.map((view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })),
  });
  const step = (k, outs, ins, c = S.cal) => ({
    p: k.p,
    d: att(outs),
    g: device.createBindGroup({
      layout: k.lay,
      entries: [
        { binding: 0, resource: { buffer: S.fin } },
        { binding: 1, resource: { buffer: ubuf } },
        { binding: 2, resource: smp },
        { binding: 3, resource: c },
        ...ins.map((resource, i) => ({ binding: 4 + i, resource })),
      ],
    }),
  });
  function alloc(w, h) {
    const k = Math.max(1, h / 270),
      A = Math.round(w / k),
      B = Math.round(h / k),
      two = () => [mk(A, B), mk(A, B)];
    Object.assign(S, {
      lut: mk(128, 2),
      cal: mk(128, 2),
      dummy: mk(1, 1),
      g0: two(),
      g1: two(),
      g2: two(),
      meter: mk(1, 1),
    });
  }
  function chain() {
    const gb = extraBinds.some((e) => e[1] === 4)
      ? device.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE })
      : null;
    if (gb) S.own.push(gb);
    const c0 = {
      p: cal.p,
      d: att([S.lut]),
      g: device.createBindGroup({
        layout: calLay,
        entries: [
          { binding: 0, resource: { buffer: S.fin } },
          ...extraBinds.map(([, i]) => ({ binding: i, resource: i === 3 ? smp : i === 4 ? { buffer: gb } : S.dummy })),
        ],
      }),
    };
    S.pre = [c0, step(anc, [S.cal], [S.lut], S.dummy)];
    S.per = S.frames.map((f) => step(prep, S.g0, [f.hist.createView(), f.depth]));
    S.post = [step(blurH, S.g1, S.g0), step(blurV, S.g2, S.g1), step(meter, [S.meter], S.g2)];
  }
  const run = (enc, s) => {
    const p = enc.beginRenderPass(s.d);
    p.setPipeline(s.p);
    p.setBindGroup(0, s.g);
    p.draw(3);
    p.end();
  };
  const taaK = {
    pixel: true,
    opticsBind: (list) => {
      if (!S || S.frames.length >= 2) fresh();
      S.frames.push({ depth: list[3], hist: list[6] });
      return pixelList(device, P.taa, list);
    },
    opticsRun: (enc, g) => pixelRun(enc, P.taa, [g]),
  };
  const downK = {
    pixel: true,
    opticsBind: (list) => {
      if (!S.lut) alloc(list[0].width, list[0].height);
      return {
        i: S.frames.findIndex((f) => f.hist === list[0]),
        g: pixelList(device, P.down, P.merged ? [...list, list[0]] : list),
      };
    },
    opticsRun: (enc, b) => {
      pixelRun(enc, P.down, [b.g]);
      if (b.i < 0) return;
      const K = current();
      upload(K);
      if (!(K?.strength > 0)) return;
      if (!S.pre) chain();
      for (const s of S.pre) run(enc, s);
      run(enc, S.per[b.i]);
      for (const s of S.post) run(enc, s);
    },
  };
  const mine = new Set();
  for (const p of new Set([P.fin, P.cap])) {
    const l = p.getBindGroupLayout(0);
    mine.add(l);
    p.getBindGroupLayout = () => l;
  }
  const make = device.createBindGroup;
  device.createBindGroup = function (d) {
    if (!mine.has(d.layout)) return make.call(device, d);
    S.fin = d.entries[0].resource.buffer;
    const extra = [{ buffer: ubuf }, S.cal, S.g0[0], S.g0[1], S.g2[0], S.g2[1], S.meter].map((resource, i) => ({
      binding: 8 + i,
      resource,
    }));
    return make.call(device, { ...d, entries: [...d.entries, ...extra] });
  };
  return { ...P, taa: taaK, down: downK, merged: false, up: P.merged ? upWrap(device, P.up) : P.up };
}

const upWrap = (device, k) => ({
  pixel: true,
  opticsBind: (list) => pixelList(device, k, list, 0, 1),
  opticsRun: (enc, g) => pixelRun(enc, k, [g]),
});
