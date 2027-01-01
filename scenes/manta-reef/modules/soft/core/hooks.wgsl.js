export const vertexLit = (hooks) => hooks.some((h) => h.sheet && h.vertexLit);

export function hookShaders(material, shade, hooks, forSheet = false) {
  let mDefs = '',
    mCalls = '',
    sDefs = '',
    sCalls = '';
  const lit = forSheet && vertexLit(hooks);
  for (const h of hooks) {
    if (forSheet && !h.sheet) continue;
    if (h.material && !(forSheet && h.sheet === 'shade')) {
      const [lo, hi] = h.patterns;
      mDefs += h.material + '\n';
      mCalls += `  if (pat >= ${lo} && pat <= ${hi}) { return ${h.name}Material(mi, pat, o, along, u, var_, lp, radMM, fp); }\n`;
    }
    if (h.shade) {
      const [lo, hi] = h.modes;
      sDefs += ((forSheet && h.sheetShade) || h.shade) + '\n';
      sCalls += `  if (mode > ${(lo - 0.5).toFixed(1)} && mode < ${(hi + 0.5).toFixed(1)}) {
    return max(${h.name}Shade(mode, s, wp, ${lit ? 'sheetSun, sheetSh, sheetAmb, sheetAmbB' : 'sunE * caus, softShadowBack(wp + L * 0.025), ambientIrradiance(wp, N), ambientIrradiance(wp, normalize(vec3f(0.0, 0.9, 0.0) - V * 0.8))'}), vec3f(0.0)) / PI;
  }
`;
    }
  }
  const A = '  o.albedo = max(col, vec3f(0.0));\n',
    B = '// fp: pixel footprint',
    C = '  // part modes\n',
    D = 'fn softShade(';
  return {
    material: material.replace(A, () => A + mCalls).replace(B, () => mDefs + B),
    shade: shade.replace(C, () => C + sCalls).replace(D, () => sDefs + D),
  };
}
