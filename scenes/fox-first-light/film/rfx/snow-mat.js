export const SPEC = {
  on: true,
  texel: 0.0003,
  depth: 0.02,
  parts: [0, 1],
  normalStrength: 1,
  reach: 0.05,
  shadowReach: 0.03,
  devShadow: false,
};

export const GEN = /* wgsl */ `
const sn_W = vec2f(0.2959, 0.9552);   // downwind
const sn_C = vec2f(-0.9552, 0.2959);    // across wind
const sn_L = vec2f(-0.2588, -0.9658);    // toward the sun, in wind coordinates
const sn_LW = vec2f(0.846, -0.533);     // toward the sun, world xz

fn sn_hash(c: vec2i, s: u32) -> u32 {
  let i = bitcast<vec2u>(c);
  var h = (i.x * 0x8da6b343u) ^ (i.y * 0xd8163841u) ^ (s * 0xcb1ab31fu);
  h ^= h >> 16u; h *= 0x7feb352du; h ^= h >> 15u; h *= 0x846ca68bu; h ^= h >> 16u;
  return h;
}
fn sn_f(h: u32) -> f32 { return f32(h & 0xffffu) / 65535.0; }
fn sn_f4(h: u32) -> vec4f { return vec4f(vec4u(h, h >> 8u, h >> 16u, h >> 24u) & vec4u(255u)) / 255.0; }
fn sn_mix(h: u32) -> u32 { var x = h * 747796405u + 2891336453u; x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u; return (x >> 22u) ^ x; }

// value noise, -1..1
fn sn_n(q: vec2f, s: u32) -> f32 {
  let fl = floor(q); let c = vec2i(fl); let f = q - fl; let u = f * f * (3.0 - 2.0 * f);
  let a = sn_f(sn_hash(c, s)); let b = sn_f(sn_hash(c + vec2i(1, 0), s));
  let d = sn_f(sn_hash(c + vec2i(0, 1), s)); let e = sn_f(sn_hash(c + vec2i(1, 1), s));
  return mix(mix(a, b, u.x), mix(d, e, u.x), u.y) * 2.0 - 1.0;
}
// share of a feature of size w that survives at texel t
fn sn_lod(w: f32, t: f32) -> f32 { return smoothstep(1.2, 3.2, w / t); }
fn sn_rot(v: vec2f, a: f32) -> vec2f { let c = cos(a); let s = sin(a); return vec2f(c * v.x - s * v.y, s * v.x + c * v.y); }
// Fine grain: one small sharp crystal per cell, packed. returns signed light and height.
fn sn_fine(p: vec2f, S: f32, s: u32, L: vec2f) -> vec2f {
  let q = p / S; let o = floor(q - 0.5); let c0 = vec2i(o);
  var h = 0.0; var lt = 0.0;
  for (var j = 0; j < 2; j++) { for (var i = 0; i < 2; i++) {
    let c = c0 + vec2i(i, j); let r = sn_f4(sn_hash(c, s));
    let R = 0.35 + 0.3 * r.z;
    let d = (q - (vec2f(c) + 0.2 + 0.6 * r.xy)) / R;
    let g = saturate(1.0 - dot(d, d));
    let a = 0.3 + 0.7 * r.w;
    let v = g * a;
    if (v > h) { h = v; lt = (dot(d, L) * 1.6 + (r.x - 0.5) * 0.8) * saturate(g * 2.5) * a; }
  } }
  return vec2f(h, lt);
}

fn sn_chunk(p: vec2f, S: f32, s: u32, dens: f32, rag: f32, t: f32) -> vec2f {
  let q = vec2f(p.x * 0.6 + p.y * 0.8, p.y * 0.6 - p.x * 0.8) / S; let o = floor(q - 0.5); let c0 = vec2i(o);
  var h = 0.0; var id = 0.0;
  let lq = vec2f(sn_LW.x * 0.6 + sn_LW.y * 0.8, sn_LW.y * 0.6 - sn_LW.x * 0.8);
  for (var j = 0; j < 2; j++) { for (var i = 0; i < 2; i++) {
    let c = c0 + vec2i(i, j); let hs = sn_hash(c, s); let r = sn_f4(hs);
    let on = saturate((dens - r.w) * 5.0);
    if (on <= 0.0) { continue; }
    let r2 = sn_f4(sn_mix(hs));
    let d = q - (vec2f(c) + 0.3 + 0.4 * r.xy);
    let ax = normalize(r2.xy - 0.5 + vec2f(0.013, 0.0));
    let R = 0.34 + 0.26 * r.z;
    let l = vec2f(dot(d, ax), dot(d, vec2f(-ax.y, ax.x)) * (1.0 + 0.6 * r2.z)) / R;
    let al = abs(l);
    let poly = max(max(al.x, al.y), max(dot(l, vec2f(0.8, 0.6)) * (1.0 + 0.4 * r2.w), dot(l, vec2f(-0.6, 0.8)) * (1.1 + 0.4 * r.x)));
    let poly2 = max(poly, dot(l, vec2f(0.5, -0.866)) * (1.0 + 0.5 * r.y));
    let rr = mix(length(l), poly2, 0.7) + rag;
    let ew = clamp(t / (S * R) * 1.5, 0.3, 0.9);
    let body = 1.0 - smoothstep(1.0 - ew, 1.0, rr);
    let top = 0.8 + 0.7 * dot(l, r2.zw - 0.5) - 0.2 * dot(l, l);
    let v = body * max(top, 0.2) * on * (0.55 + 0.45 * r.z);
    let face = dot(d / R, lq);
    let rim = saturate(1.0 - abs(rr - 0.9) / max(ew, 0.35));
    let a = on * (0.55 + 0.45 * r.z);
    id += (rim * face * 1.4 + body * (face * 0.3 + (r2.w - 0.5) * 0.6)) * a;
    h = max(h, v);
  } }
  return vec2f(h, id);
}
// One wind-cut tongue in its own frame: x downwind, -1 at the prow, 1 at the tail.
// kind 0 = crested sastruga with a sharp spine, 1 = crust slab with a cut lip and a flat top.
fn sn_tongue(l: vec2f, wid: f32, kind: f32, lean: f32) -> f32 {
  let u = l.x;
  if (u < -1.05 || u > 1.1) { return 0.0; }
  let hw = wid * sqrt(saturate((u + 1.05) / 0.6)) * (1.0 - mix(0.7, 0.35, kind) * smoothstep(-0.3, 1.1, u));
  var y = l.y / max(hw, 0.02);
  y = select(y * (1.0 + lean), y * (1.0 - lean), y > 0.0);
  let ay = abs(y);
  if (ay >= 1.0) { return 0.0; }
  // crested: two planes meeting at a sharp spine
  let crest = (1.0 - ay) * (1.0 - ay) * (1.0 + 0.6 * ay);
  // slab: flat top, steep cut edge
  let slab = (1.0 - smoothstep(0.6, 1.0, ay)) * (0.6 + 0.4 * (1.0 - ay));
  let prof = mix(crest, slab, kind);
  let along = smoothstep(-1.05, mix(-0.8, -0.88, kind), u) * (1.0 - smoothstep(mix(-0.5, -0.6, kind), 1.1, u));
  return prof * along;
}
struct SnG { o: array<vec4f, 6>, e: array<vec4f, 6>, n: i32, fl: f32, sd: f32 };
fn sn_gh(l: vec2f, G: ptr<function, SnG>) -> f32 {
  var h = 0.0;
  for (var i = 0; i < (*G).n; i++) {
    let t = (*G).o[i]; let e = (*G).e[i];
    let r = (l - t.xy) / t.z;
    let q = vec2f(e.x * r.x + e.y * r.y, e.x * r.y - e.y * r.x);
    h = max(h, sn_tongue(q, t.w, e.z, (fract(e.w * 9.1) - 0.5) * 0.6) * e.w);
  }
  // shallow flutes worn along the wind
  if ((*G).fl > 0.0 && h > 0.0) { h *= 1.0 + (*G).fl * sn_n(vec2f(l.x * 2.5 + (*G).sd, l.y * 11.0), 64u); }
  return h;
}

// returns (height 0..1, signed light, zone mask, cover)
fn sn_groups(w: vec2f, S: vec2f, s: u32, t: f32, dens: f32, warp: vec2f) -> vec4f {
  let q = w / S; let o = floor(q - 0.5); let c0 = vec2i(o);
  var H = 0.0; var lt = 0.0; var zone = 0.0;
  for (var j = 0; j < 2; j++) { for (var i = 0; i < 2; i++) {
    let c = c0 + vec2i(i, j); let hs = sn_hash(c, s); let r = sn_f4(hs);
    let on = saturate((dens - r.w) * 8.0);
    if (on <= 0.0) { continue; }
    let r2 = sn_f4(sn_mix(hs)); let r3 = sn_f4(sn_mix(hs ^ 0x51ed27u));
    let R = S.x * (0.34 + 0.12 * r.z);
    let d = (q - (vec2f(c) + 0.4 + 0.2 * r.xy)) * S / R;
    let zm = length(d / vec2f(1.6, 1.35));
    if (zm > 1.0) { continue; }
    let fade = (1.0 - smoothstep(0.72, 1.0, zm)) * on;
    zone = max(zone, (1.0 - smoothstep(0.45, 1.0, zm)) * on);
    let ang = (r2.x - 0.5) * 0.7;
    let ca = cos(ang); let sa = sin(ang);
    let M = mat2x2f(ca, -sa, sa, ca);
    let l = M * d + warp; let L = M * sn_L;
    var G: SnG; G.fl = 0.3 * sn_lod(0.12 * R, t); G.sd = r.y * 50.0;
    var hh = hs;
    // habits: 0 one or two long sastrugi, 1 a tight combed family, 2 separate scattered tongues, 3 broken crust slabs
    let habit = i32(r2.w * 3.999);
    G.n = 1 + i32(r2.y * 1.99);
    if (habit == 1) { G.n = 4 + i32(r2.y * 2.99); }
    if (habit == 2) { G.n = 3 + i32(r2.y * 2.99); }
    if (habit == 3) { G.n = 2 + i32(r2.y * 1.99); }
    let spread = 0.22 + 0.2 * r3.x;
    for (var m = 0; m < G.n; m++) {
      hh = sn_mix(hh + u32(m) * 977u);
      let g = sn_f4(hh); let g2 = sn_f4(sn_mix(hh));
      let fm = f32(m) - f32(G.n - 1) * 0.5;
      var off = vec2f((g.x - 0.5) * 0.5 + f32(m) * 0.35, fm * 0.45);
      var len = (1.05 - 0.35 * f32(m)) * (0.85 + 0.25 * g.z);
      var wid = 0.26 + 0.1 * g.w; var kind = 0.0; var tw = (g2.x - 0.5) * 0.2;
      if (habit == 1) {
        off = vec2f((g.x - 0.5) * 0.9 + fm * (r3.y - 0.5) * 0.5, fm * spread * 4.0 / f32(G.n) + (g.y - 0.5) * 0.12);
        len = 0.45 + 0.55 * g.z; wid = 0.2 + 0.16 * g.w; tw = (g2.x - 0.5) * 0.25 + fm * 0.06 * r3.z;
      }
      if (habit == 2) {
        off = vec2f((g.x - 0.5) * 1.5, fm * 0.9 / f32(G.n) * 1.6 + (g.y - 0.5) * 0.3);
        len = 0.35 + 0.3 * g.z; wid = 0.3 + 0.15 * g.w; tw = (g2.x - 0.5) * 0.6; kind = step(0.7, g2.y) * 0.6;
      }
      if (habit == 3) {
        off = vec2f(fm * 0.55 + (g.x - 0.5) * 0.3, (g.y - 0.5) * 0.6);
        len = 0.6 + 0.3 * g.z; wid = 0.4 + 0.2 * g.w; tw = (g2.x - 0.5) * 0.5; kind = 1.0;
      }
      G.o[m] = vec4f(off, len, wid);
      G.e[m] = vec4f(cos(tw), sin(tw), kind, (0.65 + 0.35 * g2.z) * select(1.0, 0.7, habit == 3));
    }
    let e = max(0.025, t / R * 1.0);
    let a = (0.75 + 0.25 * r2.z) * fade;
    let h0 = sn_gh(l, &G);
    let h1 = sn_gh(l + L * e, &G);
    let h2 = sn_gh(l + L * 0.1, &G);
    let h3 = sn_gh(l + L * 0.22, &G);
    let h4 = sn_gh(l + L * 0.34, &G);
    let sl = (h0 - h1) / e * 0.2;
    let occ = max(max(smoothstep(0.05, 0.3, h2 - h0) * 0.9, smoothstep(0.16, 0.45, h3 - h0) * 0.75), smoothstep(0.3, 0.6, h4 - h0) * 0.5);
    let v = (sl * 1.1 / (1.0 + 0.5 * max(sl, 0.0)) * step(0.0, sl) + 0.2 * h0) * (1.0 - occ) - max(saturate(-sl * 0.9), occ) * 0.75;
    lt += clamp(v, -1.0, 1.0) * a;
    H = max(H, h0 * a);
  } }
  return vec4f(H, lt, zone, saturate(H * 2.5));
}

// A distinct lump of powder: three fused lobes with a crisp outline, lit top and a short shadow.
fn sn_lump(p: vec2f, S: f32, s: u32, dens: f32, t: f32) -> vec2f {
  let q = p / S; let o = floor(q - 0.5); let c0 = vec2i(o);
  var H = 0.0; var up = 0.0; var dn = 0.0;
  for (var j = 0; j < 2; j++) { for (var i = 0; i < 2; i++) {
    let c = c0 + vec2i(i, j); let hs = sn_hash(c, s); let r = sn_f4(hs);
    let on = saturate((dens - r.w) * 10.0);
    if (on <= 0.0) { continue; }
    let R = 0.2 + 0.14 * r.z;
    let d = (q - (vec2f(c) + 0.35 + 0.3 * r.xy)) / R;
    if (dot(d, d) > 5.0) { continue; }
    let g = sn_f4(sn_mix(hs)) - 0.5;
    let o1 = g.xy * 1.6; let o2 = g.zw * 1.6;
    let e = clamp(t / (S * R), 0.08, 0.6);
    var best = 0.0; var f = 0.0; var sh = 0.0;
    for (var m = 0; m < 3; m++) {
      var oc = vec2f(0.0); var rr = 0.85;
      if (m == 1) { oc = o1; rr = 0.65; } if (m == 2) { oc = o2; rr = 0.55; }
      let v = (d - oc) / rr; let l2 = dot(v, v);
      let hv = sqrt(saturate(1.0 - l2)) * rr;
      if (hv > best) { best = hv; f = dot(v, sn_LW); }
      let vs = (d - oc + sn_LW * 0.7) / rr;
      sh = max(sh, 1.0 - smoothstep(0.75, 1.1 + e, length(vs)));
    }
    let body = smoothstep(0.0, e * 0.8 + 0.05, best);
    let a = on;
    up = max(up, body * saturate(0.55 + f * 1.4) * a);
    dn = max(dn, max(body * saturate(-f * 1.5 - 0.2), sh * (1.0 - body)) * 0.8 * a);
    H = max(H, best * a);
  } }
  return vec2f(H, up - dn * (1.0 - 0.8 * up));
}

// Crystalline clusters: faceted little aggregates with a bright face and a shaded face.
fn sn_cryst(p: vec2f, S: f32, s: u32, L: vec2f, dens: f32) -> f32 {
  let q = p / S; let o = floor(q - 0.5); let c0 = vec2i(o);
  var best = 0.0; var lt = 0.0;
  for (var j = 0; j < 2; j++) { for (var i = 0; i < 2; i++) {
    let c = c0 + vec2i(i, j); let r = sn_f4(sn_hash(c, s));
    if (r.w > dens) { continue; }
    let R = 0.3 + 0.3 * r.z;
    let d = (q - (vec2f(c) + 0.25 + 0.5 * r.xy)) / R;
    let ad = abs(d);
    let hex = mix(length(d), max(max(ad.x, ad.y) * 0.95, (ad.x + ad.y) * 0.72), 0.6);
    let g = saturate((1.0 - hex) * 3.0);
    let a = 0.4 + 0.6 * fract(r.x * 7.7 + r.y * 3.1);
    let v = g * a;
    if (v > best) { best = v; lt = clamp(dot(d, L) * 2.2 + (fract(r.z * 5.3) - 0.5) * 0.9, -1.0, 1.0) * v; }
  } }
  return lt;
}

// Soft settled pillows: overlapping low domes. returns signed light.
fn sn_pillow(p: vec2f, S: f32, s: u32) -> f32 {
  let q = p / S; let o = floor(q - 0.5); let c0 = vec2i(o);
  var lt = 0.0;
  for (var j = 0; j < 2; j++) { for (var i = 0; i < 2; i++) {
    let c = c0 + vec2i(i, j); let r = sn_f4(sn_hash(c, s));
    let R = 0.4 + 0.3 * r.z;
    let d = (q - (vec2f(c) + 0.25 + 0.5 * r.xy)) / R;
    let g = saturate(1.0 - dot(d, d));
    lt += dot(d, sn_LW) * g * g * 3.0 * r.w * r.w * 1.6;
  } }
  return lt;
}
fn sn_open(p: vec2f, t: f32) -> Detail {
  var d = detailInit();
  let w = vec2f(dot(p, sn_W), dot(p, sn_C));
  var h = 0.0; var form = 0.0; var clump = 0.0; var fine = 0.0; var zone = 0.0; var cov = 0.0;

  let kc = sn_lod(0.02, t);
  var warp = vec2f(0.0);
  if (kc > 0.0) {
    warp = vec2f(sn_n(w * vec2f(10.0, 16.0), 61u), sn_n(w * vec2f(9.0, 13.0) + 4.0, 62u)) * vec2f(0.08, 0.035) * kc;
    let kf = sn_lod(0.008, t);
    if (kf > 0.0) { warp += vec2f(sn_n(w * 45.0, 66u), sn_n(w * 50.0 + 3.0, 67u)) * 0.012 * kf; }
  }

  let thin = mix(1.0, 0.8, smoothstep(0.0008, 0.002, t));
  // main groups, 20-40 cm
  let ka = sn_lod(0.1, t);
  if (ka > 0.0) {
    let g = sn_groups(w, vec2f(0.6, 0.55), 21u, t, 0.62 * thin, warp);
    h += g.x * 0.014 * ka; form += g.y * ka; zone = g.z * ka; cov = g.w * ka;
  }
  // smaller groups, 10-18 cm
  let kb = sn_lod(0.05, t) * (1.0 - 0.5 * smoothstep(0.004, 0.01, t));
  if (kb > 0.0) {
    let g = sn_groups(w + vec2f(3.7, 1.3), vec2f(0.3, 0.28), 22u, t, 0.32 * thin, warp);
    let m = kb * (1.0 - 0.7 * zone);
    h += g.x * 0.007 * m; form += g.y * 0.85 * m; zone = max(zone, g.z * m * 0.8); cov = max(cov, g.w * m);
  }
  // a few distinct lumps of powder, 2-5 cm, in loose gatherings
  let kp = sn_lod(0.03, t) * (1.0 - 0.6 * smoothstep(0.002, 0.005, t));
  if (kp > 0.0) {
    let grp = smoothstep(0.0, 0.6, sn_n(p * 4.5, 69u));
    let c = sn_lump(p, 0.1, 71u, (0.08 + 0.35 * grp) * (1.0 - 0.8 * cov), t);
    h += c.x * 0.008 * kp; clump += c.y * 1.3 * kp;
    let kq = sn_lod(0.012, t);
    if (kq > 0.0) {
      let c2 = sn_lump(p + 3.1, 0.04, 72u, (0.02 + 0.2 * grp) * (1.0 - 0.8 * cov), t);
      clump += c2.y * 1.0 * kq;
    }
  }

  // settled pillows 6-15 cm
  let calm = 1.0 - 0.6 * cov;
  let kw = sn_lod(0.08, t);
  if (kw > 0.0) { clump += (sn_pillow(sn_rot(p, 0.0) + warp * 0.3, 0.13, 75u) + 0.7 * sn_pillow(p + 7.7, 0.065, 76u) * sn_lod(0.04, t)) * 0.45 * kw * calm * (1.0 - smoothstep(0.002, 0.005, t)); }

  // fine combed striations on the worked ground
  let ks = sn_lod(0.01, t);
  if (ks > 0.0 && cov > 0.02) {
    let sc = vec2f(14.0, 90.0); let qq = w * sc;
    let a0 = sn_n(qq, 63u); let a1 = sn_n(qq + sn_L * sc * 0.005, 63u);
    fine += (a0 - a1) * 0.5 * cov * ks;
  }

  // crystalline clusters 3-10 mm, gathered in small drifts
  let drift = smoothstep(-0.5, 0.6, sn_n(p * 22.0, 86u) + 0.5 * sn_n(p * 7.0, 89u));
  let g1 = sn_lod(0.009, t);
  if (g1 > 0.0) { fine += sn_cryst(sn_rot(p, 0.6), 0.012, 81u, sn_rot(sn_LW, 0.6), 0.2 + 0.7 * drift) * 1.0 * g1; }
  let g2 = sn_lod(0.005, t);
  if (g2 > 0.0) { fine += sn_cryst(sn_rot(p, 1.9) + 1.3, 0.0065, 82u, sn_rot(sn_LW, 1.9), 0.3 + 0.6 * drift) * 0.9 * g2; }
  let g3 = sn_lod(0.0025, t);
  if (g3 > 0.0) { fine += sn_fine(sn_rot(p, 2.6) + 2.9, 0.0035, 85u, sn_rot(sn_LW, 2.6)).y * 0.45 * g3; }

  d.height = 0.02 * tanh(h / 0.02);
  d.color = 1.0 + clamp(vec3f(form, clump, fine), vec3f(-0.98), vec3f(0.98));
  d.metal = saturate(zone);
  return d;
}
// ---- close views only: softer, flowing wind forms ----
fn sn_smax(a: f32, b: f32, k: f32) -> f32 { let h = max(k - abs(a - b), 0.0) / k; return max(a, b) + h * h * k * 0.25 * saturate(min(a, b) * 8.0); }

// b = (bend, wave phase, scallop frequency, asymmetry)
fn sn_flow(l: vec2f, wid: f32, kind: f32, b: vec4f, rag: f32) -> f32 {
  let u = l.x;
  if (u < -1.15 || u > 1.15 || abs(l.y) > wid * 1.9 + 0.45) { return 0.0; }
  // bent spine
  let sp = b.x * (u * u - 0.35) + 0.045 * sin(u * 2.6 + b.y);
  var hw = wid * sqrt(saturate((u + 1.1) / 0.85)) * (1.0 - mix(0.62, 0.4, kind) * smoothstep(-0.35, 1.15, u));
  var y = l.y - sp;
  let side = select(-1.0, 1.0, y > 0.0);
  // scalloped, broken edge: cusped bites of uneven size
  let ph = u * b.z * 0.8 + b.y * 1.7 + side * 2.1 + rag * 3.0 + 0.8 * sin(u * 3.7 + b.y);
  let sc = abs(sin(ph)) * (0.6 + 0.4 * sin(u * 2.3 + b.y * 3.1 + side));
  let sc2 = abs(sin(ph * 2.37 + 1.3));
  hw *= 1.35 - 0.18 * sc - 0.06 * sc2 + 0.1 * rag;
  // one side a long ramp, the other a shorter cut face
  let cutS = saturate(0.5 + 0.5 * side * b.w);
  hw *= mix(1.25, 0.9, cutS);
  y = y / max(hw, 0.03);
  let ay = abs(y);
  if (ay >= 1.0) { return 0.0; }
  // crest rounded a little
  let rr = 0.14;
  let a = (sqrt(ay * ay + rr * rr) - rr) / (sqrt(1.0 + rr * rr) - rr);
  let ramp = (1.0 - a) * (1.0 - a) * (1.0 + 1.1 * a);
  let face = (1.0 - smoothstep(0.05, 1.0, a)) * (1.0 - 0.35 * a);
  let slab = (1.0 - smoothstep(0.5, 1.0, a)) * (0.65 + 0.35 * (1.0 - a));
  let prof = mix(mix(ramp, face, cutS * 0.85), slab, kind * 0.7);
  // saddles along the spine
  let sad = 0.9 + 0.1 * sin(u * 4.1 + b.y * 2.9) * sin(u * 1.7 + b.y);
  let along = smoothstep(-1.1, mix(-0.78, -0.88, kind), u + rag * 0.06) * (1.0 - smoothstep(-0.4, 1.15, u));
  return prof * along * sad;
}
struct SnF { o: array<vec4f, 8>, e: array<vec4f, 8>, b: array<vec4f, 8>, n: i32, fl: f32, sd: f32 };
fn sn_fh(l: vec2f, G: ptr<function, SnF>) -> f32 {
  let sd = (*G).sd;
  let rag = sn_n(l * vec2f(5.0, 7.0) + sd, 111u);
  var h = 0.0;
  for (var i = 0; i < (*G).n; i++) {
    let t = (*G).o[i]; let e = (*G).e[i];
    let r = (l - t.xy) / t.z;
    let q = vec2f(e.x * r.x + e.y * r.y, e.x * r.y - e.y * r.x);
    let v = sn_flow(q, t.w, e.z, (*G).b[i], rag) * e.w;
    if (v > 0.0) { h = sn_smax(h, v, 0.3); }
  }
  if (h > 0.0) {
    // worn flutes and small scoops on the body
    let f1 = sn_n(vec2f(l.x * 2.2 + sd + rag * 0.5, l.y * 9.0), 112u);
    let f2 = sn_n(vec2f(l.x * 6.0 + sd, l.y * 17.0 + rag), 113u);
    h *= 1.0 + (*G).fl * (f1 * 0.9 + f2 * 0.3);
  }
  return max(h, 0.0);
}

fn sn_flows(w: vec2f, S: vec2f, s: u32, t: f32, dens: f32, warp: vec2f) -> vec4f {
  let q = w / S; let o = floor(q - 0.5); let c0 = vec2i(o);
  var H = 0.0; var lt = 0.0; var zone = 0.0;
  for (var j = 0; j < 2; j++) { for (var i = 0; i < 2; i++) {
    let c = c0 + vec2i(i, j); let hs = sn_hash(c, s); let r = sn_f4(hs);
    let on = saturate((dens - r.w) * 8.0);
    if (on <= 0.0) { continue; }
    let r2 = sn_f4(sn_mix(hs)); let r3 = sn_f4(sn_mix(hs ^ 0x51ed27u));
    let R = S.x * (0.3 + 0.22 * r.z);
    let d = (q - (vec2f(c) + 0.4 + 0.2 * r.xy)) * S / R;
    let zm = length(d / vec2f(1.6, 1.35));
    if (zm > 1.0) { continue; }
    let fade = (1.0 - smoothstep(0.7, 1.0, zm)) * on;
    zone = max(zone, (1.0 - smoothstep(0.45, 1.0, zm)) * on);
    let ang = (r2.x - 0.5) * 0.7;
    let ca = cos(ang); let sa = sin(ang);
    let M = mat2x2f(ca, -sa, sa, ca);
    let l = M * d + warp; let L = M * sn_L;
    var G: SnF; G.fl = 0.2 * sn_lod(0.08 * R, t); G.sd = r.y * 50.0;
    var hh = hs;
    let habit = i32(r2.w * 3.999);
    var main = 1 + i32(r2.y * 1.99);
    if (habit == 1) { main = 3 + i32(r2.y * 2.99); }
    if (habit == 2) { main = 3 + i32(r2.y * 1.99); }
    if (habit == 3) { main = 2 + i32(r2.y * 1.99); }
    G.n = min(main + 3, 8);
    let bend = (r3.w - 0.5) * 0.5;
    let asym = select(1.0, -1.0, r3.z > 0.25) * sign(L.y + 0.001);
    let spread = 0.16 + 0.14 * r3.x;
    for (var m = 0; m < G.n; m++) {
      hh = sn_mix(hh + u32(m) * 977u);
      let g = sn_f4(hh); let g2 = sn_f4(sn_mix(hh));
      let fm = f32(m) - f32(main - 1) * 0.5;
      var off = vec2f((g.x - 0.5) * 0.4 + f32(m) * 0.3, fm * 0.3);
      var len = (1.1 - 0.4 * f32(m)) * (0.8 + 0.3 * g.z);
      var wid = 0.3 + 0.14 * g.w; var kind = 0.0; var tw = (g2.x - 0.5) * 0.2;
      var amp = 0.8 + 0.25 * g2.z;
      if (habit == 1) {
        off = vec2f((g.x - 0.5) * 0.8 + fm * (r3.y - 0.5) * 0.5, fm * spread * 4.0 / f32(main) + (g.y - 0.5) * 0.1);
        len = 0.35 + 0.75 * g.z * g.z + 0.1; wid = 0.24 + 0.2 * g.w; tw = (g2.x - 0.5) * 0.22;
        amp = 0.65 + 0.4 * g2.z;
      }
      if (habit == 2) {
        off = vec2f((g.x - 0.5) * 1.3, fm * 1.1 / f32(main) + (g.y - 0.5) * 0.25);
        len = 0.3 + 0.5 * g.z * g.z; wid = 0.34 + 0.18 * g.w; tw = (g2.x - 0.5) * 0.5; kind = step(0.7, g2.y) * 0.6;
        amp = 0.65 + 0.4 * g.z;
      }
      if (habit == 3) {
        off = vec2f(fm * 0.45 + (g.x - 0.5) * 0.3, (g.y - 0.5) * 0.5);
        len = 0.5 + 0.45 * g.z; wid = 0.42 + 0.2 * g.w; tw = (g2.x - 0.5) * 0.4; kind = 1.0; amp *= 0.75;
      }
      if (m == main) {
        // low shared body that ties the ridges together
        off = vec2f(0.1, 0.0); len = 1.15; wid = select(0.5, 0.62, habit > 0); kind = 0.0; tw = 0.0; amp = 0.3;
      } else if (m > main) {
        // small satellite tongues
        off = vec2f((g.x - 0.5) * 1.5, (g.y - 0.5) * 1.1);
        len = 0.22 + 0.2 * g.z; wid = 0.4 + 0.15 * g.w; tw = (g2.x - 0.5) * 0.4; kind = 0.0; amp = 0.3 + 0.25 * g2.z;
      }
      G.o[m] = vec4f(off, len, wid * 1.1);
      G.e[m] = vec4f(cos(tw), sin(tw), kind, amp);
      G.b[m] = vec4f(bend + (g2.w - 0.5) * 0.3, g2.y * 6.28 + g.x * 3.0, (3.0 + 3.5 * g.w) * (0.6 + 0.6 * len), asym * (0.6 + 0.4 * g2.w));
    }
    let e = max(0.03, t / R * 1.0);
    let a = (0.75 + 0.25 * r2.z) * fade;
    let h0 = sn_fh(l, &G);
    let h1 = sn_fh(l + L * e, &G);
    let h2 = sn_fh(l + L * 0.1, &G);
    let h3 = sn_fh(l + L * 0.22, &G);
    let h4 = sn_fh(l + L * 0.34, &G);
    let sl = (h0 - h1) / e * 0.36;
    let occ = max(max(smoothstep(0.05, 0.35, h2 - h0) * 0.85, smoothstep(0.16, 0.5, h3 - h0) * 0.7), smoothstep(0.3, 0.65, h4 - h0) * 0.45);
    let up = max(sl, 0.0);
    let dn = max(-sl, 0.0);
    let v = (up * 1.8 / (1.0 + 1.5 * up) + 0.25 * h0) * (1.0 - 0.8 * occ) - max(min(dn / (0.3 + dn) * 1.3, 1.0), occ * 0.8) * 0.56;
    lt += clamp(v, -1.0, 1.0) * a;
    H = max(H, h0 * a);
  } }
  return vec4f(H, lt, zone, saturate(H * 2.5));
}

// Irregular crumb of powder: stretched, angular, ragged outline.
fn sn_crumb(d: vec2f, ax: vec2f, st: f32, g: vec4f, rag: f32) -> f32 {
  let l = vec2f(dot(d, ax), dot(d, vec2f(-ax.y, ax.x)) * st);
  let an = atan2(l.y, l.x);
  let lobe = 1.0 + 0.22 * sin(an * 2.0 + g.x * 6.28) + 0.16 * sin(an * 3.0 + g.y * 6.28) + 0.1 * sin(an * 5.0 + g.z * 6.28);
  let poly = max(max(dot(l, vec2f(0.8, 0.6)), dot(l, vec2f(-0.5, 0.866)) * (0.9 + 0.4 * g.w)), max(dot(l, vec2f(-0.9, -0.43)), dot(l, vec2f(0.3, -0.95)) * (0.9 + 0.4 * g.x)));
  return mix(length(l) / lobe, poly * 1.1, 0.4) + rag;
}
fn sn_lumpn(p: vec2f, S: f32, s: u32, dens: f32, t: f32) -> vec2f {
  let q = p / S; let o = floor(q - 0.5); let c0 = vec2i(o);
  var H = 0.0; var lt = 0.0;
  for (var j = 0; j < 2; j++) { for (var i = 0; i < 2; i++) {
    let c = c0 + vec2i(i, j); let hs = sn_hash(c, s); let r = sn_f4(hs);
    let on = saturate((dens - r.w) * 12.0);
    if (on <= 0.0) { continue; }
    let R = 0.2 + 0.16 * r.z;
    let d = (q - (vec2f(c) + 0.35 + 0.3 * r.xy)) / R;
    if (dot(d, d) > 5.5) { continue; }
    let g = sn_f4(sn_mix(hs)); let g2 = sn_f4(sn_mix(hs ^ 0x9e37u));
    let ax = normalize(g2.xy - 0.5 + vec2f(0.01, 0.0));
    let st = 1.15 + 0.5 * g2.z;
    let nq = q * 9.0;
    let rag = sn_n(nq, 121u) * 0.22 + sn_n(nq * 2.3, 122u) * 0.12;
    let e = clamp(t / (S * R) * 1.2, 0.1, 0.6);
    let o2 = (g2.zw - 0.5) * 1.3;
    let r0 = min(sn_crumb(d, ax, st, g, rag), sn_crumb((d - o2) * 1.7, ax.yx, 1.3, g2, rag));
    let rs = min(sn_crumb(d + sn_LW * 0.5, ax, st, g, rag), sn_crumb((d - o2 + sn_LW * 0.35) * 1.7, ax.yx, 1.3, g2, rag));
    let rl = min(sn_crumb(d + sn_LW * 0.22, ax, st, g, rag), sn_crumb((d - o2 + sn_LW * 0.22) * 1.7, ax.yx, 1.3, g2, rag));
    let body = 1.0 - smoothstep(0.85 - e, 0.9 + e * 0.5, r0);
    let top = saturate(1.0 - r0 * r0);
    let f = clamp((rl - r0) * 3.5 + dot(d, sn_LW) * 0.5, -1.0, 1.0);
    let sh = (1.0 - smoothstep(0.6, 1.05 + e, rs)) * (1.0 - body);
    let v = body * (0.45 + 0.9 * f) - sh * 0.55;
    lt += clamp(v, -0.7, 0.95) * on;
    H = max(H, sqrt(top) * on);
  } }
  return vec2f(H, lt);
}

fn sn_near(p: vec2f, t: f32) -> Detail {
  var d = detailInit();
  let w = vec2f(dot(p, sn_W), dot(p, sn_C));
  var h = 0.0; var form = 0.0; var clump = 0.0; var fine = 0.0; var zone = 0.0; var cov = 0.0;
  let warp = vec2f(sn_n(w * vec2f(5.0, 8.0), 61u), sn_n(w * vec2f(5.0, 7.0) + 4.0, 62u)) * vec2f(0.08, 0.08)
    + vec2f(sn_n(w * 14.0, 66u), sn_n(w * 16.0 + 3.0, 67u)) * 0.03;
  let g = sn_flows(w, vec2f(0.6, 0.55), 21u, t, 0.62, warp);
  h += g.x * 0.014; form += g.y; zone = g.z; cov = g.w;
  let g2s = sn_flows(w + vec2f(3.7, 1.3), vec2f(0.3, 0.28), 22u, t, 0.36, warp);
  let m = 1.0 - 0.7 * zone;
  h += g2s.x * 0.007 * m; form += g2s.y * 0.85 * m; zone = max(zone, g2s.z * m * 0.8); cov = max(cov, g2s.w * m);

  // fewer, irregular lumps
  let grp = smoothstep(0.0, 0.6, sn_n(p * 4.5, 69u));
  let c = sn_lumpn(p, 0.1, 71u, (0.05 + 0.25 * grp) * (1.0 - 0.8 * cov), t);
  h += c.x * 0.008; clump += c.y * 1.2;
  let c2 = sn_lumpn(p + 3.1, 0.04, 72u, (0.005 + 0.07 * grp) * (1.0 - 0.8 * cov), t);
  clump += c2.y * 0.9;

  let calm = 1.0 - 0.6 * cov;
  clump += (sn_pillow(p + warp * 0.3, 0.13, 75u) + 0.7 * sn_pillow(p + 7.7, 0.065, 76u)) * 0.45 * calm;

  if (cov > 0.02) {
    let sc = vec2f(14.0, 90.0); let qq = w * sc;
    fine += (sn_n(qq, 63u) - sn_n(qq + sn_L * sc * 0.005, 63u)) * 0.35 * cov;
  }

  // coarser crystals gathered into a few drifts; the finest grain stays everywhere
  let dn0 = sn_n(p * 22.0, 86u) + 0.5 * sn_n(p * 7.0, 89u);
  let drift = smoothstep(-0.5, 0.6, dn0);
  let few = smoothstep(0.1, 0.7, sn_n(p * 11.0, 87u) * 0.8 + 0.6 * sn_n(p * 26.0, 88u));
  let busy = smoothstep(0.3, 0.9, zone);
  // on coarser pages the finest grain is gone, so more of the middle sizes stay
  let crs = smoothstep(0.0007, 0.0013, t);
  let d1 = mix(0.05 + 0.1 * crs + 0.85 * few, 0.2 + 0.7 * drift, busy);
  fine += sn_cryst(sn_rot(p, 0.6), 0.012, 81u, sn_rot(sn_LW, 0.6), d1) * mix(0.65 + 0.15 * crs, 0.8, busy);
  let g2 = sn_lod(0.005, t);
  fine += sn_cryst(sn_rot(p, 1.9) + 1.3, 0.0065, 82u, sn_rot(sn_LW, 1.9), mix(0.15 + 0.2 * crs + 0.6 * few, 0.3 + 0.6 * drift, busy)) * (0.7 + 0.3 * crs) * g2;
  let g3 = sn_lod(0.0025, t);
  fine += sn_fine(sn_rot(p, 2.6) + 2.9, 0.0035, 85u, sn_rot(sn_LW, 2.6)).y * 0.55 * max(g3, 0.5 * crs);

  d.height = 0.02 * tanh(h / 0.02);
  d.color = 1.0 + clamp(vec3f(form, clump, fine), vec3f(-0.98), vec3f(0.98));
  d.metal = saturate(zone);
  return d;
}
fn sn_dist(p: vec2f, t: f32) -> Detail {
  var d = detailInit();
  var h = 0.0; var crisp = 0.0; var soft = 0.0;
  let grp = smoothstep(-0.5, 0.5, sn_n(p * 11.0, 91u));
  let k1 = sn_lod(0.006, t);
  var rag = 0.0;
  if (k1 > 0.0) { rag = sn_n(p * 160.0, 92u) * 0.15 * k1; }
  let ka = sn_lod(0.025, t);
  let da = 0.2 + 0.5 * grp;
  var top = 0.0;
  if (ka > 0.0) {
    let c = sn_chunk(p, 0.04, 94u, da, rag, t);
    top = c.x;
    h += (c.x - 0.2 * da) * 0.008 * ka; crisp += c.y * 0.9 * ka;
  }
  let kb = sn_lod(0.009, t);
  let db = 0.4 + 0.5 * grp;
  if (kb > 0.0) {
    let c = sn_chunk(p + 5.1, 0.014, 95u, db, rag * 1.3, t);
    let m = kb * (1.0 - 0.5 * top);
    h += (c.x - 0.2 * db) * 0.0035 * m; crisp += c.y * 0.7 * m;
  }
  let kc = sn_lod(0.004, t);
  if (kc > 0.0) {
    let c = sn_fine(p + 2.3, 0.005, 96u, sn_LW);
    h += (c.x - 0.25) * 0.0008 * kc; soft += c.y * 0.7 * kc;
  }
  let kd = sn_lod(0.0015, t);
  if (kd > 0.0) {
    let c = sn_fine(p, 0.002, 97u, sn_LW);
    h += (c.x - 0.25) * 0.0003 * kd; soft += c.y * 0.6 * kd;
  }
  d.height = 0.012 * tanh(h / 0.012);
  d.color = 1.0 + clamp(vec3f(0.0, crisp, soft), vec3f(-0.98), vec3f(0.98));
  return d;
}

//                                                                          
fn sn_zone1(w: vec2f, S: vec2f, s: u32, dens: f32) -> f32 {
  let q = w / S; let c0 = vec2i(floor(q - 0.5));
  var zone = 0.0;
  for (var j = 0; j < 2; j++) { for (var i = 0; i < 2; i++) {
    let c = c0 + vec2i(i, j); let r = sn_f4(sn_hash(c, s));
    let on = saturate((dens - r.w) * 8.0);
    if (on <= 0.0) { continue; }
    let R = S.x * (0.34 + 0.12 * r.z);
    let d = (q - (vec2f(c) + 0.4 + 0.2 * r.xy)) * S / R;
    zone = max(zone, (1.0 - smoothstep(0.45, 1.0, length(d / vec2f(1.6, 1.35)))) * on);
  } }
  return zone;
}
fn sn_zone(p: vec2f, t: f32) -> f32 {
  let w = vec2f(dot(p, sn_W), dot(p, sn_C));
  let thin = 1.0;
  let za = sn_zone1(w, vec2f(0.6, 0.55), 21u, 0.62 * thin) * sn_lod(0.1, t);
  let kb = sn_lod(0.05, t) * (1.0 - 0.5 * smoothstep(0.004, 0.01, t));
  let zb = sn_zone1(w + vec2f(3.7, 1.3), vec2f(0.3, 0.28), 22u, 0.32 * thin);
  return saturate(max(za, zb * kb * (1.0 - 0.7 * za) * 0.8));
}


// ---- film distance: wind-carved forms that survive the grazing view
// One sastruga in its own frame, x downwind in -1..1. A long ramp rises to a crest; the flank turned
// from the sun drops in a short cut face and throws a shadow beside it. hd moves the crest along the body.
fn sn_sas(l: vec2f, wid: f32, L: vec2f, e: f32, sd: f32, bend: f32, hd: f32) -> f32 {
  let u = l.x;
  if (u < -1.0 || u > 1.0 || abs(l.y) > wid * 3.4 + 0.45) { return 0.0; }
  let sp = bend * (u * u - 0.3) + 0.05 * sin(u * 3.1 + sd) + 0.02 * sin(u * 7.3 + sd * 1.7);
  let y = (l.y - sp) * select(-1.0, 1.0, L.y > 0.0);   // + toward the sun
  let prof = smoothstep(-1.0, hd, u) * (1.0 - smoothstep(hd + 0.15, 1.0, u));
  let hw = wid * prof * (0.95 + 0.35 * sn_n(vec2f(u * 3.0 + sd, sd), 181u) + 0.1 * abs(sin(u * 8.0 + sd)));
  if (hw < 0.005) { return 0.0; }
  let ee = max(e, 0.01);
  // lit ramp on the sun side, brightest at the crest
  let ramp = hw * (1.05 + 0.6 * fract(sd * 3.7));
  let ee2 = max(ee, hw * (0.1 + 0.12 * fract(sd * 5.3)));
  let lit = smoothstep(-ee2, ee2, y) * pow(1.0 - saturate(y / (ramp * 1.3)), 0.8);
  // cut face and cast shadow on the far side
  let face = hw * (1.1 + 0.6 * sn_n(vec2f(u * 2.5 + sd, 3.0), 182u));
  let dk = (1.0 - smoothstep(-ee2, ee2, y)) * (1.0 - smoothstep(face * 0.2, face * 1.15, -y)) * (1.0 - 0.4 * saturate(-y / face));
  let amp = smoothstep(0.0, 0.7, prof);
  return (lit * 0.85 - dk) * amp;
}
// Irregular patches of worked ground, drawn out along the wind, 0 calm .. 1 worked.
fn sn_work(w: vec2f, sc: f32, s: u32) -> f32 {
  let q0 = w / (vec2f(1.2, 1.0) * sc);
  let q = q0 + vec2f(sn_n(q0 * 1.6, s), sn_n(q0 * 1.6 + 9.0, s + 1u)) * 0.3;
  let c0 = vec2i(floor(q - 0.5));
  var f = 0.0;
  for (var j = 0; j < 2; j++) { for (var i = 0; i < 2; i++) {
    let c = c0 + vec2i(i, j); let r = sn_f4(sn_hash(c, s + 3u));
    let d = q - (vec2f(c) + 0.3 + 0.4 * r.xy);
    let R = 0.44 + 0.26 * r.z;
    f = max(f, 1.0 - smoothstep(R * 0.65, R, length(d)));
  } }
  return f;
}
fn sn_sases(w: vec2f, S: vec2f, s: u32, t: f32, dens: f32, sc: f32) -> vec2f {
  let q = w / S; let c0 = vec2i(floor(q));
  var lt = 0.0; var zone = 0.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let c = c0 + vec2i(i, j); let hs = sn_hash(c, s); let r = sn_f4(hs);
    let ctr = vec2f(c) + 0.15 + 0.7 * r.xy;
    let R = S.x * (0.3 + 0.3 * r.z);
    let d = (q - ctr) * S / R;
    let zm = length(d / vec2f(1.5, 1.3));
    if (zm > 1.0) { continue; }
    let cw = ctr * S;
    let fld = sn_work(cw, sc, s + 40u);
    let on = saturate((dens * fld - r.w) * 8.0);
    if (on <= 0.0) { continue; }
    let r2 = sn_f4(sn_mix(hs));
    let fade = (1.0 - smoothstep(0.7, 1.0, zm)) * on;
    zone = max(zone, (1.0 - smoothstep(0.5, 1.0, zm)) * on);
    // the wind veers over the ground, and each group strays from it
    let ang = sn_n(cw / (sc * 1.5), s + 50u) * 0.55 + (r2.x - 0.5) * 0.6;
    let l = sn_rot(d, ang); let L = sn_rot(sn_L, ang);
    let n = 3 + i32(r2.y * 2.99);
    let spread = 0.45 + 0.45 * r2.w;
    var hh = hs; var best = 0.0;
    for (var m = 0; m < n; m++) {
      hh = sn_mix(hh + u32(m) * 977u);
      let g = sn_f4(hh); let g2 = sn_f4(sn_mix(hh ^ 0x51edu));
      let fm = (f32(m) / f32(n - 1) - 0.5) * 2.0;
      let off = vec2f((g.x - 0.5) * 1.1 + fm * (r2.z - 0.5) * 0.9, fm * spread * 0.8 + (g.y - 0.5) * 0.45);
      let len = 0.45 + 0.75 * g.z * g.z + 0.1;
      let wid = (0.1 + 0.12 * g.w * g.w + 0.06 * g.w) / len * (0.75 + 0.55 * len);
      let tw = (g2.x - 0.5) * 0.4;
      let v = sn_sas(sn_rot(l - off, tw) / len, wid, sn_rot(L, tw), t / (R * len), g.x * 30.0 + g2.y * 7.0, (g2.z - 0.5) * 0.32, -0.55 + 0.45 * g2.w) * (0.75 + 0.35 * fract(g.w * 5.1 + g.x));
      if (abs(v) > abs(best)) { best = v; }
    }
    let gv = best * fade * (0.85 + 0.2 * fract(r2.w * 7.1));
    if (abs(gv) > abs(lt)) { lt = gv; }
  } }
  return vec2f(lt, zone);
}
// Wind ripples: short curved lips scattered across the wind, each with its own length, curve and lean.
// A gentle ramp rises toward the sun and ends in a short steep face.
fn sn_rip(w: vec2f, pitch: f32, s: u32, t: f32) -> f32 {
  let S = vec2f(pitch * 1.4, pitch * 2.6);
  let q = w / S; let c0 = vec2i(floor(q - 0.5));
  var o = 0.0;
  for (var j = 0; j < 2; j++) { for (var i = 0; i < 2; i++) {
    let c = c0 + vec2i(i, j); let hs = sn_hash(c, s); let r = sn_f4(hs);
    if (r.w > 0.6) { continue; }
    let g = sn_f4(sn_mix(hs));
    let d = (q - (vec2f(c) + 0.3 + 0.4 * r.xy)) * S / pitch;
    let l = sn_rot(d, (g.x - 0.5) * 0.6);
    let v = l.y / (0.9 + 0.8 * r.z);
    if (abs(v) > 1.0) { continue; }
    let env = 1.0 - v * v;
    let x = -(l.x + (g.y - 0.3) * 0.5 * v * v) / (0.4 + 0.3 * env);
    if (abs(x) > 1.0) { continue; }
    let e = clamp(t / pitch * 1.5, 0.06, 0.4);
    let k = smoothstep(-e, e, x);
    let lit = smoothstep(-1.0, 0.0, x) * (1.0 - k);
    let dk = k * (1.0 - smoothstep(0.1, 0.6 + 0.4 * g.z, x));
    let val = (lit * 0.9 - dk) * env * (0.45 + 0.65 * g.w);
    if (abs(val) > abs(o)) { o = val; }
  } }
  return o;
}
fn sn_film(p: vec2f, t: f32) -> vec2f {
  let w0 = vec2f(dot(p, sn_W), dot(p, sn_C)) + vec2f(23.4,1.8);
  // a broad warp bends, stretches and squeezes everything laid out along the wind
  let wa = vec2f(sn_n(w0 / 2.4, 191u), sn_n(w0 / 2.4 + 17.0, 192u));
  let wb = vec2f(sn_n(w0 / 0.8 + 5.0, 193u), sn_n(w0 / 0.8 + 29.0, 194u));
  let w = w0 + wa * 0.5 + wb * 0.1;
  var form = 0.0; var fine = 0.0; var zone = 0.0;
  // each size of form serves the range of footprints where it spans about 6-40 pixels
  let big = smoothstep(0.0015, 0.004, t);
  let kc = sn_lod(0.15, t) * big;
  if (kc > 0.0) {
    let g = sn_sases(w + vec2f(11.3, 5.1), vec2f(0.95, 0.8), 23u, t, 1.4, 2.4);
    form += g.x * kc * 1.15; zone = g.y * kc;
  }
  let ka = sn_lod(0.07, t) * (1.0 - 0.6 * big);
  if (ka > 0.0) {
    let g = sn_sases(w, vec2f(0.5, 0.42), 21u, t, 1.4, 1.3);
    let m = ka * (1.0 - 0.8 * zone);
    form += g.x * m * 1.15; zone = max(zone, g.y * m);
  }
  let patch_ = smoothstep(0.25, 0.7, sn_n(w / vec2f(1.4, 1.0), 131u));
  let free = 1.0 - 0.85 * zone;
  if (patch_ > 0.0 && free > 0.0) {
    let kr = sn_lod(0.1000 * 0.4, t) * (1.0 - big);
    var rp = 0.0;
    if (kr > 0.0) { rp += sn_rip(w, 0.1000, 140u, t) * kr; }
    let kr2 = sn_lod(0.1000, t) * (1.0 - kr) * 0.6;
    if (kr2 > 0.0) { rp += sn_rip(w + 4.0, 0.1000 * 2.5, 150u, t) * kr2; }
    form += rp * patch_ * free * 0.75;
  }
  // crystalline clusters gathered in drifts
  let drift = smoothstep(-0.3, 0.7, sn_n(p * 22.0, 86u) + 0.5 * sn_n(p * 7.0, 89u));
  let g1 = sn_lod(0.009, t);
  if (g1 > 0.0) { fine += sn_cryst(sn_rot(p, 0.6), 0.012, 81u, sn_rot(sn_LW, 0.6), 0.15 + 0.6 * drift) * 0.8 * g1; }
  let g2 = sn_lod(0.005, t);
  if (g2 > 0.0) { fine += sn_cryst(sn_rot(p, 1.9) + 1.3, 0.0065, 82u, sn_rot(sn_LW, 1.9), 0.3 + 0.6 * drift) * 0.9 * g2; }
  return vec2f(clamp(form, -0.98, 0.98), clamp(fine, -0.98, 0.98));
}

// Pages carry both looks so APPLY can choose by pixel size:
// r = film forms and lumps, g = close forms and lumps, b = film grain, metal = close grain.
fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  if (part == 1u) {
    var d = sn_dist(p, texel);
    d.color = vec3f(d.color.g, d.color.g, d.color.b); d.metal = saturate(0.5 + 0.5 * (d.color.b - 1.0));
    return d;
  }
  var n = detailInit();
  var oc = vec2f(0.0);
  if (texel > 0.0005) { oc = sn_film(p, texel); }
  let ff = oc.x;
  var nf = ff; var ng = oc.y;
  if (texel < 0.003) {
    n = sn_near(p, texel);
    let nc = n.color - 1.0;
    nf = clamp(nc.r * 1.1 + nc.g * 0.9, -0.98, 0.98); ng = nc.b;
  }
  var d = detailInit();
  d.height = n.height;
  d.color = 1.0 + vec3f(ff, nf, oc.y);
  d.metal = saturate(0.5 + 0.5 * ng);
  return d;
}`;

export const APPLY = /* wgsl */ `
// soft limit, separate for darkening (a) and brightening (b)
fn sn_lim(x: f32, a: f32, b: f32) -> f32 { let m = select(a, b, x > 0.0); return m * x / (m + abs(x)); }
fn sn_apply(s: TxS, host: TxSnow) -> TxSnowOut {
  var o = tx_snow_out(host);
  let k = s.k;
  let G = 1.1;      // strength up close
  let GF = 1.8;     // strength at film distance
  let CS = 0.4;     // sun taken back per unit of host grain removed, up close
  let CG = 0.1;    // sky taken back per unit of host grain removed, up close
  let FS = 0.22;     // the same at film distance
  let FG = 0.25;
  let SK = 0.1;
  let NS = 1.06;    // sun trim up close
  let NG = 0.955;    // sky trim up close
  let NF = 1.2;     // strength of the close forms
  let NH = 0.1;     // host grain kept back at grazing angles
  let NV = 0.1;     // lift for long-lens close views
  let NW = 0.25;     // easing of forms there
  let dist = saturate(host.dist01);
  let open = 1.0 - smoothstep(0.15, 0.5, dist);
  let far = smoothstep(0.00056, 0.00078, host.px);
  let ch = s.color - 1.0;
  let zone = sn_zone(host.p, max(host.foot * 0.6, 0.0003)) * step(dist, 0.5);
  let bw = saturate(host.bw * 1.25);
  let crest = mix(0.5, saturate(0.5 + 0.5 * host.bd.w + 0.3 * host.bd.x), bw);
  let room = 1.0 / (1.0 + 0.6 * length(host.gLm));
  let away = mix(0.8, 1.0, smoothstep(0.1, 0.8, host.lane));
  let seam = mix(0.4, 1.0, smoothstep(0.0, 0.4, abs(dist - 0.5) * 2.0));
  // the nearest foreground of the film frame gets a little more
  let fore = mix(1.0, mix(0.75, 1.3, smoothstep(0.0018, 0.0035, host.foot)) * (1.0 - 0.4 * smoothstep(0.006, 0.012, host.foot)), far);
  let wgt = k * seam * mix(G, GF, far) * fore * mix(0.6, room * away, open);

  // most of the host's even grain goes; a little more stays in the worked groups
  let grz = smoothstep(2.0, 4.0, host.foot / max(host.px, 1e-6));
  let cut = mix(mix(0.68, 0.62, zone) - NH * grz, mix(0.35, 0.2, zone), far) * saturate(k) * open;
  o.fine = 1.0 - cut;
  o.gDet = host.gLm + (host.gDet - host.gLm) * (1.0 - cut);
  o.gDetSoft = host.gLm + (host.gDetSoft - host.gLm) * (1.0 - cut);

  let cw = mix(1.0, mix(0.85, 1.15, crest), open);
  let lens = smoothstep(5.0, 11.0, host.px / max(tx_px(1.0), 1e-8));
  let f = mix(ch.g * mix(1.0, NF * (1.0 - NW * lens), open), ch.r, far) * cw * wgt;
  let g = mix((s.metal - 0.5) * 2.0, ch.b, far) * wgt;
  // shadows come out of the sun and are filled with sky, so they stay blue and clean
  let dn = saturate(-f * 1.3); let up = max(f, 0.0);
  let x = up * 2.4 + g * 1.3;
  let sun = sn_lim(x + 0.35 * abs(x), 0.7, 3.0) - dn * mix(0.75, 0.62, far);
  let y = up * mix(0.85, 0.6, far) + g * 0.5;
  let sky = sn_lim(y + 0.4 * abs(y), 0.3, 1.0) + dn * mix(SK * (1.0 - open), SK * -0.5, far);
  // grazing close views lost less light with the grain
  let gz = 1.0 - 1.0 * smoothstep(0.0007, 0.0016, host.foot);
  let cs = mix(CS * gz, FS, far) * cut; let cg = mix(CG * gz, FG, far) * cut;
  let tn = saturate(k) * (1.0 - far) * open;
  let lift = NV * lens;
  o.sunGain = max((1.0 + sun) * (1.0 - cs) * mix(1.0, NS + lift, tn), 0.05);
  o.gain = (1.0 + sky) * (1.0 - cg) * mix(1.0, NG + lift, tn);
  if (far > 0.0) {
    // film distance: broad lit and shaded faces in both sun and sky light
    let gz2 = smoothstep(1.2, 4.0, host.foot / max(host.px, 1e-6));
    let fw = saturate(k) * seam * mix(0.6, mix(0.8, 1.0, room) * away * cw, open) * (1.0000) * mix((0.6500), 1.0, gz2) * (1.0 - (0.4000) * smoothstep(0.004, 0.012, host.px));
    let v = clamp(ch.r * fw, -1.2, 1.2);
    let vu = max(v, 0.0); let vd = max(-v, 0.0);
    let gr = ch.b * fw;
    let trim = 1.0 + (mix((0.0000), (0.0200), gz2) + (0.0000) * smoothstep(0.004, 0.012, host.px)) * saturate(k) * open;
    let fsun = max((1.0 + (2.8000) * vu - (0.9200) * min(vd, 1.0) + gr * 0.8) * (1.0 - cs) * trim, 0.05);
    let fsky = max((1.0 + (1.0000) * vu - (0.3000) * min(vd, 1.0) + gr * 0.35) * (1.0 - cg) * trim, 0.2);
    o.sunGain = mix(o.sunGain, fsun, far);
    o.gain = mix(o.gain, fsky, far);
  }
  return o;
}`;
