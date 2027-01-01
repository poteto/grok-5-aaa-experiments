import { COMMON, WALLFN, tight, swapIn } from './common.js';

const END = '    s.model = vec4f(0.8 - 0.6 * mortar';

export function brickMaterial(m, K, tex) {
  const LW = tex.naveStoneWalls,
    LL = tex.naveStoneLime,
    LG = tex.naveStoneGrow;
  let s = m.wgsl;
  const i = s.indexOf(END);
  if (i < 0) throw new Error('stone: missing brick anchor');
  const e = s.indexOf('\n', i);
  const body = /* wgsl */ `
let nbW = srfNaveStoneWall(wp, si.n); let nbF = length(fwidth(wp)); let nbDx = dpdx(uv); let nbDy = dpdy(uv);
let nbK = select(0.0, clamp(srfNaveStoneK(), 0.0, 1.5), nbW.z > 0.0 && fl < 0.5 && nbF > 0.0);
if (nbK > 0.0) {
  let k1 = min(nbK, 1.0); let kW = srfNaveStoneT(2) * nbK; let kR = srfNaveStoneT(3) * nbK;
  let edge = clamp(fw * 10.0, 0.03, 0.2);
  let ml = min(srfNaveStoneLod(fw, nbW.w), 3.0);
  let W0 = srfLod(nbW.xy, ${LW + 1}, ml); let age = srfLod(nbW.xy, ${LW}, ml).z - 0.5;
  let ctr = (id + 0.5 - vec2f(0.5 * row, 0.0)) * vec2f(0.2275, 0.075);
  let ax = abs(si.n.x) > abs(si.n.z);
  let cw = select(vec3f(ctr.x, ctr.y, wp.z), vec3f(wp.x, ctr.y, ctr.x), ax);
  let Wc = srfLod(srfNaveStoneWall(cw, si.n).xy, ${LW + 1}, 0.0);
  let r3 = hash12(id * 0.731 + 41.7); let r4 = hash12(id * 1.31 + 7.9);
  let bo = vec2f(r3 * 7.0, r4 * 5.0);
  let la = length(nbDx); let lb = length(nbDy); let fp = max(max(la, lb) * 0.4, min(la, lb));
  let lod = srfNaveStoneLod(fp, 1024.0 / 0.7);
  let buv = uv / 0.7 + bo;
  let H = srfLod(buv, ${LL}, lod); let Dm = srfLod(buv, ${LL + 1}, lod).rgb;
  let wl = srfNaveStoneLod(fp, 1024.0 / 1.6);
  let Wm = srfLod(uv / 1.6, ${LL + 1}, wl).rgb;
  let gl = srfNaveStoneLod(fp, 1024.0 / 1.4);
  let G = srfLod(uv / 1.4, ${LG + 1}, gl).rgb; let Gh = srfLod(uv / 1.4, ${LG}, gl);
  let face = 1.0 - mortar;
  let por = r4;
  var c = alb;
  let b = Wc.b - 0.5;
  let rep = smoothstep(0.25, 0.35, b); let old = smoothstep(0.25, 0.35, -b);
  var bc2 = c * (1.0 + b * 0.7);
  bc2 = mix(bc2, bc2 * vec3f(1.12, 0.95, 0.88), rep * 0.7);
  bc2 = mix(bc2, bc2 * vec3f(0.85, 0.9, 1.05), old);
  bc2 *= 1.0 + (Dm.r - 0.5) * 0.8 + (H.z - 0.5) * 0.5;
  bc2 *= 1.0 + (fr.x - 0.5) * (r3 - 0.5) * 0.7;
  c = mix(c, bc2, face * min(kR, 1.0));
  c *= 1.0 - age * 0.7 * min(kW, 1.0);
  c = mix(c, mix(c, vec3f(luma(c)), 0.12) * 1.35, min(kW, 1.0));
  let nearJ = 1.0 - smoothstep(0.0, 0.025, e);
  let sv = mix(W0.r, Wc.r, 0.65) * kW;
  let sj = sv + ((por - 0.5) * 0.3 + (Dm.r - 0.5) * 0.25 + nearJ * 0.1 + mortar * 0.08) * smoothstep(0.02, 0.2, sv);
  let st = smoothstep(0.14, 0.3 + edge, sj) * (0.6 + 0.4 * smoothstep(0.3, 0.9, sv + (Wm.r - 0.5) * 0.4));
  let tide = (1.0 - smoothstep(0.0, 0.06, abs(sj - 0.24))) * 0.25;
  c *= mix(vec3f(1.0), vec3f(0.36, 0.37, 0.36), saturate(st + tide * st));
  let dl = mix(W0.g, Wc.g, 0.7) + (por - 0.5) * 0.16 + (Dm.b - 0.5) * 0.06 + nearJ * 0.03 + (kW - 1.0) * 0.2;
  let damp = smoothstep(0.49, 0.53, dl) * min(kW, 1.0);
  c *= mix(vec3f(1.0), vec3f(0.62, 0.61, 0.62), damp);
  let sgrp = smoothstep(0.35, 0.7, hash12(floor(id / vec2f(3.0, 4.0)) + 17.3));
  let sz = (1.0 - smoothstep(0.03, 0.16, abs(dl - 0.42))) * (0.1 + 1.0 * r3 * r3 + 0.5 * sgrp) * (0.3 + 0.9 * sgrp) * kW + (1.0 - smoothstep(0.0, 0.08, abs(sj - 0.2))) * 0.45 * step(0.5, r3) * step(0.05, sv) * kW;
  let salt = srfNaveStoneCov(saturate(sz * 0.8 + nearJ * 0.25 * saturate(sz * 3.0)), mix(Dm.b, Wm.b, 0.5), edge + 0.05);
  c = mix(c, vec3f(0.25, 0.24, 0.22) * (0.75 + 0.5 * H.z), salt * 0.5);
  let sp = step(0.9 - 0.25 * saturate(sz) - 0.1 * saturate(age * 3.0), hash12(id + 91.3)) * min(kR, 1.0) * face;
  let spm = sp * smoothstep(0.5, 0.56, Dm.r * 0.6 + 0.45 * (1.0 - abs(fr.x - r4)) + (Dm.b - 0.5) * 0.4);
  c = mix(c, c * vec3f(1.3, 1.12, 1.0) * (0.7 + 0.6 * H.z), spm * 0.8);
  let grp = hash12(floor(id / vec2f(2.0, 3.0)) + 5.1); let grp2 = hash11(floor(id.x / 3.0) + 8.3);
  let gv = Wc.g + (grp2 - 0.5) * 0.25 + (grp - 0.5) * 0.2 + (r4 - 0.5) * 0.16 + (W0.g - Wc.g) * 0.5 + (kW - 1.0) * 0.2;
  let ga = saturate((smoothstep(0.55, 0.85, gv) * 0.92 + smoothstep(0.6, 1.0, sv) * 0.45 * smoothstep(2.2, 0.8, wp.y)) * min(kW, 1.0));
  let lead = saturate(smoothstep(0.47, 0.62, gv) * 0.6 + ga) * min(kW, 1.0);
  let gr = max(srfNaveStoneCov(saturate(ga + nearJ * 0.2 * step(0.02, ga)), mix(G.b, Dm.b, 0.35), edge), mortar * smoothstep(0.2, 0.5, lead + (G.b - 0.5) * 0.5) * step(0.02, lead) * 0.9);
  c = mix(c, c * vec3f(0.75, 0.95, 0.65), saturate(ga * 1.5) * 0.4);
  let gc = mix(vec3f(0.024, 0.034, 0.014), vec3f(0.062, 0.080, 0.030), saturate(Gh.z * 1.4 - 0.2 + (r3 - 0.5) * 0.4 + (Wm.r - 0.5) * 0.5));
  c = mix(c, mix(gc, gc * vec3f(1.15, 0.95, 0.8), grp * 0.6), gr * 0.9);
  alb = mix(alb, c, k1);
  let L = F.sunDir.xyz; let nl = dot(si.n, L);
  let l2 = select(L.xy, L.zy, ax);
  let vis = clamp(0.02 / fw, 0.0, 1.0) * min(kR, 1.0);
  var sh = 0.0;
  if (nl > 0.04) {
    let dep = 0.012 * (0.7 + 0.6 * r3) + 0.01 * spm;
    let run = l2 / max(nl, 0.15) * dep;
    let pf = fr * vec2f(0.2275, 0.075) + run;
    let inside = min(min(pf.x, 0.2275 - pf.x), min(pf.y, 0.075 - pf.y));
    sh = (1.0 - smoothstep(0.004, 0.008 + fw, inside)) * mortar * 0.85;
    sh = max(sh, mortar * 0.35);
    sh = max(sh, srfNaveStoneSh(buv, ${LL}, l2, nl, H.z, 0.015, lod) * (0.35 + 0.5 * spm) * face);
  }
  let g2 = ((H.xy - 0.5) * (1.6 + 2.0 * spm) * face + (vec2f(r3, r4) - 0.5) * 0.25 * face) * kR * (1.0 - gr) + (Gh.xy - 0.5) * 1.5 * gr;
  n = bsBumpW(n, si.n, g2);
  ao *= 1.0 - 0.25 * mortar * min(kR, 1.0) - 0.2 * spm;
  rough = mix(rough, 0.7, damp * 0.6 * (1.0 - gr));
  wet *= 1.0 - 0.5 * min(kW, 1.0);
  s.aux = srfNaveStoneAux(s.aux, sh * max(vis, 0.4) * min(kR, 1.0), 0.0, -0.2 * k1);
  nbMoss = k1;
}
`;
  s = s.slice(0, e) + '\n' + tight(body) + s.slice(e);
  s = swapIn(s, 'var spec = 0.5;', 'var spec = 0.5; var nbMoss = 0.0;');
  s = swapIn(
    s,
    'bc *= 1.0 - 0.35 * smoothstep(0.5, 0.8, streak);',
    'bc *= 1.0 - mix(0.35 * smoothstep(0.5, 0.8, streak), 0.06, select(0.0, min(clamp(srfNaveStoneK(), 0.0, 1.0) * srfNaveStoneT(2), 1.0), srfNaveStoneWall(wp, si.n).z > 0.0 && length(fwidth(wp)) > 0.0));',
  );
  s = swapIn(
    s,
    'let mk = smoothstep(0.45, 0.7, moss * 0.6',
    'let mk = (1.0 - 0.7 * nbMoss) * smoothstep(0.45, 0.7, moss * 0.6',
  );
  return { ...m, wgsl: s + tight(COMMON(K, tex) + WALLFN()) };
}
