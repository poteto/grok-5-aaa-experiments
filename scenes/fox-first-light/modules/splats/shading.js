import { FIELD_WGSL as LT_FIELD } from '../wood/gx/light-field.js';
export const FIBER_FUNCS =
  LT_FIELD +
  /* wgsl */ `fn cyl(T: vec3f, V: vec3f, L: vec3f) -> f32 {
  let lp = L - T * dot(L, T); let vp = V - T * dot(V, T); let ll = length(lp); let vl = length(vp);
  if (ll < 1e-4 || vl < 1e-4) { return 0.0; }
  let ca = clamp(dot(lp, vp) / (ll * vl), -1.0, 1.0); let an = acos(ca);
  return ll * (sin(an) + (PI - an) * ca) / 4.0;
}
fn cShadow(p: vec3f) -> f32 {
  let q = p + frame.sunDir.xyz * fu.b.z;
  let ci = cascadeIndex(viewDepth(p));
  let sp = frame.shadowMat[ci] * vec4f(q, 1.0); let uv = sp.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return 1.0; }
  let o = 1.5 / 2048.0;
  var s = textureSampleCompareLevel(shadowMap, shadowSmp, uv + vec2f(o, o * 0.5), ci, sp.z) + textureSampleCompareLevel(shadowMap, shadowSmp, uv - vec2f(o, o * 0.5), ci, sp.z)
        + textureSampleCompareLevel(shadowMap, shadowSmp, uv + vec2f(-o * 0.5, o), ci, sp.z) + textureSampleCompareLevel(shadowMap, shadowSmp, uv - vec2f(-o * 0.5, o), ci, sp.z);
  return s * 0.25;
}
`;

export const FIBER_LOOK = { amb: 1.1, trans: 1.0, self: 0.65, aoShare: 1.0 };

export const FIBER_SHADE = /* wgsl */ `  let tauS = ex.x * fu.a.w;
  var ltS = sh; var ltG = sh;
  if (frame.params3.x + frame.params3.z > 0.0) {
    let pl = ltPool(M, 0.3); let w = ltWin(M);
    ltG = mix(sh, saturate(pl * mix(0.5, 1.15, w) + (1.0 - pl) * 0.2 * w) * mix(0.7, 1.0, sh), ltZone(M));
    ltS = mix(sh, ltG, saturate(frame.params3.x));
  }
  let sun = frame.sunColor.rgb * ltS;
  let T1 = exp(-tauS);
  let up = skyIrradiance(vec3f(0, 1, 0));
  let bounce = (frame.sunColor.rgb * max(L.y, 0.0) * 0.85 / PI + up * 0.8) * 0.9;
  var amb = skyIrradiance(N) + bounce * (0.5 - 0.5 * N.y) * 0.6;
  let ct = dot(-V, L);
  var dir: vec3f; var am: vec3f;
  var s: Splat; s.cls = CL_LEAF; s.round = 0.0; s.caps = blob;
  if (mat == 2u) {
    let n = sN(N + vec3f(0, 1.2, 0)); let al = vec3f(0.9, 0.92, 0.95);
    dir = al / PI * sun * (saturate(dot(n, L) * 0.8 + 0.2) * T1 + 0.12 * exp(-tauS * 0.4)) + vec3f(0.8, 0.9, 1.0) * sun * phaseHG(ct, 0.6) * 0.15 * exp(-tauS * 0.6);
    am = al * (amb * (1.0 / (1.0 - 0.8 * (1.0 - ao))) * ao * 0.9 + bounce * 0.1);
    s.cls = CL_SNOW; s.n = n; s.round = 0.5;
  } else {
    let wood = mat == 1u;
    let h = rnd(W.x * 131u + li);
    var dif = select(cyl(T, V, L), saturate(dot(N, L)) * 0.7 + 0.3 * saturate(0.5 + 0.5 * dot(vec3f(0, 1, 0), L) + 0.3), blob);
    let tl = dot(T, L); let sinL = sqrt(saturate(1.0 - tl * tl));
    dir = alb / PI * dif * sun * T1 * 1.1;
    am = alb * amb * ao;
    if (!wood) {
      // light passing through a blade: broad diffuse transmission plus a forward lobe
      let back = saturate(0.55 - 0.6 * dot(N, L)) * sinL;
      let tr = alb * vec3f(1.0, 0.86, 0.72);
      let fl = select(1.0, 1.5, mat == 3u);
      let trans = (0.5 / PI * back + phaseHG(ct, 0.55) * 1.3 * fl) * fu.a.z * (0.6 + 0.8 * h);
      dir += tr * sun * mix(vec3f(T1), pow(vec3f(0.6, 0.5, 0.4), vec3f(tauS)), 0.25) * trans;
      dir += alb * sun * (exp(-tauS * 0.4) - T1) * 0.25 / PI;
      am += alb * fl * ao * (skyIrradiance(sN(vec3f(-V.x, 0.6, -V.z))) * 0.3 + bounce * 0.12);
      // sheen along dry stems
      let hh = dot(T, sN(L + V));
      dir += sun * T1 * exp(-hh * hh * 30.0) * 0.012 * (0.5 + h);
    } else {
      s.cls = CL_WOOD; s.round = 0.7;
      dir += alb * sun * T1 * pow(saturate(ct), 6.0) * 0.2;
    }
    if (frame.params3.z > 0.0) {
      let fwd = 0.35 + 0.65 * pow(saturate(ct * 0.8 + 0.3), 3.0);
      let deep = exp(-tauS * 0.5);
      dir += (alb * 1.2 + vec3f(0.06, 0.045, 0.03)) * frame.sunColor.rgb * ltG * fwd * deep * (0.6 + 0.8 * h) * select(0.10, 0.16, wood) * frame.params3.z;
      // stems buried in the clump
      am *= mix(1.0, mix(0.78, 1.06, exp(-tauS * 0.8)), saturate(frame.params3.z));
    }
    s.n = N;
    am *= fu.a.y;
  }
  var c = am + dir;
  if (mat != 2u) { c = ltAir(c, M, frame.params3.y); }
  if (mat == 1u) { c *= frame.lk[4].z; } else if (mat != 2u) { c = lookTrim(c, frame.lk[1].x, frame.lk[1].y); }
`;
