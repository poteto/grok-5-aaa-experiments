export const DERIVE = /* wgsl */ `
struct P { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f };
//
//
@group(0) @binding(0) var<uniform> p: P;
@group(0) @binding(1) var tH: texture_2d<f32>;
@group(0) @binding(2) var tX: texture_2d<f32>;
@group(0) @binding(3) var tO: texture_2d_array<f32>;
@group(0) @binding(4) var sm: sampler;
@group(0) @binding(5) var sc: sampler;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(q * 2.0 - 1.0, 0.0, 1.0); }
fn hraw(uv: vec2f) -> f32 { if (p.a.y > 0.5) { return textureSampleLevel(tH, sm, uv, 0.0).r; } return textureSampleLevel(tH, sc, uv, 0.0).r; }
fn hmm(uv: vec2f) -> f32 { return mix(p.a.z, p.a.w, hraw(uv)) * p.e.x; }
fn old(uv: vec2f, k: u32, lod: f32) -> vec4f {
  var l = u32(p.d.x); var q = uv;
  if (p.d.y > 0.5) { let c = clamp(uv, vec2f(0.0), vec2f(0.9999)); let s = min(floor(c * 2.0), vec2f(1.0)); l += u32(s.x) + 2u * u32(s.y); q = (c * 2.0 - s) * 0.9375 + 0.03125; }
  return textureSampleLevel(tO, sm, q, l * 2u + k, lod);
}
fn uvOf(fc: vec2f) -> vec2f { if (p.d.y > 0.5) { return ((fc - 16.0) / 480.0 + p.d.zw) * 0.5; } return fc / 512.0; }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = uvOf(fc.xy);
  if (p.e.y > 0.5) { //
    var x = vec4f(0.5); if (p.a.y > 0.5) { x = textureSampleLevel(tX, sm, uv, 0.0); } else { x = textureSampleLevel(tX, sc, uv, 0.0); }
    if (p.e.y > 2.5) { return vec4f(x.rgb, 1.0); }
    if (p.e.y > 1.5) { let o = old(uv, 0u, 0.0); return vec4f(o.xyz, clamp(o.w + (x.y - 0.502) * 2.0 * min(p.e.x, 1.0), 0.0, 1.0)); }
    let o = old(uv, 1u, 0.0); return vec4f(o.xyz, 0.5 + (x.x - 0.502) * min(p.e.x, 1.5));
  }
  let n = p.a.x; let tx = 1.0 / n; let mm = p.b.xy;
  let h0 = hmm(uv);
  let dx = (hmm(uv + vec2f(tx, 0.0)) - hmm(uv - vec2f(tx, 0.0))) / (2.0 * mm.x) * p.b.z;
  let dy = (hmm(uv + vec2f(0.0, tx)) - hmm(uv - vec2f(0.0, tx))) / (2.0 * mm.y) * p.b.z;
  var nn = normalize(vec3f(-dx, -dy, 1.0)).xy;
  if (p.c.x > 0.0) { let f = old(uv, 0u, 0.0).xy - old(uv, 0u, p.c.z).xy; nn += f * 2.0 * p.c.x; }
  let m = length(nn); if (m > 0.95) { nn *= 0.95 / m; }
  //
  let size = mm * n; var acc = 0.0;
  for (var d = 0; d < 8; d++) { let an = f32(d) * 0.7854 + 0.3; let dir = vec2f(cos(an), sin(an)); var t = 0.0;
    for (var s = 0; s < 8; s++) { let f = (f32(s) + 1.0) / 8.0; let r = max(p.c.y * f * f, mm.x); t = max(t, (hmm(uv + dir * r / size) - h0) / r); }
    acc += t / sqrt(1.0 + t * t); }
  let ao = 1.0 - acc / 8.0;
  let cav = clamp((1.0 - p.b.w * (1.0 - ao)) * p.c.w, 0.0, 1.0);
  return vec4f(nn * 0.5 + 0.5, cav, hraw(uv));
}`;

export const MIP = `
@group(0) @binding(0) var t: texture_2d<f32>; @group(0) @binding(1) var s: sampler;
struct O { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> O {
  let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return O(vec4f(q * 2.0 - 1.0, 0.0, 1.0), vec2f(q.x, 1.0 - q.y));
}
@fragment fn fs(i: O) -> @location(0) vec4f { return textureSampleLevel(t, s, i.uv, 0.0); }
`;

export const TESS = /* wgsl */ `
struct J { first: u32, count: u32, L: u32, mode: u32, gain: f32, shadow: f32, pad0: f32, pad1: f32 };
@group(0) @binding(0) var<uniform> j: J;
@group(0) @binding(1) var<storage, read> SV: array<u32>;
@group(0) @binding(2) var<storage, read> TR: array<vec4u>;
@group(0) @binding(3) var<storage, read> JB: array<vec4u>;
@group(0) @binding(4) var<storage, read> HM: array<f32>;
@group(0) @binding(5) var<storage, read> SF: array<vec4f>; //
@group(0) @binding(6) var<storage, read_write> OV: array<u32>;
@group(0) @binding(7) var<storage, read_write> OI: array<u32>;
const SW = 22u; const GW = 14u;
fn octD(e: vec2f) -> vec3f { var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); let t = max(-n.z, 0.0); n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0); return normalize(n); }
fn octE(n: vec3f) -> vec2f { var p = n.xy / (abs(n.x) + abs(n.y) + abs(n.z)); if (n.z < 0.0) { p = (1.0 - abs(p.yx)) * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0)); } return p; }
fn f(i: u32) -> f32 { return bitcast<f32>(SV[i]); }
fn rgb9(v: u32) -> vec3f { let e = exp2(f32(i32(v >> 27u) - 24)); return vec3f(f32(v & 511u), f32((v >> 9u) & 511u), f32((v >> 18u) & 511u)) * e; }
fn enc9(c0: vec3f) -> u32 { let c = clamp(c0, vec3f(0.0), vec3f(65000.0)); let m = max(c.r, max(c.g, c.b)); var e = max(-16.0, floor(log2(max(m, 1e-9)))) + 16.0; var d = exp2(e - 24.0);
  if (floor(m / d + 0.5) >= 512.0) { d *= 2.0; e += 1.0; } let q = vec3u(floor(c / d + 0.5)); return q.x | (q.y << 9u) | (q.z << 18u) | (u32(e) << 27u); }

fn hs(s: vec4f, uv: vec2f) -> f32 {
  let n = i32(s.y); let o = i32(s.x); var q = uv * s.y - 0.5;
  if (s.z < 0.5) { q = clamp(q, vec2f(0.0), vec2f(s.y - 1.0)); }
  let fl = floor(q); let w = q - fl; var a = vec2i(fl); var b = a + 1;
  if (s.z > 0.5) { a = ((a % n) + n) % n; b = ((b % n) + n) % n; } else { b = min(b, vec2i(n - 1)); }
  return mix(mix(HM[o + a.y * n + a.x], HM[o + a.y * n + b.x], w.x), mix(HM[o + b.y * n + a.x], HM[o + b.y * n + b.x], w.x), w.y);
}
struct C { p: vec3f, d: vec3f, uv: vec2f, wt: f32, dv: f32, rd: f32, lv: f32, sh: f32 };
fn corner(i: u32, cl: f32) -> C { let o = i * SW; var c: C; c.p = vec3f(f(o), f(o + 1u), f(o + 2u)); c.uv = vec2f(f(o + 4u), f(o + 5u));
  c.d = octD(unpack2x16snorm(SV[o + 14u])); let w = unpack2x16float(SV[o + 15u]); c.wt = w.x; c.dv = w.y; let e = SV[o + 16u];
  c.rd = f32(e & 255u) / 255.0; c.lv = min(cl, f32((e >> 8u) & 255u)); c.sh = 0.0; if ((e & 131072u) != 0u) { c.sh = w.y; c.dv = 0.0; } return c; }
var<private> A: C; var<private> B: C; var<private> Cc: C; var<private> FL: u32; var<private> S0: vec4f;
fn full(b: vec3f) -> vec3f {
  let p = A.p * b.x + B.p * b.y + Cc.p * b.z;
  let d = normalize(A.d * b.x + B.d * b.y + Cc.d * b.z + 1e-9);
  var h = (A.wt * b.x + B.wt * b.y + Cc.wt * b.z) * hs(S0, A.uv * b.x + B.uv * b.y + Cc.uv * b.z);
  if (FL != 0u) { var k = 1.0;
    if ((FL & 1u) != 0u) { k = min(k, b.z); } if ((FL & 2u) != 0u) { k = min(k, b.x); } if ((FL & 4u) != 0u) { k = min(k, b.y); }
    if ((FL & 8u) != 0u) { k = min(k, 1.0 - b.x); } if ((FL & 16u) != 0u) { k = min(k, 1.0 - b.y); } if ((FL & 32u) != 0u) { k = min(k, 1.0 - b.z); }
    k = smoothstep(0.0, 1.0, k * 2.5); h = mix(A.dv * b.x + B.dv * b.y + Cc.dv * b.z, h, k); }
  let rd = A.rd * b.x + B.rd * b.y + Cc.rd * b.z;
  let r = -(A.d * (dot(p - A.p, A.d) * b.x) + B.d * (dot(p - B.p, B.d) * b.y) + Cc.d * (dot(p - Cc.p, Cc.d) * b.z)) * rd;
  return p + r + d * (h * j.gain) + A.d * (A.sh * b.x) + B.d * (B.sh * b.y) + Cc.d * (Cc.sh * b.z);
}
fn bary(i: i32, jj: i32, N: i32) -> vec3f { let b1 = f32(i) / f32(N); let b2 = f32(jj) / f32(N); return vec3f(1.0 - b1 - b2, b1, b2); }
fn levOf(i: i32, jj: i32, N: i32) -> vec2i { var s = N; var l = 0; for (var q = 0; q < 4; q++) { if (s > 1 && ((i % s) != 0 || (jj % s) != 0)) { s = s / 2; l++; } } return vec2i(l, s); }
fn par(i: i32, jj: i32, s: i32, w: i32) -> vec2i { let oi = (i / s) & 1; let oj = (jj / s) & 1; let g = select(s, -s, w == 1);
  if (oi == 1 && oj == 0) { return vec2i(i - g, jj); } if (oi == 0) { return vec2i(i, jj - g); } return vec2i(i + g, jj - g); }
fn lvf(b: vec3f) -> f32 { return A.lv * b.x + B.lv * b.y + Cc.lv * b.z; }
fn at0(g: vec2i, N: i32) -> vec3f { //
  let b = bary(g.x, g.y, N); let ls = levOf(g.x, g.y, N); let lv = lvf(b); let P = full(b);
  if (ls.x == 0) { return mix(A.p * b.x + B.p * b.y + Cc.p * b.z, P, clamp(lv, 0.0, 1.0)); }
  let m = clamp(lv - f32(ls.x - 1), 0.0, 1.0); if (m >= 1.0) { return P; }
  let q0 = par(g.x, g.y, ls.y, 0); let q1 = par(g.x, g.y, ls.y, 1);
  return mix(0.5 * (full(bary(q0.x, q0.y, N)) + full(bary(q1.x, q1.y, N))), P, m); }
fn at(g: vec2i, N: i32) -> vec3f {
  let b = bary(g.x, g.y, N); let ls = levOf(g.x, g.y, N); let lv = lvf(b);
  if (ls.x == 0) { return at0(g, N); }
  let m = clamp(lv - f32(ls.x - 1), 0.0, 1.0); if (m >= 1.0) { return full(b); }
  let mid = 0.5 * (at0(par(g.x, g.y, ls.y, 0), N) + at0(par(g.x, g.y, ls.y, 1), N));
  if (m <= 0.0) { return mid; } return mix(mid, full(b), m); }
fn vid(i: i32, jj: i32, N: i32) -> u32 { return u32(jj * (N + 1) - (jj * (jj - 1)) / 2 + i); }

@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u, @builtin(num_workgroups) nw: vec3u) {
  let N = 1 << j.L; let nvT = u32(((N + 1) * (N + 2)) / 2);
  let id = gid.x + gid.y * nw.x * 64u; let jb = id / nvT; if (jb >= j.count) { return; }
  let k = i32(id % nvT); let job = JB[j.first + jb]; let t = TR[job.x & 0xffffffu]; let cl = bitcast<f32>(job.w);
  A = corner(t.x, cl); B = corner(t.y, cl); Cc = corner(t.z, cl); FL = t.w & 63u; let slot = (t.w >> 8u) & 255u; S0 = SF[slot * 2u]; let S1 = SF[slot * 2u + 1u];
  var row = 0; var rem = k; for (var q = 0; q < 9; q++) { if (rem > N - row) { rem -= N - row + 1; row++; } }
  let g = vec2i(rem, row); let b = bary(g.x, g.y, N);
  let P = at(g, N);
  let oa = t.x * SW; let ob = t.y * SW; let oc = t.z * SW; let o = (job.y + u32(k)) * GW;
  OV[o] = bitcast<u32>(P.x); OV[o + 1u] = bitcast<u32>(P.y); OV[o + 2u] = bitcast<u32>(P.z);
  var n = normalize(octD(unpack2x16snorm(SV[oa + 3u])) * b.x + octD(unpack2x16snorm(SV[ob + 3u])) * b.y + octD(unpack2x16snorm(SV[oc + 3u])) * b.z + 1e-9);
  //
  let rs = (SV[oa + 16u] & 131072u) != 0u; let rk = select(0.0, clamp(lvf(b), 0.0, 1.0), rs);
  if (rs) { n = normalize(mix(n, normalize(octD(unpack2x16snorm(SV[oa + 17u])) * b.x + octD(unpack2x16snorm(SV[ob + 17u])) * b.y + octD(unpack2x16snorm(SV[oc + 17u])) * b.z + 1e-9), rk) + 1e-9); }
  let uv = A.uv * b.x + B.uv * b.y + Cc.uv * b.z;
  OV[o + 4u] = bitcast<u32>(uv.x); OV[o + 5u] = bitcast<u32>(uv.y);
  var col = unpack4x8unorm(SV[oa + 6u]) * b.x + unpack4x8unorm(SV[ob + 6u]) * b.y + unpack4x8unorm(SV[oc + 6u]) * b.z;
  if (rs) { col = mix(col, unpack4x8unorm(SV[oa + 18u]) * b.x + unpack4x8unorm(SV[ob + 18u]) * b.y + unpack4x8unorm(SV[oc + 18u]) * b.z, rk); }
  OV[o + 6u] = (pack4x8unorm(col) & 0xffffffu) | (SV[oa + 6u] & 0xff000000u);
  OV[o + 7u] = pack4x8unorm(unpack4x8unorm(SV[oa + 7u]) * b.x + unpack4x8unorm(SV[ob + 7u]) * b.y + unpack4x8unorm(SV[oc + 7u]) * b.z);
  var q8 = unpack4x8unorm(SV[oa + 8u]) * b.x + unpack4x8unorm(SV[ob + 8u]) * b.y + unpack4x8unorm(SV[oc + 8u]) * b.z;
  if (rs) { q8 = mix(q8, unpack4x8unorm(SV[oa + 19u]) * b.x + unpack4x8unorm(SV[ob + 19u]) * b.y + unpack4x8unorm(SV[oc + 19u]) * b.z, rk); }
  q8.z = unpack4x8unorm(SV[oa + 8u]).z;
  OV[o + 9u] = SV[oa + 9u];
  var irr = rgb9(SV[oa + 10u]) * b.x + rgb9(SV[ob + 10u]) * b.y + rgb9(SV[oc + 10u]) * b.z;
  if (rs) { irr = mix(irr, rgb9(SV[oa + 20u]) * b.x + rgb9(SV[ob + 20u]) * b.y + rgb9(SV[oc + 20u]) * b.z, rk); }
  let da = unpack4x8unorm(SV[oa + 11u]); let db = unpack4x8unorm(SV[ob + 11u]); let dc = unpack4x8unorm(SV[oc + 11u]);
  let dl = normalize(octD(da.xy * 2.0 - 1.0) * b.x + octD(db.xy * 2.0 - 1.0) * b.y + octD(dc.xy * 2.0 - 1.0) * b.z + 1e-6);
  var vis = unpack4x8unorm(SV[oa + 12u]) * b.x + unpack4x8unorm(SV[ob + 12u]) * b.y + unpack4x8unorm(SV[oc + 12u]) * b.z;
  if (rs) { vis = mix(vis, unpack4x8unorm(SV[oa + 21u]) * b.x + unpack4x8unorm(SV[ob + 21u]) * b.y + unpack4x8unorm(SV[oc + 21u]) * b.z, rk); }
  let neg = (SV[oa + 16u] >> 16u) & 1u;
  //
  let on = clamp(lvf(b), 0.0, 1.0);
  let sk = S0.w * j.shadow * on * clamp(A.wt * b.x + B.wt * b.y + Cc.wt * b.z, 0.0, 1.0);
  let lz = dot(dl, n);
  if (sk > 0.01 && neg == 0u && lz > 0.03) {
    let e1 = B.p - A.p; let e2 = Cc.p - A.p; let d1 = B.uv - A.uv; let d2 = Cc.uv - A.uv; let det = d1.x * d2.y - d2.x * d1.y;
    if (abs(det) > 1e-10) {
      let T = (e1 * d2.y - e2 * d1.y) / det; let Bt = (e2 * d1.x - e1 * d2.x) / det; //
      let lt = dl - n * lz; let ll = length(lt);
      if (ll > 1e-3) { let ld = lt / ll; let slope = lz / ll;
        //
        let tt = dot(T, T); let bb = dot(Bt, Bt); let tb = dot(T, Bt); let g2 = tt * bb - tb * tb;
        if (g2 > 1e-16) { let x = dot(T, ld); let y = dot(Bt, ld); let duv = vec2f(bb * x - tb * y, tt * y - tb * x) / g2;
          let span = S1.z * j.gain; let reach = min(0.012, span / max(slope, 0.2)); let h0 = hs(S0, uv) * j.gain; var occ = 0.0;
          for (var s = 1; s <= 6; s++) { let r = reach * f32(s) / 6.0; occ = max(occ, (hs(S0, uv + duv * r) * j.gain - h0 - r * slope) / (0.3 * span + 0.0001)); }
          let sh = sk * clamp(occ, 0.0, 1.0) * smoothstep(0.03, 0.2, lz);
          irr *= 1.0 - sh * (0.35 + 0.5 * q8.w); vis = vec4f(vis.xyz * (1.0 - 0.7 * sh), vis.w * (1.0 - 0.4 * sh)); } } } }
  OV[o + 3u] = pack2x16snorm(octE(n));
  OV[o + 8u] = pack4x8unorm(q8); OV[o + 10u] = enc9(irr);
  var tag = 1u + neg * 2u; if ((j.mode & 1u) != 0u) { tag += 4u * (1u + (job.x >> 28u)); }
  OV[o + 11u] = (pack4x8unorm(vec4f(octE(dl) * 0.5 + 0.5, da.z * b.x + db.z * b.y + dc.z * b.z, 0.0)) & 0xffffffu) | ((tag * 8u) << 24u);
  OV[o + 12u] = pack4x8unorm(vis); OV[o + 13u] = 0u;
  //
  if (g.x + g.y < N) { let cell = g.y * N - (g.y * (g.y - 1)) / 2 + g.x; //
    var w = job.z + u32(cell) * 3u; let v0 = job.y;
    OI[w] = v0 + vid(g.x, g.y, N); OI[w + 1u] = v0 + vid(g.x + 1, g.y, N); OI[w + 2u] = v0 + vid(g.x, g.y + 1, N);
    if (g.x + g.y < N - 1) { let M = N - 1; let c2 = (N * (N + 1)) / 2 + g.y * M - (g.y * (g.y - 1)) / 2 + g.x; w = job.z + u32(c2) * 3u;
      OI[w] = v0 + vid(g.x + 1, g.y, N); OI[w + 1u] = v0 + vid(g.x + 1, g.y + 1, N); OI[w + 2u] = v0 + vid(g.x, g.y + 1, N); } }
}`;

export const LEAF = /* wgsl */ `
struct J { first: u32, count: u32, N: u32, mode: u32, gain: f32, shadow: f32, pad0: f32, pad1: f32 };
@group(0) @binding(0) var<uniform> j: J;
@group(0) @binding(1) var<storage, read> CP: array<u32>;
@group(0) @binding(2) var<storage, read> LH: array<vec4f>; //
@group(0) @binding(3) var<storage, read> JB: array<vec4u>;
@group(0) @binding(4) var<storage, read> HM: array<f32>;
@group(0) @binding(5) var<storage, read> SF: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> OV: array<u32>;
@group(0) @binding(7) var<storage, read_write> OI: array<u32>;
const SW = 18u; const GW = 14u; const CU = 12; const CV = 20; const NP = 273;
fn octD(e: vec2f) -> vec3f { var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); let t = max(-n.z, 0.0); n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0); return normalize(n); }
fn octE(n: vec3f) -> vec2f { var p = n.xy / (abs(n.x) + abs(n.y) + abs(n.z)); if (n.z < 0.0) { p = (1.0 - abs(p.yx)) * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0)); } return p; }
fn rgb9(v: u32) -> vec3f { let e = exp2(f32(i32(v >> 27u) - 24)); return vec3f(f32(v & 511u), f32((v >> 9u) & 511u), f32((v >> 18u) & 511u)) * e; }
fn enc9(c0: vec3f) -> u32 { let c = clamp(c0, vec3f(0.0), vec3f(65000.0)); let m = max(c.r, max(c.g, c.b)); var e = max(-16.0, floor(log2(max(m, 1e-9)))) + 16.0; var d = exp2(e - 24.0);
  if (floor(m / d + 0.5) >= 512.0) { d *= 2.0; e += 1.0; } let q = vec3u(floor(c / d + 0.5)); return q.x | (q.y << 9u) | (q.z << 18u) | (u32(e) << 27u); }
fn hs(s: vec4f, uv: vec2f) -> f32 {
  let n = i32(s.y); let o = i32(s.x); let q = clamp(uv * s.y - 0.5, vec2f(0.0), vec2f(s.y - 1.0));
  let fl = floor(q); let w = q - fl; let a = vec2i(fl); let b = min(a + 1, vec2i(n - 1));
  return mix(mix(HM[o + a.y * n + a.x], HM[o + a.y * n + b.x], w.x), mix(HM[o + b.y * n + a.x], HM[o + b.y * n + b.x], w.x), w.y);
}
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn ribW(t: f32) -> f32 { let base = mix(0.035, 0.125, sqrt(smoothstep(0.0, 0.12, t))) * mix(1.0, 0.55, smoothstep(0.16, 0.45, t));
  let q = sat(1.0 - (t - 0.36) / 0.6); return mix(base, 0.055 * q * q + 0.003, smoothstep(0.3, 0.55, t)); }
fn bladeW(t: f32) -> f32 { let s = sat((t - 0.3) / 0.7); if (s <= 0.0) { return 0.0; }
  if (s < 0.6) { return 0.285 * (0.5 - 0.5 * cos(3.14159265 * pow(s / 0.6, 0.8))); }
  let q = (s - 0.6) / 0.4; return 0.285 * pow(max(0.0, 1.0 - q * q), 0.42); }
fn leafUV(g: vec2f) -> vec2f { let t = 0.003 + 0.994 * g.y / f32(CV); let r = ribW(t);
  let w = min(0.295, max(max(r, bladeW(t) + r * (1.0 - smoothstep(0.4, 0.75, t))), 0.004));
  return vec2f(0.5 + ((g.x / f32(CU)) * 2.0 - 1.0) * w / 0.3 * 0.5, t); }
//
fn mapUV(uv: vec2f) -> vec2f { if (VAR == 0u) { return uv; } let q = VAR - 1u; return uv * 0.5 + vec2f(f32(q & 1u), f32(q >> 1u)) * 0.5; }

var<private> VAR: u32; var<private> B0: u32; var<private> S0: vec4f; var<private> AMP: f32; var<private> ON: f32;
fn cp(i: i32, jj: i32) -> u32 { return (B0 + u32(jj * (CU + 1) + i)) * SW; }
fn v3(o: u32) -> vec3f { return vec3f(bitcast<f32>(CP[o]), bitcast<f32>(CP[o + 1u]), bitcast<f32>(CP[o + 2u])); }
fn ext(i: i32, jj: i32) -> vec3f { let ci = clamp(i, 0, CU); let cj = clamp(jj, 0, CV); let p = v3(cp(ci, cj));
  if (ci == i && cj == jj) { return p; } return 2.0 * p - v3(cp(2 * ci - i, 2 * cj - jj)); }
fn crw(t: f32) -> vec4f { let t2 = t * t; let t3 = t2 * t; return vec4f(-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1.0, -1.5 * t3 + 2.0 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2); }
fn cellOf(g: vec2f) -> vec2i { return clamp(vec2i(floor(g)), vec2i(0), vec2i(CU - 1, CV - 1)); }
fn nrmAt(g: vec2f) -> vec3f { let c = cellOf(g); let f = g - vec2f(c);
  let a = octD(unpack2x16snorm(CP[cp(c.x, c.y) + 3u])); let b = octD(unpack2x16snorm(CP[cp(c.x + 1, c.y) + 3u]));
  let d = octD(unpack2x16snorm(CP[cp(c.x, c.y + 1) + 3u])); let e = octD(unpack2x16snorm(CP[cp(c.x + 1, c.y + 1) + 3u]));
  return normalize(mix(mix(a, b, f.x), mix(d, e, f.x), f.y) + 1e-9); }
fn full(g: vec2f, sg: f32) -> vec3f { let c = cellOf(g); let f = g - vec2f(c);
  var p = vec3f(0.0);
  if (ON > 0.0) { let wu = crw(f.x); let wv = crw(f.y);
    for (var b = 0; b < 4; b++) { var r = vec3f(0.0); for (var a = 0; a < 4; a++) { r += wu[a] * ext(c.x - 1 + a, c.y - 1 + b); } p += wv[b] * r; }
    p += nrmAt(g) * (sg * AMP * hs(S0, mapUV(leafUV(g)))); }
  if (ON >= 1.0) { return p; }
  let q = mix(mix(v3(cp(c.x, c.y) + 14u), v3(cp(c.x + 1, c.y) + 14u), f.x), mix(v3(cp(c.x, c.y + 1) + 14u), v3(cp(c.x + 1, c.y + 1) + 14u), f.x), f.y);
  return mix(q, p, ON); }
fn at(i: i32, jj: i32, N: i32, lv: f32, sg: f32) -> vec3f {
  let fn_ = f32(N); let g = vec2f(f32(i), f32(jj)) / fn_;
  var s = N; var l = 0; for (var q = 0; q < 3; q++) { if (s > 1 && ((i % s) != 0 || (jj % s) != 0)) { s = s / 2; l++; } }
  if (l == 0) { return full(g, sg); }
  let m = sat(lv - f32(l)); if (m >= 1.0) { return full(g, sg); }
  let oi = (i / s) & 1; let oj = (jj / s) & 1; let d = vec2f(f32(oi * s), f32(oj * s)) / fn_;
  let mid = 0.5 * (full(g - d, sg) + full(g + d, sg));
  if (m <= 0.0) { return mid; } return mix(mid, full(g, sg), m); }
fn u8(o: u32) -> vec4f { return unpack4x8unorm(CP[o]); }

@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u, @builtin(num_workgroups) nw: vec3u) {
  let N = i32(j.N); let w = CU * N + 1; let h = CV * N + 1; let G = w * h; let nb = 2 * (w - 1) + 2 * (h - 1); let per = u32(2 * G + 2 * nb);
  let id = gid.x + gid.y * nw.x * 64u; let jb = id / per; if (jb >= j.count) { return; }
  let k = i32(id % per); let job = JB[j.first + jb]; let leaf = job.x & 0xffffffu; let lv = bitcast<f32>(job.w);
  let H = LH[leaf]; S0 = SF[u32(H.x) * 2u]; AMP = H.y * j.gain; ON = sat(lv); VAR = u32(H.z);
  var side = 0; var i = 0; var jj = 0; var rim = -1;
  if (k < 2 * G) { side = k / G; let r = k % G; i = r % w; jj = r / w; }
  else { rim = (k - 2 * G) / 2; side = (k - 2 * G) % 2; var q = rim;
    if (q < h - 1) { i = 0; jj = q; } else { q -= h - 1;
      if (q < w - 1) { i = q; jj = h - 1; } else { q -= w - 1;
        if (q < h - 1) { i = w - 1; jj = h - 1 - q; } else { q -= h - 1; i = w - 1 - q; jj = 0; } } } }
  B0 = (leaf * 2u + u32(side)) * u32(NP);
  let sg = select(-1.0, 1.0, side == 1);
  let g = vec2f(f32(i), f32(jj)) / f32(N);
  let P = at(i, jj, N, lv, sg);
  var n = nrmAt(g); var uv = leafUV(g);
  let c = cellOf(g); let f = g - vec2f(c);
  let a = cp(c.x, c.y); let b = cp(c.x + 1, c.y); let d = cp(c.x, c.y + 1); let e = cp(c.x + 1, c.y + 1);
  let wt = vec4f((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
  if (ON < 1.0) { n = normalize(mix(octD(unpack2x16snorm(CP[a + 17u])), n, ON) + 1e-9); }
  if (rim >= 0) { let gi = clamp(g, vec2f(0.5), vec2f(f32(CU) - 0.5, f32(CV) - 0.5)); let ci = cellOf(gi); let fi = gi - vec2f(ci);
    let q = mix(mix(v3(cp(ci.x, ci.y)), v3(cp(ci.x + 1, ci.y)), fi.x), mix(v3(cp(ci.x, ci.y + 1)), v3(cp(ci.x + 1, ci.y + 1)), fi.x), fi.y);
    let q0 = mix(mix(v3(a), v3(b), f.x), mix(v3(d), v3(e), f.x), f.y);
    n = normalize(normalize(q0 - q + 1e-9) * 0.85 + n * 0.5); uv = leafUV(gi); }
  let o = (job.y + u32(k)) * GW;
  OV[o] = bitcast<u32>(P.x); OV[o + 1u] = bitcast<u32>(P.y); OV[o + 2u] = bitcast<u32>(P.z);
  if (VAR > 0u) { uv.x += 2.0 * f32(VAR); }
  OV[o + 3u] = pack2x16snorm(octE(n)); OV[o + 4u] = bitcast<u32>(uv.x); OV[o + 5u] = bitcast<u32>(uv.y);
  OV[o + 6u] = (pack4x8unorm(u8(a + 6u) * wt.x + u8(b + 6u) * wt.y + u8(d + 6u) * wt.z + u8(e + 6u) * wt.w) & 0xffffffu) | (CP[a + 6u] & 0xff000000u);
  var q7 = u8(a + 7u) * wt.x + u8(b + 7u) * wt.y + u8(d + 7u) * wt.z + u8(e + 7u) * wt.w; q7.x *= sqrt(ON); OV[o + 7u] = pack4x8unorm(q7);
  var q8 = u8(a + 8u) * wt.x + u8(b + 8u) * wt.y + u8(d + 8u) * wt.z + u8(e + 8u) * wt.w; q8.z = u8(a + 8u).z;
  OV[o + 8u] = pack4x8unorm(q8); OV[o + 9u] = CP[a + 9u];
  OV[o + 10u] = enc9(rgb9(CP[a + 10u]) * wt.x + rgb9(CP[b + 10u]) * wt.y + rgb9(CP[d + 10u]) * wt.z + rgb9(CP[e + 10u]) * wt.w);
  var tag = 1u + select(2u, 0u, side == 1); if ((j.mode & 1u) != 0u) { tag += 4u * (1u + (job.x >> 28u)); }
  OV[o + 11u] = (CP[a + 11u] & 0xffffffu) | ((tag * 8u) << 24u);
  OV[o + 12u] = pack4x8unorm(u8(a + 12u) * wt.x + u8(b + 12u) * wt.y + u8(d + 12u) * wt.z + u8(e + 12u) * wt.w); OV[o + 13u] = 0u;
  let v0 = job.y;
  if (rim < 0) { if (i < w - 1 && jj < h - 1) { let p = v0 + u32(k); let W = u32(w); let t = job.z + u32((side * (w - 1) * (h - 1) + jj * (w - 1) + i) * 6);
      if (i < (w - 1) / 2) { OI[t] = p; OI[t + 1u] = p + 1u; OI[t + 2u] = p + W + 1u; OI[t + 3u] = p; OI[t + 4u] = p + W + 1u; OI[t + 5u] = p + W; }
      else { OI[t] = p; OI[t + 1u] = p + 1u; OI[t + 2u] = p + W; OI[t + 3u] = p + 1u; OI[t + 4u] = p + W + 1u; OI[t + 5u] = p + W; } } }
  else if (side == 0) { let r0 = v0 + u32(2 * G + rim * 2); let r1 = v0 + u32(2 * G + ((rim + 1) % nb) * 2); let t = job.z + u32((2 * (w - 1) * (h - 1) + rim) * 6);
    OI[t] = r0; OI[t + 1u] = r1; OI[t + 2u] = r1 + 1u; OI[t + 3u] = r0; OI[t + 4u] = r1 + 1u; OI[t + 5u] = r0 + 1u; }
}`;
