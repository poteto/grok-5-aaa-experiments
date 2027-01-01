const f = (x) => {
    const s = (+x).toFixed(5);
    return s;
  },
  v3 = (a) => `vec3f(${a.map(f).join(', ')})`;
export const MIPS = 6,
  NF = 4,
  HEAD = 8 + 8 + NF * 2 + 8;
export const roughOf = (m) => (m / (MIPS - 1)) ** 1.25 * 0.8;

export const FILTER = /* wgsl */ `
struct P { a: vec4f, b: vec4f }; //
@group(0) @binding(0) var<uniform> p: P;
@group(0) @binding(1) var src: texture_cube_array<f32>;
@group(0) @binding(2) var smp: sampler;
@vertex fn vq(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(q * 2.0 - 1.0, 0, 1); }
fn dirOf(f: i32, uv: vec2f) -> vec3f { let a = uv * 2.0 - 1.0;
  switch f { case 0: { return vec3f(1, -a.y, -a.x); } case 1: { return vec3f(-1, -a.y, a.x); } case 2: { return vec3f(a.x, 1, a.y); }
    case 3: { return vec3f(a.x, -1, -a.y); } case 4: { return vec3f(a.x, -a.y, 1); } default: { return vec3f(-a.x, -a.y, -1); } } }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let n = normalize(dirOf(i32(p.a.x), fc.xy / p.a.y)); let k = i32(p.a.w); let a = p.a.z;
  let c0 = textureSampleLevel(src, smp, n, k, p.b.z);
  if (a <= 0.0) { return c0; }
  let up = select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(n.y) > 0.95); let t = normalize(cross(up, n)); let b = cross(n, t);
  let N = i32(p.b.y); var acc = vec3f(0); var ws = 0.0; let a2 = a * a;
  let texel = 4.0 * 3.14159 / (6.0 * p.b.x * p.b.x);
  for (var i = 0; i < N; i++) {
    let u = (f32(i) + 0.5) / f32(N) * 0.97; let ph = f32(i) * 2.39996;
    let ct = sqrt((1.0 - u) / (1.0 + (a2 - 1.0) * u)); let st = sqrt(max(0.0, 1.0 - ct * ct));
    let h = t * (cos(ph) * st) + b * (sin(ph) * st) + n * ct; let l = 2.0 * ct * h - n; let nl = dot(n, l);
    if (nl > 0.0) { let d = ct * ct * (a2 - 1.0) + 1.0; let pdf = a2 / (3.14159 * d * d) * 0.25;
      let lod = max(0.0, 0.5 * log2(1.0 / (f32(N) * pdf) / texel) + 1.0);
      acc += textureSampleLevel(src, smp, l, k, lod).rgb * nl; ws += nl; } }
  return vec4f(acc / max(ws, 1e-4), c0.a);
}`;

export function common(H, B, smp) {
  const nl = Math.max(1, H.lights.length),
    nt = Math.max(1, H.lights.length + (H.far || []).length),
    np = H.probes.length,
    F = H.field,
    V = H.vis;
  const ext = (G) => G.n.map((x) => x * G.cell);
  return /* wgsl */ `
struct GrL { p: vec4f, I: vec4f, d: vec4f, x: vec4f, ax: vec4f }; //
struct GrU { q: vec4f, q2: vec4f, q3: vec4f, q4: vec4f, m: array<vec4f, 4>, pr: array<vec4f, 8>, fl: array<vec4f, ${NF * 2}>, k: array<vec4f, 8>, L: array<GrL, ${nt}> };
${B[0]} var<uniform> grU: GrU;
${B[1]} var grEnv: texture_cube_array<f32>;
${B[2]} var grField: texture_3d<f32>;
${B[3]} var grVisT: texture_3d<f32>;
const GR_PI = 3.14159265;
const GR_NL = ${H.lights.length};
const GR_NP = ${np};
const GR_FLO = ${v3(F.lo)};
const GR_FEXT = ${v3(ext(F))};
const GR_FC = ${f(F.cell)};
fn grDbg(e: vec3f, x: vec3f) -> vec3f { if (grU.q2.w > 1.5) { return x; } if (grU.q2.w > 0.5) { return e; } return e + x; }
fn grLod(r: f32) -> f32 { return pow(clamp(r / 0.8, 0.0, 1.0), 0.8) * ${f(MIPS - 1)}; }
fn grTap(k: i32, d: vec3f, r: f32) -> vec3f { return textureSampleLevel(grEnv, ${smp}, d, k, grLod(r)).rgb; }
fn grDist(k: i32, d: vec3f) -> f32 { return textureSampleLevel(grEnv, ${smp}, d, k, 0.0).a; }
//
fn grBRDF(f0: vec3f, r: f32, nv: f32) -> vec3f {
  let c0 = vec4f(-1.0, -0.0275, -0.572, 0.022); let c1 = vec4f(1.0, 0.0425, 1.04, -0.04); let q = r * c0 + c1;
  let a = min(q.x * q.x, exp2(-9.28 * nv)) * q.x + q.y; let ab = vec2f(-1.04, 1.04) * a + q.zw; return max(f0 * ab.x + ab.y, vec3f(0)); }
//
fn grDisc(b2: f32, r2: f32, t2: f32) -> f32 {
  let s = t2 + b2 - r2; let q = sqrt(s * s + 4.0 * b2 * r2);
  if (s > 0.0) { return 2.0 * b2 / (GR_PI * q * (q + s)); }
  return 0.5 * (q - s) / (q * GR_PI * max(r2, 1e-7)); }
//
fn grPar(k: i32, o: vec3f, d: vec3f, steps: i32) -> vec4f {
  let c = grU.pr[k].xyz; var t = max(grDist(k, d) - dot(o - c, d), 0.15);
  for (var i = 0; i < steps; i++) { let w = o + d * t - c; let l = length(w); let e = grDist(k, w / l) - l; t = clamp(t + e * 0.8, 0.1, 30.0); }
  return vec4f(normalize(o + d * t - c), t); }
fn grFUV(p: vec3f) -> vec3f { return (p - GR_FLO) / GR_FEXT; }
fn grInF(p: vec3f) -> bool { let q = grFUV(p); return all(q > vec3f(0)) && all(q < vec3f(1)); }
//
fn grFD(a: f32) -> f32 { return (a - 0.25) * 8.0 * GR_FC; }
fn grMarch(o: vec3f, d: vec3f, n0: vec3f, tmax: f32, steps: i32) -> f32 {
  var t = GR_FC * 0.5; let slope = max(dot(d, n0), 0.0); var free = false;
  let inv = 1.0 / select(d, vec3f(1e-5), abs(d) < vec3f(1e-5));
  let t3 = max((GR_FLO - o) * inv, (GR_FLO + GR_FEXT - o) * inv); let te = min(tmax, min(t3.x, min(t3.y, t3.z)));
  for (var i = 0; i < steps; i++) {
    if (t > te) { return -1.0; }
    let s = grFD(textureSampleLevel(grField, ${smp}, grFUV(o + d * t), 0.0).a);
    if (!free) { if (s > GR_FC * 0.9 || t * slope > GR_FC * 2.0) { free = true; } else if (t > GR_FC * 6.0) { return t; } t += GR_FC * 0.6; continue; }
    if (s < GR_FC * 0.35) { return t + max(s, 0.0); }
    t += max(s * 0.9, GR_FC * 0.4); }
  return -1.0; }
fn grVis(k: i32, p: vec3f) -> f32 {
  let q = clamp((p - ${v3(V.lo)}) / ${f(V.cell)}, vec3f(0.5), ${v3(V.n)} - 0.5);
  let c = textureSampleLevel(grVisT, ${smp}, vec3f(q.xy, q.z + f32((k / 4) * ${V.n[2]})) / ${v3([V.n[0], V.n[1], V.n[2] * Math.ceil(nl / 4)])}, 0.0);
  return c[k % 4]; }
struct GrHit { E: vec3f, w: vec2f, l: vec3f, dist: f32 };
//
var<private> grAn: vec4f;
//
var<private> grFr: vec2f;
//
fn grSpot(l: vec3f, rho: f32, n: vec3f, v: vec3f, a: vec2f) -> vec2f {
  let nl0 = dot(n, l); if (nl0 < -rho - a.x) { return vec2f(0); }
  let h = normalize(v + l); let nh = dot(n, h); if (nh <= 0.05) { return vec2f(0); }
  let vh = max(dot(v, h), 0.1); let j = 0.25 / vh; let r2 = rho * rho * j; let t2 = (1.0 - nh * nh) / (nh * nh); let a2 = a * a;
  let nl = clamp((nl0 + rho + a.x * 0.5) / (2.0 * rho + a.x), 0.0, 1.0);
  var w: vec2f;
  if (grAn.w > 0.01) {
    let T = normalize(grAn.xyz - n * dot(grAn.xyz, n) + 1e-6); let Bt = cross(n, T);
    let ax = min(1.0, a.x * (1.0 + 2.0 * grAn.w)); let ay = max(0.004, a.x * (1.0 - 0.7 * grAn.w));
    let x2 = ax * ax + 0.5 * r2; let y2 = ay * ay + 0.5 * r2;
    let th = dot(T, h) / nh; let bh = dot(Bt, h) / nh; let q = 1.0 + th * th / x2 + bh * bh / y2;
    w = vec2f(1.0 / (GR_PI * sqrt(x2 * y2) * q * q), grDisc(a2.y, r2, t2));
  } else {
    if (t2 > r2 + 60.0 * max(a2.x, a2.y) + 0.002) { return vec2f(0); }
    w = vec2f(grDisc(a2.x, r2, t2), grDisc(a2.y, r2, t2)); }
  if (grFr.x + grFr.y > 0.0) { w *= select(vec2f(1), grFr + (1.0 - grFr) * pow(1.0 - min(vh, 1.0), 5.0), grFr > vec2f(0)); }
  return w * (j * nl); }
fn grCdf(x: f32, s: f32) -> f32 { return 0.5 * x / sqrt(x * x + s * s); }
fn grBox(q: vec2f, h: vec2f, s: vec2f) -> f32 { return (grCdf(h.x - q.x, s.x) - grCdf(-h.x - q.x, s.x)) * (grCdf(h.y - q.y, s.y) - grCdf(-h.y - q.y, s.y)); }
//
fn grFix(k: i32, p: vec3f, n: vec3f, v: vec3f, a: vec2f) -> GrHit {
  var o: GrHit; o.E = vec3f(0); o.w = vec2f(0);
  let L = grU.L[k]; var c = L.p.xyz;
  if (L.ax.w > 0.0) { c += L.ax.xyz * clamp(dot(p - c, L.ax.xyz), -L.ax.w, L.ax.w); }
  let dv = c - p; let d2 = max(dot(dv, dv), 1e-4); let dist = sqrt(d2); let l = dv / dist; o.l = l; o.dist = dist;
  var att = 1.0 / (d2 + L.p.w * L.p.w);
  let cs = -dot(l, L.d.xyz);
  if (L.ax.w < 0.0) { let x = clamp((cs - L.d.w) / max(L.x.x - L.d.w, 1e-4), 0.0, 1.0); att *= x * x * (3.0 - 2.0 * x); }
  else if (L.d.w > -1.5) { let x = clamp((cs - L.d.w) / max(L.x.x - L.d.w, 1e-4), 0.0, 1.0); att *= L.x.z + (1.0 - L.x.z) * x * x * (3.0 - 2.0 * x); } else if (L.d.w < -2.5) { att *= max(cs, 0.0); }
  if (att <= 0.0) { return o; }
  if (L.x.y > 0.0) { let x = d2 / (L.x.y * L.x.y); att /= 1.0 + x * x; }
  if (L.ax.w < 0.0) {
    //
    let r = reflect(-v, n); let ay = cross(L.d.xyz, L.ax.xyz); let dn = dot(r, L.d.xyz); let hh = dot(dv, L.d.xyz);
    if (hh > -1e-3) { return o; }
    let t = select(dist * 4.0, hh / min(dn, -0.05), dn < -0.05); let q3 = r * t - dv; let q = vec2f(dot(q3, L.ax.xyz), dot(q3, ay)); let D = max(t, 0.2);
    let hs = vec2f(L.I.w, -L.ax.w);
    var s = vec2f(2.0 * a.x);
    if (grAn.w > 0.01) { let al = abs(dot(normalize(grAn.xyz), L.ax.xyz)); let st = 2.0 * min(1.0, a.x * (1.0 + 2.0 * grAn.w)); let nr = 2.0 * max(0.004, a.x * (1.0 - 0.7 * grAn.w)); s = vec2f(mix(nr, st, al), mix(st, nr, al)); }
    let g = (1.0 + L.x.z * clamp(q.x / hs.x, -1.0, 1.0)) * smoothstep(-0.1, 0.15, dot(n, l)) * (d2 + L.p.w * L.p.w) / (4.0 * hs.x * hs.y);
    o.w = vec2f(grBox(q, hs, s * D + 1e-4), grBox(q, hs, vec2f(2.0 * a.y * D + 1e-4))) * g;
    if (grFr.x + grFr.y > 0.0) { let vh = clamp(dot(v, n), 0.0, 1.0); o.w *= select(vec2f(1), grFr + (1.0 - grFr) * pow(1.0 - vh, 5.0), grFr > vec2f(0)); }
  } else if (L.ax.w > 0.0) {
    //
    let r = reflect(-v, n); let m = L.p.xyz - p; let md = max(length(m), 0.2); let ext = L.ax.xyz * L.ax.w;
    let reachA = L.ax.w / md + 5.0 * max(a.x * (1.0 + 2.0 * grAn.w), a.y) + 0.15;
    if (dot(r, m / md) < 1.0 - 0.5 * reachA * reachA) { return o; }
    //
    let bb = dot(r, L.ax.xyz); let den = max(1.0 - bb * bb, 1e-3);
    let sc = clamp((bb * dot(r, m) - dot(L.ax.xyz, m)) / den, -L.ax.w, L.ax.w);
    let span = min(2.0 * L.ax.w, max(0.08, (5.0 * max(a.x * (1.0 + 2.0 * grAn.w), a.y) + 0.05) * md / sqrt(den)));
    let lo = max(-L.ax.w, sc - span); let hi = min(L.ax.w, sc + span); let gap = (hi - lo) / 5.0;
    let rho = sqrt(L.I.w * L.I.w + gap * gap * 0.16) / md;
    for (var i = 0; i < 5; i++) { o.w += grSpot(normalize(m + L.ax.xyz * (lo + gap * (f32(i) + 0.5))), rho, n, v, a); }
    o.w *= (hi - lo) / (10.0 * L.ax.w);
  } else { o.w = grSpot(l, L.I.w / dist, n, v, a); }
  o.E = L.I.rgb * att; return o; }
//
fn grFlame(o: vec3f, d: vec3f, tmax: f32, a: f32) -> vec3f {
  var c = vec3f(0); let n = i32(grU.q2.x);
  for (var i = 0; i < n; i++) { let A = grU.fl[i * 2]; let w = A.xyz - o; let t = dot(w, d);
    if (t < -A.w || t > tmax + A.w) { continue; }
    let tc = max(t, 0.0); let s = A.w * A.w + 2.0 * a * a * tc * tc; let e = w - d * tc; let e2 = dot(e * vec3f(1, 0.7, 1), e * vec3f(1, 0.7, 1));
    c += grU.fl[i * 2 + 1].rgb * (exp(-e2 / s) / (GR_PI * s)) * clamp(0.5 + t / (2.0 * A.w), 0.0, 1.0); }
  return c; }
`;
}

export function kitchen(H, B) {
  return (
    common(H, B, 'lin') +
    /* wgsl */ `
${B[4]} var grFoodT: texture_2d<f32>;
const GR_K = 2.6077;
const GR_CUP = vec3f(0.0, 0.03702, 0.36);
fn grFood(q: vec2f) -> vec4f { return textureSampleLevel(grFoodT, lin, q / ${f(H.food.h)} * 0.5 + 0.5, 0.0); }
//
fn grBowl(a: vec3f, d: vec3f) -> f32 {
  let A = -GR_K * dot(d.xz, d.xz); let B = d.y - 2.0 * GR_K * dot(a.xz, d.xz); let C = a.y - GR_K * dot(a.xz, a.xz);
  if (abs(A) < 1e-5) { if (abs(B) < 1e-5) { return -1.0; } let t = -C / B; let h = a + d * t; return select(-1.0, t, t > 0.002 && dot(h.xz, h.xz) < 0.0441); }
  let disc = B * B - 4.0 * A * C; if (disc < 0.0) { return -1.0; }
  let sq = sqrt(disc); let t0 = (-B + sq) / (2.0 * A); let t1 = (-B - sq) / (2.0 * A);
  let h0 = a + d * t0; if (t0 > 0.002 && dot(h0.xz, h0.xz) < 0.0441) { return t0; }
  let h1 = a + d * t1; if (t1 > 0.002 && dot(h1.xz, h1.xz) < 0.0441) { return t1; }
  return -1.0; }
//
fn grLadle(a: vec3f, d: vec3f) -> vec2f {
  var best = vec2f(1e3, 0.0);
  let w = a - GR_CUP; let b = dot(w, d); let c = dot(w, w) - 0.06402 * 0.06402; let disc = b * b - c;
  if (disc > 0.0) { let sq = sqrt(disc);
    let t0 = -b - sq; let t1 = -b + sq;
    if (t0 > 0.0015 && (a.y + d.y * t0) < 0.006) { best = vec2f(t0, 1.0); } else if (t1 > 0.0015 && (a.y + d.y * t1) < 0.006) { best = vec2f(t1, 1.0); } }
  //
  let p0 = vec3f(0.0, 0.0, -0.08); let ba = vec3f(0.0, 0.009, 0.39); let oa = a - p0;
  let bb = dot(ba, ba); let bd = dot(ba, d); let bo = dot(ba, oa); let den = max(bb - bd * bd, 1e-7);
  let s = clamp((bo - bd * dot(d, oa)) / den, 0.0, 1.0); let cc = p0 + ba * s; let t = dot(cc - a, d);
  let rad = select(0.0065, 0.013, s < 0.36);
  if (t > 0.004 && t < best.x && length(a + d * t - cc) < rad) { best = vec2f(t, 2.0); }
  return best; }
fn grLDir(d: vec3f) -> vec3f { return FR[6].xyz * d.x + FR[7].xyz * d.y + FR[8].xyz * d.z; }
fn grLOut(d: vec3f) -> vec3f { return vec3f(dot(FR[6].xyz, d), dot(FR[7].xyz, d), dot(FR[8].xyz, d)); }
//
fn grFoodHit(a: vec3f, d: vec3f, tmax: f32, n: i32) -> vec4f {
  let len = min(tmax, 0.24);
  for (var i = 0; i < n; i++) { let x = (f32(i) + 0.6) / f32(n); let t = 0.008 + len * x * x; let h = a + d * t; if (h.y > 0.14 && d.y > 0.0) { break; }
    if (abs(h.x) > 0.2 || abs(h.z) > 0.2) { break; }
    let F = grFood(h.xz); if (F.a > 0.01 && h.y < F.a - 0.006) { return vec4f(F.rgb * mix(0.12, 0.4, clamp(-d.y * 2.0 + 0.2, 0.0, 1.0)), t); } }
  return vec4f(0, 0, 0, -1); }
fn grKVis(p: vec3f) -> vec4f { return textureSampleLevel(grVisT, lin, (p - ${v3(H.kgrid.lo)}) / ${v3(H.kgrid.n.map((x) => x * H.kgrid.cell))}, 0.0); }
struct GrTwo { a: vec3f, b: vec3f };
//
//
var<private> grGV4: vec4f;
var<private> grGOpen: f32 = -1.0;
var<private> grGOn: bool;
fn grKFix(p: vec3f, n: vec3f, v: vec3f, a: vec2f, V4: vec4f, count: i32, occ: i32) -> GrTwo {
  var o: GrTwo; o.a = vec3f(0); o.b = vec3f(0);
  let q = toWok(p);
  for (var k = 0; k < min(count, GR_NL); k++) {
    var vis = grU.L[k].x.w; if (k < 4) { vis = V4[k]; }
    if (occ >= 0 && grGOn && k < 16) { let g = i32(grU.k[4 + k / 4][k % 4]); if (g >= 0) { vis = grGV4[g]; } }
    if (vis <= 0.01) { continue; }
    let F = grFix(k, p, n, v, a); if (max(F.w.x, F.w.y) * F.E.g < 0.0005 * select(1.0, 0.05, grFr.x + grFr.y > 0.0)) { continue; }
    if (k >= 4 && grBowl(q, dirWok(F.l)) > 0.0) { continue; }
    if (occ == 1 && grLadle(toLadle(p), grLDir(F.l)).y > 0.0) { vis *= 0.4; }
    o.a += F.E * (F.w.x * vis); o.b += F.E * (F.w.y * vis); }
  return o; }
fn grFar(o: vec3f, d: vec3f, r: f32) -> vec3f { return grTap(0, grPar(0, o, d, 2).xyz, r); }
//
fn grNear(o: vec3f, d: vec3f, r: f32, own: i32, lvl: i32) -> vec3f {
  let a = toWok(o); let dl = dirWok(d);
  var t = grBowl(a, dl); var kind = select(0, 1, t > 0.0); if (t < 0.0) { t = 1e3; }
  var col = vec3f(0); var n2 = vec3f(0, 1, 0); var f2 = vec3f(0);
  let la = toLadle(o); let ld = grLDir(d); let Lh = grLadle(la, ld);
  if (Lh.y > 0.0 && Lh.x < t && !(own == 1 && Lh.y > 1.5)) { t = Lh.x; kind = 2;
    let h = la + ld * t; var nn = normalize(h - GR_CUP); if (Lh.y > 1.5) { nn = normalize(vec3f(h.x, h.y - 0.006, 0.0) + 1e-5); } else if (dot(nn, ld) > 0.0) { nn = -nn; }
    n2 = grLOut(nn); col = grU.m[1].rgb; f2 = vec3f(0.36, 0.33, 0.3); }
  if (own != 2) { let F = grFoodHit(a, dl, t, 4 + lvl * 3); if (F.a > 0.0) { return F.rgb ; } }
  if (kind == 0) { return grFar(o, d, r); }
  if (kind == 1) { let h = a + dl * t; var nn = normalize(vec3f(-2.0 * GR_K * h.x, 1.0, -2.0 * GR_K * h.z)); if (dot(nn, dl) > 0.0) { nn = -nn; f2 = vec3f(0.05); col = grU.m[0].rgb * 0.3; } else { col = grU.m[0].rgb; f2 = grU.m[2].rgb; } n2 = fromWok(nn); }
  let p2 = o + d * t + n2 * 0.003; let d2 = reflect(d, n2);
  let fr = f2 + (1.0 - f2) * pow(1.0 - clamp(dot(n2, -d), 0.0, 1.0), 5.0) * 0.7;
  if (kind == 2 && grBowl(toWok(p2), dirWok(d2)) > 0.0) { return col + fr * (grU.m[0].rgb + grU.m[3].rgb * grU.m[2].rgb); }
  let a2 = max(r * r, 0.08);
  return col + fr * (grTap(0, d2, sqrt(a2)) + grKFix(p2, n2, -d, vec2f(a2), grKVis(p2 + n2 * 0.015), select(1, 4, lvl > 0), -1).a); }
`
  );
}

export const kitchenMain = (food, hard, relief) =>
  /* wgsl */ `
//
fn grMat(s0: S, i: VO, n0: vec3f) -> S {
  var s = s0; let k = grU.q3; let k1 = grU.k[1];
  ${relief ? 'let g0 = select(n0, hN0, hK > 0.0); let rub = hWear * hK; let dirt = hGrime * hK;' : 'let g0 = n0; let rub = 0.0; let dirt = 0.0;'}
  if (i.m == 10u && i.c.a < 0.5) {
    let uv = i.l.xz / 0.21 * 0.5 + 0.5; let W = textureSampleLevel(wearT, lin, uv, 0.0); let T = textureSampleLevel(wokT, lin, uv, 0.0);
    let rr = length(i.l.xz) / 0.21; let dr = i.l.xz / max(length(i.l.xz), 1e-4);
    let smear = N(vec3f(dr * 0.9 + 0.3, rr * 7.0)).r * 0.65 + N(vec3f(dr * 2.5, rr * 16.0 + 0.5)).a * 0.35;
    let crust = ss(0.3, 0.95, W.b) * k1.x;
    //
    let oily = ss(0.42, 0.62, smear * 0.8 + W.g * 0.3 + W.r * 0.15 + 0.15 * (1.0 - rr) - 0.03);
    let patchy = mix(0.7, oily, grU.m[0].w);
    //
    let bare = sat(T.b * 0.8 + rub * 0.6 + T.a * 0.5);
    let f0 = vec3f(1.0, 0.88, 0.76) * k.x * (grU.k[2].x + 1.0 * bare + 0.8 * patchy) * (1.0 - 0.7 * crust) * (1.0 - 0.3 * dirt);
    s.f0 = max(f0, s.f0 * 0.6);
    s.rough = mix(k.y + 0.06 * (1.0 - patchy), 0.5, crust);
    let film = sat((0.2 + 1.0 * patchy) * k.z) * (1.0 - 0.8 * crust) * (1.0 - ss(0.9, 1.02, rr));
    s.coat = film; s.crough = k.w + 0.05 * (1.0 - patchy);
    s.cn = normalize(mix(select(s.n, s.cn, dot(s.cn, s.cn) > 0.5), g0, grU.m[1].w)); s.n = normalize(mix(s.n, g0, grU.m[1].w * 0.7));
  } else if (i.m == 27u) {
    let clean = 1.0 - ss(0.5, 0.65, s.rough);
    s.f0 = mix(s.f0, min(s.f0 * grU.q4.x + vec3f(0.04, 0.036, 0.032) * s.metal, vec3f(0.6, 0.58, 0.56)), clean);
    s.rough = mix(s.rough, s.rough * grU.q4.y, clean);
    s.coat = max(s.coat, 0.7 * clean * select(0.0, 1.0, i.q.y > 0.5)); s.crough = clamp(s.crough, 0.1, 0.18);
    s.n = normalize(mix(s.n, g0, 0.3)); s.cn = normalize(mix(select(s.n, s.cn, dot(s.cn, s.cn) > 0.5), g0, 0.5));
  } else if (i.m == 28u || i.m == 11u) {
    s.f0 = min(s.f0 / max(u.k6.x, 0.4), vec3f(0.3)); s.rough = mix(s.rough, s.rough * 0.8, s.metal);
  } else if (i.m == 15u) {
    //
    let top = ss(-0.07, -0.02, i.w.y - u.burn.y) * sat(g0.y * 1.2 + 0.4) * step(length(i.w.xz - u.burn.xz), 0.24);
    let g = sat(top * (0.4 + ss(0.35, 0.65, N(i.w * 24.0).r + rub * 0.5 - dirt * 0.3)) * grU.m[2].w);
    s.f0 = mix(s.f0, vec3f(0.4, 0.37, 0.34), g); s.rough = mix(s.rough, 0.3, g); s.coat = max(s.coat, 0.6 * g); s.crough = 0.2;
  } else if (i.m == 14u) { s.f0 = min(s.f0 / max(u.k6.z, 0.5), vec3f(0.7)); s.coat = min(1.0, s.coat / max(u.k6.z, 0.5)); }
  else if (i.m == 13u || i.m == 12u) { s.f0 = min(s.f0 / max(u.k6.y, 0.4), vec3f(0.8)); s.rough *= 0.8; }
  return s;
}

fn grKitchen(i: VO, s: S, n0: vec3f, v: vec3f, n: vec3f, cn: vec3f, kv: f32) -> vec3f {
  let lvl = i32(grU.q.x + 0.5);
  ${food && !hard ? 'let isFood = true;' : hard && !food ? 'let isFood = false;' : 'let isFood = i.m < 8u || i.m >= 40u;'}
  if (grU.q.z > 0.0) { //
    let r = grU.q.z; let d = reflect(-v, n0); let o = i.w + n0 * 0.002;
    return grDbg(grNear(o, d, r, select(0, 1, i.m == 27u), min(lvl, 1)), grKFix(o, n0, v, vec2f(r * r), grKVis(o + n0 * 0.012), GR_NL, select(0, 1, lvl > 0 && i.m != 27u)).a);
}
  if (grU.q2.w > 2.5) { if (grU.q2.w > 4.5) { return vec3f(grGOpen, grGV4.x, grKVis(i.w).x) * 0.3; } if (grU.q2.w > 3.5) { return vec3f(s.coat, s.crough, s.metal) * 0.3; } return vec3f(lum(s.f0) * 2.0, s.rough, kv * 10.0) * 0.3; }
  let o = i.w + n0 * 0.0025; let V4 = grKVis(o + n0 * 0.012);
  let coat = min(s.coat, 1.0);
  if (isFood) {
    let cr = max(s.crough, grU.q4.w); let ca = sqrt(cr * cr * cr * cr + kv * grU.k[1].y); let rc = sqrt(ca);
    let cnv = max(dot(cn, v), 0.02); var d = reflect(-v, cn);
    let q = toWok(o); let F = grFood(q.xz);
    //
    var open = select(1.0, mix(0.15, 1.0, ss(-0.025, 0.0, q.y - F.a)), F.a > 0.0);
    var openX = open;
    if (grGOpen >= 0.0) { open = mix(0.1, 1.0, sat(grGOpen * 2.4)); openX = 1.0; }
    var e: vec3f; let t = grBowl(q, dirWok(d));
    if (t > 0.0) { e = grU.m[0].rgb + grU.m[2].rgb * grU.m[3].rgb; } else { e = grTap(0, d, rc); }
    let fc = sat(coat * grU.q4.z);
    let w = grBRDF(vec3f(0.04), rc, cnv) * fc;
    let wb = grBRDF(s.f0, s.rough, max(dot(n, v), 0.02)) * (1.0 - coat * 0.5) * 0.5;
    var c = e * w * open ;
    if (t <= 0.0 || grGOpen >= 0.0) { grFr = vec2f(0.04); let X = grKFix(o, cn, v, vec2f(ca, ca * 2.5 + 0.03), V4, select(8, GR_NL, lvl >= 1), 0); grFr = vec2f(0); c = select(c, vec3f(0), grU.q2.w > 1.5); if (grU.q2.w < 0.5 || grU.q2.w > 1.5) { c += mix(X.a, X.b, 0.1) * fc * openX ; } }
    c += grTap(0, n, 0.8) * wb * open ;
    if (grU.q2.x > 0.5) { c += grFlame(o, d, select(5.0, t, t > 0.0), ca + 0.05) * w * open; }
    return c;
}
  let own = select(0, 1, i.m == 27u);
  let kh = kv * grU.k[1].z; let a = sqrt(min(1.0, pow(max(s.rough, 0.05), 4.0) + kh)); let ca = sqrt(min(1.0, pow(max(s.crough, 0.04), 4.0) + kh));
  let r = sqrt(a); let rc = sqrt(ca);
  let nv = max(dot(n, v), 0.02); let cnv = max(dot(cn, v), 0.02);
  let wc = grBRDF(vec3f(0.04), rc, cnv) * coat;
  let wb = grBRDF(s.f0, r, nv) * (1.0 - wc.g);
  var d = reflect(-v, n); d = normalize(d + n0 * max(0.02 - dot(d, n0), 0.0));
  var dc = reflect(-v, cn); dc = normalize(dc + n0 * max(0.02 - dot(dc, n0), 0.0));
  let hero = i.m == 10u || i.m == 27u || i.m == 28u || i.m == 13u;
  let useC = coat > 0.02;
  //
  let lead = select(d, dc, useC && lum(wc) > lum(wb));
  let lr = select(r, rc, useC && lum(wc) > lum(wb));
  var e: vec3f; var ec: vec3f;
  if (hero && lvl >= 2) {
    let T = normalize(cross(lead, vec3f(0.31, 0.9, 0.3))); let Bt = cross(lead, T); let sp = select(a, ca, useC && lum(wc) > lum(wb)) * 0.9;
    e = vec3f(0); let nr = select(3, 5, lvl >= 3);
    for (var j = 0; j < nr; j++) { let an = f32(j) * 6.2832 / f32(nr) + 0.4; let dj = normalize(lead + (T * cos(an) + Bt * sin(an)) * sp); e += grNear(o, dj, lr * 0.85, own, 1); }
    e /= f32(nr);
  } else { e = grNear(o, lead, lr, own, select(0, 1, hero)); }
  ec = e;
  if (useC) {
    let q = toWok(o); let free = grBowl(q, dirWok(lead)) < 0.0;
    if (free) { let P = grPar(0, lead, dc, 1); let base = grTap(0, P.xyz, lr); let other = grTap(0, P.xyz, select(rc, r, lum(wc) > lum(wb)));
      let ratio = clamp((other + 0.002) / (base + 0.002), vec3f(0.2), vec3f(5.0));
      if (lum(wc) > lum(wb)) { e = e * ratio; } else { ec = ec * ratio; } } }
  let cnt = select(8, GR_NL, lvl >= 1 || hero);
  var X: GrTwo; var xb = wb; var xc = wc;
  if (useC && hero) { X.a = grKFix(o, n, v, vec2f(a, a), V4, cnt, 1 - own).a; grFr = vec2f(0.04); X.b = grKFix(o, cn, v, vec2f(ca, ca), V4, cnt, 1 - own).a; grFr = vec2f(0); xc = vec3f(coat); }
  else { grFr = vec2f(0, 0.04); X = grKFix(o, select(n, cn, useC && lum(wc) > lum(wb)), v, vec2f(a, ca), V4, cnt, 0); grFr = vec2f(0); xc = vec3f(coat); }
  if (grGOpen >= 0.0) { let ko = mix(0.3, 1.0, sat(grGOpen * 2.6)); e *= ko; ec *= ko; }
  if (grU.q2.w > 1.5) { e = vec3f(0); ec = e; } else if (grU.q2.w > 0.5) { X.a = vec3f(0); X.b = X.a; }
  var c = e * wb + X.a * xb;
  if (useC) { c += ec * wc + X.b * xc; }
  if (grU.q2.x > 0.5) { c += grFlame(o, lead, 5.0, max(select(a, ca, useC), 0.04)) * (wb + wc); }
  return c;
}
`.replace('grPar(0, lead, dc, 1)', 'grPar(0, o, lead, 1)');

export function stall(H, B) {
  const slots = H.lights
    .map((l, i) => (l.slot === 0 || l.slot === 1 ? `if (k == ${i}) { vis = sv[${l.slot}]; }` : ''))
    .join(' ');
  return (
    common(H, B, 'sClamp') +
    /* wgsl */ `
${B[4]} var grGV: texture_3d<f32>;
const GR_NF = ${(H.far || []).length};
fn grGVis(j: i32, p: vec3f) -> vec4f {
  let G = ${v3(H.gvis.n)}; let q = clamp((p - ${v3(H.gvis.lo)}) / ${f(H.gvis.cell)}, vec3f(0.5), G - 0.5);
  return textureSampleLevel(grGV, sClamp, vec3f(q.xy, q.z + f32(j * ${H.gvis.n[2]})) / vec3f(G.xy, G.z * ${f(Math.max(1, Math.ceil((H.far || []).length / 4)))}), 0.0); }
//
fn grPick(p: vec3f) -> vec3f {
  var b0 = 1; var b1 = 1; var d0 = 1e9; var d1 = 1e9;
  for (var k = 1; k < GR_NP; k++) { let w = (p - grU.pr[k].xyz) * vec3f(1.0, 2.2, 1.0); let d = dot(w, w);
    if (d < d0) { d1 = d0; b1 = b0; d0 = d; b0 = k; } else if (d < d1) { d1 = d; b1 = k; } }
  return vec3f(f32(b0), f32(b1), clamp((sqrt(d1) - sqrt(d0)) * 1.5 + 0.5, 0.5, 1.0)); }
fn grCheap(P: vec3f, o: vec3f, d: vec3f, r: f32) -> vec3f {
  let k0 = i32(P.x); let c0 = grTap(k0, grPar(k0, o, d, 1).xyz, r);
  if (P.z > 0.97) { return c0; }
  let k1 = i32(P.y); return mix(grTap(k1, grPar(k1, o, d, 1).xyz, r), c0, P.z); }
//
fn grSeen(h: vec3f, d: vec3f, r: f32, foot: f32, P: vec3f) -> vec3f {
  var acc = vec3f(0); var ws = 0.0;
  for (var j = 0; j < 3; j++) { let k = select(select(i32(P.y), i32(P.x), j == 0), 0, j == 2);
    let w = h - grU.pr[k].xyz; let l = max(length(w), 1e-3); let dn = w / l; let e = abs(grDist(k, dn) - l);
    let wt = exp(-e / (0.08 + 0.08 * l)) * (0.3 + 0.7 * clamp(dot(dn, d), 0.0, 1.0)) * select(1.0, 0.5, j == 2);
    if (wt > 0.02) { acc += grTap(k, dn, r) * wt; ws += wt; } }
  let lod = clamp(log2(max(foot / GR_FC, 1.0)), 0.0, 3.0);
  let c = textureSampleLevel(grField, sClamp, grFUV(h + d * GR_FC * 0.5), lod).rgb;
  return (acc + c * 0.15) / (ws + 0.15); }
fn grFull(P: vec3f, o: vec3f, d: vec3f, n0: vec3f, r: f32, a: f32) -> vec3f {
  if (!grInF(o)) { return grCheap(P, o, d, r); }
  let t = grMarch(o, d, n0, 12.0, 32);
  if (t < 0.0) { let k = i32(P.x); return grTap(k, grPar(k, o, d, 3).xyz, r); }
  let foot = 2.5 * a * t;
  //
  let h = o + d * t; let sc = sqrt(clamp(t / max(distance(h, grU.pr[i32(P.x)].xyz), 0.3), 0.15, 2.0));
  return grSeen(h, d, r * sc, foot, P); }
fn grSFix(p: vec3f, n: vec3f, n0: vec3f, v: vec3f, a: vec2f, sv: vec2f, count: i32, full: bool) -> array<vec3f, 2> {
  var o = array<vec3f, 2>(vec3f(0), vec3f(0));
  let pv = p + n0 * 0.12;
  for (var k = 0; k < min(count, GR_NL); k++) {
    var vis = -1.0; ${slots}
    if (vis < 0.0) { vis = grVis(k, pv); }
    if (vis <= 0.01) { continue; }
    let F = grFix(k, p, n, v, a); if (max(F.w.x, F.w.y) * (F.E.g + F.E.r) < 0.001) { continue; }
    o[0] += F.E * (F.w.x * vis); o[1] += F.E * (F.w.y * vis); }
  if (GR_NF > 0 && (p.y < 0.1 || min(a.x, a.y) < select(0.12, 0.2, full))) {
    var g4 = vec4f(0); let pg = p + n0 * 0.2; let nf = select(min(GR_NF, 12), GR_NF, full);
    for (var k = 0; k < nf; k++) { if (k % 4 == 0) { g4 = grGVis(k / 4, pg); } let vis = g4[k % 4]; if (vis <= 0.01) { continue; }
      let F = grFix(GR_NL + k, p, n, v, a); o[0] += F.E * (F.w.x * vis); o[1] += F.E * (F.w.y * vis); } }
  return o; }
//
fn grLive(p: vec3f, cf0: f32, coat: f32) -> f32 {
  if (cf0 > 0.03 || grU.k[4].x <= 0.0) { return 0.0; }
  return grU.k[4].x * smoothstep(0.2, 0.4, coat) * (1.0 - smoothstep(5.0, 6.5, distance(p, vec3f(-1.05, 1.0, -3.6)))); }
fn grStall(p: vec3f, n0: vec3f, n: vec3f, v: vec3f, f0: vec3f, a: f32, coat: f32, ca: f32, cf0: f32, sv: vec2f, occ0: f32, irr: f32) -> vec3f {
  let full = grU.q.y > 0.5; let P = grPick(p);
  //
  let loc = clamp(pow(max(irr, 1e-4) / (GR_PI * max(grU.pr[i32(P.x)].w, 0.01) * grU.k[0].x), grU.k[0].y), 0.08, 1.0);
  let occ = loc * mix(1.0, occ0, 0.5);
  var d = reflect(-v, n); d = normalize(d + n0 * max(0.02 - dot(d, n0), 0.0));
  let r = sqrt(a); let rc = sqrt(ca); let nv = max(dot(n, v), 0.02);
  if (grU.q.z > 0.0) { let rr = grU.q.z; let aa = rr * rr; let dd = reflect(-v, n0);
    var e: vec3f; if (full) { e = grFull(P, p, dd, n0, rr, aa); } else { e = grCheap(P, p, dd, rr); }
    let X0 = grSFix(p, n0, n0, v, vec2f(aa), sv, GR_NL, full); return grDbg(e * select(occ, mix(1.0, occ, grU.k[0].w), full), X0[0]); }
  let wc = grBRDF(vec3f(cf0), rc, nv) * coat;
  //
  let wb = grBRDF(f0, r, nv) * (1.0 - wc.g) * mix(1.0, grU.q4.x, smoothstep(0.45, 0.8, r) * (1.0 - smoothstep(0.06, 0.15, lum(f0))));
  let glossy = (lum(wb) > 0.08 && r < 0.6) || (coat > 0.1 && rc < 0.5);
  var e: vec3f; var ec: vec3f;
  let leadC = coat > 0.05 && (rc < r) && lum(wb) < 0.15;
  if (full && glossy) {
    let lr = select(r, rc, leadC); let la = lr * lr;
    if (grAn.w > 0.01 && !leadC) {
      let T = normalize(grAn.xyz - n * dot(grAn.xyz, n) + 1e-6); e = vec3f(0); let sp = min(0.6, la * (1.0 + 2.0 * grAn.w)) * 1.3;
      for (var j = 0; j < 4; j++) { let x = (f32(j) + fract(u.res.z * 0.618)) / 4.0 * 2.0 - 1.0; var dj = reflect(-v, normalize(n + T * (x * sp * 0.5))); dj = normalize(dj + n0 * max(0.02 - dot(dj, n0), 0.0));
        e += grFull(P, p, dj, n0, lr * 0.75, la * 0.56); }
      e *= 0.25;
    } else if (la > 0.004) {
      let T = normalize(cross(d, vec3f(0.31, 0.9, 0.3))); let Bt = cross(d, T); e = vec3f(0);
      let ph = 0.4 + u.res.z * 0.785;
      let nr = select(2, 4, u.res.w < 1.5); for (var j = 0; j < nr; j++) { let an = f32(j) * 6.2832 / f32(nr) + ph; var dj = normalize(d + (T * cos(an) + Bt * sin(an)) * la * 1.1); dj = normalize(dj + n0 * max(0.02 - dot(dj, n0), 0.0));
        e += grFull(P, p, dj, n0, lr * 0.8, la * 0.64); }
      e /= f32(nr);
    } else { e = grFull(P, p, d, n0, lr, la); }
    e *= mix(1.0, occ, grU.k[0].w); ec = e;
    if (coat > 0.01) { let k = i32(P.x); let dd = grPar(k, p, d, 1).xyz; let ratio = clamp((grTap(k, dd, select(rc, r, leadC)) + 0.002) / (grTap(k, dd, lr) + 0.002), vec3f(0.2), vec3f(5.0));
      if (leadC) { e *= ratio; } else { ec *= ratio; } }
  } else {
    let k = i32(P.x);
    if (glossy) { let dd = grPar(k, p, d, 1).xyz; e = grTap(k, dd, r) * occ; ec = e; if (coat > 0.01) { ec = grTap(k, dd, rc) * occ; } }
    else { e = grTap(k, d, max(r, 0.4)) * occ; ec = e; }
  }
  var X = array<vec3f, 2>(vec3f(0), vec3f(0));
  if (glossy || full || lum(wb) > 0.1) { X = grSFix(p, n, n0, v, vec2f(a, ca), sv, GR_NL, full); }
  else { X = grSFix(p, n, n0, v, vec2f(a, ca), sv, 2, false); }
  if (grU.q2.w > 2.5) { return vec3f(occ, lum(wb) * 2.0, coat) * 0.3; }
  //
  var env = e * wb + ec * wc;
  if (full) { env = e * wb + ec * wc * (1.0 - grLive(p, cf0, coat)); }
  return grDbg(env, X[0] * wb + X[1] * wc); }
`
  );
}
