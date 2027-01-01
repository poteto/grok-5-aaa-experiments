export const rockWGSL = (hosted = false) => /* wgsl */ `
struct RkInst { a: vec4f, b: vec4f, t: vec4f, n: vec4f };
// a: origin, scale. b: cos, sin, metres per tile, seed. t: strike axis, snow gain. n: foliation normal, tint.
struct RkU {
  colA: vec4f,   // rgb, gneiss share
  colB: vec4f,   // rgb, plate
  colC: vec4f,   // rgb, lichen
  rust: vec4f,   // rgb, weathering
  k0: vec4f,     // relief, self shadow, snow, albedo gain
  k1: vec4f,     // snow sun gain, snow sky gain, rock ambient gain, debug
  k2: vec4f,     // dust, baked shadow, ao gain, snow gain
  k3: vec4f,     // warmth of low sun on far rock, fine detail cut, highlight roll-off of far snow, far rock ambient
  k4: vec4f,     // near rock: foliation, lichen crust, fill, sun gain
};
@group(2) @binding(0) var<storage, read> rkI: array<RkInst>;
@group(2) @binding(1) var<uniform> rkU: RkU;
@group(2) @binding(2) var rkTex: texture_2d_array<f32>;

struct RkVI { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) a: vec4f, @location(3) b: vec4f, @location(4) c: vec4f };
struct RkVO {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f,
  @location(1) n: vec3f,
  @location(2) a: vec4f,
  @location(3) b: vec4f,
  @location(4) q: vec3f,      // position in the foliation frame, metres
  @location(5) @interpolate(flat) ii: u32,
  @location(6) c: vec4f,
  @location(7) @interpolate(flat) fc: vec4f,   // face normal in local space, per-face offset
};

fn rkRot(I: RkInst, p: vec3f) -> vec3f { return vec3f(p.x * I.b.x + p.z * I.b.y, p.y, -p.x * I.b.y + p.z * I.b.x); }
fn rkXf(I: RkInst, p: vec3f) -> vec3f { return I.a.xyz + rkRot(I, p * I.a.w); }
fn rkOct(e: vec2f) -> vec3f {
  var q = e * 2.0 - 1.0; let y = 1.0 - abs(q.x) - abs(q.y);
  if (y < 0.0) { q = (1.0 - abs(q.yx)) * select(vec2f(-1.0), vec2f(1.0), q >= vec2f(0.0)); }
  return normalize(vec3f(q.x, y, q.y));
}
// flat frame of one fracture face, its first axis along the trace of the foliation
fn rkFace(n: vec3f, I: RkInst) -> mat3x3f {
  var t = cross(n, I.n.xyz);
  if (length(t) < 0.35) { t = I.t.xyz - n * dot(I.t.xyz, n); }
  t = normalize(t);
  return mat3x3f(t, cross(n, t), n);
}

@vertex fn rkVS(v: RkVI, @builtin(instance_index) ii: u32) -> RkVO {
  let I = rkI[ii]; var o: RkVO;
  o.wp = rkXf(I, v.p); o.n = rkRot(I, v.n.xyz);
  o.a = v.a; o.b = v.b; o.c = vec4f(v.c.xy, select(select(select(v.c.z, -1.0, v.c.w > 0.5), -3.0, v.c.w > 0.8 && v.c.w < 0.95), -2.0, v.c.w > 0.5 && v.c.w < 0.8), v.n.w * 0.5 + 0.5);
  let T = I.t.xyz; let N = I.n.xyz; let B = cross(N, T);
  let lp = v.p * I.a.w;
  o.q = vec3f(dot(lp, T), dot(lp, N), dot(lp, B)) + vec3f(I.b.w * 13.7, I.b.w * 5.3, I.b.w * 9.1);
  o.fc = vec4f(0.0, 1.0, 0.0, 0.0);
  if (o.c.z < -2.5) {
    let fn_ = rkOct(v.c.yz); let M = rkFace(fn_, I);
    o.q = vec3f(dot(lp, M[0]) + v.b.x * 37.1, dot(lp, M[1]) + v.b.x * 91.7, dot(lp, N));
    o.fc = vec4f(fn_, v.b.x);
  }
  o.ii = ii;
  o.pos = frame.viewProj * vec4f(o.wp, 1.0);
  return o;
}
@vertex fn rkVSS(@location(0) p: vec3f, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  return shadowPass.viewProj * vec4f(rkXf(rkI[ii], p), 1.0);
}

fn rkH(x: f32) -> f32 { return hashUf(u32(i32(x) + 100000)); }
fn rkN1(x: f32) -> f32 { let i = floor(x); let f = x - i; return mix(rkH(i), rkH(i + 1.0), f * f * (3.0 - 2.0 * f)); }

struct RkS { g: vec3f, h: f32, cav: f32, m: vec4f };

// One scale of triplanar relief in frame space. g is the gradient of height in frame space.
fn rkTri(q: vec3f, dx: vec3f, dy: vec3f, w: vec3f, sc: f32, off: f32, layer: i32, mat: bool) -> RkS {
  var o: RkS; o.g = vec3f(0.0); o.h = 0.0; o.cav = 0.0; o.m = vec4f(0.0);
  let k = 1.0 / sc; let sr = select(1.5, 3.0, layer == 2);
  if (w.x > 0.01) {   // across strike: u = b, v = s
    let uv = q.zy * k + off; let gx = dx.zy * k; let gy = dy.zy * k;
    let t = textureSampleGrad(rkTex, repeatSmp, uv, layer, gx, gy); let s = (t.xy * 2.0 - 1.0) * sr;
    o.g += vec3f(0.0, s.y, s.x) * w.x; o.h += t.z * w.x; o.cav += t.w * w.x;
    if (mat) { o.m += textureSampleGrad(rkTex, repeatSmp, uv, 1, gx, gy) * w.x; }
  }
  if (w.y > 0.01) {   // foliation face
    let uv = q.xz * k + off + 0.37; let gx = dx.xz * k; let gy = dy.xz * k;
    let t = textureSampleGrad(rkTex, repeatSmp, uv, layer, gx, gy); let s = (t.xy * 2.0 - 1.0) * sr;
    o.g += vec3f(s.x, 0.0, s.y) * w.y; o.h += t.z * w.y; o.cav += t.w * w.y;
    if (mat) { o.m += textureSampleGrad(rkTex, repeatSmp, uv, 1, gx, gy) * w.y; }
  }
  if (w.z > 0.01) {
    let uv = q.xy * k + off + 0.71; let gx = dx.xy * k; let gy = dy.xy * k;
    let t = textureSampleGrad(rkTex, repeatSmp, uv, layer, gx, gy); let s = (t.xy * 2.0 - 1.0) * sr;
    o.g += vec3f(s.x, s.y, 0.0) * w.z; o.h += t.z * w.z; o.cav += t.w * w.z;
    if (mat) { o.m += textureSampleGrad(rkTex, repeatSmp, uv, 1, gx, gy) * w.z; }
  }
  return o;
}

// Veins, scratches, grain and lichen, projected like rkTri.
fn rkDet(q: vec3f, dx: vec3f, dy: vec3f, w: vec3f, sc: f32, off: f32) -> vec4f {
  var o = vec4f(0.0); let k = 1.0 / sc;
  if (w.x > 0.01) { o += textureSampleGrad(rkTex, repeatSmp, q.zy * k + off, 3, dx.zy * k, dy.zy * k) * w.x; }
  if (w.y > 0.01) { o += textureSampleGrad(rkTex, repeatSmp, q.xz * k + off + 0.37, 3, dx.xz * k, dy.xz * k) * w.y; }
  if (w.z > 0.01) { o += textureSampleGrad(rkTex, repeatSmp, q.xy * k + off + 0.71, 3, dx.xy * k, dy.xy * k) * w.z; }
  return o;
}

// Self shadow of the texture relief on the dominant projection.
fn rkSelf(q: vec3f, nq: vec3f, lq: vec3f, w: vec3f, sc: f32, off: f32, lod: f32, layer: i32, amp: f32) -> f32 {
  var uv: vec2f; var d: vec2f; var nl: f32;
  if (w.x >= w.y && w.x >= w.z) { uv = q.zy / sc + off; d = lq.zy; nl = abs(lq.x); }
  else if (w.y >= w.z) { uv = q.xz / sc + off + 0.37; d = lq.xz; nl = abs(lq.y); }
  else { uv = q.xy / sc + off + 0.71; d = lq.xy; nl = abs(lq.z); }
  let range = select(0.06, 0.10, layer == 2) * amp;   // full height span in tile units
  let h0 = textureSampleLevel(rkTex, repeatSmp, uv, layer, lod).z;
  let dl = max(length(d), 1e-3);
  let rise = max(nl, 0.06) / dl / range;              // encoded height gained per tile unit travelled
  let dir = d / dl;
  var occ = 0.0; var t = 0.006;
  for (var i = 0; i < 4; i++) {
    let hh = textureSampleLevel(rkTex, repeatSmp, uv + dir * t, layer, lod + f32(i) * 0.6).z;
    occ = max(occ, (hh - h0 - rise * t) / (0.1 + t * 6.0));
    t *= 2.3;
  }
  return 1.0 - saturate(occ);
}

// fill and gain: x on rock, y on snow
fn rkLight(s: FlSurf, px: vec2f, fill2: vec2f, gain: vec2f) -> vec3f {
  let o = flLight(s, px);
  var d = o.direct * mix(1.0, rkU.k1.x, s.snow) * mix(gain.x, gain.y, s.snow);
  // First light on distant faces: low sun is deepened toward gold, less so once the rig is already warm.
  let farW = smoothstep(60.0, 250.0, length(s.p - frame.camPos.xyz)) * (1.0 - smoothstep(0.15, 0.4, frame.sunDir.y)) * rkU.k3.x;
  if (farW > 0.0) {
    let E = flSunColor(); let have = saturate((E.r / max(E.b, 1e-3) - 1.5) / 3.0);
    let w = farW * (1.0 - have);
    d *= mix(vec3f(1.0), mix(vec3f(1.25, 1.08, 0.9), vec3f(1.06, 1.01, 0.94), s.snow), w);
  }
  let farK = smoothstep(70.0, 200.0, max(abs(s.p.x), abs(s.p.z)));
  var a = o.ambient * mix(rkU.k1.z * mix(1.0, rkU.k3.w, farK) * fill2.x, rkU.k1.y * fill2.y, s.snow);
${
  hosted
    ? `  if (s.snow > 0.01) {
    let gy = max(s.ng.y, 0.25); let ny = max(s.n.y, 0.25);
    let g0 = -s.ng.xz / gy; let g1 = -s.n.xz / ny;
    let v = normalize(frame.camPos.xyz - s.p);
    let vis = o.vis;
    let lo = landSnow(g0, g1 - g0, v, vis, s.ao, vec4f(rkU.k1.x, rkU.k1.y, rkU.k2.w, frame.lk[0].w));
    var ls = lo.sun;
    let roll = rkU.k3.z;
    if (roll > 0.0 && farK > 0.0) {
      // the same roll-off the far terrain gives slopes turned to the sun
      let l = frame.sunDir.xyz; let flatI = max(l.y, 0.08) * 1.3;
      let x = log2(max(dot(normalize(vec3f(-g0.x, 1.0, -g0.y)), l), 1e-3) / flatI);
      if (x > 0.0) { ls *= mix(1.0, exp2(roll * tanh(x / roll) - x), farK); }
      let lw = vec3f(0.2126, 0.7152, 0.0722);
      let cap = dot(frame.sunColor.rgb, lw) * rkU.k1.x * flatI * 0.66;
      let sl = dot(ls, lw);
      if (sl > cap * 0.6) { let e = sl - cap * 0.6; let rr = cap * 0.6; ls *= mix(1.0, (rr + rr * (1.0 - exp(-e / rr))) / sl, farK); }
    }
    let k = s.snow * mix(smoothstep(0.1, 0.5, s.ng.y), 1.0, farK);
    d = mix(d, ls, k); a = mix(a, lo.amb, k);
  }`
    : ''
}
  let c = d + a;
  setAmbientFraction(a, c);
  return c;
}

@fragment fn rkFS(i: RkVO) -> GOut {
  let I = rkI[i.ii];
  let wp = i.wp; let toC = frame.camPos.xyz - wp; let dist = length(toC); let V = toC / dist; let L = frame.sunDir.xyz;
  let fp = dist * 2.0 * frame.resolution.w / abs(frame.proj[1][1]);
  let q = i.q; let dx = dpdx(q); let dy = dpdy(q);
  let wx = dpdx(wp); let wy = dpdy(wp);
  let ng = normalize(i.n);
  let kind = i32(i.b.w * 255.0 + 0.5);
  let ao = mix(1.0, i.a.x, rkU.k2.z);
  let split = frame.cascadeSplits.w;
  let beyond = smoothstep(split * 0.8, split, viewDepth(wp));
  let baked = mix(1.0, i.c.w, beyond * rkU.k2.y);
  let snowAlb = vec3f(0.93, 0.95, 0.97);

  // each branch fills in the surface; the light is evaluated once below
  var s = flSurf(wp, ng, snowAlb); s.ng = ng;
  var oN = ng; var oR = 0.6; var oC = FL_SNOW; var f2 = vec2f(1.0); var g2 = vec2f(1.0);

  // ---- snow caps and drifts
  if (kind == 1 || kind == 2) {
    let sc = 3.0;
    let near = 1.0 - smoothstep(0.02, 0.12, fp);
    let uv = wp.xz / sc + wp.y * 0.21;
    let t1 = textureSampleGrad(rkTex, repeatSmp, uv, 1, wx.xz / sc, wy.xz / sc);
    let e = 0.01;
    let lod = log2(max(fp / sc * 1024.0, 1.0)) + 3.0;
    let c0 = textureSampleLevel(rkTex, repeatSmp, uv, 1, lod).w;
    let c1 = textureSampleLevel(rkTex, repeatSmp, uv + vec2f(e, 0.0), 1, lod).w;
    let c2 = textureSampleLevel(rkTex, repeatSmp, uv + vec2f(0.0, e), 1, lod).w;
    var bump = vec3f(c0 - c1, 0.0, c0 - c2) * 1.6 * near;
    // thin caps keep a soft, irregular surface
    if (kind == 1) { bump += vec3f(t1.w - 0.5, 0.0, 0.5 - t1.w) * 0.4 * near; }
    let n = normalize(ng + bump);
    s.n = n; s.ao = ao; s.snow = 1.0; s.rough = 0.6; s.f0 = 0.018; s.vis = baked;
    if (kind == 1) { s.trans = 0.2 * (1.0 - smoothstep(0.0, 0.2, i.b.z)); }
    if (rkU.k1.w > 0.5 && rkU.k1.w < 1.5) { s.albedo = vec3f(0.4); s.snow = 0.0; s.trans = 0.0; }
    oN = n;
  } else {
  let isPl = i.c.z < -2.5;
  var T = rkRot(I, I.t.xyz); var N = rkRot(I, I.n.xyz); var B = cross(N, T);
  if (isPl) { let M = rkFace(i.fc.xyz, I); T = rkRot(I, M[0]); N = rkRot(I, M[1]); B = rkRot(I, M[2]); }
  let nq = vec3f(dot(ng, T), dot(ng, N), dot(ng, B));
  let lq = vec3f(dot(L, T), dot(L, N), dot(L, B));
  let tile = I.b.z;
  let fresh = i.a.z; let cav = i.a.w * 2.0 - 1.0; let tone = i.b.x; let sky = i.b.y; let crack = i.b.z;
  let lith = i.c.x; let above = i.c.y * 4.0;
  let dbg = rkU.k1.w;

  // ---- scree
  if (kind == 3) {
    let sc = 5.0;
    let w = vec3f(0.0, 1.0, 0.0);
    let qq = vec3f(wp.x, wp.y, wp.z);
    let r1 = rkTri(qq, wx, wy, w, sc, 0.0, 2, false);
    let r2 = rkTri(qq, wx, wy, w, sc * 4.3, 0.2, 2, false);
    let m = textureSampleGrad(rkTex, repeatSmp, wp.xz / 23.0, 1, wx.xz / 23.0, wy.xz / 23.0);
    let m2 = textureSampleGrad(rkTex, repeatSmp, wp.xz / 3.1, 1, wx.xz / 3.1, wy.xz / 3.1);
    let g = (r1.g * 0.5 + r2.g * 0.45) * rkU.k0.x;
    var n = normalize(ng - g);
    let hh = (r1.h - 0.5) * 1.2 + (r2.h - 0.5) * 1.0;
    var alb = mix(rkU.colA.rgb, rkU.colB.rgb, saturate(r1.cav * 0.7 + r2.cav * 0.5 - 0.1));
    alb = mix(alb, rkU.colC.rgb, step(1.0 - rkU.colA.w, fract(r1.cav * 7.13 + r2.cav)) * 0.8) * rkU.k0.w;
    let cover = i.a.y * rkU.k0.z * I.t.w;
    let sw = smoothstep(0.0, 0.1, cover - 0.5 - hh * 0.7 + (m.w - 0.5) * 1.1 + (m2.w - 0.5) * 0.3);
    let lod = max(log2(fp / sc * 1024.0), 0.0);
    var vis = 1.0;
    if (lod < 6.0) { vis = mix(1.0, rkSelf(qq, vec3f(0, 1, 0), L, w, sc, 0.0, lod, 2, 0.8), rkU.k0.y); }
    n = normalize(mix(n, normalize(ng - g * 0.25), sw));
    s.n = n; s.albedo = mix(alb, snowAlb, sw); s.snow = sw; s.rough = mix(0.85, 0.6, sw); s.f0 = mix(0.04, 0.018, sw);
    s.ao = ao * mix(saturate(0.75 + hh * 0.8), 1.0, sw); s.vis = mix(vis, 1.0, sw * 0.6) * baked;
    if (dbg > 0.5 && dbg < 1.5) { s.albedo = vec3f(0.4); s.snow = 0.0; }
    oN = n; oR = s.rough; oC = select(FL_ROCK, FL_SNOW, sw > 0.5);
  } else {
  // ---- rock
  // projections blended over a wide band so that no face is stretched
  let an = abs(nq); var w = max(an - max(max(an.x, an.y), an.z) * 0.62, vec3f(0.0)); w = w * w * w; w /= (w.x + w.y + w.z);
  if (isPl) { w = vec3f(0.0, 0.0, 1.0); }
  let sc0 = tile; let sc1 = tile * 0.23;
  let lod0 = log2(max(fp / sc0 * 1024.0, 1e-3));
  let r0 = rkTri(q, dx, dy, w, sc0, 0.0, 0, true);
  let isWorn = i.c.z < -1.5;
  var g = r0.g * rkU.k0.x * select(0.55 + 0.8 * fresh, select(0.45 + 1.15 * smoothstep(0.25, 0.75, lith), (0.4 + 0.9 * lith) * 1.3, isPl), isWorn) * select(1.0, 0.3 + 1.6 * saturate((fresh - 0.3) * 2.0), i.c.z < -0.5 && !isWorn);
  var h = r0.h - 0.5; var tc = r0.cav * 2.0 - 1.0;
  var m = r0.m;
  // near jointed rock takes fine detail only where a pixel resolves it
  let fineK = select(1.0 - smoothstep(2.5, 4.0, lod0 + rkU.k3.y), 1.0 - smoothstep(0.003, 0.007, fp + rkU.k3.y * 0.002), isPl);
  if (fineK > 0.0) {
    let r1 = rkTri(q, dx, dy, w, sc1, 0.53, 0, true);
    g += r1.g * 0.45 * fineK * rkU.k0.x * select(select(1.0, 0.4 + 1.1 * lith, isWorn), 0.25 + 0.6 * lith, isPl);
    h += (r1.h - 0.5) * 0.5 * fineK; tc += (r1.cav * 2.0 - 1.0) * 0.5 * fineK;
    m = vec4f(m.x + (r1.m.x - 0.5) * 0.6 * fineK, max(m.y, r1.m.y * select(0.6, 0.6 * lith, isWorn) * fineK), max(m.z, r1.m.z * fineK * 0.8), m.w + (r1.m.w - 0.5) * 0.5 * fineK);
  }
  // broad variation, blended over the same projections
  var big = vec4f(0.0);
  { let k = 1.0 / (tile * 5.3); let lb = max(lod0 - 2.4, 0.0);
    if (w.x > 0.01) { big += textureSampleLevel(rkTex, repeatSmp, q.zy * k + 0.11, 1, lb) * w.x; }
    if (w.y > 0.01) { big += textureSampleLevel(rkTex, repeatSmp, q.xz * k + 0.48, 1, lb) * w.y; }
    if (w.z > 0.01) { big += textureSampleLevel(rkTex, repeatSmp, q.xy * k + 0.82, 1, lb) * w.z; } }
  // a coarser scale of the same fractures on distant faces
  if (i.c.z < -0.5 && i.c.z > -1.5) {
    // turned against the finer scale, so the two sets of joints cross instead of lining up
    let Rm = mat3x3f(vec3f(0.36, 0.48, -0.8), vec3f(-0.8, 0.6, 0.0), vec3f(0.48, 0.64, 0.6));
    let a2 = abs(Rm * nq); var w2 = max(a2 - max(max(a2.x, a2.y), a2.z) * 0.62, vec3f(0.0)); w2 = w2 * w2 * w2; w2 /= (w2.x + w2.y + w2.z);
    let r2 = rkTri(Rm * q, Rm * dx, Rm * dy, w2, sc0 * 3.1, 0.29, 0, true);
    g += (r2.g * Rm) * 0.5 * rkU.k0.x;
    h += (r2.h - 0.5) * 0.7; tc += (r2.cav * 2.0 - 1.0) * 0.6;
    m = vec4f(m.x + (r2.m.x - 0.5) * 0.8, max(m.y * 0.6, r2.m.y * 0.6), m.z, m.w + (r2.m.w - 0.5) * 0.6);
  }
  var det = vec4f(0.0, 0.0, 0.5, 0.0);
  if (isWorn) {
    // registered with the relief, so veins and scratches sit in their own grooves
    det = rkDet(q, dx, dy, w, sc0, 0.0);
    if (fineK > 0.0) { let d1 = rkDet(q, dx, dy, w, sc1, 0.53); det = vec4f(max(det.x, d1.x * 0.4 * fineK), max(det.y, d1.y * 0.7 * fineK), det.z + (d1.z - 0.5) * fineK, max(det.w, d1.w * 0.5 * fineK)); }
  }

  let gw = T * g.x + N * g.y + B * g.z;
  let n = normalize(ng - (gw - ng * dot(gw, ng)));

  // lithology: packages of chlorite schist, amphibolite and granite-gneiss across the foliation
  let band = select(q.y, q.z, isPl) / (tile * 0.9) + (big.w - 0.5) * 0.8 + (m.x - 0.5) * 0.15;
  let pk = rkN1(band * 0.45 + 3.0) * 0.65 + rkN1(band * 1.7 + 40.0) * 0.35;
  let gn = smoothstep(0.0, 0.08, pk - (0.78 - 0.62 * rkU.colA.w) + (lith - 0.5) * 0.25);
  let tv = saturate(0.5 + (m.x - 0.5) * 1.0 + (tone - 0.5) * 0.5 + (big.x - 0.5) * 0.9 + (big.w - 0.5) * 0.5 + (fresh - 0.5) * 0.3);
  var alb = mix(rkU.colA.rgb, rkU.colB.rgb, tv);
  let gcol = rkU.colC.rgb * (0.7 + 0.6 * tv);
  alb = mix(alb, gcol, gn);
  // quartz stringers along the foliation
  let qz = smoothstep(0.80, 0.86, m.x + (big.w - 0.5) * 0.3) * rkU.colB.w;
  alb = mix(alb, vec3f(0.48, 0.48, 0.46), qz * 0.6);
  // weathering: iron staining in patches and vertical water streaks
  let sw2 = smoothstep(0.35, 0.65, abs(ng.x) / (abs(ng.x) + abs(ng.z) + 1e-3));
  let sk = 1.0 / (tile * 1.7); let sl_ = max(lod0 - 0.7, 0.0);
  let streak = mix(textureSampleLevel(rkTex, repeatSmp, vec2f(wp.x, wp.y * 0.15) * sk + 0.3, 1, sl_).w, textureSampleLevel(rkTex, repeatSmp, vec2f(wp.z, wp.y * 0.15) * sk + 0.6, 1, sl_).w, sw2);
  let steep = 1.0 - abs(ng.y);
  let wx_ = rkU.rust.w * (1.0 - fresh * 0.6);
  let rust = smoothstep(0.6, 0.75, big.w + (m.w - 0.5) * 0.5 + m.y * 0.25 - tc * 0.08) * wx_;
  let spur = i.c.z < -0.5 && !isWorn; let worn = isWorn;
  alb = mix(alb, rkU.rust.rgb * (0.7 + 0.6 * tv), rust * select(select(0.7, 0.2, spur), 0.4, worn));
  alb *= 1.0 - smoothstep(0.5, 0.7, streak) * 0.35 * steep * wx_;
  // lichen on weathered, exposed faces
  let expo = saturate(0.35 + sky * 0.8) * (1.0 - fresh * 0.7) * select(1.0, 0.6, isWorn);
  let li = smoothstep(0.25, 0.6, m.z * expo * rkU.colC.w * (0.6 + big.w));
  let lsel = fract(big.x * 3.7 + m.w);
  let lcol = mix(mix(vec3f(0.30, 0.33, 0.22), vec3f(0.36, 0.37, 0.33), step(0.4, lsel)), vec3f(0.42, 0.22, 0.06), step(0.86, lsel));
  alb = mix(alb, lcol * (0.8 + 0.4 * m.w), li * 0.75);
  let dark = smoothstep(0.3, 0.7, big.z + (m.w - 0.5) * 0.6) * expo * rkU.colC.w;
  alb *= 1.0 - dark * 0.35;
  // cracks and crevices
  let cr = saturate(m.y * select(0.8, 0.4, spur) + crack * 0.6);
  alb *= (1.0 - 0.55 * cr) * (1.0 + 0.1 * tc + 0.15 * cav);
  if (isPl) {
    // jointed schist and gneiss. Mineral colour runs through the rock in 3D; coatings follow the age of each face.
    let fol = rkU.k4.x * (0.4 + 0.6 * rkU.colB.w);
    let s3 = q.z / (tile * 0.35);
    let pkg = rkN1(s3 * 0.9 + 11.0 + (m.x - 0.5) * 0.8);
    let wt = saturate(0.5 + (m.x - 0.5) * (1.5 + 0.6 * lith) + (pkg - 0.5) * 0.4 * fol + (fract(tone * 7.31) - 0.5) * 0.4);
    var wa = mix(vec3f(0.085, 0.093, 0.093), vec3f(0.27, 0.278, 0.275), wt);
    let gneis = smoothstep(0.55, 0.7, rkN1(s3 * 0.45 + 5.0) + (rkU.colA.w - 0.4) * 0.6);
    wa = mix(wa, wa * vec3f(1.15, 1.1, 1.06), gneis * 0.8);
    wa *= 1.0 + (det.z - 0.5) * 0.8;
    wa = mix(wa, wa * 1.3 + 0.01, saturate(det.y * 1.3) * (0.1 + 0.25 * lith) * fol);
    wa = mix(wa, vec3f(0.42, 0.42, 0.41), saturate(det.x * 1.5) * 0.4);
    let age = 1.0 - fresh;
    // fresh breaks are cleaner and a little paler; old faces carry a darker, browner coat
    wa = mix(wa * vec3f(1.08, 1.09, 1.1), wa * vec3f(0.94, 0.92, 0.88), age);
    // iron seeping from cracks on old faces
    wa = mix(wa, wa * vec3f(1.25, 0.98, 0.75), smoothstep(0.1, 0.5, m.y + (m.w - 0.5) * 0.5) * age * 0.5 * rkU.rust.w);
    // water streaks traced down from their sources
    let stk = saturate(sky * (0.75 + 0.9 * (m.w - 0.5) + 0.6 * (det.z - 0.5)) * 1.3) * rkU.rust.w;
    wa *= mix(vec3f(1.0), vec3f(0.62, 0.61, 0.59), stk);
    // lichen by age, aspect and slope: more on old faces turned up and away from the low sun
    let asp = saturate(0.75 + 0.5 * i.fc.y - 0.35 * dot(B, L));
    let old = smoothstep(0.3, 0.8, age) * asp * rkU.colC.w * rkU.k4.y * (1.0 - stk * 0.6);
    let lw = saturate(lod0 * 0.2);
    let l1 = smoothstep(0.4 - 0.3 * lw, 0.55 + 0.1 * lw, m.z * old * 1.5 + (det.z - 0.5) * 0.8);
    let l2 = smoothstep(0.25 - 0.2 * lw, 0.55 + 0.1 * lw, det.w * old * 1.6 * step(0.3, fract(tone * 3.17)));
    let areo = 0.7 + 0.6 * saturate(m.z) * (0.6 + 0.8 * det.z);
    wa = mix(wa, mix(vec3f(0.23, 0.255, 0.215), vec3f(0.30, 0.30, 0.23), step(0.6, fract(tone * 5.3))) * areo, l1 * 0.45);
    wa = mix(wa, vec3f(0.30, 0.17, 0.11) * (0.8 + 0.4 * det.z), l2 * 0.5);
    wa *= 1.0 - 0.2 * smoothstep(0.0, 0.45, i.a.y);
    let wcr = saturate(m.y * mix(0.7, 1.3, lith) * (1.0 - l2 * 0.6) + crack * 0.9);
    alb = wa * (1.0 - 0.75 * wcr) * (1.0 + 0.16 * tc + 0.3 * cav);
  } else if (worn) {
    // weathered near schist: green-grey, each block and each package of layers its own tone, dark open joints
    let fol = rkU.k4.x * (0.4 + 0.6 * rkU.colB.w);
    let wt = saturate(0.5 + (m.x - 0.5) * 1.4 + (tone - 0.5) * 0.45 + (big.w - 0.5) * 0.5 + (fresh - 0.5) * 0.15 + (pk - 0.5) * 0.45 * fol);
    var wa = mix(vec3f(0.145, 0.165, 0.15), vec3f(0.36, 0.37, 0.335), wt);
    // paler quartz-feldspar packages between the chlorite
    wa = mix(wa, wa * vec3f(1.12, 1.05, 0.97), gn * 0.6 * fol);
    // mineral grain and laminae
    wa *= 1.0 + (det.z - 0.5) * 1.1;
    wa = mix(wa, wa * 1.35 + 0.015, saturate(det.y * 1.3) * 0.6 * fol);
    // iron staining seeping from cracks, and darker runnels down steep faces
    let stain = smoothstep(0.56, 0.76, big.w * 0.6 + m.w * 0.4 + m.y * 0.3 - tc * 0.1) * rkU.rust.w;
    wa = mix(wa, wa * vec3f(1.22, 1.0, 0.78), stain * 0.5);
    wa *= 1.0 - smoothstep(0.52, 0.72, streak) * 0.22 * steep * rkU.rust.w * (1.0 - 0.5 * saturate(-cav));
    // quartz veins, on some blocks only
    let vq = saturate(det.x * 1.5) * smoothstep(0.2, 0.5, tone + (big.w - 0.5));
    wa = mix(wa, vec3f(0.55, 0.55, 0.53), vq * 0.65);
    // lichen on old, exposed faces; freshly broken ground carries little. The edge widens and the
    // threshold drops with distance, so cover holds as the mips average it away.
    let old = saturate(1.25 - lith * 0.9) * saturate(0.5 + sky) * rkU.colC.w * rkU.k4.y;
    let lw = saturate(lod0 * 0.2);
    let l1 = smoothstep(0.3 - 0.22 * lw, 0.55 + 0.1 * lw, m.z * old * 1.0);
    let l2 = smoothstep(0.3 - 0.22 * lw, 0.55 + 0.1 * lw, det.w * saturate(0.5 + sky) * rkU.colC.w * rkU.k4.y * smoothstep(0.35, 0.6, big.x + 0.1));
    let areo = 0.7 + 0.6 * saturate(m.z) * (0.6 + 0.8 * det.z);
    wa = mix(wa, mix(vec3f(0.40, 0.41, 0.35), vec3f(0.40, 0.40, 0.26), smoothstep(0.5, 0.62, big.w)) * areo, l1 * 0.6);
    wa = mix(wa, vec3f(0.42, 0.25, 0.13) * (0.8 + 0.4 * det.z), l2 * 0.6);
    // damp, darker rock just under the snow rim and above the bank
    wa *= 1.0 - 0.2 * smoothstep(0.0, 0.45, i.a.y);
    let wcr = saturate(m.y * mix(0.75, 1.3, lith) * (1.0 - l2 * 0.6) + crack * 0.85);
    alb = wa * (1.0 - 0.62 * wcr) * (1.0 + 0.16 * tc + 0.2 * cav);
  }
  if (spur) {
    // distant schist keeps to the cool grey-green of the surrounding ranges
    let lum = dot(alb, vec3f(0.2126, 0.7152, 0.0722));
    alb = mix(alb, lum * vec3f(0.95, 1.01, 1.06), 0.8) * 1.25;
  }
  alb = clamp(alb * rkU.k0.w * I.n.w, vec3f(0.03), vec3f(0.7));

  // snow lying in the relief: settles on upward micro-faces, in hollows and cracks
  let amt = rkU.k0.z * I.t.w;
  let far = smoothstep(4.0, 16.0, tile);
  let hold = mix(n.y * 0.4 + ng.y * 0.6, n.y * 0.2 + ng.y * 0.8, far) + (i.a.y - 0.35) * 0.5 * rkU.k2.x - (r0.h - 0.5) * mix(0.6, 0.3, far) - cav * 0.15 + cr * 0.1 * sky - far * 0.06 - max(i.c.z, 0.0)
    + (big.w - 0.5) * 0.4 + (r0.m.w - 0.5) * 0.3 + (amt - 1.0) * 0.5 - (1.0 - sky) * 0.25;
  let edge = clamp(0.04 + fp * 0.4, 0.04, 0.18);
  var sw = smoothstep(0.66 - edge, 0.66 + edge, hold) * step(0.01, amt);
  if (isPl) {
    // snow fills the hollows of the relief first, which breaks its edge
    let hs = i.a.y - (r0.h - 0.5) * 0.6 - (m.x - 0.5) * 0.3 + (r0.m.w - 0.5) * 0.35 + (amt - 1.0) * 0.5;
    sw = smoothstep(0.45 - edge * 0.5, 0.55 + edge * 0.5, hs) * step(0.01, amt);
    // snow caught on the upward steps of removed flakes
    let ledge = smoothstep(0.8, 0.95, ng.y + (r0.m.w - 0.5) * 0.3 - (r0.h - 0.5) * 0.4) * (1.0 - smoothstep(0.5, 0.65, B.y)) * (1.0 - smoothstep(0.5, 0.8, fresh));
    sw = max(sw, ledge * 0.9 * step(0.01, amt));
  } else if (worn) {
    // cover laid out over the smooth form, its edge only lightly broken
    let hs = i.a.y + (n.y - ng.y) * 0.06 - (r0.h - 0.5) * mix(0.08, 0.2, smoothstep(1.5, 3.5, tile)) + (r0.m.w - 0.5) * 0.15 + (amt - 1.0) * 0.5;
    sw = smoothstep(0.45 - edge * 0.5, 0.55 + edge * 0.5, hs) * step(0.01, amt);
    // a little snow caught on upward ledges and in open joints
    let ledge = smoothstep(0.78, 0.95, mix(ng.y, n.y, 0.3) + (r0.m.w - 0.5) * 0.5 + (big.w - 0.5) * 0.5 - 0.12) * smoothstep(0.3, 0.7, sky);
    // flecks of snow stuck in hollows of the face
    let fleck = smoothstep(0.92, 1.02, 0.5 - (r0.h - 0.5) * 0.8 + (r0.m.w - 0.5) * 0.9 + (big.w - 0.5) * 0.8 + ng.y * 0.35 + crack * 0.12) * smoothstep(0.2, 0.6, sky);
    sw = max(sw, max(ledge * 0.9, fleck * 0.8) * step(0.01, amt));
  } else if (spur) {
    // snow laid out with the relief: gullies, ledges and talus, broken up by the fine relief
    let hs = i.a.y + (n.y - ng.y) * 0.35 - h * 0.7 + (m.x - 0.5) * 0.5 + (m.w - 0.5) * 0.2 + (big.w - 0.5) * 0.25 + (amt - 1.0) * 0.5;
    sw = smoothstep(0.42 - edge, 0.58 + edge, hs) * step(0.01, amt);
  }
  // rime of snow splashed against the foot
  let foot = (1.0 - smoothstep(0.0, 0.16, above + (m.w - 0.5) * 0.25 + (big.w - 0.5) * 0.2 + h * 0.1)) * step(0.01, amt);
  if (!worn) { sw = max(sw, smoothstep(0.4, 0.7, foot) * 0.9); }

  var vis = 1.0;
  if (rkU.k0.y > 0.0 && lod0 < 5.0 && dot(ng, L) > -0.1) {
    vis = mix(1.0, rkSelf(q, nq, lq, w, sc0, 0.0, max(lod0, 0.0), 0, rkU.k0.x), rkU.k0.y * (1.0 - smoothstep(3.5, 5.0, lod0)) * select(1.0, 0.7 + 0.5 * lith, isPl));
  }
  let ns = normalize(mix(n, normalize(ng + vec3f(0.0, select(0.35, 0.1, worn), 0.0) + (n - ng) * select(0.3, 0.08, worn)), sw));
  let cavAO = saturate(0.9 + tc * 0.25 + cav * 0.2 - cr * 0.35);
  s.n = ns; s.albedo = mix(alb, snowAlb, sw); s.snow = sw;
  s.rough = mix(mix(0.78, 0.6, fresh * rkU.colB.w * (1.0 - gn)) + li * 0.1, 0.6, sw);
  s.f0 = mix(0.04, 0.018, sw);
  s.ao = ao * mix(cavAO, 0.9 + 0.1 * cavAO, sw);
  s.vis = mix(vis, 1.0, sw * 0.5) * baked;
  if (worn) { s.ao = mix(0.6 + 0.4 * ao, 0.4 + 0.6 * ao, sw) * mix(saturate(0.97 + tc * 0.15 + cav * 0.15 - cr * 0.25), 1.0, sw); s.vis = mix(vis, 1.0, sw) * baked; s.trans = 0.12 * sw; s.rough = mix(mix(mix(0.8, 0.62, saturate(det.y + fresh * 0.4) * rkU.colB.w), 0.55, saturate(det.x)), 0.6, sw); s.wrap = 0.15 * (1.0 - sw); }
  if (isPl) { s.rough = mix(mix(0.95, 0.85, fresh) - 0.06 * saturate(sky) + (det.z - 0.5) * 0.1, 0.6, sw); s.f0 = mix(0.025, 0.018, sw); s.vis = mix(vis * mix(1.0, i.c.w, 0.8), 1.0, sw); s.wrap = 0.05 * (1.0 - sw); s.ao = mix(0.25 + 0.75 * ao, 0.4 + 0.6 * ao, sw) * mix(saturate(0.97 + tc * 0.12 + cav * 0.25 - cr * 0.3), 1.0, sw); }
  if (dbg > 0.5 && dbg < 1.5) { s.albedo = vec3f(0.4); s.snow = 0.0; }
  if (dbg > 1.5 && dbg < 2.5) { return flOut(s.albedo, vec2f(0.0), ns, 0.8, FL_ROCK); }
  if (dbg > 2.5) { let ck = floor(q.xy * 10.0); return flOut(vec3f(0.15 + 0.5 * fract((ck.x + ck.y) * 0.5) * 2.0), vec2f(0.0), ns, 0.8, FL_ROCK); }
  var fill = 1.0;
  if (worn) {
    // shaded faces keep their form: more sky from above and from the bright side of the sky
    let kd = normalize(vec3f(L.x * 0.6 + V.x * 0.5, 0.75, L.z * 0.6 + V.z * 0.5));
    fill = 2.2 * rkU.k4.z * (0.5 + 1.0 * saturate(dot(ns, kd) * 0.5 + 0.5)) * max(0.4, 1.0 + select(1.1, 0.9, isPl) * dot(ns - ng, kd));
    g2 = vec2f(rkU.k4.w, 1.0);
  }
  f2 = vec2f(fill, 1.0);
  oN = ns; oR = s.rough; oC = select(FL_ROCK, FL_SNOW, sw > 0.5);
  }
  }
  return flOut(rkLight(s, i.pos.xy, f2, g2), staticVelocity(wp), oN, oR, oC);
}
`;
