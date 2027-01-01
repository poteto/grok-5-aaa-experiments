export const LIGHT_COMMON_WGSL = /* wgsl */ `
fn skyUV(d: vec3f) -> vec2f {
  let u = atan2(d.z, d.x) / TAU + 0.5;
  let v = acos(clamp(d.y, -1.0, 1.0)) / PI;
  return vec2f(u, v);
}
fn skyRadiance(d: vec3f) -> vec3f { let c = textureSampleLevel(skyTex, linSamp, skyUV(d), 0.0).rgb;
  if (F.ext[1].w <= 0.0) { return c; }
  let k = F.ext[5].a; let y = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  let br = pow(max(dot(d, F.sunDir.xyz), 0.0), 5.0);
  let grey = mix(vec3f(y), c, 0.35) * vec3f(0.86, 0.96, 1.1);
  return mix(mix(grey, c, 0.6) * (0.95 + 0.6 * br), grey * 0.75, k);
}
fn shIrradiance(n: vec3f) -> vec3f {
  var r = F.sh[0].rgb * 0.282095;
  r += F.sh[1].rgb * 0.488603 * n.y; r += F.sh[2].rgb * 0.488603 * n.z; r += F.sh[3].rgb * 0.488603 * n.x;
  r += F.sh[4].rgb * 1.092548 * n.x * n.y; r += F.sh[5].rgb * 1.092548 * n.y * n.z;
  r += F.sh[6].rgb * 0.315392 * (3.0 * n.z * n.z - 1.0); r += F.sh[7].rgb * 1.092548 * n.x * n.z;
  r += F.sh[8].rgb * 0.546274 * (n.x * n.x - n.y * n.y);
  return max(r, vec3f(0.0));
}

fn probeSlab(g: vec3f, slab: u32) -> vec4f {
  let dims = F.probeDims.xyz;
  let gc = clamp(g, vec3f(0.0), dims - 1.0) + 0.5;
  let o = vec2f(f32(slab % 3u), f32(slab / 3u));
  let uvw = vec3f((gc.x + o.x * dims.x) / (dims.x * 3.0), (gc.y + o.y * dims.y) / (dims.y * 2.0), gc.z / dims.z);
  return textureSampleLevel(probeTex, linSamp, uvw, 0.0);
}
fn probeGrid(wp: vec3f) -> vec3f { return (wp - F.probeMin.xyz) * F.probeInvSize.xyz; }

fn probeOutside(g: vec3f) -> f32 {
  let dims = F.probeDims.xyz;
  let d = max(max(-g, g - (dims - 1.0)), vec3f(0.0));
  return clamp(max(d.x, max(d.y, d.z)), 0.0, 1.0);
}

struct ProbeSample { c0: vec4f, cx: vec4f, cy: vec4f, cz: vec4f, vis: vec4f, outside: f32 };

fn probeFetch(wp: vec3f, n: vec3f) -> ProbeSample {
  var ps: ProbeSample;
  let g = probeGrid(wp + n * (0.5 / F.probeInvSize.x));
  ps.c0 = probeSlab(g, 0u); ps.cx = probeSlab(g, 1u); ps.cy = probeSlab(g, 2u); ps.cz = probeSlab(g, 3u);
  ps.vis = probeSlab(g, 4u);
  ps.outside = probeOutside(g);
  return ps;
}
fn probeSH(ps: ProbeSample, n: vec3f) -> vec3f {
  return max(ps.c0.rgb + ps.cx.rgb * n.x + ps.cy.rgb * n.y + ps.cz.rgb * n.z, vec3f(0.0));
}

fn ambGain() -> vec3f { return select(vec3f(1.0), F.ext[5].rgb, F.ext[1].w > 0.0); }
fn probeAmbient(wp: vec3f, n: vec3f) -> vec4f {
  if (F.probeMin.w < 0.5) {
    return vec4f(shIrradiance(n), 1.0);
  }
  let g = probeGrid(wp + n * (0.5 / F.probeInvSize.x));
  let c0 = probeSlab(g, 0u);
  let r = max(c0.rgb + probeSlab(g, 1u).rgb * n.x + probeSlab(g, 2u).rgb * n.y + probeSlab(g, 3u).rgb * n.z, vec3f(0.0)) * F.misc.y;
  let outside = probeOutside(g);
  return vec4f(mix(r, shIrradiance(n), outside) * ambGain(), mix(c0.a, 1.0, outside));
}

fn probeAmbientMean(wp: vec3f) -> vec4f {
  let sky = 0.5 * (shIrradiance(vec3f(0.0, 1.0, 0.0)) + shIrradiance(vec3f(0.0, -1.0, 0.0)));
  if (F.probeMin.w < 0.5) { return vec4f(sky, 1.0); }
  let g = probeGrid(wp);
  let c0 = probeSlab(g, 0u);
  let outside = probeOutside(g);
  return vec4f(mix(max(c0.rgb, vec3f(0.0)) * F.misc.y, sky, outside) * ambGain(), mix(c0.a, 1.0, outside));
}

fn probeAmbientUp(wp: vec3f) -> vec4f {
  if (F.probeMin.w < 0.5) { return vec4f(shIrradiance(vec3f(0.0, 1.0, 0.0)), 1.0); }
  let g = probeGrid(wp);
  let c0 = probeSlab(g, 0u);
  let r = max(c0.rgb + probeSlab(g, 2u).rgb, vec3f(0.0)) * F.misc.y;
  let outside = probeOutside(g);
  return vec4f(mix(r, shIrradiance(vec3f(0.0, 1.0, 0.0)), outside) * ambGain(), mix(c0.a, 1.0, outside));
}

fn cacheAt(p: vec3f) -> vec4f {
  let u = (p - F.cacheMin.xyz) * F.cacheInv.xyz;
  return textureSampleLevel(cacheTex, linSamp, u, 0.0);
}
fn cacheInside(p: vec3f) -> bool {
  let u = (p - F.cacheMin.xyz) * F.cacheInv.xyz; return all(u > vec3f(0.0)) && all(u < vec3f(1.0));
}

fn cacheTrace(ro: vec3f, d: vec3f, t0: f32, grow: f32, steps: i32) -> vec4f {
  var acc = vec3f(0.0); var T = 1.0; var t = t0; var st = F.cacheMin.w;
  for (var i = 0; i < 48; i++) {
    if (i >= steps || T < 0.04) { break; }
    let p = ro + d * (t + 0.5 * st);
    if (!cacheInside(p)) { break; }
    let c = cacheAt(p);
    if (c.a > 0.003) {
      let a = 1.0 - pow(max(1.0 - c.a, 0.02), st / F.cacheMin.w);
      acc += T * a * (c.rgb / c.a);
      T *= 1.0 - a;
    }
    t += st; st *= grow;
  }
  return vec4f(acc * ambGain(), T);
}
`;
