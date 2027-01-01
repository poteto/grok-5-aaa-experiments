import { uniformBuffer, shader } from '../../engine/gpu.js';
import { COMMON_WGSL, SHADOW_PASS_WGSL } from '../../engine/common.js';
import { OPAQUE_TARGETS, DEPTH_STATE } from '../../engine/renderer.js';
import { FACE_WGSL } from './face_shader.js';

const DRAW = /* wgsl */ `
// ch: x pupil, y blinkR, z blinkL, w breath.  head: rest->world of the head.  eyeR/eyeL: rest->world of each eye.
struct DU { ch: vec4f, head: mat4x4f, eyeR: mat4x4f, eyeL: mat4x4f, misc: vec4f };
@group(2) @binding(0) var<storage, read> cur: array<vec4f>;
@group(2) @binding(1) var<storage, read> prv: array<vec4f>;
@group(2) @binding(2) var<storage, read> rest: array<vec4f>;
@group(2) @binding(3) var<storage, read> ex: array<vec4f>;
@group(2) @binding(4) var<uniform> D: DU;
struct VO {
  @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) rp: vec3f,
  @location(3) col: vec3f, @location(4) loc: vec3f, @location(5) @interpolate(flat) mat: f32,
  @location(6) vel: vec2f, @location(7) misc: vec3f,
};
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO {
  var o: VO; let k = i * 5u; let a = cur[k];
  o.wp = a.xyz; o.n = cur[k + 1u].xyz; o.rp = rest[k].xyz;
  o.col = mix(cur[k + 3u].xyz, cur[k + 4u].xyz, 0.65);
  o.mat = ex[i * 2u].x; o.loc = ex[i * 2u].yzw;
  o.misc = vec3f(a.w, ex[i * 2u + 1u].w, cur[k + 3u].w);
  o.pos = frame.viewProj * vec4f(a.xyz, 1.0);
  o.vel = velocityOf(frame.viewProjNJ * vec4f(a.xyz, 1.0), frame.prevViewProjNJ * vec4f(prv[k].xyz, 1.0));
  return o;
}
// foot: meters per pixel on the surface. locFoot: loc units per pixel.
struct Surf { wp: vec3f, n: vec3f, v: vec3f, l: vec3f, sun: vec3f, rp: vec3f, col: vec3f, loc: vec3f, mat: f32, len: f32, ao: f32, region: f32, foot: f32, locFoot: f32, px: vec2f };
struct Lit { amb: vec3f, dir: vec3f, n: vec3f, rough: f32, cls: f32 };
${FACE_WGSL}
@fragment fn fs(i: VO, @builtin(front_facing) ff: bool) -> GOut {
  var s: Surf;
  s.wp = i.wp; s.n = normalize(i.n); s.v = normalize(frame.camPos.xyz - i.wp); s.l = frame.sunDir.xyz;
  s.sun = frame.sunColor.rgb * sunShadow(i.wp, s.n, i.pos.xy);
  s.rp = i.rp; s.col = i.col; s.loc = i.loc; s.mat = i.mat; s.len = i.misc.x; s.ao = i.misc.y; s.region = i.misc.z; s.px = i.pos.xy;
  s.foot = length(fwidth(i.rp)); s.locFoot = length(fwidth(i.loc));
  var o: Lit;
  if (s.mat > 0.5 && s.mat < 7.5) { o = shadeFace(s); }
  else {
    let deep = mix(0.85, 0.6, smoothstep(0.004, 0.04, s.len)) * s.ao;
    let g = mix(0.85 + 0.3 * vnoise3(s.rp * 350.0), 1.0, smoothstep(0.001, 0.004, s.foot));
    let alb = s.col * g;
    o.amb = alb * skyIrradiance(s.n) * deep;
    o.dir = alb / PI * clamp((dot(s.n, s.l) + 0.2) / 1.2, 0.0, 1.0) * s.sun * deep;
    o.n = s.n; o.rough = 0.9; o.cls = select(2.0, 0.0, s.mat > 7.5);
  }
  let c = o.amb + o.dir;
  setAmbientFraction(o.amb, c);
  return gOut(c, i.vel, o.n, o.rough, o.cls);
}`;
const SHADOW = /* wgsl */ `
@group(2) @binding(0) var<storage, read> cur: array<vec4f>;
@vertex fn vss(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return shadowPass.viewProj * vec4f(cur[i * 5u].xyz, 1.0); }`;

export function createDraw(ctx, body, skel, gpu) {
  const r = ctx.renderer,
    dev = r.device;
  const vis = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const layout = dev.createBindGroupLayout({
    entries: [0, 1, 2, 3, 4].map((binding) => ({
      binding,
      visibility: vis,
      buffer: { type: binding < 4 ? 'read-only-storage' : 'uniform' },
    })),
  });
  const U = new Float32Array(56),
    ub = uniformBuffer(dev, U.byteLength);
  const bg = dev.createBindGroup({
    layout,
    entries: [gpu.buffer, gpu.prevBuffer, gpu.rest, gpu.extra, ub].map((buffer, binding) => ({
      binding,
      resource: { buffer },
    })),
  });
  const mod = shader(dev, (r.commonWGSL || COMMON_WGSL) + DRAW, 'foxDraw');
  const pipe = dev.createRenderPipeline({
    layout: r.pipelineLayout([layout]),
    vertex: { module: mod, entryPoint: 'vs' },
    fragment: { module: mod, entryPoint: 'fs', targets: OPAQUE_TARGETS },
    primitive: { cullMode: 'back' },
    depthStencil: DEPTH_STATE,
  });
  const spipe = dev.createRenderPipeline({
    layout: r.pipelineLayout([layout], true),
    vertex: { module: shader(dev, COMMON_WGSL + SHADOW_PASS_WGSL + SHADOW, 'foxShadow'), entryPoint: 'vss' },
    depthStencil: DEPTH_STATE,
  });
  const draw = (p) => {
    p.setBindGroup(2, bg);
    p.setIndexBuffer(gpu.indexBuffer, 'uint32');
    p.drawIndexed(body.indices.length);
  };
  const mat = (M, n) => M.subarray(skel.index[n] * 16, skel.index[n] * 16 + 16);
  return {
    update(M, ch) {
      U.set([ch.pupil, ch.blinkR, ch.blinkL, ch.breath], 0);
      U.set(mat(M, 'head'), 4);
      U.set(mat(M, 'eyeR'), 20);
      U.set(mat(M, 'eyeL'), 36);
      dev.queue.writeBuffer(ub, 0, U);
    },
    drawShadow(p) {
      p.setPipeline(spipe);
      draw(p);
    },
    drawOpaque(p) {
      p.setPipeline(pipe);
      p.setBindGroup(1, r.emptyBG);
      draw(p);
    },
  };
}
