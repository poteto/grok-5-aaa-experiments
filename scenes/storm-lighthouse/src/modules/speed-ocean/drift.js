import { rewrite } from './rewrite.js';

export function fastDrift(src, texSize = 1024) {
  const n = src.match(/textureSampleLevel\(grainT, rep, i\.uv \* vec2f\(([\d.]+), ([\d.]+)\) \+ i\.d\.xy, ([\d.]+)\)/);
  const f = src.match(/textureSampleLevel\(grainT, rep, i\.uv \* vec2f\(([\d.]+), ([\d.]+)\) \+ i\.d\.zx, ([\d.]+)\)/);
  if (!n || !f) return { code: src, applied: [] };
  const lod = (m) => `max(${m[3]}, 0.5 * log2(max(tpp.x * tpp.y * ${(+m[1] * +m[2]).toPrecision(6)}, 1e-6)))`;
  return rewrite(src, [
    {
      name: 'grain-lod',
      when: (s) => !s.includes('@location(5)'),
      subs: [
        ['@location(4) up: f32 };', '@location(4) up: f32, @location(5) @interpolate(flat) lod: vec2f };'],
        [
          'o.d = q.d; o.e = vec2f(q.c.w, r2);',
          `o.d = q.d; o.e = vec2f(q.c.w, r2);\n  let tpp = pix * ${texSize}.0 / max(vec2f(maj, r2), vec2f(1e-5));\n  o.lod = vec2f(${lod(n)}, ${lod(f)});`,
        ],
        [n[0], n[0].replace(`, ${n[3]})`, ', i.lod.x)')],
        [f[0], f[0].replace(`, ${f[3]})`, ', i.lod.y)')],
      ],
    },
  ]);
}
