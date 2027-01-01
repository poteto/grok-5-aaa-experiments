import { HASH, mipChain } from './gpu.js';

const N3 =
  HASH +
  /* wgsl */ `
fn h3(i: vec3i, n: vec3i, s: u32) -> vec3f {
  let w = ((i % n) + n) % n; return hash3(vec3u(w) + vec3u(s * 977u, s * 131u, 7u));
}
fn g3(p: vec3f, n: vec3i, s: u32) -> f32 {
  let i = vec3i(floor(p)); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); var r = 0.0;
  for (var k = 0; k < 8; k++) {
    let o = vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1); let gr = normalize(h3(i + o, n, s) - 0.5 + 1e-3);
    let w = mix(1.0 - u, u, vec3f(o)); r += dot(gr, f - vec3f(o)) * w.x * w.y * w.z;
  }
  return r;
}
fn f3(uv: vec3f, n0: vec3i, oct: i32, s: u32) -> f32 { var r = 0.0; var a = 0.5; var n = n0; var t = 0.0;
  for (var k = 0; k < oct; k++) { r += a * g3(uv * vec3f(n), n, s + u32(k)); t += a; n *= 2; a *= 0.5; } return r / t; }

fn w3(p: vec3f, n: vec3i, s: u32) -> vec3f {
  let i = vec3i(floor(p)); let f = fract(p); var d1 = 9.0; var d2 = 9.0; var id = 0.0;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
        let o = vec3i(x, y, z); let h = h3(i + o, n, s); let c = vec3f(o) + 0.1 + 0.8 * h - f; let d = dot(c, c);
        if (d < d1) { d2 = d1; d1 = d; id = fract(h.x * 7.13 + h.y * 3.7); } else if (d < d2) { d2 = d; } } } }
  return vec3f(sqrt(d1), sqrt(d2) - sqrt(d1), id);
}`;

const VOL =
  N3 +
  /* wgsl */ `
@group(0) @binding(0) var outT: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = f32(textureDimensions(outT).x); let uv = (vec3f(g) + 0.5) / n;
  let w = vec3f(f3(uv, vec3i(4), 2, 50u), f3(uv, vec3i(4), 2, 60u), f3(uv, vec3i(4), 2, 70u));
  let q = uv + w * 0.08;
  let a = f3(q, vec3i(4), 5, 1u); let b = f3(q + 0.37, vec3i(6), 4, 11u);
  let c1 = w3(q * 8.0, vec3i(8), 31u); let c2 = w3(q * 16.0 + 0.3, vec3i(16), 32u);
  let cl = (1.0 - smoothstep(0.1, 0.9, c1.x)) * (0.5 + 0.5 * c1.z) * 0.6 + (1.0 - smoothstep(0.1, 0.8, c2.x)) * (0.4 + 0.6 * c2.z) * 0.5;
  var rg = 0.0; var am = 0.5; var m = 4;
  for (var k = 0; k < 4; k++) {
    let v = 1.0 - abs(g3(q * f32(m) + 0.1, vec3i(m), 40u + u32(k))) * 2.2; rg += am * v * v; m *= 2; am *= 0.5;
  }
  textureStore(outT, g, saturate(vec4f(a * 2.2 + 0.5, b * 2.2 + 0.5, (cl - 0.42) * 1.6 + 0.5, (rg - 0.5) * 1.8 + 0.5)));
}`;

const VOL2 =
  N3 +
  /* wgsl */ `
@group(0) @binding(0) var outT: texture_storage_3d<rgba8unorm, write>;
fn hgt(uv: vec3f) -> f32 { return f3(uv, vec3i(8), 3, 101u); }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = f32(textureDimensions(outT).x); let uv = (vec3f(g) + 0.5) / n; let e = 1.0 / n;
  let h = hgt(uv);
  let gr = vec3f(hgt(uv + vec3f(e, 0, 0)) - hgt(uv - vec3f(e, 0, 0)), hgt(uv + vec3f(0, e, 0)) - hgt(uv - vec3f(0, e, 0)), hgt(uv + vec3f(0, 0, e)) - hgt(uv - vec3f(0, 0, e))) / (2.0 * e);
  textureStore(outT, g, saturate(vec4f(gr / 60.0 + 0.5, h * 2.0 + 0.5)));
}`;

const FOAM =
  HASH +
  /* wgsl */ `
@group(0) @binding(0) var outT: texture_storage_2d<rgba8unorm, write>;
fn h2(i: vec2i, n: i32, s: u32) -> vec3f { let w = ((i % n) + n) % n; return hash3(vec3u(vec2u(w), s * 7919u + 3u)); }
fn per(uv: vec2f, n: i32, s: u32) -> f32 {
  let p = uv * f32(n); let c = vec2i(floor(p)); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var r = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1); let a = h2(c + o, n, s).x * 6.2832; let w = mix(1.0 - u, u, vec2f(o));
    r += dot(vec2f(cos(a), sin(a)), f - vec2f(o)) * w.x * w.y;
  }
  return r;
}
fn fbm(uv: vec2f, n0: i32, oct: i32, s: u32) -> f32 {
  var r = 0.0; var a = 0.5; var n = n0; var t = 0.0;
  for (var k = 0; k < oct; k++) {
    r += a * per(uv, n, s + u32(k)); t += a; n *= 2; a *= 0.55;
  }
  return r / t;
}

fn bub(uv: vec2f, n: i32, s: u32, fill: f32) -> vec3f {
  let p = uv * f32(n); let c = vec2i(floor(p)); let f = fract(p); var o3 = vec3f(0.0, 0.0, 1.0); var best = 9.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
      let o = vec2i(i, j); let h = h2(c + o, n, s); let k = h2(c + o, n, s + 77u);
      let R = (0.18 + 0.5 * k.x * k.x) * fill;
      let d = length(vec2f(o) + h.xy - f) / R;
      if (d < best) {
        best = d;
        o3 = vec3f(sqrt(max(1.0 - d * d, 0.0)), smoothstep(0.55, 0.95, d) * (1.0 - smoothstep(0.95, 1.15, d)), select(1.0, k.y * 0.95, d < 1.1));
      }
    } }
  return o3;
}
fn cellw(uv: vec2f, n: i32, s: u32) -> vec2f {
  let p = uv * f32(n); let c = vec2i(floor(p)); let f = fract(p); var d1 = 9.0; var d2 = 9.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let o = vec2i(i, j); let h = h2(c + o, n, s); let d = length(vec2f(o) + 0.1 + 0.8 * h.xy - f);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; } } }
  return vec2f(d1, d2 - d1);
}

fn fleck(uv: vec2f, n: i32, s: u32) -> vec2f {
  let p = uv * f32(n); let c = vec2i(floor(p)); let f = fract(p); var best = 0.0; var dome = 0.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
      let o = vec2i(i, j); let h = h2(c + o, n, s); let k = h2(c + o, n, s + 77u);
      let R = 0.16 + 0.42 * k.x * k.x;
      var d = vec2f(o) + h.xy - f;
      let an = k.z * 6.283; let cs = vec2f(cos(an), sin(an));
      d = vec2f(dot(d, cs), dot(d, vec2f(-cs.y, cs.x)) * (1.0 + 0.8 * h.z));
      let r = length(d) / R;
      let sh = 1.0 - smoothstep(0.45, 1.15, r);
      best = max(best, sh * (0.35 + 0.65 * k.y));
      dome = max(dome, sqrt(max(1.0 - r * r, 0.0)));
    } }
  return vec2f(best, dome);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = f32(textureDimensions(outT).x); let uv = (vec2f(g.xy) + 0.5) / n;
  let w = vec2f(fbm(uv, 5, 4, 1u), fbm(uv, 5, 4, 11u)); let w2 = vec2f(fbm(uv, 20, 3, 21u), fbm(uv, 20, 3, 31u));
  let q = uv + w * 0.07 + w2 * 0.02;
  let broad = fbm(q, 4, 5, 41u); let mid = fbm(q + 0.3, 12, 4, 51u); let fine = fbm(q + 0.6, 48, 3, 57u);
  let c1 = cellw(q, 12, 71u); let c2 = cellw(q + 0.4, 28, 72u); let c3 = cellw(q + 0.1, 64, 73u);
  let web = (1.0 - smoothstep(0.0, 0.45, c1.y)) * 0.4 + (1.0 - smoothstep(0.0, 0.5, c2.y)) * 0.35 + (1.0 - smoothstep(0.0, 0.6, c3.y)) * 0.25;
  let th = 0.5 + (web - 0.42) * 0.55 + broad * 0.9 + mid * 1.1 + fine * 0.8;
  let f1 = fleck(uv + w * 0.03 + w2 * 0.01, 22, 61u); let f2 = fleck(uv + w * 0.03 + 0.2, 48, 62u);
  let f3 = fleck(uv + 0.5, 100, 63u);
  let fl = max(max(f1.x, f2.x * 0.92), f3.x * 0.8);
  let dome = max(max(f2.y, f3.y * 0.8), (1.0 - smoothstep(0.0, 0.8, c3.x)) * 0.6);
  let ql = uv + w * 0.16 + w2 * 0.035;
  let d1 = cellw(ql, 9, 81u); let d2 = cellw(ql + 0.4, 20, 82u); let d3 = cellw(ql + 0.1, 44, 83u);
  let web1 = exp(-d1.y * 3.2); let web2 = exp(-d2.y * 3.0); let web3 = exp(-d3.y * 2.6);
  let lace = 0.12 + 0.5 * web1 + 0.3 * web2 + 0.18 * web3 + mid * 0.5 + fine * 0.4 + 0.1 * fl;
  textureStore(outT, g.xy, saturate(vec4f(th, dome, lace, 0.5 + broad * 2.4)));
}`;

const STREAK =
  N3 +
  /* wgsl */ `
@group(0) @binding(0) var outT: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = f32(textureDimensions(outT).x); let uv = (vec3f(g) + 0.5) / n;
  let w = vec3f(g3(uv * vec3f(4, 2, 4), vec3i(4, 2, 4), 90u), 0.0, g3(uv * vec3f(4, 2, 4), vec3i(4, 2, 4), 91u));
  let q = uv + w * 0.025;
  let a = f3(q, vec3i(20, 2, 20), 2, 101u);
  let b = f3(q + 0.3, vec3i(9, 2, 9), 3, 111u);
  let c = w3(q * vec3f(10, 4, 10), vec3i(10, 4, 10), 121u);
  let cl = (1.0 - smoothstep(0.1, 0.85, c.x)) * (0.4 + 0.6 * c.z);
  let d = g3(q * vec3f(24, 3, 24), vec3i(24, 3, 24), 131u);
  textureStore(outT, g, saturate(vec4f(a * 2.6 + 0.5, b * 2.6 + 0.5, (cl - 0.3) * 1.8 + 0.5, d * 1.8 + 0.5)));
}`;

export async function bakeNoise(g, drop = [0, 0]) {
  const [a, b, c, st] = await Promise.all([
    g.compute('vol', VOL, 'V'),
    g.compute('vol2', VOL2, 'V'),
    g.compute('foam', FOAM, 'E'),
    g.compute('streak', STREAK, 'V'),
  ]);
  const v0 = (t) => t.createView({ baseMipLevel: 0, mipLevelCount: 1 });
  const make = async (pipe, n, mips, k, is3) => {
    const T = is3 ? g.stex3 : g.stex,
      sz = (s) => (is3 ? [s, s, s] : [s, s]),
      w = is3 ? 4 : 8,
      kind = is3 ? '3d' : '2d';
    const tex = T(sz(n >> k), 'rgba8unorm', { mipLevelCount: mips - k });
    const chain = await mipChain(g, tex, kind);
    let top = tex,
      first = null;
    if (k) {
      top = T(sz(n), 'rgba8unorm');
      const mp = g._mips[kind + 'rgba8unorm'];
      first = mp.bind([v0(top), v0(tex)]);
    }
    const e = g.dev.createCommandEncoder(),
      p = e.beginComputePass(),
      s = n >> k;
    g.dispatch(p, pipe, pipe.bind([v0(top)]), n / w, n / w, is3 ? n / w : 1);
    if (first) g.dispatch(p, g._mips[kind + 'rgba8unorm'], first, s / w, s / w, is3 ? s / w : 1);
    chain(p);
    p.end();
    g.dev.queue.submit([e.finish()]);
    if (k) top.destroy();
    return tex;
  };
  const vol = await make(a, 128, 6, drop[0], true),
    nrm = await make(b, 128, 6, drop[0], true);
  const foam = await make(c, 1024, 11, drop[1], false),
    streak = await make(st, 128, 6, drop[0], true);
  return { vol, nrm, foam, streak };
}
