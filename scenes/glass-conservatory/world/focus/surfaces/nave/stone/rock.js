import { L, FONT_PTS } from '../../../../layout.js';
import { COMMON, f, tight, before } from './common.js';

const A1 = '  var n = Q.n; rough += Q.r;',
  A2 = '  s.albedo = max(alb, vec3f(0.0));';

export function rockMaterial(m, K, tex) {
  const LG = tex.naveStoneGrow;
  const body = /* wgsl */ `
let nrK = select(0.0, clamp(srfNaveStoneK(), 0.0, 1.5), fpx > 0.0 && gVary.x < -0.5);
var nrCap = 0.0; var nrBand = 0.0; var nrG = vec3f(0.0); var nrH = 0.5; var nrSh = 0.0; var nrT = 0.0;
if (nrK > 0.0) {
  let kR = srfNaveStoneT(4) * nrK; let kM = srfNaveStoneT(5) * nrK; let k1 = min(kR, 1.0);
  let old = gVary.x < -3.0;
  let pond = select(saturate(-gVary.z), saturate(-gVary.z - 2.0), old);
  let edge = clamp(fpx * 10.0, 0.02, 0.2);
  let lod = srfNaveStoneLod(fpx, 1024.0 / 1.3);
  let G = srfNaveStoneTri(wp / 1.2, si.n, ${LG}, lod + 0.1);
  let own = fract(rnd * 7.77 + 0.31); let own2 = fract(rnd * 3.91 + 0.57);
  let side = 1.0 - smoothstep(0.6, 0.9, abs(si.n.y));
  if (old && kR > 0.0) {
    let bh = (wp.y - dot(wp.xz, vec2f(0.1, -0.13)) + (A.g - 0.5) * 0.06 + (G.h.x - 0.5) * 0.01) / 0.14;
    let bi = floor(bh); let bf = fract(bh); let br = hash11(bi + 3.7);
    let along = tnoise(vec2f((wp.x * 0.8 - wp.z * 0.6) * 0.5, bi * 0.37));
    let on = side * step(0.35, br) * smoothstep(0.35, 0.6, along) * kR;
    let bw = 0.04 + fpx * 7.0;
    let seam = (1.0 - smoothstep(0.0, bw + 0.06, bf)) * on;
    let lip = smoothstep(0.8, 1.0, bf) * on;
    alb *= 1.0 + (br - 0.5) * 0.3 * on - seam * 0.35 + lip * 0.12;
    nrG.y += seam * 0.5 - lip * 0.5;
    nrSh = seam * 0.4;
  }
  let splash = 1.0 - smoothstep(0.5, 2.5, length(wp.xz - vec2f(${f(FONT_PTS.poolHit[0])}, ${f(FONT_PTS.poolHit[2])})));
  let top = 0.07 + 0.1 * own + 0.08 * splash;
  let aw = wp.y - ${f(L.water)} + (G.m.b - 0.5) * 0.05 + (B.r - 0.5) * 0.04;
  nrBand = pond * (1.0 - smoothstep(top, top + 0.02 + fpx * 2.0, aw)) * k1;
  let dampz = pond * (1.0 - smoothstep(top, top + 0.15, aw)) * k1;
  alb *= 1.0 - 0.25 * nrBand - 0.08 * dampz;
  let silt = pond * (1.0 - smoothstep(0.0, 0.025 + fpx, abs(aw - top - 0.04))) * smoothstep(0.3, 0.7, G.m.b + own2 * 0.3) * k1;
  alb = mix(alb, alb * vec3f(1.3, 1.22, 1.1) + 0.003, silt * 0.45);
  alb *= 1.0 + 0.08 * k1;
  let topn = smoothstep(0.4, 0.85, si.n.y);
  let amt = saturate((topn * (0.25 + 0.35 * own2 + 0.5 * moss) + moss * 0.15 - 0.05) * kM * select(0.8, 1.0, old)) * (1.0 - dampz);
  nrCap = srfNaveStoneCov(amt, G.m.b, edge) * min(kM, 1.0);
  nrH = G.h.x; nrT = own; nrG = mix(nrG, G.g * 1.2, nrCap);
  hold -= 0.2 * min(kM, 1.0);
  let lc = 0.1 * srfNaveStoneT(6) * nrK * (1.0 - dampz) * (0.4 + own);
  let lm = (1.0 - smoothstep(lc - edge * 0.3, lc + edge * 0.3, G.m.r)) * step(0.01, lc);
  alb = mix(alb, mix(vec3f(0.13, 0.14, 0.11), vec3f(0.13, 0.11, 0.06), smoothstep(0.55, 0.8, G.m.g)), lm * 0.45);
  nrSh *= 1.0 - nrCap;
}
`;
  const post = /* wgsl */ `
if (nrK > 0.0) {
  let mc = mix(vec3f(0.026, 0.035, 0.012), vec3f(0.068, 0.082, 0.027), saturate(nrH * 1.3 - 0.15)) * mix(vec3f(0.94, 1.0, 1.04), vec3f(1.1, 1.0, 0.9), nrT);
  alb = mix(alb, mc, nrCap);
  n = norm_safe(n - nrG);
  rough = mix(mix(rough, 0.5, nrBand), 0.93, nrCap); spec = mix(spec, 0.3, nrCap);
  ao = mix(ao, 0.65 + 0.5 * nrH, nrCap * 0.8);
  s.aux = srfNaveStoneAux(s.aux, nrSh, 0.0, 0.0);
}
`;
  return { ...m, wgsl: before(before(m.wgsl, A1, tight(body)), A2, tight(post)) + tight(COMMON(K, tex)) };
}
