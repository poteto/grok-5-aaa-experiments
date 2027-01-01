//
//
const HEAD = '@group(0) @binding(0) var<uniform> F: Frame;';
const AT = 'if (id == 0u) { textureStore(gD, pix, vec4f(1e9)); textureStore(gE, pix, vec4u(0)); return; }';
export const COVER_BINDING = 16;

//
export function coverResolve(code) {
  if (!code.includes(HEAD) || !code.includes(AT) || code.includes(`@binding(${COVER_BINDING})`)) return null;
  return {
    binding: COVER_BINDING,
    source: code
      .replace(HEAD, `${HEAD}\n@group(0) @binding(${COVER_BINDING}) var coverT: texture_2d<u32>;`)
      .replace(AT, `if (textureLoad(coverT, pix, 0).x != 0u) { id = 0u; }\n  ${AT}`),
  };
}
