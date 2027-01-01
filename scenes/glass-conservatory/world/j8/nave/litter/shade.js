import { FIELD as F } from './build.js';
const f = (v) => (+v).toFixed(5);

const field = (tex) => /* wgsl */ `
fn j8LitterField(p: vec2f) -> vec4f {
  return textureSampleLevel(${tex}, linSamp, (p - vec2f(${f(F.x0)}, ${f(F.z0)})) / vec2f(${f(F.nx * F.c)}, ${f(F.nz * F.c)}), 0.0);
}
fn j8LitterY(v: f32) -> f32 { return ${f(F.y0)} + v * ${f(F.yr)}; }
`;
const CLAY = `fn j8LitterClay(si: SurfaceIn, s0: Surface) -> Surface { var s = s0; let m = srfJ8LitterD(6);
  if (m > 0.5) { s.albedo = vec3f(0.3); s.roughness = 0.75; s.metalness = 0.0; s.clearcoat = 0.0; s.sheen = 0.0; s.emissive = vec3f(0.0); s.transmission = vec3f(0.0);
    if (m < 1.5) { s.n = si.n; s.ao = 1.0; s.aux = vec4f(0.0); } }
  return s; }`;

export const GAIN = 0.74;
export const clayOnly = (src, kw) =>
  src.replace(/fn materialSurface\s*\(/, 'fn j8LitterPrev(') +
  kw +
  CLAY +
  '\nfn materialSurface(si: SurfaceIn) -> Surface { return j8LitterClay(si, j8LitterPrev(si)); }\n';

export function litterShade(src, kw) {
  const help =
    field('matTex1') +
    CLAY +
    /* wgsl */ `
fn j8LitterU(v: f32) -> vec2f { let i = floor(v); return vec2f(i / 1000.0, saturate((v - i - 0.1) / 0.8)); }
fn j8LitterS(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si);
  let kf = floor(si.extra.x + 0.02); let kind = i32(kf); let face = i32((si.extra.x - kf) * 10.0 + 0.5);
  let A = j8LitterU(si.iparams.x); let B = j8LitterU(si.iparams.y); let C = j8LitterU(si.iparams.z);
  let seed = A.y; let dec = B.y; let wet = C.y;
  let K = srfJ8LitterK(); let kS = max(1.0 + srfJ8LitterD(0), 0.0) * K; let kF = max(1.0 + srfJ8LitterD(2), 0.0) * K;
  let fp = max(length(dpdx(si.wp)), length(dpdy(si.wp)));
  let fine = 1.0 - smoothstep(0.004, 0.02, fp); let micro = 1.0 - smoothstep(0.0008, 0.0025, fp);
  var c = si.col.rgb * vec3f(A.x, B.x, C.x); var r = 0.85; var n = si.n; var ao = saturate(si.col.a * si.iparams.w);
  var sh = 0.0; var ind = 0.0; var sp = 0.0; var film = -0.8;
  var h = 0.0; let cav = gVary.z;
  if (kind == 13) {
    let vein = gVary.x; let edge = gVary.y; let au = gVary.w; let v = saturate(si.uv.y / 0.15);
    let q = vec2f(si.uv.x * 14.0, si.uv.y * 14.0) + seed * 17.0;
    c = max(mix(c, vec3f(luma(c)), 0.3 - srfJ8LitterD(4)), vec3f(0.0)) * ${f(GAIN)} * (1.0 + srfJ8LitterD(3));
    if (face < 2) {
      let nz = tnoise4(q * 1.5) - 0.5; let nz2 = tnoise4(q * 5.0) - 0.5;
      c *= 0.9 + 0.4 * nz.x + 0.25 * nz2.y * fine;
      let br = smoothstep(0.45, 0.75, dec * 0.7 + au * 0.35 + v * 0.15 + edge * 0.1 + nz.z * 0.9 + nz2.w * 0.3);
      c = mix(c, c * vec3f(0.5, 0.45, 0.45), br * 0.8);
      let spot = smoothstep(0.7, 0.8, tnoise(q * 7.0)) * fine;
      c *= 1.0 - 0.4 * spot;
      c *= 1.0 - 0.2 * smoothstep(0.6, 1.0, edge);
      c = mix(c, c * 1.3 + 0.012, saturate(vein * 0.5));
      h = (vein * 0.0005 + nz2.x * 0.0008) * fine;
      if (micro > 0.0) {
        let V = voronoi(si.uv * 220.0 + nz2.xy * 1.5); let net = (1.0 - smoothstep(0.03, 0.14, V.y - V.x)) * micro;
        c = mix(c, c * 1.15, net * 0.5 * min(kF, 1.0)); h += smoothstep(0.0, 0.3, V.y - V.x) * 0.00015 * micro;
      }
      c = mix(c, c * 0.62, wet * 0.8);
      r = mix(0.7, 0.5, wet); film = mix(-0.8, -0.5, wet);
      if (!si.front) { c *= 0.95; }
    } else { c = mix(c, c * 0.62, wet * 0.8); r = 0.8; }
    sh = (1.0 - ao) * 0.5; sp = -0.4 * (1.0 - wet);
  } else {
    let g = vnoise(si.uv * 300.0);
    c *= 0.75 + 0.5 * mix(0.5, g, fine); r = 0.85; sp = -0.4; h = (g - 0.5) * 0.0003 * fine;
  }
  n = bumpNormal(n, si.wp, h, kF);
  // shade between pieces and inside a cup, from the height field of everything placed
  let fd = j8LitterField(si.wp.xz); let topY = j8LitterY(fd.z);
  let under = smoothstep(0.006, 0.03, topY - si.wp.y);
  let L = F.sunDir.xyz; var vis = 1.0;
  if (dot(si.n, L) > -0.1) { let p0 = si.wp + si.n * 0.004 + vec3f(0.0, 0.003, 0.0);
    for (var i = 1; i <= 5; i++) {
      let d = 0.006 + f32(i * i) * 0.0022; let p = p0 + L * d; let e = j8LitterField(p.xz); let ty = j8LitterY(e.z);
      if (ty - j8LitterY(e.w) > 0.002) { vis = min(vis, 1.0 - smoothstep(0.003, 0.007 + d * 0.15, ty - p.y)); } } }
  let k1 = min(kS, 1.5);
  ind -= ((1.0 - cav) * 0.6 + under * 0.2) * k1;
  sh = max(sh, ((1.0 - vis) * 0.7 + (1.0 - cav) * 0.3) * min(kS, 1.0));
  s.albedo = max(c, vec3f(0.0)) * 0.85; s.roughness = r; s.n = n; s.ao = ao; s.specular = 0.3;
  s.model = vec4f((1.0 + film) * 0.8, 0.0, 0.0, 5.0);
  s.aux = vec4f(saturate(sh), ind, sp, 2.0);
  return s;
}
`;
  return (
    src.replace(/fn materialSurface\s*\(/, 'fn j8LitterPrev(') +
    kw +
    help +
    `
fn materialSurface(si: SurfaceIn) -> Surface {
  var s: Surface;
  if (si.extra.x > 10.5) { s = j8LitterS(si); } else { s = j8LitterPrev(si); }
  return j8LitterClay(si, s);
}
`
  );
}

export const decalShade = (kw) =>
  kw +
  field('matTex0') +
  /* wgsl */ `
fn materialSurface(si: SurfaceIn) -> Surface { return defaultSurface(si); }
fn transparentShade(si: SurfaceIn) -> vec4f {
  let k = max(1.0 + srfJ8LitterD(1), 0.0) * srfJ8LitterK();
  let fd = j8LitterField(si.wp.xz);
  let amb = luma(probeAmbientUp(si.wp).rgb);
  let sun = luma(F.sunColor.rgb) * max(F.sunDir.y, 0.0) * 0.3183 * ssvQuick(si.wp + vec3f(0.0, 0.01, 0.0));
  let share = sun / max(sun + amb, 1e-4);
  let hero = select(0.0, 1.0, si.wp.x > -2.95 && si.wp.x < -2.25 && si.wp.z > -18.8 && si.wp.z < -17.98);
  let lone = select(0.0, 1.0, si.wp.x > -3.1 && si.wp.x < -2.7 && si.wp.z > -19.15 && si.wp.z <= -18.78);
  let a = (1.0 - share) * fd.x * mix(0.45, 0.75, hero) + share * (fd.y * mix(mix(0.7, 0.72, hero), 0.5, lone) + fd.x * mix(0.15, 0.35, hero));
  let clay = select(1.0, 0.0, srfJ8LitterD(6) > 0.5 && srfJ8LitterD(6) < 1.5);
  return vec4f(0.0, 0.0, 0.0, saturate(a * k) * clay);
}`;
