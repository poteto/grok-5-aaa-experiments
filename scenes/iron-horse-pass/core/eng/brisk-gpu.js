//
//
import { register } from './brisk-trim.js';

//<DEF>
const KEEP = ['sky', 'shadow', 'rock', 'scratch'];
//
const NEEDS = {
  sky: [
    [
      'core/light.js',
      "dev.createTexture({ size, format: 'rgba16float', dimension: dim, mipLevelCount: mips, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });",
      'sk[i * 4 + 3] = 1; }',
      'tex(dev, sk, [L.W, L.H]);',
    ],
    ['core/common.js', 'fn skyRad(d: vec3f) -> vec3f { return textureSampleLevel(tSky, sRep, skyUV(d), 0.0).rgb; }'],
    ['core/engine.js', 'const Lt = this.light = uploadLight(d, light);'],
  ],
  shadow: [
    [
      'core/engine.js',
      "this.smTex = d.createTexture({ size: [SM_N, SM_N, 2], format: 'depth32float', usage: DU });",
      'lit[9] = (live ? this.smTex : dummy).createView(arr);',
      'bakeStaticShadows() {',
    ],
    ['core/common.js', 'let z = c.z - ts * 1.0 / dr;'],
    ['parts/terrain/flint/render.js', 'if (stamp) stamp(true);'],
  ],
  rock: [
    [
      'parts/terrain/flint/render.js',
      "d.createTexture({ label: 'flint-sm', size: [N, N, 2], format: 'depth32float', usage: 16 | 4 });",
      "const omT = d.createTexture({ label: 'flint-om',",
      'let zb = (ts * mix(0.7 + 0.6 * slope, 0.7 + 0.45 * slope, kc)) / I.y;',
      'z = c.z - ts * 1.5 / fh.oi.z;',
      'if (!omDone) bakeOthers();',
      'if (stamp) stamp(true);',
      'if (vl && vlDirty) { if (!vlPipe) return; bakeVL(); }',
      'const host = { K, trash, batches: [], layer: 0, headroom };',
    ],
    ['parts/terrain/flint/index.js', 'ctx.flint = { sets, headroom, D: H ? H.sets : [], H, state,'],
  ],
  scratch: [
    [
      'core/engine.js',
      'T.scratch = () => T.scr || (T.scr = [0, 1].map(() => { const t = mk(w, h), v = t.createView(); return { t, v, bg: sceneBG(v, T.odepV) }; }));',
      'const k = this.frameIdx & 1;',
      'if (A !== out) { cp(out, A);',
      'if (read || !fast) cp(A, B);',
      'let out = { t: T.hist[k], v: T.histV[k] };',
      'this.frameIdx++; this.acc++;',
    ],
  ],
};
//
const SCAN = {
  sky: [
    ['\\btSky\\s*[,)]', { 'core/common.js': 1, 'core/lit/fogpass.js': 1 }],
    ['\\b(light|lt|Lt)\\??\\.sky\\b(?!\\()', { 'core/engine.js': 1 }],
  ],
  shadow: [['\\bsmTex\\b', { 'core/engine.js': 3, 'parts/terrain/flint/render.js': 2 }]],
  rock: [
    ["flint-(sm|om)'", { 'parts/terrain/flint/render.js': 3 }],
    [
      '\\.smView\\b|\\.smT\\b',
      { 'parts/terrain/flint/render.js': 9, 'parts/terrain/flint/shade.js': 1, 'parts/terrain/flint/index.js': 1 },
    ],
  ],
  scratch: [['\\bT\\.(scr|scratch|hist|histV)\\b|\\.T\\??\\.(scr|scratch|hist)\\b', { 'core/engine.js': 99 }]],
};
//</DEF>

let S,
  skip = null,
  C = null;
const on = (k) => S.on && (!KEEP || KEEP.includes(k)) && !(skip && skip.test(k));
const saved = (k, b) => {
  const g = S.stats.gpu;
  g[k] = +((g[k] || 0) + b / 1e6).toFixed(1);
  S.stats.MB = +Object.values(g)
    .reduce((a, v) => a + v, 0)
    .toFixed(1);
  S.use(k);
};
const aside = (k, why) => {
  (S.stats.skip ||= {})[k] = String(why?.message || why);
};
const dim = (s) =>
  s.width !== undefined ? [s.width, s.height ?? 1, s.depthOrArrayLayers ?? 1] : [s[0], s[1] ?? 1, s[2] ?? 1];
const nat =
  (d, k) =>
  (...a) =>
    GPUDevice.prototype[k].apply(d, a);

const FS =
  '@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }\n';
const DEPTH =
  FS +
  `@group(0) @binding(0) var t: texture_depth_2d;
@fragment fn fs(@builtin(position) q: vec4f) -> @builtin(frag_depth) f32 { let z = textureLoad(t, vec2i(q.xy), 0); return select(min(round(z * 65535.0), 65534.0) / 65535.0, 1.0, z >= 1.0); }`;
const SKY = `@group(0) @binding(0) var t: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> o: array<u32>;
@group(0) @binding(2) var<uniform> u: vec4u;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u.x || g.y >= u.y) { return; }
  let c = clamp(textureLoad(t, vec2i(g.xy), 0).rgb, vec3f(0.0), vec3f(65408.0));
  let m = max(max(c.r, c.g), max(c.b, 1.0 / 65536.0));
  var e = max(-16.0, floor(log2(m))) - 8.0;
  if (floor(m * exp2(-e) + 0.5) >= 512.0) { e += 1.0; }
  let q = vec3u(min(floor(c * exp2(-e) + 0.5), vec3f(511.0)));
  o[g.y * u.z + g.x] = q.x | (q.y << 9u) | (q.z << 18u) | (u32(e + 24.0) << 27u);
}`;

//
function skyWriter(d, tex, W, wt) {
  const mod = nat(d, 'createShaderModule')({ code: SKY, label: 'brisk-gpu-sky' });
  const pipe = nat(
    d,
    'createComputePipeline',
  )({ label: 'brisk-gpu-sky', layout: 'auto', compute: { module: mod, entryPoint: 'main' } });
  const R = 128,
    st = Math.ceil(W / 64) * 64;
  const src = d.createTexture({ size: [W, R], format: 'rgba16float', usage: 6 });
  const buf = d.createBuffer({ size: st * R * 4, usage: 128 | 4 }),
    ub = d.createBuffer({ size: 16, usage: 72 });
  const bg = d.createBindGroup({
    layout: pipe.getBindGroupLayout(0),
    entries: [src.createView(), { buffer: buf }, { buffer: ub }].map((resource, binding) => ({ binding, resource })),
  });
  let last = '';
  return {
    write(dst, data, lay, size) {
      const [w, h] = dim(size),
        o = dst.origin || [0, 0],
        x0 = o.x ?? o[0] ?? 0,
        y0 = o.y ?? o[1] ?? 0;
      const bpr = lay?.bytesPerRow ?? w * 8,
        off = lay?.offset || 0;
      const u8 = ArrayBuffer.isView(data)
        ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
        : new Uint8Array(data);
      for (let y = 0; y < h; y += R) {
        const r = Math.min(R, h - y),
          k = w + ',' + r;
        if (k !== last) {
          d.queue.writeBuffer(ub, 0, new Uint32Array([w, r, st, 0]));
          last = k;
        }
        wt.call(d.queue, { texture: src }, u8, { offset: off + y * bpr, bytesPerRow: bpr }, [w, r]);
        const e = d.createCommandEncoder(),
          c = e.beginComputePass();
        c.setPipeline(pipe);
        c.setBindGroup(0, bg);
        c.dispatchWorkgroups(Math.ceil(w / 64), r);
        c.end();
        e.copyBufferToTexture({ buffer: buf, bytesPerRow: st * 4 }, { texture: tex, origin: [x0, y0 + y] }, [w, r]);
        d.queue.submit([e.finish()]);
      }
    },
    done() {
      src.destroy();
      buf.destroy();
      ub.destroy();
    },
  };
}

//
const SUB = new WeakMap();
let hooked = false;
function hookBind() {
  if (hooked) return;
  hooked = true;
  for (const P of [GPURenderPassEncoder.prototype, GPUComputePassEncoder.prototype, GPURenderBundleEncoder.prototype]) {
    const f = P.setBindGroup;
    P.setBindGroup = function (i, g, a, b, c) {
      if (g) g = SUB.get(g) || g;
      return a === undefined
        ? f.call(this, i, g)
        : c === undefined
          ? f.call(this, i, g, a)
          : f.call(this, i, g, a, b, c);
    };
  }
}

function attach(eng) {
  if (!S.on || !eng?.device || C?.eng === eng) return;
  const d = eng.device,
    q = d.queue;
  const X = (C = { eng, d, cand: new Map(), views: new WeakMap(), groups: [], repl: new Map() });
  const ct = d.createTexture,
    cg = d.createBindGroup,
    wt = q.writeTexture;
  X.ct = (x) => ct.call(d, x);
  let sky = null,
    want = null;
  const init = eng.init;
  eng.init = function (L, ...a) {
    if (on('sky') && L && L.W * L.H >= 1 << 20) want = [L.W, L.H];
    try {
      return init.call(this, L, ...a);
    } finally {
      want = null;
      if (sky) {
        sky.w.done();
        if (this.light?.sky === sky.t) saved('sky', sky.t.width * sky.t.height * 4);
        else aside('sky', 'not the sky');
      }
    }
  };
  d.createTexture = function (x) {
    if (
      want &&
      x.format === 'rgba16float' &&
      x.usage === 6 &&
      (x.mipLevelCount || 1) === 1 &&
      (x.dimension || '2d') === '2d'
    ) {
      const [w, h, l] = dim(x.size);
      if (w === want[0] && h === want[1] && l === 1) {
        want = null;
        let t;
        try {
          t = ct.call(d, { ...x, format: 'rgb9e5ufloat' });
          sky = { t, w: skyWriter(d, t, w, wt) };
          return t;
        } catch (e) {
          t?.destroy();
          aside('sky', e);
        }
      }
    }
    const t = ct.call(d, x);
    if (!X.over && x.format === 'depth32float' && x.usage === 20) {
      const [w, h, l] = dim(x.size);
      if (w >= 2048 && w === h) {
        const k =
          x.label === 'flint-sm' || x.label === 'flint-om'
            ? 'rock'
            : !x.label && !X.sm && l === 2 && !eng.smTex
              ? 'shadow'
              : '';
        if (k && on(k)) {
          if (k === 'shadow') X.sm = t;
          X.cand.set(t, k);
          t.createView = function (v) {
            const r = GPUTexture.prototype.createView.call(this, v);
            X.views.set(r, { t: this, v });
            return r;
          };
        }
      }
    }
    return t;
  };
  q.writeTexture = function (dst, data, lay, size) {
    if (sky && dst.texture === sky.t) return sky.w.write(dst, data, lay, size);
    return wt.call(q, dst, data, lay, size);
  };
  d.createBindGroup = function (x) {
    if (X.cand.size) {
      let hit = false;
      for (const e of x.entries)
        if (X.views.has(e.resource)) {
          hit = true;
          break;
        }
      if (hit) {
        const rec = {
          layout: x.layout,
          entries: Array.from(x.entries, (e) => ({
            binding: e.binding,
            resource: e.resource?.buffer ? { ...e.resource } : e.resource,
          })),
        };
        if (X.over) return cg.call(d, remap(X, rec));
        const g = cg.call(d, x);
        X.groups.push([g, rec]);
        return g;
      }
    }
    return cg.call(d, x);
  };
  X.cg = (x) => cg.call(d, x);
  if (on('shadow') || on('rock')) {
    const m = nat(d, 'createShaderModule')({ code: DEPTH, label: 'brisk-gpu-depth' });
    X.dp = nat(
      d,
      'createRenderPipelineAsync',
    )({
      label: 'brisk-gpu-depth',
      layout: 'auto',
      vertex: { module: m, entryPoint: 'vs' },
      fragment: { module: m, entryPoint: 'fs', targets: [] },
      depthStencil: { format: 'depth16unorm', depthWriteEnabled: true, depthCompare: 'always' },
    });
    X.dp.catch(() => {});
  }
}
const remap = (X, rec) => ({
  layout: rec.layout,
  entries: rec.entries.map((e) => {
    const v = X.views.get(e.resource),
      t = v && X.repl.get(v.t);
    return t ? { binding: e.binding, resource: GPUTexture.prototype.createView.call(t, v.v) } : e;
  }),
});

function to16(X, pipe, src) {
  const d = X.d,
    n = src.depthOrArrayLayers;
  const t = X.ct({ label: src.label, size: [src.width, src.height, n], format: 'depth16unorm', usage: 20 });
  const e = d.createCommandEncoder();
  for (let i = 0; i < n; i++) {
    const v = { dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 };
    const p = e.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: {
        view: t.createView(v),
        depthClearValue: 1,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
      },
    });
    p.setPipeline(pipe);
    p.setBindGroup(
      0,
      X.cg({
        layout: pipe.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: GPUTexture.prototype.createView.call(src, v) }],
      }),
    );
    p.draw(3);
    p.end();
  }
  d.queue.submit([e.finish()]);
  return t;
}

//
function settleFlint(ctx) {
  const F = ctx.flint,
    H = F?.H,
    host = H?.host;
  if (!F) return { none: true };
  if (!host?.batches) return null;
  if (!host.batches.length) return { none: true };
  H.update(0, null);
  const nop = () => {},
    pass = {
      setVertexBuffer: nop,
      setIndexBuffer: nop,
      drawIndexed: nop,
      setBindGroup: nop,
      setPipeline: nop,
      draw: nop,
    };
  const L = (H.sets || []).flatMap((s) => s.drawables || []);
  if (!L.length) return null;
  for (const dr of L) for (const t of [0, 5, 8, 13, 17, 22, 27]) dr.draw(pass, { kind: 'main', t, planes: null });
  return { host };
}

function scratch(eng) {
  const fix = () => {
    const T = eng.T;
    if (
      !T ||
      T.__bg ||
      typeof T.scratch !== 'function' ||
      !T.hist ||
      !T.histV ||
      !eng.tbgl ||
      eng.ext?.afterResolve ||
      eng.accumulate
    )
      return;
    T.__bg = 1;
    const d = eng.device,
      own = T.scratch;
    if (T.scr) return;
    let A = null;
    const B = [];
    T.scratch = () => {
      if (eng.parts.some((p) => eng.lensHook(p) && p.lens && p.inplace === false)) return own();
      if (!A) {
        const t = d.createTexture({ size: [eng.w, eng.h], format: 'rgba16float', usage: 23 });
        T.all.push(t);
        const mk = (t, v) => ({
          t,
          v,
          bg: d.createBindGroup({
            layout: eng.tbgl,
            entries: [
              { binding: 0, resource: v },
              { binding: 1, resource: T.odepV },
            ],
          }),
        });
        A = mk(t, t.createView());
        for (let i = 0; i < 2; i++) B[i] = mk(T.hist[i], T.histV[i]);
        saved('scratch', eng.w * eng.h * 8);
      }
      return [A, B[1 - (eng.frameIdx & 1)]];
    };
  };
  fix();
  const rs = eng.resize;
  eng.resize = function (...a) {
    const r = rs.apply(this, a);
    try {
      fix();
    } catch (e) {
      aside('scratch', e);
    }
    return r;
  };
}

//
function swap(X, t, n) {
  hookBind();
  X.repl.set(t, n);
  for (const [g, rec] of X.groups)
    if (rec.entries.some((e) => X.views.get(e.resource)?.t === t)) SUB.set(g, X.d.createBindGroup(remap(X, rec)));
  t.destroy();
}

async function end(ctx, eng) {
  const X = C;
  if (!S.on || !X || X.eng !== eng || X.over) return;
  const t0 = performance.now();
  try {
    if (X.cand.size) {
      const pipe = await X.dp;
      let F = null;
      try {
        F = settleFlint(ctx);
      } catch (e) {
        aside('rock', e);
      }
      for (const [t, k] of X.cand) {
        if (!F) {
          aside(k, 'flint not settled');
          continue;
        }
        if (k === 'shadow' && t !== eng.smTex) continue;
        if (k === 'rock' && !(F.host && F.host.trash.includes(t))) continue;
        //
        const ok =
          t === eng.smTex || t.label === 'flint-om'
            ? eng.sm.every((s) => s.range / 65535 < s.ts * 0.75)
            : F.host.sm.every((s) => !s || s.range / 65535 < s.ts * 0.75);
        if (!ok) {
          aside(k + (t.label ? ':' + t.label : ''), 'depth range too coarse');
          continue;
        }
        const n = to16(X, pipe, t);
        swap(X, t, n);
        if (F.host) F.host.trash.push(n);
        saved(
          k === 'shadow' ? 'shadow' : t.label === 'flint-sm' ? 'rocksm' : 'rockom',
          t.width * t.height * t.depthOrArrayLayers * 2,
        );
      }
      if (X.repl.has(eng.smTex)) {
        eng.bakeStaticShadows = () => {};
      }
    }
  } catch (e) {
    aside('end', e);
    if (X.repl.has(eng.smTex)) eng.bakeStaticShadows = () => {};
  }
  X.over = true;
  X.groups = [];
  for (const t of [...X.cand.keys()]) if (!X.repl.has(t)) X.cand.delete(t);
  if (on('scratch'))
    try {
      scratch(eng);
    } catch (e) {
      aside('scratch', e);
    }
  S.stats.endMs = Math.round(performance.now() - t0);
}

S = register({
  name: 'gpu',
  alias: '__bgpu',
  files: {},
  api: {
    attach: (e) => {
      try {
        attach(e);
      } catch (x) {
        aside('attach', x);
      }
    },
    end,
  },
  start: (S, q) => {
    const G = globalThis;
    for (const k of Object.keys(G))
      if (
        /^(flintRec|__forgeRec|__bm(Rec|Learn)|__swiftRecPipes|__(canopy|hidden)Probe|__brisk\w*(Rec|Probe|Check|Learn))$/.test(
          k,
        ) &&
        G[k]
      )
        throw 'recording';
    const k = q.get('brisk.gpu.skip');
    try {
      skip = k ? new RegExp(k) : null;
    } catch {
      skip = null;
    }
    Object.assign(S.stats, { MB: 0, gpu: {} });
  },
});
export default S;
