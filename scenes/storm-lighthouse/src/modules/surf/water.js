import { LOOP } from './impacts.js';

export const shared = (half) => /* wgsl */ `
const HALF_ = ${half.toFixed(1)};
const LOOP_ = ${LOOP.toFixed(1)};
struct U { look: vec4f, misc: vec4f };
fn mapUV(xz: vec2f) -> vec2f { return xz / (2.0 * HALF_) + 0.5; }
fn loopPh(k: f32) -> f32 { return fract(frame.camPos.w / LOOP_ * k); }
fn foamLight(p: vec3f, n: vec3f, alb: f32, gain: f32) -> vec3f {
  let L = frame.keyDir.xyz;
  let skyDir = normalize(vec3f(L.x, 0.7, L.z));
  let form = 0.55 + 0.7 * saturate(dot(n, skyDir) * 0.8 + 0.2);
  var c = alb * (ambientDiffuse(normalize(n + vec3f(0, 0.6, 0))) * form + frame.keyColor.rgb * keyShadow(p, n) * INV_PI * saturate(dot(n, L) * 0.7 + 0.3) * select(1.6, 0.45, frame.shadowParams.w > 0.5)) * gain;
  if (frame.flashPos.w > 0.0) { let f = flashLight(p); c += alb * frame.flashColor.rgb * f.w * INV_PI * saturate(dot(n, f.xyz) * 0.7 + 0.3); }
  if (frame.beamOrigin.w > 0.0) {
    for (var i = 0; i < 2; i++) { let b = beamLight(i, p); if (b.w > 0.0) { c += alb * frame.beamColor.rgb * b.w * beamShadow(i, p) * INV_PI * saturate(dot(n, b.xyz) * 0.7 + 0.3); } }
  }
  return c * vec3f(0.94, 0.97, 1.0);
}
`;

export const STATE = (m) => /* wgsl */ `
@group(1) @binding(0) var<storage, read> blend: array<vec4f>;
@group(1) @binding(1) var<storage, read> states: array<vec4f>;
@group(1) @binding(2) var outA: texture_storage_2d<rgba16float, write>;
@group(1) @binding(3) var outB: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let o = (g.y * ${m}u + g.x) * 2u;
  let ids = bitcast<vec4u>(blend[o]); let w = blend[o + 1u];
  var A = vec4f(0.0); var B = vec4f(0.0); var wa = 0.0; var wb = 0.0; var sw = vec3f(0.0); let tot = max(dot(w, vec4f(1.0)), 1e-4);
  for (var k = 0; k < 4; k++) {
    let a = states[ids[k] * 2u]; let b = states[ids[k] * 2u + 1u];
    let ka = w[k] * (a.y + 1e-4); let kb = w[k] * (max(b.y, b.z) + 1e-4);
    A += a * ka; B += b * kb; wa += ka; wb += kb; sw += vec3f(a.y, b.y, b.z) * w[k] / tot;
  }
  A /= max(wa, 1e-7); B /= max(wb, 1e-7);
  A.y = sw.x; B.y = sw.y; B.z = sw.z;
  textureStore(outA, g.xy, A); textureStore(outB, g.xy, B);
}`;

export const LACE_N = 512;
export const LACE = /* wgsl */ `
@group(1) @binding(0) var outT: texture_storage_2d<rgba16float, write>;
fn hh(i: vec2i, per: vec2i, s: u32) -> vec3f { let w = ((i % per) + per) % per; return vec3f(pcg3(vec3u(vec2u(w), s))) / 4294967295.0; }
fn vn(p: vec2f, per: vec2i, s: u32) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hh(i, per, s).x, hh(i + vec2i(1, 0), per, s).x, u.x), mix(hh(i + vec2i(0, 1), per, s).x, hh(i + vec2i(1, 1), per, s).x, u.x), u.y);
}
fn fb(uv: vec2f, per: vec2i, oct: i32, s: u32) -> f32 {
  var a = 0.5; var r = 0.0; var t = 0.0; var q = per;
  for (var i = 0; i < 6; i++) { if (i >= oct) { break; } r += a * vn(uv * vec2f(q), q, s + u32(i)); t += a; q *= 2; a *= 0.55; }
  return r / t;
}
fn cellE(p: vec2f, per: vec2i, s: u32) -> vec2f {
  let i = vec2i(floor(p)); let f = fract(p); var d1 = 9.0; var d2 = 9.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec2i(x, y); let c = vec2f(o) + hh(i + o, per, s).xy - f; let d = dot(c, c);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
  } }
  return sqrt(vec2f(d1, d2));
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let uv = (vec2f(g.xy) + 0.5) / ${LACE_N}.0;
  let w = vec2f(fb(uv, vec2i(6), 4, 3u), fb(uv, vec2i(6), 4, 13u)) - 0.5;
  let q = uv + w * 0.14;
  let c1 = cellE(q * 9.0, vec2i(9), 5u); let c2 = cellE(q * 21.0 + 3.0, vec2i(21), 6u); let c3 = cellE(q * 47.0, vec2i(47), 7u);
  let lace = saturate(0.55 * exp(-(c1.y - c1.x) * 4.0) + 0.4 * exp(-(c2.y - c2.x) * 3.5) + 0.3 * exp(-(c3.y - c3.x) * 3.0) + (fb(q, vec2i(16), 4, 9u) - 0.5) * 0.8);
  let s1 = fb(uv + w * vec2f(0.12, 0.05), vec2i(24, 4), 5, 21u);
  let s2 = fb(uv + w * 0.08, vec2i(48, 10), 4, 31u);
  let streak = saturate(((s1 * 0.65 + s2 * 0.35) - 0.5) * 3.4 + 0.5);
  let lump = saturate(0.6 * (1.0 - c2.x) + 0.5 * (1.0 - c3.x) + (fb(q, vec2i(12), 4, 41u) - 0.5) * 1.2 - 0.1);
  let soft = saturate((fb(uv + w * 0.1, vec2i(5), 5, 51u) - 0.5) * 2.6 + 0.5);
  textureStore(outT, g.xy, vec4f(lace, streak, lump, soft));
}`;

export const FILM = (half) =>
  shared(half) +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> u: U;
@group(2) @binding(1) var landT: texture_2d<f32>;  //
@group(2) @binding(2) var stA: texture_2d<f32>;    //
@group(2) @binding(3) var stB: texture_2d<f32>;    //
@group(2) @binding(4) var laceT: texture_2d<f32>;
@group(2) @binding(5) var slopeT: texture_2d<f32>; //
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  return vec4f(f32((vi << 1u) & 2u) * 2.0 - 1.0, f32(vi & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
fn lin(px: vec2i) -> f32 { return linearDepth(textureLoad(sceneDepthCopy, clamp(px, vec2i(0), vec2i(frame.resolution.xy) - 1), 0)); }
fn lace(uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(laceT, sampRepeat, uv, lod); }
fn contrast(v: vec4f, w: f32) -> vec4f { return 0.5 + (v - 0.5) * inverseSqrt(w * w + (1.0 - w) * (1.0 - w)); }
fn land(xz: vec2f) -> vec4f { return textureSampleLevel(landT, sampClamp, mapUV(xz), 0.0); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let px = vec2i(fc.xy);
  let d = textureLoad(sceneDepthCopy, px, 0);
  if (d <= 0.0) { discard; }
  let P = worldFromDepth(fc.xy * frame.resolution.zw, d);
  if (P.y > 16.0 || P.y < -8.0 || max(abs(P.x), abs(P.z)) > HALF_ - 12.0) { discard; }
  let M = land(P.xz);
  let uv = mapUV(P.xz);
  if (M.y > 40.0) { discard; }
  let A = textureSampleLevel(stA, sampClamp, uv, 0.0);
  let B = textureSampleLevel(stB, sampClamp, uv, 0.0);
  let amount = max(A.y, max(B.y, B.z));
  let e = 2.0;
  let mx1 = land(P.xz + vec2f(e, 0)); let mx0 = land(P.xz - vec2f(e, 0)); let mz1 = land(P.xz + vec2f(0, e)); let mz0 = land(P.xz - vec2f(0, e));
  let gr = vec2f(mx1.x - mx0.x, mz1.x - mz0.x) / (2.0 * e);
  let hiG = max(max(mx1.x, mx0.x), max(max(mz1.x, mz0.x), M.x));
  let loG = min(min(mx1.x, mx0.x), min(min(mz1.x, mz0.x), M.x));
  let sea = oceanHeightAt(P.xz);
  let above = P.y - sea;
  if (above > 5.0 && (amount < 0.02 || P.y > max(B.x, A.x) + 3.0)) { discard; }
  //
  let onRock = smoothstep(0.1, 0.8, above) * (1.0 - smoothstep(hiG + 3.0, hiG + 5.0, P.y)) * smoothstep(loG - 6.0, loG - 4.0, P.y);
  let z = linearDepth(d);
  let pm = 2.0 * z * frame.camRight.w * frame.resolution.w;

  //
  var aC = 0.0; var cN = vec3f(0, 1, 0); var cTone = 1.0;
  let onC = smoothstep(-0.8, 0.2, above) * (1.0 - smoothstep(hiG + 3.0, hiG + 5.0, P.y)) * smoothstep(-1.0, 2.5, M.x + length(gr) * 1.5);
  if (above < 5.0 && onC > 0.0 && u.look.z > 0.0) {
    let energy = (0.35 + 0.9 * saturate(max(A.y, B.y * 0.8))) * smoothstep(0.5, 0.8, lace(P.xz / 70.0, 1.0).a * 0.7 + 0.35 * oceanFoamAt(P.xz) + 0.2 * saturate(A.y));
    let lc = max(log2(pm * ${LACE_N}.0 / 12.0) + 0.3, 0.0);
    let cuv = vec2f(P.x * 0.7 + P.z * 0.7, (P.z - P.x) * 0.5 - P.y) / 12.0;
    let q0 = loopPh(14.0); let q1 = fract(q0 + 0.5); let wq = 1.0 - abs(2.0 * q0 - 1.0);
    let mv = vec2f(0.12, 0.18);
    let ct = contrast(mix(lace(cuv - mv * (q1 - 0.5) + 0.37, lc), lace(cuv - mv * (q0 - 0.5), lc), wq), wq);
    let cf = lace(cuv * 2.3 + vec2f(loopPh(6.0), 0.0), lc + 1.2);
    let lift = (0.7 + 1.3 * energy) * (0.6 + 0.8 * saturate(ct.a)) + min(pm * 3.0, 0.8);
    let cov = (1.0 - smoothstep(0.2, lift + 0.4, above)) * min(energy, 1.0) * onC;
    let pat = 0.5 + (ct.r - 0.45) * 0.8 + (ct.b - 0.5) * 0.7 + (cf.b - 0.5) * 0.5;
    aC = saturate(cov * mix(0.55, 1.0, saturate(pat * 1.3 - 0.15)) * u.look.z);
    cN = normalize(vec3f(-gr.x * 0.3, 1.0, -gr.y * 0.3) + (vec3f(ct.g, 0.5, cf.b) - 0.5));
    cTone = 0.82 + 0.3 * cf.b;
  }
  if (onRock <= 0.0 || amount < 0.02 || P.y > max(B.x, A.x) + 3.0) {
    if (aC < 0.01) { discard; }
    return vec4f(foamLight(P, cN, 0.7 * cTone, u.look.x) * aC, aC);
  }
  let N = normalize(vec3f(-gr.x, 1.0, -gr.y));
  //
  let zr = lin(px + vec2i(1, 0)) - z; let zl = z - lin(px - vec2i(1, 0));
  let zd = lin(px + vec2i(0, 1)) - z; let zu = z - lin(px - vec2i(0, 1));
  let gx = select(zl, zr, abs(zr) < abs(zl)); let gy = select(zu, zd, abs(zd) < abs(zu));
  let Vs = frame.camFwd.xyz;
  let nf = normalize(-Vs + frame.camRight.xyz * (gx / pm) - frame.camUp.xyz * (gy / pm));
  //
  let kk = i32(clamp(0.7 / pm, 2.0, 10.0));
  let sc2 = 1.0 / (f32(kk) * pm);
  let dl = clamp((z - lin(px - vec2i(kk, 0))) * sc2, -1.5, 1.5); let dr = clamp((z - lin(px + vec2i(kk, 0))) * sc2, -1.5, 1.5);
  let cav = clamp(1.5 * (dl + dr), -1.0, 1.0);
  let wallK = smoothstep(0.6, 1.6, length(gr));
  let lodb = log2(max(pm, 1e-3) * ${LACE_N}.0) - 0.7;

  let t01 = frame.camPos.w / LOOP_;
  //
  let G4 = textureSampleLevel(slopeT, sampClamp, uv, 0.0);
  let gb = G4.xy;
  let broadK = smoothstep(0.5, 1.3, length(gb));
  let wk = mix(wallK, broadK, 0.7); let fk = 1.0 - wk;
  let l1 = max(lodb - 2.4, 0.0);
  let t1 = vec2f(0.0, -fract(t01 * 10.0));
  let k1 = vec2f(1.0 / 7.0, 1.0 / 6.0);
  //
  let Vv = normalize(frame.camPos.xyz - P);
  let Nb = normalize(vec3f(-gb.x, 1.0, -gb.y));
  let Q = P - Vv * clamp(clamp((P.y - M.x) * Nb.y, -2.0, 2.0) / max(dot(Nb, Vv), 0.35), -3.0, 3.0);
  //
  let ang = (atan2(gb.y, gb.x) / PI + 1.0) * 8.0;
  let sec = floor(ang) % 8.0; let fr = smoothstep(0.3, 0.7, fract(ang));
  let a0 = sec * PI / 8.0; let a1 = (sec + 1.0) * PI / 8.0;
  let h0 = dot(Q.xz, vec2f(-sin(a0), cos(a0))) + sec * 7.3; let h1 = dot(Q.xz, vec2f(-sin(a1), cos(a1))) + ((sec + 1.0) % 8.0) * 7.3;
  let ua = vec2f(h0, -Q.y); let ub = vec2f(h1, -Q.y);
  let wall = contrast(mix(lace(ua * k1 + t1, l1), lace(ub * k1 + t1, l1), fr), fr);
  //
  let k2 = vec2f(1.0 / 4.3, 1.0 / 5.2);
  let uu = select(ua, ub, fr > 0.5);
  let wall2 = lace(vec2f(uu.x + uu.y * 0.35, uu.y) * k2 + vec2f(0.0, -fract(t01 * 15.0)), l1 + 0.5);

  let gd = G4.zw;
  let ph0 = loopPh(16.0); let ph1 = fract(ph0 + 0.5); let w0 = 1.0 - abs(2.0 * ph0 - 1.0);
  let adv = gd * mix(-0.2, A.w * 0.35, saturate(A.y * 2.0));
  let fuv = Q.xz / 14.0; let l2 = max(lodb - 3.8, 0.0);
  let fl = lace(fuv - adv * (ph0 - 0.5), l2) * w0 + lace(fuv - adv * (ph1 - 0.5) + 0.43, l2) * (1.0 - w0);
  let broad = lace(P.xz / 43.0 + P.y * 0.006, 1.0);
  let fine = lace(P.xz / 5.0 + vec2f(0.0, P.y / 7.0), max(lodb - 2.3, 0.0));

  //
  let inland = max(M.y - 1.5, 0.0);
  let rag = (broad.a - 0.5) * 2.5 + (wall.a - 0.5) * 2.0 * wk + (fl.a - 0.5) * 1.2 * fk;
  let over = A.x - inland * 0.1 + rag - P.y;
  let within = A.z - inland + rag * 2.5;
  let sheet = smoothstep(-0.6, mix(1.6, 4.0, wk), over) * smoothstep(-2.0, 5.0, within) * saturate(A.y);
  let lip = (1.0 - smoothstep(0.3, 2.5, max(min(over, within * 0.4), 0.0))) * saturate(0.4 + A.w);
  let texS = mix(fl, wall, wk);
  let patF = 0.5 + (fl.r - 0.5) * 0.9 + (fl.a - 0.5) * 0.4 + (fine.b - 0.5) * 0.35;
  let patW = 0.5 + (wall.g - 0.5) * 0.35 + (wall.b - 0.5) * 0.5 + (wall2.b - 0.5) * 0.5 + (wall2.a - 0.5) * 0.5 + (wall.r - 0.45) * 0.4;
  let patS = mix(patF, patW, wk) + cav * 0.12;
  let covS = sheet * (0.25 + 0.25 * lip + 0.2 * saturate(A.w) + 0.12 * broad.a);
  let nearFoot = 1.0 - 0.75 * smoothstep(1.5, 7.0, above) * wk;
  let aS = saturate((patS - (1.0 - covS)) / 0.7 + 0.2) * smoothstep(0.0, 0.25, covS) * mix(0.5, 0.32, wk) * nearFoot;

  //
  let rel = saturate(mix(B.y, B.z, saturate(M.w / 1.8)));
  let chan = smoothstep(0.35, 1.1, M.z);
  let top = min(B.x + (broad.a - 0.5) * 5.0 + chan * 1.5 - 1.0, 12.0);
  let below = smoothstep(0.0, 6.0, top - P.y);
  let hold = saturate(chan * 0.9 + max(cav, 0.0) * 0.4);
  let flowW = saturate((patW - 0.62) * 1.8) * hold * rel * smoothstep(0.35, 0.8, wall.a + 0.2 * hold);
  let flowF = saturate((patF - (1.2 - (0.1 + 0.5 * chan) * rel)) * 1.5) * rel;
  let aD = below * mix(flowF * 0.3, flowW * 0.28, wk);

  let aR = saturate(max(aS, aD) * u.look.y) * onRock * (1.0 - smoothstep(9.0, 14.0, P.y));
  let a = max(aR, aC);
  let wet = max(sheet * 0.5, rel * below * 0.4) * onRock * min(u.look.y, 1.0);
  if (a + wet < 0.01) { discard; }
  let nb = normalize(mix(N, nf, 0.5) + (texS.rgb - 0.5) * 0.35);
  let cw = saturate(aC / max(aC + aR, 1e-3));
  let col = foamLight(P, normalize(mix(nb, cN, cw)), mix(mix(0.5, 0.65, saturate(a * 1.5)), 0.7 * cTone, cw), u.look.x);
  let V = Vv;
  let sheen = envRadiance(reflect(-V, nb), 0.3) * frame.keyColor.w * (0.02 + 0.2 * pow(1.0 - saturate(dot(nb, V)), 5.0));
  let aw = wet * (1.0 - a) * 0.6;
  return vec4f(col * a + sheen * aw, saturate(a + aw));
}`;
