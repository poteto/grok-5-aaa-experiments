import { GEN_PASS, MIX_PASS, FINE_PASS, FINE_PACK, MIP_PASS, GAIN } from './bake.wgsl.js';
import { FINE_RES, FINE_TILE } from './fine.wgsl.js';
import { withSkin } from './shade.wgsl.js';

const LOOK = {
  reach: 0.0036,
  relief: 1.6,
  sheen: 0.6,
  fine: 1.0,
  holdBelly: 0.99,
  holdBack: 0.96,
  backSheen: 0.6,
  even: 0.8,
};

const COST = [
  [-1, -0.01],
  [0, 0],
  [1, 0.01],
];

const mapQ = (q, lo, mid, hi) => (q < 0 ? mid + (mid - lo) * q : mid + (hi - mid) * q);
const kept = new WeakMap(),
  orphans = [];
let live = null;

const api =
  globalThis.skinDetail ||
  (globalThis.skinDetail = {
    on: true,
    q: 1,
    ready: false,
    error: null,
    stats: {},
    apply(q) {
      q = +q;
      if (!(q === q)) return;
      api.q = q < -1 ? -1 : q > 1 ? 1 : q;
      if (live) live.dirty = true;
    },
  });
api.consumer = { name: 'skin', kind: 'texture', cost: COST, weight: 2, min: -1, max: 1, apply: (q) => api.apply(q) };
api.cost = COST;

export function keepBake(color, k) {
  if (!k || !k.pipe || !k.bufs || !k.hb || k.W !== 2048 || k.H !== 2048) return false;
  kept.set(color, k);
  orphans.push(k);
  return true;
}
const free = (k) => {
  for (const b of k.bufs) b.destroy();
  k.hb.destroy();
};

function controls(U, q) {
  U[0] = mapQ(q, 0.0008, 0.0022, LOOK.reach);
  U[1] = mapQ(q, 1.0, 0.25, -0.5);
  U[2] = mapQ(q, 0, 0, 1);
  U[3] = mapQ(q, 0.5, 1, 1);
  U[4] = LOOK.relief;
  U[5] = LOOK.sheen;
  U[6] = LOOK.fine;
  U[7] = LOOK.holdBelly;
  U[8] = LOOK.holdBack;
  U[9] = LOOK.backSheen;
  U[10] = LOOK.even;
}

const att = (view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] });
function draw(enc, pipe, bg, views) {
  const p = enc.beginRenderPass({ colorAttachments: views.map(att) });
  p.setPipeline(pipe);
  p.setBindGroup(0, bg);
  p.draw(3);
  p.end();
}
const group = (device, pipe, list) =>
  device.createBindGroup({
    layout: layoutOf(pipe),
    entries: list.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
  });
const layouts = new WeakMap();
const layoutOf = (pipe) => layouts.get(pipe) || pipe.getBindGroupLayout(0);
function genLayout(device, extra) {
  const F = GPUShaderStage.FRAGMENT,
    b = (binding, type) => ({ binding, visibility: F, buffer: { type } });
  const entries = [
    b(0, 'read-only-storage'),
    b(1, 'uniform'),
    b(2, 'read-only-storage'),
    b(3, 'read-only-storage'),
    b(4, 'uniform'),
  ];
  for (let i = 0; i < extra; i++)
    entries.push({ binding: 5 + i, visibility: F, texture: { sampleType: 'unfilterable-float' } });
  return device.createBindGroupLayout({ entries });
}
function compile(device, label, code, formats, bgl) {
  const module = device.createShaderModule({ label, code });
  const layout = bgl ? device.createPipelineLayout({ bindGroupLayouts: [bgl] }) : 'auto';
  return device
    .createRenderPipelineAsync({
      label,
      layout,
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: formats.map((format) => ({ format })) },
    })
    .then((p) => {
      if (bgl) layouts.set(p, bgl);
      return p;
    });
}

function compileLit(engine, device, desc) {
  const own = Object.prototype.hasOwnProperty.call(device, 'createRenderPipeline'),
    prev = device.createRenderPipeline;
  let got = null;
  device.createRenderPipeline = (d) => {
    got = d;
    return {};
  };
  device.pushErrorScope('validation');
  try {
    engine.createPipeline(desc);
  } finally {
    device.popErrorScope().catch(() => {});
    if (own) device.createRenderPipeline = prev;
    else delete device.createRenderPipeline;
  }
  if (!got) return Promise.reject(new Error('no pipeline'));
  return device.createRenderPipelineAsync(got);
}

export function startSkin(engine, device, wgsl) {
  try {
    const F = GPUShaderStage.FRAGMENT;
    const bgl = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | F, buffer: { type: 'uniform' } },
        { binding: 1, visibility: F, texture: {} },
        { binding: 2, visibility: F, texture: {} },
        { binding: 3, visibility: F, sampler: {} },
        { binding: 4, visibility: F, buffer: { type: 'uniform' } },
        { binding: 5, visibility: F, texture: {} },
        { binding: 6, visibility: F, sampler: {} },
      ],
    });
    const C = 'rgba8unorm',
      G = 'rgba16float';
    const t0 = performance.now();
    const pipes = Promise.all([
      compileLit(engine, device, {
        label: 'mantaSkin',
        wgsl: withSkin(wgsl),
        bindGroupLayouts: [bgl],
        cullMode: 'none',
      }),
      compile(device, 'skinGen', GEN_PASS, [G, G], genLayout(device, 0)),
      compile(device, 'skinMix', MIX_PASS, [C, C], genLayout(device, 4)),
      compile(device, 'skinFine', FINE_PASS, [G]),
      compile(device, 'skinFinePack', FINE_PACK, [C]),
      compile(device, 'skinMip', MIP_PASS, [C]),
    ]).then((p) => {
      api.stats.compileMs = performance.now() - t0;
      return p;
    });
    pipes.catch(() => {});
    return { engine, device, bgl, pipes, wgsl, bodies: [] };
  } catch (e) {
    api.error = String(e?.message || e);
    return null;
  }
}

export function joinSkin(S, ubuf, samp, skin) {
  const b = { ubuf, samp, skin, bg: null, pipe: null, active: null };
  if (S) S.bodies.push(b);
  return b;
}

async function build(S) {
  const { device, bgl } = S;
  const skins = [...new Set(S.bodies.map((b) => b.skin))];
  await Promise.all(skins.map((s) => s.ready));
  const [lit, gen, mix, fine, pack, mip] = await S.pipes;
  if (!skins.length || skins.some((s) => !kept.has(s.color))) throw new Error('skin bake not available');
  const t0 = performance.now();
  const owned = [];
  const own = (r) => (owned.push(r), r);
  device.pushErrorScope('validation');
  device.pushErrorScope('out-of-memory');
  let scoped = true,
    undo = null;
  try {
    const U = new Float32Array(12);
    const ubuf = own(
      device.createBuffer({ label: 'skin.u', size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
    );
    controls(U, api.q);
    device.queue.writeBuffer(ubuf, 0, U);
    const lin = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const rep = device.createSampler({
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      maxAnisotropy: 8,
    });
    const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
    const tex = (n, format, mips = 1) =>
      device.createTexture({
        label: 'skin.tex',
        size: [n, n],
        format,
        mipLevelCount: mips,
        usage: usage | GPUTextureUsage.COPY_SRC,
      });
    const level = (t, m) => t.createView({ baseMipLevel: m, mipLevelCount: 1 });
    const chain = (t) => {
      const c = [];
      for (let m = 1; m < t.mipLevelCount; m++) c.push([group(device, mip, [level(t, m - 1), lin]), level(t, m)]);
      return c;
    };
    const fm = Math.floor(Math.log2(FINE_RES)) + 1;
    const fineTex = own(tex(FINE_RES, 'rgba8unorm', fm));
    {
      const tmp = tex(FINE_RES, 'rgba16float');
      const enc = device.createCommandEncoder();
      draw(enc, fine, device.createBindGroup({ layout: fine.getBindGroupLayout(0), entries: [] }), [tmp.createView()]);
      draw(enc, pack, group(device, pack, [tmp.createView()]), [level(fineTex, 0)]);
      for (const [g, v] of chain(fineTex)) draw(enc, mip, g, [v]);
      device.queue.submit([enc.finish()]);
      tmp.destroy();
    }
    const sets = skins.map((s, i) => {
      const k = kept.get(s.color);
      const gu = own(device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
      device.queue.writeBuffer(gu, 0, new Float32Array([3.1 + 7.7 * i, i, GAIN.belly, GAIN.back]));
      return {
        s,
        k,
        gu,
        i,
        c0: level(s.color, 0),
        n0: level(s.detail, 0),
        mips: [...chain(s.color), ...chain(s.detail)],
      };
    });
    const write = (on) => {
      const enc = device.createCommandEncoder();
      const tmp = [];
      let T = null;
      if (on) {
        T = [tex(2048, 'rgba8unorm'), tex(2048, 'rgba8unorm'), tex(2048, 'rgba16float'), tex(2048, 'rgba16float')];
        tmp.push(...T);
        T = T.map((t) => t.createView());
      }
      for (const e of sets) {
        const { k } = e;
        if (on) {
          const ins = [k.bufs[0], k.bufs[1], k.hb, k.bufs[2], e.gu];
          draw(enc, k.pipe, k.bg, [T[0], T[1]]);
          draw(enc, gen, group(device, gen, ins), [T[2], T[3]]);
          draw(enc, mix, group(device, mix, [...ins, ...T]), [e.c0, e.n0]);
        } else draw(enc, k.pipe, k.bg, [e.c0, e.n0]);
        for (const [g, v] of e.mips) draw(enc, mip, g, [v]);
      }
      device.queue.submit([enc.finish()]);
      for (const t of tmp) t.destroy();
    };
    const fv = fineTex.createView();
    for (const b of S.bodies)
      b.bg = device.createBindGroup({
        layout: bgl,
        entries: [b.ubuf, b.skin.color.createView(), b.skin.detail.createView(), b.samp, ubuf, fv, rep].map(
          (r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r }),
        ),
      });
    let shown = !!api.on;
    if (shown) {
      write(true);
      undo = () => write(false);
    }
    scoped = false;
    const oom = await device.popErrorScope(),
      bad = await device.popErrorScope();
    if (oom || bad) throw new Error((oom || bad).message);
    await device.queue.onSubmittedWorkDone();
    api.stats.bakeMs = performance.now() - t0;
    api.stats.gpuMB = +(((FINE_RES * FINE_RES * 4 * 4) / 3 + sets.length * 8388608) / 1e6).toFixed(1);
    api.stats.fineTexelMm = (FINE_TILE / FINE_RES) * 1000;
    const st = {
      dirty: false,
      pipe: lit,
      sync() {
        const on = !!api.on;
        if (on !== shown) {
          write(on);
          shown = on;
        }
        if (st.dirty) {
          st.dirty = false;
          controls(U, api.q);
          device.queue.writeBuffer(ubuf, 0, U);
        }
        return shown;
      },
      dispose() {
        for (const r of owned) r.destroy();
        for (const e of sets) {
          free(e.k);
          kept.delete(e.s.color);
        }
      },
    };
    return st;
  } catch (e) {
    if (scoped) {
      device.popErrorScope().catch(() => {});
      device.popErrorScope().catch(() => {});
    }
    try {
      undo?.();
    } catch {}
    for (const r of owned) r.destroy();
    throw e;
  }
}

export async function attachSkin(mod, S) {
  if (!S) {
    for (const k of orphans.splice(0)) free(k);
    return mod;
  }
  let st;
  try {
    st = await build(S);
  } catch (e) {
    api.error = String(e?.message || e);
    api.ready = false;
    for (const b of S.bodies) kept.delete(b.skin.color);
    for (const k of orphans.splice(0)) free(k);
    return mod;
  }
  orphans.length = 0;
  live = st;
  api.ready = true;
  api.error = null;
  let on = !!api.on;
  const pre = mod.preUpdate;
  mod.preUpdate = (s) => {
    pre(s);
    on = st.sync();
  };
  for (const b of S.bodies) {
    b.pipe = st.pipe;
    b.active = () => on;
  }
  const drop = mod.dispose;
  mod.dispose = () => {
    drop?.();
    st.dispose();
    if (live === st) {
      live = null;
      api.ready = false;
    }
  };
  return mod;
}
