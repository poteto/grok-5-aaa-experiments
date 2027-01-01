import { SIM } from '../fx/sim.js';
import { FIRE } from '../fx/firesim.js';
const NF = SIM.frames.toFixed(1),
  NZ = SIM.n[2].toFixed(1);

export const LIGHT_WGSL = /* wgsl */ `
//
fn lightFall(i: u32, p: vec3f, q: vec3f) -> vec3f {
  let A = LT(i, 0u); let B = LT(i, 1u); let C = LT(i, 2u);
  let d = q - p; let d2 = dot(d, d); let l = d * inverseSqrt(max(d2, 1e-6));
  var k = 1.0 / (d2 + A.w * A.w);
  if (B.w > 0.5 && B.w < 1.5) { k *= max(dot(-l, C.xyz), 0.0); }
  else if (B.w > 1.5) { k *= smoothstep(C.w, LT(i, 4u).w, dot(-l, C.xyz)); }
  //
  if (B.w != 1.0) {
    let reach = LT(i, 3u).w; if (reach > 0.0) { let x = d2 / (reach * reach); k *= 1.0 / (1.0 + x * x); }
  }
  return B.rgb * k;
}
fn hg(c: f32, g: f32) -> f32 {
  let g2 = g * g; return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * c, 1e-3), 1.5));
}
fn phase(c: f32, g: f32) -> f32 { return mix(hg(c, g), hg(c, -0.2), 0.25); }

//
fn simAt(q: vec3f, t: f32) -> f32 {
  let c = clamp(q, vec3f(0.0), vec3f(1.0));
  let f = fract(t * ${SIM.fps.toFixed(1)} / ${NF}) * ${NF}; let f0 = floor(f); let f1 = (f0 + 1.0) % ${NF};
  let z = clamp(c.z, 0.5 / ${NZ}, 1.0 - 0.5 / ${NZ});
  let a = textureSampleLevel(simT, atlasS, vec3f(c.xy, (f0 + z) / ${NF}), 0.0).r;
  let b = textureSampleLevel(simT, atlasS, vec3f(c.xy, (f1 + z) / ${NF}), 0.0).r;
  let v = mix(a, b, f - f0); return v * v;
}
fn simSize(i: u32) -> vec3f {
  let A = VL(i, 0u); let B = VL(i, 1u); let k = clamp(A.w / 0.15, 0.5, 2.5); return vec3f(${(SIM.n[0] * SIM.h).toFixed(3)} * k, B.y, ${(SIM.n[2] * SIM.h).toFixed(3)} * k);
}
const FSZ = vec3f(${(FIRE.n[0] * FIRE.h).toFixed(3)}, ${(FIRE.n[1] * FIRE.h * 1.25).toFixed(3)}, ${(FIRE.n[2] * FIRE.h).toFixed(3)});
fn fireAt(q: vec3f, f: f32) -> f32 {
  let f0 = floor(f); let f1 = min(f0 + 1.0, ${(FIRE.frames - 1).toFixed(1)}); let z = clamp(q.z, 0.5 / ${FIRE.n[2].toFixed(1)}, 1.0 - 0.5 / ${FIRE.n[2].toFixed(1)});
  return mix(fireTex(vec3f(q.xy, (f0 + z) / ${FIRE.frames.toFixed(1)})), fireTex(vec3f(q.xy, (f1 + z) / ${FIRE.frames.toFixed(1)})), f - f0);
}
//
fn flare(i: u32, p: vec3f, t: f32) -> f32 {
  let A = VL(i, 0u); let C = VL(i, 2u); if (C.x < 0.0) { return 0.0; }
  let S = FSZ * C.w * vec3f(0.72, 0.72, 0.72) * (0.6 + 0.4 * min(C.y, 1.2));
  let rel = p - A.xyz + vec3f(0, 0.12 * C.w, 0); let cs = vec2f(cos(C.z), sin(C.z));
  var q = vec3f((rel.x * cs.x - rel.z * cs.y) / S.x + 0.5, rel.y / S.y, (rel.x * cs.y + rel.z * cs.x) / S.z + 0.5);
  if (any(q < vec3f(0)) || any(q > vec3f(1))) { return 0.0; }
  let w = N3(rel * vec3f(2.6, 1.6, 2.6) + vec3f(0.3, -t * 2.4, 0.1));
  let w2 = N3(rel * vec3f(6.0, 3.5, 6.0) + vec3f(0.7, -t * 5.0, 0.4));
  q += (w.rga - 0.5) * vec3f(0.16, 0.10, 0.16) * (0.4 + q.y * 1.5);
  let T = fireAt(clamp(q, vec3f(0), vec3f(1)), C.x);
  let ridge = 1.0 - abs(w2.r * 2.0 - 1.0);
  return max(T * 1.3 - 0.30 - (0.5 - w.a) * 0.5 + (ridge - 0.5) * 0.35 * sat(T * 4.0), 0.0) * min(C.y, 1.2);
}
//
//
//
fn flareCol(T: f32) -> vec3f {
  let x = sat(T); if (x <= 0.0) { return vec3f(0); }
  let K = 1000.0 + 1000.0 * x; let lam = vec3f(0.61, 0.55, 0.465);
  let l6 = lam * lam * lam * lam * lam * lam;
  let B = 1.0 / (l6 * (exp(14388.0 / (lam * K)) - 1.0));
  let bref = 1.0 / (0.02768 * (exp(14388.0 / (0.55 * 2000.0)) - 1.0));
  let c = B / B.r; let I = pow(B.g / bref, 0.5);
  return mix(c, vec3f(1.0, 0.75, 0.45), 0.1 * x) * I * 16.0 * smoothstep(0.0, 0.25, x);
}
//
fn plume(i: u32, p: vec3f, t: f32) -> vec2f {
  let A = VL(i, 0u); let B = VL(i, 1u); let C = VL(i, 2u);
  if (B.x <= 0.001) { return vec2f(0); }
  let h = p.y - A.y;
  if (B.z > 2.5) {
    let fl = flare(i, p, t); let idle = min(B.x, 0.12);
    var g = 0.0;
    if (idle > 0.01 && h > 0.0 && h < 0.16) {
      let r = length(p.xz - A.xz) / (A.w * 1.1); let n = N3((p - A.xyz) * 5.0 + vec3f(0, -t * 3.0, 0)).r;
      g = sat(1.0 - abs(r - 0.9) * 3.0 - h * 6.0 + (n - 0.5) * 2.0) * idle * 4.0;
    }
    return vec2f(fl + g, fl + g * 0.6);
  }
  if (B.z > 0.5 && B.z < 1.5) {
    let gust = N3(vec3f(t * 1.6, B.w * 3.0, 0.4)).r;
    let H = B.y * (0.35 + 0.9 * B.x) * (0.7 + 0.6 * gust);
    if (h < 0.0 || h > H) { return vec2f(0); }
    let u = h / H; let R = A.w * (1.15 - 0.6 * u);
    let r = length(p.xz - A.xz) / R;
    if (r > 1.5) { return vec2f(0); }
    let q = (p - A.xyz) * vec3f(4.0, 2.0, 4.0) + vec3f(B.w * 9.0 + t * 0.3, -t * 2.6, 0);
    let n = N3(q).r * 0.6 + N3(q * 2.3 + 0.3).a * 0.4;
    let ring = 1.0 - abs(r - 0.75) * 2.2;
    let f = sat(ring - u * 1.1 + (n - 0.5) * 2.6 - 0.1);
    return vec2f(f, f * f * (1.0 - u * 0.7) * min(B.x, 1.5));
  }
  let S = simSize(i);
  let u = h / S.y; if (u < 0.0 || u > 1.0) { return vec2f(0); }
  let rel = (p - A.xyz) - C.xyz * h * h * 0.3;
  let ang = B.w * 40.0; let cs = vec2f(cos(ang), sin(ang));
  let rr = vec2f(rel.x * cs.x - rel.z * cs.y, rel.x * cs.y + rel.z * cs.x);
  var gain = B.x;
  if (C.w > 0.5) {
    let a = clamp(h / 0.8 / 0.25, 0.0, 6.99); let j = u32(a); gain = mix(VH(i, j), VH(i, j + 1u), fract(a));
    if (gain < 0.01) { return vec2f(0); }
  }
  let sp = 0.8 + 1.1 * u;
  var q = vec3f(rr.x / (S.x * sp) + 0.5, u, rr.y / (S.z * sp) + 0.5);
  if (any(q.xz < vec2f(0.0)) || any(q.xz > vec2f(1.0))) { return vec2f(0); }
  let tt = t * 1.5 + B.w * 23.0;
  //
  let wq = rel * 1.1 + vec3f(B.w * 5.0 + t * 0.12, -t * 0.9, 0);
  let w = N3(wq);
  q += (w.rag - 0.5) * vec3f(0.26, 0.08, 0.26) * (0.25 + u);
  let d = sqrt(simAt(q, tt));
  if (d < 0.08) { return vec2f(0); }
  let edge = smoothstep(0.0, 0.24, min(min(q.x, 1.0 - q.x), min(q.z, 1.0 - q.z))) * smoothstep(1.0, 0.55, u) * smoothstep(0.0, 0.05, u);
  let fq = (rel + (w.arg - 0.5) * 0.35) * vec3f(2.4, 1.8, 2.4) + vec3f(0, -t * 1.8, B.w * 3.0);
  let fine = N3(fq);
  let ero = (w.a * 0.7 + (1.0 - fine.b) * 0.3) * (0.15 + 0.45 * u);
  let c = sat((d - ero) / (1.0 - ero));
  //
  let sheet = 1.0 - abs(fine.r * 2.0 - 1.0);
  let body = c * (0.35 + 0.65 * c) * mix(1.0, 0.6 + 0.8 * sheet * sheet, 0.25 + 0.4 * u);
  //
  let thick = max(A.w * 2.0 * (1.0 + u * 2.0), 0.1);
  return vec2f(body * edge * (4.0 / thick) * (1.0 - 0.7 * u) * gain * 1.6 * (0.35 + 1.3 * N3(vec3f(B.w * 7.0, h * 0.6 - t * 0.5, 0.2)).a), 0.0);
}
//
fn volScatter(od: f32, c: f32) -> f32 {
  return exp(-od) * phase(c, 0.6) + 0.5 * exp(-od * 0.4) * hg(c, 0.3) + 0.25 * exp(-od * 0.15) * (1.0 / (4.0 * PI));
}
fn plumeBox(i: u32) -> array<vec3f, 2> {
  let A = VL(i, 0u); let B = VL(i, 1u); let C = VL(i, 2u);
  if (B.z > 2.5) {
    if (C.x < 0.0) {
      let R = A.w * 1.6; return array<vec3f, 2>(A.xyz - vec3f(R, 0, R), A.xyz + vec3f(R, 0.17, R));
    }
    let S = FSZ * C.w * vec3f(0.72, 0.72, 0.72) * (0.6 + 0.4 * min(C.y, 1.2)); let R = S.x * 0.72;
    return array<vec3f, 2>(A.xyz - vec3f(R, 0.12 * C.w, R), A.xyz + vec3f(R, S.y, R));
  }
  if (B.z > 0.5 && B.z < 1.5) {
    let R = A.w * 1.8; return array<vec3f, 2>(A.xyz - vec3f(R, 0, R), A.xyz + vec3f(R, B.y * 2.2, R));
  }
  let S = simSize(i); let R = S.x * 1.15; let dr = C.xyz * S.y * S.y * 0.3;
  return array<vec3f, 2>(A.xyz + min(dr, vec3f(0)) - vec3f(R, 0, R), A.xyz + max(dr, vec3f(0)) + vec3f(R, S.y, R));
}
fn fireCol(e: f32) -> vec3f { return mix(vec3f(1.0, 0.22, 0.03), vec3f(1.0, 0.62, 0.22), sat(e)) * e * 14.0; }

//
fn holoAt(n: u32, o: vec3f, d: vec3f, tm: f32, time: f32, fog: f32) -> vec3f {
  var c = vec3f(0);
  for (var i = 0u; i < min(n, 4u); i++) {
    let P = HL(i, 0u); let X = HL(i, 1u); let Y = HL(i, 2u); let C = HL(i, 3u); let R = HL(i, 4u);
    let nn = normalize(cross(X.xyz, Y.xyz)); let dn = dot(d, nn); if (abs(dn) < 1e-4) { continue; }
    let t = dot(P.xyz - o, nn) / dn; if (t <= 0.0 || t > tm) { continue; }
    let q = o + d * t - P.xyz; let a = vec2f(dot(q, X.xyz) / dot(X.xyz, X.xyz), dot(q, Y.xyz) / dot(Y.xyz, Y.xyz));
    if (abs(a.x) > 1.25 || abs(a.y) > 1.25) { continue; }
    let fi = f32(i); let amp = P.w;
    var st = vec2f(a.x * 0.5 + 0.5, 0.5 - a.y * 0.5);
    //
    let ph = time * 0.75 - fi * 0.35;
    st -= vec2f(0.07 * sin(ph), 0.035 * sin(ph * 1.6 + 1.0)) * amp;
    //
    let tail = 0.35 + 0.65 * sat(1.0 - st.x);
    st.y += 0.045 * amp * tail * sin(st.x * 7.0 - time * 4.2 - fi * 0.4);
    st.x += 0.02 * amp * sin(st.y * 6.0 + time * 3.1);
    let band = fract(time * 0.45);
    let bd = exp(-pow((st.y - band) * 9.0, 2.0));
    st.x += bd * 0.012 * amp;
    if (any(st < vec2f(0.0)) || any(st > vec2f(1.0))) { continue; }
    let tx = textureSampleLevel(atlasT, atlasS, mix(R.xy, R.zw, st), 0.0);
    let scan = 0.82 + 0.18 * sin(st.y * 220.0 + time * 6.0);
    let flick = 0.9 + 0.1 * sin(time * 11.0 + fi * 2.0) * sin(time * 3.7);
    let edge = smoothstep(0.0, 0.06, min(min(st.x, 1.0 - st.x), min(st.y, 1.0 - st.y)));
    c += tx.rgb * tx.a * C.rgb * C.w * scan * flick * (1.0 + 0.6 * bd) * edge * exp(-t * fog);
  }
  return c;
}

//
fn tonemap(x: vec3f, satn: f32) -> vec3f {
  let m1 = mat3x3f(0.842479, 0.0423282, 0.0423756, 0.0784336, 0.878468, 0.0784336, 0.0792237, 0.0791661, 0.879142);
  let m2 = mat3x3f(1.19688, -0.0528968, -0.0529716, -0.0980209, 1.15190, -0.0980435, -0.0990297, -0.0989612, 1.15107);
  var v = m1 * max(x, vec3f(0));
  v = clamp((log2(max(v, vec3f(1e-10))) + 12.47393) / 16.5, vec3f(0), vec3f(1));
  let x2 = v * v; let x4 = x2 * x2;
  v = 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + 0.4298 * x2 + 0.1191 * v - 0.00232;
  //
  v = pow(max(v, vec3f(0)), vec3f(1.25));
  let l = dot(v, vec3f(0.2126, 0.7152, 0.0722));
  v = l + (v - l) * satn * 1.25;
  return clamp(m2 * v, vec3f(0), vec3f(1));
}
`;
