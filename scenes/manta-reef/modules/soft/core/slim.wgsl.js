function cut(src, from, to, keep = '') {
  const a = src.indexOf(from),
    b = a < 0 ? -1 : src.indexOf(to, a);
  return b < 0 ? src : src.slice(0, a) + keep + src.slice(b);
}

export function slimSheet(material, shade, sheet, lit = false) {
  material = cut(material, '  let ang = u * 6.28318530718;', '  o.albedo = max(col, vec3f(0.0));');
  shade = cut(shade, '  if (mode > 0.5) {', '  let sh = sunShadowSoft(wp, N, 1.5);');
  if (lit) {
    shade = cut(shade, '  let sunE = sunIrradiance(wp);', '  // part modes\n');
    shade = cut(shade, '  let sh = sunShadowSoft(wp, N, 1.5);', '\n}', '  return vec3f(0.0);');
    shade +=
      'var<private> sheetSun: vec3f; var<private> sheetSh: f32; var<private> sheetAmb: vec3f; var<private> sheetAmbB: vec3f;\n';
  } else sheet = cut(sheet, '  // vertex light {', '  // } vertex light\n');
  sheet = sheet.replace(/^(.*)\/\/lit\n/gm, lit ? '$1\n' : '');
  return { material, shade, sheet };
}
