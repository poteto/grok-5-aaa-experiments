//
export function fxSpec(desc, ctx) {
  for (const j of desc.jets || [])
    if (j && j.kind === 'cock') {
      j.steam = 0; //
      const d = j.direction;
      if (!d || d.length < 3) continue;
      const h = Math.hypot(d[0], d[2]) || 1,
        g = Math.sign(j.position?.[2] || d[2]) || 1;
      //
      if (!/^deck/.test(j.name || '') && -d[1] / Math.hypot(h, d[1]) < 0.45)
        j.direction = [(0.6 * d[0]) / h, -0.55, d[2] / h];
      //
      if (/^deck/.test(j.name || '') && -d[1] / Math.hypot(h, d[1]) > 0.5)
        j.direction = [(0.3 * d[0]) / h, -0.5, g * 0.85];
    }
  //
  if (desc.staging && typeof desc.staging === 'object') desc.staging.dust = { ...(desc.staging.dust || {}), scale: 0 };
}
