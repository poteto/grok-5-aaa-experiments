import { textures } from '../../lib/texkit.js';
const G = globalThis;
const ST = (G.__x13pack ||= { on: false });
if (!ST.on && G.__texkitReg && !G.__texkitReg.sealed && !G.__cfg?.tex?.off && typeof document !== 'undefined') {
  textures('x13pack', {
    sewn: {
      src: new URL('../x13/pack/assets/sewn.bin', import.meta.url),
      width: 1024,
      height: 1024,
      layers: 4,
      format: 'rgba8',
      wrap: 'clamp',
      compress: false,
      fallback: [0.5, 0.5, 0.5, 0.5],
    },
  });
  ST.on = true;
}
const live = () => {
  const R = G.__texkitReg;
  if (!ST.on || !R?.sets?.get('x13pack')?.maps.has('sewn')) return false;
  if (R.sealed && R.live) return R.live.maps.some((m) => m.set === 'x13pack' && !m.lost) && R.live.groups.length > 0;
  return true;
};
const CODE = `
fn x13pack_calm(F: GwFrame, C: ptr<function, GwCloth>) {
  if (F.zone != 1u) { return; }
  let p = F.p; let an = abs(F.n);
  if (an.x > an.z && an.x > an.y * 0.8) { (*C).cg *= 0.8; (*C).ch *= 0.8; return; }
  if (an.y > an.z && p.y > 0.3) { (*C).sd = 1.0; (*C).tone = 0.0; (*C).loose = 0.3; (*C).dir = 0.5; return; }
  if (p.z < -0.11) { return; }
  (*C).cg *= 0.60000; (*C).ch *= 0.60000;
  if (p.y > 0.13) { (*C).sd = p.y - 0.13; (*C).sn = vec2f(0.0, 1.0); (*C).along = p.x; (*C).tape = 0.008; }
}
struct x13pack_M { uv: vec2f, lo: vec2f, hi: vec2f, sc: f32, l: u32, u: vec3f, v: vec3f, on: f32 };
fn x13pack_h(t: vec4f) -> f32 { return (t.w * 255.0 - 128.0) / 127.0 * 0.016; }
fn x13pack_fill(n: vec3f, n0: vec3f, l: vec3f, kv: f32, facing: f32, hidden: f32) -> f32 { return facing * (dot(n, l) - dot(n0, l)) - hidden * (1.0 - kv); }
fn x13pack_lim(s: f32, lim: f32) -> f32 { return lim * s / sqrt(lim * lim + s * s); }
fn x13pack_tap(M: x13pack_M, d: vec2f, gx: vec2f, gy: vec2f) -> f32 { return x13pack_h(tx_layer(TX_x13pack_sewn, clamp(M.uv + d * M.sc, M.lo, M.hi), M.l, gx, gy)); }
fn x13pack_apply(o0: MkOut, i: MkIn, V: vec3f, x: MkExtra, Fr: GwFrame, kind: u32, f: f32) -> MkOut {
  var o = o0;
  let zn = Fr.zone;
  if (!(zn == 1u || zn == 2u || zn == 4u || zn == 6u) || f > 0.009) { return o; }
  let mode = (x.user.x >> 18u) & 63u;
  let p = Fr.p; let an = abs(Fr.n);
  let cloth = kind == 2u || kind == 13u;
  var M: x13pack_M; M.on = 0.0;
  var gen = false; var deck = false;
  if (zn == 1u) {
    if (!cloth) { return o; }
    if (mode == 3u || mode == 4u) {
      if (an.x > an.z && an.x > an.y * 0.8) { if (p.x > 0.0) { M.uv = vec2f(0.57617, 0.00781) + (p.zy - vec2f(-0.23200, -0.41000)) * 0.781250; M.sc = 0.781250; M.l = 0u; M.lo = vec2f(0.57617, 0.00781); M.hi = vec2f(0.76758, 0.64844); M.u = vec3f(0.0, 0.0, 1.0); M.v = vec3f(0.0, 1.0, 0.0); M.on = 1.0; } else { M.uv = vec2f(0.78125, 0.00781) + (p.zy - vec2f(-0.23200, -0.41000)) * 0.781250; M.sc = 0.781250; M.l = 0u; M.lo = vec2f(0.78125, 0.00781); M.hi = vec2f(0.97266, 0.64844); M.u = vec3f(0.0, 0.0, 1.0); M.v = vec3f(0.0, 1.0, 0.0); M.on = 1.0; } }
      else if (an.y > an.z) { if (p.y > 0.3) { M.uv = vec2f(0.00781, 0.57813) + (p.xz - vec2f(-0.21500, -0.20500)) * 0.976563; M.sc = 0.976563; M.l = 0u; M.lo = vec2f(0.00781, 0.57813); M.hi = vec2f(0.42773, 0.78320); M.u = vec3f(1.0, 0.0, 0.0); M.v = vec3f(0.0, 0.0, 1.0); M.on = 1.0; } }
      else if (p.z < -0.11) { M.uv = vec2f(0.23438, 0.00781) + (p.xy - vec2f(-0.28500, -0.41000)) * 0.610352; M.sc = 0.610352; M.l = 2u; M.lo = vec2f(0.23438, 0.00781); M.hi = vec2f(0.58301, 0.50879); M.u = vec3f(1.0, 0.0, 0.0); M.v = vec3f(0.0, 1.0, 0.0); M.on = 1.0; }
      else { M.uv = vec2f(0.00781, 0.00781) + (p.xy - vec2f(-0.28500, -0.16000)) * 0.976563; M.sc = 0.976563; M.l = 0u; M.lo = vec2f(0.00781, 0.00781); M.hi = vec2f(0.56445, 0.56445); M.u = vec3f(1.0, 0.0, 0.0); M.v = vec3f(0.0, 1.0, 0.0); M.on = 1.0; }
      M.on *= smoothstep(0.02, 0.25, abs(an.x - max(an.z, an.y * 0.8)) + select(0.0, 1.0, an.x < 0.3));
    } else if (mode == 0u && p.z > 0.012 && abs(p.x) < 0.105 && p.y > -0.035 && an.z > 0.3) { M.uv = vec2f(0.28320, 0.75195) + (p.xy - vec2f(-0.10500, -0.03500)) * 0.976563; M.sc = 0.976563; M.l = 2u; M.lo = vec2f(0.28320, 0.75195); M.hi = vec2f(0.48828, 0.97656); M.u = vec3f(1.0, 0.0, 0.0); M.v = vec3f(0.0, 1.0, 0.0); M.on = 1.0; }
  } else if (zn == 2u) {
    if (!cloth || mode != 1u) { return o; }
    if (an.x > 0.6 && Fr.n.x * p.x > 0.0) { M.uv = vec2f(0.00781, 0.00781) + (p.zy - vec2f(-0.23200, -0.59000)) * 0.781250; M.sc = 0.781250; M.l = 2u; M.lo = vec2f(0.00781, 0.00781); M.hi = vec2f(0.22070, 0.53125); M.u = vec3f(0.0, 0.0, 1.0); M.v = vec3f(0.0, 1.0, 0.0); M.on = 1.0; }
    else if (an.z > 0.6 && p.y < -0.4) { M.uv = vec2f(0.00781, 0.79688) + (p.xy - vec2f(-0.32000, -0.59000)) * 0.976563; M.sc = 0.976563; M.l = 0u; M.lo = vec2f(0.00781, 0.79688); M.hi = vec2f(0.63281, 0.98730); M.u = vec3f(1.0, 0.0, 0.0); M.v = vec3f(0.0, 1.0, 0.0); M.on = 1.0; }
    else { gen = true; }
  } else if (zn == 4u) {
    if ((cloth && (mode == 1u || mode == 5u || mode == 6u)) || kind == 7u) {
      if (Fr.n.z > 0.6) { M.uv = vec2f(0.59570, 0.00781) + (p.xy - vec2f(-0.17000, -0.11500)) * 1.085069; M.sc = 1.085069; M.l = 2u; M.lo = vec2f(0.59570, 0.00781); M.hi = vec2f(0.97559, 0.25781); M.u = vec3f(1.0, 0.0, 0.0); M.v = vec3f(0.0, 1.0, 0.0); M.on = 1.0; }
      else if (an.x > 0.6) { M.uv = vec2f(0.59570, 0.27148) + (p.zy - vec2f(-0.00500, -0.11500)) * 1.220703; M.sc = 1.220703; M.l = 2u; M.lo = vec2f(0.59570, 0.27148); M.hi = vec2f(0.77930, 0.55273); M.u = vec3f(0.0, 0.0, 1.0); M.v = vec3f(0.0, 1.0, 0.0); M.on = 1.0; }
      else if (Fr.n.y > 0.6) { M.uv = vec2f(0.23438, 0.56641) + (p.xz - vec2f(-0.17000, -0.00500)) * 1.085069; M.sc = 1.085069; M.l = 2u; M.lo = vec2f(0.23438, 0.56641); M.hi = vec2f(0.61426, 0.72949); M.u = vec3f(1.0, 0.0, 0.0); M.v = vec3f(0.0, 0.0, 1.0); M.on = 1.0; }
      else if (mode == 6u) { M.uv = vec2f(0.59570, 0.00781) + (p.xy - vec2f(-0.17000, -0.11500)) * 1.085069; M.sc = 1.085069; M.l = 2u; M.lo = vec2f(0.59570, 0.00781); M.hi = vec2f(0.97559, 0.25781); M.u = vec3f(1.0, 0.0, 0.0); M.v = vec3f(0.0, 1.0, 0.0); M.on = 1.0; }
    } else if (kind == 3u && Fr.n.y > 0.9 && p.y > 0.115 && abs(p.x) < 0.1) { { M.uv = vec2f(0.23438, 0.56641) + (p.xz - vec2f(-0.17000, -0.00500)) * 1.085069; M.sc = 1.085069; M.l = 2u; M.lo = vec2f(0.23438, 0.56641); M.hi = vec2f(0.61426, 0.72949); M.u = vec3f(1.0, 0.0, 0.0); M.v = vec3f(0.0, 0.0, 1.0); M.on = 1.0; } deck = true; }
    else if (kind == 3u || kind == 10u) { gen = true; }
  } else if (cloth) {
    let sg = select(-1.0, 1.0, p.x > 0.0); let mir = vec3f(sg, 1.0, 1.0);
    let ax = vec3f(0.97815, 0.00000, -0.20791) * mir; let ay = vec3f(-0.03610, 0.98481, -0.16985) * mir; let az = vec3f(0.20475, 0.17365, 0.96329) * mir;
    let d = p - vec3f(0.14 * sg, 0.135, 0.34);
    let q = vec3f(dot(d, ax), dot(d, ay), dot(d, az)); let n = vec3f(dot(Fr.n, ax), dot(Fr.n, ay), dot(Fr.n, az)); let a = abs(n);
    if (all(abs(q) < vec3f(0.095, 0.075, 0.05)) && sg > 0.0) {
      if (a.z >= a.x && a.z >= a.y) { M.uv = vec2f(0.62500, 0.56641) + (q.xy - vec2f(-0.09200, -0.07200)) * 1.395089; M.sc = 1.395089; M.l = 2u; M.lo = vec2f(0.62500, 0.56641); M.hi = vec2f(0.88184, 0.76758); M.u = ax; M.v = ay; M.on = 1.0; }
      else if (a.y >= a.x) { M.uv = vec2f(0.50781, 0.78125) + (q.xz - vec2f(-0.09200, -0.04200)) * 1.395089; M.sc = 1.395089; M.l = 2u; M.lo = vec2f(0.50781, 0.78125); M.hi = vec2f(0.76465, 0.90137); M.u = ax; M.v = az; M.on = 1.0; }
      else { M.uv = vec2f(0.79102, 0.27344) + (q.zy - vec2f(-0.04200, -0.07200)) * 1.220703; M.sc = 1.220703; M.l = 2u; M.lo = vec2f(0.79102, 0.27344); M.hi = vec2f(0.89648, 0.44922); M.u = az; M.v = ay; M.on = 1.0; }
    } else { gen = true; }
  } else if (kind == 3u || kind == 10u || kind == 7u) { gen = true; }
  if (gen) {
    var q = p.xy; var qu = vec3f(1.0, 0.0, 0.0); var qv = vec3f(0.0, 1.0, 0.0);
    if (an.x > an.y && an.x > an.z) { q = p.zy; qu = vec3f(0.0, 0.0, 1.0); } else if (an.y > an.z) { q = p.xz; qv = vec3f(0.0, 0.0, 1.0); }
    q = (abs(fract(q / 0.5 + 0.37) * 2.0 - 1.0)) * 0.25;
    { M.uv = vec2f(0.00781, 0.74219) + (q - vec2f(0.00000, 0.00000)) * 0.976563; M.sc = 0.976563; M.l = 2u; M.lo = vec2f(0.00781, 0.74219); M.hi = vec2f(0.25781, 0.99219); M.u = qu; M.v = qv; M.on = 1.0; }
  }
  if (M.on <= 0.0 || any(M.uv < M.lo) || any(M.uv > M.hi)) { return o; }
  let k = M.on * (1.0 - smoothstep(0.005, 0.009, f));
  let dx3 = gw_in(Fr.cs, i.dpx) / Fr.sc; let dy3 = gw_in(Fr.cs, i.dpy) / Fr.sc;
  let gx = vec2f(dot(dx3, M.u), dot(dx3, M.v)) * M.sc; let gy = vec2f(dot(dy3, M.u), dot(dy3, M.v)) * M.sc;
  let B = tx_layer(TX_x13pack_sewn, M.uv, M.l + 1u, gx, gy);
  let wear = B.w * k;
  if (cloth && mode == 6u) {
    //                                                                                           
    o.s.albedo *= mix(vec3f(1.0), vec3f(0.87) * (1.0 - 0.3 * wear), k);
    return o;
  }
  if (!cloth) {
    //                                            
    let dark = 1.0 - smoothstep(0.25, 0.5, o.s.albedo.g);
    if (kind == 7u) {
      if (zn == 4u) { o.s.albedo *= mix(vec3f(1.0), vec3f(0.84, 0.85, 0.9) * (1.0 - 0.3 * wear), k); }
      else { o.s.albedo *= 1.0 - 0.35 * wear; }
      return o;
    }
    var w2 = wear * select(0.8, 1.0, zn == 6u);
    var cut = 0.0;
    if (deck) { cut = saturate((1.0 - B.x * 1.275) * 1.1); }
    if (zn == 6u && i.uv.x > 64.0) {
      let kk = floor(i.uv) - 64.0; let lc = fract(i.uv) - 0.3; let ln = kk * 0.002;
      if (kk.x > 0.5 && kk.y > 0.5) {
        let c0 = lc - ln * 0.5; let hs = ln * 0.5;
        let ed = min(hs.x - abs(c0.x), hs.y - abs(c0.y));
        let mn = min(ln.x, ln.y); let mx = max(ln.x, ln.y);
        let aa = max(f, 0.0006);
        //                               
        w2 = max(w2, (1.0 - smoothstep(0.001, 0.004 + aa, ed)) * (0.35 + 0.65 * wear));
        if (mn > 0.028 && mx < 0.12) {
          //                                                         
          let sc = length(c0 * vec2f(1.0, sign(c0.x * c0.y + 1e-9)) - (hs - 0.007));
          let hd = 1.0 - smoothstep(0.0032 - aa, 0.0032 + aa, sc);
          let rim = 1.0 - smoothstep(0.0, 0.0012 + aa, abs(sc - 0.0042));
          cut = max(hd * 0.7, rim * 0.5);
          let al = select(c0.yx, c0, ln.x > ln.y);
          let sl = length(vec2f(max(abs(al.x) - mx * 0.18, 0.0), al.y)) - 0.0028;
          cut = max(cut, (1.0 - smoothstep(-aa, aa, sl)) * 0.75);
        } else if (mn > 0.012) {
          let al = select(c0.yx, c0, ln.x > ln.y);
          let sl = length(vec2f(max(abs(al.x) - mx * 0.3, 0.0), al.y)) - min(0.0025, mn * 0.15);
          cut = (1.0 - smoothstep(-aa, aa, sl)) * 0.6 * step(0.05, mx);
        }
      }
    }
    var m = mix(o.s.albedo, mix(o.s.albedo * 0.62, o.s.albedo * 1.7 + 0.08, dark), w2);
    m *= 1.0 - 0.8 * cut * k;
    o.s.albedo = m; o.s.rough = clamp(o.s.rough + 0.1 * w2, 0.05, 1.0);
    o.selfShadow = max(o.selfShadow, 0.5 * cut * k); o.occl *= 1.0 - 0.5 * cut * k;
    return o;
  }
  let A = tx_layer(TX_x13pack_sewn, M.uv, M.l, gx, gy);
  let g = (A.xy * 255.0 - 128.0) / 127.0 * 1.2;
  let cav = (A.z * 255.0 - 128.0) / 127.0;
  let h0 = x13pack_h(A);
  let toW = transpose(x.toWorld);
  let L = normalize(toW * normalize(OF.sun.xyz));
  let n0 = i.ng;
  let nl = dot(n0, L);
  let lit = smoothstep(-0.05, 0.3, nl);
  let U = gw_out(Fr.cs, M.u); let W = gw_out(Fr.cs, M.v);
  var g3 = U * g.x + W * g.y; g3 -= n0 * dot(g3, n0);
  //                                                       
  let up = normalize(toW * gr_up);
  var Fl = -L - up * 0.6 + V * 0.35;
  Fl = normalize(Fl - n0 * dot(Fl, n0) * 0.6 + 1e-5);
  let nr = normalize(n0 - g3);
  var kv = 1.0;
  let fd = vec2f(dot(Fl, U), dot(Fl, W));
  if (lit < 1.0 && !gen) { let dh = x13pack_tap(M, fd / max(length(fd), 0.2) * 0.009, gx, gy) - h0; kv = 1.0 - saturate((dh - 0.001) / 0.006); }
  let shade = x13pack_fill(nr, n0, Fl, kv, 1.40000, 0.50000) + cav * 0.85000 + 0.06000;
  let sunny = x13pack_fill(nr, n0, L, 1.0, 0.70000, 0.0) + cav * 0.60000 + 0.03000;
  let boost = select(1.0, 1.50000, zn >= 4u);
  let gain = exp2(x13pack_lim(mix(shade, sunny, lit) * boost, 1.00000 * mix(1.0, 1.3, boost - 1.0)) * k);
  //                   
  let tone = B.x * 255.0 / 200.0; let warm = (B.y * 255.0 - 128.0) / 127.0;
  var c = o.s.albedo * mix(1.0, tone, k);
  c *= mix(vec3f(1.0), select(vec3f(0.93, 0.95, 1.08), vec3f(1.0, 0.9, 0.72), warm > 0.0), abs(warm) * k);
  c *= 1.0 - 0.26000 * wear;
  let hard = B.z * k;
  c = mix(c, c * vec3f(0.95, 0.97, 1.0), hard);
  o.s.metal = max(o.s.metal, hard * 0.60000);
  o.s.rough = mix(o.s.rough, 0.6, hard);
  o.s.sheen *= 1.0 - hard;
  o.s.albedo = min(c * gain, vec3f(1.0));
  //                                                 
  var gn = g3 * 0.80000 * mix(0.30000, 1.0, smoothstep(0.1, 0.6, nl)) * k;
  let gl = length(gn); gn *= 0.55000 / sqrt(0.30250 + gl * gl);
  var nn = normalize(o.s.n - gn);
  let nv = dot(nn, V); if (nv < 0.05) { nn = normalize(nn + V * (0.05 - nv)); }
  o.s.n = nn;
  let occ = saturate(-cav) * k;
  o.occl *= 1.0 - 0.35 * occ; o.s.cavity *= 1.0 - 0.35 * occ;
  var sh = occ * 0.3;
  if (nl > 0.0 && nl < 0.95 && !gen) {
    let ld = vec2f(dot(L, U), dot(L, W)); let ll = max(length(ld), 1e-3);
    let rise = max(nl, 0.25) / ll; let dir = ld / ll;
    var r = 0.003;
    for (var s = 0; s < 3; s++) { let dh = x13pack_tap(M, dir * r, gx, gy) - h0 - rise * r; sh = max(sh, saturate((dh - 0.0005) / (0.002 + r * 0.3)) * 0.60000); r *= 2.0; }
    sh *= k * smoothstep(0.0, 0.15, nl);
  }
  o.selfShadow = max(o.selfShadow, sh);
  return o;
}
`;
export function x13packCode() {
  return live()
    ? CODE
    : '\nfn x13pack_calm(F: GwFrame, C: ptr<function, GwCloth>) {}\nfn x13pack_apply(o0: MkOut, i: MkIn, V: vec3f, x: MkExtra, Fr: GwFrame, kind: u32, f: f32) -> MkOut { return o0; }\n';
}
