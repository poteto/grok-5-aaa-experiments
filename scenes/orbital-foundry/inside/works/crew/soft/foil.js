import { SLOT, PIECES } from './payload-layout.js';
import { FOIL_SPEC, TAB, GEN, SLOPE } from './foil-field.js';
import { envWgsl } from './foil-env.js';
import { fineWgsl, BASE_SPEC } from './foil-fine.js';
const K = globalThis.__texkit || (await import('../../../lib/texkit.js').catch(() => null));
const TX = K?.streamSurface?.('foil.mli', BASE_SPEC);
const TUNE = { relief: 1.0, keep: 1.38, gain: 0.3, rough: 0.2, metal: 0.82, ...(globalThis.__cfg?.foil || {}) };
const f = (v) => (+v).toFixed(5);
const NP = PIECES.length,
  GS = GEN[2] / 0.2;
export function foilMat(name, m) {
  return {
    ...m,
    shader: 'flSurf',
    rough: TUNE.rough,
    bump: 0,
    metal: 1,
    params: [m.params?.[0] ?? 1, 0, 0, 0],
    part: { ...(m.part || {}), flags: 10 },
  };
}
const BODY = /* wgsl */ `
const fl_tab = array<vec4f, ${NP}>(${TAB.map((r) => `vec4f(${r.map(f).join(', ')})`).join(', ')});
var<private> fl_em: vec3f;
fn flSurf(s0: MkSurf, i: MkIn, V: vec3f, x: MkExtra) -> MkSurf {
  var s = s0;
  let foot = max(length(i.dpx), length(i.dpy));
  var r = vec4f(${f(GEN[0])}, ${f(GEN[1])}, ${f(GS)}, ${f(GS)});
  let k = i32(floor((i.uv.x - ${SLOT}.0) * 0.5 + 0.5));
  var loc = clamp(i.uv, vec2f(-0.2), vec2f(0.2));
  if (k >= 0 && k < ${NP}) { r = fl_tab[k]; loc = vec2f(i.uv.x - ${SLOT}.0 - 2.0 * f32(k), i.uv.y); }
  let lim = vec2f(0.02);
  let q = tx_sample(${TX}, r.xy + loc * r.zw, clamp(i.duvx, -lim, lim) * r.zw, clamp(i.duvy, -lim, lim) * r.zw);
  let fd = fl_fine(r.xy + loc * r.zw, clamp(i.duvx, -lim, lim) * r.zw, clamp(i.duvy, -lim, lim) * r.zw, min(length(i.dpx), length(i.dpy)), (q.xy * 2.0 - 1.0) * ${f(SLOPE)});
  let g = (q.xy * 2.0 - 1.0) * ${f(SLOPE * TUNE.relief)} + fd.xy * ${f(TUNE.relief)};
  let n = normalize(i.ng - (i.tangent * g.x + i.btan * g.y));
  let far = saturate(foot * 400.0 - 0.3);

  let Nw = normalize(x.toWorld * n);
  let R = reflect(normalize(x.pos), Nw);
  let E = fl_env(R, 0.004 + foot * 5.0);
  let gold = s0.albedo * q.z * vec3f(1.0, 0.98, 0.8) * (1.0 - 0.06 * fd.z);
  //                                                                             
  let m = clamp(E * ${f(TUNE.keep)}, 0.06, 1.3);
  s.albedo = mix(gold * gold, gold, saturate(m * 1.5)) * m;
  s.metal = ${f(TUNE.metal)};
  s.rough = s0.rough + 0.03 * q.w + far * 0.05 + 0.015 * fd.w;
  s.n = n;
  //                                                                            
  let face = 0.25 + 0.75 * smoothstep(-0.3, 0.4, dot(normalize(x.toWorld * i.ng), OF.sun.xyz));
  let L = E * ${f(TUNE.gain)} * i.ao * i.ao * face;
  let c = mix(gold, vec3f(1.0, 0.93, 0.78), saturate(L * 0.4 - 0.3)) * L;
  fl_em = c / (1.0 + c.r * 0.4) * (max(dot(OF.sunE.rgb, vec3f(0.3333)), 0.5) / 3.14159);
  return s;
}
fn flSurf_emit(s: MkSurf, i: MkIn, V: vec3f, x: MkExtra) -> vec3f { return fl_em; }
`;
export const FOIL_SHADERS = {
  flSurf: TX
    ? envWgsl(TX) + fineWgsl() + BODY
    : 'fn flSurf(s0: MkSurf, i: MkIn, V: vec3f, x: MkExtra) -> MkSurf { return s0; }',
};
