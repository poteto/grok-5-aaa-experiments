//
//
//
//
//
//
import * as skin from './skin.js';
import * as drive from './drive.js';
import * as dock from './dock.js';
const MODS = [
  ['skin', skin],
  ['drive', drive],
  ['dock', dock],
]
  .map(([n, m], k) => ({ n, m, g: 8 + k }))
  .filter((q) => q.m.wgsl);
const b8 = (v) => Math.max(0, Math.min(255, Math.round(v || 0)));

export function hxPrepare(prep) {
  if (!MODS.length) return prep;
  return (model) => {
    const base = prep(model);
    return model.parts.map((p, i) => {
      for (const { m, g } of MODS) {
        const r = m.pick(model, p, i, base[i]);
        if (r)
          return {
            ...(r.keep || {}),
            user: [((g << 24) | (b8(r.data) << 16) | (b8((r.age || 0) * 255) << 8) | b8(r.id)) >>> 0, r.post ? 1 : 0],
            extra: r.extra || [0, 0, 0, 0],
          };
      }
      return base[i];
    });
  };
}
export function hxWrap(src, forge) {
  if (!MODS.length) return src;
  //
  const calls = MODS.filter((q) => !(forge && q.n === 'drive' && src.includes('fn hx_drive_next(')))
    .map(({ n, g }) => `if (g == ${g}u) { s = hx_${n}(s, i, V, x, id, close); }`)
    .join('\n  ');
  const code =
    MODS.map((q) => q.m.wgsl).join('\n') +
    `
fn hx_run(s0: MkSurf, i: MkIn, V: vec3f, x: MkExtra) -> MkSurf {
  var s = s0; let g = x.user.x >> 24u; let id = x.user.x & 255u; let close = dr_on(x.time);
  ${calls}
  ${forge ? 'let a = f32((x.user.x >> 8u) & 255u) / 255.0; if (a > 0.0 && fs_on(x.time)) { let t = fs_vessel(s, x); s.albedo = mix(s.albedo, t.albedo, a); s.metal = mix(s.metal, t.metal, a); s.rough = mix(s.rough, t.rough, a); s.coat = mix(s.coat, t.coat, a); s.aniso = mix(s.aniso, t.aniso, a); }' : ''}
  let nv = dot(s.n, V); if (nv < 0.02) { s.n = normalize(s.n + V * (0.02 - nv)); }
  return s;
}
`;
  return (
    code +
    src.replace(
      'fn of_material(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {',
      `fn of_material(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {
  // one call site, so the whole material stack is compiled once
  let hxw = (x.user.x >> 24u) >= 8u && (x.user.x >> 24u) < 11u && !ofm_special(x);
  var y = x; if (hxw) { y.user = vec2u(0u); y.extra = vec4f(0.0); }
  var hb: MkOut; hb.s = mk_default_surf(i.ng);
  if (!hxw || x.user.y != 0u) { hb = hx_base(i, V, y); }
  if (!hxw) { return hb; }
  return ofm_out(i, x, hx_run(hb.s, i, V, x));
}
fn hx_base(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {`,
    )
  );
}
