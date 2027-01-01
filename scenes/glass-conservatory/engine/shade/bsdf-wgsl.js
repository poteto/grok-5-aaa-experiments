export const BSDF_WGSL = /* wgsl */ `
struct Bsdf { n: vec3f, v: vec3f, NoV: f32, rough: f32, a: f32, f0: vec3f, diffC: vec3f, T: vec3f, hasT: bool, padK: bool, contact: f32 };

fn bsdfPrep(si: SurfaceIn, s: Surface) -> Bsdf {
  var b: Bsdf; let v = si.v;
  var n = s.n;
  let nv0 = dot(n, v); if (nv0 < 0.02) { n = normalize(n + v * (0.02 - nv0)); }
  let padK = s.specular < 0.0;
  b.n = n; b.v = v; b.NoV = max(dot(n, v), 1e-3); b.rough = clamp(s.roughness, 0.03, 1.0); b.a = b.rough * b.rough; b.padK = padK;
  b.f0 = mix(vec3f(0.08 * abs(s.specular) * select(1.0, 0.4, padK)), s.albedo, s.metalness);
  b.diffC = s.albedo * (1.0 - s.metalness); b.hasT = any(s.transmission > vec3f(0.0)); b.T = min(s.transmission, vec3f(0.6));
  b.contact = mix(1.0, s.ao, 0.35);
  return b;
}

fn bsdfDirectBase(b: Bsdf, si: SurfaceIn, s: Surface, L: vec3f, sun: vec3f) -> vec3f {
  let n = b.n; let v = b.v; let NoV = b.NoV; let rough = b.rough; let a = b.a; let f0 = b.f0; let diffC = b.diffC; let hasT = b.hasT; let T = b.T; let contact = b.contact;
  let NoL = dot(n, L);
  var col = vec3f(0.0);
  if (NoL > 0.0) {
    let h = normalize(L + v);
    let NoH = max(dot(n, h), 0.0); let VoH = max(dot(v, h), 0.0);
    let fd90 = 0.5 + 2.0 * VoH * VoH * rough;
    let fd = (1.0 + (fd90 - 1.0) * pow(1.0 - NoL, 5.0)) * (1.0 + (fd90 - 1.0) * pow(1.0 - NoV, 5.0));
    let Fr = F_Schlick(f0, VoH);
    let sa = max(a, 0.012);
    let spec = min(D_GGX(NoH, sa) * V_SmithGGXCorrelated(NoV, NoL, sa), 40.0) * Fr * select(1.0, mix(0.7, 1.0, s.clearcoat), hasT);
    let l0 = min(luma(spec) * NoL * 110.0, 20.0); let l1 = l0 * l0; let lspec = select(spec, spec * inverseSqrt(sqrt(1.0 + l1 * l1)), hasT && s.clearcoat <= 0.0);
    col += (diffC / PI * fd * (1.0 - Fr) + lspec) * sun * NoL * contact;
    if (s.sheen > 0.0) { col += (diffC + 0.05) * s.sheen * pow(1.0 - NoV, 3.0) * sun * (0.3 + NoL) * 0.4; }
    if (s.clearcoat > 0.0) {
      let ca = max(s.clearcoatRough * s.clearcoatRough, 0.006);
      let Fc = F_Schlick1(0.04, VoH) * s.clearcoat;
      col = col * (1.0 - Fc) + min(D_GGX(NoH, ca) * V_SmithGGXCorrelated(NoV, NoL, ca), 60.0) * Fc * sun * NoL;
    }
  }
  if (hasT) {
    let bl = max(-NoL + 0.12, 0.0) / 1.12;
    let c = dot(v, -L);
    let hg = 0.75 / (4.0 * PI * pow(1.25 - c, 1.5)) / 0.8;
    let beta = clamp(s.transFwd, 0.0, 1.0);
    col += T * sun * bl * ((1.0 - beta) / PI + beta * hg) * contact;
    col += (T + diffC) * sun * pow(saturate(c), 6.0) * pow(1.0 - NoV, 2.0) * 0.15;
  }
  return col;
}
// Response to indirect light from lightAmbient().
fn bsdfAmbientBase(b: Bsdf, si: SurfaceIn, s: Surface, li: Ambient) -> AmbOut {
  let v = b.v; let NoV = b.NoV; let rough = b.rough; let f0 = b.f0; let diffC = b.diffC; let hasT = b.hasT; let T = b.T; let padK = b.padK;
  let amb = li.amb; let ambB = li.ambB; let specIn = li.specIn; let specOcc = li.specOcc; let R = li.R;
  let mao = select(s.ao, mix(s.ao, 1.0, 0.25), hasT);
  var ind = diffC * amb * mao;
  if (hasT) { ind += T * ambB * mao * 0.9; }
  if (s.sheen > 0.0) { ind += (diffC + 0.03) * amb * s.sheen * (0.3 + pow(1.0 - NoV, 3.0)) * mao; }
  var sp = specIn * envBRDF(f0, rough, select(NoV, max(NoV, 0.12), hasT)) * mao;
  if (padK) { sp = sp * 0.45; }
  if (hasT) { sp *= mix(0.7, 1.0, saturate(s.clearcoat)); }
  if (s.clearcoat > 0.0) { sp += mix(specIn, textureSampleLevel(envTex, linSamp, R, 1.0).rgb * specOcc, 0.5) * F_Schlick1(0.04, NoV) * s.clearcoat * mao; }
  return AmbOut(ind, sp, gAlbFor(diffC, T, hasT));
}
fn gAlbFor(diffC: vec3f, T: vec3f, hasT: bool) -> vec4f { return vec4f(sqrt(saturate(diffC + T * 0.3)), select(0.0, 1.0, hasT)); }
struct AmbOut { ind: vec3f, sp: vec3f, alb: vec4f };

const OX_BEAM: vec3f = vec3f(0.9200, 1.0500, 0.4000);
const OX_LEVEL: vec3f = vec3f(1.0500, 1.0000, 1.4000);
const OX_COOL: vec3f = vec3f(0.9200, 1.0200, 1.0800);
fn oxBeam(T: vec3f, rich: f32, live: f32) -> vec3f { return mix(T, T * mix(OX_LEVEL, OX_BEAM, rich), live); }

fn oxPanes(r: vec3f) -> f32 {
  let c = vec4f(dot(r, vec3f(0.86, 0.30, 0.41)), dot(r, vec3f(-0.84, 0.32, 0.44)), dot(r, vec3f(0.3, 0.9, -0.316)), dot(r, vec3f(0.0, 0.45, 0.893)));
  let d = vec4f(dot(r, vec3f(0.75, 0.30, -0.59)), dot(r, vec3f(-0.70, 0.33, -0.63)), dot(r, vec3f(0.05, 0.5, -0.865)), dot(r, vec3f(-0.35, 0.9, 0.26)));
  let e = saturate(max(c, d) * 7.0000 - vec4f(0.8200 * 7.0000));
  let k = max(max(e.x, e.y), max(e.z, e.w));
  return k * k * (3.0 - 2.0 * k);
}

fn bsdfDirectLeaf(b: Bsdf, si: SurfaceIn, s: Surface, L: vec3f, sun: vec3f) -> vec3f {
  let n = b.n; let v = b.v; let NoV = max(b.NoV, 0.03); let NoL = dot(n, L); let gNoL = dot(si.n, L);
  var col = vec3f(0.0);
  if (NoL > 0.0) {
    let h = normalize(L + v); let NoH = max(dot(select(n, folN, dot(folN, folN) > 0.5), h), 0.05); let VoH = max(dot(v, h), 0.05);
    let s2 = max(b.a * b.a, 0.015); let c2 = NoH * NoH; let t2 = (1.0 - c2) / (c2 * s2);
    let D = ((0.6 + 0.25 * folSpec.y) * exp(-t2) + 0.1 * (1.0 - 0.6 * folSpec.y) * exp(-0.25 * t2)) / (PI * s2 * c2 * c2);
    let G = min(1.0, 2.0 * NoH * min(NoV, NoL) / VoH);
    let Fr = F_Schlick1(b.f0.x, VoH);
    let spec = D * G * Fr / (4.0 * NoV) * (s.aux.x + s.model.x * 0.5) * (1.0 - s.clearcoat) * folSpec.x;
    let k = min(spec * 110.0 / (1.0 + folKC().w * folSpec.y), 10.0); let k2 = k * k;
    let dc = b.diffC * mix(vec3f(1.0), OX_COOL, s.aux.z);
    col = dc * (NoL * 0.9200 / PI * (1.0 - Fr)) + vec3f(spec * inverseSqrt(sqrt(1.0 + k2 * k2)));
    if (s.clearcoat > 0.0) {
      let ca = max(s.clearcoatRough * s.clearcoatRough, 0.006); let Fc = F_Schlick1(0.04, VoH) * s.clearcoat;
      col = col * (1.0 - Fc) + vec3f(min(D_GGX(NoH, ca) * V_SmithGGXCorrelated(NoV, NoL, ca), 60.0) * Fc * NoL);
    }
  }
  let bl = max(mix(-gNoL, -NoL, 0.85) + 0.1000, 0.0) / (1.0 + 0.1000);
  if (bl > 0.0) {
    let c = dot(v, -L); let x = 1.25 - c;
    let ph = mix(1.0 / PI, 0.0746 / (x * sqrt(x)), s.transFwd);
    let o = 1.0 - min(bl, 1.0); let rim = 1.0 - b.NoV; let c1 = saturate(c); let c3 = c1 * c1 * c1;
    let g = max((s.model.y - (o - 0.6400) * 1.6000) * 1.1, -2.5) - 0.06;
    var tb = oxBeam(b.T, s.model.z, s.aux.z) * exp2(g * vec3f(1.1, 1.0, 1.1));
    tb /= sqrt(1.0 + tb.g * tb.g * 60.0000);
    col += tb * (bl * ph * 1.9500) + (b.T + b.diffC) * (c3 * c3 * rim * rim * 0.15);
  }
  return col * sun * b.contact;
}
fn bsdfAmbientLeaf(b: Bsdf, si: SurfaceIn, s: Surface, li: Ambient) -> AmbOut {
  let mao = mix(s.ao, 1.0, 0.25); let NoV = max(b.NoV, 0.12);
  let avg = (li.amb + li.ambB) * 0.5; let dif = (li.amb - li.ambB) * (0.5 * (1.0 + 0.8000));
  let tilt = 1.0 + 0.8000 * clamp((b.n.y - si.n.y) * 1.8, -0.4, 0.3);
  let occ = mao * (1.0 + s.aux.y);
  let amb = clamp(avg + dif, li.amb * 0.5, li.amb * 1.3 + avg * 0.05) * (occ * tilt * 0.7600);
  let ambB = clamp(avg - dif, li.ambB * 0.5, li.ambB * 1.3 + avg * 0.05) * (occ * 0.9 * 0.6500);
  var sp = li.specIn * (envBRDF(b.f0, b.rough, NoV).x * s.aux.x * min(occ, mao) * (1.0 + 0.4 * saturate(s.clearcoat)));
  let body = b.diffC * amb * (1.0 - folSpec.w);
  let ya = luma(li.amb); let yb = luma(li.ambB);
  let behind = saturate((yb - ya) / (ya + yb + 1e-4) * 2.0 - 0.2) * s.aux.z;
  var th = mix(b.T, oxBeam(b.T, s.model.z, s.aux.z), behind) * exp2(behind * (0.4000 + s.model.y * 0.4000));
  th *= 1.0 - folSpec.z;
  let ind = body + th * ambB;
  if (s.model.x > 0.01) {
    let up = saturate((b.n.y - 0.45) * 2.2);
    let e = (oxPanes(li.R) + up * up * 0.3000) * s.model.x;
    let sh = mix(li.specIn, max(li.amb, avg), 0.5) * (e * 0.2000 * 2.17 * s.specular * occ);
    let lim = luma(body + th * ambB) * 0.8000;
    sp += sh * (lim / (lim + luma(sh) + 1e-5));
  }
  if (s.clearcoat > 0.0) { sp += mix(li.specIn, textureSampleLevel(envTex, linSamp, li.R, 1.0).rgb * li.specOcc, 0.5) * F_Schlick1(0.04, b.NoV) * s.clearcoat * mao; }
  return AmbOut(ind, sp, gAlbFor(b.diffC, b.T, true));
}

fn bsdfDirect(b: Bsdf, si: SurfaceIn, s: Surface, L: vec3f, sun: vec3f) -> vec3f { if (s.model.w > 7.5) { return bsdfDirectLeaf(b, si, s, L, sun); }
  let c = bsdfDirectBase(b, si, s, L, sun); if (s.aux.w == 2.0) { return c * saturate(1.0 - s.aux.x); } return c; }
fn bsdfAmbient(b: Bsdf, si: SurfaceIn, s: Surface, li: Ambient) -> AmbOut { if (s.model.w > 7.5) { return bsdfAmbientLeaf(b, si, s, li); }
  var o = bsdfAmbientBase(b, si, s, li); if (s.aux.w == 2.0) { o.ind *= max(1.0 + s.aux.y, 0.0); o.sp *= max(1.0 + s.aux.z, 0.0); } return o; }
`;
