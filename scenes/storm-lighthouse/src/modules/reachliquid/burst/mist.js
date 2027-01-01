import { unpackAB } from '../../../engine/zstd.js';

export const MLOOK = {
  endMist: 1.0,
  endFine: 0.05,
  endHand: 1.0,
  endBright: 0.62,
  endGrow: 1.5,
  endWisp: 1.1,
  endGlow: 0.7,
  endWind: 1.0,
  endConv: 1.0,
  endKids: 10,
  endSink: 0.45,
  endShade: 1.0,
  endStretch: 1.2,
  endMax: 0.85,
  endCurl: 1.3,
  endAmb: 1.5,
  endShear: 1.0,
  endScale: 1.7,
  endCut: -0.5,
  endVar: 1.0,
  endDrag: 1.0,
  endScat: 1.4,
  endLift: 0.9,
  endDrop: 1.1,
  endGap: 1.0,
  endLow: 1.0,
  endFall: 1.0,
  endDropMax: 0.25,
};
const MK = Object.keys(MLOOK);
const SUB = 8;

const HEAD = /* wgsl */ `
struct MU { tm: vec4f, wind: vec4f, lo: vec4f, ext: vec4f, dim: vec4u, k: array<vec4f, ${MK.length / 4}> };
${MK.map((k, i) => `fn ${k}() -> f32 { return mu.k[${i >> 2}].${'xyzw'[i & 3]}; }`).join('\n')}
struct Car { p: vec4f, v: vec4f, m: vec4f };
fn mrnd(a: u32, b: u32) -> vec3f { return vec3f(pcg3(vec3u(a, b, 4243u))) / 4294967295.0; }
fn airAt(y: f32) -> vec3f { return mu.wind.xyz * (0.55 + 0.45 * smoothstep(0.0, 30.0, y)) * endWind(); }
fn fly(p: vec3f, v: vec3f, u: vec3f, tau: f32, t: f32) -> vec3f { return p + u * t + (v - u) * tau * (1.0 - exp(-t / tau)); }
fn flyV(v: vec3f, u: vec3f, tau: f32, t: f32) -> vec3f { return u + (v - u) * exp(-t / tau); }
fn eddy(p: vec3f, t: f32) -> vec3f {
  let q = (p - mu.wind.xyz * t * 0.8) * 0.33;
  return vec3f(sin(q.y * 1.3 + q.z + 1.7 * sin(q.x * 0.7)), 0.6 * sin(q.z * 1.1 + q.x * 0.9 + 2.0 + sin(q.y)), sin(q.x * 1.2 + q.y * 0.8 + 4.0 + sin(q.z * 0.6)));
}
fn convT(vt: f32) -> f32 { return (0.1 + 0.08 * vt) * endConv(); }
fn tailK() -> f32 { return 1.0 - smoothstep(mu.tm.w - 1.5, mu.tm.w - 0.05, mu.tm.x); }
fn paceOf(p: vec3f, r: f32) -> f32 { let n = 0.5 + 0.5 * sin(p.y * 0.45 + p.z * 0.13 + 1.5 * sin(p.x * 0.21)); return mix(1.0, 0.4 + 1.1 * mix(n, r, 0.4), endShear()); }
`;

const SPLAT =
  HEAD +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> mu: MU;
@group(1) @binding(1) var<storage, read> C: array<Car>;
@group(1) @binding(2) var<storage, read_write> acc: array<atomic<u32>>;
fn put(p: vec3f, w: f32, age: f32) {
  let g = (p - mu.lo.xyz) / mu.lo.w - 0.5;
  let b = vec3i(floor(g)); let f = g - floor(g); let d = vec3i(mu.dim.xyz);
  if (any(b < vec3i(0)) || any(b >= d - 1)) { return; }
  for (var c = 0; c < 8; c++) {
    let o = vec3i(c & 1, (c >> 1) & 1, c >> 2);
    let ww = select(1.0 - f, f, o == vec3i(1));
    let x = w * ww.x * ww.y * ww.z; let q = b + o;
    let i = u32(q.x + d.x * (q.y + d.y * q.z)) * 2u;
    let a = u32(x * 4096.0 + 0.5);
    if (a > 0u) { atomicAdd(&acc[i], a); atomicAdd(&acc[i + 1u], u32(x * min(age, 4.0) * 1024.0 + 0.5)); }
  }
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let n = gid.x; let i = n / ${SUB}u; let s = n % ${SUB}u;
  if (i >= mu.dim.w) { return; }
  let c = C[i]; let age = mu.tm.x - c.p.w; if (age <= 0.0) { return; }
  let land = c.m.z < 0.0; let life = abs(c.m.z);
  let h = mrnd(i, s); let h2 = mrnd(i, s + 77u);
  let vt = c.v.w; let tau = vt / 9.81;
  let air = airAt(c.p.y);
  //
  let tc = convT(vt);
  var born = select(tc * (0.05 + 1.1 * (f32(s) + h.x) / ${SUB}.0), 0.0, land);
  born = min(born, c.m.y);
  let ma = age - born; if (ma <= 0.0) { return; }
  let u1 = air - vec3f(0, vt, 0);
  let p1 = fly(c.p.xyz, c.v.xyz, u1, tau, born);
  var v1 = flyV(c.v.xyz, u1, tau, born); v1.y = clamp(v1.y, -9.0, 0.3);
  let vm = (1.0 + 2.2 * h.y) * endSink() * (0.7 + 0.6 * smoothstep(12.0, 28.0, p1.y));
  //
  let pace = paceOf(c.p.xyz, mrnd(i, 9u).x);
  var p = fly(p1, v1, air * pace - vec3f(0, vm, 0), (0.2 + 0.35 * h.z) * endDrag(), ma);
  //
  let r = (1.0 + (2.0 + 1.8 * h2.x) * pow(ma, 0.8)) * endGrow();
  let wd = normalize(mu.wind.xyz + vec3f(1e-4, 0, 0));
  let o = (h2 + mrnd(i, s + 191u) - 1.0) * 1.7;
  let oy = select(o.y * 1.3, o.y * 0.8 * endLift(), o.y > 0.0);
  p += (vec3f(o.x, oy, o.z) + wd * dot(o, wd) * 1.6 * endStretch()) * r;
  let ed = eddy(p, mu.tm.x);
  p += vec3f(ed.x, ed.y * 0.5, ed.z) * (0.4 + 2.0 * min(ma, 2.5)) * endCurl();
  p.y -= 0.08 * r;
  let grow = smoothstep(0.0, 0.7, ma);
  let fade = exp(-max(ma - 0.5, 0.0) * 2.0 / life) * (1.0 - smoothstep(life * 0.6, life, ma));
  let yld = mix(1.0, f32(u32(c.m.w) >> 16u) / 255.0 * 2.2, endVar());
  //
  let w = c.m.x * mu.tm.y * mu.ext.w / ${SUB}.0 * grow * fade * endMist() * yld * tailK() * mix(1.05, 0.85, saturate(pace - 0.4));
  put(p, w, ma);
}`;

const RESOLVE =
  '\n// #include gilair\n' +
  HEAD +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> mu: MU;
@group(1) @binding(1) var<storage, read> acc: array<u32>;
@group(1) @binding(2) var<storage, read> gm: array<f32>;
@group(1) @binding(3) var vol: texture_storage_3d<rgba16float, write>;
fn sig(q: vec3i) -> f32 {
  let d = vec3i(mu.dim.xyz); if (any(q < vec3i(0)) || any(q >= d)) { return 0.0; }
  return f32(acc[u32(q.x + d.x * (q.y + d.y * q.z)) * 2u]) / 4096.0 / (mu.lo.w * mu.lo.w * mu.lo.w);
}
fn ground(xz: vec2f) -> f32 {
  let n = i32(mu.wind.w); let g = clamp((xz - mu.lo.xz) / mu.ext.xz * f32(n) - 0.5, vec2f(0.0), vec2f(f32(n) - 1.001));
  let b = vec2i(g); let f = fract(g); let i = b.y * n + b.x;
  return mix(mix(gm[i], gm[i + 1], f.x), mix(gm[i + n], gm[i + n + 1], f.x), f.y);
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) gid: vec3u) {
  if (any(gid >= mu.dim.xyz)) { return; }
  let q = vec3i(gid); let d = vec3i(mu.dim.xyz);
  let i = u32(q.x + d.x * (q.y + d.y * q.z)) * 2u;
  let raw = f32(acc[i]) / 4096.0;
  var s = sig(q) * 0.4;
  s += 0.1 * (sig(q + vec3i(1, 0, 0)) + sig(q - vec3i(1, 0, 0)) + sig(q + vec3i(0, 1, 0)) + sig(q - vec3i(0, 1, 0)) + sig(q + vec3i(0, 0, 1)) + sig(q - vec3i(0, 0, 1)));
  if (s <= 1e-5) { textureStore(vol, q, vec4f(0.0, 0.0, 1.0, 1.0)); return; }
  let p = mu.lo.xyz + (vec3f(q) + 0.5) * mu.lo.w;
  let age = select(1.0, f32(acc[i + 1u]) / 1024.0 / max(raw, 1e-4), raw > 0.01);
  //
  s *= smoothstep(-0.5, 3.0, p.y - ground(p.xz));
  var up = 0.0; var ky = 0.0;
  for (var k = 1; k <= 6; k++) {
    up += sig(q + vec3i(0, k, 0));
    ky += sig(q + vec3i(round(frame.keyDir.xyz * f32(k) * 1.5)));
  }
  var tv = exp(-up * mu.lo.w * 0.8); var tk = exp(-ky * mu.lo.w * 1.5 * 0.8);
  if (gairOn()) { let gm = gairMist(p); tv *= sqrt(gm.x); tk *= gm.y; }
  textureStore(vol, q, vec4f(s, age, tv, tk));
}`;

const LIGHT = /* wgsl */ `
fn mKey(p: vec3f) -> f32 {
  let c = frame.keyShadowMat * vec4f(p + vec3f(0, 0.5, 0), 1.0);
  let uv = c.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || c.z <= 0.0 || c.z >= 1.0) { return sunGate(p); }
  var s = textureSampleCompareLevel(keyShadowMap, sampShadow, uv, c.z + 0.0015);
  if (lookOn()) { s *= lookKeyPool(p); }
  return mix(0.25, 1.0, s) * sunGate(p) * step(0.5, frame.keyDir.w);
}
fn mAmb() -> vec3f { var a = ambientDiffuse(vec3f(0, 1, 0)); if (lookOn()) { a += lookSkyFill(vec3f(0, 1, 0)) * 0.5; } return a; }
fn mTone(c0: vec3f) -> vec3f {
  var c = mix(vec3f(luminance(c0)), c0, 0.4);
  let l = luminance(c); let kn = 1.4; if (l > kn) { c *= (kn + (l - kn) / (1.0 + (l - kn) / kn)) / l; }
  return c;
}
`;

const MARCH =
  HEAD +
  LIGHT +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> mu: MU;
@group(2) @binding(1) var vol: texture_3d<f32>;
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f { return vec4f(f32((vi << 1u) & 2u) * 2.0 - 1.0, f32(vi & 2u) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = fc.xy * 2.0 * frame.resolution.zw;
  let ro = frame.camPos.xyz; let rd = viewRay(uv);
  let inv = 1.0 / select(rd, vec3f(1e-6), abs(rd) < vec3f(1e-6));
  let ta = (mu.lo.xyz - ro) * inv; let tb = (mu.lo.xyz + mu.ext.xyz - ro) * inv;
  let t0 = max(max(max(min(ta.x, tb.x), min(ta.y, tb.y)), min(ta.z, tb.z)), 0.5);
  let sd = textureLoad(sceneDepthCopy, min(vec2i(fc.xy) * 2, vec2i(frame.resolution.xy) - 1), 0);
  let ts = linearDepth(sd) / max(dot(rd, frame.camFwd.xyz), 0.1);
  let t1 = min(min(min(max(ta.x, tb.x), max(ta.y, tb.y)), max(ta.z, tb.z)), ts);
  if (t1 <= t0) { discard; }
  let N = 40; let dt = (t1 - t0) / f32(N);
  var t = t0 + dt * ign(fc.xy, frame.params.x);
  let amb = mAmb();
  let mu_ = dot(rd, frame.keyDir.xyz);
  let ph = min(mix(phaseHG(mu_, 0.8), phaseHG(mu_, 0.3), 0.5), 1.2);
  let wd = normalize(mu.wind.xyz + vec3f(1e-4, 0, 0)); let acw = vec3f(-wd.z, 0.0, wd.x);
  let drift = mu.wind.xyz * mu.tm.x * 0.7 * endWind() - vec3f(0, 1.2 * mu.tm.x, 0);
  let sh = mKey(ro + rd * mix(t0, t1, 0.5));
  var T = 1.0; var col = vec3f(0.0); var tw = 0.0; var ws = 0.0; var ag = 0.0;
  for (var i = 0; i < 40; i++) {
    let p = ro + rd * t;
    let g = (p - mu.lo.xyz) / mu.ext.xyz;
    let v = textureSampleLevel(vol, sampClamp, g, 0.0);
    if (v.x > 2e-4) {
      //
      var q = (p - drift) / endScale(); q -= wd * dot(q, wd) * min(0.5 * endStretch(), 0.8);
      let n1 = volNoise(q / 30.0); let n2 = volNoise(q / 10.0 + n1.a * 0.2);
      let nz = (n1.a - 0.5) * 3.0 + (n2.a - 0.5) * 1.6;
      let e3 = min(g, 1.0 - g); let edge = smoothstep(0.0, 0.06, min(e3.x, min(e3.y, e3.z)));
      //
      let low = mix(1.0, smoothstep(6.0, 16.0, p.y) * 0.8 + 0.2, endLow());
      let s = v.x * max(exp(nz * 1.1) - 0.3, 0.0) * smoothstep(0.0, 0.012, v.x) * edge * low * smoothstep(0.0, 5.0, ts - t);
      if (s > 0.0) {
        let sky = mix(1.0, 0.35 + 0.65 * v.z * v.z, endShade());
        var c = amb * endAmb() * sky + frame.keyColor.rgb * sh * v.w * (0.2 + ph * 1.1 * endGlow());
        c *= 1.0 + 0.2 * clamp((n1.a - n2.a) * 4.0 + nz * 0.5, -1.0, 1.0);
        let a = exp(-s * dt);
        col += T * (1.0 - a) * c; tw += T * (1.0 - a) * t; ag += T * (1.0 - a) * v.y; ws += T * (1.0 - a);
        T *= a;
        if (T < 0.03) { break; }
      }
    }
    t += dt;
  }
  if (ws < 1e-3) { discard; }
  var tau = -log(max(T, 1e-3));
  //
  let mx = endMax(); tau = mx * (1.0 - exp(-tau / mx));
  //
  {
    let cen = mu.lo.xyz + mu.ext.xyz * 0.5;
    let dn = dot(rd, acw); let tp = dot(cen - ro, acw) / select(dn, 1e-3, abs(dn) < 1e-3);
    let side = smoothstep(0.25, 0.6, abs(dn)) * step(0.0, tp);
    let pw = ro + rd * mix(tw / ws, tp, side) - drift;
    let al = dot(pw, wd) + dot(pw, acw) * (1.0 - side); let up = pw.y + 0.1 * al;
    var q = vec2f(al / (1.0 + 1.3 * endStretch()), (up + 2.5 * sin(al * 0.13 + mu.tm.x * 0.4)) * 1.1) / endScale();
    let n0 = volNoise(vec3f(q / 40.0, 0.31 + mu.tm.x * 0.02));
    q += (n0.gr - 0.5) * 9.0 * endCurl();
    let n1 = volNoise(vec3f(q / 22.0, 0.57 + mu.tm.x * 0.03)); let n2 = volNoise(vec3f(q * vec2f(1.0, 1.3) / 8.0, 0.13));
    let n3 = volNoise(vec3f(q.x / 9.0, q.y / 3.0, 0.71));
    //
    let n4 = volNoise(vec3f((al + (n0.g - 0.5) * 6.0) / 14.0, (up + mu.tm.x * 5.0) / 50.0, 0.43));
    let young = (1.0 - smoothstep(0.2, 1.1, ag / ws)) * endFall();
    let nz = (n0.a - 0.5) * 3.0 + (n1.a - 0.5) * 4.0 + (n2.a - 0.5) * 2.2 + (n3.a - 0.5) * 1.8 * (1.0 - young) + (n4.a - 0.5) * 4.0 * young;
    let old = smoothstep(0.1, 1.5, ag / ws);
    let thin = 1.0 - smoothstep(0.1, 0.8, tau / mx);
    let cut = endCut() + 0.5 * old + 0.5 * thin;
    let soft = 0.6 / endWisp();
    let wisp = smoothstep(cut - soft, cut + soft, nz) * (0.6 + 0.4 * saturate((nz - cut) * 0.8));
    tau *= mix(1.0, wisp, endGap());
  }
  var c = mTone(col / ws * endBright());
  let fg = sceneFog(ro + rd * (tw / ws)); c = c * fg.a + fg.rgb;
  return vec4f(c * tau, tau);
}`;

const FINE =
  '\n// #include gilair\n' +
  HEAD +
  LIGHT +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> mu: MU;
@group(2) @binding(1) var<storage, read> C: array<Car>;
struct V { @builtin(position) pos: vec4f, @location(0) q: vec4f, @location(1) @interpolate(flat) c: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  var o: V; o.pos = vec4f(2, 2, 2, 1);
  let K = u32(endKids()); let i = ii / K; let j = ii % K;
  if (i >= mu.dim.w) { return o; }
  let c = C[i]; if (c.m.z < 0.0) { return o; }
  let h = mrnd(i, j + 300u); let h2 = mrnd(i, j + 400u); let h3 = mrnd(i, (j % 3u) + 500u);
  let age = mu.tm.x - c.p.w - h.x * 0.25; if (age <= 0.0 || age > c.m.y + 0.2) { return o; }
  //
  let vt = c.v.w * (0.8 + 0.9 * mix(h3.x, h.y, 0.5)); let tau = vt / 9.81;
  let tc = convT(c.v.w) * (0.6 + 0.9 * h.z);
  let left = (1.0 - smoothstep(tc * 0.7, tc * 2.0, age)) * tailK() * smoothstep(0.0, 0.12, age) * (1.0 - smoothstep(c.m.y - 0.1, c.m.y + 0.2, age));
  if (left <= 0.01) { return o; }
  let air = airAt(c.p.y) * paceOf(c.p.xyz, mrnd(i, 9u).x); let u = air - vec3f(0, vt, 0);
  let v0 = c.v.xyz + ((h3 - 0.5) * 4.0 + (h2 - 0.5) * vec3f(1.6, 4.0, 1.6)) * vec3f(1.0, 0.8, 1.0) * endScat();
  var p = fly(c.p.xyz + (h2.zxy - 0.5) * vec3f(0.5, 1.6, 0.5), v0, u, tau, age);
  p += eddy(p, mu.tm.x) * min(age, 2.0) * 1.5 * inverseSqrt(1.0 + tau / 0.8) * endCurl();
  p += (h3.zxy - 0.5) * age * 2.5 * endScat();
  let vel = flyV(v0, u, tau, age);
  let z = dot(p - frame.camPos.xyz, frame.camFwd.xyz); if (z < 1.0) { return o; }
  let pm = 2.0 * z * frame.camRight.w * frame.resolution.w;
  let r = (0.03 + 0.05 * h.z * h.z * h.z) * endDrop();
  let rr = max(r, pm * 0.75 * endDrop());
  let vd = normalize(p - frame.camPos.xyz);
  let tp = vel - vd * dot(vel, vd); let tl = length(tp);
  let ax = select(frame.camUp.xyz, tp / max(tl, 1e-4), tl > 0.05); let sd = cross(vd, ax);
  let hl = rr + min(tl * (0.012 + 0.03 * h2.y * h2.y), 0.45);
  let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  o.pos = frame.viewProj * vec4f(p + sd * q.x * rr + ax * q.y * hl, 1.0);
  let yld = f32(u32(c.m.w) >> 16u) / 255.0 * 2.2;
  let area = c.m.x * 45.0 / f32(K) * left * endFine() * (0.3 + 1.6 * h2.z * h2.z) * (0.3 + 0.8 * yld);
  let pk = u32(c.m.w); let sky = mix(f32(pk & 255u) / 255.0, 0.95, saturate(age * 2.0)); let key = f32((pk >> 8u) & 255u) / 255.0;
  let occ = 0.42 + 0.58 * pow(sky, 1.4);
  let ph = min(phaseHG(dot(vd, frame.keyDir.xyz), 0.5), 0.8);
  var col: vec3f;
  if (gairOn()) { let ma = mAmb(); col = gairSpray(p, ma, luminance(ma) * 3.2 * 1.15); }
  else { col = mAmb() * occ * 3.2 + frame.keyColor.rgb * mKey(p) * (mix(0.1, 1.0, key * key) * 0.08 + ph * key * key * 0.1) * 3.0; }
  col = mTone(col);
  let fg = sceneFog(p); col = col * fg.a + fg.rgb;
  o.q = vec4f(q, z, rr);
  o.c = vec4f(col, min(area / (1.6 * rr * hl), endDropMax()));
  return o;
}
@fragment fn fs(i: V) -> @location(0) vec4f {
  let r2 = dot(i.q.xy, i.q.xy); if (r2 >= 1.0) { discard; }
  let d = linearDepth(textureLoad(sceneDepthCopy, vec2i(i.pos.xy), 0));
  let vis = saturate((d - i.q.z + 0.3) / 0.8); if (vis <= 0.0) { discard; }
  let w = (1.0 - r2) * (1.0 - r2) * 1.9 * i.c.w * vis;
  return vec4f(i.c.rgb * w, w);
}`;

export async function loadMist(file) {
  const res = await fetch(new URL('../../../../assets/' + file, import.meta.url));
  if (!res.ok) return null;
  let raw = await res.arrayBuffer();
  const h = new Uint8Array(raw, 0, 2);
  raw = await unpackAB(raw);
  const n = new Uint32Array(raw, 0, 1)[0],
    M = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n)));
  let o = 4 + n;
  const take = (k) => {
    const a = new Float32Array(raw, o, k);
    o += k * 4;
    return a;
  };
  return { M, sched: take(M.nT * 4), cars: take(M.nC * 12), gm: take(M.gm * M.gm) };
}

export class MistEnd {
  constructor(b, d) {
    this.b = b;
    this.d = d;
    this.M = d.M;
  }
  async init(ADD) {
    const { kit } = this.b,
      M = this.M,
      dev = kit.dev;
    const size = M.vhi.map((v, i) => v - M.vlo[i]);
    this.vox = Math.max(1.5, Math.cbrt((size[0] * size[1] * size[2]) / 110000));
    this.dim = size.map((s) => Math.ceil(s / this.vox));
    const nvox = this.dim[0] * this.dim[1] * this.dim[2];
    this.sched = kit.buffer(this.d.sched);
    this.cars = kit.buffer(this.d.cars.length ? this.d.cars : new Float32Array(12));
    this.gm = kit.buffer(this.d.gm);
    this.acc = kit.buffer(nvox * 8);
    this.tex = kit.own(
      dev.createTexture({
        size: this.dim,
        dimension: '3d',
        format: 'rgba16float',
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      }),
    );
    const view = this.tex.createView();
    const nv = 5 + MK.length / 4;
    this.ub = kit.uniform(nv * 16);
    this.uf = new Float32Array(nv * 4);
    this.uu = new Uint32Array(this.uf.buffer);
    const Ls = kit.layout(['u', 'r', 'w']);
    const CS = GPUShaderStage.COMPUTE;
    const Lr = dev.createBindGroupLayout({
      entries: [
        { buffer: {} },
        { buffer: { type: 'read-only-storage' } },
        { buffer: { type: 'read-only-storage' } },
        { storageTexture: { format: 'rgba16float', viewDimension: '3d' } },
      ].map((e, binding) => ({ binding, visibility: CS, ...e })),
    });
    const Lm = kit.layout(['u', 't3', 't3']),
      Lf = kit.layout(['u', 'r', 't3']);
    const add = { format: 'rgba16float', blend: ADD };
    [this.pS, this.pR, this.pM, this.pF] = await Promise.all([
      kit.compute('lmSplat', SPLAT, Ls),
      kit.compute('lmResolve', RESOLVE, Lr),
      kit.render('lmMarch', kit.fogWGSL(2, 2) + MARCH, Lm, [add]),
      kit.render('lmFine', kit.fogWGSL(2, 2) + FINE, Lf, [add], { topology: 'triangle-strip' }),
    ]);
    this.gS = kit.group(Ls, [this.ub, this.cars, this.acc]);
    this.gR = kit.group(Lr, [this.ub, this.acc, this.gm, view]);
    this.gM = kit.group(Lm, [this.ub, view, kit.fogView]);
    this.gF = kit.group(Lf, [this.ub, this.cars, kit.fogView]);
  }
  update(t, K) {
    const M = this.M;
    this.uf.set([
      t,
      M.mistPer,
      M.tPeak,
      M.tStop,
      ...M.wind,
      M.gm,
      ...M.vlo,
      this.vox,
      ...this.dim.map((n) => n * this.vox),
      K.endExt ?? M.ext ?? 120,
    ]);
    this.uu.set([...this.dim, M.nC], 16);
    MK.forEach((k, i) => (this.uf[20 + i] = K[k] ?? MLOOK[k]));
    this.kit().dev.queue.writeBuffer(this.ub, 0, this.uf);
    this.live = t > M.tPeak - 0.8 && M.nC > 0;
  }
  kit() {
    return this.b.kit;
  }
  resize(w, h) {
    this.own?.forEach((t) => t.destroy());
    this.own = [
      [Math.ceil(w / 2), Math.ceil(h / 2)],
      [w, h],
    ].map((size) =>
      this.kit().dev.createTexture({
        size,
        format: 'rgba16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      }),
    );
    this.views = this.own.map((t) => t.createView());
    return this.views;
  }
  dispose() {
    this.own?.forEach((t) => t.destroy());
  }
  draw(enc, K, sc) {
    if (!this.live || !this.views) return;
    enc.clearBuffer(this.acc);
    const kit = this.kit(),
      p = kit.computePass(enc);
    p.setPipeline(this.pS);
    p.setBindGroup(1, this.gS);
    p.dispatchWorkgroups(Math.ceil((this.M.nC * SUB) / 64));
    p.setPipeline(this.pR);
    p.setBindGroup(1, this.gR);
    p.dispatchWorkgroups(...this.dim.map((n) => Math.ceil(n / 4)));
    p.end();
    const open = (i, pipe, grp, n, k) => {
      const q = kit.renderPass(enc, [this.views[i]], true);
      if (sc) q.setScissorRect(...sc(this.own[i].width, this.own[i].height));
      q.setPipeline(pipe);
      q.setBindGroup(2, grp);
      q.draw(n, k);
      q.end();
    };
    open(0, this.pM, this.gM, 3, K.endMist > 0 && !this.noVol ? 1 : 0);
    const k = Math.max(1, Math.round(K.endKids ?? MLOOK.endKids));
    open(1, this.pF, this.gF, 4, K.endKids >= 1 && K.endFine > 0 && !this.noDrops ? this.M.nC * k : 0);
  }
}
