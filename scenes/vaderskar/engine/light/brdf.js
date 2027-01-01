export const PARAMS = {
  'light.roughDiffuse': { value: 1, min: 0, max: 2, label: 'Rough diffuse' },
  'light.microShadow': { value: 1, min: 0, max: 2, label: 'Micro shadows' },
  'light.aoBounce': { value: 1, min: 0, max: 2, label: 'Bounce inside occlusion' },
  'light.specularAA': { value: 1, min: 0, max: 3, label: 'Specular antialiasing' },
  'light.grazing': { value: 1, min: 0, max: 2, label: 'Grazing reflectance' },
  'light.aoOverlap': { value: 0.5, min: 0, max: 1, label: 'Relief of occlusion counted twice' },
  'light.aoOpen': { value: 0.75, min: 0.3, max: 1, label: 'Occlusion of an open upright face' },
  'light.aoCavity': { value: 1, min: 0, max: 3, label: 'Coloured bounce in cavities' },
  'light.shadeForm': { value: 0.5, min: 0, max: 2, label: 'Relief read in shade' },
  'light.translucency': { value: 1, min: 0, max: 3, label: 'Sun through leaves' },
};

const DFG =
  '0692wp0692wp0dj2ru0ow2gt12i2391h51om1vm1a528v0ww2k30lo2st0cy2yy06t32r03034q01135j00835q00135r0000cn2go0cn2go0gg2i90qb2d113821m1hj1nx1vt19t28y0wr2k40lm2st0cy2yx06t32q03134q01135j00835q00135r0000t024m0t024m0ru21i0wc1za1691tq1iy1jt1wc17s2900vu2jy0lb2sk0cw2yp06v32j03334k01235f00935o00135p00019s1r919s1r917p1oh1811l51d11h91m51b91xf12v28z0td2jc0k72rs0cj2xx06u31y03634601635500a35h00135j0001o71ee1o71ee1mf1cg1lc19h1mu15y1rs11i1zn0vu28x0p32i50i12q50bo2w806n30f03832x01934600d34r00234y0001zv13i1zv13i1yf1211x20zm1wx0wn1yx0t323b0ow29m0k42gs0f22nq0a82th0642xt03530m01b32800f33400333k00028x0us28x0us27n0tk2680rm25d0p525o0mb27l0j32b40fk2fv0bx2l308e2q105b2u602x2x701b2za00g30l00431i0002fq0o02fq0o02eh0mz2cz0le2bp0jc2b30h12bf0ej2cv0bv2ff0972ip06m2ma04c2pr02j2sq0182v100h2wr0052y00012ks0iv2ks0iv2jd0hz2ho0gm2g10ey2er0d12e00b22e10912ev0702gg0542ii03f2kt0222n50132pb00g2r90052sv0012og0f02og0f02ms0e72kr0d02iq0bn2gu0a22fc08g2eb06v2dv05c2e003w2en02o2fq01n2h200w2im00e2k60052lr0012r30c32r30c32p30bd2mm0ab2k30962ho07v2fg06j2dl05a2c40422b202z2ah0212ae01a2ao00q2ba00c2c50042dc0012sw09w2sw09w2qj0982nk08b2kh07a2hg0682ek0542bx04329m03427n02a26201k24x01024600k23s00a23q00423z0012u40882u40882rc07m2ns06s2k405w2gf04z2cv04129j03626h02f23q01r21c0171z900r1xh00g1w20081v00031uc0012ux06z2ux06z2rn06e2ni05n2j604u2et0412al03826k02i22t01v1zc01c1w500x1ta00l1qq00c1oh0061mk0021ky0012vd0602vd0602rl05g2mt04q2hs0402cr03a27u02m2350201yq01h1ul0111qr00p1n700g1k00091h30051eg0021c10012vj05a2vj05a2r804q2lt0422g303e2ad02q24s0251zf01l1ud0161pn00t1l800k1h600c1df00719z00416u00213z000';

export function dfgTable() {
  const n = 16,
    data = new Float32Array(n * n * 2);
  for (let i = 0; i < n * n * 2; i++) data[i] = parseInt(DFG.substr(i * 3, 3), 36) / 4095;
  return { n, data };
}
let host = null;

export function update(u, P, L, shadows) {
  u[0] = P['light.roughDiffuse'] ?? 1;
  u[1] = P['light.microShadow'] ?? 1;
  u[3] = P['light.specularAA'] ?? 1;
  u[2] = 0.55 * (P['light.aoBounce'] ?? 1);
  u[4] = P['light.grazing'] ?? 1;
  const t = host?.dfgHost;
  u[5] = t ? t.layer : -1;
  u[6] = t ? 1 / t.size : 0;
  u[7] = 0;
  u.set(
    [
      P['light.aoOverlap'] ?? 0.5,
      P['light.aoOpen'] ?? 0.75,
      P['light.aoCavity'] ?? 1,
      P['light.shadeForm'] ?? 0.5,
      P['light.translucency'] ?? 1,
    ],
    8,
  );
}

const AA = /* wgsl */ `
fn vk_aaMeasure(n: vec3f) {
  let m = normalize(n); let dx = dpdx(m); let dy = dpdy(m);
  vk_aaVar = dot(dx, dx) + dot(dy, dy);
}
fn vk_shadeAA(s: Surface) -> SurfaceOut { vk_aaMeasure(s.normal); return shade(s); }
fn vk_lightAA(s: Surface) -> Lit { vk_aaMeasure(s.normal); return lightSurface(s); }
fn vk_colorAA(s: Surface) -> vec3f { vk_aaMeasure(s.normal); return shadeColor(s); }
`;

export async function install(E) {
  host = E;
  const build = E.pipeline;
  if (typeof build !== 'function') return;
  const log = (E.brdfHooks = { aa: 0, failed: [] });
  E.pipeline = async (o, extra) => {
    if (
      typeof o.code !== 'string' ||
      o.shim ||
      o.shadowOnly ||
      !/(?<![\w.])(shade|lightSurface|shadeColor)\s*\(/.test(o.code) ||
      /\bfn\s+(shade|lightSurface|shadeColor)\s*\(/.test(o.code)
    )
      return build(o, extra);
    const code =
      o.code
        .replace(/(?<![\w.])shade\s*\(/g, 'vk_shadeAA(')
        .replace(/(?<![\w.])lightSurface\s*\(/g, 'vk_lightAA(')
        .replace(/(?<![\w.])shadeColor\s*\(/g, 'vk_colorAA(') + AA;
    try {
      const r = await build({ ...o, code }, extra);
      log.aa++;
      return r;
    } catch (e) {
      log.failed.push(o.label + ': ' + String(e.message || e).slice(0, 200));
      return build(o, extra);
    }
  };
}

export const WGSL = /* wgsl */ `
fn ggxSpecular(n: vec3f, v: vec3f, l: vec3f, roughness: f32, f0: vec3f) -> vec3f {
  let nl = dot(n, l); if (nl <= 0.0) { return vec3f(0.0); }
  let nv = max(dot(n, v), 1e-3); let h = normalize(v + l); let nh = max(dot(n, h), 0.0); let vh = max(dot(v, h), 0.0);
  let a = max(roughness * roughness, 0.002); let a2 = a * a; let d = nh * nh * (a2 - 1.0) + 1.0;
  let D = a2 / (VK_PI * d * d);
  let V = 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2));
  let F = f0 + (1.0 - f0) * vk_p5(1.0 - vh);
  return min(D * V * nl * VK_PI, 400.0) * F;
}
fn envBRDF(f0: vec3f, roughness: f32, nv: f32) -> vec3f {
  let r = roughness * vec4f(-1.0, -0.0275, -0.572, 0.022) + vec4f(1.0, 0.0425, 1.04, -0.04);
  let a004 = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y; let ab = vec2f(-1.04, 1.04) * a004 + r.zw;
  return f0 * ab.x + ab.y * (1.0 - roughness * 0.5);
}

struct Surface {
  pos: vec3f,
  prevPos: vec3f,
  normal: vec3f,
  geoNormal: vec3f,
  albedo: vec3f,
  roughness: f32,
  metalness: f32,
  specular: f32,
  ao: f32,
  sunOcclusion: f32,
  transmission: vec3f,   // colour of light passing through thin surfaces (leaves, grass)
  wrap: f32,
  sheen: f32,
  emission: vec3f,
  alpha: f32,
  reactive: f32,
  shadowOffset: f32,
  cavity: f32,
  diffuseRoughness: f32,
  normalVariance: f32,
  veg: f32,
  vegL: vec4f,
  vegM: vec4f,
};
fn makeSurface(pos: vec3f, normal: vec3f) -> Surface {
  var s: Surface;
  s.pos = pos; s.prevPos = pos; s.normal = normal; s.geoNormal = normal;
  s.albedo = vec3f(0.5); s.roughness = 0.7; s.specular = 0.04; s.ao = 1.0; s.sunOcclusion = 1.0; s.alpha = 1.0;
  return s;
}
struct Lit { color: vec3f, direct: vec3f, indirect: vec3f, shadow: f32 };

var<private> vk_aaVar: f32 = 0.0;

fn vk_dfg(nv: f32, r: f32) -> vec2f {
  let t = vk_L.brdf[1];
  let uv = clamp(vec2f(sqrt(nv), r) * 16.0, vec2f(0.5), vec2f(15.5)) * t.z;
  let ab = textureSampleLevel(vk_tSh0, sLinear, uv, max(i32(t.y), 0), 0.0).xy;
  return select(vec2f(1.0 - 0.6 * r, 0.0), ab, t.y >= 0.0);
}
fn vk_eonG(mu: f32) -> f32 {
  let x = 1.0 - mu; return x * (0.0571085289 + x * (0.491881867 + x * (-0.332181442 + x * 0.0714429953)));
}
fn vk_eon(rho: vec3f, nl: f32, nv: f32, lv: f32, r: f32) -> vec3f {
  let mi = max(nl, 0.03); let mo = max(nv, 0.03);
  let s = lv - mi * mo; let st = select(s, s / max(mi, mo), s > 0.0);
  let af = 1.0 / (1.0 + 0.2877934 * r);
  let ei = af * (1.0 + r * vk_eonG(mi)); let eo = af * (1.0 + r * vk_eonG(mo)); let ea = af * (1.0 + 0.0724882 * r);
  let ms = rho * ea / (1.0 - rho * (1.0 - ea));
  let f = af * (1.0 + r * st) + ms * (max(1.0 - ei, 1e-6) * max(1.0 - eo, 1e-6) / max(1.0 - ea, 1e-6));
  return clamp(f / (eo + ms * (1.0 - eo)), vec3f(0.6), vec3f(1.8));
}
fn vk_aoBounce(a: f32, rho: vec3f) -> vec3f {
  let g = ((2.0404 * a - 4.7951) * a + 2.7552) * a; let h = ((-0.3324 * a + 0.6417) * a + 0.6903) * a;
  let y = vkLuma(rho);
  let b = max(a, y * g + h) - max(a, 0.12 * g + h);
  let gain = max(b, 0.0) * smoothstep(0.15, 0.65, y);
  return min(b, 0.0) + gain * mix(vec3f(1.0), min(rho / max(y, 0.02), vec3f(3.0)), 0.25);
}
fn vk_microShadow(nl: f32, cav: f32) -> f32 {
  let m = saturate(abs(nl) + 2.0 * cav * cav - 1.0);
  return m * m * (3.0 - 2.0 * m);
}

fn lightSurface(s: Surface) -> Lit {
  if (s.veg > 0.0) { return vk_cvLeaf(s); }
  return vk_light0(s);
}
const vk_EASE = false;
var<private> vk_ease: u32;
fn vk_easeKnee(d: vec3f, k: f32) -> vec3f { let q = d.r / k; return d / sqrt(1.0 + q * q); }
fn vk_lightR(s: Surface) -> Lit {
  var o = lightSurface(s);
  if (vk_EASE) {
    if (vk_ease == 1u) {
      let grain = clamp(pow(max(s.albedo.r, 0.02) / 0.45, 0.6), 0.5, 1.6);
      o.direct = vk_easeKnee(o.direct * vec3f(0.38, 0.40, 0.52) * grain, 1.3); o.indirect *= 0.6;
    } else if (vk_ease == 2u) { o.direct = vk_easeKnee(o.direct * 0.75, 1.1); }
    else if (vk_ease == 3u) { o.direct *= 0.75; }
    o.color = o.direct + o.indirect + s.emission;
  }
  if (vk_GIK == 3) {
    let m = vk_giRoot(s.pos);
    o.indirect *= m.rgb; o.direct *= saturate(mix(1.0, m.a, vk_L.gi[1].y));
    o.color = o.direct + o.indirect + s.emission;
  }
  return o;
}
fn vk_light0(s: Surface) -> Lit {
  let v = viewDir(s.pos); let l = frame.sunDir;
  let K = vk_L.brdf[0]; let K1 = vk_L.brdf[1]; let graze = K1.x;
  var n = normalize(s.normal);
  let nv0 = dot(n, v); if (nv0 < 0.02) { n = normalize(n + v * (0.02 - nv0)); }
  let nv = max(dot(n, v), 1e-3); let nl = dot(n, l);
  let r0 = clamp(s.roughness, 0.03, 1.0);
  let metal = saturate(s.metalness);
  let f0 = mix(vec3f(s.specular), s.albedo, metal);
  let diff = s.albedo * (1.0 - metal);
  let hasT = max(s.transmission.r, max(s.transmission.g, s.transmission.b)) > 0.0;
  let main = frame.viewKind == VIEW_MAIN;
  let leaf = select(saturate(s.wrap * 2.0), 1.0, hasT);

  let a0 = max(r0 * r0, 0.002);
  let kern = min(0.5 * vk_aaVar * K.w, 0.18) + max(s.normalVariance, 0.0) * 2.0;
  let a2 = saturate(a0 * a0 + kern);
  let rough = sqrt(sqrt(a2));

  let f90 = saturate(50.0 * dot(f0, vec3f(0.3333)));
  let matte = smoothstep(0.4, 1.0, r0) * (1.0 - metal);
  let rim = mix(1.0, 0.7, matte) * f90 * mix(graze, 1.0, metal);
  let ab = vk_dfg(nv, rough);
  let ess = clamp(ab.x + ab.y, 0.05, 1.0);
  let fss = f0 * ab.x + ab.y * rim * mix(1.0, 0.5, matte);
  let favg = f0 + (1.0 - f0) * (rim / 21.0);
  let ems = 1.0 - ess;
  let fms = fss * favg * ems / max(1.0 - favg * ems, vec3f(1e-3));
  let kd = max(1.0 - fss - fms, vec3f(0.0));

  let aoIn = saturate(s.ao);
  let given = s.cavity > 0.0;
  let cav = select(mix(1.0, saturate(aoIn * 1.25 + 0.12), 0.75), saturate(s.cavity), given);
  var rd = select(0.32 * smoothstep(0.3, 0.95, r0) * (1.0 - 0.5 * leaf), s.diffuseRoughness, s.diffuseRoughness > 0.0);
  rd = clamp(rd * K.x, 0.0, 1.0);

  var o: Lit; o.shadow = 0.0;
  if ((nl + s.wrap > 0.0 || hasT) && s.sunOcclusion > 0.0) {
    var gn = s.geoNormal; if (dot(gn, l) < 0.0 && (hasT || s.wrap > 0.0)) { gn = -gn; }
    o.shadow = vk_shadow(s.pos + l * s.shadowOffset, gn, select(1, 8, main)) * s.sunOcclusion;
  }
  if (o.shadow > 0.0) {
    let sun = frame.sunColor * o.shadow;
    let w = saturate((nl + s.wrap) / (1.0 + s.wrap)) / (1.0 + s.wrap * 0.5);
    let so1 = saturate(s.sunOcclusion);
    let upright = 1.0 - smoothstep(0.3, 0.7, abs(s.geoNormal.y));
    let broad = upright * 0.75 * smoothstep(0.2, 0.8, so1);
    let mk = K.y * select(0.7 * (1.0 - 0.7 * leaf) * mix(0.5 + 0.5 * upright, 1.0, so1) * (1.0 - broad), 1.0, given);
    let micro = saturate(1.0 - (1.0 - vk_microShadow(nl, cav)) * mk);
    var d = diff * w;
    var sp = vec3f(0.0);
    if (nl > 0.0) {
      let lv = dot(l, v);
      let level = 1.0 + (0.2 * (r0 - 0.4) - 0.025) * min(K.x, 1.0);
      if (rd > 0.01) { d *= vk_eon(min(diff, vec3f(0.98)), nl, nv, lv, rd); }
      d *= level * mix(vec3f(1.0), kd, 1.0 - 0.6 * matte);
      if (main) {
        let h = normalize(v + l); let nh = max(dot(n, h), 0.0); let vh = max(dot(v, h), 0.0);
        let q = nh * nh * (a2 - 1.0) + 1.0; let D = a2 / (q * q);
        let V = 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2));
        let F = f0 + (1.0 - f0) * (vk_p5(1.0 - vh) * rim);
        let term = mix(smoothstep(-0.1, 0.1, dot(s.geoNormal, l)), 1.0, leaf);
        sp = min(D * V * nl, 300.0) * F * (1.0 + f0 * (ems / ess)) * term;
      }
    }
    d = (d + sp) * micro;
    if (hasT) {
      let back = saturate((-nl + 0.3) / 1.3);
      let fv = saturate(dot(v, -l)); let f2 = fv * fv; let fwd = f2 * f2 * f2;
      d += s.transmission * (back * 0.8 + fwd * 1.2 * (0.3 + back)) * vk_L.brdf[3].x;
    }
    if (s.sheen > 0.0) {
      let h = normalize(v + l); let nh = saturate(dot(n, h)); let sin2 = max(1.0 - nh * nh, 0.0078125);
      let c = saturate(nl);
      let ch = sin2 / max(c + nv - c * nv, 0.05);
      d += (diff + 0.04) * s.sheen * min(ch, 3.0) * 0.2 * w;
    }
    o.direct = d * sun;
  }
  let X = vk_L.brdf[2];
  let nf = normalize(n + (n - s.geoNormal) * (vk_L.gi[0].w - 1.0) * (1.0 - leaf) + n * 1e-3);
  let nAmb = select(nf, n, dot(nf, s.geoNormal) < 0.1);
  let G = vk_giFetch(s.pos, s.geoNormal); let gain = vk_L.gi[1].w;
  let encl = 1.0 - saturate(vk_giVis(G, s.geoNormal) / 0.9);
  let flat = smoothstep(0.5, 0.85, s.geoNormal.y);
  let kA = mix(saturate(vk_L.gi[6].z + encl * vk_L.gi2[1].z), vk_L.gi[6].w, flat);
  let keepAO = mix(1.0, kA, (1.0 - leaf) * select(1.0, 0.6, given));
  let ao = mix(1.0, aoIn, keepAO);
  let amb = vk_giEval(G, nAmb) * gain;
  var tAmb = vec3f(0.0);
  if (hasT) { tAmb = vk_giBack(G, -n) * gain; }
  o.direct *= saturate(mix(1.0, G.m.a, vk_L.gi[1].y));
  let alb1 = min(s.albedo, vec3f(1.0));
  var occ = clamp(ao + vk_aoBounce(ao, alb1) * K.z, vec3f(ao * 0.8), vec3f(1.0));
  let rho = alb1 / max(max(alb1.r, max(alb1.g, alb1.b)), 0.05);
  occ = min(occ + (1.0 - ao) * ao * 0.35 * X.z * rho * (1.0 - 0.5 * leaf), vec3f(1.0));
  var ind = diff * amb * kd;
  if (hasT) { ind += s.transmission * tAmb * 0.8; }
  if (s.sheen > 0.0) { let q = (1.0 - nv) * (1.0 - nv); ind += (diff + 0.04) * amb * s.sheen * q * q; }
  var so = ao; var spec = amb;
  if ((rough < 0.7 || metal > 0.5) && main) {
    var r = reflect(-v, n);
    let hz = saturate(1.0 + 1.2 * dot(r, s.geoNormal));
    r = normalize(mix(n, r, (1.0 - a0) * (sqrt(1.0 - a0) + a0)));
    spec = mix(vk_giSpec(G, s.pos, r, rough) * gain, amb, smoothstep(0.5, 0.7, rough) * (1.0 - metal));
    so = saturate(pow(nv + ao, exp2(-16.0 * rough - 1.0)) - 1.0 + ao) * hz * hz;
  }
  o.indirect = ind * occ + fss * spec * so + fms * amb * occ;
  o.color = o.direct + o.indirect + s.emission;
  return o;
}
`;
