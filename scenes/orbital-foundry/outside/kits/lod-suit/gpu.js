import { SEAT_WGSL } from './x13clip-patch-dense.js';
export const CODE = /* wgsl */ `
struct U {
  a: vec4u,   //                                                                        
  b: vec4u,   //                                                             
  c: vec4u,   //                                           
  d: vec4u,   //                                                                                  
  f: vec4f,   //                                   
  g: vec4f,   //                                            
  l: vec4f,   //                                           
  k: vec4f,   //                                                                                                                                  
  m: vec4f,   //                                                                                                                            
  n: vec4f,   //                                                                                                                                         
  o: vec4f,   //                                                                                                                                                   
};
@group(0) @binding(0) var<uniform> P: U;
@group(0) @binding(1) var<storage, read> S: array<u32>;
@group(0) @binding(2) var<storage, read> HM: array<u32>;
@group(0) @binding(3) var<storage, read> W: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> oPos: array<f32>;
@group(0) @binding(5) var<storage, read_write> oAttr: array<u32>;
@group(0) @binding(6) var<storage, read_write> oPrev: array<vec4f>;

fn wrap(v: vec2f) -> vec2f { return (1.0 - abs(v.yx)) * select(vec2f(-1.0), vec2f(1.0), v >= vec2f(0.0)); }
fn packN(n0: vec3f) -> u32 { let l = abs(n0.x) + abs(n0.y) + abs(n0.z); if (l <= 1e-12) { return 0u; } let n = n0 / l; var e = n.xy; if (n.z < 0.0) { e = wrap(e); } return max(pack2x16snorm(e), 1u); }
fn unpackN(p: u32) -> vec3f { if (p == 0u) { return vec3f(0, 1, 0); } let e = unpack2x16snorm(p); var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); if (n.z < 0.0) { n = vec3f(wrap(n.xy), n.z); } return normalize(n); }
fn sf(i: u32) -> f32 { return bitcast<f32>(S[i]); }
fn s4(i: u32) -> vec4f { return vec4f(sf(i), sf(i + 1u), sf(i + 2u), sf(i + 3u)); }

//                                                                                  
fn cell(i: i32, j: i32) -> u32 {
  let c = i32(P.b.x); let r = i32(P.b.y);
  let ii = ((i % c) + c) % c; let jj = clamp(j, 0, r - 1);
  return P.b.z + u32(jj * c + ii) * 4u;
}
fn cn(o: u32) -> vec3f { return unpackN(oAttr[(P.d.y + S[o + 1u]) * 8u + 3u]); }
//                                                                                                
//                                                                                              
//                                                                                                    
fn elbowOf(o: u32) -> vec4f {
  let k = (o - P.b.z) / 4u; let q = P.d.z + k * 4u; let f = P.d.w + (k / P.b.x) * 64u;
  let pp = unpack2x16float(S[q]); let a = unpack2x16float(S[q + 1u]); let b = unpack2x16float(S[q + 2u]); let hs = unpack2x16float(S[q + 3u]); let hold = hs.x;
  let C = s4(f); let X = s4(f + 4u); let Z = s4(f + 8u); let Dd = s4(f + 12u); let E = s4(f + 16u);
  let r = max(length(pp), 1e-6); let side = abs(dot(pp, Dd.xy)) / r;
  let fold = a.x + (a.y * P.m.z + b.x * P.m.w) * C.w;
  let sw = (Dd.z * (1.0 - side) + Z.w * side) * r;
  let r0 = r * X.w + fold + b.y + sw;
  let kept = mix(1.0, Dd.w, hold);
  let r1 = r + (X.w - 1.0) * r * (1.0 - E.x) + fold * kept + (b.y + sw) * (1.0 - E.x) + E.y * hold + E.w * r * (1.0 - side);
  let rad0 = X.xyz * pp.x + Z.xyz * pp.y;
  let O = C.xyz + rad0 * (r0 / r);
  var T = C.xyz + rad0 * (r1 / r);
  if (E.z > 0.0) {
    let A = s4(f + 20u); let tw = vec2f(sf(f + 24u), sf(f + 25u));
    let qq = pp * (r1 / r); let x0 = qq.x * A.w;
    let z = qq.y * tw.x - x0 * tw.y; let x = x0 * tw.x + qq.y * tw.y;
    let inner = smoothstep(-0.05, 0.05, z);
    let e = f + select(52u, 28u, inner < 0.5); let mm = select(2.0 - inner * 2.0, inner * 2.0, inner < 0.5);
    let c = mix(s4(e), s4(f + 40u), mm); let nn = mix(s4(e + 4u), s4(f + 44u), mm);
    let zz = z * (1.0 + select(c.w, nn.w, z > 0.0));
    T = mix(T, c.xyz + normalize(nn.xyz) * zz + A.xyz * x, E.z);
  }
  T -= rad0 * (hs.y / r);
  return vec4f(O - T, max(E.x, 1.0 - kept));
}

fn calmOf(o: u32) -> vec4f {
  if (P.k.z > 1.5) { return s4(P.d.z + (o - P.b.z)); }
  if (P.k.z > 0.5) { return elbowOf(o); }
  let k = (o - P.b.z) / 4u; let q = P.d.z + k * 4u; let f = P.d.w + (k / P.b.x) * 28u;
  let pp = unpack2x16float(S[q]); let a = unpack2x16float(S[q + 1u]); let b = unpack2x16float(S[q + 2u]); let hold = unpack2x16float(S[q + 3u]).x;
  let C = s4(f); let X = s4(f + 4u); let Z = s4(f + 8u); let Dd = s4(f + 12u); let C2 = s4(f + 16u); let X2 = s4(f + 20u); let Z2 = s4(f + 24u);
  let r = max(length(pp), 1e-6); let side = abs(dot(pp, Dd.xy)) / r;
  let sw = X.w * r + Z.w * side * r + Dd.z * (1.0 - side) * r;
  let d = (sw * C.w + Dd.w) * hold + a.x + a.y * X2.w + b.x * Z2.w;
  if (C2.w > 0.5) {
    let p0 = pp * ((r + sw) / r); let p1 = pp * ((r + sw - d) / r);
    return vec4f(C.xyz + X.xyz * p0.x + Z.xyz * p0.y - (C2.xyz + X2.xyz * p1.x + Z2.xyz * p1.y), 1.0);
  }
  let p = pp * (d / r);
  return vec4f(X.xyz * p.x + Z.xyz * p.y, max(b.y, min(1.0, abs(d) * 200.0)));
}

fn tex(i: i32, j: i32) -> vec2f {
  let w = i32(P.c.z); let h = i32(P.c.w);
  return unpack2x16float(HM[P.c.y + u32(clamp(j, 0, h - 1) * w + ((i % w) + w) % w)]);
}
//            
fn smp(t: vec2f) -> vec2f {
  let f = floor(t); let k = t - f; let i = i32(f.x); let j = i32(f.y);
  return mix(mix(tex(i, j), tex(i + 1, j), k.x), mix(tex(i, j + 1), tex(i + 1, j + 1), k.x), k.y);
}
fn nh(t: vec2f) -> f32 { let s = smp(t); return (s.x * P.k.x + s.y * P.f.y) * P.f.x; }

${SEAT_WGSL}
//                                                                             
fn x13fabric_w(t: f32) -> vec4f { let t2 = t * t; let t3 = t2 * t; return vec4f(-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1.0, -1.5 * t3 + 2.0 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2); }
fn x13fabric_d(t: f32) -> vec4f { let t2 = t * t; return vec4f(-1.5 * t2 + 2.0 * t - 0.5, 4.5 * t2 - 5.0 * t, -4.5 * t2 + 4.0 * t + 0.5, 1.5 * t2 - t); }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let W1 = P.a.x + 1u; let id = g.x + g.y * 65535u * 64u;
  let x13 = P.a.y == 0u;
  if (id >= select(W1 * P.a.y, P.a.x, x13)) { return; }
  let ci = id % W1; let cj = id / W1; let xo = P.b.w + id * 10u;
  //                                                                                                         
  let co = P.b.w + ci * 12u; let ro = P.c.x + cj * 12u;
  var i0 = 0; var j0 = 0; var fu = 0.0; var fv = 0.0; var wu0 = vec4f(0); var du = vec4f(0); var wv0 = vec4f(0); var dv = vec4f(0); var t = vec2f(0);
  if (x13) {
    i0 = i32(S[xo] & 65535u); j0 = i32(S[xo] >> 16u); fu = sf(xo + 1u); fv = sf(xo + 2u);
    wu0 = x13fabric_w(fu); du = x13fabric_d(fu) * f32(P.b.x) / (f32(P.c.z) * P.g.x);
    wv0 = x13fabric_w(fv); dv = x13fabric_d(fv) * 90.0;
    if (P.k.z > 0.5 && P.k.z < 1.5) {
      let xs = unpack2x16float(S[xo + 8u]); let t2 = fv * fv; let t3 = t2 * fv;
      let hb = t3 - 2.0 * t2 + fv; let he = t3 - t2; let gb = 3.0 * t2 - 4.0 * fv + 1.0; let ge = 3.0 * t2 - 2.0 * fv;
      wv0 = vec4f(-hb * xs.x, 2.0 * t3 - 3.0 * t2 + 1.0 - he * xs.y, -2.0 * t3 + 3.0 * t2 + hb * xs.x, he * xs.y);
      dv = vec4f(-gb * xs.x, 6.0 * t2 - 6.0 * fv - ge * xs.y, -6.0 * t2 + 6.0 * fv + gb * xs.x, ge * xs.y) / max(sf(xo + 9u), 1e-6);
    }
    t = vec2f((f32(i0) + fu) / f32(P.b.x) * f32(P.c.z) - 0.5, sf(xo + 7u));
  } else {
    i0 = i32(S[co]); j0 = i32(S[ro]); fu = sf(co + 1u); fv = sf(ro + 1u);
    wu0 = s4(co + 4u); du = s4(co + 8u); wv0 = s4(ro + 4u); dv = s4(ro + 8u); t = vec2f(sf(co + 2u), sf(ro + 2u));
  }
  //                                                                         
  let here = P.k.y;
  let wu = mix(vec4f(0, 1.0 - fu, fu, 0), wu0, here);
  let wv = mix(vec4f(0, 1.0 - fv, fv, 0), wv0, here);
  let n = P.d.x;
  var p = vec3f(0); var pp = vec3f(0); var p0 = vec3f(0); var tu = vec3f(0); var tv = vec3f(0); var share = 0.0;
  for (var y = 0; y < 4; y++) {
    var rp = vec3f(0); var rq = vec3f(0); var rd = vec3f(0);
    let by = select(select(0.0, fv, y == 2), 1.0 - fv, y == 1);
    for (var x = 0; x < 4; x++) {
      let o = cell(i0 + x - 1, j0 + y - 1); let v = S[o];
      var a = W[v].xyz; var b = W[n + v].xyz;
      let lin = by * select(select(0.0, fu, x == 2), 1.0 - fu, x == 1);
      p0 += a * lin;
      if (P.g.w > 0.0) {
        let cm = calmOf(o); let off = cm.xyz * P.g.w;
        a -= off; b -= off;
        share += cm.w * lin;
      }
      rp += a * wu[x]; rd += a * du[x]; rq += b * wu[x];
    }
    p += rp * wv[y]; pp += rq * wv[y]; tu += rd * wv[y]; tv += rp * dv[y];
  }
  let o00 = cell(i0, j0); let o10 = cell(i0 + 1, j0); let o01 = cell(i0, j0 + 1); let o11 = cell(i0 + 1, j0 + 1);
  var nc = normalize(mix(mix(cn(o00), cn(o10), fu), mix(cn(o01), cn(o11), fu), fv) + vec3f(1e-9));
  let cr = cross(tu, tv); let cl = max(length(cr), 1e-12);
  let agree = abs(dot(cr, nc)) / cl;
  if (P.g.w > 0.0) {
    //                                        
    var ng = cr / cl; if (dot(ng, nc) < 0.0) { ng = -ng; }
    nc = normalize(mix(nc, ng, saturate(share * 1.6 * P.g.w) * smoothstep(0.3, 0.6, agree)));
  }
  var ae = mix(mix(unpack2x16float(S[o00 + 2u]), unpack2x16float(S[o10 + 2u]), fu), mix(unpack2x16float(S[o01 + 2u]), unpack2x16float(S[o11 + 2u]), fu), fv);
  if (here < 1.0) {
    let a0 = mix(mix(unpack2x16float(S[o00 + 3u]).x, unpack2x16float(S[o10 + 3u]).x, fu), mix(unpack2x16float(S[o01 + 3u]).x, unpack2x16float(S[o11 + 3u]).x, fu), fv);
    ae.x = mix(a0, ae.x, here);
  }

  let s = smp(t);
  //                                                                                
  let lu = length(tu); let lv = length(tv);
  let sleeve = P.k.z > 0.5 && P.k.z < 1.5; let leg = P.k.z > 1.5;
  var room = mix(0.3, 1.0, smoothstep(0.2, 0.6, min(lu, lv))) * smoothstep(0.3, 0.7, agree);
  if (P.k.z > 0.5) { room = mix(P.k.w, 1.0, smoothstep(0.2, 0.8, min(lu, lv))) * smoothstep(0.1, 0.5, agree); }
  let g0 = P.f.x * room;
  var h = (s.x + s.y * P.f.y) * g0; var hp = (s.x + s.y * P.f.z) * g0;
  if (sleeve) {
    //                                                               
    let vv = P.n.x + t.y * P.n.y;
    let cap = mix(P.n.z, P.m.y, smoothstep(P.m.x - 0.05, P.m.x, vv));
    h = min(h, cap); hp = min(hp, cap);
  }
  if (x13 && sleeve) {
    //                                                               
    let xh = sf(xo + 3u) * g0 - 0.012 * (1.0 - smoothstep(0.2, 0.9, here));
    h += xh; hp += xh;
  } else if (x13) {
    let xn = unpack2x16float(S[xo + 4u]); let xz = unpack2x16float(S[xo + 5u]);
    var Xu = tu - nc * dot(tu, nc); var Xv = tv - nc * dot(tv, nc);
    Xu = Xu / max(length(Xu), 1e-12); Xv = Xv / max(length(Xv), 1e-12);
    //                                                         
    let xh = sf(xo + 3u) * g0 - 0.012 * (1.0 - smoothstep(0.2, 0.9, here));
    let xq = p + nc * xh; let xqp = pp + nc * xh;
    let xv = P.a.z + id;
    oPos[xv * 3u] = xq.x; oPos[xv * 3u + 1u] = xq.y; oPos[xv * 3u + 2u] = xq.z;
    oPrev[P.a.w + id] = vec4f(xqp, 0.0);
    var xe = 1200.0 + 10.0 * f32(S[xo + 6u]);
    if (S[xo + 6u] == 0u) {
      //                                              
      xe = ae.y + P.l.w;
      if (leg && P.o.x > 0.0) { xe = P.o.x + saturate(ae.y); }
    }
    oAttr[xv * 8u + 2u] = bitcast<u32>(xe);
    oAttr[xv * 8u + 3u] = packN(normalize(Xu * xn.x + Xv * xn.y + nc * xz.x));
    oAttr[xv * 8u + 6u] = u32(saturate(ae.x * xz.y) * 65535.0 + 0.5);
    return;
  }
  var nn = nc;
  if (P.f.w > 0.0) {
    let st = select(vec2f(sf(co + 3u), sf(ro + 3u)), vec2f(1.5), x13); //                      
    let gx = (nh(t + vec2f(st.x, 0)) - nh(t - vec2f(st.x, 0))) / (2.0 * st.x * P.g.x);
    let gy = (nh(t + vec2f(0, st.y)) - nh(t - vec2f(0, st.y))) / (2.0 * st.y * P.g.y);
    var Tu = tu - nc * dot(tu, nc); var Tv = tv - nc * dot(tv, nc);
    Tu = Tu / max(length(Tu), 1e-12); Tv = Tv / max(length(Tv), 1e-12);
    let ku = clamp(1.0 / max(lu, 1e-6), 0.7, 1.25); let kv = clamp(1.0 / max(lv, 1e-6), 0.7, 1.25);
    // exaggeration of the slope eases off toward the terminator, where it would break into facets
    let graze = smoothstep(0.05, 0.45, dot(nc, P.l.xyz));
    var gr = (Tu * gx * ku + Tv * gy * kv) * mix(min(P.f.w, 1.0), P.f.w, graze) * room;
    var gl = length(gr);
    if (leg) {
      gr = (Tu * gx * ku + Tv * gy * clamp(1.0 / max(lv, 1e-6), 0.7, 1.8)) * P.f.w * room; gl = length(gr);
      let cap = P.n.x;
      if (gl > cap) { gr *= (cap + 0.5 * cap * (1.0 - exp((cap - gl) / (0.5 * cap)))) / gl; }
    } else if (gl > 1.1) { gr *= (1.1 + 0.3 * (1.0 - exp((1.1 - gl) / 0.3))) / gl; }
    nn = normalize(nc - gr);
  }
  var edgeOut = ae.y + P.l.w; var aoOut = ae.x;
  if (x13) {
    let xn = unpack2x16float(S[xo + 4u]); let xz = unpack2x16float(S[xo + 5u]);
    var Xu = tu - nc * dot(tu, nc); var Xv = tv - nc * dot(tv, nc);
    Xu = Xu / max(length(Xu), 1e-12); Xv = Xv / max(length(Xv), 1e-12);
    nn = normalize(nn + (Xu * xn.x + Xv * xn.y) * here); aoOut *= xz.y;
  }
  if (leg && P.o.x <= 0.0) {
    //                                                                             
    var Tu = tu - nc * dot(tu, nc); var Tv = tv - nc * dot(tv, nc);
    Tu = Tu / max(length(Tu), 1e-12); Tv = Tv / max(length(Tv), 1e-12);
    let L = P.l.xyz; let nl = dot(nc, L);
    let lt = vec2f(dot(L, Tu), dot(L, Tv)); let ll = max(length(lt), 1e-3);
    let sc2 = vec2f(1.0 / clamp(lu, 0.6, 1.5), 1.0 / clamp(lv, 0.5, 1.6));
    let dir = lt / ll * sc2 / P.g.xy; let rise = max(nl, 0.05) / ll;
    var occ = 0.0;
    for (var k = 1; k <= 12; k++) {
      let dist = 0.0015 * f32(k) * (0.8 + 0.12 * f32(k)) * P.m.z;
      let hs = smp(t + dir * dist).x * g0;
      occ = max(occ, saturate(((hs - h) - rise * dist - 0.0003) / (P.n.w * (0.001 + dist * 0.1))));
    }
    occ *= smoothstep(-0.05, 0.15, nl);
    let cav = clamp(s.y * P.o.y * room, -1.0, 1.0);
    let tone = clamp(dot(nn - nc, L) * P.m.y - P.m.w * cav + P.n.y, -1.0, 1.0);
    edgeOut = 60.0 + 8.0 * (0.5 + 0.5 * tone); aoOut = saturate(occ * P.m.x);
  }
  //                                                                                                 
  if (leg && P.o.x > 0.0) { edgeOut = P.o.x + saturate(ae.y); }
  var q = p + nc * (h - P.g.z); var qq = pp + nc * (hp - P.g.z);
  if (sleeve && P.o.z > 0.0) {
    //                                                                                                        
    //                                                                   
    let vv = P.n.x + t.y * P.n.y;
    let k = smoothstep(P.m.x - 0.07, P.m.x, vv);
    if (k > 0.0) {
      let c = P.o.z * here * (1.0 - 0.75 * smoothstep(0.45, 0.475, vv));
      let lim = mix(0.025, -c, k);
      let n0 = normalize(mix(mix(cn(o00), cn(o10), fu), mix(cn(o01), cn(o11), fu), fv) + vec3f(1e-9));
      let back = max(dot(q - p0, n0) - lim, 0.0);
      q -= n0 * back; qq -= n0 * back;
    }
  }
  if (sleeve && P.g.w > 0.0) { let xl = select(vec3f(0), nc * max(sf(xo + 3u) * g0, 0.0), x13); q = x13clip_seat(q, xl); qq = x13clip_seat(qq, xl); }
  let v = P.a.z + id;
  oPos[v * 3u] = q.x; oPos[v * 3u + 1u] = q.y; oPos[v * 3u + 2u] = q.z;
  oPrev[P.a.w + id] = vec4f(qq, 0.0);
  let at = v * 8u;
  oAttr[at + 2u] = bitcast<u32>(edgeOut);
  oAttr[at + 3u] = packN(nn);
  oAttr[at + 6u] = u32(saturate(aoOut) * 65535.0 + 0.5);
  //                                                                                    
  if (sleeve) { oAttr[at + 5u] = pack2x16float(vec2f(min(P.f.y, 1.0) + 2.0 * clamp(round((P.o.w - 0.5) * 10.0), 0.0, 15.0), -1.0 - min(P.n.w, 1.0) - 2.0 * round(P.o.y * 10.0))); }
}
`;
