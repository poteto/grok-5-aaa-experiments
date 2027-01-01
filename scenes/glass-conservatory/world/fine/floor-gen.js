const COMMON = /* wgsl */ `
fn flH(c: vec2i, s: u32) -> vec4f { return st_hash(c, s); }
fn flN(p: vec2f, s: u32) -> f32 { return st_gnoise(p, 0, s); }

fn flJag(x: f32, s: u32) -> f32 {
  let i = floor(x); let c = i32(i); return mix(st_h1(vec2i(c, 0), s), st_h1(vec2i(c + 1, 0), s), x - i) - 0.5;
}
fn flJag2(p: vec2f, s: u32) -> f32 { let i = floor(p); let f = p - i; let c = vec2i(i);
  let a = st_h1(c, s); let b = st_h1(c + vec2i(1, 0), s); let d = st_h1(c + vec2i(0, 1), s);
  let e = st_h1(c + vec2i(1, 1), s);
  if (f.x + f.y < 1.0) { return a + (b - a) * f.x + (d - a) * f.y - 0.5; }
  return e + (d - e) * (1.0 - f.x) + (b - e) * (1.0 - f.y) - 0.5;
}
fn flFbm(p: vec2f, size: f32, n: i32, tx: f32, s: u32) -> f32 { return st_mfbm(p, size, n, tx, s); }
`;

export const STONE =
  COMMON +
  /* wgsl */ `
struct FlFlag { l: vec2f, sz: vec2f, id: u32, age: f32, wear: f32, on: f32 };
fn flFlag(p: vec2f) -> FlFlag {
  var F = FlFlag(p, vec2f(100.0), 7u, 0.5, 0.4, 0.0);
  if (st_layoutCount() == 0u) { return F; }
  let G = st_layout(0u); let G2 = st_layout(1u);
  let c = vec2i(floor((p - G.xy) / G.z));
  if (c.x < 0 || c.y < 0 || c.x >= i32(G.w) || c.y >= i32(G2.x)) { return F; }
  let ids = st_layout(2u + u32(c.y * i32(G.w) + c.x));
  var best = -0.03;
  for (var k = 0; k < 4; k++) {
    let i = ids[k]; if (i < 0.5) { break; }
    let b = u32(G2.y) + (u32(i) - 1u) * 3u;
    let A = st_layout(b); let B = st_layout(b + 1u); let C = st_layout(b + 2u);
    let r = p - A.xy; let l = vec2f(dot(r, A.zw), dot(r, B.xy));
    let e = min(min(l.x, l.y), min(B.z - l.x, B.w - l.y));
    if (e > best) { best = e; F = FlFlag(l, B.zw, u32(C.x), C.y, C.z, 1.0); }
  }
  return F;
}

//
struct FlDot { d: f32, rad: f32, r: vec4f, o: vec2f };
fn flDot(p: vec2f, size: f32, rmin: f32, rmax: f32, s: u32) -> FlDot {
  let q = p / size; let c = vec2i(floor(q)); let f = q - floor(q);
  let h = st_hash(c, s); let h2 = st_hash(c, s + 977u);
  let rad = mix(rmin, rmax, h.z * h.z);
  let ctr = rad + (1.0 - 2.0 * rad) * h.xy;
  let o = (f - ctr);
  return FlDot((length(o) - rad) * size, rad * size, vec4f(h2.xyz, h.w), o * size);
}

fn flPlan(p: vec2f) -> vec2f {
  let second = p.y >= -9.4; let o = select(vec2f(-5.7, -28.3), vec2f(-4.6, -9.6), second);
  let t = clamp((p - o) / 0.0188, vec2f(1.0), vec2f(511.0, 1023.0));
  return (t + vec2f(select(0.0, 512.0, second), 0.0)) / 1024.0;
}
//
fn flOld(id: u32, k: u32) -> vec3f {
  var v = vec3u(id * 1664525u + k * 1013904223u, k * 747796405u + id, id ^ (k * 2891336453u));
  for (var i = 0; i < 2; i++) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> vec3u(16u); }
  return vec3f(v >> vec3u(8u)) / 16777216.0;
}
//
//
fn flBound(i: f32, s: u32) -> f32 { return i + (st_h1(vec2i(i32(i), 17), s) - 0.5) * 0.7; }
fn flLam(v: f32, s: u32) -> vec3f {
  var i = floor(v); var a = flBound(i, s); var b = flBound(i + 1.0, s);
  if (v < a) { i -= 1.0; b = a; a = flBound(i, s); } else if (v > b) { i += 1.0; a = b; b = flBound(i + 1.0, s); }
  return vec3f(i, (v - a) / (b - a), b - a);
}
fn flLamR(i: f32, s: u32) -> vec4f { return st_hash(vec2i(i32(i), 29), s); }

//
fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  var d = detailInit();
  var F = flFlag(p);
  var grow = 0.3;
  if (st_layoutCount() > 0u) { let uv = flPlan(p); F.wear = st_map(0u, uv).x; grow = st_map(1u, uv).x; }
  let s = F.id * 7919u + 13u;
  let R = st_hash(vec2i(i32(F.id), 1), 5u); let R2 = st_hash(vec2i(i32(F.id), 2), 5u);
  let o1 = flOld(F.id, 1u); let o2 = flOld(F.id, 2u); let o3 = flOld(F.id, 3u); let o4 = flOld(F.id, 4u);
  var l = F.l; var sz = F.sz; var edge = 0.3; var dish = 0.5;
  if (F.on > 0.5) { let e2 = min(l, sz - l); edge = min(e2.x, e2.y); let u = (l / sz - 0.5 - (o3.xy - 0.5) * 0.3) * 2.0; dish = exp(-dot(u, u) * 1.8); }
  else { l = p + 40.0; sz = vec2f(80.0); }

  //
  let zone = flFbm(l + R2.xy * 20.0, 0.22, 3, 0.004, s + 10u);
  let rough0 = 0.55 + 0.45 * o2.z;
  //
  let own = (R2.z - 0.5) * 0.4;
  let polish = smoothstep(0.3, 0.95, dish * (0.6 + 0.4 * F.wear) + zone * 1.1 + own) * select(0.6, 1.0, F.on > 0.5);

  //
  let ang = select(0.0, 1.5708, sz.y > sz.x) + (R.z - 0.5) * 0.7;
  let q = st_rot(ang) * l + R2.xy * 30.0;

  var col = vec3f(1.0); var h = 0.0; var rough = 0.0; var cav = 1.0; var vr = 0.0;

  //
  let dip = mix(0.05, 0.1, R.w);          //
  let bend = flN(q / vec2f(0.9, 0.6), s + 20u) * 0.05 + flN(q / vec2f(0.35, 0.2), s + 21u) * 0.01;
  let rag = (flN(q / vec2f(0.04, 0.02), s + 22u) * 0.004 + flN(q / vec2f(0.008, 0.005), s + 23u) * 0.002 * st_fade(0.004, texel));
  let v = (q.y + bend + rag) / dip;
  let L = flLam(v, s + 24u);
  let th = L.z * dip;                         //
  let soft = max(texel * 1.5, 0.006 + 0.01 * polish) / th;
  let A = flLamR(L.x, s + 25u); let B = flLamR(L.x - 1.0, s + 25u);
  let bl = smoothstep(0.0, min(soft, 0.9), L.y);
  let lam = mix(B, A, bl);
  //
  let bset = flN(vec2f(q.x / 0.9, v / 5.0), s + 26u);
  let bedK = (0.7 + 0.6 * R.x) * (1.0 - 0.25 * polish);
  let farK = smoothstep(0.0003, 0.004, texel);
  let nearK = 1.0 - smoothstep(0.001, 0.006, texel);
  let tone = ((lam.x - 0.5) * 0.26 * (0.5 + 0.5 * st_fade(th, texel)) + bset * 0.34 + (L.y - 0.5) * 0.08 * (lam.w - 0.3)) * (1.0 + 0.8 * farK);
  col *= 1.0 + tone * bedK;
  col *= mix(vec3f(1.0), vec3f(1.05, 1.0, 0.92), saturate(lam.y * 1.4 - 0.4 + bset) * bedK);
  col *= mix(vec3f(1.0), vec3f(0.97, 1.0, 1.04), saturate(0.6 - lam.y * 1.4 - bset) * bedK);
  let coarse = saturate(lam.z * 1.2 - 0.1);   //
  //
  let rel = (1.15 - 0.3 * polish);
  h += ((lam.w - 0.5) * 0.002 + (L.y - 0.5) * 0.001 * lam.w) * rel * bedK * (1.0 + farK);
  rough += (coarse - 0.5) * 0.08;

  //
  {
    let fd = dip / 12.0; let kf = st_fade(fd * 0.8, texel);
    if (kf > 0.0) {
      let fv = (q.y + bend + rag * 0.5 + flN(q / vec2f(0.08, 0.03), s + 27u) * 0.002) / fd;
      let M = flLam(fv, s + 28u); let fa = flLamR(M.x, s + 29u); let fb = flLamR(M.x - 1.0, s + 29u);
      let fr = mix(fb, fa, smoothstep(0.0, min(0.9, max(texel * 1.5, 0.0015) / (M.z * fd)), M.y));
      let run = saturate(0.55 + flN(vec2f(q.x / 0.12, fv / 3.0), s + 30u) * 1.5);
      let k = kf * run * (0.5 + 0.6 * lam.y) * bedK * (1.0 - 0.15 * polish);
      col *= 1.0 + (fr.x - 0.5) * 0.14 * k;
      h += (fr.y - 0.5) * 0.0002 * k * rel;
    }
  }

  //
  {
    let km = st_fade(0.006, texel);
    let st = flN(vec2f(q.x / 0.05, (q.y + bend) / 0.012), s + 35u) + flN(vec2f(q.x / 0.016, (q.y + bend) / 0.006), s + 36u) * 0.6 * km;
    col *= 1.0 + st * 0.14 * (1.0 - 0.2 * polish);
    h += st * 0.0005 * rel;
  }

  //
  //
  var spall = 0.0;
  {
    let cell = vec2f(0.32, 0.2);
    let sq = q / cell; let c = vec2i(floor(sq)); let r = st_hash(c, s + 40u);
    if (r.w < 0.55 * rough0 + 0.1) {
      let r2 = st_hash(c, s + 41u);
      let ctr = (vec2f(c) + 0.5 + (r.xy - 0.5) * 0.2) * cell; let rad = cell * vec2f(0.22 + 0.14 * r.z, 0.18 + 0.14 * r2.x);
      var o = (q - ctr) / rad;
      o.y += (flN(q / 0.06, s + 42u) * 0.25 + flJag2(q / 0.015, s + 43u) * 0.12 * st_fade(0.01, texel));
      o.x += flN(q / 0.07, s + 44u) * 0.3;
      let dd = (length(o) - 1.0) * rad.y;
      let side = saturate(0.5 - o.y * 0.8 * select(-1.0, 1.0, r2.y > 0.5));
      let wdt = mix(0.035, 0.008, side) + polish * 0.01 + texel;
      let m = saturate(0.5 - dd / wdt);
      let dep = m * side * side * (0.6 + 0.4 * r2.z);
      let k = 1.0 - 0.4 * polish;
      h -= dep * 0.002 * k;
      spall = m * saturate(side * 1.8) * k;
      col *= 1.0 + 0.12 * spall;
      cav *= 1.0 - 0.06 * dep * k * (1.0 - smoothstep(0.0, 0.015, -dd));
      rough += 0.06 * spall;
    }
  }

  //
  var tool = 0.0;
  {
    var has = 1.0; let has0 = step(o4.x, 0.6); var reachK = (0.3 + 0.3 * o4.y) * (1.2 - 0.4 * F.wear);
    if (F.id >= 1028u && F.id <= 1037u) {
      let on = F.id == 1030u || F.id == 1032u || F.id == 1033u || F.id == 1034u;
      reachK = select(0.35, 0.45, on); }
    if (F.on < 0.5) { has = 0.0; }
    let kf = st_fade(0.014, texel);
    if (has > 0.0 && kf > 0.0) {
      let e = min(l, sz - l); let side = select(l, sz - l, o2.xy > vec2f(0.5));
      let dist = min(select(side.x, side.y, o1.y > 0.5), min(e.x, e.y) * 2.5);
      let reach = min(sz.x, sz.y) * reachK;
      var ta = select(0.0, 1.5708, sz.x > sz.y) + (o1.z - 0.5) * 0.3 + select(-0.6, 0.6, o4.z > 0.5);
      if (F.id == 50u) { ta = 0.5; }
      let tq = st_rot(ta) * l;
      let pitch = 0.022 + 0.006 * R2.w;
      let u = tq.x / pitch + flN(tq / vec2f(0.06, 0.12), s + 50u) * 0.9;
      let row = floor(u); let fu = u - row; let rr = st_hash(vec2i(i32(row), 3), s + 51u);
      //
      let sl = 0.05 + 0.04 * rr.x; let w = tq.y / sl + rr.y * 7.0; let si = floor(w); let fw = w - si;
      let sr = st_hash(vec2i(i32(row), i32(si)), s + 52u);
      let keep = (1.0 - smoothstep(reach * 0.3, reach * 1.1, dist + zone * 0.2 + (rr.z - 0.5) * 0.08 + (sr.x - 0.5) * 0.06)) * has0;
      let rest = (0.6 + 0.45 * saturate(0.5 + flN(tq / vec2f(0.1, 0.16), s + 53u) * 1.8)) * (0.8 + 0.3 * sr.y) * nearK;
      let k = max(keep * 0.8 * (1.0 - 0.6 * polish), rest * 0.22 * (1.0 - 0.6 * polish)) * (1.0 - 0.4 * spall) * smoothstep(0.006, 0.025, edge) * kf * step(0.12, sr.w);
      let wid = (0.24 + 0.14 * sr.y);
      let x = abs(fu - 0.5 + (sr.z - 0.5) * 0.25 + (fw - 0.5) * (sr.x - 0.5) * 0.3) / max(wid, 0.05);
      let along = smoothstep(0.0, 0.15, fw) * (1.0 - smoothstep(0.7 + 0.2 * sr.w, 1.0, fw));
      let prof = saturate(1.3 - x * x * 1.3) * along * (0.75 + 0.25 * sr.w);
      let lip = saturate(1.0 - abs(x - 1.25) * 3.0) * along * k;
      tool = prof * k;
      h -= tool * 0.0016;
      col *= 1.0 + 0.06 * k - 0.2 * tool + 0.08 * lip;
      cav *= 1.0 - 0.15 * tool; rough += 0.06 * tool;
    }
  }

  //
  {
    let grp = smoothstep(0.1, 0.5, flN(q / 0.15, s + 60u)) * (0.4 + 0.6 * R.y) * (1.0 - polish);
    let grp2 = saturate(0.7 + flN(q / 0.08, s + 65u) * 1.5) * nearK;
    for (var i = 0; i < 3; i++) {
      let size = select(select(0.05, 0.024, i == 1), 0.012, i == 2);
      let kf = st_fade(size * 0.5, texel);
      let dens = max(grp * select(select(0.25, 0.4, i == 1), 0.0, i == 2), grp2 * (1.0 - 0.5 * polish) * select(select(0.2, 0.3, i == 1), 0.3, i == 2));
      if (kf <= 0.0 || dens <= 0.0) { continue; }
      let D = flDot(q + f32(i) * 3.3, size, 0.13, 0.27, s + 61u + u32(i));
      if (D.r.w > dens || D.d > D.rad * 0.8) { continue; }
      let oo = D.o * vec2f(0.75, 1.0 + D.r.y * 0.6);
      let jag = (flN(D.o / (D.rad * 0.9) + D.r.xy * 20.0, s + 63u) * 0.45 + flJag2(D.o / (D.rad * 0.4) + D.r.yx * 20.0, s + 64u) * 0.25) * D.rad;
      let t = saturate(1.0 - (length(oo) + jag) / D.rad);
      let bowl = smoothstep(0.0, 0.8, t) * kf;
      h -= bowl * min(D.rad * 0.22, 0.0013) * (1.0 - 0.3 * polish);
      col *= 1.0 - mix(0.12, 0.2, nearK) * bowl; cav *= 1.0 - 0.2 * bowl; rough += 0.05 * bowl;
    }
  }

  //
  let patchy = saturate(0.5 + flN(q / vec2f(0.09, 0.05), s + 69u) * 1.6);
  let gk0 = (0.7 + 0.4 * coarse + 0.4 * spall + 0.2 * tool) * (0.8 + 0.4 * rough0) * mix(0.8, 1.3, patchy) * mix(1.05, 0.9, polish);
  var rank = 0.0;
  //
  {
    let kc = nearK;
    if (kc > 0.0) {
      for (var i = 0; i < 2; i++) {
        let size = select(0.016, 0.007, i == 1);
        let k = st_fade(size * 1.2, texel) * kc * mix(0.9, gk0, 0.5) * select(0.55, 0.75, i == 1);
        if (k <= 0.0) { continue; }
        let wq = q + vec2f(flN(q / (size * 1.3), s + 80u), flN(q / (size * 1.3), s + 81u)) * size * 0.5;
        let g = st_pt(wq * vec2f(0.8, 1.0) + f32(i) * 3.1, size, 1.0, s + 82u + u32(i));
        let crown = smoothstep(0.0, 1.0, 1.0 - g.d / (size * 0.75));
        var gc = vec3f((g.r.x - 0.5) * 0.3 * (0.5 + 0.5 * crown));
        if (g.r.y > 0.84) { gc = vec3f(-0.38, -0.39, -0.4) * crown; }
        else if (g.r.y < 0.14) { gc = vec3f(0.32) * crown; }
        else if (g.r.y < 0.25) { gc = vec3f(0.08, 0.0, -0.1) * crown; }
        col *= 1.0 + (gc + 0.012) * k;
        h += (crown - 0.4) * (g.r.z - 0.3) * size * 0.07 * k;
        rank += (g.r.w - 0.5) * 0.6 * k;
      }
    }
  }
  for (var i = 0; i < 3; i++) {
    let size = select(select(0.003, 0.0016, i == 1), 0.00085, i == 2);
    let kf = st_fade(size * 1.3, texel);
    let amp = select(select(0.8 + 0.4 * coarse, 1.0, i == 1), 1.0, i == 2);
    if (kf <= 0.0) { continue; }
    let g = st_pt(q * vec2f(0.85, 1.0) + f32(i) * 7.7, size, 1.0, s + 70u + u32(i));
    let k = kf * gk0 * amp;
    let crown = saturate(1.0 - g.d / (size * (0.6 + 0.4 * g.r.z)));
    var gc = vec3f(1.0 + (g.r.x - 0.5) * 0.4);
    if (g.r.y > 0.93) { gc = vec3f(0.72, 0.71, 0.7); }             //
    else if (g.r.y < 0.08) { gc = vec3f(1.25, 1.25, 1.25); }        //
    else if (g.r.y < 0.2) { gc = vec3f(1.06, 0.99, 0.93); }         //
    col *= mix(vec3f(1.0), gc * (0.95 + 0.1 * crown) * vec3f(0.985, 0.99, 0.995), k);
    h += ((g.r.x - 0.5) * 0.4 + dot(g.o / size, g.r.zw - 0.5) * 0.8 + (crown - 0.4) * 0.7) * size * 0.16 * k;
    cav *= 1.0 - 0.08 * (0.6 - crown) * min(k, 1.0);
    rank += (fract(g.r.w * 7.1 + g.r.x) - 0.5) * 0.5 * kf * select(1.0, 0.7, i == 2);
  }

  //
  //
  var reachC = 0.0;
  if (F.on > 0.5 && edge < 0.2) {
    let e2 = min(l, sz - l); let onX = e2.x < e2.y;
    let side = select(select(2, 3, l.y > sz.y * 0.5), select(0, 1, l.x > sz.x * 0.5), onX);
    let along = select(l.x, l.y, onX);
    let guard = smoothstep(0.15, 0.4, distance(p, vec2f(-2.961, -19.286)));
    let dmg = (0.35 + 0.3 * o3.z * (0.6 + F.age)) * guard;
    let cs = 0.22; let c0 = floor(along / cs - 0.5);
    let jag = flJag(along / 0.014 + f32(side) * 50.0, s + 90u) * 0.2 * st_fade(0.014, texel) + flJag(along / 0.04 + f32(side) * 20.0, s + 94u) * 0.3;
    for (var i = 0; i <= 1; i++) {
      let r = st_hash(vec2i(i32(c0) + i, side), s + 91u);
      if (r.x > dmg) { continue; }
      let at = (c0 + f32(i) + 0.3 + 0.4 * r.y) * cs;
      let dep = 0.035 + 0.045 * r.z * r.z; let wid = min(dep * (1.2 + 0.8 * r.w), 0.14);
      let u = (along - at) / wid; if (abs(u) > 1.0) { continue; }
      let uu = abs(u + 0.35 * (r.w - 0.5) * (1.0 - abs(u)));
      let prof = min(1.0, max(1.0 - uu, 0.0) * 1.5);
      reachC = max(reachC, dep * prof * (1.0 + jag));
    }
    let cr = st_hash(vec2i(select(0, 1, l.x > sz.x * 0.5) + select(0, 2, l.y > sz.y * 0.5), 9), s + 92u);
    if (cr.x < dmg * 1.3) {
      let dep = 0.07 + 0.05 * cr.y; let far2 = max(e2.x, e2.y);
      reachC = max(reachC, (dep - far2 * (0.7 + 0.3 * cr.z)) * (1.0 + jag * 0.5));
    }
    reachC = clamp(reachC, 0.0, 0.12) * (1.0 - smoothstep(0.16, 0.2, edge));
    //
    let run = saturate(0.5 + flN(vec2f(along / 0.15, f32(side) * 3.7), s + 93u) * 1.6);
    let wm = (1.0 - smoothstep(0.01, 0.03 + 0.03 * run, edge)) * run * st_fade(0.05, texel) * guard;
    col *= 1.0 + 0.14 * wm; h -= wm * 0.004;
  }

  //
  col *= 1.0 + (0.1 + 0.16 * (1.0 - nearK)) * (polish - 0.35);
  //
  col *= mix(vec3f(1.0), vec3f(0.98, 0.96, 0.93), (1.0 - polish) * patchy);

  col *= vec3f(1.07, 1.07, 1.08) * (1.0 + 0.03 * nearK);
  cav *= 0.9;
  d.color = col; d.height = h; d.rough = reachC * 8.0 - 0.5; d.cavity = cav; d.variance = 0.0;
  //
  d.metal = saturate(0.1 + 0.8 * polish + rank * 0.03);
  return d;
}
`;

export const MOSS =
  COMMON +
  /* wgsl */ `
fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  var d = detailInit();
  let w = vec2f(st_mnoise(p, 0.03, 201u), st_mnoise(p, 0.03, 202u)) * 0.006;
  let q = p + w;
  var cush = 0.0; var crank = 0.5; var ctone = 0.5; var cdir = vec2f(0.0);
  {
    let size = st_fit(0.022); let nc = st_cells(0.022); let c0 = vec2i(floor(q / size));
    for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
        let c = c0 + vec2i(i, j); let r = st_hash(st_cell(c, nc), 203u);
        let o = q - (vec2f(c) + 0.15 + 0.7 * r.xy) * size; let rad = size * (0.55 + 0.45 * r.z);
        let t = length(o) / rad; let v = sqrt(max(1.0 - t * t, 0.0)) * (0.6 + 0.4 * r.w);
        if (v > cush) {
          cush = v; ctone = fract(r.w * 7.3 + r.x); crank = fract(r.z * 5.1 + r.y * 3.0); cdir = o / rad;
        }
      }
    }
  }
  let broad = st_mnoise(p, 0.08, 204u);
  let kc = st_fade(0.02, texel);
  let kl2 = st_fade(0.005, texel);
  var lobe2 = 0.6;
  if (kl2 > 0.0) {
    let g = st_pt(q, 0.0075, 1.0, 205u);
    lobe2 = mix(0.6, sqrt(saturate(1.0 - g.d * g.d / (0.0062 * 0.0062))) * (0.7 + 0.3 * g.r.x), kl2);
  }
  let cu = mix(0.6, cush, kc);

  let size = st_fit(0.0034); let nc = st_cells(0.0034); let ks = st_fade(0.0022, texel);
  var sh = 0.38; var leaf = 0.5; var stone = 0.5; var srank = 0.5; var tip = 0.0;
  if (ks > 0.0) {
    let sp = p + cdir * 0.0;
    let c0 = vec2i(floor(sp / size)); var top = -1.0;
    for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
        let c = c0 + vec2i(i, j); let r = st_hash(st_cell(c, nc), 210u);
        var o = sp - (vec2f(c) + 0.1 + 0.8 * r.xy) * size;
        let rad = size * (0.75 + 0.5 * r.z);
        let dist = length(o); if (dist > rad) { continue; }
        let a = atan2(o.y, o.x) + r.w * 6.283;
        let nl = 5.0 + floor(r.x * 3.0);
        let lobe = abs(fract(a / 6.2831853 * nl) - 0.5) * 2.0;
        let t = dist / rad;
        let star = mix(1.0, 0.35, lobe);
        let kl = st_fade(0.0008, texel);
        let ext = mix(0.8, star, kl);
        if (t > ext) { continue; }
        let v = (1.0 - t / ext * 0.9) * (0.5 + 0.5 * r.w) - lobe * 0.25 * kl;
        if (v > top) {
          top = v; leaf = 1.0 - lobe * kl; stone = fract(r.y * 13.1 + r.z); srank = fract(r.x * 7.7 + r.w * 3.3);
          tip = t / ext;
        }
      }
    }
    sh = mix(0.38, max(top, 0.0), ks); leaf = mix(0.5, leaf, ks); stone = mix(0.5, stone, ks);
    srank = mix(0.5, srank, ks); tip *= ks;
  }
  let h = cu * 0.006 * (0.65 + 0.5 * lobe2) + sh * 0.0022;
  let lit = saturate(cu * 0.75 + (lobe2 - 0.6) * 0.9 + (sh - 0.38) * 1.5 + 0.05);
  var col = mix(vec3f(0.4, 0.45, 0.48), vec3f(1.7, 1.6, 1.5), lit);
  col *= 0.85 + 0.3 * leaf;
  col *= mix(vec3f(0.9, 1.0, 1.1), vec3f(1.15, 1.02, 0.85), mix(0.5, ctone, kc));
  col *= 0.85 + 0.3 * stone;
  let dead = step(0.86, stone) * (1.0 - cu * 0.6) + smoothstep(0.2, 0.5, broad) * 0.5;
  col = mix(col, vec3f(1.4, 0.9, 1.1) * (0.6 + 0.6 * lit), saturate(dead) * 0.6);
  col *= 1.0 + broad * 0.25;

  let kk = st_fade(0.0006, texel);
  if (kk > 0.0) {
    let cs = st_fit(0.012); let c = vec2i(floor(p / cs)); let r = st_hash(st_cell(c, st_cells(0.012)), 220u);
    if (r.w < 0.18 * saturate(broad * 3.0 + 0.6)) {
      let o = (vec2f(c) + 0.5) * cs; let dir = st_rot(r.x * 6.283) * vec2f(0.004, 0.0);
      let sg = st_seg(p, o - dir, o + dir);
      let stalk = st_line(sg.x, 0.00025, texel) * kk;
      let cap = st_cover(length((p - o - dir)) - 0.0007, texel) * kk;
      col = mix(col, vec3f(1.9, 0.9, 0.9), max(stalk * 0.8, cap));
    }
  }
  d.color = col * vec3f(0.87, 0.91, 0.95);
  d.height = h;
  d.cavity = saturate(0.45 + 0.55 * cu) * (0.7 + 0.3 * saturate(sh * 1.6));
  d.rough = (0.5 - sh) * 0.1;
  d.variance = (1.0 - ks) * 0.05;
  d.metal = saturate(0.5 + (0.55 - cush) * 0.75 + (crank - 0.5) * 0.3 + broad * 0.35 + (srank - 0.5) * 0.12 + (0.42 - sh) * 0.15 + (0.6 - lobe2) * 0.25);
  return d;
}
`;

export const GRIT =
  COMMON +
  /* wgsl */ `
fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  var d = detailInit();
  var h = flFbm(p, 0.02, 3, texel, 301u) * 0.002;
  var col = vec3f(0.8, 0.8, 0.8); var top = 0.0; var cov = 0.0;
  let kb = st_fade(0.002, texel);
  if (kb > 0.0) { let g = st_pt(p, 0.0035, 1.0, 303u); let g2 = st_pt(p, 0.0014, 1.0, 304u);
    let b1 = saturate(1.0 - g.d / 0.0028); let b2 = saturate(1.0 - g2.d / 0.0011) * st_fade(0.001, texel);
    h += (b1 * 0.0008 * (0.5 + g.r.x) + b2 * 0.0003) * kb;
    col *= 1.0 + ((b1 - 0.45) * 0.5 + (g.r.y - 0.5) * 0.3 + (b2 - 0.4) * 0.25 * st_fade(0.001, texel)) * kb;
  }
  let drift = saturate(0.55 + st_mnoise(p, 0.06, 302u) * 1.5);
  for (var k = 0; k < 3; k++) {
    let s0 = select(select(0.011, 0.005, k == 1), 0.0022, k == 2); let size = st_fit(s0); let nc = st_cells(s0);
    let dens = select(select(0.3, 0.45, k == 1), 0.4, k == 2) * (0.5 + 0.7 * drift);
    let kf = st_fade(size * 0.5, texel);
    let meanC = vec3f(1.25, 1.23, 1.2);
    if (kf <= 0.0) { col = mix(col, meanC, dens * 0.3); continue; }
    let c0 = vec2i(floor(p / size - 0.5));
    var m = 0.0; var gc = vec3f(1.0); var gh = 0.0;
    for (var j = 0; j <= 1; j++) { for (var i = 0; i <= 1; i++) {
        let c = c0 + vec2i(i, j); let cc = st_cell(c, nc); let r = st_hash(cc, 310u + u32(k));
        if (r.w > dens) { continue; }
        let r2 = st_hash(cc, 320u + u32(k));
        let o = st_rot(r2.x * 6.283) * (p - (vec2f(c) + 0.25 + 0.5 * r.xy) * size);
        let rad = size * (0.22 + 0.26 * r.z);
        let e = o / vec2f(1.0, 0.6 + 0.4 * r2.y);
        let a = atan2(e.y, e.x); let nside = 5.0 + floor(r2.z * 3.0); let sec = 6.2831853 / nside;
        let poly = length(e) * cos((fract(a / sec) - 0.5) * sec) / cos(sec * 0.5);
        let dd = mix(poly, length(e), 0.1 + 0.5 * r2.w) - rad;
        let cv = st_cover(dd, texel);
        if (cv > 0.0) {
          let t = saturate(-dd / rad);
          let facet = 0.75 + 0.5 * dot(o / rad, vec2f(r.x - 0.5, r.y - 0.5));
          let hh = (0.4 + 0.6 * sqrt(t)) * rad * 0.7 * facet;
          if (hh > gh) { gh = hh; m = cv;
            let pick = fract(r2.x * 17.0 + r.z * 3.0);
            gc = select(select(vec3f(0.95, 0.9, 0.85), vec3f(1.35, 1.33, 1.3), pick > 0.4), vec3f(1.8, 1.8, 1.75), pick > 0.88) * (0.8 + 0.4 * r2.y) * (0.8 + 0.3 * t);
          }
        } } }
    let base = mix(col, meanC, dens * 0.3);
    col = mix(base, mix(col, gc, m), kf);
    h = max(h, gh * kf * m + 0.0004 * m * kf);
    cov = max(cov, m * kf);
  }
  d.color = col * 1.13; d.height = h; d.cavity = 0.8 + 0.2 * cov;
  d.metal = saturate(0.5 + (cov - 0.25) * 0.4 * kb + (drift - 0.55) * 0.8 + st_mnoise(p, 0.012, 305u) * 0.4);
  return d;
}
`;

export const MICRO = /* wgsl */ `
fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  var d = detailInit();
  let kf = st_fade(0.0007, texel);
  if (kf <= 0.0) { return d; }
  var col = 1.0; var h = 0.0;
  if (part == 0u) {
    let size = st_fit(0.0012); let nc = st_cells(0.0012); let c0 = vec2i(floor(p / size));
    var top = 0.0; var tone = 0.5;
    for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
        let c = c0 + vec2i(i, j); let r = st_hash(st_cell(c, nc), 401u);
        let o = st_rot(r.z * 6.283) * (p - (vec2f(c) + 0.2 + 0.6 * r.xy) * size);
        let len = size * 0.95; let t = o.x / len * 0.5 + 0.5; if (t < 0.0 || t > 1.0) { continue; }
        let wd = size * 0.3 * sin(3.14159 * pow(t, 0.7)); let x = abs(o.y) / max(wd, 1e-6); if (x > 1.0) { continue; }
        let v = (0.4 + 0.6 * r.w) * (1.0 - x * x * 0.6) + (1.0 - smoothstep(0.0, 0.25, x)) * 0.15;
        if (v > top) { top = v; tone = fract(r.x * 9.1 + r.w); } } }
    col = 0.72 + 0.55 * top + (tone - 0.5) * 0.25 + 0.073; h = top * 0.0002;
  } else {
    let g = st_pt(p, 0.0008, 1.0, 411u); let g2 = st_pt(p, 0.0018, 1.0, 412u);
    let b = saturate(1.0 - g.d / 0.00065); let b2 = saturate(1.0 - g2.d / 0.0014);
    col = 0.84 + 0.3 * b + 0.15 * b2 + (g.r.x - 0.5) * 0.4 + select(0.0, 0.45, g.r.y > 0.95) - 0.072;
    h = b * 0.00015 + b2 * 0.0002;
  }
  d.color = vec3f(mix(1.0, col, kf)); d.height = h * kf;
  return d;
}
`;

export const CLUMP = /* wgsl */ `
fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  var d = detailInit();
  let w = vec2f(st_mnoise(p, 0.12, 501u), st_mnoise(p, 0.12, 502u)) * 0.02;
  let q = p + w;
  let grp = st_mnoise(p, 0.4, 503u) + st_mnoise(p, 0.2, 507u) * 0.5;
  var cush = 0.0; var tone = 0.5; var rank = 0.5;
  for (var k = 0; k < 2; k++) {
    let s0 = select(0.13, 0.065, k == 1); let size = st_fit(s0); let nc = st_cells(s0); let c0 = vec2i(floor(q / size));
    for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
        let c = c0 + vec2i(i, j); let r = st_hash(st_cell(c, nc), 504u + u32(k));
        let o = q - (vec2f(c) + 0.15 + 0.7 * r.xy) * size; let rad = size * (0.5 + 0.4 * r.z);
        let t = length(o) / rad; let v = sqrt(max(1.0 - t * t, 0.0)) * (0.65 + 0.35 * r.w) * select(1.0, 0.8, k == 1);
        if (v > cush) { cush = v; tone = fract(r.w * 7.3 + r.x); rank = fract(r.z * 5.1 + r.y * 3.0); } } }
  }
  let kf = st_fade(0.03, texel);
  let cu = mix(0.6, cush, kf);
  var col = mix(vec3f(0.45, 0.5, 0.55), vec3f(1.9, 1.8, 1.4), saturate(cu * 1.5 - 0.45));
  col *= mix(vec3f(0.9, 1.0, 1.1), vec3f(1.15, 1.03, 0.85), mix(0.5, tone, kf));
  d.color = col * vec3f(0.9, 0.92, 1.0); d.height = cu * 0.025; d.cavity = 0.55 + 0.3 * cu;
  d.metal = saturate(0.55 + (0.55 - cu) * 0.7 + (mix(0.5, rank, kf) - 0.5) * 0.2 - grp * 1.6);
  return d;
}
`;
