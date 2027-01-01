//
//
//
const DECL = /@group\(0\)\s*@binding\((\d+)\)\s*var(<[^>]*>)?\s+(\w+)\s*:\s*([^;]+);/g;
const MAIN =
  /@compute\s*@workgroup_size\(8,\s*8\)\s*fn\s+\w+\s*\(@builtin\(global_invocation_id\)\s*(\w+)\s*:\s*vec3u\)\s*\{([^]*)\}\s*$/;

function parse(code, head) {
  if (!code.startsWith(head)) return null;
  const rest = code.slice(head.length),
    decls = [...rest.matchAll(DECL)].map((m) => ({ b: +m[1], kind: m[2] || '', name: m[3], type: m[4].trim() }));
  const body = rest.replace(DECL, ''),
    m = MAIN.exec(body);
  if (!m || /@group|@compute/.test(body.slice(0, m.index) + m[2])) return null;
  return { decls, pre: body.slice(0, m.index), arg: m[1], body: m[2] };
}
function entry(d, binding) {
  const e = { binding, visibility: 4 };
  if (d.kind === '<uniform>') return { ...e, buffer: {} };
  if (d.kind) return null;
  const s = /^texture_storage_2d<(\w+),\s*write>$/.exec(d.type);
  if (s) return { ...e, storageTexture: { format: s[1] } };
  if (d.type === 'texture_depth_2d') return { ...e, texture: { sampleType: 'depth' } };
  if (d.type === 'texture_2d<f32>') return { ...e, texture: { sampleType: 'unfilterable-float' } };
  return null;
}
function join(head, A, B) {
  const a = parse(A, head),
    b = parse(B, head);
  if (!a || !b || a.pre.trim()) return null;
  const outs = a.decls.filter((d) => d.type.startsWith('texture_storage')),
    have = new Map(a.decls.map((d) => [d.name, d]));
  const mapB = {},
    extra = [];
  for (const d of b.decls) {
    const o = outs.find((x) => x.name === d.name);
    if (o) {
      if (o.type !== d.type) return null;
      mapB[d.b] = o.b;
      continue;
    }
    if (have.has(d.name) || d.type.startsWith('texture_storage') || d.kind) return null;
    mapB[d.b] = 20 + d.b;
    extra.push({ ...d, b: 20 + d.b });
  }
  const all = [...a.decls, ...extra, { b: 19, kind: '<uniform>', name: 'fxmMode', type: 'vec4u' }];
  const entries = all.map((d) => entry(d, d.b));
  if (entries.includes(null)) return null;
  const code =
    head +
    all.map((d) => `@group(0) @binding(${d.b}) var${d.kind} ${d.name}: ${d.type};\n`).join('') +
    b.pre +
    `fn fxmA(${a.arg}: vec3u) {${a.body}}\nfn fxmB(${b.arg}: vec3u) {${b.body}}\n@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) g: vec3u) { if (fxmMode.x == 0u) { fxmA(g); } else { fxmB(g); } }`;
  return { code, all, entries, mapB, pre: b.pre };
}

//
function unite(head, j0, j1) {
  const all = j0.all.slice(),
    map1 = {};
  for (const d of j1.all) {
    const o = all.find((x) => x.name === d.name);
    if (o) {
      if (o.type !== d.type || o.kind !== d.kind) return null;
      map1[d.b] = o.b;
      continue;
    }
    map1[d.b] = 40 + d.b;
    all.push({ ...d, b: 40 + d.b });
  }
  const entries = all.map((d) => entry(d, d.b));
  if (entries.includes(null) || j0.pre.trim() !== j1.pre.trim()) return null;
  const tail = (j) => j.code.slice(j.code.indexOf(j.pre + 'fn fxmA('), j.code.lastIndexOf('@compute'));
  const t1 = tail(j1)
    .slice(j1.pre.length)
    .replace(/\bfxm([AB])\b/g, 'fxm$12');
  const code =
    head +
    all.map((d) => `@group(0) @binding(${d.b}) var${d.kind} ${d.name}: ${d.type};\n`).join('') +
    tail(j0) +
    t1 +
    `@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) g: vec3u) { if (fxmMode.x == 0u) { fxmA(g); fxmA2(g); } else { fxmB(g); fxmB2(g); } }`;
  return { code, all, entries, map1 };
}

/*                                                                                                                   */
export async function mergeComposites(device, shared, head, A, B) {
  try {
    const J = [0, 1].map((i) => join(head, A[i], B[i]));
    if (J.includes(null)) return null;
    const U = GPUTextureUsage,
      dummy = {};
    const tex = (key, format, usage) =>
      (dummy[key] ||= device.createTexture({ size: [1, 1], format, usage }).createView());
    const mode = [0, 1].map((v) => {
      const b = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(b, 0, new Uint32Array([v, 0, 0, 0]));
      return { buffer: b };
    });
    const fill = (d) =>
      d.kind
        ? { buffer: shared.frameBuf }
        : d.type === 'texture_depth_2d'
          ? tex('d', 'depth32float', U.TEXTURE_BINDING)
          : tex('f', 'rgba16float', U.TEXTURE_BINDING);
    const U1 = device.limits.maxStorageTexturesPerShaderStage >= 8 ? unite(head, ...J) : null;
    if (U1)
      try {
        const layout = device.createBindGroupLayout({ entries: U1.entries });
        const pipe = await device.createComputePipelineAsync({
          label: 'fxmerge',
          layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
          compute: { module: device.createShaderModule({ code: U1.code, label: 'fxmerge' }), entryPoint: 'main' },
        });
        const side = (s) => {
          let first = [];
          const at = (i, b) => {
            const k = s ? J[i].mapB[b] : b;
            return i ? U1.map1[k] : k;
          };
          return [
            {
              pipe,
              bind(list) {
                first = list.map(([b, r]) => [at(0, b), r]);
                return null;
              },
            },
            {
              pipe,
              bind(list) {
                const got = new Map([...list.map(([b, r]) => [at(1, b), r]), ...first]);
                got.set(19, mode[s]);
                return device.createBindGroup({
                  layout,
                  entries: U1.all.map((d) => ({ binding: d.b, resource: got.get(d.b) || fill(d) })),
                });
              },
            },
          ];
        };
        return { A: side(0), B: side(1) };
      } catch (e) {
        console.warn('fx composites stay in two kernels: ' + e.message);
      }
    const K = await Promise.all(
      J.map(async (j, i) => {
        const layout = device.createBindGroupLayout({ entries: j.entries });
        const pipe = await device.createComputePipelineAsync({
          label: 'fxmerge' + i,
          layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
          compute: { module: device.createShaderModule({ code: j.code, label: 'fxmerge' }), entryPoint: 'main' },
        });
        const side = (s) => ({
          pipe,
          bind(list) {
            const got = new Map(list.map(([b, r]) => [s ? j.mapB[b] : b, r]));
            got.set(19, mode[s]);
            return device.createBindGroup({
              layout,
              entries: j.all.map((d) => ({ binding: d.b, resource: got.get(d.b) || fill(d) })),
            });
          },
        });
        return [side(0), side(1)];
      }),
    );
    return { A: K.map((k) => k[0]), B: K.map((k) => k[1]) };
  } catch (e) {
    console.warn('fx composites stay separate: ' + e.message);
    return null;
  }
}
