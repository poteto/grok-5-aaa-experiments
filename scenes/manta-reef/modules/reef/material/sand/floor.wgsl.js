import { SAND_WGSL_FLOOR } from '../../sand/material.js';
import { MARGIN } from '../../sand/margin.js';

export const f1 = (v) => {
  const s = String(+(+v).toFixed(4));
  return s.includes('.') || s.includes('e') ? s : s + '.0';
};
export const v3 = (a) => `vec3f(${a.map(f1).join(', ')})`;
export const nums = (o) =>
  Object.fromEntries(
    Object.entries(o)
      .filter(([, v]) => typeof v === 'number')
      .map(([k, v]) => [k, f1(v)]),
  );

export function floorWGSL(P, vs) {
  const K = nums(P);
  const HEAD = `@group(2) @binding(6) var smGrit: texture_2d<f32>;\nvar<private> smL: vec3f; //\n@group(3) @binding(6) var sfMargin: texture_2d<f32>;\nvar<private> smM: vec4f; //\n`;
  let src = HEAD + SAND_WGSL_FLOOR,
    ok = true;
  const hook = (a, b) => {
    if (src.includes(a)) src = src.replace(a, () => b);
    else ok = false;
  };
  hook(
    'fn sandSurfaceFull(',
    `
//
fn smChips(xz: vec2f, g: SandGrad, tile: f32, fp: vec4f) -> vec3f {
  let speck = tile / 110.0;
  let k = 1.0 - smoothstep(speck * 0.7, speck * 2.0, mix(sqrt(fp.x * fp.y), fp.y, 0.25));
  let s = 1.0 / tile;
  //
  let t = textureSampleGrad(smGrit, linearRepeat, xz * s, g.dx * (s * 0.6), g.dy * (s * 0.85));
  return (t.xyz - 128.0 / 255.0) * 2.0 * k;
}

fn sandSurfaceFull(`,
  );
  hook(
    '  // ripples. ex2.amp',
    `  let smEdge = (mac2.y - 0.5) * 0.8 + (mac2.w - 0.5) * 0.4;
  let mgE = (mac2.y - 0.5) * 1.3 + (mac2.z - 0.5) * 0.9;
  let mgF = saturate(smM.x + mgE * smoothstep(0.02, 0.3, smM.x));
  let mgC = smoothstep(0.35, 0.6, smM.y + mgE * 0.8 * smoothstep(0.05, 0.4, smM.y)) * ${f1(MARGIN.crust)};
  let mgS = saturate(smM.z + mgE * 0.6 * smoothstep(0.02, 0.3, smM.z));
  let smA = saturate(smL.x + smEdge * smoothstep(0.03, 0.35, smL.x));
  // ripples. ex2.amp`,
  );
  hook(
    'let rmask = amp * (1.0 - 0.7 * ex.cyano);',
    `let rmask = amp * (1.0 - 0.7 * ex.cyano) * (1.0 - ${K.calm} * smA) * (1.0 - 0.75 * max(mgF, mgC)) * mix(1.0, 0.55 + 0.9 * smoothstep(0.35, 0.65, mac.y * 0.6 + mac2.y * 0.4), ${K.breakup});`,
  );
  hook('let swept = clamp(-ex2.relief, 0.0, 1.0);', 'let swept = clamp(-ex2.relief, 0.0, 1.0) * (1.0 - mgS);');
  hook(
    '  // baked bed of forked coral fragments between and beyond the geometric pieces\n  var rubAO = 1.0;\n  if (ex2.rubble > 0.01) {',
    `  //
  var mgAO = 1.0;
  if (smM.w > 0.01) {
    alb = mix(alb, alb * vec3f(0.7, 0.62, 0.52), mgS * ${f1(MARGIN.film)});
    if (mgC > 0.01) {
      let cs = 1.0 / 2.3;
      let ct = sandTex(sandRubbleTex, rot * xz * cs + 0.13, g2, cs);
      let cn = sandTex(sandRubbleN, rot * xz * cs + 0.13, g2, cs);
      let cm = sandTex(sandMacroTex, xz / 1.7 + 0.4, g, 1.0 / 1.7);
      let cm2 = sandTex(sandMacroTex, xz / 1.7 + vec2f(0.412, 0.4), g, 1.0 / 1.7);
      let cm3 = sandTex(sandMacroTex, xz / 1.7 + vec2f(0.4, 0.412), g, 1.0 / 1.7);
      let turfC = mix(vec3f(0.22, 0.16, 0.10), vec3f(0.33, 0.24, 0.15), smoothstep(0.4, 0.6, cm.x));
      let ccaC = vec3f(0.40, 0.26, 0.22);
      var cc = mix(turfC, ccaC, smoothstep(0.5, 0.6, mac2.x * 0.6 + cm.y * 0.4) * 0.7);
      cc = mix(cc, ct.rgb * vec3f(1.05, 0.9, 0.75), cn.z * 0.6) * (0.75 + 0.5 * cm.z);
      //
      let dust = smoothstep(0.5, 0.66, cm.y * 0.6 + cm.z * 0.4) * 0.7;
      cc = mix(cc, alb * 0.9, dust);
      alb = mix(alb, cc, mgC);
      let csl = vec2f(cm2.x - cm.x, cm3.x - cm.x) * 9.0 + ((cn.xy - 0.5) * 3.0) * rot;
      slope = mix(slope, clamp(csl, vec2f(-1.5), vec2f(1.5)), mgC);
      mgAO = 1.0 - 0.25 * mgC * (1.0 - cn.w * 0.6);
    }
  }
  // baked bed of forked coral fragments between and beyond the geometric pieces
  var rubAO = mgAO;
  let rubD = max(ex2.rubble, mgF * ${f1(MARGIN.bed)});
  if (rubD > 0.01) {`,
  );
  src = src.replace(/ex2\.rubble/g, (m, at) => (src.slice(at - 4, at) === 'max(' ? m : 'rubD'));
  hook(
    'rubAO = 1.0 - shade;',
    `rubAO = mgAO * (1.0 - shade);
    if (mgF > 0.05) {
      //
      let rs2 = rs * 0.55;
      let t2 = sandTex(sandRubbleTex, rot * xz * rs2 + 0.61, g2, rs2 * 0.85);
      let n2 = sandTex(sandRubbleN, rot * xz * rs2 + 0.61, g2, rs2 * 0.85);
      let k2 = mix(smoothstep(1.0 - mgF * 0.6, 1.15 - mgF * 0.6, t2.w), mgF * 0.7, farR * 0.6);
      let c2 = k2 * clamp(n2.z * (1.0 + 0.6 * farR), 0.0, 1.0);
      alb *= 1.0 - 0.5 * (1.0 - clamp(n2.w, 0.0, 1.0)) * k2 * (1.0 - c2);
      let s2 = clamp((n2.xy - 0.5) * 4.0, vec2f(-2.0), vec2f(2.0)) * rot;
      alb = mix(alb, t2.rgb * vec3f(1.1, 0.95, 0.78) * clamp(1.0 - dot(s2, frame.sunDir.xz) * (0.3 + 0.4 * farR), 0.65, 1.25), c2 * 0.9);
      slope = mix(slope, s2, c2);
    }`,
  );
  hook('let bed = rt.rgb * lit *', 'let bed = rt.rgb * mix(vec3f(1.0), vec3f(1.15, 1.0, 0.82), smM.w) * lit *');
  const anchor = 'var s = defaultSurface(clamp(alb, vec3f(0.0), vec3f(1.0)), sandPerturb(i.n, slope));';
  hook(
    anchor,
    `if (smA > 0.005 || smL.z > 0.005) {
    let level = smoothstep(0.8, 0.95, i.n.y);
    let rot2 = mat2x2f(0.6, -0.8, 0.8, 0.6);
    var g3: SandGrad; g3.dx = rot2 * g.dx; g3.dy = rot2 * g.dy;
    let ga_ = smChips(xz, g, ${K.gritTile}, fp);
    let gb_ = smChips(rot2 * xz + 0.37, g3, ${K.gritTile} * 0.6, fp);
    let amt = saturate(smA * 1.2 - 0.1 + (trough - 0.4) * 0.3 * smA) * level * ${K.grit};
    alb = mix(alb, alb * ${v3(P.apronTint)}, smA * ${K.tint});
    var tn = ga_.x + gb_.x * 0.8;
    var sl = ga_.yz + vec2f(dot(rot2[0], gb_.yz), dot(rot2[1], gb_.yz)) * 0.8;
    //
    let near = 1.0 - smoothstep(0.003, 0.0055, fp.x);
    if (near > 0.0) {
      let gc_ = smChips(rot * xz + 0.71, g2, ${K.gritTile} * 0.3, fp);
      tn = mix(tn, (gc_.x * 0.45 + gb_.x * 0.2), near);
      sl = mix(sl, vec2f(dot(rot[0], gc_.yz), dot(rot[1], gc_.yz)) * 0.5, near);
    }
    alb *= max(1.0 + tn * amt, 0.3);
    slope += sl * ${K.gritBump} * amt;
    alb *= 1.0 - smL.z * ${K.bed};
  }
  ${anchor}`,
  );
  hook('* rubAO;', `* rubAO * (1.0 - saturate(smL.z) * ${K.bed} * 1.6);`);
  if (!ok) {
    console.warn('sand material: base floor changed, apron skipped');
    src = HEAD + SAND_WGSL_FLOOR;
  }
  return (
    src +
    vs +
    `
@fragment fn fs(i: COut) -> @location(0) vec4f {
  let xz = i.wpos.xz; let e = sfield.rect.z; let w = sfInsideW(xz);
  var t: array<vec4f, 5>;
  for (var k = 0; k < 5; k++) {
    let sg = select(-e, e, (k & 1) == 1);
    t[k] = sfGeoAt(xz + select(select(vec2f(0.0, sg), vec2f(sg, 0.0), k < 3), vec2f(0.0), k == 0));
  }
  let g0 = t[0]; let dx = t[1] - t[2]; let dz = t[3] - t[4];
  let uv = sfUV(xz);
  let ma = mix(vec4f(1.0, 0.12, 0.25, 0.0), textureSampleLevel(sfMatA, linearClamp, uv, 0.0), w);
  let mb = mix(vec4f(0.5, 0.0, 0.0, 0.0), textureSampleLevel(sfMatB, linearClamp, uv, 0.0), w);
  var s: SandIn; s.wpos = i.wpos;
  s.n = sandSafeNorm(vec3f(clamp(-dx.x, -4.0, 4.0), 2.0 * e, clamp(-dz.x, -4.0, 4.0)));
  s.vdist = distance(i.wpos, frame.camPos.xyz);
  s.px = s.vdist * 2.0 / max(frame.proj[1][1] * frame.resolution.y, 1e-3);
  s.ao = ma.x; s.rippleMask = clamp(g0.y, 0.0, 1.0); s.dark = ma.y;
  var ex: SandExtra; ex.hash = ma.z; ex.cyano = ma.w; ex.bio = mb.x; ex.shelter = 0.0;
  smL = mb.yzw;
  smM = textureSampleLevel(sfMargin, linearClamp, uv, 0.0) * w;
  var ex2: SandExtra2;
  ex2.bend = g0.z; ex2.bendG = clamp(vec2f(dx.z, dz.z) / (2.0 * e), vec2f(-${K.bendMax}), vec2f(${K.bendMax}));
  ex2.relief = g0.w; ex2.amp = g0.y; ex2.rubble = smL.y * 0.5 * smoothstep(10.0, 20.0, s.vdist);
  let surf = sandSurfaceFull(s, ex, ex2);
  return vec4f(shadeSurface(surf, i.wpos), 1.0);
}
`
  );
}
