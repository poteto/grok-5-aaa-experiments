export const idleOn = (engine) => !engine.off.has('speedIdle');

export function idleTransparent(engine, m, fr) {
  if (!idleOn(engine)) return false;
  if (m.idleTransparent) return m.idleTransparent(fr);
  if (m.modId === 'glow') {
    const L = engine.services.station?.look;
    if (!L || typeof L.glow !== 'number') return false;
    if (L.glow <= 0 || L.debug > 0) return true;
    const V = fr.frame.views,
      b = V.beamOrigin,
      c = V.camPos,
      f = V.camFwd;
    return (b[0] - c[0]) * f[0] + (b[1] - c[1]) * f[1] + (b[2] - c[2]) * f[2] < 2.9;
  }
  return false;
}

export function idlePostTAA(engine, m, fr) {
  return !!m.idlePostTAA && idleOn(engine) && m.idlePostTAA(fr);
}
