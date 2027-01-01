export const CRUST = {
  sun: 0.85,
  shade: 0.6,
  size: 1.5,
  patches: 1.0,
  shadow: 0.7,
  maxLevel: 3.0,
  light: 0.25,
  disturbed: 0.6,
};

const GEN = /* wgsl */ `
@group(0) @binding(0) var outH: texture_storage_2d<r32float, write>;
@group(0) @binding(1) var<uniform> P: array<vec4f, 3>;  // kind, metres, seed, - ; a b c d ; e f g h
fn hu(x: u32) -> u32 { var v = x; v ^= v >> 16u; v *= 0x7feb352du; v ^= v >> 15u; v *= 0x846ca68bu; v ^= v >> 16u; return v; }
fn h2(c: vec2i, per: i32, s: u32) -> f32 { let w = ((c % per) + per) % per; return f32(hu((u32(w.x) * 0x8da6b343u) ^ hu(u32(w.y) * 0xd8163841u + s * 7919u + u32(P[0].z))) & 0xffffffu) / 16777216.0; }
fn h2v(c: vec2i, per: i32, s: u32) -> vec2f { return vec2f(h2(c, per, s), h2(c, per, s + 101u)); }
fn gn(p: vec2f, per: i32, s: u32) -> f32 {
  let q = p * f32(per); let i = vec2i(floor(q)); let f = fract(q); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = dot(h2v(i, per, s) * 2.0 - 1.0, f); let b = dot(h2v(i + vec2i(1, 0), per, s) * 2.0 - 1.0, f - vec2f(1, 0));
  let c = dot(h2v(i + vec2i(0, 1), per, s) * 2.0 - 1.0, f - vec2f(0, 1)); let d = dot(h2v(i + vec2i(1, 1), per, s) * 2.0 - 1.0, f - vec2f(1, 1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.6;
}
fn fbm(p: vec2f, per: i32, n: i32, s: u32) -> f32 { var a = 1.0; var t = 0.0; var k = per; for (var i = 0; i < min(n, 7); i++) { t += a * gn(p, k, s + u32(i)); a *= 0.5; k *= 2; } return t; }
// scattered spots: returns accumulated profile. Every spot stays inside 2 cells and presence is decided per spot, so nothing is cut off.
fn spots(p: vec2f, per: i32, share: f32, rad: f32, mode: i32, s: u32, elong: f32) -> f32 {
  let q = p * f32(per); let i = vec2i(floor(q)); var acc = 0.0;
  let reachN = select(1, 2, rad * 1.5 * (1.0 + elong) > 1.0);
  for (var b = -2; b <= 2; b++) { for (var a = -2; a <= 2; a++) {
    if (abs(a) > reachN || abs(b) > reachN) { continue; }
    let c = i + vec2i(a, b);
    let ctr = vec2f(c) + h2v(c, per, s + 3u);
    var sh = share;
    if (h2(c, per, s) > sh) { continue; }
    let el = 1.0 + elong * h2(c, per, s + 8u);
    let r = min(rad * (0.5 + 1.0 * h2(c, per, s + 5u)), f32(reachN) / el);
    let an = h2(c, per, s + 6u) * 6.283; let ax = vec2f(cos(an), sin(an));
    var d = q - ctr; d = vec2f(dot(d, ax) / el, dot(d, vec2f(-ax.y, ax.x))) / r;
    let e = dot(d, d);
    let amp = 0.5 + h2(c, per, s + 9u);
    if (mode == 0) { acc += amp * (exp(-e * e * 1.5) - 0.12 * exp(-(e - 1.3) * (e - 1.3) * 4.0)); }
    else if (mode == 2) { let g = saturate(1.0 - e); acc = max(acc, amp * g * g); }
    else if (mode == 3) { let g = 1.0 - smoothstep(0.0, 1.0, e); acc += amp * g; }
    else { acc = max(acc, amp * pow(saturate(1.0 - e), 0.7)); }
  } }
  return acc;
}
@compute @workgroup_size(8, 8) fn gen(@builtin(global_invocation_id) g: vec3u) {
  let n = f32(textureDimensions(outH).x); let p = (vec2f(g.xy) + 0.5) / n;
  // weathered crust over 2 m: ragged aggregates 3-12 cm across with small pits, dense in places
  let w = p + 0.012 * vec2f(fbm(p, 10, 3, 1u), fbm(p, 10, 3, 2u)) + 0.002 * vec2f(gn(p, 60, 5u), gn(p, 60, 6u));
  let zone = 0.65 + 0.5 * smoothstep(-0.35, 0.35, fbm(p, 5, 2, 3u));
  let big = spots(w, 22, 0.55, 0.62, 3, 110u, 0.7);
  let mid = spots(w + 0.2, 44, 0.8, 0.65, 2, 120u, 0.6);
  let pit = spots(w + 0.5, 30, 0.35, 0.55, 3, 130u, 0.6);
  let h = P[1].x * zone * (fbm(w, 14, 5, 140u) * 1.1 + 1.0 * big + 0.55 * mid - 0.7 * pit);
  textureStore(outH, g.xy, vec4f(h, 0, 0, 0));
}`;
const DER = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(2) var<uniform> P: array<vec4f, 2>;   // texel, unit, blur, cavity r ; sun xz, rise, vis
var<private> N: i32;
fn H(c: vec2i) -> f32 { return textureLoad(src, ((c % N) + N) % N, 0).r; }
fn Hs(c: vec2i, r: i32) -> f32 { if (r == 0) { return H(c); } return (2.0 * H(c) + H(c + vec2i(r, 0)) + H(c - vec2i(r, 0)) + H(c + vec2i(0, r)) + H(c - vec2i(0, r))) / 6.0; }
@compute @workgroup_size(8, 8) fn der(@builtin(global_invocation_id) g: vec3u) {
  N = i32(textureDimensions(src).x); let c = vec2i(g.xy); let tx = P[0].x; let r = i32(P[0].z); let e = max(r, 1);
  let h = Hs(c, r);
  let gx = (Hs(c + vec2i(e, 0), r) - Hs(c - vec2i(e, 0), r)) / (2.0 * f32(e) * tx);
  let gz = (Hs(c + vec2i(0, e), r) - Hs(c - vec2i(0, e), r)) / (2.0 * f32(e) * tx);
  var m = 0.0;
  for (var k = 0; k < 12; k++) { let a = f32(k) * 2.4; m += H(c + vec2i(round(vec2f(cos(a), sin(a)) * P[0].w * (0.4 + 0.6 * f32(k) / 11.0)))); }
  m /= 12.0;
  var w = h / P[0].y;
  if (P[1].w > 0.5) {
    var vis = 1.0; var d = 1.5;
    for (var k = 0; k < 40; k++) {
      let dz = H(c + vec2i(round(P[1].xy * d))) - h - d * tx * P[1].z;
      vis = min(vis, saturate(1.0 - dz / (tx * (0.8 + d * 0.06))));
      d += 1.0 + d * 0.1;
    }
    w = vis;
  }
  textureStore(dst, c, vec4f(gx, gz, (h - m) / P[0].y, w));
}`;
const MIP = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn mip(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(dst); if (g.x >= n.x || g.y >= n.y) { return; }
  let c = g.xy * 2u; textureStore(dst, g.xy, 0.25 * (textureLoad(src, c, 0) + textureLoad(src, c + vec2u(1, 0), 0) + textureLoad(src, c + vec2u(0, 1), 0) + textureLoad(src, c + vec2u(1, 1), 0)));
}`;

export const CRUST_WGSL = /* wgsl */ `var<private> crS: vec4f; var<private> crK: f32;
fn crustAt(p: vec2f, dpx: vec2f, dpy: vec2f, fa: f32, fb: f32, fmin: f32, fmax: f32, keep: f32, busy: f32) {
  crS = vec4f(0.0, 0.0, 0.0, 1.0); crK = 0.0;
  if (TP.cr0.x + TP.cr0.y <= 0.0 || keep <= 0.0) { return; }
  let fpc = max(fmin, sqrt(fmin * fmax) * 0.9);
  crK = keep * mix(1.0, mix(0.4, 1.3, busy), TP.cr0.w) * mix(0.35, 1.0, smoothstep(0.0015, 0.006, fpc)) * (1.0 - smoothstep(0.025, 0.08, fpc));
  if (crK <= 0.0) { return; }
  // Two fixed world scales blend by level. Neither rotates, so the baked shadow stays valid.
  let lv = clamp(log2(fpc * 4.0 * TP.cr0.z / 0.0114), 0.0, TP.cr1.y); let c0 = floor(lv); let cf = smoothstep(0.45, 1.0, lv - c0);
  let cx = dpx * min(1.0, fmin * 4.0 / fa); let cy = dpy * min(1.0, fmin * 4.0 / fb);
  let q = p + 0.05 * vec2f(sin(p.y * 1.7 + 1.3 * sin(p.x)), sin(p.x * 1.9 + 1.1 * sin(p.y * 1.3)));
  let t0 = 0.5 * exp2(c0); let t1 = t0 * 2.0;
  var c = vec4f(0.0);
  if (cf < 1.0) { c = textureSampleGrad(vCol, repSmp, q / t0 + c0 * 0.37, cx / t0, cy / t0); }
  if (cf > 0.0) { let d = textureSampleGrad(vCol, repSmp, q / t1 + (c0 + 1.0) * 0.37, cx / t1, cy / t1); c = mix(c, d, cf); }
  let a = 1.0 + 1.6 * cf * (1.0 - cf);
  crS = vec4f(c.xyz * a, saturate(1.0 - (1.0 - c.w) * a));
}
fn crustSun(l: vec3f, nl: f32, kT: f32) -> f32 {
  if (crK <= 0.0) { return 1.0; }
  let s = crK * TP.cr0.x;
  let m = clamp((max(nl - dot(crS.xy, l.xz) * s * 0.8 + 0.03, 0.0) + 0.04) / (max(nl + 0.03, 0.0) + 0.04), 0.35, 2.2);
  return mix(m * mix(1.0, min(crS.w * (1.0 + TP.cr1.z), 1.6), sat(s * TP.cr1.x)),
    clamp(1.0 + (-dot(crS.xy, l.xz) * 2.5 + crS.z * 0.3) * s, 0.5, 1.7), kT);
}
fn crustSky(l: vec3f, kT: f32) -> f32 {
  if (crK <= 0.0) { return 1.0; }
  return clamp(1.0 + (crS.z * 0.25 - dot(crS.xy, normalize(l.xz + vec2f(1e-4))) * 0.4) * crK * TP.cr0.y * (1.0 - kT), 0.8, 1.2);
}
`;
export const CRUST_EDITS = [
  [
    '// ---- disturbed relief',
    'crustAt(p, dpx, dpy, fa, fb, fmin, fmax, keep, 1.0 - busy);\n  // ---- disturbed relief',
  ],
  [
    'let nB = select(',
    'irr *= mix(1.0, crustSun(l, dot(nD, l), kT), 1.0 - kT * (1.0 - TP.cr1.w * (1.0 - smoothstep(0.05, 0.3, 1.0 - nM.y))));\n  let nB = select(',
  ],
  ['if (V < 0.99', 'amb *= crustSky(l, smoothstep(0.05, 0.3, 1.0 - nM.y));\n  if (V < 0.99'],
];

export function bakeCrust(device, shader, seed, sun, amp = 0.006) {
  const n = 512,
    size = 2.0,
    mips = 10;
  const pipe = (c, e) =>
    device.createComputePipeline({
      layout: 'auto',
      compute: { module: shader(device, c, 'crust_' + e), entryPoint: e },
    });
  const pG = pipe(GEN, 'gen'),
    pD = pipe(DER, 'der'),
    pM = pipe(MIP, 'mip');
  const ub = (a) => {
    const b = device.createBuffer({ size: a.length * 4, usage: 0x48 });
    device.queue.writeBuffer(b, 0, new Float32Array(a));
    return { buffer: b };
  };
  const bg = (p, r) =>
    device.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: r.map((resource, binding) => ({ binding, resource })),
    });
  const hl = Math.hypot(sun[0], sun[2]) || 1,
    rise = Math.max(0.25, (sun[1] / hl) * 1.95);
  const tmp = device.createTexture({ size: [n, n], format: 'r32float', usage: 12 });
  const tex = device.createTexture({
    size: [n, n],
    format: 'rgba16float',
    mipLevelCount: mips,
    usage: 12,
    label: 'crust',
  });
  const v = (m) => tex.createView({ baseMipLevel: m, mipLevelCount: 1 });
  const enc = device.createCommandEncoder(),
    pass = enc.beginComputePass();
  pass.setPipeline(pG);
  pass.setBindGroup(0, bg(pG, [tmp.createView(), ub([4, size, seed, 0, amp, 0, 0, 0, 0, 0, 0, 0])]));
  pass.dispatchWorkgroups(n / 8, n / 8);
  pass.setPipeline(pD);
  pass.setBindGroup(0, bg(pD, [tmp.createView(), v(0), ub([size / n, 0.01, 1, 7, sun[0] / hl, sun[2] / hl, rise, 1])]));
  pass.dispatchWorkgroups(n / 8, n / 8);
  pass.setPipeline(pM);
  for (let m = 1; m < mips; m++) {
    const s = Math.ceil((n >> m) / 8);
    pass.setBindGroup(0, bg(pM, [v(m - 1), v(m)]));
    pass.dispatchWorkgroups(s, s);
  }
  pass.end();
  device.queue.submit([enc.finish()]);
  return tex;
}
