import { loadBin } from '../core/mesh.js';
import { SIM } from './sim.js';
import { FIRE } from './firesim.js';
import { findFlares } from './flare.js';
export async function build(S) {
  const skipFire =
    S.opts &&
    S.opts.stall2 !== 0 &&
    S.opts.stall2 !== false &&
    !S.opts.clay &&
    !S.opts.preview &&
    !(S.opts.skip || []).includes('set');
  S.steamSim = new Uint8Array(await loadBin(new URL('./steam.bin', import.meta.url)));
  S.fireSim = skipFire ? null : new Uint8Array(await loadBin(new URL('./fire.bin', import.meta.url)));
  if (!S.opts.oldFire)
    for (const e of S.emitters)
      if (e.kind === 'fire' && typeof e.strength === 'function') {
        e.flares = findFlares(e.strength);
        if (e.turn !== undefined)
          for (const f of e.flares) {
            f.rot = e.turn - Math.atan2(-0.35, -1) + f.k * 0.8;
            if (e.lead) f.lead = e.lead;
          }
      }
}
export function simTexture(d, S) {
  const [x, y, z] = SIM.n,
    size = S.steamSim ? [x, y, z * SIM.frames] : [1, 1, 1];
  const t = d.createTexture({
    size,
    dimension: '3d',
    format: 'r8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  if (S.steamSim) d.queue.writeTexture({ texture: t }, S.steamSim, { bytesPerRow: x, rowsPerImage: y }, size);
  return t;
}
export function fireTexture(d, S) {
  const [x, y, z] = FIRE.n,
    size = S.fireSim ? [x, y, z * FIRE.frames] : [1, 1, 1];
  const t = d.createTexture({
    size,
    dimension: '3d',
    format: 'r8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  if (S.fireSim) d.queue.writeTexture({ texture: t }, S.fireSim, { bytesPerRow: x, rowsPerImage: y }, size);
  return t;
}
