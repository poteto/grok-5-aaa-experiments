export const GX = 48,
  GY = 20,
  GZ = 36;
export const KG = 2,
  KF = 2,
  KC = 5;

export const HEAD = /* wgsl */ `
struct U {
  o: vec4f,    // origin xyz, time since impact (s)
  ax: vec4f,   // heading x, z, frame now, hz
  lo: vec4f,   // box min, step
  ex: vec4f,   // box extent, shutter (s)
  g0: vec4f,   // grid min (local), voxel
  r0: vec4f,   // first, count fine | first, count grain
  r1: vec4f,   // first, count clump | total active, scale
  k0: vec4f,   // grain gain, fine gain, clump gain, density
  k1: vec4f,   // sun gain, ambient gain, shadow, grain size
  k2: vec4f,   // fine size, impact amount, pull amount, glint
  k3: vec4f,   // spread, ms floor, warm, rest
  k4: vec4f,   // cover gain, vis floor, velocity scale, fade
  sh: array<vec4f, 33>, // re-anchoring shift per 0.1 s
};
@group(2) @binding(0) var<uniform> u: U;
@group(2) @binding(1) var<storage, read> hd: array<vec4u>;
@group(2) @binding(2) var<storage, read> sm: array<u32>;
const GD = vec3i(${GX}, ${GY}, ${GZ});

fn smp(i: u32) -> vec3f {
  let w = sm[i];
  return u.lo.xyz + u.ex.xyz * vec3f(f32(w & 2047u) / 2047.0, f32((w >> 11u) & 1023u) / 1023.0, f32(w >> 21u) / 2047.0);
}
fn toW(p: vec3f) -> vec3f { let q = p * u.r1.w; return u.o.xyz + vec3f(q.x * u.ax.x - q.z * u.ax.y, q.y, q.x * u.ax.y + q.z * u.ax.x); }
fn dirW(q: vec3f) -> vec3f { return vec3f(q.x * u.ax.x - q.z * u.ax.y, q.y, q.x * u.ax.y + q.z * u.ax.x); }
fn dirL(q: vec3f) -> vec3f { return vec3f(q.x * u.ax.x + q.z * u.ax.y, q.y, -q.x * u.ax.y + q.z * u.ax.x); }
fn r3(s: u32) -> vec3f { let h = hashU(s); return vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0; }
fn g3(s: u32) -> vec3f { return (r3(s) + r3(s ^ 0x9e3779b9u) - 1.0) * 2.0; }

struct Tr { off: u32, f0: f32, n: u32, size: f32, s1: f32, cls: u32, src: u32, rest: bool };
fn trk(i: u32) -> Tr {
  let h = hd[i]; var t: Tr;
  t.off = h.x; t.f0 = f32(h.y & 0xffffu); t.n = h.y >> 16u;
  t.cls = (h.z >> 16u) & 3u; t.src = (h.z >> 18u) & 7u; t.rest = ((h.z >> 21u) & 1u) == 1u;
  t.size = f32(h.z & 255u) / 255.0 * select(0.025, 2.0, t.cls == 1u); t.s1 = f32((h.z >> 8u) & 255u) / 255.0;
  return t;
}
// Catmull-Rom through the stored samples; s in samples
fn at(t: Tr, s: f32) -> vec3f {
  let c = clamp(s, 0.0, f32(t.n - 1u)); let i = min(u32(c), t.n - 2u); let f = c - f32(i);
  let b = smp(t.off + i); let d = smp(t.off + i + 1u);
  var a = 2.0 * b - d; if (i > 0u) { a = smp(t.off + i - 1u); }
  var e = 2.0 * d - b; if (i + 2u < t.n) { e = smp(t.off + i + 2u); }
  return b + 0.5 * f * (d - a + f * (2.0 * a - 5.0 * b + 4.0 * d - e + f * (3.0 * (b - d) + e - a)));
}
fn shiftAt(t: Tr) -> vec3f {
  if (t.src == 0u) { return vec3f(0.0); }
  let x = clamp((t.f0 / u.ax.w + u.o.w) * 10.0, 0.0, 31.99); let i = u32(x);
  return mix(u.sh[i].xyz, u.sh[i + 1u].xyz, x - f32(i));
}
fn amount(t: Tr) -> f32 { return select(u.k2.z, u.k2.y, t.src == 0u); }
fn activeId(i: u32) -> u32 {
  let a = u32(u.r0.y); let b = u32(u.r0.w);
  if (i < a) { return u32(u.r0.x) + i; }
  if (i < a + b) { return u32(u.r0.z) + i - a; }
  return u32(u.r1.x) + i - a - b;
}
`;

export const SPLAT = /* wgsl */ `
@group(2) @binding(3) var<storage, read_write> acc: array<atomic<u32>>;
@compute @workgroup_size(64) fn splat(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= u32(u.r1.z)) { return; }
  let ti = activeId(id.x); let t = trk(ti);
  let s = (u.ax.z - t.f0) / u.lo.w; let L = f32(t.n - 1u);
  if (s < 0.0 || s > L) { return; }
  if (hashUf(ti * 7u + 3u) > amount(t)) { return; }
  let p = at(t, s);
  var m = 1.0;
  if (t.cls == 1u) { m = t.size * u.k0.y * 1.5 * (1.0 - smoothstep(0.4, 1.0, s / L)); }
  else if (t.cls == 2u) { m = 60000.0 * t.size * t.size * u.k0.z; }
  else { m = u.k0.x * clamp(t.size * t.size / 1.5e-6, 0.5, 6.0); }
  let q = (p - u.g0.xyz) / u.g0.w - 0.5; let fl = floor(q); let f = q - fl; let b = vec3i(fl);
  for (var i = 0; i < 8; i++) {
    let o = vec3i(i & 1, (i >> 1) & 1, (i >> 2) & 1); let x = b + o;
    if (any(x < vec3i(0)) || any(x >= GD)) { continue; }
    let w = select(1.0 - f, f, o == vec3i(1));
    atomicAdd(&acc[(x.z * GD.y + x.y) * GD.x + x.x], u32(m * 256.0 * w.x * w.y * w.z));
  }
}
`;

export const LIGHT = /* wgsl */ `
@group(2) @binding(3) var<storage, read> accR: array<u32>;
@group(2) @binding(4) var outL: texture_storage_3d<rgba16float, write>;
fn dn(x: vec3i) -> f32 {
  if (any(x < vec3i(0)) || any(x >= GD)) { return 0.0; }
  return f32(accR[(x.z * GD.y + x.y) * GD.x + x.x]) / 256.0;
}
fn dl(p: vec3f) -> f32 {
  let q = p - 0.5; let fl = floor(q); let f = q - fl; let b = vec3i(fl);
  let a = mix(mix(dn(b), dn(b + vec3i(1, 0, 0)), f.x), mix(dn(b + vec3i(0, 1, 0)), dn(b + vec3i(1, 1, 0)), f.x), f.y);
  let c = mix(mix(dn(b + vec3i(0, 0, 1)), dn(b + vec3i(1, 0, 1)), f.x), mix(dn(b + vec3i(0, 1, 1)), dn(b + vec3i(1, 1, 1)), f.x), f.y);
  return mix(a, c, f.z);
}
@compute @workgroup_size(4, 4, 4) fn light(@builtin(global_invocation_id) id: vec3u) {
  let x = vec3i(id); let vs = u.g0.w;
  let k = u.k0.w * 0.00004 / (vs * vs);   // optical depth per unit mass crossing one voxel
  let c = dn(x); let p = vec3f(x) + 0.5;
  let L = dirL(frame.sunDir.xyz);
  var od = c * 0.5; var d = 0.5;
  for (var i = 0; i < 8; i++) { let st = 1.0 + 0.4 * f32(i); let q = p + L * (d + 0.5 * st);
    if (i < 2) { od += dl(q) * st; } else { od += dn(vec3i(floor(q))) * st; } d += st; }
  var up = c * 0.5;
  for (var i = 1; i < 5; i++) { up += dn(x + vec3i(0, i * 2 - 1, 0)) * 2.0; }
  let wp = toW(u.g0.xyz + p * vs);
  let vis = sunShadowCheap(wp + vec3f(0.0, 0.02, 0.0));
  textureStore(outL, x, vec4f(min(c * k, 20.0), min(od * k, 30.0), min(up * k, 30.0), vis));
}
`;

export const DRAW = /* wgsl */ `
@group(2) @binding(3) var gT: texture_3d<f32>;
fn grid(p: vec3f) -> vec4f { return textureSampleLevel(gT, linearSmp, (p - u.g0.xyz) / (u.g0.w * vec3f(GD)), 0.0); }
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn sunE() -> vec3f { let E = frame.sunColor.rgb; return mix(vec3f(lum(E)), E, u.k3.z); }
// Fraction of sun irradiance scattered toward the eye by airborne snow. tau: optical depth toward the sun.
fn scatter(cs: f32, tau: f32, fwd: f32) -> f32 {
  let t = tau * u.k1.z;
  let ph = mix(phaseHG(cs, 0.35), phaseHG(cs, 0.8), fwd);
  let single = ph * exp(-t) * 1.1;
  let multi = 0.4 * phaseHG(cs, 0.3) * exp(-t * 0.4) + u.k3.y * (0.25 + 0.75 * exp(-t * 0.5));
  let r = (single + multi) * u.k1.x;
  return 0.3 * (1.0 - exp(-r / 0.3));
}
fn ambient(up: f32, tau: f32) -> vec3f {
  let s = skyIrradiance(vec3f(0.0, 1.0, 0.0)); let l = lum(s);
  let occ = 1.0 / (1.0 + 0.3 * tau * u.k1.z);
  let tint = mix(vec3f(0.9, 0.97, 1.08), vec3f(1.0), occ);
  return mix(s, vec3f(l), 0.3) * tint * (0.8 + 0.65 * occ) * mix(0.9, 1.08, up) * u.k1.y;
}
fn fogged(c: vec3f, p: vec3f) -> vec3f { let T = fogTransmittance(p); return c * T + skyIrradiance(vec3f(0.0, 1.0, 0.0)) * frame.fogColor.rgb * (1.0 - T); }

struct VO {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) c0: vec4f,
  @location(2) @interpolate(flat) c1: vec4f,
  @location(3) @interpolate(flat) k: vec4f,   // x kind, y stretch, z soft depth, w seed
  @location(4) @interpolate(flat) vel: vec2f,
};
fn corner(i: u32) -> vec2f { return vec2f(f32(i & 1u), f32(i >> 1u)) * 2.0 - 1.0; }

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO; o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
  let nf = u32(u.r0.y) * ${KF}u; let ng = u32(u.r0.w) * ${KG}u;
  var ti: u32; var j: u32;
  if (ii < nf) { ti = u32(u.r0.x) + ii / ${KF}u; j = ii % ${KF}u; }
  else if (ii < nf + ng) { ti = u32(u.r0.z) + (ii - nf) / ${KG}u; j = (ii - nf) % ${KG}u; }
  else { ti = u32(u.r1.x) + (ii - nf - ng) / ${KC}u; j = (ii - nf - ng) % ${KC}u; }
  let t = trk(ti);
  let rate = u.ax.w / u.lo.w;   // samples per second
  let L = f32(t.n - 1u);
  var s = (u.ax.z - t.f0) / u.lo.w;
  let resting = t.cls == 2u && t.rest && u.k3.w > 0.0;
  if (s < 0.0 || (s > L + 1.0 && !resting)) { return o; }
  let sd = ti * 16u + j * 3u + 101u;
  let h = r3(sd); let h2 = r3(sd + 77777u);
  if (hashUf(ti * 7u + 3u) > amount(t)) { return o; }
  // sub-particles trail along the same streamline
  var lag = 0.0;
  if (j > 0u && t.cls != 2u) { lag = h.x * select(0.035, 0.05, t.cls == 1u) * u.k3.x; }
  s -= lag * rate;
  if (s < 0.0) { return o; }
  let age = s / rate; let life = L / rate; let lf = saturate(s / L);
  var landed = 0.0;
  if (s > L) { if (resting) { landed = 1.0; } else { return o; } }
  var p = at(t, s);
  let ds = 0.5;
  var v = (at(t, s + ds) - at(t, s - ds)) * rate / (min(s + ds, L) - max(s - ds, 0.0));
  if (landed > 0.5) { v = vec3f(0.0); }
  let sh = shiftAt(t);
  var rad = 0.0; var alpha = 1.0;
  let grow = sqrt(age + 0.02);
  if (t.cls == 0u) {
    if (j > 0u) { p += g3(sd + 5u) * (0.003 + 0.012 * grow) * u.k3.x; }
    rad = t.size * u.k1.w * select(1.0, 0.55 + 0.5 * h.y, j > 0u);
    alpha = smoothstep(0.0, 0.015, age) * (1.0 - smoothstep(life - min(u.k4.w, life * 0.4), life, age));
  } else if (t.cls == 1u) {
    rad = (0.008 + 0.03 * grow) * u.k2.x * (0.7 + 0.6 * h.y);
    p += g3(sd + 5u) * rad * 0.7;
    alpha = t.size * u.k0.y * smoothstep(0.0, 0.04, age) * (1.0 - smoothstep(0.3, 1.0, lf));
  } else {
    let R = t.size * mix(1.0, t.s1, lf) * u.k0.z;
    let an = age * (6.0 + 10.0 * hashUf(ti)) ;
    var off = g3(sd + 9u) * 0.6; if (j == 0u) { off = vec3f(0.0); }
    let ca = cos(an); let sa = sin(an);
    off = vec3f(off.x * ca - off.y * sa, off.x * sa + off.y * ca, off.z);
    p += off * R * vec3f(1.0, 1.0 - 0.5 * landed, 1.0) - vec3f(0.0, 0.3 * R * landed, 0.0);
    rad = R * select(0.3 + 0.3 * h.y, 0.65, j == 0u);
    alpha = smoothstep(0.0, 0.015, age);
  }
  let wp = toW(p) + sh;
  let c = frame.viewProj * vec4f(wp, 1.0);
  if (c.w < 0.05) { return o; }
  let vw = dirW(v) * u.r1.w;
  let ppm = frame.proj[1][1] * frame.resolution.y * 0.5 / c.w;
  let g = grid(p);
  let vd = normalize(wp - frame.camPos.xyz);
  let cs = dot(vd, frame.sunDir.xyz);
  let E = sunE();
  let vis = mix(u.k4.y, 1.0, g.w);
  let q = corner(vi);
  o.vel = velocityOf(frame.viewProjNJ * vec4f(wp, 1.0), frame.prevViewProjNJ * vec4f(wp - vw * min(frame.misc.y, age) * u.k4.z, 1.0));

  if (t.cls == 1u) {
    let R_ = vec3f(frame.view[0].x, frame.view[1].x, frame.view[2].x); let U_ = vec3f(frame.view[0].y, frame.view[1].y, frame.view[2].y);
    let sv = vec2f(dot(vw, R_), dot(vw, U_)) * 0.012; let sl = min(length(sv), rad * 1.5);
    let ax = select(vec2f(1.0, 0.0), normalize(sv), sl > 1e-4);
    let A = R_ * ax.x + U_ * ax.y; let B = U_ * ax.x - R_ * ax.y;
    let ln = rad + sl;
    o.pos = frame.viewProj * vec4f(wp + A * q.x * ln + B * q.y * rad, 1.0);
    o.uv = q;
    let gl = grid(p + dirL(frame.sunDir.xyz) * rad);
    let amb = ambient(0.7, g.z);
    let c0 = E * scatter(cs, gl.y, 0.6) * vis + amb;
    let c1 = E * scatter(cs, g.y + g.x, 0.6) * vis + amb * 0.9;
    let tau = alpha * 0.0005 / (rad * ln * 3.0 + 0.0003);
    o.c0 = vec4f(fogged(c0, wp), min(tau, 1.5)); o.c1 = vec4f(fogged(c1, wp), 0.0);
    let lv = normalize(vec2f(dot(frame.sunDir.xyz, A), dot(frame.sunDir.xyz, B)) + 1e-4);
    o.k = vec4f(1.0, lv.x, lv.y, h.z * 50.0 + age * 0.5);
    o.c1.w = rad;
    return o;
  }
  // grains and clump lumps: screen-space streaks
  let cb = frame.viewProj * vec4f(wp - vw * min(u.ex.w * select(1.0, 0.5, t.cls == 2u), age), 1.0);
  let rt = rad * ppm;
  let rp = clamp(rt, 0.8, 30.0);
  let mv = (c.xy / c.w - cb.xy / cb.w) * frame.resolution.xy * 0.5;
  let ml0 = length(mv); let ax = select(vec2f(1.0, 0.0), mv / max(ml0, 1e-5), ml0 > 1e-3);
  let ml = min(ml0, frame.resolution.y * 0.015);
  let hl = rp + ml * 0.5;
  let off = ax * (q.x * hl - ml * 0.5) + vec2f(-ax.y, ax.x) * q.y * rp;
  o.pos = c + vec4f(off * frame.resolution.zw * 2.0 * c.w, 0.0, 0.0);
  o.uv = vec2f(q.x * hl / rp, q.y);
  let stretch = pow(rp / hl, 0.7);
  if (t.cls == 0u) {
    let cov = min(1.0, rt * rt / (rp * rp) * u.k4.x * u.k0.x);
    var tw = 0.0;
    if (h2.x < 0.05) { tw = pow(saturate(sin(age * (15.0 + 25.0 * h2.y) + h2.z * 40.0)), 8.0) * u.k2.w * exp(-g.y * u.k1.z); }
    let col = E * (scatter(cs, g.y, 0.4) * (0.5 + 1.0 * h.z) + tw * 0.4) * vis + ambient(h2.y, g.z) * (0.75 + 0.5 * h2.z);
    let a = saturate(cov + tw * 0.5) * stretch * alpha;
    o.c0 = vec4f(fogged(col, wp), a); o.c1 = vec4f(0.0);
    o.k = vec4f(0.0, hl / rp - 1.0, 0.0, 0.0);
  } else {
    let R_ = vec3f(frame.view[0].x, frame.view[1].x, frame.view[2].x); let U_ = vec3f(frame.view[0].y, frame.view[1].y, frame.view[2].y);
    let A = R_ * ax.x + U_ * ax.y; let B = U_ * ax.x - R_ * ax.y;
    let Ls = vec3f(dot(frame.sunDir.xyz, A), dot(frame.sunDir.xyz, B), -dot(frame.sunDir.xyz, vd));
    let tr = exp(-g.y * u.k1.z * 0.5);
    let amb = ambient(0.6, g.z);
    // lit side and the side light diffuses through
    let sv = vis * (0.5 + 0.5 * tr);
    let base_ = scatter(cs, g.y * 0.6, 0.4);
    let lit = E * min(base_ * 1.25 + 0.04, 0.32) * sv + amb * 1.1;
    let dark = amb * vec3f(0.85, 0.9, 1.0) + E * base_ * 0.45 * sv;
    o.c0 = vec4f(fogged(lit, wp), alpha * mix(1.0, stretch, 0.6)); o.c1 = vec4f(fogged(dark, wp), Ls.z);
    o.k = vec4f(2.0, hl / rp - 1.0, atan2(Ls.y, Ls.x), h.z * 40.0);
  }
  return o;
}
fn cover(i: VO) -> f32 {
  let d = vec2f(max(abs(i.uv.x) - i.k.y, 0.0), i.uv.y);
  if (i.k.x > 1.5) {
    let n = vnoise(i.uv * 2.5 + i.k.w) * 0.6 + vnoise(i.uv * 6.0 + i.k.w) * 0.4;
    return (1.0 - smoothstep(0.45, 0.85, length(d) + (n - 0.5) * 0.8)) * i.c0.a * 0.92;
  }
  return (1.0 - smoothstep(0.45, 1.0, length(d))) * i.c0.a;
}
struct TO { @location(0) c: vec4f, @location(1) v: vec2f };
`;

export const FS = /* wgsl */ `
@group(2) @binding(4) var depthT: texture_depth_2d;
@fragment fn fs(i: VO) -> TO {
  var o: TO; o.v = vec2f(0.0);
  if (i.k.x > 0.5 && i.k.x < 1.5) {
    let r2 = dot(i.uv, i.uv); if (r2 > 1.0) { discard; }
    let body = (1.0 - r2) * (1.0 - r2);
    let nz = textureSampleLevel(noiseTex, repeatSmp, i.uv * 0.11 + i.k.w, 0.0);
    let dn = body * saturate(0.25 + 1.6 * (nz.r - 0.3) + 0.5 * (nz.g - 0.5));
    let sd = linearDepth(textureLoad(depthT, vec2i(i.pos.xy), 0)) - 1.0 / i.pos.w;
    let a = 1.0 - exp(-dn * i.c0.a * saturate(sd / (i.c1.w + 0.01) + 0.3));
    let col = mix(i.c1.rgb, i.c0.rgb, saturate(0.5 + 0.7 * dot(i.uv, i.k.yz)));
    o.c = vec4f(col * a, a); return o;
  }
  let a = cover(i);
  if (a < 0.004) { discard; }
  if (i.k.x > 1.5) {
    let d = vec2f(sign(i.uv.x) * max(abs(i.uv.x) - i.k.y, 0.0), i.uv.y);
    let n = normalize(vec3f(d, sqrt(max(1.0 - dot(d, d), 0.05))));
    let l = vec3f(cos(i.k.z), sin(i.k.z), 0.0) * sqrt(max(1.0 - i.c1.w * i.c1.w, 0.0)) + vec3f(0.0, 0.0, i.c1.w);
    let w = saturate(dot(n, l) * 0.7 + 0.45 + (vnoise(i.uv * 5.0 + i.k.w) - 0.5) * 0.5);
    o.c = vec4f(mix(i.c1.rgb, i.c0.rgb, w) * a, a); return o;
  }
  o.c = vec4f(i.c0.rgb * a, a); return o;
}
`;
export const FSZ = /* wgsl */ `
@fragment fn fsZ(i: VO) -> @location(0) vec2f { if (cover(i) < 0.35) { discard; } return i.vel; }
`;
