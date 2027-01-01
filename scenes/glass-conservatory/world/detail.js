import { fullscreenPipeline, tex, mipGenerator } from '../engine/gpu.js';
const CODE = /* wgsl */ `
fn h2(p: vec2f, per: f32, s: f32) -> vec2f {
  let q = p - per * floor(p / per);
  var p3 = fract(vec3f(q.xyx + s * 17.3) * vec3f(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
fn gn(p: vec2f, per: f32, s: f32) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = dot(h2(i, per, s) * 2.0 - 1.0, f); let b = dot(h2(i + vec2f(1, 0), per, s) * 2.0 - 1.0, f - vec2f(1, 0));
  let c = dot(h2(i + vec2f(0, 1), per, s) * 2.0 - 1.0, f - vec2f(0, 1));
  let d = dot(h2(i + vec2f(1, 1), per, s) * 2.0 - 1.0, f - vec2f(1, 1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
fn fb(uv: vec2f, per: f32, s: f32, n: i32) -> f32 {
  var t = 0.0; var a = 0.5; var q = per;
  for (var k = 0; k < n; k++) { t += a * gn(uv * q, q, s + f32(k)); q *= 2.0; a *= 0.55; }
  return t;
}
fn cell(uv: vec2f, per: f32, s: f32) -> vec2f {
  let p = uv * per; let i = floor(p); let f = fract(p); var d1 = 9.0; var d2 = 9.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let g = vec2f(f32(x), f32(y)); let r = g + h2(i + g, per, s) - f; let d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; } } }
  return vec2f(sqrt(d1), sqrt(d2) - sqrt(d1));
}
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let w = vec2f(fb(i.uv, 4.0, 3.0, 3), fb(i.uv, 4.0, 9.0, 3));
  let r = clamp(0.5 + fb(i.uv, 4.0, 1.0, 7) * 1.5, 0.0, 1.0);
  let g = clamp(0.5 + fb(i.uv, 32.0, 5.0, 4) * 1.5, 0.0, 1.0);
  let c = cell(i.uv + w * 0.06, 24.0, 2.0);
  return vec4f(r, g, clamp(1.0 - c.x * 1.3, 0.0, 1.0), smoothstep(0.0, 0.5, c.y));
}`;
export function makeDetail(device) {
  const N = 1024,
    t = tex(device, N, N, 'rgba8unorm', GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING, {
      mips: 11,
      label: 'detail',
    });
  const p = fullscreenPipeline(device, CODE, 'rgba8unorm', { label: 'detail' });
  const e = device.createCommandEncoder();
  const pass = e.beginRenderPass({
    colorAttachments: [{ view: t.createView({ mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store' }],
  });
  pass.setPipeline(p);
  pass.draw(3);
  pass.end();
  device.queue.submit([e.finish()]);
  mipGenerator(device)(t, 'rgba8unorm');
  return t;
}

const VEINS = `fn h2(p: vec2f, per: f32, s: f32) -> vec2f {
  let q = p - per * floor(p / per);
  var p3 = fract(vec3f(q.xyx + s * 17.3) * vec3f(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
fn gn(p: vec2f, per: f32, s: f32) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = dot(h2(i, per, s) * 2.0 - 1.0, f); let b = dot(h2(i + vec2f(1, 0), per, s) * 2.0 - 1.0, f - vec2f(1, 0));
  let c = dot(h2(i + vec2f(0, 1), per, s) * 2.0 - 1.0, f - vec2f(0, 1));
  let d = dot(h2(i + vec2f(1, 1), per, s) * 2.0 - 1.0, f - vec2f(1, 1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
fn fb(uv: vec2f, per: f32, s: f32, n: i32) -> f32 {
  var t = 0.0; var a = 0.5; var q = per;
  for (var k = 0; k < n; k++) { t += a * gn(uv * q, q, s + f32(k)); q *= 2.0; a *= 0.55; }
  return t;
}
fn cell(uv: vec2f, per: f32, s: f32) -> vec2f {
  let p = uv * per; let i = floor(p); let f = fract(p); var d1 = 9.0; var d2 = 9.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let g = vec2f(f32(x), f32(y)); let r = g + h2(i + g, per, s) - f; let d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; } } }
  return vec2f(sqrt(d1), sqrt(d2) - sqrt(d1));
}

fn hsh(i: f32, s: f32) -> f32 { return h2(vec2f(i, s), 64.0, 1.0).x; }
fn net(p: vec2f, per: vec2f, s: f32) -> vec2f {
  let i = floor(p); let f = fract(p); var d1 = 9.0; var d2 = 9.0; var id = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let g = vec2f(f32(x), f32(y)); var c = i + g; c.y = c.y - per.y * floor(c.y / per.y);
      let r = g + h2(c, 1000.0, s) - f; let d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; id = h2(c, 1000.0, s + 5.0).y; } else if (d < d2) { d2 = d; } } }
  return vec2f(sqrt(d2) - sqrt(d1), id);
}
fn tn(p: vec2f, per: f32, s: f32) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  let y0 = i.y - per * floor(i.y / per); let y1 = (i.y + 1.0) - per * floor((i.y + 1.0) / per);
  return mix(mix(h2(vec2f(i.x, y0), 1000.0, s).x, h2(vec2f(i.x + 1.0, y0), 1000.0, s).x, u.x), mix(h2(vec2f(i.x, y1), 1000.0, s).x, h2(vec2f(i.x + 1.0, y1), 1000.0, s).x, u.x), u.y) - 0.5;
}
fn field(uv: vec2f) -> vec4f {
  let a = uv.x; let P = uv.y * 4.0;
  let wob = (tn(vec2f(a * 5.0, P * 2.0), 8.0, 1.0) * 0.16 + tn(vec2f(a * 14.0, P * 4.0), 16.0, 2.0) * 0.05) * smoothstep(0.05, 0.5, a);
  let ph = P + wob; let k = floor(ph + 0.5); let kk = k - 4.0 * floor(k / 4.0);
  let d = abs(ph - k);
  let w = mix(0.075, 0.016, pow(a, 0.7)) * (0.85 + 0.3 * hsh(kk, 3.0));
  let reach = smoothstep(0.98, 0.8, a);
  let sec = (1.0 - smoothstep(w * 0.55, w * 1.25, d)) * reach;
  let groove = exp(-d * d / (w * w * 5.0)) * reach;
  let cush = sqrt(saturate(1.0 - pow(1.0 - d * 2.0, 2.0)));
  let f = fract(ph); let di = abs(f - 0.5 + wob);
  let inter = (1.0 - smoothstep(0.01, 0.03, di)) * smoothstep(0.6, 0.25, a) * step(0.3, hsh(kk, 8.0));
  let q = vec2f(a * 16.0 + wob * 3.0, ph * 3.0);
  let n3 = net(q, vec2f(16.0, 12.0), 4.0); let n4 = net(vec2f(a * 48.0, ph * 9.0) + wob * 4.0, vec2f(48.0, 36.0), 6.0);
  let t3 = (1.0 - smoothstep(0.0, 0.09, n3.x)); let t4 = (1.0 - smoothstep(0.0, 0.14, n4.x));
  let marg = (1.0 - smoothstep(0.0, 0.012, abs(a - 0.93 + wob * 0.1))) * 0.5;
  let H = cush * 0.55 * smoothstep(0.0, 0.25, a) - groove * 0.25 - sec * 0.12 + smoothstep(0.0, 0.5, n3.x) * 0.10 - t3 * 0.03 + smoothstep(0.0, 0.5, n4.x) * 0.035 - inter * 0.04;
  let vein = saturate(max(max(sec, inter * 0.6), max(t3 * 0.38, t4 * 0.16)) + marg);
  let th = saturate(0.5 + (n3.y - 0.5) * 0.25 + (n4.y - 0.5) * 0.15 + (0.5 - cush) * 0.35 + groove * 0.2 + tn(vec2f(a * 6.0, P), 4.0, 9.0) * 0.5);
  return vec4f(H, vein, th, 0.0);
}
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let e = 1.5 / 1024.0; let c = field(i.uv);
  let gx = field(i.uv + vec2f(e, 0.0)).x - field(i.uv - vec2f(e, 0.0)).x;
  let gy = field(i.uv + vec2f(0.0, e)).x - field(i.uv - vec2f(0.0, e)).x;
  return vec4f(saturate(vec2f(gx * 1.6, gy * 1.1) * 6.0 * 0.5 + 0.5), c.y, c.z);
}`;
export function makeVeins(device) {
  const N = 1024,
    t = tex(device, N, N, 'rgba8unorm', GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING, {
      mips: 11,
      label: 'veins',
    });
  const p = fullscreenPipeline(device, VEINS, 'rgba8unorm', { label: 'veins' });
  const e = device.createCommandEncoder();
  const pass = e.beginRenderPass({
    colorAttachments: [{ view: t.createView({ mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store' }],
  });
  pass.setPipeline(p);
  pass.draw(3);
  pass.end();
  device.queue.submit([e.finish()]);
  mipGenerator(device)(t, 'rgba8unorm');
  return t;
}
