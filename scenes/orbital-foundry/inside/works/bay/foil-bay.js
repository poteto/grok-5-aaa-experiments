import { GEN, SLOPE } from '../crew/soft/foil-field.js';
import { envWgsl } from '../crew/soft/foil-env.js';
import { BASE_SPEC, FINE_TX, FINE_NAME, FINE_SPEC, sheetWgsl } from '../crew/soft/foil-fine.js';
const TUNE = { relief: 0.8, keep: 0.9, rough: 0.27, ...(globalThis.__cfg?.foilBay || {}) };
const f = (v) => (+v).toFixed(5);
const H = GEN[2] - 0.004,
  SC = 0.6;
export const FOIL_STREAM = { 'foil.mli': BASE_SPEC, ...(FINE_TX ? { [FINE_NAME]: FINE_SPEC } : {}) };
export function foilBayWgsl({ stream } = {}) {
  const head =
    'fn foilBay(s0: S, kind: u32, c0: vec3f, r0: f32, m0: f32, wear: f32, ex: f32, uv: vec2f, ext: vec2f, sd: f32, aux: f32, P: vec3f, N: vec3f) -> S {';
  if (!stream) return `${head} return s0; }`;
  const field = FINE_TX
    ? `
  let bad = aux > 0.99 || min(length(gdx), length(gdy)) < 0.00005;
  let sh = fl_sheet(uv, ext, fract(sd + dot(ext, vec2f(3.7, 1.9))), select(gdx, vec2f(0.002, 0.0), bad), select(gdy, vec2f(0.0, 0.002), bad));
  let g = sh.xy; let tone = 1.08 - 0.04 * sh.z;`
    : `
  let m = fract((uv / ${f(SC)} + sd * vec2f(7.31, 3.17)) * 0.5) * 2.0;
  let sg = select(vec2f(-1.0), vec2f(1.0), m < vec2f(1.0));
  let k = ${f((2 * H) / SC)};
  let q = tx_sample(TX_foil_mli, vec2f(${f(GEN[0])}, ${f(GEN[1])}) + (1.0 - abs(m - 1.0) * 2.0) * ${f(H)}, gdx * k, gdy * k);
  let g = (q.xy * 2.0 - 1.0) * sg * ${f(SLOPE)}; let tone = q.z;`;
  return (
    envWgsl('TX_foil_mli') +
    sheetWgsl() +
    /* wgsl */ `
${head}
  var s = s0;${field}
  let ed = select(vec2f(9.0), min(uv, ext - uv), min(ext.x, ext.y) > 0.12);
  let tape = 1.0 - smoothstep(0.022, 0.03 + fp, min(ed.x, ed.y));
  s.bump = g * ${f(TUNE.relief)} * (1.0 - 0.8 * tape);
  let n = normalize(N - hdT * s.bump.x - hdB * s.bump.y);
  let E = fl_env(reflect(normalize(P - u.toL[3].xyz), n), 0.02 + fp * 10.0);
  let col = c0 * (tone - 0.1 * tape);
  s.alb = col * ${f(TUNE.keep)} * clamp(0.6 + E * 0.9, 0.6, 1.3);
  s.rough = mix(${f(TUNE.rough)} + saturate(fp * 150.0) * 0.08, 0.4, tape);
  return s;
}`
  );
}
