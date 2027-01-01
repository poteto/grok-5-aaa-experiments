import { buffer, tex } from '../../gpu.js';
import { COMMON_WGSL } from '../../shaders/common.js';
import { SURFACE_WGSL } from '../../shaders/surface.js';
import { DEFAULT_VERTEX } from '../../shaders/materials.js';
import { TARGETS } from '../../targets.js';
import { FORMAT, ID_FORMAT } from '../../perf/compact.js';
import { varyingExtra } from '../../perf/compact-pack.js';
import { strip, reachable, rewriteDerivatives } from './rewrite.js';
import { halfOn, halfVaryings } from '../../spd/halfvary.js';

const FMT = 'rgba32uint',
  MAXG = 15,
  MIN_TRIS = 60000;
const DIAG = 'diagnostic(off, derivative_uniformity);\n';
const EXTRA = { gVary: 'vary', gLight: 'light', gLight2: 'light2' };

const PACK = /* wgsl */ `
fn engOct(n: vec3f) -> u32 { var p = n.xy / max(abs(n.x) + abs(n.y) + abs(n.z), 1e-20);
  if (n.z < 0.0) {
    p = (1.0 - abs(p.yx)) * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0));
  }
  return pack2x16snorm(p);
}
fn engUnoct(u: u32) -> vec3f { let p = unpack2x16snorm(u); var n = vec3f(p, 1.0 - abs(p.x) - abs(p.y));
  let t = max(-n.z, 0.0); n = vec3f(n.xy + select(vec2f(t), vec2f(-t), n.xy >= vec2f(0.0)), n.z); return n;
}
fn engH(v: vec2f) -> u32 { return pack2x16float(clamp(v, vec2f(-60000.0), vec2f(60000.0))); }

fn engFix(v: vec2f) -> u32 {
  let q = min(vec2u(max(v, vec2f(0.0)) * 4096.0 + 0.5), vec2u(262143u, 16383u)); return q.x | (q.y << 18u);
}
fn engUnfix(w: u32) -> vec2f { return vec2f(f32(w & 262143u), f32(w >> 18u)) / 4096.0; }
`;

export function rasterCode(surf, ex = [], wide = ex.length > 0, full = false) {
  const head = surf.replace(/struct FOut[\s\S]*$/, '');
  const m = head.match(/@vertex\s+fn\s+vs\s*\(([\s\S]*?)\)\s*->\s*VOut\s*\{([\s\S]*?)\n\}/);
  if (!m) return null;
  const bare = m[1].replace(/@\w+\(\w+\)\s*/g, ''),
    args = bare
      .split(',')
      .map((a) => a.split(':')[0].trim())
      .filter(Boolean)
      .join(', ');
  const X = wide,
    e0 = ex[0] ? 'i.x0' : 'vec4f(0.0)',
    e1 = ex[1] ? 'i.x1' : 'vec4f(0.0)';
  return (
    COMMON_WGSL +
    head +
    PACK +
    /* wgsl */ `
struct EngV {
  @builtin(position) @invariant clip: vec4f, @location(0) n: vec3f, @location(1) uv: vec2f, @location(2) col: vec4f,
  @location(3) rest: vec3f, @location(4) mv: vec2f, @location(5) mx: f32, @location(6) @interpolate(flat) id: vec2u${ex.map((_, k) => `, @location(${7 + k}) x${k}: vec4f`).join('')}${full ? ', @location(7) x0: vec2f, @location(8) @interpolate(flat) c2: u32' : ''}
};
fn engBody(${bare}) -> VOut {${m[2]}
}
@vertex fn engVs(${m[1]}, @location(15) gid: u32) -> EngV {
  let b = engBody(${args}); var o: EngV;
  let h = instances[arrayLength(&instances) - 1u];
  let e = (pfzIn.t >> 16u) | ((pfzIn.n.y >> 24u) << 16u);
  o.clip = b.clip; o.n = b.n; o.uv = b.uv; o.col = b.col; o.rest = b.windw.xyz;
  let cur = b.clip.xy / max(b.clip.w, 1e-3) + F.jitter.xy;
  o.mv = (b.mv / max(b.windw.w, 1e-3) - cur) * vec2f(0.5, -0.5);
  let ch = u32(h.m1.z) & 3u; o.mx = b.extra[ch];
  o.id = vec2u((u32(h.m1.x) + e) | (ch << 23u) | (u32(h.m1.y) << 26u)${full ? ' | 0x40000000u' : ex.length ? '' : ' | select(0u, 0x80000000u, h.m1.w > 15.5)'}, gid);${ex.map((n, k) => ` o.x${k} = b.${n};`).join('')}${full ? ' let c2 = u32(h.m1.w); o.x0 = vec2f(b.extra[c2 & 3u], b.extra[(c2 >> 2u) & 3u]); o.c2 = c2;' : ''}
  return o;
}
struct EngO { @location(0) a: vec4u, @location(1) b: vec4u, @location(2) c: vec4u${X ? ', @location(3) d: vec4u' : ''} };
@fragment fn engFs(i: EngV, @builtin(front_facing) front: bool) -> EngO {
  let hp = F.invViewProj * vec4f(i.clip.xy * F.viewport.zw * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), i.clip.z, 1.0);
  let wp = hp.xyz / hp.w;
  let ux = dpdx(i.uv); let uy = dpdy(i.uv); let wx = dpdx(wp); let wy = dpdy(wp);
  var o: EngO;
  let ca = u32(saturate(i.col.a) * 4095.0 + 0.5);
  o.a = vec4u(i.id.x | select(0u, 1u << 25u, front), i.id.y | (ca << 20u), bitcast<u32>(i.clip.z), ${full ? 'i.c2' : ex.length ? 'engH(i.uv)' : 'select(engH(i.uv), engFix(i.uv), (i.id.x & 0x80000000u) != 0u)'});
  let c = vec3u(sqrt(saturate(i.col.rgb)) * vec3f(2047.0, 2047.0, 1023.0) + 0.5);
  let r = vec3u(clamp(i.rest * 2.0, vec3f(-1.0), vec3f(1.0)) * 511.0 + 512.5);
  o.b = vec4u(engOct(i.n), c.x | (c.y << 11u) | (c.z << 22u), r.x | (r.y << 10u) | (r.z << 20u), engH(i.mv));
  let g = cross(wx, wy); let gl = length(g);
  o.c = vec4u(engOct(select(vec3f(0.0, 0.0, 1.0), g / max(gl, 1e-30), gl > 1e-30)), bitcast<u32>(i.mx), engH(ux), engH(uy));
  ${full ? 'o.d = bitcast<vec4u>(vec4f(i.uv, i.x0));' : X ? `o.d = vec4u(engH(${e0}.xy), engH(${e0}.zw), engH(${e1}.xy), engH(${e1}.zw));` : ''}
  return o;
}
`
  );
}

const RESOLVE = (lp, ex) =>
  PACK +
  /* wgsl */ `
@group(2) @binding(0) var engA: texture_2d<u32>;
@group(2) @binding(1) var engB: texture_2d<u32>;
@group(2) @binding(2) var engC: texture_2d<u32>;
@group(2) @binding(3) var<storage, read> engTab: array<vec4f>;
@group(2) @binding(4) var engMask: texture_2d<f32>;
@group(2) @binding(5) var engD: texture_2d<u32>;
var<private> engDUX: vec2f; var<private> engDUY: vec2f; var<private> engDWX: vec3f; var<private> engDWY: vec3f;
var<private> engDLX: vec3f; var<private> engDLY: vec3f;
var<private> engMV: vec2f;
struct EngF { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) grp: u32 };
@vertex fn engFull(@builtin(vertex_index) i: u32, @builtin(instance_index) g: u32) -> EngF {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return EngF(vec4f(p * 2.0 - 1.0, 0.0, 1.0), g);
}
fn engAt(p: vec2f, z: f32) -> vec4f {
  return F.invViewProj * vec4f(p * F.viewport.zw * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), z, 1.0);
}

fn engHit(p: vec2f, r: vec3f, n: vec3f) -> vec3f {
  let h = engAt(p, 0.5); let d = h.xyz / h.w - F.camPos.xyz; let dn = dot(d, n); let t = dot(r, n);
  let s = t / select(dn, 1e-12, abs(dn) < 1e-12);
  return d * clamp(s, 0.0, 8.0 * length(r) / max(length(d), 1e-9));
}
@fragment fn fs(f: EngF) -> FOut {
  let pos = f.pos; let q = vec2i(pos.xy); let a = textureLoad(engA, q, 0);
  if (((a.x >> 26u) & 15u) != f.grp) { discard; }
  if (textureLoad(engMask, min(q, vec2i(textureDimensions(engMask)) - 1), 0).x > 0.5) { discard; }
  let b = textureLoad(engB, q, 0); let c = textureLoad(engC, q, 0);
  var i: VOut;
  let z = bitcast<f32>(a.z); let hp = engAt(pos.xy, z); let wp = hp.xyz / hp.w;
  i.clip = vec4f(pos.xy, z, hp.w); i.wp = wp;
  i.uv = unpack2x16float(a.w); i.n = engUnoct(b.x);
  let col = vec3f(f32(b.y & 2047u), f32((b.y >> 11u) & 2047u), f32(b.y >> 22u)) / vec3f(2047.0, 2047.0, 1023.0);
  i.col = vec4f(col * col, f32(a.y >> 20u) / 4095.0);
  i.windw = vec4f((vec3f(f32(b.z & 1023u), f32((b.z >> 10u) & 1023u), f32(b.z >> 20u)) - 512.0) / 1022.0, 1.0);
  engMV = unpack2x16float(b.w);
  i.extra = select(engTab[a.x & 0x7fffffu], vec4f(bitcast<f32>(c.y)), vec4u(0u, 1u, 2u, 3u) == vec4u((a.x >> 23u) & 3u));
  ${
    ex.length
      ? ''
      : `if ((a.x & 0x80000000u) != 0u) { i.uv = engUnfix(a.w); }
  if ((a.x & 0x40000000u) != 0u) {
    let dd = bitcast<vec4f>(textureLoad(engD, q, 0)); i.uv = dd.xy; i.extra[a.w & 3u] = dd.z;
    i.extra[(a.w >> 2u) & 3u] = dd.w;
  }`
  }
  let k = a.y & 0xfffffu;
  i.iparams = engTab[k];
  engDUX = unpack2x16float(c.z); engDUY = unpack2x16float(c.w);
  let gn = engUnoct(c.x); let r = wp - F.camPos.xyz;
  let q0 = floor(pos.xy * 0.5) * 2.0 + 0.5; let p0 = engHit(q0, r, gn);
  engDWX = engHit(q0 + vec2f(1.0, 0.0), r, gn) - p0; engDWY = engHit(q0 + vec2f(0.0, 1.0), r, gn) - p0;
  ${
    lp
      ? `let j = u32(engTab[0].x) + (k - 1u) * 3u; let m0 = engTab[j]; let m1 = engTab[j + 1u]; let m2 = engTab[j + 2u]; let rp = vec4f(wp + i.windw.xyz, 1.0);
  i.lp = vec3f(dot(m0, rp), dot(m1, rp), dot(m2, rp));
  engDLX = vec3f(dot(m0.xyz, engDWX), dot(m1.xyz, engDWX), dot(m2.xyz, engDWX)); engDLY = vec3f(dot(m0.xyz, engDWY), dot(m1.xyz, engDWY), dot(m2.xyz, engDWY));`
      : ''
  }
  ${ex.length ? 'let dd = textureLoad(engD, q, 0);' + ex.map((n, j) => ` i.${n} = vec4f(unpack2x16float(dd.${'xz'[j]}), unpack2x16float(dd.${'yw'[j]}));`).join('') : ''}
  return engShade(i, ((a.x >> 25u) & 1u) == 1u);
}
`;

const MARK2 = /* wgsl */ `
@group(0) @binding(0) var ids: texture_2d<u32>;
@group(0) @binding(1) var<storage, read_write> seen: array<u32>;
@group(0) @binding(2) var<uniform> M: vec4u;
@group(0) @binding(3) var att: texture_2d<u32>;
@compute @workgroup_size(8, 8) fn mark(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= textureDimensions(ids))) { return; }
  var id = textureLoad(att, g.xy, 0).y & 0xfffffu; if (id == 0u) { id = textureLoad(ids, g.xy, 0).x; }
  if (id != 0u && seen[id - 1u] != M.x) { seen[id - 1u] = M.x; } }
`;

const MASK = /* wgsl */ `
@group(0) @binding(0) var att: texture_2d<u32>;
@group(0) @binding(1) var dep: texture_depth_2d;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f { let q = vec2i(pos.xy); let a = textureLoad(att, q, 0);
  return vec4f(select(0.0, 1.0, a.x != 0u && textureLoad(dep, q, 0) > bitcast<f32>(a.z) * 1.000001));
}`;

const FS_HEAD = '@fragment fn fs(i: VOut, @builtin(front_facing) front: bool) -> FOut {';
const MV = '(i.mv / max(i.windw.w, 1e-3) - cur) * vec2f(0.5, -0.5)';
const SI = 'surfaceInAt(i, front, hp.xyz / hp.w)';

export function resolveCode(code) {
  const src = strip(code),
    k = src.indexOf(FS_HEAD);
  if (k < 0 || !src.includes(MV, k) || !src.includes(SI, k)) return null;
  const { F, seen } = reachable(src, ['fs']);
  const fsF = F.get('fs'),
    tail = src.slice(fsF.o, fsF.c).replace(SI, '');
  if (/\bi\.(?!(clip|mv|windw)\b)\w+/.test(tail) || /\b(surfaceInAt|makeSurfaceIn)\b/.test(tail)) return null;
  let used = tail;
  for (const n of seen) {
    const f = F.get(n);
    if (n !== 'fs' && n !== 'surfaceInAt') used += '\n' + src.slice(f.start, f.c + 1);
  }
  if (/\b(instances|discard|makeSurfaceIn|surfaceInAt)\b/.test(used)) return null;
  const ex = Object.keys(EXTRA)
    .filter((n) => new RegExp(`\\b${n}\\b`).test(used))
    .map((n) => EXTRA[n]);
  if (ex.length > 2) return null;
  const lp = /\.lp\b/.test(used);
  const body = rewriteDerivatives(src, seen)
    .replace(FS_HEAD, 'fn engShade(i: VOut, front: bool) -> FOut {')
    .replace(MV, 'engMV');
  return { code: DIAG + body + RESOLVE(lp, ex), lp, ex };
}

const enabled = (r) =>
  !!(r.opts.tune?.defer ?? 1) &&
  (r.samples || 1) === 1 &&
  r.opts.prepass !== false &&
  r.device.limits.maxColorAttachmentBytesPerSample >= 48;
const states = new WeakMap();
const cullOf = (m) => m.cull || (m.doubleSided || m.kind === 'foliage' ? 'none' : 'back');

function compile(r, desc, kind = 'Render', alt) {
  const job = { pipe: null };
  let q = r.device[`create${kind}PipelineAsync`](desc);
  if (alt) q = q.catch(() => r.device[`create${kind}PipelineAsync`](alt()));
  const p = q.then(
    (x) => {
      job.pipe = x;
    },
    async (e) => {
      job.failed = String(e?.message || e);
      if (r.opts.tune?.defer === 2) {
        const i = await (desc.vertex || desc.compute).module.getCompilationInfo();
        console.warn('deferred foliage:', job.failed, i.messages.map((m) => m.message).join('; '));
      }
    },
  );
  r.pipeLoader?._track?.(p);
  return job;
}
function state(r) {
  const d = r.device;
  let S = states.get(d);
  if (S) return S;
  states.set(d, (S = { L: {}, raster: {}, n: 0 }));
  S.ML = d.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 4, texture: { sampleType: 'uint' } },
      { binding: 1, visibility: 4, buffer: { type: 'storage' } },
      { binding: 2, visibility: 4, buffer: {} },
      { binding: 3, visibility: 4, texture: { sampleType: 'uint' } },
    ],
  });
  S.mark = compile(
    r,
    {
      label: 'eng-defer-mark',
      layout: d.createPipelineLayout({ bindGroupLayouts: [S.ML] }),
      compute: { module: d.createShaderModule({ code: MARK2 }), entryPoint: 'mark' },
    },
    'Compute',
  );
  S.KL = d.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 2, texture: { sampleType: 'uint' } },
      { binding: 1, visibility: 2, texture: { sampleType: 'depth' } },
    ],
  });
  const mm = d.createShaderModule({ code: MASK });
  S.mask = compile(r, {
    label: 'eng-defer-mask',
    layout: d.createPipelineLayout({ bindGroupLayouts: [S.KL] }),
    vertex: { module: mm, entryPoint: 'vs' },
    fragment: { module: mm, entryPoint: 'fs', targets: [{ format: 'r8unorm' }] },
  });
  return S;
}
function layout(r, S, x = 1) {
  const d = r.device;
  return (S.L[x] ||= (() => {
    const t = (binding) => ({ binding, visibility: 2, texture: { sampleType: 'uint' } });
    const L = d.createBindGroupLayout({
      entries: [
        t(0),
        t(1),
        t(2),
        { binding: 3, visibility: 2, buffer: { type: 'read-only-storage' } },
        { binding: 4, visibility: 2, texture: {} },
        ...(x ? [t(5)] : []),
      ],
    });
    return { L, P: d.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, r.matLayout, L] }) };
  })());
}
function raster(r, S, ex, cullMode, cut, wide = ex.length > 0, full = false) {
  const key = [ex.join(), cullMode, cut, wide, full].join('|');
  if (S.raster[key]) return S.raster[key];
  const d = r.device,
    code = rasterCode(
      FORMAT.patch(SURFACE_WGSL).replace('//__MATERIAL__', () => DEFAULT_VERTEX),
      ex,
      wide,
      full,
    );
  if (!code) return (S.raster[key] = [{}, {}]);
  const half = halfOn(r) ? halfVaryings(code) : code;
  let plain;
  const module = d.createShaderModule({ code: half, label: 'eng-defer-raster' }),
    L = (r.mainLayout ||= d.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, r.matLayout, r.instLayout] }));
  const desc = (module, inst) => ({
    label: 'eng-defer-raster',
    layout: L,
    vertex: {
      module,
      entryPoint: 'engVs',
      buffers: [
        ...FORMAT.buffers,
        {
          arrayStride: 4,
          stepMode: inst ? 'instance' : 'vertex',
          attributes: [{ shaderLocation: 15, offset: 0, format: 'uint32' }],
        },
      ],
    },
    fragment: { module, entryPoint: 'engFs', targets: Array(wide ? 4 : 3).fill({ format: FMT }) },
    primitive: { cullMode },
    depthStencil: { format: 'depth32float', depthWriteEnabled: !cut, depthCompare: cut ? 'equal' : 'greater' },
  });
  return (S.raster[key] = [0, 1].map((inst) =>
    compile(
      r,
      desc(module, inst),
      'Render',
      half !== code ? () => desc((plain ||= d.createShaderModule({ code, label: 'eng-defer-raster' })), inst) : null,
    ),
  ));
}

export function offerDeferred(r, pl, m) {
  if (
    (pl.vfmt !== ID_FORMAT && pl.vfmt !== FORMAT) ||
    !pl.translucent ||
    (pl.cutout && (m.cutoutPrepass === false || r.opts.tune?.cutpre === 0)) ||
    m.vertexWgsl ||
    m.depthWrite ||
    m.defer === false ||
    !enabled(r)
  )
    return;
  try {
    let code = COMMON_WGSL + SURFACE_WGSL.replace('//__MATERIAL__', () => r._srcOf(m));
    if (m.shadeWgsl)
      code = code
        .replace('struct FOut', () => m.shadeWgsl + '\nstruct FOut')
        .replace('let c = shade(si, s);', 'let c = xShade(si, s);');
    const R = resolveCode(code);
    if (!R || (R.ex.length && r.device.limits.maxColorAttachmentBytesPerSample < 64)) return;
    const S = state(r);
    const cm = cullOf(m),
      cut = !!pl.cutout,
      same = (S.same ||= new Map()).get(cm + R.code);
    if (same) {
      pl.eng = same;
      return;
    }
    if (S.n >= 8) return;
    S.n++;
    const module = r.device.createShaderModule({ code: R.code, label: 'eng-defer' });
    pl.eng = {
      lp: R.lp,
      ex: R.ex,
      cm,
      cut,
      raster: raster(r, S, R.ex, cm, cut),
      job: compile(r, {
        label: 'eng-defer',
        layout: layout(r, S).P,
        vertex: { module, entryPoint: 'engFull' },
        fragment: { module, entryPoint: 'fs', targets: TARGETS.map((format) => ({ format })) },
        depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'always' },
      }),
    };
    S.same.set(cm + R.code, pl.eng);
    (S.all ||= []).push(pl.eng);
    if (R.ex.length) widen(r, S);
    else if (S.wide) pl.eng.wide = raster(r, S, [], cm, cut, true);
  } catch (e) {
    pl.eng = null;
  }
}

function widen(r, S) {
  if (S.wide) return;
  S.wide = true;
  for (const p of S.all) if (!p.ex.length) p.wide = raster(r, S, [], p.cm, p.cut, true);
}

function needs(o, fix = true) {
  const P = o.pl.eng,
    g = o.geometry,
    T = new Float32Array(o.vtail.buffer, o.vtail.byteOffset, o.vtail.length);
  let ch = [T[T.length - 13]],
    full = !uvFits(g.uv);
  if (o.pl.vfmt !== ID_FORMAT) {
    const mask = varyingExtra(g.extra, g.index);
    ch = [0, 1, 2, 3].filter((k) => mask & (1 << k));
    if (!ch.length) ch = [0];
    if (ch.length > 1) full = true;
  }
  if (ch.length > 3 || (full && P.ex.length)) return null;
  if (full && fix && ch.length === 1 && uvFixed(g.uv)) return { ch: ch[0], c2: 16, full: false, fix: true };
  return { ch: ch[0], c2: (ch[1] ?? ch[0]) | ((ch[2] ?? ch[0]) << 2), full };
}

export function noteDeferred(r, o) {
  const P = o.pl.eng;
  if (!P || !o.vtail) return;
  try {
    const n = (o.engNeed = needs(o, !!(r.opts.tune?.hrfol_uv ?? 1)));
    if (n?.full && r.device.limits.maxColorAttachmentBytesPerSample >= 64) {
      const S = state(r);
      P.full ||= raster(r, S, [], P.cm, P.cut, true, true);
      widen(r, S);
    }
  } catch (e) {
    o.engNeed = null;
  }
}

const uvFixed = (T) => {
  for (let i = 0; i < T.length; i += 2)
    if (!(T[i] >= 0 && T[i] < 63.99 && T[i + 1] >= 0 && T[i + 1] < 3.99)) return false;
  return true;
};
const uvFits = (T) => {
  if (!T) return true;
  for (let i = 0; i < T.length; i++) if (Math.abs(T[i]) >= 4) return false;
  return true;
};
const matKey = (m) =>
  (m.params ? Array.from(m.params).join() : '') + '|' + (m.params2 ? Array.from(m.params2).join() : '');
function inverse(M, q, out, o) {
  const a = M[q],
    b = M[q + 1],
    c = M[q + 2],
    d = M[q + 4],
    e = M[q + 5],
    f = M[q + 6],
    g = M[q + 8],
    h = M[q + 9],
    i = M[q + 10];
  const A = e * i - f * h,
    B = f * g - d * i,
    C = d * h - e * g,
    s = 1 / (a * A + b * B + c * C || 1);
  const R = [
    A * s,
    (c * h - b * i) * s,
    (b * f - c * e) * s,
    B * s,
    (a * i - c * g) * s,
    (c * d - a * f) * s,
    C * s,
    (b * g - a * h) * s,
    (a * e - b * d) * s,
  ];
  for (let r = 0; r < 3; r++) {
    out[o + r * 4] = R[r * 3];
    out[o + r * 4 + 1] = R[r * 3 + 1];
    out[o + r * 4 + 2] = R[r * 3 + 2];
    out[o + r * 4 + 3] = -(R[r * 3] * M[q + 3] + R[r * 3 + 1] * M[q + 7] + R[r * 3 + 2] * M[q + 11]);
  }
}

export function attachDeferred(G, first) {
  const r = G.r,
    d = G.d,
    S = states.get(d);
  if (!S || !S.mark.pipe || !S.mask.pipe || G.nC >= 0xfffff) return null;
  const groups = [];
  const ready = (j) => !!j && j.every((x) => x.pipe);
  for (const o of G.objs) {
    const P = o.pl.eng,
      m = o.material,
      N = o.engNeed;
    if (!N || !P?.job.pipe || !ready(N.full ? P.full : P.raster) || (P.cut && !o.pl.pre?.cut)) continue;
    const key = matKey(m);
    let g = groups.find((x) => x.P === P && x.key === key && x.m.tex0 === m.tex0 && x.m.tex1 === m.tex1);
    if (!g) groups.push((g = { pl: o.pl, P, key, m, objs: [], tris: 0 }));
    g.objs.push(o);
    g.tris += (o.indexCount / 3) * o.instCount;
  }
  groups.sort((a, b) => b.tris - a.tris);
  if (!groups.length) return null;
  let live = groups.filter((g) => g.tris >= MIN_TRIS).slice(0, MAXG);
  if (!live.length) return null;
  const wide = live.some((g) => g.P.ex.length || g.objs.some((o) => o.engNeed.full));
  for (const g of live) g.raster = wide && !g.P.ex.length ? g.P.wide : g.P.raster;
  live = live.filter((g) => ready(g.raster));
  if (!live.length) return null;
  const lp = live.some((g) => g.P.lp),
    NT = wide ? 4 : 3,
    inv = G.nC + 1;
  let n = inv + (lp ? G.nC * 3 : 0);
  const spans = [];
  live.forEach((g, gi) => {
    g.id = gi + 1;
    for (const o of g.objs) {
      const T = new Float32Array(o.vtail.buffer, o.vtail.byteOffset, o.vtail.length),
        len = T.length / 4,
        s = len - T[T.length - 14];
      spans.push([o, g, T, s, len - 4 - s, n]);
      n += len - 4 - s;
    }
  });
  if (n >= 0x7fffff) return null;
  const tab = new Float32Array(n * 4);
  tab[0] = inv;
  for (const [o, g, T, s, cnt, at] of spans) {
    tab.set(T.subarray(s * 4, (s + cnt) * 4), at * 4);
    const [c0, cn] = first.get(o),
      multi = o.instCount > 1,
      i0 = (inv + c0 * 3) * 4;
    for (let c = 0; c < cn; c++) {
      const q = (multi ? c : 0) * 16,
        w = (c0 + c + 1) * 4;
      for (let j = 0; j < 4; j++) tab[w + j] = o.instData[q + 12 + j];
      if (g.P.lp) {
        if (multi || !c) inverse(o.instData, q, tab, i0 + c * 12);
        else tab.copyWithin(i0 + c * 12, i0, i0 + 12);
      }
    }
    const N = o.engNeed,
      hdr = new Float32Array([at, g.id, N.ch, N.c2]),
      rp = N.full ? g.P.full : g.raster;
    d.queue.writeBuffer(o.instBuf, (o.instCount * 16 + o.vtail.length - 12) * 4, hdr);
    for (const D of o.gdraws) {
      if (D.inst) d.queue.writeBuffer(G.dst, (D.base + D.size - 12) * 4, hdr);
      D.eng = rp[D.inst ? 1 : 0].pipe;
      D.engCut = g.P.cut;
    }
  }
  const tb = G._own(buffer(d, tab, GPUBufferUsage.STORAGE, 'eng-defer')),
    none = tex(d, 1, 1, 'r8unorm', GPUTextureUsage.TEXTURE_BINDING),
    L = layout(r, S).L,
    noneD = tex(d, 1, 1, FMT, GPUTextureUsage.TEXTURE_BINDING);
  const draws = G.draws.filter((D) => D.eng).sort((a, b) => a.engCut - b.engCut);
  const X = {
    live,
    texs: [],
    on: true,
    count: spans.length,
    bytes: tab.byteLength,
    resize() {
      if (X.texs[0] && X.texs[0].width === r.w && X.texs[0].height === r.h && X.idv === G.idv && X.dview === r.dview)
        return;
      for (const t of X.texs) t.destroy();
      const U = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
      X.texs = Array.from({ length: NT }, () => tex(d, r.w, r.h, FMT, U, { label: 'eng-defer' }));
      X.views = X.texs.map((t) => t.createView());
      X.idv = G.idv;
      X.dview = r.dview;
      X.att = X.views.map((view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }));
      const mkbg = (m) =>
        d.createBindGroup({
          layout: L,
          entries: [0, 1, 2]
            .map((binding) => ({ binding, resource: X.views[binding] }))
            .concat(
              [
                { binding: 3, resource: { buffer: tb } },
                { binding: 4, resource: m },
              ],
              [{ binding: 5, resource: X.views[3] || noneD.createView() }],
            ),
        });
      const mt = tex(d, r.w, r.h, 'r8unorm', U, { label: 'eng-defer-mask' });
      X.texs.push(mt);
      X.mv = mt.createView();
      X.bg0 = mkbg(none.createView());
      X.bg1 = mkbg(X.mv);
      X.bg = X.bg0;
      X.kbg = d.createBindGroup({
        layout: S.KL,
        entries: [
          { binding: 0, resource: X.views[0] },
          { binding: 1, resource: r.dview },
        ],
      });
      X.mbg = d.createBindGroup({
        layout: S.ML,
        entries: [
          { binding: 0, resource: G.idv },
          { binding: 1, resource: { buffer: G.seen } },
          { binding: 2, resource: { buffer: G.mub } },
          { binding: 3, resource: X.views[0] },
        ],
      });
    },
    raster(enc) {
      X.resize();
      X.bg = X.bg0;
      const p = enc.beginRenderPass({
        colorAttachments: X.att,
        depthStencilAttachment: { view: r.dview, depthLoadOp: 'load', depthStoreOp: 'store' },
      });
      p.setBindGroup(0, r.frameBG);
      let last = null,
        lp0 = null;
      for (const D of draws) {
        const o = D.o;
        if (o.gframe !== G.frame) continue;
        if (D.eng !== lp0) {
          p.setPipeline(D.eng);
          lp0 = D.eng;
        }
        if (o !== last) {
          p.setBindGroup(1, o.matBG);
          p.setVertexBuffer(0, o.vb);
          last = o;
        }
        if (D.inst) p.setVertexBuffer(1, G.dst, (G.idBase + D.base / 16) * 4);
        else p.setVertexBuffer(1, o.gidb);
        G._draw(p, D);
      }
      p.end();
    },
    cover(enc) {
      const p = enc.beginRenderPass({ colorAttachments: [{ view: X.mv, loadOp: 'clear', storeOp: 'store' }] });
      p.setPipeline(S.mask.pipe);
      p.setBindGroup(0, X.kbg);
      p.draw(3);
      p.end();
      X.bg = X.bg1;
    },
    mark(enc) {
      const q = enc.beginComputePass();
      q.setPipeline(S.mark.pipe);
      q.setBindGroup(0, X.mbg);
      q.dispatchWorkgroups(Math.ceil(r.w / 8), Math.ceil(r.h / 8));
      q.end();
    },
    resolve(p) {
      p.setBindGroup(0, r.frameBG);
      p.setBindGroup(2, X.bg);
      for (const g of live) {
        p.setPipeline(g.P.job.pipe);
        p.setBindGroup(1, g.objs[0].matBG);
        p.draw(3, 1, 0, g.id);
      }
    },
    dispose() {
      for (const t of X.texs) t.destroy();
      X.texs = [];
      none.destroy();
      noneD.destroy();
    },
  };
  return X;
}
