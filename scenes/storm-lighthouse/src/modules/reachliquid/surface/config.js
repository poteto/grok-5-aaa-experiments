export const CONFIG = {
  on: true,
  file: 'reachliquid-surface-crag.bin',
  loop: 24,
  voxels: 1.2e6,
  voxel: 0.8,
  fadeIn: 0.25,
  fadeOut: 0.6,
  shot: [10, 16.2],
  mute: { at: [-27.5, -6.6], t: 7.1, r: 45, span: 3 },
};

export function muted(x, z, t, big) {
  const m = CONFIG.mute;
  if (!CONFIG.on || !m || !globalThis.__reachliquidSurfaceOn) return false;
  const dt = Math.abs(((((t - m.t) % 24) + 36) % 24) - 12);
  return dt < m.span && Math.hypot(x - m.at[0], z - m.at[1]) < m.r && big > (m.big ?? 0.05);
}
