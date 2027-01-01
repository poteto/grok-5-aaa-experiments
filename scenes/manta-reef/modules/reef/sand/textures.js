import { bakeTextures } from '../lib/bake.js';
export const GRAIN_TILE = 1.0;
export const BIO_TILE = 3.0;
export const MACRO_TILE = 16.0;
export const RUBBLE_TILE = 3.4;
export const BIO_SLOPE = 2.0;

const grainWGSL = `
struct G { h: f32, col: vec3f, shell: f32, rough: f32 };

//
fn chipSD(q: vec2f, cw: vec2i, seed: u32, round: f32) -> f32 {
  var sd = -10.0;
  let n = 5 + i32(tHash1(cw, seed) * 3.0);
  let a0 = tHash1(cw, seed + 1u) * 6.2831;
  for (var k = 0; k < 7; k++) {
    if (k >= n) { break; }
    let a = a0 + (f32(k) + 0.55 * (tHash1(cw, seed + 10u + u32(k)) - 0.5)) * 6.2831 / f32(n);
    let dist = 0.72 + 0.32 * tHash1(cw, seed + 20u + u32(k));
    let e = dot(q, vec2f(cos(a), sin(a))) - dist;
    //
    let kk = 0.06 + 0.22 * round;
    let hh = max(kk - abs(sd - e), 0.0) / kk;
    sd = max(sd, e) + hh * hh * kk * 0.25;
  }
  return mix(sd, length(q) - 0.95, 0.2 * round);
}

fn grainLayer(uv: vec2f) -> G {
  var g: G;
  //
  let w1 = tWorley(uv, vec2i(256, 256), 3u, 1.0);
  let w2 = tWorley(uv, vec2i(128, 128), 5u, 1.0);
  let fine = tGNoise(uv, vec2i(512, 512), 8u);
  let mot = tGNoise(uv, vec2i(96, 96), 11u);
  let mot2 = tGNoise(uv, vec2i(40, 40), 12u);
  var h = (1.0 - w1.x) * 0.35 + (1.0 - w2.x) * 0.35 + fine * 0.15;
  //
  let c1 = 1.0 - smoothstep(0.2, 0.6, w1.x);
  let c2 = 1.0 - smoothstep(0.2, 0.6, w2.x);
  var tone = 1.0 + 0.3 * (w1.z - 0.5) * c1 + 0.18 * (w2.z - 0.5) * c2 + 0.07 * mot + 0.04 * mot2 + 0.03 * fine;
  var col = vec3f(tone);
  //
  let speck = (1.0 - smoothstep(0.22, 0.5, w2.x + 0.08 * fine)) * smoothstep(0.0, 0.15, w2.y - w2.x);
  if (w2.z > 0.9) { col *= mix(vec3f(1.0), vec3f(0.58, 0.54, 0.48), speck); }
  else if (w2.z > 0.85) { col *= mix(vec3f(1.0), vec3f(1.02, 0.86, 0.84), speck); }
  else if (w2.z < 0.05) { col *= mix(vec3f(1.0), vec3f(1.12, 1.1, 1.08), speck); }
  h += speck * select(0.0, 0.08, w2.z > 0.85 || w2.z < 0.05);
  g.shell = 0.0; g.rough = 0.9;
  let sandH = h;
  let sandCol = col;

  //
  var bestLift = -1.0;
  var bestCov = 0.0;
  var bestCol = vec3f(1.0);
  var bestRough = 0.6;
  var collar = 0.0;
  var shade = 0.0;
  for (var L = 0; L < 2; L++) {
    let per = select(44, 24, L == 1);
    let p = uv * f32(per);
    let ic = vec2i(floor(p));
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let c = ic + vec2i(x, y);
      let cw = tWrap(c, vec2i(per, per));
      let hsel = tHash1(cw, 40u + u32(L));
      if (hsel > select(0.75, 0.36, L == 1)) { continue; }
      let ctr = vec2f(c) + 0.5 + (tHash2(cw, 41u + u32(L)) - 0.5) * 0.7;
      var d = p - ctr;
      let sz = 0.16 + 0.26 * tHash1(cw, 43u + u32(L)) * select(1.0, 0.9, L == 1);
      if (dot(d, d) > sz * sz * 2.6) { continue; }
      let ang = tHash1(cw, 42u + u32(L)) * 6.2831;
      let ca = cos(ang); let sa = sin(ang);
      d = vec2f(ca * d.x + sa * d.y, -sa * d.x + ca * d.y);
      let el = 0.45 + 0.55 * tHash1(cw, 44u + u32(L));
      let q = d / vec2f(sz, sz * el);
      let kind = tHash1(cw, 45u + u32(L));
      let round = tHash1(cw, 46u + u32(L));
      //
      let sd = chipSD(q, cw, 60u + u32(L) * 50u, round) + 0.07 * mot + 0.04 * fine;

      //
      let outside = smoothstep(-0.05, 0.05, sd);
      collar = max(collar, (1.0 - smoothstep(0.0, 0.45, sd)) * outside);
      shade = max(shade, (1.0 - smoothstep(0.0, 0.3, sd)) * outside);

      //
      let bevel = smoothstep(0.0, 0.22, -sd);
      let dome = sqrt(max(1.0 - dot(q, q) * 0.8, 0.0));
      let ta = tHash1(cw, 47u + u32(L)) * 6.2831;
      let tilt = dot(q, vec2f(cos(ta), sin(ta)));
      let bury = 0.05 + 0.4 * tHash1(cw, 48u + u32(L));
      let thick = 0.5 + 0.35 * f32(L) + 0.2 * tHash1(cw, 49u + u32(L));
      var rib = 0.0;
      if (kind > 0.72) { rib = 0.06 * sin(q.x * 16.0 + mot * 2.0); }
      else if (kind > 0.55) { rib = 0.04 * sin(length(q + vec2f(0.8, 0.0)) * 14.0); }
      let lift = thick * (bevel * (0.65 + 0.35 * dome) + 0.55 * tilt * bevel - bury * 0.6 + rib * bevel) - 0.02 * mot2;
      if (lift > bestLift) {
        bestLift = lift;
        var sc = vec3f(1.18, 1.16, 1.12);
        var rough = 0.6;
        if (kind < 0.14) { sc = vec3f(1.04, 0.86, 0.84); }          //
        else if (kind < 0.27) { sc = vec3f(0.76, 0.71, 0.64) * (0.94 + 0.14 * mot2); }     //
        else if (kind < 0.38) { sc = vec3f(1.12, 1.02, 0.88); }     //
        else if (kind < 0.44) { sc = vec3f(0.97, 0.99, 0.94); rough = 0.45; } //
        //
        let pit = 1.0 - smoothstep(0.1, 0.3, w1.x);
        sc *= (0.93 + 0.12 * mot + 0.08 * mot2 + 0.06 * fine) * (1.0 - 0.12 * pit) * (1.0 + rib * 1.2);
        sc *= 0.94 + 0.1 * dome;
        bestCol = sc;
        bestRough = rough;
        bestCov = smoothstep(0.0, 0.08, lift);
      }
    } }
  }
  //
  h = sandH + collar * 0.07;
  col = sandCol * (1.0 - 0.16 * shade);
  if (bestLift > 0.0) {
    //
    let dust = clamp(0.45 * (1.0 - smoothstep(0.02, 0.25, bestLift)) + 0.3 * smoothstep(0.15, 0.7, mot2 + 0.3 * mot) + 0.1 * (w1.x), 0.0, 0.8);
    let chipCol = mix(bestCol, sandCol, dust);
    let cov = bestCov * (1.0 - 0.5 * dust);
    h = max(h, sandH + bestLift + dust * 0.04 * (w1.x - 0.5));
    col = mix(col, chipCol, bestCov);
    g.shell = cov;
    g.rough = mix(0.9, bestRough, cov);
  }
  g.h = h; g.col = col;
  return g;
}

`;

const bioWGSL = `
struct Bio { h: f32, cav: f32, fresh: f32 };
fn bioLayer(uv: vec2f) -> Bio {
  var b: Bio; b.h = 0.0; b.cav = 0.0; b.fresh = 0.0;
  //
  let per = 9;
  let p = uv * f32(per);
  let ic = vec2i(floor(p));
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = ic + vec2i(x, y);
    let cw = tWrap(c, vec2i(per, per));
    let sel = tHash1(cw, 70u);
    let ctr = vec2f(c) + 0.5 + (tHash2(cw, 71u) - 0.5) * 0.6;
    let d = (p - ctr) / f32(per) * ${BIO_TILE.toFixed(2)}; //
    let r = length(d);
    let s = tHash1(cw, 72u);
    if (sel < 0.16) {
      //
      let R = 0.05 + 0.09 * s;
      let m = exp(-(r * r) / (R * R));
      let hole = exp(-(r * r) / (R * R * 0.02)) * 0.8;
      b.h += m * R * 0.45 - hole * R * 0.5;
      b.cav = max(b.cav, hole);
      b.fresh = max(b.fresh, m);
    } else if (sel < 0.26) {
      //
      let R = 0.04 + 0.07 * s;
      let m = exp(-(r * r) / (R * R));
      b.h -= m * R * 0.5;
      b.cav = max(b.cav, m * m * 0.6);
    } else if (sel < 0.36) {
      //
      let ang = tHash1(cw, 73u) * 6.2831;
      let dir = vec2f(cos(ang), sin(ang));
      let R = 0.018 + 0.015 * s;
      let hole = exp(-(r * r) / (R * R));
      let dm = d - dir * R * 3.5;
      let along = dot(dm, dir); let across = dot(dm, vec2f(-dir.y, dir.x));
      let fan = exp(-(along * along) / (R * R * 10.0) - (across * across) / (R * R * 5.0));
      b.h += fan * R * 0.9 - hole * R * 1.5;
      b.cav = max(b.cav, hole);
      b.fresh = max(b.fresh, fan);
    } else if (sel < 0.46) {
      //
      let R = 0.025 + 0.02 * s;
      if (r < R * 1.6) {
        let th = atan2(d.y, d.x);
        let coil = sin(r / R * 14.0 + th + sin(th * 3.0) * 0.8);
        let m = smoothstep(R * 1.5, R * 0.6, r) * smoothstep(0.2, 0.9, coil);
        b.h += m * 0.006;
        b.fresh = max(b.fresh, m * 0.5);
      }
    }
  } }
  return b;
}
`;

const macroWGSL = `
fn bakeMacro(uv: vec2f) -> vec4f {
  let a = tFbm(uv, vec2i(4, 4), 5, 101u) * 0.5 + 0.5;
  let b = tFbm(uv, vec2i(8, 8), 4, 102u) * 0.5 + 0.5;
  let c = tFbm(uv, vec2i(16, 16), 3, 103u) * 0.5 + 0.5;
  return vec4f(a, b, c, 1.0);
}
`;

const rubbleWGSL = `
struct RC { sl: vec2f, col: vec3f, cov: f32, rank: f32, ao: f32 };
fn rByte(h: u32, s: u32) -> f32 { return f32((h >> s) & 255u) / 255.0; }

fn rubClasts(uv: vec2f) -> RC {
  var o: RC;
  o.sl = vec2f(0.0); o.col = vec3f(0.40, 0.35, 0.28); o.cov = 0.0; o.rank = 0.0; o.ao = 1.0;
  let mot = tGNoise(uv, vec2i(48, 48), 21u);
  let knob = tWorley(uv, vec2i(220, 220), 22u, 1.0);
  var best = 0.0; var occ = 0.0; var nearRank = 0.0;
  var bProf = 0.0; var bK = 0.0; var bEnd = 0.0;
  for (var L = 0; L < 2; L++) {
    let per = select(10, 15, L == 1);
    let p = uv * f32(per);
    let ic = vec2i(floor(p));
    for (var n = 0; n < 9; n++) {
      let c = ic + vec2i(n % 3 - 1, n / 3 - 1);
      let cw = tWrap(c, vec2i(per, per));
      let h0 = tHash(cw, 300u + u32(L));
      let d0 = p - (vec2f(c) + 0.5 + (vec2f(rByte(h0, 0u), rByte(h0, 8u)) - 0.5) * 0.8);
      if (dot(d0, d0) > 1.1) { continue; }
      let h1 = tHash(cw, 310u + u32(L));
      let h2 = tHash(cw, 320u + u32(L));
      let ang = rByte(h0, 16u) * 6.2831;
      let ax = vec2f(cos(ang), sin(ang)); let ay = vec2f(-ax.y, ax.x);
      let dl = vec2f(dot(d0, ax), dot(d0, ay));
      let d = vec2f(dl.x, dl.y + (rByte(h2, 0u) - 0.5) * 0.5 * dl.x * dl.x);   //
      let form = rByte(h1, 8u);
      //
      let lump = form > 0.84;
      let len = select(0.42 + 0.45 * rByte(h0, 24u), 0.05 + 0.22 * rByte(h0, 24u), lump);
      let rad = select(0.09 + 0.07 * rByte(h1, 0u), 0.15 + 0.12 * rByte(h1, 0u), lump) * select(1.0, 1.15, L == 1);
      let jx = (rByte(h1, 16u) - 0.6) * len * 0.8;     //
      let spread = 0.6 + 0.35 * rByte(h1, 24u);
      let sgn = select(-1.0, 1.0, (h0 & 1u) == 0u);
      var sd = 9.0; var off = vec2f(0.0); var rr = rad; var endD = 9.0; var along = 0.0;
      for (var b = 0; b < 3; b++) {
        var a = vec2f(-len, 0.0); var dir = vec2f(1.0, 0.0); var bl = 2.0 * len; var r = rad;
        let yfork = form < 0.52;
        if (b == 0 && yfork) { bl = jx + len; }
        if (b > 0) {
          if (lump || (b == 2 && form > 0.72)) { break; }
          let s = select(sgn, -sgn, b == 2);
          let th = select(spread + 0.3, spread, yfork) * s;
          a = vec2f(select(jx + f32(b - 1) * len * 0.7, jx, yfork), 0.0);
          dir = vec2f(cos(th), sin(th));
          bl = (len - jx * 0.5) * (0.5 + 0.5 * rByte(h2, u32(b * 8)));
          if (!yfork) { bl *= 0.7; }
          r = rad * 0.85;
        }
        let q = d - a;
        let t = dot(q, dir);
        let tc = clamp(t, 0.0, bl);
        let w = q - dir * tc;
        let rb = r * (1.0 - 0.25 * tc / bl);
        //
        let e1 = select(min(bl - t, select(9.0, t, b == 0)), 9.0, lump);
        let s1 = max(length(w) - rb, 0.25 * rb - e1 - 0.5 * max(rb - length(w), 0.0));
        if (s1 < sd) { sd = s1; off = w; rr = rb; endD = e1; along = select(1.0, tc / bl, b == 0); }
      }
      sd += select(0.015, 0.07, lump) * mot + 0.02 * (knob.x - 0.4);
      let rank = rByte(h2, 24u) * 0.75 + select(0.25, 0.0, L == 1);
      let near = 1.0 - smoothstep(0.0, min(rad * 1.3, 0.22), sd);
      if (near > occ) { occ = near; nearRank = rank; }
      if (sd < 0.01) {
        //
        let sink = select(0.0, (1.0 - smoothstep(0.0, 0.8, along)) * 0.9, form > 0.36 && !lump && (h1 & 1u) == 0u);
        let u = clamp(length(off) / (rr * (1.0 - 0.6 * sink)), 0.0, 1.0);
        let rim = smoothstep(0.01, -0.015, sd) * (1.0 - smoothstep(0.85, 1.0, u + sink * 0.3) * step(0.01, sink));
        let prof = select(sqrt(1.0 - u * u), sqrt(sqrt(1.0 - u * u)) * 0.8, lump);
        //
        let hgt = (0.2 + rank + 0.1 * prof) * rim;
        if (hgt > best) {
          best = hgt; bProf = prof; bK = fract(rByte(h1, 0u) * 7.31 + form * 3.7); bEnd = endD / rad;
          let g = -off / rr / max(prof, 0.5);
          o.sl = (ax * g.x + ay * g.y) * rim;
          o.cov = rim; o.rank = rank;
        }
      }
    }
  }
  if (o.cov > 0.0) {
    var c3 = vec3f(0.33, 0.28, 0.22);
    if (bK < 0.22) { c3 = vec3f(0.44, 0.40, 0.34); }
    else if (bK < 0.36) { c3 = vec3f(0.31, 0.235, 0.215); }
    else if (bK < 0.58) { c3 = vec3f(0.27, 0.225, 0.17); }
    //
    let kn = 1.0 - smoothstep(0.1, 0.55, knob.x);
    var cc = c3 * (0.95 + 0.25 * mot) * (0.82 + 0.3 * kn) * (0.55 + 0.65 * bProf * bProf);
    cc = mix(cc, vec3f(0.52, 0.48, 0.41), (1.0 - smoothstep(0.3, 0.6, bEnd)) * 0.45 + 0.25 * smoothstep(0.3, 0.8, mot));
    o.col = cc;
  } else { o.rank = nearRank; }
  o.ao = 1.0 - 0.6 * occ * (1.0 - o.cov) - 0.2 * (1.0 - bProf) * o.cov;
  return o;
}

`;

const bakeWGSL =
  `
struct BakeOut { @location(0) a: vec4f, @location(1) b: vec4f };
const TAP = 1.0 / 1024.0;
` +
  grainWGSL +
  bioWGSL +
  macroWGSL +
  rubbleWGSL +
  `
fn bake(uv: vec2f, layer: i32) -> BakeOut {
  var o: BakeOut; var h = 0.0;
  if (layer == 0) {
    let g = grainLayer(uv); h = g.h;
    o.a = vec4f(g.col * 0.5, clamp(g.h * 0.6, 0.0, 1.0)); o.b = vec4f(0.0, 0.0, g.rough, g.shell);
  } else if (layer == 1) {
    let c = rubClasts(uv);
    o.a = vec4f(c.col, 0.05 + 0.95 * c.rank); o.b = vec4f(clamp(c.sl * 0.25 + 0.5, vec2f(0.0), vec2f(1.0)), c.cov, c.ao);
  } else {
    let b = bioLayer(uv); h = b.h;
    o.a = vec4f(0.0, 0.0, b.cav, b.fresh); o.b = bakeMacro(uv);
  }
  let d = vec2f(dpdxFine(h), dpdyFine(h));
  if (layer == 0) { o.b = vec4f(normalize(vec3f(-d * 5.0, 1.0)).xy * 0.5 + 0.5, o.b.zw); }
  else if (layer == 2) { o.a = vec4f(clamp(d / (TAP * ${BIO_TILE.toFixed(2)}) / ${(2 * BIO_SLOPE).toFixed(1)} + 128.0 / 255.0, vec2f(0.0), vec2f(1.0)), o.a.zw); }
  return o;
}
`;

export function bakeSandTextures(device) {
  const [A, B] = bakeTextures(device, {
    label: 'sandBake',
    size: 1024,
    layers: 3,
    formats: ['rgba8unorm', 'rgba8unorm'],
    wgsl: bakeWGSL,
    mrt: true,
    lazy: true,
  });
  const v = (t, l) => t.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1 });
  return {
    grainA: v(A, 0),
    grainB: v(B, 0),
    rubble: v(A, 1),
    rubbleN: v(B, 1),
    bio: v(A, 2),
    macro: v(B, 2),
    textures: [A, B],
  };
}
