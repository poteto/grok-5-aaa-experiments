import { LAYOUT as L } from '../layout.js';

export const VERT = /* wgsl */ `
struct VI { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) uv: vec2f, @location(3) a0: vec4f, @location(4) a1: vec4f,
  @location(5) m0: vec4f, @location(6) m1: vec4f, @location(7) m2: vec4f, @location(8) ia: vec4f };
const LAMP = vec3f(${L.lamp.map((v) => v.toFixed(2)).join(',')});
const WINDV = vec2f(${L.wind.map((v) => v.toFixed(3)).join(',')});
fn spinD(v: vec3f, o: vec3f, bd: vec2f) -> vec3f { let d = normalize(bd); let q = v - o; return o + vec3f(q.x * d.x - q.z * d.y, q.y, q.x * d.y + q.z * d.x); }
fn xf(v: VI) -> vec3f { let p = vec4f(v.p, 1.0); return vec3f(dot(v.m0, p), dot(v.m1, p), dot(v.m2, p)); }
fn xfn(v: VI) -> vec3f {
  let a = v.m0.xyz; let b = v.m1.xyz; let c = v.m2.xyz;
  let c0 = cross(b, c); let c1 = cross(c, a); let c2 = cross(a, b);
  let det = sign(dot(a, c0));
  let n = vec3f(dot(c0, v.n.xyz), dot(c1, v.n.xyz), dot(c2, v.n.xyz)) * det;
  return n / max(length(n), 1e-8);
}
fn swayOff(p: vec3f, s: f32, rope: bool, t: f32, gain: f32) -> vec3f {
  if (s <= 0.0) { return vec3f(0.0); }
  let ph = t / 24.0 * 6.2831853;
  let along = dot(p.xz, WINDV); let across = dot(p.xz, vec2f(-WINDV.y, WINDV.x));
  let gust = 0.5 + 0.3 * sin(ph * 3.0 + 1.0 - along * 0.04) + 0.2 * sin(ph * 7.0 + 2.3 - along * 0.07);
  let wave = sin(along * 0.9 - ph * 60.0 + sin(across * 0.4) * 2.0);
  let fl = sin(ph * 150.0 + p.x * 3.1 + p.z * 2.3) + 0.5 * sin(ph * 230.0 + p.z * 5.3 + p.y * 4.0);
  let side = vec2f(-WINDV.y, WINDV.x);
  if (rope) {
    let o = (WINDV * (0.22 + 0.15 * gust + 0.04 * wave) + side * (0.08 * sin(ph * 22.0 + along * 0.5) + 0.015 * fl)) * s * gain;
    return vec3f(o.x, 0.08 * s * gust * gain, o.y);
  }
  let k = s * s * 0.5 + s * 0.5;
  let push = (0.10 + 0.10 * gust + 0.06 * wave + 0.018 * fl) * k * gain;
  let o = WINDV * push + side * 0.025 * fl * k * gain;
  return vec3f(o.x, -push * 0.45, o.y);
}
`;

export const GBUF = /* wgsl */ `
struct VO { @builtin(position) pos: vec4f, @location(0) n: vec3f, @location(1) uv: vec2f, @location(2) a0: vec4f, @location(3) a1: vec4f,
  @location(4) @interpolate(flat) m: u32, @location(5) cur: vec4f, @location(6) prev: vec4f, @location(7) bl: vec3f, @location(8) bw: vec3f };
@vertex fn vs(v: VI) -> VO {
  var o: VO; let raw = u32(round(v.a0.x * 255.0)); let m = raw & 31u; o.m = m | ((raw & 224u) << 2u);
  var p = xf(v); var n = xfn(v); var q = p;
  var sw = max(v.n.w, 0.0);
  if (v.ia.z > 0.0) { sw = select(sw * v.ia.z, v.ia.z, sw <= 0.0); }
  let t = frame.camPos.w;
  if (sw > 0.0) { p += swayOff(p, sw, m != 10u && m != 15u, t, su.sway); q += swayOff(q, sw, m != 10u && m != 15u, t - frame.camFwd.w, su.sway); }
  if (v.ia.w != 0.0) { p = spinD(p, LAMP, frame.beamDir0.xz); q = spinD(q, LAMP, su.prev0.xy); n = spinD(n, vec3f(0.0), frame.beamDir0.xz); }
  o.uv = v.uv * ((length(vec3f(v.m0.x, v.m1.x, v.m2.x)) + length(vec3f(v.m0.y, v.m1.y, v.m2.y))) * 0.5);
  o.a0 = v.a0; o.a1 = v.a1;
  o.bl = vec3f(v.uv, (-v.n.w * 127.0 - 2.0) / 60.0 - 1.0);
  let an = abs(normalize(v.n.xyz + 1e-5));
  let vert = normalize(vec3f(abs(v.m1.x), abs(v.m1.y), abs(v.m1.z)) + 1e-5);
  o.bw = (1.0 - smoothstep(vec3f(0.6), vec3f(0.9), an)) * (0.42 + 0.58 * vert * vert);
  if (v.ia.x >= 0.0) { o.a0.y = select(fract(v.ia.x + (v.a0.y - 0.502) * 0.618 + 1.0), v.ia.x, m == 0u); o.m |= 32u; }
  if (v.ia.y >= 0.0) { o.a0.z = saturate(v.a0.z * 0.8 + (v.ia.y - 0.2) * 0.5); }
  o.n = n; o.pos = frame.viewProj * vec4f(p, 1.0);
  o.cur = frame.viewProjNJ * vec4f(p, 1.0); o.prev = frame.prevViewProjNJ * vec4f(q, 1.0);
  return o;
}
struct GO { @location(0) a: vec4f, @location(1) b: vec2f, @location(2) c: vec4f, @location(3) d: vec4f, @location(4) e: vec2f };
@fragment fn fs(i: VO, @builtin(front_facing) ff: bool) -> GO {
  var o: GO; var n = normalize(i.n);
  let lx = dpdx(i.bl); let ly = dpdy(i.bl);
  let fw = max(sqrt(lx * lx + ly * ly), vec3f(1e-5));
  var joint = 0.0;
  if ((i.m & 128u) != 0u) {
    let e = (1.0 - abs(i.bl)) / fw;
    let w = vec3f(0.45);
    let cov = clamp(w - e + 0.5, vec3f(0.0), vec3f(1.0));
    let thin = smoothstep(vec3f(0.4), vec3f(0.9), fw);
    let k = mix(cov, min(w * fw, vec3f(0.5)), thin) * i.bw;
    joint = max(k.x, max(k.y, k.z));
  }
  let back = (ff == ((i.m & 256u) != 0u));
  o.a = vec4f(n, f32((i.m & 255u) | select(0u, 64u, back) | select(0u, 128u, (i.m & 512u) != 0u)));
  o.b = i.uv; o.c = vec4f(i.a0.yzw, joint); o.d = i.a1; o.e = velocityFromClip(i.cur, i.prev);
  return o;
}`;

export const SHADOW = `// #include globals
// #include shadowview
${VERT}
@vertex fn vs(v: VI) -> @builtin(position) vec4f {
  var p = xf(v); if (v.ia.w != 0.0) { p = spinD(p, LAMP, frame.beamDir0.xz); }
  return shadowView.viewProj * vec4f(p, 1.0);
}`;
