import { U, B } from '../frame/base.js';

export const DOWN =
  U(0) +
  B(['col', 'ind', 'nrm']) +
  /* wgsl */ `
struct O { @location(0) c: vec4f, @location(1) n: vec4f };
@fragment fn fs(i: FSOut) -> O {
  let p = vec2i(i.pos.xy) * 2; let m = vec2i(P.res.xy) - 1;
  var best = p; var bz = 1e9; var acc = vec3f(0.0);
  for (var k = 0; k < 4; k++) { let q = min(p + vec2i(k & 1, k >> 1), m); let z = textureLoad(ind, q, 0).a;
    if (z < bz) { bz = z; best = q; } acc += min(textureLoad(col, q, 0).rgb, vec3f(30.0 / P.fr.z)); }
  var o: O; o.c = vec4f(acc * 0.25, min(bz, 1000.0));
  let n = textureLoad(nrm, best, 0).xyz * 2.0 - 1.0;
  o.n = vec4f(dot(n, P.right.xyz), dot(n, P.up.xyz), dot(n, P.fwd.xyz), 1.0); return o;
}`;

export const GATHER =
  U(0) +
  B(['cz', 'nrm']) +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let dim = vec2f(textureDimensions(cz)); let pc = vec2i(i.pos.xy);
  let c0 = textureLoad(cz, pc, 0); let z = c0.a;
  if (z > 60.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let N = normalize(textureLoad(nrm, pc, 0).xyz);
  let p0 = vpos(i.uv, z); let V = -normalize(p0);
  let R = P.gi.x * clamp(z / 6.0, 0.5, 2.0);
  let rpx = min(R * P.pr.y * 0.5 * dim.y / z, dim.y * 0.16);
  let n1 = ign(i.pos.xy); let n2 = ign(i.pos.yx + 31.0);
  var vis = 0.0; var gi = vec3f(0.0);
  let thick = 0.2 + R * 0.4;
  for (var s = 0; s < 2; s++) {
    let ang = (f32(s) + n1) * 1.5707963;
    let dir = vec2f(cos(ang), sin(ang));
    let dv = vec3f(dir.x, -dir.y, 0.0);
    let ax = normalize(cross(dv, V));
    let pn = N - ax * dot(N, ax); let pl = max(length(pn), 1e-3);
    let tang = cross(V, ax);
    let sgn = select(-1.0, 1.0, dot(dv, tang) > 0.0);
    let na = acos(clamp(dot(pn / pl, V), -1.0, 1.0)) * select(-1.0, 1.0, dot(pn, tang) * sgn > 0.0);
    var mask = 0u; var acc = vec3f(0.0);
    for (var k = 0; k < 16; k++) {
      let side = select(-1.0, 1.0, (k & 1) == 0);
      var f = (f32(k >> 1) + n2) / 8.0; f = f * f * 0.85 + f * 0.15;
      let q = i.pos.xy + dir * side * (1.5 + f * rpx);
      if (any(q < vec2f(0.0)) || any(q >= dim)) { continue; }
      let c = textureLoad(cz, vec2i(q), 0);
      let sp = vpos((floor(q) + 0.5) / dim, c.a);
      let d0 = sp - p0; let dist = length(d0);
      if (dist > R * 2.2 || dist < 1e-4) { continue; }
      let d1 = d0 - V * thick;
      var h = vec2f(acos(clamp(dot(d0 / dist, V), -1.0, 1.0)), acos(clamp(dot(normalize(d1), V), -1.0, 1.0))) * side;
      h = clamp((h - na) / 3.14159 + 0.5, vec2f(0.0), vec2f(1.0));
      let lo = u32(min(h.x, h.y) * 32.0); let cnt = u32(ceil(abs(h.x - h.y) * 32.0));
      let m = select(0xffffffffu, (1u << min(cnt, 31u)) - 1u, cnt < 32u) << min(lo, 31u);
      let fresh = f32(countOneBits(m & ~mask)) / 32.0;
      mask |= m;
      let fade = 1.0 - smoothstep(R, R * 2.2, dist);
      acc += c.rgb * fresh * fade;
    }
    vis += 1.0 - f32(countOneBits(mask)) / 32.0; gi += acc;
  }
  return vec4f(gi * 0.5, vis * 0.5);
}`;

export const LIGHT =
  U(0) +
  B(['col', 'ind', 'alb', 'gth', 'cz']) +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy); let c = textureLoad(col, p, 0).rgb; let I = textureLoad(ind, p, 0);
  if (I.a > 60.0) { return vec4f(c, 1.0); }
  let dim = vec2f(textureDimensions(gth)); let b = i.uv * dim - 0.5; let b0 = floor(b); let f = b - b0;
  var g = vec4f(0.0); var ws = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2f(f32(k & 1), f32(k >> 1)); let q = vec2i(clamp(b0 + o, vec2f(0.0), dim - 1.0));
    let z = textureLoad(cz, q, 0).a;
    let w = (mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) + 0.02) / (0.01 + abs(z - I.a) / I.a * 20.0);
    g += textureLoad(gth, q, 0) * w; ws += w;
  }
  g /= ws;
  let A = textureLoad(alb, p, 0); let al = A.rgb * A.rgb;
  let leaf = A.a;
  var ao = pow(saturate(mix(1.0, g.a, P.gi.y)), mix(1.5, 1.1, leaf));
  let x = vec3f(ao);
  let mb = max(x, ((x * (2.0404 * al - 0.3324) + (-4.7951 * al + 0.6417)) * x + (2.7552 * al + 0.6903)) * x);
  let aoc = mix(mb, mix(x, vec3f(1.0), vec3f(0.25, 0.45, 0.1)), leaf * 0.5);
  let res = max(c - I.rgb, vec3f(0.0)) + I.rgb * aoc + al * g.rgb * P.gi.z;
  if (P.gi.w > 0.5) { return vec4f(vec3f(ao) * 0.5 / P.fr.z, 1.0); }
  return vec4f(res, 1.0);
}`;

export const GTC_DOWN =
  U(0) +
  B(['col', 'ind']) +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy) * 2; let m = vec2i(P.res.xy) - 1;
  var bz = 1e9; var acc = vec3f(0.0);
  for (var k = 0; k < 4; k++) {
    let q = min(p + vec2i(k & 1, k >> 1), m); bz = min(bz, textureLoad(ind, q, 0).a);
    acc += min(textureLoad(col, q, 0).rgb, vec3f(30.0 / P.fr.z));
  }
  return vec4f(acc * 0.25, min(bz, 1000.0));
}`;
export const GTC_COPY =
  B(['col'], 0, 0) +
  `@fragment fn fs(i: FSOut) -> @location(0) vec4f { return vec4f(textureLoad(col, vec2i(i.pos.xy), 0).rgb, 1.0); }`;
