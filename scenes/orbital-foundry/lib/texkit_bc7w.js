export default `
struct U { bw: u32, bh: u32, stride: u32, z0: u32, w: u32, h: u32, st: u32, flags: u32, step: u32, off: u32, bad: f32, skip: f32 };
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var<storage, read_write> dst: array<vec4u>;
@group(0) @binding(2) var<uniform> u: U;
@group(0) @binding(3) var<storage, read_write> stat: array<atomic<u32>>;
var<private> P: array<vec4f, 16>;
var<private> O: vec4u;
var<private> E: vec4f;
var<private> MX: f32;
fn put(at: u32, n: u32, v: u32) {
let i = at >> 5u; let s = at & 31u;
O[i] |= v << s;
if (s + n > 32u) { O[i + 1u] |= v >> (32u - s); }
}
fn wt(i: u32, n: u32) -> f32 {
if (n == 15u) { return floor((f32(i) * 64.0 + 7.5) / 15.0); }
if (n == 7u) { return floor((f32(i) * 64.0 + 3.5) / 7.0); }
return floor((f32(i) * 64.0 + 1.5) / 3.0);
}
fn mixw(a: vec4f, b: vec4f, w: f32) -> vec4f { return floor(((64.0 - w) * a + w * b + 32.0) / 64.0); }
fn axis(mean: vec4f, m: vec4f, seed: vec4f) -> vec4f {
var c0 = vec4f(); var c1 = vec4f(); var c2 = vec4f(); var c3 = vec4f();
for (var i = 0; i < 16; i++) { let d = (P[i] - mean) * m; c0 += d * d.x; c1 += d * d.y; c2 += d * d.z; c3 += d * d.w; }
var a = seed * m + 0.01 * m;
for (var k = 0; k < 4; k++) {
a = vec4f(dot(c0, a), dot(c1, a), dot(c2, a), dot(c3, a));
let l = max(max(abs(a.x), abs(a.y)), max(abs(a.z), abs(a.w)));
if (l < 1e-6) { return seed * m; }
a /= l;
}
return a;
}
struct Ends { a: vec4f, b: vec4f };
fn ends(mean: vec4f, ax: vec4f) -> Ends {
let l2 = dot(ax, ax);
if (l2 < 1e-6) { return Ends(mean, mean); }
var lo = 1e9; var hi = -1e9;
for (var i = 0; i < 16; i++) { let t = dot(P[i] - mean, ax); lo = min(lo, t); hi = max(hi, t); }
return Ends(clamp(mean + ax * (lo / l2), vec4f(), vec4f(255.0)), clamp(mean + ax * (hi / l2), vec4f(), vec4f(255.0)));
}
fn refit(e: Ends, m: vec4f, n: f32) -> Ends {
let d = (e.b - e.a) * m; let l2 = dot(d, d);
if (l2 < 1.0) { return e; }
var aa = 0.0; var bb = 0.0; var ab = 0.0; var ax = vec4f(); var bx = vec4f();
for (var i = 0; i < 16; i++) {
let t = clamp(round(dot((P[i] - e.a) * m, d) / l2 * n), 0.0, n) / n; let s = 1.0 - t;
aa += s * s; bb += t * t; ab += s * t; ax += s * P[i]; bx += t * P[i];
}
let det = aa * bb - ab * ab;
if (det < 1e-3) { return e; }
return Ends(clamp((bb * ax - ab * bx) / det, vec4f(), vec4f(255.0)), clamp((aa * bx - ab * ax) / det, vec4f(), vec4f(255.0)));
}
fn q6(e: vec4f) -> vec4f {
let a = clamp(round(e * 0.5), vec4f(), vec4f(127.0)) * 2.0;
let b = clamp(round((e - 1.0) * 0.5), vec4f(), vec4f(127.0)) * 2.0 + 1.0;
let da = a - e; let db = b - e;
return select(a, b, dot(db, db) < dot(da, da));
}
fn idxOf(p: vec4f, a: vec4f, d: vec4f, k: f32, n: f32) -> u32 { return u32(clamp(round(dot(p - a, d) * k), 0.0, n)); }
var<private> I: array<u32, 16>;
var<private> J: array<u32, 16>;
fn err6(a: vec4f, b: vec4f) -> vec4f {
let d = b - a; let k = 15.0 / max(dot(d, d), 1e-3);
var s = vec4f(); MX = 0.0;
for (var i = 0; i < 16; i++) { let x = idxOf(P[i], a, d, k, 15.0); I[i] = x; let r = abs(mixw(a, b, wt(x, 15u)) - P[i]); s += r * r; MX = max(MX, max(max(r.x, r.y), max(r.z, r.w))); }
return s;
}
fn pack6(a0: vec4f, b0: vec4f) {
var a = vec4u(a0); var b = vec4u(b0); var f = 0u;
if (I[0] > 7u) { let t = a; a = b; b = t; f = 15u; }
O = vec4u(64u, 0u, 0u, 0u);
for (var c = 0u; c < 4u; c++) { put(7u + c * 14u, 7u, a[c] >> 1u); put(14u + c * 14u, 7u, b[c] >> 1u); }
put(63u, 1u, a.x & 1u); put(64u, 1u, b.x & 1u);
put(65u, 3u, I[0] ^ f);
for (var i = 1u; i < 16u; i++) { put(64u + 4u * i, 4u, I[i] ^ f); }
}
fn ex(q: vec4f, bits: f32) -> vec4f { let s = exp2(8.0 - bits); return q * s + floor(q * s / exp2(bits)); }
fn qn(e: vec4f, bits: f32) -> vec4f { return clamp(round(e * (exp2(bits) - 1.0) / 255.0), vec4f(), vec4f(exp2(bits) - 1.0)); }
fn rot(v: vec4f, r: u32) -> vec4f {
switch r { case 1u: { return v.wyzx; } case 2u: { return v.xwzy; } case 3u: { return v.xywz; } default: { return v; } }
}
struct Sep { mode: u32, r: u32, im: u32, a: vec4f, b: vec4f, err: f32, e4: vec4f, mx: f32 };
var<private> S: Sep;
fn trySep(mode: u32, r: u32, im: u32, ce: Ends, lo: f32, hi: f32, keep: bool) {
let cb = select(7.0, 5.0, mode == 4u); let abits = select(8.0, 6.0, mode == 4u);
let nc = select(3u, 7u, im == 1u); let na = select(3u, 7u, mode == 4u && im == 0u);
let m3 = vec4f(1.0, 1.0, 1.0, 0.0);
let ca = ex(qn(ce.a, cb), cb) * m3; let cz = ex(qn(ce.b, cb), cb) * m3;
var aa = ex(qn(vec4f(lo), abits), abits).x; var az = ex(qn(vec4f(hi), abits), abits).x;
let d = cz - ca; let k = f32(nc) / max(dot(d, d), 1e-3);
let da = az - aa; let ka = f32(na) / select(da, 1.0, abs(da) < 0.5);
var s = vec4f(); var mx = 0.0;
for (var i = 0; i < 16; i++) {
let p = rot(P[i], r);
let x = idxOf(p, ca, d, k, f32(nc));
let y = u32(clamp(round((p.w - aa) * ka), 0.0, f32(na)));
if (keep) { I[i] = x; J[i] = y; }
let o = vec4f(mixw(ca, cz, wt(x, nc)).xyz, mixw(vec4f(aa), vec4f(az), wt(y, na)).x);
let q = abs(o - p); s += q * q; mx = max(mx, max(max(q.x, q.y), max(q.z, q.w)));
}
let t = dot(s, vec4f(1.0));
if (!keep && t < S.err) { S = Sep(mode, r, im, ce.a, ce.b, t, rot(s, r), mx); }
}
fn packSep(lo: f32, hi: f32) {
let m4 = S.mode == 4u;
let cb = select(7.0, 5.0, m4); let abits = select(8.0, 6.0, m4);
var a = vec4u(qn(S.a, cb)); var b = vec4u(qn(S.b, cb));
a.w = u32(qn(vec4f(lo), abits).x); b.w = u32(qn(vec4f(hi), abits).x);
let nc = select(3u, 7u, S.im == 1u); let na = select(3u, 7u, m4 && S.im == 0u);
var f = 0u; var g = 0u;
if (I[0] > (nc >> 1u)) { let t = a.xyz; a = vec4u(b.xyz, a.w); b = vec4u(t, b.w); f = nc; }
if (J[0] > (na >> 1u)) { let t = a.w; a.w = b.w; b.w = t; g = na; }
if (m4) {
O = vec4u(16u | (S.r << 5u) | (S.im << 7u), 0u, 0u, 0u);
for (var c = 0u; c < 3u; c++) { put(8u + c * 10u, 5u, a[c]); put(13u + c * 10u, 5u, b[c]); }
put(38u, 6u, a.w); put(44u, 6u, b.w);
for (var i = 0u; i < 16u; i++) {
let x = I[i] ^ f; let y = J[i] ^ g;
let v2 = select(x, y, S.im == 1u); let v3 = select(y, x, S.im == 1u);
if (i == 0u) { put(50u, 1u, v2); put(81u, 2u, v3); } else { put(49u + 2u * i, 2u, v2); put(80u + 3u * i, 3u, v3); }
}
} else {
O = vec4u(32u | (S.r << 6u), 0u, 0u, 0u);
for (var c = 0u; c < 3u; c++) { put(8u + c * 14u, 7u, a[c]); put(15u + c * 14u, 7u, b[c]); }
put(50u, 8u, a.w); put(58u, 8u, b.w);
put(66u, 1u, I[0] ^ f); put(97u, 1u, J[0] ^ g);
for (var i = 1u; i < 16u; i++) { put(65u + 2u * i, 2u, I[i] ^ f); put(96u + 2u * i, 2u, J[i] ^ g); }
}
}
fn mask(r: u32) -> vec4f { return rot(vec4f(1.0, 1.0, 1.0, 0.0), r); }
var<workgroup> W: array<atomic<u32>, 16>;
fn acc(i: u32, v: u32) { atomicAdd(&stat[u.st + i], v & 0xffffu); atomicAdd(&stat[u.st + i + 1u], v >> 16u); }
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) li: u32) {
if (li < 16u) { atomicStore(&W[li], 0u); }
workgroupBarrier();
let bx = g.x * u.step + (g.y * 7u + g.z * 3u) % u.step; let by = g.y * u.step;
if (bx < u.bw && by < u.bh) {
var mean = vec4f(); var lo = vec4f(255.0); var hi = vec4f();
for (var i = 0u; i < 16u; i++) {
let c = min(vec2u(bx * 4u + (i & 3u), by * 4u + (i >> 2u)), vec2u(u.w - 1u, u.h - 1u));
let p = round(textureLoad(src, c, g.z, 0) * 255.0);
P[i] = p; mean += p; lo = min(lo, p); hi = max(hi, p);
}
mean /= 16.0;
let one = vec4f(1.0);
var e4 = vec4f(); var mx = 0.0;
let span = hi - lo;
if (all(span == vec4f())) {
let a = q6(lo); e4 = err6(a, a); mx = MX; pack6(a, a);
} else {
let ax = axis(mean, one, span);
var e = ends(mean, ax);
e = refit(e, one, 15.0);
var a = q6(e.a); var b = q6(e.b);
e4 = err6(a, b); mx = MX;
let t6 = dot(e4, one);
S.err = t6; S.mode = 6u;
if ((u.flags & 1u) != 0u && t6 > u.skip) {
for (var r = 0u; r < 4u; r++) {
let m = mask(r);
let rl = rot(lo, r).w; let rh = rot(hi, r).w;
var ce = ends(mean, axis(mean, m, span));
ce = refit(ce, m, 3.0);
let rc = Ends(rot(ce.a, r), rot(ce.b, r));
trySep(5u, r, 0u, rc, rl, rh, false);
if ((u.flags & 2u) != 0u) { trySep(4u, r, 0u, rc, rl, rh, false); trySep(4u, r, 1u, rc, rl, rh, false); }
}
}
if (S.mode == 6u) { pack6(a, b); }
else {
let rl = rot(lo, S.r).w; let rh = rot(hi, S.r).w;
trySep(S.mode, S.r, S.im, Ends(S.a, S.b), rl, rh, true);
packSep(rl, rh); e4 = S.e4; mx = S.mx;
}
var v = vec4f();
for (var i = 0; i < 16; i++) { let d = P[i] - mean; v += d * d; }
atomicAdd(&W[4], 1u);
atomicAdd(&W[5], u32(dot(v, one) / 64.0));
}
if ((u.flags & 4u) == 0u) { dst[u.off + (g.z * u.bh + by) * u.stride + bx] = O; }
let tot = dot(e4, one);
if (tot > 0.0) {
atomicAdd(&W[0], u32(e4.x)); atomicAdd(&W[1], u32(e4.y)); atomicAdd(&W[2], u32(e4.z)); atomicAdd(&W[3], u32(e4.w));
if (tot > u.bad) { atomicAdd(&W[6], 1u); }
atomicMax(&W[7], u32(mx));
}
atomicAdd(&W[8], 1u);
atomicAdd(&W[9], u32(dot(mean, one)));
}
workgroupBarrier();
if (li < 4u) { acc(li * 2u, atomicLoad(&W[li])); }
if (li == 4u) { atomicAdd(&stat[u.st + 8u], atomicLoad(&W[4])); acc(9u, atomicLoad(&W[5])); }
if (li == 5u) { atomicAdd(&stat[u.st + 11u], atomicLoad(&W[6])); atomicMax(&stat[u.st + 12u], atomicLoad(&W[7])); atomicAdd(&stat[u.st + 13u], atomicLoad(&W[8])); acc(14u, atomicLoad(&W[9])); }
}
`;
