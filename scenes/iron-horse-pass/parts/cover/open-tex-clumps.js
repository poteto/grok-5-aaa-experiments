//
//
const EDITS = [
  [
    'var s = terrainVisN(sp, up);',
    `var s = terrainVisN(sp, up);
  var otl = vec3f(0.0);
  if ((mat <= 1u || mat == 9u) && I.a.x > -150.0 && I.a.x < -104.0 && I.a.y < -12.0 && I.a.z > -65.0 && I.a.z < 66.0) {
    let g = I.c.xy / max(length(I.c.xy), 0.5);
    otl = vec3f(-g.x * 2.5, 1.5, -g.y * 2.5);
    if (s < 0.9) { s = max(s, terrainVisN(sp + otl + vec3f(0.0, 1.5, 0.0), up)); }
  }`,
  ],
  ['let so = sp + frame.sunDir.xyz', 'let so = sp + otl + frame.sunDir.xyz'],
  ['o.e = vec4f(I.d.z,', 'o.l = vec4f(o.l.rgb * (1.0 + 0.4 * step(0.5, otl.y)), o.l.w); o.e = vec4f(I.d.z,'],
];
export const clumps = (s) =>
  EDITS.every(([a]) => s.includes(a)) ? EDITS.reduce((o, [a, b]) => o.replace(a, b), s) : s;
