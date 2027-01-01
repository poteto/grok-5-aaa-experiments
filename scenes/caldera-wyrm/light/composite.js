const each = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('\n');
const roundEven = (x) => {
  const f = Math.floor(x),
    d = x - f;
  return d > 0.5 ? f + 1 : d < 0.5 ? f : f + (f & 1);
};

export const AO_GROUP = 16;
export const aoWgsl = (head) =>
  head +
  `
@in texD tDepth; @out tex o: rgba16float;
fn l_P(q: vec2i) -> vec4f {
  let k = clamp(q, vec2i(0), vec2i(F.res.xy) - 1); let d = textureLoad(tDepth, k, 0);
  let n = ((vec2f(k) + 0.5) * F.res.zw) * vec2f(2, -2) + vec2f(-1, 1);
  let z = min(linZ(d), 30000.0); return vec4f((F.fwd.xyz + F.right.xyz * n.x + F.up.xyz * n.y) * z, z); }
fn l_scr(q: vec3f) -> vec3f {
  let c = F.vp * vec4f(q, 1.0); return vec3f((c.xy / max(c.w, 1e-3) * vec2f(0.5, -0.5) + 0.5) * F.res.xy, c.w);
}
@compute @workgroup_size(${AO_GROUP},${AO_GROUP}) fn main(@builtin(global_invocation_id) id: vec3u) {
  let dim = textureDimensions(o); if (id.x >= dim.x || id.y >= dim.y) { return; }
  let ip = vec2i(id.xy) * 2; let P4 = l_P(ip); let P = P4.xyz; let z = P4.w;
  if (z > 6000.0) { textureStore(o, id.xy, vec4f(1, z, 0, 0)); return; }
  let px = l_P(ip + vec2i(1, 0)).xyz - P; let nx = P - l_P(ip - vec2i(1, 0)).xyz;
  let py = l_P(ip + vec2i(0, 1)).xyz - P; let ny = P - l_P(ip - vec2i(0, 1)).xyz;
  let cr = cross(select(ny, py, dot(py, py) < dot(ny, ny)), select(nx, px, dot(px, px) < dot(nx, nx)));
  let N = cr / max(length(cr), 1e-12);
  let fr = F.prm.x; let rot = fract(ign(vec2f(id.xy)) + fr * 0.618034) * TAU;
  let jit = fract(ign(vec2f(id.yx) + 17.0) + fr * 0.414);

  let fp = z * F.prm.y; let nearK = 1.0 - smoothstep(90.0, 260.0, z);
  let R = clamp(fp * 70.0, 0.6, 120.0); let R2 = mix(R, max(R, min(3.5, fp * 120.0)), nearK);
  let rp = min(R2 / fp, mix(100.0, 120.0, nearK) * F.res.y / 1080.0); var occ = 0.0;
  { let sd = vec2f(cos(rot), sin(rot)); let iR = 1.0 / (R2 * R2);
  ${each(
    2,
    (sg) => `{ let dir = sd * ${(1 - 2 * sg).toFixed(1)}; var h = 0.0;
    ${each(5, (i) => `{ let u = (${i}.0 + jit) / 5.0; let v = l_P(ip + vec2i(round(dir * (2.0 + u * u * rp)))).xyz - P; let l2 = dot(v, v) + 1e-6; h = max(h, dot(N, v) * inverseSqrt(l2) * sat(1.0 - l2 * iR)); }`)}
    occ += sat(h - 0.1); }`,
  )} }
  var ao = max(1.0 - occ / 2.0 * 1.9 * l_u.z1.z, 0.2);

  let w = P + F.eye.xyz; var shd = 0.0;
  var sv = 0.0;
  if (z < 1200.0 && dot(N, SUN) > -0.3) {
    sv = l_sunAt(l_shadowAt(w.xz), w.y + 2.0 + fp * 4.0, 1.0) * (1.0 - smoothstep(800.0, 1200.0, z));
  }
  if (sv > 0.05) { let len = clamp(fp * 60.0, 0.6, 60.0); let o0 = P + N * (fp * 2.5 + 0.04);
    for (var i = 0; i < 8; i++) { let u = (f32(i) + jit) / 8.0; let q = o0 + SUN * (len * u * sqrt(u) + fp * 3.0);
      let sc = l_scr(q);
      if (sc.z <= 0.0 || any(sc.xy < vec2f(0)) || any(sc.xy >= F.res.xy)) { break; }
      let dd = sc.z - min(linZ(textureLoad(tDepth, vec2i(sc.xy), 0)), 30000.0);
      shd = max(shd, sat((dd - fp) / (fp * 4.0 + 0.03)) * sat(1.0 - dd / (len * 0.3)) * (1.0 - u * 0.6)); } }
  let lit = sat(dot(N, SUN) * 3.0) * sv;
  ao = mix(ao, 1.0, 0.6 * lit) * (1.0 - shd * sv * l_u.z1.w);
  textureStore(o, id.xy, vec4f(mix(ao, 1.0, smoothstep(3000.0, 6000.0, z)), z, 0, 0));
}`;

export const aoBlur = `@in tex a; @out tex o: rgba16float;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) { let d = vec2i(textureDimensions(o)); let ip = vec2i(id.xy); if (ip.x >= d.x || ip.y >= d.y) { return; }
  let c = textureLoad(a, ip, 0); var acc = c.x * 2.0; var ws = 2.0;
  ${each(8, (k) => {
    const an = k * 2.39996,
      r = 1.5 + k * 0.35;
    return `{ let s = textureLoad(a, clamp(ip + vec2i(${roundEven(Math.cos(an) * r)}, ${roundEven(Math.sin(an) * r)}), vec2i(0), d - 1), 0); let w = sat(1.0 - abs(s.y - c.y) / (c.y * 0.03 + 0.05)); acc += s.x * w; ws += w; }`;
  })}
  textureStore(o, ip, vec4f(acc / ws, c.y, 0, 0)); }`;

export const compWgsl = (head, vol, hasVol) =>
  head +
  vol +
  `
@in tex tHdr; @in texD tDepth; @in tex tAO; @out tex o: rgba16float;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let ip = vec2i(id.xy); if (f32(ip.x) >= F.res.x || f32(ip.y) >= F.res.y) { return; }
  let uv = (vec2f(ip) + 0.5) * F.res.zw; let d = textureLoad(tDepth, ip, 0); let c4 = textureLoad(tHdr, ip, 0);
  var c = c4.rgb; let rd = viewRay(uv);
  let cs = dot(rd, F.fwd.xyz); let sky = d <= 0.0; let z = select(linZ(d), 1e9, sky); let t = z / cs;
  if (l_u.amb.w > 0.5) { textureStore(o, ip, vec4f(select(c, vec3f(0.05), sky), 1)); return; }
  if (sky) {
    let s4 = l_sky4(rd); let mu = dot(rd, SUN);
    c = s4.rgb + SUNC * 20.0 * smoothstep(0.99996, 0.99998, mu) * s4.a * s4.a;
  } else if (c4.a > 0.0) {
    c *= mix(1.0, textureSampleLevel(tAO, sLin, uv + 0.5 * F.res.zw, 0.0).x, c4.a);
  }
  let h = l_hazeUV(uv, z);
  if (sky) { let k = mix(0.6, 0.15, smoothstep(0.0, 0.3, rd.y)); c = mix(c, c * h.a + h.rgb, k); }
  else { let A = l_airT(F.eye.xyz, rd, t); c = c * l_keep(c, A) + l_airCol(rd, t) * (1.0 - A); c = c * h.a + h.rgb; }
  ${hasVol ? 'let m = l_media(ip, min(t, 30000.0)); c = c * m.a + m.rgb;' : ''}
  textureStore(o, ip, vec4f(min(max(c, vec3f(0)), vec3f(2000)), 1));
}`;
