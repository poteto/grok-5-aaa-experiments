export const VOL_PROBE = /* wgsl */ `
@group(2) @binding(0) var<storage, read_write> probeOut: array<vec4f, 2>;
@compute @workgroup_size(2) fn main(@builtin(local_invocation_index) li: u32) {
  let i = i32(li);
  var m = frame.beamShadowMat0;
  if (i == 1) { m = frame.beamShadowMat1; }
  let a = beamDirI(i);
  let rt = normalize(cross(a, vec3f(0.0, 1.0, 0.0)));
  let up = cross(rt, a);
  var blocked = 0.0; var total = 0.0;
  for (var y = -6; y <= 6; y++) { for (var x = -6; x <= 6; x++) {
    let o = vec2f(f32(x), f32(y)) / 6.0;
    if (dot(o, o) > 1.0) { continue; }
    let dir = normalize(a + (rt * o.x + up * o.y) * 0.16);
    let p = frame.beamOrigin.xyz + dir * 6.0;
    let c = m * vec4f(p, 1.0);
    let ndc = c.xyz / c.w;
    let uv = ndc.xy * vec2f(0.5, -0.5) + 0.5;
    let lit = textureSampleCompareLevel(beamShadowMap, sampShadow, uv, i, ndc.z);
    blocked += 1.0 - lit; total += 1.0;
  } }
  probeOut[i] = vec4f(select(0.0, 1.0, blocked > total * 0.97), blocked / total, 0.0, 0.0);
}`;

export const VOL_BEAM_BLUR = /* wgsl */ `
@group(2) @binding(0) var<uniform> vu: VolU;
@group(2) @binding(1) var srcTex: texture_2d<f32>;
@group(2) @binding(2) var outTex: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let hres = vec2i(vu.misc.yz);
  let p = vec2i(id.xy);
  if (any(p >= hres)) { return; }
  let c = textureLoad(srcTex, p, 0);
  var sum = vec3f(0.0); var ws = 0.0;
  for (var y = -1; y <= 2; y++) { for (var x = -1; x <= 2; x++) {
    let q = clamp(p + vec2i(x, y), vec2i(0), hres - 1);
    let s = textureLoad(srcTex, q, 0);
    let dz = abs(s.a - c.a) / max(c.a, 1.0);
    let o = vec2f(f32(x), f32(y)) - 0.5;
    let w = exp(-dot(o, o) * 0.45) * exp(-dz * 12.0);
    sum += s.rgb * w; ws += w;
  } }
  textureStore(outTex, p, vec4f(sum / max(ws, 1e-5), c.a));
}`;

export const VOL_COMPOSITE = /* wgsl */ `
@group(2) @binding(0) var<uniform> vu: VolU;
@group(2) @binding(1) var integTex: texture_3d<f32>;
@group(2) @binding(2) var beamTex: texture_2d<f32>;
@group(2) @binding(3) var colorTex: texture_2d<f32>;
@group(2) @binding(4) var depthTex: texture_depth_2d;

fn volInteg(uv: vec2f, z: f32) -> vec4f {
  let s = volDepthToSlice(z) * vu.grid.z;
  if (s < 1.0) {
    let a = textureSampleLevel(integTex, sampClamp, vec3f(uv, 0.5 / vu.grid.z), 0.0);
    return mix(vec4f(0.0, 0.0, 0.0, 1.0), a, saturate(s));
  }
  return textureSampleLevel(integTex, sampClamp, vec3f(uv, (s - 0.5) / vu.grid.z), 0.0);
}

fn farN(a: f32, n: f32, v: f32, o: f32) -> f32 { return (texNoise(vec2f(a * n + o, v + o * 1.7)).r - 0.5) * 4.0; }
//
fn farAir(rd: vec3f) -> f32 {
  let kd = normalize(frame.keyDir.xz + 1e-5); let hd = normalize(rd.xz + 1e-5);
  let a = atan2(hd.x * -kd.y + hd.y * kd.x, dot(hd, kd)) / 6.2831853;
  let el = max(rd.y, 0.0);
  let e2 = el + farN(a, 2.0, el * 1.0, 0.31) * 0.015;
  let n3f = farN(a, 11.0, e2 * 16.0, 0.5);
  let n1 = farN(a, 2.0, e2 * 3.0, 0.62) + 0.6 * farN(a, 5.0, e2 * 8.0, 0.17) + 0.3 * n3f;
  let n1u = farN(a, 2.0, (e2 + 0.006) * 3.0, 0.62) + 0.6 * farN(a, 5.0, (e2 + 0.006) * 8.0, 0.17) + 0.3 * n3f;
  let bank = smoothstep(-0.5, 0.8, n1);
  let lit = clamp((n1 - n1u) * 1.5, -1.0, 1.0);
  let sl = a + el * 0.06;
  let veil = smoothstep(-0.3, 0.9, farN(sl, 3.0, 0.4, 0.83) + 0.4 * farN(sl, 12.0, el * 0.8, 0.44));
  let up = smoothstep(0.0, 0.04, el);
  return mix(1.18, 0.58, bank * up) * (1.0 + 0.15 * lit * up) * mix(1.06, 0.84, veil * (1.0 - smoothstep(0.05, 0.2, el)));
}
//
fn volFar(ro: vec3f, rd: vec3f, t0: f32, t1: f32) -> vec4f {
  let len = max(t1 - t0, 0.0);
  let y0 = ro.y + rd.y * t0;
  let tau = volHeightFogTau(y0, rd.y, len, frame.fog.x * vu.fogA.x + vu.fogA.y * 0.3, frame.fog.y)
          + volHeightFogTau(y0, rd.y, len, vu.fogA.z * frame.fogColor.w * 0.8, 1.0 / 260.0)
          + volHeightFogTau(y0, rd.y, len, vu.fogA.w * 0.6, 1.0 / 7.0);
  let T = exp(-max(tau, 0.0));
  if (vu.far.z > 0.0) {
    let Lf = min(len, 9000.0);
    let tf = volHeightFogTau(y0, rd.y, Lf, frame.fog.x * vu.fogA.x * 1.1, frame.fog.y);
    let Tf = exp(-max(tf, 0.0));
    var A = lookAirlight(rd, vec3f(0.0, y0 + 30.0, 0.0));
    A += frame.flashColor.rgb * frame.flashPos.w * 0.006 * vu.fogB.w;
    return vec4f(A * (1.0 - Tf), Tf);
  }
  var L = volSkyAmbient(rd, 0.35) * vu.fogB.y;
  if (frame.flashPos.w > 0.0) {
    let fl = flashLight(ro + rd * (t0 + min(len, 2000.0) * 0.5));
    L += frame.flashColor.rgb * fl.w * vu.fogB.w * 0.25;
  }
  return vec4f(L * vec3f(0.93, 0.96, 1.0) * (1.0 - T), T);
}

fn volBeamUp(px: vec2f, z: f32) -> vec3f {
  let hres = vec2i(vu.misc.yz);
  let hp = px * 0.5 - 0.5;
  let b = vec2i(floor(hp));
  let f = hp - floor(hp);
  var sum = vec3f(0.0); var ws = 0.0;
  var best = vec3f(0.0); var bestD = 1e30;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1);
    let q = clamp(b + o, vec2i(0), hres - 1);
    let s = textureLoad(beamTex, q, 0);
    let bw = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1);
    let dz = abs(s.a - z) / max(min(z, s.a), 1.0);
    let w = bw * exp(-dz * 10.0) + 1e-5 * bw;
    sum += s.rgb * w; ws += w;
    if (dz < bestD) { bestD = dz; best = s.rgb; }
  }
  if (ws < 1e-3) { return best; }
  return sum / ws;
}

@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let px = vec2i(pos.xy);
  let uv = pos.xy * frame.resolution.zw;
  let scene = textureLoad(colorTex, px, 0);
  let d = textureLoad(depthTex, px, 0);
  let rd = viewRayJittered(uv);
  let cv = max(dot(rd, frame.camFwd.xyz), 1e-3);
  var z = 1e5;
  if (d > 0.0) { z = linearDepth(d); }
  //
  var zFog = z;
  if (d <= 0.0 && rd.y > 0.0) { zFog = min(z, max(vu.far.x - frame.camPos.y, 1.0) / rd.y * cv); }
  //
  if (vu.far.z > 0.0 && d <= 0.0) { zFog = min(zFog, (4000.0 * exp(-max(rd.y, 0.0) * 22.0) + 250.0) * cv); }
  let zf = min(zFog, vu.range.x);
  var fog = volInteg(uv, zf);
  if (zFog > vu.range.x) {
    let t0 = vu.range.x / cv;
    var t1 = zFog / cv;
    if (d <= 0.0) { t1 = min(t1, t0 + 20000.0); }
    let far = volFar(frame.camPos.xyz, rd, t0, t1);
    fog = vec4f(fog.rgb + fog.a * far.rgb, fog.a * far.a);
  }
  var beam = vec3f(0.0);
  if (frame.beamOrigin.w > 0.0) { beam = volBeamUp(pos.xy, min(z, 6e4)); }
  var bm = beam;
  if (vu.far.z > 0.0) {
    //
    let l = maxComp(bm);
    let k = 0.3;
    if (l > k) { bm *= (k + (l - k) / (1.0 + (l - k) / 0.3)) / l; }
  }
  if (vu.far.z > 0.0 && z > 500.0 && rd.y < 0.4) {
    let w = smoothstep(500.0, 2500.0, z) * (1.0 - smoothstep(0.2, 0.4, rd.y));
    fog = vec4f(fog.rgb * mix(1.0, farAir(rd), w), fog.a);
  }
  var c = scene.rgb * fog.a + fog.rgb + bm;
  //
  var fsOut = scene.a;
  if (vu.farSea.x > 0.0 && scene.a > 1.01 && scene.a < 8.5) {
    fsOut = 1.0;
    let fsDep = -rd.y;
    //
    let fsD = mix(30.0, clamp(frame.camPos.y, 5.0, 80.0), 0.5) / max(fsDep, 1e-4);
    //
    var fsK = vu.farSea.x * smoothstep(600.0, 1250.0, fsD) * smoothstep(0.001, 0.006, fsDep) * saturate((scene.a - 1.0) / 7.0);
    if (fsK > 0.0 && d > 0.0) {
      //
      let fsP = frame.camPos.xyz + rd * (z / cv);
      fsK *= smoothstep(20.0, 160.0, volStackField(fsP.xz).x);
      if (fsK > 0.0) {
        let fsMax = vec2i(frame.resolution.xy) - 1;
        let fsR = vec2f(18.0, 6.0) * (frame.resolution.y / 756.0);
        var fsSum = scene.rgb; var fsN = 1.0; var fsRock = 0.0;
        for (var i = 0; i < 8; i++) {
          let an = f32(i) * 2.39996 + 0.6;
          let rr = 0.4 + 0.6 * f32(i) / 7.0;
          let q = clamp(px + vec2i(round(vec2f(cos(an), sin(an)) * rr * fsR)), vec2i(0), fsMax);
          let s = textureLoad(colorTex, q, 0);
          if (s.a > 1.01 && s.a < 8.5) { fsSum += s.rgb; fsN += 1.0; }
          else {
            let dq = textureLoad(depthTex, q, 0);
            //
            if (dq > 0.0) { fsRock += smoothstep(0.6, 0.85, linearDepth(dq) / z) * (1.2 - 0.6 * rr); }
          }
        }
        let fsMean = fsSum / fsN;
        fsK *= saturate(1.0 - 0.4 * fsRock);
        //
        let fsT = clamp(fog.a, 1e-4, 1.0);
        let fsTau = -log(fsT);
        let fsQ = fsTau / max(vu.farSea.y, 0.05);
        let fsAdd = max(exp(-fsTau / sqrt(1.0 + fsQ * fsQ)) - fsT, 0.0) * fsK;
        let fsAir = fog.rgb / max(1.0 - fsT, 1e-3);
        //
        let fsDim = vu.farSea.z * fsK * saturate(fsAdd / max(fsK, 1e-3) * 3.0);
        c += fsAdd * (fsMean - fsAir) + fsAdd * vu.farSea.w * (scene.rgb - fsMean) - fsDim * fog.rgb;
      }
    }
  }
  /*farrock*/ if (scene.a < -1.5) { let fc = max(c - bm, vec3f(0.0)); let veil = saturate(luminance(max(scene.rgb, vec3f(0.0))) * fog.a / max(luminance(fc), 1e-4) * 2.5); c = fc * (1.0 + (-3.0 - scene.a) * mix(0.6, 1.0, veil) * mix(0.45, 1.0, smoothstep(0.15, 0.4, fog.a))) + bm; fsOut = 1.0; }
  //
  let n = ign(pos.xy, frame.params.x) + ign(pos.xy + 17.0, frame.params.x * 1.7) - 1.0;
  c *= 1.0 + n * 0.012;
  return vec4f(max(c, vec3f(0.0)), fsOut);
}`;
