export const CODE = /* wgsl */ `
struct Organ { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f };
struct Root { a: vec4f, b: vec4f };
@group(1) @binding(0) var<storage, read> organs: array<Organ>;
@group(1) @binding(1) var<storage, read> roots: array<Root>;

struct VO {
  @builtin(position) clip: vec4f,
  @location(0) pos: vec3f,
  @location(1) nrm: vec3f,
  @location(2) prev: vec3f,
  @location(3) uv: vec2f,
  @location(4) @interpolate(flat) col: vec4f,
  @location(5) @interpolate(flat) lit: vec4f,
  @location(6) side: vec3f,
  @location(7) tang: vec3f,
  @location(8) vis: vec2f,
  @location(9) @interpolate(flat) ext: vec4f,
};

fn hbProfile(shape: i32, t: f32, k: f32) -> f32 {
  let s = sin(VK_PI * clamp(t, 0.0, 1.0));
  switch shape {
    case 0: { return mix(1.0, k, t); }
    case 1: { return pow(sin(VK_PI * pow(t, 0.72)), 0.85); }
    case 2: { return pow(sin(VK_PI * pow(t, 0.85)), 1.0); }
    case 3: { return pow(sin(VK_PI * (0.08 + 0.92 * pow(t, 1.7))), 0.6) * (1.0 - 0.25 * smoothstep(0.85, 1.0, t)); }
    case 4: { return (0.55 + 0.45 * smoothstep(0.0, 0.2, t)) * pow(1.0 - t, 0.75); }
    case 5: { return pow(s, 0.6); }
    case 6: { return pow(sin(VK_PI * (0.12 + 0.88 * pow(t, 1.25))), 0.45); }
    case 7: { return pow(sin(VK_PI * pow(t, 0.62)), 0.7); }
    case 8: { return pow(sin(VK_PI * pow(t, 0.8)), 0.9) * (0.72 + 0.28 * cos(t * 31.0)); }
    case 9: { return pow(s, 0.5); }
    case 10: { return 1.0; }
    case 11: { return 1.0; }
    case 12: { return 0.55 + 0.45 * s; }
    default: { return s; }
  }
}

@group(1) @binding(2) var<storage, read> sway: array<vec4f>;

fn hbSway(R: Root, d0: vec2f, p: vec3f) -> vec3f {
  let h = max(p.y - R.a.y, 0.0);
  let u = min(h / max(R.a.w, 0.1), 1.3);
  let d = d0 * (u * u);
  return vec3f(d.x, -dot(d, d) / max(2.0 * h, 0.1), d.y);
}

fn hbVert(vi: u32, ii: u32, moving: bool) -> VO {
  let cls = ii >> 28u;
  let id = ii & 0x0fffffffu;
  let O = organs[id];
  var segs = 2u; var cols = 1u;
  if (cls == 1u) { segs = 4u; cols = 2u; }
  if (cls == 2u) { segs = 8u; cols = 2u; }
  if (cls == 3u) { segs = 6u; cols = 1u; }
  let row = vi / (cols + 1u); let col = vi % (cols + 1u);
  let t = f32(row) / f32(segs);
  let x = f32(col) / f32(cols) * 2.0 - 1.0;
  let shape = i32(O.b.w + 0.5);
  let p0 = O.a.xyz; let ax = O.b.xyz; let bend = O.c.xyz;
  let len = max(length(ax), 1e-5);
  let ctr = p0 + ax * t + bend * (4.0 * t * (1.0 - t));
  let tg = normalize(ax + bend * (4.0 - 8.0 * t));
  var sd: vec3f; var nm: vec3f;
  let toCam = select(normalize(frame.camPos - ctr), -frame.camFwd, isShadowView());
  if (shape == 0 || shape == 5 || shape == 11 || shape == 12) {
    var s0 = cross(tg, toCam);
    if (dot(s0, s0) < 1e-6) { s0 = cross(tg, vec3f(0.31, 0.2, 0.93)); }
    sd = normalize(s0); nm = cross(sd, tg);
  } else {
    sd = normalize(O.d.xyz - tg * dot(O.d.xyz, tg) + vec3f(1e-6, 0.0, 0.0));
    nm = cross(sd, tg);
  }
  var hw = O.a.w;
  var cover = 1.0;
  let px = select(distance(ctr, frame.camPos) * frame.pixelAngle, frame.texelSize, isShadowView());
  let minW = px * select(0.42, 0.5, isShadowView());
  if (hw < minW) { cover = clamp(hw / minW, 0.0, 1.0); hw = minW; }
  let prof = hbProfile(shape, t, O.d.w);
  let wdt = hw * max(prof, select(0.0, 0.12, shape != 0));
  let fold = O.c.w;
  var p = ctr + sd * (x * wdt);
  var n = nm;
  var ext = vec4f(0.0);
  if (shape == 10) {
    let kind = floor(O.d.w);
    let tw = (fract(O.d.w) - 0.5) * 2.0;
    let sd2 = normalize(sd + nm * tw * (t - 0.3));
    let nm2 = cross(sd2, tg);
    p = ctr + sd2 * (x * wdt) + nm2 * (abs(x) * wdt * fold * (0.4 + 0.8 * t));
    n = normalize(nm2 - sd2 * x * fold * 1.3);
    let facing = abs(dot(nm, toCam));
    if (facing < 0.3 && !isShadowView()) { p += nm * (x * px * 0.3); }
    ext = vec4f(kind, tw, 0.0, 0.0);
  } else if (shape == 11) {
    let c0 = p0 + ax * 0.5;
    let upv = normalize(cross(toCam, sd));
    let up2 = select(upv, -upv, dot(upv, ax) < 0.0);
    let yy = t * 2.0 - 1.0;
    p = c0 + sd * (x * hw) + up2 * (yy * len * 0.5);
    n = toCam;
    ext = vec4f(O.d.w, up2);
  } else if (shape == 12) {
    n = normalize(nm * 0.6 + sd * x * 0.8 + vec3f(0.0, 0.5, 0.0));
    ext = vec4f(O.d.w, 0.0, 0.0, 0.0);
  } else if (shape == 0 || shape == 5) {
    n = normalize(nm * 0.75 + sd * x * 0.9);
  } else {
    p += nm * (abs(x) * wdt * fold);
    n = normalize(nm - sd * x * fold * 1.5);
    let facing = abs(dot(nm, toCam));
    if (facing < 0.3 && !isShadowView()) { p += nm * (x * px * 0.25); }
  }
  let ri = u32(O.f.x + 0.5);
  let R = roots[ri];
  var o: VO;
  var wp = p; var pp = p;
  if (moving) {
    let fl = O.f.w;
    let ph = O.f.x * 1.7 + dot(p0, vec3f(13.1, 7.3, 11.9));
    let sw4 = sway[ri];
    let s1 = hbSway(R, sw4.xy, ctr); let s0 = hbSway(R, sw4.zw, ctr);
    let k = fl * t * len * param_sway();
    wp = p + s1 + nm * (sin(frame.time * 7.0 + ph) * k);
    pp = p + s0 + nm * (sin(frame.prevTime * 7.0 + ph) * k);
  }
  o.ext = ext;
  o.clip = toClip(wp); o.pos = wp; o.prev = pp; o.nrm = n; o.uv = vec2f(x, t);
  o.col = O.e;
  o.lit = vec4f(O.f.x, 0.0, cover, f32(shape) + fract(f32(id) * 0.6180339) * 0.9);
  o.side = sd; o.tang = tg;
  let sw = max(R.b.w, 0.05);
  let hm = (p0.y + ax.y * 0.5) - R.a.y; let hv = ctr.y - R.a.y;
  let gm = 0.35 + 0.65 * smoothstep(0.0, sw * 1.1, hm); let gv = 0.35 + 0.65 * smoothstep(0.0, sw * 1.1, hv);
  o.vis = clamp(O.f.yz * clamp(gv / gm, 0.5, 1.6), vec2f(0.1), vec2f(1.0));
  return o;
}

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO { return hbVert(vi, ii, true); }
@vertex fn vsShadow(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO { return hbVert(vi, ii, false); }

fn hbOutline(kind: i32, t: f32, sgn: f32, rnd: f32) -> f32 {
  let asym = select(0.0, 0.1, sgn > 0.0) * step(0.4, rnd);
  let tt = clamp((t - asym) / (1.0 - asym), 0.0, 1.0);
  var w: f32;
  if (kind == 0) {
    let q = pow(tt, 0.66);
    w = pow(sin(VK_PI * q), 0.75) * (1.0 - 0.3 * smoothstep(0.6, 1.0, tt));
  } else if (kind == 1) {
    let q = pow(tt, 0.5);
    w = pow(sin(VK_PI * q), 0.9) * (1.0 - 0.45 * smoothstep(0.4, 1.0, tt)) ;
    w = max(w, 0.55 * (1.0 - smoothstep(0.0, 0.3, tt)) * smoothstep(0.0, 0.06, t));
  } else if (kind == 2) {
    w = pow(sin(VK_PI * pow(tt, 0.75)), 0.6) * (0.92 + 0.08 * sin(tt * 22.0 + rnd * 9.0));
  } else {
    w = pow(sin(VK_PI * pow(tt, 0.7)), 0.8) * (0.7 + 0.3 * abs(sin((tt * 3.0 + 0.2) * 3.14159)));
  }
  return w * 0.98;
}

fn hbHash(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }

fn hbCells(p: vec2f) -> vec4f {
  let ip = floor(p); let fp = fract(p);
  var best = vec4f(9.0, 0.0, 0.0, 0.0);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
      let g = vec2f(f32(i), f32(j));
      let h = vec2f(hbHash(ip + g), hbHash(ip + g + 17.3));
      let d = fp - (g + 0.15 + 0.7 * h);
      let l = length(d);
      if (l < best.x) { best = vec4f(l, h.x, d); }
    } }
  return best;
}

@fragment fn fsShadow(i: VO) {
  let mat = i32(i.col.w + 0.5);
  var a = i.lit.z;
  let sh = i32(floor(i.lit.w));
  if (sh == 11) { let q = vec2f(i.uv.x, i.uv.y * 2.0 - 1.0); if (dot(q, q) > 0.8) { discard; } }
  if (sh == 10) {
    if (abs(i.uv.x) > hbOutline(i32(i.ext.x + 0.5), i.uv.y, sign(i.uv.x), fract(i.lit.w) / 0.9)) { discard; }
  }
  if (sh == 12) { a *= 0.6; }
  if (mat == 2 || mat == 3) { a *= 0.45; } else if (mat == 1 || mat == 4) { a *= 0.7; } else if (mat == 0) { a *= 0.7; }
  alphaClip(a, i.pos);
}

fn hbShade2(i: VO, mat: i32, shape: i32, rnd: f32, a0: f32, fw: f32) -> Surface {
  let x = i.uv.x; let t = i.uv.y; let ax = abs(x);
  let v = viewDir(i.pos);
  var n = normalize(i.nrm);
  var alb = i.col.rgb * param_gain();
  var a = a0;
  var vis = i.vis;
  var s = makeSurface(i.pos, n);
  s.prevPos = i.prev;
  let tr = param_trans();
  s.shadowOffset = 0.04;
  s.normalVariance = 0.03;
  if (shape == 10) {
    let kind = i32(i.ext.x + 0.5);
    let env = 1.0;
    let u = x * env; let au = abs(u);
    let fu = fw * env;
    var w = hbOutline(kind, t, sign(x), rnd);
    let fine = 1.0 - smoothstep(0.08, 0.35, fu);
    if (kind < 2) { let tooth = fract(t * 11.0 - au * 1.2 + rnd); w *= 1.0 - 0.13 * tooth * fine; }
    a *= clamp((w - au) / fu + 0.5, 0.0, 1.0);
    alphaClip(a, i.pos);
    let back = dot(n, v) < 0.0;
    if (back) { n = -n; }
    let r = clamp(au / max(w, 0.05), 0.0, 1.0);
    let nz = noiseTex(i.uv * vec2f(0.08, 0.16) + rnd * 7.0, 0.0);
    let mid = 1.0 - smoothstep(0.0, 0.06 + fu, au);
    let vv = t * 6.0 - r * 1.6 + 0.2 * nz.g;
    let vf = abs(fract(vv) - 0.5) * 2.0;
    let vein = smoothstep(0.8, 0.97, vf) * fine;
    let sgn = select(1.0, -1.0, back);
    let crease = (1.0 - smoothstep(0.0, 0.8, r)) * 0.5 - smoothstep(0.6, 1.0, r) * 0.3;
    let bulge = cos(vv * 6.2832) * (0.25 + 0.75 * fine);
    n = normalize(n - i.side * sign(x) * crease * sgn + i.tang * bulge * 0.3 * sgn + (i.side * (nz.a - 0.5) + i.tang * (nz.b - 0.5)) * 0.5);
    alb *= (0.88 + 0.24 * nz.r) * mix(0.82, 1.1, t) * (1.0 - 0.12 * smoothstep(0.75, 1.0, r));
    alb = mix(alb, alb * vec3f(1.3, 1.25, 1.0) + 0.008, (mid * 0.6 + vein * 0.35) * max(fine, 0.35));
    let age = smoothstep(0.72, 1.0, rnd);
    alb = mix(alb, alb * vec3f(1.35, 1.05, 0.7), smoothstep(0.65, 1.0, r) * age * 0.7);
    if (back) { alb = mix(alb, vec3f(vkLuma(alb)), 0.2) * 1.2 + vec3f(0.004, 0.008, 0.006); }
    s.roughness = select(0.5, 0.7, back) + 0.12 * nz.g; s.specular = select(0.035, 0.022, back);
    s.transmission = i.col.rgb * vec3f(1.0, 1.1, 0.35) * (1.0 - 0.4 * vein) * tr * param_gain();
    s.wrap = 0.05;
    s.shadowOffset = 0.03;
  } else if (shape == 11) {
    let q = vec2f(x, t * 2.0 - 1.0);
    let rr = length(q);
    let ang = atan2(q.y, q.x);
    let kind = i.ext.x;
    let cells = select(3.2, 4.0, kind > 0.5);
    let zz = sqrt(max(1.0 - rr * rr, 0.0));
    let cp = q / (0.55 + 0.45 * zz) * cells + rnd * 31.0;
    let c = hbCells(cp);
    let fine = 1.0 - smoothstep(0.15, 0.5, fw);
    let lobe = 0.84 + 0.1 * sin(ang * 5.0 + rnd * 20.0) + 0.07 * sin(ang * 9.0 + rnd * 7.0);
    let edge = mix(0.85, lobe - 0.3 * smoothstep(0.25, 0.75, c.x), max(fine, 0.5));
    a *= clamp((edge - rr) / fw + 0.5, 0.0, 1.0);
    alphaClip(a, i.pos);
    let upv = i.ext.yzw;
    var sn = normalize(i.side * q.x + upv * q.y + n * (zz + 0.25));
    sn = normalize(sn + (i.side * c.z + upv * c.w) * 0.7 * fine);
    n = sn;
    let core = smoothstep(0.65, 0.1, c.x);
    alb *= mix(0.92, mix(0.55, 1.15, core) * (0.8 + 0.4 * c.y), max(fine, 0.4));
    alb = mix(alb, alb * vec3f(1.08, 1.05, 1.05) + 0.03, core * 0.4 * fine * step(0.5, c.y));
    vis *= mix(0.6, 1.0, smoothstep(-1.0, 0.4, q.y));
    s.roughness = 0.75; s.specular = 0.015; s.wrap = 0.25; s.sheen = 0.1;
    s.transmission = alb * vec3f(0.45, 0.4, 0.42) * tr;
    s.shadowOffset = 0.05;
  } else {
    let bloom = i.ext.x;
    let c = hbCells(vec2f(x * 1.6, t * 9.0) + rnd * 23.0);
    let fine = 1.0 - smoothstep(0.25, 0.8, fw);
    let prof = 1.0 - 0.45 * t * t;
    let body = clamp((prof - ax) / fw + 0.5, 0.0, 1.0);
    let gap = smoothstep(0.75, 0.45, c.x) ;
    a *= body * mix(0.8, mix(gap, 1.0, 1.0 - smoothstep(0.1, 0.4, ax)), fine);
    alphaClip(a, i.pos);
    let core = smoothstep(0.7, 0.1, c.x);
    let fl = step(1.0 - bloom, t + (c.y - 0.5) * 0.3 * fine) * step(0.01, bloom);
    let flower = mix(vec3f(0.24, 0.13, 0.18), vec3f(0.28, 0.15, 0.2), rnd) * param_gain();
    alb = mix(alb, flower, fl * mix(0.5, 0.8, fine));
    alb *= mix(1.0, mix(0.7, 1.2, core), fine) * mix(0.8, 1.1, t);
    n = normalize(n + i.side * c.z * 0.6 * fine);
    s.roughness = 0.65; s.specular = 0.03; s.wrap = 0.35; s.sheen = 0.2;
    s.transmission = alb * vec3f(0.5, 0.5, 0.3) * tr;
  }
  s.alpha = a;
  s.normal = n;
  s.geoNormal = n;
  s.albedo = alb;
  s.ao = mix(1.0, vis.x, param_occ());
  s.sunOcclusion = mix(1.0, vis.y, param_occ());
  return s;
}

fn hLight(s0: Surface, r: f32) -> Surface {
  var s = s0; let ri = u32(r + 0.5); let n = arrayLength(&roots);
  let R = roots[ri].a;
  let cv = vk_cvHerb(vk_CVS(sway[ri + n], sway[ri + 2u * n]), normalize(s.normal), (s.pos.y - R.y) / max(R.w, 0.3));
  s.veg = 1.0; s.vegL = cv.L; s.vegM = cv.M;
  return s;
}
@fragment fn fs(i: VO) -> SurfaceOut {
  let mat = i32(i.col.w + 0.5);
  let shape = i32(floor(i.lit.w));
  let rnd = fract(i.lit.w) / 0.9;
  let x = i.uv.x; let t = i.uv.y; let ax = abs(x);
  var a = mix(i.lit.z, 1.0, 0.15);
  let fw = fwidth(x) + 1e-4;
  let fine = 1.0 - smoothstep(0.12, 0.5, fw);
  var zs: Surface;
  if (shape >= 10) { zs = hbShade2(i, mat, shape, rnd, a, fw); } else {
    if (shape == 7 || shape == 1) {
      let tooth = fract(t * 13.0 - ax * 1.5);
      let edge = 1.0 - 0.16 * tooth * fine;
      a *= 1.0 - smoothstep(edge - fw, edge + fw * 0.5, ax) * fine;
    }
    if (shape == 8) {
      let lobe = 0.62 + 0.38 * abs(sin((t * 5.0 - ax * 1.2) * 3.14159));
      a *= mix(0.85, 1.0 - smoothstep(lobe - fw, lobe + fw, ax), fine);
    }
    alphaClip(a, i.pos);
    let v = viewDir(i.pos);
    var n = normalize(i.nrm);
    let back = dot(n, v) < 0.0;
    if (back && shape != 0 && shape != 5) { n = -n; }
    var alb = i.col.rgb * param_gain();
    var s = makeSurface(i.pos, n);
    s.prevPos = i.prev;
    s.alpha = a;
    let tr = param_trans();
    let nz = noiseTex(i.uv * vec2f(0.05, 0.12) + rnd * 7.0, 1.0);
    if (mat == 0) {
      let rib = 0.5 + 0.5 * sin(x * 9.0);
      alb *= (0.85 + 0.3 * nz.g) * (1.0 - 0.12 * rib * fine);
      s.roughness = 0.5; s.specular = 0.035; s.wrap = 0.3;
      s.transmission = alb * vec3f(0.5, 0.55, 0.25) * tr;
    } else if (mat == 1) {
      let mid = 1.0 - smoothstep(0.0, 0.07 + fw, ax);
      let vv = t * 7.0 - ax * 1.8 + 0.15 * nz.g;
      let vf = abs(fract(vv) - 0.5) * 2.0;
      let vein = smoothstep(0.78, 0.97, vf) * fine;
      let net = smoothstep(0.7, 0.95, noiseTex(i.uv * vec2f(0.12, 0.3) + rnd * 3.0, 0.0).b) * fine;
      let bulge = cos(vv * 6.2832) * fine;
      n = normalize(n + i.tang * bulge * 0.22 + i.side * sign(x) * (nz.a - 0.5) * 0.25 * fine);
      alb *= (0.84 + 0.32 * nz.r) * (1.0 + 0.12 * net) * mix(0.9, 1.08, t);
      alb = mix(alb, alb * vec3f(1.25, 1.1, 0.8), smoothstep(0.7, 1.0, ax) * 0.5 * rnd);
      alb = mix(alb, alb * vec3f(1.35, 1.3, 1.05) + 0.01, (mid * 0.6 + vein * 0.35) * max(fine, 0.3));
      if (back) { alb = mix(alb, vec3f(vkLuma(alb)), 0.25) * 1.25 + vec3f(0.004, 0.008, 0.006); }
      s.roughness = select(0.42, 0.65, back) + 0.12 * nz.g; s.specular = select(0.04, 0.025, back);
      s.transmission = i.col.rgb * vec3f(1.0, 1.1, 0.35) * (1.0 - 0.4 * vein) * tr * param_gain();
      s.wrap = 0.05;
    } else if (mat == 2) {
      let vein = 0.5 + 0.5 * sin(x * 14.0 + rnd * 6.0);
      alb *= mix(0.8, 1.04, smoothstep(0.0, 0.6, t)) * (1.0 - 0.1 * vein * fine);
      n = normalize(n + i.side * (vein - 0.5) * 0.3 * fine);
      s.roughness = 0.65; s.specular = 0.02; s.wrap = 0.3; s.sheen = 0.2;
      s.transmission = alb * vec3f(0.58, 0.56, 0.47) * tr;
    } else if (mat == 3) {
      alb *= mix(0.7, 1.05, smoothstep(0.0, 0.5, t));
      s.roughness = 0.28; s.specular = 0.05; s.wrap = 0.3;
      s.transmission = alb * 0.5 * tr;
    } else if (mat == 4) {
      alb *= (0.85 + 0.3 * nz.g) * mix(0.75, 1.12, t);
      alb = mix(alb, vec3f(0.3, 0.24, 0.13) * param_gain(), smoothstep(0.7, 1.0, t) * step(0.5, rnd) * 0.7);
      s.roughness = 0.45; s.specular = 0.035; s.wrap = 0.25;
      s.transmission = alb * vec3f(1.0, 1.05, 0.5) * tr;
    } else if (mat == 5) {
      alb *= 0.75 + 0.5 * nz.a;
      s.roughness = 0.7; s.specular = 0.03; s.wrap = 0.4; s.sheen = 0.4;
      s.transmission = alb * 0.3 * tr;
    } else {
      alb *= 0.85 + 0.3 * nz.g;
      s.roughness = 0.38; s.specular = 0.04; s.wrap = 0.4;
      s.transmission = alb * 0.3 * tr;
    }
    s.normal = n;
    s.geoNormal = n;
    s.albedo = alb;
    s.ao = mix(1.0, i.vis.x, param_occ());
    s.sunOcclusion = mix(1.0, i.vis.y, param_occ());
    s.shadowOffset = select(0.05, 0.03, mat == 1);
    s.normalVariance = 0.03;
    zs = s;
  }
  return shade(hLight(zs, i.lit.x));
}
`;

export const SWAY = /* wgsl */ `
struct Root { a: vec4f, b: vec4f };
@group(1) @binding(0) var<storage, read> roots: array<Root>;
@group(1) @binding(1) var<storage, read_write> sway: array<vec4f>;
fn hbSway(R: Root, t: f32) -> vec2f {
  let H = max(R.a.w, 0.1);
  let g = windGust(R.a.xz, t);
  let g2 = windGust(R.a.xz * 3.0 + 17.0, t * 0.6);
  let ph = R.b.x;
  let fr = R.b.z;
  let amp = R.b.y * param_sway() * clamp(frame.windSpeed / 4.0, 0.4, 1.6);
  let osc = sin(t * fr + ph) * 0.6 + sin(t * fr * 1.73 + ph * 2.1) * 0.3;
  let crs = sin(t * fr * 0.81 + ph * 3.7);
  let w = frame.windDir;
  let push = (0.55 * g + 0.5 * (g2 - 0.9)) + osc * (0.35 + 0.45 * g);
  return (w * push + vec2f(-w.y, w.x) * crs * 0.35) * amp * H;
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = arrayLength(&roots);
  if (id.x >= n) { return; }
  let R = roots[id.x];
  sway[id.x] = vec4f(hbSway(R, frame.time), hbSway(R, frame.prevTime));
  let p = R.a.xyz + vec3f(0.0, max(R.a.w, 0.2) * 0.8, 0.0);
  let S = vk_cvSite(p, p + vec3f(0.0, 0.3, 0.0));
  sway[id.x + n] = S.a; sway[id.x + 2u * n] = S.b;
}
`;
