import { fullscreenPipeline, HDR_FORMAT } from './gpu.js';
import { keep } from './loader.js';

const HEAD = /* wgsl */ `
// #include globals
// #include math
// #include view
struct LensU {
  a: vec4f, //
  b: vec4f, //
  s0: vec4f, //
  s1: vec4f, //
};
@group(1) @binding(0) var<uniform> lu: LensU;
//
fn inPx(px: vec2i) -> vec2i { return clamp(vec2i((vec2f(px) + 0.5) / lu.s0.w), vec2i(0), vec2i(frame.resolution.xy) - 1); }
fn depthM(px: vec2i) -> f32 {
  let d = textureLoad(depthTex, inPx(px), 0);
  return select(1e5, linearDepth(d), d > 0.0);
}
//
fn cocR(z: f32) -> f32 { return clamp(lu.a.x * (z - lu.a.y) / z, -lu.a.w, lu.a.w) * lu.b.x; }
fn blurVec(px: vec2i) -> vec2f {
  var v = textureLoad(velTex, inPx(px), 0).xy * frame.resolution.xy * lu.s0.w * lu.a.z * lu.b.y;
  let l = length(v);
  let m = 20.0 * frame.resolution.y * lu.s0.w / 1080.0;
  return v * min(1.0, m / max(l, 1e-4));
}
fn aperture(k: f32, N: f32) -> vec2f {
  let r = sqrt((k + 0.5) / N);
  let th = k * 2.39996323;
  let seg = TAU / lu.b.z;
  let q = (fract(th / seg) - 0.5) * seg;
  let poly = mix(1.0, cos(seg * 0.5) / cos(q), 0.6);
  return vec2f(cos(th), sin(th)) * r * poly;
}
`;
const BIND = (extra) => /* wgsl */ `
@group(1) @binding(1) var srcTex: texture_2d<f32>;
@group(1) @binding(2) var depthTex: texture_depth_2d;
@group(1) @binding(3) var velTex: texture_2d<f32>;
${extra}`;

const METER =
  HEAD +
  BIND('') +
  /* wgsl */ `
@fragment fn fs(i: FsOut) -> @location(0) vec4f {
  var S = lu.s0; if (i.pos.x > 1.0) { S = lu.s1; }
  if (S.z <= 0.0) { return vec4f(0.0); }
  var c = vec3f(0.0); var vis = 0.0;
  let res = frame.resolution.xy * lu.s0.w; let rad = res.y * 0.012;
  for (var k = 0; k < 32; k++) {
    let th = f32(k) * 2.39996; let r = sqrt((f32(k) + 0.5) / 32.0) * rad;
    let p = clamp(S.xy, vec2f(0.0), vec2f(1.0)) * res + vec2f(cos(th), sin(th)) * r;
    let px = clamp(vec2i(p), vec2i(0), vec2i(textureDimensions(srcTex)) - 1);
    let v = textureLoad(srcTex, px, 0).rgb;
    c += min(max(v - 3.0, vec3f(0.0)), vec3f(60.0));
    vis += select(0.0, 1.0, depthM(px) > S.w);
  }
  return vec4f(c / 32.0 * S.z, vis / 32.0 * S.z);
}`;

const PREP =
  HEAD +
  BIND('') +
  /* wgsl */ `
@fragment fn fs(i: FsOut) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy) * 2;
  let z = min(min(depthM(px), depthM(px + vec2i(1, 0))), min(depthM(px + vec2i(0, 1)), depthM(px + vec2i(1, 1))));
  return vec4f(min(textureSampleLevel(srcTex, sampClamp, i.uv, 0.0).rgb, vec3f(64.0)), cocR(z));
}`;

const TILE =
  HEAD +
  BIND('') +
  /* wgsl */ `
@fragment fn fs(i: FsOut) -> @location(0) vec4f {
  let n = vec2f(16.0);
  let o = floor(i.pos.xy) * n;
  var mv = vec2f(0.0); var ml = 0.0; var mc = 0.0;
  for (var y = 0; y < 4; y++) { for (var x = 0; x < 4; x++) {
    let px = vec2i(o + (vec2f(f32(x), f32(y)) + 0.5) * n / 4.0);
    let v = blurVec(px); let l = dot(v, v);
    if (l > ml) { ml = l; mv = v; }
    if (lu.b.x > 0.5) { mc = max(mc, -cocR(depthM(px))); }
  } }
  return vec4f(mv, mc, 0.0);
}`;
const DILATE =
  HEAD +
  BIND('@group(1) @binding(4) var tileTex: texture_2d<f32>;') +
  /* wgsl */ `
@fragment fn fs(i: FsOut) -> @location(0) vec4f {
  let t = vec2i(i.pos.xy); let sz = vec2i(textureDimensions(tileTex));
  var mv = vec2f(0.0); var ml = 0.0; var mc = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let s = textureLoad(tileTex, clamp(t + vec2i(x, y), vec2i(0), sz - 1), 0);
    let l = dot(s.xy, s.xy);
    if (l > ml) { ml = l; mv = s.xy; }
    mc = max(mc, s.z);
  } }
  return vec4f(mv, mc, 0.0);
}`;

const GATHER =
  HEAD +
  BIND('@group(1) @binding(4) var tileTex: texture_2d<f32>;') +
  /* wgsl */ `
@fragment fn fs(i: FsOut) -> @location(0) vec4f {
  let hs = vec2i(textureDimensions(srcTex));
  let hp = vec2i(i.pos.xy);
  let c0 = textureLoad(srcTex, hp, 0);
  let near = textureSampleLevel(tileTex, sampClamp, i.uv, 0.0).z;
  let R = max(abs(c0.a), near);
  if (R < 0.75) { return vec4f(c0.rgb, 0.0); }
  var far = c0.rgb; var fw = 1.0; var nr = vec3f(0.0); var nw = 0.0; var cov = 0.0;
  let N = 24.0;
  for (var k = 0; k < 24; k++) {
    let o = aperture(f32(k), N) * R;
    let d = length(o);
    let s = textureLoad(srcTex, clamp(hp + vec2i(round(o * 0.5)), vec2i(0), hs - 1), 0);
    if (s.a < -0.5) {
      let w = saturate(-s.a - d + 0.5);
      nr += s.rgb * w; nw += w; cov += w * (R * R) / max(s.a * s.a, 1.0);
    } else {
      let rr = max(min(s.a, max(c0.a, 0.0)), 0.0);
      let w = saturate(rr - d + 0.5);
      far += s.rgb * w; fw += w;
    }
  }
  var col = far / fw;
  let a = saturate(cov / N * 1.1);
  if (nw > 0.0) { col = mix(col, nr / nw, select(a, 1.0, c0.a < -0.5)); }
  return vec4f(col, a);
}`;

const COMP =
  HEAD +
  BIND('@group(1) @binding(4) var tileTex: texture_2d<f32>;\n@group(1) @binding(5) var dofTex: texture_2d<f32>;') +
  /* wgsl */ `
fn focused(uv: vec2f, px: vec2i) -> vec3f {
  let c = textureSampleLevel(srcTex, sampClamp, uv, 0.0).rgb;
  if (lu.b.x < 0.5) { return c; }
  let d = textureSampleLevel(dofTex, sampClamp, uv, 0.0);
  let k = max(smoothstep(0.8, 3.0, abs(cocR(depthM(px)))), d.a);
  return mix(c, d.rgb, k);
}
@fragment fn fs(i: FsOut) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy);
  let c0 = focused(i.uv, px);
  let ts = vec2i(textureDimensions(tileTex));
  let tv = textureLoad(tileTex, clamp(px / 16, vec2i(0), ts - 1), 0).xy;
  let tl = length(tv);
  if (tl < 0.75) { return vec4f(c0, 1.0); }
  if (tl < 2.0 && lu.b.x < 0.5) {
    let inv = frame.resolution.zw / lu.s0.w;
    let o = tv * ((ign(i.pos.xy, 0.0) - 0.5) / 8.0);
    let a = textureSampleLevel(srcTex, sampClamp, i.uv + (tv * 0.25 + o) * inv, 0.0).rgb;
    let b = textureSampleLevel(srcTex, sampClamp, i.uv + (o - tv * 0.25) * inv, 0.0).rgb;
    return vec4f((c0 + 12.0 * (a + b)) / 25.0, 1.0);
  }
  let v0 = length(blurVec(px));
  let z0 = depthM(px);
  let j = ign(i.pos.xy, 0.0) - 0.5;
  var w = 1.0 / max(v0, 0.5);
  var acc = c0 * w;
  for (var k = 0; k < 8; k++) {
    let t = (f32(k) + 0.5 + j) / 8.0 - 0.5;
    let o = tv * t;
    let d = length(o);
    let q = px + vec2i(o);
    let z = depthM(q); let v = length(blurVec(q));
    let ext = 0.05 * min(z, z0);
    let inFront = saturate(1.0 - (z - z0) / ext); let behind = saturate(1.0 - (z0 - z) / ext);
    let cone = saturate(0.5 * v - d + 1.0);
    let cone0 = saturate(0.5 * v0 - d + 1.0);
    let both = saturate(2.0 - abs(v - v0) / max(v, 1.0)) * min(cone, cone0) ;
    let a = max(inFront * cone, behind * cone0) + both;
    let wt = a / max(max(v, v0), 0.5);
    acc += focused(i.uv + o * frame.resolution.zw / lu.s0.w, q) * wt; w += wt;
  }
  return vec4f(acc / w, 1.0);
}`;

export class Lens {
  constructor(engine) {
    this.e = engine;
    const d = (this.d = engine.device);
    this.s = { apertureGain: 1.0, motionGain: 0.6, maxCoc: 6 };
    const F = GPUShaderStage.FRAGMENT;
    const base = [
      { binding: 0, visibility: F, buffer: {} },
      { binding: 1, visibility: F, texture: {} },
      { binding: 2, visibility: F, texture: { sampleType: 'depth' } },
      { binding: 3, visibility: F, texture: { sampleType: 'unfilterable-float' } },
    ];
    const L = (n) =>
      d.createBindGroupLayout({
        entries: [...base, ...Array.from({ length: n }, (_, i) => ({ binding: 4 + i, visibility: F, texture: {} }))],
      });
    this.L0 = L(0);
    this.L1 = L(1);
    this.L2 = L(2);
    for (const [k, code, l] of [
      ['meter', METER, this.L0],
      ['tile', TILE, this.L0],
      ['dil', DILATE, this.L1],
      ['comp', COMP, this.L2],
    ])
      keep(
        d,
        this,
        k,
        fullscreenPipeline(d, engine.lib, {
          label: 'lens-' + k,
          code,
          targets: [HDR_FORMAT],
          bindGroupLayouts: [engine.globalLayout, l],
          later: true,
        }),
      );
    this.prep = null;
    this.gath = null;
    this.u = d.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.held = null;
  }
  resize(w, h) {
    this.T?.forEach((t) => t.destroy());
    const mk = (a, b, extra = 0) => {
      const t = this.d.createTexture({
        size: [Math.max(1, a), Math.max(1, b)],
        format: HDR_FORMAT,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | extra,
      });
      return t;
    };
    const tw = Math.ceil(w / 16),
      th = Math.ceil(h / 16),
      hw = w >> 1,
      hh = h >> 1;
    const up = this.e.post?.up;
    this.spent = up?.on && up.W === w && up.H === h ? up : null;
    this.tex = { meter: mk(2, 1), prep: mk(hw, hh), dof: mk(hw, hh), t0: mk(tw, th), t1: mk(tw, th) };
    if (!this.spent) this.tex.out = mk(w, h, GPUTextureUsage.COPY_SRC);
    this.vel = this.d.createTexture({
      size: [this.e.width, this.e.height],
      format: this.e.targets.velocity.format,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    this.T = [...Object.values(this.tex), this.vel];
    this.v = {};
    for (const k in this.tex) this.v[k] = this.tex[k].createView();
    this.velV = this.vel.createView();
    this.w = w;
    this.h = h;
    this.cache = new Map();
    this.held = null;
    this.meterClear = false;
  }
  bg(l, src, ...more) {
    let m = this.cache.get(src);
    if (!m) this.cache.set(src, (m = []));
    const key = [l, ...more];
    let hit = m.find((x) => x.key.length === key.length && x.key.every((y, i) => y === key[i]));
    if (!hit) {
      const res = [{ buffer: this.u }, src, this.e.views.depth, this.velV, ...more];
      m.push(
        (hit = {
          key,
          g: this.d.createBindGroup({ layout: l, entries: res.map((resource, binding) => ({ binding, resource })) }),
        }),
      );
    }
    return hit.g;
  }
  pass(enc, pipe, dst, g) {
    const p = enc.beginRenderPass({
      colorAttachments: [{ view: dst, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
    });
    p.setPipeline(pipe);
    p.setBindGroup(0, this.e.globalBG);
    p.setBindGroup(1, g);
    p.draw(3);
    p.end();
  }
  run(enc, src, fr) {
    const e = this.e,
      V = e.frame.views,
      off = e.off;
    const [focus, N, fmm, shutter] = V.lens;
    const f = fmm / 1000,
      s = Math.max(focus, f * 2);
    const sensor = (e.cam.sensorHeightMm || this.sensor || 24) / 1000;
    const scale = ((0.5 * ((f * f) / (N * (s - f)))) / sensor) * this.h * (e.cam.dofGain ?? this.s.apertureGain);
    if (fr.historyValid && fr.dt > 0) {
      enc.copyTextureToTexture({ texture: e.targets.velocity }, { texture: this.vel }, [e.width, e.height]);
      this.held = (shutter / Math.max(fr.dt, 1 / 240)) * this.s.motionGain;
    } else if (!fr.historyValid) this.held = null;
    const mb = this.held && !off.has('motionblur') ? 1 : 0;
    const nearZ = Math.max(V.params[2], e.cam.dofGain !== undefined ? 0 : s / 20);
    const reach = Math.min((this.s.maxCoc * this.h) / 1080, scale * Math.max(1, s / nearZ - 1));
    const dof = off.has('dof') || reach < 0.75 ? 0 : 1;
    const M = e.viewProjNJ,
      cam = V.camPos;
    const proj = (x, y, z, depth) => {
      const cx = M[0] * x + M[4] * y + M[8] * z + M[12],
        cy = M[1] * x + M[5] * y + M[9] * z + M[13],
        cw = M[3] * x + M[7] * y + M[11] * z + M[15];
      if (cw <= 0.1) return [0, 0, 0, 0];
      const u = (cx / cw) * 0.5 + 0.5,
        v = 0.5 - (cy / cw) * 0.5;
      const o = Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5));
      return [u, v, Math.min(1, Math.max(0, (0.56 - o) / 0.08)), depth ?? cw - 4];
    };
    const K = V.keyDir,
      B = V.beamOrigin;
    const s0 = proj(cam[0] + K[0] * 5000, cam[1] + K[1] * 5000, cam[2] + K[2] * 5000, 5e4),
      s1 = proj(B[0], B[1], B[2]);
    this.sources = [s0, s1];
    s0[3] = this.h / e.height;
    this.d.queue.writeBuffer(
      this.u,
      0,
      new Float32Array([scale, s, this.held || 0, (this.s.maxCoc * this.h) / 1080, dof, mb, 9, 0, ...s0, ...s1]),
    );
    const g0 = this.bg(this.L0, src);
    const lit = s0[2] > 0 || s1[2] > 0;
    if (lit || !this.meterClear) this.pass(enc, this.meter, this.v.meter, g0);
    this.meterClear = !lit;
    if (!mb && !dof) return src;
    this.pass(enc, this.tile, this.v.t0, g0);
    this.pass(enc, this.dil, this.v.t1, this.bg(this.L1, src, this.v.t0));
    if (dof) {
      if (!this.prep)
        this.prep = fullscreenPipeline(this.d, this.e.lib, {
          label: 'lens-prep',
          code: PREP,
          targets: [HDR_FORMAT],
          bindGroupLayouts: [this.e.globalLayout, this.L0],
        });
      if (!this.gath)
        this.gath = fullscreenPipeline(this.d, this.e.lib, {
          label: 'lens-gath',
          code: GATHER,
          targets: [HDR_FORMAT],
          bindGroupLayouts: [this.e.globalLayout, this.L1],
        });
      this.pass(enc, this.prep, this.v.prep, g0);
      this.pass(enc, this.gath, this.v.dof, this.bg(this.L1, this.v.prep, this.v.t1));
    }
    const out = this.spent ? this.spent.histV[this.spent.cur ^ 1] : this.v.out;
    this.pass(enc, this.comp, out, this.bg(this.L2, src, this.v.t1, this.v.dof));
    return out;
  }
}
