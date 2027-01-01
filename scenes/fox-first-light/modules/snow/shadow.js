import { FIELD_WGSL as LT_FIELD } from '../wood/gx/light-field.js';
export const SNOW_SHADOW =
  LT_FIELD +
  /* wgsl */ `
struct SunVis { sharp: f32, soft: f32, thick: f32 };

fn shadowDepthLoad(ci: i32, uv: vec2f) -> f32 {
  let dim = vec2f(textureDimensions(shadowMap));
  let c = clamp(vec2i(uv * dim), vec2i(0), vec2i(dim) - 1);
  return textureLoad(shadowMap, c, ci, 0);
}

// Contact-hardening shadows (PCSS): a short blocker search finds the distance to the occluder, and
// the filter radius grows with it, so edges are crisp at a paw and soften along the shadow.
fn sunVisCascade(ci: i32, wp: vec3f, n: vec3f, rot: f32) -> SunVis {
  var o: SunVis;
  let texel = frame.cascadeTexel[ci];
  let depthR = frame.cascadeDepth[ci];
  let l = frame.sunDir.xyz;
  let nl = clamp(dot(n, l), 0.0, 1.0);
  let sinT = sqrt(1.0 - nl * nl);
  // normal offset grows at grazing light; plus a small push toward the light
  let offs = n * texel * (1.0 + 1.5 * sinT) + l * texel * 1.0;
  let M = frame.shadowMat[ci];
  let sp = M * vec4f(wp + offs, 1.0);
  let uv = sp.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.002)) || any(uv > vec2f(0.998))) { o.sharp = 1.0; o.soft = 1.0; o.thick = 0.0; return o; }
  let zr = sp.z + texel * (0.5 + 1.0 * sinT / max(nl, 0.15)) / depthR;
  let dim = f32(textureDimensions(shadowMap).x);
  let toUV = 1.0 / (texel * dim);
  // receiver plane: depth change per uv step, so wide kernels follow the ground at grazing sun
  let r0 = vec3f(M[0].x, M[1].x, M[2].x); let r1 = vec3f(M[0].y, M[1].y, M[2].y); let r2 = vec3f(M[0].z, M[1].z, M[2].z);
  let s0 = dot(r0, r0); let s1 = dot(r1, r1); let s2 = dot(r2, r2);
  let nz = max(dot(n, r2) / sqrt(s2), 0.12);
  let gz = sqrt(s2) / nz;
  let dzduv = vec2f(-2.0 * dot(n, r0) / s0, 2.0 * dot(n, r1) / s1) * gz;
  let cs = cos(rot); let sn = sin(rot);
  let R = mat2x2f(cs, sn, -sn, cs);

  let maxR = clamp(0.016, 1.6 * texel, 5.0 * texel);
  let minR = 0.6 * texel;
  // blocker search; nearer blockers weigh more, so a paw stays crisp inside a distant tree shadow
  let zc = shadowDepthLoad(ci, uv);
  var bsum = 0.0; var bw = 0.0; var bn = 0.0;
  if (zc > zr) { let d = (zc - sp.z) * depthR; let w = 1.0 / (0.3 + d); bsum = d * w; bw = w; bn = 1.0; }
  let rs = maxR * 1.3 * toUV;
  for (var i = 0; i < 4; i++) {
    let q = (R * POISSON[i * 4 + 1]) * rs;
    let zq = zr + dot(dzduv, q);
    let zb = shadowDepthLoad(ci, uv + q);
    if (zb > zq) { let d = (zb - zq) * depthR; let w = 1.0 / (0.3 + d); bsum += d * w; bw += w; bn += 1.0; }
  }
  o.thick = max(zc - sp.z, 0.0) * depthR;
  if (bn == 0.0) { o.sharp = 1.0; o.soft = 1.0; return o; }
  if (bn == 5.0) { o.sharp = 0.0; o.soft = 0.0; return o; }
  let bd = bsum / bw;
  // penumbra half width: the sun's angular radius, slightly widened for light spreading in snow
  let rad = clamp(bd * frame.sunDir.w * 1.3, minR, maxR);
  var s = 0.0;
  let ru = rad * toUV;
  for (var i = 0; i < 8; i++) {
    let q = (R * POISSON[i * 2]) * ru;
    s += textureSampleCompareLevel(shadowMap, shadowSmp, uv + q, ci, zr + dot(dzduv, q));
  }
  o.sharp = s / 8.0;
  // wider visibility for light bleeding past the edge, reused from the blocker search
  o.soft = mix(o.sharp, 1.0 - bn / 5.0, 0.6 * smoothstep(0.1, 1.5, bd));
  return o;
}

// Sun gathered into the planned pools. Shadows of casters within a few metres survive inside a pool.
fn ltSnowVis(o: SunVis, wp: vec3f) -> SunVis {
  let k = frame.params3.w;
  if (k <= 0.0) { return o; }
  let z = ltZone(wp) * saturate(k);
  if (z <= 0.0) { return o; }
  let pl = ltPool(wp, 0.16);
  let L = frame.sunDir.xyz; let e = vec3f(-L.z, 0.0, L.x);
  var near = 1.0;
  if (pl > 0.02 && o.sharp < 0.98) {
    let up = sunShadowCheap(wp + L * 7.0);
    let side = max(sunShadowCheap(wp + e * 0.9 + vec3f(0, 0.1, 0)), sunShadowCheap(wp - e * 0.9 + vec3f(0, 0.1, 0)));
    near = mix(0.62, 0.15, max(up, side * 0.6));
    near = mix(near, 1.0, o.sharp);
  }
  let w = ltWin(wp);
  let v = mix(o.sharp * 0.3, max(o.sharp, near * mix(0.7, 1.0, w)), pl);
  var r = o;
  r.sharp = mix(o.sharp, v, z); r.soft = mix(o.soft, mix(v, o.soft, 0.25), z);
  return r;
}
fn sunVis(wp: vec3f, n: vec3f, px: vec2f) -> SunVis {
  let vd = viewDepth(wp);
  let ci = cascadeIndex(vd);
  let rot = ignT(px) * TAU;
  var o = sunVisCascade(ci, wp, n, rot);
  let split = frame.cascadeSplits[ci];
  let blendStart = split * 0.88;
  if (vd > blendStart && ci < 3) {
    let o2 = sunVisCascade(ci + 1, wp, n, rot);
    let t = (vd - blendStart) / (split - blendStart);
    o.sharp = mix(o.sharp, o2.sharp, t); o.soft = mix(o.soft, o2.soft, t); o.thick = mix(o.thick, o2.thick, t);
  }
  if (ci == 3) { let t = smoothstep(split * 0.85, split, vd); o.sharp = mix(o.sharp, 1.0, t); o.soft = mix(o.soft, 1.0, t); }
  return ltSnowVis(o, wp);
}
`;
