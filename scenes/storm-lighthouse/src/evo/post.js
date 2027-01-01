import { fullscreenPipeline, computePipeline, HDR_FORMAT } from '../engine/gpu.js';
import { keep } from '../engine/loader.js';

const PW = 768,
  PH = 432,
  LEVELS = 7;

const DOWN_MERGED = /* wgsl */ `
struct EvV { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) mode: u32 };
@vertex fn vsEv(@builtin(vertex_index) vi: u32) -> EvV {
  let i = vi % 3u;
  var o: EvV;
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
  o.uv = vec2f(p.x, 1.0 - p.y);
  o.mode = vi / 3u;
  return o;
}
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
fn lg(uv: vec2f) -> f32 { let c = min(textureSampleLevel(src, smp, uv, 0.0).rgb, vec3f(30.0)); return log2(max(dot(c, vec3f(0.2126, 0.7152, 0.0722)), 2e-3)); }
@fragment fn fs(i: EvV) -> @location(0) vec4f {
  if (i.mode == 0u) {
    let t = 0.25 / vec2f(${PW}.0, ${PH}.0);
    let v = 0.25 * (lg(i.uv + t) + lg(i.uv - t) + lg(i.uv + vec2f(t.x, -t.y)) + lg(i.uv + vec2f(-t.x, t.y)));
    return vec4f(v, 0.0, 0.0, 1.0);
  }
  let t = 1.0 / vec2f(textureDimensions(src));
  let v = 0.25 * (textureSampleLevel(src, smp, i.uv + t, 0.0).r + textureSampleLevel(src, smp, i.uv - t, 0.0).r
    + textureSampleLevel(src, smp, i.uv + vec2f(t.x, -t.y), 0.0).r + textureSampleLevel(src, smp, i.uv + vec2f(-t.x, t.y), 0.0).r);
  return vec4f(v, 0.0, 0.0, 1.0);
}`;

const ACC = /* wgsl */ `
@group(0) @binding(0) var fineT: texture_2d<f32>;
@group(0) @binding(1) var coarseT: texture_2d<f32>;
@group(0) @binding(2) var accT: texture_2d<f32>;
@group(0) @binding(3) var smp: sampler;
@group(0) @binding(4) var<uniform> k: vec4f; //
fn tent(t: texture_2d<f32>, uv: vec2f) -> f32 {
  let s = 0.5 / vec2f(textureDimensions(t));
  return 0.25 * (textureSampleLevel(t, smp, uv + s, 0.0).r + textureSampleLevel(t, smp, uv - s, 0.0).r + textureSampleLevel(t, smp, uv + vec2f(s.x, -s.y), 0.0).r + textureSampleLevel(t, smp, uv + vec2f(-s.x, s.y), 0.0).r);
}
@fragment fn fs(i: FsOut) -> @location(0) vec4f {
  let f = textureLoad(fineT, vec2i(i.pos.xy), 0).r;
  if (k.z > 0.5) { return vec4f((k.x - 1.0) * clamp(f - k.w, -4.0, 4.0), f, 0.0, 1.0); }
  let c = tent(coarseT, i.uv);
  let z = f - c;
  let px = vec2i(i.pos.xy); let mx = vec2i(textureDimensions(fineT)) - 1;
  let e = 0.2 * (abs(z) + abs(textureLoad(fineT, clamp(px + vec2i(1, 0), vec2i(0), mx), 0).r - c) + abs(textureLoad(fineT, clamp(px - vec2i(1, 0), vec2i(0), mx), 0).r - c)
    + abs(textureLoad(fineT, clamp(px + vec2i(0, 1), vec2i(0), mx), 0).r - c) + abs(textureLoad(fineT, clamp(px - vec2i(0, 1), vec2i(0), mx), 0).r - c));
  //
  let g = k.x * mix(k.w, 1.0, smoothstep(0.3, 0.6, i.uv.y)) * z * (k.y / (k.y + e));
  return vec4f(tent(accT, i.uv) + g, f, 0.0, 1.0);
}`;

export const EV_CURVE = /* wgsl */ `
fn evLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn evEnc(c: vec3f) -> vec3f { let x = max(c, vec3f(0.0)); return select(1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055, x * 12.92, x <= vec3f(0.0031308)); }
fn evSig(x: f32, s: f32, sh: f32) -> f32 {
  let n = 1.25 * s;
  let m = 0.18; let g = 0.2;
  let top = 1.0 + 0.04 * sh;
  let sig = m * pow(top / g - 1.0, 1.0 / n);
  let xn = pow(max(x, 1e-6), n);
  var y = top * xn / (xn + pow(sig, n));
  if (y > g) { let u = (y - g) / (top - g); y = g + (1.0 - g) * (1.0 - pow(1.0 - min(u, 1.0), 1.0 / sh * 1.1 + 0.2)); }
  return clamp(y, 0.0, 1.0);
}
fn evCurve(c0: vec3f, mode: i32, s: f32, sh: f32, sat: f32) -> vec3f {
  var c = max(c0, vec3f(0.0));
  if (mode == 1) {
    let L = max(evLum(c), 1e-6);
    let Lo = evSig(L, s, sh);
    let cc = max((log(evSig(L * 1.05, s, sh) + 1e-5) - log(Lo + 1e-5)) / log(1.05), 0.05);
    let k1 = 2.3892; let k2 = 0.8552; let ck = pow(cc, k2);
    let sc = (1.0 + k1) * ck / (1.0 + k1 * ck) * sat;
    var o = max(((c / L) - 1.0) * sc + 1.0, vec3f(0.0)) * Lo;
    let pc = vec3f(evSig(c.r, s, sh), evSig(c.g, s, sh), evSig(c.b, s, sh));
    o = mix(o, pc, 0.25);
    return evEnc(clamp(o, vec3f(0.0), vec3f(1.0)));
  } else if (mode == 2) {
    let ccm = mat3x3f(1.25, -0.08, -0.02, -0.2, 1.2, -0.18, -0.05, -0.12, 1.2);
    c = max(mix(c, ccm * c, clamp(sat - 0.4, 0.0, 1.6)), vec3f(0.0));
    let x = c * 0.75;
    let w = 4.0 * sh;
    let r = clamp(x * (1.0 + x / (w * w)) / (1.0 + x * 0.85), vec3f(0.0), vec3f(1.0));
    var o = pow(max(r, vec3f(1e-6)), vec3f(1.0 / 2.2));
    let ss = o * o * (3.0 - 2.0 * o);
    o = mix(o, ss, clamp(s - 0.4, 0.0, 1.0));
    o = clamp(o + (ss - o) * max(s - 1.4, 0.0), vec3f(0.0), vec3f(1.0));
    return o;
  }
  c = 0.18 * pow(c * 0.8 / 0.18 + 1e-6, vec3f(s));
  let L = evLum(c); c = max(mix(vec3f(L), c, sat), vec3f(0.0));
  let mn = min(c.r, min(c.g, c.b));
  c -= select(0.04, mn - 6.25 * mn * mn, mn < 0.08);
  let peak = max(c.r, max(c.g, c.b));
  let st = clamp(0.76 - 0.2 * (sh - 1.0), 0.5, 0.86);
  if (peak > st) {
    let dd = 1.0 - st; let np = 1.0 - dd * dd / (peak + dd - st);
    c *= np / peak;
    c = mix(c, vec3f(np), 1.0 - 1.0 / (0.15 * (peak - np) + 1.0));
  }
  return evEnc(clamp(c, vec3f(0.0), vec3f(1.0)));
}
`;

export class EvoPost {
  constructor(post) {
    this.post = post;
    const d = (this.d = post.device);
    const dm = d.createShaderModule({ label: 'evDown', code: DOWN_MERGED });
    keep(
      d,
      this,
      'pDown',
      d.createRenderPipelineAsync({
        label: 'evDown',
        layout: 'auto',
        vertex: { module: dm, entryPoint: 'vsEv' },
        fragment: { module: dm, entryPoint: 'fs', targets: [{ format: HDR_FORMAT }] },
      }),
    );
    keep(d, this, 'pa', fullscreenPipeline(d, null, { label: 'evAcc', code: ACC, targets: [HDR_FORMAT], later: true }));
    const mk = (w, h) => {
      const t = d.createTexture({
        size: [w, h],
        format: HDR_FORMAT,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
      return t.createView();
    };
    this.lv = [];
    this.ac = [];
    this.ub = [];
    for (let i = 0; i < LEVELS; i++) {
      const w = Math.max(2, PW >> i),
        h = Math.max(2, PH >> i);
      this.lv.push(mk(w, h));
      this.ac.push(mk(w, h));
      this.ub.push(d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
    }
    this.fu = d.createBuffer({ size: 16 * 6, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  }
  pass(enc, pipe, view, res, firstV = 0) {
    const bg = this.d.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: res.map((r, i) => ({ binding: i, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
    });
    const p = enc.beginRenderPass({
      colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
    });
    p.setPipeline(pipe);
    p.setBindGroup(0, bg);
    p.draw(3, 1, firstV);
    p.end();
  }
  get on() {
    return !!this.post.engine.evo?.P.on;
  }
  run(enc, src) {
    if (!this.on) return;
    const e = this.post.engine,
      P = e.evo.P,
      smp = e.samplers.clamp;
    this.pass(enc, this.pDown, this.lv[0], [src, smp], 0);
    for (let i = 1; i < LEVELS; i++) this.pass(enc, this.pDown, this.lv[i], [this.lv[i - 1], smp], 3);
    const gains = [P.fine, P.fine * 0.8 + P.mid * 0.3, P.mid, P.mid * 0.7 + P.coarse * 0.4, P.coarse, P.coarse];
    const pivot = Math.log2(0.18 / (this.post.settings.manualExposure || 2));
    this.d.queue.writeBuffer(this.ub[LEVELS - 1], 0, new Float32Array([P.base, P.norm, 1, pivot]));
    this.pass(enc, this.pa, this.ac[LEVELS - 1], [
      this.lv[LEVELS - 1],
      this.lv[LEVELS - 1],
      this.lv[LEVELS - 1],
      smp,
      this.ub[LEVELS - 1],
    ]);
    for (let i = LEVELS - 2; i >= 0; i--) {
      this.d.queue.writeBuffer(this.ub[i], 0, new Float32Array([gains[i], P.norm * (0.5 + 0.25 * i), 0, P.skyDetail]));
      this.pass(enc, this.pa, this.ac[i], [this.lv[i], this.lv[i + 1], this.ac[i + 1], smp, this.ub[i]]);
    }
  }
  writeFinal() {
    const e = this.post.engine,
      P = e.evo?.P;
    if (!P || !P.on) {
      this.d.queue.writeBuffer(this.fu, 0, new Float32Array(24));
      return;
    }
    const wb = [1 + P.wb + P.tint * 0.5, 1 - P.tint, 1 - P.wb + P.tint * 0.5];
    const n = 0.2126 * wb[0] + 0.7152 * wb[1] + 0.0722 * wb[2];
    this.d.queue.writeBuffer(
      this.fu,
      0,
      new Float32Array([
        1,
        P.curve,
        P.slope,
        P.shoulder,
        wb[0] / n,
        wb[1] / n,
        wb[2] / n,
        P.sat,
        P.toe,
        P.split,
        P.fine,
        P.norm,
        P.skyDetail,
        e.frame.views.params[2],
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
      ]),
    );
  }
}
