/* 
                                                                              
                                                                                                    
                                                                   
 */
export function withGpu(cpu, D) {
  const d = cpu?.displace || {},
    G = globalThis;
  if (
    !D?.expr ||
    !cpu ||
    d.layers ||
    d.height ||
    d.map ||
    d.cpu === true ||
    G.__cfg?.l2?.noGpu ||
    (G.__lod && !G.__lod.gpu)
  )
    return cpu;
  const S = (G.__l2gpu ||= { use: null, used: 0, kept: 0 });
  S.used++;
  return {
    ...cpu,
    displace: {
      ...d,
      lib: D.lib || '',
      wgsl: String(D.expr),
      depth: D.depth || cpu.reach || cpu.farError || 0.005,
      edge: D.edge ?? d.edge,
      smooth: D.smooth ?? d.smooth,
      gcav: typeof D.cavity === 'number' ? D.cavity : typeof d.cavity === 'number' ? d.cavity : d.ao ? 0.3 : undefined,
      params: D.params ?? d.params,
      gpu: true,
    },
  };
}
