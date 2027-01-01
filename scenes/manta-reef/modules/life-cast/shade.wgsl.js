import { RIG_WGSL } from './rig.wgsl.js';
import { HEAD, NJ } from './rig.js';

export const TUNE = {
  gain: 1.05,
  warm: 0.0,
  sat: 0.7,
  contrast: 0.85,
  sheen: 0.8,
  ceil: 1.0,
  veil: 0.06,
  fade: 0.04,
  bump: 0.6,
  sun: 0.3,
  warmFrom: 2.5,
  warmFall: 5,
};

const COMMON = (env) => `
const LC_LW = vec3f(0.2126, 0.7152, 0.0722);
fn lcCaus(p: vec3f) -> f32 { return ${/fn\s+volumeCaustic\s*\(/.test(env || '') ? 'volumeCaustic(p)' : 'causticFactor(p, frame.sunDir.xyz).g'}; }
//
fn lcBack(p: vec3f) -> vec3f {
  let o = frame.camPos.xyz; let dv = p - o; let r = max(length(dv), 1e-3); let v = dv / r;
  var far = 100.0;
  if (v.y > 1e-3) { far = clamp(-o.y / v.y, r + 1.0, 100.0); }
  let base = applyMediumForward(vec3f(0.0), p);
  let want = max(applyMediumForward(vec3f(0.0), o + v * max(far, r + 1.0)) - base, vec3f(0.0));
  let c0 = want / max(mediumTransmittance(p), vec3f(0.03));
  let got = max(applyMediumForward(c0, p) - base, vec3f(0.0));
  let k = clamp(dot(want, LC_LW) / max(dot(got, LC_LW), 1e-5), 0.5, 2.0);
  let hue = clamp(want / max(got * k, vec3f(1e-5)), vec3f(0.6), vec3f(1.6));
  return min(c0 * k * hue, vec3f(8.0));
}
`;

export const lightWGSL = (env) =>
  COMMON(env) +
  `
@group(2) @binding(0) var<storage, read> hlI: array<vec4f>;
@group(2) @binding(1) var<storage, read_write> hlO: array<vec4f>;
@compute @workgroup_size(16) fn csLight(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x;
  if (i * 4u >= arrayLength(&hlO)) { return; }
  let b = i * ${HEAD + NJ}u;
  let A = hlI[b]; let F = hlI[b + 3u].xyz;
  if (A.w <= 0.0) { return; }
  let L = frame.sunDir.xyz;
  let o = A.xyz + L * (0.05 + 0.35 * A.w);
  let s0 = sunShadow(o + F * 0.3 * A.w, L); let s1 = sunShadow(o - F * 0.3 * A.w, L);
  hlO[i * 4u] = vec4f(sunIrradiance(A.xyz), s0);
  hlO[i * 4u + 1u] = vec4f(ambientIrradiance(A.xyz, vec3f(0.0, 1.0, 0.0)), s1);
  hlO[i * 4u + 2u] = vec4f(ambientIrradiance(A.xyz, vec3f(0.0, -1.0, 0.0)), 0.0);
  hlO[i * 4u + 3u] = vec4f(lcBack(A.xyz), 1.0);
}
`;

const f = (x) => Number(x).toFixed(4);
export const shadeWGSL = (env, t = TUNE) =>
  COMMON(env) +
  RIG_WGSL +
  `
@group(2) @binding(2) var<storage, read> hfL: array<vec4f>;
@group(2) @binding(3) var tAlb: texture_2d<f32>;
@group(2) @binding(4) var tNrm: texture_2d<f32>;
@group(2) @binding(5) var tMsk: texture_2d<f32>;
@group(2) @binding(6) var tSmp: sampler;
struct HO {
  @builtin(position) clip: vec4f,
  @location(0) @interpolate(perspective, centroid) w: vec3f,
  @location(1) @interpolate(perspective, centroid) n: vec3f,
  @location(2) @interpolate(perspective, centroid) rest: vec3f,
  @location(3) @interpolate(perspective, centroid) uv: vec2f,
  @location(4) @interpolate(perspective, centroid) tex: vec2f,
  @location(5) @interpolate(flat) id: vec2u,
  @location(6) @interpolate(perspective, centroid) lat: vec3f,
  @location(7) @interpolate(perspective, centroid) fwd: vec3f,
  @location(8) @interpolate(perspective, centroid) caus: f32,
};
fn lcVert(vi: VIn, ii: u32, pull: f32) -> HO {
  let D = hfDeform(vi, ii);
  let b = ii * HF_STRIDE;
  let sp = u32(hfI[b + 1u].w);
  let S3 = hfS[sp * 6u + 3u];
  let part = u32(vi.extra.x);
  var o: HO;
  o.w = D.w; o.n = D.n; o.rest = vi.pos; o.uv = vi.uv;
  var t = vec2f((0.52 - vi.pos.z) / (S3.x + 0.02), (S3.y - vi.pos.y) / (2.0 * S3.y) * 0.75);
  if (part >= 5u) {
    let u = select(vi.uv, vec2f(0.5, 0.3), part == 7u);
    t = vec2f((select(0.0, 256.0, part >= 6u) + 8.0 + u.x * 240.0) / 512.0, (392.0 + u.y * 112.0) / 512.0);
  }
  o.tex = (vec2f(f32(sp % 4u), f32(sp / 4u)) + t) / vec2f(4.0, 4.0);
  o.id = vec2u(ii, part + select(0u, 16u, vi.extra.z < 0.0));
  o.lat = D.lat; o.fwd = D.fwd;
  o.clip = frame.viewProj * vec4f(D.w, 1.0);
  if (pull > 0.0) {
    let c = frame.viewProj * vec4f(D.w + normalize(frame.camPos.xyz - D.w) * pull * hfI[b].w, 1.0);
    o.clip.z = c.z / c.w * o.clip.w;
  }
  o.caus = lcCaus(D.w);
  return o;
}
@vertex fn vs(vi: VIn, @builtin(instance_index) ii: u32) -> HO { return lcVert(vi, ii, 0.0); }
@vertex fn vsFin(vi: VIn, @builtin(instance_index) ii: u32) -> HO { return lcVert(vi, ii, 0.025); }

fn hsq(x: f32) -> f32 { return x * x; }
fn hnz(v: vec3f, f: vec3f) -> vec3f { let l = dot(v, v); return select(f, v * inverseSqrt(max(l, 1e-20)), l > 1e-12); }
struct HS { c: vec3f, a: f32 };

fn lcShade(i: HO) -> HS {
  let dUv = fwidth(i.uv);
  let blur = 1.5 + distance(frame.camPos.xyz, i.w) / 14.0;
  let gx = dpdx(i.tex) * blur; let gy = dpdy(i.tex) * blur;
  let ndx = dpdx(i.n); let ndy = dpdy(i.n);
  let nvar = min(dot(ndx, ndx) + dot(ndy, ndy), 0.2);
  let tA = textureSampleGrad(tAlb, tSmp, i.tex, gx, gy).rgb;
  let tN = textureSampleGrad(tNrm, tSmp, i.tex, gx, gy).rgb;
  let tM = textureSampleGrad(tMsk, tSmp, i.tex, gx, gy).rgb;
  let idx = i.id.x; let part = i.id.y & 15u;
  let b = idx * HF_STRIDE;
  let A = hfI[b]; let sp = u32(hfI[b + 1u].w); let sb = sp * 6u;
  let vr = hfI[b + 6u].w; let clock = hfI[b + 5u].w;
  let l0 = hfL[idx * 4u]; let l1 = hfL[idx * 4u + 1u]; let l2 = hfL[idx * 4u + 2u]; let back = hfL[idx * 4u + 3u].xyz;
  let L = frame.sunDir.xyz;
  let V = hnz(frame.camPos.xyz - i.w, vec3f(0.0, 0.0, 1.0));
  var N = hnz(i.n, vec3f(0.0, 1.0, 0.0));
  let lat = hnz(i.lat, vec3f(1.0, 0.0, 0.0)); let fwd = hnz(i.fwd, vec3f(0.0, 0.0, 1.0)); let up = hnz(cross(fwd, lat), vec3f(0.0, 1.0, 0.0));
  let fin = part >= 2u;
  if (fin && dot(N, V) < 0.0) { N = -N; }
  let dist = distance(frame.camPos.xyz, A.xyz);
  let near = 1.0 - smoothstep(4.0, 16.0, dist);
  let far = smoothstep(5.0, 16.0, dist);
  let vis = clamp(mix(l1.w, l0.w, clamp(0.5 + i.rest.z / 0.6, 0.0, 1.0)), 0.0, 1.0);
  let shade = mix(0.6, 1.0, vis);
  let e0 = l1.xyz + l0.xyz * 0.16;
  let g0 = max(e0.g, 1e-4);
  let E = mix(e0, vec3f(max(e0.r, 0.7 * g0), e0.g, min(e0.b, 1.2 * g0)), ${f(t.warm)} * near) * ${f(t.gain)};
  let EL = dot(E, LC_LW);
  let Eh = E / max(EL, 1e-4);
  let sun = mix(l0.xyz, vec3f(dot(l0.xyz, LC_LW)) * Eh, 0.5 * near) * vis * ${f(t.gain)};
  let caus = clamp(i.caus, 0.6, 1.5);
  let q = vec2f(0.5 - i.rest.z, i.rest.y);
  let uv = select(clamp(i.uv, vec2f(-1.0), vec2f(1.0)), clamp(i.uv, vec2f(0.0), vec2f(1.0)), fin);
  var c: vec3f; var alpha = 1.0;
  let top = EL / PI * ${f(t.ceil)} + 0.015;

  if (part == 1u) {
    let r = length(uv); let aa = clamp(max(dUv.x, dUv.y), 0.03, 0.35);
    //
    let st = floor(clock * 0.8);
    let gaze = (hash22(vec2f(st, vr * 50.0)) - 0.5) * vec2f(0.25, 0.12);
    let pq = uv - gaze - vec2f(0.04, 0.0);
    let pr = length(pq * vec2f(select(1.0, 0.82, pq.x > 0.0), 1.05));
    let pupil = 1.0 - smoothstep(0.58 - aa, 0.58 + aa, pr);
    let fib = 0.85 + 0.3 * vnoise2(vec2f(atan2(pq.y, pq.x) * 6.0, r * 3.0));
    var iris = hfS[sb + 4u].rgb * fib * (1.0 - 0.85 * smoothstep(0.65, 0.95, r)) * (1.0 - 0.5 * smoothstep(-0.1, 0.7, uv.y));
    c = iris * (1.0 - pupil) * E / PI * 0.6 * shade + E * 0.003;
    let R = reflect(-V, N);
    let F = 0.03 + 0.3 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
    c += E / PI * (F * smoothstep(-0.2, 0.8, R.y) * 1.5 + 0.6 * pow(max(dot(R, hnz(L + V * 0.7, L)), 0.0), 50.0) * shade);
    c = mix(c, back * 0.7, 0.2 * smoothstep(0.1, 0.3, aa));
  } else {
    let S3 = hfS[sb + 3u];
    let h = select(uv.y, clamp(q.y / S3.w, -1.0, 1.0), fin);
    //
    let j1 = fract(vr * 7.13 + 0.31) - 0.5; let j2 = fract(vr * 3.71 + 0.77) - 0.5;
    var alb = tA * (1.0 + 0.2 * j1) * vec3f(1.0 + 0.12 * j2, 1.0, 1.0 - 0.12 * j2);
    alb *= 1.0 + 0.16 * (vnoise2(q * 7.0 + vr * 23.0) - 0.5);
    alb = mix(alb, vec3f(dot(alb, LC_LW)), clamp(1.0 - ${f(t.sat)} + 0.2 * (1.0 - near) + 0.15 * far, 0.0, 0.85));
    //
    let warmM = clamp((alb.r - alb.b) * 3.0, 0.0, 1.0);
    let keepW = exp(-max(dist - ${f(t.warmFrom)}, 0.0) / ${f(t.warmFall)});
    alb = mix(vec3f(dot(alb, LC_LW)), alb, mix(1.0, keepW, warmM * hfI[b + 7u].z));
    alb = clamp(mix(vec3f(0.2), alb, ${f(t.contrast)}), vec3f(0.03), vec3f(0.9));
    let ao = tM.z;
    let nm = (tN.xy - 0.5) * 2.0 * ${f(t.bump)};
    let tilt = -fwd * nm.x + up * nm.y;
    let Ns = hnz(N + tilt - N * dot(N, tilt), N);
    let nl = dot(Ns, L); let nv = clamp(dot(Ns, V), 0.0, 1.0);
    if (fin) {
      // fin roots take the body's light so the join disappears
      let fsky = pow(clamp(0.5 + 0.5 * clamp((up.y * h * 0.8 + N.y) * 1.3 + 0.3 * h * up.y, -1.0, 1.0), 0.0, 1.0), 2.1);
      let rootL = mix(0.14, 1.15, fsky) * 0.88 + 0.08;
      let freeL = 0.42 + 0.22 * h + 0.2 * max(nl, 0.0);
      c = alb * E / PI * mix(rootL, freeL, select(smoothstep(0.0, 0.8, uv.y), 1.0, part >= 5u)) * shade * ao;
      let thru = max(-nl, 0.0) * 0.15 + 0.15 * pow(max(dot(V, -L), 0.0), 3.0);
      c += alb * alb * 2.0 * sun * thru / PI * (1.3 - tM.y);
      alpha = tM.y;
      let fe = clamp(dUv, vec2f(1e-4), vec2f(0.4));
      let eu = min(uv.x, 1.0 - uv.x);
      if (part == 8u) { alpha = 0.9 * (1.0 - smoothstep(0.8, 1.0, uv.y)); c = vec3f(0.62, 0.62, 0.6) * E / PI * 0.7 * shade; }
      else if (part == 7u) { alpha = 0.85; c = vec3f(0.6, 0.58, 0.5) * E / PI * 0.6 * shade; }
      else {
        alpha = clamp(alpha, 0.0, 0.97) * clamp((1.0 - uv.y) / max(fe.y * 2.0, 0.06) + 0.05, 0.0, 1.0) * mix(1.0, clamp(eu / (fe.x * 1.8) + 0.05, 0.0, 1.0), smoothstep(0.0, 0.3, uv.y));
        if (part >= 5u) { alpha *= smoothstep(0.0, 0.2, eu) * 0.5 + 0.5; }
      }
    } else {
      let Nr = hnz(Ns + up * (h * 0.75) + fwd * ((0.4 - q.x) * 0.6), Ns);
      let sky = pow(clamp(0.5 + 0.5 * clamp(Nr.y * 1.3 + 0.3 * h * up.y, -1.0, 1.0), 0.0, 1.0), 2.1);
      let amb = E * mix(0.14, 1.15, sky) * shade;
      let wrapL = max((dot(Nr, L) + 0.25) / 1.25, 0.0);
      c = alb * (amb * 0.92 + sun * caus * wrapL * ${f(t.sun)}) / PI * ao;
      c += alb * l2.xyz / PI * (1.0 - sky) * 1.2 * ao;
      c *= mix(1.0, caus, 0.6 * sky * vis);
      c *= mix(0.78, 1.0, smoothstep(0.0, 0.6, nv)) * (0.85 + 0.22 * exp(-hsq((q.x - 0.35) / 0.32)));
      //
      let metal = tM.x * ${f(t.sheen)} * ao;
      if (metal > 0.01) {
        let sg = select(-1.0, 1.0, i.rest.x >= 0.0);
        let Ng = hnz(mix(N, lat * sg, 0.35) + tilt * 1.5 + up * (0.25 * h + 0.1 * j1) + fwd * ((0.38 - q.x) * 0.6), Ns);
        let rough = clamp(tN.z + nvar, 0.2, 0.85);
        let R = reflect(-V, Ng);
        let el = R.y + 0.6 * V.y;
        let gg = exp(2.8 / (1.0 + 1.5 * rough) * clamp(el, -0.8, 0.8));
        let envC = mix(back / max(dot(back, LC_LW), 1e-4), Eh, 0.8) * (EL / PI * 0.34 * gg / (1.0 + 0.2 * gg));
        let F0 = mix(vec3f(0.8, 0.9, 1.0), alb / max(max(alb.r, max(alb.g, alb.b)), 0.05), 0.6) * 0.7;
        let H = hnz(V + L, Ng); let a2 = rough * rough; let nl2 = max(dot(Ng, L), 0.0);
        let spc = min(dGGX(max(dot(Ng, H), 0.0), a2) * vSmith(max(dot(Ng, V), 1e-3), nl2, a2) * nl2, 3.0);
        let refl = F0 * (envC * shade * 1.6 + sun * caus * spc * 0.4);
        let meanR = dot(F0, LC_LW) * EL / PI * 0.45 * shade;
        let ratio = clamp(dot(refl, LC_LW) / max(meanR, 1e-5), 0.45, 2.0);
        c = mix(c, c * ratio * 1.1, clamp(metal, 0.0, 1.0) * 0.8);
      }
    }
    let rim = select(1.0 - smoothstep(0.0, 0.55, nv), 0.0, fin);
    //
    let small = clamp(log(0.5 / max(S3.w * A.w, 0.005)) / log(50.0), 0.0, 1.0);
    c = mix(c, back, clamp(${f(t.veil)} + 0.06 * (1.0 - near) + (1.0 - exp(-${f(t.fade)} * small * dist)) + 0.14 * rim * rim, 0.0, 0.8));
  }
  c = max(c, vec3f(0.0));
  let l = max(dot(c, LC_LW), 0.6 * max(c.r, max(c.g, c.b)));
  let kn = 0.6 * top; let rr = top - kn; let ex = max(l - kn, 0.0);
  c *= (min(l, kn) + rr * ex / (rr + ex)) / max(l, 1e-6);
  return HS(c, alpha);
}
@fragment fn fs(i: HO) -> @location(0) vec4f { return vec4f(applyMedium(lcShade(i).c, i.w), 1.0); }
@fragment fn fsFin(i: HO) -> @location(0) vec4f {
  let s = lcShade(i);
  return vec4f(applyMediumForward(s.c, i.w) * s.a, s.a);
}
`;

export const SHADOW_WGSL =
  RIG_WGSL.replaceAll('@group(2)', '@group(1)') +
  `
@vertex fn vsShadow(vi: VIn, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f { return shadowView.viewProj * vec4f(hfDeform(vi, ii).w, 1.0); }
`;
