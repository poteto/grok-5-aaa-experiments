import { figWgsl, FIG } from './bark-fig.js';
import { fernWgsl, FERN, FMAP, patchFern } from './bark-fern.js';
import { HOLD } from './bark-lib.js';
import { fernMaps } from './bark-maps.js';
import { sparse, attach, samplesOf, facing } from './bark-stream.js';

const CON = 1.0,
  REL = 1.0,
  SKY = 0.45,
  CAV = 0.93,
  GAIN = -0.12;
const PAGES = 24,
  LEVELS = 6;
const HELP =
  HOLD +
  /* wgsl */ `
var<private> ftBkL: vec4f;

fn ftBkCut(a: f32, r: f32, w: f32) -> f32 { let t = mix(-w, 1.0 + w, a); return saturate((t - r) / (2.0 * w) + 0.5); }
`;
const W = FIG.toFixed(4);

const PRE = /* wgsl */ `
var fa = ftNone(); var ftE = 0.0; var ftN = 0.0; var ftR = 0.5; var ftF = 0.01; var ftC = vec3f(0.0);
if (id == 4 && bbK > 0.0) {
  ftF = ftFoot(f.dx, f.dy);
  fa = ftSample(FT_barkFig, fract(uv / ${W}) * ${W}, ftBkHold(FT_barkFig, ftF, ${LEVELS - 1}.0));
  if (fa.k > 0.0) {
    ftE = fa.k * bbK * (1.0 - smoothstep(0.016, 0.026, ftF));
    ftN = ftE * (1.0 - smoothstep(0.0015, 0.004, ftF));
    ftR = saturate(fa.extra / max(fa.k, 1e-3));
    ftC = (fa.color - 1.0) / 0.6 / max(fa.k, 0.05) * max(1.0 + ftK(8), 0.0) * ${CON} * mix(1.0, 1.7, smoothstep(0.002, 0.007, ftF));
    if (ftN > 0.0) {
      let oH = srfLod(bbQ, srfBarkBL[id], max(bbLod, 2.5));
      bbH = mix(bbH, vec4f(oH.xyz, mix(oH.w, bbM.x, 0.4)), ftN * 0.7);
      bbX = mix(bbX, srfLod(bbQ, srfBarkBL[id] + 1, max(bbLod, 2.5)), ftN * 0.7);
    }
  }
}
`;

const COL = /* wgsl */ `
let ftFar = smoothstep(0.0012, 0.0035, ftF);
if (ftE > 0.0) { col *= mix(vec3f(1.0), clamp(1.0 + ftC, vec3f(0.25), vec3f(2.4)), ftE * (1.0 - ftFar)); }
`;

const WEA = /* wgsl */ `
var ftW = luma(M);
if (ftN > 0.0) {
  let cut = ftBkCut(saturate((1.68 - ftW) / 0.6), ftR, 0.05 + ftF * 60.0);
  ftW = mix(ftW, 1.68 - 0.6 * cut, 0.4 * ftN);
}
`;
const MOSS = /* wgsl */ `
if (ftE > 0.0) {
  let ma = saturate((m0 + (cu - 0.5) * 0.4 + (0.6 - cav) * 0.3 - 0.42) / 0.23);
  mk = mix(mk, ftBkCut(ma, ftR, 0.05 + ftF * 40.0) * smoothstep(0.0, 0.15, si.extra.y), ftE * 0.8);
}
`;
const MOSSC = /* wgsl */ `
var ftMc = mossCol(cu, A.g) * (0.55 + 1.4 * cu * cu);
if (ftE > 0.0) { ftMc *= mix(1.0, 0.8 + 0.4 * ftR, ftE); }
`;

const FIGCODE = /* wgsl */ `
if (ftE > 0.0) {
  let bare = (1.0 - mk) * ftE;
  let fg = fa.slope / max(fa.k, 0.05) * max(1.0 + ftK(9), 0.0) * ${REL} * mix(0.8, 1.5, smoothstep(0.002, 0.007, ftF)) * mix(0.3 * ftE, 1.0, bare);
  let fcv = (fa.cavity - mix(1.0, ${CAV}, fa.k)) * bare;
  let up2 = -(f.T.y * fg.x + f.B.y * fg.y);
  s.albedo *= clamp(1.0 + up2 * max(${SKY} + ftK(11), 0.0), 0.6, 1.45) * clamp(1.0 + fcv * 0.6, 0.7, 1.15) * (1.0 + (${GAIN} + ftK(10)) * ftE);
  g += fg * (1.0 - 0.5 * ftFar);
  s.n = bsBump(si.n, f, g);
  if (ftFar > 0.0) {
    let k = ftE * ftFar * max(1.0 + ftK(12), 0.0) * (1.0 - 0.4 * mk);
    let o = -(f.T * fg.x + f.B * fg.y);
    let st = log2(clamp(1.0 + ftC / 1.4, vec3f(0.2), vec3f(3.0))) * 3.4 - 0.15 + ftK(10);
    let sky = clamp(dot(o, vec3f(0.3, 0.9, 0.3)) * 3.0, -1.2, 1.2);
    let sun = clamp(dot(o, F.sunDir.xyz) * 1.5, -1.2, 1.2);
    ftBkL = vec4f(exp2(clamp((st + sky) * k, vec3f(-2.5), vec3f(2.0))) - 1.0, exp2(clamp((st + sun) * k, vec3f(-2.5), vec3f(2.0))).g - 1.0);
  }
  s.roughness = clamp(s.roughness + fa.rough * bare, 0.3, 1.0);
}
`;

export default {
  name: 'bark',
  partial: true,
  gens: [
    { name: 'barkFig', wgsl: figWgsl, slope: 2.0, cav: 0.35, cavR: 0.01, base: [0.13, 0.12, 0.105] },
    { name: 'barkFern', wgsl: fernWgsl, slope: 3.0, cav: 0.35, cavR: 0.008, base: [0.1, 0.065, 0.04] },
  ],
  charts: [
    sparse('barkFig', 'barkFig', FIG, PAGES, LEVELS, { budget: 300 }),
    { name: 'barkFern', gen: 'barkFern', texel: 0.0004, levels: 5, win: [20, 20, 16, 16, 12], budget: 300 },
  ],
  patch(code, H) {
    if (!code.includes('fn bkAt(') || !code.includes('srfBarkBA')) return code;
    const n0 = H.miss.length;
    let c = H.before(code, 'let h = mix(nm.z,', PRE);
    c = H.before(c, 'var alb = si.col.rgb * col * P.x', COL);
    c = H.sub(c, /(alb = skin \* col \* P\.x[^;]*)luma\(M\)/, (m, a) => WEA + a + 'ftW');
    c = H.after(c, /mk = smoothstep\(0\.47, 0\.6,[^;]*;/, MOSS);
    c = H.sub(c, 'alb = mix(alb, mossCol(cu, A.g) * (0.55 + 1.4 * cu * cu), mk);', MOSSC + 'alb = mix(alb, ftMc, mk);');
    c = H.before(c, 's.model = vec4f(hh, cc, mk, 0.0);', FIGCODE);
    c = c.replaceAll(
      'gInd = am.ind + am.sp * mix(0.3, 1.0, b.rough);',
      'if (ftBkL.g != 0.0) { col *= 1.0 + ftBkL.a; am.ind *= max(1.0 + ftBkL.rgb * clamp(sqrt(0.03 / max(luma(am.ind), 1e-5)), 0.8, 1.8), vec3f(0.15)); am.sp *= 1.0 + 0.7 * ftBkL.g; }\ngInd = am.ind + am.sp * mix(0.3, 1.0, b.rough);',
    );
    if (H.miss.length > n0) {
      const o = patchFern(code, H);
      return o === code ? code : o + HOLD;
    }
    return patchFern(c, H) + HELP;
  },
  async setup({ engine, r, device, S }) {
    const list = samplesOf(
      r,
      (E, U, v) => E[v * 4] > 3.5,
      (u, v, w) => [u + w * 3, v + w * 3],
      0.12,
      FIG,
    );
    attach(S, 'barkFig', list);
    const F = S.chart('barkFern'),
      FL = engine.srf?.tex?.heirBark;
    const isFern = (E, U, v) => Math.abs(E[v * 4] - 2) < 0.1 && U[v * 2] > 496 && U[v * 2] < 560;
    const mat = r.objects.find((o) => o.material?.name === 'bark' && o.material.tex0?.height > 3000)?.material;
    if (F && FL != null && mat && device.__fine?.wear) {
      const y0 = /(\d+)\.0+ \+ \(1\.0 - v\)/.exec(mat.wgsl || '');
      S.setInput('barkFern', {
        layout: [[1, 0, 0, 0]],
        maps: fernMaps(device, FL, mat.tex0, FMAP, FERN, y0 ? +y0[1] - 64 : 1344),
      });
      const N = [];
      facing(
        S,
        'barkFern',
        samplesOf(r, isFern, (u, v) => [u - 512, v], 0.05, 0, N),
        N,
      );
      S.invalidate('barkFern');
    } else if (F) F.on = 0;
  },
};
