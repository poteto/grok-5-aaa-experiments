export const PARTS = [
  { part: 0, name: 'granite-cliff', hRange: 0.5 },
  { part: 1, name: 'granite-top', hRange: 0.5 },
  { part: 2, name: 'granite-talus', hRange: 0.5 },
];
const CAL =
  'vec4f(-0.0266,-0.0285,-0.0287,-0.0535),vec4f(0.000166,-0.0173,-0.329,-0.500),vec4f(-0.0158,-0.0178,-0.0187,-0.0481),vec4f(0.000158,-0.0163,-0.285,-0.500),vec4f(-0.0108,-0.0131,-0.0143,-0.0464),vec4f(0.000166,-0.0149,-0.235,-0.311),vec4f(-0.0104,-0.0111,-0.0112,-0.00817),vec4f(0.000175,-0.00518,0.463,0.278),vec4f(-0.00593,-0.00604,-0.00601,0.00),vec4f(0.000161,-0.00421,1.50,1.31),vec4f(-0.00549,-0.00549,-0.00549,0.00),vec4f(0.000258,-0.00686,1.05,1.50),vec4f(-0.00613,-0.00613,-0.00613,0.00),vec4f(0.000269,-0.00782,0.958,1.50),vec4f(-0.00524,-0.00524,-0.00524,0.00),vec4f(0.000252,-0.00721,1.39,1.50),vec4f(-0.00555,-0.00555,-0.00555,0.00),vec4f(0.000249,-0.00850,1.50,1.50),vec4f(-0.00666,-0.00666,-0.00666,0.00),vec4f(0.000249,-0.0116,1.50,1.50),vec4f(-0.0176,-0.0199,-0.0207,-0.0460),vec4f(0.000152,-0.0130,-0.333,-0.500),vec4f(-0.0136,-0.0159,-0.0169,-0.0461),vec4f(0.000174,-0.0149,-0.276,-0.500),vec4f(-0.0111,-0.0133,-0.0145,-0.0470),vec4f(0.000209,-0.0160,-0.240,-0.321),vec4f(-0.0111,-0.0117,-0.0119,-0.00815),vec4f(0.000195,-0.00615,0.475,0.189),vec4f(-0.00622,-0.00633,-0.00631,0.00),vec4f(0.000189,-0.00436,1.50,1.01),vec4f(-0.00386,-0.00386,-0.00386,0.00),vec4f(0.000233,-0.00479,1.45,1.34),vec4f(-0.00393,-0.00393,-0.00393,0.00),vec4f(0.000207,-0.00513,1.50,1.50),vec4f(-0.00487,-0.00487,-0.00487,0.00),vec4f(0.000248,-0.00681,1.50,1.50),vec4f(-0.00543,-0.00543,-0.00543,0.00),vec4f(0.000250,-0.00841,1.50,1.50),vec4f(-0.00634,-0.00634,-0.00634,0.00),vec4f(0.000234,-0.0111,1.50,1.50),vec4f(-0.0227,-0.0252,-0.0262,-0.0492),vec4f(0.000127,-0.0167,-0.335,-0.500),vec4f(-0.0163,-0.0190,-0.0205,-0.0468),vec4f(0.000173,-0.0162,-0.298,-0.500),vec4f(-0.0130,-0.0154,-0.0167,-0.0472),vec4f(0.000207,-0.0163,-0.257,-0.355),vec4f(-0.0132,-0.0138,-0.0140,-0.00833),vec4f(0.000258,-0.00739,0.357,0.0281),vec4f(-0.00698,-0.00709,-0.00707,0.00),vec4f(0.000272,-0.00532,1.37,0.625),vec4f(-0.00282,-0.00282,-0.00282,0.00),vec4f(0.000148,-0.00364,1.50,1.50),vec4f(-0.00278,-0.00278,-0.00278,0.00),vec4f(0.000140,-0.00372,1.50,1.50),vec4f(-0.00376,-0.00376,-0.00376,0.00),vec4f(0.000189,-0.00533,1.50,1.50),vec4f(-0.00508,-0.00508,-0.00508,0.00),vec4f(0.000223,-0.00783,1.50,1.50),vec4f(-0.00634,-0.00634,-0.00634,0.00),vec4f(0.000233,-0.0111,1.50,1.50)';
export const WGSL = /* wgsl */ `
const grCal = array<vec4f, 60>(${CAL});
struct GrA { c: vec3f, r: f32, h: f32, o: f32 };
var<private> gr: GrA;
var<private> grT: f32;
fn grPcg(v: u32) -> u32 {
let s = v * 747796405u + 2891336453u;
let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
return (w >> 22u) ^ w;
}
fn grH(c: vec2i, s: u32) -> u32 { return grQ(c, s); }
fn grF(h: u32) -> f32 { return f32(h >> 8u) * (1.0 / 16777216.0); }
fn grR(h: u32) -> vec4f { return unpack4x8unorm(h); }
fn grN4(c: vec2i, s: u32) -> vec4f {
return vec4f(grF(grH(c, s)), grF(grH(c + vec2i(1, 0), s)), grF(grH(c + vec2i(0, 1), s)), grF(grH(c + vec2i(1, 1), s)));
}
fn grN(p: vec2f, s: u32) -> f32 {
let i = floor(p); let f = p - i; let u = f * f * (3.0 - 2.0 * f); let n = grN4(vec2i(i), s);
return mix(mix(n.x, n.y, u.x), mix(n.z, n.w, u.x), u.y);
}
fn grJ(p: vec2f, s: u32) -> f32 {
let i = floor(p); let f = p - i; let n = grN4(vec2i(i), s);
if (f.x > f.y) { return n.x + (n.y - n.x) * f.x + (n.w - n.y) * f.y - 0.5; }
return n.x + (n.z - n.x) * f.y + (n.w - n.z) * f.x - 0.5;
}
fn grL(x: f32, k: i32, s: u32) -> f32 {
let i = floor(x); let c = i32(i);
return mix(grF(grH(vec2i(c, k), s)), grF(grH(vec2i(c + 1, k), s)), x - i) - 0.5;
}
fn grRot(p: vec2f, d: vec2f) -> vec2f { return vec2f(d.x * p.x + d.y * p.y, d.x * p.y - d.y * p.x); }
fn grDir(a: f32) -> vec2f { return vec2f(cos(a), sin(a)); }
fn grEdge(sd: f32) -> f32 { return saturate(0.5 - sd / grT); }
fn grBand(d: f32, w: f32) -> f32 {
let a = abs(d);
return saturate((min(a + 0.5 * grT, w) - max(a - 0.5 * grT, -w)) / grT);
}
fn grQ(c: vec2i, s: u32) -> u32 {
var h = (bitcast<u32>(c.x) * 0x8da6b343u) ^ (bitcast<u32>(c.y) * 0xd8163841u) ^ (s * 0xcb1ab31fu);
h ^= h >> 15u; h *= 0x2c1b3c6du; h ^= h >> 12u; h *= 0x297a2d39u; h ^= h >> 15u;
return h;
}
fn grN4q(c: vec2i, s: u32) -> mat4x2f {
return mat4x2f(grR(grQ(c, s)).xz, grR(grQ(c + vec2i(1, 0), s)).xz, grR(grQ(c + vec2i(0, 1), s)).xz, grR(grQ(c + vec2i(1, 1), s)).xz);
}
fn grN2(p: vec2f, s: u32) -> vec2f {
let i = floor(p); let f = p - i; let u = f * f * (3.0 - 2.0 * f); let n = grN4q(vec2i(i), s);
return mix(mix(n[0], n[1], u.x), mix(n[2], n[3], u.x), u.y);
}
fn grJ2(p: vec2f, s: u32) -> vec2f {
let i = floor(p); let f = p - i; let n = grN4q(vec2i(i), s);
if (f.x > f.y) { return n[0] + (n[1] - n[0]) * f.x + (n[3] - n[1]) * f.y - 0.5; }
return n[0] + (n[2] - n[0]) * f.y + (n[3] - n[2]) * f.x - 0.5;
}
fn grMineral(h: u32, l: vec2f, pit: f32) -> GrA {
var a: GrA;
let r = grR(h); let t = r * 2.0 - 1.0;
let m = r.x;
let tilt = dot(l, t.yz) * 0.3;
if (m < 0.12) { a.c = vec3f(-0.6, -0.6, -0.58) + t.w * 0.12; a.r = -0.15; a.h = -0.12 + tilt; a.o = -0.08; }
else if (m < 0.40) { a.c = vec3f(-0.16, -0.155, -0.145) + t.w * 0.1 + 0.06 * dot(l, l); a.r = -0.22; a.h = 0.06 + tilt * 0.6; }
else { a.c = vec3f(0.17, 0.162, 0.15) + t.w * 0.13 + vec3f(0.05, 0.0, -0.05) * t.y; a.r = 0.05; a.h = tilt + t.w * 0.08; }
if (fract(r.w * 13.7 + r.y * 3.1) < pit) { a.h = -0.3 + tilt; a.o = -0.2; a.c = a.c * 0.6 - vec3f(0.06, 0.065, 0.07); a.r = 0.1; }
return a;
}
fn grCry1(h: u32, l: vec2f, pit: f32) -> GrA {
let r = grR(h);
var hh = grPcg(h);
if (r.w < 0.4) {
let cn = grDir(r.z * 6.283);
let dc = dot(l, cn) - (r.w - 0.2);
let sub = grPcg(hh + select(0u, 1u, dc > 0.0) + select(0u, 2u, dot(l, vec2f(-cn.y, cn.x)) > 0.1));
var a = grMineral(hh, l, pit);
let sr = grR(sub) - 0.5;
a.c *= 1.0 + sr.x * 0.7; a.h += dot(l, sr.yz) * 0.3 + sr.w * 0.06;
if (sr.w > 0.42) { a = grMineral(sub, l, pit); }
return a;
}
return grMineral(hh, l, pit);
}
fn grCryst(p: vec2f, cs: f32, s: u32, gain: f32, pit: f32, w: f32, hw: f32) {
var g = grRot(p, vec2f(0.8, 0.6)) / vec2f(cs * 1.2, cs);
let mf = txFade(cs * 0.3, grT);
var mt = vec2f(0.0);
if (mf > 0.0) { mt = grJ2(g * 3.1 + 11.0, s + 7u) * mf; }
g += grJ2(g * 0.45, s + 5u) * 0.6 + mt * 0.12;
let i = floor(g); let f = g - i; let c = vec2i(i);
var d1 = 99.0; var d2 = 99.0; var h1 = 0u; var h2 = 0u; var o1 = vec2f(0.0); var o2 = vec2f(0.0);
var lath = 0.0; var lh = 0u; var lq = vec2f(0.0);
let aa = grT / cs;
for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
let k = vec2i(x, y); let h = grQ(c + k, s); let r = grR(h);
let dv = f - (vec2f(k) + 0.15 + 0.7 * r.xy);
let wt = fract(r.w * 5.31 + r.z * 1.7);
let d = dot(dv, dv) - 0.25 * wt * wt;
if (d < d1) { d2 = d1; h2 = h1; o2 = o1; d1 = d; h1 = h; o1 = dv; }
else if (d < d2) { d2 = d; h2 = h; o2 = dv; }
if (r.z > 0.86) {
let q = grRot(dv, grDir(r.w * 6.283));
let aq = abs(q);
let hl = 0.5 + 0.3 * wt;
let sd = max(max(aq.x - hl, aq.y - hl * 0.5), aq.x * 0.6 + aq.y * 0.8 - hl * 0.85);
let cv = saturate(0.5 - sd / aa);
if (cv > lath) { lath = cv; lh = h; lq = q; }
}
} }
let e = (d2 - d1) / (2.0 * max(length(o1 - o2), 1e-3));
var a = grCry1(h1, o1, pit);
let bl = 0.5 * saturate(1.0 - e / (0.7 * aa));
if (bl > 0.0) {
let b = grCry1(h2, o2, pit);
a.c = mix(a.c, b.c, bl); a.r = mix(a.r, b.r, bl); a.h = mix(a.h, b.h, bl); a.o = mix(a.o, b.o, bl);
}
if (lath > 0.0) {
let r = grR(grPcg(lh));
let tw = select(0.75, 1.15, lq.y > (r.w - 0.5) * 0.2);
let lc = (vec3f(0.22, 0.205, 0.19) + (r.x - 0.5) * 0.16) * tw;
a.c = mix(a.c, lc, lath); a.h = mix(a.h, 0.1 + dot(lq, r.yz - 0.5) * 0.4, lath); a.r = mix(a.r, -0.05 * tw, lath); a.o = mix(a.o, 0.0, lath);
}
a.c += vec3f((mt.x - mt.y) * 0.12); a.h += (mt.x + mt.y) * 0.18;
gr.c += a.c * gain * w; gr.r += a.r * w; gr.h += a.h * cs * hw * w; gr.o += a.o * w;
}
fn grFleck(p: vec2f, cs: f32, s: u32, w: f32) {
let g = grRot(p, vec2f(0.6, -0.8)) / cs; let i = floor(g - 0.5); let f = g - i; let c = vec2i(i);
let cl = grN(p / (cs * 7.0), s + 3u);
let pd = 0.08 + 0.5 * smoothstep(0.45, 0.8, cl);
var cv = 0.0;
for (var k = 0; k < 4; k++) {
let o = vec2i(k & 1, k >> 1); let r = grR(grQ(c + o, s));
if (r.x > pd) { continue; }
let q = f - vec2f(o) - 0.3 - r.yz * 0.4;
let rz = fract(r.w * 3.7); let rad = mix(0.14, 0.36, rz * rz);
let a = grRot(q, grDir(r.w * 6.283)) * vec2f(0.85, 1.0 + 1.2 * fract(r.z * 5.3));
let sd = max(max(abs(a.x), abs(a.x * 0.5 + a.y * 0.87)), max(abs(a.x * 0.5 - a.y * 0.87), a.y * 1.3 + a.x * 0.4)) - rad;
cv = max(cv, grEdge(sd * cs * 0.8));
}
cv *= w;
gr.c = mix(gr.c, gr.c * 0.3 + vec3f(-0.42, -0.42, -0.4), cv * 0.85); gr.h -= 0.0002 * cv; gr.r -= 0.12 * cv;
}
// discrete angular crystals: mica, smoky quartz and pale feldspar
fn grXtal(p: vec2f, cs: f32, s: u32, dens: f32, mica: f32, w: f32) {
let ww = w * txFade(cs * 0.5, grT) * (1.0 - smoothstep(0.007, 0.012, grT));
if (ww <= 0.003) { return; }
let g = p / cs; let i = floor(g - 0.5); let f = g - i; let c = vec2i(i);
for (var k = 0; k < 4; k++) {
let o = vec2i(k & 1, k >> 1); let h = grQ(c + o, s); let r = grR(h);
if (r.x > dens) { continue; }
let r2 = grR(grPcg(h));
let rad = mix(0.16, 0.42, r.w * r.w);
var q = grRot(f - vec2f(o) - 0.25 - r.yz * 0.5, grDir(r2.x * 6.283));
q.y *= 1.0 + 1.1 * r2.y;
let a = abs(q);
var sd = max(max(a.x - rad, a.y - rad * 0.85), dot(a, vec2f(0.6, 0.8)) - rad * 1.05);
sd = max(sd, dot(q, vec2f(0.8, -0.6)) - rad * (0.6 + 0.4 * r2.z));
let cv = grEdge(sd * cs * 0.75) * ww;
if (cv <= 0.0) { continue; }
var col = vec3f(0.16, 0.15, 0.135) * (0.6 + 0.8 * r2.z); var hh = 0.12;
if (r2.w < mica) { col = vec3f(-0.55, -0.55, -0.53) * (0.7 + 0.5 * r2.z); hh = -0.12; }
else if (r2.w < mica + 0.3) { col = vec3f(-0.17, -0.165, -0.155) * (0.6 + 0.8 * r2.z); hh = 0.05; }
else { col *= select(0.75, 1.2, q.y > 0.0); }
gr.c = mix(gr.c, gr.c * 0.4 + col, cv);
gr.h += (hh + dot(q, r.yz - 0.5) * 0.5) * cs * rad * 1.5 * cv;
}
}
// sparse, finite fractures of varied length and width, each with a kink or two
fn grFrac(p: vec2f, cs: f32, s: u32, dens: f32, ang: f32, spread: f32, wid: f32, w: f32, dark: f32, relief: f32) {
let ww = w * txFade(cs * 0.4, grT);
if (ww <= 0.003) { return; }
let g = p / cs; let i = floor(g); let f = g - i; let c = vec2i(i);
var m = 0.0; var ao = 0.0; var hh = 0.0;
for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
let k = vec2i(x, y); let h = grQ(c + k, s); let r = grR(h);
if (r.x > dens) { continue; }
let r2 = grR(grPcg(h));
let L = 0.12 + 0.75 * r.w * r.w;
let d = f - vec2f(k) - 0.2 - 0.6 * r.yz;
if (dot(d, d) > (L + 0.25) * (L + 0.25)) { continue; }
let a = ang + select(0.0, 1.35, r2.x < 0.3) + (r2.y - 0.5) * spread;
let q = grRot(d, grDir(a));
let t = q.x / L;
if (abs(t) >= 1.0) { continue; }
let key = i32(h & 0xffffu);
let kx = (fract(r2.x * 7.0) - 0.5) * L;
let off = max(q.x - kx, 0.0) * (fract(r.z * 9.0) - 0.5) * 0.7 + grL(q.x * 6.0 + 7.0, key, s + 1u) * 0.025 + grL(q.x * 29.0, key, s + 3u) * 0.008 * txFade(cs / 29.0, grT);
let e = (q.y - off) * cs;
let env = 1.0 - t * t;
let hw = wid * cs * (0.25 + 2.2 * r2.z * r2.z) * (0.3 + 0.7 * env) * (0.6 + 0.8 * (grL(q.x * 8.0, key, s + 4u) + 0.5));
let amp = (0.5 + 0.5 * r2.w) * smoothstep(0.0, 0.35, env);
m = max(m, grBand(e, hw) * amp);
let sg = select(-1.0, 1.0, r.y > 0.5) * e;
let R = cs * (0.04 + 0.08 * r2.w);
ao = max(ao, amp * saturate(1.0 - max(sg, 0.0) / (hw * 3.0 + grT * 1.5)) * step(0.0, sg) * 0.6);
let bw = max(grT * 1.5, hw);
hh += relief * R * 0.35 * amp * saturate(0.5 - sg / bw) * pow(saturate(1.0 - abs(sg) / R), 2.0);
} }
gr.c -= vec3f(dark * m + 0.3 * dark * ao) * ww;
gr.o -= (0.6 * m + 0.5 * ao) * ww;
gr.h += hh * ww;
}
fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
gr = GrA(vec3f(0.0), 0.0, 0.0, 0.0);
grT = max(texel, 0.0002);
let sd = part * 1000u;
let ang = select(select(1.1, 0.4, part == 1u), 0.7, part == 2u);
let z = grN2(p * 0.45 + 3.0, 101u + sd);
let z2 = grN2(p * 3.1 + 9.0, 102u + sd);
let zone = smoothstep(0.45, 0.7, z.x);
let near = 1.0 - smoothstep(0.006, 0.014, grT);
let far = 1.0 - near;
// film distance: a few short fractures only
if (far > 0.0) { grFrac(p, 2.2, sd + 10u, 0.5, ang, 0.9, 0.016, far, 0.6, 0.5); }
if (near > 0.0) {
grFrac(p, 1.6, sd + 20u, 0.2 + 0.4 * zone, ang, 0.7, 0.006, near, 0.6, 0.5);
grFrac(p + 3.7, 0.6, sd + 30u, 0.08 + 0.4 * zone, ang + 0.2, 0.9, 0.007, near, 0.5, 0.4);
grFrac(p + 1.3, 0.22, sd + 40u, 0.3 * zone, ang - 0.2, 1.2, 0.007, near, 0.4, 0.4);
// weathered grain between crystal and fracture scale
let g1 = txFade(0.03, grT) * near;
if (g1 > 0.0) {
let n = grJ2(p / 0.05, sd + 70u) * g1 + grJ2(grRot(p, vec2f(0.8, 0.6)) / 0.022, sd + 71u) * txFade(0.015, grT) * near;
let gw = 0.5 + 0.8 * z2.x;
gr.h += n.x * 0.0015 * gw; gr.c += vec3f(n.y * 0.08 * gw);
}
}
// crystals of varying size
let cw = 0.45 + 0.6 * z2.y;
let fC = txFade(0.006, grT);
if (fC > 0.0) { grCryst(p, 0.008, sd + 160u, 0.6 * cw, 0.02, fC, 0.35); }
grXtal(p, 0.013, sd + 170u, 0.6, 0.3, cw);
grXtal(p + 0.37, 0.026, sd + 180u, 0.4, 0.25, cw);
grXtal(p + 0.71, 0.05, sd + 190u, 0.18, 0.2, 0.7 * cw);
grXtal(p + 0.13, 0.09, sd + 195u, 0.25, 0.25, 0.5 * cw * near);
let fC2 = txFade(0.0016, grT);
if (fC2 > 0.0) { grFleck(p, 1.0 / 400.0, sd + 200u, fC2 * 0.8); }
let lv = clamp(log2(grT * 2048.0), 0.0, 9.0);
let l0 = u32(floor(lv)); let l1i = min(l0 + 1u, 9u);
let bi = min(part, 2u) * 20u;
let k0 = mix(grCal[bi + l0 * 2u], grCal[bi + l1i * 2u], fract(lv));
let k1 = mix(grCal[bi + l0 * 2u + 1u], grCal[bi + l1i * 2u + 1u], fract(lv));
var o = txDetail0();
o.color = clamp(1.0 + (gr.c - k0.xyz), vec3f(0.2), vec3f(1.8));
o.rough = clamp(gr.r - k0.w, -0.5, 0.5);
o.height = clamp(gr.h - k1.x, -0.5, 0.5);
o.cavity = clamp(gr.o - k1.y, -1.0, 1.0);
o.variance = 0.05 * (1.0 - fC);
return o;
}
`;
