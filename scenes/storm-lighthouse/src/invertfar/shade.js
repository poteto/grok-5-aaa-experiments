import { CFG } from './cfg.js';

export const FAR_WGSL = /* wgsl */ `
fn farH(i: f32, k: f32) -> f32 { return hash12(vec2f(i, k)); }
fn farTex(uv: vec2f, l: i32, lod: f32) -> vec4f { return textureSampleLevel(cragT, sampRepeat, uv, l, lod); }
fn farKey() -> vec3f { return select(vec3f(-0.8243, 0.5529, 0.1206), vec3f(-0.7608, 0.5516, -0.3424), frame.keyDir.x < -0.6); }
var<private> farTurf: f32;
var<private> farOcc: f32;
var<private> farWetK: f32 = ${(CFG.wet ?? 1).toFixed(3)};
var<private> farB: vec3f; //
var<private> farM: f32;
const FAR_DEEP: f32 = 0.17; //

fn farIn(C0: CragIn, q: vec4f) -> CragIn {
  var C = C0; farTurf = C.turf; C.turf = 0.0; C.fresh *= 0.4;
  if (q.x < 0.75) { farB = normalize(vec3f(C0.fresh, C0.flow, q.y) * 2.0 - 1.0 + C0.N * 0.05); C.fresh = 0.0; C.flow = 0.0; }
  return C;
}
//
fn farSkerry(o0: CragOut, C: CragIn, q: vec4f) -> CragOut {
  var o = o0; let P = C.P; let N = C.N;
  let w = saturate(farWetK);
  let m1 = farTex((P.xz + P.y * vec2f(0.7, -0.4)) / 34.0, 1, 2.5);
  let m2 = farTex((P.zx + P.y * vec2f(-0.5, 0.8)) / 13.0 + 0.3, 1, 2.0);
  farM = m1.b;
  let l = luminance(o0.alb);
  var c = mix(vec3f(l), o0.alb, 0.5) * vec3f(0.96, 0.98, 1.03);
  c *= 1.0 + (m1.b - 0.5) * 0.6 + (m2.b - 0.5) * 0.35;
  let stain = smoothstep(0.38, 0.62, m1.b * 0.65 + C.tone * 0.45);
  c = mix(c, c * vec3f(1.25, 1.05, 0.9), stain * mix(0.4, 0.55, w));
  c = max(mix(vec3f(luminance(c)), c, 1.0 + 0.35 * w), vec3f(0.0));
  //
  let bed = (P.y + 0.052 * dot(P.xz, vec2f(-0.42, -0.91))) / 5.0 + (m2.b - 0.5) * 0.3;
  c *= 0.9 + 0.2 * farH(floor(bed), 5.0);
  //
  o.alb = c * 0.62 * mix(vec3f(1.0), vec3f(0.52, 0.49, 0.46), w);
  o.n = normalize(mix(N, o0.n, 0.7));
  o.nc = normalize(mix(farB, N, 0.25));
  o.ao = mix(o0.ao, 1.0, 0.45);
  o.turf = 0.0; o.film = 0.0; farTurf = 0.0; farOcc = 1.0;
  return o;
}
fn farSurf(o0: CragOut, C: CragIn, q: vec4f) -> CragOut {
  if (q.x < 0.75) { return farSkerry(o0, C, q); }
  var o = o0; let P = C.P; let N = C.N;
  let rel = q.y; let H = max(q.z * 127.5, 4.0);
  let wall = 1.0 - smoothstep(0.45, 0.8, N.y);
  //
  let s = P.y + 0.052 * dot(P.xz, vec2f(0.42, 0.91)) + 1.2 * sin(dot(P.xz, vec2f(0.91, -0.42)) * 0.045);
  let th = clamp(H * 0.16, 2.5, 14.0);
  let u = s / th + 0.3 * sin(s / th * 1.7);
  let bi = floor(u); let bf = u - bi;
  let bt = farH(bi, 3.0); let bh = farH(bi, 7.0);
  //
  let tg = normalize(vec3f(-N.z, 0.0, N.x) + vec3f(1e-4, 0.0, 0.0));
  let jA = vec2f(0.9131, 0.4078); let jB = vec2f(-0.4078, 0.9131);
  let al = select(dot(P.xz, jB), dot(P.xz, jA), abs(dot(N.xz, jB)) > abs(dot(N.xz, jA)));
  let own = 1.0;
  let lod = clamp(log2(max(C.fp * 512.0 / (th * 8.0), 1.0)), 0.0, 8.0);
  let mac = farTex(vec2f(al, s) / (th * 8.0), 1, lod);
  let run = smoothstep(0.3, 0.6, mac.b + (bh - 0.5) * 0.4);
  let aa = clamp(C.fp / th * 1.5, 0.02, 0.5);
  let sharp = smoothstep(0.08, 0.35, rel); //
  //
  let jw = th * 0.9;
  let ju = al / jw + farH(floor(bi * 0.5), 11.0) * 7.0 + (mac.z - 0.5) * 0.6;
  let ji = floor(ju); let jf = ju - ji; let jt = farH(ji, floor(bi * 0.5) + 20.0);
  let jaa = clamp(C.fp / jw * 1.5, 0.02, 0.5);
  let joint = (1.0 - smoothstep(0.0, 0.06 + jaa, min(jf, 1.0 - jf))) * step(0.45, farH(ji, bi + 40.0)) * (1.0 - smoothstep(0.15, 0.4, jaa));
  let lip = (1.0 - smoothstep(0.0, 0.12 + aa, bf)) * run;
  let ledge = smoothstep(0.8 - aa, 0.95, bf) * run;
  let k = wall * mix(0.3, 1.0, sharp) * own;
  var n = normalize(mix(N, o0.n, 0.5) + tg * (jt - 0.5) * 0.9 * k + vec3f(0.0, 1.0, 0.0) * (ledge * 0.7 - lip * 0.4) * k);
  farOcc = saturate(1.0 - (lip * 0.45 + joint * 0.45) * k);

  //
  let l = luminance(o0.alb);
  let m1 = farTex((P.xz + P.y * vec2f(0.7, -0.4)) / 60.0, 1, 2.5);
  var c = mix(vec3f(l), o0.alb, 0.5) * vec3f(0.97, 0.98, 1.02);
  c *= (0.8 + 0.4 * mix(0.5, bt, k)) * (0.9 + 0.2 * mix(0.5, jt, k)) * (1.0 + (m1.b - 0.5) * 0.5);
  let stain = smoothstep(0.4, 0.65, m1.b * 0.7 + bt * 0.35);
  c = mix(c, c * vec3f(1.35, 1.08, 0.85), stain * 0.6);
  c *= 0.85 * 0.7 * mix(0.85, 1.0, sharp);

  // turf: one continuous cap over the tops, fraying at the rim
  let fr = farTex(P.xz / (th * 3.0), 2, clamp(lod + 1.0, 0.0, 8.0));
  let fr2 = farTex(P.xz / (th * 11.0), 2, 2.0);
  let edge = farTurf + ((fr.z - 0.5) * 0.6 + (fr2.z - 0.5) * 0.3) * (1.0 - abs(farTurf * 2.0 - 1.0) * 0.8);
  let tm = smoothstep(0.4, 0.55, edge) * smoothstep(0.35, 0.55, N.y);
  let tc = mix(vec3f(0.046, 0.060, 0.028), vec3f(0.064, 0.074, 0.036), saturate(fr2.w * 0.8 + (fr.w - 0.5) * 0.4)) * 0.8;
  farTurf = tm;
  o.alb = mix(c, tc, tm);
  o.n = normalize(mix(n, N, tm * 0.8)); o.nc = normalize(mix(N, o.n, 0.4));
  o.ao = mix(o0.ao, 1.0, 0.4) * farOcc;
  o.turf = tm; o.film = o0.film * (1.0 - tm) * 0.6;
  return o;
}
fn farLight(c0: vec3f, o: CragOut, C: CragIn, V: vec3f, q: vec4f) -> vec3f {
  let P = C.P; let N = C.N; let n = o.n; let L = farKey();
  let open = cNeutral(shIrradiance(vec3f(0.0, 1.0, 0.0)) * INV_PI * frame.keyColor.w);
  let bl = luminance(open) * 4.0 + 0.1 * frame.misc.x;
  let sky = C.ao;
  let kv = mix(0.35, 1.0, smoothstep(0.45, 0.9, sky));
  let lit = saturate(dot(n, L)) * kv;
  var c = c0 * mix(1.0, mix(0.6, 1.1, smoothstep(0.0, 0.6, lit)), 0.6);
  if (q.x > 0.75) {
    //
    let cf = normalize(frame.camFwd.xz + vec2f(1e-4, 0.0)); let rt = vec2f(-cf.y, cf.x);
    let sd = select(-1.0, 1.0, dot(L.xz, rt) > 0.0);
    let lb = normalize(vec3f(rt.x * sd - cf.x * 0.35, 0.45, rt.y * sd - cf.y * 0.35));
    let nb = normalize(mix(N, n, 0.5));
    let split = smoothstep(-0.35, 0.55, dot(nb, lb));
    c *= mix(0.62, 1.45, split) * mix(0.75, 1.1, smoothstep(0.5, 0.95, sky));
  }
  let kc = mix(vec3f(luminance(frame.keyColor.rgb)), frame.keyColor.rgb, 0.15);
  let K = kc / max(luminance(kc), 1e-3) * (bl * 1.6 + 0.2 * frame.misc.x);
  let dk = o.alb * tune.x * K * lit * smoothstep(-0.05, 0.25, dot(N, L)) * o.ao * 0.6;
  let sk = select(1.0, 0.4, q.x < 0.75);
  c += dk / (1.0 + luminance(dk) / 0.25) * sk;
  let foot = exp(-max(P.y, 0.0) / 7.0) * saturate(0.75 - 0.6 * n.y);
  c += o.alb * tune.x * bl * vec3f(0.9, 0.97, 1.05) * foot * 0.9 * mix(0.5, 1.0, sky) * sk;
  if (q.x < 0.75) {
    let B = farB; let nc = normalize(o.nc + V * max(0.0, 0.08 - dot(o.nc, V)));
    //
    let cf = normalize(frame.camFwd.xz + vec2f(1e-4, 0.0)); let rt = vec2f(-cf.y, cf.x);
    let sd = select(-1.0, 1.0, dot(frame.keyDir.xz, rt) > 0.0);
    let lb = normalize(vec3f(rt.x * sd - cf.x * 0.4, 0.6, rt.y * sd - cf.y * 0.4));
    let nb = normalize(mix(B, n, 0.45));
    let far = smoothstep(280.0, 340.0, distance(P, frame.camPos.xyz));
    c *= mix(0.55, 1.4, smoothstep(-0.4, 0.7, dot(nb, lb))) * mix(0.65, 1.1, smoothstep(0.3, 0.9, sky)) * mix(0.72, 0.4, far) * mix(1.0, 0.85, saturate(farWetK));
    //
    let nov = max(dot(nc, V), 0.03);
    let R = reflect(-V, nc);
    let fres = 0.08 + 0.92 * pow(1.0 - nov, 3.0);
    let up = smoothstep(-0.15, 0.3, R.y);
    let shoulder = smoothstep(0.35, 0.75, nc.y);
    let env = envRadiance(normalize(vec3f(R.x, max(R.y, 0.04), R.z)), 0.25) * frame.keyColor.w;
    let envL = luminance(env);
    let tint = mix(vec3f(0.9, 0.97, 1.06), env / max(envL, 1e-4), 0.35);
    let vary = clamp(envL / max(luminance(open), 1e-4), 0.5, 2.2);
    let graze = smoothstep(0.5, 0.1, nov) * smoothstep(-0.1, 0.4, nc.y);
    let lobe = normalize(vec3f(lb.x, 0.9, lb.z) + vec3f(cf.x, 0.0, cf.y) * 0.5);
    let gl = saturate(dot(nc, normalize(lobe + V)));
    let vis = mix(0.2, 1.0, smoothstep(0.25, 0.85, sky)) * (1.0 - 0.7 * C.cav) * mix(0.6, 1.0, o.ao);
    let film = (0.8 + 0.8 * (farM - 0.5)) * mix(1.1, 0.9, saturate(P.y / 16.0));
    let side = mix(0.5, 1.0, smoothstep(-0.3, 0.6, dot(nc, lb)));
    var s = bl * (fres * up * 0.25 * vary + shoulder * (0.08 + 1.4 * pow(gl, 8.0)) * (0.5 + 0.5 * vary) + graze * 0.12) * side * vis * film * farWetK * mix(0.75, 0.25, far);
    s = s / (1.0 + s / (0.8 * bl + 0.05));
    c += tint * s;
    //
    if (q.x > 0.56) {
      let sp = smoothstep(-0.5, 0.8, dot(nb, lb));
      c = c0 * mix(0.02, 0.3, sp) * mix(0.6, 1.1, smoothstep(0.3, 0.9, sky)) + tint * s * 0.25;
      c -= vec3f(bl * FAR_DEEP * (1.0 - 0.55 * sp) * mix(0.9, 1.25, smoothstep(375.0, 395.0, distance(P, frame.camPos.xyz))));
    }
    //
    if (P.y < 14.0 && tune.y > 0.0) {
      let o2 = normalize(B.xz + vec2f(1e-3, 0.0));
      let sea = oceanDisplaceAt(P.xz + o2 * 4.0);
      let h = P.y - sea.y;
      let uv = (P.xz + vec2f(P.y * 0.8, -P.y * 0.6)) / 9.0 + vec2f(frame.camPos.w * 0.01, 0.0);
      let f2 = farTex(uv, 2, 1.5).z;
      let f3 = farTex(uv * 0.37 + 0.5, 1, 2.0).b;
      let expo = saturate(0.6 - 0.5 * dot(o2, frame.wind.xy));
      let H = max(q.z * 127.5, 4.0);
      let top = min(H * (0.06 + 0.09 * expo) * (0.4 + 1.2 * f3) + C.fp, H * 0.2);
      let f = (1.0 - smoothstep(top * 0.2, top, h + (f2 - 0.5) * 1.6)) * (0.55 + 0.6 * f2);
      let amb = ambientDiffuse(normalize(mix(vec3f(0, 1, 0), N, 0.5)));
      var fc = (amb * 1.5 + frame.keyColor.rgb * INV_PI * 0.25 * saturate(dot(N, frame.keyDir.xyz) + 0.2)) * vec3f(0.73, 0.76, 0.79) * (0.7 + 0.5 * f2);
      fc /= 1.0 + luminance(fc) / 1.4;
      c = mix(c, fc, saturate(f) * 0.8 * saturate(tune.y));
    }
  }
  return c;
}
`;
