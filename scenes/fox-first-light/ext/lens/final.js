import { FINAL_WGSL as BASE } from '../../modules/post/final.js';
import { DOF_COMPOSITE_WGSL } from '../../modules/post/dof.js';
import { XU, LCOC, sub, between } from './common.js';

const COMP =
  LCOC +
  XU +
  /* wgsl */ `
@group(1) @binding(12) var lensAux: texture_2d<f32>;
const LENS_BN = 0.391;
var<private> lensZ: f32 = 0.0;     // mean raw CoC (full-res px) of the defocused layer under this pixel
var<private> lensSubj: f32 = 0.0;  // resolved subject coverage
fn lensDepth(t: texture_depth_2d, q: vec2i) -> f32 { return textureLoad(t, q, 0); }
fn lensRad(a: f32) -> f32 { return lfar(max(a, 0.0)); }
fn dofComposite(p: vec2i, uv: vec2f, c0: vec3f, cov: f32, ncov: f32) -> vec4f {
  lensSubj = textureLoad(lensAux, p, 0).w;
  if (U.g.w < 0.5) { return vec4f(c0, 0.0); }
  let near = textureSampleLevel(dofNear, linearSmp, uv, 0.0);
  var col = c0; var blur = 0.0;
  let raw = lraw(lensDepth(dofDepth, lin(p, textureDimensions(dofDepth))));
  let sc = X.c.y / 1080.0;
  // gentle onset of defocus at full resolution
  let ac = abs(lshape(raw));
  let onset = smoothstep(0.4 * sc, 1.4 * sc, ac) * X.d.w * cov;
  var c1 = c0;
  if (onset > 0.02) {
    let r = clamp(ac, 0.6, 2.2) * X.c.zw;
    let a4 = cov + ncov;
    var acc = vec4f(c0, 1.0);
    for (var k = 0; k < 4; k++) {
      let o = vec2f(select(-0.92, 0.92, (k & 1) == 1), select(-0.38, 0.38, (k & 2) == 2));
      let s = textureSampleLevel(dofColor, linearSmp, uv + select(o, vec2f(-o.y, o.x), k == 1 || k == 2) * r, 0.0);
      let w = sat1(1.0 - abs(s.a - a4) * 2.0);
      acc += vec4f(s.rgb * w, w);
    }
    c1 = mix(c0, acc.rgb / acc.w, onset);
    col = c1; blur = ac * onset;
  }
  if (cov < 0.998) {
    let coc = lensRad(raw) * 0.5;
    var fa = vec4f(0.0); var fw = 0.0;
    let edge = sat1(cov * 8.0 + step(coc, 0.4));
    // where the four texels agree the weighted fetch equals one bilinear fetch
    let hp = uv * U.i.xy - 0.5;
    let hb = vec2i(floor(hp));
    let ga = textureGather(3, dofFar, dofGather, (vec2f(hb) + 1.0) * U.i.zw);
    let gmin = min(min(ga.x, ga.y), min(ga.z, ga.w));
    let gdev = abs(vec4f(lensRad(ga.x * 2.0), lensRad(ga.y * 2.0), lensRad(ga.z * 2.0), lensRad(ga.w * 2.0)) * 0.5 - coc);
    if (gmin > 0.45 && (edge >= 1.0 || max(max(gdev.x, gdev.y), max(gdev.z, gdev.w)) < 0.75)) {
      fa = textureSampleLevel(dofFar, linearSmp, uv, 0.0); fw = 1.0;
    } else {
    let hf = fract(hp);
    let hdim = vec2i(textureDimensions(dofFar)) - 1;
    for (var k = 0; k < 4; k++) {
      let o = vec2i(k & 1, k >> 1);
      let f = textureLoad(dofFar, clamp(hb + o, vec2i(0), hdim), 0);
      let bw = select(1.0 - hf.x, hf.x, o.x == 1) * select(1.0 - hf.y, hf.y, o.y == 1) + 1e-3;
      let m1 = 1.0 / (1.0 + max(abs(lensRad(f.a * 2.0) * 0.5 - coc) - 0.75, 0.0) * 1.5);
      let w = bw * mix(m1, 1.0, edge) * smoothstep(0.2, 0.45, f.a);
      fa += f * w; fw += w;
    }
    }
    if (fw > 1e-4) {
      let fb = fa / fw;
      let open = 1.0 - cov;
      lensZ = fb.a * 2.0;
      col = mix(fb.rgb, c1, cov);
      if (cov > 0.002 && U.l.y > 0.0) {
        let fs = textureSampleLevel(dofFarS, linearSmp, uv, 0.0);
        let ok = smoothstep(0.6, 1.2, fs.a) * smoothstep(1.5, 3.0, fb.a);
        let un = max(c1 + open * (fb.rgb - fs.rgb), vec3f(0.0));
        col = mix(col, mix(fb.rgb, un, smoothstep(0.0, 0.25, cov)), ok * U.l.y);
      }
      blur = max(blur, open * lensRad(fb.a * 2.0));
    }
  }
  var a = near.a;
  if (a > 0.0) { a = max(a, ncov * sat1(a * 1.5)); }
  col = mix(col, near.rgb, a);
  return vec4f(col, max(blur, a * 8.0));
}
fn lensT() -> f32 { return 1.0 - X.g.y * sat1(lensSubj); }
fn lensRamp(a: f32, b: f32, s: f32, x: f32) -> f32 { let m = 0.5 * (a + b); let h = 0.5 * (b - a) * (1.0 + s * X.a.w * lensT()); return smoothstep(m - h, m + h, x); }
fn lensClip(x: f32, a: f32) -> f32 { return mix(clamp(x, -a, a), a * 1.25 * tanh(x / (a * 1.25)), X.a.w); }
fn lensRoll(x: vec3f) -> vec3f { let k = 0.78; let r = 1.0 - k; return select(x, k + r * (1.0 - exp(-(x - k) / r)), x > vec3f(k)); }
`;

export function lensFinal() {
  let s = BASE;
  s = sub(s, DOF_COMPOSITE_WGSL, COMP);
  s = sub(
    s,
    'let coat = smoothstep(0.30, 0.45, red) * smoothstep(-5.0, -3.4, ev) * (1.0 - smoothstep(-1.2, 0.6, ev)) * (1.0 - far);',
    'let coat = lensRamp(0.30, 0.45, 0.6, red) * smoothstep(-5.0, -3.4, ev) * (1.0 - lensRamp(-1.2, 0.6, 0.6, ev)) * (1.0 - far);',
  );
  s = sub(
    s,
    'c *= exp2(G.sep.y * mid * clamp(ev - G.haze.w * 0.6, -0.8, 0.8));',
    'c *= exp2(G.sep.y * mid * lensClip(ev - G.haze.w * 0.6, 0.8));',
  );
  s = sub(
    s,
    'var hc = c * exp2(G.haze.x * clamp(hev + 0.15, -0.7, 0.7));',
    'var hc = c * exp2(G.haze.x * lensClip(hev + 0.15, 0.7));',
  );
  s = sub(s, 'let hglow = smoothstep(-0.15, 0.45, hev);', 'let hglow = lensRamp(-0.15, 0.45, 0.8, hev);');
  s = sub(
    s,
    'let snow = (1.0 - smoothstep(0.22, 0.42, warm)) * smoothstep(-0.6, 0.5, ev);',
    'let snow = (1.0 - lensRamp(0.22, 0.42, 0.4, warm)) * lensRamp(-0.6, 0.5, 0.5, ev);',
  );
  s = sub(
    s,
    'c *= mix(1.0, snowGain, snow);',
    '// sunlit snow keeps part of the lift, so its brightest tones go on separating\n  c *= mix(1.0, snowGain, max(snow, X.a.z * lensT() * 0.4 * smoothstep(1.0, 2.8, ev) * (1.0 - smoothstep(0.5, 0.7, warm))));',
  );
  s = sub(
    s,
    'var v = agxEncode(c);',
    `// lens: background recession, subject presence, open toe
  let lensBg = sat1(far + mid * 0.7);
  c = sat3(c, 1.0 + X.f.y * lensBg) * exp2(X.f.x * lensBg);
  if (lensSubj > 0.0) {
    let rim = X.e.y * lensSubj * smoothstep(0.2, 0.4, warm) * smoothstep(0.4, 2.2, ev);
    c *= exp2(-0.4 * rim + X.f.w * lensSubj * (1.0 - smoothstep(-4.5, -2.2, ev))) * mix(vec3f(1.0), vec3f(1.05, 0.99, 0.93), rim);
    c = sat3(c, 1.0 + X.f.z * lensSubj);
  }
  let lensEv = log2(max(luma(c), 1e-6) / 0.18);
  let lensToe = X.a.y * lensT();
  c *= exp2(lensToe * 0.5 * (1.0 - smoothstep(-4.0, -1.3, lensEv)));
  var v = agxEncode(c);`,
  );
  s = sub(
    s,
    'let k = select(G.look.x * G.look2.w, G.look.x, lc > 0.5);',
    'let k = mix(G.look.x * mix(G.look2.w, 1.0, smoothstep(0.4, 0.6, lc)), G.look.x * 0.85, sat1(lensToe * 0.4) * (1.0 - smoothstep(0.15, 0.4, lc)));',
  );
  s = sub(
    s,
    'lin = max(lin - G.tone.x, vec3f(0.0)) / (1.0 - G.tone.x);',
    'let lensBp = G.tone.x * mix(1.0, 0.4, sat1(lensToe));\n  lin = max(lin - lensBp, vec3f(0.0)) / (1.0 - lensBp);',
  );
  s = sub(
    s,
    'var o = srgbOetf(clamp(lin, vec3f(0.0), vec3f(1.0)));',
    'lin = mix(clamp(lin, vec3f(0.0), vec3f(1.0)), lensRoll(lin * 1.04), sat1(X.a.z * lensT()));\n  var o = srgbOetf(clamp(lin, vec3f(0.0), vec3f(1.0)));',
  );
  s = sub(s, 'let fbc = textureSampleLevel(dofFar, linearSmp, uv, 0.0).a * 2.0;', 'let fbc = lensZ;');
  const MW = 'mid = (1.0 - cov) * smoothstep(U.b.x * 1.04, U.b.x * 1.3, zr) * (1.0 - far);';
  s = sub(
    s,
    MW,
    MW +
      `
    if (lensZ > 0.0) {
      let zb = U.b.x / max(1.0 - lensZ / max(U.b.y, 1e-3), 0.02);
      let fb2 = (1.0 - cov) * smoothstep(U.f.z, U.f.w, zb);
      let mb2 = (1.0 - cov) * smoothstep(U.b.x * 1.04, U.b.x * 1.3, zb) * (1.0 - fb2);
      far = mix(far, fb2, X.g.w); mid = mix(mid, mb2, X.g.w);
    }`,
  );
  s = sub(
    s,
    'let wgt = -amp * 0.16 * shAmt;',
    'let wgt = max(-amp * 0.16 * shAmt * mix(1.0, X.g.x, sat1(lensSubj)), vec3f(-0.22));',
  );
  s = sub(s, 'c *= exp2(d * k);', `c *= exp2(d * k * (1.0 + X.e.x * lensSubj));`);
  s = sub(
    s,
    '// ---- veiling glare from the sun, on or off screen ----',
    `{
    // calm the defocused background toward its broad mean
    let bgw = sat1(far + mid) * X.b.x;
    if (bgw > 0.0) { let dd = log2(max(luma(c), 1e-5) / max(luma(bl) * LENS_BN, 1e-5)); c *= exp2(-bgw * clamp(dd, -1.5, 1.5)); }
  }
  // ---- veiling glare from the sun, on or off screen ----`,
  );
  s = sub(
    s,
    'c += add;',
    `c += add;
  // highlight diffusion, as through a light mist filter
  { let lb = max(luma(bl), 1e-5); let hb = max(lb * LENS_BN * U.a.x - 0.3, 0.0); c += bl / lb * (hb / (1.0 + hb)) / max(U.a.x, 1e-4) * X.b.y * vec3f(1.04, 1.0, 0.95); }`,
  );
  s = sub(
    s,
    'c *= mix(1.0, cos2 * cos2, G.coat2.z) * (1.0 - G.misc.x * rn * rn * rn);',
    'c *= mix(1.0, cos2 * cos2, G.coat2.z) * (1.0 - G.misc.x * rn * rn * rn) * exp2(-X.b.w * rn * rn * rn);',
  );
  s = sub(
    s,
    'let sig = sqrt(G.misc.z + G.misc.y * max(c, vec3f(0.0)));',
    `let sig = sqrt(G.misc.z + G.misc.y * max(c, vec3f(0.0))) * X.b.z;
    let gq = (vec2f(p) + 0.5) / 1.7; let gi = vec2u(gq); let gf = fract(gq); let gs = u32(U.c.w) * 2u + 101u;
    let gn = mix(mix(rnd3(gi, gs).x, rnd3(gi + vec2u(1, 0), gs).x, gf.x), mix(rnd3(gi + vec2u(0, 1), gs).x, rnd3(gi + vec2u(1, 1), gs).x, gf.x), gf.y) - 0.5;`,
  );
  s = sub(
    s,
    'c = max(c + sig * (vec3f(g) * 0.85 + gc * 0.35), vec3f(0.0));',
    'c = max(c + sig * (vec3f(g * 0.55 + gn * 3.2) + gc * 0.25), vec3f(0.0));',
  );
  s = sub(
    s,
    '// triangular dither, 1 LSB',
    'if (X.e.w > 0.5) { o = vec3f(far, mid, lensSubj); }\n  // triangular dither, 1 LSB',
  );
  return s;
}
