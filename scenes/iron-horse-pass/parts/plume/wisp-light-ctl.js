//
//
import { WISP, wispK } from './wisp-look.js';

//
export const WISP_LIGHT_MIX = {
  thru: 1.0, //
  multi: 0.8, //
  knee: 0.5, //
  tint: 1.2, //
  form: 1.8, //
  edge: 0.3, //
  reach: 1.2, //
  veil: 0.5, //
  body: 1.0, //
};
WISP.light = WISP_LIGHT_MIX;

export const WL = { wlS: 0 };
export const wlStrength = () => Math.min(1.1, wispK() * WISP.tune.light);

//
export function wlFrame(P, CU, M, head, sun, fy, ex) {
  const s = wlStrength(),
    X = WISP_LIGHT_MIX;
  P.wlS = s * X.body;
  CU[3] = s;
  let dx = 0,
    dy = -1,
    hx = -10,
    hy = -10,
    hz = 1e6;
  if (head && M) {
    const pr = (x, y, z) => {
      const w = M[3] * x + M[7] * y + M[11] * z + M[15];
      return [(M[0] * x + M[4] * y + M[8] * z + M[12]) / w, (M[1] * x + M[5] * y + M[9] * z + M[13]) / w, w];
    };
    const a = pr(head[0], head[1], head[2]);
    if (a[2] > 0.5) {
      hx = a[0] * 0.5 + 0.5;
      hy = 0.5 - a[1] * 0.5;
      hz = a[2];
      if (sun) {
        const b = pr(head[0] + sun[0] * 0.6, head[1] + sun[1] * 0.6 + 1, head[2] + sun[2] * 0.6);
        const ux = (b[0] - a[0]) * 1.78,
          uy = -(b[1] - a[1]),
          l = Math.hypot(ux, uy);
        if (b[2] > 0.5 && l > 1e-5) {
          dx = ux / l;
          dy = uy / l;
        }
      }
    }
  }
  CU.set(
    [X.edge, X.reach, X.veil, X.form, fy || 2, dx, dy, X.thru, X.multi, X.knee, X.tint, ex > 0 ? ex : 1, hx, hy, hz, 0],
    8,
  );
}

//
//
//
export const wlWGSL = (K) => /*wgsl*/ `
fn wlLight(v0: f32, ch0: vec3f, tau: f32, conf: f32, thick: f32, al: f32, open_: f32, rim: f32, broad: f32, mu: f32, vis: f32, age: f32) -> vec4f {
  let s = min(${K.wlS}, 1.6);
  let old = smoothstep(0.3, 5.0, age);
  let od = mix(clamp(1.6 - 1.6 * broad, 0.0, 5.0), tau * 1.3, conf);
  let e1 = exp(-od);
  let many = max(exp(-0.62 * od) - 0.5 * e1, 0.0);
  let deep = exp(-0.2 * od);
  let dens = smoothstep(0.3, 0.98, al) * (0.45 + 0.55 * smoothstep(0.4, 4.5, thick));
  let thin = saturate(max(1.0 - smoothstep(0.1, 0.75, dens * (1.0 - 0.25 * old)), 0.75 * max(open_, rim)));
  let ph = min(0.2 + 0.8 * flHG(0.45, mu), 2.0);
  let lit = mix(0.25, 1.0, vis);
  let shade = 1.0 - smoothstep(0.5, 0.8, v0);
  var v = v0 + s * lit * (0.05 * many + 0.04 * deep) * shade;
  let thru = saturate(s * thin * (0.35 + 0.65 * exp(-od * 0.45)) * (0.55 + 0.6 * ph) * lit * mix(0.6, 1.0, old));
  v = mix(v, max(v, 0.8), 0.4 * thru);
  var ch = ch0 * mix(vec3f(1.0), vec3f(1.05, 1.0, 0.94), saturate(thru + 0.4 * many * lit * s));
  ch /= max(dot(ch, vec3f(0.2126, 0.7152, 0.0722)), 1e-3);
  return vec4f(ch, v);
}
`;

//
export const wlCompWGSL = /*wgsl*/ `
const WLL = vec3f(0.2126, 0.7152, 0.0722);
fn wlTap(p: vec2f, mx: vec2i) -> vec4f { return textureLoad(src, clamp(vec2i(p), vec2i(0), mx), 0); }
fn wlSoft(fc: vec2f, c: vec4f) -> vec4f {
  let s = cu[0].w;
  if (s <= 0.0) { return c; }
  let dim = vec2f(textureDimensions(src)); let mx = vec2i(dim) - 1;
  let uv = fc * cu[1].zw; let p = uv * dim;
  let d = textureLoad(depthT, vec2i(fc), 0); let z = min(cu[0].x / max(d, 1e-6), 60000.0);
  let q0 = clamp(vec2i(p), vec2i(0), mx);
  var iz = textureLoad(zt, q0, 0).z;
  let sc = dim.y / 360.0;
  // find the depth of nearby steam where this pixel is empty
  if (iz <= 0.0) {
    for (var i = 0; i < 8; i++) {
      let an = f32(i) * 0.785398 + 0.3;
      let o = vec2f(cos(an), sin(an)) * 6.0 * sc * select(1.0, 0.5, (i & 1) == 1);
      iz = max(iz, textureLoad(zt, clamp(vec2i(p + o), vec2i(0), mx), 0).z);
    }
    if (iz <= 0.0) { return c; }
  }
  let ppm = 0.5 * cu[3].x * dim.y * iz;
  let R = clamp(0.4 * ppm, 1.5 * sc, 5.5 * sc) * cu[2].y * (0.8 + 0.2 * s);
  let zc = 1.0 / iz;
  // the fresh jet over the stack keeps its firmer edge
  let dh = length((uv - cu[5].xy) * dim) / max(0.5 * cu[3].x * dim.y / cu[5].z, 1e-3);
  let grown = mix(0.35, 1.0, smoothstep(1.5, 7.0, dh));
  let rot = fract(52.9829189 * fract(dot(fc, vec2f(0.06711056, 0.00583715)))) * 0.35;
  let sd = cu[3].yz; let pd = vec2f(-sd.y, sd.x);
  var acc = vec4f(0.0); var ws = 0.0; var wcol = vec4f(0.0); var ww = 0.0;
  for (var i = 0; i < 12; i++) {
    let fi = f32(i) + 0.5; let an = rot + fi * 2.39996;
    let f = sqrt(fi / 12.0);
    let o = vec2f(cos(an), sin(an)) * f;
    let q = clamp(vec2i(p + o * R), vec2i(0), mx);
    let t = textureLoad(src, q, 0); let tz = textureLoad(zt, q, 0);
    // steam behind nearer scenery stays behind it, and scenery in front of this steam is no edge
    var w = 1.0 - 0.7 * f * f;
    if (tz.z > 0.0) { w *= step(1.0 / tz.z, z * 1.02 + 0.5); } else { w *= smoothstep(0.9, 1.0, tz.w / zc); }
    acc += t * w; ws += w;
    let q2 = clamp(vec2i(p + o * R * 3.0), vec2i(0), mx);
    let t2 = textureLoad(src, q2, 0); let tz2 = textureLoad(zt, q2, 0);
    var w2 = 1.0;
    if (tz2.z > 0.0) { w2 = step(1.0 / tz2.z, z * 1.02 + 0.5); } else { w2 = smoothstep(0.9, 1.0, tz2.w / zc); }
    wcol += t2 * w2; ww += w2;
  }
  if (ws < 0.5) { return c; }
  // coverage toward and away from the light, over a few metres
  let Rf = clamp(3.0 * ppm, 6.0 * sc, 36.0 * sc);
  var up = 0.0; var dn = 0.0;
  for (var i = 0; i < 6; i++) {
    let f = (f32(i) + 0.7) / 6.0; let j = pd * (fract(f32(i) * 0.618 + 0.3) - 0.5) * 0.7 * f;
    up += wlTap(p + (sd * f + j) * Rf, mx).a;
    dn += wlTap(p + (-sd * f + j) * Rf, mx).a;
  }
  up /= 6.0; dn /= 6.0;
  let form = clamp((dn - up) / (dn + up + 0.3), -1.0, 1.0);

  let b = acc / ws;
  let aw = select(b.a, wcol.a / max(ww, 1e-3), ww > 0.5);
  let a0 = saturate(c.a);
  //                                                                                             
  let lee = mix(1.25, 0.7, smoothstep(-0.5, 0.5, form)) * grown;
  let band = 1.0 - smoothstep(0.5, 0.93, b.a);
  let k = saturate(0.85 * cu[2].x * s * lee) * band;
  // blurred coverage, biased outward so the body keeps its mass
  let ab = 1.0 - pow(max(1.0 - saturate(b.a), 0.0), 1.45);
  var a = mix(a0, ab, k);
  let ramp = smoothstep(0.15, 0.8, aw);
  a *= 1.0 - saturate(0.25 * cu[2].z * s * lee) * (1.0 - ramp) * smoothstep(0.4, 0.9, a0);
  a = min(1.0, a + 0.1 * min(s, 1.5) * cu[2].z * (1.0 - a) * smoothstep(0.5, 0.9, aw) * a0);
  if (a < 1e-4) { return vec4f(0.0); }

  let cb = b.rgb / max(b.a, 1e-4);
  let cw = select(cb, wcol.rgb / max(wcol.a, 1e-4), wcol.a > 1e-3);
  var col = mix(cb, c.rgb / max(c.a, 1e-4), smoothstep(0.02, 0.3, c.a));
  col = mix(col, cb, k * 0.4);
  let ex = cu[4].w;
  let y = max(dot(col, WLL) * ex, 1e-4);
  let yw = max(dot(cw, WLL) * ex, 1e-4);
  let s1 = saturate(s);

  //                                                                                 
  let od = 3.2 * up * up + 1.2 * saturate((aw - 0.5) * 2.0) * (1.0 - smoothstep(0.3, 1.2, yw));
  let e1 = exp(-od);
  let many = max(exp(-0.62 * od) - 0.5 * e1, 0.0);
  let deep = exp(-0.2 * od);
  let thin = 1.0 - smoothstep(0.2, 0.85, aw * mix(0.6, 1.0, a0));
  let thru = thin * (0.3 + 0.7 * exp(-od * 0.45));

  // highlights: a longer shoulder under the grade's own, applied mostly to the level of the surroundings
  let kk = cu[4].y * s;
  let kn = 0.8;
  let ref_ = mix(y, yw, 0.5);
  let ov = max(ref_ - kn, 0.0);
  let lvl = min(ref_, kn) + ov / (1.0 + ov * 0.55 * kk);
  var yn = y * lvl / ref_;
  // multiple scattering and the deep term fill the half shade; a little light diffuses in from brighter surroundings
  let shade = 1.0 - smoothstep(0.2, 0.8, y);
  yn += cu[4].x * s * shade * (0.07 * many + 0.025 * deep + 0.12 * max(min(yw, 1.2) - y, 0.0));
  // broad form holds under that fill
  yn *= exp(0.3 * cu[2].w * min(s, 1.5) * (form - 0.1));
  // sunlight carried through thin gas
  let th = saturate(cu[3].w * s * thru);
  yn = mix(yn, max(yn, 0.95), 0.6 * th);
  yn = mix(y, yn, s1);

  let t = min(cu[4].z * s, 1.6);
  var ch = col / max(dot(col, WLL), 1e-5);
  ch *= mix(vec3f(1.0), vec3f(1.08, 1.0, 0.90), saturate(t * (0.9 * th + 0.7 * many + 0.2 * e1 * smoothstep(0.6, 1.6, yw))));
  ch *= mix(vec3f(1.0), vec3f(0.90, 0.985, 1.14), saturate(t * shade * (1.0 - thin)));
  ch /= max(dot(ch, WLL), 1e-3);
  return vec4f(max(ch * yn / ex, vec3f(0.0)) * a, a);
}
`;
