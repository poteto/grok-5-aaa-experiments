import { fullscreenPipeline, tex, mipGenerator } from '../../../engine/gpu.js';

import { ahead, take } from '../../../fast/cpu/early.js';

export const WEAR_N = 1024;
export const f4 = (v) => (+v).toFixed(4);

const bitmap = (file) => take('wear:' + file, () => bitmap0(file));
export function aheadWear(specs) {
  for (const s of specs) for (const f of [s.h, s.m]) if (f) ahead('wear:' + f, () => bitmap0(f));
}
async function bitmap0(file) {
  const r = await fetch(new URL(`../../../assets/focus/surfaces/${file}`, import.meta.url));
  if (!r.ok) throw new Error('missing ' + file);
  return createImageBitmap(await r.blob(), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
    resizeWidth: WEAR_N,
    resizeHeight: WEAR_N,
    resizeQuality: 'high',
  });
}

export async function loadWear(d, r, specs) {
  const index = {};
  if (!specs.length) return index;
  const U = GPUTextureUsage,
    F = 'rgba8unorm',
    N = WEAR_N,
    L = specs.length * 2;
  const imgs = await Promise.all(specs.map((s) => Promise.all([bitmap(s.h), s.m ? bitmap(s.m) : null])));
  const arr = tex(d, N, N, F, U.RENDER_ATTACHMENT | U.TEXTURE_BINDING, {
    depth: L,
    mips: Math.log2(N) + 1,
    label: 'wear',
  });
  const pipe = fullscreenPipeline(
    d,
    `
@group(0) @binding(0) var th: texture_2d<f32>; @group(0) @binding(1) var tm: texture_2d<f32>; @group(0) @binding(2) var<uniform> K: vec4f;
fn H(p: vec2i) -> f32 { return textureLoad(th, (p + ${N}) % ${N}, 0).r; }
struct O { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn fs(i: FSOut) -> O { let p = vec2i(i.pos.xy); let h = H(p);
  let gx = (H(p + vec2i(1, 0)) - H(p - vec2i(1, 0))) * 0.25 + (H(p + vec2i(1, 1)) + H(p + vec2i(1, -1)) - H(p + vec2i(-1, 1)) - H(p + vec2i(-1, -1))) * 0.125;
  let gy = (H(p + vec2i(0, 1)) - H(p - vec2i(0, 1))) * 0.25 + (H(p + vec2i(1, 1)) + H(p + vec2i(-1, 1)) - H(p + vec2i(1, -1)) - H(p + vec2i(-1, -1))) * 0.125;
  var occ = 0.0;
  for (var r = 0; r < 3; r++) { let R = 2.5 * pow(2.6, f32(r)); for (var k = 0; k < 8; k++) {
    let an = (f32(k) + 0.5 * f32(r)) * 0.7853982; let q = vec2i(round(vec2f(cos(an), sin(an)) * R));
    let dh = H(p + q) - h; occ += (max(dh, 0.0) + min(dh, 0.0) * 0.35) / (1.0 + f32(r) * 0.8); } }
  var o: O; o.a = vec4f(clamp(vec2f(gx, gy) * K.x, vec2f(-1.0), vec2f(1.0)) * 0.5 + 0.5, h, clamp(0.62 - occ * 0.125 * K.y, 0.0, 1.0));
  o.b = vec4f(mix(vec3f(0.5), textureLoad(tm, p, 0).rgb, K.z), 0.5); return o; }`,
    [F, F],
    { label: 'wearPack' },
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
    const [hb, mb] = imgs[i],
      a = up(hb),
      b = mb ? up(mb) : a;
    const u = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    tmp.push(u);
    d.queue.writeBuffer(u, 0, new Float32Array([s.gain ?? 6, s.cav ?? 1.6, mb ? 1 : 0, 0]));
    const bg = d.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: a.createView() },
        { binding: 1, resource: b.createView() },
        { binding: 2, resource: { buffer: u } },
      ],
    });
    const p = e.beginRenderPass({
      colorAttachments: [0, 1].map((k) => ({
        view: arr.createView({ dimension: '2d', baseArrayLayer: i * 2 + k, arrayLayerCount: 1, mipLevelCount: 1 }),
        loadOp: 'clear',
        storeOp: 'store',
      })),
    });
    p.setPipeline(pipe);
    p.setBindGroup(0, bg);
    p.draw(3);
    p.end();
    index[s.name] = i * 2;
  });
  d.queue.submit([e.finish()]);
  mipGenerator(d)(arr, F, L);
  d.queue.onSubmittedWorkDone().then(() => {
    tmp.forEach((t) => t.destroy());
    imgs.flat().forEach((b) => b?.close());
  });
  r.setExt(35, arr.createView({ dimension: '2d-array' }));
  return index;
}

export const WLIB = /* wgsl */ `
struct SrfF { T: vec3f, B: vec3f, uv: vec2f, dx: vec2f, dy: vec2f, fp: f32 };
//
fn srfFrame(wp: vec3f, n: vec3f, q: vec2f) -> SrfF {
  var f: SrfF; let d1 = dpdx(wp); let d2 = dpdy(wp); let u1 = dpdx(q); let u2 = dpdy(q);
  f.uv = q; f.dx = u1; f.dy = u2; f.fp = max(length(d1), length(d2));
  let a2 = cross(d2, n); let a1 = cross(n, d1); let sg = select(1.0, -1.0, dot(d1, a2) < 0.0);
  let t = (a2 * u1.x + a1 * u2.x) * sg; let b = (a2 * u1.y + a1 * u2.y) * sg; let lt = length(t); let lb = length(b);
  f.T = select(vec3f(0.0), t / max(lt, 1e-30), lt > 1e-20); f.B = select(vec3f(0.0), b / max(lb, 1e-30), lb > 1e-20); return f;
}
//
fn srfWorld(wp: vec3f, n: vec3f) -> SrfF {
  let a = abs(n); var f: SrfF;
  if (a.y > a.x && a.y > a.z) { f.T = vec3f(1, 0, 0); f.B = vec3f(0, 0, 1); } else if (a.x > a.z) { f.T = vec3f(0, 0, 1); f.B = vec3f(0, 1, 0); } else { f.T = vec3f(1, 0, 0); f.B = vec3f(0, 1, 0); }
  let d1 = dpdx(wp); let d2 = dpdy(wp);
  f.uv = vec2f(dot(wp, f.T), dot(wp, f.B)); f.dx = vec2f(dot(d1, f.T), dot(d1, f.B)); f.dy = vec2f(dot(d2, f.T), dot(d2, f.B)); f.fp = max(length(d1), length(d2)); return f;
}
//
fn srfMesh(si: SurfaceIn) -> SrfF {
  let f = srfFrame(si.wp, si.n, si.uv); let w = srfWorld(si.wp, si.n);
  let ratio = (length(f.dx) + length(f.dy)) / max(length(w.dx) + length(w.dy), 1e-9);
  if (f.fp > 0.0 && (ratio > 4.0 || ratio < 0.25)) { return w; } return f;
}
fn srfH(f: SrfF, layer: i32, size: f32, off: vec2f) -> vec4f { return srfAt(f.uv / size + off, layer, f.dx / size, f.dy / size); }
fn srfM(f: SrfF, layer: i32, size: f32, off: vec2f) -> vec4f { return srfAt(f.uv / size + off, layer + 1, f.dx / size, f.dy / size); }
fn srfBump(n: vec3f, f: SrfF, h: vec4f, k: f32) -> vec3f { let g = (h.xy - 0.5) * 2.0 * k; let v = f.T * g.x + f.B * g.y; return norm_safe(n - (v - n * dot(v, n))); }
//
fn srfShadow(f: SrfF, n: vec3f, layer: i32, size: f32, off: vec2f, h: f32, depth: f32) -> f32 {
  let L = F.sunDir.xyz; let nl = dot(n, L); if (nl < 0.03) { return 0.0; }
  let l2 = vec2f(dot(L, f.T), dot(L, f.B)); let lod = log2(max(f.fp / size * 1024.0, 1.0));
  var occ = 0.0;
  for (var i = 1; i <= 5; i++) { let rise = f32(i) / 5.0 * 0.8; let run = rise * depth / max(nl, 0.15);
    let hs = srfLod(f.uv / size + off + l2 * run / size, layer, lod).z; occ = max(occ, saturate((hs - h - rise) * 6.0)); }
  return occ;
}
fn srfTag(s: ptr<function, Surface>, shadow: f32, ind: f32, sp: f32) { (*s).aux = vec4f(shadow, ind, sp, 2.0); }
`;

export function wrap(m, body, help = '', name = 'srf') {
  if (!m?.wgsl || !/fn materialSurface\s*\(/.test(m.wgsl)) return m;
  const prev = `${name}Prev` + (m.srfN = (m.srfN || 0) + 1);
  const src = m.wgsl.replace(/fn materialSurface\s*\(/, `fn ${prev}(`);
  return {
    ...m,
    wgsl:
      src +
      (src.includes('struct SrfF ') ? '' : WLIB) +
      help +
      `\nfn materialSurface(si: SurfaceIn) -> Surface { var s = ${prev}(si);\n${body}\nreturn s; }\n`,
  };
}

export function splice(m, anchor, code, help = '') {
  if (!m?.wgsl || !m.wgsl.includes(anchor)) return m;
  return {
    ...m,
    wgsl: m.wgsl.replace(anchor, () => code + '\n  ' + anchor) + (m.wgsl.includes('struct SrfF ') ? '' : WLIB) + help,
  };
}
export function swap(m, from, to) {
  if (!m?.wgsl || !m.wgsl.includes(from)) return m;
  return { ...m, wgsl: m.wgsl.replace(from, () => to) };
}
