//
import { SWARD } from './sward.js';
import { bayWGSL, bayBody } from './bay.js';
import { floorWGSL } from './floorshade.js';
const v3 = (c) => `vec3f(${c.map((v) => v.toFixed(3)).join(', ')})`;
export function landWGSL({ range, hook, grids, ref, forceOwn, clay, floor = true, cf = null }) {
  const H = grids.map((g) => g.half.toFixed(1)),
    CR = grids.map((g) => (g.clearRange * 2).toFixed(2));
  return /*wgsl*/ `
${range}
@group(1) @binding(4) var lMaps: texture_2d_array<f32>;
struct LVO { @builtin(position) pos: vec4f, @location(0) w: vec3f };
@vertex fn vs(@location(0) p: vec3f) -> LVO { return LVO(frame.viewProj * vec4f(p, 1.0), p); }
${hook}
// bedded rock on the nearest of eight vertical-ish frames, or the top plane
fn lRock(p: vec3f, n: vec3f, dx: vec3f, dy: vec3f, sc: f32, l: i32) -> rgD {
  var r: rgD; r.sh = 0.0;
  var T = vec3f(1.0, 0.0, 0.0); var B = vec3f(0.0, 0.0, 1.0);
  if (n.y < 0.8) {
    let a = round(atan2(n.z, n.x) / 0.7853982) * 0.7853982;
    T = normalize(vec3f(-sin(a), 0.0, cos(a)) + vec3f(0.0, 0.35 * cos(a), 0.0));
    B = normalize(cross(T, vec3f(cos(a), 0.7, sin(a))));
  }
  let t = textureSampleGrad(rgDet, rgRep, vec2f(dot(p, T), dot(p, B)) * sc, l, vec2f(dot(dx, T), dot(dx, B)) * sc, vec2f(dot(dy, T), dot(dy, B)) * sc) - 0.5;
  r.g = (T * t.x + B * t.y) * 2.0; r.h = t.z * 2.5; r.aux = t.w * 2.5;
  return r;
}
fn lTop(p: vec3f, dx: vec3f, dy: vec3f, sc: f32, l: i32) -> rgD {
  let o = vec2f(0.31, -0.22);
  let q = p.xz + p.y * o; let a = dx.xz + dx.y * o; let b = dy.xz + dy.y * o;
  let t = textureSampleGrad(rgDet, rgRep, q * sc, l, a * sc, b * sc) - 0.5;
  return rgD(vec3f(t.x, 0.0, t.y) * 2.0, t.z * 2.5, t.w * 2.5, 0.0);
}
// Open ground cover from range/turf.js, laid along x,z so its baked shadows follow the sun.
// Outputs other than the masks are centred on zero in units near one standard deviation.
@group(1) @binding(5) var lSharp: sampler;
struct LTurf { g: vec3f, h: f32, tone: f32, lit: f32, stone: f32, shrub: f32 };
fn lTurf(q: vec2f, a: vec2f, b: vec2f, size: f32) -> LTurf {
  let s = 1.0 / size; let uv = q * s; let ea = a * s; let eb = b * s;
  let t = textureSampleGrad(rgDet, lSharp, uv, 8, ea, eb); let u = textureSampleGrad(rgDet, lSharp, uv, 9, ea, eb);
  return LTurf(vec3f(t.x - 0.502, 0.0, t.y - 0.502) * 8.0, (t.z - 0.46) * 4.5, (t.w - 0.527) * 4.3, (u.x - 0.911) * 4.0, u.y, u.z);
}
${bayWGSL()}
${floor ? floorWGSL(grids[0].half, cf ? 1 : 0) : ''}
${cf ? cf.fns : ''}
const SWARD_DRY = ${v3(SWARD.dry)};
const SWARD_LUSH = ${v3(SWARD.lush)};
const SWARD_SHRUB = ${v3(SWARD.shrub)};
const SWARD_HEATH = ${v3(SWARD.heath)};

// Broken margin around rock: x solid fragments, y loose rubble, z tone, w relief.
fn lFrag(p: vec3f, n: vec3f, dx: vec3f, dy: vec3f, fr: f32, s: f32, sx: f32) -> vec4f {
  let o = select(vec2f(0.25, -0.3), select(vec2f(0.4, 0.0), vec2f(0.0, 0.8), abs(n.x) < abs(n.z)), n.y < 0.7);
  let e4 = lPlane(p, dx, dy, o, 1.0 / 32.0, 4);
  let f2 = lPlane(p + 23.0, dx, dy, o, 1.0 / 9.0, 7);
  let e5 = lPlane(p + 11.0, dx, dy, o, 1.0 / 12.0, 5);
  // steep pockets hold less turf
  let k = fr + 0.25 * smoothstep(0.8, 0.5, n.y) * smoothstep(0.1, 0.4, fr);
  let v = 1.05 * k - 0.37 + 0.6 * e4.z + 0.3 * f2.z + 0.35 * s;
  let w = 0.75 * k - 0.4 + 0.4 * e5.z + 0.25 * e4.z + 0.4 * sx;
  return vec4f(smoothstep(0.42, 0.55, v), smoothstep(0.35, 0.55, w) * 0.8, e4.w + 0.6 * f2.w, f2.z);
}
fn lPlane(p: vec3f, dx: vec3f, dy: vec3f, o: vec2f, sc: f32, l: i32) -> vec4f {
  let t = textureSampleGrad(rgDet, lSharp, (p.xz - p.y * o) * sc, l, (dx.xz - dx.y * o) * sc, (dy.xz - dy.y * o) * sc) - 0.5;
  return t * vec4f(2.0, 2.0, 2.5, 2.5);
}

struct LMaps { g: vec4f, a: vec4f, b: vec4f, c: vec4f, clr: f32 };
// The masks are read only where the near ground shows or blends; the outermost grid stores its relief alone.
fn lFetch(xz: vec2f, dx: vec2f, dy: vec2f, l: i32, half: f32, cr: f32) -> LMaps {
  let s = 0.5 / half; let uv = xz * s + 0.5;
  var m: LMaps;
  m.g = textureSampleGrad(lMaps, rgClamp, uv, l * 4, dx * s, dy * s);
  if (l < 2) {
    m.c = textureSampleGrad(lMaps, rgClamp, uv, l * 4 + 3, dx * s, dy * s);
    if (m.c.x > 0.0 || max(abs(xz.x), abs(xz.y)) < ${H[0]}) {
      m.a = textureSampleGrad(lMaps, rgClamp, uv, l * 4 + 1, dx * s, dy * s);
      m.b = textureSampleGrad(lMaps, rgClamp, uv, l * 4 + 2, dx * s, dy * s);
    }
  }
  m.clr = (m.g.z - 0.5) * cr;
  return m;
}
fn lMix(a: LMaps, b: LMaps, w: f32) -> LMaps { return LMaps(mix(a.g, b.g, w), mix(a.a, b.a, w), mix(a.b, b.b, w), mix(a.c, b.c, w), mix(a.clr, b.clr, w)); }

@fragment fn fs(i: LVO) -> GOut {
  let p = i.w;
  let dx = dpdx(p); let dy = dpdy(p);
  let fw = max(length(dx), length(dy));
  let e = max(abs(p.x), abs(p.z));
  var M: LMaps; var pen = 8.0;
  if (e < ${H[0]}) {
    M = lFetch(p.xz, dx.xz, dy.xz, 0, ${H[0]}, ${CR[0]}); pen = 0.5;
    let w = smoothstep(${H[0]} * 0.86, ${H[0]} * 0.98, e);
    if (w > 0.0) { M = lMix(M, lFetch(p.xz, dx.xz, dy.xz, 1, ${H[1]}, ${CR[1]}), w); pen = mix(0.5, 2.5, w); }
  } else if (e < ${H[1]}) {
    M = lFetch(p.xz, dx.xz, dy.xz, 1, ${H[1]}, ${CR[1]}); pen = 2.5;
    let w = smoothstep(${H[1]} * 0.9, ${H[1]} * 0.98, e);
    if (w > 0.0) { M = lMix(M, lFetch(p.xz, dx.xz, dy.xz, 2, ${H[2]}, ${CR[2]}), w); }
  } else { M = lFetch(p.xz, dx.xz, dy.xz, 2, ${H[2]}, ${CR[2]}); pen = clamp(fw * 0.8, 3.0, 8.0); }
  let nn = M.g.xy * 2.0 - 1.00392;
  let N0 = normalize(vec3f(nn.x, sqrt(max(1.0 - dot(nn, nn), 0.01)), nn.y));
  var alb = vec3f(0.0); var N = N0; var ao = 1.0; var micro = 1.0; var wrap = 0.0; var rough = 0.95; var rockW = 0.0; var high = 0.0; var model = 0.0;
  let near = M.c.x;
  let V = normalize(frame.camPos.xyz - p);
  if (near < 0.999) {
    let r = rangeSurface(rgPos(p), rgDir(N0), fw, rgPos(dx), rgPos(dy));
    alb = r.albedo; N = rgDir(r.normal); ao = r.ao * mix(1.0, r.farAO, 0.6); micro = r.sunVis; wrap = r.wrap; rough = r.rough; rockW = r.rock; high = r.high * (1.0 - near); model = r.model;
  }
  if (near > 0.001) {
    let W = lTop(p, dx, dy, 1.0 / 97.0, 3);      // broad variation
    let S = lTop(p, dx, dy, 1.0 / 23.0, 3);
    let close = 1.0 - smoothstep(0.08, 0.5, fw);
    let fr = M.c.z;
    var Fr = vec4f(0.0);
    if (fr > 0.03) { Fr = lFrag(p, N0, dx, dy, fr, S.h, S.aux); Fr = vec4f(Fr.xy * smoothstep(0.03, 0.12, fr), Fr.zw); }
    let bare0 = max(M.a.x + M.a.y, min(Fr.x + Fr.y, 1.0) * 0.98);
    // rock relief
    var R = rgD(vec3f(0.0), 0.0, 0.0, 0.0);
    let Nb = N0;
    if (bare0 > 0.03) {
      let A = lRock(p + vec3f(0.0, W.h * 3.0, 0.0), Nb, dx, dy, 1.0 / 31.0, 7);
      let B = lRock(p + 7.0, Nb, dx, dy, 1.0 / 7.3, 7);
      R.g = A.g * 0.6 + B.g * 0.45; R.h = A.h * 0.7 + B.h * 0.5; R.aux = A.aux * 0.6 + B.aux * 0.4;
      ${ref ? 'let C = lRock(p + 3.0, Nb, dx, dy, 1.0 / 1.9, 7); R.g += C.g * 0.6; R.h += C.h * 0.4;' : ''}
    }
    let G = lTop(p, dx, dy, 1.0 / 11.0, 6);
    let bm = M.a.x + M.a.y; let em = 4.0 * bm * (1.0 - bm);
    let bare = max(smoothstep(0.3, 0.7, bm + (R.h * 0.5 + G.h * 0.2 + S.h * 0.2) * em), min(Fr.x + Fr.y, 1.0));
    let rs0 = (M.a.x + Fr.x) / max(M.a.x + M.a.y + Fr.x + Fr.y, 1e-3);
    let rk = bare * smoothstep(0.25, 0.75, rs0 + R.h * 0.4 * 4.0 * rs0 * (1.0 - rs0));
    let sc = bare - rk;
    var K = rgD(vec3f(0.0), 0.0, 0.0, 0.0);
    ${
      floor
        ? `if (sc > 0.01) { K = lTop(p, dx, dy, 1.0 / 9.0, 5); if (close > 0.0) { let K2 = lTop(p, dx, dy, 1.0 / 2.3, 5); K.g += K2.g * close * 0.8; K.h += K2.h * close * 0.6; K.aux += K2.aux * close * 0.5; } }
    var tg = vec3f(0.0); var tlit = 1.0; var tocc = 1.0; var cg = vec3f(0.15); var soil = 0.0; var veg = 0.0;
    if (bare < 0.999) {
      let F = lFloor(p, N0, V, dx, dy, M.c.w, S.h, W.aux + 0.5 * S.aux, smoothstep(0.05, 0.7, fr), M.c.y);
      cg = F.c; tg = F.g; tlit = F.lit; tocc = F.occ; veg = F.veg;
    }
`
        : `if (sc > 0.01 || M.a.z > 0.2) { K = lTop(p, dx, dy, 1.0 / 9.0, 5); if (close > 0.0) { let K2 = lTop(p, dx, dy, 1.0 / 2.3, 5); K.g += K2.g * close * 0.8; K.h += K2.h * close * 0.6; K.aux += K2.aux * close * 0.5; } }
    // tussock sward at two scales, shifted to the coarser one with distance
    var tg = vec3f(0.0); var tlit = 1.0; var tocc = 1.0; var cg = vec3f(0.15); var soil = 0.0; var veg = 1.0;
    if (bare < 0.999) {
      // fixed shear so that the tile stretches less on the main banks
      let qo = vec2f(0.1, 0.35);
      let q = p.xz - p.y * qo; let qa = (dx.xz - dx.y * qo) * 0.8; let qb = (dy.xz - dy.y * qo) * 0.8;
      let pix = min(sqrt(length(qa) * length(qb)), 3.0 * min(length(qa), length(qb)));
      let far = smoothstep(0.03, 0.12, pix);
      let cl = 1.0 - smoothstep(0.008, 0.02, pix);
      var T1 = lTurf(q, qa, qb, 14.0);
      let side = smoothstep(0.82, 0.62, N0.y);
      let ax = abs(N0.x) > abs(N0.z);
      if (side > 0.0) {
        // steep banks take the tile on an upright plane
        let sT = select(vec3f(1.0, 0.0, 0.4), vec3f(0.4, 0.0, 1.0), ax); let sB = vec3f(0.0, -1.0, 0.0);
        let U = lTurf(vec2f(dot(p, sT), -p.y), vec2f(dot(dx, sT), -dx.y), vec2f(dot(dy, sT), -dy.y), 14.0);
        T1 = LTurf(mix(T1.g, sT * U.g.x + sB * U.g.z, side), mix(T1.h, U.h, side), mix(T1.tone, U.tone, side), mix(T1.lit, U.lit, side), mix(T1.stone, U.stone, side), mix(T1.shrub, U.shrub, side));
      }
      let T2 = lTurf(q + 5.3, qa, qb, 37.0);
      let w1 = mix(1.0, 0.6, far * (1.0 - side)); let w2 = mix(0.5, 0.9, far) * (1.0 - 0.7 * side);
      var h = T1.h * w1 + T2.h * w2; var tn = T1.tone * w1 + 0.8 * T2.tone * w2;
      tg = (T1.g * w1 + T2.g * w2) * 0.16;
      var lit = T1.lit * w1 + T2.lit * w2;
      var fib = 0.0;
      if (cl > 0.0) {
        let T0 = lTurf(q + 3.7, qa, qb, 4.7);
        h += T0.h * 0.6 * cl; tn += T0.tone * 0.7 * cl; lit += T0.lit * 0.6 * cl; tg += T0.g * 0.16 * cl;
        let fb = textureSampleGrad(rgDet, lSharp, q / 1.3, 10, qa / 1.3, qb / 1.3) - 0.5;
        fib = (fb.w + fb.z) * 3.5 * cl;
      }
      let damp = mix(1.0, 0.9, far);
      let thin = smoothstep(0.05, 0.7, fr); let sw = M.c.w - 0.15 * thin; let worked = M.c.y;
      soil = smoothstep(0.55, 0.75, M.a.z / max(1.0 - bm, 0.05) + 0.12 * G.h + 0.15 * S.h - 0.05 * h + 0.15 * worked - 0.08) * (1.0 - bare);
      let lush = sw + 0.35 * S.aux + 0.12 * tn + 0.15 * W.h;
      cg = mix(SWARD_DRY, SWARD_LUSH, smoothstep(0.3, 0.85, lush));
      cg *= max(1.0 + (0.25 * h + 0.08 * tn) * damp + 0.18 * fib, 0.5);
      // remnants of scorch on open ground near the line
      let scorch = smoothstep(0.45, 0.8, -S.h * 0.9 + 0.6 * G.aux - 0.6 * (sw - 0.5) - 0.12 * h) * (1.0 - smoothstep(150.0, 250.0, e));
      cg = mix(cg, vec3f(0.08, 0.07, 0.06) * (1.0 + 0.15 * fib), 0.45 * scorch);
      // mats of low scrub
      let matF = (sw - 0.64) * 3.0 + 0.7 * S.h + 0.9 * (T2.shrub - 0.165) - worked * 1.5;
      let mat = smoothstep(0.3, 0.65, matF + 0.22 * h + 0.3 * T1.shrub);
      let shr = max(mat, T1.shrub * smoothstep(0.2, 0.45, sw) * (1.0 - worked) * 0.85);
      let heath = smoothstep(0.4, -0.4, S.aux * 1.5 + 0.8 * W.h + 0.3 * tn + 0.4);
      cg = mix(cg, mix(SWARD_SHRUB, SWARD_HEATH, heath * 0.7) * max(1.0 + 0.3 * h * damp + 0.2 * tn + 0.25 * fib, 0.5), shr);
      cg = mix(cg, vec3f(dot(cg, vec3f(0.3, 0.6, 0.1))) * vec3f(1.05, 1.0, 0.9) * 0.85, 0.6 * thin);
      let st = saturate(mix(T1.stone, max(T1.stone, T2.stone * 0.6), far) * smoothstep(0.7, 0.4, sw - 0.3 * worked - 0.3 * M.a.z - 0.3 * thin)) * 0.9;
      cg = mix(cg, vec3f(0.18, 0.176, 0.17) * (1.0 + 0.15 * T1.tone), st);
      soil *= 1.0 - max(shr, st);
      tlit = clamp(1.05 + 0.14 * lit * damp - 0.15 * mat, 0.35, 1.3);
      tocc = clamp(1.0 + 0.12 * h + 0.1 * fib - 0.12 * mat, 0.6, 1.1);
    }
`
    }
    var cs = mix(vec3f(0.115, 0.098, 0.082), vec3f(0.15, 0.135, 0.12), M.c.y * 0.7) * max(1.0 + 0.15 * K.h + 0.1 * K.aux + 0.15 * S.h, 0.5);
    // quartzite: near-grey beds with dark runoff streaks
    let streak = textureSampleGrad(rgDet, rgRep, vec2f(dot(p.xz, vec2f(0.7, 0.71)) / 19.0, p.y / 80.0), 3, vec2f(fw / 19.0, 0.0), vec2f(0.0, fw / 80.0)).z - 0.5;
    let bedc = dot(p, vec3f(-0.37, 0.927, 0.06)) * 0.11 + W.h;
    var cr = vec3f(0.148, 0.144, 0.14) * max(1.0 + 0.3 * R.aux + 0.25 * R.h + 0.1 * S.h, 0.4);
    cr *= mix(vec3f(1.0), vec3f(1.02, 1.0, 0.98), smoothstep(-0.5, 0.6, sin(bedc) * 0.5 + W.aux));
    cr *= 1.0 - 0.25 * smoothstep(0.05, 0.25, streak) * (1.0 - N0.y); cr *= 1.0 + 0.15 * W.h;
    cr *= 1.0 + 0.2 * Fr.z;
    var ck = mix(vec3f(0.185, 0.18, 0.17), vec3f(0.14, 0.137, 0.132), min(Fr.y * 1.5, 1.0)) * max(1.0 + 0.35 * K.aux + 0.3 * K.h, 0.4);
    let gnd = 1.0 - bare;
    var c = cr * rk + ck * sc + cs * soil + cg * (gnd - soil);
    ${bayBody()}
    let wet = M.a.w;
    c = mix(c, 0.493 * c / (1.0 - 0.472 * c), wet * 0.85);
    let g = (R.g * rk * 0.8 + K.g * (sc * 0.6 + soil * 0.25) + tg * (gnd - soil)) * (1.0 - bw) + bg * bw;
    let n2 = normalize(N0 - (g - N0 * dot(g, N0)));
    let a2 = M.g.w * (1.0 - 0.4 * saturate(-R.h) * rk - 0.4 * saturate(-K.h) * sc) * mix(mix(1.0, tocc, gnd - soil), bo, bw);
    alb = mix(alb, c, near); N = normalize(mix(N, n2, near)); ao = mix(ao, a2, near); micro = mix(micro, mix(mix(1.0, tlit, gnd - soil), bl, bw), near); wrap = mix(wrap, 0.15 * ${floor ? 'veg * gnd' : '(gnd - soil)'} * (1.0 - bw), near);
    rough = mix(rough, mix(0.95, 0.45, wet), near); rockW = mix(rockW, rk * (1.0 - bw), near);
  }
  ${hook ? `if (rockW > 0.0) { let rs = rockSurface(p, N, rockW, alb); alb = rs.albedo; N = normalize(rs.n); rough = rs.rough; ao = rs.ao * M.g.w; micro = 1.0; }` : ''}
  ${cf ? cf.body : ''}
  let own = smoothstep(-pen, pen, M.clr + 0.6 * pen);

  ${
    forceOwn
      ? 'var sun = own; if (sun > 0.0 && max(abs(p.x), abs(p.z)) < 700.0) { sun *= objShadow(p, N0) * dynShadow(p, N0); } sun *= sunAtt(p);'
      : `
  // near the line use the engine's shadows; farther out the full-resolution sweep over this mesh
  var sun = own;
  if (e < 400.0) { var s0 = 0.0; if (own > 0.0 || e < 250.0) { s0 = groundSun(${cf ? 'cfP' : 'p'}, N0); } sun = mix(s0, own * sunAtt(p), smoothstep(250.0, 400.0, e)); }
  else if (sun > 0.0) { sun *= sunAtt(p); }`
  }
  sun *= micro;
  let amb = ${forceOwn ? 'ambient(p + vec3f(0, 1, 0), N)' : 'groundAmbient(p, N, N0)'} * ao * trainOcc(p, N0);
  let nl = dot(N, frame.sunDir.xyz);
  var d = max((nl + wrap) / (1.0 + wrap), 0.0) * smoothstep(-0.15, 0.1, dot(N0, frame.sunDir.xyz) + wrap);
  var col = alb * (frame.sunE.rgb * d * sun + amb);
  if (high > 0.0) {
    // far relief: faceted response with a lifted toe for grazing light and modelled skylight in the shade
    let Ls = frame.sunDir.xyz;
    let n0 = dot(N0, Ls);
    // faces lit head-on keep a plain response so their relief is not flattened
    let dh = mix(1.15 * pow(max((nl + 0.2) / 1.2, 0.0), 0.65), 1.1 * max(nl + 0.05, 0.0), smoothstep(0.4, 0.8, n0)) * smoothstep(-0.25, 0.1, n0) * max(1.0 + 0.35 * model, 0.3);
    let sky = clamp(0.85 + 0.9 * (N.y - N0.y) + 0.6 * dot(N - N0, Ls) + 0.45 * model, 0.25, 1.6);
    col = mix(col, alb * (frame.sunE.rgb * dh * sun + amb * 0.7 * sky), high);
  }
  if (rough < 0.7 && frame.tm.w < 0.5) {
    let nv = max(dot(N, V), 1e-3); let fe = envBRDF(vec3f(0.025), rough, nv) * 0.6 * ao;
    col += fe * ambient(p + vec3f(0, 2, 0), reflect(-V, N)) + ggxSpec(N, V, frame.sunDir.xyz, rough, vec3f(0.025)) * frame.sunE.rgb * sun * 0.5;
  }
  ${clay ? 'let cl = normalize(vec3f(frame.sunDir.x, 0.6, frame.sunDir.z)); let ce = dot(frame.sunE.rgb, vec3f(0.33)); col = vec3f(0.11 * ce) * (max(dot(N, cl), 0.0) + 0.25 * ao * (0.6 + 0.4 * N.y));' : ''}
  return makeOut(col, p, p);
}`;
}
