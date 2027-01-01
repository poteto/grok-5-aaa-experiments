import { SIZE } from './drive.js';
import { LK, XK } from './swell.js';

export const JU = 9;
export const jBind = (g, b) => `@group(${g}) @binding(${b}) var<uniform> jU: array<vec4f, ${JU}>;\n`;
export const JCOMMON = /* wgsl */ `
fn jW(v: vec2f) -> vec2f { let f = jU[0].zw; return f * v.x + vec2f(-f.y, f.x) * v.y; }
fn jP(l: vec2f) -> vec2f { return jU[0].xy + jW(l); }
fn jL(p: vec2f) -> vec2f { let f = jU[0].zw; let r = p - jU[0].xy; return vec2f(dot(r, f), dot(r, vec2f(-f.y, f.x))); }
fn jUV(p: vec2f) -> vec2f { return (jL(p) - jU[8].xy) / ${SIZE}.0; }
`;
export const J_SURF = /* wgsl */ `
fn jS(p: vec2f, l: i32) -> vec4f {
  if (jU[1].x <= 0.0) { return vec4f(0.0); }
  let uv = jUV(p);
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return vec4f(0.0); }
  return textureSampleLevel(jT, clp, uv, l, 0.0);
}
fn jWander(q: vec2f) -> vec2f {
  let a = sin(q.x * 0.21 + 1.3 * sin(q.y * 0.13 + 0.7)) + 0.6 * sin(q.x * 0.47 - q.y * 0.29 + 2.1);
  let b = sin(q.y * 0.19 + q.x * 0.08 + 1.1 * sin(q.x * 0.11)) + 0.6 * sin(q.y * 0.41 + q.x * 0.33 + 4.0);
  return vec2f(b, a);
}
fn jTurn(v: vec2f) -> vec2f { return vec2f(0.9 * v.x - 0.3 * v.y, 0.3 * v.x + 0.9 * v.y); }
`;

function rep(code, a, b) {
  if (a instanceof RegExp ? !a.test(code) : !code.includes(a)) {
    console.warn('lens-fx join: anchor missing: ' + String(a).slice(0, 80));
    return code;
  }
  return code.replace(a, b);
}

export function jSurface(code, b0) {
  code = jBind(2, b0) + `@group(2) @binding(${b0 + 1}) var jT: texture_2d_array<f32>;\n` + JCOMMON + J_SURF + code;
  code = rep(
    code,
    /fn fxDisp\(uv: vec2f\) -> vec3f \{ return ([^;]+); \}/,
    `fn fxDisp(uv: vec2f) -> vec3f {
  var d = $1;
  if (jU[1].x > 0.0 && jU[2].x > 0.0) { let C = jS(${LK(4)}.xy + (uv * 2.0 - 1.0) * ${LK(4)}.z, 2); let k = jU[1].x * jU[2].x * C.w; d = vec3f(d.xy * (1.0 - 0.5 * k) + C.xy * k, max(d.z, min(C.z, 4.0) * k * 0.6)); }
  return d; }`,
  );
  code = rep(
    code,
    'var w = vec3f(p.x + d.x, d.y, p.y + d.z);',
    'var w = vec3f(p.x + d.x, d.y, p.y + d.z);\n  w.y += jS(p, 0).z * (1.0 - smoothstep(10.0, 24.0, sp));',
  );
  code = rep(
    code,
    'o.prev = frame.prevViewProjNJ * vec4f(w - mv * view.clip.z, 1.0);',
    `if (jU[1].x > 0.0 && sp < 16.0) {
      let JA = jS(p, 0); let JB = jS(p, 1) * jU[1].x; let JD = jS(p, 3);
      let ck = mix(jU[1].w, 1.0, smoothstep(0.0, 1.5, jU[1].y - jU[6].z));
      o.fx0 = max(o.fx0, vec4f(JB.x, JB.z * 0.8, JB.y * ck, JB.w * ck * 0.8));
      o.fx1.x = max(o.fx1.x, saturate(max(JB.z, JA.w * 0.8)) * jU[3].z * jU[1].x);
      o.fx2.x = max(o.fx2.x, saturate(JA.z / 4.0 + JB.y * 0.5 * ck));
      o.info.x += JA.z; o.info.y += JA.z * 0.5;
      mv.y += JD.z;
    }
    o.prev = frame.prevViewProjNJ * vec4f(w - mv * view.clip.z, 1.0);`,
  );
  code = rep(
    code,
    'let B = sB(p, 0);',
    `let jA = jS(p, 0); let jC = jS(p, 2); let jK = jU[1].x * jC.w;
  let B0j = sB(p, 0); let B = vec4f(B0j.xy + jA.xy, B0j.z, B0j.w + jA.z);`,
  );
  code = rep(
    code,
    '  let chopS = fine + mid;',
    `  if (jK > 0.0) {
    let ch = saturate(jA.w) * jK * jU[2].z;
    if (ch > 0.01) {
      let mr = mat2x2f(-0.5, 0.866, -0.866, -0.5);
      let rb = textureSampleGrad(slopeT, rep, mr * (p + jU[0].zw * jU[1].y * 4.0) / 70.0 + 0.6, 2, mr * cx / 70.0, mr * cy / 70.0).xy;
      mid += (rb * mr) * view.k[1].x * 1.3 * ch; fine *= 1.0 + 0.4 * ch;
    }
  }
  let chopS = fine + mid;`,
  );
  code = rep(
    code,
    /let fxMix = (select\(0\.0, fxInMap\(p\) \* smoothstep\(([\d.]+), ([\d.]+), sd\) \* i\.fx2\.y[^;]*?, fxOn\));/,
    (m, e, a, b) => `var fxHand = 1.0;
  { let fxMix = 1.0; fxHand = fxMix; }
  let jOwn = saturate(jU[1].x * jU[1].z);
  let fxMix: f32 = mix((${e}) * fxHand, select(0.0, fxInMap(p) * smoothstep(mix(${a}, 1.5, jK), mix(${b}, 6.0, jK) * select(1.0, 0.6, fxLn()), sd) * i.fx2.y * (1.0 - max(jU[3].y, jU[4].w * (1.0 - smoothstep(0.0, 1.5, jU[1].y - jU[6].z))) * (1.0 - fxHand)), fxOn), jOwn);`,
  );
  code = rep(
    code,
    'fn fxSkip8() -> bool { return false; }',
    'fn fxSkip8() -> bool { return jU[7].z * jU[1].x * jU[1].z > 0.9; }',
  );
  code = rep(
    code,
    '    tau = max(tau, fxThick(rv, roll * 1.1, soft * 2.0) * 14.0);',
    `    var rollT = fxThick(rv, roll * 1.1, soft * 2.0) * 14.0;
    let jCr = saturate(jU[7].z * jU[1].x * jU[1].z);
    var jLump = 0.0;
    var amtJ = 0.0;
    var runK9 = 0.0;
    if (${XK()}.z > 0.0 && jCr > 0.0) { let o9 = -dot(p - vec2f(-27.5, -6.6), ACROSS); runK9 = smoothstep(36.0, 70.0, o9) * saturate(${XK()}.z) * smoothstep(6.2, 7.0, t); }
    if (jCr > 0.0) {
      let jB = jS(p, 1);
      let host8 = saturate(max(mix(Dd.w, Dm.w, 0.8), saturate(i.gd.w) * 0.8) * 1.3) * smoothstep(6.0, 24.0, sd);
      let srcJ = max(max(host8 * 0.85, jB.x) * mix(1.0, 0.3 + 0.7 * saturate(runF.x * 1.6), runK9), runF.x);
      amtJ = saturate(srcJ + (M1.g - 0.5) * 0.6 * saturate(srcJ * 3.0));
    } else if (${XK()}.z > 0.0) { rollT = max(rollT, fxThick(rv, runF.x, soft * 2.0) * 12.0); }
    if (amtJ > 0.002) {
      let qJ = qw - vec2f((3.0 + 2.5 * saturate(${XK()}.z)) * t, 0.0) + wnd * 1.4 + (M1.gb - 0.5) * 3.0;
      let C1 = fxS(qJ, gx, gy, vec2f(30.0, 34.0) * sc, vec2f(0.4, 0.1));
      let C2 = fxS(jTurn(qJ + (C1.gb - 0.5) * 2.0), jTurn(gx), jTurn(gy), vec2f(12.0, 13.0) * sc, vec2f(0.7, 0.3));
      var W3 = vec4f((C1.r - 0.5) * 0.5 + (C2.g - 0.5) * 0.4, 0.0, (C1.b - 0.5) * 0.6, 0.0);
      if (!ln) { W3 = fxW(qJ, gx, gy, vec2f(30.0, 30.0) * sc, 0.2); }
      let sJ = saturate(soK);
      let vJ = 0.5 + ((C1.r - 0.5) * 0.55 + (C1.g - 0.5) * (0.6 + 0.3 * sJ) + (C2.r - 0.5) * (0.45 - 0.15 * sJ) + (C2.g - 0.5) * 0.3 + W3.r * 0.7) * (1.6 - 0.45 * sJ) + (M1.b - 0.5) * 0.35 * sJ;
      let covJ = min(amtJ * 0.9, 0.72 + 0.08 * sJ);
      let wJ = 0.05 + 0.11 * soK + 0.2 * farF;
      let coreJ = fxCut(vJ, covJ, wJ);
      let veilJ = fxCut(vJ + (C2.r - 0.5) * 0.3, min(covJ * (1.35 + 0.3 * sJ), 0.9 + 0.08 * sJ), wJ * 2.0) * 0.9;
      let tJ = coreJ * (4.0 - 1.5 * sJ + (10.0 - 2.0 * sJ) * saturate((vJ - (1.0 - covJ)) * (3.0 - 1.0 * sJ) + 0.3)) + veilJ * (0.6 + 1.0 * soK) * (0.6 + 0.4 * amtJ + 0.4 * (1.0 - sJ));
      let otherJ = fxThick(rv, saturate(max(fresh, max(lip * 0.9, (cycF - 0.5) * 1.4) * k5.w * off8) * k0.z) * 1.1, soft * 2.0) * 14.0;
      rollT = mix(rollT, max(tJ, otherJ * (1.0 - saturate(amtJ * 2.0))), jCr);
      jLump = clamp(((C1.b - 0.5) * 1.2 + (C2.b - 0.5) * 1.0 + W3.b * 1.2 + (vJ - 0.6) * 0.8 + (C1.g - 0.5) * 0.8 * sJ), -1.0, 1.0) * coreJ * jCr;
    }
    tau = max(tau, rollT);`,
  );
  code = rep(
    code,
    '    var bump = (S1.b - 0.5) * 0.6;',
    '    var bump = mix((S1.b - 0.5) * 0.6, jLump, saturate(abs(jLump) * 4.0));',
  );
  code = rep(
    code,
    '      bump = mix(bump, tb, inM * saturate(tt));',
    '      bump = mix(bump, tb, inM * saturate(tt) * (1.0 - 0.6 * saturate(abs(jLump) * 3.0)));',
  );
  code = rep(
    code,
    'rel = clamp(1.0 + bump * 0.8 * k2.y * saturate(thick * 1.5), 0.55, 1.45);',
    'rel = clamp(1.0 + bump * (0.8 + 0.4 * jCr) * k2.y * saturate(thick * 1.5), 0.55 - 0.1 * jCr, 1.45);',
  );
  code = rep(code, 'mv.y += JD.z;', 'mv.y += JD.z;\n      if (jU[8].w > 0.5) { o.fx1.y = JD.x; o.fx1.z = JD.y; }');
  code = rep(
    code,
    'var fxFresh = 0.0; var fxPlume = i.fx1.x;',
    `var fxFresh = 0.0; var fxPlume = i.fx1.x;
  let jG = jU[8].z * jU[1].x * i.fx1.z * smoothstep(4.0, 16.0, sd);
  var jOpen = 0.0; var jBody = 0.0;`,
  );
  code = rep(
    code,
    '    var plumeT = 0.0;\n',
    `    var plumeT = 0.0;
    var jPat = 1.0;
    if (jG > 0.0) {
      let dG = textureSampleLevel(fxMap, clp, fxMapUV(p), 4.0).x * k5.x;
      let fld = i.fx1.y + (dG / (1.0 + dG) - 0.4) * 0.15 + (M1.g - 0.5) * 0.3 + (S1.g - 0.5) * 0.3 * 0.6;
      jPat = smoothstep(0.74 - 0.15, 0.74 + 0.15, fld);
      jOpen = jG * (1.0 - jPat);
      tau *= mix(1.0, mix(0.12, 1.0, jPat), jG);
    }
`,
  );
  code = rep(
    code,
    '      tt = mix(tt, amtT * 3.0 + frA * 6.0, farF * 0.7);',
    `      if (jG > 0.0) {
        //
        let dB = mix(Tb.x, Tw.x, 0.8) * gain; let aB = dB / (1.0 + dB);
        let fB = Tb.y * gain; let aF = fB / (1.0 + fB);
        let vG = 0.5 + (A0.g - 0.5) * 0.8 + (A1.g - 0.5) * 0.5 + (A1.r - 0.5) * 0.4 + W1.r * 0.5 + (A2.r - 0.5) * 0.2;
        let cG = min(saturate(aB * 4.0 + aF * 0.5) * jPat, 0.93);
        let bodyG = fxCut(vG, cG, 0.15 + 0.2 * farF);
        let laceG = fxThick(v8, min(cG * 1.3 + 0.1 * jPat * saturate(aB * 3.0), 0.9), soft * 1.5) * 2.0;
        var tG = bodyG * (6.0 + 6.0 * saturate((vG - (1.0 - cG)) * 2.5 + aF)) + laceG * 0.5;
        tG = max(tG, tt * 0.12 * (1.0 - jPat));
        jBody = bodyG * jG;
        let own = saturate(i.fx2.z * 2.0) * 0.6;
        tt = mix(tt, max(tG, tt * own), jG);
      }
      tt = mix(tt, mix(amtT * 3.0 + frA * 6.0, amtT * 3.0 * jPat, jG), farF * 0.7);`,
  );
  code = rep(
    code,
    '    fxPlume = mix(max(i.fx1.x, Dd.z * 0.5 * (1.0 - 0.6 * lane)) * (0.4 + 1.2 * M1.g), plumeT, inM);',
    '    fxPlume = mix(max(i.fx1.x, Dd.z * 0.5 * (1.0 - 0.6 * lane)) * (0.4 + 1.2 * M1.g), plumeT, inM);\n    fxPlume *= mix(1.0, mix(0.3, 1.0, jPat), jG);\n    fxFresh = max(fxFresh, jBody * 0.6);',
  );
  code = rep(
    code,
    '  alpha *= i.fx2.w;',
    `  alpha *= i.fx2.w;
  if (jG > 0.0) {
    let oG = max(jOpen, jG * (1.0 - fxMix) * (1.0 - smoothstep(0.74 - 0.15, 0.74 + 0.15, i.fx1.y)));
    alpha *= 1.0 - (1.0 - 0.12) * oG * (1.0 - fxMix);
    water *= 1.0 - 0.25 * oG;
  }`,
  );
  code = rep(
    code,
    'water += K * 0.6 * sp9 / (1.0 + sp9 / 8.0) * (0.6 - 0.45 * fgK);',
    'water += K * 0.6 * sp9 / (1.0 + sp9 / 8.0) * (0.6 - 0.45 * fgK) * (1.0 - 0.4 * jG);',
  );
  code = rep(
    code,
    'fc *= form * mix(1.0, rel, 0.6 + 0.4 * waveVis)',
    'fc *= (1.0 + 0.15 * jBody) * form * mix(1.0, rel, (0.6 + 0.4 * waveVis) * (1.0 - 0.4 * jBody))',
  );
  code = rep(
    code,
    '  var o: SceneOut; o.color = vec4f(col, react8);',
    `  if (jK > 0.0) {
    let lit = dot(-jA.xy, normalize(Lh + Vh * 0.7)) * 1.6 + jA.z * 0.06;
    col *= mix(1.0, clamp(exp2(lit * max(jU[2].y, 1.0)), 0.6, 1.5), saturate(jU[2].y) * jK);
    if (jU[3].w > 0.5) { let JB = jS(p, 1); col = mix(col, vec3f(JB.x, JB.z, jA.w) * 0.6, 0.8); if (jU[3].w > 1.5) { col = vec3f(saturate(jA.z / 5.0), saturate(-jA.z / 3.0), jS(p, 3).w * 0.5) * 0.6; } }
  }
  var o: SceneOut; o.color = vec4f(col, react8);`,
  );
  return code;
}
