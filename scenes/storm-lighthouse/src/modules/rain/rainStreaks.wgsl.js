export const RAIN_STREAKS_WGSL = /* wgsl */ `
struct RainLayer {
  box: vec4f,
  range: vec4f,
  info: vec4f,
  extra: vec4f,
};
@group(2) @binding(1) var<storage, read> layers: array<RainLayer>;

struct SOut {
  @builtin(position) pos: vec4f,
  @location(0) loc: vec2f,
  @location(1) @interpolate(flat) shp: vec4f,
  @location(2) @interpolate(flat) colA: vec4f,
  @location(3) @interpolate(flat) colB: vec4f,
  @location(4) @interpolate(flat) osc: vec4f,
  @location(5) vz: f32,
  @location(6) @interpolate(flat) fl: vec4f,
};

fn rHash(i: u32, s: u32) -> vec4f {
  let a = pcg3(vec3u(i, s, i * 747796405u + s));
  let b = pcg(a.x ^ (a.y * 1664525u) ^ s);
  return vec4f(vec3f(a), f32(b)) * (1.0 / 4294967295.0);
}

fn cullOut() -> SOut {
  var o: SOut;
  o.pos = vec4f(2.0, 2.0, 2.0, 1.0);
  return o;
}

fn findLayer(ii: u32) -> u32 {
  var li = 0u;
  let n = arrayLength(&layers);
  for (var k = 0u; k < n; k++) {
    if (f32(ii) >= layers[k].info.x) { li = k; }
  }
  return li;
}

fn quantVel(v: vec3f, box: vec3f) -> vec3f {
  let L = rp.wind.w;
  return round(v * L / box) * box / L;
}

@vertex fn vsRain(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SOut {
  let li = findLayer(ii);
  let Ly = layers[li];
  let id = ii - u32(Ly.info.x);
  let seed = u32(Ly.info.z);
  let h0 = rHash(id, seed);
  let h1 = rHash(id, seed + 101u);
  let h2 = rHash(id, seed + 202u);

  let lambda = 1.9;
  let D = min(Ly.extra.z - log(1.0 - h1.x * 0.98) / lambda, 5.5);
  let vt = 9.65 - 10.3 * exp(-0.6 * D);
  let wc = mix(1.0, 0.86, saturate((D - 1.0) / 4.0)) * (0.94 + 0.12 * h1.y);
  let t = rp.fall.w;
  let lag = mix(1.0, 0.6, saturate((D - 1.0) / 4.0));
  let gustD = (rWind3() * rp.gust.x + rPerp3() * rp.gust.z) * lag;
  let gustV = (rWind3() * rp.gust.y + rPerp3() * rp.gust.w) * lag;

  var p: vec3f;
  var vel: vec3f;
  var fade = 1.0;
  var isBeam = 0.0;
  let cam = frame.camPos.xyz;
  let v0 = rWind3() * rp.wind.z * wc + vec3f(0.0, -vt, 0.0)
         + rPerp3() * (h1.z - 0.5) * 6.0 + vec3f(0.0, (h1.w - 0.5) * 3.5, 0.0);

  if (Ly.info.w < 0.5) {
    let box = Ly.box.xyz;
    vel = quantVel(v0, box);
    let center = cam + frame.camFwd.xyz * (Ly.box.w * box.x);
    let base = h0.xyz * box + vel * t + gustD;
    var rel = base - center;
    rel = rel - box * floor(rel / box + 0.5);
    p = center + rel;
    let e = abs(rel) / (box * 0.5);
    let edge = max(e.x, max(e.y, e.z));
    fade *= 1.0 - smoothstep(0.72, 0.98, edge);
  } else {
    let bi = i32(id & 1u);
    let bd = beamDirI(bi);
    let s = mix(4.0, rp.beam.y, pow(h0.x, 0.85));
    let axisP = frame.beamOrigin.xyz + bd * s;
    let win = max(1.0, s * 0.15);
    let box = vec3f(win);
    vel = quantVel(v0, box);
    let base = h0.yzw * box + h2.xyz * 7.0 + vel * t + gustD;
    var rel = base - axisP;
    rel = rel - box * floor(rel / box + 0.5);
    p = axisP + rel;
    let e = abs(rel) / (box * 0.5);
    fade *= 1.0 - smoothstep(0.6, 1.0, max(e.x, max(e.y, e.z)));
    fade *= smoothstep(4.0, 14.0, s);
    let bl = beamLight(bi, p);
    let prof = bl.w / max(frame.beamOrigin.w, 1e-3) * (1.0 + sqr(s / 6.0));
    fade *= smoothstep(0.0, 0.05, prof);
    isBeam = 1.0;
  }

  let toP = p - cam;
  let dist = length(toP);
  fade *= smoothstep(Ly.range.x, Ly.range.y, dist) * (1.0 - smoothstep(Ly.range.z, Ly.range.w, dist));
  if (fade <= 0.001) { return cullOut(); }

  var dens = rainDensity(p);
  dens = mix(dens, 0.15 + 0.7 * dens, isBeam);
  let thr = h2.w;
  let vis = smoothstep(thr - 0.08, thr + 0.08, dens);
  if (vis <= 0.001) { return cullOut(); }
  fade *= vis;

  let sc = sheetCoord(p);
  let tn = volNoise(vec3f(sc.x * 3.0 + 0.21, sc.y * 4.0 + 0.4, sc.z * 3.0)).rgb - 0.5;
  let velT = vel + gustV + (rPerp3() * tn.x * 8.0 + vec3f(0.0, tn.y * 6.0, 0.0) + rWind3() * tn.z * 7.0);

  if (stackSdfAt(p) < -0.3) { return cullOut(); }
  if (p.y < -6.0) { return cullOut(); }
  if (p.y < 8.0 && p.y < oceanHeightAt(p.xz) - 0.2) { return cullOut(); }

  let expo = rp.fall.y * mix(0.7 + 0.8 * h0.w * h0.w, 1.3, isBeam);
  let relVel = velT - rp.camVel.xyz * rp.misc.x;
  var head = p;
  var tail = p - relVel * expo;

  let nearZ = frame.params.z * 1.5;
  var hv = dot(head - cam, frame.camFwd.xyz);
  var tv = dot(tail - cam, frame.camFwd.xyz);
  if (hv < nearZ && tv < nearZ) { return cullOut(); }
  if (hv < nearZ) { let k = (nearZ - tv) / (hv - tv); head = mix(tail, head, k); hv = nearZ; }
  if (tv < nearZ) { let k = (nearZ - hv) / (tv - hv); tail = mix(head, tail, k); tv = nearZ; }

  let ch = frame.viewProjNJ * vec4f(head, 1.0);
  let ct = frame.viewProjNJ * vec4f(tail, 1.0);
  let res = frame.resolution.xy;
  var sh = ch.xy / ch.w * 0.5 * res;
  var st = ct.xy / ct.w * 0.5 * res;
  var axis = sh - st;
  var lenPx = length(axis);
  var dir = vec2f(0.0, 1.0);
  if (lenPx > 1e-3) { dir = axis / lenPx; }
  let perp = vec2f(-dir.y, dir.x);
  let maxLen = res.y * (0.025 + 0.03 * h2.y);
  if (lenPx > maxLen) { st = sh - dir * maxLen; lenPx = maxLen; }
  let minLen = Ly.extra.w * res.y / 720.0;
  var lenGain = 1.0;
  if (lenPx < minLen) {
    let m = 0.5 * (sh + st);
    lenGain = sqrt(max(lenPx, 0.3) / minLen);
    sh = m + dir * minLen * 0.5;
    st = m - dir * minLen * 0.5;
    lenPx = minLen;
  }

  let pxPerM = res.y / (2.0 * frame.camRight.w);
  let Dm = D * 0.001 * Ly.extra.x;
  let wHead = Dm * pxPerM / hv;
  let wTail = Dm * pxPerM / tv;
  let cocH = rp.look.z * max(0.0, 1.0 / hv - 1.0 / rp.look.w) * pxPerM * 0.01;
  let cocT = rp.look.z * max(0.0, 1.0 / tv - 1.0 / rp.look.w) * pxPerM * 0.01;
  let minW = rp.look.y * max(1.0, res.y / 1080.0);
  let sigH = sqrt(sqr(wHead * 0.42) + sqr(minW * 0.6) + sqr(cocH * 0.5));
  let sigT = sqrt(sqr(wTail * 0.42) + sqr(minW * 0.6) + sqr(cocT * 0.5));

  let Lworld = max(length(relVel) * expo, Dm);
  let physA = (Dm / Lworld) * 0.785;
  let sigAvg = 0.5 * (sigH + sigT);
  let wPxAvg = 0.5 * (wHead + wTail);
  let spread = wPxAvg / (sigAvg * 2.5);
  let lenSpread = lenPx / (lenPx + sigAvg * 2.5);
  var alpha = physA * rp.look.x * spread * lenSpread * Ly.extra.y * fade * lenGain;
  alpha *= exp(-frame.fog.x * 0.7 * dist);
  alpha *= 0.5 + 2.4 * h2.z * h1.y;
  let aMax = 0.65;
  alpha = aMax * (1.0 - exp(-alpha / aMax));
  if (alpha < 0.002) { return cullOut(); }

  // lighting
  let V = -toP / max(dist, 1e-3);
  let glint = mix(1.0, 0.35 + 3.2 * pow(h2.x, 4.0), rp.beam.z);
  var L = rainRadiance(p, V, glint);
  if (rp.misc.z > 0.5) { L.amb = vec3f(dens * 0.3, 0.05, 0.3 - dens * 0.3); L.direct = vec3f(0.0); L.flash = vec3f(0.0); alpha = 0.8; }

  let fOsc = 1.0 / (0.00291 * pow(D, 1.5));
  let cycles = clamp(fOsc * expo, 0.5, 4.0) * (0.8 + 0.4 * h2.y);
  let drift = round(fOsc * 0.05 * rp.wind.w) / rp.wind.w;
  let oscPhase = (h2.z + fract(t * drift)) * TAU;

  let ext = 2.6;
  let cx = select(-1.0, 1.0, (vi & 1u) == 1u);
  let cy = select(0.0, 1.0, vi >= 2u);
  let sig = select(sigT, sigH, cy > 0.5);
  let alongPx = select(-sigT * ext, lenPx + sigH * ext, cy > 0.5);
  let wob = rp.misc.y * 0.35 * sigAvg;
  let acrossPx = cx * (sig * ext + wob);
  let sp = st + dir * alongPx + perp * acrossPx;
  let ndc = sp / (0.5 * res);
  let cz = select(ct.z / ct.w, ch.z / ch.w, cy > 0.5);

  var o: SOut;
  o.pos = vec4f(ndc, cz, 1.0);
  o.loc = vec2f(acrossPx, alongPx);
  o.shp = vec4f(lenPx, sigT, sigH, alpha);
  o.colA = vec4f(softKnee(L.amb + L.direct, 2.0), oscPhase);
  o.colB = vec4f(softKnee(L.beam * mix(1.0, 2.2, isBeam), mix(40.0, 24.0, isBeam)), cycles);
  o.osc = vec4f(rp.misc.y * (0.5 + 0.5 * h1.w), wob, 0.0, 0.0);
  o.vz = mix(tv, hv, cy);
  o.fl = vec4f(L.flash, 0.0);
  return o;
}

fn streakShade(i: SOut) -> vec4f {
  let lenPx = i.shp.x;
  let s = clamp(i.loc.y / max(lenPx, 1e-3), 0.0, 1.0);
  let sig = mix(i.shp.y, i.shp.z, s);
  let ph = i.colA.w + s * i.colB.w * TAU;
  let o1 = sin(ph);
  let o2 = sin(ph * 2.0 + 1.7);
  let o3 = sin(ph * 3.0 + 4.1);
  let wob = i.osc.y * sin(ph + 0.6) * sin(s * PI);
  let across = i.loc.x - wob;
  let alongOut = max(max(-i.loc.y, i.loc.y - lenPx), 0.0);
  let sigW = sig * (1.0 + 0.15 * i.osc.x * o2);
  let d2 = (across * across + alongOut * alongOut) / (sigW * sigW);
  let prof = exp(-0.5 * d2);
  let taper = 0.3 + 0.8 * smoothstep(0.0, 0.4, s) * (1.0 - smoothstep(0.7, 1.0, s));
  let bead = max(0.0, 1.0 + i.osc.x * (0.35 * o1 + 0.2 * o2 + 0.1 * o3));
  let g = 0.5 + 0.5 * (0.7 * o1 + 0.3 * o3);
  let glintB = g * g * g * g * 3.0;
  let beadB = mix(1.0, 0.6 + glintB * 0.7, saturate(i.osc.x * 1.2));

  var fl = 1.0;
  let fw = max(sig * 1.5, 1.0) / max(lenPx, 1.0);
  let fz = smoothstep(6.0, 20.0, lenPx) * (1.0 - smoothstep(1.5, 4.0, sig));
  if (rp.flash.x >= 0.0) {
    let k = exp(-sqr((s - rp.flash.x) / fw)) / (fw * 1.77);
    fl += rp.flash.y * fz * (min(k, 4.0) - 1.0);
  }
  if (rp.flash.z >= 0.0) {
    let k = exp(-sqr((s - rp.flash.z) / fw)) / (fw * 1.77);
    fl += rp.flash.w * fz * (min(k, 4.0) - 1.0);
  }

  var a = i.shp.w * prof * taper;
  let pz = vec2i(i.pos.xy);
  let sd = linearDepth(textureLoad(sceneDepthCopy, pz, 0));
  let z = i.vz;
  let soft = saturate((sd - z) / (0.15 + z * 0.02));
  a *= soft;
  if (a < 0.0005) { discard; }
  let col = i.colA.rgb * bead + i.fl.rgb * bead * max(fl, 0.0) + i.colB.rgb * beadB;
  let aa = saturate(a);
  return vec4f(col * aa, aa);
}
`;
