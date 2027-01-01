import { ADD, f, v3, v2 } from './gpu.js';

const HEAD = /* wgsl */ `
fn calAer(a: f32) -> f32 { let c = F.k10; return pow(saturate((a - c.x) / max(c.y - c.x, 1e-3)), c.z) * c.w; }
fn lidx(c: vec3i) -> i32 { return c.x + LDIMS.x * (c.y + LDIMS.y * c.z); }
fn lowerAt(p: vec3f) -> f32 { return 1.0; }
`;

const COUNT =
  HEAD +
  /* wgsl */ `
@group(0) @binding(12) var<storage, read> PT: array<vec4f>;
@group(0) @binding(13) var<storage, read_write> CNT: array<atomic<u32>>;
@group(0) @binding(14) var<storage, read> SC: array<f32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u32(F.k3.y)) { return; }
  let p = PT[g.x * 2u].xyz;
  if (p.y < POOLY - 0.01) { return; }
  let q = (p - ORIG) / LDX - 0.5; let i = vec3i(floor(q)); let u = fract(q);
  let sc = pscale(g.x); let wt = 256.0 * sc * sc * sc;
  for (var c = 0; c < 8; c++) {
    let o = vec3i(c & 1, (c >> 1) & 1, c >> 2); let w = mix(1.0 - u, u, vec3f(o));
    atomicAdd(&CNT[lidx(clamp(i + o, vec3i(0), LDIMS - 1))], u32(w.x * w.y * w.z * wt));
  }
}`;

const CLASS =
  HEAD +
  /* wgsl */ `
@group(0) @binding(12) var<storage, read> PT: array<vec4f>;
@group(0) @binding(13) var<storage, read> CNT: array<u32>;
@group(0) @binding(14) var<storage, read_write> OUT: array<vec4f>;
@group(0) @binding(15) var<storage, read_write> ARGS: array<atomic<u32>, 4>;
@group(0) @binding(16) var<storage, read> SC: array<f32>;
@group(0) @binding(17) var depthT: texture_depth_2d;
fn cn(c: vec3i) -> f32 { return f32(CNT[lidx(clamp(c, vec3i(0), LDIMS - 1))]) / 256.0 / LFULL; }
fn crowd(p: vec3f) -> f32 {
  let q = (p - ORIG) / LDX - 0.5; let i = vec3i(floor(q)); let u = fract(q); var s = 0.0;
  for (var c = 0; c < 8; c++) {
    let o = vec3i(c & 1, (c >> 1) & 1, c >> 2); let w = mix(1.0 - u, u, vec3f(o)); s += cn(i + o) * w.x * w.y * w.z;
  }
  return s;
}
@group(0) @binding(18) var<storage, read> MS: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u32(F.k3.y)) {
    let m = g.x - u32(F.k3.y);
    if (m >= NMEAN || F.k15.x <= 0.0 || F.k3.y < 1.0) { return; }
    let A = MS[m * 3u]; let B = MS[m * 3u + 1u]; let C = MS[m * 3u + 2u];
    let s = toScreen(A.xyz);
    if (s.x < 0.0 || s.y < 0.0 || s.x > 1.0 || s.y > 1.0 || s.z < 0.05) { return; }
    let sz = hostZ(textureLoad(depthT, vec2i(clamp(s.xy, vec2f(0.0), vec2f(0.999)) * F.res.xy), 0));
    if (s.z > sz + 0.02) { return; }
    let low = lowerAt(A.xyz);
    let o = atomicAdd(&ARGS[1], 1u) * 3u;
    let sgm = textureSampleLevel(noiseT, rep, A.xyz * vec3f(2.5, 1.6, 2.5) + vec3f(0.0, now() * 3.0, now() * 0.1), 1.0).x - 0.5;
    let sw = clamp(1.0 + sgm * 3.0 * F.k22.z, 0.2, 1.8);
    OUT[o] = vec4f(bulkAt(A.xyz, B.xyz) + vec3f(sgm, 0.0, -sgm) * 0.03 * F.k22.z, A.w); OUT[o + 1u] = B;
    OUT[o + 2u] = vec4f(C.x, C.y * sw * F.k15.x * low * mix(1.0, F.k17.y, smoothstep(0.4, 0.8, C.x)) * smoothstep(0.15, 0.3, A.y - POOLY) * smoothstep(1.0, 2.0, -B.y), low, 0.0);
    return;
  }
  let A = PT[g.x * 2u]; let B = PT[g.x * 2u + 1u];
  var p = A.xyz; var v = B.xyz;
  let lift = p.y - POOLY;
  let sp = length(v);
  let falling = smoothstep(1.5, 2.8, -v.y);
  let ax = fax(p.y); let rr = length(p.xz - ax.xy) / ax.z;
  let colm = falling * (1.0 - smoothstep(1.1, 1.45, rr));
  var keep = smoothstep(0.0, 0.08, lift) * smoothstep(0.0, 0.12, softDist(p.xz) + max(lift - 0.1, 0.0));
  let nearL = 1.0 - smoothstep(0.25, 0.42, length(p.xz - LANDP));
  let chute = (1.0 - smoothstep(LIPP.x + 0.05, LIPP.x + 0.2, p.x)) * step(LIPP.y - 0.12 + max(LIPP.x - p.x, 0.0) * 0.3, p.y) * (1.0 - smoothstep(0.14, 0.18, abs(p.z - LIPP.z) - max(LIPP.x - p.x, 0.0) * 0.1));
  keep *= max(max(colm, chute), nearL * (1.0 - smoothstep(0.2, 0.35, lift)) * u_churnS());
  keep *= smoothstep(0.0, 0.06, p.x - ORIG.x);
  let sc = pscale(g.x);
  keep *= 1.0 - smoothstep(1.2, 1.6, sc);
  if (keep < 0.05) { return; }
  let s = toScreen(p);
  if (s.x < -0.05 || s.y < -0.05 || s.x > 1.05 || s.y > 1.05 || s.z < 0.05) { return; }
  let sz = hostZ(textureLoad(depthT, vec2i(clamp(s.xy, vec2f(0.0), vec2f(0.999)) * F.res.xy), 0));
  if (s.z > sz + 0.02) { return; }
  let id = u32(max(B.w, 0.0));
  let h = hash3(vec3u(id, 5u, 1u));
  let cr = crowd(p);
  let aer = calAer(A.w);
  let mf = textureSampleLevel(flowT, clp, cuv(p), 0.0);
  let low = lowerAt(p);
  let dense = smoothstep(0.35, 0.8, cr);
  let mid = smoothstep(0.03, 0.2, cr);
  let steady = smoothstep(0.012, 0.1, mf.w);
  let share = mix(1.0, F.k17.x, dense);
  if (h.x > share) { return; }
  let gain = 1.0 / share;
  var surv = mix(mix(F.k11.x, 1.0, max(mid, steady)), mix(F.k11.x * 0.3, 1.0, steady) * mix(0.5, 1.0, mid), F.k15.y * low);
  surv = mix(1.0, surv * mix(0.1, 1.0, smoothstep(0.08, 0.3, cr) * max(steady, dense)), colm);
  keep *= smoothstep(h.z - 0.1, h.z + 0.1, surv * 1.2 - 0.1);
  if (keep < 0.05) { return; }
  let ms = length(mf.xyz);
  if (ms > 0.3) { v = mix(v, mf.xyz / ms * sp, 0.5 * low); }
  let upj = chute;
  p = bulkAt(p, B.xyz);
  let r = SPACING * F.k8.y * mix(0.6, 1.0, keep) * sqrt(gain) * sc * mix(1.0, 1.6, upj);
  let stretch = 1.0 + F.k8.z * min(sp / 3.0, 1.3) * mix(0.8, 1.4, low) * smoothstep(0.02, 0.12, lift);
  let vol = keep * gain * sc * sc * sc * mix(1.0, F.k17.y, 1.0 - dense) * (1.0 - F.k15.x * colm * 0.7) * mix(1.0, 1.3, upj) * mix(1.8, 1.0, max(colm, chute));
  let o = atomicAdd(&ARGS[1], 1u) * 3u;
  OUT[o] = vec4f(p, r);
  OUT[o + 1u] = vec4f(v, stretch);
  OUT[o + 2u] = vec4f(aer, vol, low, h.y * 2.0 - 1.0);
}`;

const SPLAT = /* wgsl */ `
@group(0) @binding(12) var<storage, read> PT: array<vec4f>;
struct SO { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) c: vec4f, @location(2) a: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SO {
  var o: SO;
  let A = PT[ii * 3u]; let B = PT[ii * 3u + 1u]; let C = PT[ii * 3u + 2u];
  let p = A.xyz; let v = B.xyz; let r = A.w;
  let toC = p - F.cam.xyz; let dist = length(toC); let vd = toC / dist;
  let tv = v - vd * dot(v, vd); let tl = length(tv);
  let ax = select(F.up.xyz, tv / max(tl, 1e-5), tl > 1e-3);
  let sd = normalize(cross(vd, ax));
  let st = 1.0 + (B.w - 1.0) * saturate(tl / max(length(v), 1e-3) * 1.2);
  let rs = r / sqrt(sqrt(st)) * QS; let rl = r * st * QS;
  var cs = array<vec2f, 4>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(1, 1));
  let q = cs[vi];
  o.pos = F.vp * vec4f(p + sd * q.x * rs + ax * q.y * rl - vd * r * 0.5, 1.0);
  let vol = SPACING * SPACING * SPACING;
  let th = vol / (3.14159 * rs * rl / 3.0) * C.y;
  o.q = q; o.c = vec4f(dist - F.k8.w, r, th * 100.0, C.w);
  let a = saturate(C.x);
  o.a = vec4f(a * a * mix(1.0, a, F.k17.z), C.z, 0.0, 0.0);
  return o;
}
`;

const DEPTH =
  SPLAT.split('QS').join('1.3') +
  /* wgsl */ `
@fragment fn fs(i: SO) -> @location(0) vec4f {
  let r2 = dot(i.q, i.q); if (r2 > 1.0) { discard; }
  return vec4f(i.c.x - sqrt(1.0 - r2) * i.c.y + 4.0, 0, 0, 1);
}`;

const ACC =
  SPLAT.split('QS').join('1.5') +
  /* wgsl */ `
@group(0) @binding(13) var frontT: texture_2d<f32>;
struct AO { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn fs(i: SO) -> AO {
  let r2 = dot(i.q, i.q); if (r2 > 1.0) { discard; }
  let k = (1.0 - r2) * (1.0 - r2);
  let th = k * i.c.z;
  let f0 = textureLoad(frontT, vec2i(i.pos.xy), 0).x;
  let dz = select(0.0, i.c.x - (f0 - 4.0), f0 > 0.0);
  let wf = 1.0 - smoothstep(LAYER * 0.6, LAYER * 1.4, dz);
  var o: AO;
  o.a = vec4f(th * wf, th * wf * i.a.x, th * (1.0 - wf), th * (1.0 - wf) * i.a.x);
  let w = k * wf;
  o.b = vec4f(w * i.c.w, w * i.a.y, w, w * w);
  return o;
}`;

const FILL = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<r32float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let c = vec2i(g.xy); let n = vec2i(textureDimensions(src)); if (any(c >= n)) { return; }
  var d = textureLoad(src, c, 0).x;
  if (d <= 0.0) {
    var best = 1e9;
    for (var r = 1; r <= 3; r++) {
      let s = r * r * 2;
      for (var k = 0; k < 8; k++) {
        let an = f32(k) * 0.7854 + f32(r) * 0.4;
        let q = clamp(c + vec2i(round(vec2f(cos(an), sin(an)) * f32(s))), vec2i(0), n - 1);
        let e = textureLoad(src, q, 0).x;
        if (e > 0.0) { best = min(best, e); }
      }
      if (best < 1e8) { break; }
    }
    d = select(0.0, best, best < 1e8);
  }
  textureStore(dst, c, vec4f(d, 0, 0, 1));
}`;

const SMOOTH = /* wgsl */ `
struct SU { dir: vec4f, k: vec4f };
@group(0) @binding(0) var<uniform> S: SU;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var dst: texture_storage_2d<r32float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let c = vec2i(g.xy); let n = vec2i(S.dir.zw); if (any(c >= n)) { return; }
  let d0 = textureLoad(src, c, 0).x;
  if (d0 <= 0.0) { textureStore(dst, c, vec4f(0.0)); return; }
  let R = clamp(S.k.x / ((d0 - 4.0 + S.k.w) * S.k.z), 1.0, 16.0);
  let stp = max(R / 6.0, 1.0);
  var s = d0; var w = 1.0;
  let mu = S.k.y;
  for (var i = 1; i <= 6; i++) {
    let o = f32(i) * stp; if (o > R + 0.5) { break; }
    let gw = exp(-2.0 * o * o / (R * R));
    for (var sg = -1; sg <= 1; sg += 2) {
      let q = clamp(c + vec2i(round(S.dir.xy * o * f32(sg))), vec2i(0), n - 1);
      var d = textureLoad(src, q, 0).x;
      if (d <= 0.0 || d > d0 + mu) { continue; }
      d = max(d, d0 - mu);
      s += d * gw; w += gw;
    }
  }
  textureStore(dst, c, vec4f(s / w, 0, 0, 1));
}`;

const FILT = (axis) =>
  HEAD +
  /* wgsl */ `
@group(0) @binding(12) var dT: texture_2d<f32>;
@group(0) @binding(13) var aT2: texture_2d<f32>;
@group(0) @binding(14) var bT2: texture_2d<f32>;
@group(0) @binding(15) var oA: texture_storage_2d<rgba16float, write>;
@group(0) @binding(16) var oB: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let c = vec2i(g.xy); let n = vec2i(textureDimensions(dT)); if (any(c >= n)) { return; }
  let d0 = textureLoad(dT, c, 0).x;
  if (d0 <= 0.0) { textureStore(oA, c, vec4f(0.0)); textureStore(oB, c, vec4f(0.0)); return; }
  let d = d0 - 4.0 + F.k8.w;
  let uv = (vec2f(c) + 0.5) / vec2f(n);
  let p = F.cam.xyz + rayDir(uv) * d;
  let v = meanVel(p);
  let sp = length(v);
  let s1 = toScreen(p + v * 0.01);
  var dir = (s1.xy - uv) * vec2f(n);
  let dl = length(dir);
  dir = select(vec2f(0, 1), dir / max(dl, 1e-5), dl > 1e-3);
  let low = lowerAt(p);
  let px = d * 2.0 * F.right.w / f32(n.y);
  let b0 = textureLoad(bT2, c, 0); let a0 = textureLoad(aT2, c, 0);
  let aer = sqrt(max(a0.y + a0.w, 0.0) / max(a0.x + a0.z, 1e-4));
  let wht = select(1.0, smoothstep(0.3, 0.7, aer), a0.x + a0.z > 0.01) ;
  var R: f32;
  ${
    axis === 0
      ? `R = mix(SPACING * 1.6, F.k18.y * (0.4 + 0.6 * min(sp / 2.5, 1.2)) * mix(0.7, 1.0, wht) * smoothstep(0.0, 0.1, p.y - POOLY), low) / px;`
      : `dir = vec2f(-dir.y, dir.x); R = mix(SPACING * 1.2, F.k18.x * mix(0.8, 1.0, wht), low) / px;`
  }
  R *= mix(1.0, ${axis === 0 ? '2.0' : '3.0'}, inTrough(p));
  R = clamp(R, 0.7, 28.0);
  var A = a0; var B = b0; var W = 1.0;
  let stp = R / 5.0;
  for (var i = 1; i <= 5; i++) {
    let o = f32(i) * stp; let gw = exp(-2.5 * o * o / (R * R));
    for (var sg = -1.0; sg <= 1.0; sg += 2.0) {
      let q = uv + dir * o * sg / vec2f(n);
      let dq = textureLoad(dT, clamp(vec2i(q * vec2f(n)), vec2i(0), n - 1), 0).x;
      let w = gw * select(1.0, 1.0 - smoothstep(0.06, 0.15, abs(dq - d0)), dq > 0.0);
      A += textureSampleLevel(aT2, clp, q, 0.0) * w; B += textureSampleLevel(bT2, clp, q, 0.0) * w; W += w;
    }
  }
  textureStore(oA, c, A / W); textureStore(oB, c, B / W);
}`;

const NORMAL =
  HEAD +
  /* wgsl */ `
@group(0) @binding(12) var dT: texture_2d<f32>;
@group(0) @binding(13) var aT2: texture_2d<f32>;
@group(0) @binding(14) var bT2: texture_2d<f32>;
@group(0) @binding(15) var oA: texture_storage_2d<rgba16float, write>;
@group(0) @binding(16) var oB: texture_storage_2d<rgba16float, write>;
@group(0) @binding(17) var oC: texture_storage_2d<rgba16float, write>;
fn suv(c: vec2i) -> vec2f { return (vec2f(c) + 0.5) / vec2f(textureDimensions(dT)); }
fn P3(c: vec2i, d: f32) -> vec3f { return rayDir(suv(c)) * d; }
fn D(c: vec2i) -> f32 {
  let d = textureLoad(dT, clamp(c, vec2i(0), vec2i(textureDimensions(dT)) - 1), 0).x;
  return select(0.0, d - 4.0 + F.k8.w, d > 0.0);
}
fn tang(c: vec2i, o: vec2i, d: f32, p: vec3f, lim: f32) -> vec3f {
  let da = D(c + o); let db = D(c - o);
  let ea = select(9.0, abs(da - d), da > 0.0); let eb = select(9.0, abs(db - d), db > 0.0);
  if (ea < lim && eb < lim) { return P3(c + o, da) - P3(c - o, db); }
  if (ea <= eb && ea < lim) { return P3(c + o, da) - p; }
  if (eb < lim) { return p - P3(c - o, db); }
  return P3(c + o, d) - p;
}
fn TH(c: vec2i) -> f32 {
  let a = textureLoad(aT2, clamp(c, vec2i(0), vec2i(textureDimensions(aT2)) - 1), 0); return (a.x + a.z * 0.5) * 0.01;
}
fn invA(t: f32, s: f32) -> f32 { return pow(max(s / max(t, 1e-5), 1e-6), 1.0 / (2.0 + F.k17.z)); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let c = vec2i(g.xy); let n = vec2i(textureDimensions(dT)); if (any(c >= n)) { return; }
  let d = D(c);
  let a = textureLoad(aT2, c, 0); let b = textureLoad(bT2, c, 0);
  let th = (a.x + a.z) * 0.01;
  if (d <= 0.0 || th < 1e-5) {
    textureStore(oA, c, vec4f(0, 0, 0, -9.0)); textureStore(oB, c, vec4f(0.0)); textureStore(oC, c, vec4f(0.0)); return;
  }
  let iw = 1.0 / max(b.z, 1e-5);
  let p = P3(c, d);
  let low = lowerAt(F.cam.xyz + p);
  let af = invA(a.x, a.y); let ab = invA(a.z, a.w);
  let cut = 0.0018 / max(F.k9.z, 0.05);
  let hard = smoothstep(cut * 0.3, cut * 1.2, th);
  let softc = 1.0 - exp(-max(th - cut * 0.1, 0.0) / (cut * 1.2 * max(F.k14.x, 0.1)));
  let cov = mix(hard, softc, 0.5);
  let px = d * 2.0 * F.right.w / f32(n.y);
  let st = max(i32(0.01 / px), 1);
  let tx = tang(c, vec2i(st, 0), d, p, 0.04); let ty = tang(c, vec2i(0, st), d, p, 0.04);
  let vd = normalize(p);
  var N = normalize(cross(ty, tx));
  if (dot(N, vd) > 0.0) { N = -N; }
  let s2 = max(i32(0.008 / px), 1);
  let gx = (TH(c + vec2i(s2, 0)) - TH(c - vec2i(s2, 0))) / (2.0 * f32(s2) * px);
  let gy = (TH(c + vec2i(0, s2)) - TH(c - vec2i(0, s2))) / (2.0 * f32(s2) * px);
  let Nt = normalize(-vd - (F.right.xyz * gx - F.up.xyz * gy) * 0.8);
  N = normalize(mix(Nt, N, mix(0.85, 0.55, low)));
  let s3 = max(i32(0.05 / px), 2);
  var acc = vec3f(0.0);
  for (var k = 0; k < 8; k++) {
    let an = f32(k) * 0.7854; let dir = vec2f(cos(an), sin(an));
    let o = vec2i(round(dir * f32(s3)));
    let t1 = TH(c + o) + TH(c + o / 2);
    acc += vec3f(dir * t1, t1);
  }
  let slope = acc.xy / max(acc.z, 1e-4) * 3.0;
  let s4 = max(i32(0.02 / px), 1);
  let mid4 = 0.25 * (TH(c + vec2i(s4, 0)) + TH(c - vec2i(s4, 0)) + TH(c + vec2i(0, s4)) + TH(c - vec2i(0, s4)));
  let fib = clamp(log2((TH(c) + 0.002) / (acc.z / 16.0 + 0.002)) * 1.2 + log2((TH(c) + 0.002) / (mid4 + 0.002)) * 2.0, -1.5, 1.5);
  let bx = tang(c, vec2i(s3, 0), d, p, 0.08); let by = tang(c, vec2i(0, s3), d, p, 0.08);
  var Nb = normalize(cross(by, bx)); if (dot(Nb, vd) > 0.0) { Nb = -Nb; }
  let Nw = normalize(-vd - (F.right.xyz * slope.x - F.up.xyz * slope.y) * 1.5);
  Nb = normalize(mix(Nw, Nb, 0.4));
  textureStore(oB, c, vec4f(a.x * 0.01, af, a.z * 0.01, ab));
  textureStore(oA, c, vec4f(N, d - F.k8.w));
  textureStore(oC, c, vec4f(cov, fib, dot(Nb, F.right.xyz), dot(Nb, F.up.xyz)));
}`;

export async function makeSurface(g, { C, COMMON, parts, base, mw, mh, G, hitY, layer, mean, lip, land, passes = 4 }) {
  const sp = parts.spacing,
    ldx = Math.max(sp * 3, 0.012);
  const ld = G.dims.map((d) => Math.ceil((d * G.dx) / ldx));
  const K = `const SPACING = ${f(sp)}; const LDX = ${f(ldx)}; const LDIMS = vec3i(${ld.join(',')}); const LFULL = ${f((ldx / sp) ** 3)};
const HITY = ${f(hitY)}; const LAYER = ${f(layer)}; const NMEAN = ${mean.count}u; const LIPP = ${v3(lip)}; const LANDP = ${v2(land)};\n`;
  const pre = C + COMMON + K;
  const B = 'ussvvva-v-cv';
  const PS = parts.scale
    ? 'fn pscale(i: u32) -> f32 { return clamp(SC[i], 0.5, 3.0); }\n'
    : 'fn pscale(i: u32) -> f32 { return 1.0; }\n';
  const scb = parts.scale || g.buf(16);
  const strip = { topo: 'triangle-strip' };
  const one = !!g.save?.live?.({ pclass: CLASS, splatA: ACC, filt0: FILT(0), filt1: FILT(1), pnorm: NORMAL });
  const [cC, cK, pD, pA, cF, cS, cF0, cF1, cN] = await Promise.all([
    g.compute('pcount', pre + PS + COUNT, B + 'rwr'),
    g.compute('pclass', pre + PS + CLASS, B + 'rrwwrdr'),
    g.render('splatD', pre + DEPTH, B + 'r', ['r32float'], {
      ...strip,
      depth: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
    }),
    g.render(
      'splatA',
      pre + ACC,
      B + 'rf',
      [
        { format: 'rgba16float', blend: ADD },
        { format: 'rgba16float', blend: ADD },
      ].slice(one ? 1 : 0),
      strip,
    ),
    g.compute('fill', FILL, 'fG'),
    g.compute('smooth', SMOOTH, 'ufG'),
    g.compute('filt0', pre + FILT(0), B + 'fttWW'),
    g.compute('filt1', pre + FILT(1), B + 'fttWW'),
    g.compute('pnorm', pre + NORMAL, B + 'fttWWW'),
  ]);
  const cnt = g.buf(ld[0] * ld[1] * ld[2] * 4),
    out = g.buf((parts.max + mean.count) * 48),
    msb = g.buf(mean.data);
  const args = g.buf(16, GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT);
  const bC = cC.bind([...base, parts.buffer, cnt, scb]);
  const bD = pD.bind([...base, out]);
  const us = [0, 1, 2, 3].map(() => g.uni(32));
  let cache = null,
    owned = [],
    d0,
    zb,
    acc0,
    acc1,
    bF,
    steps,
    bF0,
    bF1,
    bN,
    bA;
  const api = {
    resize(w, h) {
      g.free(owned);
      mw = w;
      mh = h;
      const sz = [mw, mh];
      d0 = g.tex(sz, 'r32float');
      zb = g.tex(sz, 'depth32float');
      const d1 = g.stex(sz, 'r32float'),
        d2 = g.stex(sz, 'r32float');
      const U3 = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING;
      acc0 = g.tex(sz, 'rgba16float', U3);
      acc1 = g.tex(sz, 'rgba16float', U3);
      const L = g.layers(g.stex([mw, mh, 3])),
        [outA, outB, outC] = L;
      const f0 = outB,
        f1 = outC,
        h0 = acc0,
        h1 = acc1;
      owned = [d0, zb, d1, d2, acc0, acc1, L.tex];
      api.all = L.all;
      bF = cF.bind([d0, d1]);
      steps = [];
      for (let i = 0; i < passes; i++) {
        const u = us[i];
        const src = i % 2 ? d2 : d1,
          dst = i % 2 ? d1 : d2;
        steps.push({
          u,
          b: cS.bind([u, src, dst]),
          dir: i % 2 ? [0, 1] : [1, 0],
          s: passes < 4 ? 1.3 : i < 2 ? 1 : 0.6,
        });
      }
      bF0 = cF0.bind([...base, d1, acc0, acc1, f0, f1]);
      bF1 = cF1.bind([...base, d1, f0, f1, h0, h1]);
      bN = cN.bind([...base, d1, h0, h1, outA, outB, outC]);
      bA = pA.bind([...base, out, d0]);
    },
    render(e, { count, depthView, cam, smooth, zref, off }) {
      if (!cache || cache.d !== depthView)
        cache = { d: depthView, k: cK.bind([...base, parts.buffer, cnt, out, args, scb, depthView, msb]) };
      e.clearBuffer(cnt);
      g.dev.queue.writeBuffer(args, 0, new Uint32Array([4, 0, 0, 0]));
      let cp = g.cpass(e);
      if (count) g.dispatch(cp, cC, bC, count / 64);
      if (!off) g.dispatch(cp, cK, cache.k, (count + mean.count) / 64);
      cp.end();
      let p = g.pass(e, [d0], { depth: zb });
      p.setPipeline(pD.p);
      p.setBindGroup(0, bD);
      p.drawIndirect(args, 0);
      p.end();
      p = g.pass(e, one ? [acc0] : [acc0, acc1]);
      p.setPipeline(pA.p);
      p.setBindGroup(0, bA);
      p.drawIndirect(args, 0);
      p.end();
      cp = g.cpass(e);
      g.dispatch(cp, cF, bF, mw / 8, mh / 8);
      for (const s of steps) {
        g.dev.queue.writeBuffer(
          s.u,
          0,
          new Float32Array([...s.dir, mw, mh, 0.008 * smooth * s.s, 0.035, (2 * cam.tan) / mh, zref]),
        );
        g.dispatch(cp, cS, s.b, mw / 8, mh / 8);
      }
      g.dispatch(cp, cF0, bF0, mw / 8, mh / 8);
      g.dispatch(cp, cF1, bF1, mw / 8, mh / 8);
      g.dispatch(cp, cN, bN, mw / 8, mh / 8);
      cp.end();
    },
  };
  api.resize(mw, mh);
  return api;
}
