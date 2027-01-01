import { fullscreenPipeline, tex, mipGenerator } from '../../../../engine/gpu.js';

export const LEAF_BAKE = /* wgsl */ `
fn lh(p: vec2f) -> f32 {
  var p3 = fract(vec3f(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z);
}
fn lh2(p: vec2f) -> vec2f {
  var p3 = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
fn wr(y: f32, per: f32) -> f32 { return y - per * floor(y / per); }

fn ln(p: vec2f, per: f32) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f); let y0 = wr(i.y, per); let y1 = wr(i.y + 1.0, per);
  return mix(mix(lh(vec2f(i.x, y0)), lh(vec2f(i.x + 1.0, y0)), u.x), mix(lh(vec2f(i.x, y1)), lh(vec2f(i.x + 1.0, y1)), u.x), u.y) - 0.5;
}

fn lf(p: vec2f, fx: f32, fy: f32, s: f32) -> f32 { let o = vec2f(s * 37.0, 0.0); let q = p * vec2f(fx, fy) + o;
  return ln(q, fy) * 0.55 + ln(q * 2.0 + vec2f(11.0, 0.0), fy * 2.0) * 0.3 + ln(q * 4.0 + vec2f(23.0, 0.0), fy * 4.0) * 0.15;
}
fn lnet(p: vec2f, per: f32) -> vec2f {
  let i = floor(p); let f = fract(p); var d1 = 9.0; var d2 = 9.0; var id = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let g = vec2f(f32(x), f32(y)); let c = vec2f(i.x + g.x, wr(i.y + g.y, per)); let r = g + 0.1 + 0.8 * lh2(c) - f;
      let d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; id = lh(c + 17.0); } else if (d < d2) { d2 = d; } } }
  return vec2f(sqrt(d2) - sqrt(d1), id);
}
fn line(d: f32, w: f32) -> f32 { return 1.0 - smoothstep(w * 0.5, w * 1.3, abs(d)); }

fn pinnate(p: vec2f, s: f32, n: f32, sweep: f32, fern: bool) -> vec3f {
  let a = p.x;
  let wob = (ln(p * vec2f(2.0, 16.0) + vec2f(s * 37.0, 0.0), 16.0) * 0.5 + ln(p * vec2f(6.0, 48.0) + vec2f(s * 11.0, 0.0), 48.0) * 0.2) * smoothstep(0.0, 0.6, a);
  var ph = p.y * n - sweep * a * a * a + wob * select(0.3, 0.6, fern);
  ph += select(0.12, 0.08, fern) * sin(ph * 6.2832 * 3.0 / n + s);
  let k = floor(ph + 0.5); let d = ph - k; let kv = lh(vec2f(wr(k, n), s));
  let pv = lh(vec2f(wr(floor(ph), n), s + 21.0));
  let w = mix(0.06, 0.016, pow(a, 0.7)) * (0.75 + 0.5 * kv) * select(1.0, 1.5, fern);
  let end = 0.72 + 0.33 * kv;
  let reach = 1.0 - smoothstep(end - 0.3, end, a);
  var sec = line(d, w) * reach * select(0.7 + 0.3 * lh(vec2f(wr(k, n), s + 9.0)), 1.0, fern);
  if (fern) {
    let fk = smoothstep(0.35, 0.9, a) * 0.22;
    sec = max(line(abs(d) - fk, w * 0.8), line(d, w) * (1.0 - smoothstep(0.3, 0.45, a))) * reach;
  }
  let cush = sqrt(saturate(abs(d) * 2.0)) * (0.85 + 0.3 * pv);
  let f = fract(ph);
  let inter = line(f - 0.5 + wob * 0.2, 0.035) * (1.0 - smoothstep(0.2, 0.55, a)) * step(0.45, lh(vec2f(wr(floor(ph), n), s + 4.0)));
  let rungs = 9.0 + floor(pv * 5.0);
  let rq = a * rungs + pv * 7.0 + (f - 0.5) * (0.5 + pv) + (f - 0.5) * (f - 0.5) * 1.5 + wob;
  let ri = floor(rq + 0.5); let rd = rq - ri; let rv = lh(vec2f(ri + s * 31.0, wr(floor(ph), n)));
  let panel = lh(vec2f(floor(rq) + s * 17.0, wr(floor(ph), n) + 40.0));
  let n4 = lnet(vec2f(a * 24.0 + s * 50.0 + wob * 3.0, ph * 6.0), n * 6.0);
  let n3 = lnet(vec2f(a * 12.0 + s * 50.0 + wob * 3.0, ph * 3.0), n * 3.0);
  let t3 = (1.0 - smoothstep(0.0, 0.1, n3.x)) * (0.7 + 0.3 * rv) * select(1.0, 0.3, fern) * smoothstep(0.05, 0.2, a);
  let t4 = (1.0 - smoothstep(0.03, 0.14, n4.x)) * (0.6 + 0.3 * panel);
  let pucker = sqrt(saturate(abs(rd) * 2.0)) * (0.8 + 0.4 * panel);
  let H = (cush * 0.6 - exp(-d * d / (w * w * 6.0)) * 0.2 * reach) * smoothstep(0.0, 0.2, a) * (0.4 + 0.6 * reach)
  + smoothstep(0.0, 0.5, n3.x) * select(0.12, 0.05, fern) + smoothstep(0.0, 0.5, n4.x) * 0.03;
  let vein = saturate(max(max(sec, inter * 0.55), max(t3 * 0.4, t4 * 0.2)));
  let tone = (cush - 0.65) * 0.35 + (pv - 0.5) * 0.12 + (n3.y - 0.5) * 0.15;
  return vec3f(H, vein, tone);
}
fn parallel(p: vec2f, s: f32, n: f32) -> vec3f {
  let a = p.x;
  let wob = lf(p, 2.0, 6.0, s) * 0.3;
  let ph = a * n + wob; let k = floor(ph + 0.5); let d = ph - k; let kv = lh(vec2f(k, s));
  let sec = line(d, 0.07 + 0.06 * kv) * (0.55 + 0.45 * kv);
  let fine = line(fract(ph * 3.0) - 0.5, 0.14) * 0.25;
  let pleat = cos(ph * 6.2832) * (0.85 + 0.3 * ln(vec2f(ph * 0.5 + s * 9.0, p.y * 8.0), 8.0));
  let streak = ln(vec2f(a * 8.0 + s * 20.0, p.y * 3.0), 3.0);
  let broad = ln(vec2f(a * 1.2 + s * 9.0, p.y * 8.0), 8.0);
  let H = -pleat * 0.35 + broad * 0.6;
  return vec3f(H, max(sec, fine), streak * 0.3 - pleat * 0.15);
}
fn dense(p: vec2f, s: f32) -> vec3f {
  let a = p.x; let n = 72.0;
  var ph = p.y * n - 12.0 * (a + 0.5 * a * a * a) + lf(p, 2.0, 20.0, s) * 0.5;
  ph += 0.3 * sin(ph * 6.2832 * 10.0 / n);
  let d = fract(ph) - 0.5; let kv = lh(vec2f(wr(floor(ph), n), s));
  let grp = ph / 6.0; let gd = fract(grp) - 0.5;
  let sv = ln(vec2f(a * 1.5, ph * 0.5), n * 0.5); let gv = ln(vec2f(a * 1.0 + 9.0, grp), n / 6.0);
  let vein = max(line(d, 0.12) * (0.2 + 0.4 * kv), line(gd, 0.05) * (0.5 + 0.4 * gv));
  let H = cos(ph * 6.2832) * 0.12 * (1.0 + sv * 0.6) + cos(grp * 6.2832) * 0.2 * (1.0 + gv * 0.8);
  return vec3f(H, vein, sv * 0.1 + gv * 0.12 - cos(grp * 6.2832) * 0.06);
}
fn blade(p: vec2f, c: i32) -> vec3f {
  let s = f32(c) + 1.0;
  if (c == 0) { return pinnate(p, s, 16.0, 0.08, false); }
  if (c == 1) { return pinnate(p, s, 16.0, 0.16, false); }
  if (c == 2) { return pinnate(p, s, 16.0, 0.0, false); }
  if (c == 3) { return pinnate(p, s, 16.0, 0.4, true); }
  if (c == 4) { return pinnate(p, s, 16.0, 0.8, true); }
  if (c == 5) { return parallel(p, s, 3.0); }
  if (c == 6) { return parallel(p, s, 4.0); }
  return dense(p, s);
}
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let g = i.uv.x * 8.0; let c = i32(floor(g));
  let p = vec2f(clamp((fract(g) - 0.04) / 0.92, 0.0, 1.0), i.uv.y);
  let e = vec2f(1.5 / 235.0, 1.5 / 2048.0);
  let m = blade(p, c);
  let gx = (blade(p + vec2f(e.x, 0.0), c).x - blade(p - vec2f(e.x, 0.0), c).x) / (2.0 * e.x);
  let gy = (blade(p + vec2f(0.0, e.y), c).x - blade(p - vec2f(0.0, e.y), c).x) / (2.0 * e.y);
  let par = c == 5 || c == 6;
  let asp = select(select(0.125, 0.2, c < 5), 0.04, par);
  let sl = clamp(vec2f(gx, gy * asp) * 0.03, vec2f(-1.0), vec2f(1.0));
  return vec4f(sl * 0.5 + 0.5, m.y, saturate(0.5 + m.z * 0.8));
}`;

export function bakeLeafAtlas(device) {
  const N = 2048,
    t = tex(
      device,
      N,
      N,
      'rgba8unorm',
      GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
      { mips: 12, label: 'leafAtlas' },
    );
  const p = fullscreenPipeline(device, LEAF_BAKE, 'rgba8unorm', { label: 'leafAtlas' });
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
