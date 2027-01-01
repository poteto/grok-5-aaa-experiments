import { COMMON } from './common.js';
import { pixelKernel } from './preload.js';

const cutBody = (code, head) => {
  const i = code.indexOf(head);
  if (i < 0) return null;
  const a = i + head.length,
    e = code.indexOf('\n}', a);
  return e < 0 ? null : code.slice(a, e);
};
const GUARD = 'let dim = textureDimensions(dst); if (any(g.xy >= dim)) { return; }';
/*                                                                                                        */
export function bloomBoth(code) {
  const H = (n) => `@compute @workgroup_size(8, 8) fn ${n}(@builtin(global_invocation_id) g: vec3u) {`;
  const d = cutBody(code, H('down')),
    u = cutBody(code, H('up'));
  if (!d?.includes(GUARD) || !u?.includes(GUARD)) return null;
  return (
    code.slice(0, code.indexOf(H('down'))) +
    `var<private> fpb_up: bool;
fn fpb_dim() -> vec2u { return select(max(textureDimensions(src) >> vec2u(1), vec2u(1)), textureDimensions(add_), fpb_up); }
${H('bloom')}
  if (fpb_up) {${u.replace(GUARD, 'let dim = fpb_dim();')}
  } else {${d.replace(GUARD, 'let dim = fpb_dim();')}
  }
}`
  );
}
/*                                                                                      */
export function finalWithSun(fin, common, sunvis) {
  const body = cutBody(sunvis, '@compute @workgroup_size(1) fn sunvis() {');
  const store = 'o[0] = vec4f(v / 16.0, 0, 0, 0);',
    vs = '@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return ';
  const fs = '@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {',
    decl = '@group(0) @binding(4) var<storage, read> glare: array<vec4f>;';
  if (
    !body?.includes(store) ||
    ![vs, fs, decl, 'glare[0].x'].every((x) => fin.includes(x)) ||
    /struct (Frame|Solid)\b/.test(fin)
  )
    return null;
  const frame = /struct Frame \{[^]*?\};/.exec(common)?.[0],
    lib = common.match(/struct (Mat|Light) \{[^}]*\}/g);
  if (!frame || !lib) return null;
  const out =
    [
      common.includes('diagnostic(off, derivative_uniformity)') ? 'diagnostic(off, derivative_uniformity);' : '',
      ...lib,
      frame,
    ].join('\n') +
    '\n' +
    fin
      .replace(
        decl,
        () => `@group(0) @binding(4) var gD: texture_2d<f32>;
@group(0) @binding(5) var<uniform> F: Frame;
fn sunVis() -> f32 {${body.replace(store, 'return v / 16.0;')}
}
struct FinV { @builtin(position) p: vec4f, @location(0) @interpolate(flat) v: f32 }`,
      )
      .replace(
        vs + 'vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0, 1); }',
        '@vertex fn vs(@builtin(vertex_index) i: u32) -> FinV { var v = 0.0; if (U.c.z > 0.0) { v = sunVis(); } return FinV(vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0, 1), v); }',
      )
      .replace(
        fs,
        'var<private> glareV: f32;\n@fragment fn fs(fv: FinV) -> @location(0) vec4f { let fc = fv.p; glareV = fv.v;',
      )
      .replaceAll('glare[0].x', 'glareV');
  return out.includes(vs) || /\bglare\b/.test(out.replace(/\/\/[^\n]*/g, '')) ? null : out;
}
/*                                                                                   */
export const leanPost = (device, shader, o) =>
  globalThis.__opticsPost ? globalThis.__opticsPost(device, shader, o, leanPost0) : leanPost0(device, shader, o);
async function leanPost0(device, shader, { TAA, BLOOM, FINAL, SUNVIS, format, one = false }) {
  const capFormat = one && format === 'bgra8unorm' ? format : 'rgba8unorm';
  const both = bloomBoth(BLOOM),
    fin2 = finalWithSun(FINAL, COMMON, SUNVIS);
  const rp = (module, f) =>
    device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [{ format: f }] },
    });
  const finals = async (code, tag) => {
    const c = await shader(code, tag);
    if (one && capFormat === format) {
      const f = await rp(c, format);
      return [f, f];
    }
    return Promise.all([rp(c, format), rp(c, 'rgba8unorm')]);
  };
  const bloom1 = async () => {
    const k = both && (await pixelKernel(device, both, 'bloom', { mode: 'fpb_up', enabled: 'only', full: true }));
    if (k) return [k, k, true];
    return [
      ...(await Promise.all([
        pixelKernel(device, BLOOM, 'down', {
          module: 'bloom',
          dims: 'max(textureDimensions(src) >> vec2u(1), vec2u(1))',
          full: true,
        }),
        pixelKernel(device, BLOOM, 'up', { module: 'bloom', dims: 'textureDimensions(add_)', full: true }),
      ])),
      false,
    ];
  };
  const out = async () => {
    if (fin2)
      try {
        return [...(await finals(fin2, 'final')), null];
      } catch (e) {
        console.warn('sun visibility stays separate: ' + e.message);
      }
    const [f, sv] = await Promise.all([
      finals(FINAL, 'final'),
      shader(SUNVIS, 'sunvis').then((module) =>
        device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'sunvis' } }),
      ),
    ]);
    return [...f, sv];
  };
  const [taa, [down, up, merged], [fin, cap, sv]] = await Promise.all([
    pixelKernel(device, TAA, 'taa', { full: true }),
    bloom1(),
    out(),
  ]);
  return { taa, down, up, sv, fin, cap, merged, capFormat };
}
