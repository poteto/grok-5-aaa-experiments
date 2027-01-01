//
//
//
import { pixelSource } from './pixpass.js';
import { fitMaterials } from './matfit.js';
import { GFORMATS } from './gbuf.js';
import { OUT_A, OUT_B } from './mesh_wgsl.js';

const TAIL = /mr_tmp\[gid\.y \* sz\.x \+ gid\.x\] = vec4u\((.*), bitcast<u32>\(wdepth\),\n\s*(.*),\n\s*(.*)\);/;
const TMP = '@group(2) @binding(8) var<storage, read_write> mr_tmp: array<vec4u>;';
export const OUT_ALL = [...OUT_A, ...OUT_B];

export function resolveSource(code) {
  const m = TAIL.exec(code);
  if (!m || !code.includes(TMP) || /subgroup|storageBarrier|textureBarrier/.test(code)) return null;
  const decl = OUT_B.map(
    (n, i) => `@group(2) @binding(${20 + i}) var mr_o_${n}: texture_storage_2d<${GFORMATS[n]}, write>;`,
  ).join('\n');
  const body = `textureStore(mr_o_albedo, px, unpack4x8unorm(${m[1]})); textureStore(mr_o_depth, px, vec4f(wdepth)); textureStore(mr_o_id, px, vec4u(${m[2]})); textureStore(mr_o_lobes, px, unpack4x8unorm(${m[3]}));`;
  //
  const sky = `if (vis.x == 0u) { let ray = g_ray(vec2f(px) + 0.5); var mv = vec2f(0);
    if (OF.camDelta.w < 0.5) { let b = OF.prevVp * vec4f(ray, 0.0); let a = OF.vpNJ * vec4f(ray, 0.0); mv = select(vec2f(4), clamp((b.xy / b.w - a.xy / a.w) * vec2f(0.5, -0.5), vec2f(-4), vec2f(4)), b.w > 0.0); }
    textureStore(mr_o_normal, px, vec4f(0)); textureStore(mr_o_emission, px, vec4f(0)); textureStore(mr_o_motion, px, vec4f(mv, 0, 0)); textureStore(mr_o_source, px, vec4u(0u));
    textureStore(mr_o_albedo, px, vec4f(0)); textureStore(mr_o_depth, px, vec4f(1e9)); textureStore(mr_o_id, px, vec4u(0u)); textureStore(mr_o_lobes, px, vec4f(0, 0, 0.1, 0)); return; }`;
  const SKIP = 'if (vis.x == 0u) { return; }';
  if (!code.includes(SKIP)) return null;
  const s = pixelSource(
    code
      .replace(TMP, () => decl)
      .replace(m[0], () => body)
      .replace(SKIP, () => sky),
    'mr_resolve',
  );
  if (!s || s.outs.length !== 8 || !s.outs.every((o, i) => o.name === 'mr_o_' + OUT_ALL[i])) return null;
  s.source = s.source.replace('if (!fpx_on) { discard; }', '');
  return s;
}

/*                                                                                                    */
export function resolvePass(device, code, layouts, entries) {
  if ((device.limits.maxColorAttachmentBytesPerSample || 32) < 64) return null;
  const s = resolveSource(code);
  if (!s || s.bytes > device.limits.maxColorAttachmentBytesPerSample) return null;
  try {
    const layout = device.createBindGroupLayout({
      label: 'mesh resolve pass',
      entries: entries.map((e) => ({ ...e, visibility: 2 })),
    });
    return fitMaterials(device, s, layouts, layout, (code) => {
      const module = device.createShaderModule({ code, label: 'mesh materials' });
      return device
        .createRenderPipelineAsync({
          label: 'mr_resolve',
          layout: device.createPipelineLayout({ bindGroupLayouts: [...layouts, layout] }),
          vertex: { module, entryPoint: 'fpx_vs' },
          fragment: { module, entryPoint: 'fpx_fs', targets: s.outs.map((o) => ({ format: o.format })) },
        })
        .then(
          (pipe) => ({ pipe, layout }),
          (e) => {
            console.warn('material resolve stays a compute pass: ' + e.message);
            return null;
          },
        );
    });
  } catch {
    return null;
  }
}
