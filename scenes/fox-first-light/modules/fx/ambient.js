import { shader } from '../../engine/gpu.js';
import { HDR_FORMAT, VEL_FORMAT, DEPTH_FORMAT } from '../../engine/renderer.js';
import { FX_COMMON } from './common.js';

const WGSL =
  FX_COMMON +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> AU: array<vec4f, 6>;  // [0] wind xyz, t  [1] box size xyz, count  [2] density, glint, fall, seed  [3] box center xyz, ground y
// [4] fox head xyz, keep-out radius (0 = no fox)  [5] fox tail end xyz, focus distance
@group(2) @binding(1) var depthTex: texture_depth_2d;
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) col: vec4f, @location(2) wz: f32, @location(3) @interpolate(flat) vel: vec2f };
fn h3(i: u32) -> vec3f { return vec3f(hashUf(i * 3u + 1u), hashUf(i * 3u + 2u), hashUf(i * 3u + 3u)); }
// slow fall + wind drift + gentle sinusoidal wander (crystals flutter)
fn drift(t: f32, r1: vec3f) -> vec3f {
  let fall = AU[2].z * (0.6 + 0.8 * r1.x);
  let ph = r1.y * 6.283;
  var p = vec3f(AU[0].x, 0.0, AU[0].z) * t * (0.7 + 0.6 * r1.z);
  p.y -= fall * t;
  p.x += sin(t * (0.5 + r1.x) + ph) * 0.08;
  p.z += cos(t * (0.4 + r1.y) + ph * 1.3) * 0.08;
  p.y += sin(t * 0.7 + ph) * 0.03;
  return p;
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO;
  let corners = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
  let c = corners[vi];
  let t = AU[0].w;
  let box = AU[1].xyz;
  let seed = u32(AU[2].w);
  let r0 = h3(ii + seed * 7919u);
  let r1 = h3(ii * 3u + 101u + seed);
  let ph = r1.y * 6.283;
  let p = r0 * box + drift(t, r1);
  // wrap into the box centered on the focus point (world anchored lattice)
  let cam = frame.camPos.xyz;
  let ctr = AU[3].xyz;
  let rel = p - ctr;
  let wr = rel - box * floor(rel / box + 0.5);
  let wp = ctr + wr;
  let cv = frame.viewProj * vec4f(wp, 1.0);
  o.uv = c; o.col = vec4f(0.0); o.wz = cv.w; o.vel = vec2f(0.0);
  o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
  if (cv.w < 0.3) { return o; }
  // fade near the box boundary so wrapping never pops; fade very near the camera
  let edge = abs(wr) / (box * 0.5);
  let ef = 1.0 - smoothstep(0.6, 1.0, max(edge.x, max(edge.y, edge.z)));
  var nf = smoothstep(0.8, 2.6, cv.w) * smoothstep(AU[3].w, AU[3].w + 0.15, wp.y);
  // crystals between the camera and the focus plane are dimmed
  nf *= mix(0.5, 1.0, smoothstep(AU[5].w * 0.7, AU[5].w * 1.05, cv.w));
  // keep crystals off the fox's silhouette so none read as specks stuck on the coat
  if (AU[4].w > 0.0) {
    let fa = frame.viewProj * vec4f(AU[4].xyz, 1.0);
    let fb = frame.viewProj * vec4f(AU[5].xyz, 1.0);
    if (fa.w > 0.1 && fb.w > 0.1) {
      let asp = vec2f(frame.proj[1][1] / frame.proj[0][0], 1.0);
      let A = fa.xy / fa.w * asp; let B = fb.xy / fb.w * asp; let Q = cv.xy / cv.w * asp;
      let ab = B - A;
      let h = clamp(dot(Q - A, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
      let rr = AU[4].w * frame.proj[1][1] / mix(fa.w, fb.w, h);
      nf *= smoothstep(rr, rr * 1.5, length(Q - (A + ab * h)));
    }
  }
  if (nf * ef < 0.01) { return o; }
  // crystal facet: slowly tumbling plate; glints when the half vector aligns
  let L = frame.sunDir.xyz;
  let vd = normalize(wp - cam);
  let hv = normalize(L - vd);
  let ta = t * (0.3 + r1.z * 0.9) + ph;
  let fcn = normalize(vec3f(cos(ta) * 0.6 + (r1.x - 0.5), 0.8 + 0.4 * sin(ta * 0.7), sin(ta) * 0.6 + (r1.y - 0.5)));
  let fcn2 = select(fcn, -fcn, dot(fcn, hv) < 0.0);
  let al = max(dot(fcn2, hv), 0.0);
  let glint = pow(al, 300.0) * AU[2].y * 0.5 + pow(al, 40.0) * 0.06 * AU[2].y;
  let sh = sunShadowCheap(wp);
  let cs = dot(vd, L);
  let base = fxVaporPhase(cs, 0.8) * 2.0 + 0.05;
  let pxPerM = frame.proj[1][1] * frame.resolution.y * 0.5 / cv.w;
  let size = 0.0015 * (0.6 + 0.8 * r1.y);
  var rpx = clamp(size * pxPerM, 0.9, 2.0);
  let cov = min(1.0, (size * pxPerM) * (size * pxPerM) / (rpx * rpx) + 0.45);
  var col = frame.sunColor.rgb * sh * (base + glint) + fxAmbient(0.5) * 0.9;
  let fog = fxFog(wp);
  col = col * fog.a + fog.rgb;
  let a = ef * nf * cov * AU[2].x;
  // glints keep their energy even when sub-pixel
  o.col = vec4f(col * a, a * 0.6);
  let s = rpx * (1.0 + min(glint * sh, 3.0) * 0.2);
  o.pos = cv + vec4f(c * s * 2.0 / frame.resolution.xy * cv.w, 0.0, 0.0);
  let pwp = wp - (drift(t, r1) - drift(t - frame.misc.y, r1));
  o.vel = velocityOf(frame.viewProjNJ * vec4f(wp, 1.0), frame.prevViewProjNJ * vec4f(pwp, 1.0));
  return o;
}
// bright crystals write depth + velocity so TAA and DoF follow them instead of the background
struct DO { @location(0) v: vec2f };
@fragment fn fsDepth(i: VO) -> DO {
  let r = length(i.uv);
  let m = exp(-r * r * 4.0);
  if (fxLuma(i.col.rgb) * m < 0.04) { discard; }
  var o: DO; o.v = i.vel;
  return o;
}
struct FO { @location(0) c: vec4f, @location(1) v: vec2f };
@fragment fn fs(i: VO) -> FO {
  var o: FO;
  let r = length(i.uv);
  let sd = linearDepth(textureLoad(depthTex, vec2i(i.pos.xy), 0));
  if (sd < i.wz) { discard; }
  let m = exp(-r * r * 4.0);
  o.c = i.col * m;
  if (o.c.a < 0.0005 && fxLuma(o.c.rgb) < 0.002) { discard; }
  o.v = vec2f(0.0);
  return o;
}
`;

export function createAmbient(r, seed) {
  {
    const pre = shelf.take(r, 'ambient', seed);
    if (pre) return pre;
  }
  const device = r.device;
  const N = 600,
    DENSITY = 0.6,
    GLINT = 10.0,
    FALL = 0.12;
  const ubo = device.createBuffer({ size: 96, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const layout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
    ],
  });
  const mod = shader(device, r.commonWGSL + WGSL, 'fxAmbient');
  const pipe = device.createRenderPipeline({
    label: 'fxAmbient',
    layout: r.pipelineLayout([layout]),
    vertex: { module: mod, entryPoint: 'vs' },
    fragment: {
      module: mod,
      entryPoint: 'fs',
      targets: [
        {
          format: HDR_FORMAT,
          blend: {
            color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
            alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
          },
        },
        { format: VEL_FORMAT, writeMask: 0 },
      ],
    },
    depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: 'always' },
  });
  const dlayout = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }],
  });
  const dpipe = device.createRenderPipeline({
    label: 'fxAmbientDepth',
    layout: r.pipelineLayout([dlayout]),
    vertex: { module: mod, entryPoint: 'vs' },
    fragment: { module: mod, entryPoint: 'fsDepth', targets: [{ format: VEL_FORMAT }] },
    depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'greater' },
  });
  const dbg = device.createBindGroup({ layout: dlayout, entries: [{ binding: 0, resource: { buffer: ubo } }] });
  let bg = null,
    dv = null;
  const self = {
    update(t, wind, center, ext, groundY, head, tail, focus) {
      const s = Math.pow(2, Math.ceil(Math.log2(Math.max(ext, 1.5)) * 2) / 2);
      const box = [s * 2.4, s * 1.4, s * 2.4];
      const cy = Math.max(center[1], groundY + box[1] * 0.3);
      device.queue.writeBuffer(
        ubo,
        0,
        new Float32Array([
          wind[0],
          wind[1],
          wind[2],
          t,
          box[0],
          box[1],
          box[2],
          N,
          DENSITY,
          GLINT,
          FALL,
          seed % 1000,
          center[0],
          cy,
          center[2],
          groundY,
          ...(head ? [...head, 0.35, ...tail] : [0, 0, 0, 0, 0, 0, 0]),
          focus,
        ]),
      );
    },
    draw(pass) {
      if (dv !== r.views.depth) {
        dv = r.views.depth;
        bg = device.createBindGroup({
          layout,
          entries: [
            { binding: 0, resource: { buffer: ubo } },
            { binding: 1, resource: r.views.depth },
          ],
        });
      }
      pass.setPipeline(pipe);
      pass.setBindGroup(1, r.emptyBG);
      pass.setBindGroup(2, bg);
      pass.draw(6, N);
    },
    drawDepth(pass) {
      pass.setPipeline(dpipe);
      pass.setBindGroup(1, r.emptyBG);
      pass.setBindGroup(2, dbg);
      pass.draw(6, N);
    },
  };
  return self;
}

import { shelf } from '../../engine/compile.js';
