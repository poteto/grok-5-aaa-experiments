import { UNIFORMS, LIGHTING } from './shade.js';
import { lookStrand } from '../decorate/look/shade.js';
import { FG_SIM, FG_PRE, FG_PT, FG_POST } from '../forge/groomk/hook.js';

export const skinWGSL = (NB) =>
  UNIFORMS +
  /* wgsl */ `
@group(3) @binding(0) var<storage, read> bones: array<mat4x4f>;
@group(3) @binding(1) var<storage, read> rest: array<vec4u>;
@group(3) @binding(2) var<storage, read_write> skin: array<vec4f>;
@group(3) @binding(3) var<storage, read> pf: array<u32>;
fn pwAt(s: u32) -> f32 { return u.pw[s >> 2u][s & 3u]; }
// Modelling in stops. Each muscle mass contributes the facing of an ellipsoid; the key sits in the sky on the
// sun's side. Valleys between masses darken a little.
fn model(p: vec3f, n: vec3f) -> f32 {
  let sh = normalize(vec3f(u.light.x + 1e-5, 0.0, u.light.z));
  let key = normalize(sh * 0.55 + vec3f(0.0, 1.0, 0.0));
  var acc = 0.0; var occ = 0.0;
  for (var k = 0u; k < 7u; k++) {
    let A = u.ms[2u * k]; if (A.w <= 0.0) { continue; }
    let E = u.ms[2u * k + 1u].xyz; let Mb = bones[u32(u.ms[2u * k + 1u].w)];
    let Rb = mat3x3f(Mb[0].xyz, Mb[1].xyz, Mb[2].xyz);
    let q = (transpose(Rb) * (p - A.xyz)) / E; let r = length(q);
    let d = normalize(Rb * (q / E) + n * 0.001);
    // only the flank that faces the same way belongs to the mass
    let own = smoothstep(-1.0, 0.2, dot(d, n));
    let w = A.w * own * (1.0 - smoothstep(0.6, 1.8, r));
    let nx = normalize(mix(d, n, 0.25));
    let base = dot(n, key);
    acc += w * ((dot(nx, key) - 0.6 * base) * 1.1 + 0.25 * (1.0 - smoothstep(0.3, 1.1, r)));
    occ = max(occ, select(0.0, 1.0, A.w > 0.9) * own * exp(-(r - 1.4) * (r - 1.4) * 4.0));
  }
  return 1.1 * tanh(0.9 * (acc - 0.2 * occ + 0.3 * dot(n, key)));
}
fn blend(base: u32, bi: vec4u, bw: vec4f) -> mat4x4f {
  var m = bones[base + bi.x] * bw.x;
  if (bw.y > 0.0) { m += bones[base + bi.y] * bw.y; }
  if (bw.z > 0.0) { m += bones[base + bi.z] * bw.z; }
  if (bw.w > 0.0) { m += bones[base + bi.w] * bw.w; }
  return m;
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= u32(u.misc.x)) { return; }
  let o = i * 6u;
  let P = bitcast<vec4f>(rest[o]); let N = bitcast<vec4f>(rest[o + 1u]); let B = bitcast<vec4f>(rest[o + 2u]);
  let bi = (vec4u(rest[o + 3u].x) >> vec4u(0u, 8u, 16u, 24u)) & vec4u(255u);
  let bw = bitcast<vec4f>(rest[o + 4u]);
  let M = blend(0u, bi, bw); let Q = blend(${NB}u, bi, bw);
  let neg = P.z < 0.0;
  var d0 = vec3f(0.0); var d1 = vec3f(0.0); var dn = vec3f(0.0);
  if (u.cc2.z > 0.5) { // corrective shapes, added in rest space before skinning
    let pi = i + u32(u.misc.x); let e0 = pf[pi]; let e1 = pf[pi + 1u]; let base = u32(u.noseU.w) + u32(u.misc.x);
    for (var e = e0; e < e1 && e < e0 + 24u; e++) {
      let q = base + 4u * e; let s = pf[q]; let w0 = pwAt(s); let w1 = pwAt(s + 24u); if (w0 == 0.0 && w1 == 0.0) { continue; }
      let xy = unpack2x16float(pf[q + 1u]); let zn = unpack2x16float(pf[q + 2u]);
      let d = vec3f(xy, zn.x); d0 += d * w0; d1 += d * w1; dn += vec3f(zn.y, unpack2x16float(pf[q + 3u])) * w0;
    }
  }
  let p0 = P.xyz + d0 + B.xyz * select(u.skin.x, u.skin.y, neg) + N.xyz * (N.w * u.skin.z);
  let p1 = P.xyz + d1 + B.xyz * select(u.ground.y, u.ground.z, neg) + N.xyz * (N.w * u.ground.w);
  let fx = rest[o + 3u].w;
  let R = mat3x3f(M[0].xyz, M[1].xyz, M[2].xyz);
  skin[o] = vec4f(R * p0 + M[3].xyz, P.w);
  skin[o + 1u] = vec4f((Q * vec4f(p1, 1.0)).xyz, 0.0);
  let wp = R * p0 + M[3].xyz; let wn = normalize(R * (N.xyz + dn));
  let mk = f32((fx >> 8u) & 255u) / 255.0;
  skin[o + 2u] = vec4f(wn, mk * model(wp, wn));
  // how far the skin downstream of this vertex moved off the rigid carry, per metre along the comb
  var fol = vec3f(0.0); let w = pf[i];
  if (w != i) { let q = w * 6u; let p2 = bitcast<vec3f>(rest[q].xyz); let b2 = (vec4u(rest[q + 3u].x) >> vec4u(0u, 8u, 16u, 24u)) & vec4u(255u); let M2 = blend(0u, b2, bitcast<vec4f>(rest[q + 4u]));
    let dr = clamp((M2 * vec4f(p2, 1.0)).xyz - (M * vec4f(p2, 1.0)).xyz, vec3f(-1.0), vec3f(1.0)) / max(distance(p2, P.xyz), 0.008);
    fol = dr / max(1.0, length(dr) / 0.6); }
  skin[o + 3u] = vec4f(R[0], f32((fx >> 16u) & 255u) / 255.0); skin[o + 4u] = vec4f(R[1], fol.x); skin[o + 5u] = vec4f(R[2], fol.y); skin[o + 1u].w = select(fol.z, 100.0 + 4.0 * f32(fx >> 24u) + fol.z, (fx >> 24u) != 0u);
}
`;

export const worldVisWGSL =
  UNIFORMS +
  /* wgsl */ `
@group(3) @binding(0) var dstV: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let ndc = (vec2f(g.xy) + 0.5) / 64.0 * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0);
  let ax = vec3f(u.lvp[0].x, u.lvp[1].x, u.lvp[2].x) * u.center.w;
  let ay = vec3f(u.lvp[0].y, u.lvp[1].y, u.lvp[2].y) * u.center.w;
  let r = u.center.w;
  let p = u.center.xyz + (ax * ndc.x + ay * ndc.y) * r + u.light.xyz * (r + 0.05);
  var ci = cascadeIndex(max(viewDepth(u.center.xyz), 0.0));
  var c = frame.shadowMat[ci] * vec4f(p, 1.0);
  for (var k = 0; k < 3; k++) { if (any(abs(c.xy) > vec2f(0.97)) && ci < 3) { ci++; c = frame.shadowMat[ci] * vec4f(p, 1.0); } }
  let uv = c.xy * vec2f(0.5, -0.5) + 0.5;
  var s = 0.0;
  let rad = max(0.015 / (frame.cascadeTexel[ci] * 2048.0), 0.001);
  for (var i = 0; i < 8; i++) { s += textureSampleCompareLevel(shadowMap, shadowSmp, uv + POISSON[i] * rad, ci, c.z); }
  textureStore(dstV, g.xy, vec4f(s / 8.0));
}
`;

export const strandWGSL = (NB) =>
  UNIFORMS +
  LIGHTING +
  FG_SIM +
  lookStrand(/* wgsl */ `
@group(3) @binding(0) var<storage, read> bones: array<mat4x4f>;
@group(3) @binding(1) var<storage, read> inert: array<vec4f>;
@group(3) @binding(2) var<storage, read> skin: array<vec4f>;
@group(3) @binding(3) var<storage, read> heads: array<vec4u>;
@group(3) @binding(4) var<storage, read> pts: array<vec4u>;
@group(3) @binding(5) var<storage, read> jobs: array<vec4u>;     // 2 per job
@group(3) @binding(6) var<storage, read_write> oP: array<vec4u>; // 2 per point

struct Pt { o: vec3f, c: vec4f, d: vec4f };
var<private> smoothC: bool;
fn rpt(i: u32) -> Pt {
  let a = pts[i]; let x = unpack2x16float(a.x); let y = unpack2x16float(a.y);
  return Pt(vec3f(x, y.x), unC(a.z), unpack4x8unorm(a.w));
}
fn spt(b: u32, K: u32, f: f32) -> Pt {
  let i0 = min(u32(f), K - 2u); let w = f - f32(i0);
  let A = rpt(b + i0);
  if (w < 0.001) { return A; }
  let B = rpt(b + i0 + 1u);
  var o = mix(A.o, B.o, w);
  if (smoothC) { // Catmull-Rom through the control points in close views
    let p0 = rpt(b + max(i0, 1u) - 1u).o; let p3 = rpt(b + min(i0 + 2u, K - 1u)).o;
    let p1 = A.o; let p2 = B.o;
    o = 0.5 * (2.0 * p1 + (p2 - p0) * w + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * (w * w) + (3.0 * p1 - p0 - 3.0 * p2 + p3) * (w * w * w));
  }
  return Pt(o, mix(A.c, B.c, w), mix(A.d, B.d, w));
}

fn ffol(v: u32) -> vec3f { let z = skin[v + 1u].w; return vec3f(skin[v + 4u].w, skin[v + 5u].w, select(z, z - 4.0 * round(z / 4.0), z > 50.0)); }
fn tailOf(v: u32) -> f32 { let z = skin[v + 1u].w; return select(0.0, (round(z / 4.0) - 25.0) / 15.0, z > 50.0); }
// Signed distance and outward normal of contact c.
fn conD(c: u32, p: vec3f) -> vec4f {
  let A = u.con[3u * c];
  if (u.con[3u * c + 2u].x > 0.5) { let d = p - A.xyz; let l = max(length(d), 1e-5); return vec4f(d / l, l - A.w); }
  return vec4f(A.xyz, dot(A.xyz, p) - A.w);
}
// Squash the height h of a point above its root toward the free room, keeping order inside the coat.
fn press(off: vec3f, n: vec3f, room: f32, top: f32, k: f32) -> vec3f {
  let hgt = dot(off, n);
  if (hgt <= 0.0 || top <= room) { return off; }
  let s = max(clamp(room / max(top, 1e-5), 0.0, 1.0), 0.22);
  let f = mix(1.0, s, k);
  let tg = off - n * hgt;
  return tg * (1.0 + 0.35 * (1.0 - f)) + n * (hgt * f);
}

@compute @workgroup_size(64) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let j0 = jobs[wg.x * 2u];   // src, count, dstPoint, M | K<<8
  let j1 = bitcast<vec4f>(jobs[wg.x * 2u + 1u]);              // widthScale, rank0, fadeStart, fadeEnd
  if (li >= j0.y) { return; }
  let s = j0.x + li; let M = j0.w & 255u; let K = min((j0.w >> 8u) & 255u, 32u);
  let h0 = heads[s * 3u]; let h1 = heads[s * 3u + 1u]; let h2 = heads[s * 3u + 2u];
  let bb = unpack2x16unorm(h0.w); let bw = vec3f(1.0 - bb.x - bb.y, bb);
  let a = h0.x * 6u; let b = h0.y * 6u; let c = h0.z * 6u;
  let an = skin[a].xyz * bw.x + skin[b].xyz * bw.y + skin[c].xyz * bw.z;
  let pan = skin[a + 1u].xyz * bw.x + skin[b + 1u].xyz * bw.y + skin[c + 1u].xyz * bw.z;
  var R = mat3x3f(skin[a + 3u].xyz * bw.x + skin[b + 3u].xyz * bw.y + skin[c + 3u].xyz * bw.z,
                  skin[a + 4u].xyz * bw.x + skin[b + 4u].xyz * bw.y + skin[c + 4u].xyz * bw.z,
                  skin[a + 5u].xyz * bw.x + skin[b + 5u].xyz * bw.y + skin[c + 5u].xyz * bw.z);
  // shading normal follows corrective shapes
  let dnW = normalize(skin[a + 2u].xyz * bw.x + skin[b + 2u].xyz * bw.y + skin[c + 2u].xyz * bw.z);
  gForm = skin[a + 2u].w * bw.x + skin[b + 2u].w * bw.y + skin[c + 2u].w * bw.z; gForm = hollowK(gForm);
  let snowF = skin[a + 3u].w * bw.x + skin[b + 3u].w * bw.y + skin[c + 3u].w * bw.z;
  gTail = tailOf(a) * bw.x + tailOf(b) * bw.y + tailOf(c) * bw.z; gBody = bodyW(h2.w & 255u);
  var fol = ffol(a) * bw.x + ffol(b) * bw.y + ffol(c) * bw.z; fol *= select(u.cc2.w, 0.0, ((h2.w >> 8u) & 255u) == 1u);
  // blended bone rotations shrink strands in deep bends; restore unit length
  let sh = u.fC.w;
  if (sh > 0.0) { R = mat3x3f(R[0] / max(mix(1.0, length(R[0]), sh), 0.5), R[1] / max(mix(1.0, length(R[1]), sh), 0.5), R[2] / max(mix(1.0, length(R[2]), sh), 0.5)); }
  let wl = bitcast<vec2f>(h2.xy);
  let no = unpack4x8unorm(h2.z);
  let Nr = normalize(no.xyz * 2.0 - 1.0);
  let bone = h2.w & 255u; let whisk = ((h2.w >> 8u) & 255u) == 1u;
  let gloss = f32((h2.w >> 16u) & 255u) / 63.75; let seed = f32(h2.w >> 24u) / 255.0;
  let fade = saturate((j1.w - (j1.y + f32(li))) / max(j1.w - j1.z, 1.0));
  let anr = bitcast<vec3f>(h1.xyz);
  let N = select(normalize(R * Nr), normalize(mix(normalize(R * Nr), dnW, 0.8)), u.cc2.z > 0.5 && !whisk);
  let Rt = transpose(R);
  let Lr = normalize(Rt * u.light.xyz);
  let wv = sunVisWorld(an);
  let sw = inert[bone * 3u].xyz * (smoothstep(0.004, 0.06, wl.y) * select(1.0, 1.6, whisk));
  // rotational part of motion from the dominant bone
  let Mc = bones[bone]; let Mp = bones[bone + ${NB}u];
  let dR = mat3x3f(Mp[0].xyz - Mc[0].xyz, Mp[1].xyz - Mc[1].xyz, Mp[2].xyz - Mc[2].xyz);
  let taper = select(u.look2.y, u.look2.z, whisk);
  let Mm = min(M, 16u);
  smoothC = M > K;
  var P: array<vec3f, 16>;
  let mid = rpt(h1.w + K / 2u);
  let pm = pan + R * mid.o + dR * mid.o;
  let cm = an + R * mid.o;
  let vel = pack2x16float(velocityOf(frame.viewProjNJ * vec4f(cm, 1.0), frame.prevViewProjNJ * vec4f(pm, 1.0)));
  let on = pack4x8snorm(vec4f(N, select(0.0, 1.0, whisk)));
  let V = normalize(frame.camPos.xyz - cm);
  let pix = max(viewDepth(cm), 0.05) / u.misc.z;     // metres per pixel
  let width = wl.x * j1.x * fade;
  let hq = (j0.w >> 16u) == 1u;
  let stepK = select(select(select(2u, 1u, hq), 2u, smoothC), 3u, whisk);
  var iA = 0u;
  let lk = select(vec3f(0.0), R * vec3f(unpack2x16float(pts[h1.w].y).y, unpack2x16float(pts[h1.w + 1u].y).y, unpack2x16float(pts[h1.w + min(2u, K - 1u)].y).y) * u.tune4.z, !whisk);
  // coat contact, resolved once per strand
  var cn = vec3f(0.0, 1.0, 0.0); var cRoom = 1.0; var cTop = 0.0; var cK = 0.0;
  if (u.cc.x > 0.0 && !whisk && wl.y > 0.004) {
    let tipO = R * rpt(h1.w + K - 1u).o; let midO = R * mid.o;
    var best = 0.0;
    if (u.cc.z > 0.0 || u.cc2.x > 0.5) {
      let ex = u.cc2.x > 0.5; let g = select(inert[bone * 3u + 2u].x + u.cc.w, u.cc.w, ex);
      let k = select(u.cc.z * inert[bone * 3u].w, 1.0, ex);
      let top = max(-tipO.y, -midO.y); let room = an.y - g;
      // fur rooted well under the surface is buried, leave it
      let kk = k * select(smoothstep(-0.05, -0.015, room), smoothstep(-0.12, -0.05, room), ex);
      let amt = kk * saturate(1.0 - max(room, 0.0) / max(top, 1e-4));
      if (top > 0.0 && amt > best) { best = amt; cn = vec3f(0.0, -1.0, 0.0); cRoom = max(room, 0.0); cTop = top; cK = kk; }
    }
    let bp = inert[bone * 3u + 1u];
    if (bp.w > 0.01) {
      let k = bp.w * saturate(dot(N, -bp.xyz) * 1.5 + 0.3); let top = max(-dot(tipO, bp.xyz), -dot(midO, bp.xyz));
      if (top > 0.0 && k > best) { best = k; cn = -bp.xyz; cRoom = top * (1.0 - k); cTop = top; cK = 1.0; }
    }
    let nc = min(u32(u.cc.y), 8u);
    for (var ci = 0u; ci < nc; ci++) {
      let D = conD(ci, an); let A = u.con[3u * ci + 1u]; let reach = u.con[3u * ci + 2u].y;
      var k = A.w; if (reach > 0.0) { k *= 1.0 - smoothstep(0.6 * reach, reach, distance(an, A.xyz)); }
      k *= smoothstep(-0.12, -0.04, D.w);
      let top = max(-dot(tipO, D.xyz), -dot(midO, D.xyz));
      let amt = k * saturate(1.0 - max(D.w, 0.0) / max(top, 1e-4));
      if (top > 0.0 && amt > best) { best = amt; cn = -D.xyz; cRoom = max(D.w, 0.0); cTop = top; cK = k; }
    }
    cK = min(cK * u.cc.x, 1.0);
  }
  // snow leaves strand by strand as the load drops
  let sd2 = hashUf(s * 31u + 5u); let lvl = min(u.cc2.y, 1.0);
  let hold = smoothstep(0.0, 0.25, snowF * (0.35 + 1.1 * sd2) - (1.0 - lvl) * 0.8 - 0.2);
  let snowK = select(0.0, 0.8 * hold * (0.6 + 0.4 * snowF), !whisk && lvl > 0.0) * smoothstep(0.12, 0.35, lvl);
  var tc = vec4f(0.0);   // tuft shear (lofts), compression
  if (!whisk && K >= 5u) { let ti = u32(unpack2x16float(pts[h1.w + 3u].y).y) + 1024u * u32(unpack2x16float(pts[h1.w + 4u].y).y); tc = inert[${3 * NB}u + ti]; }
  let cp = select(clamp(tc.w * (0.85 + 0.3 * seed), 0.0, 0.85), 0.0, whisk);
  let sraw = select(tc.xyz * max(wl.y * 0.6, 0.004) + inert[bone * 3u + 2u].yzw * u.cc.x, vec3f(0.0), whisk);
  var shr = (sraw - N * dot(sraw, N)); let sl = length(shr); if (sl > 0.6 * wl.y) { shr *= 0.6 * wl.y / sl; }
  let pressed = cp > 0.001 || sl > 1e-5;
  // evaluate costly terms on a subset of points and interpolate
  var taus: array<f32, 16>; var vs: array<vec2f, 16>;
  for (var i = 0u; i < Mm; i++) {
    let t = f32(i) / f32(Mm - 1u);
    let q = spt(h1.w, K, t * f32(K - 1u));
    var off = R * q.o + sw * (t * t) + lk * (t * (0.4 + 0.6 * t)) + fol * (wl.y * t * t);
    if (pressed) { let hg = max(dot(off, N), 0.0); off = off - N * (hg * cp * 0.9) + (off - N * hg) * (0.15 * cp) + shr * (0.4 + 0.6 * t) * t; }
    if (cK > 0.0) { off = press(off, cn, cRoom, cTop, cK); }
    P[i] = an + off;
    if (wv > 0.003) {
      if (i % stepK == 0u || i == Mm - 1u) {
        // fur lying flat on the face is sampled just above its own layer
        taus[i] = coatTau(anr + q.o + Nr * (0.0012 * (1.0 - smoothstep(0.006, 0.02, wl.y))), Lr) * mix(0.75, 1.0, saturate(smoothstep(0.005, 0.025, wl.y) + 1.0 - u.tune3.w)); vs[i] = bodyVis(P[i], N, select(clamp(wl.y * 0.25, 0.0015, 0.005), 0.002, whisk)) * wv;
        if (i > 0u) { for (var k = iA + 1u; k < i && k < 16u; k++) { let w = f32(k - iA) / f32(i - iA); taus[k] = mix(taus[iA], taus[i], w); vs[k] = mix(vs[iA], vs[i], w); } }
        iA = i;
      }
    }
  }
  faceK = 1.0 - smoothstep(0.008, 0.02, wl.y); if (((h2.w >> 8u) & 255u) != 0u) { faceK = 0.0; } faceK *= u.tune3.w; openSun = wv; grainK.x = select(0.0, smoothstep(0.015, 0.04, wl.y), ((h2.w >> 8u) & 255u) == 0u);
  let kind = (h2.w >> 8u) & 255u; earMode = select(select(0u, 1u, kind == 2u), 2u, kind == 4u);
  gSeed = hashUf(s * 7u + 13u);
  let hTop = max(dot(rpt(h1.w + K - 1u).o, Nr), 0.002);
  var vmul = vec3f(1.0);
  if (u.m3.x > 0.0 && !whisk) {
    let vq = anr * vec3f(0.6, 1.3, 1.0) * u.m3.y + 50.0;
    let n1 = vnoise3(vq) * 0.65 + vnoise3(vq * 2.7 + 9.0) * 0.35 - 0.5;
    let n2 = vnoise3(vq * 1.4 + 77.0) - 0.5;
    vmul = vec3f(1.0, 1.0 + n2 * u.m3.x, 1.0 + 1.5 * n2 * u.m3.x) * exp2(n1 * 3.0 * u.m3.x * mix(0.4, 1.0, grainK.x));
  }
  if (u.m5.z > 0.0 && !whisk) {
    let hq2 = 2.0 * (vnoise3(anr * vec3f(14.0, 24.0, 24.0) + 31.0) - 0.5) + 0.5 * (hashUf(s * 13u + 3u) - 0.5);
    vmul *= max(vec3f(1.0, 1.0 + hq2 * u.m5.z, 1.0 + 1.5 * hq2 * u.m5.z), vec3f(0.3));
  }
  // guard hairs: some carry a pale band under a dark tip
  let fz = hashUf(s * 17u + 101u); let rearW = max(gTail, 1.0 - smoothstep(0.05, 0.5, (anr.x - u.m8.x) / max(u.m8.y - u.m8.x, 0.05)));
  let fleck = select(0.0, u.m5.y * select(0.0, smoothstep(0.012, 0.03, wl.y), kind == 0u) * gBody * smoothstep(0.08, 0.16, anr.y) * max(0.25 + 0.75 * saturate(0.4 + Nr.y), rearW) * (1.0 + u.n2.y * rearW), fz < 0.35 && !whisk);
  if ((u.n2.x > 0.0 || u.n2.y > 0.0) && kind == 0u) {
    let ln = smoothstep(0.015, 0.035, wl.y);
    // sparse narrow partings that run a short way along the flow
    let gp = vnoise3(anr * vec3f(70.0, 150.0, 150.0) + 61.0);
    vmul *= 1.0 - 0.55 * u.n2.x * ln * smoothstep(0.62, 0.78, gp);
    if (rearW > 0.0 && ln > 0.0) { vmul *= exp2((vnoise3(anr * vec3f(110.0, 160.0, 160.0) + 13.0) - 0.5) * 2.4 * u.n2.y * rearW * ln); }
  }
  vmul = mix(vmul, vec3f(1.0), 0.7 * paleOf(spt(h1.w, K, f32(K >> 1u)).c.rgb));
  ${FG_PRE}
  zoneAt(anr, Nr); seatAt(anr, N, spt(h1.w, K, f32(K >> 1u)).c.rgb, fz - 0.5);
  for (var i = 0u; i < Mm; i++) {
    let t = f32(i) / f32(Mm - 1u);
    let q = spt(h1.w, K, t * f32(K - 1u));
    var qc = q.c.rgb * vmul;
    if (fleck > 0.0) { let fl = dot(qc, LW); qc = mix(qc, mix(qc * 1.9, vec3f(fl * 2.1, fl * 1.9, fl * 1.7), 0.6), saturate(fleck) * smoothstep(0.45, 0.65, t) * (1.0 - smoothstep(0.8, 0.95, t)) * (1.0 - paleOf(qc))); }
    setZoneC(qc);
    gH = mix(saturate(0.2 + 0.5 * saturate(dot(q.o, Nr) / hTop) * (0.5 + 0.5 * t) + 0.3 * q.d.x + 0.15 * (2.0 * q.d.w - 1.0) * grainK.x), 0.6, faceK * 0.6);
    gSnow = snowK * smoothstep(0.15 + 0.3 * seed, 0.8, t); cup = select(0.0, q.d.w * (1.0 - 0.45 * t), earMode > 0u); grainK.y = 2.0 * q.d.w - 1.0;
    let T = normalize(P[min(i + 1u, Mm - 1u)] - P[max(i, 1u) - 1u] + T_EPS);
    ${FG_PT}
    let l = shadeFur(qc, T, N, V, q.c.a, taus[i], vs[i], gloss, select((seed - 0.5) * 0.08, 0.0, whisk), whisk, vec4f(q.d.xyz, contactK(P[i])));
    var col = l.c; let amb = l.amb;
    ${FG_POST}
    if (u.misc.w > 0.5) { col = dbgCol(q.c.rgb, taus[i], vs[i].x, q.c.a); }
    let wpx = width * mix(1.0, taper, t) * (1.0 + 1.6 * gSnow) / pix;
    let mn = select(u.tune3.z, 1.25, whisk);
    let draw = max(wpx, mn);
    let cov = no.w * wpx / draw;
    let o = (j0.z + li * M + i) * 2u;
    oP[o] = vec4u(bitcast<vec3u>(P[i]), pack2x16float(col.rg));
    oP[o + 1u] = vec4u(pack2x16float(vec2f(col.b, amb)), pack2x16float(vec2f(draw * 0.5, cov)), vel, on);
  }
}
const T_EPS = vec3f(1e-7, 0.0, 0.0);
`);
