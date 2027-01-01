export const LIGHT_SHADE_WGSL = /* wgsl */ `
fn vertexLight(v: VIn, vi: u32, inst: Instance, restWp: vec3f, n: vec3f) -> vec4f { return vec4f(0.0); }

fn vertexLight2(v: VIn, vi: u32, inst: Instance, restWp: vec3f, n: vec3f) -> vec4f { return vec4f(0.0); }

fn shadeFar(si: SurfaceIn, s: Surface) -> vec3f {
  let v = si.v;
  let c = dot(v, -F.sunDir.xyz); let k = s.aoBack;
  let Ls = F.sunColor.rgb * cloudSun(si.wp);
  let direct = s.albedo / PI * Ls * k * k * (0.3 + 0.6 * saturate(-c + 0.3));
  let glow = s.transmission * Ls * (0.01 + 0.3 * pow(saturate(c), 4.0));
  let ind0 = s.albedo * shIrradiance(s.n) * s.ao * 1.35 * stormAmb();
  gInd = vec3f(0.0); gAlb = vec4f(0.0);
  return direct + glow + ind0;
}
var<private> gtcC: GtcCell;
var<private> gtcHeld: f32 = 0.0;
fn gtcTake(p: vec3f, hasT: bool) -> bool {
  if (gtcHeld != 0.0) { return gtcHeld > 0.0; }
  if (gtcFree) { return false; }
  let off = select(ssvGeoN * 0.0300, vec3f(0.0), hasT);
  var t: vec4f;
  if (gtcLoose) { t = gtcAt0(p + off * 2.0 + vec3f(0.0, 0.04, 0.0)); } else {
    t = gtcNear(p, off, fract((F.ext[7].x - 1.0) / 64.0) * 64.0);
  }
  if (t.w == 0.0) { gtcHeld = -1.0; return false; } gtcC = gtcRead(t); gtcHeld = 1.0; return true; }

fn gtcPre(p: vec3f, hasT: bool) -> f32 {
  gtcHeld = 0.0; if (F.ext[7].x > 0.5 && gtcTake(p, hasT)) { return exp2(gtcC.m.y * GTC_SUNREL); }
  return 1.0;
}
var<private> gtcNearK: f32 = 1.0;

struct SunIn { col: vec3f, shadow: f32 };
fn lightSun(b: Bsdf, si: SurfaceIn, s: Surface) -> SunIn {
  let n = b.n; let hasT = b.hasT; let NoL = dot(n, F.sunDir.xyz);
  var shadow = 1.0;
  ssvLeaf = select(0.0, 1.0, hasT);
  if (NoL > 0.0 || hasT) { shadow = sunShadow(si.wp, select(n, -n, NoL < 0.0), si.fragCoord); }
  else { shadow = 0.0; }
  let inside = glassHouseMask(si.wp);
  let farK = mix(F.look[0].y, 1.0, inside); shadow *= farK;
  return SunIn(F.sunColor.rgb * (shadow * gtcNearK) * mix(vec3f(1.0), F.skyHorizon.rgb, inside), shadow);
}
struct Ambient { amb: vec3f, ambB: vec3f, specIn: vec3f, specOcc: f32, R: vec3f };
fn lightAmbient(b: Bsdf, si: SurfaceIn, s: Surface) -> Ambient {
  let n = b.n; let v = b.v; let rough = b.rough; let hasT = b.hasT;
  var amb = vec3f(0.0); var ambB = vec3f(0.0); var specIn: vec3f; var specOcc = 1.0;
  let R = reflect(-v, n);
  let env = textureSampleLevel(envTex, linSamp, R, min(rough * 7.0, 6.0)).rgb;
  if (F.probeMin.w < 0.5) {
    amb = shIrradiance(n); ambB = shIrradiance(-n); specIn = env;
  } else if (F.ext[7].x > 0.5 && gtcTake(si.wp + shadowRest, hasT)) {
    let C = gtcC; let gain = F.misc.y * F.ext[7].y; let KA = F.ext[3]; let KB = F.ext[4];
    let lk = select(gtcLeaf.xy, vec2f(1.0), C.fine);
    let more = gtcMore(C);
    let lift = exp2(more.y * KA.w);
    var la = gtcLum(C, n) * lk.x; var lb = gtcLum(C, -n) * lk.y;
    amb = gtcCol(C, n) * (la * gain * lift);
    ambB = gtcCol(C, -n) * (lb * gain * lift);
    let wide = select(gtcLum(C, R) * lk.x, la * mix(0.6, 1.0, saturate(R.y + 0.5)), C.fine);
    let gl = gtcGloss(la, wide, C.d, n, R, rough, select(KB.w, KB.z, hasT));
    specOcc = saturate(gl / (la + 0.5) * 0.5) * saturate(la * 0.4);
    specIn = mix(gtcCol(C, n), vec3f(0.96, 1.0, 1.08), 0.2500) * (gl * gain * KA.z * lift * select(0.9000, 0.9000, hasT));
    if (hasT) {
      let optics = s.model.w > 7.5;
      let kf = select(1.0, 1.3158, optics) * KA.x; let kb = select(1.1111, 1.7094, optics) * KA.y;
      let mean = (la + lb) * 0.5 + 1e-4;
      let ca = clamp(1.0 + KB.x * (la - mean) / mean, 0.5, 1.6);
      let cb = clamp(1.0 + KB.x * (lb - mean) / mean, 0.5, 1.6);
      amb *= kf * ca; ambB *= kb * cb;
      let th = select(more.x, gtcLeaf.z, gtcLeaf.z >= 0.0 && !C.fine) * F.ext[7].z;
      if (th > 0.0005) {
        let L = F.sunDir.xyz; let nl = dot(n, L); let mu = dot(v, -L);
        let ph = mix(1.0, min(0.75 / pow(1.25 - mu, 1.5), 4.0), 0.6);
        let e = F.sunColor.rgb * F.skyHorizon.rgb * vec3f(1.0000, 1.0000, 0.8500) * (th / PI * cloudSun(si.wp) * F.sunColor.w);
        ambB += e * (saturate(0.25 - nl * 0.9) * ph * kb * lift);
        amb += e * (saturate(0.3 + nl * 0.7) * KB.y * kf * lift);
      }
    }
    if (rough < select(0.22, 0.12, hasT) && F.cacheInv.w > 0.5) {
      let tr = cacheTrace(si.wp + ssvGeoN * 0.25, R, 0.1, 1.13, 22);
      specIn = mix(tr.rgb + env * tr.a * mix(0.4, 1.0, saturate(R.y * 2.0)), specIn, smoothstep(0.08, 0.22, rough));
    }
    let pad = s.model.w > 10.5; let coat = select(select(0.0, s.model.x, !hasT && s.model.y < -7.5), 1.0, pad);
    if (coat > 0.02 && F.cacheInv.w > 0.5) {
      let nv = max(b.NoV, 0.12);
      let D0 = normalize(mix(vec3f(R.x, select(R.y, max(R.y, 0.05), pad), R.z), n, select(0.2000, 0.3000, pad)));
      let X = normalize(cross(D0, vec3f(0.01, 1.0, 0.003))); let Yv = cross(X, D0);
      let rays = select(1, select(2, 4, F.ext[7].x > 128.0), pad); let w = select(0.0, 0.1500, pad);
      let o = si.wp + select(ssvGeoN, vec3f(0.0, 1.0, 0.0), pad) * 0.25;
      var acc = vec3f(0.0);
      for (var i = 0; i < rays; i++) {
        let a = f32(i) * select(3.14159, 1.5708, rays > 2) + select(1.5708, 0.785, rays > 2);
        let d0 = normalize(D0 + (X * cos(a) + Yv * sin(a)) * w);
        let d = normalize(vec3f(d0.x, select(d0.y, max(d0.y, 0.04), pad), d0.z));
        let tr = cacheTrace(o, d, 0.2, 1.2, 20);
        acc += tr.rgb + tr.a * min(skyRadiance(vec3f(d.x, max(d.y, 0.03), d.z)), vec3f(30.0)) * 0.5000;
      }
      acc /= f32(rays);
      let y = max(luma(acc), 1e-4); let kn = 1.5000; let y2 = kn * pow(y / kn, 1.2000);
      acc = mix(vec3f(y2), acc * (y2 / y), 1.0000) / (1.0 + y2 / 4.0000);
      let brdf = max(envBRDF(b.f0, rough, select(b.NoV, nv, pad)).x, 1e-3);
      let fr = select(0.04 + 0.96 * pow(1.0 - nv, 5.0), 0.0200 + (1.0 - 0.0200) * pow(1.0 - nv, 5.5000), pad);
      let lit = acc * (select(3.5000, 1.6000, pad) * fr * gain / brdf);
      specIn = mix(specIn, lit, saturate(coat));
    }
  } else {
    let off = select(ssvGeoN, v, hasT);
    let ps = probeFetch(si.wp + select(vec3f(0.0), v * 0.1, hasT), off);
    amb = probeSH(ps, n) * F.misc.y; ambB = probeSH(ps, -n) * F.misc.y;
    if (hasT && F.ext[7].x > 0.5) {
      let optics = s.model.w > 7.5; amb *= select(1.0, 1.3158, optics) * F.ext[3].x;
      ambB *= select(1.1111, 1.7094, optics) * F.ext[3].y;
    }
    if (ps.outside > 0.0) {
      amb = mix(amb, shIrradiance(n), ps.outside); ambB = mix(ambB, shIrradiance(-n), ps.outside);
    }
    let visR = clamp(ps.vis.x + dot(ps.vis.yzw, R) * (1.0 - rough * 0.6), 0.0, 1.0);
    specOcc = mix(visR, 1.0, ps.outside);
    let rr = max(ps.c0.rgb + 1.3 * (ps.cx.rgb * R.x + ps.cy.rgb * R.y + ps.cz.rgb * R.z), vec3f(0.0)) * F.misc.y;
    specIn = env * specOcc + rr * (1.0 - specOcc) * 0.7;
    if (rough < select(0.22, 0.12, hasT) && F.cacheInv.w > 0.5 && ps.outside < 0.5) {
      let tr = cacheTrace(si.wp + ssvGeoN * 0.25, R, 0.1, 1.13, 22);
      specIn = mix(tr.rgb + env * tr.a * mix(0.4, 1.0, saturate(R.y * 2.0)), specIn, smoothstep(0.08, 0.22, rough));
    }
  }
  gtcHeld = 0.0;
  let ck = stormAmb();
  return Ambient(amb * ck, ambB * ck, specIn * ck, specOcc, R);
}

fn shade(si: SurfaceIn, s0: Surface) -> vec3f {
  if (s0.aoBack >= 0.0) { return shadeFar(si, s0); }
  var s = s0; var film = 0.0;
  let W = F.ext[6].y;
  if (W > 0.0 && s.specular >= 0.0) {
    let leaf = any(s.transmission > vec3f(0.0));
    let up = smoothstep(select(-0.5, -0.2, leaf), 0.55, si.n.y);
    let q = si.wp.xz + vec2f(si.wp.y * 0.61, si.wp.y * 0.37);
    let nz = tnoise(q * 0.9);
    let wet = W * up * smoothstep(0.15, 0.6, s.ao + 0.15) * mix(1.0, smoothstep(-0.22, -0.12, si.wp.y), glassHouseMask(si.wp));
    if (leaf) {
      s.albedo *= mix(1.0, 0.84, wet);
      film = wet * (0.55 + 0.6 * nz) * select(1.0, 1.0 - saturate(s.aux.w), s.model.w > 5.75);
    } else if (s.model.w > 4.5 && s.model.w < 5.5) {
      film = wet * s.model.x * 0.35;
      s.albedo = mix(s.albedo, wetAlbedo(s.albedo, 0.35), wet * 0.2);
    } else {
      let por = smoothstep(0.35, 0.9, s.roughness) * (1.0 - s.metalness);
      let k = wet * (0.75 + 0.25 * nz);
      s.albedo = mix(s.albedo, wetAlbedo(s.albedo, 0.35), k * (0.35 + 0.65 * por));
      film = k * (0.7 + 0.4 * nz);
      if (s.model.w > 5.5 && s.model.w < 6.5) { film *= max(1.0 + s.model.z, 0.0); }
    }
  }
  let b = bsdfPrep(si, s);
  gtcNearK = gtcPre(si.wp + shadowRest, b.hasT);
  let sl = lightSun(b, si, s);
  var col = vec3f(0.0);
  if (sl.shadow > 0.0) { col = bsdfDirect(b, si, s, F.sunDir.xyz, sl.col); }
  let amb = lightAmbient(b, si, s);
  var am = bsdfAmbient(b, si, s, amb);
  if (film > 0.0) {
    let n = b.n; let leaf = b.hasT;
    let dist = length(si.wp - F.camPos.xyz);
    let far = smoothstep(2.0, 9.0, dist);
    let bead = mix(smoothstep(0.38, 0.62, tnoise((si.wp.xz + si.wp.y * 0.7) * 7.0)), 0.75, far);
    let Fw = (0.02 + 0.98 * pow(1.0 - saturate(b.NoV), 5.0)) * film * bead;
    let R = amb.R;
    let env = mix(amb.specIn, textureSampleLevel(envTex, linSamp, normalize(vec3f(R.x, max(R.y, 0.05), R.z)), 1.5 + 2.0 * far).rgb * amb.specOcc * stormAmb(), 0.6) * s.ao;
    let sp = env * Fw * select(vec3f(1.5), vec3f(1.7, 1.85, 2.0), leaf);
    am.ind *= 1.0 - Fw; col *= 1.0 - Fw;
    am.sp += sp / (1.0 + luma(sp) * 0.6);
    if (sl.shadow > 0.0) {
      let h = normalize(F.sunDir.xyz + b.v);
      let g = min(D_GGX(saturate(dot(n, h)), mix(0.05, 0.12, far)) * F_Schlick1(0.02, saturate(dot(b.v, h))) * 0.25, 0.5);
      col += sl.col * g * film * bead * step(0.0, dot(n, F.sunDir.xyz)) * 0.8;
    }
  }
  gInd = am.ind + am.sp * mix(0.3, 1.0, b.rough);
  gAlb = am.alb;
  if (F.tune.x > 0.5) {
    gInd = vec3f(0.0); if (F.tune.x < 1.5) { return am.ind; }
    if (F.tune.x < 2.5) { return b.diffC * 0.5 / F.misc.x; }
    return vec3f(sl.shadow) * 0.5 / F.misc.x;
  }
  return col + am.ind + am.sp + s.emissive;
}
`;
