import { G } from './wgsl.js';
import { LS, LS_READ } from './live.js';

export const APPLY = /* wgsl */ `
struct TU {
  fg: vec4f,    // fox window origin, size, share of the texture in use
  bx: vec4f,
  rl: vec4f,
  sn: vec4f,
  fox: vec4f,
  w: vec4f,     // master, sky weight, bounce weight, view
  sky: vec4f,   // radiance of open shaded snow, w share of ambient the ground exports
  sun: vec4f,   // direct sun on open flat snow
  coat: vec4f,  // coat albedo, w texels per side
  part: vec4f,  // switches: fox, cache, moved snow, coat
  ref0: vec4f,  // x cast, y seat, z scale to the probes' bounce unit, w 1 when the probe at the fox is given
  fs: vec4f, fb: vec4f, fq: vec4f,   // the probe at the fox; fq.z contact weight, fq.w direct share traced
  ln: vec4f, lw: vec4f,   // live sun windows
  gl: vec4f,    // radiance per unit of live bounce, w on
  cs: vec4f, cb: vec4f,   // sky and bounce colours as the coat received them; cs.w probes' bounce kept, cb.w soft shadow on sky
  gc: vec4f,    // radiance per unit of live bounce on the coat
  kh: vec4f,    // share of each channel of the sky carried by its key, w of its luminance
  x0: vec4f,    // x the host's debug view, yzw live bounce per unit of sun on flat snow
  rc: vec4f,    // colour of the russet coat, w share of the fine bounce between drifts
  g0: vec4f,    // shade under the body: weight, occlusion, closeness, broad key
  g1: vec4f,    // rate on sun, rate on sky, deepest, sky let back in
  g2: vec4f,    // cooling; fur gain, pull, green aim
  g3: vec4f,    // pull kept on the underside, thrown snow, blue aim, knee
  g4: vec4f,    // falloff of closeness, occlusion ignored, share of the coat's bounce on snow, deepest in the dive hole
  g5: vec4f,    // centre and radius of the dive hole, easing there
  g6: vec4f,    // x bounce given back to the flanks in mid leap
};
@group(1) @binding(8) var<uniform> tu: TU;
@group(1) @binding(9) var tF: texture_2d<f32>;
@group(1) @binding(10) var tR: texture_2d<f32>;
@group(1) @binding(11) var tBody: texture_3d<f32>;
@group(1) @binding(12) var tS: texture_2d<f32>;
@group(1) @binding(13) var tV: texture_3d<f32>;
@group(1) @binding(14) var tR1: texture_2d<f32>;
@group(1) @binding(15) var tW: texture_3d<f32>;
@group(1) @binding(16) var tL: texture_2d<f32>;
${LS_READ}
fn tWideAt(xz: vec2f, h: f32) -> vec4f {
  let q = (xz - tu.lw.xy) / tu.lw.z;
  var y = (h - ${LS.GH[0]}) / ${(LS.GH[1] - LS.GH[0]).toFixed(3)};
  if (h > ${LS.GH[2]}) { y = 2.0 + (h - ${LS.GH[2]}) / ${(LS.GH[3] - LS.GH[2]).toFixed(3)}; } else if (h > ${LS.GH[1]}) { y = 1.0 + (h - ${LS.GH[1]}) / ${(LS.GH[2] - LS.GH[1]).toFixed(3)}; }
  return textureSampleLevel(tW, linearSmp, vec3f(q.x, (clamp(y, 0.0, 3.0) + 0.5) / 4.0, q.y), 0.0);
}
// Irradiance from below on a face toward n, from the exact values on four upright faces and one facing down.
fn tSide(s: vec4f, n: vec3f) -> f32 {
  let h = n.xz * n.xz; let l = h.x + h.y;
  let v = (select(s.y, s.x, n.x > 0.0) * h.x + select(s.w, s.z, n.z > 0.0) * h.y) / max(l, 1e-4);
  return mix(dot(s, vec4f(0.25)), v, saturate(l * 20.0));
}
fn tUp(side: f32, down: f32, n: vec3f) -> f32 { return select(mix(side, down, -n.y), side * (1.0 - n.y), n.y > 0.0); }
// The gain that carries a surface from the light it was shaded with to the same sky with the live bounce.
// Where the live bounce falls short of the probes', part of theirs stays: they hold light from beyond this reach
// and off other surfaces.
fn tGlow(s: vec3f, b0: vec3f, b1: vec3f, w: f32, open: f32) -> vec3f {
  let o = s + b0;
  let n = s + max(b1, b0 * tu.cs.w * open);
  if (tu.x0.x > 2.5) { return mix(vec3f(1.0), clamp(n / max(o, vec3f(1e-4)), vec3f(0.0), vec3f(8.0)), w); }
  if (tu.x0.x > 1.5) { return vec3f(1.0); }
  let g = clamp(n / max(o, vec3f(1e-4)), vec3f(0.6), vec3f(6.0));
  // a soft shoulder far up, so a fully lit field does not wash the surface out
  let l = max(dot(g, TLW), 1e-4); let x = max(l - 1.5, 0.0);
  return mix(vec3f(1.0), g * select(1.0, (1.5 + x / (1.0 + x / 2.0)) / l, x > 0.0), w);
}

const TLW = vec3f(0.2126, 0.7152, 0.0722);
fn tEdge(q: vec2f, w: f32) -> f32 { return smoothstep(0.0, w, min(min(q.x, q.y), min(1.0 - q.x, 1.0 - q.y))); }
fn tIrr(s: vec4f, n: vec3f) -> f32 { return s.x + dot(s.yzw, n); }
fn tBodyAt(q: vec3f, slab: f32) -> vec4f { return textureSampleLevel(tBody, linearSmp, vec3f((q.x + slab) / 2.0, q.y, q.z), 0.0); }
fn tVolAt(q: vec2f, h: f32, slab: f32) -> vec4f {
  // layers at ${G.VH.join(', ')} m
  var y = (h - ${G.VH[0]}) / ${(G.VH[1] - G.VH[0]).toFixed(3)};
  if (h > ${G.VH[2]}) { y = 2.0 + (h - ${G.VH[2]}) / ${(G.VH[3] - G.VH[2]).toFixed(3)}; } else if (h > ${G.VH[1]}) { y = 1.0 + (h - ${G.VH[1]}) / ${(G.VH[2] - G.VH[1]).toFixed(3)}; }
  let x = clamp(q.x, 0.5 / ${G.VN}.0, 1.0 - 0.5 / ${G.VN}.0);
  return textureSampleLevel(tV, linearSmp, vec3f((x + slab) * 0.5, (clamp(y, 0.0, 3.0) + 0.5) / 4.0, q.y), 0.0);
}
// What the fine geometry changes: x scale on sky, y scale on broad bounce, z added bounce, w sky returned by the coat.
// The broad light it acts on: tS0 sky and tB0 bounce as radiance, tU radiance per unit of bounce.
var<private> tS0: vec3f; var<private> tB0: vec3f; var<private> tU: vec3f;
var<private> tNear: f32 = 0.0;
var<private> tOcc: f32 = 1.0;
var<private> tCoatB: f32 = 0.0;
var<private> tSun: f32 = 1.0;
var<private> tCast: f32 = 0.0;
var<private> tCool: f32 = 0.0;
var<private> tHue: vec3f = vec3f(1.0);
var<private> tGnd: vec2f = vec2f(0.0);   // x shade the body lays over the snow, y its tight share
var<private> tAir: f32 = 0.0;
var<private> tMax: f32 = 1.0;
var<private> tCrev: f32 = 0.0;
var<private> tFlank: f32 = 0.0;
// Shade under the body over the finished light: sun leaves first and what remains leans to the colour of the sky.
fn tGround(c0: vec3f, fa: f32) -> vec3f {
  let c = c0 * (1.0 - tCrev * 0.7 * (1.0 - fa) * vec3f(1.1, 1.0, 0.8));
  let lost = min(tGnd.x, min(tu.g1.z, tMax));
  if (lost <= 0.001) { return c; }
  let gs = pow(1.0 - saturate(lost * tu.g1.x), 1.4);
  let lit = 1.0 - fa;
  let gk = 1.0 - saturate(lost) * mix(tu.g1.y, 0.8, saturate(tGnd.y) * 0.6);
  let l0 = max(dot(c, TLW), 1e-5);
  let ice = tu.sky.rgb / max(dot(tu.sky.rgb, TLW), 1e-5);
  let iceS = mix(vec3f(1.0), ice, 0.55 * tu.g2.x);
  let keep = fa * gk + lit * gs;
  let taken = lit * (1.0 - gs);
  let fill = taken * tu.g1.w * gk;
  var o = c * keep;
  let lo = max(dot(o, TLW), 1e-6);
  let cool = saturate((taken * 1.5 + fa * (1.0 - gk) * 1.2) * tu.g2.x);
  o = mix(o / lo, iceS, cool * 0.7) * lo + iceS * l0 * fill;
  return o;
}
// Russet fur that the warm light has pushed past its own hue is drawn back toward it.
fn tCoat(c: vec3f) -> vec3f {
  if (tFlank <= 0.0 || tu.g2.z <= 0.0) { return c; }
  let l = max(dot(c, TLW), 1e-5);
  let q = max(c, vec3f(0.0)) / max(c.r, 1e-5);
  // only the russet answers; pale fur keeps its warmth
  let k = tFlank * (1.0 - smoothstep(0.12, 0.3, q.b)) * (1.0 - smoothstep(0.4, 0.6, q.g));
  let aim = max(q, vec3f(1.0, tu.g2.w, tu.g3.z));
  let o = mix(q, aim, tu.g2.z * k);
  let x = l / tu.g3.w;
  let g = mix(1.0, tu.g2.y, k) / (1.0 + k * 0.5 * max(x - 1.0, 0.0) / (1.0 + max(x - 1.0, 0.0)));
  return select(c, o * (l * g / max(dot(o, TLW), 1e-5)), k > 0.0);
}
fn tCap(x: f32) -> f32 { let t = x / 0.5; return x / pow(1.0 + t * t * t, 1.0 / 3.0); }
fn tCapV(x: f32) -> f32 { let t = x / 0.76; return x / pow(1.0 + t * t * t, 1.0 / 3.0); }
fn tCapF(x: f32) -> f32 { let t = x / 0.47; return x / sqrt(1.0 + t * t); }
// one global weight on the optical depth that near geometry adds
fn tDeep(v: f32) -> f32 { return select(v, pow(max(v, 0.02), tu.fq.z), v < 1.0); }
fn tBroad(e: vec2f, sk: vec3f, un: vec3f) { tU = un; tS0 = sk * e.x; tB0 = un * e.y; }
fn tGain(d: vec4f) -> vec3f {
  let k = max(1.0 + (d.x - 1.0) * tu.w.y, 0.0);
  let b = max(tB0 * d.y + tU * d.z * tu.w.z, vec3f(0.0));
  // sun thrown off the coat onto the snow, in the coat's own colour
  let c0 = mix(tu.coat.rgb, vec3f(dot(tu.coat.rgb, TLW)), 0.4) * tU * tCoatB * tu.w.z;
  let c1 = mix(tu.rc.rgb, vec3f(dot(tu.rc.rgb, TLW)), 0.4) * tu.x0.yzw * tCoatB * tu.g4.z;
  let c = mix(tu.coat.rgb, vec3f(dot(tu.coat.rgb, TLW)), 0.6) * tS0 * d.w + mix(c0, c1, tu.gl.w);
  let o = tS0 + tB0;
  return select(vec3f(1.0), max((tS0 * k * tHue + b + c) / max(o, vec3f(1e-5)), vec3f(0.0)), o > vec3f(1e-5));
}
fn tApply(wp: vec3f, n: vec3f, onFox: bool, isSnow: bool, own: bool, hag: f32, bark: bool) -> vec3f {
  if (tu.w.x <= 0.0) { return vec3f(1.0); }
  if (onFox) {
    if (tu.part.w <= 0.0 || distance(wp, tu.fox.xyz) > tu.fox.w + 0.2) { return vec3f(1.0); }
    let dim = vec3f(${G.BX}.0, ${G.BY}.0, ${G.BZ}.0);
    let q = clamp((wp + n * 0.06 - tu.bx.xyz) / (tu.bx.w * dim), 0.5 / dim, 1.0 - 0.5 / dim);
    let B1 = tBodyAt(q, 1.0);
    // later exchanges between the snow and the coat above it
    let b1 = tUp(tSide(tBodyAt(q, 0.0), n), B1.x, n) / (1.0 - 0.9 * 0.3 * (0.5 - 0.5 * n.y));
    // sky off the snow under the body: what the body hides from that snow and from this face. The coat's own
    // occlusion already holds most of the second.
    let low = 0.5 - 0.5 * n.y;
    let kept = mix(B1.z, B1.y, saturate(-n.y));
    let s = tS0 * clamp(1.0 - (1.0 - kept) * low * 0.4, 0.8, 1.0);
    let g0 = select(vec3f(1.0), clamp((s + tB0) / max(tS0 + tB0, vec3f(1e-4)), vec3f(0.0), vec3f(1.0)), tS0 + tB0 > vec3f(1e-4));
    // the share kept of the probes' bounce takes the same colour, so the coat does not split in two
    let kept0 = tu.gc.rgb / max(dot(tu.gc.rgb, TLW), 1e-5) * dot(tB0, TLW) * tu.cs.w * mix(1.0, B1.w, low);
    let g = tGlow(max(s, vec3f(0.0)), tB0, max(tu.gc.rgb * b1, kept0), 1.0, 0.0) * g0;
    // flanks take less of the bounce than faces turned down to the snow
    let upw = 1.0 - smoothstep(0.0, 0.7, -n.y);
    tFlank = mix(1.0, tu.g3.x, smoothstep(0.0, 0.7, -n.y)) * min(tu.w.x * tu.part.w, 1.0);
    let fw = 1.0 - tu.gc.w * upw * (1.0 - tu.g6.x);
    let gf = select(g * select(vec3f(1.0), clamp((s + tB0 * fw) / max(s + tB0, vec3f(1e-4)), vec3f(0.0), vec3f(1.0)), s + tB0 > vec3f(1e-4)), g, tu.x0.x > 1.5 && tu.x0.x < 2.5);
    return mix(vec3f(1.0), mix(g0, gf, tu.gl.w), tu.w.x * tu.part.w);
  }
  var d = vec4f(1.0, 1.0, 0.0, 0.0);
  let rq = (wp.xz - tu.rl.xy) * tu.rl.zw;
  let inR = all(rq > vec2f(0.0)) && all(rq < vec2f(1.0));
  var r = vec4f(1.0, 0.0, wp.y - hag, 0.0);
  if (inR) { r = textureSampleLevel(tR, linearSmp, rq, 0.0); }
  var lift = wp.y - r.z;
  if (isSnow && (!own || lift < 0.15)) {
    if (inR) {
      let w = tu.part.y * (1.0 - smoothstep(0.2, 0.4, lift));
      let r1 = textureSampleLevel(tR1, linearSmp, rq, 0.0);
      let kw = tDeep(1.0 - max(r1.x * 0.65, r1.y * 0.42));
      // bounce between drifts follows the sun that reaches them now
      let lit = saturate(dot(tWideAt(wp.xz, 0.25), vec4f(0.5)) / (0.9 * tu.ref0.z));
      d.x = mix(1.0, r.x * kw, w); d.y = mix(1.0, kw, w); d.z = r.y * w * lit * tu.rc.w; tOcc = saturate(d.x);
      tCast = tCap(1.0 - (1.0 - saturate(r1.z * tu.ref0.x * 0.85)) * (1.0 - saturate(max(r1.y, r1.w * 0.8) * tu.ref0.y))) * w * tu.w.x;
    }
    let sq = (wp.xz - tu.sn.xy) * tu.sn.zw;
    if (all(sq > vec2f(0.0)) && all(sq < vec2f(1.0))) {
      let m = textureSampleLevel(tS, linearSmp, sq, 0.0);
      lift = wp.y - m.w;
      tAir = smoothstep(0.06, 0.16, lift);
      let w = min(m.z, 1.0) * tu.part.z * (1.0 - smoothstep(0.12, 0.3, abs(lift)));
      // crevices between clods of spoil keep their form in sun too
      tCrev = saturate(m.z - 1.0) * saturate(1.0 - m.x) * w * min(tu.w.x, 1.0);
      d.x *= mix(1.0, m.x, w); d.z += m.y * w * select(1.0, tu.rc.w, m.y > 0.0);
    }
    let fq = (wp.xz - tu.fg.xy) / tu.fg.z; let fe = tEdge(fq, 0.05);
    if (fe > 0.0 && tu.part.x > 0.0) {
      let lim = (tu.coat.w - 0.5) / ${G.FN}.0;
      let uv = min(fq * tu.fg.w, vec2f(lim)) * vec2f(0.5, 1.0);
      let F = textureSampleLevel(tF, linearSmp, uv, 0.0);
      let F1 = textureSampleLevel(tF, linearSmp, uv + vec2f(0.5, 0.0), 0.0);
      // snow thrown above the surface takes none of this
      let w = fe * tu.part.x * (1.0 - smoothstep(0.08, 0.2, wp.y - F.w));
      tAir = max(tAir, fe * smoothstep(0.06, 0.16, wp.y - F.w));
      // light scattered through the pack still reaches the deepest spot under the body
      let v = 1.0 - tCapV(1.0 - tDeep(max(1.0 - F.x * w, 0.0)));
      tNear = fe; d = vec4f(d.x * v, v, d.z * v * v, F.y * w); tCoatB = F.z * w; tCool = (1.0 - v) * tu.w.x;
      // the key is warmer than the dome, so what is left where the body hides the key leans to the dome's colour
      let ks = tu.kh.w;
      if (ks > 0.01 && ks < 0.99) {
        let lk = saturate(F1.y * w / ks); let lr = saturate((F.x - F1.y) * w / (1.0 - ks));
        let left = (1.0 - tu.kh.rgb) * (1.0 - lr) + tu.kh.rgb * (1.0 - lk);
        let ll = dot(left * tS0, TLW) / max(dot(tS0, TLW), 1e-5);
        tHue = clamp(left / max(ll, 0.05), vec3f(0.6), vec3f(1.6));
      }
      tSun = 1.0 - F1.x * w * tu.fq.w * tu.w.x;
      let lost = 1.0 - (1.0 - saturate(F1.z * tu.ref0.x)) * (1.0 - saturate(F1.w * mix(1.0, F1.w, 0.35) * tu.ref0.y));
      // one shadow: where traced sun is already gone the soft key adds less
      let on = step(0.001, tu.g0.x);
      tCast = max(tCast, tCapF(lost) * w * tu.w.x * mix(0.6, 1.0, tSun) * (1.0 - on));
      let gO = 1.0 - exp(-max(F.x - tu.g4.y, 0.0) * tu.g0.y);
      let gT = 1.0 - exp(-pow(max(F1.w, 1e-4), tu.g4.x) * tu.g0.z);
      let gC = saturate(F1.z * tu.g0.w);
      let inH = tu.g5.w * (1.0 - smoothstep(tu.g5.z * 0.6, tu.g5.z, distance(wp.xz, tu.g5.xy)));
      tMax = mix(tu.g1.z, tu.g4.w, saturate(inH * 2.5));
      tGnd = vec2f(1.0 - (1.0 - gO) * (1.0 - gT) * (1.0 - gC), gT) * w * min(tu.w.x, 1.0) * tu.g0.x * (1.0 - inH);
      tOcc = min(tOcc, v);
    }
  } else if (inR && lift < 1.6 && tu.part.y > 0.0) {
    let vq = (wp.xz + n.xz * 0.08 - tu.rl.xy) * tu.rl.zw;
    let w = tu.part.y * tEdge(vq, 0.05) * (1.0 - smoothstep(1.0, 1.6, lift));
    let ds = tIrr(tVolAt(vq, lift, 0.0), n) * w;
    var kv = pow(max(1.0 + min(ds, 0.0), 0.2), tu.fq.z * 0.9) + max(ds, 0.0);
    if (bark && lift < 0.5) {
      // the bark side of the same seam
      let sm = textureSampleLevel(tR1, linearSmp, rq, 0.0).w * (1.0 - smoothstep(0.0, 0.4, lift)) * w;
      kv *= 1.0 - 0.35 * sm;
      tCast = tCap(sm * tu.ref0.y * 0.5) * tu.w.x;
    }
    tOcc = saturate(kv); d = vec4f(kv, min(kv, 1.0), 0.0, 0.0);
  } else { return vec3f(1.0); }
  return mix(vec3f(1.0), clamp(tGain(d), vec3f(0.15), vec3f(select(3.0, 8.0, tCoatB > 0.0))), tu.w.x);
}
// The indirect share of a pixel. Inside hollows the ground shader exports less of its ambient share
// (0.55, down to half of that in deep prints).
fn tShare(frac: f32, moved: f32) -> f32 { return saturate(frac / mix(tu.sky.w, 0.45, moved)); }
`;

const HOST_VIEW = /if \(flP\(91\)\.w > 0\.0\) \{ return vec4f\((.*), 1\.0\); \}/;
export const hasHost = (code) => code.includes('var ge = vec2f(0.0)') && code.includes('let gw = GP.w');

export function patchApply(code) {
  const rep = (a, b, must = true) => {
    if (!code.includes(a)) {
      if (must) throw new Error('trace: anchor missing: ' + a.slice(0, 50));
      return false;
    }
    code = code.replace(a, () => b);
    return true;
  };
  const cut = (a, b, mid) => {
    const i = code.indexOf(a),
      j = i < 0 ? -1 : code.indexOf(b, i);
    if (i < 0 || j < 0) throw new Error('trace: span missing: ' + a.slice(0, 50));
    code = code.slice(0, i) + mid + code.slice(j);
  };
  const host = hasHost(code);
  rep(
    '@fragment fn fsMain(i: FSOut) -> @location(0) vec4f {',
    APPLY + '\n@fragment fn fsMain(i: FSOut) -> @location(0) vec4f {',
  );
  cut(
    '  let hdim = vec2i(textureDimensions(aoTex));',
    '  let wp = worldFromDepth(i.uv, d);',
    '  var ao = 1.0; var bnV = nv;\n  let bnW = nw;\n',
  );
  code = code.replace(/  let skyB = skyIrradiance\(bnW\);\n  let dirW = clamp\(skyB[^\n]*\n[^\n]*dirW[^\n]*\n/, '');
  const broad = host
    ? `  if (gw > 0.0) { tBroad(ge, flP(52).rgb, flP(91).rgb * tu.ref0.z); }
  else if (onFox && tu.ref0.w > 0.5) { let p2 = 1.5 * nw.y * nw.y - 0.5; tBroad(max(vec2f(tIrr(tu.fs, nw) + tu.fq.x * p2, tIrr(tu.fb, nw) + tu.fq.y * p2), vec2f(0.0)), tu.cs.rgb, tu.cb.rgb * tu.ref0.z); }
  else { tBroad(vec2f(1.0, 0.0), tu.sky.rgb, tu.sun.rgb); }`
    : `  tBroad(select(vec2f(1.0, select(0.45 * (1.0 - nw.y) * 0.5, 0.0, isSnow)), vec2f(1.0, 0.45 * (1.0 - nw.y)), onFox), tu.sky.rgb, tu.sun.rgb);`;
  cut(
    '  let onFox = isFur || (matClass < 0.25 && !own);',
    '  let k = mix(vec3f(1.0), aoC, frac);',
    `  let onFox = isFur || (matClass < 0.25 && !own);
  let isSnow = matClass > 0.75 && matClass < 1.5;
  var fo = vec3f(0.0);
${broad}
  var tg = tApply(wp, nw, onFox, isSnow, own, hag, own && matClass > 2.5);
  if (tAir > 0.0 && tu.g3.y > 0.0 && tu.gl.w > 0.0 && tu.w.x > 0.0) {
    // snow thrown clear of the ground takes the sun bounced off the snow below it
    let dim = vec3f(${G.BX}.0, ${G.BY}.0, ${G.BZ}.0);
    let q0 = (wp - tu.bx.xyz) / (tu.bx.w * dim);
    let inB = tEdge(q0.xz, 0.15) * smoothstep(0.0, 0.15, min(q0.y, 1.0 - q0.y));
    let W4 = tWideAt(wp.xz, hag);
    var b1 = tUp(tSide(W4, nw), dot(W4, vec4f(0.5)), nw);
    if (inB > 0.0) {
      let q = clamp(q0, 0.5 / dim, 1.0 - 0.5 / dim);
      b1 = mix(b1, tUp(tSide(tBodyAt(q, 0.0), nw), tBodyAt(q, 1.0).x, nw), inB);
    }
    tg *= tGlow(tS0, tB0, tu.gl.rgb * b1, tAir * tu.g3.y * tu.gl.w * min(tu.w.x, 1.0), 1.2);
  }
  if (!onFox && !(isSnow && (!own || hag < 0.25)) && dc < 90.0 && tu.gl.w > 0.0 && tu.w.x > 0.0) {
    // bark, brush and snow lying on wood take the sun bounced off the snow in front of them
    let at = wp.xz + nw.xz * 0.3;
    let wq = (at - tu.lw.xy) / tu.lw.z;
    var ww = tEdge(wq, 0.12) * tu.gl.w * tu.w.x;
    var hw = 0.0;
    if (ww > 0.0) { hw = max(wp.y - lsTap(tL, linearSmp, at, vec4f(1e6, 1e6, 1.0, 1.0), tu.lw).y, 0.0); ww *= 1.0 - smoothstep(4.0, 8.0, hw); }
    if (ww > 0.0) {
      let W4 = tWideAt(at, hw);
      let b1 = tUp(tSide(W4, nw), dot(W4, vec4f(0.5)), nw) * mix(0.6, 1.0, tOcc);
      tg *= tGlow(tS0, tB0, tu.gl.rgb * b1, ww * select(0.6, 1.0, matClass > 2.5), 1.2);
    }
  }
  let nearFox = tNear;
  ao = tOcc;
  fo.x = 1.0 - tOcc;
  let tfa = select(frac, tShare(frac, moved), isSnow && exported);
  // The passes after this one split each pixel into its two shares by one fraction and colour each apart.
  // Both shares change here in that same split, and the fraction handed on follows them.
  let tfa0 = select(frac, saturate(frac / 0.8), isSnow);
  let tA0 = col.rgb * mix(vec3f(1.0), aoC, frac / max(tfa0, 1e-4)) * tfa0;
  let tD0 = col.rgb * (1.0 - tfa0);
  let tA1 = max(tA0 + (tA0 + tD0 * saturate((tfa - tfa0) / max(1.0 - tfa0, 1e-4))) * (tg - 1.0), vec3f(0.0));
  var tA2 = tA1; var tD1 = tD0;
  if (tSun < 1.0 || tCast > 0.0) {
    // what the sun leaves behind has the colour of the sky on snow
    let la = dot(tA1, lw); let hue = tu.sky.rgb / max(dot(tu.sky.rgb, lw), 1e-5) * aoC * tg;
    let own_ = mix(tA1, hue / max(dot(hue, lw), 1e-6) * la, 1.0 - smoothstep(0.85, 1.0, tfa0));
    tA2 = mix(tA1, own_, 1.0 - tSun * (1.0 - tCast)); tD1 = tD0 * tSun;
  }
  // the broad key's shadow takes direct sun first, so what remains leans to the colour of shade
  tD1 *= 1.0 - tCast; tA2 *= 1.0 - tCast * 0.7 * mix(0.8, tu.cb.w, tNear);
  // what light is left in that shadow has crossed ice and leans cool
  let tOut = max((tA2 + tD1) * mix(vec3f(1.0), vec3f(0.88, 1.0, 1.22), select(0.0, saturate(max(tCast * 1.8, tCool * 1.2 * tu.cb.w)), isSnow)), vec3f(0.0));
  let tl0 = dot(tA0 + tD0, lw); let tl1 = dot(tA2 + tD1, lw);
  let tfa1 = select(tfa0, saturate(dot(tA2, lw) / max(tl1, 1e-6)), tl1 > 1e-6 && tl0 > 1e-6 && (tSun < 1.0 || tCast > 0.0 || any(tg != vec3f(1.0))));
`,
  );
  rep(
    '  let k = mix(vec3f(1.0), aoC, frac);',
    '  let k = select(mix(vec3f(1.0), aoC, frac), tOut / max(col.rgb, vec3f(1e-6)), col.rgb > vec3f(1e-6));',
  );
  rep('rlComp(outc, select(frac, saturate(frac / 0.8), isSnow),', 'rlComp(outc, tfa1,', false);
  rep('let fa = select(frac, saturate(frac / 0.8), isSnow);', 'let fa = tfa1;', false);
  cut('  var fcast = vec3f(1.0);', '  var outc = col.rgb * kk;', '  var fcast = vec3f(1.0);\n');
  {
    const z = code.lastIndexOf('  return vec4f(outc, 1.0);');
    if (z < 0) throw new Error('trace: end missing');
    code = code.slice(0, z) + '  if (tu.x0.x >= 0.0) { outc = tCoat(tGround(outc, tfa1)); }\n' + code.slice(z);
  }
  const own =
    '  if (tu.w.w > 9.5) { return vec4f(vec3f(lsTap(tL, linearSmp, wp.xz, tu.ln, tu.lw).z * 0.8), 1.0); }\n  if (tu.w.w > 8.5) { return vec4f(tg * (1.0 - tCast) * mix(1.0, tSun, 0.5) * 0.4, 1.0); }\n';
  if (host && HOST_VIEW.test(code))
    code = code.replace(HOST_VIEW, (m, e) => `${own}  if (flP(91).w > 0.0) { return vec4f((${e}) * tg, 1.0); }`);
  else {
    const i = code.lastIndexOf('  return vec4f(outc, 1.0);');
    if (i < 0) throw new Error('trace: end missing');
    code =
      code.slice(0, i) +
      own +
      `  if (tu.w.w > 0.5) { return vec4f(max(tA1, vec3f(0.0)) * select(vec3f(1.0), flP(95).rgb, isSnow && flP(92).x > 0.0), 1.0); }\n` +
      code.slice(i);
  }
  return code;
}
