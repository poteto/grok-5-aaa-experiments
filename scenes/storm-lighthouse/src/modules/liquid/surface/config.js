export const CONFIG = {
  on: true,
  file: 'liquid-surface-cove.bin',
  loop: 24,
  voxels: 1.5e6,
  res: [0.6, 0.55],
  voxel: 0.8,
  sheetsAfter: true,
  fadeIn: 0.25,
  fadeOut: 0.6,
  shot: [10, 17],
  wet: true,
  runoff: true,
  crownWet: true,
  shotId: 'cove',
  mute: { at: [-19, -21], t: 13.6, r: 45, span: 2.5 },
};

export function muted(x, z, t, big) {
  const m = CONFIG.mute;
  if (!CONFIG.on || !m || !globalThis.__liquidSurfaceOn) return false;
  const dt = Math.abs(((((t - m.t) % 24) + 36) % 24) - 12);
  return dt < m.span && Math.hypot(x - m.at[0], z - m.at[1]) < m.r && big > (m.big ?? 0.05);
}
