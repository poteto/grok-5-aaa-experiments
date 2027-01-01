export const dataWGSL = (T0, nD) => /* wgsl */ `
const CLOD_T: u32 = ${T0}u;
const CLOD_ND: u32 = ${nD}u;
fn clodF(i: u32) -> f32 { return bitcast<f32>(clodB[i]); }
fn clodPos(w: u32) -> vec3f { let o = w * 8u; return vec3f(clodF(o), clodF(o + 1u), clodF(o + 2u)); }
fn clodDir(w: u32) -> vec3f { return octDecode(unpack2x16snorm(clodB[w * 8u + 3u])); }
struct ClodV { P: vec3f, D: vec3f, a: vec4f, b: vec4f, dmg: f32 };
fn clodV(w: u32) -> ClodV {
  let o = w * 8u; var v: ClodV;
  v.P = vec3f(clodF(o), clodF(o + 1u), clodF(o + 2u)); v.D = octDecode(unpack2x16snorm(clodB[o + 3u]));
  v.a = unpack4x8unorm(clodB[o + 4u]); v.b = unpack4x8unorm(clodB[o + 5u]); v.dmg = f32((clodB[o + 7u] >> 8u) & 255u) / 255.0;
  return v;
}
fn clodFaceOf(w: u32) -> u32 { return clodB[CLOD_U + w * 2u]; }
fn clodSharp(w: u32) -> f32 { return bitcast<f32>(clodB[CLOD_U + w * 2u + 1u]); }
fn clodTri(t: u32) -> vec3u { let o = CLOD_T + t * 8u; return vec3u(clodB[o], clodB[o + 1u], clodB[o + 2u]); }
`;

export const FIELD = /* wgsl */ `
var<private> clodFace: u32;
fn clodIn(A: ClodV, B: ClodV, C: ClodV, w: vec3f, fp: f32) -> LodIn {
  var I: LodIn;
  let a = A.a * w.x + B.a * w.y + C.a * w.z; let b = A.b * w.x + B.b * w.y + C.b * w.z;
  I.P = A.P * w.x + B.P * w.y + C.P * w.z; I.N = normalize(A.D * w.x + B.D * w.y + C.D * w.z);
  I.fp = fp; I.amp = lodAmp(I.P);
  I.fresh = a.x; I.wear = a.y; I.cav = a.z; I.turf = a.w; I.flow = b.x; I.expo = b.y; I.curv = b.z * 2.0 - 1.0;
  I.dmg = 0.5;
  I.cover = 0.0; I.face = clodFace;
  if (I.turf > 0.004) { I.cover = saturate(turfCover(I)); }
  return I;
}
`;

export const GRID = /* wgsl */ `
fn clodIdx(i: u32, j: u32, S: u32) -> u32 { return ((j * (2u * S + 3u - j)) >> 1u) + i; }
fn clodNV(L: u32) -> u32 { let S = 1u << L; return ((S + 1u) * (S + 2u)) >> 1u; }
fn clodIJ(n: u32, S: u32) -> vec2u {
  let b = f32(2u * S + 3u);
  var j = u32(max(floor((b - sqrt(max(b * b - 8.0 * f32(n), 0.0))) * 0.5), 0.0));
  if (j > 0u && clodIdx(0u, j, S) > n) { j -= 1u; }
  if (j < S && clodIdx(0u, j + 1u, S) <= n) { j += 1u; }
  return vec2u(n - clodIdx(0u, j, S), j);
}
fn clodBirth(i: u32, j: u32, L: u32) -> u32 { let m = (i | j) | (1u << L); return L - countTrailingZeros(m); }
fn clodPar(i: u32, j: u32, L: u32, b: u32) -> vec2i {
  let s = i32(1u << (L - b)); let oi = (i32(i) & s) != 0; let oj = (i32(j) & s) != 0;
  if (oi && oj) { return vec2i(s, -s); }
  if (oi) { return vec2i(s, 0); }
  return vec2i(0, s);
}
`;

export const GEN = /* wgsl */ `
@group(1) @binding(0) var<storage, read_write> clodB: array<u32>;
@group(1) @binding(1) var<storage, read_write> clodH: array<f32>;
@group(1) @binding(2) var<storage, read_write> clodE: array<vec4f>;
@group(1) @binding(3) var<uniform> clodG: vec4u;   //
`;

export const GEN_MAIN = /* wgsl */ `
fn clodFp(w: u32) -> f32 { return f32(clodB[w * 8u + 7u] >> 16u) / 20000.0; }
fn clodSrc(w: u32) -> u32 { return clodB[w * 8u + 7u] & 255u; }

@compute @workgroup_size(64) fn zone(@builtin(global_invocation_id) g: vec3u) {
  let w = g.x + g.y * 65535u * 64u; if (w >= clodG.z) { return; }
  let v = clodV(w); let z = saturate(lodZone(v.P, v.a.x, v.a.z));
  clodB[w * 8u + 7u] = (clodB[w * 8u + 7u] & 0xffff00ffu) | (u32(z * 255.0 + 0.5) << 8u);
}

var<private> clodSh: f32;
fn clodHeight(A: ClodV, B: ClodV, C: ClodV, w: vec3f, fp: f32) -> f32 {
  let k = A.b.w * w.x + B.b.w * w.y + C.b.w * w.z;
  if (k <= 0.0) { return 0.0; }
  let I = clodIn(A, B, C, w, fp);
  var h = 0.0;
  if (I.cover < 0.999) { h = rockH(I) + clodSh * CLOD_SHARP; }
  if (I.cover > 0.001) { h = mix(h, turfH(I), I.cover); }
  return clamp(h, -I.amp, I.amp) * k;
}

fn clodEdgeH(X: ClodV, Y: ClodV, ia: u32, ib: u32, fx: f32, fy: f32, r: f32) -> f32 {
  clodFace = clodFaceOf(select(ia, ib, r >= 1.0)); clodSh = mix(clodSharp(ia), clodSharp(ib), r);
  if (r <= 0.0) { return clodHeight(X, X, X, vec3f(1.0, 0.0, 0.0), fx); }
  if (r >= 1.0) { return clodHeight(Y, Y, Y, vec3f(1.0, 0.0, 0.0), fy); }
  return clodHeight(X, Y, Y, vec3f(1.0 - r, r, 0.0), mix(fx, fy, r));
}

//
@compute @workgroup_size(64) fn gen(@builtin(global_invocation_id) g: vec3u) {
  let L = clodG.w; let S = 1u << L; let nv = clodNV(L);
  let n = g.x + g.y * 32768u * 64u; let q = n / nv; if (q >= clodG.y) { return; }
  let t = clodG.x + q; let s = n % nv; let o = CLOD_T + t * 8u;
  let tw = clodTri(t); let ij = clodIJ(s, S);
  let A = clodV(tw.x); let B = clodV(tw.y); let C = clodV(tw.z);
  let fa = clodFp(tw.x); let fb = clodFp(tw.y); let fc = clodFp(tw.z);
  let u = f32(ij.x) / f32(S); let v = f32(ij.y) / f32(S);
  var h: f32;
  clodFace = clodFaceOf(tw.x); clodSh = clodSharp(tw.x) * (1.0 - u - v) + clodSharp(tw.y) * u + clodSharp(tw.z) * v;
  //
  let e0 = ij.y == 0u; let e1 = ij.x + ij.y == S; let e2 = ij.x == 0u;
  if (e0 || e1 || e2) {
    var ia = tw.x; var ib = tw.y; var X = A; var Y = B; var fx = fa; var fy = fb; var r = u;
    if (!e0 && e1) { ia = tw.y; ib = tw.z; X = B; Y = C; fx = fb; fy = fc; r = v; }
    else if (!e0 && e2) { ia = tw.x; ib = tw.z; X = A; Y = C; fx = fa; fy = fc; r = v; }
    if (ib < ia) { let ti = ia; ia = ib; ib = ti; let tv = X; X = Y; Y = tv; let tf = fx; fx = fy; fy = tf; r = 1.0 - r; }
    let le = max(clodSrc(ia), clodSrc(ib));
    if (r <= 0.0 || r >= 1.0) {
      //
      if (r >= 1.0) { X = Y; fx = fy; ia = ib; }
      clodFace = clodFaceOf(ia); clodSh = clodSharp(ia);
      h = clodHeight(X, X, X, vec3f(1.0, 0.0, 0.0), fx);
    } else if (le < L) {
      let se = f32(1u << le); let x = r * se; let x0 = min(floor(x), se - 1.0); let f = x - x0;
      let h0 = clodEdgeH(X, Y, ia, ib, fx, fy, x0 / se);
      if (f <= 0.0) { h = h0; } else { h = mix(h0, clodEdgeH(X, Y, ia, ib, fx, fy, (x0 + 1.0) / se), f); }
    } else { h = clodEdgeH(X, Y, ia, ib, fx, fy, r); }
  } else {
    let w = vec3f(1.0 - u - v, u, v);
    h = clodHeight(A, B, C, w, fa * w.x + fb * w.y + fc * w.z);
  }
  clodH[clodB[o + 6u] + s] = h;
}

//
fn clodCoarse(base: u32, i: u32, j: u32, L: u32, l: u32) -> f32 {
  let S = 1u << L; let st = 1u << (L - l);
  let i0 = (i / st) * st; let j0 = (j / st) * st; let fi = f32(i - i0) / f32(st); let fj = f32(j - j0) / f32(st);
  if (fi + fj <= 1.0) {
    let a = clodH[base + clodIdx(i0, j0, S)];
    if (fi + fj == 0.0) { return a; }
    let b = clodH[base + clodIdx(i0 + st, j0, S)]; let c = clodH[base + clodIdx(i0, j0 + st, S)];
    return a + (b - a) * fi + (c - a) * fj;
  }
  let d = clodH[base + clodIdx(i0 + st, j0 + st, S)]; let b = clodH[base + clodIdx(i0 + st, j0, S)]; let c = clodH[base + clodIdx(i0, j0 + st, S)];
  return d + (c - d) * (1.0 - fi) + (b - d) * (1.0 - fj);
}

@compute @workgroup_size(64) fn measure(@builtin(global_invocation_id) g: vec3u) {
  let t = g.x + g.y * 32768u * 64u; if (t >= CLOD_ND) { return; }
  let o = CLOD_T + t * 8u; let base = clodB[o + 6u]; let L = clodB[o + 7u] & 255u; let S = 1u << L;
  var e = vec4f(0.0);
  for (var l = 0u; l < L; l++) {
    var mx = 0.0; var ss = 0.0; var n = 0.0;
    for (var j = 0u; j <= S; j++) { for (var i = 0u; i + j <= S; i++) {
      let d = abs(clodH[base + clodIdx(i, j, S)] - clodCoarse(base, i, j, L, l));
      mx = max(mx, d); ss += d * d; n += 1.0;
    } }
    e[l] = mix(sqrt(ss / n), mx, CLOD_PEAK);
  }
  clodE[t] = e;
}
`;

const UNI = /* wgsl */ `
struct ClodU {
  pl: array<vec4f, 6>,
  eye: vec4f,
  fwd: vec4f,
  cfg: vec4f,
  cnt: vec4u,
  cap: vec4u,
  lim: vec4u,
  sel: vec4f,
  sel2: vec4f,
};
`;
const ERR = /* wgsl */ `
fn clodErr(w: u32) -> vec4f { let e = unpack4x8unorm(clodB[w * 8u + 6u]); return e * e * 2.4; }
fn clodSrc(w: u32) -> u32 { return clodB[w * 8u + 7u] & 255u; }
fn clodLen(w: u32) -> f32 { let e = clodB[w * 8u + 7u]; return f32(e >> 16u) / 20000.0 * f32(1u << (e & 255u)); }
`;

export const CULL =
  UNI +
  ERR +
  /* wgsl */ `
struct ClodC { c: vec4f, cone: vec4f, r: vec4u, e: vec4f };   //
@group(0) @binding(0) var<uniform> U: ClodU;
@group(0) @binding(1) var<storage, read> clodB: array<u32>;
@group(0) @binding(2) var<storage, read> clodC: array<ClodC>;
@group(0) @binding(3) var<storage, read_write> clodJ: array<u32>;
@group(0) @binding(4) var<storage, read_write> clodA: array<atomic<u32>>;
@group(0) @binding(5) var<storage, read_write> clodQ: array<vec2u>;

fn clodPick(e: vec4f, px: f32, lmax: u32) -> u32 {
  let tau = U.fwd.w;
  if (tau <= 0.0) { return lmax * 60u; }
  var l = 0u;
  while (l < lmax) { if (e[min(l, 3u)] * px <= tau) { break; } l++; }
  if (l == 0u) { return 0u; }
  let r = e[min(l - 1u, 3u)] * px / tau;
  return (l - 1u) * 60u + u32(round(clamp((r - 1.0) / U.cfg.y, 0.02, 1.0) * 60.0));
}
fn clodPx(p: vec3f) -> f32 { return U.eye.w / max(dot(p - U.eye.xyz, U.fwd.xyz), 0.5); }
//
fn clodEdge(a0: u32, b0: u32, pa0: vec3f, pb0: vec3f) -> u32 {
  let sw = b0 < a0; let a = select(a0, b0, sw); let b = select(b0, a0, sw); let pa = select(pa0, pb0, sw); let pb = select(pb0, pa0, sw);
  let lmax = max(clodSrc(a), clodSrc(b));
  if (U.fwd.w <= 0.0) { return lmax * 60u; }
  let m = (pa + pb) * 0.5;
  var e = max(clodErr(a), clodErr(b));
  //
  let D = normalize(clodDir(a) + clodDir(b)); let c = abs(dot(D, normalize(m - U.eye.xyz)));
  let side = sqrt(max(1.0 - c * c, 0.0));
  e *= mix(1.0, max(side, U.sel2.x), U.sel.y);
  //
  let len = 0.5 * (clodLen(a) + clodLen(b));
  e = min(e, U.sel.x * len * vec4f(1.0, 0.5, 0.25, 0.125));
  return clodPick(e, clodPx(m), lmax);
}

var<workgroup> wgN: atomic<u32>;
var<workgroup> wgM: atomic<u32>;
var<workgroup> wgBase: vec2u;
var<workgroup> wgVis: u32;

@compute @workgroup_size(64) fn cull(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let ci = wg.x + wg.y * 32768u;
  if (ci >= U.cnt.x) { return; }
  let C = clodC[ci];
  let plain = (C.r.w & 1u) != 0u; let two = C.r.w != 1u;
  let slotA = select(1u, 2u, two); let offJ = select(0u, U.cnt.w, two);
  if (li == 0u) {
    var vis = 1u;
    if ((C.r.z & U.cnt.z) == 0u) { vis = 0u; }
    for (var k = 0; k < 5; k++) { if (dot(U.pl[k].xyz, C.c.xyz) + U.pl[k].w < -C.c.w) { vis = 0u; } }
    let d = C.c.xyz - U.eye.xyz; let dl = max(length(d), 1e-3);
    if (C.cone.w < 1.0 && dot(d / dl, C.cone.xyz) >= C.cone.w + C.c.w / dl) { vis = 0u; }
    if (U.cfg.w < 0.5) { vis = 1u; }
    //
    let near = U.eye.w / max(dot(d, U.fwd.xyz) - C.c.w, 0.5);
    if (vis == 1u && (plain || (U.fwd.w > 0.0 && C.e.x * near <= U.fwd.w))) { vis = 2u; wgBase = vec2u(0u, atomicAdd(&clodA[slotA], C.r.y * 3u)); }
    wgVis = vis; atomicStore(&wgN, 0u); atomicStore(&wgM, 0u);
  }
  let vis = workgroupUniformLoad(&wgVis);
  if (vis == 0u) { return; }
  if (vis == 2u) {
    let b0 = wgBase.y + offJ;
    for (var n = li; n < C.r.y; n += 64u) {
      let t = C.r.x + n; let o = select(CLOD_T + CLOD_ND * 5u + t * 3u - 3u, CLOD_T + t * 8u, t < CLOD_ND); let at = b0 + n * 3u;
      clodJ[at] = clodB[o + 3u]; clodJ[at + 1u] = clodB[o + 4u]; clodJ[at + 2u] = clodB[o + 5u];
    }
    return;
  }
  for (var s = 0u; s < C.r.y; s += 64u) {
    let n = s + li; let t = C.r.x + n;
    var cnt = 0u; var L = 0u; var slot = 0u; var live = false; var st = 0u; var pat = 0u;
    let o = CLOD_T + t * 8u;
    if (n < C.r.y) {
      let tw = clodTri(t); let a = clodPos(tw.x); let b = clodPos(tw.y); let c = clodPos(tw.z);
      let fn0 = cross(b - a, c - a) * CLOD_SIGN; let vd = (a + b + c) / 3.0 - U.eye.xyz;
      let facing = dot(fn0, vd) * inverseSqrt(max(dot(fn0, fn0) * dot(vd, vd), 1e-20));
      let hid = U.sel.w > 0.5 && (clodB[CLOD_V + t] & U.cnt.z) == 0u;
      if (U.cfg.w < 0.5 || (!hid && (facing < U.sel.z || (clodB[o + 7u] & 256u) != 0u))) {
        live = true;
        let c0 = clodEdge(tw.x, tw.y, a, b); let c1 = clodEdge(tw.y, tw.z, b, c); let c2 = clodEdge(tw.x, tw.z, a, c);
        L = (max(c0, max(c1, c2)) + 59u) / 60u;
        if (L > 0u) {
          cnt = 3u << (2u * L); slot = atomicAdd(&wgN, cnt); st = c0 | (c1 << 8u) | (c2 << 16u) | (L << 24u);
          let l0 = (c0 + 59u) / 60u; let l1 = (c1 + 59u) / 60u; let l2 = (c2 + 59u) / 60u;
          if (min(l0, min(l1, l2)) < L) { pat = CLOD_P + (((L - 1u) * 125u) + l0 * 25u + l1 * 5u + l2) * 2u; }
        }
        else { slot = atomicAdd(&wgM, 3u); }
      }
    }
    workgroupBarrier();
    if (li == 0u) { wgBase = vec2u(atomicAdd(&clodA[0], atomicLoad(&wgN)), atomicAdd(&clodA[2], atomicLoad(&wgM))); }
    let base = workgroupUniformLoad(&wgBase);
    if (live) {
      if (L == 0u) { let at = U.cnt.w + base.y + slot; clodJ[at] = clodB[o + 3u]; clodJ[at + 1u] = clodB[o + 4u]; clodJ[at + 2u] = clodB[o + 5u]; }
      else {
        let at = base.x + slot;
        if (at + cnt > U.cnt.y) { atomicAdd(&clodA[12], 1u); }
        else {
          var done = false;
          if (pat != 0u && U.sel2.y > 0.0 && atomicLoad(&clodA[3]) < u32(U.sel2.y)) {
            //
            let po = clodB[pat]; let pn = clodB[pat + 1u]; let j0 = atomicAdd(&clodA[3], pn);
            let capJ = u32(U.sel2.y);
            if (j0 < capJ && j0 + pn > capJ) { for (var k = j0; k < capJ; k++) { clodJ[U.cnt.w + CLOD_J1 + k] = 0u; } }
            if (j0 + pn <= capJ) {
              let q = atomicAdd(&clodA[4], 1u); clodQ[CLOD_QS + q] = vec2u(t, st); atomicAdd(&clodA[15u + L], 1u);
              let jb = U.cnt.w + CLOD_J1 + j0; let id = q << 10u;
              for (var k = 0u; k < pn; k++) { clodJ[jb + k] = id | clodB[po + k]; }
              done = true;
            }
          }
          if (!done) { let q = atomicAdd(&clodA[7u + L], 1u); clodQ[U.cap[L - 1u] + q] = vec2u(t, st); }
        }
      }
    }
    workgroupBarrier();
    if (li == 0u) { atomicStore(&wgN, 0u); atomicStore(&wgM, 0u); }
  }
}
`;

export const FINISH =
  UNI +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> U: ClodU;
@group(0) @binding(1) var<storage, read_write> clodA: array<u32>;
@group(0) @binding(2) var<storage, read_write> clodD: array<u32>;
@compute @workgroup_size(1) fn finish() {
  clodD[24] = min(clodA[1], U.cnt.w); clodD[25] = 1u; clodD[26] = 0u; clodD[27] = 0u; clodD[28] = 0u;
  clodD[32] = min(clodA[2], CLOD_J1); clodD[33] = 1u; clodD[34] = U.cnt.w; clodD[35] = 0u; clodD[36] = 0u;
  clodD[40] = min(clodA[3], u32(U.sel2.y)); clodD[41] = 1u; clodD[42] = U.cnt.w + CLOD_J1; clodD[43] = 0u; clodD[44] = 0u;
  var first = 0u;
  for (var l = 0u; l < 4u; l++) {
    let n = 3u << (2u * l + 2u);
    clodD[l * 5u] = n; clodD[l * 5u + 1u] = min(clodA[8u + l], U.lim[l]); clodD[l * 5u + 2u] = first; clodD[l * 5u + 3u] = 0u; clodD[l * 5u + 4u] = 0u;
    first += n;
  }
}
`;

export const CORNER = /* wgsl */ `
@group(0) @binding(0) var<storage, read> clodB: array<u32>;
@group(0) @binding(1) var<storage, read> clodH: array<f32>;
@group(0) @binding(2) var<storage, read_write> clodX: array<vec4u>;
`;
export const CORNER_MAIN = /* wgsl */ `
@compute @workgroup_size(64) fn corner(@builtin(global_invocation_id) g: vec3u) {
  let t = g.x + g.y * 32768u * 64u; if (t >= CLOD_ND) { return; }
  let o = CLOD_T + t * 8u; let base = clodB[o + 6u]; let L = clodB[o + 7u] & 255u; let S = 1u << L;
  var s = array<u32, 3>(0u, S, clodIdx(0u, S, S));
  for (var k = 0u; k < 3u; k++) {
    let w = clodB[o + k] * 8u; let b = clodB[w + 5u]; let e = clodB[w + 7u]; let x = clodB[o + 3u + k] * 3u;
    clodX[x] = vec4u(clodB[w], clodB[w + 1u], clodB[w + 2u], clodB[w + 3u]);
    let sn = clodB[CLOD_U + CLOD_NW * 2u + clodB[o + 3u + k]];
    if (sn != 0u) { clodX[x + 1u].x = sn; }
    clodX[x + 2u] = vec4u(bitcast<u32>(clodH[base + s[k]]), (b >> 24u) | (((b >> 16u) & 255u) << 8u) | ((e & 255u) << 24u), clodFaceOf(clodB[o + k]) | 0x80000000u, 0u);
  }
}
`;

export const DRAW =
  UNI +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> U: ClodU;
@group(1) @binding(1) var<storage, read> clodB4: array<vec4u>;
@group(1) @binding(2) var<storage, read> clodH: array<f32>;
@group(1) @binding(3) var<storage, read> clodX: array<vec4u>;
@group(1) @binding(4) var<storage, read> clodQ: array<vec2u>;
`;
export const DRAW_MAIN = /* wgsl */ `
fn clodHs(base: u32, i: i32, j: i32, S: u32) -> f32 { return clodH[base + clodIdx(u32(i), u32(j), S)]; }
fn clodM(base: u32, i: u32, j: u32, Ls: u32, Lc: u32, w: f32) -> f32 {
  let S = 1u << Ls; let h = clodH[base + clodIdx(i, j, S)];
  if (Lc == 0u || w >= 1.0) { return h; }
  if (clodBirth(i, j, Ls) < Lc) { return h; }
  let d = clodPar(i, j, Ls, Lc);
  let c = 0.5 * (clodHs(base, i32(i) + d.x, i32(j) + d.y, S) + clodHs(base, i32(i) - d.x, i32(j) - d.y, S));
  return mix(c, h, w);
}
fn clodOct(x: u32) -> vec3f { return octDecode(unpack2x16snorm(x)); }

struct GO { @location(0) a: vec4f, @location(1) b: vec2f, @location(2) c: vec4f, @location(3) d: vec4f, @location(4) e: vec2f };
fn clodPack(x: u32) -> f32 { return bitcast<f32>(0x20000000u | (x & 0x0fffffffu)); }
fn clodQ8(x: f32, n: f32) -> u32 { return u32(saturate(x) * n + 0.5); }
fn clodFrag(n: vec4f, a0: vec4f, a1: vec4f, d: vec4f, e: vec4f, id: u32, ff: bool, bc: vec2f) -> GO {
  var o: GO;
  let code = select(0u, 64u, ff == (CLOD_MARK == 64u)) | select(0u, 128u, CLOD_MARK == 128u);
  o.a = vec4f(normalize(n.xyz), f32(code)); o.b = vec2f(e.x + 1000.0, e.y); o.c = vec4f(a0.xyz, 0.0); o.d = a1; o.e = e.zw;
  let dbg = U.cfg.z > 0.5;
  if (n.w > 0.004 || dbg) {
    let oc = octEncode(normalize(d.xyz + vec3f(0.0, 1e-6, 0.0))) * 0.5 + 0.5;
    var hb = clodQ8(d.w / 6.8 + 0.5, 510.0);
    if (dbg && U.cfg.z < 2.5) {
      let g = fract(bc);
      let ed = min(min(min(g.x, 1.0 - g.x), min(g.y, 1.0 - g.y)), abs(g.x + g.y - 1.0) * 0.7);
      hb = select(((id >> 16u) & 7u) | (((id >> 20u) & 7u) << 3u), 63u, (id >> 24u) != 0u) | (clodQ8(ed * 4.0, 7.0) << 6u);
    }
    let face = id & 0xffffu;
    o.b = vec2f(clodPack(clodQ8(oc.x, 511.0) | (clodQ8(oc.y, 511.0) << 9u) | ((face & 1023u) << 18u)),
                clodPack(clodQ8(e.x, 63.0) | (clodQ8(e.y, 15.0) << 6u) | (hb << 10u) | (clodQ8(a0.w, 31.0) << 19u) | (((face >> 10u) & 15u) << 24u)));
    o.a.w = f32(code | 256u); o.c.w = n.w;
  }
  return o;
}
fn clodVel(hp: vec4f) -> vec2f { return velocityFromClip(frame.viewProjNJ * hp, frame.prevViewProjNJ * hp); }

struct VO { @builtin(position) @invariant pos: vec4f, @location(0) n: vec4f, @location(1) a0: vec4f, @location(2) a1: vec4f,
  @location(3) d: vec4f, @location(4) e: vec4f, @location(5) @interpolate(flat) id: u32 };

@vertex fn vsS(@builtin(vertex_index) vi: u32) -> VO {
  var o: VO; let x = vi * 2u + min(vi, CLOD_XD); let X = clodX[x]; let Y = clodX[x + 1u];
  var p = bitcast<vec3f>(X.xyz); let n = clodOct(Y.x); let a = unpack4x8unorm(Y.y);
  o.n = vec4f(n, 0.0); o.a0 = vec4f(a.yzw, 0.0); o.a1 = unpack4x8unorm(Y.z);
  o.id = 1u << 24u; o.d = vec4f(n, 0.0);
  if (vi < CLOD_XD) {
    let Z = clodX[x + 2u];
    let D = clodOct(X.w); let h = bitcast<f32>(Z.x) * U.cfg.x; let m = unpack4x8unorm(Z.y);
    p = p + D * h; o.d = vec4f(D, h); o.n.w = m.x; o.a0.w = m.y; o.id = (Z.z & 0xffffu) | ((Z.y >> 24u) << 20u);
  }
  let hp = vec4f(p, 1.0); o.pos = frame.viewProj * hp;
  o.e = vec4f(unpack2x16float(Y.w), clodVel(hp));
  return o;
}
@fragment fn fsS(i: VO, @builtin(front_facing) ff: bool) -> GO { return clodFrag(i.n, i.a0, i.a1, i.d, i.e, i.id, ff, vec2f(0.0)); }

struct VP { @builtin(position) @invariant pos: vec4f, @location(0) q: vec3f, @location(1) vel: vec2f, @location(2) @interpolate(flat) t: u32 };

fn clodEP(X: vec3f, Y: vec3f, DX: vec3f, DY: vec3f, r: f32, h: f32) -> vec3f {
  if (r <= 0.0) { return X + DX * h; }
  if (r >= 1.0) { return Y + DY * h; }
  return X * (1.0 - r) + Y * r + normalize(DX * (1.0 - r) + DY * r) * h;
}

fn clodVert(Q: vec2u, gi: u32, gj: u32) -> VP {
  let t = Q.x; let st = Q.y; let L = (st >> 24u) & 7u;
  let T0 = clodB4[(CLOD_T >> 2u) + t * 2u]; let T1 = clodB4[(CLOD_T >> 2u) + t * 2u + 1u];
  let base = T1.z; let Ls = T1.w & 255u; let Ss = 1u << Ls;
  let i = gi << (Ls - L); let j = gj << (Ls - L);
  let c0 = st & 255u; let c1 = (st >> 8u) & 255u; let c2 = (st >> 16u) & 255u;
  let u = f32(i) / f32(Ss); let v = f32(j) / f32(Ss);
  let PA = clodX[T0.w * 3u]; let PB = clodX[T1.x * 3u]; let PC = clodX[T1.y * 3u];
  let A = bitcast<vec3f>(PA.xyz); let B = bitcast<vec3f>(PB.xyz); let C = bitcast<vec3f>(PC.xyz);
  var h: f32; var p: vec3f;
  let e0 = j == 0u; let e1 = i + j == Ss; let e2 = i == 0u;
  let birth = clodBirth(i, j, Ls);
  if (birth == 0u) {
    h = clodH[base + clodIdx(i, j, Ss)] * U.cfg.x; var K = PA;
    if (i == Ss) { K = PB; } else if (j == Ss) { K = PC; }
    p = bitcast<vec3f>(K.xyz) + clodOct(K.w) * h;
  } else if (e0 || e1 || e2) {
    var ia = T0.x; var ib = T0.y; var KX = PA; var KY = PB; var cq = c0; var dir = vec2i(1, 0); var al = i;
    if (!e0 && e1) { ia = T0.y; ib = T0.z; KX = PB; KY = PC; cq = c1; dir = vec2i(-1, 1); al = j; }
    else if (!e0) { ib = T0.z; KY = PC; cq = c2; dir = vec2i(0, 1); al = j; }
    let sw = ib < ia;
    if (sw) { let tk = KX; KX = KY; KY = tk; }
    let X = bitcast<vec3f>(KX.xyz); let Y = bitcast<vec3f>(KY.xyz); let DX = clodOct(KX.w); let DY = clodOct(KY.w);
    let Lc = (cq + 59u) / 60u; let mw = f32(cq + 60u - Lc * 60u) / 60.0;
    if (birth <= Lc) {
      h = clodM(base, i, j, Ls, Lc, mw) * U.cfg.x;
      let r = f32(select(al, Ss - al, sw)) / f32(Ss);
      p = X * (1.0 - r) + Y * r + normalize(DX * (1.0 - r) + DY * r) * h;
    } else {
      let sg = 1u << (Ls - Lc); let f = al & (sg - 1u); let g = sg - f;
      let h0 = clodM(base, u32(i32(i) - dir.x * i32(f)), u32(i32(j) - dir.y * i32(f)), Ls, Lc, mw) * U.cfg.x;
      let h1 = clodM(base, u32(i32(i) + dir.x * i32(g)), u32(i32(j) + dir.y * i32(g)), Ls, Lc, mw) * U.cfg.x;
      let a0 = al - f; let a1 = al + g; let k = f32(f) / f32(sg);
      p = mix(clodEP(X, Y, DX, DY, f32(select(a0, Ss - a0, sw)) / f32(Ss), h0), clodEP(X, Y, DX, DY, f32(select(a1, Ss - a1, sw)) / f32(Ss), h1), k);
      h = mix(h0, h1, k);
    }
  } else {
    let cq = max(c0, max(c1, c2)); let Lc = (cq + 59u) / 60u; let w0 = 1.0 - u - v;
    h = clodM(base, i, j, Ls, Lc, f32(cq + 60u - Lc * 60u) / 60.0) * U.cfg.x;
    p = A * w0 + B * u + C * v + normalize(clodOct(PA.w) * w0 + clodOct(PB.w) * u + clodOct(PC.w) * v) * h;
  }
  var o: VP; let hp = vec4f(p, 1.0); o.pos = frame.viewProj * hp;
  o.q = vec3f(u, v, h); o.vel = clodVel(hp); o.t = t | (L << 28u);
  return o;
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VP {
  return clodVert(clodQ[U.cap[(vi >> 12u) - 1u] + ii], vi & 31u, (vi >> 5u) & 31u);
}
@vertex fn vsJ(@builtin(vertex_index) vi: u32) -> VP { return clodVert(clodQ[CLOD_QS + (vi >> 10u)], vi & 31u, (vi >> 5u) & 31u); }

@fragment fn fs(i: VP, @builtin(front_facing) ff: bool) -> GO {
  let t = i.t & 0xfffffffu; let L = i.t >> 28u;
  let T0 = clodB4[(CLOD_T >> 2u) + t * 2u]; let T1 = clodB4[(CLOD_T >> 2u) + t * 2u + 1u];
  let x0 = T0.w * 3u; let x1 = T1.x * 3u; let x2 = T1.y * 3u;
  let w = vec3f(1.0 - i.q.x - i.q.y, i.q.x, i.q.y);
  let YA = clodX[x0 + 1u]; let YB = clodX[x1 + 1u]; let YC = clodX[x2 + 1u]; let ZA = clodX[x0 + 2u];
  let m = unpack4x8unorm(ZA.y).xy * w.x + unpack4x8unorm(clodX[x1 + 2u].y).xy * w.y + unpack4x8unorm(clodX[x2 + 2u].y).xy * w.z;
  let n = vec4f(clodOct(YA.x) * w.x + clodOct(YB.x) * w.y + clodOct(YC.x) * w.z, m.x);
  let a0 = vec4f(unpack4x8unorm(YA.y).yzw * w.x + unpack4x8unorm(YB.y).yzw * w.y + unpack4x8unorm(YC.y).yzw * w.z, m.y);
  let a1 = unpack4x8unorm(YA.z) * w.x + unpack4x8unorm(YB.z) * w.y + unpack4x8unorm(YC.z) * w.z;
  let d = vec4f(clodOct(clodX[x0].w) * w.x + clodOct(clodX[x1].w) * w.y + clodOct(clodX[x2].w) * w.z, i.q.z);
  let e = vec4f(unpack2x16float(YA.w) * w.x + unpack2x16float(YB.w) * w.y + unpack2x16float(YC.w) * w.z, i.vel);
  return clodFrag(n, a0, a1, d, e, (ZA.z & 0xffffu) | (L << 16u) | ((T1.w & 7u) << 20u), ff, i.q.xy * f32(1u << L));
}
`;

export const SHADE_HEAD = /* wgsl */ `
var<private> clodK: f32; var<private> clodI: LodIn; var<private> clodR: LodOut; var<private> clodLd: vec3f;
var<private> clodF: f32; var<private> clodSunk: f32; var<private> clodLv: u32; var<private> clodOn: f32; var<private> clodWire: f32;
fn clodUnpack(x: f32) -> u32 { return bitcast<u32>(x) & 0x0fffffffu; }
`;
export const SHADE_MAIN = /* wgsl */ `
fn clodOpen(g: vec4f, uv: vec2f, q: vec2i, P: vec3f, fpx: f32) -> vec2f {
  clodK = 0.0; clodOn = 0.0; clodLv = 255u; clodF = 0.0; clodSunk = 0.0;
  if (g.w < 256.0 || g.w >= 512.0) { return uv; }
  clodOn = 1.0;
  let at = textureLoad(g2, q, 0); let tn = textureLoad(g3, q, 0);
  let x = clodUnpack(uv.x); let y = clodUnpack(uv.y);
  let D = octDecode(vec2f(f32(x & 511u), f32((x >> 9u) & 511u)) / 511.0 * 2.0 - 1.0);
  let flow = f32(y & 63u) / 63.0; let expo = f32((y >> 6u) & 15u) / 15.0; let hb = (y >> 10u) & 511u;
  var h = (f32(hb) / 510.0 - 0.5) * 6.8;
  if (su.clodDbgG > 0.5 && su.clodDbgG < 2.5) { h = 0.0; clodLv = select(hb & 63u, 255u, (hb & 63u) == 63u); clodWire = f32(hb >> 6u) / 7.0; }
  clodK = at.w * saturate(su.clodK);
  if (clodK > 0.004) {
    var I: LodIn;
    I.P = P - D * h; I.N = D;
    let V = normalize(frame.camPos.xyz - P);
    I.fp = fpx * inverseSqrt(clamp(abs(dot(D, V)), 0.35, 1.0)) * su.clodFp * su.clodSc;
    I.amp = lodAmp(I.P);
    I.fresh = at.x; I.wear = at.y; I.cav = saturate(at.z / 0.8); I.turf = tn.b; I.flow = flow; I.expo = expo;
    I.curv = f32((y >> 19u) & 31u) / 31.0 * 2.0 - 1.0; I.face = (x >> 18u) | ((y >> 24u) << 10u); I.dmg = 0.5;
    I.cover = 0.0;
    if (I.turf > 0.004) { I.cover = saturate(turfCover(I)); }
    clodI = I;
    clodEval(V); clodF = clodK * clodR.fresh * (1.0 - clodI.turf); clodSunk = smoothstep(0.05, 0.4, -h) * mix(tn.g, tn.r, stKeySel(frame.keyDir.xyz));
  } else { clodK = 0.0; }
  return vec2f(1000.0 + flow, expo);
}
fn clodMix(a: LodOut, b: LodOut, k: f32) -> LodOut {
  return LodOut(mix(a.h, b.h, k), normalize(mix(a.n, b.n, k)), mix(a.ao, b.ao, k), mix(a.sh, b.sh, k), mix(a.alb, b.alb, k), mix(a.fresh, b.fresh, k), mix(a.wet, b.wet, k));
}
fn clodEval(V: vec3f) {
  clodLd = llDir(clodI.P, clodI.N, V);
  var R = lodNone(clodI);
  if (clodI.cover < 0.999) { R = rockS(clodI, clodLd); }
  if (clodI.cover > 0.001) { let T = turfS(clodI, clodLd); if (clodI.cover >= 0.999) { R = T; } else { R = clodMix(R, T, clodI.cover); } }
  clodR = R;
}
fn clodMatP(P: vec3f) -> vec3f { return mix(clodI.P, P, su.clodSlide * (1.0 - clodR.sh)); }
fn clodSlope() -> vec4f { if (clodF <= 0.01) { return vec4f(0.0); } return vec4f(clodR.n - clodI.N, clodF); }
fn clodSurf() -> vec2f { if (clodF <= 0.01) { return vec2f(1.0, 0.0); } return vec2f(clodR.ao, saturate(clodR.wet)); }
fn clodBend(N: vec3f, V: vec3f) -> vec3f { if (clodK <= 0.0) { return N; } return llBend(N, clodI, clodR, V, clodK); }
fn clod_prep(I: MatIn) { if (gRock.on < 0.5) { clodK = 0.0; clodF = 0.0; } }
fn clod_mat(M: Mat, I: MatIn) -> Mat { if (clodK <= 0.0) { return M; } return llMat(M, clodI, clodR, clodK); }
fn clodLight(o: StLit, M: Mat, V: vec3f) -> StLit {
  if (clodK <= 0.0) { return o; }
  return llLight(o, M, clodI, clodR, V, clodLd, clodK);
}
fn clodClay(N0: vec3f, aoS: f32) -> vec3f {
  if (clodK <= 0.0) { return stClay(N0, aoS); }
  return mix(stClay(N0, aoS), llClay(clodI, clodR, clodLd, aoS), clodK);
}
fn clodDebug(c: vec3f, N: vec3f) -> vec3f {
  let mode = i32(su.clodDbgG + 0.5);
  if (mode == 0 || clodOn < 0.5) { return c; }
  let sh = 0.35 + 0.65 * saturate(dot(N, normalize(vec3f(0.4, 0.8, 0.3))) * 0.5 + 0.5);
  if (mode <= 2) {
    var col = vec3f(0.25);
    if (clodLv != 255u) {
      let L = i32(clodLv & 7u); let Ls = i32(clodLv >> 3u);
      col = lodLevelColor(select(Ls - L, 5, L == 0));
      if (mode == 2 && L > 0) { col *= mix(0.15, 1.0, smoothstep(0.1, 0.5, clodWire)); }
    }
    return col * sh * 0.25;
  }
  if (clodK <= 0.0) { return vec3f(0.02, 0.0, 0.0); }
  var d = vec3f(0.0);
  switch (mode) {
    case 3: { d = vec3f(clodK, clodI.dmg, clodI.cover); }
    case 4: { d = vec3f(max(clodI.curv, 0.0), max(-clodI.curv, 0.0), clodI.amp / 2.2 * 0.5); }
    case 5: { d = clodR.n * 0.5 + 0.5; }
    case 6: { d = vec3f(clodR.ao, clodR.sh, clodR.fresh); }
    case 7: { d = vec3f(0.5 + 0.5 * clodR.h / clodI.amp); }
    case 8: { d = clodR.alb * 0.5; }
    default: { d = vec3f(max(clodR.wet, 0.0), max(-clodR.wet, 0.0), 0.0); }
  }
  return d * 0.25;
}
`;
