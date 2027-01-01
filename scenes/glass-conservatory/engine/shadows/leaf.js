import { SSV } from './params.js';

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

function taps(n, rot, acc, layer) {
  const step = [5, 3, 7, 1].find((k) => gcd(k, n) === 1);
  return Array.from({ length: n }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / n),
      a = i * 2.39996323 + rot;
    const x = (r * Math.cos(a)).toFixed(4),
      y = (r * Math.sin(a)).toFixed(4),
      f = ((((i * step) % n) + 0.5) / n).toFixed(3);
    return `{ let o = vec2f(${x}, ${y}) * r; ${acc} += ssvHalfCmp(c.xy + o * F.ssvA.zw, ${layer}, z0 - ${f} * ramp + dot(g, o)); }`;
  }).join('\n  ');
}

const N = SSV.leafTaps,
  M = SSV.leafStopTaps;

export const LEAF_WGSL = /* wgsl */ `
var<private> ssvLeaf: f32 = 0.0;
fn ssvHalfCmp(uv: vec2f, l: i32, z: f32) -> f32 {
  return textureSampleCompareLevel(ssvSolid, shadowSamp, uv, l, min(z * F.ssvB.z, 0.9999));
}

fn ssvLeafLit(wp: vec3f, gn: vec3f, b: f32) -> f32 {
  let c = ssvCoord(wp);
  if (!ssvInside(c)) { return 1.0; }
  let nl = abs(dot(gn, F.sunDir.xyz));
  let g = clamp(vec2f(dot(gn, F.ssvX.xyz), dot(gn, F.ssvY.xyz)) / max(nl, 0.5), vec2f(-2.0), vec2f(2.0)) * F.ssvB.x;
  let k = mix(${SSV.leafLitFade.toFixed(3)}, 1.0, b) * mix(${SSV.leafGrazing.toFixed(2)}, 1.0, smoothstep(0.1, 0.5, nl));
  let z0 = c.z - F.ssvG.z * k;
  let r = mix(F.ssvG.y, F.ssvG.x, b);
  var ramp = F.ssvG.w * k;
  var v = 0.0;
  ${taps(N, 0.3, 'v', 1)}
  v /= ${N}.0;
  if (b <= 0.0 || v > 0.999) { return mix(1.0, v, F.sunColor.w); }
  ramp += F.ssvH.w;
  var e = 0.0;
  ${taps(M, 1.4, 'e', 2)}
  e /= ${M}.0;
  return mix(1.0, v + b * F.ssvH.x * max(e - v, 0.0), F.sunColor.w);
}
`;
