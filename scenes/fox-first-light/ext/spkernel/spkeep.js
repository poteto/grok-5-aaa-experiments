export const SPKEEP = ['known'];
export const SPMODS = [
  '../room/ext.js',
  '../room/twin.js',
  '../rival/wgsl.js',
  '../cast/story.js',
  '../../world/camera.js',
  '../../world/layout.js',
  '../../world/camera_cover.js',
];
export const SPMISS = ['../room/ext.js', '../room/twin.js', '../rival/wgsl.js', '../cast/story.js'];
export const hasModule = (p) => SPMODS.includes(p) && !SPMISS.includes(p);
export const optional = (p) => (hasModule(p) ? import(p).catch(() => null) : Promise.resolve(null));

export const recording = (options) => options?.spkeep === 'record';
export function offerKept(name, make) {
  (globalThis.__spkeep ||= {})['spkernel/' + name] = make;
}
