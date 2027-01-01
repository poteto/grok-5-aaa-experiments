import { UNIFORM } from './trace.js';
import { COMMON } from './kernel.js';
import { SPILL } from './spill.js';

export const BIND = 20;
export const shade = () =>
  UNIFORM +
  `@group(1) @binding(${BIND}) var<uniform> R: RFU;
@group(1) @binding(${BIND + 1}) var rfR: texture_2d_array<f32>;
@group(1) @binding(${BIND + 2}) var rfT: texture_2d<f32>;
@group(1) @binding(${BIND + 3}) var rfV: texture_3d<f32>;
` +
  COMMON +
  /* wgsl */ `
fn rfGet(c: vec2f, i: i32) -> vec4f {
  return textureSampleLevel(tRV, sLinear, clamp(c, vec2f(0.5, min(R.wg.w, R.wg.y - 1.0) + 0.5), R.wg.xy - 0.5) / vec2f(textureDimensions(tRV)), i, 0.0);
}
fn rfGet2(c: vec2f, i: i32) -> vec4f {
  return textureSampleLevel(rfR, sLinear, clamp(c - vec2f(0.0, R.grid.w), vec2f(0.5), vec2f(R.grid.x, max(R.grid.y - R.grid.w, 1.0)) - 0.5) / vec2f(textureDimensions(rfR)), i, 0.0);
}
fn rfFit(t: f32, lp: f32, lm: f32) -> f32 {
  let x = clamp(t, -2.2, 2.2);
  return 0.5 * (lp - lm) * x + min(0.5 * (lp + lm), 0.25) * x * x;
}
struct RF { win: vec3f, room: vec3f, sky: vec3f };

fn rfFloor(p: vec3f, n: vec3f, v: vec3f, a: f32) -> RF {
  let rel = p - R.eye.xyz; let z = max(dot(rel, R.fwd.xyz), 1e-3);
  let ndc = vec2f(dot(rel, R.right.xyz) / R.fwd.w, -dot(rel, R.up.xyz) / R.right.w) / z;
  let c = (ndc * 0.5 + 0.5) * R.grid.xy;
  let fw = rfFwd(v); let sd = vec2f(-fw.y, fw.x);
  let tl = n.xz / max(n.y, 0.3);
  let t = vec2f(dot(tl, fw), dot(tl, sd));
  let cw = (ndc * 0.5 + 0.5) * R.wg.xy;
  let c0 = rfGet(cw, 0); let c1 = rfGet(cw, 1); let c2 = rfGet(cw, 2).x;
  let ra = clamp(log2(max(a, 1e-3) / R.lobe.x) / log2(R.lobe.w), -1.3, 1.6);
  let te = t / R.lobe.z;
  let kr = select(-c2 * ra, c0.w * ra, ra > 0.0);
  let k = exp(clamp(rfFit(te.x, c1.x, c1.y) + rfFit(te.y, c1.z, c1.w) + kr, -3.0, 1.6));
  let dist = length(rel); let par = 1.5 / (dist + 1.5);
  let sh = vec2f(dot(vec3f(tl.x, 0.0, tl.y), R.right.xyz) / R.fwd.w, t.x / R.right.w) * par * R.grid.xy * rf_shift();
  let lim = R.grid.y * 0.012;
  let cc = c + lim * tanh(sh / lim);
  let lw = vec3f(0.2126, 0.7152, 0.0722);
  let sharp = rfGet2(cc, 0).rgb; let o1 = rfGet2(cc, 1);
  let ls = dot(sharp, lw); let wide = o1.a;
  let lm = mix(ls, wide, saturate(rf_soft() + ra * 0.4));
  let det = clamp(pow((lm + 0.02) / (wide + 0.02), rf_detail()), 0.55, 1.8);
  let hue = mix(R.mean.rgb / max(dot(R.mean.rgb, lw), 1e-6), sharp / max(ls, 1e-4), smoothstep(0.0, 0.3, ls / max(wide, 1e-4)));
  var sk = o1.rgb; let kn = dot(R.mean.rgb, lw) * 64.0 * rf_skyKnee(); let sl = dot(sk, lw);
  if (sl > kn) { sk *= (kn + kn * log(1.0 + (sl - kn) / kn)) / sl; }
  return RF(c0.rgb * (k / 64.0), hue * (lm * det / 64.0), sk * pow(k, rf_skyLean()) / 64.0);
}

fn rfTop(p: vec3f) -> vec4f {
  let rel = p - R.eye.xyz; let z = max(dot(rel, R.fwd.xyz), 1e-3);
  let ndc = vec2f(dot(rel, R.right.xyz) / R.fwd.w, -dot(rel, R.up.xyz) / R.right.w) / z;
  let c = (ndc * 0.5 + 0.5) * R.tg.xy - 0.5; let b = floor(c); let f = c - b;
  var s = vec3f(0.0); var ws = 0.0;
  for (var j = -1; j <= 2; j++) { for (var i = 0; i <= 1; i++) {
      let o = vec2f(f32(i), f32(j));
      let t = textureLoad(rfT, vec2i(clamp(b + o, vec2f(0.0), R.tg.xy - 1.0)), 0);
      let e = o - f;
      let w = (1.0 - abs(e.x)) * max(1.0 - abs(e.y) * 0.5, 0.0) * (1.0 - smoothstep(0.06, 0.14, abs(t.a - p.y)));
      s += t.rgb * w; ws += w;
    } }
  return vec4f(s / max(ws, 1e-4) / 64.0, saturate(ws * 1.5));
}

fn rfSpill(p: vec3f, n: vec3f) -> f32 {
  let cell = vec3f(7.3, 3.4, 8.92) / vec3f(${SPILL.map((v) => v + '.0').join(', ')});
  let q = p + n * cell * 0.6;
  let s = textureSampleLevel(rfV, sLinear, (q - vec3f(-3.65, 0.0, -4.46)) / vec3f(7.3, 3.4, 8.92), 0.0);
  return max(0.1 * s.w + 0.9 * dot(s.xyz, n), 0.0) + rf_spillFloor() * s.w * max(n.y, 0.0) * (1.0 - smoothstep(0.2, 0.6, p.y));
}

fn rfOpenings(p: vec3f, n: vec3f, v: vec3f, r: vec3f, a: f32, f0: vec3f, vis: vec4f) -> vec3f {
  var sum = vec3f(0.0);
  let nv = max(dot(n, v), 0.03);
  for (var k = 0; k < 4; k++) {
    let seen = vis[k]; if (seen < 0.004) { continue; }
    let c = R.win[k * 3]; let rt = R.win[k * 3 + 1]; let wn = R.win[k * 3 + 2].xyz;
    let toC = c.xyz - p; let dc = -dot(toC, wn); if (dc < 0.05) { continue; }
    let dist2 = max(dot(toC, toC), 0.1);
    let dn = max(-dot(r, wn), 0.1);
    let hit = r * min(dc / dn, 30.0) - toC;
    let ext = vec2f(c.w, rt.w) * 0.8;
    let q0 = clamp(vec2f(dot(hit, rt.xyz), hit.y), -ext, ext);
    let ang2 = c.w * rt.w / (3.14159 * dist2);
    let a2 = min(a * a + ang2 * 0.5, 1.0);
    let gv = sqrt(nv * nv * (1.0 - a2) + a2);
    var s = 0.0; var vh = 0.0;
    for (var j = 0; j < 2; j++) {
      let qq = q0 * select(0.8, 0.25, j == 1);
      var l = toC + rt.xyz * qq.x + vec3f(0.0, qq.y, 0.0);
      let l2 = max(dot(l, l), 0.05); l *= inverseSqrt(l2);
      let nl = dot(n, l); let cl = -dot(l, wn);
      if (nl <= 0.0 || cl <= 0.0) { continue; }
      let h = normalize(l + v); let nh = max(dot(n, h), 0.0);
      let dd = nh * nh * (a2 - 1.0) + 1.0;
      let D = a2 / (3.14159265 * dd * dd);
      let G = 0.5 / (nl * gv + nv * sqrt(nl * nl * (1.0 - a2) + a2));
      s += D * G * nl * min(4.0 * c.w * rt.w * cl / l2, 2.5) * rfSky(l.y) * 0.5;
      vh = max(vh, saturate(dot(v, h)));
    }
    if (s <= 0.0) { continue; }
    let m = 1.0 - vh; let m2 = m * m;
    sum += min(s, 2.5) * seen * (f0 + (1.0 - f0) * (m2 * m2 * m)) * R.src[k].rgb;
  }
  return sum;
}
`;
