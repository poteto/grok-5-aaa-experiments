//
//
//
//
//
//
//
//
//
//
//
//
//
import * as ledge from './layer-ledge.js';
import * as kit from './layer-kit.js';
const LAYERS = [
  ['ledge', ledge, 100],
  ['kit', kit, 115],
];

export async function addLayers(env, base, set) {
  const on = LAYERS.filter(([n]) => env.param('asclayer_' + n, 1));
  const R = await Promise.all(
    on.map(([n, m]) =>
      Promise.resolve(m.layer(env, { ...base, set })).catch((e) => {
        console.error('ascent rock layer ' + n + ': ' + ((e && e.stack) || e));
        return null;
      }),
    ),
  );
  let pieces = set.pieces,
    textures = [...(set.textures || [])],
    code = '',
    pick = '';
  const added = [];
  R.forEach((r, i) => {
    if (!r) return;
    const [n, , tag] = on[i];
    if (r.drop) pieces = pieces.filter((P) => !r.drop.includes(P.name));
    if (r.edit) pieces = r.edit(pieces);
    const own = r.wgsl && !env.baking;
    if (own) {
      const off = textures.length;
      textures.push(...(r.textures || []));
      code +=
        r.wgsl
          .replace(/fn\s+flintMat/, `fn ${n}_mat`)
          .replace(/@binding\(\s*(\d+)u?\s*\)/g, (s, b) => (+b >= 8 && +b < 40 ? `@binding(${+b + off})` : s)) + '\n';
      pick += `if (abs(I.aux.b * 255.0 - ${tag}.0) < 6.0) { return ${n}_mat(I); }\n`;
    }
    for (const P of r.pieces || []) {
      const Q = { ownSun: true, cast: false, cull: 'back', ...P };
      if (own) {
        const nv = Q.pos.length / 3,
          a = Q.aux ? Uint8Array.from(Q.aux) : new Uint8Array(nv * 4);
        for (let k = 0; k < nv; k++) a[k * 4 + 2] = tag;
        Q.aux = a;
        if (!Q.uv) Q.uv = new Float32Array(nv * 2);
        if (Q.atlas?.aux) {
          Q.atlas = { ...Q.atlas };
          delete Q.atlas.aux;
        }
      }
      if (env.baking) delete Q.uv;
      added.push(Q);
    }
    console.log(
      `ascent rock layer ${n}: ${(r.pieces || []).length} pieces, ${(r.pieces || []).reduce((s, P) => s + P.idx.length / 3, 0)} triangles`,
    );
  });
  let wgsl = set.wgsl;
  if (code)
    wgsl =
      (wgsl || 'fn flintMat(I: FlintIn) -> FlintOut { return flintPass(I); }\n').replace(
        /fn\s+flintMat/,
        'fn asc_base_mat',
      ) +
      '\n' +
      code +
      `fn flintMat(I: FlintIn) -> FlintOut {\n${pick}return asc_base_mat(I); }\n`;
  return { ...set, pieces: [...pieces, ...added], textures, wgsl };
}
