import { loadAsset } from '../../engine/util.js';
import { keratinTex } from '../../creature/hide-paint.js';
import { hornTex } from '../../creature/horn-bake.js';
import { HORN_DETAIL } from '../../creature/horn-detail.js';
import { buildOneWing, TISSUE_W, TISSUE_H } from '../../creature/tissue.js';
import { bakeJob, WD_HI } from '../../creature/wing-detail.js';
import { buildLayerMips, buildMipTail } from './mip.js';
import { collectTransfer } from './merge.js';

const ASSET_BASE = new URL('../../creature/assets/', import.meta.url);

self.onmessage = async () => {
  const t0 = performance.now();
  try {
    const rightP = loadAsset(new URL('wing-right.bin', ASSET_BASE));
    const kerTex = keratinTex();
    const hTex = HORN_DETAIL.on ? hornTex() : [];
    const j1 = bakeJob(1);
    const j3 = bakeJob(3);
    const right = await buildOneWing(await rightP, 101 + 977);
    const detLayers2 = [kerTex, ...hTex];
    const detMips2 = buildLayerMips(detLayers2, 512, 512);
    const rightMips = buildLayerMips(right, TISSUE_W, TISSUE_H);
    const j1LoMips = buildLayerMips(j1.lo, TISSUE_W, TISSUE_H);
    const j3LoMips = buildLayerMips(j3.lo, TISSUE_W, TISSUE_H);
    const j1HiMip = buildMipTail(j1.hi, WD_HI.w, WD_HI.h);
    const out = {
      detLayers2,
      detMips2,
      right,
      rightMips,
      j1,
      j1LoMips,
      j1HiMip,
      j3,
      j3LoMips,
      timing: { totalMs: Math.round(performance.now() - t0) },
    };
    const transfer = collectTransfer(out);
    self.postMessage(out, transfer);
  } catch (err) {
    self.postMessage({ err: String(err?.stack || err?.message || err) });
  }
};
