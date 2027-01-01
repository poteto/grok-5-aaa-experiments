export function releaseGeometry(engine) {
  const st = engine.services?.station,
    W = st?.world;
  if (!W?.meshes || !st.surface || st.surface.off) return;
  engine.services.physics?.stowMeshes?.();
  for (const m of W.meshes) {
    const g = m.geo;
    if (!g?.b || !g.idx) continue;
    g.buf = g.f = g.u = g.b = g.s = g.idx = null;
    g.cap = 0;
  }
}
