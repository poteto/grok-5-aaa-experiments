const COMMON = /* wgsl */ `
struct WU {
  wind: vec4f,   //
  subj: vec4f,   //
  dens: vec4f,   //
  dens2: vec4f,  //
  light: vec4f,  //
  light2: vec4f, //
  rain: vec4f,   //
  misc: vec4f,   //
  tone: vec4f,   //
  cap: vec4f,    //
};
@group(2) @binding(0) var<uniform> wu: WU;
@group(2) @binding(1) var nTex: texture_3d<f32>;

fn nz(p: vec3f) -> vec4f { return textureSampleLevel(nTex, sampRepeat, p, 0.0); }
fn wdir() -> vec3f { return vec3f(wu.wind.x, 0.0, wu.wind.y); }
fn wperp() -> vec3f { return vec3f(-wu.wind.y, 0.0, wu.wind.x); }
fn wc(p: vec3f) -> vec3f { return vec3f(dot(p.xz, wu.wind.xy), p.y, dot(p, wperp())); }
const SPEED: f32 = 18.0;

//
fn envelope(p: vec3f) -> f32 {
  var c = wc(p);
  c.x = c.x - SPEED * wu.wind.z + wu.dens2.w * 0.5 * c.y;
  let n = nz(vec3f(c.x / 432.0, c.y / 600.0 + 0.3, c.z / 520.0) + vec3f(0.13, 0.0, 0.41));
  return 0.5 + (n.a * 0.65 + n.r * 0.35 - 0.5) * 1.3;
}
fn sheetField(p: vec3f) -> vec2f {
  var c = wc(p);
  let t = wu.wind.z;
  let w = nz(vec3f((c.x - SPEED * t) / 216.0, c.y / 160.0, c.z / 300.0) + 0.61).ra - 0.5;
  c = vec3f(c.x - SPEED * t + wu.dens2.w * c.y + w.x * 16.0, c.y + t * 9.0, c.z + w.y * 30.0);
  let a = nz(c / vec3f(108.0, 216.0, 260.0));
  return vec2f(a.r * 0.7 + a.g * 0.3, nz(c / vec3f(54.0, 108.0, 90.0) + vec3f(0.3, 0.1, 0.7)).r);
}
//
fn sheets(p: vec3f, fine: f32) -> f32 {
  let env = smoothstep(0.64, 0.76, envelope(p));
  if (env <= 0.0) { return 0.0; }
  let f = sheetField(p);
  let v = mix(f.x, f.x * 0.85 + f.y * 0.15, fine);
  let s = smoothstep(0.45, 0.72, v);
  return env * (1.8 * s * s) * (1.0 - smoothstep(15.0, 90.0, p.y)) * (0.8 + 0.4 * frame.wind.w);
}

fn spindrift(p: vec3f, hs: f32, fine: f32) -> f32 {
  var c = wc(p);
  let t = wu.wind.z;
  c.x -= SPEED * 1.25 * t;
  let g = nz(vec3f(c.x / 270.0, 0.77, c.z / 180.0));
  let gust = smoothstep(0.5, 0.7, g.a * 0.6 + g.r * 0.4);
  if (gust <= 0.0) { return 0.0; }
  let H = 2.0 + 6.0 * gust;
  let prof = exp(-hs / H);
  let warp = nz(vec3f(c.x / 135.0, hs / 40.0, c.z / 90.0)).a - 0.5;
  let q = vec3f(c.x - hs * 2.5, hs + warp * 8.0, c.z + warp * 20.0);
  var v = nz(q / vec3f(108.0, 30.0, 54.0) + vec3f(0.5)).r;
  if (fine > 0.0) { v = mix(v, v * 0.7 + 0.3 * nz(q / vec3f(45.0, 16.0, 24.0)).g, fine); }
  let s = smoothstep(0.42, 0.72, v);
  return gust * prof * (0.05 + 1.7 * s);
}

fn scudCoord(p: vec3f) -> vec3f { var c = wc(p); c.x -= SPEED * wu.wind.z; return c; }

//
//
fn bodies(q: vec3f, cell: vec2f, per: f32, rad: vec3f, prob: f32, seed: f32, yJit: f32) -> vec2f {
  let g = q.xz / cell; let gi = floor(g - 0.5);
  var best = vec2f(0.0);
  for (var k = 0; k < 4; k++) {
    let id = gi + vec2f(f32(k & 1), f32(k >> 1));
    let wid = vec2f(id.x - per * floor(id.x / per), id.y);
    let h = hash33(vec3f(wid + 512.0, seed)); let h2 = hash33(vec3f(wid + 512.0, seed + 31.0));
    if (h2.z > prob) { continue; }
    let ctr = (id + 0.25 + 0.5 * h.xy) * cell;
    let r = min(rad * (0.65 + 0.6 * h2.xxy), vec3f(cell.x * 0.75, 1e4, cell.y * 0.75));
    let d = vec3f(q.x - ctr.x, q.y - (h.z - 0.5) * yJit, q.z - ctr.y) / r;
    let e = 1.0 - length(d);
    if (e * (0.7 + 0.5 * h2.y) > best.x) { best = vec2f(e * (0.7 + 0.5 * h2.y), h2.x); }
  }
  return best;
}

//
fn scudBase(p: vec3f) -> f32 {
  let c = scudCoord(p);
  return bodies(vec3f(c.x + (c.y - wu.light2.z), c.y - wu.light2.z, c.z), vec2f(216.0, 150.0), 2.0, vec3f(70.0, 14.0, 50.0), 0.5, 5.0, 18.0).x;
}
fn scud(p: vec3f, fine: f32) -> f32 {
  if (abs(p.y - wu.light2.z) > 40.0) { return 0.0; }
  let b0 = scudBase(p);
  if (b0 <= 0.0) { return 0.0; }
  let c = scudCoord(p) + vec3f(p.y * 1.2, 0.0, 0.0);
  let w = nz(c / vec3f(144.0, 70.0, 110.0)).rgb - 0.5;
  let q = c + w * vec3f(36.0, 16.0, 26.0);
  let d = nz(q / vec3f(108.0, 40.0, 70.0) + 0.2);
  var v = min(b0, 0.5) + (d.r - 0.5) * 1.8 + (d.g - 0.5) * 1.2 + w.x * 0.8;
  if (fine > 0.0) { v += (nz(q / vec3f(36.0, 20.0, 30.0) + vec3f(0.0, wu.wind.z * 0.01, 0.4)).b - 0.5) * 0.6 * fine; }
  return smoothstep(0.25, 0.8, v) * smoothstep(0.0, 0.3, b0) * (0.4 + d.r * 1.2);
}

//
fn veil(p: vec3f) -> vec2f {
  let c = scudCoord(p);
  let x = c.x + c.y * 0.8;
  let n = nz(vec3f(x / 900.0, c.y / 1100.0, c.z / 1000.0) + vec3f(0.27, 0.55, 0.63));
  let m = nz(vec3f(x / 220.0, (c.y + wu.wind.z * 8.0) / 480.0, c.z / 320.0)).r;
  let v = smoothstep(0.3, 0.7, n.a * 0.4 + n.r * 0.3 + m * 0.3);
  return vec2f(v * v * 1.5 * (1.0 - smoothstep(10.0, 75.0, p.y + (n.a - 0.5) * 60.0)), saturate((m - 0.3) / 0.4));
}

//
//
//
//
const SHOWERS = array<vec4f, 12>(
  vec4f(-168.0, 900.0, 323.0, 345.0), vec4f(-128.0, 1150.0, 285.0, 414.0), vec4f(-112.0, 800.0, 60.0, 20.0),
  vec4f(-72.0, 1100.0, 228.0, 391.0), vec4f(-18.0, 920.0, 60.0, 20.0), vec4f(62.0, 1400.0, 171.0, 345.0),
  vec4f(31.0, 900.0, 247.0, 368.0), vec4f(104.0, 1350.0, 60.0, 20.0), vec4f(88.0, 950.0, 342.0, 402.5),
  vec4f(118.0, 760.0, 60.0, 20.0), vec4f(150.0, 1100.0, 361.0, 368.0), vec4f(176.0, 1300.0, 60.0, 20.0));
fn curtain(p: vec3f) -> vec3f {
  let t = wu.wind.z;
  let y = max(p.y, 0.0);
  let lean = (wu.wind.xy * -0.3 + wperp().xz * -0.65) * wu.cap.z;
  //
  let q = p.xz - wu.wind.xy * 6.0 * t - lean * (y - 0.0006 * y * y);
  var out = vec3f(0.0);
  var tab = SHOWERS;
  for (var k = 0; k < 12; k++) {
    let S = tab[k]; let h2 = hash33(vec3f(f32(k) + 3.0, 5.0, 73.0));
    let ang = radians(S.x);
    let R = S.z; let H = S.w;
    let ctr = vec2f(cos(ang), sin(ang)) * S.y;
    let d = (q - ctr) / R;
    let r = length(d);
    if (r > 1.8 || y > H * 1.3) { continue; }
    let s = f32(k) * 0.173;
    let wob = nz(vec3f(d.x * 0.18 + s, y / 700.0, d.y * 0.18)) .ra - 0.5;
    let f = nz(vec3f(d.x * 0.9 + s + wob.x * 0.1, (y + t * 12.0) / 2400.0 + s, d.y * 0.9)).r;
    let g = nz(vec3f(d.x * 0.3, (y + t * 10.0) / 1800.0, d.y * 0.3 + s)).g;
    let flare = 1.0 + 0.15 * exp(-y / 30.0);
    let rr = r + wob.y * 0.45 + (f - 0.5) * 0.9;
    let e = (1.0 - smoothstep(0.0, 1.1 * flare, rr)) * (1.0 - smoothstep(1.5, 1.8, r));
    let top = 1.0 - smoothstep(H * 0.4, H, y + (g - 0.5) * H * 0.3);
    let st = smoothstep(0.32, 0.7, f * 0.7 + g * 0.3);
    let strand = 0.3 + 1.3 * st;
    let v = e * top * strand * (0.8 + 0.4 * h2.y) * 130.0 / R * step(50.0, H) * 1.3;
    if (v > out.x) { out = vec3f(v, mix(h2.z * 0.5, 1.0 - st, 0.6), y / H); }
  }
  return out;
}

fn airlight(rd: vec3f) -> vec3f {
  let hz = normalize(rd.xz + vec2f(1e-5, 0.0));
  let sky = envRadiance(normalize(vec3f(hz.x, 0.08 + 0.5 * max(rd.y, 0.0), hz.y)), 0.55);
  return mix(frame.fogColor.rgb, min(sky, vec3f(1.5)) * frame.keyColor.w, 0.8);
}
fn ambSky(rd: vec3f) -> vec3f {
  return mix(shIrradiance(vec3f(0.0, 1.0, 0.0)), shIrradiance(rd), 0.5) * INV_PI * frame.keyColor.w;
}
fn keyVis(p: vec3f) -> f32 {
  let c = frame.keyShadowMat * vec4f(p, 1.0);
  let uv = c.xy * vec2f(0.5, -0.5) + 0.5;
  var v = 1.0;
  if (all(uv > vec2f(0.0)) && all(uv < vec2f(1.0)) && c.z > 0.0 && c.z < 1.0) { v = textureSampleCompareLevel(keyShadowMap, sampShadow, uv, c.z + 0.001); }
  return v * sunGate(p);
}
fn keyPhase(c: f32) -> f32 { return min(mix(phaseHG(c, 0.7), phaseHG(c, 0.25), 0.5) * 0.8 + 0.025, 0.25); }
fn flashAt(p: vec3f, rd: vec3f) -> vec3f {
  if (frame.flashPos.w <= 0.0) { return vec3f(0.0); }
  let v = frame.flashPos.xyz - p; let d = length(v);
  let ph = mix(phaseHG(dot(rd, v / d), 0.5) * 4.0 * PI, 1.0, 0.4);
  return frame.flashColor.rgb * frame.flashPos.w * (0.01 + 0.12 * exp(-d / 700.0)) * ph * wu.light.w;
}
//
fn beamAt(p: vec3f, spread: f32) -> f32 {
  let v = p - frame.beamOrigin.xyz;
  var s0 = dot(v, frame.beamDir0.xyz); var ax = frame.beamDir0.xyz;
  if (s0 < 0.0) { ax = frame.beamDir1.xyz; s0 = dot(v, ax); }
  let r = length(v - ax * s0) / (1.2 + s0 * 0.045 * spread);
  return exp(-r * r * 1.5) * smoothstep(1.0, 8.0, s0) * exp(-s0 / 130.0) / (1.0 + s0 / 40.0);
}
fn knee(c: vec3f, k: f32) -> vec3f { let l = maxComp(c); return c / (1.0 + l / k); }
`;

const FS = /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
fn zAt(px: vec2i) -> f32 { let d = textureLoad(sceneDepthCopy, clamp(px, vec2i(0), vec2i(frame.resolution.xy) - 1), 0); return select(60000.0, min(linearDepth(d), 60000.0), d > 0.0); }
`;

export const BACK =
  COMMON +
  FS +
  /* wgsl */ `
@group(2) @binding(2) var colTex: texture_2d<f32>;
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = pos.xy / vec2f(64.0, 36.0);
  var acc = vec4f(0.0);
  for (var j = 0; j < 4; j++) { for (var i = 0; i < 4; i++) {
    let px = vec2i((uv + (vec2f(f32(i), f32(j)) - 1.5) / vec2f(256.0, 144.0)) * frame.resolution.xy);
    let w = smoothstep(wu.subj.w * 1.5, wu.subj.w * 2.5, zAt(px));
    acc += vec4f(min(textureLoad(colTex, px, 0).rgb, vec3f(0.5)) * w, w);
  } }
  return acc / 16.0;
}`;
export const BLUR = (dx, dy) =>
  COMMON +
  FS +
  /* wgsl */ `
@group(2) @binding(2) var inTex: texture_2d<f32>;
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = pos.xy / vec2f(64.0, 36.0); var acc = vec4f(0.0); var ws = 0.0;
  for (var i = -8; i <= 8; i++) {
    let w = exp(-f32(i * i) / 8.0);
    acc += w * textureSampleLevel(inTex, sampClamp, uv + vec2f(${dx}.0 / 64.0, ${dy}.0 / 36.0) * f32(i), 0.0); ws += w;
  }
  return acc / ws;
}`;

export const MARCH =
  COMMON +
  FS +
  /* wgsl */ `
@group(2) @binding(2) var backTex: texture_2d<f32>;
struct MOut { @location(0) near: vec4f, @location(1) far: vec4f, @location(2) z: vec4f };

fn lift(c: vec3f, k: f32) -> vec3f { let l = luminance(c); return c * mix(1.0 + k, 1.0, smoothstep(0.05, 0.22, l)) + vec3f(0.010, 0.012, 0.016) * k; }
const NEAR_END: f32 = 520.0;
const FAR_END: f32 = 3000.0;

fn backdrop(uv: vec2f, fb: vec3f) -> vec3f {
  let b = textureSampleLevel(backTex, sampClamp, uv, 0.0);
  return mix(fb, b.rgb / max(b.a, 1e-3), smoothstep(0.02, 0.3, b.a));
}

fn frontGain(p: vec3f, z: f32) -> f32 {
  let D = wu.subj.w;
  let ax = normalize(wu.subj.xz - frame.camPos.xz + 1e-4);
  let q = p.xz - frame.camPos.xz;
  let lat = abs(q.x * ax.y - q.y * ax.x) / clamp(z / D, 0.25, 1.0);
  let corr = mix(0.15, 1.2, smoothstep(18.0, 60.0, lat));
  return mix(wu.dens2.y * corr, 1.0, smoothstep(0.95, 1.4, z / D));
}

@fragment fn fs(@builtin(position) pos: vec4f) -> MOut {
  let cell = vec2i(pos.xy); let dv = i32(wu.misc.x);
  let b = cell * dv;
  var zn = 60000.0; var zf = 0.0;
  for (var k = 0; k < 4; k++) { let z = zAt(b + vec2i(k & 1, k >> 1) * (dv - 1)); zn = min(zn, z); zf = max(zf, z); }
  let z = select(zf, zn, ((cell.x + cell.y) & 1) == 0);
  let uv = (vec2f(b) + 0.5 * f32(dv)) * frame.resolution.zw;
  let ro = frame.camPos.xyz; let rd = viewRay(uv);
  let cv = max(dot(rd, frame.camFwd.xyz), 0.1);
  let tEnd = z / cv;
  let jit = ign(pos.xy, frame.params.x);
  let G = wu.light2.y;
  let air = airlight(rd);
  let here = backdrop(uv, air);
  let hc = frame.viewProjNJ * vec4f(ro + normalize(vec3f(rd.x, 0.004, rd.z)) * 1000.0, 1.0);
  let huv = clamp(hc.xy / max(hc.w, 1e-3) * vec2f(0.5, -0.5) + 0.5, vec2f(0.0), vec2f(1.0));
  let hor = backdrop(huv, air);
  let tone = mix(here, hor, 0.25);
  let base = lift(tone, 0.7) * wu.light.x;
  let kp = keyPhase(dot(rd, frame.keyDir.xyz));
  let keyC = frame.keyColor.rgb * kp * wu.light.y;
  let D = wu.subj.w;
  let sideOn = mix(1.0, 0.55, smoothstep(0.75, 0.98, abs(dot(normalize(rd.xz + 1e-4), wu.wind.xy))));
  let clearGap = mix(1.0, 0.35, smoothstep(0.12, 0.3, luminance(hor)));
  let guard = mix(1.0, 0.25, (1.0 - smoothstep(45.0, 65.0, distance((ro + rd * tEnd).xz, wu.subj.xz))) * smoothstep(4.0, 10.0, ro.y + rd.y * tEnd)) * mix(1.0, 0.4, step(285.0, stackFieldAt((ro + rd * tEnd).xz).a) * (1.0 - smoothstep(220.0, 420.0, length((ro + rd * tEnd).xz))) * smoothstep(2.0, 8.0, ro.y + rd.y * tEnd));

  var accN = vec3f(0.0); var TN = 1.0;
  var accF = vec3f(0.0); var TF = 1.0;

  let t0 = 4.0; var t1 = NEAR_END;
  var n1 = t1;
  if (rd.y < -1e-3) { n1 = min(n1, (-8.0 - ro.y) / rd.y); }
  if (rd.y > 1e-3) { n1 = min(n1, max((340.0 - ro.y) / rd.y, t0)); }
  let NN = i32(wu.misc.y);
  let K = 3.0; let eK = exp(K) - 1.0;
  var ta = t0;
  for (var i = 0; i < 96; i++) {
    if (i >= NN || ta >= tEnd || ta >= n1 || TN * TF < 0.02) { break; }
    let tb = t0 + (t1 - t0) * (exp(K * f32(i + 1) / f32(NN)) - 1.0) / eK;
    let dt0 = tb - ta; let te = min(tb, tEnd); let dt = te - ta; let tm = ta + dt * jit; ta = tb;
    let p = ro + rd * tm; let zz = tm * cv;
    let fine = 1.0 - smoothstep(8.0, 20.0, dt0);
    let fg = frontGain(p, zz) * smoothstep(8.0, 30.0, tm) * guard;
    let edge = 1.0 - smoothstep(NEAR_END * 0.6, NEAR_END, tm);
    var sR = 0.0; var sS = 0.0; var sC = 0.0; var sV = vec2f(0.0);
    if (p.y < 200.0 && wu.dens.x > 0.0) { sR = sheets(p, fine) * wu.dens.x * fg * edge * mix(1.0, clearGap, 0.8) * sideOn * (1.0 - smoothstep(1.8, 3.0, zz / D)); }
    if (p.y < 45.0 && wu.dens.y > 0.0) {
      let sea = oceanDisplaceAt(p.xz).y * (1.0 - smoothstep(150.0, 300.0, tm));
      let f = stackFieldAt(p.xz);
      let hs = max(p.y - max(sea, min(f.y, 12.0)), 0.0);
      sS = spindrift(p, hs, fine) * wu.dens.y * smoothstep(8.0, 40.0, tm) * edge * mix(1.0, fg, 0.6);
    }
    if (wu.dens2.x > 0.0) {
      let rs = distance(p.xz, wu.subj.xz);
      let shell = (1.0 - smoothstep(120.0, 240.0, rs)) * mix(0.1, 1.0, smoothstep(8.0, 35.0, distance(p, frame.beamOrigin.xyz)));
      if (shell > 0.0) { sC = scud(p, fine) * wu.dens2.x * shell * fg; }
    }
    let beh = smoothstep(1.05, 1.6, zz / D) * (1.0 - smoothstep(2.0, 3.2, zz / D));
    if (beh > 0.0 && wu.dens.z > 0.0) { sV = veil(p); sV.x *= wu.dens.z * beh * edge * mix(1.0, clearGap, 0.6); }
    let sig = (sR + sS + sC + sV.x) * G;
    if (sig < 1e-6) { continue; }
    var key = vec3f(0.0);
    if (wu.light.y > 0.0) { key = keyC * keyVis(p); }
    var cs = vec3f(0.0);
    if (sC > 1e-5) {
      let up = saturate(scudBase(p + frame.keyDir.xyz * 14.0 + vec3f(0.0, 7.0, 0.0)) * 2.2) * wu.light2.w;
      cs = lift(tone, 1.0) * wu.light.x * mix(1.1, 0.72, up) + key * 1.5 * exp(-up * 1.5);
    }
    let lv = p - frame.beamOrigin.xyz;
    let glow = frame.beamColor.rgb * wu.tone.w * 4.0 / (dot(lv, lv) + 100.0) * exp(-length(lv) / 40.0);
    let vcol = lift(mix(tone, hor, 0.3), 0.8) * wu.light2.x * (0.92 + 0.16 * sV.y) + key * 0.3;
    var L = (sR * (base + key) + sS * (base * 1.2 + key) + sC * cs + sV.x * vcol) * G;
    L += (glow + flashAt(p, rd)) * sig;
    let tr = exp(-sig * dt);
    let I = L * ((1.0 - tr) / sig);
    if (zz < wu.wind.w) { accN += TN * I; TN *= tr; } else { accF += TF * I; TF *= tr; }
  }

  let NF = i32(wu.misc.z);
  const F1: f32 = 2400.0; let f0 = 300.0; var fa = f0;
  var fEnd = min(tEnd, F1);
  if (rd.y < -1e-4) { fEnd = min(fEnd, max(ro.y, 1.0) / -rd.y + 20.0); }
  let cv0 = wu.dens.w + wu.dens2.z;
  for (var i = 0; i < 48; i++) {
    if (i >= NF || fa >= fEnd || cv0 <= 0.0) { break; }
    let tb = f0 * pow(F1 / f0, f32(i + 1) / f32(NF));
    let te = min(tb, fEnd); let dt = te - fa; let tm = fa + dt * jit; fa = tb;
    let p = ro + rd * tm;
    if (p.y > 560.0) { break; }
    var cu = vec3f(0.0);
    if (wu.dens.w > 0.0 && length(p.xz) > 250.0) { cu = curtain(p); }
    let y = max(p.y, 0.0);
    let patchN = smoothstep(0.38, 0.66, nz(vec3f((p.x - wu.wind.z * 15.0) / 4000.0, 0.31, p.z / 4000.0)).a);
    let bank = exp(-y / (8.0 + 22.0 * patchN)) * (0.5 + 1.3 * patchN) * wu.dens2.z * smoothstep(300.0, 900.0, tm);
    let sCur = cu.x * wu.dens.w * smoothstep(300.0, 450.0, tm) * mix(1.0, clearGap, 0.7);
    let sig = (sCur + bank) * G * (1.0 - smoothstep(F1 * 0.75, F1, tm));
    if (sig < 1e-7) { continue; }
    let key = keyC * sunGate(p) * 0.2;
    let shade = mix(1.3, 0.85, cu.y * wu.tone.x) * mix(1.05, 0.85, saturate(cu.z));
    let cc = lift(mix(here, hor, 0.6) * wu.cap.w, 1.1) * shade * wu.light2.x + key;
    let bc = mix(here, hor, 0.85) * 1.02 * wu.light2.x + key * 0.5;
    let L = (sCur * cc + bank * bc) / max(sCur + bank, 1e-9) + flashAt(p, rd) * 1.5;
    let tr = exp(-sig * dt);
    accF += TF * L * (1.0 - tr);
    TF *= tr;
  }
  accF *= wu.cap.y; TF = 1.0 - (1.0 - TF) * wu.cap.y; accN *= wu.cap.x; TN = 1.0 - (1.0 - TN) * wu.cap.x;
  if (wu.light.z > 0.0 && frame.beamOrigin.w > 0.0) {
    for (var bi = 0; bi < 2; bi++) {
      let ax = beamDirI(bi); let o = frame.beamOrigin.xyz;
      let w0 = ro - o; let bb = dot(rd, ax); let den = max(1.0 - bb * bb, 1e-3);
      let s = clamp((dot(ax, w0) - bb * dot(rd, w0)) / den, 0.0, 320.0);
      let tc = dot(o + ax * s - ro, rd);
      let R = (1.2 + s * 0.045 * wu.tone.y) * 1.7;
      let miss = ro + rd * tc - (o + ax * s);
      if (dot(miss, miss) > R * R) { continue; }
      let hw = min(R / sqrt(den), 60.0);
      let c0 = max(tc - hw, 1.0); let c1 = min(tc + hw, tEnd);
      if (c1 <= c0) { continue; }
      let h = (c1 - c0) / 12.0;
      var sum = 0.0;
      for (var k = 0; k < 12; k++) {
        let p = ro + rd * (c0 + (f32(k) + jit) * h);
        let e = beamAt(p, wu.tone.y);
        if (e < 0.002) { continue; }
        let m = scud(p, 1.0) * min(wu.dens2.x / 0.06, 2.0) + 0.3 * sheets(p, 0.0) * min(wu.dens.x / 0.03, 2.0);
        sum += e * m * h;
      }
      let ph = mix(phaseHG(-bb, 0.5), 0.08, 0.5) * 12.0;
      let Lc = knee(frame.beamColor.rgb * sum * ph * 0.04 * wu.light.z * G, 0.35);
      if (tc * cv < wu.wind.w) { accN += Lc * sqrt(TN); } else { accF += Lc * sqrt(TF); }
    }
  }
  var o: MOut;
  o.near = vec4f(accN, 1.0 - TN); o.far = vec4f(accF, 1.0 - TF); o.z = vec4f(z, 0.0, 0.0, 1.0);
  return o;
}`;

export const COMP =
  COMMON +
  FS +
  /* wgsl */ `
@group(2) @binding(2) var src: texture_2d<f32>;
@group(2) @binding(3) var zTex: texture_2d<f32>;
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let z = zAt(vec2i(pos.xy));
  let dm = vec2i(textureDimensions(src)) - 1;
  let fp = pos.xy / wu.misc.x - 0.5;
  let c = vec2i(floor(fp + 0.5));
  var acc = vec4f(0.0); var ws = 0.0; var best = vec4f(0.0); var bd = 1e9;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let q = clamp(c + vec2i(i, j), vec2i(0), dm);
    let s = textureLoad(src, q, 0); let zq = textureLoad(zTex, q, 0).x;
    let d = vec2f(q) - fp;
    let dz = abs(zq - z) / max(min(z, zq), 1.0);
    let w = exp(-dot(d, d) * 0.9) * exp(-dz * 12.0);
    acc += s * w; ws += w;
    if (dz < bd) { bd = dz; best = s; }
  } }
  if (ws < 1e-3) { return best; }
  return acc / ws;
}`;

export const STREAK =
  COMMON +
  /* wgsl */ `
struct SOut { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) @interpolate(flat) col: vec4f, @location(2) z: f32, @location(3) @interpolate(flat) ext: f32 };
fn h4(i: u32, s: u32) -> vec4f { let a = pcg3(vec3u(i, s, 0x51ed27u)); return vec4f(vec3f(a), f32(pcg(a.x + s))) / 4294967295.0; }
fn clump(p: vec3f, S: f32, L: u32) -> f32 {
  var c = wc(p);
  let t = wu.wind.z;
  c = vec3f(c.x - SPEED * t + wu.dens2.w * c.y, c.y + t * 9.0, c.z);
  let K = S * 1.3;
  let o = f32(L) * 0.37;
  let a = nz(c / vec3f(K, K * 2.2, K * 1.5) + o).ra;
  let b = nz(c / vec3f(K * 0.4, K * 1.2, K * 0.6) + o + 0.5).r;
  return a.y * 0.4 + a.x * 0.35 + b * 0.25;
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SOut {
  var o: SOut; o.pos = vec4f(2.0, 2.0, 2.0, 1.0);
  let per = u32(wu.rain.z);
  let L = ii / per; let id = ii % per;
  let A = h4(ii, 11u); let B = h4(ii, 77u); let C = h4(ii, 191u);
  let ro = frame.camPos.xyz; let t = wu.wind.z;
  let fall = 8.0 + 4.0 * C.x;
  var vel = wdir() * fall * wu.dens2.w * (0.75 + 0.45 * C.y) + vec3f(0.0, -fall, 0.0) + wperp() * (C.z - 0.5) * 4.0;
  var p: vec3f; var fade = 1.0; var gainL = 1.0; var lenL = 1.0; var kind = 0;
  if (L < 5u) {
    var boxes = array<f32, 5>(12.0, 26.0, 54.0, 110.0, 216.0);
    let S = boxes[L];
    vel = round(vel * 24.0 / S) * S / 24.0;
    let ctr = ro + frame.camFwd.xyz * S * 0.4;
    var r = A.xyz * S + vel * t - ctr; r -= S * floor(r / S + 0.5);
    p = ctr + r;
    let e = abs(r) / (S * 0.5);
    let dist = length(p - ro);
    fade = (1.0 - smoothstep(0.75, 1.0, max(e.x, max(e.y, e.z)))) * smoothstep(S * 0.12, S * 0.3, dist) * (1.0 - smoothstep(S * 0.55, S * 0.85, dist));
    if (fade < 0.01) { return o; }
    let env = smoothstep(0.3, 0.7, envelope(p));
    let cl = smoothstep(0.445, 0.6, clump(p, S, L));
    let dens = 0.025 + 0.75 * cl * (0.75 + 0.5 * env);
    fade *= smoothstep(A.w - 0.1, A.w + 0.1, dens);
    var gl = array<f32, 5>(0.4, 0.75, 0.85, 0.65, 0.45);
    gainL = gl[L];
    if (p.y < 30.0 && p.y < stackFieldAt(p.xz).y) { return o; }
  } else if (L == 5u) {
    kind = 1;
    let S = 108.0;
    vel = wdir() * (18.0 + 9.0 * C.y) + vec3f(0.0, 1.5, 0.0) + wperp() * (B.w - 0.5) * 3.0;
    let ctr = ro + frame.camFwd.xyz * 45.0;
    var r = A.xz * S + vel.xz * t - ctr.xz; r -= S * floor(r / S + 0.5);
    let xz = ctr.xz + r;
    let gust = smoothstep(0.5, 0.7, envelope(vec3f(xz.x, 10.0, xz.y)));
    fade = (1.0 - smoothstep(35.0, 54.0, length(r))) * smoothstep(6.0, 14.0, length(r)) * smoothstep(A.w - 0.1, A.w + 0.1, gust * wu.tone.z * 0.5);
    if (fade < 0.01) { return o; }
    p = vec3f(xz.x, oceanDisplaceAt(xz).y + 0.5 + 9.0 * B.x * B.x * (0.5 + gust), xz.y);
    gainL = 0.4; lenL = 0.8;
  } else {
    kind = 2;
    let ax = beamDirI(i32(id & 1u));
    let s = 6.0 + 150.0 * pow(A.x, 1.3);
    let S = 3.0 + s * 0.14;
    let ctr = frame.beamOrigin.xyz + ax * s;
    var r = B.xyz * S + vel * t - ctr; r -= S * floor(r / S + 0.5);
    p = ctr + r;
    fade = beamAt(p, 1.4) * step(0.93, A.w) * (0.2 + 1.2 * smoothstep(0.4, 0.62, clump(p, 60.0, 6u)));
    lenL = 1.7;
  }
  if (fade < 0.01) { return o; }
  let rel = p - ro; let dist = length(rel); let rd = rel / dist;
  let z = dot(rel, frame.camFwd.xyz);
  if (z < 0.8) { return o; }
  let tb = nz(vec3f(p / 60.0) + vec3f(t * 0.05)).rgb - 0.5;
  vel += tb * vec3f(9.0, 5.0, 9.0) * saturate(dist / 20.0 + 0.5);
  let expo = wu.rain.y * (0.5 + 1.3 * B.w * B.w) * lenL * select(1.0, mix(1.0, 2.2, saturate(dist / 60.0)), kind != 1);
  let ch = frame.viewProjNJ * vec4f(p, 1.0);
  var tail = p - vel * expo;
  let tz = dot(tail - ro, frame.camFwd.xyz);
  if (tz < 0.6) { tail = mix(p, tail, (z - 0.6) / max(z - tz, 1e-3)); }
  let ct = frame.viewProjNJ * vec4f(tail, 1.0);
  let res = frame.resolution.xy; let sc = res.y / 1080.0;
  let sh = ch.xy / ch.w * 0.5 * res; let st = ct.xy / ct.w * 0.5 * res;
  if (any(abs(ch.xy / ch.w) > vec2f(1.2))) { return o; }
  var ax2 = sh - st; var len = length(ax2);
  let dir = select(vec2f(0.0, -1.0), ax2 / max(len, 1e-4), len > 1e-3);
  let lenMax = (28.0 + 40.0 * B.z) * sc * select(1.0, 1.6, kind == 1); len = min(len, lenMax);
  let focus = smoothstep(2.0, 12.0, z);
  let sig0 = 0.55 + 0.35 * C.w;
  let sig = mix(2.6, sig0, focus) * max(sc, 0.8);
  let br = 0.3 + 1.5 * B.y * B.y * B.y + 0.3 * B.y;
  var a = 0.2 * wu.rain.x * gainL * fade * br * mix(0.3, 1.0, focus) * min(1.0, 0.4 + len / (6.0 * sc));
  a = 0.5 * (1.0 - exp(-a / 0.5));
  var col = knee(mix(ambSky(rd), airlight(rd), 0.5) * 2.8 * wu.light.x + vec3f(0.02), 2.0);
  if (kind < 2) {
    col += frame.keyColor.rgb * keyPhase(dot(rd, frame.keyDir.xyz)) * sunGate(p) * wu.light.y * 1.5;
    let zs = min(linearDepth(textureLoad(sceneDepthCopy, vec2i(clamp(ch.xy / ch.w * vec2f(0.5, -0.5) + 0.5, vec2f(0.0), vec2f(0.999)) * res), 0)), 60000.0);
    if (zs < wu.subj.w * 1.3 && abs(z - wu.subj.w) < wu.subj.w) { a *= wu.rain.w; }
    col += (frame.beamColor.rgb * beamAt(p, 1.8) * 2.5 * wu.light.z);
    if (kind == 1) { col *= 1.3; }
  } else { col = frame.beamColor.rgb * 1.0 * wu.light.z; a = min(a * 2.0, 0.25); }
  col += flashAt(p, rd) * 6.0;
  let x = select(-1.0, 1.0, (vi & 1u) == 1u); let y = select(0.0, 1.0, vi >= 2u);
  let perp = vec2f(-dir.y, dir.x);
  let ext = sig * 2.5;
  let along = mix(-ext, len + ext, y);
  let sp = sh - dir * len + dir * along + perp * x * ext;
  o.pos = vec4f(sp / (0.5 * res), 0.5, 1.0);
  o.q = vec2f(x * 2.5, along / max(len, 1e-3));
  o.ext = ext / max(len, 1e-3);
  o.col = vec4f(col, a);
  o.z = z;
  return o;
}
@fragment fn fs(i: SOut) -> @location(0) vec4f {
  let d = textureLoad(sceneDepthCopy, vec2i(i.pos.xy), 0);
  let zs = linearDepth(d);
  if (d > 0.0 && zs < i.z) { discard; }
  let s = i.q.y;
  let out_ = max(max(-s, s - 1.0), 0.0) / i.ext * 2.5;
  let prof = exp(-0.5 * (i.q.x * i.q.x + out_ * out_));
  let taper = 1.15 * pow(sin(PI * saturate(s)), 0.7);
  let a = saturate(i.col.a * prof * taper);
  return vec4f(i.col.rgb * a, a * 0.6);
}`;

export const COPY = /* wgsl */ `
@group(0) @binding(0) var srcT: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f { return textureLoad(srcT, vec2i(pos.xy), 0); }`;

export { COMMON as WX_COMMON };
