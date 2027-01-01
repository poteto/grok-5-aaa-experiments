//
//

const MAX_PIECES = 32768,
  MAX_PER_BURST = 800,
  MAX_FLASH_LIGHTS = 4;

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const fin = (x, d) =>
  x !== null && x !== undefined && x !== '' && typeof x !== 'boolean' && Number.isFinite(+x) ? +x : d;
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const ok3 = (v) => !!v && v.length >= 3 && Number.isFinite(v[0] + v[1] + v[2]);
const vec = (v, d) => (ok3(v) ? [+v[0], +v[1], +v[2]] : d.slice());
const norm = (a, d = [0, 1, 0]) => {
  const l = len(a);
  return l > 1e-12 ? mul(a, 1 / l) : d.slice();
};
const basis = (d) => {
  const u = norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  return [u, cross(d, u)];
};
function hashU(x) {
  x = x >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}
function hashS(s) {
  let h = 2166136261;
  for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return hashU(h);
}
function rng(s) {
  let x = hashU(s) || 1;
  return () => {
    x = (x + 0x6d2b79f5) >>> 0;
    let t = Math.imul(x ^ (x >>> 15), 1 | x);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function range(v, d, spread = 0.3) {
  if (v && typeof v === 'object' && v.length >= 2 && fin(v[0], NaN) >= 0 && fin(v[1], NaN) >= 0)
    return [Math.min(+v[0], +v[1]), Math.max(+v[0], +v[1])];
  const x = fin(v, NaN);
  return x >= 0 && typeof v !== 'object' ? [x * (1 - spread), x * (1 + spread)] : d;
}

export const STYLES = {
  //
  flakes: {
    id: 0,
    hot: 0.12,
    hotBreach: 0.45,
    emitHot: 0.8,
    count: 0.85,
    size: 1.1,
    hotLife: 0.8,
    hotGain: 1.0,
    temp: 2500,
    flash: 0.8,
    shutter: 1 / 30,
    spin: 1.0,
    glint: 1.0,
    chunks: 0,
    vary: 0,
  },
  //
  embers: {
    id: 1,
    hot: 0.62,
    hotBreach: 0.85,
    emitHot: 1.0,
    count: 0.9,
    size: 1.1,
    hotLife: 1.4,
    hotGain: 1.6,
    temp: 2800,
    flash: 1.2,
    shutter: 1 / 22,
    spin: 1.3,
    glint: 1.0,
    chunks: 1,
    vary: 1,
  },
};

const WGSL = /* wgsl */ `
struct G { vp: mat4x4f, cam: vec4f, fwd: vec4f, res: vec4f, sun: vec4f, sunC: vec4f, prm: vec4f, prm2: vec4f }
//                                                                                       
struct Piece { a: vec4f, b: vec4f, c: vec4f, d: vec4f }
//                                                                                                                                                                                                                                                                                                     
struct Grp { o: vec4f, x: vec4f } //                                                       
@group(0) @binding(0) var<uniform> g: G;
@group(0) @binding(1) var depthT: texture_2d<f32>;
@group(0) @binding(2) var<storage, read> pc: array<Piece>;
@group(0) @binding(3) var<storage, read> gr: array<Grp>;
@group(0) @binding(4) var envT: texture_2d<f32>;
@group(0) @binding(5) var envS: sampler;

fn hh(x: u32) -> u32 { var h = x * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; return (h >> 22u) ^ h; }
fn rf(x: u32) -> f32 { return f32(hh(x) >> 8u) / 16777216.0; }
fn rdir(x: u32) -> vec3f { let z = rf(x) * 2.0 - 1.0; let a = rf(x + 7919u) * 6.2832; let r = sqrt(max(1.0 - z * z, 0.0)); return vec3f(r * cos(a), r * sin(a), z); }
fn rot(v: vec3f, k: vec3f, a: f32) -> vec3f { let c = cos(a); return v * c + cross(k, v) * sin(a) + k * dot(k, v) * (1.0 - c); }
fn env(d: vec3f) -> vec3f {
  let uv = vec2f(atan2(d.x, -d.z + 1e-7) / 6.2831853 + 0.5, acos(clamp(d.y, -1.0, 1.0)) / 3.1415927);
  return clamp(textureSampleLevel(envT, envS, uv, 0.0).rgb, vec3f(0.0), vec3f(20.0 * g.prm.x));
}
//                                                                     
fn glow(T: f32) -> vec3f {
  let on = smoothstep(850.0, 1300.0, T);
  if (on <= 0.0) { return vec3f(0.0); }
  let Tc = clamp(T, 850.0, 4500.0);
  let I = 2.4 * exp(6000.0 * (1.0 / 1800.0 - 1.0 / Tc));
  let x = clamp((Tc - 1000.0) / 2600.0, 0.0, 1.0);
  let c = mix(mix(vec3f(1.0, 0.13, 0.015), vec3f(1.0, 0.36, 0.07), smoothstep(0.0, 0.5, x)), vec3f(1.0, 0.66, 0.36), smoothstep(0.5, 1.0, x));
  return c * I * on;
}
fn safe(c: vec3f) -> vec3f {
  let bad = (bitcast<vec3u>(c) & vec3u(0x7f800000u)) == vec3u(0x7f800000u);
  return clamp(select(c, vec3f(0.0), bad), vec3f(0.0), vec3f(min(200.0 * max(g.prm.x, 1e-3), 16000.0)));
}
struct V { @builtin(position) pos: vec4f, @location(0) c: vec4f, @location(1) q: vec4f, @location(2) e: vec4f, @location(3) @interpolate(flat) m: vec4f }
//                                                                                                             

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  var o: V; o.pos = vec4f(9, 9, 0.5, 1);
  var cs = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
  let cn = cs[vi];
  let P = pc[ii]; let R = gr[u32(P.c.w)];
  let life = P.b.w; let isG = P.d.w > 5.5; let isF = P.d.w > 3.5 && !isG;
  let age = select(R.o.w - P.a.w, R.o.w, isF);
  if ((P.d.w > 4.5 && !isG) || (!isF && (age < 0.0 || age > life))) { return o; }
  let mode = P.d.w; let unit = g.prm.x; let s = g.prm2.y;
  let p = R.o.xyz + P.a.xyz + P.b.xyz * select(age, 0.0, mode > 2.5 && !isF);
  let c1 = g.vp * vec4f(p, 1.0);
  if (c1.w < g.prm2.x) { return o; }
  let hs = g.res.xy * 0.5;
  let s1 = c1.xy / c1.w * hs;
  if (abs(s1.x) > hs.x + 400.0 * s || abs(s1.y) > hs.y + 400.0 * s) { return o; }
  let nearF = smoothstep(g.prm2.x, g.prm2.x * 4.0 + P.c.x * 4.0, c1.w);
  let rpx = P.c.x * g.fwd.w / c1.w;

  if (mode > 1.5 && mode < 2.5) { //      
    let u = age / life;
    let e = smoothstep(0.0, 0.3, u) * (1.0 - smoothstep(0.3, 1.0, u));
    let rr = clamp(rpx, 1.5 * s, 160.0 * s);
    let k = (rr * 2.4);
    o.pos = vec4f((s1 + cn * k) / hs, 0.5, 1);
    o.c = vec4f(safe(glow(P.c.y) * P.c.z * e * e * nearF * R.x.w * unit * min(1.0, rpx / rr)), 0.0);
    o.q = vec4f(cn * 2.4, 0.0, rr);
    o.m = vec4f(c1.w, P.c.x, 2.0, 0.0);
    return o;
  }

  let u = age / life;
  let sd = u32(P.d.x);
  if (isG) { //                                                                                                   
    let cb = g.vp * vec4f(p - P.b.xyz * 0.03, 1.0);
    var sv = vec2f(0.0); if (cb.w > g.prm2.x) { sv = s1 - cb.xy / cb.w * hs; }
    let sl = length(sv); let ax = select(vec2f(1, 0), sv / max(sl, 1e-4), sl > 1e-3);
    let grow = smoothstep(0.0, 0.08, age);
    let die = 1.0 - smoothstep(0.65, 1.0, u);
    let Tg = 900.0 + (P.c.y - 900.0) * exp(-P.c.z * u);
    let rr = rpx * grow * (0.5 + 0.5 * die);
    let wob = 0.18 * sin(age * (5.0 + 4.0 * rf(sd)) + P.d.y);
    let st = clamp(1.0 + P.d.z * exp(-age * 1.5) + wob, 0.8, 3.0) + min(sl * 0.5 / max(rr, 0.5), 1.0);
    let ra = max(rr, 1.0 * s); let rad = min(ra, 120.0 * s);
    let cov = min(rr * rr / (ra * ra), 1.0);
    let A = rad * sqrt(st); let B = rad / sqrt(st);
    let lc = cn * (1.0 + 2.0 / max(B, 0.5));
    o.pos = vec4f((s1 - ax * sl * 0.25 + ax * lc.x * A + vec2f(-ax.y, ax.x) * lc.y * B) / hs, 0.5, 1);
    o.c = vec4f(safe(glow(Tg) * g.prm.z * unit * R.x.w), cov * nearF * smoothstep(0.0, 0.5, die));
    o.q = vec4f(lc, 1.5 / max(B, 0.7), rf(sd + 3u) * 6.28);
    o.e = vec4f(age, 0, 0, 1);
    o.m = vec4f(c1.w - R.x.y - P.c.x, 0.0, 3.0, 0.0);
    return o;
  }
  var fade = nearF * R.x.w;
  var T = 0.0;
  let isField = mode > 3.5;
  if (mode > 2.5 && !isField) { T = P.c.y; fade *= P.c.z; }
  else if (!isField) {
    fade *= smoothstep(0.0, R.x.z, age);
    if (mode > 0.5) { T = 700.0 + (P.c.y - 700.0) * exp(-P.c.z * u * 1.5); fade *= 1.0 - smoothstep(0.7, 1.0, u); }
    else { fade *= 1.0 - smoothstep(0.6, 1.0, u); }
  }
  if (fade <= 1e-3) { return o; }
  let molten = select(smoothstep(1000.0, 1700.0, T), 1.0, mode > 0.5 && mode < 1.5);

  // tumble about a fixed axis at constant rate
  let k = rdir(sd);
  let n0 = normalize(cross(k, rdir(sd + 11u)) + vec3f(1e-3, 2e-3, 0));
  let tt = select(age, g.cam.w, mode > 2.5);
  let ang = tt * P.d.y + rf(sd + 5u) * 6.2832;
  let V3 = -normalize(p);
  let Np = rot(n0, k, ang);
  let N = select(Np, -Np, dot(Np, V3) < 0.0); //                      
  let E1 = rot(cross(k, n0), k, ang);

  let aspect = mix(P.d.z, 1.1, molten);
  let A = min(rpx * sqrt(aspect), 240.0 * s);
  let Bm = A / aspect * mix(0.2 + 0.8 * abs(dot(Np, V3)), 0.92, molten);
  let solid = smoothstep(1.0 * s, 3.5 * s, Bm + 0.5 * (A - Bm));

  let L = g.sun.xyz;
  let foil = rf(sd + 21u);
  var tint = vec3f(0.60, 0.61, 0.64) * (0.35 + 0.8 * rf(sd + 22u));
  if (foil > 0.93) { tint = vec3f(0.8, 0.64, 0.42); } else if (foil < 0.25) { tint = vec3f(0.22, 0.23, 0.25); }
  let ndl = max(dot(N, L), 0.0);
  let refl = reflect(-V3, N);
  let rl = max(dot(refl, L), 0.0);
  //                                                                     
  let sharp = mix(8.0, 24.0, rf(sd + 23u));
  let glint = (pow(rl, sharp) * sharp * 0.25 + pow(rl, 3.0) * 0.2) * g.prm.w * smoothstep(0.0, 0.15, ndl);
  let sunE = g.sunC.rgb * R.x.x;
  let lit = tint * (sunE * (0.318 * 0.5 * ndl + glint) + env(refl) * 1.0 + env(N) * 0.3 + vec3f(0.015) * unit) * (1.0 - 0.8 * smoothstep(1000.0, 1700.0, T));
  let em = glow(T) * g.prm.z * unit;

  if (molten > 0.5) {
    //                                                       
    let own = mode < 2.5 && g.prm2.z > 0.5;
    let shT = g.prm.y * select(select(1.0, 0.92, g.prm2.z > 0.5), P.d.y, own);
    let hsT = select(min(shT, age), shT, mode > 2.5);
    let cc = g.vp * vec4f(p - P.b.xyz * hsT, 1.0);
    var sv = vec2f(0.0);
    if (cc.w > g.prm2.x) { sv = s1 - cc.xy / cc.w * hs; }
    var sl = length(sv); let smax = 34.0 * s * select(1.0, 0.35 + 0.75 * rf(sd + 51u), own);
    if (sl > smax) { sv *= smax / sl; sl = smax; }
    let axis = select(vec2f(1, 0), sv / max(sl, 1e-4), sl > 1e-3); let ay2 = vec2f(-axis.y, axis.x);
    let rw = rpx * 0.5;                       //                          
    let sg = 0.55 * s; let sw = clamp(max(rw, sg), sg, select(1.1, 0.6 + 0.5 * rf(sd + 52u), own) * s);
    //                                                                      
    let energy = min(rw / sg, 1.0) * mix(min(rw / sg, 1.0), 1.0, clamp(sl / (4.0 * sg), 0.0, 1.0));
    let lc = vec2f(select(-sl - 3.0 * sw, 3.0 * sw, cn.x > 0.0), cn.y * 3.0 * sw);
    o.pos = vec4f((s1 + axis * lc.x + ay2 * lc.y) / hs, 0.5, 1);
    o.c = vec4f(safe((em * 1.6 + lit * 0.3) * energy * fade * 1.4 * select(1.0, P.d.z, own)), 0.0);
    o.q = vec4f(lc, sl, sw);
    o.e = vec4f(0.0);
    o.m = vec4f(c1.w - R.x.y - P.c.x, 0.0, 1.0, 0.0);
    return o;
  }


  //                                                                                                 
  let rmin = 1.15 * s;
  let ce = g.vp * vec4f(p + E1 * max(P.c.x, c1.w * 1e-3), 1.0);
  var pa = (ce.xy / max(ce.w, 1e-4) - c1.xy / c1.w) * hs;
  let pal = length(pa);
  pa = select(vec2f(1, 0), pa / max(pal, 1e-6), pal > 1e-6);
  //                                        
  let iso = sqrt(A * Bm);
  let a0 = mix(iso, A, solid); let b0 = mix(iso, Bm, solid);
  let af = max(a0, rmin); let bf2 = max(b0, rmin);
  let cov = min((A * Bm) / (af * bf2), 1.0);
  let ax = pa; let ay = vec2f(-ax.y, ax.x);
  let colr = (lit + em) * cov * fade;
  let alp = cov * fade * mix(1.0, 0.3, smoothstep(1200.0, 2000.0, T));
  if (max(colr.r, max(colr.g, colr.b)) < 1.5e-4 * unit && alp < 0.004) { return o; }
  //                                                                            
  let soft = max(mix(1.0, 0.0, solid), 0.0);
  let ext = mix(1.0, 1.9, soft);
  let pad = 1.5 / bf2 + 0.12;
  let lc = cn * (ext + pad);
  o.pos = vec4f((s1 + ax * lc.x * af + ay * lc.y * bf2) / hs, 0.5, 1);
  o.c = vec4f(safe(colr), alp);
  o.q = vec4f(lc, 1.0 / max(bf2, 0.8), 1.0 / af);
  o.e = vec4f(rf(sd + 31u), rf(sd + 32u), rf(sd + 33u), molten);
  o.m = vec4f(c1.w - R.x.y - P.c.x, soft, 0.0, 0.0);
  return o;
}

@fragment fn fs(v: V) -> @location(0) vec4f {
  let z = textureLoad(depthT, vec2i(v.pos.xy), 0).r;
  if (v.m.z > 2.5) {
    if (z < v.m.x) { discard; }
    let a = atan2(v.q.y, v.q.x) ;
    let rr = length(v.q.xy) * (1.0 + 0.1 * sin(a * 2.0 + v.q.w) + 0.07 * sin(a * 3.0 - v.q.w * 2.0));
    let w = max(v.q.z, 0.08); let m = clamp((1.0 - rr) / w + 0.5, 0.0, 1.0) * v.c.a;
    let core = 1.0 - min(rr * rr, 1.0);
    return vec4f(v.c.rgb * mix(vec3f(0.7, 0.4, 0.3), vec3f(1.5, 1.7, 2.0), core * core) * m, m);
  }
  if (v.m.z > 1.5) {
    let sf = clamp((z - v.m.x) / (v.m.y + 1e-6) + 0.8, 0.0, 1.0);
    let r2 = dot(v.q.xy, v.q.xy);
    return vec4f(v.c.rgb * (exp(-r2 * 4.0) * 1.0 + 0.15 * max(exp(-r2 * 0.8) - 0.01, 0.0)) * sf, 0.0);
  }
  if (z < v.m.x) { discard; }
  if (v.m.z > 0.5) {
    let sl = v.q.z; let x = clamp(v.q.x, -sl, 0.0);
    let h = select(1.0, 1.0 + x / max(sl, 1e-3), sl > 1e-3);   //                             
    let w = v.q.w * mix(0.45, 1.0, h);
    let e = (v.q.xy - vec2f(x, 0.0)) / w;
    let tail = select(1.0, mix(1.0, 0.08 + 0.92 * h * h, clamp(sl / (6.0 * v.q.w), 0.0, 1.0)), sl > 1e-3);
    let tintT = mix(vec3f(1.0, 0.6, 0.4), vec3f(1.0), h);
    return vec4f(v.c.rgb * tintT * (exp(-dot(e, e)) * tail + 0.6 * exp(-dot(v.q.xy, v.q.xy) / (v.q.w * v.q.w * 1.3))), 0.0);
  }
  let q = v.q.xy; let soft = v.m.y;
  let r = length(q);
  var m = 1.6 * exp(-1.6 * r * r); //                              
  var shade = 1.0;
  if (soft < 0.999) {
    var dd = r - 1.0;
    if (v.e.w < 0.5) { //                          
      var ch = -9.0;
      for (var i = 0; i < 5; i++) {
        let a = f32(i) * 1.2566 + (fract(v.e.x * f32(i * 3 + 1) * 7.13) - 0.5) * 0.6;
        let h = 0.74 + 0.24 * fract(v.e.y * f32(i * 5 + 2) * 3.71 + v.e.z);
        ch = max(ch, dot(q, vec2f(cos(a), sin(a))) - h);
      }
      ch = max(ch, r - 1.08);
      dd = mix(ch, dd, v.e.w);
      shade = 1.0 + 0.3 * (1.0 - v.e.w) * clamp(dot(q, vec2f(v.e.z - 0.5, v.e.x - 0.5)) * 2.0, -1.0, 1.0);
    }
    let dirq = abs(q) / max(r, 1e-4);
    let wpx = max(length(dirq * vec2f(v.q.w, v.q.z)), 0.02);
    m = mix(clamp(0.5 - dd / wpx, 0.0, 1.0), m, soft);
    shade = mix(shade, 1.0, soft);
  }
  return vec4f(v.c.rgb * shade * m, min(v.c.a * m, 1.0));
}

// ---- hull chunks: small closed, irregular, convex solids with flat facets ----
struct CV { @builtin(position) pos: vec4f, @location(0) c: vec4f, @location(1) z: f32 }
const NS: u32 = 6u;
//                                                                        
fn cvert(sd: u32, i: u32, th: f32) -> vec3f {
  let stretch = 1.0 + 1.1 * rf(sd + 3u);
  if (i >= 12u) {
    let sgn = select(-1.0, 1.0, i == 12u);
    return vec3f((rf(sd + i * 13u) - 0.5) * 0.4 * stretch, (rf(sd + i * 17u) - 0.5) * 0.3, sgn * th * select(1.05, 0.75 + 0.35 * rf(sd + i), i == 12u));
  }
  let j = i % NS; let top = i < NS;
  let a = (f32(j) + (rf(sd + 40u + j) - 0.5) * 0.8) * 1.0472;
  let r = (0.75 + 0.35 * rf(sd + 60u + j)) * select(0.8 + 0.15 * rf(sd + 80u + j), 1.0, top);
  //                                                                      
  var q = vec2f(cos(a) * r * stretch, sin(a) * r);
  q.y *= 1.0 - (rf(sd + 8u) * 0.45) * clamp(q.x / stretch, -1.0, 1.0);
  q.x += q.y * (rf(sd + 7u) - 0.5) * 1.2;
  return vec3f(q, select(-th, th * 0.6, top));
}
@vertex fn cvs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> CV {
  var o: CV; o.pos = vec4f(9, 9, 0.5, 1);
  let P = pc[ii]; let R = gr[u32(P.c.w)];
  let age = R.o.w - P.a.w; let life = P.b.w;
  if (age < 0.0 || age > life || R.x.w <= 0.0) { return o; }
  let p = R.o.xyz + P.a.xyz + P.b.xyz * age;
  let c1 = g.vp * vec4f(p, 1.0);
  let rad = P.c.x;
  if (c1.w < g.prm2.x + rad * 2.5) { return o; }
  let s = g.prm2.y;
  let rpx = rad * g.fwd.w / c1.w;
  //                                                   
  let grow = max(1.0, 1.0 * s / max(rpx, 1e-6));
  let fade = R.x.w * smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(0.75, 1.0, age / life)) / (grow * grow)
    * smoothstep(g.prm2.x + rad * 2.5, g.prm2.x + rad * 8.0, c1.w);
  if (fade < 0.01) { return o; }
  let sd = u32(P.d.x); let th = P.d.z;
  let tri = vi / 3u; let cv = vi % 3u;
  let j = tri % NS; let jn = (j + 1u) % NS; let part = tri / NS;
  var id: vec3u;
  switch part {
    case 0u: { id = vec3u(12u, j, jn); }
    case 1u: { id = vec3u(13u, jn + NS, j + NS); }
    case 2u: { id = vec3u(j, j + NS, jn + NS); }
    default: { id = vec3u(j, jn + NS, jn); }
  }
  let k = rdir(sd);
  let ang = age * P.d.y + rf(sd + 5u) * 6.2832;
  let sc = rad * grow * 0.85;
  let A = rot(cvert(sd, id.x, th), k, ang) * sc; let B = rot(cvert(sd, id.y, th), k, ang) * sc; let C = rot(cvert(sd, id.z, th), k, ang) * sc;
  var N = normalize(cross(B - A, C - A) + vec3f(1e-20));
  let ctr = (A + B + C) / 3.0;
  let V3 = -normalize(p + ctr);
  if (dot(N, V3) <= 0.0) { return o; } //                                                   
  // large faces read as one plate with a bend; bevel-like variation per facet
  let wp = p + select(select(A, B, cv == 1u), C, cv == 2u);
  let cp = g.vp * vec4f(wp, 1.0);
  o.pos = vec4f(cp.xy / cp.w, 0.5, 1.0);
  o.z = c1.w - R.x.y - rad * 0.5;
  let tone = rf(sd + 21u);
  var alb = mix(vec3f(0.5, 0.5, 0.52), vec3f(0.85, 0.8, 0.72), rf(sd + 22u));
  if (tone > 0.85) { alb = vec3f(0.75, 0.5, 0.25); }
  if (part >= 2u) { alb *= 0.75; }
  alb *= 0.85 + 0.3 * rf(sd + 100u + tri);
  let L = g.sun.xyz; let ndl = max(dot(N, L), 0.0);
  let refl = reflect(-V3, N); let rl = max(dot(refl, L), 0.0);
  let sharp = mix(6.0, 14.0, rf(sd + 23u));
  let spec = (pow(rl, sharp) * sharp * 0.16 + pow(rl, 3.0) * 0.16) * g.prm.w;
  let unit = g.prm.x;
  var col = alb * (g.sunC.rgb * R.x.x * (0.318 * 1.1 * ndl + spec) + env(N) * 0.6 + env(refl) * 0.6 + vec3f(0.09, 0.095, 0.11) * unit);
  //                                 
  if (part >= 2u && P.c.y > 0.0 && (tri % 3u) != 0u) { col += glow(700.0 + (P.c.y - 700.0) * exp(-age * 1.3)) * 0.35 * unit * g.prm.z; }
  o.c = vec4f(safe(col) * fade, fade);
  return o;
}
@fragment fn cfs(v: CV) -> @location(0) vec4f {
  if (textureLoad(depthT, vec2i(v.pos.xy), 0).r < v.z) { discard; }
  return v.c;
}
`;

function coneDir(r, d, u, w, spread) {
  const c = 1 - r() * (1 - Math.cos(spread)),
    s = Math.sqrt(Math.max(0, 1 - c * c)),
    a = r() * 2 * Math.PI;
  return norm(add(mul(d, c), add(mul(u, s * Math.cos(a)), mul(w, s * Math.sin(a)))));
}

export async function createDebris(device, opts = {}) {
  const bursts = (opts.bursts || []).filter(Boolean),
    fields = (opts.fields || []).filter(Boolean),
    tracksIn = (opts.tracks || []).filter((t) => t && typeof t.sample === 'function');
  if (!bursts.length && !fields.length && !tracksIn.length) return null;
  const sname = opts.style && typeof opts.style === 'object' ? opts.style.debris : opts.style;
  const S = Object.prototype.hasOwnProperty.call(STYLES, sname) ? STYLES[sname] : STYLES.embers;
  const unit = fin(opts.unit, 1) > 0 ? fin(opts.unit, 1) : 1;
  const seed = hashU((fin(opts.seed, 1) * 104729) | 0);
  const lightGain = Math.max(0, fin(opts.lightGain, 1)),
    gain = Math.max(0, fin(opts.gain, 1));
  const tracks = [];
  let nTrack = 0;
  for (const [i, T] of tracksIn.entries()) {
    const count = Math.min(8192, Math.max(0, Math.floor(fin(T.count, 0))), 16384 - nTrack);
    if (!count) continue;
    tracks.push({
      T,
      count,
      first: nTrack,
      off: vec(T.offset, [0, 0, 0]),
      hot: T.kind === 'spatter',
      seed: hashU(seed ^ hashS(T.id ?? 'track' + i)),
      sun: clamp(fin(T.sun, 1), 0, 1),
      sizeK: fin(T.sizeScale, 1),
    });
    nTrack += count;
  }
  const groups = [],
    data = [];
  let total = 0;
  const budget = MAX_PIECES - nTrack;
  function group(o) {
    const G = {
      first: total,
      n: 0,
      nc: 0,
      idx: groups.length,
      t0: 0,
      t1: 0,
      sun: 1,
      bias: 0,
      fadeIn: 0.04,
      gain: 1,
      ext: 0,
      ...o,
    };
    groups.push(G);
    return G;
  }
  function piece(G, p, birth, v, life, rad, T, cool, r, spin, mode, thick) {
    if (total >= budget) return;
    const sd = Math.floor(r() * 16000000);
    let a1 = spin,
      a2 = 1.5 + 2.2 * r();
    if (mode === 1 && S.vary) {
      a1 = 0.4 + 1.4 * r() * r();
      a2 = 0.5 + 1.7 * Math.pow(r(), 1.6);
      cool *= 0.6 + 0.8 * r();
      life *= 0.7 + 0.5 * r();
    }
    if (mode === 5) {
      a2 = thick;
      G.nc++;
    }
    data.push(p[0], p[1], p[2], birth, v[0], v[1], v[2], life, rad, T, cool, G.idx, sd, a1, a2, mode);
    total++;
    G.n++;
    G.t1 = Math.max(G.t1, G.t0 + birth + life);
    if (life < 1e8) G.ext = Math.max(G.ext, len(p) + len(v) * life + rad * 3);
  }
  const flashes = [];
  //
  fields.forEach((F, i) => {
    const c = vec(F.center, [0, 0, 0]),
      ext = typeof F.extent === 'number' ? [F.extent, F.extent, F.extent] : vec(F.extent, [10, 10, 10]).map(Math.abs);
    const D = Math.max(1e-3, len(ext) / 1.7);
    const n = clamp(Math.round(fin(F.count, 100)), 0, 4000),
      sz = range(F.size, [D * 0.002, D * 0.01]);
    const dr = vec(F.drift, [0, 0, 0]),
      sp = len(dr) || D * 0.01;
    const r = rng(seed ^ hashS(F.id ?? 'field' + i));
    const G = group({
      o: c,
      t0: fin(F.t0, 0),
      t1: Infinity,
      field: true,
      sun: clamp(fin(F.sun, 1), 0, 1),
      gain,
      fadeIn: 1e-3,
    });
    for (let k = 0; k < n; k++) {
      const p = ext.map((e) => (r() - 0.5) * e); //
      const j = 0.25 * sp;
      const v = add(dr, [(r() - 0.5) * j, (r() - 0.5) * j, (r() - 0.5) * j]);
      const rad = sz[0] * Math.pow(Math.max(sz[1], sz[0]) / Math.max(sz[0], 1e-9), r() * r());
      data.push(
        p[0],
        p[1],
        p[2],
        0,
        v[0],
        v[1],
        v[2],
        1,
        Math.max(rad, 1e-6),
        0,
        0,
        G.idx,
        Math.floor(r() * 16000000),
        (0.25 + 0.9 * r()) * (r() < 0.5 ? -1 : 1),
        1.2 + 1.6 * r() * r(),
        4,
      );
      if (total + 1 > budget) {
        data.length -= 16;
        break;
      }
      total++;
      G.n++;
    }
  });
  const sorted = bursts.map((b, i) => ({ b, i, t: fin(b.t ?? b.time, 0) })).sort((x, y) => x.t - y.t);
  const share = Math.max(24, Math.floor((budget - total) / Math.max(1, sorted.length)));
  for (const { b, i, t } of sorted) {
    const pos = b.pos ?? b.position ?? b.origin;
    if (!ok3(pos)) continue;
    const at = vec(pos, [0, 0, 0]);
    const r = rng(seed ^ hashS(b.id ?? 'b' + i) ^ hashU(fin(b.seed, i) | 0));
    const inh = vec(b.velocity, [0, 0, 0]);
    const id = String(b.id ?? 'burst' + i);
    const gauss = () => (r() + r() + r() - 1.5) * 2;
    const sun = clamp(fin(b.sun, 1), 0, 1);
    if (b.kind === 'globs') {
      //
      let L = Array.isArray(b.drops) ? b.drops.filter((q) => q && ok3(q.position) && ok3(q.velocity)) : null;
      const life = range(b.life, [1.2, 2.6]),
        temp = range(b.temperature, [2300, 2800], 0.1),
        sz = range(b.size, [0.05, 0.15]);
      if (!L) {
        const d = norm(vec(b.direction ?? b.normal, [0, 1, 0])),
          [u, w] = basis(d),
          spd = range(b.speed, [4, 8]),
          n = clamp(Math.round(fin(b.count, 8)), 0, 200),
          sp = clamp(fin(b.spread, 0.4), 0, 1.5);
        L = Array.from({ length: n }, () => ({
          t: t + clamp(fin(b.duration, 0), 0, 60) * r(),
          position: at,
          velocity: add(mul(coneDir(r, d, u, w, sp), spd[0] + (spd[1] - spd[0]) * r()), inh),
          radius: sz[0] + (sz[1] - sz[0]) * r() ** 2,
        }));
      }
      const G = group({ o: at, t0: t, t1: t, sun, gain, bias: 0 });
      for (const q of L.slice(0, 400)) {
        const rad = clamp(fin(q.radius, sz[0]), 1e-4, 100),
          lf = clamp(fin(q.life, life[0] + (life[1] - life[0]) * r()), 0.1, 20);
        piece(
          G,
          sub(q.position, at),
          Math.max(0, fin(q.t, t) - t),
          vec(q.velocity, [0, 0, 0]),
          lf,
          rad,
          fin(q.temperature, temp[0] + (temp[1] - temp[0]) * r()),
          clamp(fin(b.cool, 0.45 + 0.4 * r()), 0, 5),
          r,
          r() * 6.28,
          6,
        );
        data[data.length - 2] = clamp(fin(q.stretch ?? b.stretch, 0.4 + 1.0 * r()), 0, 3);
      }
      continue;
    }
    if (b.kind === 'emit' || b.kind === 'sparks' || b.type === 'sparks') {
      const d = norm(vec(b.direction ?? b.dir ?? b.normal, [0, 1, 0]));
      const [u, w] = basis(d);
      let spread = fin(b.spread, 0.5);
      if (spread > Math.PI + 1e-3) spread *= Math.PI / 180;
      spread = clamp(spread, 0, Math.PI);
      const spd = range(b.speed, [4, 8]),
        life = range(b.life ?? b.lifetime, [0.6, 1.4]);
      const sz = range(b.size ?? b.radius, [spd[1] * 0.002, spd[1] * 0.005], 0.4);
      const n = clamp(Math.round(fin(b.count, 40)), 0, Math.min(2000, Math.max(share, MAX_PER_BURST)));
      const dur = clamp(fin(b.duration, 0), 0, 120);
      const hf = clamp(
        fin(b.hot, b.material === 'chip' || b.debris === 'chip' ? 0 : b.material === 'spatter' ? 1 : S.emitHot),
        0,
        1,
      );
      const temp = range(b.temperature, [S.temp - 300, S.temp + 300], 0.1);
      const G = group({ o: at, t0: t, t1: t, sun, gain, bias: sz[1] * 2 });
      for (let k = 0; k < n; k++) {
        const hot = r() < hf,
          q = r();
        const v = add(mul(coneDir(r, d, u, w, spread), spd[0] + (spd[1] - spd[0]) * r()), inh);
        const L = Math.max(0.05, life[0] + (life[1] - life[0]) * r());
        const rad = Math.max(1e-6, sz[0] + (sz[1] - sz[0]) * q * q);
        piece(
          G,
          [0, 0, 0],
          dur * r(),
          v,
          L,
          rad,
          hot ? temp[0] + (temp[1] - temp[0]) * r() : 0,
          0.9 + 0.6 * r(),
          r,
          (2 + 5 * r()) * S.spin,
          hot ? 1 : 0,
        );
      }
      continue;
    }
    //
    const breach = b.kind === 'breach';
    const B = clamp(fin(b.scale, 10), 1e-3, 1e5);
    const n0 = norm(vec(b.normal ?? b.direction, [0, 1, 0]));
    let [u, w] = basis(n0);
    const str = clamp(fin(b.strength, 0.7), 0, 1.5);
    if (str <= 0.01) continue;
    const vimp = clamp(fin(b.speed, 0.3 * B), 0.15 * B, 1.2 * B);
    const life0 = clamp(fin(b.life, 0), 0, 30) || clamp(2.2 + 0.9 * Math.log10(1 + B), 1.5, 5);
    const G = group({ o: add(at, mul(n0, 0.01 * B)), t0: t, t1: t, sun, gain, bias: 0.04 * B, fadeIn: 0.05 });
    //
    const vmax = clamp(vimp * 3, 1.0 * B, 2.6 * B) * (0.65 + 0.45 * str) * (breach ? 1.3 : 1);
    let N = clamp(
      Math.round(fin(b.count, (breach ? 380 : 70 + 260 * str) * S.count)),
      0,
      Math.min(MAX_PER_BURST, share),
    );
    const hf = clamp(fin(b.hot, breach ? S.hotBreach : S.hot * sstep(0.15, 0.8, str)), 0, 1);
    //
    let az0 = r() * 2 * Math.PI;
    //
    if (u[1] * Math.cos(az0) + w[1] * Math.sin(az0) < -0.5) az0 += Math.PI * (0.6 + 0.8 * r());
    const hint = ok3(b.direction) && !breach ? b.direction : len(inh) > 1e-6 ? inh : null;
    if (hint && Math.hypot(dot(hint, u), dot(hint, w)) > 1e-6) az0 = Math.atan2(dot(hint, w), dot(hint, u));
    const jets = [];
    if (breach) {
      const tilt = coneDir(r, n0, u, w, 0.6);
      jets.push({ d: tilt, s: 0.28, wt: 1, v: 1.3, p: [0, 0, 0] });
      for (let j = 0; j < 4; j++)
        jets.push({
          d: coneDir(r, tilt, ...basis(tilt), 0.9),
          s: 0.12 + 0.2 * r(),
          wt: 0.15 + 0.45 * r(),
          v: 0.6 + 0.7 * r(),
          p: mul(cross(n0, [u[0], u[1], u[2]]), (r() - 0.5) * 0.2 * B),
        });
      for (const J of jets) {
        J.d = norm(add(J.d, mul(n0, Math.max(0, 0.2 - dot(J.d, n0)))));
      }
    } else {
      const nj = 2 + Math.floor(r() * 3);
      for (let j = 0; j < nj; j++) {
        const az = j ? az0 + (r() < 0.5 ? -1 : 1) * (0.35 + 2.2 * r()) : az0;
        jets.push({
          az,
          s: j ? 0.06 + 0.14 * r() : 0.12 + 0.14 * r(),
          el: 0.2 + 0.35 * r(),
          wt: j ? 0.12 + 0.5 * r() * r() + 0.05 : 1,
          v: j ? 0.45 + 0.6 * r() : 1,
          lag: j * 0.012 * r(),
        });
      }
    }
    const wsum = jets.reduce((a, J) => a + J.wt, 0);
    const aim = (J, stray, wide) => {
      if (breach) {
        const dir = coneDir(r, stray ? n0 : J.d, ...(stray ? [u, w] : basis(J.d)), stray ? 1.3 : J.s * wide);
        return dot(dir, n0) < 0.1 ? norm(add(dir, mul(n0, 0.15 - dot(dir, n0)))) : dir;
      }
      const az = stray ? az0 + gauss() * 1.2 : J.az + gauss() * J.s * wide;
      const el = clamp((J.el + 0.08 + 0.12 * wide * gauss()) * (stray ? 2 : 1), 0.08, 1.35);
      return add(mul(add(mul(u, Math.cos(az)), mul(w, Math.sin(az))), Math.cos(el)), mul(n0, Math.sin(el)));
    };
    const choose = () => {
      let pick = r() * wsum;
      for (const X of jets) {
        pick -= X.wt;
        if (pick <= 0) return X;
      }
      return jets[0];
    };
    //
    const NC = clamp(Math.round(fin(b.chunks, S.chunks * (breach ? 18 : str < 0.2 ? 0 : 4 + 9 * str))), 0, 40);
    for (let k = 0; k < NC; k++) {
      const J = k < 4 ? jets[0] : choose(),
        q = k < 3 ? 0.6 + 0.4 * r() : r() * 0.8;
      const dir = aim(J, k % 5 === 4, 1.6);
      const rad = B * (0.016 + 0.03 * q * q + (k === 0 ? 0.01 : 0)) * (breach ? 1.15 : 1);
      const sp = vmax * (0.55 + 0.45 * J.v) * (0.45 + 0.75 * r()) * (1.1 - 0.45 * q);
      const start = add(mul(dir, B * (0.04 + 0.1 * r())), mul(n0, rad * 1.5));
      const thick = r() < 0.75 ? 0.08 + 0.14 * r() : 0.3 + 0.25 * r();
      piece(
        G,
        start,
        0.03 * r(),
        add(mul(dir, sp), inh),
        Math.min(24, life0 * (2.0 + 0.8 * r())),
        rad,
        r() < 0.6 ? 1900 + 500 * r() : 0,
        1,
        r,
        0.8 + 2.4 * r(),
        5,
        thick,
      );
    }
    if (S.vary && breach) N = Math.round(N * 0.75);
    for (let k = 0; k < N; k++) {
      let pick = r() * wsum,
        J = jets[0];
      for (const X of jets) {
        pick -= X.wt;
        if (pick <= 0) {
          J = X;
          break;
        }
      }
      const hot = r() < hf;
      const q = Math.pow(r(), 3.5); //
      const rad = B * (hot ? 0.004 + 0.005 * q : (0.004 + 0.009 * q) * S.size);
      let sp = vmax * J.v * (0.25 + 0.75 * Math.pow(r(), 0.9)) * (hot ? 1.5 + 0.8 * r() : 1.5 - 0.8 * Math.sqrt(q));
      let dir, p;
      const stray = r() < 0.1;
      if (breach) {
        const [a1, a2] = basis(J.d);
        dir = coneDir(r, stray ? n0 : J.d, ...(stray ? [u, w] : [a1, a2]), stray ? 1.3 : J.s);
        if (dot(dir, n0) < 0.05) dir = norm(add(dir, mul(n0, 0.1 - dot(dir, n0))));
        p = add(J.p, add(mul(u, gauss() * 0.04 * B), mul(w, gauss() * 0.04 * B)));
      } else {
        const az = stray ? az0 + gauss() * 1.2 : J.az + gauss() * J.s;
        const el = clamp((J.el + 0.1 * gauss()) * (stray ? 2.5 : 1) + (hot ? -0.03 : 0.04), 0.03, 1.3);
        const tang = add(mul(u, Math.cos(az)), mul(w, Math.sin(az)));
        dir = add(mul(tang, Math.cos(el)), mul(n0, Math.sin(el)));
        p = add(mul(tang, B * (0.03 + 0.08 * r())), mul(n0, B * 0.01 * r()));
      }
      let birth = (J.lag || 0) + (breach ? 0.5 * r() * r() : 0.04 * r());
      if (S.vary && hot) {
        //
        dir = aim(J, r() < 0.15, 1.7);
        sp = vmax * (0.6 + 0.5 * J.v) * (0.5 + 2.1 * Math.pow(r(), 1.2));
        birth = (J.lag || 0) + (breach ? 0.35 : 0.12) * r() * r();
      }
      const L = hot ? life0 * (0.2 + 0.4 * r()) * S.hotLife * (breach ? 1.2 : 1) : life0 * (0.6 + 0.6 * r());
      const T = hot ? S.temp - (S.vary ? 600 : 400) + (S.vary ? 1100 : 700) * r() + 200 * str : 0;
      piece(
        G,
        p,
        birth,
        add(mul(dir, sp), inh),
        Math.min(L, 20),
        rad,
        T,
        breach ? 0.7 + 0.5 * r() : 0.9 + 0.6 * r(),
        r,
        (1.5 + 5 * r()) * S.spin,
        hot ? 1 : 0,
      );
    }
    //
    const hard = breach ? 1.4 : sstep(0.5, 0.9, str);
    if (hard > 0.02) {
      const fp = mul(n0, 0.06 * B),
        fr = B * (breach ? 0.13 : 0.06 + 0.03 * str);
      const keep = G.ext;
      piece(G, fp, 0, inh, breach ? 0.5 : 0.4, fr, 2300, 0.8 * hard * S.flash, r, 0, 2);
      G.ext = Math.max(keep, fr * 4);
      flashes.push({
        id,
        t,
        pos: add(G.o, mul(n0, 0.25 * B)),
        B,
        I: 0.7 * B * B * hard * S.flash * lightGain,
        fall: breach ? 1.2 : 0.6,
      });
    }
  }
  const nStatic = total;
  if (!nStatic && !nTrack) return null;
  tracks.forEach((T) => {
    T.g = group({ first: nStatic + T.first, track: T, n: T.count });
  });
  const vis = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const bgl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: vis, buffer: { type: 'uniform' } },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } },
      { binding: 2, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      { binding: 4, visibility: GPUShaderStage.VERTEX, texture: { sampleType: 'float' } },
      { binding: 5, visibility: GPUShaderStage.VERTEX, sampler: {} },
    ],
  });
  const module = device.createShaderModule({ code: WGSL, label: 'fx-debris' });
  const layout = device.createPipelineLayout({ bindGroupLayouts: [bgl] });
  const mkPipe = (v, f) =>
    device.createRenderPipelineAsync({
      layout,
      vertex: { module, entryPoint: v },
      fragment: {
        module,
        entryPoint: f,
        targets: [
          {
            format: 'rgba16float',
            blend: {
              color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
              alpha: { srcFactor: 'zero', dstFactor: 'one' },
            },
          },
        ],
      },
    });
  let pipe, cpipe;
  await (opts.settle || Promise.resolve)(
    Promise.all([mkPipe('vs', 'fs'), groups.some((G) => G.nc) ? mkPipe('cvs', 'cfs') : null]).then((a) => {
      [pipe, cpipe] = a;
    }),
  );
  const U = GPUBufferUsage;
  const ub = device.createBuffer({ size: 176, usage: U.UNIFORM | U.COPY_DST });
  const pb = device.createBuffer({ size: (nStatic + nTrack) * 64, usage: U.STORAGE | U.COPY_DST });
  const gbuf = device.createBuffer({ size: groups.length * 32, usage: U.STORAGE | U.COPY_DST });
  if (nStatic) device.queue.writeBuffer(pb, 0, new Float32Array(data));
  data.length = 0;
  const fallback = device.createTexture({
    size: [1, 1],
    format: 'rgba16float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  const smp = device.createSampler({ addressModeU: 'repeat', magFilter: 'linear', minFilter: 'linear' });
  const gd = new Float32Array(44),
    grd = new Float32Array(groups.length * 8),
    td = new Float32Array(Math.max(16, nTrack * 16));
  const tr = rng(seed ^ 77);
  for (const T of tracks)
    for (let i = 0; i < T.count; i++) {
      const o = (T.first + i) * 16;
      td[o + 3] = 0;
      td[o + 7] = 1;
      td[o + 11] = T.g.idx;
      td[o + 12] = Math.floor(tr() * 16000000);
      td[o + 13] = (1 + 4 * tr()) * S.spin;
      td[o + 14] = 1.2 + 1.4 * tr();
      td[o + 15] = 3;
    }
  let cache = {},
    disposed = false;
  const view2d = (x) => (x.createView ? x.createView({ dimension: '2d', mipLevelCount: 1, arrayLayerCount: 1 }) : x);
  function encode(encoder, f) {
    if (disposed || !f.hdr || !f.depth || !f.viewProj) return;
    const t = fin(f.t, 0),
      W = f.width || f.hdr.width,
      H = f.height || f.hdr.height,
      vp = f.viewProj,
      cam = vec(f.camPos, [0, 0, 0]);
    const runs = [],
      cruns = [];
    const run = (a, n) => {
      if (!n) return;
      const l = runs[runs.length - 1];
      if (l && a - (l[0] + l[1]) < 512) l[1] = a + n - l[0];
      else runs.push([a, n]);
    };
    const fy = Math.hypot(vp[1], vp[5], vp[9]) || 1 / (f.tanHalfY || 0.4);
    for (const G of groups) {
      const o = G.idx * 8;
      if (G.track) {
        const T = G.track;
        let smp_ = null;
        try {
          smp_ = T.T.sample(t);
        } catch (e) {
          smp_ = null;
        }
        grd[o] = grd[o + 1] = grd[o + 2] = 0;
        grd[o + 3] = 0.5;
        grd[o + 4] = T.sun;
        grd[o + 5] = 0;
        grd[o + 6] = 0.01;
        grd[o + 7] = gain;
        const off = sub(T.off, cam);
        let any = 0;
        for (let i = 0; i < T.count; i++) {
          const q = (T.first + i) * 16,
            P3 = smp_ && smp_.pos,
            V3 = smp_ && smp_.vel;
          const K = smp_ && smp_.temp ? smp_.temp[i] : smp_ ? 300 : -1,
            sz = smp_ && smp_.size ? smp_.size[i] * T.sizeK : 0;
          if (!P3 || !(K >= 0) || !(sz > 0) || !Number.isFinite(P3[i * 3] + P3[i * 3 + 1] + P3[i * 3 + 2] + sz + K)) {
            td[q + 10] = 0;
            td[q + 8] = 0;
            continue;
          }
          any++;
          for (let c = 0; c < 3; c++) {
            td[q + c] = P3[i * 3 + c] + off[c];
            const vv = V3 ? V3[i * 3 + c] : 0;
            td[q + 4 + c] = Number.isFinite(vv) ? vv : 0;
          }
          td[q + 8] = sz;
          td[q + 9] = Math.min(K, 6000);
          td[q + 10] = 1;
        }
        if (any) run(G.first, T.count);
        continue;
      }
      let on = G.field || (t >= G.t0 && t <= G.t1);
      const x = G.o[0] - cam[0],
        y = G.o[1] - cam[1],
        z = G.o[2] - cam[2];
      if (on && !G.field) {
        const w = vp[3] * x + vp[7] * y + vp[11] * z;
        const cx = vp[0] * x + vp[4] * y + vp[8] * z,
          cy = vp[1] * x + vp[5] * y + vp[9] * z,
          e = G.ext * fy * 1.2;
        if (w < -G.ext || Math.abs(cx) > w + e || Math.abs(cy) > w + e) on = false;
      }
      grd[o] = x;
      grd[o + 1] = y;
      grd[o + 2] = z;
      grd[o + 3] = t - G.t0;
      grd[o + 4] = G.sun;
      grd[o + 5] = G.bias;
      grd[o + 6] = G.fadeIn;
      grd[o + 7] = on ? G.gain : 0;
      if (on) {
        if (G.nc) cruns.push(G);
        run(G.first + G.nc, G.n - G.nc);
      }
    }
    if (!runs.length && !cruns.length) return;
    const sunD = norm(vec(f.sunDir, [0, 1, 0])),
      sunC = vec(f.sunColor, [0, 0, 0]).map((c) => clamp(c, 0, 1e4));
    gd.set(vp, 0);
    const near = vp[14] > 0 && vp[14] < 100 ? vp[14] : 0.1;
    gd.set(
      [
        0,
        0,
        0,
        ((t % 2048) + 2048) % 2048,
        ...vec(f.fwd, [0, 0, -1]),
        (fy * H) / 2,
        W,
        H,
        1 / W,
        1 / H,
        ...sunD,
        0,
        ...sunC,
        0,
        unit,
        S.shutter,
        S.hotGain,
        S.glint,
        near,
        Math.max(H / 1080, 0.9),
        S.vary,
        0,
      ],
      16,
    );
    device.queue.writeBuffer(ub, 0, gd);
    device.queue.writeBuffer(gbuf, 0, grd);
    if (nTrack) device.queue.writeBuffer(pb, nStatic * 64, td);
    const envT = f.envTex || fallback;
    if (cache.hdr !== f.hdr || cache.depth !== f.depth || cache.env !== envT)
      cache = {
        hdr: f.hdr,
        depth: f.depth,
        env: envT,
        view: view2d(f.hdr),
        bg: device.createBindGroup({
          layout: bgl,
          entries: [
            { binding: 0, resource: { buffer: ub } },
            { binding: 1, resource: view2d(f.depth) },
            { binding: 2, resource: { buffer: pb } },
            { binding: 3, resource: { buffer: gbuf } },
            { binding: 4, resource: view2d(envT) },
            { binding: 5, resource: smp },
          ],
        }),
      };
    const rp = encoder.beginRenderPass({
      label: 'fx-debris',
      colorAttachments: [{ view: cache.view, loadOp: 'load', storeOp: 'store' }],
    });
    rp.setBindGroup(0, cache.bg);
    if (cruns.length) {
      rp.setPipeline(cpipe);
      for (const G of cruns) rp.draw(72, G.nc, 0, G.first);
    }
    rp.setPipeline(pipe);
    for (const [a, n] of runs) rp.draw(6, n, 0, a);
    rp.end();
  }
  //
  const lit = [];
  for (const F of flashes.slice().sort((a, b) => b.I - a.I)) {
    if (F.I > 0 && lit.filter((o) => Math.abs(o.t - F.t) < 1.4).length < MAX_FLASH_LIGHTS) lit.push(F);
  }
  function lights(t) {
    t = fin(t, 0);
    const out = [];
    for (const F of lit) {
      const a = t - F.t;
      if (a <= 0 || a >= 0.18 + F.fall) continue;
      const e = sstep(0, 0.18, a) * (1 - sstep(0.18, 0.18 + F.fall, a)),
        I = F.I * e * unit;
      if (I <= 0) continue;
      out.push({
        id: 'debris:' + F.id,
        kind: 'debris',
        pos: F.pos.slice(),
        color: [I, I * 0.55, I * 0.22],
        radius: 0.12 * F.B,
        range: 4 * F.B,
        priority: 0.6 * I,
      });
    }
    return out;
  }
  return {
    encode,
    lights,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const x of [ub, pb, gbuf, fallback]) x.destroy();
      cache = {};
    },
  };
}
