//
//
//
//
import { register } from './brisk-trim.js';

//<DEF>
const KEEP = ['others', 'rock', 'sky', 'land', 'cache'];
const FL = 'parts/terrain/flint/render.js',
  FI = 'parts/terrain/flint/index.js',
  LAND = 'parts/terrain/land.js',
  CACHE = 'core/eng/swift-cache.js';
const SETTLE = [
  [
    FL,
    'const hub = d.createBuffer({ size: 448, usage: 64 | 8 });',
    'if (!omDone) bakeOthers();',
    'if (vl && vlDirty) { if (!vlPipe) return; bakeVL(); }',
    'const host = { K, trash, batches: [], layer: 0, headroom };',
  ],
  [FI, 'ctx.flint = { sets, headroom, D: H ? H.sets : [], H, state,'],
];
//
const NEEDS = {
  others: [
    ...SETTLE,
    [
      FL,
      "const omT = d.createTexture({ label: 'flint-om',",
      'HU.set([E.sm[0].ts * 4096 / ON, E.sm[1].ts * 4096 / ON, E.sm[0].range, omDone ? 1 : 0], 72);',
      'HU.set(E.sm[0].m, 40); HU.set(E.sm[1].m, 56);',
      'let N = f32(textureDimensions(fhOM).x);',
      'if (stamp) stamp(true);',
    ],
    ['core/engine.js', "this.smTex = d.createTexture({ size: [SM_N, SM_N, 2], format: 'depth32float', usage: DU });"],
  ],
  rock: [
    ...SETTLE,
    [
      FL,
      "d.createTexture({ label: 'flint-sm', size: [N, N, ",
      'HU.set([F.ts, F.range, 1 / F.N, 1], 32 + i * 4);',
      'k5: vec4f, k6: vec4f,',
      'let N = 1.0 / I.z;',
      'let sr = clamp(0.25 / ts, 2.0, 12.0);',
      'mix(1.0, 0.8, kc), 10.0);',
      'let r = clamp(0.5 * fw / I.x, 0.75, 3.0) * I.z;',
      'textureLoad(fhSM, clamp(vec2i((c.xy + o) * N), vec2i(0), vec2i(i32(N) - 1)), l, 0)',
      'if (e < 0.97) {',
      'flInMap(1, p) < 0.995',
      '{ binding: 40, resource: { buffer: hub } }, { binding: 41, resource: host.smView }',
      '{ binding: 40, visibility: 3, buffer: {} }',
    ],
  ],
  sky: [
    ['core/common.js', 'fn skyRad(d: vec3f) -> vec3f { return textureSampleLevel(tSky, sRep, skyUV(d), 0.0).rgb; }'],
    ['core/engine.js', 'const lit = [Lt.sky.createView(),'],
  ],
  land: [
    [
      LAND,
      'const vb = ctx.buffer(V.subarray(0, nv * 3), 32), ib = ctx.buffer(new Uint32Array(idx), 16);',
      'p.setVertexBuffer(0, vb, L_[2] * 12, L_[3]); p.drawIndexed(L_[1], 1, L_[0]);',
      'const CH = 64;',
      'const LODS = [1, 2, 4, 8];',
    ],
    ['parts/terrain/shade.js', '@vertex fn vs(@location(0) p: vec3f) -> LVO {'],
  ],
  cache: [
    [
      CACHE,
      'for (let i = 0; i < 4; i++) {',
      'a.slot = G.slots.find(s => !s.busy); a.slot.busy = true;',
      'S.G = G; clear();',
      'eng.swift = S;',
      "const s = { i, c: mk('rgba16float'), d: mk('depth32float'), busy: false };",
      'usage: U.RENDER_ATTACHMENT | U.TEXTURE_BINDING | U.COPY_SRC | U.COPY_DST }); all.push(t); return { t, v: t.createView() }; };',
      's.sp = [0, 1].map(j => dev.createBindGroup({ layout: spL, entries: [{ buffer: wU }, s.d.v, { buffer: G.zb }, { buffer: which[j] }].map((resource, binding) => ({ binding, resource })) }));',
    ],
  ],
};
//
const SCAN = {
  others: [
    ['fhOM', { [FL]: 9 }],
    ["flint-om'", { [FL]: 1 }],
  ],
  rock: [
    ['fhSM|FlHost|\\bBkM\\b|bkAt', { [FL]: 12 }],
    ['\\.smView\\b|\\.smT\\b', { [FL]: 9, 'parts/terrain/flint/shade.js': 1, [FI]: 1 }],
    ['host\\??\\.ub\\b', { [FL]: 1 }],
  ],
  sky: [
    ['texture(Load|Dimensions|NumLevels|Gather\\w*)\\(\\s*tSky', {}],
    ['\\b(light|lt|Lt)\\??\\.sky\\b(?!\\()', { 'core/engine.js': 1 }],
  ],
  cache: [['\\bG\\??\\.slots\\b', { [CACHE]: 3 }]],
};
//</DEF>

let S,
  skip = null,
  C = null;
const on = (k) => !!S.on && (!KEEP || KEEP.includes(k)) && !(skip && skip.test(k));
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
const bytes = (t) =>
  t.width * t.height * t.depthOrArrayLayers * (t.format === 'rgba16float' ? 8 : t.format === 'depth16unorm' ? 2 : 4);

//
const SKY = `@group(0) @binding(0) var t: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> o: array<u32>;
@group(0) @binding(2) var<uniform> u: vec4u;
@group(0) @binding(3) var s: sampler;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u.x || g.y >= u.y) { return; }
  let D = vec2f(u.xy); var a = vec3f(0.0);
  var c: vec3f;
  if (u.w == 1u) { c = clamp(textureLoad(t, vec2i(g.xy), 0).rgb, vec3f(0.0), vec3f(65408.0)); } else { for (var i = 0u; i < 4u; i++) { a += textureSampleLevel(t, s, (vec2f(g.xy) + 0.25 + 0.5 * vec2f(f32(i & 1u), f32(i >> 1u))) / D, 0.0).rgb; } c = clamp(a * 0.25, vec3f(0.0), vec3f(65408.0)); }
  let m = max(max(c.r, c.g), max(c.b, 1.0 / 65536.0));
  var e = max(-16.0, floor(log2(m))) - 8.0;
  if (floor(m * exp2(-e) + 0.5) >= 512.0) { e += 1.0; }
  let q = vec3u(min(floor(c * exp2(-e) + 0.5), vec3f(511.0)));
  o[g.y * u.z + g.x] = q.x | (q.y << 9u) | (q.z << 18u) | (u32(e + 24.0) << 27u);
}`;

// ---------- rock shadows: only the occupied strips of flint's two maps are kept, at full resolution, in one atlas.
//
const GX = 64,
  GY = 32,
  GUT = 16,
  HUB = 448,
  TAB = 16 + GX * GY * 2 * 4;
//
const BK = `struct BkM { s: vec2f, o: vec2f, i: vec2i, l: i32 };
fn bkAt(c: vec2f, l: i32) -> BkM {
  var m = BkM(vec2f(1.0), vec2f(0.0), vec2i(0), l);
  let h = fh.bkH;
  if (h.z > 0.0) {
    let g = vec2u(clamp(c * vec2f(${GX}.0, ${GY}.0), vec2f(0.0), vec2f(${GX - 1}.0, ${GY - 1}.0)));
    let k = (u32(l) * ${GY}u + g.y) * ${GX}u + g.x;
    let e = fh.bkT[k >> 2u][k & 3u];
    m.i = vec2i(i32(e & 65535u), i32(e >> 16u)) - 16384;
    m.s = h.xy; m.o = vec2f(m.i) * h.zw; m.l = 0;
  }
  return m;
}
`;
const count = (s, a) => s.split(a).length - 1;
const STRUCT = /(struct FlHost \{[^}]*k6: vec4f),?\s*\}/;
const A1 = 'let N = 1.0 / I.z;',
  A2 = 'textureLoad(fhSM, clamp(vec2i((c.xy + o) * N), vec2i(0), vec2i(i32(N) - 1)), l, 0)';
const B1 = 'let r = clamp(0.5 * fw / I.x, 0.75, 3.0) * I.z;';
const TAP = /textureSampleCompareLevel\(fhSM, fhCmp, ((?:[^,()]|\([^()]*\))+), (l|1), /g;
//
function patchRock(code) {
  const uses = count(code, 'fhSM') - count(code, 'var fhSM:');
  if (uses <= 0) return code;
  if (code.includes('@compute')) return count(code, 'flSelf(') > count(code, 'fn flSelf(') ? null : code;
  if (!STRUCT.test(code) || count(code, A1) !== 1 || count(code, A2) !== 1 || count(code, B1) > 1) return null;
  let n = 1;
  let s = code
    .replace(STRUCT, `$1, bkH: vec4f, bkT: array<vec4u, ${(GX * GY) / 2}> }`)
    .replace(A1, A1 + ' let bk = bkAt(c.xy, l);')
    .replace(A2, 'textureLoad(fhSM, clamp(vec2i((c.xy + o) * N), vec2i(0), vec2i(i32(N) - 1)) + bk.i, bk.l, 0)')
    .replace(B1, B1 + ' let bk = bkAt(c, 1);');
  s = s.replace(TAP, (m, uv, l) => {
    n++;
    return `textureSampleCompareLevel(fhSM, fhCmp, (${uv}) * bk.s + bk.o, bk.l, `;
  });
  return n === uses ? s + '\n' + BK : null;
}

const OCC = `@group(0) @binding(0) var t: texture_depth_2d_array;
@group(0) @binding(1) var<storage, read_write> o: array<u32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let k = i32(textureDimensions(t).x) / 256; var a = 0u;
  for (var y = 0; y < 32; y++) { if (y >= k) { break; } for (var x = 0; x < 32; x++) { if (x >= k) { break; } if (textureLoad(t, vec2i(g.xy) * k + vec2i(x, y), i32(g.z), 0) < 1.0) { a = 1u; } } }
  o[(g.z * 256u + g.y) * 256u + g.x] = a;
}`;
const COPY = `struct Q { r: vec4f, o: vec4i };
@group(0) @binding(0) var t: texture_depth_2d_array;
@group(0) @binding(1) var<storage, read> q: array<Q>;
struct V { @builtin(position) p: vec4f, @location(0) @interpolate(flat) o: vec3i };
@vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) j: u32) -> V {
  let b = q[j]; let c = vec2f(f32((50u >> i) & 1u), f32((44u >> i) & 1u));
  return V(vec4f(mix(b.r.xy, b.r.zw, c), 0.0, 1.0), b.o.xyz);
}
@fragment fn fs(v: V) -> @builtin(frag_depth) f32 {
  let z = textureLoad(t, clamp(vec2i(v.p.xy) - v.o.xy, vec2i(0), vec2i(textureDimensions(t)) - 1), v.o.z, 0);
  return select(min(round(z * 65535.0), 65534.0) / 65535.0, 1.0, z >= 1.0);
}`;

//
function layout(occ, L, N, max) {
  const cw = N / GX,
    ch = N / GY,
    f = N / 256,
    fx = 256 / GX,
    fy = 256 / GY,
    m = Math.ceil(GUT / f);
  const hit = (l, x, y) => {
    for (let j = Math.max(0, y * fy - m); j < Math.min(256, (y + 1) * fy + m); j++)
      for (let i = Math.max(0, x * fx - m); i < Math.min(256, (x + 1) * fx + m); i++)
        if (occ[(l * 256 + j) * 256 + i]) return true;
    return false;
  };
  const R = [{ l: -1, y: 0, a: 0, b: 1 }];
  for (let l = 0; l < L; l++)
    for (let y = 0; y < GY; y++) {
      let r = null;
      for (let x = 0; x < GX; x++)
        if (hit(l, x, y)) {
          if (r && (x - r.b) * cw <= 4 * GUT) r.b = x + 1;
          else R.push((r = { l, y, a: x, b: x + 1 }));
        }
    }
  const W = (r) => (r.b - r.a) * cw + 2 * GUT,
    H = ch + 2 * GUT;
  R.sort((p, q) => W(q) - W(p));
  let best = null;
  for (let w = Math.max(W(R[0]), 1024); w <= max; w += 128) {
    const rows = [];
    for (const r of R) {
      let i = rows.findIndex((v) => v + W(r) <= w);
      if (i < 0) i = rows.push(0) - 1;
      rows[i] += W(r);
    }
    const h = rows.length * H;
    if (h <= max && (!best || w * h < best[0] * best[1])) best = [w, h];
  }
  if (!best) return null;
  const [AW, AH] = best,
    rows = [],
    tab = new Uint32Array(GX * GY * 2),
    Q = [];
  const enc = (dx, dy) => ((dx + 16384) | ((dy + 16384) << 16)) >>> 0;
  for (const r of R) {
    let i = rows.findIndex((v) => v + W(r) <= AW);
    if (i < 0) i = rows.push(0) - 1;
    const x = rows[i],
      y = i * H;
    rows[i] += W(r);
    r.dx = x + GUT - r.a * cw;
    r.dy = y + GUT - r.y * ch;
    if (r.l >= 0)
      Q.push([(x / AW) * 2 - 1, 1 - (y / AH) * 2, ((x + W(r)) / AW) * 2 - 1, 1 - ((y + H) / AH) * 2, r.dx, r.dy, r.l]);
  }
  const E = R.find((r) => r.l < 0);
  for (let l = 0; l < 2; l++)
    for (let y = 0; y < GY; y++)
      for (let x = 0; x < GX; x++) tab[(l * GY + y) * GX + x] = enc(E.dx - x * cw, E.dy - y * ch);
  for (const r of R) if (r.l >= 0) for (let x = r.a; x < r.b; x++) tab[(r.l * GY + r.y) * GX + x] = enc(r.dx, r.dy);
  return { AW, AH, tab, Q };
}

const SUB = new WeakMap(),
  VIEW = new WeakMap(),
  DEAD = new WeakSet();
let hooked = false,
  cv0;
function hook() {
  if (hooked) return;
  hooked = true;
  const T = GPUTexture.prototype,
    cv = (cv0 = T.createView),
    ds = T.destroy;
  T.createView = function (v) {
    const r = cv.call(this, v);
    if (this.__bln) VIEW.set(r, { t: this, v });
    return r;
  };
  T.destroy = function () {
    if (this.__bln) DEAD.add(this);
    return ds.call(this);
  };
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
const remap = (X, rec) => ({
  label: rec.label,
  layout: rec.layout,
  entries: rec.entries.map((e) => {
    const v = VIEW.get(e.resource),
      t = v && X.repl.get(v.t);
    return t ? { binding: e.binding, resource: cv0.call(t, v.v) } : e;
  }),
});
const holds = (rec, t) => rec.entries.some((e) => VIEW.get(e.resource)?.t === t);
const later = (p) => {
  p.catch(() => {});
  return p;
};

//
function dev(d) {
  if (!S.on || !d) return;
  hook();
  const N = {};
  for (const k of [
    'createTexture',
    'createBindGroup',
    'createBuffer',
    'createShaderModule',
    'createRenderPipelineAsync',
    'createComputePipelineAsync',
    'createCommandEncoder',
    'createSampler',
  ])
    N[k] = d[k].bind(d);
  const q = d.queue,
    wb = q.writeBuffer.bind(q);
  const X = (C = {
    d,
    N,
    wb,
    tex: [],
    groups: [],
    repl: new Map(),
    U: new Map(),
    adj: new Map(),
    hubs: new Set(),
    sp: [],
    over: false,
    rock: on('rock') && d.limits.maxUniformBufferBindingSize >= HUB + TAB,
    patched: 0,
  });
  if (X.rock)
    d.createShaderModule = (x) => {
      if (typeof x?.code === 'string' && x.code.includes('fhSM')) {
        let c = null;
        try {
          c = patchRock(x.code);
        } catch {}
        if (c == null) X.bad = 1;
        else if (c !== x.code) {
          X.patched++;
          x = { ...x, code: c };
        }
      }
      return N.createShaderModule(x);
    };
  d.createTexture = (x) => {
    if (!X.over && x) {
      const f = x.format,
        dep = (f === 'depth32float' || f === 'depth16unorm') && x.usage === 20,
        sky =
          (f === 'rgba16float' || f === 'rgb9e5ufloat') &&
          x.usage === 6 &&
          (x.mipLevelCount || 1) === 1 &&
          (x.dimension || '2d') === '2d';
      if (dep || sky) {
        const [w, h, l] = dim(x.size);
        if (dep ? w >= 2048 && w === h : l === 1 && w * h >= 1 << 20) {
          const t = N.createTexture(x);
          t.__bln = 1;
          X.tex.push(t);
          return t;
        }
      }
    }
    return N.createTexture(x);
  };
  const cache = on('cache');
  d.createBindGroup = (x) => {
    const E = x?.entries;
    if (
      cache &&
      E?.length === 4 &&
      E[2]?.resource?.buffer?.usage === 136 &&
      E[3]?.resource?.buffer?.size === 16 &&
      E[1]?.resource instanceof GPUTextureView
    ) {
      const g = N.createBindGroup(x);
      X.sp.push([
        g,
        { layout: x.layout, e: E.map((e) => (e.resource?.buffer ? { buffer: e.resource.buffer } : e.resource)) },
      ]);
      if (X.sp.length > 16) X.sp.splice(0, 8);
      return g;
    }
    if (X.tex.length && E) {
      let hit = false;
      for (const e of E)
        if (VIEW.has(e.resource)) {
          hit = true;
          break;
        }
      if (hit) {
        const rec = {
          label: x.label,
          layout: x.layout,
          entries: Array.from(E, (e) => ({
            binding: e.binding,
            resource: e.resource?.buffer ? { ...e.resource } : e.resource,
          })),
        };
        if (X.over) return N.createBindGroup(remap(X, rec));
        const g = N.createBindGroup(x);
        X.groups.push([g, rec]);
        return g;
      }
    }
    return N.createBindGroup(x);
  };
  const isHub = (b) => b && b.usage & 64 && (b.size === HUB || X.hubs.has(b));
  if (X.rock)
    d.createBuffer = (x) => {
      if (!X.over && x?.size === HUB && x.usage === 72 && !x.mappedAtCreation) {
        const b = N.createBuffer({ ...x, size: HUB + TAB });
        X.hubs.add(b);
        return b;
      }
      return N.createBuffer(x);
    };
  q.writeBuffer = (b, o, a, ...r) => {
    const f = X.adj.get(b);
    if (f && o === 0 && a instanceof Float32Array && r[0] === undefined) {
      const u = a.slice();
      f(u);
      return wb(b, 0, u);
    }
    if (!X.over && o === 0 && a instanceof Float32Array && r[0] === undefined && a.length <= HUB / 4 && isHub(b)) {
      const u = X.U.get(b) || new Float32Array(HUB / 4);
      u.set(a);
      X.U.set(b, u);
    }
    return wb(b, o, a, ...r);
  };
  const comp = (code) =>
    later(
      N.createComputePipelineAsync({
        layout: 'auto',
        compute: { module: N.createShaderModule({ code }), entryPoint: 'main' },
      }),
    );
  if (X.rock) {
    const m = N.createShaderModule({ code: COPY });
    X.op = comp(OCC);
    X.cp = later(
      N.createRenderPipelineAsync({
        layout: 'auto',
        vertex: { module: m, entryPoint: 'vs' },
        fragment: { module: m, entryPoint: 'fs', targets: [] },
        depthStencil: { format: 'depth16unorm', depthWriteEnabled: true, depthCompare: 'always' },
      }),
    );
  }
  if (on('sky')) X.skp = comp(SKY);
}
function attach(eng) {
  const X = C;
  if (!S.on || !X || X.d !== eng?.device) return;
  if (on('land')) landHook(X, eng);
}

const grp = (X, p, L) =>
  X.N.createBindGroup({
    layout: p.getBindGroupLayout(0),
    entries: L.map((resource, binding) => ({ binding, resource })),
  });
const buf = (X, a, usage) => {
  const b = X.N.createBuffer({ size: Math.max(16, a.byteLength), usage: usage | 8 });
  X.wb(b, 0, a);
  return b;
};
function swap(X, t, n) {
  X.repl.set(t, n);
  for (const [g, rec] of X.groups) if (holds(rec, t)) SUB.set(g, X.N.createBindGroup(remap(X, rec)));
  t.destroy();
}
function shrinkSky(X, pipe, src) {
  const keep = src.width <= 3072 ? 1 : 0,
    w = keep ? src.width : src.width >> 1,
    h = keep ? src.height : Math.round((src.height * 2) / 3),
    st = Math.ceil(w / 64) * 64;
  const t = X.N.createTexture({ size: [w, h], format: 'rgb9e5ufloat', usage: 6 });
  const out = X.N.createBuffer({ size: st * h * 4, usage: 132 }),
    ub = buf(X, new Uint32Array([w, h, st, keep]), 64);
  const e = X.N.createCommandEncoder(),
    c = e.beginComputePass();
  c.setPipeline(pipe);
  c.setBindGroup(
    0,
    grp(X, pipe, [
      cv0.call(src),
      { buffer: out },
      { buffer: ub },
      X.N.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat' }),
    ]),
  );
  c.dispatchWorkgroups(Math.ceil(w / 64), h);
  c.end();
  e.copyBufferToTexture({ buffer: out, bytesPerRow: st * 4 }, { texture: t }, [w, h]);
  X.d.queue.submit([e.finish()]);
  out.destroy();
  ub.destroy();
  return t;
}
async function atlas(X, src, hub) {
  const [op, cp] = await Promise.all([X.op, X.cp]),
    N = src.width,
    L = src.depthOrArrayLayers,
    n = 65536 * L * 4;
  const view = cv0.call(src, { dimension: '2d-array' }),
    o = X.N.createBuffer({ size: n, usage: 132 }),
    rb = X.N.createBuffer({ size: n, usage: 9 });
  let e = X.N.createCommandEncoder();
  const c = e.beginComputePass();
  c.setPipeline(op);
  c.setBindGroup(0, grp(X, op, [view, { buffer: o }]));
  c.dispatchWorkgroups(32, 32, L);
  c.end();
  e.copyBufferToBuffer(o, 0, rb, 0, n);
  X.d.queue.submit([e.finish()]);
  await rb.mapAsync(1);
  const occ = new Uint32Array(rb.getMappedRange().slice(0));
  rb.destroy();
  o.destroy();
  const A = layout(occ, L, N, Math.min(8192, X.d.limits.maxTextureDimension2D));
  if (!A || A.AW * A.AH * 2 > bytes(src) * 0.8) throw 'maps too full';
  const t = X.N.createTexture({ label: src.label, size: [A.AW, A.AH, 1], format: 'depth16unorm', usage: 20 });
  const qb = new ArrayBuffer(Math.max(1, A.Q.length) * 32),
    qf = new Float32Array(qb),
    qi = new Int32Array(qb);
  A.Q.forEach((q, i) => {
    qf.set(q.slice(0, 4), i * 8);
    qi.set(q.slice(4), i * 8 + 4);
  });
  const sb = buf(X, qb, 128);
  e = X.N.createCommandEncoder();
  const p = e.beginRenderPass({
    colorAttachments: [],
    depthStencilAttachment: { view: cv0.call(t), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
  });
  p.setPipeline(cp);
  p.setBindGroup(0, grp(X, cp, [view, { buffer: sb }]));
  p.draw(6, A.Q.length);
  p.end();
  X.d.queue.submit([e.finish()]);
  sb.destroy();
  X.wb(hub, HUB, new Float32Array([N / A.AW, N / A.AH, 1 / A.AW, 1 / A.AH]));
  X.wb(hub, HUB + 16, A.tab);
  return t;
}
function adjust(X, b, f) {
  X.adj.set(b, f);
  const u = X.U.get(b).slice();
  f(u);
  X.wb(b, 0, u);
}
function settleFlint(ctx) {
  const F = ctx.flint,
    H = F?.H,
    host = H?.host;
  if (!F) return {};
  if (!host?.batches) return null;
  if (!host.batches.length) return {};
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
  let drew = false;
  pass.drawIndexed = () => {
    drew = true;
  };
  for (const dr of L) for (const t of [0, 5, 8, 13, 17, 22, 27]) dr.draw(pass, { kind: 'main', t, planes: null });
  return drew ? { host } : null;
}

//
const LVS = '@vertex fn vs(@location(0) p: vec3f) -> LVO {';
const MS = [65, 33, 17, 9],
  cnt = (m) => m * m + 4 * (m - 1);
function gridOf(m) {
  const r = [];
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) r.push(i, j);
  for (let i = 0; i < m - 1; i++) r.push(i, 0);
  for (let j = 0; j < m - 1; j++) r.push(m - 1, j);
  for (let i = m - 1; i > 0; i--) r.push(i, m - 1);
  for (let j = m - 1; j > 0; j--) r.push(0, j);
  return r;
}
function packLand(V) {
  const nv = V.length / 3,
    G = MS.map(gridOf),
    at = new Map(),
    R = [],
    fr = Math.fround;
  for (let b = 0; b < nv;) {
    const x0 = V[b * 3],
      z0 = V[b * 3 + 2],
      s = fr(V[b * 3 + 3] - x0);
    const li = MS.findIndex(
      (m) => b + cnt(m) <= nv && V[(b + m) * 3] === x0 && V[(b + m) * 3 + 2] > z0 && V[(b + m - 1) * 3 + 2] === z0,
    );
    if (li < 0 || !(s > 0)) return null;
    const m = MS[li],
      n = cnt(m),
      g = G[li],
      e = (b + m * m - 1) * 3,
      x1 = V[e],
      z1 = V[e + 2],
      tol = s * 0.002;
    for (let k = 0; k < n; k++) {
      const o = (b + k) * 3;
      if (
        Math.abs(Math.min(fr(x0 + fr(g[k * 2] * s)), x1) - V[o]) > tol ||
        Math.abs(Math.min(fr(z0 + fr(g[k * 2 + 1] * s)), z1) - V[o + 2]) > tol
      )
        return null;
    }
    at.set(b, [R.length / 8, li, n]);
    R.push(x0, z0, x1, z1, s, 0, 0, 0);
    b += n;
  }
  return { at, R: new Float32Array(R), G };
}
function landHook(X, eng) {
  const mk = (a, u = 40) => {
    const b = X.N.createBuffer({ size: Math.max(16, a.byteLength), usage: u });
    X.wb(b, 0, a);
    return b;
  };
  X.landArm = (ctx) => {
    try {
      const o = ctx.buffer;
      if (typeof o !== 'function' || X.land) return;
      ctx.buffer = (a, u) => {
        ctx.buffer = o;
        return (u === 32 && X.landV(ctx, a)) || o(a, u);
      };
    } catch (e) {
      aside('land', e);
    }
  };
  X.landV = (ctx, V) => {
    try {
      const P = packLand(V);
      if (!P) {
        aside('land', 'mesh differs');
        return null;
      }
      const nv = V.length / 3,
        Y = new Float32Array(nv);
      for (let i = 0; i < nv; i++) Y[i] = V[i * 3 + 1];
      const off = [];
      let n = 0;
      for (const g of P.G) {
        off.push(n);
        n += g.length;
      }
      const A = new Float32Array(n);
      P.G.forEach((g, i) => A.set(g, off[i]));
      X.land = Object.assign(P, { ctx, Y, off, yb: mk(Y), gb: mk(A), rb: mk(P.R), live: false });
      return X.land.yb;
    } catch (e) {
      aside('land', e);
      X.land = null;
      return null;
    }
  };
  const undo = (P) => {
    const V = new Float32Array(P.Y.length * 3);
    for (const [b, [r, li, n]] of P.at) {
      const R = P.R.subarray(r * 8, r * 8 + 5),
        g = P.G[li];
      for (let k = 0; k < n; k++) {
        const o = (b + k) * 3;
        V[o] = Math.min(R[0] + g[k * 2] * R[4], R[2]);
        V[o + 1] = P.Y[b + k];
        V[o + 2] = Math.min(R[1] + g[k * 2 + 1] * R[4], R[3]);
      }
    }
    P.full = P.ctx.buffer(V, 32);
    P.yb.destroy();
    P.gb.destroy();
    P.rb.destroy();
    P.Y = null;
  };
  X.landD = (p, vb, b, n, c, f) => {
    const P = X.land;
    if (!P || P.yb !== vb) {
      p.setVertexBuffer(0, vb, b * 12, n);
      p.drawIndexed(c, 1, f);
      return;
    }
    if (!P.live) {
      if (!P.full) undo(P);
      p.setVertexBuffer(0, P.full, b * 12, n);
      p.drawIndexed(c, 1, f);
      return;
    }
    const q = P.at.get(b);
    p.setVertexBuffer(0, vb, b * 4, n / 3);
    p.setVertexBuffer(1, P.gb, P.off[q[1]] * 4);
    p.setVertexBuffer(2, P.rb, q[0] * 32, 32);
    p.drawIndexed(c, 1, f);
  };
  const add = eng.addDrawable;
  eng.addDrawable = function (desc, ...a) {
    const P = X.land;
    if (P && !P.live && !P.full && desc?.label === 'land') {
      const c = desc.code || '',
        vb = desc.vertexBuffers;
      if (
        c.split(LVS).length === 2 &&
        c.split('@vertex').length === 2 &&
        vb?.length === 1 &&
        vb[0].arrayStride === 12 &&
        !desc.castsStaticShadow &&
        !desc.castsDynamicShadow
      ) {
        const A = (l, o, f) => ({ shaderLocation: l, offset: o, format: f });
        desc = {
          ...desc,
          code: c.replace(
            LVS,
            '@vertex fn vs(@location(0) by: f32, @location(1) bi: vec2f, @location(2) bo: vec4f, @location(3) bs: f32) -> LVO { let bq = min(bo.xy + bi * bs, bo.zw); let p = vec3f(bq.x, by, bq.y);',
          ),
          vertexBuffers: [
            { arrayStride: 4, attributes: [A(0, 0, 'float32')] },
            { arrayStride: 8, attributes: [A(1, 0, 'float32x2')] },
            { arrayStride: 32, stepMode: 'instance', attributes: [A(2, 0, 'float32x4'), A(3, 16, 'float32')] },
          ],
        };
        P.live = true;
        saved('land', P.Y.length * 8 - P.gb.size - P.rb.size);
        P.Y = null;
      } else aside('land', 'shader differs');
    }
    return add.call(this, desc, ...a);
  };
}
const L1 = `const vb = ctx.buffer(V.subarray(0, nv * 3), 32),
    ib = ctx.buffer(new Uint32Array(idx), 16);`,
  L2 = `p.setVertexBuffer(0, vb, L_[2] * 12, L_[3]);
        p.drawIndexed(L_[1], 1, L_[0]);`;
const landEdit = (s) => {
  if (!on('land') || s.split(L1).length !== 2 || s.split(L2).length !== 2) return null;
  return s
    .replace(
      L1,
      ` __bln.landArm(ctx); const vb = ctx.buffer(V.subarray(0, nv * 3), 32),
    ib = ctx.buffer(new Uint32Array(idx), 16);`,
    )
    .replace(L2, ' __bln.landD(p , vb, L_[2]  , L_[3] , L_[1] , L_[0]);');
};

//
function cache(X, eng) {
  let done = null;
  const trim = () => {
    const G = eng.swift?.G;
    if (!G || G === done) return;
    done = G;
    const L = G.slots;
    if (!Array.isArray(L) || L.length !== 4 || L[3].busy || !L[3].c?.t || !L[3].d?.t || L[3].sp?.length !== 2) return;
    const s = L[3],
      R = s.sp.map((g) => X.sp.find((r) => r[0] === g)?.[1]);
    if (R.some((r) => !r || r.e[1] !== s.d.v || r.e[2].buffer !== G.zb)) {
      aside('cache', 'slots differ');
      return;
    }
    const d = eng.device,
      b = G.aw * G.ah * 12;
    L.pop();
    for (const t of [s.c.t, s.d.t]) {
      t.destroy();
      const i = G.all.indexOf(t);
      if (i >= 0) G.all.splice(i, 1);
    }
    for (const k of [...G.bgs.keys()]) if (k >> 3 === s.i || (k & 7) === s.i) G.bgs.delete(k);
    const mk = (format) => {
      const t = d.createTexture({ size: [G.aw, G.ah], format, usage: 23 });
      G.all.push(t);
      return { t, v: t.createView() };
    };
    L.find = function (f, ...a) {
      const r = Array.prototype.find.call(this, f, ...a);
      if (r || this.includes(s)) return r;
      s.c = mk('rgba16float');
      s.d = mk('depth32float');
      s.busy = false;
      s.sp = R.map((q) =>
        d.createBindGroup({
          layout: q.layout,
          entries: q.e.map((resource, binding) => ({ binding, resource: binding === 1 ? s.d.v : resource })),
        }),
      );
      this.push(s);
      delete this.find;
      S.stats.regrown = 1;
      return s;
    };
    if (!X.cached) {
      X.cached = 1;
      saved('cache', b);
    }
  };
  trim();
  const r = eng.render;
  eng.render = function (...a) {
    const o = r.apply(this, a);
    if (eng.swift?.G !== done)
      try {
        trim();
      } catch (e) {
        aside('cache', e);
      }
    return o;
  };
}

async function end(ctx, eng) {
  const X = C;
  if (!S.on || !X || X.d !== eng?.device || X.over) return;
  const t0 = performance.now();
  const live = (f) => X.tex.filter((t) => !DEAD.has(t) && f(t));
  const run = async (k, f) => {
    if (on(k))
      try {
        await f();
      } catch (e) {
        aside(k, e);
      }
  };
  let F = null;
  if (on('others') || on('rock'))
    try {
      F = settleFlint(ctx);
    } catch (e) {
      aside('flint', e);
    }
  const host = F?.host,
    hub = host?.ub && X.U.has(host.ub) ? host.ub : null;
  //
  const smOf = () => {
    const o = eng.smTex;
    if (!o) return null;
    if (!DEAD.has(o)) return X.tex.includes(o) ? o : null;
    return (
      live((t) => !t.label && t.format === 'depth16unorm' && t.width === o.width && t.depthOrArrayLayers === 2)[0] ||
      null
    );
  };
  const rockOf = (l) => live((t) => t.label === l)[0];
  const readers = (t) => {
    const o = [];
    for (const [, rec] of X.groups)
      for (const e of rec.entries) if (VIEW.get(e.resource)?.t === t) o.push([e.binding, rec]);
    return o;
  };
  const at = (rec, b) => rec.entries.find((e) => e.binding === b)?.resource?.buffer;

  await run('others', () => {
    const t = rockOf('flint-om');
    if (!t) return;
    const sm = smOf();
    if (!hub || !sm || sm.depthOrArrayLayers !== 2) throw 'flint not settled';
    if (readers(t).some(([b, rec]) => b !== 44 || at(rec, 40) !== hub)) throw 'unknown reader';
    saved('others', bytes(t));
    swap(X, t, sm);
    const k = 4096 / sm.width;
    adjust(X, hub, (u) => {
      u[72] = eng.sm[0].ts * k;
      u[73] = eng.sm[1].ts * k;
    });
  });
  await run('rock', async () => {
    const t = rockOf('flint-sm');
    if (!t) return;
    if (!hub || !X.hubs.has(hub)) throw 'flint not settled';
    if (X.bad || !X.patched) throw 'shader differs';
    if (t.width % 256 || t.depthOrArrayLayers > 2 || host.sm.some((s) => s && s.N !== t.width)) throw 'map differs';
    if (t.format !== 'depth16unorm' && !host.sm.every((s) => !s || s.range / 65535 < s.ts * 0.75))
      throw 'depth range too coarse';
    if (readers(t).some(([b, rec]) => b !== 41 || at(rec, 40) !== hub)) throw 'unknown reader';
    const n = await atlas(X, t, hub);
    saved('rock', bytes(t) - bytes(n));
    swap(X, t, n);
    host.trash?.push(n);
  });
  await run('sky', async () => {
    const t = eng.light?.sky;
    if (!t || !X.tex.includes(t)) throw 'no sky';
    const n = shrinkSky(X, await X.skp, t);
    saved('sky', bytes(t) - bytes(n));
    swap(X, t, n);
  });
  await run('cache', () => cache(X, eng));
  X.over = true;
  X.groups = [];
  X.U.clear();
  X.hubs.clear();
  X.tex = X.tex.filter((t) => X.repl.has(t));
  S.stats.endMs = Math.round(performance.now() - t0);
}

const FILES = !KEEP || KEEP.includes('land') ? { [LAND]: [landEdit] } : {};
S = register({
  name: 'lean',
  alias: '__bln',
  files: FILES,
  api: {
    landArm: (c) => C?.landArm?.(c),
    landD: (p, vb, b, n, c, f) => {
      if (C?.landD) C.landD(p, vb, b, n, c, f);
      else {
        p.setVertexBuffer(0, vb, b * 12, n);
        p.drawIndexed(c, 1, f);
      }
    },
    dev: (d) => {
      try {
        dev(d);
      } catch (x) {
        aside('dev', x);
      }
    },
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
        /^(flintRec|__forgeRec|__bm(Rec|Learn)|__(canopy|hidden)Probe|__brisk\w*(Rec|Probe|Check|Learn))$/.test(k) &&
        G[k]
      )
        throw 'recording';
    const k = q.get('brisk.lean.skip');
    try {
      skip = k ? new RegExp(k) : null;
    } catch {
      skip = null;
    }
    //
    if (G.__swiftRecPipes || G.__briskShaveOff) {
      if (!on('land')) throw 'recording';
      skip = /^(?!land$)/;
    }
    Object.assign(S.stats, { MB: 0, gpu: {} });
  },
});
export default S;
