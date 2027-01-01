import { TAA_WGSL } from '../../modules/post/taa.js';
import { COC } from '../../modules/post/common.js';
import { taaU } from '../../modules/post/perf_upscale.js';
import { LCOC, LC, sub } from './common.js';

export function lensTaa(up) {
  let s = sub(TAA_WGSL, COC, LCOC);
  s = sub(
    s,
    'var fcov = fcur;',
    `var fcov = fcur;
  let furNow = select(0.0, 1.0, abs(textureLoad(normTex, bestP, 0).w - 2.0) < 0.25);
  var fur = furNow;`,
  );
  s = sub(
    s,
    'fcov = mix(clamp(HA, fmn, fmx), fcur, wc / max(wc + wh, 1e-5));',
    `fcov = mix(clamp(HA, fmn, fmx), fcur, wc / max(wc + wh, 1e-5));
    fur = mix(textureLoad(histAux, clamp(vec2i(huv * size), vec2i(0), vec2i(size) - 1), 0).w, furNow, max(a2, 0.1));`,
  );
  s = sub(s, 'o.aux = vec4f(bestD, age, min(speed, 64.0), 0.0);', 'o.aux = vec4f(bestD, age, min(speed, 64.0), fur);');
  return up ? taaU(s, 2.0, 1.0) : s;
}

export const COV_WGSL =
  LC +
  /* wgsl */ `
@group(1) @binding(0) var colTex: texture_2d<f32>;
@group(1) @binding(1) var depthTex: texture_depth_2d;
@group(1) @binding(2) var normTex: texture_2d<f32>;
struct O2 { @location(0) c: vec4f, @location(1) a: vec4f };
@fragment fn fsMain(i: FSOut) -> O2 {
  let dim = textureDimensions(depthTex);
  let q = clamp(vec2i(i.uv * vec2f(dim)), vec2i(0), vec2i(dim) - 1);
  var a = 0.0; var best = 0.0; var bq = q;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let t = clamp(q + vec2i(x, y), vec2i(0), vec2i(dim) - 1);
    let d = textureLoad(depthTex, t, 0);
    a += layD(d) * f32((2 - abs(x)) * (2 - abs(y)));
    if (d > best) { best = d; bq = t; }
  } }
  var o: O2;
  o.c = vec4f(sanitize(textureSampleLevel(colTex, linearSmp, i.uv, 0.0).rgb), a / 16.0);
  o.a = vec4f(best, 1.0, 0.0, select(0.0, 1.0, abs(textureLoad(normTex, bq, 0).w - 2.0) < 0.25));
  return o;
}`;
