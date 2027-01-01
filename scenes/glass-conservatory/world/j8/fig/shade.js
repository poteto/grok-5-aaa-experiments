import { SLOPE, ALB } from './sheet.js';
import { PRESS } from './press.js';

const f = (v) => (+v).toFixed(5);

const HEAD = /* wgsl */ `
fn j8Ball(e: u32, i: u32) -> vec4f {
  let A = instances[e]; let B = instances[e + 1u];
  switch i {
    case 0u: { return A.m2; }
    case 1u: { return A.params; }
    case 2u: { return B.m0; }
    case 3u: { return B.m1; }
    default: { return B.m2; }
  }
}
fn j8Press(p: vec3f, e: u32, th: f32) -> vec3f {
  let A = instances[e]; let on = A.m1.w;
  if (on <= 0.0) { return p; }
  let c = A.m0.xyz; let u = A.m1.xyz; let d = p - c; let h = dot(d, u); let lat = length(d - u * h);
  if (lat > 0.12 || abs(h) > 0.1) { return p; }
  let fall = 1.0 - smoothstep(0.045, 0.09, abs(h));
  let w = exp(-(lat * lat) / ${f(PRESS.reach ** 2)}) * fall;
  let x0 = (lat - ${f(PRESS.ring)}) / 0.022;
  let q = p + u * (A.m0.w * w + instances[e + 1u].params.w * exp(-x0 * x0) * fall);
  var push = 0.0;
  var b0 = j8Ball(e, 0u); var b1 = j8Ball(e, 1u);
  for (var i = 0u; i < 9u; i++) {
    if (i > 0u && (i & 1u) == 0u) { b0 = b1; b1 = j8Ball(e, min(i / 2u + 1u, 4u)); }
    let b = select(b0, (b0 + b1) * 0.5, (i & 1u) == 1u);
    let eb = q - b.xyz; let hb = dot(eb, u); let l = length(eb - u * hb);
    let R = b.w + ${f(PRESS.gap)} + th; let Rs = R + ${f(PRESS.skirt)};
    if (l >= Rs || hb > R * 0.8) { continue; }
    let x = min(l, R * 0.97); let under = -sqrt(R * R - x * x) + max(0.0, l - R * 0.97) * 1.5;
    let k = 0.003; let pen = hb - under + 0.0002;
    let s = select(select((pen + k) * (pen + k) / (4.0 * k), 0.0, pen < -k), pen, pen > k);
    push = max(push, s * (1.0 - smoothstep(R, Rs, l)) * (1.0 - smoothstep(R * 0.3, R * 0.8, hb)));
  }
  return q - u * (min(push, ${f(PRESS.max)}) * on);
}
fn j8Skin(v: VIn, e: u32, wp: vec3f, n: vec3f, th: f32, press: bool) -> vec3f {
  let ia = 1u + 2u * u32(v.wind.x + 0.5); let ib = 1u + 2u * u32(v.wind.y + 0.5); let o = select(0u, 1u, vPrev > 0.5);
  let a = instances[ia + o]; let b = instances[ib + o];
  let r0 = mix(b.m0, a.m0, v.wind.z); let r1 = mix(b.m1, a.m1, v.wind.z); let r2 = mix(b.m2, a.m2, v.wind.z);
  let p4 = vec4f(wp, 1.0);
  var p = vec3f(dot(r0, p4), dot(r1, p4), dot(r2, p4));
  var nn = norm_safe(vec3f(dot(r0.xyz, n), dot(r1.xyz, n), dot(r2.xyz, n)));
  if (press) {
    let ee = e + 2u * o;
    let q = j8Press(p, ee, th);
    if (vPrev < 0.5 && dot(q - p, q - p) > 1e-10) {
      let t1 = normalize(cross(nn, select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(nn.x) > 0.8)));
      let t2 = cross(nn, t1);
      let q1 = j8Press(p + t1 * 0.003, ee, th); let q2 = j8Press(p + t2 * 0.003, ee, th);
      let m = norm_safe(cross(q1 - q, q2 - q));
      nn = normalize(mix(nn, select(-m, m, dot(m, nn) > 0.0), 0.7));
    }
    p = q;
  }
  if (vPrev < 0.5) {
    vN = nn;
    let t = v.col.xyz;
    vVary = vec4f(dot(r0.xyz, t), dot(r1.xyz, t), dot(r2.xyz, t), 0.0);
  }
  return p;
}`;
export const VS =
  HEAD +
  /* wgsl */ `
fn materialVertex(v: VIn, inst: Instance, wp: vec3f, n: vec3f) -> vec3f { return j8Skin(v, u32(inst.params.w + 0.5), wp, n, 0.0, false); }`;

export function frondMaterial(m, e) {
  const RE = /fn\s+materialSurface\s*\(/;
  if (!m?.wgsl || !RE.test(m.wgsl) || !m.wgsl.includes('motFern')) return null;
  const vertexWgsl =
    HEAD +
    /* wgsl */ `
fn materialVertex(v: VIn, inst: Instance, wp: vec3f, n: vec3f) -> vec3f {
  let e = ${e}u; let stem = v.extra.x > 2.5;
  let p = j8Skin(v, e, wp, n, select(0.0, 0.003 * (1.0 - 0.7 * v.uv.y), stem), true);
  if (vPrev < 0.5) {
    let K = instances[e + 1u].params; let d = instances[e].m0.xyz - p; let l2 = dot(d, d); let r2 = 0.00048;
    var occ = 0.0; var sun = 0.0;
    if (l2 < 0.04) { let l = sqrt(l2); let fall = 1.0 - smoothstep(0.1, 0.2, l);
      occ = min(1.0, r2 / max(l2, r2)) * saturate(dot(vN, d / max(l, 1e-4)) * 0.8 + 0.3) * fall;
      let L = F.sunDir.xyz; let t = dot(d, L); let m = length(d - L * t);
      sun = select(0.0, 1.0 - smoothstep(0.015, 0.025 + t * 0.05, m), t > 0.0) * fall;
    }
    vVary = vec4f(K.x, max(K.y * max(v.wind.w - 1.0, 0.0), 0.5 * K.z * sun), K.z * occ, 0.0);
  }
  return p;
}`;
  const wgsl =
    m.wgsl.replace(RE, 'fn j8Base(') +
    /* wgsl */ `
var<private> j8Sun: f32;
fn materialSurface(si: SurfaceIn) -> Surface {
  var s = j8Base(si);
  s.albedo *= gVary.x; s.transmission *= gVary.x;
  s.aux.y = clamp(s.aux.y - 0.7 * gVary.z - 0.4 * gVary.y, -0.8, 0.5);
  j8Sun = 1.0 - gVary.y;
  return s;
}`;
  const base = m.shadeWgsl ? m.shadeWgsl.replace(/\bxShade\b/g, 'j8BaseShade') : '';
  const shadeWgsl =
    base +
    /* wgsl */ `
fn xShade(si: SurfaceIn, s: Surface) -> vec3f {
  var c = ${base ? 'j8BaseShade' : 'shade'}(si, s);
  if (j8Sun < 0.999) { c = gInd + max(c - gInd, vec3f(0.0)) * j8Sun; }
  return c;
}`;
  return { ...m, name: 'j8-fig-frond', noMerge: true, wgsl, vertexWgsl, shadeWgsl };
}

export const FS = /* wgsl */ `
fn materialSurface(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si); gtcLoose = M.q[3].w > 0.5;
  let ux = dpdx(si.uv); let uy = dpdy(si.uv); let wx = dpdx(si.wp); let wy = dpdy(si.wp);
  let kind = i32(floor(si.extra.x + 0.05));
  let K0 = M.p[0]; let K1 = M.p[1]; let K2 = M.p[2]; let K3 = M.p[3];
  let px = max(length(wx), length(wy)) * (F.viewport.y / 810.0);
  if (kind <= 1) {
    let A = textureSampleGrad(matTex0, anisoSamp, si.uv, ux, uy);
    let B = textureSampleGrad(matTex1, anisoSamp, si.uv, ux, uy);
    let n = si.n; let T = norm_safe(gVary.xyz - n * dot(gVary.xyz, n)); let Bt = cross(n, T) * si.extra.w;
    let sl = (B.xy * 2.0 - 1.0) * ${f(SLOPE)} * select(K1.z, K1.x, kind == 0);
    let gain = select(K1.w, K0.z, kind == 0);
    let alb = A.rgb * A.rgb * ${f(ALB)} * gain;
    let rough = A.a;
    s.n = normalize(n - T * sl.x - Bt * sl.y);
    s.albedo = alb;
    s.ao = B.z;
    var sh = 0.0;
    let L = F.sunDir.xyz; let nl = dot(n, L);
    if (K1.y > 0.0 && nl > -0.1 && px < 0.0015) {
      let dim = vec2f(textureDimensions(matTex1));
      let cell = si.extra.y / dim.y;
      let lt = vec2f(dot(L, T), dot(L, Bt)); let ll = max(length(lt), 1e-3);
      let h0 = (B.w * 2.0 - 1.0) * si.extra.z;
      let stp = lt / ll / dim * 1.5; let rise = max(nl, 0.05) / ll * cell * 1.5;
      for (var i = 1; i <= 6; i++) {
        let fi = f32(i) * (1.0 + 0.25 * f32(i));
        let hh = (textureSampleLevel(matTex1, repSamp, si.uv + stp * fi, 0.0).w * 2.0 - 1.0) * si.extra.z;
        sh = max(sh, saturate((hh - h0 - rise * fi) / (si.extra.z * 0.35)));
      }
      sh *= K1.y * select(1.0, 0.3, kind == 0) * smoothstep(0.0, 0.25, nl) * (1.0 - smoothstep(0.0008, 0.0015, px));
    }
    if (kind == 0) {
      s.roughness = clamp(rough + K2.y, 0.6, 0.98); s.specular = -K2.x; s.sheen = 0.0;
    } else {
      s.roughness = rough; s.specular = -0.3;
    }
    s.aux = vec4f(sh, select(0.0, K2.z, kind == 0), 0.0, 2.0);
  } else {
    s.albedo = si.col.rgb * select(K1.w, K0.z, M.q[3].w > 0.5); s.roughness = si.extra.y; s.specular = -0.25;
    s.ao = si.col.a;
  }
  if (K0.x > 0.5) {
    let n = s.n; let ao = s.ao; s = defaultSurface(si); s.n = n; s.albedo = vec3f(0.035); s.roughness = 0.7;
    s.specular = -0.2; s.ao = select(1.0, ao, K0.x > 1.5);
  }
  if (K0.y > 0.5) {
    let l = K3.x; s.albedo = (0.5 + 0.5 * cos(vec3f(0.0, 2.0, 4.0) + l * 1.3)) * 0.08;
  }
  return s;
}`;
