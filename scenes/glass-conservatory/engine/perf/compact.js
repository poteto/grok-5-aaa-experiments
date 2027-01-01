import { VS_ARGS, VERTEX_IN_WGSL } from './vertex-wgsl.js';
import { CSTRIDE } from './compact-pack.js';
import { PERF } from './config.js';

export const packOn = (r) => !!(r.opts?.tune?.pack ?? PERF.pack);

const FETCH = /* wgsl */ `
struct PfzIn {
  @location(0) p: vec3f, @location(1) n: vec2u, @location(2) w: vec2f, @location(3) c: vec2u, @location(4) t: u32
};

fn pfzTab(i: u32) -> vec4f {
  let k = i >> 2u; let s = i & 3u;
  if (s == 0u) { return instances[k].m0; }
  if (s == 1u) { return instances[k].m1; }
  if (s == 2u) { return instances[k].m2; }
  return instances[k].params;
}
fn pfzLoad(a: PfzIn) -> VIn {
  let m = arrayLength(&instances); let ht = instances[m - 1u].m0; let z = m * 4u;
  var v: VIn;
  v.pos = a.p;
  v.nrm = vec3f(unpack2x16snorm(a.n.x), unpack2x16snorm(a.n.y).x) * ht.x;
  v.uv = a.w;
  v.col = vec4f(unpack2x16unorm(a.c.x), unpack2x16unorm(a.c.y));
  v.wind = pfzTab(z - u32(ht.y) + ((a.t & 0xffffu) | (a.n.y & 0xff0000u)));
  v.extra = pfzTab(z - u32(ht.z) + ((a.t >> 16u) | ((a.n.y >> 24u) << 16u)));
  return v;
}
`;
const ENTRY = `(${VS_ARGS}) -> VOut {`,
  ENTRY2 = `(${VS_ARGS.replace('v: VIn', 'pfzIn: PfzIn')}) -> VOut {\n  let v = pfzLoad(pfzIn);`;
const at = (shaderLocation, offset, format) => ({ shaderLocation, offset, format });

export const FORMAT = {
  key: 'pfz',
  buffers: [
    {
      arrayStride: CSTRIDE,
      attributes: [
        at(0, 0, 'float32x3'),
        at(1, 12, 'uint32x2'),
        at(2, 20, 'float32x2'),
        at(3, 28, 'uint32x2'),
        at(4, 36, 'uint32'),
      ],
    },
  ],
  patch(w) {
    return w.replace(VERTEX_IN_WGSL, () => VERTEX_IN_WGSL + FETCH).replace(ENTRY, () => ENTRY2);
  },
};
export const formatFits = (surface, caster) =>
  ENTRY.startsWith('(v: VIn,') &&
  surface.includes(VERTEX_IN_WGSL) &&
  surface.includes(ENTRY) &&
  caster.includes(ENTRY) &&
  !/arrayLength\(\s*&instances/.test(surface);

export function withTail(inst, tail) {
  const out = new Uint32Array(inst.length + tail.length);
  new Float32Array(out.buffer, 0, inst.length).set(inst);
  out.set(tail, inst.length);
  return out;
}

export const ID_INSTANCES = 1024,
  ID_ENTRIES = 1 << 22;
const ID_VS = '  o.wp = wp;',
  ID_FS = 'si.extra = i.extra; si.iparams = i.iparams;';
const ID_HEAD = 'let pfzM = arrayLength(&instances); let pfzH = instances[pfzM - 1u].m0;';
export const ID_FORMAT = {
  key: 'pfzi',
  base: 'pfz',
  buffers: FORMAT.buffers,
  patch(w) {
    w = FORMAT.patch(w);
    if (!w.includes('struct FOut')) return w;
    return w
      .replace(
        'struct VOut {\n',
        'struct VOut {\n  @location(14) @interpolate(flat) pfzId: u32,\n  @location(13) pfzMix: f32,\n',
      )
      .replace(
        ID_VS,
        `  ${ID_HEAD}
  o.pfzId = ((pfzM * 4u - u32(pfzH.z) + ((pfzIn.t >> 16u) | ((pfzIn.n.y >> 24u) << 16u))) << 10u) | ii;
  o.pfzMix = ex[u32(pfzH.w) & 3u];
${ID_VS}`,
      )
      .replace(
        ID_FS,
        `{ ${ID_HEAD} si.extra = select(pfzTab(i.pfzId >> 10u), vec4f(i.pfzMix), vec4u(0u, 1u, 2u, 3u) == vec4u(u32(pfzH.w))); } si.iparams = instances[i.pfzId & 1023u].params;`,
      );
  },
};
export const idFits = (surface) =>
  surface.includes(ID_VS) &&
  surface.includes(ID_FS) &&
  surface.includes('let ex = vExtra;') &&
  surface.includes('struct VOut {\n  @builtin') &&
  !/@location\(1[34]\)/.test(surface) &&
  (surface.match(/\bi\.(extra|iparams)\b/g) || []).length === 2;
