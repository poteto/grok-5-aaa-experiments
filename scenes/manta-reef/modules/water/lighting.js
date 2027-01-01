import { SEA_WGSL } from '../reef/monument/sea.js';

import { WATER_STRUCT_WGSL, BANDS_WGSL, FLOOR_WGSL, PHASE_WGSL } from './common.js';

export const LIGHT_BINDINGS_WGSL = `
@group(1) @binding(0) var<uniform> W: WaterU;
@group(1) @binding(1) var wCausRecv: texture_2d<f32>;
@group(1) @binding(2) var wShaftTex: texture_2d<f32>;
@group(1) @binding(3) var wSampRepeat: sampler;
@group(1) @binding(4) var wSampClamp: sampler;
@group(1) @binding(5) var wBottom: texture_2d<f32>;
@group(1) @binding(6) var wAtlas: texture_2d<f32>; //
`;

export const LIGHT_CORE_WGSL = `
//
${SEA_WGSL}
fn wDepth(p: vec3f) -> f32 { return seaZ(p.y); }
//
fn wQ(p: vec3f) -> vec2f { return p.xz + W.sunDirW.xz * (-p.y / W.sunDirW.w); }

fn wBottomAt(xz: vec2f) -> vec4f { return textureSampleLevel(wBottom, wSampClamp, (xz - W.bottom.yz) * W.bottom.w, 0.0); }
fn wBottomHeight(xz: vec2f) -> f32 { return wBottomAt(xz).r; }
fn wBottomAlbedo(xz: vec2f) -> f32 { return wBottomAt(xz).g; }

//
fn wEdSun(z: f32) -> vec4f { return W.sunE * W.sunDirW.w * exp(-W.Kd * z); }          //
fn wEdSky(z: f32) -> vec4f { return W.skyE * exp(-W.Kd * 1.15 * z); }
fn wEd(z: f32) -> vec4f { return wEdSun(z) + wEdSky(z); }
fn wEbeamPerp(z: f32) -> vec4f { return W.sunE * exp(-W.cEff * z / W.sunDirW.w); }    //
fn wEupBottom(p: vec3f) -> vec4f {
  let bt = wBottomAt(p.xz);
  let zf = max(seaZ(bt.r), 0.5);
  let z = min(wDepth(p), zf);
  return bt.g * wEd(zf) * exp(-W.Kd * W.bottom2.y * (zf - z));
}

//
fn wSkyPhase(vz: f32) -> f32 {
  let up = -vz;
  return 0.0026 + 0.005 * exp(3.2 * min(up, 0.6)) + 0.33 * W.shadowQ.w * smoothstep(0.45, 0.95, up);
}

//
//
struct WTab { i: i32, f: f32 };
fn wTabAt(z: f32) -> WTab {
  let x = clamp(z * W.tabP.x, 0.0, W.tabP.y);
  let i = floor(x);
  return WTab(i32(i), x - i);
}
fn wTab(t: WTab) -> vec4f { return mix(W.tab[t.i], W.tab[t.i + 1], t.f); }

//
//
fn sunIrradiance(worldPos: vec3f) -> vec3f {
  let r = distance(worldPos, frame.camPos.xyz);
  //
  let c = wTab(wTabAt(seaZ(worldPos.y))).rgb * (1.0 + W.clear.z * wMidW(r));
  return wColSun(c, wDepth(worldPos));
}

fn ambientIrradiance(worldPos: vec3f, N: vec3f) -> vec3f {
  let z = wDepth(worldPos);
  let Ed = wEd(z);
  let Eb = wEbeamPerp(z) * W.sunDirW.w;
  let d = dot(N, W.ambDir.xyz);
  let down = max(Ed - Eb, vec4f(0.0)) * ((0.5 + 0.5 * d) * W.light.x);
  //
  let wide = Eb * (W.look.z * clamp((d + W.look.w) * W.ambDir.w, 0.0, 1.0));
  let up = (W.Rinf * Ed + wEupBottom(worldPos)) * ((0.5 - 0.5 * N.y) * W.light.y);
  let c = gamutClip(camToRgb((down + wide + up) * W.bottom2.z));
  //
  return wColAmb(c, z, N.y);
}
`;

export const CAUSTIC_WGSL = `
//
//
fn wShaftC(q: vec2f, z: f32, lod: f32) -> f32 {
  let sz = W.sliceZ;
  let t = clamp((vec3f(z) - sz.xyz) / (sz.yzw - sz.xyz), vec3f(0.0), vec3f(1.0));
  let w = vec4f(1.0 - t.x, t.x - t.y, t.y - t.z, t.z);
  //
  return dot(textureSampleLevel(wShaftTex, wSampRepeat, q / W.caus2.y, max(lod - 1.0, 0.0)), w);
}
fn wSliceC(q: vec2f, z: f32, lod: f32) -> f32 { return wShaftC(q, z, lod); }

//
//
fn volumeCaustic(worldPos: vec3f) -> f32 {
  if (W.bottom2.w <= 0.0) { return 1.0; }
  let z = wDepth(worldPos);
  let dist = distance(worldPos, frame.camPos.xyz);
  let fp = dist * 2.0 / (frame.resolution.y * frame.proj[1][1]);
  let texel = W.caus2.y / 512.0;
  let lod = clamp(log2(max(fp * 2.0, 0.01) / texel), 0.0, 6.0);
  var c = wShaftC(wQ(worldPos), z, lod);
  if (z < W.sliceZ.x) { c = mix(1.0, c, smoothstep(0.0, W.sliceZ.x, z)); }
  return max(mix(1.0, c, W.bottom2.w), 0.0);
}

//
fn causticFactor(worldPos: vec3f, N: vec3f) -> vec3f {
  //
  //
  let dist = distance(worldPos, frame.camPos.xyz);
  let t = wTabAt(seaZ(worldPos.y));
  //
  let cw = mix(W.ctab[t.i], W.ctab[t.i + 1], t.f);
  //
  let far = smoothstep(6.0, 28.0, dist);
  //
  let rb = (worldPos - W.body.xyz) * vec3f(0.45, 0.7, 0.45);
  let rc = (worldPos - W.more[0].xyz) * vec3f(0.45, 0.7, 0.45);
  let rd = (worldPos - W.more[1].xyz) * vec3f(0.45, 0.7, 0.45);
  let re = (worldPos - W.more[2].xyz) * vec3f(0.45, 0.7, 0.45);
  let onBody = 1.0 - smoothstep(1.0, 1.4, min(min(dot(rb, rb), dot(rc, rc)), min(dot(rd, rd), dot(re, re))));
  let lod = max(log2(max(dist, 1e-3)) + W.caus.y, 0.0) + cw.w + W.caus.z * far + W.tabP.w * onBody;
  let c = textureSampleLevel(wCausRecv, wSampRepeat, wQ(worldPos) / W.caus.x, lod).xy;
  //
  let face = smoothstep(-0.2, 0.6, dot(N, W.sunDirW.xyz));
  let wall = mix(1.0, smoothstep(W.look4.x, W.look4.y, N.y), W.look.x);
  let g0 = max(dot(c - 1.0, cw.xy), -0.8);
  //
  let g = g0 / (1.0 + 0.2 * max(g0, 0.0));
  return vec3f(1.0 + g * face * wall * (1.0 - W.caus.w * far) * (1.0 - W.tabP.z * onBody));
}
`;

export const SURGE_WGSL = `
//
fn wSurgeEval(p: vec3f, wantDisp: bool) -> vec3f {
  let h = clamp(-wBottomHeight(p.xz), 2.0, 40.0);
  let zb = clamp(p.y + h, 0.0, h);
  let t = frame.camPos.w;
  var v = vec3f(0.0);
  for (var j = 0; j < 5; j++) {
    let A = W.swell[2 * j]; let B = W.swell[2 * j + 1];
    let omega = A.z; let k = B.w;
    //
    let mu = omega * omega * h / 9.81;
    var kh = mu / sqrt(tanh(mu));
    for (var it = 0; it < 2; it++) { let th = tanh(kh); kh -= (kh * th - mu) / (th + kh * (1.0 - th * th)); }
    let kl = kh / h;
    let psi = omega * t - dot(A.xy, p.xz) + B.x;
    let sh = sinh(min(kh, 20.0));
    let ch = cosh(min(kl * zb, 20.0)) / sh;
    let sv = sinh(min(kl * zb, 20.0)) / sh;
    var hc = cos(psi); var hs = sin(psi);
    var ihc = sin(psi) / omega; var ihs = cos(psi) / omega;
    if (j == 0) {
      let sk = W.surge.y;
      hc += sk * cos(2.0 * psi); hs += sk * sin(2.0 * psi);
      ihc += sk * sin(2.0 * psi) / (2.0 * omega); ihs += sk * cos(2.0 * psi) / (2.0 * omega);
    }
    let aw = A.w * omega;
    let dir = B.yz;
    if (wantDisp) {
      v += vec3f(aw * ch * ihc * dir.x, aw * sv * ihs, aw * ch * ihc * dir.y);
    } else {
      v += vec3f(aw * ch * hc * dir.x, -aw * sv * hs, aw * ch * hc * dir.y);
    }
  }
  if (!wantDisp) {
    let z0 = W.surge2.z;
    let prof = min(log((zb + z0) / z0) / log((1.0 + z0) / z0), 1.6);
    v += vec3f(W.surge2.x, 0.0, W.surge2.y) * W.surge.z * prof;
  }
  return v;
}
`;

export const LIGHT_API_WGSL = `
fn surfaceSurge(worldPos: vec3f) -> vec3f { return wSurgeEval(worldPos, false); }
fn surgeDisplacement(worldPos: vec3f) -> vec3f { return wSurgeEval(worldPos, true); }

//
fn wViewCoord(worldPos: vec3f) -> vec3f {
  let cp = frame.viewProj * vec4f(worldPos, 1.0);
  let ndc = cp.xy / max(cp.w, 1e-3);
  return vec3f(ndc * vec2f(0.5, -0.5) + 0.5, distance(worldPos, frame.camPos.xyz));
}
//
//
struct WCell { a: vec2f, b: vec2f, f: f32 };
fn wCell(q: vec3f) -> WCell {
  let z = sqrt(clamp(q.z / W.vol.x, 0.0, 1.0)) * 63.0;
  let i = min(floor(z), 62.0);
  let uv = clamp(q.xy, W.vol.yz, 1.0 - W.vol.yz);
  let j = vec2f(i, i + 1.0);
  let row = floor(j / 8.0);
  let t = (vec4f(j - row * 8.0, row).xzyw + uv.xyxy) * vec2f(0.125, W.vol.w).xyxy;
  return WCell(t.xy, t.zw, z - i);
}
fn wCellAt(c: WCell, block: f32) -> vec4f {
  let o = vec2f(0.0, block * 8.0 * W.vol.w);
  return mix(textureSampleLevel(wAtlas, wSampClamp, c.a + o, 0.0), textureSampleLevel(wAtlas, wSampClamp, c.b + o, 0.0), c.f);
}

fn mediumTransmittance(worldPos: vec3f) -> vec3f {
  return wColGain(distance(worldPos, frame.camPos.xyz));
}

fn applyMediumForward(color: vec3f, worldPos: vec3f) -> vec3f {
  let q = wViewCoord(worldPos);
  let c = wCell(q);
  return max(wFinish(color, wCellAt(c, 0.0), q.z) + wCellAt(c, 1.0).rgb, vec3f(0.0));
}
//
struct WMedium { T: vec4f, L: vec4f };
fn wMedium(o: vec3f, v: vec3f, r: f32) -> WMedium {
  let c = wCellAt(wCell(vec3f(wViewCoord(o + v * r).xy, r)), 0.0).rgb;
  return WMedium(exp(-W.betaD * wPath(r)), max(vec4f(dot(W.veilInv[0].xyz, c), dot(W.veilInv[1].xyz, c), dot(W.veilInv[2].xyz, c), dot(W.veilInv[3].xyz, c)), vec4f(0.0)));
}
//
fn applyMedium(color: vec3f, worldPos: vec3f) -> vec3f { return color; }

//
fn backgroundRadiance(dir: vec3f) -> vec3f {
  let u = fract(atan2(dir.z, dir.x) / TAU);
  let v = clamp(dir.y * 0.5 + 0.5, W.vol.z, 1.0 - W.vol.z);
  return textureSampleLevel(wAtlas, wSampClamp, vec2f(u, (16.0 + v) * W.vol.w), 0.0).rgb;
}
`;

export function lightingWGSL() {
  return (
    WATER_STRUCT_WGSL +
    LIGHT_BINDINGS_WGSL +
    BANDS_WGSL +
    FLOOR_WGSL +
    PHASE_WGSL +
    LIGHT_CORE_WGSL +
    CAUSTIC_WGSL +
    SURGE_WGSL +
    LIGHT_API_WGSL
  );
}
