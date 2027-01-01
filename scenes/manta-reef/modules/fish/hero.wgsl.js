export const HERO_MAT_WGSL = `
struct HeroMat { alb: vec3f, alpha: f32, gloss: f32, refl: vec3f, scales: f32, relief: f32, edgeCol: vec3f, edgeK: f32 };

//
fn hin(d: f32, w: f32) -> f32 { return 1.0 - smoothstep(-w, w, d); }
//
fn hstripes(x: f32, duty: f32, px: f32) -> f32 {
  let w = clamp(px, 0.02, 0.5) * 0.75;
  let s = 1.0 - smoothstep(duty * 0.5 - w, duty * 0.5 + w, abs(fract(x) - 0.5));
  return mix(s, duty, smoothstep(0.25, 0.8, px));
}

var<private> lookForm: f32 = 0.0;
var<private> heroDx: vec3f = vec3f(0.0);
var<private> heroDy: vec3f = vec3f(0.0);
//
fn pulseInt(x: f32, a: f32) -> f32 { return floor(x) * a + min(fract(x), a); }
//
fn boxStripes(x: f32, a: f32, w: f32) -> f32 {
  let hw = 0.5 * max(w, 0.02);
  let f = fract(x);
  return (pulseInt(f + hw, a) - pulseInt(f - hw, a)) / (2.0 * hw);
}
fn heroMat(sp: u32, q: vec2f, b: BodyCoord, part: f32, fuv: vec2f, vr: f32, px: f32) -> HeroMat {
  var m: HeroMat;
  m.alpha = 1.0; m.gloss = 0.5; m.refl = vec3f(0.8, 0.9, 1.0); m.scales = 40.0; m.relief = 1.0; m.edgeCol = vec3f(0.0); m.edgeK = 0.0;
  let tiny = smoothstep(0.006, 0.018, px);
  let w = select(max(px * 0.8 + min(px, 0.012) * LK_k * (0.8 - 0.4 * tiny), 0.004 + 0.008 * LK_k), max(px * 0.8, 0.004), sp == 9u);   //
  let fin = part >= PART_CAUDAL;
  let paired = part == PART_PECT || part == PART_PELVIC;
  let median = part == PART_DORSAL || part == PART_ANAL;
  let s = abs(fuv.x * 2.0 - 1.0);
  let j1 = fract(vr * 7.13 + 0.31); let j2 = fract(vr * 3.71 + 0.77);
  let nz = (vnoise2(q * 9.0 + vr * 31.0) - 0.5) * (1.0 + 0.6 * LK_k);
  let mott = fbm2(q * vec2f(14.0, 16.0) + vr * 17.0, 2) - 0.5;
  var c = vec3f(0.5);
  if (sp == 8u) {
    //
    let dusky = smoothstep(0.42, 0.8, q.x) + 0.3 * j2;
    c = mix(mix(vec3f(0.27, 0.27, 0.24), vec3f(0.36, 0.34, 0.28), j2), vec3f(0.14, 0.135, 0.12), clamp(dusky, 0.0, 1.0));
    c = mix(c, c * 0.6, select(smoothstep(0.3, 1.0, b.h), 0.0, fin));
    let x = q.x - 0.10 * q.y + nz * 0.02;
    let bar1 = hin(abs(x - 0.105) - 0.036, w + 0.01);
    let bar2 = hin(abs(x - 0.25 - 0.05 * j2) - (0.9 + 0.4 * j1) * mix(0.025, 0.05, smoothstep(0.3, -0.3, q.y)), w + 0.025);
    let bar3 = hin(abs(x - 0.55) - 0.07, 0.06);
    c *= 1.0 - 0.35 * bar3;
    let bar = max(bar1 * 0.92, bar2 * (0.6 + 0.3 * j1));
    let dark = vec3f(0.035, 0.033, 0.03) * (1.0 + LK_k * (0.3 - 0.15 * tiny));
    c = mix(c, dark, bar);
    //
    let blot = hin(length((q - vec2f(0.40, -0.20)) * vec2f(1.0, 0.8)) - 0.03, 0.015);
    c = mix(c, dark, blot * 0.6);
    m.gloss = 0.8 * (1.0 - bar) * (1.0 - 0.6 * clamp(dusky, 0.0, 1.0)); m.refl = vec3f(0.85, 0.92, 0.95); m.scales = 70.0; m.relief = 0.4;
    if (median || part == PART_CAUDAL) {
      c = mix(mix(c, vec3f(0.46, 0.38, 0.16), smoothstep(0.0, 0.3, fuv.y)), vec3f(0.06, 0.058, 0.055), smoothstep(0.25, 0.9, fuv.y + 0.2 * j2));
      c = mix(c, dark, select(bar * 0.8, 0.0, part == PART_CAUDAL));
      m.alpha = 0.93; m.gloss = 0.15;
    } else if (part == PART_PELVIC) { c = mix(vec3f(0.75, 0.55, 0.08), dark, smoothstep(0.55, 0.85, fuv.y)); m.alpha = 0.95; m.gloss = 0.1; }
    else if (part == PART_PECT) { c = vec3f(0.35, 0.32, 0.22); m.alpha = 0.4; m.gloss = 0.0; }
  } else if (sp == 9u) {
    //
    let a = 0.16 + 0.12 * j1;
    let y = q.y - a * (q.x - 0.3) - 0.25 * q.y * (q.x - 0.5) * 0.6 + 0.012 * sin(q.x * 9.0 + vr * 9.0) + nz * 0.008;
    //
    let n = 20.0;
    let g = vec2f(-a - 0.15 * q.y, 1.0 - 0.15 * (q.x - 0.5));
    let fw = n * length(vec2f(dot(g, vec2f(-heroDx.z, heroDx.y)), dot(g, vec2f(-heroDy.z, heroDy.y))));
    let st = 0.85 * boxStripes(y * n + vr, 0.46, min(fw * 1.1, 4.0) + 0.06);
    let yel = mix(vec3f(0.66, 0.48, 0.13), vec3f(0.58, 0.45, 0.15), j2);
    let blu = vec3f(0.05, 0.08, 0.34);
    c = mix(yel, blu, st);
    m.scales = 55.0; m.relief = 0.4; m.gloss = 0.4; m.refl = vec3f(0.6, 0.75, 1.0);
    let sky = vec3f(0.25, 0.48, 0.85);
    let ink = vec3f(0.02, 0.03, 0.12);
    //
    let xb = q.x + 0.30 * q.y - 0.285 - 1.3 * q.y * q.y;
    let plateW = 0.028 + 0.035 * smoothstep(0.22, -0.2, q.y);
    let front = hin(xb, w);
    c = mix(c, mix(vec3f(0.10, 0.16, 0.30), vec3f(0.34, 0.38, 0.46), smoothstep(0.16, 0.02, q.x)), front);
    c = mix(c, sky, hin(abs(xb - plateW) - 0.006, w + 0.003) * 0.8);
    c = mix(c, ink, hin(abs(xb - (plateW - 0.09)) - 0.007, w) * smoothstep(0.15, -0.1, q.y));
    c = mix(c, ink, hin(abs(xb) - plateW, w + 0.004));
    //
    c = mix(c, vec3f(0.36, 0.38, 0.20), hin(xb + plateW, w) * smoothstep(0.06, 0.14, q.y) * 0.8);
    let xm = q.x - 0.12 + 0.25 * (q.y - 0.04);
    let span = smoothstep(-0.06, -0.02, q.y);
    c = mix(c, sky, hin(abs(xm) - 0.045, w) * span);
    c = mix(c, ink, hin(abs(xm) - 0.035, w) * span);
    if (part == PART_DORSAL) {
      c = mix(c, vec3f(0.75, 0.45, 0.12), smoothstep(0.6, 0.85, fuv.x) * smoothstep(0.6, 0.95, fuv.y) * 0.8);
      c = mix(c, vec3f(0.6, 0.6, 0.58), smoothstep(0.9, 1.0, fuv.y) * 0.5); m.alpha = 0.94;
    } else if (part == PART_ANAL) {
      c = mix(vec3f(0.03, 0.06, 0.30), sky * 0.9, hstripes(fuv.y * 4.0 + fuv.x * 1.5, 0.3, px * 30.0) * 0.7); m.alpha = 0.94;
    } else if (part == PART_CAUDAL) { c = vec3f(0.78, 0.48, 0.10); m.alpha = 0.9; }
    else if (part == PART_PECT) { c = vec3f(0.10, 0.13, 0.22); m.alpha = mix(0.9, 0.45, smoothstep(0.2, 0.8, fuv.y)); }
    else if (part == PART_PELVIC) { c = vec3f(0.8, 0.5, 0.1); m.alpha = 0.9; }
    if (!fin) { c = mix(c, vec3f(0.78, 0.48, 0.10), smoothstep(0.88, 0.96, b.u)); }
  } else if (sp == 10u) {
    //
    let plain = step(0.7, vr);
    let teal = mix(mix(vec3f(0.03, 0.40, 0.16), vec3f(0.03, 0.36, 0.24), j1), vec3f(0.16, 0.22, 0.30), plain);
    let rose = mix(vec3f(0.72, 0.26, 0.22), vec3f(0.50, 0.34, 0.22), plain);
    c = mix(teal, teal * vec3f(0.45, 0.55, 0.6), smoothstep(0.2, 1.0, b.h));
    //
    c = mix(c, vec3f(0.55, 0.42, 0.06), 0.4 * band(q.x + 0.3 * q.y, 0.36 + 0.2 * j2, 0.05, 0.06));
    c = mix(c, teal * 1.2 + 0.04, smoothstep(-0.3, -1.0, b.h));
    m.scales = 22.0 + 4.0 * j2; m.relief = 1.3; m.edgeCol = rose; m.edgeK = 0.4 + 0.2 * LK_skin;
        //
    let head = (1.0 - smoothstep(0.17, 0.26, q.x + nz * 0.05)) * (1.0 - smoothstep(0.07, 0.14, q.y));
    let e = q - vec2f(0.123, 0.05);
    let bandA = hin(abs(e.y + 0.045 - 0.25 * e.x + 0.01 * sin(e.x * 40.0)) - 0.014, w + 0.003);
    let bandB = hin(abs(e.y - 0.04 + 0.2 * e.x) - 0.012, w + 0.003);
    let bandC = hin(abs(e.y + 0.115) - 0.03, w + 0.01) * 0.7;
    let beak = hin(q.x - 0.03, w);
    let hc = mix(mix(mix(rose, teal, 0.12), teal * 1.1, max(bandA, max(bandB, bandC))), vec3f(0.2, 0.45, 0.4), beak);
    c = mix(c, hc, head * select(1.0, 0.0, fin));
    m.gloss = 0.3; m.refl = vec3f(0.5, 1.0, 0.8);
    if (median) { c = mix(mix(teal, mix(rose, teal, 0.35), smoothstep(0.15, 0.35, fuv.y)), teal * 1.1, smoothstep(0.65, 0.85, fuv.y)); m.alpha = 0.88; }
    else if (part == PART_CAUDAL) { c = mix(mix(teal, rose, 0.7 * band(s, 0.62, 0.14, 0.1)), teal * 1.1, smoothstep(0.8, 0.9, s)); m.alpha = 0.9; }
    else if (paired) { c = mix(rose, teal, max(1.0 - smoothstep(0.1, 0.4, fuv.x), 0.5)); m.alpha = mix(0.85, 0.55, fuv.y); }
  } else {
    //
    c = mix(vec3f(0.13, 0.27, 0.48), vec3f(0.10, 0.22, 0.42), j1);
    c *= 1.0 - 0.3 * smoothstep(0.4, 1.0, b.h);
    let face = hin(q.x - 0.22 + 0.55 * max(-q.y, 0.0) - 0.15 * max(q.y - 0.08, 0.0) + nz * 0.015, w + 0.018);
    let chin = hin(length((q - vec2f(0.09, -0.16)) * vec2f(1.1, 1.7)) - 0.085, w + 0.02);
    let dark = vec3f(0.03, 0.038, 0.06);
    c = mix(mix(c, dark, face * (1.0 - 0.2 * LK_k * (1.0 - tiny))), vec3f(0.34, 0.35, 0.36), chin * 0.75);
    let spine = hin(length((q - vec2f(0.70, 0.0)) * vec2f(0.6, 2.2)) - 0.03, w);
    c = mix(c, vec3f(0.55, 0.55, 0.5), spine * 0.8);
    m.scales = 90.0; m.relief = 0.25; m.gloss = 0.35; m.refl = vec3f(0.6, 0.8, 1.1);
    if (part == PART_DORSAL) { c = mix(mix(dark, vec3f(0.58, 0.44, 0.12), smoothstep(0.05, 0.3, fuv.y)), vec3f(0.6, 0.65, 0.7), smoothstep(0.9, 1.0, fuv.y) * 0.6); m.alpha = 0.92; }
    else if (part == PART_ANAL) { c = mix(dark, vec3f(0.42, 0.45, 0.5), smoothstep(0.55, 0.95, fuv.y)); m.alpha = 0.9; }
    else if (part == PART_CAUDAL) { c = mix(vec3f(0.36, 0.38, 0.40), dark, max(smoothstep(0.72, 0.86, s), smoothstep(0.86, 1.0, fuv.y) * 0.7)); m.alpha = 0.9; }
    else if (part == PART_PECT) { c = mix(dark, vec3f(0.7, 0.55, 0.15), (1.0 - smoothstep(0.0, 0.5, fuv.x)) * smoothstep(0.0, 0.3, fuv.y) * 0.8); m.alpha = mix(0.85, 0.4, fuv.y); }
    else if (part == PART_PELVIC) { c = mix(vec3f(0.6, 0.62, 0.65), dark, smoothstep(0.6, 0.9, fuv.y)); m.alpha = 0.9; }
    if (lookForm > 0.34) {
      //
      c = mix(vec3f(0.27, 0.22, 0.14), vec3f(0.17, 0.16, 0.15), smoothstep(0.28, 0.6, q.x + nz * 0.08));
      c = mix(c, c * 1.3 + 0.02, smoothstep(-0.2, -1.0, b.h) * 0.6);
      let md = length((q - vec2f(0.28, 0.05)) * vec2f(0.45, 2.1));
      c = mix(c, vec3f(0.08, 0.07, 0.07), hin(md - 0.052, w + 0.012) * 0.85);
      c = mix(c, vec3f(0.72, 0.34, 0.10), hin(md - 0.032, w + 0.008));
      c = mix(c, vec3f(0.08, 0.08, 0.09), spine);
      m.refl = vec3f(0.9, 0.9, 0.95);
      if (part == PART_DORSAL || part == PART_ANAL) { c = mix(c * 0.7, vec3f(0.5, 0.36, 0.16), smoothstep(0.8, 1.0, fuv.y) * 0.7); }
      else if (part == PART_CAUDAL) { c = mix(vec3f(0.32, 0.32, 0.31), vec3f(0.13, 0.13, 0.14), smoothstep(0.15, 0.6, fuv.y)); }
      else if (paired) { c = vec3f(0.30, 0.25, 0.16); }
    }
  }
  let broad = vnoise2(q * vec2f(4.0, 5.0) + vr * 53.0) - 0.5;
  m.alb = clamp(c * (1.0 + 0.2 * mott + 0.2 * LK_k * broad * select(1.0, 0.0, sp == 9u)) * (0.84 + 0.26 * j2), vec3f(0.0), vec3f(1.0));
  return m;
}

//
fn holdPeak(c: vec3f, top: f32) -> vec3f {
  let l = max(dot(c, FISH_LW), 0.6 * max(c.r, max(c.g, c.b)));
  let k = 0.6 * top; let r = max(top - k, 1e-4); let e = max(l - k, 0.0);
  return c * ((min(l, k) + r * e / (r + e)) / max(l, 1e-6));
}

fn heroIris(sp: u32) -> vec3f {
  switch sp {
    case 8u: { return vec3f(0.42, 0.36, 0.22); }
    case 9u: { return vec3f(0.30, 0.30, 0.42); }
    case 10u: { return vec3f(0.62, 0.40, 0.16); }
    default: { return vec3f(0.22, 0.22, 0.26); }
  }
}
`;

export const HERO_SHADE_WGSL = `
//
//
fn heroFill(lt: Light, near: f32) -> vec3f {
  let e = (lt.c.up + lt.sunRaw * 0.16);
  let g = max(e.g, 1e-4);
  return mix(e, vec3f(max(e.r, 0.7 * g), e.g, min(e.b, 1.2 * g)), (0.4 - 0.02 * LK_k) * near);
}

fn shadeHero(i: VOut, N: vec3f, V: vec3f, dUv: vec2f, dRay: f32, dRest: f32) -> Shaded {
  let I = insts[i.inst];
  let sp = u32(I.misc.x);
  let si = species[sp];
  let part = i.ext.x;
  let vr = I.anim2.z;
  lookForm = I.lookB.z;
  let lt = fishLight(i, N);
  let dist = distance(frame.camPos.xyz, I.posSize.xyz);
  let near = 1.0 - smoothstep(4.0, 16.0, dist);
  let angel = select(0.0, 1.0, sp == 9u);
  //
  let kA = LK_k * (1.0 - 0.8 * angel);
  let E = heroFill(lt, near * (1.0 + 0.05 * angel * LK_k));
  let shade = mix(0.58, 1.0, lt.shadow);
  let top = (1.1 - select(0.12, 0.4, sp == 10u) * kA) * dot(E, FISH_LW) / PI + 0.015;

  if (part == PART_EYE) {
    let r = length(i.uv);
    let aa = clamp(max(dUv.x, dUv.y), 0.03, 0.3);
    let pupil = 1.0 - smoothstep(0.56 - aa, 0.56 + aa, r);
    let iris = heroIris(sp) * (1.0 - 0.8 * smoothstep(0.68, 0.95, r)) * (1.0 - 0.45 * smoothstep(0.0, 0.6, i.uv.y));
    var c = iris * (1.0 - pupil) * E * (0.8 * shade / PI) * (0.6 + 0.5 * N.y + 0.3);
    let R = reflect(-V, N);
    let F = 0.03 + 0.3 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
    c += E / PI * (F * smoothstep(-0.2, 0.8, R.y) * 2.0 + 0.5 * pow(max(dot(R, safeNormalize(lt.L + V * 0.6, lt.L)), 0.0), 60.0) * shade);
    return Shaded(holdPeak(mix(c + E * 0.002, i.back * 0.7, 0.25 * LK_k), top), 1.0);
  }

  let fin = part >= PART_CAUDAL;
  let q = vec2f(0.5 - i.rest.z, i.rest.y - si.shape.z);
  var b: BodyCoord;
  b.u = i.uv.x; b.h = i.col.y; b.flank = abs(i.col.x); b.rest = i.rest;
  if (fin) { b.u = clamp(q.x / si.swim2.w, 0.0, 1.2); b.h = clamp(q.y / si.shape.x, -1.0, 1.0); b.flank = 0.0; }
  let px = clamp(dRest, 0.0005, 0.1);
  let warp = vec2f(sin(q.y * 11.0 + vr * 20.0), sin(q.x * 9.0 + vr * 31.0)) * 0.004 * LK_k * select(1.0, 0.0, sp == 9u);
  var m = heroMat(sp, q + warp, b, part, i.uv, vr, px);

  let sideV = i.side; let fwdV = i.fwd;
  let upV = safeNormalize(cross(fwdV, sideV), vec3f(0.0, 1.0, 0.0));
  var Ns = N; var glint = 1.0; var ao = 1.0;
  let sk = LK_skin * (1.0 - angel);
  var grain = vec4f(0.0); var srough = 0.0;
  //
  let bold = select(0.15, 1.0, sp == 10u);
  if (sk > 0.0 && !fin) {
    grain = skinGrain(q, vr, px, 1.0);
    //
    let hueN = skinNoise(q + vr * 7.0, vec2f(5.0, 7.0), px);
    m.alb *= (1.0 + sk * 0.3 * bold * grain.z) * (1.0 + sk * bold * hueN * vec3f(0.2, 0.0, -0.15));
  }

  if (!fin) {
    //
    let k = 1.0 / m.scales;
    let sq2 = vec2f(q.x - 0.0, (q.y + 0.25 * q.y * (q.x - 0.4))) / vec2f(k * 0.8, k * 1.05);
    let vis = 1.0 - smoothstep(0.22, 0.6 + 0.1 * LK_k, px * m.scales);
    let hm = smoothstep(si.eye.w - 0.03, si.eye.w + 0.07, b.u);
    if (vis * hm > 0.01) {
      let sf = scaleField(sq2);
      let a = vis * hm;
      let r2 = hash12(vec2f(sf.y * 91.0, 1.7)) - 0.5;
      Ns = safeNormalize(N + (-fwdV * (sf.z * 0.16 + (sf.y - 0.5) * 0.04) + upV * (sf.w * 0.16 + r2 * 0.05)) * a * min(m.relief, 1.0), N);
      let edge = smoothstep(0.55, 0.95, length(sf.zw * vec2f(1.0, 1.05))) * smoothstep(-0.4, 0.2, sf.z);
      m.alb = mix(m.alb, m.edgeCol * 0.8, edge * m.edgeK * a);
      m.alb *= 1.0 + a * m.relief * ((sf.y - 0.5) * 0.1 - sf.x * 0.28 + 0.08 * (1.0 - length(sf.zw)));
      glint = 1.0 + a * m.relief * ((sf.y - 0.5) * 0.4 - sf.x * 0.4);
      Ns = safeNormalize(Ns + (-fwdV * (sf.y - 0.5) + upV * r2) * (0.16 * a * sk * bold), Ns);
      m.alb *= 1.0 + sk * bold * a * min(m.relief, 1.0) * ((sf.y - 0.5) * 0.14 - sf.x * 0.2);
      srough = bold * a * ((sf.y - 0.5) * 0.3 + sf.x * 0.2);
    }
    //
    let gu = si.eye.w + 0.04 * (1.0 - b.h * b.h) - 0.025 * b.h;
    let g = (b.u - gu) * si.swim2.w;
    let gv = smoothstep(0.65, 0.25, b.h) * smoothstep(-0.9, -0.5, b.h);
    let gw = max(0.004, px);
    ao *= 1.0 - (0.5 - 0.2 * LK_k) * exp(-sq(g / (gw * (1.0 + 0.6 * LK_k)))) * gv;
    ao *= 1.0 - 0.18 * exp(-sq((g + 0.05) / gw)) * gv * smoothstep(0.2, -0.1, b.h);
    Ns = safeNormalize(Ns - fwdV * 0.2 * exp(-sq((g + 0.012) / 0.015)) * gv, Ns);
    //
    let de = length(i.rest.zy - si.eye.zy) / si.pelvic.w;
    ao *= 1.0 - 0.35 * exp(-sq((de - 0.95) / 0.35));
    let mo = exp(-sq((b.h + 0.05 + 1.5 * b.u) / 0.07)) * (1.0 - smoothstep(0.03, 0.07, b.u));
    ao *= 1.0 - 0.5 * mo;
    //
    let dp = (i.rest.zy - si.pect.zy + vec2f(0.04, 0.01)) / vec2f(0.07, 0.045);
    ao *= 1.0 - 0.25 * exp(-dot(dp, dp));
  } else {
    let fwr = max(dRay, 1e-3);
    let rayVis = 1.0 - smoothstep(0.25, 0.6, fwr);
    let fr = abs(fract(i.col.x) - 0.5) * 2.0;
    let ray = (1.0 - smoothstep(0.1, 0.4 + fwr, fr));
    ao *= mix(1.0, 0.86 + 0.26 * ray, rayVis);
    ao *= mix(1.0, 0.9 + 0.2 * ray, rayVis * sk);
    Ns = safeNormalize(N + fwdV * (fract(i.col.x) - 0.5) * 0.3 * rayVis, N);
    m.alpha = m.alpha * mix(1.0, 0.8, smoothstep(0.65, 1.0, i.uv.y) * (1.5 - m.alpha)) * (1.0 - (0.45 - 0.15 * smoothstep(0.008, 0.02, px)) * LK_k * (1.0 - angel) * smoothstep(0.3, 1.0, i.uv.y));
    m.alpha *= 1.0 - sk * (0.12 + 0.15 * smoothstep(0.1, 0.8, i.uv.y)) * mix(0.8, 1.2 - ray, rayVis) * (1.0 - 0.6 * smoothstep(0.008, 0.02, px));
    m.alpha = clamp(m.alpha * mix(1.0, 0.94 + 0.1 * ray, rayVis), 0.0, 0.97);
    let fe = clamp(dUv, vec2f(1e-4), vec2f(0.4));
    let edgeU = min(i.uv.x, 1.0 - i.uv.x);
    if (part >= PART_PECT) { m.alpha *= smoothstep(0.0, 0.25, edgeU) * mix(1.0, 0.75, smoothstep(0.5, 1.0, i.uv.y)); }
    m.alpha *= clamp((1.0 - i.uv.y) / max(fe.y * (1.0 + 0.5 * LK_k * (1.0 - angel)), 0.1 * LK_k * (1.0 - angel)) + 0.1, 0.0, 1.0) * mix(1.0, clamp(edgeU / fe.x + 0.1, 0.0, 1.0), smoothstep(0.0, 0.3, i.uv.y));
  }
  m.alb = clamp(m.alb, vec3f(0.0), vec3f(1.0));
  //
  let farH = smoothstep(5.0, 16.0, dist);
  //
  let tiny = smoothstep(0.006, 0.018, px);
  let warmH = clamp((m.alb.r - min(m.alb.g, m.alb.b)) * 3.0, 0.0, 1.0);
  m.alb = mix(m.alb, vec3f(dot(m.alb, FISH_LW)), min(0.1 + 0.3 * (1.0 - near) + LK_k * (1.0 - angel) * (0.04 + 0.04 * farH + warmH * (0.0 + 0.05 * farH)) + LK_fade * (1.0 - 0.5 * angel) * 0.22 * smoothstep(5.0, 15.0, dist), 0.8));
  //
  m.alb = mix(m.alb, 0.03 + 0.85 * m.alb, LK_k * (0.5 - 0.3 * tiny));
  //
  m.alb *= 1.0 + 0.14 * (vnoise2(q * 38.0 + vr * 11.0) - 0.5) * (1.0 - smoothstep(0.008, 0.03, px));

  let nl = dot(Ns, lt.L);
  let nv = clamp(dot(Ns, V), 0.0, 1.0);
  var col: vec3f;
  if (fin) {
    let fk = 0.55 + 0.2 * b.h;
    col = m.alb * E / PI * 0.9 * (fk + 0.3 * max(nl, 0.0)) * shade * ao * mix(0.85, 1.05, smoothstep(0.0, 0.5, i.uv.y));
    col += m.alb * lt.sun / PI * (0.10 * max(-nl, 0.0) + 0.08 * pow(max(dot(V, -lt.L), 0.0), 3.0)) * (1.0 + 0.5 * sk);
  } else {
    //
    //
    let Nr = safeNormalize(Ns + (upV * (b.h * 0.5) + fwdV * ((0.42 - b.u) * 0.5)) * kA, Ns);
    let upk = clamp(Nr.y * 1.25 + 0.25 * b.h * upV.y, -1.0, 1.0);
    let sky = pow(clamp(0.5 + 0.5 * upk, 0.0, 1.0), 1.5 + 0.45 * kA * (1.0 - 0.5 * tiny));
    let ambL = E * mix(0.12, 1.05 + select(0.2, 0.05, sp == 10u) * kA, sky) * shade;
    let wrapL = max((dot(Nr, lt.L) + 0.25) / 1.25, 0.0);
    let sunL = mix(lt.sun, vec3f(dot(lt.sun, FISH_LW)) * (E / max(dot(E, FISH_LW), 1e-4)), 0.5 * near);
    col = m.alb * (ambL * 0.92 + sunL * lt.caus * wrapL * 0.30 * (1.0 - select(0.05, 0.5, sp == 10u) * kA)) / PI * ao;
    col += m.alb * lt.c.dn / PI * (1.0 - sky) * 1.2 * ao;
    //
    col *= mix(1.0, clamp(i.light.y, 0.6, 1.5), 0.6 * sky * lt.shadow);
    col *= 1.0 + sk * 0.2 * bold * grain.y;
    //
    col *= mix(0.72 + 0.15 * kA, 1.0, smoothstep(0.0, 0.55, nv)) * mix(1.0, 0.82 + 0.22 * exp(-sq((b.u - 0.38) / 0.35)), kA) * (1.0 + 0.1 * kA);
    //
    let ps = i.wpos.xz * 2.2 + i.wpos.y;
    col *= 1.0 - 0.15 * LK_k * (1.0 - angel) * smoothstep(-0.3, 0.8, sin(ps.x + sin(ps.y * 1.3)) * cos(ps.y * 0.8 - 0.5 * ps.x));
  }

  if (sk > 0.0 && !fin && m.gloss > 0.01) {
    //
    //
    let sgn = select(-1.0, 1.0, dot(N, sideV) >= 0.0);
    let lum = dot(m.alb, FISH_LW);
    let metal = sk * m.gloss * 0.5 * smoothstep(0.03, 0.15, lum) * ao;
    let Ng = safeNormalize(mix(N, sideV * sgn, 0.3) + (Ns - N) * (1.5 * bold) + upV * (0.22 * b.h + 0.1 * bold * grain.y) - fwdV * 0.1 * bold * grain.x, Ns);
    let rough = clamp(0.42 + 0.3 * grain.z + srough + 0.15 * grain.w, 0.2, 0.8);
    let R = reflect(-V, Ng);
    let e = R.y + 0.6 * V.y;
    let k = 2.6 / (1.0 + 1.5 * rough);
    let g = exp(k * clamp(e, -0.8, 0.8));
    let envC = mix(i.back / max(dot(i.back, FISH_LW), 1e-4), E / max(dot(E, FISH_LW), 1e-4), 0.85) * (dot(E, FISH_LW) / PI * 0.32 * g / (1.0 + 0.2 * g));
    let F0 = mix(m.refl, m.refl * m.alb / max(max(m.alb.r, max(m.alb.g, m.alb.b)), 0.05), 0.6) * 0.7;
    let T = safeNormalize(fwdV - Ng * dot(fwdV, Ng), fwdV);
    let a = rough * rough;
    let sp1 = min(anisoGGX(Ng, T, cross(Ng, T), V, lt.L, 0.75 * a, 1.4 * a), 3.0);
    let refl = F0 * (envC * shade * 1.6 + lt.sun * lt.caus * sp1 * 0.5);
    let meanR = dot(F0, FISH_LW) * dot(E, FISH_LW) / PI * 0.45 * shade;
    let ratio = clamp(dot(refl, FISH_LW) / max(meanR, 1e-5), 0.4, 2.0);
    col = mix(col, col * ratio * 1.1, metal * 0.8);
  }
  if (m.gloss > 0.01) {
    //
    let sgn = select(-1.0, 1.0, dot(N, sideV) >= 0.0);
    //
    //
    let own0 = (fract(I.anim2.w * 7.13) - 0.5) * 0.2;
    let Ng = safeNormalize(mix(Ns, sideV * sgn, 0.35) + (Ns - N) * 1.5 + upV * (0.10 + 0.22 * b.h + own0) + fwdV * (0.35 - q.x) * 0.6, Ns);
    let R = reflect(-V, Ng);
    let rise = smoothstep(0.12, 0.9, R.y + 0.5 * V.y);
    let own = 0.75 + 0.5 * fract(I.anim2.w * 3.3);
    let lum = dot(m.alb, FISH_LW);
    let tint = mix(m.refl, m.refl * m.alb / max(max(m.alb.r, max(m.alb.g, m.alb.b)), 0.05), 0.6);
    let H = safeNormalize(V + lt.L, Ns);
    let spot = pow(max(dot(Ng, H), 0.0), 8.0) * lt.shadow;
    let fres = 0.75 + 0.6 * (1.0 - nv) * (1.0 - nv);
    let amt = (1.0 - 0.55 * LK_k * (1.0 - 0.4 * angel)) * m.gloss * clamp(glint, 0.3, 1.5) * ao * own * smoothstep(0.02, 0.2, lum + 0.04 * m.gloss) * select(1.0, 0.3, fin) * smoothstep(0.1, 0.6, abs(dot(V, sideV))) * (1.0 - sk);
    col += tint * amt * (E / PI * (0.55 * rise * rise * rise + 0.07 * rise) * fres * shade + lt.sunRaw * lt.caus / PI * 0.14 * spot);
  }
  //
  //
  let rimH = select(1.0 - smoothstep(0.0, 0.55, nv), 0.0, fin);
  col = mix(col, i.back, 0.06 + 0.08 * (1.0 - near) + LK_k * (0.08 * farH + (0.15 - 0.05 * tiny) * rimH * rimH) * (1.0 - angel));
  return Shaded(holdPeak(max(col, vec3f(0.0)), top), m.alpha);
}
`;
