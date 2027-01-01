//
//

const NOISE = /* wgsl */ `
fn hh(p: vec2u) -> u32 { var v = p.x * 1664525u + p.y * 1013904223u; v ^= v >> 16u; v *= 0x7feb352du; v ^= v >> 15u; v *= 0x846ca68bu; v ^= v >> 16u; return v; }
fn hq(p: vec2i, n: vec2i, s: u32) -> vec2f { let q = vec2u(((p % n) + n) % n); let a = hh(q + vec2u(s * 7919u, s * 104729u)); return vec2f(f32(a & 65535u), f32(a >> 16u)) / 65535.0; }
fn gr(p: vec2i, n: vec2i, s: u32, f: vec2f) -> f32 { let a = hq(p, n, s).x * 6.2831853; return dot(vec2f(cos(a), sin(a)), f); }
fn gn(uv: vec2f, n: vec2i, s: u32) -> f32 {
  let p = uv * vec2f(n); let i = vec2i(floor(p)); let f = fract(p); let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(gr(i, n, s, f), gr(i + vec2i(1, 0), n, s, f - vec2f(1, 0)), w.x),
             mix(gr(i + vec2i(0, 1), n, s, f - vec2f(0, 1)), gr(i + vec2i(1, 1), n, s, f - vec2f(1, 1)), w.x), w.y);
}
//                     
fn fbm(uv: vec2f, n0: vec2i, oct: i32, gain: f32, s: u32) -> f32 {
  var a = 0.5; var t = 0.0; var w = 0.0; var n = n0;
  for (var i = 0; i < oct; i++) { t += a * gn(uv + vec2f(f32(i) * 0.1371, f32(i) * 0.2917), n, s + u32(i)); w += a * a; a *= gain; n *= 2; }
  return t / sqrt(w) * 4.2;
}
//                                  
fn vor(uv: vec2f, n: vec2i, s: u32) -> vec3f {
  let p = uv * vec2f(n); let i = vec2i(floor(p)); let f = fract(p); var m = 9.0; var m2 = 9.0; var id = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec2i(x, y); let h = hq(i + o, n, s); let d = vec2f(o) + 0.1 + 0.8 * h - f; let l = dot(d, d);
    if (l < m) { m2 = m; m = l; id = fract(h.x * 13.7 + h.y * 5.3); } else if (l < m2) { m2 = l; } } }
  return vec3f(sqrt(m), sqrt(m2), id);
}
//                                                                                
fn domes(uv: vec2f, n: vec2i, s: u32, rad: f32) -> vec2f {
  let p = uv * vec2f(n); let i = vec2i(floor(p)); let f = fract(p); var best = vec2f(0.0, 1.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec2i(x, y); let h = hq(i + o, n, s); let h2 = hq(i + o, n, s + 77u);
    let r = rad * (0.55 + 0.8 * h2.y); let d = (vec2f(o) + h - f) / r;
    let k = sqrt(saturate(1.0 - dot(d, d)));
    if (k * (1.2 - h2.x * 0.6) > best.x * (1.2 - best.y * 0.6)) { best = vec2f(k, h2.x); }
  } }
  return best;
}
`;

//
export const TILE0 =
  NOISE +
  /* wgsl */ `
@group(0) @binding(0) var o: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn tile0(@builtin(global_invocation_id) g: vec3u) {
  let uv = (vec2f(g.xy) + 0.5) / vec2f(textureDimensions(o));
  let e = vec2f(fbm(uv, vec2i(8), 5, 0.55, 11u), fbm(uv, vec2i(8), 5, 0.55, 21u));
  let e2 = vec2f(fbm(uv, vec2i(32), 4, 0.6, 23u), fbm(uv, vec2i(32), 4, 0.6, 27u));
  let fine = fbm(uv, vec2i(128), 3, 0.6, 31u);
  let mid = fbm(uv, vec2i(16), 6, 0.62, 35u);
  //                                
  let q = uv + e * 0.006 + e2 * 0.005;
  let c1 = vor(q, vec2i(12), 1u); let c2 = vor(q, vec2i(28), 2u); let c3 = vor(q, vec2i(64), 3u); let c4 = vor(q, vec2i(150), 4u);
  let p1 = sqrt(saturate(1.0 - c1.x * c1.x * 1.6)) * (0.6 + 0.6 * c1.z); let p2 = sqrt(saturate(1.0 - c2.x * c2.x * 1.6)) * (0.6 + 0.6 * c2.z);
  let p3 = sqrt(saturate(1.0 - c3.x * c3.x * 1.6)) * (0.6 + 0.6 * c3.z); let p4 = sqrt(saturate(1.0 - c4.x * c4.x * 1.6));
  let puff = saturate(0.5 + (p1 * 0.35 + p2 * 0.3 + p3 * 0.22 + p4 * 0.13 - 0.55) * 1.5 + mid * 0.08);
  let grain = saturate(0.5 + (p3 * 0.45 + p4 * 0.55 - 0.6) * 1.4 + fine * 0.1);
  //                                                           
  let qc = uv + e * 0.01 + e2 * 0.003;
  let k1 = vor(qc, vec2i(8), 12u); let k2 = vor(qc + e2 * 0.004, vec2i(28), 13u);
  let plate = smoothstep(0.0, 0.8, k1.y - k1.x) * (0.7 + 0.3 * k1.z);
  let sub = saturate(1.0 - k2.x * 1.3);
  let closed = saturate(plate * 0.55 + sub * 0.25 + (p3 - 0.5) * 0.15 + mid * 0.06 + 0.12);
  //                                                                  
  let o1 = vor(uv + e * 0.02 + e2 * 0.006, vec2i(8), 15u);
  let wall = 1.0 - smoothstep(0.0, 0.42, o1.y - o1.x);
  let brk = smoothstep(-1.2, 1.0, fbm(uv, vec2i(14), 3, 0.5, 41u));
  let open = saturate(wall * (0.2 + 0.9 * brk) + 0.1 * mid);
  textureStore(o, g.xy, vec4f(puff, grain, closed, open));
}`;

//
export const TILE1 =
  NOISE +
  /* wgsl */ `
@group(0) @binding(0) var o: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn tile1(@builtin(global_invocation_id) g: vec3u) {
  let uv = (vec2f(g.xy) + 0.5) / vec2f(textureDimensions(o));
  let w = vec2f(fbm(uv, vec2i(4), 4, 0.5, 51u), fbm(uv, vec2i(4), 4, 0.5, 61u));
  let r = fbm(uv + w * 0.015, vec2i(4), 9, 0.58, 71u);
  let s = fbm(uv + w * 0.01, vec2i(3), 3, 0.5, 81u);
  let fq = uv + vec2f(w.x * 0.02, w.y * 0.012);
  let fib = fbm(fq, vec2i(3, 8), 7, 0.6, 91u) * 0.8 + fbm(fq, vec2i(5, 28), 5, 0.6, 101u) * 0.35;
  let a2 = fbm(uv + w.yx * 0.02, vec2i(6), 7, 0.55, 111u);
  textureStore(o, g.xy, saturate(vec4f(0.5 + r * 0.17, 0.5 + s * 0.17, 0.5 + fib * 0.2, 0.5 + a2 * 0.17)));
}`;

export const GSLOTS = [
  'rect',
  'sun',
  'wind',
  'f0',
  'f1',
  'f2',
  'f3',
  'amt',
  'amt2',
  'mask',
  'seed',
  'lit',
  'more',
  'more2',
];
//
//
//
//
//

const GHEAD = /* wgsl */ `
struct G { ${GSLOTS.map((s) => s + ': vec4f').join(', ')} };
@group(0) @binding(0) var<uniform> u: G;
`;

//
//
export const GEN =
  GHEAD +
  NOISE +
  /* wgsl */ `
@group(0) @binding(1) var rep: sampler;
@group(0) @binding(2) var T0: texture_2d<f32>;
@group(0) @binding(3) var T1: texture_2d<f32>;
@group(0) @binding(4) var cl: sampler;
@group(0) @binding(5) var MK: texture_2d<f32>;
@group(0) @binding(6) var o0: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var o1: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(8) var NT: texture_2d<f32>;
@group(0) @binding(9) var<storage, read> CAL: vec4f;
var<private> tx: f32;
fn lodOf(km: f32) -> f32 { return max(log2(tx / km * 2048.0), 0.0); }
fn t0(p: vec2f, km: f32) -> vec4f { return textureSampleLevel(T0, rep, p / km, lodOf(km)); }
fn t1(p: vec2f, km: f32) -> vec4f { return textureSampleLevel(T1, rep, p / km, lodOf(km)); }
fn nt(p: vec2f, km: f32) -> vec4f { return textureSampleLevel(NT, rep, p / km, lodOf(km)); }
fn nz(v: f32) -> f32 { return (v - 0.5) / 0.17; }
fn fb(v: f32) -> f32 { return (v - 0.5) * 5.0; }
const M1 = mat2x2f(0.8, 0.6, -0.6, 0.8);
const M2 = mat2x2f(0.28, -0.96, 0.96, 0.28);
fn h4(p: vec2i, s: u32) -> vec4f {
  let a = hh(vec2u(p + 65536) + vec2u(s * 7919u, s * 104729u)); let b = hh(vec2u(a, s + 17u));
  return vec4f(f32(a & 65535u), f32(a >> 16u), f32(b & 65535u), f32(b >> 16u)) / 65535.0;
}

//                                                                        
fn front(p: vec2f, a: vec4f, b: vec4f) -> vec4f {
  let d = p - a.xy; let n = a.zw; let t = vec2f(-n.y, n.x);
  let al = dot(d, t); let s = al / b.y;
  let ac = dot(d, n) - b.z * s * s * b.y;
  return vec4f(ac / b.x, (1.0 - smoothstep(0.5, 1.3, abs(s))) * b.w, al, ac);
}

//                                                                                                               
fn blobs(p: vec2f, cw: f32, dens: f32, s: u32, rad: f32) -> f32 {
  let q = p / cw; let i = vec2i(floor(q)); let f = fract(q);
  var sum = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec2i(x, y); let h = h4(i + o, s);
    let grow = smoothstep(h.z, h.z + 0.4, dens * 1.2);
    if (grow <= 0.0) { continue; }
    let r = rad * (0.35 + 1.1 * h.w * h.w) * grow;
    let d = (vec2f(o) + 0.1 + 0.8 * h.xy - f) / max(r, 0.01);
    let k = saturate(1.0 - dot(d, d));
    sum += k * k * (0.6 + 0.8 * h.w);
  } }
  return sum;
}

@compute @workgroup_size(8, 8) fn gen(@builtin(global_invocation_id) g: vec3u) {
  let N = vec2f(textureDimensions(o0));
  tx = u.rect.w;
  let p = u.rect.xy + (vec2f(g.xy) + 0.5) / N * u.rect.z;
  let so = u.seed.xy; let es = u.wind.w; let fk = u.amt2.w;
  let wd = u.wind.xy; let wn = vec2f(-wd.y, wd.x);
  let pw = vec2f(dot(p, wd), dot(p, wn)); //                       

  //                                        
  let A = nt(p + so, fk);
  let w = (A.ba - 0.5) * 220.0 * (fk / 4200.0);
  let B = nt(M1 * (p + w) + so.yx, fk / 4.3);
  let f = A.r * 0.55 + B.r * 0.45;
  let q = p + w * 0.25;
  let C = nt(M2 * q + so * 1.7, fk / 6.0);
  let D = nt(M1 * q + so * 2.3, fk / 15.0);
  let Ef = nt(q + so * 3.1, fk / 37.0);
  let det = (B.g - 0.55) + (C.g - 0.55) * 1.1 + (C.r - 0.48) * 0.4 + (D.g - 0.55) * 0.75 + (Ef.g - 0.55) * 0.45;

  let G1 = t1(p + so, 5200.0); let G2 = t1(M1 * p + so.yx, 3100.0);
  let warp = vec2f(nz(G1.r), nz(G1.a)) * 60.0 + vec2f(nz(G2.a), nz(G2.r)) * 25.0;
  let qw = p + warp;
  let H1 = t1(qw + so, 1300.0); let H2 = t1(M2 * qw + so * 1.7, 420.0);
  let nb = nz(H1.r); let nc = nz(H2.r);
  let tex = nb * 0.6 + nc * 0.4;

  let mu = (p - u.mask.xy) * u.mask.z;
  let mk = textureSampleLevel(MK, cl, mu, 0.0);
  let calm = mk.r * u.amt2.y;
  let far = mk.g; //                                    

  //                                                        
  let F0 = front(p + warp * 0.5, u.f0, u.f1);
  let Fs = front(p, u.f0, u.f1);
  let fl = vec2f(Fs.z, Fs.w + nz(G1.g) * 40.0 + nz(H1.g) * 12.0) + so;
  let streak = fb(t1(fl * vec2f(0.5, 1.0), 900.0).b);
  let streak2 = fb(t1(fl * vec2f(0.45, 1.0) + 700.0, 300.0).b);
  let streak3 = fb(t1(fl * vec2f(0.4, 1.0) + 1300.0, 110.0).b);
  let lane = fb(t1(fl * vec2f(0.6, 1.0) + 2100.0, u.wind.z * es * 12.0).b);

  var deck = 0.0; var core = 0.0; var closed = 0.0; var open = 0.0; var ci = 0.0; var pre = 0.0; var trail = 0.0;
  for (var i = 0; i < 2; i++) {
    var F = F0; if (i == 1) { F = front(qw, u.f2, u.f3); }
    let v = F.x + tex * 0.25 + streak * 0.12; let k = F.y * mix(1.0, saturate(1.0 + CAL.x * 0.5), far);
    deck = max(deck, k * smoothstep(0.35, -0.2, v) * smoothstep(-1.8, -0.9, v));
    core = max(core, k * smoothstep(0.5, 0.0, abs(v + 0.25)));
    closed = max(closed, k * smoothstep(-1.0, -1.6, v) * smoothstep(-3.2, -2.2, v));
    trail = max(trail, k * smoothstep(-1.6, -2.4, v) * smoothstep(-4.6, -3.2, v));
    open = max(open, k * smoothstep(-2.8, -3.6, v) * smoothstep(-5.2, -4.0, v));
    ci = max(ci, k * smoothstep(1.1, 0.0, F.x + tex * 0.3) * smoothstep(-1.3, -0.3, F.x));
    pre = max(pre, k * smoothstep(0.0, 0.4, v) * smoothstep(2.8, 1.0, v));
  }
  let Wd = t1(M2 * qw + so * 0.7 + 900.0, 4200.0);
  let sys = nz(Wd.r) * 0.8 + nz(t1(vec2f(pw.x * 0.5, pw.y) + warp + so, 2400.0).a) * 0.6 + tex * 0.3 - u.amt2.x + CAL.x;
  let cellish = smoothstep(0.2, 1.0, nz(Wd.a));
  deck = max(deck, far * smoothstep(0.4, 1.4, sys) * (1.0 - 0.6 * cellish));
  core = max(core, far * smoothstep(1.4, 2.4, sys));
  closed = max(closed, far * smoothstep(0.2, 0.9, sys) * cellish);
  open = max(open, far * smoothstep(-0.5, 0.3, sys) * smoothstep(1.0, 0.4, sys) * cellish);
  ci = max(ci, far * smoothstep(0.6, 1.8, sys + nz(G2.r) * 0.8) * 0.8);
  closed *= u.more.w;

  var cu = mk.b;
  let dbg = i32(u.seed.w);
  if (dbg > 0) { deck = select(0.0, 0.9, dbg == 1); core = deck * 0.5; closed = select(0.0, 1.0, dbg == 2); open = select(0.0, 1.0, dbg == 3); cu = select(0.0, 1.0, dbg == 4); ci = select(0.0, 1.0, dbg == 5); pre = 0.0; trail = select(0.0, 1.0, dbg == 6); }

  deck = saturate(deck * u.amt.w) * (1.0 - calm); core *= 1.0 - calm;
  closed = saturate(closed * u.amt.y) * (1.0 - calm); trail = saturate(trail * u.amt.y) * (1.0 - calm);
  open = saturate(open * u.amt.y) * (1.0 - calm) * select(smoothstep(-0.6, 0.8, nb + nz(H1.a) * 0.6), 1.0, dbg == 3);

  var tau = 0.0; var top = 0.0; var base = 0.0; var rel = 1.0;
  let ck = u.more.z * es;
  let P1 = t0(M1 * p + so, ck * 24.0);        //                     
  let P2 = t0(M2 * p + so * 1.3, ck * 80.0);  //                        

  //                                                                                   
  let th = 0.5 + (0.5 - deck) * u.more.x;
  let gate = smoothstep(0.0, 0.15, deck);
  let cn_ = nz(t1(M1 * qw + so * 2.2 + 300.0, 1600.0).g) * 0.8 + nz(H2.g) * 0.4;
  let conv = smoothstep(-0.1, 0.9, cn_ + core * 0.5 + u.more2.x);
  let x = f + det * mix(0.12, 0.26, conv) + streak * 0.04 + streak2 * 0.015 - th + 0.015;
  let deep = smoothstep(0.0, 0.18, x) * gate;
  if (gate > 0.0) {
    let body = smoothstep(-0.07, 0.14, x) * gate;
    //              
    let sheet = 0.5 + 0.5 * tanh(streak * 0.6 + streak2 * 0.5 + streak3 * 0.25 + nc * 0.3 + (D.r - 0.48) * 2.5);
    let deepS = smoothstep(-0.05, 0.3, x) * gate;
    let tS = body * (2.5 + 10.0 * deepS) * (0.2 + 1.9 * sheet * sheet * 1.2 + 0.1);
    let hS = smoothstep(-0.1, 0.25, x) * gate * max(2.5 + 3.0 * deepS + 2.2 * sheet + 1.2 * nz(H2.g), 1.0);
    //                 
    let lump = saturate(0.5 + det * 1.5 + (P2.r - 0.5) * 0.6 + (P1.r - 0.5) * 0.6);
    let meso = saturate(0.5 + (P2.r - 0.5) * 1.0 + (C.g - 0.55) * 2.5 + (B.g - 0.55) * 1.5);
    let tC = body * (2.0 + 16.0 * deep) * (0.2 + 2.0 * lump * lump);
    let hC = body * (2.5 + 3.0 * deep + 2.0 * lump + 3.0 * meso);
    var tower = 0.0;
    if (core * deep * u.amt2.z > 0.02) {
      let tw = blobs(p + (P2.rg - 0.5) * 14.0 * es + so, 60.0 * es, core * 0.6, 91u, 0.4);
      tower = saturate(tw) * (0.6 + 0.8 * P1.r) * deep * u.amt2.z * (0.3 + 0.7 * conv);
    }
    tau = mix(tS, tC, conv) + tower * 15.0;
    top = mix(hS, hC, conv) + tower * 5.0;
    rel = mix(0.5, 1.0, saturate(conv + tower));
    base = 0.8;
  }

  //                                                                                    
  var dens = 0.0; var env2 = 0.0;
  {
    let reg = nz(t1(M1 * qw + so * 3.1, 2600.0).r) + 0.5 * nb;
    var amt = smoothstep(0.3, 1.6, reg + CAL.x * 0.5 * far) * u.amt.x * mix(0.3, 1.0, far);
    amt = max(amt, pre * 1.0 * u.amt.x * smoothstep(-1.2, 0.8, nc * 0.6 + nb));
    amt = max(amt, cu * u.amt.x * smoothstep(-1.0, 0.8, nc * 0.6 + nb + select(0.0, 1.0, dbg == 4)));
    //                     
    amt = max(amt, smoothstep(-0.22, -0.04, x) * gate * 0.9 * u.amt.x);
    amt *= (1.0 - calm * 0.95) * (1.0 - saturate(closed * 2.0));
    if (amt > 0.01) {
      let pc = vec2f(pw.x * 0.6, pw.y) + warp * 0.3 + so * 1.1;
      let K1 = t1(pc, 600.0 * es); let K2 = t1(pc * vec2f(0.8, 1.0) + 400.0, 200.0 * es);
      //         
      let clump = smoothstep(-0.3, 1.2, nz(K1.r) * 0.8 + nz(K2.r) * 0.6);
      //                        
      let arc = (1.0 - smoothstep(0.0, 0.5, abs(nz(K1.a) + 0.25 * nz(K2.a)))) * smoothstep(-0.8, 0.6, nz(K2.r) + nc * 0.5);
      let row = smoothstep(0.0, 1.5, lane + nz(K2.r) * 0.6);
      let org = mix(max(clump, arc * 0.85), max(row, clump * 0.6), saturate(u.seed.z + 0.4 * nz(H1.a)));
      dens = saturate(amt * (0.08 + 1.0 * org));
      env2 = amt * smoothstep(-0.8, 1.0, nz(K1.r) + nz(K2.r) * 0.5);
    }
  }
  //                                   
  if (trail > 0.01) {
    let seg = nz(t1(fl * vec2f(0.3, 1.0) + 300.0, 300.0 * es).r);
    let td = trail * smoothstep(0.0, 1.5, lane * 1.1 + streak2 * 0.4 + seg * 0.7 + (trail - 0.6));
    dens = max(dens, saturate(td)); env2 = max(env2, trail * 0.5);
  }
  if (open > 0.01) {
    let O = t0(M2 * (p + warp * 0.1) + so, u.more.y * 8.0 * es);
    let od = saturate(O.a * 1.15) * smoothstep(0.0, 0.6, open + nc * 0.2) * (1.0 - saturate(deck * 2.0));
    dens = max(dens, od); env2 = max(env2, open * 0.5);
  }
  if (env2 > 0.01 || dens > 0.01) {
    let blur = smoothstep(0.3, 1.0, tx / ck);
    var c = 0.0;
    if (blur < 1.0 && dens > 0.01) {
      let pp = vec2f(pw.x * 0.9, pw.y) + (P2.rg - 0.5) * vec2f(ck * 0.6, ck * 0.3) + (vec2f(D.r, D.g) - 0.5) * ck * 1.5 + so;
      let b1 = blobs(pp, ck, dens * 0.7, 5u, 0.8);
      let b2 = blobs(pp + 31.0, ck * 2.5, dens * dens * 0.8, 6u, 0.8);
      let b3 = blobs(pp + 77.0, ck * 5.0, dens * dens * dens * 0.55, 7u, 0.7);
      let sum = b1 * 0.8 + b2 * 1.0 + b3 * (0.6 + P2.r);
      let er = (P1.r - 0.5) * 1.0 + (P2.r - 0.5) * 0.7 + (P1.g - 0.5) * 0.3 + (Ef.g - 0.55) * 2.0 + (D.g - 0.55) * 1.0;
      c = max(sum * max(1.0 + er, 0.2) + er * 0.2 * smoothstep(0.0, 0.5, sum) - 0.03, 0.0);
    }
    //                                      
    let sp = t0(M2 * p + so * 2.7, ck * 60.0);
    let speck = smoothstep(0.72, 1.0, sp.r * 0.6 + sp.g * 0.5) * env2 * u.more2.y;
    let haze = dens * dens * 0.5 * saturate(0.3 + (D.r - 0.48) * 4.0 + streak2 * 0.2);
    let tc = mix(smoothstep(0.0, 0.7, c) * 3.5 + c * 10.0 + c * c * 5.0, dens * 2.6, blur) + speck * 1.8 + haze;
    let hc = 1.0 + mix(min(sqrt(c) * 2.2, 5.0), dens, blur) + speck * 0.3;
    let own = smoothstep(0.5, 1.5, tc / max(tau, 0.01)) * (1.0 - smoothstep(2.0, 6.0, tau));
    top = mix(top, max(hc, top * 0.5), own); base = mix(base, 0.7, own); rel = mix(rel, 0.8, own);
    tau = max(tau, tc) + min(tau, tc) * 0.3;
  }

  //                  
  if (closed > 0.01) {
    let O = t0(fl * vec2f(0.8, 1.0) + so * 0.5, u.more.y * 8.0 * es);
    let edge = smoothstep(0.15, 0.8, closed + (O.b - 0.55) * 0.7 + det * 0.5 + streak * 0.25 + streak2 * 0.15);
    let t = edge * (1.5 + 20.0 * O.b * O.b) * (0.65 + 0.7 * saturate(0.5 + streak * 0.3 + det * 0.6));
    let own = smoothstep(0.5, 1.5, t / max(tau, 0.01)) * (1.0 - smoothstep(3.0, 8.0, tau));
    top = mix(top, 1.0 + 1.4 * O.b * edge, own); base = mix(base, 0.6, own); rel = mix(rel, 0.8, own);
    tau = max(tau, t) + min(tau, t) * 0.3;
  }

  //                                                          
  let soft = nz(t1(fl * vec2f(0.4, 1.0) + 900.0, 1400.0).g);
  let fib = B.a * 0.6 + C.a * 0.4;
  let veil = smoothstep(0.55, 0.85, fib * 0.6 + A.a * 0.55) * smoothstep(-0.2, 0.05, x) * gate * 0.4;
  let anvil = smoothstep(-0.08, 0.15, f - th + streak * 0.04) * gate * u.more2.z * saturate(0.6 + streak * 0.3 + streak2 * 0.15);
  let env = ci * u.amt.z * (1.0 - calm * 0.85) * smoothstep(-0.6, 1.2, nz(H1.a) + nb * 0.5 + mk.a * 1.0 + select(0.0, 1.0, dbg == 5));
  let sheetc = smoothstep(0.3, 2.6, env * 1.1 + soft * 0.35 + streak * 0.5 + streak2 * 0.25) * smoothstep(0.0, 0.7, env) * 0.6;
  let cir = saturate(max(sheetc, max(veil, anvil) * u.amt.z));

  textureStore(o0, g.xy, vec4f(min(tau, 60.0), top, cir, base));
  let S1 = t1(M2 * (p + warp * 2.0) + so * 4.1, 1800.0);
  let S2 = t1(vec2f(pw.x * 0.4, pw.y) + warp + so * 5.3, 900.0);
  textureStore(o1, g.xy, saturate(vec4f(0.5 + 0.3 * nz(S1.r) + 0.12 * nz(S1.a), 0.5 + 0.3 * nz(S2.r), 0.5 + 0.25 * nz(G2.a) + 0.2 * nz(S2.a) + 0.2 * (deck + pre * 0.5), rel)));
}`;

export const MIP16 = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn mip16(@builtin(global_invocation_id) g: vec3u) {
  let d = textureDimensions(dst); if (g.x >= d.x || g.y >= d.y) { return; }
  let i = vec2i(g.xy) * 2;
  textureStore(dst, g.xy, 0.25 * (textureLoad(src, i, 0) + textureLoad(src, i + vec2i(1, 0), 0) + textureLoad(src, i + vec2i(0, 1), 0) + textureLoad(src, i + vec2i(1, 1), 0)));
}`;

//
//
export const LIGHT =
  GHEAD +
  /* wgsl */ `
@group(0) @binding(1) var cl: sampler;
@group(0) @binding(2) var G0: texture_2d<f32>;
@group(0) @binding(3) var G1: texture_2d<f32>;
@group(0) @binding(4) var oA: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(5) var oB: texture_storage_2d<rgba8unorm, write>;
fn at(uv: vec2f, l: f32) -> vec4f { return textureSampleLevel(G0, cl, uv, l); }
fn op(t: f32) -> f32 { return 1.0 - exp(-t * 0.35); }
fn lodk(km: f32) -> f32 { return max(log2(km / u.rect.w), 0.0); }
@compute @workgroup_size(8, 8) fn light(@builtin(global_invocation_id) g: vec3u) {
  let N = vec2f(textureDimensions(oA)); let uv = (vec2f(g.xy) + 0.5) / N;
  let s = at(uv, 0.0); let w = textureSampleLevel(G1, cl, uv, 0.0);
  let k = u.sun.w; let tx = u.rect.w; let sd = u.sun.xy / u.rect.z; let sl = u.sun.z; let dk = u.lit.z;
  let a = op(s.r);
  var dir = 0.0; var amb = 0.0;
  if (a > 0.003) {
    //                                                             
    let h0 = at(uv, lodk(max(tx * 2.0, 1.2))).g * k;
    var occ = 0.0; var d = max(1.5, tx * 2.0);
    let reach = mix(60.0, 200.0, dk);
    let slope = clamp(sl, mix(0.35, 0.1, dk), 1.2);
    for (var i = 0; i < 11; i++) {
      let hi = at(uv + sd * d, lodk(d * 0.5)).g * k;
      let o1 = (hi - h0) / d * mix(0.8, 1.3, saturate(d / 30.0));
      occ = select(max(occ, o1), o1, i == 0);
      d *= 1.6; if (d > reach) { break; }
    }
    let rk = u.lit.y * mix(w.a, max(w.a, 0.7), dk);
    let rel = clamp(1.0 - occ / slope * rk, mix(0.45, 0.1, dk), mix(1.2, 1.5, dk));
    //                             
    var tr = 1.0; d = max(2.0, tx * 2.0);
    for (var i = 0; i < 18; i++) {
      let o = at(uv + sd * d, lodk(d * mix(0.2, 0.12, dk)));
      let over = o.g * k - (h0 + d * sl * mix(1.0, 0.6, dk));
      tr = min(tr, 1.0 - smoothstep(mix(0.0, -0.2, dk), mix(1.0, 0.6, dk) + d * mix(0.05, 0.03, dk), over) * saturate(o.r * 0.3));
      d *= 1.33;
    }
    let ms = mix(u.lit.x, 1.0, tr);
    let alb = 0.55 + 0.75 * s.r / (s.r + 8.0);
    dir = rel * ms * alb * (0.9 + 0.15 * saturate(s.g / 9.0));
    let around = at(uv, lodk(8.0)).g; let around2 = at(uv, lodk(30.0)).g;
    let ao = saturate(1.0 - max(around - s.g, 0.0) * 0.12 - max(around2 - s.g, 0.0) * 0.06);
    amb = (0.6 + 0.4 * ao) * alb;
  }
  //                                                  
  var sv = 1.0;
  {
    var acc = 0.0; var d = 0.5;
    let sls = max(sl, 0.05) / u.lit.w;
    for (var i = 0; i < 18; i++) {
      let ray = d * sls;
      if (ray > 16.0) { break; }
      let o = at(uv + sd * d, lodk(max(tx * 1.5, d * 0.12)));
      let thick = max(o.g - o.a, 0.8);
      let inside = smoothstep(o.a - 0.8, o.a + 0.3, ray) * (1.0 - smoothstep(o.g - 0.3, o.g + 0.5 + d * 0.02, ray));
      acc += inside * o.r * (d * 0.32 * sls) / thick;
      d *= 1.38;
    }
    sv = exp(-acc * 0.6);
  }
  let cs = at(uv + sd * min(10.0 / max(sl, 0.1), 80.0), lodk(10.0)).b;
  sv *= 1.0 - 0.3 * cs; dir *= 1.0 - 0.15 * cs;
  textureStore(oA, g.xy, vec4f(a, saturate(dir * a * 0.5), saturate(amb * a * 0.8), saturate(s.g / 16.0)));
  textureStore(oB, g.xy, vec4f(sv, s.b, w.r, saturate(w.g * 0.5 + w.b * 0.5)));
}`;
