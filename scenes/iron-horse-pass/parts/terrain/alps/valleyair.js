//
//
import { halfArray } from '../../../core/util.js';
import { airLater } from '../../../core/eng/swift-air.js';
import { airMoves, carryAir, carryClouds } from './openair.js';

export async function joinValleyAir(ctx, heightAt, clouds, mistOpts) {
  const eng = ctx.engine,
    X = eng?.xAir,
    ext = eng?.ext;
  if (!X || !ext?.xReady) return;
  let M;
  try {
    M = await import(['../../../core/x', 'air/host.js'].join('/'));
  } catch {
    return;
  }
  if (!M.buildMap || !M.MAP) return;
  let D = null;
  if (airMoves())
    try {
      D = await import(['../../../core/x', 'air/depth.js'].join('/'));
    } catch {}
  const prev = ext.xReady;
  const sw = airLater(X, ctx);
  ext.xReady = async (...a) => {
    sw.on();
    await prev(...a);
    try {
      if (!X.ready) return;
      const T = ctx.terrain,
        H = (x, z) => heightAt(x, z) ?? T.heightAt(x, z);
      const m = M.buildMap(H);
      eng.device.queue.writeTexture({ texture: X.tex }, halfArray(m.out), { bytesPerRow: M.MAP.nx * 8 }, [
        M.MAP.nx,
        M.MAP.nz,
      ]);
      X.G = m.G;
      X.setMist?.(undefined, mistOpts || undefined);
      if (airMoves())
        try {
          carryAir(eng.device, X, M.MAP, m, H, D);
        } catch (e) {
          console.warn('alps open air: ' + e);
        }
      sw.kept();
      if (airMoves() && X.clouds) X.setClouds(carryClouds(X.clouds));
      const add = clouds.flatMap((c) => (typeof c === 'function' ? c(X, H) : c) || []);
      if (add.length && X.setClouds) {
        const o = X.S?.close?.[1]?.o || [0, 0, 0],
          d = (b) => Math.hypot(b.c[0] - o[0], b.c[2] - o[2]);
        X.setClouds([...(X.clouds || []), ...add].sort((p, q) => d(p) - d(q)));
      }
      ctx.terrain.alpsAir = { joined: true, clouds: add.length };
    } catch (e) {
      console.warn('alps air: ' + e);
    }
    sw.off();
  };
}
