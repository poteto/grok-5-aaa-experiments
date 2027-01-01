//
import { RAIL_C, RAIL_LEN } from '../../../parts/works/dims.js';
import { SLOT, GUT, APRON, SC, COLS, S0, L0, RSTRIP, TSTRIP, TLEN, RK, TK, GRAIN, IRON0, ICOL, IK } from './layout.js';
const f = (v) => (+v).toFixed(5);

export const COMMON = /* wgsl */ `
const RC = ${f(RAIL_C)}; const RL = ${f(RAIL_LEN)};
const S0 = ${f(S0)}; const L0 = ${f(L0)}; const RSTRIP = ${f(RSTRIP)}; const TSTRIP = ${f(TSTRIP)}; const TLEN = ${f(TLEN)}; const RK = ${f(RK)}; const TK = ${f(TK)}; const GRAIN = ${f(GRAIN)}; const IRON0 = ${f(IRON0)}; const ICOL = ${f(ICOL)}; const IK = ${f(IK)};
const SLOT = ${SLOT}; const GUT = ${GUT}; const APRON = ${APRON}; const SC = ${SC}; const COLS = ${COLS};

struct Job { o: vec4f, k: vec4f, sun: vec4f }; // o: u0, v0, texel, chart   k: slot, 0, 0, 0   sun: dir in chart (u, v, up)
struct GU { a: vec4f, b: vec4f, c: vec4f, d: vec4f };
@group(0) @binding(0) var<storage, read> jobs: array<Job>;
@group(0) @binding(1) var<storage, read_write> scr: array<vec4u>;
@group(0) @binding(2) var<uniform> gu: GU;
@group(0) @binding(3) var<storage, read> dat: array<vec4f>;
@group(0) @binding(4) var ctlT: texture_2d_array<f32>;
@group(0) @binding(5) var ctlS: sampler;

fn hu(x: u32) -> u32 { var v = x * 747796405u + 2891336453u; v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u; return (v >> 22u) ^ v; }
fn hc(c: vec2i, s: u32) -> u32 { return hu((bitcast<u32>(c.x) * 1597334677u) ^ hu(bitcast<u32>(c.y) * 3812015801u + s * 2654435761u)); }
fn r1(h: u32) -> f32 { return f32(h >> 8u) / 16777216.0; }
fn rn(h: u32, k: u32) -> f32 { return r1(hu(h + k * 0x9e3779b9u)); }
fn h1(i: f32, s: u32) -> f32 { return r1(hc(vec2i(i32(i), 17), s)); }
fn ss(a: f32, b: f32, x: f32) -> f32 { let t = saturate((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
fn vn(p: vec2f, s: u32) -> f32 {
  let i = vec2i(floor(p)); let q = fract(p); let u = q * q * (3.0 - 2.0 * q);
  return mix(mix(r1(hc(i, s)), r1(hc(i + vec2i(1, 0), s)), u.x), mix(r1(hc(i + vec2i(0, 1), s)), r1(hc(i + vec2i(1, 1), s)), u.x), u.y);
}
fn vn1(x: f32, s: u32) -> f32 { let i = floor(x); let q = x - i; return mix(h1(i, s), h1(i + 1.0, s), q * q * (3.0 - 2.0 * q)); }
fn fbm(p: vec2f, s: u32) -> f32 { return vn(p, s) * 0.55 + vn(p * 2.13 + 7.1, s + 1u) * 0.3 + vn(p * 4.37 + 3.3, s + 2u) * 0.15; }
// piecewise linear noise: kinks instead of waves
fn ln1(x: f32, s: u32) -> f32 { let i = floor(x); return mix(h1(i, s), h1(i + 1.0, s), x - i); }
// how much of a feature of size w survives at this texel
fn keep(w: f32, tx: f32) -> f32 { return ss(1.0, 3.0, w / tx); }
fn rot(p: vec2f, a: f32) -> vec2f { let c = cos(a); let s = sin(a); return vec2f(c * p.x - s * p.y, s * p.x + c * p.y); }
// coverage of a line of half width w at distance d
fn line(d: f32, w: f32, tx: f32) -> f32 { let e = max(w, tx * 0.6); return (1.0 - ss(e - tx * 0.5, e + tx * 0.5, abs(d))) * min(1.0, w / e); }

// tie slot: (s, l, yaw, hl), (hw, top, age, row of the old map + 1, signed by its flip)
fn tieA(i: i32) -> vec4f { return dat[i32(gu.a.w) + clamp(i, 0, i32(gu.a.z) - 1) * 2]; }
fn tieB(i: i32) -> vec4f { return dat[i32(gu.a.w) + clamp(i, 0, i32(gu.a.z) - 1) * 2 + 1]; }

// scattered straight strokes in lanes along x: (coverage, tone -1..1, along 0..1)
fn strokes(p: vec2f, cs: vec2f, w: f32, dens: f32, seed: u32, tx: f32) -> vec3f {
  let li = floor(p.y / cs.y); let off = h1(li, seed) * 7.0;
  let u = p.x / cs.x + off; let ci = floor(u);
  let A = unpack4x8unorm(hc(vec2i(i32(ci), i32(li)), seed + 1u));
  let B = unpack4x8unorm(hc(vec2i(i32(ci), i32(li)), seed + 2u));
  if (A.w > dens) { return vec3f(0.0); }
  let len = 0.3 + 0.7 * A.x; let t = (fract(u) - A.y * (1.0 - len)) / len;
  if (t <= 0.0 || t >= 1.0) { return vec3f(0.0); }
  let prof = sqrt(saturate(min(t, 1.0 - t) * 3.0));
  let cy = (li + 0.25 + 0.5 * A.z + (t - 0.5) * (B.x - 0.5) * 0.3) * cs.y;
  return vec3f(line(p.y - cy, w * (0.6 + 0.8 * B.y) * prof, tx), B.z * 2.0 - 1.0, t);
}
// c: colour multiplier, r: roughness shift, o: occlusion, s: sun visibility or metal loss
struct D { h: f32, c: vec3f, r: f32, o: f32, s: f32 };
struct Vor { e: f32, id: u32, r: vec2f };
fn vor(g: vec2f, seed: u32) -> Vor {
  let c = vec2i(floor(g)); var d1 = 9.0; var d2 = 9.0; var id = 0u; var rv = vec2f(0.0);
  for (var j = 0; j < 9; j++) {
    let cc = c + vec2i(j % 3 - 1, j / 3 - 1); let hh = hc(cc, seed);
    let r = (vec2f(cc) + unpack4x8unorm(hh).xy) - g; let d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = hh; rv = r; } else { d2 = min(d2, d); }
  }
  return Vor((sqrt(d2) - sqrt(d1)) * 0.5, id, rv);
}
`;

//
const STONE = /* wgsl */ `
fn oh(x: f32) -> f32 { var p = fract(x * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
// where the existing shader reads its stone maps (wear/shade.js)
fn oldUV(t: vec2f) -> vec3f {
  let cell = floor(t / vec2f(3.1, 1.7) + 0.12 * sin(t.yx * 9.0));
  let k = mix(0.55, 0.39, saturate(oh(cell.x * 5.3 + cell.y * 2.9) * 0.7 + (abs(cell.y + 0.5) - 0.5) * 0.3));
  return vec3f(t * k + vec2f(oh(cell.x * 1.7 + cell.y * 13.1), oh(cell.x * 3.1 + cell.y * 7.7)), k);
}
// flat facets: upper envelope of low pyramids, so every join is a clean crease. (height, id, distance to crease)
fn facet(p: vec2f, cs: f32, seed: u32) -> vec3f {
  let g = p / cs; let c = vec2i(floor(g)); var h = -9.0; var h2 = -9.0; var id = 0.0;
  for (var j = 0; j < 9; j++) {
    let cc = c + vec2i(j % 3 - 1, j / 3 - 1); let A = unpack4x8unorm(hc(cc, seed));
    let r = g - (vec2f(cc) + 0.15 + 0.7 * A.xy);
    let q = rot(r, A.z * 3.0);
    let e = A.w * 0.2 + dot(q, vec2f(0.3, 0.2)) - max(abs(q.x), abs(q.x) * 0.5 + abs(q.y) * 0.87) * 1.4;
    if (e > h) { h2 = h; h = e; id = A.w; } else { h2 = max(h2, e); }
  }
  return vec3f(h * cs, fract(id * 7.31), (h - h2) * cs);
}
fn detail(uv: vec2f, tx: f32, J: Job) -> D {
  let loose = J.o.w > 2.5;
  let p = select(vec2f(uv.x + S0, uv.y + L0), uv + 40.0, loose);
  var v = 1.0; var z = 0.0; var occ = 1.0; var k = 1.0; var r = 0.0;
  if (!loose) {
    let U = oldUV(p); let ml = max(0.0, log2(tx * U.z * 1024.0));
    let oa = textureSampleLevel(ctlT, ctlS, U.xy, 0, ml).rgb; let ob = textureSampleLevel(ctlT, ctlS, U.xy, 6, ml).rgb;
    k = ss(0.3, 0.6, oa.z);
    // each stone stands a little further from its neighbours, in loose groups
    let grp = vn(p * 2.6 + 11.0, 66u) - 0.5;
    v *= 1.0 + (grp * 0.5 + ((ob.z - 0.47) * 0.6 * k + (oa.z - 0.5) * 0.4) * keep(0.03, tx)) * gu.c.x;
    // chipped, paler arrises and deeper crevices, read from the curvature of the old stones
    let km = keep(0.012, tx);
    if (km > 0.0) {
      let e = 0.004 * U.z; let mc = max(ml, 0.5); var sum = 0.0;
      for (var i = 0; i < 4; i++) { let o = select(vec2f(e, 0.0), vec2f(0.0, e), i > 1) * select(1.0, -1.0, (i & 1) == 1); sum += textureSampleLevel(ctlT, ctlS, U.xy + o, 0, mc).z; }
      let curv = textureSampleLevel(ctlT, ctlS, U.xy, 0, mc).z - sum * 0.25;
      let rim = ss(0.02, 0.04, curv) * km; let crev = ss(0.02, 0.05, -curv) * km;
      v *= 1.0 + rim * 0.2 - crev * 0.18; occ -= crev * 0.1;
    }
  }
  let km = keep(0.012, tx) * k;
  if (km > 0.0) {
    let F = facet(p, 0.034, 3u);
    let rough = 0.5 + 0.7 * ss(0.35, 0.65, vn(p * 25.0, 19u));
    z += F.x * 0.3 * km * rough; v *= 1.0 + (F.y - 0.5) * 0.22 * km;
    // a hairline fracture along a few creases
    let ck = line(F.z, 0.0012, tx) * step(0.72, F.y) * km * keep(0.006, tx);
    v *= 1.0 - 0.45 * ck; z -= ck * 0.0012; occ -= ck * 0.3;
    let kf = keep(0.004, tx) * k;
    if (kf > 0.0) {
      let F2 = facet(p + 7.0, 0.012, 4u); z += F2.x * 0.25 * kf * rough;
      // crystal grain
      let kc = keep(0.002, tx) * k;
      let C = r1(hc(vec2i(floor(rot(p, 0.6) / 0.0016 + vn(p * 500.0, 5u))), 5u));
      v *= 1.0 + select((C - 0.5) * 0.3, select(-0.35, 0.4, C > 0.5), abs(C - 0.5) > 0.42) * kc;
      z += (C - 0.5) * 0.00025 * kc; r = (C - 0.5) * 0.15 * kc;
    }
  }
  return D(z, vec3f(max(v, 0.3) * select(gu.c.w, gu.d.w, loose)), r, saturate(occ), 1.0);
}
`;

//
const RAIL = /* wgsl */ `
// Laminated rust scale: warped cells, each a flake with its own lift; some have spalled off.
// returns (present, lip, tone, lift)
fn plates(p: vec2f, cs: vec2f, seed: u32, dens: f32, tx: f32) -> vec4f {
  let q = p / cs;
  var wq = vec2f(vn(q * 2.3, seed + 5u), vn(q * 2.3 + 9.0, seed + 6u)) * 0.9 - 0.45;
  let k2 = keep(cs.y * 0.15, tx);
  if (k2 > 0.0) { wq += (vec2f(vn(q * 7.0, seed + 7u), vn(q * 7.0 + 4.0, seed + 8u)) - 0.5) * 0.3 * k2; }
  let V = vor(q + wq, seed);
  let B = unpack4x8unorm(hu(V.id + 7u));
  let e = V.e * cs.y;
  let w = max(tx * 0.7, 0.0003);
  let gap = cs.y * (0.02 + 0.1 * B.y * B.y);
  let ins = step(B.x, dens) * ss(gap - w, gap + w, e);
  let lip = (1.0 - ss(gap, gap + max(cs.y * 0.08, tx), e)) * ins * step(0.0, dot(V.r, vec2f(0.3, 1.0)));
  let curl = dot(V.r, vec2f(B.z - 0.5, B.w - 0.5)) * 1.2;
  return vec4f(ins, lip * step(0.4, B.z), B.w, ins * saturate(0.3 + 0.5 * B.z + curl));
}
// one pit at most per cell
fn pits(p: vec2f, cs: f32, seed: u32, dens: f32) -> f32 {
  let g = p / cs; let A = unpack4x8unorm(hc(vec2i(floor(g)), seed));
  let d = length(fract(g) - 0.35 - 0.3 * A.xy) / (0.15 + 0.2 * A.z);
  return step(A.w, dens) * saturate(1.0 - d * d);
}
// Long sheets of mill scale in lanes along the rail: (tone -1..1, coverage, lit lower edge)
fn sheets(p: vec2f, cs: vec2f, seed: u32, dens: f32, tx: f32) -> vec3f {
  let li = floor(p.y / cs.y); let u = p.x / cs.x + h1(li, seed) * 5.0; let ci = floor(u);
  let A = unpack4x8unorm(hc(vec2i(i32(ci), i32(li)), seed + 1u));
  let len = 0.45 + 0.5 * A.x; let t = (fract(u) - A.y * (1.0 - len)) / len;
  let e = max(0.003, tx * 0.8);
  let ends = ss(0.0, 0.12 + tx / cs.x, t) * ss(0.0, 0.12 + tx / cs.x, 1.0 - t);
  let half = cs.y * (0.22 + 0.2 * A.z) * (0.55 + 0.45 * ends);
  let d = (fract(p.y / cs.y) - 0.5 + (A.y - 0.5) * 0.15) * cs.y;
  let cov = (1.0 - ss(half - e, half + e, abs(d))) * ends * step(A.w, dens);
  let tone = fract(A.x * 7.13 + A.z * 3.7);
  return vec3f(select(-1.0, 1.0, tone > 0.5) * (0.6 + 0.8 * abs(tone - 0.5)), cov, cov * ss(half - 2.0 * e - 0.004, half, d));
}
// Runs of alternating tone along the rail, 0.2-1 m long, with clean ends. Averages to zero.
fn runs(s: f32, len: f32, seed: u32) -> f32 {
  let u = s / len + (vn1(s / len * 0.37, seed) - 0.5) * 1.6; let i = floor(u);
  let sg = select(-1.0, 1.0, fract(i * 0.5) > 0.25);
  let a = sg * (0.4 + 0.6 * h1(i, seed + 1u)); let b = -sg * (0.4 + 0.6 * h1(i + 1.0, seed + 1u));
  return mix(a, b, ss(0.75, 1.0, fract(u)));
}
fn tint(w: f32) -> vec3f { return vec3f(1.0 + 0.22 * w, 1.0 - 0.02 * w, 1.0 - 0.25 * w); }

// s along the track, a along the profile from the crown
fn rail(s: f32, a: f32, strip: i32, tx: f32) -> D {
  let side = select(-1.0, 1.0, strip >= 2); let gauge = (strip & 1) == 0;
  let sd = u32(strip) * 101u; let rs = u32(strip / 2) * 57u;
  let q = (s - select(0.0, RL * 0.5, side > 0.0)) / RL; let along = fract(q) * RL; let jd = min(along, RL - along);
  let rseed = h1(floor(q), rs + 3u);
  let p = vec2f(s, a); let sa = select(a, -a, gauge);
  let zone = fbm(vec2f(s * 0.9, a * 3.0), sd + 200u);
  let zone2 = vn1(s * 0.45, rs + 201u);
  // distance from the nearest rail seat
  let ti = i32(floor(s / 0.56 + 0.5)) - i32(gu.b.x);
  let seat = min(abs(s - tieA(ti).x), 0.28);
  let mid = gu.d.y; let far = ss(0.0015, 0.005, tx);
  var val = 0.0; var warm = 0.0; var rgh = 0.0; var z = 0.0; var cav = 0.0; var loss = 0.0;

  // ---- rolled head
  if (a < 0.075) {
    let y = sa + (vn1(s * 1.3, rs + 5u) - 0.5) * 0.004;
    let st2 = vn(vec2f(s * 1.2, y * 260.0), rs + 7u) - 0.5;
    let k2 = keep(0.006, tx);
    var hv = st2 * 0.45 * k2; var hr = st2 * 0.5 * k2;
    // fine longitudinal lines: bundles of crisp dark and bright strokes
    if (tx < 0.006) {
      let bundle = 0.35 + 0.65 * ss(0.3, 0.7, vn(vec2f(s * 1.5, y * 60.0), rs + 90u));
      for (var i = 0; i < 3; i++) {
        let fi = f32(i);
        let S = strokes(vec2f(s, y) + fi * 3.1, vec2f(0.5 + 0.5 * fi, 0.003 + 0.0038 * fi), 0.0006 + 0.0005 * fi, (0.85 - 0.1 * fi) * bundle, rs + 91u + u32(i) * 3u, tx);
        let g = S.x * select(-0.9 + 0.15 * fi, 0.45, S.y > 0.45);
        hv += g; hr -= g;
      }
      hv += 0.06 * k2;
    }
    // broad polish lanes, 1-1.5 cm wide and up to 2 m long
    let lane = strokes(vec2f(s, y + 0.3), vec2f(1.8, 0.016), 0.006, 0.8, rs + 60u, tx);
    let lv = lane.x * select(-1.0, 1.0, lane.y > 0.0);
    // stretches of short-pitch corrugation: dull troughs 10-14 cm apart
    let run = ss(0.55, 0.65, vn1(s * 0.8, rs + 11u));
    let wave = sin(s * 6.2832 / (0.1 + 0.04 * rseed) + vn1(s * 2.0, rs + 10u) * 4.0);
    let corr = ss(0.2, 0.8, wave) * run * keep(0.03, tx);
    // broad runs of duller and brighter polish, 0.3-1 m, long enough to hold through motion blur
    let pol = runs(s, 0.75, rs + 25u);
    let m = (lv * 0.3 - corr * 0.35 * (1.0 - 0.5 * far) + 0.06 + pol * mix(0.5, 0.6, far)) * mid * mix(0.4, 1.0, far);
    hv += m; hr -= m * 1.5;
    cav = saturate(corr * 0.4 - (pol + 0.1) * 1.1) * far * min(mid, 1.0);
    // head checks on the gauge corner, in clusters
    if (gauge && a > 0.012 && a < 0.046) {
      let cl = ss(0.45, 0.6, vn1(s * 1.1, rs + 15u) + (rseed - 0.5) * 0.3) * ss(0.012, 0.02, a) * (1.0 - ss(0.036, 0.046, a));
      let pitch = 0.0055; let u = (s + (a - 0.028) * 1.3) / pitch;
      let A = unpack4x8unorm(hc(vec2i(i32(floor(u)), 1), rs + 16u));
      let hl = 0.004 + 0.007 * A.y;
      let cr = line((fract(u) - 0.3 - 0.4 * A.z) * pitch * 0.6, 0.0006, tx) * (1.0 - ss(hl * 0.6, hl, abs(a - 0.024 - 0.008 * A.x))) * step(0.2, A.w);
      let c2 = mix(0.12, cr, keep(0.004, tx)) * cl;
      hv -= c2 * 1.6; hr += c2; loss = c2 * 0.8; z -= c2 * 0.0004;
    }
    // the running band widens and narrows as the wheelset hunts
    let ea = 0.0405 + (sin(s * 1.3 + rseed * 6.0) * 0.6 + (vn1(s * 6.0, sd + 18u) - 0.5) * 1.2 + st2 * 0.5) * 0.009;
    let creep = (ss(ea - 0.004, ea + 0.002, a) - ss(0.0365, 0.0425, a)) * (1.0 - ss(0.05, 0.06, a));
    loss = saturate(loss + max(creep, 0.0) * 0.8); hv += max(-creep, 0.0) * 0.5;
    let hw = 1.0 - ss(0.05, 0.07, a);
    val = hv * hw; rgh = hr * hw; loss *= hw;
  }
  // ---- rust scale on head side, web and foot
  if (a > 0.03) {
    let w = ss(0.03, 0.045, a);
    let foot = ss(0.138, 0.15, a);
    let heavy = saturate(0.25 + (zone - 0.5) * 2.2 + (rseed - 0.5) * 0.5 + (1.0 - ss(0.3, 1.5, jd)) * 0.3 + foot * 0.15);
    // broad blooms of fresh and old oxide, 10-60 cm
    let bloom = ss(0.47, 0.58, fbm(vec2f(s * 3.0, a * 9.0), sd + 20u) + (zone2 - 0.5) * 0.3);
    var v = (bloom - 0.45) * 0.45 - 0.02; var wm = (bloom - 0.4) * 0.8; var r = (bloom - 0.4) * 0.3;
    var zz = 0.0; var cv = 0.0;
    // broad runs of rust tone, 0.3-1 m, crossing the whole section
    let rt = runs(s + a * 2.0 + (zone - 0.5) * 0.25, 0.65, sd + 80u) * 0.9 + runs(s + 3.0 + a, 0.3, sd + 83u) * 0.4;
    let gr0 = mid * mix(0.15, 1.0, far);
    v += rt * 0.95 * gr0 + 0.2 * gr0; wm += rt * 0.6 * gr0; r += rt * 0.6 * gr0;
    cv = max(-rt, 0.0) * 0.75 * gr0;
    // long sheets of scale, 10-50 cm, gathered in stretches with calmer rail between: these read from afar
    let gather = 0.35 + 0.6 * ss(0.35, 0.65, vn1(s * 0.9, sd + 70u));
    let gm = mid * mix(0.35, 0.7, far) * keep(0.02, tx);
    for (var i = 0; i < 2; i++) {
      let S = sheets(p + vec2f(0.0, (zone - 0.5) * 0.03) + vec2f(f32(i) * 7.0, f32(i) * 0.011), select(vec2f(0.4, 0.04), vec2f(0.16, 0.028), i == 1), sd + 72u + u32(i) * 4u, gather, tx);
      let k = S.x * S.y * gm * select(0.8, 0.6, i == 1);
      v += k + S.z * 0.25 * gm; wm -= k * 0.4; r -= k * 0.5; zz += S.y * 0.0006 * gm;
      cv = max(cv, max(-k, 0.0) * 0.7);
    }
    // layers of scale, the largest 10-20 cm
    for (var i = 0; i < 3; i++) {
      var cs = vec2f(0.18, 0.045); var dens = 0.55; var amp = mid * mix(0.5, 0.9, far); var kk = keep(0.03, tx);
      if (i == 1) { cs = vec2f(0.045, 0.016); dens = 0.3 + 0.6 * heavy; amp = 1.0; kk = keep(0.012, tx); }
      if (i == 2) { cs = vec2f(0.014, 0.007); dens = 0.5; amp = 0.7; kk = keep(0.006, tx) * ss(0.2, 0.6, heavy + 0.2); }
      if (kk <= 0.0) { continue; }
      let P = plates(p + f32(i) * 1.3, cs, sd + 30u + u32(i) * 10u, dens, tx);
      let g = kk * amp;
      // where a plate has fallen away fresh oxide shows; plates that remain are darker with a pale lifted lip
      v += ((P.z - 0.5) * 0.6 * P.x - 0.22 * (P.x - dens * 0.85) + P.y * 0.35) * g;
      wm += ((0.5 - P.z) * 0.7 * P.x + (dens * 0.85 - P.x) * 0.6) * min(g, 0.8);
      zz += (P.w * 0.0012 + P.y * 0.0005) * g * min(1.0, cs.y / 0.016 + 0.2);
      r += P.x * (P.z - 0.6) * 0.5 * g;
      if (i == 0) { cv = max(cv, ss(0.6, 0.1, P.z) * P.x * 0.5 * far * min(mid, 1.0)); }
      if (i == 1) { cv = max(cv, (1.0 - P.x) * 0.25 * heavy * kk); }
    }
    let kq = keep(0.003, tx);
    if (kq > 0.0) {
      let pc = ss(0.5, 0.75, vn(p * vec2f(25.0, 60.0), sd + 52u));
      let pt = pits(p * vec2f(0.7, 1.0), 0.003, sd + 50u, 0.6 * pc * (0.3 + heavy)) * kq;
      let gr = (vn(p * 900.0, sd + 51u) - 0.5) * keep(0.0012, tx);
      zz += gr * 0.0004 - pt * 0.0006; v += gr * 0.5 - pt * 0.3; cv = max(cv, pt * 0.6);
    }
    // the rolled section: shade in the upper fillet, a lighter rolled line down the web, a crease at the lower fillet, a worn foot edge
    let e = max(0.004, tx);
    let fil = ss(0.058, 0.074, a) * (1.0 - ss(0.088 - e, 0.088 + e, a));
    let rib = 1.0 - ss(0.007, 0.007 + e, abs(a - 0.112));
    let crease = 1.0 - ss(0.003, 0.003 + e, abs(a - 0.142));
    let lipF = ss(0.186 - e, 0.186 + e, a);
    let sec = -0.45 * fil + 0.3 * rib - 0.35 * crease + 0.35 * lipF + 0.12 * foot + 0.04;
    // over each seat the foot is rubbed by the plate; between seats the span sags into a slightly darker tone
    let onSeat = (1.0 - ss(0.09, 0.13, seat)) * ss(0.12, 0.16, a);
    let span = ss(0.1, 0.28, seat) * ss(0.08, 0.14, a);
    let g = mid * mix(0.5, 1.6, far);
    cv = max(cv, (fil * 0.5 + crease * 0.4) * far * min(mid, 1.0));
    v += (sec + (onSeat * 0.45 - span * 0.3)) * g;
    wm -= (onSeat * 0.5 + rib * 0.2 + lipF * 0.4) * min(g, 1.0);
    zz += (rib * 0.0012 - crease * 0.001) * g;
    val = mix(val, v, w); warm = (wm - 0.12) * 0.7 * w; rgh = mix(rgh, r, w); z += zz * w; cav = mix(cav, cv, w);
  }
  let headw = 1.0 - ss(0.045, 0.06, a);
  let c = max(0.3, 1.0 + val * mix(0.75, 0.9, headw)) * tint(warm) * (1.0 - 0.55 * loss * headw) * mix(gu.c.y * mix(0.96, 1.06, far), gu.b.y * mix(1.0, 1.12, far), headw);
  return D(z * 1.5, c, rgh * 0.16 + loss * 0.2 * headw, 1.0 - cav * 0.8, 1.0 - cav * mix(0.5, 0.8, headw * far));
}

// Tie plate, in plate coordinates: x across from the rail centre, y along the rail. Each variant wears differently.
fn iron(q: vec2f, k: f32, tx: f32) -> D {
  let K = unpack4x8unorm(hu(u32(k) * 977u + 13u)); let sd = 200u + u32(k) * 40u;
  let p = vec2f(q.x, q.y * 0.7) + k * 3.7;
  // scale gathers in one or two patches; the rest of the plate stays smooth rolled steel
  let zone = ss(0.42, 0.62, vn(p * 16.0, sd) + (K.x - 0.5) * 0.3);
  let dens = 0.2 + 0.6 * zone;
  let A = plates(p, vec2f(0.016 + 0.01 * K.y), sd + 10u, dens, tx);
  var v = 1.0 + (A.z - 0.5) * 0.24 * A.x - 0.2 * (A.x - 0.42) + A.y * 0.2;
  var warm = (0.42 - A.x) * 0.6 + (zone - 0.5) * 0.4;
  var z = A.w * 0.0007 + A.y * 0.00025;
  // rolling lines along the plate
  let roll = vn(vec2f(q.x * 400.0, q.y * 12.0), sd + 1u) - 0.5;
  v += roll * 0.12; z += roll * 0.0002;
  let pit = pits(q, 0.008, sd + 2u, 0.15 * zone);
  v -= pit * 0.18; z -= pit * 0.0004;
  // a few maul marks near the spike
  let near = 1.0 - ss(0.02, 0.06, length(q - vec2f(0.09, select(0.05, -0.05, K.z > 0.5))));
  let sc = strokes(rot(q, K.w * 3.0), vec2f(0.035, 0.007), 0.0006, 0.5 * near, sd + 3u, tx).x;
  v += sc * 0.35; z -= sc * 0.0004; warm -= sc * 0.8;
  // worn edges and shoulder
  let n = (vn(p * 120.0, sd + 6u) - 0.5) * 0.004;
  let edge = 1.0 - ss(0.001, 0.006, min(0.148 - q.x, 0.093 - abs(q.y)) + n * 0.5);
  let sh = 1.0 - ss(0.004, 0.009, abs(q.x - 0.072) + n);
  let worn = max(edge, sh) * ss(0.25, 0.45, vn(p * 40.0, sd + 7u) + 0.1);
  v = mix(v, 1.25, worn * 0.6); warm = mix(warm, -0.8, worn * 0.8); z *= 1.0 - 0.7 * worn;
  return D(z, v * tint(warm * 0.9) * gu.b.z, -0.25 * worn - 0.15 * sc + 0.05 * zone, 1.0 - 0.15 * pit, 1.0 - 0.1 * pit);
}
// Spike heads: e.x toward the rail, e.y across the head.
fn spike(e: vec2f, k: f32, tx: f32) -> D {
  let q = e + vec2f(k * 0.37, k * 0.21);
  let A = plates(q, vec2f(0.008), 300u, 0.5, tx);
  var v = 1.0 + (A.z - 0.5) * 0.3 * A.x - 0.2 * (A.x - 0.42) + A.y * 0.2;
  var z = A.w * 0.0006 + A.y * 0.0002; var warm = (0.42 - A.x) * 0.7;
  let n = (vn(q * 300.0, 330u) - 0.5) * 0.003;
  let V = vor(q / 0.009, 331u); let t = r1(hu(V.id));
  let crown = 1.0 - ss(0.005, 0.009, length((e - vec2f(0.002, 0.0)) * vec2f(0.9, 1.1)) + n);
  let dent = saturate(length(V.r) / 0.55);
  let rim = 1.0 - ss(0.0005, 0.0025, min(0.014 - abs(e.y), min(0.024 - e.x, e.x + 0.013)) + n * 0.5);
  let worn = max(crown, rim * 0.7);
  v = mix(v, 1.1 + (t - 0.5) * 0.3 + (dent - 0.5) * 0.25, worn * 0.8);
  warm = mix(warm, -0.7, worn); z = mix(z, dent * dent * 0.0006 + (t - 0.5) * 0.0003, worn);
  return D(z, v * tint(warm) * gu.b.z, -0.25 * worn + 0.1 * (1.0 - A.x), 1.0, 1.0);
}
fn detail(uv: vec2f, tx: f32, J: Job) -> D {
  if (J.o.w > 2.5) {
    if (uv.x > IRON0) { let k = clamp(floor((uv.x - IRON0) / ICOL), 0.0, 3.0); return iron(vec2f((uv.x - IRON0 - k * ICOL) / IK + 0.06, (uv.y - 0.084) / IK), k, tx / IK); }
    let k = clamp(floor(uv.y / 0.056), 0.0, 3.0); return spike(uv - vec2f(GRAIN + 0.0225, (k + 0.5) * 0.056), k, tx);
  }
  let k = clamp(i32(floor(uv.y / RSTRIP)), 0, 3);
  return rail(uv.x / RK + S0, clamp(uv.y - f32(k) * RSTRIP, 0.0, 0.205), k, tx * 1.4);
}
`;

//
const TIE = /* wgsl */ `
// x across the track, y along it, from the tie's centre
fn tie(x: f32, y: f32, ti: i32, tx: f32) -> D {
  let A = tieA(ti); let B = tieB(ti);
  let hw = max(B.x, 0.08); let hl = max(A.w, 1.0); let age = B.z; let seed = u32(ti) * 131u + 7u;
  let R = unpack4x8unorm(hu(seed)); let R2 = unpack4x8unorm(hu(seed + 1u));
  let old = saturate(age);
  let sideF = ss(hw - 0.005, hw + 0.01, abs(y));
  let top = 1.0 - sideF;
  let p = vec2f(x, y);
  let endD = hl - abs(x - A.y);
  let seatD = abs(abs(x) - RC);
  var v = 0.0; var rust = 0.0; var grey = 0.0; var z = 0.0; var ck = 0.0;

  // the existing map of this tie, so new structure continues its grain
  let has = abs(B.w) > 0.5; let fz = select(1.0, sign(B.w), has); let row = abs(B.w) - 1.0;
  let ouv = vec2f(clamp(x + 1.4, 0.01, 3.19) / 3.2, (row + clamp((y * fz + 0.2) / 0.4, 0.03, 0.97)) / 8.0);
  var ol = 0.0; var olo = 0.0;
  if (has && top > 0.0) {
    let ml = max(0.0, log2(tx * 320.0));
    ol = textureSampleLevel(ctlT, ctlS, ouv + vec2f(0.0, (vn(vec2f(x * 20.0, y * 200.0), seed + 17u) - 0.5) * 0.0006), 1, max(ml, 0.7)).y;
    olo = textureSampleLevel(ctlT, ctlS, ouv, 1, 3.5).y;
  }
  let od = clamp((ol - olo) * 4.0, -1.0, 1.0) * top; // + on raised, paler grain of the old map

  // growth rings cut by the sawn face; mostly straight, following the old grain
  let warp = (vn(vec2f(x * 1.2, y * 6.0), seed + 2u) - 0.5) * 0.016 + (vn(vec2f(x * 6.0, y * 30.0), seed + 3u) - 0.5) * 0.002;
  let pithY = (R.x - 0.5) * 0.5;
  let pithZ = 0.03 + 0.08 * R.y + (x - (R.z - 0.5) * 2.0) * (0.01 + 0.03 * R2.y) + warp * 0.6;
  let rr = length(vec2f(y - pithY + warp, pithZ));
  let pitch = 0.0035 + 0.004 * R.w;
  let ph = rr / pitch + vn(vec2f(rr * 40.0, 0.5), seed + 4u) * 9.0 + vn(vec2f(rr * 120.0, x * 1.5), seed + 14u) * 2.0 + od * 0.3;
  let fr = fract(ph); let ringv = h1(floor(ph), seed + 5u);
  let kr = keep(pitch * 1.6, tx);
  let late = ss(0.3 + 0.45 * ringv, 0.85, fr) * (1.0 - ss(0.9, 1.0, fr));
  let ero = ss(0.25, 0.65, fbm(vec2f(x * 2.5, y * 14.0), seed + 15u) + od * 0.3);
  let brk = ss(0.25, 0.6, vn(vec2f(x * 9.0, floor(ph) * 3.7), seed + 18u));
  let relief = (0.85 + 0.3 * old) * (0.2 + 1.3 * ringv * ringv) * (0.4 + 0.8 * ero) * (0.35 + 0.65 * brk);
  z += (late - 0.3) * 0.0018 * relief * kr;
  v += ((late - 0.25) * select(0.6 + 0.1 * old, -0.6, old < 0.3) * (0.25 + 1.2 * ringv * ringv) * (0.5 + 0.7 * ero) * (0.45 + 0.55 * brk)) * kr;
  // groups of rings read from further off
  let grp = vn(vec2f(rr * 45.0, x * 0.8), seed + 6u) - 0.5;
  v += grp * 0.5; z += grp * 0.0025 * (0.7 + 0.3 * old);
  // raised bundles of grain, 8-14 mm, that hold up from a few metres
  let kb2 = keep(0.016, tx);
  let bph = rr / 0.011 + vn(vec2f(rr * 30.0, x * 0.7), seed + 130u) * 3.0;
  let bfr = fract(bph); let bv = h1(floor(bph), seed + 131u);
  let bon = ss(0.3, 0.6, vn(vec2f(x * 4.0, floor(bph) * 5.1), seed + 132u)) * step(0.35, bv) * kb2;
  let blate = ss(0.45, 0.8, bfr) * (1.0 - ss(0.85, 1.0, bfr));
  z += (blate - 0.3) * 0.0022 * bon; v += (blate - 0.3) * 0.5 * bon;
  // fibres and torn splinters
  let kf = keep(0.0012, tx);
  let fib = (vn(vec2f(x * 25.0, y * 1100.0), seed + 7u) - 0.5) * kf + (vn(vec2f(x * 9.0, y * 350.0), seed + 8u) - 0.5) * keep(0.004, tx);
  v += fib * 0.7; z += fib * 0.001;
  let fp = vec2f(x, y + warp * 0.5);
  let fzn = 0.8 + 0.5 * ero;
  let czn = 0.6 + 0.8 * ss(0.35, 0.65, vn(vec2f(x * 3.0, y * 10.0), seed + 120u) - od * 0.2);
  var fs = 0.0; var sc0 = 0.0; var lipc = 0.0;
  if (tx < 0.008) {
    for (var i = 0; i < 6; i++) {
      var cs = vec2f(0.12, 0.0025); var w = 0.0005; var dn = 0.6 * fzn; var o = vec2f(0.0); var k = 100u;
      switch i {
        case 1: { cs = vec2f(0.25, 0.006); w = 0.001; dn = 0.5 * fzn; o = vec2f(1.7); k = 104u; }
        case 2: { cs = vec2f(0.45, 0.014); w = 0.0022; dn = 0.5 * fzn; o = vec2f(4.1); k = 108u; }
        case 3: { cs = vec2f(0.14, 0.009); w = 0.0007; dn = (0.3 + 0.25 * old) * czn; o = vec2f(9.3); k = 112u; }
        case 4, 5: { cs = vec2f(0.3, 0.02); w = 0.0015; dn = (0.35 + 0.2 * old) * czn; o = vec2f(5.5, 5.5 + f32(i - 4) * 0.0035); k = 116u; }
        default: {}
      }
      let S = strokes(fp + o, cs, w, dn, seed + k, tx);
      if (i < 3) { fs += S.x * sign(S.y) * select(0.55, 0.4, i == 2); } else if (i < 5) { sc0 = max(sc0, S.x * select(1.0, 0.8, i == 3)); } else { lipc = S.x * (1.0 - sc0); }
    }
  }
  v += fs * 0.7; z += fs * 0.0012;
  // short surface checks with a pale torn lip
  ck = max(ck, sc0); z -= sc0 * 0.0025;
  v += lipc * 0.6 + 0.2 + 0.05 * (1.0 - old) + 0.04 * old; z += lipc * 0.001;
  // carry the old grain on: its furrows deepen and its ridges lift
  let ko = keep(0.008, tx);
  v += od * 0.22 * ko; z += od * 0.0018 * ko * (0.6 + 0.6 * old);
  // weathered patches along the tie, 0.2-0.8 m
  let pat = ss(0.35, 0.65, fbm(vec2f(x * 2.2, y * 5.0), seed + 16u)) - 0.5;
  v += pat * gu.d.z; grey += pat * 0.5;

  // cross-grain saw marks on sawn ties: shallow arcs in patches
  if (R2.x >= 0.55 || old < 0.3) {
    let su = (x + y * y * 1.2 + y * 0.15) / 0.009 + vn1(x * 8.0, seed + 140u) * 1.5;
    let sv = h1(floor(su), seed + 141u);
    let son = ss(0.4, 0.65, vn(vec2f(x * 3.0, y * 6.0), seed + 142u)) * keep(0.012, tx) * (1.0 - 0.6 * old);
    let saw = (fract(su) - 0.5) * (0.4 + sv) * son;
    z += saw * 0.0012; v += saw * 0.3;
  }
  // adze scallops on hewn ties
  if (R2.x < 0.55) {
    let per = 0.07 + 0.04 * R2.y;
    let u = (x + y * 0.5 + (vn1(y * 12.0, seed + 9u) - 0.5) * 0.03) / per;
    let ci = floor(u); let fu = fract(u); let s1 = h1(ci, seed + 12u);
    let sc = (fu - 0.5) * (fu - 0.5) * 4.0;
    let on = ss(0.3, 0.6, vn1(x * 2.0, seed + 13u)) * (0.4 + 0.6 * s1) * keep(0.03, tx);
    z += (sc - 0.33) * 0.004 * on; v += (sc - 0.33) * 0.22 * on;
  }

  // seasoning checks
  let nC = 0.55 + 0.45 * old;
  {
    let lane = 0.022; let li = i32(floor(y / lane));
    for (var j = -1; j <= 1; j++) {
      let L = li + j; let seg = 0.7; let off = h1(f32(L), seed + 20u) * seg;
      let si = floor((x + off) / seg);
      let C = unpack4x8unorm(hc(vec2i(i32(si), L), seed + 21u)); let C2 = unpack4x8unorm(hc(vec2i(i32(si), L), seed + 22u));
      if (C.w > nC * 0.85) { continue; }
      let len = 0.08 + 0.6 * C.x * C.x; let x0 = si * seg - off + C.y * (seg - len);
      let t = (x - x0) / len;
      if (t <= 0.0 || t >= 1.0) { continue; }
      let prof = pow(saturate(min(t * (1.5 + 3.0 * C2.y), (1.0 - t) * (1.2 + 2.5 * C2.z))), 0.8) * (0.7 + 0.5 * ln1(x * 18.0, seed + u32(L + 300)));
      let cy = (f32(L) + 0.5 + (C.z - 0.5) * 0.8) * lane + (ln1(x * 5.0, seed + u32(L + 100)) - 0.5) * 0.007 + (ln1(x * 45.0, seed + 23u + u32(L + 100)) - 0.5) * 0.0015 + (t - 0.5) * (C2.w - 0.5) * 0.012;
      let w = (0.0012 + 0.0045 * C2.x * C2.x * (0.7 + 0.8 * old) + 0.0006 * old) * prof;
      let d = y - cy;
      let c = line(d, w, tx);
      ck = max(ck, c);
      z -= (1.0 - ss(w * 0.5, w * 1.6 + tx, abs(d))) * min(w * 2.5, 0.01) * min(1.0, w * 2.0 / tx + 0.2);
      // weathered halo and lifted lip on one side
      let halo = 1.0 - ss(w, w + 0.008, abs(d));
      v -= halo * 0.25 * prof;
      z += halo * 0.0008 * sign(d) * prof * kr;
    }
    // the main heart check and end splits
    let my = (R2.z - 0.5) * hw * 0.9 + (ln1(x * 2.5, seed + 30u) - 0.5) * 0.02 + (ln1(x * 25.0, seed + 31u) - 0.5) * 0.003;
    let runm = ss(0.35, 0.6, vn1(x * 1.3 + 5.0, seed + 32u) + (1.0 - ss(0.0, 0.5, endD)) * 0.5) * ss(0.2, 0.6, old + (R2.w - 0.5) * 0.5);
    let mw = (0.0015 + 0.004 * old) * runm * (0.7 + 0.6 * ln1(x * 7.0, seed + 33u));
    if (mw > 0.0002) {
      let d = y - my;
      ck = max(ck, line(d, mw, tx));
      z -= (1.0 - ss(mw * 0.6, mw * 1.5 + tx, abs(d))) * 0.012 * runm;
      v -= (1.0 - ss(mw, mw + 0.01, abs(d))) * 0.25 * runm;
      // splinters bridging
      let spl = line(fract((x * 0.08 + d) / 0.006) * 0.006 - 0.003, 0.0007, tx) * step(0.6, vn1(x * 20.0, seed + 34u));
      ck -= spl * 0.7 * ck;
    }
  }
  // plate cutting: crushed fibres and rust bleeding out along the grain
  let pd = max(seatD - 0.15, abs(y) - 0.095);
  let near = 1.0 - ss(0.0, 0.025 + 0.03 * old, pd + (vn(p * 60.0, seed + 50u) - 0.5) * 0.02);
  if (near > 0.0 && top > 0.0) {
    let crush = vn(vec2f(x * 30.0 + vn(p * 50.0, 3u), y * 350.0), seed + 51u);
    let cw = near * (0.4 + 0.6 * old) * top;
    z -= cw * (0.004 + 0.003 * crush); v -= cw * 0.3 * (1.0 - crush);
    ck = max(ck, cw * ss(0.7, 0.8, crush) * 0.6 * keep(0.004, tx));
  }
  let bleed = vn(vec2f(x * 4.0, y * 160.0), seed + 52u) * 0.6 + vn(vec2f(x * 2.0, y * 40.0), seed + 53u) * 0.4;
  rust = (1.0 - ss(0.1, 0.2 + 0.3 * bleed, seatD + (bleed - 0.5) * 0.15)) * (0.35 + 0.65 * bleed) * (0.5 + 0.5 * old);
  // empty spike hole beside the plate
  let K = unpack4x8unorm(hu(seed + 60u + select(0u, 1u, x > 0.0)));
  if (top > 0.0 && old > 0.3 && K.x < 0.2 + 0.4 * old) {
    let d = vec2f(abs(x) - RC - select(-1.0, 1.0, K.w > 0.4) * (0.165 + 0.03 * K.y), y - (K.z - 0.5) * hw * 1.3);
    let hole = 1.0 - ss(0.007 - tx * 0.5, 0.008 + tx * 0.5, max(abs(d.x), abs(d.y)));
    ck = max(max(ck, hole * min(1.0, 0.016 / tx)), line(d.y, 0.0012 * (1.0 - ss(0.0, 0.12, abs(d.x))), tx)); z -= hole * 0.015;
    rust = max(rust, (1.0 - ss(0.008, 0.03, length(d * vec2f(0.5, 1.0)))) * 0.9);
  }
  // silvered high grain toward the ends
  grey += (ss(0.3, 1.2, abs(x)) * top * 0.75 - 0.3) * 0.8 + (late - 0.35) * 0.3 * old * kr;
  // worn, paler arrises
  grey += (1.0 - ss(0.0, 0.02, abs(abs(y) - hw))) * 0.3 * vn1(x * 8.0, seed + 90u);
  ck = saturate(ck);
  var c = vec3f(max(0.25, 1.0 + v * 0.8));
  c *= mix(vec3f(1.0), vec3f(1.14, 0.96, 0.86), saturate(rust) * 0.7);
  c *= mix(vec3f(1.0), vec3f(1.08, 1.14, 1.2), saturate(grey));
  c *= 1.0 + min(grey, 0.0) * 0.3;
  c *= (1.0 - 0.8 * ck) * gu.c.z * mix(1.0, 0.95, ss(0.003, 0.008, tx));
  var d: D; d.h = z * 1.4; d.c = c; d.r = 0.0; d.o = 1.0 - 0.5 * ck; d.s = 1.0 - 0.5 * ck;
  return d;
}
fn detail(uv: vec2f, tx: f32, J: Job) -> D {
  let ti = i32(floor(uv.y / TSTRIP));
  return tie((uv.x - TLEN * 0.5) / TK, uv.y - (f32(ti) + 0.5) * TSTRIP, ti, tx * 1.4);
}
`;

//
const MAIN = /* wgsl */ `
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u32(SC) || g.y >= u32(SC)) { return; }
  let J = jobs[g.z]; let tx = J.o.z;
  let uv = J.o.xy + (vec2f(g.xy) - f32(GUT + APRON) + 0.5) * tx;
  let n = select(1, 4, tx > select(0.003, 0.0007, J.o.w == 2.0)); let w = 1.0 / f32(n);
  var a: D;
  for (var i = 0; i < n; i++) {
    let o = select(vec2f(0.0), (vec2f(f32(i & 1), f32(i >> 1u)) - 0.5) * 0.5 * tx, n > 1);
    let d = detail(uv + o, tx, J);
    a.h += d.h * w; a.c += d.c * w; a.r += d.r * w; a.o += d.o * w; a.s += d.s * w;
  }
  scr[(g.z * u32(SC) + g.y) * u32(SC) + g.x] = vec4u(pack2x16float(vec2f(a.h * 100.0, a.r)), pack2x16float(a.c.xy), pack2x16float(vec2f(a.c.z, a.o)), pack2x16float(vec2f(a.s, 0.0)));
}`;
export const GEN = [STONE, RAIL, TIE].map((m) => COMMON + m + MAIN);
/*                     */
export const genOf = (j) => (j.ch < 3 ? j.ch : j.u < GRAIN - 1e-4 ? 0 : 1);

//
//
export const RESOLVE =
  COMMON +
  /* wgsl */ `
@group(0) @binding(6) var out0: texture_storage_2d_array<rgba8unorm, write>;
@group(0) @binding(7) var out1: texture_storage_2d_array<rgba8unorm, write>;
@group(0) @binding(8) var out2: texture_storage_2d_array<rgba8unorm, write>;
var<private> base: i32;
fn H(x: i32, y: i32) -> f32 { return unpack2x16float(scr[base + clamp(y, 0, SC - 1) * SC + clamp(x, 0, SC - 1)].x).x * 0.01; }
fn enc(s: vec2f) -> vec2f { let c = clamp(s / 2.0, vec2f(-1.0), vec2f(1.0)); return 0.5 + 0.5 * sign(c) * sqrt(abs(c)); }
struct O { a: vec4f, b: vec4f };
fn texel(px: i32, py: i32, tx: f32, ch: i32) -> O {
  let x = px + APRON; let y = py + APRON;
  let S = scr[base + y * SC + x];
  let p0 = unpack2x16float(S.x); let p1 = unpack2x16float(S.y); let p2 = unpack2x16float(S.z); let sh = unpack2x16float(S.w).x;
  let h = p0.x * 0.01; let kx = select(1.0, 0.5, ch == 1 || ch == 2);
  var sl = -vec2f((H(x + 1, y) - H(x - 1, y)) * kx, H(x, y + 1) - H(x, y - 1)) / (2.0 * tx);
  let reach = select(0.005, 0.012, ch == 2);
  let rp = clamp(reach / tx, 2.0, f32(APRON + 4));
  var occ = 0.0;
  for (var k = 0; k < 8; k++) {
    let an = f32(k) * 0.7854 + 0.39; let d = vec2f(cos(an), sin(an));
    let o1 = vec2i(round(d * rp)); let o2 = vec2i(round(d * rp * 0.45));
    occ += saturate(max((H(x + o1.x, y + o1.y) - h) / (rp * tx), (H(x + o2.x, y + o2.y) - h) / (rp * 0.45 * tx)));
  }
  occ /= 8.0;
  var o: O; let c = vec3f(p1, p2.x);
  var ao = p2.y * (1.0 - 0.6 * occ); var sv = sh;
  o.a = vec4f(c * 0.5, 0.0); ao = min(1.0, ao * array<f32, 4>(1.0, 1.08, 1.12, 1.15)[ch]);
  // hold the mean occlusion level across page sizes
  if (ch == 2) { ao = saturate(ao * (1.0 - 0.02 * clamp(log2(tx / 0.0005), 0.0, 5.0))); }
  if (ch == 0) { sl *= gu.d.x; ao = p2.y; }
  o.a = vec4f(saturate(o.a.rgb), saturate(p0.y + 0.5));
  o.b = vec4f(clamp(sl, vec2f(-2.0), vec2f(2.0)), saturate(ao), saturate(sv));
  return o;
}
fn pk(b: vec4f) -> vec4f { return vec4f(enc(b.xy), b.zw); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let J = jobs[g.z]; base = i32(g.z) * SC * SC;
  let tx = J.o.z; let ch = i32(J.o.w);
  let slot = i32(J.k.x); let so = vec2i(slot % COLS, slot / COLS) * SLOT;
  var A2 = vec4f(0.0); var B2 = vec4f(0.0);
  for (var q = 0; q < 4; q++) {
    let m1 = vec2i(g.xy) * 2 + vec2i(q & 1, q >> 1u);
    var A1 = vec4f(0.0); var B1 = vec4f(0.0);
    for (var k = 0; k < 4; k++) {
      let m0 = m1 * 2 + vec2i(k & 1, k >> 1u);
      let o = texel(m0.x, m0.y, tx, ch);
      textureStore(out0, so + m0, 0, o.a); textureStore(out0, so + m0, 1, pk(o.b));
      A1 += o.a * 0.25; B1 += o.b * 0.25;
    }
    textureStore(out1, so / 2 + m1, 0, A1); textureStore(out1, so / 2 + m1, 1, pk(B1));
    A2 += A1 * 0.25; B2 += B1 * 0.25;
  }
  textureStore(out2, so / 4 + vec2i(g.xy), 0, A2); textureStore(out2, so / 4 + vec2i(g.xy), 1, pk(B2));
}`;
