import { spdOff, spdCheck } from './state.js';

export async function spdLightCull(E, name, src) {
  if (name !== 'wispLight') return E.compute(name, src);
  try {
    const den = E.g.named.wp_d,
      lit = E.g.named.wp_l;
    const at = /let q = \(vec3f\(id\) \+ 0\.5\) \/ vec3f\(D\);/;
    const outs = [...src.matchAll(/@out\s+tex3\s+(\w+)\s*:/g)].map((m) => m[1]);
    if (
      !den ||
      den.mips < 2 ||
      !at.test(src) ||
      !outs.length ||
      !/@in\s+tex3\s+wp_d\s*;/.test(src) ||
      !/let D = textureDimensions\(/.test(src)
    )
      throw new Error('wispLight changed');
    if (
      !lit ||
      lit.w !== den.w ||
      lit.h !== den.h ||
      lit.t.depthOrArrayLayers !== den.t.depthOrArrayLayers ||
      den.w % 2 ||
      den.h % 2 ||
      den.t.depthOrArrayLayers % 2
    )
      throw new Error('unexpected grid size');
    const cut = `
    { var spd_o = 0.0; let spd_e = 1.0 / vec3f(D);
      for (var spd_k = 0; spd_k < 8; spd_k++) { spd_o += textureSampleLevel(wp_d, sLin, q + (vec3f(f32(spd_k & 1), f32((spd_k >> 1) & 1), f32(spd_k >> 2)) * 2.0 - 1.0) * spd_e, 1.0).w; }
      if spd_o <= 0.0 { ${outs.map((o) => `textureStore(${o}, id, vec4f(0));`).join(' ')} return; } }`;
    const out = src.replace(at, (m) => m + cut);
    await spdCheck(E, out);
    return await E.compute(name, out);
  } catch (e) {
    spdOff('lightcull', e);
    return E.compute(name, src);
  }
}
