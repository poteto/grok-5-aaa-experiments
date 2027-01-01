export const LOD_SHADE = {
  key: 'j8shade1',
  wgsl: /* wgsl */ `
fn j8LodShade(s0: Surface, l: vec4f) -> Surface {
  var s = s0; let occ = 1.0 - saturate(l.x);
  if (s.model.w > 7.5) { s.aux.y = (1.0 + s.aux.y) * occ - 1.0; }
  else if (any(s.transmission > vec3f(0.0))) { s.ao *= max(0.0, (occ - 0.25) / 0.75); }
  else if (s.aux.w == 2.0) { s.aux = vec4f(s.aux.x, (1.0 + s.aux.y) * occ - 1.0, (1.0 + s.aux.z) * occ - 1.0, 2.0); }
  else if (s.aux.w == 0.0 && occ < 0.999) { s.aux = vec4f(0.0, occ - 1.0, occ - 1.0, 2.0); }
  else { s.ao *= occ; }
  s.roughness = min(1.0, sqrt(sqrt(s.roughness * s.roughness * s.roughness * s.roughness + l.z * l.z * l.z * l.z)));
  return s;
}`,
  surface: 's = j8LodShade(s, gLight);',
  sun: 'shadow *= 1.0 - saturate(gLight.y);',
};
