export const NP = 120,
  NPY = 32,
  NF = 8,
  RATIO = 2,
  NV = NP * RATIO,
  NVY = NPY * RATIO,
  BR = 4;

export const HEAD = /* wgsl */ `
const NV = ${NV}; const NVY = ${NVY}; const NP = ${NP}; const NPY = ${NPY}; const BR = ${BR};
const NF = 8u; const NB = ${NV / BR}; const NBY = ${NVY / BR};
struct PU {
  org: vec4f,
  vox: vec4f,
  sun: vec4f,
  sunC: vec4f,
  prm: vec4f,
  prm2: vec4f,
  k0: vec4f,
  k1: vec4f,
  k2: vec4f,
  farS: vec4f,
  farK: vec4f,
  k3: vec4f,
  vp: mat4x4f,
  ivp: mat4x4f,
  k4: vec4f,
  k5: vec4f,
  sky: array<vec4f, 32>,
  k6: vec4f,
  k7: vec4f,
};
@in uniform U: PU;
fn vidx(c: vec3i) -> u32 { return u32((c.y * NV + c.z) * NV + c.x); }
fn gidx(c: vec2i) -> u32 { let q = clamp(c, vec2i(0), vec2i(NV - 1)); return u32(q.y * NV + q.x); }
fn pidx(c: vec3i) -> u32 { return u32((c.y * NP + c.z) * NP + c.x); }
fn bidx(c: vec3i) -> u32 { return u32((c.y * NB + c.z) * NB + c.x); }
fn inV(c: vec3i) -> bool { return all(c >= vec3i(0)) && all(c < vec3i(NV, NVY, NV)); }
fn inP(c: vec3i) -> bool { return all(c >= vec3i(0)) && all(c < vec3i(NP, NPY, NP)); }
fn vsz() -> vec3f { return vec3f(U.org.w, U.vox.x, U.org.w); }
fn toG(p: vec3f) -> vec3f { return (p - U.org.xyz) / vsz(); }
fn toW(g: vec3f) -> vec3f { return U.org.xyz + g * vsz(); }
fn packA(c: vec3f, k: u32) -> u32 { return (pack4x8unorm(vec4f(sqrt(sat3(c)), 0.0)) & 0xffffffu) | (k << 24u); }
fn unA(c: u32) -> vec3f { let v = unpack4x8unorm(c).rgb; return v * v; }
fn packN(n: vec3f, s: f32, f: u32) -> u32 {
  let e = octEnc(n) * 0.5 + 0.5; return (pack4x8unorm(vec4f(e, s, 0.0)) & 0xffffffu) | (f << 24u);
}
fn unN(c: u32) -> vec3f { return octDec(unpack4x8unorm(c).xy * 2.0 - 1.0); }
fn clean(c: vec3f) -> vec3f {
  let b = bitcast<vec3u>(c) & vec3u(0x7f800000u);
  return select(clamp(c, vec3f(0.0), vec3f(0.9)), vec3f(0.1), b == vec3u(0x7f800000u));
}
`;

export const GROUND =
  HEAD +
  /* wgsl */ `
@in ro terr: array<vec4f>; @in tex cC; @in texD cD; @in rw gnd: array<vec4f>;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= u32(NV) || id.y >= u32(NV)) { return; }
  let k = id.y * u32(NV) + id.x; let T0 = terr[k * 2u]; let T1 = terr[k * 2u + 1u];
  var h = T0.x; var a = T1.rgb; var veg = sat(T0.y);
  if (U.prm.z > 0.5) {
    let ss = i32(U.prm.w); var hs = 0.0; var cs = vec3f(0.0); var n = 0.0;
    for (var j = 0; j < ss; j++) { for (var i = 0; i < ss; i++) {
      let q = vec2i(id.xy) * ss + vec2i(i, j); let d = textureLoad(cD, q, 0);
      if (d > 0.0) {
        let c = textureLoad(cC, q, 0);
        if (c.a > 0.0) {
          hs += U.prm.x + (d - 0.5) * U.prm.y; cs += clean(c.rgb); n += 1.0;
        }
      }
      }
      }
    if (n > 0.0) {
      let gy = hs / n; let c = cs / n;
      if (abs(gy - h) < 5.0) { h = max(gy, h - 0.3); if (luma(c) > 0.01) { a = mix(c, a, 0.35 + 0.4 * T1.a);
        let bare = 1.0 - smoothstep(0.08, 0.3, (max(c.r, c.g) - c.b) / max(max(c.r, c.g), 0.01));
        veg *= 1.0 - bare; a = mix(a, c, bare);
      }
    }
    }
  }
  let wet = sat(-h * 2.0 + 0.3);
  let l = max(luma(a), 0.01);
  var g = a * clamp(U.k0.x, 0.5, 4.0);
  g = mix(g, g * vec3f(1.0 + U.k6.x, 1.0, 1.0 - U.k6.x), 1.0 - veg);
  g = max(mix(vec3f(luma(g)), g, U.prm2.x), vec3f(0.0));
  g = mix(g, luma(g) * vec3f(1.06, 1.0, 0.86), veg * 0.5);
  g *= U.prm2.yzw;
  g *= min(1.0, U.k6.y / max(luma(g), 1e-3));
  g = min(g, vec3f(0.8));
  g = mix(g, vec3f(0.02, 0.03, 0.04), wet);
  gnd[k * 2u] = vec4f(max(h, 0.0), 1.0, wet, l);
  gnd[k * 2u + 1u] = vec4f(g, veg);
}`;

export const SPLAT =
  HEAD +
  /* wgsl */ `
@in tex cC; @in tex cN; @in texD cD; @in ro gnd: array<vec4f>; @in rw vox: array<vec2u>;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let sz = textureDimensions(cD); if (any(id.xy >= sz)) { return; }
  let d = textureLoad(cD, vec2i(id.xy), 0); if (d <= 0.0) { return; }
  let c = textureLoad(cC, vec2i(id.xy), 0); if (c.a <= 0.0) { return; }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(sz);
  let w = U.ivp * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, d, 1.0); let p = w.xyz / w.w;
  var n = textureLoad(cN, vec2i(id.xy), 0).xyz; let f = U.prm.xyz;
  if (dot(n, n) < 0.5 || !(abs(n.x) < 2.0)) { n = -f; }
  n = normalize(n); if (dot(n, f) > 0.2) { n = -n; }
  let g0 = toG(p); let cc = vec2i(floor(g0.xz));
  if (any(cc < vec2i(0)) || any(cc >= vec2i(NV))) { return; }
  if (p.y < gnd[gidx(cc) * 2u].x + 0.04) { return; }
  var a = clean(c.rgb);
  if (luma(a) < 0.01) { a = vec3f(0.12); }
  a = max(mix(vec3f(luma(a)), a, U.k2.w), vec3f(0.0)) * U.k0.y;
  a = a / max(1.0, max(a.r, max(a.g, a.b)) / U.k4.w);
  let q = vec3i(floor(toG(p - n * vsz() * 0.45)));
  if (!inV(q)) { return; }
  let i = vidx(q);
  //
  let old = vox[i];
  if ((old.x >> 24u) == 255u && U.prm.w > 0.5) { return; }
  vox[i] = vec2u(packA(a, 255u), packN(n, 0.0, 0u));
}`;

export const MEDIA =
  HEAD +
  /* wgsl */ `
@in ro crw: array<vec4u>; @in ro low: array<vec2f>; @in ro gnd: array<vec4f>; @in rw vox: array<vec2u>;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= u32(NV) || id.y >= u32(NV)) { return; }
  let k = id.y * u32(NV) + id.x; let cr = crw[k]; let tau = bitcast<f32>(cr.z); let lw = low[k]; let gh = gnd[k * 2u].x;
  if (tau > 0.0) {
    let lo = bitcast<f32>(cr.x); let hi = bitcast<f32>(cr.y); let sig = tau / max(hi - lo, 0.5) * U.k1.w;
    let code = u32(clamp(sig * 60.0, 1.0, 250.0)); let a = unA(cr.w);
    let j0 = max(i32(floor((lo - U.org.y) * U.vox.z)), 0); let j1 = min(i32(floor((hi - U.org.y) * U.vox.z)), NVY - 1);
    for (var j = j0; j <= j1; j++) {
      let i = vidx(vec3i(i32(id.x), j, i32(id.y))); if (vox[i].x == 0u) { vox[i] = vec2u(packA(a, code), 0u); }
    }
  }
  if (lw.x > 0.0 && lw.y > 0.0) {
    let code = u32(clamp(lw.y * U.k1.w * 0.6 * 60.0, 1.0, 250.0));
    let j0 = max(i32(floor((gh - U.org.y) * U.vox.z)), 0);
    let j1 = min(i32(floor((gh + lw.x - U.org.y) * U.vox.z)), NVY - 1);
    for (var j = j0; j <= j1; j++) {
      let i = vidx(vec3i(i32(id.x), j, i32(id.y)));
      if (vox[i].x == 0u) {
        vox[i] = vec2u(packA(vec3f(0.06, 0.08, 0.04), code), 1u << 24u);
      }
    }
  }
}`;

export const BRICK =
  HEAD +
  /* wgsl */ `
@in ro vox: array<vec2u>; @in ro gnd: array<vec4f>; @in rw brk: array<u32>;
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let b = vec3i(id); if (any(b >= vec3i(NB, NBY, NB))) { return; }
  var o = 0u; let y0 = U.org.y + f32(b.y * BR) * U.vox.x;
  for (var z = 0; z < BR; z++) { for (var x = 0; x < BR; x++) {
    let c = b.xz * BR + vec2i(x, z);
    if (gnd[gidx(c) * 2u].x > y0 - U.vox.x) { o |= 1u; }
    for (var y = 0; y < BR; y++) {
      let v = vox[vidx(vec3i(c.x, b.y * BR + y, c.y))].x >> 24u; if (v == 255u) { o |= 3u; } else if (v > 0u) { o |= 5u; }
    }
  } }
  brk[bidx(b)] = o;
}`;

export const TRACE = /* wgsl */ `
@in ro vox: array<vec2u>; @in ro gnd: array<vec4f>; @in ro brk: array<u32>;
var<private> rs: u32;
fn rnd() -> f32 { rs = pcg(rs); return f32(rs >> 8u) / 16777216.0; }
struct Hit { t: f32, kind: u32, c: vec3i, tr: f32 };
fn gH(c: vec2i) -> f32 { return gnd[gidx(c) * 2u].x; }
fn gNrm(c: vec2i) -> vec3f {
  let e = U.org.w;
  return normalize(vec3f(gH(c - vec2i(1, 0)) - gH(c + vec2i(1, 0)), 2.0 * e, gH(c - vec2i(0, 1)) - gH(c + vec2i(0, 1))));
}

fn trace(o: vec3f, d: vec3f, tmax: f32, shadow: bool, skipLeaf: f32) -> Hit {
  var H: Hit; H.kind = 0u; H.tr = 1.0; H.t = tmax;
  let s = vsz(); let go = toG(o); let gd = d / s;
  let inv = 1.0 / select(gd, vec3f(1e-6), abs(gd) < vec3f(1e-6));
  let gl = length(gd); let stp = 0.7 / gl;
  var t = 0.0; let lim = i32(U.farK.z);
  let ext = vec3f(f32(NV), f32(NVY), f32(NV));
  for (var i = 0; i < lim; i++) {
    if (t >= tmax) { break; }
    let g = go + gd * t;
    if (any(g < vec3f(0.0)) || any(g >= ext)) { H.t = t; H.kind = select(0u, 9u, g.y < 0.0); break; }
    let c = vec3i(g);
    let b = c / BR; let bo = brk[bidx(b)];
    if (bo == 0u) {
      let e = (vec3f(b) + step(vec3f(0.0), gd)) * f32(BR);
      let tt = (e - g) * inv; t += max(min(tt.x, min(tt.y, tt.z)), 0.0) + 0.02 / gl; continue;
    }
    let y = o.y + d.y * t;
    let gh = gnd[u32(c.z * NV + c.x) * 2u].x;
    if (y < gh) {
      let tp = max(t - stp, 0.0); let yp = o.y + d.y * tp;
      H.t = tp + (t - tp) * sat((yp - gh) / max(yp - y, 1e-4)); H.kind = 1u; H.c = c; return H;
    }
    if (bo > 1u) {
      let v = vox[vidx(c)].x; let k = v >> 24u;
      if (k == 255u) { H.t = t; H.kind = 2u; H.c = c; return H; }
      if (k > 0u && t > skipLeaf) {
        let a = exp(-f32(k) / 60.0 * stp);
        if (shadow) { H.tr *= a; if (H.tr < 0.03) { return H; } }
        else if (rnd() > a) { H.t = t; H.kind = 3u; H.c = c; return H; }
      }
    }
    t += stp * (1.0 + max(f32(i) - 24.0, 0.0) * 0.03);
  }
  return H;
}
fn skyL(d: vec3f) -> f32 {
  let az = (atan2(d.z, d.x) / TAU + 0.5) * 8.0; let el = clamp(sqrt(sat(d.y)) * 4.0 - 0.5, 0.0, 3.0);
  let a0 = i32(floor(az - 0.5 + 8.0)) % 8; let a1 = (a0 + 1) % 8; let fa = fract(az - 0.5 + 8.0);
  let e0 = i32(el); let e1 = min(e0 + 1, 3); let fe = el - f32(e0);
  return mix(mix(U.sky[e0 * 8 + a0].x, U.sky[e0 * 8 + a1].x, fa), mix(U.sky[e1 * 8 + a0].x, U.sky[e1 * 8 + a1].x, fa), fe);
}
`;

export const TSM = /* wgsl */ `
@in texD tsm;
fn treeSun(p: vec3f) -> f32 {
  if (U.k5.w <= 0.0) { return 1.0; }
  let c = U.vp * vec4f(p, 1.0); let uv = c.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return 1.0; }
  let n = vec2f(textureDimensions(tsm)); let ip = vec2i(uv * n); var v = 0.0;
  let r = max(i32(U.k3.x), 1);
  for (var j = -2; j <= 2; j++) { for (var i = -2; i <= 2; i++) {
      let d = textureLoad(tsm, clamp(ip + vec2i(i, j) * r, vec2i(0), vec2i(n) - 1), 0);
      v += select(1.0, 0.0, d > c.z + U.k3.y);
    } }
  return mix(1.0, v / 25.0, U.k5.w);
}
`;

export const SUN_G =
  HEAD +
  TRACE.replace('@in ro gnd: array<vec4f>;', '@in rw gnd: array<vec4f>;') +
  TSM +
  /* wgsl */ `
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(i32(id.x), i32(id.y) + i32(U.vox.w)); if (c.x >= NV || c.y >= NV) { return; }
  let k = gidx(c) * 2u; let h = gnd[k].x; rs = k;
  let n = gNrm(c);
  let p = vec3f(U.org.x + (f32(c.x) + 0.5) * U.org.w, h + U.vox.x * 0.6, U.org.z + (f32(c.y) + 0.5) * U.org.w);
  let H = trace(p, U.sun.xyz, 400.0, true, select(0.0, 1e9, U.k5.w > 0.0));
  var v = select(H.tr, 0.0, H.kind == 1u || H.kind == 2u) * treeSun(p);
  let nl = max(dot(n, U.sun.xyz), 0.0);
  let r = mix(nl, sqrt(nl) * 0.85 + 0.1 * step(0.001, nl), U.k0.z);
  gnd[k].y = v * r; gnd[k].w = v;
}`;

export const SUN_V =
  HEAD +
  TRACE.replace('@in ro vox: array<vec2u>;', '@in rw vox: array<vec2u>;') +
  TSM +
  /* wgsl */ `
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c2 = vec2i(i32(id.x), i32(id.y) + i32(U.vox.w)); if (c2.x >= NV || c2.y >= NV) { return; }
  for (var j = 0; j < NVY; j++) {
    let c = vec3i(c2.x, j, c2.y); let i = vidx(c); let v = vox[i]; let k = v.x >> 24u;
    if (k == 0u) { continue; }
    rs = i; let p = toW(vec3f(c) + 0.5);
    if (k == 255u) {
      let n = unN(v.y); let nl = dot(n, U.sun.xyz); var s = 0.0;
      if (nl > 0.0) {
        var o = p + n * vsz() * 1.3;
        let q = vec3i(floor(toG(o)));
        if (inV(q) && (vox[vidx(q)].x >> 24u) == 255u) { o = p + (n + U.sun.xyz) * vsz() * 1.2; }
        let H = trace(o, U.sun.xyz, 400.0, true, select(0.0, 1e9, U.k5.w > 0.0));
        s = select(H.tr, 0.0, H.kind == 1u || H.kind == 2u) * nl * treeSun(o);
      }
      vox[i].y = packN(n, s, 0u);
    } else {
      if (((c.x ^ c.y ^ c.z) & 1) == 1) { continue; }
      let H = trace(p, U.sun.xyz, 120.0, true, 0.0);
      let s = select(H.tr, 0.0, H.kind == 1u || H.kind == 2u);
      vox[i].y = (v.y & 0xff000000u) | u32(sat(s) * 255.0) | 256u;
    }
  }
}`;

export const PLACE =
  HEAD +
  TRACE +
  /* wgsl */ `
@in rw pl: array<vec4f>;
fn solidAt(p: vec3f) -> bool {
  let c = vec3i(floor(toG(p)));
  if (p.y < gH(c.xz) + U.vox.x * 0.3) { return true; }
  if (!inV(c)) { return false; }
  return (vox[vidx(c)].x >> 24u) == 255u;
}
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id); if (!inP(c)) { return; }
  let ps = vsz() * ${RATIO}.0;
  var p = U.org.xyz + (vec3f(c) + 0.5) * ps;
  let gc = c.xz * ${RATIO};
  let gh = max(max(gH(gc), gH(gc + vec2i(1, 0))), max(gH(gc + vec2i(0, 1)), gH(gc + vec2i(1, 1))));
  let gl = min(min(gH(gc), gH(gc + vec2i(1, 0))), min(gH(gc + vec2i(0, 1)), gH(gc + vec2i(1, 1))));
  var cls = 1.0;
  let lift = max(0.12, U.vox.x * 0.6);
  if (p.y < gh + lift) {
    if (gl > p.y + ps.y * 1.0) { pl[pidx(c)] = vec4f(p, 0.0); return; }
    p.y = min(gh + lift, p.y + ps.y * 1.2);
    if (p.y < gH(vec2i(floor(toG(p).xz)))) { p.y = gH(vec2i(floor(toG(p).xz))) + lift; }
  }
  if (solidAt(p)) {
    var found = false;
    for (var i = 0; i < 14; i++) {
      var o = vec3f(0.0);
      switch i { case 0: { o.y = 1.0; } case 1: { o.x = 1.0; } case 2: { o.x = -1.0; } case 3: { o.z = 1.0; } case 4: { o.z = -1.0; } case 5: { o.y = -1.0; }
        default: { let m = i - 6; o = vec3f(f32(m & 1), f32((m >> 1) & 1), f32((m >> 2) & 1)) * 1.6 - 0.8; } }
      let q = p + o * ps * 0.6;
      if (!solidAt(q)) { p = q; found = true; break; }
    }
    if (!found) { pl[pidx(c)] = vec4f(p, 0.0); return; }
  }
  var near = p.y - gh < ps.y * 3.0;
  if (!near) {
    let b = vec3i(floor(toG(p))) / BR;
    for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let q = clamp(b + vec3i(x, y, z), vec3i(0), vec3i(NB - 1, NBY - 1, NB - 1));
      if (brk[bidx(q)] > 1u) { near = true; } } } }
  }
  if (!near) { cls = select(3.0, 2.0, ((c.x | c.y | c.z) & 1) == 0); }
  pl[pidx(c)] = vec4f(p, cls);
}`;

export const PATH =
  HEAD +
  TRACE +
  TSM +
  /* wgsl */ `
@in ro pl: array<vec4f>; @in rw acc: array<vec4f>; @in rw val: array<f32>; @in rw blk: array<vec2u>;
fn basis(n: vec3f) -> mat3x3f { let s = select(-1.0, 1.0, n.z >= 0.0); let a = -1.0 / (s + n.z); let b = n.x * n.y * a;
  return mat3x3f(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y), n);
}
fn cosDir(n: vec3f) -> vec3f {
  let u = rnd(); let ph = rnd() * TAU; let r = sqrt(u); return basis(n) * vec3f(r * cos(ph), r * sin(ph), sqrt(1.0 - u));
}

@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let pi = id.x + u32(U.vox.w); if (pi >= u32(NP * NP * NPY)) { return; }
  let P = pl[pi];
  if (P.w < 0.5 || P.w > 2.5) {
    val[pi] = 0.0; blk[pi] = vec2u(0u); for (var f = 0u; f < NF; f++) { acc[pi * NF + f] = vec4f(0.0); }
    return;
  }
  let c = vec3i(i32(pi) % NP, i32(pi) / (NP * NP), (i32(pi) / NP) % NP);
  rs = pcg(pi * 7919u + u32(U.farK.y));
  let N = select(i32(U.sun.w), i32(U.sun.w) / 2, P.w > 1.5);
  let nb = i32(U.sunC.w);
  let rot = f32((c.x & 3) + 4 * (c.z & 3)) * 0.618034 + f32(c.y & 1) * 0.31 + rnd() * 0.05;
  var A: array<vec4f, 8>;
  for (var f = 0; f < 8; f++) { A[f] = vec4f(0.0); }
  var Bk: array<vec2f, 6>; for (var f = 0; f < 6; f++) { Bk[f] = vec2f(0.0); }
  let reach = U.org.w * ${RATIO}.0 * 1.3;
  var back = 0.0; var open = 0.0; var upw = 0.0;
  let inLeaf = (vox[vidx(clamp(vec3i(floor(toG(P.xyz))), vec3i(0), vec3i(NV - 1, NVY - 1, NV - 1)))].x >> 24u) > 0u;
  let eps = vsz() * 0.8;
  for (var r = 0; r < N; r++) {
    let y = 1.0 - 2.0 * (f32(r) + 0.5) / f32(N); let rr = sqrt(max(1.0 - y * y, 0.0));
    let ph = f32(r) * 2.39996323 + rot * TAU;
    let d0 = vec3f(rr * cos(ph), y, rr * sin(ph));
    var nearHit = 0.0;
    var o = P.xyz; var d = d0; var thr = vec3f(1.0); var L = vec3f(0.0); var S = 0.0; var wgt = 1.0;
    let hw = max(d0.y + 0.3, 0.0); upw += hw;
    for (var b = 0; b < nb; b++) {
      let H = trace(o, d, select(60.0 + U.org.w * 60.0, 400.0, b == 0), false, select(0.0, U.org.w * 6.0, inLeaf && b == 0));
      if (H.kind == 0u || H.kind == 9u) {
        let tl = luma(thr);
        if (b == 0) { open += hw; }
        if (d.y > 0.0 && H.kind == 0u) {
          let hz = smoothstep(0.0, U.farS.w + 1e-3, d.y);
          S += tl * skyL(d) * hz + tl * U.farK.x * (1.0 - hz);
          L += thr * U.farS.rgb * (1.0 - hz) * select(wgt, U.k1.y, b == 0);
        } else { S += tl * U.farK.x; L += thr * U.farS.rgb * select(wgt, U.k1.y, b == 0); }
        break;
      }
      let hp = o + d * H.t;
      if (b == 0) {
        if (H.kind == 2u && H.t < reach) { nearHit = 1.0; }
        open += hw * select(smoothstep(0.3, 7.0, H.t), 0.7 + 0.3 * sat(H.t / 7.0), H.kind == 3u);
        if (H.kind == 2u) { wgt = mix(U.k4.y, U.k4.x, exp(-H.t / U.k4.z)); }
        else { wgt = mix(U.k1.y, U.k1.x, exp(-H.t / U.k1.z)); }
      }
      var alb: vec3f; var n: vec3f; var dl: f32;
      if (H.kind == 1u) {
        let k = gidx(H.c.xz) * 2u; let g0 = gnd[k]; alb = gnd[k + 1u].rgb; n = gNrm(H.c.xz); dl = g0.y;
        if (g0.z > 0.0) {
          let fr = 0.02 + 0.98 * pow(1.0 - sat(-d.y), 5.0);
          S += luma(thr) * g0.z * (U.k2.x * (0.4 + 2.5 * fr));
          L += thr * U.sunC.rgb * g0.z * U.k2.y * sat(dl * 2.0) * wgt;
        }
        o = vec3f(hp.x, g0.x, hp.z) + vec3f(0.0, eps.y * 0.7, 0.0);
      } else if (H.kind == 2u) {
        let v = vox[vidx(H.c)]; alb = unA(v.x); n = unN(v.y); dl = unpack4x8unorm(v.y).z;
        let dn = dot(n, d);
        if (b == 0 && dn > 0.3) { back += 1.0; }
        if (dn > 0.0) { if (dn > 0.3) { dl = 0.0; alb *= 0.5; } n = normalize(n - d * (dn + 0.2)); }
        o = hp - d * (U.org.w * 0.8) + n * eps * 0.5;
      } else {
        let v = vox[vidx(H.c)]; alb = min(unA(v.x) * U.k0.w, vec3f(0.6));
        var s = f32(v.y & 255u) / 255.0;
        if ((v.y & 256u) == 0u) {
          let w2 = vox[vidx(H.c ^ vec3i(1, 0, 0))];
          s = select(0.25, f32(w2.y & 255u) / 255.0, (w2.y & 256u) != 0u && (w2.x >> 24u) != 255u);
        }
        dl = s * 0.45; n = normalize(-d + vec3f(0.0, 0.8, 0.0)); o = hp - d * U.org.w;
      }
      let e = thr * alb * U.sunC.rgb * dl;
      L += e * wgt;
      thr *= alb;
      if (b == nb - 1) {
        let tl = U.k2.z / (1.0 - min(luma(alb), 0.7));
        S += luma(thr) * 0.25 * tl; L += thr * U.sunC.rgb * 0.3 * dl * tl * wgt;
        break;
      }
      d = cosDir(n);
    }
    let q = vec4f(L, S);
    let w = max(d0, vec3f(0.0)); let m = max(-d0, vec3f(0.0));
    Bk[0] += vec2f(nearHit, 1.0) * w.x * w.x; Bk[1] += vec2f(nearHit, 1.0) * m.x * m.x;
    Bk[2] += vec2f(nearHit, 1.0) * w.y * w.y; Bk[3] += vec2f(nearHit, 1.0) * m.y * m.y;
    Bk[4] += vec2f(nearHit, 1.0) * w.z * w.z; Bk[5] += vec2f(nearHit, 1.0) * m.z * m.z;
    A[0] += q * w.x; A[1] += q * m.x; A[2] += q * w.y; A[3] += q * m.y; A[4] += q * w.z; A[5] += q * m.z;
  }
  var fr: array<f32, 6>; for (var f = 0; f < 6; f++) { fr[f] = Bk[f].x / max(Bk[f].y, 1e-3); }
  blk[pi] = vec2u(pack4x8unorm(vec4f(fr[0], fr[1], fr[2], fr[3])), pack4x8unorm(vec4f(fr[4], fr[5], 0.0, 0.0)));
  let inside = back > f32(N) * 0.3;
  val[pi] = select(1.0, 0.0, inside);
  for (var f = 0u; f < 6u; f++) { acc[pi * NF + f] = select(A[f] * (4.0 / f32(N)), vec4f(0.0), inside); }
  var ex = 0.0;
  for (var k = 0; k < 3; k++) {
    let j = (vec2f(rnd(), rnd()) - 0.5) * 0.08;
    let H = trace(P.xyz, normalize(U.sun.xyz + vec3f(j.x, 0.0, j.y)), 300.0, true, select(select(0.0, 1.0, inLeaf), 1e9, U.k5.w > 0.0));
    ex += select(H.tr, 0.0, H.kind == 1u || H.kind == 2u) / 3.0;
  }
  ex *= treeSun(P.xyz);
  acc[pi * NF + 6u] = select(vec4f(0.0, 0.0, 0.0, open / max(upw, 1e-3)), vec4f(0.0), inside);
  acc[pi * NF + 7u] = select(vec4f(ex, 0.0, 0.0, 0.0), vec4f(0.0), inside);
}`;

export const MEND =
  HEAD +
  /* wgsl */ `
@in ro src: array<vec4f>; @in ro sv: array<f32>; @in ro blk: array<vec2u>; @in rw dst: array<vec4f>;
fn bf(i: u32, f: i32) -> f32 {
  let b = blk[i]; let a = unpack4x8unorm(b.x); let c = unpack4x8unorm(b.y);
  return select(c[max(f - 4, 0)], a[min(f, 3)], f < 4);
}
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id); if (!inP(c)) { return; } let i = pidx(c);
  for (var f = 0u; f < NF; f++) { dst[i * NF + f] = src[i * NF + f]; }
  if (sv[i] <= 0.0) { return; }
  for (var f = 0; f < 6; f++) {
    let k = smoothstep(0.35, 0.7, bf(i, f)); if (k <= 0.0) { continue; }
    let sg = select(1, -1, (f & 1) == 1);
    let o = vec3i(select(0, sg, f < 2), select(0, sg, f / 2 == 1), select(0, sg, f > 3));
    for (var s = 1; s <= 4; s++) {
      let q = c + o * s; if (!inP(q)) { break; } let j = pidx(q);
      if (sv[j] > 0.0 && bf(j, f) < 0.35) {
        dst[i * NF + u32(f)] = mix(src[i * NF + u32(f)], src[j * NF + u32(f)], k); break;
      }
    }
  }
}`;

export const FILL =
  HEAD +
  /* wgsl */ `
@in ro src: array<vec4f>; @in ro sv: array<f32>; @in rw dst: array<vec4f>; @in rw dv: array<f32>;
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id); if (!inP(c)) { return; } let i = pidx(c);
  if (sv[i] > 0.0) { dv[i] = sv[i]; for (var f = 0u; f < NF; f++) { dst[i * NF + f] = src[i * NF + f]; } return; }
  let st = i32(U.prm.x); var w = 0.0; var A: array<vec4f, 8>;
  for (var f = 0; f < 8; f++) { A[f] = vec4f(0.0); }
  for (var k = 0; k < 6; k++) {
    let sg = select(st, -st, (k & 1) == 1);
    let o = vec3i(select(0, sg, k < 2), select(0, sg, k / 2 == 1), select(0, sg, k > 3));
    let q = c + o; if (!inP(q)) { continue; } let j = pidx(q);
    if (sv[j] > 0.0) {
      let ww = select(1.0, 2.0, k == 2); w += ww; for (var f = 0u; f < NF; f++) { A[f] += src[j * NF + f] * ww; }
    }
  }
  dv[i] = select(0.0, 0.5, w > 0.0);
  for (var f = 0u; f < NF; f++) { dst[i * NF + f] = A[f] / max(w, 1e-4); }
}`;

export const BLUR =
  HEAD +
  /* wgsl */ `
@in ro src: array<vec4f>;
@in ro sv: array<f32>;
@in rw dst: array<vec4f>;
@in ro vox: array<vec2u>;
@in ro gnd: array<vec4f>;
fn blocked(c: vec3i) -> bool {
  let b = c * ${RATIO};
  for (var k = 0; k < 8; k++) {
    let q = b + vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1); if ((vox[vidx(q)].x >> 24u) == 255u) { return true; }
  }
  return false;
}
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id); if (!inP(c)) { return; } let i = pidx(c);
  let ax = vec3i(U.prm.xyz); var A: array<vec4f, 8>; var w = 1.0;
  for (var f = 0u; f < NF; f++) { A[f] = src[i * NF + f]; }
  let me = sv[i];
  for (var s = -1; s <= 1; s += 2) {
    for (var k = 1; k <= 2; k++) {
      let q = c + ax * (s * k); if (!inP(q)) { break; } let j = pidx(q);
      if (me > 0.75 && sv[j] < 0.75) { break; }
      if (sv[j] <= 0.0) { break; }
      if (blocked(q)) { break; }
      let ww = select(0.35, 0.7, k == 1) * U.prm.w; w += ww;
      for (var f = 0u; f < NF; f++) { A[f] += src[j * NF + f] * ww; }
    }
  }
  for (var f = 0u; f < NF; f++) { dst[i * NF + f] = A[f] / w; }
}`;

export const BMAX = 6;
export const HMAX = 2.5;

export const RES = /* wgsl */ `
struct RU {
  sun: vec4f,
  top: vec4f,
  side: vec4f,
  sw: vec4f,
  sw2: vec4f,
  x: vec4f,
  x2: vec4f,
  x3: vec4f,
  x4: vec4f,
};
@in uniform Q: RU;
fn satC(c: vec3f, s: f32) -> vec3f { let l = luma(c); return max(mix(vec3f(l), c, s), vec3f(0.0)); }
fn sunOf(c: vec3f) -> vec3f { return satC(c * Q.sun.rgb, Q.sun.w); }
fn skyOf(v: f32, up: f32) -> vec3f { return mix(Q.side.rgb, Q.top.rgb, up) * v; }
fn encI(v: vec3f) -> vec3f { return sqrt(clamp(v / ${BMAX}.0, vec3f(0.0), vec3f(1.0))); }
fn enc1(v: f32) -> f32 { return sqrt(clamp(v / ${BMAX}.0, 0.0, 1.0)); }
fn deepK(o: f32) -> f32 { return pow(clamp(o / 0.8, 0.1, 1.0), Q.side.w); }
fn recv(up: vec4f, side: vec4f, r: f32) -> vec4f {
  return vec4f(mix(up.rgb, side.rgb, r), mix(up.a, side.a, r * Q.x2.x));
}
fn lean(S: vec3f, vis: f32) -> vec3f { return max(S - Q.x4.rgb * vis, S * 0.3); }
`;

export const PACK =
  HEAD +
  RES +
  /* wgsl */ `
@in ro src: array<vec4f>; @in ro sv: array<f32>; @in ro gnd: array<vec4f>; @in rw cmp: array<vec4f>;
@out tex3 o0: rgba8unorm; @out tex3 o1: rgba8unorm; @out tex oS: rgba8unorm;
fn face(i: u32, f: u32, ok: bool) -> vec4f { return select(vec4f(0.0, 0.0, 0.0, 0.3), src[i * NF + f], ok); }
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id); if (!inP(c)) { return; } let i = pidx(c);
  let at = vec2i(Q.x.xy) + c.xz; let ok = sv[i] > 0.0;
  let x6 = select(vec4f(0.0, 0.0, 0.0, 0.5), src[i * NF + 6u], ok);
  let gk = gidx(c.xz * 2) * 2u; let hy = U.org.y + (f32(c.y) + 0.5) * U.vox.x * 2.0 - gnd[gk].x;
  let low = sat(1.3 - (hy - U.vox.x * 2.0) / 1.5);
  let dk = deepK(x6.a); let db = mix(1.0, dk, Q.x2.w);
  var F: array<vec4f, 6>;
  for (var f = 0u; f < 6u; f++) { F[f] = face(i, f, ok); }
  let side = (F[0] + F[1] + F[4] + F[5]) * 0.25;
  let sk = skyOf(1.0, 0.0) * dk;
  let e0 = sunOf(F[0].rgb) * db + sk * F[0].a; let e1 = sunOf(F[1].rgb) * db + sk * F[1].a;
  let e4 = sunOf(F[4].rgb) * db + sk * F[4].a; let e5 = sunOf(F[5].rgb) * db + sk * F[5].a;
  let S = (e0 + e1 + e4 + e5) * 0.25;
  let vis = sat(F[2].a);
  let D = lean(S, vis); let dl = max(luma(D), 1e-4);
  let h = clamp(vec2f(luma(e0) - luma(e1), luma(e4) - luma(e5)) * 0.5 / dl * Q.x3.w, vec2f(-${HMAX}), vec2f(${HMAX}));
  let R = recv(F[2], side, Q.x2.z * low);
  let U3 = sunOf(R.rgb) * db + skyOf(R.a, 1.0) * dk;
  let ul = luma(U3);
  let cs = D / dl; let ck = Q.x3.rgb; let cu = U3 / max(ul, 1e-4); let dd = ck - cs;
  let t = sat(dot(cu - cs, dd) / max(dot(dd, dd), 1e-4));
  textureStore(o0, vec3i(at, c.y), vec4f(encI(S * Q.top.w), enc1(ul * Q.top.w)));
  textureStore(o1, vec3i(at, c.y), vec4f(h / ${HMAX} * 0.5 + 0.5, t, vis));
  cmp[i * 2u] = vec4f(S, ul); cmp[i * 2u + 1u] = vec4f(h, t, vis);
  let row = clamp(i32(floor((gnd[gk].x + 0.25 + U.vox.x * 1.6 - U.org.y) / (U.vox.x * 2.0))), 0, NPY - 1);
  if (c.y == row) {
    let k = Q.sw.w;
    let sb = sunOf(mix(F[2].rgb, side.rgb, k)); let s2 = skyOf(mix(F[2].a, side.a, k * Q.x2.x), 1.0 - k);
    let fb = Q.sw2.y / (1.0 + luma(sb) * 3.0);
    let o = (mix(sb, luma(sb) * Q.sw.rgb, fb) * db + mix(s2, luma(s2) * Q.sw.rgb, Q.sw2.z) * dk) * Q.sw2.x;
    textureStore(oS, at, vec4f(encI(o * Q.top.w), sat((gnd[gk].x - U.org.y) / (U.vox.x * f32(NVY)))));
  }
}`;
