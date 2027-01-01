import { shader } from '../../engine/gpu.js';
import { HDR_FORMAT, VEL_FORMAT, DEPTH_FORMAT } from '../../engine/renderer.js';
import { FX_COMMON } from './common.js';

export const PART_FLOATS = 20;

const COMMON =
  FX_COMMON +
  /* wgsl */ `
struct Part { p0: vec4f, v0: vec4f, a: vec4f, land: vec4f, b: vec4f };
// p0.xyz start, p0.w t0 | v0.xyz, v0.w drag k | a: size, kind, seed, landTime | land.xyz landed pos, land.w life | b: spin xyz / glint axis, w glint phase
@group(2) @binding(0) var<storage, read> parts: array<Part>;
@group(2) @binding(1) var<uniform> PU: array<vec4f, 2>;   // [0] wind xyz, time  [1] misc

fn partPos(P: Part, t: f32) -> vec3f {
  let k = P.v0.w;
  let w = PU[0].xyz;
  let tv = vec3f(w.x, w.y - 9.81 / k, w.z);
  let e = exp(-k * t);
  return P.p0.xyz + tv * t + (P.v0.xyz - tv) * (1.0 - e) / k;
}
fn partVel(P: Part, t: f32) -> vec3f {
  let k = P.v0.w;
  let tv = vec3f(PU[0].x, PU[0].y - 9.81 / k, PU[0].z);
  return tv + (P.v0.xyz - tv) * exp(-k * t);
}
`;

const GRAIN =
  COMMON +
  /* wgsl */ `
@group(2) @binding(2) var depthTex: texture_depth_2d;
struct VO {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) col: vec4f,
  @location(2) @interpolate(flat) vel: vec2f,
  @location(3) wz: f32,
  @location(4) @interpolate(flat) fl: vec4f,   // kind, seed, spin angle, detail 0..1
  @location(5) @interpolate(flat) ax: vec2f,   // sprite x axis in screen space
  @location(6) @interpolate(flat) sun: vec4f,  // clump: sun light rgb, forward-scatter rim
  @location(7) @interpolate(flat) lv: vec3f,   // sun direction in view space
  @location(8) @interpolate(flat) fog: vec4f,
};
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO;
  let P = parts[ii];
  o.fl = vec4f(0.0); o.ax = vec2f(1.0, 0.0); o.sun = vec4f(0.0); o.lv = vec3f(0.0, 1.0, 0.0); o.fog = vec4f(0.0, 0.0, 0.0, 1.0);
  let t = PU[0].w - P.p0.w;
  let corners = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
  let c = corners[vi];
  o.pos = vec4f(2.0, 2.0, 0.0, 1.0); o.uv = c; o.col = vec4f(0.0); o.vel = vec2f(0.0); o.wz = 0.0;
  if (t < 0.0 || t > P.land.w) { return o; }
  let tl = P.a.w;
  // kinds offset by 4 are fine, loose snow shed from fur or kicked up at takeoff
  let loose = P.a.y > 3.5;
  // kinds offset by 8 are snow shed in the shake: finer specks and a wider spread of tone and opacity
  let fine = P.a.y > 7.5;
  let kind = P.a.y - select(select(0.0, 4.0, loose), 8.0, fine);
  let clump = kind > 0.5 && kind < 1.5;
  let fleck = kind > 1.5;
  var p: vec3f; var v: vec3f;
  var fade = 1.0;
  if (t < tl) { p = partPos(P, t); v = partVel(P, t); }
  else { p = partPos(P, tl); p.y = P.land.y; v = vec3f(0.0); fade = 1.0 - smoothstep(0.0, select(0.3, 0.5, clump), t - tl); }
  fade *= smoothstep(0.0, 0.012, t) * (1.0 - smoothstep(P.land.w * 0.7, P.land.w, t));
  var size = P.a.x;
  let lf = t / P.land.w;
  if (fleck) {
    // powder fleck: a loose cluster of grains that spreads and thins as it flies
    size *= 0.6 + 0.9 * sqrt(lf);
    fade = smoothstep(0.0, 0.02, t) * (1.0 - smoothstep(0.3, 1.0, lf)) * 0.75;
  }
  if (clump) { size *= 1.4; p.y += P.a.x * 0.5; }
  let wp = p;
  let cv = frame.viewProj * vec4f(wp, 1.0);
  if (cv.w < 0.05) { return o; }
  // screen-space motion stretch over a short shutter, capped so fast grains stay specks
  let pv = frame.prevViewProjNJ * vec4f(wp - v * (1.0 / 150.0), 1.0);
  let cvn = frame.viewProjNJ * vec4f(wp, 1.0);
  var mv = (cvn.xy / cvn.w - pv.xy / pv.w) * frame.resolution.xy * 0.5;
  let dist = cv.w;
  let pxPerM = frame.proj[1][1] * frame.resolution.y * 0.5 / dist;
  var rpx = size * pxPerM;
  let minPx = 0.8;
  var energy = 1.0;
  if (rpx < minPx) { energy = (rpx * rpx) / (minPx * minPx); rpx = minPx; }
  energy = max(energy, 0.35);
  let ml = length(mv);
  var dir = vec2f(1.0, 0.0);
  if (ml > 1e-3) { dir = mv / ml; }
  let stretch = min(ml * (0.3 + 0.6 * P.a.z), select(select(select(5.0, 3.0, fleck), 2.5, clump), 1.2, loose));
  let along = c.x * (rpx + stretch * 0.5);
  let across = c.y * rpx;
  let perp = vec2f(-dir.y, dir.x);
  let offPx = dir * along + perp * across;
  o.pos = cv + vec4f(offPx * 2.0 / frame.resolution.xy * cv.w, 0.0, 0.0);
  o.uv = c;
  o.ax = dir;
  o.fl = vec4f(select(kind, 3.0, fine && fleck), P.a.z, P.a.z * 6.283 + min(t, tl) * P.b.x * 6.0, smoothstep(2.0, 6.0, rpx));
  let vd = normalize(wp - frame.camPos.xyz);
  let L = frame.sunDir.xyz;
  let cs = dot(vd, L);
  let ph = fxVaporPhase(cs, 0.75);
  let vary = fract(P.b.w * 7.0);
  let fog = fxFog(wp);
  var col: vec3f;
  if (clump) {
    // loose snow: light diffuses through the lump; shaded per pixel below
    let sh = 0.2 + 0.7 * fxShadowSoft(wp, 0.04);
    o.sun = vec4f(frame.sunColor.rgb * sh * (ph * 0.8 + 0.12), smoothstep(0.2, 0.95, cs));
    o.lv = (frame.view * vec4f(L, 0.0)).xyz;
    o.fog = fog;
    col = (frame.sunColor.rgb * sh * (ph * 0.8 + 0.1) + fxAmbient(0.4) * 2.0) * (0.92 + 0.16 * vary);
  } else if (fleck) {
    let sh = 0.1 + 0.8 * sunShadowCheap(wp);
    col = frame.sunColor.rgb * sh * (ph * 2.2 + 0.1) + fxAmbient(0.3) * (1.3 + 0.6 * vary);
    col = col * fog.a + fog.rgb;
  } else {
    let sh = sunShadowCheap(wp);
    // facet normal tumbles with time; glint when it bisects sun and view
    let ga = P.b.w + t * (2.0 + P.a.z * 6.0);
    let fcn = normalize(vec3f(sin(ga) * cos(P.b.x), P.b.y, sin(ga) * sin(P.b.x) + 0.3 * cos(ga * 0.7)));
    let hv = normalize(L - vd);
    let spec = pow(max(dot(fcn, hv), 0.0), 600.0) * 60.0 + pow(max(dot(fcn, hv), 0.0), 60.0) * 0.6;
    col = frame.sunColor.rgb * sh * (ph * 2.2 + spec * 0.2 + 0.1) + fxAmbient(0.3) * (1.2 + 0.8 * vary);
    col = col * fog.a + fog.rgb;
  }
  if (loose) {
    // loose snow varies in brightness and lets some light through
    let lv = fract(P.b.w * 13.7);
    col *= 0.78 + 0.22 * lv;
    o.sun = vec4f(o.sun.rgb * 0.7, o.sun.w);
    fade *= select(0.55 + 0.45 * vary, 0.75 + 0.25 * vary, clump);
    if (fine && clump) {
      col *= 0.85 + 0.25 * fract(P.b.w * 29.3);
      fade *= 0.6 + 0.4 * fract(P.b.w * 3.1);
    }
  }
  let a = fade * energy * sqrt(rpx / (rpx + stretch * select(0.5, 0.2, clump)));
  o.col = vec4f(col, a);
  // TAA dilates this velocity onto the background around the grain; full grain speed drags that background into streaks
  o.vel = velocityOf(cvn, frame.prevViewProjNJ * vec4f(wp - v * frame.misc.y * 0.2, 1.0));
  o.wz = dist;
  return o;
}
fn rot2(q: vec2f, a: f32) -> vec2f { let c = cos(a); let s = sin(a); return vec2f(c * q.x - s * q.y, s * q.x + c * q.y); }
// Clump field: x = coverage field, yz = outward direction in clump space.
fn clumpField(i: VO, q0: vec2f) -> vec3f {
  let sd = u32(i.fl.y * 65535.0) * 32u;
  // each clump has its own proportions, from compact to a long shard
  let asp = 1.0 + 0.8 * pow(hashUf(sd + 31u), 1.3);
  let q = vec2f(q0.x * 0.9, q0.y * asp);
  var f = 0.0; var g = vec2f(0.0);
  let lobes = 3u + u32(hashUf(sd + 30u) * 3.99);
  for (var k = 0u; k < lobes; k++) {
    let ang = hashUf(sd + k) * 6.283; let rr = select(0.2 + 0.35 * hashUf(sd + k + 8u), 0.0, k == 0u);
    let sz = select(0.18 + 0.2 * hashUf(sd + k + 16u), 0.44, k == 0u);
    let d = q - vec2f(cos(ang), sin(ang)) * rr;
    let e = exp(-dot(d, d) / (sz * sz) * 1.5);
    f += e; g += e * d / sz;
  }
  // crumbly outline and porous fringe
  let o2 = vec2f(i.fl.y * 311.0, i.fl.y * 173.0);
  let n = vnoise(q * 4.0 + o2) * 0.55 + vnoise(q * 10.0 + o2.yx) * 0.45;
  f += (n - 0.5) * 0.8 * i.fl.w * smoothstep(0.02, 0.3, f);
  return vec3f(f, g);
}
fn clumpMask(i: VO, f: f32) -> f32 {
  return smoothstep(0.3, mix(0.7, 0.55, i.fl.w), f) * (1.0 - smoothstep(0.75, 1.0, length(i.uv)));
}
fn grainMask(i: VO) -> f32 {
  let r = length(i.uv);
  if (i.fl.x < 0.5) {
    let q = vec2f(i.uv.x, i.uv.y * (1.0 + 0.8 * i.fl.y));
    return 1.0 - smoothstep(0.35, 1.0, length(q));
  }
  if (i.fl.x < 1.5) {
    let f = clumpField(i, rot2(i.uv, i.fl.z)).x;
    return clumpMask(i, f);
  }
  if (i.fl.x > 2.5) {
    // shed fleck: many fine specks of widely mixed size in a cluster of its own proportions
    let sd = u32(i.fl.y * 65535.0) * 64u;
    let asp = 1.0 + 1.2 * hashUf(sd + 60u);
    let q = rot2(i.uv, i.fl.z);
    var speck = 0.0;
    for (var k = 0u; k < 12u; k++) {
      let ang = hashUf(sd + k) * 6.283; let rr = 0.78 * sqrt(hashUf(sd + k + 12u));
      let h = hashUf(sd + k + 24u);
      let sz = 0.1 + 0.2 * h * h;
      let c = vec2f(cos(ang), sin(ang) / asp) * rr;
      speck = max(speck, (1.0 - smoothstep(sz * 0.3, sz, length(q - c))) * (0.65 + 0.35 * hashUf(sd + k + 36u)));
    }
    return min(0.24 * (1.0 - smoothstep(0.0, 1.0, length(vec2f(q.x, q.y * asp)))) + 1.0 * speck, 1.0);
  }
  // loose specks of mixed size scattered through the fleck, over a faint haze
  let sd = u32(i.fl.y * 65535.0) * 16u;
  var speck = 0.0;
  for (var k = 0u; k < 5u; k++) {
    let ang = hashUf(sd + k) * 6.283; let rr = 0.65 * sqrt(hashUf(sd + k + 5u));
    let sz = 0.14 + 0.22 * hashUf(sd + k + 10u);
    speck = max(speck, (1.0 - smoothstep(sz * 0.3, sz, length(i.uv - vec2f(cos(ang), sin(ang)) * rr))) * (0.5 + 0.5 * hashUf(sd + k + 15u)));
  }
  return min(0.18 * (1.0 - smoothstep(0.0, 1.0, r)) + 0.95 * speck, 1.0);
}
// grain cores write depth + velocity so TAA and DoF follow the grain instead of the background behind it
struct DO { @location(0) v: vec2f };
@fragment fn fsDepth(i: VO) -> DO {
  if (grainMask(i) * i.col.a < 0.45) { discard; }
  var o: DO; o.v = i.vel;
  return o;
}
struct FO { @location(0) c: vec4f, @location(1) v: vec2f };
@fragment fn fs(i: VO) -> FO {
  var o: FO;
  let sd = linearDepth(textureLoad(depthTex, vec2i(i.pos.xy), 0));
  let soft = clamp((sd - i.wz) / 0.015, 0.0, 1.0);
  var col = i.col.rgb;
  var m: f32;
  if (i.fl.x > 0.5 && i.fl.x < 1.5) {
    let q = rot2(i.uv, i.fl.z);
    let F = clumpField(i, q);
    m = clumpMask(i, F.x);
    // lumpy normal in view space: cool sky-lit underside, warm wrapped sun on the lit side, glowing thin edges
    let o2 = vec2f(i.fl.y * 97.0, i.fl.y * 211.0);
    let bump = (vec2f(vnoise(q * 6.0 + o2), vnoise(q * 6.0 + o2 + 31.0)) - 0.5) * 1.2;
    let gs = rot2(F.yz * 0.9 + q * 0.8 + bump, -i.fl.z);
    let gv = i.ax * gs.x + vec2f(-i.ax.y, i.ax.x) * gs.y;
    let n = normalize(vec3f(gv, 0.55));
    let up = n.y * 0.5 + 0.5;
    let amb = col * mix(vec3f(0.62, 0.68, 0.82), vec3f(1.12, 1.1, 1.06), smoothstep(0.15, 0.85, up));
    let wrap = max((dot(n, i.lv) + 0.6) / 1.6, 0.0);
    let thin = 1.0 - smoothstep(0.4, 1.1, F.x);
    col = amb + i.sun.rgb * (wrap * 0.7 + thin * i.sun.w * 0.6);
    col = col * i.fog.a + i.fog.rgb;
  } else {
    m = grainMask(i);
  }
  let a = m * i.col.a * soft;
  if (a < 0.003) { discard; }
  o.c = vec4f(col * a, a);
  o.v = i.vel;
  return o;
}
`;

export function createParticles(r, parts) {
  if (!parts.length) return { setFrame() {}, drawGrains() {}, drawGrainDepth() {} };
  const device = r.device;
  const d = new Float32Array(Math.max(1, parts.length) * PART_FLOATS);
  parts.forEach((P, i) =>
    d.set(
      [
        ...P.p0,
        P.t0,
        ...P.v0,
        P.k,
        P.size,
        P.kind + (P.fine ? 8 : P.soft ? 4 : 0),
        P.seed,
        P.tl,
        ...P.land,
        P.life,
        ...P.spin,
        P.glint * 6.283,
      ],
      i * PART_FLOATS,
    ),
  );
  const gbuf = device.createBuffer({ size: d.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(gbuf, 0, d);
  const ubo = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const gl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: VF, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: VF, buffer: { type: 'uniform' } },
      { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
    ],
  });
  const dl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: VF, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: VF, buffer: { type: 'uniform' } },
    ],
  });
  const gmod = shader(device, r.commonWGSL + GRAIN, 'fxGrains');
  const gpipe = device.createRenderPipeline({
    label: 'fxGrains',
    layout: r.pipelineLayout([gl]),
    vertex: { module: gmod, entryPoint: 'vs' },
    fragment: {
      module: gmod,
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
  const gdpipe = device.createRenderPipeline({
    label: 'fxGrainDepth',
    layout: r.pipelineLayout([dl]),
    vertex: { module: gmod, entryPoint: 'vs' },
    fragment: { module: gmod, entryPoint: 'fsDepth', targets: [{ format: VEL_FORMAT }] },
    depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'greater' },
  });
  const gdbg = device.createBindGroup({
    layout: dl,
    entries: [
      { binding: 0, resource: { buffer: gbuf } },
      { binding: 1, resource: { buffer: ubo } },
    ],
  });
  let gbg = null,
    gdepth = null;
  const range = (t) => {
    let a = -1,
      b = -1;
    for (let i = 0; i < parts.length; i++) {
      const P = parts[i];
      if (P.t0 > t) break;
      if (t <= P.t0 + P.life) {
        if (a < 0) a = i;
        b = i;
      }
    }
    return a < 0 ? null : [a, b - a + 1];
  };
  const self = {
    setFrame(t, wind) {
      device.queue.writeBuffer(ubo, 0, new Float32Array([wind[0], wind[1], wind[2], t, 0, 0, 0, 0]));
      self.rg = range(t);
    },
    drawGrains(pass) {
      const rg = self.rg;
      if (!rg) return;
      if (gdepth !== r.views.depth) {
        gdepth = r.views.depth;
        gbg = device.createBindGroup({
          layout: gl,
          entries: [
            { binding: 0, resource: { buffer: gbuf } },
            { binding: 1, resource: { buffer: ubo } },
            { binding: 2, resource: r.views.depth },
          ],
        });
      }
      pass.setPipeline(gpipe);
      pass.setBindGroup(1, r.emptyBG);
      pass.setBindGroup(2, gbg);
      pass.draw(6, rg[1], 0, rg[0]);
    },
    drawGrainDepth(pass) {
      const rg = self.rg;
      if (!rg) return;
      pass.setPipeline(gdpipe);
      pass.setBindGroup(1, r.emptyBG);
      pass.setBindGroup(2, gdbg);
      pass.draw(6, rg[1], 0, rg[0]);
    },
  };
  return self;
}
