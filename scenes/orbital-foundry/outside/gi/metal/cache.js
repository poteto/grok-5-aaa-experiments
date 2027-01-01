export const OWN_ENV = /* wgsl */ `
fn gmLoc(d: vec3f) -> vec3f { return vec3f(dot(d, gmData[0].xyz), dot(d, gmData[1].xyz), dot(d, gmData[2].xyz)); }
struct GmS { b: vec3f, open: f32, sky: vec3f, w: f32 }
fn gmSec(d: vec3f, n: vec3f, t: vec3f) -> array<vec4f, 2> {
let l = vec3f(d.x, max(dot(d, n), 0.0), dot(d, t)); let y = l.y * 0.514 - 0.5;
var a = max(vec4f(l.y - 0.5, y + l.x * 0.857, y - l.x * 0.857, y + l.z * 0.857), vec4f(0)); var b = max(y - l.z * 0.857, 0.0);
a = a * a + 0.002; b = b * b + 0.002; let s = dot(a, vec4f(1)) + b;
return array<vec4f, 2>(a / s, vec4f(b / s));
}
fn gmSurf(p: vec3f, d: vec3f, e: vec3f) -> GmS {
var o: GmS; o.open = 1.0;
let S0 = gmData[3]; let S1 = gmData[4];
let n = vec3f(0, normalize(p.yz + vec2f(1e-5, 0))); let t = vec3f(0, -n.z, n.y);
let f = (vec2f(p.x, atan2(p.z, p.y) * gmData[0].w) - S0.xy) / S0.z - 0.5;
let m = min(min(f.x, f.y), min(S1.x - 1.0 - f.x, S1.y - 1.0 - f.y));
if (m <= 0.0) { return o; }
o.w = saturate(m / 8.0);
let i = vec2i(floor(f)); let u = f - floor(f); let W = i32(S1.x);
var wa = gmSec(d, n, t); var wb = gmSec(e, n, t);
var acc = vec4f(0); var op = 0.0;
for (var k = 0; k < 4; k++) {
let c = vec2i(k & 1, k >> 1u); let bw = mix(1.0 - u.x, u.x, f32(c.x)) * mix(1.0 - u.y, u.y, f32(c.y));
let q = 20 + ((i.y + c.y) * W + i.x + c.x) * 3; let v = gmData[q + 1]; let v4 = gmData[q + 2].x;
acc += gmData[q] * bw; op += (dot(v, wa[0]) + v4 * wa[1].x + dot(v, wb[0]) + v4 * wb[1].x) * 0.5 * bw;
}
o.b = acc.rgb; o.sky = gmData[14].rgb * acc.a; o.open = op; return o;
}
fn gmVol(p: vec3f, d: vec3f) -> GmS {
var o: GmS; let l = gmLoc(d); let w3 = l * l;
let ax = vec3i(select(1, 0, l.x > 0.0), select(3, 2, l.y > 0.0), select(5, 4, l.z > 0.0));
let far = gmData[8 + ax.x].rgb * w3.x + gmData[8 + ax.y].rgb * w3.y + gmData[8 + ax.z].rgb * w3.z;
let N = vec3i(gmData[6].xyz); let f = (gmLoc(p) - gmData[5].xyz) / gmData[4].z;
let e3 = min(f, vec3f(N - 1) - f); let e = min(e3.x, min(e3.y, e3.z));
o.w = saturate(e / 2.0); o.open = 1.0; o.sky = far;
if (o.w <= 0.0) { return o; }
let i = clamp(vec3i(floor(f)), vec3i(0), N - 2); let u = saturate(f - vec3f(i)); let base = i32(gmData[14].w);
var acc = vec3f(0);
for (var k = 0; k < 8; k++) {
let c = vec3i(k & 1, (k >> 1u) & 1, k >> 2u); let t = mix(1.0 - u, u, vec3f(c));
let j = i + c; let q = base + ((j.z * N.y + j.y) * N.x + j.x) * 6;
acc += (gmData[q + ax.x].xyz * w3.x + gmData[q + ax.y].xyz * w3.y + gmData[q + ax.z].xyz * w3.z) * (t.x * t.y * t.z);
}
o.b = gmData[19].rgb * acc.x * o.w; o.open = mix(1.0, acc.z, o.w); o.sky = mix(far, gmData[14].rgb * acc.y, o.w); return o;
}
fn gmLook(p: vec3f, d: vec3f, e: vec3f) -> GmS {
var R = gmData[0].w;
if (p.x > 12.0) { let f = clamp((p.x - 12.0) / 0.4, 0.0, 14.99); let i = i32(f); R = mix(gmData[15 + i / 4][i % 4], gmData[15 + (i + 1) / 4][(i + 1) % 4], f - f32(i)); }
let k = 1.0 - smoothstep(0.08, 0.2, abs(length(p.yz) - R));
var s: GmS; if (k > 0.0) { s = gmSurf(p, d, e); }
let m = s.w * k; if (m > 0.999) { return s; }
var v = gmVol(p, d); v.b = mix(v.b, s.b, m); v.open = mix(v.open, s.open, m); v.sky = mix(v.sky, s.sky, m); return v;
}
`;

export const OWN_CREW = /* wgsl */ `
fn gmOut(j: i32, c: vec3f, n: vec3f) -> vec3f {
let C = giCrewData[j + 2]; let ph = acos(clamp(dot(n, giCrewData[0].yzw), -1.0, 1.0));
let lam = (sin(ph) + (3.14159265 - ph) * cos(ph)) * 0.2122;
let E = mix(giCrewData[j + 4].rgb, giCrewData[j + 3].rgb, saturate(0.5 + 0.7 * dot(n, vec3f(0, normalize(c.yz)))));
return C.rgb * (giCrewData[1].rgb * (lam * C.w) + E);
}
//                                                      
fn gmNear(a: vec3f, ba: vec3f, bb: f32, p: vec3f, d: vec3f) -> vec3f {
let oa = p - a; let bd = dot(ba, d); let bo = dot(ba, oa);
let t = max((bd * bo - dot(d, oa) * bb) / max(bb - bd * bd, 1e-6), 0.0);
return a + ba * saturate((bo + t * bd) / bb);
}
struct GmM { col: vec3f, cov: f32, add: vec3f, thru: f32, shd: f32 }
//                                                                                           
fn gmMovers(p: vec3f, n: vec3f, d: vec3f, w: f32, sp: f32) -> GmM {
let H = giCrewData[0]; let L = H.yzw; let reach = giCrewData[1].w;
var o: GmM; o.thru = 1.0; var T = 1.0; var ws = 0.0;
for (var g = 0; g < min(i32(H.x), 6); g++) {
let B = giCrewData[2 + g * 2]; let oc = B.xyz - p;
let tc = clamp(dot(oc, d), 0.0, reach); let ts = clamp(dot(oc, L), 0.0, 2.5);
let inC = length(oc - d * tc) <= B.w + tc * w * 1.8; let inS = length(oc - L * ts) <= B.w + 0.2; let inH = length(oc) <= B.w + 1.6 * sp;
if (!(inC || inS || inH)) { continue; }
let G = giCrewData[3 + g * 2]; var occ = 0.0; var e = vec3f(0);
for (var i = 0; i < min(i32(G.y), 12); i++) {
let j = 16 + (i32(G.x) + i) * 5; let A = giCrewData[j]; let Bp = giCrewData[j + 1]; let ba = Bp.xyz - A.xyz; let bb = max(dot(ba, ba), 1e-6);
if (inC) {
let c = gmNear(A.xyz, ba, bb, p, d); let t = dot(c - p, d);
if (t > 0.01 && t <= reach) {
let off = p + d * t - c; let g2 = dot(off, off); let ww = t * w + 0.01; let s2 = A.w * A.w; let k2 = s2 + ww * ww;
let cov = min(1.0, 1.35 * s2 / k2) * exp(-g2 / k2) * (1.0 - smoothstep(reach * 0.7, reach, t));
if (cov >= 0.003) { let wt = cov / (0.3 + t); o.col += gmOut(j, c, normalize(off / max(sqrt(g2), A.w) * 0.8 - d)) * wt; ws += wt; T *= 1.0 - min(cov, 0.97); }
}
}
if (inS) {
let c = gmNear(A.xyz, ba, bb, p, L) - p; let t = max(dot(c, L), 0.0); let sw = 0.02 + t * 0.1; let r = A.w * 0.9;
if (t > 0.01) { o.shd = max(o.shd, (1.0 - smoothstep(r - sw, r + sw, length(L * t - c))) * (1.0 - smoothstep(1.5, 2.5, t))); }
}
if (inH) {
let c = A.xyz + ba * mix(saturate(dot(p - A.xyz, ba) / bb), 0.5, 0.3);
let v = c - p; let d0 = max(length(v), 1e-3); let l = v / d0;
let q = A.w / max(d0, A.w); let cw = saturate((dot(n, l) + q) / (1.0 + q));
let f = min(q * q * (1.0 + 0.5 * min(Bp.w / (2.0 * A.w), 3.0)), 0.9) * cw * cw * (1.0 - smoothstep(0.9 * sp, 1.6 * sp, d0));
if (f >= 0.002) { e += gmOut(j, c, -l) * f; occ += f; }
}
}
let k = min(occ, 0.85) / max(occ, 1e-5);
o.add += e * k * o.thru; o.thru *= 1.0 - occ * k;
}
o.col /= max(ws, 1e-5); o.cov = 1.0 - T;
return o;
}
`;
