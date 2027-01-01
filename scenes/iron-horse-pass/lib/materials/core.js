export const NOISE_WGSL = `
fn matU(x: u32) -> u32 { let s = x * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn matH3u(c: vec3i) -> u32 { let u = bitcast<vec3u>(c); return matU(u.x ^ matU(u.y ^ matU(u.z))); }
fn matF(h: u32) -> f32 { return f32(h >> 8u) / 16777216.0; }
fn matH1(x: f32) -> f32 { return matF(matU(bitcast<u32>(i32(floor(x))))); }
fn matH2(c: vec2f) -> f32 { let u = bitcast<vec2u>(vec2i(floor(c))); return matF(matU((u.x * 1597334677u) ^ matU(u.y))); }
fn matH2v(c: vec2f) -> vec3f { let u = bitcast<vec2u>(vec2i(floor(c))); let h = matU((u.x * 1597334677u) ^ matU(u.y)); return vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0; }
fn matH3(c: vec3f) -> f32 { return matF(matH3u(vec3i(floor(c)))); }
fn matH3v(c: vec3f) -> vec3f { let h = matH3u(vec3i(floor(c))); return vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0; }
// value noise 0..1
fn matN2(p: vec2f) -> f32 { let i = floor(p); var f = p - i; f = f * f * (3.0 - 2.0 * f);
  return mix(mix(matH2(i), matH2(i + vec2f(1, 0)), f.x), mix(matH2(i + vec2f(0, 1)), matH2(i + vec2f(1, 1)), f.x), f.y); }
// value noise with derivative: (value 0..1, d/dx, d/dy)
fn matN2d(p: vec2f) -> vec3f { let i = floor(p); let f = p - i; let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); let du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  let a = matH2(i); let b = matH2(i + vec2f(1, 0)); let c = matH2(i + vec2f(0, 1)); let d = matH2(i + vec2f(1, 1));
  let k = a - b - c + d; return vec3f(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, du * vec2f(b - a + k * u.y, c - a + k * u.x)); }
fn matN3(p: vec3f) -> f32 { let i = floor(p); var f = p - i; f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(matH3(i), matH3(i + vec3f(1, 0, 0)), f.x), mix(matH3(i + vec3f(0, 1, 0)), matH3(i + vec3f(1, 1, 0)), f.x), f.y),
             mix(mix(matH3(i + vec3f(0, 0, 1)), matH3(i + vec3f(1, 0, 1)), f.x), mix(matH3(i + vec3f(0, 1, 1)), matH3(i + vec3f(1, 1, 1)), f.x), f.y), f.z); }
// cells: (F1, F2, id, id2) in cell units
fn matCell(p: vec2f, jit: f32) -> vec4f { let i = floor(p); let f = p - i; var a = 9.0; var b = 9.0; var id = vec2f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let o = vec2f(f32(x), f32(y)); let h = matH2v(i + o); let d = o + 0.5 + (h.xy - 0.5) * jit - f; let l = dot(d, d);
    if (l < a) { b = a; a = l; id = vec2f(h.z, fract(h.x * 7.31 + h.y * 3.17)); } else if (l < b) { b = l; } } }
  return vec4f(sqrt(a), sqrt(b), id); }
fn matRot(p: vec2f) -> vec2f { return vec2f(0.8 * p.x - 0.6 * p.y, 0.6 * p.x + 0.8 * p.y); }
fn matSat(c: vec3f, k: f32) -> vec3f { let l = dot(c, vec3f(0.2126, 0.7152, 0.0722)); return max(mix(vec3f(l), c, k), vec3f(0.0)); }
fn matL(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
`;
export const CORE_WGSL = `
// ---------------- surface record
struct Surf {
  albedo: vec3f, rough: f32, f0: vec3f, n: vec3f, ao: f32,
  trans: vec3f,  // transmitted colour (thin foliage, cloth)
  coat: f32,     // weight of a smooth film (oil, water, varnish)
  coatR: f32,    // roughness of that film
  aniso: f32,    // 0..1 brushed metal; grooves run along tang
  tang: vec3f,
  fuzz: f32,     // 0..1 sheen of cloth, grass, dust
  wrap: f32,     // 0..1 softening for aggregated foliage
  shade: f32,    // visibility of the sun through micro relief and geometric side
  gn: vec3f,     // geometric normal
  veg: f32,      // 0..1 transmitting vegetal cover on ground
  sky: f32,      // visibility of the surroundings for reflections and fill
};
// ---------------- input record. Every field has a working default in matIn().
struct MatIn {
  p: vec3f,      // world position
  n: vec3f,      // world geometric normal
  q: vec3f,      // material-space position in metres; x runs along grain, rail or brushing
  qn: vec3f,     // normal in material space
  ax: vec3f,     // world direction of q.x
  ay: vec3f,     // world direction of q.y
  px: f32,       // pixel footprint in metres
  seed: f32,     // 0..1 per piece
  framed: f32,   // 1 when the caller supplied a frame
  ao: f32,       // geometric openness, 1 = open
  edge: f32,     // 0..1 proximity to a convex edge
  wet: f32,      // 0..1 water
  soot: f32,     // 0..1 soot, cinder, ash deposit
  rust: f32,     // 0..1 corrosion or iron staining
  wear: f32,     // 0..1 handling, traffic, polish
  oil: f32,      // 0..1 oil and grease
  age: f32,      // 0 new .. 1 old; 0.6 default
  vary: f32,     // -1..1 or 0..1 per family (larch turn, ...)
  col: vec3f,    // base colour; zero = table default
  tint: vec3f,   // multiplier
  ext: vec4f,    // family extras, see guide
  sky: f32,      // large-scale visibility of the surroundings
};
struct MatDef { c: vec3f, r: f32, m: f32, t: vec3f };

fn surf(albedo: vec3f, rough: f32, metal: f32, n: vec3f) -> Surf {
  return Surf(albedo * (1.0 - metal), rough, mix(vec3f(0.04), albedo, metal), n, 1.0, vec3f(0.0), 0.0, 0.15, 0.0, vec3f(1, 0, 0), 0.0, 0.0, 1.0, n, 0.0, 1.0);
}
// world size of one pixel at p
fn matPx(p: vec3f) -> f32 {
  let M = frame.viewProj; let s = max(length(vec3f(M[0].y, M[1].y, M[2].y)), 0.1);
  return max(length(p - frame.camPos.xyz) * 2.0 * frame.res.w / s, 1e-4);
}
fn matIn(p: vec3f, n0: vec3f) -> MatIn {
  let n = normalize(n0); var m: MatIn;
  m.p = p; m.n = n; m.q = p; m.qn = n; m.ax = vec3f(1, 0, 0); m.ay = vec3f(0, 1, 0);
  let v = normalize(frame.camPos.xyz - p);
  m.px = matPx(p) / sqrt(max(abs(dot(n, v)), 0.12));
  m.ao = 1.0; m.sky = 1.0; m.age = 0.6; m.tint = vec3f(1.0); m.seed = 0.5;
  return m;
}
// static geometry: give the origin of the piece and its long axis
fn matInAxis(p: vec3f, n: vec3f, o: vec3f, axis: vec3f) -> MatIn {
  var m = matIn(p, n); let a = normalize(axis);
  let up = select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(a.y) > 0.95);
  let b = normalize(up - a * dot(up, a)); let c = cross(a, b); let d = p - o;
  m.ax = a; m.ay = b; m.q = vec3f(dot(d, a), dot(d, b), dot(d, c)); m.qn = vec3f(dot(m.n, a), dot(m.n, b), dot(m.n, c)); m.framed = 1.0;
  return m;
}
// moving geometry: q and qn in object space, ax and ay the world directions of object x and y
fn matInLocal(p: vec3f, n: vec3f, q: vec3f, qn: vec3f, ax: vec3f, ay: vec3f) -> MatIn {
  var m = matIn(p, n); m.q = q; m.qn = normalize(qn); m.ax = normalize(ax); m.ay = normalize(ay); m.framed = 1.0; return m;
}
fn matAz(m: MatIn) -> vec3f { return cross(m.ax, m.ay); }
fn matW(m: MatIn, d: vec3f) -> vec3f { return m.ax * d.x + m.ay * d.y + cross(m.ax, m.ay) * d.z; }   // q -> world direction
fn matQ(m: MatIn, d: vec3f) -> vec3f { return vec3f(dot(d, m.ax), dot(d, m.ay), dot(d, cross(m.ax, m.ay))); } // world -> q direction
// world normal tilted by a height gradient given in q space (metres per metre)
fn matBump(m: MatIn, g: vec3f) -> vec3f { let w = matW(m, g); return normalize(m.n - (w - m.n * dot(w, m.n))); }
// planar coordinates on the dominant face in q space. uv is metres; u follows q.x except on end faces
struct MatFace { uv: vec2f, u: vec3f, v: vec3f, end: f32 };
fn matFace(m: MatIn) -> MatFace {
  let a = abs(m.qn);
  if (a.x > a.y && a.x > a.z) { return MatFace(m.q.zy, vec3f(0, 0, 1), vec3f(0, 1, 0), 1.0); }
  if (a.y > a.z) { return MatFace(m.q.xz, vec3f(1, 0, 0), vec3f(0, 0, 1), 0.0); }
  return MatFace(m.q.xy, vec3f(1, 0, 0), vec3f(0, 1, 0), 0.0);
}
fn matFaceN(m: MatIn, f: MatFace, g: vec2f) -> vec3f { return matBump(m, f.u * g.x + f.v * g.y); }
// weight of a feature of size s metres at this footprint: 1 resolved, 0 gone
fn matLod(m: MatIn, s: f32) -> f32 { return saturate(s / m.px - 1.0); }
// antialiased step and line; thin features keep their coverage
fn matStep(m: MatIn, e: f32, x: f32) -> f32 { return saturate((x - e) / m.px + 0.5); }
fn matLine(m: MatIn, d: f32, w: f32) -> f32 { let ww = max(w, m.px); return saturate((ww * 0.5 - abs(d)) / m.px + 0.5) * (w / ww); }

// cheap noise from the engine volume. period is the repeat length in metres; features are about period/4 (x), /8 (y), /16 (z), cells /8 (w)
fn matNz(q: vec3f, period: f32) -> vec4f { return noise3(q / period); }
// filtered fbm 0..1 from the volume, size = largest feature in metres
fn matFbm(m: MatIn, q: vec3f, size: f32) -> f32 {
  let a = noise3(q / (size * 4.0)); let fa = saturate(size / m.px * 0.5 - 0.5);
  var r = mix(0.5, (a.x - 0.5) * 1.5 + 0.5, fa);
  let fb = saturate(size / 11.0 / m.px * 0.5 - 0.5);
  if (fb > 0.0) { let b = noise3((q.zxy + 17.3) / (size * 4.0 / 5.3)); r += (b.x - 0.5) * 0.8 * fb + (b.y - 0.5) * 0.6 * fb; }
  return saturate(r);
}
// mask of given coverage from a noise value, softened with distance
fn matMask(m: MatIn, nz: f32, cover: f32, soft: f32, size: f32) -> f32 {
  let c = saturate(cover); let t = 1.0 - c; let s = soft + 0.35 * saturate(m.px / size);
  return saturate((nz - mix(-soft, 1.0 + soft, t)) / s + 0.5) ;
}

// A tileable sample. col multiplies a base colour (mean 1); g = slope; h, aux 0..1 (mean about 0.5); v = lost slope variance
struct MatS { col: vec3f, h: f32, g: vec2f, aux: f32, v: f32 };

fn matRough(r: f32, varr: f32) -> f32 { let a = r * r; return min(sqrt(sqrt(a * a + varr)), 1.0); }

fn matBase(id: u32, m: MatIn) -> Surf {
  let d = matDef(i32(id)); let c = select(d.c, m.col, dot(m.col, m.col) > 0.0);
  var s = surf(c * m.tint, d.r, d.m, m.n); s.ao = m.ao; s.trans = d.t * m.tint; s.tang = m.ax; s.sky = m.sky; return s;
}
fn matCol(id: u32, m: MatIn) -> vec3f { return select(matDef(i32(id)).c, m.col, dot(m.col, m.col) > 0.0) * m.tint; }
// diffuse helper: metal colour c and level
fn matMetal(s: Surf, c: vec3f, metal: f32) -> Surf { var o = s; o.albedo = c * (1.0 - metal); o.f0 = mix(vec3f(0.04), c, metal); return o; }
// opacity layer over a surface
fn matLayer(s: Surf, c: vec3f, r: f32, k0: f32) -> Surf { let k = saturate(k0); var o = s;
  o.albedo = mix(s.albedo, c, k); o.f0 = mix(s.f0, vec3f(0.04), k); o.rough = mix(s.rough, r, k); o.coat = s.coat * (1.0 - k); o.aniso = s.aniso * (1.0 - k); o.trans = s.trans * (1.0 - k); return o; }
// water: porous surfaces darken and saturate, all gain a film
fn matWetCol(c: vec3f, w: f32) -> vec3f { return mix(c, 0.493 * c / (1.0 - 0.472 * c), saturate(w)); }
fn matWet(s: Surf, w0: f32, porous: f32) -> Surf { let w = saturate(w0); var o = s;
  o.albedo = matWetCol(s.albedo, w * porous); o.rough = mix(s.rough, min(s.rough, 0.45), w * 0.7);
  o.coat = max(s.coat, smoothstep(0.25, 1.0, w) * 0.8); o.coatR = select(s.coatR, mix(0.4, 0.18, w), w > 0.25); o.fuzz = s.fuzz * (1.0 - w); return o; }
fn matSoot(s: Surf, k: f32) -> Surf { var o = matLayer(s, vec3f(0.026, 0.025, 0.024), 0.9, k); o.f0 = mix(o.f0, vec3f(0.025), saturate(k)); return o; }
fn matOil(s: Surf, k0: f32) -> Surf { let k = saturate(k0); var o = s; let met = step(0.2, s.f0.g);
  o.albedo = mix(s.albedo, 0.37 * s.albedo / (1.0 - 0.596 * s.albedo) * vec3f(1.0, 0.93, 0.85), k);
  o.f0 = s.f0 * mix(vec3f(1.0), vec3f(0.82, 0.78, 0.72), k * met); o.rough = mix(s.rough, s.rough * 0.75, k);
  o.coat = max(s.coat, k * 0.8); o.coatR = select(s.coatR, 0.22, k > 0.0); return o; }
fn matDust(s: Surf, k: f32) -> Surf { var o = matLayer(s, vec3f(0.17, 0.15, 0.125), 0.95, k * 0.7); o.fuzz = max(o.fuzz, k * 0.4); return o; }
fn matRustC(t: f32) -> vec3f { return mix(mix(vec3f(0.07, 0.048, 0.038), vec3f(0.115, 0.070, 0.048), saturate(t * 2.0)), vec3f(0.18, 0.098, 0.055), saturate(t * 2.0 - 1.0)); }
fn matMix(a: Surf, b: Surf, k: f32) -> Surf {
  return Surf(mix(a.albedo, b.albedo, k), mix(a.rough, b.rough, k), mix(a.f0, b.f0, k), normalize(mix(a.n, b.n, k)), mix(a.ao, b.ao, k), mix(a.trans, b.trans, k),
    mix(a.coat, b.coat, k), mix(a.coatR, b.coatR, k), mix(a.aniso, b.aniso, k), normalize(mix(a.tang, b.tang, k) + 1e-5), mix(a.fuzz, b.fuzz, k), mix(a.wrap, b.wrap, k), mix(a.shade, b.shade, k), select(a.gn, b.gn, k > 0.5), mix(a.veg, b.veg, k), mix(a.sky, b.sky, k));
}

// ---------------- BRDF
fn matG(mu: f32) -> f32 { let x = 1.0 - mu; return x * (0.0571085289 + x * (0.491881867 + x * (-0.332181442 + x * 0.0714429953))); }
// energy-preserving rough diffuse, returns pi*f (1 = Lambert)
fn matDiff(c: vec3f, n: vec3f, v: vec3f, l: vec3f, r: f32) -> vec3f {
  let mo = clamp(dot(n, v), 0.02, 1.0); let mi = clamp(dot(n, l), 0.02, 1.0);
  let s = dot(l, v) - mi * mo; let st = select(s, s / max(mi, mo), s > 0.0);
  let rho = c + 0.189468 * (1.0 - c) * c * r;
  let AF = 1.0 / (1.0 + 0.28779340 * r); let BF = r * AF;
  let EFo = AF + BF * matG(mo); let EFi = AF + BF * matG(mi); let avg = AF + 0.0727 * BF * 1.0;
  let ms = rho * avg / (1.0 - rho * (1.0 - avg));
  return rho * ((AF + BF * st) + ms * (max(1.0 - EFo, 1e-6) * max(1.0 - EFi, 1e-6) / max(1.0 - avg, 1e-6)));
}
// Ross phase for randomly oriented leaves; c = dot(v, l)
fn matRoss(c: f32) -> f32 { let x = saturate(0.5 + 0.5 * c); return 0.6667 * x * sqrt(x) * (1.0 - 0.23 * (1.0 - x)); }
// scattering in a deep loose or leafy layer, relative to Lambert
fn matLoose(mi: f32, mo: f32, c: f32, q: f32) -> f32 {
  let u = 1.0 - mi; let raw = (matRoss(c) * (1.0 + 0.7 / (1.0 + sqrt(max(2.0 - 2.0 * c, 0.0)) * 8.0)) + q * matRoss(-c)) / (mi + mo + 0.15);
  return clamp(raw / (0.284 + 0.055 * u * u + q * (0.03 + 0.30 * u * sqrt(u))), 0.3, 2.2);
}
fn matAniso(n: vec3f, t: vec3f, v: vec3f, l: vec3f, at: f32, ab: f32) -> f32 {
  let nl = dot(n, l); if (nl <= 0.0) { return 0.0; } let nv = max(dot(n, v), 1e-3); let b = cross(n, t); let h = normalize(v + l);
  let th = dot(t, h); let bh = dot(b, h); let nh = dot(n, h); let a2 = at * ab;
  let q = vec3f(ab * th, at * bh, a2 * nh); let w2 = a2 / dot(q, q); let D = a2 * w2 * w2 / PI;
  let lv = nl * length(vec3f(at * dot(t, v), ab * dot(b, v), nv)); let ll = nv * length(vec3f(at * dot(t, l), ab * dot(b, l), nl));
  return min(D * 0.5 / max(lv + ll, 1e-5) * nl * PI, 120.0);
}
fn matSpecOcc(nv: f32, ao: f32, r: f32) -> f32 { return saturate(pow(nv + ao, exp2(-16.0 * r - 1.0)) - 1.0 + ao); }

fn shadeSurfOcc(s: Surf, p: vec3f, sun: f32, amb: vec3f, specOcc: f32) -> vec3f {
  let v = normalize(frame.camPos.xyz - p); let l = frame.sunDir.xyz; let E = frame.sunE.rgb;
  var n = s.n; let gn = s.gn;
  // keep the perturbed normal facing the eye
  let nv0 = dot(n, v); if (nv0 < 0.03) { n = normalize(n + v * (0.03 - nv0)); }
  let nv = max(dot(n, v), 1e-3); let nlr = dot(n, l); let nl = max(nlr, 0.0); let w = s.wrap;
  let gl = dot(gn, l);
  let sv = sun * s.shade * mix(smoothstep(-0.12, 0.12, gl), 1.0, w);
  let A = amb * s.ao * mix(1.0, s.sky, 0.7);
  // hosts may scale albedo; no real surface exceeds this
  let alb0 = min(s.albedo, vec3f(0.95));
  if (frame.tm.w > 0.5) { return alb0 * (E * nl * sun + A); }
  let r = clamp(s.rough, 0.06, 1.0);
  let rd = smoothstep(0.45, 0.95, r);
  var c = alb0 * A;
  let dl = mix(nl, max((nlr + w) / (1.0 + w), 0.0) / (1.0 + w * 0.5), w);
  if (dl * sv > 0.0) {
    var f = alb0;
    if (s.veg > 0.0 && nl > 0.0) { f *= mix(1.0, matLoose(nl, nv, dot(v, l), 0.6 * s.veg), 0.75 * smoothstep(0.0, 0.3, s.veg)); }
    else if (rd > 0.0 && nl > 0.0) { f = matDiff(alb0, n, v, l, 0.4 * rd * (1.0 - w)); }
    c += f * E * dl * sv;
  }
  // transmission through thin matter
  if (s.trans.r + s.trans.g > 0.0) {
    // thin sheet, blended toward an aggregate of leaves by wrap
    let tr = mix(max(-nlr, 0.0), matRoss(-dot(v, l)), saturate(w * 2.0));
    c += s.trans * (E * sun * tr + amb * 0.7 * s.ao);
  }
  // specular
  var fe = envBRDF(s.f0, r, nv);
  let metal = smoothstep(0.12, 0.3, max(s.f0.r, s.f0.g));
  // very rough dielectrics lose most of their grazing sheen to masking
  let sup = mix(1.0, 0.45, rd * (1.0 - metal)) * mix(1.0, 0.7, smoothstep(0.25, 0.5, r) * (1.0 - metal) );
  // broad grazing tails of worn dielectrics are masked by micro relief
  let h_ = normalize(v + l); let nh_ = max(dot(n, h_), 0.0); let a4 = max(r * r * r * r, 1e-4);
  let core_ = 1.0 / (1.0 + (1.0 - nh_ * nh_) / max(nh_ * nh_ * a4, 1e-5));
  let tail = mix(1.0, 0.55, smoothstep(0.5, 0.1, min(nl, nv)) * smoothstep(0.2, 0.45, r) * (1.0 - metal)) * mix(mix(0.45, 1.0, core_), 1.0, max(metal, rd));
  // worn paint keeps its blacks against low sun; min() leaves hosts that already trim the tail as they were
  let worn = min(tail, mix(1.0, mix(0.1, 1.0, core_ * core_), smoothstep(0.25, 0.5, r) * (1.0 - metal)));
  fe *= sup;
  let occ = matSpecOcc(nv, s.ao, r) * specOcc * s.sky;
  var R = reflect(-v, n); var re = r; var spec = vec3f(0.0);
  let ms = 1.0 + metal * s.f0 * (1.2 * r * r);
  if (s.aniso > 0.0) {
    let t = normalize(s.tang - n * dot(n, s.tang) + vec3f(1e-5, 2e-5, 3e-5)); let b = cross(n, t);
    let a = max(r * r, 0.01); let k = s.aniso; let at = max(a * (1.0 - 0.6 * k), 0.012); let ab = min(a * (1.0 + 2.2 * k), 1.0);
    let at2 = cross(cross(b, v), b); let bn = normalize(mix(n, at2, k * 0.7)); R = reflect(-v, bn); re = mix(r, sqrt(ab), 0.6);
    if (sv > 0.0) { let vh = max(dot(v, normalize(v + l)), 0.0); spec = matAniso(n, t, v, l, at, ab) * (s.f0 + (1.0 - s.f0) * pow(1.0 - vh, 5.0)) * E * sv; }
  } else if (sv > 0.0 && nl > 0.0) { spec = ggxSpec(n, v, l, r, s.f0) * E * sv * sup * worn * mix(0.6, 1.0, s.ao); }
  let hz0 = saturate(1.0 + 1.3 * dot(R, gn)); let hz = hz0 * hz0 * occ;
  var fc = 0.0; var cs = vec3f(0.0); var cn = n; var cr = s.coatR;
  if (s.coat > 0.0) {
    cn = normalize(mix(n, gn, 0.6)); let cv = max(dot(cn, v), 1e-3); cr = clamp(s.coatR, 0.06, 1.0);
    fc = envBRDF(vec3f(0.04), cr, cv).x * s.coat;
    if (sv > 0.0) { cs = ggxSpec(cn, v, l, max(cr, 0.1), vec3f(0.04)) * E * sv * s.coat; cs = cs / (1.0 + cs / 30.0); let nhc = max(dot(cn, h_), 0.0); let ca = max(cr * cr * cr * cr, 1e-4); let cr_ = 1.0 / (1.0 + (1.0 - nhc * nhc) / max(nhc * nhc * ca * 0.5, 1e-5)); cs *= mix(1.0, mix(0.12, 1.0, cr_ * cr_), smoothstep(0.16, 0.28, cr)); }
  }
  // one environment lookup in the live path: broad lobes read the ambient, otherwise the sharper lobe leads
  var env = amb * 1.1; var cenv = env;
  let wb = matL(fe) * (1.0 - re * 0.8);
  if (MAT_REF) { env = envSpec(p, R, re); if (fc > 0.0) { cenv = envSpec(p, reflect(-v, cn), cr); } }
  else {
    let coatLead = fc > 0.0 && re > cr + 0.25 && wb < fc * 3.0;
    if (coatLead || re < 0.72 || metal > 0.0) {
      let e1 = envSpec(p, select(R, reflect(-v, cn), coatLead), select(min(re, mix(re, cr, s.coat)), cr, coatLead));
      if (coatLead) { cenv = e1; if (re < 0.5) { env = cenv; } }
      else { env = mix(e1, env, smoothstep(0.6, 0.72, re) * (1.0 - metal)); cenv = env; }
    }
  }
  c = (c * (1.0 - fe) + (fe * env * hz + spec) * ms) * (1.0 - fc) + fc * cenv * hz + cs;
  if (s.fuzz > 0.0) {
    let rim = pow(1.0 - nv, 3.0) * s.fuzz;
    c += (alb0 * 1.3 + 0.01) * rim * (E * sv * saturate(nlr + 0.4) * 0.6 + A * 0.8);
  }
  return c;
}
fn shadeSurf(s: Surf, p: vec3f, sun: f32, amb: vec3f) -> vec3f { return shadeSurfOcc(s, p, sun, amb, 1.0); }
// vehicles: offset shadow lookup against acne under raking sun
fn matVehicleLight(s: Surf, p: vec3f) -> vec3f {
  let l = frame.sunDir.xyz; let gl = dot(s.gn, l); var sun = 0.0;
  if (gl > -0.12 || s.trans.g > 0.0) { sun = sunVis(p + s.gn * (0.03 + 0.06 * (1.0 - saturate(gl * 2.0))), s.gn); }
  return shadeSurfOcc(s, p, sun, ambient(p, s.n), 1.0);
} //VEH
// whole lighting in one call for objects
fn matLight(s: Surf, p: vec3f) -> vec3f {
  let amb = ambient(p, s.n); var sun = 0.0;
  if (dot(s.gn, frame.sunDir.xyz) > -0.12 || s.wrap > 0.0 || s.trans.r + s.trans.g > 0.0) {
    let sn = select(s.gn, frame.sunDir.xyz, s.wrap > 0.0 || s.trans.g > 0.0); sun = sunVis(p, sn); }
  return shadeSurf(s, p, sun, amb);
}
// ... and for terrain
fn matLightG(s: Surf, p: vec3f) -> vec3f {
  return shadeSurf(s, p, groundSun(p, s.gn), groundAmbient(p, s.n, s.gn) * trainOcc(p, s.gn));
}
`;
export const withVehicleLight = (code) =>
  code.replace(
    'return shadeSurfOcc(s, p, sun, ambient(p, s.n), 1.0);\n} //VEH',
    `var g = 1.0; if (frame.tm.w < 0.5 && (s.rough <= 0.72 || s.f0.g >= 0.12)) { g = trainEnvGain(p, field(p + s.gn)); }
  return shadeSurfOcc(s, p, sun, trainAmb(p, s.n), g) + trainRim(p, s.n, normalize(frame.camPos.xyz - p), s.rough, s.ao * s.sky);\n}`,
  );
