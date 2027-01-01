import { COMMON, COC } from './common.js';

export const TAA_WGSL =
  COMMON +
  COC +
  /* wgsl */ `
@group(1) @binding(0) var curTex: texture_2d<f32>;
@group(1) @binding(1) var histTex: texture_2d<f32>;
@group(1) @binding(2) var histAux: texture_2d<f32>;
@group(1) @binding(3) var velTex: texture_2d<f32>;
@group(1) @binding(4) var depthTex: texture_depth_2d;
@group(1) @binding(5) var normTex: texture_2d<f32>;
@group(1) @binding(6) var<uniform> U: PostU;
@group(1) @binding(7) var gatherSmp: sampler;

struct TOut { @location(0) color: vec4f, @location(1) aux: vec4f };

// Range compression strength: strong in focus (stable edges, no sparkle flicker), weak where the
// lens will defocus the pixel anyway, so sub-pixel glints keep their energy and become bokeh.
var<private> KC: f32;
fn tmap(c: vec3f) -> vec3f { return c / (1.0 + luma(c) * KC); }
fn itmap(c: vec3f) -> vec3f { return c / max(1.0 - luma(c) * KC, 1e-3); }
fn ldC(q: vec2i) -> vec3f { return toYCoCg(tmap(sanitize(textureLoad(curTex, q, 0).rgb))); }

var<private> HA: f32;
fn histCR(uv: vec2f, size: vec2f, inv: vec2f) -> vec3f {
  let sp = uv * size;
  let tc = floor(sp - 0.5) + 0.5;
  let f = sp - tc;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2;
  let t0 = (tc - 1.0) * inv;
  let t3 = (tc + 2.0) * inv;
  let t12 = (tc + w2 / w12) * inv;
  var r = textureSampleLevel(histTex, linearSmp, vec2f(t12.x, t0.y), 0.0).rgb * (w12.x * w0.y);
  r += textureSampleLevel(histTex, linearSmp, vec2f(t0.x, t12.y), 0.0).rgb * (w0.x * w12.y);
  let rc = textureSampleLevel(histTex, linearSmp, vec2f(t12.x, t12.y), 0.0);
  HA = rc.a;
  r += rc.rgb * (w12.x * w12.y);
  r += textureSampleLevel(histTex, linearSmp, vec2f(t3.x, t12.y), 0.0).rgb * (w3.x * w12.y);
  r += textureSampleLevel(histTex, linearSmp, vec2f(t12.x, t3.y), 0.0).rgb * (w12.x * w3.y);
  let ws = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return max(r / ws, vec3f(0.0));
}

fn clipBox(lo: vec3f, hi: vec3f, p: vec3f) -> vec3f {
  let e = max(0.5 * (hi - lo), vec3f(1e-5));
  let m = 0.5 * (hi + lo);
  let v = p - m;
  let a = abs(v / e);
  let ma = max(a.x, max(a.y, a.z));
  return select(p, m + v / ma, ma > 1.0);
}

var<private> KW: array<f32, 9>;
@fragment fn fsMain(i: FSOut) -> TOut {
  KW = array<f32, 9>(U.m.x, U.m.y, U.m.z, U.m.w, U.n.x, U.n.y, U.n.z, U.n.w, U.o.x);
  let px = vec2i(i.pos.xy);
  let dim = vec2i(textureDimensions(curTex));
  let size = vec2f(dim);
  let inv = 1.0 / size;
  var o: TOut;
  let dC = textureLoad(depthTex, px, 0);

  if (U.g.z < 0.5) {
    o.color = vec4f(sanitize(textureLoad(curTex, px, 0).rgb), layD(dC));
    o.aux = vec4f(dC, 1.0, 0.0, 0.0);
    return o;
  }

  let zC = select(linearDepth(dC), 1e5, dC <= 0.0);
  var cocC = abs(U.b.y * (zC - U.b.x) / max(zC, 1e-3)) * select(1.0, 1.0 - U.j.z, zC < U.b.x); if (zC < U.b.x && U.j.w > 0.0) { cocC /= sqrt(1.0 + cocC * cocC / (U.j.w * U.j.w)); }
  let defocus = smoothstep(1.5, 5.0, cocC) * U.g.w;
  KC = U.a.x * mix(1.0, 0.04, defocus);
  var m1 = vec3f(0.0); var m2 = vec3f(0.0);
  var mn = vec3f(1e9); var mx = vec3f(-1e9);
  var acc = vec3f(0.0); var wsum = 0.0; var wBest = 0.0;
  var bestD = dC; var bestP = px;
  var fcur = 0.0; var fmn = 0.0; var fmx = 0.0;
  let lim = dim - 1;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let q = clamp(px + vec2i(x, y), vec2i(0), lim);
      let c = ldC(q);
      m1 += c; m2 += c * c;
      mn = min(mn, c); mx = max(mx, c);
      let w = KW[(y + 1) * 3 + (x + 1)];
      acc += c * w; wsum += w; wBest = max(wBest, w);
    }
  }
  // closest depth in the 3x3 via 4 gathers (each gather = 2x2 texels)
  {
    let g0 = textureGather(depthTex, gatherSmp, (vec2f(px) ) * inv);          // px-1..px
    let g1 = textureGather(depthTex, gatherSmp, (vec2f(px) + vec2f(1.0, 0.0)) * inv);
    let g2 = textureGather(depthTex, gatherSmp, (vec2f(px) + vec2f(0.0, 1.0)) * inv);
    let g3 = textureGather(depthTex, gatherSmp, (vec2f(px) + vec2f(1.0, 1.0)) * inv);
    // gather order: x=(0,1) y=(1,1) z=(1,0) w=(0,0) relative to the 2x2 block's lower-left in texel space
    let cands = array<f32, 9>(g0.w, g0.z, g1.z, g0.x, g0.y, g1.y, g2.x, g2.y, g3.y);
    for (var k = 0; k < 9; k++) {
      if (cands[k] > bestD) { bestD = cands[k]; bestP = clamp(px + vec2i(k % 3 - 1, k / 3 - 1), vec2i(0), lim); }
    }
    // in-focus and near-field coverage under the same reconstruction kernel
    let a0 = layD4(g0); let a1 = layD4(vec4f(g1.z, g1.y, g2.x, g2.y)); let a2c = layD(g3.y);
    fcur = (dot(a0, vec4f(U.m.w, U.n.x, U.m.y, U.m.x)) + dot(a1, vec4f(U.m.z, U.n.y, U.n.z, U.n.w)) + a2c * U.o.x) / wsum;
    let lo4 = min(a0, a1); let hi4 = max(a0, a1);
    fmn = min(min(min(lo4.x, lo4.y), min(lo4.z, lo4.w)), a2c);
    fmx = max(max(max(hi4.x, hi4.y), max(hi4.z, hi4.w)), a2c);
  }
  let cur = acc / wsum;
  m1 *= 1.0 / 9.0; m2 *= 1.0 / 9.0;
  let sigma = sqrt(max(m2 - m1 * m1, vec3f(0.0)));

  let vel = textureLoad(velTex, bestP, 0).xy;
  let huv = i.uv - vel;
  let speed = length(vel * size);

  var outC = cur;
  var age = 1.0;
  var fcov = fcur;
  if (U.c.x > 0.5 && all(huv > vec2f(0.0)) && all(huv < vec2f(1.0))) {
    // history: Catmull-Rom when moving, single tap when the fetch lands on a texel center
    let hpos = huv * size - 0.5;
    let hfr = abs(hpos - round(hpos));
    var hraw: vec3f;
    if (max(hfr.x, hfr.y) < 0.02) { let h4 = textureLoad(histTex, clamp(vec2i(round(hpos)), vec2i(0), lim), 0); hraw = h4.rgb; HA = h4.a; }
    else { hraw = histCR(huv, size, inv); }
    let hist = toYCoCg(tmap(hraw));

    // aux: r = closest reverse-Z depth, g = history age. One gather per channel.
    let ga = textureGather(0, histAux, gatherSmp, huv);
    let gg = textureGather(1, histAux, gatherSmp, huv);
    let hAge = min(min(gg.x, gg.y), min(gg.z, gg.w)) ;
    let hdMin = min(min(ga.x, ga.y), min(ga.z, ga.w));
    let zNow = linearDepth(max(bestD, 1e-7));
    let zHistFar = linearDepth(max(hdMin, 1e-7));
    // history surface clearly in front of the current one => it moved away => disoccluded
    let rel = (zNow - zHistFar) / zNow;
    // aux b = motion of the surface that held this pixel. A background pixel it just uncovered is itself still,
    // so the occluder's motion has to come from history.
    let gb = textureGather(2, histAux, gatherSmp, huv);
    let hSpeed = max(max(gb.x, gb.y), max(gb.z, gb.w));
    let uncovered = smoothstep(0.08, 0.25, rel) * smoothstep(0.15, 0.6, hSpeed - speed);
    let disocc = max(smoothstep(0.08, 0.25, rel) * smoothstep(0.75, 3.0, speed), uncovered);

    let still = 1.0 - smoothstep(0.0, 1.5, speed);
    let isFur = abs(textureLoad(normTex, bestP, 0).w - 2.0) < 0.25;
    var gamma = mix(1.0, 1.3, still) + select(0.0, 0.3, isFur) * still;
    gamma = mix(gamma, 0.7, disocc);
    gamma *= 1.0 + defocus * 1.5;
    let lo = max(m1 - gamma * sigma, mn);
    let hi = min(m1 + gamma * sigma, mx);
    var clipped = clipBox(lo, hi, hist);
    // defocused: never darken history below a bright glint's running mean quickly
    clipped = mix(clipped, max(clipped, min(hist, clipped * 4.0 + 0.5)), defocus * (1.0 - disocc) * 0.85);
    let clipDist = length(clipped - hist) / (length(sigma) + 0.02);

    age = min(hAge + 1.0, 32.0);
    age = mix(age, 1.0, disocc);
    age = min(age, mix(32.0, 8.0, smoothstep(2.0, 24.0, speed)));
    var alpha = max(1.0 / age, U.c.y);
    alpha = mix(alpha, max(alpha, 0.18), smoothstep(4.0, 30.0, speed));
    alpha = clamp(alpha + clipDist * 0.06 * (1.0 - defocus), 0.0, 1.0);
    let a2 = select(clamp(alpha * mix(0.6, 1.2, wBest), 0.0, 1.0), 1.0, age <= 1.01);

    let lw = 2.0 * (1.0 - defocus);
    let wc = a2 / (1.0 + cur.x * lw);
    let wh = (1.0 - a2) / (1.0 + clipped.x * lw);
    outC = (cur * wc + clipped * wh) / max(wc + wh, 1e-5);
    // coverage follows the same effective blend as color, so the two stay consistent at edges
    fcov = mix(clamp(HA, fmn, fmx), fcur, wc / max(wc + wh, 1e-5));
  }
  o.color = vec4f(sanitize(itmap(fromYCoCg(outC))), fcov);
  o.aux = vec4f(bestD, age, min(speed, 64.0), 0.0);
  return o;
}
`;
