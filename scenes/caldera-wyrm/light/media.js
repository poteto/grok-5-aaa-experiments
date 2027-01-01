export const OD = 128,
  ODS = 16;
export const odWgsl = (c, R) =>
  `const l_OC = vec3f(${c.map((x) => x.toFixed(1)).join(',')}); const l_OR = ${R.toFixed(1)};`;
const frame = `fn l_oU() -> vec3f { return normalize(cross(vec3f(0, 1, 0), SUN)); } fn l_oV() -> vec3f { return cross(SUN, l_oU()); }`;

export const odBuild = (media, c, R, direct, M = 2) =>
  media +
  odWgsl(c, R) +
  frame +
  `
@out tex3 o: r32float;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let uv = ((vec2f(id.xy) + 0.5) / ${OD}.0 * 2.0 - 1.0); let b = l_OC + (l_oU() * uv.x + l_oV() * uv.y) * l_OR;
  var od = 0.0; let st = 2.0 * l_OR / ${ODS * 2}.0;
  for (var k = 0; k < ${ODS}; k++) { let s = l_OR - (f32(k) * 2.0 + 1.0) * st;
    ${direct ? 'od = max(l_odAt(b + SUN * s), od);' : `for (var m = 0; m < ${M}; m++) { od += max(l_ext(b + SUN * (s + st - (f32(m) + 0.5) * st * ${(2 / M).toFixed(4)})), 0.0) * st * ${(2 / M).toFixed(4)}; }`}
    textureStore(o, vec3i(vec2i(id.xy), k), vec4f(min(od, 30.0))); } }`;
export const odLookup = (c, R) =>
  odWgsl(c, R) +
  frame +
  `@in tex3 l_tOD;
fn l_fxSun(p: vec3f) -> f32 { let q = p - l_OC; let s = (l_OR - dot(q, SUN)) / (2.0 * l_OR); if (s <= 0.0) { return 1.0; }
  let uv = vec2f(dot(q, l_oU()), dot(q, l_oV())) / l_OR * 0.5 + 0.5; if (any(abs(uv - 0.5) > vec2f(0.5))) { return 1.0; }
  return exp(-textureSampleLevel(l_tOD, sLin, vec3f(uv, clamp(s - 0.5 / ${ODS}.0, 0.0, 1.0)), 0.0).x * 0.5); }
`;

export const marchWgsl = (head, mask) =>
  head +
  `
@in texD tDepth; @in tex tPrevV; @out tex o: rgba16float; @out tex oZ: r32float; ${mask ? '@out tex oM: r16float;' : ''}
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let dim = textureDimensions(o); if (id.x >= dim.x || id.y >= dim.y) { return; }
  var d = 1.0;
  for (var k = 0; k < 4; k++) {
    d = min(d, textureLoad(tDepth, min(vec2i(id.xy) * 2 + vec2i(k & 1, k >> 1), vec2i(F.res.xy) - 1), 0));
  }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(dim); let rd = viewRay(uv);
  let tmax = select(min(linZ(d) / dot(rd, F.fwd.xyz), 30000.0), 30000.0, d <= 0.0);
  let jit = fract(ign(vec2f(id.xy)) + F.prm.x * 0.618034);
  var tEnd = min(tmax, FX_RANGE); if (rd.y > 0.0) { tEnd = min(tEnd, max((FX_TOP - F.eye.y) / rd.y, 0.0)); }
  var L = vec3f(0); var T = 1.0; var tp = 0.0;
  for (var i = 0; i < 56; i++) {
    let u = f32(i + 1) / 56.0; let tn = 2.0 + (tEnd - 2.0) * u * u * (0.35 + 0.65 * u); let dt = tn - tp;
    if (dt <= 0.0) { continue; }
    let t = tp + dt * jit; tp = tn; let p = F.eye.xyz + rd * t; let sh = l_shadowAt(p.xz);
    var m = fxMedium(p, sh.z, t, t < 3000.0);
    if (m.extinction > 2e-4) {
      let pr = lightProbe(p);
      if (pr.sunVis > 0.01 && m.sunT >= 1.0) {
        let s = 12.0 + t * 0.01;
        let od = (fxMedium(p + SUN * s, sh.z, t, false).extinction * 2.0 + fxMedium(p + SUN * s * 4.0, sh.z, t, false).extinction * 5.0) * s;
        m.sunT *= exp(-od);
      }
      if (m.skyT >= 1.0) {
        m.skyT = 0.3 + 0.9 * exp(-fxMedium(p + vec3f(14, 28, -10), sh.z, t, false).extinction * 60.0);
      }
      if (m.bounceT >= 1.0) {
        m.bounceT = 0.2 + 1.0 * exp(-fxMedium(p - vec3f(0, 14.0 + t * 0.01, 0), sh.z, t, false).extinction * 55.0);
      }
      let st = exp(-m.extinction * dt); let hz = lightHaze(p);
      L += T * (lightMedia(pr, rd, m) * hz.a + hz.rgb) * (1.0 - st); T *= st; if (T < 0.01) { break; }
    }
  }
  var outc = vec4f(L, T);
  if (F.lens.w < 0.5) {
    let c = F.pvp * vec4f(rd * min(tmax, 4000.0), 1.0); let puv = c.xy / c.w * vec2f(0.5, -0.5) + 0.5;
    if (c.w > 0.0 && all(puv > vec2f(0)) && all(puv < vec2f(1))) { outc = mix(textureSampleLevel(tPrevV, sLin, puv, 0.0), outc, 0.15); }
    }
  textureStore(o, id.xy, outc); textureStore(oZ, id.xy, vec4f(tmax)); ${mask ? 'for (var k = 0; k < 4; k++) { textureStore(oM, vec2i(id.xy) * 2 + vec2i(k & 1, k >> 1), vec4f(1.0 - outc.a)); }' : ''}
}`;

export const mediaUp = `@in tex tVolC; @in tex tVolZ;
fn l_media(ip: vec2i, t: f32) -> vec4f {
  let vd = vec2i(textureDimensions(tVolC)); let st = (vec2f(ip) + 0.5) * 0.5 - 0.5; let b = vec2i(floor(st));
  let fr = st - floor(st); var acc = vec4f(0); var ws = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1); let q = clamp(b + o, vec2i(0), vd - 1); let bw = mix(1.0 - fr, fr, vec2f(o));
    let w = (bw.x * bw.y + 0.01) / (0.02 + abs(textureLoad(tVolZ, q, 0).x - t) / t); acc += textureLoad(tVolC, q, 0) * w; ws += w; } return acc / ws; }`;
