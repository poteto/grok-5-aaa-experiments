export const RAIN_VEIL_WGSL = /* wgsl */ `
struct VOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vsVeil(@builtin(vertex_index) i: u32) -> VOut {
  var o: VOut;
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
  o.uv = vec2f(p.x, 1.0 - p.y);
  return o;
}

fn veilDensity(p: vec3f, endOn: f32) -> f32 {
  let c = sheetCoord(p);
  let n = rainSheet(p);
  let sq = smoothstep(0.40, 0.62, rainSquall(p));
  let sheets = smoothstep(0.52, 0.74, n) * (0.3 + 0.9 * sq);
  let f1 = volNoise(vec3f(c.x * 4.0 + 0.5, c.y * 2.0 + 0.3, c.z * 4.0)).a;
  let stri = mix(1.0, saturate(0.4 + 1.2 * f1), rp.veil.w);
  let g = rp.sheet.w;
  let d = 0.05 + sheets * stri * (1.0 + 0.6 * g) * endOn;
  let hfade = (1.0 - smoothstep(180.0, 320.0, p.y)) * smoothstep(-4.0, 2.0, p.y);
  return d * hfade * rp.fall.z;
}

@fragment fn fsVeil(i: VOut) -> @location(0) vec4f {
  let uv = i.uv;
  let rd = viewRay(uv);
  let cam = frame.camPos.xyz;
  let px = vec2i(clamp(uv, vec2f(0.0), vec2f(0.9999)) * frame.resolution.xy);
  let dz = linearDepth(textureLoad(sceneDepthCopy, px, 0));
  let sceneT = dz / max(dot(rd, frame.camFwd.xyz), 1e-3);
  var t0 = rp.veil.y;
  var t1 = min(sceneT, rp.veil.z);
  if (abs(rd.y) > 1e-4) {
    let ta = (-4.0 - cam.y) / rd.y;
    let tb = (320.0 - cam.y) / rd.y;
    t0 = max(t0, min(ta, tb));
    t1 = min(t1, max(ta, tb));
  }
  if (t1 <= t0) { return vec4f(0.0); }

  let V = -rd;
  let up = vec3f(0.0, 1.0, 0.0);
  let amb = (envRadiance(normalize(rd + up * 0.35), 0.8) * 0.5 + envRadiance(normalize(up + rd * 0.4), 0.85) * 0.3
           + shIrradiance(up) * INV_PI * 0.2) * rp.light.x * frame.keyColor.w;
  var key = vec3f(0.0);
  if (frame.keyDir.w > 0.5) { key = 0.1 * frame.keyColor.rgb * rainPhase(dot(-frame.keyDir.xyz, V)) * rp.light.w; }

  let endOn = mix(1.0, 0.45, smoothstep(0.6, 0.95, abs(dot(rd, rFallDir()))));
  let N = clamp(i32(ceil((t1 - t0) / 14.0)), 6, 18);
  let jit = 0.5;
  var T = 1.0;
  var acc = vec3f(0.0);
  var prev = t0;
  for (var k = 0; k < N; k++) {
    let u1 = f32(k + 1) / f32(N);
    let tn = t0 + (t1 - t0) * u1 * u1;
    let dt = tn - prev;
    let tm = prev + dt * jit;
    prev = tn;
    let p = cam + rd * tm;
    let near = smoothstep(rp.veil.y, rp.veil.y * 4.0, tm);
    let sig = rp.veil.x * veilDensity(p, endOn) * near;
    if (sig <= 1e-6) { continue; }
    var L = amb + key;
    if (frame.flashPos.w > 0.0) {
      let fl = flashLight(p);
      L += frame.flashColor.rgb * (fl.w * (rainPhase(dot(-fl.xyz, V)) * 1.2 + 0.1) + frame.flashDir.w * 0.55) * rp.light.z;
    }
    if (frame.beamOrigin.w > 0.0) {
      for (var b = 0; b < 2; b++) {
        let bl = beamLight(b, p);
        if (bl.w > 0.0) { L += frame.beamColor.rgb * bl.w * rainPhase(dot(-bl.xyz, V)) * rp.light.y * 0.15; }
      }
    }
    let ext = exp(-sig * dt);
    acc += T * L * (1.0 - ext);
    T *= ext;
  }
  return vec4f(acc, 1.0 - T);
}
`;
