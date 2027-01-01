import { LIB } from './lib.wgsl.js';
import { SW, TW, GRW } from './prep.js';

export const XW = 4;

export function genCode(parts, only = -1) {
  let code = '',
    disp = '';
  parts.forEach((P, i) => {
    if (only >= 0 && i !== only) return;
    code += `fn ${P.name}_tex(l: u32, uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(gP, gS, uv, ${P.layer0 || 0}u + l, lod); }\n`;
    code += `fn ${P.name}_texc(l: u32, uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(gP, gC, uv, ${P.layer0 || 0}u + l, lod); }\n`;
    code += `fn ${P.name}_f(i: u32) -> f32 { return gF[min(${P.float0 || 0}u + i, arrayLength(&gF) - 1u)]; }\n`;
    code += (P.wgsl || `fn ${P.name}_relief(q: LQ) -> LR { return lr0(); }`) + '\n';
    disp += `case ${i}u: { return ${P.name}_relief(q); }\n`;
  });
  return /* wgsl */ `
struct GP { eye: vec4f, key: vec4f, lay: vec4u, lay2: vec4u, misc: vec4f };
//
@group(0) @binding(0) var<uniform> gp: GP;
@group(0) @binding(1) var<storage, read> SV: array<u32>;
@group(0) @binding(2) var<storage, read> ST: array<u32>;
@group(0) @binding(3) var<storage, read> SG: array<vec4u>;
@group(0) @binding(4) var<storage, read> JB: array<vec4u>;
@group(0) @binding(5) var<storage, read_write> OV: array<u32>;
@group(0) @binding(6) var<storage, read_write> OI: array<u32>;
@group(0) @binding(7) var<storage, read> gF: array<f32>;
@group(0) @binding(8) var gA: texture_2d_array<f32>;
@group(0) @binding(9) var gB: texture_2d_array<f32>;
@group(0) @binding(10) var gM: texture_2d_array<f32>;
@group(0) @binding(11) var gP: texture_2d_array<f32>;
@group(0) @binding(12) var gS: sampler;
@group(0) @binding(13) var gC: sampler;
@group(0) @binding(14) var gWC: texture_2d_array<f32>;
@group(0) @binding(15) var gWD: texture_2d_array<f32>;
fn lWC(uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(gWC, gC, uv, 0, lod); }
fn lWD(uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(gWD, gC, uv, 0, lod); }
fn lA(l: u32, uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(gA, gS, uv, l, lod); }
fn lB(l: u32, uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(gB, gS, uv, l, lod); }
fn lM(l: u32, uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(gM, gS, uv, l, lod); }
fn lkey() -> vec3f { return gp.key.xyz; }
${LIB}
${code}
${only === -2 ? `fn relief(part: u32, q: LQ) -> LR { switch u32(gp.misc.w) { ${disp} default: { return lr0(); } } }` : only >= 0 && parts[only] ? `fn relief(part: u32, q: LQ) -> LR { return ${parts[only].name}_relief(q); }` : `fn relief(part: u32, q: LQ) -> LR { switch part { ${disp} default: { return lr0(); } } }`}

const SW = ${SW}u; const TW = ${TW}u; const GR = ${GRW / 4}u;
fn sf(i: u32) -> f32 { return bitcast<f32>(SV[i]); }
fn spos(s: u32) -> vec3f { let o = s * SW; return vec3f(sf(o), sf(o + 1u), sf(o + 2u)); }
fn oct(w: u32) -> vec3f { let e = unpack2x16snorm(w); var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); let t = max(-n.z, 0.0); n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0); return normalize(n); }
fn oct8(e: vec2f) -> vec3f { var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); let t = max(-n.z, 0.0); n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0); return normalize(n); }
fn octE(n0: vec3f) -> u32 { var n = n0 / (abs(n0.x) + abs(n0.y) + abs(n0.z)); if (n.z < 0.0) { let o = (1.0 - abs(n.yx)) * select(vec2f(-1), vec2f(1), n.xy >= vec2f(0)); n = vec3f(o, n.z); } return pack2x16snorm(n.xy); }
fn d9(v: u32) -> vec3f { let e = exp2(f32(i32(v >> 27u) - 24)); return vec3f(f32(v & 511u), f32((v >> 9u) & 511u), f32((v >> 18u) & 511u)) * e; }
fn e9(c0: vec3f) -> u32 { let c = clamp(c0, vec3f(0), vec3f(65408.0)); let m = max(c.r, max(c.g, c.b)); if (m < 1e-8) { return 0u; }
  var e = max(-16.0, floor(log2(m))) + 16.0; var d = exp2(e - 24.0); if (floor(m / d + 0.5) == 512.0) { d *= 2.0; e += 1.0; }
  let q = min(vec3u(floor(c / d + 0.5)), vec3u(511u)); return q.x | (q.y << 9u) | (q.z << 18u) | (u32(e) << 27u); }
fn gf(g: u32, k: u32) -> vec4f { return bitcast<vec4f>(SG[g * GR + k]); }

struct Tri { a: u32, b: u32, c: u32, g: u32, A: vec3f, B: vec3f, C: vec3f, T: vec3f, Bt: vec3f, par: u32, tag: f32 };
fn loadTri(t: u32) -> Tri { var r: Tri; let o = t * TW; r.a = ST[o]; r.b = ST[o + 1u]; r.c = ST[o + 2u]; r.g = ST[o + 3u]; r.par = ST[o + 8u]; r.tag = bitcast<f32>(ST[o + 11u]);
  r.A = spos(r.a); r.B = spos(r.b); r.C = spos(r.c);
  let ua = vec2f(sf(r.a * SW + 4u), sf(r.a * SW + 5u)); let d1 = vec2f(sf(r.b * SW + 4u), sf(r.b * SW + 5u)) - ua; let d2 = vec2f(sf(r.c * SW + 4u), sf(r.c * SW + 5u)) - ua;
  let e1 = r.B - r.A; let e2 = r.C - r.A; let det = d1.x * d2.y - d2.x * d1.y; let sg = select(-1.0, 1.0, det >= 0.0);
  let T = (e1 * d2.y - e2 * d1.y) * sg; let Bt = (e2 * d1.x - e1 * d2.x) * sg;
  r.T = select(normalize(e1 + 1e-9), normalize(T + 1e-20), dot(T, T) > 1e-24); r.Bt = select(normalize(e2 + 1e-9), normalize(Bt + 1e-20), dot(Bt, Bt) > 1e-24);
  return r; }
fn b4(t: Tri, k: u32, w: vec3f) -> vec4f { return unpack4x8unorm(SV[t.a * SW + k]) * w.x + unpack4x8unorm(SV[t.b * SW + k]) * w.y + unpack4x8unorm(SV[t.c * SW + k]) * w.z; }
fn segD(p: vec3f, a: vec3f, b: vec3f) -> f32 { let ab = b - a; let t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-12), 0.0, 1.0); return length(p - a - ab * t); }

fn query(t: Tri, w: vec3f, sp: f32) -> LQ {
  var q: LQ;
  q.p = t.A * w.x + t.B * w.y + t.C * w.z;
  q.n = normalize(oct(SV[t.a * SW + 14u]) * w.x + oct(SV[t.b * SW + 14u]) * w.y + oct(SV[t.c * SW + 14u]) * w.z + 1e-7);
  q.sn = normalize(oct(SV[t.a * SW + 3u]) * w.x + oct(SV[t.b * SW + 3u]) * w.y + oct(SV[t.c * SW + 3u]) * w.z + 1e-7);
  q.uv = vec2f(sf(t.a * SW + 4u), sf(t.a * SW + 5u)) * w.x + vec2f(sf(t.b * SW + 4u), sf(t.b * SW + 5u)) * w.y + vec2f(sf(t.c * SW + 4u), sf(t.c * SW + 5u)) * w.z;
  let c = b4(t, 6u, w).rgb; q.col = c * c; q.m = b4(t, 7u, w);
  let q8 = b4(t, 8u, w); q.ao = q8.x; q.seed = unpack4x8unorm(SV[t.a * SW + 8u]).z; q.ex = b4(t, 11u, w).zw;
  q.aux = sf(t.a * SW + 9u); q.mat = SV[t.a * SW + 6u] >> 24u;
  q.g0 = gf(t.g, 0u); q.g1 = gf(t.g, 1u); q.lo = gf(t.g, 2u).xyz; q.hi = gf(t.g, 3u).xyz; q.kind = SG[t.g * GR + 5u].y;
  let dd = b4(t, 18u, w); var e = dd.xyz * 0.05; var cv = dd.w * 2.0 - 1.0;
  //
  let po = gp.lay2.z + t.par * 4u; let fl = ST[po + 3u];
  if (fl != 0u) { var P = array<vec3f, 3>(spos(ST[po]), spos(ST[po + 1u]), spos(ST[po + 2u])); var ex = vec3f(0.05); var any = vec3<bool>(false); var cx = cv;
    for (var k = 0u; k < 3u; k++) { let f = (fl >> (k * 8u)) & 255u; if (f == 0u) { continue; } let d = segD(q.p, P[k], P[(k + 1u) % 3u]);
      if ((f & 3u) != 0u) { any.x = true; if (d < ex.x) { ex.x = d; cx = select(select(0.0, -1.0, (f & 16u) != 0u), 1.0, (f & 8u) != 0u); } }
      if ((f & 4u) != 0u) { any.y = true; ex.y = min(ex.y, d); }
      if ((f & 1u) != 0u) { any.z = true; ex.z = min(ex.z, d); } }
    let big = max(length(P[1] - P[0]), max(length(P[2] - P[1]), length(P[0] - P[2])));
    let trust = lss(0.01, 0.03, big);
    e = select(e, mix(min(e, ex), ex, trust), any); if (any.x) { cv = cx; } }
  q.edgeD = e.x; q.seam = e.y; q.open = e.z; q.convex = cv; q.sp = sp; q.T = t.T; q.B = t.Bt; q.tag = t.tag;
  return q;
}

//
fn phong(t: Tri, w: vec3f, p: vec3f, k: f32) -> vec3f {
  if (k <= 0.0) { return vec3f(0); }
  let na = oct(SV[t.a * SW + 14u]); let nb = oct(SV[t.b * SW + 14u]); let nc = oct(SV[t.c * SW + 14u]);
  let o = -(na * dot(p - t.A, na) * w.x + nb * dot(p - t.B, nb) * w.y + nc * dot(p - t.C, nc) * w.z);
  let l = length(o); return o * k * min(1.0, 0.01 / max(l, 1e-6));
}
fn fadeAt(g: u32, p: vec3f) -> f32 {
  if (gp.misc.y > 0.5) { return 1.0; }
  let d1 = bitcast<f32>(SG[g * GR + 5u].w) * gp.misc.x; //
  return 1.0 - smoothstep(d1 * 0.7, d1, max(distance(gp.eye.xyz, p) - gp.misc.z, 0.0));
}
fn weight(t: Tri, q: LQ) -> f32 { let fd = gf(t.g, 4u).y; var w = fadeAt(t.g, q.p); if (fd > 0.0) { w *= smoothstep(0.0, fd, q.open); } return w; }
fn offsetOf(t: Tri, w: vec3f, q: LQ, r: LR) -> vec3f {
  let K = gf(t.g, 4u); let amp = gf(t.g, 3u).w * 1.5 + 1e-5;
  let h = clamp(r.h, -amp, amp);
  var o = (q.n * h + clamp(r.off, vec3f(-amp), vec3f(amp))) * gp.eye.w;
  o = o * weight(t, q) + phong(t, w, q.p, K.x) * fadeAt(t.g, q.p);
  return o;
}
fn packOff(o: vec3f) -> u32 { let m = max(abs(o.x), max(abs(o.y), abs(o.z))); let ex = clamp(ceil(log2(max(m, 1e-5))) + 12.0, 0.0, 15.0); let s = 255.0 / exp2(ex - 12.0); let v = vec3u(vec3i(round(clamp(o * s, vec3f(-255.0), vec3f(255.0)))) + 256); return v.x | (v.y << 9u) | (v.z << 18u) | (u32(ex) << 27u); }
fn partOf(g: u32) -> u32 { return SG[g * GR + 5u].x; }
fn evalOff(t: Tri, w: vec3f, sp: f32) -> vec3f { let q = query(t, w, sp); return offsetOf(t, w, q, relief(partOf(t.g), q)); }

//
fn bw(i: u32, j: u32, n: u32) -> vec3f { let u = f32(i) / f32(n); let v = f32(j) / f32(n); return vec3f(1.0 - u - v, u, v); }
fn rowStart(j: u32, n: u32) -> u32 { return (j * (2u * n + 3u - j)) / 2u; }
fn vid(i: u32, j: u32, n: u32) -> u32 { return rowStart(j, n) + i; }

//
fn ew(k: u32, s: f32) -> vec3f { var w = vec3f(0); w[k] = 1.0 - s; w[(k + 1u) % 3u] = s; return w; }

//
struct Smp { t: u32, w: vec3f, sp: f32 };
fn edgeSmp(ti: u32, k: u32, s: f32, sp: f32) -> Smp {
  let o = ti * TW; let ce = ST[o + 4u + k]; let ct = ce >> 2u; let ck = ce & 3u;
  let f0 = (ST[o + 7u] >> k) & 1u; let f1 = (ST[ct * TW + 7u] >> ck) & 1u;
  let sc = select(s, 1.0 - s, f0 == 1u); //
  if (sc <= 0.0 || sc >= 1.0) {
    //
    let c = SV[ST[ct * TW + select(ck, (ck + 1u) % 3u, (sc >= 1.0) != (f1 == 1u))] * SW + 19u];
    return Smp(c >> 2u, ew(c & 3u, 0.0), gf(ST[(c >> 2u) * TW + 3u], 2u).w); }
  return Smp(ct, ew(ck, select(sc, 1.0 - sc, f1 == 1u)), sp);
}
fn hOf(g: u32, n: vec3f, o: LR) -> f32 { let amp = gf(g, 3u).w * 1.5 + 1e-5; return clamp(o.h, -amp, amp) + dot(clamp(o.off, vec3f(-amp), vec3f(amp)), n); }

@compute @workgroup_size(64) fn gen(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let item = gp.lay2.w + wg.x + wg.y * 32768u; if (item >= gp.lay2.y) { return; }
  let it = JB[gp.lay.w * 2u + item];
  //
  var ji = it.x; var id = it.y * 64u + li;
  if (it.z > 0u) { let k = li / it.w; if (k >= it.z) { return; } ji = it.x + k; id = li - k * it.w; }
  let J = JB[ji * 2u]; let J2 = JB[ji * 2u + 1u];
  //
  let ti = J.x; let n = 1u << (J.y & 7u); let lv = (J.y >> 12u) & 15u;
  let nvv = (n + 1u) * (n + 2u) / 2u; let ntt = n * n;
  let v0 = gp.lay.x + J.z;
  if (id < ntt) {
    //
    var j = u32(f32(n) - sqrt(f32(ntt - id))); j = min(j, n - 1u);
    while (j > 0u && j * (2u * n - j) > id) { j--; } while ((j + 1u) * (2u * n - j - 1u) <= id) { j++; }
    let r = id - j * (2u * n - j); let i = r / 2u; let o = (J.w + id) * 3u;
    if ((r & 1u) == 0u) { OI[o] = v0 + vid(i, j, n); OI[o + 1u] = v0 + vid(i + 1u, j, n); OI[o + 2u] = v0 + vid(i, j + 1u, n); }
    else { OI[o] = v0 + vid(i + 1u, j, n); OI[o + 1u] = v0 + vid(i + 1u, j + 1u, n); OI[o + 2u] = v0 + vid(i, j + 1u, n); }
  }
  if (id >= nvv) { return; }
  var j = min(u32((f32(2u * n + 3u) - sqrt(max(f32((2u * n + 3u) * (2u * n + 3u)) - 8.0 * f32(id), 0.0))) * 0.5), n);
  while (j > 0u && rowStart(j, n) > id) { j--; } while (j < n && rowStart(j + 1u, n) <= id) { j++; }
  let i = id - rowStart(j, n);
  let w = bw(i, j, n);
  let t = loadTri(ti);
  let K = gf(t.g, 4u); let fine = gf(t.g, 2u).w; let flags = SG[t.g * GR + 5u].z;
  let sp = fine * f32(1u << lv) * max(bitcast<f32>(J2.w), 0.5);
  let q = query(t, w, sp);
  //
  var ek = 3u; var es = 0u;
  if (j == 0u) { ek = 0u; es = i; } else if (i + j == n) { ek = 1u; es = j; } else if (i == 0u) { ek = 2u; es = n - j; }
  var s0 = Smp(ti, w, sp); var s1 = s0; var nE = 0u; var mixE = 0.0;
  if (ek < 3u) {
    let m = 1u << ((J.y >> (3u + ek * 3u)) & 7u); let st = n / m;
    let esp = bitcast<f32>(J2[ek]);
    let a = es / st; let rem = es - a * st;
    nE = 1u;
    if (rem == 0u) { s0 = edgeSmp(ti, ek, f32(es) / f32(n), esp);
      if (s0.t == ti && abs(s0.sp - sp) < sp * 0.01 && all(abs(s0.w - w) < vec3f(1e-4))) { nE = 0u; } }
    else { s0 = edgeSmp(ti, ek, f32(a * st) / f32(n), esp); s1 = edgeSmp(ti, ek, f32((a + 1u) * st) / f32(n), esp); nE = 2u; mixE = f32(rem) / f32(st); }
  }
  //
  let wt = weight(t, q) * min(gp.eye.w, 1.0);
  let shade = (flags & 1u) == 0u && wt > 0.001;
  let broad = (flags & 8u) != 0u;
  let ss = select(min(sp, fine * 4.0 * max(bitcast<f32>(J2.w), 0.5)), max(sp, 0.004), broad);
  var T = q.T - q.n * dot(q.T, q.n); if (dot(T, T) < 1e-6) { T = cross(q.n, vec3f(0.31, 0.9, 0.29)); } T = normalize(T);
  var B = cross(q.n, T); if (dot(B, q.B) < 0.0) { B = -B; }
  var dir = vec3f(0); var duv = vec2f(0); var rise = 1.0; var reach = 0.0; var nS = 0u;
  if (shade) { nS = 3u;
    if (broad && K.z > 0.0 && gp.key.w > 0.5) {
      //
      let L = normalize(gp.key.xyz - q.p); var hz = L - q.n * dot(L, q.n); let upv = vec3f(0.25, 1.0, 0.2); hz = hz + (upv - q.n * dot(upv, q.n)) * 0.8;
      if (length(hz) < 0.05) { hz = T; }
      dir = normalize(hz); rise = 0.55; duv = vec2f(dot(dir, T), dot(dir, B)); reach = min(gf(t.g, 3u).w * 2.5 / rise, 0.12); nS = 8u;
    } else if (K.z > 0.0 && gp.key.w > 0.5 && (flags & 2u) == 0u) {
      let dw = unpack4x8unorm(SV[t.a * SW + 11u]).xy * 2.0 - 1.0; let dwt = unpack4x8unorm(SV[t.a * SW + 8u]).w;
      let L = normalize(mix(normalize(gp.key.xyz - q.p), oct8(dw), smoothstep(0.3, 0.7, dwt)) + 1e-4); let nl = dot(L, q.n);
      if (nl > 0.05) { let Lt = L - q.n * nl; let ll = max(length(Lt), 1e-3); dir = Lt / ll; rise = min(nl / ll, 1.6);
        duv = vec2f(dot(dir, T), dot(dir, B)); reach = min(gf(t.g, 3u).w * 2.0 / max(rise, 0.25), 0.03); nS = 6u; } } }
  //
  var r = lr0(); var rs = lr0(); var o0 = vec3f(0); var o1 = vec3f(0); var h0 = 0.0; var h1 = 0.0; var h2 = 0.0; var occ = 0.0;
  let total = 1u + nE + nS;
  for (var it2 = 0u; it2 < total; it2++) {
    var qq = q; var tt = t; var ww = w; var d = 0.0;
    let si = i32(it2) - i32(1u + nE);
    if (it2 > 0u && it2 <= nE) { var sm = s0; if (it2 == 2u) { sm = s1; } tt = loadTri(sm.t); ww = sm.w; qq = query(tt, ww, sm.sp); }
    else if (si >= 0) {
      qq.sp = ss;
      if (si == 0) { if (ss == sp) { rs = r; h0 = hOf(t.g, q.n, rs); continue; } }
      else if (si == 1) { qq.p = q.p + T * ss; qq.uv = q.uv + vec2f(ss, 0); }
      else if (si == 2) { qq.p = q.p + B * ss; qq.uv = q.uv + vec2f(0, ss); }
      else { let s = f32(si - 2) * 1.3; d = reach * s * s / 16.0; if (broad) { let u = f32(si - 2) / 5.0; d = reach * (0.08 + 0.92 * u * u); } qq.p = q.p + dir * d; qq.uv = q.uv + duv * d; }
    }
    let rr = relief(partOf(tt.g), qq);
    if (it2 == 0u) { r = rr; if (nE == 0u) { o0 = offsetOf(t, w, q, r); } }
    else if (it2 <= nE) { let oo = offsetOf(tt, ww, qq, rr); if (it2 == 1u) { o0 = oo; } else { o1 = oo; } }
    else { let hh = hOf(t.g, q.n, rr);
      if (si == 0) { rs = rr; h0 = hh; } else if (si == 1) { h1 = hh; } else if (si == 2) { h2 = hh; }
      else { occ = max(occ, (hh - h0 - d * rise) / (d * 0.35 + 0.0004)); } }
  }
  let off = select(o0, mix(o0, o1, mixE), nE == 2u);
  let p = q.p + off;
  let fo = gp.lay2.x + (J.z + id) * 4u;
  OI[fo] = bitcast<u32>(p.x); OI[fo + 1u] = bitcast<u32>(p.y); OI[fo + 2u] = bitcast<u32>(p.z);
  OI[fo + 3u] = packOff(off);
  let o = (v0 + id) * 14u;
  OV[o] = bitcast<u32>(p.x); OV[o + 1u] = bitcast<u32>(p.y); OV[o + 2u] = bitcast<u32>(p.z);
  OV[o + 3u] = octE(q.sn); OV[o + 4u] = bitcast<u32>(q.uv.x); OV[o + 5u] = bitcast<u32>(q.uv.y);
  OV[o + 6u] = (pack4x8unorm(b4(t, 6u, w)) & 0xffffffu) | (q.mat << 24u);
  OV[o + 7u] = pack4x8unorm(q.m);
  OV[o + 8u] = (pack4x8unorm(b4(t, 8u, w)) & 0xff00ffffu) | (SV[t.a * SW + 8u] & 0xff0000u);
  OV[o + 9u] = SV[t.a * SW + 9u];
  OV[o + 10u] = e9(d9(SV[t.a * SW + 10u]) * w.x + d9(SV[t.b * SW + 10u]) * w.y + d9(SV[t.c * SW + 10u]) * w.z);
  OV[o + 11u] = (pack4x8unorm(b4(t, 11u, w)) & 0xffff0000u) | (SV[t.a * SW + 11u] & 0xffffu);
  OV[o + 12u] = pack4x8unorm(b4(t, 12u, w));
  OV[o + 13u] = SV[t.a * SW + 13u];
  if (gp.lay.y > 0u) { let sb = gp.lay.y + (v0 + id) * 2u; OV[sb] = pack4x8unorm(b4(t, 16u, w)); OV[sb + 1u] = pack4x8unorm(b4(t, 17u, w)); }

  var fxL = 1.0; var tilt = vec3f(0); var cav = 1.0; var sh = 1.0; var alb = 1.0; var ro = 0.0; var coat = 0.0; var keep = 1.0;
  if (shade) {
    tilt = -(T * (h1 - h0) + B * (h2 - h0)) / ss * (K.w * gp.eye.w);
    let tl = length(tilt); if (tl > 1.6) { tilt *= 1.6 / tl; }
    cav = clamp(rs.cav, 0.0, 1.0); alb = rs.alb; ro = rs.rough; coat = rs.coat; keep = rs.keep;
    if (nS > 3u) { sh = 1.0 - clamp(occ, 0.0, 1.0) * K.z; }
    if (broad) {
      //
      let open = mix(0.45, 1.0, smoothstep(0.2, 0.8, q.ao));
      let form = clamp(dot(tilt, dir) * 1.15, -0.6, 0.6);
      fxL = rs.lit * (1.0 + form * open) * mix(1.0, sh, 0.75 * open) * mix(1.0, cav, 0.6);
      sh = mix(1.0, sh, 0.3); cav = mix(1.0, cav, 0.4);
    }
  }
  let x = gp.lay.z + (J.z + id) * ${XW}u;
  OV[x] = pack4x8snorm(vec4f(tilt / 1.6, cav));
  OV[x + 1u] = pack4x8unorm(vec4f(sh, alb * 0.5, ro + 0.5, wt));
  OV[x + 2u] = pack4x8unorm(vec4f(coat, keep, select(fxL / 2.5, q.uv.y, (flags & 1u) != 0u), wt));
  OV[x + 3u] = (SV[t.a * SW + 15u] & 0xffffffu) | (min(lv, 7u) << 24u) | ((flags & 1u) << 28u) | (((flags >> 2u) & 1u) << 27u) | (1u << 31u);
}
`;
}

export const GATHER = /* wgsl */ `
@group(0) @binding(0) var<uniform> G: vec4u;
@group(0) @binding(1) var<storage, read> C: array<vec4u>; //
@group(0) @binding(2) var<storage, read> A: array<u32>;
@group(0) @binding(3) var<storage, read_write> O: array<u32>;
@compute @workgroup_size(64) fn gather(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let item = wg.x + wg.y * 32768u; if (item >= G.x) { return; }
  let c = C[item];
  for (var k = 0u; k < 4u; k++) { let i = c.w + li + k * 64u; if (i < c.z) { O[G.y + c.y + i] = A[c.x + i]; } }
}`;

export const FADE = /* wgsl */ `
struct FU { eye: vec4f, lay: vec4u, misc: vec4f }; //
@group(0) @binding(0) var<uniform> U: FU;
@group(0) @binding(1) var<storage, read> C: array<vec4u>; //
@group(0) @binding(2) var<storage, read> A: array<u32>;
@group(0) @binding(3) var<storage, read_write> O: array<u32>;
@compute @workgroup_size(64) fn fade(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let item = wg.x + wg.y * 32768u; if (item >= U.lay.w) { return; }
  let c = C[item]; let d1 = bitcast<f32>(c.z) * U.eye.w;
  for (var k = 0u; k < 4u; k++) { let i = c.w + li + k * 64u; if (i >= c.y) { break; }
    let v = c.x + i; let a = U.lay.z + v * 4u;
    var p = vec3f(bitcast<f32>(A[a]), bitcast<f32>(A[a + 1u]), bitcast<f32>(A[a + 2u]));
    var f = 1.0;
    if (d1 > 0.0) { f = 1.0 - smoothstep(d1 * 0.7, d1, max(distance(U.eye.xyz, p) - U.misc.x, 0.0)); }
    if (f < 1.0) { let w = A[a + 3u]; let s = exp2(f32(w >> 27u) - 12.0) / 255.0;
      let off = (vec3f(f32(w & 511u), f32((w >> 9u) & 511u), f32((w >> 18u) & 511u)) - 256.0) * s; p -= off * (1.0 - f); }
    let o = (U.lay.x + v) * 14u; O[o] = bitcast<u32>(p.x); O[o + 1u] = bitcast<u32>(p.y); O[o + 2u] = bitcast<u32>(p.z);
    let x = U.lay.y + v * ${XW}u; let wt = f32(O[x + 2u] >> 24u) * f;
    O[x + 1u] = (O[x + 1u] & 0xffffffu) | (u32(round(wt)) << 24u); }
}`;
