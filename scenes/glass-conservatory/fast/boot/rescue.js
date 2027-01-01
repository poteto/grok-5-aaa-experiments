import { COMMON_WGSL } from '../../engine/shaders/common.js';
import { SURFACE_WGSL } from '../../engine/shaders/surface.js';
import { DEFAULT_VERTEX } from '../../engine/shaders/materials.js';
import { needed } from '../../engine/spd/compile/join.js';

const PLAIN = `
fn materialSurface(si: SurfaceIn) -> Surface { return defaultSurface(si); }
fn transparentShade(si: SurfaceIn) -> vec4f { return vec4f(0.04, 0.05, 0.05, 0.12); }
`;

export function rescueDesc(d, desc, vf, m) {
  const SURF = vf ? vf.patch(SURFACE_WGSL) : SURFACE_WGSL;
  const vs = m.vertexWgsl || DEFAULT_VERTEX;
  const N = m.vertexWgsl ? needed(m.wgsl, vs) : [];
  const help = N
    ? N.filter((x) => x.text && x.name !== 'materialSurface' && x.name !== 'transparentShade')
        .map((x) => x.text)
        .join('\n')
    : '';
  const code =
    'diagnostic(off, derivative_uniformity);\n' +
    COMMON_WGSL +
    SURF.replace('//__MATERIAL__', () => vs + '\n' + help + PLAIN);
  const out =
    desc.fragment?.entryPoint === 'fsT'
      ? code.replace(/struct FOut[\s\S]*$/, '') +
        `struct TOut { @location(0) c: vec4f };
@fragment fn fsT(i: VOut, @builtin(front_facing) front: bool) -> TOut { var o: TOut; o.c = transparentShade(surfaceInAt(i, front, i.wp)); return o; }`
      : code;
  d.pushErrorScope('validation');
  const module = d.createShaderModule({ code: out, label: 'rescue' });
  d.popErrorScope().catch(() => {});
  return { ...desc, label: 'rescue', vertex: { ...desc.vertex, module }, fragment: { ...desc.fragment, module } };
}
