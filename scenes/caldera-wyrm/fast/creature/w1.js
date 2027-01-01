import { loadAsset } from '../../engine/util.js';
import { buildSpars } from '../../creature/mesh.js';
import { bakeFingers } from '../../creature/finger-detail.js';
import { buildOneWing, TISSUE_W, TISSUE_H } from '../../creature/tissue.js';
import { bakeJob, WD_CHEAP, WD_HI } from '../../creature/wing-detail.js';
import { buildLayerMips, buildMipTail } from './mip.js';
import { collectTransfer } from './merge.js';
import { buildMembraneStatic } from './membrane-static.js';
import { decodeGatherBin } from './gather-cache.js';

const ASSET_BASE = new URL('../../creature/assets/', import.meta.url);
const GATHER_URL = new URL('./gather.bin', import.meta.url);

self.onmessage = async (e) => {
  const t0 = performance.now();
  const useGatherBin = e.data?.useGatherBin !== false;
  try {
    const leftP = loadAsset(new URL('wing-left.bin', ASSET_BASE));
    const gatherP = useGatherBin
      ? loadAsset(GATHER_URL)
          .then(decodeGatherBin)
          .catch(() => null)
      : Promise.resolve(null);
    const memStat = buildMembraneStatic(true);
    const fTex = bakeFingers(buildSpars(['arm'])).layers;
    const j0 = bakeJob(0);
    const j2 = bakeJob(2);
    const j4 = WD_CHEAP ? null : bakeJob(4);
    const [leftBuf, gatherCache] = await Promise.all([leftP, gatherP]);
    const left = await buildOneWing(leftBuf, 101);
    const fMips = buildLayerMips(fTex, 512, 512);
    const leftMips = buildLayerMips(left, TISSUE_W, TISSUE_H);
    const j0LoMips = buildLayerMips(j0.lo, TISSUE_W, TISSUE_H);
    const j2LoMips = buildLayerMips(j2.lo, TISSUE_W, TISSUE_H);
    const j4LoMip = j4 ? buildMipTail(j4.lo[0], TISSUE_W, TISSUE_H) : null;
    const j0HiMip = buildMipTail(j0.hi, WD_HI.w, WD_HI.h);
    const out = {
      fTex,
      fMips,
      memStat,
      gatherCache,
      left,
      leftMips,
      j0,
      j0LoMips,
      j0HiMip,
      j2,
      j2LoMips,
      j4,
      j4LoMip,
      timing: { totalMs: Math.round(performance.now() - t0) },
    };
    const transfer = collectTransfer(out);
    self.postMessage(out, transfer);
  } catch (err) {
    self.postMessage({ err: String(err?.stack || err?.message || err) });
  }
};
