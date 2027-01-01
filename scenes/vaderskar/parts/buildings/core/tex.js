export const LAYERS = 16,
  SIZE = 1024;
const CODE = `
@group(0) @binding(0) var dst: texture_storage_2d_array<rgba8unorm, write>;
fn hu(x: u32) -> u32 {
  var v = x; v ^= v >> 16u; v *= 0x7feb352du; v ^= v >> 15u; v *= 0x846ca68bu; v ^= v >> 16u; return v;
}
fn hh(p: vec2i, s: u32) -> f32 {
  return f32(hu(hu(u32(p.x + 4096) * 0x9E3779B1u + s * 7919u) ^ (u32(p.y + 4096) * 0x85EBCA77u)) >> 8u) / 16777216.0;
}
fn wr(p: vec2i, per: vec2i) -> vec2i { return ((p % per) + per) % per; }
fn gn(uv: vec2f, per: vec2i, s: u32) -> f32 {
  let p = uv * vec2f(per); let i = vec2i(floor(p)); let f = fract(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var r: array<f32, 4>;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1); let a = hh(wr(i + o, per), s) * 6.2831853;
    r[k] = dot(vec2f(cos(a), sin(a)), f - vec2f(o));
  }
  return mix(mix(r[0], r[1], u.x), mix(r[2], r[3], u.x), u.y) * 1.5;
}
fn fb(uv: vec2f, per: vec2i, oct: i32, s: u32) -> f32 {
  var a = 0.5; var t = 0.0; var q = per;
  for (var i = 0; i < 6; i++) { if (i >= oct) { break; } t += a * gn(uv, q, s + u32(i) * 13u); a *= 0.5; q *= 2; }
  return t;
}
fn vo(uv: vec2f, per: vec2i, s: u32) -> vec4f {
  let p = uv * vec2f(per); let i = vec2i(floor(p)); let f = fract(p);
  var d1 = 9.0; var d2 = 9.0; var id = vec2f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec2i(x, y); let c = wr(i + o, per);
    let d = length(vec2f(o) + 0.1 + 0.8 * vec2f(hh(c, s), hh(c, s + 1u)) - f);
    if (d < d1) { d2 = d1; d1 = d; id = vec2f(hh(c, s + 2u), hh(c, s + 3u)); } else if (d < d2) { d2 = d; }
  } }
  return vec4f(d1, d2 - d1, id);
}
fn wd(d: f32, L: f32) -> f32 { return d - L * floor(d / L + 0.5); }
fn s8(x: f32) -> f32 { return clamp(x * 0.5 + 0.5, 0.0, 1.0); }

fn wood(px: vec2i, uv: vec2f, v: u32) {
  let s = 100u + v * 50u;
  let P = uv * vec2f(4.0, 1.0);
  var knot = 0.0; var push = 0.0; var halo = 0.0;
  let nk = select(select(14, 20, v == 1u), 8, v == 2u);
  for (var k = 0; k < 20; k++) {
    if (k >= nk) { break; }
    let c = vec2i(k, 1); let w = k / 3;
    var kc = vec2f((f32(w) + hh(vec2i(w, 5), s)) * 4.0 * 3.0 / f32(nk) + hh(c, s + 1u) * 0.12, hh(c, s + 2u));
    let kr = 0.006 + 0.016 * pow(hh(c, s + 3u), 2.0);
    var d = vec2f(wd(P.x - kc.x, 4.0), wd(P.y - kc.y, 1.0));
    if (abs(d.x) > 0.6 || abs(d.y) > 0.2) { continue; }
    let el = 1.0 + 1.6 * hh(c, s + 4u);
    let e = length(vec2f(d.x / el, d.y)) / kr;
    let dead = step(0.55, hh(c, s + 5u));
    let core = 1.0 - smoothstep(0.85, 1.05, e);
    let rim = dead * smoothstep(0.7, 0.95, e) * (1.0 - smoothstep(1.0, 1.3, e));
    knot = max(knot, max(core * (0.55 + 0.2 * sin(e * 14.0)), rim));
    let fl = exp(-pow(d.x / (kr * 7.0), 2.0)) * exp(-pow(d.y / (kr * 3.0), 2.0));
    push += sign(d.y) * fl * kr * 1.6 * smoothstep(0.0, kr * 0.8, abs(d.y));
    halo = max(halo, exp(-e * 0.35));
  }
  let y = P.y - push;
  let mot = fb(uv, vec2i(4, 4), 5, s + 10u);
  let warp = fb(uv, vec2i(2, 3), 4, s + 20u);
  let ph = 6.2831853 * uv.x;
  let depth = 0.13 + 0.022 * sin(ph + f32(v) * 2.0) + 0.008 * sin(ph * 2.0 + 1.0);
  let yc = (y - 0.5) + 0.015 * sin(ph + warp);
  var rr = length(vec2f(yc * (0.9 + 0.2 * f32(v)), depth)) + warp * 0.005;
  if (v == 2u) { rr = yc + 0.012 * sin(ph) + warp * 0.008 + 1.0; }
  let ringW = select(0.0055, 0.0042, v == 1u);
  let t = rr / ringW + 1.6 * sin(rr * 60.0) + 0.8 * sin(rr * 143.0 + f32(v));
  let f = fract(t);
  let rid = hh(vec2i(i32(floor(t)), 3), s + 50u);
  let late = smoothstep(0.45 + 0.25 * rid, 0.85, f) * (1.0 - smoothstep(0.92, 1.0, f)) * (0.4 + 0.8 * rid);
  let fib = fb(uv + vec2f(0.0, -push), vec2i(10, 180), 2, s + 30u) + 0.5 * fb(uv, vec2i(24, 320), 1, s + 31u);
  let streak = fb(uv + vec2f(0.0, -push) + vec2f(0.0, warp * 0.01), vec2i(4, 28), 5, s + 40u);
  var chk = 0.0;
  let nchk = 40;
  for (var k = 0; k < 40; k++) {
    let c = vec2i(k, 9);
    let cy = (f32(k) + hh(c, s)) / f32(nchk);
    var dy = wd(P.y - cy, 1.0);
    if (abs(dy) > 0.05) { continue; }
    let L = 0.15 + 1.4 * pow(hh(c, s + 1u), 2.0);
    let dx = wd(P.x - hh(c, s + 2u) * 4.0, 4.0) / L + 0.5;
    if (dx < 0.0 || dx > 1.0) { continue; }
    let jog = gn(vec2f(uv.x, f32(k) * 0.37), vec2i(16, 4), 7u) * 0.012 + gn(vec2f(uv.x, f32(k) * 0.11), vec2i(90, 4), 8u) * 0.002;
    let w = (0.001 + 0.0025 * hh(c, s + 3u) * L / 2.4) * pow(sin(dx * 3.14159), 0.6);
    chk = max(chk, 1.0 - smoothstep(w * 0.3, w + 0.001, abs(dy - jog)));
  }
  let h = 0.5 + 0.12 * late + 0.25 * fib + 0.3 * streak - 0.45 * chk + 0.1 * knot;
  textureStore(dst, px, i32(v * 2u), vec4f(clamp(late * (0.75 + 0.6 * mot), 0.0, 1.0), s8(mot * 0.8 + streak * 1.3 - halo * 0.2), chk, s8(fib * 1.3)));
  textureStore(dst, px, i32(v * 2u + 1u), vec4f(knot, 0.5, 0.5, clamp(h, 0.0, 1.0)));
}

fn rock(px: vec2i, uv: vec2f) {
  let w = uv + vec2f(fb(uv, vec2i(6), 3, 501u), fb(uv, vec2i(6), 3, 502u)) * 0.04;
  let c1 = vo(w, vec2i(7), 510u); let c2 = vo(w + 0.3, vec2i(19), 520u);
  let n = fb(uv, vec2i(5), 6, 503u); let fine = fb(uv, vec2i(96), 3, 504u);
  let cr = (1.0 - smoothstep(0.0, 0.05, c1.y)) * smoothstep(-0.2, 0.3, n + fb(uv, vec2i(8), 2, 505u));
  let h = 0.5 + 0.35 * n + 0.12 * (c1.z - 0.5) * smoothstep(0.0, 0.3, c1.y) + 0.08 * (c2.z - 0.5) + 0.08 * fine - 0.2 * cr;
  let sp = hh(px, 506u); let sp2 = hh(px / 3, 507u);
  let spk = select(select(0.5, 1.0, sp2 > 0.8 && sp > 0.3), 0.0, sp2 < 0.18 && sp > 0.4);
  let lich = s8(fb(w, vec2i(10), 5, 508u) * 1.3 + (0.6 - c2.x) * 0.3);
  textureStore(dst, px, 6, vec4f(s8(n * 0.9 + (c1.w - 0.5) * 0.3 + fine * 0.4), 0.5, 0.5, clamp(h, 0.0, 1.0)));
  textureStore(dst, px, 7, vec4f(spk, lich, cr, s8(fine * 1.5)));
}
fn general(px: vec2i, uv: vec2f) {
  let c = vo(uv + fb(uv, vec2i(8), 2, 603u) * 0.02, vec2i(16), 610u);
  textureStore(dst, px, 8, vec4f(s8(fb(uv, vec2i(4), 6, 604u) * 1.4), s8(fb(uv, vec2i(12), 5, 606u) * 1.4), s8(fb(uv, vec2i(48), 3, 605u) * 1.5), clamp(c.x, 0.0, 1.0)));
}
fn drips(uv: vec2f, per: vec2i, s: u32) -> f32 {
  let p = uv * vec2f(per); let i = vec2i(floor(p)); var o = 0.0;
  for (var k = -1; k <= 0; k++) { for (var j = -1; j <= 1; j++) {
    let c = i + vec2i(j, k); let w = wr(c, per);
    if (hh(w, s) < 0.35) { continue; }
    let head = vec2f(c) + vec2f(hh(w, s + 1u), hh(w, s + 2u));
    let L = 0.6 + 1.3 * hh(w, s + 3u);
    let t = (p.y - head.y) / L;
    if (t < 0.0 || t > 1.0) { continue; }
    let wob = gn(vec2f(uv.y, hh(w, s + 4u)), vec2i(24, 4), s + 5u) * 0.25;
    let wid = (0.12 + 0.3 * hh(w, s + 6u)) * (1.0 - 0.6 * t);
    let d = abs(p.x - head.x + wob) / wid;
    o = max(o, (1.0 - smoothstep(0.3, 1.0, d)) * (1.0 - t) * smoothstep(0.0, 0.04, t) * (0.5 + 0.5 * hh(w, s + 7u)));
  } }
  return o;
}
fn runs(px: vec2i, uv: vec2f) {
  let w = uv + vec2f(fb(uv, vec2i(3), 3, 601u) * 0.012, 0.0);
  textureStore(dst, px, 9, vec4f(s8(fb(w, vec2i(24, 2), 4, 602u) * 1.4), s8(fb(w, vec2i(90, 4), 3, 607u) * 1.5), drips(uv, vec2i(40, 5), 620u), s8(fb(uv, vec2i(5, 3), 4, 608u) * 1.4)));
}
fn lichen(px: vec2i, uv: vec2f) {
  var f = 0.0; var id = 0.0;
  let wob = vec2f(fb(uv, vec2i(32), 3, 901u), fb(uv, vec2i(32), 3, 902u)) * 0.012;
  for (var l = 0; l < 3; l++) {
    let per = 10 << u32(l); let p = (uv + wob * (1.0 + f32(l) * 0.3)) * f32(per); let i = vec2i(floor(p));
    let s = 910u + u32(l) * 10u;
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let c = wr(i + vec2i(x, y), vec2i(per));
      let d = length(vec2f(i + vec2i(x, y)) + vec2f(hh(c, s), hh(c, s + 1u)) - p);
      let r = 0.25 + 0.6 * hh(c, s + 2u) * hh(c, s + 3u) + 0.1;
      let gate = hh(c, s + 4u);
      let v = clamp(1.0 - d / r, 0.0, 1.0) * (0.35 + 0.65 * gate);
      if (v > f) { f = v; id = hh(c, s + 5u); }
    } }
  }
  let sp = vo(uv, vec2i(160), 950u);
  let crust = clamp(s8(fb(uv, vec2i(64), 3, 951u) * 1.5) * 0.7 + (1.0 - sp.x) * 0.4, 0.0, 1.0);
  let m = vo(uv + wob, vec2i(48), 960u);
  textureStore(dst, px, 10, vec4f(f, id, crust, clamp((1.0 - m.x) * 0.6 + s8(fb(uv, vec2i(24), 4, 961u) * 1.4) * 0.6, 0.0, 1.0)));
}
fn peel(px: vec2i, uv: vec2f) {
  let a = fb(uv, vec2i(6, 40), 5, 1001u);
  let b = fb(uv, vec2i(3, 10), 4, 1002u);
  let c = vo(uv + vec2f(a * 0.01, 0.0), vec2i(24, 96), 1003u);
  let cr = vo(uv + a * 0.004, vec2i(60, 200), 1004u);
  let f = s8(a * 0.9 + b * 0.8) + (c.z - 0.5) * 0.18;
  textureStore(dst, px, 11, vec4f(clamp(f, 0.0, 1.0), c.w, 1.0 - smoothstep(0.0, 0.12, cr.y), s8(fb(uv, vec2i(8, 16), 4, 1005u) * 1.4)));
}
fn granH(uv: vec2f) -> f32 {
  let c = vo(uv, vec2i(128), 1101u);
  return 0.5 + 0.25 * fb(uv, vec2i(64), 3, 1102u) + 0.25 * (0.5 - c.x) + 0.15 * fb(uv, vec2i(8), 3, 1103u);
}
fn gran(px: vec2i, uv: vec2f) {
  let h = granH(uv);
  let c = vo(uv, vec2i(200), 1104u);
  textureStore(dst, px, 12, vec4f(clamp(c.z * 0.6 + hh(px, 1105u) * 0.4, 0.0, 1.0), 0.5, 0.5, clamp(h, 0.0, 1.0)));
  let p = vo(uv, vec2i(70), 1106u);
  let pit = (1.0 - smoothstep(0.05, 0.3, p.x)) * step(0.7, p.z);
  let tw = fb(uv + vec2f(fb(uv, vec2i(4), 2, 1107u) * 0.1), vec2i(6, 14), 4, 1108u);
  textureStore(dst, px, 13, vec4f(pit, s8(fb(uv, vec2i(10), 5, 1109u) * 1.4), hh(px / 2, 1110u), s8(tw * 1.4)));
}
fn metalL(px: vec2i, uv: vec2f) {
  let c = vo(uv, vec2i(40), 1201u);
  let h = 0.5 + 0.5 * fb(uv, vec2i(5), 3, 1202u) + 0.1 * fb(uv, vec2i(20), 2, 1203u);
  textureStore(dst, px, 14, vec4f(c.z, 0.5, 0.5, clamp(h, 0.0, 1.0)));
}
fn fibre(px: vec2i, uv: vec2f) {
  let q = uv * 256.0; let wv = 0.5 + 0.25 * sin(q.x * 6.2832) * sign(sin(q.y * 3.1416)) + 0.25 * sin(q.y * 6.2832);
  textureStore(dst, px, 15, vec4f(wv, s8(fb(uv, vec2i(8, 128), 2, 1301u) * 1.5), s8(fb(uv, vec2i(6, 160), 3, 1302u) * 1.5), s8(fb(uv, vec2i(4, 6), 3, 1303u) * 1.5)));
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let dim = textureDimensions(dst);
  if (id.x >= dim.x || id.y >= dim.y) { return; }
  let px = vec2i(id.xy); let uv = (vec2f(id.xy) + 0.5) / vec2f(dim);
  switch id.z {
    case 0u, 1u, 2u: { wood(px, uv, id.z); }
    case 3u: { rock(px, uv); }
    case 4u: { general(px, uv); }
    case 5u: { runs(px, uv); }
    case 6u: { lichen(px, uv); }
    case 7u: { peel(px, uv); }
    case 8u: { gran(px, uv); }
    case 9u: { metalL(px, uv); }
    default: { fibre(px, uv); }
  }
}`;
const SLOPE = `
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var dst: texture_storage_2d_array<rgba8unorm, write>;
fn H(p: vec2i, l: i32) -> f32 { return textureLoad(src, (p + 1024) % 1024, l, 0).a; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy); let l = i32(id.z);
  var c = textureLoad(src, p, l, 0);
  var k = vec2f(0.0);
  switch l {
    case 1, 3, 5: { k = vec2f(1.2, 2.4); }
    case 6: { k = vec2f(7.0); }
    case 12: { k = vec2f(3.0); }
    case 14: { k = vec2f(30.0); }
    default: {}
  }
  if (k.x > 0.0) {
    let g = vec2f(H(p + vec2i(1, 0), l) - H(p - vec2i(1, 0), l), H(p + vec2i(0, 1), l) - H(p - vec2i(0, 1), l));
    let n = clamp(-g * k, vec2f(-1.0), vec2f(1.0));
    c = vec4f(c.r, n * 0.5 + 0.5, c.a);
  }
  textureStore(dst, p, l, c);
}`;
export const DOWN = `
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var dst: texture_storage_2d_array<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(dst))) { return; }
  let p = vec2i(id.xy) * 2;
  textureStore(dst, id.xy, id.z, 0.25 * (textureLoad(src, p, id.z, 0) + textureLoad(src, p + vec2i(1, 0), id.z, 0) + textureLoad(src, p + vec2i(0, 1), id.z, 0) + textureLoad(src, p + vec2i(1, 1), id.z, 0)));
}`;
export function bakeTextures(dev) {
  const mips = 11,
    U = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING;
  const tex = dev.createTexture({
    label: 'bld.mat',
    size: [SIZE, SIZE, LAYERS],
    format: 'rgba8unorm',
    mipLevelCount: mips,
    usage: U,
  });
  const pipe = (code, label) =>
    dev.createComputePipelineAsync({
      label,
      layout: 'auto',
      compute: { module: dev.createShaderModule({ code, label }), entryPoint: 'main' },
    });
  const ready = Promise.all([pipe(CODE, 'bld.bake'), pipe(SLOPE, 'bld.slope'), pipe(DOWN, 'bld.mip')]).then(
    ([pb, ps, pd]) => {
      const tmp = dev.createTexture({ size: [SIZE, SIZE, LAYERS], format: 'rgba8unorm', usage: U });
      const enc = dev.createCommandEncoder();
      const mv = (t, m) => t.createView({ dimension: '2d-array', baseMipLevel: m, mipLevelCount: 1 });
      const run = (p, res, n, z) => {
        const c = enc.beginComputePass();
        c.setPipeline(p);
        c.setBindGroup(
          0,
          dev.createBindGroup({
            layout: p.getBindGroupLayout(0),
            entries: res.map((r, binding) => ({ binding, resource: r })),
          }),
        );
        c.dispatchWorkgroups(Math.ceil(n / 8), Math.ceil(n / 8), z);
        c.end();
      };
      run(pb, [mv(tmp, 0)], SIZE, 11);
      run(ps, [mv(tmp, 0), mv(tex, 0)], SIZE, LAYERS);
      for (let m = 1; m < mips; m++) run(pd, [mv(tex, m - 1), mv(tex, m)], Math.max(1, SIZE >> m), LAYERS);
      dev.queue.submit([enc.finish()]);
      dev.queue.onSubmittedWorkDone().then(() => tmp.destroy());
    },
  );
  return { tex, view: tex.createView({ dimension: '2d-array' }), ready };
}
