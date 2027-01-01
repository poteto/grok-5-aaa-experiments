import { SWIM_WGSL } from './swim.wgsl.js';
import { SKIN_WGSL } from './look-skin.wgsl.js';

export const SHADE_WGSL =
  SWIM_WGSL +
  `
//
//
struct VOut {
  @builtin(position) clip: vec4f,
  @location(0) @interpolate(perspective, centroid) wpos: vec3f,
  @location(1) @interpolate(perspective, centroid) nrm: vec3f,
  @location(2) @interpolate(perspective, centroid) rest: vec3f,
  @location(3) @interpolate(perspective, centroid) uv: vec2f,
  @location(4) @interpolate(perspective, centroid) col: vec4f,
  @location(5) @interpolate(perspective, centroid) ext: vec4f,
  @location(6) @interpolate(flat) inst: u32,
  @location(7) @interpolate(perspective, centroid) side: vec3f,    //
  @location(8) @interpolate(perspective, centroid) fwd: vec3f,     //
  @location(9) @interpolate(perspective, centroid) light: vec2f,   //
  @location(10) @interpolate(flat) back: vec3f,                    //
  @location(11) @interpolate(flat) shell: u32,                     //
  @location(12) @interpolate(flat) sunE: vec3f,
  @location(13) @interpolate(flat) ambUp: vec3f,
  @location(14) @interpolate(flat) ambDn: vec3f,
};

@group(2) @binding(3) var<storage, read> fishLights: array<FishLight>;

fn sq(x: f32) -> f32 { return x * x; }
fn safeNormalize(v: vec3f, fallback: vec3f) -> vec3f {
  let l2 = dot(v, v);
  return select(fallback, v * inverseSqrt(max(l2, 1e-20)), l2 > 1e-12);
}

@vertex fn vs(vi: VIn, @builtin(instance_index) ii: u32) -> VOut { return vertFish(vi, ii, 0.0); }
//
@vertex fn vsFin(vi: VIn, @builtin(instance_index) ii: u32) -> VOut { return vertFish(vi, ii, 0.018); }
fn vertFish(vi: VIn, ii: u32, pull: f32) -> VOut {
  let idx = remap[ii] & 0x7fffffffu;
  let I = insts[idx];
  let D = deformFish(vi, I);
  let F = fishFrame(I);
  var o: VOut;
  var w = I.posSize.xyz + (F.X * D.pos.x + F.Y * D.pos.y + F.Z * D.pos.z) * I.posSize.w;
  o.nrm = F.X * D.nrm.x + F.Y * D.nrm.y + F.Z * D.nrm.z;
  o.shell = remap[ii] >> 31u;
  if (I.misc.w > 0.5 && vi.extra.x == PART_BODY) {
    let pxW = I.posSize.w / max(I.misc.z, 4.0);
    w += o.nrm * (select(-0.5, 0.6, o.shell == 1u) * pxW);
  }
  o.wpos = w;
  o.clip = frame.viewProj * vec4f(w, 1.0);
  if (pull > 0.0 && vi.extra.x > 2.5 && vi.extra.x < 4.5) {
    let toEye = normalize(frame.camPos.xyz - w) * (pull * I.posSize.w);
    let c = frame.viewProj * vec4f(w + toEye, 1.0);
    o.clip.z = c.z / c.w * o.clip.w;
  }
  if (o.shell == 1u && vi.extra.x == PART_EYE) { o.clip = vec4f(2.0, 2.0, 2.0, 1.0); }
  o.side = F.X * D.lat.x + F.Y * D.lat.y + F.Z * D.lat.z;
  o.fwd = F.X * D.tan.x + F.Y * D.tan.y + F.Z * D.tan.z;
  o.rest = D.rest;
  o.uv = vi.uv; o.col = vi.color; o.ext = vi.extra;
  o.inst = idx;
  //
  let fl = fishLights[idx];
  o.back = fl.back.xyz; o.sunE = fl.sun.xyz; o.ambUp = fl.up.xyz; o.ambDn = fl.dn.xyz;
  //
  var vis = mix(fl.sun.w, fl.back.w, clamp(0.5 + D.rest.z / 0.6, 0.0, 1.0));
  if (fl.up.w < 0.5) {
    let nW = safeNormalize(o.nrm, vec3f(0.0, 1.0, 0.0));
    let nS = select(-nW, nW, dot(nW, frame.sunDir.xyz) >= 0.0);
    vis = sunShadow(w + frame.sunDir.xyz * (0.01 + 0.02 * I.posSize.w), nS);
  }
  o.light = vec2f(vis, fishCaustic(w));
  return o;
}

//
struct Light { sun: vec3f, sunRaw: vec3f, L: vec3f, shadow: f32, caus: vec3f, c: LightCtx };

fn fishLight(i: VOut, N: vec3f) -> Light {
  var l: Light;
  l.L = frame.sunDir.xyz;
  l.shadow = clamp(i.light.x, 0.0, 1.0);
  l.caus = vec3f(fishCausticFace(i.light.y, N));
  l.c = LightCtx(i.sunE, i.ambUp, i.ambDn);
  l.sunRaw = l.c.sun;
  l.sun = l.sunRaw * l.shadow;
  return l;
}

//
//
fn envRadiance(lc: LightCtx, back: vec3f, R: vec3f, tilt: f32, rough: f32, shadow: f32) -> vec3f {
  let w = 0.05 + clamp(rough, 0.0, 1.0) * 0.3;
  let lw = vec3f(0.2126, 0.7152, 0.0722);
  let sky = (lc.up + lc.sun * 0.6) / PI;
  //
  let skyN = mix(sky / max(dot(sky, lw), 1e-5), vec3f(0.40, 1.15, 1.28), 0.75);
  let lb = dot(back, lw);
  //
  var c = mix(back, skyN * lb, 0.5) * 1.7 * mix(1.0, 0.65, smoothstep(0.0, 0.6, -tilt));
  //
  let rise = smoothstep(0.13 - w - 0.05 * LK_k, 0.45 + w + 0.15 * LK_k, tilt);
  let sd = clamp(dot(R, frame.sunDir.xyz), 0.0, 1.0);
  let gain = lb * (10.0 + 4.0 * pow(sd, 4.0)) * mix(1.0, 0.7, LK_k) * mix(0.5, 1.0, shadow);
  let bright = skyN * gain;
  c = mix(c, max(bright, c), rise);
  return max(c, vec3f(0.0));
}

//
fn ggxSpec(N: vec3f, V: vec3f, L: vec3f, rough: f32, f0: f32, f90: f32) -> f32 {
  let H = safeNormalize(V + L, N);
  let nl = max(dot(N, L), 0.0);
  let nv = max(dot(N, V), 1e-3);
  let a = max(rough * rough, 0.003);
  let F = f0 + (max(f90, f0) - f0) * pow(1.0 - clamp(dot(V, H), 0.0, 1.0), 5.0);
  return dGGX(max(dot(N, H), 0.0), a) * vSmith(nv, nl, a) * F * nl;
}

//
const SKIN_F0: f32 = 0.0032;
const SKIN_F90: f32 = 0.08;

//
fn iridescence(cosT: f32, thick: f32) -> vec3f {
  //
  let s = thick * sqrt(max(1.0 - (1.0 - cosT * cosT) * 0.45, 0.0));
  let ph = s * vec3f(1.0 / 0.62, 1.0 / 0.53, 1.0 / 0.46);
  return 0.5 + 0.5 * cos(TAU * ph);
}

//
//
//
//
fn scaleField(q: vec2f) -> vec4f {
  var bestX = 1e9;
  var res = vec4f(0.0, 0.5, 0.0, 0.0);
  let ci = floor(q.x);
  for (var i = -1; i <= 1; i++) {
    let cx = ci + f32(i);
    let off = 0.5 * fract(cx * 0.5) * 2.0;
    let cy = floor(q.y - off);
    for (var j = 0; j <= 1; j++) {
      let c0 = vec2f(cx, cy + f32(j) + off);
      let c = c0 + (hash22(c0 + 11.3) - 0.5) * 0.16;
      let d = (q - c) * vec2f(1.0, 1.1);
      let r = length(d);
      if (r < 0.80 && cx < bestX) {
        bestX = cx;
        let rim = smoothstep(0.70, 0.80, r) * smoothstep(0.05, 0.5, d.x);
        res = vec4f(rim, hash12(c0 + 3.1), d.x / 0.8, d.y / 0.8);
      }
    }
  }
  return res;
}
`;

export const MATERIAL_WGSL =
  SKIN_WGSL +
  `
struct Mat {
  albedo: vec3f,     //
  silver: f32,       //
  silverF0: vec3f,   //
  rough: f32,        //
  vert: f32,         //
  irid: f32,         //
  thick: f32,        //
  trans: f32,        //
  alpha: f32,        //
  scaleAmt: f32,     //
  sheen: f32,        //
};

fn matDefault() -> Mat {
  var m: Mat;
  m.albedo = vec3f(0.5); m.silver = 0.0; m.silverF0 = vec3f(0.75); m.rough = 0.25; m.vert = 0.8;
  m.irid = 0.0; m.thick = 1.0; m.trans = 0.0; m.alpha = 1.0; m.scaleAmt = 1.0; m.sheen = 0.0;
  return m;
}

fn band(x: f32, c: f32, w: f32, soft0: f32) -> f32 { let soft = soft0 * (1.0 + 0.5 * LK_k); return 1.0 - smoothstep(w - soft, w + soft, abs(x - c)); }

//
struct BodyCoord { u: f32, h: f32, flank: f32, rest: vec3f };

//
//
fn matFusilier(b: BodyCoord, part: f32, fuv: vec2f, var_: f32) -> Mat {
  var m = matDefault();
  let yellowback = var_ > 0.8;
  let h = b.h; let u = b.u;
  //
  let back = smoothstep(0.3, 0.75, h);
  let belly = smoothstep(-0.1, -0.7, h);
  let tone = 0.8 + 0.4 * fract(var_ * 7.31);
  var pig = mix(vec3f(0.20, 0.28, 0.36), vec3f(0.36, 0.42, 0.48), belly) * tone;
  var blue = vec3f(0.03, 0.10, 0.26);
  pig = mix(pig, blue, back);
  m.silver = mix(0.93, 0.35, back);
  m.silverF0 = mix(vec3f(0.76, 0.92, 0.98), vec3f(0.30, 0.55, 0.90), back) * (0.8 + 0.2 * fract(var_ * 7.31));
  m.irid = back * 0.3;
  m.thick = 0.95;
  m.rough = 0.2;
  m.vert = 0.8;
  if (!yellowback) {
    //
    let sc = 0.42 - 0.10 * u + 0.04 * sin(u * 3.0);
    let along = smoothstep(0.06, 0.16, u);
    let stripe = band(h, sc, 0.075, 0.03) * along;
    let edge = band(h, sc, 0.13, 0.03) * along - stripe;
    pig = mix(pig, vec3f(0.04, 0.10, 0.32), clamp(edge, 0.0, 1.0) * 0.8);
    pig = mix(pig, vec3f(0.70, 0.50, 0.12), stripe);
    m.silver = mix(m.silver, 0.55, stripe);
    m.silverF0 = mix(m.silverF0, vec3f(1.0, 0.6, 0.15), stripe);
    m.irid *= 1.0 - stripe;
  } else {
    //
    //
    let edgeH = mix(0.75, -0.35, smoothstep(0.25, 1.0, u));
    let yb = smoothstep(edgeH - 0.08, edgeH + 0.08, h) * smoothstep(0.18, 0.35, u);
    pig = mix(pig, vec3f(0.52, 0.40, 0.10), yb);
    m.silver = mix(m.silver, 0.55, yb);
    m.silverF0 = mix(m.silverF0, vec3f(0.8, 0.7, 0.4), yb);
    m.irid *= 1.0 - yb;
  }
  //
  m.albedo = pig;
  if (part >= PART_CAUDAL) {
    m.scaleAmt = 0.0;
    m.silver = 0.0; m.irid = 0.0;
    m.trans = 0.4;
    if (part == PART_CAUDAL) {
      let s = abs(fuv.x * 2.0 - 1.0);
      if (!yellowback) {
        //
        let streak = band(s, 0.80, 0.08, 0.06) * smoothstep(0.15, 0.5, fuv.y);
        m.albedo = mix(vec3f(0.26, 0.32, 0.38), vec3f(0.08, 0.10, 0.14), streak);
        m.alpha = mix(0.45, 0.75, streak);
      } else {
        m.albedo = vec3f(0.52, 0.40, 0.10);
        m.alpha = 0.6;
      }
    } else if (part == PART_DORSAL) {
      m.albedo = select(vec3f(0.10, 0.16, 0.26), vec3f(0.62, 0.44, 0.10), yellowback && fuv.x > 0.4);
      m.alpha = 0.6;
    } else {
      m.albedo = select(vec3f(0.40, 0.45, 0.50), vec3f(0.14, 0.18, 0.24), part == PART_PECT); m.alpha = 0.45;
    }
  }
  return m;
}

//
fn matAnthias(b: BodyCoord, part: f32, fuv: vec2f, var_: f32, male: bool, eyeU: f32) -> Mat {
  var m = matDefault();
  let h = b.h; let u = b.u;
  var pig: vec3f;
  if (!male) {
    //
    //
    let hue = fract(var_ * 7.17);
    if (var_ < 0.6) {
      pig = mix(vec3f(0.72, 0.30, 0.09), vec3f(0.68, 0.24, 0.10), hue);
      pig = mix(pig, vec3f(0.60, 0.20, 0.08), smoothstep(0.2, 1.0, h) * 0.8);
      pig = mix(pig, vec3f(0.70, 0.42, 0.28), smoothstep(-0.3, -1.0, h) * 0.8);
    } else {
      pig = mix(vec3f(0.62, 0.28, 0.28), vec3f(0.58, 0.26, 0.34), hue);
      pig = mix(pig, vec3f(0.64, 0.40, 0.14), smoothstep(0.1, 0.8, h) * 0.8);
      pig = mix(pig, vec3f(0.66, 0.44, 0.44), smoothstep(-0.4, -1.0, h) * 0.7);
    }
    pig *= 0.8 + 0.3 * fract(var_ * 13.1);
  } else {
    //
    pig = mix(vec3f(0.42, 0.13, 0.18), vec3f(0.32, 0.11, 0.22), smoothstep(0.0, 0.8, h));
    pig = mix(pig, vec3f(0.52, 0.22, 0.26), smoothstep(-0.3, -0.9, h));
  }
  //
  let t = clamp((u - eyeU + 0.02) / 0.22, 0.0, 1.0);
  let lineH = mix(-0.12, -0.40, t);
  let inRange = smoothstep(eyeU - 0.03, eyeU + 0.0, u) * (1.0 - smoothstep(eyeU + 0.17, eyeU + 0.22, u));
  let stripe = band(h, lineH, 0.07, 0.025) * inRange;
  let core = band(h, lineH, 0.03, 0.02) * inRange;
  pig = mix(pig, vec3f(0.45, 0.30, 0.65), stripe * 0.8);
  pig = mix(pig, select(vec3f(0.75, 0.32, 0.08), vec3f(0.65, 0.25, 0.15), male), core * 0.8);
  m.albedo = pig;
  m.silver = 0.06 + 0.05 * smoothstep(0.2, -0.6, h);
  m.silverF0 = select(vec3f(0.8, 0.68, 0.58), vec3f(0.75, 0.6, 0.75), male);
  m.irid = 0.2; m.thick = 1.25;
  m.rough = 0.4; m.vert = 0.4;
  m.trans = 0.2;
  m.sheen = 1.0;
  if (male) { m.scaleAmt = 1.3; }
  if (part >= PART_CAUDAL) {
    m.scaleAmt = 0.0; m.silver = 0.0; m.trans = 0.6; m.sheen = 0.0;
    let s = abs(fuv.x * 2.0 - 1.0);
    if (!male) {
      m.albedo = mix(select(vec3f(0.70, 0.30, 0.12), vec3f(0.62, 0.28, 0.28), var_ >= 0.6), vec3f(0.70, 0.42, 0.16), fuv.y * 0.6);
      m.alpha = 0.5;
      if (part == PART_CAUDAL) { m.albedo = mix(m.albedo, vec3f(0.65, 0.20, 0.20), smoothstep(0.75, 1.0, s) * 0.6); m.alpha = 0.6; }
      if (part == PART_PECT || part == PART_PELVIC) { m.albedo = vec3f(0.75, 0.35, 0.25); m.alpha = 0.4; }
      if (part == PART_DORSAL) { m.albedo = mix(m.albedo, vec3f(0.65, 0.42, 0.6), smoothstep(0.85, 1.0, fuv.y) * 0.6); }
    } else {
      m.albedo = mix(vec3f(0.48, 0.12, 0.18), vec3f(0.60, 0.28, 0.10), fuv.y * 0.5);
      m.alpha = 0.55;
      if (part == PART_CAUDAL) { m.albedo = mix(vec3f(0.42, 0.12, 0.24), vec3f(0.58, 0.20, 0.14), smoothstep(0.7, 1.0, s)); m.alpha = 0.65; }
      if (part == PART_DORSAL) { m.albedo = mix(vec3f(0.50, 0.13, 0.15), vec3f(0.62, 0.32, 0.10), smoothstep(0.3, 0.9, fuv.y)); }
      if (part == PART_PECT) { m.albedo = mix(vec3f(0.55, 0.15, 0.16), vec3f(0.7, 0.45, 0.45), smoothstep(0.3, 0.8, fuv.y)); m.alpha = mix(0.8, 0.4, fuv.y); }
    }
  }
  return m;
}

//
fn matChromis(b: BodyCoord, part: f32, fuv: vec2f, var_: f32) -> Mat {
  var m = matDefault();
  let h = b.h;
  let back = smoothstep(0.1, 0.9, h);
  let hue = fract(var_ * 5.3);
  m.albedo = mix(mix(vec3f(0.14, 0.55, 0.32), vec3f(0.12, 0.46, 0.52), hue), vec3f(0.06, 0.26, 0.28), back);
  m.albedo = mix(m.albedo, vec3f(0.30, 0.58, 0.50), smoothstep(-0.3, -0.9, h));
  m.albedo *= 0.78 + 0.35 * fract(var_ * 11.7);
  m.silver = 0.36;
  m.silverF0 = vec3f(0.38, 0.95, 0.82);
  m.irid = 0.6; m.thick = 0.96 + var_ * 0.05;
  m.rough = 0.3; m.vert = 0.5;
  m.trans = 0.15;
  m.scaleAmt = 1.0; m.sheen = 1.2;
  let axil = 1.0 - smoothstep(0.01, 0.025, length(vec2f((b.u - 0.32) * 1.0, (h + 0.15) * 0.2)));
  m.albedo = mix(m.albedo, vec3f(0.08, 0.15, 0.15), axil * 0.35);
  if (part >= PART_CAUDAL) {
    m.scaleAmt = 0.0; m.silver = 0.0; m.trans = 0.7; m.irid = 0.0; m.sheen = 0.0;
    m.albedo = vec3f(0.22, 0.55, 0.52); m.alpha = 0.5;
    if (part == PART_PECT) { m.albedo = vec3f(0.2, 0.42, 0.42); }
    if (part == PART_CAUDAL) { m.alpha = 0.55; m.albedo = mix(m.albedo, vec3f(0.12, 0.36, 0.5), abs(fuv.x * 2.0 - 1.0) * 0.5); }
  }
  return m;
}

//
fn matJack(b: BodyCoord, part: f32, fuv: vec2f, var_: f32) -> Mat {
  var m = matDefault();
  let h = b.h; let u = b.u;
  let back = smoothstep(mix(0.3, 0.2, LK_skin), 0.8, h);
  var pig = mix(vec3f(0.26, 0.28, 0.30), vec3f(0.04, 0.07, 0.11), back);
  pig = mix(pig, vec3f(0.40, 0.41, 0.41), smoothstep(-0.2, -0.8, h));
  //
  let lat = band(h, 0.18 - 0.1 * u, 0.12, 0.1);
  m.silver = mix(0.95, 0.3, back);
  m.silverF0 = mix(vec3f(0.88, 0.94, 0.97), vec3f(0.40, 0.55, 0.72), back);
  //
  let ll = band(h, mix(0.35, 0.02, smoothstep(0.3, 0.6, u)), 0.012, 0.01) * smoothstep(0.28, 0.32, u);
  pig *= 1.0 - ll * 0.25;
  m.silverF0 = mix(m.silverF0, vec3f(0.95, 0.88, 0.7), lat * 0.25);
  m.irid = 0.25 * back + 0.1; m.thick = 1.1;
  m.rough = 0.2; m.vert = 0.6;
  //
  let spot = 1.0 - smoothstep(0.006, 0.012, length(vec2f((u - 0.272) * 1.0, (h - 0.50) * 0.17)));
  pig = mix(pig, vec3f(0.03), spot);
  m.silver *= 1.0 - spot;
  //
  let scute = smoothstep(0.62, 0.8, u) * band(h, 0.0, 0.12, 0.06);
  pig = mix(pig, vec3f(0.25, 0.26, 0.27), scute * 0.6);
  m.albedo = pig;
  m.scaleAmt = 0.35;
  if (part >= PART_CAUDAL) {
    m.scaleAmt = 0.0; m.silver = 0.0; m.trans = 0.5; m.irid = 0.0;
    let s = abs(fuv.x * 2.0 - 1.0);
    m.albedo = vec3f(0.20, 0.22, 0.22); m.alpha = 0.55;
    if (part == PART_CAUDAL) { m.albedo = mix(vec3f(0.25, 0.25, 0.22), vec3f(0.10, 0.11, 0.12), smoothstep(0.6, 1.0, s) * smoothstep(0.4, 1.0, fuv.y)); m.alpha = 0.65; }
    if (part == PART_DORSAL) {
      m.albedo = vec3f(0.18, 0.20, 0.21);
      //
      let tip = smoothstep(0.75, 0.9, fuv.y) * (1.0 - smoothstep(0.08, 0.16, fuv.x));
      m.albedo = mix(m.albedo, vec3f(0.9), tip);
    }
    if (part == PART_PECT) { m.albedo = vec3f(0.10, 0.11, 0.12); m.alpha = 0.5; }
    if (part == PART_ANAL) { m.albedo = vec3f(0.35, 0.35, 0.33); m.alpha = 0.5; }
  }
  return m;
}

//
fn matDamsel(b: BodyCoord, part: f32, fuv: vec2f, var_: f32) -> Mat {
  var m = matDefault();
  let h = b.h; let u = b.u;
  let tone = 0.75 + 0.4 * fract(var_ * 9.1);
  let yellow = var_ >= 0.5;
  if (!yellow) {
    let edge = 0.48 + 0.14 * fract(var_ * 5.7);
    let rear = smoothstep(edge, edge + 0.14, u - 0.06 * h);
    m.albedo = mix(vec3f(0.08, 0.075, 0.075), vec3f(0.4, 0.41, 0.4), rear) * tone;
    m.silver = 0.08; m.silverF0 = vec3f(0.6, 0.7, 0.9);
  } else {
    m.albedo = mix(vec3f(0.70, 0.50, 0.12), vec3f(0.58, 0.40, 0.10), smoothstep(0.2, 1.0, h)) * tone;
    m.albedo = mix(m.albedo, vec3f(0.72, 0.58, 0.28), smoothstep(-0.4, -1.0, h) * 0.6);
    m.silver = 0.05; m.silverF0 = vec3f(0.85, 0.78, 0.6);
  }
  m.rough = 0.35; m.vert = 0.4; m.trans = 0.15; m.sheen = 1.0;
  if (part >= PART_CAUDAL) {
    m.scaleAmt = 0.0; m.silver = 0.0; m.trans = 0.6; m.alpha = 0.55; m.sheen = 0.0;
    if (yellow) { m.albedo = vec3f(0.70, 0.50, 0.14); }
    if (part == PART_PECT) { m.albedo = vec3f(0.5, 0.5, 0.45); m.alpha = 0.4; }
  }
  return m;
}

//
fn matSnapper(b: BodyCoord, part: f32, fuv: vec2f, var_: f32) -> Mat {
  var m = matDefault();
  let h = b.h; let u = b.u;
  let yel = vec3f(0.72, 0.50, 0.10) * mix(0.85 + 0.2 * var_, 0.91 + 0.1 * var_, LK_tame);
  var pig = mix(vec3f(0.45, 0.45, 0.42), yel, smoothstep(-0.6, -0.4, h));
  let q = (h + 0.15) / 0.27;
  let f = abs(fract(q) - 0.5) * 2.0;
  let zone = smoothstep(-0.2 - 0.15 * LK_k, -0.2 + 0.1 * LK_k + 1e-3, h) * (1.0 - smoothstep(0.9 - 0.2 * LK_k, 0.9 + 1e-3, h)) * smoothstep(0.04, 0.12, u);
  pig = mix(pig, vec3f(0.04, 0.05, 0.08), (1.0 - smoothstep(0.3 - 0.15 * LK_k, 0.45 + 0.15 * LK_k, f)) * zone * (1.0 - 0.3 * LK_k));
  pig = mix(pig, vec3f(0.15, 0.45, 0.95), (1.0 - smoothstep(0.18 - 0.1 * LK_k, 0.3 + 0.1 * LK_k, f)) * zone * (1.0 - 0.25 * LK_k));
  m.albedo = pig;
  m.silver = 0.1; m.silverF0 = vec3f(0.85, 0.78, 0.6); m.rough = 0.3; m.vert = 0.6; m.trans = 0.15; m.sheen = 1.0 - 0.3 * LK_tame;
  if (part >= PART_CAUDAL) {
    m.scaleAmt = 0.0; m.silver = 0.0; m.trans = 0.6; m.alpha = 0.6; m.sheen = 0.0;
    m.albedo = yel;
    if (part == PART_ANAL || part == PART_PELVIC) { m.albedo = vec3f(0.6, 0.58, 0.5); }
  }
  return m;
}

//
fn matWrasse(b: BodyCoord, part: f32, fuv: vec2f, var_: f32) -> Mat {
  var m = matDefault();
  let h = b.h; let u = b.u;
  let rear = smoothstep(0.3, 0.8, u);
  var pig = mix(vec3f(0.85, 0.85, 0.75), vec3f(0.15, 0.45, 1.0), rear);
  pig = mix(pig, vec3f(0.9, 0.9, 0.85), smoothstep(-0.4, -0.9, h) * (1.0 - rear));
  //
  let w = mix(0.10, 0.55, smoothstep(0.2, 1.0, u));
  let stripe = band(h, 0.05, w, 0.04);
  pig = mix(pig, vec3f(0.02, 0.02, 0.04), stripe);
  m.albedo = pig;
  m.silver = 0.2 * (1.0 - stripe); m.silverF0 = vec3f(0.6, 0.75, 1.0); m.irid = 0.5 * rear; m.thick = 0.95;
  m.rough = 0.3; m.vert = 0.4; m.sheen = 0.8;
  if (part >= PART_CAUDAL) {
    m.sheen = 0.0; m.scaleAmt = 0.0; m.silver = 0.05; m.trans = 0.6;
    m.albedo = vec3f(0.2, 0.45, 1.0); m.alpha = 0.6;
    if (part == PART_CAUDAL) { let s = abs(fuv.x * 2.0 - 1.0); m.albedo = mix(vec3f(0.02, 0.02, 0.05), vec3f(0.2, 0.5, 1.0), smoothstep(0.55, 0.8, s)); m.alpha = 0.85; }
    if (part == PART_PECT) { m.albedo = vec3f(0.7, 0.8, 0.9); m.alpha = 0.35; }
  }
  return m;
}
`;

export const FRAG_WGSL = `
fn speciesMat(sp: u32, b: BodyCoord, part: f32, fuv: vec2f, var_: f32) -> Mat {
  switch sp {
    case 0u: { return matFusilier(b, part, fuv, var_); }
    case 1u: { return matAnthias(b, part, fuv, var_, false, 0.12); }
    case 2u: { return matAnthias(b, part, fuv, var_, true, 0.12); }
    case 3u: { return matChromis(b, part, fuv, var_); }
    case 4u: { return matJack(b, part, fuv, var_); }
    case 6u: { return matDamsel(b, part, fuv, var_); }
    case 7u: { return matSnapper(b, part, fuv, var_); }
    default: { return matWrasse(b, part, fuv, var_); }
  }
}

//
//
fn scaleCount(sp: u32) -> f32 {
  switch sp {
    case 0u: { return 60.0; }
    case 1u, 2u: { return 32.0; }
    case 3u, 6u: { return 26.0; }
    case 4u: { return 90.0; }
    default: { return 36.0; }
  }
}

struct Shaded { col: vec3f, alpha: f32 };

fn irisColor(sp: u32, var_: f32) -> vec3f {
  switch sp {
    case 0u: { return vec3f(0.50, 0.52, 0.50); }
    case 1u: { return vec3f(0.75, 0.55, 0.35); }
    case 2u: { return vec3f(0.65, 0.50, 0.55); }
    case 3u: { return vec3f(0.60, 0.70, 0.65); }
    case 4u: { return vec3f(0.78, 0.76, 0.70); }
    case 5u: { return vec3f(0.70, 0.70, 0.75); }
    case 6u: { return select(vec3f(0.40, 0.40, 0.42), vec3f(0.75, 0.65, 0.40), var_ >= 0.5); }
    default: { return vec3f(0.75, 0.65, 0.35); }
  }
}

//
fn sanitize(iIn: VOut) -> VOut {
  var i = iIn;
  let part = round(iIn.ext.x);
  i.ext = vec4f(part, clamp(iIn.ext.y, 0.0, 1.0), clamp(round(iIn.ext.z), -1.0, 1.0), clamp(iIn.ext.w, -1.0, 1.0));
  if (part == PART_EYE) {
    i.uv = clamp(iIn.uv, vec2f(-1.0), vec2f(1.0));
    i.col = clamp(iIn.col, vec4f(-1.0), vec4f(1.0));
  } else if (part == PART_BODY) {
    i.uv = clamp(iIn.uv, vec2f(0.0), vec2f(1.0));
    i.col = vec4f(clamp(iIn.col.xy, vec2f(-1.0), vec2f(1.0)), 0.0, 1.0);
  } else {
    i.uv = clamp(iIn.uv, vec2f(0.0), vec2f(1.0));
    i.col = vec4f(max(iIn.col.x, 0.0), clamp(iIn.col.yzw, vec3f(0.0), vec3f(1.0)));
  }
  i.nrm = safeNormalize(iIn.nrm, vec3f(0.0, 1.0, 0.0));
  i.side = safeNormalize(iIn.side, vec3f(1.0, 0.0, 0.0));
  i.fwd = safeNormalize(iIn.fwd, vec3f(0.0, 0.0, 1.0));
  return i;
}

fn shadeFish(iIn: VOut, front: bool) -> Shaded {
  //
  let dUv = fwidth(iIn.uv);
  let dRay = fwidth(iIn.col.x);
  //
  let nDx = dpdx(iIn.nrm); let nDy = dpdy(iIn.nrm);
  let nVar = min(2.0 * (dot(nDx, nDx) + dot(nDy, nDy)), 0.3);
  let nvRaw = dot(safeNormalize(iIn.nrm, vec3f(0.0, 1.0, 0.0)), safeNormalize(frame.camPos.xyz - iIn.wpos, vec3f(0.0, 0.0, 1.0)));
  let dNv = fwidth(nvRaw);
  let i = sanitize(iIn);
  let I = insts[i.inst];
  let sp = u32(I.misc.x);
  let si = species[sp];
  let part = i.ext.x;
  let V = safeNormalize(frame.camPos.xyz - i.wpos, vec3f(0.0, 0.0, 1.0));
  var N = i.nrm;
  if (!front) { N = -N; }
  //
  let flag = floor((I.anim2.z + 0.5) / 2.0);
  let lift = min(flag, 1.0);
  let var_ = I.anim2.z - 2.0 * flag;

  //
  if (part == PART_EYE) {
    let r = length(i.uv);
    let lt = fishLight(i, N);
    //
    let pupilR = 0.46 + 0.04 * var_;
    let aa = clamp(max(dUv.x, dUv.y), 0.02, 0.3);
    //
    let fwdN = select(1.0, -1.0, i.ext.z > 0.0);
    let rr = length(vec2f(i.uv.x * (1.0 - 0.08 * max(i.uv.x * fwdN, 0.0) / max(r, 1e-3)), i.uv.y));
    let pupil = (1.0 - 0.25 * LK_k) * (1.0 - smoothstep(pupilR - aa - 0.05 * LK_k, pupilR + aa + 0.05 * LK_k, rr));

    var iris = irisColor(sp, var_) * mix(1.0, select(0.7, 0.55, sp == 4u), LK_k);
    //
    let ang = atan2(i.uv.y, i.uv.x);
    let fib = 0.92 + 0.08 * sin(ang * 23.0 + sin(ang * 5.0) * 2.0) * sin(ang * 9.0 + r * 8.0);
    let limbus = smoothstep(0.66, 0.84, r);
    //
    let ring = exp(-sq((r - pupilR - 0.04) / 0.04));
    iris *= fib * (1.0 - 0.65 * limbus) * (0.85 + 0.45 * ring) * (1.0 - 0.4 * smoothstep(0.0, 0.6, i.uv.y));
    iris = clamp(iris, vec3f(0.0), vec3f(1.0));
    let R = reflect(-V, N);
    let env = envRadiance(lt.c, i.back, R, R.y + V.y, 0.1, lt.shadow);
    var c = (1.0 - pupil) * iris * ((lt.sun * lt.caus * max(dot(N, lt.L), 0.0) + ctxAmb(lt.c, N)) / PI * 0.7 + env * 0.6);
    c += vec3f(0.004, 0.006, 0.008) * pupil;
    //
    let F = 0.012 + (0.3 - 0.012) * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
    c += env * F + ggxSpec(N, V, lt.L, 0.08, 0.012, 0.3) * lt.sun * lt.caus;
    c = mix(c, i.back * 0.8, 0.2 * LK_k);
    return Shaded(clamp(c, vec3f(0.0), vec3f(64.0)), 1.0);
  }

  //
  var b: BodyCoord;
  b.u = i.uv.x; b.h = i.col.y; b.flank = abs(i.col.x); b.rest = i.rest;
  var fuv = i.uv;
  if (part >= PART_CAUDAL) {
    //
    b.u = clamp((0.5 - i.rest.z) / si.swim2.w, 0.0, 1.2);
    b.h = clamp(i.rest.y / max(si.shape.x, 0.001), -1.0, 1.0);
    b.flank = 0.0;
  }
  var m = speciesMat(sp, b, part, fuv, var_);
  //
  if (I.misc.w > 0.5 && i.shell == 0u) {
    let e = mix(i.ambDn, i.ambUp, N.y * 0.5 + 0.5) + i.sunE * (i.light.x * max(dot(N, frame.sunDir.xyz), 0.0));
    return Shaded(m.albedo * e / PI, 1.0);
  }

  //
  var tilt = vec3f(0.0);
  var glintK = 1.0;
  let sideV = i.side;
  let fwdV = i.fwd;
  let pxLen = max(I.misc.z, 1.0);
  if (part == PART_BODY) {
    let n = scaleCount(sp);
    //
    let around = i.uv.y * TAU * si.shape.x * 0.75;
    let q = vec2f(b.u * si.swim2.w * n, around * n * 1.1);
    let fw = max(length(dUv * vec2f(si.swim2.w * n, TAU * si.shape.x * 0.75 * n * 1.1)), 0.0001);
    let vis = mix(1.0, 0.7, LK_k) * (1.0 - smoothstep(mix(0.4, 0.3, LK_k), mix(0.9, 0.7, LK_k), fw)) * m.scaleAmt;
    //
    let headMask = smoothstep(si.eye.w - 0.02, si.eye.w + 0.06, b.u);
    if (vis * headMask > 0.01) {
      let sf = scaleField(q);
      let k = vis * headMask;
      //
      let rt = (sf.y - 0.5) * 0.1;
      let up = safeNormalize(cross(sideV, fwdV), vec3f(0.0, 1.0, 0.0));
      tilt = (-fwdV * (0.06 + rt * 0.6) + up * (sf.w * 0.08 + (hash12(vec2f(sf.y * 91.0, 1.7)) - 0.5) * 0.08)) * k;
      m.albedo *= 1.0 - sf.x * 0.16 * k;
      m.albedo *= 1.0 + ((sf.y - 0.5) * 0.06 + sf.z * 0.06) * k;
      m.silver *= 1.0 - sf.x * 0.15 * k;
      m.rough += sf.x * 0.06 * k;
      glintK = 1.0 + ((sf.y - 0.5) * 0.8 - sf.x * 0.5) * k;
    }
    m.rough = mix(m.rough, max(m.rough, 0.32), (1.0 - min(vis / mix(1.0, 0.7, LK_k), 1.0)) * 0.5 * step(0.01, m.scaleAmt));
  }

  //
  if (part >= PART_CAUDAL) {
    //
    let bundle = exp2(clamp(floor(log2(max(dRay, 1e-3) / 0.2)), 0.0, 1.0));
    let rc = i.col.x / bundle;
    let fwr = dRay / bundle;
    let fr = abs(fract(rc) - 0.5) * 2.0;  //
    let rayVis = 1.0 - smoothstep(0.2, 0.45, fwr);
    let ray = (1.0 - smoothstep(0.05, 0.3 + fwr, fr)) * rayVis * (1.0 - 0.6 * i.uv.y);
    //
    let paired = part == PART_PECT || part == PART_PELVIC;
    let base = clamp(m.alpha * 1.15 + 0.1, 0.5, 0.75);
    m.alpha = base * mix(1.0, 0.45, smoothstep(0.0, 1.0, i.uv.y)) * mix(1.0, mix(0.88, 1.25, ray), rayVis);
    //
    m.alpha += 0.06 * smoothstep(0.8, 0.97, i.uv.y) * (1.0 - smoothstep(50.0, 120.0, pxLen));
    m.albedo = mix(m.albedo, vec3f(dot(m.albedo, FISH_LW)) * 1.15 + 0.05, 0.25 * smoothstep(0.1, 0.9, i.uv.y));
    m.albedo *= mix(1.0, 0.92 + 0.3 * ray, rayVis);
    //
    let fe = clamp(dUv, vec2f(1e-4), vec2f(0.4));
    let edgeU = min(i.uv.x, 1.0 - i.uv.x);
    m.alpha = min(m.alpha, 0.92) * (1.0 - 0.3 * LK_k * smoothstep(0.4, 1.0, i.uv.y) * smoothstep(20.0, 60.0, pxLen));
    //
    if (sp == 0u || sp == 4u) { m.alpha *= mix(1.0, mix(0.95, 0.65, smoothstep(0.1, 0.9, i.uv.y)) * mix(1.0, 0.85 + 0.4 * ray, rayVis), LK_skin * smoothstep(50.0, 115.0, pxLen)); m.trans = mix(m.trans, max(m.trans, 0.7), LK_skin); }
    m.alpha *= clamp((1.0 - i.uv.y) / max(fe.y * (1.0 + LK_k), 0.08 * LK_k) + 0.1, 0.0, 1.0) * mix(1.0, clamp(edgeU / fe.x + 0.1, 0.0, 1.0), smoothstep(0.0, 0.3, i.uv.y));
    if (paired) {
      m.alpha *= mix(0.3, 1.0, smoothstep(0.0, 0.3, edgeU)) * (1.0 - 0.25 * smoothstep(0.5, 1.0, i.uv.y)) * 0.8;
    }
  }

  m.albedo = clamp(m.albedo, vec3f(0.0), vec3f(1.0));
  //
  let warmA = clamp((m.albedo.r - min(m.albedo.g, m.albedo.b)) * 3.0, 0.0, 1.0);
  let greyA = dot(m.albedo, FISH_LW);
  let farW = smoothstep(2.5, 8.0, distance(frame.camPos.xyz, I.posSize.xyz));
  let keepW = mix(0.75, mix(0.5, 0.62, lift), farW) * mix(1.0, mix(select(0.98, 1.05, sp == 0u), select(select(0.93, 1.0, sp == 7u), 1.12, sp == 0u), farW), LK_k);
  m.albedo = mix(m.albedo, mix(vec3f(greyA), m.albedo, keepW) * mix(0.78, 0.88, lift), warmA);
  m.albedo = mix(m.albedo, vec3f(dot(m.albedo, FISH_LW)), LK_k * (0.02 + 0.05 * farW) * select(select(1.0, 0.4, sp == 7u), 0.0, sp == 0u));
  m.silver = clamp(m.silver, 0.0, 1.0);
  m.silverF0 = clamp(m.silverF0, vec3f(0.0), vec3f(1.0));
  m.rough = clamp(m.rough, 0.05, 1.0);
  m.vert = clamp(m.vert, 0.0, 1.0);
  m.irid = clamp(m.irid, 0.0, 1.0);
  m.trans = clamp(m.trans, 0.0, 1.0);
  m.alpha = clamp(m.alpha, 0.0, 1.0);

  let lt = fishLight(i, N);
  //
  var skin = 0.0; var grain = vec4f(0.0);
  let upB = safeNormalize(cross(fwdV, sideV), vec3f(0.0, 1.0, 0.0));
  let closeK = LK_skin * select(0.0, 1.0, sp == 0u || sp == 4u) * smoothstep(select(50.0, 35.0, sp == 4u), select(115.0, 78.0, sp == 4u), pxLen);
  if (closeK > 0.0 && part == PART_BODY) {
    skin = closeK;
    grain = skinGrain(vec2f(0.5 - i.rest.z, i.rest.y), fract(I.anim2.w * 5.3), 1080.0 / (pxLen * frame.resolution.y), 1.0);
    grain = vec4f(grain.xyz * mix(0.5, 1.0, smoothstep(si.eye.w - 0.06, si.eye.w + 0.06, b.u)), grain.w);
    tilt += (-fwdV * grain.x + upB * grain.y) * (0.02 * skin);
    m.albedo *= 1.0 + 0.06 * grain.z * skin;
    m.rough = mix(m.rough, clamp(0.42 + 0.08 * grain.z + 0.08 * grain.w, 0.3, 0.6), skin);
  }
  let Ns = safeNormalize(N + tilt, N);

  //
  let nlRaw = dot(Ns, lt.L);
  let wrap = 0.2;
  let diffNL = max((nlRaw + wrap) / ((1.0 + wrap) * (1.0 + wrap)), 0.0);
  let rSun = m.albedo * lt.sun;
  //
  //
  let bodyUp = safeNormalize(cross(fwdV, sideV), vec3f(0.0, 1.0, 0.0));
  let isFin = part >= PART_CAUDAL;
  //
  let upN = Ns.y * 0.8 + b.h * 0.45 * bodyUp.y;
  //
  let nearK = smoothstep(40.0, 120.0, pxLen) * LK_k;
  let form = select(mix(mix(0.38 - 0.06 * LK_k, 0.48, nearK), mix(1.35 + 0.08 * LK_k, 1.3, nearK), smoothstep(-0.75, 0.7, upN)), 0.95, isFin);
  let formSun = select(1.0, 0.5, isFin);
  let amb = ctxAmb(lt.c, Ns);
  //
  let fill = lt.sunRaw * (0.08 * (1.0 - m.silver) * clamp(nlRaw * 0.6 + 0.55, 0.0, 1.0) * mix(0.4, 1.0, lt.shadow));
  //
  let resident = select(1.0, 0.0, sp == 0u || sp == 4u);
  let shelter = mix(1.0, mix(0.7, 1.0, lt.shadow), resident);
  var col = (rSun * lt.caus * diffNL * formSun + m.albedo * (amb * form * shelter + fill)) / PI;

  //
  if (m.trans > 0.0) {
    let back = max(-nlRaw, 0.0);
    let fwdS = pow(max(dot(V, -lt.L), 0.0), 3.0);
    let thru = select(0.04, 0.15, isFin) + 0.4 * back;
    col += m.trans * (rSun * (thru + fwdS * 0.5) * mix(lt.caus, vec3f(1.0), 0.5) + m.albedo * ctxAmb(lt.c, -Ns) * select(0.3, 0.45, isFin) * shelter) / PI;
  }

  //
  //
  if (m.sheen > 0.0) {
    let Rs = reflect(-V, Ns);
    let lobe = smoothstep(-0.1, 0.6, Rs.y + 0.35 * b.h) * exp(-sq((b.h - 0.3) / 0.4));
    let H = safeNormalize(V + lt.L, Ns);
    let spot = pow(max(dot(Ns, H), 0.0), 10.0) * lt.shadow;
    let tint = mix(vec3f(1.0), m.albedo / max(max(m.albedo.r, max(m.albedo.g, m.albedo.b)), 0.05), 0.4);
    let rim = 1.0 - clamp(dot(Ns, V), 0.0, 1.0);
    col += tint * (mix(1.0, 0.35, LK_k) * m.sheen * max(glintK, 0.0) * shelter * shelter) * (lt.c.up * (0.16 * lobe + 0.04 * rim * rim) + lt.sunRaw * lt.caus * (0.15 * spot)) / PI;
  }

  //
  if (m.silver > 0.001) {
    //
    let sgn = select(-1.0, 1.0, dot(N, sideV) >= 0.0);
    let Nv = sideV * sgn;
    let flankW = smoothstep(0.05, 0.4, abs(dot(N, sideV)));
    //
    //
    let haze = smoothstep(7.0, 16.0, distance(frame.camPos.xyz, I.posSize.xyz)) * (1.0 - resident);
    let own = (fract(I.anim2.w * 7.13) - 0.5) * mix(mix(0.22, 0.12, haze), mix(0.16, 0.1, haze), LK_k);
    var Np = safeNormalize(mix(Ns, Nv, m.vert * flankW) + tilt * 1.1 + vec3f(0.0, own, 0.0), Ns);
    if (dot(Np, V) < 0.02) { Np = safeNormalize(Np + V * (0.02 - dot(Np, V)), V); }
    let cosT = clamp(dot(Np, V), 0.0, 1.0);
    var F0 = m.silverF0;
    if (m.irid > 0.0) {
      let ir = iridescence(cosT, m.thick + (var_ - 0.5) * 0.05);
      F0 = clamp(mix(F0, F0 * (0.35 + 1.3 * ir), m.irid), vec3f(0.0), vec3f(1.0));
    }
    //
    //
    let F = F0 * mix(0.7, 1.0, smoothstep(0.35, 0.85, cosT));
    let R = reflect(-V, Np);
    //
    let climb = (R.y + V.y) * mix(0.8, 1.0, m.vert) * mix(1.0, 0.7, haze);
    var env = envRadiance(lt.c, i.back, R, climb, sqrt(sqrt(sq(m.rough * m.rough) + nVar)), lt.shadow);
    //
    //
    let silv = smoothstep(0.3, 0.7, m.silver) * select(0.0, 1.0, part == PART_BODY);
    let sunAz = safeNormalize(vec3f(lt.L.x, 0.0, lt.L.z), vec3f(1.0, 0.0, 0.0));
    let face = dot(Nv, sunAz);
    let shoulder = exp(-sq((b.h - 0.12) / 0.42));
    //
    //
    let along = 0.5 + 0.55 * smoothstep(0.0, 0.22, b.u) * (1.0 - 0.75 * smoothstep(0.5, 0.95, b.u));
    //
    let curveN = safeNormalize(mix(Ns, Nv, 0.3), Ns);
    let glintPos = (fract(I.anim2.w * 3.71) - 0.5) * 0.5 + 1.2 * (dot(Nv, V) - 0.75);
    let slide = exp(-sq(((b.u - 0.4) * 0.9 - glintPos) / 0.22));
    var rounding = (0.68 + 0.12 * LK_k + (0.9 - 0.25 * LK_k) * shoulder) * along * (1.0 + 0.3 * face) * (0.85 + 0.8 * slide);
    rounding *= 0.85 + 0.3 * smoothstep(-0.2, 0.3, curveN.y);
    rounding = mix(rounding, 1.1, 0.25 * nearK);
    if (sp == 4u) {
      //
      //
      let Hm = safeNormalize(V + safeNormalize(lt.L + vec3f(0.0, 0.3, 0.0), lt.L), Ns);
      let curve = safeNormalize(mix(Ns, Nv, 0.35), Ns);
      let sweep = exp(-sq((dot(curve, fwdV) - dot(Hm, fwdV) * 0.25) / 0.2));
      let horizon = smoothstep(-0.6, 0.3, b.h + 0.4 * (R.y + V.y));
      let turn = 0.95 + 0.45 * smoothstep(-0.6, 0.8, face + 2.0 * climb);
      rounding = mix(0.6 + 0.1 * LK_k, 1.7 - 0.25 * LK_k, horizon) * along * turn * (1.0 + (0.9 - 0.35 * LK_k) * sweep * (0.4 + 0.6 * horizon));
      //
      rounding = rounding / (1.0 + 0.15 * rounding);
    }
    env *= mix(1.0, rounding, silv);
    //
    env *= mix(vec3f(1.0), lt.caus, 0.35 * smoothstep(0.3, 0.9, R.y) * lt.shadow);
    let a = sqrt(sq(m.rough * m.rough + 0.02) + nVar);
    var specW = min(ggxSpec(Np, V, lt.L, sqrt(a), 1.0, 1.0), 80.0);
    if (skin > 0.0) {
      //
      let Nm = safeNormalize(mix(N, Nv, 0.4 * flankW) + upB * (0.26 * b.h + own * 0.5) + fwdV * ((0.4 - b.u) * 0.3) + tilt * 0.6, N);
      let T = safeNormalize(fwdV - Nm * dot(fwdV, Nm), fwdV);
      let B = cross(Nm, T);
      let Rm = reflect(-V, Nm);
      let e = Rm.y + 0.8 * V.y + 0.06 + 0.06 * face;
      let wdt = m.rough;
      let spr = 0.12 + 0.5 * a;
      var envM = 0.5 * waterField(lt.c, i.back, e, wdt, lt.shadow) + 0.25 * (waterField(lt.c, i.back, e + spr, wdt, lt.shadow) + waterField(lt.c, i.back, e - spr, wdt, lt.shadow));
      //
      let grad = mix(0.7, 1.3, smoothstep(-0.7, 0.35, b.h + 0.3 * clamp(Rm.y + V.y, -0.6, 0.6)));
      let Hb = safeNormalize(V + safeNormalize(lt.L + Nv * 0.8, lt.L), Nm);
      let broad = exp(-sq((dot(Nm, fwdV) - dot(Hb, fwdV)) / 0.3)) * exp(-sq((b.h - 0.15) / 0.4));
      envM *= 2.2 * grad * (1.0 + 0.35 * broad * lt.shadow) * (1.0 + 0.08 * grain.z) * mix(1.0, glintK, 0.15);
      env = mix(env, envM, select(0.7, 0.9, sp == 4u) * skin);
      specW = mix(specW, min(anisoGGX(Nm, T, B, V, lt.L, max(0.75 * a, 0.12), max(1.4 * a, 0.2)), 8.0), skin);
    }
    //
    let rEff = sqrt(a);
    let Ess = ggxDirAlbedo(cosT, rEff);
    let ms = 1.0 + F0 * (1.0 / max(Ess, 0.2) - 1.0);
    let lw = vec3f(0.2126, 0.7152, 0.0722);
    //
    let refl = min(F * Ess * ms, vec3f(1.0));
    let flash = max(smoothstep(0.12, 0.55, climb), 0.5 * skin);
    var glint = vec3f(0.0);
    if (flash > 0.0) { glint = F * lt.sun * ms * specW * lt.caus * flash; }
    let cap = dot(i.back, lw) * 5.0 + 0.01;
    var mirror = env * refl * shelter;
    mirror += glint / (1.0 + dot(glint, lw) / (cap * (1.0 - 0.5 * skin)));
    //
    let lb = dot(i.back, lw) + 0.002;
    let knee = lb * mix(mix(6.5, 4.2, LK_k), 2.0, haze) * (1.0 - select(0.5, 0.25, sp == 4u) * skin);
    mirror *= mix(1.0, 0.8, haze);
    //
    let ex = max(dot(mirror, lw) - lb, 0.0);
    let keep = ex / (1.0 + ex / knee);
    if (ex > 0.0) { mirror *= (lb + keep) / (lb + ex); }
    //
    col = col * (1.0 - m.silver * F) + mirror * m.silver;
  }
  if (flag > 1.5) { col *= vec3f(0.62, 0.45, 0.25); } else if (lift > 0.0 && part == PART_BODY) {
    //
    let lk = 1.0 - select(select(0.0, 0.6 * skin, sp == 0u || sp == 4u), LK_tame * (1.0 - smoothstep(3.5, 8.0, distance(frame.camPos.xyz, I.posSize.xyz))), sp == 7u);
    col = col * mix(1.0, mix(1.15, 1.25, m.silver), lk) + mix(m.albedo, m.silverF0, m.silver) * ctxAmb(lt.c, vec3f(0.0, 1.0, 0.0)) / PI * 0.06 * lk;
  }
  // mucus coat over the skin: faint dielectric sheen
  {
    let nvS = clamp(dot(Ns, V), 0.0, 1.0);
    let Fd = SKIN_F0 + (SKIN_F90 - SKIN_F0) * pow(1.0 - nvS, 5.0);
    let coat = (1.0 - m.silver) * select(1.0, 0.5, part >= PART_CAUDAL) * (1.0 - 0.5 * LK_k) * (1.0 - 0.5 * skin);
    if (coat > 0.01) {
      col += coat * (ctxAmb(lt.c, reflect(-V, Ns)) / PI * Fd + ggxSpec(Ns, V, lt.L, 0.3, SKIN_F0, SKIN_F90) * lt.sun * lt.caus);
    }
  }

  //
  if (part == PART_BODY) {
    let gu = si.eye.w + 0.035 * (1.0 - b.h * b.h) - 0.02 * b.h;
    let gsl = (b.u - gu - 0.004) ;
    let gw = max(0.0045, dUv.x * 1.2);
    let slit = exp(-gsl * gsl / (gw * gw)) * smoothstep(0.5, 0.1, b.h) * smoothstep(-0.85, -0.45, b.h);
    let pre = exp(-(gsl + 0.02) * (gsl + 0.02) / 0.0004) * 0.05;
    col *= (1.0 - slit * (0.3 + 0.1 * skin) * smoothstep(0.3, 0.7, b.flank)) * (1.0 + pre);
    //
    let mh = -0.05 - 1.6 * b.u;
    let mw = max(0.025, dUv.y * 6.0);
    let mouth = exp(-sq((b.h - mh) / mw)) * (1.0 - smoothstep(0.05, 0.09, b.u)) * smoothstep(0.0, 0.01, b.u);
    col *= 1.0 - mouth * 0.35;
    //
    //
    let small = 1.0 - smoothstep(70.0, 110.0, pxLen);
    let show = small * smoothstep(mix(11.0, 22.0, LK_k), mix(20.0, 45.0, LK_k), pxLen) * mix(1.0, 0.75, LK_k);
    if (show > 0.0) {
      let px = 1.0 / pxLen;
      let er = max(si.pelvic.w, min(mix(1.4, 1.1, LK_k) * px, si.pelvic.w * mix(1.4, 1.2, LK_k)));
      let d = length(i.rest.zy - si.eye.zy);
      let w = 0.6 * px;
      let side = smoothstep(0.2, 0.5, b.flank) * show;
      let outer = (1.0 - smoothstep(er - w, er + w, d)) * side;
      let inner = (1.0 - smoothstep(er * 0.6 - w, er * 0.6 + w, d)) * side;
      let irisC = irisColor(sp, var_) * (amb * form + lt.sun * diffNL) / PI * 0.9;
      col = mix(col, irisC, outer * 0.5);
      col = mix(col, amb * 0.03, inner * 0.8);
    }
  }

  //
  if (part == PART_BODY && i.shell == 1u) {
    m.alpha = clamp(nvRaw / max(dNv * (1.4 + 0.4 * LK_k), 0.05 + 0.03 * LK_k), 0.0, 1.0);
  }

  // soften hard silhouettes into the water
  if (!isFin) { col = mix(col, i.back, select(select(0.15, 0.1, resident < 0.5), 0.05, sp == 0u) * LK_k * mix(0.5, 1.0, smoothstep(15.0, 60.0, pxLen)) * (1.0 - smoothstep(0.0, max(0.35, min(dNv * 1.5, 0.6)), abs(nvRaw)))); }

  //
  let fls = fishLights[i.inst].gain.w;
  if (fls > 0.01 && !isFin) {
    col *= 0.95 + fls * (0.35 - 0.2 * skin) * exp(-sq((b.u - 0.4 - 0.1 * sin(I.anim.x)) / 0.22)) * exp(-sq(b.h / 0.6));
  } else if (isFin) { col *= 1.0 - 0.3 * fls; }

  var out: Shaded;
  out.col = clamp(col, vec3f(0.0), vec3f(64.0));
  out.alpha = m.alpha;
  return out;
}

@fragment fn fsOpaque(i: VOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let s = shadeFish(i, front);
  let fl = fishLights[i.inst];
  return vec4f(applyMedium(lkApply(s.col, fl.gain, fl.veil, i.back), i.wpos), 1.0);
}

@fragment fn fsFin(i: VOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let s = shadeFish(i, front);
  if (i.ext.x < 1.5 && !front) { discard; }
  let fl = fishLights[i.inst];
  let c = applyMediumForward(lkApply(s.col, fl.gain, fl.veil, i.back), i.wpos);
  return vec4f(c * s.alpha, s.alpha);
}
`;
