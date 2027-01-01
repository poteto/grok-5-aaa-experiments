import { fullscreenPipeline, tex, mipGenerator } from '../../../../engine/gpu.js';
import { encode, decode, classOf } from '../skin/occl-shade.js';
import { KNOBS } from './ext.js';
import { ahead, take } from '../../../../fast/cpu/early.js';

export const TEX_N = 1024;
const RE = /fn\s+materialSurface\s*\(/;

export const LIB = /* wgsl */ `
struct FolF { T: vec3f, B: vec3f, dx: vec2f, dy: vec2f, fp: f32, mu: f32, mv: f32 };
var<private> folF: FolF;
var<private> folOccG: f32;
var<private> folWho: i32;
fn folFrame(si: SurfaceIn) -> FolF {
  var f: FolF; let d1 = dpdx(si.wp); let d2 = dpdy(si.wp); let u1 = dpdx(si.uv); let u2 = dpdy(si.uv); let n = si.n;
  f.dx = u1; f.dy = u2; f.fp = max(length(d1), length(d2));
  let a2 = cross(d2, n); let a1 = cross(n, d1); let sg = select(1.0, -1.0, dot(d1, a2) < 0.0);
  let t = (a2 * u1.x + a1 * u2.x) * sg; let b = (a2 * u1.y + a1 * u2.y) * sg;
  f.T = t * inverseSqrt(max(dot(t, t), 1e-30)); f.B = b * inverseSqrt(max(dot(b, b), 1e-30));
  let det = u1.x * u2.y - u2.x * u1.y; let id = select(0.0, 1.0 / det, abs(det) > 1e-14);
  f.mu = min(length((d1 * u2.y - d2 * u1.y) * id), 20.0); f.mv = min(length((d2 * u1.x - d1 * u2.x) * id), 20.0);
  return f;
}

fn folBump(n: vec3f, g: vec2f) -> vec3f {
  let v = folF.T * g.x + folF.B * g.y; return norm_safe(n - (v - n * dot(v, n)));
}
fn folLive(e: vec4f) -> bool {
  let mode = i32(floor(e.x + 0.005)); let cls = min(u32(max(e.z + 0.0001, 0.0)) >> 5u, 31u);
  let blade = mode == 1 || mode == 2 || (mode == 0 && !(cls - 4u < 4u && e.w < 0.47)) || (mode == 3 && (cls == 8u || cls == 21u) && e.w > 0.39);
  return blade && e.x - f32(mode) <= 0.94;
}
`;

const bitmap = (url) => take('fol:' + url.href, () => bitmap0(url));
export function aheadTextures(specs) {
  for (const s of specs)
    for (const f of [s.rgb, s.a])
      if (f) {
        const u = new URL(`../../../../assets/focus/foliage/${s.slot}/${f}`, import.meta.url);
        ahead('fol:' + u.href, () => bitmap0(u));
      }
}
async function bitmap0(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('missing ' + url.pathname);
  return createImageBitmap(await r.blob(), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
    resizeWidth: TEX_N,
    resizeHeight: TEX_N,
    resizeQuality: 'high',
  });
}

export async function loadTextures(d, r, specs) {
  const index = {};
  if (!specs.length) return index;
  const U = GPUTextureUsage,
    F = 'rgba8unorm',
    N = TEX_N,
    L = specs.length;
  const url = (s, f) => new URL(`../../../../assets/focus/foliage/${s.slot}/${f}`, import.meta.url);
  const imgs = await Promise.all(
    specs.map((s) => Promise.all([bitmap(url(s, s.rgb)), s.a ? bitmap(url(s, s.a)) : null])),
  );
  const arr = tex(d, N, N, F, U.RENDER_ATTACHMENT | U.TEXTURE_BINDING, {
    depth: L,
    mips: Math.log2(N) + 1,
    label: 'folTex',
  });
  const pipe = fullscreenPipeline(
    d,
    `
@group(0) @binding(0) var tc: texture_2d<f32>;
@group(0) @binding(1) var ta: texture_2d<f32>;
@group(0) @binding(2) var<uniform> K: vec4f;
@fragment fn fs(i: FSOut) -> @location(0) vec4f { let p = vec2i(i.pos.xy); var c = textureLoad(tc, p, 0).rgb;
  if (K.x > 0.5) { c = select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
  return vec4f(c, select(1.0, textureLoad(ta, p, 0).r, K.y > 0.5));
}`,
    F,
    { label: 'folPack' },
  );
  const tmp = [];
  const up = (b) => {
    const t = tex(d, N, N, F, U.TEXTURE_BINDING | U.COPY_DST | U.RENDER_ATTACHMENT);
    d.queue.copyExternalImageToTexture({ source: b }, { texture: t }, [N, N]);
    tmp.push(t);
    return t;
  };
  const e = d.createCommandEncoder();
  specs.forEach((s, i) => {
    const [cb, ab] = imgs[i],
      c = up(cb),
      a = ab ? up(ab) : c;
    const u = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    tmp.push(u);
    d.queue.writeBuffer(u, 0, new Float32Array([s.srgb ? 1 : 0, ab ? 1 : 0, 0, 0]));
    const bg = d.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: c.createView() },
        { binding: 1, resource: a.createView() },
        { binding: 2, resource: { buffer: u } },
      ],
    });
    const p = e.beginRenderPass({
      colorAttachments: [
        {
          view: arr.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1, mipLevelCount: 1 }),
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    });
    p.setPipeline(pipe);
    p.setBindGroup(0, bg);
    p.draw(3);
    p.end();
    index[s.slot + '/' + s.name] = i;
  });
  d.queue.submit([e.finish()]);
  mipGenerator(d)(arr, F, L);
  d.queue.onSubmittedWorkDone().then(() => {
    tmp.forEach((t) => t.destroy());
    imgs.flat().forEach((b) => b?.close());
  });
  r.setExt(32, arr.createView({ dimension: '2d-array' }));
  return index;
}

export function makeKnobs(d, r) {
  const v = new Float32Array(KNOBS * 4),
    buf = d.createBuffer({ size: v.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  r.setExt(33, { buffer: buf });
  return {
    v,
    base: {},
    flush() {
      d.queue.writeBuffer(buf, 0, v);
    },
    set(slot, i, x) {
      v[this.base[slot] * 4 + i] = x;
      this.flush();
    },
  };
}

export function bind(src, slot, K, T) {
  return (src || '').replace(/\bfolKnob\(/g, `folKnob_${slot}(`).replace(/\bFOLTEX_(\w+)/g, (m, n) => {
    const i = T[slot + '/' + n];
    if (i == null) throw new Error(`no texture ${n} in ${slot}`);
    return String(i);
  });
}

export function layer(m, layers) {
  if (!layers.length || !m?.wgsl || !RE.test(m.wgsl)) return m;
  const coded = m.wgsl.includes('var<private> folOccK');
  const inner = coded ? 'folOccBase' : 'materialSurface';
  let src = m.wgsl.replace(coded ? /fn\s+folOccBase\s*\(/ : RE, 'fn folPrev(');
  const knobs = [...new Map(layers.map((l) => [l.slot, l.kbase])).entries()]
    .map(([s, b]) => `fn folKnob_${s}(i: i32) -> vec4f { return folU[${b} + i]; }`)
    .join('\n');
  const pick = layers
    .map((l, i) => `if (${l.claim}) { folWho = ${i + 1}; return fol${l.id}Surface(si); }`)
    .join('\n  ');
  src += `\n${LIB}\n${knobs}\n${layers.map((l) => l.surface).join('\n')}
fn ${inner}(si: SurfaceIn) -> Surface {
  folF = folFrame(si); folOccG = ${coded ? 'folOccK * folKD().z' : '0.0'}; folWho = 0;
  let mode = i32(floor(si.extra.x + 0.005)); let cls = i32(min(u32(max(si.extra.z + 0.0001, 0.0)) >> 5u, 31u)); let live = folLive(si.extra);
  ${pick}
  return folPrev(si);
}
`;
  const out = { ...m, wgsl: src, noMerge: true };
  if (layers.some((l) => l.shade)) {
    const prev = m.shadeWgsl
      ? m.shadeWgsl.replace(/\bxShade\b/g, 'folPrevShade')
      : 'fn folPrevShade(si: SurfaceIn, s: Surface) -> vec3f { return shade(si, s); }';
    const occ = coded
      ? `fn folOccApply(lit: vec3f) -> vec3f { let u = folOccK * folKD().z; let ind = gInd; gInd = ind * exp(u);
  gAlb = vec4f(min(gAlb.rgb * exp(u * 0.5), vec3f(1.0)), gAlb.a);
  return max(lit - ind, vec3f(0.0)) * exp(u * 0.35) + gInd;
}`
      : 'fn folOccApply(lit: vec3f) -> vec3f { return lit; }';
    const raw = coded
      ? 'fn folPrevRaw(si: SurfaceIn, s: Surface) -> vec3f { return shade(si, s); }'
      : 'fn folPrevRaw(si: SurfaceIn, s: Surface) -> vec3f { return folPrevShade(si, s); }';
    out.shadeWgsl = `${prev}\n${occ}\n${raw}\n${layers
      .filter((l) => l.shade)
      .map((l) => l.shade.replace(/\bfolPrevShade\(/g, 'folPrevRaw('))
      .join('\n')}
fn xShade(si: SurfaceIn, s: Surface) -> vec3f {
  ${layers.map((l, i) => (l.shade ? `if (folWho == ${i + 1}) { let c = fol${l.id}Shade(si, s); return ${l.occ === false ? 'c' : 'folOccApply(c)'}; }` : '')).join('\n  ')}
  return folPrevShade(si, s);
}
`;
  }
  return out;
}

export function plainAll(fn) {
  return async (parts, ctx) => {
    const r = ctx?.engine?.occl?.resp?.get('leaf');
    if (!r || !r.wrap) return fn(parts, ctx);
    const R = r.R,
      N = 1024;
    const tabs = (r.folTabs ||= {
      dec: R.cls.map((c) => Float32Array.from({ length: N + 1 }, (_, i) => c.toC(c.fromU(decode(i / N))))),
      enc: R.cls.map((c) => Float32Array.from({ length: N + 1 }, (_, i) => encode(c.toU(c.log(i / N))))),
    });
    const conv = (g, T) => {
      const C = g.color.slice(),
        E = g.extra;
      for (let i = 0, n = C.length >> 2; i < n; i++) {
        const a = C[i * 4 + 3];
        C[i * 4 + 3] = T[classOf(E, i)][(Math.min(1, Math.max(0, a)) * N + 0.5) | 0];
      }
      return C;
    };
    const back = new Map(),
      fwd = new Map(),
      mine = new Map(),
      had = new Set(parts);
    const seen = parts.map((p) => {
      const g = p.geometry;
      if (!p.occlCoded || p.mat !== 'leaf' || p.material || !g?.color || !g.extra) return p;
      let C = fwd.get(g.color);
      if (!C) {
        C = conv(g, tabs.dec);
        fwd.set(g.color, C);
        back.set(C, g.color);
      }
      const q = { ...p, geometry: { ...g, color: C } };
      mine.set(q, p);
      return q;
    });
    const out = (await fn(seen, ctx)) || seen;
    const done = new Map();
    return out.map((p) => {
      if (mine.has(p)) return mine.get(p);
      if (had.has(p)) return p;
      const g = p.geometry;
      if (!g?.color) return p;
      if (back.has(g.color)) return { ...p, geometry: { ...g, color: back.get(g.color) } };
      if (p.mat === 'leaf' && !p.material && g.extra && !p.rig && !p.skin && !g.skin && !p.far) {
        let C = done.get(g.color);
        if (!C) done.set(g.color, (C = conv(g, tabs.enc)));
        return { ...p, geometry: { ...g, color: C }, occlCoded: 1 };
      }
      if (p.occlCoded) {
        const q = { ...p };
        delete q.occlCoded;
        return q;
      }
      return p;
    });
  };
}
