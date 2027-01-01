export const COMMON = /* wgsl */ `
struct SrU { map: vec4f, rip: vec4f, misc: vec4f, surf: vec4f };
@group(3) @binding(0) var<uniform> srU: SrU;
@group(3) @binding(1) var srMapT: texture_2d_array<f32>;
@group(3) @binding(2) var srBedN: texture_2d_array<f32>;
@group(3) @binding(3) var srSwT: texture_2d_array<f32>;
@group(3) @binding(4) var srSurfT: texture_2d<f32>;
@group(3) @binding(5) var srAirT: texture_2d<f32>;

fn srMap(p: vec2f, l: i32) -> vec4f { return textureSampleLevel(srMapT, clp, (p - srU.map.xy) * srU.map.z, l, 0.0); }
fn srIn(p: vec2f) -> f32 {
  let uv = (p - srU.map.xy) * srU.map.z; let e = min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y));
  return smoothstep(0.0, 0.03, e);
}

fn srSwLayer(sl: f32) -> i32 { return i32(clamp(floor(log2(max(sl, 0.1) / 0.12) / 0.9 + 0.5), 0.0, 3.0)); }
fn srSwPhase(p: vec2f) -> f32 {
  return nz(p / 61.0, 3.0).r * 1.6 + nz(p / 23.0, 3.0).g * 0.5 + dot(p, U.wind.xy) * -0.02;
}
fn srSwAmp(f: vec4f, p: vec2f) -> f32 {
  return $srRun * mix(0.55, 1.3, saturate(f.z * 1.4)) * (0.75 + 0.9 * (nz(p / 37.0, 2.0).g + 0.3));
}
fn srSwash(p: vec2f, sl: f32, t: f32) -> vec4f {
  let u = fract(t / 16.0 + srSwPhase(p));
  return textureSampleLevel(srSwT, rep, vec2f(u, 0.5 / 33.0), srSwLayer(sl), 0.0);
}
fn srSwAge(p: vec2f, sl: f32, t: f32, hn: f32) -> f32 {
  let u = fract(t / 16.0 + srSwPhase(p));
  let v = (1.5 + saturate((hn + 1.0) / 2.5) * 31.0) / 33.0;
  return textureSampleLevel(srSwT, rep, vec2f(u, v), srSwLayer(sl), 0.0).x;
}

fn srLevel(p: vec2f, f: vec4f) -> f32 {
  let m = srMap(p, 0);
  let near = 1.0 - smoothstep(1.5, 7.0, abs(m.x));
  if (near <= 0.0) { return 0.0; }
  let sw = srSwash(p, m.z, U.cam.w);
  let lv = mix(sw.x, sw.y, smoothstep(0.0, 2.0, m.x));
  return clamp(lv, -0.6, 1.3) * srSwAmp(f, p) * near;
}

fn srLiftW(p: vec2f, f: vec4f, dist: f32) -> f32 {
  return $srOn * $srCut * (1.0 - smoothstep(4.0, 11.0, abs(f.y))) * smoothstep(0.3, 0.7, f.z) * (1.0 - smoothstep(250.0, 400.0, dist)) * srIn(p) * (1.0 - smoothstep(18.0, 30.0, U.misc.w));
}
fn srCutLevel(p: vec2f, f: vec4f, foot: f32) -> f32 {
  let t = U.cam.w;
  let wv = h0(p * U.b0.x, 1.0, 0.0) / max(U.b0.w, 1e-3);
  let m = srMap(p, 0);
  let sw = srSwash(p, m.z, t);
  let lobe = nz(p / 23.0, log2(max(foot * 22.0, 1.0)));
  let g2 = nz(p / 9.7 + vec2f(t * 0.015, t * 0.008), log2(max(foot * 53.0, 1.0)));
  let g3 = nz(p / 4.1 - vec2f(t * 0.02, 0.0), log2(max(foot * 125.0, 1.0)));
  let sc = 0.6 - abs(g2.r + g2.g * 0.5) * 5.0;
  let x = lobe.r * 2.5 + lobe.g * 1.5 + sc * 0.8 + g3.r * 0.8 + wv * 0.5 + sw.x * 0.4;
  return $srCutM + $srCutA * x / (1.0 + abs(x));
}

fn skW(p: vec2f) -> f32 {
  if ($skOn <= 0.0 || $lhOn <= 0.0 || $srOn <= 0.0 || $srCut <= 0.0) { return 0.0; }
  return (1.0 - smoothstep(11.0, 16.0, distance(p, vec2f($lhX, $lhZ)))) * (1.0 - smoothstep(18.0, 30.0, U.misc.w));
}
fn skLevel(p: vec2f, foot: f32) -> f32 {
  let t = U.cam.w;
  let o = p - vec2f($lhX, $lhZ);
  let q = mix(o, normalize(o + vec2f(1e-4, 0.0)) * 6.0, $skRing) / $skS;
  let a = nz(q / 9.0 + vec2f(0.21, 0.63), log2(max(foot * 57.0, 1.0)));
  let b = nz(q / 5.0 + vec2f(0.4, 0.1), log2(max(foot * 100.0, 1.0)));
  let c = nz(q / 14.0 + vec2f(t * 0.012, -t * 0.009), 1.0);
  let wv = h0(p * U.b0.x, 1.5, 0.0) / max(U.b0.w, 1e-3);
  let x = a.r * 4.0 + a.g * 2.0 + b.a * 2.5 + $skW * (c.r * 5.0 + wv * 0.6);
  return max($skM + $skA * x / sqrt(1.0 + x * x), $skFloor);
}

fn srWeight(p: vec2f, f: vec4f, dist: f32, mu: f32) -> f32 {
  if ($srOn <= 0.0 || srU.misc.w <= 0.0) { return 0.0; }
  let nearC = 1.0 - smoothstep($srFar * 0.6, $srFar, dist);
  if (nearC <= 0.0) { return 0.0; }
  let m = srMap(p, 0);
  let shore = 1.0 - smoothstep(3.0, 12.0, m.x);
  let w = max(m.w, shore * $srOpen);
  return saturate(w) * nearC * smoothstep(0.035, 0.075, mu) * srIn(p) * $srOn * (1.0 - smoothstep(18.0, 30.0, U.misc.w));
}

var<private> srG: f32 = 0.0;
var<private> srGap: f32 = 1e3;
var<private> skGap: f32 = 1e3;
fn srFetch(tx: texture_2d<f32>, uv: vec2f) -> vec4f {
  let hs = 0.5 / vec2f(textureDimensions(tx));
  return textureSampleLevel(tx, clp, clamp(uv * srU.surf.xy, hs, srU.surf.xy - hs), 0.0);
}
fn srOver(g: vec4f, uvS: vec2f, hasBed: bool, gapV: f32, zS: f32) -> vec3f {
  var c = g.rgb / g.a;
  if (hasBed && gapV < 2.0) {
    let S = worldFromDepth(uvS, zS);
    let above = S.y - terrainHeight(S.xz);
    if (above > 0.1) {
      let objW = smoothstep(0.1, 0.25, above) * (1.0 - smoothstep(1.0, 2.0, gapV)) * max(1.0 - smoothstep(1.0, 2.5, srMap(S.xz, 1).x), smoothstep(0.5, 0.8, above));
      let tk = exp(-vec3f(0.75, 0.7, 1.3) * max(gapV, 0.0) * $srKd) * 0.7;
      c = mix(c, sceneColor(uvS) * tk * $srTrans + c * (1.0 - tk * 0.6), objW);
    }
  }
  return c;
}
fn srF(c0: f32) -> f32 { let c = clamp(c0, 1e-3, 1.0); return 0.0204 + 0.9796 * exp(-5.15 * c) * (1.0 - c); }
`;

export const COLOR = /* wgsl */ `
  //
  //
  let skw = select(0.0, skW(i.rest), srU.surf.w > 0.0);
  if (skw > 0.5) {
    if (hasBed && gapV < 1.0) {
      let Sc = worldFromDepth(uvS, zS);
      skGap = skLevel(Sc.xz, minor) - Sc.y;
      if (skGap < 0.0) { discard; }
      //
      let wn = nz(Sc.xz / 6.0 + 0.3, log2(max(minor * 80.0, 1.0)));
      let dd = $skD * clamp(1.0 + wn.r * 3.0 + wn.a * 1.5, 0.3, 1.8);
      let u = exp(-skGap / dd) * $skSee * (1.0 - smoothstep(150.0, 300.0, dist));
      let sc = sceneColor(uvS);
      let lim = lum(Ein) * 0.3;
      let rk2 = mix(vec3f(lum(sc)), sc, $skSat) * vec3f(0.95, 1.0, 0.85);
      let seen = (rk2 / (1.0 + lum(rk2) / max(lim, 1e-5))) * $skG;
      col = mix(col, seen + col * 0.35, u);
    }
    if ($skF > 0.0 && dist < 300.0 && mu < 0.3) {
      //
      let o = i.rest - vec2f($lhX, $lhZ);
      let fq = normalize(o + vec2f(1e-4, 0.0)) * 6.0;
      let fn3 = nz(fq / 7.0 + vec2f(0.7, 0.2), log2(max(minor * 70.0, 1.0)));
      let fh = $skFH * clamp(1.0 + $skFV * (fn3.r * 5.0 + fn3.a * 2.0), 0.15, 2.0);
      let px = 1.0 / frame.resolution.y;
      var acc = vec3f(0.0); var wsum = 0.0;
      for (var k = 1; k <= 4; k++) {
        let fk = f32(k) / 4.0;
        let uvk = uvS - vec2f(0.0, max(fh * fk / minor, f32(k)) * px);
        let zk = sceneDepthRaw(uvk);
        if (zk > 0.0) {
          let Q = worldFromDepth(uvk, zk);
          if (Q.y > -0.06 && distance(Q.xz, vec2f($lhX, $lhZ)) < 10.5 && Q.y < 0.6) {
            let w = 1.25 - fk; acc += sceneColor(uvk) * w; wsum += w;
          }
        }
      }
      if (wsum > 0.0) {
        let sc = acc / wsum;
        let lim = lum(Ein) * 0.25;
        let rk3 = mix(vec3f(lum(sc)), sc, $skFS) * vec3f(1.0, 1.0, 0.85);
        let seen = rk3 / (1.0 + lum(rk3) / max(lim, 1e-5)) * $skFG;
        let brk = clamp(0.75 + dot(big, Vh) * 3.0, 0.4, 1.2);
        col = mix(col, seen + col * $skFK, saturate(wsum / 2.5 * $skF * brk) * (1.0 - smoothstep(0.12, 0.3, mu)) * (1.0 - smoothstep(150.0, 300.0, dist)));
      }
    }
  } else if (srU.surf.w > 0.0 && i.info.x > 0.01 && hasBed && gapV < 0.6 && abs(f.y) < 12.0) {
    let Sc = worldFromDepth(uvS, zS);
    if (srLiftW(i.rest, f, dist) > 0.5 && srWeight(i.rest, f, dist, mu) < 0.5) {
      srGap = srCutLevel(Sc.xz, f, minor) - Sc.y;
      if (srGap < 0.0) { discard; }
      //
      if (srGap < 0.3) {
        let wn = nz(Sc.xz / 7.0, log2(max(minor * 70.0, 1.0)));
        let under = 1.0 - smoothstep(0.0, max(0.03 + (wn.r * 0.5 + wn.g * 0.3 + wn.a * 0.3) * 0.25, 0.005) * $srWash, srGap);
        let sc = sceneColor(uvS);
        col = mix(col, mix(col * 0.6, mix(vec3f(lum(sc)), sc, 0.8) * vec3f(0.52, 0.56, 0.49), 0.5), under * under * 0.8 * (1.0 - smoothstep(150.0, 300.0, dist)));
      }
    }
  }
  if (srU.surf.z > 0.0 && f.y < 52.0) {
    let srA = $srOn * $srAir * smoothstep(14.0, 30.0, U.misc.w) * smoothstep(0.06, 0.14, mu) * srIn(i.rest) * (1.0 - smoothstep(44.0, 52.0, f.y));
    if (srA > 0.002) {
      let B = srFetch(srAirT, uvS + vec2f(dot(big, side), dot(big, Vh) * mu) * 2.0 / (dist * frame.pixelAngle * frame.resolution));
      //
      let deep = mix(vec3f($bodyR, $bodyG, $bodyB), vec3f(0.0045, 0.0075, 0.0055) * $topB, topW) * $bodyK * Ein;
      let keep = max(col - max(body - deep, vec3f(0.0)) * (1.0 - F), vec3f(0.0));
      let fxa = $fxOn * (1.0 - topW);
      let kp = mix(keep, vec3f(lum(keep)), B.a * $srAirDs * (1.0 - topW) * mix(1.0, $fxDs, fxa)) * mix(1.0, mix($srAirS, 1.0, fxa * 0.6), B.a);
      col = mix(col, kp + B.rgb * (1.0 - F), srA);
    }
  }
  if (srU.misc.w > 0.0) {
    let g = srFetch(srSurfT, uvS);
    srG = g.a;
    if (g.a > 0.002) { col = mix(col, srOver(g, uvS, hasBed, gapV, zS), g.a); }
  }
`;

export const WET = /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) k: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((k << 1u) & 2u), f32(k & 2u)) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) fc: vec4f) -> SurfaceOut {
  let uv = screenUV(fc);
  let z = sceneDepthRaw(uv);
  if (z <= 0.0) { discard; }
  let S = worldFromDepth(uv, z);
  if (S.y > 1.1 || S.y < -0.25) { discard; }
  let f = field(S.xz);
  if (f.y < -25.0 || f.y > 40.0) { discard; }
  let dist = distance(S, frame.camPos);
  let px = dist * frame.pixelAngle;
  let t = U.cam.w;
  let built = smoothstep(0.15, 0.4, S.y - terrainHeight(S.xz));
  let ex = saturate(f.z);

  let lod = log2(max(px / 0.01, 1.0));
  let q = S.xz / 10.24 + vec2f(S.y * 0.05, S.y * 0.03);
  let g1 = textureSampleLevel(srBedN, rep, q, 0, lod);
  let g2 = textureSampleLevel(srBedN, rep, q * 2.7 + 0.4, 1, lod + 1.4);
  let nn = nz(S.xz / 9.0, log2(max(px * 57.0, 1.0)));
  let crack = saturate((0.85 - g1.a) * 3.0);

  let bandTop = $srBand * mix(0.7, 1.5, ex) * (1.0 + nn.g * 1.4) + (g1.b - 0.25) * 0.25 + (g2.b - 0.25) * 0.2;
  let farK = smoothstep(0.4, 0.8, ex);
  let band = (1.0 - smoothstep(bandTop * 0.6, bandTop, S.y - crack * 0.08)) * $srBandK * (1.0 - built * 0.6) * mix(1.0, $srBandX, farK);
  let fringeTop = 0.07 + 0.06 * (nn.r + 0.3) + (g2.b - 0.25) * 0.15;
  let fringe = (1.0 - smoothstep(fringeTop * 0.5, fringeTop, S.y)) * smoothstep(-0.1, 0.15, nn.a + nn.r * 0.7 + (g2.b - 0.25)) * $srFringe * (1.0 - built);

  let amp = srSwAmp(f, S.xz) * mix(1.0, 0.4, built);
  let closeW = 1.0 - smoothstep(80.0, 160.0, dist);
  let yEff = S.y - (crack * 0.02 + (g1.b - 0.25) * 0.04) * $srCav;
  let damp = (1.0 - smoothstep(amp * 0.9, amp * 1.6 + 0.12 + nn.g * 0.2, yEff));

  let rimK = $fxOn * smoothstep(14.0, 30.0, U.misc.w);
  var rim = 1.0;
  if (rimK > 0.0) {
    let rn = nz(S.xz / 70.0 + 0.37, 1.0);
    rim = mix(1.0, $fxRim * 1.6 * smoothstep(-0.15, 0.2, rn.r + rn.g * 0.5), rimK);
  }
  let wAll = max(max(band, damp * $wet), fringe);
  if (wAll <= 0.003) { discard; }

  let c = sceneColor(uv);
  let air = airLight(S);
  let c0 = max(c - air.inscatter, vec3f(0.0)) / max(air.transmittance, vec3f(0.05));
  let lumc = lum(c0);
  let wetc = max(mix(vec3f(lumc), c0, 1.25), vec3f(0.0)) * 0.55;
  var wc = mix(c0, wetc, damp * $wet * 1.6 * (1.0 - built * 0.5) * mix(1.0, 0.4, rimK));
  wc = mix(wc, wc * vec3f(0.42, 0.40, 0.36), min(band * rim, 1.0));
  wc = mix(wc, lumc * vec3f(0.75, 0.85, 0.28) * 0.8, fringe * 0.7 * min(rim, 1.0));

  let gk = $srGloss * closeW * (1.0 - built) * (1.0 - farK);
  let hn = yEff / max(amp, 1e-3);
  if (gk > 0.01 && hn < 1.5) {
    let age = srSwAge(S.xz, srMap(S.xz, 0).z, t, hn);
    let cav = crack * 0.7 + (g2.b - 0.25) * 0.8;
    let film = exp(-age / ($srDry * (1.0 + cav * 2.0))) * (1.0 - smoothstep(1.0, 1.5, hn));
    let hold = smoothstep(0.35, 0.75, film + (0.25 - g2.b) * 2.0 + crack * 0.3);
    if (hold > 0.01) {
      let pert = (g1.rg * 2.0 - 1.0) * 0.5 + (g2.rg * 2.0 - 1.0) * 0.3;
      let Nw = normalize(terrainNormal(S.xz) + vec3f(pert.x, 0.0, pert.y));
      let gl = hold * smoothstep(0.55, 0.9, Nw.y) * gk;
      if (gl > 0.01) {
        let V = (frame.camPos - S) / dist;
        let Fw = min(srF(dot(Nw, V)), 0.5);
        let rc = skyR(reflect(-V, Nw), 0.2) * $srSky;
        wc = wc * (1.0 - Fw * gl) + rc * Fw * gl;
      }
    }
  }
  return makeOutputLit(wc * air.transmittance + air.inscatter, 1.0, S, S, 0.3 * closeW, 0.5);
}
`;

export const BED = /* wgsl */ `const SR_TILE = 10.24;
fn srLut(H: f32, muv: f32, az: f32, l: i32) -> vec4f {
  let x = (sqrt(saturate(H / 8.0)) * 23.0 + 0.5) / 24.0;
  let e = saturate((muv - 0.67) / 0.33) * 7.0; let e0 = floor(min(e, 6.0)); let fe = e - e0;
  let a = saturate(az) * 5.0;
  let y0 = (e0 * 6.0 + a + 0.5) / 48.0;
  return mix(textureSampleLevel(srLutT, clp, vec2f(x, y0), l, 0.0), textureSampleLevel(srLutT, clp, vec2f(x, y0 + 0.125), l, 0.0), fe);
}
fn srLut1(H: f32, muv: f32, l: i32) -> vec4f {
  let x = (sqrt(saturate(H / 8.0)) * 23.0 + 0.5) / 24.0;
  let e = floor(saturate((muv - 0.67) / 0.33) * 7.0 + 0.5);
  return textureSampleLevel(srLutT, clp, vec2f(x, (e * 6.0 + 2.5) / 48.0), l, 0.0);
}

struct SrBed { l0: i32, l1: i32, l2: i32, sc: f32 };
fn srOff(l: i32) -> vec2f { return vec2f(f32(l) * 0.31, f32(l) * 0.57); }
fn srPick(p: vec2f, sc: f32) -> SrBed {
  var w = srMap(p, 2);
  var o: SrBed; o.sc = 1.0 / (SR_TILE * sc);
  var ids = vec3i(0);
  for (var n = 0; n < 3; n++) {
    var bi = 0; var bv = w.x; for (var i = 1; i < 4; i++) { if (w[i] > bv) { bv = w[i]; bi = i; } }
    ids[n] = bi; w[bi] = -1.0;
  }
  o.l0 = ids.x; o.l1 = ids.y; o.l2 = ids.z;
  return o;
}
fn srLH(l: i32, p: vec2f, sc: f32, lod: f32, w: f32) -> f32 {
  return textureSampleLevel(srBedN, rep, p * sc + srOff(l), l, lod).b * 1.2 - 0.3 - (1.0 - w) * 0.6;
}
fn srBedH(b: SrBed, p: vec2f, lod: f32) -> f32 {
  let w = srMap(p, 2);
  var h = srLH(b.l0, p, b.sc, lod, w[b.l0]);
  if (w[b.l0] < 0.999 || w[b.l1] > 0.3) {
    h = max(h, srLH(b.l1, p, b.sc, lod, w[b.l1]));
    if (w[b.l2] > 0.2) { h = max(h, srLH(b.l2, p, b.sc, lod, w[b.l2])); }
  }
  return h;
}

struct SrOut { col: vec3f, G: f32 };

fn srFinish(below: vec3f, H: f32, muv: f32, azs: f32, Es: vec3f, Ek: vec3f) -> vec3f {
  let Hc = H * $srKd * ($kdK / 1.7);
  let colm = (srLut(Hc, muv, azs, 0).rgb * Es + srLut1(Hc, muv, 1).rgb * Ek) * $srScat;
  var bl = below * mix(1.0, $srDeepB, smoothstep(0.5, 1.6, Hc));
  bl = bl / (1.0 + lum(bl) / $srBedCap);
  let c = (bl + colm) * $srTrans;
  let y = lum(c);
  let muted = mix(mix(vec3f(y), c, $srBodySat), y * vec3f(1.0 + $srTint, 1.0, 1.0 - $srTint * 1.3), $srOlive * mix(0.5, 1.0, smoothstep(0.2, 1.0, Hc)));
  return max(muted, vec3f(0.0)) * vec3f(1.0 + $srWarm, 1.0, 1.0 - $srWarm * 0.5);
}
fn srChan(p: vec2f, H0: f32) -> f32 {
  let m3 = srMap(p, 3); return $srChan * m3.y + H0 * ($srDepth - 1.0 + m3.x * $srMac * smoothstep(0.0, 0.6, H0));
}
fn srAzim(V: vec3f) -> f32 {
  let Lh = normalize(frame.sunDir.xz + vec2f(1e-5, 0.0)); let vh = normalize(-V.xz + vec2f(1e-5, 0.0));
  return mix(0.6, acos(clamp(dot(vh, Lh), -1.0, 1.0)) / WPI, $srAz);
}
fn srSkyIn(P: vec3f) -> vec3f {
  return mix(frame.skyColor, ambientLight(P + vec3f(0.0, 0.5, 0.0), vec3f(0.0, 1.0, 0.0)), $srAmb) * 0.93;
}

fn srBody(P: vec3f, V: vec3f, H0: f32, foot: f32, sh: f32, t: f32) -> SrOut {
  var o: SrOut;
  let L = frame.sunDir;
  let rf = refract(-V, vec3f(0.0, 1.0, 0.0), 0.746);
  let muv = max(-rf.y, 0.6);
  let dir = rf.xz / muv;
  let vh = normalize(-V.xz + vec2f(1e-5, 0.0));
  let azs = srAzim(V);
  let Ein_s = frame.sunColor * max(L.y, 0.0) * (1.0 - fres(L.y)) * sh;
  let Ein_k = srSkyIn(P);
  let chan = srChan(P.xz, H0);
  var Hm = H0;
  let Hk = $srKd * ($kdK / 1.7);
  o.G = H0;
  var H = max(Hm + chan, 0.0);
  var bed = vec3f(0.0); var veil = vec3f(0.0);
  if (H * Hk < 5.0) {
    let sc = $srBedS;
    let p0 = P.xz + dir * Hm;
    let b = srPick(p0, sc);
    Hm = max(-terrainHeight(p0), 0.0);
    let p1 = P.xz + dir * Hm; Hm = max(-terrainHeight(p1), 0.0);
    let texel = 0.01 * sc;
    let blur = Hm * $srBlur;
    let lod = log2(max((foot / sqrt(max(V.y, 0.25)) * 0.8 + blur) / texel, 1.0));
    let rel = $srRel * sc * smoothstep(0.0, 0.6 * sc, Hm);
    var hp = p0; var hh = 0.0;
    let top = 0.5 * rel; let bot = -0.25 * rel;
    if (lod < 5.0 && $srSteps > 0.5) {
      let z0 = max(Hm - top, 0.0); let z1 = Hm - bot;
      let n = i32($srSteps); let dz = (z1 - z0) / f32(n);
      var za = z0; var ga = 1.0; var hit = false;
      let ml = max(lod, 1.0);
      for (var i = 0; i <= n; i++) {
        let z = z0 + dz * f32(i);
        let g = (Hm - z) - srBedH(b, P.xz + dir * z, ml) * rel;
        if (g < 0.0) {
          var lo = za; var hi = z; var glo = ga; var ghi = g;
          for (var r = 0; r < 3; r++) {
            let zm = mix(lo, hi, clamp(glo / max(glo - ghi, 1e-5), 0.1, 0.9));
            let gm = (Hm - zm) - srBedH(b, P.xz + dir * zm, ml) * rel;
            if (gm < 0.0) { hi = zm; ghi = gm; } else { lo = zm; glo = gm; }
          }
          H = hi; hit = true; break;
        }
        za = z; ga = g;
      }
      if (!hit) { H = z1; }
      hp = P.xz + dir * H;
    } else {
      hh = srBedH(b, p0, lod) * rel; H = max(Hm - hh, 0.0); hp = P.xz + dir * H;
    }
    let bgx = vec2f(-vh.y, vh.x) * (foot * 0.8 + blur) * b.sc;
    let bgy = vh * (min(foot / max(V.y, 0.2), foot * 3.0) * 0.8 + blur) * b.sc;
    let bw = srMap(hp, 2);
    var lay = b.l0; var uv = hp * b.sc + srOff(lay);
    var nd = textureSampleLevel(srBedN, rep, uv, lay, lod);
    var cd = textureSampleGrad(srBedC, rep, uv, lay, bgx, bgy);
    var hb0 = nd.b * 1.2 - 0.3 - (1.0 - bw[lay]) * 0.6;
    if (bw[b.l0] < 0.999 || bw[b.l1] > 0.3) {
      for (var n = 0; n < 2; n++) {
        let l = select(b.l1, b.l2, n == 1);
        if (bw[l] <= 0.2) { continue; }
        let u1 = hp * b.sc + srOff(l);
        let n1 = textureSampleLevel(srBedN, rep, u1, l, lod);
        let h1 = n1.b * 1.2 - 0.3 - (1.0 - bw[l]) * 0.6;
        let k = smoothstep(-0.04, 0.04, h1 - hb0);
        if (k > 0.0) {
          cd = mix(cd, textureSampleGrad(srBedC, rep, u1, l, bgx, bgy), k); nd = mix(nd, n1, k);
          if (k > 0.5) { lay = l; uv = u1; }
        }
        hb0 = max(hb0, h1);
      }
    } else if (cd.a > 0.3 && lod < 4.0) {
      let sw = vec2f(sin(t * 2.1 + hp.x * 1.3 + hp.y * 0.7), cos(t * 1.7 + hp.y * 1.1)) * 0.02 * cd.a * b.sc;
      cd = textureSampleGrad(srBedC, rep, uv + sw, lay, bgx, bgy);
    }
    let nxz = (nd.rg * 2.0 - 1.0) * $srNrm;
    let nb = normalize(vec3f(nxz.x, sqrt(max(1.0 - dot(nxz, nxz), 0.05)), nxz.y));
    let ao = mix(1.0, nd.a, $srAO);
    var alb = cd.rgb * $srAlb;
    alb = max(mix(vec3f(lum(alb)), alb, $srBedSat), vec3f(0.0));

    let Lw = -refract(-L, vec3f(0.0, 1.0, 0.0), 0.746);
    o.G = H;
    H = max(H + chan, 0.0);
    let He = H * Hk;
    let c0 = srLut1(He, muv, 0);
    let dfr = c0.a;
    var vis = 1.0;
    if (lod < 4.5 && sh > 0.05) {
      let sd = Lw.xz / max(Lw.y, 0.3);
      let hb = hb0 * rel;
      for (var i = 1; i <= 4; i++) {
        let r = 0.05 * f32(i * i) * sc * 0.6 + 0.02;
        let hq = srBedH(b, hp + sd * r, max(lod, 1.5)) * rel;
        vis = min(vis, saturate(1.0 - (hq - hb - r) / (0.02 + r * 0.25)));
      }
      vis = mix(1.0, vis, $srShadow);
    }
    let ndl = max(dot(nb, Lw), 0.0) / max(Lw.y, 0.3);
    var shb = sh;
    if ($srShadow > 0.0 && H > 0.15) {
      let e = hp + Lw.xz / max(Lw.y, 0.3) * H; shb = sunShadowFast(vec3f(e.x, 0.15, e.y));
    }
    var caus = 1.0;
    if ($srCaus > 0.0 && H < 1.6 && lod < 4.0) {
      let e = hp + Lw.xz / max(Lw.y, 0.3) * H;
      let c = srU.rip.xy; let s = srU.rip.z * $srRipS * 1.6;
      let q = srRot(e, c) * s; let d = 0.06 * s;
      let cl = 1.5 + H * 2.0;
      let s0 = textureSampleLevel(srRipT, rep, q, cl).yz;
      let sx1 = textureSampleLevel(srRipT, rep, q + vec2f(d, 0.0), cl).y;
      let sy1 = textureSampleLevel(srRipT, rep, q + vec2f(0.0, d), cl).z;
      let div = (sx1 - s0.x + sy1 - s0.y) / 0.06;
      let foc = 1.0 / max(1.0 + 0.25 * H * div * $srCaus * 4.0, 0.35);
      caus = mix(1.0, min(foc, 2.5), smoothstep(0.03, 0.25, H) * (1.0 - smoothstep(0.6, 1.6, H)));
    }
    let sunK = mix(ao, ndl * vis * caus, dfr * $srDir);
    let Es = frame.sunColor * max(L.y, 0.0) * (1.0 - fres(L.y)) * shb;
    let ts = srLut1(He, muv, 2).rgb; let tk = srLut1(He, muv, 3).rgb;
    bed = alb * (ts * Es * sunK + tk * Ein_k * ao * (0.6 + 0.4 * nb.y));
    let mean = textureSampleLevel(srBedC, rep, uv, lay, 6.0).rgb * $srAlb;
    veil = mean * (srLut1(He, muv, 4).rgb * Es + srLut1(He, muv, 5).rgb * Ein_k) * $srVeil;
    if ($srDbg == 1.0) { o.col = alb * (ndl * vis * 0.8 + 0.2) * ao * 2.0; return o; }
  }
  o.col = srFinish(bed + veil, H, muv, azs, Ein_s, Ein_k);
  return o;
}
`;

export const SURF = /* wgsl */ `
@group(1) @binding(9) var srSwT: texture_2d_array<f32>;
@group(1) @binding(10) var srGeoT: texture_2d<f32>;
@group(1) @binding(11) var nzT: texture_2d<f32>;
@group(1) @binding(12) var fldT: texture_2d<f32>;
@group(1) @binding(13) var waveT: texture_2d<f32>;
@group(1) @binding(14) var srHouseT: texture_2d<f32>;
struct SrBase { cam: vec4f, misc: vec4f, wind: vec4f, b0: vec4f, fld: vec4f };
var<private> U: SrBase;
fn srSetup() {
  U.cam = vec4f(frame.camPos, G.a.x); U.misc = vec4f(G.a.z, 0.0, 0.0, G.a.y); U.wind = vec4f(srU.rip.xy, 0.0, 0.0);
  U.b0 = vec4f(G.b.z, 0.0, 0.0, 1.0); U.fld = G.c;
}
fn pcg3(v0: vec3u) -> vec3u {
  var v = v0 * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v;
}
fn rnd3(v: vec3u) -> vec3f { return vec3f(pcg3(v) >> vec3u(8u)) / 16777216.0; }
fn windF(v: vec2f) -> vec2f { let w = U.wind.xy; return vec2f(dot(v, w), dot(v, vec2f(-w.y, w.x))); }
fn nz(uv: vec2f, l: f32) -> vec4f { return textureSampleLevel(nzT, rep, uv, l) - 0.5; }
fn field(p: vec2f) -> vec4f { return textureSampleLevel(fldT, clp, (p - U.fld.xy) * U.fld.z, 0.0); }
fn skyR(d: vec3f, r: f32) -> vec3f { return envRadiance(normalize(vec3f(d.x, max(d.y, 0.01), d.z)), r); }
fn toUV(c: vec4f) -> vec2f { return c.xy / c.w * vec2f(0.5, -0.5) + 0.5; }
fn srIn(p: vec2f) -> f32 {
  let uv = (p - srU.map.xy) * srU.map.z; let e = min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y));
  return smoothstep(0.0, 0.03, e);
}

fn srSwLayer(sl: f32) -> i32 { return i32(clamp(floor(log2(max(sl, 0.1) / 0.12) / 0.9 + 0.5), 0.0, 3.0)); }
fn srSwPhase(p: vec2f) -> f32 {
  return nz(p / 61.0, 3.0).r * 1.6 + nz(p / 23.0, 3.0).g * 0.5 + dot(p, U.wind.xy) * -0.02;
}
fn srSwAmp(f: vec4f, p: vec2f) -> f32 {
  return $srRun * mix(0.55, 1.3, saturate(f.z * 1.4)) * (0.75 + 0.9 * (nz(p / 37.0, 2.0).g + 0.3));
}
fn srSwash(p: vec2f, sl: f32, t: f32) -> vec4f {
  let u = fract(t / 16.0 + srSwPhase(p));
  return textureSampleLevel(srSwT, rep, vec2f(u, 0.5 / 33.0), srSwLayer(sl), 0.0);
}

fn srUnrot(v: vec2f, c: vec2f) -> vec2f { return vec2f(c.x * v.x - c.y * v.y, c.y * v.x + c.x * v.y); }

fn srWeight(p: vec2f, f: vec4f, dist: f32, mu: f32) -> f32 {
  if ($srOn <= 0.0 || srU.misc.w <= 0.0) { return 0.0; }
  let nearC = 1.0 - smoothstep($srFar * 0.6, $srFar, dist);
  if (nearC <= 0.0) { return 0.0; }
  let m = srMap(p, 0);
  let shore = 1.0 - smoothstep(3.0, 12.0, m.x);
  let w = max(m.w, shore * $srOpen);
  return saturate(w) * nearC * smoothstep(0.035, 0.075, mu) * srIn(p) * $srOn * (1.0 - smoothstep(18.0, 30.0, U.misc.w));
}
fn srFoam(coverage: f32) -> vec2f {
  let cv = saturate(coverage); let tau = cv * cv * 2.0; let S = 0.8; let K = 1.9 * 0.06;
  let b = sqrt(K * (K + 2.0 * S)); let e = exp(-2.0 * b * tau);
  let den = (S + K) * (1.0 - e) + b * (1.0 + e);
  return vec2f(S * (1.0 - e) / den, 2.0 * b * sqrt(e) / den);
}
fn fxInlet(p: vec2f) -> f32 {
  if ($fxOn <= 0.0 || $fxR <= 0.0) { return 0.0; }
  let r = max($fxR, 1.0);
  return $fxOn * (1.0 - smoothstep(r * 0.7, r, distance(p, vec2f($fxX, $fxZ))));
}
var<private> fxI: f32 = 0.0;
fn srLively(p: vec2f, t: f32, m: vec4f, m1: vec4f) -> f32 {
  let q = windF(p);
  let n1 = nz((q - vec2f(t * 0.5, 0.0)) / vec2f($srLullS * 0.8, $srLullS * 1.3) + vec2f(0.15, 0.8), 1.0);
  let n2 = nz((q - vec2f(t * 0.7, t * 0.1)) / vec2f(9.0, 14.0) + 0.4, 1.0);
  let lee = (1.0 - smoothstep(1.0, 7.0, m1.x)) * 0.6 + (1.0 - smoothstep(0.5, 4.0, m.x)) * 0.4;
  let v = n1.r * 4.0 + n2.g * 1.6 - lee * $srLee + $srLullB - $fxLull * fxI;
  return smoothstep(-0.25, 0.45, v);
}

fn srRipple(p: vec2f, gx: vec2f, gy: vec2f, t: f32, m: vec4f, m1: vec4f) -> vec4f {
  let q = windF(p);
  let live = srLively(p, t, m, m1);
  let n1 = nz((q - vec2f(t * 0.9, 0.0)) / vec2f(11.0, 22.0), 1.0);
  let n2 = nz((q - vec2f(t * 0.6, t * 0.15)) / vec2f(6.0, 11.0) + 0.4, 1.0);
  let n3 = nz((q - vec2f(t * 0.5, 0.0)) / vec2f(9.0, 14.0) + 0.71, 1.0);
  let n4 = nz((q - vec2f(t * 0.7, 0.0)) / vec2f(3.1, 5.3) + 0.13, 1.0);
  let pw = p + vec2f(n1.g, n3.g) * $srWarp;
  let c = srU.rip.xy; let s = srU.rip.z * $srRipS;
  let a = textureSampleGrad(srRipT, rep, srRot(pw, c) * s, srRot(gx, c) * s, srRot(gy, c) * s);
  let c2 = srRot(c, vec2f(0.8, 0.6)); let s2 = s * 1.7;
  let b = textureSampleGrad(srRipT, rep, srRot(pw, c2) * s2 + 0.37, srRot(gx, c2) * s2, srRot(gy, c2) * s2);
  let c3 = srRot(c, vec2f(0.94, -0.34)); let s3 = s * 0.5;
  let d = textureSampleGrad(srRipT, rep, srRot(pw, c3) * s3 + 0.71, srRot(gx, c3) * s3, srRot(gy, c3) * s3);
  let k = $srRip * mix(1.0, $fxRip, fxI) * mix($srCalm * mix(1.0, $fxCalm, fxI), 1.0, live);
  let fineK = clamp(0.9 + $srPatch * (n2.r * 3.0 - n1.g * 2.0), 0.3, 1.6);
  let bigK = smoothstep(0.0, 0.22, n3.r + n1.g * 0.5 + n4.g * 0.5);
  let grp = clamp(1.0 + n4.a * 3.0 + n4.g * 2.0, 0.3, 1.8);
  let ka = mix(0.9, 1.0 - 0.3 * bigK, live) * mix(1.0, grp, $srGrp);
  let kb = $srFine * mix(1.0, $fxFine, fxI) * fineK * (1.1 - 0.4 * bigK) * mix(0.6, 1.0, live);
  let kd = $srBig * mix(1.1, 0.2 + 1.2 * bigK, live);
  var sl = (srUnrot(a.yz, c) * ka + srUnrot(b.yz, c2) * kb + srUnrot(d.yz, c3) * kd) * k;
  let lostv = (ka * ka * max(a.w - dot(a.yz, a.yz), 0.0) + kb * kb * max(b.w - dot(b.yz, b.yz), 0.0) + kd * kd * max(d.w - dot(d.yz, d.yz), 0.0)) * k * k;
  let foot = length(gx) + length(gy) * 0.3;
  if (m1.y < 7.0 && $srBack > 0.0) {
    var dir = m1.zw; var dd = max(m.x, 0.0); var kr = smoothstep(0.2, 0.8, m.z) * 0.8 + 0.2;
    if (m1.x < dd) {
      let e = srU.map.w;
      let g = vec2f(srMap(p + vec2f(e, 0.0), 1).x - srMap(p - vec2f(e, 0.0), 1).x, srMap(p + vec2f(0.0, e), 1).x - srMap(p - vec2f(0.0, e), 1).x);
      dir = g / max(length(g), 1e-4); dd = m1.x; kr = 1.0;
    }
    let bn = nz(p / 9.0 + vec2f(t * 0.02, 0.0), 1.0);
    let bn2 = nz(p / 3.1, 0.0);
    let fade = exp(-dd / 1.6) * smoothstep(-0.1, 0.25, bn.g + bn2.r * 0.5) * (1.0 - smoothstep(0.04, 0.15, foot));
    let wob = bn.r * 9.0 + bn2.g * 3.0;
    let w1 = cos(dd * 20.0 - t * 14.0 + wob); let w2 = cos(dd * 31.0 - t * 17.4 - wob * 1.3 + 1.0);
    let grp = 0.5 + 0.5 * sin(dd * 2.3 - t * 1.9 + wob * 0.3);
    sl += dir * (w1 * 0.045 + w2 * 0.03) * fade * grp * kr * $srBack * mix(1.0, 0.4, fxI);
  }
  return vec4f(sl, live, lostv);
}

struct SrAir { c: vec3f, T: f32, alg: f32 };
fn srAirBody(P: vec3f, V: vec3f, m: vec4f, foot: f32, sh: f32, top: f32) -> SrAir {
  var o: SrAir;
  let L = frame.sunDir;
  let rf = refract(-V, vec3f(0.0, 1.0, 0.0), 0.746);
  let muv = max(-rf.y, 0.6);
  let p = P.xz + rf.xz / muv * min(max(-m.y, 0.0), 1.5);
  let m3 = srMap(p, 3);
  let algK = max(m3.w, 0.0); let bay = max(-m3.w, 0.0);
  var Hs = m3.z + top * max(m.x - 2.0, 0.0) * $srTopD;
  if (Hs > 6.0 && algK <= 0.0) { return o; }
  let fx = $fxOn * (1.0 - top);
  if (fx > 0.0) {
    let od = srMap(P.xz, 1).zw;
    let sideK = dot(od, vec2f(0.825, 0.565));
    let bn = nz(p / 160.0 + 0.21, 1.0); let bn2 = nz(p / 60.0 + 0.63, 1.5);
    let reach = $fxReach * exp($fxSide * sideK + $fxVar * clamp(bn.r * 5.0 + bn2.g * 3.0, -1.6, 1.6));
    let u = max(m.x - 0.5, 0.0) / reach;
    Hs = mix(Hs, max(Hs, 0.2 + 2.2 * u * (0.6 + 0.4 * u) + 3.0 * smoothstep(1.0, 2.2, u)), fx);
  }
  let sc = $srBedS * $srBedFar; let k = 1.0 / (SR_TILE * sc);
  let lod = log2(max(foot / (0.01 * sc), 1.0));
  let uv = p * k + 0.13;
  let nd = textureSampleLevel(srBedN, rep, uv, 0, lod);
  let pr = vec2f(p.x * 0.6 - p.y * 0.8, p.x * 0.8 + p.y * 0.6);
  let uv2 = pr * k * 2.3 + 0.43;
  let nd2 = textureSampleLevel(srBedN, rep, uv2, 1, lod + 1.2);
  let wd = textureSampleLevel(srBedC, rep, pr * k * 1.3 + 0.7, 3, lod + 1.5);
  let ca = textureSampleLevel(srBedC, rep, uv, 0, lod).rgb;
  let mn = nz(p / 41.0, log2(max(foot * 12.5, 1.0))); let mn2 = nz(pr / 17.0, log2(max(foot * 30.0, 1.0)));
  let lump = (mn.r * 0.9 + mn.g * 0.6 + mn2.r * 0.6 + mn2.a * 0.4) * $srAirM * (1.0 - 0.7 * top) * mix(1.0, $fxM, fx);
  let h1 = (nd.b * 1.2 - 0.3) * mix(0.6, 0.9, top) + lump * 0.45; let h2 = nd2.b * 1.2 - 0.3;
  let weed = saturate(wd.a * 1.4 + m3.x * 0.8 - h1 * 1.5 + 0.2) * $srAirW;
  var H = Hs - (h1 + h2 * 0.6) * $srAirRel * mix(1.0, $fxRel, fx) * mix(1.0, 0.8, top) * smoothstep(0.0, 0.8, Hs + 0.2) * (1.0 + 0.5 * smoothstep(1.0, 2.5, Hs));
  let tone = clamp(lum(ca) / 0.13, 0.6, 1.5) * clamp(1.0 + h2 * 2.0 + h1, 0.6, 1.4);
  var alb = mix(vec3f(0.17, 0.15, 0.115) * tone, vec3f(0.09, 0.08, 0.042), weed);
  var nxz = (nd.rg * 2.0 - 1.0) * mix(0.8, 1.3, top) + (nd2.rg * 2.0 - 1.0) * 1.0;
  var ao = mix(1.0, nd.a * nd2.a, 1.0);
  if (bay > 0.05) {
    let kb = 1.0 / (SR_TILE * 1.8);
    let lb = log2(max(foot / 0.018, 1.0));
    let nb0 = textureSampleLevel(srBedN, rep, p * kb + 0.21, 2, lb);
    let nb1 = textureSampleLevel(srBedN, rep, pr * kb * 1.4 + 0.6, 2, lb + 0.5);
    let clus = smoothstep(-0.3, 0.3, m3.x);
    let hb = max(nb0.b, mix(0.0, nb1.b, clus)) * 1.2 - 0.3;
    let stone = smoothstep(0.1, 0.2, hb);
    let Hb = Hs * 1.1 - stone * (0.3 + hb * 2.0);
    let sn = select(nb1.rg, nb0.rg, nb0.b > nb1.b) * 2.0 - 1.0;
    let lit = clamp(1.0 - dot(sn, normalize(L.xz + 1e-4)) * 1.5, 0.4, 1.6);
    let ab = mix(vec3f(0.125, 0.11, 0.075) * (0.75 + 0.5 * (1.0 - weed)) * (0.85 + 0.3 * tone), vec3f(0.21, 0.19, 0.15) * lit, stone * 0.85);
    let w = smoothstep(0.3, 0.8, bay);
    H = mix(H, Hb, w); alb = mix(alb, ab, w); nxz *= 1.0 - 0.7 * w; ao = mix(ao, 1.0, w);
  }
  H = max(H, 0.0);
  let He = H * $srKd * ($kdK / 1.7) * mix($srAirK * mix(1.0, $fxK, fx), $srTopK, top);
  let nb = normalize(vec3f(nxz.x, 1.0 + 0.3 * top, nxz.y));
  let Lw = -refract(-L, vec3f(0.0, 1.0, 0.0), 0.746);
  let Es = frame.sunColor * max(L.y, 0.0) * 0.96 * sh; let Ek = frame.skyColor * 0.93;
  let ts = srLut1(He, muv, 2).rgb;
  let ndl = max(dot(nb, Lw), 0.0) / max(Lw.y, 0.3);
  let fade = 1.0 - smoothstep(3.5, 6.0, Hs);
  var c = alb * (ts * Es * (ndl * mix(1.0, ao, 0.6)) + srLut1(He, muv, 3).rgb * Ek * ao) + alb * srLut1(He, muv, 4).rgb * Es * $srVeil;
  if (algK > 0.0) {
    let dd = max(m.x, 0.0) + h2 * 5.0 + h1 * 3.0;
    o.alg = mix(1.0, $fxAlg, fx) * saturate(algK * 1.5) * (1.0 - smoothstep(1.0, 3.2, dd)) * smoothstep(-0.15, 0.1, h1 + h2 * 0.5 + m3.x * 0.4);
    c = mix(c, vec3f(0.18, 0.2, 0.04) * (Es * 0.8 + Ek) * (0.6 + 0.8 * saturate(h2 * 3.0 + 0.5)), o.alg);
  }
  c *= mix(vec3f(1.0), mix(vec3f(1.0), vec3f(0.8, 1.08, 0.95), $fxTint) * $fxG, fx);
  o.c = c * fade;
  o.T = max(lum(ts), o.alg) * fade;
  return o;
}

fn srReflDist(p: vec2f, d: vec2f, maxD: f32) -> f32 {
  var r = 0.3;
  for (var i = 0; i < 14; i++) {
    let q = srMap(p + d * r, 1).y;
    if (q < 0.25) { return r; }
    r += max(q, 0.4 + r * 0.08);
    if (r > maxD) { break; }
  }
  return maxD;
}

fn srHouseDist(p: vec2f, d: vec2f) -> f32 {
  var r = 0.5;
  for (var i = 0; i < 8; i++) {
    let q = textureSampleLevel(srHouseT, clp, (p + d * r - srU.map.xy) * srU.map.z, 0.0).x;
    if (q < 1.0) { return r; }
    r += max(q, 1.0);
    if (r > 24.0) { break; }
  }
  return 24.0;
}

fn srBodyAt(uv: vec2f) -> vec4f {
  let hs = 0.5 / vec2f(textureDimensions(srGeoT));
  return textureSampleLevel(srGeoT, clp, clamp(uv * srU.misc.yz, hs, srU.misc.yz - hs), 0.0);
}

fn srMirror(P0: vec3f, R: vec3f, D: f32, lod: f32) -> vec4f {
  let hl = max(length(R.xz), 0.05);
  let Q = P0 + R * (D / hl);
  let c = toClip(vec3f(Q.x, -Q.y, Q.z));
  let uv = toUV(c);
  let ins = 1.0 - smoothstep(0.47, 0.53, max(abs(uv.x - 0.5), abs(uv.y - 0.5)));
  return reflectionAtLod(clamp(uv, vec2f(0.002), vec2f(0.998)), lod) * ins;
}

@vertex fn vs(@builtin(vertex_index) k: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((k << 1u) & 2u), f32(k & 2u)) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  srSetup();
  let uvS = fc.xy / G.b.xy;
  let dir = viewRay(uvS); let C = frame.camPos;
  if (dir.y > -0.03) { return vec4f(0.0); }
  let dist = C.y / -dir.y;
  let V = -dir;
  let srP = vec3f(C.x + dir.x * dist, 0.0, C.z + dir.z * dist);
  let rest = srP.xz;
  let mu = max(V.y, 0.004);
  let t = G.a.x;
  let L = frame.sunDir;
  let f = field(rest);
  let pa = frame.pixelAngle * frame.resolution.y / G.b.y;
  let minor = dist * pa; let major = minor / mu; let foot = sqrt(minor * major);
  let m = srMap(rest, 0);
  if (m.y > 1.5) { return vec4f(0.0); }
  if (G.a.w > 0.5) {
    if (f.y > 56.0) { return vec4f(0.0); }
    let topW = smoothstep(0.45, 0.95, V.y);
    let sh = sunShadowFast(srP + vec3f(0.0, 0.3, 0.0));
    let Ein = lum(frame.sunColor * sh * max(L.y, 0.0) * 0.95 + frame.skyColor * 0.93);
    let B = srAirBody(srP, V, m, foot * 0.8, sh, topW);
    var nb = B.c * mix($srAirG, $srTopG, topW) * mix(1.0, $srAlg, B.alg);
    nb = mix(mix(vec3f(lum(nb)), nb, $srAirSat), nb, max(topW, B.alg));
    nb = nb / (1.0 + lum(nb) / max(Ein * mix($srAirCap, $srTopCap, topW) * (1.0 + B.alg), 1e-4));
    if (i32($srDbg) == 8) {
      let q3 = srMap(rest, 3); return vec4f(vec3f(exp(-q3.z), max(q3.w, 0.0), max(-q3.w, 0.0)) * 2.0, 1.0);
    }
    return vec4f(nb, saturate(B.T * 2.5));
  }
  let srWt = srWeight(rest, f, dist, mu);
  if (srWt <= 0.002) { return vec4f(0.0); }
  if (srAshore(rest, m, dir, major * 2.0)) { return vec4f(0.0); }
  let m1 = srMap(rest, 1);
  let H0 = max(-m.y, 0.0);
  let vx = max(length(V.xz), 1e-3);
  let Vh = select(vec2f(1.0, 0.0), V.xz / vx, vx > 2e-3);
  let side = vec2f(-Vh.y, Vh.x); let Rh = -Vh;
  let gapV = -terrainHeight(rest);
  let inv = G.b.z;
  let slope = textureSampleGrad(waveT, rep, rest * inv, side * minor * inv, Vh * min(major, minor * 6.0) * inv).yz * mix($calm * 0.35, 1.0, smoothstep(0.0, 0.95, saturate(f.z)));
  var sh = 1.0;
  if (m1.y < 6.0) { sh = sunShadowFast(srP + vec3f(0.0, 0.3, 0.0)); }
  let sunL = frame.sunColor * sh; let skyL = frame.skyColor;
  let fgx = side * minor * $srFoot; let fgy = Vh * min(major, minor * $srAniso) * $srFoot;
  fxI = fxInlet(rest);
  var rp = srRipple(rest, fgx, fgy, t, m, m1);
  let hush = smoothstep($srHushA, $srHushB, f.w);
  rp = vec4f(rp.xy * mix(1.0, $srHush, hush), rp.z * mix(1.0, 0.5, hush), rp.w);
  var sl = rp.xy + slope * $srKeep * (1.0 - m.w * 0.7) * mix(0.2, 1.0, rp.z);
  let lim = mu / vx;
  var al = dot(sl, Vh); let ac = dot(sl, side);
  let alMax = lim * 0.85;
  if (al > alMax * 0.5) {
    let x0 = alMax * 0.5; let r = alMax - x0; al = x0 + r * (1.0 - exp(-(al - x0) / max(r, 1e-4)));
  }
  sl = Vh * al + side * ac;
  let Ns = normalize(vec3f(-sl.x, 1.0, -sl.y));
  let cv = max(dot(Ns, V), 0.01);
  let Fm = fres(mu);
  let conK = mix(0.6, 1.0, smoothstep(0.08, 0.2, mu)) * mix(1.0, $srHushC, hush) * mix(1.0, $fxCon, fxI);
  var fr = pow(fres(cv) / Fm, $srCon * conK * mix(0.8, 1.0, rp.z));
  if (fr > 1.0) { let o = fr - 1.0; fr = 1.0 + o / (1.0 + o / $srKnee); }
  var Fs = min(Fm * mix(min($srF, 0.85), $srF, smoothstep(0.08, 0.2, mu)) * fr, 0.95);
  let slR = Vh * al * $srStretch + side * ac * $srLat * mix(1.0, $fxLat, fxI);
  var R = reflect(-V, normalize(vec3f(-slR.x, 1.0, -slR.y)));
  let down = saturate(-R.y * 8.0);
  R.y = max(abs(R.y) * 0.6 + 0.004, R.y);
  R = normalize(R);
  let sg = sqrt(rp.w * 0.5);

  var refl = skyR(R, 0.02 + sg); var lw = 0.0;
  refl = mix(vec3f(lum(refl)), refl, $srSkySat * mix(1.0, 0.8, saturate(fr - 1.0))) * $srSky * clamp(pow((0.25 + mu) / (0.25 + R.y), $srSkyG), 0.5, $srSkyMax);
  var D0 = 0.0;
  if (G.a.z > 0.5 && $refl > 0.0) {
    var D = srReflDist(rest, Rh, 150.0);
    if (D >= 150.0) { D = 300.0; }
    D0 = D;
    D = D * $srRD + $srRD0;
    let spread = 2.0 * sg + $srSpread + $fxSpread * fxI;
    let lodR = clamp(log2(max(spread / (frame.pixelAngle / srU.misc.x), 1.0)) - 0.5, 0.0, 4.0);
    let Rl = normalize(vec3f(R.x, R.y * $srPull, R.z));
    var acc = srMirror(srP, Rl, D, lodR);
    if (spread > 0.01) {
      let up = vec3f(0.0, spread, 0.0);
      acc = acc * 0.5 + 0.25 * (srMirror(srP, normalize(Rl + up), D, lodR) + srMirror(srP, normalize(vec3f(Rl.x, max(Rl.y - spread, 0.003), Rl.z)), D, lodR));
    }
    acc *= $refl;
    var sat = $srLandSat;
    if (acc.a > 0.01 && $srFarR > 0.0) {
      let un = acc.rgb / acc.a;
      let warm = smoothstep(0.25, 0.9, (un.r - max(un.g, un.b)) / max(lum(un), 1e-4));
      if (warm > 0.0 && mu > $srFarMu) {
        let hd = srHouseDist(rest, Rh);
        let far = smoothstep($srFarA, $srFarB, hd) * smoothstep($srFarMu, $srFarMu + 0.07, mu) * warm * $srFarR;
        sat *= 1.0 - 0.8 * far;
        acc *= 1.0 - 0.75 * far;
      }
    }
    let yl2 = lum(acc.rgb);
    var lc2 = max(mix(vec3f(yl2), acc.rgb, sat), vec3f(0.0)) * $srLand;
    lc2 = lc2 / (1.0 + yl2 * $srLand / $srLandCap);
    refl = refl * (1.0 - acc.a) + lc2; lw = acc.a;
  }
  refl *= 1.0 - 0.5 * down;

  let uv0 = uvS;
  let g0 = srBodyAt(uv0);
  let off = vec2f(ac, -al) * $srRefr * 0.25 * min(max(g0.a, 0.0), 1.5) / max(dist, 2.0) / (frame.pixelAngle * frame.resolution);
  var g1 = srBodyAt(uv0 + off);
  if (g1.a < 0.0) { g1 = g0; }
  var bc = g1.rgb;
  let bodyOk = select(0.0, 1.0, g1.a >= 0.0);
  let Fb = mix(Fs, max(Fs, min(Fm * $srLandF * pow(fres(cv) / Fm, $srCon * 0.5), 0.9)), lw);
  var c = refl * Fb + bc * (1.0 - Fb);
  c *= $gain;
  if ($srFleck > 0.0 && m1.y < 6.0 && minor < 0.05) {
    let drift = rest + vec2f(sin(t * 0.4 + m.x), cos(t * 0.33)) * 0.15 - U.wind.xy * t * 0.03;
    let cs = 0.35; let cell = floor(drift / cs); let rn = rnd3(vec3u(bitcast<vec2u>(vec2i(cell)), 91u));
    let dens = (1.0 - smoothstep(0.3, 5.0, m1.y)) * smoothstep(0.0, 0.25, nz(rest / 14.0, 1.0).g) * 0.5 * $srFleck;
    if (rn.z < dens) {
      let ctr = (cell + 0.2 + 0.6 * rn.xy) * cs;
      let rad = 0.006 + 0.02 * fract(rn.z * 91.7) * fract(rn.x * 13.1);
      let dv = (drift - ctr); let dd = length(vec2f(dot(dv, side), dot(dv, Vh) * max(mu, 0.3) * 1.5));
      let rr2 = max(rad, minor * 0.7);
      let cov = (1.0 - smoothstep(rr2 * 0.5, rr2, dd)) * min(1.0, rad * rad / (rr2 * rr2) * 2.0);
      let life = smoothstep(0.0, 0.2, sin(t * (0.3 + rn.x * 0.5) + rn.y * 40.0));
      let fl = srFoam(0.9);
      c = mix(c, c * fl.y + fl.x * (sunL * (0.3 + 0.7 * max(L.y, 0.0)) + skyL) * 1.3, cov * life);
    }
  }
  if ($srLapF > 0.0 && gapV < 0.08) {
    let sw = srSwash(rest, m.z, t);
    let fnz = nz(rest / 1.7 + vec2f(t * 0.05, 0.0), log2(max(foot * 300.0, 1.0)));
    let fnz2 = nz(rest / 7.0, 1.0);
    let cov = (1.0 - smoothstep(0.0, 0.025 + 0.03 * saturate(f.z), gapV)) * smoothstep(0.05, 0.3, fnz.b + fnz.a * 0.5) * smoothstep(-0.05, 0.2, fnz2.r) * saturate(0.3 + sw.z * 0.5) * $srLapF * mix(0.4, 1.2, saturate(f.z));
    let fl = srFoam(cov);
    c = c * fl.y + fl.x * (sunL * (0.3 + 0.7 * max(L.y, 0.0)) + skyL);
  }
  let dm = i32($srDbg);
  if (dm == 1 || dm == 2) { c = bc; } if (dm == 3) { c = refl * 0.5; } if (dm == 4) { c = vec3f(sl * 4.0 + 0.5, 0.5); }
  if (dm == 5) { c = vec3f(m.w, f.z, f.w); }
  if (dm == 6) { c = vec3f(H0 / 3.0, m1.x / 5.0, D0 / 30.0); }
  if (dm == 7) { c = vec3f(Fs); }
  if (dm == 10) {
    c = vec3f(srHouseDist(rest, Rh) / 20.0, hush, f.w * 2.0) * 0.5;
  }
  if (dm == 9) { c = vec3f(rp.z, 0.2, lw) * 0.5; }
  let w = srWt * bodyOk;
  return vec4f(c * w, w);
}
`;

export const EARLY = /* wgsl */ `
  if (srU.misc.w > 0.0 && $dbg <= 0.0) {
    let g = srFetch(srSurfT, uvS);
    if (g.a >= 1.0 && select(0.0, skW(i.rest), srU.surf.w > 0.0) <= 0.5 && !(topW0(V.y) * smoothstep(10.0, 30.0, U.misc.w) > 0.01 && $topC > 0.0)) {
      let zS = sceneDepthRaw(uvS);
      let hasBed = zS > 0.0;
      var gapV = 1e3;
      if (hasBed) { gapV = i.w.y - worldFromDepth(uvS, zS).y; }
      var cut = false;
      if (srU.surf.w > 0.0 && i.info.x > 0.01 && hasBed && gapV < 0.6 && abs(f.y) < 12.0) {
        cut = srLiftW(i.rest, f, dist) > 0.5 && srWeight(i.rest, f, dist, mu) < 0.5;
      }
      if (!cut) {
        var col = aerialPerspective(srOver(g, uvS, hasBed, gapV, zS), i.w);
        if (hasBed && gapV < 0.012 + minor * 0.5) { col = mix(aerialPerspective(sceneColor(uvS) * 0.4, i.w), col, saturate(gapV / (0.012 + minor * 0.5))); }
        return makeOutputEx(col, 1.0, i.w, i.w, saturate($srReact));
      }
    }
  }
`;
