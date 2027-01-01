//
//
//

export const MAXL = 6;
export const NV = [],
  NS = [0];
for (let l = 0; l <= MAXL; l++) {
  const n = 1 << l;
  NV.push(((n + 1) * (n + 2)) / 2);
  if (l) NS.push(NS[l - 1] + NV[l]);
}
//
export const STREAMS = [7, 3, 4, 2, 4];
export const VWORDS = 20;

export const API = /*wgsl*/ `
struct LodIn { p: vec3f, n: vec3f, an: vec3f, col: vec3f, lit: vec4f, aux: vec4f, curv: f32, w: f32, foot: f32, sun: vec3f, px: f32, base: f32, uv: vec2f, bn: vec3f };
struct LodOut { h: f32, side: vec3f, cav: f32, tone: f32, sun: f32, tilt: vec3f, form: f32 };
fn lodOut() -> LodOut { return LodOut(0.0, vec3f(0.0), 1.0, 1.0, 1.0, vec3f(0.0), -1.0); }
`;

const COMMON = /*wgsl*/ `
struct BU {
  sun: vec4f,    // w = amp
  a: vec4f,      // finest edge, rest scale, smooth, texel
  b: vec4f,      // flags, index offset, shadow strength, occlusion strength
  c: vec4f,      // tilt strength, tone strength, gain, rest amplitude
  d: vec4f,      // triangle data offset, atlas detail, shade foot scale, finest shade foot
  cam: vec4f,    // w = distance inside which level 0 is used
  e: vec4f,      // band, force finest, first job, end job
  f: vec4u,      // output capacity, vertices, 0, 0
  g: vec4f,      // occlusion radius, shadow reach, strength, level where subdivision ends
  h: vec4f,      // form strength, depth at which form is full, own tilt strength, shading read per pixel
};
@group(0) @binding(0) var<uniform> bu: BU;
@group(0) @binding(1) var<storage, read> bvb: array<u32>;
@group(0) @binding(2) var<storage, read> bxb: array<u32>;
@group(0) @binding(3) var<storage, read> bdat: array<u32>;
@group(0) @binding(4) var<storage, read> jobs: array<vec4u>;

fn gNso(l: u32) -> u32 { var A = array<u32, 7>(${NS.map((v) => v + 'u').join(',')}); return A[l]; }
fn gNvo(l: u32) -> u32 { var A = array<u32, 7>(${NV.map((v) => v + 'u').join(',')}); return A[l]; }
fn gIdx(N: u32, i: u32, j: u32) -> u32 { return j * (2u * N + 3u - j) / 2u + i; }
fn gIJ(N: u32, k: u32) -> vec2u {
  let b = f32(2u * N + 3u);
  var j = u32(max(floor((b - sqrt(max(b * b - 8.0 * f32(k), 0.0))) * 0.5), 0.0));
  j = min(j, N);
  if (gIdx(N, 0u, j) > k) { j -= 1u; } else if (j < N && gIdx(N, 0u, j + 1u) <= k) { j += 1u; }
  return vec2u(k - gIdx(N, 0u, j), j);
}
fn gOct(w: u32) -> vec3f { let e = unpack2x16snorm(w); var n = vec3f(e.x, e.y, 1.0 - abs(e.x) - abs(e.y)); let t = max(-n.z, 0.0); n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0); return normalize(n); }
fn gEnc(v: vec3f) -> u32 {
  var n = v / max(abs(v.x) + abs(v.y) + abs(v.z), 1e-9); var e = n.xy;
  if (n.z < 0.0) { e = (1.0 - abs(n.yx)) * select(vec2f(-1.0), vec2f(1.0), n.xy >= vec2f(0.0)); }
  return pack2x16snorm(e);
}
fn gPos(v: u32) -> vec3f { let o = v * 7u; return vec3f(bitcast<f32>(bvb[o]), bitcast<f32>(bvb[o + 1u]), bitcast<f32>(bvb[o + 2u])); }
fn gHas(f: u32) -> bool { return (u32(bu.b.x) & f) != 0u; }
fn gUv(v: u32) -> vec2f { return vec2f(bitcast<f32>(bxb[v * 3u + 1u]), bitcast<f32>(bxb[v * 3u + 2u])); }
// per base vertex, 6 words: normal, (curv, w), representative, seam | rest level << 4, (px, base), (finest level, 0)
fn gX(v: u32, i: u32) -> u32 { return bdat[v * 6u + i]; }

struct Tri { v: vec3u, r: vec3u, w: vec3f, e: vec3u };
fn gTri(t: u32, N: u32, ij: vec2u) -> Tri {
  let o = u32(bu.b.y) + t * 3u;
  let v = vec3u(bdat[o], bdat[o + 1u], bdat[o + 2u]);
  let f = bdat[u32(bu.d.x) + t];
  var T: Tri; T.v = v; T.r = vec3u(gX(v.x, 2u), gX(v.y, 2u), gX(v.z, 2u));
  T.w = vec3f(f32(N - ij.x - ij.y), f32(ij.x), f32(ij.y)) / f32(N);
  T.e = vec3u((f >> 8u) & 15u, (f >> 12u) & 15u, (f >> 4u) & 15u);
  // an order fixed by position, so both sides of an edge compute the same bits
  if (T.r.x > T.r.y) { T.v = T.v.yxz; T.r = T.r.yxz; T.w = T.w.yxz; T.e = T.e.yxz; }
  if (T.r.y > T.r.z) { T.v = T.v.xzy; T.r = T.r.xzy; T.w = T.w.xzy; T.e = T.e.xzy; }
  if (T.r.x > T.r.y) { T.v = T.v.yxz; T.r = T.r.yxz; T.w = T.w.yxz; T.e = T.e.yxz; }
  return T;
}
fn gJ(t: u32) -> u32 { return bdat[u32(bu.d.x) + t] & 15u; }
fn gMix3(a: vec3f, b: vec3f, c: vec3f, w: vec3f) -> vec3f { return a * w.x + b * w.y + c * w.z; }
fn gMix4(a: vec4f, b: vec4f, c: vec4f, w: vec3f) -> vec4f { return a * w.x + b * w.y + c * w.z; }
fn gMix2(a: vec2f, b: vec2f, c: vec2f, w: vec3f) -> vec2f { return a * w.x + b * w.y + c * w.z; }
fn gBase(T: Tri) -> vec3f { return gMix3(gPos(T.r.x), gPos(T.r.y), gPos(T.r.z), T.w); }
fn gX2(T: Tri, i: u32) -> vec2f { return gMix2(unpack2x16float(gX(T.r.x, i)), unpack2x16float(gX(T.r.y, i)), unpack2x16float(gX(T.r.z, i)), T.w); }

struct Sm { d: vec3f, t: vec3f, s: vec4f };
fn gZero() -> Sm { return Sm(vec3f(0.0), vec3f(0.0), vec4f(0.5, 1.0, 0.5, 0.0)); }
fn gLerp(a: Sm, b: Sm, w: f32) -> Sm { return Sm(mix(a.d, b.d, w), mix(a.t, b.t, w), mix(a.s, b.s, w)); }
fn gW3(a: Sm, b: Sm, c: Sm, w: vec3f) -> Sm { return Sm(gMix3(a.d, b.d, c.d, w), gMix3(a.t, b.t, c.t, w), gMix4(a.s, b.s, c.s, w)); }
fn gUn(q: vec4u) -> Sm { let a = unpack2x16float(q.x); let b = unpack2x16float(q.y); let c = unpack2x16float(q.z); let e = unpack4x8unorm(q.w);
  return Sm(vec3f(a, b.x), vec3f(b.y, c), e); }
fn gPk(s: Sm) -> vec4u { return vec4u(pack2x16float(s.d.xy), pack2x16float(vec2f(s.d.z, s.t.x)), pack2x16float(s.t.yz), pack4x8unorm(s.s)); }
fn gExtra(S: Sm) -> vec4u {
  let cav = S.s.x * 2.0; let tone = mix(1.0, S.s.z * 2.0, bu.c.y);
  return vec4u(pack2x16float(S.d.xy), pack2x16float(vec2f(S.d.z, cav)), pack4x8snorm(vec4f(S.t * 0.5, 0.0)), pack4x8unorm(vec4f(S.s.y, tone * 0.5, S.s.w, 0.0)));
}
`;

export const sampleWGSL = (relief) => /*wgsl*/ `${COMMON}${API}
@group(0) @binding(5) var<storage, read_write> smp: array<vec4u>;
@group(0) @binding(6) var aCol: texture_2d<f32>;
@group(0) @binding(7) var aLit: texture_2d<f32>;
@group(0) @binding(8) var aNrm: texture_2d<f32>;
@group(0) @binding(9) var aAux: texture_2d<f32>;
@group(0) @binding(10) var aS: sampler;
@group(0) @binding(11) var<storage, read_write> rest: array<vec4u>;
@group(0) @binding(12) var<storage, read_write> rext: array<vec4u>;
@group(1) @binding(0) var<uniform> lodP: array<vec4f, 4>;
@group(1) @binding(1) var lodS: sampler;
@group(1) @binding(2) var lodT0: texture_2d_array<f32>;
@group(1) @binding(3) var lodT1: texture_2d_array<f32>;
@group(1) @binding(4) var lodT2: texture_2d_array<f32>;
${relief}

struct Att { an: vec3f, col: vec3f, lit: vec4f, aux: vec4f };
fn gAtt(uv: vec2f, col: vec4f, lit: vec4f, aux: vec4f, n: vec3f, mip: f32) -> Att {
  var A: Att; A.an = n; A.col = col.rgb * col.rgb; A.lit = lit; A.aux = aux;
  if (gHas(2u)) { let t = textureSampleLevel(aCol, aS, uv, mip); A.col = t.rgb * t.rgb; }
  if (gHas(4u)) { let t = textureSampleLevel(aLit, aS, uv, mip); A.lit = vec4f(lit.rgb * t.rgb, max(lit.a, t.a)); }
  if (gHas(8u)) { let t = textureSampleLevel(aNrm, aS, uv, mip).xyz * 2.0 - 1.0; let l = length(t); if (l > 0.1) { A.an = t / l; } }
  if (gHas(16u)) { A.aux = textureSampleLevel(aAux, aS, uv, mip); }
  return A;
}
fn gCorner(v: u32, mip: f32) -> Att {
  var uv = vec2f(0.0); var aux = vec4f(0.0);
  if (gHas(1u)) { uv = gUv(v); aux = unpack4x8unorm(bxb[v * 3u]); }
  return gAtt(uv, unpack4x8unorm(bvb[v * 7u + 4u]), unpack4x8unorm(bvb[v * 7u + 5u]), aux, gOct(gX(v, 0u)), mip);
}
fn gH(I: LodIn, off: vec3f, foot: f32, w: f32) -> f32 { var J = I; J.p = I.p + off; J.foot = foot; return clamp(lodRelief(J).h, -bu.sun.w, bu.sun.w) * w; }
fn gRest(T: Tri) -> Sm { return gW3(gUn(rest[T.r.x]), gUn(rest[T.r.y]), gUn(rest[T.r.z]), T.w); }

// One point of the dense source at spacing \`foot\`.
fn gPoint(T: Tri, foot: f32, scale: f32, lim: f32, isRest: bool) -> Sm {
  let p = gBase(T);
  var n = gMix3(gOct(gX(T.r.x, 0u)), gOct(gX(T.r.y, 0u)), gOct(gX(T.r.z, 0u)), T.w); n = n / max(length(n), 1e-6);
  let cw = gX2(T, 1u); let pb = gX2(T, 4u);
  let w = cw.y;
  if (w <= 0.002 || scale <= 0.0) { return gZero(); }
  let mip = max(log2(foot / bu.a.w), 0.0);
  let A0 = gCorner(T.r.x, mip); let A1 = gCorner(T.r.y, mip); let A2 = gCorner(T.r.z, mip);
  var I: LodIn;
  I.p = p; I.n = n; I.curv = cw.x; I.w = w; I.foot = foot; I.sun = bu.sun.xyz; I.px = pb.x; I.base = pb.y;
  I.an = gMix3(A0.an, A1.an, A2.an, T.w); I.col = gMix3(A0.col, A1.col, A2.col, T.w);
  I.lit = gMix4(A0.lit, A1.lit, A2.lit, T.w); I.aux = gMix4(A0.aux, A1.aux, A2.aux, T.w);
  if (!isRest && gHas(30u) && bu.d.y > 0.0) {
    let sm = dot(vec3f(f32(gX(T.r.x, 3u) & 1u), f32(gX(T.r.y, 3u) & 1u), f32(gX(T.r.z, 3u) & 1u)), T.w);
    let dw = bu.d.y * (1.0 - saturate(sm * 2.0));
    if (dw > 0.0) {
      let uv = gMix2(gUv(T.v.x), gUv(T.v.y), gUv(T.v.z), T.w);
      let lit = gMix4(unpack4x8unorm(bvb[T.v.x * 7u + 5u]), unpack4x8unorm(bvb[T.v.y * 7u + 5u]), unpack4x8unorm(bvb[T.v.z * 7u + 5u]), T.w);
      let aux = gMix4(unpack4x8unorm(bxb[T.v.x * 3u]), unpack4x8unorm(bxb[T.v.y * 3u]), unpack4x8unorm(bxb[T.v.z * 3u]), T.w);
      let col = gMix4(unpack4x8unorm(bvb[T.v.x * 7u + 4u]), unpack4x8unorm(bvb[T.v.y * 7u + 4u]), unpack4x8unorm(bvb[T.v.z * 7u + 4u]), T.w);
      let B = gAtt(uv, col, lit, aux, n, mip);
      I.an = mix(I.an, B.an, dw); I.col = mix(I.col, B.col, dw); I.lit = mix(I.lit, B.lit, dw); I.aux = mix(I.aux, B.aux, dw);
    }
  }
  I.an = I.an / max(length(I.an), 1e-6);
  if (gHas(1u)) { I.uv = gMix2(gUv(T.v.x), gUv(T.v.y), gUv(T.v.z), T.w); }
  I.bn = gMix3(unpack4x8snorm(bvb[T.r.x * 7u + 6u]).xyz, unpack4x8snorm(bvb[T.r.y * 7u + 6u]).xyz, unpack4x8snorm(bvb[T.r.z * 7u + 6u]).xyz, T.w);
  let amp = bu.sun.w; let ws = w * scale * bu.g.z;
  let O = lodRelief(I);
  let h = clamp(clamp(O.h, -amp, amp) * ws, -lim, lim);
  let side = clamp(clamp(O.side, vec3f(-amp), vec3f(amp)) * ws, vec3f(-lim), vec3f(lim));

  var sm3 = vec3f(0.0);
  if (bu.a.z > 0.0 && !isRest) {
    let P0 = gPos(T.r.x); let P1 = gPos(T.r.y); let P2 = gPos(T.r.z);
    let n0 = gOct(gX(T.r.x, 0u)); let n1 = gOct(gX(T.r.y, 0u)); let n2 = gOct(gX(T.r.z, 0u));
    sm3 = -(n0 * dot(p - P0, n0) * T.w.x + n1 * dot(p - P1, n1) * T.w.y + n2 * dot(p - P2, n2) * T.w.z) * (bu.a.z * w);
    let sl = length(sm3); let l2 = min(amp, pb.y * 0.3); if (sl > l2) { sm3 *= l2 / sl; }
  }

  let up = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(n.y) > 0.9);
  let tx = normalize(cross(up, n)); let ty = cross(n, tx);
  let sf = max(foot * bu.d.z, bu.d.w);
  var h0 = clamp(O.h, -amp, amp) * ws;
  if (sf < foot * 0.99) { h0 = gH(I, vec3f(0.0), sf, ws); }
  var tilt = vec3f(0.0);
  if (bu.c.x > 0.0) {
    let hx = gH(I, tx * sf, sf, ws); let hy = gH(I, ty * sf, sf, ws);
    tilt = -(tx * (hx - h0) + ty * (hy - h0)) / sf;
    let tl = length(tilt); if (tl > 1.6) { tilt *= 1.6 / tl; }
    tilt *= bu.c.x;
  }
  let w1 = min(ws, 1.0);
  tilt += O.tilt * (w1 * bu.h.z);
  { let tl = length(tilt); if (tl > 1.95) { tilt *= 1.95 / tl; } }

  var cav = mix(1.0, clamp(O.cav, 0.0, 1.9), w1);
  if (bu.b.w > 0.0) {
    let rad = max(foot * 6.0, bu.g.x);
    let hc = gH(I, vec3f(0.0), rad, ws);
    let dep = (hc - h0) / max(amp, 1e-4);
    cav *= clamp(1.0 - dep * bu.b.w, 0.4, 1.25);
  }
  let tone = mix(1.0, clamp(O.tone, 0.3, 1.9) * bu.c.z, w1);

  var vis = 1.0;
  let Ls = bu.sun.xyz; let nl = dot(n, Ls);
  if (nl > -0.1 && bu.b.z > 0.0) {
    var ts = Ls - n * nl; let tsl = length(ts);
    if (tsl > 0.05) {
      ts /= tsl; let rise = max(nl, 0.03) / tsl;
      let reach = min(amp * 1.2 / rise, bu.g.y);
      var occ = 0.0;
      var FS = array<f32, 4>(0.06, 0.18, 0.4, 0.8);
      for (var s = 0; s < 4; s++) {
        let d = max(reach * FS[s], sf * f32(s + 1));
        let hs = gH(I, ts * d, max(sf, d * 0.2), ws);
        let over = hs - (h0 + d * rise);
        occ = max(occ, smoothstep(-0.02 * d - 0.1 * sf, 0.05 * d + 0.25 * sf, over));
      }
      vis = 1.0 - occ * bu.b.z;
    }
  }
  vis *= mix(1.0, saturate(O.sun), w1);
  var form = max(length(tilt) * 1.6, max(length(n * h + side) / bu.h.y, (1.0 - cav) * 2.5));
  if (O.form >= 0.0) { form = O.form * w1; }
  if (bu.h.w > 0.0) { return Sm(n * h + side + sm3, vec3f(0.0), vec4f(0.5, 1.0, 0.5, w1)); }
  form = saturate(form * bu.h.x);
  return Sm(n * h + side + sm3, tilt, vec4f(cav * 0.5, vis, tone * 0.5, form));
}

// rest surface: one sample per base vertex
@compute @workgroup_size(64) fn settle(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) nw: vec3u, @builtin(local_invocation_index) li: u32) {
  let v = (wg.x + wg.y * nw.x) * 64u + li; if (v >= bu.f.y) { return; }
  let r = gX(v, 2u);
  var T: Tri; T.v = vec3u(r); T.r = vec3u(r); T.w = vec3f(1.0, 0.0, 0.0); T.e = vec3u(0u);
  let k = (gX(r, 3u) >> 4u) & 15u;
  let foot = max(bu.a.x * f32(1u << k), unpack2x16float(gX(r, 4u)).y);
  let q = gPk(gPoint(T, foot, bu.a.y, bu.c.w, true)); rest[v] = q; rext[v] = gExtra(gUn(q));
}

fn gAt(T: Tri, k: u32) -> Sm {
  for (var i = 0u; i < 3u; i++) { if (T.w[i] == 1.0 && ((gX(T.r[i], 3u) >> 4u) & 15u) <= k) { return gUn(rest[T.r[i]]); } }
  return gPoint(T, bu.a.x * f32(1u << k), 1.0, bu.sun.w * 2.0, false);
}

// job: x first triangle, y first sample of the block, z level | (triangles << 8), w first sample of this job in the block
@compute @workgroup_size(64) fn build(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) nw: vec3u, @builtin(local_invocation_index) li: u32) {
  let jb = wg.x + wg.y * nw.x + u32(bu.e.z); if (jb >= u32(bu.e.w)) { return; }
  let J = jobs[jb]; let L = J.z & 15u; let cnt = J.z >> 8u; let S = gNso(L);
  let g = J.w + li; if (g >= S * cnt) { return; }
  let t = J.x + g / S; var q = g % S;
  var m = 1u; for (var i = 1u; i < L; i++) { if (q >= gNso(i)) { m = i + 1u; } }
  q -= gNso(m - 1u);
  let N = 1u << m; let T = gTri(t, N, gIJ(N, q));
  let JT = gJ(t); let k = JT - m;
  var T1 = T; var T2 = T; var f = 0.0; var n2 = 1;
  for (var i = 0u; i < 3u; i++) {
    let a = (i + 1u) % 3u; let b = (i + 2u) % 3u;
    if (T.w[i] == 0.0 && T.w[a] < 1.0 && T.w[b] < 1.0 && T.e[i] < JT) {
      if (T.e[i] <= k) { n2 = 0; break; }
      let NE = f32(1u << (T.e[i] - k)); let x = T.w[b] * NE; let x0 = floor(x); f = x - x0;
      var w1 = T.w; w1[b] = x0 / NE; w1[a] = 1.0 - w1[b]; T1.w = w1;
      if (f > 0.0) { var w2 = T.w; w2[b] = (x0 + 1.0) / NE; w2[a] = 1.0 - w2[b]; T2.w = w2; n2 = 2; }
    }
  }
  var R = gZero(); var R2 = gZero();
  if (n2 == 0) { R = gRest(T); }
  for (var i = 0; i < n2; i++) { var Q = T1; if (i == 1) { Q = T2; } let r = gAt(Q, k); if (i == 0) { R = r; } else { R2 = r; } }
  if (n2 == 2) { R = gLerp(R, R2, f); }
  smp[J.y + g] = gPk(R);
}`;

//
export const TIE = /*wgsl*/ `${COMMON}
@group(0) @binding(11) var<storage, read_write> rest: array<vec4u>;
@group(0) @binding(12) var<storage, read_write> rext: array<vec4u>;
// vertices lying on a longer edge of the neighbouring patch follow that edge
@compute @workgroup_size(64) fn tie(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) nw: vec3u, @builtin(local_invocation_index) li: u32) {
  let i = (wg.x + wg.y * nw.x) * 64u + li; if (i >= bu.f.w) { return; }
  let o = bu.f.z + i * 4u; let v = bdat[o];
  let q = gPk(gLerp(gUn(rest[bdat[o + 1u]]), gUn(rest[bdat[o + 2u]]), f32(bdat[o + 3u]) / 65535.0)); rest[v] = q; rext[v] = gExtra(gUn(q));
}
`;

export const EMIT = /*wgsl*/ `${COMMON}
@group(0) @binding(5) var<storage, read> smp: array<vec4u>;
@group(0) @binding(6) var<storage, read> blb: array<vec4u>;
@group(0) @binding(7) var<storage, read> bnb: array<vec2u>;
@group(0) @binding(8) var<storage, read_write> ov: array<u32>;
@group(0) @binding(9) var<storage, read_write> oi: array<u32>;
@group(0) @binding(10) var<storage, read> rest: array<vec4u>;

fn gS(i: u32) -> Sm { return gUn(smp[i]); }
fn gSurf(T: Tri, base: u32, L: u32, m: u32, ij: vec2u) -> Sm {
  if (m == 0u) { return gW3(gUn(rest[T.r.x]), gUn(rest[T.r.y]), gUn(rest[T.r.z]), T.w); }
  let sh = L - m; let r = 1u << sh; let N = 1u << m; let o = base + gNso(m - 1u);
  let I = ij.x >> sh; let J = ij.y >> sh; let u = ij.x & (r - 1u); let v = ij.y & (r - 1u);
  if (u == 0u && v == 0u) { return gS(o + gIdx(N, I, J)); }
  let fu = f32(u) / f32(r); let fv = f32(v) / f32(r);
  let b = gS(o + gIdx(N, I + 1u, J)); let c = gS(o + gIdx(N, I, J + 1u));
  if (u + v <= r) { return gW3(gS(o + gIdx(N, I, J)), b, c, vec3f(1.0 - fu - fv, fu, fv)); }
  return gW3(gS(o + gIdx(N, I + 1u, J + 1u)), b, c, vec3f(fu + fv - 1.0, 1.0 - fv, 1.0 - fu));
}
fn gU8(o: u32, T: Tri) -> vec4f { return gMix4(unpack4x8unorm(bvb[T.v.x * 7u + o]), unpack4x8unorm(bvb[T.v.y * 7u + o]), unpack4x8unorm(bvb[T.v.z * 7u + o]), T.w); }
fn gS8(o: u32, T: Tri) -> vec4f { return gMix4(unpack4x8snorm(bvb[T.v.x * 7u + o]), unpack4x8snorm(bvb[T.v.y * 7u + o]), unpack4x8snorm(bvb[T.v.z * 7u + o]), T.w); }
fn gH4(a: vec2u) -> vec4f { return vec4f(unpack2x16float(a.x), unpack2x16float(a.y)); }
fn gP4(a: vec4f) -> vec2u { return vec2u(pack2x16float(a.xy), pack2x16float(a.zw)); }
@compute @workgroup_size(64) fn emit(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) nw: vec3u, @builtin(local_invocation_index) li: u32) {
  let jb = wg.x + wg.y * nw.x + u32(bu.e.z); if (jb >= u32(bu.e.w)) { return; }
  let J = jobs[jb * 2u]; let J2 = jobs[jb * 2u + 1u];
  let L = J.z & 15u; let cnt = J.z >> 8u; let V = gNvo(L); let N = 1u << L;
  let g = J.w + li;
  let Q = N * N;
  if (g < Q * cnt) {
    let tt = g / Q; let q = g % Q;
    var j = u32(max(floor(f32(N) - sqrt(max(f32(Q - q), 0.0))), 0.0)); j = min(j, N - 1u);
    if (j * (2u * N - j) > q) { j -= 1u; } else if (j + 1u < N && (j + 1u) * (2u * N - j - 1u) <= q) { j += 1u; }
    let s = q - j * (2u * N - j); let i = s >> 1u; let vb = J2.x + tt * V;
    let a = vb + gIdx(N, i, j); let b = a + 1u; let c = vb + gIdx(N, i, j + 1u);
    let o = J2.y + g * 3u;
    if ((s & 1u) == 0u) { oi[o] = a; oi[o + 1u] = b; oi[o + 2u] = c; } else { oi[o] = b; oi[o + 1u] = c + 1u; oi[o + 2u] = c; }
  }
  if (g >= V * cnt) { return; }
  let tt = g / V; let ij = gIJ(N, g % V); let t = J.x + tt; let T = gTri(t, N, ij);
  let p = gBase(T);
  var lam = max(log2(max(distance(p, bu.cam.xyz), 1e-3) / bu.cam.w), 0.0);
  if (bu.e.y > 0.0) { lam = 0.0; }
  lam = max(lam, gX2(T, 5u).x);
  let c = clamp(f32(gJ(t)) - lam, 0.0, f32(L));
  let m = min(u32(floor(c)), L); let base = J.y + tt * gNso((J.z >> 4u) & 15u);
  var S: Sm;
  if (m >= L) { S = gSurf(T, base, L, L, ij); }
  else {
    let f = saturate((c - f32(m)) / bu.e.x);
    if (f >= 1.0) { S = gSurf(T, base, L, m + 1u, ij); } else { S = gLerp(gSurf(T, base, L, m, ij), gSurf(T, base, L, m + 1u, ij), f * f * (3.0 - 2.0 * f)); }
  }
  if (lam > bu.g.w - 0.6 && f32(gJ(t)) > bu.g.w) { S = gLerp(S, gSurf(T, base, L, 0u, ij), smoothstep(bu.g.w - 0.6, bu.g.w, lam)); }
  let vi = J2.x + g; let C = bu.f.x;
  if (gHas(128u)) {
    // the gorge renderer's own layout: normals, two byte vectors and 16-bit uv
    let A = blb[T.v.x]; let B = blb[T.v.y]; let Cc = blb[T.v.z];
    let q = vi * 8u;
    ov[q] = bitcast<u32>(p.x); ov[q + 1u] = bitcast<u32>(p.y); ov[q + 2u] = bitcast<u32>(p.z);
    ov[q + 3u] = pack4x8snorm(gMix4(unpack4x8snorm(A.x), unpack4x8snorm(B.x), unpack4x8snorm(Cc.x), T.w));
    ov[q + 4u] = (pack4x8snorm(gMix4(unpack4x8snorm(A.y), unpack4x8snorm(B.y), unpack4x8snorm(Cc.y), T.w)) & 0xffffffu) | (A.y & 0xff000000u);
    ov[q + 5u] = pack4x8unorm(gMix4(unpack4x8unorm(A.z), unpack4x8unorm(B.z), unpack4x8unorm(Cc.z), T.w));
    ov[q + 6u] = pack4x8unorm(gMix4(unpack4x8unorm(A.w), unpack4x8unorm(B.w), unpack4x8unorm(Cc.w), T.w));
    if (gHas(256u)) {
      let uv = vec2u(clamp((gMix2(gUv(T.v.x), gUv(T.v.y), gUv(T.v.z), T.w) + 400.0) * (65535.0 / 2048.0) + 0.5, vec2f(0.0), vec2f(65535.0)));
      ov[q + 7u] = (uv.x >> 8u) | ((uv.x & 255u) << 8u) | ((uv.y >> 8u) << 16u) | ((uv.y & 255u) << 24u);
    } else { ov[q + 7u] = bnb[T.v.x].x; }
    let X = gExtra(S); let x = C * 16u + vi * 4u;
    ov[x] = X.x; ov[x + 1u] = X.y; ov[x + 2u] = X.z; ov[x + 3u] = X.w;
    return;
  }
  var o = vi * 7u;
  ov[o] = bitcast<u32>(p.x); ov[o + 1u] = bitcast<u32>(p.y); ov[o + 2u] = bitcast<u32>(p.z);
  ov[o + 3u] = gEnc(gMix3(gOct(bvb[T.v.x * 7u + 3u]), gOct(bvb[T.v.y * 7u + 3u]), gOct(bvb[T.v.z * 7u + 3u]), T.w));
  ov[o + 4u] = pack4x8unorm(gU8(4u, T)); ov[o + 5u] = pack4x8unorm(gU8(5u, T)); ov[o + 6u] = pack4x8snorm(gS8(6u, T));
  if (gHas(1u)) {
    o = C * 7u + vi * 3u;
    ov[o] = pack4x8unorm(gMix4(unpack4x8unorm(bxb[T.v.x * 3u]), unpack4x8unorm(bxb[T.v.y * 3u]), unpack4x8unorm(bxb[T.v.z * 3u]), T.w));
    let uv = gMix2(gUv(T.v.x), gUv(T.v.y), gUv(T.v.z), T.w); ov[o + 1u] = bitcast<u32>(uv.x); ov[o + 2u] = bitcast<u32>(uv.y);
  }
  if (gHas(32u)) {
    o = C * 10u + vi * 4u;
    let A = blb[T.v.x]; let B = blb[T.v.y]; let Cc = blb[T.v.z];
    let la = gP4(gMix4(gH4(A.xy), gH4(B.xy), gH4(Cc.xy), T.w)); let lb = gP4(gMix4(gH4(A.zw), gH4(B.zw), gH4(Cc.zw), T.w));
    ov[o] = la.x; ov[o + 1u] = la.y; ov[o + 2u] = lb.x; ov[o + 3u] = lb.y;
  }
  if (gHas(64u)) {
    o = C * 14u + vi * 2u;
    let A = bnb[T.v.x]; let B = bnb[T.v.y]; let Cc = bnb[T.v.z];
    ov[o] = pack4x8unorm(gMix4(unpack4x8unorm(A.x), unpack4x8unorm(B.x), unpack4x8unorm(Cc.x), T.w));
    ov[o + 1u] = pack4x8unorm(gMix4(unpack4x8unorm(A.y), unpack4x8unorm(B.y), unpack4x8unorm(Cc.y), T.w));
  }
  o = C * 16u + vi * 4u; let X = gExtra(S);
  ov[o] = X.x; ov[o + 1u] = X.y; ov[o + 2u] = X.z; ov[o + 3u] = X.w;
}`;
