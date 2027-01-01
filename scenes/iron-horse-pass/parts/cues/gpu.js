import { moveAt } from '../../core/eng/open-spread-cull.js';
export function group(ctx, res) {
  const d = ctx.device,
    vis = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const bgl = d.createBindGroupLayout({
    entries: res.map((r, binding) => ({ binding, visibility: vis, buffer: r.u ? {} : { type: 'read-only-storage' } })),
  });
  const bg = d.createBindGroup({
    layout: bgl,
    entries: res.map((r, binding) => ({ binding, resource: { buffer: r.u || r.s } })),
  });
  RES.set(bg, res);
  return { bindGroupLayout: bgl, bindGroup: bg };
}
const RES = new WeakMap();
export const resOf = (bg) => RES.get(bg);
export function buf(ctx, data, usage) {
  const b = ctx.device.createBuffer({
    size: Math.max(16, Math.ceil(data.byteLength / 16) * 16),
    usage: usage | GPUBufferUsage.COPY_DST,
  });
  ctx.device.queue.writeBuffer(b, 0, data.buffer, data.byteOffset, data.byteLength);
  return b;
}
export const ubuf = (ctx, a) => buf(ctx, a, GPUBufferUsage.UNIFORM);
export const sbuf = (ctx, a) => buf(ctx, a, GPUBufferUsage.STORAGE);
export function culler(list) {
  return (fr) => {
    const pl = fr?.views?.[0]?.planes;
    for (const [dr, B, on] of list)
      if (dr && !dr.error)
        dr.hidden =
          !on() ||
          (!!pl &&
            !B.some((s) => {
              const o = moveAt(s[0], s[1], s[2]);
              return pl.every(
                (p) => p[0] * (s[0] + o[0]) + p[1] * (s[1] + o[1]) + p[2] * (s[2] + o[2]) + p[3] > -s[3] * 1.5,
              );
            }));
  };
}
export const COMMON = `
fn cqCorner(vi: u32) -> vec2f { var C = array<vec2f, 6>(vec2f(-1,-1), vec2f(1,-1), vec2f(1,1), vec2f(-1,-1), vec2f(1,1), vec2f(-1,1)); return C[vi % 6u]; }
fn cqH(n: u32) -> u32 { var x = n * 747796405u + 2891336453u; x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u; return (x >> 22u) ^ x; }
fn cqR(n: u32) -> f32 { return f32(cqH(n) & 0xffffffu) / 16777216.0; }
fn cqR3(n: u32) -> vec3f { return vec3f(cqR(n * 3u + 1u), cqR(n * 3u + 2u), cqR(n * 3u + 3u)); }
// metres per pixel at distance-like clip w
fn cqPx(w: f32) -> f32 { let m = frame.viewProj; let fs = length(vec3f(m[0].y, m[1].y, m[2].y)); return max(w, 0.1) * 2.0 / (fs * frame.res.y); }
fn cqFog(p: vec3f) -> vec4f { let dv = p - frame.camPos.xyz; let t = max(length(dv), 1e-3); let d = dv / t; return fogInt(frame.camPos.xyz, d, t, 2, 0.5); }
// light leaving a cloud of droplets: sky fill plus sun, with a forward lobe
fn cqSun(c: f32) -> f32 { return mix(hg(c, -0.25), hg(c, 0.6), 0.6) * 12.566; }
fn cqWhite(k: f32) -> vec3f { let e = frame.sunE.rgb; return mix(vec3f(lum(e)), e, k); }
// share of a feature of size s (m) kept when a pixel covers px (m): gone before it drops under 2 px
fn cqLod(s: f32, px: f32) -> f32 { return smoothstep(2.0, 3.5, s / px); }
fn cqH2(c: vec2f) -> vec3f { return hash33(vec3f(c, 7.31)); }
`;
