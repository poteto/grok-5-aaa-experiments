//
//

const BLIT = /*wgsl*/ `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0.0, 1.0); }
@group(0) @binding(0) var t: texture_2d<f32>;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f { return textureLoad(t, vec2i(p.xy), 0); }`;

export async function createBlit(d) {
  const module = d.createShaderModule({ label: 'blit', code: BLIT });
  const pipe = await d.createRenderPipelineAsync({
    label: 'blit',
    layout: 'auto',
    vertex: { module, entryPoint: 'vs' },
    fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
  });
  const groups = new WeakMap();
  return (e, src, dst, tw) => {
    let g = groups.get(src);
    if (!g)
      groups.set(
        src,
        (g = d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: src }] })),
      );
    const p = e.beginRenderPass({
      label: 'copies',
      colorAttachments: [{ view: dst, loadOp: 'clear', storeOp: 'store' }],
      timestampWrites: tw,
    });
    p.setPipeline(pipe);
    p.setBindGroup(0, g);
    p.draw(3);
    p.end();
  };
}

//
export function sceneReader(trans) {
  const m = /@group\(2u?\)\s*@binding\(0u?\)\s*var\s+(\w+)/.exec(trans);
  if (!m) return () => true;
  const names = new Set([m[1]]);
  let grew = true;
  const fns = [...trans.matchAll(/fn\s+(\w+)\s*\(([\s\S]*?)(?=\n(?:@|fn\s|var|struct|const)|$)/g)];
  const has = (s, n) => new RegExp(`\\b${n}\\b`).test(s);
  while (grew) {
    grew = false;
    for (const [, f, body] of fns)
      if (!names.has(f) && [...names].some((n) => has(body, n))) {
        names.add(f);
        grew = true;
      }
  }
  const re = new RegExp(`\\b(?:${[...names].join('|')})\\b|@group\\(\\s*2u?\\s*\\)`);
  return (code) => re.test(code);
}
