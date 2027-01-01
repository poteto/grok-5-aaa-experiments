import { NJ } from './pose.js';

const NJR = NJ * 3;
const HEAD = /* wgsl */ `
// c: centre xyz, body radius.  a: visibility, 0, fringe gain, rim gain.  g: ambient, sun, bounce, overall gain.
// j: three rows per joint, rest to world; current pose then previous.
struct PreyU { c: vec4f, a: vec4f, g: vec4f, j: array<vec4f, ${NJR * 2}> };
@group(2) @binding(0) var<storage, read> pvRest: array<vec4f>;   // [pos, part] [albedo, girth] [normal, fringe] [joint, weight, occlusion, 0]
@group(2) @binding(1) var<uniform> PU: PreyU;
fn pvRow(b: vec4f, o: u32) -> vec4f {
  let i = o + u32(b.x) * 3u;
  return mix(PU.j[i], PU.j[i + 3u], b.y);
}
fn pvSkin(p: vec3f, b: vec4f, o: u32) -> vec3f {
  let h = vec4f(p, 1.0);
  return vec3f(dot(pvRow(b, o), h), dot(pvRow(b, o + 1u), h), dot(pvRow(b, o + 2u), h));
}
fn pvSkinN(n: vec3f, b: vec4f) -> vec3f {
  return normalize(vec3f(dot(pvRow(b, 0u).xyz, n), dot(pvRow(b, 1u).xyz, n), dot(pvRow(b, 2u).xyz, n)));
}
`;

export const DRAW_WGSL =
  HEAD +
  /* wgsl */ `
struct PreyV {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f,
  @location(1) n: vec3f,
  @location(2) rp: vec3f,
  @location(3) col: vec3f,
  @location(4) vel: vec2f,
  @location(5) misc: vec3f,   // part, fringe fullness, occlusion
};
fn pvSafeN(v: vec3f) -> vec3f { return v * inverseSqrt(max(dot(v, v), 1e-10)); }
// metres covered by one pixel
fn pvPixel(p: vec3f) -> f32 { return 2.0 * max(viewDepth(p), 0.01) * frame.resolution.w / frame.proj[1][1]; }
// keep the thin tail and legs at least about a pixel wide
fn pvWiden(girth: f32, part: f32, px: f32) -> f32 {
  let thin = (part > 0.5 && part < 1.5) || (part > 2.5 && part < 3.5);
  return select(0.0, clamp(select(0.5, 0.7, part < 1.5) * px - girth, 0.0, 0.0015), thin && girth > 0.0);
}
fn pvVert(k: u32, wp: vec3f, nrm: vec3f, push: f32) -> PreyV {
  var o: PreyV;
  let p = wp + nrm * push; let q = pvSkin(pvRest[k].xyz, pvRest[k + 3u], ${NJR}u) + nrm * push;
  o.wp = p; o.n = nrm; o.rp = pvRest[k].xyz; o.col = pvRest[k + 1u].xyz;
  o.misc = vec3f(pvRest[k].w, pvRest[k + 2u].w, pvRest[k + 3u].z);
  o.pos = frame.viewProj * vec4f(p, 1.0);
  o.vel = velocityOf(frame.viewProjNJ * vec4f(p, 1.0), frame.prevViewProjNJ * vec4f(q, 1.0));
  return o;
}
@vertex fn vs(@builtin(vertex_index) i: u32) -> PreyV {
  let k = i * 4u; let b = pvRest[k + 3u];
  let wp = pvSkin(pvRest[k].xyz, b, 0u);
  return pvVert(k, wp, pvSkinN(pvRest[k + 2u].xyz, b), pvWiden(pvRest[k + 1u].w, pvRest[k].w, pvPixel(wp)));
}
@vertex fn vsFringe(@builtin(vertex_index) i: u32) -> PreyV {
  let k = i * 4u; let b = pvRest[k + 3u];
  let wp = pvSkin(pvRest[k].xyz, b, 0u);
  let e = clamp(max(pvRest[k + 2u].w, 1.3 * pvPixel(wp)), 0.0, 0.3 * PU.c.w) * PU.a.z;
  var o = pvVert(k, wp, pvSkinN(pvRest[k + 2u].xyz, b), e);
  o.wp = wp;
  // cosine between hull normal and view where the sight line grazes the body
  let R = max(pvRest[k + 1u].w, 0.005);
  let q = R / (R + e);
  o.misc.y = sqrt(clamp(1.0 - q * q, 0.0, 1.0));
  return o;
}
// Sun reaching the coat past other casters; the probe sits outside the vole's own shadow.
fn pvShadow(p: vec3f, n: vec3f) -> f32 {
  let r = PU.c.w; let l = frame.sunDir.xyz;
  let q = p + n * (0.45 * r) + l * (1.6 * r);
  let o = pvSafeN(cross(l, vec3f(0.0, 1.0, 0.0))) * (0.5 * r);
  return 0.25 * (sunShadowCheap(q + o) + sunShadowCheap(q - o) + sunShadowCheap(q + vec3f(0.0, 0.5 * r, 0.0)) + sunShadowCheap(q - vec3f(0.0, 0.5 * r, 0.0)));
}
struct PreyLit { amb: vec3f, dir: vec3f };
// Matches the sky and snow light of the fox's coat
fn pvLight(alb: vec3f, n: vec3f, v: vec3f, sh: f32, fuzz: f32) -> PreyLit {
  let l = frame.sunDir.xyz;
  let nl = dot(n, l); let nv = clamp(dot(n, v), 0.0, 1.0);
  let up = skyIrradiance(vec3f(0.0, 1.0, 0.0));
  let snowL = vec3f(0.86, 0.88, 0.92) * (up + frame.sunColor.rgb * (max(l.y, 0.0) / PI) * 0.7);
  let down = clamp(0.5 - 0.5 * n.y, 0.0, 1.0);
  var env = mix(skyIrradiance(n), snowL, clamp(down * 0.5 * PU.g.z, 0.0, 1.0));
  // keep the brown of the coat under blue sky light
  env = mix(vec3f(dot(env, vec3f(0.2126, 0.7152, 0.0722))) * vec3f(1.12, 1.0, 0.88), env, 0.35);
  // modelled from above and from the sun's side, so the small body keeps its roundness in shade
  let key = clamp(dot(n, pvSafeN(vec3f(l.x * 0.6, 1.0, l.z * 0.6) + v * 0.35)) * 0.6 + 0.45, 0.0, 1.0);
  env *= 0.4 + 1.25 * key * key * (3.0 - 2.0 * key);
  let edge = 1.0 - smoothstep(0.0, 0.65, nv);
  var o: PreyLit;
  o.amb = (alb * env + alb * env * (0.4 * edge * edge * fuzz)) * PU.g.x;
  let sun = frame.sunColor.rgb * sh;
  let wrap = clamp((nl + 0.25) / 1.25, 0.0, 1.0);
  o.dir = alb * sun * (wrap * (0.6 + 0.4 * wrap) / PI * 0.75 * PU.g.y);
  // slight backlit rim through the outer hairs
  let cosT = dot(-v, l);
  let against = smoothstep(-0.3, 0.8, cosT);
  let sideK = smoothstep(-0.7, 0.4, nl);
  let rim = edge * edge * (0.2 + 0.8 * against) * (0.25 + 0.75 * sideK);
  let tint = mix(vec3f(0.55, 0.50, 0.44), sqrt(max(alb, vec3f(0.0))), 0.6);
  o.dir += sun * tint * (rim * fuzz * 0.055 * PU.a.w);
  o.amb *= PU.g.w; o.dir *= PU.g.w;
  return o;
}
fn pvFade(px: vec2f) -> bool { return PU.a.x < 0.999 && ignT(px) >= PU.a.x; }

@fragment fn fs(i: PreyV) -> GOut {
  let foot = length(fwidth(i.rp));
  if (pvFade(i.pos.xy)) { discard; }
  let n = normalize(i.n); let v = normalize(frame.camPos.xyz - i.wp);
  let part = i.misc.x;
  let sh = max(pvShadow(i.wp, n), 0.3);
  if (part > 3.5 && part < 5.5) {
    // eye and nose leather
    let eye = part < 4.5;
    let c = i.col * pvLight(vec3f(1.0), n, v, sh, 0.0).amb;
    let fr = 0.04 + 0.5 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 4.0);
    let amb = c + skyRadianceLod(reflect(-v, n), select(4.0, 1.5, eye)) * fr * select(0.5, 2.0, eye);
    let tot = amb + min(specGGX(n, v, frame.sunDir.xyz, select(0.5, 0.25, eye), vec3f(0.04)) * frame.sunColor.rgb * sh, vec3f(4.0));
    setAmbientFraction(amb, tot);
    return gOut(tot, i.vel, n, select(0.5, 0.2, eye), 2.0);
  }
  let tuft = step(5.5, part);
  let coat = max(1.0 - step(0.5, part), tuft);
  // clumps of hair lying back along the body, coarse enough to read at film size; finer strands fade below a pixel
  let mid = 1.0 - smoothstep(0.0025, 0.007, foot);
  let fine = 1.0 - smoothstep(0.0005, 0.0016, foot);
  let q = i.rp * vec3f(110.0, 380.0, 380.0);
  let c1 = vnoise3(q); let c2 = vnoise3(q + vec3f(0.0, 0.45, 0.3));
  var g = 1.0 + 0.5 * mid * (c1 - 0.5);
  if (fine > 0.0) { g *= 1.0 + fine * 0.8 * (vnoise3(i.rp * vec3f(300.0, 1300.0, 1300.0)) - 0.5); }
  let bump = (c2 - c1) * 0.6 * mid * coat;
  let nb = pvSafeN(n + vec3f(0.0, bump, 0.0) + cross(n, v) * bump * 0.7);
  let fuzz = select(select(0.3, 0.6, part > 1.5 && part < 2.5), 1.0 + 0.3 * tuft * i.misc.y, coat > 0.5);
  let ao = i.misc.z;
  let o = pvLight(i.col * mix(1.0, g, max(coat, 0.35)), nb, v, sh, fuzz);
  let amb = o.amb * ao; let c = amb + o.dir * mix(1.0, ao, 0.6);
  setAmbientFraction(amb, c);
  return gOut(c, i.vel, n, 0.9, 2.0);
}
fn pvCover(i: PreyV) -> f32 {
  let n = normalize(i.n); let v = normalize(frame.camPos.xyz - i.wp);
  let f = abs(dot(n, v)) / max(i.misc.y, 0.05);
  let px = pvPixel(i.wp);
  let fine = 1.0 - smoothstep(0.0012, 0.004, px);
  let h = mix(0.5, vnoise3(i.rp * vec3f(420.0, 900.0, 900.0)), fine);
  let b = vnoise3(i.rp * vec3f(160.0, 380.0, 380.0));
  let c = smoothstep(0.3, 1.1, f + (h - 0.5) * 0.5 + (b - 0.5) * 0.7);
  return c * smoothstep(0.0, 0.25, f) * 0.85 * PU.a.x;
}
struct PreyT { @location(0) color: vec4f, @location(1) vel: vec4f };
@fragment fn fsFringe(i: PreyV) -> PreyT {
  let a = pvCover(i);
  if (a < 0.01) { discard; }
  var n = normalize(i.n); let v = normalize(frame.camPos.xyz - i.wp);
  n = pvSafeN(n - v * dot(n, v) + v * 0.08);
  let o = pvLight(i.col, n, v, max(pvShadow(i.wp, n), 0.3), 0.6);
  let c = o.amb + o.dir;
  var t: PreyT;
  t.color = vec4f(c * a, a); t.vel = vec4f(0.0);
  return t;
}
@fragment fn fsFringeZ(i: PreyV) -> @location(0) vec4f {
  if (pvCover(i) < 0.4) { discard; }
  return vec4f(i.vel, 0.0, 0.0);
}
`;

export const SHADOW_WGSL =
  HEAD +
  /* wgsl */ `
@vertex fn vss(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let k = i * 4u;
  return shadowPass.viewProj * vec4f(pvSkin(pvRest[k].xyz, pvRest[k + 3u], 0u), 1.0);
}
`;
