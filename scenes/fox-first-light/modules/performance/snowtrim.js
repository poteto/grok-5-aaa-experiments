const EDITS = [
  [
    [
      'if (TP.feat.y > 0.0 && gvis > 0.01) {',
      'if (TP.feat.y > 0.0 && gvis > 0.01 && max(fmax * 0.5, sqrt(fmax * fmin) * 1.2) < 0.0151) {',
    ],
    ['let lv = clamp(log2(fp * 6.0 / 0.002), 0.0, 7.0);'],
    ['return g * (1.0 - smoothstep(4.0, 5.5, lv));'],
    ['let fp = max(max(fmax * 0.5, sqrt(fmax * fmin) * 1.2), 1e-4);'],
  ],
  [
    ['    let rp = textureSampleGrad(tRip,', '    if (TP.wind.z != 0.0) { let rp = textureSampleGrad(tRip,'],
    [
      'grip = (wu * rp.x + wv2 * rp.y) * TP.wind.z * sat(aux.r * 2.5) * (1.0 - busy * 0.6) * 1.6;',
      'grip = (wu * rp.x + wv2 * rp.y) * TP.wind.z * sat(aux.r * 2.5) * (1.0 - busy * 0.6) * 1.6; }',
    ],
  ],
  [
    [
      'let brdf = min(vec3f(0.6), optBrdf(',
      'var direct = vec3f(0.0); let unlit = max(sv.sharp, sv.soft) <= 0.0; var brdf = vec3f(0.0);\n  if (!unlit) { brdf = min(vec3f(0.6), optBrdf(',
    ],
    [
      '- 0.15 * comp));\n  let alb = TP.tune2.y;\n  var direct = brdf * irr * E * outer * alb * frame.params2.x;',
      '- 0.15 * comp)); }\n  let alb = TP.tune2.y;\n  if (!unlit) { direct = brdf * irr * E * outer * alb * frame.params2.x; }',
    ],
    ['if (sss > 0.0) {\n    let pathF', 'if (sss > 0.0 && !unlit) {\n    let pathF'],
    ['* (1.0 - fvis) * sv.sharp * driftVis;'],
    ['* (1.0 - driftVis) * sv.sharp;'],
    ['* max(sv.soft - sv.sharp, 0.0) * driftVis'],
    [
      'direct += min(specGGX(nSharp, v, l, mix(0.6, 0.5, comp), vec3f(0.018)), vec3f(0.3)) * E * vis * 0.4 * (1.0 - 0.7 * crisp) * (1.0 - inCav0);',
      'if (!unlit) { direct += min(specGGX(nSharp, v, l, mix(0.6, 0.5, comp), vec3f(0.018)), vec3f(0.3)) * E * vis * 0.4 * (1.0 - 0.7 * crisp) * (1.0 - inCav0); }',
    ],
    ['let outer = min(sv.sharp, driftVis);'],
    ['let vis = outer * fvis * lvis;'],
  ],
  [
    [
      'if (V < 0.99) { let aspS = cw.b; amb +=',
      'if (V < 0.99 && outer * sat(cs3.r * 6.0) < 1.0) { let aspS = cw.b; amb +=',
    ],
    ['* (1.0 - outer * sat(cs3.r * 6.0)) * openSun(wp, v) * crease; }'],
  ],
];

EDITS.push([
  [
    'if (det > 0.0) {',
    'let bare0 = dist01 >= 1.0 && (1.0 - dist01) * det * TP.tune.x == 0.0;\n  if (det > 0.0 && !bare0) {',
  ],
  [
    'let f1 = textureSampleGrad(tFine, repSmp, p / TFINE, dpx / TFINE, dpy / TFINE);',
    'var f1 = vec4f(0.0); if (!bare0) { f1 = textureSampleGrad(tFine, repSmp, p / TFINE, dpx / TFINE, dpy / TFINE); }',
  ],
  ['let keep = (1.0 - dist01) * det * TP.tune.x;'],
  ['let gDet = gLm + f1.xy * keep * gk * frame.params2.z;'],
  ['let lvis = mix(1.0, st.w, sat(lk * keep) * 0.6) * mix(1.0, stb.w, sat(lb * keep) * 0.5);'],
  ['* keep;'],
]);

const USES = 25;
export function trimSnow(src) {
  const seen = (src.slice(src.indexOf('fn shade(')).match(/(?<![.\w])(f1|stb?|grip|direct)\b/g) || []).length;
  for (const g of EDITS)
    if (((g !== EDITS[4] && g !== EDITS[2]) || seen === USES) && g.every(([a]) => src.includes(a)))
      for (const [a, b] of g) if (b) src = src.replace(a, () => b);
  return src;
}

let unhook = null;
export function trimHook(dev) {
  const f = dev.createShaderModule;
  dev.createShaderModule = function (d) {
    return f.call(this, d.label === 'snowSurface' ? { ...d, code: trimSnow(d.code) } : d);
  };
  unhook = () => {
    delete dev.createShaderModule;
    unhook = null;
  };
}
export const endTrim = () => unhook?.();

let last = null,
  n = 0,
  order = null;
export function opaqueOrder(mods, on = true) {
  if (!on) return mods;
  if (last === mods && n === mods.length) return order;
  last = mods;
  n = mods.length;
  const first = mods.filter((m) => m.name === 'fox' || m.name === 'fur');
  order = mods[0]?.name === 'terrain' ? [...first, ...mods.filter((m) => !first.includes(m))] : mods;
  return order;
}
