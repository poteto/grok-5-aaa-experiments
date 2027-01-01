export const LIVE_WGSL = `
//
//
//
struct Ribs { h: f32, c: f32, lobe: f32, pleat: f32, bead: f32 };
fn cupHash(id: f32) -> u32 { return hu(u32(id * 65535.0) + 17u); }

//
fn ribsAt(v: vec2f, rho: f32, R: f32, hsh: u32, aa: f32, reach: f32) -> Ribs {
  var o: Ribs;
  let rr = r3(hsh);
  let rad = max(length(v), 0.3);
  let n1 = 11.0 + floor(rr.z * 3.0);
  //
  let a0 = atan2(v.y, v.x) + rr.x * TAU_;
  let an = a0 + 0.09 * sin(a0 * 2.0 + rr.y * 6.0) + 0.04 * sin(a0 * 3.0 + rr.x * 9.0) + (rr.y - 0.5) * 0.3 * min(rho, 1.6);
  let thick = 0.9 + 0.3 * rr.y;
  let kb = vis(R * 0.3 / 256.0);
  for (var k = 0; k < 2; k++) {
    let x = an / TAU_ * n1 + 0.5 * f32(k);
    let cell = floor(x + 0.5); let f = x - cell;
    let hk = r3(hu(hsh + ((u32(i32(cell) + 960)) % u32(n1)) * 7u + u32(k) * 131u));
    let spacing = TAU_ / n1 * rad;
    let off = (f + (hk.x - 0.5) * 0.1) * spacing;
    let arc = abs(off);
    //
    let bead = (0.5 + 0.5 * sin(rad / (R * 0.4) * TAU_ + hk.y * 20.0) - 0.5) * kb;
    let w = min(R * (0.13 - 0.025 * f32(k)) * thick * (0.9 + 0.2 * hk.y) * mix(0.7, 1.05, ss(0.35, 0.95, rho)), spacing * 0.36) * (1.0 + 0.08 * bead);
    let start = select(0.56, 0.42, k == 0) + (hk.z - 0.5) * 0.08;
    let grow = ss(start, start + 0.14, rho);
    let xx = clamp(arc / max(w, 1e-3), 0.0, 1.0);
    let back = 1.0 - xx * xx;
    //
    let ex = (rho - 0.85) / 0.22;
    let lift = (0.85 + 0.3 * exp(-ex * ex) * (0.5 + 0.6 * hk.y)) * (1.0 - 0.2 * f32(k)) * (0.9 + 0.2 * hk.z) * (1.0 - ss(1.7 + 0.3 * hk.x, 2.15 + 0.2 * hk.x, rho));
    let hh = back * (0.65 + 0.35 * back) * grow * lift * reach * (1.0 + 0.15 * bead);
    if (hh > o.h) { o.h = hh; o.bead = bead * back * grow * reach; }
    o.c = max(o.c, (1.0 - ss(w * 0.55 - aa * 0.5, w + aa * 0.6, arc)) * grow * min(lift * 1.2, 1.0) * reach);
    if (k == 0) {
      //
      let lr = (rho - (start - 0.06)) / 0.08; let lt = off / max(min(R * 0.075, spacing * 0.36), 1e-3);
      let q2 = max(1.0 - lr * lr - lt * lt, 0.0);
      o.lobe = max(o.lobe, q2 * (1.6 - 0.6 * q2) * (0.7 + 0.4 * hk.x));
    }
  }
  //
  o.pleat = (0.5 + 0.5 * cos(an * n1)) * ss(0.14, 0.24, rho) * (1.0 - ss(0.3, 0.44, rho));
  return o;
}

//
fn discAt(v: vec2f, rho: f32, R: f32, hsh: u32, aa: f32, pleat: f32) -> vec4f {
  let rr = r3(hsh); let r4 = r3(hu(hsh + 5u));
  let ca = rr.z * TAU_; let cd = vec2f(cos(ca), sin(ca));
  let mq = vec2f(dot(v, cd), dot(v, vec2f(-cd.y, cd.x))) / R;
  let mr = length(mq * vec2f(0.7, 1.5));
  let disc = 1.0 - ss(0.28, 0.44, rho);
  let op = 0.9 + 0.7 * r4.y;
  let mouth = 1.0 - ss(0.03 * op, 0.1 * op + aa / R, mr);
  let lq = (mr - 0.15 * op) / 0.08; let lip = exp(-lq * lq);
  let pl = (pleat - 0.5 * disc * ss(0.14, 0.24, rho));
  return vec4f(disc * 0.07 + pl * 0.03 + lip * 0.09 - mouth * 0.14,
               disc * 0.18 + pl * 0.1 + lip * 0.22 - mouth * 0.55,
               disc * 0.5 + pl * 0.12 - lip * 0.2 + (rr.y - 0.5) * 0.3 * disc, disc);
}

fn cupsLive(uv: vec2f, C: vec4f) -> S {
  var o: S;
  let u = 1.0 / 256.0;
  let q = uv * 256.0 - 0.5; let B = gbin(q); let aa = TX * 256.0;
  //
  let ground = 0.22;
  var best = -1e9; var H = 0.0; var O = 0.0; var M = 0.0; var cover = 0.0;
  for (var i = 0u; i < B.y; i++) {
    let k = geo[B.x + i] * 8u; let A = gf(k);
    let d = wd(q - A.xy); let l = length(d) / A.z;
    if (l > 2.2) { continue; }
    let hsh = cupHash(gf(k + 4u).z); let r4 = r3(hu(hsh + 5u));
    let a0 = atan2(d.y, d.x);
    let wob = 1.0 + 0.08 * sin(a0 * 2.0 + r4.x * TAU_) + 0.04 * sin(a0 * 3.0 + r4.y * TAU_);
    let size = 0.66 + 0.14 * r4.x;
    let rho = l * wob / size;
    if (rho > 2.4) { continue; }
    let tall = 0.85 + 0.3 * r4.z;
    let rq = (rho - 1.0) / 0.3; let rim = exp(-rq * rq);
    let skirt = 1.0 - ss(0.95, 2.1, rho);
    let outer = ground + (0.45 * skirt + 0.32 * rim) * tall;
    let deep = 0.32 + 0.16 * r4.y;
    let bowl = (1.0 - ss(0.15, 1.0, rho)) * deep;
    let prof = outer - bowl;
    let reach = 1.0 - ss(1.8, 2.35, rho);
    let rb = ribsAt(d, rho, A.z, hsh, aa, reach);
    //
    let own = select(outer + 0.1 * (1.0 - ss(1.5, 2.4, rho)) + rb.h * 0.08 * ss(1.2, 1.5, rho), 2.0 - rho, rho < 1.0);
    let dk = discAt(d / size * 0.85, rho, A.z, hsh, aa, rb.pleat);
    let inner = 1.0 - ss(0.55, 0.95, rho);
    let sepK = 0.55 + 0.45 * ss(0.25, 0.8, rho);
    let h = prof * 1.1 + rb.h * 0.17 * sepK + dk.x * 1.2 + rb.lobe * 0.13;
    let oo = (prof - 0.5) * 1.15 + (rb.h - 0.3 * reach) * 0.55 + rb.bead * 0.12 + dk.y * 1.6 + rb.lobe * 0.35;
    let mm = mix(-0.3, 0.2, inner) * reach - (rb.c - 0.4) * 0.24 * (1.0 - dk.w) * reach + dk.z - rb.lobe * 0.4 + (r4.z - 0.5) * 0.15 * reach;
    if (best < -1e8) { H = h; O = oo; M = mm; best = own; }
    else {
      let kk = ss(-0.05, 0.05, own - best);
      H = mix(H, h, kk); O = mix(O, oo, kk); M = mix(M, mm, kk); best = max(best, own);
    }
    cover = max(cover, reach);
  }
  if (best < -1e8) { H = ground * 1.1; O = (ground - 0.5) * 1.15; }
  //
  let outk = 1.0 - cover;
  if (outk > 0.0) {
    let c = cells(uv, vec2i(56), 0.8, 9u, 0.5);
    let x2 = max(1.0 - c.f1 * c.f1 / 0.3, 0.0);
    let b = (x2 * x2 - 0.2) * outk * vis(3.0 * u);
    H += b * 0.08; O += b * 0.2; M += b * 0.15;
  }
  o.h = H * LY.per * 0.5 * u; o.o = O; o.m = M;
  return o;
}

//
//
//

//
fn pairRibs(v: vec2f, o2: vec2f, R: f32, pair: u32, flip: f32, aa: f32, start: f32, rho: f32) -> vec3f {
  let L = length(o2); let nrm = o2 / L; let tng = vec2f(-nrm.y, nrm.x) * flip;
  let half_ = 0.5 * L;
  let s = max(dot(v, nrm), 0.0); let t = dot(v, tng);
  //
  let u = clamp(s / half_, 0.0, 1.0);
  let fan = max(u * (1.6 - 0.6 * u), 0.02);
  let c = t / fan;
  let pitch = R * 0.32;
  let hr = r3(hu(pair + 3u));
  let x = c / pitch + hr.x;
  let cell = floor(x + 0.5);
  let hk = r3(hu(pair + u32(i32(cell) + 512) * 13u));
  let slope = (1.6 - 1.2 * u) * c / half_;
  let stretch = 1.0 / sqrt(1.0 + slope * slope);
  let sp = pitch * fan * stretch;
  let arc = abs(x - cell + (hk.x - 0.5) * 0.16) * sp;
  let minor = f32((i32(cell) + 512) & 1);
  let rad = rho;
  let w = min(R * (0.12 - 0.025 * minor) * (0.85 + 0.3 * hk.y) * mix(0.7, 1.1, ss(0.3, 0.9, u)), sp * 0.42);
  let st = start + select(0.0, 0.22, minor > 0.5) + (hk.z - 0.5) * 0.1;
  let grow = ss(st, st + 0.18, rad);
  let xx = clamp(arc / max(w, 1e-3), 0.0, 1.0);
  let h = (1.0 - xx * xx) * grow * ss(0.04, 0.1, sp / R) * (1.0 - 0.2 * minor) * (0.8 + 0.4 * hk.z);
  let cov = (1.0 - ss(w - aa * 0.7, w + aa * 0.7, arc)) * grow;
  //
  let lr = (rad - (st - 0.04)) / 0.07; let lt = arc / max(min(R * 0.07, sp * 0.4), 1e-3);
  let q2 = max(1.0 - lr * lr - lt * lt, 0.0) * (1.0 - minor);
  return vec3f(h, cov, q2 * (1.5 - 0.5 * q2));
}

fn wallsLive(uv: vec2f, C: vec4f) -> S {
  var o: S;
  let u = 1.0 / 256.0; let R = LY.per * 0.5;
  let q = uv * 256.0 - 0.5; let B = gbin(q); let aa = TX * 256.0;
  var d1 = 1e9; var v1 = vec2f(0.0); var id = 0.0;
  for (var i = 0u; i < B.y; i++) {
    let k = geo[B.x + i] * 8u; let d = wd(q - gf(k).xy); let l = length(d);
    if (l < d1) { d1 = l; v1 = d; id = gf(k + 4u).z; }
  }
  d1 /= R;
  let hsh = cupHash(id); let rr = r3(hsh); let r4 = r3(hu(hsh + 5u));
  let ds = (r4.y - 0.5) * 0.1;
  var acc = 0.0; var near = 1e3; var wsum = 0.0; var top = 0.0; var rb = vec3f(0.0);
  let dir = v1 / max(length(v1), 1e-3);
  for (var i = 0u; i < B.y; i++) {
    let k = geo[B.x + i] * 8u; let d = wd(q - gf(k).xy); let o2 = v1 - d; let L2 = length(o2);
    if (L2 < 1e-3) { continue; }
    let dd = max(-dot(0.5 * (v1 + d), o2 / L2), 0.0) / R;
    acc += exp(-dd / 0.16);
    near = min(near, dd);
  }
  let wall = -log(max(acc, 1e-20)) * 0.16 + 0.03;
  let rho = mix(min(d1, 1.0), clamp(1.0 - wall * 1.05, 0.0, 1.0), ss(0.2, 0.7, 1.0 - wall));
  if (rho > 0.2) {
    for (var i = 0u; i < B.y; i++) {
      let k = geo[B.x + i] * 8u; let d = wd(q - gf(k).xy); let o2 = v1 - d; let L2 = length(o2);
      if (L2 < 1e-3) { continue; }
      let dd = max(-dot(0.5 * (v1 + d), o2 / L2), 0.0) / R - near;
      //
      let face = ss(0.0, 0.4, dot(dir, o2 / L2));
      if (dd > 0.4 || face <= 0.0) { continue; }
      let wt = exp(-dd / 0.06) * (1.0 - ss(0.25, 0.4, dd)) * face;
      let h2 = cupHash(gf(k + 4u).z);
      top = max(top, wt);
      rb += wt * pairRibs(v1, o2, R, hsh ^ h2, select(-1.0, 1.0, hsh < h2), aa, 0.4 + ds, rho);
      wsum += wt;
    }
    rb /= max(wsum, 1e-4);
    //
    rb *= mix(0.3, 1.0, ss(0.55, 0.9, top / max(wsum, 1e-4)));
  }
  let ew = 0.1 + aa / R;
  let wx = clamp(wall / (0.38 + 0.1 * vn(uv, vec2i(12), 8u) + ew * 0.5), 0.0, 1.0);
  var prof = ss(0.3, 1.0, rho) * 0.45 + (1.0 - wx * wx) * (1.0 - wx * wx) * 0.55;
  prof = 1.0 - (1.0 - prof) * mix(0.85 + 0.3 * r4.x, 1.0, ss(0.6, 0.95, rho));
  let inner = 1.0 - ss(0.4, 0.8, rho);
  let ca = rr.z * TAU_; let cd = vec2f(cos(ca), sin(ca));
  let mq = vec2f(dot(v1, cd), dot(v1, vec2f(-cd.y, cd.x))) / R;
  let mr = length(mq * vec2f(0.8, 1.5));
  let disc = 1.0 - ss(0.28 + ds, 0.44 + ds, rho);
  let op = 0.85 + 0.5 * r4.z;
  let mouth = 1.0 - ss(0.04 * op, 0.12 * op + aa / R, mr);
  let lip = 1.0 - ss(0.05, 0.27 * op, mr);
  let an = atan2(v1.y, v1.x);
  let pk = ss(0.12, 0.22, rho) * disc;
  let pleat = (cos(an * 8.0 + rr.x * 6.0) * 0.3) * pk;
  let cq = (rho - 0.5 - ds) / 0.1;
  let collar = exp(-cq * cq) * ss(0.3, 0.9, r1(hu(hsh + 9u)));
  //
  let sep = rb.x * mix(0.5, 1.0, ss(0.0, 0.25, wall));
  let H = prof * 1.2 + sep * 0.2 * (0.5 + 0.5 * ss(0.2, 0.8, rho)) + disc * 0.08 + pleat * 0.03 + lip * 0.07 + rb.z * 0.07 - mouth * 0.1 + collar * 0.07;
  o.h = H * R * u;
  o.o = (prof - 0.5) * 1.4 + (sep - 0.2) * 0.6 + disc * 0.2 + pleat * 0.12 + lip * 0.15 + rb.z * 0.15 - mouth * 0.4 + collar * 0.15;
  o.m = mix(-0.35, 0.2, inner) - (rb.y * mix(0.5, 1.0, ss(0.0, 0.25, wall)) - 0.4) * 0.2 * (1.0 - disc) + disc * 0.5 + pleat * 0.12 - rb.z * 0.2 + (rr.y - 0.5) * 0.3 * inner + collar * 0.3;
  return o;
}

//
//
//
fn poritesLive(uv: vec2f, C: vec4f) -> S {
  var o: S; o.keep = LY.keep;
  let n = i32(LY.n); let cs = 1.0 / LY.n;
  let m = 1.0 / LY.tile;
  let hn = max(3, i32(round(LY.tile / 0.03)));
  let wq = uv + (vec2f(vn(uv, vec2i(hn), 21u), vn(uv, vec2i(hn), 22u)) - 0.5) * (0.5 / f32(hn));
  let hp = wq * f32(hn); let hi = vec2i(floor(hp));
  var acc = 0.0; var tone = 0.0; var tw = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = hi + vec2i(x, y); let h = hc(c, vec2i(hn), 20u); let hr = r3(h);
    let d = hp - (vec2f(c) + 0.5 + (r2(h) - 0.5) * 0.7);
    let kr = 0.7 + 0.35 * hr.z;
    let x2 = max(1.0 - dot(d, d) / (kr * kr), 0.0);
    let b = x2 * x2 * (0.5 + 0.7 * hr.x);
    acc += b * b; tone += (hr.y - 0.5) * b * b; tw += b * b;
  } }
  let knob = sqrt(acc);
  tone /= max(tw, 1e-3);
  let kz = 0.4 + 0.8 * ss(0.3, 0.7, fbm(uv, max(2, hn / 6), 23u));
  var H = (knob - 0.4) * (0.006 * m) * kz;
  var O = (knob - 0.4) * 0.45 * kz;
  var M = tone * 0.3 * kz - (knob - 0.4) * 0.3 + (fbm(uv, max(2, hn / 5), 24u) - 0.5) * 0.5;

  var ch = vec3f(0.0);
  let k = vis(cs * 0.7);
  if (k > 0.0) {
    let cw = uv + (vec2f(vn(uv, vec2i(n / 4), 32u), vn(uv, vec2i(n / 4), 33u)) - 0.5) * cs * 0.7;
    let c = cells(cw, vec2i(n), 0.55, 30u, 0.5);
    let e = c.f2 - c.f1;
    let cr = r3(c.h);
    let an = atan2(c.d.y, c.d.x) + cr.x * TAU_;
    let k2 = vis(cs * 0.22);
    let aa = TX / cs;
    let rho = c.f1 / max(0.5 * (c.f1 + c.f2), 1e-3);
    let six = 0.5 + 0.5 * cos(an * 6.0);
    let twelve = mix(six, 0.5 + 0.5 * cos(an * 12.0), vis(cs * 0.14));
    //
    let wall = (1.0 - ss(0.0, 0.32 + aa, e)) * mix(1.0, 0.8 + 0.35 * twelve, k2);
    let bowl = ss(0.3, 1.0, rho);
    let sep = mix(0.4, ss(0.3, 0.9, mix(six, twelve, ss(0.6, 0.85, rho))), k2) * ss(0.4, 0.65, rho) * (1.0 - ss(0.85, 1.0, rho));
    let pr = (rho - 0.38) / 0.14;
    let pali = exp(-pr * pr) * mix(0.5, ss(0.2, 0.9, six), k2);
    let col = 1.0 - ss(0.05, 0.2, rho);
    let shut = wall * 0.6 + bowl * 0.3 + sep * 0.35 + pali * 0.5 + col * 0.25;
    //
    let ext = ss(0.45, 0.6, vn(c.c, vec2i(max(2, n / 10)), 31u) + (cr.y - 0.5) * 0.2);
    let tr = c.f1 / 0.48;
    let arm = mix(0.6, ss(0.15, 0.85, 0.5 + 0.5 * cos(an * 6.0)), k2);
    let reachT = 0.6 + 0.45 * arm;
    let tent = (1.0 - ss(reachT * 0.55, reachT, tr)) * mix(1.0, 0.3 + 0.7 * arm, ss(0.3, 0.6, tr));
    let pm = 1.0 - ss(0.1, 0.3, tr);
    let opened = wall * 0.25 + tent * 0.85 - pm * 0.2;
    let hh = mix(shut, opened, ext);
    ch = vec3f((hh - 0.42) * cs * 0.4,
               (hh - 0.42) * 0.55 + ext * pm * 0.3,
               mix((0.4 - wall) * 0.4 - pali * 0.3, tent * 0.4 - pm * 0.6, ext) + (cr.z - 0.5) * 0.15) * k;
  }
  o.v = 1.0 - k;
  var bare = 0.0;

  //
  let ln = max(3, i32(round(LY.tile / 0.03)));
  let grp = ss(0.55, 0.7, fbm(uv, max(2, ln / 7), 40u));
  if (grp > 0.0) {
    let c = cells(uv, vec2i(ln), 0.8, 41u, 0.0); let cr = r3(c.h);
    let on = step(cr.x, grp * 0.6);
    let r = 0.12 + 0.16 * cr.y;
    let spot = (1.0 - ss(r * 0.6, r, c.f1)) * on;
    let core = (1.0 - ss(r * 0.15, r * 0.4, c.f1)) * on;
    bare = max(bare, spot * 0.7);
    H += (spot * 0.0012 - core * 0.0015) * m;
    O += spot * 0.28 - core * 0.3;
    M += spot * 0.6;
  }
  //
  let bn = max(2, i32(round(LY.tile / 0.09)));
  let bc = cells(uv, vec2i(bn), 0.7, 50u, 0.0); let br = r3(bc.h);
  if (br.x < 0.45) {
    let an = br.y * TAU_; let cs2 = vec2f(cos(an), sin(an));
    let q = vec2f(dot(bc.d, cs2), dot(bc.d, vec2f(-cs2.y, cs2.x))) / f32(bn) * LY.tile;   //
    let sz = 0.004 + 0.004 * br.z;
    //
    let d = min(length(q - vec2f(sz * 0.6, 0.0)), length(q + vec2f(sz * 0.6, 0.0))) - sz * 0.75;
    let e = TX * LY.tile;
    let hole = 1.0 - ss(-e, e + 0.0008, d);
    let rim = (1.0 - ss(0.0, sz * 0.9, d)) * (1.0 - hole);
    bare = max(bare, max(hole, rim));
    H += (rim * 0.002 - hole * 0.006) * m;
    O += rim * 0.2 - hole * 0.6;
    M += hole * 0.2 - rim * 0.4;
  }
  //
  let sn = max(2, i32(round(LY.tile / 0.16)));
  let sc = cells(uv, vec2i(sn), 0.6, 55u, 0.0); let sr = r3(sc.h);
  if (sr.x < 0.5) {
    let an = sr.y * TAU_; let cd = vec2f(cos(an), sin(an));
    let q0 = vec2f(dot(sc.d, cd), dot(sc.d, vec2f(-cd.y, cd.x))) / f32(sn) * LY.tile;
    var scar = 0.0;
    for (var j = 0; j < 3; j++) {
      let jr = r3(hu(sc.h + u32(j) * 31u));
      let q = q0 - (jr.xy - 0.5) * vec2f(0.05, 0.06);
      let e = length(vec2f((abs(q.x) - 0.0065) / 0.005, q.y / 0.0045));
      let scr = 0.75 + 0.25 * sin(q.y * 2500.0);
      scar = max(scar, (1.0 - ss(0.6, 1.0 + TX * LY.tile * 150.0, e)) * scr * step(0.25, jr.z + 0.3 * f32(j == 0)));
    }
    bare = max(bare, scar);
    H -= scar * 0.0015 * m; O += scar * 0.3; M -= scar * 0.6;
  }
  let keepC = 1.0 - bare;
  o.h = H + ch.x * keepC; o.o = O + ch.y * keepC; o.m = M + ch.z * keepC;
  return o;
}

//
//
//
fn acroLive(uv: vec2f, C: vec4f) -> S {
  var o: S;
  let n = i32(LY.n) & ~3; let cs = 1.0 / f32(n);
  let nn = vec2i(n, n);
  let k = vis(cs * 0.6);
  let k2 = vis(cs * 0.2);
  let stout = LY.cal2.w;
  let wq = uv + (vec2f(vn(uv, vec2i(n / 4, n / 4), 3u), vn(uv, vec2i(n / 4, n / 4), 4u)) - 0.5) * cs * 0.9;
  let p = wq * vec2f(nn); let i = vec2i(floor(p));
  let aa = TX / cs;
  var best = 0.0; var H = 0.0; var lipv = 0.0; var hole = 0.0; var tone = 0.5; var body1 = 0.0; var occ = 0.0; var face = 0.0; var rib = 0.0; var star = 0.0;
  for (var y = -1; y <= 2; y++) { for (var x = -1; x <= 1; x++) {
    let c = i + vec2i(x, y); let h = hc(c, nn, 60u); let r = r3(h); let r4 = r3(hu(h + 99u));
    let q = vec2f(c) + 0.5 + (r2(h) - 0.5) * vec2f(0.4, 0.4) + vec2f(0.5 * f32(c.y & 1) + 0.25 * f32((c.y >> 1u) & 1), 0.0);
    var d = p - q;
    if (abs(d.x) > 1.4 || d.y > 1.2 || d.y < -1.9) { continue; }
    let zone = vn(q / vec2f(nn), vec2i(n / 4), 62u);
    let tilt = (r.x - 0.5) * 0.4; let ct = cos(tilt); let st = sin(tilt);
    d = vec2f(ct * d.x - st * d.y, st * d.x + ct * d.y);
    let sz = min((0.34 + 0.2 * r.y * r.y + 0.12 * step(0.82, r4.y)) * (0.8 + 0.4 * zone), 0.66);
    let len = min(sz * (2.0 + 0.8 * r4.z - 0.5 * stout), 1.6);
    let fo = 0.62 + 0.12 * stout;
    var end = vec2f(d.x, d.y / fo) / sz;
    //
    let nose = (0.12 + 0.3 * r4.x) * (1.0 - 0.4 * stout);
    end.y = select(end.y, end.y / (1.0 + nose), end.y > 0.0);
    end.x *= 1.0 + nose * 0.8 * clamp(end.y, 0.0, 1.0);
    let el = length(end);
    let t = (d.y + len) / len;
    let tc = clamp(t, 0.0, 1.0);
    //
    let wdt = sz * (mix(0.7, 0.94, tc) + 0.06 * ss(0.7, 1.0, tc));
    let side = select(abs(d.x) / wdt, el, d.y > 0.0);
    let e = 0.14 + aa / sz;
    let inb = (1.0 - ss(1.0 - e, 1.0 + e * 0.5, side)) * ss(0.0, 0.45, t);
    occ = max(occ, (1.0 - ss(0.6, 1.4, length(vec2f(d.x / sz, (d.y - sz * 0.6) / (sz * 0.9))))) * (0.6 + 0.4 * r.z));
    if (inb <= 0.0) { continue; }
    let s1 = min(side, 1.0);
    let tube = sqrt(max(1.0 - s1 * s1, 0.0));
    let mc = (end - vec2f(0.0, 0.14)) / vec2f(0.54, 0.56);
    let ml = length(mc);
    let cup = 1.0 - ss(0.5, 1.15 + aa / sz, ml);
    let cap = 1.0 - ss(0.7, 1.1, el);
    let low = ss(-0.9, 0.5, end.y);
    let lip = cap * (1.0 - cup) * (0.4 + 0.6 * low);
    let rise = (0.15 + 0.85 * tc * (0.4 + 0.6 * tc)) * (0.75 + 0.5 * r.z) * (sz / 0.45);
    let shell = mix(tube * 0.85 + 0.15, 0.75 + 0.25 * tube, cap) * rise * inb + lip * 0.16 * rise * inb;
    if (shell > best) {
      let kk = ss(0.0, 0.1, shell - best);
      best = shell;
      //
      let around = asin(clamp(d.x / wdt, -1.0, 1.0));
      let nr = 4.0 + floor(r4.x * 2.0);
      let ang = atan2(mc.x, mc.y);
      let cT = 0.5 + 0.5 * cos(around * nr * 2.0 + r.z * 6.0);
      let cR = 0.5 + 0.5 * cos(ang * 12.0 + r.z * 6.0);
      let rk = k2 * (1.0 - cup) * mix(ss(0.1, 0.5, tc), 0.3, cap);
      let cst = mix(cT, cR, cap) - 0.5;
      //
      let s6 = ss(0.55, 1.0, 0.5 + 0.5 * cos(ang * 6.0));
      let dir2 = ss(0.8, 1.0, abs(cos(ang)));
      let sp = s6 * ss(mix(0.55, 0.15, dir2), 0.95, ml) * cup * k2;
      let bowl = 1.0 - ss(0.2, 1.1, ml);
      H = mix(H, shell * (1.0 - bowl * 0.42) + cst * rk * 0.06 * inb + sp * 0.12 * rise, kk);
      lipv = mix(lipv, lip, kk); hole = mix(hole, cup, kk); tone = mix(tone, r.z, kk);
      face = mix(face, tc, kk); rib = mix(rib, cst * rk, kk); star = mix(star, sp, kk);
    }
    body1 = max(body1, inb);
  } }
  let free = 1.0 - body1;
  var cst = 0.0; var sub_ = 0.0; var subr = 0.0;
  if (k2 > 0.0 && free > 0.0) {
    //
    let cx = wq.x * f32(n * 5) + 0.6 * vn(wq, vec2i(n, n), 63u);
    let run = ss(0.25, 0.6, vn(wq, vec2i(n * 5, n * 2), 61u));
    cst = ((0.5 + 0.5 * cos(cx * TAU_)) * run - 0.25) * k2 * free;
  }
  //
  let ks = vis(cs * 0.3);
  if (ks > 0.0 && free > 0.0) {
    let c = cells(wq, nn * 2, 0.7, 64u, 0.5); let cr = r3(c.h);
    let on = step(cr.x, 0.35) * ks * free * (1.0 - ss(0.2, 0.6, occ));
    let rr = c.f1 / (0.3 + 0.12 * cr.y);
    sub_ = (1.0 - ss(0.45, 0.8, rr)) * on;
    subr = (1.0 - ss(0.0, 0.45, abs(rr - 1.0))) * on;
  }
  o.h = (H * 0.6 + cst * 0.025 + subr * 0.05 - sub_ * 0.08) * cs * k;
  let shade = occ * (1.0 - ss(0.1, 0.5, best));
  o.o = ((min(best, 1.4) - 0.45) * 0.9 + lipv * 0.45 - hole * 0.5 + star * 0.4 + rib * 0.28 - shade * 0.45 + subr * 0.18 - sub_ * 0.3) * k + cst * 0.08;
  o.m = (0.3 - lipv * 0.5 - face * body1 * 0.5 + hole * 0.6 - star * 0.3 - rib * 0.1 + (tone - 0.5) * 0.12 * body1 + sub_ * 0.3 - subr * 0.2) * k;
  o.v = 1.0 - k;
  return o;
}

//
//
//
fn tableLive(uv: vec2f, C: vec4f) -> S {
  var o: S;
  let n = i32(LY.n); let cs = 1.0 / LY.n;
  let k = vis(cs * 0.3);
  let k2 = vis(cs * 0.12);
  let aa = TX / cs;
  //
  let ln = n + n / 2;
  let lw = uv + (vec2f(vn(uv, vec2i(n), 83u), vn(uv, vec2i(n), 84u)) - 0.5) * (0.7 / f32(ln));
  let lc = cells(lw, vec2i(ln), 0.75, 82u, 0.5); let lr = r3(lc.h);
  let le = lc.f2 - lc.f1;
  let sx = clamp(le / (0.45 + 0.2 * lr.x), 0.0, 1.0);
  let strut = 1.0 - sx * sx;
  let lrho = lc.f1 / max(0.5 * (lc.f1 + lc.f2), 1e-3);
  let gapk = ss(0.35, 0.8, 1.0 - lrho + 0.2 * (lr.y - 0.5)) * (1.0 - strut);
  var H = strut * 0.12 - gapk * 0.12;
  var O = strut * 0.15 - gapk * 0.55 - 0.1;
  var M = 0.25 + gapk * 0.15;
  let p = uv * f32(n); let i = vec2i(floor(p));
  var best = 0.0; var bh = 0.0; var bo = 0.0; var bm = 0.0; var cov = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = i + vec2i(x, y); let h = hc(c, vec2i(n), 80u); let r = r3(h); let r4 = r3(hu(h + 7u));
    let d = p - (vec2f(c) + 0.5 + (r2(h) - 0.5) * 0.5 + vec2f(0.5 * f32(c.y & 1), 0.0));
    let grp = vn((vec2f(c) + 0.5) / f32(n), vec2i(max(2, n / 4)), 86u);
    let R = (0.5 + 0.22 * r.x) * (0.85 + 0.3 * grp);
    let l = length(d) / R;
    if (l > 1.15) { continue; }
    let tall = (0.75 + 0.4 * r.z) * (0.85 + 0.3 * grp);
    let an = atan2(d.y, d.x) + r.y * TAU_;
    let e = 0.06 + aa / R;
    //
    var top = 0.0; var sh = 0.0; var so = 0.0; var sm = 0.0; var sc = 0.0;
    let nr = 5.0 + floor(r4.x * 2.0);
    for (var ring = 0; ring < 2; ring++) {
      let fr = f32(ring);
      let cnt = nr + fr * 3.0;
      let x_ = an / TAU_ * cnt + fr * 0.5;
      let cell = floor(x_ + 0.5);
      let hk = r3(hu(h + ((u32(i32(cell) + 960)) % u32(cnt)) * 5u + u32(ring) * 77u));
      let at = 0.5 + 0.3 * fr + (hk.x - 0.5) * 0.08;
      let along = l - at;
      let pitch = TAU_ / cnt * at;
      let across = (x_ - cell) * TAU_ / cnt * l;
      let wd_ = pitch * 0.5;
      let ln_ = select(0.3, 0.19 + 0.04 * hk.y, along > 0.0);
      let v = vec2f(along / ln_, across / (wd_ * mix(0.7, 1.0, ss(-0.3, 0.0, along))));
      let vl = length(v);
      let ev = 0.25 + e * 4.0;
      let inb = (1.0 - ss(1.0 - ev, 1.0 + ev * 0.5, vl)) * ss(-0.32, -0.15, along);
      if (inb <= 0.0) { continue; }
      let ml = length(vec2f((along - 0.02) / 0.1, across / (wd_ * 0.55)));
      let mouth = 1.0 - ss(0.3, 1.3 + ev, ml);
      let lip = (1.0 - mouth) * ss(-0.12, 0.1, along);
      let dome = 1.0 - min(vl, 1.0) * min(vl, 1.0);
      let t = (1.0 - 0.4 * fr) * (0.55 + 0.45 * dome) * (0.85 + 0.3 * hk.z) * inb;
      if (t > top) {
        let kk = ss(0.0, 0.12, t - top); top = t;
        sh = mix(sh, t * (1.0 - 0.35 * mouth) + lip * 0.06 * inb, kk);
        so = mix(so, t * 0.9 + lip * 0.25 - mouth * 0.45, kk);
        sm = mix(sm, 0.1 - t * 0.4 - lip * 0.3 + mouth * 0.7, kk);
      }
      sc = max(sc, inb);
    }
    //
    let ar = l / (0.3 + 0.05 * r4.y);
    let ax = 1.0 - ss(0.9 - e * 3.0, 1.1 + e * 3.0, ar);
    let aq = (ar - 0.75) / 0.25; let rim = exp(-aq * aq);
    let pit = 1.0 - ss(0.25, 0.65 + e * 3.0, ar);
    let star = mix(0.3, ss(0.4, 1.0, 0.5 + 0.5 * cos(an * 6.0)), k2) * ss(0.1, 0.5, ar) * pit;
    let core = 1.0 - ss(0.25, 0.6, l);
    let body = max(top, core * 0.8);
    let tt = max(body, ax * 1.1) * tall;
    let inb = max(max(sc, ax), ss(0.0, 0.3, core));
    let hh = mix(max(sh, core * 0.8), 1.1 + rim * 0.1 - pit * 0.4 + star * 0.15, ax) * tall;
    let oo = mix(max(so, core * 0.3), 0.9 + rim * 0.3 - pit * 0.9 + star * 0.35, ax) * (0.6 + 0.4 * tall);
    let mm = mix(sm, -0.5 + pit * 1.1 - star * 0.3, ax) + (r4.z - 0.5) * 0.3;
    if (tt > best) {
      let kk = ss(0.0, 0.15, tt - best); best = tt;
      bh = mix(bh, hh, kk); bo = mix(bo, oo, kk); bm = mix(bm, mm, kk);
    }
    cov = max(cov, inb);
  } }
  let kc = cov * k;
  H = mix(H, bh * 0.45, kc); O = mix(O, bo - 0.25, kc); M = mix(M, bm, kc);
  o.h = (H - 0.1 * k) * cs; o.o = O; o.m = M; o.v = 1.0 - k;
  return o;
}

`;
