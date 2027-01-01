//
import { adaptWGSL } from './adapt.js';
import { FS } from './weather.js';
import { TIMBER_VERT, TIMBER_FRAG, ASHLAR_VERT, ASHLAR_FRAG } from './timbershade.js';
import { SKIN } from './spanskin.js';
import { TEX2_WORKS_LIVE, TEX2_WORKS_STUB } from '../../core/tex2/works-wgsl.js';
import { RAIL_C, BORE_APPARENT as APPARENT, MOUTH } from './dims.js';

export const FLEX_MAX = 192,
  STAINS = 48;

//
const PRELUDE = (ref) => /* wgsl */ `
struct wkV2F {
  @builtin(position) pos: vec4f,
  @location(0) wpos: vec3f,
  @location(1) nrm: vec3f,
  @location(2) uv: vec2f,
  @location(3) col: vec4f,
  @location(4) @interpolate(flat) mat: vec4u,
  @location(5) ext: vec4f,
  @location(6) ext2: vec4f,
  @location(7) prevWpos: vec3f,
};
fn wkmakeV2F(wpos: vec3f, nrm: vec3f, uv: vec2f) -> wkV2F {
  var o: wkV2F; o.wpos = wpos; o.nrm = nrm; o.uv = uv; o.col = vec4f(1.0); o.mat = vec4u(0u);
  o.ext = vec4f(0.0); o.ext2 = vec4f(0.0); o.prevWpos = wpos; o.pos = frame.viewProj * vec4f(wpos, 1.0); return o;
}
struct wkSurface { albedo: vec3f, roughness: f32, metallic: f32, normal: vec3f, ao: f32, emissive: vec3f, transmit: vec3f, spec: f32 };
fn wkdefaultSurface(n: vec3f) -> wkSurface { return wkSurface(vec3f(0.5), 0.6, 0.0, n, 1.0, vec3f(0.0), vec3f(0.0), 1.0); }
var<private> g_wp: vec3f;
const WK_REF: bool = ${ref ? 'true' : 'false'};
fn wkskyAmbient(n: vec3f) -> vec3f { return ambient(g_wp, n); }
fn wktrainWake(p: vec3f, wk: vec4f, wk2: vec4f) -> vec3f {
  // wk = front s, speed, s of this point
  let d = wk.x - wk.z;
  if (wk.y < 0.5 || d < -3.0 || d > 130.0) { return vec3f(0.0); }
  let k = smoothstep(-3.0, 3.0, d) * (1.0 - smoothstep(90.0, 130.0, d)) * (0.35 + 0.4 * exp(-max(d, 0.0) / 10.0));
  return vec3f(TDIR.x, 0.0, TDIR.y) * wk.y * k;
}
fn wkcoalesceKeep(size: f32, exposure: f32, wpos: vec3f) -> f32 {
${ref ? '  return 1.0;' : '  let dist = max(distance(wpos, frame.camPos.xyz), 0.1); let w = size * max(wU.wind.w, 300.0) / dist * (0.25 + 1.5 * exposure * exposure); return clamp((w - 1.0) / 2.0, 0.0, 1.0);'}
}
`;
const COMMON = /* wgsl */ `
const WK_STAINS = ${STAINS};
struct wkPart { o: vec4f, x: vec4f, y: vec4f, c: vec4f, m: vec4u, n: vec4u, f: vec4f, g: vec4f };
struct WkU {
  flex: vec4f,   // s0, 1/step, count, gain
  lat: vec4f,    // lateral dir xyz, time
  misc: vec4f,   // prev time, atlas w, atlas h, 0
  wind: vec4f,
  wake: vec4f, wake2: vec4f, pwake: vec4f,
  tab: array<vec4f, ${2 * FLEX_MAX}>,
  stain: array<vec4f, ${2 * STAINS}>,
  gal: array<vec4f, 6>,
  mouth: array<vec4f, 24>,
  cage: array<vec4f, 4>,   // origin at truss start + length; heading xz, scale, start; cap, half width, batter, truss half width; truss bottom, tower head, tower start, grade
};
@group(1) @binding(0) var<uniform> wU: WkU;
@group(1) @binding(1) var<storage, read> wParts: array<wkPart>;
@group(1) @binding(2) var wTex: texture_2d_array<f32>;
@group(1) @binding(3) var wAtlas: texture_2d<f32>;
@group(1) @binding(4) var wSmp: sampler;

fn wkflexAt(s: f32, prev: u32) -> vec3f {
  let n = i32(wU.flex.z);
  if (n < 2) { return vec3f(0.0); }
  let x = clamp((s - wU.flex.x) * wU.flex.y, 0.0, f32(n - 1) - 0.001);
  let i = i32(x) + i32(prev) * ${FLEX_MAX};
  return mix(wU.tab[i].xyz, wU.tab[i + 1].xyz, fract(x));
}
fn wkflexOff(fx: vec3f, s: f32, w: f32) -> vec3f { return (vec3f(0.0, fx.x, 0.0) + wU.lat.xyz * fx.y) * (w * wU.flex.w); }
// Share of the surroundings closed off by the crossing's own frame at a point on a face.
fn wkCage(p: vec3f, n: vec3f) -> f32 {
  let h = wU.cage[1]; let e = wU.cage[2]; let f = wU.cage[3];
  let r = p + n * 0.25 - wU.cage[0].xyz; let side = vec2f(-h.y, h.x);
  let x = dot(r.xz, h.xy) / h.z; let l = dot(r.xz, side); let a = abs(l); let y = r.y - x * f.w;
  if (x < h.w || x > wU.cage[0].w + 0.5 || y > -0.35) { return 0.0; }
  let out = saturate(dot(n.xz, side) * sign(l));
  var k: f32;
  if (x > 0.0 && y > f.x - 0.3) {
    // between the chords: the near web of each truss is open to the gorge, everything behind it is enclosed
    // the lower chord keeps some of its sky; upward faces inside the chord pack stay open
    let pack = smoothstep(e.w - 1.25, e.w - 0.95, a) * saturate(n.y);
    k = smoothstep(e.w, e.w - 0.8, a) * smoothstep(-0.5, -1.2, y) * mix(1.0, 0.85, smoothstep(-1.5, f.x, y)) * (1.0 - 0.7 * pack * smoothstep(f.x + 1.2, f.x + 0.7, y));
    // the open end over the tower lets a little light in
    k *= 0.75 + 0.25 * smoothstep(0.0, 2.5, x);
    return k * (1.0 - 0.6 * out * smoothstep(e.w - 0.9, e.w - 0.3, a));
  }
  var hw = e.y + e.z * max(e.x - y, 0.0);
  let d = max(f.y - y, 0.0);
  if (x > f.z - 0.8 - 0.083 * d) { hw = e.w - 0.15 + d / 6.0; }
  k = smoothstep(hw + 0.55, hw - 0.7, a) * mix(1.0, 0.7, smoothstep(7.0, 17.0, -y)) * smoothstep(-0.35, -0.7, y);
  // a face turned outward near the flank sees open air
  return k * (1.0 - 0.7 * out * smoothstep(hw - 1.8, hw - 0.3, a));
}
fn wkWay() -> bool { return (u32(wU.lat.y + 0.5) & 1u) != 0u; }
fn wksb4(v: u32) -> vec4f { return unpack4x8unorm(v) * 2.0 - 1.0; }
`;

const VERT = /* wgsl */ `
struct wkWIn { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f, @location(3) d: vec4f, @builtin(instance_index) ii: u32 };
fn wkhs(x: f32) -> f32 { var p = fract(x * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
fn wkswing(s: f32, p: vec3f, pivot: vec3f, t: f32, vib: f32, wk: vec4f) -> vec3f {
  let w = wktrainWake(pivot, vec4f(wk.xy, s, 0.0), wU.wake2) + wU.wind.xyz * (0.7 + 0.5 * sin(t * 0.9 + s));
  let ang = w.xz * 0.025 + vib * 0.09 * vec2f(sin(t * 7.3 + s), sin(t * 6.1 + s * 2.0));
  let r = p - pivot; let d = -r.y;
  return vec3f(ang.x * d, dot(ang, ang) * d * 0.5, ang.y * d);
}
fn wkmoduleVertex(v: wkWIn) -> wkV2F {
  if (v.ii == 0u) {
    var o = wkmakeV2F(v.a.xyz, v.b.xyz, vec2f(v.a.w, v.b.w));
    if (v.d.w > -9000.0) {
      o.wpos += wkflexOff(wkflexAt(v.d.w, 0u), v.d.w, 1.0);
      o.prevWpos += wkflexOff(wkflexAt(v.d.w, 1u), v.d.w, 1.0);
      o.pos = frame.viewProj * vec4f(o.wpos, 1.0);
    }
    o.ext = v.c; o.ext2 = v.d; o.col = vec4f(v.a.xyz, 0.0);
    o.mat = vec4u(0u, u32(v.c.x + 0.5), 0u, 0u);
    return o;
  }
  let P = wParts[v.ii];
  let L = P.o.w; let hy = P.x.w; let hz = P.y.w;
  let ax = P.x.xyz; let ay = P.y.xyz; let az = cross(ax, ay);
  let flags = P.m.x; let mat = flags & 15u; let shape = (flags >> 4u) & 15u;
  let B = unpack4x8unorm(P.m.z); let C = wksb4(P.m.w);
  let seed = f32(P.n.y >> 16u) / 65535.0;
  let K = unpack4x8unorm(P.n.w);
  let mid = P.o.xyz + ax * (L * 0.5);

  var keep = 1.0;
  if (K.x > 0.0) { keep = wkcoalesceKeep(K.x * 0.5, K.y, mid); if (shape == 13u) { keep *= 1.0 - wU.wake2.x; } }
  var lp: vec3f; var ln: vec3f; var face = 0u; var edge = 0.0;
  var o: wkV2F;
  var cav = 0.0;
  ${ASHLAR_VERT}${TIMBER_VERT}if (v.c.x < 1.5) {
    face = u32(v.c.z + 0.5);
    let t = v.a.x; let hm = min(hy, hz);
    let wear = B.x;
    var bev = min(hm * 0.4, select(0.005 + 0.018 * wear, 0.02 + 0.05 * wear, mat == 4u));
    if ((flags & 256u) != 0u) { bev = min(hm * 0.3, 0.003); }
    let cid = select(0.0, 1.0, v.a.y > 0.0) + select(0.0, 2.0, v.a.z > 0.0);
    let ch = wkhs(seed * 91.7 + cid * 3.1);
    let xs0 = t * L;
    var cb = bev;
    // worn and battered arrises: bites of varying depth along each corner, wane on one corner
    let wob = sin(xs0 * 1.7 + ch * 40.0) * 0.5 + sin(xs0 * 4.3 + ch * 17.0) * 0.35 + sin(xs0 * 9.1 + ch * 5.0) * 0.15;
    if ((flags & 65536u) != 0u) { cb = 0.001; }
    else if ((flags & 1024u) != 0u) {
      // hewn ties: one or two waney corners, the rest chipped and uneven
      let wn = step(0.6, ch);
      cb = clamp((0.006 + 0.012 * fract(ch * 7.0)) * (1.0 + 0.9 * wob) + wn * hm * (0.25 + 0.35 * sin(xs0 * 2.3 + ch * 30.0)), 0.002, hm * 0.7);
    } else if (mat == 0u) {
      cb = bev * 0.75 * (0.55 + 0.9 * ch) * (1.0 + 0.8 * wob * C.w);
      let wane = step(0.72, wkhs(seed * 13.1 + cid)) * C.w * hm * 0.35 * smoothstep(0.2, 0.8, sin(t * 3.14159) + ch - 0.5);
      cb = clamp(cb + wane, 0.002, hm * 0.6);
    } else if (mat == 4u) { cb = clamp(bev * (0.4 + 1.4 * ch) * (1.0 + 1.1 * wob), 0.008, hm * 0.6); }
    let n3 = v.b.xyz;
    let eb = min(cb, min(hm * 0.4, L * 0.2)) ;
    let x = xs0 - v.c.y * v.c.w * eb + n3.x * eb * v.c.w;
    let sec = v.a.yz * (vec2f(hy, hz) - cb) + n3.yz * cb;
    ln = n3;
    if (face >= 4u) { let cs = select(P.c.xy, P.c.zw, n3.x > 0.0); ln = normalize(vec3f(n3.x, -cs.x * n3.x, -cs.y * n3.x)); }
    let xs = x + mix(dot(P.c.xy, sec), dot(P.c.zw, sec), t);
    lp = vec3f(xs, sec);
    edge = v.b.w;
    o.ext = vec4f(lp, t);
    if (mat == 4u && face < 4u) {
      // rock-faced pitch: the middle of the face stands proud
      let inn = (1.0 - smoothstep(0.55, 1.0, abs(select(v.a.y, v.a.z, (face & 1u) == 0u)))) * min(1.0, sin(t * 3.14159) * 1.8);
      let rk = fract(sin(dot(v.a.xyz, vec3f(12.9898, 78.233, 37.719)) + seed * 100.0) * 4375.8545);
      let pit = select(0.0, 0.13 * wear, wear > 0.4);
      lp += n3 * inn * pit * (0.3 + 1.0 * rk);
      ln = normalize(n3 + (vec3f(cos(t * 3.14159), v.a.y, v.a.z) - n3 * dot(n3, vec3f(0.0, v.a.yz))) * (2.0 + 4.0 * rk) * pit * inn);
    }
    // bow, crook and twist from seasoning
    let bw = sin(clamp(t, 0.0, 1.0) * 3.14159) ;
    let bow = C.xy * 0.06 * min(1.0, L / 3.0);
    lp.y += bow.x * bw + 0.002 * sin(t * 9.0 + seed * 30.0) * C.w; lp.z += bow.y * bw;
    ln.x -= dot(ln.yz, bow) * cos(t * 3.14159) * 3.14159 / max(L, 0.3);
    let tw = C.z * 0.05 * (t - 0.5);
    lp = vec3f(lp.x, lp.y - lp.z * tw, lp.z + lp.y * tw);
  } else {
    var r = 1.0;
    if (shape == 1u) { r = 1.0 - B.z * v.a.x; }
    lp = vec3f(v.a.x * L, v.a.y * hy * r, v.a.z * hz * r);
    ln = v.b.xyz;
    face = u32(v.c.y + 0.5);
    edge = v.c.z;
    if (shape == 4u || shape == 11u || shape == 13u || shape == 14u) {
      // per-stone deformation so one template reads as many
      let q = v.a.xyz * vec3f(2.0, 1.0, 1.0) - vec3f(1.0, 0.0, 0.0);
      let k = vec3f(wkhs(seed * 7.1), wkhs(seed * 3.3), wkhs(seed * 5.9)) - 0.5;
      if (shape == 13u) { lp.x = L * 0.5 + (lp.x - L * 0.5) * (1.0 + k.x * 0.6); lp.z *= 1.0 + k.y * 0.6 + q.x * k.z; } else { lp += (q.yzx * k * 0.45 + 0.08 * sin(q * 5.0 + seed * 50.0)) * vec3f(L * 0.5, hy, hz); }
    }
    if (shape == 1u) { let bw = sin(v.a.x * 3.14159); lp.y += C.x * 0.06 * bw * min(L / 3.0, 2.0); lp.z += C.y * 0.06 * bw; }
    o.ext = vec4f(lp, v.c.w);
  }
  var s = lp;
  if ((flags & 131072u) != 0u) { s = vec3f(0.0); } else if (keep < 1.0) { s = vec3f(L * 0.5 + (lp.x - L * 0.5) * select(keep, 1.0, P.g.w < 0.0 && mat == 0u), lp.yz * keep); }
  let w = P.o.xyz + ax * s.x + ay * s.y + az * s.z;
  let wn = normalize(ax * ln.x + ay * ln.y + az * ln.z);
  o.uv = vec2f(0.0); o.col = vec4f(w, edge);
  o.nrm = wn;
  var wp = w; var pp = w;
  if (P.f.w > 0.0) {
    let ss = P.f.x + P.f.y * lp.x;
    let fw = clamp((w.y - P.f.z) * P.f.w, 0.0, 1.0);
    let f0 = wkflexAt(ss, 0u); let f1 = wkflexAt(ss, 1u);
    wp += wkflexOff(f0, ss, fw); pp += wkflexOff(f1, ss, fw);
    if ((flags & 512u) != 0u) { let piv = P.o.xyz + ax * (L * 1.75); wp += wkswing(ss, w, piv, wU.lat.w, f0.z, wU.wake); pp += wkswing(ss, w, piv, wU.misc.x, f1.z, wU.pwake); }
  }
  o.wpos = wp; o.prevWpos = pp;
  o.pos = frame.viewProj * vec4f(wp, 1.0);
  o.mat = vec4u(v.ii, mat, face, flags >> 4u);
  // per-face exposure resolved here for parts without a strip
  let E = unpack4x8unorm(P.n.z);
  if (v.c.x > 2.5) { cav = v.c.y; }
  o.ext2 = vec4f(E[min(face, 3u)], cav, 0.0, 0.0);
  return o;
}
`;

const SPLIT = /* wgsl */ `var crk = 0.0; var wallN = vec3f(0.0);
  if ((P.m.x & 32768u) != 0u) {
    // open end split: a wedge cavity followed inward from the surface, so its far wall catches light
    let D = abs(P.f.x); let e = abs(select(0.0, L, P.f.x > 0.0) - lp.x);
    let nz = textureSampleLevel(wTex, wSmp, vec2f(e * 0.7 + sd * 9.0, sd), 12, 2.0);
    let zc = P.f.z + (nz.g - 0.5) * 0.05 * min(e * 6.0, 1.0) + (fib - 0.5) * 0.002;
    let wd = P.f.y * 0.5 * pow(clamp(1.0 - e / D, 0.0, 1.0), 1.3) * (0.7 + 0.6 * nz.b);
    let dep = 0.05 + 0.06 * clamp(1.0 - e / D, 0.0, 1.0);
    let d0 = lp.z - zc - (lp.y - h.x) * (r1 - 0.5) * 0.3;
    let endf = face == select(4u, 5u, P.f.x > 0.0);
    let aa = max(foot * 0.6, 0.0004);
    if (wd > 0.0 && (face == 0u || endf)) {
      let wy = select(wd, wd * clamp(1.0 - (h.x - lp.y) / dep, 0.0, 1.0), endf);
      crk = (1.0 - wkssq(wy - aa * 0.5, wy + aa, abs(d0))) * min(1.0, 2.0 * wy / aa);
      let V = normalize(frame.camPos.xyz - v.col.xyz); let lv = vec3f(dot(V, ax), dot(V, ay), dot(V, az));
      let tw = select((sign(-lv.z) * wd - d0) / -select(lv.z, 0.01, abs(lv.z) < 0.01), 0.02 / max(abs(lv.x), 0.2), endf);
      let depth = clamp(select(tw * max(lv.y, 0.1), tw, endf), 0.0, dep);
      let lit = exp(-depth / 0.008) * select(1.0, 0.5, endf);
      c = mix(c, c * 0.75, (1.0 - wkssq(wy, wy + 0.01, abs(d0))) * 0.6);
      c = mix(c, mix(vec3f(0.004), c * 0.55, lit), crk);
      ao *= 1.0 - crk * (1.0 - lit) * 0.9; rough = mix(rough, 1.0, crk);
      crk *= 1.0 - lit * 0.7;
      wallN = az * sign(lv.z) * crk * lit;
    }
  }`;
const noSplit = (t) => t.replace(SPLIT, '').replace(/if \(crk > 0.0\) \{[^}]*\}/, '');
const FRAG = /* wgsl */ `
var<private> g_stn: vec3f; var<private> g_w4: vec4f; var<private> g_sh: f32; var<private> g_cut: f32; var<private> g_dlx: vec3f; var<private> g_dly: vec3f; var<private> g_foot: f32;
fn wkT(l: i32, uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return textureSampleGrad(wTex, wSmp, uv, l, dx, dy); }
fn wkssq(a: f32, b: f32, x: f32) -> f32 { return smoothstep(a, b, x); }
fn wkslope(c: vec4f) -> vec2f { return c.gb * 2.0 - 1.0; }
// Lekner-Dorf wet darkening
fn wkwetC(c: vec3f, w: f32) -> vec3f { return mix(c, c / (1.0 + 1.6 * (1.0 - c)), w); }

// great.js: beyond 40 reference metres bridge timber takes one isotropic tap and drops detail under a pixel
var<private> g_far: bool;
fn wkTW(l: i32, uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f {
  if (g_far) { return textureSampleLevel(wTex, wSmp, uv, l, 10.0 + 0.5 * log2(max(sqrt(dot(dx, dx) * dot(dy, dy)), 1e-12))); }
  return wkT(l, uv, dx, dy);
}
// ------------------------------------------------------------------ timber
fn wkwoodSurf(v: wkV2F, P: wkPart, N: vec3f) -> wkSurface {
  var s = wkdefaultSurface(N);
  let L = P.o.w; let h = vec2f(P.x.w, P.y.w);
  let ax = P.x.xyz; let ay = P.y.xyz; let az = cross(ax, ay);
  let A = unpack4x8unorm(P.m.y); let B = unpack4x8unorm(P.m.z); let K = unpack4x8unorm(P.n.w);
  let age = A.x; let creo = A.y; let damp = A.z; let soot = A.w;
  let sd = f32(P.n.y >> 16u) / 65535.0;
  let r1 = wkhs(sd * 71.3); let r2 = wkhs(sd * 37.9 + 0.3); let r3 = wkhs(sd * 113.1 + 0.7);
  let face = v.mat.z; let lp = v.ext.xyz;
  let foot = g_foot;
  let near = 1.0 - wkssq(0.004, 0.02, foot);
  // per-lot colour: fir (pink tan) to larch (russet)
  // member to member spread wide enough to read across the gorge
  let tv = wkhs(sd * 3.7 + 0.11); let val = mix(0.72, 1.2, tv * (0.6 + 0.4 * tv));
  let fresh = mix(vec3f(0.21, 0.165, 0.125), vec3f(0.18, 0.145, 0.112), r3) * (0.9 + 0.2 * r2);
  let aged = mix(vec3f(0.108, 0.082, 0.064), vec3f(0.088, 0.075, 0.064), fract(r3 * 4.1)) * val;
  // silvered lignin with a faint cool cast that holds against the low warm sun
  let grey = mix(vec3f(0.175, 0.168, 0.158), vec3f(0.13, 0.125, 0.118), fract(r1 * 5.3)) * val * mix(vec3f(0.98, 1.0, 1.03), vec3f(1.05, 1.0, 0.93), r3);

  let F = f32(face);
  // which texture axes
  let isEnd = face >= 4u;
  let across = select(lp.z, lp.y, (face & 1u) == 1u);
  let hw = select(h.y, h.x, (face & 1u) == 1u);
  var tdir = select(az, ay, (face & 1u) == 1u);
  var q = vec2f(lp.x, across);
  let gFar = P.g.w < 0.0 && !WK_REF && distance(v.col.xyz, frame.camPos.xyz) * 1300.0 > 40.0 * max(wU.wind.w, 300.0); g_far = gFar; // great.js: distant bridge timber
  var qx = select(g_dlx.xz, g_dlx.xy, (face & 1u) == 1u); var qy = select(g_dly.xz, g_dly.xy, (face & 1u) == 1u);
  let round_ = ((P.m.x >> 4u) & 15u) == 1u;

  // simulated exposure from the atlas
  var W4 = vec4f(v.ext2.x, 0.0, 0.0, 1.0);
  W4.y = damp * 0.35 * (1.0 - wkssq(0.0, 2.0, v.col.y - P.g.x)) + damp * 0.12;
  if (P.n.x != 0u) {
    let au = f32(P.n.x & 0xffffu); let av = f32(P.n.x >> 16u); let nn = f32(P.n.y & 0xffffu);
    let ff = select(F, 0.0, isEnd);
    let vv = clamp(across / hw * 0.5 + 0.5, ${(0.5 / FS).toFixed(3)}, ${(1 - 0.5 / FS).toFixed(3)});
    let tu = clamp(lp.x / L * nn, 0.5, nn - 0.5);
    W4 = textureSampleLevel(wAtlas, sLin, vec2f(au + tu, av + (ff + vv) * ${FS}.0) / wU.misc.yz, 0.0);
    if (isEnd) { W4 = vec4f(0.6 * P.g.y, W4.y, 0.0, 0.9); }
  }

  var drift = vec4f(0.3, 0.5, 0.0, 0.5); var late = 0.3; var mot = 0.5; var chk = 0.0; var fib = 0.5; var knot = 0.0; var sl = vec2f(0.0);
  let variant = i32(min(r1 * 3.0, 2.99));
  var edgeD = hw - abs(across);
  if (round_) { q = vec2f(lp.x, v.ext.w * 6.283 * h.x); edgeD = 1.0; qx = vec2f(g_dlx.x, foot * 0.5); qy = vec2f(g_dly.x, -foot * 0.5); tdir = normalize(cross(ax, N) + 1e-4); }
  if (isEnd || (round_ && face == 1u)) {
    let pith = (vec2f(r2, r3) - 0.5) * select(h * 3.0, h * 0.8, min(h.x, h.y) > 0.09);
    let d = lp.yz - pith; let rr = length(d);
    let nz = wkTW(12, (lp.yz + sd) * 1.3, g_dlx.yz * 1.3, g_dly.yz * 1.3);
    let ph = rr / (0.005 + 0.005 * r3) + nz.g * 9.0 + 1.2 * sin(rr * 70.0 + sd * 20.0);
    late = mix(0.3, wkssq(0.3, 1.0, fract(ph)) * (0.4 + 0.8 * nz.b), near * 0.55);
    let split = (1.0 - wkssq(0.002, 0.006 + foot, abs(lp.y - (r1 - 0.5) * h.x + (nz.g - 0.5) * 0.03 + lp.z * (r3 - 0.5) * 0.6))) * wkssq(-0.3, 0.6, lp.z / h.y * sign(r2 - 0.5) + age - 0.3);
    let ang = atan2(d.y, d.x) / 6.283 * 7.0 + sd * 10.0 + nz.b * 0.5;
    chk = (1.0 - wkssq(0.0, 0.06 + foot * 4.0, abs(fract(ang) - 0.5))) * step(0.4, wkhs(floor(ang))) * age * (0.3 + 0.7 * near); chk = max(chk, split);
    var nz2 = nz; if (!gFar) { nz2 = wkT(12, (lp.yz + sd * 3.0) * 5.0, g_dlx.yz * 5.0, g_dly.yz * 5.0); }
    mot = nz.g * 0.75 + nz2.b * 0.25; fib = nz.b * 0.5 + nz2.g * 0.5;
    edgeD = 1.0;
    tdir = ay;
  } else {
    let sc = vec2f(0.25, 1.0) * (0.85 + 0.35 * r3);
    let flip = select(1.0, -1.0, r2 > 0.5);
    let uv = (vec2f(q.x * flip, q.y) + vec2f(sd * 17.0 + F * 1.37, 0.5 + (r3 - 0.5) * 0.3 + F * 0.29)) * sc;
    let k = sc * vec2f(flip, 1.0);
    let ta = wkTW(variant * 2, uv, qx * k, qy * k);
    let tb = wkTW(variant * 2 + 1, uv, qx * k, qy * k);
    // weathering stretched along the grain, at a longer scale than the tile
    let bk = vec2f(0.1, 0.7); let dn = wkTW(12, q * bk + vec2f(sd * 5.0, F * 0.41), qx * bk, qy * bk); drift = vec4f(dn.r, dn.g, dn.a, dn.b);
    late = ta.r * mix(0.6, 1.4, drift.g); mot = ta.g; chk = ta.b; fib = ta.a; knot = tb.r;
    sl = wkslope(tb) * vec2f(flip, 1.0);
    // the one deep shake that boxed-heart timbers open toward the pith
    let mainChk = step(0.08, hw) * step(0.35, wkhs(sd * 5.0 + F));
    if (mainChk > 0.0 && foot < 0.05 && !gFar) {
      let o = textureSampleLevel(wTex, wSmp, vec2f(q.x * 0.11 + sd, sd + F * 0.2), 12, 3.0);
      let cc = (wkhs(sd * 9.0 + F) - 0.5) * hw * 0.8 + (o.g - 0.5) * 0.16 + (fib - 0.5) * 0.008;
      let along = wkssq(0.42, 0.58, textureSampleLevel(wTex, wSmp, vec2f(q.x * 0.05, sd * 3.0 + F), 12, 4.0).g);
      let wid = (0.002 + 0.005 * age) * along * (0.5 + mot) * wkssq(0.1, 0.5, age);
      let dd = abs(q.y - cc);
      let cw = max(wid, foot * 0.7);
      chk = max(chk, (1.0 - wkssq(cw * 0.4, cw, dd)) * min(1.0, wid / cw) * step(1e-4, wid));
    }
  }
  chk *= wkssq(0.1, 0.6, age);

  g_w4 = W4;
  // ---- colour history, in final linear albedo ----
  let dose = W4.x;
  let pm = (v.col.xyz.xz + vec2f(v.col.y * 0.7, -v.col.y * 0.5)) * 0.07;
  let broad = textureSampleLevel(wTex, wSmp, pm, 12, 3.0).g;
  let freshK = step(0.5, K.w);
  let ex = (1.0 - exp(-3.5 * age));
  let shelter = wkssq(-0.2, -0.8, N.y);
  var siv_ = 0.92 * wkssq(0.05, 0.85, ex * (0.24 + 0.75 * dose) + (mot - 0.5) * 0.7 + (drift.g - 0.5) * 0.9 + (r3 - 0.5) * 0.4 + (broad - 0.5) * 0.9 - shelter * 0.3) * (1.0 - 0.75 * freshK);
  var c = mix(fresh, aged, wkssq(0.0, 0.6, age + 0.15) * (1.0 - 0.6 * freshK));
  c = mix(c, grey, siv_);
  // bridge timber: each stick carries its own history, from dark red-brown heartwood to bleached silver
  let bridged = (P.m.x & 1024u) == 0u && P.g.z > 0.0;
  var tone = grey; var core = aged;
  let young = select(0.0, K.w, bridged); var lift = 1.0;
  if (bridged) {
    let u1 = wkhs(sd * 191.7 + 0.53); let u2 = wkhs(sd * 57.31 + 0.91); let u3 = wkhs(sd * 23.17 + 0.27);
    // how far the face turns in toward the centre line (cheaper here than a second look-up of the envelope)
    let hc = vec2f(-wU.cage[1].y, wU.cage[1].x); var inward = saturate(-dot(N.xz, hc) * sign(dot((v.col.xyz - wU.cage[0].xyz).xz, hc)));
    if (P.g.w < 0.0) { inward = 0.0; }
    // faces sheltered inside the frame or turned under keep their brown while the weather faces bleach
    let amount = P.g.z + 0.05 + clamp((dose - 0.6) * 0.4, -0.22, 0.14) + (mot - 0.5) * 0.45 + (drift.g - 0.5) * 0.6 - max(shelter * 0.35, inward * 0.2);
    siv_ = wkssq(0.3, 0.8, amount) * (1.0 - 0.8 * young);
    // value and hue vary separately from stick to stick
    let v1 = 0.8 + 0.35 * u1; let v2 = 0.8 + 0.45 * u2;
    lift = select(1.0, B.z * 4.0, B.z > 0.0 && !round_);
    core = mix(vec3f(0.09, 0.052, 0.036), vec3f(0.068, 0.054, 0.046), u3 * u3) * v1;
    core = mix(core, vec3f(0.128, 0.094, 0.068) * (0.9 + 0.2 * u2), young);
    lift = mix(lift, 2.3 + 0.8 * u1, young);
    tone = mix(vec3f(0.128, 0.135, 0.143), vec3f(0.146, 0.141, 0.134), fract(u3 * 7.1)) * v2;
    c = mix(core, tone, siv_ * 0.95) * 1.08;
  }
  let silver = siv_;
  c *= select(0.78 + 0.44 * broad, 0.88 + 0.24 * broad, bridged) * (0.6 + 0.8 * mot) * mix(1.06, mix(0.8, 0.78, silver), clamp(late, 0.0, 1.0))  * (0.8 + 0.4 * fib);
  // slow soiling along each member: the scale that survives at a hundred metres
  c *= mix(select(0.66, 0.76, bridged), select(1.2, 1.3, bridged), wkssq(0.36, 0.64, drift.g * 0.75 + mot * 0.25));
  // long dark fungal streaks in the open grain of old timber
  c *= 1.0 - 0.4 * silver * (1.0 - wkssq(0.25, 0.45, mot + (fib - 0.5) * 0.4));
  c *= 1.0 - 0.5 * knot;
  var rough = mix(0.86, 0.95, silver); var ao = 1.0; var creaseSh = 1.0;

  let isTie = (P.m.x & 1024u) != 0u;
  var chipN = vec2f(0.5); if (!gFar) { chipN = wkT(12, vec2f(q.x * 0.35 + sd * 3.0, F * 0.31 + sign(across) * 0.5), vec2f(qx.x * 0.35, 0.0), vec2f(qy.x * 0.35, 0.0)).gb; }
  // sparse chipped patches on arrises, never a continuous outline
  let ed = (1.0 - wkssq(0.0, 0.006 + 0.04 * wkssq(0.55, 0.8, chipN.x) * B.x, edgeD + (chipN.y - 0.5) * 0.012)) * wkssq(0.45, 0.65, chipN.x) * select(1.0, 0.25, isTie);
  c = mix(c, core * 1.35, ed * 0.55 * B.x);
  if (B.w > 0.0 && N.y > 0.7) { c = mix(c, aged * 1.2, B.w * 0.5 * wkssq(0.3, 0.7, mot) * (1.0 - wkssq(0.02, 0.12, abs(across)))); rough -= 0.08 * B.w; }

  // creosote fades to a dull grey-brown; untreated old ties silver over
  if (creo > 0.0) {
    let fade = wkssq(0.05, 0.95, age) * (0.5 + 0.5 * dose);
    let cc = mix(vec3f(0.04, 0.032, 0.027), mix(vec3f(0.095, 0.083, 0.073), vec3f(0.13, 0.127, 0.124), fract(r3 * 3.7)) * (0.75 + 0.5 * r2), fade);
    c = mix(c, cc * (0.55 + 0.9 * mot) * mix(1.08, 0.9, clamp(late, 0.0, 1.0)) * (0.84 + 0.32 * fib) * (0.82 + 0.36 * drift.g), creo * (0.97 - 0.25 * ed));
    rough = mix(rough, mix(0.8, 0.93, age), creo);
  }
  let downward = abs(N.y) < 0.75;
  let streakUV = select(vec2f(q.x * 0.5, q.y * 0.5), vec2f(dot(v.col.xz, vec2f(0.8, 0.6)) * 1.3, v.col.y * 0.22), downward);
  let sf = vec2f(foot * 1.2, 0.0);
  let st = wkTW(12, streakUV, sf, sf.yx).r;
  let grime = wkssq(0.12, 0.85, W4.y * (0.5 + 1.1 * st) + (mot - 0.5) * 0.15);
  c = mix(c, c * vec3f(0.5, 0.48, 0.46), grime * select(0.8, 0.6 - 0.3 * young, bridged));
  if (!isEnd && !round_) {
    // water wicks in from the ends; on upright members it runs down from the upper joint
    let eD = min(lp.x, L - lp.x);
    c *= 1.0 - 0.3 * (1.0 - wkssq(0.0, 0.25 + 0.6 * mot, eD)) * (0.4 + 0.6 * age);
    let gAx = abs(ax.y); let gAc = dot(tdir, vec3f(0.0, -1.0, 0.0));
    let runLen = 0.8 + 4.0 * drift.g * drift.g;
    let run = (1.0 - wkssq(runLen * 0.2, runLen, select(lp.x, L - lp.x, ax.y > 0.0))) * wkssq(0.5, 0.68, drift.g + (drift.a - 0.5) * 0.3) * wkssq(0.6, 0.9, gAx);
    let fromTop = hw + across * sign(gAc);
    let drip = (1.0 - wkssq(0.0, (0.08 + 0.5 * st * st) * (0.4 + 1.2 * drift.g), fromTop)) * wkssq(0.55, 0.85, st + (mot - 0.5) * 0.35 + (drift.g - 0.5) * 0.5) * wkssq(0.5, 0.8, abs(gAc)) * select(1.0, 0.6, bridged);
    c = mix(c, c * vec3f(0.48, 0.46, 0.44), max(run, drip) * (0.4 + 0.5 * age) * (1.0 - 0.5 * young) * select(0.9, 0.0, (P.m.x & 1024u) != 0u));
  }
  // dissolved iron washed down from hardware: orange-brown core, blue-black tannin halo
  let iv = W4.z * W4.z * 1.3 * (0.3 + 1.8 * st * st + (fib - 0.5) * 0.6 + (mot - 0.5) * 0.5);
  let halo = wkssq(0.03, 0.45, iv);
  c = mix(c, c * vec3f(0.42, 0.4, 0.42), halo * 0.75);
  c = mix(c, mix(vec3f(0.115, 0.065, 0.04), vec3f(0.07, 0.045, 0.035), fib), wkssq(0.4, 0.95, iv) * 0.75);
  if (bridged) { c = mix(c, c * vec3f(0.45), wkssq(0.75, 1.1, W4.z * 1.3) * wkssq(0.02, 0.08, foot) * 0.6); }
  // soot and cinder fall under the deck
  let up = wkssq(-0.2, 0.9, N.y);
  let so = clamp(soot * (0.6 + 0.55 * up) * (0.55 + 0.9 * mot + (st - 0.5) * 0.7) * (1.0 - 0.75 * max(freshK, young)), 0.0, 1.0);
  c = mix(c, vec3f(0.032, 0.03, 0.029) * (0.7 + 0.6 * mot), so * select(0.78, 0.5, isTie));
  // cinders and needle litter lie unevenly on the flat upper faces under the deck
  if (bridged) {
    let lie = wkssq(0.6, 0.95, N.y)  * (0.5 + 0.5 * saturate(soot * 3.0));
    let bedc = lie * wkssq(0.3, 0.7, mot * 0.5 + drift.g * 0.5 + (broad - 0.5) + 0.12 - abs(across) / hw * 0.15 * select(0.0, 1.0, !isEnd));
    c = mix(c, vec3f(0.04, 0.036, 0.032) * (0.6 + 0.8 * fib), clamp(bedc + 0.25 * lie, 0.0, 0.8));
  }
  let hag = v.col.y - P.g.x;
  let rot = wkssq(0.45, 0.8, B.y * (0.55 + W4.y + (1.0 - W4.w) * 0.6) + (mot - 0.5) * 0.6);
  if (rot > 0.01) {
    var dc = vec4f(0.3, 0.5, 0.5, 0.3); if (!gFar) { dc = wkT(13, q * vec2f(1.2, 1.6) + sd, qx * 1.4, qy * 1.4); }
    c = mix(c, vec3f(0.07, 0.05, 0.036) * (0.6 + 0.8 * dc.g) * (1.0 - 0.7 * dc.r), rot);
    sl *= 1.0 + rot; ao *= 1.0 - 0.3 * rot;
  }
  let mossF = damp * wkssq(0.3, 0.8, age) * (1.0 - 0.7 * dose) * (0.35 + 0.65 * max(1.0 - wkssq(0.3, 2.8, hag), P.g.w * (1.0 - wkssq(0.5, 4.0, hag))));
  let moss = wkssq(0.45, 0.62, mossF + (mot - 0.5) * 0.7 + (fib - 0.5) * 0.3 + up * 0.1 - creo * 0.2);
  c = mix(c, mix(vec3f(0.055, 0.065, 0.03), vec3f(0.1, 0.1, 0.045), fib), moss * 0.8);
  // moss gathers in patches on upper faces of old timber low in the frame, even away from spray
  let tuft = wkssq(0.55, 0.75, mot * 0.6 + drift.g * 0.6 + (broad - 0.5) * 1.2 - 0.02) * up * up * wkssq(0.4, 0.9, age) * (1.0 - wkssq(3.0, 12.0, hag + (broad - 0.5) * 8.0)) * (1.0 - creo) * step(0.5, fract(r2 * 7.7)) * (1.0 - soot);
  c = mix(c, mix(vec3f(0.05, 0.056, 0.024), vec3f(0.085, 0.085, 0.035), fib), clamp(tuft, 0.0, 1.0) * 0.75);
  if (foot < 0.03 && creo < 0.5 && !isTie) { let li = wkT(11, q * 0.8 + sd, qx * 0.8, qy * 0.8).g; c = mix(c, vec3f(0.25, 0.25, 0.21), wkssq(0.8, 0.88, li) * wkssq(0.7, 1.0, age) * dose * 0.4); }
  c *= 1.0 - 0.8 * chk; ao *= 1.0 - 0.5 * chk;
  rough = mix(rough, 0.97, max(moss, grime * 0.3));
  if (P.g.w > 0.0) { let wt = P.g.w * (1.0 - wkssq(0.0, 1.5, hag)); c = wkwetC(c, wt * 0.7); rough = mix(rough, 0.6, wt); }

  if (isTie) {
    // oil along the centre, rust and crushed fibre at the rail seats, dirt splashed up the sides
    let lat = abs(lp.x - L * 0.5 + P.g.z);
    c *= mix(0.68, 0.92, creo);
    let band = 1.0 - wkssq(0.05, 0.3 + 0.1 * r1, abs(lat - ${RAIL_C.toFixed(3)}) + (mot - 0.5) * 0.15);
    let oil = (1.0 - wkssq(0.1, 0.55, lat + (mot - 0.5) * 0.3)) * (0.45 + 0.55 * mot);
    c = mix(c, vec3f(0.11, 0.058, 0.034), band * (0.3 + 0.4 * up));
    c *= 1.0 - 0.5 * oil * (0.4 + 0.6 * up); rough -= 0.12 * oil * up;
    let bedded = (P.m.x & 8192u) != 0u;
    let low = select(0.0, 1.0 - wkssq(0.1, 1.0, lp.y / h.x + (mot - 0.5)), bedded);
    // where the timber goes into the stone the crease closes
    let crease = select(0.0, 1.0 - wkssq(0.45, 0.85, lp.y / h.x + (chipN.y - 0.5) * 0.5), bedded && face != 0u);
    ao *= 1.0 - 0.5 * crease; creaseSh = 1.0 - 0.45 * crease;
    c = mix(c, vec3f(0.05, 0.045, 0.04), low * 0.6 * (1.0 - up));
    ao *= 1.0 - 0.45 * (1.0 - wkssq(0.06, 0.14, abs(lat - ${RAIL_C.toFixed(3)})));
    ao *= 1.0 - 0.55 * low * (1.0 - up);
    if ((P.m.x & 8388608u) != 0u) {
      // hewn ties: cut checks, ballast dust settled in the hollows, a darker oil line down the middle
      let ta = wkTW(WT0 + i32(r1 * 2.99), vec2f(lp.x * 0.25 + sd * 3.0, (f32(i32(r2 * 3.99)) + clamp(across / 0.5 + 0.5, 0.05, 0.95)) * 0.25), qx * vec2f(0.25, 0.5), qy * vec2f(0.25, 0.5));
      let cv = max(v.ext2.y, wkssq(0.3, 0.9, 1.0 - ta.g) * 0.7);
      let dust = up * wkssq(0.35, 0.75, mot * 0.6 + ta.b * 0.5 + (1.0 - ta.g) * 0.6 - 0.1) * (0.4 + 0.6 * wkssq(0.3, 1.1, lat));
      c = mix(c, vec3f(0.13, 0.12, 0.108) * (0.8 + 0.4 * ta.b), dust * 0.45);
      c *= (0.92 + 0.16 * ta.b) * (1.0 - 0.7 * saturate(cv * 1.2)); ao *= 1.0 - 0.6 * cv; creaseSh *= 1.0 - 0.7 * saturate(cv * 1.3);
      let ol = (1.0 - wkssq(0.08, 0.3, lat + (ta.b - 0.5) * 0.25)) * up;
      c *= 1.0 - 0.35 * ol; rough -= 0.25 * ol;
    }
  }
${SPLIT}
  if ((P.m.x & 33554432u) != 0u && v.ext2.y > 0.0) { let cv = saturate(v.ext2.y * 1.3); c *= 1.0 - 0.8 * cv; ao *= 1.0 - 0.6 * cv; creaseSh *= 1.0 - 0.8 * cv; }
  if (K.z > 0.0) { // stand-in slab for distant ties
    let pitch = K.z; let gp = foot / pitch;
    let ph = fract(lp.x / pitch + 0.2);
    let gap = mix(wkssq(0.55, 0.62, ph), 0.4, wkssq(0.15, 0.5, gp));
    c = mix(vec3f(0.09, 0.083, 0.077), vec3f(0.015), gap); rough = 0.9; sl = vec2f(0.0);
  }
  // tarred and long-weathered poles
  if ((P.m.x & 4096u) != 0u) {
    let pc = mix(vec3f(0.05, 0.041, 0.034), vec3f(0.1, 0.088, 0.076), wkssq(0.3, 0.75, mot * 0.6 + broad * 0.3 + (r1 - 0.5) * 0.5 + 0.15 * fib));
    c = pc * mix(1.1, 0.75, late) * (1.0 - 0.7 * chk) * mix(0.6, 1.0, wkssq(0.4, 2.2, hag + (mot - 0.5)));
    rough = 0.92;
  }
  if (isEnd) { c *= vec3f(0.62, 0.6, 0.58) * (0.6 + 0.8 * mot); }
  c *= 1.0 - 0.15 * shelter;
  let bump = (0.4 + 0.9 * silver + 0.45 * creo) * (0.6 + 0.8 * drift.g) * (1.0 - moss * 0.5);
  s.normal = normalize(N + (ax * sl.x + tdir * sl.y) * bump);
  if (round_ && face == 1u) { s.normal = N; }
  // joints hold dirt and lose sky
  let joint = W4.w;
  c *= mix(0.55, 1.0, joint);
  // the stick's own tone, laid over its soiling so that it survives to the width of a wide shot
  c *= mix(1.0, lift, 1.0 - 0.6 * moss);
  if (wU.lat.y > 1.5 && bridged && (P.m.x & 67108864u) != 0u) { c *= vec3f(1.07, 1.0, 0.92); }
  if (P.g.w < 0.0 && bridged) { c = mix(c, vec3f(dot(c, vec3f(0.3, 0.6, 0.1))), wU.cage[3].y * 0.6); } // great.js
  s.albedo = max(c, vec3f(0.012)); s.roughness = clamp(rough, 0.3, 1.0); s.spec = 0.5;
  s.ao = ao * mix(0.2, 1.0, joint) * mix(0.55, 1.0, P.g.y);
  if (bridged || (P.m.x & 262144u) != 0u) {
    // inside the frame: sheltered wood holds its grime and soot and sees less sky; direct sun is eased a third
    var cg = 0.0;
    if (P.g.w < 0.0) { cg = select(f32((u32(-P.g.w) >> (min(face, 3u) * 5u)) & 31u) / 31.0, 0.3, isEnd); } else { cg = wkCage(v.col.xyz, N); } // great.js: enclosure per face
    s.albedo *= mix(vec3f(1.0), vec3f(0.72, 0.68, 0.65), cg);
    s.ao = max(s.ao * (1.0 - 0.35 * cg), min(s.ao, 0.02));
    creaseSh *= 1.0 - 0.33 * cg;
  }
  g_sh = mix(0.6, 1.0, joint) * creaseSh;
if (crk > 0.0) { s.albedo = max(c, vec3f(0.004)); g_sh *= 1.0 - crk; s.spec *= 1.0 - crk; s.normal = normalize(s.normal + wallN * 3.0); }
  return s;
}

${TIMBER_FRAG}
${SKIN}
var<private> g_dwx: vec3f; var<private> g_dwy: vec3f; var<private> g_dux: vec2f; var<private> g_duy: vec2f;
struct wkPF { t: vec3f, b: vec3f, uv: vec2f, dx: vec2f, dy: vec2f };
fn wkpframe(p: vec3f, n: vec3f, k: f32) -> wkPF {
  var f: wkPF;
  if (abs(n.y) > 0.7) { f.t = vec3f(1.0, 0.0, 0.0); f.b = vec3f(0.0, 0.0, 1.0); }
  else { f.t = normalize(vec3f(-n.z, 0.0, n.x)); f.b = vec3f(0.0, -1.0, 0.0); }
  f.uv = vec2f(dot(p, f.t), dot(p, f.b)) * k; f.dx = vec2f(dot(g_dwx, f.t), dot(g_dwx, f.b)) * k; f.dy = vec2f(dot(g_dwy, f.t), dot(g_dwy, f.b)) * k;
  return f;
}
fn wkTF(l: i32, f: wkPF, k: f32) -> vec4f { return wkT(l, f.uv * k, f.dx * k, f.dy * k); }

// world directions of +u and +v on the surface
fn wkuvm() -> mat2x3f {
  let det = g_dux.x * g_duy.y - g_duy.x * g_dux.y; let sg = select(1.0, -1.0, det < 0.0);
  let a = (g_dwx * g_duy.y - g_dwy * g_dux.y) * sg; let b = (g_dwy * g_dux.x - g_dwx * g_duy.x) * sg;
  return mat2x3f(a * inverseSqrt(max(dot(a, a), 1e-30)), b * inverseSqrt(max(dot(b, b), 1e-30)));
}
// ------------------------------------------------------------------ ironwork
fn wkironSurf(v: wkV2F, P: wkPart, N: vec3f) -> wkSurface {
  var s = wkdefaultSurface(N);
  let A = unpack4x8unorm(P.m.y); let shape = v.mat.w & 15u;
  let f = wkpframe(v.col.xyz, N, 3.0);
  let r = wkTF(13, f, 1.0);
  let rn = wkssq(0.3, 0.75, r.b * 0.8 + A.x * 0.35);
  var c = mix(vec3f(0.042, 0.04, 0.039), mix(vec3f(0.058, 0.042, 0.034), vec3f(0.095, 0.056, 0.037), r.g * 0.5 + r.a * 0.3), rn);
  s.roughness = 0.62 + 0.25 * rn; s.metallic = 0.35 * (1.0 - rn);
  if (shape == 6u) { // faded red oxide fire pail
    c = mix(vec3f(0.15, 0.04, 0.03), c, wkssq(0.5, 0.7, r.b)); s.metallic = 0.0; s.roughness = 0.6;
  }
  if ((P.m.x & 2048u) != 0u) { c = mix(c, vec3f(dot(c, vec3f(0.33))), 0.4) * 0.6; }
  if ((P.m.x & 16777216u) != 0u) {
    // track fastenings: brown mill scale and rust, dust on the upper faces
    c = mix(vec3f(0.05, 0.036, 0.03), vec3f(0.11, 0.062, 0.04), rn);
    c = mix(c, vec3f(0.1, 0.092, 0.085), wkssq(0.6, 0.95, N.y) * 0.35 * r.g);
    s.roughness = 0.72 + 0.2 * rn; s.metallic = 0.0;
  } else if ((P.m.x & 2097152u) != 0u) {
    // bridge fastenings: dark scaled iron, a dull sheen on the nut
    let nut = select(0.0, 1.0, v.mat.z == 1u);
    c = mix(vec3f(0.018, 0.016, 0.015), vec3f(0.06, 0.034, 0.022), rn * 0.6) * (1.0 + 0.8 * nut);
    s.roughness = mix(0.7, 0.5, nut); s.metallic = 0.25 * nut;
    s.ao = 0.45 + 0.55 * saturate(P.g.y * 1.3);
  } else if ((P.m.x & 262144u) != 0u) { let cg = wkCage(v.col.xyz, N); s.ao = 1.0 - 0.45 * cg; g_sh = 1.0 - 0.33 * cg; }
  if ((P.m.x & 65536u) != 0u) { c = vec3f(0.05, 0.034, 0.026); s.metallic = 0.0; s.roughness = 0.9; s.spec = 0.3; }
  if ((P.m.x & 2162688u) == 2162688u) { c = mix(vec3f(0.022, 0.02, 0.019), vec3f(0.05, 0.03, 0.02), rn); s.roughness = 0.85; s.spec = 0.25; } // great.js: blackened strap iron
  s.albedo = c * (1.0 - 0.4 * r.a);
  return s;
}

// ------------------------------------------------------------------ rail
fn wkrailSurf(v: wkV2F, N: vec3f) -> wkSurface {
  var s = wkdefaultSurface(N);
  let h = v.ext.y; let pol = v.ext.z; let x = v.uv.y;
  let k = vec2f(0.35, 2.0); let uv = vec2f(v.uv.x, x + h * 0.2 + v.ext.w * 0.3);
  let r = wkT(13, uv * k, g_dux * k, g_duy * k);
  let m = wkT(12, vec2f(v.uv.x * 0.02, v.ext.w * 0.37), g_dux * 0.02, g_duy * 0.02);
  var c = mix(vec3f(0.05, 0.039, 0.033), vec3f(0.1, 0.062, 0.043), wkssq(0.3, 0.8, r.b)) * (0.75 + 0.5 * m.g);
  c *= mix(0.7, 1.0, wkssq(0.0, 0.3, h));
  s.roughness = 0.8; s.ao = v.ext2.x; s.albedo = c;
  // wheel-polished running band, shifted to the gauge side
  let band = wkssq(0.93, 0.975, h + (r.b - 0.5) * 0.03) * (1.0 - wkssq(0.012, 0.03, x + (m.g - 0.5) * 0.01));
  let gauge = wkssq(0.82, 0.9, h) * (1.0 - wkssq(-0.03, -0.02, x)) * 0.6;
  var p = max(band, gauge) * pol;
  if (v.ext2.z > 0.5) { p = wkssq(0.6, 1.0, h) * 0.6 * pol; }
  let streak = wkT(12, vec2f(h * 30.0 + x * 60.0, v.uv.x * 0.05), vec2f(g_foot * 20.0), vec2f(g_foot * 20.0)).r;
  s.albedo = mix(c, vec3f(0.52, 0.51, 0.5) * (0.85 + 0.3 * streak), p);
  s.metallic = p; s.roughness = mix(0.8, 0.30 + 0.12 * streak + 0.1 * m.b, p);
  let far = select(wkssq(0.006, 0.03, g_foot), 0.0, frame.camPos.w > 1e8); s.roughness = mix(s.roughness, 0.6, far * p); s.albedo *= 1.0 - 0.35 * far * p;
  return s;
}

// ------------------------------------------------------------------ ballast
// linear albedo of one ballast stone. lat in metres from the centre line, nz and fill vary it.
fn wkBallastC(id: f32, warm: f32, lat0: f32, n1: f32, n2: f32, foul: f32, fill: f32, edge: f32) -> vec3f {
  let lat = abs(lat0);
  var c = mix(vec3f(0.06, 0.06, 0.061), vec3f(0.16, 0.156, 0.152), id * id * 1.15) * mix(vec3f(1.0), vec3f(1.1, 1.0, 0.9), warm);
  c = mix(c, vec3f(0.24, 0.225, 0.2), step(0.94, fract(id * 17.3)) * 0.6);
  c *= 0.82 + 0.36 * n1;
  let centre = 1.0 - wkssq(0.2, 0.75, lat + (n1 - 0.5) * 0.5);
  let seat = 1.0 - wkssq(0.08, 0.5, abs(lat - ${RAIL_C.toFixed(3)}) + (n2 - 0.5) * 0.35);
  // ballast outside the ties stays cleaner than the crib
  let crib = 1.0 - wkssq(1.0, 1.6, lat + (n1 - 0.5) * 0.5);
  c = mix(c, vec3f(0.07, 0.064, 0.059) * (0.7 + 0.6 * id), crib * (0.35 + 0.3 * foul));
  c = mix(c, vec3f(0.085, 0.058, 0.043) * (0.7 + 0.6 * id), clamp(seat * 0.8 + (foul - 0.5) * 0.4, 0.0, 0.85));
  let oil = clamp(centre * (0.75 + 0.5 * foul) + fill * 0.3 - 0.15 + (n2 - 0.5) * 0.5, 0.0, 0.9);
  c = mix(c, vec3f(0.032, 0.03, 0.028) * (0.7 + 0.6 * id), oil * 0.9);
  c = mix(c, vec3f(0.07, 0.062, 0.055) * (0.7 + 0.6 * id), edge * 0.5);
  // years of cinder fall dull the open shoulder in drifts
  let ash = mix(0.5, 1.0, wkssq(0.3, 0.7, n1 * 0.6 + foul * 0.4 + (n2 - 0.5) * 0.3));
  return mix(c, c * vec3f(0.66, 0.66, 0.67), ash);
}
fn wkH8(q: vec2f, lod: f32) -> f32 { return textureSampleLevel(wTex, wSmp, q, 8, lod).a; }
fn wkballastSurf(v: wkV2F, N: vec3f) -> wkSurface {
  var s = wkdefaultSurface(N);
  let k = 1.0 / 1.9;
  // slow domain shift hides tiling
  let wv = textureSampleLevel(wTex, wSmp, v.uv * vec2f(0.031, 0.05), 12, 5.0).gb - 0.5;
  let uv = v.uv * k + wv * 0.25; let dx = g_dux * k; let dy = g_duy * k;
  let tb = wkuvm(); let tA = tb[0]; let tB = tb[1];
  var q = uv;
  let foot = max(length(g_dux), length(g_duy));
  let depth = 0.055;
  let par = 1.0 - wkssq(0.012, 0.03, g_foot * 1.0 + foot * 0.25);
  var shade = 1.0;
  if (par > 0.0 && frame.camPos.w < 1e8) {
    let V = normalize(frame.camPos.xyz - v.wpos); let vn = max(dot(V, N), 0.3);
    let lod = max(0.0, log2(g_foot * k * 1024.0 * 1.5));
    let D = depth * par * (1.0 - v.ext.w * 0.7);
    let span = -vec2f(dot(V, tA), dot(V, tB)) / vn * D * k;
    let steps = select(12, 28, WK_REF);
    let du = 1.0 / f32(steps);
    var t = 0.0; var prev = 0.0; var pd = 0.0; var dd = 0.0;
    for (var i = 0; i < 28; i++) {
      if (i >= steps) { break; }
      dd = t - (1.0 - wkH8(uv + span * t, lod));
      if (dd > 0.0) { break; }
      prev = t; pd = dd; t += du;
    }
    t = clamp(mix(prev, t, clamp(-pd / max(dd - pd, 1e-4), 0.0, 1.0)), 0.0, 1.0);
    q = uv + span * t;
    let Ld = frame.sunDir.xyz; let ln = max(dot(Ld, N), 0.25);
    let ls = vec2f(dot(Ld, tA), dot(Ld, tB)) / ln * D * k;
    var occ = 0.0;
    for (var i = 1; i < 6; i++) {
      let r = f32(i) / 6.0 * t; let h = t - r - (1.0 - wkH8(q + ls * r, lod + 1.0));
      occ = max(occ, h);
    }
    shade = 1.0 - 0.75 * wkssq(0.0, 0.25, occ) * par;
  }
  let a = wkT(8, q, dx, dy); let b = wkT(9, q, dx, dy);
  let m1 = wkT(12, v.uv * vec2f(0.09, 0.23), g_dux * vec2f(0.09, 0.23), g_duy * vec2f(0.09, 0.23));
  let m2 = wkT(12, v.uv * 0.6 + 0.3, g_dux * 0.6, g_duy * 0.6);
  let lat = abs(v.uv.y); let edge = v.ext.y; let foul = v.ext.z; let cess = v.ext.w;
  let fill = 1.0 - a.a;
  var c = wkBallastC(a.r, b.b, v.uv.y, m1.g, m2.b, foul, fill, edge) * (0.85 + 0.3 * b.g);
  // Once single stones fall under a pixel or two, filtering averages them flat. Hand their contrast to loose
  // clumps several pixels across, read through a widened footprint so the pattern stays steady in motion.
  let midr = select(wkssq(0.004, 0.02, g_foot), 0.0, frame.camPos.w > 1e8);
  var clump = 1.0;
  if (midr > 0.0) {
    // tighter along the track than across it, to offset the foreshortening of a low view down the line
    let k1 = vec2f(0.8, 0.55); let k2 = vec2f(0.5, 0.34);
    let c1 = wkT(8, q * k1 + 0.37, dx * k1 * 1.5, dy * k1 * 1.5);
    let c2 = wkT(8, q * k2 + 0.61, dx * k2 * 1.5, dy * k2 * 1.5);
    let t2 = wkssq(0.012, 0.045, g_foot);
    let d1 = (c1.a - 0.62) * 3.0 + (c1.r - 0.5) * 2.4; let d2 = (c2.a - 0.62) * 3.0 + (c2.r - 0.5) * 2.4;
    let dv = (d1 * (1.0 - t2) + d2 * t2) * inverseSqrt((1.0 - t2) * (1.0 - t2) + t2 * t2);
    clump = mix(1.0, clamp(1.22 + dv, 0.35, 2.1), midr);
  }
  let clean = wkssq(0.6, 1.6, lat + (m1.g - 0.5) * 0.5);
  clump = mix(1.0, clump, 0.75 + 0.25 * clean);
  c *= clump;
  // cinders and fines gather at the toe in uneven tongues
  let cind = wkssq(0.45, 0.8, cess * 0.9 + edge * 0.4 + (m2.g - 0.5) * 0.9 + (m1.b - 0.5) * 0.7 + fill * 0.25 - 0.1);
  let sm = wkT(8, q * 3.1, dx * 3.1, dy * 3.1);
  let grit = mix(vec3f(0.045, 0.042, 0.04), vec3f(0.11, 0.095, 0.08), wkssq(0.35, 0.65, m1.g)) * (0.7 + 0.6 * sm.r);
  c = mix(c, wkwetC(grit, clamp(v.ext2.z, 0.0, 1.0)), cind);
  var ao = mix(b.r * b.r * 0.4 + b.r * 0.6, 0.9, cind * 0.7) ;
  var sl = mix(wkslope(a), wkslope(sm) * 0.5, cind) * 1.1;
  // under real stones the bed reads as the dark fill between them
  let far = wkssq(0.01, 0.06, g_foot);
  let zone = (1.0 - wkssq(1.25, 1.35, lat)) * v.ext2.y;
  if (zone > 0.0) {
    let per = v.uv.x / 0.56; let fw = (abs(g_dux.x) + abs(g_duy.x)) / 0.56;
    let tie = mix(1.0 - wkssq(0.18, 0.24, abs(fract(per) - 0.5)), 0.41, wkssq(0.25, 0.8, fw));
    c = mix(c, vec3f(0.09, 0.08, 0.072), tie * zone); sl *= 1.0 - tie * zone;
  }
  if (cess > 0.02) {
    let m3 = wkT(12, v.uv * vec2f(0.3, 0.45) + 0.7, g_dux * 0.3, g_duy * 0.3);
    let grain = mix((a.a - 0.5) * 0.9 + (a.r - 0.5) * 0.5, 0.0, far);
    g_cut = clamp((1.0 - cess) * 1.6 - 0.6 + (m3.g - 0.5) * 2.2 + (m2.g - 0.5) * 1.3 + grain - wkssq(0.8, 1.0, cess) * 1.5, -1.0, 1.0);
    g_cut = mix(1.0, g_cut, wkssq(0.02, 0.25, cess));
    c = mix(c, vec3f(0.09, 0.078, 0.062) * (0.7 + 0.6 * sm.r), cess * 0.6);
  }
  if (v.ext2.z > 1.5) {
    // spoil: weathered fines and coarser rubble in dirty earth
    let k2 = 0.2; let a2 = wkT(8, q.yx * k2 + 0.4, dx.yx * k2, dy.yx * k2); let b2 = wkT(9, q.yx * k2 + 0.4, dx.yx * k2, dy.yx * k2);
    let coarse = wkssq(0.22, 0.38, m2.g + (m1.g - 0.5) + (a2.a - 0.5) * 0.3);
    let pick = mix(a, a2, coarse); let dirt = mix(vec3f(0.06, 0.052, 0.042), vec3f(0.1, 0.085, 0.065), m1.g);
    c = mix(dirt, wkgranite(pick.r) * vec3f(0.75, 0.73, 0.7) * (0.5 + 0.8 * pick.a) / WK_G3 * WK_G4, (0.55 + 0.45 * pick.a) * (1.0 - cess * 0.7));
    ao = mix(b.r, b2.r, coarse) * 0.85; sl = wkslope(pick) * 1.4; shade = mix(shade, 1.0, 0.6);
  }
  
  var rgh = 0.92;
  if (wkWay() && v.ext2.z < 1.5) {
    // crushed-stone dust settles in the hollows of the crib; drips of oil glaze a broken line down the middle
    let nearB = 1.0 - wkssq(0.01, 0.04, g_foot);
    let dust = wkssq(0.35, 0.7, fill + (m2.g - 0.5) * 0.5) * (1.0 - wkssq(1.2, 2.0, lat)) * (1.0 - cind);
    c = mix(c, vec3f(0.12, 0.112, 0.104), dust * 0.2 * nearB);
    // crisp near stone: sharper facets, wider spread from stone to stone, deeper gaps
    let crisp = (1.0 - wkssq(0.008, 0.03, g_foot)) * (1.0 - cind);
    if (crisp > 0.0) {
      let sh = wkT(8, q, dx * 0.6, dy * 0.6);
      sl = mix(sl, wkslope(sh) * 2.4, crisp);
      let top = wkssq(0.55, 0.85, sh.a);
      c *= mix(1.0, (0.6 + 1.0 * sh.r) * mix(0.5, 1.45, top) * (0.85 + 0.3 * b.g), crisp);
      ao = mix(ao, b.r * b.r, crisp * 0.7);
      shade = mix(shade, shade * mix(0.6, 1.0, top), crisp);
    }
    let drip = (1.0 - wkssq(0.1, 0.4, lat + (m1.g - 0.5) * 0.4 + (m2.b - 0.5) * 0.2)) * wkssq(0.4, 0.6, m2.g + (a.r - 0.5) * 0.4);
    c *= 1.0 - 0.3 * drip; rgh = mix(0.92, 0.55, drip * nearB);
  }
  s.normal = normalize(N + tA * sl.x + tB * sl.y);
  s.albedo = c; s.roughness = rgh; s.ao = ao; s.spec = 0.6; g_sh = shade * mix(0.55, 1.0, ao) * select(clamp(0.86 + (clump - 1.0) * 0.45, 0.45, 1.0) + 0.14 * (1.0 - midr * (1.0 - cind)), 1.0, v.ext2.z > 1.5);
  return s;
}
// one loose ballast stone; P.g = (ground y, lateral, foul, edge)
fn wkpebbleSurf(v: wkV2F, P: wkPart, N: vec3f) -> wkSurface {
  var s = wkdefaultSurface(N);
  let sd = f32(P.n.y >> 16u) / 65535.0;
  let fd = vec2f(max(g_foot, 0.004));
  let gq = v.col.xz * 0.7 + v.col.y;
  let m = wkT(12, gq, fd, fd.yx);
  let m1 = wkT(12, gq * 0.12, fd * 0.2, fd.yx * 0.2);
  let n = wkT(11, gq * 2.3, fd * 2.0, fd.yx * 2.0);
  s.albedo = wkBallastC(sd, fract(sd * 7.7), P.g.y, m1.g, m.b, P.g.z, 0.1, P.g.w) * (0.85 + 0.3 * n.r) * 1.05;
  let hag = clamp((v.col.y - P.g.x) / max(P.o.w * 0.6, 0.01), 0.0, 1.0);
  s.normal = normalize(N + vec3f(0.0, 0.35, 0.0)); s.ao = mix(0.45, 1.0, hag); g_sh = mix(0.65, 1.0, hag);
  s.roughness = 0.9; s.spec = 0.6;
  if (wkWay()) {
    // crushed faces keep their own planes; dust on the tops, oil near the centre line
    s.normal = normalize(N + vec3f(0.0, 0.08, 0.0));
    s.albedo *= 0.65 + 1.1 * fract(sd * 5.31);
    s.ao = mix(0.3, 1.0, hag); g_sh = mix(0.45, 1.0, hag);
    let ol = (1.0 - wkssq(0.1, 0.4, abs(P.g.y) + (m1.g - 0.5) * 0.4)) * step(0.4, fract(sd * 3.3));
    s.albedo = mix(s.albedo, vec3f(0.12, 0.112, 0.104), wkssq(0.5, 0.95, N.y) * 0.18 * (1.0 - ol)) * (1.0 - 0.3 * ol);
    s.roughness = mix(0.88, 0.5, ol);
  }
  return s;
}

// ------------------------------------------------------------------ stone
fn wkgranite(id: f32) -> vec3f {
  let v = fract(id * 7.13);
  var c = mix(vec3f(0.13, 0.129, 0.127), vec3f(0.265, 0.255, 0.24), v * (0.6 + 0.4 * v) + 0.1) * mix(vec3f(0.96, 1.0, 1.05), vec3f(1.08, 1.0, 0.9), fract(id * 3.71));
  return c;
}
// x: wet seepage and grime, y: rust, from sources placed in the structure
fn wkstain(p: vec3f, n1: f32, n2: f32) -> vec2f {
  var o = vec2f(0.0);
  for (var i = 0; i < WK_STAINS; i++) {
    let a = wU.stain[i * 2]; let b = wU.stain[i * 2 + 1];
    if (a.w <= 0.0) { break; }
    let d = p - a.xyz;
    if (d.y > 0.15 || d.y < -b.y || dot(d.xz, d.xz) > 9.0) { continue; }
    let fall = max(-d.y, 0.0) / b.y;
    let w = a.w * (0.6 + 1.1 * fall + 0.5 * n1);
    let r = length(d.xz) + (n2 - 0.5) * a.w * 1.4;
    let k = (1.0 - wkssq(w * 0.35, w, r)) * (1.0 - wkssq(0.2, 1.0, fall + (n2 - 0.5) * 0.5)) ;
    if (b.x > 0.5) { o.y = max(o.y, k * b.z); } else { o.x = max(o.x, k * b.z); }
  }
  return o;
}
// shared weathering for masonry and loose stone: rgb colour, a wetness
fn wkstoneWeather(c0: vec3f, f: wkPF, N: vec3f, hag: f32, hwat: f32, below: f32, cav: f32, aux: vec4f, p: vec3f, rk1: f32) -> vec4f {
  var c = c0;
  let m = wkTF(12, f, 0.16);
  let st = wkT(12, f.uv * vec2f(0.45, 0.07), f.dx * vec2f(0.45, 0.07), f.dy * vec2f(0.45, 0.07)).r;
  let vert = 1.0 - wkssq(0.5, 0.8, abs(N.y));
  // twenty years of soot, dust and algal film, uneven over the wall
  c *= mix(0.55, 0.95, wkssq(0.3, 0.7, m.g + (aux.g - 0.5) * 0.3));
  let reach = 3.0 + 8.0 * m.g;
  let run = vert * wkssq(0.38, 0.8, st + (m.g - 0.5) * 0.6) * exp(-max(below, 0.0) / reach);
  c = mix(c, c * vec3f(0.4, 0.39, 0.37), run * 0.85 * (1.0 - 0.6 * rk1));
  if (rk1 > 0.0) {
    // Soot and grit wash off the deck and the bridge seat. Near the head the tracks merge into one dark band;
    // lower down only the strongest run on, each to its own depth, into cleaner stone.
    let wk1 = vec2f(0.22, 0.1); let lo = wkT(12, f.uv * wk1 + vec2f((m.b - 0.5) * 0.12, 0.37), f.dx * wk1, f.dy * wk1);
    let track = lo.r * 0.55 + lo.g * 0.3 + st * 0.15 + (m.g - 0.5) * 0.7 + (aux.g - 0.5) * 0.12;
    let fall = below / 8.0;
    let wash = vert * wkssq(0.38 + fall * 0.4, 0.56 + fall * 0.4, track);
    c = mix(c * (1.0 + 0.25 * vert * wkssq(0.2, 0.9, fall)), c * vec3f(0.32, 0.31, 0.29), wash * 0.92);
  }
  c = mix(c, vec3f(0.34, 0.335, 0.32), vert * wkssq(0.75, 0.92, 1.0 - st + (m.g - 0.5)) * exp(-max(below, 0.0) / 2.5) * 0.35);
  let sn = wkstain(p, m.g, st);
  g_stn = mix(mix(vec3f(1.0), vec3f(0.4, 0.4, 0.34), sn.x * 0.9), vec3f(0.8, 0.5, 0.32), sn.y * 0.7);
  c = mix(c, c * vec3f(0.36, 0.37, 0.31), sn.x * 0.9);
  c = mix(c, c * vec3f(0.45, 0.43, 0.4), sn.y * 0.6);
  c = mix(c, vec3f(0.11, 0.07, 0.048) * (0.6 + 0.8 * aux.a), sn.y * 0.5 * wkssq(0.3, 0.7, st));
  c = mix(c, mix(vec3f(0.26, 0.26, 0.22), vec3f(0.3, 0.2, 0.1), step(0.62, m.g)), wkssq(0.8, 0.9, aux.g + (m.g - 0.5) * 0.3) * 0.4 * (1.0 - run));
  let low = 1.0 - wkssq(0.0, 1.2 + 1.8 * m.g, hag);
  let spray = 1.0 - wkssq(0.8, 3.5 + 2.0 * m.g, hwat);
  let shade = 1.0 - 0.5 * wkssq(0.0, 0.6, dot(N, normalize(vec3f(frame.sunDir.x, 0.3, frame.sunDir.z))));
  c = mix(c, vec3f(0.085, 0.075, 0.064), low * 0.55);
  let moss = wkssq(0.58, 0.85, max(max(max(low * 0.6, spray * 0.8), sn.x * 0.75), run * 0.45) * (0.5 + 0.7 * shade) + cav * 0.3 + (m.b - 0.5) * 0.7 + wkssq(0.5, 1.0, N.y) * 0.1);
  c = mix(c, mix(vec3f(0.055, 0.062, 0.035), vec3f(0.1, 0.1, 0.055), aux.a), moss * 0.7);
  let wet = max(1.0 - wkssq(0.2, 1.1 + (m.b - 0.5), hwat), sn.x * 0.5);
  return vec4f(wkwetC(c, max(wet * 0.7, spray * 0.3)), wet);
}
fn wkstoneSurf(v: wkV2F, P: wkPart, N: vec3f) -> wkSurface {
  var s = wkdefaultSurface(N);
  let B = unpack4x8unorm(P.m.z);
  let sd = f32(P.n.y >> 16u) / 65535.0; let shape = v.mat.w & 15u;
  let f = wkpframe(v.col.xyz, N, 0.45);
  var g = f; g.uv += vec2f(sd * 5.0, sd * 3.0);
  let a = wkTF(10, g, 1.6); let b = wkTF(11, g, 1.6); let a2 = wkTF(14, g, 1.3);
  var c = wkgranite(sd) * (0.6 + 0.8 * a.r) * (0.85 + 0.3 * b.r) * (1.0 - 0.35 * b.b) * select(mix(0.72, 1.15, a2.a), mix(0.85, 1.1, a2.a), shape == 14u);
  if (v.mat.y == 8u) { c *= 1.45; }
  var bump = mix(0.35, 1.3, B.x);
  var ao = (1.0 - 0.3 * b.b) * mix(0.7, 1.0, a2.a);
  var tilt = vec3f(0.0); var self_ = 1.0;
  let rk1 = select(0.0, 1.0, (P.m.x & 524288u) != 0u);
  if (shape == 7u) {
    let face = v.mat.z; let lp = v.ext.xyz;
    let e2 = select(select(vec2f(P.x.w - abs(lp.y), min(lp.x, P.o.w - lp.x)), vec2f(P.y.w - abs(lp.z), min(lp.x, P.o.w - lp.x)), (face & 1u) == 0u), vec2f(P.x.w - abs(lp.y), P.y.w - abs(lp.z)), face >= 4u);
    let e = min(e2.x, e2.y) + (b.a - 0.5) * 0.05;
    let margin = (1.0 - wkssq(0.02, 0.07, e)) * step(0.5, fract(sd * 9.1));
    bump *= 1.0 - 0.6 * margin;
    // on the abutment the joints keep their weight out to where a pixel is wider than the gap
    let jw = mix(0.065, max(0.07, g_foot * 1.5), rk1);
    ao *= mix(0.45 - 0.15 * rk1, 1.0, wkssq(-0.01, jw, e));
    c *= mix(0.7 - 0.25 * rk1, 1.0, wkssq(-0.01, jw, e));
    if ((face & 1u) == 1u && face < 4u) { // grime lodged under the bed joint and washed part way down the block
      let down = P.x.w - lp.y * sign(P.y.y); let seep = fract(sd * 5.3);
      c *= 1.0 - 0.28 * seep * (1.0 - wkssq(0.0, 0.1 + 0.3 * a.r * seep, down));
    }
    // pillowed face
    let cc = vec3f(lp.x / P.o.w * 2.0 - 1.0, lp.y / P.x.w, 0.0);
    if ((face & 1u) == 1u && face < 4u) { tilt = (P.x.xyz * cc.x * cc.x * sign(cc.x) + P.y.xyz * cc.y * cc.y * sign(cc.y)) * 0.4 * B.x; }
    if (rk1 > 0.0 && (face >= 4u || (face & 1u) == 1u)) {
      // rock face: each block leans its own way, and the course above shades its head
      let side = face < 4u; let ca = select(lp.z / P.y.w, cc.x, side); let ta = select(cross(P.x.xyz, P.y.xyz), P.x.xyz, side);
      let lean = vec2f(fract(sd * 17.1), fract(sd * 31.7)) - 0.5;
      tilt = ta * (ca * abs(ca) * 0.35 + lean.x * 0.6) + P.y.xyz * (cc.y * abs(cc.y) * 0.45 + lean.y * 0.5);
      let cast_ = wkssq(0.0, 0.05 + 0.16 * a.r * (0.5 + fract(sd * 5.9)) + g_foot, P.x.w - lp.y * sign(P.y.y) + (b.a - 0.5) * 0.04);
      c *= mix(0.75, 1.5, wkssq(0.2, 0.8, a2.a));
      self_ = mix(0.35, 1.0, cast_) * mix(0.6, 1.0, wkssq(0.1, 0.6, a2.a)) * mix(0.55, 1.0, wkssq(0.0, jw + 0.03, e2.y));
      c *= mix(0.7, 1.0, cast_);
    }
  } else { bump = 1.0; }
  c *= P.g.z;
  let below = select(P.g.w - v.col.y, 30.0, P.g.w < -900.0);
  let hw = v.col.y - P.g.y;
  let w = wkstoneWeather(c, f, N, v.col.y - P.g.x, hw, below, 1.0 - a.a - 0.1 + select(0.0, v.col.w * 0.3, shape == 4u), b, v.col.xyz, rk1);
  s.albedo = w.rgb; s.roughness = mix(0.88, 0.5, w.a); s.ao = ao; s.spec = 0.7;
  let sl = (wkslope(a) * 0.6 + wkslope(a2)) * bump;
  s.normal = normalize(N + tilt + f.t * sl.x + f.b * sl.y);
  g_sh = mix(1.0, clamp(0.7 + a2.a * 0.5, 0.7, 1.0), min(bump, 1.0)) * self_;
  if (shape == 7u) { let foot_ = wkssq(-0.1, 0.9, v.col.y - P.g.x + (a.r - 0.5) * 0.8); s.ao *= mix(0.5, 1.0, foot_); g_sh *= mix(0.75, 1.0, foot_); }
  if (v.mat.y == 8u && (v.mat.w & 1024u) != 0u) {
    // broken rock lying in a heap: dusty tops, dark undersides
    let up = clamp((v.col.y - P.g.x - 0.5) / (P.x.w + P.y.w), 0.0, 1.0);
    s.albedo = mix(s.albedo * vec3f(1.0, 0.97, 0.93), vec3f(0.1, 0.085, 0.065), 0.25 * wkssq(0.3, 1.0, N.y) * a.r + 0.25 * (1.0 - up));
    s.ao *= mix(0.4, 1.0, up); g_sh *= mix(0.7, 1.0, up); s.spec = 0.5;
  }
  return s;
}
${ASHLAR_FRAG}
fn wkmasonrySurf(v0: wkV2F, N: vec3f) -> wkSurface {
  var v = v0; var gStone = 0.0; if (v.ext2.z > 9.0) { let gq = floor((v.ext2.z - 9.5) / 4.0); gStone = gq / 20.0; v.ext2.z -= 10.0 + 4.0 * gq; if (wU.cage[3].z > 0.0) { return gsMasonry(v, N, gStone); } } // great.js
  var s = wkdefaultSurface(N);
  let tb = wkuvm();
  let hag = v.ext.y; let hwat = v.ext.z; let course = abs(v.ext.w); let dressed = v.ext.w < 0.0;
  let seed = v.ext2.x;
  let k = (6.4 / 14.0) / max(course, 0.2) / 6.4;
  let uv = v.uv * k + seed * 7.0; let dx = g_dux * k; let dy = g_duy * k;
  let a = wkT(6, uv, dx, dy); let b = wkT(7, uv, dx, dy);
  let rk = wkT(11, v.uv * 0.4 + seed, g_dux * 0.4, g_duy * 0.4);
  var c: vec3f; var sl: vec2f; var ao = 1.0; var cav = 0.0;
  let r2 = wkT(14, v.uv * 0.6 + seed, g_dux * 0.6, g_duy * 0.6);
  if (dressed) {
    let r = wkT(10, v.uv * 0.35 + seed, g_dux * 0.35, g_duy * 0.35);
    if (abs(N.y) > 0.7) {
      // paving of uneven slabs; cinder and grit gather in the joints and in hollows
      let row = floor(v.uv.y / 0.62 + seed * 10.0); let rh = wkhs(row * 1.37 + seed * 50.0);
      let ln = 0.8 + 0.9 * rh; let x = v.uv.x / ln + rh * 9.0; let id = wkhs(floor(x) * 3.1 + row * 7.7);
      let e = min((0.5 - abs(fract(x) - 0.5)) * ln, (0.5 - abs(fract(v.uv.y / 0.62 + seed * 10.0) - 0.5)) * 0.62) + (r.r - 0.5) * 0.03;
      let wj = max(0.014, g_foot * 0.6); let jn = (1.0 - wkssq(wj * 0.5, wj * 1.5, e)) * clamp(0.03 / wj, 0.3, 1.0);
      let r3 = wkT(10, v.uv * 0.5 + id * 7.0, g_dux * 0.5, g_duy * 0.5);
      let n = wkT(12, v.uv * 0.22 + seed, g_dux * 0.22, g_duy * 0.22);
      c = wkgranite(id) * (0.5 + 0.5 * r3.r) * (0.6 + 0.6 * n.g);
      let grit = clamp(wkssq(0.5, 0.75, n.b + (r3.r - 0.5) * 0.6) * 0.7 + (1.0 - wkssq(0.0, 0.08, e)) * 0.5, 0.0, 1.0);
      c = mix(c, vec3f(0.05, 0.045, 0.04) * (0.6 + 0.8 * rk.r), grit * 0.8) * (1.0 - 0.65 * jn);
      ao = (1.0 - 0.4 * jn) * 0.9; cav = grit * 0.5; sl = wkslope(r3) * 0.7;
    } else {
      let j = abs(fract(v.uv.x / 1.1) - 0.5); let jn = wkssq(0.48, 0.495, j) * (1.0 - wkssq(0.02, 0.1, g_foot));
      c = wkgranite(0.37) * (0.7 + 0.55 * r.r) * (1.0 - 0.6 * jn); sl = wkslope(r) * 0.5;
    }
  } else {
    c = wkgranite(a.r) * (0.65 + 0.7 * b.g) * (0.9 + 0.2 * rk.r);
    c = mix(c, vec3f(0.11, 0.105, 0.097), b.r);
    ao = mix(0.5, 1.0, wkssq(0.1, 0.6, a.a));
    sl = wkslope(a) * 1.3 + wkslope(r2) * 0.8; cav = b.r * 0.8;
    let bk = min(v.ext2.z, 1.0) * 0.85 * (1.0 - wkssq(wU.wake2.w * 0.45, wU.wake2.w * 0.8 + 1.0, distance(v.wpos, frame.camPos.xyz)));
    c = mix(c, vec3f(0.075, 0.071, 0.066) * (0.7 + 0.6 * rk.a) * (1.0 - 0.5 * step(1.5, v.ext2.z)), bk); ao *= 1.0 - 0.6 * bk; sl *= 1.0 - bk;
  }
  let f = wkpframe(v.col.xyz, N, 0.45);
  let w = wkstoneWeather(c, f, N, hag, hwat, select(v.uv.y, 30.0, abs(N.y) > 0.7), cav, rk, v.col.xyz, step(1.5, v.ext2.z));
  s.albedo = w.rgb; s.roughness = mix(0.9, 0.5, w.a); s.ao = ao * v.ext2.y; s.spec = 0.7;
  if (gStone > 0.0) { s.albedo *= gStone * vec3f(1.0, 0.97, 0.92); } // great.js
  s.normal = normalize(N + tb[0] * sl.x + tb[1] * sl.y);
  return s;
}

// ------------------------------------------------------------------ ground laid by the works
// ext: kind (0 trodden earth, 1 cinders, 2 spoil fines, 3 ditch silt), cover 0..1, wet. ext2: tone
fn wksoilSurf(v: wkV2F, N: vec3f) -> wkSurface {
  var s = wkdefaultSurface(N);
  let f = wkpframe(v.col.xyz, N, 1.0);
  let m = wkTF(12, f, 0.35); let m2 = wkTF(12, f, 1.7); let st = wkTF(8, f, 1.3); let sa = wkTF(9, f, 1.3); let r = wkTF(10, f, 0.4);
  let kind = i32(v.ext.y + 0.5); let cover = v.ext.z;
  // ragged margin: towards the rim the cover takes the colour of the ground it lies on
  let cov = wkssq(0.25, 0.6, cover + (m.g - 0.5) * 0.9 + (m2.b - 0.5) * 0.6);
  let earth = mix(vec3f(0.085, 0.068, 0.05), vec3f(0.15, 0.125, 0.095), r.r) * (0.8 + 0.4 * m.g);
  var c = earth; var stones = 0.25;
  switch kind {
    case 1: { c = mix(vec3f(0.035, 0.033, 0.032), vec3f(0.08, 0.065, 0.058), st.r * m.g * 1.6); stones = 0.5; }
    case 2: { c = mix(vec3f(0.13, 0.115, 0.10), vec3f(0.22, 0.205, 0.19), r.r) * (0.75 + 0.5 * st.r); stones = 0.8; }
    case 3: { c = mix(vec3f(0.06, 0.05, 0.04), vec3f(0.11, 0.095, 0.075), m.g); stones = 0.45; }
    default: {}
  }
  let sv = wkssq(1.0 - stones - 0.1, 1.0 - stones + 0.1, m2.g * 0.6 + st.a * 0.5) ;
  c = mix(c, mix(c, wkgranite(st.r) * 0.8, select(0.6, 0.1, kind == 1)), sv * 0.7);
  let verge = mix(vec3f(0.10, 0.09, 0.055), vec3f(0.075, 0.075, 0.04), m.g) * v.ext2.x;
  c = mix(verge, c, cov);
  let sl = mix(wkslope(r), wkslope(st), sv) * 0.7;
  s.normal = normalize(N + f.t * sl.x + f.b * sl.y);
  s.albedo = wkwetC(c, v.ext.w * cov); s.roughness = mix(0.92, 0.4, v.ext.w * cov); s.ao = mix(0.95, sa.r, sv * cov); s.spec = 0.7;
  return s;
}
fn wkwaterSurf(dark: f32) -> wkSurface {
  var s = wkdefaultSurface(vec3f(0.0, 1.0, 0.0));
  s.albedo = vec3f(0.02, 0.022, 0.018) * (1.0 + dark); s.roughness = 0.08;
  return s;
}
fn wkbarrelSurf(v: wkV2F, P: wkPart, N: vec3f) -> wkSurface {
  let sub_ = v.mat.z;
  if (sub_ == 2u) { var w = wkwaterSurf(0.0); w.ao = 0.6; return w; }
  if (sub_ == 1u) { return wkironSurf(v, P, N); }
  var s = wkdefaultSurface(N);
  let stv = v.ext.w * 22.0; let id = wkhs(floor(stv) + 3.0);
  let uv = vec2f(v.ext.x * 0.25 + id, stv * 0.085); let fd = vec2f(g_foot * 0.5);
  let a = wkT(0, uv, fd, fd.yx);
  var c = mix(vec3f(0.10, 0.07, 0.05), vec3f(0.19, 0.175, 0.155), wkssq(0.3, 0.7, a.g + (v.ext.x - 0.4) * 0.5)) * (0.8 + 0.4 * id) * (1.0 - 0.25 * a.r);
  let seam = 1.0 - wkssq(0.0, 0.1, 0.5 - abs(fract(stv) - 0.5));
  c *= 1.0 - 0.6 * seam;
  s.albedo = wkwetC(c, 0.6 * (1.0 - wkssq(0.0, 0.4, v.ext.x)) + 0.3 * wkssq(0.6, 0.8, a.g)); s.roughness = 0.8; s.spec = 0.7;
  return s;
}

// bore beyond the closed rock face
// Traces the view ray on through a straight vaulted tube. Light left is the sky seen through the mouth,
// which falls roughly with the inverse square of the distance in.
fn wkboreLight(z: f32, hw: f32) -> f32 { let q = max(z, 0.0) / (hw * 1.3); return 1.0 / (1.0 + q * q); }
fn wkGloomFloor(z: f32, hw: f32) -> f32 { return 0.45 * wkboreLight(z, hw); }
fn wkboreSurf(v: wkV2F) -> wkSurface {
  let din = vec3f(v.ext.y, 0.0, v.ext.z); let z0 = v.ext.w;
  let hw = v.ext2.x; let sp = v.ext2.y; let rt = vec3f(-din.z, 0.0, din.x) * -v.ext2.z;
  let rd = normalize(v.wpos - frame.camPos.xyz);
  let d = vec3f(dot(rd, rt), rd.y, max(dot(rd, din), 0.02));
  let o = v.uv;
  let fl = -0.17;
  var t = ${APPARENT.toFixed(1)} * 2.0;
  var kind = 0;
  if (d.y < -1e-4) { let tf = max(fl - o.y, 0.0) / -d.y; if (tf < t) { t = tf; kind = 1; } }
  if (abs(d.x) > 1e-4) {
    let tw = max(select(-hw - o.x, hw - o.x, d.x > 0.0) / d.x, 0.0);
    if (tw < t && o.y + d.y * tw < sp) { t = tw; kind = 2; }
  }
  let q = o - vec2f(0.0, sp); let a = dot(d.xy, d.xy); let b = dot(q, d.xy); let c = dot(q, q) - hw * hw;
  let disc = b * b - a * (c);
  if (a > 1e-6 && disc > 0.0) { let tc = max((-b + sqrt(disc)) / a, 0.0); if (tc < t && o.y + d.y * tc > sp - 0.01) { t = tc; kind = 3; } }
  let h = vec3f(o + d.xy * t, z0 + d.z * t);
  let around = select(select(h.y, h.x, kind == 1), atan2(h.x, h.y - sp) * hw, kind == 3);
  let fp = g_foot * (1.0 + t * 0.25) * vec2f(0.12);
  let n = wkT(12, vec2f(h.z, around) * 0.12, fp, fp.yx);
  var alb = vec3f(0.07, 0.066, 0.062) * (0.6 + 0.8 * n.g);
  // timber sets every 1.5 m
  let rib = abs(fract(h.z / 1.5) - 0.5);
  let soft = clamp(fp.x * 8.0, 0.03, 0.4);
  alb *= mix(1.0, 1.0 - 0.6 * (1.0 - wkssq(0.08, 0.08 + soft, rib)), select(1.0, 0.0, kind == 1)) ;
  var nl = vec3f(-h.x / hw, select(0.0, -(h.y - sp) / hw, kind == 3), 0.0);
  if (kind == 1) {
    nl = vec3f(0.0, 1.0, 0.0); alb = vec3f(0.06, 0.057, 0.054) * (0.7 + 0.6 * n.b);
    let rail = 1.0 - wkssq(0.02, 0.05 + fp.x * 6.0, abs(abs(h.x) - ${RAIL_C.toFixed(3)}));
    alb += vec3f(0.05, 0.047, 0.044) * rail;
  }
  let L = wkboreLight(h.z, hw) * (1.0 - wkssq(${(APPARENT * 0.6).toFixed(1)}, ${APPARENT.toFixed(1)}, h.z)) * select(1.0, 0.0, kind == 0);
  var s = wkdefaultSurface(normalize(rt * nl.x + vec3f(0.0, nl.y, 0.0) - din * 0.3));
  s.albedo = vec3f(0.0); s.spec = 0.0; s.roughness = 1.0; s.ao = 0.0;
  s.emissive = alb * wkskyAmbient(vec3f(0.0, 1.0, 0.0)) * L * 0.6 + vec3f(0.0002);
  return s;
}

// board-and-batten walls, shingle roofs, painted trim and glazing on the hut and lineside signs
fn wkPaintC(k: f32) -> vec3f { switch i32(k + 0.5) { case 0: { return vec3f(0.30, 0.05, 0.035); } case 1: { return vec3f(0.045, 0.07, 0.05); } case 3: { return vec3f(0.03); } default: { return vec3f(0.42, 0.37, 0.28); } } }
fn wkCladSurf(v: wkV2F, P: wkPart, N: vec3f, mat: u32) -> wkSurface {
  var s = wkdefaultSurface(N);
  let sd = f32(P.n.y >> 16u) / 65535.0; s.roughness = 0.8; s.spec = 0.6;
  if (mat == 14u) {
    let f = wkpframe(v.wpos, N, 1.0); let d = wkTF(12, f, 2.0).g;
    s.albedo = vec3f(0.012, 0.012, 0.011) + 0.02 * d; s.roughness = 0.12 + 0.2 * d; s.spec = 1.0; s.ao = 0.6; return s;
  }
  let f = wkpframe(v.wpos, N, 0.6);
  if (mat == 12u) {
    let n = wkTF(12, f, 3.0);
    s.albedo = mix(vec3f(0.12, 0.105, 0.09), wkPaintC(P.g.y), 0.45 + 0.55 * wkssq(0.3, 0.45, n.g + 0.1)); return s;
  }
  if (P.g.z > 0.5) {
    let ax = P.x.xyz; let ac = normalize(cross(ax, N));
    let q = vec2f(dot(v.wpos, ax), dot(v.wpos, ac));
    let row = floor(q.y / 0.16); let x = q.x / 0.2 + wkhs(row) * 5.0; let id = wkhs(row * 7.1 + floor(x));
    let n = wkTF(12, wkpframe(v.wpos, N, 0.4), 1.0);
    let near = 1.0 - wkssq(0.02, 0.1, g_foot);
    let edge = (1.0 - wkssq(0.0, 0.25, fract(q.y / 0.16)));
    var c = vec3f(0.075, 0.068, 0.062) * (0.7 + 0.6 * n.g) * mix(1.0, 0.75 + 0.5 * id, near) * (1.0 - 0.4 * edge * near);
    c = mix(c, vec3f(0.07, 0.08, 0.04), wkssq(0.6, 0.8, n.b + n.g * 0.3) * 0.5);
    s.albedo = c; s.roughness = 0.92; return s;
  }
  return wkBoards(f, N, sd, v.wpos.y - P.g.x);
}
fn wkBoards(f: wkPF, N: vec3f, sd: f32, hag: f32) -> wkSurface {
  var s = wkdefaultSurface(N); s.spec = 0.6; s.roughness = 0.85;
  if (abs(N.y) > 0.7) { s.albedo = vec3f(0.08); return s; }
  let x = f.uv.x / 0.6 / 0.28; let id = wkhs(floor(x) + sd * 10.0); let e = 0.5 - abs(fract(x) - 0.5);
  let near = 1.0 - wkssq(0.015, 0.08, g_foot);
  let w = wkT(0, vec2f(f.uv.y * 0.5 + id, x * 0.28), vec2f(g_foot), vec2f(g_foot));
  let n = wkTF(12, f, 0.8);
  let peel = wkssq(0.5, 0.7, n.g * 0.7 + n.r * 0.5 + (id - 0.5) * 0.25 + (1.0 - wkssq(0.3, 1.0, hag)) * 0.3);
  var c = mix(vec3f(0.19, 0.055, 0.038) * (0.75 + 0.5 * id), vec3f(0.13, 0.115, 0.1), peel * 0.85) * (0.8 + 0.4 * w.g);
  let bat = 1.0 - wkssq(0.08, 0.12 + g_foot * 3.0, e);
  s.albedo = c * (1.0 - 0.3 * bat * near) * mix(0.7, 1.0, wkssq(0.3, 1.2, hag));
  return s;
}
fn wkmoduleSurface(v: wkV2F, front: bool) -> wkSurface {
  g_dlx = dpdx(v.ext.xyz); g_dly = dpdy(v.ext.xyz);
  g_dwx = dpdx(v.wpos); g_dwy = dpdy(v.wpos);
  g_dux = dpdx(v.uv); g_duy = dpdy(v.uv);
  let la = length(g_dwx); let lb = length(g_dwy);
  g_foot = max(sqrt(la * lb), 1e-5); g_sh = 1.0; g_cut = 1.0; g_stn = vec3f(1.0); g_w4 = vec4f(0.5, 0.0, 0.0, 1.0);
  var N = normalize(v.nrm);
  if (!front) { N = -N; }
  let mat = v.mat.y;
  if (v.mat.x == 0u) {
    switch mat {
      case 2u: { if (WK_SKIPRAIL) { return wkdefaultSurface(N); } return wkrailSurf(v, N); }
      case 3u: { return wkballastSurf(v, N); }
      case 5u: { return wkmasonrySurf(v, N); }
      case 6u: { return wksoilSurf(v, N); }
      case 7u: { return wkwaterSurf(v.ext.y); }
      case 11u: { return wkboreSurf(v); }
      case 13u: { return wkBoards(wkpframe(v.wpos, N, 0.6), N, v.ext2.y, 5.0); }
      default: { var s = wkdefaultSurface(N); s.albedo = vec3f(0.012, 0.011, 0.01) * (1.0 + v.ext.y); s.roughness = 1.0; s.ao = 0.3 + v.ext.z; s.spec = 0.2; return s; }
    }
  }
  let P = wParts[v.mat.x];
  let shape = v.mat.w & 15u;
  switch mat {
    case 0u: { if (shape == 5u) { return wkbarrelSurf(v, P, N); } if (P.g.y > 1.5) { return gsWood(v, P, N); } return wkwoodSurf(v, P, N); }
    case 1u: { if ((P.m.x & 134217728u) != 0u) { return gsIron(v, P, N); } if (WK_SKIPIRON && shape != 6u) { var o = wkdefaultSurface(N); o.spec = 0.8; return o; } return wkironSurf(v, P, N); }
    case 12u, 13u, 14u: { return wkCladSurf(v, P, N, v.mat.y); }
    case 3u: { return wkpebbleSurf(v, P, N); }
    case 15u: { var s = wkdefaultSurface(N); s.albedo = vec3f(0.01); s.roughness = 1.0; s.ao = 0.1; s.spec = 0.0; g_sh = 0.0; return s; }
    case 9u: { var s = wkdefaultSurface(N); if (v.mat.z == 1u) { return wkironSurf(v, P, N); } s.albedo = vec3f(0.10, 0.22, 0.17); s.roughness = 0.12; s.transmit = vec3f(0.1, 0.2, 0.15); return s; }
    default: { if ((P.m.x & 134217728u) != 0u) { return gsLaid(v, P, N); } if ((P.m.x & 4194304u) != 0u) { return waSurf(v, P, N); } return wkstoneSurf(v, P, N); }
  }
}
`;

const GAIN = /* wgsl */ `
fn wkGain(m: u32, id: u32) -> vec3f {
  switch m { case 0u: { return WK_G0; } case 1u: { return WK_G1; } case 3u: { return WK_G3; } case 4u, 5u: { return WK_G4; } case 8u: { return WK_G8; } case 6u: { return WK_G6; } default: { return vec3f(1.0); } }
}`;
const MOUTHW = /* wgsl */ `
// Sunk channel of a culvert mouth. The embankment under it is solid, so the view ray goes on through the lid
// and meets the floor, a splayed wing, the headwall or the inside of the barrel.
// Local frame: x across, y up from the invert, z outward from the headwall.
var<private> g_mw: vec3f; var<private> g_mg: vec3f; var<private> g_mon: f32;
fn wkInS(o: vec3f, r: vec3f, x0: f32, sp: f32, sg: f32) -> f32 {
  let den = sg * r.x - sp * r.z;
  if (den <= 1e-4) { return 1e4; }
  return max((x0 - (sg * o.x - sp * o.z)) / den, 0.0);
}
fn wkMouth(v: wkV2F) -> wkSurface {
  let id = i32(v.ext.y + 0.5) * 3;
  let c0 = wU.mouth[id]; let c1 = wU.mouth[id + 1]; let c2 = wU.mouth[id + 2];
  let hw = c0.w; let H = c1.z; let WL = c1.w; let sp = c2.w; let x0 = hw + ${MOUTH.jamb.toFixed(2)};
  let O = vec3f(c1.x, 0.0, c1.y); let A = vec3f(-c1.y, 0.0, c1.x); let U = vec3f(0.0, 1.0, 0.0);
  let rel = v.wpos - c0.xyz; let rd = normalize(v.wpos - frame.camPos.xyz);
  let o = vec3f(dot(rel, A), rel.y, dot(rel, O)); let r = vec3f(dot(rd, A), rd.y, dot(rd, O));
  var t = 12.0; var kind = 0; var sg = 1.0;
  if (r.y < -1e-4) { t = max(-o.y / r.y, 0.0); }
  let tp = wkInS(o, r, x0, sp, 1.0); let tm = wkInS(o, r, x0, sp, -1.0);
  let tw = min(tp, tm);
  if (tw < t && o.z + r.z * tw < WL + 0.05) { t = tw; kind = 1; sg = select(-1.0, 1.0, tp < tm); }
  if (r.z < -1e-4 && -o.z / r.z < t) { t = max(-o.z / r.z, 0.0); kind = 2; }
  var h = o + r * t;
  let foot = max(g_foot * 1.3, 0.002);
  let fd = vec2f(foot, 0.0); let fe = vec2f(0.0, foot);
  if (kind == 2 && abs(h.x) < hw && h.y < H) {
    // inside the barrel
    var tb = 30.0; var kb = 0;
    if (r.y < -1e-4 && -h.y / r.y < tb) { tb = -h.y / r.y; kb = 1; }
    if (r.y > 1e-4 && (H - h.y) / r.y < tb) { tb = (H - h.y) / r.y; kb = 2; }
    if (abs(r.x) > 1e-4) { let q = (sign(r.x) * hw - h.x) / r.x; if (q < tb) { tb = q; kb = 3; } }
    let b = h + r * max(tb, 0.0); let z = -b.z;
    let q = vec2f(z, select(b.y, b.x, kb != 3));
    let m = wkT(6, q / 5.6, fd / 5.6, fe / 5.6); let n = wkT(12, q * 0.5, fd, fe);
    var alb = wkgranite(m.r) * (0.35 + 0.65 * m.a);
    if (kb == 1) { alb = vec3f(0.07, 0.06, 0.05) * (0.6 + 0.8 * n.g); }
    let Ld = wkboreLight(z + 0.15, hw) * (1.0 - wkssq(4.0, 9.0, z)) * select(1.0, 0.0, kb == 0) * select(1.0, 0.6, kb == 2);
    var s = wkdefaultSurface(O); s.albedo = vec3f(0.0); s.ao = 0.0; s.spec = 0.0;
    s.emissive = alb * WK_G4 * ambient(v.wpos + U * 0.3, O) * Ld * 1.1 + vec3f(0.0002);
    return s;
  }
  h.y = max(h.y, 0.0);
  let topAt = mix(c2.x, c2.y, clamp(h.z / WL, 0.0, 1.0));
  let xh = x0 + sp * max(h.z, 0.0);
  let wp = c0.xyz + A * h.x + U * h.y + O * h.z;
  var nl = vec3f(0.0, 1.0, 0.0); var tl = vec3f(1.0, 0.0, 0.0); var uv = h.xz; var bl = vec3f(0.0, 0.0, 1.0);
  if (kind == 1) { nl = normalize(vec3f(-sg, 0.0, sp)); tl = normalize(vec3f(sg * sp, 0.0, 1.0)); bl = vec3f(0.0, -1.0, 0.0); uv = vec2f(h.z * sqrt(1.0 + sp * sp) + sg * 3.0, topAt - h.y); }
  if (kind == 2) { nl = vec3f(0.0, 0.0, 1.0); bl = vec3f(0.0, -1.0, 0.0); uv = vec2f(h.x, c2.z - 0.24 - h.y); }
  let N = A * nl.x + U * nl.y + O * nl.z; let T = A * tl.x + U * tl.y + O * tl.z; let Bt = A * bl.x + U * bl.y + O * bl.z;
  var s = wkdefaultSurface(N);
  // distance to the nearest corner in the channel
  let corner = select(select(h.y, min(h.y, h.z), kind == 1), min(min(xh - abs(h.x), select(h.z, 2.0, abs(h.x) < hw)), 9.0), kind == 0);
  let occ = mix(0.45, 1.0, wkssq(0.0, 0.7, corner)) * mix(1.0, 0.8, clamp((topAt - h.y) / 1.3, 0.0, 1.0));
  if (kind == 0) {
    let n = wkT(12, uv * 0.35 + f32(id), fd * 0.35, fe * 0.35);
    let k = 0.42; let a = wkT(8, uv * k, fd * k, fe * k); let b = wkT(9, uv * k, fd * k, fe * k);
    let wet = 1.0 - wkssq(0.2, 0.9, abs(h.x) / hw + (n.g - 0.5) * 0.8);
    var c = wkgranite(a.r) * vec3f(0.5, 0.47, 0.43) * (0.6 + 0.7 * n.g) * mix(0.6, 1.0, a.a);
    c = mix(c, vec3f(0.08, 0.066, 0.048) * (0.7 + 0.6 * a.r), wkssq(0.35, 0.65, n.b + wet * 0.35 - (a.a - 0.5) * 0.4) * 0.85);
    // the bed gives way to the gully floor along a ragged line
    let e = (o.z / WL - 0.6) / 0.4;
    g_cut = 1.0 - e * 1.2 + (n.g - 0.5) * 2.2 + (a.a - 0.5) * 0.7 - wkssq(0.93, 1.0, o.z / WL) * 2.0 + (1.0 - wkssq(0.0, 0.35, xh - abs(o.x))) * 1.0;
    if (o.z > WL - 0.02) { g_cut = -1.0; }
    s.albedo = wkwetC(c, wet * 0.8) * WK_G4; s.roughness = mix(0.92, 0.7, wet); s.ao = b.r * occ; s.spec = 0.6;
    let sl = wkslope(a); s.normal = normalize(N + (T * sl.x + Bt * sl.y) * 0.9);
  } else {
    var q = v; q.wpos = wp; q.uv = uv; q.col = vec4f(wp, 0.0);
    q.ext = vec4f(5.0, h.y + 0.3, h.y + 2.6, ${MOUTH.course.toFixed(2)}); q.ext2 = vec4f(fract(f32(id) * 0.37), 1.0, 0.0, 0.0);
    g_dwx = T * foot; g_dwy = Bt * foot; g_dux = fd; g_duy = fe; g_foot = foot; g_wp = v.wpos;
    s = wkmasonrySurf(q, N); s.albedo *= WK_G4; s.ao *= occ;
  }
  // sun cut off by the wings and the headwall
  let Lw = frame.sunDir.xyz; let l = vec3f(dot(Lw, A), Lw.y, dot(Lw, O));
  var vis = wkssq(0.0, 0.08, dot(nl, l));
  let soft = 0.04;
  let lw = min(wkInS(h, l, x0, sp, 1.0), wkInS(h, l, x0, sp, -1.0));
  if (lw < 1e3 && lw > 1e-3) { let e = h + l * lw; vis *= select(wkssq(-soft, soft * 3.0, e.y - (mix(c2.x, c2.y, clamp(e.z / WL, 0.0, 1.0)) + 0.12)), 1.0, e.z > WL); }
  if (l.z < -1e-4 && kind != 2) { let e = h + l * (-h.z / l.z); vis *= wkssq(-soft, soft * 3.0, e.y - c2.z); }
  g_sh = vis; g_mw = wp; g_mg = N; g_mon = 1.0;
  return s;
}
`;

const MAIN = (lib, mask = 0, cut = false, only = '') =>
  (mask ? adaptWGSL(mask) : '') +
  /* wgsl */ `
@vertex fn vs(v: wkWIn) -> wkV2F { return wkmoduleVertex(v); }
@vertex fn vsShadow(v: wkWIn) -> @builtin(position) vec4f {
  if (v.ii == 0u) { return shadowClip(v.a.xyz); }
  let P = wParts[v.ii];
  let hy = P.x.w; let hz = P.y.w; let ax = P.x.xyz; let ay = P.y.xyz; let az = cross(ax, ay);
  let sec = v.a.yz * vec2f(hy, hz);
  var x = v.a.x * P.o.w;
  if (v.c.x < 1.5 || v.c.x > 2.5) { x += mix(dot(P.c.xy, sec), dot(P.c.zw, sec), v.a.x); }
  return shadowClip(P.o.xyz + ax * x + ay * sec.x + az * sec.y);
}
${GAIN}
// share of daylight left inside a portal gallery
fn wkGloom(p: vec3f) -> f32 {
  for (var i = 0; i < 3; i++) {
    let a = wU.gal[i * 2]; let b = wU.gal[i * 2 + 1];
    if (a.w <= 0.0) { break; }
    let r = p - a.xyz; let z = dot(r.xz, b.xy);
    if (z <= 0.0 || z > b.z + 0.5) { continue; }
    let x = abs(dot(r.xz, vec2f(-b.y, b.x)));
    if (length(vec2f(x, max(r.y - b.w, 0.0))) > a.w + 0.12) { continue; }
    let u = clamp(z / b.z, 0.0, 1.0);
    return mix(0.85, wkGloomFloor(b.z, a.w), 1.0 - (1.0 - u) * (1.0 - u));
  }
  return 1.0;
}
${
  lib
    ? `fn wkShade(s: wkSurface, p: vec3f, G: vec3f, sun: f32, amb: vec3f) -> vec3f {
  var q = surf(s.albedo, s.roughness, s.metallic, s.normal); q.f0 = mix(vec3f(0.04 * s.spec), s.albedo, s.metallic); q.ao = s.ao; q.gn = G; q.trans = s.transmit;
  return shadeSurf(q, p, sun, amb);
}`
    : `fn wkShade(s: wkSurface, p: vec3f, G: vec3f, sun: f32, amb: vec3f) -> vec3f {
  let V = normalize(frame.camPos.xyz - p);
  return shadeStdOcc(p, s.normal, V, s.albedo * (1.0 - s.metallic), s.roughness, mix(vec3f(0.04 * s.spec), s.albedo, s.metallic), sun, amb * s.ao, s.ao) + s.transmit * amb;
}`
}
@fragment fn fs(i: wkV2F, @builtin(front_facing) front: bool) -> GOut {
  g_wp = i.wpos;
  ${
    only === 'skin'
      ? `g_dlx = dpdx(i.ext.xyz); g_dly = dpdy(i.ext.xyz); g_dwx = dpdx(i.wpos); g_dwy = dpdy(i.wpos);
  g_foot = max(sqrt(length(g_dwx) * length(g_dwy)), 1e-5); g_sh = 1.0; g_cut = 1.0; g_stn = vec3f(1.0); g_w4 = vec4f(0.5, 0.0, 0.0, 1.0);
  var s = gsWood(i, wParts[i.mat.x], select(-normalize(i.nrm), normalize(i.nrm), front));`
      : only === 'rail'
        ? `g_dlx = dpdx(i.ext.xyz); g_dly = dpdy(i.ext.xyz); g_dwx = dpdx(i.wpos); g_dwy = dpdy(i.wpos); g_dux = dpdx(i.uv); g_duy = dpdy(i.uv);
  g_foot = max(sqrt(length(g_dwx) * length(g_dwy)), 1e-5); g_sh = 1.0; g_cut = 1.0; g_stn = vec3f(1.0); g_w4 = vec4f(0.5, 0.0, 0.0, 1.0);
  var s = wkdefaultSurface(select(-normalize(i.nrm), normalize(i.nrm), front));`
        : cut
          ? `g_dlx = dpdx(i.ext.xyz); g_dly = dpdy(i.ext.xyz); g_dwx = dpdx(i.wpos); g_dwy = dpdy(i.wpos); g_dux = dpdx(i.uv); g_duy = dpdy(i.uv);
  g_foot = max(sqrt(length(g_dwx) * length(g_dwy)), 1e-5); g_sh = 1.0; g_cut = 1.0; g_stn = vec3f(1.0); g_w4 = vec4f(0.5, 0.0, 0.0, 1.0); var s = wkballastSurf(i, normalize(i.nrm));`
          : 'var s = wkmoduleSurface(i, front);'
  }
  ${cut ? 'if (g_cut < 0.15 + (ign(i.pos.xy) - 0.5) * 0.3) { discard; }' : ''}
  let mat = i.mat.y;
  if (s.ao <= 0.0) { return makeOut(s.emissive, i.wpos, i.prevWpos); }
  let g = wkGain(mat, i.mat.x);
  s.albedo = min(s.albedo * g * wU.misc.w, vec3f(0.9));
  let G = select(-normalize(i.nrm), normalize(i.nrm), front);
  var sun = 0.0; var amb: vec3f;
  if (dot(G, frame.sunDir.xyz) > -0.12 || s.transmit.g > 0.0) { if (mat == 3u || mat == 6u) { sun = groundSun(i.wpos, select(G, vec3f(0.0, 1.0, 0.0), i.mat.x != 0u)); } else { sun = sunVis(i.wpos, G); } }
  sun *= g_sh;
  amb = ambient(i.wpos + G * 0.2, s.normal) * trainOcc(i.wpos, s.normal);
  let gl = wkGloom(i.wpos); if (gl < 1.0) { sun *= min(1.0, gl * 1.2); amb = mix(amb * 0.15, wkskyAmbient(normalize(vec3f(0.0, 1.0, 0.0))) * 0.9, gl) * mix(0.3, 1.0, gl) * gl; s.spec *= gl; }
${
  mask
    ? `  let pk = wkPick(i, G, s);
  if (pk.id != 0xffffu) {
    var q = matSurface(pk.id, pk.m); q.albedo *= wU.misc.w;
    if (mat == 4u || mat == 5u) { q.albedo *= g_stn; }
${
  mask & 1
    ? `    if (mat == 2u && wkWay() && i.ext.z > 0.75 && i.ext2.z < 0.5) {
      // Wheel-worn head: the bright band covers the crown and rolls over both shoulders, so it reads from a low eye too.
      let dep = (1.0 - i.ext.y) * 0.127; let xo = i.uv.y; let sa = i.uv.x;
      let far = wkssq(0.004, 0.02, max(length(g_dwx), length(g_dwy)) * 0.35 + g_foot * 0.65);
      let fw = clamp(g_foot, 0.001, 0.012);
      let nz = wkT(12, vec2f(sa * 0.35, dep * 9.0 + xo * 6.0 + i.ext.w), vec2f(g_foot * 0.35, 0.0), vec2f(0.0, g_foot * 9.0));
      let ln = wkT(12, vec2f(dep * 60.0 + xo * 40.0, sa * 0.04), vec2f(g_foot * 40.0, 0.0), vec2f(0.0, g_foot * 0.04)).r;
      let edge = 0.012 + (nz.g - 0.5) * 0.006;
      let band = (1.0 - wkssq(edge - fw, edge + fw, dep)) * (1.0 - saturate(pk.m.ext.x) * 0.7);
      // rust on web and foot, darker scale under the head
      let under = wkssq(0.03, 0.04, dep) * (1.0 - wkssq(0.045, 0.07, dep));
      let sc2 = wkT(13, vec2f(sa * 0.8, dep * 6.0 + i.ext.w), vec2f(g_foot * 0.8, 0.0), vec2f(0.0, g_foot * 6.0));
      var rust = mix(vec3f(0.05, 0.03, 0.022), vec3f(0.13, 0.062, 0.034), wkssq(0.3, 0.7, sc2.b * 0.5 + nz.g * 0.5));
      rust = mix(q.albedo, rust, 0.7) * (1.0 - 0.5 * under) * (1.0 - 0.35 * sc2.a);
      let V = normalize(frame.camPos.xyz - i.wpos);
      var n = normalize(mix(q.n, G, 0.6));
      q.n = n;
      let steel = vec3f(0.62, 0.62, 0.63) * (0.85 + 0.3 * ln);
      q.albedo = mix(rust, vec3f(0.08, 0.08, 0.085), band);
      q.f0 = mix(vec3f(0.04), steel, band);
      q.rough = mix(0.82, mix(0.3, 0.45, far), band);
      q.aniso = 0.5 * band * (1.0 - 0.5 * far);
      q.ao = mix(q.ao, 1.0, band);
      var col = shadeSurf(q, i.wpos, sun, amb);
      // the crowned head mirrors the open sky that the train body would otherwise hide
      let sky = ambient(i.wpos + vec3f(0.0, 3.0, 0.0), vec3f(0.0, 1.0, 0.0));
      let fr = 0.6 + 0.4 * pow(1.0 - saturate(dot(n, V)), 3.0);
      col += steel * sky * fr * band * (0.3 + 0.45 * ln) * (0.75 + 0.5 * nz.g) * mix(1.0, 0.7, far);
      return makeOut(col, i.wpos, i.prevWpos);
    }
    if (mat == 2u) {
      // Once a pixel spans much of the head, the narrow band only fills part of it. Broaden and lower its lobe,
      // and keep the corrugation-like tipping of the normal from breaking the streak up.
      let far = wkssq(0.004, 0.02, max(length(g_dwx), length(g_dwy)) * 0.35 + g_foot * 0.65);
      let metal = wkssq(0.06, 0.25, q.f0.g);
      q.n = normalize(mix(q.n, G, 0.5 + 0.5 * far));
      q.f0 *= mix(1.0, mix(0.85, 0.55, far), metal);
      q.rough = mix(q.rough, max(q.rough, mix(0.36, 0.55, far)), metal);
      q.aniso *= 1.0 - 0.6 * far;
      q.albedo *= mix(1.0, 0.75, far * (1.0 - metal));
    }`
    : ''
}
    return makeOut(shadeSurf(q, i.wpos, sun, amb), i.wpos, i.prevWpos);
  }`
    : ''
}
  return makeOut(wkShade(s, i.wpos, G, sun, amb) + s.emissive, i.wpos, i.prevWpos);
}`;

//
const OWN = {
  G0: ['timber', [0.185, 0.165, 0.145]],
  G1: ['castIron', [0.06, 0.045, 0.037]],
  G3: ['ballast', [0.165, 0.155, 0.145]],
  G4: ['masonry', [0.235, 0.225, 0.21]],
  G8: ['rock', [0.25, 0.24, 0.228]],
  G6: ['soil', [0.11, 0.092, 0.07]],
};
const gains = (A) =>
  Object.entries(OWN)
    .map(([k, [n, o]]) => `const WK_${k} = vec3f(${o.map((v, i) => (A[n][i] / v).toFixed(3)).join(', ')});`)
    .join('\n');
export function worksWGSL({ ref = false, A, lib = '', mask = 0, cut = false, only = '' } = {}) {
  const K = gains(A);
  const fl = `const WK_SKIPRAIL = ${!!(lib && mask & 1)}; const WK_SKIPIRON = ${!!(lib && mask & 8)};\n`;
  return (
    lib +
    '\n' +
    fl +
    K +
    COMMON +
    PRELUDE(ref) +
    VERT +
    TEX2_WORKS_LIVE +
    (ref && !only ? FRAG : noSplit(FRAG)) +
    MAIN(!!lib, lib ? mask : 0, cut, only)
  );
}

/*                                                                                                    */
export function mouthWGSL({ ref = false, A, lib = '' }) {
  const main = MAIN(!!lib),
    surf = FRAG.slice(0, FRAG.indexOf('fn wkmoduleSurface(v: wkV2F, front: bool)'));
  return (
    lib +
    '\n' +
    'const WK_SKIPRAIL = false; const WK_SKIPIRON = false;\n' +
    gains(A) +
    COMMON +
    PRELUDE(ref) +
    VERT +
    TEX2_WORKS_LIVE +
    noSplit(surf) +
    main.slice(0, main.indexOf('@fragment fn fs')) +
    MOUTHW +
    /* wgsl */ `
@fragment fn fs(i: wkV2F) -> GOut {
  g_wp = i.wpos; g_foot = max(sqrt(length(dpdx(i.wpos)) * length(dpdy(i.wpos))), 1e-5); g_sh = 1.0; g_cut = 1.0; g_stn = vec3f(1.0); g_mon = 0.0;
  var s = wkMouth(i);
  if (g_cut < 0.0) { discard; }
  if (s.ao <= 0.0) { return makeOut(s.emissive, i.wpos, i.prevWpos); }
  s.albedo = min(s.albedo * wU.misc.w, vec3f(0.9));
  let at = i.wpos + vec3f(0.0, 0.15, 0.0);
  var sn = 0.0; if (g_sh > 0.0) { sn = sunVis(at, normalize(i.nrm)) * g_sh; }
  return makeOut(wkShade(s, g_mw, g_mg, sn, ambient(at, g_mg)), g_mw, g_mw);
}`
  );
}

/*                                                                                              */
export function probeWGSL(A, sun) {
  const surf = FRAG.slice(0, FRAG.indexOf('fn wkmoduleSurface(v: wkV2F, front: bool)'));
  return (
    gains(A) +
    COMMON.replace(/@group\(1\)/g, '@group(0)') +
    PRELUDE(true) +
    VERT +
    TEX2_WORKS_STUB +
    noSplit(surf) +
    GAIN +
    /* wgsl */ `
struct WkF { camPos: vec4f, sunDir: vec4f, viewProj: mat4x4f };
var<private> frame: WkF;
const TDIR = vec2f(1.0, 0.0);
fn ambient(p: vec3f, n: vec3f) -> vec3f { return vec3f(0.4); }
@group(0) @binding(5) var sLin: sampler;
struct WkS { w: vec4f, n: vec4f, e: vec4f, f: vec4f, t: vec4f, b: vec4f, m: vec4u, u: vec4f };
@group(0) @binding(6) var<storage, read> wkIn: array<WkS>;
@group(0) @binding(7) var<storage, read_write> wkOut: array<vec2u>;
fn wkProbe(v: wkV2F, N: vec3f) -> wkSurface {
  let mat = v.mat.y;
  if (v.mat.x == 0u) {
    switch mat {
      case 2u: { return wkrailSurf(v, N); } case 3u: { return wkballastSurf(v, N); } case 5u: { return wkmasonrySurf(v, N); }
      case 6u: { return wksoilSurf(v, N); } case 7u: { return wkwaterSurf(v.ext.y); }
      case 16u: { var s = wkdefaultSurface(N); let m = wU.mouth[i32(v.ext.y + 0.5) * 3 + 1]; s.albedo = vec3f(mix(0.012, 0.08, wkssq(0.0, 1.0, v.uv.y / m.w))); s.roughness = 0.9; return s; }
      case 13u: { return wkBoards(wkpframe(v.wpos, N, 0.6), N, v.ext2.y, 5.0); }
      default: { var s = wkdefaultSurface(N); s.albedo = vec3f(0.012, 0.011, 0.01); s.roughness = 1.0; return s; }
    }
  }
  let P = wParts[v.mat.x]; let shape = v.mat.w & 15u;
  switch mat {
    case 0u: { if (shape == 5u) { return wkbarrelSurf(v, P, N); } if (P.g.y > 1.5) { return gsWood(v, P, N); } return wkwoodSurf(v, P, N); }
    case 1u: { if ((P.m.x & 134217728u) != 0u) { return gsIron(v, P, N); } return wkironSurf(v, P, N); }
    case 12u, 13u, 14u: { return wkCladSurf(v, P, N, mat); }
    case 3u: { return wkpebbleSurf(v, P, N); }
    case 15u: { var s = wkdefaultSurface(N); s.albedo = vec3f(0.01); s.roughness = 1.0; s.ao = 0.1; s.spec = 0.0; g_sh = 0.0; return s; }
    case 9u: { var s = wkdefaultSurface(N); if (v.mat.z == 1u) { return wkironSurf(v, P, N); } s.albedo = vec3f(0.10, 0.22, 0.17); s.roughness = 0.12; return s; }
    default: { if ((P.m.x & 134217728u) != 0u) { return gsLaid(v, P, N); } if ((P.m.x & 4194304u) != 0u) { return waSurf(v, P, N); } return wkstoneSurf(v, P, N); }
  }
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x + id.y * 65536u * 64u;
  if (i >= arrayLength(&wkIn)) { return; }
  let S = wkIn[i];
  frame.sunDir = vec4f(${sun.map((v) => v.toFixed(4)).join(', ')}, 0.0);
  frame.camPos = vec4f(S.w.xyz + S.n.xyz * 50.0, 1e9);
  let foot = max(S.w.w, 0.013);
  var acc = vec3f(0.0); var rough = 0.0; var metal = 0.0;
  var g = wkGain(S.m.y, S.m.x);
  for (var k = 0; k < 2; k++) {
    let o = f32(k) * 0.5 - 0.25;
    var v: wkV2F;
    v.wpos = S.w.xyz + S.t.xyz * o + S.b.xyz * o * 0.5; v.nrm = S.n.xyz; v.mat = S.m;
    v.col = vec4f(v.wpos, S.n.w);
    // S.t.w, S.b.w and S.u carry how local coordinates change across the cell
    let kx = max(foot / max(length(S.t.xyz), 1e-4), 0.02) ; let ky = max(foot / max(length(S.b.xyz), 1e-4), 0.02);
    let q = max(vec2f(kx, ky), vec2f(0.5));
    g_dwx = S.t.xyz * q.x; g_dwy = S.b.xyz * q.y; g_foot = foot;
    g_sh = 1.0; g_cut = 1.0;
    g_dlx = S.t.w * vec3f(1.0, 0.0, 0.0) * q.x; g_dly = S.b.w * S.u.xyz * q.y;
    v.ext = vec4f(S.e.xyz + S.t.w * vec3f(o, 0.0, 0.0) + S.b.w * S.u.xyz * o * 0.5, S.e.w);
    v.uv = S.u.xy + vec2f(S.u.z * o, S.u.w * o * 0.5);
    g_dux = vec2f(S.u.z * q.x, 0.0); g_duy = vec2f(0.0, S.u.w * q.y);
    v.ext2 = S.f;
    let s = wkProbe(v, S.n.xyz);
    acc += clamp(s.albedo * g, vec3f(0.0), vec3f(0.9)); rough += s.roughness; metal += s.metallic;
  }
  wkOut[i] = vec2u(pack4x8unorm(vec4f(sqrt(acc * 0.5), clamp(rough * 0.5, 0.05, 1.0))), pack4x8unorm(vec4f(metal * 0.5, g_cut, 0.0, 0.0)));
}`
  );
}
