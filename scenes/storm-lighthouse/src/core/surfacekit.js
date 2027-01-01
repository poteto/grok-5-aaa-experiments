import { TEAMS } from './teams.js';
import { createBuffer } from '../engine/gpu.js';

const F = ['materials', 'lighting', 'physics'];
export const hasMatGroup = () => !!TEAMS.materials.bindings;
const fieldsOnly = () => F.some((k) => TEAMS[k].fields || TEAMS[k].fieldSize) || !!TEAMS.physics.wet;
export const fieldsOn = () => fieldsOnly() || hasMatGroup() || !!TEAMS.lighting.bindings;
const G3 = () => (hasMatGroup() || TEAMS.lighting.bindings ? 3 : 2);

export async function makeFields(ctx, info) {
  if (!fieldsOn()) return null;
  const d = ctx.device,
    g = G3();
  const entries = F.map((_, binding) => ({
    binding,
    visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
    buffer: { type: 'read-only-storage' },
  }));
  const out = { buffers: {}, slot: g };
  for (const k of F) {
    const T = TEAMS[k],
      n = Math.max(1, T.fieldSize || 0, Math.ceil((T.fields?.length || 0) / 4));
    const a = new Float32Array(n * 4);
    if (T.fields) a.set(T.fields);
    out.buffers[k] = createBuffer(d, a, GPUBufferUsage.STORAGE, 'fld.' + k);
  }
  const base = F.map((k, binding) => ({ binding, resource: { buffer: out.buffers[k] } }));
  const arg = { ctx, ...info, fields: { entries, resources: base } };
  const mat = hasMatGroup() ? await TEAMS.materials.bindings(arg) : null;
  const lit = TEAMS.lighting.bindings ? await TEAMS.lighting.bindings(arg) : null;
  if (lit && lit.entries.some((e) => e.binding < 10)) throw new Error('lighting bindings start at 10');
  out.layout = d.createBindGroupLayout({ entries: [...entries, ...(lit?.entries || [])] });
  const lazy = typeof lit?.resources === 'function';
  out.group = d.createBindGroup({
    layout: out.layout,
    entries: [...base, ...((lazy ? lit.resources(null) : lit?.resources) || [])],
  });
  let last = null,
    cached = out.group;
  const gAt = (fr) => {
    if (!lazy) return out.group;
    const r = lit.resources(fr);
    if (r !== last) {
      last = r;
      cached = d.createBindGroup({ layout: out.layout, entries: [...base, ...r] });
    }
    return cached;
  };
  out.layouts = g === 2 ? [out.layout] : [mat?.layout || ctx.emptyLayout, out.layout];
  out.groups = (fr) =>
    g === 2 ? [out.group] : [mat ? (mat.groupAt ? mat.groupAt(fr) : mat.group) : ctx.engine.emptyBG, gAt(fr)];
  out.write = (team, data, offset = 0) => d.queue.writeBuffer(out.buffers[team], offset, data);
  ctx.services.fields = out;
  return out;
}
export const withFields = (c) =>
  fieldsOn()
    ? ['fldMat', 'fldLight', 'fldPhys']
        .map((n, i) => `@group(${G3()}) @binding(${i}) var<storage, read> ${n}: array<vec4f>;\n`)
        .join('') + c
    : c;

export function swayHook(vert) {
  const s = TEAMS.physics.sway;
  if (!s) return vert;
  return (
    vert.replace(
      /fn swayOff\(([^)]*)\) -> vec3f \{/,
      'fn swayOff($1) -> vec3f { return teamSway(p, s, rope, t, gain); }\nfn swayLegacy($1) -> vec3f {',
    ) +
    '\n' +
    s +
    '\n'
  );
}
export function shadeHook(code) {
  code = withFields(code);
  const hooks = [
    [TEAMS.lighting.emission, 'M = teamEmission(m, M, P, N, V);'],
    [TEAMS.physics.wet, 'M = teamWet(M, P, N);'],
  ].filter((h) => h[0]);
  if (!hooks.length) return code;
  const re = /(var M\s*(?::\s*Mat)?\s*=\s*material\([^;]*\);)/;
  if (!re.test(code)) throw new Error('light.wgsl.js must keep `var M = material(...);`');
  return code.replace(re, '$1 ' + hooks.map((h) => h[1]).join(' ')) + '\n' + hooks.map((h) => h[0]).join('\n') + '\n';
}
