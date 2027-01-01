//
import { strided, fastGenSource, genLayout, rangeHasRelief, PLACE_ARGS, HOLD_EARLY } from './genfast.js';
import { createOrderProgram } from './order.js';

const BU = GPUBufferUsage;

export const settings = (config) => ({
  order: true,
  direct: true,
  groups: 256,
  ...(config?.perfConfig || {}),
  ...(globalThis.__cfg?.perfConfig || {}),
});

function tools(device) {
  const buf = (size, u, data, label) => {
    const b = device.createBuffer({ size: Math.max(16, Math.ceil(size / 16) * 16), usage: u | BU.COPY_DST, label });
    if (data) device.queue.writeBuffer(b, 0, data);
    return b;
  };
  const bg = (layout, list) =>
    device.createBindGroup({
      layout: layout.getBindGroupLayout ? layout.getBindGroupLayout(0) : layout,
      entries: list.map((r, binding) => ({
        binding,
        resource: r instanceof GPUBuffer ? { buffer: r } : r.createView ? r.createView() : r,
      })),
    });
  return { buf, bg };
}
const grid = (p, n) => {
  const w = Math.ceil(n / 64);
  p.dispatchWorkgroups(Math.min(65535, w), Math.max(1, Math.ceil(w / 65535)));
};

//
function program({ device, code, consts, config, frameLayout }, make, plugins = []) {
  const S = settings(config),
    { MAXV, MAXC, LEVELS } = consts;
  let src = fastGenSource(code.GEN, code.ARGS, { MAXV, LEVELS });
  if (!src) return null;
  const env = { device, code, consts, S, frameLayout, src, make, parts: [] };
  env.src = {
    ...src,
    entries: ['expand', 'cullRoots', 'place'],
    argsEntries: ['argsLevel', 'argsDraw', 'argsPlace'],
    extra: [],
    work: { expand: `min(atomicLoad(&cnt[4u + L.level]), ${MAXC}u)`, place: 'atomicLoad(&cnt[3])' },
  };
  for (const p of plugins) p(env);
  env.direct = !!S.direct;
  if (env.direct)
    try {
      let g = env.src.GEN;
      for (const [k, n] of Object.entries(env.src.work)) g = strided(g, k, n);
      env.src.GEN = g;
      env.src.argsEntries = ['argsDraw'];
    } catch {
      env.direct = false;
    }
  const { bgl, layout } = genLayout(device, env.src.extra);
  const abl = device.createBindGroupLayout({
    entries: [['read-only-storage'], ['storage'], ['uniform']].map(([type], binding) => ({
      binding,
      visibility: 4,
      buffer: { type },
    })),
  });
  const alayout = device.createPipelineLayout({ bindGroupLayouts: [abl] });
  const gm = device.createShaderModule({ code: env.src.GEN, label: 'perf.gen' }),
    am = device.createShaderModule({ code: env.src.ARGS, label: 'perf.args' });
  const names = [...env.src.entries, ...env.src.argsEntries];
  const made = [
    ...env.src.entries.map((e) => make({ label: e, layout, compute: { module: gm, entryPoint: e } })),
    ...env.src.argsEntries.map((e) => make({ label: e, layout: alayout, compute: { module: am, entryPoint: e } })),
  ];
  const extras = env.parts.map((p) => (p.compile ? p.compile() : null));
  const order = S.order ? createOrderProgram(device, MAXV, make) : null;
  const build = (P, ex, ord) => (args) => instantiate({ ...env, bgl, abl, P, ex, ord }, args);
  return { names, made, extras, order, build };
}

export async function prepare(a, plugins) {
  const pr = program(a, (d) => a.device.createComputePipelineAsync(d), plugins);
  if (!pr) return null;
  try {
    const [ps, ex, ord] = await Promise.all([Promise.all(pr.made), Promise.all(pr.extras), pr.order]);
    return { create: pr.build(Object.fromEntries(pr.names.map((n, i) => [n, ps[i]])), ex, ord) };
  } catch (e) {
    console.warn('perf generator disabled: ' + e.message);
    return null;
  }
}
export function createNow(a, plugins) {
  const pr = program(a, (d) => a.device.createComputePipeline(d), plugins);
  if (!pr) return null;
  return pr.build(Object.fromEntries(pr.names.map((n, i) => [n, pr.made[i]])), pr.extras, pr.order)(a);
}

function instantiate(env, a) {
  const {
      device,
      P,
      bgl,
      abl,
      src,
      consts: { LEVELS },
    } = env,
    { count, roots, solids } = a;
  if (!count) return null;
  const { buf, bg } = tools(device);
  const G = { ...a.state, vis: buf(src.visBytes, BU.STORAGE | BU.COPY_SRC, null, 'perf.vis') };
  const occ0 = device.createTexture({ size: [1, 1], format: 'r32float', usage: GPUTextureUsage.TEXTURE_BINDING });
  const U = (m) => buf(16, BU.UNIFORM, new Uint32Array(m));
  const X = { ...env, a, G, buf, bg, U, occ0, grid, stats: { frames: 0 } };
  X.bind = (fb, cin, cout, lv, oc, extra = X.extra || []) =>
    bg(bgl, [fb, roots, G.vis, G.lists, G.cnt, cin, cout, lv, oc || occ0, ...extra]);
  X.bindArgs = (lv) => bg(abl, [G.cnt, G.args, lv]);
  const parts = env.parts.map((p, i) => p.start?.(X, env.ex[i])).filter(Boolean);
  const rest = Array.from({ length: LEVELS }, (_, i) => U([i, count, 0, 0])),
    argG = rest.map(X.bindArgs);
  const drawG = argG[0],
    sets = new Map(),
    cache = new WeakMap();
  function set(d) {
    let m = cache.get(d.frameBuf);
    if (!m) cache.set(d.frameBuf, (m = new Map()));
    const [s0, s1] = d.range || [0, count],
      early = (d.levels ?? LEVELS) < LEVELS && !d.occlusion ? HOLD_EARLY : 0,
      key = `${s0}:${s1}:${d.chunk}:${d.chunks}:${d.occlusion ? 1 : 0}:${early}`;
    let e = m.get(key);
    if (e && e.oc === d.occlusion) return e;
    let L = sets.get(key);
    if (!L) {
      L = {
        lv: U(
          d.chunks ? [0, s1, 0, (d.chunks << 16) | d.chunk] : s0 ? [0, s1, 4, s0] : [0, s1, d.occlusion ? 1 : 0, 0],
        ),
        relief: rangeHasRelief(solids, s0, s1),
        mode: Array.from({ length: LEVELS }, (_, i) => U([i, s1, (d.occlusion ? 1 : 0) | early, 0])),
      };
      sets.set(key, L);
    }
    e = {
      oc: d.occlusion,
      L,
      s0,
      s1,
      cull: X.bind(d.frameBuf, G.cells[1], G.cells[0], L.lv, d.occlusion),
      exp: L.mode.map((l, i) => X.bind(d.frameBuf, G.cells[i & 1], G.cells[(i + 1) & 1], l, d.occlusion)),
    };
    m.set(key, e);
    return e;
  }
  //
  const W_ = Math.max(Math.ceil(Math.max(env.consts.MAXV, env.consts.MAXC) / 4096), Math.min(2048, env.S.groups | 0));
  X.run = (p, pipe, group, args, off, w = W_) => {
    p.setPipeline(pipe);
    p.setBindGroup(0, group);
    if (env.direct) p.dispatchWorkgroups(w);
    else p.dispatchWorkgroupsIndirect(args, off);
  };
  X.levels = (p, exp, n, place = true) => {
    if (env.direct) {
      if (!n) return;
      p.setPipeline(P.expand);
      for (let i = 0; i < n; i++) {
        p.setBindGroup(0, exp[i]);
        p.dispatchWorkgroups(W_);
      }
      if (place) X.run(p, P.place, exp[0]);
      return;
    }
    for (let i = 0; i < n; i++) {
      p.setPipeline(P.argsLevel);
      p.setBindGroup(0, argG[i]);
      p.dispatchWorkgroups(1);
      p.setPipeline(P.expand);
      p.setBindGroup(0, exp[i]);
      p.dispatchWorkgroupsIndirect(G.args, i * 16);
    }
    if (n && place) {
      p.setPipeline(P.argsPlace);
      p.setBindGroup(0, drawG);
      p.dispatchWorkgroups(1);
      p.setPipeline(P.place);
      p.setBindGroup(0, exp[0]);
      p.dispatchWorkgroupsIndirect(G.args, PLACE_ARGS);
    }
  };
  X.roots = (p, e, d, n, group = e.cull) => {
    p.setPipeline(P.cullRoots);
    p.setBindGroup(0, group);
    grid(p, n);
  };
  const order = env.ord ? env.ord(G) : null;
  X.begin = (enc, label, main) => {
    enc.clearBuffer(G.cnt);
    if (main && order) order.clear(enc);
    return enc.beginComputePass({ label });
  };
  X.finish = (p, main) => {
    p.setPipeline(P.argsDraw);
    p.setBindGroup(0, drawG);
    p.dispatchWorkgroups(1);
    if (main && order) order.encode(p);
    p.end();
  };
  for (const p of parts) p.hook?.();
  function encode(enc, d) {
    const e = set(d),
      main = d.kind === 'main',
      n = e.L.relief ? Math.min(d.levels ?? LEVELS, LEVELS) : 0;
    if (main) X.stats.frames++;
    if (main) X.onMain?.(d);
    let done = false;
    if (main && n === LEVELS)
      for (const p of parts)
        if (p.serve?.(enc, e, d)) {
          done = true;
          break;
        }
    if (!done) {
      const p = X.begin(enc, 'generate', main);
      X.roots(p, e, d, d.n ?? e.s1 - e.s0);
      X.levels(p, e.exp, n);
      X.finish(p, main);
    }
  }
  return {
    vis: G.vis,
    encode,
    stats: X.stats,
    onMain(f) {
      X.onMain = f;
    },
    reset() {
      for (const p of parts) p.reset?.();
    },
  };
}
