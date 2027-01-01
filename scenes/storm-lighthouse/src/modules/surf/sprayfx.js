import { SCENE } from '../../sceneDesc.js';
import { WIND } from './coast.js';
import { LACE_N } from './water.js';

const f = (x) => x.toFixed(4);

const DEFS = /* wgsl */ `
const WIND: vec2f = vec2f(${f(WIND[0])}, ${f(WIND[1])});
const WSPD: f32 = ${f(SCENE.wind.speed)};
const LOOP_: f32 = ${f(SCENE.duration)};
struct U { look: vec4f, n: vec4u, look2: vec4f, anc: vec4f };
struct Burst { root: vec4f, aim: vec4f, span: vec4f, shape: vec4f, live: vec4f, face: vec4f };
struct Parcel { p: vec4f, v: vec4f, c: vec4f, m: vec4f };
fn grainAt(p: vec3f) -> vec2f { let q = (p - u.anc.xyz) / u.anc.w; return clamp(vec2f(dot(q, camAcross()), q.y), vec2f(-60.0), vec2f(60.0)); }
fn camAcross() -> vec3f { let c = vec3f(frame.camRight.x, 0.0, frame.camRight.z); return c / max(length(c), 1e-3); }
fn keyTint() -> vec3f {
  let l = max(luminance(frame.keyColor.rgb), 1e-4);
  let amb = max(luminance(ambientDiffuse(vec3f(0, 1, 0))), 1e-4);
  return frame.keyColor.rgb / l * amb * 7.0 * (1.0 - exp(-(l / amb) / 7.0 * 1.4));
}
`;

export const SIM =
  '\n// #include gilair\n' +
  DEFS +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: U;
@group(1) @binding(1) var<storage, read> bursts: array<Burst>;
@group(1) @binding(2) var<storage, read> list: array<u32>;  //
@group(1) @binding(3) var<storage, read_write> parcels: array<Parcel>;
@group(1) @binding(5) var<storage, read> posts: array<vec4f>; //
FOG
fn r4(a: u32, b: u32, c: u32) -> vec4f { let h = pcg3(vec3u(a, b, c)); return vec4f(vec4u(h, pcg(h.x ^ h.z ^ 0x9e37u))) / 4294967295.0; }

fn sprayLight(p: vec3f, n: vec3f, occ: f32) -> vec3f {
  let v = normalize(p - frame.camPos.xyz);
  let gsh = gairShore(p, n);
  var L = ambientDiffuse(normalize(n + vec3f(0, 1.2, 0))) * u.look.x * occ * gsh.rgb;
  if (frame.keyDir.w > 0.5) {
    let ph = 0.85 + 1.5 * phaseHG(dot(v, frame.keyDir.xyz), 0.5);
    let cs = dot(v, frame.keyDir.xyz);
    var ms = 0.0; var ga = 1.0; var gg = 0.7;
    for (var o = 0; o < 3; o++) { ms += ga * mix(1.0, occ, ga) * min(phaseHG(cs, gg), 0.5); ga *= 0.55; gg *= 0.5; }
    let K = frame.keyColor.rgb * mix(0.5, 1.0, keyShadow(p, n)) * (ms * 0.6 + 0.06) * (0.85 + 0.15 * dot(n, frame.keyDir.xyz)) * occ * u.look2.z * gsh.w;
    L += K / (1.0 + luminance(K) / 1.5);
  }
  if (frame.flashPos.w > 0.0) { let q = flashLight(p); L += frame.flashColor.rgb * min(q.w, 5.0) * (0.6 + 0.4 * dot(n, q.xyz)) * INV_PI * 0.5 * occ; }
  if (frame.beamOrigin.w > 0.0) {
    for (var i = 0; i < 2; i++) { let b = beamLight(i, p); if (b.w > 0.0) { L += frame.beamColor.rgb * min(b.w, 6.0) * beamShadow(i, p) * INV_PI * 1.2; } }
  }
  let fg = sceneFog(p);
  return L * vec3f(0.95, 0.98, 1.0) * fg.a + fg.rgb;
}
//
fn gust(p: vec2f, t: f32) -> f32 {
  let s = dot(p, WIND); let c = dot(p, vec2f(-WIND.y, WIND.x));
  let w = TAU / LOOP_;
  return 0.5 * sin(w * 4.0 * t - s * 0.035 + c * 0.02) + 0.3 * sin(w * 7.0 * t - s * 0.06 - c * 0.045 + 1.3) + 0.2 * sin(w * 13.0 * t - s * 0.11 + 4.0);
}
fn faceOff(F: vec4f, x: f32) -> f32 {
  let q = saturate(x * 0.5 + 0.5) * 3.0;
  if (q < 1.0) { return mix(F.x, F.y, q); }
  if (q < 2.0) { return mix(F.y, F.z, q - 1.0); }
  return mix(F.z, F.w, q - 2.0);
}

//
fn boil(o: u32, code: u32) {
  let si = (code >> 4u) & 0x3fffu; let j = code & 15u; let full = f32((code >> 18u) & 31u);
  let A = posts[si * 2u]; let B = posts[si * 2u + 1u];
  let n2 = A.zw; let t2 = vec2f(-n2.y, n2.x);
  //
  let h0 = r4(si, j, 21u);
  let reps = 12.0 + floor(h0.x * 5.0);
  let ph = frame.camPos.w / LOOP_ * reps + h0.y;
  let cyc = u32(floor(ph)) % u32(reps);
  let h = r4(si, j * 64u + cyc, 22u);
  let alphaT = fract(ph); let age = alphaT * LOOP_ / reps;
  let at = A.xy + t2 * (h.y - 0.5) * B.y * 1.5;
  let sea = oceanHeightAt(at + n2 * 2.0);
  //
  var off = 0.0;
  for (var i = 0; i < 3; i++) { let q = at + n2 * off; off = clamp(off + clamp(1.0 - stackSdfAt(vec3f(q.x, sea + 0.5, q.y)), -3.0, 3.0), -8.0, 5.0); }
  let rise = clamp(oceanVelocityAt(at + n2 * 3.0).y, -1.0, 4.0);
  let en = B.x * (0.8 + 0.15 * max(rise, 0.0));
  let rock = max(stackFieldAt(at - n2 * (5.0 - off)).g, stackFieldAt(at - n2 * (2.5 - off)).g);
  let has = smoothstep(-1.5, 1.5, rock - sea) * step(-7.9, off) ;
  let top = en * (0.2 + 1.2 * h.z * h.z) * mix(0.6, 1.0, B.w);
  let y = 4.0 * top * alphaT * (1.0 - alphaT);
  let q = at + n2 * (off + 0.3 + h.w * 1.2 + top * 0.6 * alphaT) + WIND * age * 0.8;
  let p0 = vec3f(q.x, sea + y - 0.1, q.y);
  //
  let p = p0 + normalize(frame.camPos.xyz - p0) * 1.5;
  let z = max(dot(p - frame.camPos.xyz, frame.camFwd.xyz), 1.0);
  let pm = 2.0 * z * frame.camRight.w * frame.resolution.w;
  let r = max(0.45 + 0.35 * h0.z + 0.2 * top, pm * 1.8);
  let al = sin(3.14159 * alphaT) * saturate(en) * has * 0.24 * (12.0 / max(full, 1.0)) * (B.y / 4.0) * u.look.y;
  let n = normalize(vec3f(n2.x, 0.8, n2.y));
  let gph = frame.camPos.w / LOOP_ * TAU * 8.0;
  let mat = grainAt(p) + vec2f(cos(gph), sin(gph)) * 0.08;
  parcels[o] = Parcel(vec4f(p, r), vec4f(t2.x * 14.0, 0.5, t2.y * 14.0, 1.8), vec4f(sprayLight(p, n, 0.85), al), vec4f(mat, 0.45, u.anc.w));
}

@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= u.n.x) { return; }
  let code = list[id.x];
  if (code >= 0x80000000u) { boil(id.x, code); return; }
  let B = bursts[code >> 16u];
  let j = code & 0xffffu;
  let bs = u32(B.span.w);
  let n2 = B.aim.xy; let t2 = vec2f(-n2.y, n2.x);
  let H = max(B.aim.z, 2.0); let steep = B.aim.w; let sc = B.shape.w;
  let mid = 0.5 * (B.span.x + B.span.y); let hw = max(0.5 * (B.span.y - B.span.x), 2.0);
  let hb = r4(bs, 3u, 9u);
  let a = r4(bs, j, 1u); let b = r4(bs, j, 2u); let c4 = r4(bs, j, 3u); let d4 = r4(bs, j, 4u);
  let gA = (a.zw + b.zw - 1.0) * 2.0;

  //
  let xc = clamp(a.x * 2.0 - 1.0 + (d4.x - 0.5) * 0.3, -1.15, 1.15);
  let sgn = select(-1.0, 1.0, hb.x > 0.5);
  let peak = sgn * (0.2 + 0.3 * fract(hb.x * 7.3));
  let wideS = select(0.45 + 0.25 * hb.y, 0.28 + 0.12 * hb.y, (xc - peak) * sgn > 0.0);
  let ph = hb.zw * 6.283;
  let crown = 0.17 * sin(xc * 3.1 + ph.x) + 0.16 * sin(xc * 6.7 + ph.y) + 0.1 * sin(xc * 11.3 + ph.x * 3.0) + 0.05 * sin(xc * 19.0 + ph.y * 5.0);
  let second = 0.38 * exp(-sqr((xc + sgn * 0.3) / 0.45)) * step(0.4, hb.z);
  let env = max(max(0.25, 0.8 * exp(-sqr((xc - peak) / wideS)) + second) + crown, 0.12) * (1.0 - smoothstep(0.75, 1.2, abs(xc)));
  let along = mid + xc * hw;

  //
  let kind = a.y;
  var fine = smoothstep(0.45, 1.0, c4.x) ;
  let haze = kind > 0.93;
  let foot = kind < 0.22;
  //
  let hf = env * (0.03 + 0.97 * pow(b.x, mix(1.3, 0.7, fine)));
  fine = saturate(fine * 0.6 + hf * 0.6);
  var h = H * hf;
  //
  let run = abs(xc - peak) * 0.45;
  let feed = select(0.5 * b.y * b.y, 1.9 * d4.y, d4.y > 0.35 && hf < 0.75);
  var tau0 = feed * B.span.z + run;
  h *= 1.0 - 0.35 * saturate((feed - 0.6) / 1.3);
  var vt = mix(28.0, 14.0, fine) * (0.85 + 0.3 * c4.y);
  let spread = 0.10 + 0.10 * hb.w;
  var lat = (xc - peak) * (0.3 + 0.2 * hb.z) - sgn * 0.08 + gA.x * spread + B.shape.z / 25.0;
  var outw = 0.18 + 0.12 * hb.w + gA.y * spread + (0.25 * (1.0 - hf));
  var back = (1.2 + 3.0 * (1.0 - hf)) * d4.z * sc;
  var rad = (0.75 + 0.45 * d4.w) * sc * (1.6 - 0.8 * min(hf, 1.0));
  var mass = 1.0 - 0.55 * hf;
  var life = 3.2 + 0.8 * c4.z;
  var stretch = 0.0;
  if (foot) {
    //
    h = H * (0.08 + 0.4 * b.x * b.x) * (0.35 + 0.65 * min(env, 1.0)); tau0 = -0.25 + 3.0 * b.y;
    vt = 20.0; outw = 0.3 + 0.6 * c4.w; lat = xc * 0.4 + gA.x * 0.3; back = 4.5 * d4.z * sc; rad = (1.0 + 0.6 * d4.w) * sc; mass = 1.1 * (1.0 - smoothstep(1.4, 2.8, tau0)); fine = 0.2;
  }
  if (haze) { vt = 5.0 + 3.0 * c4.y; h = H * env * (0.3 + 0.6 * b.x); rad *= 2.0; mass = 0.22 * u.look.w * B.live.z; fine = 1.0; life = 2.6; stretch = 1.0; }
  else { mass *= mix(1.0, u.look.z, fine); }
  let sl = 1.0 - steep;
  outw = mix(outw, -0.9 - 1.0 * c4.w, sl);
  lat += sl * gA.x * 0.4;
  h *= mix(1.0, 0.6, sl * sl);

  let age = B.live.x - tau0;
  if (age <= 0.0 || age > life) { parcels[id.x].c = vec4f(0.0); parcels[id.x].p = vec4f(B.root.xyz, 0.0); return; }

  let r2 = B.root.xz + t2 * along - n2 * faceOff(B.face, xc) + n2 * back;
  let sea0 = oceanHeightAt(r2 + n2 * 3.0);
  var y0 = B.root.y;
  //
  y0 = select(mix(y0, clamp(sea0, y0 - 5.0, y0 + 2.0), saturate(tau0 / 1.0)), sea0, foot);
  //
  let k = 9.81 / (vt * vt);
  let vy = sqrt(9.81 / k * (exp(min(2.0 * k * h, 5.0)) - 1.0));
  var v = vec3f(t2.x * lat + n2.x * outw, 1.0, t2.y * lat + n2.y * outw) * vy / max(1.0, sqrt(1.0 + 0.15 * (lat * lat + outw * outw)));
  var p = vec3f(r2.x, y0 - 0.6, r2.y);
  let g0 = gust(r2, B.root.w + tau0 + 1.0);
  let windIn = -dot(WIND, n2);
  //
  let tp = vec3f(xc * 0.35 + hb.x * 7.0, hf * 0.5 + tau0 * 0.3, hb.y * 3.0);
  let e1 = volNoise(tp).a - 0.5; let e2 = volNoise(tp + vec3f(0.41, 0.23, 0.67)).a - 0.5;
  let swirl = t2 * e1 + n2 * e2;
  let NS = 14;
  let dt = age / f32(NS);
  for (var i = 0; i < NS; i++) {
    let t = (f32(i) + 0.5) * dt;
    let up = saturate((p.y - B.root.y) / H);
    let spd = WSPD * (0.55 + 0.25 * g0) * (0.35 + 0.65 * up);
    var w = WIND * spd;
    let off = dot(p.xz - B.root.xz, n2);
    let under = (1.0 - smoothstep(-4.0, 4.0, p.y - B.shape.x)) * (1.0 - smoothstep(3.0, 20.0, off)) * steep;
    let wn = dot(w, n2);
    //
    if (windIn > 0.0) { let blk = under * 0.75; w -= n2 * wn * blk; w += t2 * (-wn * blk * 0.35 * sign(dot(WIND, t2) + 1e-3)); }
    else { w *= 1.0 - 0.6 * under; }
    w += swirl * 14.0 * up;
    //
    let kk = k * mix(0.6, 1.0, smoothstep(0.1, 1.0, t)) * (1.0 + 0.3 * fine);
    v.y -= 9.81 * dt;
    let air = vec3f(w.x, 0.0, w.y);
    let r = v - air;
    v = air + r / (1.0 + kk * length(r) * dt);
    p += v * dt;
    let off2 = dot(p.xz - r2, n2);
    let lim = -(p.y - y0) * mix(1.8, 0.25, steep) - back - 0.5;
    if (p.y < B.shape.x && off2 < lim) {
      p = vec3f(p.x + n2.x * (lim - off2), p.y, p.z + n2.y * (lim - off2));
      let vn = dot(v.xz, n2);
      if (vn < 0.0) { v = vec3f(v.x - n2.x * vn, v.y, v.z - n2.y * vn); }
    }
  }
  let hN = saturate((p.y - B.root.y) / H);
  let sea = oceanHeightAt(p.xz + n2 * 2.0);
  let grow = 1.0 + (0.25 + 0.45 * fine) * saturate(age / 2.0);
  let rr = rad * grow;
  //
  var al = mass * smoothstep(0.0, 0.25, age) * (1.0 - smoothstep(0.55, 1.0, age / life));
  al *= mix(1.0, 0.6, hN) * smoothstep(-1.5 * rr, -0.2 * rr, p.y - sea) * (1.0 - smoothstep(2.8, 4.4, B.live.x));
  al *= exp(-max(age - 1.4, 0.0) * (0.3 + 0.4 * fine));
  //
  let cover = 5.2 * H * hw / max(B.live.y, 20.0);
  let norm = al * cover / (rr * rr);
  let rel = p.xz - B.root.xz - t2 * mid;
  let side = normalize(vec3f(rel.x - t2.x * peak * hw + n2.x * 2.0, (hN - env * 0.5) * H * 0.9 + 0.5, rel.y - t2.y * peak * hw + n2.y * 2.0));
  let topness = saturate((p.y - B.root.y) / max(H * env * 0.9, 2.0));
  let lit = saturate(0.5 + 0.9 * dot(normalize(rel - t2 * peak * hw + n2 * 3.0), normalize(frame.keyDir.xz)));
  let occ = mix(0.65, 1.05, topness) * mix(0.65, 1.12, lit) * (1.0 + crown * 0.5);
  let col = sprayLight(p, side, occ);
  //
  let ta = max(B.live.x - 0.3, 0.0);
  let vb = sqrt(9.81 * H * 1.1);
  let rise = vb * ta * exp(-ta * 0.35) - 2.2 * ta * ta;
  let carry = WIND * WSPD * 0.12 * ta * ta / (1.0 + ta * 0.5);
  let mat = grainAt(p - vec3f(carry.x, rise, carry.y));
  parcels[id.x] = Parcel(vec4f(p, rr), vec4f(v, fine + stretch), vec4f(col, max(norm, 0.0) * u.look.y * B.live.w), vec4f(mat, saturate(topness * 0.85 + age * 0.12 - 0.1) * select(1.0, 0.5, foot), u.anc.w));
}
`;

export const SPLAT =
  DEFS +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> u: U;
@group(2) @binding(1) var<storage, read> parcels: array<Parcel>;
struct Acc { @location(0) a: vec4f, @location(1) b: vec4f };
struct V { @builtin(position) pos: vec4f, @location(0) c: vec4f, @location(1) q: vec4f, @location(2) mat: vec3f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  var o: V; o.pos = vec4f(2, 2, 2, 1);
  let A = parcels[ii];
  if (A.c.a < 0.002) { return o; }
  let c = A.p.xyz;
  let z = dot(c - frame.camPos.xyz, frame.camFwd.xyz);
  if (z < 3.0) { return o; }
  let vd = normalize(c - frame.camPos.xyz);
  let pm = 2.0 * z * frame.camRight.w * frame.resolution.w;
  let r0 = A.p.w * 1.8;
  let r = clamp(r0, pm * 2.0, pm * 200.0);
  let vp = A.v.xyz - vd * dot(A.v.xyz, vd);
  let vl = length(vp);
  let ax = select(frame.camUp.xyz, vp / max(vl, 1e-3), vl > 0.2);
  let ext = min(vl * 0.1, r * mix(0.7, 1.2, saturate(A.v.w - 1.0)));
  let sd = cross(vd, ax);
  let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  let os = sd * q.x * r + ax * q.y * (r + ext);
  o.pos = frame.viewProjNJ * vec4f(c + os, 1.0);
  let keep = min(1.0, (r0 * r0) / (r * r * (1.0 + ext / r)) );
  o.c = vec4f(A.c.rgb, A.c.a * select(keep, r / (r + ext), r0 > r) * smoothstep(4.0, 16.0, z));
  o.q = vec4f(q, z, r);
  o.mat = vec3f(A.m.xy + vec2f(dot(os, camAcross()), os.y) / A.m.w, A.m.z);
  return o;
}
@fragment fn fs(i: V) -> Acc {
  let r2 = dot(i.q.xy, i.q.xy);
  if (r2 >= 1.0) { discard; }
  let sz = linearDepth(textureLoad(sceneDepthCopy, vec2i(i.pos.xy), 0));
  let df = saturate((sz - i.q.z) / (1.2 * i.q.w) + 0.3);
  if (df <= 0.0) { discard; }
  let k = 1.0 - r2;
  let tau = k * k * 1.3 * i.c.a * df;
  return Acc(vec4f(i.c.rgb * tau, tau), vec4f(log2(max(i.q.z, 1.0)), i.mat) * tau);
}`;

export const COMP =
  DEFS +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> u: U;
@group(2) @binding(1) var accA: texture_2d<f32>;
@group(2) @binding(2) var accB: texture_2d<f32>;
@group(2) @binding(3) var grainT: texture_2d<f32>; //
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  return vec4f(f32((vi << 1u) & 2u) * 2.0 - 1.0, f32(vi & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
fn tauAt(uv: vec2f) -> f32 { return min(textureSampleLevel(accA, sampClamp, uv, 0.0).a, 5.0); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let A = textureLoad(accA, vec2i(fc.xy), 0);
  if (A.a < 0.004) { discard; }
  let uv = fc.xy * frame.resolution.zw;
  let Bm = textureLoad(accB, vec2i(fc.xy), 0) / A.a;
  let z = exp2(Bm.x);
  let pm = 2.0 * z * frame.camRight.w * frame.resolution.w;
  let lod = log2(pm / (12.0 * clamp(z / 300.0, 1.0, 6.0)) * 512.0) - 0.6;
  let gq = Bm.yz;
  let ldw = normalize(vec3f(0.0, 1.0, 0.0) + frame.keyDir.xyz);
  let ld2 = vec2f(dot(ldw, camAcross()), ldw.y);
  let wq = (textureSampleLevel(grainT, sampRepeat, gq * 0.5 + 0.7, 3.0).a - 0.5) * vec2f(0.06, 0.03);
  let g0 = textureSampleLevel(grainT, sampRepeat, (gq + wq) * vec2f(0.9, 0.45), max(lod - 0.6, 0.0));
  let gl = textureSampleLevel(grainT, sampRepeat, (gq + wq + ld2 * 0.06) * vec2f(0.9, 0.45), max(lod - 0.6, 0.0));
  let g1 = textureSampleLevel(grainT, sampRepeat, (gq + wq) * vec2f(2.0, 1.05) + 0.31, max(lod + 0.2, 0.0));
  let g2 = textureSampleLevel(grainT, sampRepeat, gq * vec2f(2.7, 1.2) + 0.57, max(lod + 1.1, 0.0));
  let br = saturate(Bm.w);
  let gr = u.look2.w * (1.0 - smoothstep(3.0, 6.0, lod)) * (1.0 - smoothstep(400.0, 650.0, z));
  //
  let thin = (1.0 - smoothstep(0.6, 3.5, A.a)) * smoothstep(0.2, 0.7, br);
  let broad = (g0.r - 0.5) * 2.8 + (g1.r - 0.5) * 1.5;
  let dots = (g1.g - 0.12) * 2.2 + (g2.b - 0.1) * 1.6 + (g2.g - 0.12) * 1.2;
  let amt = gr * (0.4 + 0.6 * thin);
  //
  let T = max(A.a * exp2(clamp((broad + dots * (0.4 + 0.8 * thin)) * amt, -3.0, 2.0)), 0.0);

  let m2uv = vec2f(1.0 / frame.camUp.w, -1.0) / (2.0 * z * frame.camRight.w);
  let ld = normalize(vec3f(0.0, 1.0, 0.0) + frame.keyDir.xyz);
  let l2 = vec2f(dot(ld, frame.camRight.xyz), dot(ld, frame.camUp.xyz));
  let st = (l2 / max(length(l2), 0.4)) * m2uv * (clamp(z / 220.0, 1.0, 5.0));
  let pp = vec2f(-st.y, st.x);
  //
  let occ = 0.3 * tauAt(uv + st * 2.0) + 0.4 * tauAt(uv + (st + pp * 0.3) * 4.5) + 0.3 * tauAt(uv + (st - pp * 0.3) * 8.0);
  let behind = 0.5 * (tauAt(uv - st * 2.0 + pp) + tauAt(uv - st * 2.0 - pp));
  let relief = clamp(1.0 + 0.2 * (behind - occ), 0.78, 1.2);
  let shade = mix(1.0, (0.62 + 0.55 * exp(-occ * 0.8)) * relief, u.look2.y);
  let billow = clamp((g0.r - gl.r) * 2.0, -0.16, 0.16);
  var col = A.rgb / A.a * shade * (1.0 + (billow + broad * 0.06 + dots * 0.1) * gr);
  col *= mix(vec3f(0.92, 0.96, 1.02), vec3f(1.0), saturate(T * 0.6));
  let cap = u.look2.x;
  let a = cap * (1.0 - exp(-T / cap)) * smoothstep(0.004, 0.05, A.a);
  return vec4f(col * a, a);
}`;

export const COLLAR = (fog) =>
  DEFS +
  fog +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> u: U;
@group(2) @binding(1) var<storage, read> col: array<vec4f>; //
@group(2) @binding(2) var laceT: texture_2d<f32>;
struct V { @builtin(position) pos: vec4f, @location(0) c: vec4f, @location(1) m: vec4f, @location(2) q: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  var o: V; o.pos = vec4f(2, 2, 2, 1);
  let a = col[ii * 2u]; let b = col[ii * 2u + 1u];
  if (b.y <= 0.0) { return o; }
  let c = vec3f(a.x + b.z * 8.0, a.y + b.x * 0.25, a.z + b.w * 8.0);
  let z = dot(c - frame.camPos.xyz, frame.camFwd.xyz);
  if (z < 250.0) { return o; }
  let vd = normalize(c - frame.camPos.xyz);
  let hx = hashU(ii * 13u + 1u);
  let pm = 2.0 * z * frame.camRight.w * frame.resolution.w;
  let side = abs(dot(normalize(vd.xz), b.zw));
  let rx = max(a.w * mix(0.7, 1.3, side), pm * 4.0) * (0.8 + 0.4 * hx);
  let ry = max(b.x * 0.75, pm * 1.8);
  let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  let rt = normalize(vec3f(frame.camRight.x, 0.0, frame.camRight.z));
  o.pos = frame.viewProjNJ * vec4f(c + rt * q.x * rx + vec3f(0, q.y * ry, 0), 1.0);
  var L = ambientDiffuse(vec3f(0, 1, 0)) * u.look.x;
  let n = normalize(vec3f(b.z, 1.0, b.w));
  if (frame.keyDir.w > 0.5) { L += keyTint() * u.look2.z * mix(0.4, 1.0, keyShadow(c + vec3f(0, 6, 0), n)) * (0.7 + 0.4 * dot(n, frame.keyDir.xyz)); }
  if (frame.flashPos.w > 0.0) { L += frame.flashColor.rgb * min(flashLight(c).w, 6.0) * INV_PI * 0.6; }
  let fg = sceneFog(c);
  let k = smoothstep(300.0, 550.0, z) * (1.0 - smoothstep(0.3, 0.7, -vd.y)) * mix(0.6, 1.0, side);
  o.c = vec4f(L * fg.a + fg.rgb, b.y * k * saturate(b.x * 0.75 / ry));
  o.m = vec4f(q, hx, z);
  o.q = vec4f(rx, max(log2(pm / rx * 0.3 * ${LACE_N}.0), 0.0), 0.0, 0.0);
  return o;
}
@fragment fn fs(i: V) -> @location(0) vec4f {
  let q = i.m.xy; let y = q.y * 0.5 + 0.35;
  let win = saturate(1.0 - q.x * q.x) * (1.0 - smoothstep(0.6, 1.0, q.y)) * smoothstep(-1.0, -0.4, q.y);
  if (win <= 0.0) { discard; }
  let d = linearDepth(textureLoad(sceneDepthCopy, vec2i(i.pos.xy), 0));
  let df = saturate((d - i.m.w + i.q.x) / (i.q.x * 1.2));
  let ph = frame.camPos.w / LOOP_;
  let uv = vec2f(q.x * 0.16, -q.y * 0.14) + i.m.z * 9.0;
  let n0 = textureSampleLevel(laceT, sampRepeat, uv * 0.6 + vec2f(ph, 0.0), i.q.y + 1.0);
  let n1 = textureSampleLevel(laceT, sampRepeat, uv + vec2f(0.0, ph * 3.0), i.q.y);
  let f = (1.0 - y * 1.4) * (0.4 + 1.0 * n0.a) + (n1.g - 0.5) * 0.25 + (n1.r - 0.5) * 0.4 + (n1.a - 0.5) * 0.4;
  let a = saturate(smoothstep(0.0, 1.0, f) * win * i.c.a * df);
  return vec4f(i.c.rgb * a, a);
}`;
