import { coverWGSL } from './cover.js';

export const shader = (C) => /*wgsl*/ `
struct ScU { a: vec4f, b: vec4f, c: vec4f, eye: vec4f, d: vec4f };
@group(1) @binding(0) var<uniform> scU: ScU;
@group(1) @binding(1) var<storage, read> scI: array<vec4f>;
@group(1) @binding(2) var<storage, read> scM: array<vec4f>;
@group(1) @binding(3) var scT0: texture_2d<f32>;
@group(1) @binding(4) var scT1: texture_2d<f32>;
@group(1) @binding(5) var scR: texture_2d<f32>;
@group(1) @binding(6) var scS: sampler;

const SC_NV = ${C.nv}u;
const SC_TAU = 6.2831853;
const SC_MS = ${C.nv + 3}u;

fn scToL(v: vec2f, cs: vec2f) -> vec2f { return vec2f(cs.x * v.x + cs.y * v.y, -cs.y * v.x + cs.x * v.y); }
fn scToW(v: vec2f, cs: vec2f) -> vec2f { return vec2f(cs.x * v.x - cs.y * v.y, cs.y * v.x + cs.x * v.y); }

struct ScPick { i0: u32, i1: u32, w: f32 };
fn scRing(r: u32) -> vec3f {
  if (r == 0u) { return vec3f(${C.rings[0]}); }
  if (r == 1u) { return vec3f(${C.rings[1]}); }
  if (r == 2u) { return vec3f(${C.rings[2]}); }
  return vec3f(${C.rings[3]});
}
fn scInRing(r: u32, az: f32) -> ScPick {
  let R = scRing(r); let n = R.y;
  let f = fract(az / SC_TAU + 1.0) * n; let i = floor(f);
  var p: ScPick; p.i0 = u32(R.x) + u32(i) % u32(n); p.i1 = u32(R.x) + (u32(i) + 1u) % u32(n); p.w = f - i; return p;
}
fn scPick(d: vec3f, jit: f32) -> ScPick {
  let el = asin(clamp(d.y, -1.0, 1.0)); let az = atan2(d.z, d.x);
  var r = 0u;
  for (var k = 0u; k < 3u; k++) { if (el > scRing(k + 1u).z) { r = k + 1u; } }
  if (r == 3u) { return ScPick(u32(scRing(3u).x), u32(scRing(3u).x), 0.0); }
  let e0 = scRing(r).z; let e1 = scRing(r + 1u).z;
  let t = clamp((el - e0) / (e1 - e0), 0.0, 1.0);
  let a = scInRing(r, az);
  let h = smoothstep(0.42, 0.58, t);
  if (h <= 0.0) { var p = a; p.w = smoothstep(0.42, 0.58, a.w); return p; }
  let b = scInRing(r + 1u, az);
  if (h >= 1.0) { var p = b; p.w = smoothstep(0.42, 0.58, b.w); return p; }
  return ScPick(select(a.i0, a.i1, a.w > 0.5), select(b.i0, b.i1, b.w > 0.5), h);
}

fn scHalfH(M: vec4f, el: f32) -> f32 { return M.y * abs(sin(el)) + M.z * cos(el); }
fn scUV(mb: u32, vi: u32, M: vec4f, q: vec3f) -> vec2f {
  let V = scM[mb + 3u + vi];
  let ce = cos(V.w); let se = sin(V.w); let ca = cos(V.z); let sa = sin(V.z);
  let d = vec3f(ca * ce, se, sa * ce); let r = vec3f(sa, 0.0, -ca); let u = cross(d, r);
  let hh = M.y * abs(se) + M.z * ce;
  return vec2f(dot(q, r) / M.y * 0.5 + 0.5, 0.5 - dot(q, u) / hh * 0.5);
}

struct ScVO {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec4f,
  @location(1) @interpolate(flat) cell: vec4f,
  @location(2) @interpolate(flat) k: vec4f,
  @location(3) @interpolate(flat) sun: vec4f,
  @location(4) @interpolate(flat) tint: vec4f,
  @location(5) @interpolate(flat) amb: vec4f,
  @location(6) p: vec3f,
  @location(7) q: vec3f,
  @location(8) lit: vec3f,
  @location(9) lit2: vec4f,
};
struct ScV { o: ScVO, sp: vec3f, ap: vec3f, an: vec3f, root: vec3f, pull: f32, wk: f32, wph: f32, dead: bool };

fn scCorner(i: u32) -> vec2f {
  var c = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
  return c[i];
}
fn scHash(x: vec2f) -> f32 { return fract(sin(dot(x, vec2f(12.9898, 78.233))) * 43758.5453); }
fn scNoise(x: vec2f) -> f32 { let i = floor(x); let f = x - i; let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(scHash(i), scHash(i + vec2f(1, 0)), u.x), mix(scHash(i + vec2f(0, 1)), scHash(i + vec2f(1, 1)), u.x), u.y);
}

fn scWind(root: vec3f, t: f32, ph: f32) -> vec2f {
  let gw = gWind().xz; let sp = length(gw);
  if (sp < 0.01) { return vec2f(0.0); }
  let d = gw / sp; let s = vec2f(-d.y, d.x);
  let along = dot(root.xz, d) - t * sp * 0.8; let across = dot(root.xz, s);
  let eddy = scNoise(vec2f(along / 5.0, across / 3.5)) * 0.65 + scNoise(vec2f(along / 1.7 + 9.0, across / 1.5)) * 0.35;
  let gust = ${C.gust ? 'gGust(root.xz, t)' : '1.0'} * (0.3 + 1.4 * eddy);
  let f = 5.0 + 4.0 * ph;
  let osc = sin(t * f + ph * 50.0 + 2.0 * sin(t * 1.1 + ph * 20.0)) * 0.6 + sin(t * f * 1.61 + ph * 13.0) * 0.4;
  let k = min(sp / 5.5, 1.8);
  return (d * (gust * 0.8 + osc * (0.2 + 0.4 * gust)) + s * (sin(t * f * 0.77 + ph * 31.0) * 0.3 * gust)) * k;
}

struct ScG { w: vec3f, q: vec3f, c: vec3f, dl: vec3f, mb: u32, M: vec4f, N: vec4f };
fn scGeom(A: vec4f, B: vec4f, D: vec4f, dirW: vec3f, cn: vec2f, isDir: bool) -> ScG {
  var g: ScG; g.mb = u32(B.w) * SC_MS; g.M = scM[g.mb]; g.N = scM[g.mb + 1u];
  let sc = vec3f(A.w, B.z, A.w);
  g.c = A.xyz + vec3f(0.0, g.M.x * B.z, 0.0);
  var dw = dirW; if (!isDir) { dw = normalize(dirW - g.c); }
  let l2 = scToL(dw.xz, B.xy);
  let dl = normalize(vec3f(l2.x, dw.y, l2.y) / sc);
  g.dl = dl;
  let el = asin(clamp(dl.y, -0.2, 1.0)); let az = atan2(dl.z, dl.x);
  let ce = cos(el); let se = sin(el); let ca = cos(az); let sa = sin(az);
  let d = vec3f(ca * ce, se, sa * ce); let r = vec3f(sa, 0.0, -ca); let u = cross(d, r);
  let hh = scHalfH(g.M, el);
  g.q = r * (cn.x * g.M.y) + u * (cn.y * hh);
  let o = g.q * sc; let o2 = scToW(o.xz, B.xy);
  g.w = g.c + vec3f(o2.x, o.y + dot(D.xy, o2), o2.y);
  return g;
}

${coverWGSL(C.map)}

fn scImp(vi: u32, ii: u32) -> ScV {
  var r: ScV; var o: ScVO;
  let A = scI[ii * 4u]; let B = scI[ii * 4u + 1u]; let C = scI[ii * 4u + 2u]; let D = scI[ii * 4u + 3u];
  let mb = u32(B.w) * SC_MS; let M = scM[mb]; let N = scM[mb + 1u]; let K = scM[mb + 2u];
  let VP = gViewProj();
  let c0 = A.xyz + vec3f(0.0, M.x * B.z, 0.0);
  let rad = max(M.y * A.w, M.z * B.z) * 1.2;
  let cc = VP * vec4f(c0, 1.0);
  let px = length(vec3f(VP[0].x, VP[1].x, VP[2].x)); let py = length(vec3f(VP[0].y, VP[1].y, VP[2].y));
  r.dead = cc.w < -rad || abs(cc.x) > cc.w + rad * px || abs(cc.y) > cc.w + rad * py;
  let de = max(distance(scU.eye.xyz, c0), 0.5);
  let cam = gCam();
  let g = scGeom(A, B, D, cam, scCorner(vi), false);
  let pk = scPick(g.dl, C.w);
  let v0 = scM[mb + 3u + pk.i0]; let v1 = scM[mb + 3u + pk.i1];
  o.uv = vec4f(scUV(mb, pk.i0, M, g.q), scUV(mb, pk.i1, M, g.q));
  o.cell = vec4f(v0.xy, v1.xy);

  let hgt = max(g.w.y - A.y - dot(D.xy, g.w.xz - A.xz), 0.0);
  r.wk = D.z * (1.0 - smoothstep(60.0, 120.0, de)) * hgt * hgt / max(N.x * B.z, 0.2);
  r.wph = C.w; r.root = A.xyz;
  o.p = g.w; o.q = g.w;
  let toC = cam - g.w; let dist = length(toC);
  let own = mix(N.y * A.w, N.x * B.z * 0.5, abs(toC.y / dist));
  r.pull = min(min(own * scU.c.z * K.z * 1.6, own), dist * 0.5);

  let L = gSunDir(); let V = normalize(cam - g.c);
  let lh = max(length(L.xz), 0.05);
  let rw = N.y * A.w; let top = A.y + N.x * B.z;
  let tex = min(rw * 1.3 / lh, max(top - g.c.y, 0.0) / max(L.y, 0.1) + 0.3);
  r.sp = g.c + L * (tex + 0.4) + vec3f(0.0, 0.15, 0.0);
  let ll = scToL(L.xz / lh, B.xy);
  let ek = clamp(0.75 + 0.25 * L.y / 0.669, 0.8, 1.2);
  let back = pow(max(-dot(V, L), 0.0), 3.0) + 0.6 * vk_cvPhase(V);
  o.k = vec4f(pk.w, N.z, M.w, 1.0);
  o.sun = vec4f(ll, ek * mix(1.0, saturate(vk_cvFetch(r.sp).sun * 1.15), 0.6), back * N.w * scU.a.y); o.amb.w = K.y;
  let off = (g.w - g.c) / max(vec3f(rw, N.x * B.z * 0.5, rw), vec3f(0.2));
  let flank = saturate(0.5 + 0.75 * dot(off, L) + 0.2 * off.y);
  let low = saturate(0.5 + 0.6 * off.y);
  o.lit = vec3f(max(mix(1.0, 0.3 + 1.9 * smoothstep(0.1, 0.9, flank), vk_cvDepth()), 0.0), max(mix(1.0, 0.4 + 1.05 * low, vk_cvDepth()), 0.0), 0.0);
  o.tint = vec4f(C.rgb * (scU.a.x * K.x), 1.0);
  r.ap = g.c + vec3f(0.0, N.x * B.z * 0.5 + 0.3, 0.0); r.an = normalize(vec3f(V.x, 1.5, V.z));
  r.o = o;
  return r;
}
${
  C.only === 'cover'
    ? `// Cover on its own: only the varyings it reads.
struct CvVO {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec4f,
  @location(1) @interpolate(flat) cell: vec4f,
  @location(2) amb: vec4f,
  @location(3) p: vec3f,
  @location(4) q: vec3f,
  @location(5) lit: vec3f,
  @location(6) lit2: vec3f,
};
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) inst: u32) -> CvVO {
  var o: CvVO;
  let r = cvVert(vi, cvV[inst]);
  if (r.dead) { o.pos = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
  o.p = r.o.p; o.q = r.o.q;
  let wk = r.wk * scU.a.w;
  if (wk > 0.0005) {
    for (var i = 0; i < 2; i++) {
      let a = scWind(r.root, select(gTime(), gPrevTime(), i == 1), r.wph) * wk;
      let d = vec3f(a.x, -0.3 * length(a), a.y);
      if (i == 0) { o.p += d; } else { o.q += d; }
    }
  }
  var clip = gViewProj() * vec4f(o.p, 1.0);
  let cp = gPullClip(o.p, r.pull);
  clip.z = cp.z / cp.w * clip.w;
  o.pos = clip;
  o.uv = r.o.uv; o.cell = r.o.cell; o.lit = r.o.lit; o.lit2 = r.o.lit2.rgb;
  o.amb = vec4f(gAmbient(r.ap, r.an) * scU.b.x, ${C.vis}(r.sp));
  return o;
}
@fragment fn fs(c: CvVO) -> GOut {
  var i: ScVO; i.uv = c.uv; i.cell = c.cell; i.lit = c.lit; i.lit2 = vec4f(c.lit2, c.amb.w);
  let gx = dpdx(c.uv.xy); let gy = dpdy(c.uv.xy);
  let f = cvFrag(i, gx, gy);
  if (f.cov < 0.03) { discard; }
  let E = gSunE() * c.amb.w;
  let direct = f.alb * E * (f.dif * f.sh) + f.alb * vec3f(1.0, 1.0, 0.3) * E * (c.uv.w * f.sh * 0.6);
  let amb = f.alb * c.amb.rgb * f.sh;
  var col = direct + amb;
  let dl = dot(direct, vec3f(0.3, 0.6, 0.1)); let al = dot(amb, vec3f(0.3, 0.6, 0.1));
  if (scU.c.y > 0.5) { col = vec3f(f.sh); if (scU.c.y > 1.5 && scU.c.y < 2.5) { col = vec3f(c.amb.w); } }
  return gOutAL(col, f.cov, c.p, c.q, dl / max(dl + al, 1e-5));
}
`
    : `@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) inst: u32) -> ScVO {
  let e = cvV[inst];
  var r: ScV;
  ${C.only === 'imp' ? 'r = scImp(vi, e & 0xffffffu);' : 'if ((e >> 24u) != 255u) { r = cvVert(vi, e); } else { r = scImp(vi, e & 0xffffffu); }'}
  var o = r.o;
  if (r.dead) { o.pos = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
  let wk = r.wk * scU.a.w;
  if (wk > 0.0005) {
    for (var i = 0; i < 2; i++) {
      let a = scWind(r.root, select(gTime(), gPrevTime(), i == 1), r.wph) * wk;
      let d = vec3f(a.x, -0.3 * length(a), a.y);
      if (i == 0) { o.p += d; } else { o.q += d; }
    }
  }
  let VP = gViewProj();
  var clip = VP * vec4f(o.p, 1.0);
  let cp = gPullClip(o.p, r.pull);
  clip.z = cp.z / cp.w * clip.w;
  o.pos = clip;
  o.k.w = ${C.vis}(r.sp); o.lit2.w = o.k.w;
  if (o.k.y < 0.0) { o.amb = vec4f(gAmbient(r.ap, r.an) * scU.b.x, o.amb.w); } else { o.amb = vec4f(gCanopy(r.ap, r.an) * scU.b.x, o.amb.w); }
  return o;
}

struct ScTex { a: vec4f, b: vec2f };
fn scTap(uv: vec2f, cell: vec2f, res: f32, gx: vec2f, gy: vec2f) -> ScTex {
  let inv = 1.0 / scU.b.zw;
  let e = 0.5 / res;
  let t = (cell + clamp(uv, vec2f(e), vec2f(1.0 - e)) * res) * inv;
  let s = res * inv;
  var r: ScTex;
  r.a = textureSampleGrad(scT0, scS, t, gx * s, gy * s);
  r.b = textureSampleGrad(scT1, scS, t, gx * s, gy * s).xy;
  let inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  r.a.w *= inside;
  return r;
}

@fragment fn fs(i: ScVO) -> GOut {
  let res = i.k.y;
  var gx = dpdx(i.uv.xy); var gy = dpdy(i.uv.xy);
  var direct = vec3f(0.0); var amb = vec3f(0.0); var cov = 1.0; var dbg = vec3f(0.0);
  let E = gSunE() * i.lit2.w;
  if (${C.only === 'imp' ? 'false' : 'res < 0.0'}) {
    let f = cvFrag(i, gx, gy);
    cov = f.cov;
    direct = f.alb * E * (f.dif * f.sh) + f.alb * vec3f(1.0, 1.0, 0.3) * E * (i.uv.w * f.sh * 0.6);
    amb = f.alb * i.amb.rgb * f.sh;
    dbg = vec3f(f.sh);
  } else {
    let fp = max(length(gx), length(gy)) * res;
    let lim = min(1.0, res / 8.0 / max(fp, 1e-4)) * 0.8;
    gx *= lim; gy *= lim;
    var t = scTap(i.uv.xy, i.cell.xy, res, gx, gy);
    if (i.k.x > 0.01) {
      let u = scTap(i.uv.zw, i.cell.zw, res, gx, gy);
      let w = i.k.x;
      let wa = t.a.w * (1.0 - w); let wb = u.a.w * w; let ws = max(wa + wb, 1e-4);
      let m = wb / ws;
      t.a = vec4f(mix(t.a.xyz, u.a.xyz, m), max(wa + wb, max(t.a.w * (1.0 - w), u.a.w * w) * 1.3));
      t.b = mix(t.b, u.b, m);
    }
    let boost = 1.0 + clamp(log2(max(fp, 1.0)), 0.0, 4.0) * scU.d.x;
    cov = clamp((t.a.w * boost - 0.4) * 2.6 + 0.5, 0.0, 1.0) * i.tint.w;
    let sky = t.a.x * t.a.x * 1.5;
    let mean = t.a.z * t.a.z * 1.5;
    let cs = (t.b - 0.5) * 1.6;
    var sun = max(mean + dot(cs, i.sun.xy) * 0.55, 0.0);
    let alb = textureSampleLevel(scR, scS, vec2f(t.a.y * (63.0 / 64.0) + 0.5 / 64.0, (i.k.z + 0.5) / 8.0), 0.0).rgb * i.tint.rgb;
    let ref_ = i.amb.w;
    sun = max(ref_ + (sun - ref_) * scU.b.y, 0.0);
    sun = mix(ref_ * 1.3, sun, scU.a.z);
    let sk = mix(0.6, sky, min(scU.a.z, 1.0));
    sun = mix(sun, ref_ * 2.0 * smoothstep(0.1, 1.9, sun / max(ref_, 0.02)), 0.800) * i.lit.x;
    direct = alb * E * (sun * i.sun.z) + alb * vec3f(1.1, 1.15, 0.3) * E * (i.sun.w * (0.3 + mean * 2.0));
    amb = alb * i.amb.rgb * vk_cvAmb(vk_cvDeep(sk, 0.500), alb * 1.5) * i.lit.y;
    dbg = vec3f(sun); if (scU.c.y > 2.5) { dbg = vec3f(sky); }
  }
  if (cov < 0.03) { discard; }
  var col = direct + amb;
  let dl = dot(direct, vec3f(0.3, 0.6, 0.1)); let al = dot(amb, vec3f(0.3, 0.6, 0.1));
  if (scU.c.y > 0.5) { col = dbg; if (scU.c.y > 1.5 && scU.c.y < 2.5) { col = vec3f(i.k.w); } }
  return gOutAL(col, cov, i.p, i.q, dl / max(dl + al, 1e-5));
}

struct ScSO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) cell: vec3f };
@vertex fn vsShadow(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> ScSO {
  var o: ScSO; o.pos = vec4f(2.0, 2.0, 2.0, 1.0);
  let A = scI[ii * 4u]; let B = scI[ii * 4u + 1u]; let D = scI[ii * 4u + 3u];
  let cc = gShadowClip(A.xyz);
  let ce = gShadowClip(A.xyz + vec3f(3.0, 3.0, 3.0)); let cf = gShadowClip(A.xyz + vec3f(-3.0, 3.0, 3.0));
  let mg = 1.0 + max(length(ce.xy - cc.xy), length(cf.xy - cc.xy));
  if (abs(cc.x) > mg || abs(cc.y) > mg) { return o; }
  let g = scGeom(A, B, D, gSunDir(), scCorner(vi), true);
  let grow = select(1.12, 1.0, abs(g.M.w - 3.0) < 0.5);
  let pk = scPick(g.dl, 0.0);
  let v = select(pk.i0, pk.i1, pk.w > 0.5);
  o.uv = scUV(g.mb, v, g.M, g.q);
  o.cell = vec3f(scM[g.mb + 3u + v].xy, g.N.z);
  o.pos = gShadowClip(g.c + (g.w - g.c) * grow - gSunDir() * 0.1);
  return o;
}
@fragment fn fsShadow(i: ScSO) {
  if (any(i.uv < vec2f(0.0)) || any(i.uv > vec2f(1.0))) { discard; }
  let t = (i.cell.xy + i.uv * i.cell.z) / scU.b.zw;
  if (textureSampleLevel(scT0, scS, t, 1.5).w < 0.3) { discard; }
}
`
}`;
