export const LOD_CODE = /* wgsl */ `
struct Rec { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f, g: vec4f, h: vec4f };
struct Root { a: vec4f, b: vec4f };
@group(1) @binding(0) var<storage, read> recs: array<Rec>;
@group(1) @binding(1) var<storage, read> roots: array<Root>;
@group(1) @binding(2) var<storage, read> sway: array<vec4f>;
@group(1) @binding(3) var<storage, read> tmpl: array<vec4f>;
@group(1) @binding(4) var<storage, read> inst: array<vec2u>;

struct VO {
  @builtin(position) clip: vec4f,
  @location(0) pos: vec3f,
  @location(1) nrm: vec3f,
  @location(2) prev: vec3f,
  @location(3) uv: vec2f,
  @location(4) col: vec4f,
  @location(5) @interpolate(flat) info: vec4f,
  @location(6) @interpolate(flat) fade: vec4f,
  @location(7) vis: vec3f,
  @location(8) side: vec3f,
  @location(9) tang: vec3f,
};

fn sq(x: f32) -> f32 { return x * x; }
fn lh(x: f32) -> f32 { return fract(sin(x * 91.345 + 12.17) * 47453.5453); }
fn lrot(v: vec3f, k: vec3f, a: f32) -> vec3f {
  let c = cos(a); let s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c);
}

struct G {
  p: vec3f, n: vec3f, col: vec3f, cav: f32, mat: f32, cut: f32, uv: vec2f, sd: vec3f, tg: vec3f, cover: f32, ex: f32
};

fn petalW(t: f32) -> f32 {
  let q = clamp(t, 0.0, 1.0);
  let rise = 0.1 + 0.9 * pow(sin(VK_PI * 0.5 * min(q / 0.62, 1.0)), 1.4);
  let e = max(q - 0.62, 0.0) / 0.38;
  return rise * sqrt(max(1.0 - e * e, 0.0));
}
fn petalEnv(t: f32) -> f32 { return 0.35 + 0.7 * smoothstep(0.0, 0.5, t); }

fn floretPt(O: Rec, part: i32, u: f32, v: f32, lv: i32) -> vec3f {
  let c = O.a.xyz; let r = O.a.w; let n = O.b.xyz; let od = O.c.xyz; let bt = cross(n, od);
  let zyg = O.c.w; let seed = O.e.w; let cup = O.f.y;
  let rot = mix(O.f.x, 0.0, step(0.3, zyg)) + (lh(seed) - 0.5) * 0.4;
  if (part < 5) {
    let k = f32(part);
    let ang = rot + k * 1.2566371 + (lh(seed + k) - 0.5) * 0.25;
    let rad = od * cos(ang) + bt * sin(ang);
    let sd = cross(n, rad);
    let outw = cos(k * 1.2566371);
    let big = 1.0 + zyg * (0.45 * max(outw, 0.0) * max(outw, 0.0) + 0.15 * max(outw + 0.2, 0.0) - 0.15 * max(-outw, 0.0));
    let L = r * 1.1 * big * (0.9 + 0.2 * lh(seed * 3.1 + k)) * (1.0 - 0.1 * zyg);
    let W = r * 0.46 * sqrt(big) * (1.0 - 0.06 * zyg);
    let x = u * 2.0 - 1.0;
    let t = v;
    let w = W * petalEnv(t);
    let cu = cup * (0.8 + 0.4 * lh(seed + k * 7.0)) * (1.0 - 0.5 * zyg * max(outw, 0.0));
    let along = L * t;
    var hgt = along * cu * (0.6 + 0.5 * t) - L * 0.22 * t * t * t * (0.4 + lh(seed + k * 3.0));
    hgt += abs(x) * w * 0.22 * sin(VK_PI * t);
    hgt += x * w * 0.3 * (lh(seed + k * 5.0) - 0.5) * t;
    return c + rad * (r * 0.1 + along / sqrt(1.0 + cu * cu)) + sd * (x * w) + n * hgt;
  }
  if (part == 5) {
    let a = u * VK_TAU; let e = v * 1.5708;
    let rad = od * cos(a) + bt * sin(a);
    let rr = r * 0.22 * (1.0 + 0.15 * cos(2.0 * a));
    return c + rad * rr * cos(e) + n * (r * 0.14 * sin(e) - r * 0.02);
  }
  if (part == 6) {
    let a = u * VK_TAU;
    let rad = od * cos(a) + bt * sin(a);
    let prof = sin(VK_PI * (0.08 + 0.8 * v));
    let rr = r * 0.15 * prof * (1.0 + 0.08 * cos(a * 5.0));
    return c + rad * rr - n * (r * 0.75 * (1.0 - v));
  }
  if (part < 17) {
    let k = f32((part - 7) % 5);
    let ang = rot + (k + 0.5) * 1.2566371;
    let rad = od * cos(ang) + bt * sin(ang);
    let sd = cross(n, rad);
    let ln = r * (0.55 + 0.25 * lh(seed + k * 11.0));
    let tip = c + rad * ln * 0.75 + n * ln * 0.7;
    if (part < 12) {
      let p = mix(c + rad * r * 0.2, tip, v) + n * (r * 0.12 * sin(VK_PI * v));
      return p + sd * ((u - 0.5) * r * 0.07);
    }
    let a = u * VK_TAU; let e = (v - 0.5) * VK_PI;
    return tip + (rad * cos(a) * cos(e) + sd * sin(a) * cos(e) * 1.2 + n * sin(e)) * r * 0.11;
  }
  if (part < 19) {
    let sg = select(-1.0, 1.0, part == 17);
    let p = c + n * (r * (0.15 + 0.3 * v)) + od * sg * r * (0.05 + 0.15 * v * v);
    return p + bt * ((u - 0.5) * r * 0.07);
  }
  let q = vec2f(u, v) * 2.0 - 1.0;
  let ext = r * 1.25 * (1.0 + 0.3 * zyg);
  return c + od * (q.x * ext + r * 0.2 * zyg) + bt * (q.y * ext) + n * (r * cup * 0.45 + dot(q, q) * r * cup * 0.25 - r * 0.1);
}

fn pinnaPt(O: Rec, part: i32, u: f32, v: f32, lv: i32) -> vec3f {
  let p0 = O.a.xyz; let hw = O.a.w; let ax = O.b.xyz; let L = length(ax); let d = ax / L;
  let sd0 = O.c.xyz; let nm0 = cross(sd0, d); let bend = O.f.xyz; let fold = O.c.w; let curl = O.f.w; let seed = O.e.w;
  let x = u * 2.0 - 1.0;
  if (part == 20) {
    let t = v;
    let ctr = p0 + ax * t + bend * (4.0 * t * (1.0 - t));
    let w = hw * 1.25 * (0.55 + 0.45 * sin(VK_PI * (0.15 + 0.8 * t)));
    return ctr + sd0 * (x * w) + nm0 * (abs(x) * w * fold);
  }
  if (part == 9) {
    let t = v * 0.8;
    return p0 + ax * t + bend * (4.0 * t * (1.0 - t)) + sd0 * (x * hw * 0.06 * (1.0 - t)) + nm0 * hw * 0.03;
  }
  let pairs = O.h.x;
  var k = f32(part / 2); var sg = select(-1.0, 1.0, (part & 1) == 0);
  let term = part == 8;
  if (!term && k >= pairs) { k = pairs - 1.0; }
  let s = select(0.08 + 0.62 * (k + 0.15 * sg) / pairs, 0.62, term);
  let sc = clamp(s, 0.0, 1.0);
  let base = p0 + ax * sc + bend * (4.0 * sc * (1.0 - sc));
  let tg = normalize(ax + bend * (4.0 - 8.0 * sc));
  let hs = lh(seed * 7.0 + f32(part));
  var ld = tg; var ll = L * 0.42; var lw = hw * 0.4;
  if (!term) {
    let f = k / pairs;
    let ang = mix(0.95, 0.6, f) + (hs - 0.5) * 0.25;
    ld = normalize(tg * cos(ang) + sd0 * sg * sin(ang) + nm0 * (fold * 0.8 + (hs - 0.5) * 0.3));
    ll = max(hw * 1.55 * (1.0 - 0.45 * f), L * 0.3 * (1.0 - 0.4 * f)) * (0.85 + 0.3 * hs);
    lw = ll * 0.3;
  }
  let ls = normalize(cross(ld, nm0));
  let ln = cross(ls, ld);
  let t = v;
  let prof = 0.45 + 0.65 * sin(VK_PI * clamp(t * 0.9 + 0.05, 0.0, 1.0));
  let w = lw * prof;
  let droop = -(0.12 + 0.18 * hs) * ll * t * t + 0.1 * ll * sin(VK_PI * t);
  let tw = curl * t * sg;
  return base + ld * (ll * t) + ls * (x * w) + ln * (droop + abs(x) * w * 0.35 + x * w * tw * 0.6);
}

fn bladeW(kind: i32, t: f32) -> f32 {
  let q = clamp(t, 0.0, 1.0);
  if (kind == 0) {
    let e = max(q - 0.82, 0.0) / 0.19; return (0.5 + 0.5 * smoothstep(0.0, 0.3, q)) * sqrt(max(1.0 - e * e, 0.15));
  }
  if (kind == 1) { return pow(sin(VK_PI * pow(q, 0.7)), 0.9); }
  if (kind == 2) { return pow(sin(VK_PI * (0.1 + 0.9 * pow(q, 1.5))), 0.7); }
  return pow(sin(VK_PI * (0.25 + 0.75 * q)), 0.6);
}

fn bladePt(O: Rec, u: f32, v: f32, lv: i32) -> vec3f {
  let p0 = O.a.xyz; let hw = O.a.w; let ax = O.b.xyz; let L = length(ax); let d = ax / L;
  let sd = O.c.xyz; let nm = cross(sd, d); let kind = i32(O.c.w + 0.5); let x = u * 2.0 - 1.0;
  var t = v;
  var w = hw * bladeW(kind, t);
  if (lv == 0) {
    if (kind == 0) { t -= 0.05 * abs(sin(x * 4.7)) * smoothstep(0.85, 1.0, v); }
    if (kind == 2) { w *= 0.78 + 0.22 * fract(t * 7.0); }
  } else if (lv >= 2) { w = hw * max(bladeW(kind, t), 0.45) * 0.95; }
  let ctr = p0 + ax * t + O.f.xyz * (4.0 * t * (1.0 - t));
  var off = abs(x) * w * O.f.w + x * w * O.h.x * t;
  if (kind == 0 && lv == 0) { off += cos(x * 9.4) * w * 0.08 + (1.0 - smoothstep(0.0, 0.25, t)) * x * x * w * 1.5; }
  if (kind == 2) { off -= L * 0.12 * t * t; }
  return ctr + sd * (x * w) + nm * off;
}

fn discPt(O: Rec, part: i32, u: f32, v: f32, aux: f32, lv: i32) -> vec3f {
  let c = O.a.xyz; let r = O.a.w; let n = O.b.xyz; let t1 = O.c.xyz; let t2 = cross(n, t1);
  if (part == 0) {
    let a = u * VK_TAU; let e = v * 1.5708;
    let k = select(1.0, 0.93, lv == 0);
    return c + (t1 * cos(a) + t2 * sin(a)) * (r * cos(e) * k) + n * (r * 0.32 * sin(e) * k);
  }
  let f = sqrt((aux + 0.5) / 160.0) * 0.97; let a = aux * 2.39996;
  let rad = t1 * cos(a) + t2 * sin(a);
  let e = acos(f);
  let base = c + rad * (r * f * 0.93) + n * (r * 0.32 * sin(e) * 0.93);
  let dn = normalize(n * (sin(e) + 0.5) + rad * f * 0.8);
  let s1 = normalize(cross(dn, t1 + t2 * 0.3)); let s2 = cross(dn, s1);
  let open = smoothstep(0.25, 0.6, f);
  let fr = r * 0.085;
  let b = u * VK_TAU;
  let ring = s1 * cos(b) + s2 * sin(b);
  let star = 1.0 + 0.35 * open * cos(b * 5.0 + aux);
  if (v < 0.75) {
    return base + dn * (fr * 1.6 * v * 2.0) + ring * fr * (0.6 + 0.5 * v * 2.0) * mix(1.0, star, v * 2.0);
  }
  return base + dn * (fr * mix(2.0, 1.5, open));
}

fn tubeCtr(O: Rec, t: f32) -> vec3f { return O.a.xyz + O.b.xyz * t + O.f.xyz * (4.0 * t * (1.0 - t)); }

fn podW(kind: f32, t: f32) -> f32 {
  if (kind > 1.5) { return pow(sin(VK_PI * pow(t, 0.6)), 0.8); }
  if (kind > 0.5) { return pow(sin(VK_PI * t), 0.5) * (1.0 - 0.5 * t); }
  return pow(sin(VK_PI * t), 0.6);
}

fn lSway(R: Root, d0: vec2f, p: vec3f) -> vec3f {
  let h = max(p.y - R.a.y, 0.0);
  let u = min(h / max(R.a.w, 0.1), 1.3);
  let d = d0 * (u * u);
  return vec3f(d.x, -dot(d, d) / max(2.0 * h, 0.1), d.y);
}

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let I = inst[ii];
  let O = recs[I.x];
  let T = tmpl[vi];
  let tid = i32(I.y & 0xffu); let kind = tid / 4; let lv = tid % 4;
  let part = i32(T.x + 0.5); let u = T.y; let v = T.z;
  var g: G;
  g.col = O.d.rgb; g.cav = 1.0; g.mat = O.d.w; g.cut = 0.0; g.uv = vec2f(u * 2.0 - 1.0, v); g.cover = 1.0; g.ex = O.c.w;
  let seed = O.e.w;
  let toCam = normalize(frame.camPos - O.a.xyz);
  let px = distance(O.a.xyz, frame.camPos) * frame.pixelAngle;
  let e = 0.04;
  if (kind == 0 || kind == 6 || kind == 3) {
    let t = v;
    let ctr = tubeCtr(O, t);
    let tg = normalize(O.b.xyz + O.f.xyz * (4.0 - 8.0 * t));
    var rr: f32;
    if (kind == 3) { rr = O.a.w * max(podW(O.c.w, t), 0.04); g.cut = 9.0; }
    else {
      rr = O.a.w * mix(1.0, O.c.w, t);
      rr *= 1.0 + O.f.w * 0.35 * exp(-sq((t - 0.97) * 14.0)) + O.f.w * 0.2 * exp(-sq(t * 12.0));
      g.cut = 7.0;
    }
    g.tg = tg;
    if (part == 0) {
      let s1 = normalize(O.c.xyz - tg * dot(O.c.xyz, tg)); let s2 = cross(tg, s1);
      let a = u * VK_TAU;
      let rad = s1 * cos(a) + s2 * sin(a);
      let tan2 = cross(tg, rad);
      var ridge = 0.0; var dr = 0.0;
      if (lv == 0) {
        let nr = select(8.0, 5.0, kind != 0);
        let amp = select(0.1 * O.h.x, 0.12, kind == 3);
        ridge = cos(a * nr); dr = -sin(a * nr) * nr * amp;
        rr *= 1.0 + amp * ridge;
      }
      g.p = ctr + rad * rr;
      g.n = normalize(rad - tan2 * dr * 0.8);
      if (kind == 3) { g.n = normalize(g.n + tg * ((t - 0.5) * 1.6)); }
      g.sd = tan2; g.uv = vec2f(u, t);
      g.cav = 0.88 + 0.12 * (ridge * 0.5 + 0.5);
      if (lv > 0) { g.cav = 1.0; }
      if (kind == 0 && O.f.w > 0.5) {
        g.col = mix(g.col, g.col * vec3f(1.15, 0.8, 0.85), 0.5 * exp(-sq((t - 0.96) * 8.0)));
      }
    } else {
      var s0 = cross(tg, toCam); if (dot(s0, s0) < 1e-8) { s0 = vec3f(1.0, 0.0, 0.0); }
      let sd = normalize(s0); let nm = cross(sd, tg);
      let x = u * 2.0 - 1.0;
      var hw = O.a.w; let minW = px * 0.42;
      var k = 1.0;
      if (hw < minW) { g.cover = clamp(hw / minW, 0.0, 1.0); k = minW / hw; }
      g.p = ctr + sd * (x * rr * k);
      g.n = normalize(nm * 0.75 + sd * x * 0.9);
      g.sd = sd;
    }
  } else if (kind == 1) {
    g.p = floretPt(O, part, u, v, lv);
    let du = floretPt(O, part, select(u + e, u - e, u > 0.9), v, lv) - g.p;
    let dv = floretPt(O, part, u, select(v + e, v - e, v > 0.9), lv) - g.p;
    var n = cross(du, dv);
    if (dot(n, n) < 1e-24) { n = O.b.xyz; }
    n = normalize(n);
    if (dot(n, O.b.xyz) < 0.0 && part != 6) { n = -n; }
    g.n = n; g.sd = O.c.xyz; g.tg = O.b.xyz;
    if (part < 5) {
      g.cav = mix(0.8, 1.0, smoothstep(0.0, 0.5, v));
      g.col = mix(g.col * vec3f(0.93, 0.96, 0.85), g.col, smoothstep(0.0, 0.4, v));
      g.cut = 4.0;
    } else if (part == 5) {
      g.col = vec3f(0.45, 0.45, 0.22); g.mat = 6.0; g.n = normalize(g.p - (O.a.xyz - O.b.xyz * O.a.w * 0.1));
    }
    else if (part == 6) {
      g.col = vec3f(0.14, 0.2, 0.06); g.mat = 0.0; let ax = O.a.xyz - O.b.xyz * O.a.w * 0.5; g.n = normalize(g.p - ax);
    }
    else if (part < 12) { g.col = g.col * 0.95; g.n = O.b.xyz; }
    else if (part < 17) { g.col = vec3f(0.62, 0.55, 0.36); g.n = normalize(O.b.xyz + (g.p - O.a.xyz) / O.a.w); }
    else if (part < 19) { g.col = vec3f(0.5, 0.5, 0.3); g.n = O.b.xyz; }
    else {
      g.cut = 1.0; g.uv = vec2f(u, v) * 2.0 - 1.0; g.n = normalize(O.b.xyz + (g.p - O.a.xyz) / O.a.w * 0.35);
      g.ex = O.c.w;
    }
  } else if (kind == 2) {
    g.p = pinnaPt(O, part, u, v, lv);
    let du = pinnaPt(O, part, select(u + e, u - e, u > 0.9), v, lv) - g.p;
    let dv = pinnaPt(O, part, u, select(v + e, v - e, v > 0.9), lv) - g.p;
    let nm0 = cross(O.c.xyz, normalize(O.b.xyz));
    var n = cross(du, dv);
    if (dot(n, n) < 1e-24) { n = nm0; }
    n = normalize(n); if (dot(n, nm0) < 0.0) { n = -n; }
    g.n = n; g.sd = O.c.xyz; g.tg = normalize(O.b.xyz);
    if (part < 9) {
      g.cav = mix(0.75, 1.0, smoothstep(0.0, 0.6, v)); g.col *= 0.92 + 0.16 * lh(seed + f32(part)); g.cut = 3.0;
    }
    else if (part == 9) { g.col *= 1.3; g.n = nm0; }
    else { g.cut = 2.0; g.ex = O.h.x; }
  } else if (kind == 4) {
    g.p = bladePt(O, u, v, lv);
    let du = bladePt(O, select(u + e, u - e, u > 0.9), v, lv) - g.p;
    let dv = bladePt(O, u, select(v + e, v - e, v > 0.9), lv) - g.p;
    let nm0 = cross(O.c.xyz, normalize(O.b.xyz));
    var n = cross(du, dv);
    if (dot(n, n) < 1e-24) { n = nm0; }
    n = normalize(n); if (dot(n, nm0) < 0.0) { n = -n; }
    g.n = n; g.sd = O.c.xyz; g.tg = normalize(O.b.xyz);
    let bk = i32(O.c.w + 0.5);
    g.cut = select(select(select(10.0, 6.0, bk == 2), 11.0, bk == 1), 5.0, bk == 0);
    if (bk == 3) { g.col = mix(g.col, vec3f(0.12, 0.09, 0.06), smoothstep(0.6, 1.0, abs(u * 2.0 - 1.0)) * 0.6); }
    g.cav = mix(0.75, 1.0, smoothstep(0.0, 0.4, v));
  } else {
    g.p = discPt(O, part, u, v, T.w, lv);
    let ctr = O.a.xyz - O.b.xyz * O.a.w * 0.6;
    g.n = normalize(g.p - ctr);
    g.sd = O.c.xyz; g.tg = O.b.xyz;
    g.cut = 8.0;
    if (part == 1) {
      let f = sqrt((T.w + 0.5) / 160.0);
      g.col = mix(g.col * vec3f(0.75, 0.85, 0.6), g.col * vec3f(1.05, 1.0, 1.0), smoothstep(0.2, 0.7, f)) * (0.85 + 0.3 * lh(T.w));
      g.cav = select(mix(0.7, 1.0, v * 2.0), 0.9, v > 0.75);
      if (v > 0.75) { g.col *= vec3f(1.0, 0.88, 0.8); }
      g.cut = 0.0; g.ex = 1.0;
    } else {
      if (lv == 0) { g.col *= 0.75; g.cav = 0.75; }
      g.uv = vec2f(cos(u * VK_TAU), sin(u * VK_TAU)) * cos(v * 1.5708);
    }
  }

  let ri = u32(O.e.x + 0.5);
  let R = roots[ri];
  let sw4 = sway[ri];
  let ph = O.e.x * 1.7 + dot(O.g.xyz, vec3f(13.1, 7.3, 11.9));
  let reach = clamp(distance(g.p, O.g.xyz) * 8.0, 0.0, 1.5) * O.g.w * param_sway();
  let fd = vec3f(0.3, 1.0, 0.2);
  let wp = g.p + lSway(R, sw4.xy, g.p) + fd * (sin(frame.time * 7.0 + ph) * reach);
  let pp = g.p + lSway(R, sw4.zw, g.p) + fd * (sin(frame.prevTime * 7.0 + ph) * reach);
  var o: VO;
  o.clip = toClip(wp); o.pos = wp; o.prev = pp; o.nrm = g.n; o.uv = g.uv;
  o.col = vec4f(g.col, g.cav);
  o.info = vec4f(g.mat, g.cut, seed, g.cover);
  o.fade = vec4f(f32((I.y >> 8u) & 0xffu) / 255.0, f32((I.y >> 16u) & 3u), f32(lv), g.ex);
  o.side = g.sd; o.tang = g.tg;
  let sw = max(R.b.w, 0.05);
  let hm = O.a.y - R.a.y; let hv = g.p.y - R.a.y;
  let gm = 0.35 + 0.65 * smoothstep(0.0, sw * 1.1, hm); let gv = 0.35 + 0.65 * smoothstep(0.0, sw * 1.1, hv);
  o.vis = vec3f(clamp(O.e.yz * clamp(gv / gm, 0.5, 1.6), vec2f(0.1), vec2f(1.0)), O.e.x);
  return o;
}

fn hLight(s0: Surface, r: f32) -> Surface {
  var s = s0; let ri = u32(r + 0.5); let n = arrayLength(&roots);
  let R = roots[ri].a;
  let cv = vk_cvHerb(vk_CVS(sway[ri + n], sway[ri + 2u * n]), normalize(s.normal), (s.pos.y - R.y) / max(R.w, 0.3));
  s.veg = 1.0; s.vegL = cv.L; s.vegM = cv.M;
  return s;
}
@fragment fn fs(i: VO) -> SurfaceOut {
  let fw = fwidth(i.uv.x) + fwidth(i.uv.y) + 1e-4;
  let mode = i32(i.fade.y + 0.5);
  if (mode > 0) {
    let nz = frameNoise(i.clip.xy + vec2f(37.0, 17.0));
    if ((mode == 1 && nz < i.fade.x) || (mode == 2 && nz >= i.fade.x)) { discard; }
  }
  let mat = i32(i.info.x + 0.5); let cut = i32(i.info.y + 0.5); let rnd = i.info.z; let lv = i32(i.fade.z + 0.5);
  let x = i.uv.x; let t = i.uv.y; let ax = abs(x);
  var a = mix(i.info.w, 1.0, 0.15);
  let fine = 1.0 - smoothstep(0.1, 0.45, fw);
  var cav = i.col.w;
  var alb = i.col.rgb * param_gain();
  if (cut == 1) {
    let q = i.uv * 1.25 * (1.0 + 0.3 * i.fade.w) + vec2f(0.2 * i.fade.w, 0.0);
    let rr = length(q); let an = atan2(q.y, q.x) - select(rnd * 6.28, 0.0, i.fade.w > 0.3);
    let lobe = abs(cos(an * 2.5));
    let ext = 1.02 * (1.0 + i.fade.w * 0.5 * max(cos(an), 0.0)) * (1.0 - 0.1 * i.fade.w);
    let edge = ext * mix(0.45, 1.0, pow(lobe, 0.6));
    let cov = clamp((edge - rr) / (fw * 1.3) + 0.5, 0.0, 1.0);
    let avg = clamp((0.86 * ext - rr) / (fw * 1.3) + 0.5, 0.0, 1.0);
    a *= mix(avg, cov, 1.0 - smoothstep(0.3, 0.9, fw));
    cav *= mix(0.85, 1.0, smoothstep(0.1, 0.6, rr));
  } else if (cut == 2) {
    let env = pow(sin(VK_PI * clamp(t * 0.95 + 0.03, 0.0, 1.0)), 0.7) * (1.0 - 0.3 * t);
    let lob = 0.45 + 0.55 * abs(sin((t * i.fade.w - ax * 0.8) * VK_PI));
    let w = env * 1.25;
    let cov = clamp((w * lob - ax) / fw + 0.5, 0.0, 1.0);
    let avg = clamp((w * 0.78 - ax) / fw + 0.5, 0.0, 1.0);
    a *= mix(avg, cov, 1.0 - smoothstep(0.2, 0.6, fw));
  } else if (cut == 3) {
    let env = 0.45 + 0.65 * sin(VK_PI * clamp(t * 0.9 + 0.05, 0.0, 1.0));
    let q = clamp(t, 0.0, 1.0);
    let au = ax * env;
    let body = pow(max(sin(VK_PI * pow(q, 0.7)), 0.0), 0.9) * 1.05;
    let ph = fract(q * 5.0 - au * 0.9 + select(0.0, 0.5, x > 0.0));
    let depth = mix(0.45, 0.15, q);
    let lob = 1.0 - depth * (1.0 - smoothstep(0.0, 0.8, ph)) ;
    let w = max(body * mix(0.85, lob, fine), 0.12 * (1.0 - q));
    a *= clamp((w - au) / (fw * env) + 0.5, 0.0, 1.0);
  } else if (cut == 4) {
    let env = petalEnv(t);
    let au = ax * env;
    let notch = (0.14 + 0.12 * i.fade.w) * exp(-au * au * 30.0);
    let w = petalW(t / (1.0 - notch));
    let inside = select(w - au, -1.0, t > 1.0 - notch);
    a *= clamp(inside / (fw * 0.8) + 0.5, 0.0, 1.0);
  } else if (cut == 5 && lv > 0) {
    a *= clamp(((1.0 - 0.06 * abs(sin(x * 4.7))) - t) / fw + 0.5, 0.0, 1.0);
  } else if (cut == 6 && lv > 0) {
    let tooth = fract(t * 7.0); a *= clamp(((1.0 - 0.25 * tooth) - ax) / fw + 0.5, 0.0, 1.0);
  }
  alphaClip(a, i.pos);
  let v = viewDir(i.pos);
  var n = normalize(i.nrm);
  let solid = (cut == 7 || cut == 9 || cut == 8 || mat == 6 || mat == 0);
  let back = !solid && dot(n, v) < 0.0;
  if (back) { n = -n; }
  var s = makeSurface(i.pos, n);
  s.prevPos = i.prev;
  s.alpha = a;
  let tr = param_trans();
  let nz = noiseTex(i.uv * vec2f(0.05, 0.12) + rnd * 7.0, 1.0);
  if (mat == 0) {
    var rib = 0.5 + 0.5 * sin(x * 9.0);
    if (lv < 2) { rib = 0.5 + 0.5 * cos(x * VK_TAU * 8.0); }
    let streak = noiseTex(vec2f(x * 0.6, t * 0.05) + rnd * 5.0, 0.0).g;
    alb *= (0.85 + 0.3 * nz.g) * (1.0 - 0.12 * rib * fine) * (0.92 + 0.16 * streak);
    s.roughness = 0.5; s.specular = 0.035; s.wrap = 0.3;
    s.transmission = alb * vec3f(0.5, 0.55, 0.25) * tr;
  } else if (mat == 1) {
    let mid = 1.0 - smoothstep(0.0, 0.08 + fw, ax);
    let vv = t * 4.0 - ax * 0.8 + 0.15 * nz.g;
    let vf = abs(fract(vv) - 0.5) * 2.0;
    let vein = smoothstep(0.85, 0.98, vf) * fine * 0.6;
    let net = smoothstep(0.7, 0.95, noiseTex(i.uv * vec2f(0.12, 0.3) + rnd * 3.0, 0.0).b) * fine;
    let bulge = cos(vv * 6.2832) * fine;
    n = normalize(n + i.tang * bulge * 0.1 + i.side * sign(x) * (nz.a - 0.5) * 0.25 * fine);
    alb *= (0.84 + 0.32 * nz.r) * (1.0 + 0.12 * net) * mix(0.9, 1.08, t);
    alb = mix(alb, alb * vec3f(1.25, 1.1, 0.8), smoothstep(0.7, 1.0, ax) * 0.5 * rnd);
    alb = mix(alb, alb * vec3f(1.35, 1.3, 1.05) + 0.01, (mid * 0.6 + vein * 0.35) * max(fine, 0.3));
    if (back) { alb = mix(alb, vec3f(vkLuma(alb)), 0.25) * 1.25 + vec3f(0.004, 0.008, 0.006); }
    s.roughness = select(0.42, 0.65, back) + 0.12 * nz.g; s.specular = select(0.04, 0.025, back);
    s.transmission = i.col.rgb * vec3f(1.0, 1.1, 0.35) * (1.0 - 0.4 * vein) * tr * param_gain();
    s.wrap = 0.05;
  } else if (mat == 2 || mat == 3) {
    if (cut == 8) {
      let q = i.uv * 9.0; let cell = length(fract(q + vec2f(floor(q.y) * 0.5, 0.0)) - 0.5);
      let f2 = 1.0 - smoothstep(0.03, 0.12, fw);
      alb *= mix(1.0, mix(1.1, 0.7, smoothstep(0.2, 0.5, cell)), f2);
      alb *= mix(vec3f(0.8, 0.88, 0.7), vec3f(1.0), smoothstep(0.2, 0.7, length(i.uv)));
      s.roughness = 0.6; s.specular = 0.03; s.wrap = 0.3;
      s.transmission = alb * 0.2 * tr;
    } else if (cut == 0 && i.fade.w == 1.0 && lv == 0 && alb.b < 0.2) {
      s.roughness = 0.6; s.specular = 0.03; s.wrap = 0.3;
      s.transmission = alb * 0.2 * tr;
    } else {
      var vein = 0.5 + 0.5 * sin(x * 14.0 + rnd * 6.0);
      if (cut == 4) { vein = 0.5 + 0.5 * cos(x * 9.0 * (0.6 + 0.4 * t)); }
      if (cut == 5) { vein = 0.5 + 0.5 * cos(x * 9.4); }
      let tt = select(t, length(i.uv), cut == 1);
      alb *= mix(0.8, 1.04, smoothstep(0.0, 0.6, tt)) * (1.0 - 0.1 * vein * fine);
      n = normalize(n + i.side * (vein - 0.5) * 0.3 * fine);
      s.roughness = 0.65; s.specular = 0.02; s.wrap = 0.3; s.sheen = 0.2;
      s.transmission = alb * vec3f(0.58, 0.56, 0.47) * tr;
    }
  } else if (mat == 5) {
    alb *= 0.75 + 0.5 * nz.a;
    s.roughness = 0.7; s.specular = 0.03; s.wrap = 0.4; s.sheen = 0.4;
    s.transmission = alb * 0.3 * tr;
  } else {
    s.roughness = 0.38; s.specular = 0.04; s.wrap = 0.4;
    s.transmission = alb * 0.3 * tr;
  }
  if (param_lodShow() > 0.5) {
    var dc = vec3f(0.9, 0.1, 0.1);
    if (lv == 1) { dc = vec3f(0.9, 0.7, 0.05); } else if (lv == 2) { dc = vec3f(0.1, 0.7, 0.1); } else if (lv == 3) { dc = vec3f(0.1, 0.3, 0.9); }
    alb = dc;
  }
  s.normal = n;
  s.geoNormal = n;
  s.albedo = alb * mix(1.0, cav, 0.5);
  s.ao = mix(1.0, i.vis.x, param_occ()) * cav;
  s.sunOcclusion = mix(1.0, i.vis.y, param_occ()) * mix(1.0, cav, 0.6);
  s.shadowOffset = select(0.05, 0.03, mat == 1);
  s.normalVariance = 0.03;
  return shade(hLight(s, i.vis.z));
}
`;
