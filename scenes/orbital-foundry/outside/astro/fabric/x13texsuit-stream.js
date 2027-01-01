import { CORE, TILE, direct } from './x13texsuit-core.js';
import { T, fineCore, fineWgsl, castWgsl, edit } from './x13texsuit-fine.js';
const G = globalThis;
const K =
  G.__texkit || (typeof document !== 'undefined' ? await import('../../../lib/texkit.js').catch(() => null) : null);
const ST = (G.__x13texsuit ||= { on: false });
if (!ST.on && K?.streamSurface && !G.__cfg?.stream?.off && !G.__streamReg?.sealed && !G.__texkitReg?.sealed) {
  const spec = {
    tile: TILE,
    texel: TILE / 1024,
    layers: 8,
    pack: 'lean',
    derive: false,
    entry: 'x13texsuit_detail',
    detail: CORE,
  };
  if (T) {
    Object.assign(spec, { layers: 13, resident: true, entry: 'x13texsuit_fine', detail: fineCore(CORE) });
    ST.fine = true;
    T.tex4Cost('texsuit', { lock: 0.04, work: 0.07, close: 0.1, 'work-2': 0.06 });
  }
  K.streamSurface('texsuit.cloth', spec);
  ST.on = true;
}
/*                                                     */
export const FINE = (src, list, cast) =>
  ST.fine ? fineWgsl(T.tex4Q) + (cast ? castWgsl(T.tex4Q) : '') + edit(src, list) : src;

export const SAMPLE = (p) =>
  ST.on
    ? `fn ${p}get(uv:vec2f,t:f32,l:u32)->vec4f{let s=tx_streamLayer(TX_texsuit_cloth,uv,l,vec2f(t,0),vec2f(0,t));return vec4f(-s.n.xy/max(s.n.z,0.3),s.color.g-1.0,s.rough);}`
    : K?.streamSurface
      ? `fn ${p}get(uv:vec2f,t:f32,l:u32)->vec4f{return vec4f(0);}`
      : direct(CORE, p) +
        `fn ${p}get(uv: vec2f, t: f32, l: u32) -> vec4f { let d = ${p}detail(uv, t, l); return vec4f(d.slope, d.color.g - 1.0, d.rough); }`;

export const tight = (src, p) =>
  src
    .replace(/ *\/\/.*$/gm, '')
    .replace(/\n +/g, '\n')
    .replace(/\n+/g, '\n')
    .replace(/ ([=+*\/<>&|?:]+|-(?!>)) /g, '$1')
    .replace(/, /g, ',')
    .replace(/@/g, p);
