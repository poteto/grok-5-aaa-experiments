//
export const SEG = 14,
  NFIG = 4,
  NRAIL = 24;
export const U_FIG = 48,
  U_SEG = U_FIG + 4,
  U_RAIL = U_SEG + NFIG * SEG * 2,
  U_TAB = U_RAIL + NRAIL * 2,
  NTAB = 32,
  NV = U_TAB + NTAB;
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//

export const CODE = /* wgsl */ `
struct SmU { v: array<vec4f, ${NV}> }
@group(1) @binding(0) var<uniform> smU: SmU;
@group(1) @binding(1) var smE: texture_2d<f32>;
@group(1) @binding(2) var smS: sampler;
@group(1) @binding(3) var smLit: texture_2d<f32>;
@group(1) @binding(4) var smSh: texture_2d<f32>;
@group(1) @binding(5) var smOut: texture_storage_2d<rgba16float, write>;
@group(1) @binding(6) var<storage, read> smOwn: array<u32>;
const PI = 3.14159265;
const PAD = 0.06;
fn V(i: i32) -> vec4f { return smU.v[i]; }
fn Y(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn sat(c: vec3f, s: f32) -> vec3f { let l = Y(c); return max(l + (c - l) * s, vec3f(0)); }
fn hold(c: vec3f, kn: f32, room: f32) -> vec3f { let y = Y(c); if (y <= kn) { return c; } let x = y - kn; return c * ((kn + x / (1.0 + x / room)) / y); }
fn h1(n: f32) -> f32 { var q = fract(vec3f(n, n * 1.37, 3.1) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn h2(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn vn(p: vec2f) -> f32 { let i = floor(p); let f = p - i; let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2f(1, 0)), u.x), mix(h2(i + vec2f(0, 1)), h2(i + vec2f(1, 1)), u.x), u.y); }

//            
fn vg(p: vec2f) -> vec2f { let i = floor(p); let f = p - i; let u = f * f * (3.0 - 2.0 * f); let du = 6.0 * f * (1.0 - f);
  let a = h2(i); let b = h2(i + vec2f(1, 0)); let c = h2(i + vec2f(0, 1)); let d = h2(i + vec2f(1, 1));
  return du * (vec2f(b - a, c - a) + (a - b - c + d) * u.yx); }

fn owned(inst: u32, part: u32) -> u32 {
  if (inst == 0u || part == 0u || inst > smOwn[0]) { return 0u; }
  let b = 1u + (inst - 1u) * 3u; let first = smOwn[b]; let n = smOwn[b + 1u];
  if (n == 0u || part < first || part >= first + n) { return 0u; }
  return smOwn[smOwn[b + 2u] + part - first];
}
//                                                           
fn prof(x: f32) -> vec3f {
  let H = V(14);
  if (x <= H.w) { return V(${U_TAB}).xyz; }
  let f = clamp((x - H.w) / (H.z - H.w), 0.0, 1.0) * ${NTAB - 1}.0; let i = min(i32(f), ${NTAB - 2});
  return mix(V(${U_TAB} + i).xyz, V(${U_TAB} + i + 1).xyz, f - f32(i));
}

//                        
//                                                                      
fn frameOf(R: vec3f) -> vec2f {
  let a = asin(clamp(dot(R, V(1).xyz), -1.0, 1.0));
  let b = atan2(dot(R, V(2).xyz), dot(R, V(0).xyz));
  return vec2f(a, b);
}
fn ground(q: vec2f, sig: f32) -> vec4f {
  let G = V(3); let k = V(0).w;
  var dep = max(q.x, 0.0) * k + V(27).y * G.x;
  //                                                  
  let lim = G.x * 0.98; dep = lim - abs(lim - (dep - 2.0 * lim * floor(dep / (2.0 * lim))));
  let uv = vec2f((V(2).w + q.y * V(1).w) * 0.15915494, PAD + (1.0 - PAD) * dep / G.x);
  let lod = clamp(log2(max(sig * k * V(19).w * 1.2, 1.0)), 0.0, V(20).w - 1.0);
  return textureSampleLevel(smE, smS, uv, lod);
}
fn tone(e4: vec4f, q: vec2f) -> vec3f {
  let e0 = e4.rgb;
  let G = V(3); let P = V(9); let Q = V(21); let T = V(13); let K = V(23);
  //                                                         
  let y = max(Y(e0), 1e-6);
  let cl0 = (y - K.x) / K.y;
  let cl = clamp(cl0 + clamp((y - e4.a) / K.y, -0.5, 0.5) * V(27).x, 0.0, 1.3);
  let c2 = mix(0.5, pow(cl, Q.y), P.z);
  let t = max(q.x, 0.0) / G.y;
  //                                                       
  let prof1 = mix(1.0, 1.0 - T.z, smoothstep(0.0, 0.8, t));
  let lvl = mix(Q.x, K.z, c2) * prof1;
  let hue = e0 / y;
  let blue = mix(vec3f(1), vec3f(0.62, 0.95, 1.6), (1.0 - saturate(cl)) * K.w);
  var e = mix(vec3f(1), hue * blue, P.w) * lvl;
  e = mix(e, V(20).rgb * K.z * 0.95, T.w * exp(-t / 0.07));
  e *= mix(vec3f(1), V(39).rgb, saturate(c2));
  return max(e, vec3f(0)) * G.w;
}
fn cover(a: f32, w: f32) -> f32 { let x = clamp(a / max(w, 1e-5), -4.0, 4.0); return 1.0 / (1.0 + exp(-1.7 * x)); }
fn space(q: vec2f, w: f32) -> vec3f {
  let D = V(10); let up = max(-q.x, 0.0);
  //                                                                         
  let glow = exp(-up / max(0.008, w)) * D.w;
  let t = up / V(3).y;
  return D.rgb * (0.6 + 0.9 * exp(-t / 0.25)) + V(20).rgb * V(3).w * glow;
}
fn sky1(R: vec3f, sig: f32, w: f32) -> vec3f {
  let q = frameOf(R); let c = cover(q.x, w);
  var e = vec3f(0);
  if (c > 0.002) { e = tone(ground(q, sig), q); }
  return mix(space(q, w), e, c);
}
//                                                       
fn skyA(R: vec3f, B: vec3f, sa: f32, sb: f32) -> vec3f {
  let q = frameOf(R);
  //                                                 
  let ca = dot(B, V(1).xyz); let cb = dot(B, V(2).xyz);
  let w = sqrt(sa * sa + (sb * sb - sa * sa) * ca * ca);
  let c = cover(q.x, w * V(27).w);
  var e = vec3f(0);
  if (c > 0.002) {
    var g4: vec4f;
    let sk = V(40);
    if (sk.x > 0.0) {
      //                                                          
      let s2 = sa * sk.y;
      let o = vec2f(0, sk.x);
      g4 = ground(q, s2) * 0.28 + (ground(q + o * 0.5, s2) + ground(q - o * 0.5, s2)) * 0.22 + (ground(q + o, s2) + ground(q - o, s2)) * 0.14;
    } else if (sb > sa * 1.25) {
      let o = vec2f(ca, cb) * sb;
      let s2 = max(sa, sb * 0.35);
      g4 = ground(q, s2) * 0.4 + (ground(q + o, s2) + ground(q - o, s2)) * 0.3;
    } else { g4 = ground(q, sa); }
    e = tone(g4, q);
  }
  return mix(space(q, w), e, c);
}

//           
fn envF(f0: vec3f, r: f32, nv: f32) -> vec3f {
  let q = r * vec4f(-1.0, -0.0275, -0.572, 0.022) + vec4f(1.0, 0.0425, 1.04, -0.04);
  let a = min(q.x * q.x, exp2(-9.28 * nv)) * q.x + q.y; let ab = vec2f(-1.04, 1.04) * a + q.zw;
  let s = f0 * ab.x + ab.y;
  return min(s * (1.0 + f0 * (1.0 / max(ab.x + ab.y, 0.2) - 1.0)), vec3f(1));
}
fn ggxA(n: vec3f, t: vec3f, b: vec3f, v: vec3f, l: vec3f, at: f32, ab: f32) -> f32 {
  let nl = dot(n, l); if (nl <= 0.0) { return 0.0; }
  let h = normalize(l + v); let nv = max(dot(n, v), 1e-3);
  let q = vec3f(dot(h, t) / at, dot(h, b) / ab, max(dot(h, n), 0.0)); let s = dot(q, q);
  let D = 1.0 / (PI * at * ab * s * s);
  let a2 = at * ab;
  let vis = 0.5 / max(nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2), 1e-4);
  return D * vis * nl;
}

//                   
fn segNear(o: vec3f, d: vec3f, a: vec3f, b: vec3f) -> vec3f {
  let ba = b - a; let oa = o - a; let bb = max(dot(ba, ba), 1e-6); let bd = dot(ba, d); let bo = dot(ba, oa); let dd = dot(d, oa);
  let den = max(bb - bd * bd, 1e-6); var t = max((bd * bo - dd * bb) / den, 0.0);
  let s = clamp((bo + t * bd) / bb, 0.0, 1.0); t = max(dot(a + ba * s - o, d), 0.0);
  return vec3f(length(o + d * t - (a + ba * s)), t, s);
}
fn onScreen(q: vec2f) -> bool { return all(q >= vec2f(0)) && all(q < OF.res.xy); }
//                                                                     
fn seen(wp: vec3f, tol: f32, mover: bool) -> vec4f {
  let p = wp - OF.cam.xyz; let q = g_project(p);
  if (q.z <= 0.0 || !onScreen(q.xy)) { return vec4f(0); }
  let px = vec2i(q.xy); let id = textureLoad(gt_id, px, 0).x & 255u;
  if ((id > 32u) != mover || abs(length(g_pos(px)) - length(p)) > tol) { return vec4f(0); }
  let uv = q.xy * OF.res.zw; let e = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  return vec4f(min(textureLoad(smLit, px, 0).rgb, vec3f(3.0)), smoothstep(0.0, 0.05, e));
}
fn capN(o: vec3f, d: vec3f, q: vec3f, a: vec3f, b: vec3f, r: f32) -> vec3f {
  let off = o + d * q.y - mix(a, b, q.z); let s = min(dot(off, off) / (r * r), 0.98);
  return normalize(off / r * min(1.0, r / max(length(off), 1e-4)) - d * sqrt(1.0 - s) + vec3f(1e-5));
}
//                                                                                                         
fn railSh(o: vec3f, d: vec3f, px: f32) -> vec2f {
  var r = vec2f(0);
  for (var i = 0; i < i32(V(16).y); i++) {
    let j = ${U_RAIL} + i * 2; let a = V(j); let b = V(j + 1);
    let mid = 0.5 * (a.xyz + b.xyz) - o; let al = dot(mid, d);
    if (al < -b.w || al > 1.5 + b.w || length(mid - d * max(al, 0.0)) > b.w + 0.15) { continue; }
    let q = segNear(o, d, a.xyz, b.xyz);
    if (q.y <= 0.005 || q.y > 1.5) { continue; }
    let w = max(px, 0.004) + q.y * 0.01;
    r.x = max(r.x, (1.0 - smoothstep(a.w * 0.8 - w, a.w * 0.8 + w, q.x)) * 0.8);
    r.y = max(r.y, 1.0 - smoothstep(a.w + 0.07, a.w + 0.12, q.x));
  }
  return r;
}
//                                                        
fn castSh(o: vec3f, px: f32) -> f32 { return castAlong(o, V(24).xyz, px, 0.95, V(25).x); }
fn castAlong(o: vec3f, d: vec3f, px: f32, grow: f32, soft: f32) -> f32 {
  let K = V(25); var cov = 0.0;
  for (var k = 0; k < i32(V(16).x); k++) {
    let B = V(${U_FIG} + k); let oc = B.xyz - o; let al = dot(oc, d);
    if (al < -B.w || al > K.y + B.w || length(oc - d * max(al, 0.0)) > B.w + 0.1 + max(al, 0.0) * soft) { continue; }
    for (var i = 0; i < ${SEG}; i++) {
      let j = ${U_SEG} + (k * ${SEG} + i) * 2; let a = V(j); let b = V(j + 1);
      if (a.w <= 0.0) { continue; }
      let q = segNear(o, d, a.xyz, b.xyz);
      if (q.y <= 0.01) { continue; }
      let w = max(px, 0.006) + q.y * soft; let r = a.w * grow;
      cov = max(cov, (1.0 - smoothstep(r - w, r + w, q.x)) * (1.0 - smoothstep(K.y * 0.6, K.y, q.y)));
      if (cov > 0.98) { return cov; }
    }
  }
  return cov;
}
//                                                                                                                     
struct FR { o: vec3f, d: vec3f }
struct NB { c: vec4f, lit: f32 }
fn figRay(k: i32, o: vec3f, d: vec3f, v: vec3f, n0: vec3f, dev: vec3f) -> FR {
  let M = V(30 + k); if (M.w <= 0.0) { return FR(o, d); }
  let A = V(34 + k).xyz; let eye = OF.cam.xyz; let rd = -v;
  let dn = dot(rd, M.xyz); if (dn > -0.02) { return FR(o, -n0); }
  let t = dot(A - eye, M.xyz) / dn; if (t <= 0.0) { return FR(o, -n0); }
  let X = eye + rd * t;
  if (length(X - A) > 4.0) { return FR(o, -n0); }
  let nn = normalize(M.xyz + dev * V(26).w);
  let r = reflect(rd, nn); let up = dot(r, M.xyz);
  return FR(X, normalize(r - M.xyz * up + M.xyz * (max(up, 0.01) / V(26).z)));
}
fn nearby(o0: vec3f, d0: vec3f, up: vec3f, sig: f32, px: f32, v: vec3f, n0: vec3f, dev: vec3f) -> NB {
  var lit = -1.0;
  let N = V(16); let K = V(17); let L = V(4).xyz; let full = V(4).w; let sun = V(5).rgb / PI;
  var acc = vec3f(0); var cov = 0.0; var best = 1e9;
  let nf = i32(N.x);
  for (var k = 0; k < nf; k++) {
    let fr = figRay(k, o0, d0, v, n0, dev); let d = fr.d; let o = fr.o;
    let B = V(${U_FIG} + k); let oc = B.xyz - o; let al = dot(oc, d);
    if (al < -B.w || al > select(N.w, min(N.w, 3.5), V(41).x > 0.0) + B.w || length(oc - d * max(al, 0.0)) > B.w + 0.2 + select(0.0, min(0.7, 0.1 + max(al, 0.6) * sig * 2.0), V(41).x > 0.0)) { continue; }
    var hitq = vec3f(0); var hi = -1; var ht = 1e9; var hc = 0.0;
    for (var i = 0; i < ${SEG}; i++) {
      let j = ${U_SEG} + (k * ${SEG} + i) * 2; let a = V(j); let b = V(j + 1);
      if (a.w <= 0.0) { continue; }
      let q = segNear(o, d, a.xyz, b.xyz);
      if (q.y <= 0.01) { continue; }
      let w = max(px, 0.004) + max(q.y, 0.6) * sig;
      var c = (1.0 - smoothstep(a.w - w, a.w + w, q.x)) * min(1.0, a.w / (w * 0.6 + 1e-4));
      if (V(41).x > 0.0) { let x = max(q.x - a.w * 0.5, 0.0) / (w * 1.3 + a.w * 0.5); c = exp(-x * x * 1.5) * min(1.0, a.w * 1.5 / (w + a.w)); if (c < 0.02) { c = 0.0; } }
      if (c <= 0.01) { continue; }
      let t = q.y - sqrt(max(a.w * a.w - q.x * q.x, 0.0));
      hc = max(hc, c);
      if ((c > 0.3 && t < ht) || hi < 0) { ht = select(1e8, t, c > 0.3); hi = j; hitq = q; }
    }
    if (hi >= 0 && ht < best) {
      let a = V(hi); let b = V(hi + 1);
      let nn = capN(o, d, hitq, a.xyz, b.xyz, a.w);
      let hp = mix(a.xyz, b.xyz, hitq.z) + nn * a.w;
      let lam = saturate(dot(nn, normalize(L + up * 0.5 - d * 0.3)) * 1.1);
      let back = saturate(dot(nn, -up) * 0.6 + 0.4) * max(dot(up, L), 0.0);
      let alb = mix(vec3f(0.72, 0.72, 0.7), vec3f(0.55, 0.4, 0.22), b.w);
      var col = alb * (sun * (lam + 0.18 * back) + V(11).rgb * (0.5 - 0.5 * dot(nn, V(7).xyz) + 0.3));
      if (K.z > 0.0) { let s = seen(hp, 0.3, true); col = mix(col, s.rgb, s.a * K.z); }
      acc = col * K.x; cov = hc * (1.0 - smoothstep(1.6, 3.2, length(o - o0) + length(o0 - V(34 + k).xyz) * 0.6 * V(30 + k).w)); best = ht;
      cov *= mix(1.0, 1.0 - 0.75 * smoothstep(0.2, 1.4, length(o0 - V(34 + k).xyz)), V(40).z * V(30 + k).w); lit = select(-1.0, V(34 + k).w, V(30 + k).w > 0.0);
    }
  }
  let d = d0; let o = o0;
  let nr = i32(N.y);
  for (var i = 0; i < nr; i++) {
    let j = ${U_RAIL} + i * 2; let a = V(j); let b = V(j + 1);
    let mid = 0.5 * (a.xyz + b.xyz) - o; let al = dot(mid, d);
    if (al < -b.w || al > select(3.0, 1.6, V(41).x > 0.0) + b.w || length(mid - d * max(al, 0.0)) > b.w + 0.1 + select(0.0, 0.15, V(41).x > 0.0)) { continue; }
    let q = segNear(o, d, a.xyz, b.xyz);
    if (q.y <= 0.005 || q.y > best || (q.y > 1.6 && V(41).x > 0.0)) { continue; }
    let w = max(px, 0.002) + select(q.y, max(q.y, 0.2), V(41).x > 0.0) * sig;
    let c = (1.0 - smoothstep(a.w - w, a.w + w, q.x)) * min(1.0, a.w * 1.2 / (w + 1e-4));
    if (c <= 0.01) { continue; }
    let nn = capN(o, d, q, a.xyz, b.xyz, a.w);
    let lam = saturate(dot(nn, L) * 0.8 + 0.2);
    var col = V(22).rgb * (sun * (lam * 1.1 + 0.12) + V(11).rgb + vec3f(full * 0.08));
    if (K.z > 0.0) { let s = seen(mix(a.xyz, b.xyz, q.z), 0.08, false); col = mix(col, s.rgb, s.a * K.z * 0.7); }
    col *= K.y;
    acc = mix(acc, col, c / max(c + cov * (1.0 - c), 1e-3)); cov = c + cov * (1.0 - c); best = q.y; if (c > 0.5) { lit = -2.0; }
  }
  return NB(vec4f(acc, cov * N.z * (1.0 - smoothstep(N.w * 0.6, N.w, min(best, 100.0)))), lit);
}
//                                                   
fn trace(p: vec3f, n: vec3f, R: vec3f, ta: f32, tb: f32) -> vec4f {
  let o = p + n * (0.02 + length(p) * 0.002);
  let lim = vec2i(OF.res.xy) - 1;
  let st = (tb - ta) / 16.0; var t0 = ta; var t = ta + st;
  for (var i = 0; i < 16; i++) {
    let s = o + R * t; let q = g_project(s);
    if (q.z <= 0.0 || !onScreen(q.xy)) { break; }
    let px = vec2i(q.xy); let dz = length(s) - length(g_pos(px));
    if (dz > 0.0 && dz < max(0.25, st * 1.5) && (textureLoad(gt_id, px, 0).x & 255u) > 32u) {
      var a = t0; var b = t;
      for (var k = 0; k < 4; k++) { let m = 0.5 * (a + b); let sm = o + R * m; let qm = g_project(sm);
        if (length(sm) > length(g_pos(clamp(vec2i(qm.xy), vec2i(0), lim)))) { b = m; } else { a = m; } }
      let qb = g_project(o + R * b); let pb = clamp(vec2i(qb.xy), vec2i(0), lim);
      let hp = g_pos(pb);
      if ((textureLoad(gt_id, pb, 0).x & 255u) > 32u && abs(length(hp) - length(o + R * b)) < 0.3) {
        let uv = qb.xy * OF.res.zw; let e = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
        return vec4f(min(textureLoad(smLit, pb, 0).rgb, vec3f(3.0)), smoothstep(0.0, 0.08, e));
      }
      return vec4f(0);
    }
    t0 = t; t += st;
  }
  return vec4f(0);
}
//                               
fn hullSeen(o: vec3f, d: vec3f, sig: f32) -> vec4f {
  let H = V(14); let r = prof(clamp(o.x, H.y, H.z)).x;
  let a = dot(d.yz, d.yz); let b = dot(o.yz, d.yz); let c = dot(o.yz, o.yz) - r * r;
  if (a < 1e-6 || b > 0.0 || c < 0.0) { return vec4f(0); }
  let tc = -b / a; let cd = length(o.yz + d.yz * tc); let w = 0.05 + tc * sig * 2.0;
  let x = o.x + d.x * tc;
  let cov = (1.0 - smoothstep(r - w, r + w, cd)) * smoothstep(H.y - 1.0, H.y + 1.0, x) * (1.0 - smoothstep(H.z - 6.0, H.z - 2.0, x));
  if (cov <= 0.0) { return vec4f(0); }
  let t = max((-b - sqrt(max(b * b - a * c, 0.0))) / a, 0.0);
  let p = o + d * t; let n = vec3f(0, normalize(p.yz));
  let nl = max(dot(n, V(4).xyz), 0.0); let sun = V(5).rgb / PI;
  var col = sky1(reflect(d, n), max(sig, 0.08), max(sig, 0.08)) * 0.6 + sun * nl * 0.06;
  col *= 0.92 + 0.16 * h1(floor((p.x - V(15).y) / V(15).x));
  if (n.y < prof(p.x).z) { col = vec3f(0.03) * (sun * nl + V(11).rgb) + vec3f(V(4).w * 0.01); }
  return vec4f(col, cov);
}

//                                    
//                                                                                                
//                                                                        
fn ringOne(Q: vec4f, d: vec2f, grow: f32, halo: f32) -> f32 {
  let a = atan2(Q.x * d.y - Q.y * d.x, dot(Q.xy, d));
  //                                                                    
  let w0 = max(Q.z * grow, 0.008); let w = max(w0, V(9).w); let s = a / w; let s2 = s * s;
  return exp(-mix(s2 * s2, s2, V(23).w)) * (w0 / w) + halo * exp(-abs(a / w0) * 0.45);
}
fn ringStripe(r: vec3f, r2: vec3f, grow: f32, grow2: f32) -> f32 {
  let d = normalize(r.yz + vec2f(1e-5, 0)); let d2 = normalize(r2.yz + vec2f(1e-5, 0));
  return ringOne(V(0), d, grow, V(9).x) + ringOne(V(2), d2, grow2, V(9).x * 0.5) * V(2).w;
}
//                                                                                  
fn softShade(px: vec2i, c0: f32, d0: f32, rad: f32, foot: f32) -> f32 {
  let r = clamp(rad / max(foot, 1e-4), 0.0, OF.res.y * 0.012);
  if (r < 1.5) { return c0; }
  let lim = vec2i(OF.res.xy) - 1; var acc = c0; var w = 1.0;
  let reach = r * foot * 4.0 + 0.05;
  //                                                                                                  
  var same = true;
  for (var i = 0; i < 4; i++) {
    let a = f32(i) * 1.5708 + 0.6;
    let q = clamp(px + vec2i(round(vec2f(cos(a), sin(a)) * r)), vec2i(0), lim);
    if (abs(textureLoad(smSh, q, 0).x - c0) > 0.02) { same = false; break; }
  }
  if (same) { return c0; }
  for (var i = 0; i < 8; i++) {
    let a = f32(i) * 2.39996; let rr = r * sqrt((f32(i) + 0.5) / 8.0);
    let q = clamp(px + vec2i(round(vec2f(cos(a), sin(a)) * rr)), vec2i(0), lim);
    if (abs(g_depth(q) - d0) > reach) { continue; }
    acc += textureLoad(smSh, q, 0).x; w += 1.0;
  }
  return acc / w;
}
//                                                           
fn domeAmt(h: f32, grow: f32, far: f32) -> vec2f {
  let A = V(41); let B = V(42);
  let lo = B.x; let hi = V(22).w; let mid = 0.5 * (lo + hi); let half = max(0.5 * (hi - lo), 0.02) * grow;
  let u = saturate((h - mid + half) / (2.0 * half));
  let broad = 1.0 - u * u * (3.0 - 2.0 * u);
  //                                                                         
  let under = 1.0 - A.w * smoothstep(half * 0.6, half * 3.0, mid - h);
  //                                                                           
  let s = (h - (mid - half * mix(0.7, 0.1, far))) / max(A.z * grow, 0.01);
  let s2 = s * s;
  //                                                                                                        
  let ling = V(12).x * exp(-max(h - mid, 0.0) / (half * 3.0)) * (1.0 - far);
  let br = broad * under;
  return vec2f(B.y + (1.0 - B.y) * (br + ling * (1.0 - br) * (1.0 - br)), exp(-mix(s2 * s2, s2, mix(V(9).z, V(23).w, far))));
}
fn dome(r: vec3f, rc: vec3f, rc2: vec3f, blur: f32, grow: f32, stripe: f32, far: f32) -> vec3f {
  let A = V(41); let B = V(42); let up = V(7).xyz; let Rg = V(3).x; let K = V(23);
  let cu = clamp(dot(r, up), -1.0, 1.0);
  let dep = Rg - acos(-cu);
  var am = domeAmt(-dep, grow, far);
  var st = am.y * V(19).z;
  if (far > 0.0) { var fs = am.y; if (V(0).w > 0.5) { fs = ringStripe(rc, rc2, grow, 1.0); } st = mix(st, fs * V(43).x * stripe, far); }
  let az = atan2(dot(r, V(47).xyz), dot(r, V(46).xyz));
  //                                                                           
  let dd = clamp(max(dep, 0.0) + 0.1 * Rg + max(-dep, 0.0) * 0.5, 0.0, Rg * 0.95);
  let uv = vec2f(az * 0.15915494, PAD + (1.0 - PAD) * dd / Rg);
  let lod = clamp(log2(max(blur * V(19).w * 1.5, 1.0)), 0.0, V(20).w - 1.0);
  let g4 = textureSampleLevel(smE, smS, uv, lod);
  let y = max(Y(g4.rgb), 1e-6);
  let cl = clamp(0.5 + (y - V(19).y) / K.y * 1.3 + (y - g4.a) / K.y * 0.6, 0.0, 1.0);
  let fade = 1.0 - smoothstep(1.15, 1.5, abs(asin(cu)));
  let c = max(1.0 + (cl - 0.5) * 1.6 * B.z * fade, 0.3);
  //                                                          
  let hue = max(mix(V(11).rgb, clamp(g4.rgb / y, vec3f(0.5), vec3f(1.8)), 0.25 * B.z), vec3f(0));
  let tint = mix(vec3f(1), V(39).rgb, 0.7);
  let band = mix(hue, vec3f(1.0, 0.99, 0.95), 0.3 + 0.55 * far) * st * mix(1.0, c, 0.5);
  //                                                 
  let bodyL = max(am.x * mix(1.0, V(28).w, far), B.y * 0.8);
  return (hue * (bodyL * c) + band) * tint * A.y;
}
//                                                                                                                           
fn wave(x: f32, s: f32, foot: f32) -> vec2f {
  let W = V(15);
  let al = (x - W.y) / W.x; let ri = floor(al); let fr = fract(al);
  //                                                             
  let ps = (s + h1(ri + 2.3) * 3.0) / 3.2; let pi = floor(ps); let pf = fract(ps);
  let id = h2(vec2f(ri, pi) + 17.0);
  let o = vec2f(3.7, 9.1) + vec2f(id * 61.0, h2(vec2f(pi, ri) + 5.0) * 47.0);
  let amp = (0.65 + 0.7 * id) * smoothstep(0.0, 0.06, min(pf, 1.0 - pf)) * smoothstep(0.0, 0.08, min(fr, 1.0 - fr));
  var g = vec2f(0);
  //                                                                                                                     
  let fine = saturate(V(12).y);
  for (var i = 0; i < 3; i++) {
    var sz = vec2f(2.4, 0.45); var wt = mix(1.0, 0.55, fine);
    if (i == 1) { sz = vec2f(1.6, 0.24); wt = mix(0.65, 1.1, fine); }
    if (i == 2) { sz = vec2f(1.1, 0.13); wt = mix(0.25, 0.75, fine); }
    let vis = 1.0 - smoothstep(sz.y * 0.15, sz.y * 0.5, foot);
    if (vis <= 0.0) { continue; }
    g += vg(vec2f(x, s) / sz + o + f32(i) * 7.3) * 0.92 * (sz.y / sz) * vis * wt;
  }
  g *= amp;
  //                                             
  let inside = sin(fr * PI);
  return g + vec2f(cos(fr * PI) * (h1(ri + 5.5) - 0.3) * 0.5, (h1(ri + 21.7) - 0.5) * 0.5 * inside);
}

@compute @workgroup_size(8, 8) fn shade(@builtin(global_invocation_id) gid: vec3u) {
  if (any(vec2f(gid.xy) >= OF.res.xy)) { return; }
  let px = vec2i(gid.xy);
  let S = textureLoad(gt_source, px, 0);
  var kind = 0u;
  if (V(19).x > 0.5) { kind = owned(S.a, S.r); if (kind == 0u) { return; } }
  let d = g_depth(px); if (d > 1e8) { return; }
  let g = g_load(px); let wp = g.wpos;
  let P = prof(wp.x); let hd = length(wp.yz); let rad = vec3f(0, wp.yz / max(hd, 1e-4));
  let n0 = normalize(rad - vec3f(P.y, 0, 0));
  if (kind == 0u) {
    let mx = max(g.albedo.r, max(g.albedo.g, g.albedo.b)); let mn = min(g.albedo.r, min(g.albedo.g, g.albedo.b));
    if (g.kind > 32u || g.metal < 0.5 || wp.x < V(14).y - 0.1 || wp.x > V(14).z) { return; }
    if (abs(hd - P.x) < 0.12 && dot(g.n, n0) > 0.7 && (mx - mn) / max(mx, 1e-3) < 0.35) { kind = 1u; }
    else if (hd > P.x + 0.25 && g.aniso > 0.2) { kind = 2u; } else { return; }
  }
  if (kind == 3u) { kind = select(2u, 1u, abs(hd - P.x) < 0.2); }
  //                                                                                                   
  var geo = 0.0;
  if (kind == 4u || kind == 5u) {
    let hgt = (hd - P.x) * sqrt(max(1.0 - n0.x * n0.x, 0.0));
    geo = max(smoothstep(0.01, 0.06, 1.0 - dot(g.n, n0)), smoothstep(0.03, 0.1, abs(hgt)));
    if (V(41).x <= 0.0) { kind = select(1u, 2u, geo > 0.5); geo = 0.0; } else { kind = 1u; }
  }
  if (kind == 6u) { kind = 2u; }
  let hull = kind == 1u;
  let sa = textureLoad(smSh, px, 0);
  let v = g.V; let dist = length(g.pos);
  let full = V(4).w; let L = V(4).xyz; let sunE = V(5).rgb;
  var n = g.n;
  let tg = normalize(cross(vec3f(1, 0, 0), rad) + vec3f(0, 1e-6, 0));
  let pix = 2.0 * OF.up.w * OF.res.w;           //                  
  let foot = pix * dist;                         //                 

  //                                                               
  let lim = vec2i(OF.res.xy) - 1;
  let pa = min(px + vec2i(1, 0), lim); let pb = min(px + vec2i(0, 1), lim);
  var dv = 0.0;
  if (textureLoad(gt_source, pa, 0).r == S.r) { let e = textureLoad(gt_normal, pa, 0).xyz - n; dv = max(dv, dot(e, e)); }
  if (textureLoad(gt_source, pb, 0).r == S.r) { let e = textureLoad(gt_normal, pb, 0).xyz - n; dv = max(dv, dot(e, e)); }
  //                                                                                            
  let aa = min(sqrt(dv), V(29).w + pix * dist / 4.5 * 1.5) * V(18).w + pix * 0.7;

  var base = n0; var groove = tg;
  let W = V(15);
  if (hull) {
    var dev = n - n0; dev -= n0 * dot(dev, n0);
    if (W.w != 1.0 && length(dev) < 0.2) { n = normalize(n0 + dev * W.w); }
    let nose = wp.x > V(14).w;
    if (nose) { groove = normalize(cross(n0, tg)); }
    if (W.z > 0.0 && !nose) {
      //                                                                      
      let al = (wp.x - W.y) / W.x; let ri = floor(al); let fr = fract(al);
      let a1 = h1(ri + 1.3); let a2 = h1(ri + 17.1); let a3 = h1(ri + 41.7);
      let th = atan2(wp.z, wp.y);
      //                                                                                     
      let odd = smoothstep(0.7, 0.85, a2);
      let seat = (a1 - 0.5) * 2.0 * (0.25 + 0.75 * odd) * (0.6 + 0.4 * sin(th * 3.0 + a3 * 6.28));
      let dw = (fr - round(fr)) * W.x;
      let wid = max(0.06, foot * 1.5);
      let pw = dw / wid; let pull = pw * exp(-pw * pw) * (0.06 / wid);
      let bow = (fr - 0.5) * (a3 - 0.5);
      n = normalize(n + (tg * (seat * 0.005 + bow * 0.003) + vec3f(pull * 0.014 + (a2 - 0.5) * 0.003, 0, 0)) * W.z);
    }
  } else {
    base = n; groove = normalize(cross(n, vec3f(1, 0, 0)) + vec3f(0, 0, 1e-4));
  }

  let Q = V(8);
  let rough = clamp(g.rough + select(V(38).w, Q.y, hull), 0.04, 1.0);
  var an = g.aniso; var T = g.anisoDir - n * dot(g.anisoDir, n);
  if (an < 0.004 || dot(T, T) < 1e-4) { an = Q.z * smoothstep(0.5, 0.9, g.metal); T = groove - n * dot(groove, n); }
  T = normalize(T + vec3f(1e-6, 0, 0)); let Bt = cross(n, T);
  an = clamp(an * Q.w, 0.0, 0.95);
  let asp = sqrt(1.0 - 0.9 * an);
  let sig0 = Q.x * rough * rough;
  let sA = sqrt(sig0 * sig0 * asp * asp + aa * aa);
  let sB = sqrt(sig0 * sig0 / (asp * asp) + aa * aa);
  //                                                                          
  let aspE = sqrt(1.0 - 0.9 * min(an, V(29).x));
  let eA = sqrt(sig0 * sig0 * aspE * aspE + aa * aa);
  let eB = sqrt(sig0 * sig0 / (aspE * aspE) + aa * aa);

  let nv = max(dot(n, v), 1e-3);
  var R = reflect(-v, n);
  let rn = dot(R, base); if (rn < 0.02) { R = normalize(R + base * (0.02 - rn)); }
  var Rm = R;
  if (!hull) {
    //                                                                                                         
    let sp = clamp((hd - P.x) / 3.5, 0.0, 1.0);
    Rm = normalize(R + V(1).xyz * ((0.35 - sp) * V(18).y) - V(1).xyz * dot(R, V(1).xyz) * V(18).y * 0.6);
  }

  if (V(41).x > 0.0) {
    let A = V(41); let B = V(42); let C = V(43); let D = V(44); let E = V(45);
    var dv0 = n - base; dv0 -= base * dot(dv0, base);
    dv0 *= 1.0 - geo;
    let sb = normalize(mix(base, g.n, geo) + vec3f(1e-6));
    let th = atan2(wp.z, wp.y);
    var wv = vec3f(0); var wm = 0.0;
    let far = V(1).x;
    if (hull && V(3).z > 0.0) {
      let w0 = wave(wp.x, th * 4.5, foot) * select(1.0, 0.5, wp.x > V(14).w) * mix(1.0, 0.4, far) * (1.0 - geo);
      wm = w0.y * 0.8 + w0.x * 1.2;
      let w2 = w0 * V(3).z;
      wv = vec3f(w2.x, 0, 0) + tg * w2.y;
    }
    // waviness, beads and grain lean the broad lobes further so they break the soft light
    let ns = normalize(n + dv0 * (D.z - 1.0) * mix(1.0, 0.25, far) + wv);
    var Rs = reflect(-v, ns);
    let rs = dot(Rs, sb); if (rs < 0.02) { Rs = normalize(Rs + sb * (0.02 - rs)); }
    let dr = select(0.0, clamp(rough - 0.16, -0.08, 0.3) * (1.0 - geo), hull);
    let grow = 1.0 + dr * 2.5 * D.w;
    //                                                                          
    var nc = ns; var tick = 1.0; var gw = grow;
    let brk = V(1).y * far * (1.0 - geo);
    if (hull && brk > 0.0 && wp.x < V(14).w) {
      //                                                                                                                 
      let al = (wp.x - W.y) / W.x; let ri = floor(al); let fr = fract(al);
      let si = round(al); let dw = (al - si) * W.x; let tw = max(0.035, foot * 1.1);
      let h4 = h1(ri + 31.7); let h5 = h1(ri + 12.9); let h6 = h1(si + 7.7);
      let bow = sin(fr * PI);
      let jog = (h4 - 0.5) * 0.022 + (fr - 0.5) * (h5 - 0.5) * 0.024 + dw / tw * exp(-dw * dw / (tw * tw * 4.0)) * 0.004;
      nc = normalize(nc + tg * jog * brk);
      gw *= 1.0 + ((h1(ri + 44.1) - 0.5) * 0.35 + (bow - 0.6) * (h5 - 0.3) * 0.5) * brk;
      let seam = 1.0 - smoothstep(tw * 0.4, tw * 1.6, abs(dw));
      let deep = mix(0.7, 0.98, smoothstep(0.1, 0.7, h6)) * min(1.0, 0.12 / tw + 0.6);
      tick = (1.0 - deep * seam * min(brk, 1.0)) * (1.0 + ((h4 - 0.5) * 0.4 + (bow - 0.6) * 0.3) * brk);
    }
    let rc = reflect(-v, normalize(vec3f(nc.x * 0.25, nc.yz)));
    //                                                            
    let n2 = normalize(mix(normalize(mix(base, g.n, geo)), nc, select(1.0, 0.12, hull)));
    let rc2 = reflect(-v, normalize(vec3f(n2.x * 0.25, n2.yz)));
    var es = dome(Rs, rc, rc2, B.w * grow + aa, gw, tick, far);
    var k = 1.0;
    if (hull) {
      var key = L * 0.5 - V(7).xyz * 0.8 + cross(V(7).xyz, vec3f(1, 0, 0)) * 0.3;
      key = normalize(key - n0 * dot(key, n0) + tg * 0.08);
      //                                                                                        
      let key2 = cross(n0, key);
      let fm2 = dot(dv0, key) * 50.0 + dot(dv0, key2) * 28.0;
      //                                                                            
      k = 1.0 + 0.55 * fm2 / sqrt(0.3 + fm2 * fm2) * V(1).w * mix(1.0, 0.5, far);
      // dents break the soft light into patches even where the gradient is flat
      let wq = clamp(wm * (1.6 + 0.8 * saturate(V(12).y)), -1.2, 1.2); k *= max(1.0 + wq * V(13).w * (1.0 + 0.3 * wq), 0.4);
      //                                                                                      
      let ye = max(Y(es), 1e-4); let mid = A.y * 0.4;
      let pull = clamp(dr * 2.5, -0.2, 0.6) * D.w;
      es = es / ye * max(ye + (mid - ye) * pull, ye * 0.5);
      if (wp.x < V(14).w) {
        let al = (wp.x - W.y) / W.x; let ri = floor(al);
        k *= 1.0 + (h1(ri + 11.7) - 0.5) * 2.0 * (0.6 + 0.4 * sin(th * 4.0 + h1(ri + 3.1) * 6.28)) * E.y;
      }
    } else {
      let hs = hullSeen(wp + n * 0.05, R, max(sA, 0.15));
      es = mix(es * V(18).x, dome(reflect(R, n0), R, R, 0.3, 1.5, 0.0, 0.0) * 0.6, hs.a * 0.6);
    }
    let facing = smoothstep(0.0, 0.12, dot(sb, L));
    var m0 = sa.x;
    if (hull && facing > 0.0 && V(9).y > 0.0 && dist < 20.0) { m0 = softShade(px, sa.x, d, V(9).y, foot); }
    var sv = mix(1.0, smoothstep(0.0, 1.0, pow(saturate(m0), V(25).z)), facing) * (1.0 - g.selfShadow * 0.8);
    //                                                                                                      
    if (hull && V(1).z > 0.0 && facing > 0.0 && sv > 1.0 - V(1).z && dist < 20.0 && V(16).x > 0.0) {
      sv = min(sv, 1.0 - castAlong(wp + base * 0.01, L, foot, 0.9, V(25).x) * V(1).z * facing * (1.0 - smoothstep(12.0, 20.0, dist)));
    }
    let ao = mix(1.0, sa.y, V(18).z) * g.occl;
    var occN = 0.0;
    if (hull && geo < 0.5 && V(16).z > 0.0 && dist < 30.0) {
      let nb = nearby(wp + rad * 0.005, R, rad, E.z, foot * 0.7, v, n0, dv0);
      occN = nb.c.a * E.w * (1.0 - smoothstep(18.0, 30.0, dist));
      if (occN > 0.001) { let fc = sat(hold(nb.c.rgb, full * 0.5, full * 0.3), 0.5); es = mix(es, min(fc, es * 2.2 + A.y * 0.08), occN * occN / (occN + 0.15)); }
    }
    var f0 = mix(vec3f(g.f0), g.albedo, g.metal);
    let y0 = max(Y(f0), 1e-3); let chroma = (max(f0.r, max(f0.g, f0.b)) - min(f0.r, min(f0.g, f0.b))) / y0;
    let tk = smoothstep(0.04, 0.3, chroma) * g.metal * V(38).y;
    if (tk > 0.0) { es = sat(es, 1.0 - tk); f0 = sat(f0, 1.0 + (V(38).x - 1.0) * g.metal); }
    if (hull && geo < 0.5) { f0 *= clamp(pow(max(Y(f0), 1e-3) / 0.62, E.x - 1.0), 0.6, 1.4); }
    let F = envF(f0, clamp(V(46).w + dr, 0.1, 1.0), nv);
    var col = es * F * k * mix(ao, 1.0, 0.2) * mix(V(28).rgb * (1.0 - V(23).z), vec3f(1), sv);

    //                                                                         
    let nl = max(dot(ns, L), 0.0);
    let sa1 = max(C.y * grow, aa);
    let core = ggxA(ns, T, Bt, v, L, sa1 * asp, sa1 / asp) * (12.57 * sa1 * sa1) * C.z * select(1.0, mix(1.0, 0.35, far), V(0).w > 0.5);
    let sw = C.w;
    let tail = min(ggxA(ns, T, Bt, v, L, sw, sw) * (12.57 * sw * sw), 3.0) * D.x;
    let body = (0.5 + 0.5 * nl) * D.y * mix(1.0, 0.45, far) + g.sheen * 0.5 * (0.5 + 0.5 * nl);
    let lit = facing * mix(1.0, sv, V(47).w);
    let sunL = (core * (1.0 - occN * 0.6) + tail + body) * lit;
    col += sunE / PI * f0 * sunL * k * mix(vec3f(1), V(11).rgb, 0.5);
    col = hold(col, V(13).x, V(13).y);
    let dif = g.albedo * (1.0 - g.metal);
    let fillE = V(11).rgb * full * 0.25 * (0.55 - 0.45 * dot(n, V(7).xyz)) * V(11).w;
    col += dif * (sunE / PI * nl * sv * facing + fillE * ao);
    col += g.albedo * fillE * g.sheen * 0.2 * (1.0 - g.metal) * pow(1.0 - nv, 3.0);
    let nlmp = min(u32(OF.sunE.w), 8u);
    for (var i = 0u; i < nlmp; i++) {
      let l = of_light(i, g.pos);
      if (max(l.E.r, l.E.g) <= 0.0) { continue; }
      let la = max(max(sa1, l.angRad * 0.5), 0.08);
      col += l.E * (dif / PI * max(dot(n, l.L), 0.0) + f0 * min(ggxA(n, T, Bt, v, l.L, la, la / (asp * asp)), 8.0) * 0.5);
    }
    col += g.emit;
    let dbg = i32(V(7).w);
    if (dbg == 11) { col = select(vec3f(0, 0, 0.5), vec3f(0.5, 0, 0), hull && sv > 0.95); }
    else if (dbg == 12) { col = es * 0.6; }
    else if (dbg == 13) { col = vec3f(core, tail, body) * lit * 0.5; }
    else if (dbg == 14) { col = vec3f(sa.x, facing, 0.3) * 0.3; }
    else if (dbg == 15) { col = vec3f(1.0 - castAlong(wp + base * 0.01, L, foot, 0.9, V(25).x), saturate(dot(sb, L)*5.0+0.5), 0.3) * 0.3; }
    textureStore(smOut, px, vec4f(clamp(col, vec3f(0), vec3f(200)), 1.0));
    return;
  }

  let Hz = V(9);
  var e = skyA(Rm, Bt, eA, eB);
  let hw = max(Hz.y, eB * 2.0);
  e = mix(e, sky1(Rm, hw, hw), Hz.x);
  var dev = n - base; dev -= base * dot(dev, base);
  //                                                                                          
  let fm = V(27).z;
  if (fm > 0.0 && hull) {
    let key = normalize(L - n0 * 0.3);
    e *= 1.0 + fm * clamp(dot(dev, key) * 40.0, -0.5, 0.6);
  }
  if (!hull) {
    let hs = hullSeen(wp + n * 0.05, R, sA);
    e = mix(e * V(18).x, hs.rgb, hs.a);
  }

  //            
  let Sh = V(12); let CK = V(25);
  let facing = smoothstep(0.0, 0.08, dot(base, L));
  //                                                                                 
  var m0 = sa.x; var cv = 1.0;
  if (V(24).w > 0.0 && dist < 30.0) {
    let o = wp + base * 0.01; let fd = V(24).w * (1.0 - smoothstep(20.0, 30.0, dist));
    var cs = castSh(o, foot);
    if (V(38).z > 0.5 && hull) {
      //                                                                                                                     
      cs = max(cs, railSh(o, V(24).xyz, foot).x);
      if (m0 < 0.99 && facing > 0.0) { m0 = mix(m0, 1.0, max(railSh(o, L, foot).y, castAlong(o, L, foot, 1.35, 0.03)) * fd); }
    }
    cv = 1.0 - cs * fd;
  }
  let mv = mix(1.0, smoothstep(0.0, 1.0, pow(saturate(m0), CK.z)), facing);
  let sv = min(mv, cv);
  let vis = min(m0, cv) * (1.0 - g.selfShadow);
  //                                            
  let shade = mix(V(28).rgb * (1.0 - Sh.x), vec3f(1), sv);

  let N = V(16);
  var occN = 0.0; var fig = vec3f(0);
  if (hull && N.z > 0.0 && dist < 30.0) {
    let fade = 1.0 - smoothstep(18.0, 30.0, dist);
    let sn = sqrt(sA * sB);
    let nb = nearby(wp + rad * 0.005, R, rad, max(sn, V(29).z), foot * 0.7, v, n0, dev); var c = nb.c;
    if (V(17).w > 0.0 && dist < 14.0) {
      //                                                        
      for (var k = 0; k < i32(N.x); k++) {
        let fr = figRay(k, wp, R, v, n0, dev); let Rf = fr.d;
        let B = V(${U_FIG} + k); let oc = B.xyz - fr.o; let al = dot(oc, Rf); let r = B.w + 0.3;
        let q2 = dot(oc, oc) - al * al; if (q2 > r * r || al < -r || al > N.w) { continue; }
        let hw2 = sqrt(r * r - q2);
        let s = trace(fr.o - OF.cam.xyz, n0, Rf, max(al - hw2, 0.02), al + hw2);
        let w = s.a * V(17).w;
        c = vec4f(mix(c.rgb, s.rgb * V(17).x, w / max(w + c.a * (1.0 - w), 1e-3)), w + c.a * (1.0 - w));
        break;
      }
    }
    occN = c.a * fade * (1.0 - smoothstep(0.15, 0.4, sn)) * select(1.0, V(39).w, nb.lit > -1.5);
    var fc = hold(c.rgb, full * 0.9, full * 0.6);
    if (occN > 0.001 && V(26).x > 0.0 && nb.lit > -1.5) {
      //                                                      
      let ye = max(Y(e), 1e-4); let yf = max(Y(fc), 1e-4);
      let mid = V(3).w * 0.62;
      let rel = mix(0.8, clamp(yf / (full * 0.4), 0.2, 1.8), V(40).w);
      let onDark = max(mid * V(26).y * (0.25 + 1.0 * rel), ye * (0.8 + 0.5 * rel));
      let onLit = mid * (V(29).y + 0.8 * rel);
      let pol = select(smoothstep(mid * 0.8, mid * 1.6, ye), smoothstep(0.25, 0.5, nb.lit), nb.lit >= 0.0);
      let yt = mix(onDark, onLit, pol);
      fc = sat(fc, 0.6) * mix(1.0, yt / yf, V(26).x);
    }
    fig = fc;
  }
  let ao = mix(1.0, sa.y, V(18).z) * g.occl;
  e *= mix(ao, 1.0, 0.35);

  var f0 = mix(vec3f(g.f0), g.albedo, g.metal);
  //                                                                                
  let y0 = max(Y(f0), 1e-3); let chroma = (max(f0.r, max(f0.g, f0.b)) - min(f0.r, min(f0.g, f0.b))) / y0;
  let tk = smoothstep(0.04, 0.3, chroma) * g.metal * V(38).y;
  if (tk > 0.0) { e = sat(e, 1.0 - tk); fig = sat(fig, 1.0 - tk); f0 = sat(f0, 1.0 + (V(38).x - 1.0) * g.metal); }
  let F = envF(f0, rough, nv);
  var col = hold(e * F, V(13).x, V(13).y) * shade;
  col = mix(col, hold(fig * F, V(13).x, V(13).y) * mix(vec3f(1), shade, CK.w), occN);

  //                                                                          
  let nl = max(dot(n, L), 0.0);
  let G = V(6);
  let aA = max(sA * 0.6, 0.004) * V(21).w; let aB = max(sB * 0.6, 0.004) * V(21).w;
  let core = ggxA(n, T, Bt, v, G.xyz, aA, aB) * V(5).w;
  let hz = ggxA(n, T, Bt, v, G.xyz, Sh.w * asp, Sh.w / asp) * Sh.z;
  let Fs = f0 + (1.0 - f0) * pow(1.0 - max(dot(v, normalize(G.xyz + v)), 0.0), 5.0);
  let gate = facing * vis * (1.0 - occN * 0.8);
  let gate2 = max(facing, select(0.0, 1.0, V(24).w > 0.0 && dot(base, V(24).xyz) > 0.0)) * vis;
  let spec = sunE * Fs * (core + hz) * gate;
  col += hold(spec, G.w * 0.4, G.w * 0.6);
  let scat = (Sh.y + g.sheen * 0.5) * g.metal;
  col += g.albedo * sunE / PI * (0.5 + 0.5 * nl) * gate2 * scat;

  //                                                
  let dif = g.albedo * (1.0 - g.metal);
  let fillE = V(11).rgb * (0.55 - 0.45 * dot(n, V(7).xyz)) * V(11).w;
  col += dif * (sunE / PI * nl * vis + fillE * ao);
  col += g.albedo * fillE * g.sheen * 0.2 * (1.0 - g.metal) * pow(1.0 - nv, 3.0);
  if (g.coat > 0.01) {
    let Fc = g.coat * (0.04 + 0.96 * pow(1.0 - nv, 5.0));
    let cs = max(g.coatRough * g.coatRough * 0.7, aa);
    col = col * (1.0 - Fc) + Fc * (sky1(R, cs, cs) + sunE * min(ggxA(n, T, Bt, v, L, max(cs, 0.01), max(cs, 0.01)), 40.0) * vis);
  }
  //      
  let nlmp = min(u32(OF.sunE.w), 8u);
  for (var i = 0u; i < nlmp; i++) {
    let l = of_light(i, g.pos);
    if (max(l.E.r, l.E.g) <= 0.0) { continue; }
    let la = max(max(aA, l.angRad * 0.5), 0.05);
    col += l.E * (dif / PI * max(dot(n, l.L), 0.0) + f0 * min(ggxA(n, T, Bt, v, l.L, la, la / (asp * asp)), 8.0) * 0.5);
  }
  col += g.emit;

  let dbg = i32(V(7).w);
  if (dbg == 1) { col = g.albedo * 0.3; }
  else if (dbg == 2) { col = vec3f(g.rough, g.aniso, g.metal) * 0.3; }
  else if (dbg == 3) { let q = (g.n - n0) * 20.0; col = (vec3f(q.x, dot(q, tg), 0) * 0.5 + 0.5) * 0.2; }
  else if (dbg == 4) { col = select(vec3f(0, 0.3, 0), vec3f(0.3, 0, 0), hull); }
  else if (dbg == 5) { col = vec3f(sa.x, sa.y, g.occl) * 0.3; }
  else if (dbg == 7) { col = vec3f(sv, occN, 0.3) * 0.3; }
  else if (dbg == 11) { col = select(vec3f(0, 0, 0.5), vec3f(0.5, 0, 0), hull && sv > 0.95); }
  else if (dbg == 6) { col = vec3f(occN, g.sheen, g.selfShadow) * 0.3; }
  textureStore(smOut, px, vec4f(clamp(col, vec3f(0), vec3f(200)), 1.0));
}`;

export const BAKE = /* wgsl */ `
@group(0) @binding(0) var<storage, read> src: array<vec4f>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn up(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(dst); if (g.x >= n.x || g.y >= n.y) { return; }
  textureStore(dst, g.xy, src[g.y * n.x + g.x]);
}`;
export const DOWN = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(2) var smp: sampler;
@compute @workgroup_size(8, 8) fn down(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(dst); if (g.x >= n.x || g.y >= n.y) { return; }
  let uv = (vec2f(g.xy) + 0.5) / vec2f(n); let o = 0.5 / vec2f(n);
  var c = vec4f(0);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let w = f32((2 - abs(i)) * (2 - abs(j)));
    c += textureSampleLevel(src, smp, uv + vec2f(f32(i), f32(j)) * o, 0.0) * w; } }
  textureStore(dst, g.xy, c / 16.0);
}`;
