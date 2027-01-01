import { lookConsts } from './look-config.js';

export const SWIM_WGSL =
  lookConsts() +
  `
struct Inst {
  posSize: vec4f,   //
  fwdRoll: vec4f,   //
  anim: vec4f,      //
  anim2: vec4f,     //
  misc: vec4f,      //
  lookA: vec4f,     //
  lookB: vec4f,     //
};
struct SpeciesInfo {
  pect: vec4f,      //
  swim: vec4f,      //
  swim2: vec4f,     //
  pelvic: vec4f,    //
  eye: vec4f,       //
  shape: vec4f,     //
};

@group(2) @binding(0) var<storage, read> insts: array<Inst>;
@group(2) @binding(1) var<storage, read> species: array<SpeciesInfo>;
@group(2) @binding(2) var<storage, read> remap: array<u32>;

const PART_BODY = 0.0; const PART_EYE = 1.0; const PART_CAUDAL = 2.0; const PART_DORSAL = 3.0;
const PART_ANAL = 4.0; const PART_PECT = 5.0; const PART_PELVIC = 6.0;

struct Deformed { pos: vec3f, nrm: vec3f, rest: vec3f, lat: vec3f, tan: vec3f };

fn rotAxis(v: vec3f, k: vec3f, a: f32) -> vec3f {
  let c = cos(a); let s = sin(a);
  return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c);
}

//
//
fn swimWave(s: f32, phase: f32, si: SpeciesInfo) -> vec2f {
  let k = si.swim.x;
  let e = si.swim.y + si.swim.z * s + si.swim.w * s * s;
  let de = si.swim.z + 2.0 * si.swim.w * s;
  let ph = phase - k * s;
  let sn = sin(ph); let cs = cos(ph);
  return vec2f(e * sn, de * sn - e * k * cs);
}

//
fn waveRecoil(phase: f32, si: SpeciesInfo) -> f32 {
  var acc = 0.0; var wsum = 0.0;
  for (var i = 0; i < 6; i++) {
    let s = (f32(i) + 0.5) / 6.0 * 0.85;
    let w = sin(PI * clamp(s / 0.85, 0.0, 1.0)) + 0.15;
    acc += swimWave(s, phase, si).x * w; wsum += w;
  }
  return acc / wsum;
}

fn deformFish(vi: VIn, I: Inst) -> Deformed {
  let sp = u32(I.misc.x);
  if (sp == 0u || sp == 4u) { return deformCruise(vi, I); }
  return deformLively(vi, I);
}

//
fn deformLively(vi: VIn, I: Inst) -> Deformed {
  let sp = u32(I.misc.x);
  let si = species[sp];
  var p = vi.pos;
  var n = vi.normal;
  let part = vi.extra.x;
  let flex = vi.extra.y;
  let side = vi.extra.z;
  let size = I.posSize.w;
  let mo = LK_motion;
  let clock = I.lookA.x;
  let effort = max(I.anim2.x, 0.5);
  let drive = clamp(I.anim.y, 0.0, 1.5);
  let trail = clamp(-I.lookA.w, -0.25, 0.25);   //
  let s0 = clamp(0.5 - p.z, 0.0, 1.1);

  //
  if (part == PART_PECT) {
    let base = vec3f(si.pect.x * side, si.pect.y, si.pect.z);
    var q = p - base;
    let a = vi.uv.x;
    //
    let ph = select(I.anim.w, clock * 2.0, sp >= 8u) + select(0.0, 2.0 + 1.1 * I.lookB.y, side < 0.0);
    let lagp = ph - 1.2 * flex + 1.3 * a;
    let E = mix(min(effort, 1.0), max(min(effort, 1.0), 0.85), select(0.0, LK_k, sp >= 8u)) * (0.85 + 0.2 * I.lookB.w);
    let reach = 1.05 + select(0.0, 0.25 * LK_k, sp >= 8u);
    //
    let brake = clamp(trail * side * 1.0, -0.15, 0.25);
    let sweep = mix(-si.swim2.y, 0.42, E) + E * 0.62 * reach * sin(lagp) + brake;
    let feather = E * 0.8 * reach * cos(lagp) * (0.4 + 0.6 * flex);
    //
    q.y *= 1.0 + 0.15 * E * reach * sin(ph + 0.8) * flex;
    let span = normalize(vec3f(side * 0.3, -0.2, -1.0));
    q = rotAxis(q, span, feather * side);
    n = rotAxis(n, span, feather * side);
    q = rotAxis(q, vec3f(0.0, 1.0, 0.0), -sweep * side);
    n = rotAxis(n, vec3f(0.0, 1.0, 0.0), -sweep * side);
    let flap = E * 0.42 * reach * sin(lagp + 1.3) * side;
    q = rotAxis(q, vec3f(0.0, 0.0, 1.0), flap);
    n = rotAxis(n, vec3f(0.0, 0.0, 1.0), flap);
    p = base + q;
  } else {
    if (part == PART_PELVIC) {
      let base = vec3f(si.pelvic.x * side, si.pelvic.y, si.pelvic.z);
      let q = p - base;
      let a = (effort * 0.35 * mo * sin(I.anim.w + 1.0 - flex) + (I.anim2.y - 0.5) * 0.6) * side;
      var r = rotAxis(q, vec3f(0.0, 0.0, 1.0), a);
      r = rotAxis(r, vec3f(1.0, 0.0, 0.0), 0.18 * mo * sin(clock * 2.0 - flex * 1.5));
      n = rotAxis(n, vec3f(0.0, 0.0, 1.0), a);
      p = base + r;
    } else if (part == PART_DORSAL || part == PART_ANAL) {
      //
      let a = vi.uv.x;
      let soft = select(0.3 + 0.7 * smoothstep(0.2, 0.8, a), 1.0, part == PART_ANAL);
      let ph = clock * 2.0 - a * 7.0 - 1.4 * vi.uv.y + select(0.0, 1.7, part == PART_ANAL);
      let reach = (0.032 + select(0.0, 0.012 * LK_k, sp >= 8u)) * mo * soft * pow(vi.uv.y, 1.4) * (1.0 - 0.45 * clamp(drive, 0.0, 1.0));
      let rip = sin(ph) * reach;
      let fold = clamp(1.0 - I.anim2.y * 2.0, 0.0, 1.0) * 0.5;
      p.x += rip + clamp(trail, -0.5, 0.5) * 0.07 * mo * vi.uv.y * vi.uv.y;
      p.y += vi.extra.w * flex * (si.shape.w - fold * 0.03) + vi.extra.w * 0.35 * reach * cos(ph);
      //
      let nr = n - vec3f(0.0, 0.0, cos(ph) * 14.0 * reach) * sign(n.x + 1e-4);
      n = nr / max(length(nr), 1e-4);
    } else if (part == PART_CAUDAL) {
      //
      let c = vi.uv.x * 2.0 - 1.0; //
      let f2 = vi.uv.y * vi.uv.y;
      let calm = 1.0 - 0.6 * clamp(drive, 0.0, 1.0);
      let ph = clock * 2.0 - vi.uv.y * 2.2 + c * 1.8;
      let reach = 0.022 * mo * calm * f2;
      p.x += sin(ph) * reach;
      p.y *= 1.0 + f2 * 0.03 * calm * sin(clock);
    } else if (part == PART_BODY && s0 < 0.42 && s0 > 0.1) {
      //
      let g = exp(-((0.5 - p.z) / si.swim2.w - si.eye.w) * ((0.5 - p.z) / si.swim2.w - si.eye.w) * 180.0);
      p.x *= 1.0 + 0.05 * g * sin(clock);
    }
  }

  //
  let s = clamp(0.5 - p.z, 0.0, 1.1);
  //
  let idle = LK_idle * (1.0 - 0.7 * clamp(drive, 0.0, 1.0)) * (0.6 + 0.7 * I.lookB.w);
  //
  let amp = min(I.anim.y, select(1.3, 1.5, sp >= 8u));
  var lag = 0.0;
  if (part == PART_CAUDAL) { lag = 0.9 * flex; } else if (part == PART_DORSAL || part == PART_ANAL) { lag = 0.8 * flex; }
  var w = (swimWave(s, I.anim.x - lag, si) - vec2f(waveRecoil(I.anim.x, si), 0.0)) * amp;
  //
  let e2 = s * s * 0.13 * idle * mo;
  let ph2 = clock * 2.0 - 5.5 * s - lag;
  w += vec2f(e2 * sin(ph2) - 0.02 * idle * mo * sin(clock * 2.0 - 1.8), (2.0 * 0.13 * idle * mo * s) * sin(ph2) - e2 * 5.5 * cos(ph2));

  //
  //
  let lim = 0.8;
  let kraw = I.anim.z * size;
  let k = lim * tanh(clamp(kraw / lim, -4.0, 4.0));
  let d = p.z - 0.15;
  let room = 1.0 - 0.6 * abs(k) / lim;
  let tt = clamp(-d / 0.65, 0.0, 1.1);
  let tk = 0.2 * trail * room;
  w += vec2f(tk * tt * tt, tk * 2.0 * tt / 0.65);
  let ang = k * d;
  let ca = cos(ang); let sa = sin(ang);
  var sx: f32; var sz: f32;
  if (abs(k) > 1e-3) { sx = (1.0 - ca) / k; sz = sa / k; } else { sx = 0.5 * k * d * d; sz = d; }
  let slope = clamp(-w.y, -1.2, 1.2);
  let shrink = 1.0 / sqrt(1.0 + 0.5 * slope * slope);
  let cw = inverseSqrt(1.0 + slope * slope); let sw = slope * cw;
  let lx = w.x + p.x * cw;
  let lz = -p.x * sw;
  let fx = sx * shrink + (ca * lx + sa * lz);
  let fz = sz * shrink + (-sa * lx + ca * lz);
  let c2 = ca * cw - sa * sw; let s2 = sa * cw + ca * sw;

  var out: Deformed;
  out.rest = vi.pos;
  out.pos = vec3f(fx, p.y, fz + 0.15);
  out.nrm = vec3f(n.x * c2 + n.z * s2, n.y, -n.x * s2 + n.z * c2);
  out.lat = vec3f(c2, 0.0, -s2);
  out.tan = vec3f(s2, 0.0, c2);
  return out;
}

//
fn deformCruise(vi: VIn, I: Inst) -> Deformed {
  let si = species[u32(I.misc.x)];
  var p = vi.pos;
  var n = vi.normal;
  let part = vi.extra.x;
  let flex = vi.extra.y;
  let side = vi.extra.z;
  let size = I.posSize.w;
  let effort = I.anim2.x;

  //
  if (part == PART_PECT) {
    let base = vec3f(si.pect.x * side, si.pect.y, si.pect.z);
    var q = p - base;
    let ph = I.anim.w + select(0.0, PI, side < 0.0);
    //
    let sweep = mix(-si.swim2.y, 0.45, effort) + effort * 0.6 * sin(ph - flex * 0.9);
    //
    let feather = effort * 0.7 * cos(ph) * (0.4 + 0.6 * flex);
    let span = normalize(vec3f(side * 0.3, -0.2, -1.0));
    q = rotAxis(q, span, feather * side);
    n = rotAxis(n, span, feather * side);
    let a = sweep * side;
    q = rotAxis(q, vec3f(0.0, 1.0, 0.0), -a);
    n = rotAxis(n, vec3f(0.0, 1.0, 0.0), -a);
    //
    let flap = effort * 0.35 * sin(ph + 1.3) * side;
    q = rotAxis(q, vec3f(0.0, 0.0, 1.0), flap);
    n = rotAxis(n, vec3f(0.0, 0.0, 1.0), flap);
    p = base + q;
  } else if (part == PART_PELVIC) {
    let base = vec3f(si.pelvic.x * side, si.pelvic.y, si.pelvic.z);
    var q = p - base;
    let a = (effort * 0.25 * sin(I.anim.w + 1.0) + (I.anim2.y - 0.5) * 0.6) * side;
    q = rotAxis(q, vec3f(0.0, 0.0, 1.0), a);
    n = rotAxis(n, vec3f(0.0, 0.0, 1.0), a);
    p = base + q;
  } else if (part == PART_DORSAL || part == PART_ANAL) {
    let s = 0.5 - p.z;
    //
    let fold = clamp(1.0 - I.anim2.y * 2.0, 0.0, 1.0) * 0.5 + (1.0 - effort) * 0.0;
    let rip = sin(I.anim.x - s * 9.0 + I.anim2.w * 6.28) * si.swim2.z * flex;
    p.x += rip * (0.5 + effort);
    if (u32(I.misc.x) != 0u && u32(I.misc.x) != 4u) { p.x += 0.012 * flex * vi.uv.y * sin(I.lookA.x * 2.0 - vi.uv.x * 6.0); }
    p.y += vi.extra.w * flex * (si.shape.w - fold * 0.03);
  }

  //
  let s = clamp(0.5 - p.z, 0.0, 1.1);
  let amp = min(I.anim.y, 2.4);
  var w = swimWave(s, I.anim.x, si);
  if (part == PART_CAUDAL) {
    //
    let wl = swimWave(s, I.anim.x - 0.7 * flex, si);
    w = mix(w, wl, flex);
  } else if (part == PART_DORSAL || part == PART_ANAL) {
    w = mix(w, swimWave(s, I.anim.x - 0.5 * flex, si), flex);
  }
  w = (w - vec2f(waveRecoil(I.anim.x, si), 0.0)) * amp;

  //
  //
  let lim = 0.8;
  let k0 = I.anim.z * size;
  let k = sign(k0) * (min(abs(k0), 0.4) + 0.4 * tanh(min(max(abs(k0) - 0.4, 0.0) / 0.4, 4.0)) + 0.9 * tanh(clamp((abs(k0) - 0.9) / 0.9, 0.0, 4.0)));
  let tt = clamp((0.15 - p.z) / 0.65, 0.0, 1.1);
  let tk = 0.12 * clamp(-I.lookA.w, -0.25, 0.25) * max(1.0 - abs(k) / lim, 0.0);
  w += vec2f(tk * tt * tt, tk * 2.0 * tt / 0.65);
  let d = p.z - 0.15;  //
  var sx: f32; var sz: f32;
  let ang = k * d;
  if (abs(k) > 1e-3) {
    sx = (1.0 - cos(ang)) / k;
    sz = sin(ang) / k;
  } else {
    sx = 0.5 * k * d * d;
    sz = d * (1.0 - ang * ang / 6.0);
  }
  //
  let ca = cos(ang); let sa = sin(ang);
  //
  let slope = -w.y;                       //
  let shrink = 1.0 / sqrt(1.0 + 0.5 * slope * slope);
  let wa = atan(slope);
  let cw = cos(wa); let sw = sin(wa);
  //
  let lx = w.x + p.x * cw;
  let lz = -p.x * sw;
  let fx = sx * shrink + (ca * lx + sa * lz) * 1.0;
  let fz = sz * shrink + (-sa * lx + ca * lz);
  let total = ang + wa;
  let c2 = cos(total); let s2 = sin(total);

  var out: Deformed;
  out.rest = vi.pos;
  out.pos = vec3f(fx, p.y, fz + 0.15);
  out.nrm = vec3f(n.x * c2 + n.z * s2, n.y, -n.x * s2 + n.z * c2);
  out.lat = vec3f(c2, 0.0, -s2);
  out.tan = vec3f(s2, 0.0, c2);
  return out;
}

struct FishFrame { X: vec3f, Y: vec3f, Z: vec3f };
fn fishFrame(I: Inst) -> FishFrame {
  let Z = normalize(I.fwdRoll.xyz);
  var X = cross(vec3f(0.0, 1.0, 0.0), Z);
  let lx = length(X);
  X = select(vec3f(1.0, 0.0, 0.0), X / max(lx, 1e-5), lx > 1e-4);
  let Y = cross(Z, X);
  let c = cos(I.fwdRoll.w); let s = sin(I.fwdRoll.w);
  var f: FishFrame;
  f.X = X * c + Y * s;
  f.Y = Y * c - X * s;
  f.Z = Z;
  return f;
}
`;

export const SHADOW_WGSL =
  'const PI: f32 = 3.14159265359;\nconst TAU: f32 = 6.28318530718;\n' +
  SWIM_WGSL.replaceAll('@group(2)', '@group(1)') +
  `
@vertex fn vsShadow(vi: VIn, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let I = insts[remap[ii]];
  let D = deformFish(vi, I);
  let F = fishFrame(I);
  let w = I.posSize.xyz + (F.X * D.pos.x + F.Y * D.pos.y + F.Z * D.pos.z) * I.posSize.w;
  return shadowView.viewProj * vec4f(w, 1.0);
}
`;
