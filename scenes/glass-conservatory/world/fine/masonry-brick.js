export const brick = (gw, gp) => /* wgsl */ `
const MB_GAIN_W = vec3f(${gw.join(', ')});
const MB_GAIN_P = vec3f(${gp.join(', ')});
fn mb_n(p: vec2f, s: u32) -> f32 { return st_gnoise(p, 0, s); }

fn mb_v(p: vec2f, s: u32) -> f32 {
  let i = floor(p); let f = p - i; let c = vec2i(i); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(st_h1(c, s), st_h1(c + vec2i(1, 0), s), u.x), mix(st_h1(c + vec2i(0, 1), s), st_h1(c + vec2i(1, 1), s), u.x), u.y);
}

fn mb_f(p: vec2f, s: u32) -> f32 {
  let i = floor(p); let f = p - i; let c = vec2i(i);
  let a = st_h1(c, s); let b = st_h1(c + vec2i(1, 0), s); let d = st_h1(c + vec2i(0, 1), s);
  let e = st_h1(c + vec2i(1, 1), s);
  if (f.x + f.y < 1.0) { return a + (b - a) * f.x + (d - a) * f.y - 0.5; }
  return e + (d - e) * (1.0 - f.x) + (b - e) * (1.0 - f.y) - 0.5;
}
fn mb_fb(p: vec2f, z0: f32, oct: i32, tx: f32, s: u32) -> f32 {
  var v = 0.0; var a = 0.5; var z = z0; var q = p;
  for (var i = 0; i < oct; i++) {
    let k = st_fade(z, tx); if (k <= 0.0) { break; }
    v += a * k * mb_n(q / z, s + u32(i) * 17u); q = mat2x2f(0.8, 0.6, -0.6, 0.8) * q; z *= 0.5; a *= 0.55;
  }
  return v;
}

struct MbE { d: f32, r: f32, o: vec2f, h: vec4f };

fn mb_poly(o: vec2f, h: vec4f) -> f32 {
  let a = h.x * 6.283; let u = vec2f(cos(a), sin(a)); let v = vec2f(-u.y, u.x);
  let w = vec2f(dot(o, u) * (1.0 + 0.5 * h.y), dot(o, v));
  let k = max(abs(w.x), max(abs(w.x * 0.5 + w.y * 0.87), abs(w.x * 0.5 - w.y * 0.87)));
  return mix(length(w), k * 1.08, 0.75);
}

fn mb_scat(p: vec2f, z: f32, rmin: f32, rmax: f32, dens: f32, s: u32) -> MbE {
  let q = p / z; let c = floor(q - 0.5); var o = MbE(9.0, 0.001, vec2f(0.0), vec4f(0.0));
  for (var j = 0; j < 4; j++) {
    let cc = c + vec2f(f32(j & 1), f32(j >> 1)); let h = st_hash(vec2i(cc), s);
    if (h.w > dens) { continue; }
    let r = mix(rmin, rmax, h.z * h.z); let v = (q - cc - 0.2 - 0.6 * h.xy) / r; let d = length(v);
    if (d < o.d) { o = MbE(d, r * z, v, vec4f(fract(h.xyz * 13.7 + h.w * 3.1), h.w / max(dens, 1e-3))); }
  }
  return o;
}
struct MbB {
  l: vec2f, S: vec2f, id: vec2i, wear: f32, zone: f32, wet: f32, chip: f32, cs: f32, pave: f32, lot: f32, batch: f32, live: f32, lot2: f32
};

fn mb_hold(size: f32, tx: f32) -> f32 { return smoothstep(1.0, 2.2, size / tx); }

fn mb_in(d: f32, tx: f32) -> f32 { return saturate(d / tx + 0.5); }

fn mb_corner(c: vec2f, size: f32, h: vec2f) -> f32 {
  let a = size * mix(1.1, 1.9, h.x); let b = size * mix(0.6, 1.1, h.y);
  let d1 = (1.0 - c.x / a - c.y / b) * (a * b / length(vec2f(a, b)));
  let k = mix(0.7, 0.9, fract(h.x * 7.3));
  let d2 = min(a * k - c.x, b * (k + 0.1) - c.y);
  return min(d1, d2);
}

fn mb_sand(p: vec2f, z: f32, tx: f32, s: u32) -> vec3f {
  let q = p / z; let c = floor(q - 0.5); var best = vec3f(0.0, 0.5, 0.0);
  for (var j = 0; j < 4; j++) {
    let cc = c + vec2f(f32(j & 1), f32(j >> 1)); let h = st_hash(vec2i(cc), s);
    let r = 0.45 + 0.3 * h.z; let o = (q - cc - 0.2 - 0.6 * h.xy) / r;
    let d = dot(o, o) * 0.75 + max(abs(o.x), abs(o.y)) * max(abs(o.x), abs(o.y)) * 0.35;
    if (d < 1.0) {
      let hh = (1.0 - d) * (0.6 + 0.6 * h.z);
      if (hh > best.x) {
        best = vec3f(hh, h.w, saturate((1.0 - sqrt(d)) * r * z / tx + 0.5));
      }
    }
  }
  return best;
}

fn mb_grain(p: vec2f, z: f32, tx: f32, dens: f32, s: u32) -> vec4f {
  let q = p / z; let c = floor(q - 0.5); var best = vec4f(0.0, 0.5, 0.0, 0.5);
  for (var j = 0; j < 4; j++) {
    let cc = c + vec2f(f32(j & 1), f32(j >> 1)); let h = st_hash(vec2i(cc), s);
    if (h.w > dens) { continue; }
    let r = 0.25 + 0.35 * h.z; let o = (q - cc - 0.2 - 0.6 * h.xy) / r;
    if (dot(o, o) > 1.8) { continue; }
    let hh = fract(h * vec4f(7.31, 5.17, 3.71, 11.3) + h.wzyx);
    let d = mb_poly(o, hh);
    let cv = saturate((1.0 - d) * r * z / tx + 0.5);
    let top = saturate(1.15 - d * d) * (0.5 + 0.5 * hh.w) * cv;
    if (top > best.x) { best = vec4f(top, hh.z, cv, fract(hh.x * 3.3 + h.y * 1.7)); }
  }
  return best;
}

fn mb_clay(b: MbB, p: vec2f, tx: f32) -> Detail {
  var d = detailInit();
  let A = st_hash(b.id, 11u); let B = st_hash(b.id, 12u); let C = st_hash(b.id, 13u); let D = st_hash(b.id, 14u);
  let E = st_hash(b.id, 15u);
  let F = st_hash(b.id, 16u); let G = st_hash(b.id, 17u);
  let off = A.xy * 37.0;
  let S = max(b.S, vec2f(0.03)); let l = b.l;
  let e4 = max(vec4f(l.x, S.x - l.x, l.y, S.y - l.y), vec4f(0.0));
  let ex = min(e4.x, e4.y); let ey = min(e4.z, e4.w);
  let e = min(ex, ey);
  let m = vec2f(select(l.x, S.x - l.x, B.x < 0.5), select(l.y, S.y - l.y, B.y < 0.5));
  let q = m + off;
  let uvn = saturate(m / S);
  let worn = b.pave * smoothstep(0.2, 0.9, b.wear) * smoothstep(0.004, 0.03, e);
  let relief = (1.0 - 0.25 * worn) * mix(1.0, 1.3, b.pave);
  let farK = smoothstep(0.001, 0.004, tx);
  let boost = 1.0 + 1.2 * farK;
  let live = mix(0.25, 1.6, b.live);

  let n1 = mb_fb(q * vec2f(0.6, 1.0), 0.07, 2, tx, 21u);
  let n2 = mb_fb(q, 0.016, 2, tx, 22u);
  let n3 = mb_fb(q * vec2f(0.7, 1.0) + 3.0, 0.04, 2, tx, 23u);
  let cc = (uvn - 0.5) * 2.0;
  var h = ((A.w - 0.5) * 0.004 * (1.0 - cc.x * cc.x) + 0.0015 * n1 * boost + 0.0003 * n2) * relief;
  let dish = (1.0 - cc.x * cc.x) * (1.0 - cc.y * cc.y);
  h -= b.pave * dish * (0.002 + 0.003 * b.wear) * boost;

  let fire = clamp((b.lot * 0.6 + (F.x - 0.5) * 1.4) * live, -1.3, 1.3);
  var col = 1.0 + fire * vec3f(0.3, 0.31, 0.3);
  col *= mix(vec3f(0.98, 1.0, 1.03), vec3f(1.02, 1.0, 0.97), saturate(0.5 + fire * 0.4 + (G.x - 0.5) * 0.6));
  col *= 1.0 + 0.25 * n1 * live + 0.08 * n2;
  let fdir = normalize(vec2f(1.0, (B.z - 0.5) * 1.0));
  let fx = dot(m - 0.5 * S, fdir) / (0.5 * S.x) + n1 * 0.35 + n2 * 0.06;
  let famt = smoothstep(0.15, 0.7, fract(F.x * 9.7 + G.y)) * live;
  let fl = smoothstep(-0.5, 0.7, fx) - 0.45;
  col *= 1.0 - fl * famt * vec3f(0.6, 0.6, 0.55);
  let kang = select((F.w - 0.5) * 0.3, 0.55 + (F.w - 0.5) * 0.4, G.z > 0.75);
  let kx = dot(m - vec2f(mix(0.25, 0.75, F.z) * S.x, 0.5 * S.y), vec2f(cos(kang), sin(kang))) + n1 * 0.012 + n2 * 0.004;
  let kw = mix(0.03, 0.045, fract(F.w * 3.1));
  let kiss = (1.0 - smoothstep(kw - 0.006, kw + 0.006 + tx, abs(kx))) * step(F.y, 0.6) * live;
  col *= 1.0 + kiss * select(vec3f(-0.3, -0.3, -0.28), vec3f(0.3, 0.3, 0.28), F.y < 0.3);
  var cav = 1.0;
  var rank = 0.5 + n2 * 0.8 + n3 * 0.6;

  let jag = mb_f(q / 0.014, 31u) * mb_hold(0.014, tx) + 0.4 * mb_f(q.yx / 0.004, 32u) * mb_hold(0.004, tx);
  let risk = b.zone;
  let csz = mix(1.1, 1.3, b.pave) * mix(0.8, 1.3, risk);
  var fe = -1.0; var up = 0.0;
  let top1 = select(1.0, -1.0, B.y < 0.5);
  if (C.x < 0.12 + 0.8 * risk) { fe = mb_corner(max(m, vec2f(0.0)), mix(0.018, 0.034, C.y) * csz, C.zw); up = -top1; }
  if (D.x < 0.04 + 0.6 * risk) {
    let f2 = mb_corner(max(vec2f(S.x - m.x, select(m.y, S.y - m.y, D.w > 0.5)), vec2f(0.0)), mix(0.014, 0.028, D.y) * csz, D.zw);
    if (f2 > fe) { fe = f2; up = select(-top1, top1, D.w > 0.5); }
  }
  if (b.cs > 0.0) {
    let cx = select(e4.x, e4.y, b.chip == 1.0 || b.chip == 2.0); let cy = select(e4.z, e4.w, b.chip >= 2.0);
    let f3 = -((cx / 1.5 + cy / 0.8 - b.cs) * 0.7 - 0.008);
    if (f3 > fe) { fe = f3; up = select(-1.0, 1.0, b.chip >= 2.0); }
  }
  if (E.y < 0.08 + 0.5 * risk) {
    let nx = mix(0.25, 0.75, E.z) * S.x; let nw = mix(0.016, 0.03, E.w) * csz;
    let nd = nw * mix(0.4, 0.6, fract(E.w * 5.1));
    let u = (m.x - nx) / nw;
    let f4 = (nd * (1.0 - abs(u) * abs(u) * 0.5 - abs(u) * 0.5) - max(m.y, 0.0)) * 0.9;
    if (f4 > fe) { fe = f4; up = -top1; }
  }
  fe += jag * 0.006;
  let k3 = smoothstep(0.00042, 0.00022, tx);
  if (k3 > 0.0) { fe += mb_f(q / 0.0013 + 5.0, 33u) * 0.0014 * k3; }
  let aa = max(tx, 0.0005);
  let lost = mb_in(fe, aa);
  let skin = 1.0 - lost;
  h -= (smoothstep(0.0, 0.018, fe) * 0.009 + 0.0012) * boost * lost;
  let fresh = mix(vec3f(1.4, 1.32, 1.26), vec3f(1.3, 1.26, 1.22), b.pave);
  let shade = mix(select(mix(0.8, 0.5, farK), mix(1.05, 1.15, farK), up > 0.0), mix(0.8, 0.62, farK), b.pave);
  col = mix(col, col * fresh * shade * (1.0 + 0.15 * jag), lost);
  cav -= lost * 0.1;
  rank -= 0.1 * lost;

  let sandy = saturate(b.batch * 1.3 - 0.15 + (E.x - 0.5) * 0.5 + 0.7 * n3 + (uvn.y - 0.5) * (B.w - 0.5) * 1.0 + (uvn.x - 0.5) * (G.w - 0.5) * 0.8) * (1.0 - 0.6 * worn);
  let sandC = mix(vec3f(1.16, 1.22, 1.24), vec3f(1.14, 1.16, 1.16), b.pave);
  let drift = smoothstep(0.3, 0.9, sandy) * skin;
  col *= mix(vec3f(1.0), sandC, drift) / mix(vec3f(1.0), sandC, 0.35);
  let grit = (0.2 + 1.3 * smoothstep(0.2, 0.9, sandy) + 0.3 * lost) * relief * mix(0.75, 1.0, farK);
  let kc = mb_hold(0.022, tx);
  if (kc > 0.0) {
    let g = mb_sand(q + 7.7 + n2 * 0.006, 0.018, tx, 89u);
    let t = (g.y - 0.5) * g.z;
    let w0 = kc * mix(0.25, 1.0, farK) * grit * mix(1.0, 0.7, b.pave);
    h += (g.x - 0.4) * 0.001 * w0 * boost;
    col *= 1.0 + (t * 0.36 + (g.x - 0.4) * 0.1) * w0;
  }
  let k0 = mb_hold(0.011, tx);
  if (k0 > 0.0) {
    let g = mb_sand(q + 1.3, 0.01, tx, 90u);
    let t = (g.y - 0.5) * g.z;
    h += (g.x - 0.4) * 0.0006 * grit * k0 * boost;
    col *= 1.0 + (t * 0.32 + (g.x - 0.4) * 0.1) * grit * k0;
    rank += t * 0.25 * k0;
  }
  let k1 = mb_hold(0.005, tx);
  if (k1 > 0.0) {
    let g = mb_sand(q + 4.1, 0.0045, tx, 91u);
    let t = (g.y - 0.5) * g.z;
    h += (g.x - 0.4) * 0.0005 * grit * k1;
    col *= 1.0 + (t * 0.4 + (g.x - 0.4) * 0.2) * grit * k1;
    rank += t * 0.3 * k1;
  }
  let k2 = st_fade(0.002, tx);
  if (k2 > 0.0) {
    let g = mb_sand(q + 2.2, 0.0018, tx, 93u);
    let t = (g.y - 0.5) * g.z;
    h += (g.x - 0.4) * 0.0005 * grit * k2 * (1.0 - 0.6 * k3);
    col *= 1.0 + (t * 0.5 + (g.x - 0.4) * 0.25) * grit * k2;
    let pale = step(1.0 - 0.35 * drift, fract(g.y * 13.1)) * g.z * k2;
    col = mix(col, col * vec3f(1.15, 1.25, 1.3), pale * 0.6);
    rank += t * 0.2 * k2;
  }

  if (k3 > 0.0) {
    let dens = saturate(0.2 + 0.65 * smoothstep(0.2, 0.9, sandy) + 0.2 * lost) * (1.0 - 0.5 * worn);
    let g = mb_grain(q + 9.1, 0.0012, tx, dens, 95u);
    let g2 = mb_grain(q.yx + 4.4, 0.0021, tx, dens * 0.5, 98u);
    let t = (g.y - 0.5) * g.z + (g2.y - 0.5) * g2.z;
    h += (g.x * 0.0003 + g2.x * 0.00045 - 0.0001 * dens) * k3 * relief;
    var gc = vec3f(1.0 + t * 0.5);
    if (g.w > 0.85) { gc *= mix(vec3f(1.0), vec3f(1.3, 1.42, 1.5), g.z); } else if (g.w < 0.08) { gc *= mix(vec3f(1.0), vec3f(0.68, 0.66, 0.68), g.z); }
    col *= mix(vec3f(1.0), gc * (1.0 - 0.012 * dens), k3);
    rank += t * 0.2 * k3;
    let body = mb_f(q / 0.0008, 96u);
    h += body * (0.00008 + 0.00025 * lost) * k3;
    col *= 1.0 + body * (0.15 + 0.3 * lost) * k3;
    let P = mb_scat(q + 3.7, 0.0035, 0.12, 0.32, 0.15 + 0.35 * lost + 0.1 * (1.0 - dens), 97u);
    if (P.d < 1.6) {
      let dd = mix(P.d, mb_poly(P.o * vec2f(1.0, 1.25), P.h), 0.6);
      let bowl = saturate(1.0 - dd * dd) * k3;
      h -= bowl * P.r * 0.5;
      col *= 1.0 - 0.12 * bowl;
      cav -= 0.15 * bowl;
      rank -= 0.15 * bowl;
    }
  }

  let gk = st_fade(0.004, tx);
  if (gk > 0.0) {
    let Gr = mb_scat(q + 5.3, 0.012, 0.08, 0.28, 0.06 + 0.18 * step(0.6, D.w) + 0.1 * lost + 0.08 * b.pave, 81u);
    if (Gr.d < 2.0) {
      let dd = mix(Gr.d, mb_poly(Gr.o, Gr.h), 0.7); let c1 = saturate((1.0 - dd) * Gr.r / tx + 0.5) * gk;
      var gc = vec3f(0.8, 0.77, 0.78);
      if (Gr.h.z > 0.4) { gc = vec3f(1.22, 1.2, 1.16); }
      if (Gr.h.z > 0.85) { gc = vec3f(1.25, 1.4, 1.5); }
      col = mix(col, col * gc, c1 * 0.7);
      h += c1 * Gr.r * 0.18 * saturate(1.3 - dd);
    }
  }

  let saltAmt = saturate(b.wet * 1.1 + b.zone * 0.15 - 0.7 + (fract(A.w * 5.9) - 0.5) * 0.6) * mix(1.0, 0.5, b.pave);
  if (saltAmt > 0.02) {
    let f = saturate(saltAmt * 1.2 - 0.2 + n3 * 1.0 + 0.4 * exp(-e / 0.015));
    var s1 = f;
    let kk = st_fade(0.002, tx);
    if (kk > 0.0) { let g = mb_sand(q + 2.0, 0.002, tx, 102u); s1 = mix(f, g.z * step(g.y, f) * 1.3, kk); }
    col = mix(col, vec3f(1.3, 1.4, 1.5), saturate(s1) * 0.5);
  }

  if (b.pave > 0.5) {
    let near = 1.0 - smoothstep(0.0, 0.016, e + n2 * 0.015);
    col *= mix(vec3f(1.0), vec3f(0.85, 0.83, 0.81), near * 0.7);
    col *= 1.0 + 0.14 * dish * b.wear;
  }

  d.color = clamp(1.0 + 0.5 * (col * select(MB_GAIN_W, MB_GAIN_P, b.pave > 0.5) - 1.0), vec3f(0.5), vec3f(2.0));
  let clean = clamp((b.lot2 * 0.8 + (F.x - 0.5) * 1.1) * mix(0.6, 1.3, b.live) - fl * famt * 0.35 + (drift - 0.35) * 0.5, -1.0, 1.0);
  d.height = h; d.cavity = select(0.5 + 0.5 * b.live, saturate(cav), b.pave > 0.5);
  d.rough = select(clean * 0.48, clamp((rank - 0.5) * 1.3, -0.5, 0.5) * mix(0.5, 1.0, st_fade(0.01, tx)), b.pave > 0.5);
  return d;
}

fn mb_lot(c: vec2f, size: vec2f, s: u32) -> vec4f {
  let w = vec2f(mb_v(c / (size * 1.7), s + 1u), mb_v(c / (size * 1.7) + 9.0, s + 2u)) - 0.5;
  return st_hash(vec2i(floor(c / size + w * 1.2)), s);
}

fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  var b: MbB; b.chip = 0.0; b.cs = 0.0; b.pave = 0.0; b.lot2 = 0.0;
  if (part == 2u) {
    let U = 0.115; let c = floor(p / U); let dd = c.x - c.y; let mm = dd - 4.0 * floor(dd / 4.0);
    let dir = mm > 1.5;
    let id = c - vec2f(select(0.0, 1.0, mm > 0.5 && mm < 1.5), select(0.0, 1.0, mm > 1.5 && mm < 2.5));
    var l = p - id * U; if (dir) { l = l.yx; }
    let gap = 0.0046;
    b.l = l - gap; b.S = vec2f(2.0, 1.0) * U - 2.0 * gap; b.id = vec2i(id) + 300; b.pave = 1.0;
    let t = st_mapLoad(1u, vec2i(id) + 64);
    let ctr = (id + 0.7) * U;
    let L1 = mb_lot(ctr, vec2f(0.28, 0.26), 311u); let L2 = mb_lot(ctr + 3.3, vec2f(0.45, 0.4), 321u);
    b.lot = (L1.x - 0.5) * 2.0;
    b.wear = select(0.5, t.x, t.w > 0.5);
    b.batch = saturate((L2.x - 0.5) * 1.6 + 0.5 - (b.wear - 0.5) * 0.8);
    b.zone = saturate(smoothstep(0.35, 0.85, L2.y) * 0.9 + t.y * 0.6 + (mb_n(ctr / 0.9, 301u)) * 0.5);
    b.live = smoothstep(-0.2, 0.3, mb_n(ctr / 0.8, 304u) + (L1.y - 0.5) * 0.4);
    b.wet = saturate(mb_n(p / 0.7, 302u) * 1.5) * (1.0 - b.wear * 0.6);
  } else {
    let BW = 0.2275; let BH = 0.075;
    let row = floor(p.y / BH); let x = p.x / BW + 0.5 * row; let cl = floor(x);
    let l = vec2f(x - cl, p.y / BH - row) * vec2f(BW, BH);
    b.id = vec2i(i32(cl), i32(row));
    var r = vec4f(0.005, 0.005, BW - 0.005, BH - 0.005);
    let ctr = vec2f((cl + 0.5 - 0.5 * row) * BW, (row + 0.5) * BH);
    let L1 = mb_lot(ctr, vec2f(0.4, 0.16), 311u); let L2 = mb_lot(ctr + 3.3, vec2f(0.7, 0.36), 321u);
    b.lot = (L1.x - 0.5) * 2.0;
    b.lot2 = (mb_lot(ctr + 1.7, vec2f(0.62, 0.24), 331u).x - 0.5) * 2.0;
    b.batch = saturate((L2.x - 0.5) * 1.6 + 0.5);
    b.live = smoothstep(-0.2, 0.3, mb_n(ctr / vec2f(1.0, 0.6), 304u) + (L1.y - 0.5) * 0.4);
    let reach = smoothstep(0.2, 0.6, ctr.y) * (1.0 - smoothstep(1.6, 2.6, ctr.y));
    b.zone = saturate(smoothstep(0.4, 0.9, L2.y) * 0.85 + 0.2 * reach - 0.05);
    b.wear = 0.5;
    b.wet = saturate(0.1 + 1.4 * mb_n(ctr / vec2f(0.9, 0.5), 302u) + 0.3 * exp(-abs(ctr.y - 0.8) / 0.4));
    if (part == 0u) {
      let i = vec2i(i32(cl) + 128, i32(row) + 8) * vec2i(3, 1);
      let t0 = st_mapLoad(0u, i);
      if (t0.z > 0.0) {
        let t1 = st_mapLoad(0u, i + vec2i(1, 0)); let t2 = st_mapLoad(0u, i + vec2i(2, 0));
        r = t0; b.wear = t1.x; b.zone = saturate(max(b.zone, t1.y * 1.1) + (t1.x - 0.5) * 0.5); b.chip = t1.z;
        b.cs = t1.w; b.wet = max(t2.x * 0.8, b.wet);
      }
    }
    b.l = l - r.xy; b.S = r.zw - r.xy;
  }
  return mb_clay(b, p, texel);
}
`;

export const mortar = (g) => /* wgsl */ `
fn mm_grains(p: vec2f, size: f32, tx: f32, s: u32) -> vec3f {
  let n = st_cells(size); let z = st_fit(size); let q = p / z; let c = floor(q - 0.5); var best = vec3f(0.0);
  for (var j = 0; j < 4; j++) {
    let cc = c + vec2f(f32(j & 1), f32(j >> 1)); let h = st_hash(st_cell(vec2i(cc), n), s);
    let r = 0.4 + 0.32 * h.z; var o = (q - cc - 0.25 - 0.5 * h.xy) / r;
    o = vec2f(o.x * (0.85 + 0.4 * fract(h.w * 7.0)), o.y);
    let d = length(o) * 0.7 + max(abs(o.x), abs(o.y)) * 0.4;
    if (d < 1.0) {
      let hh = sqrt(1.0 - d * d) * (0.6 + 0.6 * h.z);
      if (hh > best.x) {
        best = vec3f(hh, h.w, saturate((1.0 - d) * r * z / tx + 0.5));
      }
    }
  }
  return best;
}
fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  var d = detailInit();
  let n1 = st_mfbm(p, 0.05, 3, texel, 201u); let n2 = st_mfbm(p, 0.012, 2, texel, 202u);
  var h = 0.002 * n1 + 0.001 * n2; var col = vec3f(1.0 + 0.35 * n1 + 0.3 * n2); var cav = 1.0;
  let k1 = st_fade(0.005, texel);
  if (k1 > 0.0) {
    let g = mm_grains(p, 0.0036, texel, 203u); let on = step(0.35, g.y);
    h += g.x * 0.001 * on * k1;
    var gc = vec3f(0.8 + 0.7 * (g.y - 0.35));
    if (g.y > 0.88) { gc = vec3f(1.3, 1.05, 0.85); } if (g.y < 0.45) { gc = vec3f(0.55, 0.53, 0.52); }
    col *= mix(vec3f(1.0), mix(vec3f(0.88), gc, g.z * on), k1 * 0.85);
    cav -= 0.3 * (1.0 - g.z * on) * k1;
  }
  let k2 = st_fade(0.0018, texel);
  if (k2 > 0.0) {
    let g = mm_grains(p + 0.0131, 0.0015, texel, 204u); h += (g.x - 0.4) * 0.0006 * k2;
    col *= 1.0 + ((g.y - 0.5) * 0.6 * g.z + (g.x - 0.45) * 0.5) * k2;
  }
  let k3 = st_fade(0.005, texel);
  if (k3 > 0.0) {
    let n = st_cells(0.012); let z = st_fit(0.012); let q = p / z; let c = floor(q);
    let hh = st_hash(st_cell(vec2i(c), n), 205u);
    let r = 0.12 + 0.22 * hh.z; let o = (q - c - r - (1.0 - 2.0 * r) * hh.xy) / r;
    let dd = length(o * vec2f(1.0, 1.3)) + n2 * 0.8; let c1 = saturate((1.0 - dd) * r * z / texel + 0.5) * k3;
    if (hh.w < 0.3) { col = mix(col, vec3f(1.4, 1.38, 1.33), c1); h += 0.0007 * c1; }
    else if (hh.w > 0.75) {
      let bw = saturate(1.0 - dd * dd) * k3; h -= 0.0015 * bw; col *= 1.0 - 0.12 * bw; cav -= 0.2 * bw;
    }
  }
  let k4 = smoothstep(0.0006, 0.00035, texel);
  if (k4 > 0.0) {
    let g = mm_grains(p + 0.071, 0.001, texel, 206u); h += (g.x - 0.4) * 0.0004 * k4;
    col *= 1.0 + ((g.y - 0.5) * 0.6 * g.z + (g.x - 0.45) * 0.4) * k4;
  }
  d.color = (1.0 + (col - 1.0) * 0.6) * ${g}; d.height = h * 0.6; d.cavity = saturate(cav);
  d.rough = clamp(h * 250.0 + n2 - 0.1, -0.5, 0.5);
  return d;
}
`;
