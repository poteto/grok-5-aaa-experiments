export const CONFIG = {
  on: true,
  file: 'pierliquid-surface-main.bin',
  loop: 24,
  voxels: 1.3e6,
  res: [0.6, 0.5],
  voxel: 0.8,
  sheetsAfter: true,
  mute: null,
  muteOn: true,
  bareDeck: true,
};

export function muted(x, z, t, big) {
  const m = CONFIG.mute || globalThis.__pierliquidSurfaceMute;
  if (!CONFIG.on || !CONFIG.muteOn || !m || !globalThis.__pierliquidSurfaceOn || !(big > (m.big ?? 0.05))) return false;
  const L = CONFIG.loop;
  if (m.rect) {
    const r = m.rect,
      a = (((t - m.t0) % L) + L) % L;
    return a <= m.t1 - m.t0 && x > r[0] && z > r[1] && x < r[2] && z < r[3];
  }
  const dt = Math.abs(((((t - m.t) % L) + L * 1.5) % L) - L / 2);
  return dt < m.span && Math.hypot(x - m.at[0], z - m.at[1]) < m.r;
}
