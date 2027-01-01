import { COMMON } from './common.js';
import { DOF_COMPOSITE_WGSL } from './dof.js';

export const FINAL_WGSL =
  COMMON +
  DOF_COMPOSITE_WGSL +
  /* wgsl */ `
@group(1) @binding(0) var dofColor: texture_2d<f32>;
@group(1) @binding(1) var dofDepth: texture_depth_2d;
@group(1) @binding(2) var dofFar: texture_2d<f32>;
@group(1) @binding(3) var dofNear: texture_2d<f32>;
@group(1) @binding(4) var bloomTex: texture_2d<f32>;
@group(1) @binding(5) var sunTex: texture_2d<f32>;
@group(1) @binding(6) var<uniform> U: PostU;
@group(1) @binding(8) var<uniform> G: Grade;
@group(1) @binding(9) var dofGather: sampler;
@group(1) @binding(10) var dofFarS: texture_2d<f32>;

struct Grade {
  wbR: vec4f,      // white balance matrix rows (linear sRGB)
  wbG: vec4f,
  wbB: vec4f,
  shadowTint: vec4f,  // rgb multiplier, w strength
  highTint: vec4f,
  look: vec4f,     // x contrast, y saturation, z orange saturation, w bright-chroma tame
  tone: vec4f,     // x black point, y lift, z gain, w highlight desaturation
  misc: vec4f,     // x vignette optical, y noise shot, z noise read, w snow lift
  snowShade: vec4f, // rgb shade tint, w strength
  look2: vec4f,    // x snow contrast, y orange hue, z orange lift, w shadow contrast
  look3: vec4f,    // x clarity, y coat lift (stops), z coat saturation, w haze desaturation
  hazeShade: vec4f, // rgb haze shade tint, w strength
  haze: vec4f,     // x haze contrast, y haze clarity, z haze glow, w haze mid (EV)
  hazeGlowT: vec4f, // rgb haze glow tint, w strength
  sep: vec4f,      // x midground clarity, y midground contrast
  coat2: vec4f,    // x haze orange cut, y side-lit coat cut, z natural vignetting, w orange compression
  x0: vec4f,       // toe, shoulder, subject clarity, neutral saturation
  x1: vec4f,       // far EV, mid EV, snow warmth, snow green
  x2: vec4f,       // snow shade warmth, green, dark warmth, midtone fill EV
  x3: vec4f,       // share of depth trims on snow tones
};

// ---- AgX (Troy Sobotka), polynomial fit ----
const AGX_IN = mat3x3f(0.842479062253094, 0.0423282422610123, 0.0423756549057051,
                       0.0784335999999992, 0.878468636469772, 0.0784336,
                       0.0792237451477643, 0.0791661274605434, 0.879142973793104);
const AGX_OUT = mat3x3f(1.19687900512017, -0.0528968517574562, -0.0529716355144438,
                        -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
                        -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
fn agxContrast(x: vec3f) -> vec3f {
  let x2 = x * x; let x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}
fn agxEncode(c: vec3f) -> vec3f {
  let v = AGX_IN * max(c, vec3f(0.0));
  return agxContrast(clamp((log2(max(v, vec3f(1e-10))) + 12.47393) / 16.499999, vec3f(0.0), vec3f(1.0)));
}
fn srgbOetf(c: vec3f) -> vec3f {
  return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}
fn sat3(c: vec3f, s: f32) -> vec3f { let l = luma(c); return max(mix(vec3f(l), c, s), vec3f(0.0)); }

fn tintOf(w: f32, g: f32) -> vec3f { let t = vec3f(1.0 + w - 0.5 * g, 1.0 + g, 1.0 - w - 0.5 * g); return t / luma(t); }
fn grade(cIn: vec3f, far: f32, mid: f32) -> vec3f {
  // white balance (scene linear)
  var c = max(vec3f(dot(G.wbR.xyz, cIn), dot(G.wbG.xyz, cIn), dot(G.wbB.xyz, cIn)), vec3f(0.0));
  let l = luma(c);
  let ev = log2(max(l, 1e-6) / 0.18);
  let mx = maxc(c); let mn = min(c.r, min(c.g, c.b));
  let chroma = (mx - mn) / max(mx, 1e-5);
  // warmth: > 0 for orange / red, <= 0 for neutral and blue
  let warm = (c.r - c.b) / max(mx, 1e-5);

  // coat: a gentle lift for backlit red fur. Keyed on redness, so grass and bark stay put;
  // deep blacks (legs, ear tips) and sunlit fur are left alone.
  let red = (c.r - c.g) / max(mx, 1e-5);
  let coat = smoothstep(0.30, 0.45, red) * smoothstep(-5.0, -3.4, ev) * (1.0 - smoothstep(-1.2, 0.6, ev)) * (1.0 - far);
  c *= exp2(G.look3.y * coat);
  c = sat3(c, 1.0 + G.look3.z * coat * (1.0 - U.g.y));

  c *= exp2((G.x1.x * far + G.x1.y * mid) * mix(1.0, G.x3.x, (1.0 - smoothstep(0.05, 0.3, warm)) * smoothstep(-1.5, 0.0, ev)));
  c *= exp2(G.sep.y * mid * clamp(ev - G.haze.w * 0.6, -0.8, 0.8));

  // distant haze: a little more tonal range, a cooler dim side, bright shafts stay warm
  if (far > 0.0) {
    let hev = ev - G.haze.w;
    var hc = c * exp2(G.haze.x * clamp(hev + 0.15, -0.7, 0.7));
    let hglow = smoothstep(-0.15, 0.45, hev);
    hc = sat3(hc, 1.0 - G.look3.w * (1.0 - hglow * G.haze.z));
    hc *= mix(vec3f(1.0), G.hazeShade.rgb, (1.0 - hglow) * G.hazeShade.w);
    hc *= mix(vec3f(1.0), G.hazeGlowT.rgb, hglow * G.hazeGlowT.w);
    c = mix(c, hc, far);
  }

  // split tone
  let ws = 1.0 - smoothstep(-5.0, -0.5, ev);
  let wh = smoothstep(0.5, 3.5, ev);
  c *= mix(vec3f(1.0), G.shadowTint.rgb, ws * G.shadowTint.w) * tintOf(G.x2.z * ws, 0.0) * exp2(G.x2.w * (1.0 - smoothstep(-1.0, 1.5, ev)) * smoothstep(-6.0, -4.0, ev));
  c *= mix(vec3f(1.0), G.highTint.rgb, wh * G.highTint.w);

  // snow: bright, not strongly warm. Lift it, stretch its tones, keep shade blue.
  let snow = (1.0 - smoothstep(0.22, 0.42, warm)) * smoothstep(-0.6, 0.5, ev);
  let snowEv = ev - 0.9;
  let snowGain = exp2(G.misc.w * 1.2 + G.look2.x * clamp(snowEv, -1.5, 1.5));
  c *= mix(1.0, snowGain, snow);
  let shade = snow * (1.0 - smoothstep(-0.6, 0.6, snowEv));
  c *= mix(vec3f(1.0), G.snowShade.rgb, shade * G.snowShade.w);
  c *= tintOf(mix(G.x1.z, G.x2.x, shade / max(snow, 1e-3)) * snow, mix(G.x1.w, G.x2.y, shade / max(snow, 1e-3)) * snow);

  // fox orange: warm hues in the mids
  let orange = sat1(warm * 2.2) * sat1((c.r - c.g) / max(mx, 1e-5) * 3.0) * smoothstep(0.15, 0.4, chroma);
  let hot = smoothstep(0.6, 2.6, ev);
  let om = orange * (1.0 - hot) * (1.0 - far * G.coat2.x);
  // hue: mauve fur (blue >= green) toward orange
  let gTarget = max(c.g, c.b + (c.r - c.b) * 0.30);
  c.g = mix(c.g, gTarget, om * G.look2.y);
  c.b = mix(c.b, min(c.b, c.g * 0.85), om * G.look2.y);
  // with the sun to the side or behind the camera the coat runs hot: less boost
  let side = U.g.y * G.coat2.y;
  c = sat3(c, 1.0 + om * G.look.z * (1.0 - side));
  c *= 1.0 + om * G.look2.z;
  // gentle highlight compression on saturated oranges
  let omx = max(maxc(c), 1e-5);
  let och = (omx - min(c.r, min(c.g, c.b))) / omx;
  let oev = log2(max(luma(c), 1e-6) / 0.18);
  let ocomp = G.coat2.w * smoothstep(0.55, 0.85, och) * smoothstep(0.25, 0.45, (c.r - c.g) / omx) * smoothstep(-1.6, 0.2, oev);
  c = sat3(c, 1.0 - ocomp) * (1.0 - 0.6 * ocomp);
  // tame glow: very bright saturated colors drift toward white like film
  let tame = G.look.w * hot * smoothstep(0.35, 0.8, chroma);
  c = sat3(c, 1.0 - tame);

  if (G.x0.w != 1.0) { c = sat3(c, mix(G.x0.w, 1.0, smoothstep(0.3, 0.55, chroma))); }
  // view transform + look (contrast pivoted at mid grey, saturation)
  var v = agxEncode(c);
  let lc = luma(v);
  let k = select(G.look.x * G.look2.w, G.look.x, lc > 0.5);
  let lv = select(0.5 * pow(lc / 0.5, k), 1.0 - 0.5 * pow(max(1.0 - lc, 0.0) / 0.5, k), lc > 0.5);
  v *= lv / max(lc, 1e-4);
  let s = G.look.y * (1.0 - G.tone.w * smoothstep(0.6, 1.0, lv));
  v = max(mix(vec3f(luma(v)), v, s), vec3f(0.0));
  var lin = pow(max(AGX_OUT * v, vec3f(0.0)), vec3f(2.2));
  lin = max(lin - G.tone.x, vec3f(0.0)) / (1.0 - G.tone.x);
  lin = lin * G.tone.z + G.tone.y * (1.0 - lin);
  var o = srgbOetf(clamp(lin, vec3f(0.0), vec3f(1.0)));
  let lo = luma(o); let pv = 0.5;
  let ln = select(pv * pow(lo / pv, G.x0.x), 1.0 - (1.0 - pv) * pow(max(1.0 - lo, 0.0) / (1.0 - pv), G.x0.y), lo > pv);
  return clamp(o * (ln / max(lo, 1e-4)), vec3f(0.0), vec3f(1.0));
}

fn pcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn rnd3(p: vec2u, s: u32) -> vec3f {
  let a = pcg(p.x + pcg(p.y + pcg(s)));
  let b = pcg(a); let c = pcg(b);
  return vec3f(f32(a & 0xffffffu), f32(b & 0xffffffu), f32(c & 0xffffffu)) / 16777216.0;
}
fn sharpTap(uv: vec2f) -> vec3f { let c = textureSampleLevel(dofColor, linearSmp, uv, 0.0).rgb; return c / (1.0 + luma(c) * U.a.x); }

@fragment fn fsMain(i: FSOut) -> @location(0) vec4f {
  let uv = i.uv;
  let p = vec2i(i.pos.xy);
  let px = frame.resolution.zw;
  let q = uv - 0.5;
  let aspect = vec2f(frame.resolution.x * px.y, 1.0);
  let rq = q * aspect;
  let r2 = dot(rq, rq);

  // ---- sharp color with lateral CA (radial, grows to the corners) ----
  let c4 = textureLoad(dofColor, p, 0);
  var c0 = c4.rgb;
  let cov = sat1(c4.a);
  if (U.g.x > 0.0) {
    let off = q * U.g.x * px.x * 2.0 * (r2 / 0.5);
    c0.r = textureSampleLevel(dofColor, linearSmp, uv + off, 0.0).r;
    c0.b = textureSampleLevel(dofColor, linearSmp, uv - off, 0.0).b;
  }
  // ---- DOF composite ----
  let dc = dofComposite(p, uv, c0, cov, sat1(c4.a - 1.0));
  var c = dc.rgb;

  // ---- contrast-adaptive sharpening, in-focus only ----
  let shAmt = U.c.z * (1.0 - smoothstep(0.5, 2.0, dc.a));
  if (shAmt > 0.01) {
    let tn = sharpTap(uv - vec2f(0.0, px.y)); let ts = sharpTap(uv + vec2f(0.0, px.y));
    let te = sharpTap(uv + vec2f(px.x, 0.0)); let tw = sharpTap(uv - vec2f(px.x, 0.0));
    let tc = c / (1.0 + luma(c) * U.a.x);
    let mn = min(tc, min(min(tn, ts), min(te, tw)));
    let mx = max(tc, max(max(tn, ts), max(te, tw)));
    let amp = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, vec3f(1e-4)), vec3f(0.0), vec3f(1.0)));
    let wgt = -amp * 0.16 * shAmt;
    let sc = clamp((tc + (tn + ts + te + tw) * wgt) / (1.0 + 4.0 * wgt), mn, mx);
    c = sc / max(1.0 - luma(sc) * U.a.x, 1e-3);
  }

  // ---- bloom (energy conserving) + clarity ----
  let b4 = textureSampleLevel(bloomTex, linearSmp, uv, 0.0);
  let bl = b4.rgb / max(b4.a, 1e-4);
  // haze weight from distance behind the subject; fur edges take it on their background share only
  var far = 0.0;
  var mid = 0.0;
  if (cov < 0.998) {
    var zr = depthAt(dofDepth, p);
    if (U.g.w > 0.5 && cov > 0.002) {
      let fbc = textureSampleLevel(dofFar, linearSmp, uv, 0.0).a * 2.0;
      zr = max(zr, U.b.x / max(1.0 - fbc / max(U.b.y, 1e-3), 0.02));
    }
    far = (1.0 - cov) * smoothstep(U.f.z, U.f.w, zr);
    mid = (1.0 - cov) * smoothstep(U.b.x * 1.04, U.b.x * 1.3, zr) * (1.0 - far);
  }
  let cl0 = select(G.look3.x, mix(G.look3.x, G.x0.z, cov), G.x0.z >= 0.0);
  let clar = mix(cl0 * (1.0 - smoothstep(1.0, 6.0, dc.a)), G.haze.y, far) + G.sep.x * mid * smoothstep(1.0, 6.0, dc.a);
  if (clar > 0.0) {
    // local contrast in log luminance, limited so silhouettes do not halo
    // large differences are silhouettes (fox against snow): leave them alone
    let d = log2(max(luma(c), 1e-5) / max(luma(bl), 1e-5));
    let k = clar * (1.0 - smoothstep(0.35, 1.1, abs(d)));
    c *= exp2(d * k);
  }
  // ---- veiling glare from the sun, on or off screen ----
  let sv = textureLoad(sunTex, vec2i(0), 0).x;
  let sd = length((uv - U.e.xy) * aspect);
  var add = (bl - c) * U.a.y + U.k.rgb * U.k.w * sv * (exp(-sd / 0.35) * 0.6 + exp(-sd / 1.2) * 0.4);
  if (U.a.z > 0.0) {
    // looking into the sun: keep glare in proportion to the light already there, so backlit
    // subjects hold their contrast while the bright surroundings keep their glow
    let la = luma(add);
    let ex = max(U.a.x, 1e-4);
    let cap = U.a.w * max(luma(c), 0.0) + 0.012 / ex;
    let q = max(la, 0.0) / cap;
    // the deepest shadows keep their glare so they do not crush
    let k = mix(1.0, max(1.0 / sqrt(1.0 + q * q), 0.4), smoothstep(0.004, 0.014, luma(c) * ex));
    add *= mix(1.0, k, U.a.z);
  }
  c += add;

  // ---- exposure ----
  c *= U.a.x;

  // ---- vignette: part of the cos^4 falloff of the real focal length + slight optical falloff ----
  let rmm = rq * U.j.x;                 // mm on sensor (frame height = U.j.x mm)
  let cos2 = 1.0 / (1.0 + dot(rmm, rmm) / (U.j.y * U.j.y));
  let rn = sqrt(r2) / length(vec2f(aspect.x, 1.0) * 0.5);
  c *= mix(1.0, cos2 * cos2, G.coat2.z) * (1.0 - G.misc.x * rn * rn * rn);

  // ---- sensor noise (shot + read), scene linear, mostly luma ----
  if (G.misc.y > 0.0) {
    let ip = vec2u(p);
    let r1 = rnd3(ip, u32(U.c.w) * 2u + 1u);
    let r2v = rnd3(ip, u32(U.c.w) * 2u + 7u);
    let g = sqrt(-2.0 * log(max(r1.x, 1e-6))) * cos(TAU * r1.y);
    let gc = (r2v - 0.5) * 2.0;
    let sig = sqrt(G.misc.z + G.misc.y * max(c, vec3f(0.0)));
    c = max(c + sig * (vec3f(g) * 0.85 + gc * 0.35), vec3f(0.0));
  }

  var o = grade(c, far, mid);
  // triangular dither, 1 LSB
  let dr = rnd3(vec2u(p), 17u + u32(U.c.w) * 3u);
  o += (dr.x + dr.y - 1.0) / 255.0;
  return vec4f(clamp(o, vec3f(0.0), vec3f(1.0)), 1.0);
}`;
