const GAIN = '1.1';
const f5 = (v) => (+v).toFixed(5);
const HEAD = 'if (gVary.x < -3.5 && si.n.y > 0.3 && dot(nfF.T, nfF.T) > 0.5) {';

const COMMON = /* wgsl */ `
fn j8FlagsG(i: i32) -> f32 { return max(1.0 + srfJ8FlagsD(i), 0.0); }

fn j8FlagsBlur(d: vec2f, o: vec2f, w: f32) -> vec2f { return d + o * (w * j8FlagsRise * j8FlagsRise); }
`;

export function table(C) {
  if (!C.length) C = [{ tag: -1037.5, la: 1, lb: 1, rnd: 0.5, cut: 0, split: 0, T: [-1, 0], B: [0, -1] }];
  const rows = C.flatMap((c) => [
    `vec4f(${f5(c.tag)}, ${f5(c.la)}, ${f5(c.lb)}, ${(+c.rnd).toFixed(7)})`,
    `vec4f(${c.cut}.0, ${c.split}.0, 0.0, 0.0)`,
    `vec4f(${f5(c.T[0])}, ${f5(c.T[1])}, ${f5(c.B[0])}, ${f5(c.B[1])})`,
  ]);
  return `/*j8FlagsTab*/const j8FlagsN = ${C.length}; const j8FlagsT = array<vec4f, ${rows.length}>(${rows.join(', ')});/*j8FlagsEnd*/`;
}
export const withTable = (src, C) => src.replace(/\/\*j8FlagsTab\*\/[\s\S]*?\/\*j8FlagsEnd\*\//, () => table(C));

export function stone(src, K) {
  const miss = [];
  let s = src;
  const sub = (a, b) => {
    if (typeof a === 'string' ? !s.includes(a) : !a.test(s)) {
      miss.push(String(a).slice(0, 40));
      return;
    }
    s = s.replace(a, () => b);
  };
  const i0 = s.indexOf(HEAD),
    i1 = s.indexOf('} else if (p.y >=', i0);
  if (i0 < 0 || i1 < 0) return null;
  sub('let joint = max(jb.x, jb.y) * js * k1', 'let joint = 0.8 * max(jb.x, jb.y) * js * k1');
  sub('c *= 1.0 + (0.16 * arris + 0.2 * chip) * kW;', 'c *= 1.0 + 0.16 * arris * kW;');
  sub(
    'let nfF = srfFrame(si.wp, vec3f(0.0, 1.0, 0.0), nfL);',
    'var nfF = srfFrame(si.wp, vec3f(0.0, 1.0, 0.0), nfL); nfF.T = vec3f(j8FlagsF.x, 0.0, j8FlagsF.y); nfF.B = vec3f(j8FlagsF.z, 0.0, j8FlagsF.w); nfF.uv = j8FlagsL; nfF.dx = j8FlagsBlur(j8FlagsDx, vec2f(1.0, 0.0), 0.03); nfF.dy = j8FlagsBlur(j8FlagsDy, vec2f(0.0, 1.0), 0.03);',
  );
  sub(
    'let rx = dpdx(rp); let ry = dpdy(rp);',
    'let rx = j8FlagsBlur(dpdx(rp), vec2f(1.0, 0.0), 0.04); let ry = j8FlagsBlur(dpdy(rp), vec2f(0.0, 1.0), 0.04);',
  );
  sub(
    'let st1 = tnoise4(rp * vec2f(0.35, 0.8) + 0.2).r - 0.5; let st2 = tnoise4(rp.yx * 1.3).g - 0.5;',
    'let st1 = (tnoise4(rp * vec2f(0.35, 0.8) + 0.2).r - 0.5) * (1.0 - 0.5 * j8FlagsRise); let st2 = (tnoise4(rp.yx * 1.3).g - 0.5) * (1.0 - 0.8 * j8FlagsRise);',
  );
  sub(
    'let fine = 1.0 - smoothstep(0.004, 0.015, fpx);',
    'let fine = (1.0 - smoothstep(0.004, 0.015, fpx)) * (1.0 - j8FlagsRise);',
  );
  sub(
    'let nB = tnoise4(si.wp.xz * 3.7 + pa.h.xy) - 0.5; let nC = (tnoise4(si.wp.xz * 11.0 + 0.7) - 0.5) * mid;',
    'let nB = (tnoise4(si.wp.xz * 3.7 + pa.h.xy) - 0.5) * (1.0 - 0.7 * j8FlagsRise); let nC = (tnoise4(si.wp.xz * 11.0 + 0.7) - 0.5) * mid * (1.0 - j8FlagsRise);',
  );
  sub(
    'let nB = tnoise4(p * 2.9 + 0.57) - 0.5;',
    'let nB = (tnoise4(p * 2.9 + 0.57) - 0.5) * (1.0 - 0.7 * j8FlagsRise);',
  );
  const a = s.indexOf(HEAD),
    b = s.indexOf('} else if (p.y >=', a);
  let B = s.slice(a, b);
  const bs = (x, y) => {
    if (typeof x === 'string' ? !B.includes(x) : !x.test(B)) {
      miss.push(String(x).slice(0, 40));
      return;
    }
    B = B.replace(x, () => y);
  };
  bs(
    'srfNaveFloorF0 = o;',
    `o.gap = 0.0; o.dmg = 0.0; o.crack = 0.0; o.bite = vec4f(0.0); o.joint = 0.0; o.arris = 0.014;
o.spall = vec4f(-9.0, -9.0, 0.001, 1.0); o.tool *= 0.3; o.amp *= 0.5 * j8FlagsG(4);
srfNaveFloorF0 = o;`,
  );
  bs('let pk = near * dry * step(0.01, kR);', 'let pk = 0.0;');
  bs('let E = srfNaveFloorEdge(l);', 'let E = vec3f(max(j8FlagsA.w, 0.0) + 0.002, 0.0, max(j8FlagsA.w, 0.0));');
  bs('let spall = srfNaveFloorSpall(l);', 'let spall = j8FlagsA.x * min(j8FlagsG(3), 1.5);');
  bs('g += form;', 'g += form * 0.6;');
  for (const [a, w] of [
    ['cdx = ', '0.05'],
    ['cdy = ', '0.05'],
  ]) {
    const m = new RegExp(a + 'nfW\\.d([xy]) / ([0-9.]+)').exec(B);
    if (m) bs(m[0], `${a}j8FlagsBlur(nfW.d${m[1]} / ${m[2]}, vec2f(${m[1] === 'x' ? '1.0, 0.0' : '0.0, 1.0'}), ${w})`);
    else miss.push(a);
  }
  bs('let kd = kD * (1.0 - 0.5 * pool)', 'let kd = kD * (1.0 - 0.6 * j8FlagsRise) * (1.0 - 0.5 * pool)');
  bs(
    'c *= 1.0 + ((M.r - 0.5) * 1.4 + (Gm.r - 0.5) * 0.8 - cav * 0.2) * inSp;',
    'c *= 1.0 + ((M.r - 0.5) * 1.4 + (Gm.r - 0.5) * 0.8 - cav * 0.2) * inSp * (1.0 - 0.7 * j8FlagsRise);',
  );
  bs('sh *= 0.75 * mid * min(kR, 1.2);', 'sh *= 0.75 * mid * min(kR, 1.2) * (1.0 - j8FlagsRise);');
  bs(
    'c *= mix(vec3f(1.0), vec3f(1.14, 1.12, 1.08), inSp * fresh)',
    'c *= mix(vec3f(1.0), vec3f(1.4, 1.34, 1.24), inSp * fresh)',
  );
  bs('if (E.x < o.arris * 1.2 + 0.005 || C.x < 0.03) {', 'if (false) {');
  bs('let rimS = min(e0.x, e0.y) < 0.06 || C.x < 0.03;', 'let rimS = false;');
  bs('let h0r = srfNaveFloorRim(E.x, C);', 'let h0r = 0.0;');
  bs('let sv = A.y * 1.0 + along * 0.3', 'let sv = j8FlagsA.y * 0.3 * j8FlagsG(3) + A.y * 1.0 + along * 0.3');
  bs(
    'let joint = (1.0 - smoothstep(-jw, jw, E.x)) * k1R;',
    'let joint = (1.0 - smoothstep(0.001, max(0.005, jw * 2.5), E.z)) * k1R;',
  );
  bs(
    'let mv = (1.0 - max(E.x, 0.0)',
    'let j8FlagsCut = max(isCut, step(0.5, j8FlagsS) * step(j8FlagsA.w + 0.01, min(e2.x, e2.y)));\n      let mv = (1.0 - max(E.x, 0.0)',
  );
  B = B.replace('(1.0 - 0.8 * isCut)', '(1.0 - 0.8 * j8FlagsCut)').replace(
    'gv * (1.0 - isCut)',
    'gv * (1.0 - j8FlagsCut)',
  );
  bs(
    'g -= hrO * 0.6 * hrB;',
    'let j8FlagsK2 = 0.9 * min(j8FlagsG(3), 1.5) * (1.0 - j8FlagsIn); g -= hrO * 0.6 * hrB * j8FlagsK2;',
  );
  bs('c *= 1.0 + hrB * (0.14 + 0.22 * hrF);', 'c *= 1.0 + hrB * (0.14 + 0.22 * hrF) * j8FlagsK2;');
  bs('hrInd += hrB * 0.45 * hrF;', 'hrInd += hrB * 0.45 * hrF * j8FlagsK2;');
  bs('g += hrT;', 'g += hrT * 0.6;');
  bs(
    'hrInd += clamp(-dot(toW * hrT, hrS) * 2.5, -0.2, 0.2)',
    'hrInd += 0.6 * clamp(-dot(toW * hrT, hrS) * 2.5, -0.2, 0.2)',
  );
  bs('let V = saturate(1.0 - 0.3 * cav', 'j8FlagsCover = max(moss, soil);\n      let V = saturate(1.0 - 0.3 * cav');
  const lay = (re, d) => {
    const m = re.exec(B);
    return m ? +m[1] : d;
  };
  const TS = lay(/let H = srfNaveFloorTap\(tq, (\d+)/, 40),
    TG = lay(/let Gr = srfNaveFloorTap\(gq, (\d+)/, 42);
  const c = s.indexOf('} else if (p.y < ', b);
  let tail = s.slice(b);
  if (c > 0) {
    const e = s.indexOf('\nreturn s; }', c);
    if (e > 0) tail = '}\n  }' + s.slice(e);
  }
  s = s.slice(0, a) + B + tail;
  s = s.replace(/fn materialSurface\s*\(/, 'fn j8FlagsPrev(');
  const help =
    K.wgsl +
    COMMON +
    table([]) +
    /* wgsl */ `
var<private> j8FlagsA: vec4f;
var<private> j8FlagsF: vec4f;
var<private> j8FlagsL: vec2f; var<private> j8FlagsDx: vec2f; var<private> j8FlagsDy: vec2f;
var<private> j8FlagsS: f32; var<private> j8FlagsCover: f32; var<private> j8FlagsIn: f32; var<private> j8FlagsRise: f32;
`;
  const main =
    bedCode +
    /* wgsl */ `
fn materialSurface(si0: SurfaceIn) -> Surface {
  j8FlagsL = si0.uv; j8FlagsDx = dpdx(si0.uv); j8FlagsDy = dpdy(si0.uv);
  if (gVary.x < -50.0) { return j8FlagsBed(si0); }
  let id = clamp(i32(-gVary.x - 0.5), 0, j8FlagsN - 1) * 3;
  let A = j8FlagsT[id]; let Q = j8FlagsT[id + 1]; j8FlagsF = j8FlagsT[id + 2]; j8FlagsS = Q.y;
  j8FlagsA = vec4f(saturate(gVary.y), saturate(-gVary.z), saturate(gVary.w), si0.extra.w);
  j8FlagsCover = 0.0;
  let cb = u32(Q.x + 0.5);
  let cut = vec4f(f32(cb & 1u), f32((cb >> 1u) & 1u), f32((cb >> 2u) & 1u), f32((cb >> 3u) & 1u)) * 8.0;
  let l = clamp(si0.uv, vec2f(0.0), A.yz);
  let d = vec4f(l.x, A.y - l.x, l.y, A.z - l.y) + cut;
  let e = max(j8FlagsA.w, 0.0);
  j8FlagsIn = step(e + 0.012, min(min(l.x, l.y), min(A.y - l.x, A.z - l.y)));
  let dn = max(-si0.extra.w, 0.0);
  j8FlagsRise = max(1.0 - smoothstep(0.8, 0.95, si0.n.y), step(0.00005, dn));
  var si = si0; si.n = vec3f(0.0, 1.0, 0.0); si.wp = si0.wp + vec3f(si0.n.x, 0.0, si0.n.z) * dn * 1.5; si.uv = d.xy;
  si.extra = vec4f(si0.extra.xyz, A.w);
  gVary = vec4f(A.x, d.z, -(1.0 + saturate((si0.extra.x - 0.66) / 0.3)), d.w);
  var s = j8FlagsPrev(si);

  let kC = j8FlagsG(0); let kN = j8FlagsG(1); let kF = j8FlagsG(3);
  let cav = j8FlagsA.y; let sh = j8FlagsA.z; let pool = s.model.y; let dry = 1.0 - pool;
  let side = saturate(dn / 0.012);
  let wall = 1.0 - smoothstep(0.45, 0.85, si0.n.y);
  let fp = max(length(j8FlagsDx), length(j8FlagsDy));
  let bare = (1.0 - j8FlagsCover) * dry;
  let sunL = F.sunDir.xyz;
  let lit = sunShadowCheap(si0.wp + vec3f(0.0, 0.05, 0.0));
  let gn = norm_safe(mix(vec3f(0.0, 1.0, 0.0), si0.n, min(kN, 1.0)) + vec3f(si0.n.x, 0.0, si0.n.z) * max(kN - 1.0, 0.0));
  let det = vec3f(s.n.x, 0.0, s.n.z) / max(s.n.y, 0.3) * (1.0 - j8FlagsRise);
  s.n = norm_safe(gn + det - gn * dot(det, gn));
  s.albedo *= mix(vec3f(1.0), vec3f(0.78, 0.75, 0.7), saturate(cav * 1.2 * kF) * dry);
  let sw = max(0.0035, fp * 1.3);
  let seam = (1.0 - smoothstep(sw * 0.4, sw * 1.5, e)) * min(kF, 1.5) * dry * (1.0 - 0.5 * j8FlagsCover);
  s.albedo *= 1.0 - 0.6 * seam;
  let wq = vec2f(si0.wp.x * 0.8 + si0.wp.z * 0.6, si0.wp.y + si0.wp.z * 0.35 - si0.wp.x * 0.25) / 0.2;
  let wdx = dpdx(wq); let wdy = dpdy(wq);
  if (j8FlagsRise > 0.0) {
    let Wg = textureSampleGrad(srfTex, anisoSamp, wq, ${TG}, wdx, wdy);
    let Wm = textureSampleGrad(srfTex, anisoSamp, wq, ${TG + 1}, wdx, wdy);
    let Wh = textureSampleGrad(srfTex, anisoSamp, wq * 0.4 + 0.37, ${TS}, wdx * 0.4, wdy * 0.4);
    let Ws = textureSampleGrad(srfTex, anisoSamp, wq * 0.4 + 0.37, ${TS + 1}, wdx * 0.4, wdy * 0.4);
    let pit = saturate((0.58 - Wh.w) * 5.0);
    s.albedo *= max(1.0 + ((Ws.r - 0.5) * 1.3 + (Wm.r - 0.5) * 0.9 + (Wh.z - 0.5) * 0.3 - pit * 0.15 + 0.03 - Wm.g * 0.1) * j8FlagsRise * (1.0 - 0.6 * j8FlagsCover) * dry, 0.3);
    let wc = mix(s.albedo, vec3f(0.03, 0.025, 0.019), saturate(side * 1.1 + 0.15 + (Wg.z - 0.5) * 0.3) * min(kF, 1.2));
    s.albedo = mix(s.albedo, wc, saturate(dn / 0.0015));
    let tg = vec3f(-si0.n.z, 0.0, si0.n.x);
    let wg = tg * (Wg.x + Wh.x - 1.0) + vec3f(0.0, Wg.y + Wh.y - 1.0, 0.0);
    s.n = norm_safe(s.n - (wg - s.n * dot(wg, s.n)) * 0.8 * j8FlagsRise);
  }
  s.albedo *= ${GAIN} + srfJ8FlagsD(2) * 0.1;
  s.roughness = mix(s.roughness, max(s.roughness, 0.8), saturate(side + j8FlagsA.x * 0.5));
  s.model.x *= 1.0 - wall;
  let V = saturate(1.0 - (cav * 1.1 + side * 0.3) * kC); let rho = clamp(luma(s.albedo), 0.05, 0.6);
  let ind = V / (1.0 - rho + rho * V) - 1.0;
  let sunK = 1.0 - 0.5 * saturate(heirFit_sun());
  let form = clamp(dot(si0.n.xz, normalize(sunL.xz + 1e-4)) * 0.8, -0.3, 0.25) * min(kC, 1.5) * (0.4 + 0.6 * lit);
  srfAdd(&s, max(sh * 0.95, side * 0.6) * min(kC, 1.05) * sunK * dry * (1.0 - 0.4 * j8FlagsCover), (ind + form - 0.25 * seam) * dry, -0.5 * saturate(cav * 1.5 + side) * min(kC, 1.0));
  return s;
}
`;
  return { wgsl: help + s + main, miss };
}

const bedCode = /* wgsl */ `
fn j8FlagsBed(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si);
  let p = si.wp.xz; let dx = j8FlagsDx; let dy = j8FlagsDy;
  let kC = j8FlagsG(0); let cav = saturate(-gVary.z); let sh = saturate(gVary.w);
  let A = srfNaveFloorA(p); let B = srfNaveFloorB(p);
  let nA = tnoise4(p * 0.7 + 0.13) - 0.5; let nB = tnoise4(p * 2.9 + 0.57) - 0.5; let jn = tnoise4(p * 1.1 + 0.77);
  let damp = max(smoothstep(0.18, 0.75, A.z + nA.x * 0.5), smoothstep(0.3, 0.7, heirFitDamp(p, nA.y + nA.z * 0.4) + nB.z));
  var c: vec3f; var n = si.n; var ind = 0.0; var deep = sh; var occ = cav;
  if (si.extra.x > 0.5) {
    c = si.col.rgb * vec3f(0.26, 0.25, 0.24) * (0.8 + 0.4 * vnoise(p * 500.0 + si.wp.y * 400.0)) * mix(1.0, 0.7, damp) * (0.6 + 0.4 * si.extra.y);
    occ = cav; deep = max(sh, 0.45);
  } else {
    let cs = 0.2; let Cv = textureSampleGrad(srfTex, anisoSamp, p / cs, 44, dx / cs, dy / cs);
    let Cm = textureSampleGrad(srfTex, anisoSamp, p / cs, 45, dx / cs, dy / cs);
    let S = textureSampleGrad(srfTex, anisoSamp, p.yx / 0.15, 34, dx.yx / 0.15, dy.yx / 0.15);
    let grit = saturate(si.extra.y + nB.y * 0.6); let crumb = Cm.g * 0.5 + S.z * 0.5; let open = si.extra.w;
    c = mix(vec3f(0.036, 0.03, 0.023), vec3f(0.06, 0.05, 0.039), grit) * (0.6 + 1.0 * crumb) * (1.0 - 0.3 * open) * mix(1.0, 0.8, damp);
    let run = smoothstep(0.3, 0.6, jn.z + (B.x - 0.4) * 0.5);
    let kG = srfNaveFloorG(4);
    let gv = max(saturate(B.x * kG) * (0.35 + 0.9 * run), saturate(0.3 + 0.5 * B.x + (jn.z - 0.5) * 2.0 + nA.w * 0.8 - 0.2 * smoothstep(0.2, 0.8, A.x)) * heirFit_moss());
    let guard = smoothstep(0.12, 0.35, distance(p, vec2f(-2.961, -19.286)));
    let moss = smoothstep(0.1, 0.4, gv + (Cv.z - 0.5) * 0.5) * smoothstep(0.1, 0.3, gv) * (0.3 + 0.7 * guard) * (1.0 - 0.8 * open) * step(0.01, kG) * 0.5;
    c = mix(c, mix(vec3f(0.022, 0.03, 0.01), vec3f(0.06, 0.078, 0.022), saturate(Cm.r + (Cv.z - 0.5) * 0.8)), moss);
    let g = (Cv.xy - 0.5) * 1.8 + (S.yx - 0.5) * 2.0;
    n = norm_safe(si.n - vec3f(g.x, 0.0, g.y) * 0.7);
    ind = (crumb - 0.4) * 0.3; deep = max(sh, 0.75 + 0.2 * open); occ = 0.5 + cav * 0.6;
  }
  s.albedo = max(c * (1.0 + srfJ8FlagsD(2) * 0.1), vec3f(0.0)); s.n = n; s.roughness = 0.92; s.specular = 0.25;
  s.ao = 1.0;
  s.model = vec4f(0.0, 0.0, 0.0, 5.0);
  let V = saturate(1.0 - occ * kC);
  s.aux = vec4f(saturate(deep * min(kC, 1.1)) * 0.9, max(V / (0.94 + 0.06 * V) - 1.0 + ind, -0.8), -0.7, 2.0);
  return s;
}
`;
