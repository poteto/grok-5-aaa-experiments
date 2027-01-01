export const NCAP = 24,
  NLAMP = 12;
export const LOOKUP = /* wgsl */ `
const giInA_PI = 3.14159265;
fn giInAUn(v: u32) -> vec3f { return vec3f(f32(v & 511u), f32((v >> 9u) & 511u), f32((v >> 18u) & 511u)) * exp2(f32(i32(v >> 27u) - 24)); }
fn giInAH(i: u32) -> vec4f { return bitcast<vec4f>(giInAD[i]); }
fn giInAHash(k: u32) -> u32 { var h = (k ^ (k >> 16u)) * 0x7feb352du; h = (h ^ (h >> 15u)) * 0x846ca68bu; return h ^ (h >> 16u); }
fn giInAFind(k: u32, mask: u32) -> vec4u {
var h = giInAHash(k) & mask;
for (var i = 0; i < 24; i++) { let e = giInAD[4u + h]; if (e.x == k || e.x == 0u) { return e; } h = (h + 1u) & mask; }
return vec4u(0u);
}
fn giInAProbeAt(i: u32) -> vec3f { let e = giInAD[i >> 2u]; return giInAUn(e[i & 3u]); }
fn giInAProbe(p: vec3f, n: vec3f) -> vec3f {
let A = giInAH(2u); let dim = vec3i(giInAD[3].xyz); let off = giInAD[1].z;
let g = clamp((p - A.xyz) / A.w, vec3f(0), vec3f(dim) - 1.001); let b = vec3i(g); let t = g - vec3f(b);
let w3 = n * n; let f = vec3u(select(1u, 0u, n.x > 0.0), select(3u, 2u, n.y > 0.0), select(5u, 4u, n.z > 0.0));
var acc = vec3f(0);
for (var k = 0; k < 8; k++) {
let o = vec3i(k & 1, (k >> 1) & 1, k >> 2); let q = select(1.0 - t, t, o == vec3i(1)); let c = b + o;
let i = off + u32((c.z * dim.y + c.y) * dim.x + c.x) * 6u;
acc += (giInAProbeAt(i + f.x) * w3.x + giInAProbeAt(i + f.y) * w3.y + giInAProbeAt(i + f.z) * w3.z) * (q.x * q.y * q.z);
}
return acc;
}
struct giInAC { a: array<vec3f, 6> }
fn giInACube(p: vec3f) -> giInAC {
let A = giInAH(2u); let dim = vec3i(giInAD[3].xyz); let off = giInAD[1].z;
let g = clamp((p - A.xyz) / A.w, vec3f(0), vec3f(dim) - 1.001); let b = vec3i(g); let t = g - vec3f(b);
var r: giInAC;
for (var k = 0; k < 8; k++) {
let o = vec3i(k & 1, (k >> 1) & 1, k >> 2); let q = select(1.0 - t, t, o == vec3i(1)); let c = b + o; let w = q.x * q.y * q.z;
let i = off + u32((c.z * dim.y + c.y) * dim.x + c.x) * 6u;
for (var f = 0u; f < 6u; f++) { r.a[f] += giInAProbeAt(i + f) * w; }
}
return r;
}
fn giInACubeAt(c: giInAC, n: vec3f) -> vec3f { let w = n * n; return select(c.a[1], c.a[0], n.x > 0.0) * w.x + select(c.a[3], c.a[2], n.y > 0.0) * w.y + select(c.a[5], c.a[4], n.z > 0.0) * w.z; }
struct giInAS { E: vec3f, g: vec3f, w: f32 }
fn giInALevel(p: vec3f, n: vec3f, lv: u32, cs: f32, ax: u32) -> giInAS {
var r: giInAS; let org = giInAH(0u).xyz; let mask = giInAD[1].y;
let f = ax * 2u + select(1u, 0u, n[ax] > 0.0);
let g = (p - org) / cs - 0.5; let b = vec3i(floor(g)); let t = g - vec3f(b);
for (var k = 0; k < 8; k++) {
let o = vec3i(k & 1, (k >> 1) & 1, k >> 2); let c = b + o;
if (any(c < vec3i(0)) || any(c > vec3i(254))) { continue; }
let key = ((lv << 27u) | (u32(c.x) << 19u) | (u32(c.y) << 11u) | (u32(c.z) << 3u) | f) + 1u;
let e = giInAFind(key, mask); if (e.x == 0u) { continue; }
let q = select(1.0 - t, t, o == vec3i(1));
let G4 = unpack4x8snorm(e.z); let cn = unpack4x8snorm(e.w).xyz; let G = G4.xyz * 1.5;
let pl = (g[ax] - (f32(c[ax]) + G4.w / 1.6));
let w = (q.x * q.y * q.z + 0.02) * (exp(-pl * pl * 3.0) + 0.02) * (0.1 + max(dot(cn, n), 0.0));
let s = clamp((1.0 + 0.6667 * dot(G, n)) / max(1.0 + 0.6667 * dot(G, cn), 0.25), 0.3, 2.5);
r.E += giInAUn(e.y) * (s * w); r.g += G * w; r.w += w;
}
return r;
}
fn giInASurf(p: vec3f, n: vec3f, full: bool) -> giInAS {
let an = abs(n); var ax = 2u; if (an.x >= an.y && an.x >= an.z) { ax = 0u; } else if (an.y >= an.z) { ax = 1u; }
let fine = giInAH(0u).w; let coarse = giInAH(1u).x;
var r = giInALevel(p, n, 0u, fine, ax);
var bx = (ax + 1u) % 3u; let cx = (ax + 2u) % 3u; if (an[cx] > an[bx]) { bx = cx; }
let wb = smoothstep(0.45, 0.7, an[bx]);
if (wb > 0.0 && (full || r.w < 0.15)) { let s = giInALevel(p, n, 0u, fine, bx); let k = select(1.0, wb, r.w >= 0.15); r.E += s.E * k; r.g += s.g * k; r.w += s.w * k; }
let have = smoothstep(0.03, 0.2, r.w);
var o: giInAS; if (r.w > 0.0) { o.E = r.E / r.w; o.g = r.g / r.w; }
if (have < 1.0) {
var c = giInALevel(p, n, 1u, coarse, ax);
if (c.w < 0.1) { let s = giInALevel(p, n, 1u, coarse, bx); c.E += s.E; c.g += s.g; c.w += s.w; }
var cE: vec3f; var cG = vec3f(0);
if (c.w > 0.01) { cE = c.E / c.w; cG = c.g / c.w; } else { cE = giInAProbe(p + n * 0.2, n); }
o.E = mix(cE, o.E, have); o.g = mix(cG, o.g, have);
}
o.w = 1.0; return o;
}
`;
export const TRACE =
  LOOKUP +
  /* wgsl */ `
struct giInAU { cam: vec4f, right: vec4f, up: vec4f, fwd: vec4f, res: vec4f, jit: vec4f, sun: vec4f, sunC: vec4f, k: vec4f, k2: vec4f,
bnd: array<vec4f, 3>, caps: array<vec4f, ${NCAP * 3}>, sat: array<vec4f, 4>, satL: array<vec4f, 6>, lamp: array<vec4f, ${NLAMP * 4}>, key: array<vec4f, 2> }
@group(0) @binding(0) var<uniform> U: giInAU;
@group(0) @binding(1) var<storage, read> giInAD: array<vec4u>;
@group(0) @binding(2) var<storage, read> giInAFix: array<u32>;
@group(0) @binding(3) var o0: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var o1: texture_storage_2d<rgba16float, write>;
@group(0) @binding(5) var o2: texture_storage_2d<rgba16float, write>;
@group(0) @binding(6) var hN: texture_2d<f32>;
@group(0) @binding(8) var hD: texture_2d<f32>;
@group(0) @binding(9) var hI: texture_2d<u32>;

fn giInAView(px: vec2f) -> vec3f { let q = vec2f(px.x * U.res.z * 2.0 - 1.0, 1.0 - px.y * U.res.w * 2.0) - U.jit.xy; return U.fwd.xyz + U.right.xyz * q.x * U.right.w + U.up.xyz * q.y * U.up.w; }
fn giInADep(px: vec2i) -> f32 { return textureLoad(hD, px, 0).x; }
fn giInAOct(n: vec3f) -> f32 {
var p = n.xz / (abs(n.x) + abs(n.y) + abs(n.z));
if (n.y < 0.0) { p = (1.0 - abs(p.yx)) * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0)); }
let q = floor((p * 0.5 + 0.5) * 31.99); return q.x * 32.0 + q.y;
}
fn giInALum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn giInASeg(o: vec3f, d: vec3f, a: vec3f, b: vec3f, reach: f32) -> vec2f {
let ba = b - a; let oa = o - a; let bb = max(dot(ba, ba), 1e-6); let bd = dot(ba, d); let den = max(bb - bd * bd, 1e-6);
var s = clamp((dot(ba, oa) - bd * dot(d, oa)) / den, 0.0, 1.0);
let t = clamp(dot(a + ba * s - o, d), 0.0, reach);
s = clamp(dot(o + d * t - a, ba) / bb, 0.0, 1.0);
return vec2f(distance(o + d * t, a + ba * s), t);
}
fn giInAToSat(v: vec3f) -> vec3f { return vec3f(dot(v, U.sat[1].xyz), dot(v, U.sat[2].xyz), dot(v, U.sat[3].xyz)); }
const giInAHB = vec3f(0.29, 0.32, 0.3);
fn giInABox(q: vec3f) -> f32 { let e = abs(q) - giInAHB; return length(max(e, vec3f(0))) + min(max(e.x, max(e.y, e.z)), 0.0); }

fn giInALV(i: u32, j: u32) -> f32 { let b = i * 12u + j; let w = giInAD[1].w + (b >> 2u); return f32((giInAD[w >> 2u][w & 3u] >> ((b & 3u) * 8u)) & 255u) / 255.0; }
fn giInALampVis(p: vec3f, j: u32) -> f32 {
let A = giInAH(2u); let dim = vec3i(giInAD[3].xyz);
let g = clamp((p - A.xyz) / A.w, vec3f(0), vec3f(dim) - 1.001); let b = vec3i(g); let t = g - vec3f(b); var v = 0.0;
for (var k = 0; k < 8; k++) { let o = vec3i(k & 1, (k >> 1) & 1, k >> 2); let q = select(1.0 - t, t, o == vec3i(1)); let c = b + o; v += giInALV(u32((c.z * dim.y + c.y) * dim.x + c.x), j) * q.x * q.y * q.z; }
return v;
}
fn giInABlock(o: vec3f, d: vec3f, dist: f32, mask: u32, satOn: bool, so: vec3f, rad: f32) -> f32 {
var v = 1.0; var m = mask; let reach = min(dist, 3.0);
while (m != 0u) {
let i = i32(firstTrailingBit(m)); m &= m - 1u;
let A = U.caps[i * 3]; let h = giInASeg(o, d, A.xyz, U.caps[i * 3 + 1].xyz, reach);
let sw = 0.008 + h.y * rad / max(dist, 0.5);
if (h.y > 0.0 && h.y < reach) { v = min(v, smoothstep(A.w - sw, A.w + sw, h.x)); }
}
if (satOn) {
let sd = giInAToSat(d); let inv = 1.0 / select(sd, vec3f(1e-5), abs(sd) < vec3f(1e-5));
let ta = (-giInAHB - so) * inv; let tz = (giInAHB - so) * inv; let lo = min(ta, tz); let hi = max(ta, tz);
let tn = max(lo.x, max(lo.y, lo.z)); let tf = min(hi.x, min(hi.y, hi.z));
if (tf > max(tn, 0.0) && tn < reach) { v *= 1.0 - smoothstep(0.0, 0.12, tf - max(tn, 0.0)); }
}
return v;
}
struct giInAL { E: vec3f, S: vec3f, M: vec3f, lost: vec3f }
fn giInAMask(p: vec3f, reach: f32, gap: f32) -> u32 {
var mask = 0u;
for (var i = 0; i < ${NCAP}; i++) {
let A = U.caps[i * 3]; if (A.w <= 0.0) { continue; } let ba = U.caps[i * 3 + 1].xyz - A.xyz;
let s = clamp(dot(p - A.xyz, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0); let dd = distance(p, A.xyz + ba * s) - A.w;
if (dd < reach && dd > gap) { mask |= 1u << u32(i); } }
return mask;
}
fn giInALamps(p: vec3f, n: vec3f, ng: vec3f, R: vec3f, rough: f32, shadows: bool, mover: bool) -> giInAL {
var r: giInAL; let o = p + ng * 0.03;
var mask = 0u; if (shadows) { mask = giInAMask(p, select(1.8, 2.5, mover), select(0.0, 0.06, mover)); }
let so = giInAToSat(o - U.sat[0].xyz); let satOn = shadows && U.sat[0].w > 0.0 && giInABox(so) > select(-0.1, 0.15, mover && !giInAHeld) && length(so) < 3.0;
if (!mover && mask == 0u && !satOn) { return r; }
let ks = 1.0 + 8.0 * (1.0 - rough) * (1.0 - rough);
for (var j = 0; j < min(i32(U.jit.z), ${NLAMP}); j++) {
let A = U.lamp[j * 4]; let C = U.lamp[j * 4 + 1]; let D = U.lamp[j * 4 + 2];
let a = A.xyz - o; let d2 = max(dot(a, a), 1e-4); let d = sqrt(d2); let w = a / d; let c = dot(n, w);
if (c <= 0.0) { continue; }
var k = 1.0; if (C.w > 0.0) { var x = d / C.w; x *= x; k = max(1.0 - x * x, 0.0); k *= k; }
let cl = -dot(w, D.xyz);
if (U.lamp[j * 4 + 3].y > 0.5) { k *= max(cl, 0.0) / max(d2, A.w * A.w * 0.15); } else { k /= d2 + A.w * A.w; }
if (D.w > -1.5) { k *= smoothstep(D.w, mix(D.w, 1.0, 0.5), cl); }
var e = C.rgb * (k * c / giInA_PI); if (giInALum(e) < 3e-4) { continue; }
var v = giInALampVis(o + ng * select(0.25, 0.1, mover), u32(j)); if (v <= 0.01) { continue; }
e *= v;
if (!mover) { r.E += e; if (giInALum(e) > 1.5e-3) { r.lost += e * (1.0 - giInABlock(o, w, d, mask, satOn, so, A.w)); } continue; }
if (shadows && giInALum(e) > 1e-3) { e *= mix(1.0, giInABlock(o, w, d, mask, satOn, so, A.w), min(U.k.x, 1.0)); }
r.E += e; r.M += w * giInALum(e);
r.S += e * min(8.0, (ks + 1.0) * 0.5 * pow(max(dot(w, R), 0.0), ks) / max(c, 0.1));
}
return r;
}

var<private> giInAHeld: bool; //                                                  
fn giInALive(p: vec3f, n: vec3f, E: vec3f, G: vec3f, mover: bool) -> vec3f {
let reach = U.k.y; var near = vec3<bool>(false); var any_ = false;
for (var i = 0; i < 3; i++) { let b = U.bnd[i]; if (b.w > 0.0 && distance(p, b.xyz) < b.w + reach) { near[i] = true; any_ = true; } }
if (!any_) { return E; }
var mask = 0u;
for (var i = 0; i < ${NCAP}; i++) {
if (!near[i / 12]) { continue; }
let A = U.caps[i * 3]; let B = U.caps[i * 3 + 1]; if (A.w <= 0.0) { continue; }
let ba = B.xyz - A.xyz; let s = clamp(dot(p - A.xyz, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0); let dd = distance(p, A.xyz + ba * s) - A.w;
if (dd < reach && dd > select(-0.06, 0.03, mover)) { mask |= 1u << u32(i); }
}
let so = giInAToSat(p - U.sat[0].xyz); let satOn = near[2] && giInABox(so) > select(-0.12, 0.12, mover && !giInAHeld);
if (mask == 0u && !satOn) { return E; }
let N = i32(U.fwd.w); let o = p + n * 0.02; 
var ws = 0.0; var wc = 0.0; var keep = 0.0; var add = vec3f(0);
let soft = 0.9 / sqrt(f32(N));
for (var k = 0; k < N; k++) {
let z = 1.0 - (2.0 * f32(k) + 1.0) / f32(N); let r = sqrt(max(1.0 - z * z, 0.0)); let ph = f32(k) * 2.399963;
let d = vec3f(r * cos(ph), z, r * sin(ph)); let c = dot(d, n); if (c <= 0.02) { continue; }
let w = c * max(1.0 + dot(G, d), 0.05); ws += w; wc += c;
var cov = 0.0; var L = vec3f(0);
var m = mask;
while (m != 0u) {
let i = i32(firstTrailingBit(m)); m &= m - 1u;
let A = U.caps[i * 3]; let B = U.caps[i * 3 + 1]; let h = giInASeg(o, d, A.xyz, B.xyz, reach);
let sw = min(0.01 + h.y * soft, A.w); let cv = (1.0 - smoothstep(A.w - sw, A.w + sw, h.x)) * (1.0 - smoothstep(reach * 0.6, reach, h.y));
if (cv > cov) {
cov = cv; let q = o + d * max(h.y - sqrt(max(A.w * A.w - h.x * h.x, 0.0)), 0.0); let ba = B.xyz - A.xyz; let s = clamp(dot(q - A.xyz, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
let hn = normalize(q - (A.xyz + ba * s) - d * 0.03);
let kd = U.key[i / 12]; let facing = mix(1.0, 4.0 * max(dot(hn, kd.xyz), 0.0), kd.w) * mix(1.0, 0.6, (1.0 - kd.w) * (1.0 - smoothstep(0.1, 0.6, h.y)));
L = U.k2.rgb * (U.caps[i * 3 + 2].rgb * facing + U.sunC.rgb * (max(dot(hn, U.sun.xyz), 0.0) * B.w * U.sunC.w / giInA_PI));
}
}
if (satOn) {
let sd = giInAToSat(d); let inv = 1.0 / select(sd, vec3f(1e-5), abs(sd) < vec3f(1e-5));
let t0 = clamp(-dot(so, sd), 0.0, reach); let sw = min(0.01 + t0 * soft, 0.15); let hb = giInAHB + sw * 0.5;
let ta = (-hb - so) * inv; let tz = (hb - so) * inv; let lo = min(ta, tz); let hi = max(ta, tz);
let tn = max(lo.x, max(lo.y, lo.z)); let tf = min(hi.x, min(hi.y, hi.z));
if (tf > max(tn, 0.0) && tn < reach) {
let tm = max(tn, 0.0); let cv = 1.0 - smoothstep(reach * 0.6, reach, tm);
if (cv > cov) { cov = cv; var f = 4; if (lo.x >= lo.y && lo.x >= lo.z) { f = 0; } else if (lo.y >= lo.z) { f = 2; } if (sd[f / 2] > 0.0) { f += 1; } L = U.satL[f].rgb * mix(U.sun.w, 1.0, smoothstep(-0.3, -0.05, (so + sd * tm).y)); }
}
}
keep += w * (1.0 - cov); add += L * (c * cov);
}
if (ws <= 0.0) { return E; }
return E * select(keep / ws, pow(keep / ws, U.k.w), U.k.w > 1.0) + add / max(wc, 1e-3);
}

@compute @workgroup_size(8, 8) fn giInATrace(@builtin(global_invocation_id) gid: vec3u) {
let dim = textureDimensions(o0); if (any(gid.xy >= dim)) { return; }
let div = i32(U.cam.w); let mx = vec2i(U.res.xy) - 1; let px = min(vec2i(gid.xy) * div + div / 2, mx);
let d = giInADep(px);
if (d > 1e8) { textureStore(o0, gid.xy, vec4f(0)); textureStore(o1, gid.xy, vec4f(0, 0, 0, 60000.0)); textureStore(o2, gid.xy, vec4f(0)); return; }
let A = textureLoad(hN, px, 0); let n = normalize(A.xyz + vec3f(0, 1e-7, 0));
let ray = giInAView(vec2f(px) + 0.5); let p = ray * d; let wp = p + U.cam.xyz; let rd = normalize(ray);
let I = textureLoad(hI, px, 0).x; let kd = I & 255u; let mi = I >> 16u;
var mover = mi != 0u || (kd > 1u && kd <= 16u) || kd >= 33u;
if (mi != 0u && mi < arrayLength(&giInAFix)) { let fx = giInAFix[mi]; if (fx == 1u) { mover = false; } giInAHeld = fx == 2u; }
let pxr = min(px + vec2i(1, 0), mx); let pxl = max(px - vec2i(1, 0), vec2i(0)); let pxd = min(px + vec2i(0, 1), mx); let pxu = max(px - vec2i(0, 1), vec2i(0));
let dr = giInADep(pxr); let dl = giInADep(pxl); let ddn = giInADep(pxd); let du = giInADep(pxu);
let ex = select(p - giInAView(vec2f(pxl) + 0.5) * dl, giInAView(vec2f(pxr) + 0.5) * dr - p, abs(dr - d) < abs(dl - d));
let ey = select(p - giInAView(vec2f(pxu) + 0.5) * du, giInAView(vec2f(pxd) + 0.5) * ddn - p, abs(ddn - d) < abs(du - d));
let fw = d * 2.0 * U.up.w * U.res.w;
var ng = cross(ey, ex); let ngl = length(ng); ng = select(n, ng / max(ngl, 1e-30), ngl > 1e-12 && max(length(ex), length(ey)) < fw * 20.0);
if (dot(ng, rd) > 0.0) { ng = -ng; } if (dot(ng, n) < 0.5) { ng = n; }
let R = normalize(reflect(rd, n) + n * 0.05);
var E: vec3f; var G: vec3f; var S: vec3f;
if (mover) {
let cb = giInACube(wp + ng * 0.12); E = giInACubeAt(cb, n); S = giInACubeAt(cb, R);
let lp = vec3f(giInALum(cb.a[0]), giInALum(cb.a[2]), giInALum(cb.a[4])); let ln = vec3f(giInALum(cb.a[1]), giInALum(cb.a[3]), giInALum(cb.a[5]));
G = (lp - ln) / max(dot(lp + ln, vec3f(1.0 / 3.0)), 1e-6) * 1.5; let gl = length(G); if (gl > 1.5) { G *= 1.5 / gl; }
} else {
let s = giInASurf(wp, ng, U.k.z > 0.5); G = s.g;
let g0 = max(1.0 + 0.6667 * dot(G, ng), 0.25);
E = s.E * clamp((1.0 + 0.6667 * dot(G, n)) / g0, 0.4, 2.0);
S = s.E * clamp((1.0 + mix(1.0, 0.6667, A.w) * dot(G, R)) / g0, 0.2, 3.0);
}
let live = U.k.x > 0.5; let rg = clamp(A.w, 0.0, 1.0);
var Lm: giInAL; var keepD = vec3f(0); var ind = E; var share = 0.0;
if (!mover && live) {
var nb = false; for (var i = 0; i < 3; i++) { let bb = U.bnd[i]; if (bb.w > 0.0 && distance(wp, bb.xyz) < bb.w + 1.5) { nb = true; } }
if (nb) { Lm = giInALamps(wp, ng, ng, R, rg, true, false);
let sc = min(1.0, 0.85 * giInALum(E) / max(giInALum(Lm.E), 1e-6)); let Dl = min(Lm.E * sc, E);
ind = E - Dl; keepD = max(Dl - Lm.lost * sc, vec3f(0)); }
}
if (live) { var E2 = giInALive(wp, ng, ind, G, mover) + keepD; if (U.k.x != 1.0) { E2 = max(E + (E2 - E) * U.k.x, min(E2, E * 0.1)); } S *= clamp(giInALum(E2) / max(giInALum(E), 1e-6), 0.0, 2.0); E = E2; }
if (mover) {
Lm = giInALamps(wp, n, ng, R, rg, live, true);
let l0 = giInALum(E); let l1 = giInALum(Lm.E);
if (l1 > 0.0) { share = l1 / (l0 + l1); let ml = length(Lm.M); if (share > 0.15 && ml > 1e-6) { G = Lm.M / ml; } else { share = 0.0; G = (G * l0 + Lm.M / l1 * (1.5 * l1)) / (l0 + l1); } }
E += Lm.E; S += Lm.S;
}
textureStore(o0, gid.xy, vec4f(min(S, vec3f(50)), share));
textureStore(o1, gid.xy, vec4f(min(E, vec3f(50)), min(d, 59000.0)));
textureStore(o2, gid.xy, vec4f(G, giInAOct(n)));
}
`;
export const FILTER = /* wgsl */ `
@group(0) @binding(0) var i0: texture_2d<f32>;
@group(0) @binding(1) var i1: texture_2d<f32>;
@group(0) @binding(2) var i2: texture_2d<f32>;
@group(0) @binding(3) var f0: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var f1: texture_storage_2d<rgba16float, write>;
@group(0) @binding(5) var f2: texture_storage_2d<rgba16float, write>;
@group(0) @binding(6) var<uniform> FU: vec4f;
fn giInAUnOct(f: f32) -> vec3f {
let x = floor(f / 32.0); let e = (vec2f(x, f - x * 32.0) + 0.5) / 32.0 * 2.0 - 1.0; var d = vec3f(e.x, 1.0 - abs(e.x) - abs(e.y), e.y);
let t = max(-d.y, 0.0); d.x += select(t, -t, d.x >= 0.0); d.z += select(t, -t, d.z >= 0.0); return normalize(d);
}
@compute @workgroup_size(8, 8) fn giInAFilter(@builtin(global_invocation_id) gid: vec3u) {
let dim = vec2i(textureDimensions(f0)); let c = vec2i(gid.xy); if (any(c >= dim)) { return; }
let c1 = textureLoad(i1, c, 0); let c2 = textureLoad(i2, c, 0); let c0 = textureLoad(i0, c, 0);
if (c1.w >= 59500.0) { textureStore(f0, c, c0); textureStore(f1, c, c1); textureStore(f2, c, c2); return; }
let n = giInAUnOct(c2.w); let tol = 1.0 / (c1.w * 0.012 * FU.y + 0.01);
var A = vec4f(0); var B = vec3f(0); var C = vec3f(0); var ws = 0.0; let fk = 0.5 * (1.0 + 2.5 * c0.w); //                                      
for (var j = -2; j <= 2; j++) { for (var i = -2; i <= 2; i++) {
let q = clamp(c + vec2i(i, j), vec2i(0), dim - 1); let s1 = textureLoad(i1, q, 0); if (s1.w >= 59500.0) { continue; }
let s2 = textureLoad(i2, q, 0); let dd = (s1.w - c1.w) * tol; let nd = max(dot(giInAUnOct(s2.w), n), 0.0);
let w = exp(-dd * dd) * (nd * nd * nd * nd + 0.02) * exp(-f32(i * i + j * j) * fk) + select(0.0, 1e-4, i == 0 && j == 0);
A += textureLoad(i0, q, 0) * w; B += s1.rgb * w; C += s2.xyz * w; ws += w;
} }
textureStore(f0, c, A / ws); textureStore(f1, c, vec4f(B / ws, c1.w)); textureStore(f2, c, vec4f(C / ws, c2.w));
}
`;
export const SHADE = `if (ltF.rig[0].x > 0.5) {
let giInAg = V; let giInA0 = max(1.0 + 0.6667 * dot(giInAg, nLow), 0.3); let giInAs = clamp(Rc.w, 0.0, 1.0);
let giInAl = clamp((max(dot(giInAg, n), 0.0) + 0.08) / (max(dot(giInAg, nLow), 0.0) + 0.08), 0.25, 2.2);
Ei *= mix(clamp((1.0 + 0.6667 * dot(giInAg, n)) / giInA0, 0.5, 1.8), 1.0 + giInAs * (giInAl - 1.0), step(0.01, giInAs));
let giInAR = normalize(reflect(rd, n) + n * 0.05); let giInAR0 = normalize(reflect(rd, nLow) + nLow * 0.05); let giInAk = mix(1.0, 0.6667, rough);
env = Rc.rgb * clamp(max(1.0 + giInAk * dot(giInAg, giInAR), 0.1) / max(1.0 + giInAk * dot(giInAg, giInAR0), 0.3), 0.5, 1.8);
env = giEnv(wp, giInAR, rough, env);
} else `;
