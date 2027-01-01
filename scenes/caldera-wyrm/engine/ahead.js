export function hash(s) {
  let a = 0xdeadbeef,
    b = 0x41c6ce57;
  for (let i = 0, n = s.length; i < n; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36) + '.' + s.length.toString(36);
}
const norm = (v) =>
  JSON.stringify(v, (k, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(
          Object.keys(x)
            .sort()
            .map((q) => [q, x[q]]),
        )
      : x,
  );
const strip = (s) => (s ? { ...s, module: undefined } : undefined);
export function planKey(compute, layout, desc, code) {
  const { label, layout: _, compute: c, vertex, fragment, ...rest } = desc;
  return hash(
    norm([compute ? 0 : 1, layout, { ...rest, compute: strip(c), vertex: strip(vertex), fragment: strip(fragment) }]) +
      '\0' +
      code,
  );
}

const METHODS = ['createComputePipelineAsync', 'createRenderPipelineAsync'];
const SWAP = new WeakMap(),
  MULT = new WeakMap(),
  WRAP = Symbol('planned pipeline');
export const WARMED = new WeakSet();
let patched = false,
  anyMult = false;
function acceptSwaps() {
  if (patched) return;
  patched = true;
  for (const C of [
    globalThis.GPUComputePassEncoder,
    globalThis.GPURenderPassEncoder,
    globalThis.GPURenderBundleEncoder,
  ]) {
    if (!C) continue;
    const P = C.prototype,
      set = P.setBindGroup,
      pipe = P.setPipeline;
    P.setBindGroup = function (i, g, ...r) {
      if (g) {
        const s = SWAP.get(g);
        if (s) g = s.real ||= s.make();
      }
      if (anyMult) this.__mult = g ? MULT.get(g) : undefined;
      return set.call(this, i, g, ...r);
    };
    P.setPipeline = function (p) {
      return pipe.call(this, p && p[WRAP] ? p.get() : p);
    };
    if (P.dispatchWorkgroups) {
      const go = P.dispatchWorkgroups;
      P.dispatchWorkgroups = function (x, y = 1, z = 1) {
        const m = anyMult && this.__mult;
        return m ? go.call(this, x * m[0], y * m[1], z) : go.call(this, x, y, z);
      };
    }
  }
}
function fits(E, L) {
  const c = { u: 0, s: 0, p: 0, o: 0, t: 0 };
  for (const e of E) {
    if (e.buffer) c[(e.buffer.type || 'uniform') === 'uniform' ? 'u' : 's']++;
    else if (e.sampler) c.p++;
    else if (e.storageTexture) c.o++;
    else c.t++;
  }
  return (
    c.u <= L.maxUniformBuffersPerShaderStage &&
    c.s <= L.maxStorageBuffersPerShaderStage &&
    c.p <= L.maxSamplersPerShaderStage &&
    c.o <= L.maxStorageTexturesPerShaderStage &&
    c.t <= L.maxSampledTexturesPerShaderStage
  );
}

let planP = null;
export function loadPlan(url = new URL('./plan.json', import.meta.url)) {
  return (planP ||= fetch(url)
    .then(async (r) => {
      if (!r.ok) return null;
      let b = await r.arrayBuffer();
      const h = new Uint8Array(b, 0, Math.min(2, b.byteLength));
      if (h[0] === 0x1f && h[1] === 0x8b)
        b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      const L = JSON.parse(new TextDecoder().decode(b));
      return L && L.v === 2 && Array.isArray(L.items) && Array.isArray(L.text) ? L : null;
    })
    .catch(() => null));
}

const OPTIONAL =
  /^(world\/flock|film\/birds|fx\/particles-(hot|jet)|physics\/spray|neartrees\/soil|grounddetail\/(draw|cover)|neartrees\/close)$/;

function blank(d, mkMod) {
  const mod = mkMod({
    label: 'blank',
    code: '@vertex fn vs() -> @builtin(position) vec4f { return vec4f(2, 2, 0, 1); } @fragment fn fs() {}',
  });
  const b = {
    ...d,
    vertex: { module: mod, entryPoint: 'vs', ...(d.vertex.buffers ? { buffers: d.vertex.buffers } : {}) },
  };
  if (d.fragment)
    b.fragment = {
      module: mod,
      entryPoint: 'fs',
      targets: [...d.fragment.targets].map((t) => t && { format: t.format, writeMask: 0 }),
    };
  if (d.depthStencil) b.depthStencil = { ...d.depthStencil, depthWriteEnabled: false };
  return b;
}

export function runPlan(device, plan, { early = true } = {}) {
  acceptSwaps();
  const undo = [],
    stats = { started: 0, hit: 0, miss: 0, groups: 0, joined: 0, failed: 0, lazy: 0 },
    t0 = performance.now();
  stats.at = Math.round(t0);
  const hook = (n, f, keep) => {
    const mine = Object.prototype.hasOwnProperty.call(device, n),
      prev = device[n],
      orig = (d) => prev.call(device, d);
    let cur = f(orig);
    const w = (device[n] = (d) => cur(d));
    if (!keep)
      undo.push(() => {
        cur = orig;
        if (device[n] === w) {
          if (mine) device[n] = prev;
          else delete device[n];
        }
      });
    return orig;
  };
  const raw = {};
  for (const n of ['createBuffer', 'createTexture', 'createSampler', 'createCommandEncoder'])
    raw[n] = device[n].bind(device);
  const submit = device.queue.submit.bind(device.queue),
    idle = device.queue.onSubmittedWorkDone.bind(device.queue),
    write = device.queue.writeBuffer.bind(device.queue);
  const sync = [device.createComputePipeline.bind(device), device.createRenderPipeline.bind(device)];
  let on = true;
  const mods = new WeakMap(),
    bgls = new WeakMap(),
    pls = new WeakMap(),
    owner = new WeakMap(),
    bound = new WeakSet();
  const mkMod = hook('createShaderModule', (make) => (d) => {
    const m = make(d);
    if (on) mods.set(m, d.code);
    return m;
  });
  const mkBGL = hook('createBindGroupLayout', (make) => (d) => {
    const l = make(d);
    if (on) bgls.set(l, [...d.entries]);
    return l;
  });
  const mkPL = hook('createPipelineLayout', (make) => (d) => {
    const l = make(d);
    if (on) pls.set(l, [...d.bindGroupLayouts]);
    return l;
  });
  const pool = new Map(),
    get = (k, f) => {
      let v = pool.get(k);
      if (!v) pool.set(k, (v = f()));
      return v;
    };
  const U = GPUTextureUsage,
    NS = 48;
  const sel = () =>
    get('sel', () => {
      const b = raw.createBuffer({ size: 256 * NS, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      const a = new Uint32Array(64 * NS);
      for (let i = 0; i < NS; i++) a[i * 64] = i;
      write(b, 0, a);
      return b;
    });
  const filler = (e, j, need = 0) => {
    if (e.buffer) {
      const t = e.buffer.type || 'uniform',
        size = t === 'uniform' ? 65536 : Math.max(1 << 16, Math.ceil(need / 65536) * 65536);
      return {
        buffer: get(`b${t}${size}${t === 'storage' ? j : ''}`, () =>
          raw.createBuffer({ size, usage: t === 'uniform' ? GPUBufferUsage.UNIFORM : GPUBufferUsage.STORAGE }),
        ),
      };
    }
    if (e.sampler) {
      const c = e.sampler.type === 'comparison';
      return get('s' + c, () => raw.createSampler(c ? { compare: 'less' } : {}));
    }
    const st = e.storageTexture,
      dim = (st || e.texture).viewDimension || '2d';
    const f = st
      ? st.format
      : {
          float: 'rgba8unorm',
          'unfilterable-float': 'rgba8unorm',
          depth: 'depth32float',
          uint: 'r32uint',
          sint: 'r32sint',
        }[e.texture.sampleType || 'float'];
    return get(`${f}${dim}${st ? j : ''}`, () =>
      raw
        .createTexture({
          size: [1, 1, 1],
          format: f,
          dimension: dim === '3d' ? '3d' : '2d',
          usage: st ? U.STORAGE_BINDING : U.TEXTURE_BINDING | (f.startsWith('depth') ? U.RENDER_ATTACHMENT : 0),
        })
        .createView({ dimension: dim }),
    );
  };
  const build = (J, entries, label) => {
    const G = J.G,
      list = [{ binding: 0, resource: { buffer: sel(), offset: 256 * J.i, size: 16 } }],
      at = new Map();
    for (const e of entries) {
      const j = J.map.get(e.binding);
      if (j !== undefined) at.set(j, e.resource);
    }
    for (let j = 1; j < G.e.length; j++) list.push({ binding: j, resource: at.get(j) || filler(G.e[j], j, G.z?.[j]) });
    const g = mkBG({ label, layout: G.bgl, entries: list });
    if (J.x) {
      MULT.set(g, J.x);
      anyMult = true;
    }
    return g;
  };
  const mkBG = hook(
    'createBindGroup',
    (make) => (d) => {
      const J = owner.get(d.layout);
      if (!J) {
        if (on && d.layout) bound.add(d.layout);
        return make(d);
      }
      if (J.state === 'solo') return make(d);
      if (J.state === 'ok') return build(J, d.entries, d.label);
      const entries = [...d.entries].map((e) => ({
        binding: e.binding,
        resource: e.resource?.buffer ? { ...e.resource } : e.resource,
      }));
      const g = make(d);
      SWAP.set(g, { real: null, make: () => (J.state === 'ok' ? build(J, entries, d.label) : g) });
      return g;
    },
    true,
  );
  const scratch = new Map(),
    warmups = [];
  const att = (f, i) => {
    const k = f + i;
    let v = scratch.get(k);
    if (!v) {
      const t = raw.createTexture({ size: [1, 1], format: f, usage: U.RENDER_ATTACHMENT });
      scratch.set(k, (v = { t, v: t.createView() }));
    }
    return v.v;
  };
  function warm(desc, pipe, groups) {
    const ds = desc.depthStencil;
    if (
      !desc.fragment ||
      desc.vertex.buffers?.length ||
      (desc.multisample?.count || 1) > 1 ||
      (ds && ds.format !== 'depth32float')
    )
      return;
    const targets = [...desc.fragment.targets];
    if (targets.some((t) => t && !/^(rgba|rg|r)(8unorm|16float|32float)$/.test(t.format))) return;
    device.pushErrorScope('validation');
    try {
      const pd = {
        colorAttachments: targets.map((t, i) => t && { view: att(t.format, i), loadOp: 'clear', storeOp: 'discard' }),
      };
      if (ds)
        pd.depthStencilAttachment = {
          view: att(ds.format, 'd'),
          depthLoadOp: 'clear',
          depthClearValue: 0,
          depthStoreOp: 'discard',
        };
      const gs = groups();
      const e = raw.createCommandEncoder(),
        rp = e.beginRenderPass(pd);
      rp.setPipeline(pipe);
      gs.forEach((g, i) => rp.setBindGroup(i, g));
      rp.draw(3);
      rp.end();
      submit([e.finish()]);
      warmups.push(
        idle()
          .then(() => {})
          .catch(() => {}),
      );
      WARMED.add(pipe);
    } catch {}
    device.popErrorScope().catch(() => {});
  }
  let held = null;
  const members = new Map(),
    items = [];
  for (const it of plan.items) {
    if (it.e && (!fits(it.e, device.limits) || it.m.length > NS)) continue;
    const G = { ...it, started: false };
    G.ms = it.m.map((m, i) => {
      const J = { G, i, d: m.d || it.d, x: m.x, map: m.map && new Map(m.map), state: 'wait' };
      let ok;
      J.p = new Promise((r) => (ok = r));
      J.settle = ok;
      members.set(m.h, J);
      return J;
    });
    items.push(G);
  }
  const lazy = new Set(plan.lazy || []);
  const make = [];
  function compile(G) {
    if (G.started) return;
    G.started = true;
    running++;
    stats.started++;
    const label = (G.e ? 'shared:' : '') + (G.n || '');
    let mod, layout;
    device.pushErrorScope('validation');
    try {
      mod = mkMod({ code: G.c.map((i) => plan.text[i]).join(''), label });
      if (G.e) {
        G.bgl = mkBGL({ entries: G.e });
        layout = mkPL({ bindGroupLayouts: [G.bgl] });
      } else if (G.l === 'auto') layout = 'auto';
      else {
        G.bgls = G.l.map((entries) => mkBGL({ entries }));
        layout = mkPL({ bindGroupLayouts: G.bgls });
      }
    } catch (e) {
      mod = null;
    }
    device.popErrorScope().catch(() => {});
    const one = (J) => {
      let p;
      try {
        if (!mod) throw new Error('plan: unusable module');
        const d = G.k
          ? { ...J.d, label, layout }
          : { label, layout, compute: { module: mod, entryPoint: 'main' }, ...(G.e ? {} : { ...J.d }) };
        for (const s of ['compute', 'vertex', 'fragment']) if (d[s]) d[s] = { ...d[s], module: mod };
        p = make[G.k](d).then((pipe) => {
          if (G.k && layout !== 'auto') {
            const go = () =>
              warm(d, pipe, () =>
                G.e
                  ? [build(J, [], label)]
                  : G.bgls.map((l, i) =>
                      mkBG({
                        layout: l,
                        entries: G.l[i].map((e) => ({ binding: e.binding, resource: filler(e, e.binding) })),
                      }),
                    ),
              );
            if (held && !G.u && !G.l0) {
              WARMED.add(pipe);
              held.push(go);
            } else go();
          }
          return pipe;
        });
      } catch (e) {
        p = Promise.reject(e);
      }
      return p.catch((e) => {
        stats.failed++;
        stats.error = `${label}: ${String(e?.message || e).slice(0, 200)}`;
        return null;
      });
    };
    const fin = (J, pipe) => {
      J.state = pipe ? 'ok' : 'solo';
      J.settle(pipe);
    };
    let all;
    if (G.e && !G.k)
      all = one(G.ms[0]).then((pipe) => {
        if (pipe) stats.groups++;
        for (const J of G.ms) fin(J, pipe);
      });
    else
      all = Promise.all(G.ms.map((J) => one(J).then((pipe) => fin(J, pipe)))).then(() => {
        if (G.e) stats.groups++;
      });
    all.then(() => {
      running--;
      if (G.u) urgent--;
      stats.ms = Math.round(performance.now() - t0);
      pump();
    });
  }
  let running = 0,
    next = 0;
  const width = plan.w || 12,
    asked = [];
  let gate = plan.gate || 0,
    urgent = 0;
  const open = () => {
    gate = 0;
    pump();
  };
  const pump = () => {
    if (!on) return;
    while (asked.length && running < width) compile(asked.shift());
    if (gate && next >= gate && urgent > 0) return;
    while (early && !asked.length && running < width && next < items.length) {
      const G = items[next++];
      if (!G.started && G.u) urgent++;
      compile(G);
      if (gate && next >= gate && urgent > 0) break;
    }
  };
  const want = (G) => {
    if (G.started) return;
    if (G.u || running < width + (G.l0 ? 3 : 0)) compile(G);
    else if (!asked.includes(G)) {
      if (G.l0) {
        const i = asked.findIndex((x) => !x.l0);
        asked.splice(i < 0 ? asked.length : i, 0, G);
      } else asked.push(G);
    }
  };
  let backs = 0;
  const backQ = [];
  const back = (orig, d, ki) =>
    new Promise((ok, no) => {
      const run = () => {
        backs++;
        own(orig, d, ki)
          .then(ok, no)
          .finally(() => {
            backs--;
            if (backQ.length) backQ.shift()();
          });
      };
      if (backs < 6) run();
      else backQ.push(run);
    });
  const own = (orig, d, ki) => {
    const go = () => {
      let p;
      try {
        p = orig(d);
      } catch (e) {
        p = Promise.reject(e);
      }
      return p;
    };
    return go().catch((e) => {
      if (e?.reason === 'validation' || !d || !d.layout || d.layout === 'auto') throw e;
      stats.retried = (stats.retried || 0) + 1;
      return go().catch((e2) => {
        if (!ki || !OPTIONAL.test(d.label || '')) throw e2;
        (stats.skipped ||= []).push(d.label);
        return orig(blank(d, mkMod)).catch(() => {
          throw e2;
        });
      });
    });
  };
  METHODS.forEach((k, ki) => {
    make[ki] = hook(k, (orig) => (d) => {
      let key = null,
        L = null,
        auto = false;
      try {
        if (on && d) {
          const code = mods.get((d.compute || d.vertex).module);
          auto = !d.layout || d.layout === 'auto';
          L = auto ? 'auto' : pls.get(d.layout);
          const E = auto ? 'auto' : L && L.map((l) => bgls.get(l));
          if (
            code !== undefined &&
            E &&
            (auto || E.every(Boolean)) &&
            !(d.fragment && d.fragment.module !== d.vertex.module)
          )
            key = planKey(ki === 0, E, d, code);
        }
      } catch {}
      if (key && lazy.has(key) && !auto) {
        stats.lazy++;
        let real = null;
        return Promise.resolve({
          [WRAP]: true,
          label: d.label || '',
          get: () => (real ||= sync[ki](d)),
          getBindGroupLayout: (i) => (real ||= sync[ki](d)).getBindGroupLayout(i),
        });
      }
      const J = key && members.get(key);
      if (!J || J.state === 'solo') {
        stats.miss++;
        if (on && stats.miss < 20) (stats.missed ||= []).push(d?.label || '?');
        return J ? back(orig, d, ki) : own(orig, d, ki);
      }
      if (J.G.e) {
        if (auto) {
          stats.hit++;
          stats.joined++;
          want(J.G);
          return J.p.then((pipe) => {
            if (!pipe) return back(orig, d, ki);
            const l = mkBGL({ entries: J.G.m[J.i].a });
            owner.set(l, J);
            return { [WRAP]: true, label: d.label || '', get: () => pipe, getBindGroupLayout: () => l };
          });
        }
        const prev = owner.get(L[0]);
        if (L.length !== 1 || bound.has(L[0]) || (prev && prev !== J)) {
          stats.miss++;
          (stats.missed ||= []).push(d?.label || '?');
          return own(orig, d, ki);
        }
        owner.set(L[0], J);
        stats.joined++;
      }
      stats.hit++;
      want(J.G);
      return J.p.then((pipe) => pipe || back(orig, d, ki));
    });
  });
  pump();
  if (gate) setTimeout(open, plan.hold || 700);
  return {
    stats,
    hold(on) {
      if (on) {
        held ||= [];
        return;
      }
      const h = held || [];
      held = null;
      for (const f of h) f();
    },
    async settle() {
      const h = held || [];
      held = null;
      for (const f of h) f();
      await Promise.all(warmups);
    },
    stop() {
      on = false;
      held = null;
      while (undo.length) undo.pop()();
      for (const J of members.values())
        if (J.state === 'wait' && !J.G.started) {
          J.state = 'solo';
          J.settle(null);
        }
      members.clear();
      for (const s of scratch.values()) s.t.destroy();
      scratch.clear();
    },
  };
}

const MAXED = [
  'maxStorageBufferBindingSize',
  'maxBufferSize',
  'maxComputeWorkgroupStorageSize',
  'maxComputeInvocationsPerWorkgroup',
  'maxComputeWorkgroupSizeX',
  'maxComputeWorkgroupSizeY',
  'maxStorageBuffersPerShaderStage',
  'maxStorageTexturesPerShaderStage',
  'maxSampledTexturesPerShaderStage',
  'maxSamplersPerShaderStage',
  'maxColorAttachmentBytesPerSample',
  'maxTextureDimension2D',
  'maxTextureDimension3D',
  'maxTextureArrayLayers',
  'maxImmediateSize',
  'maxInterStageShaderVariables',
  'maxStorageBuffersInVertexStage',
  'maxStorageBuffersInFragmentStage',
  'maxDynamicUniformBuffersPerPipelineLayout',
  'maxUniformBuffersPerShaderStage',
  'maxVertexBuffers',
];
const sig = (d) => JSON.stringify([d.requiredFeatures, d.requiredLimits]);
let spare = null;
const live = new WeakMap();

const CFG = {
  features: ['float32-filterable'],
  optionalFeatures: [
    'rg11b10ufloat-renderable',
    'texture-formats-tier1',
    'shader-f16',
    'subgroups',
    'texture-compression-bc',
    'float32-blendable',
    'indirect-first-instance',
    'dual-source-blending',
  ],
};

let adapterP = null;
export function askAdapter() {
  if (!adapterP && globalThis.navigator?.gpu)
    adapterP = navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null);
}
export function startAhead(options, cfg = CFG) {
  if (
    spare ||
    !globalThis.navigator?.gpu ||
    options?.capture ||
    options?.overlapLoad === false ||
    options?.compileAhead === false
  )
    return;
  if ((options?.seed ?? 1) >>> 0 !== 1) return;
  const list = loadPlan();
  spare = (async () => {
    const adapter = (await adapterP) || (await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }));
    adapterP = null;
    if (!adapter || (cfg.features || []).some((f) => !adapter.features.has(f))) return null;
    const requiredFeatures = [
      ...new Set([
        ...(cfg.features || []),
        ...(cfg.optionalFeatures || []).filter(
          (f) => adapter.features.has(f) && !f.startsWith('chromium-experimental'),
        ),
      ]),
    ];
    const requiredLimits = {};
    for (const k of MAXED) if (adapter.limits[k] !== undefined) requiredLimits[k] = adapter.limits[k];
    const want = { requiredFeatures, requiredLimits },
      device = await adapter.requestDevice(want);
    const s = { adapter, device, sig: sig(want), job: null, gone: false };
    s.ready = list
      .then((l) => {
        if (l && !s.gone) {
          s.job = runPlan(device, l);
          live.set(device, s.job);
        }
      })
      .catch(() => {});
    return s;
  })().catch(() => null);
  kickAhead(spare);
}
const drop = (s) => {
  if (s) {
    s.gone = true;
    s.job?.stop();
    s.device.destroy();
  }
};

export async function earlyAdapter() {
  const s = spare ? await spare : null;
  return s && !s.gone ? s.adapter : null;
}

export async function adoptAhead(want) {
  const p = spare;
  spare = null;
  if (!p) return null;
  const s = await p;
  if (!s) return null;
  if (s.sig !== sig(want)) {
    drop(s);
    return null;
  }
  await s.ready;
  return s;
}

export function dropAhead() {
  const p = spare;
  spare = null;
  p?.then(drop);
}

export function endAhead(device) {
  const j = live.get(device);
  if (j) {
    j.stop();
    live.delete(device);
    return j.stats;
  }
  return null;
}

export function holdAhead(device, on) {
  live.get(device)?.hold(on);
}

export async function settleAhead(device) {
  await live.get(device)?.settle();
}

function kickAhead(p, limit = 400) {
  const K = Symbol.for('engine.aheadKick');
  const go = (async () => {
    const s = await p;
    if (!s) return;
    await s.ready;
    if (!s.job) return;
    s.device.queue.submit([]);
    await new Promise((r) => setTimeout(r, 0));
  })().catch(() => {});
  let t;
  globalThis[K] = Promise.race([go, new Promise((r) => (t = setTimeout(r, limit)))]).then(() => {
    clearTimeout(t);
    globalThis[K] = null;
  });
}
