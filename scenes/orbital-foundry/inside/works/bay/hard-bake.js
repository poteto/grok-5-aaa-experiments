export const HARD_CACHE = {
  size: 1024,
  layers: 6,
  mode: 'raw',
  wgsl: /* wgsl */ `
var<private> hb_n: i32 = 1;
fn hb_r(c: vec2i, s: u32) -> vec4f { let h = hh((bitcast<u32>(c.x) * 1597334677u) ^ ((bitcast<u32>(c.y) * 3812015801u) ^ (s * 2654435761u))); return vec4f(vec4u(h, h >> 8u, h >> 16u, h >> 24u) & vec4u(255u)) / 255.0; }
fn hb_w(c: vec2i, p: vec2i) -> vec2i { return (c + p * 4) % p; }
//                     
fn hb_v(uv: vec2f, p: vec2i, s: u32) -> f32 {
  let x = uv * vec2f(p); let i = vec2i(floor(x)); var f = fract(x); f = f * f * (3.0 - 2.0 * f);
  var o = 0.0;
  for (var k = 0; k < 3 + hb_n; k++) { let d = vec2i(k & 1, k >> 1); let w = mix(1.0 - f, f, vec2f(d)); o += hb_r(hb_w(i + d, p), s).x * w.x * w.y; }
  return o - 0.5;
}
fn hb_rbox(p: vec2f, h: vec2f, r: f32) -> f32 { let q = abs(p) - h + r; return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r; }
fn hb_tri(p: vec2f) -> f32 {
  let gp = p / 0.1; let f = fract(vec3f(gp.y * 1.1547005, gp.x + gp.y * 0.5773503, gp.x - gp.y * 0.5773503));
  let ad = abs(select(f - 1.0, f, f < vec3f(0.5))) * 0.0866;
  let s = exp(-ad / 0.005); return -0.005 * log(s.x + s.y + s.z + 1e-30) - 0.0115;
}
//                                   
fn hb_form(p: vec2f, L: u32, S: vec2f) -> vec3f {
  if (L == 5u) {
    let d = hb_tri(p);
    let h = 0.006 * (1.0 - smoothstep(-0.009, 0.001, d));
    return vec3f(h, 1.0, 1.0 - smoothstep(-0.0004, 0.0004, d));
  }
  let hull = L == 3u; let c = p - S * 0.5; let a = abs(c);
  let hb = S * 0.5 - select(vec2f(0.0), vec2f(0.046, 0.066), hull); let land = select(0.042, 0.03, hull); let inner = hb - land;
  let ph = select(0.0, inner.y * 0.5, hull);
  let f = hb_rbox(vec2f(a.x, a.y - ph), select(inner, vec2f(inner.x, ph - 0.028), hull), select(0.02, 0.03, hull));
  //                                                                                                                               
  let hh2 = select(vec2f(0.2), hb - land * 0.5, hull);
  let st = select(vec2f(0.1), vec2f(0.09), hull);
  let cc = min(round(a / st) * st, select(hh2, vec2f(0.27), hull));
  var bd = a - vec2f(hh2.x, cc.y); let b2 = a - vec2f(cc.x, hh2.y);
  if (!hull && dot(b2, b2) < dot(bd, bd)) { bd = b2; }
  let R = select(0.0075, 0.0065, hull); let seam = select(0.0035, 0.003, hull);
  let e = select(min(hb.x - a.x, hb.y - a.y), hb.y - a.y - 0.004, hull);
  let inside = 1.0 - smoothstep(-0.0006, 0.0006, f);
  var hgt = 0.009 * smoothstep(-0.014, 0.002, f);
  var tone = mix(1.08, 0.95, inside);
  let foot = 1.0 - smoothstep(0.0, 0.005, abs(f + 0.016));
  let occ = (1.0 - smoothstep(0.0, select(0.032, 0.05, hull), -f)) * inside;
  tone *= (1.0 - foot * 0.25) * (1.0 - occ * 0.12);
  if (hull) { //                                                      
    let up = (ph - 0.028) - (a.y - ph) * sign(c.y);
    tone *= 1.0 - 0.3 * inside * (1.0 - smoothstep(0.01, 0.07, up));
  }
  let gap = 1.0 - smoothstep(seam * 0.6, seam * 1.3, abs(e));
  hgt -= 0.004 * (1.0 - smoothstep(seam, seam + 0.007, abs(e)));
  tone *= 1.0 - gap * 0.7;
  var m = 0.5 * (1.0 - inside);
  let l = length(bd) / R;
  let ring = (1.0 - smoothstep(1.25, 1.45, l));
  tone *= 1.0 - ring * 0.4;
  let head = 1.0 - smoothstep(0.92, 1.08, l);
  hgt += sqrt(max(1.0 - l * l, 0.0)) * R * 0.7;
  let slot = (1.0 - smoothstep(0.12, 0.24, abs(bd.x * 0.8 + bd.y * 0.6) / R)) * step(l, 0.7);
  tone = mix(tone, 1.0 - slot * 0.7, head);
  m = mix(m, 1.0, head);
  return vec3f(hgt, tone, m);
}

fn hardBake(uv: vec2f, px: f32, layer: u32) -> vec4f {
  if (layer >= 3u) {
    let S = select(select(vec2f(0.45), vec2f(0.2, 0.17320508), layer == 5u), vec2f(0.305783, 0.915), layer == 3u);
    let e = max(S * px, vec2f(0.0008));
    var h: array<vec3f, 3>;
    for (var i = 0; i < 2 + hb_n; i++) { h[i] = hb_form(uv * S + select(select(vec2f(0.0), vec2f(e.x, 0.0), i == 1), vec2f(0.0, e.y), i == 2), layer, S); }
    let g = clamp(vec2f(h[1].x - h[0].x, h[2].x - h[0].x) / e, vec2f(-1.25), vec2f(1.25));
    return vec4f(g / 2.5 + 0.5, h[0].y / 1.25, h[0].z);
  }
  var o = vec4f(0.0); var chip = -1.0;
  if (layer == 0u) {
    //                                                                                                   

    for (var L = 0; L < 3 + hb_n; L++) {
      let n = select(select(5, 8, L == 1), select(16, 32, L == 3), L > 1);
      let x = (uv + f32(L) * 0.37) * f32(n); let i = vec2i(floor(x)); let s = 101u + u32(L) * 50u;
      for (var m = 0; m < 8 + hb_n; m++) {
        let c = i + vec2i(m % 3 - 1, m / 3 - 1); let cw = hb_w(c, vec2i(n));
        let r = hb_r(cw, s); let r2 = hb_r(cw, s + 7u);
        let q0 = x - (vec2f(c) + 0.2 + 0.6 * r.yz);
        let an = (r.w - 0.5) * 0.8; let d = vec2f(cos(an), sin(an));
        let q = vec2f(dot(q0, d), dot(q0, vec2f(-d.y, d.x)));
        if (L < 2) {
          let W = 0.12 + 0.25 * r2.y; let t = q.x / (0.3 + 0.5 * r2.x); let v = q.y - (r2.z - 0.5) * 0.1 * t * t;
          if (r.x > 0.9 || abs(t) > 1.0 || abs(v) > W * 1.2) { continue; }
          o.z = max(o.z, (1.0 - t * t) * saturate(1.0 - v * v / (W * W)) * (0.5 + 0.5 * r2.w));
          //                                       
          let lane = W * 2.0 / select(9.0, 12.0, L == 1); let li = floor(v / lane);
          let l = hb_r(cw + vec2i(i32(li) * 31, 17), s + 3u);
          let t0 = (l.x - 0.5) * 0.8; let tt = (t - t0) / ((0.3 + 0.7 * l.y) * (1.0 - abs(t0)));
          if (abs(tt) >= 1.0) { continue; }
          let aa = px * f32(n);
          let ww = select(0.0016, 0.0011, L == 1) * f32(n) * (0.4 + 1.4 * l.w * l.w) * (1.0 - tt * tt);
          let cov = saturate((min(ww, lane * 0.3) - abs(v - (li + 0.3 + 0.4 * l.z) * lane)) / aa + 0.5) * min(1.0, ww * 2.0 / aa) * (0.6 + 0.4 * fract(l.y * 5.3));
          if (L == 0) { o.x = max(o.x, cov); } else { o.y = max(o.y, cov); }
        } else {
          let R = 0.12 + 0.45 * r.x * r.x * r.x + 0.1 * r.x;
          let e = q / vec2f(1.1 + 0.9 * r2.x, 1.0);
          //                  
          let th = atan2(e.y, e.x) / 1.0472 + r2.z * 6.0; let k = floor(th);
          let rr = R * (0.6 + 0.45 * hb_r(cw + vec2i(i32(k) + 20, 5), s + 11u).x);
          let dd = length(e) * cos((fract(th) - 0.5) * 1.0472);
          chip = max(chip, rr - dd - (1.0 - r2.y) * 0.35 - select(0.0, 0.12, L == 3));
        }
      }
    }
  }
  //                     
  var N = vec4f(0.0);
  var cf = array<vec2i, 8>(vec2i(4, 5), vec2i(90, 90), vec2i(6, 300), vec2i(3, 60), vec2i(8, 10), vec2i(240, 240), vec2i(10, 170), vec2i(2, 24));
  if (layer == 2u) { cf = array<vec2i, 8>(vec2i(40), vec2i(110), vec2i(90), vec2i(170), vec2i(60), vec2i(130), vec2i(120), vec2i(200)); }
  for (var k = 0; k < 7 + hb_n; k++) { N[k & 3] += hb_v(uv, cf[k], 200u + u32(k) * 9u) * select(1.0, 0.6, k > 3); }
  if (layer == 0u) {
    o.z = saturate(o.z * (0.75 + N.z * 0.6));
    o.w = saturate(0.5 + (chip - 0.04 + N.y * 0.14 + N.x * 0.45) * 0.8);
    return o;
  }
  if (layer == 2u) { return saturate(N * 0.64 + 0.5); }
  //                                         
  let y = uv.y * 5.0; let li = i32(floor(y)); let f = fract(y) - 0.5;
  let ph = (uv.x * select(1.0, -1.0, (li & 1) == 1) + sqrt(0.3844 - f * f) / 5.0) * 96.0 + hb_r(vec2i(li, 0), 301u).x * 20.0;
  let tn = i32(floor(ph)); let tooth = 0.4 + hb_r(hb_w(vec2i(tn, li), vec2i(96, 5)), 302u).x;
  let mill = (fract(ph) - 0.5) * tooth * 0.5 + N.x * 0.25 - (1.0 - smoothstep(0.0, 0.015, 0.5 - abs(f))) * 0.15;
  return saturate(vec4f(N.z * 0.55, N.w * 0.55, mill, N.x * 0.55) + 0.5);
}
`,
};
