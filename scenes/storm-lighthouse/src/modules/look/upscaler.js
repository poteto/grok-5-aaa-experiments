import { fullscreenPipeline, computePipeline, bindGroup, uniformBuffer, HDR_FORMAT } from '../../engine/gpu.js';
import { keep } from '../../engine/loader.js';

const HEAD = /* wgsl */ `
// #include globals
// #include math
struct UpU {
  lo: vec4f,
  hi: vec4f,
  jit: vec4f,
  prm: vec4f,
  prevPos: vec4f,
  prevFwd: vec4f,
};
fn ucc(c: vec3f) -> vec3f { return vec3f(dot(c, vec3f(0.25, 0.5, 0.25)), dot(c, vec3f(0.5, 0.0, -0.5)), dot(c, vec3f(-0.25, 0.5, -0.25))); }
fn urgb(c: vec3f) -> vec3f { return max(vec3f(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z), vec3f(0.0)); }
fn ucmp(c: vec3f, e: f32) -> vec3f { let x = max(c, vec3f(0.0)) * e; return x / (1.0 + max(x.r, max(x.g, x.b))); }
fn uexp(c: vec3f, e: f32) -> vec3f { return min(c, vec3f(0.995)) / max(1.0 - max(c.r, max(c.g, c.b)), 0.005) / e; }
`;

const PREP =
  HEAD +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> U: UpU;
@group(1) @binding(1) var curTex: texture_2d<f32>;
@group(1) @binding(2) var velTex: texture_2d<f32>;
@group(1) @binding(3) var depthTex: texture_depth_2d;
@group(1) @binding(4) var prevDepth: texture_2d<f32>;
//
@group(1) @binding(5) var oCur: texture_storage_2d<rgba16float, write>;
//
@group(1) @binding(6) var oMean: texture_storage_2d<rgba16float, write>;
@group(1) @binding(7) var oSig: texture_storage_2d<rgba16float, write>;
@group(1) @binding(8) var oDepth: texture_storage_2d<r32float, write>;
@group(1) @binding(9) var<storage, read> expo: array<f32, 4>;

var<workgroup> tileC: array<vec3f, 100>;
var<workgroup> tileD: array<f32, 100>;

@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) gid: vec3u, @builtin(local_invocation_id) lid: vec3u, @builtin(local_invocation_index) li: u32, @builtin(workgroup_id) wid: vec3u) {
  let size = vec2i(U.lo.xy);
  let e = select(4.0, expo[0], expo[2] > 0.5);
  let origin = vec2i(wid.xy) * 8 - 1;
  for (var k = i32(li); k < 100; k += 64) {
    let q = clamp(origin + vec2i(k % 10, k / 10), vec2i(0), size - 1);
    tileC[k] = ucc(ucmp(min(textureLoad(curTex, q, 0).rgb, vec3f(6e4)), e));
    tileD[k] = textureLoad(depthTex, q, 0);
  }
  workgroupBarrier();
  let p = vec2i(gid.xy);
  if (any(p >= size)) { return; }
  let ci = i32(lid.y + 1u) * 10 + i32(lid.x + 1u);
  var m1 = vec3f(0.0); var m2 = vec3f(0.0);
  var lo = vec3f(1e9); var hi = vec3f(-1e9);
  var bd = -1.0; var fd = 1e9; var bo = vec2i(0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let k = ci + y * 10 + x;
    let c = tileC[k]; let d = tileD[k];
    m1 += c; m2 += c * c; lo = min(lo, c); hi = max(hi, c);
    if (d > bd) { bd = d; bo = vec2i(x, y); }
    fd = min(fd, d);
  } }
  let mean = m1 / 9.0;
  let sig = sqrt(max(m2 / 9.0 - mean * mean, vec3f(0.0)));
  //
  let bmin = max(mean - sig * 1.5, lo); let bmax = min(mean + sig * 1.5, hi);
  let ctr = 0.5 * (bmin + bmax);
  var vel = textureLoad(velTex, clamp(p + bo, vec2i(0), size - 1), 0).xy;
  let own = textureLoad(velTex, p, 0).xy;
  //
  if (own.x > 2.0) { vel = own; }
  let uv = (vec2f(p) + 0.5) * U.lo.zw;
  let huv = uv - vel;
  var dis = 0.0;
  let zN = select(1e5, frame.params.z / bd, bd > 0.0);
  let zF = select(1e5, frame.params.z / fd, fd > 0.0);
  if (any(huv < vec2f(0.0)) || any(huv > vec2f(1.0))) { dis = 1.0; }
  else if (bd > 0.0) {
    let ndc = vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, bd, 1.0);
    let w4 = frame.invViewProj * ndc;
    let wp = w4.xyz / w4.w;
    let zExp = dot(wp - U.prevPos.xyz, U.prevFwd.xyz);
    let hq = clamp(vec2i(huv * U.lo.xy), vec2i(1), size - 2);
    var zMax = 0.0;
    for (var k = 0; k < 4; k++) {
      let o = vec2i(select(-1, 1, (k & 1) == 1), select(-1, 1, k > 1));
      zMax = max(zMax, textureLoad(prevDepth, hq + o, 0).r);
    }
    //
    dis = smoothstep(0.06, 0.15, (zExp - zMax) / max(zExp, 1.0));
  }
  if (textureLoad(curTex, p, 0).a > 20.0) { dis = -1.0; } //
  textureStore(oDepth, p, vec4f(zF, 0.0, 0.0, 0.0));
  textureStore(oCur, p, vec4f(tileC[ci], vel.x));
  textureStore(oMean, p, vec4f(ctr, vel.y));
  textureStore(oSig, p, vec4f(0.5 * (bmax - bmin), dis));
}`;

const RESOLVE =
  HEAD +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> U: UpU;
@group(1) @binding(1) var curTex: texture_2d<f32>;
@group(1) @binding(2) var histTex: texture_2d<f32>;
@group(1) @binding(3) var<storage, read> expo: array<f32, 4>;
@group(1) @binding(4) var meanTex: texture_2d<f32>;
@group(1) @binding(5) var sigTex: texture_2d<f32>;

fn samp(k: vec2i) -> vec3f { return textureLoad(curTex, k, 0).rgb; }
fn quadD2(f: vec2f) -> vec4f { let g = 1.0 - f; return vec4f(f * f, g * g); }
fn histCR(uv: vec2f) -> vec4f {
  let size = U.hi.xy; let inv = U.hi.zw;
  let pos = uv * size;
  let tc = floor(pos - 0.5) + 0.5;
  let f = pos - tc;
    //
  let s = 0.6; let g = 1.0 - f;
  let w0 = -s * f * g * g; let w3 = -s * g * f * f;
  let w1 = (2.0 - s) * f * f * f - (3.0 - s) * f * f + 1.0; let w2 = (2.0 - s) * g * g * g - (3.0 - s) * g * g + 1.0;
  let w12 = w1 + w2;
  let a = (tc - 1.0) * inv; let b = (tc + 2.0) * inv; let m = (tc + w2 / w12) * inv;
  let c = textureSampleLevel(histTex, sampClamp, m, 0.0);
  var r = c.rgb * (w12.x * w12.y);
  r += textureSampleLevel(histTex, sampClamp, vec2f(m.x, a.y), 0.0).rgb * (w12.x * w0.y);
  r += textureSampleLevel(histTex, sampClamp, vec2f(a.x, m.y), 0.0).rgb * (w0.x * w12.y);
  r += textureSampleLevel(histTex, sampClamp, vec2f(b.x, m.y), 0.0).rgb * (w3.x * w12.y);
  r += textureSampleLevel(histTex, sampClamp, vec2f(m.x, b.y), 0.0).rgb * (w12.x * w3.y);
  let ws = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  //
  let cr = r / ws;
  return vec4f(clamp(cr, c.rgb * 0.7, c.rgb * 1.4 + 1e-5), c.a);
}

@fragment fn fs(i: FsOut) -> @location(0) vec4f {
  let pos = i.uv * U.lo.xy + U.jit.xy;         //
  let q = pos - 0.5;
  let qc = vec2i(floor(q + 0.5));
  let size = vec2i(U.lo.xy);
  let qcc = clamp(qc, vec2i(0), size - 1);
  let luv = pos * U.lo.zw;
  //
  let mc = textureSampleLevel(meanTex, sampClamp, luv, 0.0);
  let mn = textureLoad(meanTex, qcc, 0);
  let sv = textureLoad(sigTex, qcc, 0);
  let mot = vec3f(textureLoad(curTex, qcc, 0).a, mn.a, sv.a);
  let e = select(4.0, expo[0], expo[2] > 0.5);
  let ratio = U.jit.z;
  let huv = i.uv - mot.xy;
  let invalid = U.prm.y > 0.5 || any(huv < vec2f(0.0)) || any(huv > vec2f(1.0));
  var H = vec4f(0.0);
  if (!invalid) { H = histCR(huv); }
  let react = select(0.0, 1.0, mot.z < -0.5);
  let trust = select(1.0 - max(mot.z, 0.0), 0.0, invalid);
  var acc = H.a * trust;
  //
  let speed = length(mot.xy * U.hi.xy);   //
  let sharpK = max(smoothstep(0.5, 3.0, acc) * (1.0 - 0.6 * smoothstep(8.0, 40.0, speed)), react * 0.8);

  //
  //
  let lim = size - 1;
  let r2 = 2.4 * ratio * ratio;
  let qb = vec2i(floor(q));
  let f = q - vec2f(qb);
  let quad = quadD2(f);
  let nx = exp(-r2 * quad);   //
  let conf = max(nx.x, nx.z) * max(nx.y, nx.w);
  var cur: vec3f;
  if (sharpK > 0.875) {
    //
    let wk = vec2f(qb) + 0.5 + nx.zw / (nx.xy + nx.zw);
    cur = textureSampleLevel(curTex, sampClamp, wk * U.lo.zw, 0.0).rgb;
  } else {
    let wx = exp(-2.3 * quad);
    var wide = vec3f(0.0); var thin = vec3f(0.0);
    let lo2 = clamp(qb, vec2i(0), lim); let hi2 = clamp(qb + 1, vec2i(0), lim);
    let c00 = samp(lo2); let c10 = samp(vec2i(hi2.x, lo2.y)); let c01 = samp(vec2i(lo2.x, hi2.y)); let c11 = samp(hi2);
    wide = (c00 * wx.x + c10 * wx.z) * wx.y + (c01 * wx.x + c11 * wx.z) * wx.w;
    var ww = (wx.x + wx.z) * (wx.y + wx.w);
    thin = (c00 * nx.x + c10 * nx.z) * nx.y + (c01 * nx.x + c11 * nx.z) * nx.w;
    let tw = (nx.x + nx.z) * (nx.y + nx.w);
    thin = select(wide / ww, thin / tw, tw > 1e-6);
    let more = saturate((1.0 - sharpK) * 8.0);
    if (more > 0.0) {
      //
      let st = (qc - qb) * 2 - 1;
      let fx = select(f.x + 1.0, 2.0 - f.x, st.x > 0); let fy = select(f.y + 1.0, 2.0 - f.y, st.y > 0);
      let e3 = exp(-2.3 * vec2f(fx * fx, fy * fy)) * more;
      let o3 = clamp(qc + st, vec2i(0), lim);
      wide += (samp(vec2i(o3.x, lo2.y)) * wx.y + samp(vec2i(o3.x, hi2.y)) * wx.w) * e3.x;
      wide += (samp(vec2i(lo2.x, o3.y)) * wx.x + samp(vec2i(hi2.x, o3.y)) * wx.z) * e3.y;
      wide += samp(o3) * (e3.x * e3.y);
      ww += e3.x * (wx.y + wx.w) + e3.y * (wx.x + wx.z) + e3.x * e3.y;
    }
    wide /= ww;
    if (invalid) { return vec4f(uexp(urgb(wide), e), 1.0); }
    cur = mix(wide, thin, sharpK);
  }
  let sg = sv.rgb;

  var h = ucc(ucmp(H.rgb, e));
  //
  let calm = (1.0 - smoothstep(2.0, 24.0, speed)) * smoothstep(1.5, 5.0, acc) * (1.0 - U.prm.z);
  let gam = mix(mix(0.85, 1.3, calm), 0.7, react);
  //
  let ctr = mn.rgb;
  let ext = sg * gam + abs(mc.rgb - ctr) * 0.5 + vec3f(0.004, 0.002, 0.002);
  let off = h - ctr;
  let ts = abs(off / ext);
  let mt = max(ts.x, max(ts.y, ts.z));
  if (mt > 1.0) {
    h = ctr + off / mt;
    acc *= mix(1.0, 0.4, saturate((mt - 1.0) * 0.5));
  }
  //
  var maxAcc = mix(12.0, 4.5, smoothstep(0.02, 0.2, speed));
  if (U.prm.x > 0.0) { maxAcc = clamp(1.0 / U.prm.x, 2.0, 24.0); }
  maxAcc = mix(maxAcc, min(maxAcc, 2.0), U.prm.z);
  maxAcc = mix(maxAcc, 2.2, react);
  acc = min(acc, maxAcc);
  //
  let wNew = max(mix(1.0, conf, sharpK * (1.0 - 0.6 * react)), 0.03);
  let alpha = wNew / (acc + wNew);
  let r = mix(h, cur, alpha);
  return vec4f(uexp(urgb(r), e), min(acc + wNew, maxAcc));
}`;

const DOWN = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@fragment fn fs(i: FsOut) -> @location(0) vec4f { return vec4f(textureSampleLevel(src, smp, i.uv, 0.0).rgb, 1.0); }`;

const XFER = /* wgsl */ `
@group(0) @binding(0) var hiT: texture_2d<f32>;
@group(0) @binding(1) var inT: texture_2d<f32>;
@group(0) @binding(2) var outT: texture_2d<f32>;
@group(0) @binding(3) var smp: sampler;
@group(0) @binding(4) var<uniform> su: vec4f; //
@group(0) @binding(5) var<storage, read> expo: array<f32, 4>;
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
@fragment fn fs(i: FsOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy); let m = vec2i(textureDimensions(hiT)) - 1;
  var h = textureLoad(hiT, p, 0).rgb;
  if (su.x > 0.0) {
    let e = max(expo[0], 0.1);
    let n0 = lum(textureLoad(hiT, clamp(p + vec2i(1, 0), vec2i(0), m), 0).rgb) * e;
    let n1 = lum(textureLoad(hiT, clamp(p - vec2i(1, 0), vec2i(0), m), 0).rgb) * e;
    let n2 = lum(textureLoad(hiT, clamp(p + vec2i(0, 1), vec2i(0), m), 0).rgb) * e;
    let n3 = lum(textureLoad(hiT, clamp(p - vec2i(0, 1), vec2i(0), m), 0).rgb) * e;
    let l = lum(h) * e;
    if (l > 1e-5) {
      //
      let c = sqrt(l); let n = sqrt(vec4f(n0, n1, n2, n3));
      let lo = min(c, min(min(n.x, n.y), min(n.z, n.w)));
      let hi = max(c, max(max(n.x, n.y), max(n.z, n.w)));
      let amp = clamp(min(lo, 1.5 - hi) / max(hi, 1e-4), 0.0, 1.0);
      let k = su.x * mix(0.35, 1.0, sqrt(amp));
      let avg = (n.x + n.y + n.z + n.w) * 0.25;
      let rng = hi - lo;
      let o = clamp(c + (c - avg) * k, max(lo - rng * 0.1, c * 0.6), min(hi + rng * 0.1, c * 1.5));
      h *= (o * o) / l;
    }
  }
  if (su.y > 0.5) {
    let a = textureSampleLevel(inT, smp, i.uv, 0.0).rgb;
    let b = textureSampleLevel(outT, smp, i.uv, 0.0).rgb;
    let la = lum(a); let lb = lum(b);
    let T = select(1.0, clamp(lb / max(la, 1e-6), 0.0, 1.0), lb < la);
    h = max(h * T + (b - a * T), vec3f(0.0));
  }
  return vec4f(h, 1.0);
}`;

export class Upscaler {
  constructor(post) {
    this.post = post;
    this.engine = post.engine;
    const d = (this.device = post.device);
    const C = GPUShaderStage.COMPUTE,
      F = GPUShaderStage.FRAGMENT;
    const L = (vis, kinds) =>
      d.createBindGroupLayout({
        entries: kinds.map((k, binding) => ({
          binding,
          visibility: vis,
          ...{
            u: { buffer: {} },
            t: { texture: {} },
            n: { texture: { sampleType: 'unfilterable-float' } },
            d: { texture: { sampleType: 'depth' } },
            w: { storageTexture: { access: 'write-only', format: HDR_FORMAT } },
            r: { storageTexture: { access: 'write-only', format: 'r32float' } },
            s: { buffer: { type: 'read-only-storage' } },
          }[k],
        })),
      });
    this.lPrep = L(C, ['u', 't', 'n', 'd', 'n', 'w', 'w', 'w', 'r', 's']);
    this.lRes = L(F, ['u', 't', 't', 's', 't', 't']);
    const lib = this.engine.lib,
      g = this.engine.globalLayout;
    keep(
      d,
      this,
      'pPrep',
      computePipeline(d, lib, { label: 'upPrep', code: PREP, bindGroupLayouts: [g, this.lPrep], later: true }),
    );
    keep(
      d,
      this,
      'pRes',
      fullscreenPipeline(d, lib, {
        label: 'upResolve',
        code: RESOLVE,
        targets: [HDR_FORMAT],
        bindGroupLayouts: [g, this.lRes],
        later: true,
      }),
    );
    this.pDown = null;
    keep(
      d,
      this,
      'pXfer',
      fullscreenPipeline(d, null, { label: 'upXfer', code: XFER, targets: [HDR_FORMAT], later: true }),
    );
    this.ub = uniformBuffer(d, 96);
    this.sb = uniformBuffer(d, 16);
    this.sharpen = 0.65;
    this.u = new Float32Array(24);
    this.free();
  }
  free() {
    (this.texs || []).forEach((t) => t.destroy());
    this.capT?.destroy();
    this.capT = null;
    this.texs = [];
    this.on = false;
  }
  resize(w, h, W, H) {
    this.free();
    this.on = true;
    Object.assign(this, { w, h, W, H });
    const T = GPUTextureUsage,
      d = this.device;
    const mk = (x, y, usage, format = HDR_FORMAT) => {
      const t = d.createTexture({ size: [x, y], format, usage: T.TEXTURE_BINDING | T.COPY_SRC | usage });
      this.texs.push(t);
      return t;
    };
    this.hist = [mk(W, H, T.RENDER_ATTACHMENT), mk(W, H, T.RENDER_ATTACHMENT)];
    this.histV = this.hist.map((t) => t.createView());
    this.dep = [0, 1].map(() => mk(w, h, T.STORAGE_BINDING, 'r32float').createView());
    const cur = mk(w, h, T.STORAGE_BINDING).createView(),
      mean = mk(w, h, T.STORAGE_BINDING).createView(),
      sig = mk(w, h, T.STORAGE_BINDING).createView();
    this.small = this.smallV = null;
    this.makeSmall = () => {
      this.small = mk(w, h, T.RENDER_ATTACHMENT);
      this.smallV = this.small.createView();
      this.xferCache.clear();
    };
    this.out = mk(W, H, T.RENDER_ATTACHMENT);
    this.outV = this.out.createView();
    const v = this.engine.views;
    this.bgPrep = [0, 1].map((k) =>
      bindGroup(d, this.lPrep, [
        this.ub,
        v.color,
        v.velocity,
        v.depth,
        this.dep[k ^ 1],
        cur,
        mean,
        sig,
        this.dep[k],
        this.post.expoState,
      ]),
    );
    this.bgRes = [0, 1].map((k) =>
      bindGroup(d, this.lRes, [this.ub, cur, this.histV[k ^ 1], this.post.expoState, mean, sig]),
    );
    this.bgDown = null;
    this.xferCache = new Map();
    this.idx = 0;
    this.prev = null;
    this.prevFlash = 0;
  }
  resolve(enc, fr, reset) {
    const f = fr.frame.views,
      e = this.engine;
    const pos = Array.from(f.camPos.slice(0, 3)),
      fwd = Array.from(f.camFwd.slice(0, 3));
    const prev = (!reset && this.prev) || { pos, fwd };
    const fl = e.tlState?.flash || 0;
    const chg = reset ? 0 : Math.min(1, Math.abs(fl - this.prevFlash) * 8 + (fl > 0.05 && fr.dt > 0 ? 0.5 : 0));
    this.prevFlash = fl;
    this.prev = { pos, fwd };
    const { w, h, W, H } = this;
    this.u.set([
      w,
      h,
      1 / w,
      1 / h,
      W,
      H,
      1 / W,
      1 / H,
      f.jitter[0] * 0.5 * w,
      -f.jitter[1] * 0.5 * h,
      H / h,
      1,
      this.post.taaBlendOverride ?? 0,
      reset ? 1 : 0,
      chg,
      0,
      ...prev.pos,
      0,
      ...prev.fwd,
      0,
    ]);
    this.device.queue.writeBuffer(this.ub, 0, this.u);
    const k = (this.idx ^= 1);
    const cp = enc.beginComputePass({ label: 'upPrep' });
    cp.setPipeline(this.pPrep);
    cp.setBindGroup(0, e.globalBG);
    cp.setBindGroup(1, this.bgPrep[k]);
    cp.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
    cp.end();
    this.pass(enc, this.histV[k], this.pRes, this.bgRes[k], true);
    this.cur = k;
    return this.histV[k];
  }
  pass(enc, view, pipe, bg, global) {
    const p = enc.beginRenderPass({
      colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
    });
    p.setPipeline(pipe);
    if (global) {
      p.setBindGroup(0, this.engine.globalBG);
      p.setBindGroup(1, bg);
    } else p.setBindGroup(0, bg);
    p.draw(3);
    p.end();
  }
  ensureDown() {
    if (!this.pDown)
      this.pDown = fullscreenPipeline(this.device, null, { label: 'upDown', code: DOWN, targets: [HDR_FORMAT] });
    if (!this.bgDown) {
      const smp = this.engine.samplers.clamp;
      this.bgDown = this.histV.map((hv) => bindGroup(this.device, this.pDown.getBindGroupLayout(0), [hv, smp]));
    }
    return this.pDown;
  }
  down(enc) {
    this.ensureDown();
    if (!this.small) this.makeSmall();
    this.pass(enc, this.smallV, this.pDown, this.bgDown[this.cur]);
    return this.smallV;
  }
  capture(enc, view) {
    this.ensureDown();
    this.capT ||= this.device.createTexture({
      size: [this.w, this.h],
      format: HDR_FORMAT,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });
    this.pass(
      enc,
      this.capT.createView(),
      this.pDown,
      bindGroup(this.device, this.pDown.getBindGroupLayout(0), [view, this.engine.samplers.clamp]),
    );
    return this.capT;
  }
  transfer(enc, postView) {
    const use = !!postView && postView !== this.smallV;
    const lo = this.smallV || this.histV[0],
      key = use ? postView : lo;
    this.device.queue.writeBuffer(this.sb, 0, new Float32Array([this.sharpen, use ? 1 : 0, 0, 0]));
    let c = this.xferCache.get(key);
    if (!c)
      this.xferCache.set(
        key,
        (c = this.histV.map((hv) =>
          bindGroup(this.device, this.pXfer.getBindGroupLayout(0), [
            hv,
            lo,
            key,
            this.engine.samplers.clamp,
            this.sb,
            this.post.expoState,
          ]),
        )),
      );
    this.pass(enc, this.outV, this.pXfer, c[this.cur]);
    return this.outV;
  }
}
