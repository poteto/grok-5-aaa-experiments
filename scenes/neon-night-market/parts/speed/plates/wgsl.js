const HEAD = /* wgsl */ `
struct Q { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vq(@builtin(vertex_index) i: u32) -> Q { var o: Q; let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); o.pos = vec4f(p * 2.0 - 1.0, 0, 1); o.uv = vec2f(p.x, 1.0 - p.y); return o; }
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn clean(c: vec3f) -> vec3f { var v = clamp(c, vec3f(0), vec3f(2000)); if (any(c != c)) { v = vec3f(0); } return v; }
//
fn bend(x: f32, c: f32) -> f32 { return x * (1.0 + c) / max(1.0 + c * x, 0.05); }
//
fn enc(r: vec4f) -> vec4f { return sqrt(clamp(r, vec4f(0), vec4f(4)) * 0.25); }
fn dec(r: vec4f) -> vec4f { return r * r * 4.0; }
`;

export const BAKE =
  HEAD +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> P: array<vec4f, 4>;
@group(0) @binding(1) var t0: texture_2d<f32>;
@group(0) @binding(2) var t1: texture_2d<f32>;
@group(0) @binding(3) var t2: texture_2d<f32>;
@group(0) @binding(4) var smp: sampler;
@group(0) @binding(5) var z0: texture_depth_2d;

fn ld(t: texture_2d<f32>, p: vec2i) -> vec4f { return textureLoad(t, clamp(p, vec2i(0), vec2i(textureDimensions(t)) - 1), 0); }

//
@fragment fn fadd(q: Q) -> @location(0) vec4f {
  let c = clean(textureLoad(t0, vec2i(q.pos.xy), 0).rgb);
  let w = P[0].x / (1.0 + P[0].y * lum(c));
  return vec4f(c * w, w);
}
@fragment fn fmean(q: Q) -> @location(0) vec4f { let c = textureLoad(t0, vec2i(q.pos.xy), 0); return vec4f(c.rgb / max(c.a, 1e-8), 1); }
@fragment fn fdepth(q: Q) -> @location(0) vec4f { return vec4f(textureLoad(z0, vec2i(q.pos.xy), 0) * select(1.0, P[0].x, P[0].x > 0.0), 0, 0, 1); }

//
@fragment fn ffire(q: Q) -> @location(0) vec4f {
  let p = vec2i(q.pos.xy);
  let b = clean(ld(t0, p).rgb); let a = max(clean(ld(t1, p).rgb) - b, vec3f(0)); let h = max(clean(ld(t2, p).rgb) - b, vec3f(0));
  let s = P[0].x; let w = vec3f(0.4, 0.4, 0.2);
  let A = dot(a, w); let Hh = dot(h, w);
  var c = 0.0;
  if (A > 1e-5) { let r = clamp(Hh / A, s * 0.6, 0.97); c = clamp((r - s) / (s * (1.0 - r)), -0.6, 60.0); }
  return vec4f(a, c);
}

//
@fragment fn fbasis(q: Q) -> @location(0) vec4f {
  let p = vec2i(q.pos.xy);
  let a = clean(ld(t0, p).rgb); let dl = max(clean(ld(t1, p).rgb) - a, vec3f(0));
  let f = ld(t2, p);
  let g = max(bend(P[0].x, f.a), 1e-3);
  var v = dl / (g * max(P[1].rgb, vec3f(0.2)));
  //
  v = mix(f.rgb, min(v, f.rgb * 4.0 + vec3f(P[0].z)), P[0].y);
  return vec4f(v, 1);
}
@fragment fn fbend(q: Q) -> @location(0) vec4f { return vec4f(textureLoad(t0, vec2i(q.pos.xy), 0).a, 0, 0, 1); }

//
fn box(t: texture_2d<f32>, uv: vec2f) -> vec3f {
  let n = i32(P[0].z); let dim = vec2f(textureDimensions(t)); var acc = vec3f(0);
  for (var j = 0; j < 8; j++) { if (j >= n) { break; } for (var i = 0; i < 8; i++) { if (i >= n) { break; }
    let o = (vec2f(f32(i), f32(j)) + 0.5) / f32(n) - 0.5;
    acc += min(clean(textureSampleLevel(t, smp, uv + o * P[0].xy / dim, 0.0).rgb), vec3f(P[0].w)); } }
  return acc / f32(n * n);
}
@fragment fn fbox(q: Q) -> @location(0) vec4f { return vec4f(box(t0, q.uv), 1); }
//
fn sratio(p: vec2i) -> vec3f {
  var a = vec3f(0); var b = vec3f(0);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) { let w = select(0.5, 1.0, i == 0 && j == 0); a += ld(t0, p + vec2i(i, j)).rgb * w; b += ld(t1, p + vec2i(i, j)).rgb * w; } }
  let e = vec3f(P[0].x);
  return (a + e) / (b + e);
}
@fragment fn fkey(q: Q) -> @location(0) vec4f { return enc(vec4f(sratio(vec2i(q.pos.xy)), 1.0)); }
`;

export const BAKE2 =
  HEAD +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> P: array<vec4f, 4>;
@group(0) @binding(1) var t0: texture_2d<f32>; //
@group(0) @binding(2) var t1: texture_2d<f32>; //
@group(0) @binding(3) var t2: texture_2d<f32>;
@group(0) @binding(4) var t3: texture_2d<f32>;
fn ld(t: texture_2d<f32>, p: vec2i) -> vec3f { return textureLoad(t, clamp(p, vec2i(0), vec2i(textureDimensions(t)) - 1), 0).rgb; }
//
@fragment fn fcheck(q: Q) -> @location(0) vec4f {
  let second = q.uv.x >= 0.5; let uv = vec2f(fract(q.uv.x * 2.0), q.uv.y);
  let dim = vec2f(textureDimensions(t0)); var acc = vec3f(0);
  for (var j = 0; j < 6; j++) { for (var i = 0; i < 6; i++) {
    let o = (vec2f(f32(i), f32(j)) + 0.5) / 6.0 - 0.5; let p = vec2i((uv + o * P[0].yz) * dim);
    let c = clean(select(ld(t0, p), ld(t1, p), second)) * P[0].x;
    acc += sqrt(c / (1.0 + c)); } }
  return vec4f(acc / 36.0, 1);
}
`;

export const MIXHEAD =
  HEAD +
  /* wgsl */ `
struct M { f: vec4f, k: vec4f, g: vec4f, b: vec4f }; //
@group(0) @binding(0) var<uniform> m: M;
@group(0) @binding(1) var tB: texture_2d<f32>;
@group(0) @binding(2) var tF: texture_2d_array<f32>;
@group(0) @binding(3) var tC: texture_2d<f32>;
@group(0) @binding(4) var tZ: texture_2d<f32>;
@group(0) @binding(5) var tK: texture_2d_array<f32>;
@group(0) @binding(6) var smp: sampler;
struct O { @location(0) c: vec4f, @builtin(frag_depth) z: f32 };
fn keyAt(uv: vec2f) -> vec4f {
  if (m.k.w < 0.5) { return vec4f(1); }
  return dec(mix(textureSampleLevel(tK, smp, uv, i32(m.f.y), 0.0), textureSampleLevel(tK, smp, uv, i32(m.f.z), 0.0), m.f.w));
}
fn mixAt(p: vec2i, uv: vec2f) -> vec3f {
  let r = keyAt(uv);
  var c = textureLoad(tB, p, 0).rgb * r.rgb;
  if (m.f.x > 0.0) {
    var f = textureLoad(tF, p, i32(m.b.x), 0).rgb;
    if (m.b.z > 0.002) { f = mix(f, textureLoad(tF, p, i32(m.b.y), 0).rgb, m.b.z); }
    c += f * bend(m.f.x, textureLoad(tC, p, 0).r) * m.k.rgb;
  }
  return c * m.g.rgb;
}
`;
export const MIX =
  MIXHEAD +
  /* wgsl */ `
@fragment fn fmix(q: Q) -> O {
  let p = vec2i(q.pos.xy); var o: O; o.c = vec4f(mixAt(p, q.uv), 1); o.z = textureLoad(tZ, p, 0).r; return o;
}
`;

export const PROJ =
  HEAD +
  /* wgsl */ `
struct Pl { vp: mat4x4f, w: vec4f }; //
struct PU { f: vec4f, k: vec4f, b: vec4f, eye: vec4f, rx: vec4f, ry: vec4f, rz: vec4f, o: vec4f, pl: array<Pl, 4>, ord: vec4f }; //
@group(0) @binding(0) var<uniform> u: PU;
@group(0) @binding(1) var tB: texture_2d_array<f32>;
@group(0) @binding(2) var tF: texture_2d_array<f32>;
@group(0) @binding(3) var tC: texture_2d_array<f32>;
@group(0) @binding(4) var tZ: texture_2d_array<f32>;
@group(0) @binding(5) var tK: texture_2d_array<f32>;
@group(0) @binding(6) var smp: sampler;
@group(0) @binding(7) var zNow: texture_depth_2d;

fn shade(uv: vec2f, i: i32) -> vec3f {
  let P = u.pl[i].w; let L = i32(P.w);
  var c = textureSampleLevel(tB, smp, uv, L, 0.0).rgb;
  if (u.k.w > 0.5) { let o = i32(P.z);
    c *= dec(mix(textureSampleLevel(tK, smp, uv, o + i32(u.f.y), 0.0), textureSampleLevel(tK, smp, uv, o + i32(u.f.z), 0.0), u.f.w)).rgb; }
  if (u.f.x > 0.0) { let o = i32(P.y);
    var f = textureSampleLevel(tF, smp, uv, o + i32(u.b.x), 0.0).rgb;
    if (u.b.z > 0.002) { f = mix(f, textureSampleLevel(tF, smp, uv, o + i32(u.b.y), 0.0).rgb, u.b.z); }
    c += f * bend(u.f.x, textureSampleLevel(tC, smp, uv, L, 0.0).r) * u.k.rgb; }
  return c;
}

//
//
fn fill(X: vec3f, n: i32, tol: f32, best: i32, bestUv: vec2f) -> vec3f {
  let dim = vec2f(textureDimensions(tZ)); let sc = dim.y / 800.0; let lim = tol * 4.0;
  var altE = 1e9; var altUv = bestUv; var altI = best;
  var D8 = array<vec2f, 8>(vec2f(1, 0), vec2f(0.7071, 0.7071), vec2f(0, 1), vec2f(-0.7071, 0.7071), vec2f(-1, 0), vec2f(-0.7071, -0.7071), vec2f(0, -1), vec2f(0.7071, -0.7071));
  var first = 0; for (var i = 1; i < 4; i++) { if (i < n && u.pl[i].w.x > u.pl[first].w.x) { first = i; } }
  for (var j = 0; j < 4; j++) {
    if (j >= n) { break; }
    let i = (first + j) % n;
    let c = u.pl[i].vp * vec4f(X, 1.0);
    if (c.w <= 0.0) { continue; }
    let s = c.xyz / c.w; let uv = vec2f(s.x * 0.5 + 0.5, 0.5 - s.y * 0.5);
    if (any(uv < vec2f(-0.02)) || any(uv > vec2f(1.02))) { continue; }
    let L = i32(u.pl[i].w.w);
    var acc = vec3f(0); var sum = 0.0; var rad = 2.0 * sc; var hit = uv;
    for (var r = 0; r < 5; r++) {
      for (var k = 0; k < 8; k += 2) {
        let q = clamp(uv + D8[k + (r & 1)] * rad / dim, vec2f(0.0), vec2f(1.0));
        let g4 = textureGather(0, tZ, smp, q, L) * u.o.z;
        let e4 = abs(g4 - s.z) / s.z;
        let e = min(min(e4.x, e4.y), min(e4.z, e4.w));
        if (e < lim) {
          var o = vec2f(0, 1); if (e4.y == e) { o = vec2f(1, 1); } else if (e4.z == e) { o = vec2f(1, 0); } else if (e4.w == e) { o = vec2f(0, 0); }
          let tc = clamp(vec2i(floor(q * dim - 0.5) + o), vec2i(0), vec2i(dim) - 1);
          let w = 1.0 / (1.0 + e / tol); acc += textureLoad(tB, tc, L, 0).rgb * w; sum += w; hit = (vec2f(tc) + 0.5) / dim;
        }
        //
        let g = min(min(g4.x, g4.y), min(g4.z, g4.w));
        let fe = select(e, e * 0.3, g < s.z) + rad * 0.002;
        if (fe < altE) { altE = fe; altUv = q; altI = i; }
      }
      if (sum > 0.0) {
        //
        return max(acc / sum + shade(hit, i) - textureSampleLevel(tB, smp, hit, L, 0.0).rgb, vec3f(0));
      }
      rad *= 2.1;
    }
  }
  return shade(altUv, altI);
}

//
struct Hit { uv: vec2f, w: f32, merit: f32, at: vec2f };
fn hit(i: i32, X: vec4f, dim: vec2f, tol: f32) -> Hit {
  var h: Hit; h.w = 0.0; h.merit = 1e9; h.uv = vec2f(0.5); h.at = vec2f(0.5);
  let vw = u.pl[i].w.x;
  let c = u.pl[i].vp * X;
  let s = c.xyz / max(c.w, 1e-4);
  let uv = vec2f(s.x * 0.5 + 0.5, 0.5 - s.y * 0.5);
  if (c.w <= 0.0 || any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return h; }
  let g = textureGather(0, tZ, smp, uv, i32(u.pl[i].w.w)) * u.o.z;
  let e = abs(g - s.z) / s.z;
  let gmin = min(min(g.x, g.y), min(g.z, g.w)); let gmax = max(max(g.x, g.y), max(g.z, g.w));
  let emin = min(min(e.x, e.y), min(e.z, e.w));
  h.merit = emin - vw * 0.01; h.at = uv; h.uv = uv;
  //
  let span = (gmax - gmin) / max(gmax, 1e-7);
  let inside = max(max(gmin - s.z, s.z - gmax), 0.0) / s.z;
  let flat_ = (1.0 - smoothstep(u.rz.w, u.rz.w * 1.6, span)) * (1.0 - smoothstep(tol, tol * 2.5, inside));
  var w = vw * flat_;
  if (flat_ < 0.5) {
    let ok = vec4f(1) - smoothstep(vec4f(tol), vec4f(tol * 2.5), e);
    let any4 = max(max(ok.x, ok.y), max(ok.z, ok.w));
    if (any4 > 0.0) {
      //
      let tc = uv * dim - 0.5; let b0 = floor(tc); let fr = tc - b0;
      let bw = vec4f((1.0 - fr.x) * fr.y, fr.x * fr.y, fr.x * (1.0 - fr.y), (1.0 - fr.x) * (1.0 - fr.y));
      let k = (bw + 0.02) * ok; let ks = max(k.x + k.y + k.z + k.w, 1e-5);
      let o = vec2f(k.y + k.z, k.x + k.y) / ks;
      h.uv = (b0 + o + 0.5) / dim;
      w = max(w, vw * any4 * u.ry.w);
    }
  }
  let ed = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  h.w = w * (smoothstep(0.0, 0.02, ed) + 0.001);
  return h;
}

//
//
@fragment fn fproj(q: Q) -> @location(0) vec4f {
  let p = vec2i(q.pos.xy);
  let z = max(textureLoad(zNow, p, 0), 1e-6);
  let ndc = vec2f(q.uv.x * 2.0 - 1.0, 1.0 - q.uv.y * 2.0);
  let X = vec4f(u.eye.xyz + (u.rz.xyz + u.rx.xyz * ndc.x + u.ry.xyz * ndc.y) * (0.05 / z), 1.0);
  let dim = vec2f(textureDimensions(tZ));
  let n = i32(u.o.x); let tol = u.o.y; let cut = u.eye.w;
  let i0 = i32(u.ord.x); let i1 = i32(u.ord.y); let i2 = i32(u.ord.z); let i3 = i32(u.ord.w);
  var h0 = hit(i0, X, dim, tol); var h1: Hit; var h2: Hit; var h3: Hit;
  h1.merit = 1e9; h2.merit = 1e9; h3.merit = 1e9;
  var tot = h0.w; var rest = 0.0;
  if (n > 1) {
    if (u.pl[i1].w.x > cut * tot) { h1 = hit(i1, X, dim, tol); tot += h1.w;
      if (n > 2) {
        if (u.pl[i2].w.x > cut * tot) { h2 = hit(i2, X, dim, tol); tot += h2.w;
          if (n > 3) {
            if (u.pl[i3].w.x > cut * tot) { h3 = hit(i3, X, dim, tol); tot += h3.w; } else { rest = u.pl[i3].w.x; }
          }
        } else { rest = u.pl[i2].w.x + u.pl[i3].w.x; }
      }
    } else { rest = u.pl[i1].w.x + u.pl[i2].w.x + u.pl[i3].w.x; }
  }
  if (tot <= 1e-6) {
    var best = i0; var bestE = h0.merit; var bestUv = h0.at;
    if (h1.merit < bestE) { best = i1; bestE = h1.merit; bestUv = h1.at; }
    if (h2.merit < bestE) { best = i2; bestE = h2.merit; bestUv = h2.at; }
    if (h3.merit < bestE) { best = i3; bestE = h3.merit; bestUv = h3.at; }
    if (u.o.w > 0.5) { return vec4f(fill(X.xyz, n, tol, best, bestUv), 1); }
    return vec4f(shade(bestUv, best), 1);
  }
  //
  let all_ = tot + rest * u.b.w;
  var acc = vec3f(0); var sum = 0.0; var w = h0.w / all_;
  if (w > 0.04) { let ww = w - 0.04; acc += shade(h0.uv, i0) * ww; sum += ww; }
  w = h1.w / all_; if (w > 0.04) { let ww = w - 0.04; acc += shade(h1.uv, i1) * ww; sum += ww; }
  w = h2.w / all_; if (w > 0.04) { let ww = w - 0.04; acc += shade(h2.uv, i2) * ww; sum += ww; }
  w = h3.w / all_; if (w > 0.04) { let ww = w - 0.04; acc += shade(h3.uv, i3) * ww; sum += ww; }
  if (sum <= 0.0) { return vec4f(shade(h0.uv, i0), 1); }
  return vec4f(acc / max(sum, 1e-6), 1);
}
`;
