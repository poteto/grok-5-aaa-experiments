//
//
import * as B from './bold/shade.js';
import * as H from './horn/shade.js';

const size = Math.ceil(Math.max(B.KEYS.length, H.KEYS.length) / 4);
export const airBytes = size * 16;
const cut = (s, a, b) => {
  if (!s.includes(a)) throw new Error('air code: ' + a);
  return s.replace(a, b);
};
function code(air) {
  const own = (S, k) => {
    const re = new RegExp(`\\bU_(${S.KEYS.join('|')})\\b`, 'g'),
      ren = (t) => t.replace(re, `${k}_$1`).replace(/\bhnAirK\b/, k + 'AirK');
    return (
      ren(S.AIRK.replace(/fn owOnR[^\n]*\nfn owAirD[^\n]*\n/, '')) +
      '\n' +
      S.KEYS.map((n, i) => `fn ${k}_${n}() -> f32 { return hnU[${i >> 2}][${i & 3}]; }`).join('\n') +
      '\n'
    );
  };
  let s = cut(
    B.airWGSL(''),
    'let p = vec3f(uv.x, textureLoad(aH, ij, 0).x, -uv.y);',
    'let west = aG.w > 0.5; let p = select(vec3f(uv.x, textureLoad(aH, ij, 0).x, -uv.y), vec3f(-uv.y, textureLoad(aH, ij, 0).x, -uv.x), west);',
  );
  s = cut(
    s,
    'let eye = vec3f(0.0, 60.0, 280.0);',
    'let eye = select(vec3f(0.0, 60.0, 280.0), vec3f(-60.0, 0.0, 30.0), west);',
  );
  return (
    air +
    `@group(1) @binding(7) var<uniform> hnU: array<vec4f, ${size}>;
fn owOnR() -> bool { return frame.envP[0].x > 0.5; }
fn owAirD(p: vec3f, eye: vec3f, dist: f32) -> f32 { return mix(dist, distance(owAt(p), eye), select(n_oD(), w_oD(), aG.w > 0.5)); }
${own(B, 'n')}${own(H, 'w')}fn hnAirK(p: vec3f, dist: f32, seam: f32) -> vec2f { if (aG.w > 0.5) { return wAirK(p, dist, seam); } return nAirK(p, dist, seam); }
` +
    s.slice(s.indexOf('@group(1) @binding(0) var aMaps'))
  );
}
const made = new WeakMap();
export function airPipe(ctx, air, L, pl) {
  const d = ctx.device;
  let m = made.get(d);
  if (!m || m.air !== air || m.f !== ctx.frameBGL)
    made.set(
      d,
      (m = {
        air,
        f: ctx.frameBGL,
        layout: L,
        job: Promise.resolve().then(() => ctx.compute(ctx.commonWGSL + code(air), 'bold-air', 'main', pl)),
      }),
    );
  return m;
}
