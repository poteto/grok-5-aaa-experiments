//
const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nm = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((v) => v / l);
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const NC = 3;

export function cascade(dir, center, half, N, depthR) {
  const f = dir.map((v) => -v),
    r = nm(cr(f, Math.abs(f[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0])),
    u = cr(r, f);
  const texel = (2 * half) / N;
  //
  const sx = Math.round(dot(r, center) / texel) * texel - dot(r, center),
    sy = Math.round(dot(u, center) / texel) * texel - dot(u, center);
  const c = center.map((v, k) => v + r[k] * sx + u[k] * sy),
    eye = c.map((v, k) => v + (dir[k] * depthR) / 2);
  const vp = new Float32Array(16),
    sm = new Float32Array(16);
  for (let k = 0; k < 3; k++) {
    vp[k * 4] = r[k] / half;
    vp[k * 4 + 1] = u[k] / half;
    vp[k * 4 + 2] = f[k] / depthR;
    sm[k * 4] = (0.5 * r[k]) / half;
    sm[k * 4 + 1] = (-0.5 * u[k]) / half;
    sm[k * 4 + 2] = f[k] / depthR;
  }
  vp[15] = 1;
  sm[15] = 1;
  sm[12] = 0.5 - (0.5 * dot(r, eye)) / half;
  sm[13] = 0.5 + (0.5 * dot(u, eye)) / half;
  sm[14] = -dot(f, eye) / depthR - texel / depthR;
  return { vp, sm, eye, texel, half, center: c, basis: { r, u, f }, depthR };
}

export async function createShadows(device, ctx, sets, { N = 2048, depthR = 20000, moving = true } = {}) {
  const layers = sets.length * NC + 1;
  const tex = device.createTexture({
    size: [N, N, layers],
    format: 'depth32float',
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
  });
  const view = tex.createView({ dimension: '2d-array' }),
    smp = device.createSampler({ magFilter: 'linear', minFilter: 'linear', compare: 'less-equal' });
  const lv = (i) => tex.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 });
  const args = (c, v, which) => ({
    view: v,
    viewProj: c.vp,
    origin: c.eye,
    which,
    compare: 'less',
    texel: c.texel,
    clear: true,
    size: N,
    ...(which === 'static' ? { cut: 5 } : {}),
    half: c.half,
    depth: c.depthR,
    basis: c.basis,
  });
  const out = [];
  for (const [i, s] of sets.entries()) {
    const C = s.windows.slice(0, NC).map((w) => cascade(s.dir, w.center, w.half, N, depthR)); //
    while (C.length < NC) C.unshift(C[0]);
    const d = new Float32Array(16 * 4 + 8);
    for (let k = 0; k < NC; k++) {
      if ((k === 0 || C[k] !== C[k - 1]) && s.lit !== false)
        await ctx.bakeCasters({ ...args(C[k], lv(i * NC + k), 'static'), shotIndex: s.shot });
      else if (s.lit === false) {
        const e = device.createCommandEncoder();
        e.beginRenderPass({
          colorAttachments: [],
          depthStencilAttachment: {
            view: lv(i * NC + k),
            depthClearValue: 1,
            depthLoadOp: 'clear',
            depthStoreOp: 'store',
          },
        }).end();
        device.queue.submit([e.finish()]);
      }
      const src = C.indexOf(C[k]);
      d.set(C[k].sm, k * 16);
      d[64 + k] = C[k].texel;
      d[68 + k] = i * NC + src;
    }
    const M = moving && s.lit !== false ? cascade(s.dir, s.moving.center, s.moving.half, N, depthR) : null;
    if (M) {
      d.set(M.sm, 48);
      d[67] = M.texel;
      d[71] = layers - 1;
    }
    const buf = device.createBuffer({ size: d.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(buf, 0, d);
    out.push({ buf, M });
  }
  const mv = lv(layers - 1);
  return {
    view,
    smp,
    sets: out,
    tex,
    prepare(enc, i, frame) {
      const M = out[i].M;
      if (M) ctx.renderCasters(enc, args(M, mv, 'moving'));
    },
    dispose() {
      tex.destroy();
      out.forEach((o) => o.buf.destroy());
    },
  };
}

export const shadowCode = (N, b) => /* wgsl */ `
struct LtSh { m: array<mat4x4f, 4>, texel: vec4f, layer: vec4f }
@group(0) @binding(${b}) var<uniform> ltSh: LtSh;
@group(0) @binding(${b + 1}) var ltShT: texture_depth_2d_array;
@group(0) @binding(${b + 2}) var ltShS: sampler_comparison;
fn ltIn(q: vec3f) -> bool { return all(q > vec3f(0.004)) && all(q < vec3f(0.996)); }
fn ltPen(k: i32, p: vec3f) -> f32 {
  let m = ltSh.m[k]; let texel = ltSh.texel[k]; let layer = i32(ltSh.layer[k]); let q = (m * vec4f(p, 1.0)).xyz;
  let depthR = 1.0 / length(vec3f(m[0].z, m[1].z, m[2].z));
  //                                                        
  var a4 = 0.0; let sp = 2.2 / ${N}.0;
  a4 += textureSampleCompareLevel(ltShT, ltShS, q.xy + vec2f(sp, sp * 0.5), layer, q.z); a4 += textureSampleCompareLevel(ltShT, ltShS, q.xy - vec2f(sp, sp * 0.5), layer, q.z);
  a4 += textureSampleCompareLevel(ltShT, ltShS, q.xy + vec2f(-sp * 0.5, sp), layer, q.z); a4 += textureSampleCompareLevel(ltShT, ltShS, q.xy - vec2f(-sp * 0.5, sp), layer, q.z);
  if (a4 <= 0.0 || a4 >= 4.0) { return a4 * 0.25; }
  var zb = 0.0; var nb = 0.0;
  for (var i = 0; i < 4; i++) { let a = f32(i) * 2.4; let o = vec2f(cos(a), sin(a)) * 2.5 * sqrt((f32(i) + 0.5) / 4.0);
    let z = textureLoad(ltShT, clamp(vec2i(q.xy * ${N}.0 + o), vec2i(0), vec2i(${N - 1})), layer, 0); if (z < q.z) { zb += z; nb += 1.0; } }
  //                                                                                    
  let rad = select(1.1, clamp((q.z - zb / max(nb, 1.0)) * depthR * 0.0047 / texel, 1.0, 3.0), nb > 0.0);
  var acc = 0.0;
  for (var i = 0; i < 8; i++) { let a = f32(i) * 2.39996 + 0.7; let r = sqrt((f32(i) + 0.5) / 8.0) * rad;
    acc += textureSampleCompareLevel(ltShT, ltShS, q.xy + vec2f(cos(a), sin(a)) * r / ${N}.0, layer, q.z - max(r - 1.2, 0.0) * texel * 3.0 / depthR); }
  return acc / 8.0;
}
fn ltPick(wp: vec3f, off: vec3f) -> i32 {
  if (ltIn((ltSh.m[2] * vec4f(wp + off * ltSh.texel[2], 1.0)).xyz)) { return 2; }
  if (ltIn((ltSh.m[1] * vec4f(wp + off * ltSh.texel[1], 1.0)).xyz)) { return 1; }
  if (ltIn((ltSh.m[0] * vec4f(wp + off * ltSh.texel[0], 1.0)).xyz)) { return 0; }
  return -1;
}
fn hostSun1(wp: vec3f, n: vec3f) -> f32 {
  let k = ltPick(wp, n * 2.0); if (k < 0) { return 1.0; }
  let q = (ltSh.m[k] * vec4f(wp + n * 2.0 * ltSh.texel[k], 1.0)).xyz; return textureSampleCompareLevel(ltShT, ltShS, q.xy, i32(ltSh.layer[k]), q.z);
}
fn hostSun(wp: vec3f, n: vec3f) -> f32 {
  let L = ltU.sun.xyz; let sl = 1.0 + 2.5 * (1.0 - clamp(dot(n, L), 0.0, 1.0)); let off = n * 1.6 * (0.6 + 0.4 * sl) + L * sl;
  let k = ltPick(wp, off); var st = 1.0;
  if (k >= 0) { st = ltPen(k, wp + off * ltSh.texel[k]); }
  if (ltSh.texel.w > 0.0 && st > 0.0) { let p = wp + (n * 2.0 + L) * ltSh.texel.w; if (ltIn((ltSh.m[3] * vec4f(p, 1.0)).xyz)) { st = min(st, ltPen(3, p)); } }
  return st;
}`;
